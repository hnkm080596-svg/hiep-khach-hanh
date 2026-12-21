// Wave 6F authoritative headless test suite for Ky Ngo #8 Bac Minh Than Cong (kn_08a -> kn_08b -> kn_08c):
// 1. #8A Bia Da Tieu Dao Du: Daoist contemplation records kn_08a; both wrong options yield wrong_choice with 0 reward.
// 2. #8B Cao Thu Tau Hoa Nhap Ma: insufficient Nei Li -> scripted defeat bypassing Quy Tuc; sufficient Nei Li / maxMp -> drains 80% MP, sets kn_08b + +5 fuYuan + ky_ngo_8b_inner_cipher.
// 3. #8C Chained Fallback: entering without 8A or 8B pays Yin materials + Silver + clue without launching Sat Tran or granting manual.
// 4. #8C REAL 60Hz WorldCombatRuntime Simulation (1,200 ticks = 20.0s):
//    - Test A (No Lang Ba Vi Bo, WITH Quy Tuc + full HU_DUN Ward + casting The Van Tung aerial jump): dies in < 4.0s!
//    - Test B (Lv1 Lang Ba Vi Bo ON, ZERO Bac Minh owned): survives ALL 1,200 ticks with HP === maxHp & MP > 20%, unlocking giang_ho_bac_minh_than_cong (wuXing >= 80) or zero-spoiler reflection (wuXing < 80)!
//    - Test C (Diegetic Purity Guard): ZERO lang_ba / langBa references in BacMinhSatTranController.ts & zero spoilers in UI/locales!

import ctrlSrc from './BacMinhSatTranController.ts?raw'
import pillSrc from '../../components/world/ky-ngo/SatTranCountdownPill.vue?raw'
import enLocale from '../../locales/en.json'
import viLocale from '../../locales/vi.json'
import { describe, expect, it } from 'vitest'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { worldDirToLogicalDeltaPx } from '../world-combat/spatial/worldCombatMeters'
import { BAC_MINH_CHAMBER_CENTER, BacMinhSatTranController, getKyNgoStepDef } from './index'

interface HeroSetupOpts {
  readonly nowMs: number
  readonly wuXing: number
  readonly neiLi?: number
  readonly realmId?: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster'
  readonly equipQuyTuc?: boolean
  readonly equipLangBaLv1?: boolean
  readonly equipTheVanTung?: boolean
  readonly equipKimNhanCong?: boolean
  readonly completedSteps?: readonly ('kn_08a' | 'kn_08b')[]
  readonly startInBacMinhChamber?: boolean
  readonly startPosition?: { readonly x: number; readonly y: number }
  readonly startMpFraction?: number
}

