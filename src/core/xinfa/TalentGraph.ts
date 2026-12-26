// Multi-Level 5-Tier DAG TalentGraph (v3.2):
// - Root Node (isRoot: true, Lv 1..5) contributes scroll.chuThienPerSec * computeXinfaNodeLevelMultiplier(rootLevel)
//   weighted by slot role: Main 100%, Sub 33.3% (1/3), Learned unequipped 10%.
// - All upgradable nodes (Root, Stat, Skill) scale across 5 Mastery Tiers (1.00x .. 2.00x) via Timed Learning ONLY.
// - Heart Method Talents (type=3, maxLevel=1) auto-activate at 100% when the scroll is equipped (Main or Sub).
// - Leaving a sect never mutes or blocks learned Heart Methods; only Tan Cong forgets a scroll.
// - Atomic Tan Cong refunds 80% of netPaidInsight AND 80% of netPaidCombatExp (excluded from totalInsightGained).

import type { V3MartialSkillEntry } from '../../data/xinfa/v3MartialSkillsCatalog'
import { getRootNodeForScroll, XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import type {
  Layer0BaseStats,
  Layer0WeaponMasteries,
  SixArtKey,
} from '../stats/CompactRealmCaps'
import { resolveV3MartialSkill, type V3SectSkillPassivePort } from './V3SkillAndPassiveRegistry'
import {
  computeXinfaNodeLevelMultiplier,
  LEVEL_COST_TIME_FACTORS,
  resolveXinfaNodeInsightCategory,
  XINFA_BALANCE_CONFIG,
  type ScrollGraphProgress,
  type SkillSlotKey,
  type TalentNodeCondition,
  type TalentNodeDef,
  type XinfaPersistedState,
  type XinfaScrollDef,
} from './XinfaContracts'

const VALID_SKILL_SLOT_KEYS: ReadonlySet<SkillSlotKey> = new Set(['slot1', 'slot2', 'slot3', 'slot4', 'slotQ'])
const ROOT_UPGRADE_TIER_BASE_INSIGHT = [60, 110, 180, 280, 420] as const
const TAN_CONG_REFUND_RATIO = 0.8

export const XINFA_CHU_THIEN_WEIGHT_MAIN = 1.0
const XINFA_CHU_THIEN_WEIGHT_SUB = 1 / 3
export const XINFA_CHU_THIEN_WEIGHT_SUB_HIGH_TIER = 0.35
export const XINFA_CHU_THIEN_WEIGHT_LEARNED = 0

export function resolveSubScrollWeightForTier(tier: number): number {
  return Number.isFinite(tier) && tier >= 3 ? XINFA_CHU_THIEN_WEIGHT_SUB_HIGH_TIER : XINFA_CHU_THIEN_WEIGHT_SUB
}

export interface NodeConditionCheckContext {
  readonly layer0BaseStats?: Layer0BaseStats
  readonly layer0WeaponMasteries?: Layer0WeaponMasteries
  readonly sixArts?: Readonly<Partial<Record<SixArtKey, number>>>
}

export interface TalentGraphActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly paidInsight?: number
  readonly paidCombatExp?: number
  readonly refundedInsight?: number
  readonly refundedCombatExp?: number
  readonly excludeFromTotalInsightGained?: boolean
  readonly newNodeLevel?: number
}

export interface NodeUpgradeCostBreakdown {
  readonly baseInsightCost: number
  readonly insightCost: number
  readonly combatExpCost: number
  readonly levelFactor: number
}

export function ensureScrollGraph(state: XinfaPersistedState, scrollId: string): ScrollGraphProgress {
  let graph = state.scrollGraphsById[scrollId]
  if (!graph) {
    graph = { nodeLevels: {}, netPaidInsight: 0, netPaidCombatExp: 0, spellJingjieLevels: {} }
    state.scrollGraphsById[scrollId] = graph
  }
  return graph
}

export function getNodeLevel(graph: ScrollGraphProgress | undefined, nodeId: string): number {
  const raw = graph?.nodeLevels[nodeId]
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
}

export function getScrollRootLevel(
  state: XinfaPersistedState,
  scroll: XinfaScrollDef,
): number {
  const root = getRootNodeForScroll(scroll)
  if (!root) return 0
  return getNodeLevel(state.scrollGraphsById[scroll.scrollId], root.nodeId)
}

