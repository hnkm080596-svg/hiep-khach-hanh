// Pure visual mapping, condition formatting, and 5-tier mastery previews for Tab 2 Tam Phap skill tree.
// Mirrors E:\tutienidle SkillPaperTree + SkillPaperNode frame/groove contracts using local wuxia-ui assets.

import type { WuxiaTooltipLine, WuxiaTooltipPayload, WuxiaTooltipResourceRow } from '@/composables/useTooltip'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { Layer0BaseStats, Layer0WeaponMasteries } from '@/core/stats/CompactRealmCaps'
import {
  meetsTalentNodeCondition,
  type NodeConditionCheckContext,
} from '@/core/xinfa/TalentGraph'
import {
  computeXinfaNodeLevelMultiplier,
  getMartialSkillMasteryTier,
  getSkillCastThresholds,
  getXinfaMasteryTier,
  MARTIAL_SKILL_MASTERY_TIERS,
  requiredCastsForSkillLevel,
  XINFA_MASTERY_TIERS,
  type ManualCategory,
  type TalentNodeDef,
  type XinfaLearningJob,
  type XinfaScrollDef,
} from '@/core/xinfa/XinfaContracts'
import { resolveStaticV3MartialSkill } from '@/data/xinfa/v3MartialSkillsCatalog'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { buildCombinedSharedPassivesMap } from '@/core/xinfa/V3SkillAndPassiveRegistry'
import type { SharedPassiveModifierDef } from '@/data/xinfa/sharedPassivesV3'

let cachedCombinedPassivesMap: ReadonlyMap<string, SharedPassiveModifierDef> | null = null
export function getCombinedSharedPassivesMap(): ReadonlyMap<string, SharedPassiveModifierDef> {
  if (!cachedCombinedPassivesMap) {
    cachedCombinedPassivesMap = buildCombinedSharedPassivesMap(createDefaultMartialSectRegistry())
  }
  return cachedCombinedPassivesMap
}
import { getRootNodeForScroll } from '@/data/xinfa/xinfaCatalogV3'
import {
  CANONICAL_BESPOKE_PASSIVE_IDS,
  resolveBespokeSkillIconName,
  resolveTalentAttrNodeIconKey,
  WUXIA_VO_HOC_SEAL,
  wuxiaPassiveIconUrl,
  wuxiaSealIconUrl,
  wuxiaSkillIconUrl,
  wuxiaTalentNodeIconUrl,
  wuxiaXinfaBookUrl,
} from '@/ui/wuxiaChrome'
import {
  computeLearningJobProgress,
  MARTIAL_SKILL_TIER_FALLBACKS,
  previewNodeLearning,
  XINFA_MASTERY_TIER_FALLBACKS,
} from './tamPhapViewModel'

export type NodeFrameKind = 'parent' | 'main' | 'sub' | 'passive' | 'keystone'

export const NODE_ICON_FIT: Readonly<Record<NodeFrameKind, number>> = {
  parent: 59,
  sub: 66,
  main: 57,
  keystone: 60,
  passive: 65,
}

export const NODE_GROOVE_R: Readonly<Record<NodeFrameKind, number>> = {
  parent: 29.1,
  main: 28.3,
  keystone: 30.5,
  sub: 33.3,
  passive: 35.4,
}

export interface TamPhapNodeVisual {
  readonly frameKind: NodeFrameKind
  readonly iconUrl: string
}

export interface NodeConditionLine {
  readonly key: string
  readonly text: string
  readonly met: boolean
}

function resolveSkillNodeIcon(node: TalentNodeDef, scroll: XinfaScrollDef): string {
  const bespoke = resolveBespokeSkillIconName(node.unlocksSkillId)
  if (bespoke) return wuxiaSkillIconUrl(bespoke)
  switch (node.skillWeaponLock) {
    case 'kiem': return wuxiaSkillIconUrl('sword_slash')
    case 'dao': return wuxiaSkillIconUrl('blade_cleave')
    case 'con': return wuxiaSealIconUrl('weapon-con')
    case 'amkhi': return wuxiaSealIconUrl('weapon-amkhi')
    case 'amluat': return wuxiaSkillIconUrl('music_wave')
    case 'quyen':
      return scroll.primaryPianxiang === 'yin' || scroll.primaryPianxiang === 'du'
        ? wuxiaSkillIconUrl('poison_palm')
        : wuxiaSkillIconUrl('fist_basic')
    default: return wuxiaSkillIconUrl('fist_burst')
  }
}

