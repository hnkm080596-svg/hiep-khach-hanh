// Enemy AI state machine (idle, patrol, chase with separation, skill/basic windup, attack, leash, dummy refill).
// Integrates Normal melee/ranged attacks, Elite JX1 Auras + Gold/Red telegraphs, and 2-Phase Boss AI.

import type { Jx1AuraAffixId } from '../contracts/dungeonReward'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import type { WorldEnemySpawnSpec } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { computeEnemyBasicAttackIntervalSec } from '../combat/CombatTiming'
import type { EnemyRawDropEntry } from '../combat/EnemyStatsV3'
import type { WorldCollisionWorld, WorldSpatialActor } from './spatial/WorldCollisionWorld'
import { worldGroundDistancePx46 } from './spatial/worldCombatMeters'
import {
  buildEnemyBasicRangedProjectile, buildEnemySkillHitEvent, buildEnemyTelegraphEmitEvent, buildHostileVolleyProjectiles,
  createEnemyCombatAiState, evaluateLiveEnemyAuraModifiers, resetEnemyCombatAiState,
  selectReadyEnemySkill, tickEnemyPoisonAuraPulse, tickEnemySkillCooldownsAndPhase,
  type BossPhase2ShockwaveEvent, type BossPhaseTransitionEvent, type EnemyAttackStyle, type EnemyAuraPulseEvent,
  type EnemyCombatAiState, type EnemyFireProjectileEvent, type EnemySkillHitEvent,
  type EnemyTelegraphEmitEvent, type EnemyTelegraphKind,
} from './EnemySkillAndPhaseAi'
import { COMBAT_BREAK_TUNING_CONFIG } from './CombatBreakTuningConfig'
import { resolveEnemyAnimSyncPlan } from './WorldBossAnimSync'
import { isActorProtectedByButterflyOrGrace } from './WorldTravelProtection'
import { angleToWorldDirection, stepActorMoveToward, velocityToCompassDirection } from './WorldNavSteering'

const SEPARATION_RADIUS_PX = 64; const SEPARATION_WEIGHT = 1.15; const PATROL_SEPARATION_WEIGHT = 1.45
const ENEMY_PATROL_SPEED = 46; const ENEMY_LEASH_SPEED = 210; const ENEMY_CHASE_STUCK_MS = 2800
const FORMATION_SYNC_COOLDOWN_MS = 7_000
const COMBAT_BREAK_REGEN_MULTIPLIER = 0.25

export interface WorldEnemyActor extends WorldSpatialActor {
  readonly kind: 'enemy_actor'; readonly spawnSpec: WorldEnemySpawnSpec
  readonly weaponQualification?: WeaponQualificationKey; readonly weaponQualificationValue?: number
  readonly attackStyle?: EnemyAttackStyle; readonly jx1Auras?: readonly Jx1AuraAffixId[]
  readonly projectileSpeedPxPerSec?: number; readonly dropTable?: readonly EnemyRawDropEntry[]
  readonly combatExpReward?: number; readonly silverReward?: number; readonly homePosition: WorldPoint
  readonly patrolWaypoints: readonly WorldPoint[]; readonly displayName: string
  patrolWaypointIndex: number; patrolWaitUntilMs: number; basicCooldownRemainingSec: number
  windupElapsedSec: number; windupDurationSec: number; telegraphEmitted?: boolean
  attackRecoverySec: number; lastPathProgressAtMs: number; lastProgressDistPx: number
  lastCombatTimestampMs: number; dummyOutOfCombatSec?: number; hitFlashRemainingMs: number
  activeHurtClip?: string | null; hurtAnimSeq?: number; hurtAnimRemainingSec?: number
  postureBreakStacks?: number; breakGauge?: number; maxBreakGauge?: number
  breakRegenDelayRemainingSec?: number; brokenRemainingSec?: number
  isMoving?: boolean; currentMoveSpeedPxPerSec?: number
  aiState?: EnemyCombatAiState; activeTelegraphKind?: EnemyTelegraphKind | null; activeSkillId?: string | null
  activeAnimClip?: string | null; activeAnimSeq?: number; activeAnimTimeScale?: number; plannedRecoverySec?: number
  readonly skillKitId?: string; readonly phase2TelegraphKey?: string; readonly phase2DamageMultiplier?: number; readonly formationSyncGroupId?: string
  readonly dynamicTag?: string; readonly nonLethalMinHp?: number
  readonly sharedGroupTag?: string; readonly delegateDamageToActivityBridge?: boolean
}