export function isScrollRootUnlocked(
  state: XinfaPersistedState,
  scroll: XinfaScrollDef,
): boolean {
  return getScrollRootLevel(state, scroll) >= 1
}

export function resolveMainScrollRootLevel(
  state: XinfaPersistedState | null | undefined,
  catalogById: ReadonlyMap<string, XinfaScrollDef> = XINFA_SCROLLS_BY_ID,
): number {
  const rawMainId = state?.xinfaDeck.mainScrollId
  if (!state || !rawMainId) return 0
  const canonicalId =
    rawMainId === 'thieu_lam_la_han_phuc_ma_cong' ? 'thieu_lam_thien_tong_van_thu' : rawMainId
  if (!state.ownedScrollIds.includes(rawMainId) && !state.ownedScrollIds.includes(canonicalId)) {
    return 0
  }
  const scroll = catalogById.get(canonicalId)
  if (!scroll || scroll.manualCategory === 'martial_skill') return 0
  return getScrollRootLevel(state, scroll)
}

/** Slot-weighted Chu Thien/sec summed across active Heart Methods (Main 100%, Sub T1..2 33.3% / T3..5 35%, Unequipped 0%). */
function resolveScrollChuThienWeight(
  state: XinfaPersistedState,
  scroll: XinfaScrollDef,
  activeSubScrollIds?: readonly string[],
): number {
  if (state.xinfaDeck.mainScrollId === scroll.scrollId) return XINFA_CHU_THIEN_WEIGHT_MAIN
  const subs = activeSubScrollIds ?? state.xinfaDeck.subScrollIds
  if (subs.includes(scroll.scrollId)) return resolveSubScrollWeightForTier(scroll.tier)
  return XINFA_CHU_THIEN_WEIGHT_LEARNED
}

export function computeTotalPermanentChuThienPerSec(
  state: XinfaPersistedState,
  catalogById: ReadonlyMap<string, XinfaScrollDef> = XINFA_SCROLLS_BY_ID,
  maxSubScrollSlots?: number,
): number {
  const activeSubs =
    maxSubScrollSlots !== undefined
      ? state.xinfaDeck.subScrollIds.slice(0, Math.max(0, maxSubScrollSlots))
      : state.xinfaDeck.subScrollIds
  const seen = new Set<string>()
  let total = 0
  for (const scrollId of state.ownedScrollIds) {
    if (seen.has(scrollId)) continue
    seen.add(scrollId)
    const scroll = catalogById.get(scrollId)
    if (!scroll || scroll.manualCategory === 'martial_skill') continue
    const rootLevel = getScrollRootLevel(state, scroll)
    if (rootLevel >= 1) {
      const base = Math.max(0, scroll.chuThienPerSec) * computeXinfaNodeLevelMultiplier(rootLevel)
      total += base * resolveScrollChuThienWeight(state, scroll, activeSubs)
    }
  }
  return Number(total.toFixed(4))
}

function checkRecordMinimums(
  requirements: Readonly<Record<string, number | undefined>> | undefined,
  actuals: Readonly<Record<string, number | undefined>> | undefined,
): boolean {
  if (!requirements) return true
  for (const [key, minVal] of Object.entries(requirements)) {
    if (typeof minVal !== 'number') continue
    if ((actuals?.[key] ?? 0) < minVal) return false
  }
  return true
}

export function meetsTalentNodeCondition(
  condition: TalentNodeCondition | undefined,
  ctx?: NodeConditionCheckContext,
): boolean {
  if (!condition) return true
  return (
    checkRecordMinimums(condition.minLayer0Stat, ctx?.layer0BaseStats) &&
    checkRecordMinimums(condition.minWeaponMastery, ctx?.layer0WeaponMasteries) &&
    checkRecordMinimums(condition.minSixArt, ctx?.sixArts)
  )
}

function computeDiscountedTalentCost(baseCost: number, wuXingDiscountRate: number): number {
  if (!Number.isFinite(baseCost) || baseCost <= 0) return 0
  const safeDiscount = Math.max(0, Math.min(0.2, Number.isFinite(wuXingDiscountRate) ? wuXingDiscountRate : 0))
  return Math.max(1, Math.floor(baseCost * (1 - safeDiscount)))
}