function resolveAttrNodeIcon(node: TalentNodeDef): string {
  return wuxiaTalentNodeIconUrl(
    resolveTalentAttrNodeIconKey({
      flatStats: node.flatStats,
      pctStats: node.pctStats,
      pianXiangBonus: node.pianXiangBonus,
    }),
  )
}

function resolvePassiveNodeIcon(node: TalentNodeDef, scroll: XinfaScrollDef): string {
  if (node.unlocksPassiveId && CANONICAL_BESPOKE_PASSIVE_IDS.has(node.unlocksPassiveId)) {
    return wuxiaPassiveIconUrl(node.unlocksPassiveId)
  }
  return wuxiaSealIconUrl(`pianxiang-${scroll.primaryPianxiang}`)
}

export function resolveTamPhapNodeVisual(
  node: TalentNodeDef,
  scroll: XinfaScrollDef,
  depth: number,
): TamPhapNodeVisual {
  const frameKind: NodeFrameKind =
    depth === 0
      ? 'parent'
      : node.type === 1
        ? 'main'
        : node.type === 2
          ? 'sub'
          : node.type === 3
            ? 'passive'
            : 'keystone'

  let iconUrl: string
  if (depth === 0 || node.isRoot || node.type === 4) {
    iconUrl = wuxiaXinfaBookUrl(scroll.primaryPianxiang, scroll.scrollId)
  } else if (node.type === 1) {
    iconUrl = resolveSkillNodeIcon(node, scroll)
  } else if (node.type === 2) {
    iconUrl = resolveAttrNodeIcon(node)
  } else if (node.type === 3) {
    iconUrl = resolvePassiveNodeIcon(node, scroll)
  } else {
    iconUrl = wuxiaSkillIconUrl('ultimate_seal')
  }

  return { frameKind, iconUrl }
}

type TranslatorFn = (key: string, params?: Record<string, string | number>) => string

export function trWithFallback(
  tr: TranslatorFn,
  te: ((key: string) => boolean) | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  return te?.(key) ? tr(key, params) : fallback
}

export function resolveTalentPassiveScopeLabel(
  mainOnly: boolean,
  tr: TranslatorFn,
  te?: (key: string) => boolean,
): string {
  return mainOnly
    ? trWithFallback(tr, te, 'v3.xinfa.ui.autoPassiveMainOnlyScope', 'Chỉ kích hoạt ở Ô Chủ')
    : trWithFallback(tr, te, 'v3.xinfa.ui.autoPassiveMainAndSubScope', 'Ô Chủ (100%) & Ô Phụ')
}

export function buildTamPhapConditionLines(input: {
  readonly node: TalentNodeDef
  readonly scroll: XinfaScrollDef
  readonly nodeLevels: Readonly<Record<string, number>>
  readonly ctx: NodeConditionCheckContext
  readonly tr: TranslatorFn
}): readonly NodeConditionLine[] {
  const lines: NodeConditionLine[] = []
  const nodeById = new Map(input.scroll.nodes.map((n) => [n.nodeId, n]))

  for (const prereqId of input.node.prerequisiteNodeIds) {
    const parent = nodeById.get(prereqId)
    const label = parent ? input.tr(parent.nameKey) : prereqId
    lines.push({
      key: `prereq-${prereqId}`,
      text: input.tr('v3.xinfa.ui.prereqCondition', { name: label }),
      met: (input.nodeLevels[prereqId] ?? 0) >= 1,
    })
  }

  const cond = input.node.condition
  if (!cond) return lines

  appendMinimumConditions(lines, 'stat', cond.minLayer0Stat, input.ctx.layer0BaseStats, 'v3.stats', input.tr)
  appendMinimumConditions(lines, 'weapon', cond.minWeaponMastery, input.ctx.layer0WeaponMasteries, 'v3.weapons', input.tr)
  appendMinimumConditions(lines, 'art', cond.minSixArt, input.ctx.sixArts, 'homestead.sixArtsNames', input.tr)

  return lines
}

