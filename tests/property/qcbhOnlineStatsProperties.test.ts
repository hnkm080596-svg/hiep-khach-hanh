// Fast-check property tests proving numerical invariants across the Wuxia v3.2 Stat & Guardrail System:
// Qualifications, PvP Guardrails, WuxiaDamagePipeline PvP single-hit cap, Jianghu Social Profile
// (10% invariant tax, 0% PvP/Gacha fortune), and CompactRealmCaps / Passive Qi Budget monotonicity.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '@/core/combat/assembledCombatAdapter'
import {
  MIN_CRITICAL_DAMAGE_MULTIPLIER,
  PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER,
  PVP_SINGLE_HIT_MAX_HP_RATIO,
  resolveEffectiveCritMultiplier,
} from '@/core/combat/CombatRulesetGuardrails'
import { MAX_COOLDOWN_REDUCTION_PVP, resolveEffectiveCooldownSec } from '@/core/combat/CombatTiming'
import { resolveWuxiaDamageHit } from '@/core/combat/WuxiaDamagePipeline'
import type { BreakthroughQualityGrade } from '@/core/contracts/breakthrough'
import type { CombatContext } from '@/core/contracts/combat'
import { BASE_CONSIGNMENT_SLOTS, CONSIGNMENT_TAX_RATE, MAX_CONSIGNMENT_SLOTS } from '@/core/contracts/professionEconomy'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { REALM_IDS } from '@/core/foundation/realm'
import { getMaxPassiveQiBudget } from '@/core/nodes/NodeSystem'
import { getRealmCompactBudget } from '@/core/stats/CompactRealmCaps'
import { getMaxSubScrollSlots } from '@/core/xinfa/XinfaDeck'
import {
  computeDiscountedNodeInsightCost,
  computeEffectiveInsight,
  computeFortunePveProfessionBonuses,
  computeNodeInsightDiscount,
  computeReputationMarketBenefits,
  MAX_CONSIGNMENT_DEPOSIT_RATE,
  MAX_FORTUNE_ENCOUNTER_PITY_BONUS,
  MAX_FORTUNE_PROFESSION_YIELD_BONUS,
  MAX_NODE_INSIGHT_DISCOUNT,
  MIN_CONSIGNMENT_DEPOSIT_RATE,
} from '@/core/stats/JianghuProfile'
import { assertResolvedCombatStatsInvariants } from '@/core/stats/invariants'
import {
  computeSameStyleDissolveReduction,
  computeSpecializationBonus,
  QUALIFICATION_DISSOLVE_CAP,
  QUALIFICATION_SPECIALIZATION_CAP,
} from '@/core/stats/QualificationSystem'

const pvpContextArb = fc.constantFrom<CombatContext>('pvp_duel', 'pvp_convoy')
const qualityArb = fc.constantFrom<BreakthroughQualityGrade>('pham', 'huyen', 'dia', 'thien', 'vo_song')

