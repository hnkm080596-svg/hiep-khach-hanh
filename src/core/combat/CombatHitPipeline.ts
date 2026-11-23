// Quarantined real-time 2.5D combat hit pipeline with explicit 2-layer evade:
// Layer 1 (2.5D spatial collision / reach) -> Layer 2 (Accuracy vs Evasion contest).
// Delegates all vitals mutations strictly to EntityVitalsSystem.

import type {
  CombatEntity,
  CombatHitOutcome,
  DamageComponentSpec,
  DamageType,
} from '../contracts/combat'
import type { ElementType } from '../foundation/element'
import { EventBus } from '../foundation/eventBus'
import {
  getArmorMitigationPercent,
  getElementResistanceMitigation,
  getHitChance,
  getRealmPressureMultiplier,
} from './Accuracy'
import { EntityVitalsSystem, type VitalsEventMap } from './EntityVitalsSystem'

const BLOCK_HARD_CAP = 0.9
const DOT_RESISTANCE_FLOOR = -1.0
const DOT_RESISTANCE_CAP = 0.75
const REALTIME_HP_LEECH_CAP_PER_SECOND = 0.015

export interface CombatHitRequest {
  readonly hitGroupId: string
  readonly damageType: DamageType
  readonly components?: readonly DamageComponentSpec[]
  readonly powerMultiplier: number
  readonly flatBonusDamage?: number
  readonly armorPierceFraction?: number
  readonly elementalPenetrationBonus?: number
  readonly scopedCritChanceBonus?: number
  readonly scopedCritDamageBonus?: number
  readonly spatialHitConfirmed?: boolean
  readonly unevadable?: boolean
  readonly isCriticalOverride?: boolean
  readonly isCounterwave?: boolean
  readonly ignoreResistance?: boolean
}

export type CombatPipelineEventMap = VitalsEventMap & {
  hit: { readonly type: 'hit'; readonly sourceId: string; readonly targetId: string }
  dodge: {
    readonly type: 'dodge'
    readonly sourceId: string
    readonly targetId: string
    readonly evadeLayer: 'spatial_miss' | 'accuracy_evasion'
  }
  critical: { readonly type: 'critical'; readonly sourceId: string; readonly targetId: string }
  block: { readonly type: 'block'; readonly sourceId: string; readonly targetId: string }
  damage: {
    readonly type: 'damage'
    readonly sourceId: string
    readonly targetId: string
    readonly value: number
    readonly hpDamage: number
    readonly wardAbsorbed: number
    readonly earthArmorAbsorbed: number
    readonly manaShieldAbsorbed: number
    readonly damageType: DamageType
    readonly critical: boolean
    readonly effectId?: string
  }
}

const ELEMENT_STAT_KEYS: Readonly<
  Record<
    ElementType,
    {
      readonly power: 'woodPower' | 'firePower' | 'earthPower' | 'metalPower' | 'waterPower'
      readonly res:
        | 'woodResistance'
        | 'fireResistance'
        | 'earthResistance'
        | 'metalResistance'
        | 'waterResistance'
      readonly pen:
        | 'woodPenetration'
        | 'firePenetration'
        | 'earthPenetration'
        | 'metalPenetration'
        | 'waterPenetration'
    }
  >
> = {
  wood: { power: 'woodPower', res: 'woodResistance', pen: 'woodPenetration' },
  fire: { power: 'firePower', res: 'fireResistance', pen: 'firePenetration' },
  earth: { power: 'earthPower', res: 'earthResistance', pen: 'earthPenetration' },
  metal: { power: 'metalPower', res: 'metalResistance', pen: 'metalPenetration' },
  water: { power: 'waterPower', res: 'waterResistance', pen: 'waterPenetration' },
}

class RealtimeLeechLimiter {
  private readonly buckets = new Map<string, { used: number; ts: number }>()