function appendMinimumConditions(
  out: NodeConditionLine[],
  prefix: string,
  requirements: Readonly<Record<string, number | undefined>> | undefined,
  actuals: Readonly<Record<string, number | undefined>> | undefined,
  labelPrefix: string,
  tr: TranslatorFn,
): void {
  if (!requirements) return
  for (const [key, minVal] of Object.entries(requirements)) {
    if (typeof minVal !== 'number') continue
    const current = actuals?.[key] ?? 0
    out.push({
      key: `${prefix}-${key}`,
      text: tr('v3.xinfa.ui.statCondition', { stat: tr(`${labelPrefix}.${key}`), val: minVal }),
      met: current >= minVal,
    })
  }
}

export type TamPhapNodeStatus = 'learned' | 'partial' | 'learning' | 'available' | 'locked'
export type TamPhapEdgeStatus = 'learned' | 'learning' | 'available' | 'locked'

export interface SkillCastGateStatus {
  readonly skillId: string
  readonly required: number
  readonly current: number
  readonly met: boolean
}

export function resolveSkillCastGate(
  node: TalentNodeDef | null,
  currentLevel: number,
  skillCastCountsById?: Readonly<Record<string, number>>,
): SkillCastGateStatus | null {
  if (!node || node.type !== 1 || !node.unlocksSkillId) return null
  if (currentLevel < 1 || currentLevel >= node.maxLevel) return null
  const nextLevel = currentLevel + 1
  const required = requiredCastsForSkillLevel(node.unlocksSkillId, nextLevel)
  const current = Math.max(0, Math.floor(skillCastCountsById?.[node.unlocksSkillId] ?? 0))
  return { skillId: node.unlocksSkillId, required, current, met: current >= required }
}

export function formatTamPhapNodeStatusLabel(
  status: TamPhapNodeStatus,
  tr: TranslatorFn,
  te?: (key: string) => boolean,
): string {
  const map: Record<TamPhapNodeStatus, { readonly key: string; readonly fallback: string }> = {
    locked: { key: 'v3.xinfa.ui.statusLocked', fallback: 'Chưa Mở' },
    available: { key: 'v3.xinfa.ui.statusUnmastered', fallback: 'Chưa Thông Thạo' },
    learning: { key: 'v3.xinfa.ui.statusStudying', fallback: 'Đang Tu Luyện' },
    partial: { key: 'v3.xinfa.ui.statusPartial', fallback: 'Đã Nhập Môn' },
    learned: { key: 'v3.xinfa.ui.statusMastered', fallback: 'Đã Thông Thạo' },
  }
  const entry = map[status]
  return trWithFallback(tr, te, entry.key, entry.fallback)
}

export function buildTamPhapConditionCtx(
  v3Contracts: V3OwnerUiContractsBundle,
): NodeConditionCheckContext {
  const assembled = v3Contracts.unitStats.assembled
  const summary = v3Contracts.unitStats.layer0Summary as
    | { readonly layer0BaseStats?: Layer0BaseStats; readonly layer0WeaponMasteries?: Layer0WeaponMasteries }
    | null
    | undefined
  const sixArtsRaw = v3Contracts.sixArtsHomestead?.sixArts as
    | Readonly<Record<string, { readonly score?: number }>>
    | undefined
  const sixArts: Record<string, number> = {}
  if (sixArtsRaw) {
    for (const [k, v] of Object.entries(sixArtsRaw)) {
      if (typeof v?.score === 'number') sixArts[k] = v.score
    }
  }
  return {
    layer0BaseStats: summary?.layer0BaseStats ?? {
      tiLi: assembled.tiLi,
      shenFa: assembled.shenFa,
      genGu: assembled.genGu,
      neiLi: assembled.neiLi,
      zhiJue: assembled.zhiJue,
      jingJue: assembled.jingJue,
      wuXing: assembled.wuXing,
      fuYuan: assembled.fuYuan,
    },
    layer0WeaponMasteries: summary?.layer0WeaponMasteries ?? assembled.weaponMasteries,
    sixArts,
  }
}

