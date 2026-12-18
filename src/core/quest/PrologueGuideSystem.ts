// Non-Blocking Chapter 0 Prologue Guide System ("So Nhap Giang Ho", PROLOGUE_01..PROLOGUE_06).
// Evaluates all 6 onboarding milestones independently without ever locking exploration,
// emits Guiding Wind [F] targets, and idempotently validates starter-resource reward claims.

import {
  PROLOGUE_CHAPTER_ID,
  PROLOGUE_MILESTONES,
  PROLOGUE_MILESTONES_BY_ID,
  type PrologueGuideTargetKind,
  type PrologueMilestoneDef,
  type PrologueMilestoneId,
  type PrologueObjectiveKind,
} from '../../data/quests/wuxiaStoryQuests'
import type { V3OwnerUiContractsBundle } from '../contracts/v3UiContracts'
import type { QuestReceiptEntry, WuxiaRewardBundle } from '../contracts/wuxiaContent'

export const PROLOGUE_LOCKS_EXPLORATION = false as const

const BASELINE_STARTER_XINFA_NODE_LEVEL_SUM = 1
const LEGACY_STARTER_XINFA_NODE_LEVEL_SUM = 3
const LEGACY_STARTER_SCROLL_IDS = new Set([
  'starter_tho_nap_thuat',
  'starter_huyen_nguyen_binh_quyet',
  'starter_kim_nhan_thanh_tam',
])
const SECT_GATE_ZONES = new Set(['sect_tung_son_thieu_lam', 'sect_vo_dang'])

export type PrologueStepStatus = 'claimed' | 'ready' | 'active'

export interface PrologueProgressSignals {
  readonly currentZoneId: string
  readonly visitedZoneIds?: readonly string[]
  readonly hasMainHeartMethodEquipped: boolean
  readonly newlyLearnedXinfaNodeCount: number
  readonly hasPlantedAnyPlot: boolean
  readonly hasUsedMusicOrChess: boolean
  readonly hasCompletedAnyIslandActivity?: boolean
  readonly combatExpTotal: number
  readonly enemiesDefeatedCount?: number
  readonly activeSectId: string | null
  readonly dungeonsEnteredCount?: number
  readonly claimedStepIds: readonly string[]
}

export interface EvaluatedPrologueStep {
  readonly def: PrologueMilestoneDef
  readonly status: PrologueStepStatus
  readonly objectiveSatisfied: boolean
  readonly isClaimed: boolean
}

export interface PrologueGuideEvaluation {
  readonly chapterId: typeof PROLOGUE_CHAPTER_ID
  readonly blocksFreeExploration: false
  readonly steps: readonly EvaluatedPrologueStep[]
  readonly completedCount: number
  readonly readyCount: number
  readonly totalCount: number
  readonly progressPct: number
  readonly recommendedNextStep: EvaluatedPrologueStep | null
  readonly isChapterComplete: boolean
}

export interface PrologueGuideAction {
  readonly stepId: PrologueMilestoneId
  readonly targetKind: PrologueGuideTargetKind
  readonly zoneId: string | null
  readonly alternateZoneIds: readonly string[]
  readonly panelId: 'heart_methods' | 'dungeon_bestiary' | 'sect' | null
  readonly guideLabelKey: string
  readonly hotkeyHint: '[F]'
}

export interface PrologueClaimOutcome {
  readonly ok: boolean
  readonly reason?:
    | 'unknown_prologue_step'
    | 'prologue_step_already_claimed'
    | 'prologue_step_not_ready'
  readonly stepId: string
  readonly rewards?: WuxiaRewardBundle
  readonly claimedAtMs?: number
}

function hasVisitedZone(signals: PrologueProgressSignals, zoneId: string): boolean {
  if (signals.currentZoneId === zoneId) return true
  return Boolean(signals.visitedZoneIds?.includes(zoneId))
}

