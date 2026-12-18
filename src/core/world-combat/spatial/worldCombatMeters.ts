// Zone-invariant true 3D world-meter spatial combat math shared across all 12 zones.
// Eliminates the 1.613x North-South foreshortening ellipse and 1.58x-3.69x per-zone px/m inflation.
// Pure foundation-level math: zero Vue, Pinia, Phaser, or Three imports.

import {
  DEFAULT_WORLD_PX_PER_METER,
  WORLD_25D_GROUND_Y_RATIO,
  type WorldPoint,
} from '../../foundation/spatial25d'

export const CANONICAL_PX_PER_METER = DEFAULT_WORLD_PX_PER_METER
export const Z_FORESHORTEN_RATIO = WORLD_25D_GROUND_Y_RATIO

export interface WorldGroundDeltaMeters {
  readonly dwx: number
  readonly dwz: number
  readonly distM: number
}

export interface LogicalDeltaPx {
  readonly dxPx: number
  readonly dyPx: number
}

export interface WorldHeadingDir {
  readonly dirWx: number
  readonly dirWz: number
  readonly worldAngleRad: number
}

export function resolveZonePxPerMeter(zonePxPerMeter?: number | null): number {
  return typeof zonePxPerMeter === 'number' && zonePxPerMeter > 0 && Number.isFinite(zonePxPerMeter)
    ? zonePxPerMeter
    : CANONICAL_PX_PER_METER
}

export function px46ToMeters(px46: number): number {
  return px46 / CANONICAL_PX_PER_METER
}

export function metersToPx46(meters: number): number {
  return meters * CANONICAL_PX_PER_METER
}

export function normalizeSignedAngleRad(angleRad: number): number {
  let a = angleRad
  while (a <= -Math.PI) a += Math.PI * 2
  while (a > Math.PI) a -= Math.PI * 2
  return a
}

export function worldGroundDeltaMeters(
  dxPx: number,
  dyPx: number,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): WorldGroundDeltaMeters {
  const safePx = resolveZonePxPerMeter(zonePxPerMeter)
  const dwx = dxPx / safePx
  const dwz = dyPx / (safePx * Z_FORESHORTEN_RATIO)
  return { dwx, dwz, distM: Math.hypot(dwx, dwz) }
}

export function worldGroundDistanceMeters(
  a: WorldPoint,
  b: WorldPoint,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): number {
  return worldGroundDeltaMeters(b.x - a.x, b.y - a.y, zonePxPerMeter).distM
}

export function worldGroundDistancePx46(
  a: WorldPoint,
  b: WorldPoint,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): number {
  return metersToPx46(worldGroundDistanceMeters(a, b, zonePxPerMeter))
}

export function worldDirToLogicalDeltaPx(
  dirWx: number,
  dirWz: number,
  distM: number,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): LogicalDeltaPx {
  const safePx = resolveZonePxPerMeter(zonePxPerMeter)
  return {
    dxPx: dirWx * distM * safePx,
    dyPx: dirWz * distM * safePx * Z_FORESHORTEN_RATIO,
  }
}

export function logicalAngleToWorldDir(aimAngleRad: number): WorldHeadingDir {
  const safeAngle = Number.isFinite(aimAngleRad) ? aimAngleRad : 0
  const wx = Math.cos(safeAngle)
  const wz = Math.sin(safeAngle) / Z_FORESHORTEN_RATIO
  const len = Math.hypot(wx, wz)
  if (len <= 1e-6) return { dirWx: 1, dirWz: 0, worldAngleRad: 0 }
  const dirWx = wx / len
  const dirWz = wz / len
  return { dirWx, dirWz, worldAngleRad: Math.atan2(dirWz, dirWx) }
}

export function worldDirToLogicalAngleRad(dirWx: number, dirWz: number): number {
  return Math.atan2(dirWz * Z_FORESHORTEN_RATIO, dirWx)
}

export function worldAngleOffsetLogicalPoint(
  origin: WorldPoint,
  aimAngleRad: number,
  distPx46: number,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): WorldPoint {
  const { dirWx, dirWz } = logicalAngleToWorldDir(aimAngleRad)
  const delta = worldDirToLogicalDeltaPx(dirWx, dirWz, px46ToMeters(distPx46), zonePxPerMeter)
  return { x: origin.x + delta.dxPx, y: origin.y + delta.dyPx }
}

export function worldMeterDistanceAlongLogicalAnglePx(
  aimAngleRad: number,
  distM: number,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): number {
  const { dirWx, dirWz } = logicalAngleToWorldDir(aimAngleRad)
  const delta = worldDirToLogicalDeltaPx(dirWx, dirWz, distM, zonePxPerMeter)
  return Math.hypot(delta.dxPx, delta.dyPx)
}

export function isPointWithinWorldCirclePx46(
  center: WorldPoint,
  target: WorldPoint,
  radiusPx46: number,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): boolean {
  if (radiusPx46 < 0) return false
  return worldGroundDistanceMeters(center, target, zonePxPerMeter) <= px46ToMeters(radiusPx46)
}

