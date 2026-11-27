// Enemy AI state machine (idle, patrol, chase with separation, windup, attack, leash, dummy refill).
// Modular per-state helpers keep cognitive complexity well below 25.

import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { computeEnemyBasicAttackIntervalSec } from '../combat/CombatTiming'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import { PARRY_TUNING_CONFIG } from './ParryTuningConfig'
import { angleToWorldDirection, stepActorMoveToward, velocityToCompassDirection } from './WorldNavSteering'

const SEPARATION_RADIUS_PX = 64
const SEPARATION_WEIGHT = 1.15
const PATROL_SEPARATION_WEIGHT = 1.45
const ENEMY_PATROL_SPEED = 46
const ENEMY_LEASH_SPEED = 210
const ENEMY_CHASE_STUCK_MS = 2800

export interface WorldEnemyActor extends WorldSpatialActor {
  readonly kind: 'enemy_actor'
  readonly spawnSpec: WorldEnemySpawnSpec
  readonly weaponQualification?: WeaponQualificationKey
  readonly weaponQualificationValue?: number
  readonly homePosition: WorldPoint
  readonly patrolWaypoints: readonly WorldPoint[]
  readonly displayName: string
  patrolWaypointIndex: number
  patrolWaitUntilMs: number
  basicCooldownRemainingSec: number
  windupElapsedSec: number
  windupDurationSec: number
  attackRecoverySec: number
  lastPathProgressAtMs: number
  lastProgressDistPx: number
  lastCombatTimestampMs: number
  dummyOutOfCombatSec?: number
  hitFlashRemainingMs: number
  activeHurtClip?: string | null
  hurtAnimSeq?: number
  hurtAnimRemainingSec?: number
  postureBreakStacks?: number
  breakGauge?: number
  maxBreakGauge?: number
  breakRegenDelayRemainingSec?: number
  brokenRemainingSec?: number
  isMoving?: boolean
}

export interface EnemyAiStepContext {
  readonly dtSeconds: number
  readonly nowMs: number
  readonly playerActor: WorldSpatialActor
  readonly enemies: readonly WorldEnemyActor[]
  readonly collisionWorld: WorldCollisionWorld
  readonly getSlowFraction?: (actorId: string) => number
  readonly getAttackSlowFraction?: (actorId: string) => number
  readonly isStaggered?: (actorId: string) => boolean
  onEnemyStrikePlayer(enemy: WorldEnemyActor, aimAngleRad: number): void
  onRefillDummy(enemy: WorldEnemyActor): void
  onEnemyLeaveCombat?(enemy: WorldEnemyActor): void
  onEmitWindupTelegraph(enemy: WorldEnemyActor, aimAngleRad: number, progress: number): void
}

function computeEnemySeparation(
  actor: WorldEnemyActor,
  allAlive: readonly WorldEnemyActor[],
): { readonly sepX: number; readonly sepY: number } {
  let sepX = 0
  let sepY = 0
  for (let i = 0; i < allAlive.length; i += 1) {
    const other = allAlive[i]!
    if (other.id === actor.id) continue
    const odx = actor.position.x - other.position.x
    const ody = actor.position.y - other.position.y
    const odist = Math.hypot(odx, ody)
    if (odist < SEPARATION_RADIUS_PX && odist > 0.01) {
      const strength = (SEPARATION_RADIUS_PX - odist) / SEPARATION_RADIUS_PX
      sepX += (odx / odist) * strength
      sepY += (ody / odist) * strength
    } else if (odist <= 0.01) {
      const fallbackAngle = (actor.id.length % 8) * (Math.PI / 4)
      sepX += Math.cos(fallbackAngle)
      sepY += Math.sin(fallbackAngle)
    }
  }
  return { sepX, sepY }
}

