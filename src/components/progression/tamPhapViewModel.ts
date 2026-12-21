// Pure presentation view-model helpers for the 2-tab Tam Phap interface (Van Hanh | Tam Phap).
// Formats quality meteors, live countdowns, SVG DAG node coordinates, and deck stat summaries.

import type { WuxiaTooltipLine, WuxiaTooltipPayload } from '@/composables/useTooltip'
import { computePeriodicTurnRegenPreview } from '@/core/combat/WuxiaDamagePipeline'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { PIANXIANG_IDS, type PianxiangId } from '@/core/pianxiang/pianxiang'
import type { PianxiangResonanceSummary } from '@/core/pianxiang/PianxiangThresholds'
import {
  computeNodeUpgradeCosts,
  resolveSubScrollWeightForTier,
  XINFA_CHU_THIEN_WEIGHT_LEARNED,
  XINFA_CHU_THIEN_WEIGHT_MAIN,
} from '@/core/xinfa/TalentGraph'
import {
  computeMartialSkillLevelMultiplier,
  computeXinfaNodeLevelMultiplier,
  type ScrollGraphProgress,
  type TalentNodeDef,
  type XinfaLearningJob,
  type XinfaQuality,
  type XinfaScrollDef,
} from '@/core/xinfa/XinfaContracts'
import {
  computeNodeLearningDuration,
  EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD,
} from '@/core/xinfa/XinfaLearningJobs'
import { getRootNodeForScroll, XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'

export type TranslateWithFallbackFn = (key: string, params?: Record<string, string | number>) => string

export const XINFA_MASTERY_TIER_FALLBACKS: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'Sơ Khuy Môn Kính',
  2: 'Đăng Đường Nhập Thất',
  3: 'Lô Hỏa Thuần Thanh',
  4: 'Đăng Phong Tạo Cực',
  5: 'Đạo',
}

export const MARTIAL_SKILL_TIER_FALLBACKS: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'Sơ Luyện Chiêu Thức',
  2: 'Tâm Thủ Tương Ứng',
  3: 'Xuất Thần Nhập Hóa',
  4: 'Phản Phác Quy Chân',
  5: 'Vô Chiêu Thắng Hữu Chiêu',
}

export interface XinfaQualityStyle {
  readonly color: string
  readonly isRainbow: boolean
  readonly labelKey: string
}

export const XINFA_QUALITY_STYLES: Readonly<Record<XinfaQuality, XinfaQualityStyle>> = {
  0: { color: '#8b9296', isRainbow: false, labelKey: 'v3.xinfa.ui.qualities.q0' },
  1: { color: '#52b788', isRainbow: false, labelKey: 'v3.xinfa.ui.qualities.q1' },
  2: { color: '#4ea8de', isRainbow: false, labelKey: 'v3.xinfa.ui.qualities.q2' },
  3: { color: '#b774e8', isRainbow: false, labelKey: 'v3.xinfa.ui.qualities.q3' },
  4: { color: '#f5be4f', isRainbow: false, labelKey: 'v3.xinfa.ui.qualities.q4' },
  5: { color: '#ffd96b', isRainbow: true, labelKey: 'v3.xinfa.ui.qualities.q5' },
}

export interface ParsedXinfaUiState {
  readonly ownedScrollIds: readonly string[]
  readonly mainScrollId: string | null
  readonly subScrollIds: readonly string[]
  readonly maxSubScrollSlots: number
  readonly subScrollWeight: number
  readonly missingMainScrollWarning: boolean
  readonly scrollGraphsById: Readonly<Record<string, ScrollGraphProgress>>
  readonly activeLearningJobs: readonly XinfaLearningJob[]
  readonly maxParallelLearningSlots: number
  readonly parallelSlotUnlockWuXingThreshold: number
  readonly effectiveWuXingForLearning: number
  readonly learningSpeedMultiplier: number
  readonly wuXingDiscountRate: number
  readonly activeGuantongRuleIds: readonly string[]
  readonly activeAoyiIds: readonly string[]
  readonly activeAutoPassiveIds: readonly string[]
  readonly totalChuThienPerSec: number
  readonly chuThienInsightPerSec: number
  readonly activeDeckFlatStats: Readonly<Record<string, number>>
  readonly activeDeckPctStats: Readonly<Record<string, number>>
  readonly learnedSkillIds: readonly string[]
  readonly skillNodeLevelsBySkillId: Readonly<Record<string, number>>
  readonly skillCastCountsById: Readonly<Record<string, number>>
}