export interface EnemyAiStepContext {
  readonly dtSeconds: number; readonly nowMs: number; readonly playerActor: WorldSpatialActor
  readonly enemies: readonly WorldEnemyActor[]; readonly collisionWorld: WorldCollisionWorld
  readonly getSlowFraction?: (actorId: string) => number; readonly getAttackSlowFraction?: (actorId: string) => number
  readonly isStaggered?: (actorId: string) => boolean; readonly isPlayerInSafeRegion?: (actor?: WorldEnemyActor) => boolean
  onEnemyStrikePlayer(enemy: WorldEnemyActor, aimAngleRad: number): void
  onRefillDummy(enemy: WorldEnemyActor): void
  onEnemyLeaveCombat?(enemy: WorldEnemyActor): void
  onEmitWindupTelegraph(enemy: WorldEnemyActor, aimAngleRad: number, progress: number): void
  onEmitSkillTelegraph?(ev: EnemyTelegraphEmitEvent): void
  onEnemyFireProjectile?(ev: EnemyFireProjectileEvent): void
  onEnemySkillHit?(ev: EnemySkillHitEvent): void
  onBossPhaseTransition?(ev: BossPhaseTransitionEvent): void
  onBossPhase2ShockwaveDetonate?(ev: BossPhase2ShockwaveEvent): void
  onEnemyAuraPulse?(ev: EnemyAuraPulseEvent): void
}

function ensureAiState(actor: WorldEnemyActor): EnemyCombatAiState {
  if (!actor.aiState) {
    actor.aiState = createEnemyCombatAiState({
      tier: actor.spawnSpec.tier, templateId: actor.spawnSpec.templateId,
      attackStyle: actor.attackStyle ?? (actor.spawnSpec.attackRangePx >= 150 ? 'ranged' : 'melee'),
      jx1Auras: actor.jx1Auras, skillKitId: actor.skillKitId, element: actor.spawnSpec.element,
      ...(actor.phase2DamageMultiplier !== undefined ? { phase2DamageMultiplier: actor.phase2DamageMultiplier } : {}),
    })
  }
  return actor.aiState
}

function computeEnemySeparation(
  actor: WorldEnemyActor, allAlive: readonly WorldEnemyActor[],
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
  actor: WorldEnemyActor, targetPos: WorldPoint, allAlive: readonly WorldEnemyActor[],
  collisionWorld: WorldCollisionWorld, dtSeconds: number, slowFraction: number, auraMoveMult: number,
): boolean {
  const dx = targetPos.x - actor.position.x
  const dy = targetPos.y - actor.position.y
  const dist = Math.hypot(dx, dy)
  const { sepX, sepY } = computeEnemySeparation(actor, allAlive)
  const slowScale = Math.max(0.55, 1 - Math.max(0, slowFraction))
  const chaseSpeed = Math.round(110 * Math.sqrt(Math.max(10, actor.combatEntity.stats.speed) / 100) * slowScale * auraMoveMult)
  const actorPad = Math.max(12, Math.min(28, (actor.bodyRadiusPx ?? 14) - 2))
  const sepMag = Math.hypot(sepX, sepY)
  const sepOffset = sepMag > 0.05 ? Math.min(28, Math.max(6, dist * 0.35)) : 0
  const rawGoal = sepOffset > 0
    ? { x: targetPos.x + (sepX / sepMag) * sepOffset * SEPARATION_WEIGHT, y: targetPos.y + (sepY / sepMag) * sepOffset * SEPARATION_WEIGHT }
    : targetPos
  const chaseTarget = sepOffset > 0 && collisionWorld.isPointBlocked(rawGoal.x, rawGoal.y, actorPad) ? targetPos : rawGoal
  const res = stepActorMoveToward(actor.position, chaseTarget, chaseSpeed, dtSeconds, 0.1, collisionWorld, actorPad, actor.id)
  actor.aimAngleRad = Math.atan2(dy, dx)
  actor.facing = velocityToCompassDirection(dx, dy, actor.facing)
  actor.currentMoveSpeedPxPerSec = res.moved ? chaseSpeed : 0
  return res.moved
}

