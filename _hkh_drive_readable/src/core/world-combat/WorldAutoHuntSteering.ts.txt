// Pure 2.5D [G] auto-hunt movement steering: perpendicular Gold/Red telegraph sidestep
// and optimal-band ranged kiting for dual_dagger / hidden_flute builds (zero [Space] auto-casts).

import type { CombatSkillDef } from '../contracts/combat'
import type { WorldSlice } from '../contracts/saveSlices'
import type { CompassDirection } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

interface AutoHuntSteeringActor {
  readonly id: string
  position: { x: number; y: number }
  isMoving: boolean
  facing: CompassDirection
  aimAngleRad: number
  currentMoveSpeedPxPerSec: number
  lastMoveStepDx?: number
  lastMoveStepDy?: number
}
import {
  isWithinMeleeEngageStandoff,
  resolveMeleeEngageTargetPoint,
  stepActorMoveToward,
  stepActorMoveVector,
} from './WorldNavSteering'

const TELEGRAPH_THREAT_FALLBACK_PX = 190

function isThreateningTelegraph(enemy: WorldEnemyActor, player: AutoHuntSteeringActor): boolean {
  if (enemy.actorState !== 'windup' || !enemy.activeTelegraphKind) return false
  const threatRange = Math.max(enemy.spawnSpec.attackRangePx + 36, TELEGRAPH_THREAT_FALLBACK_PX)
  return Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y) <= threatRange
}

function trySidestepTelegraphThreat(input: {
  readonly player: AutoHuntSteeringActor
  readonly enemies: readonly WorldEnemyActor[]
  readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld
  readonly moveSpeedPx: number
  readonly dtSeconds: number
}): boolean {
  const { player, enemies, worldSlice, collisionWorld, moveSpeedPx, dtSeconds } = input
  let nearest: WorldEnemyActor | null = null
  let nearestDist = Number.POSITIVE_INFINITY
  for (const enemy of enemies) {
    if (!enemy.combatEntity.alive || enemy.actorState === 'dead') continue
    if (!isThreateningTelegraph(enemy, player)) continue
    const d = Math.hypot(enemy.position.x - player.position.x, enemy.position.y - player.position.y)
    if (d < nearestDist) {
      nearestDist = d
      nearest = enemy
    }
  }
  if (!nearest) return false

  const baseAngle = Number.isFinite(nearest.aimAngleRad)
    ? nearest.aimAngleRad
    : Math.atan2(player.position.y - nearest.position.y, player.position.x - nearest.position.x)
  const perpAx = -Math.sin(baseAngle)
  const perpAy = Math.cos(baseAngle)
  const relX = player.position.x - nearest.position.x
  const relY = player.position.y - nearest.position.y
  const sideSign = relX * perpAx + relY * perpAy >= 0 ? 1 : -1
  const probeDist = Math.max(28, moveSpeedPx * Math.max(dtSeconds, 0.08))

  for (const sign of [sideSign, -sideSign]) {
    const dx = perpAx * sign
    const dy = perpAy * sign
    if (collisionWorld.isPointBlocked(player.position.x + dx * probeDist, player.position.y + dy * probeDist, 14)) {
      continue
    }
    const prevX = player.position.x
    const prevY = player.position.y
    const res = stepActorMoveVector(player.position, dx, dy, moveSpeedPx, dtSeconds, collisionWorld, 14, player.facing)
    if (!res.moved) continue
    player.isMoving = true
    player.lastMoveStepDx = player.position.x - prevX
    player.lastMoveStepDy = player.position.y - prevY
    player.facing = res.facing
    player.aimAngleRad = res.aimAngleRad
    player.currentMoveSpeedPxPerSec = moveSpeedPx
    worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
    worldSlice.facing = player.facing
    return true
  }
  return false
}

function isRangedKiteSkill(skill: CombatSkillDef): boolean {
  return (
    skill.weaponQualification === 'dual_dagger' ||
    skill.weaponQualification === 'hidden_flute' ||
    skill.engageRangePx >= 180
  )
}

