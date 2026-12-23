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
  DU_TIEN_DAO_ZONE_DEF,
  DU_TIEN_DAO_ZONE_GROUND_MANIFEST,
  DU_TIEN_DAO_ZONE_ID,
} from '../../data/maps/duTienDaoZoneManifest'
import { VO_LUONG_SON_ZONE_ID } from '../../data/maps/voLuongSonZoneManifest'
import { DONG_PHU_VO_LUONG_SON_ZONE_ID } from '../../data/maps/dongPhuVoLuongSonZoneManifest'
import { DAO_HIEP_KHACH_ZONE_DEF, DAO_HIEP_KHACH_ZONE_ID } from '../../data/maps/daoHiepKhachZoneManifest'
import {
  FOOT_THIEU_LAM_ZONE_DEF,
  FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST,
  FOOT_THIEU_LAM_ZONE_ID,
} from '../../data/maps/footThieuLamZoneManifest'
import {
  FOOT_VO_DANG_ZONE_DEF,
  FOOT_VO_DANG_ZONE_GROUND_MANIFEST,
  FOOT_VO_DANG_ZONE_ID,
} from '../../data/maps/footVoDangZoneManifest'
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
  BOAT_HARBOR_ZONE_IDS,
  fastTravelToRelay,
  hasBoatHarbor,
  ISLAND_BOAT_ONLY_ZONE_IDS,
  isIslandBoatOnlyZone,
  resolveBoatTravelFeeSilver,
  resolveRelayTravelFeeSilver,
  resolveZoneBoatDockPoint,
  teleportViaBoat,
  traversePortal,
  unlockNearbyRelayStations,
  validateFastTravelToRelay,
  validateTeleportViaBoat,
} from './WorldTravelSystem'
import { listSyntheticBoatPortals } from './WorldZoneGraph'
import { isProtoActorBoat } from '../../game/ws3d/ws3dProtoMeshBank'
import { resolveNearestWorldInteractable, resolveWorldInteractLabel } from '../../components/world/worldInteractResolver'

