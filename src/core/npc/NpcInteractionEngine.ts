// Pure 5-Port Modular NPC Interaction Engine (v3.2).
// Evaluates branching story dialogue predicates, preference-matched gifting (0..100 affinity),
// 1-HP friendly spar requests, decoupled Heart Method scroll impartation, and specialist services.

import {
  NPC_DEFAULT_FAVORITE_AFFINITY_GAIN,
  NPC_DEFAULT_LIKED_AFFINITY_GAIN,
  NPC_DEFAULT_NEUTRAL_AFFINITY_GAIN,
  NPC_MAX_AFFINITY,
  NPC_MIN_AFFINITY,
  type EvaluatedNpcDialogueChoice,
  type EvaluatedNpcImpartOffer,
  type ImpartHeartMethodScrollPort,
  type NpcActionPortKind,
  type NpcConditionEvalResult,
  type NpcConditionPredicate,
  type NpcConditionUnmetReason,
  type NpcDialogueContext,
  type NpcDialogueNode,
  type NpcDialogueProfile,
  type NpcGiftCatalogItem,
  type NpcGiftCategory,
  type NpcGiftMatchTier,
  type NpcPortSummary,
  type NpcSparRequest,
  type ResolvedNpcDialogueNode,
} from './NpcDialogueContracts'

export function clampNpcAffinity(value: number): number {
  if (!Number.isFinite(value)) return NPC_MIN_AFFINITY
  return Math.max(NPC_MIN_AFFINITY, Math.min(NPC_MAX_AFFINITY, Math.round(value)))
}

export function evaluateNpcCondition(
  condition: NpcConditionPredicate | undefined,
  ctx: NpcDialogueContext,
): NpcConditionEvalResult {
  if (!condition) return { met: true, unmetReasons: [] }

  const unmetReasons: NpcConditionUnmetReason[] = []
  if (
    (typeof condition.minSelfNeiLi === 'number' && (ctx.selfNeiLi ?? 0) < condition.minSelfNeiLi) ||
    (typeof condition.minSelfGenGu === 'number' && (ctx.selfGenGu ?? 0) < condition.minSelfGenGu) ||
    (typeof condition.minCongTuong === 'number' && (ctx.congTuongScore ?? 0) < condition.minCongTuong)
  ) {
    unmetReasons.push('stat_too_low')
  }
  if (condition.requiredSectId && ctx.activeSectId !== condition.requiredSectId) {
    unmetReasons.push('sect_mismatch')
  }
  if (
    typeof condition.minAffinity === 'number' &&
    clampNpcAffinity(ctx.affinity) < condition.minAffinity
  ) {
    unmetReasons.push('affinity_too_low')
  }
  if (condition.requiredOriginId && ctx.playerOriginId !== condition.requiredOriginId) {
    unmetReasons.push('origin_mismatch')
  }
  if (
    condition.requiredPrologueStep &&
    !ctx.completedPrologueStepIds.includes(condition.requiredPrologueStep)
  ) {
    unmetReasons.push('prologue_step_incomplete')
  }

  return { met: unmetReasons.length === 0, unmetReasons }
}

function evaluateNodeChoices(
  node: NpcDialogueNode,
  ctx: NpcDialogueContext,
): readonly EvaluatedNpcDialogueChoice[] {
  return node.choices.map((choice) => {
    const evalResult = evaluateNpcCondition(choice.condition, ctx)
    return {
      choice,
      available: evalResult.met,
      unmetReasons: evalResult.unmetReasons,
    }
  })
}

export function resolveDialogueNode(
  profile: NpcDialogueProfile,
  ctx: NpcDialogueContext,
  requestedNodeId?: string | null,
): ResolvedNpcDialogueNode {
  const nodesById = new Map(profile.dialogueNodes.map((entry) => [entry.nodeId, entry]))
  const requested = requestedNodeId ? nodesById.get(requestedNodeId) : undefined
  if (requested && evaluateNpcCondition(requested.condition, ctx).met) {
    return { node: requested, choices: evaluateNodeChoices(requested, ctx) }
  }

  const entryNode = nodesById.get(profile.entryNodeId)
  if (entryNode && evaluateNpcCondition(entryNode.condition, ctx).met) {
    return { node: entryNode, choices: evaluateNodeChoices(entryNode, ctx) }
  }

  const firstEligible =
    profile.dialogueNodes.find((candidate) => evaluateNpcCondition(candidate.condition, ctx).met) ??
    profile.dialogueNodes[0]!
  return { node: firstEligible, choices: evaluateNodeChoices(firstEligible, ctx) }
}

