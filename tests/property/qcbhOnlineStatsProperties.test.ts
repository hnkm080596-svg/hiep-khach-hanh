// Fast-check property tests proving every numerical invariant across the 4-Tier
// QCBH -> Online Wuxia Stat System: Qualifications, Ho Tam & PvP Guardrails,
// Jianghu Social Profile (10% invariant tax, 0% PvP/Gacha fortune), and Dual-Seal ICD >= 2.0s.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  getHitChance,
  getRealmPressureMultiplier,
  MIN_HIT_CHANCE_PVP,
  PVP_REALM_PRESSURE_MAX,
  PVP_REALM_PRESSURE_MIN,
} from '@/core/combat/Accuracy'
import { CombatHitPipeline } from '@/core/combat/CombatHitPipeline'
import {
  MIN_CRITICAL_DAMAGE_MULTIPLIER,
  PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER,
  PVP_SINGLE_HIT_MAX_HP_RATIO,
  resolveEffectiveCritMultiplier,
} from '@/core/combat/CombatRulesetGuardrails'
import { MAX_COOLDOWN_REDUCTION_PVP, resolveEffectiveCooldownSec } from '@/core/combat/CombatTiming'
import { assertCombatEntityVitalsInvariants, assertCombatHitOutcomeInvariants } from '@/core/combat/invariants'
import type { BreakthroughQualityGrade } from '@/core/contracts/breakthrough'
import type { CombatContext, CombatEntity } from '@/core/contracts/combat'
import { MIN_DUAL_SEAL_ICD_SECONDS } from '@/core/contracts/dualSealAffix'
import { BASE_CONSIGNMENT_SLOTS, CONSIGNMENT_TAX_RATE, MAX_CONSIGNMENT_SLOTS } from '@/core/contracts/professionEconomy'
import { createDefaultQualificationProfile } from '@/core/contracts/qualifications'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { asCombatEntityId } from '@/core/foundation/ids'
import { REALM_IDS } from '@/core/foundation/realm'
import { DualSealAffixRunner } from '@/core/nodes/DualSealAffixRunner'
import { getMaxPassiveQiBudget } from '@/core/nodes/NodeSystem'
import {
  computeDiscountedNodeInsightCost,
  computeEffectiveInsight,
  computeFortunePveProfessionBonuses,
  computeNodeInsightDiscount,
  computeReputationMarketBenefits,
  MAX_FORTUNE_ENCOUNTER_PITY_BONUS,
  MAX_FORTUNE_PROFESSION_YIELD_BONUS,
  MAX_NODE_INSIGHT_DISCOUNT,
  MAX_CONSIGNMENT_DEPOSIT_RATE,
  MIN_CONSIGNMENT_DEPOSIT_RATE,
} from '@/core/stats/JianghuProfile'
import { assertResolvedCombatStatsInvariants } from '@/core/stats/invariants'
import {
  computeSameStyleDissolveReduction,
  computeSpecializationBonus,
  QUALIFICATION_DISSOLVE_CAP,
  QUALIFICATION_SPECIALIZATION_CAP,
} from '@/core/stats/QualificationSystem'
import { resolveCombatStats } from '@/core/stats/StatCalculator'
import { CANONICAL_DUAL_SEAL_AFFIXES } from '@/data/heart-methods/dualSealAffixCatalog'

const pvpContextArb = fc.constantFrom<CombatContext>('pvp_duel', 'pvp_convoy')
const qualityArb = fc.constantFrom<BreakthroughQualityGrade>('pham', 'huyen', 'dia', 'thien', 'vo_song')

function makeCombatant(
  id: string,
  str: number,
  vit: number,
  realmIndex: number,
  zoneTierIndex: number,
  extraGuard = 0,
): CombatEntity {
  const stats = resolveCombatStats(
    { ...DEFAULT_FIVE_BASE_STATS, strength: str, vitality: vit, dexterity: str, intelligence: str },
    extraGuard > 0
      ? [
          { id: 'g', sourceId: 'prop', sourceType: 'equipment', stat: 'guardRating', flat: extraGuard },
          { id: 'ca', sourceId: 'prop', sourceType: 'equipment', stat: 'critAvoidanceRating', flat: extraGuard },
        ]
      : [],
    { zoneTierIndex },
  )
  return {
    id: asCombatEntityId(id),
    name: id,
    type: id === 'attacker' ? 'player' : 'enemy',
    baseStats: stats,
    stats,
    currentHp: stats.maxHp,
    maxHp: stats.maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 5,
    realmIndex,
    zoneTierIndex,
    alive: true,
  }
}

