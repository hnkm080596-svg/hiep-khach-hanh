// Coarse 18px 8-neighbor Grid A* with anti-corner-clip guards and line-of-sight string-pulling.
// Handles arbitrary static obstacle counts and complex courtyard corridors without waypoint caps.

import type { WorldPoint } from '../../foundation/spatial25d'
import type { RectCollider, WalkablePolygonDef } from '../../world/WorldMapContract'

const GRID_CELL_PX = 18
const MAX_EXPANSIONS = 7200
const MAX_BLOCKED_GOAL_EXPANSIONS = 256
const SEARCH_MARGIN_CELLS = 46
const SNAP_MAX_RING_CELLS = 8
const SNAP_MAX_RAY_STEPS = 80
const GRID_KEY_OFFSET = 4096
const GRID_KEY_STRIDE = 8192

const RING_DIRS_16: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, idx) => {
  const rad = (idx * Math.PI * 2) / 16
  return [Math.cos(rad), Math.sin(rad)] as const
})

const CARDINAL_AND_DIAGONAL_STEPS: readonly (readonly [number, number, number])[] = [
  [1, 0, GRID_CELL_PX],
  [-1, 0, GRID_CELL_PX],
  [0, 1, GRID_CELL_PX],
  [0, -1, GRID_CELL_PX],
  [1, 1, GRID_CELL_PX * Math.SQRT2],
  [1, -1, GRID_CELL_PX * Math.SQRT2],
  [-1, 1, GRID_CELL_PX * Math.SQRT2],
  [-1, -1, GRID_CELL_PX * Math.SQRT2],
]

export interface NavigationDetourInput {
  readonly from: WorldPoint
  readonly to: WorldPoint
  readonly padding: number
  readonly obstacles: readonly WalkablePolygonDef[]
  readonly staticBoxes: readonly RectCollider[]
  readonly dynamicColliders: readonly RectCollider[]
  readonly isPointBlocked: (x: number, y: number, pad: number) => boolean
  readonly isSegmentClear: (from: WorldPoint, to: WorldPoint, pad: number) => boolean
}

interface HeapNode {
  readonly key: number
  readonly f: number
}

class MinHeap {
  private readonly items: HeapNode[] = []

  get size(): number {
    return this.items.length
  }

  push(node: HeapNode): void {
    this.items.push(node)
    this.siftUp(this.items.length - 1)
  }

  pop(): HeapNode | undefined {
    const top = this.items[0]
    const last = this.items.pop()
    if (this.items.length > 0 && last) {
      this.items[0] = last
      this.siftDown(0)
    }
    return top
  }

  private siftUp(idx: number): void {
    let i = idx
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (this.items[parent]!.f <= this.items[i]!.f) break
      const tmp = this.items[parent]!
      this.items[parent] = this.items[i]!
      this.items[i] = tmp
      i = parent
    }
  }

  private siftDown(idx: number): void {
    let i = idx
    const len = this.items.length
    while (true) {
      let smallest = i
      const left = i * 2 + 1
      const right = left + 1
      if (left < len && this.items[left]!.f < this.items[smallest]!.f) smallest = left
      if (right < len && this.items[right]!.f < this.items[smallest]!.f) smallest = right
      if (smallest === i) break
      const tmp = this.items[i]!
      this.items[i] = this.items[smallest]!
      this.items[smallest] = tmp
      i = smallest
    }
  }
}

function packKey(gx: number, gy: number): number {
  return (gy + GRID_KEY_OFFSET) * GRID_KEY_STRIDE + (gx + GRID_KEY_OFFSET)
}

function unpackCoords(key: number): readonly [number, number] {
  const gyOff = Math.floor(key / GRID_KEY_STRIDE)
  const gxOff = key - gyOff * GRID_KEY_STRIDE
  return [gxOff - GRID_KEY_OFFSET, gyOff - GRID_KEY_OFFSET]
}

