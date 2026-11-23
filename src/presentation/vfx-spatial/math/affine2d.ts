// 6-DOF 2D affine matrices, closed-form 2D SVD decomposition, and quad projection.

import type {
  Affine2D,
  Affine2DSvdDecomposition,
  ChiralitySign,
  ProjectedQuad2D,
  ReadonlyAffine2D,
  Vec2,
} from '../types/spatialTypes'
import { EPSILON, wrapAngleRad } from './vecAndAngle'

export function affine2DIdentity(out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 }): Affine2D {
  out.a = 1
  out.b = 0
  out.c = 0
  out.d = 1
  out.tx = 0
  out.ty = 0
  return out
}

export function affine2DMultiply(
  lhs: ReadonlyAffine2D,
  rhs: ReadonlyAffine2D,
  out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
): Affine2D {
  const a1 = lhs.a
  const b1 = lhs.b
  const c1 = lhs.c
  const d1 = lhs.d
  const tx1 = lhs.tx
  const ty1 = lhs.ty

  const a2 = rhs.a
  const b2 = rhs.b
  const c2 = rhs.c
  const d2 = rhs.d
  const tx2 = rhs.tx
  const ty2 = rhs.ty

  out.a = a1 * a2 + c1 * b2
  out.b = b1 * a2 + d1 * b2
  out.c = a1 * c2 + c1 * d2
  out.d = b1 * c2 + d1 * d2
  out.tx = a1 * tx2 + c1 * ty2 + tx1
  out.ty = b1 * tx2 + d1 * ty2 + ty1
  return out
}

export function affine2DInvert(
  m: ReadonlyAffine2D,
  out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
): Affine2D | null {
  const det = m.a * m.d - m.b * m.c
  if (Math.abs(det) <= EPSILON) return null
  const invDet = 1 / det
  const a = m.a
  const b = m.b
  const c = m.c
  const d = m.d
  const tx = m.tx
  const ty = m.ty

  out.a = d * invDet
  out.b = -b * invDet
  out.c = -c * invDet
  out.d = a * invDet
  out.tx = (c * ty - d * tx) * invDet
  out.ty = (b * tx - a * ty) * invDet
  return out
}

export function affine2DTransformPoint(
  m: ReadonlyAffine2D,
  u: number,
  v: number,
  out: Vec2 = { x: 0, y: 0 },
): Vec2 {
  out.x = m.a * u + m.c * v + m.tx
  out.y = m.b * u + m.d * v + m.ty
  return out
}

export function affine2DTransformVector(
  m: ReadonlyAffine2D,
  du: number,
  dv: number,
  out: Vec2 = { x: 0, y: 0 },
): Vec2 {
  out.x = m.a * du + m.c * dv
  out.y = m.b * du + m.d * dv
  return out
}

// Exact closed-form 2D SVD factoring any 2x2 matrix into R(outer) * diag(sx, sy) * R(inner).
export function decomposeAffine2DToSVD(m: ReadonlyAffine2D): Affine2DSvdDecomposition {
  const e = (m.a + m.d) * 0.5
  const f = (m.a - m.d) * 0.5
  const g = (m.b + m.c) * 0.5
  const h = (m.b - m.c) * 0.5

  const q = Math.hypot(e, h)
  const r = Math.hypot(f, g)

  const scaleX = q + r
  const scaleY = q - r

  const phi1 = Math.atan2(g, f)
  const phi2 = Math.atan2(h, e)

  const outerRotationRad = wrapAngleRad((phi2 + phi1) * 0.5)
  const innerRotationRad = wrapAngleRad((phi2 - phi1) * 0.5)

  const determinant = m.a * m.d - m.b * m.c
  const chirality: ChiralitySign = determinant < 0 ? -1 : 1

  return {
    tx: m.tx,
    ty: m.ty,
    outerRotationRad,
    scaleX,
    scaleY,
    innerRotationRad,
    determinant,
    chirality,
  }
}

export function recomposeSVDToAffine2D(
  svd: Affine2DSvdDecomposition,
  out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
): Affine2D {
  const c1 = Math.cos(svd.outerRotationRad)
  const s1 = Math.sin(svd.outerRotationRad)
  const c2 = Math.cos(svd.innerRotationRad)
  const s2 = Math.sin(svd.innerRotationRad)
  const sx = svd.scaleX
  const sy = svd.scaleY

  const m00 = c1 * sx
  const m01 = -s1 * sy
  const m10 = s1 * sx
  const m11 = c1 * sy

  out.a = m00 * c2 + m01 * s2
  out.c = -m00 * s2 + m01 * c2
  out.b = m10 * c2 + m11 * s2
  out.d = -m10 * s2 + m11 * c2
  out.tx = svd.tx
  out.ty = svd.ty
  return out
}

export function affine2DToQuad(
  m: ReadonlyAffine2D,
  left: number,
  top: number,
  right: number,
  bottom: number,
): ProjectedQuad2D {
  const { a, b, c, d, tx, ty } = m
  const det = a * d - b * c
  return {
    tlX: a * left + c * top + tx,
    tlY: b * left + d * top + ty,
    blX: a * left + c * bottom + tx,
    blY: b * left + d * bottom + ty,
    brX: a * right + c * bottom + tx,
    brY: b * right + d * bottom + ty,
    trX: a * right + c * top + tx,
    trY: b * right + d * top + ty,
    determinant: det,
    chirality: det < 0 ? -1 : 1,
  }
}