export interface PositionedDagNode {
  readonly node: TalentNodeDef
  readonly xPx: number
  readonly yPx: number
  readonly leftPct: number
  readonly topPct: number
  readonly depth: number
}

export interface DagEdgePath {
  readonly key: string
  readonly fromNodeId: string
  readonly toNodeId: string
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  readonly pathD: string
}

export const ALL_XINFA_SCROLLS: readonly XinfaScrollDef[] = [...XINFA_SCROLLS_BY_ID.values()]

export function findXinfaScrollDef(scrollId: string | null | undefined): XinfaScrollDef | null {
  if (!scrollId) return null
  return XINFA_SCROLLS_BY_ID.get(scrollId) ?? null
}

function asStringArray(raw: unknown): readonly string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : []
}

function asNumber(raw: unknown, fallback: number): number {
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
}

function asNumericRecord(raw: unknown): Readonly<Record<string, number>> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v
  }
  return out
}

export function parseXinfaUiState(v3Contracts: V3OwnerUiContractsBundle): ParsedXinfaUiState {
  const xf = (v3Contracts.xinfaAndSkillBar ?? {}) as Readonly<Record<string, unknown>>
  const rawTotals = (xf.activeDeckStatTotals ?? {}) as Readonly<Record<string, unknown>>
  const rawJobs = Array.isArray(xf.activeLearningJobs) ? (xf.activeLearningJobs as XinfaLearningJob[]) : []
  const rawGraphs =
    xf.scrollGraphsById && typeof xf.scrollGraphsById === 'object'
      ? (xf.scrollGraphsById as Readonly<Record<string, ScrollGraphProgress>>)
      : {}
  const layer0Summary = v3Contracts.unitStats.layer0Summary as
    | { readonly layer0BaseStats?: { readonly wuXing?: number } }
    | null
    | undefined
  const wuXingFromStats =
    typeof layer0Summary?.layer0BaseStats?.wuXing === 'number'
      ? layer0Summary.layer0BaseStats.wuXing
      : v3Contracts.unitStats.assembled.wuXing
  const rawCasts = asNumericRecord(xf.skillCastCountsById)
  const rawBasicCasts = asNumericRecord(xf.basicSkillCastCountsById)
  const skillCastCountsById: Record<string, number> = { ...rawBasicCasts, ...rawCasts }
  for (const [k, v] of Object.entries(rawBasicCasts)) {
    skillCastCountsById[k] = Math.max(skillCastCountsById[k] ?? 0, v)
  }
  return {
    ownedScrollIds: asStringArray(xf.ownedScrollIds),
    mainScrollId: typeof xf.mainScrollId === 'string' ? xf.mainScrollId : null,
    subScrollIds: asStringArray(xf.subScrollIds),
    maxSubScrollSlots: asNumber(xf.maxSubScrollSlots, 1),
    subScrollWeight: asNumber(xf.subScrollWeight, 1 / 3),
    missingMainScrollWarning: Boolean(xf.missingMainScrollWarning),
    scrollGraphsById: rawGraphs,
    activeLearningJobs: rawJobs,
    maxParallelLearningSlots: asNumber(xf.maxParallelLearningSlots, 1),
    parallelSlotUnlockWuXingThreshold: asNumber(
      xf.parallelSlotUnlockWuXingThreshold,
      EXTRA_PARALLEL_LEARNING_SLOT_WUXING_THRESHOLD,
    ),
    effectiveWuXingForLearning: asNumber(xf.effectiveWuXingForLearning, wuXingFromStats),
    learningSpeedMultiplier: asNumber(xf.learningSpeedMultiplier, 1 + 0.005 * wuXingFromStats),
    wuXingDiscountRate: asNumber(xf.wuXingDiscountRate, Math.min(0.2, 0.001 * wuXingFromStats)),
    activeGuantongRuleIds: asStringArray(xf.activeGuantongRuleIds),
    activeAoyiIds: asStringArray(xf.activeAoyiIds),
    activeAutoPassiveIds: asStringArray(xf.autoActivePassiveIds ?? xf.activeAutoPassiveIds),
    totalChuThienPerSec: asNumber(xf.totalChuThienPerSec, asNumber(xf.chuThienInsightPerSec, 0)),
    chuThienInsightPerSec: asNumber(xf.chuThienInsightPerSec, 0),
    activeDeckFlatStats: asNumericRecord(rawTotals.flatStats),
    activeDeckPctStats: asNumericRecord(rawTotals.pctStats),
    learnedSkillIds: asStringArray(xf.learnedSkillIds),
    skillNodeLevelsBySkillId: asNumericRecord(xf.skillNodeLevelsBySkillId),
    skillCastCountsById,
  }
}

