// Authoritative 5-Tier Wuxia Quest + Rule A13 Modular 6-Pillar Sect Quest manager
// with ProgressReceiptLedger, multi-step tracking, conditional_state, and sect-exit cleanup.

import { routeForProgress } from '../sect/sectQuestRoute'
import { WUXIA_LIVE_QUEST_CATALOG, WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import { DEFAULT_STARTER_OUTFIT_ID, STARTER_OUTFIT_TOKENS, type WuxiaContentSlice } from '../contracts/wuxiaContent'
import { getRealmTierIndex } from '../foundation/realm'
import { createDefaultKyNgoPlayerSlice } from '../ky-ngo/KyNgoContracts'
import { getEquippedProfessionElement } from '../profession/WuXingProfessionSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { SectQuestDef } from '../sect/SectQuestContracts'
import type { SixArtsProgressMap } from '../six-arts/SixArtsSystem'
import { hasQuestReceipt, recordQuestReceipt } from './ProgressReceiptLedger'
import { createDefaultRandomEncounterState } from './RandomEncounterDirector'
import {
  createDefaultRecurringSchedule,
  isRecurringQuestClaimed,
  markRecurringQuestClaimed,
  syncRecurringSchedule,
} from './RecurringSchedule'
import {
  advanceSectQuestStep,
  checkSectQuestAcceptEligibility,
  claimSectQuest,
  getActiveSectQuestGuidance,
  purgeActiveSectQuestsOnExit,
} from './SectQuestEvaluator'
import { applyWuxiaRewards, type RewardApplicationContext } from './WuxiaRewardApplier'

export {
  getActiveSectQuestGuidance,
  purgeActiveSectQuestsOnExit,
}

export function listAvailableSectQuests(input: {
  readonly sectRegistry: MartialSectRegistry
  readonly nowMs: number
  readonly rewardCtx: RewardApplicationContext
  readonly activeSectId: string | null
  readonly sectIdFilter?: string
}): readonly SectQuestDef[] {
  const candidates = input.sectRegistry.listSectQuests(input.sectIdFilter)
  return candidates
    .filter(
      (def) =>
        checkSectQuestAcceptEligibility({
          def,
          nowMs: input.nowMs,
          rewardCtx: input.rewardCtx,
          activeSectId: input.activeSectId,
        }) === null,
    )
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

export function createDefaultWuxiaContentSlice(nowMs = 0): WuxiaContentSlice {
  return {
    questReceipts: {},
    activeQuests: [],
    recurringSchedule: createDefaultRecurringSchedule(nowMs),
    randomEncounters: createDefaultRandomEncounterState(nowMs),
    achievementReceipts: {},
    unlockedTitleIds: [],
    equippedTitleId: null,
    cosmeticGacha: {
      outfitTokens: STARTER_OUTFIT_TOKENS,
      cosmeticSilk: 0,
      totalPulls: 0,
      pitySinceDia: 0,
      pitySinceThien: 0,
      pitySinceTuyetThe: 0,
      ownedOutfitIds: [DEFAULT_STARTER_OUTFIT_ID],
      equippedOutfitId: DEFAULT_STARTER_OUTFIT_ID,
      recentPulls: [],
    },
    kyNgoV1: createDefaultKyNgoPlayerSlice(nowMs),
  }
}

const RECURRING_AUTO_DEFS = WUXIA_LIVE_QUEST_CATALOG.filter(
  (q) => q.tier === 'recurring_daily' || q.tier === 'recurring_weekly',
)

export function ensureActiveRecurringQuests(wuxiaSlice: WuxiaContentSlice, nowMs: number): void {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  syncRecurringSchedule(wuxiaSlice.recurringSchedule, safeNow)
  wuxiaSlice.activeQuests = wuxiaSlice.activeQuests.filter((q) => {
    const def = RECURRING_AUTO_DEFS.find((d) => d.questId === q.questId)
    if (!def) return true
    const tier = def.tier === 'recurring_daily' ? 'recurring_daily' : 'recurring_weekly'
    return !isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, def.questId, tier, safeNow)
  })
  for (const def of RECURRING_AUTO_DEFS) {
    const tier = def.tier === 'recurring_daily' ? 'recurring_daily' : 'recurring_weekly'
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, def.questId, tier, safeNow)) continue
    if (wuxiaSlice.activeQuests.some((a) => a.questId === def.questId)) continue
    wuxiaSlice.activeQuests.push({
      questId: def.questId,
      acceptedAtMs: safeNow,
      progressCount: 0,
      targetCount: def.targetCount,
      readyToClaim: false,
    })
  }
}

export function syncSixArtsQuestProgress(
  wuxiaSlice: WuxiaContentSlice,
  sixArts?: Readonly<SixArtsProgressMap>,
): void {
  if (!sixArts) return
  for (const active of wuxiaSlice.activeQuests) {
    const def = WUXIA_QUESTS_BY_ID.get(active.questId)
    if (!def?.requiredSixArtKey) continue
    const artScore = Math.max(0, Math.floor(sixArts[def.requiredSixArtKey]?.score ?? 0))
    const nextProgress = Math.min(active.targetCount, Math.max(active.progressCount, artScore))
    if (nextProgress !== active.progressCount) {
      active.progressCount = nextProgress
    }
    if (active.progressCount >= active.targetCount) {
      active.readyToClaim = true
    }
  }
}