function stepRangedKiteMotion(input: {
  readonly player: AutoHuntSteeringActor
  readonly target: WorldEnemyActor
  readonly engageRangePx: number
  readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld
  readonly moveSpeedPx: number
  readonly dtSeconds: number
}): boolean {
  const { player, target, engageRangePx, worldSlice, collisionWorld, moveSpeedPx, dtSeconds } = input
  const dx = target.position.x - player.position.x
  const dy = target.position.y - player.position.y
  const dist = Math.hypot(dx, dy)
  const minBand = engageRangePx * 0.58
  const maxBand = engageRangePx * 0.90
  if (dist > maxBand) {
    const prevX = player.position.x
    const prevY = player.position.y
    const stopR = Math.max(40, engageRangePx * 0.74)
    const stepped = stepActorMoveToward(
      player.position,
      target.position,
      moveSpeedPx,
      dtSeconds,
      stopR,
      collisionWorld,
      14,
      player.id,
      player.facing,
    )
    player.isMoving = stepped.moved && !stepped.arrived
    if (stepped.moved) {
      player.lastMoveStepDx = player.isMoving ? player.position.x - prevX : 0
      player.lastMoveStepDy = player.isMoving ? player.position.y - prevY : 0
      player.facing = stepped.facing
      player.aimAngleRad = stepped.aimAngleRad
      player.currentMoveSpeedPxPerSec = moveSpeedPx
      worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
      worldSlice.facing = player.facing
    }
    return stepped.moved && !stepped.arrived
  }
  if (dist >= minBand) return false

  // Inside minBand: backpedal + mild tangential strafe along walkable ground.
  const awayX = dist > 0.01 ? -dx / dist : -1
  const awayY = dist > 0.01 ? -dy / dist : 0
  const strafeSign = (target.id.length % 2 === 0 ? 1 : -1)
  const candidates: readonly [number, number][] = [
    [awayX + -awayY * 0.35 * strafeSign, awayY + awayX * 0.35 * strafeSign],
    [awayX + awayY * 0.45 * strafeSign, awayY - awayX * 0.45 * strafeSign],
    [-awayY * strafeSign, awayX * strafeSign],
  ]
  for (const [cx, cy] of candidates) {
    const norm = Math.hypot(cx, cy) || 1
    const nx = cx / norm
    const ny = cy / norm
    const prevX = player.position.x
    const prevY = player.position.y
    const moved = stepActorMoveVector(player.position, nx, ny, moveSpeedPx, dtSeconds, collisionWorld, 14, player.facing)
    if (!moved.moved) continue
    player.isMoving = true
    player.lastMoveStepDx = player.position.x - prevX
    player.lastMoveStepDy = player.position.y - prevY
    player.facing = moved.facing
    player.aimAngleRad = moved.aimAngleRad
    player.currentMoveSpeedPxPerSec = moveSpeedPx
    worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
    worldSlice.facing = player.facing
    return true
  }
  return false
}

/** Step [G] auto-hunt steering (telegraph sidestep + ranged kiting or melee approach). Returns true iff moved away from casting range. */
export function computeAutoHuntSteeringVector(input: {
  readonly player: AutoHuntSteeringActor
  readonly target: WorldEnemyActor
  readonly enemies: readonly WorldEnemyActor[]
  readonly autoSkill: CombatSkillDef
  readonly worldSlice: WorldSlice
  readonly collisionWorld: WorldCollisionWorld
  readonly moveSpeedPx: number
  readonly dtSeconds: number
  readonly pxPerMeter?: number
}): boolean {
  const { player, target, enemies, autoSkill, worldSlice, collisionWorld, moveSpeedPx, dtSeconds, pxPerMeter } = input
  if (trySidestepTelegraphThreat({ player, enemies, worldSlice, collisionWorld, moveSpeedPx, dtSeconds })) {
    return true
  }
  if (isRangedKiteSkill(autoSkill)) {
    return stepRangedKiteMotion({
      player,
      target,
      engageRangePx: autoSkill.engageRangePx,
      worldSlice,
      collisionWorld,
      moveSpeedPx,
      dtSeconds,
    })
  }
  const inMeleeStandoff = autoSkill.meleeContactStandoffM !== undefined
    ? isWithinMeleeEngageStandoff(player.position, target.position, autoSkill, pxPerMeter, 0.08)
    : Math.hypot(target.position.x - player.position.x, target.position.y - player.position.y) <= autoSkill.engageRangePx * 0.88
  if (inMeleeStandoff) return false

  const prevX = player.position.x
  const prevY = player.position.y
  const engageTarget = resolveMeleeEngageTargetPoint(player.position, target.position, autoSkill, pxPerMeter, 0.96)
  const moved = stepActorMoveToward(
    player.position,
    engageTarget.point,
    moveSpeedPx,
    dtSeconds,
    engageTarget.arrivalRadiusPx,
    collisionWorld,
    14,
    player.id,
    player.facing,
  )
  player.isMoving = moved.moved
  player.lastMoveStepDx = moved.moved ? player.position.x - prevX : 0
  player.lastMoveStepDy = moved.moved ? player.position.y - prevY : 0
  player.facing = moved.facing
  player.aimAngleRad = moved.aimAngleRad
  player.currentMoveSpeedPxPerSec = moved.moved ? moveSpeedPx : 0
  worldSlice.position = { x: Math.round(player.position.x), y: Math.round(player.position.y) }
  worldSlice.facing = player.facing
  return moved.moved
}
