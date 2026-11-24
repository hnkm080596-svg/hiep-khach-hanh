// Accuracy vs Evasion, hyperbolic K_zone armor mitigation, element resistance,
// and Wuxia realm pressure helpers with PvE vs Online PvP (duel/convoy) guardrails.

import { isPvpCombatContext, type CombatContext } from '../contracts/combat'
import {
  computeHyperbolicRate,
  computeZoneK,
  DEFAULT_RATING_BASE_K,
} from '../stats/HyperbolicRating'

export const MIN_HIT_CHANCE = 0.05
export const MIN_HIT_CHANCE_PVP = 0.35
export const PVP_REALM_PRESSURE_MIN = 0.85
export const PVP_REALM_PRESSURE_MAX = 1.15

const MAX_ARMOR_MITIGATION = 0.75
const MAX_ARMOR_PIERCE_PVP = 0.6
const ELEMENT_RESISTANCE_FLOOR = -1.0
const ELEMENT_RESISTANCE_FLOOR_PVP = -0.5
const ELEMENT_RESISTANCE_CAP = 0.75

const MAX_REALM_GAP = 5
const PRESSURE_STEP_PER_GRADE = 0.2
const HIGH_TO_LOW_PRESSURE_PER_GAP = 1.0
const LOW_TO_HIGH_PRESSURE_PER_GAP = 0.5
const LOW_TO_HIGH_FLOOR = 0.1
const PVP_PRESSURE_PER_GAP = 0.05

// Accuracy vs Evasion contest: 5% floor in PvE, 35% floor in PvP duel/convoy.
export function getHitChance(
  accuracyRating: number,
  evasionRating: number,
  combatContext: CombatContext = 'pve',
): number {
  const safeAcc = Number.isFinite(accuracyRating) ? Math.max(0, accuracyRating) : 0
  const safeEva = Number.isFinite(evasionRating) ? Math.max(0, evasionRating) : 0
  const denominator = safeAcc + safeEva
  const raw = denominator <= 0 ? 1 : safeAcc / denominator
  const floor = isPvpCombatContext(combatContext) ? MIN_HIT_CHANCE_PVP : MIN_HIT_CHANCE
  return Math.min(1, Math.max(floor, raw))
}

// Computes physical mitigation against exponential K_zone = baseK * 10^zoneTierIndex.
export function getArmorMitigationPercent(
  defenseRating: number,
  zoneTierIndex: number,
  armorPierceFraction = 0,
  combatContext: CombatContext = 'pve',
): number {
  if (!Number.isFinite(defenseRating) || defenseRating <= 0) {
    return 0
  }
  const pierceCap = isPvpCombatContext(combatContext) ? MAX_ARMOR_PIERCE_PVP : 1
  const pierce = Number.isFinite(armorPierceFraction)
    ? Math.min(pierceCap, Math.max(0, armorPierceFraction))
    : 0
  const kZone = computeZoneK(DEFAULT_RATING_BASE_K, zoneTierIndex)
  const baseMitigation = computeHyperbolicRate(defenseRating, MAX_ARMOR_MITIGATION, kZone)
  return baseMitigation * (1 - pierce)
}

export function getElementResistanceMitigation(
  resistance: number,
  penetration: number,
  combatContext: CombatContext = 'pve',
): number {
  const safeRes = Number.isFinite(resistance) ? resistance : 0
  const safePen = Number.isFinite(penetration) ? Math.max(0, penetration) : 0
  const net = (safeRes - safePen) / 100
  const floor = isPvpCombatContext(combatContext)
    ? ELEMENT_RESISTANCE_FLOOR_PVP
    : ELEMENT_RESISTANCE_FLOOR
  return Math.min(ELEMENT_RESISTANCE_CAP, Math.max(floor, net))
}

export function getRealmPressureMultiplier(
  sourceRealmIndex: number,
  targetRealmIndex: number,
  weakerBreakthroughGrade = 1,
  combatContext: CombatContext = 'pve',
): number {
  const rawGap = sourceRealmIndex - targetRealmIndex
  const gap = Math.min(MAX_REALM_GAP, Math.max(-MAX_REALM_GAP, Math.round(rawGap)))
  if (gap === 0 || !Number.isFinite(gap)) {
    return 1
  }
  const safeGrade = Number.isFinite(weakerBreakthroughGrade)
    ? Math.min(6, Math.max(1, Math.round(weakerBreakthroughGrade)))
    : 1
  const remaining = Math.min(1, Math.max(0, 1 - (safeGrade - 1) * PRESSURE_STEP_PER_GRADE))
  if (isPvpCombatContext(combatContext)) {
    const rawPvp = 1 + gap * PVP_PRESSURE_PER_GAP * remaining
    return Math.min(PVP_REALM_PRESSURE_MAX, Math.max(PVP_REALM_PRESSURE_MIN, rawPvp))
  }
  if (gap > 0) {
    return 1 + gap * HIGH_TO_LOW_PRESSURE_PER_GAP * remaining
  }
  const lowered = 1 - Math.abs(gap) * LOW_TO_HIGH_PRESSURE_PER_GAP * remaining
  return Math.min(1, Math.max(LOW_TO_HIGH_FLOOR, lowered))
}
