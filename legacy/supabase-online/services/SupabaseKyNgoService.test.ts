// Focused regression tests for Wave 6A online fail-closed Supabase clients,
// Rig2D one-shot kneel_pray/drink_wine playback clamping, and Ky Ngo modal hotkey locking.

import kyNgoSecurityMigrationSql from '../../../supabase/migrations/202612160001_wuxia_ky_ngo_server_time_security.sql?raw'
import { describe, expect, it, vi } from 'vitest'
import { isWorldGlobalHotkeyBlocked } from '@/components/world/worldInteractResolver'
import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import {
  createDefaultKyNgoPlayerSlice,
  forceSpawnStepForTesting,
} from '@/core/ky-ngo'
import {
  createRig2dPlaybackState,
  resolveRig2dClipName,
  stepRig2dPlayback,
} from '@/game/ws3d/ws3dRig2dPlayback'
import { SupabaseCloudSaveService } from './SupabaseCloudSaveService'
import type { SupabaseConfig } from './SupabaseConfig'
import { SupabaseHttpError } from './SupabaseHttp'
import { SupabaseKyNgoService } from './SupabaseKyNgoService'
import type { StoredSupabaseSession } from './SupabaseSession'

const TEST_CONFIG: SupabaseConfig = {
  url: 'https://example.supabase.co',
  anonKey: 'test-anon-key',
}

const AUTH_SESSION: StoredSupabaseSession = {
  accessToken: 'jwt-online-token',
  refreshToken: 'jwt-refresh-token',
  sessionId: 'sess_1',
  userId: '11111111-1111-4111-8111-111111111111',
  mode: 'login',
}

const GUEST_SESSION: StoredSupabaseSession = {
  accessToken: 'guest-token',
  refreshToken: '',
  sessionId: 'guest_1',
  userId: 'guest-id',
  mode: 'guest',
}

const DUMMY_ENVELOPE = {
  version: 3,
  savedAtMs: 1_750_000_000_000,
  slices: {},
} as unknown as SaveEnvelopeV1

