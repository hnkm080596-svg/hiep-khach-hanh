// Unit tests for 3D Bi Canh DungeonArenaRuntime state machine, 2-phase boss,
// zero-Stamina retreat/defeat, and unaligned Tan Tu scroll drops.

import { describe, expect, it } from 'vitest'
import { WUXIA_DUNGEONS_CATALOG } from '@/data/dungeons/wuxiaDungeonsCatalog'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES, listAllTravelZones } from '@/data/world/giaHungTownCatalog'
import { CANONICAL_MINIMAP_ZONE_IDS } from '@/ui/wuxiaChrome'
import { buildFallbackPlayerAssembledStats, buildResolvedCombatStatsFromAssembled } from '../combat/assembledCombatAdapter'
import { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import { asCombatEntityId } from '../foundation/ids'
import type { RealmId } from '../foundation/realm'
import {
  DUNGEON_INSTANCE_ZONE_IDS,
  DUNGEON_INSTANCE_ZONES,
  getDungeonInstanceZoneDef,
  getDungeonInstanceZoneId,
  isDungeonInstanceZoneId,
} from '../world/dungeonInstanceZones'
import { isZonePointBlocked } from '../world/WorldMovementSystem'
import {
  getResolvedWorldZone,
  getZoneGroundManifest,
  has25dGroundForZone,
} from '../world/WorldZoneRegistry'
import {
  DUNGEON_ARENA_BLUEPRINTS,
  DungeonArenaRuntime,
  listAllDungeonArenaBlueprints,
  rollUnalignedTanTuScrollsForClaim,
  UNALIGNED_TAN_TU_SCROLL_POOL,
} from './DungeonArenaRuntime'
import { createDefaultDungeonRewardSlice } from './DungeonSystem'

function makePlayer(realmId: RealmId = 'grandmaster', maxHpOverride?: number): CombatEntity {
  const assembled = buildFallbackPlayerAssembledStats({ realmId, baseStats: DEFAULT_FIVE_BASE_STATS })
  const stats = buildResolvedCombatStatsFromAssembled({ assembled, zoneTierIndex: 2 })
  const maxHp = maxHpOverride ?? stats.maxHp
  return {
    id: asCombatEntityId('player_hero'),
    name: 'Hero',
    type: 'player',
    baseStats: stats,
    stats,
    currentHp: maxHp,
    maxHp,
    currentMp: stats.maxMp,
    maxMp: stats.maxMp,
    currentWard: 0,
    currentEarthArmor: 0,
    maxEarthArmor: 0,
    secondsSinceLastHitLanded: 99,
    realmIndex: 2,
    zoneTierIndex: 2,
    alive: true,
  }
}

describe('DungeonArenaRuntime (3D Bi Canh 3-stage state machine)', () => {
  it('provides declarative blueprints for all 7 canonical WUXIA_DUNGEONS_CATALOG dungeons', () => {
    const blueprints = listAllDungeonArenaBlueprints()
    expect(blueprints.length).toBe(WUXIA_DUNGEONS_CATALOG.length)
    for (const dungeon of WUXIA_DUNGEONS_CATALOG) {
      expect(DUNGEON_ARENA_BLUEPRINTS[dungeon.dungeonId]).toBeDefined()
    }
  })

  it('opens all 7 Bi Canh without realm locks, even when postnatal enters grandmaster dungeon', () => {
    const runtime = new DungeonArenaRuntime()
    const res = runtime.enterArena({
      dungeonId: 'dungeon_tu_bao_son_trang',
      playerEntity: makePlayer('postnatal'),
      playerRealmId: 'postnatal',
      previousZoneId: 'town_gia_hung',
    })
    expect(res.ok).toBe(true)
    expect(runtime.getSnapshot().stage).toBe('wave_1_elites')
  })

  it('progresses wave_1_elites -> wave_2_elites -> wave_3_boss (2-phase) -> victory and unlocks 1x..3x chest + Tan Tu scroll', () => {
    const vitals = new EntityVitalsSystem()
    const runtime = new DungeonArenaRuntime(vitals)
    const slice = createDefaultDungeonRewardSlice(10_000)
    const player = makePlayer('grandmaster', 5_000)

    const entered = runtime.enterArena({
      dungeonId: 'dungeon_co_lo_ren',
      playerEntity: player,
      playerRealmId: 'innate',
      previousZoneId: 'town_gia_hung',
      nowMs: 10_000,
      dungeonSlice: slice,
      ownedScrollIds: [UNALIGNED_TAN_TU_SCROLL_POOL[0]!],
      rng: () => 0.1,
    })
    expect(entered.ok).toBe(true)
    expect(slice.activeDungeonId).toBe('dungeon_co_lo_ren')
    expect(runtime.getSnapshot().stage).toBe('wave_1_elites')
    expect(runtime.getSnapshot().chestClaimUnlocked).toBe(false)

    // Clear wave 1 elites -> advances to wave 2.
    for (const enemy of runtime.getActiveEntities()) {
      runtime.applyPlayerDamageToEnemy(enemy.id, enemy.maxHp + 500, 'player', 11_000)
    }
    expect(runtime.getSnapshot().stage).toBe('wave_2_elites')
    expect(runtime.getSnapshot().stageIndex).toBe(2)

    // Clear wave 2 elites -> advances to wave 3 boss (Phase 1).
    for (const enemy of runtime.getActiveEntities()) {
      runtime.applyPlayerDamageToEnemy(enemy.id, enemy.maxHp + 500, 'player', 12_000)
    }
    const bossSnap = runtime.getSnapshot()
    expect(bossSnap.stage).toBe('wave_3_boss')
    expect(bossSnap.bossPhase).toBe(1)
    expect(bossSnap.enemies.length).toBe(1)

    const boss = runtime.getActiveEntities()[0]!
    // Drop boss to <= 50% HP -> triggers Phase 2 with amplified damage multiplier.
    const halfHit = runtime.applyPlayerDamageToEnemy(boss.id, Math.ceil(boss.maxHp * 0.55), 'player', 13_000)
    expect(halfHit.ok).toBe(true)
    expect(halfHit.bossPhaseTransitioned).toBe(true)
    expect(halfHit.bossPhase).toBe(2)
    expect(runtime.getSnapshot().bossDamageMultiplier).toBeGreaterThan(1)
    expect(runtime.getSnapshot().bossPhase2TelegraphKey).toBe('dungeonArena.phase2.molten_anvil')

    // Verify boss Phase 2 attack uses amplified multiplier.
    const hpBeforeBossHit = player.currentHp
    const bossHit = runtime.applyEnemyDamageToPlayer(boss.id, 100, 13_500)
    expect(bossHit.ok).toBe(true)
    expect(bossHit.damageApplied).toBe(130)
    expect(player.currentHp).toBe(hpBeforeBossHit - 130)

    // Defeat boss -> victory unlocks chest claim and creates PendingBattleRewardOffer; Tan Tu scroll rolls only on Stamina claim (R10-A).
    const killHit = runtime.applyPlayerDamageToEnemy(boss.id, boss.maxHp + 500, 'player', 14_000)
    expect(killHit.ok).toBe(true)
    expect(killHit.stage).toBe('victory')
    expect(killHit.chestClaimUnlocked).toBe(true)
    expect(killHit.rewardOffer?.sourceId).toBe('dungeon_co_lo_ren')
    expect(killHit.bonusTanTuScrollId).toBeNull()
    const claimedScroll = rollUnalignedTanTuScrollsForClaim({
      dungeonId: 'dungeon_co_lo_ren',
      tier: 3,
      ownedScrollIds: [UNALIGNED_TAN_TU_SCROLL_POOL[0]!],
      rng: () => 0.1,
    })
    expect(claimedScroll).toHaveLength(Math.min(3, UNALIGNED_TAN_TU_SCROLL_POOL.length - 1))
    expect(new Set(claimedScroll).size).toBe(claimedScroll.length)
    expect(claimedScroll).not.toContain(UNALIGNED_TAN_TU_SCROLL_POOL[0])
    for (const id of claimedScroll) expect(UNALIGNED_TAN_TU_SCROLL_POOL).toContain(id)
    expect(slice.pendingOffers.length).toBe(1)
    expect(slice.activeDungeonId).toBeNull()
  })

  it('eases Tang Kinh Cac Wave 1 burst and buffs Tu Tuong Co Ton Phase 2 pressure', () => {
    const tangBp = DUNGEON_ARENA_BLUEPRINTS.dungeon_tang_kinh_cac!
    expect(tangBp.wave1EliteCount).toBe(0)
    expect(tangBp.wave1NormalCount).toBe(2)
    expect(tangBp.wave2EliteCount).toBe(1)

    const coTonBp = DUNGEON_ARENA_BLUEPRINTS.dungeon_tu_tuong_dai_boss!
    expect(coTonBp.bossPhase2DamageMultiplier).toBeGreaterThanOrEqual(1.6)

    const runtime = new DungeonArenaRuntime()
    runtime.enterArena({
      dungeonId: 'dungeon_tang_kinh_cac',
      playerEntity: makePlayer('postnatal'),
      playerRealmId: 'postnatal',
      previousZoneId: 'town_gia_hung',
      rng: () => 0.0,
    })
    expect(runtime.getActiveEntities()).toHaveLength(2)
    expect(runtime.getActiveEntities().every((e) => !e.isElite)).toBe(true)
    for (let stage = 0; stage < 3; stage += 1) {
      for (const enemy of runtime.getActiveEntities()) {
        runtime.applyPlayerDamageToEnemy(enemy.id, enemy.maxHp + 999)
      }
    }
    const snap = runtime.getSnapshot()
    expect(snap.stage).toBe('victory')
    expect(snap.chestClaimUnlocked).toBe(true)
    expect(snap.bonusTanTuScrollId).toBeNull()
  })

  it('returns player to previousZoneId at 0 Stamina lost on defeat or manual retreat', () => {
    const slice = createDefaultDungeonRewardSlice(20_000)
    const runtimeA = new DungeonArenaRuntime()
    const fragilePlayer = makePlayer('postnatal', 80)
    runtimeA.enterArena({
      dungeonId: 'dungeon_tang_kinh_cac',
      playerEntity: fragilePlayer,
      playerRealmId: 'postnatal',
      previousZoneId: 'town_lac_duong',
      dungeonSlice: slice,
      nowMs: 20_000,
    })
    const firstEnemy = runtimeA.getActiveEntities()[0]!
    const lethal = runtimeA.applyEnemyDamageToPlayer(firstEnemy.id, 500, 21_000)
    expect(lethal.stage).toBe('defeat')
    expect(lethal.returnZoneId).toBe('town_lac_duong')
    expect(lethal.staminaLost).toBe(0)
    expect(runtimeA.getSnapshot().chestClaimUnlocked).toBe(false)
    expect(slice.pendingOffers.length).toBe(0)
    expect(slice.activeDungeonId).toBeNull()

    const runtimeB = new DungeonArenaRuntime()
    runtimeB.enterArena({
      dungeonId: 'dungeon_huyet_tri_luyen_cot',
      playerEntity: makePlayer('postnatal', 1_000),
      playerRealmId: 'postnatal',
      previousZoneId: 'zone_starter_courtyard',
      dungeonSlice: slice,
      nowMs: 22_000,
    })
    const retreat = runtimeB.retreatFromArena(23_000)
    expect(retreat).toEqual({ ok: true, returnZoneId: 'zone_starter_courtyard', staminaLost: 0 })
    expect(runtimeB.getSnapshot().stage).toBe('retreated')
    expect(runtimeB.getSnapshot().chestClaimUnlocked).toBe(false)
    expect(runtimeB.getActiveUnits()).toEqual([])
    expect(runtimeB.getSnapshot().enemies).toEqual([])
    expect(slice.activeDungeonId).toBeNull()
  })

  it('resolves 7 instanced dungeon zones without altering the 17 overworld zones and clears activeUnits on all terminal states', () => {
    expect(DEFAULT_PRODUCTION_ZONE_ENTRIES).toHaveLength(17)
    expect(listAllTravelZones()).toHaveLength(17)
    expect(CANONICAL_MINIMAP_ZONE_IDS.size).toBe(17)
    expect(DUNGEON_INSTANCE_ZONE_IDS).toHaveLength(7)

    const namespaces = new Set<string>()
    for (const dungeon of WUXIA_DUNGEONS_CATALOG) {
      const zoneId = getDungeonInstanceZoneId(dungeon.dungeonId)
      expect(zoneId).toBe(dungeon.dungeonId)
      expect(isDungeonInstanceZoneId(zoneId)).toBe(true)

      const spec = DUNGEON_INSTANCE_ZONES[dungeon.dungeonId]!
      expect(spec.suppressBoats).toBe(true)
      expect(namespaces.has(spec.textureNamespace)).toBe(false)
      namespaces.add(spec.textureNamespace)

      const zoneDef = getResolvedWorldZone(zoneId!)
      const manifest = getZoneGroundManifest(zoneId!)
      expect(zoneDef).toBeDefined()
      expect(manifest).toBeDefined()
      expect(zoneDef!.isSafeZone).toBe(false)
      expect(zoneDef!.portals).toHaveLength(0)
      expect(zoneDef!.relayStations).toHaveLength(0)
      expect(zoneDef!.npcPlacements ?? []).toHaveLength(0)
      expect(has25dGroundForZone(zoneDef!)).toBe(true)
      expect(isZonePointBlocked(zoneDef!, zoneDef!.safeSpawn.x, zoneDef!.safeSpawn.y, 14)).toBe(false)

      // Every wave spawns at unblocked coordinates strictly north (ahead) of player entrance safeSpawn.
      const rt = new DungeonArenaRuntime()
      const p = makePlayer('grandmaster', 50_000)
      expect(
        rt.enterArena({
          dungeonId: dungeon.dungeonId,
          playerEntity: p,
          previousZoneId: 'town_gia_hung',
          previousPosition: { x: 1800, y: 1200 },
        }).ok,
      ).toBe(true)
      expect(rt.getSnapshot().arenaZoneId).toBe(zoneId)
      for (let stage = 0; stage < 3; stage += 1) {
        const units = rt.getActiveUnits()
        expect(units.length).toBeGreaterThan(0)
        for (const u of units) {
          expect(u.position.y).toBeLessThan(zoneDef!.safeSpawn.y)
          expect(isZonePointBlocked(zoneDef!, u.position.x, u.position.y, 14)).toBe(false)
          rt.applyPlayerDamageToEnemy(u.id, u.entity.maxHp + 500)
        }
      }
      expect(rt.getSnapshot().stage).toBe('victory')
      expect(rt.getActiveUnits()).toEqual([])
      expect(rt.getSnapshot().enemies).toEqual([])
      // Exiting victory state transitions cleanly to retreated without wiping pending offers.
      expect(rt.retreatFromArena(5_000).ok).toBe(true)
      expect(rt.getSnapshot().stage).toBe('retreated')
      expect(rt.getActiveUnits()).toEqual([])
    }

    // markPlayerDefeated and lethal applyEnemyDamageToPlayer both purge activeUnits immediately.
    const defeatRt = new DungeonArenaRuntime()
    defeatRt.enterArena({
      dungeonId: 'dungeon_tang_kinh_cac',
      playerEntity: makePlayer('postnatal', 50),
      previousZoneId: 'town_gia_hung',
      previousPosition: { x: 1234, y: 567 },
    })
    const enemy = defeatRt.getActiveUnits()[0]!
    defeatRt.applyEnemyDamageToPlayer(enemy.id, 999, 2_000)
    expect(defeatRt.getSnapshot().stage).toBe('defeat')
    expect(defeatRt.getActiveUnits()).toEqual([])
    expect(defeatRt.getSnapshot().enemies).toEqual([])
    expect(defeatRt.retreatFromArena(2_500).ok).toBe(true)
    expect(defeatRt.getSnapshot().stage).toBe('retreated')
    expect(getDungeonInstanceZoneDef('town_gia_hung')).toBeUndefined()

    // recordZoneChanged leaves active arena untouched inside its own instance, and auto-retreats on overworld departure.
    const zSlice = createDefaultDungeonRewardSlice()
    const zoneChangeRt = new DungeonArenaRuntime()
    zoneChangeRt.enterArena({
      dungeonId: 'dungeon_tang_kinh_cac',
      playerEntity: makePlayer('postnatal', 1_000),
      previousZoneId: 'town_gia_hung',
      dungeonSlice: zSlice,
      nowMs: 30_000,
    })
    expect(zoneChangeRt.recordZoneChanged('dungeon_tang_kinh_cac', 30_100).ok).toBe(false)
    expect(zoneChangeRt.getSnapshot().stage).toBe('wave_1_elites')
    expect(zoneChangeRt.getActiveUnits().length).toBeGreaterThan(0)
    expect(zoneChangeRt.recordZoneChanged('town_gia_hung', 30_200)).toEqual({
      ok: true,
      returnZoneId: 'town_gia_hung',
      staminaLost: 0,
    })
    expect(zoneChangeRt.getSnapshot().stage).toBe('retreated')
    expect(zoneChangeRt.getActiveUnits()).toEqual([])
    expect(zSlice.activeDungeonId).toBeNull()
  })
})
