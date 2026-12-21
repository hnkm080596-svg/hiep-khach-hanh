// Headless tests for read-only BFS inter-zone Guiding Wind routing across all 11 core zones.

import { describe, expect, it } from 'vitest'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION } from '../../data/maps/duTienDaoZoneManifest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES, listAllTravelZones } from '../../data/world/giaHungTownCatalog'
import type { WorldZoneDef } from './WorldMapContract'
import { isZonePointBlocked } from './WorldMovementSystem'
import { getWorldZone, registerProductionZone } from './WorldZoneRegistry'
import { findZoneRoute } from './WorldZoneGraph'

function makeTinyZone(id: string, portals: WorldZoneDef['portals'], relayId?: string): WorldZoneDef {
  return {
    id,
    name: id,
    subtitle: id,
    description: id,
    isSafeZone: true,
    zoneTierIndex: 0,
    mapCoordinates: { x: 0, y: 0 },
    width: 1000,
    height: 1000,
    safeSpawn: { x: 100, y: 100 },
    defaultUnlocked: false,
    colliders: [],
    portals,
    relayStations: relayId ? [{ id: relayId, label: relayId, position: { x: 120, y: 120 } }] : [],
  }
}

describe('WorldZoneGraph BFS inter-zone guidance', () => {
  it('connects all production zones bidirectionally, gates secret zones behind storyFlags, and validates walkable spots across 17 zones', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }
    const zones = listAllTravelZones()
    const zoneById = new Map(zones.map((z) => [z.id, z]))
    expect(zones).toHaveLength(17)
    const allUnlockedStoryFlags = {
      unlocked_vo_luong_son: true,
      ky_ngo_7b_opened_cavern: true,
      unlocked_dao_hiep_khach: true,
      wave2_sect_cai_bang_open: true,
      wave2_sect_dao_hoa_open: true,
      wave2_sect_ngu_doc_open: true,
    }

    for (const zone of zones) {
      expect(
        isZonePointBlocked(zone, zone.safeSpawn.x, zone.safeSpawn.y),
        `Blocked safeSpawn in ${zone.id}`,
      ).toBe(false)
      for (const spot of zone.islandSpots ?? []) {
        expect(
          isZonePointBlocked(zone, spot.position.x, spot.position.y),
          `Blocked islandSpot ${spot.spotId} in ${zone.id}`,
        ).toBe(false)
      }
      if (zone.regionCategory === 'homestead') {
        expect(zone.portals).toHaveLength(0)
        continue
      }
      for (const portal of zone.portals) {
        expect(
          isZonePointBlocked(zone, portal.x, portal.y),
          `Blocked portal ${portal.id} in ${zone.id}`,
        ).toBe(false)
        const targetZone = zoneById.get(portal.targetZoneId)
        expect(targetZone, `Missing targetZone ${portal.targetZoneId} for ${portal.id}`).toBeDefined()
        if (targetZone) {
          expect(
            isZonePointBlocked(targetZone, portal.targetSpawn.x, portal.targetSpawn.y),
            `Blocked targetSpawn (${portal.targetSpawn.x},${portal.targetSpawn.y}) for ${portal.id}`,
          ).toBe(false)
          const reciprocal = targetZone.portals.find((rp) => rp.targetZoneId === zone.id)
          expect(reciprocal, `Missing reciprocal portal from ${targetZone.id} back to ${zone.id}`).toBeDefined()
        }
      }

      const returnRoute = findZoneRoute({
        fromZoneId: zone.id,
        targetZoneId: 'zone_starter_courtyard',
        zones,
        unlockedRelayStationIds: [],
        storyFlags: allUnlockedStoryFlags,
      })
      expect(returnRoute.found, `No return route from ${zone.id} to Thanh Phong Thon`).toBe(true)

      if (zone.unlockStoryFlag) {
        const lockedRoute = findZoneRoute({
          fromZoneId: 'zone_starter_courtyard',
          targetZoneId: zone.id,
          zones,
          unlockedRelayStationIds: [],
          storyFlags: {},
        })
        expect(lockedRoute.found, `Story-locked zone ${zone.id} must be unreachable without flags`).toBe(false)
      }

      const route = findZoneRoute({
        fromZoneId: 'zone_starter_courtyard',
        targetZoneId: zone.id,
        zones,
        unlockedRelayStationIds: [],
        storyFlags: allUnlockedStoryFlags,
      })
      expect(route.found, `Unreachable zone ${zone.id}`).toBe(true)
      expect(route.directRelayId).toBeNull()
      if (zone.id === 'zone_starter_courtyard') {
        expect(route.alreadyInZone).toBe(true)
        expect(route.steps).toEqual([])
        expect(route.nextPortalId).toBeNull()
        expect(route.nextPortalPoint).toBeNull()
      } else {
        expect(route.alreadyInZone).toBe(false)
        expect(route.steps.length).toBeGreaterThanOrEqual(1)
        expect(route.nextPortalId).toBe(route.steps[0]!.portalId)
        expect(route.nextPortalPoint).toEqual(route.steps[0]!.portalPoint)
      }
    }

    const caiBang = zoneById.get('sect_cai_bang')!
    expect(caiBang).toBeDefined()
    for (const portal of caiBang.portals) {
      const dist = Math.hypot(portal.x - caiBang.safeSpawn.x, portal.y - caiBang.safeSpawn.y)
      expect(dist, `Portal ${portal.id} too close to sect_cai_bang safeSpawn`).toBeGreaterThanOrEqual(200)
    }

    // Locked Wave-2 zones stay unreachable without flags; open zones resolve relays cleanly.
    const sealedNguDoc = findZoneRoute({
      fromZoneId: 'zone_starter_courtyard',
      targetZoneId: 'sect_ngu_doc',
      zones,
      unlockedRelayStationIds: ['relay_ngu_doc_tan_tien'],
      storyFlags: {},
    })
    expect(sealedNguDoc.found).toBe(false)

    const withRelay = findZoneRoute({
      fromZoneId: 'zone_starter_courtyard',
      targetZoneId: 'town_hac_thuy',
      zones,
      unlockedRelayStationIds: ['relay_town_hac_thuy'],
    })
    expect(withRelay.found).toBe(true)
    expect(withRelay.directRelayId).toBe('relay_town_hac_thuy')

    // 1-hop foot relay resolution: Shaolin & Wudang mountaintops have no relayStations of their own,
    // so resolveDirectRelayId resolves to their unlocked adjacent foothill Dich Tram relay.
    const toShaolinViaFootRelay = findZoneRoute({
      fromZoneId: 'road_so_cap_giang_nam',
      targetZoneId: 'sect_tung_son_thieu_lam',
      zones,
      unlockedRelayStationIds: ['relay_tung_son_thieu_lam'],
    })
    expect(toShaolinViaFootRelay.found).toBe(true)
    expect(toShaolinViaFootRelay.steps.map((s) => s.toZoneId)).toEqual([
      'foot_thieu_lam',
      'sect_tung_son_thieu_lam',
    ])
    expect(toShaolinViaFootRelay.directRelayId).toBe('relay_tung_son_thieu_lam')

    const toVoDangViaFootRelay = findZoneRoute({
      fromZoneId: 'road_so_cap_giang_nam',
      targetZoneId: 'sect_vo_dang',
      zones,
      unlockedRelayStationIds: ['relay_vo_dang_tu_tieu'],
    })
    expect(toVoDangViaFootRelay.found).toBe(true)
    expect(toVoDangViaFootRelay.steps.map((s) => s.toZoneId)).toEqual([
      'foot_vo_dang',
      'sect_vo_dang',
    ])
    expect(toVoDangViaFootRelay.directRelayId).toBe('relay_vo_dang_tu_tieu')

    // When already standing at the mountain foot, do not suggest fast-traveling to the foot relay you stand on.
    const alreadyAtFoot = findZoneRoute({
      fromZoneId: 'foot_thieu_lam',
      targetZoneId: 'sect_tung_son_thieu_lam',
      zones,
      unlockedRelayStationIds: ['relay_tung_son_thieu_lam'],
    })
    expect(alreadyAtFoot.found).toBe(true)
    expect(alreadyAtFoot.steps.map((s) => s.toZoneId)).toEqual(['sect_tung_son_thieu_lam'])
    expect(alreadyAtFoot.directRelayId).toBeNull()

    // Locked entry portal from 1-hop neighbor into target blocks 1-hop relay resolution until unlocked.
    const zOrigin = makeTinyZone('z_origin', [])
    const zFoot = makeTinyZone(
      'z_foot',
      [
        {
          id: 'p_foot_to_peak',
          zoneId: 'z_foot',
          x: 200,
          y: 200,
          radius: 64,
          label: 'p_foot_to_peak',
          targetZoneId: 'z_peak',
          targetSpawn: { x: 50, y: 50 },
          arrowDirection: 'north',
          requiredStoryFlag: 'peak_pass',
        },
      ],
      'relay_z_foot',
    )
    const zPeak = makeTinyZone('z_peak', [
      {
        id: 'p_peak_to_foot',
        zoneId: 'z_peak',
        x: 200,
        y: 900,
        radius: 64,
        label: 'p_peak_to_foot',
        targetZoneId: 'z_foot',
        targetSpawn: { x: 50, y: 50 },
        arrowDirection: 'south',
      },
    ])
    const sealedPeak = findZoneRoute({
      fromZoneId: 'z_origin',
      targetZoneId: 'z_peak',
      zones: [zOrigin, zFoot, zPeak],
      unlockedRelayStationIds: ['relay_z_foot'],
      storyFlags: {},
    })
    expect(sealedPeak.directRelayId).toBeNull()
    const openPeak = findZoneRoute({
      fromZoneId: 'z_origin',
      targetZoneId: 'z_peak',
      zones: [zOrigin, zFoot, zPeak],
      unlockedRelayStationIds: ['relay_z_foot'],
      storyFlags: { peak_pass: true },
    })
    expect(openPeak.directRelayId).toBe('relay_z_foot')
  })

  it('skips story-locked portals until flag unlocked and reports unreachable zones cleanly', () => {
    const a = makeTinyZone('z_a', [
      {
        id: 'p_a_to_b',
        zoneId: 'z_a',
        x: 200,
        y: 200,
        radius: 64,
        label: 'p_a_to_b',
        targetZoneId: 'z_b',
        targetSpawn: { x: 50, y: 50 },
        arrowDirection: 'east',
        requiredStoryFlag: 'ch1_done',
      },
    ])
    const b = makeTinyZone('z_b', [], 'relay_z_b')
    const isolated = makeTinyZone('z_isolated', [])
    const zones = [a, b, isolated]
    const unlockedRelays = ['relay_z_b']

    const lockedRoute = findZoneRoute({
      fromZoneId: 'z_a',
      targetZoneId: 'z_b',
      zones,
      unlockedRelayStationIds: unlockedRelays,
      storyFlags: {},
    })
    expect(lockedRoute.found).toBe(false)
    expect(lockedRoute.steps).toEqual([])
    expect(lockedRoute.nextPortalId).toBeNull()
    expect(lockedRoute.directRelayId).toBe('relay_z_b')

    const unlockedRoute = findZoneRoute({
      fromZoneId: 'z_a',
      targetZoneId: 'z_b',
      zones,
      unlockedRelayStationIds: unlockedRelays,
      storyFlags: { ch1_done: true },
    })
    expect(unlockedRoute.found).toBe(true)
    expect(unlockedRoute.steps).toHaveLength(1)
    expect(unlockedRoute.nextPortalId).toBe('p_a_to_b')
    expect(unlockedRoute.nextPortalPoint).toEqual({ x: 200, y: 200 })

    const noPath = findZoneRoute({
      fromZoneId: 'z_a',
      targetZoneId: 'z_isolated',
      zones,
    })
    expect(noPath).toEqual({
      found: false,
      alreadyInZone: false,
      fromZoneId: 'z_a',
      targetZoneId: 'z_isolated',
      steps: [],
      nextPortalId: null,
      nextPortalPoint: null,
      directRelayId: null,
    })
    expect(unlockedRelays).toEqual(['relay_z_b'])
  })

  it('synthesizes harbor boat steps between island boat-only zones and mainland for Guiding Wind', () => {
    const zones = listAllTravelZones()

    // Island (Du Tien Dao) -> Mainland (Vo Dang): synthesizes dock step to town_gia_hung, then mainland portals.
    const fromIsland = findZoneRoute({
      fromZoneId: 'tieu_vien_gia_vien',
      targetZoneId: 'sect_vo_dang',
      zones,
      unlockedRelayStationIds: ['relay_vo_dang_tu_tieu'],
    })
    expect(fromIsland.found).toBe(true)
    expect(fromIsland.steps[0]?.fromZoneId).toBe('tieu_vien_gia_vien')
    expect(fromIsland.steps[0]?.toZoneId).toBe('town_gia_hung')
    expect(fromIsland.nextPortalId).toBe('du_tien_dao_boat_dock')
    expect(fromIsland.nextPortalPoint).toEqual(DU_TIEN_DAO_BOAT_DOCK_POSITION)
    expect(fromIsland.directRelayId).toBeNull()

    // Mainland (Thanh Phong Thon) -> Island (Du Tien Dao): guides via town_gia_hung harbor boat step.
    const toIsland = findZoneRoute({
      fromZoneId: 'zone_starter_courtyard',
      targetZoneId: 'tieu_vien_gia_vien',
      zones,
      unlockedRelayStationIds: ['relay_tieu_vien_gia_vien'],
    })
    expect(toIsland.found).toBe(true)
    expect(toIsland.steps.map((s) => `${s.fromZoneId}->${s.toZoneId}`)).toEqual([
      'zone_starter_courtyard->town_gia_hung',
      'town_gia_hung->tieu_vien_gia_vien',
    ])
    expect(toIsland.directRelayId).toBeNull()

    // Open Harbor Island (Dao Hiep Khach) -> Mainland (Gia Hung) & Island (Du Tien Dao) work even without physical portals.
    const hiepKhachFlags = { unlocked_dao_hiep_khach: true }
    const portalLessHiepKhach = zones.map((z) =>
      z.id === 'dao_hiep_khach' ? { ...z, portals: [] } : z,
    )
    const hiepKhachToGiaHung = findZoneRoute({
      fromZoneId: 'dao_hiep_khach',
      targetZoneId: 'town_gia_hung',
      zones: portalLessHiepKhach,
      storyFlags: hiepKhachFlags,
    })
    expect(hiepKhachToGiaHung.found).toBe(true)
    expect(hiepKhachToGiaHung.steps).toHaveLength(1)
    expect(hiepKhachToGiaHung.steps[0]?.toZoneId).toBe('town_gia_hung')
    expect(hiepKhachToGiaHung.nextPortalId).toBe('dao_hiep_khach_boat_dock')

    const hiepKhachToDuTien = findZoneRoute({
      fromZoneId: 'dao_hiep_khach',
      targetZoneId: 'tieu_vien_gia_vien',
      zones: portalLessHiepKhach,
      storyFlags: hiepKhachFlags,
    })
    expect(hiepKhachToDuTien.found).toBe(true)
    expect(hiepKhachToDuTien.steps).toHaveLength(1)
    expect(hiepKhachToDuTien.steps[0]?.toZoneId).toBe('tieu_vien_gia_vien')
  })
})
