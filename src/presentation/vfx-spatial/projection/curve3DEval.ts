// 3D parametric curve evaluation and world-space affine equivariance helpers.

import { localPointToWorld, localVectorToWorld } from '../math/spatialFrame3D'
import { EPSILON, clamp, vec3Distance } from '../math/vecAndAngle'
import type {
  LocalVec3,
  ReadonlyLocalVec3,
  SpatialBasis3D,
  WorldVec3,
} from '../types/spatialTypes'

export interface Line3DCurveSpec {
  readonly kind: 'line3d'
  readonly start: ReadonlyLocalVec3
  readonly end: ReadonlyLocalVec3
}

export interface QuadraticBezier3DCurveSpec {
  readonly kind: 'quadratic_bezier3d'
  readonly p0: ReadonlyLocalVec3
  readonly p1: ReadonlyLocalVec3
  readonly p2: ReadonlyLocalVec3
}

export interface CubicBezier3DCurveSpec {
  readonly kind: 'cubic_bezier3d'
  readonly p0: ReadonlyLocalVec3
  readonly p1: ReadonlyLocalVec3
  readonly p2: ReadonlyLocalVec3
  readonly p3: ReadonlyLocalVec3
}

export interface CatmullRomSpline3DCurveSpec {
  readonly kind: 'catmull_rom_spline3d'
  readonly points: readonly ReadonlyLocalVec3[]
  readonly tension?: number
  readonly parameterization?: 'centripetal' | 'chordal' | 'uniform'
}

export interface SlashArc3DCurveSpec {
  readonly kind: 'slash_arc3d'
  readonly center?: ReadonlyLocalVec3
  readonly radiusForward: number
  readonly radiusLateral?: number
  readonly startAngleRad: number
  readonly sweepAngleRad: number
  readonly midApexZ?: number
}

export interface HelixSpiral3DCurveSpec {
  readonly kind: 'helix_spiral3d'
  readonly startX?: number
  readonly lengthX: number
  readonly startRadius: number
  readonly endRadius?: number
  readonly turns: number
  readonly phaseRad?: number
  readonly startZ?: number
  readonly endZ?: number
  readonly midArchZ?: number
}

export interface ParabolicBallistic3DCurveSpec {
  readonly kind: 'parabolic_ballistic3d'
  readonly start: ReadonlyLocalVec3
  readonly end: ReadonlyLocalVec3
  readonly apexHeightZ: number
}

export type LocalCurve3DSpec =
  | Line3DCurveSpec
  | QuadraticBezier3DCurveSpec
  | CubicBezier3DCurveSpec
  | CatmullRomSpline3DCurveSpec
  | SlashArc3DCurveSpec
  | HelixSpiral3DCurveSpec
  | ParabolicBallistic3DCurveSpec

export interface EvaluatedCurveSample3D {
  readonly position: LocalVec3
  readonly derivative: LocalVec3
}

function evalLine3D(
  spec: Line3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const { start, end } = spec
  outPos.x = start.x + (end.x - start.x) * u
  outPos.y = start.y + (end.y - start.y) * u
  outPos.z = start.z + (end.z - start.z) * u
  outDeriv.x = end.x - start.x
  outDeriv.y = end.y - start.y
  outDeriv.z = end.z - start.z
  return { position: outPos, derivative: outDeriv }
}

function evalQuadBezier3D(
  spec: QuadraticBezier3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const { p0, p1, p2 } = spec
  const inv = 1 - u
  const b0 = inv * inv
  const b1 = 2 * inv * u
  const b2 = u * u
  outPos.x = b0 * p0.x + b1 * p1.x + b2 * p2.x
  outPos.y = b0 * p0.y + b1 * p1.y + b2 * p2.y
  outPos.z = b0 * p0.z + b1 * p1.z + b2 * p2.z

  const d0 = 2 * inv
  const d1 = 2 * u
  outDeriv.x = d0 * (p1.x - p0.x) + d1 * (p2.x - p1.x)
  outDeriv.y = d0 * (p1.y - p0.y) + d1 * (p2.y - p1.y)
  outDeriv.z = d0 * (p1.z - p0.z) + d1 * (p2.z - p1.z)
  return { position: outPos, derivative: outDeriv }
}

