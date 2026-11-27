// Declarative 2.5D skill stage targeting and VFX delivery system.
// Zero skillId branching: behavior is derived strictly from SkillStageDeliverySpec.

import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import { WORLD_25D_GROUND_Y_RATIO, type WorldPoint } from '../foundation/spatial25d'
import { deriveSkillStageTiming, type DerivedSkillStageTiming } from '../combat/CombatTiming'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'

function compute25dGroundDistancePx(a: WorldPoint, b: WorldPoint): number {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.min(Math.hypot(dx, dy), Math.hypot(dx, dy / WORLD_25D_GROUND_Y_RATIO))
}

export interface ResolveSkillDeliveryInput<TActor extends WorldSpatialActor> {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly caster: WorldSpatialActor & { readonly moveDirX?: number; readonly moveDirY?: number }
  readonly lockedTarget: TActor | null
  readonly enemies: readonly TActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly aimPoint?: WorldPoint | null
  readonly overrideAimAngleRad?: number
}

export interface ResolvedSkillDelivery<TActor extends WorldSpatialActor> {
  readonly stage: SkillStageDeliverySpec
  readonly timing: DerivedSkillStageTiming
  readonly primaryTarget: TActor | null
  readonly hitTargets: readonly TActor[]
  readonly impactGroundPoint: WorldPoint
  readonly dashDestination: WorldPoint | null
  readonly aimAngleRad: number
  readonly effectiveAoeRadiusPx: number
}

function isAliveTarget(actor: WorldSpatialActor | null | undefined): boolean {
  return Boolean(actor && actor.actorState !== 'dead' && actor.combatEntity.alive && actor.combatEntity.currentHp > 0)
}

function queryActorsAlongSegmentCapsule<TActor extends WorldSpatialActor>(
  from: WorldPoint,
  to: WorldPoint,
  radiusPx: number,
  enemies: readonly TActor[],
): TActor[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const lenSq = dx * dx + dy * dy
  const hits: { actor: TActor; distSq: number }[] = []
  for (const enemy of enemies) {
    if (!isAliveTarget(enemy)) continue
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((enemy.position.x - from.x) * dx + (enemy.position.y - from.y) * dy) / lenSq)) : 0
    const dist = Math.hypot(enemy.position.x - (from.x + dx * t), enemy.position.y - (from.y + dy * t))
    if (dist <= radiusPx + enemy.bodyRadiusPx) {
      const odx = enemy.position.x - from.x
      const ody = enemy.position.y - from.y
      hits.push({ actor: enemy, distSq: odx * odx + ody * ody })
    }
  }
  hits.sort((a, b) => a.distSq - b.distSq)
  return hits.map((h) => h.actor)
}

function resolveFreeDashAimAngleRad(
  caster: WorldSpatialActor & { readonly moveDirX?: number; readonly moveDirY?: number },
  aimPoint: WorldPoint | null | undefined,
): number {
  if (aimPoint && Math.hypot(aimPoint.x - caster.position.x, aimPoint.y - caster.position.y) > 8) {
    return Math.atan2(aimPoint.y - caster.position.y, aimPoint.x - caster.position.x)
  }
  const mx = caster.moveDirX ?? 0
  const my = caster.moveDirY ?? 0
  if (Math.hypot(mx, my) > 0.01) return Math.atan2(my, mx)
  return caster.aimAngleRad
}

function findPrimaryTarget<TActor extends WorldSpatialActor>(
  caster: WorldSpatialActor,
  lockedTarget: TActor | null,
  enemies: readonly TActor[],
  rangePx: number,
): TActor | null {
  if (lockedTarget && isAliveTarget(lockedTarget)) {
    const reach = rangePx + caster.bodyRadiusPx + lockedTarget.bodyRadiusPx
    if (compute25dGroundDistancePx(caster.position, lockedTarget.position) <= reach) {
      return lockedTarget
    }
  }
  let best: TActor | null = null
  let bestDist = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (!isAliveTarget(enemy)) continue
    const d = compute25dGroundDistancePx(caster.position, enemy.position)
    const reach = rangePx + caster.bodyRadiusPx + enemy.bodyRadiusPx
    if (d <= reach && d < bestDist) {
      bestDist = d
      best = enemy
    }
  }
  return best
}

