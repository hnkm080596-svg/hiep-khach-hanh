// Cumulative 3D arc-length LUT and constant-speed reparameterization.

import { EPSILON, clamp, vec3Distance } from '../math/vecAndAngle'
import type { SpatialBasis3D, WorldVec3 } from '../types/spatialTypes'
import { evaluateWorldCurve3D, type LocalCurve3DSpec } from './curve3DEval'

export interface CurveArcLengthLUT {
  readonly sampleCount: number
  readonly cumulativeLengths: Float32Array
  readonly totalLength: number
}

export function buildCurveArcLengthLUT(
  spec: LocalCurve3DSpec,
  frame: SpatialBasis3D,
  sampleCount = 64,
): CurveArcLengthLUT {
  const count = Math.max(2, Math.floor(sampleCount))
  const cumulativeLengths = new Float32Array(count)
  cumulativeLengths[0] = 0

  const prev: WorldVec3 = { x: 0, y: 0, z: 0 }
  const curr: WorldVec3 = { x: 0, y: 0, z: 0 }
  const dummyDeriv: WorldVec3 = { x: 0, y: 0, z: 0 }

  evaluateWorldCurve3D(spec, frame, 0, prev, dummyDeriv)
  let total = 0

  for (let i = 1; i < count; i++) {
    const u = i / (count - 1)
    evaluateWorldCurve3D(spec, frame, u, curr, dummyDeriv)
    total += vec3Distance(prev, curr)
    cumulativeLengths[i] = total
    prev.x = curr.x
    prev.y = curr.y
    prev.z = curr.z
  }

  return { sampleCount: count, cumulativeLengths, totalLength: total }
}

function mapDistanceToParameterU(lut: CurveArcLengthLUT, targetDistance: number): number {
  const total = lut.totalLength
  if (total <= EPSILON || targetDistance <= 0) return 0
  if (targetDistance >= total) return 1

  const arr = lut.cumulativeLengths
  let low = 0
  let high = lut.sampleCount - 1

  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if ((arr[mid] ?? 0) <= targetDistance) {
      low = mid
    } else {
      high = mid
    }
  }

  const segStart = arr[low] ?? 0
  const segEnd = arr[high] ?? total
  const segLen = segEnd - segStart
  const frac = segLen > EPSILON ? (targetDistance - segStart) / segLen : 0
  return (low + frac) / (lut.sampleCount - 1)
}

export function mapArcFractionToParameterU(lut: CurveArcLengthLUT, arcFraction: number): number {
  return mapDistanceToParameterU(lut, clamp(arcFraction, 0, 1) * lut.totalLength)
}