export function getLevelCostTimeFactor(targetLevel: number): number {
  const idx = Math.min(LEVEL_COST_TIME_FACTORS.length - 1, Math.max(0, Math.trunc(targetLevel) - 1))
  return LEVEL_COST_TIME_FACTORS[idx] ?? 1.0
}

const XINFA_TIER_INSIGHT_COST_MULTIPLIER: readonly number[] = [1, 1, 2.2, 4.0, 6.5]

function resolveXinfaTierInsightMultiplier(scrollTier: number): number {
  const idx = Math.min(
    XINFA_TIER_INSIGHT_COST_MULTIPLIER.length - 1,
    Math.max(0, Math.trunc(scrollTier) - 1),
  )
  return XINFA_TIER_INSIGHT_COST_MULTIPLIER[idx] ?? 1
}

export function resolveUnscaledBaseInsightCostForNodeLevel(
  scrollTier: number,
  node: TalentNodeDef,
  targetLevel: number,
): number {
  const safeLevel = Math.max(1, Math.min(5, Math.trunc(targetLevel)))
  const factor = getLevelCostTimeFactor(safeLevel)
  const tierScale = resolveXinfaTierInsightMultiplier(scrollTier)
  if (node.isRoot && node.insightCostPerLevel === 0) {
    if (safeLevel <= 1) return 0
    const tierIdx = Math.min(4, Math.max(0, Math.trunc(scrollTier) - 1))
    const tierBase = ROOT_UPGRADE_TIER_BASE_INSIGHT[tierIdx] ?? 60
    return Math.round(tierBase * tierScale * factor)
  }
  if (node.insightCostPerLevel <= 0) return 0
  return Math.round(node.insightCostPerLevel * tierScale * factor)
}

export function resolveBaseInsightCostForNodeLevel(
  scrollTier: number,
  node: TalentNodeDef,
  targetLevel: number,
): number {
  const unscaledCost = resolveUnscaledBaseInsightCostForNodeLevel(scrollTier, node, targetLevel)
  if (unscaledCost <= 0) return 0
  const category = resolveXinfaNodeInsightCategory(node)
  const nodeTypeWeight = XINFA_BALANCE_CONFIG.nodeTypeInsightWeights[category] ?? 1
  return Math.round(unscaledCost * nodeTypeWeight * XINFA_BALANCE_CONFIG.insightCostMultiplierK)
}

function resolveBaseCombatExpCostForNodeLevel(
  node: TalentNodeDef,
  targetLevel: number,
): number {
  if (node.type !== 1 && !node.unlocksSkillId) return 0
  const safeLevel = Math.max(1, Math.min(5, Math.trunc(targetLevel)))
  const factor = getLevelCostTimeFactor(safeLevel)
  const basePerLevel =
    typeof node.combatExpCostPerLevel === 'number' && Number.isFinite(node.combatExpCostPerLevel)
      ? Math.max(0, node.combatExpCostPerLevel)
      : Math.max(20, Math.round(Math.max(40, node.insightCostPerLevel) * 0.6))
  return basePerLevel > 0 ? Math.max(1, Math.round(basePerLevel * factor * XINFA_BALANCE_CONFIG.combatExpMultiplierK)) : 0
}

export function computeNodeUpgradeCosts(input: {
  readonly scrollTier: number
  readonly node: TalentNodeDef
  readonly targetLevel: number
  readonly wuXingDiscountRate?: number
}): NodeUpgradeCostBreakdown {
  const levelFactor = getLevelCostTimeFactor(input.targetLevel)
  const baseInsightCost = resolveBaseInsightCostForNodeLevel(input.scrollTier, input.node, input.targetLevel)
  const insightCost = computeDiscountedTalentCost(baseInsightCost, input.wuXingDiscountRate ?? 0)
  const combatExpCost = resolveBaseCombatExpCostForNodeLevel(input.node, input.targetLevel)
  return { baseInsightCost, insightCost, combatExpCost, levelFactor }
}