function stepIdleOrPatrol(
  actor: WorldEnemyActor, ctx: EnemyAiStepContext, aliveEnemies: readonly WorldEnemyActor[], distToPlayer: number,
): void {
  const travelProtected = isActorProtectedByButterflyOrGrace(ctx.playerActor as { readonly spiritButterflyActive?: boolean; readonly postReformGraceSec?: number; readonly travelDepartureImmunitySec?: number })
  const actorPad = Math.max(12, Math.min(28, (actor.bodyRadiusPx ?? 14) - 2))
  const canDetect = !travelProtected && !(ctx.isPlayerInSafeRegion?.(actor) ?? false) && actor.spawnSpec.behaviorType !== 'passive' && actor.spawnSpec.aggroRadiusPx > 0 && distToPlayer <= actor.spawnSpec.aggroRadiusPx
  if (canDetect) {
    const aim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
    actor.aimAngleRad = aim; actor.facing = angleToWorldDirection(aim); actor.actorState = 'chase'
    actor.lastPathProgressAtMs = ctx.nowMs; actor.lastProgressDistPx = distToPlayer; actor.lastCombatTimestampMs = ctx.nowMs
    return
  }
  const { sepX, sepY } = computeEnemySeparation(actor, aliveEnemies)
  const hasSep = Math.hypot(sepX, sepY) > 0.05
  if (actor.patrolWaypoints.length === 0 || ctx.nowMs < actor.patrolWaitUntilMs) {
    actor.actorState = 'idle'
    if (hasSep) {
      const nudge = { x: actor.position.x + sepX * ENEMY_PATROL_SPEED * ctx.dtSeconds, y: actor.position.y + sepY * ENEMY_PATROL_SPEED * ctx.dtSeconds }
      const sepStep = stepActorMoveToward(actor.position, nudge, ENEMY_PATROL_SPEED, ctx.dtSeconds, 0.1, ctx.collisionWorld, actorPad, actor.id)
      actor.isMoving = sepStep.moved; actor.currentMoveSpeedPxPerSec = sepStep.moved ? ENEMY_PATROL_SPEED : 0
    }
    return
  }
  actor.actorState = 'patrol'
  const wpIdx = actor.patrolWaypointIndex % actor.patrolWaypoints.length
  const wp = actor.patrolWaypoints[wpIdx]!
  const wpDx = wp.x - actor.position.x; const wpDy = wp.y - actor.position.y; const wpDist = Math.hypot(wpDx, wpDy)
  let patrolTarget = wp
  if (hasSep && wpDist > 4) {
    const dirX = wpDx / wpDist + sepX * PATROL_SEPARATION_WEIGHT; const dirY = wpDy / wpDist + sepY * PATROL_SEPARATION_WEIGHT
    const dirLen = Math.hypot(dirX, dirY)
    if (dirLen > 0.001) {
      const stepDist = Math.min(wpDist, ENEMY_PATROL_SPEED * ctx.dtSeconds + 8)
      patrolTarget = { x: actor.position.x + (dirX / dirLen) * stepDist, y: actor.position.y + (dirY / dirLen) * stepDist }
    }
  }
  const step = stepActorMoveToward(actor.position, patrolTarget, ENEMY_PATROL_SPEED, ctx.dtSeconds, 6, ctx.collisionWorld, actorPad, actor.id)
  actor.facing = step.facing; actor.isMoving = step.moved && wpDist > 8; actor.currentMoveSpeedPxPerSec = actor.isMoving ? ENEMY_PATROL_SPEED : 0
  if (wpDist <= 8 || !step.moved) {
    actor.patrolWaypointIndex = (wpIdx + 1) % actor.patrolWaypoints.length; actor.patrolWaitUntilMs = ctx.nowMs + 1800; actor.actorState = 'idle'
  }
}

