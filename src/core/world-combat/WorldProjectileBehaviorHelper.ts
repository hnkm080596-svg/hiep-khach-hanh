// Declarative projectile behavior helper for Wave 2B+ mechanics:
// MP-ratio spread solver, curving/homing missile steering with empty-ground anti-U-turn,
// radial Frozen-Orb child needle emitter (periodic rings + final nova), non-emitter-first
// eviction, and per-cast same-target diminishing damage curve. Zero skillId/sectId branching.

import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type {
  SkillProjectileHomingSpec,
  SkillProjectileRadialEmitterSpec,
  SkillProjectileSpec,
} from '../contracts/combatVfx3d'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  CANONICAL_PX_PER_METER,
  logicalAngleToWorldDir,
  normalizeSignedAngleRad,
  px46ToMeters,
  worldDirToLogicalAngleRad,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
} from './spatial/worldCombatMeters'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

export interface ProjectileRadialEmitterRuntimeState {
  readonly spec: SkillProjectileRadialEmitterSpec
  readonly childStage: SkillStageDeliverySpec
  nextEmitAgeSec: number
  ringIndex: number
  readonly baseAngleRad: number
  novaEmitted: boolean
}

export interface ActiveWorldProjectile {
  readonly projectileId: string
  readonly castGroupId: string
  ownerId: string
  readonly originOwnerId: string
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  x: number
  y: number
  vx: number
  vy: number
  dirWx: number
  dirWz: number
  readonly speedPxPerSec: number
  currentSpeedPxPerSec?: number
  ageSec?: number
  rotationRad: number
  radiusPx: number
  readonly startRadiusPx?: number
  readonly endRadiusPx?: number
  readonly pierceAll?: boolean
  readonly maxRangePx: number
  readonly stopsAtObstacle: boolean
  readonly passThroughEnemies?: boolean
  traveledPx: number
  pierceRemaining: number
  damageMultiplier: number
  readonly hostileBaseDamage?: number
  reflected: boolean
  dodgedByPlayer?: boolean
  readonly hitEnemyIds: Set<string>
  homingTargetId?: string
  homingFallbackPoint?: WorldPoint
  radialEmitter?: ProjectileRadialEmitterRuntimeState
}

const HOMING_SPEED_RAMP_SEC = 0.35
const HOMING_CLOSE_BOOST_MULT = 2.5
const FALLBACK_ARRIVAL_PX = 24

export function computePreCastMpRatio(entity: { readonly currentMp: number; readonly maxMp: number }): number {
  if (!Number.isFinite(entity.maxMp) || entity.maxMp <= 0 || !Number.isFinite(entity.currentMp)) return 0
  return Math.max(0, Math.min(1, entity.currentMp / entity.maxMp))
}

export function resolveProjectileLaunchAnglesDeg(
  spec: SkillProjectileSpec,
  preCastMpRatio?: number,
): readonly number[] {
  const mpSpread = spec.mpRatioSpreadSpec
  if (mpSpread) {
    const ratio = preCastMpRatio === undefined
      ? 1
      : Number.isFinite(preCastMpRatio)
        ? Math.max(0, Math.min(1, preCastMpRatio))
        : 0
    const rawCount = ratio <= 0 ? mpSpread.minCount : Math.ceil(ratio * mpSpread.maxCount)
    const count = Math.max(mpSpread.minCount, Math.min(mpSpread.maxCount, rawCount))
    const out: number[] = []
    for (let i = 0; i < count; i += 1) {
      out.push((i - (count - 1) * 0.5) * mpSpread.angleStepDeg)
    }
    return out
  }
  if (spec.initialFanAnglesDeg && spec.initialFanAnglesDeg.length > 0) {
    return spec.initialFanAnglesDeg
  }
  const count = Math.max(1, spec.spreadCount)
  if (count === 1) return [0]
  const out: number[] = []
  for (let i = 0; i < count; i += 1) {
    out.push(-spec.spreadAngleDeg * 0.5 + (spec.spreadAngleDeg * i) / (count - 1))
  }
  return out
}

