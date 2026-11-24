// Pure deterministic clock-driven Tier 4 Dual-Seal Conditional Affix evaluator
// (targetSeal x selfStack). Enforces ICD >= 2.0s, zero Math.random(), zero Date.now(),
// and zero sectId branching (Rule A13 pure).

import type { SkillSlotId } from '../contracts/combat'
import {
  MIN_DUAL_SEAL_ICD_SECONDS,
  type DualSealAffixDef,
  type DualSealTriggerEvent,
} from '../contracts/dualSealAffix'
import type { QualificationProfile } from '../contracts/qualifications'
import type { ResolvedCombatStats, StatModifier } from '../contracts/stats'
import type { ElementType } from '../foundation/element'
import { meetsQualificationRequirement } from '../stats/QualificationSystem'

interface AffixRuntimeSlot {
  readonly def: DualSealAffixDef
  selfStacks: number
  selfStackRemainingSec: number
  icdRemainingSec: number
  buffRemainingSec: number
}

export interface DualSealEventInput {
  readonly event: DualSealTriggerEvent
  readonly targetSealStacks: Partial<Readonly<Record<ElementType, number>>>
  readonly stats: ResolvedCombatStats
  readonly qualifications?: QualificationProfile
  readonly targetMpRatio?: number
}

export interface DualSealTriggerOutcome {
  readonly bonusDamage: number
  readonly shieldWard: number
  readonly restoreMp: number
  readonly targetMpDrainRatio: number
  readonly cooldownReduceBySlot: Partial<Record<SkillSlotId, number>>
  readonly healCutFraction: number
  readonly slowFraction: number
  readonly triggeredAffixIds: readonly string[]
}

const ELEMENT_POWER_KEY: Readonly<
  Record<ElementType, 'woodPower' | 'firePower' | 'earthPower' | 'metalPower' | 'waterPower'>
> = {
  wood: 'woodPower',
  fire: 'firePower',
  earth: 'earthPower',
  metal: 'metalPower',
  water: 'waterPower',
}

interface OutcomeAccumulator {
  bonusDamage: number
  shieldWard: number
  restoreMp: number
  targetMpDrainRatio: number
  healCutFraction: number
  slowFraction: number
  readonly cooldownReduceBySlot: Partial<Record<SkillSlotId, number>>
  readonly triggeredAffixIds: string[]
}

function accumulatePayoff(
  payoff: DualSealAffixDef['payoff'],
  stats: ResolvedCombatStats,
  acc: OutcomeAccumulator,
): void {
  const dmgRatio = payoff.bonusDamageMightRatio ?? 0
  if (dmgRatio > 0) {
    const elemPower = payoff.bonusDamageElement ? stats[ELEMENT_POWER_KEY[payoff.bonusDamageElement]] : 0
    acc.bonusDamage += Math.round((stats.might + elemPower) * dmgRatio)
  }
  acc.shieldWard += Math.round(stats.maxHp * (payoff.shieldWardMaxHpRatio ?? 0))
  acc.restoreMp += Math.round(stats.maxMp * (payoff.restoreMpMaxRatio ?? 0))
  acc.targetMpDrainRatio = Math.min(0.25, acc.targetMpDrainRatio + (payoff.targetMpDrainMaxRatio ?? 0))
  if (payoff.cooldownReduceSlot && (payoff.cooldownReduceSec ?? 0) > 0) {
    const prev = acc.cooldownReduceBySlot[payoff.cooldownReduceSlot] ?? 0
    acc.cooldownReduceBySlot[payoff.cooldownReduceSlot] = prev + payoff.cooldownReduceSec!
  }
  acc.healCutFraction = Math.max(acc.healCutFraction, payoff.healCutFraction ?? 0)
  acc.slowFraction = Math.max(acc.slowFraction, payoff.slowFraction ?? 0)
}

function emptyOutcome(): DualSealTriggerOutcome {
  return {
    bonusDamage: 0,
    shieldWard: 0,
    restoreMp: 0,
    targetMpDrainRatio: 0,
    cooldownReduceBySlot: {},
    healCutFraction: 0,
    slowFraction: 0,
    triggeredAffixIds: [],
  }
}

export class DualSealAffixRunner {
  private readonly slots = new Map<string, AffixRuntimeSlot>()

