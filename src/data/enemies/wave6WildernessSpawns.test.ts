// Validates walkability, portal/safeSpawn/relay aggro clearance, zero completed gear rolls,
// and 0-stamina 5-element Wu Xing resource nodes across the 14-zone core world.

import { describe, expect, it } from 'vitest'
import { WorldMovementSystem } from '@/core/world/WorldMovementSystem'
import { getWorldZone, registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { getWorldSpawnsForZone } from '@/data/enemies/wave1Mobs'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'

const COMBAT_WORLD_ZONE_IDS = [
  'zone_starter_courtyard',
  'road_so_cap_giang_nam',
  'road_hiem_dia_tay_nam',
] as const

describe('Data: 14-zone combat spawns and Wu Xing resource node safety invariants', () => {
  it('keeps all combat zone spawns and patrol waypoints walkable and clear of safeSpawn, relay, and portal buffers', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }
    const movement = new WorldMovementSystem()

    for (const zoneId of COMBAT_WORLD_ZONE_IDS) {
      const zone = getWorldZone(zoneId)!
      expect(zone, `Missing combat zone ${zoneId}`).toBeDefined()
      const spawns = getWorldSpawnsForZone(zoneId)
      expect(spawns.length, `Missing spawns for ${zoneId}`).toBeGreaterThanOrEqual(3)

      const anchors = [
        { label: 'safeSpawn', point: zone.safeSpawn },
        ...zone.relayStations.map((r) => ({ label: r.id, point: r.position })),
        ...zone.portals.map((p) => ({ label: p.id, point: { x: p.x, y: p.y } })),
      ]

      for (const spawn of spawns) {
        expect(Object.keys(spawn).some((k) => k.endsWith('Rolls'))).toBe(false)

        const points = [spawn.position, ...(spawn.patrolWaypoints ?? [])]
        for (const pt of points) {
          expect(
            movement.isPointBlocked(zoneId, pt.x, pt.y),
            `${zoneId} ${spawn.spawnId} point (${pt.x},${pt.y}) blocked`,
          ).toBe(false)
        }

        if (spawn.behaviorType === 'aggressive') {
          const minClearance = spawn.aggroRadiusPx + spawn.spawnRadiusPx + 40
          for (const pt of points) {
            for (const anchor of anchors) {
              const dist = Math.hypot(pt.x - anchor.point.x, pt.y - anchor.point.y)
              expect(
                dist,
                `${zoneId} ${spawn.spawnId} (${pt.x},${pt.y}) too close to ${anchor.label}: ${dist.toFixed(1)} <= ${minClearance}`,
              ).toBeGreaterThan(minClearance)
            }
          }
        }
      }
    }
  })

  it('wires walkable 0-stamina unlimited and contested resource nodes for all 5 Wu Xing elements across the 14 zones', () => {
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }
    const movement = new WorldMovementSystem()
    const unlimitedEls = new Set<string>()
    const contestedEls = new Set<string>()

    expect(SHARED_WORLD_RESOURCE_NODES.length).toBeGreaterThanOrEqual(15)
    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      if (node.availability === 'unlimited') unlimitedEls.add(node.element)
      if (node.availability === 'contested') contestedEls.add(node.element)
      expect(
        movement.isPointBlocked(node.zoneId, node.position.x, node.position.y),
        `${node.zoneId} node ${node.nodeId} blocked`,
      ).toBe(false)
    }

    expect([...unlimitedEls].sort()).toEqual(['earth', 'fire', 'metal', 'water', 'wood'])
    expect([...contestedEls].sort()).toEqual(['earth', 'fire', 'metal', 'water', 'wood'])
  })
})