export function isPointWithinWorldConePx46(input: {
  readonly origin: WorldPoint
  readonly target: WorldPoint
  readonly aimAngleRad: number
  readonly radiusPx46: number
  readonly arcAngleDeg: number
  readonly bodyRadiusPx46: number
  readonly forwardOffsetPx46?: number
  readonly arcAllowanceScale?: number
  readonly fixedArcToleranceRad?: number
  readonly closeBodyRadiusPx46?: number
  readonly zonePxPerMeter?: number
}): { readonly hit: boolean; readonly distSqM: number } {
  const safePx = resolveZonePxPerMeter(input.zonePxPerMeter)
  const radiusM = px46ToMeters(input.radiusPx46)
  const bodyM = px46ToMeters(input.bodyRadiusPx46)
  const oDelta = worldGroundDeltaMeters(
    input.target.x - input.origin.x,
    input.target.y - input.origin.y,
    safePx,
  )
  const { dirWx, dirWz, worldAngleRad } = logicalAngleToWorldDir(input.aimAngleRad)
  const forwardM = px46ToMeters(input.forwardOffsetPx46 ?? 0)
  const sDwx = oDelta.dwx - dirWx * forwardM
  const sDwz = oDelta.dwz - dirWz * forwardM
  if (Math.hypot(sDwx, sDwz) > radiusM + bodyM) {
    return { hit: false, distSqM: oDelta.dwx * oDelta.dwx + oDelta.dwz * oDelta.dwz }
  }
  const clampedArc = Math.min(360, Math.max(1, input.arcAngleDeg))
  const closeM = px46ToMeters(input.closeBodyRadiusPx46 ?? input.bodyRadiusPx46)
  if (oDelta.distM > closeM && clampedArc < 359) {
    const halfArc = ((clampedArc * 0.5) * Math.PI) / 180
    const diff = Math.abs(normalizeSignedAngleRad(Math.atan2(oDelta.dwz, oDelta.dwx) - worldAngleRad))
    const bodyAllow =
      input.arcAllowanceScale && oDelta.distM > 1e-6
        ? Math.asin(Math.min(1, bodyM / oDelta.distM)) * input.arcAllowanceScale
        : 0
    const tol = bodyAllow + (input.fixedArcToleranceRad ?? 0)
    if (diff > halfArc + tol) {
      return { hit: false, distSqM: oDelta.dwx * oDelta.dwx + oDelta.dwz * oDelta.dwz }
    }
  }
  return { hit: true, distSqM: oDelta.dwx * oDelta.dwx + oDelta.dwz * oDelta.dwz }
}

export function resolveThrustLineHalfWidthM(
  radiusPx46: number,
  arcAngleDeg = 42,
): number {
  const radiusM = Math.max(0.45, px46ToMeters(radiusPx46))
  const clampedArc = Math.max(12, Math.min(90, arcAngleDeg))
  const halfArcRad = (clampedArc * 0.5 * Math.PI) / 180
  return Math.max(0.55, Math.min(1.45, radiusM * Math.tan(Math.min(0.6, halfArcRad)) * 0.52))
}

export function isPointWithinWorldCorridorPx46(input: {
  readonly origin: WorldPoint
  readonly target: WorldPoint
  readonly aimAngleRad: number
  readonly lengthPx46: number
  readonly halfWidthM: number
  readonly bodyRadiusPx46: number
  readonly zonePxPerMeter?: number
}): boolean {
  const safePx = resolveZonePxPerMeter(input.zonePxPerMeter)
  const lengthM = px46ToMeters(input.lengthPx46)
  const bodyM = px46ToMeters(input.bodyRadiusPx46)
  const delta = worldGroundDeltaMeters(
    input.target.x - input.origin.x,
    input.target.y - input.origin.y,
    safePx,
  )
  const { dirWx, dirWz } = logicalAngleToWorldDir(input.aimAngleRad)
  const along = delta.dwx * dirWx + delta.dwz * dirWz
  const across = delta.dwx * -dirWz + delta.dwz * dirWx
  return along >= -bodyM && along <= lengthM + bodyM && Math.abs(across) <= input.halfWidthM + bodyM
}

export function worldSegmentCapsuleDistanceMeters(
  from: WorldPoint,
  to: WorldPoint,
  point: WorldPoint,
  zonePxPerMeter = CANONICAL_PX_PER_METER,
): { readonly distToSegmentM: number; readonly distSqFromOriginM: number } {
  const seg = worldGroundDeltaMeters(to.x - from.x, to.y - from.y, zonePxPerMeter)
  const pt = worldGroundDeltaMeters(point.x - from.x, point.y - from.y, zonePxPerMeter)
  const segLenSq = seg.dwx * seg.dwx + seg.dwz * seg.dwz
  const t =
    segLenSq > 1e-6
      ? Math.max(0, Math.min(1, (pt.dwx * seg.dwx + pt.dwz * seg.dwz) / segLenSq))
      : 0
  const distToSegmentM = Math.hypot(pt.dwx - seg.dwx * t, pt.dwz - seg.dwz * t)
  return { distToSegmentM, distSqFromOriginM: pt.dwx * pt.dwx + pt.dwz * pt.dwz }
}