function checkQuestProfessionRequirement(
  def: NonNullable<ReturnType<typeof WUXIA_QUESTS_BY_ID.get>>,
  rewardCtx: RewardApplicationContext,
): string | null {
  if (def.requiredSixArtKey) {
    if (def.minSixArtScore && def.minSixArtScore > 0) {
      const score = rewardCtx.sixArts?.[def.requiredSixArtKey]?.score ?? 0
      if (score < def.minSixArtScore) return 'matching_profession_required'
    }
    return null
  }
  if (
    def.requiredProfessionElement &&
    getEquippedProfessionElement(rewardCtx.progressionSlice) !== def.requiredProfessionElement
  ) {
    return 'matching_profession_required'
  }
  return null
}

function checkQuestEligibility(input: {
  readonly def: NonNullable<ReturnType<typeof WUXIA_QUESTS_BY_ID.get>>
  readonly nowMs: number
  readonly rewardCtx: RewardApplicationContext
  readonly activeSectId: string | null
}): string | null {
  const { def, nowMs, rewardCtx, activeSectId } = input
  const { wuxiaSlice } = rewardCtx
  const questId = def.questId
  if (wuxiaSlice.activeQuests.some((q) => q.questId === questId)) return 'quest_already_active'
  if (def.tier === 'recurring_daily' || def.tier === 'recurring_weekly') {
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, questId, def.tier, nowMs)) return 'quest_already_claimed'
  } else if (hasQuestReceipt(wuxiaSlice.questReceipts, questId)) {
    return 'quest_already_claimed'
  }
  if (def.prerequisiteQuestIds?.some((pre) => !hasQuestReceipt(wuxiaSlice.questReceipts, pre))) {
    return 'quest_prerequisite_unmet'
  }
  if (def.requiredRealmId && getRealmTierIndex(rewardCtx.playerSlice.realmId) < getRealmTierIndex(def.requiredRealmId)) {
    return 'realm_requirement_unmet'
  }
  if (def.requiredSectId && activeSectId !== def.requiredSectId) return 'sect_requirement_unmet'
  return checkQuestProfessionRequirement(def, rewardCtx)
}

export function acceptWuxiaQuest(input: {
  readonly questId: string
  readonly nowMs: number
  readonly rewardCtx: RewardApplicationContext
  readonly activeSectId: string | null
}): { readonly ok: boolean; readonly reason?: string } {
  const { questId, nowMs, rewardCtx, activeSectId } = input
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const sectDef = rewardCtx.sectRegistry?.findSectQuest(questId)
  if (sectDef) {
    const reject = checkSectQuestAcceptEligibility({ def: sectDef, nowMs: safeNow, rewardCtx, activeSectId })
    if (reject) return { ok: false, reason: reject }
    const firstStep = sectDef.steps[0]
    rewardCtx.wuxiaSlice.activeQuests.push({
      questId,
      acceptedAtMs: safeNow,
      ...(sectDef.priorRoute ? { sectRouteVersion: 2 as const } : {}),
      currentStepIndex: 0,
      stepChoicesByStepId: {},
      progressCount: 0,
      targetCount: Math.max(1, firstStep?.targetCount ?? 1),
      readyToClaim: sectDef.steps.length === 0,
    })
    return { ok: true }
  }

  const def = WUXIA_QUESTS_BY_ID.get(questId)
  if (!def) return { ok: false, reason: 'unknown_quest' }
  const rejectReason = checkQuestEligibility({ def, nowMs, rewardCtx, activeSectId })
  if (rejectReason) return { ok: false, reason: rejectReason }

  const autoReady = Boolean(def.autoCompleteOnAccept)
  const initialSixArtProgress =
    def.requiredSixArtKey && rewardCtx.sixArts
      ? Math.min(def.targetCount, Math.max(0, Math.floor(rewardCtx.sixArts[def.requiredSixArtKey]?.score ?? 0)))
      : 0
  const progressCount = autoReady ? def.targetCount : initialSixArtProgress
  rewardCtx.wuxiaSlice.activeQuests.push({
    questId,
    acceptedAtMs: safeNow,
    progressCount,
    targetCount: def.targetCount,
    readyToClaim: autoReady || progressCount >= def.targetCount,
  })
  return { ok: true }
}

