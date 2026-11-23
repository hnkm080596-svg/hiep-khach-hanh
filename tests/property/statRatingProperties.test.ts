// Fast-check property tests for linear x10 stats, K_zone exponential scaling,
// hyperbolic rating bounds, and zero quadratic attunement scaling.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  FIVE_BASE_STAT_MAX,
  FIVE_BASE_STAT_MIN,
  MODIFIER_SOURCE_TYPES,
  resolvedCombatStatsSchema,
  type FiveBaseStats,
  type StatKey,
  type StatModifier,
} from '@/core/contracts/stats'
import {
  buildZoneRatingScale,
  computeHyperbolicRate,
  computeZoneK,
  DEFAULT_RATING_BASE_K,
} from '@/core/stats/HyperbolicRating'
import { assertResolvedCombatStatsInvariants } from '@/core/stats/invariants'
import { resolveCombatStats } from '@/core/stats/StatCalculator'

const decimalBaseStatArb = fc.double({
  min: FIVE_BASE_STAT_MIN,
  max: FIVE_BASE_STAT_MAX,
  noNaN: true,
  noDefaultInfinity: true,
})

const fiveBaseStatsArb: fc.Arbitrary<FiveBaseStats> = fc.record({
  strength: decimalBaseStatArb,
  dexterity: decimalBaseStatArb,
  intelligence: decimalBaseStatArb,
  attunement: decimalBaseStatArb,
  vitality: decimalBaseStatArb,
})

const modifiableStatKeys: readonly StatKey[] = [
  'maxHp',
  'maxMp',
  'hpRegenPerSecond',
  'speed',
  'might',
  'defense',
  'woodPower',
  'firePower',
  'armorRating',
  'critRating',
  'critDamageRating',
  'criticalRate',
  'criticalDamage',
  'finalDamagePercent',
  'finalDamageReductionPercent',
  'cooldownReductionPercent',
]

const statModifierArb: fc.Arbitrary<StatModifier> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 12 }),
  sourceId: fc.string({ minLength: 1, maxLength: 12 }),
  sourceType: fc.constantFrom(...MODIFIER_SOURCE_TYPES),
  stat: fc.constantFrom(...modifiableStatKeys),
  tag: fc.option(fc.constantFrom('stance', 'aura', 'gear'), { nil: undefined }),
  flat: fc.option(fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true }), {
    nil: undefined,
  }),
  percent: fc.option(fc.double({ min: -0.9, max: 3.0, noNaN: true, noDefaultInfinity: true }), {
    nil: undefined,
  }),
  stacks: fc.option(fc.integer({ min: 0, max: 10 }), { nil: undefined }),
  maxStacks: fc.option(fc.integer({ min: 1, max: 5 }), { nil: undefined }),
})

describe('property: HyperbolicRating, K_zone, and StatCalculator invariants', () => {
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

  it('resolveCombatStats always satisfies schema and invariants even under extreme debuffs', () => {
    fc.assert(
      fc.property(
        fiveBaseStatsArb,
        fc.array(statModifierArb, { minLength: 0, maxLength: 16 }),
        fc.integer({ min: 0, max: 5 }),
        (baseStats, mods, zoneTierIndex) => {
          const resolved = resolveCombatStats(baseStats, mods, { zoneTierIndex })
          assertResolvedCombatStatsInvariants(resolved)
          expect(resolvedCombatStatsSchema.safeParse(resolved).success).toBe(true)
          expect(resolved.zoneScale).toEqual(buildZoneRatingScale(zoneTierIndex, DEFAULT_RATING_BASE_K))
          expect(resolved.strength).toBeCloseTo(baseStats.strength, 6)
          expect(resolved.vitality).toBeCloseTo(baseStats.vitality, 6)
        },
      ),
    )
  })

  it('attunement scales all elemental powers strictly linearly (no quadratic explosion)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 10, max: 9000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 1000, noNaN: true, noDefaultInfinity: true }),
        (baseAtt, deltaAtt) => {
          const a1 = resolveCombatStats({
            strength: 10,
            dexterity: 10,
            intelligence: 10,
            attunement: baseAtt,
            vitality: 10,
          })
          const a2 = resolveCombatStats({
            strength: 10,
            dexterity: 10,
            intelligence: 10,
            attunement: baseAtt + deltaAtt,
            vitality: 10,
          })
          expect(a2.firePower - a1.firePower).toBeCloseTo(deltaAtt, 6)
          expect(a2.woodPower - a1.woodPower).toBeCloseTo(deltaAtt, 6)
          expect(a2.waterPower - a1.waterPower).toBeCloseTo(deltaAtt, 6)
          expect(a2.earthPower - a1.earthPower).toBeCloseTo(deltaAtt, 6)
          expect(a2.metalPower - a1.metalPower).toBeCloseTo(deltaAtt, 6)
          expect(a2.primordialPower - a1.primordialPower).toBeCloseTo(deltaAtt, 6)
        },
      ),
    )
  })

  it('respects StatModifier maxStacks cap and linear vitality hpRegenPerSecond', () => {
    fc.assert(
      fc.property(
        decimalBaseStatArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 20 }),
        (vitality, maxStacks, extraStacks) => {
          const base = {
            strength: 10,
            dexterity: 10,
            intelligence: 10,
            attunement: 10,
            vitality,
          }
          const stats = resolveCombatStats(base)
          expect(stats.hpRegenPerSecond).toBeCloseTo(1.0 + vitality * 0.15, 6)

          const overStacked = resolveCombatStats(base, [
            {
              id: 'm1',
              sourceId: 'buff_1',
              sourceType: 'buff',
              stat: 'might',
              flat: 25,
              stacks: maxStacks + extraStacks,
              maxStacks,
            },
          ])
          const exactCapped = resolveCombatStats(base, [
            {
              id: 'm1',
              sourceId: 'buff_1',
              sourceType: 'buff',
              stat: 'might',
              flat: 25,
              stacks: maxStacks,
              maxStacks,
            },
          ])
          expect(overStacked.might).toBeCloseTo(exactCapped.might, 6)
        },
      ),
    )
  })
})
