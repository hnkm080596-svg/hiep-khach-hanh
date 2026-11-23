// Inverse and cofactor normal transforms for SpatialBasis3D with singularity checks.

import type {
  LocalVec3,
  ReadonlyLocalVec3,
  ReadonlyWorldVec3,
  SpatialBasis3D,
  WorldVec3,
} from '../types/spatialTypes'
import { vec3Cross, vec3Dot } from './vecAndAngle'

export type SpatialFrameInvertibilityStatus = 'invertible' | 'near_singular' | 'singular'

export interface SpatialFrameInvertibilityReport {
  readonly status: SpatialFrameInvertibilityStatus
  readonly isInvertible: boolean
  readonly determinant: number
  readonly volumeRatio: number
  readonly columnNorms: LocalVec3
}

export interface SpatialFrameInverseResult<T> {
  readonly ok: boolean
  readonly status: SpatialFrameInvertibilityStatus
  readonly determinant: number
  readonly volumeRatio: number
  readonly value: T | null
}

function computeFrameCofactorSystem(frame: SpatialBasis3D): {
  readonly gX: WorldVec3
  readonly gY: WorldVec3
  readonly gZ: WorldVec3
  readonly det: number
  readonly invDet: number | null
  readonly volumeRatio: number
  readonly columnNorms: LocalVec3
  readonly status: SpatialFrameInvertibilityStatus
} {
  const cX: WorldVec3 = {
    x: frame.forward.x * frame.scale.x,
    y: frame.forward.y * frame.scale.x,
    z: frame.forward.z * frame.scale.x,
  }
  const cY: WorldVec3 = {
    x: frame.right.x * frame.scale.y,
    y: frame.right.y * frame.scale.y,
    z: frame.right.z * frame.scale.y,
  }
  const cZ: WorldVec3 = {
    x: frame.up.x * frame.scale.z,
    y: frame.up.y * frame.scale.z,
    z: frame.up.z * frame.scale.z,
  }
  const nx = Math.hypot(cX.x, cX.y, cX.z)
  const ny = Math.hypot(cY.x, cY.y, cY.z)
  const nz = Math.hypot(cZ.x, cZ.y, cZ.z)
  const gX = vec3Cross(cY, cZ)
  const gY = vec3Cross(cZ, cX)
  const gZ = vec3Cross(cX, cY)
  const det = vec3Dot(cX, gX)
  const normProd = nx * ny * nz
  const volumeRatio = normProd > 1e-150 ? Math.min(1, Math.abs(det) / normProd) : 0
  const nMin = Math.min(nx, ny, nz)
  const nMax = Math.max(nx, ny, nz)

  const isSingular =
    !Number.isFinite(det) ||
    !Number.isFinite(nMax) ||
    nMin <= 1e-15 ||
    Math.abs(det) <= 1e-150 ||
    volumeRatio <= 1e-11
  const isNearSingular = !isSingular && (volumeRatio <= 1e-3 || nMax / nMin >= 1e4)
  const status: SpatialFrameInvertibilityStatus = isSingular
    ? 'singular'
    : isNearSingular
      ? 'near_singular'
      : 'invertible'
  const invDet = isSingular ? null : 1 / det

  return {
    gX,
    gY,
    gZ,
    det,
    invDet,
    volumeRatio,
    columnNorms: { x: nx, y: ny, z: nz },
    status,
  }
}

export function inspectSpatialFrameInvertibility(
  frame: SpatialBasis3D,
): SpatialFrameInvertibilityReport {
  const { det, volumeRatio, columnNorms, status } = computeFrameCofactorSystem(frame)
  return {
    status,
    isInvertible: status !== 'singular',
    determinant: det,
    volumeRatio,
    columnNorms,
  }
}

