// Unit tests for 5-Chapter Sequential Body Progression (v3.6):
// Ren Than (24, stage-first) -> Ky Kinh Bat Mach (32 = 4x8 + 4 Dai Chu Thien, zero Pianxiang) ->
// Cuu Chuyen (36) -> Ngu Khi Quy Tang (45 = 9x5 Tam->Can->Ty->Phe->Than + 4 resonances at 1/3/6/9) ->
// Hon Nguyen Cuu Trung (54 = 9 word rings 2..10), 15% Vo Hoc, and legacy save compatibility.

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { evaluateAutomaticRealmProgress } from '../stats/SelfCultivatedStats'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import {
  createInitialUnitStatsLayer0State,
  createUnitStatsFeatureModule,
  UNIT_STATS_MODULE_ID,
  type UnitStatsLayer0State,
} from '../stats/UnitStatsModule'
import {
  BODY_RANK_REWARD_SCALES,
  buildBodyLayer1Contribution,
  canAdvanceAnyBodyChapter,
  checkCuuChuyenPrereq,
  checkKimCangPrereq,
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianResonanceTier,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  countCompletedHonNguyenRings,
  createInitialBodyChaptersV3State,
  evaluateBodyChapterLocks,
  getActiveSequentialMeridian,
  getActiveSequentialOrgan,
  getCuuChuyenStepDelta,
  getHonNguyenStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  HON_NGUYEN_RING_SPECS,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  MERIDIAN_RESONANCE_MILESTONES,
  normalizeBodyChaptersV3State,
  ORGAN_IDS,
  ORGAN_RESONANCE_MILESTONES,
  resolveHonNguyenStepMeta,
  resolveOrganRanks,
  sumCuuChuyenDeltas,
  sumKimCangDeltas,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  upgradeMeridianRank,
  upgradeOrganRank,
  type BodyChaptersLockSummary,
} from './BodyMeridiansV3'
import { BODY_MERIDIANS_MODULE_ID, createBodyMeridiansFeatureModule } from './BodyMeridiansModule'

