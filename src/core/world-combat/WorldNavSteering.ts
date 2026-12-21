// 2.5D navigation steering, 8-way compass facing, tangent skirting, and agility speed scaling.

import type { CombatSkillDef } from '../contracts/combat'
import type { WorldSlice } from '../contracts/saveSlices'
import {
  computeGroundDistanceMeters,
  DEFAULT_WORLD_PX_PER_METER,
  resolveStandoffPointFromTarget,
  WORLD_25D_GROUND_Y_RATIO,
  type CompassDirection,
  type WorldPoint,
} from '../foundation/spatial25d'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import {
  metersToPx46,
  px46ToMeters,
  resolveZonePxPerMeter,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from './spatial/worldCombatMeters'

const OCTANT_DIRECTIONS: Readonly<Record<number, CompassDirection>> = {
  0: 'east',
  1: 'south-east',
  2: 'south',
  3: 'south-west',
  4: 'west',
  [-4]: 'west',
  [-3]: 'north-west',
  [-2]: 'north',
  [-1]: 'north-east',
}

const COMPASS_CENTER_ANGLE_RAD: Readonly<Record<CompassDirection, number>> = {
  east: 0,
  'south-east': Math.PI * 0.25,
  south: Math.PI * 0.5,
  'south-west': Math.PI * 0.75,
  west: Math.PI,
  'north-west': -Math.PI * 0.75,
  north: -Math.PI * 0.5,
  'north-east': -Math.PI * 0.25,
}

const BASE_PLAYER_MOVE_SPEED_PX_PER_SEC = 212
export const WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC = 160
export const ENEMY_WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC = 90
const FORWARD_TANGENT_ANGLES_RAD = [Math.PI / 3, -Math.PI / 3] as const
const PERP_SKIRT_ANGLES_RAD = [Math.PI / 2, -Math.PI / 2] as const
const MAX_PERP_SKIRT_LOCKS = 64

interface ActivePerpSkirtLock {
  readonly topologyRevision: number
  readonly targetX: number
  readonly targetY: number
  lastX: number
  lastY: number
  readonly blockedWorldAngleRad: number
  readonly skirtWorldAngleRad: number
}

const perpSkirtLocksByWorld = new WeakMap<WorldCollisionWorld, Map<string, ActivePerpSkirtLock>>()

function getPerpSkirtMap(collisionWorld: WorldCollisionWorld): Map<string, ActivePerpSkirtLock> {
  let map = perpSkirtLocksByWorld.get(collisionWorld)
  if (!map) {
    map = new Map<string, ActivePerpSkirtLock>()
    perpSkirtLocksByWorld.set(collisionWorld, map)
  }
  return map
}

/** Classify locomotion clip strictly by actual movement speed rather than combat stance state. */
export function resolveLocomotionPoseFromSpeed(
  actualSpeedPxPerSec: number,
  thresholdPxPerSec = WALK_TO_RUN_SPEED_THRESHOLD_PX_PER_SEC,
): 'walk' | 'run' {
  return actualSpeedPxPerSec >= thresholdPxPerSec ? 'run' : 'walk'
}

export function compassDirectionToAngleRad(direction: CompassDirection): number {
  return COMPASS_CENTER_ANGLE_RAD[direction] ?? Math.PI * 0.5
}

export function angleToWorldDirection(angleRad: number): CompassDirection {
  if (!Number.isFinite(angleRad)) return 'south'
  const octant = Math.round((angleRad * 4) / Math.PI)
  return OCTANT_DIRECTIONS[octant] ?? 'south'
}

function wrapAnglePi(rad: number): number {
  let a = rad
  while (a <= -Math.PI) a += Math.PI * 2
  while (a > Math.PI) a -= Math.PI * 2
  return a
}

/** Apply angular deadband hysteresis around 22.5 deg octant boundaries to prevent facing chatter. */
export function resolveStableCompassDirection(
  angleRad: number,
  currentFacing?: CompassDirection,
  deadbandRad = 0.09,
): CompassDirection {
  if (!Number.isFinite(angleRad)) return currentFacing ?? 'south'
  if (currentFacing) {
    const center = COMPASS_CENTER_ANGLE_RAD[currentFacing]
    if (Math.abs(wrapAnglePi(angleRad - center)) <= Math.PI / 8 + deadbandRad) {
      return currentFacing
    }
  }
  return angleToWorldDirection(angleRad)
}

export function velocityToCompassDirection(
  dx: number,
  dy: number,
  fallback: CompassDirection = 'south',
): CompassDirection {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return fallback
  if (dx * dx + dy * dy < 1e-6) return fallback
  return angleToWorldDirection(Math.atan2(dy, dx))
}

export interface PlayerAgilityMoveProfile {
  readonly moveSpeedMultiplier: number
  readonly moveSpeedPxPerSec: number
  readonly agilityNormalizedRatio: number
}

export function computePlayerAgilityMoveProfile(input: {
  readonly dexterity?: number
  readonly speedStat?: number
  readonly skillMoveSpeedMultiplier?: number
}): PlayerAgilityMoveProfile {
  const hasExplicitMult =
    typeof input.skillMoveSpeedMultiplier === 'number' && Number.isFinite(input.skillMoveSpeedMultiplier)
  let rawMult: number
  if (hasExplicitMult) {
    // V3 UnitStatAssembler already folds shenFa, mount, and speed modifiers into moveSpeedMultiplier once.
    rawMult = input.skillMoveSpeedMultiplier!
  } else {
    const safeDex = Math.max(10, Number.isFinite(input.dexterity) ? input.dexterity! : 10)
    rawMult = 1 + Math.min(0.35, safeDex / 3000)
  }
  const moveSpeedMultiplier = Math.min(2.4, Math.max(0.25, rawMult))
  const agilityNormalizedRatio = Math.min(1, Math.max(0, (moveSpeedMultiplier - 1) / 1.4))
  return {
    moveSpeedMultiplier,
    moveSpeedPxPerSec: Math.round(BASE_PLAYER_MOVE_SPEED_PX_PER_SEC * moveSpeedMultiplier),
    agilityNormalizedRatio,
  }
}

export function stepActorMoveVector(
  pos: { x: number; y: number },
  dx: number,
  dy: number,
  speedPxPerSec: number,
  dtSeconds: number,
  collisionWorld: WorldCollisionWorld,
  padding = 14,
  currentFacing?: CompassDirection,
): { readonly moved: boolean; readonly facing: CompassDirection; readonly aimAngleRad: number } {
  const len = Math.hypot(dx, dy)
  if (len <= 1e-4 || speedPxPerSec <= 0 || dtSeconds <= 0) {
    return { moved: false, facing: currentFacing ?? 'south', aimAngleRad: 0 }
  }
  const dirWx = dx / len
  const dirWz = dy / len
  const zonePx = collisionWorld.getZonePxPerMeter()
  const distM = px46ToMeters(speedPxPerSec * dtSeconds)
  const stepDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, distM, zonePx)
  const prevX = pos.x
  const prevY = pos.y
  const next = collisionWorld.clampWalkableStep(
    pos,
    { x: prevX + stepDelta.dxPx, y: prevY + stepDelta.dyPx },
    padding,
  )
  pos.x = next.x
  pos.y = next.y
  const angle = Math.atan2(stepDelta.dyPx, stepDelta.dxPx)
  return {
    moved: Math.hypot(next.x - prevX, next.y - prevY) >= 0.08,
    facing: resolveStableCompassDirection(angle, currentFacing),
    aimAngleRad: angle,
  }
}