export function computeHomingFallbackPoint(
  origin: WorldPoint,
  aimAngleRad: number,
  forwardDistPx: number,
  zonePxPerMeter: number,
): WorldPoint {
  const { dirWx, dirWz } = logicalAngleToWorldDir(aimAngleRad)
  const delta = worldDirToLogicalDeltaPx(dirWx, dirWz, px46ToMeters(forwardDistPx), zonePxPerMeter)
  return { x: origin.x + delta.dxPx, y: origin.y + delta.dyPx }
}

export function resolveSameTargetDamageScale(
  proj: ActiveWorldProjectile,
  priorHits: number,
  fallbackShotgunScale: number,
): number {
  const curve = proj.stage.projectileSpec?.sameTargetDamageMultipliers
  if (curve && curve.length > 0) {
    const idx = Math.min(Math.max(0, priorHits), curve.length - 1)
    return (curve[idx] ?? 1.0) * proj.damageMultiplier
  }
  const isSimultaneousSpread = (proj.stage.projectileSpec?.spreadCount ?? 1) > 1
  const scale = priorHits === 0 || !isSimultaneousSpread ? 1.0 : fallbackShotgunScale
  return scale * proj.damageMultiplier
}

export function selectProjectileEvictionIndex(projectiles: readonly ActiveWorldProjectile[]): number {
  for (let i = 0; i < projectiles.length; i += 1) {
    if (!projectiles[i]!.radialEmitter) return i
  }
  return 0
}

function isLiveEnemy(enemy: WorldEnemyActor): boolean {
  return enemy.actorState !== 'dead' && enemy.combatEntity.alive && enemy.combatEntity.currentHp > 0
}

function resolveHomingSteerTarget(
  proj: ActiveWorldProjectile,
  enemies: readonly WorldEnemyActor[],
  zonePxPerMeter: number,
): { readonly point: WorldPoint; readonly isFallback: boolean } | null {
  if (proj.homingTargetId) {
    const locked = enemies.find((e) => e.id === proj.homingTargetId && isLiveEnemy(e))
    if (locked && !proj.hitEnemyIds.has(locked.id)) {
      return { point: locked.position, isFallback: false }
    }
    const maxDistM = px46ToMeters(proj.maxRangePx)
    let best: WorldEnemyActor | null = null
    let bestDistM = maxDistM
    for (const enemy of enemies) {
      if (!isLiveEnemy(enemy) || proj.hitEnemyIds.has(enemy.id)) continue
      const delta = worldGroundDeltaMeters(enemy.position.x - proj.x, enemy.position.y - proj.y, zonePxPerMeter)
      if (delta.distM < bestDistM && delta.dwx * proj.dirWx + delta.dwz * proj.dirWz >= 0) {
        bestDistM = delta.distM
        best = enemy
      }
    }
    if (best) {
      proj.homingTargetId = best.id
      return { point: best.position, isFallback: false }
    }
  }
  if (proj.homingFallbackPoint) {
    return { point: proj.homingFallbackPoint, isFallback: true }
  }
  return null
}

function computeEffectiveTurnRate(
  spec: SkillProjectileHomingSpec,
  homingAgeSec: number,
  distPx: number,
): number {
  const baseRate = spec.turnRateRadPerSec + spec.turnAccelRadPerSec2 * homingAgeSec
  if (spec.closeRangeTurnBoostPx <= 0 || distPx >= spec.closeRangeTurnBoostPx) return baseRate
  const closeness = 1 - Math.max(0, distPx) / spec.closeRangeTurnBoostPx
  return baseRate * (1 + HOMING_CLOSE_BOOST_MULT * closeness)
}