function isObjectiveSatisfied(
  kind: PrologueObjectiveKind,
  signals: PrologueProgressSignals,
): boolean {
  switch (kind) {
    case 'equip_main_xinfa':
      return signals.hasMainHeartMethodEquipped
    case 'homestead_activity':
      return (
        signals.hasPlantedAnyPlot ||
        signals.hasUsedMusicOrChess ||
        Boolean(signals.hasCompletedAnyIslandActivity)
      )
    case 'visit_gia_hung':
      return hasVisitedZone(signals, 'town_gia_hung')
    case 'first_combat_victory':
      return signals.combatExpTotal > 0 || (signals.enemiesDefeatedCount ?? 0) > 0
    case 'unlock_xinfa_node':
      return signals.newlyLearnedXinfaNodeCount >= 1
    case 'choose_jianghu_path': {
      const visitedSectGate =
        SECT_GATE_ZONES.has(signals.currentZoneId) ||
        Boolean(signals.visitedZoneIds?.some((zone) => SECT_GATE_ZONES.has(zone)))
      return (
        visitedSectGate ||
        signals.activeSectId !== null ||
        (signals.dungeonsEnteredCount ?? 0) > 0
      )
    }
  }
}

export function evaluatePrologueMilestones(
  signals: PrologueProgressSignals,
): PrologueGuideEvaluation {
  const claimedSet = new Set(signals.claimedStepIds)
  const steps: EvaluatedPrologueStep[] = PROLOGUE_MILESTONES.map((def) => {
    const isClaimed = claimedSet.has(def.stepId)
    const objectiveSatisfied = isClaimed || isObjectiveSatisfied(def.objectiveKind, signals)
    const status: PrologueStepStatus = isClaimed
      ? 'claimed'
      : objectiveSatisfied
        ? 'ready'
        : 'active'
    return { def, status, objectiveSatisfied, isClaimed }
  })

  const completedCount = steps.filter((step) => step.isClaimed).length
  const readyCount = steps.filter((step) => step.status === 'ready').length
  const totalCount = steps.length
  const progressPct = Math.round((completedCount / Math.max(1, totalCount)) * 100)
  const recommendedNextStep =
    steps.find((step) => step.status === 'ready') ??
    steps.find((step) => step.status === 'active') ??
    null

  return {
    chapterId: PROLOGUE_CHAPTER_ID,
    blocksFreeExploration: PROLOGUE_LOCKS_EXPLORATION,
    steps,
    completedCount,
    readyCount,
    totalCount,
    progressPct,
    recommendedNextStep,
    isChapterComplete: completedCount === totalCount,
  }
}

export function claimPrologueMilestone(input: {
  readonly stepId: string
  readonly signals: PrologueProgressSignals
  readonly nowMs: number
  readonly receipts?: Record<string, QuestReceiptEntry>
  readonly onApplyRewards?: (rewards: WuxiaRewardBundle) => void
}): PrologueClaimOutcome {
  const def = PROLOGUE_MILESTONES_BY_ID.get(input.stepId)
  if (!def) {
    return { ok: false, reason: 'unknown_prologue_step', stepId: input.stepId }
  }

  const alreadyInSignals = input.signals.claimedStepIds.includes(def.stepId)
  const alreadyInReceipts = Boolean(input.receipts?.[def.stepId])
  if (alreadyInSignals || alreadyInReceipts) {
    return { ok: false, reason: 'prologue_step_already_claimed', stepId: def.stepId }
  }

  if (!isObjectiveSatisfied(def.objectiveKind, input.signals)) {
    return { ok: false, reason: 'prologue_step_not_ready', stepId: def.stepId }
  }

  const claimedAtMs = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  if (input.receipts) {
    input.receipts[def.stepId] = { claimedAtMs }
  }
  input.onApplyRewards?.(def.rewards)
  return {
    ok: true,
    stepId: def.stepId,
    rewards: def.rewards,
    claimedAtMs,
  }
}

