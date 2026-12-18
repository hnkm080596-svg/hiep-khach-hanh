// Ngu Can (Five Base Stats) global safety ceiling under Phuong An 2 (Zero intermediate realm walls).
// Preserves 2-decimal precision cleanly without integer truncation.

import {
  FIVE_BASE_STAT_EXTREME_MAX,
  FIVE_BASE_STAT_KEYS,
  FIVE_BASE_STAT_MIN,
  type FiveBaseStats,
} from '../contracts/stats'
import type { RealmId } from '../foundation/realm'

export function roundStat2Decimal(value: number): number {
  if (!Number.isFinite(value)) return FIVE_BASE_STAT_MIN
  return Math.round(value * 100) / 100
}

export function getEffectiveMainStatCap(
  _realmId?: RealmId,
  _completedHiddenBodyRealmsCount = 0,
): number {
  return FIVE_BASE_STAT_EXTREME_MAX
}

function clampNguCanStat(value: number): number {
  const cap = getEffectiveMainStatCap()
  if (!Number.isFinite(value)) return FIVE_BASE_STAT_MIN
  return roundStat2Decimal(Math.min(cap, Math.max(FIVE_BASE_STAT_MIN, value)))
}

export function applyCappedNguCanGains(
  stats: FiveBaseStats,
  deltas: Readonly<Partial<FiveBaseStats>>,
  _realmId?: RealmId,
  _completedHiddenBodyRealmsCount = 0,
): { readonly nextStats: FiveBaseStats; readonly appliedDelta: FiveBaseStats } {
  const next = { ...stats }
  const applied = { strength: 0, dexterity: 0, intelligence: 0, attunement: 0, vitality: 0 }
  for (const key of FIVE_BASE_STAT_KEYS) {
    const rawDelta = deltas[key] ?? 0
    if (!Number.isFinite(rawDelta) || rawDelta <= 0) continue
    const before = stats[key]
    const clampedNext = clampNguCanStat(before + rawDelta)
    const effectiveNext = Math.max(before, clampedNext)
    next[key] = effectiveNext
    applied[key] = roundStat2Decimal(Math.max(0, effectiveNext - before))
  }
  return { nextStats: next, appliedDelta: applied }
}
