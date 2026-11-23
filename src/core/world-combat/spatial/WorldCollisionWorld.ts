// 2.5D spatial collision and hitbox query engine injecting ZoneWalkabilityPort.
// Decoupled from concrete zone data catalogs and legacy wilderness generators.

import type { CombatEntity } from '../../contracts/combat'
import { WORLD_BORDER_MARGIN_PX, type CompassDirection, type WorldPoint } from '../../foundation/spatial25d'
import type {
  RectCollider,
  WorldZoneDef,
  ZoneWalkabilityPort,
} from '../../world/WorldMapContract'
import { getZoneGroundManifest } from '../../world/WorldZoneRegistry'
import { DetourWaypointCache } from './WorldPathDetour'

const DEFAULT_ACTOR_BODY_RADIUS_PX = 16

export type WorldActorAiState =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'windup'
  | 'attack'
  | 'leash'
  | 'dead'

export interface WorldSpatialActor {
  readonly id: string
  readonly kind: 'player' | 'enemy_actor'
  readonly position: { x: number; y: number }
  readonly bodyRadiusPx: number
  facing: CompassDirection
  aimAngleRad: number
  actorState: WorldActorAiState
  readonly combatEntity: CombatEntity
}

function normalizeAngleRad(angleRad: number): number {
  let a = angleRad
  while (a <= -Math.PI) a += Math.PI * 2
  while (a > Math.PI) a -= Math.PI * 2
  return a
}

function isCandidateAlive(actor: WorldSpatialActor): boolean {
  return actor.actorState !== 'dead' && actor.combatEntity.alive && actor.combatEntity.currentHp > 0
}

function aabbIntersects(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by
}

function circleIntersectsOrientedBox(
  cx: number,
  cy: number,
  radius: number,
  boxCenterX: number,
  boxCenterY: number,
  boxLength: number,
  boxWidth: number,
  angleRad: number,
): boolean {
  const dx = cx - boxCenterX
  const dy = cy - boxCenterY
  const cos = Math.cos(-angleRad)
  const sin = Math.sin(-angleRad)
  const localX = dx * cos - dy * sin
  const localY = dx * sin + dy * cos
  const halfL = boxLength * 0.5
  const halfW = boxWidth * 0.5
  const closestX = Math.max(-halfL, Math.min(halfL, localX))
  const closestY = Math.max(-halfW, Math.min(halfW, localY))
  const distX = localX - closestX
  const distY = localY - closestY
  return distX * distX + distY * distY <= radius * radius
}

function clipSlab(p: number, q: number, bounds: [number, number]): boolean {
  if (Math.abs(p) < 1e-9) return q > 0
  const r = q / p
  if (p < 0) {
    if (r > bounds[1]) return false
    if (r > bounds[0]) bounds[0] = r
  } else {
    if (r < bounds[0]) return false
    if (r < bounds[1]) bounds[1] = r
  }
  return true
}

function segmentIntersectsExpandedAabb(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): boolean {
  const dx = x1 - x0
  const dy = y1 - y0
  const bounds: [number, number] = [0, 1]
  return (
    clipSlab(-dx, x0 - minX, bounds) &&
    clipSlab(dx, maxX - x0, bounds) &&
    clipSlab(-dy, y0 - minY, bounds) &&
    clipSlab(dy, maxY - y0, bounds) &&
    bounds[0] <= bounds[1]
  )
}

export class WorldCollisionWorld {
  private activeZone: WorldZoneDef | null = null
  private staticBoxes: RectCollider[] = []
  private dynamicColliders: RectCollider[] = []
  private storyFlags: Readonly<Record<string, boolean>> = {}
  private topologyRevision = 1
  private readonly detourCache = new DetourWaypointCache()

  constructor(private readonly walkabilityPort: ZoneWalkabilityPort) {}

  getZone(): WorldZoneDef | null {
    return this.activeZone
  }

  getTopologyRevision(): number {
    return this.topologyRevision
  }

  setStoryFlags(nextFlags?: Readonly<Record<string, boolean>>): void {
    this.storyFlags = nextFlags ? { ...nextFlags } : {}
    this.topologyRevision += 1
  }

  setDynamicColliders(colliders: readonly RectCollider[]): void {
    this.dynamicColliders = colliders.map((col) => ({ ...col }))
    this.topologyRevision += 1
  }

  rebuildZone(zone: WorldZoneDef, storyFlags?: Readonly<Record<string, boolean>>): void {
    this.activeZone = zone
    this.staticBoxes = zone.colliders.map((col) => ({ ...col }))
    this.dynamicColliders = []
    if (storyFlags !== undefined) {
      this.storyFlags = { ...storyFlags }
    }
    this.topologyRevision += 1
  }

