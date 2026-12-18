// Declarative 2.5D skill stage targeting and VFX delivery system.
// Zero skillId branching: behavior is derived strictly from SkillStageDeliverySpec.

import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { deriveSkillStageTiming, type DerivedSkillStageTiming } from '../combat/CombatTiming'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import {
  logicalAngleToWorldDir,
  metersToPx46,
  px46ToMeters,
  worldAngleOffsetLogicalPoint,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
  worldSegmentCapsuleDistanceMeters,
} from './spatial/worldCombatMeters'

export interface ResolveSkillDeliveryInput<TActor extends WorldSpatialActor> {
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly caster: WorldSpatialActor & { readonly moveDirX?: number; readonly moveDirY?: number }
  readonly lockedTarget: TActor | null
  readonly enemies: readonly TActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly aimPoint?: WorldPoint | null
  readonly lockImpactPoint?: boolean
  readonly overrideAimAngleRad?: number
  readonly animTimeScale?: number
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
  readonly attackSpeedScale?: number
}

function isAliveTarget(actor: WorldSpatialActor | null | undefined): boolean {
  return Boolean(actor && actor.actorState !== 'dead' && actor.combatEntity.alive && actor.combatEntity.currentHp > 0)
}

function queryActorsAlongSegmentCapsule<TActor extends WorldSpatialActor>(
  from: WorldPoint,
  to: WorldPoint,
  radiusPx: number,
  enemies: readonly TActor[],
  zonePxPerMeter: number,
): TActor[] {
  const radiusM = px46ToMeters(radiusPx)
  const hits: { actor: TActor; distSq: number }[] = []
  for (const enemy of enemies) {
    if (!isAliveTarget(enemy)) continue
    const cap = worldSegmentCapsuleDistanceMeters(from, to, enemy.position, zonePxPerMeter)
    if (cap.distToSegmentM <= radiusM + px46ToMeters(enemy.bodyRadiusPx)) {
      hits.push({ actor: enemy, distSq: cap.distSqFromOriginM })
    }
  }
  hits.sort((a, b) => a.distSq - b.distSq)
  return hits.map((h) => h.actor)
}

function hasLiveMoveVector(caster: { readonly moveDirX?: number; readonly moveDirY?: number }): boolean {
  return Math.hypot(caster.moveDirX ?? 0, caster.moveDirY ?? 0) > 0.01
}

function resolveFreeDashAimAngleRad(
  caster: WorldSpatialActor & { readonly moveDirX?: number; readonly moveDirY?: number },
  aimPoint: WorldPoint | null | undefined,
): number {
  const mx = caster.moveDirX ?? 0
  const my = caster.moveDirY ?? 0
  if (Math.hypot(mx, my) > 0.01) return Math.atan2(my, mx)
  if (aimPoint && Math.hypot(aimPoint.x - caster.position.x, aimPoint.y - caster.position.y) > 8) {
    return Math.atan2(aimPoint.y - caster.position.y, aimPoint.x - caster.position.x)
  }
  return caster.aimAngleRad
}