describe('property: Wuxia v3.2 Stat System & Online PvP Guardrail invariants', () => {
  it('Tier 1: Specialization Bonus is strictly in [0, 0.20] and Same-Style Dissolve in [0, 0.25]', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 100_000, noNaN: false }),
        fc.double({ min: -50, max: 100_000, noNaN: false }),
        fc.integer({ min: 0, max: 5 }),
        (a, b, tier) => {
          const spec = computeSpecializationBonus({
            weaponQualification: a,
            elementQualification: b,
            zoneTierIndex: tier,
          })
          expect(spec).toBeGreaterThanOrEqual(0)
          expect(spec).toBeLessThanOrEqual(QUALIFICATION_SPECIALIZATION_CAP)

          const dissolve = computeSameStyleDissolveReduction({
            defenderQualification: a,
            attackerQualification: b,
            zoneTierIndex: tier,
          })
          expect(dissolve).toBeGreaterThanOrEqual(0)
          expect(dissolve).toBeLessThanOrEqual(QUALIFICATION_DISSOLVE_CAP)
          if (Number.isFinite(a) && Number.isFinite(b) && a <= b) {
            expect(dissolve).toBe(0)
          }
        },
      ),
    )
  })

  it('Tier 2: Online PvP Guardrails hold under extreme mismatches (crit cap, CDR cap, PvP single-hit cap)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 300 }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        pvpContextArb,
        (atkStat, defStat, baseCd, cdr, pvpCtx) => {
          const atkAssembled = buildFallbackPlayerAssembledStats({
            realmId: 'great_grandmaster',
            baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: atkStat, dexterity: atkStat, intelligence: atkStat },
          })
          const defAssembled = buildFallbackPlayerAssembledStats({
            realmId: 'postnatal',
            baseStats: { ...DEFAULT_FIVE_BASE_STATS, vitality: defStat },
          })
          const atkResolved = buildResolvedCombatStatsFromAssembled({ assembled: atkAssembled, zoneTierIndex: 0 })
          const defResolved = buildResolvedCombatStatsFromAssembled({ assembled: defAssembled, zoneTierIndex: 0 })
          assertResolvedCombatStatsInvariants(atkResolved)
          assertResolvedCombatStatsInvariants(defResolved)

          const effCritPvp = resolveEffectiveCritMultiplier({
            baseCriticalDamage: atkResolved.criticalDamage,
            scopedCritDamageBonus: 0.5,
            targetCritDamageReductionPercent: defResolved.critDamageReductionPercent,
            combatContext: pvpCtx,
          })
          expect(effCritPvp).toBeGreaterThanOrEqual(MIN_CRITICAL_DAMAGE_MULTIPLIER)
          expect(effCritPvp).toBeLessThanOrEqual(PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER)

          const effCd = resolveEffectiveCooldownSec(baseCd, cdr, pvpCtx)
          expect(effCd).toBeGreaterThanOrEqual(baseCd * (1 - MAX_COOLDOWN_REDUCTION_PVP) - 1e-9)

          const hit = resolveWuxiaDamageHit({
            attacker: atkAssembled,
            defender: defAssembled,
            skill: {
              skillId: 'pvp_burst',
              damageType: 'external',
              pianxiang: 'gang',
              baseValue: 80_000,
              extraCritRate: 1.0,
            },
            isPvp: true,
            rolls: { hit01: 0, block01: 0.99, crit01: 0, critTier01: 0.99 },
          })
          expect(hit.finalDamage).toBeLessThanOrEqual(
            Math.max(1, Math.floor(defAssembled.maxHp * PVP_SINGLE_HIT_MAX_HP_RATIO)),
          )
        },
      ),
    )
  })

  it('Tier 3: Jianghu profile enforces <= 20% insight discount, 10..15 slots, 1..2% deposit, 10% tax, 0% PvP/Gacha fortune', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 14_000, noNaN: true }),
        fc.double({ min: 0, max: 10_000, noNaN: true }),
        fc.integer({ min: 0, max: 10_000 }),
        fc.double({ min: 0, max: 1_000_000, noNaN: true }),
        fc.double({ min: 0, max: 1_000, noNaN: true }),
        (intel, bonusInsight, baseNodeCost, reputation, fortune) => {
          const eff = computeEffectiveInsight(intel, bonusInsight)
          const discount = computeNodeInsightDiscount(eff)
          expect(discount).toBeGreaterThanOrEqual(0)
          expect(discount).toBeLessThanOrEqual(MAX_NODE_INSIGHT_DISCOUNT)
          const finalCost = computeDiscountedNodeInsightCost(baseNodeCost, discount)
          expect(finalCost).toBeLessThanOrEqual(baseNodeCost)
          expect(finalCost).toBeGreaterThanOrEqual(Math.floor(baseNodeCost * (1 - MAX_NODE_INSIGHT_DISCOUNT)))

          const repBenefits = computeReputationMarketBenefits(reputation)
          const totalSlots = BASE_CONSIGNMENT_SLOTS + repBenefits.bonusSlots
          expect(totalSlots).toBeGreaterThanOrEqual(BASE_CONSIGNMENT_SLOTS)
          expect(totalSlots).toBeLessThanOrEqual(MAX_CONSIGNMENT_SLOTS)
          expect(repBenefits.depositRate).toBeGreaterThanOrEqual(MIN_CONSIGNMENT_DEPOSIT_RATE)
          expect(repBenefits.depositRate).toBeLessThanOrEqual(MAX_CONSIGNMENT_DEPOSIT_RATE)
          expect(repBenefits.taxRate).toBe(CONSIGNMENT_TAX_RATE)

          const fortBenefits = computeFortunePveProfessionBonuses(fortune)
          expect(fortBenefits.encounterPityMultiplier).toBeGreaterThanOrEqual(1)
          expect(fortBenefits.encounterPityMultiplier).toBeLessThanOrEqual(
            1 + MAX_FORTUNE_ENCOUNTER_PITY_BONUS,
          )
          expect(fortBenefits.professionYieldBonus).toBeGreaterThanOrEqual(0)
          expect(fortBenefits.professionYieldBonus).toBeLessThanOrEqual(MAX_FORTUNE_PROFESSION_YIELD_BONUS)
          expect(fortBenefits.pvpCombatMultiplier).toBe(1)
          expect(fortBenefits.gachaRateDelta).toBe(0)
        },
      ),
    )
  })

  it('Tier 4: CompactRealmCaps, Passive Qi Budget, and organic Xinfa sub-slot threshold monotonicity', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...REALM_IDS),
        qualityArb,
        fc.integer({ min: 0, max: 300 }),
        (realmId, quality, selfNeiLi) => {
          const budget = getMaxPassiveQiBudget(realmId, quality)
          expect(budget).toBeGreaterThanOrEqual(6)
          expect(getMaxPassiveQiBudget(realmId, 'vo_song')).toBeGreaterThanOrEqual(budget)

          const realmCap = getRealmCompactBudget(realmId)
          expect(realmCap.totalCap).toBeGreaterThanOrEqual(300)
          const slots = getMaxSubScrollSlots(selfNeiLi)
          expect(slots).toBeGreaterThanOrEqual(1)
          expect(slots).toBeLessThanOrEqual(3)
          expect(getMaxSubScrollSlots(selfNeiLi + 100)).toBeGreaterThanOrEqual(slots)
        },
      ),
    )
  })
})