  isPointBlocked(x: number, y: number, padding = 14): boolean {
    const zone = this.activeZone
    if (!zone) return false

    if (
      x < WORLD_BORDER_MARGIN_PX ||
      x > zone.width - WORLD_BORDER_MARGIN_PX ||
      y < WORLD_BORDER_MARGIN_PX ||
      y > zone.height - WORLD_BORDER_MARGIN_PX
    ) {
      return true
    }

    const effectivePad = Math.max(0.5, padding - 0.01)
    const px = x - effectivePad
    const py = y - effectivePad
    const size = effectivePad * 2

    for (const box of this.staticBoxes) {
      if (aabbIntersects(px, py, size, size, box.x, box.y, box.width, box.height)) return true
    }
    for (const dyn of this.dynamicColliders) {
      if (aabbIntersects(px, py, size, size, dyn.x, dyn.y, dyn.width, dyn.height)) return true
    }
    return this.walkabilityPort.isPointBlocked(zone.id, x, y, padding, this.storyFlags)
  }

  private isPathBodyClear(
    from: WorldPoint,
    to: WorldPoint,
    radiusPx: number,
    stepPx = 4,
  ): boolean {
    const zone = this.activeZone
    if (!zone) return true
    if (this.isPointBlocked(to.x, to.y, radiusPx)) return false

    const pad = Math.max(0.5, radiusPx - 0.01)
    for (const box of [...this.staticBoxes, ...this.dynamicColliders]) {
      if (
        segmentIntersectsExpandedAabb(
          from.x, from.y, to.x, to.y,
          box.x - pad, box.y - pad, box.x + box.width + pad, box.y + box.height + pad,
        )
      ) {
        return false
      }
    }
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dist = Math.hypot(dx, dy)
    if (dist <= 1e-4) return true
    const steps = Math.max(2, Math.ceil(dist / stepPx))
    for (let i = 1; i < steps; i += 1) {
      const t = i / steps
      if (this.isPointBlocked(from.x + dx * t, from.y + dy * t, radiusPx)) return false
    }
    return true
  }

  isSegmentClearWithRadius(from: WorldPoint, to: WorldPoint, radiusPx = 16): boolean {
    if (this.activeZone && this.isPointBlocked(from.x, from.y, radiusPx)) return false
    return this.isPathBodyClear(from, to, radiusPx, 4)
  }

  resolveNavigationWaypoint(
    from: WorldPoint,
    to: WorldPoint,
    padding = 14,
    cacheKey = 'default',
  ): WorldPoint {
    const zone = this.activeZone
    if (!zone) return to
    return this.detourCache.resolve(cacheKey, this.topologyRevision, {
      from,
      to,
      padding,
      obstacles: getZoneGroundManifest(zone.id)?.walkableObstacles ?? [],
      staticBoxes: this.staticBoxes,
      dynamicColliders: this.dynamicColliders,
      isPointBlocked: (x, y, pad) => this.isPointBlocked(x, y, pad),
      isSegmentClear: (a, b, pad) => this.isPathBodyClear(a, b, pad, 14),
    })
  }

  clampWalkableStep(from: WorldPoint, to: WorldPoint, padding = 14): WorldPoint {
    const zone = this.activeZone
    const cx = zone ? Math.max(WORLD_BORDER_MARGIN_PX, Math.min(zone.width - WORLD_BORDER_MARGIN_PX, to.x)) : to.x
    const cy = zone ? Math.max(WORLD_BORDER_MARGIN_PX, Math.min(zone.height - WORLD_BORDER_MARGIN_PX, to.y)) : to.y

    if (!this.isPointBlocked(cx, cy, padding)) return { x: cx, y: cy }
    if (!this.isPointBlocked(cx, from.y, padding)) return { x: cx, y: from.y }
    if (!this.isPointBlocked(from.x, cy, padding)) return { x: from.x, y: cy }

    const midX = from.x + (cx - from.x) * 0.5
    const midY = from.y + (cy - from.y) * 0.5
    if (!this.isPointBlocked(midX, midY, padding)) return { x: midX, y: midY }
    return { x: from.x, y: from.y }
  }

