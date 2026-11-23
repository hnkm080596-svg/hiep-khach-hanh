// Fast-check property tests for 2-layer evade, EntityVitalsSystem absorption invariants,
// all 10 Wu Xing reactions without pathway locks, and hitGroupId anti-recursion.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import type { CombatEntity, DamageType } from '@/core/contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { asCombatEntityId } from '@/core/foundation/ids'
import {
  getArmorMitigationPercent,
  getHitChance,
  getRealmPressureMultiplier,
  MIN_HIT_CHANCE,
} from '@/core/combat/Accuracy'
import { CombatHitPipeline } from '@/core/combat/CombatHitPipeline'
import {
  computeEnemyBasicAttackIntervalSec,
  MIN_ENEMY_ATTACK_INTERVAL_SEC,
  resolveEffectiveCooldownSec,
} from '@/core/combat/CombatTiming'
import {
  assertCombatEntityVitalsInvariants,
  assertCombatHitOutcomeInvariants,
} from '@/core/combat/invariants'
import { ReactionFieldSystem } from '@/core/reaction/ReactionFieldSystem'
import { createDefaultSealProvenance } from '@/core/reaction/ReactionProvenance'
import { RealtimeReactionAdapter } from '@/core/reaction/RealtimeReactionAdapter'
import { resolveCombatStats } from '@/core/stats/StatCalculator'
import { CANONICAL_REACTIONS } from '@/data/reaction/ReactionDefinitions'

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
  const stats = resolveCombatStats(
    {
      ...DEFAULT_FIVE_BASE_STATS,
      strength: opts.strength,
      dexterity: opts.dexterity,
      vitality: opts.vitality,
    },
    [
      { id: 'w', sourceId: 'test', sourceType: 'heart_method', stat: 'wardMax', flat: opts.ward },
      {
        id: 'ea',
        sourceId: 'test',
        sourceType: 'heart_method',
        stat: 'maxEarthArmor',
        flat: opts.earthArmor,
      },
      {
        id: 'ms',
        sourceId: 'test',
        sourceType: 'heart_method',
        stat: 'manaShieldPercent',
        flat: opts.manaShield,
      },
    ],
    { zoneTierIndex: opts.zoneTierIndex },
  )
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