function gridCellToWorld(
  gx: number,
  gy: number,
  origin: WorldPoint,
  goalGx: number,
  goalGy: number,
  goal: WorldPoint,
): WorldPoint {
  if (gx === goalGx && gy === goalGy) return goal
  return {
    x: Math.round(origin.x + gx * GRID_CELL_PX),
    y: Math.round(origin.y + gy * GRID_CELL_PX),
  }
}

function stringPullPath(
  from: WorldPoint,
  rawPath: readonly WorldPoint[],
  padding: number,
  isSegmentClear: (a: WorldPoint, b: WorldPoint, pad: number) => boolean,
): WorldPoint[] {
  if (rawPath.length <= 1) return [...rawPath]
  const pulled: WorldPoint[] = []
  let anchor = from
  let cursor = 0
  while (cursor < rawPath.length) {
    let furthest = cursor
    for (let j = rawPath.length - 1; j > cursor; j -= 1) {
      if (isSegmentClear(anchor, rawPath[j]!, padding)) {
        furthest = j
        break
      }
    }
    const nextPt = rawPath[furthest]!
    pulled.push(nextPt)
    anchor = nextPt
    cursor = furthest + 1
  }
  return pulled
}

function reconstructGridPath(
  endKey: number,
  startKey: number,
  parent: ReadonlyMap<number, number>,
  origin: WorldPoint,
  goalGx: number,
  goalGy: number,
  goal: WorldPoint,
): WorldPoint[] {
  const out: WorldPoint[] = []
  let cur = endKey
  while (cur !== startKey) {
    const [gx, gy] = unpackCoords(cur)
    out.push(gridCellToWorld(gx, gy, origin, goalGx, goalGy, goal))
    const prev = parent.get(cur)
    if (prev === undefined) break
    cur = prev
  }
  return out.reverse()
}

interface GridSearchBounds {
  readonly minGx: number
  readonly maxGx: number
  readonly minGy: number
  readonly maxGy: number
  readonly goalGx: number
  readonly goalGy: number
  readonly goalBlocked: boolean
}

function createWalkabilityChecker(
  input: NavigationDetourInput,
  bounds: GridSearchBounds,
): (gx: number, gy: number) => boolean {
  const walkCache = new Map<number, boolean>()
  const { from, to, padding, isPointBlocked } = input
  return (gx: number, gy: number): boolean => {
    if (gx < bounds.minGx || gx > bounds.maxGx || gy < bounds.minGy || gy > bounds.maxGy) {
      return false
    }
    const key = packKey(gx, gy)
    const hit = walkCache.get(key)
    if (hit !== undefined) return hit
    let ok: boolean
    if (gx === 0 && gy === 0) {
      ok = true
    } else if (gx === bounds.goalGx && gy === bounds.goalGy) {
      ok = !bounds.goalBlocked
    } else {
      const pt = gridCellToWorld(gx, gy, from, bounds.goalGx, bounds.goalGy, to)
      ok = !isPointBlocked(pt.x, pt.y, padding)
    }
    walkCache.set(key, ok)
    return ok
  }
}

function expandNeighbors(
  currentKey: number,
  bounds: GridSearchBounds,
  input: NavigationDetourInput,
  isCellWalkable: (gx: number, gy: number) => boolean,
  closed: ReadonlySet<number>,
  gScore: Map<number, number>,
  parent: Map<number, number>,
  open: MinHeap,
): void {
  const [cx, cy] = unpackCoords(currentKey)
  const curG = gScore.get(currentKey) ?? 0
  for (const [dx, dy, stepCost] of CARDINAL_AND_DIAGONAL_STEPS) {
    const nx = cx + dx
    const ny = cy + dy
    if (!isCellWalkable(nx, ny)) continue
    if (dx !== 0 && dy !== 0 && (!isCellWalkable(cx + dx, cy) || !isCellWalkable(cx, cy + dy))) {
      continue
    }
    const nKey = packKey(nx, ny)
    if (closed.has(nKey)) continue
    const tentativeG = curG + stepCost
    const prevG = gScore.get(nKey)
    if (prevG !== undefined && tentativeG >= prevG) continue
    gScore.set(nKey, tentativeG)
    parent.set(nKey, currentKey)
    const nPt = gridCellToWorld(nx, ny, input.from, bounds.goalGx, bounds.goalGy, input.to)
    open.push({ key: nKey, f: tentativeG + Math.hypot(input.to.x - nPt.x, input.to.y - nPt.y) })
  }
}

