// Authoritative M2 Progression & Equipment mutation actions for SessionCoordinator.
// Pure TS keeping SessionCoordinator focused on lifecycle orchestration and < 400 LOC.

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
  getSharedPassiveById,
} from '../../data/heart-methods/heartMethodsCatalog'
import {
  ALL_TALENTS_BY_ID,
  GREAT_WISDOM_TALENT_ID,
  ORDINARY_APTITUDE_TALENT_ID,
  STANDARD_TALENT_POOL_34,
} from '../../data/talents/talentPoolCatalog'
import {
  advanceBodyRefinementTier,
  advanceFiveOrganGrade,
  advanceHiddenBodyTrialStep,
  advanceNineTurnsStep,
  unlockMeridianNode,
  type BodyStepOutcome,
} from '../body/BodyProgressionSystem'
import { resolveNguCanTrainingAttempt, type NguCanTrainingAttemptResult } from '../body/NguCanTrainingSystem'
import { setQuanTheEnabled } from '../body/QuanTheDiversion'
import type { EquipmentSlotId } from '../contracts/equipment'
import type { NguCanTrainingGameId, ProgressionSlice } from '../contracts/progression'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { evaluateCultivationProgress } from '../cultivation/CultivationSystem'
import {
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
  enhanceEquipmentSlot,
  equipItemFromBag,
  refineEquipmentItem,
  socketGemOnEquippedSlot,
  unequipSlotToBag,
  unsocketGemFromEquippedSlot,
  washEquipmentSubAffixes,
} from '../equipment/EquipmentSystem'
import { isPlayerBareHanded } from '../equipment/UnarmedMastery'
import type { RealmId } from '../foundation/realm'
import {
  createDefaultProgressionSlice,
  equipCombatHeartMethodBox,
  equipCultivationHeartMethod,
  switchProfessionHeartMethod,
  upgradeCombatHeartMethodLevel,
  type HeartMethodSwitchResult,
} from '../heart-method/HeartMethodSystem'
import {
  equipSharedPassive,
  respecHeartMethodNodes,
  unequipSharedPassive,
  upgradeHeartMethodNode,
  type NodeRespecResult,
  type NodeUpgradeResult,
  type PassiveEquipResult,
} from '../nodes/NodeSystem'
import { resolveJianghuProfile } from '../contracts/jianghu'
import { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isSectBranchNodeAllowed } from '../sect/MartialSectSystem'
import {
  computeEffectiveInsight,
  computeKarmaAlignmentStatus,
  computeNodeInsightDiscount,
} from '../stats/JianghuProfile'
import { pickPendingBreakthroughTalent, rollStarterTalent, type TalentRollCatalog } from '../talent/TalentSystem'

const DEFAULT_TALENT_ROLL_CATALOG: TalentRollCatalog = {
  pool34: STANDARD_TALENT_POOL_34,
  ordinaryAptitudeId: ORDINARY_APTITUDE_TALENT_ID,
  greatWisdomId: GREAT_WISDOM_TALENT_ID,
  byId: ALL_TALENTS_BY_ID,
}

