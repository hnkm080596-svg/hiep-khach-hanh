// Pure combat ruleset guardrails for Ho Tam critical mitigation (1.25x hard floor),
// Tier 1 Specialization/Same-Style Dissolve scaling, and Online PvP anti-oneshot caps.

import { isPvpCombatContext, type CombatContext } from '../contracts/combat'
import {
  computeSameStyleDissolveReduction,
  computeSpecializationBonus,
} from '../stats/QualificationSystem'

export const MIN_CRITICAL_DAMAGE_MULTIPLIER = 1.25
export const PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER = 2.25
export const PVP_SINGLE_HIT_MAX_HP_RATIO = 0.35
const PVE_BLOCK_HARD_CAP = 0.9
const PVP_BLOCK_HARD_CAP = 0.6

const MAX_CRIT_DAMAGE_REDUCTION = 0.45
const REALTIME_HP_LEECH_CAP_PER_SECOND = 0.015

export class RealtimeLeechLimiter {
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

export function resolveEffectiveCritMultiplier(input: {
  readonly baseCriticalDamage: number
  readonly scopedCritDamageBonus?: number
  readonly targetCritDamageReductionPercent: number
  readonly combatContext?: CombatContext
}): number {
  const baseCrit = Number.isFinite(input.baseCriticalDamage) ? input.baseCriticalDamage : 1.5
  const scoped = Number.isFinite(input.scopedCritDamageBonus ?? 0) ? (input.scopedCritDamageBonus ?? 0) : 0
  const guardRed = Number.isFinite(input.targetCritDamageReductionPercent)
    ? Math.min(MAX_CRIT_DAMAGE_REDUCTION, Math.max(0, input.targetCritDamageReductionPercent))
    : 0
  const reduced = Math.max(MIN_CRITICAL_DAMAGE_MULTIPLIER, baseCrit + scoped - guardRed)
  if (isPvpCombatContext(input.combatContext)) {
    return Math.min(PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER, reduced)
  }
  return reduced
}

export function resolveBlockChanceCap(combatContext?: CombatContext): number {
  return isPvpCombatContext(combatContext) ? PVP_BLOCK_HARD_CAP : PVE_BLOCK_HARD_CAP
}

export function resolveQualificationDamageMultiplier(input: {
  readonly attackerWeaponQualification?: number
  readonly attackerElementQualification?: number
  readonly defenderWeaponQualification?: number
  readonly zoneTierIndex: number
}): number {
  const specBonus = computeSpecializationBonus({
    weaponQualification: input.attackerWeaponQualification,
    elementQualification: input.attackerElementQualification,
    zoneTierIndex: input.zoneTierIndex,
  })
  const dissolve = computeSameStyleDissolveReduction({
    defenderQualification: input.defenderWeaponQualification,
    attackerQualification: input.attackerWeaponQualification,
    zoneTierIndex: input.zoneTierIndex,
  })
  return (1 + specBonus) * (1 - dissolve)
}

export function applyCombatContextDamageCap(
  finalDamage: number,
  targetMaxHp: number,
  combatContext?: CombatContext,
): number {
  const safeDamage = Math.max(1, Math.round(Number.isFinite(finalDamage) ? finalDamage : 1))
  if (!isPvpCombatContext(combatContext)) {
    return safeDamage
  }
  const safeMaxHp = Number.isFinite(targetMaxHp) && targetMaxHp > 0 ? targetMaxHp : 1
  const singleHitCap = Math.max(1, Math.floor(safeMaxHp * PVP_SINGLE_HIT_MAX_HP_RATIO))
  return Math.min(safeDamage, singleHitCap)
}
