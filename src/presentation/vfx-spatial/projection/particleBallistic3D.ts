// Analytical ballistic ground-bounce evaluator and 2.5D particle state projection.

import { localPointToWorld, localVectorToWorld } from '../math/spatialFrame3D'
import { EPSILON, clamp, vec3Len } from '../math/vecAndAngle'
import type {
  Camera25DProjectionConfig,
  ReadonlyLocalVec3,
  ReadonlyWorldVec3,
  ScreenPoint2D,
  SpatialBasis3D,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'
import { projectWorldToScreen, projectWorldVectorToScreen } from './camera25dProjector'
import type {
  ParticleKinematicsConfig3D,
  ParticleSimulationSpace,
  ParticleState3D,
} from './particleKinematics3D'
import { PROJECTION_PRESETS } from './projectionPresets'

export interface ProjectedParticle25D {
  readonly worldPos: WorldVec3
  readonly worldVel: WorldVec3
  readonly screenPos: ScreenPoint2D
  readonly screenVel: Vec2
  readonly screenMotionAngleRad: number
  readonly velocityForeshortening: number
  readonly normalizedAge: number
}

const DEFAULT_WORLD_GRAVITY: ReadonlyWorldVec3 = { x: 0, y: 0, z: -480 }

function solveGroundBounceAnalytical(
  p0: WorldVec3,
  v0: WorldVec3,
  ax: number,
  ay: number,
  az: number,
  tSec: number,
  groundZ: number,
  restitution: number,
  friction: number,
): { readonly worldPos: WorldVec3; readonly worldVel: WorldVec3 } {
  let remT = Math.max(0, tSec)
  let curX = p0.x
  let curY = p0.y
  let curZ = Math.max(groundZ, p0.z)
  let curVx = v0.x
  let curVy = v0.y
  let curVz = v0.z

  for (let bounce = 0; bounce < 16 && remT > EPSILON; bounce++) {
    const aQuad = 0.5 * az
    const disc = curVz * curVz - 4 * aQuad * (curZ - groundZ)
    let tHit = Infinity
    if (disc >= 0) {
      const rDescend = (-curVz - Math.sqrt(disc)) / (2 * aQuad)
      if (rDescend > 1e-6) tHit = rDescend
    }

    if (tHit > remT) {
      const h2 = 0.5 * remT * remT
      curX += curVx * remT + ax * h2
      curY += curVy * remT + ay * h2
      curZ = Math.max(groundZ, curZ + curVz * remT + az * h2)
      curVx += ax * remT
      curVy += ay * remT
      curVz += az * remT
      break
    }

    const hHit2 = 0.5 * tHit * tHit
    curX += curVx * tHit + ax * hHit2
    curY += curVy * tHit + ay * hHit2
    curZ = groundZ
    curVx = (curVx + ax * tHit) * friction
    curVy = (curVy + ay * tHit) * friction
    curVz = -(curVz + az * tHit) * restitution
    remT -= tHit

    if (curVz < 2.0) {
      curVz = 0
      const hRest2 = 0.5 * remT * remT
      curX += (curVx * remT + ax * hRest2) * friction
      curY += (curVy * remT + ay * hRest2) * friction
      curVx = (curVx + ax * remT) * friction
      curVy = (curVy + ay * remT) * friction
      break
    }
  }

  return { worldPos: { x: curX, y: curY, z: curZ }, worldVel: { x: curVx, y: curVy, z: curVz } }
}

export function evaluateBallisticParticle3DAtTime(
  emitterFrame: SpatialBasis3D,
  localOffset: ReadonlyLocalVec3,
  localInitialVelocity: ReadonlyLocalVec3,
  tSec: number,
  config: ParticleKinematicsConfig3D = {},
): { readonly worldPos: WorldVec3; readonly worldVel: WorldVec3 } {
  const p0 = localPointToWorld(emitterFrame, localOffset)
  const v0 = localVectorToWorld(emitterFrame, localInitialVelocity)
  const worldAccFromLocal = localVectorToWorld(
    emitterFrame,
    config.localAcceleration ?? { x: 0, y: 0, z: 0 },
  )
  const worldAcc = config.worldAcceleration ?? DEFAULT_WORLD_GRAVITY

  const ax = worldAccFromLocal.x + worldAcc.x
  const ay = worldAccFromLocal.y + worldAcc.y
  const az = worldAccFromLocal.z + worldAcc.z
  const groundZ = config.groundPlaneZ ?? 0
  const restitution = clamp(config.groundRestitution ?? 0.35, 0, 1)
  const friction = clamp(config.groundFriction ?? 0.7, 0, 1)

  if (config.collideWithGround && az < -EPSILON) {
    return solveGroundBounceAnalytical(p0, v0, ax, ay, az, tSec, groundZ, restitution, friction)
  }

  const halfT2 = 0.5 * tSec * tSec
  const worldPos: WorldVec3 = {
    x: p0.x + v0.x * tSec + ax * halfT2,
    y: p0.y + v0.y * tSec + ay * halfT2,
    z: p0.z + v0.z * tSec + az * halfT2,
  }
  const worldVel: WorldVec3 = {
    x: v0.x + ax * tSec,
    y: v0.y + ay * tSec,
    z: v0.z + az * tSec,
  }
  if (config.collideWithGround && worldPos.z < groundZ) {
    worldPos.z = groundZ
    if (worldVel.z < 0) worldVel.z = -worldVel.z * restitution
  }
  return { worldPos, worldVel }
}

export function projectParticleStateTo25D(
  particle: ParticleState3D,
  emitterFrame: SpatialBasis3D,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  simulationSpace: ParticleSimulationSpace = 'world',
): ProjectedParticle25D {
  const effectiveSimSpace = particle.simulationSpace ?? simulationSpace
  const worldPos =
    effectiveSimSpace === 'local'
      ? localPointToWorld(emitterFrame, particle.position)
      : { ...particle.position }
  const worldVel =
    effectiveSimSpace === 'local'
      ? localVectorToWorld(emitterFrame, particle.velocity)
      : { ...particle.velocity }

  const screenPos = projectWorldToScreen(worldPos, projection)
  const screenVel = projectWorldVectorToScreen(worldVel, projection)

  const worldSpeed = vec3Len(worldVel)
  const screenSpeed = Math.hypot(screenVel.x, screenVel.y)
  const velocityForeshortening =
    worldSpeed > EPSILON
      ? clamp(screenSpeed / (worldSpeed * projection.cameraZoom), 0, 1.5)
      : 1
  const screenMotionAngleRad =
    screenSpeed > EPSILON ? Math.atan2(screenVel.y, screenVel.x) : emitterFrame.yawRad

  return {
    worldPos,
    worldVel,
    screenPos,
    screenVel,
    screenMotionAngleRad,
    velocityForeshortening,
    normalizedAge: clamp(particle.ageSec / Math.max(EPSILON, particle.lifetimeSec), 0, 1),
  }
}
