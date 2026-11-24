// Unit tests for quarantined Combat Core: EntityVitalsSystem sole authority,
// Accuracy/K_zone Armor, CombatTiming, 2-layer evade, and CombatHitPipeline.

import { describe, expect, it } from 'vitest'
import type { CombatEntity } from '../contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { EventBus } from '../foundation/eventBus'
import { asCombatEntityId } from '../foundation/ids'
import { resolveCombatStats } from '../stats/StatCalculator'
import { getArmorMitigationPercent, getHitChance, getRealmPressureMultiplier } from './Accuracy'
import { CombatHitPipeline, type CombatPipelineEventMap } from './CombatHitPipeline'
import { resolveEffectiveCritMultiplier } from './CombatRulesetGuardrails'
import { basicAttackIntervalSeconds, resolveEffectiveCooldownSec } from './CombatTiming'
import { assertCombatEntityVitalsInvariants, assertCombatHitOutcomeInvariants } from './invariants'

function createTestEntity(
  id: string,
  type: 'player' | 'enemy',
  overrides: Partial<CombatEntity> = {},
): CombatEntity {
  const stats = resolveCombatStats(DEFAULT_FIVE_BASE_STATS)
  return {
    id: asCombatEntityId(id),
    name: id,
    type,
    baseStats: stats,
    stats,
    currentHp: stats.maxHp,
    maxHp: stats.maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 99,
    realmIndex: 0,
    zoneTierIndex: 0,
    alive: true,
    ...overrides,
  }
}

