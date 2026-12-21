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
import {
  isPointWithinWorldConePx46,
  logicalAngleToWorldDir,
  metersToPx46,
  px46ToMeters,
  resolveZonePxPerMeter,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from './worldCombatMeters'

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

  getZonePxPerMeter(): number {
    return resolveZonePxPerMeter(this.activeZone?.pxPerMeter)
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
    this.detourCache.clear()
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

  private isSegmentStepsClear(
    from: WorldPoint,
    dx: number,
    dy: number,
    steps: number,
    radiusPx: number,
  ): boolean {
    for (const stride of [16, 4, 1] as const) {
      for (let i = stride; i < steps; i += stride) {
        if ((stride === 4 && i % 16 === 0) || (stride === 1 && i % 4 === 0)) continue
        const t = i / steps
        if (this.isPointBlocked(from.x + dx * t, from.y + dy * t, radiusPx)) return false
      }
    }
    return true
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
    for (const box of this.staticBoxes) {
      if (
        segmentIntersectsExpandedAabb(
          from.x, from.y, to.x, to.y,
          box.x - pad, box.y - pad, box.x + box.width + pad, box.y + box.height + pad,
        )
      ) {
        return false
      }
    }
    for (const box of this.dynamicColliders) {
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
    return this.isSegmentStepsClear(from, dx, dy, steps, radiusPx)
  }

  isSegmentClearWithRadius(from: WorldPoint, to: WorldPoint, radiusPx = 16): boolean {
    if (this.activeZone && this.isPointBlocked(from.x, from.y, radiusPx)) return false
    return this.isPathBodyClear(from, to, radiusPx, 4)
  }

  invalidateNavigationCache(cacheKey: string): void {
    this.detourCache.invalidate(cacheKey)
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
      isSegmentClear: (a, b, pad) => this.isPathBodyClear(a, b, pad, 6),
    })
  }

  private isStepCandidateClear(
    from: WorldPoint,
    cand: WorldPoint,
    candDist: number,
    padding: number,
    forceSweep = false,
  ): boolean {
    if (this.isPointBlocked(cand.x, cand.y, padding)) return false
    if (!forceSweep && candDist <= 10) return true
    if (!this.isPointBlocked(from.x, from.y, padding)) {
      return this.isPathBodyClear(from, cand, padding, 6)
    }
    const dx = cand.x - from.x
    const dy = cand.y - from.y
    const steps = Math.max(2, Math.ceil(Math.max(1, candDist) / 3))
    return this.isSegmentStepsClear(from, dx, dy, steps, padding)
  }

  private probeFractionalStep(
    from: WorldPoint,
    stepDx: number,
    stepDy: number,
    stepDist: number,
    padding: number,
  ): WorldPoint | null {
    const fracs: readonly number[] =
      stepDist > 40
        ? [0.5, 0.25, 0.125, 0.0625]
        : stepDist > 8
          ? [0.5, 0.25, 0.125]
          : [0.5, 0.25]
    const sweepAllFracs = stepDist > 10
    for (const frac of fracs) {
      const cand = { x: from.x + stepDx * frac, y: from.y + stepDy * frac }
      if (this.isStepCandidateClear(from, cand, stepDist * frac, padding, sweepAllFracs)) {
        return cand
      }
    }
    return null
  }

  clampWalkableStep(from: WorldPoint, to: WorldPoint, padding = 14): WorldPoint {
    const zone = this.activeZone
    const clampBorder = (x: number, y: number): WorldPoint => ({
      x: zone ? Math.max(WORLD_BORDER_MARGIN_PX, Math.min(zone.width - WORLD_BORDER_MARGIN_PX, x)) : x,
      y: zone ? Math.max(WORLD_BORDER_MARGIN_PX, Math.min(zone.height - WORLD_BORDER_MARGIN_PX, y)) : y,
    })

    const target = clampBorder(to.x, to.y)
    const stepDx = target.x - from.x
    const stepDy = target.y - from.y
    const stepDist = Math.hypot(stepDx, stepDy)
    if (this.isStepCandidateClear(from, target, stepDist, padding)) return target

    // Pure cardinal moves straight into a wall stay blocked (or advance fractionally)
    // instead of sliding diagonally out of position via slideAngles.
    if (Math.abs(stepDx) <= 1e-4 || Math.abs(stepDy) <= 1e-4) {
      return this.probeFractionalStep(from, stepDx, stepDy, stepDist, padding) ?? { x: from.x, y: from.y }
    }

    const xOnly = { x: target.x, y: from.y }
    if (this.isStepCandidateClear(from, xOnly, Math.abs(stepDx), padding)) return xOnly
    const yOnly = { x: from.x, y: target.y }
    if (this.isStepCandidateClear(from, yOnly, Math.abs(stepDy), padding)) return yOnly

    if (stepDist > 1e-4) {
      const baseAngle = Math.atan2(stepDy, stepDx)
      const slideAngles = [Math.PI / 6, -Math.PI / 6, Math.PI / 4, -Math.PI / 4, Math.PI / 3, -Math.PI / 3] as const
      for (const offsetRad of slideAngles) {
        const slideDist = stepDist * Math.cos(offsetRad)
        const cand = clampBorder(
          from.x + Math.cos(baseAngle + offsetRad) * slideDist,
          from.y + Math.sin(baseAngle + offsetRad) * slideDist,
        )
        const candDist = Math.hypot(cand.x - from.x, cand.y - from.y)
        if (candDist > 1e-4 && this.isStepCandidateClear(from, cand, candDist, padding)) {
          return cand
        }
      }
    }

    return this.probeFractionalStep(from, stepDx, stepDy, stepDist, padding) ?? { x: from.x, y: from.y }
  }

  queryActorsInCircle<T extends WorldSpatialActor>(
    center: WorldPoint,
    radiusPx: number,
    candidates: readonly T[],
    zonePxPerMeter = this.getZonePxPerMeter(),
  ): T[] {
    if (radiusPx <= 0 || candidates.length === 0) return []
    const radiusM = px46ToMeters(radiusPx)
    const hits: { actor: T; distSq: number }[] = []
    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const bodyM = px46ToMeters(candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX)
      const delta = worldGroundDeltaMeters(
        candidate.position.x - center.x,
        candidate.position.y - center.y,
        zonePxPerMeter,
      )
      const maxM = radiusM + bodyM
      const distSq = delta.dwx * delta.dwx + delta.dwz * delta.dwz
      if (distSq <= maxM * maxM) hits.push({ actor: candidate, distSq })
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
    zonePxPerMeter = this.getZonePxPerMeter(),
  ): T[] {
    if (radiusPx <= 0 || arcAngleDeg <= 0 || candidates.length === 0) return []
    const hits: { actor: T; distSq: number }[] = []

    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const bodyR = candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX
      const res = isPointWithinWorldConePx46({
        origin,
        target: candidate.position,
        aimAngleRad,
        radiusPx46: radiusPx,
        arcAngleDeg,
        bodyRadiusPx46: bodyR,
        forwardOffsetPx46: forwardOffsetPx,
        arcAllowanceScale: 0.35,
        zonePxPerMeter,
      })
      if (!res.hit) continue
      hits.push({ actor: candidate, distSq: res.distSqM })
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
    zonePxPerMeter = this.getZonePxPerMeter(),
  ): T[] {
    if (lengthPx <= 0 || widthPx <= 0 || candidates.length === 0) return []
    const lengthM = px46ToMeters(lengthPx)
    const widthM = px46ToMeters(widthPx)
    const { dirWx, dirWz, worldAngleRad } = logicalAngleToWorldDir(aimAngleRad)
    const cxM = dirWx * lengthM * 0.5
    const czM = dirWz * lengthM * 0.5
    const hits: { actor: T; distSq: number }[] = []

    for (const candidate of candidates) {
      if (!isCandidateAlive(candidate)) continue
      const bodyM = px46ToMeters(candidate.bodyRadiusPx ?? DEFAULT_ACTOR_BODY_RADIUS_PX)
      const delta = worldGroundDeltaMeters(
        candidate.position.x - origin.x,
        candidate.position.y - origin.y,
        zonePxPerMeter,
      )
      if (!circleIntersectsOrientedBox(delta.dwx, delta.dwz, bodyM, cxM, czM, lengthM, widthM, worldAngleRad)) {
        continue
      }
      hits.push({ actor: candidate, distSq: delta.dwx * delta.dwx + delta.dwz * delta.dwz })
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
    zonePxPerMeter = this.getZonePxPerMeter(),
  ): { readonly destination: WorldPoint; readonly hitActors: T[]; readonly distanceTraveledPx: number } {
    const dashDistM = px46ToMeters(dashDistancePx)
    const { dirWx, dirWz } = logicalAngleToWorldDir(aimAngleRad)
    const fullDeltaPx = worldDirToLogicalDeltaPx(dirWx, dirWz, dashDistM, zonePxPerMeter)
    const logicalTravelPx = Math.hypot(fullDeltaPx.dxPx, fullDeltaPx.dyPx)
    const steps = Math.max(4, Math.ceil(Math.max(logicalTravelPx, dashDistancePx) / 12))
    let bestDistM = 0
    let lastValid: WorldPoint = { x: origin.x, y: origin.y }

    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps
      const tx = origin.x + fullDeltaPx.dxPx * t
      const ty = origin.y + fullDeltaPx.dyPx * t
      if (this.isPointBlocked(tx, ty, padding)) break
      bestDistM = dashDistM * t
      lastValid = { x: tx, y: ty }
    }
    if (bestDistM <= 0) return { destination: lastValid, hitActors: [], distanceTraveledPx: 0 }

    const sweptHits = this.queryActorsInLinePierce(
      origin,
      aimAngleRad,
      metersToPx46(bestDistM),
      hullWidthPx,
      candidates,
      undefined,
      zonePxPerMeter,
    )
    if (!passThroughUnits && sweptHits.length > 0) {
      const firstHit = sweptHits[0]!
      const hitDistM = worldGroundDistanceMeters(origin, firstHit.position, zonePxPerMeter)
      const stopDistM = Math.max(0, Math.min(bestDistM, hitDistM - px46ToMeters(22)))
      const stopDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, stopDistM, zonePxPerMeter)
      const stopPt = { x: origin.x + stopDelta.dxPx, y: origin.y + stopDelta.dyPx }
      if (!this.isPointBlocked(stopPt.x, stopPt.y, padding)) {
        lastValid = stopPt
        bestDistM = stopDistM
      }
      return { destination: lastValid, hitActors: [firstHit], distanceTraveledPx: metersToPx46(bestDistM) }
    }
    return { destination: lastValid, hitActors: sweptHits, distanceTraveledPx: metersToPx46(bestDistM) }
  }
}