  grant(entityId: string, maxValue: number, requested: number, nowSeconds: number): number {
    if (!entityId || maxValue <= 0 || requested <= 0 || !Number.isFinite(nowSeconds)) return 0
    const cap = maxValue * REALTIME_HP_LEECH_CAP_PER_SECOND
    const prev = this.buckets.get(entityId)
    let used = 0
    let ts = nowSeconds
    if (prev) {
      used = Math.max(0, Math.min(cap, prev.used) - Math.max(0, nowSeconds - prev.ts) * cap)
      ts = Math.max(prev.ts, nowSeconds)
    }
    const granted = Math.min(requested, Math.max(0, cap - used))
    this.buckets.set(entityId, { used: used + granted, ts })
    return granted
  }

  reset(): void {
    this.buckets.clear()
  }
}

function applyEndurance(damage: number, threshold: number, percent: number): number {
  if (threshold <= 0 || percent <= 0) return damage
  return damage <= threshold ? damage * (1 - percent) : damage - threshold * percent
}

export class CombatHitPipeline {
  readonly vitals: EntityVitalsSystem
  private readonly leechLimiter = new RealtimeLeechLimiter()
  private randomSource: () => number = () => Math.random()
  private clockSeconds: () => number = () => 0

  constructor(
    readonly eventBus: EventBus<CombatPipelineEventMap> = new EventBus<CombatPipelineEventMap>(),
    clockSeconds: () => number = () => 0,
  ) {
    this.clockSeconds = clockSeconds
    this.vitals = new EntityVitalsSystem(eventBus, clockSeconds)
  }

  setRandomSource(rng: () => number): void {
    this.randomSource = rng
  }

  setClockSeconds(clockSeconds: () => number): void {
    this.clockSeconds = clockSeconds
  }

  resetRuntime(): void {
    this.vitals.resetCooldowns()
    this.leechLimiter.reset()
  }

  resolveActionHit(
    source: CombatEntity,
    target: CombatEntity,
    request: CombatHitRequest,
  ): CombatHitOutcome {
    if (request.spatialHitConfirmed === false) {
      return this.buildMissOutcome(source, target, request, 'spatial_miss', false)
    }

    const hitChance = getHitChance(source.stats.accuracyRating, target.stats.evasionRating)
    if (!request.unevadable && this.randomSource() >= hitChance) {
      return this.buildMissOutcome(source, target, request, 'accuracy_evasion', true)
    }

    const ignoreRes =
      request.ignoreResistance === true ||
      this.randomSource() < Math.min(1, Math.max(0, source.stats.chanceToIgnoreResistance))
    const baseDamage = this.computeBaseDamage(source, target, request, ignoreRes)
    const isCritical =
      request.isCriticalOverride ??
      this.rollCritical(source, target, request.scopedCritChanceBonus ?? 0)

    const realmMult = getRealmPressureMultiplier(
      source.realmIndex,
      target.realmIndex,
      source.realmIndex > target.realmIndex ? target.breakthroughGrade : source.breakthroughGrade,
    )
    const critMult = isCritical
      ? Math.max(1, source.stats.criticalDamage + (request.scopedCritDamageBonus ?? 0))
      : 1
    const skillBonus = 1 + Math.max(0, source.stats.skillDamagePercent)
    const preBlock =
      (baseDamage * Math.max(0, request.powerMultiplier) + (request.flatBonusDamage ?? 0)) *
      skillBonus *
      realmMult *
      critMult

    const blocked = this.randomSource() < Math.min(BLOCK_HARD_CAP, Math.max(0, target.stats.blockChance))
    const afterBlock = blocked
      ? preBlock * (1 - Math.min(0.75, Math.max(0, target.stats.blockEffectiveness)))
      : preBlock
    const afterEndurance = applyEndurance(
      afterBlock,
      target.stats.enduranceThreshold,
      Math.min(0.75, Math.max(0, target.stats.endurancePercent)),
    )
    const finalMult =
      (1 + Math.max(-1, source.stats.finalDamagePercent)) *
      (1 - Math.min(0.75, Math.max(-1, target.stats.finalDamageReductionPercent)))
    const finalDamage = Math.max(1, Math.round(afterEndurance * Math.max(0, finalMult)))

    this.emitHitSignals(source, target, isCritical, blocked)
    const nativeWardBefore = target.currentWard
    const absorb = this.vitals.resolveLandedHitAbsorbAndDamage(target, {
      incomingDamage: finalDamage,
      manaShieldFraction: target.stats.manaShieldPercent,
      reason: 'damage',
      sourceId: source.id,
    })

    this.eventBus.emit('damage', {
      type: 'damage',
      sourceId: source.id,
      targetId: target.id,
      value: finalDamage,
      hpDamage: absorb.hpDamage,
      wardAbsorbed: absorb.wardAbsorbed,
      earthArmorAbsorbed: absorb.earthArmorAbsorbed,
      manaShieldAbsorbed: absorb.manaShieldAbsorbed,
      damageType: request.damageType,
      critical: isCritical,
    })
    this.applyPostHitTriggers(source, target, absorb.hpDamage, nativeWardBefore, request)

    return {
      sourceId: source.id,
      targetId: target.id,
      hitGroupId: request.hitGroupId,
      outcome: absorb.hpDamage > 0 ? 'taken' : 'absorbed',
      damageType: request.damageType,
      rawDamage: finalDamage,
      finalDamage,
      hpDamage: absorb.hpDamage,
      earthArmorAbsorbed: absorb.earthArmorAbsorbed,
      externalWardAbsorbed: absorb.externalWardAbsorbed,
      wardAbsorbed: absorb.wardAbsorbed,
      manaShieldAbsorbed: absorb.manaShieldAbsorbed,
      critical: isCritical,
      dodged: false,
      blocked,
      evadeLayer: 'none',
      targetKilled: !target.alive,
    }
  }