export function getGraphNodeLevel(graph: ScrollGraphProgress | undefined, nodeId: string): number {
  const raw = graph?.nodeLevels?.[nodeId]
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.trunc(raw)) : 0
}

export function getGraphRootLevel(scroll: XinfaScrollDef, graph: ScrollGraphProgress | undefined): number {
  const root = getRootNodeForScroll(scroll)
  return root ? getGraphNodeLevel(graph, root.nodeId) : 0
}

export interface ScrollChuThienBreakdown {
  readonly slotRole: 'main' | 'sub' | 'learned' | 'unlearned'
  readonly weight: number
  readonly baseRate: number
  readonly effectiveRate: number
}

export function computeScrollChuThienBreakdown(
  scroll: XinfaScrollDef,
  graph: ScrollGraphProgress | undefined,
  mainScrollId: string | null,
  subScrollIds: readonly string[],
): ScrollChuThienBreakdown {
  if (scroll.manualCategory === 'martial_skill' || scroll.chuThienPerSec <= 0) {
    return { slotRole: 'unlearned', weight: 0, baseRate: 0, effectiveRate: 0 }
  }
  const rootLevel = getGraphRootLevel(scroll, graph)
  if (rootLevel < 1) {
    return { slotRole: 'unlearned', weight: 0, baseRate: 0, effectiveRate: 0 }
  }
  const baseRate = Math.max(0, scroll.chuThienPerSec) * computeXinfaNodeLevelMultiplier(rootLevel)
  if (mainScrollId === scroll.scrollId) {
    return {
      slotRole: 'main',
      weight: XINFA_CHU_THIEN_WEIGHT_MAIN,
      baseRate,
      effectiveRate: Number((baseRate * XINFA_CHU_THIEN_WEIGHT_MAIN).toFixed(4)),
    }
  }
  if (subScrollIds.includes(scroll.scrollId)) {
    const subWeight = resolveSubScrollWeightForTier(scroll.tier)
    return {
      slotRole: 'sub',
      weight: subWeight,
      baseRate,
      effectiveRate: Number((baseRate * subWeight).toFixed(4)),
    }
  }
  return {
    slotRole: 'learned',
    weight: XINFA_CHU_THIEN_WEIGHT_LEARNED,
    baseRate,
    effectiveRate: Number((baseRate * XINFA_CHU_THIEN_WEIGHT_LEARNED).toFixed(4)),
  }
}

export function computeLearningJobProgress(
  job: XinfaLearningJob,
  nowMs: number,
): { readonly progressPct: number; readonly elapsedSec: number; readonly remainingSec: number } {
  const totalMs = Math.max(1000, job.endsAtMs - job.startedAtMs)
  const elapsedMs = Math.max(0, Math.min(totalMs, nowMs - job.startedAtMs))
  const remainingMs = Math.max(0, job.endsAtMs - nowMs)
  return {
    progressPct: Math.max(0, Math.min(100, Math.round((elapsedMs / totalMs) * 100))),
    elapsedSec: Math.floor(elapsedMs / 1000),
    remainingSec: Math.ceil(remainingMs / 1000),
  }
}

export function previewNodeLearning(
  node: TalentNodeDef,
  wuXing: number,
  wuXingDiscountRate: number,
  targetLevel = 1,
  scrollTier = 1,
): {
  readonly cost: number
  readonly combatExpCost: number
  readonly baseDurationSec: number
  readonly effectiveDurationSec: number
  readonly speedReductionPct: number
  readonly targetLevel: number
  readonly currentMultiplier: number
  readonly nextMultiplier: number
} {
  const safeTarget = Math.max(1, Math.min(node.maxLevel, Math.trunc(targetLevel)))
  const duration = computeNodeLearningDuration(node, wuXing, safeTarget, scrollTier)
  const costs = computeNodeUpgradeCosts({
    scrollTier,
    node,
    targetLevel: safeTarget,
    wuXingDiscountRate,
  })
  const speedReductionPct = Math.max(0, Math.round((1 - 1 / Math.max(1, duration.speedMultiplier)) * 1000) / 10)
  const isSkillNode = node.type === 1 || Boolean(node.unlocksSkillId)
  const calcMult = isSkillNode ? computeMartialSkillLevelMultiplier : computeXinfaNodeLevelMultiplier
  return {
    cost: costs.insightCost,
    combatExpCost: costs.combatExpCost,
    baseDurationSec: duration.baseDurationSec,
    effectiveDurationSec: duration.effectiveDurationSec,
    speedReductionPct,
    targetLevel: safeTarget,
    currentMultiplier: calcMult(safeTarget - 1),
    nextMultiplier: calcMult(safeTarget),
  }
}

