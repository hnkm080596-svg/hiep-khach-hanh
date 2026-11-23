// Polygon primitives for the MCS geometry kernel.
// Validation predicates port conceptually from game/labs/vong-thien-walk/editor-model.ts
// (the proven single-tier lab validator), extended for holes/containment/multi-tier use.
// Pure functions only: no Vue, Pinia, Phaser imports (R0 ADR-008).

import type { McsPoint, McsPolygon } from '../domain/sceneDocument'

/** Signed area (shoelace). Positive = counter-clockwise in a y-down coordinate system. */
export function signedArea(poly: McsPolygon): number {
  let area = 0
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    area += a.x * b.y - b.x * a.y
  }
  return area / 2
}

export function polygonArea(poly: McsPolygon): number {
  return Math.abs(signedArea(poly))
}

/** Normalize winding so signedArea has the requested sign (for deterministic hashing/raster). */
export function normalizeWinding(poly: McsPolygon, wantPositive: boolean): McsPoint[] {
  const points = poly.map((p) => ({ x: p.x, y: p.y }))
  if ((signedArea(points) > 0) !== wantPositive) points.reverse()
  return points
}

function cross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
}

/**
 * Segment AB vs CD intersection including touching and colinear overlap.
 * Port of the lab kernel predicate: colinear/touching counts as intersecting,
 * which keeps tangential polygons deterministically rejected or connected.
 */
export function segmentsIntersect(a: McsPoint, b: McsPoint, c: McsPoint, d: McsPoint): boolean {
  const boxOverlap =
    Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
    Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <= Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y))
  if (!boxOverlap) return false
  const c1 = cross(a.x, a.y, b.x, b.y, c.x, c.y)
  const c2 = cross(a.x, a.y, b.x, b.y, d.x, d.y)
  const c3 = cross(c.x, c.y, d.x, d.y, a.x, a.y)
  const c4 = cross(c.x, c.y, d.x, d.y, b.x, b.y)
  return c1 * c2 <= 0 && c3 * c4 <= 0
}

/** True when any non-adjacent edge pair intersects or touches. */
export function polygonSelfIntersects(poly: McsPolygon): boolean {
  const n = poly.length
  for (let i = 0; i < n; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % n]!
    for (let j = i + 2; j < n; j += 1) {
      // Skip the closing-edge pair for adjacent wrap-around (i=0 vs last edge).
      if (i === 0 && j === n - 1) continue
      const c = poly[j]!
      const d = poly[(j + 1) % n]!
      if (segmentsIntersect(a, b, c, d)) return true
    }
  }
  return false
}

export function hasDuplicateVertices(poly: McsPolygon): boolean {
  const seen = new Set<string>()
  for (const point of poly) {
    const key = `${point.x},${point.y}`
    if (seen.has(key)) return true
    seen.add(key)
  }
  return false
}

/** Even-odd raycast point-in-polygon with a small epsilon guard on the scan. */
export function pointInPolygon(x: number, y: number, poly: McsPolygon): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const pi = poly[i]!
    const pj = poly[j]!
    const intersect =
      pj.y > y !== pi.y > y &&
      x < ((pi.x - pj.x) * (y - pj.y)) / (pi.y - pj.y + 1e-12) + pj.x
    if (intersect) inside = !inside
  }
  return inside
}

/**
 * Conservative polygon overlap/touch test: edge crossings plus vertex containment
 * in either direction. Sufficient for M1 region-adjacency union and reachability
 * graphs; a full CSG library is intentionally not introduced (R0 F-12).
 */
export function polygonsIntersectOrTouch(a: McsPolygon, b: McsPolygon): boolean {
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i]!
    const a2 = a[(i + 1) % a.length]!
    for (let j = 0; j < b.length; j += 1) {
      const b1 = b[j]!
      const b2 = b[(j + 1) % b.length]!
      if (segmentsIntersect(a1, a2, b1, b2)) return true
    }
  }
  if (a.length > 0 && pointInPolygon(a[0]!.x, a[0]!.y, b)) return true
  if (b.length > 0 && pointInPolygon(b[0]!.x, b[0]!.y, a)) return true
  return false
}

/** Strict interior test that rejects points lying directly on polygon boundary segments. */
export function pointStrictlyInPolygon(x: number, y: number, poly: McsPolygon): boolean {
  return pointInPolygon(x, y, poly) && distancePointToPolygon({ x, y }, poly) > 1e-6
}

/**
 * True when poly lies strictly inside container across all vertices, edge midpoints,
 * and edges (symmetric across top/left/bottom/right borders and concave notches).
 */
export function polygonContainedIn(poly: McsPolygon, container: McsPolygon): boolean {
  if (!poly.every((point) => pointStrictlyInPolygon(point.x, point.y, container))) return false
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    if (!pointStrictlyInPolygon((a.x + b.x) / 2, (a.y + b.y) / 2, container)) return false
    for (let j = 0; j < container.length; j += 1) {
      const c = container[j]!
      const d = container[(j + 1) % container.length]!
      if (segmentsIntersect(a, b, c, d)) return false
    }
  }
  return true
}

export function boundingBox(poly: McsPolygon): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const point of poly) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  return { minX, minY, maxX, maxY }
}

export function distancePointToSegment(p: McsPoint, a: McsPoint, b: McsPoint): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSq = dx * dx + dy * dy
  if (lengthSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Minimum distance from a point to any polygon edge. */
export function distancePointToPolygon(p: McsPoint, poly: McsPolygon): number {
  let min = Number.POSITIVE_INFINITY
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    min = Math.min(min, distancePointToSegment(p, a, b))
  }
  return min
}

/** Exact minimum Euclidean distance between two polygons (0 when touching or overlapping). */
export function minimumDistanceBetweenPolygons(a: McsPolygon, b: McsPolygon): number {
  if (a.length === 0 || b.length === 0) return Number.POSITIVE_INFINITY
  if (polygonsIntersectOrTouch(a, b)) return 0
  let min = Number.POSITIVE_INFINITY
  for (const point of a) min = Math.min(min, distancePointToPolygon(point, b))
  for (const point of b) min = Math.min(min, distancePointToPolygon(point, a))
  return min
}

/** Area-weighted centroid (falls back to vertex average if degenerate). */
export function polygonCentroid(poly: McsPolygon): McsPoint {
  if (poly.length === 0) return { x: 0, y: 0 }
  let twiceArea = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < poly.length; i += 1) {
    const p = poly[i]!
    const q = poly[(i + 1) % poly.length]!
    const crossVal = p.x * q.y - q.x * p.y
    twiceArea += crossVal
    cx += (p.x + q.x) * crossVal
    cy += (p.y + q.y) * crossVal
  }
  if (Math.abs(twiceArea) < 1e-6) {
    const sum = poly.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 })
    return { x: sum.x / poly.length, y: sum.y / poly.length }
  }
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) }
}
