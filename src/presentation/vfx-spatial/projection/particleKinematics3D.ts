// 3D particle kinematics stepping local thrusts and invariant world gravity.

import { tryWorldPointToLocal, tryWorldVectorToLocal } from '../math/spatialFrameInverse'
import { localPointToWorld, localVectorToWorld } from '../math/spatialFrame3D'
import { EPSILON, clamp, vec3RotateAxisAngle } from '../math/vecAndAngle'
import type {
  LocalVec3,
  ReadonlyLocalVec3,
  ReadonlyWorldVec3,
  SpatialBasis3D,
  WorldVec3,
} from '../types/spatialTypes'

export type ParticleSimulationSpace = 'world' | 'local'
export type SingularEmitterFramePolicy = 'throw' | 'world_space_fallback'

export interface ParticleKinematicsConfig3D {
  readonly simulationSpace?: ParticleSimulationSpace
  readonly onSingularEmitterFrame?: SingularEmitterFramePolicy
  readonly localAcceleration?: ReadonlyLocalVec3
  readonly localVortexAngularSpeedRad?: number
  readonly worldAcceleration?: ReadonlyWorldVec3
  readonly linearDrag?: number
  readonly collideWithGround?: boolean
  readonly groundPlaneZ?: number
  readonly groundRestitution?: number
  readonly groundFriction?: number
}

export interface ParticleState3D {
  position: WorldVec3
  velocity: WorldVec3
  ageSec: number
  lifetimeSec: number
  scale: number
  bounceCount: number
  simulationSpace?: ParticleSimulationSpace
}

export type TryStepParticleResult3D =
  | {
      readonly ok: true
      readonly particle: ParticleState3D
      readonly fellBackToWorldSpace: boolean
      readonly determinant?: number
    }
  | {
      readonly ok: false
      readonly reason: 'singular_emitter_frame' | 'non_finite_input'
      readonly determinant: number
      readonly particle: ParticleState3D
    }

const DEFAULT_WORLD_GRAVITY: ReadonlyWorldVec3 = { x: 0, y: 0, z: -480 }
const _scratchLocalAcc: LocalVec3 = { x: 0, y: 0, z: 0 }
const _scratchLocalAccFromWorld: LocalVec3 = { x: 0, y: 0, z: 0 }
const _scratchWorldPos: WorldVec3 = { x: 0, y: 0, z: 0 }
const _scratchWorldVel: WorldVec3 = { x: 0, y: 0, z: 0 }
const _scratchAccFromLocal: WorldVec3 = { x: 0, y: 0, z: 0 }
const _scratchRelVec: WorldVec3 = { x: 0, y: 0, z: 0 }
const _scratchRotatedRel: WorldVec3 = { x: 0, y: 0, z: 0 }

export function spawnParticle3D(
  emitterFrame: SpatialBasis3D,
  localOffset: ReadonlyLocalVec3,
  localInitialVelocity: ReadonlyLocalVec3,
  lifetimeSec = 1.0,
  scale = 1.0,
  simulationSpace: ParticleSimulationSpace = 'world',
): ParticleState3D {
  if (simulationSpace === 'local') {
    return {
      position: { x: localOffset.x, y: localOffset.y, z: localOffset.z },
      velocity: {
        x: localInitialVelocity.x,
        y: localInitialVelocity.y,
        z: localInitialVelocity.z,
      },
      ageSec: 0,
      lifetimeSec: Math.max(EPSILON, lifetimeSec),
      scale,
      bounceCount: 0,
      simulationSpace: 'local',
    }
  }

  return {
    position: localPointToWorld(emitterFrame, localOffset),
    velocity: localVectorToWorld(emitterFrame, localInitialVelocity),
    ageSec: 0,
    lifetimeSec: Math.max(EPSILON, lifetimeSec),
    scale,
    bounceCount: 0,
    simulationSpace: 'world',
  }
}