  syncActiveAffixes(affixes: readonly DualSealAffixDef[]): void {
    const nextIds = new Set(affixes.map((a) => a.affixId))
    for (const existingId of this.slots.keys()) {
      if (!nextIds.has(existingId)) {
        this.slots.delete(existingId)
      }
    }
    for (const def of affixes) {
      const existing = this.slots.get(def.affixId)
      if (existing) {
        this.slots.set(def.affixId, {
          def,
          selfStacks: Math.min(def.maxSelfStacks, existing.selfStacks),
          selfStackRemainingSec: existing.selfStackRemainingSec,
          icdRemainingSec: existing.icdRemainingSec,
          buffRemainingSec: existing.buffRemainingSec,
        })
      } else {
        this.slots.set(def.affixId, {
          def,
          selfStacks: 0,
          selfStackRemainingSec: 0,
          icdRemainingSec: 0,
          buffRemainingSec: 0,
        })
      }
    }
  }

  reset(): void {
    for (const slot of this.slots.values()) {
      slot.selfStacks = 0
      slot.selfStackRemainingSec = 0
      slot.icdRemainingSec = 0
      slot.buffRemainingSec = 0
    }
  }

  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    for (const slot of this.slots.values()) {
      if (slot.selfStackRemainingSec > 0) {
        slot.selfStackRemainingSec = Math.max(0, slot.selfStackRemainingSec - dtSeconds)
        if (slot.selfStackRemainingSec === 0) {
          slot.selfStacks = 0
        }
      }
      if (slot.icdRemainingSec > 0) {
        slot.icdRemainingSec = Math.max(0, slot.icdRemainingSec - dtSeconds)
      }
      if (slot.buffRemainingSec > 0) {
        slot.buffRemainingSec = Math.max(0, slot.buffRemainingSec - dtSeconds)
      }
    }
  }

  getActiveBuffModifiers(): StatModifier[] {
    const mods: StatModifier[] = []
    for (const slot of this.slots.values()) {
      if (slot.buffRemainingSec > 0 && slot.def.payoff.buffModifiers) {
        mods.push(...slot.def.payoff.buffModifiers)
      }
    }
    return mods
  }

  getAffixState(affixId: string): {
    readonly selfStacks: number
    readonly icdRemainingSec: number
    readonly buffRemainingSec: number
  } | null {
    const slot = this.slots.get(affixId)
    if (!slot) return null
    return {
      selfStacks: slot.selfStacks,
      icdRemainingSec: slot.icdRemainingSec,
      buffRemainingSec: slot.buffRemainingSec,
    }
  }

  evaluateEvent(input: DualSealEventInput): DualSealTriggerOutcome {
    if (this.slots.size === 0) return emptyOutcome()
    const acc: OutcomeAccumulator = {
      bonusDamage: 0,
      shieldWard: 0,
      restoreMp: 0,
      targetMpDrainRatio: 0,
      healCutFraction: 0,
      slowFraction: 0,
      cooldownReduceBySlot: {},
      triggeredAffixIds: [],
    }

    for (const slot of this.slots.values()) {
      const { def } = slot
      if (def.buildStackOnEvent === input.event) {
        slot.selfStacks = Math.min(def.maxSelfStacks, slot.selfStacks + 1)
        slot.selfStackRemainingSec = def.selfStackDecaySec
      }
      if (!this.canTrigger(slot, input)) continue

      slot.selfStacks = Math.max(0, slot.selfStacks - def.consumeSelfStacks)
      if (slot.selfStacks === 0) slot.selfStackRemainingSec = 0
      slot.icdRemainingSec = Math.max(MIN_DUAL_SEAL_ICD_SECONDS, def.icdSeconds)
      if ((def.payoff.buffDurationSec ?? 0) > 0 && def.payoff.buffModifiers?.length) {
        slot.buffRemainingSec = def.payoff.buffDurationSec!
      }
      acc.triggeredAffixIds.push(def.affixId)
      accumulatePayoff(def.payoff, input.stats, acc)
    }

    return acc
  }

  private canTrigger(slot: AffixRuntimeSlot, input: DualSealEventInput): boolean {
    const { def } = slot
    if (def.triggerEvent !== input.event) return false
    if (slot.icdRemainingSec > 0) return false
    if (slot.selfStacks < def.requiredSelfStacks) return false
    const targetStacks = input.targetSealStacks[def.requiredTargetSeal] ?? 0
    if (targetStacks < def.requiredTargetSealStacks) return false
    if (def.maxTargetMpRatio !== undefined) {
      const mpRatio = input.targetMpRatio ?? 1
      if (mpRatio > def.maxTargetMpRatio) return false
    }
    return meetsQualificationRequirement(input.qualifications, def.qualificationRequirement)
  }
}