describe('Combat Core: EntityVitalsSystem, Accuracy, Timing, and 2-layer evade', () => {
  it('enforces 2-layer evade (Layer 1 spatial miss, Layer 2 accuracy vs evasion)', () => {
    const pipeline = new CombatHitPipeline()
    const attacker = createTestEntity('hero', 'player')
    const defender = createTestEntity('mob', 'enemy')

    const spatialMiss = pipeline.resolveActionHit(attacker, defender, {
      hitGroupId: 'hg_1',
      damageType: 'physical',
      powerMultiplier: 1,
      spatialHitConfirmed: false,
    })
    assertCombatHitOutcomeInvariants(spatialMiss)
    expect(spatialMiss.outcome).toBe('miss')
    expect(spatialMiss.evadeLayer).toBe('spatial_miss')
    expect(spatialMiss.dodged).toBe(false)

    // Force random roll to fail accuracy check (high evasion vs low accuracy).
    const highEvaStats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, dexterity: 1000 })
    const nimbleDefender = createTestEntity('mob2', 'enemy', { stats: highEvaStats, baseStats: highEvaStats })
    pipeline.setRandomSource(() => 0.99)
    const accMiss = pipeline.resolveActionHit(attacker, nimbleDefender, {
      hitGroupId: 'hg_2',
      damageType: 'physical',
      powerMultiplier: 1,
      spatialHitConfirmed: true,
    })
    assertCombatHitOutcomeInvariants(accMiss)
    expect(accMiss.outcome).toBe('miss')
    expect(accMiss.evadeLayer).toBe('accuracy_evasion')
    expect(accMiss.dodged).toBe(true)

    expect(getHitChance(0, 0)).toBe(1)
    expect(getHitChance(1, 10_000)).toBe(0.05)
  })

  it('absorbs damage in strict EarthArmor -> Ward -> ManaShield -> HP order through EntityVitalsSystem', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    let sec = 10
    const pipeline = new CombatHitPipeline(bus, () => sec)
    pipeline.setRandomSource(() => 0.5) // no crit, hit lands if acc >= eva

    const attackerStats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 120 })
    const defenderStats = resolveCombatStats(DEFAULT_FIVE_BASE_STATS, [
      { id: 'w1', sourceId: 'heart', sourceType: 'heart_method', stat: 'wardMax', flat: 50 },
      { id: 'ea1', sourceId: 'heart', sourceType: 'heart_method', stat: 'maxEarthArmor', flat: 30 },
      { id: 'ms1', sourceId: 'heart', sourceType: 'heart_method', stat: 'manaShieldPercent', flat: 0.5 },
    ])

    const attacker = createTestEntity('hero', 'player', { stats: attackerStats, baseStats: attackerStats })
    const defender = createTestEntity('mob', 'enemy', {
      stats: defenderStats,
      baseStats: defenderStats,
      maxEarthArmor: defenderStats.maxEarthArmor,
      currentEarthArmor: 20,
      currentWard: 15,
    })

    const outcome = pipeline.resolveActionHit(attacker, defender, {
      hitGroupId: 'hg_absorb',
      damageType: 'primordial',
      powerMultiplier: 1,
      unevadable: true,
    })

    assertCombatHitOutcomeInvariants(outcome)
    assertCombatEntityVitalsInvariants(defender)
    expect(outcome.earthArmorAbsorbed).toBe(20)
    expect(outcome.wardAbsorbed).toBe(15)
    expect(outcome.manaShieldAbsorbed).toBeGreaterThan(0)
    expect(outcome.hpDamage).toBeGreaterThan(0)
    sec += 1
  })

  it('keeps undefeatable dummies alive at >= 1 HP and validates K_zone armor + timing', () => {
    const pipeline = new CombatHitPipeline()
    pipeline.setRandomSource(() => 0.5)
    const attacker = createTestEntity('hero', 'player', {
      stats: resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 1000 }),
    })
    const dummy = createTestEntity('dummy', 'enemy', {
      undefeatable: true,
      currentHp: 5,
      maxHp: 100,
    })

    const outcome = pipeline.resolveActionHit(attacker, dummy, {
      hitGroupId: 'hg_dummy',
      damageType: 'primordial',
      powerMultiplier: 2,
      unevadable: true,
    })
    assertCombatEntityVitalsInvariants(dummy)
    expect(dummy.alive).toBe(true)
    expect(dummy.currentHp).toBe(1)
    expect(outcome.targetKilled).toBe(false)

    expect(getArmorMitigationPercent(250, 0)).toBeCloseTo(0.375, 6)
    expect(getArmorMitigationPercent(250, 1)).toBeCloseTo(0.75 * (250 / 2750), 6)
    expect(basicAttackIntervalSeconds(100)).toBe(1)
    expect(resolveEffectiveCooldownSec(10, 0.2)).toBe(8)
  })

  it('enforces Tier 2 Ho Tam 1.25x crit floor, Online PvP Guardrails (COMBAT-BUG-01 fix), and Tier 1 Specialization/Dissolve', () => {
    // Ho Tam reduces critical damage with strict 1.25x hard floor and 2.25x PvP cap.
    expect(
      resolveEffectiveCritMultiplier({
        baseCriticalDamage: 1.5,
        targetCritDamageReductionPercent: 0.45,
        combatContext: 'pve',
      }),
    ).toBe(1.25)
    expect(
      resolveEffectiveCritMultiplier({
        baseCriticalDamage: 3.0,
        targetCritDamageReductionPercent: 0,
        combatContext: 'pvp_convoy',
      }),
    ).toBe(2.25)

    // Online PvP Guardrails: RealmPressure clamped to [0.85, 1.15], Hit >= 35%, CDR <= 45%.
    expect(getRealmPressureMultiplier(5, 0, 1, 'pvp_duel')).toBe(1.15)
    expect(getRealmPressureMultiplier(0, 5, 1, 'pvp_convoy')).toBe(0.85)
    expect(getRealmPressureMultiplier(3, 0, 1, 'pve')).toBe(4)
    expect(getHitChance(1, 100_000, 'pvp_duel')).toBe(0.35)
    expect(getHitChance(1, 100_000, 'pvp_convoy')).toBe(0.35)
    expect(resolveEffectiveCooldownSec(10, 0.6, 'pvp_duel')).toBeCloseTo(5.5, 6)
    expect(resolveEffectiveCooldownSec(10, 0.6, 'pve')).toBeCloseTo(4.0, 6)

    // Online PvP Single-Hit Cap <= 35% MaxHP prevents 1-shots even across massive stat gaps.
    const pipeline = new CombatHitPipeline()
    pipeline.setRandomSource(() => 0.0)
    const whaleStats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 10_000 })
    const newbieStats = resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, vitality: 100 })
    const whale = createTestEntity('whale', 'player', { stats: whaleStats, baseStats: whaleStats, realmIndex: 3 })
    const newbie = createTestEntity('newbie', 'enemy', {
      stats: newbieStats,
      baseStats: newbieStats,
      maxHp: newbieStats.maxHp,
      currentHp: newbieStats.maxHp,
      realmIndex: 0,
    })
    const pvpHit = pipeline.resolveActionHit(whale, newbie, {
      hitGroupId: 'hg_pvp_cap',
      damageType: 'primordial',
      combatContext: 'pvp_convoy',
      powerMultiplier: 5,
      unevadable: true,
      isCriticalOverride: true,
    })
    assertCombatHitOutcomeInvariants(pvpHit)
    expect(pvpHit.finalDamage).toBeLessThanOrEqual(Math.floor(newbie.maxHp * 0.35))
    expect(newbie.alive).toBe(true)

    // Tier 1 Specialization increases damage (<= +20%) and Same-Style Dissolve reduces it (<= 25%).
    const duelA = createTestEntity('sword_a', 'player', {
      stats: resolveCombatStats({ ...DEFAULT_FIVE_BASE_STATS, strength: 300 }),
    })
    const baseTarget = createTestEntity('target_base', 'enemy', { maxHp: 50_000, currentHp: 50_000 })
    const specTarget = createTestEntity('target_spec', 'enemy', { maxHp: 50_000, currentHp: 50_000 })
    const dissolveTarget = createTestEntity('target_dissolve', 'enemy', { maxHp: 50_000, currentHp: 50_000 })
    pipeline.setRandomSource(() => 0.5)
    const baseHit = pipeline.resolveActionHit(duelA, baseTarget, {
      hitGroupId: 'hg_q0',
      damageType: 'primordial',
      powerMultiplier: 1,
      unevadable: true,
      isCriticalOverride: false,
    })
    const specHit = pipeline.resolveActionHit(duelA, specTarget, {
      hitGroupId: 'hg_q1',
      damageType: 'primordial',
      powerMultiplier: 1,
      attackerWeaponQualification: 300,
      attackerElementQualification: 200,
      unevadable: true,
      isCriticalOverride: false,
    })
    const dissolveHit = pipeline.resolveActionHit(duelA, dissolveTarget, {
      hitGroupId: 'hg_q2',
      damageType: 'primordial',
      powerMultiplier: 1,
      attackerWeaponQualification: 50,
      defenderWeaponQualification: 400,
      unevadable: true,
      isCriticalOverride: false,
    })
    expect(specHit.finalDamage).toBeGreaterThan(baseHit.finalDamage)
    expect(specHit.finalDamage).toBeLessThanOrEqual(Math.ceil(baseHit.finalDamage * 1.2))
    expect(dissolveHit.finalDamage).toBeLessThan(specHit.finalDamage)
  })
})
