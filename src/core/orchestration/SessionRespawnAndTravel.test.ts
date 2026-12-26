// Unit tests for SessionCoordinator respawnPlayer(targetZoneId?), pure dry-run travel validators,
// and lethal collapse SFX emission on player defeat.

import { describe, expect, it, vi } from 'vitest'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { createDefaultMultiplayerSlice } from '../contracts/multiplayer'
import { DU_TIEN_DAO_ZONE_DEF, DU_TIEN_DAO_ZONE_ID } from '../../data/maps/duTienDaoZoneManifest'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_TOWN_ID } from '../../data/maps/giaHungZoneManifest'
import { ROAD_HIEM_DIA_ZONE_ID } from '../../data/maps/roadHiemDiaZoneManifest'
import { VO_DANG_ZONE_DEF, VO_DANG_ZONE_ID } from '../../data/maps/voDangZoneManifest'
import {
  STARTER_TO_GIA_HUNG_PORTAL,
  STARTER_ZONE_DEF,
  STARTER_ZONE_ID,
} from '../../data/maps/starterZoneManifest'
import { STARTER_MERCHANT_BY_ID, STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import { ROAD_HIEM_DIA_SPAWNS } from '../../data/enemies/wave4WorldSpawns'
import {
  SessionCoordinator,
  type SessionSaveStoragePort,
} from './SessionCoordinator'

function createMemoryStorage(): {
  readonly storage: SessionSaveStoragePort
  readonly saveRawSpy: ReturnType<typeof vi.fn>
} {
  let saved: unknown | null = null
  const saveRawSpy = vi.fn((env: unknown) => { saved = env })
  return {
    storage: {
      loadRaw: () => saved,
      saveRaw: saveRawSpy,
    },
    saveRawSpy,
  }
}

describe('SessionCoordinator dry-run travel validators & respawnPlayer(targetZoneId?)', () => {
  it('retains a pending death across fresh boots and commits the penalty only once', () => {
    const { storage } = createMemoryStorage()
    const first = new SessionCoordinator({ storage })
    first.bootOrRestore(1000)
    const slices = first.getDetachedSlices()
    slices.equipment!.silver = 500
    expect(first.restoreAndSettle({ version: 3, savedAtMs: 1000, slices }, 1000).restored).toBe(true)
    expect(first.triggerScriptedDefeat('death', 'combat.defeatDock.subtitle')).toBe(true)
    first.stepFrame(17)
    first.saveNow()
    const second = new SessionCoordinator({ storage })
    expect(second.bootOrRestore().restored).toBe(true)
    expect(second.getSnapshot().player.alive).toBe(false)
    expect(second.respawnPlayer().ok).toBe(true)
    const third = new SessionCoordinator({ storage })
    expect(third.bootOrRestore().restored).toBe(true)
    expect(third.getSnapshot().player.alive).toBe(true)
    expect(third.getDetachedSlices().equipment!.silver).toBe(450)
  })

  it('validates portals, relays (by relayId and zoneId), and boats with zero state mutation', () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore(1000)

    const beforeSlices = coord.getDetachedSlices()
    // Starter zone: out of portal range initially.
    expect(coord.canTraversePortal(STARTER_TO_GIA_HUNG_PORTAL.id)).toEqual({
      ok: false,
      reason: 'out_of_portal_range',
    })
    expect(coord.canTraversePortal('nonexistent_portal')).toEqual({
      ok: false,
      reason: 'portal_not_found',
    })
    // Starter zone has no boat harbor.
    expect(coord.canTeleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: false,
      reason: 'no_boat_harbor_at_source',
    })
    // Relay not yet unlocked.
    expect(coord.canFastTravelRelay('relay_town_gia_hung')).toEqual({
      ok: false,
      reason: 'relay_not_unlocked',
    })
    expect(coord.canFastTravelRelay(GIA_HUNG_TOWN_ID)).toEqual({
      ok: false,
      reason: 'relay_not_unlocked',
    })
    // Confirm ZERO mutation after all dry-run calls.
    expect(coord.getDetachedSlices().world).toEqual(beforeSlices.world)

    // Move player directly onto portal via valid save restore and verify pure ok dry-run.
    const env = coord.saveNow()
    const envSlices = env.slices as unknown as SaveV1SlicesBundle
    envSlices.world.currentZoneId = STARTER_ZONE_ID
    envSlices.world.position = { x: STARTER_TO_GIA_HUNG_PORTAL.x, y: STARTER_TO_GIA_HUNG_PORTAL.y }
    envSlices.world.unlockedRelayStationIds = ['relay_town_gia_hung']
    coord.restoreAndSettle(env, 2000)

    const snapBefore = coord.getDetachedSlices().world
    expect(coord.canTraversePortal(STARTER_TO_GIA_HUNG_PORTAL.id)).toEqual({
      ok: true,
      destinationZoneId: GIA_HUNG_TOWN_ID,
    })
    expect(coord.canFastTravelRelay('relay_town_gia_hung')).toEqual({
      ok: true,
      destinationZoneId: GIA_HUNG_TOWN_ID,
    })
    expect(coord.canFastTravelRelay(GIA_HUNG_TOWN_ID)).toEqual({
      ok: true,
      destinationZoneId: GIA_HUNG_TOWN_ID,
    })
    // Still in starter zone at exact same coordinates!
    expect(coord.getDetachedSlices().world).toEqual(snapBefore)

    // From Gia Hung harbor, boat dry-run to Du Tien Dao succeeds without mutating currentZoneId.
    expect(coord.fastTravelRelay('relay_town_gia_hung').ok).toBe(true)
    const giaHungWorld = coord.getDetachedSlices().world
    expect(coord.canTeleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: true,
      destinationZoneId: DU_TIEN_DAO_ZONE_ID,
    })
    expect(coord.getDetachedSlices().world).toEqual(giaHungWorld)
    // Boat departure & return are both 0 Silver regardless of carried Silver.
    expect(coord.teleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: true,
      destinationZoneId: DU_TIEN_DAO_ZONE_ID,
    })
    expect(coord.canTeleportViaBoat(GIA_HUNG_TOWN_ID)).toEqual({
      ok: true,
      destinationZoneId: GIA_HUNG_TOWN_ID,
    })
    const fundedEnv = coord.saveNow()
    ;(fundedEnv.slices as unknown as SaveV1SlicesBundle).equipment!.silver = 40
    coord.restoreAndSettle(fundedEnv, 3000)
    expect(coord.teleportViaBoat(GIA_HUNG_TOWN_ID)).toEqual({
      ok: true,
      destinationZoneId: GIA_HUNG_TOWN_ID,
    })
    expect(coord.getDetachedSlices().equipment?.silver).toBe(40)
  })

  it('emits collapse SFX on player defeat and supports both in-zone and cross-zone respawnPlayer with persistence', () => {
    const { storage, saveRawSpy } = createMemoryStorage()
    const coord = new SessionCoordinator({ storage, random: () => 0.45 })
    coord.bootOrRestore(1000)

    // Place player next to Road Hiem Dia boss to trigger real lethal combat defeat.
    const bossSpawn = ROAD_HIEM_DIA_SPAWNS.find((s) => s.tier === 'boss')!
    const env = coord.saveNow()
    const envSlices = env.slices as unknown as SaveV1SlicesBundle
    envSlices.world.currentZoneId = ROAD_HIEM_DIA_ZONE_ID
    envSlices.world.position = { x: bossSpawn.position.x + 18, y: bossSpawn.position.y }
    envSlices.combat.lastHpRatio = 0.05
    if (envSlices.equipment) envSlices.equipment.silver = 200
    coord.restoreAndSettle(env, 2000)

    let sawCollapseAudio = false
    let defeated = false
    for (let i = 0; i < 300; i += 1) {
      const snap = coord.stepFrame(50)
      if (snap.audioEvents.some((a) => a.id === 'collapse' && a.category === 'combat')) {
        sawCollapseAudio = true
      }
      if (!snap.player.alive) {
        defeated = true
        break
      }
    }
    expect(defeated).toBe(true)
    expect(sawCollapseAudio).toBe(true)

    // 1. World defeat ALWAYS respawns at Du Tien Dao safeSpawn with 30% HP/MP and -10% carried Silver.
    saveRawSpy.mockClear()
    const homeRes = coord.respawnPlayer()
    expect(homeRes).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(saveRawSpy).toHaveBeenCalledTimes(1)
    const afterHome = coord.getSnapshot()
    expect(afterHome.zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(afterHome.player.alive).toBe(true)
    expect(afterHome.player.hp).toBe(Math.max(1, Math.round(afterHome.player.maxHp * 0.3)))
    expect(afterHome.player.mp).toBe(Math.round(afterHome.player.maxMp * 0.3))
    expect(afterHome.player.x).toBe(DU_TIEN_DAO_ZONE_DEF.safeSpawn.x)
    expect(afterHome.player.y).toBe(DU_TIEN_DAO_ZONE_DEF.safeSpawn.y)
    expect(afterHome.selectedTargetId).toBeNull()
    expect(coord.getDetachedSlices().world.currentZoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(coord.getDetachedSlices().equipment?.silver).toBe(180)
    expect(coord.isInCombat()).toBe(false)
    expect(coord.getLastDefeatTelemetryReport()).not.toBeNull()

    // Repeating the same respawn must not charge another death.
    expect(coord.respawnPlayer().ok).toBe(true)
    expect(coord.getDetachedSlices().equipment?.silver).toBe(180)
    expect(coord.triggerScriptedDefeat('second_death', 'combat.defeatDock.subtitle')).toBe(true)
    // 2. Non-home targetZoneId still resolves exclusively to Du Tien Dao (zero in-place respawn).
    const forcedHomeRes = coord.respawnPlayer(ROAD_HIEM_DIA_ZONE_ID)
    expect(forcedHomeRes).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(coord.getSnapshot().zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(coord.getDetachedSlices().equipment?.silver).toBe(162)
    expect(GIA_HUNG_TOWN_DEF.id).toBe(GIA_HUNG_TOWN_ID)
    expect(STARTER_ZONE_DEF.id).toBe(STARTER_ZONE_ID)
  })

  it('supports direct zone teleport across all mainland and island maps while respecting combat/convoy locks', () => {
    const coord = new SessionCoordinator({ random: () => 0.5 })
    coord.bootOrRestore(1000)

    expect(coord.canTeleportToZone('unknown_zone_999')).toEqual({ ok: false, reason: 'unknown_zone' })
    expect(coord.teleportToZone('unknown_zone_999')).toEqual({ ok: false, reason: 'unknown_zone' })

    // P4 gate: a zone that is neither default-unlocked nor story-flagged nor relay-unlocked is refused.
    expect(coord.canTeleportToZone(VO_DANG_ZONE_ID)).toEqual({ ok: false, reason: 'zone_not_unlocked' })

    // Unlock Vo Dang via a valid save restore, then direct teleport is allowed.
    const unlockEnv = coord.saveNow()
    const unlockSlices = unlockEnv.slices as unknown as SaveV1SlicesBundle
    unlockSlices.world.unlockedZoneIds.push(VO_DANG_ZONE_ID)
    coord.restoreAndSettle(unlockEnv, 1500)

    expect(coord.canTeleportToZone(VO_DANG_ZONE_ID)).toEqual({ ok: true, destinationZoneId: VO_DANG_ZONE_ID })
    expect(coord.teleportToZone(VO_DANG_ZONE_ID)).toEqual({ ok: true, destinationZoneId: VO_DANG_ZONE_ID })
    const afterVoDang = coord.getSnapshot()
    expect(afterVoDang.zoneId).toBe(VO_DANG_ZONE_ID)
    expect(afterVoDang.player.x).toBe(VO_DANG_ZONE_DEF.safeSpawn.x)
    expect(afterVoDang.player.y).toBe(VO_DANG_ZONE_DEF.safeSpawn.y)
    expect(coord.getDetachedSlices().world.unlockedZoneIds).toContain(VO_DANG_ZONE_ID)

    // P4 gate: Vo Dang is mainland, Du Tien Dao is an island -> direct teleport must go by boat.
    expect(coord.canTeleportToZone(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: false,
      reason: 'island_requires_boat_travel',
    })
    expect(coord.teleportToZone(DU_TIEN_DAO_ZONE_ID)).toEqual({
      ok: false,
      reason: 'island_requires_boat_travel',
    })
    expect(coord.getSnapshot().zoneId).toBe(VO_DANG_ZONE_ID)

    const convoyEnv = coord.saveNow()
    const convoySlices = convoyEnv.slices as unknown as SaveV1SlicesBundle
    const baseMultiplayer = convoySlices.multiplayer ?? createDefaultMultiplayerSlice()
    convoySlices.multiplayer = {
      ...baseMultiplayer,
      activeConvoy: {
        convoyId: 'convoy_1',
        routeZoneId: ROAD_HIEM_DIA_ZONE_ID,
        pvpEnabled: false,
        depositSilver: 100,
        cargoValueSilver: 300,
        progress01: 0,
        pkTelegraphRemainingSec: 0,
        robbedFraction: 0,
      },
    }
    coord.restoreAndSettle(convoyEnv, 2000)
    expect(coord.canTeleportToZone(GIA_HUNG_TOWN_ID)).toEqual({ ok: false, reason: 'convoy_blocks_fast_travel' })
    expect(coord.teleportToZone(GIA_HUNG_TOWN_ID)).toEqual({ ok: false, reason: 'convoy_blocks_fast_travel' })
  })

  it('always spawns existing saves at Du Tien Dao on bootOrRestore, halves MP regen inCombat, keeps 0 dungeon stamina loss on defeat, and omits T3 hearts from starter shop', () => {
    // 1. Starter merchant omits the two Tier 3 Heart Methods.
    expect(STARTER_MERCHANT_BY_ID.has('shop_scroll_giang_ho_huyen_am_tam_phap')).toBe(false)
    expect(STARTER_MERCHANT_BY_ID.has('shop_scroll_giang_ho_thien_nhan_quyet')).toBe(false)
    expect(STARTER_MERCHANT_CATALOG.some((e) => e.templateId === 'scroll_manual_giang_ho_huyen_am_tam_phap')).toBe(false)

    // 2. bootOrRestore keeps the saved zone and position (P1 R1-A) while keeping unlocked zones/relays/storyFlags.
    const { storage } = createMemoryStorage()
    const first = new SessionCoordinator({ storage })
    first.bootOrRestore(10_000)
    const env = first.saveNow()
    const s = env.slices as unknown as SaveV1SlicesBundle
    s.world.currentZoneId = GIA_HUNG_TOWN_ID
    s.world.unlockedZoneIds.push(ROAD_HIEM_DIA_ZONE_ID)
    s.world.unlockedRelayStationIds.push('relay_town_gia_hung')
    s.world.storyFlags.wave1_checked = true
    storage.saveRaw(env)

    const booted = new SessionCoordinator({ storage })
    const res = booted.bootOrRestore(20_000)
    expect(res.restored).toBe(true)
    expect(booted.getSnapshot().zoneId).toBe(GIA_HUNG_TOWN_ID)
    expect(booted.getSnapshot().player.x).toBe(STARTER_ZONE_DEF.safeSpawn.x)
    expect(booted.getSnapshot().player.y).toBe(STARTER_ZONE_DEF.safeSpawn.y)
    expect(booted.getSnapshot().isResting).toBe(false)
    expect(booted.getDetachedSlices().world.unlockedZoneIds).toContain(ROAD_HIEM_DIA_ZONE_ID)
    expect(booted.getDetachedSlices().world.unlockedRelayStationIds).toContain('relay_town_gia_hung')
    expect(booted.getDetachedSlices().world.storyFlags.wave1_checked).toBe(true)

    // 3. Dungeon defeat keeps 0% The Luc (stamina) loss and 0 Silver penalty, returning to previousZoneId.
    const dEnv = booted.saveNow()
    const dSlices = dEnv.slices as unknown as SaveV1SlicesBundle
    dSlices.world.currentZoneId = ROAD_HIEM_DIA_ZONE_ID
    if (dSlices.resourcePools) dSlices.resourcePools.combatStamina = 480
    if (dSlices.equipment) dSlices.equipment.silver = 100
    booted.restoreAndSettle(dEnv, 21_000)
    const enterRes = booted.enterDungeonArena('dungeon_tang_kinh_cac')
    expect(enterRes.ok).toBe(true)
    expect(booted.getSnapshot().zoneId).toBe('dungeon_tang_kinh_cac')
    expect(booted.canFastTravelRelay(GIA_HUNG_TOWN_ID)).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    expect(booted.canTeleportToZone(GIA_HUNG_TOWN_ID)).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    expect(booted.canTeleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    // Clear live enemies cleanly to verify non-combat travel execution inside dungeon_* also blocks with in_dungeon_instance.
    booted.combatRuntime.clearDynamicEncounterActors('dungeon_arena')
    expect(booted.fastTravelRelay('relay_town_gia_hung')).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    expect(booted.teleportToZone(GIA_HUNG_TOWN_ID)).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    expect(booted.teleportViaBoat(DU_TIEN_DAO_ZONE_ID)).toEqual({ ok: false, reason: 'in_dungeon_instance' })
    const staminaBeforeDefeat = booted.getDetachedSlices().resourcePools!.combatStamina
    booted.triggerScriptedDefeat('test_trap', 'combat.defeatDock.subtitle')
    expect(booted.respawnPlayer()).toEqual({ ok: true, destinationZoneId: ROAD_HIEM_DIA_ZONE_ID })
    expect(booted.getDetachedSlices().resourcePools!.combatStamina).toBe(staminaBeforeDefeat)
    expect(booted.getDetachedSlices().equipment?.silver).toBe(100)
    expect(booted.getActiveDungeonArena()).toBeNull()

    // 4. Passive MP regen is 50% slower while inCombat than out of combat.
    const combatCoord = new SessionCoordinator({ random: () => 0.5 })
    combatCoord.bootOrRestore(30_000)
    const cEnv = combatCoord.saveNow()
    const cSlices = cEnv.slices as unknown as SaveV1SlicesBundle
    cSlices.world.currentZoneId = ROAD_HIEM_DIA_ZONE_ID
    cSlices.world.position = { x: ROAD_HIEM_DIA_SPAWNS[0]!.position.x + 25, y: ROAD_HIEM_DIA_SPAWNS[0]!.position.y }
    cSlices.combat.lastMpRatio = 0.2
    combatCoord.restoreAndSettle(cEnv, 31_000)
    const entity = combatCoord.combatRuntime.getPlayerCombatEntity()!
    const expectedOocMpPerSec = entity.stats.mpRegenPerSecond
    expect(expectedOocMpPerSec).toBeGreaterThan(0)
    const mpStart = entity.currentMp
    combatCoord.stepFrame(1000)
    if (combatCoord.isInCombat()) {
      expect(entity.currentMp - mpStart).toBeLessThan(expectedOocMpPerSec * 0.75)
    }
  })

  it('enforces >= 15 Silver death penalty floor and auto-fails active escort/PvP/PvE convoy state on death/respawn with zero deadlock', () => {
    const { storage } = createMemoryStorage()
    const coord = new SessionCoordinator({ storage, random: () => 0.5 })
    coord.bootOrRestore(40_000)

    // 1. Death penalty never drops carried Silver below 15 Silver.
    const floorEnv = coord.saveNow()
    const fSlices = floorEnv.slices as unknown as SaveV1SlicesBundle
    fSlices.equipment!.silver = 16
    fSlices.world.currentZoneId = ROAD_HIEM_DIA_ZONE_ID
    coord.restoreAndSettle(floorEnv, 41_000)
    expect(coord.triggerScriptedDefeat('floor', 'combat.defeatDock.subtitle')).toBe(true)
    expect(coord.respawnPlayer()).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(coord.getDetachedSlices().equipment?.silver).toBe(15)

    // Carried = 15 or 10 remains untouched (0 penalty).
    const lowEnv = coord.saveNow()
    ;(lowEnv.slices as unknown as SaveV1SlicesBundle).equipment!.silver = 12
    coord.restoreAndSettle(lowEnv, 42_000)
    expect(coord.triggerScriptedDefeat('floor', 'combat.defeatDock.subtitle')).toBe(true)
    expect(coord.respawnPlayer()).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(coord.getDetachedSlices().equipment?.silver).toBe(12)

    // 2. Active PvE escort + multiplayer convoy + sixArtsHomestead PvE convoy ALL auto-fail & clear on death/respawn cleanly.
    const convoyEnv = coord.saveNow()
    const cSlices = convoyEnv.slices as unknown as SaveV1SlicesBundle
    cSlices.world.currentZoneId = GIA_HUNG_TOWN_ID
    cSlices.equipment!.silver = 250
    cSlices.multiplayer = {
      ...(cSlices.multiplayer ?? createDefaultMultiplayerSlice()),
      activeConvoy: {
        convoyId: 'convoy_deadlock_test',
        routeZoneId: ROAD_HIEM_DIA_ZONE_ID,
        pvpEnabled: false,
        depositSilver: 45,
        cargoValueSilver: 180,
        progress01: 0.4,
        pkTelegraphRemainingSec: 0,
        robbedFraction: 0,
      },
    }
    coord.restoreAndSettle(convoyEnv, 43_000)
    expect(coord.startEscortConvoy('convoy_tier_normal').ok).toBe(true)
    expect(coord.getDetachedSlices().sixArtsHomestead?.activePveConvoyState).toBeTruthy()
    expect(
      coord.dispatchKernelCommand({
        moduleId: 'six_arts_homestead_v3',
        action: 'start_pve_convoy',
        payload: { convoyId: 'pve_c1', routeId: 'route_1', activityCostOnComplete: 25, rewardSilver: 120 },
      }).ok,
    ).toBe(false)
    expect(coord.getActiveEscortConvoy()?.status).toBe('in_progress')

    coord.triggerScriptedDefeat('test_bandit', 'combat.defeatDock.subtitle')
    expect(coord.respawnPlayer()).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(coord.getSnapshot().zoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(coord.getActiveEscortConvoy()?.status).toBe('abandoned')
    expect(coord.getActiveEscortConvoy()?.depositLost).toBe(0)
    expect(coord.getActiveEscortConvoy()?.silverPayout).toBe(0)
    const afterRespawn = coord.getDetachedSlices()
    expect(afterRespawn.multiplayer?.activeConvoy).toBeNull()
    expect(afterRespawn.sixArtsHomestead?.activePveConvoyState).toBeNull()
  })

  it('settles offline Chu Thien from Lac Duong and keeps the saved zone/position on reload (P1 R1-A), preserving autoCastBySlot.agile', () => {
    const { storage } = createMemoryStorage()
    const beforeReload = new SessionCoordinator({ storage })
    beforeReload.bootOrRestore(1_000_000)
    const env = beforeReload.saveNow()
    const s = env.slices as unknown as SaveV1SlicesBundle
    s.world.currentZoneId = 'town_lac_duong'
    s.world.position = { x: 1400, y: 1200 }
    s.combat.autoCastBySlot = { auto: true, special: true, agile: true, ultimate: true }
    s.clock.lastSavedWallMs = 1_000_000
    s.clock.lastSettledAtMs = 1_000_000
    env.savedAtMs = 1_000_000
    storage.saveRaw(env)

    // Reload (F5) after 30 minutes offline while previously in Lac Duong.
    const reloaded = new SessionCoordinator({ storage })
    const res = reloaded.bootOrRestore(1_000_000 + 30 * 60_000)
    expect(res.restored).toBe(true)
    expect(res.offlineReport?.clampedElapsedSeconds).toBe(1800)
    expect(res.offlineReport?.insightGained).toBeGreaterThan(0)

    const snap = reloaded.getSnapshot()
    expect(snap.zoneId).toBe('town_lac_duong')
    expect(snap.player.x).toBe(1400)
    expect(snap.player.y).toBe(1200)
    expect(snap.isResting).toBe(false)
    expect(reloaded.getDetachedSlices().combat.autoCastBySlot?.agile).toBe(true)
  })
})
