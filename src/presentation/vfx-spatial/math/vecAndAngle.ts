// Scalar angle helpers and allocation-conscious 3D vector math primitives.

import type { ReadonlyWorldVec3, WorldVec3 } from '../types/spatialTypes'

export const EPSILON = 1e-7
const TWO_PI = Math.PI * 2

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min
  if (value > max) return max
  return value
}

// Normalizes any angle in radians into (-PI, +PI].
export function wrapAngleRad(angleRad: number): number {
  if (!Number.isFinite(angleRad)) return 0
  let a = (angleRad + Math.PI) % TWO_PI
  if (a <= 0) a += TWO_PI
  return a - Math.PI
}

export function shortestAngleDeltaRad(fromRad: number, toRad: number): number {
  return wrapAngleRad(toRad - fromRad)
}

export function lerpAngleRad(fromRad: number, toRad: number, t: number): number {
  return wrapAngleRad(fromRad + shortestAngleDeltaRad(fromRad, toRad) * t)
}

export function vec3(x = 0, y = 0, z = 0): WorldVec3 {
  return { x, y, z }
}

export function vec3Copy(a: ReadonlyWorldVec3, out: WorldVec3 = { x: 0, y: 0, z: 0 }): WorldVec3 {
  out.x = a.x
  out.y = a.y
  out.z = a.z
  return out
}

export function vec3Add(
  a: ReadonlyWorldVec3,
  b: ReadonlyWorldVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  out.x = a.x + b.x
  out.y = a.y + b.y
  out.z = a.z + b.z
  return out
}

export function vec3Sub(
  a: ReadonlyWorldVec3,
  b: ReadonlyWorldVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  out.x = a.x - b.x
  out.y = a.y - b.y
  out.z = a.z - b.z
  return out
}

export function vec3Scale(
  a: ReadonlyWorldVec3,
  s: number,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  out.x = a.x * s
  out.y = a.y * s
  out.z = a.z * s
  return out
}

export function vec3ScaleAndAdd(
  a: ReadonlyWorldVec3,
  b: ReadonlyWorldVec3,
  scaleB: number,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  out.x = a.x + b.x * scaleB
  out.y = a.y + b.y * scaleB
  out.z = a.z + b.z * scaleB
  return out
}

export function vec3Dot(a: ReadonlyWorldVec3, b: ReadonlyWorldVec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

export function vec3Cross(
  a: ReadonlyWorldVec3,
  b: ReadonlyWorldVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const ax = a.x
  const ay = a.y
  const az = a.z
  const bx = b.x
  const by = b.y
  const bz = b.z
  out.x = ay * bz - az * by
  out.y = az * bx - ax * bz
  out.z = ax * by - ay * bx
  return out
}

export function vec3LenSq(a: ReadonlyWorldVec3): number {
  return a.x * a.x + a.y * a.y + a.z * a.z
}

export function vec3Len(a: ReadonlyWorldVec3): number {
  return Math.hypot(a.x, a.y, a.z)
}

export function vec3Distance(a: ReadonlyWorldVec3, b: ReadonlyWorldVec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

export function vec3Normalize(
  a: ReadonlyWorldVec3,
  fallback: ReadonlyWorldVec3 = { x: 1, y: 0, z: 0 },
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const len = Math.hypot(a.x, a.y, a.z)
  if (len <= EPSILON) {
    out.x = fallback.x
    out.y = fallback.y
    out.z = fallback.z
    return out
  }
  const inv = 1 / len
  out.x = a.x * inv
  out.y = a.y * inv
  out.z = a.z * inv
  return out
}

export function vec3Lerp(
  a: ReadonlyWorldVec3,
  b: ReadonlyWorldVec3,
  t: number,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  out.x = a.x + (b.x - a.x) * t
  out.y = a.y + (b.y - a.y) * t
  out.z = a.z + (b.z - a.z) * t
  return out
}

// Rotates a 3D vector around a unit axis using Rodrigues' rotation formula.
export function vec3RotateAxisAngle(
  v: ReadonlyWorldVec3,
  unitAxis: ReadonlyWorldVec3,
  angleRad: number,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const c = Math.cos(angleRad)
  const s = Math.sin(angleRad)
  const oneMinusC = 1 - c
  const dot = v.x * unitAxis.x + v.y * unitAxis.y + v.z * unitAxis.z

  const cx = unitAxis.y * v.z - unitAxis.z * v.y
  const cy = unitAxis.z * v.x - unitAxis.x * v.z
  const cz = unitAxis.x * v.y - unitAxis.y * v.x

  const vx = v.x
  const vy = v.y
  const vz = v.z

  out.x = vx * c + cx * s + unitAxis.x * dot * oneMinusC
  out.y = vy * c + cy * s + unitAxis.y * dot * oneMinusC
  out.z = vz * c + cz * s + unitAxis.z * dot * oneMinusC
  return out
}
