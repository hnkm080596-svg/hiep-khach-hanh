// 3D spatial frame construction, lateral sagittal reflection, and hierarchy composition.

import type {
  ChiralitySign,
  LocalVec3,
  OctantIndex,
  ReadonlyLocalVec3,
  ReadonlyWorldVec3,
  SpatialBasis3D,
  WorldVec3,
} from '../types/spatialTypes'
import { quatFromYawPitchRoll, quatRotateVec3 } from './quaternion'
import { EPSILON, vec3Cross, vec3Dot, wrapAngleRad } from './vecAndAngle'

// World yaw in radians per octant 0..7 matching COMPASS_DIRECTIONS.
export const OCTANT_WORLD_YAW_RAD: readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
] = [
  Math.PI * 0.5,
  Math.PI * 0.25,
  0,
  -Math.PI * 0.25,
  -Math.PI * 0.5,
  -Math.PI * 0.75,
  Math.PI,
  Math.PI * 0.75,
]

export function octantIndexToWorldYawRad(octant: OctantIndex): number {
  return OCTANT_WORLD_YAW_RAD[octant]
}

export interface CreateSpatialFrameOptions {
  readonly origin?: ReadonlyWorldVec3
  readonly yawRad?: number
  readonly pitchRad?: number
  readonly rollRad?: number
  readonly scale?: Partial<ReadonlyLocalVec3> | number
  readonly chirality?: ChiralitySign
}

function resolveFrameScale(scale?: Partial<ReadonlyLocalVec3> | number): LocalVec3 {
  if (typeof scale === 'number') {
    return { x: scale, y: scale, z: scale }
  }
  return {
    x: scale?.x ?? 1,
    y: scale?.y ?? 1,
    z: scale?.z ?? 1,
  }
}

export function createSpatialFrame3D(options: CreateSpatialFrameOptions = {}): SpatialBasis3D {
  const origin: WorldVec3 = {
    x: options.origin?.x ?? 0,
    y: options.origin?.y ?? 0,
    z: options.origin?.z ?? 0,
  }
  const yawRad = wrapAngleRad(options.yawRad ?? 0)
  const pitchRad = options.pitchRad ?? 0
  const rollRad = options.rollRad ?? 0
  const chirality: ChiralitySign = options.chirality === -1 ? -1 : 1
  const scale = resolveFrameScale(options.scale)

  const q = quatFromYawPitchRoll(yawRad, pitchRad, rollRad * chirality)
  const forward = quatRotateVec3(q, { x: 1, y: 0, z: 0 })
  const right = quatRotateVec3(q, { x: 0, y: chirality, z: 0 })
  const up = quatRotateVec3(q, { x: 0, y: 0, z: 1 })

  return {
    origin,
    forward,
    right,
    up,
    scale,
    chirality,
    yawRad,
    pitchRad,
    rollRad,
  }
}

export function createSpatialFrameFromAim3D(
  origin: ReadonlyWorldVec3,
  target: ReadonlyWorldVec3,
  rollRad = 0,
  chirality: ChiralitySign = 1,
  scale: Partial<ReadonlyLocalVec3> | number = 1,
): SpatialBasis3D {
  const dx = target.x - origin.x
  const dy = target.y - origin.y
  const dz = target.z - origin.z
  const groundDist = Math.hypot(dx, dy)
  const yawRad = groundDist > EPSILON ? Math.atan2(dy, dx) : 0
  const pitchRad = groundDist > EPSILON || Math.abs(dz) > EPSILON ? Math.atan2(dz, groundDist) : 0

  return createSpatialFrame3D({
    origin,
    yawRad,
    pitchRad,
    rollRad,
    chirality,
    scale,
  })
}

export function reflectSpatialFrameLateral(frame: SpatialBasis3D): SpatialBasis3D {
  const isOrthogonal =
    Math.abs(vec3Dot(frame.forward, frame.right)) < 1e-6 &&
    Math.abs(vec3Dot(frame.forward, frame.up)) < 1e-6 &&
    Math.abs(vec3Dot(frame.right, frame.up)) < 1e-6

  if (isOrthogonal) {
    return createSpatialFrame3D({
      origin: frame.origin,
      yawRad: frame.yawRad,
      pitchRad: frame.pitchRad,
      rollRad: frame.rollRad,
      scale: frame.scale,
      chirality: frame.chirality === 1 ? -1 : 1,
    })
  }

  return {
    origin: { ...frame.origin },
    forward: { ...frame.forward },
    right: {
      x: -frame.right.x,
      y: -frame.right.y,
      z: -frame.right.z,
    },
    up: { ...frame.up },
    scale: { ...frame.scale },
    chirality: frame.chirality === 1 ? -1 : 1,
    yawRad: frame.yawRad,
    pitchRad: frame.pitchRad,
    rollRad: -frame.rollRad,
  }
}

