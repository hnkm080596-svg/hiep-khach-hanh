// Headless tests for read-only BFS inter-zone Guiding Wind routing across all 11 core zones.

import { describe, expect, it } from 'vitest'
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
  it('connects all 11 core production zones bidirectionally from Thanh Phong Thon with walkable portals and targetSpawns', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }
    const zones = listAllTravelZones()
    const zoneById = new Map(zones.map((z) => [z.id, z]))
    expect(zones).toHaveLength(11)

    for (const zone of zones) {
      expect(
        isZonePointBlocked(zone, zone.safeSpawn.x, zone.safeSpawn.y),
        `Blocked safeSpawn in ${zone.id}`,
      ).toBe(false)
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
      })
      expect(returnRoute.found, `No return route from ${zone.id} to Thanh Phong Thon`).toBe(true)

      const route = findZoneRoute({
        fromZoneId: 'zone_starter_courtyard',
        targetZoneId: zone.id,
        zones,
        unlockedRelayStationIds: [],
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

    const withRelay = findZoneRoute({
      fromZoneId: 'zone_starter_courtyard',
      targetZoneId: 'sect_ngu_doc',
      zones,
      unlockedRelayStationIds: ['relay_ngu_doc_tan_tien'],
    })
    expect(withRelay.found).toBe(true)
    expect(withRelay.directRelayId).toBe('relay_ngu_doc_tan_tien')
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
})
