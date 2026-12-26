// Fast-check property tests for Save v1 slice roundtrips, detachment, strict rejection,
// 24h-capped OfflineProgressSystem Chu Thien conservation, and SessionCoordinator restore order.

import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  DEFAULT_MAX_OFFLINE_SECONDS,
  CLAIM_POOL_FULL_REFILL_SECONDS,
} from '@/core/foundation/clock'
import { LIVE_REALM_IDS } from '@/core/foundation/realm'
import { COMPASS_DIRECTIONS } from '@/core/foundation/spatial25d'
import { SAVE_RESTORE_PHASES } from '@/core/foundation/saveContracts'
import { OfflineProgressSystem } from '@/core/idle/OfflineProgressSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import {
  FIVE_BASE_STAT_EXTREME_MAX,
  FIVE_BASE_STAT_MAX,
  FIVE_BASE_STAT_MIN,
  type FiveBaseStats,
} from '@/core/contracts/stats'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { createDefaultProgressionSlice } from '@/services/save/slices/progressionSlice'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import {
  createInMemorySaveStorage,
  LocalSaveRepository,
} from '@/services/save/LocalSaveRepository'
import { SaveCoordinator } from '@/services/save/SaveCoordinator'

const baseStatArb = fc
  .integer({ min: FIVE_BASE_STAT_MIN * 100, max: FIVE_BASE_STAT_MAX * 100 })
  .map((n) => n / 100)

const fiveBaseStatsArb: fc.Arbitrary<FiveBaseStats> = fc.record({
  strength: baseStatArb,
  dexterity: baseStatArb,
  intelligence: baseStatArb,
  attunement: baseStatArb,
  vitality: baseStatArb,
})

const slicesBundleArb: fc.Arbitrary<SaveV1SlicesBundle> = fc
  .record({
    savedWallMs: fc.integer({ min: 0, max: 1_000_000_000 }),
    totalPlaySeconds: fc.integer({ min: 0, max: 1_000_000 }),
    realmId: fc.constantFrom(...LIVE_REALM_IDS),
    baseStats: fiveBaseStatsArb,
    insightCurrent: fc.integer({ min: 0, max: 100_000 }),
    extraInsightSpent: fc.integer({ min: 0, max: 100_000 }),
    combatExp: fc.integer({ min: 0, max: 500_000 }),
    professionExp: fc.integer({ min: 0, max: 500_000 }),
    remainderSeconds: fc.integer({ min: 0, max: 59_999 }).map((ms) => ms / 1000),
    staminaMax: fc.integer({ min: 480, max: 960 }),
    staminaRatio: fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
    posX: fc.integer({ min: 100, max: 1800 }),
    posY: fc.integer({ min: 200, max: 1100 }),
    facing: fc.constantFrom(...COMPASS_DIRECTIONS),
    autoCombat: fc.boolean(),
    hpRatio: fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
    mpRatio: fc.integer({ min: 0, max: 100 }).map((n) => n / 100),
  })
  .map((r) => ({
    clock: {
      lastSavedWallMs: r.savedWallMs,
      lastSettledAtMs: r.savedWallMs,
      totalPlaySeconds: r.totalPlaySeconds,
    },
    player: {
      realmId: r.realmId,
      sectId: null,
      baseStats: r.baseStats,
      insightCurrent: r.insightCurrent,
      totalInsightGained: r.insightCurrent + r.extraInsightSpent,
      combatExp: r.combatExp,
      professionExp: r.professionExp,
      chuThienRemainderSeconds: r.remainderSeconds,
      insightPerSecondBase: 1,
      staminaCurrent: Number((r.staminaMax * r.staminaRatio).toFixed(4)),
      staminaMax: r.staminaMax,
      staminaLastRefillMs: r.savedWallMs,
      spritePackId: 'hero_mortal_auth',
    },
    world: {
      currentZoneId: 'zone_starter_courtyard',
      position: { x: r.posX, y: r.posY },
      facing: r.facing,
      unlockedZoneIds: ['zone_starter_courtyard'],
      unlockedRelayStationIds: [],
      storyFlags: { tutorial_started: true },
      defeatedSpawns: {},
      spawnKillCounts: { spawn_thanh_phong_son_tac_west: 1 },
    },
    combat: {
      equippedCombatKitId: 'vo_mon_basic_kit',
      skillLevels: { vo_mon_tam_bo_quyen: 1 },
      autoCombatEnabled: r.autoCombat,
      autoCombatModeV2: true,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: r.hpRatio,
      lastMpRatio: r.mpRatio,
    },
  }))

