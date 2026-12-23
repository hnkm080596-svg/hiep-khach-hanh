// Authoritative world walkability checks, axis-separated sliding movement, and portal transitions.

import {
  WORLD_25D_GROUND_Y_RATIO,
  WORLD_BORDER_MARGIN_PX,
  type WorldDirection,
  type WorldPoint,
} from '../foundation/spatial25d'
import type { ZoneId } from '../foundation/ids'
import type {
  PlayerWorldState,
  WalkablePolygonDef,
  WorldActionOutcome,
  WorldZoneDef,
  ZoneWalkabilityPort,
} from './WorldMapContract'
import {
  getWorldZone,
  getZoneGroundManifest,
  getZonePortals,
  has25dGroundForZone,
} from './WorldZoneRegistry'

const VALID_DIRECTIONS = new Set<WorldDirection>([
  'north',
  'north-east',
  'east',
  'south-east',
  'south',
  'south-west',
  'west',
  'north-west',
])

const MAX_WALL_SLIDE_STEP_PX = 42
const DEFAULT_COLLISION_PADDING_PX = 14

const polygonBoundsCache = new WeakMap<WalkablePolygonDef, readonly [number, number, number, number]>()
const SPATIAL_CELL_PX = 128
const SPATIAL_GRID_THRESHOLD = 8
const SPATIAL_MAX_CELL_SPAN = 64
const SPATIAL_COORD_BIAS = 32768
const SPATIAL_KEY_STRIDE = 65536

interface PolygonSpatialGrid {
  readonly boundsList: readonly (readonly [number, number, number, number])[]
  readonly unindexed: boolean
  readonly cells: Map<number, number[]>
  readonly globalIndices: number[]
}

const polygonGridCache = new WeakMap<readonly WalkablePolygonDef[], PolygonSpatialGrid>()

function getPolygonBounds(poly: WalkablePolygonDef): readonly [number, number, number, number] {
  let bounds = polygonBoundsCache.get(poly)
  if (bounds) return bounds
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
  bounds = [minX, minY, maxX, maxY]
  polygonBoundsCache.set(poly, bounds)
  return bounds
}

function insertPolygonIntoGridCells(
  cells: Map<number, number[]>,
  globalIndices: number[],
  index: number,
  bounds: readonly [number, number, number, number],
): void {
  const [minX, minY, maxX, maxY] = bounds
  if (maxX < minX || maxY < minY) return
  const cMinX = Math.floor(minX / SPATIAL_CELL_PX); const cMaxX = Math.floor(maxX / SPATIAL_CELL_PX)
  const cMinY = Math.floor(minY / SPATIAL_CELL_PX); const cMaxY = Math.floor(maxY / SPATIAL_CELL_PX)
  const inRange = cMinX >= -SPATIAL_COORD_BIAS && cMaxX < SPATIAL_COORD_BIAS && cMinY >= -SPATIAL_COORD_BIAS && cMaxY < SPATIAL_COORD_BIAS
  const span = (cMaxX - cMinX + 1) * (cMaxY - cMinY + 1)
  if (!inRange || !Number.isFinite(span) || span > SPATIAL_MAX_CELL_SPAN) {
    globalIndices.push(index)
    return
  }
  for (let cx = cMinX; cx <= cMaxX; cx += 1) {
    const xBase = (cx + SPATIAL_COORD_BIAS) * SPATIAL_KEY_STRIDE
    for (let cy = cMinY; cy <= cMaxY; cy += 1) {
      const key = xBase + cy + SPATIAL_COORD_BIAS
      const list = cells.get(key)
      if (list) list.push(index)
      else cells.set(key, [index])
    }
  }
}

function getPolygonSpatialGrid(polygons: readonly WalkablePolygonDef[]): PolygonSpatialGrid {
  const cached = polygonGridCache.get(polygons)
  if (cached) return cached
  const boundsList = polygons.map((p) => getPolygonBounds(p))
  const cells = new Map<number, number[]>()
  const globalIndices: number[] = []
  const unindexed = polygons.length <= SPATIAL_GRID_THRESHOLD
  if (!unindexed) {
    for (let i = 0; i < boundsList.length; i += 1) {
      insertPolygonIntoGridCells(cells, globalIndices, i, boundsList[i]!)
    }
  }
  const grid: PolygonSpatialGrid = { boundsList, unindexed, cells, globalIndices }
  polygonGridCache.set(polygons, grid)
  return grid
}

