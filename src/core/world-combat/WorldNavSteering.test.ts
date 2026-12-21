// Unit tests for 2.5D navigation steering: +/-90 deg flat-wall skirting,
// DetourWaypointCache invalidation & blocked single-point eviction,
// fine clampWalkableStep fallback probes, and zero-dt autoWalkTarget preservation.

import { describe, expect, it } from 'vitest'
import { createInitialCombatEntity } from './WorldCombatSpawnSync'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { WorldZoneDef, ZoneWalkabilityPort } from '../world/WorldMapContract'
import { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import { DetourWaypointCache } from './spatial/WorldPathDetour'
import { stepActorMoveToward } from './WorldNavSteering'
import { stepPlayerManualLocomotion, type PlayerActorState } from './WorldCombatPlayerOps'
import type { WorldSlice } from '../contracts/saveSlices'

function makeFlatWallZone(colliders: WorldZoneDef['colliders']): WorldZoneDef {
  return {
    id: 'starter_village',
    name: 'Test Wall Arena',
    subtitle: 'Nav test',
    description: 'Nav test zone',
    isSafeZone: true,
    zoneTierIndex: 0,
    mapCoordinates: { x: 0, y: 0 },
    width: 2400,
    height: 2400,
    pxPerMeter: 46,
    safeSpawn: { x: 400, y: 1200 },
    defaultUnlocked: true,
    regionCategory: 'town',
    taxPunishExemptForEvilSect: false,
    colliders,
    portals: [],
    relayStations: [],
    npcPlacements: [],
  }
}

const OPEN_WALKABILITY_PORT: ZoneWalkabilityPort = {
  isPointBlocked: () => false,
}

function makeTestPlayer(x: number, y: number): { readonly player: PlayerActorState; readonly worldSlice: WorldSlice } {
  const combatEntity = createInitialCombatEntity({
    id: 'player',
    templateId: 'vo_mon_nam',
    name: 'Tester',
    type: 'player',
    baseStats: DEFAULT_FIVE_BASE_STATS,
    zoneTierIndex: 0,
    realmIndex: 0,
  })
  const player: PlayerActorState = {
    id: 'player',
    kind: 'player',
    position: { x, y },
    bodyRadiusPx: 16,
    facing: 'east',
    aimAngleRad: 0,
    actorState: 'idle',
    combatEntity,
    moveDirX: 0,
    moveDirY: 0,
    autoWalkTarget: null,
    isMoving: false,
    isResting: false,
    currentMoveSpeedPxPerSec: 0,
    combatStanceRemainingSec: 0,
    attackPoseRemainingSec: 0,
    attackCommitRemainingSec: 0,
    uninterruptibleAnimRemainingSec: 0,
    activeAnimClip: null,
    activeAnimSeq: 0,
    activeAnimStartOffsetSec: 0,
    comboEntryMode: null,
    activeChannel: null,
    castOriginAnchor: null,
    pendingReturnOrigin: null,
    facingLockTargetId: null,
    facingLockPoint: null,
    facingLockRemainingSec: 0,
    wrongWeaponCalloutCooldownSec: 0,
    hurtFlashRemainingMs: 0,
    iFrameRemainingSec: 0,
    battleStamina: 100,
    maxBattleStamina: 100,
    battleStaminaRegenPerSec: 10,
    battleStaminaRegenPauseSec: 0,
    autoAttackStaminaCost: 0,
    passiveWardInitKitId: null,
    cooldownBySlot: new Map(),
    chargesBySlot: new Map(),
  }
  const worldSlice: WorldSlice = {
    currentZoneId: 'starter_village',
    position: { x, y },
    facing: 'east',
    unlockedZoneIds: ['starter_village'],
    unlockedRelayStationIds: [],
    storyFlags: {},
    defeatedSpawns: {},
    spawnKillCounts: {},
  }
  return { player, worldSlice }
}

describe('WorldNavSteering flat-wall skirting and detour cache invalidation', () => {
  it('skirts +/-90 deg along a wide flat vertical wall when blocked head-on', () => {
    // Wide vertical wall spanning y=200..2200 exceeds Grid A* search margin (46*18=828px) so A* falls back to [to],
    // exercising direct head-on +/-90 deg perpendicular skirting inside stepActorMoveToward.
    const world = new WorldCollisionWorld(OPEN_WALKABILITY_PORT)
    world.rebuildZone(
      makeFlatWallZone([{ id: 'wide_vert_wall', x: 500, y: 200, width: 40, height: 2000 }]),
    )

    // Strictly cardinal east head-on block (dy === 0) must still skirt +/-90 deg in 3D ground meters (0.62 Y foreshortening).
    const posCardinal = { x: 485, y: 1200 }
    const resCardinal = stepActorMoveToward(posCardinal, { x: 600, y: 1200 }, 212, 0.05, 18, world, 14, 'vert_c')
    expect(resCardinal.arrived).toBe(false)
    expect(resCardinal.moved).toBe(true)
    expect(posCardinal.x).toBe(485)
    expect(Math.abs(posCardinal.y - 1200)).toBeGreaterThan(6)

    // With padding=14, blocked x threshold is 500 - 14 = 486. Place actor right on wall face at x=485, y=1200.
    // Slightly south-biased target (600, 1210) should prefer +90 deg (south) over -90 deg (north).
    const posSouth = { x: 485, y: 1200 }
    const resSouth = stepActorMoveToward(posSouth, { x: 600, y: 1210 }, 212, 0.05, 18, world, 14, 'vert_s')
    expect(resSouth.arrived).toBe(false)
    expect(resSouth.moved).toBe(true)
    expect(posSouth.x).toBe(485)
    expect(posSouth.y).toBeGreaterThan(1206)

    // Slightly north-biased target (600, 1190) should prefer -90 deg (north).
    const posNorth = { x: 485, y: 1200 }
    const resNorth = stepActorMoveToward(posNorth, { x: 600, y: 1190 }, 212, 0.05, 18, world, 14, 'vert_n')
    expect(resNorth.arrived).toBe(false)
    expect(resNorth.moved).toBe(true)
    expect(posNorth.x).toBe(485)
    expect(posNorth.y).toBeLessThan(1194)

    // Multi-frame vertical skirting must progress monotonically without oscillating back toward y=1200.
    const posMulti = { x: 485, y: 1200 }
    for (let tick = 0; tick < 40; tick += 1) {
      const stepRes = stepActorMoveToward(posMulti, { x: 600, y: 1200 }, 212, 0.05, 18, world, 14, 'vert_multi')
      expect(stepRes.moved).toBe(true)
    }
    expect(Math.abs(posMulti.y - 1200)).toBeGreaterThan(250)

    // Skirt all the way around an 1800px-wide wall (exceeding A* search margin) and arrive at target.
    world.rebuildZone(
      makeFlatWallZone([{ id: 'wide_vert_round', x: 500, y: 300, width: 40, height: 1800 }]),
    )
    const posRound = { x: 485, y: 1200 }
    let arrivedRound = false
    for (let tick = 0; tick < 420; tick += 1) {
      const stepRes = stepActorMoveToward(posRound, { x: 600, y: 1200 }, 212, 0.05, 18, world, 14, 'vert_round')
      if (stepRes.arrived) {
        arrivedRound = true
        break
      }
    }
    expect(arrivedRound).toBe(true)
  })

  it('skirts +/-90 deg along a wide flat horizontal wall when blocked head-on', () => {
    const world = new WorldCollisionWorld(OPEN_WALKABILITY_PORT)
    world.rebuildZone(
      makeFlatWallZone([{ id: 'wide_horiz_wall', x: 200, y: 500, width: 2000, height: 40 }]),
    )

    // Strictly cardinal south head-on block (dx === 0) must skirt +/-90 deg instead of stalling.
    const posCardinal = { x: 1200, y: 485 }
    const resCardinal = stepActorMoveToward(posCardinal, { x: 1200, y: 600 }, 212, 0.05, 18, world, 14, 'horiz_c')
    expect(resCardinal.arrived).toBe(false)
    expect(resCardinal.moved).toBe(true)
    expect(posCardinal.y).toBe(485)
    expect(Math.abs(posCardinal.x - 1200)).toBeGreaterThan(8)

    // Blocked y threshold for padding=14 is 500 - 14 = 486. Place actor at (1200, 485), target slightly east-south (1215, 600).
    const posEast = { x: 1200, y: 485 }
    const resEast = stepActorMoveToward(posEast, { x: 1215, y: 600 }, 212, 0.05, 18, world, 14, 'horiz_e')
    expect(resEast.arrived).toBe(false)
    expect(resEast.moved).toBe(true)
    expect(posEast.y).toBe(485)
    expect(posEast.x).toBeGreaterThan(1208)

    // Target slightly west-south (1185, 600) should skirt west (-X).
    const posWest = { x: 1200, y: 485 }
    const resWest = stepActorMoveToward(posWest, { x: 1185, y: 600 }, 212, 0.05, 18, world, 14, 'horiz_w')
    expect(resWest.arrived).toBe(false)
    expect(resWest.moved).toBe(true)
    expect(posWest.y).toBe(485)
    expect(posWest.x).toBeLessThan(1192)

    // Multi-frame horizontal skirting must progress monotonically without oscillating back toward x=1200.
    const posMultiH = { x: 1200, y: 485 }
    for (let tick = 0; tick < 40; tick += 1) {
      const stepRes = stepActorMoveToward(posMultiH, { x: 1200, y: 600 }, 212, 0.05, 18, world, 14, 'horiz_multi')
      expect(stepRes.moved).toBe(true)
    }
    expect(Math.abs(posMultiH.x - 1200)).toBeGreaterThan(350)
  })

  it('discards blocked single-point cached detour and reruns A* cleanly, plus supports explicit invalidate()', () => {
    const cache = new DetourWaypointCache()
    let wallActive = false
    const isPointBlocked = (x: number, y: number, pad: number) =>
      wallActive && x + pad > 200 && x - pad < 240 && y + pad > 140 && y - pad < 260
    const isSegmentClear = (a: { x: number; y: number }, b: { x: number; y: number }, pad: number) => {
      if (!wallActive) return true
      for (let i = 0; i <= 20; i += 1) {
        const t = i / 20
        if (isPointBlocked(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, pad)) return false
      }
      return true
    }

    wallActive = true
    let cursor = { x: 100, y: 200 }
    let nextWaypoint = cache.resolve('p1', 1, {
      from: cursor,
      to: { x: 300, y: 200 },
      padding: 14,
      obstacles: [],
      staticBoxes: [],
      dynamicColliders: [],
      isPointBlocked,
      isSegmentClear,
    })
    // First detour goes around y=140 or y=260 instead of returning blocked (300,200).
    expect(nextWaypoint.x === 300 && nextWaypoint.y === 200).toBe(false)

    // Advance along cached corner waypoints until cached.path narrows to single-point [to] = [{300, 200}].
    for (let hop = 0; hop < 4 && (nextWaypoint.x !== 300 || nextWaypoint.y !== 200); hop += 1) {
      cursor = nextWaypoint
      nextWaypoint = cache.resolve('p1', 1, {
        from: cursor,
        to: { x: 300, y: 200 },
        padding: 14,
        obstacles: [],
        staticBoxes: [],
        dynamicColliders: [],
        isPointBlocked,
        isSegmentClear,
      })
    }
    expect(nextWaypoint).toEqual({ x: 300, y: 200 })

    // Place a second obstacle intersecting cursor -> (300, 200) without bumping topologyRevision:
    // DetourWaypointCache.resolve must NOT bypass isSegmentClear on cached.path.length === 1;
    // it must discard the blocked single-point [to] and rerun A* cleanly.
    const isPointBlockedTwo = (x: number, y: number, pad: number) =>
      isPointBlocked(x, y, pad) || (x + pad > 268 && x - pad < 282 && y + pad > 155 && y - pad < 245)
    const isSegmentClearTwo = (a: { x: number; y: number }, b: { x: number; y: number }, pad: number) => {
      for (let i = 0; i <= 30; i += 1) {
        const t = i / 30
        if (isPointBlockedTwo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, pad)) return false
      }
      return true
    }
    expect(isSegmentClearTwo(cursor, { x: 300, y: 200 }, 14)).toBe(false)
    const rerouted = cache.resolve('p1', 1, {
      from: cursor,
      to: { x: 300, y: 200 },
      padding: 14,
      obstacles: [],
      staticBoxes: [],
      dynamicColliders: [],
      isPointBlocked: isPointBlockedTwo,
      isSegmentClear: isSegmentClearTwo,
    })
    expect(rerouted.x === 300 && rerouted.y === 200).toBe(false)
    expect(isSegmentClearTwo(cursor, rerouted, 14)).toBe(true)

    cache.invalidate('p1')
    wallActive = false
    const directAfterInvalidate = cache.resolve('p1', 1, {
      from: cursor,
      to: { x: 300, y: 200 },
      padding: 14,
      obstacles: [],
      staticBoxes: [],
      dynamicColliders: [],
      isPointBlocked,
      isSegmentClear,
    })
    expect(directAfterInvalidate).toEqual({ x: 300, y: 200 })
  })

  it('probes 0.25 and 0.125 sub-steps in clampWalkableStep near tight wall boundaries and preserves autoWalkTarget at dt <= 0', () => {
    const world = new WorldCollisionWorld(OPEN_WALKABILITY_PORT)
    world.rebuildZone(
      makeFlatWallZone([
        { id: 'block', x: 500, y: 400, width: 40, height: 400 },
        // Side corridor walls leave y in [594, 606] open with padding=14 so lateral slideAngles are blocked.
        { id: 'corridor_top', x: 400, y: 540, width: 140, height: 40 },
        { id: 'corridor_bot', x: 400, y: 620, width: 140, height: 40 },
      ]),
    )
    // Actor at x=482, y=600; padding=14 means blocked starts at x=486 (4px clearance).
    // Step target at x=502 (stepDx=20, stepDist=20 > 8):
    // full=502 (blocked), 0.5=492 (blocked), 0.25=487 (blocked), 0.125=484.5 (unblocked!).
    const clampedEighth = world.clampWalkableStep({ x: 482, y: 600 }, { x: 502, y: 600 }, 14)
    expect(clampedEighth.x).toBeCloseTo(484.5, 4)
    expect(clampedEighth.y).toBe(600)

    // At x=480 (6px clearance), target x=500 (stepDx=20): 0.5=490 (blocked), 0.25=485 (unblocked!).
    const clampedQuarter = world.clampWalkableStep({ x: 480, y: 600 }, { x: 500, y: 600 }, 14)
    expect(clampedQuarter.x).toBeCloseTo(485, 4)
    expect(clampedQuarter.y).toBe(600)

    // Zero or negative dtSeconds must NOT drop autoWalkTarget in stepPlayerManualLocomotion.
    const openWorld = new WorldCollisionWorld(OPEN_WALKABILITY_PORT)
    openWorld.rebuildZone(makeFlatWallZone([{ id: 'block', x: 500, y: 400, width: 40, height: 400 }]))
    const { player, worldSlice } = makeTestPlayer(400, 600)
    player.autoWalkTarget = { x: 470, y: 600, stopRadiusPx: 18 }
    stepPlayerManualLocomotion(player, worldSlice, openWorld, 0)
    expect(player.autoWalkTarget).toEqual({ x: 470, y: 600, stopRadiusPx: 18 })
    expect(player.isMoving).toBe(false)

    // Normal positive dtSeconds resumes walking cleanly.
    stepPlayerManualLocomotion(player, worldSlice, openWorld, 0.05)
    expect(player.autoWalkTarget).not.toBeNull()
    expect(player.isMoving).toBe(true)
    expect(player.position.x).toBeGreaterThan(400)
  })

  it('invalidates cached waypoint and retries once immediately when autoWalkTarget stalls', () => {
    const world = new WorldCollisionWorld(OPEN_WALKABILITY_PORT)
    world.rebuildZone(
      makeFlatWallZone([{ id: 'block', x: 500, y: 400, width: 40, height: 400 }]),
    )
    const { player, worldSlice } = makeTestPlayer(400, 600)
    player.autoWalkTarget = { x: 470, y: 600, stopRadiusPx: 18 }

    let invalidatedKey: string | null = null
    let resolveCalls = 0
    const origResolve = world.resolveNavigationWaypoint.bind(world)
    const origInvalidate = world.invalidateNavigationCache.bind(world)
    world.invalidateNavigationCache = (key: string) => {
      invalidatedKey = key
      origInvalidate(key)
    }
    world.resolveNavigationWaypoint = (from, to, pad, cacheKey) => {
      resolveCalls += 1
      if (resolveCalls === 1) {
        // First call returns current pos (dist=0 -> moved=false, arrived=false) simulating a stale jammed waypoint.
        return { x: from.x, y: from.y }
      }
      return origResolve(from, to, pad, cacheKey)
    }

    stepPlayerManualLocomotion(player, worldSlice, world, 0.05)
    expect(invalidatedKey).toBe(player.id)
    expect(resolveCalls).toBe(2)
    expect(player.isMoving).toBe(true)
    expect(player.autoWalkTarget).not.toBeNull()
    expect(player.position.x).toBeGreaterThan(400)
  })
})
