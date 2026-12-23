// Obstacle-avoiding A* pathfinding and zero-GC arc-length spline LUT for Guiding Wind.

import * as THREE from 'three'
import type { WorldPoint } from '@/core/foundation/spatial25d'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

const DEFAULT_CELL_PX = 36
const MAX_ASTAR_EXPANSIONS = 8000
const LUT_SAMPLE_COUNT = 256
const MAX_CTRL_POINTS = 64
const SPLINE_HEIGHT_OFFSET = 0.14
const PASSED_WAYPOINT_RADIUS_SQ = 30 * 30

const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
]

function isCorePointWalkable(
  x: number,
  y: number,
  zoneDef: WorldZoneDef | null,
  heightfield: Ws3dHeightfield | null,
  coordMapper: Ws3dCoordMapper,
): boolean {
  if (
    zoneDef &&
    (x < 16 || x > zoneDef.width - 16 || y < 16 || y > zoneDef.height - 16 || isZonePointBlocked(zoneDef, x, y, 4))
  ) {
    return false
  }
  if (heightfield) {
    const w = coordMapper.coreToWorldXZ(x, y)
    if (!heightfield.isWalkable(w.wx, w.wz)) return false
  }
  return true
}

function isSegmentWalkable(
  a: WorldPoint,
  b: WorldPoint,
  stepPx: number,
  walkableFn: (x: number, y: number) => boolean,
): boolean {
  const dist = Math.hypot(b.x - a.x, b.y - a.y)
  if (dist <= stepPx * 0.5) return true
  const steps = Math.max(2, Math.ceil(dist / stepPx))
  for (let i = 1; i < steps; i += 1) {
    const t = i / steps
    if (!walkableFn(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false
  }
  return true
}

function findNearestWalkableCell(
  gx: number,
  gy: number,
  cols: number,
  rows: number,
  isBlockedCell: (cx: number, cy: number) => boolean,
): { readonly gx: number; readonly gy: number } | null {
  const clX = Math.max(0, Math.min(cols - 1, gx))
  const clY = Math.max(0, Math.min(rows - 1, gy))
  if (!isBlockedCell(clX, clY)) return { gx: clX, gy: clY }
  for (let r = 1; r <= 4; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue
        const nx = clX + dx
        const ny = clY + dy
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !isBlockedCell(nx, ny)) {
          return { gx: nx, gy: ny }
        }
      }
    }
  }
  return null
}

function smoothWaypoints(
  rawPoints: readonly WorldPoint[],
  walkableFn: (x: number, y: number) => boolean,
): readonly WorldPoint[] {
  if (rawPoints.length <= 2) return rawPoints
  const out: WorldPoint[] = [rawPoints[0]!]
  let anchorIdx = 0
  while (anchorIdx < rawPoints.length - 1) {
    let nextIdx = rawPoints.length - 1
    while (nextIdx > anchorIdx + 1) {
      if (isSegmentWalkable(rawPoints[anchorIdx]!, rawPoints[nextIdx]!, 10, walkableFn)) break
      nextIdx -= 1
    }
    out.push(rawPoints[nextIdx]!)
    anchorIdx = nextIdx
  }
  return out
}

function pushOpenMinHeap(heapIdx: number[], heapF: number[], idx: number, f: number): void {
  let pos = heapIdx.length
  heapIdx.push(idx)
  heapF.push(f)
  while (pos > 0) {
    const parentPos = (pos - 1) >> 1
    if (heapF[parentPos]! <= f) break
    heapIdx[pos] = heapIdx[parentPos]!
    heapF[pos] = heapF[parentPos]!
    pos = parentPos
  }
  heapIdx[pos] = idx
  heapF[pos] = f
}

function popOpenMinHeap(heapIdx: number[], heapF: number[]): number {
  const topIdx = heapIdx[0]!
  const lastIdx = heapIdx.pop()!
  const lastF = heapF.pop()!
  const len = heapIdx.length
  if (len === 0) return topIdx
  let pos = 0
  while (true) {
    const left = (pos << 1) + 1
    if (left >= len) break
    const right = left + 1
    const bestChild = right < len && heapF[right]! < heapF[left]! ? right : left
    if (lastF <= heapF[bestChild]!) break
    heapIdx[pos] = heapIdx[bestChild]!
    heapF[pos] = heapF[bestChild]!
    pos = bestChild
  }
  heapIdx[pos] = lastIdx
  heapF[pos] = lastF
  return topIdx
}

function reconstructAStarPath(
  goalIdx: number,
  cols: number,
  cellPx: number,
  parent: Int32Array,
): readonly WorldPoint[] {
  const pts: WorldPoint[] = []
  let step = goalIdx
  while (step !== -1) {
    pts.push({ x: ((step % cols) + 0.5) * cellPx, y: (Math.floor(step / cols) + 0.5) * cellPx })
    step = parent[step]!
  }
  pts.reverse()
  return pts
}

