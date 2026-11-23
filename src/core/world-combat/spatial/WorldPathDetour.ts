// Lightweight polygon-corner A*/Dijkstra detour resolver for 2.5D world steering.
// Ensures players and enemies smoothly bypass obstacles (wells, houses, brooks, bridges) without stalling.

import type { WorldPoint } from '../../foundation/spatial25d'
import type { RectCollider, WalkablePolygonDef } from '../../world/WorldMapContract'

const CORNER_OFFSET_EXTRA_PX = 12
const DEDUPE_WAYPOINT_MIN_DIST_PX = 20
const MAX_DETOUR_WAYPOINTS = 56
const SEARCH_MARGIN_PX = 420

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

function tryPushWaypoint(
  x: number,
  y: number,
  bounds: readonly [number, number, number, number],
  padding: number,
  isPointBlocked: (x: number, y: number, pad: number) => boolean,
  out: WorldPoint[],
): void {
  if (out.length >= MAX_DETOUR_WAYPOINTS) return
  if (x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3]) return
  if (isPointBlocked(x, y, padding)) return
  for (const existing of out) {
    if (Math.hypot(existing.x - x, existing.y - y) < DEDUPE_WAYPOINT_MIN_DIST_PX) return
  }
  out.push({ x: Math.round(x), y: Math.round(y) })
}

function addVertexOffsets(
  vx: number,
  vy: number,
  offset: number,
  bounds: readonly [number, number, number, number],
  padding: number,
  isPointBlocked: (x: number, y: number, pad: number) => boolean,
  out: WorldPoint[],
): void {
  tryPushWaypoint(vx - offset, vy - offset, bounds, padding, isPointBlocked, out)
  tryPushWaypoint(vx + offset, vy - offset, bounds, padding, isPointBlocked, out)
  tryPushWaypoint(vx + offset, vy + offset, bounds, padding, isPointBlocked, out)
  tryPushWaypoint(vx - offset, vy + offset, bounds, padding, isPointBlocked, out)
}

function collectCornerWaypoints(input: NavigationDetourInput): WorldPoint[] {
  const { from, to, padding, obstacles, staticBoxes, dynamicColliders, isPointBlocked } = input
  const minX = Math.min(from.x, to.x) - SEARCH_MARGIN_PX
  const minY = Math.min(from.y, to.y) - SEARCH_MARGIN_PX
  const maxX = Math.max(from.x, to.x) + SEARCH_MARGIN_PX
  const maxY = Math.max(from.y, to.y) + SEARCH_MARGIN_PX
  const bounds: readonly [number, number, number, number] = [minX, minY, maxX, maxY]
  const offset = padding + CORNER_OFFSET_EXTRA_PX
  const out: WorldPoint[] = []

  for (const poly of obstacles) {
    for (const [vx, vy] of poly.points) {
      addVertexOffsets(vx, vy, offset, bounds, padding, isPointBlocked, out)
    }
  }
  for (const box of [...staticBoxes, ...dynamicColliders]) {
    addVertexOffsets(box.x, box.y, offset, bounds, padding, isPointBlocked, out)
    addVertexOffsets(box.x + box.width, box.y, offset, bounds, padding, isPointBlocked, out)
    addVertexOffsets(box.x + box.width, box.y + box.height, offset, bounds, padding, isPointBlocked, out)
    addVertexOffsets(box.x, box.y + box.height, offset, bounds, padding, isPointBlocked, out)
  }
  return out
}

function reconstructPath(nodes: readonly WorldPoint[], parent: Int32Array, endIdx: number): WorldPoint[] {
  const reversed: WorldPoint[] = []
  let curr = endIdx
  while (curr > 0) {
    reversed.push(nodes[curr]!)
    curr = parent[curr] ?? 0
  }
  return reversed.reverse()
}

function pickBestUnblockedOrClosestNode(
  nodes: readonly WorldPoint[],
  dist: Float64Array,
  goalIdx: number,
  goalPt: WorldPoint,
): number {
  if (goalIdx >= 0 && dist[goalIdx]! < Number.POSITIVE_INFINITY) return goalIdx
  let bestIdx = -1
  let bestGoalDist = Number.POSITIVE_INFINITY
  for (let i = 1; i < nodes.length; i += 1) {
    if (dist[i]! >= Number.POSITIVE_INFINITY) continue
    const d = Math.hypot(goalPt.x - nodes[i]!.x, goalPt.y - nodes[i]!.y)
    if (d < bestGoalDist) {
      bestGoalDist = d
      bestIdx = i
    }
  }
  return bestIdx
}