function stepChaseSeparation(
  actor: WorldEnemyActor,
  targetPos: WorldPoint,
  allAlive: readonly WorldEnemyActor[],
  collisionWorld: WorldCollisionWorld,
  dtSeconds: number,
  slowFraction = 0,
): boolean {
  const dx = targetPos.x - actor.position.x
  const dy = targetPos.y - actor.position.y
  const dist = Math.hypot(dx, dy)
  let dirX = dist > 0.001 ? dx / dist : 0
  let dirY = dist > 0.001 ? dy / dist : 0

  const { sepX, sepY } = computeEnemySeparation(actor, allAlive)
  const combX = dirX + sepX * SEPARATION_WEIGHT
  const combY = dirY + sepY * SEPARATION_WEIGHT
  const combLen = Math.hypot(combX, combY)
  if (combLen > 0.001) {
    dirX = combX / combLen
    dirY = combY / combLen
  }

  const slowScale = Math.max(0.55, 1 - Math.max(0, slowFraction))
  const chaseSpeed = Math.round(110 * Math.sqrt(Math.max(10, actor.combatEntity.stats.speed) / 100) * slowScale)
  const stepTarget = {
    x: actor.position.x + dirX * chaseSpeed * dtSeconds,
    y: actor.position.y + dirY * chaseSpeed * dtSeconds,
  }
  const res = stepActorMoveToward(actor.position, stepTarget, chaseSpeed, dtSeconds, 0.1, collisionWorld, 12)
  const aim = Math.atan2(dy, dx)
  actor.aimAngleRad = aim
  actor.facing = velocityToCompassDirection(dx, dy, actor.facing)
  return res.moved
}

function stepIdleOrPatrol(
  actor: WorldEnemyActor,
  ctx: EnemyAiStepContext,
  aliveEnemies: readonly WorldEnemyActor[],
  distToPlayer: number,
): void {
  const canDetect =
    actor.spawnSpec.behaviorType !== 'passive' &&
    actor.spawnSpec.aggroRadiusPx > 0 &&
    distToPlayer <= actor.spawnSpec.aggroRadiusPx

  if (canDetect) {
    const aim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
    actor.aimAngleRad = aim
    actor.facing = angleToWorldDirection(aim)
    actor.actorState = 'chase'
    actor.lastPathProgressAtMs = ctx.nowMs
    actor.lastProgressDistPx = distToPlayer
    actor.lastCombatTimestampMs = ctx.nowMs
    return
  }

  const { sepX, sepY } = computeEnemySeparation(actor, aliveEnemies)
  const hasSep = Math.hypot(sepX, sepY) > 0.05

  if (actor.patrolWaypoints.length === 0 || ctx.nowMs < actor.patrolWaitUntilMs) {
    actor.actorState = 'idle'
    if (hasSep) {
      const nudgeTarget = {
        x: actor.position.x + sepX * ENEMY_PATROL_SPEED * ctx.dtSeconds,
        y: actor.position.y + sepY * ENEMY_PATROL_SPEED * ctx.dtSeconds,
      }
      const sepStep = stepActorMoveToward(actor.position, nudgeTarget, ENEMY_PATROL_SPEED, ctx.dtSeconds, 0.1, ctx.collisionWorld, 12, actor.id)
      actor.isMoving = sepStep.moved
    }
    return
  }

  actor.actorState = 'patrol'
  const wpIdx = actor.patrolWaypointIndex % actor.patrolWaypoints.length
  const wp = actor.patrolWaypoints[wpIdx]!
  const wpDx = wp.x - actor.position.x
  const wpDy = wp.y - actor.position.y
  const wpDist = Math.hypot(wpDx, wpDy)
  let patrolTarget = wp
  if (hasSep && wpDist > 4) {
    const dirX = wpDx / wpDist + sepX * PATROL_SEPARATION_WEIGHT
    const dirY = wpDy / wpDist + sepY * PATROL_SEPARATION_WEIGHT
    const dirLen = Math.hypot(dirX, dirY)
    if (dirLen > 0.001) {
      const stepDist = Math.min(wpDist, ENEMY_PATROL_SPEED * ctx.dtSeconds + 8)
      patrolTarget = {
        x: actor.position.x + (dirX / dirLen) * stepDist,
        y: actor.position.y + (dirY / dirLen) * stepDist,
      }
    }
  }
  const step = stepActorMoveToward(actor.position, patrolTarget, ENEMY_PATROL_SPEED, ctx.dtSeconds, 6, ctx.collisionWorld, 12, actor.id)
  actor.facing = step.facing
  actor.isMoving = step.moved && wpDist > 8
  if (wpDist <= 8 || !step.moved) {
    actor.patrolWaypointIndex = (wpIdx + 1) % actor.patrolWaypoints.length
    actor.patrolWaitUntilMs = ctx.nowMs + 1800
    actor.actorState = 'idle'
  }
}

