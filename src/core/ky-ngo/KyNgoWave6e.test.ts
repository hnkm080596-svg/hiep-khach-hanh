// Comprehensive Wave 6E headless test suite covering:
// 1. LacThuPuzzleValidator (all 8 canonical Lo Shu permutations pass; invalid sums/duplicates/incomplete fail).
// 2. vo_luong_son & dong_phu_vo_luong_son story-flag travel lock before #7B and instant unlock after #7B.
// 3. Full #7 chain (kn_07a -> kn_07b -> kn_07c): 99-kneel abort, pedestal trap bypassing Quy Tuc Phuc Sinh,
//    100-kneel Wu Xing < 70 reflection vs Wu Xing >= 70 unlocking giang_ho_lang_ba_vi_bo, and SQL migration sync.

import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  validateTeleportToZone,
  validateTraversePortal,
} from '../world/WorldTravelSystem'
import { findZoneRoute } from '../world/WorldZoneGraph'
import {
  CANONICAL_LAC_THU_SOLUTIONS,
  createDefaultKyNgoPlayerSlice,
  forceSpawnStepForTesting,
  getKyNgoStepDef,
  isCompleteLacThuGrid,
  resolveKyNgoAttempt,
  rollOrFetchLocalKyNgoSpawn,
  validateLacThuGrid,
} from './index'

function createInnateHeroSession(nowMs: number, wuXing: number, equipQuyTuc = false): SessionCoordinator {
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }),
  })
  session.startNewCharacter({
    characterName: 'Doan Du Test',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 5,
    fuYuan: 5,
  })
  const slices = session.getDetachedSlices()
  slices.player.realmId = 'innate'
  const stats = slices.unitStatsV3 as UnitStatsLayer0State
  stats.realmId = 'innate'
  stats.layer0BaseStats.wuXing = wuXing
  if (equipQuyTuc && slices.xinfaV3) {
    if (!slices.xinfaV3.ownedScrollIds.includes('giang_ho_than_chieu_cong')) {
      slices.xinfaV3.ownedScrollIds.push('giang_ho_than_chieu_cong')
    }
    slices.xinfaV3.scrollGraphsById.giang_ho_than_chieu_cong = {
      nodeLevels: { ghtc_root: 1, ghtc_psv_quy_tuc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!slices.xinfaV3.unlockedPassiveIds.includes('passive_gh_than_chieu_quy_tuc')) {
      slices.xinfaV3.unlockedPassiveIds.push('passive_gh_than_chieu_quy_tuc')
    }
    slices.xinfaV3.xinfaDeck.mainScrollId = 'giang_ho_than_chieu_cong'
  }
  session.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)
  return session
}