function tryLocalNormalToWorld(
  frame: SpatialBasis3D,
  localNormal: ReadonlyLocalVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): SpatialFrameInverseResult<WorldVec3> {
  const { gX, gY, gZ, det, invDet, volumeRatio, status } = computeFrameCofactorSystem(frame)
  if (invDet === null) {
    return { ok: false, status: 'singular', determinant: det, volumeRatio, value: null }
  }
  const raw: WorldVec3 = {
    x: (gX.x * localNormal.x + gY.x * localNormal.y + gZ.x * localNormal.z) * invDet,
    y: (gX.y * localNormal.x + gY.y * localNormal.y + gZ.y * localNormal.z) * invDet,
    z: (gX.z * localNormal.x + gY.z * localNormal.y + gZ.z * localNormal.z) * invDet,
  }
  const rawLen = Math.hypot(raw.x, raw.y, raw.z)
  if (rawLen <= 1e-30) {
    return { ok: false, status: 'singular', determinant: det, volumeRatio, value: null }
  }
  out.x = raw.x / rawLen
  out.y = raw.y / rawLen
  out.z = raw.z / rawLen
  return { ok: true, status, determinant: det, volumeRatio, value: out }
}

export function localNormalToWorld(
  frame: SpatialBasis3D,
  localNormal: ReadonlyLocalVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const res = tryLocalNormalToWorld(frame, localNormal, out)
  if (!res.ok || !res.value) {
    throw new RangeError(
      `Singular SpatialBasis3D or zero normal in localNormalToWorld (det=${res.determinant})`,
    )
  }
  return res.value
}

export function tryWorldPointToLocal(
  frame: SpatialBasis3D,
  worldPoint: ReadonlyWorldVec3,
  out: LocalVec3 = { x: 0, y: 0, z: 0 },
): SpatialFrameInverseResult<LocalVec3> {
  const { gX, gY, gZ, det, invDet, volumeRatio, status } = computeFrameCofactorSystem(frame)
  if (invDet === null) {
    return { ok: false, status: 'singular', determinant: det, volumeRatio, value: null }
  }
  const dx = worldPoint.x - frame.origin.x
  const dy = worldPoint.y - frame.origin.y
  const dz = worldPoint.z - frame.origin.z

  out.x = (dx * gX.x + dy * gX.y + dz * gX.z) * invDet
  out.y = (dx * gY.x + dy * gY.y + dz * gY.z) * invDet
  out.z = (dx * gZ.x + dy * gZ.y + dz * gZ.z) * invDet
  return { ok: true, status, determinant: det, volumeRatio, value: out }
}

export function worldPointToLocal(
  frame: SpatialBasis3D,
  worldPoint: ReadonlyWorldVec3,
  out: LocalVec3 = { x: 0, y: 0, z: 0 },
): LocalVec3 {
  const res = tryWorldPointToLocal(frame, worldPoint, out)
  if (!res.ok || !res.value) {
    throw new RangeError(`Singular SpatialBasis3D in worldPointToLocal (det=${res.determinant})`)
  }
  return res.value
}

export function tryWorldVectorToLocal(
  frame: SpatialBasis3D,
  worldVec: ReadonlyWorldVec3,
  out: LocalVec3 = { x: 0, y: 0, z: 0 },
): SpatialFrameInverseResult<LocalVec3> {
  const { gX, gY, gZ, det, invDet, volumeRatio, status } = computeFrameCofactorSystem(frame)
  if (invDet === null) {
    return { ok: false, status: 'singular', determinant: det, volumeRatio, value: null }
  }
  out.x = (worldVec.x * gX.x + worldVec.y * gX.y + worldVec.z * gX.z) * invDet
  out.y = (worldVec.x * gY.x + worldVec.y * gY.y + worldVec.z * gY.z) * invDet
  out.z = (worldVec.x * gZ.x + worldVec.y * gZ.y + worldVec.z * gZ.z) * invDet
  return { ok: true, status, determinant: det, volumeRatio, value: out }
}

export function worldVectorToLocal(
  frame: SpatialBasis3D,
  worldVec: ReadonlyWorldVec3,
  out: LocalVec3 = { x: 0, y: 0, z: 0 },
): LocalVec3 {
  const res = tryWorldVectorToLocal(frame, worldVec, out)
  if (!res.ok || !res.value) {
    throw new RangeError(`Singular SpatialBasis3D in worldVectorToLocal (det=${res.determinant})`)
  }
  return res.value
}