export interface NpcDialogueChoiceOutcome {
  readonly ok: boolean
  readonly reason?: 'choice_not_found' | 'choice_condition_unmet'
  readonly nextNodeId: string | null
  readonly previousAffinity: number
  readonly newAffinity: number
  readonly affinityDelta: number
  readonly triggerPort?: NpcActionPortKind
}

export function selectDialogueChoice(input: {
  readonly profile: NpcDialogueProfile
  readonly ctx: NpcDialogueContext
  readonly currentNodeId: string
  readonly choiceId: string
}): NpcDialogueChoiceOutcome {
  const resolved = resolveDialogueNode(input.profile, input.ctx, input.currentNodeId)
  const previousAffinity = clampNpcAffinity(input.ctx.affinity)
  const matched = resolved.choices.find((entry) => entry.choice.choiceId === input.choiceId)
  if (!matched) {
    return {
      ok: false,
      reason: 'choice_not_found',
      nextNodeId: resolved.node.nodeId,
      previousAffinity,
      newAffinity: previousAffinity,
      affinityDelta: 0,
    }
  }
  if (!matched.available) {
    return {
      ok: false,
      reason: 'choice_condition_unmet',
      nextNodeId: resolved.node.nodeId,
      previousAffinity,
      newAffinity: previousAffinity,
      affinityDelta: 0,
    }
  }

  const rawDelta = matched.choice.affinityDelta ?? 0
  const newAffinity = clampNpcAffinity(previousAffinity + rawDelta)
  return {
    ok: true,
    nextNodeId: matched.choice.nextNodeId,
    previousAffinity,
    newAffinity,
    affinityDelta: newAffinity - previousAffinity,
    ...(matched.choice.triggerPort ? { triggerPort: matched.choice.triggerPort } : {}),
  }
}

export function resolveGiftCategory(
  materialId: string,
  giftCatalog: readonly NpcGiftCatalogItem[],
): NpcGiftCategory | null {
  const byMaterial = new Map(giftCatalog.map((entry) => [entry.materialId, entry.category]))
  return byMaterial.get(materialId) ?? null
}

export interface NpcGiftOutcome {
  readonly ok: boolean
  readonly reason?: 'gifting_disabled' | 'unknown_gift_item'
  readonly tier?: NpcGiftMatchTier
  readonly matchedCategory?: NpcGiftCategory | null
  readonly previousAffinity: number
  readonly newAffinity: number
  readonly affinityDelta: number
  readonly reactionKey?: string
}

export function evaluateNpcGift(input: {
  readonly profile: NpcDialogueProfile
  readonly materialId: string
  readonly currentAffinity: number
  readonly giftCatalog: readonly NpcGiftCatalogItem[]
}): NpcGiftOutcome {
  const previousAffinity = clampNpcAffinity(input.currentAffinity)
  const prefs = input.profile.giftPreferences
  if (!prefs.enabled) {
    return {
      ok: false,
      reason: 'gifting_disabled',
      previousAffinity,
      newAffinity: previousAffinity,
      affinityDelta: 0,
    }
  }

  const matchedCategory = resolveGiftCategory(input.materialId, input.giftCatalog)
  if (!matchedCategory) {
    return {
      ok: false,
      reason: 'unknown_gift_item',
      previousAffinity,
      newAffinity: previousAffinity,
      affinityDelta: 0,
    }
  }

  const favoriteMaterials = new Set(prefs.favoriteMaterialIds ?? [])
  const isFavorite =
    favoriteMaterials.has(input.materialId) || prefs.favoriteCategories.includes(matchedCategory)
  const isLiked = !isFavorite && prefs.likedCategories.includes(matchedCategory)

  const tier: NpcGiftMatchTier = isFavorite ? 'favorite' : isLiked ? 'liked' : 'neutral'
  const rawGain =
    tier === 'favorite'
      ? (prefs.favoriteAffinityGain ?? NPC_DEFAULT_FAVORITE_AFFINITY_GAIN)
      : tier === 'liked'
        ? (prefs.likedAffinityGain ?? NPC_DEFAULT_LIKED_AFFINITY_GAIN)
        : (prefs.neutralAffinityGain ?? NPC_DEFAULT_NEUTRAL_AFFINITY_GAIN)

  const reactionKey =
    tier === 'favorite'
      ? prefs.reactions.favoriteKey
      : tier === 'liked'
        ? prefs.reactions.likedKey
        : prefs.reactions.neutralKey

  const newAffinity = clampNpcAffinity(previousAffinity + Math.max(0, rawGain))
  return {
    ok: true,
    tier,
    matchedCategory,
    previousAffinity,
    newAffinity,
    affinityDelta: newAffinity - previousAffinity,
    reactionKey,
  }
}