export function localPointToWorld(
  frame: SpatialBasis3D,
  localPoint: ReadonlyLocalVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const lx = localPoint.x * frame.scale.x
  const ly = localPoint.y * frame.scale.y
  const lz = localPoint.z * frame.scale.z

  out.x = frame.origin.x + frame.forward.x * lx + frame.right.x * ly + frame.up.x * lz
  out.y = frame.origin.y + frame.forward.y * lx + frame.right.y * ly + frame.up.y * lz
  out.z = frame.origin.z + frame.forward.z * lx + frame.right.z * ly + frame.up.z * lz
  return out
}

export function localVectorToWorld(
  frame: SpatialBasis3D,
  localVec: ReadonlyLocalVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const lx = localVec.x * frame.scale.x
  const ly = localVec.y * frame.scale.y
  const lz = localVec.z * frame.scale.z

  out.x = frame.forward.x * lx + frame.right.x * ly + frame.up.x * lz
  out.y = frame.forward.y * lx + frame.right.y * ly + frame.up.y * lz
  out.z = frame.forward.z * lx + frame.right.z * ly + frame.up.z * lz
  return out
}

function normalizeColumn(col: WorldVec3, norm: number, fallback: WorldVec3): WorldVec3 {
  if (norm > 1e-150) {
    return { x: col.x / norm, y: col.y / norm, z: col.z / norm }
  }
  return { ...fallback }
}

function resolveComposedChirality(
  det: number,
  parentChirality: ChiralitySign,
  childChirality: ChiralitySign,
): ChiralitySign {
  if (det < -1e-150) return -1
  if (det > 1e-150) return 1
  return parentChirality * childChirality < 0 ? -1 : 1
}

export function composeSpatialFrames(
  parentFrame: SpatialBasis3D,
  childLocalFrame: SpatialBasis3D,
): SpatialBasis3D {
  const worldOrigin = localPointToWorld(parentFrame, childLocalFrame.origin)

  const colX = localVectorToWorld(parentFrame, {
    x: childLocalFrame.forward.x * childLocalFrame.scale.x,
    y: childLocalFrame.forward.y * childLocalFrame.scale.x,
    z: childLocalFrame.forward.z * childLocalFrame.scale.x,
  })
  const colY = localVectorToWorld(parentFrame, {
    x: childLocalFrame.right.x * childLocalFrame.scale.y,
    y: childLocalFrame.right.y * childLocalFrame.scale.y,
    z: childLocalFrame.right.z * childLocalFrame.scale.y,
  })
  const colZ = localVectorToWorld(parentFrame, {
    x: childLocalFrame.up.x * childLocalFrame.scale.z,
    y: childLocalFrame.up.y * childLocalFrame.scale.z,
    z: childLocalFrame.up.z * childLocalFrame.scale.z,
  })

  const sx = Math.hypot(colX.x, colX.y, colX.z)
  const sy = Math.hypot(colY.x, colY.y, colY.z)
  const sz = Math.hypot(colZ.x, colZ.y, colZ.z)

  const forward = normalizeColumn(colX, sx, { x: 1, y: 0, z: 0 })
  const right = normalizeColumn(colY, sy, { x: 0, y: 1, z: 0 })
  const up = normalizeColumn(colZ, sz, { x: 0, y: 0, z: 1 })

  const composedDet = vec3Dot(colX, vec3Cross(colY, colZ))
  const composedChirality = resolveComposedChirality(
    composedDet,
    parentFrame.chirality,
    childLocalFrame.chirality,
  )

  const yawRad = Math.atan2(forward.y, forward.x)
  const pitchRad = Math.atan2(forward.z, Math.hypot(forward.x, forward.y))
  const unrolledQ = quatFromYawPitchRoll(yawRad, pitchRad, 0)
  const unrolledRight = quatRotateVec3(unrolledQ, { x: 0, y: 1, z: 0 })
  const unrolledUp = quatRotateVec3(unrolledQ, { x: 0, y: 0, z: 1 })
  const properRight: WorldVec3 = {
    x: right.x * composedChirality,
    y: right.y * composedChirality,
    z: right.z * composedChirality,
  }
  const effectiveRoll = Math.atan2(
    vec3Dot(properRight, unrolledUp),
    vec3Dot(properRight, unrolledRight),
  )
  const rollRad = wrapAngleRad(effectiveRoll * composedChirality)

  return {
    origin: worldOrigin,
    forward,
    right,
    up,
    scale: { x: sx, y: sy, z: sz },
    chirality: composedChirality,
    yawRad,
    pitchRad,
    rollRad,
  }
}