function runGridAStar(input: {
  readonly cols: number
  readonly rows: number
  readonly cellPx: number
  readonly startCell: { readonly gx: number; readonly gy: number }
  readonly goalCell: { readonly gx: number; readonly gy: number }
  readonly isBlockedCell: (gx: number, gy: number) => boolean
}): readonly WorldPoint[] | null {
  const { cols, rows, cellPx, startCell, goalCell, isBlockedCell } = input
  const total = cols * rows
  const gScore = new Float64Array(total).fill(Infinity)
  const parent = new Int32Array(total).fill(-1)
  const closed = new Uint8Array(total)
  const startIdx = startCell.gy * cols + startCell.gx
  const goalIdx = goalCell.gy * cols + goalCell.gx
  gScore[startIdx] = 0
  const openIdx: number[] = []
  const openF: number[] = []
  pushOpenMinHeap(openIdx, openF, startIdx, 0)
  let expansions = 0
  while (openIdx.length > 0 && expansions < MAX_ASTAR_EXPANSIONS) {
    const cur = popOpenMinHeap(openIdx, openF)
    if (cur === goalIdx) return reconstructAStarPath(goalIdx, cols, cellPx, parent)
    if (closed[cur] === 1) continue
    closed[cur] = 1
    expansions += 1
    const cx = cur % cols
    const cy = Math.floor(cur / cols)
    for (const [dx, dy, cost] of NEIGHBORS) {
      const nx = cx + dx
      const ny = cy + dy
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || isBlockedCell(nx, ny)) continue
      const diagBlocked = dx !== 0 && dy !== 0 && (isBlockedCell(cx + dx, cy) || isBlockedCell(cx, cy + dy))
      const nIdx = ny * cols + nx
      if (diagBlocked || closed[nIdx] === 1) continue
      const tentativeG = gScore[cur]! + cost
      if (tentativeG < gScore[nIdx]!) {
        parent[nIdx] = cur
        gScore[nIdx] = tentativeG
        pushOpenMinHeap(openIdx, openF, nIdx, tentativeG + Math.hypot(goalCell.gx - nx, goalCell.gy - ny))
      }
    }
  }
  return null
}

/** Computes obstacle-avoiding Guiding Wind waypoints in core px coordinates. */
export function computeGuidingWindWaypoints(input: {
  readonly startCore: WorldPoint
  readonly goalCore: WorldPoint
  readonly zoneDef?: WorldZoneDef | null
  readonly heightfield?: Ws3dHeightfield | null
  readonly coordMapper?: Ws3dCoordMapper
  readonly cellSizePx?: number
}): readonly WorldPoint[] {
  const { startCore, goalCore, zoneDef = null, heightfield = null } = input
  const mapper = input.coordMapper ?? DEFAULT_WS3D_COORD_MAPPER
  const cellPx = input.cellSizePx ?? DEFAULT_CELL_PX
  const walkableFn = (x: number, y: number): boolean => isCorePointWalkable(x, y, zoneDef, heightfield, mapper)
  if (isSegmentWalkable(startCore, goalCore, 14, walkableFn)) return [startCore, goalCore]

  const cols = Math.max(4, Math.ceil((zoneDef?.width ?? 4096) / cellPx))
  const rows = Math.max(4, Math.ceil((zoneDef?.height ?? 2560) / cellPx))
  const blockedCache = new Int8Array(cols * rows).fill(-1)
  const isBlockedCell = (gx: number, gy: number): boolean => {
    const idx = gy * cols + gx
    const cached = blockedCache[idx]
    if (cached !== -1) return cached === 1
    const blocked = !walkableFn((gx + 0.5) * cellPx, (gy + 0.5) * cellPx)
    blockedCache[idx] = blocked ? 1 : 0
    return blocked
  }
  const sCell = findNearestWalkableCell(Math.floor(startCore.x / cellPx), Math.floor(startCore.y / cellPx), cols, rows, isBlockedCell)
  const gCell = findNearestWalkableCell(Math.floor(goalCore.x / cellPx), Math.floor(goalCore.y / cellPx), cols, rows, isBlockedCell)
  if (!sCell || !gCell) return [startCore, goalCore]
  const gridPts = runGridAStar({ cols, rows, cellPx, startCell: sCell, goalCell: gCell, isBlockedCell })
  if (!gridPts || gridPts.length === 0) return [startCore, goalCore]
  return smoothWaypoints([startCore, ...gridPts.slice(1, -1), goalCore], walkableFn)
}

/**
 * Prunes already-passed leading waypoints every frame so the wayfinding spline
 * always leads strictly forward from the hero's feet (prevents stale 180-degree flips).
 */