function isFormationSyncSkillBlocked(actor: WorldEnemyActor, aliveEnemies: readonly WorldEnemyActor[], nowMs: number): boolean {
  const groupId = actor.formationSyncGroupId
  if (!groupId) return false
  for (const ally of aliveEnemies) {
    if (ally.formationSyncGroupId !== groupId) continue
    const allyState = ally.aiState
    if (!allyState) continue
    if (allyState.activeSkill !== null) return true
    if (allyState.formationNextSkillAtMs > nowMs) return true
  }
  return false
}

function markFormationSyncSkillUsed(groupId: string, aliveEnemies: readonly WorldEnemyActor[], nowMs: number): void {
  const nextReadyAt = nowMs + FORMATION_SYNC_COOLDOWN_MS
  for (const ally of aliveEnemies) {
    if (ally.formationSyncGroupId !== groupId) continue
    const allyState = ensureAiState(ally)
    allyState.formationNextSkillAtMs = nextReadyAt
  }
}

function beginEnemyWindup(
  actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext,
  aliveEnemies: readonly WorldEnemyActor[], distToPlayer: number, attackSpeedMult: number,
): boolean {
  if (actor.basicCooldownRemainingSec > 0.001) return false
  const canUseSkills =
    (actor.spawnSpec.attackRangePx > 4 || distToPlayer <= actor.spawnSpec.attackRangePx) &&
    !isFormationSyncSkillBlocked(actor, aliveEnemies, ctx.nowMs)
  const readySkill = canUseSkills ? selectReadyEnemySkill(state, distToPlayer) : null
  if (!readySkill && distToPlayer > actor.spawnSpec.attackRangePx) return false
  const attackSlow = Math.min(0.4, Math.max(0, ctx.getAttackSlowFraction?.(actor.id) ?? 0))
  const baseCd = computeEnemyBasicAttackIntervalSec(actor.combatEntity.stats.speed)
  actor.basicCooldownRemainingSec = Number((baseCd / Math.max(0.5, (1 - attackSlow) * attackSpeedMult)).toFixed(4))
  actor.windupElapsedSec = 0; actor.telegraphEmitted = false; actor.actorState = 'windup'
  actor.hurtAnimRemainingSec = 0; actor.activeHurtClip = null
  const initialAim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
  actor.aimAngleRad = initialAim
  actor.facing = angleToWorldDirection(initialAim)
  state.activeSkill = readySkill
  state.lockedAimAngleRad = readySkill ? initialAim : null
  state.aimLocked = Boolean(readySkill)
  state.activeSkillTargetOrigin =
    readySkill?.shape === 'poison_ground_zone'
      ? { x: ctx.playerActor.position.x, y: ctx.playerActor.position.y }
      : null
  actor.activeTelegraphKind = readySkill?.telegraphKind ?? null
  actor.activeSkillId = readySkill?.skillId ?? null
  const animClip = readySkill?.animClip ?? 'attack'
  const desiredWindupSec = readySkill ? readySkill.windupSec : (actor.spawnSpec.tier === 'boss' ? 0.55 : 0.35)
  const sync = resolveEnemyAnimSyncPlan(
    actor.spawnSpec.spritePackId,
    animClip,
    desiredWindupSec,
    readySkill ? 0.35 : 0.25,
  )
  actor.activeAnimClip = animClip
  actor.activeAnimSeq = (actor.activeAnimSeq ?? 0) + 1
  actor.activeAnimTimeScale = sync.animTimeScale
  actor.windupDurationSec = sync.effectiveWindupSec
  actor.plannedRecoverySec = sync.plannedRecoverySec
  if (readySkill && actor.formationSyncGroupId) {
    markFormationSyncSkillUsed(actor.formationSyncGroupId, aliveEnemies, ctx.nowMs)
  }
  return true
}