export function resolveDominantPianxiang(resonance: PianxiangResonanceSummary): {
  readonly nature: PianxiangId
  readonly value: number
  readonly rawValue: number
  readonly activeTier: number
} {
  if (resonance.mainPianxiang && resonance.monoByNature[resonance.mainPianxiang]) {
    const mainEff = resonance.monoByNature[resonance.mainPianxiang]
    return {
      nature: resonance.mainPianxiang,
      value: Math.round(mainEff.value),
      rawValue: mainEff.value,
      activeTier: mainEff.activeTier,
    }
  }
  let bestNature: PianxiangId = 'yang'
  let bestValue = -1
  for (const id of PIANXIANG_IDS) {
    const val = resonance.monoByNature[id].value
    if (val > bestValue) {
      bestValue = val
      bestNature = id
    }
  }
  const safeRaw = Math.max(0, bestValue)
  return {
    nature: bestNature,
    value: Math.round(safeRaw),
    rawValue: safeRaw,
    activeTier: resonance.monoByNature[bestNature].activeTier,
  }
}

function resolveChuThienRoleTag(
  role: ScrollChuThienBreakdown['slotRole'],
  subIdx: number,
  trFallback: (key: string, fallback: string, params?: Record<string, string | number>) => string,
): string {
  if (role === 'main') return trFallback('v3.xinfa.ui.mainRole', 'CHỦ')
  if (role === 'sub') return trFallback('v3.xinfa.ui.subBadgeShort', `PHỤ ${subIdx + 1}`, { idx: subIdx + 1 })
  return trFallback('v3.xinfa.ui.chuThienLearnedTag', 'ĐÃ HỌC')
}

export function buildChuThienEmblemTooltip(input: {
  readonly xinfaUi: ParsedXinfaUiState
  readonly tr: TranslateWithFallbackFn
  readonly te: (key: string) => boolean
}): WuxiaTooltipPayload {
  const trFallback = (key: string, fallback: string, params?: Record<string, string | number>): string =>
    input.te(key) ? input.tr(key, params) : fallback
  const { xinfaUi } = input
  const lines: WuxiaTooltipLine[] = []
  if (xinfaUi.missingMainScrollWarning) {
    lines.push({
      text: trFallback(
        'v3.xinfa.ui.errors.missing_main_heart_method',
        'Cần trang bị Chủ Tâm Pháp trước khi vận công Chu Thiên.',
      ),
    })
  }
  const roleOrder: Record<ScrollChuThienBreakdown['slotRole'], number> = { main: 0, sub: 1, learned: 2, unlearned: 3 }
  const rows: { scroll: XinfaScrollDef; breakdown: ScrollChuThienBreakdown }[] = []
  const activeSubs = xinfaUi.subScrollIds.slice(0, Math.max(0, xinfaUi.maxSubScrollSlots))
  for (const scrollId of new Set(xinfaUi.ownedScrollIds)) {
    const scroll = findXinfaScrollDef(scrollId)
    if (!scroll || scroll.manualCategory === 'martial_skill') continue
    const breakdown = computeScrollChuThienBreakdown(
      scroll,
      xinfaUi.scrollGraphsById[scrollId],
      xinfaUi.mainScrollId,
      activeSubs,
    )
    if (breakdown.slotRole !== 'unlearned') rows.push({ scroll, breakdown })
  }
  rows.sort((a, b) => {
    const d = roleOrder[a.breakdown.slotRole] - roleOrder[b.breakdown.slotRole]
    return d !== 0 ? d : b.breakdown.effectiveRate - a.breakdown.effectiveRate
  })
  for (const { scroll, breakdown } of rows) {
    const subIdx = activeSubs.indexOf(scroll.scrollId)
    const roleLabel = resolveChuThienRoleTag(breakdown.slotRole, subIdx, trFallback)
    const pct = Math.round(breakdown.weight * 100)
    lines.push({
      text: `${input.tr(scroll.nameKey)} (${roleLabel} ${pct}%): +${breakdown.effectiveRate.toFixed(2)}/s`,
      literal: true,
    })
  }
  if (rows.length === 0) {
    lines.push({
      text: trFallback('v3.xinfa.ui.chuThienNoLearnedHeart', 'Chưa có Tâm Pháp đạt Khởi Mạch.'),
    })
  }
  return {
    title: input.tr('v3.xinfa.ui.permanentChuThienHeader'),
    badge: xinfaUi.missingMainScrollWarning
      ? trFallback('v3.xinfa.ui.chuThienEmblemPausedBadge', 'Tạm dừng · 0/s')
      : `+${xinfaUi.chuThienInsightPerSec.toFixed(2)}/s`,
    descriptionLines: lines,
    maxWidthPx: 400,
  }
}