function evalCubicBezier3D(
  spec: CubicBezier3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const { p0, p1, p2, p3 } = spec
  const inv = 1 - u
  const inv2 = inv * inv
  const u2 = u * u
  const b0 = inv2 * inv
  const b1 = 3 * inv2 * u
  const b2 = 3 * inv * u2
  const b3 = u2 * u

  outPos.x = b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x
  outPos.y = b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y
  outPos.z = b0 * p0.z + b1 * p1.z + b2 * p2.z + b3 * p3.z

  const d0 = 3 * inv2
  const d1 = 6 * inv * u
  const d2 = 3 * u2
  outDeriv.x = d0 * (p1.x - p0.x) + d1 * (p2.x - p1.x) + d2 * (p3.x - p2.x)
  outDeriv.y = d0 * (p1.y - p0.y) + d1 * (p2.y - p1.y) + d2 * (p3.y - p2.y)
  outDeriv.z = d0 * (p1.z - p0.z) + d1 * (p2.z - p1.z) + d2 * (p3.z - p2.z)
  return { position: outPos, derivative: outDeriv }
}

function computeCatmullTangents(
  p0: ReadonlyLocalVec3,
  p1: ReadonlyLocalVec3,
  p2: ReadonlyLocalVec3,
  p3: ReadonlyLocalVec3,
  tension: number,
  paramMode: 'centripetal' | 'chordal' | 'uniform',
): { readonly m1: LocalVec3; readonly m2: LocalVec3 } {
  if (paramMode === 'uniform') {
    return {
      m1: {
        x: tension * (p2.x - p0.x),
        y: tension * (p2.y - p0.y),
        z: tension * (p2.z - p0.z),
      },
      m2: {
        x: tension * (p3.x - p1.x),
        y: tension * (p3.y - p1.y),
        z: tension * (p3.z - p1.z),
      },
    }
  }
  const alpha = paramMode === 'centripetal' ? 0.5 : 1.0
  const d01 = Math.max(EPSILON, Math.pow(vec3Distance(p0, p1), alpha))
  const d12 = Math.max(EPSILON, Math.pow(vec3Distance(p1, p2), alpha))
  const d23 = Math.max(EPSILON, Math.pow(vec3Distance(p2, p3), alpha))
  const scaleT = tension * 2.0

  return {
    m1: {
      x: scaleT * d12 * ((p1.x - p0.x) / d01 - (p2.x - p0.x) / (d01 + d12) + (p2.x - p1.x) / d12),
      y: scaleT * d12 * ((p1.y - p0.y) / d01 - (p2.y - p0.y) / (d01 + d12) + (p2.y - p1.y) / d12),
      z: scaleT * d12 * ((p1.z - p0.z) / d01 - (p2.z - p0.z) / (d01 + d12) + (p2.z - p1.z) / d12),
    },
    m2: {
      x: scaleT * d12 * ((p2.x - p1.x) / d12 - (p3.x - p1.x) / (d12 + d23) + (p3.x - p2.x) / d23),
      y: scaleT * d12 * ((p2.y - p1.y) / d12 - (p3.y - p1.y) / (d12 + d23) + (p3.y - p2.y) / d23),
      z: scaleT * d12 * ((p2.z - p1.z) / d12 - (p3.z - p1.z) / (d12 + d23) + (p3.z - p2.z) / d23),
    },
  }
}

