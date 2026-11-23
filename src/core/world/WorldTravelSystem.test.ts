import { describe, expect, it } from 'vitest'
import { createDefaultWorldSlice } from '../../services/save/slices/worldSlice'
import { ROAD_SO_CAP_SPAWNS } from '../../data/enemies/wave1Mobs'
import { ROAD_HIEM_DIA_SPAWNS } from '../../data/enemies/wave4WorldSpawns'
import {
  CAI_BANG_ZONE_DEF,
  CAI_BANG_ZONE_GROUND_MANIFEST,
  CAI_BANG_ZONE_ID,
} from '../../data/maps/caiBangZoneManifest'
import {
  DAO_HOA_ZONE_DEF,
  DAO_HOA_ZONE_GROUND_MANIFEST,
  DAO_HOA_ZONE_ID,
} from '../../data/maps/daoHoaZoneManifest'
import {
  GIA_HUNG_TOWN_DEF,
  GIA_HUNG_TOWN_ID,
  GIA_HUNG_ZONE_GROUND_MANIFEST,
} from '../../data/maps/giaHungZoneManifest'
import {
  HAC_THUY_GROUND_MANIFEST,
  HAC_THUY_TOWN_DEF,
  HAC_THUY_TOWN_ID,
} from '../../data/maps/hacThuyZoneManifest'
import {
  LAC_DUONG_GROUND_MANIFEST,
  LAC_DUONG_TOWN_DEF,
  LAC_DUONG_TOWN_ID,
} from '../../data/maps/lacDuongZoneManifest'
import {
  NGU_DOC_ZONE_DEF,
  NGU_DOC_ZONE_GROUND_MANIFEST,
  NGU_DOC_ZONE_ID,
} from '../../data/maps/nguDocZoneManifest'
import {
  ROAD_HIEM_DIA_GROUND_MANIFEST,
  ROAD_HIEM_DIA_ZONE_DEF,
  ROAD_HIEM_DIA_ZONE_ID,
} from '../../data/maps/roadHiemDiaZoneManifest'
import {
  ROAD_SO_CAP_GROUND_MANIFEST,
  ROAD_SO_CAP_ZONE_DEF,
  ROAD_SO_CAP_ZONE_ID,
} from '../../data/maps/roadSoCapZoneManifest'
import {
  STARTER_TO_GIA_HUNG_PORTAL,
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
  STARTER_ZONE_ID,
} from '../../data/maps/starterZoneManifest'
import {
  THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_GROUND_MANIFEST,
  THIEU_LAM_ZONE_ID,
} from '../../data/maps/thieuLamZoneManifest'
import {
  VO_DANG_ZONE_DEF,
  VO_DANG_ZONE_GROUND_MANIFEST,
  VO_DANG_ZONE_ID,
} from '../../data/maps/voDangZoneManifest'
import {
  DEFAULT_PRODUCTION_ZONE_ENTRIES,
  getWorldZoneOrM3Catalog,
  listAllTravelZones,
} from '../../data/world/giaHungTownCatalog'
import { WorldMovementSystem } from './WorldMovementSystem'
import { getWorldZone, registerProductionZone } from './WorldZoneRegistry'
import {
  fastTravelToRelay,
  traversePortal,
  unlockNearbyRelayStations,
} from './WorldTravelSystem'

