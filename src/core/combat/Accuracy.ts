// Accuracy vs Evasion, hyperbolic K_zone armor mitigation, element resistance,
// and Wuxia realm pressure helpers (cleanly decoupled from legacy area tables).

import {
  computeHyperbolicRate,
  computeZoneK,
  DEFAULT_RATING_BASE_K,
} from '../stats/HyperbolicRating'

export const MIN_HIT_CHANCE = 0.05
const MAX_ARMOR_MITIGATION = 0.75
const ELEMENT_RESISTANCE_FLOOR = -1.0
const ELEMENT_RESISTANCE_CAP = 0.75

const MAX_REALM_GAP = 5
const PRESSURE_STEP_PER_GRADE = 0.2
const HIGH_TO_LOW_PRESSURE_PER_GAP = 1.0
const LOW_TO_HIGH_PRESSURE_PER_GAP = 0.5
const LOW_TO_HIGH_FLOOR = 0.1

// Accuracy vs Evasion contest with a 5% hit-chance floor.
export function getHitChance(accuracyRating: number, evasionRating: number): number {
  const safeAcc = Number.isFinite(accuracyRating) ? Math.max(0, accuracyRating) : 0
  const safeEva = Number.isFinite(evasionRating) ? Math.max(0, evasionRating) : 0
  const denominator = safeAcc + safeEva
  const raw = denominator <= 0 ? 1 : safeAcc / denominator
  return Math.min(1, Math.max(MIN_HIT_CHANCE, raw))
}

// Computes physical mitigation against exponential K_zone = baseK * 10^zoneTierIndex.
export function getArmorMitigationPercent(
  defenseRating: number,
  zoneTierIndex: number,
  armorPierceFraction = 0,
): number {
  if (!Number.isFinite(defenseRating) || defenseRating <= 0) {
    return 0
  }
  const pierce = Number.isFinite(armorPierceFraction)
    ? Math.min(1, Math.max(0, armorPierceFraction))
    : 0
  const kZone = computeZoneK(DEFAULT_RATING_BASE_K, zoneTierIndex)
  const baseMitigation = computeHyperbolicRate(defenseRating, MAX_ARMOR_MITIGATION, kZone)
  return baseMitigation * (1 - pierce)
}

export function getElementResistanceMitigation(
  resistance: number,
  penetration: number,
): number {
  const safeRes = Number.isFinite(resistance) ? resistance : 0
  const safePen = Number.isFinite(penetration) ? Math.max(0, penetration) : 0
  const net = (safeRes - safePen) / 100
  return Math.min(ELEMENT_RESISTANCE_CAP, Math.max(ELEMENT_RESISTANCE_FLOOR, net))
}

export function getRealmPressureMultiplier(
  sourceRealmIndex: number,
  targetRealmIndex: number,
  weakerBreakthroughGrade = 1,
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
  if (gap > 0) {
    return 1 + gap * HIGH_TO_LOW_PRESSURE_PER_GAP * remaining
  }
  const lowered = 1 - Math.abs(gap) * LOW_TO_HIGH_PRESSURE_PER_GAP * remaining
  return Math.min(1, Math.max(LOW_TO_HIGH_FLOOR, lowered))
}
