// Pure domain runtime for real-time Xinfa 5-Tier DAG node comprehension (Timed Node Learning ONLY).
// Uses immutable wall-clock bounds (startedAtMs / endsAtMs), Root-level gating on non-root upgradable nodes,
// and Dual Currency (Insight + Combat EXP) on skill nodes. Parallel slot capacity unlocks 1 -> 2 at WuXing >= 80.

import { getRootNodeForScroll, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import {
  commitUnlockedTalentNode,
  computeNodeUpgradeCosts,
  ensureScrollGraph,
  getLevelCostTimeFactor,
  getNodeLevel,
  meetsTalentNodeCondition,
  resolveUnscaledBaseInsightCostForNodeLevel,
  type NodeConditionCheckContext,
} from './TalentGraph'
import {
  requiredCastsForSkillLevel,
  XINFA_BALANCE_CONFIG,
  type TalentNodeDef,
  type TalentNodeType,
  type XinfaLearningJob,
  type XinfaPersistedState,
  type XinfaScrollDef,
} from './XinfaContracts'

const BASE_MAX_PARALLEL_LEARNING_SLOTS = 1
export const EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD = 80
const MAX_PARALLEL_LEARNING_SLOTS = 2
const MIN_NODE_LEARNING_DURATION_SEC = 5

const NODE_TYPE_DURATION_MULTIPLIER: Readonly<Record<TalentNodeType, number>> = {
  1: 1.3,
  2: 1.0,
  3: 1.25,
  4: 1.5,
  5: 1.4,
}

export interface NodeLearningDurationPreview {
  readonly baseDurationSec: number
  readonly effectiveDurationSec: number
  readonly speedMultiplier: number
}

export interface StartNodeLearningResult {
  readonly ok: boolean
  readonly reason?: string
  readonly paidInsight?: number
  readonly paidCombatExp?: number
  readonly job?: XinfaLearningJob
}

export interface CancelNodeLearningResult {
  readonly ok: boolean
  readonly reason?: string
  readonly refundedInsight?: number
  readonly refundedCombatExp?: number
  readonly excludeFromTotalInsightGained?: boolean
}

export interface CompletedLearningJob {
  readonly scrollId: string
  readonly nodeId: string
  readonly paidInsight: number
  readonly paidCombatExp: number
  readonly newNodeLevel: number
}

function clampWuXing(wuXing: number): number {
  if (!Number.isFinite(wuXing)) return 0
  return Math.max(0, Math.min(200, wuXing))
}

export function computeLearningSpeedMultiplier(wuXing: number): number {
  const safeWuXing = clampWuXing(wuXing)
  return Number((1 + 0.005 * safeWuXing).toFixed(4))
}

export function getMaxParallelLearningSlots(wuXing: number): number {
  return clampWuXing(wuXing) >= EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD
    ? MAX_PARALLEL_LEARNING_SLOTS
    : BASE_MAX_PARALLEL_LEARNING_SLOTS
}

export function computeNodeLearningDuration(
  node: TalentNodeDef,
  wuXing: number,
  targetLevel = 1,
  scrollTier = 1,
): NodeLearningDurationPreview {
  const safeTargetLevel = Math.max(1, Math.min(5, Math.trunc(targetLevel)))
  const speedMultiplier = computeLearningSpeedMultiplier(wuXing)
  const durationScale = XINFA_BALANCE_CONFIG.durationMultiplierK
  const minDurationSec = MIN_NODE_LEARNING_DURATION_SEC * durationScale
  if (node.isRoot && node.insightCostPerLevel === 0 && safeTargetLevel <= 1) {
    return {
      baseDurationSec: minDurationSec,
      effectiveDurationSec: minDurationSec,
      speedMultiplier,
    }
  }
  const typeMult = NODE_TYPE_DURATION_MULTIPLIER[node.type] ?? 1.0
  // Decouple unscaled base insight from insightCostMultiplierK so Root Lv2+ duration scales strictly by 2x.
  const lv1BaseInsight =
    node.isRoot && node.insightCostPerLevel === 0
      ? Math.round(resolveUnscaledBaseInsightCostForNodeLevel(scrollTier, node, 2) / getLevelCostTimeFactor(2))
      : node.insightCostPerLevel
  const minClampedSec = 30 * durationScale
  const maxLv1ClampedSec = 900 * durationScale
  const maxTotalClampedSec = 2565 * durationScale
  const rawBase = Math.max(minClampedSec, Math.min(maxLv1ClampedSec, Math.round(lv1BaseInsight * 0.5 * durationScale)))
  const lv1Typed = Math.max(minClampedSec, Math.min(maxLv1ClampedSec, Math.round(rawBase * typeMult)))
  const factor = getLevelCostTimeFactor(safeTargetLevel)
  const baseDurationSec = Math.max(minClampedSec, Math.min(maxTotalClampedSec, Math.round(lv1Typed * factor)))
  const effectiveDurationSec = Math.max(minDurationSec, Math.round(baseDurationSec / speedMultiplier))
  return { baseDurationSec, effectiveDurationSec, speedMultiplier }
}

export function getRecordedSkillCastCount(state: XinfaPersistedState, skillId: string): number {
  const primary = state.skillCastCountsById?.[skillId]
  const legacy = state.basicSkillCastCountsById?.[skillId]
  const pSafe = typeof primary === 'number' && Number.isFinite(primary) && primary > 0 ? Math.floor(primary) : 0
  const lSafe = typeof legacy === 'number' && Number.isFinite(legacy) && legacy > 0 ? Math.floor(legacy) : 0
  return Math.max(pSafe, lSafe)
}

export function hasRequiredSkillCastsForNodeUpgrade(
  state: XinfaPersistedState,
  node: TalentNodeDef,
  curLevel: number,
): boolean {
  if (node.type !== 1 || !node.unlocksSkillId || curLevel < 1) return true
  const targetLevel = curLevel + 1
  const required = requiredCastsForSkillLevel(node.unlocksSkillId, targetLevel)
  return getRecordedSkillCastCount(state, node.unlocksSkillId) >= required
}

export function startNodeLearningJob(input: {
  readonly state: XinfaPersistedState
  readonly scrollId: string
  readonly nodeId: string
  readonly availableInsight: number
  readonly availableCombatExp?: number
  readonly wuXing: number
  readonly wuXingDiscountRate?: number
  readonly activeSectId?: string | null
  readonly conditionCtx?: NodeConditionCheckContext
  readonly nowMs: number
  readonly catalogById?: ReadonlyMap<string, XinfaScrollDef>
}): StartNodeLearningResult {
  const catalog = input.catalogById ?? XINFA_SCROLLS_BY_ID
  const scroll = catalog.get(input.scrollId)
  if (!scroll) return { ok: false, reason: 'unknown_scroll' }
  if (!input.state.ownedScrollIds.includes(input.scrollId)) return { ok: false, reason: 'scroll_not_owned' }

  const node = scroll.nodes.find((n) => n.nodeId === input.nodeId)
  if (!node) return { ok: false, reason: 'unknown_node' }

  const existingGraph = input.state.scrollGraphsById[input.scrollId]
  const curLevel = getNodeLevel(existingGraph, node.nodeId)
  if (curLevel >= node.maxLevel) return { ok: false, reason: 'node_already_max_level' }
  if (input.state.activeLearningJobs.some((j) => j.scrollId === input.scrollId && j.nodeId === input.nodeId)) {
    return { ok: false, reason: 'node_already_learning' }
  }
  if (!node.prerequisiteNodeIds.every((p) => getNodeLevel(existingGraph, p) >= 1)) {
    return { ok: false, reason: 'node_prerequisite_unmet' }
  }
  if (!node.isRoot && node.maxLevel > 1) {
    const rootNode = getRootNodeForScroll(scroll)
    const rootLevel = rootNode ? getNodeLevel(existingGraph, rootNode.nodeId) : 0
    if (curLevel >= rootLevel) {
      return { ok: false, reason: 'requires_higher_xinfa_level' }
    }
  }
  if (!meetsTalentNodeCondition(node.condition, input.conditionCtx)) {
    return { ok: false, reason: 'show_condition_attri_unmet' }
  }

  const maxSlots = getMaxParallelLearningSlots(input.wuXing)
  if (input.state.activeLearningJobs.length >= maxSlots) {
    return { ok: false, reason: 'learning_slots_full' }
  }
  if (!hasRequiredSkillCastsForNodeUpgrade(input.state, node, curLevel)) {
    return { ok: false, reason: 'insufficient_skill_casts' }
  }

  const targetLevel = curLevel + 1
  const costs = computeNodeUpgradeCosts({
    scrollTier: scroll.tier,
    node,
    targetLevel,
    wuXingDiscountRate: input.wuXingDiscountRate ?? 0,
  })
  if (input.availableInsight < costs.insightCost) return { ok: false, reason: 'insufficient_insight' }
  if (costs.combatExpCost > 0 && (input.availableCombatExp ?? 0) < costs.combatExpCost) {
    return { ok: false, reason: 'insufficient_combat_exp' }
  }

  ensureScrollGraph(input.state, input.scrollId)
  const { effectiveDurationSec } = computeNodeLearningDuration(node, input.wuXing, targetLevel, scroll.tier)
  const safeNowMs = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  const job: XinfaLearningJob = {
    scrollId: input.scrollId,
    nodeId: input.nodeId,
    startedAtMs: safeNowMs,
    durationSec: effectiveDurationSec,
    endsAtMs: safeNowMs + effectiveDurationSec * 1000,
    paidInsight: costs.insightCost,
    paidCombatExp: costs.combatExpCost,
  }
  input.state.activeLearningJobs.push(job)
  return {
    ok: true,
    paidInsight: costs.insightCost,
    paidCombatExp: costs.combatExpCost,
    job: { ...job },
  }
}

export function cancelNodeLearningJob(
  state: XinfaPersistedState,
  scrollId: string,
  nodeId: string,
): CancelNodeLearningResult {
  const idx = state.activeLearningJobs.findIndex((j) => j.scrollId === scrollId && j.nodeId === nodeId)
  if (idx < 0) return { ok: false, reason: 'learning_job_not_found' }
  const [removed] = state.activeLearningJobs.splice(idx, 1)
  return {
    ok: true,
    refundedInsight: removed?.paidInsight ?? 0,
    refundedCombatExp: removed?.paidCombatExp ?? 0,
    excludeFromTotalInsightGained: true,
  }
}

export function cancelLearningJobsForScroll(
  state: XinfaPersistedState,
  scrollId: string,
): {
  readonly refundedInsight: number
  readonly refundedCombatExp: number
  readonly cancelledJobs: readonly XinfaLearningJob[]
} {
  const cancelledJobs: XinfaLearningJob[] = []
  const kept: XinfaLearningJob[] = []
  let refundedInsight = 0
  let refundedCombatExp = 0
  for (const job of state.activeLearningJobs) {
    if (job.scrollId === scrollId) {
      cancelledJobs.push(job)
      refundedInsight += Math.max(0, job.paidInsight)
      refundedCombatExp += Math.max(0, job.paidCombatExp ?? 0)
    } else {
      kept.push(job)
    }
  }
  state.activeLearningJobs = kept
  return { refundedInsight, refundedCombatExp, cancelledJobs }
}

export function settleMatureLearningJobs(
  state: XinfaPersistedState,
  nowMs: number,
  catalogById?: ReadonlyMap<string, XinfaScrollDef>,
): { readonly completed: readonly CompletedLearningJob[] } {
  if (state.activeLearningJobs.length === 0) return { completed: [] }
  const catalog = catalogById ?? XINFA_SCROLLS_BY_ID
  const safeNowMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const pending: XinfaLearningJob[] = []
  const completed: CompletedLearningJob[] = []

  for (const job of state.activeLearningJobs) {
    if (safeNowMs < job.endsAtMs) {
      pending.push(job)
      continue
    }
    const scroll = catalog.get(job.scrollId)
    const node = scroll?.nodes.find((n) => n.nodeId === job.nodeId)
    if (!scroll || !node) continue
    const paidCombatExp = Math.max(0, job.paidCombatExp ?? 0)
    const res = commitUnlockedTalentNode({
      state,
      scroll,
      node,
      paidInsight: job.paidInsight,
      paidCombatExp,
    })
    if (!res.alreadyMaxed) {
      completed.push({
        scrollId: job.scrollId,
        nodeId: job.nodeId,
        paidInsight: job.paidInsight,
        paidCombatExp,
        newNodeLevel: res.newNodeLevel,
      })
    }
  }
  state.activeLearningJobs = pending
  return { completed }
}