export function resolveTamPhapNodeStatus(input: {
  readonly node: TalentNodeDef
  readonly scrollId: string
  readonly nodeLevels: Readonly<Record<string, number>>
  readonly activeLearningJobs: readonly XinfaLearningJob[]
  readonly ctx: NodeConditionCheckContext
}): TamPhapNodeStatus {
  const currentLevel = input.nodeLevels[input.node.nodeId] ?? 0
  if (currentLevel >= input.node.maxLevel) return 'learned'
  if (input.activeLearningJobs.some((j) => j.scrollId === input.scrollId && j.nodeId === input.node.nodeId)) {
    return 'learning'
  }
  if (currentLevel >= 1) return 'partial'
  const prereqsOk = input.node.prerequisiteNodeIds.every((p) => (input.nodeLevels[p] ?? 0) >= 1)
  return prereqsOk && meetsTalentNodeCondition(input.node.condition, input.ctx) ? 'available' : 'locked'
}

export function resolveTamPhapEdgeState(input: {
  readonly fromNodeId: string
  readonly toNodeId: string
  readonly scrollId: string
  readonly nodeLevels: Readonly<Record<string, number>>
  readonly activeLearningJobs: readonly XinfaLearningJob[]
}): TamPhapEdgeStatus {
  const fromUnlocked = (input.nodeLevels[input.fromNodeId] ?? 0) >= 1
  const toUnlocked = (input.nodeLevels[input.toNodeId] ?? 0) >= 1
  if (fromUnlocked && toUnlocked) return 'learned'
  if (input.activeLearningJobs.some((j) => j.scrollId === input.scrollId && j.nodeId === input.toNodeId)) {
    return 'learning'
  }
  return fromUnlocked ? 'available' : 'locked'
}

export function resolveTamPhapStartBlockedReason(input: {
  readonly node: TalentNodeDef | null
  readonly scroll: XinfaScrollDef
  readonly isOwned: boolean
  readonly isSectBlocked: boolean
  readonly nodeLevels: Readonly<Record<string, number>>
  readonly ctx: NodeConditionCheckContext
  readonly activeJobsCount: number
  readonly maxParallelLearningSlots: number
  readonly effectiveWuXing: number
  readonly wuXingDiscountRate: number
  readonly insightCurrent: number
  readonly combatExpCurrent?: number
  readonly skillCastCountsById?: Readonly<Record<string, number>>
  readonly tr: TranslatorFn
  readonly te?: (key: string) => boolean
}): string | null {
  const { node, tr, te } = input
  if (!node) return null
  const curLevel = input.nodeLevels[node.nodeId] ?? 0
  if (curLevel >= node.maxLevel) return null
  if (!input.isOwned) return tr('v3.xinfa.ui.notOwnedBadge')
  if (input.isSectBlocked) {
    return tr('v3.xinfa.ui.sectLockedBadge', { sect: tr(`sects.${input.scroll.requiredAffiliation}.name`) })
  }
  if (!node.prerequisiteNodeIds.every((p) => (input.nodeLevels[p] ?? 0) >= 1)) return tr('v3.xinfa.ui.prereqUnmetNote')
  if (!node.isRoot && node.maxLevel > 1) {
    const rootNode = getRootNodeForScroll(input.scroll)
    const rootLevel = rootNode ? (input.nodeLevels[rootNode.nodeId] ?? 0) : 0
    if (curLevel >= rootLevel) {
      return tr('v3.xinfa.ui.errors.requires_higher_xinfa_level', { required: curLevel + 1 })
    }
  }
  if (!meetsTalentNodeCondition(node.condition, input.ctx)) return tr('v3.xinfa.ui.conditionUnmetNote')
  if (input.activeJobsCount >= input.maxParallelLearningSlots) {
    return tr('v3.xinfa.ui.slotBusyNote', { used: input.activeJobsCount, max: input.maxParallelLearningSlots })
  }
  const castGate = resolveSkillCastGate(node, curLevel, input.skillCastCountsById)
  if (castGate && !castGate.met) {
    return trWithFallback(
      tr,
      te,
      'v3.xinfa.ui.errors.insufficient_skill_casts',
      `Cần thi triển chiêu thức này trong giao tranh ${castGate.current}/${castGate.required} lần để lĩnh ngộ bậc kế tiếp.`,
      { required: castGate.required, current: castGate.current },
    )
  }
  const preview = previewNodeLearning(
    node,
    input.effectiveWuXing,
    input.wuXingDiscountRate,
    curLevel + 1,
    input.scroll.tier,
  )
  if (input.insightCurrent < preview.cost) return tr('v3.xinfa.ui.errors.insufficient_insight')
  if (preview.combatExpCost > 0 && (input.combatExpCurrent ?? 0) < preview.combatExpCost) {
    return tr('v3.xinfa.ui.errors.insufficient_combat_exp')
  }
  return null
}