describe('Wave 6A: SupabaseCloudSaveService & fail-closed online SupabaseKyNgoService', () => {
  it('blocks Guest sessions and handles load, checkpoint, and CAS revision mismatch cleanly', async () => {
    const guestReq = vi.fn()
    const guestCloud = new SupabaseCloudSaveService({
      config: TEST_CONFIG,
      resolveSession: async () => GUEST_SESSION,
      request: guestReq,
    })
    expect(await guestCloud.loadCharacterSaveV3()).toMatchObject({
      ok: false,
      reason: 'unauthenticated_or_offline',
    })
    expect(await guestCloud.checkpointCharacterSaveV3({ envelope: DUMMY_ENVELOPE })).toMatchObject({
      ok: false,
      reason: 'unauthenticated_or_offline',
    })
    expect(guestReq).not.toHaveBeenCalled()

    const req = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        found: true,
        revision: 4,
        schemaVersion: 3,
        payload: DUMMY_ENVELOPE,
        payloadHash: 'abcd',
        savedAtMs: 1_750_000_000_000,
      })
      .mockResolvedValueOnce({
        ok: false,
        reason: 'cas_revision_mismatch',
        serverRevision: 7,
      })
      .mockResolvedValueOnce({
        ok: true,
        revision: 8,
        schemaVersion: 3,
      })

    const cloud = new SupabaseCloudSaveService({
      config: TEST_CONFIG,
      resolveSession: async () => AUTH_SESSION,
      request: req,
    })
    const loaded = await cloud.loadCharacterSaveV3()
    expect(loaded).toMatchObject({ ok: true, found: true, revision: 4 })
    expect(cloud.getCachedRevision(AUTH_SESSION.userId!)).toBe(4)

    const mismatch = await cloud.checkpointCharacterSaveV3({ envelope: DUMMY_ENVELOPE })
    expect(mismatch).toMatchObject({
      ok: false,
      reason: 'cas_revision_mismatch',
      serverRevision: 7,
    })
    expect(cloud.getCachedRevision(AUTH_SESSION.userId!)).toBe(7)

    const retried = await cloud.checkpointCharacterSaveV3({
      envelope: DUMMY_ENVELOPE,
      expectedRevision: 7,
    })
    expect(retried).toMatchObject({ ok: true, revision: 8 })
    expect(cloud.getCachedRevision(AUTH_SESSION.userId!)).toBe(8)

    // Subsequent clean autosave with different savedAtMs but identical slices + skipIfUnchanged skips RPC.
    const callsBeforeSkip = req.mock.calls.length
    const cleanRes = await cloud.checkpointCharacterSaveV3({
      envelope: { ...DUMMY_ENVELOPE, savedAtMs: DUMMY_ENVELOPE.savedAtMs + 45_000 },
      skipIfUnchanged: true,
    })
    expect(cleanRes).toMatchObject({ ok: true, skipped: true, revision: 8 })
    expect(req).toHaveBeenCalledTimes(callsBeforeSkip)
  })

  it('flushes cloud save with CAS retry before online RPC and fails closed on network/HTTP/auth errors without local minting', async () => {
    const nowMs = 1_750_000_000_000
    const cloudReq = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'cas_revision_mismatch', serverRevision: 3 })
      .mockResolvedValueOnce({ ok: true, revision: 4, schemaVersion: 3 })
    const cloud = new SupabaseCloudSaveService({
      config: TEST_CONFIG,
      resolveSession: async () => AUTH_SESSION,
      request: cloudReq,
    })

    const rpcReq = vi.fn().mockRejectedValueOnce(new SupabaseHttpError(503, 'service unavailable'))
    const kyNgoSvc = new SupabaseKyNgoService({
      config: TEST_CONFIG,
      cloudSave: cloud,
      resolveSession: async () => AUTH_SESSION,
      request: rpcReq,
    })

    const slice = createDefaultKyNgoPlayerSlice(nowMs)
    const spawn = forceSpawnStepForTesting(slice, 'kn_01', { nowMs })!
    const failedResolve = await kyNgoSvc.resolveAttempt({
      worldMode: 'online_hub',
      slice,
      choiceId: 'kn_01_secret_harvest_venom',
      nowMs: nowMs + 1000,
      permanentWuXing: 80,
      permanentFuYuan: 40,
      inventoryMaterials: { mat_doc_thao: 5 },
      getSaveEnvelopeForCloudFlush: () => DUMMY_ENVELOPE,
    })

    // Flushed cloud save twice (initial + CAS retry) before RPC.
    expect(cloudReq).toHaveBeenCalledTimes(2)
    // Strictly failed closed: NEVER fell back to local solo resolution or minted the manual!
    expect(failedResolve.ok).toBe(false)
    expect(failedResolve.consumedSpawn).toBe(false)
    expect(failedResolve.reason).toBe('http_503')
    expect(failedResolve.awardedScrollId).toBeUndefined()
    expect(slice.activeSpawn?.spawnId).toBe(spawn.spawnId)
    expect(slice.claimedManualScrollIds).toEqual([])

    // Also fails closed when Guest/offline in online_hub mode (never rolls local solo spawn).
    const guestKyNgo = new SupabaseKyNgoService({
      config: TEST_CONFIG,
      resolveSession: async () => GUEST_SESSION,
      request: vi.fn(),
    })
    const emptySlice = createDefaultKyNgoPlayerSlice(nowMs)
    const guestRoll = await guestKyNgo.rollOrFetchSpawn({
      worldMode: 'online_hub',
      slice: emptySlice,
      userId: 'guest',
      nowMs,
      currentZoneId: 'town_gia_hung',
      availableZoneIds: ['town_gia_hung'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 15 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
    })
    expect(guestRoll.activeSpawn).toBeNull()
    expect(guestRoll.spawnedNow).toBe(false)

    // Online rollOrFetchSpawn never sends client-spoofed clock, weather, or zone arrays to server RPC.
    const authRollReq = vi.fn().mockResolvedValueOnce({
      ok: true,
      spawnedNow: false,
      expiredPrevious: false,
      nextRollEligibleAtMs: nowMs + 60_000,
      activeSpawn: null,
    })
    const authRollKyNgo = new SupabaseKyNgoService({
      config: TEST_CONFIG,
      resolveSession: async () => AUTH_SESSION,
      request: authRollReq,
    })
    await authRollKyNgo.rollOrFetchSpawn({
      worldMode: 'online_hub',
      slice: createDefaultKyNgoPlayerSlice(nowMs),
      userId: AUTH_SESSION.userId!,
      nowMs,
      currentZoneId: 'town_gia_hung',
      availableZoneIds: ['town_gia_hung', 'sect_dao_hoa_dao'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 15 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 999,
      weather: 'clear',
    })
    const rollBody = JSON.parse(String((authRollReq.mock.calls[0]?.[2] as { body?: string })?.body ?? '{}'))
    expect(rollBody).toEqual({ p_current_zone_id: 'town_gia_hung' })

    // Remote abort propagates nextRollEligibleAtMs cleanly.
    const abortReq = vi.fn().mockResolvedValueOnce({
      ok: true,
      consumedSpawn: true,
      status: 'aborted',
      stepId: 'kn_01',
      chainId: 'kn_01_van_doc',
      narrativeKey: 'kyNgo.outcomes.abortedQuietly',
      nextRollEligibleAtMs: nowMs + 2_200_000,
    })
    const okKyNgo = new SupabaseKyNgoService({
      config: TEST_CONFIG,
      resolveSession: async () => AUTH_SESSION,
      request: abortReq,
    })
    const aborted = await okKyNgo.consumeOnAbort({
      worldMode: 'online_hub',
      slice,
      nowMs: nowMs + 2000,
      permanentFuYuan: 40,
      reason: 'modal_dismissed',
    })
    expect(aborted.consumedSpawn).toBe(true)
    expect(aborted.nextRollEligibleAtMs).toBe(nowMs + 2_200_000)
    expect(slice.activeSpawn).toBeNull()
    expect(slice.nextRollEligibleAtMs).toBe(nowMs + 2_200_000)

    // Wave 6D online parity: remote kn_05b resolution propagates consumedMaterials + clueWuXing,
    // and remote kn_06b passes p_minigame_passed and propagates ky_ngo_tidal_wave combatEffect.
    const w6dReq = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        consumedSpawn: true,
        status: 'gate_failed',
        stepId: 'kn_05b',
        chainId: 'kn_05_bao_vu',
        narrativeKey: 'kyNgo.steps.kn_05b.outcomeLowWuXing',
        clueKey: 'kyNgo.steps.kn_05b.clueWuXing',
        consumedMaterials: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
        reward: { silver: 320, sixArtsExp: { cong_tuong: 120 }, weaponMasteryExp: { amkhi: 120 } },
        combatEffect: { sourceId: 'kn_05b_kn_05b_forge_mechanism', vfxBurstKind: 'ky_ngo_needle_burst' },
        nextRollEligibleAtMs: nowMs + 2_500_000,
      })
      .mockResolvedValueOnce({
        ok: true,
        consumedSpawn: true,
        status: 'secret_success',
        stepId: 'kn_06b',
        chainId: 'kn_06_bich_hai',
        completedStepId: 'kn_06b',
        awardedScrollId: 'giang_ho_bich_hai_trieu_sinh_khuc',
        narrativeKey: 'kyNgo.steps.kn_06b.outcomeSecret',
        reward: { scrollId: 'giang_ho_bich_hai_trieu_sinh_khuc', sixArtsExp: { cam_nghe: 150 } },
        combatEffect: { sourceId: 'kn_06b_kn_06b_harmonize_tide', vfxBurstKind: 'ky_ngo_tidal_wave' },
        sfxIds: ['sfx_climax_bich_hai', 'btse_levelup01'],
        nextRollEligibleAtMs: nowMs + 3_000_000,
      })
    const w6dSvc = new SupabaseKyNgoService({
      config: TEST_CONFIG,
      resolveSession: async () => AUTH_SESSION,
      request: w6dReq,
    })
    const onlineSlice = createDefaultKyNgoPlayerSlice(nowMs)
    forceSpawnStepForTesting(onlineSlice, 'kn_05b', { nowMs })
    const remote5b = await w6dSvc.resolveAttempt({
      worldMode: 'online_hub',
      slice: onlineSlice,
      choiceId: 'kn_05b_forge_mechanism',
      nowMs: nowMs + 3000,
      permanentWuXing: 54,
      permanentFuYuan: 20,
    })
    expect(remote5b.consumedMaterials).toEqual({ huyen_thiet_tinh: 4, doan_bao_thach: 2 })
    expect(remote5b.clueKey).toBe('kyNgo.steps.kn_05b.clueWuXing')
    expect(remote5b.combatEffect?.vfxBurstKind).toBe('ky_ngo_needle_burst')
    expect(onlineSlice.activeSpawn).toBeNull()

    forceSpawnStepForTesting(onlineSlice, 'kn_06b', { nowMs: nowMs + 4000 })
    const remote6b = await w6dSvc.resolveAttempt({
      worldMode: 'online_hub',
      slice: onlineSlice,
      choiceId: 'kn_06b_harmonize_tide',
      nowMs: nowMs + 5000,
      permanentWuXing: 60,
      permanentFuYuan: 20,
      minigamePassed: true,
    })
    const lastCallBody = JSON.parse(String((w6dReq.mock.calls[1]?.[2] as { body?: string })?.body ?? '{}'))
    expect(lastCallBody.p_minigame_passed).toBe(true)
    expect(remote6b.awardedScrollId).toBe('giang_ho_bich_hai_trieu_sinh_khuc')
    expect(remote6b.combatEffect?.vfxBurstKind).toBe('ky_ngo_tidal_wave')
    expect(onlineSlice.completedStepIds).toContain('kn_06b')
    expect(onlineSlice.claimedManualScrollIds).toContain('giang_ho_bich_hai_trieu_sinh_khuc')
  })
})

