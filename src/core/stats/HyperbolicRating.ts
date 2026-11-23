// Unified exponential K_zone rating scale and hyperbolic diminishing-return curve.
// Implements: Effect% = Cap * Rating / (Rating + K_zone), where K_zone = baseK * 10^zoneTierIndex.

import type { ZoneRatingScale } from '../contracts/stats'

export const DEFAULT_RATING_BASE_K = 250
const MAX_ZONE_TIER_INDEX = 5

function clampZoneTierIndex(zoneTierIndex: number): number {
  if (!Number.isFinite(zoneTierIndex)) {
    return 0
  }
  return Math.min(MAX_ZONE_TIER_INDEX, Math.max(0, Math.floor(zoneTierIndex)))
}

export function computeZoneK(baseK: number, zoneTierIndex: number): number {
  const safeBase = Number.isFinite(baseK) && baseK > 0 ? baseK : DEFAULT_RATING_BASE_K
  const tier = clampZoneTierIndex(zoneTierIndex)
  return safeBase * Math.pow(10, tier)
}

export function buildZoneRatingScale(
  zoneTierIndex: number,
  baseK: number = DEFAULT_RATING_BASE_K,
): ZoneRatingScale {
  const tier = clampZoneTierIndex(zoneTierIndex)
  const safeBase = Number.isFinite(baseK) && baseK > 0 ? baseK : DEFAULT_RATING_BASE_K
  const scaleFactor = Math.pow(10, tier)
  return {
    zoneTierIndex: tier,
    baseK: safeBase,
    scaleFactor,
    kZone: safeBase * scaleFactor,
  }
}

export function computeHyperbolicRate(
  rating: number,
  cap: number,
  kZone: number,
): number {
  if (
    !Number.isFinite(rating) ||
    rating <= 0 ||
    !Number.isFinite(cap) ||
    cap <= 0 ||
    !Number.isFinite(kZone) ||
    kZone <= 0
  ) {
    return 0
  }
  const value = cap * (rating / (rating + kZone))
  if (!Number.isFinite(value)) {
    return 0
  }
  return Math.min(cap, Math.max(0, value))
}
