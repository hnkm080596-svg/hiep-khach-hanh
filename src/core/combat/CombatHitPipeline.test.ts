// Unit tests for Combat Core: EntityVitalsSystem sole authority, CombatTiming,
// CombatRulesetGuardrails, and WuxiaDamagePipeline integration.

import { describe, expect, it } from 'vitest'
import type { CombatEntity } from '../contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { EventBus } from '../foundation/eventBus'
import { asCombatEntityId } from '../foundation/ids'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { assembleUnitStats } from '../stats/UnitStatAssembler'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from './assembledCombatAdapter'
import { CombatHitPipeline, type CombatPipelineEventMap } from './CombatHitPipeline'
import { resolveEffectiveCritMultiplier } from './CombatRulesetGuardrails'
import { basicAttackIntervalSeconds, resolveEffectiveCooldownSec } from './CombatTiming'
import { assertCombatEntityVitalsInvariants } from './invariants'
import { resolveWuxiaDamageHit } from './WuxiaDamagePipeline'

function createTestEntity(
  id: string,
  type: 'player' | 'enemy',
  overrides: Partial<CombatEntity> = {},
): CombatEntity {
  const assembled = buildFallbackPlayerAssembledStats({ realmId: 'postnatal', baseStats: DEFAULT_FIVE_BASE_STATS })
  const stats = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 0 })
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

describe('Combat Core: EntityVitalsSystem, Timing, Guardrails, and WuxiaDamagePipeline', () => {
  it('absorbs damage in strict EarthArmor -> Ward -> ManaShield -> HP order through EntityVitalsSystem', () => {
    const bus = new EventBus<CombatPipelineEventMap>()
    const pipeline = new CombatHitPipeline(bus, () => 10)

    const defender = createTestEntity('mob', 'enemy', {
      maxEarthArmor: 30,
      currentEarthArmor: 20,
      currentWard: 15,
    })
    defender.stats = { ...defender.stats, manaShieldPercent: 0.5 }
    const mpBefore = defender.currentMp
    const hpBefore = defender.currentHp

    const applied = pipeline.vitals.resolveLandedHitAbsorbAndDamage(defender, {
      incomingDamage: 60,
      manaShieldFraction: 0.5,
      reason: 'damage',
      sourceId: 'hg_absorb',
    })
    assertCombatEntityVitalsInvariants(defender)
    expect(applied.earthArmorAbsorbed).toBe(20)
    expect(applied.wardAbsorbed).toBe(15)
    expect(applied.manaShieldAbsorbed).toBeGreaterThan(0)
    expect(defender.currentEarthArmor).toBe(0)
    expect(defender.currentWard).toBe(0)
    expect(defender.currentMp).toBeLessThan(mpBefore)
    expect(applied.hpDamage).toBeGreaterThan(0)
    expect(defender.currentHp).toBeLessThan(hpBefore)
  })

  it('respects CombatTiming bounds and crit multiplier guardrails', () => {
    expect(basicAttackIntervalSeconds(1.0)).toBeGreaterThan(0)
    expect(resolveEffectiveCooldownSec(10, 0.25)).toBe(7.5)
    expect(resolveEffectiveCooldownSec(10, 0.99)).toBeGreaterThanOrEqual(2)
    expect(
      resolveEffectiveCritMultiplier({
        baseCriticalDamage: 1.5,
        targetCritDamageReductionPercent: 0,
        combatContext: 'pve',
      }),
    ).toBe(1.5)
    expect(
      resolveEffectiveCritMultiplier({
        baseCriticalDamage: 2.5,
        scopedCritDamageBonus: 0.5,
        targetCritDamageReductionPercent: 0,
        combatContext: 'pvp_duel',
      }),
    ).toBeLessThanOrEqual(2.5)
  })

  it('computes finite zero-safe damage via WuxiaDamagePipeline even when Luc Can = 0', () => {
    const attacker = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    const defender = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
    })
    const res = resolveWuxiaDamageHit({
      attacker,
      defender,
      skill: {
        skillId: 'skill_starter_thai_to_truong_quyen',
        damageType: 'external',
        pianxiang: 'rou',
        baseValue: 10_000,
        weaponLock: 'quyen',
        extraArmorPenRate: 0.15,
      },
      rolls: { hit01: 0.01, block01: 0.99, crit01: 0.99, critTier01: 0.5 },
    })
    expect(Number.isFinite(res.finalDamage)).toBe(true)
    expect(res.finalDamage).toBeGreaterThanOrEqual(1)
  })
})
