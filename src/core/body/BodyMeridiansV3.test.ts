// Unit tests for Linear 5-Chapter Body v3.5 (Toi Cot 24, 8 Free-Order Direct-Rank Meridians x 4,
// Cuu Chuyen 36, 5 Organs x 4 + 4 Resonances, Bat Hoai Kim Cang 9 w/ maxHp, 15% Vo Hoc, scaled rewards).

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import { createUnitStatsFeatureModule, UNIT_STATS_MODULE_ID } from '../stats/UnitStatsModule'
import {
  allocateMeridianPianxiang,
  BODY_RANK_REWARD_SCALES,
  buildBodyLayer1Contribution,
  canAdvanceAnyBodyChapter,
  checkCuuChuyenPrereq,
  checkKimCangPrereq,
  computeBodyChapterStepCost,
  computeBodyCombatExpCost,
  computeMeridianPianxiangTotals,
  computeMeridianUpgradeCost,
  computeOrganResonanceTier,
  computeOrganUpgradeCost,
  createInitialBodyChaptersV3State,
  evaluateBodyChapterLocks,
  getCuuChuyenStepDelta,
  getKimCangStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  MAX_CUU_CHUYEN_STEPS,
  MAX_KIM_CANG_LEVEL,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  normalizeBodyChaptersV3State,
  ORGAN_IDS,
  ORGAN_RESONANCE_MILESTONES,
  resolveOrganRanks,
  sumCuuChuyenDeltas,
  sumKimCangDeltas,
  upgradeMeridianRank,
  upgradeOrganRank,
  type BodyChaptersLockSummary,
} from './BodyMeridiansV3'
import { BODY_MERIDIANS_MODULE_ID, createBodyMeridiansFeatureModule } from './BodyMeridiansModule'