export function formatTamPhapNodeSubText(input: {
  readonly node: TalentNodeDef
  readonly scrollTier?: number
  readonly currentLevel: number
  readonly status: TamPhapNodeStatus
  readonly activeJob: XinfaLearningJob | null
  readonly effectiveWuXing: number
  readonly wuXingDiscountRate: number
  readonly nowMs: number
  readonly sepDot: string
  readonly tr: TranslatorFn
  readonly te?: (key: string) => boolean
}): string {
  if (input.status === 'learning' && input.activeJob) {
    return `${computeLearningJobProgress(input.activeJob, input.nowMs).progressPct}%`
  }
  if (input.status !== 'available') {
    return formatTamPhapNodeStatusLabel(input.status, input.tr, input.te)
  }
  const preview = previewNodeLearning(
    input.node,
    input.effectiveWuXing,
    input.wuXingDiscountRate,
    input.currentLevel + 1,
    input.scrollTier ?? 1,
  )
  return input.tr('v3.xinfa.ui.insightUnit', { amount: preview.cost })
}

function pushTooltipRecordLines(
  lines: WuxiaTooltipLine[],
  record: Readonly<Record<string, number | undefined>> | undefined,
  format: (k: string, v: number) => string,
  isLiteral?: (k: string) => boolean,
): void {
  if (!record) return
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === 'number' && v !== 0) {
      lines.push({ text: format(k, v), ...(isLiteral?.(k) ? { literal: true } : {}) })
    }
  }
}

export function buildTamPhapNodeTooltipLines(input: {
  readonly node: TalentNodeDef
  readonly manualCategory?: ManualCategory
  readonly currentLevel?: number
  readonly skillCastCountsById?: Readonly<Record<string, number>>
  readonly tr: TranslatorFn
  readonly te: (key: string) => boolean
}): readonly WuxiaTooltipLine[] {
  const curLevel = input.currentLevel ?? 0
  const lines: WuxiaTooltipLine[] = []
  const isHeartRoot = Boolean(input.node.isRoot && input.manualCategory !== 'martial_skill')
  if (input.node.type === 2 && !isHeartRoot && input.node.maxLevel > 1) {
    lines.push({ text: input.tr('v3.xinfa.ui.nodeLevelLine', { level: curLevel, max: input.node.maxLevel }) })
  }
  const activeMult = curLevel >= 1 ? computeXinfaNodeLevelMultiplier(curLevel) : 1
  if (input.node.unlocksSkillId) {
    const k = `skills.${input.node.unlocksSkillId}.name`
    lines.push({ text: input.te(k) ? input.tr(k) : input.node.unlocksSkillId, literal: true })
    const castGate = resolveSkillCastGate(input.node, curLevel, input.skillCastCountsById)
    if (castGate && !castGate.met) {
      lines.push({
        text: trWithFallback(
          input.tr,
          input.te,
          'v3.xinfa.ui.castGateCompact',
          `Thi triển thực chiến: ${castGate.current}/${castGate.required}`,
          { current: castGate.current, required: castGate.required },
        ),
      })
    }
  }
  if (input.node.unlocksPassiveId) {
    const pDef = getCombinedSharedPassivesMap().get(input.node.unlocksPassiveId)
    const scopeLabel = resolveTalentPassiveScopeLabel(Boolean(pDef?.mainOnly), input.tr, input.te)
    lines.push({
      text: trWithFallback(
        input.tr,
        input.te,
        'v3.xinfa.ui.passiveScopeLine',
        `Phạm vi: ${scopeLabel}`,
        { scope: scopeLabel },
      ),
    })
    lines.push({ text: pDef ? input.tr(pDef.nameKey) : input.node.unlocksPassiveId, literal: true })
    if (pDef?.descKey && input.te(pDef.descKey)) {
      lines.push({ text: input.tr(pDef.descKey), literal: true })
    }
  }
  pushTooltipRecordLines(
    lines,
    input.node.flatStats,
    (k, v) => {
      const label = input.tr(`v3.xinfa.ui.statRows.${k}`)
      const display = k === 'neiLi' && label === 'Nội Lực' ? '[[lc:neiLi]]' : label
      return `${display} +${Number((v * activeMult).toFixed(1))}`
    },
    (k) => k === 'maxMp',
  )
  pushTooltipRecordLines(
    lines,
    input.node.pctStats,
    (k, v) =>
      `${input.te(`v3.xinfa.ui.statRows.${k}`) ? input.tr(`v3.xinfa.ui.statRows.${k}`) : k} +${(v * activeMult * 100).toFixed(1)}%`,
    (k) => k === 'maxMp' || k === 'maxMpPct',
  )
  pushTooltipRecordLines(
    lines,
    input.node.pianXiangBonus,
    (px, v) => `${input.tr(`v3.pianxiang.${px}`)} +${Number((v * activeMult).toFixed(1))}`,
  )
  return lines
}

