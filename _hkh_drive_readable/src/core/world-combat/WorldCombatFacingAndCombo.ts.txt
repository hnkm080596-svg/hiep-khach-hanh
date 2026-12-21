// Live target-facing lock helpers across skill casts and multi-hit channels.
// Pure deterministic simulation with zero skillId or sectId branching.

import { deriveSkillStageTiming } from '../combat/CombatTiming'
import type { CombatSkillDef, SkillStageDeliverySpec } from '../contracts/combat'
import type { WorldSlice } from '../contracts/saveSlices'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerActorState } from './WorldCombatPlayerOps'
import { angleToWorldDirection } from './WorldNavSteering'

function computeSkillFacingLockDurationSec(skill: CombatSkillDef, stage: SkillStageDeliverySpec): number {
  if (skill.comboExecutionMode === 'multi_hit_sequence' && skill.stages.length > 1) {
    let totalSec = 0
    for (const s of skill.stages) {
      totalSec += Math.max(0.12, deriveSkillStageTiming(s).animDurationMs / 1000)
    }
    return Math.max(0.25, totalSec)
  }
  return Math.max(0.25, deriveSkillStageTiming(stage).animDurationMs / 1000)
}

function alignPlayerFacingToPoint(
  player: PlayerActorState,
  point: WorldPoint,
  worldSlice: WorldSlice,
): void {
  const dx = point.x - player.position.x
  const dy = point.y - player.position.y
  if (dx * dx + dy * dy <= 1e-4) return
  const angle = Math.atan2(dy, dx)
  player.aimAngleRad = angle
  player.facing = angleToWorldDirection(angle)
  worldSlice.facing = player.facing
}

export function clearPlayerFacingLock(player: PlayerActorState): void {
  player.facingLockTargetId = null
  player.facingLockPoint = null
  player.facingLockRemainingSec = 0
}

export function engagePlayerFacingLock(input: {
  readonly player: PlayerActorState
  readonly skill: CombatSkillDef
  readonly stage: SkillStageDeliverySpec
  readonly target: WorldEnemyActor | null
  readonly aimPoint: WorldPoint | null
  readonly worldSlice: WorldSlice
}): void {
  const { player, skill, stage, target, aimPoint, worldSlice } = input
  if (stage.freeDirectionalDash) return
  const aliveTarget =
    target && target.actorState !== 'dead' && target.combatEntity.alive && target.combatEntity.currentHp > 0
      ? target
      : null
  const lockPoint = aliveTarget
    ? { x: aliveTarget.position.x, y: aliveTarget.position.y }
    : aimPoint
      ? { x: aimPoint.x, y: aimPoint.y }
      : null
  if (!lockPoint) return
  const lockSec = computeSkillFacingLockDurationSec(skill, stage)
  player.facingLockTargetId = aliveTarget ? aliveTarget.id : null
  player.facingLockPoint = lockPoint
  player.facingLockRemainingSec = Math.max(player.facingLockRemainingSec, lockSec)
  alignPlayerFacingToPoint(player, lockPoint, worldSlice)
}

export function stepPlayerFacingLock(
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  worldSlice: WorldSlice,
  dtSeconds: number,
): void {
  if (player.facingLockRemainingSec <= 0) return
  if (!player.combatEntity.alive || player.isResting || (player.isMoving && !player.activeChannel)) {
    clearPlayerFacingLock(player)
    return
  }
  player.facingLockRemainingSec = Math.max(0, player.facingLockRemainingSec - dtSeconds)
  const lockedEnemy = player.facingLockTargetId
    ? enemies.find(
        (e) =>
          e.id === player.facingLockTargetId &&
          e.actorState !== 'dead' &&
          e.combatEntity.alive &&
          e.combatEntity.currentHp > 0,
      ) ?? null
    : null
  if (lockedEnemy) {
    player.facingLockPoint = { x: lockedEnemy.position.x, y: lockedEnemy.position.y }
  } else if (player.facingLockTargetId) {
    player.facingLockTargetId = null
  }
  if (player.facingLockPoint) {
    alignPlayerFacingToPoint(player, player.facingLockPoint, worldSlice)
  }
  if (player.facingLockRemainingSec <= 0) {
    clearPlayerFacingLock(player)
  }
}

