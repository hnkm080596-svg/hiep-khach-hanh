// Authoritative world walkability checks, axis-separated sliding movement, and portal transitions.

import { WORLD_BORDER_MARGIN_PX, type WorldDirection, type WorldPoint } from '../foundation/spatial25d'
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

function isPointInPolygon(
  x: number,
  y: number,
  points: readonly (readonly [number, number])[],
): boolean {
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

function isPointWalkableInPolygons(
  u: number,
  v: number,
  surfaces: readonly WalkablePolygonDef[],
  obstacles: readonly WalkablePolygonDef[],
): boolean {
  for (const obs of obstacles) {
    if (isPointInPolygon(u, v, obs.points)) {
      return false
    }
  }
  for (const surf of surfaces) {
    if (isPointInPolygon(u, v, surf.points)) {
      return true
    }
  }
  return false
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

export function isZoneGroundPointBlocked(
  zoneId: ZoneId,
  x: number,
  y: number,
  zoneWidth?: number,
  zoneHeight?: number,
  usePlannerFootprint = false,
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

  const rx = manifest.actorFoot.radiusX
  const ry = manifest.actorFoot.radiusY
  if (
    !isPointWalkableInPolygons(u - rx, v, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u + rx, v, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u, v - ry, surfaces, obstacles) ||
    !isPointWalkableInPolygons(u, v + ry, surfaces, obstacles)
  ) {
    return true
  }

  if (usePlannerFootprint) {
    const prx = manifest.plannerFoot.radiusX
    const pry = manifest.plannerFoot.radiusY
    if (
      prx !== rx &&
      (!isPointWalkableInPolygons(u - prx, v, surfaces, obstacles) ||
        !isPointWalkableInPolygons(u + prx, v, surfaces, obstacles) ||
        !isPointWalkableInPolygons(u, v - pry, surfaces, obstacles) ||
        !isPointWalkableInPolygons(u, v + pry, surfaces, obstacles))
    ) {
      return true
    }
  }
  return false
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

  for (const col of zone.colliders) {
    if (
      x + padding > col.x &&
      x - padding < col.x + col.width &&
      y + padding > col.y &&
      y - padding < col.y + col.height
    ) {
      return true
    }
  }

  if (has25dGroundForZone(zone)) {
    return isZoneGroundPointBlocked(
      zone.id,
      x,
      y,
      zone.width,
      zone.height,
      padding >= 16,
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
    if (zone.defaultUnlocked || worldState.unlockedZoneIds.includes(zoneId)) {
      return true
    }
    if (zone.unlockStoryFlag && worldState.storyFlags[zone.unlockStoryFlag]) {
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
