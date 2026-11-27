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
  if (!player.combatEntity.alive || player.isResting) {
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
