// Unit tests validating Wave 1 M1 enemies and Thanh Phong Thon spawn points.

import { describe, expect, it } from 'vitest'
import { worldEnemySpawnSpecSchema } from '../../core/contracts/worldRuntime'
import { WorldMovementSystem } from '../../core/world/WorldMovementSystem'
import { registerProductionZone } from '../../core/world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '../maps/starterZoneManifest'
import { STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from './wave1Mobs'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

describe('Data: wave1Mobs', () => {
  it('defines valid Son Tac (bc003) and Moc Nhan (za001) spawns on standable Thanh Phong Thon coords', () => {
    expect(WAVE1_ENEMY_TEMPLATES.son_tac_bc003).toBeDefined()
    expect(WAVE1_ENEMY_TEMPLATES.moc_nhan_za001?.isImmortalDummy).toBe(true)
    expect(STARTER_ZONE_SPAWNS.length).toBeGreaterThanOrEqual(2)

    const movement = new WorldMovementSystem()
    for (const spawn of STARTER_ZONE_SPAWNS) {
      expect(worldEnemySpawnSpecSchema.safeParse(spawn).success).toBe(true)
      expect(movement.isPointBlocked(STARTER_ZONE_ID, spawn.position.x, spawn.position.y)).toBe(false)
      for (const wp of spawn.patrolWaypoints ?? []) {
        expect(movement.isPointBlocked(STARTER_ZONE_ID, wp.x, wp.y)).toBe(false)
      }
    }
  })

  it('keeps aggressive starter spawns and patrol waypoints outside safeSpawn, relay, and portal aggro buffers', () => {
    const movement = new WorldMovementSystem()
    const protectedAnchors = [
      { label: 'safeSpawn', point: STARTER_ZONE_DEF.safeSpawn },
      ...STARTER_ZONE_DEF.relayStations.map((r) => ({ label: r.id, point: r.position })),
      ...STARTER_ZONE_DEF.portals.map((p) => ({ label: p.id, point: { x: p.x, y: p.y } })),
    ]

    for (const spawn of STARTER_ZONE_SPAWNS) {
      if (spawn.behaviorType !== 'aggressive') continue
      const minClearance = spawn.aggroRadiusPx + spawn.spawnRadiusPx + 40
      const patrolPoints = [spawn.position, ...(spawn.patrolWaypoints ?? [])]
      for (const pt of patrolPoints) {
        expect(
          movement.isPointBlocked(STARTER_ZONE_ID, pt.x, pt.y),
          `${spawn.spawnId} point (${pt.x},${pt.y}) blocked`,
        ).toBe(false)
        for (const anchor of protectedAnchors) {
          const dist = Math.hypot(pt.x - anchor.point.x, pt.y - anchor.point.y)
          expect(
            dist,
            `${spawn.spawnId} (${pt.x},${pt.y}) too close to ${anchor.label} (${anchor.point.x},${anchor.point.y})`,
          ).toBeGreaterThan(minClearance)
        }
      }
    }
    const tieuNhi = STARTER_ZONE_DEF.npcPlacements?.find((n) => n.npcId === 'npc_tieu_nhi')
    const mocNhan = STARTER_ZONE_SPAWNS.find((s) => s.spawnId === 'spawn_thanh_phong_moc_nhan')
    expect(tieuNhi).toBeDefined()
    expect(mocNhan).toBeDefined()
    expect(
      Math.hypot(tieuNhi!.position.x - mocNhan!.position.x, tieuNhi!.position.y - mocNhan!.position.y),
    ).toBeGreaterThanOrEqual(90)
  })
})