export const DAG_VIEW_W = 520
export const DAG_VIEW_H = 430

function resolveNodeDepth(
  nodeId: string,
  nodeMap: ReadonlyMap<string, TalentNodeDef>,
  cache: Map<string, number>,
  visiting: Set<string>,
): number {
  const cached = cache.get(nodeId)
  if (cached !== undefined) return cached
  const node = nodeMap.get(nodeId)
  if (!node || node.prerequisiteNodeIds.length === 0 || visiting.has(nodeId)) {
    cache.set(nodeId, 0)
    return 0
  }
  visiting.add(nodeId)
  let maxParent = 0
  for (const parentId of node.prerequisiteNodeIds) {
    if (nodeMap.has(parentId)) {
      maxParent = Math.max(maxParent, resolveNodeDepth(parentId, nodeMap, cache, visiting) + 1)
    }
  }
  visiting.delete(nodeId)
  cache.set(nodeId, maxParent)
  return maxParent
}

function createEdgePathString(parent: PositionedDagNode, child: PositionedDagNode, index: number): string {
  const sameCol = Math.abs(parent.xPx - child.xPx) < 12
  if (sameCol) {
    const curveOffset = index % 2 === 0 ? 54 : -54
    return `M ${parent.xPx} ${parent.yPx} C ${parent.xPx + curveOffset} ${parent.yPx - 24}, ${child.xPx + curveOffset} ${child.yPx + 24}, ${child.xPx} ${child.yPx}`
  }
  const midY = Math.round((parent.yPx + child.yPx) / 2)
  return `M ${parent.xPx} ${parent.yPx} C ${parent.xPx} ${midY}, ${child.xPx} ${midY}, ${child.xPx} ${child.yPx}`
}

function resolveDepthY(depth: number, maxDepth: number): number {
  if (maxDepth <= 0) return 215
  if (maxDepth === 1) return depth === 0 ? 310 : 120
  return Math.round(350 - (depth / maxDepth) * 265)
}

export function computeDagNodeLayout(nodes: readonly TalentNodeDef[]): {
  readonly positionedNodes: readonly PositionedDagNode[]
  readonly edges: readonly DagEdgePath[]
} {
  if (nodes.length === 0) return { positionedNodes: [], edges: [] }

  const nodeMap = new Map(nodes.map((n) => [n.nodeId, n]))
  const depthCache = new Map<string, number>()
  const byDepth = new Map<number, TalentNodeDef[]>()
  let maxDepth = 0

  for (const node of nodes) {
    const depth = resolveNodeDepth(node.nodeId, nodeMap, depthCache, new Set())
    maxDepth = Math.max(maxDepth, depth)
    const bucket = byDepth.get(depth) ?? []
    bucket.push(node)
    byDepth.set(depth, bucket)
  }

  const posMap = new Map<string, PositionedDagNode>()
  const positionedNodes: PositionedDagNode[] = []
  for (const [depth, list] of byDepth.entries()) {
    const yPx = resolveDepthY(depth, maxDepth)
    const span = list.length <= 1 ? 0 : Math.min(360, (list.length - 1) * 165)
    list.forEach((node, idx) => {
      const xPx = list.length <= 1 ? DAG_VIEW_W / 2 : Math.round(DAG_VIEW_W / 2 - span / 2 + (span * idx) / (list.length - 1))
      const entry: PositionedDagNode = {
        node,
        xPx,
        yPx,
        leftPct: Number(((xPx / DAG_VIEW_W) * 100).toFixed(2)),
        topPct: Number(((yPx / DAG_VIEW_H) * 100).toFixed(2)),
        depth,
      }
      posMap.set(node.nodeId, entry)
      positionedNodes.push(entry)
    })
  }

  const edges: DagEdgePath[] = []
  for (const child of positionedNodes) {
    child.node.prerequisiteNodeIds.forEach((parentId, idx) => {
      const parent = posMap.get(parentId)
      if (!parent) return
      edges.push({
        key: `${parentId}->${child.node.nodeId}`,
        fromNodeId: parentId,
        toNodeId: child.node.nodeId,
        fromX: parent.xPx,
        fromY: parent.yPx,
        toX: child.xPx,
        toY: child.yPx,
        pathD: createEdgePathString(parent, child, idx),
      })
    })
  }
  return { positionedNodes, edges }
}

