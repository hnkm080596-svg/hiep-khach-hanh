// Fixed-point (basis points, 10_000 = x1.00) bias model for Wu Xing reaction selection.

import type { ElementType } from '../foundation/element'
import type { CombatEntityId } from '../foundation/ids'
import type { ReactionId, ReactionRelation } from './ReactionTypes'

const BIAS_SCALE = 10_000 as const

export interface ReactionBias {
  readonly relationBiasBps?: { readonly sinh?: number; readonly khac?: number }
  readonly elementBiasBps?: Readonly<Partial<Record<ElementType, number>>>
  readonly reactionBiasBps?: Readonly<Partial<Record<ReactionId, number>>>
}

export interface NormalizedReactionBias {
  readonly relationBps: Readonly<Record<ReactionRelation, number>>
  readonly elementBps: (agentElement: ElementType) => number
  readonly reactionBps: (reactionId: ReactionId) => number
}

export function normalizeReactionBias(bias: ReactionBias | undefined): NormalizedReactionBias {
  return {
    relationBps: {
      sinh: bias?.relationBiasBps?.sinh ?? BIAS_SCALE,
      khac: bias?.relationBiasBps?.khac ?? BIAS_SCALE,
    },
    elementBps: (agentElement) => bias?.elementBiasBps?.[agentElement] ?? BIAS_SCALE,
    reactionBps: (reactionId) => bias?.reactionBiasBps?.[reactionId] ?? BIAS_SCALE,
  }
}

export interface ReactionBiasQuery {
  getFor(sourceId: CombatEntityId, triggerElement: ElementType): ReactionBias
}

export class IdentityReactionBiasQuery implements ReactionBiasQuery {
  getFor(_sourceId: CombatEntityId, _triggerElement: ElementType): ReactionBias {
    return {}
  }
}