export function resolvePrologueGuideAction(
  stepId: PrologueMilestoneId,
): PrologueGuideAction | null {
  const def = PROLOGUE_MILESTONES_BY_ID.get(stepId)
  if (!def) return null
  return {
    stepId: def.stepId,
    targetKind: def.guideTargetKind,
    zoneId: def.guideZoneId,
    alternateZoneIds: [...(def.alternateGuideZoneIds ?? [])],
    panelId: def.guidePanelId ?? null,
    guideLabelKey: def.guideLabelKey,
    hotkeyHint: '[F]',
  }
}

function sumPositiveNodeLevels(rawLevels: unknown): number {
  if (!rawLevels || typeof rawLevels !== 'object' || Array.isArray(rawLevels)) return 0
  let sum = 0
  for (const lv of Object.values(rawLevels as Record<string, unknown>)) {
    if (typeof lv === 'number' && Number.isFinite(lv) && lv > 0) {
      sum += Math.trunc(lv)
    }
  }
  return sum
}

function hasScrollPaidInvestment(graphObj: Record<string, unknown>): boolean {
  const paidInsight = typeof graphObj.netPaidInsight === 'number' ? graphObj.netPaidInsight : 0
  const paidCombat = typeof graphObj.netPaidCombatExp === 'number' ? graphObj.netPaidCombatExp : 0
  return paidInsight > 0 || paidCombat > 0
}

function countNewlyLearnedXinfaNodes(
  xinfaContract: Readonly<Record<string, unknown>> | null | undefined,
): number {
  const graphs = xinfaContract?.scrollGraphsById
  if (!graphs || typeof graphs !== 'object' || Array.isArray(graphs)) return 0

  let totalLevelSum = 0
  let investedScrollCount = 0
  let hasLegacyStarterScroll = false
  for (const [scrollId, rawGraph] of Object.entries(graphs as Record<string, unknown>)) {
    if (LEGACY_STARTER_SCROLL_IDS.has(scrollId)) hasLegacyStarterScroll = true
    if (!rawGraph || typeof rawGraph !== 'object' || Array.isArray(rawGraph)) continue
    const graphObj = rawGraph as Record<string, unknown>
    if (hasScrollPaidInvestment(graphObj)) investedScrollCount += 1
    totalLevelSum += sumPositiveNodeLevels(graphObj.nodeLevels)
  }

  const baseline = hasLegacyStarterScroll
    ? LEGACY_STARTER_XINFA_NODE_LEVEL_SUM
    : BASELINE_STARTER_XINFA_NODE_LEVEL_SUM
  const beyondBaseline = Math.max(0, totalLevelSum - baseline)
  return Math.max(beyondBaseline, investedScrollCount)
}

