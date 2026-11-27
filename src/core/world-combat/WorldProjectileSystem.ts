// Real-time 3D projectile flight physics: bounded pool (cap 32), obstacle collision via
// WorldCollisionWorld, target pierce tracking, shotgun falloff (100% / 35%), hostile enemy
// projectiles, and full projectile reflection back toward original shooters.

import type { CombatSkillDef, ElementOrPhysical, SkillStageDeliverySpec } from '../contracts/combat'
import type { WorldProjectileVisualState } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

export const MAX_ACTIVE_PROJECTILES = 32
export const SHOTGUN_SUBSEQUENT_DAMAGE_SCALE = 0.35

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
  readonly speedPxPerSec: number
  rotationRad: number
  readonly radiusPx: number
  readonly maxRangePx: number
  readonly stopsAtObstacle: boolean
  traveledPx: number
  pierceRemaining: number
  damageMultiplier: number
  readonly hostileBaseDamage?: number
  reflected: boolean
  readonly hitEnemyIds: Set<string>
}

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
    ...(element === 'physical' ? {} : { sealElement: element, sealStacksToAdd: 1 }),
    canTriggerReactions: element !== 'physical',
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
  }): readonly ActiveWorldProjectile[] {
    const spec = input.stage.projectileSpec
    if (!spec) return []
    const count = Math.max(1, spec.spreadCount)
    const totalSpreadRad = (spec.spreadAngleDeg * Math.PI) / 180
    const spawned: ActiveWorldProjectile[] = []

    for (let i = 0; i < count; i += 1) {
      const offsetRad = count === 1 ? 0 : -totalSpreadRad * 0.5 + (totalSpreadRad * i) / (count - 1)
      const angle = input.aimAngleRad + offsetRad
      const proj: ActiveWorldProjectile = {
        projectileId: `proj_${++this.nextId}`, castGroupId: input.castGroupId,
        ownerId: input.ownerId, originOwnerId: input.ownerId, skill: input.skill, stage: input.stage,
        x: input.origin.x + Math.cos(angle) * Math.min(20, input.stage.forwardGroundOffsetPx),
        y: input.origin.y + Math.sin(angle) * Math.min(20, input.stage.forwardGroundOffsetPx),
        vx: Math.cos(angle) * spec.speedPxPerSec, vy: Math.sin(angle) * spec.speedPxPerSec,
        speedPxPerSec: spec.speedPxPerSec, rotationRad: angle, radiusPx: spec.radiusPx,
        maxRangePx: spec.maxRangePx, stopsAtObstacle: spec.stopsAtObstacle,
        traveledPx: 0, pierceRemaining: spec.pierceCount, damageMultiplier: 1.0,
        reflected: false, hitEnemyIds: new Set<string>(),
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
    const built = buildHostileProjectileSkill(skillId, element, radiusPx, speedPxPerSec, maxRangePx, stopsAtObstacle)
    const proj: ActiveWorldProjectile = {
      projectileId: `proj_${++this.nextId}`,
      castGroupId: `cg_hostile_${this.nextId}`,
      ownerId: input.ownerId,
      originOwnerId: input.ownerId,
      skill: built.skill,
      stage: built.stage,
      x: input.origin.x + Math.cos(input.aimAngleRad) * 14,
      y: input.origin.y + Math.sin(input.aimAngleRad) * 14,
      vx: Math.cos(input.aimAngleRad) * speedPxPerSec,
      vy: Math.sin(input.aimAngleRad) * speedPxPerSec,
      speedPxPerSec,
      rotationRad: input.aimAngleRad,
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
  }): ActiveWorldProjectile[] {
    const reflectedList: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (proj.ownerId === input.newOwnerId) continue
      const reach = input.radiusPx + proj.radiusPx
      const dx = proj.x - input.center.x
      const dy = proj.y - input.center.y
      if (dx * dx + dy * dy > reach * reach) continue

      const shooter = input.enemies.find(
        (e) => e.id === proj.originOwnerId && e.actorState !== 'dead' && e.combatEntity.alive && e.combatEntity.currentHp > 0,
      )
      const reflectAngle = shooter
        ? Math.atan2(shooter.position.y - proj.y, shooter.position.x - proj.x)
        : proj.rotationRad + Math.PI
      proj.ownerId = input.newOwnerId
      proj.rotationRad = reflectAngle
      proj.vx = Math.cos(reflectAngle) * proj.speedPxPerSec
      proj.vy = Math.sin(reflectAngle) * proj.speedPxPerSec
      proj.traveledPx = 0
      proj.hitEnemyIds.clear()
      proj.damageMultiplier *= Math.max(0.5, input.damageMultiplier)
      proj.reflected = true
      reflectedList.push(proj)
    }
    return reflectedList
  }

  tick(input: {
    readonly dtSeconds: number
    readonly collisionWorld: WorldCollisionWorld
    readonly enemies: readonly WorldEnemyActor[]
    readonly playerActor?: ProjectilePlayerTarget | null
    readonly onHitTarget: (ev: ProjectileHitEvent) => void
    readonly onHostileHitPlayer?: (proj: ActiveWorldProjectile) => void
  }): void {
    const { dtSeconds, collisionWorld, enemies, playerActor, onHitTarget, onHostileHitPlayer } = input
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0 || this.projectiles.length === 0) return

    const survivors: ActiveWorldProjectile[] = []
    for (const proj of this.projectiles) {
      if (this.advanceProjectile(proj, dtSeconds, collisionWorld, enemies, playerActor ?? null, onHitTarget, onHostileHitPlayer)) {
        survivors.push(proj)
      }
    }
    this.projectiles = survivors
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
      radiusPx: p.radiusPx,
      element: p.skill.element,
      ...(p.stage.vfx.vfx3d ? { vfx3d: p.stage.vfx.vfx3d } : {}),
    }))
  }

  private enqueueProjectile(proj: ActiveWorldProjectile): void {
    if (this.projectiles.length >= MAX_ACTIVE_PROJECTILES) {
      this.projectiles.shift()
    }
    this.projectiles.push(proj)
  }

  private advanceProjectile(
    proj: ActiveWorldProjectile,
    dtSeconds: number,
    collisionWorld: WorldCollisionWorld,
    enemies: readonly WorldEnemyActor[],
    playerActor: ProjectilePlayerTarget | null,
    onHitTarget: (ev: ProjectileHitEvent) => void,
    onHostileHitPlayer?: (proj: ActiveWorldProjectile) => void,
  ): boolean {
    const stepDist = proj.speedPxPerSec * dtSeconds
    const maxSubStep = Math.max(8, proj.radiusPx * 0.6)
    const subSteps = Math.max(1, Math.ceil(stepDist / maxSubStep))
    const subDt = dtSeconds / subSteps

    for (let s = 0; s < subSteps; s += 1) {
      proj.x += proj.vx * subDt
      proj.y += proj.vy * subDt
      proj.traveledPx += stepDist / subSteps

      if (proj.traveledPx >= proj.maxRangePx) return false
      if (proj.stopsAtObstacle && collisionWorld.isPointBlocked(proj.x, proj.y, Math.max(4, proj.radiusPx * 0.4))) {
        return false
      }

      if (proj.ownerId !== 'player') {
        if (this.checkHostilePlayerCollision(proj, playerActor, onHostileHitPlayer)) return false
      } else if (!this.checkEnemyCollisions(proj, enemies, onHitTarget)) {
        return false
      }
    }
    return true
  }

  private checkHostilePlayerCollision(
    proj: ActiveWorldProjectile,
    playerActor: ProjectilePlayerTarget | null,
    onHostileHitPlayer?: (proj: ActiveWorldProjectile) => void,
  ): boolean {
    if (!playerActor || !playerActor.alive) return false
    const reach = proj.radiusPx + playerActor.bodyRadiusPx
    const dx = playerActor.position.x - proj.x
    const dy = playerActor.position.y - proj.y
    if (dx * dx + dy * dy > reach * reach) return false
    if ((playerActor.iFrameRemainingSec ?? 0) <= 0) {
      onHostileHitPlayer?.(proj)
    }
    return true
  }

  private checkEnemyCollisions(
    proj: ActiveWorldProjectile,
    enemies: readonly WorldEnemyActor[],
    onHitTarget: (ev: ProjectileHitEvent) => void,
  ): boolean {
    for (const enemy of enemies) {
      if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) {
        continue
      }
      if (proj.hitEnemyIds.has(enemy.id)) continue
      const reach = proj.radiusPx + enemy.bodyRadiusPx
      const dx = enemy.position.x - proj.x
      const dy = enemy.position.y - proj.y
      if (dx * dx + dy * dy > reach * reach) continue

      proj.hitEnemyIds.add(enemy.id)
      const hitKey = `${proj.castGroupId}|${enemy.id}`
      const priorHits = this.castGroupHits.get(hitKey) ?? 0
      this.castGroupHits.set(hitKey, priorHits + 1)
      const isFirstHit = priorHits === 0

      onHitTarget({
        projectile: proj,
        target: enemy,
        shotgunDamageScale: (isFirstHit ? 1.0 : SHOTGUN_SUBSEQUENT_DAMAGE_SCALE) * proj.damageMultiplier,
        allowSealApplication: isFirstHit,
      })

      if (proj.pierceRemaining <= 0) return false
      proj.pierceRemaining -= 1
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