export function shouldPruneAutoAcquiredTarget(
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  selectedTargetId: string | null,
  hasActiveCombatEnemies: boolean,
): boolean {
  if (!selectedTargetId) return false
  const target = enemies.find((e) => e.id === selectedTargetId)
  if (!target || target.actorState === 'dead' || !target.combatEntity.alive || target.combatEntity.currentHp <= 0) {
    return true
  }
  return (
    !hasActiveCombatEnemies &&
    player.combatStanceRemainingSec <= 0.001 &&
    Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y) > 260
  )
}

const COMBAT_LOCK_SELECTED_RANGE_PX = 520
const COMBAT_LOCK_AGGRO_RANGE_PX = 460
const BACKPEDAL_DOT_THRESHOLD = -0.35

function isLivingTarget(enemy: WorldEnemyActor | undefined | null): enemy is WorldEnemyActor {
  return Boolean(enemy && enemy.actorState !== 'dead' && enemy.combatEntity.alive && enemy.combatEntity.currentHp > 0)
}

function isAggroEnemy(enemy: WorldEnemyActor): boolean {
  return enemy.actorState === 'chase' || enemy.actorState === 'windup' || enemy.actorState === 'attack'
}

function resolveActiveCombatFaceTarget(
  player: PlayerActorState,
  enemies: readonly WorldEnemyActor[],
  selectedTargetId: string | null,
): WorldEnemyActor | null {
  if (selectedTargetId) {
    const sel = enemies.find((e) => e.id === selectedTargetId)
    if (isLivingTarget(sel)) {
      const dist = Math.hypot(sel.position.x - player.position.x, sel.position.y - player.position.y)
      if (dist <= COMBAT_LOCK_SELECTED_RANGE_PX) return sel
    }
  }
  let best: WorldEnemyActor | null = null
  let bestDist = COMBAT_LOCK_AGGRO_RANGE_PX
  for (const enemy of enemies) {
    if (!isLivingTarget(enemy) || !isAggroEnemy(enemy)) continue
    const dist = Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)
    if (dist <= bestDist) {
      bestDist = dist
      best = enemy
    }
  }
  return best
}

function resolveMovementDelta(player: PlayerActorState): { readonly dx: number; readonly dy: number } {
  const stepDx = player.lastMoveStepDx ?? 0
  const stepDy = player.lastMoveStepDy ?? 0
  if (Math.hypot(stepDx, stepDy) > 1e-4) return { dx: stepDx, dy: stepDy }
  return { dx: player.moveDirX, dy: player.moveDirY }
}

export function applyCombatTargetFacingAndBackpedal(input: {
  readonly player: PlayerActorState
  readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId: string | null
  readonly inCombat: boolean
  readonly worldSlice: WorldSlice
}): void {
  const { player, enemies, selectedTargetId, inCombat, worldSlice } = input
  player.isBackpedaling = false
  const blocked =
    !inCombat ||
    !player.combatEntity.alive ||
    player.isResting ||
    (player.airborneHeightM ?? 0) > 0.01 ||
    player.uninterruptibleAnimRemainingSec > 0.001
  if (blocked) return
  if (player.facingLockRemainingSec > 0.001 && !player.facingLockTargetId) return

  const target = resolveActiveCombatFaceTarget(player, enemies, selectedTargetId)
  if (!target) return
  const dx = target.position.x - player.position.x
  const dy = target.position.y - player.position.y
  if (dx * dx + dy * dy <= 1e-4) return
  const aimAngle = Math.atan2(dy, dx)
  player.aimAngleRad = aimAngle
  player.facing = angleToWorldDirection(aimAngle)
  worldSlice.facing = player.facing

  if (!player.isMoving) return
  const move = resolveMovementDelta(player)
  const moveLen = Math.hypot(move.dx, move.dy)
  if (moveLen <= 1e-4) return
  const dot = (move.dx * Math.cos(aimAngle) + move.dy * Math.sin(aimAngle)) / moveLen
  player.isBackpedaling = dot < BACKPEDAL_DOT_THRESHOLD
}
