// Comprehensive Wave 6D test suite for:
// - Ky Ngo #5 Bao Vu Le Hoa Cham (kn_05a -> kn_05b): real 3D 3-robber ambush, engaged TTL grace,
//   independent 5B roll, chained fallback, 3-gate craft check (cong_tuong >= 100, amkhi >= 80,
//   4 huyen_thiet_tinh + 2 doan_bao_thach) with zero deduction on fail, exact deduction on pass, Wu Xing >= 55 gate.
// - Ky Ngo #6 Bich Hai Trieu Sinh Khuc (kn_06a -> kn_06b): Ky Ban Go duel with zero Wu Xing mutation,
//   moonlit_night only roll predicate, independent 6B roll, chained fallback without opening Cam Dai,
//   bespoke kn06_bich_hai_trieu_sinh track, tidal wave HDR VFX, and Wu Xing >= 60 gate.

import { describe, expect, it } from 'vitest'
import { KN06_BICH_HAI_TRIEU_SINH_TRACK_ID } from '../homestead/CamDaiChallengeCharts'
import { CAM_DAI_RHYTHM_CHARTS, getCamDaiChartByTrackId } from '../homestead/CamDaiRhythmEngine'
import { computeKyBanReward, createKyBanGomokuSession } from '../homestead/KyBanGomokuEngine'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import {
  createDefaultKyNgoPlayerSlice,
  getKyNgoStepDef,
  KY_NGO_5A_AMBUSH_TAG,
  rollOrFetchLocalKyNgoSpawn,
  type KyNgoStepId,
} from './index'

const NOW_MS = 1_765_000_000_000

function createWave6dSession(opts: {
  readonly realmId?: 'postnatal' | 'innate' | 'grandmaster'
  readonly wuXing?: number
  readonly fuYuan?: number
  readonly materials?: Readonly<Record<string, number>>
  readonly sixArtScores?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly weaponMasteries?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly completedStepIds?: readonly KyNgoStepId[]
  readonly zoneId?: string
  readonly position?: { readonly x: number; readonly y: number }
  readonly hpRatio?: number
  readonly maxCombatHero?: boolean
} = {}): { readonly session: SessionCoordinator; readonly advanceMs: (deltaMs: number) => void } {
  let wall = NOW_MS
  let mono = 0
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => wall, monotonicNow: () => mono }),
  })
  session.startNewCharacter({
    characterName: 'Wave6D Hero',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 5,
    fuYuan: 5,
  })
  const slices = session.getDetachedSlices()
  const stats = slices.unitStatsV3 as UnitStatsLayer0State
  if (opts.realmId) {
    slices.player.realmId = opts.realmId
    stats.realmId = opts.realmId
  }
  if (opts.wuXing !== undefined) stats.layer0BaseStats.wuXing = opts.wuXing
  if (opts.fuYuan !== undefined) stats.layer0BaseStats.fuYuan = opts.fuYuan
  if (opts.maxCombatHero) {
    stats.layer = 12
    stats.layer0BaseStats.tiLi = 120
    stats.layer0BaseStats.genGu = 120
    stats.layer0BaseStats.shenFa = 120
    stats.layer0BaseStats.neiLi = 120
    stats.layer0WeaponMasteries.quyen = 100
    stats.layer0WeaponMasteries.kiem = 100
  }
  if (opts.weaponMasteries) {
    for (const [k, v] of Object.entries(opts.weaponMasteries)) {
      if (typeof v === 'number') stats.layer0WeaponMasteries[k as WeaponMasteryKey] = v
    }
  }
  if (opts.sixArtScores && slices.sixArtsHomestead) {
    for (const [k, v] of Object.entries(opts.sixArtScores)) {
      if (typeof v === 'number') slices.sixArtsHomestead.sixArts[k as SixArtKey].score = v
    }
  }
  if (opts.materials && slices.equipment) {
    for (const [k, v] of Object.entries(opts.materials)) {
      slices.equipment.materials[k] = v
    }
  }
  if (opts.completedStepIds && slices.wuxiaContent?.kyNgoV1) {
    slices.wuxiaContent.kyNgoV1.completedStepIds.push(...opts.completedStepIds)
  }
  if (opts.zoneId) {
    slices.world.currentZoneId = opts.zoneId
    if (!slices.world.unlockedZoneIds.includes(opts.zoneId)) {
      slices.world.unlockedZoneIds.push(opts.zoneId)
    }
  }
  if (opts.position) {
    slices.world.position = { ...opts.position }
  }
  if (opts.hpRatio !== undefined) {
    slices.combat.lastHpRatio = opts.hpRatio
  }
  wall += 1000
  mono += 1000
  session.restoreAndSettle({ version: 3, savedAtMs: wall, slices }, wall)
  return {
    session,
    advanceMs: (deltaMs: number) => {
      wall += deltaMs
      mono += deltaMs
    },
  }
}