interface GridDetourResult {
  readonly path: WorldPoint[]
  readonly isDirectFallback: boolean
}

function runGridAStar(input: NavigationDetourInput): GridDetourResult {
  const { from, to, padding, isPointBlocked, isSegmentClear } = input
  const goalGx = Math.round((to.x - from.x) / GRID_CELL_PX)
  const goalGy = Math.round((to.y - from.y) / GRID_CELL_PX)
  const bounds: GridSearchBounds = {
    minGx: Math.min(0, goalGx) - SEARCH_MARGIN_CELLS,
    maxGx: Math.max(0, goalGx) + SEARCH_MARGIN_CELLS,
    minGy: Math.min(0, goalGy) - SEARCH_MARGIN_CELLS,
    maxGy: Math.max(0, goalGy) + SEARCH_MARGIN_CELLS,
    goalGx,
    goalGy,
    goalBlocked: isPointBlocked(to.x, to.y, padding),
  }
  const isCellWalkable = createWalkabilityChecker(input, bounds)
  const startKey = packKey(0, 0)
  const goalKey = packKey(goalGx, goalGy)
  const open = new MinHeap()
  const gScore = new Map<number, number>([[startKey, 0]])
  const parent = new Map<number, number>()
  const closed = new Set<number>()

  let bestKey = startKey
  let bestGoalDist = Math.hypot(to.x - from.x, to.y - from.y)
  open.push({ key: startKey, f: bestGoalDist })

  const maxExpansions = bounds.goalBlocked ? MAX_BLOCKED_GOAL_EXPANSIONS : MAX_EXPANSIONS
  for (let exp = 0; open.size > 0 && exp < maxExpansions; exp += 1) {
    const current = open.pop()!
    if (closed.has(current.key)) continue
    closed.add(current.key)

    if (!bounds.goalBlocked && current.key === goalKey) {
      bestKey = goalKey
      break
    }

    const [cx, cy] = unpackCoords(current.key)
    const cPt = gridCellToWorld(cx, cy, from, goalGx, goalGy, to)
    const distToGoal = Math.hypot(to.x - cPt.x, to.y - cPt.y)
    if (current.key !== startKey && distToGoal < bestGoalDist) {
      bestGoalDist = distToGoal
      bestKey = current.key
    }

    expandNeighbors(current.key, bounds, input, isCellWalkable, closed, gScore, parent, open)
  }

  if (bestKey === startKey || (!bounds.goalBlocked && bestKey !== goalKey)) {
    return { path: [to], isDirectFallback: true }
  }
  const raw = reconstructGridPath(bestKey, startKey, parent, from, goalGx, goalGy, to)
  return { path: stringPullPath(from, raw, padding, isSegmentClear), isDirectFallback: false }
}

