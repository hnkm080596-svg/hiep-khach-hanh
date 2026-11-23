// Navigation geometry kernel (R0 ADR-003).
// Ported from the proven lab kernel game/labs/vong-thien-walk/navigation.ts with the
// same algorithm class: scanline rasterization into a Uint8Array floor, prefix row sums,
// exact ellipse-foot support (erosion), sampled segment clearance, and grid BFS routing
// with corridor checks + string pulling. The studio consumes PROJECTED geometry produced
// by the compiler; production parity is asserted in tests via the real runtime functions.
// Pure module: no Vue, Pinia, Phaser imports (R0 ADR-008).

import type { McsPoint, McsPolygon } from '../domain/sceneDocument'

export interface NavFootprint {
  readonly radiusX: number
  readonly radiusY: number
}

export interface NavSurfaceDef {
  readonly id: string
  readonly points: readonly McsPoint[]
  /** Provenance for compiled artifacts (region id, hole id, connector id, 'borderMargin'). */
  readonly provenance: string
}

export interface NavGeometry {
  readonly width: number
  readonly height: number
  readonly surfaces: readonly NavSurfaceDef[]
  readonly obstacles: readonly NavSurfaceDef[]
  readonly actorFoot: NavFootprint
  readonly plannerFoot: NavFootprint
  readonly gridSize: number
}

export interface NavKernel {
  readonly canStand: (p: McsPoint) => boolean
  readonly canPlan: (p: McsPoint) => boolean
  readonly clearSegment: (a: McsPoint, b: McsPoint) => boolean
  readonly findRoute: (start: McsPoint, target: McsPoint) => McsPoint[]
  readonly floorPixel: (x: number, y: number) => boolean
  /** Copy of the eroded (actor-foot) walkable grid for editor overlays. */
  readonly erodedActorGrid: () => Uint8Array
  readonly width: number
  readonly height: number
}

function toPoints(poly: McsPolygon): McsPoint[] {
  return poly.map((p) => ({ x: p.x, y: p.y }))
}

/**
 * Builds the raster navigation kernel. Algorithm ported 1:1 from the lab kernel
 * (single plane, projected space) per R0 ADR-003/004 - the compiler guarantees the
 * projected domain is topology-equivalent to the canonical tier graph.
 */