function evalCatmullRom3D(
  spec: CatmullRomSpline3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const pts = spec.points
  const n = pts.length
  const firstPt = pts[0]
  if (!firstPt) {
    outPos.x = 0
    outPos.y = 0
    outPos.z = 0
    outDeriv.x = 1
    outDeriv.y = 0
    outDeriv.z = 0
    return { position: outPos, derivative: outDeriv }
  }
  if (n === 1) {
    outPos.x = firstPt.x
    outPos.y = firstPt.y
    outPos.z = firstPt.z
    outDeriv.x = 1
    outDeriv.y = 0
    outDeriv.z = 0
    return { position: outPos, derivative: outDeriv }
  }

  const segCount = n - 1
  const scaled = u * segCount
  const segIdx = Math.min(segCount - 1, Math.floor(scaled))
  const t = scaled - segIdx
  const t2 = t * t
  const t3 = t2 * t

  const p0 = pts[Math.max(0, segIdx - 1)] ?? firstPt
  const p1 = pts[segIdx] ?? firstPt
  const p2 = pts[Math.min(n - 1, segIdx + 1)] ?? firstPt
  const p3 = pts[Math.min(n - 1, segIdx + 2)] ?? firstPt
  const { m1, m2 } = computeCatmullTangents(
    p0,
    p1,
    p2,
    p3,
    spec.tension ?? 0.5,
    spec.parameterization ?? 'centripetal',
  )

  const h00 = 2 * t3 - 3 * t2 + 1
  const h10 = t3 - 2 * t2 + t
  const h01 = -2 * t3 + 3 * t2
  const h11 = t3 - t2
  outPos.x = h00 * p1.x + h10 * m1.x + h01 * p2.x + h11 * m2.x
  outPos.y = h00 * p1.y + h10 * m1.y + h01 * p2.y + h11 * m2.y
  outPos.z = h00 * p1.z + h10 * m1.z + h01 * p2.z + h11 * m2.z

  const dh00 = (6 * t2 - 6 * t) * segCount
  const dh10 = (3 * t2 - 4 * t + 1) * segCount
  const dh01 = (-6 * t2 + 6 * t) * segCount
  const dh11 = (3 * t2 - 2 * t) * segCount
  outDeriv.x = dh00 * p1.x + dh10 * m1.x + dh01 * p2.x + dh11 * m2.x
  outDeriv.y = dh00 * p1.y + dh10 * m1.y + dh01 * p2.y + dh11 * m2.y
  outDeriv.z = dh00 * p1.z + dh10 * m1.z + dh01 * p2.z + dh11 * m2.z
  return { position: outPos, derivative: outDeriv }
}

function evalSlashArc3D(
  spec: SlashArc3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const cx = spec.center?.x ?? 0
  const cy = spec.center?.y ?? 0
  const cz = spec.center?.z ?? 0
  const rx = spec.radiusForward
  const ry = spec.radiusLateral ?? spec.radiusForward
  const angle = spec.startAngleRad + spec.sweepAngleRad * u
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const midApexZ = spec.midApexZ ?? 0

  outPos.x = cx + rx * c
  outPos.y = cy + ry * s
  outPos.z = cz + midApexZ * 4 * u * (1 - u)
  outDeriv.x = -rx * s * spec.sweepAngleRad
  outDeriv.y = ry * c * spec.sweepAngleRad
  outDeriv.z = midApexZ * 4 * (1 - 2 * u)
  return { position: outPos, derivative: outDeriv }
}

function evalHelixSpiral3D(
  spec: HelixSpiral3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const startX = spec.startX ?? 0
  const r0 = spec.startRadius
  const r1 = spec.endRadius ?? spec.startRadius
  const radius = r0 + (r1 - r0) * u
  const dRadius = r1 - r0
  const omega = spec.turns * Math.PI * 2
  const phase = (spec.phaseRad ?? 0) + omega * u
  const c = Math.cos(phase)
  const s = Math.sin(phase)
  const z0 = spec.startZ ?? 0
  const z1 = spec.endZ ?? z0
  const midArchZ = spec.midArchZ ?? 0

  outPos.x = startX + spec.lengthX * u
  outPos.y = radius * c
  outPos.z = z0 + (z1 - z0) * u + midArchZ * 4 * u * (1 - u) + radius * s
  outDeriv.x = spec.lengthX
  outDeriv.y = dRadius * c - radius * omega * s
  outDeriv.z = z1 - z0 + midArchZ * 4 * (1 - 2 * u) + dRadius * s + radius * omega * c
  return { position: outPos, derivative: outDeriv }
}