  applyReactionDamage(target: CombatEntity, rawAmount: number, sourceId: string): number {
    const safeAmount = Math.max(1, Math.round(Number.isFinite(rawAmount) ? rawAmount : 0))
    return this.applyNonHitChannelDamage(target, safeAmount, sourceId, 'reaction', 'reaction')
  }

  applyDotDamage(target: CombatEntity, rawAmount: number, sourceId: string, effectId: string): number {
    const dotRes = Math.min(DOT_RESISTANCE_CAP, Math.max(DOT_RESISTANCE_FLOOR, target.stats.dotResistancePercent))
    const finalDot = Math.max(1, Math.round(Math.max(0, rawAmount) * (1 - dotRes)))
    return this.applyNonHitChannelDamage(target, finalDot, sourceId, 'dot', effectId)
  }

  private applyNonHitChannelDamage(
    target: CombatEntity,
    finalAmount: number,
    sourceId: string,
    reason: 'reaction' | 'dot',
    effectId: string,
  ): number {
    const hpLost = this.vitals.applyDirectDamage(target, finalAmount, reason, sourceId)
    this.eventBus.emit('damage', {
      type: 'damage',
      sourceId,
      targetId: target.id,
      value: finalAmount,
      hpDamage: hpLost,
      wardAbsorbed: Math.max(0, finalAmount - hpLost),
      earthArmorAbsorbed: 0,
      manaShieldAbsorbed: 0,
      damageType: 'elemental',
      critical: false,
      effectId,
    })
    return hpLost
  }

  private buildMissOutcome(
    source: CombatEntity,
    target: CombatEntity,
    request: CombatHitRequest,
    evadeLayer: 'spatial_miss' | 'accuracy_evasion',
    dodged: boolean,
  ): CombatHitOutcome {
    this.eventBus.emit('dodge', { type: 'dodge', sourceId: source.id, targetId: target.id, evadeLayer })
    return {
      sourceId: source.id,
      targetId: target.id,
      hitGroupId: request.hitGroupId,
      outcome: 'miss',
      damageType: request.damageType,
      rawDamage: 0,
      finalDamage: 0,
      hpDamage: 0,
      earthArmorAbsorbed: 0,
      externalWardAbsorbed: 0,
      wardAbsorbed: 0,
      manaShieldAbsorbed: 0,
      critical: false,
      dodged,
      blocked: false,
      evadeLayer,
      targetKilled: false,
    }
  }