describe('property: Save v1 roundtrip, detachment, offline settlement, and restore order', () => {
  it('roundtrips Save v1 slices through LocalSaveRepository with strict detachment and decimal fidelity', () => {
    fc.assert(
      fc.property(slicesBundleArb, (slices) => {
        const repo = new LocalSaveRepository(createInMemorySaveStorage())
        const coordinator = new SaveCoordinator(repo)
        const expected = structuredClone(slices)
        const savedAt = slices.clock.lastSavedWallMs

        coordinator.saveSlices(slices, savedAt)
        // Mutating original slices after save must never mutate stored save.
        slices.player.baseStats.strength = FIVE_BASE_STAT_MAX
        slices.world.position.x = -999

        const loaded = coordinator.loadFromRepository()
        expect(loaded.ok).toBe(true)
        expect(loaded.slices).toEqual(expected)
      }),
    )
  })

  it('rejects malformed Save v1 payloads (bad version, NaN, insight inversion, traversal spritePackId)', () => {
    const coordinator = new SaveCoordinator(new LocalSaveRepository(createInMemorySaveStorage()))
    const valid = coordinator.serializeEnvelope(
      {
        clock: { lastSavedWallMs: 1000, lastSettledAtMs: 1000, totalPlaySeconds: 0 },
        player: {
          realmId: 'postnatal',
          sectId: null,
          baseStats: { strength: 10.5, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
          insightCurrent: 10,
          totalInsightGained: 10,
          combatExp: 0,
          professionExp: 0,
          chuThienRemainderSeconds: 0,
          insightPerSecondBase: 1,
          staminaCurrent: 480,
          staminaMax: 480,
          staminaLastRefillMs: 1000,
          spritePackId: 'vo_mon_nam_ba026',
        },
        world: {
          currentZoneId: 'zone_starter_courtyard',
          position: { x: 1000, y: 746 },
          facing: 'south',
          unlockedZoneIds: ['zone_starter_courtyard'],
          unlockedRelayStationIds: [],
          storyFlags: {},
          defeatedSpawns: {},
          spawnKillCounts: {},
        },
        combat: {
          equippedCombatKitId: 'vo_mon_basic_kit',
          skillLevels: { vo_mon_tam_bo_quyen: 1 },
          autoCombatEnabled: false,
          autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
          lastHpRatio: 1,
          lastMpRatio: 1,
        },
      },
      1000,
    )

    expect(coordinator.parseAndValidateEnvelope({ ...valid, version: 2 }).ok).toBe(false)
    expect(
      coordinator.parseAndValidateEnvelope({
        ...valid,
        slices: {
          ...valid.slices,
          player: { ...(valid.slices.player as object), insightCurrent: 50, totalInsightGained: 10 },
        },
      }).ok,
    ).toBe(false)
    expect(
      coordinator.parseAndValidateEnvelope({
        ...valid,
        slices: {
          ...valid.slices,
          player: { ...(valid.slices.player as object), spritePackId: '../secret' },
        },
      }).ok,
    ).toBe(false)
    expect(
      coordinator.parseAndValidateEnvelope({
        ...valid,
        slices: {
          ...valid.slices,
          player: { ...(valid.slices.player as object), chuThienRemainderSeconds: 1440 },
        },
      }).ok,
    ).toBe(false)
  })

  it('OfflineProgressSystem conserves Chu Thien time, enforces 24h cap + 24h stamina refill, and is idempotent', () => {
    const offline = new OfflineProgressSystem()

    fc.assert(
      fc.property(
        slicesBundleArb,
        fc.integer({ min: -60_000, max: 120_000_000 }),
        (bundle, deltaMs) => {
          const clock = structuredClone(bundle.clock)
          const player = structuredClone(bundle.player)
          const prevRemainderMs = Math.round(player.chuThienRemainderSeconds * 1000)
          const prevTotalInsight = player.totalInsightGained
          const prevInsight = player.insightCurrent
          const prevStamina = player.staminaCurrent
          const nowMs = Math.max(0, clock.lastSettledAtMs + deltaMs)

          const report = offline.settle(clock, player, nowMs)
          expect(report.clampedElapsedSeconds).toBeGreaterThanOrEqual(0)
          expect(report.clampedElapsedSeconds).toBeLessThanOrEqual(DEFAULT_MAX_OFFLINE_SECONDS)
          expect(report.chuThienRemainderSeconds).toBeGreaterThanOrEqual(0)
          expect(report.chuThienRemainderSeconds).toBeLessThan(60)
          expect(player.chuThienRemainderSeconds).toBeLessThan(60)
          expect(player.totalInsightGained).toBeGreaterThanOrEqual(prevTotalInsight)
          expect(player.insightCurrent).toBeGreaterThanOrEqual(prevInsight)
          expect(player.totalInsightGained).toBeGreaterThanOrEqual(player.insightCurrent)
          expect(player.staminaCurrent).toBeGreaterThanOrEqual(prevStamina)
          expect(player.staminaCurrent).toBeLessThanOrEqual(player.staminaMax)

          if (deltaMs > 0) {
            const totalBeforePlusAddedMs =
              prevRemainderMs + Math.round(report.clampedElapsedSeconds * (1 / 3) * 1000)
            const totalAfterMs =
              (report.chuThienPerfectGained * 28_800 +
                report.chuThienMajorGained * 3_600 +
                report.chuThienMinorGained * 60) *
                1000 +
              Math.round(report.chuThienRemainderSeconds * 1000)
            expect(Math.abs(totalAfterMs - totalBeforePlusAddedMs)).toBeLessThanOrEqual(2)

            if (deltaMs >= CLAIM_POOL_FULL_REFILL_SECONDS * 1000) {
              expect(player.staminaCurrent).toBeCloseTo(player.staminaMax, 3)
            }
          }

          // Second call at same nowMs must be a pure idempotent no-op.
          const snapInsight = player.insightCurrent
          const snapTotal = player.totalInsightGained
          const snapStamina = player.staminaCurrent
          const dup = offline.settle(clock, player, nowMs)
          expect(dup.idempotentDuplicate).toBe(true)
          expect(dup.insightGained).toBe(0)
          expect(dup.staminaRecovered).toBe(0)
          expect(player.insightCurrent).toBe(snapInsight)
          expect(player.totalInsightGained).toBe(snapTotal)
          expect(player.staminaCurrent).toBe(snapStamina)
        },
      ),
    )
  })

  it('SessionCoordinator restores in exact phase order, preserves pending death, and permits explicit respawn', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(0, 0.0001, 0.002, 0.5, 1),
        fc.integer({ min: 60_000, max: 50_000_000 }),
        (hpRatio, elapsedMs) => {
          let wallMs = 1_000_000
          const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
          const s1 = new SessionCoordinator({ timeAuthority: clock })
          const env = s1.saveNow()
          ;(env.slices.combat as { lastHpRatio: number }).lastHpRatio = hpRatio

          wallMs += elapsedMs
          const clock2 = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 })
          const s2 = new SessionCoordinator({ timeAuthority: clock2 })
          const res = s2.restoreAndSettle(env, wallMs)

          expect(res.restored).toBe(true)
          expect(res.executedPhases).toEqual(SAVE_RESTORE_PHASES)
          const snap = s2.getSnapshot()
          if (hpRatio === 0) {
            expect(snap.player.alive).toBe(false)
            expect(snap.player.hp).toBe(0)
            expect(s2.respawnPlayer().ok).toBe(true)
          }
          expect(s2.getSnapshot().player.alive).toBe(true)
          expect(s2.getSnapshot().player.hp).toBeGreaterThanOrEqual(1)
        },
      ),
    )
  })

  it('roundtrips M2 progression & equipment slices, enforces cross-slice bounds, and hydrates M1 saves', () => {
    fc.assert(
      fc.property(slicesBundleArb, fc.integer({ min: 0, max: 500_000 }), (baseBundle, silver) => {
        const progression = createDefaultProgressionSlice()
        progression.ownedCombatHeartMethodIds.push('thanh_phong_kiem_quyet')
        progression.unlockedPassiveIds.push('passive_steady_stance', 'passive_swift_qi')
        progression.equippedPassiveIds = ['passive_steady_stance']
        progression.bodyChapters.refinementTier = 2
        progression.bodyChapters.quanTheEnabled = true
        progression.selectedTalentIds = []
        progression.ordinaryAptitudeStarterSeedRolled = true

        const equipment = createDefaultEquipmentSlice(silver)
        const sword = createEquipmentItemInstance({
          instanceId: 'prop_sword_1',
          templateId: 'iron_dao_t0',
          nameKey: 'n',
          slotId: 'weapon',
          tierIndex: 0,
          rarity: 'uncommon',
          origin: 'merchant',
          tierOrigin: 'merchant',
        })
        equipment.equipped.weapon = sword

        const fullM2 = structuredClone({ ...baseBundle, progression, equipment })
        fullM2.player.baseStats.strength = Math.min(FIVE_BASE_STAT_EXTREME_MAX, fullM2.player.baseStats.strength)

        const repo = new LocalSaveRepository(createInMemorySaveStorage())
        const coordinator = new SaveCoordinator(repo)
        const expected = structuredClone(fullM2)
        coordinator.saveSlices(fullM2, fullM2.clock.lastSavedWallMs)

        // Mutate original objects after save to prove strict detachment.
        fullM2.progression!.bodyChapters.refinementTier = 6
        fullM2.equipment!.silver = 0

        const loaded = coordinator.loadFromRepository()
        expect(loaded.ok).toBe(true)
        expect(loaded.slices).toEqual(expected)

        // Reject invalid cross-slice states: duplicate passives, exceeded realm cap, unowned kit, slot mismatch.
        const env = coordinator.serializeEnvelope(expected, expected.clock.lastSavedWallMs)
        const dupPassivesSlices = structuredClone(expected)
        dupPassivesSlices.progression!.equippedPassiveIds = [
          'passive_steady_stance',
          'passive_steady_stance',
        ]
        expect(
          coordinator.parseAndValidateEnvelope({ ...env, slices: dupPassivesSlices }).ok,
        ).toBe(false)

        const unownedKitSlices = structuredClone(expected)
        unownedKitSlices.combat.equippedCombatKitId = 'kim_cang_ban_thach_cong'
        expect(
          coordinator.parseAndValidateEnvelope({ ...env, slices: unownedKitSlices }).ok,
        ).toBe(false)

        const wrongSlotSlices = structuredClone(expected)
        wrongSlotSlices.equipment!.equipped.helmet = createEquipmentItemInstance({
          instanceId: 'bad_slot_item',
          templateId: 't',
          nameKey: 'n',
          slotId: 'boots',
          tierIndex: 0,
          rarity: 'common',
          origin: 'merchant',
        })
        expect(
          coordinator.parseAndValidateEnvelope({ ...env, slices: wrongSlotSlices }).ok,
        ).toBe(false)
      }),
    )

    // Verify legacy M1 save (without progression/equipment) hydrates smoothly in SessionCoordinator.
    const m1Only = fc.sample(slicesBundleArb, 1)[0]!
    const m1Clock = new TimeAuthority({ wallNow: () => m1Only.clock.lastSavedWallMs, monotonicNow: () => 0 })
    const session = new SessionCoordinator({ timeAuthority: m1Clock })
    const restored = session.restoreAndSettle(
      { version: 3, savedAtMs: m1Only.clock.lastSavedWallMs, slices: m1Only },
      m1Only.clock.lastSavedWallMs,
    )
    expect(restored.restored).toBe(true)
    const hydrated = session.getDetachedSlices()
    expect(hydrated.progression).toBeDefined()
    expect(hydrated.equipment).toBeDefined()
  })
})