function resolveGroundImpactPoint<TActor extends WorldSpatialActor>(
  caster: WorldSpatialActor,
  primaryTarget: TActor | null,
  aimPoint: WorldPoint | null | undefined,
  aimAngleRad: number,
  rangePx: number,
  stage: SkillStageDeliverySpec,
): WorldPoint {
  if (primaryTarget) {
    return { x: primaryTarget.position.x, y: primaryTarget.position.y }
  }
  if (aimPoint) {
    const dx = aimPoint.x - caster.position.x
    const dy = aimPoint.y - caster.position.y
    const dist = Math.hypot(dx, dy)
    const clamped = Math.min(rangePx, Math.max(stage.forwardGroundOffsetPx * 0.5, dist))
    const a = dist > 1e-3 ? Math.atan2(dy, dx) : aimAngleRad
    return { x: caster.position.x + Math.cos(a) * clamped, y: caster.position.y + Math.sin(a) * clamped }
  }
  return {
    x: caster.position.x + Math.cos(aimAngleRad) * stage.forwardGroundOffsetPx,
    y: caster.position.y + Math.sin(aimAngleRad) * stage.forwardGroundOffsetPx * WORLD_25D_GROUND_Y_RATIO,
  }
}

export function resolveSkillStageDelivery<TActor extends WorldSpatialActor>(
  input: ResolveSkillDeliveryInput<TActor>,
): ResolvedSkillDelivery<TActor> {
  const { skill, stage, caster, lockedTarget, enemies, collisionWorld, aimPoint } = input
  const timing = deriveSkillStageTiming(stage)
  const primary =
    stage.freeDirectionalDash && !stage.dashBackward
      ? null
      : findPrimaryTarget(caster, lockedTarget, enemies, skill.engageRangePx)
  const refPt = primary?.position ?? aimPoint ?? null
  const aimAngleRad =
    input.overrideAimAngleRad ??
    (stage.freeDirectionalDash && !stage.dashBackward
      ? resolveFreeDashAimAngleRad(caster, aimPoint)
      : refPt
        ? Math.atan2(refPt.y - caster.position.y, refPt.x - caster.position.x)
        : caster.aimAngleRad)
  const radius = stage.defaultAoeRadiusPx

  switch (stage.targetingMode) {
    case 'single_target': {
      const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      return {
        stage,
        timing,
        primaryTarget: primary,
        hitTargets: primary ? [primary] : [],
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
    case 'ground_target': {
      const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      const hitTargets = collisionWorld.queryActorsInCircle(impact, radius, enemies)
      return {
        stage,
        timing,
        primaryTarget: primary ?? hitTargets[0] ?? null,
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
    case 'self_aoe': {
      const origin = { x: caster.position.x, y: caster.position.y }
      const hitTargets = collisionWorld.queryActorsInCircle(origin, radius, enemies)
      return {
        stage,
        timing,
        primaryTarget: hitTargets[0] ?? null,
        hitTargets,
        impactGroundPoint: origin,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
    case 'melee_arc': {
      const hitTargets = collisionWorld.queryActorsInMeleeArc(
        caster.position,
        aimAngleRad,
        radius,
        stage.arcAngleDeg ?? 120,
        enemies,
        stage.forwardGroundOffsetPx,
      )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      return {
        stage,
        timing,
        primaryTarget: hitTargets[0] ?? null,
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
    case 'line_pierce': {
      const hitTargets = collisionWorld.queryActorsInLinePierce(
        caster.position,
        aimAngleRad,
        Math.max(radius, skill.engageRangePx),
        stage.lineWidthPx ?? 48,
        enemies,
      )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      return {
        stage,
        timing,
        primaryTarget: hitTargets[0] ?? null,
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
    case 'projectile': {
      const hitTargets = stage.projectileSpec
        ? []
        : collisionWorld.queryActorsInLinePierce(
            caster.position,
            aimAngleRad,
            Math.max(radius, skill.engageRangePx),
            stage.lineWidthPx ?? 48,
            enemies,
          )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      return {
        stage,
        timing,
        primaryTarget: hitTargets[0] ?? primary ?? null,
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: stage.projectileSpec?.radiusPx ?? radius,
      }
    }
    case 'ground_zone': {
      const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
      const zoneRadius = stage.groundZoneSpec?.radiusPx ?? radius
      const hitTargets = collisionWorld.queryActorsInCircle(impact, zoneRadius, enemies)
      return {
        stage,
        timing,
        primaryTarget: primary ?? hitTargets[0] ?? null,
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: null,
        aimAngleRad,
        effectiveAoeRadiusPx: zoneRadius,
      }
    }
    case 'dash_strike': {
      if (stage.dashBehindTargetOffsetPx !== undefined) {
        const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage)
        const hitTargets =
          radius <= 0
            ? []
            : collisionWorld.queryActorsInCircle(impact, Math.max(radius, stage.dashBehindTargetOffsetPx), enemies)
        return {
          stage,
          timing,
          primaryTarget: radius <= 0 ? primary : (primary ?? hitTargets[0] ?? null),
          hitTargets,
          impactGroundPoint: impact,
          dashDestination: null,
          aimAngleRad,
          effectiveAoeRadiusPx: radius,
        }
      }
      const stopBeforeTarget = Boolean(stage.dashStopBeforeTarget)
      const maxDash = stage.dashDistancePx ?? skill.engageRangePx
      const primaryDist = primary ? Math.hypot(primary.position.x - caster.position.x, primary.position.y - caster.position.y) : maxDash
      const effectiveDash = stopBeforeTarget && primary && !stage.dashBackward ? Math.max(0, Math.min(maxDash, primaryDist - 36)) : maxDash
      const sweepAngleRad = stage.dashBackward ? aimAngleRad + Math.PI : aimAngleRad
      const sweep = collisionWorld.sweepDashStrike(
        caster.position,
        sweepAngleRad,
        effectiveDash,
        stage.defaultAoeRadiusPx,
        !stopBeforeTarget || Boolean(stage.dashBackward),
        enemies,
        14,
      )
      const impact = stopBeforeTarget && !stage.dashBackward
        ? {
            x: sweep.destination.x + Math.cos(aimAngleRad) * Math.min(36, stage.forwardGroundOffsetPx),
            y: sweep.destination.y + Math.sin(aimAngleRad) * Math.min(36, stage.forwardGroundOffsetPx),
          }
        : sweep.destination
      const hitTargets = radius <= 0
        ? []
        : stopBeforeTarget
          ? collisionWorld.queryActorsInCircle(impact, radius, enemies)
          : stage.freeDirectionalDash
            ? queryActorsAlongSegmentCapsule(caster.position, sweep.destination, radius, enemies)
            : sweep.hitActors
      return {
        stage,
        timing,
        primaryTarget: radius <= 0 ? primary : (primary ?? hitTargets[0] ?? null),
        hitTargets,
        impactGroundPoint: impact,
        dashDestination: sweep.destination,
        aimAngleRad,
        effectiveAoeRadiusPx: radius,
      }
    }
  }
}

export function resolveDashBehindTargetPlacement(input: {
  readonly caster: WorldSpatialActor
  readonly target: WorldSpatialActor
  readonly offsetPx: number
  readonly collisionWorld: WorldCollisionWorld
}): { readonly destination: WorldPoint; readonly behindAimAngleRad: number } {
  const { caster, target, offsetPx, collisionWorld } = input
  const dx = target.position.x - caster.position.x
  const dy = target.position.y - caster.position.y
  const dist = Math.hypot(dx, dy)
  const ux = dist > 1e-4 ? dx / dist : Math.cos(caster.aimAngleRad)
  const uy = dist > 1e-4 ? dy / dist : Math.sin(caster.aimAngleRad)
  const desired = { x: target.position.x + ux * offsetPx, y: target.position.y + uy * offsetPx }
  const destination = !collisionWorld.isPointBlocked(desired.x, desired.y, caster.bodyRadiusPx)
    ? desired
    : collisionWorld.clampWalkableStep(target.position, desired, caster.bodyRadiusPx)
  const backDx = target.position.x - destination.x
  const backDy = target.position.y - destination.y
  const behindAimAngleRad = Math.hypot(backDx, backDy) > 1e-3 ? Math.atan2(backDy, backDx) : Math.atan2(-uy, -ux)
  return { destination, behindAimAngleRad }
}

export function buildSkillVfxEvent(input: {
  readonly id: string
  readonly seq: number
  readonly skill: CombatSkillDef
  readonly delivery: ResolvedSkillDelivery<WorldSpatialActor>
  readonly casterPos: WorldPoint
}): SkillVfxEvent {
  const { id, seq, skill, delivery, casterPos } = input
  const vfx = delivery.stage.vfx
  return {
    id,
    seq,
    kind: 'skill_burst',
    burstKind: vfx.burstKind,
    vfxPackId: vfx.vfxPackId,
    x: delivery.impactGroundPoint.x,
    y: delivery.impactGroundPoint.y,
    fromX: casterPos.x,
    fromY: casterPos.y,
    rotationRad: delivery.aimAngleRad,
    radiusPx: delivery.effectiveAoeRadiusPx,
    worldScale: vfx.worldScale,
    anchorPlane: vfx.anchorPlane,
    verticalOffsetPx: vfx.verticalOffsetPx,
    element: skill.element,
    delayMs: delivery.timing.vfxDelayMs,
    ttlMs: Math.max(
      250,
      delivery.stage.channelSpec
        ? Math.round(delivery.stage.channelSpec.durationSec * 1000)
        : delivery.timing.animDurationMs,
    ),
    hasBellWardVisual: vfx.hasBellWardVisual ?? false,
    ...(vfx.vfx3d ? { vfx3d: vfx.vfx3d } : {}),
  }
}
