// WorldMapNavigationProvider (R0 ADR-001) - wraps REAL production authority functions.
// No re-implementation: canStand == !isZonePointBlocked (production movement padding),
// moveStep == WorldMovementSystem.movePlayer (target-point + axis-slide semantics),
// usePortal == WorldMovementSystem.usePortal (story gating + zone transition).
// Parity is defined on THESE semantics (R0 amendment S-02).

import {
  createDefaultPlayerWorldState,
  isZonePointBlocked,
  WorldMovementSystem,
} from '@/core/world/WorldMovementSystem'
import type {
  PlayerWorldState,
  WorldActionOutcome,
  WorldZoneDef,
} from '@/core/world/WorldMapContract'
import { getWorldZone } from '@/core/world/WorldZoneRegistry'
import type { McsPoint } from '../../domain/sceneDocument'

export interface MoveStepResult {
  readonly moved: boolean
  readonly position: McsPoint
}

export class McsWorldRuntimeBridge {
  private readonly system: WorldMovementSystem
  private readonly worldState: PlayerWorldState

  constructor(zoneDef: WorldZoneDef) {
    if (!getWorldZone(zoneDef.id)) {
      throw new Error(
        `McsWorldRuntimeBridge requires zone '${zoneDef.id}' to be registered via registerSyntheticZone before construction`,
      )
    }
    this.system = new WorldMovementSystem()
    this.worldState = createDefaultPlayerWorldState(zoneDef.id)
    this.worldState.currentZoneId = zoneDef.id
    this.worldState.position = {
      x: Math.round(zoneDef.safeSpawn.x),
      y: Math.round(zoneDef.safeSpawn.y),
    }
    if (!this.worldState.unlockedZoneIds.includes(zoneDef.id)) {
      this.worldState.unlockedZoneIds.push(zoneDef.id)
    }
  }

  private activeZone(): WorldZoneDef {
    const zone = getWorldZone(this.worldState.currentZoneId)
    if (!zone) {
      throw new Error(`Registered world zone '${this.worldState.currentZoneId}' is missing from catalog`)
    }
    return zone
  }

  /** Production movement-admission semantics (padding 14, matching movePlayer). */
  canStand(point: McsPoint): boolean {
    return !isZonePointBlocked(this.activeZone(), point.x, point.y, 14, this.worldState.storyFlags)
  }

  /**
   * Places the bridge's own state instance at a point without admission checks.
   * The state instance is provider-owned; production save state is never touched.
   */
  teleport(point: McsPoint): void {
    this.worldState.position = { x: Math.round(point.x), y: Math.round(point.y) }
  }

  /** Production movement semantics including axis-separated wall sliding. */
  moveStep(target: McsPoint): MoveStepResult {
    const moved = this.system.movePlayer(this.worldState, target.x, target.y)
    return { moved, position: { x: this.worldState.position.x, y: this.worldState.position.y } }
  }

  /** Sets a story flag inside the bridge's own runtime state (e.g., portal gate tests). */
  setStoryFlag(flag: string, enabled: boolean): void {
    this.worldState.storyFlags[flag] = enabled
  }

  /** Triggers REAL production WorldMovementSystem.usePortal on registered zones. */
  usePortal(portalId: string): WorldActionOutcome {
    return this.system.usePortal(this.worldState, portalId)
  }

  get currentZoneId(): string {
    return this.worldState.currentZoneId
  }

  get position(): McsPoint {
    return { x: this.worldState.position.x, y: this.worldState.position.y }
  }

  get storyFlags(): Readonly<Record<string, boolean>> {
    return this.worldState.storyFlags
  }
}

export const SAFE_MOVE_STEP_PX = 4
export const MAX_PREVIEW_SUBSTEP_PX = SAFE_MOVE_STEP_PX
export const MAX_PREVIEW_SUBSTEPS_PER_FRAME = 4

export interface AdvancePreviewStepResult {
  readonly waypoints: McsPoint[]
  readonly stallFrames: number
  readonly status: string | null
  readonly position: McsPoint
  readonly arrived: boolean
  readonly blocked: boolean
}

/**
 * Advances runtime preview movement along pending waypoints using bounded substeps
 * (<= MAX_PREVIEW_SUBSTEP_PX per bridge.moveStep) to prevent single-frame void tunneling.
 */
