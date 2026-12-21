// Bit-identical parity tests comparing WorldMovementSystem 2D spatial grid against brute-force polygon checks.

import { describe, expect, it } from 'vitest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST, STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import type { WalkablePolygonDef } from './WorldMapContract'
import { isPointWalkableInPolygons, isZoneGroundPointBlocked } from './WorldMovementSystem'
import { getZoneGroundManifest, listProductionZoneIds, registerProductionZone } from './WorldZoneRegistry'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)

function bruteForcePointInPolygon(x: number, y: number, poly: WalkablePolygonDef): boolean {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const pt of poly.points) {
    if (pt[0] < minX) minX = pt[0]
    if (pt[0] > maxX) maxX = pt[0]
    if (pt[1] < minY) minY = pt[1]
    if (pt[1] > maxY) maxY = pt[1]
  }
  if (x < minX || x > maxX || y < minY || y > maxY) return false
  const points = poly.points
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const pi = points[i]
    const pj = points[j]
    if (!pi || !pj) continue
    const xi = pi[0]
    const yi = pi[1]
    const xj = pj[0]
    const yj = pj[1]
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function bruteForceWalkable(
  u: number,
  v: number,
  surfaces: readonly WalkablePolygonDef[],
  obstacles: readonly WalkablePolygonDef[],
): boolean {
  for (const obs of obstacles) {
    if (bruteForcePointInPolygon(u, v, obs)) return false
  }
  for (const surf of surfaces) {
    if (bruteForcePointInPolygon(u, v, surf)) return true
  }
  return false
}

function makeSeededRng(seedInit: number): () => number {
  let s = seedInit >>> 0
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return s / 4294967296
  }
}

describe('WorldMovementSystem spatial polygon index parity', () => {
  it('matches brute-force polygon walkability identically across all registered production zones', () => {
    // Boot SessionCoordinator once so all production zone manifests are registered in WorldZoneRegistry.
    const coord = new SessionCoordinator()
    coord.bootOrRestore(1_760_000_000_000)

    const zoneIds = listProductionZoneIds()
    expect(zoneIds).toContain(STARTER_ZONE_ID)
    const rng = makeSeededRng(20261209)

    for (const zoneId of zoneIds) {
      const manifest = getZoneGroundManifest(zoneId)
      if (!manifest || manifest.walkableSurfaces.length === 0) continue

      for (let i = 0; i < 60; i += 1) {
        const x = rng() * manifest.sourceWidth
        const y = rng() * manifest.sourceHeight
        const expectedBlocked =
          !bruteForceWalkable(x, y, manifest.walkableSurfaces, manifest.walkableObstacles) ||
          !bruteForceWalkable(x - manifest.actorFoot.radiusX, y, manifest.walkableSurfaces, manifest.walkableObstacles) ||
          !bruteForceWalkable(x + manifest.actorFoot.radiusX, y, manifest.walkableSurfaces, manifest.walkableObstacles) ||
          !bruteForceWalkable(x, y - manifest.actorFoot.radiusY, manifest.walkableSurfaces, manifest.walkableObstacles) ||
          !bruteForceWalkable(x, y + manifest.actorFoot.radiusY, manifest.walkableSurfaces, manifest.walkableObstacles)
        expect(isZoneGroundPointBlocked(zoneId, x, y)).toBe(expectedBlocked)
      }
    }
  })

  it('matches brute-force bit-identically on dense random obstacles, cell boundaries, non-finite & extreme coords', () => {
    const rng = makeSeededRng(987654321)
    const surfaces: WalkablePolygonDef[] = [
      // Huge polygon spanning > 64 spatial cells (exercises globalIndices path).
      {
        id: 'surf_huge',
        points: [
          [0, 0],
          [4096, 0],
          [4096, 4096],
          [0, 4096],
        ],
      },
      // Small satellite islands across cell borders.
      ...Array.from({ length: 18 }, (_, i): WalkablePolygonDef => {
        const cx = 128 * (i + 1)
        const cy = 128 * ((i * 3) % 10)
        return {
          id: `surf_${i}`,
          points: [
            [cx - 48, cy - 48],
            [cx + 48, cy - 48],
            [cx + 52, cy + 48],
            [cx - 48, cy + 48],
          ],
        }
      }),
    ]

    // 140 concave & L-shaped obstacles spanning 128px boundaries + degenerate zero-point polygons.
    const obstacles: WalkablePolygonDef[] = [
      { id: 'obs_empty', points: [] },
      ...Array.from({ length: 140 }, (_, i): WalkablePolygonDef => {
        const bx = Math.floor(rng() * 32) * 128 + (i % 5 === 0 ? 0 : rng() * 96 - 16)
        const by = Math.floor(rng() * 32) * 128 + (i % 7 === 0 ? 0 : rng() * 96 - 16)
        const w = 14 + rng() * 90
        const h = 14 + rng() * 90
        return {
          id: `obs_${i}`,
          points: [
            [bx, by],
            [bx + w, by],
            [bx + w, by + h * 0.45],
            [bx + w * 0.55, by + h * 0.45],
            [bx + w * 0.55, by + h],
            [bx, by + h],
          ],
        }
      }),
    ]

    // Exhaustively test grid boundary values (x,y = k*128 +/- eps), vertices, random samples, and out-of-range/NaN.
    const testCoords: Array<readonly [number, number]> = [
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
      [-5e6, -5e6],
      [5e6, 5e6],
      [0, 0],
      [4096, 4096],
      [128, 128],
      [128 - 1e-9, 128],
      [128 + 1e-9, 128],
    ]
    for (let k = 0; k < 20; k += 1) {
      testCoords.push([k * 128, k * 128], [k * 128 - 0.5, k * 128 + 0.5])
    }
    for (let i = 0; i < 600; i += 1) {
      testCoords.push([rng() * 4400 - 150, rng() * 4400 - 150])
    }

    for (const [x, y] of testCoords) {
      const actual = isPointWalkableInPolygons(x, y, surfaces, obstacles)
      const expected = bruteForceWalkable(x, y, surfaces, obstacles)
      expect(actual).toBe(expected)
    }
  })
})