function stepLocalSpaceParticle(
  particle: ParticleState3D,
  dtSec: number,
  emitterFrame: SpatialBasis3D,
  config: ParticleKinematicsConfig3D,
): void {
  const vortexSpeed = (config.localVortexAngularSpeedRad ?? 0) * emitterFrame.chirality
  const drag = Math.max(0, config.linearDrag ?? 0)
  const groundZ = config.groundPlaneZ ?? 0
  const restitution = clamp(config.groundRestitution ?? 0.35, 0, 1)
  const friction = clamp(config.groundFriction ?? 0.7, 0, 1)

  const ax = _scratchLocalAcc.x + _scratchLocalAccFromWorld.x
  const ay = _scratchLocalAcc.y + _scratchLocalAccFromWorld.y
  const az = _scratchLocalAcc.z + _scratchLocalAccFromWorld.z

  if (Math.abs(vortexSpeed) > EPSILON) {
    const dTheta = vortexSpeed * dtSec
    const c = Math.cos(dTheta)
    const s = Math.sin(dTheta)
    const py = particle.position.y
    const pz = particle.position.z
    particle.position.y = py * c - pz * s
    particle.position.z = py * s + pz * c
    const vy = particle.velocity.y
    const vz = particle.velocity.z
    particle.velocity.y = vy * c - vz * s
    particle.velocity.z = vy * s + vz * c
  }

  const damping = drag > 0 ? Math.exp(-drag * dtSec) : 1
  particle.velocity.x = (particle.velocity.x + ax * dtSec) * damping
  particle.velocity.y = (particle.velocity.y + ay * dtSec) * damping
  particle.velocity.z = (particle.velocity.z + az * dtSec) * damping
  particle.position.x += particle.velocity.x * dtSec
  particle.position.y += particle.velocity.y * dtSec
  particle.position.z += particle.velocity.z * dtSec

  if (config.collideWithGround) {
    localPointToWorld(emitterFrame, particle.position, _scratchWorldPos)
    if (_scratchWorldPos.z < groundZ) {
      _scratchWorldPos.z = groundZ
      localVectorToWorld(emitterFrame, particle.velocity, _scratchWorldVel)
      if (_scratchWorldVel.z < 0) {
        _scratchWorldVel.z = -_scratchWorldVel.z * restitution
        _scratchWorldVel.x *= friction
        _scratchWorldVel.y *= friction
        particle.bounceCount += 1
      }
      tryWorldPointToLocal(emitterFrame, _scratchWorldPos, particle.position)
      tryWorldVectorToLocal(emitterFrame, _scratchWorldVel, particle.velocity)
    }
  }

  particle.ageSec += dtSec
}

