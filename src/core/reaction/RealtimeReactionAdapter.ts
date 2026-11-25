// Headless real-time Wu Xing reaction adapter unlocking all 10 sinh/khac relations.
// Enforces hitGroupId max-1-reaction anti-recursion and provenance isolation.

import type { ElementSealBadgeVisual } from '../contracts/worldRuntime'
import type { ElementType } from '../foundation/element'
import type { BuffInstanceId, CombatEntityId } from '../foundation/ids'
import { IdentityReactionBiasQuery, normalizeReactionBias, type ReactionBiasQuery } from './ReactionBias'
import { buildCandidates, selectCandidate } from './ReactionCandidate'
import {
  ALL_WUXING_REACTION_CAPABILITY,
  isReactionCapabilityAllowedForCandidate,
  isReactionCapabilityAllowedForTrigger,
  type ReactionTriggerCapabilityPayload,
} from './ReactionCapabilities'
import { evalReactionStackExpr, type ReactionDefinition, type ReactionRoleStacks } from './ReactionDefinition'
import { isSealVisibleToTrigger, type ElementalSealProvenance } from './ReactionProvenance'
import {
  boardStacks,
  REACTION_MAX_STACKS,
  type ReactionBoard,
  type ReactionId,
  type ReactionRelation,
} from './ReactionTypes'

const DEFAULT_SEAL_DURATION_SECONDS = 5.0
const SINH_CONVERT_DIVISOR = 2

export interface RealtimeHitPhase {
  readonly hitGroupId: string
  readonly phaseIndex: number
  readonly element: ElementType | 'physical'
  readonly sourceId: string
  readonly capability?: ReactionTriggerCapabilityPayload
}

export interface RealtimeSealEntry {
  readonly instanceId: BuffInstanceId
  readonly element: ElementType
  stacks: number
  remainingSeconds: number
  provenance: ElementalSealProvenance
}

export interface RealtimeReactionPayoffOutcome {
  readonly reactionDamageCoefficient: number
  readonly staggerFraction: number
  readonly healFraction: number
  readonly healCapRatio: number
  readonly appliedStatusIds: readonly string[]
  readonly childPeriodicDamageMultiplier?: number
  readonly childElementalPenetrationBonus?: number
  readonly extendedChildDurationSec?: number
  readonly extendedChildMaxRemainingSec?: number
  readonly appliedStatusDurations?: Readonly<Record<string, number>>
  readonly appliedStatusPotency?: Readonly<Record<string, number>>
}

export interface RealtimeTriggeredReactionSummary {
  readonly reactionId: ReactionId
  readonly relation: ReactionRelation
  readonly triggerElement: ElementType
  readonly parentOrAttackerElement: ElementType
  readonly childOrDefenderElement: ElementType
  readonly parentOrAttackerStacks: number
  readonly childOrDefenderStacks: number
  readonly payoff: RealtimeReactionPayoffOutcome
}

export interface RealtimeHitPhaseResolution {
  readonly appliedStacks: number
  readonly triggeredReaction?: RealtimeTriggeredReactionSummary
  readonly skipReason?:
    | 'physical_element'
    | 'no_stack_gain'
    | 'capability_missing'
    | 'hit_group_reaction_limit'
    | 'no_candidates'
}

export interface RealtimeReactionAdapterOptions {
  readonly reactions: readonly ReactionDefinition[]
  readonly maxReactionsPerHitGroup?: number
  readonly defaultSealDurationSeconds?: number
  readonly biasQuery?: ReactionBiasQuery
  readonly areAllies?: (a: string, b: string) => boolean
}

interface PayoffAcc {
  reactionDamageCoefficient: number
  staggerFraction: number
  healFraction: number
  healCapRatio: number
  childPeriodicDamageMultiplier: number
  childElementalPenetrationBonus: number
  extendedChildDurationSec: number
  extendedChildMaxRemainingSec: number
  readonly appliedStatusIds: string[]
  readonly appliedStatusDurations: Record<string, number>
  readonly appliedStatusPotency: Record<string, number>
}

function isStatusConditionMet(
  when: Extract<ReactionDefinition['payoff']['steps'][number], { readonly kind: 'apply_status' }>['when'],
  roleStacks: ReactionRoleStacks,
): boolean {
  if (!when) return true
  const val = roleStacks[when.role] ?? 0
  return when.op === 'gte' ? val >= when.value : val < when.value
}

