// Ngu Can (Five Base Stats) per-realm ceiling with Hidden Extreme Body Realm +10% bonus.
// Preserves 2-decimal precision cleanly without integer truncation.

import {
  FIVE_BASE_STAT_EXTREME_MAX,
  FIVE_BASE_STAT_KEYS,
  FIVE_BASE_STAT_MIN,
  type FiveBaseStats,
} from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

const HIDDEN_BODY_CAP_BONUS_PER_REALM = 0.1
const MAX_HIDDEN_BODY_REALMS = 4

// Per-realm base Ngu Can caps aligned with Coordinator Ruling #38:
// postnatal starts at 10 -> cap 20 (+10 growth headroom), then x10 per realm.
const REALM_BASE_STAT_CAP: Readonly<Record<RealmId, number>> = {
  postnatal: 20,
  innate: 100,
  grandmaster: 1_000,
  great_grandmaster: 10_000,
  martial_sovereign: 100_000,
  martial_monarch: 1_000_000,
}

export function roundStat2Decimal(value: number): number {
  if (!Number.isFinite(value)) return FIVE_BASE_STAT_MIN
  return Math.round(value * 100) / 100
}

export function getBaseStatCapForRealm(realmId: RealmId): number {
  return REALM_BASE_STAT_CAP[realmId] ?? REALM_BASE_STAT_CAP.postnatal
}

export function getEffectiveMainStatCap(
  realmId: RealmId,
  completedHiddenBodyRealmsCount: number,
): number {
  const baseCap = getBaseStatCapForRealm(realmId)
  const safeHiddenCount = Number.isFinite(completedHiddenBodyRealmsCount)
    ? Math.max(0, Math.min(MAX_HIDDEN_BODY_REALMS, Math.floor(completedHiddenBodyRealmsCount)))
    : 0
  const rawEffective = baseCap * (1 + safeHiddenCount * HIDDEN_BODY_CAP_BONUS_PER_REALM)
  const hardCeiling =
    getRealmTierIndex(realmId) <= 3 ? FIVE_BASE_STAT_EXTREME_MAX : rawEffective
  return roundStat2Decimal(Math.min(hardCeiling, rawEffective))
}

function clampNguCanStat(
  value: number,
  realmId: RealmId,
  completedHiddenBodyRealmsCount = 0,
): number {
  const cap = getEffectiveMainStatCap(realmId, completedHiddenBodyRealmsCount)
  if (!Number.isFinite(value)) return FIVE_BASE_STAT_MIN
  return roundStat2Decimal(Math.min(cap, Math.max(FIVE_BASE_STAT_MIN, value)))
}

export function applyCappedNguCanGains(
  stats: FiveBaseStats,
  deltas: Readonly<Partial<FiveBaseStats>>,
  realmId: RealmId,
  completedHiddenBodyRealmsCount = 0,
): { readonly nextStats: FiveBaseStats; readonly appliedDelta: FiveBaseStats } {
  const next = { ...stats }
  const applied = { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 }
  for (const key of FIVE_BASE_STAT_KEYS) {
    const rawDelta = deltas[key] ?? 0
    if (!Number.isFinite(rawDelta) || rawDelta <= 0) continue
    const before = stats[key]
    const clampedNext = clampNguCanStat(before + rawDelta, realmId, completedHiddenBodyRealmsCount)
    const effectiveNext = Math.max(before, clampedNext)
    next[key] = effectiveNext
    applied[key] = roundStat2Decimal(Math.max(0, effectiveNext - before))
  }
  return { nextStats: next, appliedDelta: applied }
}