describe('Wave 6D: Ky Ngo #5 Bao Vu Le Hoa Cham (kn_05a -> kn_05b)', () => {
  it('kn_05a settles real WorldCombatRuntime 3-robber victory across engaged TTL grace, marks kn_05a, grants +4 fuYuan, cong_tuong 120 EXP, and tinh_luyen_thiet x2', () => {
    const step = getKyNgoStepDef('kn_05a')!
    expect(step.spawnZones).toEqual(['road_so_cap_giang_nam', 'town_lac_duong'])
    expect(step.propKind).toBe('blueprint_crate')
    expect(step.interactionMode).toBe('combat_wave')
    expect(step.introSfxId).toBe('q_blacksmith_01')

    const { session, advanceMs } = createWave6dSession({
      realmId: 'postnatal',
      wuXing: 20,
      fuYuan: 12,
      zoneId: 'road_so_cap_giang_nam',
      position: { x: 2100, y: 1085 },
      maxCombatHero: true,
    })
    const beforeFy = session.getKyNgoSnapshot().permanentFuYuan
    const spawn = session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'road_so_cap_giang_nam' })!

    // Advance to 10s before original 18m TTL, then start combat trial (engaged grace extends expiresAtMs!).
    advanceMs(spawn.expiresAtMs - (NOW_MS + 1000) - 10_000)
    const started = session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint')
    expect(started.ok).toBe(true)
    expect(started.state?.dynamicTag).toBe(KY_NGO_5A_AMBUSH_TAG)
    expect(started.state?.totalEnemies).toBe(3)

    const robbers = session
      .getSnapshot()
      .enemies.filter((e) => e.id.startsWith(`${KY_NGO_5A_AMBUSH_TAG}_robber_`))
    expect(robbers).toHaveLength(3)
    expect(robbers.every((e) => e.spritePackId === 'mob_dao_khach_giang_ho')).toBe(true)

    // Fight for real via WorldCombatRuntime attacks until all 3 robbers fall!
    const seenCounts = new Set<number>([3])
    session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
    for (let i = 0; i < 400; i += 1) {
      const snap = session.getSnapshot()
      const target = snap.enemies.find(
        (e) => e.alive && e.id.startsWith(`${KY_NGO_5A_AMBUSH_TAG}_robber_`),
      )
      if (!target) break
      session.dispatchCommand({ kind: 'select_target', actorId: target.id, engage: true })
      session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
      advanceMs(100)
      session.stepFrame(100)
      const rem = session.getActiveKyNgoCombatTrial()?.remainingEnemies
      if (typeof rem === 'number') seenCounts.add(rem)
    }

    expect(seenCounts.has(2) || seenCounts.has(1)).toBe(true)
    const settled = session.consumePendingKyNgoCombatResolution()
    expect(settled?.kind).toBe('resolved')
    expect(settled?.settlement.result).toBe('victory')
    if (settled?.kind === 'resolved') {
      expect(settled.outcome.status).toBe('secret_success')
      expect(settled.outcome.completedStepId).toBe('kn_05a')
      expect(settled.outcome.clueKey).toBe('kyNgo.steps.kn_05a.clue')
      expect(settled.outcome.reward?.sixArtsExp?.cong_tuong).toBe(120)
      expect(settled.outcome.reward?.materials?.tinh_luyen_thiet).toBe(2)
      expect(settled.outcome.reward?.fuYuanDelta).toBe(4)
    }
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_05a')
    expect(session.getKyNgoSnapshot().permanentFuYuan).toBe(beforeFy + 4)
    expect(session.getDetachedSlices().equipment?.materials.tinh_luyen_thiet).toBeGreaterThanOrEqual(2)
    expect(session.getDetachedSlices().sixArtsHomestead?.sixArts.cong_tuong.exp).toBeGreaterThan(0)
    expect(session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_5A_AMBUSH_TAG)).toBe(false)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_05a fails closed when combatWon omitted and consumes spawn with 0 reward on defeat, zone flee, or walk away', () => {
    // 1. Fail-closed when combatWon is omitted.
    const omitCase = createWave6dSession({ zoneId: 'town_lac_duong' })
    omitCase.session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'town_lac_duong' })
    const omitRes = omitCase.session.resolveKyNgoChoice('kn_05a_reclaim_blueprint')
    expect(omitRes.outcome.status).toBe('combat_failed')
    expect(omitRes.outcome.reward).toBeUndefined()
    expect(omitCase.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_05a')
    expect(omitCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 2. Real combat defeat cleans up robbers and consumes spawn with 0 reward.
    const defeatCase = createWave6dSession({
      zoneId: 'road_so_cap_giang_nam',
      position: { x: 2100, y: 1085 },
      hpRatio: 0.05,
    })
    defeatCase.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
    defeatCase.session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'road_so_cap_giang_nam' })
    defeatCase.session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint')
    for (let i = 0; i < 120 && defeatCase.session.getSnapshot().player.alive; i += 1) {
      defeatCase.advanceMs(100)
      defeatCase.session.stepFrame(100)
    }
    expect(defeatCase.session.getSnapshot().player.alive).toBe(false)
    const defeatSettled = defeatCase.session.consumePendingKyNgoCombatResolution()
    expect(defeatSettled?.settlement.result).toBe('defeat')
    if (defeatSettled?.kind === 'resolved') {
      expect(defeatSettled.outcome.status).toBe('combat_failed')
      expect(defeatSettled.outcome.reward).toBeUndefined()
    }
    expect(defeatCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_5A_AMBUSH_TAG)).toBe(false)
    expect(defeatCase.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_05a')

    // 3. Fleeing zone mid-fight cleans up robbers, combat_failed, 0 reward.
    const fleeCase = createWave6dSession({ zoneId: 'road_so_cap_giang_nam', position: { x: 2100, y: 1085 } })
    fleeCase.session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'road_so_cap_giang_nam' })
    fleeCase.session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint')
    expect(fleeCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_5A_AMBUSH_TAG)).toBe(true)
    expect(fleeCase.session.respawnPlayer('town_gia_hung').ok).toBe(true)
    const fleeSettled = fleeCase.session.consumePendingKyNgoCombatResolution()
    expect(fleeSettled?.settlement.result).toBe('fled')
    expect(fleeCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_5A_AMBUSH_TAG)).toBe(false)
    expect(fleeCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 4. Walk away consumes spawn cleanly with 0 reward.
    const walkCase = createWave6dSession({ zoneId: 'town_lac_duong' })
    walkCase.session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'town_lac_duong' })
    const walkRes = walkCase.session.resolveKyNgoChoice('kn_05a_walk_away')
    expect(walkRes.outcome.status).toBe('normal_fallback')
    expect(walkRes.outcome.reward).toBeUndefined()
    expect(walkCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_05b rolls independently without kn_05a, pays chained fallback mats + clue with 0 deducted and 0 manual', () => {
    // Independent roll check on town_lac_duong when kn_05a is NOT done (mark other town_lac_duong steps done).
    const rollSlice = createDefaultKyNgoPlayerSlice(NOW_MS)
    rollSlice.completedStepIds.push('kn_02', 'kn_04a')
    // Exclude kn_05a via cooldown so kn_05b is uniquely eligible while kn_05a is NOT completed!
    rollSlice.stepCooldownUntilMs.kn_05a = NOW_MS + 600_000
    const rolled = rollOrFetchLocalKyNgoSpawn({
      slice: rollSlice,
      userId: 'kn05b_independent',
      nowMs: NOW_MS,
      currentZoneId: 'town_lac_duong',
      availableZoneIds: ['town_lac_duong'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 5 },
      playerRealmId: 'innate',
      permanentFuYuan: 15,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(rolled.activeSpawn?.stepId).toBe('kn_05b')

    const { session } = createWave6dSession({
      realmId: 'innate',
      wuXing: 70,
      sixArtScores: { cong_tuong: 120 },
      weaponMasteries: { amkhi: 90 },
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
      zoneId: 'town_lac_duong',
    })
    session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_lac_duong' })
    const res = session.resolveKyNgoChoice('kn_05b_forge_mechanism')

    expect(res.outcome.status).toBe('normal_fallback')
    expect(res.outcome.narrativeKey).toBe('kyNgo.steps.kn_05b.outcomeNoPredecessor')
    expect(res.outcome.clueKey).toBe('kyNgo.steps.kn_05b.clue')
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(res.outcome.consumedMaterials).toBeUndefined()
    // Zero player materials deducted + gained normal fallback mats (tinh_luyen_thiet x2, doan_bao_thach x1).
    const mats = session.getDetachedSlices().equipment?.materials ?? {}
    expect(mats.huyen_thiet_tinh).toBe(4)
    expect(mats.doan_bao_thach).toBe(3)
    expect(mats.tinh_luyen_thiet).toBe(2)
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bao_vu_le_hoa_cham')
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_05b with kn_05a enforces all 3 craft gates with ZERO deduction on any miss, and deducts exact 4 huyen_thiet_tinh + 2 doan_bao_thach when all 3 met', () => {
    // Missing gate A: cong_tuong < 100
    const lowCraft = createWave6dSession({
      realmId: 'innate',
      wuXing: 60,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 99 },
      weaponMasteries: { amkhi: 85 },
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
    })
    lowCraft.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_lac_duong' })
    const resA = lowCraft.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resA.outcome.status).toBe('gate_failed')
    expect(resA.outcome.narrativeKey).toBe('kyNgo.steps.kn_05b.outcomeCraftFail')
    expect(resA.outcome.consumedMaterials).toBeUndefined()
    expect(lowCraft.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBe(4)
    expect(lowCraft.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBe(2)
    expect(lowCraft.session.getDetachedSlices().equipment?.materials.tinh_luyen_thiet).toBe(1)

    // Missing gate B: amkhi < 80
    const lowAmkhi = createWave6dSession({
      realmId: 'innate',
      wuXing: 60,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 100 },
      weaponMasteries: { amkhi: 79 },
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
    })
    lowAmkhi.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_gia_hung' })
    const resB = lowAmkhi.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resB.outcome.status).toBe('gate_failed')
    expect(lowAmkhi.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBe(4)
    expect(lowAmkhi.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBe(2)
    expect(lowAmkhi.session.getDetachedSlices().equipment?.materials.tinh_luyen_thiet).toBe(1)

    // Missing gate C: insufficient materials (only 3 huyen_thiet_tinh OR only 1 doan_bao_thach)
    const lowMats = createWave6dSession({
      realmId: 'innate',
      wuXing: 60,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 110 },
      weaponMasteries: { amkhi: 85 },
      materials: { huyen_thiet_tinh: 3, doan_bao_thach: 2 },
    })
    lowMats.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_lac_duong' })
    const resC = lowMats.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resC.outcome.status).toBe('gate_failed')
    expect(lowMats.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBe(3)
    expect(lowMats.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBe(2)
    expect(lowMats.session.getDetachedSlices().equipment?.materials.tinh_luyen_thiet).toBe(1)

    const lowGem = createWave6dSession({
      realmId: 'innate',
      wuXing: 60,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 110 },
      weaponMasteries: { amkhi: 85 },
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 1 },
    })
    lowGem.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_gia_hung' })
    const resC2 = lowGem.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resC2.outcome.status).toBe('gate_failed')
    expect(resC2.outcome.consumedMaterials).toBeUndefined()
    expect(lowGem.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBe(4)
    expect(lowGem.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBe(1)
    expect(lowGem.session.getDetachedSlices().equipment?.materials.tinh_luyen_thiet).toBe(1)

    // ALL 3 met + wuXing = 54 (< 55): D8-01 preserves materials (0 deducted) on minWuXing failure, plays forge VFX, awards consolation stats + Silver, 0 manual!
    // Must show comprehension clue (clueWuXing), NEVER the missing-kn_05a predecessor clue!
    const lowWx = createWave6dSession({
      realmId: 'grandmaster',
      wuXing: 54,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 100 },
      weaponMasteries: { amkhi: 80 },
      materials: { huyen_thiet_tinh: 6, doan_bao_thach: 3 },
    })
    lowWx.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_lac_duong' })
    const resLowWx = lowWx.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resLowWx.outcome.status).toBe('gate_failed')
    expect(resLowWx.outcome.narrativeKey).toBe('kyNgo.steps.kn_05b.outcomeLowWuXing')
    expect(resLowWx.outcome.clueKey).toBe('kyNgo.steps.kn_05b.clueWuXing')
    expect(resLowWx.outcome.awardedScrollId).toBeUndefined()
    expect(resLowWx.outcome.consumedMaterials).toBeUndefined()
    expect(resLowWx.outcome.sfxIds).toContain('uise_party_craftforge01')
    expect(lowWx.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBe(6)
    expect(lowWx.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBe(3)
    expect(lowWx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bao_vu_le_hoa_cham')
    lowWx.advanceMs(16)
    expect(lowWx.session.stepFrame(16).vfxEvents.some((e) => e.burstKind === 'ky_ngo_needle_burst')).toBe(true)

    // ALL 3 met + wuXing = 55: deducts exact 4 huyen_thiet_tinh + 2 doan_bao_thach and unlocks giang_ho_bao_vu_le_hoa_cham!
    const success = createWave6dSession({
      realmId: 'grandmaster',
      wuXing: 55,
      completedStepIds: ['kn_05a'],
      sixArtScores: { cong_tuong: 100 },
      weaponMasteries: { amkhi: 80 },
      materials: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
    })
    success.session.forceSpawnKyNgoStepForTesting('kn_05b', { zoneId: 'town_lac_duong' })
    const resOk = success.session.resolveKyNgoChoice('kn_05b_forge_mechanism')
    expect(resOk.outcome.status).toBe('secret_success')
    expect(resOk.outcome.awardedScrollId).toBe('giang_ho_bao_vu_le_hoa_cham')
    expect(resOk.outcome.consumedMaterials).toEqual({ huyen_thiet_tinh: 4, doan_bao_thach: 2 })
    expect(resOk.outcome.sfxIds).toContain('uise_party_craftforge01')
    expect(resOk.outcome.sfxIds).toContain('btse_levelup01')
    expect(success.session.getDetachedSlices().equipment?.materials.huyen_thiet_tinh).toBeUndefined()
    expect(success.session.getDetachedSlices().equipment?.materials.doan_bao_thach).toBeUndefined()
    expect(success.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_bao_vu_le_hoa_cham')
    expect(success.session.getKyNgoSnapshot().assembledWeaponMasteries.amkhi).toBeGreaterThan(80)
    success.advanceMs(16)
    expect(success.session.stepFrame(16).vfxEvents.some((e) => e.burstKind === 'ky_ngo_needle_burst')).toBe(true)
  })
})