export function commitUnlockedTalentNode(input: {
  readonly state: XinfaPersistedState
  readonly scroll: XinfaScrollDef
  readonly node: TalentNodeDef
  readonly paidInsight: number
  readonly paidCombatExp?: number
}): { readonly alreadyMaxed: boolean; readonly newNodeLevel: number } {
  const graph = ensureScrollGraph(input.state, input.scroll.scrollId)
  const curLevel = getNodeLevel(graph, input.node.nodeId)
  if (curLevel >= input.node.maxLevel) {
    return { alreadyMaxed: true, newNodeLevel: curLevel }
  }
  const nextLevel = curLevel + 1
  graph.nodeLevels[input.node.nodeId] = nextLevel
  graph.netPaidInsight += Math.max(0, input.paidInsight)
  graph.netPaidCombatExp = (graph.netPaidCombatExp ?? 0) + Math.max(0, input.paidCombatExp ?? 0)
  if (input.node.unlocksSkillId && !input.state.learnedSkillIds.includes(input.node.unlocksSkillId)) {
    input.state.learnedSkillIds.push(input.node.unlocksSkillId)
  }
  if (
    input.node.unlocksPassiveId &&
    !input.state.unlockedPassiveIds.includes(input.node.unlocksPassiveId)
  ) {
    input.state.unlockedPassiveIds.push(input.node.unlocksPassiveId)
  }
  return { alreadyMaxed: false, newNodeLevel: nextLevel }
}

function collectOtherActiveUnlocks(
  state: XinfaPersistedState,
  excludedScrollId: string,
  catalog: ReadonlyMap<string, XinfaScrollDef>,
): { readonly skills: Set<string>; readonly passives: Set<string> } {
  const skills = new Set<string>()
  const passives = new Set<string>()
  for (const [otherId, otherGraph] of Object.entries(state.scrollGraphsById)) {
    if (otherId === excludedScrollId) continue
    const otherDef = catalog.get(otherId)
    if (!otherDef) continue
    for (const node of otherDef.nodes) {
      if (getNodeLevel(otherGraph, node.nodeId) < 1) continue
      if (node.unlocksSkillId) skills.add(node.unlocksSkillId)
      if (node.unlocksPassiveId) passives.add(node.unlocksPassiveId)
    }
  }
  return { skills, passives }
}

function stripRemovedSkillsAndPassives(
  state: XinfaPersistedState,
  removedSkills: Set<string>,
  removedPassives: Set<string>,
): void {
  if (removedSkills.size > 0) {
    state.learnedSkillIds = state.learnedSkillIds.filter((id) => !removedSkills.has(id))
    for (const slotKey of ['slot1', 'slot2', 'slot3', 'slot4', 'slotQ'] as const) {
      const equipped = state.equippedSkillLoadout[slotKey]
      if (equipped && removedSkills.has(equipped)) state.equippedSkillLoadout[slotKey] = null
    }
  }
  if (removedPassives.size > 0) {
    state.unlockedPassiveIds = state.unlockedPassiveIds.filter((id) => !removedPassives.has(id))
  }
}

export function hasScrollGraphInvestment(graph: ScrollGraphProgress | undefined): boolean {
  if (!graph) return false
  const hasNodeLevels = Object.values(graph.nodeLevels).some((lv) => lv > 0)
  return (
    hasNodeLevels ||
    graph.netPaidInsight > 0 ||
    (graph.netPaidCombatExp ?? 0) > 0 ||
    Object.keys(graph.spellJingjieLevels).length > 0
  )
}

