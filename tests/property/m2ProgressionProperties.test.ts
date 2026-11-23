// Fast-check property tests for Milestone M2 domains:
// StatCap per-realm ceilings & 2-decimal precision, Quan The 40% diversion conservation,
// Ngu Can WWM Stamina Law, Equipment Bag/Overflow/Set/Gem invariants, and Cultivation/Breakthrough safety.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { resolveNguCanTrainingAttempt } from '@/core/body/NguCanTrainingSystem'
import { applyQuanTheInsightStream, QUAN_THE_REQUIRED_INSIGHT, setQuanTheEnabled } from '@/core/body/QuanTheDiversion'
import { applyCappedNguCanGains, getBaseStatCapForRealm, getEffectiveMainStatCap, roundStat2Decimal } from '@/core/body/StatCap'
import { BreakthroughArenaRuntime } from '@/core/breakthrough/BreakthroughArenaRuntime'
import { evaluateBreakthroughGateEligibility, evaluateCultivationProgress } from '@/core/cultivation/CultivationSystem'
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
  resolveEffectiveSocketedGems,
  resolveEquippedSets,
  socketGemOnEquippedSlot,
  unequipSlotToBag,
  unsocketGemFromEquippedSlot,
} from '@/core/equipment/EquipmentSystem'
import { getRealmTierIndex, LIVE_REALM_IDS } from '@/core/foundation/realm'
import { createDefaultProgressionSlice } from '@/services/save/slices/progressionSlice'
import { createDefaultPlayerSlice } from '@/services/save/slices/playerSlice'
import { createEquipmentItemInstance, WU_XING_GEM_CATALOG } from '@/data/equipment/gemsAndItemsCatalog'
import { VO_MON_SKILL_BY_SLOT } from '@/data/martial-arts/voMonBasicKit'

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
  it('StatCap enforces per-realm ceilings (20/100/1k/10k), +10% hidden bonus up to 14k, and 2-decimal precision', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LIVE_REALM_IDS),
        fc.integer({ min: 0, max: 6 }),
        liveFiveStatsArb,
        fc.double({ min: -50, max: 25_000, noNaN: false }),
        (realmId, hiddenCount, stats, delta) => {
          const cap = getEffectiveMainStatCap(realmId, hiddenCount)
          const base = getBaseStatCapForRealm(realmId)
          expect(cap).toBeGreaterThanOrEqual(base)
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

  it('QuanTheDiversion conserves insight when ON, never blocks insight when OFF, and auto-completes at 40,320', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: QUAN_THE_REQUIRED_INSIGHT }),
        fc.double({ min: -50, max: 80_000, noNaN: false }),
        (enabled, startProgress, rawInsight) => {
          const prog = createDefaultProgressionSlice()
          prog.bodyChapters.quanTheProgress = startProgress
          setQuanTheEnabled(prog, enabled)

          const res = applyQuanTheInsightStream(prog, rawInsight)
          const safeRaw = Number.isFinite(rawInsight) && rawInsight > 0 ? rawInsight : 0

          expect(res.divertedInsight).toBeGreaterThanOrEqual(0)
          expect(res.netInsight).toBeGreaterThanOrEqual(0)
          expect(prog.bodyChapters.quanTheProgress).toBeLessThanOrEqual(QUAN_THE_REQUIRED_INSIGHT)

          if (!enabled || startProgress >= QUAN_THE_REQUIRED_INSIGHT) {
            expect(res.divertedInsight).toBe(0)
            expect(res.netInsight).toBe(safeRaw)
          } else {
            expect(Math.abs(res.divertedInsight + res.netInsight - safeRaw)).toBeLessThanOrEqual(0.01)
            if (prog.bodyChapters.quanTheProgress >= QUAN_THE_REQUIRED_INSIGHT) {
              expect(prog.completedHiddenBodyRealms).toContain('innate')
              expect(prog.bodyChapters.quanTheEnabled).toBe(false)
            }
          }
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

  it('EquipmentSystem preserves bag/overflow caps, set dissolve protection, gem conservation, and slot invariants', () => {
    const opsArb = fc.array(
      fc.oneof(
        fc.constant({ kind: 'buy_blade' as const }),
        fc.constant({ kind: 'buy_mount' as const }),
        fc.constant({ kind: 'equip_bag_0' as const }),
        fc.constant({ kind: 'unequip_weapon' as const }),
        fc.constant({ kind: 'dissolve_bag_0' as const }),
        fc.constant({ kind: 'socket_weapon_gem' as const }),
        fc.constant({ kind: 'unsocket_weapon_gem' as const }),
        fc.constant({ kind: 'socket_mount_gem' as const }),
      ),
      { minLength: 5, maxLength: 40 },
    )

    fc.assert(
      fc.property(opsArb, (ops) => {
        const slice = createDefaultEquipmentSlice(100_000)
        const initialGems = 5
        slice.ownedGems['liet_tam'] = initialGems
        // Seed one protected cross-tier set piece in bag.
        slice.bag.push(
          createEquipmentItemInstance({
            instanceId: 'protected_set_item',
            templateId: 'kp_helm_t2',
            nameKey: 'n',
            slotId: 'helmet',
            tierIndex: 2,
            rarity: 'epic',
            origin: 'crafted',
            setId: 'kinh_phong',
          }),
        )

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
          } else if (op.kind === 'buy_mount') {
            buyFromStarterMerchant({
              slice,
              entryId: 'shop_postnatal_mount_courier_steed',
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
            if (target.isSetPieceProtected || target.setId !== undefined) {
              expect(res.ok).toBe(false)
              expect(res.reason).toBe('protected_set_piece')
              expect(slice.silver).toBe(silverBefore)
            }
          } else if (op.kind === 'socket_weapon_gem') {
            socketGemOnEquippedSlot(slice, 'weapon', 'liet_tam')
          } else if (op.kind === 'unsocket_weapon_gem') {
            unsocketGemFromEquippedSlot(slice, 'weapon')
          } else if (op.kind === 'socket_mount_gem') {
            const mRes = socketGemOnEquippedSlot(slice, 'mount', 'liet_tam')
            expect(mRes.ok).toBe(false)
            expect(mRes.reason).toBe('mount_not_socketable')
          }

          expect(slice.bag.length).toBeLessThanOrEqual(EQUIPMENT_BAG_SOFT_CAP)
          expect(slice.overflowQueue.length).toBeLessThanOrEqual(EQUIPMENT_OVERFLOW_CAP)
          expect(equipmentSliceSchema.safeParse(slice).success).toBe(true)
        }

        // Verify gem conservation across owned inventory + all socketed items.
        let socketedCount = 0
        for (const slotId of EQUIPMENT_SLOT_IDS) {
          if (slice.equipped[slotId]?.socketedGemId === 'liet_tam') socketedCount += 1
        }
        for (const item of [...slice.bag, ...slice.overflowQueue]) {
          if (item.socketedGemId === 'liet_tam') socketedCount += 1
        }
        expect((slice.ownedGems['liet_tam'] ?? 0) + socketedCount).toBe(initialGems)

        // Verify unique gem dedup invariant and cross-tier set counting.
        const effectiveGems = resolveEffectiveSocketedGems(slice)
        expect(new Set(effectiveGems.map((e) => e.gem.gemId)).size).toBe(effectiveGems.length)
        expect(WU_XING_GEM_CATALOG).toHaveLength(10)

        // Equip 2 Kinh Phong pieces across Tier 0 and Tier 2 to confirm Cross-Tier activation.
        slice.equipped.weapon = createEquipmentItemInstance({
          instanceId: 'kp_t0_w',
          templateId: 'kp_w',
          nameKey: 'n',
          slotId: 'weapon',
          tierIndex: 0,
          rarity: 'common',
          origin: 'crafted',
          setId: 'kinh_phong',
        })
        slice.equipped.helmet = createEquipmentItemInstance({
          instanceId: 'kp_t2_h',
          templateId: 'kp_h',
          nameKey: 'n',
          slotId: 'helmet',
          tierIndex: 2,
          rarity: 'epic',
          origin: 'crafted',
          setId: 'kinh_phong',
        })
        const sets = resolveEquippedSets(slice)
        expect(sets.countsBySetId['kinh_phong']).toBe(2)
        expect(sets.activeSets.some((s) => s.setDef.setId === 'kinh_phong')).toBe(true)
      }),
    )
  })

  it('CultivationSystem sub-tiers stay bounded in [1..18], monotonic, and Breakthrough carries zero stamina/loss penalty', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...LIVE_REALM_IDS),
        fc.integer({ min: 0, max: 20_000_000 }),
        fc.integer({ min: 0, max: 5_000_000 }),
        fc.boolean(),
        (realmId, totalA, extra, suppressed) => {
          const snapA = evaluateCultivationProgress(realmId, totalA)
          const snapB = evaluateCultivationProgress(realmId, totalA + extra)
          expect(snapA.subTier).toBeGreaterThanOrEqual(1)
          expect(snapA.subTier).toBeLessThanOrEqual(18)
          expect(snapB.subTier).toBeGreaterThanOrEqual(snapA.subTier)

          const gate = evaluateBreakthroughGateEligibility(realmId, totalA)
          expect(gate.staminaCost).toBe(0)
          expect(gate.eligibleExtreme).toBe(
            getRealmTierIndex(realmId) < LIVE_REALM_IDS.length - 1 && snapA.subTier >= 18,
          )

          const arena = new BreakthroughArenaRuntime({
            targetRealmId: gate.nextRealmId ?? 'innate',
            playerMaxHp: 200,
            playerMaxMp: 100,
            playerAttackPower: 40,
            playerMoveSpeedPxPerSec: 215,
            skillPort: {
              getEquippedSkills: () => VO_MON_SKILL_BY_SLOT,
              computeSkillDamageMultiplier: (s) => s.powerMultiplier,
            },
            equipmentSuppressed: suppressed,
          })
          arena.dispatchCommand({ kind: 'retreat' })
          const outSnap = arena.getSnapshot()
          expect(outSnap.outcome.status).toBe('retreated')
          expect(outSnap.outcome.zeroPenalty).toBe(true)
          expect(outSnap.outcome.unlockedTalentRollPending).toBe(false)
        },
      ),
    )
  })
})