describe('Wave 6D: Ky Ngo #6 Bich Hai Trieu Sinh Khuc (kn_06a -> kn_06b)', () => {
  it('kn_06a marks completedStepIds += kn_06a, awards ky_nghe 120 EXP + Silver + clue, and keeps permanent wuXing 100% UNCHANGED', () => {
    const step = getKyNgoStepDef('kn_06a')!
    expect(step.spawnZones).toEqual(['town_gia_hung'])
    expect(step.eligibility.timeWindow).toBe('any')
    expect(step.propKind).toBe('waterfront_go_board')
    expect(step.interactionMode).toBe('ky_ban')

    // Verify KyBanGomokuEngine suppresses wuXingBonusEstimate when suppressWuXingGain is true.
    expect(computeKyBanReward('player_won', 0.95, true).wuXingBonusEstimate).toBe(0)
    const suppressedSession = createKyBanGomokuSession({ baseRoll01: 0.95, suppressWuXingGain: true })
    suppressedSession.placePlayerStone(112)
    suppressedSession.concede()
    expect(suppressedSession.toOutcome()?.reward.wuXingBonusEstimate).toBe(0)

    // Low-Wu-Xing character (wuXing = 5 targeting #9 Thai Huyen Kinh): winning kn_06a MUST NEVER raise wuXing!
    const { session } = createWave6dSession({ wuXing: 5, fuYuan: 15, zoneId: 'town_gia_hung' })
    const beforeWuXing = session.getKyNgoSnapshot().permanentWuXing
    const beforeSilver = session.getDetachedSlices().equipment?.silver ?? 0
    session.forceSpawnKyNgoStepForTesting('kn_06a', { zoneId: 'town_gia_hung' })
    const res = session.resolveKyNgoChoice('kn_06a_play_go', { minigamePassed: true })

    expect(res.outcome.status).toBe('secret_success')
    expect(res.outcome.completedStepId).toBe('kn_06a')
    expect(res.outcome.clueKey).toBe('kyNgo.steps.kn_06a.clue')
    expect(res.outcome.triggerHeroClip).toBe('art_ky_nghe')
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_06a')
    expect(session.getKyNgoSnapshot().permanentWuXing).toBe(beforeWuXing)
    expect((session.getDetachedSlices().unitStatsV3 as UnitStatsLayer0State).layer0BaseStats.wuXing).toBe(5)
    expect(session.getDetachedSlices().sixArtsHomestead?.sixArts.ky_nghe.exp).toBeGreaterThan(0)
    expect(session.getDetachedSlices().equipment?.silver ?? 0).toBeGreaterThan(beforeSilver)

    // Failing / omitting minigamePassed consumes spawn cleanly without marking kn_06a.
    const failCase = createWave6dSession({ wuXing: 5, zoneId: 'town_gia_hung' })
    failCase.session.forceSpawnKyNgoStepForTesting('kn_06a', { zoneId: 'town_gia_hung' })
    const failRes = failCase.session.resolveKyNgoChoice('kn_06a_play_go', { minigamePassed: false })
    expect(failRes.outcome.status).toBe('minigame_failed')
    expect(failCase.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_06a')
    expect(failCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    const omitCase = createWave6dSession({ wuXing: 5, zoneId: 'town_gia_hung' })
    omitCase.session.forceSpawnKyNgoStepForTesting('kn_06a', { zoneId: 'town_gia_hung' })
    expect(omitCase.session.resolveKyNgoChoice('kn_06a_play_go').outcome.status).toBe('minigame_failed')
  })

  it('kn_06b rolls ONLY on clear moonlit night (blocked by daytime, rain, storm, non-full-moon) even WITHOUT kn_06a, and registers bespoke kn06_bich_hai_trieu_sinh track', () => {
    const step = getKyNgoStepDef('kn_06b')!
    expect(step.eligibility.timeWindow).toBe('moonlit_night')
    expect(step.spawnZones).toEqual(['town_gia_hung', 'tieu_vien_gia_vien'])
    expect(step.propKind).toBe('moonlit_flute_lantern')
    expect(step.interactionMode).toBe('cam_dai')

    // Bespoke track exists and does NOT leak into Homestead charts.
    expect(CAM_DAI_RHYTHM_CHARTS.some((c) => c.trackId === KN06_BICH_HAI_TRIEU_SINH_TRACK_ID)).toBe(false)
    const chart = getCamDaiChartByTrackId(KN06_BICH_HAI_TRIEU_SINH_TRACK_ID)
    expect(chart.trackId).toBe(KN06_BICH_HAI_TRIEU_SINH_TRACK_ID)
    expect(chart.notes.length).toBeGreaterThanOrEqual(30)
    expect(chart.notes.length).toBeLessThanOrEqual(34)
    expect(chart.durationMs).toBeGreaterThanOrEqual(22_000)
    expect(chart.durationMs).toBeLessThanOrEqual(26_000)

    // Blocked during daytime, rain, storm, or lunar day 3 on tieu_vien_gia_vien.
    for (const [tod, day, weather] of [
      [0.25, 15, 'clear'],
      [0.75, 15, 'rain'],
      [0.75, 15, 'storm'],
      [0.75, 3, 'clear'],
    ] as const) {
      const s = createDefaultKyNgoPlayerSlice(NOW_MS)
      const r = rollOrFetchLocalKyNgoSpawn({
        slice: s,
        userId: 'moon_guard',
        nowMs: NOW_MS,
        currentZoneId: 'tieu_vien_gia_vien',
        availableZoneIds: ['tieu_vien_gia_vien'],
        clockState: { worldTimeOfDay01: tod, worldDayCount: day },
        weather,
        playerRealmId: 'innate',
        permanentFuYuan: 20,
        forceTriggerForTest: true,
        skipInitialCooldownForTest: true,
      })
      expect(r.activeSpawn, `Should NOT roll kn_06b at tod=${tod} day=${day} weather=${weather}`).toBeNull()
    }

    // Clear moonlit night rolls kn_06b on tieu_vien_gia_vien EVEN WITHOUT kn_06a!
    const okSlice = createDefaultKyNgoPlayerSlice(NOW_MS)
    const okRoll = rollOrFetchLocalKyNgoSpawn({
      slice: okSlice,
      userId: 'moon_guard',
      nowMs: NOW_MS,
      currentZoneId: 'tieu_vien_gia_vien',
      availableZoneIds: ['tieu_vien_gia_vien'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 15 },
      weather: 'clear',
      playerRealmId: 'innate',
      sixArtScores: { cam_nghe: 20 },
      permanentFuYuan: 20,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(okRoll.activeSpawn?.stepId).toBe('kn_06b')
    expect(okRoll.activeSpawn?.zoneId).toBe('tieu_vien_gia_vien')
  })

  it('kn_06b pays chained fallback cam_nghe 120 + clue without kn_06a, fails cleanly on <92% / abort, and unlocks giang_ho_bich_hai_trieu_sinh_khuc + tidal wave VFX when kn_06a done & wuXing >= 60', () => {
    // 1. Without kn_06a -> chained fallback (cam_nghe 120 + clue, 0 manual, does NOT mark kn_06b).
    const noPrev = createWave6dSession({ realmId: 'innate', wuXing: 70, zoneId: 'tieu_vien_gia_vien' })
    noPrev.session.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'tieu_vien_gia_vien' })
    const fbRes = noPrev.session.resolveKyNgoChoice('kn_06b_harmonize_tide')
    expect(fbRes.outcome.status).toBe('normal_fallback')
    expect(fbRes.outcome.narrativeKey).toBe('kyNgo.steps.kn_06b.outcomeNoPredecessor')
    expect(fbRes.outcome.clueKey).toBe('kyNgo.steps.kn_06b.clue')
    expect(fbRes.outcome.awardedScrollId).toBeUndefined()
    expect(noPrev.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_06b')
    expect(noPrev.session.getDetachedSlices().sixArtsHomestead?.sixArts.cam_nghe.exp).toBeGreaterThan(0)
    expect(noPrev.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bich_hai_trieu_sinh_khuc')

    // 2. With kn_06a + minigamePassed false (or omitted) -> minigame_failed, 0 manual, vanishes!
    const failCase = createWave6dSession({
      realmId: 'innate',
      wuXing: 70,
      completedStepIds: ['kn_06a'],
      zoneId: 'town_gia_hung',
    })
    failCase.session.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'town_gia_hung' })
    const failRes = failCase.session.resolveKyNgoChoice('kn_06b_harmonize_tide', { minigamePassed: false })
    expect(failRes.outcome.status).toBe('minigame_failed')
    expect(failRes.outcome.awardedScrollId).toBeUndefined()
    expect(failCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    const omitWithPrev = createWave6dSession({
      realmId: 'innate',
      wuXing: 70,
      completedStepIds: ['kn_06a'],
      zoneId: 'town_gia_hung',
    })
    omitWithPrev.session.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'town_gia_hung' })
    expect(omitWithPrev.session.resolveKyNgoChoice('kn_06b_harmonize_tide').outcome.status).toBe('minigame_failed')

    // 3. With kn_06a + pass + wuXing = 59 (< 60) -> cam_nghe 150 + Silver + tidal VFX, 0 manual, comprehension clue (NEVER missing-6A clue)!
    const lowWx = createWave6dSession({
      realmId: 'innate',
      wuXing: 59,
      completedStepIds: ['kn_06a'],
      zoneId: 'tieu_vien_gia_vien',
    })
    lowWx.session.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'tieu_vien_gia_vien' })
    const lowWxRes = lowWx.session.resolveKyNgoChoice('kn_06b_harmonize_tide', { minigamePassed: true })
    expect(lowWxRes.outcome.status).toBe('gate_failed')
    expect(lowWxRes.outcome.narrativeKey).toBe('kyNgo.steps.kn_06b.outcomeLowWuXing')
    expect(lowWxRes.outcome.clueKey).toBe('kyNgo.steps.kn_06b.clueWuXing')
    expect(lowWxRes.outcome.awardedScrollId).toBeUndefined()
    expect(lowWx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bich_hai_trieu_sinh_khuc')
    lowWx.advanceMs(16)
    expect(lowWx.session.stepFrame(16).vfxEvents.some((e) => e.burstKind === 'ky_ngo_tidal_wave')).toBe(true)

    // 4. With kn_06a + pass + wuXing = 60 -> unlocks giang_ho_bich_hai_trieu_sinh_khuc + cam_nghe 150 + tidal wave VFX + sfx_climax_bich_hai + btse_levelup01!
    const win = createWave6dSession({
      realmId: 'innate',
      wuXing: 60,
      completedStepIds: ['kn_06a'],
      zoneId: 'tieu_vien_gia_vien',
    })
    win.session.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'tieu_vien_gia_vien' })
    const winRes = win.session.resolveKyNgoChoice('kn_06b_harmonize_tide', { minigamePassed: true })
    expect(winRes.outcome.status).toBe('secret_success')
    expect(winRes.outcome.awardedScrollId).toBe('giang_ho_bich_hai_trieu_sinh_khuc')
    expect(winRes.outcome.sfxIds).toEqual(['sfx_climax_bich_hai', 'btse_levelup01'])
    expect(win.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_bich_hai_trieu_sinh_khuc')
    expect(win.session.getDetachedSlices().sixArtsHomestead?.sixArts.cam_nghe.exp).toBeGreaterThan(0)
    win.advanceMs(16)
    expect(win.session.stepFrame(16).vfxEvents.some((e) => e.burstKind === 'ky_ngo_tidal_wave')).toBe(true)
  })

  it('kn_05a ambush combat succeeds in safe-town town_lac_duong, and engaged kn_06a Go duel survives 4-minute play without expiring', () => {
    // 1. Safe-town town_lac_duong dynamic ambush combat must NOT leash or block attacks!
    const townFight = createWave6dSession({
      realmId: 'postnatal',
      wuXing: 20,
      fuYuan: 10,
      zoneId: 'town_lac_duong',
      position: { x: 980, y: 1200 },
      maxCombatHero: true,
    })
    townFight.session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'town_lac_duong' })
    expect(townFight.session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint').ok).toBe(true)
    townFight.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
    for (let i = 0; i < 400; i += 1) {
      const target = townFight.session
        .getSnapshot()
        .enemies.find((e) => e.alive && e.id.startsWith(`${KY_NGO_5A_AMBUSH_TAG}_robber_`))
      if (!target) break
      townFight.session.dispatchCommand({ kind: 'select_target', actorId: target.id, engage: true })
      townFight.session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
      townFight.advanceMs(100)
      townFight.session.stepFrame(100)
    }
    const townSettled = townFight.session.consumePendingKyNgoCombatResolution()
    expect(townSettled?.settlement.result).toBe('victory')
    expect(townFight.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_05a')

    // 2. Engaged 15x15 Gomoku match with 10-minute grace does NOT expire after 4 minutes even when started near TTL end!
    const slowGo = createWave6dSession({ wuXing: 5, fuYuan: 15, zoneId: 'town_gia_hung' })
    const goSpawn = slowGo.session.forceSpawnKyNgoStepForTesting('kn_06a', { zoneId: 'town_gia_hung' })!
    slowGo.advanceMs(goSpawn.expiresAtMs - (NOW_MS + 1000) - 10_000)
    expect(slowGo.session.markKyNgoSpawnEngaged(600_000)).toBe(true)
    slowGo.advanceMs(240_000)
    const goRes = slowGo.session.resolveKyNgoChoice('kn_06a_play_go', { minigamePassed: true })
    expect(goRes.outcome.status).toBe('secret_success')
    expect(goRes.outcome.completedStepId).toBe('kn_06a')
    expect(slowGo.session.getKyNgoSnapshot().permanentWuXing).toBe(5)
  })
})