export function stepProjectileHomingSubstep(
  proj: ActiveWorldProjectile,
  subDt: number,
  enemies: readonly WorldEnemyActor[],
  zonePxPerMeter: number,
): number {
  const spec = proj.stage.projectileSpec?.homingSpec
  if (!spec) return proj.currentSpeedPxPerSec ?? proj.speedPxPerSec

  const age = proj.ageSec ?? 0
  if (age < spec.homingDelaySec) return proj.speedPxPerSec

  const homingAge = age - spec.homingDelaySec
  const rampT = Math.min(1, homingAge / HOMING_SPEED_RAMP_SEC)
  const curSpeed = proj.speedPxPerSec * (1 + (spec.maxSpeedMultiplier - 1) * rampT)
  proj.currentSpeedPxPerSec = curSpeed

  const target = resolveHomingSteerTarget(proj, enemies, zonePxPerMeter)
  if (!target) return curSpeed

  const delta = worldGroundDeltaMeters(target.point.x - proj.x, target.point.y - proj.y, zonePxPerMeter)
  const distPx = delta.distM * CANONICAL_PX_PER_METER
  if (target.isFallback) {
    const forwardDot = delta.dwx * proj.dirWx + delta.dwz * proj.dirWz
    if (distPx <= FALLBACK_ARRIVAL_PX || forwardDot <= 0) {
      proj.homingFallbackPoint = undefined
      return curSpeed
    }
  }
  if (delta.distM <= 1e-4) return curSpeed

  const curAngle = Math.atan2(proj.dirWz, proj.dirWx)
  const desiredAngle = Math.atan2(delta.dwz, delta.dwx)
  const angleDiff = normalizeSignedAngleRad(desiredAngle - curAngle)
  const maxTurn = computeEffectiveTurnRate(spec, homingAge, distPx) * subDt
  const clampedTurn = Math.max(-maxTurn, Math.min(maxTurn, angleDiff))
  const nextAngle = curAngle + clampedTurn
  proj.dirWx = Math.cos(nextAngle)
  proj.dirWz = Math.sin(nextAngle)
  proj.rotationRad = worldDirToLogicalAngleRad(proj.dirWx, proj.dirWz)
  return curSpeed
}

function buildRadialChildStage(
  parentStage: SkillStageDeliverySpec,
  radialSpec: SkillProjectileRadialEmitterSpec,
  parentSameTargetMultipliers?: readonly number[],
): SkillStageDeliverySpec {
  const childProjSpec: SkillProjectileSpec = {
    speedPxPerSec: radialSpec.childSpeedPxPerSec,
    radiusPx: radialSpec.childRadiusPx,
    maxRangePx: radialSpec.childMaxRangePx,
    pierceCount: radialSpec.childPierceCount,
    spreadCount: 1,
    spreadAngleDeg: 0,
    stopsAtObstacle: radialSpec.childStopsAtObstacle,
    ...(parentSameTargetMultipliers ? { sameTargetDamageMultipliers: [...parentSameTargetMultipliers] } : {}),
  }
  return {
    ...parentStage,
    stageId: `${parentStage.stageId}_radial_child`,
    targetingMode: 'projectile',
    stagePowerRatio: radialSpec.childPowerRatio,
    flatBonusDamageScale: radialSpec.childPowerRatio,
    breakDamage: radialSpec.childBreakDamage,
    projectileSpec: childProjSpec,
    repeatHitSpec: undefined,
    secondaryProjectileSpec: undefined,
    groundZoneSpec: undefined,
    vortexPullSpec: undefined,
    selfBuffSpec: undefined,
    onHitBurstKind: radialSpec.childOnHitBurstKind ?? parentStage.onHitBurstKind,
    onHitVfx3d: radialSpec.childOnHitVfx3d ?? parentStage.onHitVfx3d,
    vfx: {
      ...parentStage.vfx,
      burstKind: radialSpec.childBurstKind,
      vfx3d: radialSpec.childVfx3d,
    },
  }
}

export function createRadialEmitterState(
  parentStage: SkillStageDeliverySpec,
  baseAngleRad: number,
): ProjectileRadialEmitterRuntimeState | undefined {
  const radialSpec = parentStage.projectileSpec?.radialEmitterSpec
  if (!radialSpec) return undefined
  return {
    spec: radialSpec,
    childStage: buildRadialChildStage(
      parentStage,
      radialSpec,
      parentStage.projectileSpec?.sameTargetDamageMultipliers,
    ),
    nextEmitAgeSec: radialSpec.firstEmitDelaySec,
    ringIndex: 0,
    baseAngleRad,
    novaEmitted: false,
  }
}

