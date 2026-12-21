// Fast-check property tests for CombatTiming, EntityVitalsSystem absorption/undefeatable conservation,
// and WuxiaDamagePipeline 9-step numerical invariants (zero-safe Luc Can = 0, def floor 0.25, resist floor 0.15).

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  buildFallbackPlayerAssembledStats,
  buildResolvedCombatStatsFromAssembled,
} from '@/core/combat/assembledCombatAdapter'
import { CombatHitPipeline } from '@/core/combat/CombatHitPipeline'
import {
  computeEnemyBasicAttackIntervalSec,
  MIN_ENEMY_ATTACK_INTERVAL_SEC,
  resolveEffectiveCooldownSec,
} from '@/core/combat/CombatTiming'
import { assertCombatEntityVitalsInvariants } from '@/core/combat/invariants'
import { resolveWuxiaDamageHit, type AttackFacingAngle, type WuxiaDamageType } from '@/core/combat/WuxiaDamagePipeline'
import type { CombatEntity } from '@/core/contracts/combat'
import { asCombatEntityId } from '@/core/foundation/ids'
import { PIANXIANG_IDS } from '@/core/pianxiang/pianxiang'
import { createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import { assembleUnitStats } from '@/core/stats/UnitStatAssembler'

function makeEntity(
  id: string,
  opts: {
    strength: number
    dexterity: number
    vitality: number
    ward: number
    earthArmor: number
    manaShield: number
    zoneTierIndex: number
    realmIndex: number
    undefeatable?: boolean
  },
): CombatEntity {
  const assembled = buildFallbackPlayerAssembledStats({
    realmId: 'postnatal',
    baseStats: {
      strength: opts.strength,
      dexterity: opts.dexterity,
      intelligence: 20,
      attunement: 20,
      vitality: opts.vitality,
    },
  })
  const baseResolved = buildResolvedCombatStatsFromAssembled({
    assembled,
    zoneTierIndex: opts.zoneTierIndex,
  })
  const stats = {
    ...baseResolved,
    wardMax: opts.ward,
    maxEarthArmor: opts.earthArmor,
    manaShieldPercent: opts.manaShield,
  }
  return {
    id: asCombatEntityId(id),
    name: id,
    type: id === 'player' ? 'player' : 'enemy',
    baseStats: stats,
    stats,
    currentHp: stats.maxHp,
    maxHp: stats.maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: opts.ward,
    currentEarthArmor: opts.earthArmor,
    maxEarthArmor: stats.maxEarthArmor,
    secondsSinceLastHitLanded: 10,
    realmIndex: opts.realmIndex,
    zoneTierIndex: opts.zoneTierIndex,
    alive: true,
    undefeatable: opts.undefeatable,
  }
}

describe('property: CombatTiming, EntityVitalsSystem, and WuxiaDamagePipeline 9-step invariants', () => {
  it('enforces CombatTiming cooldown and enemy attack interval bounds across arbitrary inputs', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 100_000, noNaN: false }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (speed, baseCd, cdr) => {
          const effectiveCd = resolveEffectiveCooldownSec(baseCd, cdr)
          expect(effectiveCd).toBeGreaterThanOrEqual(0)
          expect(effectiveCd).toBeLessThanOrEqual(baseCd + 1e-9)

          const enemyInterval = computeEnemyBasicAttackIntervalSec(speed)
          expect(enemyInterval).toBeGreaterThanOrEqual(MIN_ENEMY_ATTACK_INTERVAL_SEC)
        },
      ),
    )
  })

  it('preserves EntityVitalsSystem absorption conservation and undefeatable safety across random direct hits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5000 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        fc.double({ min: 0, max: 0.8, noNaN: true }),
        fc.boolean(),
        (rawDamage, vit, ward, earthArmor, manaShield, undefeatable) => {
          const pipeline = new CombatHitPipeline()
          const defender = makeEntity('enemy', {
            strength: 20,
            dexterity: 20,
            vitality: vit,
            ward,
            earthArmor,
            manaShield,
            zoneTierIndex: 0,
            realmIndex: 0,
            undefeatable,
          })

          pipeline.vitals.applyDirectDamage(defender, rawDamage, 'damage', 'prop_hit')
          assertCombatEntityVitalsInvariants(defender)

          if (undefeatable) {
            expect(defender.alive).toBe(true)
            expect(defender.currentHp).toBeGreaterThanOrEqual(1)
          }
        },
      ),
    )
  })

  it('guarantees zero-safe finite 9-step WuxiaDamagePipeline outputs (incl. Luc Can = 0, facing, shield cap, parry)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 200 }),
        fc.integer({ min: 0, max: 150 }),
        fc.integer({ min: 0, max: 150 }),
        fc.constantFrom<WuxiaDamageType>('internal', 'external'),
        fc.constantFrom(...PIANXIANG_IDS),
        fc.constantFrom<AttackFacingAngle>('front', 'flank', 'back'),
        fc.boolean(),
        fc.double({ min: 0, max: 0.9999, noNaN: true }),
        (atkStat, defStat, atkPx, defPx, damageType, pianxiang, facing, parryActive, rng) => {
          const attacker = assembleUnitStats({
            realmId: 'grandmaster',
            layer0BaseStats: {
              tiLi: atkStat,
              shenFa: atkStat,
              genGu: atkStat,
              neiLi: atkStat,
              zhiJue: atkStat,
              jingJue: atkStat,
              wuXing: 5,
              fuYuan: 5,
            },
            layer0WeaponMasteries: createInitialWeaponMasteries(),
            contributions: [
              { sourceId: 'atk_px', layer: 5, pianXiang: { [pianxiang]: atkPx } },
            ],
          })
          const defender = assembleUnitStats({
            realmId: 'grandmaster',
            layer0BaseStats: {
              tiLi: defStat,
              shenFa: defStat,
              genGu: defStat,
              neiLi: defStat,
              zhiJue: defStat,
              jingJue: defStat,
              wuXing: 5,
              fuYuan: 5,
            },
            layer0WeaponMasteries: createInitialWeaponMasteries(),
            contributions: [
              { sourceId: 'def_px', layer: 5, pianXiang: { [pianxiang]: defPx } },
            ],
          })

          const res = resolveWuxiaDamageHit({
            attacker,
            defender,
            skill: {
              skillId: 'prop_skill',
              damageType,
              pianxiang,
              baseValue: 10_000,
              extraArmorPenRate: 0.15,
            },
            facing,
            defenderPerfectParryActive: parryActive,
            defenderCurrentShield: defender.maxHp * 2,
            rolls: { hit01: rng, block01: rng, crit01: rng, critTier01: rng },
          })

          expect(Number.isFinite(res.finalDamage)).toBe(true)
          expect(Number.isFinite(res.hpDamage)).toBe(true)
          expect(res.finalDamage).toBeGreaterThanOrEqual(0)
          expect(res.hpDamage).toBeGreaterThanOrEqual(0)
          expect(res.shieldAbsorbed).toBeLessThanOrEqual(Math.ceil(defender.maxHp * 0.6) + 1)

          if (parryActive) {
            expect(res.outcome).toBe('perfect_parry')
            expect(res.hpDamage).toBe(0)
          }
        },
      ),
    )
  })
})