function tryContinueLockedPerpSkirt(input: {
  readonly cacheKey: string
  readonly pos: WorldPoint
  readonly prevX: number
  readonly prevY: number
  readonly steerTarget: WorldPoint
  readonly stepM: number
  readonly zonePx: number
  readonly padding: number
  readonly collisionWorld: WorldCollisionWorld
}): WorldPoint | null {
  const { cacheKey, pos, prevX, prevY, steerTarget, stepM, zonePx, padding, collisionWorld } = input
  const skirtMap = getPerpSkirtMap(collisionWorld)
  const lock = skirtMap.get(cacheKey)
  if (!lock) return null
  const sameRev = lock.topologyRevision === collisionWorld.getTopologyRevision()
  const sameTarget = Math.hypot(steerTarget.x - lock.targetX, steerTarget.y - lock.targetY) <= 20
  const contiguousPos = Math.hypot(prevX - lock.lastX, prevY - lock.lastY) <= 2
  const probeM = Math.max(stepM, px46ToMeters(8))
  const probeDelta = worldDirToLogicalDeltaPx(
    Math.cos(lock.blockedWorldAngleRad),
    Math.sin(lock.blockedWorldAngleRad),
    probeM,
    zonePx,
  )
  const wallCleared = !collisionWorld.isPointBlocked(
    prevX + probeDelta.dxPx,
    prevY + probeDelta.dyPx,
    padding,
  )
  if (!sameRev || !sameTarget || !contiguousPos || wallCleared) {
    skirtMap.delete(cacheKey)
    return null
  }
  const skirtDelta = worldDirToLogicalDeltaPx(
    Math.cos(lock.skirtWorldAngleRad),
    Math.sin(lock.skirtWorldAngleRad),
    stepM,
    zonePx,
  )
  const alt = collisionWorld.clampWalkableStep(
    pos,
    { x: prevX + skirtDelta.dxPx, y: prevY + skirtDelta.dyPx },
    padding,
  )
  if (worldGroundDistanceMeters({ x: prevX, y: prevY }, alt, zonePx) >= stepM * 0.25) {
    lock.lastX = alt.x
    lock.lastY = alt.y
    return alt
  }
  skirtMap.delete(cacheKey)
  return null
}