  private computeBaseDamage(
    source: CombatEntity,
    target: CombatEntity,
    request: CombatHitRequest,
    ignoreResistance: boolean,
  ): number {
    const zoneTier = Math.max(source.zoneTierIndex, target.zoneTierIndex)
    const pierce = request.armorPierceFraction ?? 0
    const components = request.components

    if (request.damageType === 'elemental' && components && components.length > 0) {
      let total = 0
      for (const comp of components) {
        total += this.computeComponentDamage(
          source,
          target,
          comp,
          zoneTier,
          pierce,
          ignoreResistance,
          request.elementalPenetrationBonus ?? 0,
        )
      }
      return total
    }
    if (request.damageType === 'primordial') {
      return Math.max(0, source.stats.might + source.stats.primordialPower)
    }
    const mitigation = ignoreResistance ? 0 : getArmorMitigationPercent(target.stats.defense, zoneTier, pierce)
    return Math.max(0, source.stats.might * (1 - mitigation))
  }

  private computeComponentDamage(
    source: CombatEntity,
    target: CombatEntity,
    comp: DamageComponentSpec,
    zoneTier: number,
    pierce: number,
    ignoreResistance: boolean,
    penBonus: number,
  ): number {
    if (comp.kind === 'primordial') {
      return Math.max(0, source.stats.might + source.stats.primordialPower) * comp.ratio
    }
    if (comp.kind === 'physical') {
      const mitigation = ignoreResistance ? 0 : getArmorMitigationPercent(target.stats.defense, zoneTier, pierce)
      return Math.max(0, source.stats.might * (1 - mitigation)) * comp.ratio
    }
    const keys = ELEMENT_STAT_KEYS[comp.element!]
    const power = source.stats.might + source.stats[keys.power]
    const mitigation = ignoreResistance
      ? 0
      : getElementResistanceMitigation(target.stats[keys.res], source.stats[keys.pen] + penBonus)
    return Math.max(0, power * (1 - mitigation)) * comp.ratio
  }

  private rollCritical(source: CombatEntity, target: CombatEntity, bonusChance: number): boolean {
    const chance = Math.min(1, Math.max(0, source.stats.criticalRate + bonusChance - target.stats.criticalAvoidance))
    return this.randomSource() < chance
  }

  private emitHitSignals(source: CombatEntity, target: CombatEntity, critical: boolean, blocked: boolean): void {
    if (critical) this.eventBus.emit('critical', { type: 'critical', sourceId: source.id, targetId: target.id })
    if (blocked) this.eventBus.emit('block', { type: 'block', sourceId: source.id, targetId: target.id })
    this.eventBus.emit('hit', { type: 'hit', sourceId: source.id, targetId: target.id })
  }

  private applyPostHitTriggers(
    source: CombatEntity,
    target: CombatEntity,
    hpDamage: number,
    nativeWardBefore: number,
    request: CombatHitRequest,
  ): void {
    if (hpDamage > 0 && source.stats.leechPercent > 0 && source.alive) {
      const rawLeech = hpDamage * Math.min(0.25, Math.max(0, source.stats.leechPercent))
      const cappedLeech = this.leechLimiter.grant(source.id, source.maxHp, rawLeech, this.clockSeconds())
      if (cappedLeech > 0) this.vitals.applyHealing(source, cappedLeech, 'leech', source.id)
    }
    if (
      !request.isCounterwave &&
      nativeWardBefore > 0 &&
      target.currentWard <= 0 &&
      target.stats.wardBreakDamagePercent > 0 &&
      source.alive
    ) {
      const kickback = Math.max(1, target.stats.wardMax * target.stats.wardBreakDamagePercent)
      this.vitals.applyDirectDamage(source, kickback, 'ward_break', target.id)
    }
  }
}
