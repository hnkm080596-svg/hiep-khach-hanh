// Unit tests for CloudSaveSyncHelper reconciliation (cloud vs local timestamp) and CAS retry conflict handling.

import { describe, expect, it, vi } from 'vitest'
import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { createInitialEquipmentV3State } from '@/core/equipment/EquipmentV3Module'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createInMemorySaveStorage, LocalSaveRepository } from './LocalSaveRepository'
import { createDefaultM2SaveV1Slices, SaveCoordinator } from './SaveCoordinator'
import {
  checkpointSessionToCloudWithCasRetry,
  reconcileAuthenticatedCloudSave,
  type CloudSaveServiceLike,
} from './CloudSaveSyncHelper'

function makeCompletedEnvelope(savedAtMs: number, characterName: string): SaveEnvelopeV1 {
  const coord = new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage()))
  const slices = createDefaultM2SaveV1Slices(savedAtMs)
  slices.player.characterCreated = true
  slices.player.characterName = characterName
  return coord.serializeEnvelope(slices, savedAtMs)
}

describe('CloudSaveSyncHelper', () => {
  it('skips cloud RPC for guest sessions', async () => {
    const cloudService: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn(),
      checkpointCharacterSaveV3: vi.fn(),
      setCachedRevision: vi.fn(),
    }
    const res = await reconcileAuthenticatedCloudSave({
      session: { mode: 'guest', userId: 'guest_local' },
      cloudService,
    })
    expect(res.source).toBe('guest_local')
    expect(cloudService.loadCharacterSaveV3).not.toHaveBeenCalled()

    const ck = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => makeCompletedEnvelope(1000, 'Guest'),
      userId: 'guest_local',
      authMode: 'guest',
      cloudService,
    })
    expect(ck).toEqual({ ok: true, skipped: true })
    expect(cloudService.checkpointCharacterSaveV3).not.toHaveBeenCalled()
  })

  it('hydrates local save from cloud when local is empty or older, and keeps newer valid local save', async () => {
    const userId = '11111111-1111-4111-8111-111111111111'
    const storage = createInMemorySaveStorage()
    const repo = new LocalSaveRepository(storage, `key.${userId}`)
    const cloudEnv = makeCompletedEnvelope(2000, 'CloudHero')

    const cloudService: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn().mockResolvedValue({
        ok: true,
        found: true,
        revision: 5,
        payload: cloudEnv,
        savedAtMs: 2000,
      }),
      checkpointCharacterSaveV3: vi.fn(),
      setCachedRevision: vi.fn(),
    }

    // Empty local -> hydrate from cloud.
    const hydrated = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService,
      createLocalRepo: () => repo,
    })
    expect(hydrated).toMatchObject({
      source: 'cloud_hydrated',
      localUpdatedFromCloud: true,
      revision: 5,
    })
    expect(cloudService.setCachedRevision).toHaveBeenCalledWith(userId, 5)
    expect(new SaveCoordinator(repo).loadFromRepository().slices?.player.characterName).toBe('CloudHero')

    // Local strictly newer than cloud -> preserve local, do not overwrite.
    const newerLocal = makeCompletedEnvelope(5000, 'LocalNewerHero')
    repo.saveRaw(newerLocal)
    const preserved = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService,
      createLocalRepo: () => repo,
    })
    expect(preserved).toMatchObject({
      source: 'local_newer',
      localUpdatedFromCloud: false,
      revision: 5,
    })
    expect(new SaveCoordinator(repo).loadFromRepository().slices?.player.characterName).toBe('LocalNewerHero')
  })

  it('quarantines immediately on cas_revision_mismatch without blindly overwriting newer server revision', async () => {
    const env = makeCompletedEnvelope(3000, 'CasHero')
    const userId = '22222222-2222-4222-8222-222222222222'

    // CAS mismatch -> invokes quarantine immediately with zero retry overwrite.
    const conflictSvc: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn(),
      checkpointCharacterSaveV3: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, reason: 'cas_revision_mismatch', serverRevision: 12 }),
      setCachedRevision: vi.fn(),
    }
    const onConflict = vi.fn()
    const failed = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => env,
      userId,
      authMode: 'login',
      cloudService: conflictSvc,
      onCasConflictQuarantine: onConflict,
    })
    expect(failed).toEqual({ ok: false, reason: 'cas_revision_mismatch', serverRevision: 12 })
    expect(conflictSvc.checkpointCharacterSaveV3).toHaveBeenCalledTimes(1)
    expect(onConflict).toHaveBeenCalledWith(12)

    // Unrelated error -> fails cleanly without quarantine.
    const errSvc: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn(),
      checkpointCharacterSaveV3: vi
        .fn()
        .mockResolvedValueOnce({ ok: false, reason: 'network_error' }),
      setCachedRevision: vi.fn(),
    }
    const onNoConflict = vi.fn()
    const errRes = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => env,
      userId,
      authMode: 'login',
      cloudService: errSvc,
      onCasConflictQuarantine: onNoConflict,
    })
    expect(errRes).toEqual({ ok: false, reason: 'network_error', serverRevision: undefined })
    expect(onNoConflict).not.toHaveBeenCalled()

    // Case 3: keepalive flag forwards cleanly for unload checkpoints, and markSaveQuarantined halts SessionCoordinator saves.
    const kaSvc: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn(),
      checkpointCharacterSaveV3: vi.fn().mockResolvedValue({ ok: true, revision: 13 }),
      setCachedRevision: vi.fn(),
    }
    const kaRes = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => env,
      userId,
      authMode: 'login',
      keepalive: true,
      cloudService: kaSvc,
    })
    expect(kaRes).toEqual({ ok: true, revision: 13 })
    expect(kaSvc.checkpointCharacterSaveV3).toHaveBeenCalledWith({ envelope: env, ownerUid: userId, keepalive: true })

    const mem = createInMemorySaveStorage()
    const coord = new SessionCoordinator({ storage: new LocalSaveRepository(mem, 'cas.quarantine.test') })
    coord.bootOrRestore(1000)
    coord.markSaveQuarantined('cloud_cas_conflict')
    expect(coord.isSaveQuarantined()).toBe(true)
    expect(coord.saveNowIfWritable()).toBeNull()
    expect(() => coord.saveNow()).toThrow()
  })

  it('forwards skipIfUnchanged cleanly for periodic cloud autosave ticks', async () => {
    const env = makeCompletedEnvelope(3000, 'CleanHero')
    const userId = '33333333-3333-4333-8333-333333333333'
    const svc: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn(),
      checkpointCharacterSaveV3: vi.fn().mockResolvedValue({ ok: true, skipped: true, revision: 9 }),
      setCachedRevision: vi.fn(),
    }
    const res = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => env,
      userId,
      authMode: 'login',
      skipIfUnchanged: true,
      cloudService: svc,
    })
    expect(res).toEqual({ ok: true, skipped: true, revision: 9 })
    expect(svc.checkpointCharacterSaveV3).toHaveBeenCalledWith({
      envelope: env,
      ownerUid: userId,
      skipIfUnchanged: true,
    })
  })

  it('recovers pre-Huong-2B v3 local save cleanly without quarantine and locks spritePackId to hero_mortal_auth', () => {
    const baseEnv = makeCompletedEnvelope(4000, 'OldAccount')
    const baseSlices = createDefaultM2SaveV1Slices(4000)
    const baseEq = createDefaultEquipmentSlice(888)
    const baseV3 = createInitialEquipmentV3State()
    const legacyRawEnvelope = {
      ...baseEnv,
      slices: {
        ...baseEnv.slices,
        player: {
          ...baseSlices.player,
          characterCreated: true,
          characterName: 'OldAccount',
          spritePackId: 'vo_mon_nam_ba026',
        },
        equipment: {
          ...baseEq,
          ownedGems: { pha_quan: 2 },
          setProtectionUnlocked: true,
          equipped: {
            weapon: {
              instanceId: 'old_wep_1',
              templateId: 'wep_postnatal_sword_01',
              slotId: 'weapon',
              nameKey: 'equipment.items.wep_postnatal_sword_01',
              rarity: 'common',
              minRealm: 'postnatal',
              enhanceLevel: 3,
              stats: [],
              baseStats: [],
              subAffixes: [],
              locked: false,
              isSetPieceProtected: true,
              setId: 'kinh_phong',
              socketedGemId: 'pha_quan',
              gemTier: 2,
              durability: 80,
            },
          },
        },
        equipmentV3: {
          ...baseV3,
          equipped: {
            ...baseV3.equipped,
            weapon: {
              instanceId: 'old_v3_wep',
              socketedGemId: 'pha_quan',
            },
          },
        },
        professionEconomy: {
          ...(baseSlices.professionEconomy ?? {}),
          activeJobs: [
            {
              jobId: 'legacy_job_1',
              recipeId: 'metal_forge_weapon_t0',
              professionElement: 'metal',
              startedAtMs: 1000,
              durationMs: 5000,
              completesAtMs: 6000,
              status: 'ready_to_claim',
              quantity: 1,
              assistGemId: 'pha_quan',
            },
          ],
        },
        dungeonReward: {
          ...(baseSlices.dungeonReward ?? {}),
          dungeonClearCounts: {
            ...(baseSlices.dungeonReward?.dungeonClearCounts ?? {}),
            dungeon_tang_kinh_cac: 2,
          },
          pendingOffers: [
            {
              offerId: 'legacy_offer_1',
              sourceKind: 'dungeon',
              sourceId: 'dungeon_tang_kinh_cac',
              titleKey: 'dungeons.dungeon_tang_kinh_cac.name',
              createdAtMs: 1000,
              expiresAtMs: 999_999,
              baseStaminaCost: 20,
              zoneTierIndex: 0,
              rewards: {
                silver: 50,
                combatExp: 50,
                outfitTokens: 0,
                materials: {},
                gemIds: ['pha_quan'],
              },
            },
          ],
        },
      },
    }

    const storage = createInMemorySaveStorage()
    const repo = new LocalSaveRepository(storage)
    storage.setItem(repo.getStorageKey(), JSON.stringify(legacyRawEnvelope))

    const saveCoord = new SaveCoordinator(repo)
    const loaded = saveCoord.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(saveCoord.isQuarantineLocked()).toBe(false)
    expect(loaded.slices?.player.characterName).toBe('OldAccount')
    expect(loaded.slices?.player.spritePackId).toBe('hero_mortal_auth')
    expect(loaded.slices?.equipment).toEqual(createDefaultEquipmentSlice())
    expect(loaded.slices?.equipmentV3).toEqual(createInitialEquipmentV3State())
    expect(loaded.slices?.professionEconomy?.activeJobs).toEqual([])
    expect(loaded.slices?.dungeonReward?.pendingOffers).toEqual([])
    expect(loaded.slices?.dungeonReward?.dungeonClearCounts.dungeon_tang_kinh_cac).toBe(2)
  })

  it('reconciles pre-Huong-2B cloud saves cleanly in both cloudOnly and hybrid mode', async () => {
    const baseEnv = makeCompletedEnvelope(5000, 'CloudOldHero')
    const baseSlices = createDefaultM2SaveV1Slices(5000)
    const baseEq = createDefaultEquipmentSlice(420)
    const legacyCloudPayload = {
      ...baseEnv,
      slices: {
        ...baseEnv.slices,
        player: {
          ...baseSlices.player,
          characterCreated: true,
          characterName: 'CloudOldHero',
          spritePackId: 'vo_mon_nu_012',
        },
        equipment: {
          ...baseEq,
          ownedGems: { thien_co: 1 },
          setProtectionUnlocked: true,
        },
      },
    }

    const userId = '44444444-4444-4333-8333-444444444444'
    const cloudService: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn().mockResolvedValue({
        ok: true,
        found: true,
        revision: 7,
        savedAtMs: 5000,
        payload: legacyCloudPayload,
      }),
      checkpointCharacterSaveV3: vi.fn(),
      setCachedRevision: vi.fn(),
    }

    const cloudOnlyStorage = createInMemorySaveStorage()
    const cloudOnlyRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService,
      createLocalRepo: () => new LocalSaveRepository(cloudOnlyStorage),
      cloudOnly: true,
    })
    expect(cloudOnlyRes.source).toBe('pulled_cloud')
    expect(cloudOnlyRes.quarantined).toBe(false)
    const hydratedCloudOnly = new SaveCoordinator(new LocalSaveRepository(cloudOnlyStorage)).loadFromRepository()
    expect(hydratedCloudOnly.ok).toBe(true)
    expect(hydratedCloudOnly.slices?.player.spritePackId).toBe('hero_mortal_auth')
    expect(hydratedCloudOnly.slices?.equipment).toEqual(createDefaultEquipmentSlice())

    const hybridStorage = createInMemorySaveStorage()
    const hybridRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService,
      createLocalRepo: () => new LocalSaveRepository(hybridStorage),
      cloudOnly: false,
    })
    expect(hybridRes.source).toBe('cloud_hydrated')
    expect(hybridRes.quarantined).toBe(false)
    const hydratedHybrid = new SaveCoordinator(new LocalSaveRepository(hybridStorage)).loadFromRepository()
    expect(hydratedHybrid.ok).toBe(true)
    expect(hydratedHybrid.slices?.player.spritePackId).toBe('hero_mortal_auth')
    expect(hydratedHybrid.slices?.equipment).toEqual(createDefaultEquipmentSlice())
  })

  it('quarantines invalid cloud payloads before caching revision and clears pendingUnloadWrite on failed keepalive', async () => {
    const userId = '55555555-5555-4555-8555-555555555555'
    const quarantineSpy = vi.fn()
    const setRevisionSpy = vi.fn()
    const corruptCloudService: CloudSaveServiceLike = {
      loadCharacterSaveV3: vi.fn().mockResolvedValue({
        ok: true,
        found: true,
        revision: 12,
        savedAtMs: 9_000,
        payload: { version: 2, savedAtMs: 9_000, slices: {} },
      }),
      checkpointCharacterSaveV3: vi.fn(),
      setCachedRevision: setRevisionSpy,
      quarantineInvalidCloudPayload: quarantineSpy,
    }

    const cloudOnlyRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService: corruptCloudService,
      createLocalRepo: () => new LocalSaveRepository(createInMemorySaveStorage()),
      cloudOnly: true,
    })
    expect(cloudOnlyRes.source).toBe('cloud_payload_invalid')
    expect(cloudOnlyRes.quarantined).toBe(true)
    expect(setRevisionSpy).not.toHaveBeenCalled()
    expect(quarantineSpy).toHaveBeenCalledWith(userId)

    const hybridRes = await reconcileAuthenticatedCloudSave({
      session: { mode: 'login', userId },
      cloudService: corruptCloudService,
      createLocalRepo: () => new LocalSaveRepository(createInMemorySaveStorage()),
      cloudOnly: false,
    })
    expect(hybridRes.quarantined).toBe(true)
    expect(setRevisionSpy).not.toHaveBeenCalled()
    expect(quarantineSpy).toHaveBeenCalledTimes(2)

    const { FirebaseCloudSaveService } = await import('@/services/firebase/FirebaseCloudSaveService')
    const { writeFirebaseSession, readPendingUnloadWrite, clearFirebaseSession } = await import(
      '@/services/firebase/FirebaseSession'
    )
    writeFirebaseSession({
      uid: userId,
      loginId: 'test',
      idToken: 'tok-1',
      refreshToken: 'ref-1',
      expiresAtMs: Date.now() + 3_600_000,
    })
    try {
      const fb = new FirebaseCloudSaveService({
        config: { apiKey: 'key', projectId: 'hkh-test' },
        fetchFn: vi.fn().mockResolvedValue(new Response('{}', { status: 409 })),
        ensureIdToken: async () => 'tok-1',
      })
      fb.setCachedRevision(userId, 4)
      const validEnv = new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage())).serializeEnvelope(
        createDefaultM2SaveV1Slices(1000),
        1000,
      )
      const kaFail = await fb.checkpointCharacterSaveV3({ envelope: validEnv, keepalive: true })
      expect(kaFail.ok).toBe(false)
      expect(readPendingUnloadWrite(userId)).toBeNull()

      fb.quarantineInvalidCloudPayload(userId)
      expect(fb.getCachedRevision(userId)).toBe(0)
      const blockedAfterQuarantine = await fb.checkpointCharacterSaveV3({ envelope: validEnv, keepalive: true })
      expect(blockedAfterQuarantine).toEqual({ ok: false, reason: 'cas_revision_mismatch' })
    } finally {
      clearFirebaseSession()
    }
  })
})
