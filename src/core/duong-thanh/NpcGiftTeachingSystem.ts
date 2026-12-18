// Pure domain logic for NPC Gifting -> Skill Teaching (>=60 / >=90) & Personal Quest Chains (>=30).
// Strictly enforces ZERO NPC companion follow mechanics.

import {
  NPC_TEACHING_PROFILES,
  resolveNpcTeachingProfile,
  type NpcGiftTier,
} from '../../data/npcs/npcTeachingCatalog'
import { recoverMoodScore, syncDuongThanhDayBucket, type DuongThanhState } from './DuongThanhSystem'

const NPC_SKILL_TEACHING_AFFINITY_THRESHOLD = 60
const NPC_MASTER_LEGACY_AFFINITY_THRESHOLD = 90
export const COMPANION_FOLLOW_SUPPORTED = false as const

const NPC_GIFT_AFFINITY_GAIN: Readonly<Record<NpcGiftTier, number>> = {
  normal: 12,
  favorite: 22,
}

const AFFINITY_MILESTONES = [30, 60, 90] as const

export interface NpcTeachingProjectionEntry {
  readonly npcId: string
  readonly nameKey: string
  readonly affinity: number
  readonly questId: string
  readonly questTitleKey: string
  readonly questScrollId: string
  readonly questUnlocked: boolean
  readonly questCompleted: boolean
  readonly directScrollId: string
  readonly directScrollNameKey: string
  readonly directUnlocked: boolean
  readonly directLearned: boolean
  readonly masterScrollId: string
  readonly masterScrollNameKey: string
  readonly masterUnlocked: boolean
  readonly masterLearned: boolean
}

export function giftNpcForTeaching(input: {
  readonly state: DuongThanhState
  readonly npcId: string
  readonly giftTier: NpcGiftTier
  readonly mingJiAffinityBonusPct?: number
  readonly nowMs: number
}): {
  readonly ok: true
  readonly npcId: string
  readonly newAffinity: number
  readonly newlyClaimedReceiptIds: readonly string[]
  readonly unlockedQuestId: string | null
  readonly directTeachingAvailable: boolean
  readonly masterLegacyAvailable: boolean
  readonly companionFollowAllowed: false
} {
  syncDuongThanhDayBucket(input.state, input.nowMs)
  const baseGain = NPC_GIFT_AFFINITY_GAIN[input.giftTier] ?? NPC_GIFT_AFFINITY_GAIN.normal
  const bonusScale = 1 + Math.max(0, input.mingJiAffinityBonusPct ?? 0)
  const gain = Math.max(1, Number((baseGain * bonusScale).toFixed(2)))
  const current = input.state.npcAffinityById[input.npcId] ?? 0
  const next = Math.min(100, Number((current + gain).toFixed(2)))
  input.state.npcAffinityById[input.npcId] = next

  recoverMoodScore(input.state, 3)

  const newlyClaimedReceiptIds: string[] = []
  for (const milestone of AFFINITY_MILESTONES) {
    if (next < milestone) continue
    const receiptId = `npc_aff_${input.npcId}_${milestone}`
    if (!input.state.claimedAffinityReceiptIds.includes(receiptId)) {
      input.state.claimedAffinityReceiptIds.push(receiptId)
      newlyClaimedReceiptIds.push(receiptId)
    }
  }

  const profile = resolveNpcTeachingProfile(input.npcId)
  let unlockedQuestId: string | null = null
  if (
    next >= profile.questChain.requiredAffinity &&
    !input.state.unlockedNpcQuestIds.includes(profile.questChain.questId)
  ) {
    input.state.unlockedNpcQuestIds.push(profile.questChain.questId)
    unlockedQuestId = profile.questChain.questId
  }

  return {
    ok: true,
    npcId: input.npcId,
    newAffinity: next,
    newlyClaimedReceiptIds,
    unlockedQuestId,
    directTeachingAvailable: next >= NPC_SKILL_TEACHING_AFFINITY_THRESHOLD,
    masterLegacyAvailable: next >= NPC_MASTER_LEGACY_AFFINITY_THRESHOLD,
    companionFollowAllowed: COMPANION_FOLLOW_SUPPORTED,
  }
}