function isPointInPolygonWithBounds(
  x: number,
  y: number,
  poly: WalkablePolygonDef,
  bounds: readonly [number, number, number, number],
): boolean {
  if (x < bounds[0] || x > bounds[2] || y < bounds[1] || y > bounds[3]) return false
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
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function anyPolygonContainsPoint(
  x: number,
  y: number,
  polygons: readonly WalkablePolygonDef[],
): boolean {
  if (polygons.length === 0 || !Number.isFinite(x) || !Number.isFinite(y)) return false
  const grid = getPolygonSpatialGrid(polygons)
  if (grid.unindexed) {
    for (let i = 0; i < polygons.length; i += 1) {
      if (isPointInPolygonWithBounds(x, y, polygons[i]!, grid.boundsList[i]!)) return true
    }
    return false
  }
  for (const idx of grid.globalIndices) {
    if (isPointInPolygonWithBounds(x, y, polygons[idx]!, grid.boundsList[idx]!)) return true
  }
  const cx = Math.floor(x / SPATIAL_CELL_PX); const cy = Math.floor(y / SPATIAL_CELL_PX)
  if (cx < -SPATIAL_COORD_BIAS || cx >= SPATIAL_COORD_BIAS || cy < -SPATIAL_COORD_BIAS || cy >= SPATIAL_COORD_BIAS) {
    for (let i = 0; i < polygons.length; i += 1) {
      if (isPointInPolygonWithBounds(x, y, polygons[i]!, grid.boundsList[i]!)) return true
    }
    return false
  }
  const bucket = grid.cells.get((cx + SPATIAL_COORD_BIAS) * SPATIAL_KEY_STRIDE + cy + SPATIAL_COORD_BIAS)
  if (bucket) {
    for (const idx of bucket) {
      if (isPointInPolygonWithBounds(x, y, polygons[idx]!, grid.boundsList[idx]!)) return true
    }
  }
  return false
}

export function isPointWalkableInPolygons(
  u: number,
  v: number,
  surfaces: readonly WalkablePolygonDef[],
  obstacles: readonly WalkablePolygonDef[],
): boolean {
  if (anyPolygonContainsPoint(u, v, obstacles)) return false
  return anyPolygonContainsPoint(u, v, surfaces)
}

function resolveSlidePosition(
  from: WorldPoint,
  target: WorldPoint,
  isBlockedFn: (x: number, y: number) => boolean,
): WorldPoint {
  if (!isBlockedFn(target.x, target.y)) {
    return target
  }
  const dx = target.x - from.x
  const dy = target.y - from.y
  if (Math.abs(dx) > 1e-4 && !isBlockedFn(target.x, from.y)) {
    return { x: target.x, y: from.y }
  }
  if (Math.abs(dy) > 1e-4 && !isBlockedFn(from.x, target.y)) {
    return { x: from.x, y: target.y }
  }
  const halfX = from.x + dx * 0.5
  const halfY = from.y + dy * 0.5
  if (!isBlockedFn(halfX, halfY)) {
    return { x: halfX, y: halfY }
  }
  if (Math.abs(dx) > 1e-4 && !isBlockedFn(halfX, from.y)) {
    return { x: halfX, y: from.y }
  }
  if (Math.abs(dy) > 1e-4 && !isBlockedFn(from.x, halfY)) {
    return { x: from.x, y: halfY }
  }
  return from
}

function isCardinalFootprintBlocked(
  u: number,
  v: number,
  rx: number,
  ry: number,
  surfaces: Parameters<typeof isPointWalkableInPolygons>[2],
  obstacles: Parameters<typeof isPointWalkableInPolygons>[3],
): boolean {
  return (
    !isPointWalkableInPolygons(u - rx, v, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u + rx, v, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u, v - ry, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u, v + ry, surfaces, obstacles)
  )
}

function isDiagonalFootprintBlocked(
  u: number,
  v: number,
  diagX: number,
  diagY: number,
  surfaces: Parameters<typeof isPointWalkableInPolygons>[2],
  obstacles: Parameters<typeof isPointWalkableInPolygons>[3],
): boolean {
  return (
    !isPointWalkableInPolygons(u - diagX, v - diagY, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u + diagX, v - diagY, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u - diagX, v + diagY, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u + diagX, v + diagY, surfaces, obstacles)
  )
}

function isExpandedFootprintBlocked(input: {
  readonly u: number
  readonly v: number
  readonly rx: number
  readonly ry: number
  readonly usePlannerFootprint: boolean
  readonly safeExtra: number
  readonly plannerFoot: { readonly radiusX: number; readonly radiusY: number }
  readonly surfaces: Parameters<typeof isPointWalkableInPolygons>[2]
  readonly obstacles: Parameters<typeof isPointWalkableInPolygons>[3]
}): boolean {
  const { u, v, rx, ry, usePlannerFootprint, safeExtra, plannerFoot, surfaces, obstacles } = input
  if (!usePlannerFootprint && safeExtra <= 0) return false
  const baseRx = usePlannerFootprint ? Math.max(rx, plannerFoot.radiusX) : rx
  const baseRy = usePlannerFootprint ? Math.max(ry, plannerFoot.radiusY) : ry
  const erx = baseRx + safeExtra
  const ery = baseRy + safeExtra * WORLD_25D_GROUND_Y_RATIO
  if (erx === rx && ery === ry) return false
  if (isCardinalFootprintBlocked(u, v, erx, ery, surfaces, obstacles)) return true
  if (safeExtra <= 0) return false
  const diagX = erx * Math.SQRT1_2
  const diagY = ery * Math.SQRT1_2
  return isDiagonalFootprintBlocked(u, v, diagX, diagY, surfaces, obstacles)
}

export function isZoneGroundPointBlocked(
  zoneId: ZoneId,
  x: number,
  y: number,
  zoneWidth?: number,
  zoneHeight?: number,
  usePlannerFootprint = false,
  extraPaddingPx = 0,
  footprintScale = 1,
): boolean {
  const manifest = getZoneGroundManifest(zoneId)
  if (!manifest || manifest.walkableSurfaces.length === 0) {
    return false
  }
  const targetW = zoneWidth && zoneWidth > 0 ? zoneWidth : manifest.sourceWidth
  const targetH = zoneHeight && zoneHeight > 0 ? zoneHeight : manifest.sourceHeight
  const u = targetW === manifest.sourceWidth ? x : (x * manifest.sourceWidth) / targetW
  const v = targetH === manifest.sourceHeight ? y : (y * manifest.sourceHeight) / targetH

  const surfaces = manifest.walkableSurfaces
  const obstacles = manifest.walkableObstacles
  if (!isPointWalkableInPolygons(u, v, surfaces, obstacles)) {
    return true
  }

  const clampedScale = Number.isFinite(footprintScale) ? Math.max(0, Math.min(1, footprintScale)) : 1
  if (clampedScale <= 0 && !usePlannerFootprint && extraPaddingPx <= 0) {
    return false
  }
  const rx = manifest.actorFoot.radiusX * clampedScale
  const ry = manifest.actorFoot.radiusY * clampedScale
  if (rx > 0 && ry > 0 && isCardinalFootprintBlocked(u, v, rx, ry, surfaces, obstacles)) {
    return true
  }

  const safeExtra = Number.isFinite(extraPaddingPx) && extraPaddingPx > 0 ? extraPaddingPx : 0
  return isExpandedFootprintBlocked({
    u,
    v,
    rx,
    ry,
    usePlannerFootprint,
    safeExtra,
    plannerFoot: manifest.plannerFoot,
    surfaces,
    obstacles,
  })
}

export function isZonePointBlocked(
  zone: Pick<WorldZoneDef, 'id' | 'width' | 'height' | 'colliders'>,
  x: number,
  y: number,
  padding = DEFAULT_COLLISION_PADDING_PX,
  _storyFlags?: Readonly<Record<string, boolean>>,
): boolean {
  if (
    x < WORLD_BORDER_MARGIN_PX ||
    x > zone.width - WORLD_BORDER_MARGIN_PX ||
    y < WORLD_BORDER_MARGIN_PX ||
    y > zone.height - WORLD_BORDER_MARGIN_PX
  ) {
    return true
  }

  const safePad = Number.isFinite(padding) ? Math.max(0, padding) : DEFAULT_COLLISION_PADDING_PX
  for (const col of zone.colliders) {
    if (
      x + safePad > col.x &&
      x - safePad < col.x + col.width &&
      y + safePad > col.y &&
      y - safePad < col.y + col.height
    ) {
      return true
    }
  }

  if (has25dGroundForZone(zone)) {
    const footScale = safePad < DEFAULT_COLLISION_PADDING_PX ? safePad / DEFAULT_COLLISION_PADDING_PX : 1
    const extraPad = Math.max(0, safePad - DEFAULT_COLLISION_PADDING_PX)
    return isZoneGroundPointBlocked(
      zone.id,
      x,
      y,
      zone.width,
      zone.height,
      extraPad > 0,
      extraPad,
      footScale,
    )
  }

  return false
}

export function createDefaultPlayerWorldState(initialZoneId: ZoneId): PlayerWorldState {
  const zone = getWorldZone(initialZoneId)
  return {
    currentZoneId: initialZoneId,
    position: zone ? { x: zone.safeSpawn.x, y: zone.safeSpawn.y } : { x: 48, y: 48 },
    facing: 'south',
    unlockedZoneIds: zone?.defaultUnlocked ? [initialZoneId] : [],
    unlockedRelayStationIds: [],
    storyFlags: {},
  }
}

export class WorldMovementSystem implements ZoneWalkabilityPort {
  constructor(
    private readonly zoneResolver: (zoneId: ZoneId) => WorldZoneDef | undefined = getWorldZone,
  ) {}

  isPointBlocked(
    zoneId: ZoneId,
    x: number,
    y: number,
    padding = DEFAULT_COLLISION_PADDING_PX,
    storyFlags?: Readonly<Record<string, boolean>>,
  ): boolean {
    const zone = this.zoneResolver(zoneId)
    if (!zone) {
      return true
    }
    return isZonePointBlocked(zone, x, y, padding, storyFlags)
  }

  movePlayer(
    worldState: PlayerWorldState,
    targetX: number,
    targetY: number,
    facing?: WorldDirection,
    zoneOverride?: WorldZoneDef,
  ): boolean {
    const zone = zoneOverride ?? this.zoneResolver(worldState.currentZoneId)
    if (!zone) {
      return false
    }
    const clampedX = Math.max(
      WORLD_BORDER_MARGIN_PX,
      Math.min(zone.width - WORLD_BORDER_MARGIN_PX, Math.round(targetX)),
    )
    const clampedY = Math.max(
      WORLD_BORDER_MARGIN_PX,
      Math.min(zone.height - WORLD_BORDER_MARGIN_PX, Math.round(targetY)),
    )

    if (facing && VALID_DIRECTIONS.has(facing)) {
      worldState.facing = facing
    }

    if (
      !isZonePointBlocked(
        zone,
        clampedX,
        clampedY,
        DEFAULT_COLLISION_PADDING_PX,
        worldState.storyFlags,
      )
    ) {
      worldState.position = { x: clampedX, y: clampedY }
      return true
    }

    const prev = worldState.position
    const stepDist = Math.hypot(clampedX - prev.x, clampedY - prev.y)
    if (stepDist > 0 && stepDist <= MAX_WALL_SLIDE_STEP_PX) {
      const slid = resolveSlidePosition(prev, { x: clampedX, y: clampedY }, (px, py) =>
        isZonePointBlocked(
          zone,
          Math.round(px),
          Math.round(py),
          DEFAULT_COLLISION_PADDING_PX,
          worldState.storyFlags,
        ),
      )
      const slidX = Math.round(slid.x)
      const slidY = Math.round(slid.y)
      if (slidX !== prev.x || slidY !== prev.y) {
        worldState.position = { x: slidX, y: slidY }
        return true
      }
    }

    return false
  }

  isZoneUnlocked(worldState: PlayerWorldState, zoneId: ZoneId): boolean {
    const zone = this.zoneResolver(zoneId)
    if (!zone) {
      return false
    }
    if (zone.unlockStoryFlag) {
      return worldState.storyFlags[zone.unlockStoryFlag] === true
    }
    if (zone.defaultUnlocked || worldState.unlockedZoneIds.includes(zoneId)) {
      return true
    }
    return false
  }

  usePortal(worldState: PlayerWorldState, portalId: string): WorldActionOutcome {
    const zone = this.zoneResolver(worldState.currentZoneId)
    const portals = zone ? zone.portals : getZonePortals(worldState.currentZoneId)
    const portal = portals.find((candidate) => candidate.id === portalId)
    if (!portal) {
      return { ok: false, reason: 'portal_not_found' }
    }

    const targetZone = this.zoneResolver(portal.targetZoneId)
    if (!targetZone) {
      return { ok: false, reason: 'target_zone_not_found' }
    }

    if (portal.requiredStoryFlag && !worldState.storyFlags[portal.requiredStoryFlag]) {
      return { ok: false, reason: portal.lockedHint ?? 'portal_locked_by_story' }
    }

    if (!this.isZoneUnlocked(worldState, targetZone.id)) {
      return { ok: false, reason: portal.lockedHint ?? 'target_zone_locked' }
    }

    worldState.currentZoneId = targetZone.id
    worldState.position = {
      x: Math.round(portal.targetSpawn.x),
      y: Math.round(portal.targetSpawn.y),
    }
    worldState.facing = portal.arrowDirection
    if (!worldState.unlockedZoneIds.includes(targetZone.id)) {
      worldState.unlockedZoneIds.push(targetZone.id)
    }
    return { ok: true }
  }
}
