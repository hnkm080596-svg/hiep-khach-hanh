// Shared Wu Xing reaction vocabulary, board snapshot, and gate verdict types.
// Pure types and helpers for real-time and batch reaction evaluation.

import type { ElementType } from '../foundation/element'
import type { BuffInstanceId, CombatEntityId } from '../foundation/ids'
import type {
  BuffDefinitionId,
  ReactionDefinition,
  ReactionId,
  ReactionRelation,
} from './ReactionDefinition'

export type {
  BuffDefinitionId,
  ReactionId,
  ReactionRelation,
}

// Sinh pairs snapshot {parent, child}; Khac pairs snapshot {attacker, defender}.

export interface ReactionBoard {
  readonly sourceId: CombatEntityId
  readonly targetId: CombatEntityId
  readonly fireStacks: number
  readonly waterStacks: number
  readonly woodStacks: number
  readonly metalStacks: number
  readonly earthStacks: number
  readonly instances: Readonly<Partial<Record<ElementType, BuffInstanceId>>>
}

export function boardStacks(board: ReactionBoard, element: ElementType): number {
  switch (element) {
    case 'fire':
      return board.fireStacks
    case 'water':
      return board.waterStacks
    case 'wood':
      return board.woodStacks
    case 'metal':
      return board.metalStacks
    case 'earth':
      return board.earthStacks
  }
}

export const REACTION_MAX_STACKS = 5 as const

export interface ReactionCandidate {
  readonly definition: ReactionDefinition
  readonly baseStrength: number
  readonly finalWeightScaled: number
  readonly evaluatedBias: {
    readonly relationBps: number
    readonly elementBps: number
    readonly reactionBps: number
  }
}
