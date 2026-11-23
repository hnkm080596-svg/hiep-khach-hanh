// Authoritative 5-Tier Wuxia Quest manager (Main, Unique Side w/ branching,
// Sect Story, Profession Mastery, Daily/Weekly Recurring) with ProgressReceiptLedger.

import { WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import { DEFAULT_STARTER_OUTFIT_ID, STARTER_OUTFIT_TOKENS, type WuxiaContentSlice } from '../contracts/wuxiaContent'
import { getRealmTierIndex } from '../foundation/realm'
import { getEquippedProfessionElement } from '../profession/WuXingProfessionSystem'
import { hasQuestReceipt, recordQuestReceipt } from './ProgressReceiptLedger'
import { createDefaultRandomEncounterState } from './RandomEncounterDirector'
import {
  createDefaultRecurringSchedule,
  isRecurringQuestClaimed,
  markRecurringQuestClaimed,
} from './RecurringSchedule'
import { applyWuxiaRewards, type RewardApplicationContext } from './WuxiaRewardApplier'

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
  }
}

export function acceptWuxiaQuest(input: {
  readonly questId: string
  readonly nowMs: number
  readonly rewardCtx: RewardApplicationContext
  readonly activeSectId: string | null
}): { readonly ok: boolean; readonly reason?: string } {
  const { questId, nowMs, rewardCtx, activeSectId } = input
  const { wuxiaSlice, playerSlice, progressionSlice } = rewardCtx
  const def = WUXIA_QUESTS_BY_ID.get(questId)
  if (!def) return { ok: false, reason: 'unknown_quest' }
  if (wuxiaSlice.activeQuests.some((q) => q.questId === questId)) {
    return { ok: false, reason: 'quest_already_active' }
  }

  if (def.tier === 'recurring_daily' || def.tier === 'recurring_weekly') {
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, questId, def.tier, nowMs)) {
      return { ok: false, reason: 'quest_already_claimed' }
    }
  } else if (hasQuestReceipt(wuxiaSlice.questReceipts, questId)) {
    return { ok: false, reason: 'quest_already_claimed' }
  }

  if (def.prerequisiteQuestIds?.some((pre) => !hasQuestReceipt(wuxiaSlice.questReceipts, pre))) {
    return { ok: false, reason: 'quest_prerequisite_unmet' }
  }
  if (def.requiredRealmId && getRealmTierIndex(playerSlice.realmId) < getRealmTierIndex(def.requiredRealmId)) {
    return { ok: false, reason: 'realm_too_low' }
  }
  if (def.requiredSectId && activeSectId !== def.requiredSectId) {
    return { ok: false, reason: 'sect_requirement_unmet' }
  }
  if (def.requiredProfessionElement && getEquippedProfessionElement(progressionSlice) !== def.requiredProfessionElement) {
    return { ok: false, reason: 'matching_profession_required' }
  }

  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const autoReady = Boolean(def.autoCompleteOnAccept)
  wuxiaSlice.activeQuests.push({
    questId,
    acceptedAtMs: safeNow,
    progressCount: autoReady ? def.targetCount : 0,
    targetCount: def.targetCount,
    readyToClaim: autoReady,
  })
  return { ok: true }
}

export function advanceWuxiaQuestProgress(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly questId: string
  readonly delta?: number
  readonly branchId?: string
}): { readonly ok: boolean; readonly reason?: string; readonly readyToClaim?: boolean } {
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
}): { readonly ok: boolean; readonly reason?: string; readonly silverCredited?: number } {
  const { questId, branchId, currentZoneId, rewardCtx } = input
  const { wuxiaSlice, nowMs } = rewardCtx
  const idx = wuxiaSlice.activeQuests.findIndex((q) => q.questId === questId)
  const def = WUXIA_QUESTS_BY_ID.get(questId)
  if (idx < 0 || !def) return { ok: false, reason: 'quest_not_active' }
  const active = wuxiaSlice.activeQuests[idx]!

  if (def.targetZoneId && currentZoneId === def.targetZoneId && !active.readyToClaim) {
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
  const applied = applyWuxiaRewards(rewards, rewardCtx)
  wuxiaSlice.activeQuests.splice(idx, 1)
  return { ok: true, silverCredited: applied.silverCredited }
}