export function selectWuxiaQuestBranch(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly questId: string
  readonly branchId: string
  readonly sectRegistry?: MartialSectRegistry
}): { readonly ok: boolean; readonly reason?: string } {
  const active = input.wuxiaSlice.activeQuests.find((q) => q.questId === input.questId)
  const sectDef = input.sectRegistry?.findSectQuest(input.questId)
  if (active && sectDef) {
    if (active.readyToClaim) return { ok: false, reason: 'quest_already_complete' }
    const { steps } = routeForProgress(sectDef, active)
    const step = steps[Math.min(steps.length - 1, Math.max(0, active.currentStepIndex ?? 0))]
    if (!step?.choices?.some((c) => c.choiceId === input.branchId)) {
      return { ok: false, reason: 'invalid_quest_branch' }
    }
    const recorded = active.stepChoicesByStepId?.[step.stepId]
    if (active.progressCount > 0 && recorded && recorded !== input.branchId) return { ok: false, reason: 'invalid_quest_branch' }
    active.selectedBranchId = input.branchId
    active.stepChoicesByStepId = { ...(active.stepChoicesByStepId ?? {}), [step.stepId]: input.branchId }
    return { ok: true }
  }
  const def = WUXIA_QUESTS_BY_ID.get(input.questId)
  if (!active || !def) return { ok: false, reason: 'quest_not_active' }
  if (!def.branches?.some((b) => b.branchId === input.branchId)) {
    return { ok: false, reason: 'invalid_quest_branch' }
  }
  active.selectedBranchId = input.branchId
  return { ok: true }
}

export function advanceWuxiaQuestProgress(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly questId: string
  readonly delta?: number
  readonly branchId?: string
  readonly sectRegistry?: MartialSectRegistry
  readonly rewardCtx?: RewardApplicationContext
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly readyToClaim?: boolean
  readonly retryNodeId?: string
  readonly currentStepIndex?: number
} {
  const sectDef = (input.sectRegistry ?? input.rewardCtx?.sectRegistry)?.findSectQuest(input.questId)
  if (sectDef) {
    return advanceSectQuestStep({
      wuxiaSlice: input.wuxiaSlice,
      def: sectDef,
      delta: input.delta,
      choiceId: input.branchId,
      rewardCtx: input.rewardCtx,
    })
  }
  const active = input.wuxiaSlice.activeQuests.find((q) => q.questId === input.questId)
  const def = WUXIA_QUESTS_BY_ID.get(input.questId)
  if (!active || !def) return { ok: false, reason: 'quest_not_active' }

  const step = Math.max(0, Math.trunc(input.delta ?? 1))
  active.progressCount = Math.min(active.targetCount, active.progressCount + step)
  if (input.branchId && def.branches?.some((b) => b.branchId === input.branchId)) {
    active.selectedBranchId = input.branchId
  }
  active.readyToClaim = active.progressCount >= active.targetCount
  return { ok: true, readyToClaim: active.readyToClaim }
}

export function claimWuxiaQuest(input: {
  readonly questId: string
  readonly branchId?: string
  readonly currentZoneId: string
  readonly rewardCtx: RewardApplicationContext
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly silverCredited?: number
  readonly duplicateScrollFallbackApplied?: boolean
} {
  const { questId, branchId, currentZoneId, rewardCtx } = input
  const sectDef = rewardCtx.sectRegistry?.findSectQuest(questId)
  if (sectDef) {
    return claimSectQuest({ def: sectDef, currentZoneId, rewardCtx })
  }

  const { wuxiaSlice, nowMs } = rewardCtx
  const idx = wuxiaSlice.activeQuests.findIndex((q) => q.questId === questId)
  const def = WUXIA_QUESTS_BY_ID.get(questId)
  if (idx < 0 || !def) return { ok: false, reason: 'quest_not_active' }
  syncSixArtsQuestProgress(wuxiaSlice, rewardCtx.sixArts)
  const active = wuxiaSlice.activeQuests[idx]!

  if (
    def.tier === 'unique_side' &&
    !def.requiredSixArtKey &&
    !def.requiredSectId &&
    def.targetZoneId &&
    currentZoneId === def.targetZoneId &&
    active.targetCount <= 1 &&
    !active.readyToClaim
  ) {
    active.progressCount = active.targetCount
    active.readyToClaim = true
  }
  if (!active.readyToClaim) return { ok: false, reason: 'quest_not_ready' }

  const chosenBranchId = branchId ?? active.selectedBranchId ?? def.branches?.[0]?.branchId
  const branchDef = chosenBranchId ? def.branches?.find((b) => b.branchId === chosenBranchId) : undefined

  if (def.tier === 'recurring_daily' || def.tier === 'recurring_weekly') {
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, questId, def.tier, nowMs)) {
      return { ok: false, reason: 'quest_already_claimed' }
    }
    markRecurringQuestClaimed(wuxiaSlice.recurringSchedule, questId, def.tier, nowMs)
  } else if (!recordQuestReceipt(wuxiaSlice.questReceipts, questId, nowMs, branchDef?.branchId)) {
    return { ok: false, reason: 'quest_already_claimed' }
  }

  const rewards = branchDef ? branchDef.rewards : def.rewards
  const applied = applyWuxiaRewards(rewards, rewardCtx, {
    // Finite recurring quest receipts are guaranteed, independent of farm claim order.
    bypassDailySilverCap: ['unique_side', 'recurring_daily', 'recurring_weekly'].includes(def.tier),
  })
  wuxiaSlice.activeQuests.splice(idx, 1)
  return {
    ok: true,
    silverCredited: applied.silverCredited,
    duplicateScrollFallbackApplied: applied.duplicateScrollFallbackApplied,
  }
}