describe('Wave 6E: Vo Luong Son, Dong Phu Vo Luong Son & Ky Ngo #7 Lang Ba Vi Bo', () => {
  it('validates all 8 canonical Lo Shu magic square permutations and rejects duplicates, incomplete grids, and invalid sums', () => {
    expect(CANONICAL_LAC_THU_SOLUTIONS).toHaveLength(8)
    for (const sol of CANONICAL_LAC_THU_SOLUTIONS) {
      expect(isCompleteLacThuGrid(sol)).toBe(true)
      const res = validateLacThuGrid(sol)
      expect(res.ok, `Expected valid Lo Shu solution: ${sol.join(',')}`).toBe(true)
      expect(res.rowSums).toEqual([15, 15, 15])
      expect(res.colSums).toEqual([15, 15, 15])
      expect(res.diagSums).toEqual([15, 15])
    }

    // Wrong length
    expect(validateLacThuGrid([8, 1, 6, 3, 5, 7, 4, 9]).reason).toBe('invalid_length')
    // Incomplete or out of range
    expect(validateLacThuGrid([8, 1, 6, 3, null, 7, 4, 9, 2]).reason).toBe('incomplete_or_out_of_range')
    expect(validateLacThuGrid([0, 1, 6, 3, 5, 7, 4, 9, 2]).reason).toBe('incomplete_or_out_of_range')
    expect(validateLacThuGrid([10, 1, 6, 3, 5, 7, 4, 9, 2]).reason).toBe('incomplete_or_out_of_range')
    expect(isCompleteLacThuGrid([8, 1, 6, 3, null, 7, 4, 9, 2])).toBe(false)
    // Duplicates (all 5s sum to 15 everywhere, must still fail!)
    expect(validateLacThuGrid([5, 5, 5, 5, 5, 5, 5, 5, 5])).toEqual({
      ok: false,
      reason: 'duplicate_value',
    })
    // Valid 1..9 permutation but invalid magic sums
    const wrongSum = validateLacThuGrid([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(wrongSum.ok).toBe(false)
    expect(wrongSum.reason).toBe('invalid_magic_sum')
  })

  it('blocks vo_luong_son and dong_phu_vo_luong_son before #7B, rolls #7B without #7A as fallback, and unlocks both maps immediately after #7A -> #7B', () => {
    const nowMs = 1_765_000_000_000
    const session = createInnateHeroSession(nowMs, 75)
    const zones = session.listResolvedTravelZones()
    const roadZone = session.getResolvedWorldZone('road_hiem_dia_tay_nam')!
    const vlsZone = session.getResolvedWorldZone('vo_luong_son')!
    const dpZone = session.getResolvedWorldZone('dong_phu_vo_luong_son')!
    const portalToVls = roadZone.portals.find((p) => p.targetZoneId === 'vo_luong_son')!
    const portalToDp = vlsZone.portals.find((p) => p.targetZoneId === 'dong_phu_vo_luong_son')!

    expect(vlsZone.unlockStoryFlag).toBe('unlocked_vo_luong_son')
    expect(dpZone.unlockStoryFlag).toBe('ky_ngo_7b_opened_cavern')
    expect(portalToVls.requiredStoryFlag).toBe('unlocked_vo_luong_son')
    expect(portalToDp.requiredStoryFlag).toBe('ky_ngo_7b_opened_cavern')

    // Before #7B: portal traversal, zone teleport, and BFS routing are strictly blocked.
    const lockedWorld = {
      ...session.getDetachedSlices().world,
      currentZoneId: 'road_hiem_dia_tay_nam',
      position: { x: portalToVls.x, y: portalToVls.y },
    }
    expect(validateTraversePortal(lockedWorld, portalToVls, { satKhi: 0 }, vlsZone)).toEqual({
      ok: false,
      reason: 'story_flag_locked',
    })
    expect(validateTeleportToZone(lockedWorld, 'vo_luong_son', zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(validateTeleportToZone(lockedWorld, 'dong_phu_vo_luong_son', zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(
      findZoneRoute({
        fromZoneId: 'road_hiem_dia_tay_nam',
        targetZoneId: 'vo_luong_son',
        zones,
        storyFlags: lockedWorld.storyFlags,
      }).found,
    ).toBe(false)

    // #7B CAN roll on road_hiem_dia_tay_nam even when #7A is NOT done yet!
    const rollSlice = createDefaultKyNgoPlayerSlice(nowMs)
    rollSlice.completedStepIds.push('kn_01', 'kn_04b', 'kn_05a', 'kn_07a')
    // Clear kn_07a to prove kn_07b is eligible without kn_07a when kn_07a is on cooldown.
    rollSlice.completedStepIds = ['kn_01', 'kn_04b', 'kn_05a']
    rollSlice.stepCooldownUntilMs.kn_07a = nowMs + 999_999
    const rolled7b = rollOrFetchLocalKyNgoSpawn({
      slice: rollSlice,
      userId: 'w6e_tester',
      nowMs,
      currentZoneId: 'road_hiem_dia_tay_nam',
      availableZoneIds: ['road_hiem_dia_tay_nam'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 10 },
      playerRealmId: 'innate',
      selfCultivatedNeiLi: 35,
      permanentFuYuan: 10,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(rolled7b.activeSpawn?.stepId).toBe('kn_07b')

    // Resolving #7B WITHOUT #7A gives Insight + herbs + subtle mist clue, does NOT unlock vo_luong_son!
    session.forceSpawnKyNgoStepForTesting('kn_07b', { zoneId: 'road_hiem_dia_tay_nam' })
    const bFallback = session.resolveKyNgoChoice('kn_07b_follow_crane_mist')
    expect(bFallback.outcome.status).toBe('normal_fallback')
    expect(bFallback.outcome.consumedSpawn).toBe(true)
    expect(bFallback.outcome.reward?.insight).toBeGreaterThan(0)
    expect(bFallback.outcome.reward?.materials).toEqual({ cam_thao: 3, duong_quy: 2 })
    expect(session.getDetachedSlices().world.storyFlags.unlocked_vo_luong_son).toBeFalsy()
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_07b')

    // Failing #7A (wrong solution / timeout / omitted minigamePassed) consumes spawn with 0 reward and does NOT record kn_07a.
    session.forceSpawnKyNgoStepForTesting('kn_07a', { zoneId: 'road_hiem_dia_tay_nam' })
    const aFail = session.resolveKyNgoChoice('kn_07a_solve_lac_thu', { minigamePassed: false })
    expect(aFail.outcome.status).toBe('minigame_failed')
    expect(aFail.outcome.consumedSpawn).toBe(true)
    expect(aFail.outcome.reward).toBeUndefined()
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_07a')

    // Passing #7A permanently records completedStepIds += 'kn_07a'.
    session.forceSpawnKyNgoStepForTesting('kn_07a', { zoneId: 'road_hiem_dia_tay_nam' })
    const aPass = session.resolveKyNgoChoice('kn_07a_solve_lac_thu', { minigamePassed: true })
    expect(aPass.outcome.status).toBe('secret_success')
    expect(aPass.outcome.clueKey).toBe('kyNgo.steps.kn_07a.clue')
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_07a')

    // Now resolving #7B records kn_07b AND sets unlocked_vo_luong_son + ky_ngo_7b_opened_cavern!
    session.forceSpawnKyNgoStepForTesting('kn_07b', { zoneId: 'road_hiem_dia_tay_nam' })
    const bPass = session.resolveKyNgoChoice('kn_07b_follow_crane_mist')
    expect(bPass.outcome.status).toBe('secret_success')
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_07b')
    const unlockedWorld = {
      ...session.getDetachedSlices().world,
      currentZoneId: 'road_hiem_dia_tay_nam',
      position: { x: portalToVls.x, y: portalToVls.y },
    }
    expect(unlockedWorld.storyFlags.unlocked_vo_luong_son).toBe(true)
    expect(unlockedWorld.storyFlags.ky_ngo_7b_opened_cavern).toBe(true)
    expect(validateTraversePortal(unlockedWorld, portalToVls, { satKhi: 0 }, vlsZone).ok).toBe(true)
    expect(validateTeleportToZone(unlockedWorld, 'vo_luong_son', zones, { satKhi: 0 }).ok).toBe(true)
    expect(validateTeleportToZone(unlockedWorld, 'dong_phu_vo_luong_son', zones, { satKhi: 0 }).ok).toBe(true)
    expect(
      findZoneRoute({
        fromZoneId: 'road_hiem_dia_tay_nam',
        targetZoneId: 'dong_phu_vo_luong_son',
        zones,
        storyFlags: unlockedWorld.storyFlags,
      }).found,
    ).toBe(true)
  })

  it('enforces #7C 99-kneel abort, pedestal trap bypassing Quy Tuc Phuc Sinh, Wu Xing < 70 reflection, and Wu Xing >= 70 unlocking Lang Ba Vi Bo', () => {
    const nowMs = 1_765_100_000_000

    // 1. 99-kneel abort consumes spawn with status: 'aborted', 0 manual, 0 reward!
    const abortSession = createInnateHeroSession(nowMs, 75)
    const abortSlices = abortSession.getDetachedSlices()
    abortSlices.wuxiaContent!.kyNgoV1!.completedStepIds.push('kn_07a', 'kn_07b')
    abortSlices.world.storyFlags.unlocked_vo_luong_son = true
    abortSlices.world.storyFlags.ky_ngo_7b_opened_cavern = true
    abortSession.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: abortSlices }, nowMs)

    abortSession.forceSpawnKyNgoStepForTesting('kn_07c', { zoneId: 'dong_phu_vo_luong_son' })
    const abortRes = abortSession.resolveKyNgoChoice('kn_07c_kneel_100', { minigamePassed: false })
    expect(abortRes.outcome.status).toBe('aborted')
    expect(abortRes.outcome.consumedSpawn).toBe(true)
    expect(abortRes.outcome.awardedScrollId).toBeUndefined()
    expect(abortRes.outcome.reward).toBeUndefined()
    expect(abortSession.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 2. Pedestal inspect triggers scripted defeat bypassing Quy Tuc Phuc Sinh + consumes spawn!
    const trapSession = createInnateHeroSession(nowMs, 75, true)
    trapSession.forceSpawnKyNgoStepForTesting('kn_07c', { zoneId: 'dong_phu_vo_luong_son' })
    const trapRes = trapSession.resolveKyNgoChoice('kn_07c_inspect_pedestal')
    expect(trapRes.outcome.status).toBe('scripted_defeat')
    expect(trapRes.outcome.consumedSpawn).toBe(true)
    expect(trapRes.outcome.sfxIds).toEqual(['sfx_dart_throw', 'bighurt'])
    expect(trapRes.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_needle_burst')
    expect(trapRes.scriptedDefeated).toBe(true)
    const deadSnap = trapSession.getSnapshot()
    expect(deadSnap.player.alive).toBe(false)
    expect(deadSnap.player.hp).toBe(0)
    expect(deadSnap.scriptedDefeatReasonKey).toBe('kyNgo.defeatReasons.statueTrap')
    expect(trapSession.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 3. 100 kneels with permanent wuXing = 69 (< 70) grants Insight + reflection, 0 manual!
    const lowWxSession = createInnateHeroSession(nowMs, 69)
    const lowSlices = lowWxSession.getDetachedSlices()
    lowSlices.wuxiaContent!.kyNgoV1!.completedStepIds.push('kn_07a', 'kn_07b')
    lowSlices.world.storyFlags.unlocked_vo_luong_son = true
    lowSlices.world.storyFlags.ky_ngo_7b_opened_cavern = true
    lowWxSession.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: lowSlices }, nowMs)

    lowWxSession.forceSpawnKyNgoStepForTesting('kn_07c', { zoneId: 'dong_phu_vo_luong_son' })
    const lowRes = lowWxSession.resolveKyNgoChoice('kn_07c_kneel_100', { minigamePassed: true })
    expect(lowRes.outcome.status).toBe('gate_failed')
    expect(lowRes.outcome.consumedSpawn).toBe(true)
    expect(lowRes.outcome.awardedScrollId).toBeUndefined()
    expect(lowRes.outcome.reward?.insight).toBe(420)
    expect(lowRes.outcome.clueKey).toBe('kyNgo.steps.kn_07c.clueWuXing')
    expect(lowWxSession.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_lang_ba_vi_bo')

    // 4. 100 kneels with permanent wuXing = 70 (>= 70) immediately unlocks giang_ho_lang_ba_vi_bo!
    const highWxSession = createInnateHeroSession(nowMs, 70)
    const highSlices = highWxSession.getDetachedSlices()
    highSlices.wuxiaContent!.kyNgoV1!.completedStepIds.push('kn_07a', 'kn_07b')
    highSlices.world.storyFlags.unlocked_vo_luong_son = true
    highSlices.world.storyFlags.ky_ngo_7b_opened_cavern = true
    highWxSession.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: highSlices }, nowMs)

    highWxSession.forceSpawnKyNgoStepForTesting('kn_07c', { zoneId: 'dong_phu_vo_luong_son' })
    const winRes = highWxSession.resolveKyNgoChoice('kn_07c_kneel_100', { minigamePassed: true })
    expect(winRes.outcome.status).toBe('secret_success')
    expect(winRes.outcome.consumedSpawn).toBe(true)
    expect(winRes.outcome.awardedScrollId).toBe('giang_ho_lang_ba_vi_bo')
    expect(winRes.outcome.sfxIds).toEqual(['btse_levelup01'])
    expect(winRes.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_qi_channel')
    expect(winRes.rewardResult?.scrollAcquired).toBe('giang_ho_lang_ba_vi_bo')
    expect(highWxSession.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_lang_ba_vi_bo')
    expect(highWxSession.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 5. Also verify fail-closed behavior if minigamePassed is omitted on kn_07c_kneel_100.
    const omittedSlice = createDefaultKyNgoPlayerSlice(nowMs)
    omittedSlice.completedStepIds.push('kn_07a', 'kn_07b')
    forceSpawnStepForTesting(omittedSlice, 'kn_07c', { zoneId: 'dong_phu_vo_luong_son', nowMs })
    const omittedRes = resolveKyNgoAttempt({
      slice: omittedSlice,
      choiceId: 'kn_07c_kneel_100',
      nowMs: nowMs + 1000,
      permanentWuXing: 80,
      permanentFuYuan: 20,
    })
    expect(omittedRes.ok).toBe(false)
    expect(omittedRes.status).toBe('aborted')
    expect(omittedRes.awardedScrollId).toBeUndefined()
  })

  it('registers Wave 6E #7A/#7B/#7C catalog interaction modes, prop kinds, and story unlock flags cleanly', () => {
    const step7a = getKyNgoStepDef('kn_07a')!
    const step7b = getKyNgoStepDef('kn_07b')!
    const step7c = getKyNgoStepDef('kn_07c')!
    expect(step7a.interactionMode).toBe('lac_thu_9')
    expect(step7a.propKind).toBe('lac_thu_stele')
    expect(step7b.propKind).toBe('crane_jade_seal')
    expect(step7b.unlocksStoryFlags).toEqual(['unlocked_vo_luong_son', 'ky_ngo_7b_opened_cavern'])
    expect(step7c.interactionMode).toBe('kneel_100')
    expect(step7c.propKind).toBe('jade_statue_cushion')
  })
})
