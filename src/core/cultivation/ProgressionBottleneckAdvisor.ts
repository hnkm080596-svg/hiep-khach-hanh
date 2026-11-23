// Wuxia Progression Bottleneck Advisor (QI-D6 strict: zero aggregate Combat Power score).
// Evaluates modern Save v1 domains and returns <= 2 concrete drawer recommendations.

import type { EquipmentSlotId } from '../contracts/equipment'
import type { RealmId } from '../foundation/realm'

export const MAX_BOTTLENECK_RECOMMENDATIONS = 2
const CLAIM_POOL_HIGH_RATIO_THRESHOLD = 0.85

export type BottleneckTargetDrawer =
  | 'progression'
  | 'dungeon_bestiary'
  | 'equipment'
  | 'heart_methods'
  | 'sect'

export type BottleneckReasonCode =
  | 'pending_talent_choice'
  | 'breakthrough_ready'
  | 'claim_pool_near_cap'
  | 'empty_equipment_slots'
  | 'unspent_insight'
  | 'body_refinement_ready'
  | 'unspent_combat_exp'
  | 'sect_unjoined'

export interface BottleneckRecommendation {
  readonly id: string
  readonly reason: BottleneckReasonCode
  readonly priority: number
  readonly targetDrawer: BottleneckTargetDrawer
  readonly titleKey: string
  readonly descriptionKey: string
  readonly metricCurrent: number
  readonly metricTarget: number
  readonly missingSlotIds?: readonly EquipmentSlotId[]
}

export interface ProgressionBottleneckInput {
  readonly realmId: RealmId
  readonly sectId: string | null
  readonly insightCurrent: number
  readonly totalInsightGained: number
  readonly combatExp: number
  readonly professionExp: number
  readonly staminaCurrent: number
  readonly staminaMax: number
  readonly breakthroughEligible: boolean
  readonly pendingBreakthroughTalentCount: number
  readonly emptyEquipmentSlotIds: readonly EquipmentSlotId[]
  readonly cheapestAffordableNodeCost?: number | null
  readonly canUpgradeCombatBox?: boolean
  readonly canAdvanceBodyRefinement?: boolean
}

function collectCandidateRecommendations(
  input: ProgressionBottleneckInput,
): BottleneckRecommendation[] {
  const candidates: BottleneckRecommendation[] = []

  if (input.pendingBreakthroughTalentCount > 0) {
    candidates.push({
      id: 'bn_pending_talent_choice',
      reason: 'pending_talent_choice',
      priority: 95,
      targetDrawer: 'progression',
      titleKey: 'advisor.bottleneck.pendingTalent.title',
      descriptionKey: 'advisor.bottleneck.pendingTalent.desc',
      metricCurrent: input.pendingBreakthroughTalentCount,
      metricTarget: 1,
    })
  }

  if (input.breakthroughEligible) {
    candidates.push({
      id: 'bn_breakthrough_ready',
      reason: 'breakthrough_ready',
      priority: 90,
      targetDrawer: 'progression',
      titleKey: 'advisor.bottleneck.breakthroughReady.title',
      descriptionKey: 'advisor.bottleneck.breakthroughReady.desc',
      metricCurrent: Math.round(input.totalInsightGained),
      metricTarget: Math.round(input.totalInsightGained),
    })
  }

  const staminaCap = Math.max(1, input.staminaMax)
  const staminaRatio = Math.max(0, input.staminaCurrent) / staminaCap
  if (input.staminaMax > 0 && staminaRatio >= CLAIM_POOL_HIGH_RATIO_THRESHOLD) {
    candidates.push({
      id: 'bn_claim_pool_near_cap',
      reason: 'claim_pool_near_cap',
      priority: 85,
      targetDrawer: 'dungeon_bestiary',
      titleKey: 'advisor.bottleneck.claimPoolNearCap.title',
      descriptionKey: 'advisor.bottleneck.claimPoolNearCap.desc',
      metricCurrent: Math.round(staminaRatio * 100),
      metricTarget: Math.round(CLAIM_POOL_HIGH_RATIO_THRESHOLD * 100),
    })
  }

  if (input.emptyEquipmentSlotIds.length > 0) {
    candidates.push({
      id: 'bn_empty_equipment_slots',
      reason: 'empty_equipment_slots',
      priority: 78,
      targetDrawer: 'equipment',
      titleKey: 'advisor.bottleneck.emptyEquipmentSlots.title',
      descriptionKey: 'advisor.bottleneck.emptyEquipmentSlots.desc',
      metricCurrent: 7 - input.emptyEquipmentSlotIds.length,
      metricTarget: 7,
      missingSlotIds: [...input.emptyEquipmentSlotIds],
    })
  }

  const nodeThreshold = input.cheapestAffordableNodeCost ?? 50
  const hasAffordableNode =
    input.cheapestAffordableNodeCost !== null &&
    Number.isFinite(nodeThreshold) &&
    input.insightCurrent >= nodeThreshold
  if (hasAffordableNode) {
    candidates.push({
      id: 'bn_unspent_insight',
      reason: 'unspent_insight',
      priority: 72,
      targetDrawer: 'heart_methods',
      titleKey: 'advisor.bottleneck.unspentInsight.title',
      descriptionKey: 'advisor.bottleneck.unspentInsight.desc',
      metricCurrent: Math.floor(input.insightCurrent),
      metricTarget: Math.max(1, Math.ceil(nodeThreshold)),
    })
  }

  if (input.canAdvanceBodyRefinement) {
    candidates.push({
      id: 'bn_body_refinement_ready',
      reason: 'body_refinement_ready',
      priority: 68,
      targetDrawer: 'progression',
      titleKey: 'advisor.bottleneck.bodyRefinementReady.title',
      descriptionKey: 'advisor.bottleneck.bodyRefinementReady.desc',
      metricCurrent: Math.floor(input.insightCurrent),
      metricTarget: 1,
    })
  }

  if (input.canUpgradeCombatBox) {
    candidates.push({
      id: 'bn_unspent_combat_exp',
      reason: 'unspent_combat_exp',
      priority: 64,
      targetDrawer: 'heart_methods',
      titleKey: 'advisor.bottleneck.unspentCombatExp.title',
      descriptionKey: 'advisor.bottleneck.unspentCombatExp.desc',
      metricCurrent: Math.floor(input.combatExp),
      metricTarget: 1,
    })
  }

  if (input.sectId === null) {
    candidates.push({
      id: 'bn_sect_unjoined',
      reason: 'sect_unjoined',
      priority: 55,
      targetDrawer: 'sect',
      titleKey: 'advisor.bottleneck.sectUnjoined.title',
      descriptionKey: 'advisor.bottleneck.sectUnjoined.desc',
      metricCurrent: 0,
      metricTarget: 1,
    })
  }

  return candidates
}

export function evaluateProgressionBottlenecks(
  input: ProgressionBottleneckInput,
): readonly BottleneckRecommendation[] {
  const ranked = collectCandidateRecommendations(input).sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    return a.id.localeCompare(b.id)
  })
  return ranked.slice(0, MAX_BOTTLENECK_RECOMMENDATIONS)
}