export function ensureM2SlicesPresent(slices: SaveV1SlicesBundle): {
  readonly progression: ProgressionSlice
  readonly equipment: NonNullable<SaveV1SlicesBundle['equipment']>
} {
  if (!slices.progression) slices.progression = createDefaultProgressionSlice()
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

export function rollStarterTalentIfNeeded(slices: SaveV1SlicesBundle, rng: () => number): string | null {
  const { progression } = ensureM2SlicesPresent(slices)
  if (progression.ordinaryAptitudeStarterSeedRolled || progression.selectedTalentIds.length > 0) {
    return progression.selectedTalentIds[0] ?? null
  }
  return rollStarterTalent({
    progressionSlice: progression,
    catalog: DEFAULT_TALENT_ROLL_CATALOG,
    roll01: rng,
  }).rolledTalentId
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
  const hasRefundTalent = progression.selectedTalentIds.includes('don_ngo_nhat_niem')
  const jianghu = resolveJianghuProfile(slices.player.jianghu)
  const insightDiscountFraction = computeNodeInsightDiscount(computeEffectiveInsight(slices.player.baseStats.intelligence, jianghu.insight))
  return upgradeHeartMethodNode({
    playerSlice: slices.player, progressionSlice: progression, scope, techniqueId, nodes, nodeId,
    insightDiscountFraction, refundTriggerRoll: rng(),
    refundChance: hasRefundTalent ? 0.2 : 0, refundFraction: hasRefundTalent ? 0.25 : 0,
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

export function execEquipSharedPassive(
  slices: SaveV1SlicesBundle,
  passiveId: string,
  sectRegistry?: MartialSectRegistry,
): PassiveEquipResult {
  const { progression } = ensureM2SlicesPresent(slices)
  if (slices.sect?.lockedSectPassiveIds.includes(passiveId)) {
    return { ok: false, reason: 'passive_not_unlocked' }
  }
  const sectPassive = sectRegistry?.findPassive(passiveId)
  const requiredOwner = sectPassive?.requiredSectId
  const activeOwner = slices.player.sectId
  if (sectPassive?.sectExclusive && requiredOwner && activeOwner !== requiredOwner) {
    return { ok: false, reason: 'passive_not_unlocked' }
  }
  const resolvePassive = (id: string) => getSharedPassiveById(id) ?? sectRegistry?.findPassive(id)
  return equipSharedPassive(
    slices.player,
    progression,
    passiveId,
    resolvePassive,
    isPlayerBareHanded(slices.equipment, false),
  )
}

export function execUnequipSharedPassive(slices: SaveV1SlicesBundle, passiveId: string): PassiveEquipResult {
  const { progression } = ensureM2SlicesPresent(slices)
  return unequipSharedPassive(progression, passiveId)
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

export function execToggleQuanThe(slices: SaveV1SlicesBundle, enabled: boolean): boolean {
  const { progression } = ensureM2SlicesPresent(slices)
  return setQuanTheEnabled(progression, enabled)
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
  talentId: string,
  replaceIndex?: number,
): boolean {
  const { progression } = ensureM2SlicesPresent(slices)
  return pickPendingBreakthroughTalent(progression, talentId, replaceIndex)
}

export function execBuyMerchantItem(
  slices: SaveV1SlicesBundle,
  entryId: string,
  instanceId: string,
  sectRegistry?: MartialSectRegistry,
  zoneTaxExempt = false,
) {
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const karmaDiscount = computeKarmaAlignmentStatus(
    resolveJianghuProfile(slices.player.jianghu).karma,
    slices.sect?.satKhi ?? 0,
  ).merchantDiscountFraction
  let discountRatio = (progression.selectedTalentIds.includes('tu_hai_vi_gia') ? 0.1 : 0) + karmaDiscount
  let surchargeRatio = 0
  const hook = sectRegistry?.get(slices.player.sectId)?.ports.merchantPriceHook
  if (hook?.adjustMerchantPrice) {
    const sectState = slices.player.sectId ? (slices.sect?.sectStateById[slices.player.sectId] ?? {}) : {}
    const adjusted = hook.adjustMerchantPrice(entryId, 100, sectState)
    if (Number.isFinite(adjusted) && adjusted < 100) discountRatio = Math.min(0.4, discountRatio + (100 - adjusted) / 100)
    else if (Number.isFinite(adjusted) && adjusted > 100 && !zoneTaxExempt) surchargeRatio = Math.min(0.5, (adjusted - 100) / 100)
  }
  return buyFromStarterMerchant({
    slice: equipment,
    entryId,
    playerRealmId: slices.player.realmId,
    discountRatio,
    surchargeRatio,
    instanceId,
  })
}

export { dissolveBagEquipment, enhanceEquipmentSlot, equipItemFromBag, refineEquipmentItem, socketGemOnEquippedSlot, unequipSlotToBag, unsocketGemFromEquippedSlot, washEquipmentSubAffixes }
export type { EquipmentSlotId }