function stepChase(
  actor: WorldEnemyActor,
  ctx: EnemyAiStepContext,
  aliveEnemies: readonly WorldEnemyActor[],
  distToPlayer: number,
): void {
  const distFromHome = Math.hypot(actor.position.x - actor.homePosition.x, actor.position.y - actor.homePosition.y)
  const playerFromHome = Math.hypot(
    ctx.playerActor.position.x - actor.homePosition.x,
    ctx.playerActor.position.y - actor.homePosition.y,
  )
  if (distFromHome > actor.spawnSpec.leashRadiusPx || playerFromHome > actor.spawnSpec.leashRadiusPx * 1.4) {
    actor.actorState = 'leash'
    return
  }

  const aim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
  actor.aimAngleRad = aim
  actor.facing = angleToWorldDirection(aim)

  if (distToPlayer <= actor.spawnSpec.attackRangePx) {
    actor.lastPathProgressAtMs = ctx.nowMs
    actor.lastProgressDistPx = distToPlayer
    if (actor.basicCooldownRemainingSec <= 0.001) {
      const attackSlow = Math.min(0.4, Math.max(0, ctx.getAttackSlowFraction?.(actor.id) ?? 0))
      const baseCd = computeEnemyBasicAttackIntervalSec(actor.combatEntity.stats.speed)
      actor.basicCooldownRemainingSec = Number((baseCd / Math.max(0.5, 1 - attackSlow)).toFixed(4))
      actor.windupElapsedSec = 0
      actor.windupDurationSec = actor.spawnSpec.tier === 'boss' ? 0.55 : 0.35
      actor.actorState = 'windup'
    }
    return
  }

  const slowFrac = ctx.getSlowFraction?.(actor.id) ?? 0
  const moved = stepChaseSeparation(
    actor,
    ctx.playerActor.position,
    aliveEnemies,
    ctx.collisionWorld,
    ctx.dtSeconds,
    slowFrac,
  )
  actor.isMoving = moved
  const nextDist = Math.hypot(ctx.playerActor.position.x - actor.position.x, ctx.playerActor.position.y - actor.position.y)
  if (moved && nextDist < actor.lastProgressDistPx - 2) {
    actor.lastProgressDistPx = nextDist
    actor.lastPathProgressAtMs = ctx.nowMs
  } else if (ctx.nowMs - actor.lastPathProgressAtMs >= ENEMY_CHASE_STUCK_MS) {
    actor.actorState = 'leash'
  }
}

function stepWindup(actor: WorldEnemyActor, ctx: EnemyAiStepContext, distToPlayer: number): void {
  const aim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
  actor.aimAngleRad = aim
  actor.facing = angleToWorldDirection(aim)
  actor.windupElapsedSec += ctx.dtSeconds

  const progress = actor.windupDurationSec > 0 ? Math.min(1, actor.windupElapsedSec / actor.windupDurationSec) : 1
  ctx.onEmitWindupTelegraph(actor, aim, progress)

  if (actor.windupElapsedSec >= actor.windupDurationSec) {
    actor.actorState = 'attack'
    actor.attackRecoverySec = 0.25
    if (distToPlayer <= actor.spawnSpec.attackRangePx + ctx.playerActor.bodyRadiusPx + 14) {
      ctx.onEnemyStrikePlayer(actor, aim)
    }
  }
}

function stepLeash(actor: WorldEnemyActor, ctx: EnemyAiStepContext): void {
  const step = stepActorMoveToward(
    actor.position,
    actor.homePosition,
    ENEMY_LEASH_SPEED,
    ctx.dtSeconds,
    8,
    ctx.collisionWorld,
    12,
    actor.id,
  )
  actor.facing = step.facing
  actor.isMoving = step.moved && !step.arrived
  if (step.arrived || !step.moved) {
    actor.position.x = actor.homePosition.x
    actor.position.y = actor.homePosition.y
    actor.actorState = 'idle'
    actor.postureBreakStacks = 0
    if ((actor.maxBreakGauge ?? 0) > 0) actor.breakGauge = actor.maxBreakGauge
    actor.brokenRemainingSec = 0
    actor.breakRegenDelayRemainingSec = 0
    actor.patrolWaitUntilMs = ctx.nowMs + 1200
    ctx.onEnemyLeaveCombat?.(actor)
  }
}

