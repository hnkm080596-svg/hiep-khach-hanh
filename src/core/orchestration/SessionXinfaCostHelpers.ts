// Cheapest affordable Xinfa node upgrade lookup for the progression bottleneck advisor.
// Split out of SessionHomesteadActions to keep both files under the QA LOC/complexity gates.

import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import { evaluateManualWuXingGate } from '../ky-ngo/KyNgoResolutionEngine'
import { computeMasteredSixArtsWuXingBonus } from '../six-arts/SixArtsSystem'
import { FLAT_WUXING_CAP } from '../stats/CompactRealmCaps'
import type { UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import {
  computeNodeUpgradeCosts,
  getNodeLevel,
  getScrollRootLevel,
  meetsTalentNodeCondition,
} from '../xinfa/TalentGraph'
import { hasRequiredSkillCastsForNodeUpgrade } from '../xinfa/XinfaLearningJobs'
import type { TalentNodeDef, XinfaPersistedState } from '../xinfa/XinfaContracts'

export interface FindCheapestXinfaNodeOptions {
  readonly unitStats?: Readonly<UnitStatsLayer0State>
  readonly homesteadState?: Readonly<SixArtsHomesteadState>
  readonly bodyWuXingBonus?: number
  readonly availableCombatExp?: number
}

interface XinfaCostContext {
  readonly stats: Readonly<UnitStatsLayer0State> | undefined
  readonly wuXingDiscountRate: number
  readonly conditionCtx:
    | {
        readonly layer0BaseStats: Readonly<UnitStatsLayer0State['layer0BaseStats']>
        readonly layer0WeaponMasteries: Readonly<UnitStatsLayer0State['layer0WeaponMasteries']>
        readonly sixArts:
          | {
              readonly cong_tuong: number
              readonly y_thuat: number
              readonly doc_thuat: number
              readonly tuu_nghe: number
              readonly cam_nghe: number
              readonly ky_nghe: number
            }
          | undefined
      }
    | undefined
  readonly activeJobKeys: ReadonlySet<string>
  readonly availableCombatExp: number
}

function buildSixArtsScores(hs: Readonly<SixArtsHomesteadState> | undefined): XinfaCostContext['conditionCtx'] extends infer T
  ? T extends { readonly sixArts: infer S }
    ? S
    : never
  : never {
  if (!hs) return undefined
  return {
    cong_tuong: hs.sixArts.cong_tuong.score,
    y_thuat: hs.sixArts.y_thuat.score,
    doc_thuat: hs.sixArts.doc_thuat.score,
    tuu_nghe: hs.sixArts.tuu_nghe.score,
    cam_nghe: hs.sixArts.cam_nghe.score,
    ky_nghe: hs.sixArts.ky_nghe.score,
  }
}

function resolvePermanentLearningWuXing(
  stats: Readonly<UnitStatsLayer0State> | undefined,
  options: FindCheapestXinfaNodeOptions | undefined,
  hs: Readonly<SixArtsHomesteadState> | undefined,
): number {
  if (!stats) return 0
  const sixArtsWuXing = hs ? computeMasteredSixArtsWuXingBonus(hs.sixArts) : 0
  return Math.min(
    FLAT_WUXING_CAP,
    Math.max(0, stats.layer0BaseStats.wuXing + (options?.bodyWuXingBonus ?? 0) + sixArtsWuXing),
  )
}

function buildCostContext(
  xinfaState: XinfaPersistedState,
  options: FindCheapestXinfaNodeOptions | undefined,
): XinfaCostContext {
  const stats = options?.unitStats
  const hs = options?.homesteadState
  const sixArtsScores = buildSixArtsScores(hs)
  const permanentLearningWuXing = resolvePermanentLearningWuXing(stats, options, hs)
  const wuXingDiscountRate = Math.min(0.2, 0.001 * permanentLearningWuXing)
  const conditionCtx = stats
    ? {
        layer0BaseStats: stats.layer0BaseStats,
        layer0WeaponMasteries: stats.layer0WeaponMasteries,
        sixArts: sixArtsScores,
      }
    : undefined
  const activeJobKeys = new Set(xinfaState.activeLearningJobs.map((j) => `${j.scrollId}\0${j.nodeId}`))
  const availableCombatExp = options?.availableCombatExp ?? Number.POSITIVE_INFINITY
  return { stats, wuXingDiscountRate, conditionCtx, activeJobKeys, availableCombatExp }
}

function isScrollGateOpen(
  scrollId: string,
  xinfaState: XinfaPersistedState,
  stats: Readonly<UnitStatsLayer0State> | undefined,
): boolean {
  if (!stats) return true
  const gate = evaluateManualWuXingGate(scrollId, stats.layer0BaseStats.wuXing, stats.layer0BaseStats.fuYuan)
  const bypassOwnedThaiHuyen =
    gate.reason === 'wu_xing_too_high_for_thai_huyen' && xinfaState.ownedScrollIds.includes(scrollId)
  return gate.ok || bypassOwnedThaiHuyen
}

function isNodeUpgradeEligible(input: {
  readonly xinfaState: XinfaPersistedState
  readonly scrollId: string
  readonly node: TalentNodeDef
  readonly graph: XinfaPersistedState['scrollGraphsById'][string] | undefined
  readonly rootLevel: number
  readonly ctx: XinfaCostContext
}): boolean {
  const { xinfaState, scrollId, node, graph, rootLevel, ctx } = input
  if (ctx.activeJobKeys.has(`${scrollId}\0${node.nodeId}`)) return false
  const curLevel = getNodeLevel(graph, node.nodeId)
  if (curLevel >= node.maxLevel) return false
  if (!node.isRoot && node.maxLevel > 1 && curLevel >= rootLevel) return false
  if (!node.prerequisiteNodeIds.every((pid) => getNodeLevel(graph, pid) >= 1)) return false
  if (ctx.conditionCtx && !meetsTalentNodeCondition(node.condition, ctx.conditionCtx)) return false
  if (!hasRequiredSkillCastsForNodeUpgrade(xinfaState, node, curLevel)) return false
  return true
}

function resolveScrollMinNodeCost(input: {
  readonly xinfaState: XinfaPersistedState
  readonly scrollId: string
  readonly scroll: NonNullable<ReturnType<typeof XINFA_SCROLLS_BY_ID.get>>
  readonly ctx: XinfaCostContext
}): number {
  const { xinfaState, scrollId, scroll, ctx } = input
  if (!isScrollGateOpen(scrollId, xinfaState, ctx.stats)) return Number.POSITIVE_INFINITY
  const graph = xinfaState.scrollGraphsById[scrollId]
  const rootLevel = getScrollRootLevel(xinfaState, scroll)
  let minCost = Number.POSITIVE_INFINITY
  for (const node of scroll.nodes) {
    const eligible = isNodeUpgradeEligible({
      xinfaState,
      scrollId,
      node,
      graph,
      rootLevel,
      ctx,
    })
    if (!eligible) continue
    const curLevel = getNodeLevel(graph, node.nodeId)
    const costs = computeNodeUpgradeCosts({
      scrollTier: scroll.tier,
      node,
      targetLevel: curLevel + 1,
      wuXingDiscountRate: ctx.wuXingDiscountRate,
    })
    if (costs.insightCost <= 0) continue
    if (costs.combatExpCost > ctx.availableCombatExp) continue
    if (costs.insightCost < minCost) minCost = costs.insightCost
  }
  return minCost
}

export function findCheapestV3XinfaNodeCost(
  xinfaState: XinfaPersistedState | undefined,
  _activeSectId?: string | null,
  options?: FindCheapestXinfaNodeOptions,
): number {
  if (!xinfaState) return Number.POSITIVE_INFINITY
  const ctx = buildCostContext(xinfaState, options)
  let minCost = Number.POSITIVE_INFINITY
  for (const scrollId of xinfaState.ownedScrollIds) {
    const scroll = XINFA_SCROLLS_BY_ID.get(scrollId)
    if (!scroll) continue
    const scrollMin = resolveScrollMinNodeCost({ xinfaState, scrollId, scroll, ctx })
    if (scrollMin < minCost) minCost = scrollMin
  }
  return minCost
}
