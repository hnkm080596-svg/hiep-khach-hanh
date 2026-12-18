import { describe, expect, it } from 'vitest'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../../world/WorldMapContract'
import { WorldCollisionWorld } from './WorldCollisionWorld'

const OPEN_PORT: ZoneWalkabilityPort = {
  isPointBlocked: () => false,
}

function makeThinBarrierZone(
  colliders: WorldZoneDef['colliders'],
  width = 1600,
  height = 1200,
): WorldZoneDef {
  return {
    id: 'test_collision_zone',
    name: 'Test Collision Zone',
    subtitle: 'Test',
    description: 'Thin wall sweep verification zone',
    isSafeZone: true,
    zoneTierIndex: 0,
    mapCoordinates: { x: 0, y: 0 },
    width,
    height,
    safeSpawn: { x: 400, y: 400 },
    defaultUnlocked: true,
    colliders,
    portals: [],
    relayStations: [],
  }
}

describe('WorldCollisionWorld anti-wall-tunneling sweep (> 10px steps)', () => {
  it('blocks 100ms lag-spike moves on foot and horseback from tunneling through thin fences along Z and X', () => {
    const world = new WorldCollisionWorld(OPEN_PORT)
    world.rebuildZone(
      makeThinBarrierZone([
        // Thin horizontal fence (4px thick in Y) at y=200..204 separating safe side y<186 from abyss y>218.
        { id: 'thin_north_fence', x: 200, y: 200, width: 600, height: 4 },
        // Thin vertical fence (4px thick in X) at x=700..704.
        { id: 'thin_east_fence', x: 700, y: 300, width: 4, height: 500 },
      ]),
    )

    // Walking lag-spike (~0.74m = 34px) vertically across the 4px fence: target (400, 219) is clear on far side!
    const walkZ = world.clampWalkableStep({ x: 400, y: 175 }, { x: 400, y: 222 }, 14)
    expect(walkZ.y).toBeLessThanOrEqual(200 - 14)

    // Mounted 2.4x lag-spike (~1.78m = 82px) straight through the 4px fence: must NOT tunnel across!
    const mountZ = world.clampWalkableStep({ x: 400, y: 175 }, { x: 400, y: 257 }, 14)
    expect(mountZ.y).toBeLessThanOrEqual(200 - 14)

    // Horizontal mounted spike across thin vertical fence must stay on left side.
    const mountX = world.clampWalkableStep({ x: 670, y: 500 }, { x: 752, y: 500 }, 14)
    expect(mountX.x).toBeLessThanOrEqual(700 - 14)

    // Diagonal spike hitting thin horizontal fence must not jump through via slideAngles or axis split.
    const diag = world.clampWalkableStep({ x: 400, y: 180 }, { x: 445, y: 235 }, 14)
    expect(diag.y).toBeLessThanOrEqual(200 - 14)
  })

  it('catches thin unwalkable heightfield/grid strips in walkabilityPort during fast movement', () => {
    // Simulates a narrow 6px-wide cliff parapet gap at y in [300, 306].
    const cliffPort: ZoneWalkabilityPort = {
      isPointBlocked: (_zoneId: string, _x: number, y: number, pad = 14) =>
        y + pad >= 300 && y - pad <= 306,
    }
    const world = new WorldCollisionWorld(cliffPort)
    world.rebuildZone(makeThinBarrierZone([]))

    // Even when target (400, 340) is completely past the cliff strip, sweep halts before y=300-pad.
    const result = world.clampWalkableStep({ x: 400, y: 270 }, { x: 400, y: 340 }, 14)
    expect(result.y).toBeLessThan(286)
  })

  it('permits unobstructed long sprints cleanly without falsely blocking valid paths', () => {
    const world = new WorldCollisionWorld(OPEN_PORT)
    world.rebuildZone(makeThinBarrierZone([{ id: 'distant_wall', x: 900, y: 900, width: 100, height: 100 }]))

    const clearMove = world.clampWalkableStep({ x: 300, y: 300 }, { x: 375, y: 325 }, 14)
    expect(clearMove).toEqual({ x: 375, y: 325 })

    // Steps <= 10px fast-path cleanly when unobstructed.
    const shortMove = world.clampWalkableStep({ x: 300, y: 300 }, { x: 308, y: 306 }, 14)
    expect(shortMove).toEqual({ x: 308, y: 306 })
  })
})
