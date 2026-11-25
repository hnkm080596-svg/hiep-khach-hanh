// 2.5D navigation steering, 8-way compass facing, tangent skirting, and agility speed scaling.

import type { CompassDirection, WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'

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

const BASE_PLAYER_MOVE_SPEED_PX_PER_SEC = 172
const TANGENT_ANGLES_RAD = [Math.PI / 3, -Math.PI / 3, Math.PI / 2, -Math.PI / 2]

export function angleToWorldDirection(angleRad: number): CompassDirection {
  if (!Number.isFinite(angleRad)) return 'south'
  const octant = Math.round((angleRad * 4) / Math.PI)
  return OCTANT_DIRECTIONS[octant] ?? 'south'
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
  const safeDex = Math.max(10, Number.isFinite(input.dexterity) ? input.dexterity! : 10)
  const safeSpeed = Math.max(20, Number.isFinite(input.speedStat) ? input.speedStat! : 100)
  const skillMult = Math.max(
    0.25,
    Number.isFinite(input.skillMoveSpeedMultiplier) ? input.skillMoveSpeedMultiplier! : 1,
  )

  const dexLogBonus = Math.log10(safeDex / 10) * 0.22
  const speedBonus = Math.max(-0.2, (safeSpeed - 100) * 0.0025)
  const moveSpeedMultiplier = Math.min(2.4, Math.max(0.25, (1 + dexLogBonus + speedBonus) * skillMult))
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
): { readonly moved: boolean; readonly facing: CompassDirection; readonly aimAngleRad: number } {
  const len = Math.hypot(dx, dy)
  if (len <= 1e-4 || speedPxPerSec <= 0 || dtSeconds <= 0) {
    return { moved: false, facing: 'south', aimAngleRad: 0 }
  }
  const ndx = dx / len
  const ndy = dy / len
  const stepPx = speedPxPerSec * dtSeconds
  const prevX = pos.x
  const prevY = pos.y
  const next = collisionWorld.clampWalkableStep(
    pos,
    { x: prevX + ndx * stepPx, y: prevY + ndy * stepPx },
    padding,
  )
  pos.x = next.x
  pos.y = next.y
  const angle = Math.atan2(ndy, ndx)
  return {
    moved: Math.hypot(next.x - prevX, next.y - prevY) >= 0.15,
    facing: angleToWorldDirection(angle),
    aimAngleRad: angle,
  }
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
  const facing = angleToWorldDirection(angle)

  if (finalDist <= arrivalRadiusPx) {
    return { arrived: true, moved: false, facing, aimAngleRad: angle }
  }

  const stepPx = Math.min(dist > 1e-4 ? dist : finalDist, Math.max(0, speedPxPerSec) * Math.max(0, dtSeconds))
  if (stepPx <= 1e-4 || dist <= 1e-4) {
    return { arrived: false, moved: false, facing, aimAngleRad: angle }
  }

  const prevX = pos.x
  const prevY = pos.y
  let next = collisionWorld.clampWalkableStep(
    pos,
    { x: prevX + (dx / dist) * stepPx, y: prevY + (dy / dist) * stepPx },
    padding,
  )
  // Trigger tangent recovery when forward progress is less than 40% of intended step
  // so axis-sliding grazes (<1px) never trap actors in a wall oscillation loop.
  if (Math.hypot(next.x - prevX, next.y - prevY) < stepPx * 0.4 && stepPx > 0.5) {
    let bestAltDist = Math.hypot(steerTarget.x - next.x, steerTarget.y - next.y)
    for (const offset of TANGENT_ANGLES_RAD) {
      const a = angle + offset
      const alt = collisionWorld.clampWalkableStep(
        pos,
        { x: prevX + Math.cos(a) * stepPx, y: prevY + Math.sin(a) * stepPx },
        padding,
      )
      const altMoved = Math.hypot(alt.x - prevX, alt.y - prevY)
      const altRem = Math.hypot(steerTarget.x - alt.x, steerTarget.y - alt.y)
      if (altMoved >= stepPx * 0.35 && altRem < bestAltDist) {
        bestAltDist = altRem
        next = alt
      }
    }
  }
  pos.x = next.x
  pos.y = next.y
  const movedDist = Math.hypot(next.x - prevX, next.y - prevY)
  return {
    arrived: Math.hypot(target.x - pos.x, target.y - pos.y) <= arrivalRadiusPx,
    moved: movedDist >= 0.15,
    facing,
    aimAngleRad: angle,
  }
}
