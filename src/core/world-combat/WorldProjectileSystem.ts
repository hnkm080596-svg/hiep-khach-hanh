// Real-time 3D projectile flight physics: bounded pool (cap 64, non-emitter-first eviction),
// obstacle collision via WorldCollisionWorld, target pierce tracking, diminishing/shotgun
// falloff, curving homing steering, radial Frozen-Orb child emission, and projectile reflection.

import type { CombatSkillDef, ElementOrPhysical, SkillStageDeliverySpec } from '../contracts/combat'
import type { WorldProjectileVisualState } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  logicalAngleToWorldDir,
  normalizeSignedAngleRad,
  px46ToMeters,
  resolveZonePxPerMeter,
  worldDirToLogicalAngleRad,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from './spatial/worldCombatMeters'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import {
  createRadialEmitterState,
  emitRadialEmitterFinalNova,
  resolveProjectileLaunchAnglesDeg,
  resolveSameTargetDamageScale,
  selectProjectileEvictionIndex,
  stepProjectileHomingSubstep,
  stepRadialEmitterSubstep,
  type ActiveWorldProjectile,
} from './WorldProjectileBehaviorHelper'

export type { ActiveWorldProjectile }

export const MAX_ACTIVE_PROJECTILES = 64
export const SHOTGUN_SUBSEQUENT_DAMAGE_SCALE = 0.35

export interface ProjectileHitEvent {
  readonly projectile: ActiveWorldProjectile
  readonly target: WorldEnemyActor
  readonly shotgunDamageScale: number
  readonly allowSealApplication: boolean
}

export interface ProjectilePlayerTarget {
  readonly id: string
  readonly position: WorldPoint
  readonly bodyRadiusPx: number
  readonly alive: boolean
  readonly iFrameRemainingSec?: number
}

export interface HostileProjectileSpawnInput {
  readonly ownerId: string
  readonly origin: WorldPoint
  readonly aimAngleRad: number
  readonly speedPxPerSec: number
  readonly radiusPx?: number
  readonly maxRangePx?: number
  readonly stopsAtObstacle?: boolean
  readonly element?: ElementOrPhysical
  readonly baseDamage: number
  readonly skillId?: string
  readonly zonePxPerMeter?: number
}

function buildHostileProjectileSkill(
  skillId: string,
  element: ElementOrPhysical,
  radiusPx: number,
  speedPxPerSec: number,
  maxRangePx: number,
  stopsAtObstacle: boolean,
): { readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec } {
  const stage: SkillStageDeliverySpec = {
    stageId: `${skillId}_stage`,
    animKey: 'attack',
    animFrames: 8,
    animFps: 24,
    contactFrame: 4,
    stagePowerRatio: 1,
    targetingMode: 'projectile',
    forwardGroundOffsetPx: 18,
    defaultAoeRadiusPx: radiusPx,
    projectileSpec: {
      speedPxPerSec,
      radiusPx,
      maxRangePx,
      pierceCount: 0,
      spreadCount: 1,
      spreadAngleDeg: 0,
      stopsAtObstacle,
    },
    vfx: {
      burstKind: 'hostile_bolt',
      vfxPackId: 'vfx_slash_basic',
      vfxFps: 24,
      vfxStartFrame: 0,
      vfxPeakFrame: 2,
      vfxEndFrame: 8,
      anchorPlane: 'body_25d',
      verticalOffsetPx: -16,
      worldScale: 1,
    },
  }
  const skill: CombatSkillDef = {
    skillId,
    slotId: 'special',
    nameKey: `skills.${skillId}.name`,
    descriptionKey: `skills.${skillId}.desc`,
    element,
    damageType: element === 'physical' ? 'physical' : 'elemental',
    damageComponents:
      element === 'physical'
        ? [{ kind: 'physical', ratio: 1 }]
        : [{ kind: 'element', element, ratio: 1 }],
    powerMultiplier: 1.0,
    mpCost: 0,
    cooldownSec: 0,
    engageRangePx: maxRangePx,
    canTriggerReactions: false,
    comboExecutionMode: 'per_cast_cycle',
    stages: [stage],
  }
  return { skill, stage }
}

export class WorldProjectileSystem {
  private projectiles: ActiveWorldProjectile[] = []
  private readonly castGroupHits = new Map<string, number>()
  private readonly claimedOnHitVfxGroups = new Set<string>()
  private nextId = 0