function detectHomesteadActivity(
  homesteadContract: Readonly<Record<string, unknown>> | null | undefined,
): {
  readonly hasPlantedAnyPlot: boolean
  readonly hasUsedMusicOrChess: boolean
  readonly hasCompletedAnyIslandActivity: boolean
} {
  if (!homesteadContract) {
    return {
      hasPlantedAnyPlot: false,
      hasUsedMusicOrChess: false,
      hasCompletedAnyIslandActivity: false,
    }
  }
  const plots = Array.isArray(homesteadContract.plots) ? homesteadContract.plots : []
  const hasPlantedAnyPlot = plots.some((entry) => {
    if (!entry || typeof entry !== 'object') return false
    const crop = (entry as Record<string, unknown>).cropId
    return typeof crop === 'string' && crop.length > 0
  })

  const pavilion = homesteadContract.musicChessPavilion as Record<string, unknown> | undefined
  const camUsed = typeof pavilion?.camDaiNextAvailableAtMs === 'number' && pavilion.camDaiNextAvailableAtMs > 0
  const kyUsed = typeof pavilion?.kyBanNextAvailableAtMs === 'number' && pavilion.kyBanNextAvailableAtMs > 0
  const activeSong = typeof pavilion?.activeSongBuffId === 'string' && pavilion.activeSongBuffId.length > 0
  const solvedCount = Array.isArray(pavilion?.solvedSteleIds) ? pavilion.solvedSteleIds.length : 0

  const sixArts = homesteadContract.sixArts as Record<string, Record<string, unknown>> | undefined
  const camExp = typeof sixArts?.cam_nghe?.exp === 'number' ? sixArts.cam_nghe.exp : 0
  const kyExp = typeof sixArts?.ky_nghe?.exp === 'number' ? sixArts.ky_nghe.exp : 0
  const hasAnySixArtProgress = Boolean(
    sixArts &&
      Object.values(sixArts).some((art) => {
        if (!art || typeof art !== 'object') return false
        const exp = typeof art.exp === 'number' ? art.exp : 0
        const level = typeof art.level === 'number' ? art.level : 0
        const score = typeof art.score === 'number' ? art.score : 0
        return exp > 0 || level > 0 || score > 0
      }),
  )
  const gardenRuns = typeof homesteadContract.dailyGardenRunCount === 'number' ? homesteadContract.dailyGardenRunCount : 0
  const miningRuns = typeof homesteadContract.dailyMiningRunCount === 'number' ? homesteadContract.dailyMiningRunCount : 0
  const hasLiveOrPastActivity =
    Boolean(homesteadContract.hasCompletedHomesteadActivity) ||
    homesteadContract.activeIslandActivity != null ||
    homesteadContract.lastIslandActivityOutcome != null

  return {
    hasPlantedAnyPlot,
    hasUsedMusicOrChess: camUsed || kyUsed || activeSong || solvedCount > 0 || camExp > 0 || kyExp > 0,
    hasCompletedAnyIslandActivity: hasAnySixArtProgress || gardenRuns > 0 || miningRuns > 0 || hasLiveOrPastActivity,
  }
}

export function extractPrologueSignalsFromUiState(input: {
  readonly currentZoneId: string
  readonly visitedZoneIds?: readonly string[]
  readonly activeSectId: string | null
  readonly v3Contracts?: V3OwnerUiContractsBundle | null
  readonly questReceipts?: Readonly<Record<string, QuestReceiptEntry>>
  readonly localClaimedStepIds?: readonly string[]
  readonly dungeonsEnteredCount?: number
  readonly enemiesDefeatedCount?: number
}): PrologueProgressSignals {
  const xinfa = input.v3Contracts?.xinfaAndSkillBar ?? null
  const mainScroll = xinfa?.mainScrollId
  const hasMainHeartMethodEquipped = typeof mainScroll === 'string' && mainScroll.length > 0
  const newlyLearnedXinfaNodeCount = countNewlyLearnedXinfaNodes(xinfa)
  const homestead = detectHomesteadActivity(input.v3Contracts?.sixArtsHomestead ?? null)
  const combatExpTotal = input.v3Contracts?.hudHeaderAndPools.combatExp ?? 0

  const claimedSet = new Set<string>(input.localClaimedStepIds ?? [])
  if (input.questReceipts) {
    for (const stepId of PROLOGUE_MILESTONES_BY_ID.keys()) {
      if (input.questReceipts[stepId]) claimedSet.add(stepId)
    }
  }

  return {
    currentZoneId: input.currentZoneId,
    visitedZoneIds: input.visitedZoneIds,
    hasMainHeartMethodEquipped,
    newlyLearnedXinfaNodeCount,
    hasPlantedAnyPlot: homestead.hasPlantedAnyPlot,
    hasUsedMusicOrChess: homestead.hasUsedMusicOrChess,
    hasCompletedAnyIslandActivity: homestead.hasCompletedAnyIslandActivity,
    combatExpTotal: combatExpTotal,
    enemiesDefeatedCount: input.enemiesDefeatedCount,
    activeSectId: input.activeSectId,
    dungeonsEnteredCount: input.dungeonsEnteredCount,
    claimedStepIds: [...claimedSet],
  }
}

export type { PrologueMilestoneDef, PrologueMilestoneId }
