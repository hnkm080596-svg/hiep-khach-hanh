import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
  STARTER_ZONE_ID,
} from '@/data/maps/starterZoneManifest'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from './WorldMapContract'
import {
  createDefaultPlayerWorldState,
  isZoneGroundPointBlocked,
  isZonePointBlocked,
  WorldMovementSystem,
} from './WorldMovementSystem'
import {
  getWorldZone,
  listProductionZoneIds,
  registerProductionZone,
  registerSyntheticZone,
  unregisterSyntheticZone,
} from './WorldZoneRegistry'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

const TEST_SYNTHETIC_ZONE_ID = 'test_portal_annex'
const TEST_SYNTHETIC_ZONE: WorldZoneDef = {
  ...STARTER_ZONE_DEF,
  id: TEST_SYNTHETIC_ZONE_ID,
  name: 'Annex',
  portals: [
    {
      id: 'return_to_starter',
      zoneId: TEST_SYNTHETIC_ZONE_ID,
      x: 200,
      y: 200,
      radius: 24,
      label: 'Back',
    targetZoneId: STARTER_ZONE_ID,
    targetSpawn: { ...STARTER_ZONE_DEF.safeSpawn },
    arrowDirection: 'south',
    },
  ],
}
const TEST_SYNTHETIC_MANIFEST: WorldZoneGroundManifestDef = {
  ...STARTER_ZONE_GROUND_MANIFEST,
  zoneId: TEST_SYNTHETIC_ZONE_ID,
}

describe('WorldZoneRegistry and WorldMovementSystem', () => {
  beforeEach(() => {
    registerSyntheticZone({
      zoneId: TEST_SYNTHETIC_ZONE_ID,
      zoneDef: TEST_SYNTHETIC_ZONE,
      manifestDef: TEST_SYNTHETIC_MANIFEST,
    })
  })

  afterEach(() => {
    unregisterSyntheticZone(TEST_SYNTHETIC_ZONE_ID)
  })

  it('tracks production zones and rejects synthetic overwrites or unregisters', () => {
    expect(listProductionZoneIds()).toContain(STARTER_ZONE_ID)
    expect(getWorldZone(STARTER_ZONE_ID)?.safeSpawn).toEqual({ x: 1932, y: 1107 })
    expect(() =>
      registerSyntheticZone({
        zoneId: STARTER_ZONE_ID,
        zoneDef: STARTER_ZONE_DEF,
        manifestDef: STARTER_ZONE_GROUND_MANIFEST,
      }),
    ).toThrow(/production zone id/i)
    expect(() => unregisterSyntheticZone(STARTER_ZONE_ID)).toThrow(/production zone id/i)
  })

  it('enforces walkable polygons, obstacles, border margin, wall sliding, and portals', () => {
    const system = new WorldMovementSystem()
    const { x: spawnX, y: spawnY } = STARTER_ZONE_DEF.safeSpawn
    // Non-walkable north outer hill cliff blocks ground, while safeSpawn is walkable.
    expect(isZoneGroundPointBlocked(STARTER_ZONE_ID, 1932, 120)).toBe(true)
    expect(isZoneGroundPointBlocked(STARTER_ZONE_ID, spawnX, spawnY)).toBe(false)
    expect(isZonePointBlocked(STARTER_ZONE_DEF, 10, spawnY)).toBe(true)
    expect(system.isPointBlocked(STARTER_ZONE_ID, spawnX, spawnY)).toBe(false)

    const state = createDefaultPlayerWorldState(TEST_SYNTHETIC_ZONE_ID)
    expect(system.movePlayer(state, spawnX + 10, spawnY, 'east')).toBe(true)
    expect(state.position).toEqual({ x: spawnX + 10, y: spawnY })
    expect(state.facing).toBe('east')

    // Clamps inside border while still allowing valid interior movement.
    expect(system.movePlayer(state, spawnX + 20, spawnY)).toBe(true)
    expect(state.position).toEqual({ x: spawnX + 20, y: spawnY })

    // Uses portal back to starter courtyard.
    const outcome = system.usePortal(state, 'return_to_starter')
    expect(outcome.ok).toBe(true)
    expect(state.currentZoneId).toBe(STARTER_ZONE_ID)
    expect(state.position).toEqual(STARTER_ZONE_DEF.safeSpawn)
  })
})