function tryForwardTangentRecovery(input: {
  readonly pos: WorldPoint
  readonly prevX: number
  readonly prevY: number
  readonly initialNext: WorldPoint
  readonly steerTarget: WorldPoint
  readonly worldAngleRad: number
  readonly stepM: number
  readonly zonePx: number
  readonly padding: number
  readonly collisionWorld: WorldCollisionWorld
}): WorldPoint {
  const { pos, prevX, prevY, steerTarget, worldAngleRad, stepM, zonePx, padding, collisionWorld } = input
  let next = input.initialNext
  let bestAltDistM = worldGroundDistanceMeters(next, steerTarget, zonePx)
  const prevPt = { x: prevX, y: prevY }
  for (const offset of FORWARD_TANGENT_ANGLES_RAD) {
    const a = worldAngleRad + offset
    const delta = worldDirToLogicalDeltaPx(Math.cos(a), Math.sin(a), stepM, zonePx)
    const alt = collisionWorld.clampWalkableStep(
      pos,
      { x: prevX + delta.dxPx, y: prevY + delta.dyPx },
      padding,
    )
    const altMovedM = worldGroundDistanceMeters(prevPt, alt, zonePx)
    const altRemM = worldGroundDistanceMeters(alt, steerTarget, zonePx)
    if (altMovedM >= stepM * 0.35 && altRemM < bestAltDistM) {
      bestAltDistM = altRemM
      next = alt
    }
  }
  return next
}

function tryPerpSkirtRecovery(input: {
  readonly cacheKey: string
  readonly pos: WorldPoint
  readonly prevX: number
  readonly prevY: number
  readonly currentNext: WorldPoint
  readonly steerTarget: WorldPoint
  readonly worldAngleRad: number
  readonly stepM: number
  readonly zonePx: number
  readonly padding: number
  readonly collisionWorld: WorldCollisionWorld
}): WorldPoint {
  const { cacheKey, pos, prevX, prevY, steerTarget, worldAngleRad, stepM, zonePx, padding, collisionWorld } = input
  let next = input.currentNext
  let bestPerpDistM = Number.POSITIVE_INFINITY
  let bestWorldAngleRad: number | null = null
  const prevPt = { x: prevX, y: prevY }
  for (const offset of PERP_SKIRT_ANGLES_RAD) {
    const a = worldAngleRad + offset
    const delta = worldDirToLogicalDeltaPx(Math.cos(a), Math.sin(a), stepM, zonePx)
    const alt = collisionWorld.clampWalkableStep(
      pos,
      { x: prevX + delta.dxPx, y: prevY + delta.dyPx },
      padding,
    )
    const altMovedM = worldGroundDistanceMeters(prevPt, alt, zonePx)
    const altRemM = worldGroundDistanceMeters(alt, steerTarget, zonePx)
    if (altMovedM >= stepM * 0.25 && altRemM < bestPerpDistM) {
      bestPerpDistM = altRemM
      bestWorldAngleRad = a
      next = alt
    }
  }
  if (bestWorldAngleRad !== null) {
    const skirtMap = getPerpSkirtMap(collisionWorld)
    if (!skirtMap.has(cacheKey)) {
      while (skirtMap.size >= MAX_PERP_SKIRT_LOCKS) {
        const oldest = skirtMap.keys().next().value
        if (oldest === undefined) break
        skirtMap.delete(oldest)
      }
    }
    skirtMap.set(cacheKey, {
      topologyRevision: collisionWorld.getTopologyRevision(),
      targetX: steerTarget.x,
      targetY: steerTarget.y,
      lastX: next.x,
      lastY: next.y,
      blockedWorldAngleRad: worldAngleRad,
      skirtWorldAngleRad: bestWorldAngleRad,
    })
  }
  return next
}