function findNearestWalkableGoal(
  from: WorldPoint,
  to: WorldPoint,
  padding: number,
  isPointBlocked: (x: number, y: number, pad: number) => boolean,
): WorldPoint | null {
  // Check concentric walkable rings around clicked point first so shore edges nearest cursor win.
  for (let ring = 1; ring <= SNAP_MAX_RING_CELLS; ring += 1) {
    const radius = ring * GRID_CELL_PX
    let bestPt: WorldPoint | null = null
    let bestFromDistSq = Number.POSITIVE_INFINITY
    for (const [dx, dy] of RING_DIRS_16) {
      const cx = to.x + dx * radius
      const cy = to.y + dy * radius
      if (isPointBlocked(cx, cy, padding)) continue
      const dSq = (cx - from.x) * (cx - from.x) + (cy - from.y) * (cy - from.y)
      if (dSq < bestFromDistSq) {
        bestFromDistSq = dSq
        bestPt = { x: cx, y: cy }
      }
    }
    if (bestPt) return bestPt
  }

  // Deep obstacle or open coastal water: walk back along to -> from ray and refine shore edge.
  const totalDist = Math.hypot(to.x - from.x, to.y - from.y)
  if (totalDist <= 1e-3) return null
  const steps = Math.min(SNAP_MAX_RAY_STEPS, Math.max(4, Math.ceil(totalDist / GRID_CELL_PX)))
  for (let s = 1; s <= steps; s += 1) {
    const tClear = Math.max(0, 1 - s / steps)
    const cx = from.x + (to.x - from.x) * tClear
    const cy = from.y + (to.y - from.y) * tClear
    if (isPointBlocked(cx, cy, padding)) continue
    let loT = tClear
    let hiT = 1 - (s - 1) / steps
    for (let iter = 0; iter < 4; iter += 1) {
      const midT = (loT + hiT) * 0.5
      const mx = from.x + (to.x - from.x) * midT
      const my = from.y + (to.y - from.y) * midT
      if (isPointBlocked(mx, my, padding)) hiT = midT
      else loT = midT
    }
    return {
      x: from.x + (to.x - from.x) * loT,
      y: from.y + (to.y - from.y) * loT,
    }
  }
  return null
}

function resolveNavigationDetourPath(input: NavigationDetourInput): GridDetourResult {
  const { from, to, padding, isPointBlocked, isSegmentClear } = input
  if (!isPointBlocked(to.x, to.y, padding)) {
    if (isSegmentClear(from, to, padding)) {
      return { path: [to], isDirectFallback: false }
    }
    return runGridAStar(input)
  }
  const snapped = findNearestWalkableGoal(from, to, padding, isPointBlocked)
  if (snapped) {
    if (Math.hypot(snapped.x - from.x, snapped.y - from.y) <= padding || isSegmentClear(from, snapped, padding)) {
      return { path: [snapped], isDirectFallback: false }
    }
    return runGridAStar({ ...input, to: snapped })
  }
  return runGridAStar(input)
}

interface CachedDetourEntry {
  readonly topologyRevision: number
  readonly targetX: number
  readonly targetY: number
  readonly padding: number
  readonly isDirectFallback: boolean
  readonly isDirectClear?: boolean
  lastCheckedX: number
  lastCheckedY: number
  path: WorldPoint[]
}

const MAX_DETOUR_CACHE_ENTRIES = 64

function evictOldestDetourEntry(cache: Map<string, CachedDetourEntry>, keepKey: string): void {
  if (cache.has(keepKey)) return
  while (cache.size >= MAX_DETOUR_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value
    if (oldest === undefined) break
    cache.delete(oldest)
  }
}

function storeDirectClearEntry(
  cache: Map<string, CachedDetourEntry>,
  cacheKey: string,
  topologyRevision: number,
  from: WorldPoint,
  to: WorldPoint,
  padding: number,
): void {
  evictOldestDetourEntry(cache, cacheKey)
  cache.set(cacheKey, {
    topologyRevision,
    targetX: to.x,
    targetY: to.y,
    padding,
    isDirectFallback: false,
    isDirectClear: true,
    lastCheckedX: from.x,
    lastCheckedY: from.y,
    path: [to],
  })
}

function canAdvanceCachedWaypoint(
  from: WorldPoint,
  currentWp: WorldPoint,
  nextWp: WorldPoint,
  padding: number,
  isSegmentClear: (a: WorldPoint, b: WorldPoint, pad: number) => boolean,
): boolean {
  const dist = Math.hypot(currentWp.x - from.x, currentWp.y - from.y)
  if (dist > 16) return false
  return dist <= 6 || isSegmentClear(from, nextWp, padding)
}

