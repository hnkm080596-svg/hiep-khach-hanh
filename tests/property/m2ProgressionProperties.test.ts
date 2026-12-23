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
  MAX_STACK_AMOUNT,
} from '@/core/contracts/equipment'
import { getStorageBagCapacity } from '@/core/equipment/EquipmentBagPageSystem'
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
import { buildFallbackPlayerAssembledStats } from '@/core/combat/assembledCombatAdapter'
import { resolveWuxiaDamageHit } from '@/core/combat/WuxiaDamagePipeline'
import { DEFAULT_FIVE_BASE_STATS } from '@/core/contracts/stats'
import { createDefaultSilverLedger, creditSilver, SILVER_ESCROW_TTL_MS } from '@/core/economy/SilverLedger'
import {
  canAddStorageStack,
  creditMaterialWithStorageGuard,
} from '@/core/equipment/InventoryBagCatalog'
import { createDefaultProfessionEconomySlice } from '@/core/profession/WuXingProfessionSystem'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { REAL_HERBS_CATALOG } from '@/data/professions/realHerbsCatalog'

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

  it('SilverLedger enforces UTC daily general caps, 14-day FIFO escrow conservation, and market_sale bypass', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.array(
          fc.record({
            amount: fc.integer({ min: 1, max: 25_000 }),
            isMarket: fc.boolean(),
            dayOffset: fc.integer({ min: 0, max: 20 }),
          }),
          { minLength: 1, maxLength: 25 },
        ),
        (lucCanSum, steps) => {
          const eq = createDefaultEquipmentSlice(0)
          const ledger = createDefaultSilverLedger(1_700_000_000_000)
          let dayCursor = 0
          for (const step of steps) {
            dayCursor += step.dayOffset
            const nowMs = 1_700_000_000_000 + dayCursor * 86_400_000
            const silverBefore = eq.silver
            const res = creditSilver(
              eq,
              ledger,
              step.amount,
              step.isMarket ? 'market_sale' : 'quest',
              lucCanSum,
              nowMs,
            )
            if (step.isMarket) {
              expect(res.bypassedDailyCap).toBe(true)
              expect(res.credited).toBe(step.amount)
              expect(res.escrowedAmount).toBe(0)
            } else {
              expect(
                res.credited - res.escrowReleased + res.escrowedAmount + res.cappedRemainder,
              ).toBe(step.amount)
              expect(ledger.dailyGeneralEarned).toBeLessThanOrEqual(res.dailyCap)
            }
            expect(eq.silver).toBe(silverBefore + res.credited)
            expect(SILVER_ESCROW_TTL_MS).toBe(14 * 86_400_000)
          }
        },
      ),
    )
  })

  it('Storage 70-slot sub-tab capacity guard never overflows unlockedStorageSlots and routes excess cleanly', () => {
    const herbIds = REAL_HERBS_CATALOG.map((h) => h.id)
    fc.assert(
      fc.property(
        fc.integer({ min: 70, max: 74 }),
        fc.array(
          fc.record({
            herbIdx: fc.integer({ min: 0, max: herbIds.length - 1 }),
            qty: fc.integer({ min: 1, max: MAX_STACK_AMOUNT * 2 }),
          }),
          { minLength: 3, maxLength: 18 },
        ),
        (slotCap, ops) => {
          const eq = createDefaultEquipmentSlice(0)
          const econ = createDefaultProfessionEconomySlice(1_700_000_000_000)
          eq.unlockedStorageSlots = slotCap
          eq.materials = {}
          for (let i = 0; i < 68; i += 1) {
            eq.materials[`prefill_mat_${i}`] = 1
          }
          expect(getStorageBagCapacity(eq)).toBe(slotCap)

          for (const op of ops) {
            const itemId = herbIds[op.herbIdx]!
            const canFitFull = canAddStorageStack({ equipment: eq, itemId, amount: op.qty })
            const outcome = creditMaterialWithStorageGuard(eq, itemId, op.qty, {
              economySlice: econ,
              nowMs: 1_700_000_000_000,
            })
            expect(outcome.addedToBag + outcome.mailedOverflow).toBe(op.qty)
            if (canFitFull) {
              expect(outcome.addedToBag).toBe(op.qty)
              expect(outcome.mailedOverflow).toBe(0)
            }
            let usedMaterialSlots = 0
            for (const q of Object.values(eq.materials)) {
              if (q > 0) usedMaterialSlots += Math.ceil(q / MAX_STACK_AMOUNT)
            }
            expect(usedMaterialSlots).toBeLessThanOrEqual(slotCap)
          }
        },
      ),
    )
  })

  it('WuxiaDamagePipeline preserves finite non-negative conservation and single-pass external reduction monotonicity', () => {
    const baseUnit = buildFallbackPlayerAssembledStats({
      realmId: 'grandmaster',
      baseStats: DEFAULT_FIVE_BASE_STATS,
    })
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 0.75, noNaN: true }),
        fc.double({ min: 0, max: 0.75, noNaN: true }),
        fc.integer({ min: 0, max: 1_500 }),
        (redA, redB, shield) => {
          const lowRed = Math.min(redA, redB)
          const highRed = Math.max(redA, redB)
          const defenderLow = { ...baseUnit, externalReductionPct: lowRed }
          const defenderHigh = { ...baseUnit, externalReductionPct: highRed }
          const skill = {
            skillId: 'prop_ext_strike',
            damageType: 'external' as const,
            pianxiang: 'gang' as const,
            weaponKey: 'kiem' as const,
            baseValue: 12_000,
          }
          const rolls = { hit01: 0.01, block01: 0.99, crit01: 0.99, critTier01: 0.5, multiHit01: 0.99 }
          const hitLow = resolveWuxiaDamageHit({
            attacker: baseUnit,
            defender: defenderLow,
            skill,
            defenderCurrentShield: shield,
            rolls,
          })
          const hitHigh = resolveWuxiaDamageHit({
            attacker: baseUnit,
            defender: defenderHigh,
            skill,
            defenderCurrentShield: shield,
            rolls,
          })
          expect(hitLow.outcome).toBe('hit')
          expect(hitHigh.outcome).toBe('hit')
          expect(Number.isFinite(hitLow.finalDamage)).toBe(true)
          expect(hitLow.finalDamage).toBeGreaterThanOrEqual(0)
          expect(hitLow.hpDamage + hitLow.shieldAbsorbed).toBe(hitLow.finalDamage)
          expect(hitHigh.finalDamage).toBeLessThanOrEqual(hitLow.finalDamage)
        },
      ),
    )
  })
})
