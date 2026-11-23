import { describe, expect, it } from 'vitest'
import { createNavKernel, type NavGeometry } from '../src/geometry/kernel'
import { polygonContainedIn } from '../src/geometry/primitives'
import { validatePolygon } from '../src/geometry/polygonRules'
import { projectPoint, roundTripErrorPx, unprojectPoint } from '../src/projection/projection'
import type { ProjectionBible } from '../src/domain/sceneDocument'

const foot = { radiusX: 10, radiusY: 5 }
const plannerFoot = { radiusX: 15, radiusY: 9 }

function rect(id: string, x1: number, y1: number, x2: number, y2: number, provenance = id) {
  return { id, provenance, points: [
    { x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 },
  ] }
}

function geometryFor(
  surfaces: NavGeometry['surfaces'],
  obstacles: NavGeometry['obstacles'],
  width = 400,
  height = 300,
): NavGeometry {
  return { width, height, surfaces, obstacles, actorFoot: foot, plannerFoot, gridSize: 32 }
}

describe('nav kernel (ported lab algorithm)', () => {
  it('accepts points inside a surface and rejects outside/edge-erosion points', () => {
    const kernel = createNavKernel(geometryFor([rect('r', 100, 100, 300, 200)], []))
    expect(kernel.canStand({ x: 200, y: 150 })).toBe(true)
    expect(kernel.canStand({ x: 200, y: 148 })).toBe(true) // 48px from top edge: safe
    // Foot erosion (rx=10) rejects the strip within 10px of the left/right edges.
    expect(kernel.canStand({ x: 105, y: 150 })).toBe(false)
    expect(kernel.canStand({ x: 295, y: 150 })).toBe(false)
    // Foot erosion (ry=5) rejects the strip within 5px of the top edge.
    expect(kernel.canStand({ x: 200, y: 104 })).toBe(false)
    expect(kernel.canStand({ x: 50, y: 150 })).toBe(false)
    expect(kernel.canPlan({ x: 200, y: 150 })).toBe(true)
  })

  it('carves holes as blockers and keeps them out of the walkable domain', () => {
    const kernel = createNavKernel(
      geometryFor([rect('r', 100, 100, 300, 200)], [rect('hole', 180, 130, 220, 170)]),
    )
    expect(kernel.canStand({ x: 200, y: 150 })).toBe(false) // inside hole
    expect(kernel.canStand({ x: 140, y: 150 })).toBe(true) // left of hole
    expect(kernel.canStand({ x: 260, y: 150 })).toBe(true) // right of hole
  })

  it('finds a route around a central hole', () => {
    const kernel = createNavKernel(
      geometryFor([rect('r', 50, 50, 350, 250)], [rect('hole', 180, 130, 220, 170)]),
    )
    const route = kernel.findRoute({ x: 100, y: 150 }, { x: 300, y: 150 })
    expect(route.length).toBeGreaterThan(0)
    const last = route[route.length - 1]!
    expect(Math.hypot(last.x - 300, last.y - 150)).toBeLessThanOrEqual(1)
    // Every route vertex must be standable.
    for (const waypoint of route) expect(kernel.canStand(waypoint)).toBe(true)
  })

  it('returns an empty route when target is unreachable', () => {
    const kernel = createNavKernel(
      geometryFor([rect('a', 50, 50, 150, 250), rect('b', 250, 50, 350, 250)], []),
    )
    expect(kernel.findRoute({ x: 100, y: 150 }, { x: 300, y: 150 })).toEqual([])
  })

  it('clearSegment denies segments crossing a hole (no corner cutting)', () => {
    const kernel = createNavKernel(
      geometryFor([rect('r', 50, 50, 350, 250)], [rect('hole', 190, 140, 210, 160)]),
    )
    expect(kernel.clearSegment({ x: 100, y: 150 }, { x: 300, y: 150 })).toBe(false)
    // Ends 12px short of the hole edge (within erosion clearance) -> fully clear.
    expect(kernel.clearSegment({ x: 100, y: 150 }, { x: 168, y: 150 })).toBe(true)
  })

  it('eroded actor grid marks only erosion-feasible pixels', () => {
    const kernel = createNavKernel(geometryFor([rect('r', 100, 100, 300, 200)], []))
    const grid = kernel.erodedActorGrid()
    const idx = (x: number, y: number) => y * kernel.width + x
    expect(grid[idx(200, 150)]).toBe(1)
    expect(grid[idx(101, 150)]).toBe(0) // inside surface but inside erosion band
    expect(grid[idx(90, 150)]).toBe(0) // outside surface
  })

  it('supports fractional actorFoot/plannerFoot radiusY without NaN/undefined row sums', () => {
    const kernel = createNavKernel({
      width: 300,
      height: 220,
      surfaces: [rect('r', 40, 40, 260, 180)],
      obstacles: [],
      actorFoot: { radiusX: 9.5, radiusY: 4.5 },
      plannerFoot: { radiusX: 14.5, radiusY: 8.5 },
      gridSize: 32,
    })
    expect(kernel.canStand({ x: 150, y: 110 })).toBe(true)
    expect(kernel.canPlan({ x: 150, y: 110 })).toBe(true)
    expect(kernel.canStand({ x: 150, y: 42 })).toBe(false)
    expect(kernel.findRoute({ x: 80, y: 110 }, { x: 220, y: 110 }).length).toBeGreaterThan(0)
  })

  it('symmetrically rejects holes flush against top, left, bottom, or right container edges', () => {
    const outer = rect('o', 100, 100, 400, 400).points
    expect(polygonContainedIn(rect('strict', 150, 150, 250, 250).points, outer)).toBe(true)
    expect(polygonContainedIn(rect('flush_top', 150, 100, 250, 200).points, outer)).toBe(false)
    expect(polygonContainedIn(rect('flush_left', 100, 150, 200, 250).points, outer)).toBe(false)
    expect(polygonContainedIn(rect('flush_bottom', 150, 300, 250, 400).points, outer)).toBe(false)
    expect(polygonContainedIn(rect('flush_right', 300, 150, 400, 250).points, outer)).toBe(false)
  })

  it('enforces polygonRules and lossless scaled tier projection round-trip', () => {
    const bounds = { width: 1024, height: 768 }
    expect(validatePolygon([{ x: 0, y: 0 }, { x: 10, y: 0 }], bounds)[0]?.ruleId).toBe('vertexCount')
    expect(validatePolygon([{ x: 10, y: 10 }, { x: 10, y: 10 }, { x: 40, y: 40 }], bounds).some((v) => v.ruleId === 'duplicateVertices')).toBe(true)
    expect(validatePolygon([{ x: 10, y: 10 }, { x: 40, y: 40 }, { x: 40, y: 10 }, { x: 10, y: 40 }], bounds).some((v) => v.ruleId === 'selfIntersection')).toBe(true)
    expect(validatePolygon([{ x: 10, y: 10 }, { x: 11, y: 10 }, { x: 10, y: 11 }], bounds).some((v) => v.ruleId === 'areaTooSmall')).toBe(true)

    const proj: ProjectionBible = {
      projectionId: 'mcs-ortho-25d-v1',
      version: 1,
      canvas: bounds,
      scale: 1.5,
      tierOffsets: { t0: { x: 0, y: 0 }, t1: { x: 24, y: -96 } },
      yPositive: 'down',
    }
    const p = projectPoint(proj, { point: { x: 200, y: 300 }, tierId: 't1' })
    expect(p).toEqual({ x: 324, y: 354 })
    expect(unprojectPoint(proj, p, 't1')).toEqual({ x: 200, y: 300 })
    expect(roundTripErrorPx(proj, { x: 450, y: 310 }, 't1')).toBeLessThan(1e-6)
  })
})
