// Pure world-combat skill cast tracker for all 33 Wuxia v3.4 skills (Auto, Than Phap, and Projectiles).
// Counts real combat casts + Immortal Wooden Dummy Dojo training while strictly rejecting empty-air swings.

import type { CombatSkillDef, CombatTelemetryEvent, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import { DEFAULT_WORLD_PX_PER_METER } from '../foundation/spatial25d'
import { px46ToMeters, worldGroundDistanceMeters } from './spatial/worldCombatMeters'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import type { PlayerActorState } from './WorldCombatPlayerOps'

const DOJO_PRACTICE_MIN_PX = 360
const SELECTED_TARGET_CAST_MIN_PX = 460
const MAX_PENDING_CAST_GROUPS = 64

export interface PendingCastGroupMeta {
  readonly skillId: string
  readonly slotId: SkillSlotId
  readonly element: CombatSkillDef['element']
  readonly actorId: string
}

function isAliveCombatEnemy(enemy: WorldEnemyActor): boolean {
  return enemy.actorState !== 'dead' && enemy.combatEntity.alive && enemy.combatEntity.currentHp > 0
}

function computeSkillReachPx(skill: CombatSkillDef, stage: SkillStageDeliverySpec): number {
  return Math.max(
    skill.engageRangePx,
    stage.dashDistancePx ?? 0,
    stage.projectileSpec?.maxRangePx ?? 0,
    stage.secondaryProjectileSpec?.projectileSpec.maxRangePx ?? 0,
    stage.defaultAoeRadiusPx,
  )
}

function resolveCastCountsAsCombatOrDojoPractice(input: {
  readonly playerPosition: { readonly x: number; readonly y: number }
  readonly playerCombatStanceSec: number
  readonly playerHurtFlashMs: number
  readonly hitTarget: WorldEnemyActor | null
  readonly hasActiveCombatEnemies: boolean
  readonly enemies: readonly WorldEnemyActor[]
  readonly selectedTargetId: string | null
  readonly skillReachPx: number
  readonly zonePxPerMeter?: number
}): boolean {
  if (input.hitTarget !== null || input.hasActiveCombatEnemies) return true
  const pxPerMeter = input.zonePxPerMeter ?? DEFAULT_WORLD_PX_PER_METER
  const selectedMaxM = px46ToMeters(Math.max(SELECTED_TARGET_CAST_MIN_PX, input.skillReachPx + 140))
  const dojoMaxM = px46ToMeters(Math.max(DOJO_PRACTICE_MIN_PX, input.skillReachPx + 100))

  if (input.selectedTargetId) {
    const selected = input.enemies.find((e) => e.id === input.selectedTargetId)
    if (selected && isAliveCombatEnemy(selected)) {
      const distM = worldGroundDistanceMeters(input.playerPosition, selected.position, pxPerMeter)
      if (distM <= selectedMaxM) return true
    }
  }

  const inActiveStance = input.playerCombatStanceSec > 0.001 || input.playerHurtFlashMs > 0
  for (const enemy of input.enemies) {
    if (!isAliveCombatEnemy(enemy)) continue
    const distM = worldGroundDistanceMeters(input.playerPosition, enemy.position, pxPerMeter)
    if (enemy.spawnSpec.isImmortalDummy && distM <= dojoMaxM) return true
    if (inActiveStance && distM <= selectedMaxM) return true
  }
  return false
}

export class WorldSkillCastTracker {
  private readonly pendingByCastGroupId = new Map<string, PendingCastGroupMeta>()

  reset(): void {
    this.pendingByCastGroupId.clear()
  }

  resolveAndTrackSkillCast(input: {
    readonly actorId: string
    readonly castGroupId: string
    readonly skill: CombatSkillDef
    readonly stage: SkillStageDeliverySpec
    readonly slotId: SkillSlotId
    readonly playerPosition: { readonly x: number; readonly y: number }
    readonly playerCombatStanceSec: number
    readonly playerHurtFlashMs: number
    readonly hitTarget: WorldEnemyActor | null
    readonly hasActiveCombatEnemies: boolean
    readonly enemies: readonly WorldEnemyActor[]
    readonly selectedTargetId: string | null
    readonly zonePxPerMeter?: number
  }): boolean {
    const hadCombat = resolveCastCountsAsCombatOrDojoPractice({
      playerPosition: input.playerPosition,
      playerCombatStanceSec: input.playerCombatStanceSec,
      playerHurtFlashMs: input.playerHurtFlashMs,
      hitTarget: input.hitTarget,
      hasActiveCombatEnemies: input.hasActiveCombatEnemies,
      enemies: input.enemies,
      selectedTargetId: input.selectedTargetId,
      skillReachPx: computeSkillReachPx(input.skill, input.stage),
      zonePxPerMeter: input.zonePxPerMeter,
    })
    if (!hadCombat && input.castGroupId) {
      this.pendingByCastGroupId.set(input.castGroupId, {
        skillId: input.skill.skillId,
        slotId: input.slotId,
        element: input.skill.element,
        actorId: input.actorId,
      })
      if (this.pendingByCastGroupId.size > MAX_PENDING_CAST_GROUPS) {
        const oldest = this.pendingByCastGroupId.keys().next().value
        if (oldest) this.pendingByCastGroupId.delete(oldest)
      }
    }
    return hadCombat
  }

  buildSkillCastTelemetry(input: {
    readonly player: PlayerActorState
    readonly castGroupId: string
    readonly skill: CombatSkillDef
    readonly stage: SkillStageDeliverySpec
    readonly slotId: SkillSlotId
    readonly nowMs: number
    readonly hitTarget: WorldEnemyActor | null
    readonly hasActiveCombatEnemies: boolean
    readonly enemies: readonly WorldEnemyActor[]
    readonly selectedTargetId: string | null
    readonly zonePxPerMeter?: number
  }): CombatTelemetryEvent {
    const inCombat = this.resolveAndTrackSkillCast({
      actorId: input.player.id,
      castGroupId: input.castGroupId,
      skill: input.skill,
      stage: input.stage,
      slotId: input.slotId,
      playerPosition: input.player.position,
      playerCombatStanceSec: input.player.combatStanceRemainingSec,
      playerHurtFlashMs: input.player.hurtFlashRemainingMs,
      hitTarget: input.hitTarget,
      hasActiveCombatEnemies: input.hasActiveCombatEnemies,
      enemies: input.enemies,
      selectedTargetId: input.selectedTargetId,
      zonePxPerMeter: input.zonePxPerMeter,
    })
    return {
      type: 'skill_cast',
      timestampMs: input.nowMs,
      actorId: input.player.id,
      skillId: input.skill.skillId,
      slotId: input.slotId,
      element: input.skill.element,
      inCombat,
    }
  }

  consumeDeferredCastOnHit(input: {
    readonly castGroupId?: string
    readonly nowMs: number
  }): CombatTelemetryEvent | null {
    if (input.castGroupId) {
      const pending = this.pendingByCastGroupId.get(input.castGroupId)
      if (pending) {
        this.pendingByCastGroupId.delete(input.castGroupId)
        return {
          type: 'skill_cast',
          timestampMs: input.nowMs,
          actorId: pending.actorId,
          skillId: pending.skillId,
          slotId: pending.slotId,
          element: pending.element,
          inCombat: true,
        }
      }
    }
    return null
  }
}