function runLazyVisibilityDijkstra(
  nodes: readonly WorldPoint[],
  goalIdx: number,
  goalPt: WorldPoint,
  padding: number,
  isSegmentClear: (a: WorldPoint, b: WorldPoint, pad: number) => boolean,
): WorldPoint[] {
  const n = nodes.length
  const dist = new Float64Array(n).fill(Number.POSITIVE_INFINITY)
  const parent = new Int32Array(n).fill(-1)
  const visited = new Uint8Array(n)
  dist[0] = 0

  for (let iter = 0; iter < n; iter += 1) {
    let u = -1
    let bestF = Number.POSITIVE_INFINITY
    for (let i = 0; i < n; i += 1) {
      if (visited[i] || dist[i]! >= Number.POSITIVE_INFINITY) continue
      const h = Math.hypot(goalPt.x - nodes[i]!.x, goalPt.y - nodes[i]!.y)
      if (dist[i]! + h < bestF) {
        bestF = dist[i]! + h
        u = i
      }
    }
    if (u < 0 || u === goalIdx) break
    visited[u] = 1
    const uPt = nodes[u]!

    for (let v = 1; v < n; v += 1) {
      if (visited[v]) continue
      const vPt = nodes[v]!
      const cand = dist[u]! + Math.hypot(vPt.x - uPt.x, vPt.y - uPt.y)
      if (cand >= dist[v]!) continue
      if (isSegmentClear(uPt, vPt, padding)) {
        dist[v] = cand
        parent[v] = u
      }
    }
  }

  const endIdx = pickBestUnblockedOrClosestNode(nodes, dist, goalIdx, goalPt)
  return endIdx > 0 ? reconstructPath(nodes, parent, endIdx) : [goalPt]
}

function resolveNavigationDetourPath(input: NavigationDetourInput): WorldPoint[] {
  const { from, to, padding, isPointBlocked, isSegmentClear } = input
  const goalBlocked = isPointBlocked(to.x, to.y, padding)
  if (!goalBlocked && isSegmentClear(from, to, padding)) {
    return [to]
  }

  const corners = collectCornerWaypoints(input)
  if (corners.length === 0) return [to]

  const nodes: WorldPoint[] = [from, ...corners]
  let goalIdx = -1
  if (!goalBlocked) {
    goalIdx = nodes.length
    nodes.push(to)
  }
  return runLazyVisibilityDijkstra(nodes, goalIdx, to, padding, isSegmentClear)
}

interface CachedDetourEntry {
  readonly topologyRevision: number
  readonly targetX: number
  readonly targetY: number
  readonly padding: number
  path: WorldPoint[]
}

export class DetourWaypointCache {
  private readonly entries = new Map<string, CachedDetourEntry>()

  resolve(
    cacheKey: string,
    topologyRevision: number,
    input: NavigationDetourInput,
  ): WorldPoint {
    const { from, to, padding, isPointBlocked, isSegmentClear } = input
    if (Math.hypot(to.x - from.x, to.y - from.y) <= padding * 2) return to
    if (!isPointBlocked(to.x, to.y, padding) && isSegmentClear(from, to, padding)) {
      this.entries.delete(cacheKey)
      return to
    }
    const cached = this.entries.get(cacheKey)
    if (
      cached &&
      cached.topologyRevision === topologyRevision &&
      cached.padding === padding &&
      Math.hypot(cached.targetX - to.x, cached.targetY - to.y) <= 20
    ) {
      while (cached.path.length > 1 && Math.hypot(cached.path[0]!.x - from.x, cached.path[0]!.y - from.y) <= 16) {
        cached.path.shift()
      }
      if (cached.path[0] && (cached.path.length === 1 || isSegmentClear(from, cached.path[0], padding))) {
        return cached.path[0]
      }
    }
    if (this.entries.size >= 24) this.entries.clear()
    const path = resolveNavigationDetourPath(input)
    this.entries.set(cacheKey, { topologyRevision, targetX: to.x, targetY: to.y, padding, path })
    return path[0] ?? to
  }
}