export type NpcSparOutcome =
  | {
      readonly ok: true
      readonly request: NpcSparRequest
      readonly introKey: string
    }
  | {
      readonly ok: false
      readonly reason: 'spar_unavailable' | 'affinity_too_low'
      readonly requiredAffinity?: number
    }

export function initiateNpcFriendlySpar(
  profile: NpcDialogueProfile,
  ctx: NpcDialogueContext,
): NpcSparOutcome {
  const spar = profile.sparConfig
  if (!spar || !spar.enabled) {
    return { ok: false, reason: 'spar_unavailable' }
  }
  const minAffinity = spar.minAffinity ?? 0
  if (clampNpcAffinity(ctx.affinity) < minAffinity) {
    return { ok: false, reason: 'affinity_too_low', requiredAffinity: minAffinity }
  }
  return {
    ok: true,
    introKey: spar.introKey,
    request: {
      kind: 'request_npc_spar',
      npcId: profile.npcId,
      opponentId: spar.opponentId,
      stopAtHp: 1,
      recommendedRealm: spar.recommendedRealm,
    },
  }
}

export function evaluateImpartOffers(
  profile: NpcDialogueProfile,
  ctx: NpcDialogueContext,
): readonly EvaluatedNpcImpartOffer[] {
  const ownedSet = new Set(ctx.ownedScrollIds)
  return profile.impartOffers.map((offer) => {
    const alreadyOwned = ownedSet.has(offer.scrollId)
    const cond = evaluateNpcCondition(offer.condition, ctx)
    return {
      offer,
      alreadyOwned,
      eligible: !alreadyOwned && cond.met,
      unmetReasons: cond.unmetReasons,
    }
  })
}

export interface NpcImpartOutcome {
  readonly ok: boolean
  readonly scrollId?: string
  readonly reason?: string
  readonly unmetReasons?: readonly NpcConditionUnmetReason[]
}

export function executeNpcImpartOffer(input: {
  readonly profile: NpcDialogueProfile
  readonly offerId: string
  readonly ctx: NpcDialogueContext
  readonly impartHeartMethodScroll: ImpartHeartMethodScrollPort
}): NpcImpartOutcome {
  const evaluated = evaluateImpartOffers(input.profile, input.ctx).find(
    (entry) => entry.offer.offerId === input.offerId,
  )
  if (!evaluated) {
    return { ok: false, reason: 'impart_offer_not_found' }
  }
  if (evaluated.alreadyOwned) {
    return { ok: false, scrollId: evaluated.offer.scrollId, reason: 'scroll_already_owned' }
  }
  if (!evaluated.eligible) {
    return {
      ok: false,
      scrollId: evaluated.offer.scrollId,
      reason: 'impart_condition_unmet',
      unmetReasons: evaluated.unmetReasons,
    }
  }

  const portResult = input.impartHeartMethodScroll(evaluated.offer.scrollId)
  if (!portResult.ok) {
    return {
      ok: false,
      scrollId: evaluated.offer.scrollId,
      reason: portResult.reason ?? 'impart_port_rejected',
    }
  }
  return { ok: true, scrollId: evaluated.offer.scrollId }
}

export function buildNpcPortSummary(
  profile: NpcDialogueProfile,
  ctx: NpcDialogueContext,
): NpcPortSummary {
  const impartOffers = evaluateImpartOffers(profile, ctx)
  const sparEnabled = Boolean(profile.sparConfig?.enabled)
  const sparMinAff = profile.sparConfig?.minAffinity ?? 0
  const sparAffinityMet = clampNpcAffinity(ctx.affinity) >= sparMinAff

  return {
    hasDialogue: profile.dialogueNodes.length > 0,
    canGift: profile.giftPreferences.enabled,
    hasSpar: sparEnabled,
    canSparNow: sparEnabled && sparAffinityMet,
    sparLockedReason: sparEnabled && !sparAffinityMet ? 'affinity_too_low' : null,
    hasImpartOffers: impartOffers.length > 0,
    eligibleImpartCount: impartOffers.filter((entry) => entry.eligible).length,
    impartOffers,
    serviceKind: profile.serviceKind,
    serviceActionKind: profile.serviceActionKind ?? null,
    serviceLabelKey: profile.serviceLabelKey ?? null,
  }
}