export function createNavKernel(geometry: NavGeometry): NavKernel {
  const { width: WIDTH, height: HEIGHT } = geometry

  // Rasterize semantic floor contours, not the opaque art silhouette.
  const floor = new Uint8Array(WIDTH * HEIGHT)
  function rasterize(poly: readonly McsPoint[], value: number): void {
    if (poly.length === 0) return
    const top = Math.max(0, Math.floor(Math.min(...poly.map((p) => p.y))))
    const bottom = Math.min(HEIGHT - 1, Math.ceil(Math.max(...poly.map((p) => p.y))))
    for (let y = top; y <= bottom; y += 1) {
      const intersections: number[] = []
      const scanY = y + 0.5
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]!
        const b = poly[j]!
        if ((a.y > scanY) !== (b.y > scanY)) {
          intersections.push(a.x + ((scanY - a.y) * (b.x - a.x)) / (b.y - a.y))
        }
      }
      intersections.sort((a, b) => a - b)
      for (let i = 0; i + 1 < intersections.length; i += 2) {
        const left = Math.max(0, Math.ceil(intersections[i]! - 0.5))
        const right = Math.min(WIDTH, Math.ceil(intersections[i + 1]! - 0.5))
        floor.fill(value, y * WIDTH + left, y * WIDTH + right)
      }
    }
  }

  geometry.surfaces.forEach((surface) => rasterize(toPoints(surface.points), 1))
  geometry.obstacles.forEach((obstacle) => rasterize(toPoints(obstacle.points), 0))

  // Row sums validate every covered foot pixel, including holes between samples.
  const STRIDE = WIDTH + 1
  const rowSums = new Uint32Array(STRIDE * HEIGHT)
  for (let y = 0; y < HEIGHT; y += 1) {
    let sum = 0
    for (let x = 0; x < WIDTH; x += 1) {
      sum += floor[y * WIDTH + x]!
      rowSums[y * STRIDE + x + 1] = sum
    }
  }

  function footRows(radiusX: number, radiusY: number): readonly (readonly [number, number])[] {
    // Degenerate or non-finite footprints (radius <= 0) would divide by zero below; treat
    // them as empty support (never standable) with a fail-fast console report for authors.
    if (!Number.isFinite(radiusX) || !Number.isFinite(radiusY) || radiusY <= 0 || radiusX <= 0) {
      console.warn(`[mcs-kernel] invalid footprint radius (${radiusX}x${radiusY}) - support disabled`)
      return []
    }
    const maxDy = Math.floor(radiusY)
    const rows: [number, number][] = []
    for (let dy = -maxDy; dy <= maxDy; dy += 1) {
      const half = Math.floor(radiusX * Math.sqrt(Math.max(0, 1 - (dy / radiusY) ** 2)))
      rows.push([dy, half])
    }
    return rows
  }

  const actorRows = footRows(geometry.actorFoot.radiusX, geometry.actorFoot.radiusY)
  const plannerRows = footRows(geometry.plannerFoot.radiusX, geometry.plannerFoot.radiusY)

  function supports(p: McsPoint, rows: readonly (readonly [number, number])[]): boolean {
    if (rows.length === 0) return false // degenerate footprint: never standable
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false
    const x = Math.round(p.x)
    const y = Math.round(p.y)
    return rows.every(([dy, half]) => {
      const row = y + dy
      const left = x - half
      const right = x + half
      return (
        row >= 0 && row < HEIGHT && left >= 0 && right < WIDTH &&
        rowSums[row * STRIDE + right + 1]! - rowSums[row * STRIDE + left]! === right - left + 1
      )
    })
  }

  const canStand = (p: McsPoint): boolean => supports(p, actorRows)
  const canPlan = (p: McsPoint): boolean => supports(p, plannerRows)

  function floorPixel(x: number, y: number): boolean {
    return (
      Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 &&
      x < WIDTH && y < HEIGHT && floor[y * WIDTH + x] === 1
    )
  }

  function segment(a: McsPoint, b: McsPoint, valid: (p: McsPoint) => boolean): boolean {
    if (!valid(a) || !valid(b)) return false
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)))
    for (let i = 1; i < steps; i += 1) {
      if (!valid({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps })) {
        return false
      }
    }
    return true
  }

  const clearSegment = (a: McsPoint, b: McsPoint): boolean => segment(a, b, canStand)
  const clearCorridor = (a: McsPoint, b: McsPoint): boolean => segment(a, b, canPlan)

  const CELL = geometry.gridSize
  const COLS = Math.ceil(WIDTH / CELL)
  const ROWS = Math.ceil(HEIGHT / CELL)
  const center = (id: number): McsPoint => ({
    x: (id % COLS) * CELL + CELL / 2,
    y: Math.floor(id / COLS) * CELL + CELL / 2,
  })
  const safe = Array.from({ length: COLS * ROWS }, (_, id) => canPlan(center(id)))

  function nearest(p: McsPoint): number {
    const cx = Math.floor(p.x / CELL)
    const cy = Math.floor(p.y / CELL)
    let best = -1
    let distance = Number.POSITIVE_INFINITY
    for (let y = Math.max(0, cy - 6); y <= Math.min(ROWS - 1, cy + 6); y += 1) {
      for (let x = Math.max(0, cx - 6); x <= Math.min(COLS - 1, cx + 6); x += 1) {
        const id = y * COLS + x
        const point = center(id)
        const d = Math.hypot(point.x - p.x, point.y - p.y)
        if (safe[id] && d < distance && clearSegment(p, point)) {
          best = id
          distance = d
        }
      }
    }
    return best
  }

  function findRoute(start: McsPoint, target: McsPoint): McsPoint[] {
    if (!canStand(start) || !canStand(target)) return []
    if (clearCorridor(start, target)) return [{ ...target }]
    const from = nearest(start)
    const to = nearest(target)
    if (from < 0 || to < 0) return []
    const previous = new Int32Array(safe.length).fill(-1)
    const queue = [from]
    previous[from] = from
    for (let cursor = 0; cursor < queue.length && previous[to] === -1; cursor += 1) {
      const id = queue[cursor]!
      const x = id % COLS
      const y = Math.floor(id / COLS)
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          if ((!dx && !dy) || x + dx < 0 || x + dx >= COLS || y + dy < 0 || y + dy >= ROWS) continue
          const next = id + dy * COLS + dx
          if (!safe[next] || previous[next] !== -1 || !clearCorridor(center(id), center(next))) continue
          previous[next] = id
          queue.push(next)
        }
      }
    }
    if (previous[to] === -1) return []
    const raw: McsPoint[] = []
    for (let id = to; id !== from; id = previous[id]!) raw.push(center(id))
    raw.push(center(from))
    raw.reverse()
    const route: McsPoint[] = [{ ...raw[0]! }]
    let index = 0
    while (index + 1 < raw.length) {
      let end = index + 1
      while (end + 1 < raw.length && clearCorridor(raw[index]!, raw[end + 1]!)) end += 1
      route.push(raw[end]!)
      index = end
    }
    route.push({ ...target })
    return route
  }

  function erodedActorGrid(): Uint8Array {
    const grid = new Uint8Array(WIDTH * HEIGHT)
    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        grid[y * WIDTH + x] = canStand({ x, y }) ? 1 : 0
      }
    }
    return grid
  }

  return {
    canStand,
    canPlan,
    clearSegment,
    findRoute,
    floorPixel,
    erodedActorGrid,
    width: WIDTH,
    height: HEIGHT,
  }
}
