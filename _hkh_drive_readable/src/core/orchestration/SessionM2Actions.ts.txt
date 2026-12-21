// Authoritative M2 Progression & Equipment mutation actions for SessionCoordinator.
// Pure TS keeping SessionCoordinator focused on lifecycle orchestration and < 400 LOC.

import { resolveFinalUnitCost } from '../equipment/MerchantPricing'
import {
  BODY_REFINEMENT_TIERS,
  EIGHT_MERIDIANS,
  FIVE_ORGANS_INSIGHT_PER_GRADE,
  FIVE_ORGANS_LIST,
  FIVE_ORGANS_MAX_GRADE,
  HIDDEN_BODY_TRIAL_TARGETS,
  NGU_CAN_TRAINING_SPECS,
  NINE_TURNS_INSIGHT_PER_STEP,
  NINE_TURNS_MAX_STEPS,
  TINH_HOA_BAO_THE_MATERIAL_ID,
} from '../../data/body/bodyProgressionCatalog'
import {
  getCombatHeartMethodById,
  getCultivationHeartMethodById,
  getProfessionHeartMethodById,
} from '../../data/heart-methods/heartMethodsCatalog'
import {
  advanceBodyRefinementTier,
  advanceFiveOrganGrade,
  advanceHiddenBodyTrialStep,
  advanceNineTurnsStep,
  unlockMeridianNode,
  type BodyStepOutcome,
} from '../body/BodyProgressionSystem'
import { BODY_MERIDIANS_MODULE_ID } from '../body/BodyMeridiansModule'
import type { BodyChaptersV3State } from '../body/BodyMeridiansV3'
import { resolveNguCanTrainingAttempt, type NguCanTrainingAttemptResult } from '../body/NguCanTrainingSystem'
import type { EquipmentSlotId } from '../contracts/equipment'
import type { NguCanTrainingGameId, ProgressionSlice } from '../contracts/progression'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { evaluateCultivationProgress } from '../cultivation/CultivationSystem'
import {
  buyFromStarterMerchant, commitForgePreview, createDefaultEquipmentSlice,
  discardForgePreview, toggleEquipmentItemLock,
} from '../equipment/EquipmentSystem'
import type { RealmId } from '../foundation/realm'
import type { GameKernel } from '../kernel/GameKernel'
import {
  createDefaultProgressionSlice,
  equipCombatHeartMethodBox,
  equipCultivationHeartMethod,
  switchProfessionHeartMethod,
  upgradeCombatHeartMethodLevel,
  type HeartMethodSwitchResult,
} from '../heart-method/HeartMethodSystem'
import {
  respecHeartMethodNodes,
  upgradeHeartMethodNode,
  type NodeRespecResult,
  type NodeUpgradeResult,
} from '../nodes/NodeSystem'
import { resolveJianghuProfile } from '../contracts/jianghu'
import { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isSectBranchNodeAllowed } from '../sect/MartialSectSystem'
import {
  computeEffectiveInsight,
  computeNodeInsightDiscount,
} from '../stats/JianghuProfile'
import { computeSelfCultivatedBaseStats, type SelfCultivatedBaseStats } from '../stats/SelfCultivatedStats'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'

export function resolveSessionSelfCultivatedStats(
  slices: SaveV1SlicesBundle,
  kernel?: GameKernel,
): SelfCultivatedBaseStats {
  const unitStats =
    (kernel?.hasModule(UNIT_STATS_MODULE_ID)
      ? kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
      : undefined) ?? slices.unitStatsV3
  const bodyState =
    (kernel?.hasModule(BODY_MERIDIANS_MODULE_ID)
      ? kernel.getDetachedSlice<BodyChaptersV3State>(BODY_MERIDIANS_MODULE_ID)
      : undefined) ?? slices.bodyChaptersV3
  const xinfaState =
    (kernel?.hasModule(XINFA_MODULE_ID)
      ? kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
      : undefined) ?? slices.xinfaV3
  return computeSelfCultivatedBaseStats(unitStats, bodyState, xinfaState)
}

export function ensureM2SlicesPresent(slices: SaveV1SlicesBundle): {
  readonly progression: ProgressionSlice
  readonly equipment: NonNullable<SaveV1SlicesBundle['equipment']>
} {
  if (!slices.progression) slices.progression = createDefaultProgressionSlice()
  // Breakthrough talents purged in v3.2: clear any legacy talent fields on hydration/restore.
  if (slices.progression.selectedTalentIds.length > 0) slices.progression.selectedTalentIds = []
  if (slices.progression.pendingBreakthroughTalentChoices.length > 0) {
    slices.progression.pendingBreakthroughTalentChoices = []
  }
  if (!slices.equipment) slices.equipment = createDefaultEquipmentSlice()
  return { progression: slices.progression, equipment: slices.equipment }
}

export function execAdvanceHiddenBodyTrial(
  slices: SaveV1SlicesBundle,
  realmId: RealmId,
): BodyStepOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  const targetSteps = HIDDEN_BODY_TRIAL_TARGETS[realmId]
  return advanceHiddenBodyTrialStep({
    progressionSlice: progression,
    realmId,
    targetSteps,
  })
}