function spawnRadialNeedleRing(input: {
  readonly parent: ActiveWorldProjectile
  readonly emitter: ProjectileRadialEmitterRuntimeState
  readonly count: number
  readonly ringBaseWorldAngleRad: number
  readonly zonePxPerMeter: number
  readonly collisionWorld: WorldCollisionWorld
  readonly nextProjectileId: () => string
  readonly outChildren: ActiveWorldProjectile[]
}): void {
  const { parent, emitter, count, ringBaseWorldAngleRad, zonePxPerMeter, collisionWorld, nextProjectileId, outChildren } = input
  if (count <= 0) return
  const { spec, childStage } = emitter
  const speedM = px46ToMeters(spec.childSpeedPxPerSec)
  const rimOffsetM = px46ToMeters(spec.childSpawnRimOffsetPx)
  const childPadPx = Math.max(3, px46ToMeters(spec.childRadiusPx) * 0.4 * zonePxPerMeter)

  for (let i = 0; i < count; i += 1) {
    const worldAngle = ringBaseWorldAngleRad + (Math.PI * 2 * i) / count
    const dirWx = Math.cos(worldAngle)
    const dirWz = Math.sin(worldAngle)
    const rimDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, rimOffsetM, zonePxPerMeter)
    const rawX = parent.x + rimDelta.dxPx
    const rawY = parent.y + rimDelta.dyPx
    const useCenter = spec.childStopsAtObstacle && collisionWorld.isPointBlocked(rawX, rawY, childPadPx)
    const vel = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM, zonePxPerMeter)
    outChildren.push({
      projectileId: nextProjectileId(),
      castGroupId: parent.castGroupId,
      ownerId: parent.ownerId,
      originOwnerId: parent.originOwnerId,
      skill: parent.skill,
      stage: childStage,
      x: useCenter ? parent.x : rawX,
      y: useCenter ? parent.y : rawY,
      vx: vel.dxPx,
      vy: vel.dyPx,
      dirWx,
      dirWz,
      speedPxPerSec: spec.childSpeedPxPerSec,
      rotationRad: worldDirToLogicalAngleRad(dirWx, dirWz),
      radiusPx: spec.childRadiusPx,
      maxRangePx: spec.childMaxRangePx,
      stopsAtObstacle: spec.childStopsAtObstacle,
      traveledPx: 0,
      pierceRemaining: spec.childPierceCount,
      damageMultiplier: parent.damageMultiplier,
      reflected: false,
      hitEnemyIds: new Set<string>(),
    })
  }
}

export function stepRadialEmitterSubstep(input: {
  readonly parent: ActiveWorldProjectile
  readonly zonePxPerMeter: number
  readonly collisionWorld: WorldCollisionWorld
  readonly nextProjectileId: () => string
  readonly outChildren: ActiveWorldProjectile[]
}): void {
  const emitter = input.parent.radialEmitter
  if (!emitter) return
  const age = input.parent.ageSec ?? 0
  const stepRad = (emitter.spec.ringAngularStepDeg * Math.PI) / 180
  while (age + 1e-6 >= emitter.nextEmitAgeSec) {
    const ringAngle = emitter.baseAngleRad + emitter.ringIndex * stepRad
    spawnRadialNeedleRing({
      parent: input.parent,
      emitter,
      count: emitter.spec.needlesPerRing,
      ringBaseWorldAngleRad: ringAngle,
      zonePxPerMeter: input.zonePxPerMeter,
      collisionWorld: input.collisionWorld,
      nextProjectileId: input.nextProjectileId,
      outChildren: input.outChildren,
    })
    emitter.ringIndex += 1
    emitter.nextEmitAgeSec += emitter.spec.emitIntervalSec
  }
}

export function emitRadialEmitterFinalNova(input: {
  readonly parent: ActiveWorldProjectile
  readonly zonePxPerMeter: number
  readonly collisionWorld: WorldCollisionWorld
  readonly nextProjectileId: () => string
  readonly outChildren: ActiveWorldProjectile[]
}): void {
  const emitter = input.parent.radialEmitter
  if (!emitter || emitter.novaEmitted || emitter.spec.finalNovaCount <= 0) return
  emitter.novaEmitted = true
  const stepRad = (emitter.spec.ringAngularStepDeg * Math.PI) / 180
  spawnRadialNeedleRing({
    parent: input.parent,
    emitter,
    count: emitter.spec.finalNovaCount,
    ringBaseWorldAngleRad: emitter.baseAngleRad + emitter.ringIndex * stepRad,
    zonePxPerMeter: input.zonePxPerMeter,
    collisionWorld: input.collisionWorld,
    nextProjectileId: input.nextProjectileId,
    outChildren: input.outChildren,
  })
}