// Atomic Tan Cong (resetScrollGraph): resets all DAG nodeLevels, skills, Heart Method Talents,
// unequips from XinfaDeck, and refunds floor(80% netPaidInsight) + floor(80% netPaidCombatExp).
export function resetScrollGraph(input: {
  readonly state: XinfaPersistedState
  readonly scrollId: string
  readonly inCombat?: boolean
  readonly allowEmptyCompletedGraph?: boolean
  readonly catalogById?: ReadonlyMap<string, XinfaScrollDef>
}): TalentGraphActionResult {
  if (input.inCombat) return { ok: false, reason: 'cannot_tan_cong_in_combat' }
  const catalog = input.catalogById ?? XINFA_SCROLLS_BY_ID
  const scroll = catalog.get(input.scrollId)
  if (!scroll) return { ok: false, reason: 'unknown_scroll' }

  const graph = input.state.scrollGraphsById[input.scrollId]
  const hasActiveJobs = input.state.activeLearningJobs.some((j) => j.scrollId === input.scrollId)
  if (!hasScrollGraphInvestment(graph) && !hasActiveJobs && !input.allowEmptyCompletedGraph) {
    return { ok: false, reason: 'scroll_graph_already_empty' }
  }

  let cancelledInsight = 0
  let cancelledCombatExp = 0
  if (hasActiveJobs) {
    const keptJobs = []
    for (const job of input.state.activeLearningJobs) {
      if (job.scrollId === input.scrollId) {
        cancelledInsight += Math.floor(Math.max(0, job.paidInsight) * TAN_CONG_REFUND_RATIO)
        cancelledCombatExp += Math.floor(Math.max(0, job.paidCombatExp ?? 0) * TAN_CONG_REFUND_RATIO)
      } else {
        keptJobs.push(job)
      }
    }
    input.state.activeLearningJobs = keptJobs
  }
  const refundedInsight =
    cancelledInsight + (graph ? Math.floor(Math.max(0, graph.netPaidInsight) * TAN_CONG_REFUND_RATIO) : 0)
  const refundedCombatExp =
    cancelledCombatExp +
    (graph ? Math.floor(Math.max(0, graph.netPaidCombatExp ?? 0) * TAN_CONG_REFUND_RATIO) : 0)
  if (graph) {
    graph.nodeLevels = {}
    graph.netPaidInsight = 0
    graph.netPaidCombatExp = 0
    graph.spellJingjieLevels = {}
  }

  const kept = collectOtherActiveUnlocks(input.state, input.scrollId, catalog)
  const removedSkills = new Set(
    scroll.nodes.filter((n) => n.unlocksSkillId && !kept.skills.has(n.unlocksSkillId)).map((n) => n.unlocksSkillId!),
  )
  const removedPassives = new Set(
    scroll.nodes.filter((n) => n.unlocksPassiveId && !kept.passives.has(n.unlocksPassiveId)).map((n) => n.unlocksPassiveId!),
  )
  stripRemovedSkillsAndPassives(input.state, removedSkills, removedPassives)
  input.state.equippedSkillLoadout.slotQ = null

  if (input.state.xinfaDeck.mainScrollId === input.scrollId) {
    input.state.xinfaDeck.mainScrollId = null
  }
  input.state.xinfaDeck.subScrollIds = input.state.xinfaDeck.subScrollIds.filter((id) => id !== input.scrollId)

  return {
    ok: true,
    refundedInsight,
    refundedCombatExp,
    excludeFromTotalInsightGained: true,
  }
}

export function equipSkillToSlot(
  state: XinfaPersistedState,
  slotKey: SkillSlotKey,
  skillId: string | null,
  options?: {
    readonly activeSectId?: string | null
    readonly betrayedSectIds?: readonly string[]
    readonly sectRegistry?: V3SectSkillPassivePort
    readonly skillEntry?: V3MartialSkillEntry
  },
): TalentGraphActionResult {
  if (!VALID_SKILL_SLOT_KEYS.has(slotKey)) return { ok: false, reason: 'invalid_skill_slot' }
  if (slotKey === 'slot2' || slotKey === 'slot4' || slotKey === 'slotQ') {
    state.equippedSkillLoadout[slotKey] = null
    return { ok: false, reason: 'slot_removed_v34' }
  }
  state.equippedSkillLoadout.slotQ = null
  if (skillId === null) {
    state.equippedSkillLoadout[slotKey] = null
    return { ok: true }
  }
  if (!state.learnedSkillIds.includes(skillId)) return { ok: false, reason: 'skill_not_learned' }
  const entry = options?.skillEntry ?? resolveV3MartialSkill(skillId, options?.sectRegistry)
  if (entry) {
    if (
      entry.sectExclusiveAffiliation &&
      options?.betrayedSectIds?.includes(entry.sectExclusiveAffiliation)
    ) {
      return { ok: false, reason: 'sect_locked' }
    }
    const resolvedSlot: SkillSlotKey = entry.slotRole === 'slot3' ? 'slot3' : 'slot1'
    if (resolvedSlot !== slotKey) return { ok: false, reason: 'slot_role_mismatch' }
  }
  state.equippedSkillLoadout[slotKey] = skillId
  return { ok: true }
}
