// Unit tests for SaveCoordinator, slice validators, LocalSaveRepository, and detachment invariants.

import { describe, expect, it } from 'vitest'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { assertSaveEnvelopeV1Invariants } from './invariants'
import { createInMemorySaveStorage, LocalSaveRepository, resolveLocalSaveKey } from './LocalSaveRepository'
import { createDefaultM2SaveV1Slices, createDefaultSaveV1Slices, SaveCoordinator } from './SaveCoordinator'

describe('Save v1 slices, repository, and coordinator', () => {
  it('roundtrips Save v1 slices cleanly with strict structuredClone detachment', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const initial = createDefaultSaveV1Slices(1000)
    initial.player.baseStats.strength = 25.5
    initial.player.insightCurrent = 120
    initial.player.totalInsightGained = 250
    initial.player.combatExp = 400
    initial.player.chuThienRemainderSeconds = 37.5

    const saved = coordinator.saveSlices(initial, 5000)
    assertSaveEnvelopeV1Invariants(saved)

    // Mutating caller object after save must not corrupt stored repository state.
    initial.player.baseStats.strength = 9999

    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.envelope?.version).toBe(SAVE_SCHEMA_VERSION)
    expect(loaded.envelope?.savedAtMs).toBe(5000)
    expect(loaded.slices?.player.baseStats.strength).toBe(25.5)
    expect(loaded.slices?.player.chuThienRemainderSeconds).toBe(37.5)
    expect(loaded.slices?.clock.lastSavedWallMs).toBe(5000)
  })

  it('rejects corrupt JSON, wrong version, unknown strict keys, and non-monotonic insight', () => {
    const storage = createInMemorySaveStorage()
    storage.setItem('test_key', '{bad json')
    const repo = new LocalSaveRepository(storage, 'test_key')
    const coordinator = new SaveCoordinator(repo)

    expect(coordinator.loadFromRepository().ok).toBe(false)

    const valid = createDefaultSaveV1Slices(1000)
    const badInsight = structuredClone(valid)
    badInsight.player.insightCurrent = 500
    badInsight.player.totalInsightGained = 100
    expect(
      coordinator.parseAndValidateEnvelope({
        version: SAVE_SCHEMA_VERSION,
        savedAtMs: 1000,
        slices: badInsight,
      }).ok,
    ).toBe(false)

    // Clean cutover (v3.1.1 Decision A3): legacy version 1 & version 2 saves are cleanly rejected.
    expect(
      coordinator.parseAndValidateEnvelope({
        version: 1,
        savedAtMs: 1000,
        slices: valid,
      }).ok,
    ).toBe(false)

    expect(
      coordinator.parseAndValidateEnvelope({
        version: 2,
        savedAtMs: 1000,
        slices: valid,
      }).ok,
    ).toBe(false)

    expect(
      coordinator.parseAndValidateEnvelope({
        version: SAVE_SCHEMA_VERSION,
        savedAtMs: 1000,
        slices: {
          ...valid,
          clock: { ...valid.clock, unknownField: 1 },
        },
      }).ok,
    ).toBe(false)
  })

  it('roundtrips M2 progression + equipment slices and rejects cross-slice invariant violations', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const m2 = createDefaultM2SaveV1Slices(2000)
    m2.progression.unlockedPassiveIds = ['p1', 'p2', 'p3', 'p4', 'p5']
    m2.progression.equippedPassiveIds = ['p1', 'p2', 'p3', 'p4']
    m2.equipment.bag.push(
      createEquipmentItemInstance({
        instanceId: 'blade_1',
        templateId: 'iron_dao_t0',
        nameKey: 'n',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      }),
    )

    const env = coordinator.saveSlices(m2, 3000)
    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.progression?.equippedPassiveIds).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(loaded.slices?.equipment?.bag).toHaveLength(1)
    expect(env.slices.progression).toBeDefined()

    // Legacy equippedPassiveIds arrays remain backward-tolerant under v3.2 (manual Shared Passive Pool removed).
    const legacyPassives = structuredClone(m2)
    legacyPassives.progression.equippedPassiveIds = ['p1', 'p2', 'p3', 'p4', 'p5']
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 3000, slices: legacyPassives }).ok,
    ).toBe(true)

    // Unowned combat kit in combatSlice must fail cross-slice invariant.
    const unownedKit = structuredClone(m2)
    unownedKit.combat.equippedCombatKitId = 'thanh_phong_kiem_quyet'
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 3000, slices: unownedKit }).ok,
    ).toBe(false)
  })

  it('validates M3 sectSlice persistence, Thieu Lam persisted state, betrayal locks, and M1 legacy omit', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    expect(coordinator.registry.listKeys()).toContain('sect')

    // Legacy M1 save without sect slice loads cleanly.
    const legacyM1 = createDefaultSaveV1Slices(1000)
    const legacySaved = coordinator.saveSlices(legacyM1, 2000)
    expect(legacySaved.slices.sect).toBeUndefined()
    expect(coordinator.loadFromRepository().ok).toBe(true)

    // M3 save with active Thieu Lam tuc_gia state roundtrips cleanly.
    const m3 = createDefaultM2SaveV1Slices(1000)
    m3.player.sectId = 'thieu_lam'
    m3.sect.activeSectId = 'thieu_lam'
    m3.sect.rankId = 'tl_ky_danh_de_tu'
    m3.sect.contribution = 180
    m3.sect.sectStateById.thieu_lam = {
      sectElement: 'metal',
      branch: 'tuc_gia',
      phatPhapPoints: 30,
      martialPathMasteryFlags: { quyenUnlocked: true, conUnlocked: false, daoUnlocked: false },
      penanceRemainingSeconds: 0,
      tangKinhCacFrozen: false,
      lastWeeklyChoreBucket: -1,
      woodenDummyCleared: false,
      eighteenBronzeCleared: false,
      lawfulExitCleared: false,
    }
    coordinator.saveSlices(m3, 4000)
    const loadedM3 = coordinator.loadFromRepository()
    expect(loadedM3.ok).toBe(true)
    expect(loadedM3.slices?.sect?.rankId).toBe('tl_ky_danh_de_tu')

    // Reject tuc_gia state violating phatPhapPoints <= 45 cap.
    const badCap = structuredClone(m3)
    ;(badCap.sect.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints = 80
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 4000, slices: badCap }).ok,
    ).toBe(false)

    // Reject player.sectId divergence or equipped locked sect kit.
    const diverged = structuredClone(m3)
    diverged.player.sectId = null
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 4000, slices: diverged }).ok,
    ).toBe(false)

    const equippedLocked = structuredClone(m3)
    equippedLocked.progression.ownedCombatHeartMethodIds.push('shaolin_la_han_ban_nhuoc')
    equippedLocked.combat.equippedCombatKitId = 'shaolin_la_han_ban_nhuoc'
    equippedLocked.sect.lockedSectHeartMethodIds = ['shaolin_la_han_ban_nhuoc']
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 4000, slices: equippedLocked }).ok,
    ).toBe(false)
  })

  it('validates M7 multiplayerSlice persistence, roundtrip, and M1-M6 omit parity', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    expect(coordinator.registry.listKeys()).toContain('multiplayer')

    const m7 = createDefaultM2SaveV1Slices(1000)
    m7.multiplayer.preferredShardId = 'town_gia_hung#1'
    m7.multiplayer.duelWins = 7
    m7.multiplayer.coopClears = 3
    m7.multiplayer.stolenContrabandSilver = 550
    coordinator.saveSlices(m7, 5000)
    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.multiplayer?.preferredShardId).toBe('town_gia_hung#1')
    expect(loaded.slices?.multiplayer?.duelWins).toBe(7)
    expect(loaded.slices?.multiplayer?.coopClears).toBe(3)

    const omitM7 = structuredClone(m7) as Record<string, unknown>
    delete omitM7.multiplayer
    expect(
      coordinator.parseAndValidateEnvelope({ version: SAVE_SCHEMA_VERSION, savedAtMs: 5000, slices: omitM7 }).ok,
    ).toBe(true)
  })

  it('supports optional jianghu and qualifications fields cleanly under SAVE_SCHEMA_VERSION = 3', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const modern = createDefaultM2SaveV1Slices(2_000)
    modern.player.jianghu = { insight: 42, karma: 250, reputation: 800, fortune: 75 }
    modern.progression.qualifications = {
      weapons: { fist: 30, sword: 120, saber: 0, spear_staff: 0, dual_dagger: 0, hidden_flute: 45 },
      elements: { wood: 10, fire: 0, earth: 90, metal: 20, water: 15 },
    }
    coordinator.saveSlices(modern, 3_000)
    const loadedModern = coordinator.loadFromRepository()
    expect(loadedModern.ok).toBe(true)
    expect(loadedModern.slices?.player.jianghu).toEqual(modern.player.jianghu)
    expect(loadedModern.slices?.progression?.qualifications).toEqual(modern.progression.qualifications)

    const omitOptionalPayload = structuredClone(modern)
    delete omitOptionalPayload.player.jianghu
    delete omitOptionalPayload.progression.qualifications
    const parsedOmitted = coordinator.parseAndValidateEnvelope({
      version: SAVE_SCHEMA_VERSION,
      savedAtMs: 3_000,
      slices: omitOptionalPayload,
    })
    expect(parsedOmitted.ok).toBe(true)
    expect(parsedOmitted.slices?.player.jianghu).toBeUndefined()
    expect(parsedOmitted.slices?.progression?.qualifications).toBeUndefined()
  })

  it('persists equipment locked flag, slotEnhanceLevels, and overflowQueue across SAVE_SCHEMA_VERSION = 3 roundtrip', () => {
    const repo = new LocalSaveRepository(createInMemorySaveStorage())
    const coordinator = new SaveCoordinator(repo)
    const save = createDefaultM2SaveV1Slices(4_000)
    const lockedSword = createEquipmentItemInstance({
      instanceId: 'save_locked_sword',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 1,
      rarity: 'rare',
      origin: 'crafted',
    })
    lockedSword.locked = true
    const overflowRing = createEquipmentItemInstance({
      instanceId: 'save_overflow_ring',
      templateId: 'copper_ring_t0',
      nameKey: 'equipment.templates.copper_ring_t0.name',
      slotId: 'ring',
      tierIndex: 0,
      rarity: 'common',
      origin: 'merchant',
    })
    overflowRing.locked = true
    save.equipment.slotEnhanceLevels.helmet = 4
    save.equipment.slotEnhanceLevels.mount = 2
    save.equipment.bag.push(lockedSword)
    save.equipment.overflowQueue.push(overflowRing)

    coordinator.saveSlices(save, 5_000)
    const loaded = coordinator.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.envelope?.version).toBe(SAVE_SCHEMA_VERSION)
    expect(loaded.slices?.equipment?.slotEnhanceLevels.helmet).toBe(4)
    expect(loaded.slices?.equipment?.slotEnhanceLevels.mount).toBe(2)
    expect(loaded.slices?.equipment?.bag.find((i) => i.instanceId === 'save_locked_sword')?.locked).toBe(true)
    expect(loaded.slices?.equipment?.overflowQueue.find((i) => i.instanceId === 'save_overflow_ring')?.locked).toBe(true)
  })

  it('quarantines corrupt JSON or invalid v3 slices to .corrupt.bak and blocks saveRaw overwrite until explicitly cleared', () => {
    const storage = createInMemorySaveStorage()
    storage.setItem('q_save', '{not valid json')
    const repo = new LocalSaveRepository(storage, 'q_save')
    const coord = new SaveCoordinator(repo)

    const corruptLoad = coord.loadFromRepository()
    expect(corruptLoad.ok).toBe(false)
    expect(repo.isQuarantineLocked()).toBe(true)
    expect(coord.isQuarantineLocked()).toBe(true)
    expect(storage.getItem('q_save.corrupt.bak')).toBe('{not valid json')
    expect(() => coord.saveSlices(createDefaultSaveV1Slices(1000), 1000)).toThrow()
    expect(storage.getItem('q_save')).toBe('{not valid json')

    coord.clearQuarantineLock()
    expect(coord.isQuarantineLocked()).toBe(false)

    // Invalid schema envelope also triggers quarantine backup & lock.
    storage.setItem('q_save', JSON.stringify({ version: 2, savedAtMs: 100, slices: {} }))
    const badSchemaLoad = coord.loadFromRepository()
    expect(badSchemaLoad.ok).toBe(false)
    expect(coord.isQuarantineLocked()).toBe(true)
    expect(storage.getItem('q_save.corrupt.bak')).toContain('"version":2')
  })

  it('namespaces localStorage save keys by userId (hiep_khach_hanh.save.v1.<userId|guest>) and isolates accounts', () => {
    expect(resolveLocalSaveKey()).toBe('hiep_khach_hanh.save.v1.guest')
    expect(resolveLocalSaveKey(null)).toBe('hiep_khach_hanh.save.v1.guest')
    expect(resolveLocalSaveKey('user_abc')).toBe('hiep_khach_hanh.save.v1.user_abc')

    const storage = createInMemorySaveStorage()
    const repoA = new LocalSaveRepository(storage, resolveLocalSaveKey('user_a'))
    const repoB = new LocalSaveRepository(storage, resolveLocalSaveKey('user_b'))
    const coordA = new SaveCoordinator(repoA)
    const coordB = new SaveCoordinator(repoB)

    const slicesA = createDefaultSaveV1Slices(1000)
    slicesA.player.originId = 'thuong_gia'
    coordA.saveSlices(slicesA, 1000)

    expect(coordA.loadFromRepository().slices?.player.originId).toBe('thuong_gia')
    expect(coordB.loadFromRepository().ok).toBe(false)
  })

  it('persists equipped Gacha outfit spritePackId across save/load roundtrips and clamps/validates xinfaV3 deck invariants', async () => {
    const { OUTFIT_GACHA_CATALOG } = await import('@/data/cosmetics/outfitGachaCatalog')
    const { getOriginStarterKit } = await import('@/data/character/originsCatalog')
    const { createInitialXinfaPersistedState } = await import('@/core/xinfa/XinfaContracts')
    const { assertSaveEnvelopeV1Invariants } = await import('./invariants')
    const { XINFA_SCROLLS_BY_ID } = await import('@/data/xinfa/xinfaCatalogV3')

    const outfit = OUTFIT_GACHA_CATALOG.find(
      (item) => item.outfitId !== 'outfit_vo_mon_nam_default' && item.outfitId !== 'outfit_vo_mon_nu_default',
    )!
    const coord = new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage()))
    const slices = createDefaultM2SaveV1Slices(2_000)
    slices.wuxiaContent.cosmeticGacha = {
      ...slices.wuxiaContent.cosmeticGacha,
      ownedOutfitIds: [...slices.wuxiaContent.cosmeticGacha.ownedOutfitIds, outfit.outfitId],
      equippedOutfitId: outfit.outfitId,
      totalPulls: 1,
    }
    slices.player.spritePackId = outfit.spritePackId
    slices.player.originId = 'thu_sinh'
    delete slices.equipment.equipped.weapon
    slices.xinfaV3 = createInitialXinfaPersistedState()

    coord.saveSlices(slices, 2_500)
    const loaded = coord.loadFromRepository()
    expect(loaded.ok).toBe(true)
    expect(loaded.slices?.player.spritePackId).toBe(outfit.spritePackId)

    // Unarmed save with legacy xinfa payload missing basic skills falls back to origin starter skill (not forced fist).
    const legacyUnarmed = coord.serializeEnvelope(slices, 3_000)
    const rawMut = structuredClone(legacyUnarmed) as { slices: Record<string, unknown> }
    const seedXinfa = createInitialXinfaPersistedState()
    rawMut.slices.xinfaV3 = {
      ...seedXinfa,
      xinfaDeck: {
        mainScrollId: 'unowned_scroll',
        subScrollIds: [...seedXinfa.ownedScrollIds, ...seedXinfa.ownedScrollIds, 'unowned_sub'],
      },
      learnedSkillIds: ['vo_mon_legacy_removed'],
      equippedSkillLoadout: { ...seedXinfa.equippedSkillLoadout, slot1: 'vo_mon_legacy_removed' },
    }
    const migrated = coord.parseAndValidateEnvelope(rawMut)
    expect(migrated.ok).toBe(true)
    expect(migrated.slices?.xinfaV3?.xinfaDeck.mainScrollId).toBeNull()
    expect(migrated.slices?.xinfaV3?.xinfaDeck.subScrollIds).toEqual(seedXinfa.ownedScrollIds)
    expect(migrated.slices?.xinfaV3?.learnedSkillIds).toContain(getOriginStarterKit('thu_sinh').autoSkillId)

    // Direct invariant check rejects unowned or duplicate xinfaV3 deck scrolls.
    const firstHeartScroll = [...XINFA_SCROLLS_BY_ID.values()].find((s) => s.manualCategory !== 'martial_skill')!
    const badEnv = coord.serializeEnvelope(slices, 3_500)
    ;(badEnv.slices.xinfaV3 as { xinfaDeck: { mainScrollId: string | null; subScrollIds: string[] } }).xinfaDeck = {
      mainScrollId: firstHeartScroll.scrollId,
      subScrollIds: [firstHeartScroll.scrollId],
    }
    expect(() => assertSaveEnvelopeV1Invariants(badEnv)).toThrow(/xinfaV3\.xinfaDeck/)
  })
})