describe('BodyMeridiansV3 (Linear 5-Chapter v3.5)', () => {
  it('enforces linear 5-chapter unlocks, free-order direct meridian ranks (0..4), and +8..+32 Dieu Khi', () => {
    const state = createInitialBodyChaptersV3State()
    expect(MERIDIAN_IDS).toEqual(['nham', 'doi', 'am_kieu', 'am_duy', 'duong_duy', 'duong_kieu', 'xung', 'doc'])

    // Ch.2 locked until Toi Cot >= 6.
    expect(evaluateBodyChapterLocks(state).meridian.unlocked).toBe(false)
    expect(upgradeMeridianRank({ state, meridianId: 'nham' })).toEqual({
      ok: false,
      reason: 'meridians_locked_require_toi_cot',
    })
    state.toiCotLevel = 5
    expect(upgradeMeridianRank({ state, meridianId: 'doc' })).toEqual({
      ok: false,
      reason: 'meridians_locked_require_toi_cot',
    })

    // Once Toi Cot == 6, ANY meridian can train Ranks 1 -> 2 -> 3 -> 4 directly in ANY order!
    state.toiCotLevel = 6
    for (let r = 1; r <= 4; r += 1) {
      expect(upgradeMeridianRank({ state, meridianId: 'doc' })).toEqual({
        ok: true,
        newRank: r,
      })
    }
    expect(state.meridianRanks.doc).toBe(4)
    expect(state.meridianSubNodes?.doc).toBe(0)

    // Ch.3 still locked because remaining 7 meridians are at Rank 0.
    expect(checkCuuChuyenPrereq(state)).toMatchObject({
      ok: false,
      reason: 'cuu_chuyen_locked_require_meridians',
    })

    // Raise remaining 7 meridians directly to Rank 4 and verify +32 Dieu Khi & Ch.3 free unlock.
    for (const id of MERIDIAN_IDS) {
      while ((state.meridianRanks[id] ?? 0) < 4) {
        expect(upgradeMeridianRank({ state, meridianId: id }).ok).toBe(true)
      }
      expect(allocateMeridianPianxiang({ state, meridianId: id, pianxiang: 'rou' }).ok).toBe(true)
    }
    expect(computeMeridianPianxiangTotals(state).rou).toBe(32)
    expect(checkCuuChuyenPrereq(state)).toEqual({ ok: true, nextStep: 1, targetRank: 1 })

    // Reallocation blocked in combat.
    expect(
      allocateMeridianPianxiang({ state, meridianId: 'nham', pianxiang: 'yang', inCombat: true }),
    ).toEqual({ ok: false, reason: 'cannot_reallocate_in_combat' })

    // Ch.3 steps 1..8 leave Ch.4 locked; step 9 unlocks all 4 ranks of Ch.4 freely.
    state.cuuChuyenStep = 8
    expect(upgradeOrganRank({ state, organId: 'than' })).toEqual({
      ok: false,
      reason: 'ngu_tang_locked_require_cuu_chuyen',
    })
    state.cuuChuyenStep = 9
    for (let r = 1; r <= 4; r += 1) {
      expect(upgradeOrganRank({ state, organId: 'than' })).toEqual({ ok: true, newRank: r })
    }

    // Ch.5 Kim Cang locked until ALL 5 organs >= 3.
    expect(checkKimCangPrereq(state)).toEqual({
      ok: false,
      reason: 'kim_cang_locked_require_ngu_tang',
    })
    for (const id of ORGAN_IDS) {
      while ((state.organRanks?.[id] ?? 0) < 3) {
        expect(upgradeOrganRank({ state, organId: id }).ok).toBe(true)
      }
    }
    expect(checkKimCangPrereq(state)).toEqual({ ok: true, nextStep: 1 })
  })

  it('enforces 15% Vo Hoc economy, progressive rank scaling, 4 Organ Resonances, Kim Cang maxHp, and save clamping', () => {
    // 15% combatExp curve (min 5 when insight > 0).
    expect(computeBodyCombatExpCost(0)).toBe(0)
    expect(computeBodyCombatExpCost(20)).toBe(5)
    expect(computeBodyCombatExpCost(100)).toBe(15)

    // Total Body economy across all 5 chapters (~32k Vo Hoc).
    let totalInsight = 0
    let totalCombatExp = 0
    for (let s = 1; s <= MAX_TOI_COT_LEVEL; s += 1) {
      const c = computeBodyChapterStepCost('toi_cot', s)
      totalInsight += c
      totalCombatExp += computeBodyCombatExpCost(c)
    }
    for (let r = 1; r <= 4; r += 1) {
      const c = computeMeridianUpgradeCost(r)
      totalInsight += c * MERIDIAN_IDS.length
      totalCombatExp += computeBodyCombatExpCost(c) * MERIDIAN_IDS.length
    }
    for (let s = 1; s <= MAX_CUU_CHUYEN_STEPS; s += 1) {
      const c = computeBodyChapterStepCost('cuu_chuyen', s)
      totalInsight += c
      totalCombatExp += computeBodyCombatExpCost(c)
    }
    for (let r = 1; r <= 4; r += 1) {
      const c = computeOrganUpgradeCost(r)
      totalInsight += c * ORGAN_IDS.length
      totalCombatExp += computeBodyCombatExpCost(c) * ORGAN_IDS.length
    }
    for (let s = 1; s <= MAX_KIM_CANG_LEVEL; s += 1) {
      const c = computeBodyChapterStepCost('kim_cang', s)
      totalInsight += c
      totalCombatExp += computeBodyCombatExpCost(c)
    }
    expect(totalInsight).toBe(213_630)
    expect(totalCombatExp).toBeGreaterThanOrEqual(31_900)
    expect(totalCombatExp).toBeLessThanOrEqual(32_300)

    // Progressive scaling verification across Ranks 1..4 & Kim Cang 1..9.
    expect(BODY_RANK_REWARD_SCALES).toEqual([0, 1.0, 1.25, 1.6, 2.1])
    const nhamR1 = getMeridianRankDelta('nham', 1)
    const nhamR4 = getMeridianRankDelta('nham', 4)
    const nhamEntries = Object.entries(nhamR1.flatStats ?? {})
    expect(nhamEntries.length).toBeGreaterThan(0)
    for (const [statKey, v1] of nhamEntries) {
      const v4 = nhamR4.flatStats?.[statKey as keyof NonNullable<typeof nhamR4.flatStats>] ?? 0
      expect(v4).toBeGreaterThan(v1 ?? 0)
      expect(v4).toBe(Math.round((v1 ?? 0) * 2.1))
    }

    const ccS1 = getCuuChuyenStepDelta(1)
    const ccS28 = getCuuChuyenStepDelta(28)
    expect(ccS28.flatStats?.battleStaminaRegenBonus).toBeCloseTo(
      Number(((ccS1.flatStats?.battleStaminaRegenBonus ?? 0) * 2.1).toFixed(2)),
      4,
    )
    expect(sumCuuChuyenDeltas(36).flatStats?.battleStaminaRegenBonus).toBeCloseTo(8.1, 2)

    const orgCan1 = getOrganRankDelta('can', 1)
    const orgCan4 = getOrganRankDelta('can', 4)
    const orgEntries = Object.entries(orgCan1.flatStats ?? {})
    expect(orgEntries.length).toBeGreaterThan(0)
    for (const [statKey, v1] of orgEntries) {
      const v4 = orgCan4.flatStats?.[statKey as keyof NonNullable<typeof orgCan4.flatStats>] ?? 0
      expect(v4).toBeGreaterThan(v1 ?? 0)
      expect(v4).toBe(Math.round((v1 ?? 0) * 2.1))
    }

    const kc1 = getKimCangStepDelta(1)
    const kc5 = getKimCangStepDelta(5)
    expect(kc1.flatStats?.maxHp).toBe(120)
    expect(kc5.flatStats?.maxHp).toBe(168)
    expect(sumKimCangDeltas(9).flatStats?.maxHp).toBe(4 * 120 + 5 * 168)

    // 4 Organ Resonances including Tier 4 Ngu Khi Quy Nguyen.
    expect(ORGAN_RESONANCE_MILESTONES.map((m) => [m.id, m.requiredMinRank])).toEqual([
      ['so_chuyen', 1],
      ['trung_chuyen', 2],
      ['ngu_khi_trieu_nguyen', 3],
      ['ngu_khi_quy_nguyen', 4],
    ])
    const sRes = createInitialBodyChaptersV3State()
    sRes.cuuChuyenStep = 9
    for (let r = 1; r <= 4; r += 1) {
      for (const id of ORGAN_IDS) {
        expect(upgradeOrganRank({ state: sRes, organId: id }).ok).toBe(true)
      }
      expect(computeOrganResonanceTier(sRes)).toBe(r)
    }

    // Out-of-bounds clamping & legacy partial meridianSubNodes zeroing.
    const dirty = {
      ...createInitialBodyChaptersV3State(),
      toiCotLevel: 99,
      cuuChuyenStep: 99,
      kimCangLevel: 99,
      meridianRanks: { nham: 9, doi: -2, doc: 3 },
      meridianSubNodes: { nham: 3, doc: 4 },
      nguTangStep: 7,
      organRanks: undefined,
    }
    const normalized = normalizeBodyChaptersV3State(dirty as never)
    expect(normalized.toiCotLevel).toBe(24)
    expect(normalized.cuuChuyenStep).toBe(36)
    expect(normalized.kimCangLevel).toBe(9)
    expect(normalized.meridianRanks.nham).toBe(4)
    expect(normalized.meridianRanks.doi).toBe(0)
    expect(normalized.meridianSubNodes).toEqual({
      nham: 0,
      doi: 0,
      am_kieu: 0,
      am_duy: 0,
      duong_duy: 0,
      duong_kieu: 0,
      xung: 0,
      doc: 0,
    })
    const normOrgans = resolveOrganRanks(normalized)
    expect(ORGAN_IDS.reduce((s, id) => s + normOrgans[id], 0)).toBe(7)

    // Backwards-compatible validateState accepts legacy partial meridianSubNodes (0..5) and zeroes them.
    const bodyMod = createBodyMeridiansFeatureModule()
    const legacySave = {
      ...createInitialBodyChaptersV3State(),
      toiCotLevel: 40,
      meridianRanks: { ...createInitialBodyChaptersV3State().meridianRanks, nham: 6, doc: 3 },
      meridianSubNodes: { ...createInitialBodyChaptersV3State().meridianSubNodes, nham: 5, doc: 4 },
    }
    const validatedLegacy = bodyMod.validateState(legacySave, 0)
    expect(validatedLegacy.toiCotLevel).toBe(24)
    expect(validatedLegacy.meridianRanks.nham).toBe(4)
    expect(validatedLegacy.meridianRanks.doc).toBe(3)
    expect(validatedLegacy.meridianSubNodes?.nham).toBe(0)
    expect(validatedLegacy.meridianSubNodes?.doc).toBe(0)
  })

  it('plugs into GameKernel with identical normal vs full_rank meridian cost, combat guard, and live stamina regen', () => {
    const setupKernel = () => {
      const k = new GameKernel({ nowMs: () => 5_000 })
      k.registerModule(createUnitStatsFeatureModule())
      k.registerModule(createBodyMeridiansFeatureModule())
      k.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 500_000 } })
      k.dispatchCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_combat_exp', payload: { amount: 500_000 } })
      for (let i = 0; i < 6; i += 1) {
        expect(
          k.dispatchCommand({
            moduleId: BODY_MERIDIANS_MODULE_ID,
            action: 'advance_chapter',
            payload: { chapter: 'toi_cot' },
          }).ok,
        ).toBe(true)
      }
      return k
    }

    const kNormal = setupKernel()
    const kFullMode = setupKernel()

    // Upgrade doc without mode and with mode:'full_rank' -> identical cost and state.
    expect(
      kNormal.dispatchCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'upgrade_meridian',
        payload: { meridianId: 'doc' },
      }).ok,
    ).toBe(true)
    expect(
      kFullMode.dispatchCommand({
        moduleId: BODY_MERIDIANS_MODULE_ID,
        action: 'upgrade_meridian',
        payload: { meridianId: 'doc', mode: 'full_rank' },
      }).ok,
    ).toBe(true)

    const uiNormal = kNormal.exportAllUiContracts()[UNIT_STATS_MODULE_ID] as Record<string, unknown>
    const uiFull = kFullMode.exportAllUiContracts()[UNIT_STATS_MODULE_ID] as Record<string, unknown>
    expect(uiNormal.insightCurrent).toBe(uiFull.insightCurrent)
    expect(uiNormal.combatExp).toBe(uiFull.combatExp)

    // Complete all 8 meridians >= 1, advance Cuu Chuyen 9 steps, verify battleStaminaRegenPerSec increases!
    for (const id of MERIDIAN_IDS) {
      if (id === 'doc') continue
      expect(
        kNormal.dispatchCommand({
          moduleId: BODY_MERIDIANS_MODULE_ID,
          action: 'upgrade_meridian',
          payload: { meridianId: id },
        }).ok,
      ).toBe(true)
    }
    const preStamina = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: kNormal.collectStatContributions(),
    }).battleStaminaRegenPerSec

    for (let s = 1; s <= 9; s += 1) {
      expect(
        kNormal.dispatchCommand({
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
      contributions: kNormal.collectStatContributions(),
    }).battleStaminaRegenPerSec
    expect(postStamina).toBeGreaterThan(preStamina)

    // ChapterLocks & canAdvanceAnyBodyChapter verify both currencies.
    const bodyUi = kNormal.exportAllUiContracts()[BODY_MERIDIANS_MODULE_ID] as {
      chapterLocks: BodyChaptersLockSummary
      meridianRanks: Record<string, number>
    }
    expect(bodyUi.chapterLocks.ngu_tang.unlocked).toBe(true)
    expect(bodyUi.meridianRanks.doc).toBe(1)

    const step1Insight = computeBodyChapterStepCost('toi_cot', 1)
    const step1Exp = computeBodyCombatExpCost(step1Insight)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight, step1Exp - 1)).toBe(false)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight - 1, step1Exp)).toBe(false)
    expect(canAdvanceAnyBodyChapter(createInitialBodyChaptersV3State(), step1Insight, step1Exp)).toBe(true)

    expect(
      buildBodyLayer1Contribution(createInitialBodyChaptersV3State()),
    ).toMatchObject({ sourceId: 'body_chapters_v3' })
  })
})
