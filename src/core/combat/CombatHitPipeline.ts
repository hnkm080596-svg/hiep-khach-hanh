// Realtime combat hit request contract, event bus types, and EntityVitalsSystem / DoT owner.
// Live strike damage resolution runs exclusively through WuxiaDamagePipeline (9-step v3.2).

import type {
  CombatContext,
  CombatEntity,
  DamageComponentSpec,
  DamageType,
  HitResolutionMode,
} from '../contracts/combat'
import { EventBus } from '../foundation/eventBus'
import { EntityVitalsSystem, type VitalsEventMap } from './EntityVitalsSystem'

const DOT_RESISTANCE_FLOOR = -1.0
const DOT_RESISTANCE_CAP = 0.75

export interface CombatHitRequest {
  readonly hitGroupId: string
  readonly damageType: DamageType
  readonly combatContext?: CombatContext
  readonly components?: readonly DamageComponentSpec[]
  readonly powerMultiplier: number
  readonly flatBonusDamage?: number
  readonly armorPierceFraction?: number
  readonly armorShredFraction?: number
  readonly elementalPenetrationBonus?: number
  readonly scopedCritChanceBonus?: number
  readonly scopedCritDamageBonus?: number
  readonly attackerWeaponQualification?: number
  readonly attackerElementQualification?: number
  readonly defenderWeaponQualification?: number
  readonly spatialHitConfirmed?: boolean
  readonly unevadable?: boolean
  readonly hitResolutionMode?: HitResolutionMode
  readonly isBackstab?: boolean
  readonly extraDamageMultiplier?: number
  readonly isCriticalOverride?: boolean
  readonly isCounterwave?: boolean
  readonly ignoreResistance?: boolean
  readonly minTargetHp?: number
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

export class CombatHitPipeline {
  readonly vitals: EntityVitalsSystem
  private randomSource: () => number = () => Math.random()

  constructor(
    readonly eventBus: EventBus<CombatPipelineEventMap> = new EventBus<CombatPipelineEventMap>(),
    clockSeconds: () => number = () => 0,
  ) {
    this.vitals = new EntityVitalsSystem(eventBus, clockSeconds)
  }

  setRandomSource(rng: () => number): void {
    this.randomSource = rng
  }

  nextRandom(): number {
    return this.randomSource()
  }

  resetRuntime(): void {
    this.vitals.resetCooldowns()
  }

  applyDotDamage(
    target: CombatEntity,
    rawAmount: number,
    sourceId: string,
    effectId: string,
    minTargetHp?: number,
  ): number {
    const dotRes = Math.min(DOT_RESISTANCE_CAP, Math.max(DOT_RESISTANCE_FLOOR, target.stats.dotResistancePercent))
    const finalDot = Math.max(1, Math.round(Math.max(0, rawAmount) * (1 - dotRes)))
    const absorb = this.vitals.resolveLandedHitAbsorbAndDamage(target, {
      incomingDamage: finalDot,
      manaShieldFraction: 0,
      reason: 'dot',
      sourceId,
      minTargetHp,
    })
    const hpLost = absorb.hpDamage
    this.eventBus.emit('damage', {
      type: 'damage',
      sourceId,
      targetId: target.id,
      value: finalDot,
      hpDamage: hpLost,
      wardAbsorbed: absorb.wardAbsorbed,
      earthArmorAbsorbed: absorb.earthArmorAbsorbed,
      manaShieldAbsorbed: absorb.manaShieldAbsorbed,
      damageType: 'elemental',
      critical: false,
      effectId,
    })
    return hpLost
  }
}
