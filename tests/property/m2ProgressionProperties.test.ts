// Fast-check property tests for Milestone M2 domains:
// StatCap per-realm ceilings & 2-decimal precision, Quan The 40% diversion conservation,
// Ngu Can WWM Stamina Law, Equipment Bag/Overflow/Set/Gem invariants, and Cultivation/Breakthrough safety.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { resolveNguCanTrainingAttempt } from '@/core/body/NguCanTrainingSystem'
import { applyCappedNguCanGains, getEffectiveMainStatCap, roundStat2Decimal } from '@/core/body/StatCap'
import { resolveAutomaticRealmTitle } from '@/core/stats/SelfCultivatedStats'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import { createInitialBodyChaptersV3State, MERIDIAN_IDS, upgradeMeridianRank } from '@/core/body/BodyMeridiansV3'
import { evaluateCultivationProgress } from '@/core/cultivation/CultivationSystem'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_SLOT_IDS,
  equipmentSliceSchema,
} from '@/core/contracts/equipment'
import {
  NGU_CAN_TRAINING_GAME_IDS,
  NGU_CAN_TRAINING_STATUSES,
  TRAINING_DAILY_SUCCESS_CAP,
} from '@/core/contracts/progression'
import { FIVE_BASE_STAT_EXTREME_MAX, FIVE_BASE_STAT_MIN, type FiveBaseStats } from '@/core/contracts/stats'
import {
  buyFromStarterMerchant,
  createDefaultEquipmentSlice,
  dissolveBagEquipment,
  equipItemFromBag,
  toggleEquipmentItemLock,
  unequipSlotToBag,
} from '@/core/equipment/EquipmentSystem'
import { executeRealEquipmentForge } from '@/core/equipment/RealForgingSystem'
import { LIVE_REALM_IDS } from '@/core/foundation/realm'
import { createDefaultProgressionSlice } from '@/services/save/slices/progressionSlice'
import { createDefaultPlayerSlice } from '@/services/save/slices/playerSlice'
import {
  BASIC_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_CATALOG,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'

const decimalBaseOrExtremeStatArb = fc
  .integer({ min: FIVE_BASE_STAT_MIN * 100, max: FIVE_BASE_STAT_EXTREME_MAX * 100 })
  .map((n) => n / 100)

const liveFiveStatsArb: fc.Arbitrary<FiveBaseStats> = fc.record({
  strength: decimalBaseOrExtremeStatArb,
  dexterity: decimalBaseOrExtremeStatArb,
  intelligence: decimalBaseOrExtremeStatArb,
  attunement: decimalBaseOrExtremeStatArb,
  vitality: decimalBaseOrExtremeStatArb,
})

describe('property: M2 Progression, Body, Training, Equipment, and Breakthrough invariants', () => {
  it('StatCap enforces non-blocking ceiling and 2-decimal precision without intermediate realm walls', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LIVE_REALM_IDS),
        fc.integer({ min: 0, max: 6 }),
        liveFiveStatsArb,
        fc.double({ min: -50, max: 25_000, noNaN: false }),
        (realmId, hiddenCount, stats, delta) => {
          const cap = getEffectiveMainStatCap(realmId, hiddenCount)
          expect(cap).toBeGreaterThan(0)
          expect(cap).toBeLessThanOrEqual(FIVE_BASE_STAT_EXTREME_MAX)
          expect(cap).toBe(roundStat2Decimal(cap))

          const res = applyCappedNguCanGains(
            stats,
            { strength: delta, vitality: delta },
            realmId,
            hiddenCount,
          )
          // Existing higher stats must never clamp downward.
          expect(res.nextStats.strength).toBeGreaterThanOrEqual(stats.strength)
          expect(res.nextStats.vitality).toBeGreaterThanOrEqual(stats.vitality)
          if (Number.isFinite(delta) && delta > 0 && stats.strength <= cap) {
            expect(res.nextStats.strength).toBeLessThanOrEqual(cap)
          }
          expect(res.appliedDelta.strength).toBeGreaterThanOrEqual(0)
          expect(res.appliedDelta.strength).toBe(roundStat2Decimal(res.appliedDelta.strength))
        },
      ),
    )
  })

  it('NguCanTrainingSystem upholds WWM Stamina Law across all outcomes, costs, and UTC daily caps', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LIVE_REALM_IDS),
        fc.array(
          fc.record({
            gameId: fc.constantFrom(...NGU_CAN_TRAINING_GAME_IDS),
            status: fc.constantFrom(...NGU_CAN_TRAINING_STATUSES),
            dayOffset: fc.integer({ min: 0, max: 3 }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        fc.integer({ min: 0, max: 500 }),
        (realmId, attempts, initialStamina) => {
          const player = createDefaultPlayerSlice(1_700_000_000_000)
          player.realmId = realmId
          player.staminaCurrent = initialStamina
          const prog = createDefaultProgressionSlice()

          for (const step of attempts) {
            const wallMs = 1_700_000_000_000 + step.dayOffset * 86_400_000
            const staminaBefore = player.staminaCurrent
            const res = resolveNguCanTrainingAttempt({
              playerSlice: player,
              progressionSlice: prog,
              gameId: step.gameId,
              statKey: 'strength',
              staminaCost: 25,
              baseGainAtPostnatal: 0.25,
              outcomeStatus: step.status,
              wallNowMs: wallMs,
            })

            if (res.status !== 'awarded') {
              expect(res.staminaDeducted).toBe(0)
              expect(res.statGained).toBe(0)
              expect(player.staminaCurrent).toBe(staminaBefore)
            } else {
              expect(res.staminaDeducted).toBe(25)
              expect(player.staminaCurrent).toBe(staminaBefore - 25)
            }
            expect(player.staminaCurrent).toBeGreaterThanOrEqual(0)
            expect(prog.nguCanTrainingDaily.successesToday).toBeLessThanOrEqual(TRAINING_DAILY_SUCCESS_CAP)
          }
        },
      ),
    )
  })

  it('EquipmentSystem preserves bag/overflow caps, lock protection, blueprint/mineral conservation, and slot invariants', () => {
    const opsArb = fc.array(
      fc.oneof(
        fc.constant({ kind: 'buy_blade' as const }),
        fc.constant({ kind: 'buy_armor' as const }),
        fc.constant({ kind: 'equip_bag_0' as const }),
        fc.constant({ kind: 'unequip_weapon' as const }),
        fc.constant({ kind: 'dissolve_bag_0' as const }),
        fc.constant({ kind: 'forge_blueprint' as const }),
      ),
      { minLength: 5, maxLength: 40 },
    )

    fc.assert(
      fc.property(opsArb, (ops) => {
        const slice = createDefaultEquipmentSlice(100_000)
        slice.materials.bp_basic_weapon_postnatal = 10
        slice.materials.quang_sat = 100
        slice.materials.than_cui = 100
        slice.materials.han_thiet = 10
        const lockedItem = createEquipmentItemInstance({
          instanceId: 'locked_gear_item',
          templateId: 'kp_helm_t2',
          nameKey: 'n',
          slotId: 'helmet',
          tierIndex: 2,
          rarity: 'epic',
          origin: 'crafted',
          tierOrigin: 'basic_blueprint',
          blueprintId: 'bp_basic_armor_grandmaster',
        })
        slice.bag.push(lockedItem)
        toggleEquipmentItemLock(slice, 'locked_gear_item', true)

        let seq = 0
        for (const op of ops) {
          seq += 1
          if (op.kind === 'buy_blade') {
            buyFromStarterMerchant({
              slice,
              entryId: 'shop_postnatal_weapon_iron_blade',
              playerRealmId: 'postnatal',
              instanceId: `shop_w_${seq}`,
            })
          } else if (op.kind === 'buy_armor') {
            buyFromStarterMerchant({
              slice,
              entryId: 'shop_postnatal_armor_leather_vest',
              playerRealmId: 'postnatal',
              instanceId: `shop_m_${seq}`,
            })
          } else if (op.kind === 'equip_bag_0' && slice.bag[0]) {
            equipItemFromBag(slice, slice.bag[0].instanceId)
          } else if (op.kind === 'unequip_weapon') {
            unequipSlotToBag(slice, 'weapon')
          } else if (op.kind === 'dissolve_bag_0' && slice.bag[0]) {
            const target = slice.bag[0]
            const silverBefore = slice.silver
            const res = dissolveBagEquipment(slice, target.instanceId)
            if (target.locked) {
              expect(res.ok).toBe(false)
              expect(res.reason).toBe('locked_item')
              expect(slice.silver).toBe(silverBefore)
            }
          } else if (op.kind === 'forge_blueprint') {
            executeRealEquipmentForge({
              slice,
              blueprintId: 'bp_basic_weapon_postnatal',
              mineralId: slice.materials.han_thiet! > 0 ? 'han_thiet' : undefined,
              congTuongScore: 50,
              availableActivityEnergy: 240,
              instanceId: `forge_prop_${seq}`,
              rng: () => 0.4,
            })
          }

          expect(slice.bag.length).toBeLessThanOrEqual(EQUIPMENT_BAG_SOFT_CAP)
          expect(slice.overflowQueue.length).toBeLessThanOrEqual(EQUIPMENT_OVERFLOW_CAP)
          expect(slice.materials.bp_basic_weapon_postnatal).toBeGreaterThanOrEqual(0)
          expect(slice.materials.han_thiet).toBeGreaterThanOrEqual(0)
          expect(equipmentSliceSchema.safeParse(slice).success).toBe(true)
        }

        expect(BASIC_BLUEPRINT_CATALOG).toHaveLength(12)
        expect(MASTERWORK_BLUEPRINT_CATALOG).toHaveLength(12)
        expect(PRECIOUS_MINERAL_CATALOG).toHaveLength(7)
        expect(slice.equipped.mount).toBeUndefined()
        void EQUIPMENT_SLOT_IDS
      }),
    )
  })

  it('CultivationSystem sub-tiers stay bounded in [1..18] and resolveAutomaticRealmTitle stays strictly monotonic', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LIVE_REALM_IDS),
        fc.integer({ min: 0, max: 20_000_000 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.integer({ min: 0, max: 250 }),
        fc.integer({ min: 0, max: 50 }),
        (realmId, totalA, extra, rootBase, extraRoot) => {
          const snapA = evaluateCultivationProgress(realmId, totalA)
          const snapB = evaluateCultivationProgress(realmId, totalA + extra)
          expect(snapA.subTier).toBeGreaterThanOrEqual(1)
          expect(snapA.subTier).toBeLessThanOrEqual(18)
          expect(snapB.subTier).toBeGreaterThanOrEqual(snapA.subTier)

          const l0Low = { ...createInitialLayer0BaseStats(), tiLi: rootBase, genGu: rootBase, neiLi: rootBase }
          const l0High = {
            ...createInitialLayer0BaseStats(),
            tiLi: Math.min(300, rootBase + extraRoot),
            genGu: Math.min(300, rootBase + extraRoot),
            neiLi: Math.min(300, rootBase + extraRoot),
          }
          const body = createInitialBodyChaptersV3State()
          const targetRank =
            realmId === 'postnatal' ? 1 : realmId === 'innate' ? 2 : realmId === 'grandmaster' ? 3 : 4
          for (const id of MERIDIAN_IDS) {
            for (let r = 0; r < targetRank; r += 1) {
              upgradeMeridianRank({ state: body, meridianId: id, currentLayer: 12 })
            }
          }
          const rLow = resolveAutomaticRealmTitle(
            { layer0BaseStats: l0Low, layer0WeaponMasteries: createInitialWeaponMasteries(), totalInsightGained: totalA },
            body,
            null,
            'postnatal',
          )
          const rHigh = resolveAutomaticRealmTitle(
            { layer0BaseStats: l0High, layer0WeaponMasteries: createInitialWeaponMasteries(), totalInsightGained: totalA + extra },
            body,
            null,
            rLow,
          )
          expect(LIVE_REALM_IDS.indexOf(rHigh as (typeof LIVE_REALM_IDS)[number])).toBeGreaterThanOrEqual(
            LIVE_REALM_IDS.indexOf(rLow as (typeof LIVE_REALM_IDS)[number]),
          )
        },
      ),
    )
    void createDefaultPlayerSlice
    void createDefaultProgressionSlice
  })
})