export function learnSkillFromNpc(input: {
  readonly state: DuongThanhState
  readonly npcId: string
  readonly tier: 'direct' | 'master'
}):
  | {
      readonly ok: true
      readonly npcId: string
      readonly tier: 'direct' | 'master'
      readonly scrollId: string
    }
  | { readonly ok: false; readonly reason: 'insufficient_npc_affinity' | 'npc_skill_already_learned' } {
  const profile = resolveNpcTeachingProfile(input.npcId)
  const affinity = input.state.npcAffinityById[input.npcId] ?? 0
  const reqAffinity =
    input.tier === 'master' ? profile.masterLegacy.requiredAffinity : profile.directTeaching.requiredAffinity
  if (affinity < reqAffinity) {
    return { ok: false, reason: 'insufficient_npc_affinity' }
  }

  const scrollId = input.tier === 'master' ? profile.masterLegacy.scrollId : profile.directTeaching.scrollId
  const receiptKey = `scroll:${input.npcId}:${input.tier}:${scrollId}`
  if (input.state.taughtSkillIds.includes(receiptKey) || input.state.taughtSkillIds.includes(scrollId)) {
    return { ok: false, reason: 'npc_skill_already_learned' }
  }
  input.state.taughtSkillIds.push(receiptKey)

  return { ok: true, npcId: input.npcId, tier: input.tier, scrollId }
}

export function completeNpcTeachingQuest(input: {
  readonly state: DuongThanhState
  readonly npcId: string
}):
  | {
      readonly ok: true
      readonly npcId: string
      readonly questId: string
      readonly rewardScrollId: string
      readonly rewardInsight: number
    }
  | { readonly ok: false; readonly reason: 'npc_quest_locked' | 'npc_quest_already_completed' } {
  const profile = resolveNpcTeachingProfile(input.npcId)
  const questId = profile.questChain.questId
  if (!input.state.unlockedNpcQuestIds.includes(questId)) {
    return { ok: false, reason: 'npc_quest_locked' }
  }
  if (input.state.completedNpcQuestIds.includes(questId)) {
    return { ok: false, reason: 'npc_quest_already_completed' }
  }

  input.state.completedNpcQuestIds.push(questId)
  const receiptKey = `quest_scroll:${input.npcId}:${profile.questChain.rewardScrollId}`
  if (!input.state.taughtSkillIds.includes(receiptKey)) {
    input.state.taughtSkillIds.push(receiptKey)
  }
  return {
    ok: true,
    npcId: input.npcId,
    questId,
    rewardScrollId: profile.questChain.rewardScrollId,
    rewardInsight: profile.questChain.rewardInsight,
  }
}

export function buildNpcTeachingProjection(state: DuongThanhState): readonly NpcTeachingProjectionEntry[] {
  return NPC_TEACHING_PROFILES.map((profile) => {
    const affinity = state.npcAffinityById[profile.npcId] ?? 0
    const directKey = `scroll:${profile.npcId}:direct:${profile.directTeaching.scrollId}`
    const masterKey = `scroll:${profile.npcId}:master:${profile.masterLegacy.scrollId}`
    return {
      npcId: profile.npcId,
      nameKey: profile.nameKey,
      affinity,
      questId: profile.questChain.questId,
      questTitleKey: profile.questChain.titleKey,
      questScrollId: profile.questChain.rewardScrollId,
      questUnlocked: state.unlockedNpcQuestIds.includes(profile.questChain.questId),
      questCompleted: state.completedNpcQuestIds.includes(profile.questChain.questId),
      directScrollId: profile.directTeaching.scrollId,
      directScrollNameKey: profile.directTeaching.nameKey,
      directUnlocked: affinity >= profile.directTeaching.requiredAffinity,
      directLearned: state.taughtSkillIds.includes(directKey) || state.taughtSkillIds.includes(profile.directTeaching.scrollId),
      masterScrollId: profile.masterLegacy.scrollId,
      masterScrollNameKey: profile.masterLegacy.nameKey,
      masterUnlocked: affinity >= profile.masterLegacy.requiredAffinity,
      masterLearned: state.taughtSkillIds.includes(masterKey) || state.taughtSkillIds.includes(profile.masterLegacy.scrollId),
    }
  })
}
