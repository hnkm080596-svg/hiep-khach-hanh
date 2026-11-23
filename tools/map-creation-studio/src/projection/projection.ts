// Projection model (SPEC v2.3 section 3, R0 ADR-005).
// S = A*W + h(tier) + T with A = uniform scale (M1 scope), h(tier) = per-tier offset,
// T = 0. World plane coordinates are floats; projected space is integer-ish pixels.
// Invertibility per tier is a compile-time invariant (tested).

import type { McsPoint, ProjectionBible } from '../domain/sceneDocument'

export interface WorldPointOnTier {
  readonly point: McsPoint
  readonly tierId: string
}

/** Project a world point on a tier into the projected scene plane. */
export function projectPoint(projection: ProjectionBible, wp: WorldPointOnTier): McsPoint {
  const offset = projection.tierOffsets[wp.tierId] ?? { x: 0, y: 0 }
  return {
    x: wp.point.x * projection.scale + offset.x,
    y: wp.point.y * projection.scale + offset.y,
  }
}

/** Project a whole world-plane polygon authored on a tier. */
export function projectPolygon(
  projection: ProjectionBible,
  poly: readonly McsPoint[],
  tierId: string,
): McsPoint[] {
  const offset = projection.tierOffsets[tierId] ?? { x: 0, y: 0 }
  return poly.map((p) => ({
    x: p.x * projection.scale + offset.x,
    y: p.y * projection.scale + offset.y,
  }))
}

/**
 * Inverse projection for picking: given a canvas point and the tier being edited,
 * recover the world-plane coordinate on that tier. Requires tier offsets to be finite
 * (compile-time check lives in the compiler; editor picks always pass an explicit tier).
 */
export function unprojectPoint(projection: ProjectionBible, canvasPoint: McsPoint, tierId: string): McsPoint {
  const offset = projection.tierOffsets[tierId] ?? { x: 0, y: 0 }
  return {
    x: (canvasPoint.x - offset.x) / projection.scale,
    y: (canvasPoint.y - offset.y) / projection.scale,
  }
}

/** Round-trip invariant used by projection tests: |project(unproject(p,t)) - p| <= 1px. */
export function roundTripErrorPx(projection: ProjectionBible, canvasPoint: McsPoint, tierId: string): number {
  const world = unprojectPoint(projection, canvasPoint, tierId)
  const back = projectPoint(projection, { point: world, tierId })
  return Math.hypot(back.x - canvasPoint.x, back.y - canvasPoint.y)
}