function stepChase(
  actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext,
  aliveEnemies: readonly WorldEnemyActor[], combatDistPx46: number, auraMoveMult: number, auraAttackMult: number,
): void {
  const zonePx = ctx.collisionWorld.getZonePxPerMeter()
  const distFromHome = worldGroundDistancePx46(actor.position, actor.homePosition, zonePx)
  const playerFromHome = worldGroundDistancePx46(ctx.playerActor.position, actor.homePosition, zonePx)
  if (isActorProtectedByButterflyOrGrace(ctx.playerActor as { readonly spiritButterflyActive?: boolean; readonly postReformGraceSec?: number; readonly travelDepartureImmunitySec?: number }) || (ctx.isPlayerInSafeRegion?.(actor) ?? false) || distFromHome > actor.spawnSpec.leashRadiusPx || playerFromHome > actor.spawnSpec.leashRadiusPx * 1.4) {
    clearActiveTelegraphAndLock(actor, state, true)
    actor.actorState = 'leash'
    return
  }
  const aim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
  actor.aimAngleRad = aim
  actor.facing = angleToWorldDirection(aim)
  if (beginEnemyWindup(actor, state, ctx, aliveEnemies, combatDistPx46, auraAttackMult) || combatDistPx46 <= actor.spawnSpec.attackRangePx) {
    actor.lastPathProgressAtMs = ctx.nowMs
    actor.lastProgressDistPx = combatDistPx46
    return
  }
  const moved = stepChaseSeparation(actor, ctx.playerActor.position, aliveEnemies, ctx.collisionWorld, ctx.dtSeconds, ctx.getSlowFraction?.(actor.id) ?? 0, auraMoveMult)
  actor.isMoving = moved
  const nextDist = worldGroundDistancePx46(actor.position, ctx.playerActor.position, zonePx)
  if (moved && nextDist < actor.lastProgressDistPx - 1.5) {
    actor.lastProgressDistPx = nextDist
    actor.lastPathProgressAtMs = ctx.nowMs
  } else if (ctx.nowMs - actor.lastPathProgressAtMs >= ENEMY_CHASE_STUCK_MS) {
    clearActiveTelegraphAndLock(actor, state, true)
    actor.actorState = 'leash'
  }
}

function dispatchCompletedWindup(
  actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext,
  aim: number, distToPlayer: number, auraDmgMult: number,
): void {
  const activeSkill = state.activeSkill
  const targetOrigin = state.activeSkillTargetOrigin
  state.activeSkill = null
  state.activeSkillTargetOrigin = null
  state.lockedAimAngleRad = null
  state.aimLocked = false
  if (!state.pendingPhase2Shockwave) {
    actor.activeTelegraphKind = null
    actor.activeSkillId = null
  }
  const might = Math.max(10, Math.round(actor.combatEntity.stats.might * auraDmgMult))
  if (activeSkill) {
    state.skillCooldowns[activeSkill.skillId] = activeSkill.cooldownSec
    if (activeSkill.shape === 'projectile_volley' && ctx.onEnemyFireProjectile) {
      const bolts = buildHostileVolleyProjectiles({ enemyId: actor.id, templateId: actor.spawnSpec.templateId, origin: actor.position, aimAngleRad: aim, baseMight: might, element: actor.spawnSpec.element, skill: activeSkill })
      for (const bolt of bolts) ctx.onEnemyFireProjectile(bolt)
      return
    }
    if (ctx.onEnemySkillHit) {
      const origin = activeSkill.shape === 'poison_ground_zone' && targetOrigin ? targetOrigin : actor.position
      ctx.onEnemySkillHit(buildEnemySkillHitEvent({ enemyId: actor.id, templateId: actor.spawnSpec.templateId, origin, aimAngleRad: aim, element: actor.spawnSpec.element, phase: state.bossPhase, auraDmgMult, skill: activeSkill }))
      return
    }
    if (distToPlayer <= Math.max(activeSkill.rangePx, activeSkill.radiusPx) + ctx.playerActor.bodyRadiusPx + 14) ctx.onEnemyStrikePlayer(actor, aim)
    return
  }
  if (state.attackStyle === 'ranged' && ctx.onEnemyFireProjectile) {
    ctx.onEnemyFireProjectile(buildEnemyBasicRangedProjectile({ enemyId: actor.id, templateId: actor.spawnSpec.templateId, origin: actor.position, aimAngleRad: aim, speedPxPerSec: actor.projectileSpeedPxPerSec ?? 360, attackRangePx: actor.spawnSpec.attackRangePx, element: actor.spawnSpec.element, baseDamage: might }))
    return
  }
  if (distToPlayer <= actor.spawnSpec.attackRangePx + ctx.playerActor.bodyRadiusPx + 14) ctx.onEnemyStrikePlayer(actor, aim)
}