function tryResolveCachedEntry(
  cache: Map<string, CachedDetourEntry>,
  cacheKey: string,
  topologyRevision: number,
  cached: CachedDetourEntry,
  input: NavigationDetourInput,
): WorldPoint | null {
  const { from, to, padding, isPointBlocked, isSegmentClear } = input
  if (cached.isDirectClear) {
    const moved = Math.hypot(from.x - cached.lastCheckedX, from.y - cached.lastCheckedY)
    const sameExactTarget = Math.hypot(cached.targetX - to.x, cached.targetY - to.y) <= 4
    if (sameExactTarget && moved > 0.05 && moved < 24) {
      return cached.path[0] ?? to
    }
    return null
  }
  if (cached.isDirectFallback) {
    if (Math.hypot(from.x - cached.lastCheckedX, from.y - cached.lastCheckedY) < 48) {
      return cached.path[0] ?? to
    }
    return null
  }
  let shifted = false
  while (
    cached.path.length > 1 &&
    canAdvanceCachedWaypoint(from, cached.path[0]!, cached.path[1]!, padding, isSegmentClear)
  ) {
    cached.path.shift()
    shifted = true
  }
  const wp = cached.path[0]
  if (!wp) return null
  const reachedPartialEnd =
    cached.path.length === 1 &&
    Math.hypot(wp.x - from.x, wp.y - from.y) <= 8 &&
    Math.hypot(wp.x - to.x, wp.y - to.y) > padding * 2
  if (reachedPartialEnd) return null

  const movedSinceCheck = Math.hypot(from.x - cached.lastCheckedX, from.y - cached.lastCheckedY) >= 24
  if (cached.path.length > 1 && !shifted && !movedSinceCheck) {
    return wp
  }
  if (!isPointBlocked(to.x, to.y, padding) && isSegmentClear(from, to, padding)) {
    storeDirectClearEntry(cache, cacheKey, topologyRevision, from, to, padding)
    return to
  }
  cached.lastCheckedX = from.x
  cached.lastCheckedY = from.y
  if (isSegmentClear(from, wp, padding)) {
    return wp
  }
  return null
}

export class DetourWaypointCache {
  private readonly entries = new Map<string, CachedDetourEntry>()

  clear(): void {
    this.entries.clear()
  }

  invalidate(cacheKey: string): void {
    this.entries.delete(cacheKey)
  }

  resolve(
    cacheKey: string,
    topologyRevision: number,
    input: NavigationDetourInput,
  ): WorldPoint {
    const { from, to, padding, isPointBlocked, isSegmentClear } = input
    if (Math.hypot(to.x - from.x, to.y - from.y) <= padding * 2) return to

    const cached = this.entries.get(cacheKey)
    if (
      cached &&
      cached.topologyRevision === topologyRevision &&
      cached.padding === padding &&
      Math.hypot(cached.targetX - to.x, cached.targetY - to.y) <= 20
    ) {
      const hit = tryResolveCachedEntry(this.entries, cacheKey, topologyRevision, cached, input)
      if (hit !== null) return hit
    }

    if (!isPointBlocked(to.x, to.y, padding) && isSegmentClear(from, to, padding)) {
      storeDirectClearEntry(this.entries, cacheKey, topologyRevision, from, to, padding)
      return to
    }
    evictOldestDetourEntry(this.entries, cacheKey)
    const res = resolveNavigationDetourPath(input)
    this.entries.set(cacheKey, {
      topologyRevision,
      targetX: to.x,
      targetY: to.y,
      padding,
      isDirectFallback: res.isDirectFallback,
      lastCheckedX: from.x,
      lastCheckedY: from.y,
      path: res.path,
    })
    return res.path[0] ?? to
  }
}