describe('BodyMeridiansV3 (Sequential 5-Chapter v3.6)', () => {
  it('enforces 100% sequential 24 -> 32 -> 36 -> 45 -> 54 unlock chain and fixed cycle order', () => {
    const state = createInitialBodyChaptersV3State()
    expect(MERIDIAN_IDS).toEqual(['nham', 'doi', 'am_kieu', 'am_duy', 'duong_duy', 'duong_kieu', 'xung', 'doc'])
    expect(ORGAN_IDS).toEqual(['tam', 'can', 'ty', 'phe', 'than'])

    // Ch.1 Ren Than runs stage-first: Luyen Bi 1..4 -> Nhuc 1..4 -> ... -> Mach 1..4.
    expect(TOI_COT_STEPS_24).toHaveLength(24)
    for (let s = 0; s < 6; s += 1) {
      for (let r = 1; r <= 4; r += 1) {
        const entry = TOI_COT_STEPS_24[s * 4 + (r - 1)]!
        expect(entry.stageId).toBe(TOI_COT_STAGE_IDS[s])
        expect(entry.realmRank).toBe(r)
      }
    }

    // Ch.2 locked until Ren Than reaches 24/24.
    state.toiCotLevel = 23
    expect(evaluateBodyChapterLocks(state).meridian.unlocked).toBe(false)
    expect(upgradeMeridianRank({ state, meridianId: 'nham' })).toEqual({
      ok: false,
      reason: 'meridians_locked_require_toi_cot',
    })

    // Unlock Ch.2 at 24/24; out-of-order meridian must be rejected, sequential 4 rounds succeed.
    state.toiCotLevel = MAX_TOI_COT_LEVEL
    expect(evaluateBodyChapterLocks(state).meridian.unlocked).toBe(true)
    expect(upgradeMeridianRank({ state, meridianId: 'doc' })).toEqual({
      ok: false,
      reason: 'meridian_out_of_order',
    })

    for (let round = 1; round <= MAX_MERIDIAN_RANK; round += 1) {
      for (const id of MERIDIAN_IDS) {
        expect(getActiveSequentialMeridian(state)).toEqual({ meridianId: id, targetRank: round })
        expect(upgradeMeridianRank({ state, meridianId: id })).toEqual({
          ok: true,
          meridianId: id,
          newRank: round,
        })
      }
      expect(computeMeridianResonanceTier(state)).toBe(round)
      if (round < MAX_MERIDIAN_RANK) {
        expect(checkCuuChuyenPrereq(state)).toMatchObject({
          ok: false,
          reason: 'cuu_chuyen_locked_require_meridians',
        })
      }
    }
    expect(getActiveSequentialMeridian(state)).toBeNull()
    expect(checkCuuChuyenPrereq(state)).toEqual({ ok: true, nextStep: 1, targetRank: 1 })

    // Body contributes ZERO Pianxiang (Five Natures belong strictly to Heart Methods).
    const bodyContrib = buildBodyLayer1Contribution(state)
    expect(bodyContrib.pianXiang).toBeUndefined()
    expect(bodyContrib.pctStats?.regenHpTurnPct).toBeGreaterThan(0.04)
    expect(bodyContrib.pctStats?.regenMpTurnPct).toBeGreaterThan(0.04)

    // Ch.4 locked until Cuu Chuyen reaches 36/36.
    state.cuuChuyenStep = 35
    expect(upgradeOrganRank({ state, organId: 'tam' })).toEqual({
      ok: false,
      reason: 'ngu_tang_locked_require_cuu_chuyen',
    })

    // Unlock Ch.4 at 36/36; out-of-order organ rejected, 9 rounds of Tam->Can->Ty->Phe->Than succeed.
    state.cuuChuyenStep = MAX_CUU_CHUYEN_STEPS
    expect(upgradeOrganRank({ state, organId: 'can' })).toEqual({
      ok: false,
      reason: 'organ_out_of_order',
    })
    for (let round = 1; round <= MAX_ORGAN_RANK; round += 1) {
      for (const id of ORGAN_IDS) {
        expect(getActiveSequentialOrgan(state)).toEqual({ organId: id, targetRank: round })
        expect(upgradeOrganRank({ state, organId: id })).toEqual({
          ok: true,
          organId: id,
          newRank: round,
        })
      }
      const expectedRes = round >= 9 ? 4 : round >= 6 ? 3 : round >= 3 ? 2 : 1
      expect(computeOrganResonanceTier(state)).toBe(expectedRes)
      if (round < MAX_ORGAN_RANK) {
        expect(checkKimCangPrereq(state)).toEqual({
          ok: false,
          reason: 'kim_cang_locked_require_ngu_tang',
        })
      }
    }
    expect(state.nguTangStep).toBe(45)
    expect(getActiveSequentialOrgan(state)).toBeNull()
    expect(checkKimCangPrereq(state)).toEqual({ ok: true, nextStep: 1 })
  })

  it('verifies 4 Dai Chu Thien resonances, 4 Ngu Khi resonances (1/3/6/9), 54 Hon Nguyen words (2..10), and legacy save compatibility', () => {
    expect(computeBodyCombatExpCost(0)).toBe(0)
    expect(computeBodyCombatExpCost(20)).toBe(5)
    expect(computeBodyCombatExpCost(100)).toBe(15)
    expect(BODY_RANK_REWARD_SCALES).toEqual([0, 1.0, 1.25, 1.6, 2.1])

    // Ch.2 Dai Chu Thien 4 resonances: uniform HP, MP, HP/MP regen at 8/16/24/32.
    expect(MERIDIAN_RESONANCE_MILESTONES.map((m) => [m.id, m.requiredMinRank, m.requiredSteps])).toEqual([
      ['so_thong_bat_mach', 1, 8],
      ['tieu_chu_thien_thong', 2, 16],
      ['dai_chu_thien_chuyen', 3, 24],
      ['chu_thien_vien_man', 4, 32],
    ])
    for (const m of MERIDIAN_RESONANCE_MILESTONES) {
      expect(m.flatStats?.maxHp).toBeGreaterThan(0)
      expect(m.flatStats?.maxMp).toBeGreaterThan(0)
      expect(m.pctStats?.regenHpTurnPct).toBeGreaterThan(0)
      expect(m.pctStats?.regenMpTurnPct).toBeGreaterThan(0)
    }

    // Ch.4 Ngu Khi 4 resonances at rounds 1/3/6/9 (5/15/30/45).
    expect(ORGAN_RESONANCE_MILESTONES.map((m) => [m.id, m.requiredMinRank, m.requiredSteps])).toEqual([
      ['so_chuyen', 1, 5],
      ['trung_chuyen', 3, 15],
      ['ngu_khi_trieu_nguyen', 6, 30],
      ['ngu_khi_quy_nguyen', 9, 45],
    ])

    // Ch.5 Hon Nguyen Cuu Trung: 9 concentric word rings (2, 3, 4, 5, 6, 7, 8, 9, 10 = 54 steps).
    expect(HON_NGUYEN_RING_SPECS.map((r) => r.count)).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(MAX_HON_NGUYEN_STEPS).toBe(54)
    expect(resolveHonNguyenStepMeta(1)).toMatchObject({ tier: 1, ringId: 'luong_nghi', wordId: 'am', stepInRing: 1, ringSize: 2, completesRing: false })
    expect(resolveHonNguyenStepMeta(2)).toMatchObject({ tier: 1, wordId: 'duong', completesRing: true })
    expect(resolveHonNguyenStepMeta(54)).toMatchObject({ tier: 9, ringId: 'thap_can', wordId: 'quy', stepInRing: 10, ringSize: 10, completesRing: true })
    expect(countCompletedHonNguyenRings(0)).toBe(0)
    expect(countCompletedHonNguyenRings(2)).toBe(1)
    expect(countCompletedHonNguyenRings(5)).toBe(2)
    expect(countCompletedHonNguyenRings(54)).toBe(9)

    // Progressive scaling verification across chapters.
    const nhamR1 = getMeridianRankDelta('nham', 1)
    const nhamR4 = getMeridianRankDelta('nham', 4)
    expect(nhamR4.flatStats?.neiLi).toBe(Math.round((nhamR1.flatStats?.neiLi ?? 0) * 2.1))
    expect(sumCuuChuyenDeltas(36).flatStats?.battleStaminaRegenBonus).toBeCloseTo(8.1, 2)
    expect(getCuuChuyenStepDelta(28).flatStats?.battleStaminaRegenBonus).toBeCloseTo(0.32, 2)
    expect(getOrganRankDelta('tam', 9).flatStats?.maxHp).toBeGreaterThan(getOrganRankDelta('tam', 1).flatStats?.maxHp ?? 0)
    expect(getHonNguyenStepDelta(2).pctStats?.allDamageBonusPct).toBeGreaterThan(0)
    expect(sumKimCangDeltas(54).flatStats?.maxHp).toBeGreaterThan(5_000)

    // Total Body economy across all 191 steps stays cohesive (~226k Tam Dac, ~34k Vo Hoc).
    let totalInsight = 0
    for (let s = 1; s <= MAX_TOI_COT_LEVEL; s += 1) totalInsight += computeBodyChapterStepCost('toi_cot', s)
    for (let r = 1; r <= MAX_MERIDIAN_RANK; r += 1) totalInsight += computeMeridianUpgradeCost(r) * MERIDIAN_IDS.length
    for (let s = 1; s <= MAX_CUU_CHUYEN_STEPS; s += 1) totalInsight += computeBodyChapterStepCost('cuu_chuyen', s)
    for (let r = 1; r <= MAX_ORGAN_RANK; r += 1) totalInsight += computeOrganUpgradeCost(r) * ORGAN_IDS.length
    for (let s = 1; s <= MAX_HON_NGUYEN_STEPS; s += 1) totalInsight += computeBodyChapterStepCost('kim_cang', s)
    expect(totalInsight).toBe(225_950)

    // Legacy save validation & clamping: accepts meridianPianxiangAlloc, partial meridianSubNodes,
    // legacy nguTangStep without organRanks, and out-of-bounds clamping without crashing.
    const bodyMod = createBodyMeridiansFeatureModule()
    const legacySave = {
      toiCotLevel: 40,
      meridianRanks: { nham: 6, doi: 2, am_kieu: 1, am_duy: 0, duong_duy: 0, duong_kieu: 0, xung: 0, doc: 3 },
      meridianSubNodes: { nham: 5, doi: 1, am_kieu: 0, am_duy: 0, duong_duy: 0, duong_kieu: 0, xung: 0, doc: 4 },
      meridianPianxiangAlloc: { nham: 'yin', doi: 'rou', am_kieu: 'rou', am_duy: 'yin', duong_duy: 'yang', duong_kieu: 'gang', xung: 'gang', doc: 'yang' },
      cuuChuyenStep: 12,
      nguTangStep: 7,
      kimCangLevel: 4,
      quanTheRate: 0,
      bodyExpPool: 100,
    }
    const validatedLegacy = bodyMod.validateState(legacySave, 0)
    expect(validatedLegacy.toiCotLevel).toBe(24)
    expect(validatedLegacy.meridianRanks.nham).toBe(4)
    expect(validatedLegacy.meridianRanks.doc).toBe(3)
    expect(validatedLegacy.meridianSubNodes?.nham).toBe(0)
    expect(validatedLegacy.cuuChuyenStep).toBe(12)
    expect(validatedLegacy.kimCangLevel).toBe(4)
    const legacyOrgans = resolveOrganRanks(validatedLegacy)
    expect(ORGAN_IDS.reduce((s, id) => s + legacyOrgans[id], 0)).toBe(7)
    expect(legacyOrgans.tam).toBe(2)
    expect(legacyOrgans.can).toBe(2)

    const dirty = {
      ...createInitialBodyChaptersV3State(),
      toiCotLevel: 99,
      cuuChuyenStep: 99,
      kimCangLevel: 99,
      meridianRanks: { nham: 9, doi: -2, doc: 3 },
    }
    const normalized = normalizeBodyChaptersV3State(dirty as never)
    expect(normalized.toiCotLevel).toBe(24)
    expect(normalized.cuuChuyenStep).toBe(36)
    expect(normalized.kimCangLevel).toBe(54)
    expect(normalized.meridianRanks.nham).toBe(4)
    expect(normalized.meridianRanks.doi).toBe(0)
  })

  it('plugs into GameKernel enforcing sequential upgrades, retiring allocate_meridian_pianxiang, and boosting live stamina regen', () => {
    const k = new GameKernel({ nowMs: () => 5_000 })
    k.registerModule(createUnitStatsFeatureModule())
    k.registerModule(createBodyMeridiansFeatureModule())
    k.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 500_000 } })
    k.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 500_000 } })

    // Complete all 24 Ren Than steps.
    for (let i = 0; i < MAX_TOI_COT_LEVEL; i += 1) {
      expect(
        k.dispatchCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'advance_chapter',
          payload: { chapter: 'toi_cot' },
        }).ok,
      ).toBe(true)
    }

    // Retired Dieu Khi command cleanly rejects with dieu_khi_removed.
    expect(
      k.dispatchCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'allocate_meridian_pianxiang',
        payload: { meridianId: 'nham', pianxiang: 'yang' },
      }),
    ).toEqual({ ok: false, reason: 'dieu_khi_removed' })

    // Complete all 32 Meridian steps sequentially (also verifying omitted meridianId auto-advances next in round).
    for (let step = 0; step < 32; step += 1) {
      expect(
        k.dispatchCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'upgrade_meridian',
          payload: {},
        }).ok,
      ).toBe(true)
    }

    const preStamina = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: k.collectStatContributions(),
    })
    expect(preStamina.pianxiang).toEqual({ yin: 0, rou: 0, yang: 0, gang: 0, du: 0 })
    expect(preStamina.regenMpTurnPct).toBeGreaterThan(0.04)

    for (let s = 1; s <= MAX_CUU_CHUYEN_STEPS; s += 1) {
      expect(
        k.dispatchCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'advance_chapter',
          payload: { chapter: 'cuu_chuyen' },
        }).ok,
      ).toBe(true)
    }
    const postStamina = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: k.collectStatContributions(),
    })
    expect(postStamina.battleStaminaRegenPerSec).toBeGreaterThan(preStamina.battleStaminaRegenPerSec + 8)

    const bodyUi = k.exportAllUiContracts()[BODY_MERIDIANS_MODULE_ID] as {
      chapterLocks: BodyChaptersLockSummary
      meridianResonanceTier: number
      activeOrganId: string
    }
    expect(bodyUi.chapterLocks.ngu_tang.unlocked).toBe(true)
    expect(bodyUi.meridianResonanceTier).toBe(4)
    expect(bodyUi.activeOrganId).toBe('tam')

    // Reject explicit invalid organId and out-of-order organId without deducting currency or mutating state.
    const statsBeforeInvalid = k.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(
      k.dispatchCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'advance_chapter',
        payload: { chapter: 'ngu_tang', organId: 'bogus_organ' },
      }),
    ).toEqual({ ok: false, reason: 'invalid_organ_id' })
    expect(
      k.dispatchCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'advance_chapter',
        payload: { chapter: 'ngu_tang', organId: 'can' },
      }),
    ).toEqual({ ok: false, reason: 'organ_out_of_order' })
    const statsAfterInvalid = k.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(statsAfterInvalid.insightCurrent).toBe(statsBeforeInvalid.insightCurrent)
    expect(statsAfterInvalid.combatExp).toBe(statsBeforeInvalid.combatExp)
    expect(k.getDetachedSlice<{ nguTangStep: number }>(BODY_MERIDIANS_MODULE_ID)?.nguTangStep).toBe(0)

    // Unnormalized legacy toiCotLevel (> 24) and cuuChuyenStep (> 36) must not inflate auto-realm depth score.
    const baseUnit = createInitialUnitStatsLayer0State()
    const cappedBody = { ...createInitialBodyChaptersV3State(), toiCotLevel: MAX_TOI_COT_LEVEL, cuuChuyenStep: MAX_CUU_CHUYEN_STEPS }
    const unnormalizedBody = { ...createInitialBodyChaptersV3State(), toiCotLevel: 66, cuuChuyenStep: 99 }
    expect(evaluateAutomaticRealmProgress(baseUnit, unnormalizedBody).attainmentScore).toBe(
      evaluateAutomaticRealmProgress(baseUnit, cappedBody).attainmentScore,
    )

    // Dual-currency affordability guard.
    const step1Insight = computeBodyChapterStepCost('toi_cot', 1)
    const step1Exp = computeBodyCombatExpCost(step1Insight)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight, step1Exp - 1)).toBe(false)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight - 1, step1Exp)).toBe(false)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight, step1Exp)).toBe(true)
  })
})