function stepWindup(actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext, distToPlayer: number, auraDmgMult: number): void {
  if (isActorProtectedByButterflyOrGrace(ctx.playerActor as { readonly spiritButterflyActive?: boolean; readonly postReformGraceSec?: number; readonly travelDepartureImmunitySec?: number })) { clearActiveTelegraphAndLock(actor, state, true); actor.actorState = 'leash'; return }
  const liveAim = Math.atan2(ctx.playerActor.position.y - actor.position.y, ctx.playerActor.position.x - actor.position.x)
  const aim = state.activeSkill && state.aimLocked && state.lockedAimAngleRad !== null ? state.lockedAimAngleRad : liveAim
  actor.aimAngleRad = aim
  actor.facing = angleToWorldDirection(aim)
  actor.windupElapsedSec += ctx.dtSeconds
  const progress = actor.windupDurationSec > 0 ? Math.min(1, actor.windupElapsedSec / actor.windupDurationSec) : 1
  if (state.activeSkill) {
    const telegraphOrigin =
      state.activeSkill.shape === 'poison_ground_zone' && state.activeSkillTargetOrigin
        ? state.activeSkillTargetOrigin
        : actor.position
    ctx.onEmitSkillTelegraph?.(buildEnemyTelegraphEmitEvent({
      enemyId: actor.id, origin: telegraphOrigin, aimAngleRad: aim, progress01: progress,
      windupDurationSec: actor.windupDurationSec, fallbackElement: actor.spawnSpec.element, skill: state.activeSkill,
    }))
    ctx.onEmitWindupTelegraph(actor, aim, progress)
  }
  if (actor.windupElapsedSec >= actor.windupDurationSec) {
    actor.actorState = 'attack'
    actor.attackRecoverySec = actor.plannedRecoverySec ?? (state.activeSkill ? 0.35 : 0.25)
    dispatchCompletedWindup(actor, state, ctx, aim, distToPlayer, auraDmgMult)
  }
}