export function prunePassedWaypoints(
  waypoints: readonly WorldPoint[],
  heroCoreX: number,
  heroCoreY: number,
): readonly WorldPoint[] {
  if (waypoints.length <= 2) return waypoints
  let startIdx = 0
  while (startIdx + 2 < waypoints.length) {
    const wp0 = waypoints[startIdx]!
    const wp1 = waypoints[startIdx + 1]!
    const wp2 = waypoints[startIdx + 2]!
    const segX = wp1.x - wp0.x
    const segY = wp1.y - wp0.y
    const segLenSq = segX * segX + segY * segY
    const hx = heroCoreX - wp0.x
    const hy = heroCoreY - wp0.y
    const bx = heroCoreX - wp1.x
    const by = heroCoreY - wp1.y
    const passedWp1 = segLenSq <= 1e-4 || hx * segX + hy * segY >= segLenSq
    const nearWp1 = bx * bx + by * by <= PASSED_WAYPOINT_RADIUS_SQ
    const nextSegX = wp2.x - wp1.x
    const nextSegY = wp2.y - wp1.y
    const wp1BehindTowardNext =
      bx * nextSegX + by * nextSegY > 0 &&
      (wp1.x - heroCoreX) * (wp2.x - heroCoreX) + (wp1.y - heroCoreY) * (wp2.y - heroCoreY) <= 0
    if (passedWp1 || nearWp1 || wp1BehindTowardNext) startIdx += 1
    else break
  }
  if (startIdx === 0) return waypoints
  return [{ x: heroCoreX, y: heroCoreY }, ...waypoints.slice(startIdx + 1)]
}

function evalCentripetalCatmullRomAxis(
  p0: number, p1: number, p2: number, p3: number,
  t0: number, t1: number, t2: number, t3: number, t: number,
): number {
  const a1 = ((t1 - t) * p0 + (t - t0) * p1) / Math.max(1e-4, t1 - t0)
  const a2 = ((t2 - t) * p1 + (t - t1) * p2) / Math.max(1e-4, t2 - t1)
  const a3 = ((t3 - t) * p2 + (t - t2) * p3) / Math.max(1e-4, t3 - t2)
  const b1 = ((t2 - t) * a1 + (t - t0) * a2) / Math.max(1e-4, t2 - t0)
  const b2 = ((t3 - t) * a2 + (t - t1) * a3) / Math.max(1e-4, t3 - t1)
  return ((t2 - t) * b1 + (t - t1) * b2) / Math.max(1e-4, t2 - t1)
}

/** Zero-allocation centripetal Catmull-Rom arc-length spline LUT for Kim Tuyen Dan Lo. */
export class GuidingWindSplineLut {
  public totalLength = 0
  private readonly ctrlX = new Float32Array(MAX_CTRL_POINTS)
  private readonly ctrlZ = new Float32Array(MAX_CTRL_POINTS)
  private readonly segCumChord = new Float32Array(MAX_CTRL_POINTS)
  private readonly sampleX = new Float32Array(LUT_SAMPLE_COUNT)
  private readonly sampleY = new Float32Array(LUT_SAMPLE_COUNT)
  private readonly sampleZ = new Float32Array(LUT_SAMPLE_COUNT)
  private readonly cumDist = new Float32Array(LUT_SAMPLE_COUNT)

  private populateControlPoints(
    cachedWaypoints: readonly WorldPoint[],
    targetCore: WorldPoint,
    heroCoreX: number,
    heroCoreY: number,
    coordMapper: Ws3dCoordMapper,
  ): number {
    const hasWaypoints = cachedWaypoints.length >= 2
    const rawCount = hasWaypoints ? cachedWaypoints.length : 2
    const step = rawCount > MAX_CTRL_POINTS ? (rawCount - 1) / (MAX_CTRL_POINTS - 1) : 1
    const count = Math.min(MAX_CTRL_POINTS, rawCount)

    for (let i = 0; i < count; i += 1) {
      const srcIdx = i === count - 1 ? rawCount - 1 : Math.round(i * step)
      const pt = i === 0 ? { x: heroCoreX, y: heroCoreY } : hasWaypoints ? cachedWaypoints[srcIdx]! : targetCore
      const w = coordMapper.coreToWorldXZ(pt.x, pt.y)
      this.ctrlX[i] = w.wx
      this.ctrlZ[i] = w.wz
    }
    return count
  }

  private buildChordOffsets(segs: number): number {
    this.segCumChord[0] = 0
    let totalChord = 0
    for (let i = 0; i < segs; i += 1) {
      const chord = Math.hypot(this.ctrlX[i + 1]! - this.ctrlX[i]!, this.ctrlZ[i + 1]! - this.ctrlZ[i]!)
      totalChord += Math.max(1e-4, chord)
      this.segCumChord[i + 1] = totalChord
    }
    return totalChord
  }

