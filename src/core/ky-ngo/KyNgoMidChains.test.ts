// Comprehensive Wave 6C test suite for Ky Ngo #3 That Luat Doan Hon Cam (kn_03)
// and Ky Ngo #4 Quy Tuc - Than Chieu Kinh (kn_04a -> kn_04b), covering night-only spawn rules,
// Cam Dai challenge chart & 100% Full Combo / 50% non-lethal internal injury backlash,
// medicine/wine consumption, and live 3D 3-assassin ambush victory / defeat / zone-flee settlement.

import { describe, expect, it } from 'vitest'
import {
  getCamDaiChartByTrackId,
  CAM_DAI_RHYTHM_CHARTS,
} from '../homestead/CamDaiRhythmEngine'
import { KN03_DOAN_HON_CAM_TRACK_ID } from '../homestead/CamDaiChallengeCharts'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { isNightShichen, NIGHT_SHICHEN_IDS, resolveShichen } from '../world/WorldClock'
import {
  createDefaultKyNgoPlayerSlice,
  getKyNgoStepDef,
  KY_NGO_4B_AMBUSH_TAG,
  rollOrFetchLocalKyNgoSpawn,
} from './index'

const NOW_MS = 1_760_000_000_000

function createConfiguredSession(opts: {
  readonly realmId?: 'postnatal' | 'innate'
  readonly wuXing?: number
  readonly fuYuan?: number
  readonly materials?: Readonly<Record<string, number>>
  readonly completedStepIds?: readonly ('kn_04a')[]
  readonly zoneId?: string
  readonly hpRatio?: number
} = {}): { readonly session: SessionCoordinator; readonly advanceMs: (deltaMs: number) => void } {
  let wall = NOW_MS
  let mono = 0
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => wall, monotonicNow: () => mono }),
  })
  session.startNewCharacter({
    characterName: 'Wave6C Hero',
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

describe('Wave 6C: Ky Ngo #3 That Luat Doan Hon Cam (kn_03)', () => {
  it('declares night-only dock spawns, dark-robed npc, night_guqin_table prop, cam_dai mode, and bespoke challenge chart', () => {
    const step = getKyNgoStepDef('kn_03')!
    expect(step.eligibility.timeWindow).toBe('night')
    expect(step.spawnZones).toEqual(['town_gia_hung', 'zone_starter_courtyard'])
    expect(step.propKind).toBe('night_guqin_table')
    expect(step.interactionMode).toBe('cam_dai')
    expect(step.introSfxId).toBe('sfx_guqin_wave')
    expect(step.choices.map((c) => c.choiceId)).toEqual([
      'kn_03_duet_guqin',
      'kn_03_listen_quietly',
      'kn_03_leave',
    ])

    // Challenge chart is registered cleanly and does NOT leak into normal Homestead charts.
    expect(CAM_DAI_RHYTHM_CHARTS.some((c) => c.trackId === KN03_DOAN_HON_CAM_TRACK_ID)).toBe(false)
    const chart = getCamDaiChartByTrackId(KN03_DOAN_HON_CAM_TRACK_ID)
    expect(chart.trackId).toBe(KN03_DOAN_HON_CAM_TRACK_ID)
    expect(chart.activeLanes).toEqual([0, 1, 2, 3, 4, 5])
    expect(chart.notes.length).toBeGreaterThanOrEqual(22)
    expect(chart.notes.length).toBeLessThanOrEqual(28)
    expect(chart.durationMs).toBeGreaterThanOrEqual(18_000)
    expect(chart.durationMs).toBeLessThanOrEqual(22_000)
  })

  it('rolls kn_03 ONLY during canonical NIGHT_SHICHEN_IDS and never during daytime', () => {
    expect(NIGHT_SHICHEN_IDS).toEqual(['tuat', 'hoi', 'ty', 'suu', 'dan'])
    expect(isNightShichen(resolveShichen(0.25).id)).toBe(false) // Ngo (noon)
    expect(isNightShichen(resolveShichen(0.75).id)).toBe(true) // Ty (midnight)

    // Daytime roll on zone_starter_courtyard (only kn_03 spawns here!) must return null.
    const daySlice = createDefaultKyNgoPlayerSlice(NOW_MS)
    const dayRoll = rollOrFetchLocalKyNgoSpawn({
      slice: daySlice,
      userId: 'night_tester',
      nowMs: NOW_MS,
      currentZoneId: 'zone_starter_courtyard',
      availableZoneIds: ['zone_starter_courtyard'],
      clockState: { worldTimeOfDay01: 0.25, worldDayCount: 5 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(dayRoll.activeSpawn).toBeNull()

    // Nighttime roll on zone_starter_courtyard spawns kn_03!
    const nightSlice = createDefaultKyNgoPlayerSlice(NOW_MS)
    const nightRoll = rollOrFetchLocalKyNgoSpawn({
      slice: nightSlice,
      userId: 'night_tester',
      nowMs: NOW_MS,
      currentZoneId: 'zone_starter_courtyard',
      availableZoneIds: ['zone_starter_courtyard'],
      clockState: { worldTimeOfDay01: 0.75, worldDayCount: 5 },
      playerRealmId: 'postnatal',
      permanentFuYuan: 10,
      forceTriggerForTest: true,
      skipInitialCooldownForTest: true,
    })
    expect(nightRoll.activeSpawn?.stepId).toBe('kn_03')
    expect(nightRoll.activeSpawn?.zoneId).toBe('zone_starter_courtyard')
  })

  it('unlocks giang_ho_that_luat_doan_hon_tieu + cam_nghe EXP + soundwave VFX on 100% Full Combo with permanent wuXing >= 20', () => {
    const { session, advanceMs } = createConfiguredSession({ wuXing: 20, fuYuan: 10 })
    session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'town_gia_hung' })
    const res = session.resolveKyNgoChoice('kn_03_duet_guqin', { minigamePassed: true })

    expect(res.outcome.status).toBe('secret_success')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(res.outcome.awardedScrollId).toBe('giang_ho_that_luat_doan_hon_tieu')
    expect(res.outcome.triggerHeroClip).toBe('art_cam_nghe')
    expect(res.outcome.sfxIds).toEqual(['sfx_guqin_wave', 'btse_levelup01'])
    expect(res.rewardResult?.scrollAcquired).toBe('giang_ho_that_luat_doan_hon_tieu')

    advanceMs(16)
    const snap = session.stepFrame(16)
    expect(snap.vfxEvents.some((e) => e.burstKind === 'ky_ngo_soundwave_harmony')).toBe(true)
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_that_luat_doan_hon_tieu')
    expect(session.getDetachedSlices().sixArtsHomestead?.sixArts.cam_nghe.exp).toBeGreaterThan(0)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('grants cam_nghe EXP + Silver (0 manual) on 100% Full Combo when permanent wuXing < 20', () => {
    const { session } = createConfiguredSession({ wuXing: 19, fuYuan: 10 })
    session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'town_gia_hung' })
    const res = session.resolveKyNgoChoice('kn_03_duet_guqin', { minigamePassed: true })

    expect(res.outcome.status).toBe('gate_failed')
    expect(res.outcome.narrativeKey).toBe('kyNgo.steps.kn_03.outcomeLowWuXing')
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(res.rewardResult?.scrollAcquired).toBeNull()
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_that_luat_doan_hon_tieu')
    expect(session.getDetachedSlices().sixArtsHomestead?.sixArts.cam_nghe.exp).toBeGreaterThan(0)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('deals non-lethal 50% maxHp internal injury (clamped >= 1 HP), applies internal_injury slow status, emits sonic shatter VFX, and vanishes on miss/abort', () => {
    const { session, advanceMs } = createConfiguredSession({ wuXing: 25, fuYuan: 10 })
    const beforeSnap = session.getSnapshot()
    const expectedDmg = Math.round(beforeSnap.player.maxHp * 0.5)

    session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'town_gia_hung' })
    const res = session.resolveKyNgoChoice('kn_03_duet_guqin', { minigamePassed: false })

    expect(res.outcome.ok).toBe(false)
    expect(res.outcome.status).toBe('minigame_failed')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(res.outcome.triggerHeroClip).toBe('hurt')
    expect(res.outcome.sfxIds).toEqual(['sfx_guqin_wave', 'bighurt'])
    expect(res.outcome.awardedScrollId).toBeUndefined()

    const immediateSnap = session.getSnapshot()
    expect(immediateSnap.player.alive).toBe(true)
    expect(immediateSnap.player.hp).toBe(Math.max(1, beforeSnap.player.hp - expectedDmg))
    expect(immediateSnap.player.pose).toBe('hurt')
    expect(immediateSnap.player.activeDebuffs?.some((d) => d.visualKind === 'internal_injury')).toBe(true)

    advanceMs(16)
    const afterSnap = session.stepFrame(16)
    expect(afterSnap.vfxEvents.some((e) => e.burstKind === 'ky_ngo_sonic_shatter')).toBe(true)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // Boundary: starting at 10% HP clamps strictly to 1 HP (never lethal).
    const lowHp = createConfiguredSession({ wuXing: 25, fuYuan: 10, hpRatio: 0.1 })
    lowHp.session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'town_gia_hung' })
    lowHp.session.resolveKyNgoChoice('kn_03_duet_guqin', { minigamePassed: false })
    expect(lowHp.session.getSnapshot().player.alive).toBe(true)
    expect(lowHp.session.getSnapshot().player.hp).toBe(1)

    // Verify real -20% moveSpeed slow from internal_injury and clean fail-closed when minigamePassed is omitted.
    const slowCheck = createConfiguredSession({ wuXing: 25, fuYuan: 10 })
    slowCheck.advanceMs(16)
    const baseSpeed = slowCheck.session.stepFrame(16).player.moveSpeedPxPerSec
    slowCheck.session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'town_gia_hung' })
    const omitRes = slowCheck.session.resolveKyNgoChoice('kn_03_duet_guqin')
    expect(omitRes.outcome.status).toBe('minigame_failed')
    expect(omitRes.outcome.awardedScrollId).toBeUndefined()
    slowCheck.advanceMs(16)
    const injuredSnap = slowCheck.session.stepFrame(16)
    expect(injuredSnap.player.moveSpeedPxPerSec / baseSpeed).toBeCloseTo(0.8, 1)
  })

  it('grants modest cam_nghe EXP and consumes spawn cleanly on kn_03_listen_quietly', () => {
    const { session } = createConfiguredSession({ wuXing: 25, fuYuan: 10 })
    session.forceSpawnKyNgoStepForTesting('kn_03', { zoneId: 'zone_starter_courtyard' })
    const res = session.resolveKyNgoChoice('kn_03_listen_quietly')

    expect(res.outcome.status).toBe('normal_fallback')
    expect(res.outcome.consumedSpawn).toBe(true)
    expect(res.outcome.awardedScrollId).toBeUndefined()
    expect(session.getDetachedSlices().sixArtsHomestead?.sixArts.cam_nghe.exp).toBeGreaterThan(0)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })
})