function createHeroSession(opts: HeroSetupOpts): {
  readonly session: SessionCoordinator
  advanceMs: (deltaMs: number) => ReturnType<SessionCoordinator['stepFrame']>
  getNowMs: () => number
} {
  let simNowMs = opts.nowMs
  let monoMs = 0
  const session = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => simNowMs, monotonicNow: () => monoMs }),
  })
  session.startNewCharacter({
    characterName: 'Tieu Dao Test',
    gender: 'male',
    hairId: 'default',
    outfitId: 'default',
    originId: 'vo_gia',
    wuXing: 5,
    fuYuan: 5,
  })
  const slices = session.getDetachedSlices()
  const realmId = opts.realmId ?? 'grandmaster'
  slices.player.realmId = realmId
  slices.world.storyFlags.unlocked_vo_luong_son = true
  slices.world.storyFlags.ky_ngo_7b_opened_cavern = true
  if (opts.startInBacMinhChamber) {
    slices.world.currentZoneId = 'dong_phu_vo_luong_son'
    slices.world.position = opts.startPosition ? { ...opts.startPosition } : { ...BAC_MINH_CHAMBER_CENTER }
    if (!slices.world.unlockedZoneIds.includes('dong_phu_vo_luong_son')) {
      slices.world.unlockedZoneIds.push('dong_phu_vo_luong_son')
    }
  }
  const stats = slices.unitStatsV3 as UnitStatsLayer0State
  stats.realmId = realmId
  stats.layer0BaseStats.wuXing = opts.wuXing
  if (typeof opts.neiLi === 'number') stats.layer0BaseStats.neiLi = opts.neiLi

  if (opts.completedSteps && slices.wuxiaContent?.kyNgoV1) {
    for (const st of opts.completedSteps) {
      if (!slices.wuxiaContent.kyNgoV1.completedStepIds.includes(st)) {
        slices.wuxiaContent.kyNgoV1.completedStepIds.push(st)
      }
    }
  }

  const xinfa = slices.xinfaV3!
  if (opts.equipQuyTuc) {
    if (!xinfa.ownedScrollIds.includes('giang_ho_than_chieu_cong')) {
      xinfa.ownedScrollIds.push('giang_ho_than_chieu_cong')
    }
    xinfa.scrollGraphsById.giang_ho_than_chieu_cong = {
      nodeLevels: { ghtc_root: 1, ghtc_psv_quy_tuc: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!xinfa.unlockedPassiveIds.includes('passive_gh_than_chieu_quy_tuc')) {
      xinfa.unlockedPassiveIds.push('passive_gh_than_chieu_quy_tuc')
    }
    xinfa.xinfaDeck.mainScrollId = 'giang_ho_than_chieu_cong'
  }
  if (opts.equipTheVanTung) {
    if (!xinfa.ownedScrollIds.includes('bk_vd_the_van_tung')) {
      xinfa.ownedScrollIds.push('bk_vd_the_van_tung')
    }
    xinfa.scrollGraphsById.bk_vd_the_van_tung = {
      nodeLevels: { bkvdvt_root: 1, bkvdvt_skill: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!xinfa.learnedSkillIds.includes('the_van_dap_khong')) {
      xinfa.learnedSkillIds.push('the_van_dap_khong')
    }
    xinfa.equippedSkillLoadout.slot3 = 'the_van_dap_khong'
  }
  if (opts.equipLangBaLv1) {
    if (!xinfa.ownedScrollIds.includes('giang_ho_lang_ba_vi_bo')) {
      xinfa.ownedScrollIds.push('giang_ho_lang_ba_vi_bo')
    }
    xinfa.scrollGraphsById.giang_ho_lang_ba_vi_bo = {
      nodeLevels: { ghlbvb_root: 1, ghlbvb_skill: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!xinfa.learnedSkillIds.includes('skill_gh_lang_ba_vi_bo')) {
      xinfa.learnedSkillIds.push('skill_gh_lang_ba_vi_bo')
    }
    xinfa.equippedSkillLoadout.slot3 = 'skill_gh_lang_ba_vi_bo'
  }
  if (opts.equipKimNhanCong) {
    if (!xinfa.ownedScrollIds.includes('giang_ho_kim_nhan_cong')) {
      xinfa.ownedScrollIds.push('giang_ho_kim_nhan_cong')
    }
    xinfa.scrollGraphsById.giang_ho_kim_nhan_cong = {
      nodeLevels: { ghknc_root: 1, ghknc_skill: 1 },
      netPaidInsight: 100,
      netPaidCombatExp: 0,
      spellJingjieLevels: {},
    }
    if (!xinfa.learnedSkillIds.includes('skill_gh_kim_nhan_cong')) {
      xinfa.learnedSkillIds.push('skill_gh_kim_nhan_cong')
    }
    xinfa.equippedSkillLoadout.slot3 = 'skill_gh_kim_nhan_cong'
  }
  // Explicitly verify ZERO Bac Minh owned before starting any trial.
  xinfa.ownedScrollIds = xinfa.ownedScrollIds.filter((id) => id !== 'giang_ho_bac_minh_than_cong')
  session.restoreAndSettle({ version: 3, savedAtMs: simNowMs, slices }, simNowMs)
  if (typeof opts.startMpFraction === 'number') {
    const pEnt = session.combatRuntime.getPlayerCombatEntity()
    if (pEnt) {
      const targetMp = Math.round(pEnt.maxMp * Math.max(0, Math.min(1, opts.startMpFraction)))
      const drain = Math.max(0, pEnt.currentMp - targetMp)
      if (drain > 0) session.combatRuntime.hitPipeline.vitals.spendMp(pEnt, drain, 'test_setup_start_mp')
    }
  }

  const advanceMs = (deltaMs: number) => {
    simNowMs += deltaMs
    monoMs += deltaMs
    return session.stepFrame(deltaMs)
  }
  return { session, advanceMs, getNowMs: () => simNowMs }
}

describe('Wave 6F: Ky Ngo #8 Bac Minh Than Cong (kn_08a -> kn_08b -> kn_08c Sat Tran Hut Khi)', () => {
  it('resolves #8A Bia Da Tieu Dao Du: Daoist contemplation records kn_08a; both wrong options return wrong_choice with 0 reward', () => {
    const { session } = createHeroSession({ nowMs: 1_766_000_000_000, wuXing: 85 })

    // Wrong option 1: force dominion -> wrong_choice, 0 reward, consumes spawn.
    session.forceSpawnKyNgoStepForTesting('kn_08a', { zoneId: 'vo_luong_son' })
    const w1 = session.resolveKyNgoChoice('kn_08a_force_dominion')
    expect(w1.outcome.status).toBe('wrong_choice')
    expect(w1.outcome.consumedSpawn).toBe(true)
    expect(w1.outcome.reward).toBeUndefined()
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_08a')

    // Wrong option 2: recite dogma -> wrong_choice, 0 reward, consumes spawn.
    session.forceSpawnKyNgoStepForTesting('kn_08a', { zoneId: 'road_hiem_dia_tay_nam' })
    const w2 = session.resolveKyNgoChoice('kn_08a_recite_dogma')
    expect(w2.outcome.status).toBe('wrong_choice')
    expect(w2.outcome.consumedSpawn).toBe(true)
    expect(w2.outcome.reward).toBeUndefined()
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(session.getKyNgoSnapshot().slice.completedStepIds).not.toContain('kn_08a')

    // Correct contemplation -> permanently records kn_08a + Insight + subtle cavern clue.
    session.forceSpawnKyNgoStepForTesting('kn_08a', { zoneId: 'vo_luong_son' })
    const ok = session.resolveKyNgoChoice('kn_08a_contemplate_void')
    expect(ok.outcome.status).toBe('secret_success')
    expect(ok.outcome.consumedSpawn).toBe(true)
    expect(ok.outcome.clueKey).toBe('kyNgo.steps.kn_08a.clue')
    expect(session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_08a')
    expect(ok.rewardResult?.insightCredited).toBe(380)
  })

  it('resolves #8B Cao Thu Tau Hoa Nhap Ma: insufficient Nei Li bypasses Quy Tuc Phuc Sinh; sufficient Nei Li / maxMp drains 80% MP, sets kn_08b + +5 fuYuan + cipher flag', () => {
    // 1. Insufficient Nei Li (neiLi = 20, postnatal maxMp < 550) even WITH Quy Tuc Phuc Sinh equipped!
    const low = createHeroSession({
      nowMs: 1_766_100_000_000,
      wuXing: 85,
      neiLi: 20,
      realmId: 'postnatal',
      equipQuyTuc: true,
    })
    expect(low.session.getKyNgoSnapshot().layer0NeiLi).toBeLessThan(55)
    expect(low.session.getKyNgoSnapshot().assembledMaxMp).toBeLessThan(550)

    low.session.forceSpawnKyNgoStepForTesting('kn_08b', { zoneId: 'vo_luong_son' })
    const failRes = low.session.resolveKyNgoChoice('kn_08b_reverse_channel_qi')
    expect(failRes.outcome.status).toBe('scripted_defeat')
    expect(failRes.outcome.consumedSpawn).toBe(true)
    expect(failRes.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_sonic_shatter')
    expect(failRes.outcome.combatEffect?.drainCurrentMpFraction).toBe(1.0)
    expect(failRes.scriptedDefeated).toBe(true)
    const deadSnap = low.session.getSnapshot()
    expect(deadSnap.player.alive).toBe(false)
    expect(deadSnap.player.hp).toBe(0)
    expect(deadSnap.player.mp).toBe(0)
    expect(deadSnap.scriptedDefeatReasonKey).toBe('kyNgo.defeatReasons.bacMinhBacklash')
    expect(low.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // 2. Sufficient Nei Li (neiLi = 60 >= 55): drains 80% current MP non-lethally, sets kn_08b + +5 fuYuan + storyFlag!
    const high = createHeroSession({
      nowMs: 1_766_200_000_000,
      wuXing: 85,
      neiLi: 60,
      realmId: 'grandmaster',
    })
    const fuYuanBefore = high.session.getKyNgoSnapshot().permanentFuYuan
    const mpBefore = high.session.getSnapshot().player.mp
    expect(mpBefore).toBeGreaterThan(100)

    high.session.forceSpawnKyNgoStepForTesting('kn_08b', { zoneId: 'vo_luong_son' })
    const saveRes = high.session.resolveKyNgoChoice('kn_08b_reverse_channel_qi')
    expect(saveRes.outcome.status).toBe('secret_success')
    expect(saveRes.outcome.consumedSpawn).toBe(true)
    expect(saveRes.outcome.sfxIds).toEqual(['fight_curea_001', 'uise_common_reward01'])
    expect(saveRes.outcome.combatEffect?.vfxBurstKind).toBe('ky_ngo_qi_channel')
    expect(saveRes.outcome.combatEffect?.drainCurrentMpFraction).toBe(0.8)
    const afterSnap = high.session.getSnapshot()
    expect(afterSnap.player.alive).toBe(true)
    expect(afterSnap.player.mp).toBeCloseTo(mpBefore * 0.2, 0)
    expect(high.session.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_08b')
    expect(high.session.getKyNgoSnapshot().permanentFuYuan).toBe(fuYuanBefore + 5)
    expect(high.session.getDetachedSlices().world.storyFlags.ky_ngo_8b_inner_cipher).toBe(true)

    // 3. Sufficient maxMp (>= 550) OR-branch when neiLi < 55: still saves master non-lethally!
    const highMp = createHeroSession({
      nowMs: 1_766_230_000_000,
      wuXing: 85,
      neiLi: 45,
      realmId: 'great_grandmaster',
    })
    const highMpSeed = highMp.session.getDetachedSlices()
    if (highMpSeed.bodyChaptersV3) {
      highMpSeed.bodyChaptersV3.toiCotLevel = 24
      highMpSeed.bodyChaptersV3.cuuChuyenStep = 36
    }
    if (highMpSeed.equipment) {
      highMpSeed.equipment.equipped.necklace = {
        instanceId: 'test_mp_neck',
        templateId: 'ngoc_boi_t3',
        nameKey: 'n',
        slotId: 'necklace',
        tierIndex: 0,
        rarity: 'epic',
        origin: 'crafted',
        isBound: true,
        locked: false,
        forgeUsesTotal: 0,
        forgeUsesRemaining: 0,
        baseModifiers: [
          { id: 'test_max_mp_1', sourceId: 'eq', sourceType: 'equipment', stat: 'maxMp', flat: 350 },
        ],
        subAffixes: [],
      }
    }
    highMp.session.restoreAndSettle({ version: 3, savedAtMs: 1_766_230_000_000, slices: highMpSeed }, 1_766_230_000_000)
    expect(highMp.session.getKyNgoSnapshot().layer0NeiLi).toBeLessThan(55)
    expect(highMp.session.getKyNgoSnapshot().assembledMaxMp).toBeGreaterThanOrEqual(550)
    highMp.session.forceSpawnKyNgoStepForTesting('kn_08b', { zoneId: 'road_hiem_dia_tay_nam' })
    const highMpRes = highMp.session.resolveKyNgoChoice('kn_08b_reverse_channel_qi')
    expect(highMpRes.outcome.status).toBe('secret_success')
    expect(highMp.session.getSnapshot().player.alive).toBe(true)

    // 4. Step back consumes spawn cleanly with 0 reward.
    const stepBack = createHeroSession({ nowMs: 1_766_250_000_000, wuXing: 85, neiLi: 60 })
    stepBack.session.forceSpawnKyNgoStepForTesting('kn_08b', { zoneId: 'road_hiem_dia_tay_nam' })
    const sbRes = stepBack.session.resolveKyNgoChoice('kn_08b_step_back')
    expect(sbRes.outcome.status).toBe('normal_fallback')
    expect(sbRes.outcome.consumedSpawn).toBe(true)
    expect(sbRes.outcome.reward).toBeUndefined()
  })

  it('enforces #8C Chained Fallback when either kn_08a or kn_08b is missing (pays Yin materials + Silver + clue, 0 manual, 0 Sat Tran)', () => {
    for (const partial of [[] as const, ['kn_08a'] as const, ['kn_08b'] as const]) {
      const { session } = createHeroSession({
        nowMs: 1_766_300_000_000,
        wuXing: 95,
        completedSteps: partial,
        startInBacMinhChamber: true,
      })
      session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })

      // Attempting to launch Sat Tran directly MUST fail closed while prerequisites are unmet.
      expect(session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran')).toEqual({
        ok: false,
        reason: 'chained_prereq_unmet',
      })
      expect(session.getSnapshot().bacMinhSatTran?.active).toBeFalsy()

      // Resolving choice pays Chained Fallback Yin materials + Silver + poetic clue, ZERO manual.
      const fb = session.resolveKyNgoChoice('kn_08c_trigger_sat_tran')
      expect(fb.outcome.status).toBe('normal_fallback')
      expect(fb.outcome.consumedSpawn).toBe(true)
      expect(fb.outcome.awardedScrollId).toBeUndefined()
      expect(fb.outcome.clueKey).toBe('kyNgo.steps.kn_08c.clue')
      expect(fb.outcome.reward?.silver).toBe(320)
      expect(fb.outcome.reward?.materials).toEqual({ thien_son_tuyet_lien: 2, ngu_hanh_tinh_hoa: 2 })
      expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bac_minh_than_cong')
    }
  })

  it('Test A (60Hz WorldCombatRuntime): Without Lang Ba Vi Bo, even WITH Quy Tuc + full HU_DUN Ward + The Van Tung jump, Hero dies in < 4.0s bypassing Quy Tuc', () => {
    const { session, advanceMs } = createHeroSession({
      nowMs: 1_766_400_000_000,
      wuXing: 90,
      neiLi: 60,
      equipQuyTuc: true,
      equipTheVanTung: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })

    // Grant full 60% maxHp HU_DUN Ward via sole vitals writer before launching Sat Tran!
    const playerEntity = session.combatRuntime.getPlayerCombatEntity()!
    const grantedWard = session.combatRuntime.hitPipeline.vitals.grantExternalWard(
      playerEntity,
      Math.round(playerEntity.maxHp * 0.6),
      'test_full_hu_dun',
    )
    expect(grantedWard).toBeGreaterThan(0)
    expect(session.getSnapshot().player.ward).toBeGreaterThan(0)

    session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    const started = session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran')
    expect(started.ok).toBe(true)

    const dtMs = 1000 / 60
    let deathTick = -1
    for (let tick = 1; tick <= 600; tick += 1) {
      // Cast The Van Tung airborne leap right before threats arrive (at 0.5s, 1.5s, 2.5s) to prove airborne jump CANNOT cheese!
      if (tick === 30 || tick === 90 || tick === 150) {
        session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
      }
      advanceMs(dtMs)
      const snap = session.getSnapshot()
      if (!snap.player.alive) {
        deathTick = tick
        break
      }
    }

    const deathTimeSecNoLangBa = deathTick / 60
    expect(deathTick).toBeGreaterThan(0)
    expect(deathTimeSecNoLangBa).toBeLessThan(4.0)

    const deadSnap = session.getSnapshot()
    expect(deadSnap.player.alive).toBe(false)
    expect(deadSnap.player.hp).toBe(0)
    expect(deadSnap.scriptedDefeatReasonKey).toBe('kyNgo.defeatReasons.satTranLethal')
    expect(deadSnap.bacMinhSatTran?.active).toBeFalsy()
    expect(session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bac_minh_than_cong')

    // A2: Actively running in circles via WASD without Lang Ba Vi Bo also dies well before 4.0s!
    const runner = createHeroSession({
      nowMs: 1_766_450_000_000,
      wuXing: 90,
      neiLi: 60,
      equipQuyTuc: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })
    runner.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(runner.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    let runnerDeathTick = -1
    for (let tick = 1; tick <= 360; tick += 1) {
      const a = tick * 0.08
      runner.session.dispatchCommand({ kind: 'move_direction', dx: Math.cos(a), dy: Math.sin(a) })
      runner.advanceMs(dtMs)
      if (!runner.session.getSnapshot().player.alive) {
        runnerDeathTick = tick
        break
      }
    }
    expect(runnerDeathTick).toBeGreaterThan(0)
    expect(runnerDeathTick / 60).toBeLessThan(4.0)
  })

  it('Test B (60Hz WorldCombatRuntime, 1,200 ticks = 20.0s): With Lv1 Lang Ba Vi Bo ON and ZERO Bac Minh owned, Hero survives full 20.0s with HP === maxHp & MP > 20%, unlocking Bac Minh Than Cong (wuXing >= 80) or consolation (wuXing < 80)', () => {
    // B1: wuXing = 85 (>= 80) -> survives all 1,200 ticks & unlocks giang_ho_bac_minh_than_cong!
    const high = createHeroSession({
      nowMs: 1_766_500_000_000,
      wuXing: 85,
      neiLi: 60,
      equipLangBaLv1: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })

    // Toggle Lv1 Lang Ba Vi Bo stance ON via real cast_skill agile command!
    high.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    expect(high.session.getSnapshot().player.langBaStanceActive).toBe(true)
    expect(high.session.getSnapshot().player.langBaBacMinhFusionActive).toBeFalsy()

    high.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(high.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)

    const dtMs = 1000 / 60
    const initialMaxHp = high.session.getSnapshot().player.maxHp
    let minMpPctWithLangBa = 100
    let activeObserved = false
    for (let tick = 1; tick <= 1220; tick += 1) {
      high.advanceMs(dtMs)
      const snap = high.session.getSnapshot()
      if (snap.bacMinhSatTran?.active) activeObserved = true
      expect(snap.player.alive, `Hero died unexpectedly at tick ${tick}`).toBe(true)
      expect(snap.player.hp, `Hero took damage at tick ${tick}`).toBe(initialMaxHp)
      const mpPct = (snap.player.mp / Math.max(1, snap.player.maxMp)) * 100
      if (mpPct < minMpPctWithLangBa) minMpPctWithLangBa = mpPct
      if (!snap.bacMinhSatTran?.active && tick >= 1200) break
    }

    expect(activeObserved).toBe(true)
    expect(high.session.combatRuntime.satTran.dodgedCount).toBeGreaterThanOrEqual(40)
    expect(minMpPctWithLangBa).toBeGreaterThan(20)

    const finalSnap = high.session.getSnapshot()
    expect(finalSnap.player.alive).toBe(true)
    expect(finalSnap.player.hp).toBe(finalSnap.player.maxHp)
    expect(finalSnap.bacMinhSatTran?.active).toBeFalsy()

    const pending = high.session.consumePendingKyNgoCombatResolution()
    expect(pending?.kind).toBe('resolved')
    expect(pending?.settlement.result).toBe('victory')
    if (pending?.kind === 'resolved') {
      expect(pending.outcome.status).toBe('secret_success')
      expect(pending.outcome.awardedScrollId).toBe('giang_ho_bac_minh_than_cong')
      expect(pending.outcome.consumedSpawn).toBe(true)
    }
    expect(high.session.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('giang_ho_bac_minh_than_cong')
    expect(high.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // B2: wuXing = 79 (< 80) -> survives full 20.0s, gets rich Insight + Yin materials + reflection, ZERO manual!
    const lowWx = createHeroSession({
      nowMs: 1_766_600_000_000,
      wuXing: 79,
      neiLi: 60,
      equipLangBaLv1: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })
    lowWx.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    lowWx.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(lowWx.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    for (let tick = 1; tick <= 1220; tick += 1) {
      lowWx.advanceMs(dtMs)
      if (!lowWx.session.getSnapshot().bacMinhSatTran?.active && tick >= 1200) break
    }
    const lowPending = lowWx.session.consumePendingKyNgoCombatResolution()
    expect(lowPending?.kind).toBe('resolved')
    if (lowPending?.kind === 'resolved') {
      expect(lowPending.outcome.status).toBe('gate_failed')
      expect(lowPending.outcome.awardedScrollId).toBeUndefined()
      expect(lowPending.outcome.clueKey).toBe('kyNgo.steps.kn_08c.clueWuXing')
      expect(lowPending.outcome.reward?.insight).toBe(640)
      expect(lowPending.outcome.reward?.materials).toEqual({ thien_son_tuyet_lien: 3, ngu_hanh_tinh_hoa: 3 })
    }
    expect(lowWx.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bac_minh_than_cong')

    // B3: Stepping outside R = 6.2m containment aborts and fails Sat Tran, consuming spawn cleanly.
    const flee = createHeroSession({
      nowMs: 1_766_700_000_000,
      wuXing: 90,
      neiLi: 60,
      equipLangBaLv1: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })
    flee.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    flee.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(flee.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    // Walk South down the corridor toward Lang Hoan hall (y + 320px > 6.2m).
    flee.session.dispatchCommand({ kind: 'move_direction', dx: 0, dy: 1 })
    for (let tick = 1; tick <= 180; tick += 1) {
      flee.advanceMs(dtMs)
      if (!flee.session.getSnapshot().bacMinhSatTran?.active) break
    }
    const fleePending = flee.session.consumePendingKyNgoCombatResolution()
    expect(fleePending?.kind).toBe('resolved')
    expect(fleePending?.settlement.result).toBe('fled')
    expect(flee.session.getKyNgoSnapshot().activeSpawn).toBeNull()
    expect(flee.session.getDetachedSlices().xinfaV3?.ownedScrollIds).not.toContain('giang_ho_bac_minh_than_cong')
  })

  it('Test C (Diegetic Purity Guard): ZERO lang_ba/langBa checks in BacMinhSatTranController.ts and ZERO spoilers in SatTranCountdownPill.vue, vi.json, or en.json', () => {
    expect(ctrlSrc).not.toMatch(/lang_?ba/i)
    expect(pillSrc).not.toMatch(/lang_?ba|L\u0103ng Ba|Th\u00e2n Ph\u00e1p|Space|B\u1eafc Minh/i)

    interface KyNgoLocaleSubset {
      readonly kyNgo: {
        readonly defeatReasons: Record<string, string>
        readonly npcs: Record<string, string>
        readonly callouts: Record<string, string>
        readonly satTran: { readonly pillLabel: string }
        readonly steps: Record<string, Record<string, string>>
      }
    }
    const locales = [
      { code: 'vi', data: viLocale as KyNgoLocaleSubset },
      { code: 'en', data: enLocale as KyNgoLocaleSubset },
    ] as const

    for (const { code, data } of locales) {
      expect(data.kyNgo.satTran.pillLabel, `${code} pill spoiler`).not.toMatch(
        /L\u0103ng Ba|Lang Ba|Th\u00e2n Ph\u00e1p|Space|B\u1eafc Minh|Beiming/i,
      )
      for (const k of ['bacMinhBacklash', 'satTranLethal'] as const) {
        const val = data.kyNgo.defeatReasons[k]!
        expect(val, `${code} defeatReason.${k} spoiler`).not.toMatch(/L\u0103ng Ba|Lang Ba|B\u1eafc Minh|Beiming|\b(55|550|80)\b/i)
      }
      for (const k of ['kn08cSatTranStart', 'kn08cSatTranVictory'] as const) {
        const val = data.kyNgo.callouts[k]!
        expect(val, `${code} callout.${k} spoiler`).not.toMatch(/L\u0103ng Ba|Lang Ba|B\u1eafc Minh|Beiming|\b(55|550|80)\b/i)
      }
      for (const stepId of ['kn_08a', 'kn_08b', 'kn_08c'] as const) {
        expect(data.kyNgo.npcs[stepId]!, `${code} npcs.${stepId}`).not.toMatch(/B\u1eafc Minh|Beiming|L\u0103ng Ba|Lang Ba/i)
        const stepObj = data.kyNgo.steps[stepId]!
        for (const [k, val] of Object.entries(stepObj)) {
          expect(val, `Pipe char found in ${code}.${stepId}.${k}`).not.toContain('|')
          expect(val, `Lang Ba spoiler in ${code}.${stepId}.${k}`).not.toMatch(/L\u0103ng Ba|Lang Ba/i)
          expect(val, `Numeric stat spoiler in ${code}.${stepId}.${k}`).not.toMatch(/\b(55|550|80)\b/)
          if (!(stepId === 'kn_08c' && k === 'outcomeSecret')) {
            expect(val, `Premature Bac Minh name in ${code}.${stepId}.${k}`).not.toMatch(/B\u1eafc Minh|Beiming/i)
          }
        }
      }
    }
    // Verify post-earn kn_08c.outcomeSecret DOES announce Bac Minh Than Cong (vi) / Beiming Divine Art (en)!
    expect((viLocale as KyNgoLocaleSubset).kyNgo.steps.kn_08c!.outcomeSecret).toContain('B\u1eafc Minh Th\u1ea7n C\u00f4ng')
    expect((enLocale as KyNgoLocaleSubset).kyNgo.steps.kn_08c!.outcomeSecret).toContain('Beiming Divine Art')
    // Verify catalog step specs exist and use verified props & hurt pose on kn_08b.
    expect(getKyNgoStepDef('kn_08a')?.propKind).toBe('tieu_dao_stele')
    expect(getKyNgoStepDef('kn_08b')?.propKind).toBe('cracked_qi_stone')
    expect(getKyNgoStepDef('kn_08b')?.npcPose).toBe('hurt')
    expect(getKyNgoStepDef('kn_08c')?.interactionMode).toBe('sat_tran_8c')
  })

  it('Test D (Regression Guards): off-center & walking & low-MP survival, mid-trial toggle OFF lethality, single-fire victory audio/VFX, ring visual-physics parity, and wrong-zone fail-closed', () => {
    const dtMs = 1000 / 60

    // D1: Wrong-zone start guard fails closed without activating Sat Tran.
    const wrongZone = createHeroSession({
      nowMs: 1_766_750_000_000,
      wuXing: 90,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: false,
    })
    wrongZone.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(wrongZone.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran')).toEqual({
      ok: false,
      reason: 'wrong_zone',
    })

    // D2: Ring visual telegraph matches physics 1:1 at R = 0m, honors full 0.42s windup even on large dt, and expands monotonically outward at R = 5.95m.
    const ctrlCenter = new BacMinhSatTranController()
    ctrlCenter.start({ spawnId: 'r0', choiceId: 'kn_08c_trigger_sat_tran', nowMs: 1000 })
    const spawnStep = ctrlCenter.step({
      dtSeconds: 0.9,
      currentZoneId: 'dong_phu_vo_luong_son',
      playerPos: BAC_MINH_CHAMBER_CENTER,
      playerAlive: true,
      zonePxPerMeter: 46,
      nowMs: 1900,
    })
    expect(spawnStep.ringTelegraphStarted).toBe(true)
    expect(spawnStep.ringDetonations).toHaveLength(0)
    const vis0 = ctrlCenter.getVisualState()!.rings[0]!
    expect(vis0.innerRadiusM).toBe(0)
    expect(vis0.outerRadiusM).toBeCloseTo(0.48, 2)

    const ctrlEdge = new BacMinhSatTranController()
    ctrlEdge.start({ spawnId: 'r595', choiceId: 'kn_08c_trigger_sat_tran', nowMs: 1000 })
    const edgeDelta = worldDirToLogicalDeltaPx(1, 0, 5.95, 46)
    const edgePos = { x: BAC_MINH_CHAMBER_CENTER.x + edgeDelta.dxPx, y: BAC_MINH_CHAMBER_CENTER.y + edgeDelta.dyPx }
    ctrlEdge.step({ dtSeconds: 0.85, currentZoneId: 'dong_phu_vo_luong_son', playerPos: edgePos, playerAlive: true, zonePxPerMeter: 46, nowMs: 1850 })
    const beforeOuter = ctrlEdge.getVisualState()!.rings[0]!.outerRadiusM
    ctrlEdge.step({ dtSeconds: 0.42, currentZoneId: 'dong_phu_vo_luong_son', playerPos: edgePos, playerAlive: true, zonePxPerMeter: 46, nowMs: 2270 })
    ctrlEdge.step({ dtSeconds: 0.3, currentZoneId: 'dong_phu_vo_luong_son', playerPos: edgePos, playerAlive: true, zonePxPerMeter: 46, nowMs: 2570 })
    const duringOuter = ctrlEdge.getVisualState()!.rings[0]!.outerRadiusM
    expect(duringOuter).toBeGreaterThan(beforeOuter)

    // D3: Off-center R = 3.5m (typical click distance) + R = 5.8m + starting at 25% MP all survive 20s cleanly, and victory audio/VFX fire strictly once (no duplicates)!
    const offDelta = worldDirToLogicalDeltaPx(0, 1, 3.5, 46)
    const offCenter = createHeroSession({
      nowMs: 1_766_800_000_000,
      wuXing: 85,
      neiLi: 60,
      equipLangBaLv1: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
      startPosition: { x: BAC_MINH_CHAMBER_CENTER.x + offDelta.dxPx, y: BAC_MINH_CHAMBER_CENTER.y + offDelta.dyPx },
      startMpFraction: 0.25,
    })
    offCenter.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    const startSnapOff = offCenter.session.getSnapshot()
    expect(startSnapOff.player.mp / Math.max(1, startSnapOff.player.maxMp)).toBeLessThan(0.3)
    offCenter.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(offCenter.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    const victoryAudioIds: string[] = []
    let victoryQiBurstCount = 0
    for (let tick = 1; tick <= 1220; tick += 1) {
      const snap = offCenter.advanceMs(dtMs)
      expect(snap.player.alive, `Off-center low-MP hero died at tick ${tick}`).toBe(true)
      for (const a of snap.audioEvents) {
        if (a.id === 'explode' || a.id === 'sfx_boss_defeat_gong') victoryAudioIds.push(a.id)
      }
      for (const v of snap.vfxEvents) {
        if (v.burstKind === 'ky_ngo_qi_channel') victoryQiBurstCount += 1
      }
      if (!snap.bacMinhSatTran?.active && tick >= 1200) break
    }
    const offPending = offCenter.session.consumePendingKyNgoCombatResolution()
    expect(offPending?.settlement.result).toBe('victory')
    expect(victoryQiBurstCount).toBe(1)
    expect(victoryAudioIds).toEqual(['explode', 'sfx_boss_defeat_gong'])
    if (offPending?.kind === 'resolved') {
      expect(offPending.outcome.sfxIds).toEqual(['btse_levelup01'])
      expect(offPending.outcome.combatEffect).toBeUndefined()
    }

    // D4: Toggling Lang Ba Vi Bo OFF mid-trial at t = 5.0s kills the hero within < 4.0s and consumes spawn!
    const toggleOff = createHeroSession({
      nowMs: 1_766_850_000_000,
      wuXing: 90,
      neiLi: 60,
      equipLangBaLv1: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
    })
    toggleOff.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
    toggleOff.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(toggleOff.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    let offDeathTick = -1
    for (let tick = 1; tick <= 600; tick += 1) {
      if (tick === 300) toggleOff.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
      toggleOff.advanceMs(dtMs)
      if (!toggleOff.session.getSnapshot().player.alive) {
        offDeathTick = tick
        break
      }
    }
    expect(offDeathTick).toBeGreaterThan(300)
    expect((offDeathTick - 300) / 60).toBeLessThan(4.0)
    expect(toggleOff.session.getKyNgoSnapshot().activeSpawn).toBeNull()

    // D5: No-Lang-Ba player standing near perimeter (R = 5.5m) spamming Kim Nhan Cong agile i-frames STILL dies in < 4.0s!
    const rimDelta = worldDirToLogicalDeltaPx(1, 0, 5.5, 46)
    const rimNoLangBa = createHeroSession({
      nowMs: 1_766_900_000_000,
      wuXing: 90,
      neiLi: 60,
      equipKimNhanCong: true,
      completedSteps: ['kn_08a', 'kn_08b'],
      startInBacMinhChamber: true,
      startPosition: { x: BAC_MINH_CHAMBER_CENTER.x + rimDelta.dxPx, y: BAC_MINH_CHAMBER_CENTER.y + rimDelta.dyPx },
    })
    rimNoLangBa.session.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    expect(rimNoLangBa.session.startKyNgoCombatTrial('kn_08c_trigger_sat_tran').ok).toBe(true)
    let rimDeathTick = -1
    for (let tick = 1; tick <= 360; tick += 1) {
      if (tick === 40 || tick === 65 || tick === 90) rimNoLangBa.session.dispatchCommand({ kind: 'cast_skill', slotId: 'agile' })
      rimNoLangBa.advanceMs(dtMs)
      if (!rimNoLangBa.session.getSnapshot().player.alive) {
        rimDeathTick = tick
        break
      }
    }
    expect(rimDeathTick).toBeGreaterThan(0)
    expect(rimDeathTick / 60).toBeLessThan(4.0)
  })
})