describe('property: QCBH -> Online Wuxia 4-Tier Stat System invariants', () => {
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

  it('Tier 2: Ho Tam ratings stay capped and Online PvP Guardrails hold under extreme mismatches', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 10_000 }),
        fc.integer({ min: 10, max: 10_000 }),
        fc.integer({ min: 0, max: 500_000 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 6 }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        pvpContextArb,
        (atkStr, defVit, extraGuard, srcRealm, tgtRealm, grade, baseCd, cdr, pvpCtx) => {
          const attacker = makeCombatant('attacker', atkStr, 100, srcRealm, 0, 0)
          const defender = makeCombatant('defender', 100, defVit, tgtRealm, 0, extraGuard)
          assertResolvedCombatStatsInvariants(attacker.stats)
          assertResolvedCombatStatsInvariants(defender.stats)

          expect(defender.stats.criticalAvoidance).toBeGreaterThanOrEqual(0)
          expect(defender.stats.criticalAvoidance).toBeLessThanOrEqual(0.5)
          expect(defender.stats.critDamageReductionPercent).toBeGreaterThanOrEqual(0)
          expect(defender.stats.critDamageReductionPercent).toBeLessThanOrEqual(0.45)

          const effCritPvp = resolveEffectiveCritMultiplier({
            baseCriticalDamage: attacker.stats.criticalDamage,
            scopedCritDamageBonus: 0.5,
            targetCritDamageReductionPercent: defender.stats.critDamageReductionPercent,
            combatContext: pvpCtx,
          })
          expect(effCritPvp).toBeGreaterThanOrEqual(MIN_CRITICAL_DAMAGE_MULTIPLIER)
          expect(effCritPvp).toBeLessThanOrEqual(PVP_MAX_CRITICAL_DAMAGE_MULTIPLIER)

          const pressure = getRealmPressureMultiplier(srcRealm, tgtRealm, grade, pvpCtx)
          expect(pressure).toBeGreaterThanOrEqual(PVP_REALM_PRESSURE_MIN)
          expect(pressure).toBeLessThanOrEqual(PVP_REALM_PRESSURE_MAX)

          const hitChance = getHitChance(atkStr, extraGuard, pvpCtx)
          expect(hitChance).toBeGreaterThanOrEqual(MIN_HIT_CHANCE_PVP)
          expect(hitChance).toBeLessThanOrEqual(1)

          const effCd = resolveEffectiveCooldownSec(baseCd, cdr, pvpCtx)
          expect(effCd).toBeGreaterThanOrEqual(baseCd * (1 - MAX_COOLDOWN_REDUCTION_PVP) - 1e-9)

          const pipeline = new CombatHitPipeline()
          pipeline.setRandomSource(() => 0.0)
          const outcome = pipeline.resolveActionHit(attacker, defender, {
            hitGroupId: 'prop_pvp',
            damageType: 'primordial',
            combatContext: pvpCtx,
            powerMultiplier: 10,
            unevadable: true,
            isCriticalOverride: true,
          })
          assertCombatHitOutcomeInvariants(outcome)
          assertCombatEntityVitalsInvariants(defender)
          expect(outcome.finalDamage).toBeLessThanOrEqual(
            Math.max(1, Math.floor(defender.maxHp * PVP_SINGLE_HIT_MAX_HP_RATIO)),
          )
        },
      ),
    )
  })

  it('Tier 3: Jianghu profile enforces <= 20% insight discount, 10..15 slots, 1..2% deposit, 10% tax, 0% PvP/Gacha fortune', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 10, max: 14_000, noNaN: true }),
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

  it('Tier 4: Passive Qi Budget scales monotonically and Dual-Seal affixes strictly respect ICD >= 2.0s', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...REALM_IDS),
        qualityArb,
        fc.constantFrom(...CANONICAL_DUAL_SEAL_AFFIXES),
        fc.double({ min: 0.05, max: 1.9, noNaN: true }),
        (realmId, quality, affix, subIcdTickSec) => {
          const budget = getMaxPassiveQiBudget(realmId, quality)
          expect(budget).toBeGreaterThanOrEqual(6)
          expect(getMaxPassiveQiBudget(realmId, 'vo_song')).toBeGreaterThanOrEqual(budget)

          const runner = new DualSealAffixRunner()
          runner.syncActiveAffixes([affix])
          const stats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 200, vitality: 200 })
          const quals = createDefaultQualificationProfile()
          quals.weapons.fist = 500
          quals.weapons.sword = 500
          quals.weapons.hidden_flute = 500
          const seals = { wood: 5, fire: 5, earth: 5, metal: 5, water: 5 } as const

          for (let i = 0; i < affix.requiredSelfStacks; i += 1) {
            runner.evaluateEvent({
              event: affix.buildStackOnEvent,
              targetSealStacks: seals,
              stats,
              qualifications: quals,
              targetMpRatio: 0.2,
            })
          }
          const first = runner.evaluateEvent({
            event: affix.triggerEvent,
            targetSealStacks: seals,
            stats,
            qualifications: quals,
            targetMpRatio: 0.2,
          })
          expect(first.triggeredAffixIds).toContain(affix.affixId)
          const state = runner.getAffixState(affix.affixId)!
          expect(state.icdRemainingSec).toBeGreaterThanOrEqual(MIN_DUAL_SEAL_ICD_SECONDS)

          // Advance strictly less than MIN_DUAL_SEAL_ICD_SECONDS -> must NEVER double-trigger.
          runner.tick(subIcdTickSec)
          for (let i = 0; i < affix.requiredSelfStacks; i += 1) {
            runner.evaluateEvent({
              event: affix.buildStackOnEvent,
              targetSealStacks: seals,
              stats,
              qualifications: quals,
              targetMpRatio: 0.2,
            })
          }
          const second = runner.evaluateEvent({
            event: affix.triggerEvent,
            targetSealStacks: seals,
            stats,
            qualifications: quals,
            targetMpRatio: 0.2,
          })
          expect(second.triggeredAffixIds).toEqual([])
        },
      ),
    )
  })
})