export function buildTamPhapNodeTooltipDesc(input: {
  readonly node: TalentNodeDef
  readonly manualCategory?: ManualCategory
  readonly currentLevel?: number
  readonly skillCastCountsById?: Readonly<Record<string, number>>
  readonly tr: TranslatorFn
  readonly te: (key: string) => boolean
}): string {
  return buildTamPhapNodeTooltipLines(input).map((line) => line.text).join('\n')
}

export function buildTamPhapNodeTooltipPayload(input: {
  readonly node: TalentNodeDef
  readonly manualCategory?: ManualCategory
  readonly scrollTier?: number
  readonly currentLevel: number
  readonly status: TamPhapNodeStatus
  readonly effectiveWuXing: number
  readonly wuXingDiscountRate: number
  readonly insightCurrent: number
  readonly combatExpCurrent?: number
  readonly skillCastCountsById?: Readonly<Record<string, number>>
  readonly tr: TranslatorFn
  readonly te: (key: string) => boolean
}): {
  readonly description: string
  readonly descriptionLines: readonly WuxiaTooltipLine[]
  readonly resources: readonly WuxiaTooltipResourceRow[]
} {
  const descriptionLines: WuxiaTooltipLine[] = [
    ...buildTamPhapNodeTooltipLines({
      node: input.node,
      manualCategory: input.manualCategory,
      currentLevel: input.currentLevel,
      skillCastCountsById: input.skillCastCountsById,
      tr: input.tr,
      te: input.te,
    }),
  ]
  const description = descriptionLines.map((line) => line.text).join('\n')
  if (input.status === 'learned' || input.status === 'learning') {
    return { description, descriptionLines, resources: [] }
  }
  const preview = previewNodeLearning(
    input.node,
    input.effectiveWuXing,
    input.wuXingDiscountRate,
    input.currentLevel + 1,
    input.scrollTier ?? 1,
  )
  const resources: WuxiaTooltipResourceRow[] = [
    {
      label: input.tr('v3.char.insightLabel'),
      have: input.insightCurrent,
      need: preview.cost,
      iconUrl: wuxiaSealIconUrl('tam-dac'),
    },
  ]
  if (preview.combatExpCost > 0) {
    resources.push({
      label: input.tr('hud.combatExpLabel'),
      have: input.combatExpCurrent ?? 0,
      need: preview.combatExpCost,
      iconUrl: wuxiaSealIconUrl(WUXIA_VO_HOC_SEAL),
    })
  }
  return { description, descriptionLines, resources }
}