export function rollStarterTalentIfNeeded(slices: SaveV1SlicesBundle, _rng: () => number): string | null {
  const { progression } = ensureM2SlicesPresent(slices)
  progression.selectedTalentIds = []
  progression.pendingBreakthroughTalentChoices = []
  return null
}

export function execEquipCultivationMethod(
  slices: SaveV1SlicesBundle,
  methodId: string,
  sectRegistry?: MartialSectRegistry,
): HeartMethodSwitchResult {
  const { progression } = ensureM2SlicesPresent(slices)
  if (slices.sect?.lockedSectHeartMethodIds.includes(methodId)) {
    return { ok: false, reason: 'sect_exclusive_locked' }
  }
  const method = getCultivationHeartMethodById(methodId) ?? sectRegistry?.findCultivationMethod(methodId)
  if (!method) return { ok: false, reason: 'not_owned' }
  return equipCultivationHeartMethod({ playerSlice: slices.player, progressionSlice: progression, method })
}

export function execEquipCombatBox(
  slices: SaveV1SlicesBundle,
  kitId: string,
  sectRegistry?: MartialSectRegistry,
): HeartMethodSwitchResult {
  const { progression } = ensureM2SlicesPresent(slices)
  if (slices.sect?.lockedSectHeartMethodIds.includes(kitId)) {
    return { ok: false, reason: 'sect_exclusive_locked' }
  }
  const combatBox = getCombatHeartMethodById(kitId) ?? sectRegistry?.findCombatBox(kitId)
  if (!combatBox) return { ok: false, reason: 'not_owned' }
  return equipCombatHeartMethodBox({
    playerSlice: slices.player,
    combatSlice: slices.combat,
    progressionSlice: progression,
    combatBox,
  })
}

export function execUpgradeCombatBoxLevel(
  slices: SaveV1SlicesBundle,
  kitId: string,
  sectRegistry?: MartialSectRegistry,
): HeartMethodSwitchResult {
  const { progression } = ensureM2SlicesPresent(slices)
  if (slices.sect?.lockedSectHeartMethodIds.includes(kitId)) {
    return { ok: false, reason: 'sect_exclusive_locked' }
  }
  const combatBox = getCombatHeartMethodById(kitId) ?? sectRegistry?.findCombatBox(kitId)
  if (!combatBox) return { ok: false, reason: 'not_owned' }
  return upgradeCombatHeartMethodLevel({
    playerSlice: slices.player,
    combatSlice: slices.combat,
    progressionSlice: progression,
    combatBox,
  })
}

export function execSwitchProfessionMethod(
  slices: SaveV1SlicesBundle,
  methodId: string,
  wallNowMs: number,
): HeartMethodSwitchResult {
  const { progression } = ensureM2SlicesPresent(slices)
  const method = getProfessionHeartMethodById(methodId)
  if (!method) return { ok: false, reason: 'not_owned' }
  return switchProfessionHeartMethod({
    progressionSlice: progression,
    professionMethod: method,
    wallNowMs,
  })
}

export function execUpgradeHeartMethodNode(
  slices: SaveV1SlicesBundle,
  scope: 'combat' | 'profession',
  techniqueId: string,
  nodeId: string,
  rng: () => number,
  sectRegistry?: MartialSectRegistry,
): NodeUpgradeResult {
  const { progression } = ensureM2SlicesPresent(slices)
  if (scope === 'combat' && slices.sect?.lockedSectHeartMethodIds.includes(techniqueId)) {
    return { ok: false, reason: 'node_not_found', newLevel: 0, insightSpent: 0, insightRefundedByTalent: 0 }
  }
  const combatNodes =
    (getCombatHeartMethodById(techniqueId) ?? sectRegistry?.findCombatBox(techniqueId))?.nodes ?? []
  const nodes = scope === 'combat' ? combatNodes : (getProfessionHeartMethodById(techniqueId)?.nodes ?? [])
  if (
    scope === 'combat' &&
    slices.sect &&
    sectRegistry &&
    nodes.some((n) => n.nodeId === nodeId) &&
    !isSectBranchNodeAllowed(slices.sect, sectRegistry, nodeId)
  ) {
    return { ok: false, reason: 'prerequisite_not_met', newLevel: 0, insightSpent: 0, insightRefundedByTalent: 0 }
  }
  const jianghu = resolveJianghuProfile(slices.player.jianghu)
  const insightDiscountFraction = computeNodeInsightDiscount(computeEffectiveInsight(slices.player.baseStats.intelligence, jianghu.insight))
  return upgradeHeartMethodNode({
    playerSlice: slices.player, progressionSlice: progression, scope, techniqueId, nodes, nodeId,
    insightDiscountFraction, refundTriggerRoll: rng(),
    refundChance: 0, refundFraction: 0,
  })
}

