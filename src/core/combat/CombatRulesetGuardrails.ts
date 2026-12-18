// Pure combat ruleset guardrails for Ho Tam critical mitigation (1.25x hard floor)
// and Online PvP anti-oneshot caps.

import { isPvpCombatContext, type CombatContext } from '../contracts/combat'

export const MIN_CRITICAL_DAMAGE_MULTIPLIER = 1.25
export const PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER = 2.25
export const PVP_SINGLE_HIT_MAX_HP_RATIO = 0.35

const MAX_CRIT_DAMAGE_REDUCTION = 0.45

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
