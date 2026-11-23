// Capability gating for Wu Xing reactions (unlocks all 10 sinh/khac relations without pathway locks).

import type { ElementType } from '../foundation/element'
import type { ReactionDefinition } from './ReactionDefinition'
import type { ReactionId, ReactionRelation } from './ReactionTypes'

export interface ReactionTriggerCapabilityPayload {
  readonly canTriggerReactions: boolean
  readonly allowedRelations?: readonly ReactionRelation[]
  readonly allowedTriggerElements?: readonly ElementType[]
  readonly allowedReactionIds?: readonly ReactionId[]
}

export const ALL_WUXING_REACTION_CAPABILITY: ReactionTriggerCapabilityPayload = {
  canTriggerReactions: true,
  allowedRelations: ['sinh', 'khac'],
}

export function isReactionCapabilityAllowedForTrigger(
  payload: ReactionTriggerCapabilityPayload | undefined,
  triggerElement: ElementType,
): boolean {
  if (payload === undefined || !payload.canTriggerReactions) {
    return false
  }
  if (
    payload.allowedTriggerElements !== undefined &&
    !payload.allowedTriggerElements.includes(triggerElement)
  ) {
    return false
  }
  return true
}

export function isReactionCapabilityAllowedForCandidate(
  payload: ReactionTriggerCapabilityPayload | undefined,
  def: Pick<ReactionDefinition, 'id' | 'relation'>,
): boolean {
  if (payload === undefined || !payload.canTriggerReactions) {
    return false
  }
  if (payload.allowedRelations !== undefined && !payload.allowedRelations.includes(def.relation)) {
    return false
  }
  if (payload.allowedReactionIds !== undefined && !payload.allowedReactionIds.includes(def.id)) {
    return false
  }
  return true
}