function accumulatePayoffStep(
  step: ReactionDefinition['payoff']['steps'][number],
  defId: string,
  roleStacks: ReactionRoleStacks,
  acc: PayoffAcc,
): void {
  if (step.kind === 'reaction_damage') {
    acc.reactionDamageCoefficient += Math.max(0, evalReactionStackExpr(step.coefficient, roleStacks, defId))
  } else if (step.kind === 'push_gauge') {
    acc.staggerFraction += Math.abs(evalReactionStackExpr(step.fractionOfMax, roleStacks, defId))
  } else if (step.kind === 'heal_from_damage') {
    acc.healFraction += Math.max(0, evalReactionStackExpr(step.fraction, roleStacks, defId))
    acc.healCapRatio = Math.max(acc.healCapRatio, step.capRatio)
  } else if (step.kind === 'add_child_modifier') {
    const val = Math.max(0, evalReactionStackExpr(step.value, roleStacks, defId))
    if (step.channel === 'periodic_damage') acc.childPeriodicDamageMultiplier = Math.max(acc.childPeriodicDamageMultiplier, val)
    else if (step.channel === 'elemental_penetration') acc.childElementalPenetrationBonus += val
  } else if (step.kind === 'extend_child_duration') {
    acc.extendedChildDurationSec += Math.max(0, evalReactionStackExpr(step.seconds, roleStacks, defId))
    acc.extendedChildMaxRemainingSec = Math.max(acc.extendedChildMaxRemainingSec, step.maxRemaining)
  } else if (step.kind === 'apply_status' && isStatusConditionMet(step.when, roleStacks)) {
    acc.appliedStatusIds.push(step.definitionId)
    if (step.durationOverride) {
      acc.appliedStatusDurations[step.definitionId] = Math.max(0.5, evalReactionStackExpr(step.durationOverride, roleStacks, defId))
    }
    if (step.modifier) {
      acc.appliedStatusPotency[step.definitionId] = Math.max(1, evalReactionStackExpr(step.modifier.value, roleStacks, defId))
    }
  }
}

function evaluatePayoffSteps(def: ReactionDefinition, roleStacks: ReactionRoleStacks): RealtimeReactionPayoffOutcome {
  const acc: PayoffAcc = {
    reactionDamageCoefficient: 0,
    staggerFraction: 0,
    healFraction: 0,
    healCapRatio: 0,
    childPeriodicDamageMultiplier: 1,
    childElementalPenetrationBonus: 0,
    extendedChildDurationSec: 0,
    extendedChildMaxRemainingSec: 0,
    appliedStatusIds: [],
    appliedStatusDurations: {},
    appliedStatusPotency: {},
  }
  for (const step of def.payoff.steps) accumulatePayoffStep(step, def.id, roleStacks, acc)
  return {
    reactionDamageCoefficient: acc.reactionDamageCoefficient,
    staggerFraction: acc.staggerFraction,
    healFraction: acc.healFraction,
    healCapRatio: acc.healCapRatio,
    appliedStatusIds: acc.appliedStatusIds,
    ...(acc.childPeriodicDamageMultiplier > 1 ? { childPeriodicDamageMultiplier: acc.childPeriodicDamageMultiplier } : {}),
    ...(acc.childElementalPenetrationBonus > 0 ? { childElementalPenetrationBonus: acc.childElementalPenetrationBonus } : {}),
    ...(acc.extendedChildDurationSec > 0 ? { extendedChildDurationSec: acc.extendedChildDurationSec, extendedChildMaxRemainingSec: acc.extendedChildMaxRemainingSec } : {}),
    ...(Object.keys(acc.appliedStatusDurations).length > 0 ? { appliedStatusDurations: acc.appliedStatusDurations } : {}),
    ...(Object.keys(acc.appliedStatusPotency).length > 0 ? { appliedStatusPotency: acc.appliedStatusPotency } : {}),
  }
}

export class RealtimeReactionAdapter {
  private readonly sealsByTarget = new Map<string, RealtimeSealEntry[]>()
  private readonly hitGroupCounts = new Map<string, number>()
  private readonly maxReactionsPerHitGroup: number
  private readonly defaultDurationSec: number
  private readonly biasQuery: ReactionBiasQuery
  private nextInstanceSeq = 0

  constructor(private readonly opts: RealtimeReactionAdapterOptions) {
    this.maxReactionsPerHitGroup = opts.maxReactionsPerHitGroup ?? 1
    this.defaultDurationSec = opts.defaultSealDurationSeconds ?? DEFAULT_SEAL_DURATION_SECONDS
    this.biasQuery = opts.biasQuery ?? new IdentityReactionBiasQuery()
  }