function resolveTangentRecoveryStep(input: {
  readonly cacheKey: string
  readonly pos: WorldPoint
  readonly prevX: number
  readonly prevY: number
  readonly initialNext: WorldPoint
  readonly steerTarget: WorldPoint
  readonly worldAngleRad: number
  readonly stepM: number
  readonly zonePx: number
  readonly padding: number
  readonly collisionWorld: WorldCollisionWorld
}): WorldPoint {
  const { prevX, prevY, initialNext, stepM, zonePx } = input
  if (stepM <= 1e-3) return initialNext
  const locked = tryContinueLockedPerpSkirt(input)
  if (locked) return locked

  const prevPt = { x: prevX, y: prevY }
  if (worldGroundDistanceMeters(prevPt, initialNext, zonePx) >= stepM * 0.4) {
    return initialNext
  }

  // Trigger forward tangent recovery (+/-60 deg in 3D ground space) when progress is < 40% of intended step.
  const next = tryForwardTangentRecovery(input)
  if (worldGroundDistanceMeters(prevPt, next, zonePx) < stepM * 0.25) {
    return tryPerpSkirtRecovery({ ...input, currentNext: next })
  }
  return next
}

export function stepActorMoveToward(
  pos: { x: number; y: number },
  target: WorldPoint,
  speedPxPerSec: number,
  dtSeconds: number,
  arrivalRadiusPx: number,
  collisionWorld: WorldCollisionWorld,
  padding = 14,
  cacheKey = 'default',
  currentFacing?: CompassDirection,
): {
  readonly arrived: boolean
  readonly moved: boolean
  readonly facing: CompassDirection
  readonly aimAngleRad: number
} {
  const steerTarget = collisionWorld.resolveNavigationWaypoint(pos, target, padding, cacheKey)
  const finalDist = Math.hypot(target.x - pos.x, target.y - pos.y)
  const dx = steerTarget.x - pos.x
  const dy = steerTarget.y - pos.y
  const dist = Math.hypot(dx, dy)
  const angle = dist > 1e-4 ? Math.atan2(dy, dx) : 0
  const facing = dist > 1e-4 ? resolveStableCompassDirection(angle, currentFacing) : (currentFacing ?? 'south')

  if (finalDist <= arrivalRadiusPx) {
    return { arrived: true, moved: false, facing, aimAngleRad: angle }
  }

  const zonePx = collisionWorld.getZonePxPerMeter()
  const deltaM = worldGroundDeltaMeters(dx, dy, zonePx)
  const maxStepM = px46ToMeters(Math.max(0, speedPxPerSec) * Math.max(0, dtSeconds))
  const stepM = Math.min(deltaM.distM > 1e-5 ? deltaM.distM : px46ToMeters(finalDist), maxStepM)
  if (stepM <= 1e-5 || deltaM.distM <= 1e-5) {
    return { arrived: false, moved: false, facing, aimAngleRad: angle }
  }

  const prevX = pos.x
  const prevY = pos.y
  const worldAngleRad = Math.atan2(deltaM.dwz, deltaM.dwx)
  const directDelta = worldDirToLogicalDeltaPx(
    deltaM.dwx / deltaM.distM,
    deltaM.dwz / deltaM.distM,
    stepM,
    zonePx,
  )
  const directNext = collisionWorld.clampWalkableStep(
    pos,
    { x: prevX + directDelta.dxPx, y: prevY + directDelta.dyPx },
    padding,
  )
  const next = resolveTangentRecoveryStep({
    cacheKey,
    pos,
    prevX,
    prevY,
    initialNext: directNext,
    steerTarget,
    worldAngleRad,
    stepM,
    zonePx,
    padding,
    collisionWorld,
  })
  pos.x = next.x
  pos.y = next.y
  const movedM = worldGroundDistanceMeters({ x: prevX, y: prevY }, next, zonePx)
  const minMovedM = Math.min(px46ToMeters(0.15), stepM * 0.25)
  return {
    arrived: Math.hypot(target.x - pos.x, target.y - pos.y) <= arrivalRadiusPx,
    moved: movedM >= minMovedM,
    facing,
    aimAngleRad: angle,
  }
}