export function execRespecHeartMethodNodes(
  slices: SaveV1SlicesBundle,
  scope: 'combat' | 'profession',
  techniqueId: string,
  sectRegistry?: MartialSectRegistry,
): NodeRespecResult {
  const { progression } = ensureM2SlicesPresent(slices)
  const nodes = scope === 'combat'
    ? ((getCombatHeartMethodById(techniqueId) ?? sectRegistry?.findCombatBox(techniqueId))?.nodes ?? [])
    : (getProfessionHeartMethodById(techniqueId)?.nodes ?? [])
  const jianghu = resolveJianghuProfile(slices.player.jianghu)
  const insightDiscountFraction = computeNodeInsightDiscount(computeEffectiveInsight(slices.player.baseStats.intelligence, jianghu.insight))
  return respecHeartMethodNodes({ playerSlice: slices.player, progressionSlice: progression, scope, techniqueId, nodes, insightDiscountFraction })
}

export function execAdvanceBodyRefinement(slices: SaveV1SlicesBundle): BodyStepOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  const nextTier = progression.bodyChapters.refinementTier + 1
  const def = BODY_REFINEMENT_TIERS.find((t) => t.tier === nextTier)
  if (!def) return { ok: false, reason: 'max_reached' }
  return advanceBodyRefinementTier({
    playerSlice: slices.player,
    progressionSlice: progression,
    nextTierInsightCost: def.insightCost,
    maxTier: 6,
  })
}

export function execUnlockBodyMeridian(slices: SaveV1SlicesBundle, meridianId: string): BodyStepOutcome {
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const mer = EIGHT_MERIDIANS.find((m) => m.meridianId === meridianId)
  if (!mer) return { ok: false, reason: 'realm_not_reached' }
  const snap = evaluateCultivationProgress(slices.player.realmId, slices.player.totalInsightGained)
  return unlockMeridianNode({
    playerSlice: slices.player,
    progressionSlice: progression,
    equipmentSlice: equipment,
    meridianId,
    requiredSubTier: mer.requiredSubTier,
    materialId: TINH_HOA_BAO_THE_MATERIAL_ID,
    materialCost: mer.materialCost,
    insightCost: mer.insightCost,
    currentSubTier: snap.subTier,
  })
}

export function execAdvanceNineTurns(slices: SaveV1SlicesBundle): BodyStepOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  return advanceNineTurnsStep({
    playerSlice: slices.player,
    progressionSlice: progression,
    insightCost: NINE_TURNS_INSIGHT_PER_STEP,
    maxSteps: NINE_TURNS_MAX_STEPS,
  })
}

export function execUpgradeFiveOrgan(slices: SaveV1SlicesBundle, organId: string): BodyStepOutcome {
  const { progression } = ensureM2SlicesPresent(slices)
  if (!FIVE_ORGANS_LIST.some((o) => o.organId === organId)) return { ok: false, reason: 'realm_not_reached' }
  return advanceFiveOrganGrade({
    playerSlice: slices.player,
    progressionSlice: progression,
    organId,
    insightCost: FIVE_ORGANS_INSIGHT_PER_GRADE,
    maxGrade: FIVE_ORGANS_MAX_GRADE,
  })
}

export function execNguCanTraining(
  slices: SaveV1SlicesBundle,
  gameId: NguCanTrainingGameId,
  awarded: boolean,
  wallNowMs: number,
): NguCanTrainingAttemptResult {
  const { progression } = ensureM2SlicesPresent(slices)
  const spec = NGU_CAN_TRAINING_SPECS.find((s) => s.gameId === gameId)
  if (!spec) {
    return {
      status: 'failed',
      staminaDeducted: 0,
      statGained: 0,
      successesToday: progression.nguCanTrainingDaily.successesToday,
      dailyRemaining: 0,
    }
  }
  return resolveNguCanTrainingAttempt({
    playerSlice: slices.player,
    progressionSlice: progression,
    gameId,
    statKey: spec.statKey,
    staminaCost: spec.staminaCostOnAwarded,
    baseGainAtPostnatal: spec.baseGainAtPostnatal,
    outcomeStatus: awarded ? 'awarded' : 'failed',
    wallNowMs,
  })
}

export function execPickBreakthroughTalent(
  slices: SaveV1SlicesBundle,
  _talentId: string,
  _replaceIndex?: number,
): boolean {
  const { progression } = ensureM2SlicesPresent(slices)
  progression.selectedTalentIds = []
  progression.pendingBreakthroughTalentChoices = []
  return false
}

export function execBuyMerchantItem(
  slices: SaveV1SlicesBundle,
  entryId: string,
  instanceId: string,
  sectRegistry?: MartialSectRegistry,
  zoneTaxExempt = false,
  rng?: () => number,
) {
  const { equipment } = ensureM2SlicesPresent(slices)
  const priced = resolveFinalUnitCost({
    slices,
    entryId,
    baseSilver: 100,
    sectRegistry,
    zoneTaxExempt,
  })
  return buyFromStarterMerchant({
    slice: equipment,
    entryId,
    discountRatio: priced.discountRatio,
    surchargeRatio: priced.surchargeRatio,
    instanceId,
    ...(rng ? { rng } : {}),
  })
}

export {
  commitForgePreview, discardForgePreview, toggleEquipmentItemLock,
}
export type { EquipmentSlotId }