const STAT_DISPLAY_ORDER = [
  'maxHp',
  'maxMp',
  'tiLi',
  'genGu',
  'neiLi',
  'shenFa',
  'zhiJue',
  'jingJue',
  'wuXing',
  'fuYuan',
] as const

const PCT_STAT_DISPLAY_ORDER = [
  'attackSpeedPct',
  'allDamageBonusPct',
  'damageTakenReductionPct',
  'mpCostReductionRate',
  'armorPenRate',
  'multiHitRate',
  'leechRate',
] as const

export interface DeckStatRow {
  readonly key: string
  readonly formattedValue: string
}

export interface DeckAggregatedRegenContext {
  readonly maxHp?: number
  readonly maxMp?: number
  readonly healingEffectiveness?: number
  readonly flatHpRegenPerTick?: number
  readonly flatMpRegenPerTick?: number
  readonly regenHpTurnPct?: number
  readonly regenMpTurnPct?: number
  readonly pianxiangResonance?: {
    readonly regenHpPerTurn?: number
    readonly regenMpPerTurn?: number
  }
}

export const XINFA_STAT_ROW_LABEL_FALLBACKS: Readonly<Record<string, string>> = {
  regenHpPer2s: 'Hồi Khí Huyết / 2s',
  regenMpPer2s: 'Hồi Nội Lực / 2s',
}

export function buildDeckAggregatedRows(
  flatStats: Readonly<Record<string, number>>,
  pctStats: Readonly<Record<string, number>>,
  chuThienPerSec: number,
  assembled?: DeckAggregatedRegenContext | null,
): readonly DeckStatRow[] {
  const rows: DeckStatRow[] = []
  for (const key of STAT_DISPLAY_ORDER) {
    const val = flatStats[key] ?? 0
    if (Math.abs(val) < 0.05 && key !== 'maxHp' && key !== 'maxMp') continue
    const rounded = Math.abs(val - Math.round(val)) < 0.05 ? Math.round(val) : Number(val.toFixed(1))
    rows.push({ key, formattedValue: `+${rounded}` })
  }
  for (const key of PCT_STAT_DISPLAY_ORDER) {
    const val = pctStats[key] ?? 0
    if (Math.abs(val) < 0.001) continue
    rows.push({ key, formattedValue: `+${(val * 100).toFixed(1)}%` })
  }
  const regen = computePeriodicTurnRegenPreview(
    assembled ?? {
      maxHp: flatStats['maxHp'] ?? 0,
      maxMp: flatStats['maxMp'] ?? 0,
      flatHpRegenPerTick: flatStats['flatHpRegenPerTick'] ?? 0,
      flatMpRegenPerTick: flatStats['flatMpRegenPerTick'] ?? 0,
      regenHpTurnPct: pctStats['regenHpTurnPct'] ?? 0,
      regenMpTurnPct: pctStats['regenMpTurnPct'] ?? 0,
    },
  )
  rows.push({ key: 'regenHpPer2s', formattedValue: `+${regen.hpHealed}/2s` })
  rows.push({ key: 'regenMpPer2s', formattedValue: `+${regen.mpRestored}/2s` })
  rows.push({ key: 'chuThien', formattedValue: `+${chuThienPerSec.toFixed(2)}/s` })
  return rows
}