function resolveInspectorTierBadge(
  kind: 'heart_root' | 'martial_skill',
  currentLevel: number,
  tr: TranslatorFn,
  te: (key: string) => boolean,
): string {
  if (kind === 'heart_root') {
    const tier = getXinfaMasteryTier(currentLevel)
    return tier
      ? trWithFallback(tr, te, tier.nameKey, XINFA_MASTERY_TIER_FALLBACKS[tier.level])
      : trWithFallback(tr, te, 'v3.xinfa.ui.masteryTierZero', 'Chưa Nhập Môn')
  }
  const tier = getMartialSkillMasteryTier(currentLevel)
  return tier
    ? trWithFallback(tr, te, tier.nameKey, MARTIAL_SKILL_TIER_FALLBACKS[tier.level])
    : trWithFallback(tr, te, 'v3.voHoc.masteryTierZero', 'Chưa Luyện Chiêu')
}

function formatInspectorTierRow(input: {
  readonly tierLevel: 1 | 2 | 3 | 4 | 5
  readonly tierName: string
  readonly multiplier: number
  readonly currentLevel: number
  readonly kind: 'heart_root' | 'martial_skill'
  readonly chuThienPerSec: number
  readonly weiLi?: number
  readonly reqCasts: number
  readonly powerLabel: string
  readonly castUnitLabel: string
}): string {
  const mark = input.currentLevel === input.tierLevel ? '●' : input.currentLevel > input.tierLevel ? '✓' : '○'
  const multPct = `${Math.round(input.multiplier * 100)}%`
  if (input.kind === 'heart_root' && input.chuThienPerSec > 0) {
    const rate = (input.chuThienPerSec * input.multiplier).toFixed(2)
    return `${mark} ${input.tierName} (${multPct} · +${rate}/s)`
  }
  if (input.kind === 'martial_skill') {
    const castNote = input.reqCasts > 0 ? ` · ${input.reqCasts} ${input.castUnitLabel}` : ''
    const powerPart =
      typeof input.weiLi === 'number' && input.weiLi > 0
        ? ` · ${input.powerLabel} ${Math.round(input.weiLi * input.multiplier)}`
        : ` · ${multPct}`
    return `${mark} ${input.tierName}${powerPart}${castNote}`
  }
  return `${mark} ${input.tierName} (${multPct})`
}

export function buildInspectorTierMedalTooltip(input: {
  readonly scroll: XinfaScrollDef
  readonly node: TalentNodeDef
  readonly kind: 'heart_root' | 'martial_skill'
  readonly currentLevel: number
  readonly tr: TranslatorFn
  readonly te: (key: string) => boolean
}): WuxiaTooltipPayload {
  const { scroll, node, kind, currentLevel, tr, te } = input
  const tiers = kind === 'heart_root' ? XINFA_MASTERY_TIERS : MARTIAL_SKILL_MASTERY_TIERS
  const fallbacks = kind === 'heart_root' ? XINFA_MASTERY_TIER_FALLBACKS : MARTIAL_SKILL_TIER_FALLBACKS
  const skillId = node.unlocksSkillId ?? ''
  const skillEntry = skillId ? resolveStaticV3MartialSkill(skillId) : undefined
  const thresholds = skillId ? getSkillCastThresholds(skillId) : null
  const powerLabel = trWithFallback(tr, te, 'v3.voHoc.powerRatioShort', 'Uy Lực')
  const castUnitLabel = trWithFallback(tr, te, 'v3.voHoc.castUnitShort', 'lần')
  const lines: WuxiaTooltipLine[] = tiers.map((tier) => ({
    text: formatInspectorTierRow({
      tierLevel: tier.level,
      tierName: trWithFallback(tr, te, tier.nameKey, fallbacks[tier.level]),
      multiplier: tier.multiplier,
      currentLevel,
      kind,
      chuThienPerSec: scroll.chuThienPerSec,
      weiLi: skillEntry?.weiLi,
      reqCasts: thresholds ? (thresholds[tier.level - 1] ?? 0) : 0,
      powerLabel,
      castUnitLabel,
    }),
    literal: true,
  }))
  const title = kind === 'heart_root'
    ? trWithFallback(tr, te, 'v3.xinfa.ui.xinfaTierPreviewTitle', 'Cảnh Giới Tâm Pháp')
    : trWithFallback(tr, te, 'v3.voHoc.skillTierPreviewTitle', 'Cảnh Giới Chiêu Thức')
  return {
    title,
    badge: resolveInspectorTierBadge(kind, currentLevel, tr, te),
    descriptionLines: lines,
    maxWidthPx: 400,
  }
}
