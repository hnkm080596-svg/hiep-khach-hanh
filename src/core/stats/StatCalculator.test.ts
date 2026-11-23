// Unit tests for greenfield Wuxia StatCalculator (linear x10, decimal FiveBaseStats,
// exponential K_zone hyperbolic ratings, and zero quadratic attunement scaling).

import { describe, expect, it } from 'vitest'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { computeHyperbolicRate, computeZoneK } from './HyperbolicRating'
import { assertResolvedCombatStatsInvariants } from './invariants'
import { resolveCombatStats } from './StatCalculator'

describe('Stats domain: linear x10 Flat & exponential K_zone Hyperbolic Rating', () => {
  it('scales flat outputs linearly x10 across tiers without quadratic attunement explosion', () => {
    const t0 = resolveCombatStats({
      strength: 100,
      dexterity: 100,
      intelligence: 100,
      attunement: 100,
      vitality: 100,
    })
    const t1 = resolveCombatStats({
      strength: 1000,
      dexterity: 1000,
      intelligence: 1000,
      attunement: 1000,
      vitality: 1000,
    })
    const t2 = resolveCombatStats({
      strength: 10_000,
      dexterity: 10_000,
      intelligence: 10_000,
      attunement: 10_000,
      vitality: 10_000,
    })

    assertResolvedCombatStatsInvariants(t0)
    assertResolvedCombatStatsInvariants(t1)
    assertResolvedCombatStatsInvariants(t2)

    expect(t0.firePower).toBe(100)
    expect(t1.firePower).toBe(1000)
    expect(t2.firePower).toBe(10_000)
    expect(t2.primordialPower).toBe(10_000)

    expect(t0.maxHp).toBe(100 + 100 * 10)
    expect(t1.maxHp).toBe(100 + 1000 * 10)
    expect(t2.maxHp).toBe(100 + 10_000 * 10)

    expect(t2.hpRegenPerSecond).toBeCloseTo(1 + 10_000 * 0.15, 6)
  })

  it('keeps decimal FiveBaseStats precision and clamps debuff extremes safely', () => {
    const decimal = resolveCombatStats({
      strength: 12.5,
      dexterity: 15.25,
      intelligence: 20.5,
      attunement: 11.75,
      vitality: 14.5,
    })
    assertResolvedCombatStatsInvariants(decimal)
    expect(decimal.strength).toBeCloseTo(12.5, 6)
    expect(decimal.might).toBeCloseTo(10 + 12.5 * 1.2, 6)
    expect(decimal.hpRegenPerSecond).toBeCloseTo(1 + 14.5 * 0.15, 6)

    const debuffed = resolveCombatStats(DEFAULT_FIVE_BASE_STATS, [
      { id: 'd1', sourceId: 'curse', sourceType: 'debuff', stat: 'maxHp', flat: -99_999 },
      { id: 'd2', sourceId: 'curse', sourceType: 'debuff', stat: 'speed', flat: -999 },
      { id: 'd3', sourceId: 'curse', sourceType: 'debuff', stat: 'hpRegenPerSecond', flat: -50 },
      { id: 'd4', sourceId: 'curse', sourceType: 'debuff', stat: 'finalDamagePercent', flat: -5 },
    ])
    assertResolvedCombatStatsInvariants(debuffed)
    expect(debuffed.maxHp).toBe(1)
    expect(debuffed.speed).toBe(10)
    expect(debuffed.hpRegenPerSecond).toBe(0)
    expect(debuffed.finalDamagePercent).toBe(-1)
  })

  it('maintains identical rating efficiency across matching realm & K_zone tiers (25-35% cap naked)', () => {
    const nakedPostnatalInZone0 = resolveCombatStats(
      { ...DEFAULT_FIVE_BASE_STATS, strength: 100, dexterity: 100 },
      [],
      { zoneTierIndex: 0 },
    )
    const nakedInnateInZone1 = resolveCombatStats(
      { ...DEFAULT_FIVE_BASE_STATS, strength: 1000, dexterity: 1000 },
      [],
      { zoneTierIndex: 1 },
    )
    const nakedInnateInZone0 = resolveCombatStats(
      { ...DEFAULT_FIVE_BASE_STATS, strength: 1000, dexterity: 1000 },
      [],
      { zoneTierIndex: 0 },
    )

    expect(computeZoneK(250, 0)).toBe(250)
    expect(computeZoneK(250, 1)).toBe(2500)
    expect(computeZoneK(250, 2)).toBe(25_000)

    expect(nakedPostnatalInZone0.armorMitigationPercent).toBeCloseTo(
      nakedInnateInZone1.armorMitigationPercent,
      6,
    )
    expect(nakedPostnatalInZone0.armorMitigationPercent).toBeGreaterThan(0.2)
    expect(nakedPostnatalInZone0.armorMitigationPercent).toBeLessThan(0.35)
    expect(nakedInnateInZone0.armorMitigationPercent).toBeGreaterThan(0.55)
    expect(computeHyperbolicRate(-10, 0.75, 250)).toBe(0)
    expect(computeHyperbolicRate(Number.NaN, 0.75, 250)).toBe(0)
  })
})
