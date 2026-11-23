// Unit quaternion operations for 3D orientation and spatial frame rotation.

import type { Quat, ReadonlyQuat, ReadonlyWorldVec3, WorldVec3 } from '../types/spatialTypes'
import { EPSILON, clamp, vec3Dot } from './vecAndAngle'

function quatIdentity(out: Quat = { x: 0, y: 0, z: 0, w: 1 }): Quat {
  out.x = 0
  out.y = 0
  out.z = 0
  out.w = 1
  return out
}

export function quatFromAxisAngle(
  unitAxis: ReadonlyWorldVec3,
  angleRad: number,
  out: Quat = { x: 0, y: 0, z: 0, w: 1 },
): Quat {
  const half = angleRad * 0.5
  const s = Math.sin(half)
  out.x = unitAxis.x * s
  out.y = unitAxis.y * s
  out.z = unitAxis.z * s
  out.w = Math.cos(half)
  return out
}

// Intrinsic Z-Y-X quaternion (positive pitch tilts local +X toward +Z_w).
export function quatFromYawPitchRoll(
  yawRad: number,
  pitchRad = 0,
  rollRad = 0,
  out: Quat = { x: 0, y: 0, z: 0, w: 1 },
): Quat {
  const halfYaw = yawRad * 0.5
  const halfPitch = -pitchRad * 0.5
  const halfRoll = rollRad * 0.5

  const cy = Math.cos(halfYaw)
  const sy = Math.sin(halfYaw)
  const cp = Math.cos(halfPitch)
  const sp = Math.sin(halfPitch)
  const cr = Math.cos(halfRoll)
  const sr = Math.sin(halfRoll)

  out.x = sr * cp * cy - cr * sp * sy
  out.y = cr * sp * cy + sr * cp * sy
  out.z = cr * cp * sy - sr * sp * cy
  out.w = cr * cp * cy + sr * sp * sy
  return out
}

export function quatFromUnitVectors(
  fromUnit: ReadonlyWorldVec3,
  toUnit: ReadonlyWorldVec3,
  out: Quat = { x: 0, y: 0, z: 0, w: 1 },
): Quat {
  const r = vec3Dot(fromUnit, toUnit) + 1
  if (r < EPSILON) {
    if (Math.abs(fromUnit.x) > Math.abs(fromUnit.z)) {
      out.x = -fromUnit.y
      out.y = fromUnit.x
      out.z = 0
      out.w = 0
    } else {
      out.x = 0
      out.y = -fromUnit.z
      out.z = fromUnit.y
      out.w = 0
    }
  } else {
    out.x = fromUnit.y * toUnit.z - fromUnit.z * toUnit.y
    out.y = fromUnit.z * toUnit.x - fromUnit.x * toUnit.z
    out.z = fromUnit.x * toUnit.y - fromUnit.y * toUnit.x
    out.w = r
  }
  const len = Math.hypot(out.x, out.y, out.z, out.w)
  if (len > EPSILON) {
    const inv = 1 / len
    out.x *= inv
    out.y *= inv
    out.z *= inv
    out.w *= inv
  } else {
    quatIdentity(out)
  }
  return out
}

export function quatMultiply(
  a: ReadonlyQuat,
  b: ReadonlyQuat,
  out: Quat = { x: 0, y: 0, z: 0, w: 1 },
): Quat {
  const ax = a.x
  const ay = a.y
  const az = a.z
  const aw = a.w
  const bx = b.x
  const by = b.y
  const bz = b.z
  const bw = b.w

  out.x = ax * bw + aw * bx + ay * bz - az * by
  out.y = ay * bw + aw * by + az * bx - ax * bz
  out.z = az * bw + aw * bz + ax * by - ay * bx
  out.w = aw * bw - ax * bx - ay * by - az * bz
  return out
}

export function quatRotateVec3(
  q: ReadonlyQuat,
  v: ReadonlyWorldVec3,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const vx = v.x
  const vy = v.y
  const vz = v.z
  const qx = q.x
  const qy = q.y
  const qz = q.z
  const qw = q.w

  const tx = 2 * (qy * vz - qz * vy)
  const ty = 2 * (qz * vx - qx * vz)
  const tz = 2 * (qx * vy - qy * vx)

  out.x = vx + qw * tx + (qy * tz - qz * ty)
  out.y = vy + qw * ty + (qz * tx - qx * tz)
  out.z = vz + qw * tz + (qx * ty - qy * tx)
  return out
}

export function quatSlerp(
  a: ReadonlyQuat,
  b: ReadonlyQuat,
  t: number,
  out: Quat = { x: 0, y: 0, z: 0, w: 1 },
): Quat {
  let bx = b.x
  let by = b.y
  let bz = b.z
  let bw = b.w
  let cosOmega = a.x * bx + a.y * by + a.z * bz + a.w * bw

  if (cosOmega < 0) {
    cosOmega = -cosOmega
    bx = -bx
    by = -by
    bz = -bz
    bw = -bw
  }

  let scale0: number
  let scale1: number
  if (1 - cosOmega > 1e-6) {
    const omega = Math.acos(clamp(cosOmega, -1, 1))
    const sinOmega = Math.sin(omega)
    scale0 = Math.sin((1 - t) * omega) / sinOmega
    scale1 = Math.sin(t * omega) / sinOmega
  } else {
    scale0 = 1 - t
    scale1 = t
  }

  out.x = scale0 * a.x + scale1 * bx
  out.y = scale0 * a.y + scale1 * by
  out.z = scale0 * a.z + scale1 * bz
  out.w = scale0 * a.w + scale1 * bw
  return out
}