describe('property: CombatHitPipeline, EntityVitalsSystem, and Wu Xing reactions', () => {
  it('enforces Accuracy, Armor, RealmPressure, and Timing bounds across arbitrary inputs', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 100_000, noNaN: false }),
        fc.double({ min: -100, max: 100_000, noNaN: false }),
        fc.integer({ min: 0, max: 5 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 30, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (acc, eva, tier, pierce, baseCd, cdr) => {
          const hitChance = getHitChance(acc, eva)
          expect(hitChance).toBeGreaterThanOrEqual(MIN_HIT_CHANCE)
          expect(hitChance).toBeLessThanOrEqual(1)

          const armorMit = getArmorMitigationPercent(acc, tier, pierce)
          expect(armorMit).toBeGreaterThanOrEqual(0)
          expect(armorMit).toBeLessThanOrEqual(0.75)

          const effectiveCd = resolveEffectiveCooldownSec(baseCd, cdr)
          expect(effectiveCd).toBeGreaterThanOrEqual(0)
          expect(effectiveCd).toBeLessThanOrEqual(baseCd + 1e-9)

          const enemyInterval = computeEnemyBasicAttackIntervalSec(acc)
          expect(enemyInterval).toBeGreaterThanOrEqual(MIN_ENEMY_ATTACK_INTERVAL_SEC)

          const pressure = getRealmPressureMultiplier(tier, 0, 1)
          expect(pressure).toBeGreaterThanOrEqual(1)
        },
      ),
    )
  })

  it('preserves vitals invariants, absorption conservation, and undefeatable safety across random combat hits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 5000 }),
        fc.integer({ min: 10, max: 5000 }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        fc.double({ min: 0, max: 0.8, noNaN: true }),
        fc.constantFrom<DamageType>('physical', 'primordial', 'elemental'),
        fc.double({ min: 0.2, max: 4.0, noNaN: true }),
        fc.double({ min: 0, max: 0.9999, noNaN: true }),
        fc.boolean(),
        fc.boolean(),
        (str, vit, ward, earthArmor, manaShield, damageType, powerMult, rngVal, spatialHit, undefeatable) => {
          const pipeline = new CombatHitPipeline()
          pipeline.setRandomSource(() => rngVal)

          const attacker = makeEntity('player', {
            strength: str,
            dexterity: 100,
            vitality: 50,
            ward: 0,
            earthArmor: 0,
            manaShield: 0,
            zoneTierIndex: 0,
            realmIndex: 1,
          })
          const defender = makeEntity('enemy', {
            strength: 20,
            dexterity: 100,
            vitality: vit,
            ward,
            earthArmor,
            manaShield,
            zoneTierIndex: 0,
            realmIndex: 0,
            undefeatable,
          })

          const hpBefore = defender.currentHp
          const outcome = pipeline.resolveActionHit(attacker, defender, {
            hitGroupId: 'prop_hg',
            damageType,
            components:
              damageType === 'elemental'
                ? [{ kind: 'element', element: 'fire', ratio: 1 }]
                : undefined,
            powerMultiplier: powerMult,
            spatialHitConfirmed: spatialHit,
          })

          assertCombatHitOutcomeInvariants(outcome)
          assertCombatEntityVitalsInvariants(defender)
          assertCombatEntityVitalsInvariants(attacker)

          if (!spatialHit) {
            expect(outcome.outcome).toBe('miss')
            expect(outcome.evadeLayer).toBe('spatial_miss')
            expect(defender.currentHp).toBe(hpBefore)
          }
          if (undefeatable) {
            expect(defender.alive).toBe(true)
            expect(defender.currentHp).toBeGreaterThanOrEqual(1)
            expect(outcome.targetKilled).toBe(false)
          }
        },
      ),
    )
  })

  it('unlocks all 10 Wu Xing reactions and enforces max 1 reaction per hitGroupId and lotus anti-recursion', () => {
    const sourceId = asCombatEntityId('player')
    const prov = createDefaultSealProvenance(sourceId, 'prop_skill')
    const fieldSys = new ReactionFieldSystem()

    fc.assert(
      fc.property(
        fc.constantFrom(...CANONICAL_REACTIONS),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.string({ minLength: 1, maxLength: 10 }),
        (reaction, firstStacks, secondStacks, hgSuffix) => {
          const firstElem =
            reaction.relation === 'sinh' ? reaction.elements.parent! : reaction.elements.attacker!
          const secondElem =
            reaction.relation === 'sinh' ? reaction.elements.child! : reaction.elements.defender!

          const adapter = new RealtimeReactionAdapter({ reactions: [reaction] })
          adapter.applySeal({
            targetId: 'target_1',
            element: firstElem,
            stacks: firstStacks,
            provenance: prov,
          })

          const hitGroupId = `hg_${reaction.id}_${hgSuffix}`
          const res1 = adapter.resolveHitPhase({
            targetId: 'target_1',
            appliedStacks: secondStacks,
            provenance: prov,
            phase: {
              hitGroupId,
              phaseIndex: 0,
              element: secondElem,
              sourceId,
            },
          })

          expect(res1.triggeredReaction?.reactionId).toBe(reaction.id)
          expect(res1.triggeredReaction?.relation).toBe(reaction.relation)

          // Same hitGroupId + targetId must always block a second reaction trigger.
          adapter.applySeal({
            targetId: 'target_1',
            element: firstElem,
            stacks: 2,
            provenance: prov,
          })
          const res2 = adapter.resolveHitPhase({
            targetId: 'target_1',
            appliedStacks: 2,
            provenance: prov,
            phase: {
              hitGroupId,
              phaseIndex: 1,
              element: secondElem,
              sourceId,
            },
          })
          expect(res2.triggeredReaction).toBeUndefined()
          expect(res2.skipReason).toBe('hit_group_reaction_limit')

          const lotusBlocked = fieldSys.trySpawnHoaLien({
            ownerId: sourceId,
            targetId: 'target_1',
            x: 100,
            y: 100,
            nowSeconds: 10,
            isLotusSourced: true,
          })
          expect(lotusBlocked).toEqual({ spawned: false, reason: 'lotus_sourced_blocked' })
        },
      ),
    )
  })
})