  reset(): void {
    this.projectiles = []
    this.castGroupHits.clear()
    this.claimedOnHitVfxGroups.clear()
  }

  tryClaimCastOnHitVfx(castGroupId: string): boolean {
    if (this.claimedOnHitVfxGroups.has(castGroupId)) return false
    if (this.claimedOnHitVfxGroups.size >= 64) {
      const oldest = this.claimedOnHitVfxGroups.values().next().value
      if (oldest !== undefined) this.claimedOnHitVfxGroups.delete(oldest)
    }
    this.claimedOnHitVfxGroups.add(castGroupId)
    return true
  }

  getActiveCount(): number {
    return this.projectiles.length
  }

  spawnFromStage(input: {
    readonly ownerId: string; readonly skill: CombatSkillDef; readonly stage: SkillStageDeliverySpec
    readonly origin: WorldPoint; readonly aimAngleRad: number; readonly castGroupId: string
    readonly zonePxPerMeter?: number; readonly collisionWorld?: WorldCollisionWorld; readonly preCastMpRatio?: number
    readonly homingTargetId?: string; readonly homingFallbackPoint?: WorldPoint
  }): readonly ActiveWorldProjectile[] {
    const spec = input.stage.projectileSpec
    if (!spec) return []
    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter ?? input.collisionWorld?.getZonePxPerMeter())
    const baseHeading = logicalAngleToWorldDir(input.aimAngleRad)
    const speedM = px46ToMeters(spec.speedPxPerSec)
    const spawnOffsetM = px46ToMeters(Math.min(20, input.stage.forwardGroundOffsetPx))
    const obstaclePadPx = Math.max(3, px46ToMeters(Math.min(18, spec.radiusPx)) * 0.4 * zonePx)
    const launchAnglesDeg = resolveProjectileLaunchAnglesDeg(spec, input.preCastMpRatio)
    const spawned: ActiveWorldProjectile[] = []