export function stepParticleKinematics3D(
  particle: ParticleState3D,
  dtSec: number,
  emitterFrame: SpatialBasis3D,
  config: ParticleKinematicsConfig3D = {},
): ParticleState3D {
  if (!Number.isFinite(dtSec)) {
    throw new RangeError(`stepParticleKinematics3D: non-finite dtSec (${dtSec}).`)
  }
  if (dtSec <= 0) return particle

  const simSpace = particle.simulationSpace ?? config.simulationSpace ?? 'world'
  _scratchLocalAcc.x = config.localAcceleration?.x ?? 0
  _scratchLocalAcc.y = config.localAcceleration?.y ?? 0
  _scratchLocalAcc.z = config.localAcceleration?.z ?? 0
  const worldAcc = config.worldAcceleration ?? DEFAULT_WORLD_GRAVITY
  const drag = Math.max(0, config.linearDrag ?? 0)
  const vortexSpeed = (config.localVortexAngularSpeedRad ?? 0) * emitterFrame.chirality
  const groundZ = config.groundPlaneZ ?? 0
  const restitution = clamp(config.groundRestitution ?? 0.35, 0, 1)
  const friction = clamp(config.groundFriction ?? 0.7, 0, 1)

  if (simSpace === 'local') {
    const invAccRes = tryWorldVectorToLocal(emitterFrame, worldAcc, _scratchLocalAccFromWorld)
    if (invAccRes.ok) {
      stepLocalSpaceParticle(particle, dtSec, emitterFrame, config)
      return particle
    }
    if ((config.onSingularEmitterFrame ?? 'throw') === 'throw') {
      throw new RangeError('stepParticleKinematics3D: singular emitterFrame in local mode.')
    }
    localPointToWorld(emitterFrame, particle.position, _scratchWorldPos)
    localVectorToWorld(emitterFrame, particle.velocity, _scratchWorldVel)
    particle.position.x = _scratchWorldPos.x
    particle.position.y = _scratchWorldPos.y
    particle.position.z = _scratchWorldPos.z
    particle.velocity.x = _scratchWorldVel.x
    particle.velocity.y = _scratchWorldVel.y
    particle.velocity.z = _scratchWorldVel.z
    particle.simulationSpace = 'world'
  }

  localVectorToWorld(emitterFrame, _scratchLocalAcc, _scratchAccFromLocal)
  const totalAx = _scratchAccFromLocal.x + worldAcc.x
  const totalAy = _scratchAccFromLocal.y + worldAcc.y
  const totalAz = _scratchAccFromLocal.z + worldAcc.z

  if (Math.abs(vortexSpeed) > EPSILON) {
    const dTheta = vortexSpeed * dtSec
    _scratchRelVec.x = particle.position.x - emitterFrame.origin.x
    _scratchRelVec.y = particle.position.y - emitterFrame.origin.y
    _scratchRelVec.z = particle.position.z - emitterFrame.origin.z
    vec3RotateAxisAngle(_scratchRelVec, emitterFrame.forward, dTheta, _scratchRotatedRel)
    particle.position.x = emitterFrame.origin.x + _scratchRotatedRel.x
    particle.position.y = emitterFrame.origin.y + _scratchRotatedRel.y
    particle.position.z = emitterFrame.origin.z + _scratchRotatedRel.z
    vec3RotateAxisAngle(particle.velocity, emitterFrame.forward, dTheta, particle.velocity)
  }

  const damping = drag > 0 ? Math.exp(-drag * dtSec) : 1
  particle.velocity.x = (particle.velocity.x + totalAx * dtSec) * damping
  particle.velocity.y = (particle.velocity.y + totalAy * dtSec) * damping
  particle.velocity.z = (particle.velocity.z + totalAz * dtSec) * damping
  particle.position.x += particle.velocity.x * dtSec
  particle.position.y += particle.velocity.y * dtSec
  particle.position.z += particle.velocity.z * dtSec

  if (config.collideWithGround && particle.position.z < groundZ) {
    particle.position.z = groundZ
    if (particle.velocity.z < 0) {
      particle.velocity.z = -particle.velocity.z * restitution
      particle.velocity.x *= friction
      particle.velocity.y *= friction
      particle.bounceCount += 1
    }
  }

  particle.ageSec += dtSec
  return particle
}

function areParticleInputsFinite(particle: ParticleState3D, dtSec: number): boolean {
  return (
    Number.isFinite(dtSec) &&
    Number.isFinite(particle.position.x) &&
    Number.isFinite(particle.position.y) &&
    Number.isFinite(particle.position.z) &&
    Number.isFinite(particle.velocity.x) &&
    Number.isFinite(particle.velocity.y) &&
    Number.isFinite(particle.velocity.z)
  )
}

export function tryStepParticleKinematics3D(
  particle: ParticleState3D,
  dtSec: number,
  emitterFrame: SpatialBasis3D,
  config: ParticleKinematicsConfig3D = {},
): TryStepParticleResult3D {
  if (!areParticleInputsFinite(particle, dtSec)) {
    return { ok: false, reason: 'non_finite_input', determinant: NaN, particle }
  }
  if (dtSec <= 0) {
    return { ok: true, particle, fellBackToWorldSpace: false }
  }

  const effectiveSimSpace = particle.simulationSpace ?? config.simulationSpace ?? 'world'
  const worldAcc = config.worldAcceleration ?? DEFAULT_WORLD_GRAVITY
  if (effectiveSimSpace === 'local') {
    const invAccRes = tryWorldVectorToLocal(emitterFrame, worldAcc, _scratchLocalAccFromWorld)
    if (!invAccRes.ok && (config.onSingularEmitterFrame ?? 'throw') === 'throw') {
      const reason = !Number.isFinite(invAccRes.determinant)
        ? 'non_finite_input'
        : 'singular_emitter_frame'
      return { ok: false, reason, determinant: invAccRes.determinant, particle }
    }
  }

  stepParticleKinematics3D(particle, dtSec, emitterFrame, config)
  return {
    ok: true,
    particle,
    fellBackToWorldSpace: effectiveSimSpace === 'local' && particle.simulationSpace === 'world',
  }
}