function stepEnemyBreakGauge(actor: WorldEnemyActor, dtSeconds: number): void {
  const maxBreak = actor.maxBreakGauge ?? 0
  if (maxBreak <= 0 || actor.spawnSpec.isImmortalDummy) return
  if ((actor.brokenRemainingSec ?? 0) > 0) {
    actor.brokenRemainingSec = Math.max(0, actor.brokenRemainingSec! - dtSeconds)
    if (actor.brokenRemainingSec <= 0) {
      actor.breakGauge = maxBreak
      actor.breakRegenDelayRemainingSec = 0
      actor.postureBreakStacks = 0
    }
    return
  }
  const current = actor.breakGauge ?? maxBreak
  if (current >= maxBreak) return
  if ((actor.breakRegenDelayRemainingSec ?? 0) > 0) {
    actor.breakRegenDelayRemainingSec = Math.max(0, actor.breakRegenDelayRemainingSec! - dtSeconds)
    return
  }
  actor.breakGauge = Math.min(maxBreak, current + PARRY_TUNING_CONFIG.breakRegenPerSec * dtSeconds)
  actor.postureBreakStacks = Math.min(3, Math.floor(((maxBreak - actor.breakGauge) / maxBreak) * 3))
}

export function aggroEnemyActor(actor: WorldEnemyActor, nowMs: number, distToPlayer: number): void {
  if (actor.spawnSpec.isImmortalDummy || actor.actorState === 'dead' || actor.actorState === 'leash') return
  if (actor.actorState === 'idle' || actor.actorState === 'patrol' || actor.actorState === 'alert') {
    actor.actorState = 'chase'
    actor.lastPathProgressAtMs = nowMs
    actor.lastProgressDistPx = distToPlayer
    actor.lastCombatTimestampMs = nowMs
  }
}

function stepImmortalDummyOutOfCombat(actor: WorldEnemyActor, ctx: EnemyAiStepContext): void {
  actor.actorState = 'idle'
  const prevOoc = actor.dummyOutOfCombatSec ?? 0
  actor.dummyOutOfCombatSec = prevOoc + ctx.dtSeconds
  if (actor.dummyOutOfCombatSec < 3.5) return
  if (prevOoc < 3.5 || (actor.combatEntity.effectiveMaxHpReductionFraction ?? 0) > 0) ctx.onEnemyLeaveCombat?.(actor)
  if (actor.combatEntity.currentHp < actor.combatEntity.maxHp) ctx.onRefillDummy(actor)
}

export function tickEnemyActorsAi(ctx: EnemyAiStepContext): void {
  if (!ctx.playerActor.combatEntity.alive || ctx.playerActor.combatEntity.currentHp <= 0) return

  const aliveEnemies = ctx.enemies.filter(
    (e) => e.actorState !== 'dead' && e.combatEntity.alive && e.combatEntity.currentHp > 0,
  )

  for (const actor of aliveEnemies) {
    actor.isMoving = false
    actor.hitFlashRemainingMs = Math.max(0, actor.hitFlashRemainingMs - ctx.dtSeconds * 1000)
    actor.hurtAnimRemainingSec = Math.max(0, (actor.hurtAnimRemainingSec ?? 0) - ctx.dtSeconds)
    if (actor.hurtAnimRemainingSec <= 0) actor.activeHurtClip = null
    actor.basicCooldownRemainingSec = Math.max(0, actor.basicCooldownRemainingSec - ctx.dtSeconds)
    stepEnemyBreakGauge(actor, ctx.dtSeconds)

    if (actor.spawnSpec.isImmortalDummy) {
      stepImmortalDummyOutOfCombat(actor, ctx)
      continue
    }
    if (ctx.isStaggered?.(actor.id)) {
      continue
    }

    const distToPlayer = Math.hypot(
      ctx.playerActor.position.x - actor.position.x,
      ctx.playerActor.position.y - actor.position.y,
    )

    if (actor.actorState === 'idle' || actor.actorState === 'patrol' || actor.actorState === 'alert') {
      stepIdleOrPatrol(actor, ctx, aliveEnemies, distToPlayer)
    } else if (actor.actorState === 'chase') {
      stepChase(actor, ctx, aliveEnemies, distToPlayer)
    } else if (actor.actorState === 'windup') {
      stepWindup(actor, ctx, distToPlayer)
    } else if (actor.actorState === 'attack') {
      actor.attackRecoverySec -= ctx.dtSeconds
      if (actor.attackRecoverySec <= 0) actor.actorState = 'chase'
    } else if (actor.actorState === 'leash') {
      stepLeash(actor, ctx)
    }
  }
}