    for (const offsetDeg of launchAnglesDeg) {
      const worldAngle = baseHeading.worldAngleRad + (offsetDeg * Math.PI) / 180
      const dirWx = Math.cos(worldAngle)
      const dirWz = Math.sin(worldAngle)
      const spawnDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, spawnOffsetM, zonePx)
      const rawSpawnX = input.origin.x + spawnDelta.dxPx
      const rawSpawnY = input.origin.y + spawnDelta.dyPx
      const spawnBlocked = Boolean(spec.stopsAtObstacle && input.collisionWorld?.isPointBlocked(rawSpawnX, rawSpawnY, obstaclePadPx))
      const vel = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM, zonePx)
      const logicalAngle = worldDirToLogicalAngleRad(dirWx, dirWz)
      const radialEmitter = createRadialEmitterState(input.stage, worldAngle)
      const proj: ActiveWorldProjectile = {
        projectileId: `proj_${++this.nextId}`, castGroupId: input.castGroupId,
        ownerId: input.ownerId, originOwnerId: input.ownerId, skill: input.skill, stage: input.stage,
        x: spawnBlocked ? input.origin.x : rawSpawnX, y: spawnBlocked ? input.origin.y : rawSpawnY,
        vx: vel.dxPx, vy: vel.dyPx, dirWx, dirWz,
        speedPxPerSec: spec.speedPxPerSec, currentSpeedPxPerSec: spec.speedPxPerSec, ageSec: 0,
        rotationRad: logicalAngle, radiusPx: spec.radiusPx,
        startRadiusPx: spec.radiusPx,
        ...(spec.endRadiusPx !== undefined ? { endRadiusPx: spec.endRadiusPx } : {}),
        ...(spec.pierceAll ? { pierceAll: true } : {}),
        maxRangePx: spec.maxRangePx, stopsAtObstacle: spec.stopsAtObstacle,
        ...(spec.passThroughEnemies ? { passThroughEnemies: true } : {}),
        traveledPx: 0, pierceRemaining: spec.pierceCount, damageMultiplier: 1.0,
        reflected: false, hitEnemyIds: new Set<string>(),
        ...(input.homingTargetId ? { homingTargetId: input.homingTargetId } : {}),
        ...(input.homingFallbackPoint ? { homingFallbackPoint: { ...input.homingFallbackPoint } } : {}),
        ...(radialEmitter ? { radialEmitter } : {}),
      }
      this.enqueueProjectile(proj)
      spawned.push(proj)
    }
    return spawned
  }

  spawnHostileProjectile(input: HostileProjectileSpawnInput): ActiveWorldProjectile {
    const radiusPx = Math.max(10, Math.min(60, input.radiusPx ?? 16))
    const maxRangePx = Math.max(80, Math.min(420, input.maxRangePx ?? 320))
    const speedPxPerSec = Math.max(200, Math.min(1200, input.speedPxPerSec))
    const stopsAtObstacle = input.stopsAtObstacle ?? true
    const element = input.element ?? 'physical'
    const skillId = input.skillId ?? 'enemy_ranged_bolt'
    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter)
    const { dirWx, dirWz } = logicalAngleToWorldDir(input.aimAngleRad)
    const speedM = px46ToMeters(speedPxPerSec)
    const spawnDelta = worldDirToLogicalDeltaPx(dirWx, dirWz, px46ToMeters(14), zonePx)
    const vel = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM, zonePx)
    const built = buildHostileProjectileSkill(skillId, element, radiusPx, speedPxPerSec, maxRangePx, stopsAtObstacle)
    const proj: ActiveWorldProjectile = {
      projectileId: `proj_${++this.nextId}`,
      castGroupId: `cg_hostile_${this.nextId}`,
      ownerId: input.ownerId,
      originOwnerId: input.ownerId,
      skill: built.skill,
      stage: built.stage,
      x: input.origin.x + spawnDelta.dxPx,
      y: input.origin.y + spawnDelta.dyPx,
      vx: vel.dxPx,
      vy: vel.dyPx,
      dirWx,
      dirWz,
      speedPxPerSec,
      rotationRad: worldDirToLogicalAngleRad(dirWx, dirWz),
      radiusPx,
      maxRangePx,
      stopsAtObstacle,
      traveledPx: 0,
      pierceRemaining: 0,
      damageMultiplier: 1.0,
      hostileBaseDamage: Math.max(1, input.baseDamage),
      reflected: false,
      hitEnemyIds: new Set<string>(),
    }
    this.enqueueProjectile(proj)
    return proj
  }

  reflectHostileProjectiles(input: {
    readonly center: WorldPoint
    readonly radiusPx: number
    readonly newOwnerId: string
    readonly damageMultiplier: number
    readonly enemies: readonly WorldEnemyActor[]
    readonly zonePxPerMeter?: number
  }): ActiveWorldProjectile[] {
    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter)
    const reflectedList: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (proj.ownerId === input.newOwnerId) continue
      const reachM = px46ToMeters(input.radiusPx + proj.radiusPx)
      if (worldGroundDistanceMeters(input.center, proj, zonePx) > reachM) continue

      const shooter = input.enemies.find(
        (e) => e.id === proj.originOwnerId && e.actorState !== 'dead' && e.combatEntity.alive && e.combatEntity.currentHp > 0,
      )
      const toShooter = shooter
        ? worldGroundDeltaMeters(shooter.position.x - proj.x, shooter.position.y - proj.y, zonePx)
        : null
      const dirWx = toShooter && toShooter.distM > 1e-4 ? toShooter.dwx / toShooter.distM : -proj.dirWx
      const dirWz = toShooter && toShooter.distM > 1e-4 ? toShooter.dwz / toShooter.distM : -proj.dirWz
      const vel = worldDirToLogicalDeltaPx(dirWx, dirWz, px46ToMeters(proj.speedPxPerSec), zonePx)
      proj.ownerId = input.newOwnerId
      proj.dirWx = dirWx
      proj.dirWz = dirWz
      proj.rotationRad = worldDirToLogicalAngleRad(dirWx, dirWz)
      proj.vx = vel.dxPx
      proj.vy = vel.dyPx
      proj.traveledPx = 0
      proj.hitEnemyIds.clear()
      proj.damageMultiplier *= Math.max(0.5, input.damageMultiplier)
      proj.reflected = true
      reflectedList.push(proj)
    }
    return reflectedList
  }

  destroyHostileProjectilesInFrontArc(input: {
    readonly center: WorldPoint
    readonly aimAngleRad: number
    readonly radiusPx: number
    readonly arcAngleDeg: number
    readonly playerId: string
    readonly zonePxPerMeter?: number
  }): ActiveWorldProjectile[] {
    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter)
    const aimWorldAngle = logicalAngleToWorldDir(input.aimAngleRad).worldAngleRad
    const destroyed: ActiveWorldProjectile[] = []
    const halfArcRad = ((input.arcAngleDeg * Math.PI) / 180) * 0.5
    const kept: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (proj.ownerId === input.playerId) { kept.push(proj); continue }
      const delta = worldGroundDeltaMeters(proj.x - input.center.x, proj.y - input.center.y, zonePx)
      if (delta.distM > px46ToMeters(input.radiusPx + proj.radiusPx)) { kept.push(proj); continue }
      const diff = Math.abs(normalizeSignedAngleRad(Math.atan2(delta.dwz, delta.dwx) - aimWorldAngle))
      if (delta.distM <= px46ToMeters(32) || diff <= halfArcRad) destroyed.push(proj)
      else kept.push(proj)
    }
    if (destroyed.length > 0) this.projectiles = kept
    return destroyed
  }

  destroyHostileProjectilesInCircle(input: {
    readonly center: WorldPoint
    readonly radiusPx: number
    readonly playerId: string
    readonly zonePxPerMeter?: number
  }): ActiveWorldProjectile[] {
    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter)
    const destroyed: ActiveWorldProjectile[] = []
    const kept: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (proj.ownerId === input.playerId) { kept.push(proj); continue }
      const reachM = px46ToMeters(input.radiusPx + proj.radiusPx)
      if (worldGroundDistanceMeters(input.center, proj, zonePx) <= reachM) destroyed.push(proj)
      else kept.push(proj)
    }
    if (destroyed.length > 0) this.projectiles = kept
    return destroyed
  }

  tick(input: {
    readonly dtSeconds: number
    readonly collisionWorld: WorldCollisionWorld
    readonly enemies: readonly WorldEnemyActor[]
    readonly playerActor?: ProjectilePlayerTarget | null
    readonly onHitTarget: (ev: ProjectileHitEvent) => void
    readonly onHostileHitPlayer?: (proj: ActiveWorldProjectile) => 'consumed' | 'passed_through' | void
    readonly onRadialEmitterBurst?: (ev: { readonly audioId: string; readonly position: WorldPoint; readonly ringIndex: number; readonly isFinalNova: boolean }) => void
  }): void {
    const { dtSeconds, collisionWorld, enemies, playerActor, onHitTarget, onHostileHitPlayer, onRadialEmitterBurst } = input
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || this.projectiles.length === 0) return

    const survivors: ActiveWorldProjectile[] = []
    const pendingChildren: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (
        this.advanceProjectile(
          proj, dtSeconds, collisionWorld, enemies, playerActor ?? null, onHitTarget, pendingChildren, onHostileHitPlayer, onRadialEmitterBurst,
        )
      ) {
        survivors.push(proj)
      }
    }
    this.projectiles = survivors
    for (const child of pendingChildren) {
      this.enqueueProjectile(child)
    }
    this.pruneInactiveCastGroups()
  }

  getVisualStates(): WorldProjectileVisualState[] {
    return this.projectiles.map((p) => ({
      projectileId: p.projectileId,
      ownerId: p.ownerId,
      skillId: p.skill.skillId,
      x: Math.round(p.x * 100) / 100,
      y: Math.round(p.y * 100) / 100,
      vx: Math.round(p.vx * 100) / 100,
      vy: Math.round(p.vy * 100) / 100,
      rotationRad: p.rotationRad,
      radiusPx: Math.round(p.radiusPx * 100) / 100,
      element: p.skill.element,
      ...(p.stage.vfx.vfx3d ? { vfx3d: p.stage.vfx.vfx3d } : {}),
    }))
  }

  private enqueueProjectile(proj: ActiveWorldProjectile): void {
    if (this.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
      const evictIdx = selectProjectileEvictionIndex(this.projectiles)
      this.projectiles.splice(evictIdx, 1)
    }
    this.projectiles.push(proj)
  }

  private notifyRadialBurstIfEmitted(
    proj: ActiveWorldProjectile, beforeCount: number, afterCount: number, isFinalNova: boolean,
    cb?: (ev: { readonly audioId: string; readonly position: WorldPoint; readonly ringIndex: number; readonly isFinalNova: boolean }) => void,
  ): void {
    if (afterCount <= beforeCount || !cb || !proj.radialEmitter) return
    const rSpec = proj.radialEmitter.spec
    const audioId = isFinalNova ? (rSpec.finalNovaAudioId ?? rSpec.ringAudioId) : rSpec.ringAudioId
    if (audioId) cb({ audioId, position: { x: proj.x, y: proj.y }, ringIndex: Math.max(0, proj.radialEmitter.ringIndex - 1), isFinalNova })
  }

  private advanceProjectile(
    proj: ActiveWorldProjectile,
    dtSeconds: number,
    collisionWorld: WorldCollisionWorld,
    enemies: readonly WorldEnemyActor[],
    playerActor: ProjectilePlayerTarget | null,
    onHitTarget: (ev: ProjectileHitEvent) => void,
    pendingChildren: ActiveWorldProjectile[],
    onHostileHitPlayer?: (proj: ActiveWorldProjectile) => 'consumed' | 'passed_through' | void,
    onRadialEmitterBurst?: (ev: { readonly audioId: string; readonly position: WorldPoint; readonly ringIndex: number; readonly isFinalNova: boolean }) => void,
  ): boolean {
    const zonePx = collisionWorld.getZonePxPerMeter()
    const hasHoming = Boolean(proj.stage.projectileSpec?.homingSpec)
    const peakSpeedPx = Math.max(proj.speedPxPerSec, proj.currentSpeedPxPerSec ?? proj.speedPxPerSec)
    const stepDistM = px46ToMeters(peakSpeedPx) * dtSeconds
    const maxSubStepM = Math.max(px46ToMeters(8), px46ToMeters(proj.radiusPx) * 0.6)
    const baseSubSteps = Math.max(1, Math.ceil(stepDistM / maxSubStepM))
    const subSteps = hasHoming || proj.radialEmitter
      ? Math.max(baseSubSteps, Math.ceil(dtSeconds / 0.016))
      : baseSubSteps
    const subDt = dtSeconds / subSteps
    const baseObstacleRadiusPx = Math.min(18, proj.startRadiusPx ?? proj.radiusPx)
    const obstaclePadPx = Math.max(3, px46ToMeters(baseObstacleRadiusPx) * 0.4 * zonePx)
    const nextChildId = () => `proj_${++this.nextId}`
    if (!this.checkInitialSpawnCollision(proj, enemies, zonePx, onHitTarget)) return false

    for (let s = 0; s < subSteps; s += 1) {
      proj.ageSec = (proj.ageSec ?? 0) + subDt
      const curSpeedPx = hasHoming
        ? stepProjectileHomingSubstep(proj, subDt, enemies, zonePx)
        : proj.speedPxPerSec
      const vel = worldDirToLogicalDeltaPx(proj.dirWx, proj.dirWz, px46ToMeters(curSpeedPx), zonePx)
      proj.vx = vel.dxPx
      proj.vy = vel.dyPx
      const prevX = proj.x
      const prevY = proj.y
      proj.x += vel.dxPx * subDt
      proj.y += vel.dyPx * subDt
      proj.traveledPx += curSpeedPx * subDt
      if (proj.endRadiusPx !== undefined && proj.startRadiusPx !== undefined) {
        const progress = Math.max(0, Math.min(1, proj.traveledPx / Math.max(1, proj.maxRangePx)))
        proj.radiusPx = proj.startRadiusPx + (proj.endRadiusPx - proj.startRadiusPx) * progress
      }

      if (proj.stopsAtObstacle && collisionWorld.isPointBlocked(proj.x, proj.y, obstaclePadPx)) {
        proj.x = prevX; proj.y = prevY
        const b0 = pendingChildren.length
        emitRadialEmitterFinalNova({ parent: proj, zonePxPerMeter: zonePx, collisionWorld, nextProjectileId: nextChildId, outChildren: pendingChildren })
        this.notifyRadialBurstIfEmitted(proj, b0, pendingChildren.length, true, onRadialEmitterBurst)
        return false
      }
      if (proj.traveledPx >= proj.maxRangePx) {
        const b0 = pendingChildren.length
        emitRadialEmitterFinalNova({ parent: proj, zonePxPerMeter: zonePx, collisionWorld, nextProjectileId: nextChildId, outChildren: pendingChildren })
        this.notifyRadialBurstIfEmitted(proj, b0, pendingChildren.length, true, onRadialEmitterBurst)
        return false
      }
      if (proj.radialEmitter) {
        const b0 = pendingChildren.length
        stepRadialEmitterSubstep({ parent: proj, zonePxPerMeter: zonePx, collisionWorld, nextProjectileId: nextChildId, outChildren: pendingChildren })
        this.notifyRadialBurstIfEmitted(proj, b0, pendingChildren.length, false, onRadialEmitterBurst)
      }
      if (!this.resolveSubstepActorCollision(proj, enemies, playerActor, zonePx, onHitTarget, onHostileHitPlayer)) {
        return false
      }
    }
    return true
  }

  private checkInitialSpawnCollision(
    proj: ActiveWorldProjectile,
    enemies: readonly WorldEnemyActor[],
    zonePx: number,
    onHitTarget: (ev: ProjectileHitEvent) => void,
  ): boolean {
    if ((proj.ageSec ?? 0) !== 0 || proj.ownerId !== 'player' || proj.passThroughEnemies) return true
    return this.checkEnemyCollisions(proj, enemies, zonePx, onHitTarget)
  }

  private resolveSubstepActorCollision(
    proj: ActiveWorldProjectile,
    enemies: readonly WorldEnemyActor[],
    playerActor: ProjectilePlayerTarget | null,
    zonePx: number,
    onHitTarget: (ev: ProjectileHitEvent) => void,
    onHostileHitPlayer?: (proj: ActiveWorldProjectile) => 'consumed' | 'passed_through' | void,
  ): boolean {
    if (proj.ownerId !== 'player') {
      return !this.checkHostilePlayerCollision(proj, playerActor, zonePx, onHostileHitPlayer)
    }
    if (proj.passThroughEnemies) return true
    return this.checkEnemyCollisions(proj, enemies, zonePx, onHitTarget)
  }

  private checkHostilePlayerCollision(
    proj: ActiveWorldProjectile,
    playerActor: ProjectilePlayerTarget | null,
    zonePxPerMeter: number,
    onHostileHitPlayer?: (proj: ActiveWorldProjectile) => 'consumed' | 'passed_through' | void,
  ): boolean {
    if (!playerActor || !playerActor.alive || proj.dodgedByPlayer) return false
    const reachM = px46ToMeters(proj.radiusPx + playerActor.bodyRadiusPx)
    if (worldGroundDistanceMeters(playerActor.position, proj, zonePxPerMeter) > reachM) return false
    if ((playerActor.iFrameRemainingSec ?? 0) <= 0) {
      const outcome = onHostileHitPlayer?.(proj)
      if (outcome === 'passed_through') {
        proj.dodgedByPlayer = true
        return false
      }
    }
    return true
  }

  private checkEnemyCollisions(
    proj: ActiveWorldProjectile,
    enemies: readonly WorldEnemyActor[],
    zonePxPerMeter: number,
    onHitTarget: (ev: ProjectileHitEvent) => void,
  ): boolean {
    for (const enemy of enemies) {
      if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) {
        continue
      }
      if (proj.hitEnemyIds.has(enemy.id)) continue
      const reachM = px46ToMeters(proj.radiusPx + enemy.bodyRadiusPx)
      if (worldGroundDistanceMeters(enemy.position, proj, zonePxPerMeter) > reachM) continue

      proj.hitEnemyIds.add(enemy.id)
      const hitKey = `${proj.castGroupId}|${enemy.id}`
      const priorHits = this.castGroupHits.get(hitKey) ?? 0
      this.castGroupHits.set(hitKey, priorHits + 1)
      const isFirstHit = priorHits === 0

      onHitTarget({
        projectile: proj,
        target: enemy,
        shotgunDamageScale: resolveSameTargetDamageScale(proj, priorHits, SHOTGUN_SUBSEQUENT_DAMAGE_SCALE),
        allowSealApplication: isFirstHit,
      })

      if (!proj.pierceAll) {
        if (proj.pierceRemaining <= 0) return false
        proj.pierceRemaining -= 1
      }
    }
    return true
  }

  private pruneInactiveCastGroups(): void {
    if (this.castGroupHits.size === 0) return
    const activeGroups = new Set(this.projectiles.map((p) => p.castGroupId))
    for (const key of this.castGroupHits.keys()) {
      const group = key.slice(0, key.indexOf('|'))
      if (!activeGroups.has(group)) this.castGroupHits.delete(key)
    }
  }
}
