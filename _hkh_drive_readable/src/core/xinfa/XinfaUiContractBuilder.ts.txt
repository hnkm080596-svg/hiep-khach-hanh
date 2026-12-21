// Pure UI contract builder extracted from XinfaModule (v3.2).
// Exposes permanent totalChuThienPerSec, active chuThienInsightPerSec (0 without Main),
// 5-tier DAG nodeLevels, Main 100% / Sub 33.3% deck, and read-only autoActivePassiveIds (Heart Method Talents).

import { GUANTONG_CATALOG_V3 } from '../../data/xinfa/xinfaCatalogV3'
import type { StatContribution } from '../kernel/GameModule'
import {
  buildCombinedSharedPassivesMap,
  buildSkillNodeLevelMap,
  type V3SectSkillPassivePort,
} from './V3SkillAndPassiveRegistry'
import {
  AGILE_THAN_PHAP_SKILL_IDS,
  AUTO_SKILL_CAST_THRESHOLDS,
  getSkillCastThresholds,
  isBasicCastSkill,
  MARTIAL_SKILL_MASTERY_TIERS,
  resolveSkillNextCastThreshold,
  THAN_PHAP_SKILL_CAST_THRESHOLDS,
  XINFA_MASTERY_TIERS,
  type XinfaPersistedState,
} from './XinfaContracts'
import { resolveXinfaDeckEffects } from './XinfaDeck'
import {
  computeLearningSpeedMultiplier,
  EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD,
  getMaxParallelLearningSlots,
} from './XinfaLearningJobs'

function sumActiveDeckTotals(contributions: readonly StatContribution[]): {
  readonly flatStats: Readonly<Record<string, number>>
  readonly pctStats: Readonly<Record<string, number>>
} {
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  for (const c of contributions) {
    for (const [k, v] of Object.entries(c.flatStats ?? {})) {
      if (typeof v === 'number' && Number.isFinite(v)) flatStats[k] = Number(((flatStats[k] ?? 0) + v).toFixed(4))
    }
    for (const [k, v] of Object.entries(c.pctStats ?? {})) {
      if (typeof v === 'number' && Number.isFinite(v)) pctStats[k] = Number(((pctStats[k] ?? 0) + v).toFixed(4))
    }
  }
  return { flatStats, pctStats }
}

export function buildXinfaUiContractSnapshot(input: {
  readonly state: XinfaPersistedState
  readonly selfCultivatedNeiLi: number
  readonly effectiveWuXing: number
  readonly activeSectId: string | null
  readonly sectRegistry?: V3SectSkillPassivePort
}): Readonly<Record<string, unknown>> {
  const resolved = resolveXinfaDeckEffects({
    state: input.state,
    selfCultivatedNeiLi: input.selfCultivatedNeiLi,
    activeSectId: input.activeSectId,
    sharedPassivesMap: buildCombinedSharedPassivesMap(input.sectRegistry),
  })
  const activeGuantongRuleIds = resolved.mainScrollId
    ? GUANTONG_CATALOG_V3.filter((r) => r.mainScrollId === resolved.mainScrollId).map((r) => r.ruleId)
    : []
  const mergedSkillCasts: Record<string, number> = {
    ...(input.state.basicSkillCastCountsById ?? {}),
    ...(input.state.skillCastCountsById ?? {}),
  }
  for (const [sid, count] of Object.entries(input.state.basicSkillCastCountsById ?? {})) {
    mergedSkillCasts[sid] = Math.max(mergedSkillCasts[sid] ?? 0, count)
  }
  const basicCastOnly: Record<string, number> = {}
  const skillCastThresholdsById: Record<string, readonly number[]> = {}
  const skillCastNextThresholdById: Record<string, number | null> = {}
  const trackIds = new Set<string>([
    ...input.state.learnedSkillIds,
    ...Object.keys(mergedSkillCasts),
  ])
  for (const sid of trackIds) {
    const count = mergedSkillCasts[sid] ?? 0
    if (isBasicCastSkill(sid)) basicCastOnly[sid] = count
    skillCastThresholdsById[sid] = getSkillCastThresholds(sid)
    skillCastNextThresholdById[sid] = resolveSkillNextCastThreshold(sid, count)
  }
  return {
    ownedScrollIds: [...input.state.ownedScrollIds],
    scrollGraphsById: structuredClone(input.state.scrollGraphsById),
    skillNodeLevelsBySkillId: buildSkillNodeLevelMap(input.state),
    activeLearningJobs: structuredClone(input.state.activeLearningJobs),
    maxParallelLearningSlots: getMaxParallelLearningSlots(input.effectiveWuXing),
    parallelSlotUnlockWuXingThreshold: EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD,
    effectiveWuXingForLearning: input.effectiveWuXing,
    learningSpeedMultiplier: computeLearningSpeedMultiplier(input.effectiveWuXing),
    wuXingDiscountRate: Math.min(0.2, 0.001 * input.effectiveWuXing),
    activeGuantongRuleIds,
    activeDeckStatTotals: sumActiveDeckTotals(resolved.contributions),
    mainScrollId: resolved.mainScrollId,
    subScrollIds: [...resolved.subScrollIds],
    maxSubScrollSlots: resolved.maxSubScrollSlots,
    subScrollWeight: resolved.subScrollWeight,
    missingMainScrollWarning: resolved.missingMainScrollWarning,
    effectiveStaminaSpec: resolved.effectiveStaminaSpec,
    activeAoyiIds: resolved.activeAoyiCombos.map((a) => a.aoyiId),
    exchangePianxiangEnabled: resolved.exchangePianxiangEnabled,
    totalChuThienPerSec: resolved.totalChuThienPerSec,
    chuThienInsightPerSec: resolved.chuThienInsightPerSec,
    learnedSkillIds: [...input.state.learnedSkillIds],
    skillCastCountsById: mergedSkillCasts,
    skillCastThresholdsById,
    skillCastNextThresholdById,
    basicSkillCastCountsById: basicCastOnly,
    basicSkillLevelsById: { ...(input.state.basicSkillLevelsById ?? {}) },
    autoSkillCastThresholds: AUTO_SKILL_CAST_THRESHOLDS,
    thanPhapSkillCastThresholds: THAN_PHAP_SKILL_CAST_THRESHOLDS,
    agileThanPhapSkillIds: AGILE_THAN_PHAP_SKILL_IDS,
    xinfaMasteryTiers: XINFA_MASTERY_TIERS,
    martialSkillMasteryTiers: MARTIAL_SKILL_MASTERY_TIERS,
    equippedSkillLoadout: { ...input.state.equippedSkillLoadout },
    autoActivePassiveIds: [...resolved.autoActivePassiveIds],
    unlockedPassiveIds: [...input.state.unlockedPassiveIds],
  }
}
