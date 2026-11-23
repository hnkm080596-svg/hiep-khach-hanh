// Wu Xing reaction candidate builder and deterministic selection priority.
// Selection order: max finalWeightScaled -> khac over sinh -> lowest selectionTiePriority.

import type { ElementType } from '../foundation/element'
import type { NormalizedReactionBias } from './ReactionBias'
import type { ReactionDefinition } from './ReactionDefinition'
import {
  boardStacks,
  type ReactionBoard,
  type ReactionCandidate,
} from './ReactionTypes'

function agentElement(def: ReactionDefinition): ElementType {
  return def.relation === 'sinh' ? def.elements.parent! : def.elements.attacker!
}

function computeBaseStrength(def: ReactionDefinition, board: ReactionBoard): number {
  if (def.relation === 'sinh') {
    const p = boardStacks(board, def.elements.parent!)
    return p * p
  }
  return (
    boardStacks(board, def.elements.attacker!) * boardStacks(board, def.elements.defender!)
  )
}

export function buildCandidates(
  triggerElement: ElementType,
  board: ReactionBoard,
  defs: readonly ReactionDefinition[],
  bias: NormalizedReactionBias,
): ReactionCandidate[] {
  const candidates: ReactionCandidate[] = []
  for (const def of defs) {
    const [a, b] =
      def.relation === 'sinh'
        ? [def.elements.parent!, def.elements.child!]
        : [def.elements.attacker!, def.elements.defender!]
    if (a !== triggerElement && b !== triggerElement) continue
    if (boardStacks(board, a) <= 0 || boardStacks(board, b) <= 0) continue

    const base = computeBaseStrength(def, board)
    const evaluatedBias = {
      relationBps: bias.relationBps[def.relation],
      elementBps: bias.elementBps(agentElement(def)),
      reactionBps: bias.reactionBps(def.id),
    }
    candidates.push({
      definition: def,
      baseStrength: base,
      finalWeightScaled:
        base * evaluatedBias.relationBps * evaluatedBias.elementBps * evaluatedBias.reactionBps,
      evaluatedBias,
    })
  }
  return candidates
}

function outranks(a: ReactionCandidate, b: ReactionCandidate): boolean {
  if (a.finalWeightScaled !== b.finalWeightScaled) {
    return a.finalWeightScaled > b.finalWeightScaled
  }
  if (a.definition.relation !== b.definition.relation) {
    return a.definition.relation === 'khac'
  }
  return a.definition.selectionTiePriority < b.definition.selectionTiePriority
}

export function selectCandidate(
  candidates: readonly ReactionCandidate[],
): ReactionCandidate | undefined {
  let best: ReactionCandidate | undefined
  for (const candidate of candidates) {
    if (best === undefined || outranks(candidate, best)) {
      best = candidate
    }
  }
  return best
}