describe('Wave 6A: Rig2D one-shot kneel_pray/drink_wine playback & Ky Ngo modal hotkey guard', () => {
  it('treats kneel_pray and drink_wine as one-shot clips that hold their final frame instead of looping to frame 0', () => {
    const hasClip = (c: string) => c === 'idle' || c === 'kneel_pray' || c === 'drink_wine'
    const getDuration = (c: string) => (c === 'kneel_pray' ? 1.6 : c === 'drink_wine' ? 3.333 : 1.0)

    const kneelState = createRig2dPlaybackState()
    const k1 = stepRig2dPlayback(kneelState, {
      dtSec: 0.5,
      requestedClip: 'kneel_pray',
      hasClip,
      getDurationSec: getDuration,
      animSeq: 1,
    })
    expect(k1.loop).toBe(false)
    const k2 = stepRig2dPlayback(kneelState, {
      dtSec: 1.8,
      requestedClip: 'kneel_pray',
      hasClip,
      getDurationSec: getDuration,
      animSeq: 1,
    })
    expect(k2.loop).toBe(false)
    expect(k2.normalizedTimeSec).toBeCloseTo(1.6, 4)

    const drinkState = createRig2dPlaybackState()
    const d0 = stepRig2dPlayback(drinkState, {
      dtSec: 0.1,
      requestedClip: 'drink_wine',
      hasClip,
      getDurationSec: getDuration,
      animSeq: 2,
    })
    expect(d0.loop).toBe(false)
    const d1 = stepRig2dPlayback(drinkState, {
      dtSec: 4.0,
      requestedClip: 'drink_wine',
      hasClip,
      getDurationSec: getDuration,
      animSeq: 2,
    })
    expect(d1.loop).toBe(false)
    expect(d1.normalizedTimeSec).toBeCloseTo(3.333, 3)

    // Fallback chains work cleanly on packs lacking kneel_pray or drink_wine.
    expect(resolveRig2dClipName((c) => c === 'bow' || c === 'idle', 'kneel_pray')).toBe('bow')
    expect(resolveRig2dClipName((c) => c === 'art_tuu_nghe' || c === 'idle', 'drink_wine')).toBe(
      'art_tuu_nghe',
    )
  })

  it('blocks world global hotkeys while kyNgoModalOpen is true', () => {
    expect(
      isWorldGlobalHotkeyBlocked({
        repeat: false,
        offlineReportOpen: false,
        confirmReturnTitleOpen: false,
        activeNpcDialogOpen: false,
        relayModalOpen: false,
        settingsDrawerOpen: false,
        poolPopoverOpen: false,
        activeIslandStationOpen: false,
        escortModalOpen: false,
        mountModalOpen: false,
        overworldFishingOpen: false,
        kyNgoModalOpen: true,
      }),
    ).toBe(true)
  })

  it('ships server-authoritative clock/weather/zone-unlock security in migration 202612160001', () => {
    expect(kyNgoSecurityMigrationSql).toContain('CREATE OR REPLACE FUNCTION public._ky_ngo_server_zone_weather(')
    expect(kyNgoSecurityMigrationSql).toContain("WHEN p_zone_id = 'dong_phu_vo_luong_son' THEN 'clear'")
    expect(kyNgoSecurityMigrationSql).toContain("ARRAY['sect_cai_bang', 'sect_dao_hoa_dao', 'sect_ngu_doc']")
    expect(kyNgoSecurityMigrationSql).toContain("ARRAY['zone_starter_courtyard', 'tieu_vien_gia_vien']::TEXT[]")
    expect(kyNgoSecurityMigrationSql).toContain('v_tod01 := (v_now_sec / v_day_dur_sec) - floor(v_now_sec / v_day_dur_sec);')
    expect(kyNgoSecurityMigrationSql).toContain('v_effective_current_zone_id := v_auth_zones[1];')
    expect(kyNgoSecurityMigrationSql).toContain('REVOKE ALL ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) FROM PUBLIC, anon;')
    expect(kyNgoSecurityMigrationSql).toContain('GRANT EXECUTE ON FUNCTION public.ky_ngo_roll_or_fetch_v1(TEXT, TEXT[], DOUBLE PRECISION, INTEGER, TEXT) TO authenticated;')
  })
})