describe('WorldTravelSystem & 14-Zone WS 3D World Catalog', () => {
  it('traverses pathway portals across Thanh Phong -> Gia Hung -> Novice Road -> Shaolin Temple and back', () => {
    const world = createDefaultWorldSlice()
    world.position = { x: STARTER_TO_GIA_HUNG_PORTAL.x, y: STARTER_TO_GIA_HUNG_PORTAL.y }

    const res = traversePortal(world, STARTER_TO_GIA_HUNG_PORTAL, {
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
    const back = traversePortal(world, returnPortal, { satKhi: 0 })
    expect(back.ok).toBe(true)
    expect(back.destinationZoneId).toBe(STARTER_ZONE_ID)

    // Traverse Town -> Novice Road -> Shaolin Temple and back cleanly.
    const toRoadPortal = GIA_HUNG_TOWN_DEF.portals.find((p) => p.targetZoneId === ROAD_SO_CAP_ZONE_ID)!
    world.currentZoneId = GIA_HUNG_TOWN_ID
    world.position = { x: toRoadPortal.x, y: toRoadPortal.y }
    const enterRoad = traversePortal(world, toRoadPortal, { satKhi: 0 })
    expect(enterRoad).toEqual({ ok: true, destinationZoneId: ROAD_SO_CAP_ZONE_ID })
    expect(world.position).toEqual(toRoadPortal.targetSpawn)

    const toFootThieuLamPortal = ROAD_SO_CAP_ZONE_DEF.portals.find((p) => p.targetZoneId === FOOT_THIEU_LAM_ZONE_ID)!
    world.position = { x: toFootThieuLamPortal.x, y: toFootThieuLamPortal.y }
    const enterFoot = traversePortal(world, toFootThieuLamPortal, { satKhi: 0 })
    expect(enterFoot).toEqual({ ok: true, destinationZoneId: FOOT_THIEU_LAM_ZONE_ID })
    expect(world.position).toEqual(toFootThieuLamPortal.targetSpawn)

    const toTemplePortal = FOOT_THIEU_LAM_ZONE_DEF.portals.find((p) => p.targetZoneId === THIEU_LAM_ZONE_ID)!
    world.position = { x: toTemplePortal.x, y: toTemplePortal.y }
    const enterTemple = traversePortal(world, toTemplePortal, { satKhi: 0 })
    expect(enterTemple).toEqual({ ok: true, destinationZoneId: THIEU_LAM_ZONE_ID })
    expect(world.position).toEqual(toTemplePortal.targetSpawn)

    const templeExitPortal = THIEU_LAM_ZONE_DEF.portals[0]!
    world.position = { x: templeExitPortal.x, y: templeExitPortal.y }
    const backToFoot = traversePortal(world, templeExitPortal, { satKhi: 0 })
    expect(backToFoot).toEqual({ ok: true, destinationZoneId: FOOT_THIEU_LAM_ZONE_ID })
    expect(world.position).toEqual(templeExitPortal.targetSpawn)

    const footToRoadPortal = FOOT_THIEU_LAM_ZONE_DEF.portals.find((p) => p.targetZoneId === ROAD_SO_CAP_ZONE_ID)!
    world.position = { x: footToRoadPortal.x, y: footToRoadPortal.y }
    const backToRoad = traversePortal(world, footToRoadPortal, { satKhi: 0 })
    expect(backToRoad).toEqual({ ok: true, destinationZoneId: ROAD_SO_CAP_ZONE_ID })
    expect(world.position).toEqual(footToRoadPortal.targetSpawn)
  })

  it('blocks portal and relay fast travel when out of range or locked by storyFlag', () => {
    const world = createDefaultWorldSlice()
    world.position = { x: 100, y: 100 }
    expect(
      traversePortal(world, STARTER_TO_GIA_HUNG_PORTAL, { satKhi: 0 }),
    ).toEqual({ ok: false, reason: 'out_of_portal_range' })

    world.position = { x: STARTER_TO_GIA_HUNG_PORTAL.x, y: STARTER_TO_GIA_HUNG_PORTAL.y }
    const gatedPortal = { ...STARTER_TO_GIA_HUNG_PORTAL, requiredStoryFlag: 'ch1_passed' }
    expect(traversePortal(world, gatedPortal, { satKhi: 0 })).toEqual({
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
      satKhi: 2,
    })
    expect(blockedRed).toEqual({ ok: false, reason: 'red_name_relay_locked' })

    const exemptTravel = fastTravelToRelay(world, 'relay_town_gia_hung', listAllTravelZones(), {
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
    void FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST
    void THIEU_LAM_ZONE_GROUND_MANIFEST
    void FOOT_VO_DANG_ZONE_GROUND_MANIFEST
    void VO_DANG_ZONE_GROUND_MANIFEST
    void CAI_BANG_ZONE_GROUND_MANIFEST
    void LAC_DUONG_GROUND_MANIFEST
    void ROAD_HIEM_DIA_GROUND_MANIFEST
    void DAO_HOA_ZONE_GROUND_MANIFEST
    void HAC_THUY_GROUND_MANIFEST
    void NGU_DOC_ZONE_GROUND_MANIFEST

    expect(STARTER_ZONE_DEF.width).toBe(4324)
    expect(STARTER_ZONE_DEF.height).toBe(1939)
    expect(GIA_HUNG_TOWN_DEF.width).toBe(4416)
    expect(GIA_HUNG_TOWN_DEF.height).toBe(1760)
    expect(ROAD_SO_CAP_ZONE_DEF.width).toBe(4784)
    expect(ROAD_SO_CAP_ZONE_DEF.height).toBe(1939)
    expect(FOOT_THIEU_LAM_ZONE_DEF.width).toBe(3128)
    expect(FOOT_THIEU_LAM_ZONE_DEF.height).toBe(1654)
    expect(THIEU_LAM_ZONE_DEF.width).toBe(5336)
    expect(THIEU_LAM_ZONE_DEF.height).toBe(2738)
    expect(FOOT_VO_DANG_ZONE_DEF.width).toBe(3128)
    expect(FOOT_VO_DANG_ZONE_DEF.height).toBe(1654)
    expect(VO_DANG_ZONE_DEF.width).toBe(5428)
    expect(VO_DANG_ZONE_DEF.height).toBe(2795)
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

    expect(GIA_HUNG_TOWN_DEF.npcPlacements).toHaveLength(4)
    expect(THIEU_LAM_ZONE_DEF.npcPlacements).toHaveLength(5)
    expect(VO_DANG_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(CAI_BANG_ZONE_DEF.npcPlacements).toHaveLength(5)
    expect(DAO_HOA_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(HAC_THUY_TOWN_DEF.npcPlacements).toHaveLength(10)
    expect(NGU_DOC_ZONE_DEF.npcPlacements).toHaveLength(4)
    expect(STARTER_ZONE_DEF.portals.map((p) => p.id)).toEqual(['portal_thanh_phong_to_gia_hung'])

    expect(listAllTravelZones().map((z) => z.id)).toEqual([
      STARTER_ZONE_ID,
      GIA_HUNG_TOWN_ID,
      ROAD_SO_CAP_ZONE_ID,
      FOOT_THIEU_LAM_ZONE_ID,
      THIEU_LAM_ZONE_ID,
      FOOT_VO_DANG_ZONE_ID,
      VO_DANG_ZONE_ID,
      CAI_BANG_ZONE_ID,
      LAC_DUONG_TOWN_ID,
      ROAD_HIEM_DIA_ZONE_ID,
      DAO_HOA_ZONE_ID,
      HAC_THUY_TOWN_ID,
      NGU_DOC_ZONE_ID,
      DU_TIEN_DAO_ZONE_ID,
      VO_LUONG_SON_ZONE_ID,
      DONG_PHU_VO_LUONG_SON_ZONE_ID,
      DAO_HIEP_KHACH_ZONE_ID,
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
      for (const spot of z.islandSpots ?? []) {
        expect(movement.isPointBlocked(z.id, spot.position.x, spot.position.y, 14), `${spot.spotId} blocked`).toBe(false)
      }
    }
    expect(DU_TIEN_DAO_ZONE_DEF.width).toBe(4416)
    expect(DU_TIEN_DAO_ZONE_DEF.height).toBe(2736)
    expect(DU_TIEN_DAO_ZONE_DEF.islandSpots).toHaveLength(15)
    expect(DU_TIEN_DAO_ZONE_GROUND_MANIFEST.zoneId).toBe(DU_TIEN_DAO_ZONE_ID)

    for (const sp of ROAD_SO_CAP_SPAWNS) {
      expect(movement.isPointBlocked(ROAD_SO_CAP_ZONE_ID, sp.position.x, sp.position.y, 14), `${sp.spawnId} blocked`).toBe(false)
    }
    for (const sp of ROAD_HIEM_DIA_SPAWNS) {
      expect(movement.isPointBlocked(ROAD_HIEM_DIA_ZONE_ID, sp.position.x, sp.position.y, 14), `${sp.spawnId} blocked`).toBe(false)
    }
  })

  it('restricts boat travel strictly to the 3 Wave 1 open harbor zones, enforces island-vs-mainland relay rules, and verifies locked sect maps remain walkable yet gated', () => {
    const zones = listAllTravelZones()
    expect(BOAT_HARBOR_ZONE_IDS).toEqual([
      DU_TIEN_DAO_ZONE_ID,
      GIA_HUNG_TOWN_ID,
      DAO_HOA_ZONE_ID,
      DAO_HIEP_KHACH_ZONE_ID,
    ])
    expect(ISLAND_BOAT_ONLY_ZONE_IDS).toEqual([
      DU_TIEN_DAO_ZONE_ID,
      DAO_HOA_ZONE_ID,
      DAO_HIEP_KHACH_ZONE_ID,
    ])

    const movement = new WorldMovementSystem()
    for (const harborId of BOAT_HARBOR_ZONE_IDS) {
      expect(hasBoatHarbor(harborId)).toBe(true)
      const harborZone = zones.find((z) => z.id === harborId)!
      expect(harborZone).toBeDefined()
      const anchor = resolveZoneBoatDockPoint(harborZone)
      expect(anchor).toBeDefined()
      expect(movement.isPointBlocked(harborId, anchor.x, anchor.y, 14), `${harborId} harbor anchor`).toBe(false)
    }
    expect(zones.filter((z) => hasBoatHarbor(z.id))).toHaveLength(4)
    expect(zones.filter((z) => isIslandBoatOnlyZone(z.id))).toHaveLength(3)

    // Wave 1 Launch Lock: all 3 unfinished sect maps (Cai Bang, Dao Hoa Dao, Ngu Doc) remain walkable in geometry
    // yet strictly locked behind ungranted Wave-2 storyFlags.
    for (const lockedSectZone of [CAI_BANG_ZONE_DEF, DAO_HOA_ZONE_DEF, NGU_DOC_ZONE_DEF]) {
      expect(zones.some((z) => z.id === lockedSectZone.id)).toBe(true)
      expect(lockedSectZone.unlockStoryFlag).toBeTruthy()
      expect(movement.isPointBlocked(lockedSectZone.id, lockedSectZone.safeSpawn.x, lockedSectZone.safeSpawn.y, 14)).toBe(false)
      for (const p of lockedSectZone.portals) {
        expect(movement.isPointBlocked(lockedSectZone.id, p.x, p.y, 14)).toBe(false)
      }
      for (const r of lockedSectZone.relayStations) {
        expect(movement.isPointBlocked(lockedSectZone.id, r.position.x, r.position.y, 14)).toBe(false)
      }
    }

    // Inland departure (Thanh Phong Thon) has no boat harbor.
    const inlandWorld = createDefaultWorldSlice()
    inlandWorld.unlockedRelayStationIds = []
    expect(teleportViaBoat(inlandWorld, 'unknown_zone_id', zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'unknown_destination',
    })
    expect(teleportViaBoat(inlandWorld, STARTER_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'already_in_zone',
    })
    expect(teleportViaBoat(inlandWorld, GIA_HUNG_TOWN_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'no_boat_harbor_at_source',
    })

    // From a valid harbor (Du Tien Dao), enforce convoy/red-name/inland-destination/Wave-2 locks and 3-harbor sailing.
    const world = createDefaultWorldSlice()
    world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    world.unlockedRelayStationIds = []
    expect(teleportViaBoat(world, STARTER_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'destination_has_no_boat_harbor',
    })
    expect(teleportViaBoat(world, LAC_DUONG_TOWN_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'destination_has_no_boat_harbor',
    })
    expect(teleportViaBoat(world, NGU_DOC_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(teleportViaBoat(world, DAO_HOA_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(teleportViaBoat(world, CAI_BANG_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    expect(teleportViaBoat(world, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'zone_story_flag_locked',
    })
    world.storyFlags = { unlocked_dao_hiep_khach: true }
    expect(teleportViaBoat(world, DAO_HIEP_KHACH_ZONE_ID, zones, { activePveConvoy: true, satKhi: 0 })).toEqual({
      ok: false,
      reason: 'convoy_blocks_fast_travel',
    })
    expect(teleportViaBoat(world, DAO_HIEP_KHACH_ZONE_ID, zones, { satKhi: 1 })).toEqual({
      ok: false,
      reason: 'red_name_relay_locked',
    })

    const arrivedHiepKhach = teleportViaBoat(world, DAO_HIEP_KHACH_ZONE_ID, zones, {
      satKhi: 1,
      pkComplianceHook: { isRelayExemptFromRedName: () => true },
    })
    expect(arrivedHiepKhach).toEqual({ ok: true, destinationZoneId: DAO_HIEP_KHACH_ZONE_ID })
    expect(world.currentZoneId).toBe(DAO_HIEP_KHACH_ZONE_ID)
    expect(world.position).toEqual(resolveZoneBoatDockPoint(DAO_HIEP_KHACH_ZONE_DEF))
    expect(world.unlockedZoneIds).toContain(DAO_HIEP_KHACH_ZONE_ID)

    const arrivedGiaHung = teleportViaBoat(world, GIA_HUNG_TOWN_ID, zones, { satKhi: 0 })
    expect(arrivedGiaHung).toEqual({ ok: true, destinationZoneId: GIA_HUNG_TOWN_ID })
    expect(world.position).toEqual({ x: 2208, y: 1460 })
    expect(world.unlockedRelayStationIds).toContain('relay_town_gia_hung')

    const returned = teleportViaBoat(world, DU_TIEN_DAO_ZONE_ID, zones, { satKhi: 0 })
    expect(returned).toEqual({ ok: true, destinationZoneId: DU_TIEN_DAO_ZONE_ID })
    expect(world.currentZoneId).toBe(DU_TIEN_DAO_ZONE_ID)
    expect(world.position).toEqual(resolveZoneBoatDockPoint(DU_TIEN_DAO_ZONE_DEF))

    // Horse relays strictly block island <-> mainland crossings.
    world.unlockedRelayStationIds = [
      'relay_tieu_vien_gia_vien',
      'relay_town_gia_hung',
      'relay_thanh_phong_nam_mon',
    ]
    expect(fastTravelToRelay(world, 'relay_town_gia_hung', zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'island_requires_boat_travel',
    })
    world.currentZoneId = GIA_HUNG_TOWN_ID
    expect(fastTravelToRelay(world, 'relay_tieu_vien_gia_vien', zones, { satKhi: 0 })).toEqual({
      ok: false,
      reason: 'island_requires_boat_travel',
    })
    expect(fastTravelToRelay(world, 'relay_thanh_phong_nam_mon', zones, { satKhi: 0 })).toEqual({
      ok: true,
      destinationZoneId: STARTER_ZONE_ID,
    })

    // Boat and Horse Relay travel are completely free (0 Silver) across all zones & tiers.
    expect(resolveBoatTravelFeeSilver()).toBe(0)
    expect(resolveBoatTravelFeeSilver(DU_TIEN_DAO_ZONE_ID)).toBe(0)
    expect(resolveBoatTravelFeeSilver(GIA_HUNG_TOWN_ID)).toBe(0)
    expect(resolveBoatTravelFeeSilver(DAO_HIEP_KHACH_ZONE_ID)).toBe(0)
    expect(resolveRelayTravelFeeSilver()).toBe(0)
    expect(resolveRelayTravelFeeSilver(STARTER_ZONE_ID, GIA_HUNG_TOWN_DEF)).toBe(0)
    expect(resolveRelayTravelFeeSilver(GIA_HUNG_TOWN_ID, STARTER_ZONE_DEF)).toBe(0)
    expect(resolveRelayTravelFeeSilver(THIEU_LAM_ZONE_ID, STARTER_ZONE_DEF)).toBe(0)
    expect(resolveRelayTravelFeeSilver(GIA_HUNG_TOWN_ID, THIEU_LAM_ZONE_DEF)).toBe(0)
    expect(resolveRelayTravelFeeSilver(GIA_HUNG_TOWN_ID, { id: 'road_hiem_dia_tay_nam', zoneTierIndex: 2 })).toBe(0)
    expect(resolveRelayTravelFeeSilver(GIA_HUNG_TOWN_ID, { id: 'town_hac_thuy', zoneTierIndex: 3 })).toBe(0)

    world.currentZoneId = THIEU_LAM_ZONE_ID
    expect(
      validateFastTravelToRelay(world, 'relay_thanh_phong_nam_mon', zones, { satKhi: 0, availableSilver: 0 }),
    ).toEqual({ ok: true, destinationZoneId: STARTER_ZONE_ID })
    expect(
      validateFastTravelToRelay(world, 'relay_thanh_phong_nam_mon', zones, { satKhi: 0, availableSilver: 9 }),
    ).toEqual({ ok: true, destinationZoneId: STARTER_ZONE_ID })

    world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    expect(
      validateTeleportViaBoat(world, GIA_HUNG_TOWN_ID, zones, { satKhi: 0, availableSilver: 0 }),
    ).toEqual({ ok: true, destinationZoneId: GIA_HUNG_TOWN_ID })
  })

  it('prevents same-zone relay self-teleport before silver gate, omits phantom island harbors, excludes docks from boats, and resolves boat/veiled encounter prompts', () => {
    const zones = listAllTravelZones()
    const world = createDefaultWorldSlice()
    world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    world.unlockedRelayStationIds = ['relay_tieu_vien_gia_vien']
    expect(
      validateFastTravelToRelay(world, 'relay_tieu_vien_gia_vien', zones, {
        satKhi: 0,
        availableSilver: 0,
      }),
    ).toEqual({ ok: false, reason: 'already_in_zone' })

    const zoneById = new Map(zones.map((z) => [z.id, z]))
    expect(listSyntheticBoatPortals(GIA_HUNG_TOWN_DEF, DAO_HOA_ZONE_ID, zoneById, true, { unlocked_dao_hoa_dao: true })).toEqual([])
    expect(listSyntheticBoatPortals(GIA_HUNG_TOWN_DEF, DAO_HOA_ZONE_ID, zoneById, true, { wave2_sect_dao_hoa_open: true })).toHaveLength(1)
    expect(listSyntheticBoatPortals(GIA_HUNG_TOWN_DEF, DU_TIEN_DAO_ZONE_ID, zoneById, true)).toHaveLength(1)

    expect(isProtoActorBoat('cm_sampan_boat', 'SW_Sampan_Boat')).toBe(true)
    expect(isProtoActorBoat('dhk_black_sail_boat', 'dhk_envoy_junk')).toBe(true)
    expect(isProtoActorBoat('cm_wooden_boat_dock', 'SW_BoatDock')).toBe(false)
    expect(isProtoActorBoat('gh_ferry_pavilion', 'Ferry_Dock_Pavilion')).toBe(false)

    const dockHit = resolveNearestWorldInteractable({
      playerPos: { x: 757, y: 1787 },
      zone: DU_TIEN_DAO_ZONE_DEF,
    })
    expect(dockHit?.kind).toBe('boat')
    const daoHoaDockHit = resolveNearestWorldInteractable({
      playerPos: { x: 955, y: 1728 },
      zone: DAO_HOA_ZONE_DEF,
      storyFlags: { wave2_sect_dao_hoa_open: true },
    })
    expect(daoHoaDockHit?.kind).toBe('boat')
    expect(
      resolveWorldInteractLabel({
        kind: 'boat',
        id: dockHit?.id ?? 'du_tien_dao_boat_dock',
        zone: DU_TIEN_DAO_ZONE_DEF,
        translate: (k) => (k === 'relay.boatDockInteractE' ? 'Len Thuyen' : k),
        hasKey: (k) => k === 'relay.boatDockInteractE',
      }),
    ).toBe('Len Thuyen')

    const veiledLabel = resolveWorldInteractLabel({
      kind: 'encounterSpot',
      id: 'ky_ngo:rq_com_01_step_01',
      zone: GIA_HUNG_TOWN_DEF,
      translate: (k) => (k === 'kyNgo.ui.veiledEncounterE' ? 'Ky Ngo Bi An' : `LEAK:${k}`),
      hasKey: () => true,
    })
    expect(veiledLabel).toBe('Ky Ngo Bi An')
  })
})