describe('WorldTravelSystem & 11-Zone WS 3D World Catalog', () => {
  it('traverses pathway portals across Thanh Phong -> Gia Hung -> Novice Road -> Shaolin Temple and back', () => {
    const world = createDefaultWorldSlice()
    world.position = { x: STARTER_TO_GIA_HUNG_PORTAL.x, y: STARTER_TO_GIA_HUNG_PORTAL.y }

    const res = traversePortal(world, STARTER_TO_GIA_HUNG_PORTAL, {
      inBreakthroughArena: false,
      satKhi: 0,
    })
    expect(res.ok).toBe(true)
    expect(res.destinationZoneId).toBe(GIA_HUNG_TOWN_ID)
    expect(world.currentZoneId).toBe(GIA_HUNG_TOWN_ID)
    expect(world.position).toEqual(STARTER_TO_GIA_HUNG_PORTAL.targetSpawn)
    expect(world.unlockedZoneIds).toContain(GIA_HUNG_TOWN_ID)

    // Traverse back using return portal inside Gia Hung Town.
    const returnPortal = GIA_HUNG_TOWN_DEF.portals.find((p) => p.targetZoneId === STARTER_ZONE_ID)!
    world.position = { x: returnPortal.x, y: returnPortal.y }
    const back = traversePortal(world, returnPortal, { inBreakthroughArena: false, satKhi: 0 })
    expect(back.ok).toBe(true)
    expect(back.destinationZoneId).toBe(STARTER_ZONE_ID)

    // Traverse Town -> Novice Road -> Shaolin Temple and back cleanly.
    const toRoadPortal = GIA_HUNG_TOWN_DEF.portals.find((p) => p.targetZoneId === ROAD_SO_CAP_ZONE_ID)!
    world.currentZoneId = GIA_HUNG_TOWN_ID
    world.position = { x: toRoadPortal.x, y: toRoadPortal.y }
    const enterRoad = traversePortal(world, toRoadPortal, { inBreakthroughArena: false, satKhi: 0 })
    expect(enterRoad).toEqual({ ok: true, destinationZoneId: ROAD_SO_CAP_ZONE_ID })
    expect(world.position).toEqual(toRoadPortal.targetSpawn)

    const toThieuLamPortal = ROAD_SO_CAP_ZONE_DEF.portals.find((p) => p.targetZoneId === THIEU_LAM_ZONE_ID)!
    world.position = { x: toThieuLamPortal.x, y: toThieuLamPortal.y }
    const enterTemple = traversePortal(world, toThieuLamPortal, { inBreakthroughArena: false, satKhi: 0 })
    expect(enterTemple).toEqual({ ok: true, destinationZoneId: THIEU_LAM_ZONE_ID })
    expect(world.position).toEqual(toThieuLamPortal.targetSpawn)

    const templeExitPortal = THIEU_LAM_ZONE_DEF.portals[0]!
    world.position = { x: templeExitPortal.x, y: templeExitPortal.y }
    const backToRoad = traversePortal(world, templeExitPortal, { inBreakthroughArena: false, satKhi: 0 })
    expect(backToRoad).toEqual({ ok: true, destinationZoneId: ROAD_SO_CAP_ZONE_ID })
    expect(world.position).toEqual(templeExitPortal.targetSpawn)
  })

  it('blocks portal and relay fast travel during Breakthrough Arena or out of range or locked storyFlag', () => {
    const world = createDefaultWorldSlice()
    world.position = { x: 100, y: 100 }
    expect(
      traversePortal(world, STARTER_TO_GIA_HUNG_PORTAL, { inBreakthroughArena: false, satKhi: 0 }),
    ).toEqual({ ok: false, reason: 'out_of_portal_range' })

    world.position = { x: STARTER_TO_GIA_HUNG_PORTAL.x, y: STARTER_TO_GIA_HUNG_PORTAL.y }
    expect(
      traversePortal(world, STARTER_TO_GIA_HUNG_PORTAL, { inBreakthroughArena: true, satKhi: 0 }),
    ).toEqual({ ok: false, reason: 'in_breakthrough_arena' })

    const gatedPortal = { ...STARTER_TO_GIA_HUNG_PORTAL, requiredStoryFlag: 'ch1_passed' }
    expect(traversePortal(world, gatedPortal, { inBreakthroughArena: false, satKhi: 0 })).toEqual({
      ok: false,
      reason: 'story_flag_locked',
    })
  })

  it('unlocks relay stations on approach and enforces red-name lock vs pkComplianceHook exemption', () => {
    const world = createDefaultWorldSlice()
    world.currentZoneId = GIA_HUNG_TOWN_ID
    const giaHungRelay = GIA_HUNG_TOWN_DEF.relayStations[0]!
    world.position = { x: giaHungRelay.position.x + 20, y: giaHungRelay.position.y }

    const unlocked = unlockNearbyRelayStations(world, GIA_HUNG_TOWN_DEF)
    expect(unlocked).toEqual(['relay_town_gia_hung'])
    expect(world.unlockedRelayStationIds).toContain('relay_town_gia_hung')

    world.currentZoneId = STARTER_ZONE_ID
    world.position = { x: 400, y: 400 }
    const blockedRed = fastTravelToRelay(world, 'relay_town_gia_hung', listAllTravelZones(), {
      inBreakthroughArena: false,
      satKhi: 2,
    })
    expect(blockedRed).toEqual({ ok: false, reason: 'red_name_relay_locked' })

    const exemptTravel = fastTravelToRelay(world, 'relay_town_gia_hung', listAllTravelZones(), {
      inBreakthroughArena: false,
      satKhi: 2,
      pkComplianceHook: { isRelayExemptFromRedName: () => true },
    })
    expect(exemptTravel).toEqual({ ok: true, destinationZoneId: GIA_HUNG_TOWN_ID })
    expect(world.position).toEqual(giaHungRelay.position)
    expect(getWorldZoneOrM3Catalog(STARTER_ZONE_ID)?.portals).toHaveLength(1)
  })

  it('keeps all 11 WS 3D multi-tier zones dimensions, spawns, portals, relays, and NPCs walkable against compiled colliders', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }
    void STARTER_ZONE_GROUND_MANIFEST
    void GIA_HUNG_ZONE_GROUND_MANIFEST
    void ROAD_SO_CAP_GROUND_MANIFEST
    void THIEU_LAM_ZONE_GROUND_MANIFEST
    void VO_DANG_ZONE_GROUND_MANIFEST
    void CAI_BANG_ZONE_GROUND_MANIFEST
    void LAC_DUONG_GROUND_MANIFEST
    void ROAD_HIEM_DIA_GROUND_MANIFEST
    void DAO_HOA_ZONE_GROUND_MANIFEST
    void HAC_THUY_GROUND_MANIFEST
    void NGU_DOC_ZONE_GROUND_MANIFEST

    expect(STARTER_ZONE_DEF.width).toBe(3864)
    expect(STARTER_ZONE_DEF.height).toBe(1825)
    expect(GIA_HUNG_TOWN_DEF.width).toBe(4416)
    expect(GIA_HUNG_TOWN_DEF.height).toBe(2168)
    expect(ROAD_SO_CAP_ZONE_DEF.width).toBe(4784)
    expect(ROAD_SO_CAP_ZONE_DEF.height).toBe(1939)
    expect(THIEU_LAM_ZONE_DEF.width).toBe(4600)
    expect(THIEU_LAM_ZONE_DEF.height).toBe(2168)
    expect(VO_DANG_ZONE_DEF.width).toBe(4784)
    expect(VO_DANG_ZONE_DEF.height).toBe(2225)
    expect(CAI_BANG_ZONE_DEF.width).toBe(4324)
    expect(CAI_BANG_ZONE_DEF.height).toBe(2053)
    expect(LAC_DUONG_TOWN_DEF.width).toBe(4784)
    expect(LAC_DUONG_TOWN_DEF.height).toBe(2282)
    expect(ROAD_HIEM_DIA_ZONE_DEF.width).toBe(4968)
    expect(ROAD_HIEM_DIA_ZONE_DEF.height).toBe(1996)
    expect(DAO_HOA_ZONE_DEF.width).toBe(4416)
    expect(DAO_HOA_ZONE_DEF.height).toBe(2168)
    expect(HAC_THUY_TOWN_DEF.width).toBe(4416)
    expect(HAC_THUY_TOWN_DEF.height).toBe(2168)
    expect(NGU_DOC_ZONE_DEF.width).toBe(4508)
    expect(NGU_DOC_ZONE_DEF.height).toBe(2168)

    expect(GIA_HUNG_TOWN_DEF.npcPlacements).toHaveLength(9)
    expect(THIEU_LAM_ZONE_DEF.npcPlacements).toHaveLength(5)
    expect(VO_DANG_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(CAI_BANG_ZONE_DEF.npcPlacements).toHaveLength(5)
    expect(DAO_HOA_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(HAC_THUY_TOWN_DEF.npcPlacements).toHaveLength(9)
    expect(NGU_DOC_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(STARTER_ZONE_DEF.portals.map((p) => p.id)).toEqual(['portal_thanh_phong_to_gia_hung'])

    expect(listAllTravelZones().map((z) => z.id)).toEqual([
      STARTER_ZONE_ID,
      GIA_HUNG_TOWN_ID,
      ROAD_SO_CAP_ZONE_ID,
      THIEU_LAM_ZONE_ID,
      VO_DANG_ZONE_ID,
      CAI_BANG_ZONE_ID,
      LAC_DUONG_TOWN_ID,
      ROAD_HIEM_DIA_ZONE_ID,
      DAO_HOA_ZONE_ID,
      HAC_THUY_TOWN_ID,
      NGU_DOC_ZONE_ID,
    ])

    const movement = new WorldMovementSystem()
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const z = entry.zoneDef
      expect(movement.isPointBlocked(z.id, z.safeSpawn.x, z.safeSpawn.y, 14), `${z.id} safeSpawn`).toBe(false)
      for (const p of z.portals) {
        expect(movement.isPointBlocked(z.id, p.x, p.y, 14), `${p.id} blocked`).toBe(false)
      }
      for (const r of z.relayStations) {
        expect(movement.isPointBlocked(z.id, r.position.x, r.position.y, 14), `${r.id} blocked`).toBe(false)
      }
      for (const npc of z.npcPlacements ?? []) {
        expect(movement.isPointBlocked(z.id, npc.position.x, npc.position.y, 14), `${npc.npcId} blocked`).toBe(false)
      }
    }

    for (const sp of ROAD_SO_CAP_SPAWNS) {
      expect(movement.isPointBlocked(ROAD_SO_CAP_ZONE_ID, sp.position.x, sp.position.y, 14), `${sp.spawnId} blocked`).toBe(false)
    }
    for (const sp of ROAD_HIEM_DIA_SPAWNS) {
      expect(movement.isPointBlocked(ROAD_HIEM_DIA_ZONE_ID, sp.position.x, sp.position.y, 14), `${sp.spawnId} blocked`).toBe(false)
    }
  })
})