export function isWithinMeleeEngageStandoff(
  playerPos: WorldPoint,
  targetPos: WorldPoint,
  skill: CombatSkillDef,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
  toleranceM = 0.05,
): boolean {
  const distM = worldGroundDistanceMeters(playerPos, targetPos, pxPerMeter)
  if (skill.meleeContactStandoffM !== undefined) {
    return distM <= skill.meleeContactStandoffM + toleranceM
  }
  return distM <= px46ToMeters(skill.engageRangePx)
}

export function resolveMeleeEngageTargetPoint(
  playerPos: WorldPoint,
  targetPos: WorldPoint,
  skill: CombatSkillDef,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
  factor = 0.96,
): { readonly point: WorldPoint; readonly arrivalRadiusPx: number } {
  const safePx = resolveZonePxPerMeter(pxPerMeter)
  const targetStandoffM = skill.meleeContactStandoffM ?? px46ToMeters(skill.engageRangePx)
  const marginM = 8 / (safePx * WORLD_25D_GROUND_Y_RATIO)
  const aimStandoffM = Math.max(0.5, targetStandoffM * factor - marginM)
  return {
    point: resolveStandoffPointFromTarget(playerPos, targetPos, aimStandoffM, safePx),
    arrivalRadiusPx: 4,
  }
}

export function findNearestEnemyWithinMeleeGapClose<TActor extends WorldSpatialActor>(
  playerPos: WorldPoint,
  enemies: readonly TActor[],
  skill: CombatSkillDef,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
): TActor | null {
  const maxM = skill.meleeGapCloseRangeM ?? (skill.meleeContactStandoffM !== undefined ? skill.meleeContactStandoffM + 0.5 : 3.0)
  let best: TActor | null = null
  let bestDistM = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) continue
    const dM = computeGroundDistanceMeters(playerPos, enemy.position, pxPerMeter)
    if (dM <= maxM && dM < bestDistM) {
      bestDistM = dM
      best = enemy
    }
  }
  return best
}

export function applyMeleeContactStandoffAssist(input: {
  readonly player: WorldSpatialActor
  readonly target: WorldSpatialActor | null
  readonly skill: CombatSkillDef
  readonly comboEntryMode?: 'chained' | 'from_stance'
  readonly collisionWorld: WorldCollisionWorld
  readonly worldSlice: WorldSlice
  readonly pxPerMeter?: number
}): void {
  const { player, target, skill, comboEntryMode, collisionWorld, worldSlice } = input
  if (skill.meleeContactStandoffM === undefined || !target) return
  const pxPerMeter = input.pxPerMeter ?? DEFAULT_WORLD_PX_PER_METER
  const standoffM = skill.meleeContactStandoffM
  const maxGapM = skill.meleeGapCloseRangeM ?? 2.8
  const distM = computeGroundDistanceMeters(player.position, target.position, pxPerMeter)
  if (distM > maxGapM) return

  let moved = false
  if (distM > standoffM + 0.04) {
    const dest = resolveStandoffPointFromTarget(player.position, target.position, standoffM, pxPerMeter)
    const stepDistM = worldGroundDistanceMeters(player.position, dest, pxPerMeter)
    const stepAngle = Math.atan2(dest.y - player.position.y, dest.x - player.position.x)
    const sweep = collisionWorld.sweepDashStrike(
      player.position,
      stepAngle,
      metersToPx46(stepDistM),
      0,
      true,
      [],
      14,
      pxPerMeter,
    )
    player.position.x = sweep.destination.x
    player.position.y = sweep.destination.y
    moved = true
  } else if (comboEntryMode !== 'chained' && distM < Math.min(1.55, standoffM - 0.35)) {
    const dest = resolveStandoffPointFromTarget(player.position, target.position, Math.min(standoffM, 1.92), pxPerMeter)
    const next = collisionWorld.isPointBlocked(dest.x, dest.y, 14)
      ? collisionWorld.clampWalkableStep(player.position, dest, 14)
      : dest
    player.position.x = next.x
    player.position.y = next.y
    moved = true
  }
  if (!moved) return
  const aim = Math.atan2(target.position.y - player.position.y, target.position.x - player.position.x)
  player.aimAngleRad = aim
  player.facing = angleToWorldDirection(aim)
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
  worldSlice.facing = player.facing
}