  public rebuild(
    cachedWaypoints: readonly WorldPoint[],
    targetCore: WorldPoint,
    heroCoreX: number,
    heroCoreY: number,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): boolean {
    const count = this.populateControlPoints(cachedWaypoints, targetCore, heroCoreX, heroCoreY, coordMapper)
    const segs = count - 1
    if (segs < 1) {
      this.totalLength = 0
      return false
    }

    const totalChord = this.buildChordOffsets(segs)
    let prevX = this.ctrlX[0]!
    let prevY = groundHeightFn(prevX, this.ctrlZ[0]!) + SPLINE_HEIGHT_OFFSET
    let prevZ = this.ctrlZ[0]!
    let accDist = 0
    let segIdx = 0

    for (let s = 0; s < LUT_SAMPLE_COUNT; s += 1) {
      const targetChord = (s / (LUT_SAMPLE_COUNT - 1)) * totalChord
      while (segIdx < segs - 1 && this.segCumChord[segIdx + 1]! < targetChord) {
        segIdx += 1
      }
      const segStart = this.segCumChord[segIdx]!
      const segSpan = Math.max(1e-4, this.segCumChord[segIdx + 1]! - segStart)
      const localT = Math.max(0, Math.min(1, (targetChord - segStart) / segSpan))

      const x1 = this.ctrlX[segIdx]!; const z1 = this.ctrlZ[segIdx]!
      const x2 = this.ctrlX[segIdx + 1]!; const z2 = this.ctrlZ[segIdx + 1]!
      const x0 = segIdx > 0 ? this.ctrlX[segIdx - 1]! : 2 * x1 - x2
      const z0 = segIdx > 0 ? this.ctrlZ[segIdx - 1]! : 2 * z1 - z2
      const x3 = segIdx + 2 <= segs ? this.ctrlX[segIdx + 2]! : 2 * x2 - x1
      const z3 = segIdx + 2 <= segs ? this.ctrlZ[segIdx + 2]! : 2 * z2 - z1

      // Centripetal Catmull-Rom (alpha = 0.5): knot spacing dt = sqrt(max(1e-4, chordDist)).
      const t0 = 0
      const t1 = Math.sqrt(Math.max(1e-4, Math.hypot(x1 - x0, z1 - z0)))
      const t2 = t1 + Math.sqrt(Math.max(1e-4, Math.hypot(x2 - x1, z2 - z1)))
      const t3 = t2 + Math.sqrt(Math.max(1e-4, Math.hypot(x3 - x2, z3 - z2)))
      const t = t1 + (t2 - t1) * localT

      const wx = evalCentripetalCatmullRomAxis(x0, x1, x2, x3, t0, t1, t2, t3, t)
      const wz = evalCentripetalCatmullRomAxis(z0, z1, z2, z3, t0, t1, t2, t3, t)
      const wy = groundHeightFn(wx, wz) + SPLINE_HEIGHT_OFFSET

      if (s > 0) accDist += Math.hypot(wx - prevX, wy - prevY, wz - prevZ)
      this.sampleX[s] = wx; this.sampleY[s] = wy; this.sampleZ[s] = wz; this.cumDist[s] = accDist
      prevX = wx; prevY = wy; prevZ = wz
    }

    this.totalLength = accDist
    return accDist > 0.25
  }

  public sampleAtDistance(distMeters: number, outPos: THREE.Vector3, outTan: THREE.Vector3): void {
    const total = this.totalLength
    if (total <= 1e-4) {
      outPos.set(this.sampleX[0]!, this.sampleY[0]!, this.sampleZ[0]!)
      outTan.set(0, 0, 1)
      return
    }
    const clamped = Math.max(0, Math.min(total, distMeters))
    let lo = 0
    let hi = LUT_SAMPLE_COUNT - 1
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1
      if (this.cumDist[mid]! <= clamped) lo = mid
      else hi = mid
    }
    const d0 = this.cumDist[lo]!
    const d1 = this.cumDist[hi]!
    const frac = d1 > d0 ? (clamped - d0) / (d1 - d0) : 0

    const x0 = this.sampleX[lo]!
    const y0 = this.sampleY[lo]!
    const z0 = this.sampleZ[lo]!
    const x1 = this.sampleX[hi]!
    const y1 = this.sampleY[hi]!
    const z1 = this.sampleZ[hi]!

    outPos.set(x0 + (x1 - x0) * frac, y0 + (y1 - y0) * frac, z0 + (z1 - z0) * frac)
    outTan.set(x1 - x0, y1 - y0, z1 - z0)
    const len = outTan.length()
    if (len > 1e-4) outTan.divideScalar(len)
    else outTan.set(0, 0, 1)
  }
}