  queryActorsInCircle<T extends WorldSpatialActor>(
    center: WorldPoint,
    radiusPx: number,
    candidates: readonly T[],
  ): T[] {
    if (radiusPx <= 0 || candidates.length === 0) return []
    const hits: { actor: T; distSq: number }[] = []
    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const r = candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX
      const dx = candidate.position.x - center.x
      const dy = candidate.position.y - center.y
      const distSq = dx * dx + dy * dy
      if (distSq <= (radiusPx + r) * (radiusPx + r)) hits.push({ actor: candidate, distSq })
    }
    hits.sort((a, b) => a.distSq - b.distSq)
    return hits.map((h) => h.actor)
  }

  queryActorsInMeleeArc<T extends WorldSpatialActor>(
    origin: WorldPoint,
    aimAngleRad: number,
    radiusPx: number,
    arcAngleDeg: number,
    candidates: readonly T[],
    forwardOffsetPx = 0,
  ): T[] {
    if (radiusPx <= 0 || arcAngleDeg <= 0 || candidates.length === 0) return []
    const sx = origin.x + Math.cos(aimAngleRad) * forwardOffsetPx
    const sy = origin.y + Math.sin(aimAngleRad) * forwardOffsetPx
    const clampedArc = Math.min(360, Math.max(1, arcAngleDeg))
    const halfArc = ((clampedArc * 0.5) * Math.PI) / 180
    const hits: { actor: T; distSq: number }[] = []

    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const bodyR = candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX
      const dx = candidate.position.x - sx
      const dy = candidate.position.y - sy
      const dist = Math.hypot(dx, dy)
      if (dist > radiusPx + bodyR) continue
      const odx = candidate.position.x - origin.x
      const ody = candidate.position.y - origin.y
      const originDist = Math.hypot(odx, ody)
      if (originDist > bodyR && clampedArc < 359) {
        const diff = Math.abs(normalizeAngleRad(Math.atan2(ody, odx) - aimAngleRad))
        const allow = Math.asin(Math.min(1, bodyR / originDist)) * 0.35
        if (diff > halfArc + allow) continue
      }
      hits.push({ actor: candidate, distSq: odx * odx + ody * ody })
    }
    hits.sort((a, b) => a.distSq - b.distSq)
    return hits.map((h) => h.actor)
  }

  queryActorsInLinePierce<T extends WorldSpatialActor>(
    origin: WorldPoint,
    aimAngleRad: number,
    lengthPx: number,
    widthPx: number,
    candidates: readonly T[],
    maxTargets?: number,
  ): T[] {
    if (lengthPx <= 0 || widthPx <= 0 || candidates.length === 0) return []
    const cx = origin.x + Math.cos(aimAngleRad) * (lengthPx * 0.5)
    const cy = origin.y + Math.sin(aimAngleRad) * (lengthPx * 0.5)
    const hits: { actor: T; distSq: number }[] = []

    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const bodyR = candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX
      if (!circleIntersectsOrientedBox(candidate.position.x, candidate.position.y, bodyR, cx, cy, lengthPx, widthPx, aimAngleRad)) {
        continue
      }
      const dx = candidate.position.x - origin.x
      const dy = candidate.position.y - origin.y
      hits.push({ actor: candidate, distSq: dx * dx + dy * dy })
    }
    hits.sort((a, b) => a.distSq - b.distSq)
    const ordered = hits.map((h) => h.actor)
    return maxTargets && maxTargets > 0 ? ordered.slice(0, maxTargets) : ordered
  }

  sweepDashStrike<T extends WorldSpatialActor>(
    origin: WorldPoint,
    aimAngleRad: number,
    dashDistancePx: number,
    hullWidthPx: number,
    passThroughUnits: boolean,
    candidates: readonly T[],
    padding = 14,
  ): { readonly destination: WorldPoint; readonly hitActors: T[]; readonly distanceTraveledPx: number } {
    const cos = Math.cos(aimAngleRad)
    const sin = Math.sin(aimAngleRad)
    const steps = Math.max(4, Math.ceil(dashDistancePx / 12))
    let bestDist = 0
    let lastValid: WorldPoint = { x: origin.x, y: origin.y }

    for (let i = 1; i <= steps; i += 1) {
      const dist = (i / steps) * dashDistancePx
      const tx = origin.x + cos * dist
      const ty = origin.y + sin * dist
      if (this.isPointBlocked(tx, ty, padding)) break
      bestDist = dist
      lastValid = { x: tx, y: ty }
    }
    if (bestDist <= 0) return { destination: lastValid, hitActors: [], distanceTraveledPx: 0 }

    const sweptHits = this.queryActorsInLinePierce(origin, aimAngleRad, bestDist, hullWidthPx, candidates)
    if (!passThroughUnits && sweptHits.length > 0) {
      const firstHit = sweptHits[0]!
      const hitDist = Math.hypot(firstHit.position.x - origin.x, firstHit.position.y - origin.y)
      const stopDist = Math.max(0, Math.min(bestDist, hitDist - 22))
      const stopPt = { x: origin.x + cos * stopDist, y: origin.y + sin * stopDist }
      if (!this.isPointBlocked(stopPt.x, stopPt.y, padding)) {
        lastValid = stopPt
        bestDist = stopDist
      }
      return { destination: lastValid, hitActors: [firstHit], distanceTraveledPx: bestDist }
    }
    return { destination: lastValid, hitActors: sweptHits, distanceTraveledPx: bestDist }
  }
}