function findPrimaryTarget<TActor extends WorldSpatialActor>(
  caster: WorldSpatialActor,
  lockedTarget: TActor | null,
  enemies: readonly TActor[],
  rangePx: number,
  zonePxPerMeter: number,
): TActor | null {
  const rangeM = px46ToMeters(rangePx)
  const casterBodyM = px46ToMeters(caster.bodyRadiusPx)
  if (lockedTarget && isAliveTarget(lockedTarget)) {
    const reachM = rangeM + casterBodyM + px46ToMeters(lockedTarget.bodyRadiusPx)
    if (worldGroundDistanceMeters(caster.position, lockedTarget.position, zonePxPerMeter) <= reachM) {
      return lockedTarget
    }
  }
  let best: TActor | null = null
  let bestDistM = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (!isAliveTarget(enemy)) continue
    const dM = worldGroundDistanceMeters(caster.position, enemy.position, zonePxPerMeter)
    const reachM = rangeM + casterBodyM + px46ToMeters(enemy.bodyRadiusPx)
    if (dM <= reachM && dM < bestDistM) {
      bestDistM = dM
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
  zonePxPerMeter: number,
): WorldPoint {
  if (primaryTarget) {
    return { x: primaryTarget.position.x, y: primaryTarget.position.y }
  }
  if (aimPoint) {
    const delta = worldGroundDeltaMeters(
      aimPoint.x - caster.position.x,
      aimPoint.y - caster.position.y,
      zonePxPerMeter,
    )
    const clampedM = Math.min(
      px46ToMeters(rangePx),
      Math.max(px46ToMeters(stage.forwardGroundOffsetPx) * 0.5, delta.distM),
    )
    const dir =
      delta.distM > 1e-4
        ? { dirWx: delta.dwx / delta.distM, dirWz: delta.dwz / delta.distM }
        : logicalAngleToWorldDir(aimAngleRad)
    const offset = worldDirToLogicalDeltaPx(dir.dirWx, dir.dirWz, clampedM, zonePxPerMeter)
    return { x: caster.position.x + offset.dxPx, y: caster.position.y + offset.dyPx }
  }
  return worldAngleOffsetLogicalPoint(caster.position, aimAngleRad, stage.forwardGroundOffsetPx, zonePxPerMeter)
}

export function resolveSkillStageDelivery<TActor extends WorldSpatialActor>(
  input: ResolveSkillDeliveryInput<TActor>,
): ResolvedSkillDelivery<TActor> {
  const safeScale = Number.isFinite(input.animTimeScale) ? Math.max(0.5, Math.min(2.5, input.animTimeScale!)) : 1
  return { ...resolveSkillStageDeliveryCore(input, safeScale), attackSpeedScale: safeScale }
}

function resolveSkillStageDeliveryCore<TActor extends WorldSpatialActor>(
  input: ResolveSkillDeliveryInput<TActor>,
  animTimeScale: number,
): ResolvedSkillDelivery<TActor> {
  const { skill, stage, caster, lockedTarget, enemies, collisionWorld, aimPoint } = input
  const zonePxPerMeter = collisionWorld.getZonePxPerMeter()
  const timing = deriveSkillStageTiming(stage, animTimeScale)
  const liveWasdSteer = Boolean(stage.freeDirectionalDash && hasLiveMoveVector(caster))
  const effectiveRangePx =
    stage.targetingMode === 'projectile'
      ? Math.max(skill.engageRangePx, stage.projectileSpec?.maxRangePx ?? 0)
      : skill.engageRangePx
  const lockedGroundImpact = Boolean(input.lockImpactPoint && aimPoint)
  const primary =
    lockedGroundImpact || (stage.freeDirectionalDash && (!stage.dashBackward || liveWasdSteer))
      ? null
      : findPrimaryTarget(caster, lockedTarget, enemies, effectiveRangePx, zonePxPerMeter)
  const refPt = primary?.position ?? aimPoint ?? null
  const aimAngleRad =
    input.overrideAimAngleRad ??
    (stage.freeDirectionalDash && (!stage.dashBackward || liveWasdSteer)
      ? resolveFreeDashAimAngleRad(caster, aimPoint)
      : refPt
        ? Math.atan2(refPt.y - caster.position.y, refPt.x - caster.position.x)
        : caster.aimAngleRad)
  const radius = stage.defaultAoeRadiusPx

  switch (stage.targetingMode) {
    case 'single_target': {
      const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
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
      const impact = lockedGroundImpact && aimPoint
        ? { x: aimPoint.x, y: aimPoint.y }
        : resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
      const hitTargets = collisionWorld.queryActorsInCircle(impact, radius, enemies, zonePxPerMeter)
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
      const hitTargets = collisionWorld.queryActorsInCircle(origin, radius, enemies, zonePxPerMeter)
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
        zonePxPerMeter,
      )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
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
        undefined,
        zonePxPerMeter,
      )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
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
            Math.max(radius, effectiveRangePx),
            stage.lineWidthPx ?? 48,
            enemies,
            undefined,
            zonePxPerMeter,
          )
      const impact = resolveGroundImpactPoint(caster, hitTargets[0] ?? primary, aimPoint, aimAngleRad, effectiveRangePx, stage, zonePxPerMeter)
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
      const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
      const zoneRadius = stage.groundZoneSpec?.radiusPx ?? radius
      const hitTargets = collisionWorld.queryActorsInCircle(impact, zoneRadius, enemies, zonePxPerMeter)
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
        const impact = resolveGroundImpactPoint(caster, primary, aimPoint, aimAngleRad, skill.engageRangePx, stage, zonePxPerMeter)
        const hitTargets =
          radius <= 0
            ? []
            : collisionWorld.queryActorsInCircle(impact, Math.max(radius, stage.dashBehindTargetOffsetPx), enemies, zonePxPerMeter)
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
      const primaryDistPx46 = primary
        ? metersToPx46(worldGroundDistanceMeters(caster.position, primary.position, zonePxPerMeter))
        : maxDash
      const useBackStep = Boolean(stage.dashBackward && !liveWasdSteer)
      const effectiveDash = stopBeforeTarget && primary && !useBackStep ? Math.max(0, Math.min(maxDash, primaryDistPx46 - 36)) : maxDash
      const sweepAngleRad = useBackStep ? aimAngleRad + Math.PI : aimAngleRad
      const sweep = collisionWorld.sweepDashStrike(
        caster.position,
        sweepAngleRad,
        effectiveDash,
        stage.defaultAoeRadiusPx,
        !stopBeforeTarget || useBackStep,
        enemies,
        14,
        zonePxPerMeter,
      )
      const impact = stopBeforeTarget && !useBackStep
        ? worldAngleOffsetLogicalPoint(
            sweep.destination,
            aimAngleRad,
            Math.min(36, stage.forwardGroundOffsetPx),
            zonePxPerMeter,
          )
        : sweep.destination
      const hitTargets = radius <= 0
        ? []
        : stage.dashLandingAoe || stopBeforeTarget
          ? collisionWorld.queryActorsInCircle(impact, radius, enemies, zonePxPerMeter)
          : stage.freeDirectionalDash
            ? queryActorsAlongSegmentCapsule(caster.position, sweep.destination, radius, enemies, zonePxPerMeter)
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
  const zonePxPerMeter = collisionWorld.getZonePxPerMeter()
  const delta = worldGroundDeltaMeters(
    target.position.x - caster.position.x,
    target.position.y - caster.position.y,
    zonePxPerMeter,
  )
  const dir =
    delta.distM > 1e-4
      ? { dirWx: delta.dwx / delta.distM, dirWz: delta.dwz / delta.distM }
      : logicalAngleToWorldDir(caster.aimAngleRad)
  const offsetDelta = worldDirToLogicalDeltaPx(dir.dirWx, dir.dirWz, px46ToMeters(offsetPx), zonePxPerMeter)
  const desired = { x: target.position.x + offsetDelta.dxPx, y: target.position.y + offsetDelta.dyPx }
  const destination = !collisionWorld.isPointBlocked(desired.x, desired.y, caster.bodyRadiusPx)
    ? desired
    : collisionWorld.clampWalkableStep(target.position, desired, caster.bodyRadiusPx)
  const backDx = target.position.x - destination.x
  const backDy = target.position.y - destination.y
  const behindAimAngleRad = Math.hypot(backDx, backDy) > 1e-3 ? Math.atan2(backDy, backDx) : Math.atan2(-offsetDelta.dyPx, -offsetDelta.dxPx)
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
    contactDelayMs: delivery.timing.contactDelayMs,
    ...(delivery.attackSpeedScale !== undefined ? { attackSpeedScale: delivery.attackSpeedScale } : {}),
    hasBellWardVisual: vfx.hasBellWardVisual ?? false,
    ...(vfx.vfx3d ? { vfx3d: vfx.vfx3d } : {}),
  }
}
