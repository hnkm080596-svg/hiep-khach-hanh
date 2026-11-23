// Pure stats-domain invariants verifying bounded caps, finite fields, K_zone scaling,
// and absence of quadratic attunement power explosion.

import { resolvedCombatStatsSchema, type ResolvedCombatStats } from '../contracts/stats'
import { computeZoneK } from './HyperbolicRating'

export function assertResolvedCombatStatsInvariants(stats: ResolvedCombatStats): void {
  const parsed = resolvedCombatStatsSchema.safeParse(stats)
  if (!parsed.success) {
    throw new Error(
      `ResolvedCombatStats invariant failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
    )
  }

  const expectedKZone = computeZoneK(stats.zoneScale.baseK, stats.zoneScale.zoneTierIndex)
  if (Math.abs(stats.zoneScale.kZone - expectedKZone) > 1e-6) {
    throw new Error(
      `Zone K invariant violated: expected ${expectedKZone}, got ${stats.zoneScale.kZone}`,
    )
  }

  if (stats.armorMitigationPercent < 0 || stats.armorMitigationPercent > 0.75) {
    throw new Error(`Armor mitigation out of bounds: ${stats.armorMitigationPercent}`)
  }

  if (stats.hpRegenPerSecond < 0 || !Number.isFinite(stats.hpRegenPerSecond)) {
    throw new Error(`hpRegenPerSecond invariant violated: ${stats.hpRegenPerSecond}`)
  }
}