  reset(): void {
    this.sealsByTarget.clear()
    this.hitGroupCounts.clear()
  }

  applySeal(input: {
    readonly targetId: string
    readonly element: ElementType
    readonly stacks: number
    readonly durationSeconds?: number
    readonly provenance: ElementalSealProvenance
  }): number {
    if (!Number.isFinite(input.stacks) || input.stacks <= 0) return 0
    const requested = Math.floor(input.stacks)
    if (requested <= 0) return 0
    const duration = input.durationSeconds ?? this.defaultDurationSec
    const list = this.sealsByTarget.get(input.targetId) ?? []
    const existing = list.find(
      (e) =>
        e.element === input.element &&
        e.provenance.statusOwnerId === input.provenance.statusOwnerId &&
        e.provenance.residualLockedHitGroupId === input.provenance.residualLockedHitGroupId,
    )
    const otherStacks = list
      .filter((e) => e.element === input.element && e !== existing)
      .reduce((sum, e) => sum + Math.max(0, e.stacks), 0)
    const maxAllowed = Math.max(0, REACTION_MAX_STACKS - otherStacks)

    if (existing !== undefined) {
      const before = existing.stacks
      existing.stacks = Math.min(maxAllowed, existing.stacks + requested)
      existing.remainingSeconds = duration
      existing.provenance = input.provenance
      return Math.max(0, existing.stacks - before)
    }

    const added = Math.min(maxAllowed, requested)
    if (added <= 0) return 0
    list.push({
      instanceId: `rt_seal_${++this.nextInstanceSeq}` as BuffInstanceId,
      element: input.element,
      stacks: added,
      remainingSeconds: duration,
      provenance: input.provenance,
    })
    this.sealsByTarget.set(input.targetId, list)
    return added
  }

  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    for (const [targetId, list] of this.sealsByTarget.entries()) {
      const kept = list.filter((entry) => {
        entry.remainingSeconds -= dtSeconds
        return entry.remainingSeconds > 0 && entry.stacks > 0
      })
      if (kept.length > 0) this.sealsByTarget.set(targetId, kept)
      else this.sealsByTarget.delete(targetId)
    }
  }

  clearSealsForElement(targetId: string, element: ElementType): number {
    const list = this.sealsByTarget.get(targetId)
    if (!list || list.length === 0) return 0
    let cleared = 0
    const kept = list.filter((entry) => {
      if (entry.element === element) {
        cleared += Math.max(0, entry.stacks)
        return false
      }
      return true
    })
    if (kept.length > 0) this.sealsByTarget.set(targetId, kept)
    else this.sealsByTarget.delete(targetId)
    return Math.min(REACTION_MAX_STACKS, cleared)
  }

  getActiveSealBadges(targetId: string): ElementSealBadgeVisual[] {
    const list = this.sealsByTarget.get(targetId)
    if (!list || list.length === 0) return []
    const grouped = new Map<ElementType, { stacks: number; remainingSec: number }>()
    for (const entry of list) {
      if (entry.stacks <= 0 || entry.remainingSeconds <= 0) continue
      const prev = grouped.get(entry.element)
      if (!prev) {
        grouped.set(entry.element, {
          stacks: Math.min(REACTION_MAX_STACKS, entry.stacks),
          remainingSec: entry.remainingSeconds,
        })
      } else {
        prev.stacks = Math.min(REACTION_MAX_STACKS, prev.stacks + entry.stacks)
        prev.remainingSec = Math.max(prev.remainingSec, entry.remainingSeconds)
      }
    }
    return [...grouped.entries()].map(([element, data]) => ({
      element,
      stacks: data.stacks,
      remainingSec: Number(data.remainingSec.toFixed(2)),
    }))
  }

  getVisibleBoard(sourceId: string, targetId: string, hitGroupId?: string): ReactionBoard {
    const counts: Record<ElementType, number> = { wood: 0, fire: 0, earth: 0, metal: 0, water: 0 }
    const instances: Partial<Record<ElementType, BuffInstanceId>> = {}
    for (const entry of this.sealsByTarget.get(targetId) ?? []) {
      if (entry.stacks <= 0) continue
      if (!isSealVisibleToTrigger(entry.provenance, sourceId, hitGroupId, this.opts.areAllies)) continue
      counts[entry.element] = Math.min(REACTION_MAX_STACKS, counts[entry.element] + entry.stacks)
      instances[entry.element] ??= entry.instanceId
    }
    return {
      sourceId: sourceId as CombatEntityId,
      targetId: targetId as CombatEntityId,
      fireStacks: counts.fire,
      waterStacks: counts.water,
      woodStacks: counts.wood,
      metalStacks: counts.metal,
      earthStacks: counts.earth,
      instances,
    }
  }

  resolveHitPhase(input: {
    readonly targetId: string
    readonly appliedStacks: number
    readonly provenance: ElementalSealProvenance
    readonly phase: RealtimeHitPhase
  }): RealtimeHitPhaseResolution {
    const { phase, targetId } = input
    if (phase.element === 'physical') return { appliedStacks: 0, skipReason: 'physical_element' }
    if (Math.floor(input.appliedStacks) <= 0) return { appliedStacks: 0, skipReason: 'no_stack_gain' }

    const addedStacks = this.applySeal({
      targetId,
      element: phase.element,
      stacks: input.appliedStacks,
      provenance: input.provenance,
    })

    const capability = phase.capability ?? ALL_WUXING_REACTION_CAPABILITY
    if (!isReactionCapabilityAllowedForTrigger(capability, phase.element)) {
      return { appliedStacks: addedStacks, skipReason: 'capability_missing' }
    }

    const groupKey = `${phase.hitGroupId}|${targetId}`
    const currentGroupReactions = this.hitGroupCounts.get(groupKey) ?? 0
    if (currentGroupReactions >= this.maxReactionsPerHitGroup) {
      return { appliedStacks: addedStacks, skipReason: 'hit_group_reaction_limit' }
    }

    const board = this.getVisibleBoard(phase.sourceId, targetId, phase.hitGroupId)
    const bias = normalizeReactionBias(this.biasQuery.getFor(phase.sourceId as CombatEntityId, phase.element))
    const candidates = buildCandidates(phase.element, board, this.opts.reactions, bias).filter((c) =>
      isReactionCapabilityAllowedForCandidate(capability, c.definition),
    )
    const winner = selectCandidate(candidates)
    if (!winner) return { appliedStacks: addedStacks, skipReason: 'no_candidates' }

    const def = winner.definition
    const firstElem = def.relation === 'sinh' ? def.elements.parent! : def.elements.attacker!
    const secondElem = def.relation === 'sinh' ? def.elements.child! : def.elements.defender!
    const firstStacks = boardStacks(board, firstElem)
    const secondStacks = boardStacks(board, secondElem)
    const roleStacks: ReactionRoleStacks =
      def.relation === 'sinh'
        ? { parent: firstStacks, child: secondStacks }
        : { attacker: firstStacks, defender: secondStacks }

    const payoff = evaluatePayoffSteps(def, roleStacks)
    this.consumeSealElement(targetId, phase.sourceId, firstElem, phase.hitGroupId)
    if (def.relation === 'sinh') {
      this.applySeal({
        targetId,
        element: secondElem,
        stacks: Math.ceil(firstStacks / SINH_CONVERT_DIVISOR),
        provenance: { ...input.provenance, residualLockedHitGroupId: phase.hitGroupId },
      })
      if ((payoff.extendedChildDurationSec ?? 0) > 0) {
        const capSec = payoff.extendedChildMaxRemainingSec ?? this.defaultDurationSec
        for (const entry of this.sealsByTarget.get(targetId) ?? []) {
          if (entry.element === secondElem) {
            entry.remainingSeconds = Math.min(capSec, entry.remainingSeconds + payoff.extendedChildDurationSec!)
          }
        }
      }
    } else {
      this.consumeSealElement(targetId, phase.sourceId, secondElem, phase.hitGroupId)
    }
    this.hitGroupCounts.set(groupKey, currentGroupReactions + 1)

    return {
      appliedStacks: addedStacks,
      triggeredReaction: {
        reactionId: def.id,
        relation: def.relation,
        triggerElement: phase.element,
        parentOrAttackerElement: firstElem,
        childOrDefenderElement: secondElem,
        parentOrAttackerStacks: firstStacks,
        childOrDefenderStacks: secondStacks,
        payoff,
      },
    }
  }

  private consumeSealElement(targetId: string, sourceId: string, element: ElementType, hitGroupId: string): void {
    const list = this.sealsByTarget.get(targetId)
    if (!list) return
    const kept = list.filter((e) => !(e.element === element && isSealVisibleToTrigger(e.provenance, sourceId, hitGroupId, this.opts.areAllies)))
    if (kept.length > 0) this.sealsByTarget.set(targetId, kept)
    else this.sealsByTarget.delete(targetId)
  }
}