describe('Wave 6C: Ky Ngo #4 Quy Tuc - Than Chieu Kinh (kn_04a -> kn_04b)', () => {
  it('kn_04a consumes 1 kim_sang_duoc (prioritized over wine), marks completedStepIds+=kn_04a, and grants +5 fuYuan', () => {
    const { session } = createConfiguredSession({
      wuXing: 15,
      fuYuan: 10,
      materials: { kim_sang_duoc: 2, ruou_thieu_dao_tu: 1 },
    })
    const beforeFy = session.getKyNgoSnapshot().permanentFuYuan
    session.forceSpawnKyNgoStepForTesting('kn_04a', { zoneId: 'town_hac_thuy' })
    const res = session.resolveKyNgoChoice('kn_04a_give_medicine_or_wine')

    expect(res.outcome.status).toBe('secret_success')
    expect(res.outcome.consumedItemId).toBe('kim_sang_duoc')
    expect(res.outcome.sfxIds).toEqual(['fight_curea_001', 'uise_common_reward01'])
    expect(res.rewardResult?.consumedItemId).toBe('kim_sang_duoc')
    expect(res.rewardResult?.fuYuanCredited).toBe(5)
    expect(session.getKyNgoSnapshot().permanentFuYuan).toBe(beforeFy + 5)
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_04a')
    expect(session.getDetachedSlices().equipment?.materials.kim_sang_duoc).toBe(1)
    expect(session.getDetachedSlices().equipment?.materials.ruou_thieu_dao_tu).toBe(1)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_04a consumes any canonical wine when kim_sang_duoc is absent, and vanishes empty-handed when both are missing', () => {
    const withWine = createConfiguredSession({
      wuXing: 15,
      fuYuan: 10,
      materials: { ruou_hau_nhi: 1 },
    })
    withWine.session.forceSpawnKyNgoStepForTesting('kn_04a', { zoneId: 'town_lac_duong' })
    const wineRes = withWine.session.resolveKyNgoChoice('kn_04a_give_medicine_or_wine')
    expect(wineRes.outcome.status).toBe('secret_success')
    expect(wineRes.outcome.consumedItemId).toBe('ruou_hau_nhi')
    expect(withWine.session.getDetachedSlices().equipment?.materials.ruou_hau_nhi).toBeUndefined()
    expect(withWine.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_04a')

    // Missing both medicine and wine -> 0 reward, 0 step completion, spawn consumed!
    const empty = createConfiguredSession({ wuXing: 40, fuYuan: 10 })
    const beforeSilver = empty.session.getDetachedSlices().equipment?.silver ?? 0
    empty.session.forceSpawnKyNgoStepForTesting('kn_04a', { zoneId: 'road_so_cap_giang_nam' })
    const missRes = empty.session.resolveKyNgoChoice('kn_04a_give_medicine_or_wine')
    expect(missRes.outcome.ok).toBe(false)
    expect(missRes.outcome.status).toBe('gate_failed')
    expect(missRes.outcome.narrativeKey).toBe('kyNgo.steps.kn_04a.outcomeMissingItem')
    expect(missRes.outcome.reward).toBeUndefined()
    expect(empty.session.getDetachedSlices().equipment?.silver ?? 0).toBe(beforeSilver)
    expect(empty.session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_04a')
    expect(empty.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // Pass by -> 0 reward, spawn consumed cleanly.
    const pass = createConfiguredSession({ wuXing: 40, fuYuan: 10 })
    pass.session.forceSpawnKyNgoStepForTesting('kn_04a', { zoneId: 'town_lac_duong' })
    const passRes = pass.session.resolveKyNgoChoice('kn_04a_pass_by')
    expect(passRes.outcome.status).toBe('normal_fallback')
    expect(passRes.outcome.reward).toBeUndefined()
    expect(pass.session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_04b spawns 3 Hac Y Sat Thu assassins and awards chained fallback Silver + Insight + clue (0 manual) when kn_04a NOT completed', () => {
    const { session, advanceMs } = createConfiguredSession({
      wuXing: 50,
      fuYuan: 15,
      zoneId: 'road_hiem_dia_tay_nam',
    })
    session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    const started = session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    expect(started.ok).toBe(true)
    expect(started.state?.totalEnemies).toBe(3)
    expect(started.state?.dynamicTag).toBe(KY_NGO_4B_AMBUSH_TAG)

    const liveAssassins = session
      .getSnapshot()
      .enemies.filter((e) => e.id.startsWith(`${KY_NGO_4B_AMBUSH_TAG}_assassin_`))
    expect(liveAssassins).toHaveLength(3)
    expect(liveAssassins.every((e) => e.spritePackId === 'mob_am_khi_thu_giang_ho')).toBe(true)

    // Notify defeat of all 3 assassins through the live activity bridge callback.
    const cb = session.combatRuntime.activityBridge.getCallbacks()
    for (const enemy of liveAssassins) {
      cb?.onWorldEnemyDefeated?.({
        target: { id: enemy.id, combatEntity: { alive: false }, dynamicTag: KY_NGO_4B_AMBUSH_TAG, spawnSpec: { templateId: 'ky_ngo_4b_hac_y_sat_thu' } } as never,
        killerId: 'player',
        nowMs: NOW_MS + 2000,
      })
    }
    advanceMs(50)
    session.stepFrame(50)

    const settled = session.consumePendingKyNgoCombatResolution()
    expect(settled?.kind).toBe('resolved')
    expect(settled?.settlement.result).toBe('victory')
    if (settled?.kind === 'resolved') {
      expect(settled.outcome.status).toBe('normal_fallback')
      expect(settled.outcome.narrativeKey).toBe('kyNgo.steps.kn_04b.outcomeNoPredecessor')
      expect(settled.outcome.clueKey).toBe('kyNgo.steps.kn_04b.clue')
      expect(settled.outcome.awardedScrollId).toBeUndefined()
      expect(settled.outcome.reward?.silver).toBeGreaterThan(0)
      expect(settled.outcome.reward?.insight).toBeGreaterThan(0)
    }
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_04b')
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_than_chieu_cong')
    expect(session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_4B_AMBUSH_TAG)).toBe(false)
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_04b unlocks giang_ho_than_chieu_cong + golden-yang qi VFX when kn_04a completed and wuXing >= 35 (and gives Insight/Silver without manual when wuXing < 35)', () => {
    const highWx = createConfiguredSession({
      wuXing: 35,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_hiem_dia_tay_nam',
    })
    highWx.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    highWx.session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    const assassins = highWx.session
      .getSnapshot()
      .enemies.filter((e) => e.id.startsWith(`${KY_NGO_4B_AMBUSH_TAG}_assassin_`))
    expect(assassins).toHaveLength(3)
    const cb = highWx.session.combatRuntime.activityBridge.getCallbacks()
    for (const enemy of assassins) {
      cb?.onWorldEnemyDefeated?.({
        target: { id: enemy.id, combatEntity: { alive: false }, dynamicTag: KY_NGO_4B_AMBUSH_TAG, spawnSpec: { templateId: 'ky_ngo_4b_hac_y_sat_thu' } } as never,
        killerId: 'player',
        nowMs: NOW_MS + 2000,
      })
    }
    highWx.advanceMs(50)
    const snap = highWx.session.stepFrame(50)
    const settled = highWx.session.consumePendingKyNgoCombatResolution()
    expect(settled?.kind).toBe('resolved')
    if (settled?.kind === 'resolved') {
      expect(settled.outcome.status).toBe('secret_success')
      expect(settled.outcome.awardedScrollId).toBe('giang_ho_than_chieu_cong')
      expect(settled.outcome.sfxIds).toEqual(['gl_skill_buff_001', 'btse_levelup01'])
    }
    expect(snap.vfxEvents.some((e) => e.burstKind === 'ky_ngo_qi_channel')).toBe(true)
    expect(highWx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_than_chieu_cong')
    expect(highWx.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // With kn_04a completed but wuXing = 34 (< 35) -> Insight + Silver, 0 manual!
    const lowWx = createConfiguredSession({
      wuXing: 34,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_so_cap_giang_nam',
    })
    lowWx.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_so_cap_giang_nam' })
    const lowRes = lowWx.session.resolveKyNgoChoice('kn_04b_defend_prisoner', { combatWon: true })
    expect(lowRes.outcome.status).toBe('gate_failed')
    expect(lowRes.outcome.narrativeKey).toBe('kyNgo.steps.kn_04b.outcomeLowWuXing')
    expect(lowRes.outcome.awardedScrollId).toBeUndefined()
    expect(lowRes.outcome.reward?.insight).toBeGreaterThan(0)
    expect(lowWx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_than_chieu_cong')
  })

  it('kn_04b consumes spawn with 0 reward and cleans up assassins on player defeat OR fleeing the zone (even without kn_04a)', () => {
    // 1. Player defeat during ambush (even without kn_04a -> MUST be combat_failed, NEVER normal_fallback!)
    const defeatCase = createConfiguredSession({
      wuXing: 40,
      fuYuan: 15,
      zoneId: 'road_hiem_dia_tay_nam',
    })
    const beforeSilverDefeat = defeatCase.session.getDetachedSlices().equipment?.silver ?? 0
    defeatCase.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    defeatCase.session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    const cb = defeatCase.session.combatRuntime.activityBridge.getCallbacks()
    const assassin = defeatCase.session
      .getSnapshot()
      .enemies.find((e) => e.id.startsWith(`${KY_NGO_4B_AMBUSH_TAG}_assassin_`))!
    cb?.onPlayerDefeatedInActivity?.({ attacker: { id: assassin.id } as never, nowMs: NOW_MS + 5000 })

    const defeatSettled = defeatCase.session.consumePendingKyNgoCombatResolution()
    expect(defeatSettled?.kind).toBe('resolved')
    expect(defeatSettled?.settlement.result).toBe('defeat')
    if (defeatSettled?.kind === 'resolved') {
      expect(defeatSettled.outcome.status).toBe('combat_failed')
      expect(defeatSettled.outcome.reward).toBeUndefined()
    }
    expect(defeatCase.session.getDetachedSlices().equipment?.silver ?? 0).toBe(beforeSilverDefeat)
    expect(defeatCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_4B_AMBUSH_TAG)).toBe(false)
    expect(defeatCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 2. Player flees to another zone mid-ambush -> cleans up assassins, combat_failed, 0 reward!
    const fleeCase = createConfiguredSession({
      wuXing: 40,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_hiem_dia_tay_nam',
    })
    fleeCase.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    fleeCase.session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    expect(fleeCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_4B_AMBUSH_TAG)).toBe(true)

    // While assassins are actively chasing, standard fast-travel is combat-locked;
    // fleeing via cross-zone retreat/respawn settles the ambush as fled + combat_failed!
    expect(fleeCase.session.teleportToZone('zone_starter_courtyard').ok).toBe(false)
    const fleeRes = fleeCase.session.respawnPlayer('zone_starter_courtyard')
    expect(fleeRes.ok).toBe(true)
    const fleeSettled = fleeCase.session.consumePendingKyNgoCombatResolution()
    expect(fleeSettled?.kind).toBe('resolved')
    expect(fleeSettled?.settlement.result).toBe('fled')
    if (fleeSettled?.kind === 'resolved') {
      expect(fleeSettled.outcome.status).toBe('combat_failed')
      expect(fleeSettled.outcome.reward).toBeUndefined()
    }
    expect(fleeCase.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_4B_AMBUSH_TAG)).toBe(false)
    expect(fleeCase.session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })

  it('kn_04b settles real WorldCombatRuntime kills (decrementing 3->2->1->0 via onWorldEnemyDefeated), fails closed when combatWon omitted, and grants engaged trial TTL grace', () => {
    // 1. Fail-closed when combatWon is omitted on kn_04b_defend_prisoner.
    const omitCombat = createConfiguredSession({
      wuXing: 45,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_hiem_dia_tay_nam',
    })
    omitCombat.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    const omitRes = omitCombat.session.resolveKyNgoChoice('kn_04b_defend_prisoner')
    expect(omitRes.outcome.status).toBe('combat_failed')
    expect(omitRes.outcome.awardedScrollId).toBeUndefined()
    expect(omitCombat.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_than_chieu_cong')

    // 2. Real WorldCombatRuntime combat kills (NO faked callback) + engaged trial grace past original 18m TTL!
    const realFight = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 40,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_hiem_dia_tay_nam',
    })
    // Buff hero Layer0 stats to a maxed Hau Thien (postnatal L12) fighter to defeat 3 assassins via real slot1 attacks.
    const slices = realFight.session.getDetachedSlices()
    const stats = slices.unitStatsV3 as UnitStatsLayer0State
    stats.layer = 12
    stats.layer0BaseStats.tiLi = 60
    stats.layer0BaseStats.genGu = 60
    stats.layer0BaseStats.shenFa = 60
    stats.layer0BaseStats.neiLi = 60
    stats.layer0WeaponMasteries.quyen = 50
    stats.layer0WeaponMasteries.kiem = 50
    slices.world.position = { x: 1000, y: 1570 }
    realFight.advanceMs(1000)
    realFight.session.restoreAndSettle({ version: 3, savedAtMs: NOW_MS + 2000, slices }, NOW_MS + 2000)

    const spawn = realFight.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })!
    // Advance to 10s before original 18m TTL, then start combat trial (grace extends expiresAtMs!).
    const almostExpiredDelta = spawn.expiresAtMs - (NOW_MS + 2000) - 10_000
    realFight.advanceMs(almostExpiredDelta)
    const started = realFight.session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    expect(started.ok).toBe(true)
    expect(realFight.session.getActiveKyNgoCombatTrial()?.remainingEnemies).toBe(3)

    // Fight for real with slot1 auto-attacks across > 15s (crossing original 18m TTL!).
    const seenRemainingCounts = new Set<number>([3])
    realFight.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: true })
    for (let i = 0; i < 400; i += 1) {
      const snap = realFight.session.getSnapshot()
      const livingAssassin = snap.enemies.find(
        (e) => e.alive && e.id.startsWith(`${KY_NGO_4B_AMBUSH_TAG}_assassin_`),
      )
      if (!livingAssassin) break
      realFight.session.dispatchCommand({ kind: 'select_target', actorId: livingAssassin.id, engage: true })
      realFight.session.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
      realFight.advanceMs(100)
      realFight.session.stepFrame(100)
      const rem = realFight.session.getActiveKyNgoCombatTrial()?.remainingEnemies
      if (typeof rem === 'number') seenRemainingCounts.add(rem)
    }

    // Confirm real WorldCombatHitResolver kills decremented remainingEnemies step by step!
    const endSnap = realFight.session.getSnapshot()
    const endAssassins = endSnap.enemies
      .filter((e) => e.id.startsWith(`${KY_NGO_4B_AMBUSH_TAG}_assassin_`))
      .map((e) => `${e.id}:${e.hp}/${e.maxHp}(alive=${e.alive})`)
    expect(
      seenRemainingCounts.has(2) || seenRemainingCounts.has(1),
      `seen=${JSON.stringify([...seenRemainingCounts])} alive=${endSnap.player.alive} hp=${endSnap.player.hp}/${endSnap.player.maxHp} mp=${endSnap.player.mp}/${endSnap.player.maxMp} enemies=${endAssassins.join(',')}`,
    ).toBe(true)
    const settled = realFight.session.consumePendingKyNgoCombatResolution()
    expect(settled?.kind).toBe('resolved')
    expect(settled?.settlement.result).toBe('victory')
    if (settled?.kind === 'resolved') {
      expect(settled.outcome.status).toBe('secret_success')
      expect(settled.outcome.awardedScrollId).toBe('giang_ho_than_chieu_cong')
    }
    expect(realFight.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_than_chieu_cong')
    expect(realFight.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 3. Real assassin melee hits defeating a low-HP hero settle combat_failed with 0 reward (NO faked callback!).
    const realDefeat = createConfiguredSession({
      realmId: 'postnatal',
      wuXing: 40,
      fuYuan: 15,
      completedStepIds: ['kn_04a'],
      zoneId: 'road_hiem_dia_tay_nam',
      hpRatio: 0.05,
    })
    const dSlices = realDefeat.session.getDetachedSlices()
    dSlices.world.position = { x: 1000, y: 1570 }
    realDefeat.advanceMs(1000)
    realDefeat.session.restoreAndSettle({ version: 3, savedAtMs: NOW_MS + 2000, slices: dSlices }, NOW_MS + 2000)
    realDefeat.session.dispatchCommand({ kind: 'toggle_auto_combat', enabled: false })
    realDefeat.session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })
    realDefeat.session.startKyNgoCombatTrial('kn_04b_defend_prisoner')
    for (let i = 0; i < 120 && realDefeat.session.getSnapshot().player.alive; i += 1) {
      realDefeat.advanceMs(100)
      realDefeat.session.stepFrame(100)
    }
    expect(realDefeat.session.getSnapshot().player.alive).toBe(false)
    const defeatSettled = realDefeat.session.consumePendingKyNgoCombatResolution()
    expect(defeatSettled?.kind).toBe('resolved')
    expect(defeatSettled?.settlement.result).toBe('defeat')
    if (defeatSettled?.kind === 'resolved') {
      expect(defeatSettled.outcome.status).toBe('combat_failed')
      expect(defeatSettled.outcome.reward).toBeUndefined()
    }
    expect(realDefeat.session.combatRuntime.hasDynamicActorsWithTag(KY_NGO_4B_AMBUSH_TAG)).toBe(false)
    expect(realDefeat.session.getKyNgoSnapshot().activeSpawn).toBeNull()
  })
})