function stepLeash(actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext): void {
  const actorPad = Math.max(12, Math.min(28, (actor.bodyRadiusPx ?? 14) - 2))
  const step = stepActorMoveToward(actor.position, actor.homePosition, ENEMY_LEASH_SPEED, ctx.dtSeconds, 8, ctx.collisionWorld, actorPad, actor.id)
  actor.facing = step.facing
  actor.isMoving = step.moved && !step.arrived
  actor.currentMoveSpeedPxPerSec = actor.isMoving ? ENEMY_LEASH_SPEED : 0
  if (step.arrived || !step.moved) {
    actor.currentMoveSpeedPxPerSec = 0
    actor.position.x = actor.homePosition.x
    actor.position.y = actor.homePosition.y
    actor.actorState = 'idle'
    actor.postureBreakStacks = 0
    if ((actor.maxBreakGauge ?? 0) > 0) actor.breakGauge = actor.maxBreakGauge
    actor.brokenRemainingSec = 0
    actor.breakRegenDelayRemainingSec = 0
    actor.activeTelegraphKind = null
    actor.activeSkillId = null
    actor.activeAnimClip = null
    actor.activeAnimTimeScale = 1
    resetEnemyCombatAiState(state)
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
  const inCombat = actor.actorState === 'chase' || actor.actorState === 'windup' || actor.actorState === 'attack'
  const regenRate = COMBAT_BREAK_TUNING_CONFIG.breakRegenPerSec * (inCombat ? COMBAT_BREAK_REGEN_MULTIPLIER : 1)
  actor.breakGauge = Math.min(maxBreak, current + regenRate * dtSeconds)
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

function clearActiveTelegraphAndLock(
  actor: WorldEnemyActor,
  state: EnemyCombatAiState,
  clearPendingPhase2: boolean,
): void {
  actor.windupElapsedSec = 0
  state.activeSkill = null
  state.activeSkillTargetOrigin = null
  state.lockedAimAngleRad = null
  state.aimLocked = false
  if (clearPendingPhase2) state.pendingPhase2Shockwave = null
  if (!state.pendingPhase2Shockwave) {
    actor.activeTelegraphKind = null
    actor.activeSkillId = null
  }
  actor.activeAnimClip = null
  actor.activeAnimTimeScale = 1
}

function cancelInterruptedWindup(actor: WorldEnemyActor, state: EnemyCombatAiState): void {
  if (actor.actorState === 'windup') actor.actorState = 'chase'
  clearActiveTelegraphAndLock(actor, state, true)
}

function tickPendingBossPhase2Shockwave(actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext): boolean {
  const pending = state.pendingPhase2Shockwave
  if (!pending) return false
  if (actor.actorState === 'leash') {
    clearActiveTelegraphAndLock(actor, state, true)
    return false
  }
  pending.remainingSec -= ctx.dtSeconds
  if (pending.remainingSec > 0) return true
  state.pendingPhase2Shockwave = null
  if (!state.activeSkill) {
    actor.activeTelegraphKind = null
    actor.activeSkillId = null
  }
  actor.actorState = 'attack'
  actor.attackRecoverySec = actor.plannedRecoverySec ?? 0.35
  ctx.onBossPhase2ShockwaveDetonate?.({
    enemyId: actor.id, templateId: actor.spawnSpec.templateId, origin: pending.origin,
    radiusPx: pending.radiusPx, damageMultiplier: pending.damageMultiplier, element: pending.element,
  })
  return true
}

function stepSingleEnemyActor(
  actor: WorldEnemyActor, aliveEnemies: readonly WorldEnemyActor[], ctx: EnemyAiStepContext,
): void {
  actor.isMoving = false
  actor.currentMoveSpeedPxPerSec = 0
  actor.hitFlashRemainingMs = Math.max(0, actor.hitFlashRemainingMs - ctx.dtSeconds * 1000)
  actor.hurtAnimRemainingSec = Math.max(0, (actor.hurtAnimRemainingSec ?? 0) - ctx.dtSeconds)
  if (actor.hurtAnimRemainingSec <= 0) actor.activeHurtClip = null
  actor.basicCooldownRemainingSec = Math.max(0, actor.basicCooldownRemainingSec - ctx.dtSeconds)
  stepEnemyBreakGauge(actor, ctx.dtSeconds)
  if (actor.spawnSpec.isImmortalDummy) {
    stepImmortalDummyOutOfCombat(actor, ctx)
    return
  }
  const state = ensureAiState(actor)
  if (ctx.isStaggered?.(actor.id) || (actor.brokenRemainingSec ?? 0) > 0) {
    cancelInterruptedWindup(actor, state)
    return
  }
  const phaseTransition = actor.actorState === 'leash'
    ? null
    : tickEnemySkillCooldownsAndPhase({
        state, tier: actor.spawnSpec.tier, enemyId: actor.id, templateId: actor.spawnSpec.templateId,
        currentHp: actor.combatEntity.currentHp, maxHp: actor.combatEntity.maxHp, element: actor.spawnSpec.element,
        dtSeconds: ctx.dtSeconds, speedStat: actor.combatEntity.stats.speed,
      })
  if (phaseTransition) {
    clearActiveTelegraphAndLock(actor, state, false)
    actor.hurtAnimRemainingSec = 0; actor.activeHurtClip = null
    if (actor.actorState === 'windup') actor.actorState = 'chase'
    const p2Sync = resolveEnemyAnimSyncPlan(actor.spawnSpec.spritePackId, 'attack', phaseTransition.windupSec, 0.35)
    state.pendingPhase2Shockwave = {
      remainingSec: p2Sync.effectiveWindupSec, totalSec: p2Sync.effectiveWindupSec,
      radiusPx: phaseTransition.shockwaveRadiusPx, damageMultiplier: phaseTransition.shockwaveDamageMultiplier,
      element: phaseTransition.element, origin: { x: actor.position.x, y: actor.position.y },
    }
    actor.activeTelegraphKind = 'crimson_heavy'
    actor.activeSkillId = 'boss_phase2_shockwave'
    actor.activeAnimClip = 'attack'
    actor.activeAnimSeq = (actor.activeAnimSeq ?? 0) + 1
    actor.activeAnimTimeScale = p2Sync.animTimeScale
    actor.plannedRecoverySec = p2Sync.plannedRecoverySec
    ctx.onBossPhaseTransition?.({ ...phaseTransition, windupSec: p2Sync.effectiveWindupSec })
  }
  const auraMods = evaluateLiveEnemyAuraModifiers(state, actor.combatEntity.currentHp, actor.combatEntity.maxHp)
  if (tickPendingBossPhase2Shockwave(actor, state, ctx)) {
    if (ctx.isPlayerInSafeRegion?.(actor)) {
      clearActiveTelegraphAndLock(actor, state, true)
      actor.actorState = 'leash'
    }
    return
  }
  const combatDistPx46 = worldGroundDistancePx46(
    actor.position,
    ctx.playerActor.position,
    ctx.collisionWorld.getZonePxPerMeter(),
  )
  const inCombat = actor.actorState === 'chase' || actor.actorState === 'windup' || actor.actorState === 'attack'
  const poisonPulse = tickEnemyPoisonAuraPulse({ state, enemyId: actor.id, origin: actor.position, distToPlayer: combatDistPx46, dtSeconds: ctx.dtSeconds, isInCombat: inCombat })
  if (poisonPulse) ctx.onEnemyAuraPulse?.(poisonPulse)
  dispatchEnemyActorState(actor, state, ctx, aliveEnemies, combatDistPx46, auraMods)
}

function dispatchEnemyActorState(
  actor: WorldEnemyActor, state: EnemyCombatAiState, ctx: EnemyAiStepContext,
  aliveEnemies: readonly WorldEnemyActor[], combatDistPx46: number,
  auraMods: { readonly moveSpeedMultiplier: number; readonly attackSpeedMultiplier: number; readonly damageMultiplier: number },
): void {
  if (actor.actorState === 'idle' || actor.actorState === 'patrol' || actor.actorState === 'alert') {
    stepIdleOrPatrol(actor, ctx, aliveEnemies, combatDistPx46)
  } else if (actor.actorState === 'chase') {
    stepChase(actor, state, ctx, aliveEnemies, combatDistPx46, auraMods.moveSpeedMultiplier, auraMods.attackSpeedMultiplier)
  } else if (actor.actorState === 'windup') {
    stepWindup(actor, state, ctx, combatDistPx46, auraMods.damageMultiplier)
  } else if (actor.actorState === 'attack') {
    actor.attackRecoverySec -= ctx.dtSeconds
    if (actor.attackRecoverySec <= 0) {
      actor.actorState = 'chase'
      actor.activeAnimClip = null
      actor.activeAnimTimeScale = 1
    }
  } else if (actor.actorState === 'leash') {
    stepLeash(actor, state, ctx)
  }
}

export function tickEnemyActorsAi(ctx: EnemyAiStepContext): void {
  if (!ctx.playerActor.combatEntity.alive || ctx.playerActor.combatEntity.currentHp <= 0) return
  const aliveEnemies = ctx.enemies.filter((e) => e.actorState !== 'dead' && e.combatEntity.alive && e.combatEntity.currentHp > 0)
  for (const actor of aliveEnemies) stepSingleEnemyActor(actor, aliveEnemies, ctx)
}