export function advancePreviewStep(
  bridge: McsWorldRuntimeBridge,
  waypoints: readonly McsPoint[],
  stallFrames: number,
  maxSubStepPx = MAX_PREVIEW_SUBSTEP_PX,
  maxSubSteps = MAX_PREVIEW_SUBSTEPS_PER_FRAME,
): AdvancePreviewStepResult {
  let remaining = waypoints.map((pt) => ({ x: pt.x, y: pt.y }))
  let curStall = stallFrames
  const stepCap = Math.max(1, Math.min(maxSubStepPx, MAX_PREVIEW_SUBSTEP_PX))
  const subStepLimit = Math.max(1, maxSubSteps)

  if (remaining.length === 0) {
    return { waypoints: [], stallFrames: 0, status: null, position: bridge.position, arrived: false, blocked: false }
  }

  let status: string | null = null
  for (let s = 0; s < subStepLimit && remaining.length > 0; s += 1) {
    const waypoint = remaining[0]!
    const position = bridge.position
    const distance = Math.hypot(waypoint.x - position.x, waypoint.y - position.y)
    if (distance < 3) {
      remaining = remaining.slice(1)
      curStall = 0
      if (remaining.length === 0) {
        return {
          waypoints: [],
          stallFrames: 0,
          status: 'arrived',
          position: bridge.position,
          arrived: true,
          blocked: false,
        }
      }
      continue
    }
    const stepSize = Math.min(stepCap, distance)
    const step = bridge.moveStep({
      x: position.x + ((waypoint.x - position.x) / distance) * stepSize,
      y: position.y + ((waypoint.y - position.y) / distance) * stepSize,
    })
    const actualDelta = Math.hypot(step.position.x - position.x, step.position.y - position.y)
    if (!step.moved && actualDelta < 0.5) {
      curStall += 1
      if (curStall >= 2 || remaining.length <= 1) {
        return {
          waypoints: [],
          stallFrames: 0,
          status: 'blocked',
          position: step.position,
          arrived: false,
          blocked: true,
        }
      }
      status = 'slid'
    } else {
      curStall = 0
      status = step.moved ? `moving (${remaining.length} wp)` : 'slid'
    }
  }

  return {
    waypoints: remaining,
    stallFrames: curStall,
    status,
    position: bridge.position,
    arrived: false,
    blocked: false,
  }
}

/**
 * Walks a kernel route through the REAL production movePlayer in bounded non-tunneling steps.
 * Returns the achieved position and whether every step reached close to target.
 */
export function walkRouteThroughProduction(
  bridge: McsWorldRuntimeBridge,
  route: readonly McsPoint[],
  maxStepPx = SAFE_MOVE_STEP_PX,
): { reached: boolean; finalPosition: McsPoint; steps: number } {
  if (route.length === 0) return { reached: false, finalPosition: bridge.position, steps: 0 }
  const stepCap = Math.max(1, Math.min(maxStepPx, SAFE_MOVE_STEP_PX))
  bridge.teleport(route[0]!)
  let steps = 0
  for (const waypoint of route) {
    const initialDist = Math.hypot(waypoint.x - bridge.position.x, waypoint.y - bridge.position.y)
    const maxSegmentSteps = Math.max(2, Math.ceil(initialDist / stepCap) + 4)
    for (let s = 0; s < maxSegmentSteps; s += 1) {
      const cur = bridge.position
      const dx = waypoint.x - cur.x
      const dy = waypoint.y - cur.y
      const remaining = Math.hypot(dx, dy)
      if (remaining <= 1) break
      const stepLen = Math.min(stepCap, remaining)
      const res = bridge.moveStep({
        x: cur.x + (dx / remaining) * stepLen,
        y: cur.y + (dy / remaining) * stepLen,
      })
      steps += 1
      if (!res.moved && Math.hypot(res.position.x - cur.x, res.position.y - cur.y) < 0.5) break
    }
  }
  const finalPosition = bridge.position
  const reached =
    Math.hypot(
      finalPosition.x - route[route.length - 1]!.x,
      finalPosition.y - route[route.length - 1]!.y,
    ) <= 3
  return { reached, finalPosition, steps }
}