function evalParabolicBallistic3D(
  spec: ParabolicBallistic3DCurveSpec,
  u: number,
  outPos: LocalVec3,
  outDeriv: LocalVec3,
): EvaluatedCurveSample3D {
  const { start, end, apexHeightZ } = spec
  outPos.x = start.x + (end.x - start.x) * u
  outPos.y = start.y + (end.y - start.y) * u
  outPos.z = start.z + (end.z - start.z) * u + apexHeightZ * 4 * u * (1 - u)
  outDeriv.x = end.x - start.x
  outDeriv.y = end.y - start.y
  outDeriv.z = end.z - start.z + apexHeightZ * 4 * (1 - 2 * u)
  return { position: outPos, derivative: outDeriv }
}

export function evaluateLocalCurve3D(
  spec: LocalCurve3DSpec,
  uRaw: number,
  outPos: LocalVec3 = { x: 0, y: 0, z: 0 },
  outDeriv: LocalVec3 = { x: 1, y: 0, z: 0 },
): EvaluatedCurveSample3D {
  const u = clamp(uRaw, 0, 1)
  switch (spec.kind) {
    case 'line3d':
      return evalLine3D(spec, u, outPos, outDeriv)
    case 'quadratic_bezier3d':
      return evalQuadBezier3D(spec, u, outPos, outDeriv)
    case 'cubic_bezier3d':
      return evalCubicBezier3D(spec, u, outPos, outDeriv)
    case 'catmull_rom_spline3d':
      return evalCatmullRom3D(spec, u, outPos, outDeriv)
    case 'slash_arc3d':
      return evalSlashArc3D(spec, u, outPos, outDeriv)
    case 'helix_spiral3d':
      return evalHelixSpiral3D(spec, u, outPos, outDeriv)
    case 'parabolic_ballistic3d':
      return evalParabolicBallistic3D(spec, u, outPos, outDeriv)
  }
}

const SCRATCH_EVAL_LOCAL_POS: LocalVec3 = { x: 0, y: 0, z: 0 }
const SCRATCH_EVAL_LOCAL_DERIV: LocalVec3 = { x: 1, y: 0, z: 0 }

export function evaluateWorldCurve3D(
  spec: LocalCurve3DSpec,
  frame: SpatialBasis3D,
  u: number,
  outWorldPos: WorldVec3 = { x: 0, y: 0, z: 0 },
  outWorldDeriv: WorldVec3 = { x: 1, y: 0, z: 0 },
): { readonly position: WorldVec3; readonly derivative: WorldVec3 } {
  evaluateLocalCurve3D(spec, u, SCRATCH_EVAL_LOCAL_POS, SCRATCH_EVAL_LOCAL_DERIV)
  localPointToWorld(frame, SCRATCH_EVAL_LOCAL_POS, outWorldPos)
  localVectorToWorld(frame, SCRATCH_EVAL_LOCAL_DERIV, outWorldDeriv)
  return { position: outWorldPos, derivative: outWorldDeriv }
}

export function transformCubicBezierToWorld(
  spec: CubicBezier3DCurveSpec,
  frame: SpatialBasis3D,
): CubicBezier3DCurveSpec {
  return {
    kind: 'cubic_bezier3d',
    p0: localPointToWorld(frame, spec.p0),
    p1: localPointToWorld(frame, spec.p1),
    p2: localPointToWorld(frame, spec.p2),
    p3: localPointToWorld(frame, spec.p3),
  }
}
