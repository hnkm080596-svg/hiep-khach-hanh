// Fast-check property tests for HyperbolicRating, K_zone exponential scaling,
// UnitStatAssembler Layer-0..6 caps, and resolvedCombatStats invariants (Wuxia v3.2).

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '@/core/combat/assembledCombatAdapter'
import { resolvedCombatStatsSchema } from '@/core/contracts/stats'
import { REALM_IDS } from '@/core/foundation/realm'
import type { StatContribution } from '@/core/kernel/GameModule'
import { createInitialWeaponMasteries, type Layer0BaseStats } from '@/core/stats/CompactRealmCaps'
import {
  buildZoneRatingScale,
  computeHyperbolicRate,
  computeZoneK,
  DEFAULT_RATING_BASE_K,
} from '@/core/stats/HyperbolicRating'
import { assertResolvedCombatStatsInvariants } from '@/core/stats/invariants'
import { assembleUnitStats } from '@/core/stats/UnitStatAssembler'

const lucCanArb = fc.integer({ min: 0, max: 300 })

const layer0BaseStatsArb: fc.Arbitrary<Layer0BaseStats> = fc.record({
  tiLi: lucCanArb,
  shenFa: lucCanArb,
  genGu: lucCanArb,
  neiLi: lucCanArb,
  zhiJue: lucCanArb,
  jingJue: lucCanArb,
  wuXing: fc.integer({ min: 0, max: 200 }),
  fuYuan: fc.integer({ min: 0, max: 100 }),
})

const contributionArb: fc.Arbitrary<StatContribution> = fc.record({
  sourceId: fc.string({ minLength: 1, maxLength: 12 }),
  layer: fc.constantFrom<1 | 2 | 3 | 4 | 5 | 6>(1, 2, 3, 4, 5, 6),
  flatStats: fc.record({
    tiLi: fc.integer({ min: -20, max: 80 }),
    genGu: fc.integer({ min: -20, max: 80 }),
    maxHp: fc.integer({ min: -200, max: 1000 }),
    maxMp: fc.integer({ min: -100, max: 500 }),
  }),
  pctStats: fc.record({
    critRate: fc.double({ min: -0.2, max: 0.4, noNaN: true, noDefaultInfinity: true }),
    dodgeRate: fc.double({ min: -0.2, max: 0.4, noNaN: true, noDefaultInfinity: true }),
    neiDefenceAddRate: fc.double({ min: -0.5, max: 0.5, noNaN: true, noDefaultInfinity: true }),
    mpCostReductionRate: fc.double({ min: 0, max: 0.9, noNaN: true, noDefaultInfinity: true }),
  }),
})

describe('property: HyperbolicRating, K_zone, and UnitStatAssembler invariants', () => {
  it('computeHyperbolicRate is bounded in [0, cap], monotonic in rating, and decreases with zoneTierIndex', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: 1_000_000, noNaN: false }),
        fc.double({ min: 0.01, max: 1.0, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 5000, noNaN: true, noDefaultInfinity: true }),
        fc.integer({ min: 0, max: 4 }),
        (rating, cap, baseK, tier) => {
          const kLow = computeZoneK(baseK, tier)
          const kHigh = computeZoneK(baseK, tier + 1)
          expect(kHigh).toBeCloseTo(kLow * 10, 6)

          const rate = computeHyperbolicRate(rating, cap, kLow)
          expect(Number.isFinite(rate)).toBe(true)
          expect(rate).toBeGreaterThanOrEqual(0)
          expect(rate).toBeLessThanOrEqual(cap)

          if (Number.isFinite(rating) && rating > 0) {
            const higherRatingRate = computeHyperbolicRate(rating + 100, cap, kLow)
            expect(higherRatingRate).toBeGreaterThanOrEqual(rate)
            const higherTierRate = computeHyperbolicRate(rating, cap, kHigh)
            expect(higherTierRate).toBeLessThanOrEqual(rate)
          } else {
            expect(rate).toBe(0)
          }
        },
      ),
    )
  })

  it('assembleUnitStats + buildResolvedCombatStatsFromAssembled always satisfy schema and invariants under extreme inputs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...REALM_IDS),
        layer0BaseStatsArb,
        fc.array(contributionArb, { minLength: 0, maxLength: 8 }),
        fc.integer({ min: 0, max: 5 }),
        (realmId, layer0BaseStats, contributions, zoneTierIndex) => {
          const assembled = assembleUnitStats({
            realmId,
            layer0BaseStats,
            layer0WeaponMasteries: createInitialWeaponMasteries(),
            contributions,
          })
          expect(Number.isFinite(assembled.maxHp)).toBe(true)
          expect(assembled.maxHp).toBeGreaterThan(0)
          expect(assembled.neiDefenceMultiplier).toBeGreaterThanOrEqual(0.25)
          expect(assembled.mpCostReductionRate).toBeLessThanOrEqual(0.5)
          expect(assembled.wuXing).toBeGreaterThanOrEqual(0)
          expect(assembled.wuXing).toBeLessThanOrEqual(200)
          expect(assembled.fuYuan).toBeGreaterThanOrEqual(0)
          expect(assembled.fuYuan).toBeLessThanOrEqual(100)

          const resolved = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex })
          assertResolvedCombatStatsInvariants(resolved)
          expect(resolvedCombatStatsSchema.safeParse(resolved).success).toBe(true)
          expect(resolved.zoneScale).toEqual(buildZoneRatingScale(zoneTierIndex, DEFAULT_RATING_BASE_K))
        },
      ),
    )
  })

  it('maxHp and maxMp scale monotonically with Can Cot / Noi Luc even from Luc Can = 0', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 150 }),
        fc.integer({ min: 1, max: 50 }),
        (baseVal, delta) => {
          const low = buildFallbackPlayerAssembledStats({
            realmId: 'grandmaster',
            baseStats: { strength: 0, dexterity: 0, intelligence: baseVal, attunement: 0, vitality: baseVal },
          })
          const high = buildFallbackPlayerAssembledStats({
            realmId: 'grandmaster',
            baseStats: {
              strength: 0,
              dexterity: 0,
              intelligence: baseVal + delta,
              attunement: 0,
              vitality: baseVal + delta,
            },
          })
          expect(high.maxHp).toBeGreaterThanOrEqual(low.maxHp)
          expect(high.maxMp).toBeGreaterThanOrEqual(low.maxMp)
          expect(high.neiDefenceMultiplier).toBeLessThanOrEqual(low.neiDefenceMultiplier)
        },
      ),
    )
  })
})
