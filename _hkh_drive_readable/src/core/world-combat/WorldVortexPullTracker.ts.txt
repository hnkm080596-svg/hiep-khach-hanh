// Smooth sim-clock radial suction vortex tracker owned by WorldTimedStatusSystem.
// Supports caster-anchored and impact_point-anchored pulls in true meter-space
// (zero N-S ellipse distortion), Elite 0.5x resistance, and Boss/Dummy immunity.

import type { SkillVortexPullSpec } from '../contracts/combat'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  px46ToMeters,
  resolveZonePxPerMeter,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
} from './spatial/worldCombatMeters'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

interface ActiveVortexPullEntry {
  readonly targetId: string
  readonly anchorMode: 'caster' | 'impact_point'
  readonly fallbackCenter: WorldPoint
  readonly speedMPerSec: number
  readonly stopDistM: number
  readonly staggersTarget: boolean
  remainingSec: number
}

function isLiveEnemy(enemy: WorldEnemyActor): boolean {
  return enemy.actorState !== 'dead' && enemy.combatEntity.alive && enemy.combatEntity.currentHp > 0
}

function isEligibleForVortexPull(enemy: WorldEnemyActor): boolean {
  if (!isLiveEnemy(enemy)) return false
  if (enemy.combatEntity.isBoss || enemy.spawnSpec.tier === 'boss') return false
  if (enemy.spawnSpec.isImmortalDummy) return false
  return true
}

export class WorldVortexPullTracker {
  private readonly pulls = new Map<string, ActiveVortexPullEntry>()

  reset(): void {
    this.pulls.clear()
  }

  clearTarget(targetId: string): void {
    this.pulls.delete(targetId)
  }

  isBeingPulled(targetId: string): boolean {
    return (this.pulls.get(targetId)?.remainingSec ?? 0) > 0
  }

  isStaggeredByPull(targetId: string): boolean {
    const pull = this.pulls.get(targetId)
    return Boolean(pull && pull.remainingSec > 0 && pull.staggersTarget)
  }

  start(input: {
    readonly spec: SkillVortexPullSpec
    readonly center: WorldPoint
    readonly enemies: readonly WorldEnemyActor[]
    readonly zonePxPerMeter?: number
    readonly onEnemyInVortex?: (enemy: WorldEnemyActor) => void
  }): void {
    const { spec, center, enemies } = input
    if (!Number.isFinite(spec.durationSec) || spec.durationSec <= 0) return
    const baseSpeedPxPerSec =
      spec.pullSpeedPxPerSec ?? ((spec.pullDistancePx ?? 0) / Math.max(0.05, spec.durationSec))
    if (!Number.isFinite(baseSpeedPxPerSec) || baseSpeedPxPerSec <= 0) return

    const zonePx = resolveZonePxPerMeter(input.zonePxPerMeter)
    const radiusM = px46ToMeters(spec.radiusPx)
    const stopDistM = px46ToMeters(spec.stopDistancePx ?? spec.minDistanceFromCasterPx)
    const anchorMode = spec.anchorMode ?? 'caster'
    const interruptWindup = spec.interruptWindup !== false

    for (const enemy of enemies) {
      if (!isLiveEnemy(enemy)) continue
      const delta = worldGroundDeltaMeters(enemy.position.x - center.x, enemy.position.y - center.y, zonePx)
      if (delta.distM > radiusM + px46ToMeters(enemy.bodyRadiusPx)) continue
      input.onEnemyInVortex?.(enemy)
      if (!isEligibleForVortexPull(enemy)) continue

      const eliteResist = enemy.combatEntity.isElite || enemy.spawnSpec.tier === 'elite' ? 0.5 : 1.0
      if (interruptWindup && enemy.actorState === 'windup') {
        enemy.actorState = 'chase'
        enemy.windupElapsedSec = 0
      }
      enemy.isMoving = false
      this.pulls.set(enemy.id, {
        targetId: enemy.id,
        anchorMode,
        fallbackCenter: { x: center.x, y: center.y },
        speedMPerSec: px46ToMeters(baseSpeedPxPerSec * eliteResist),
        stopDistM,
        staggersTarget: interruptWindup,
        remainingSec: spec.durationSec,
      })
    }
  }

  step(input: {
    readonly dtSeconds: number
    readonly enemies: readonly WorldEnemyActor[]
    readonly liveCenter?: WorldPoint
    readonly collisionWorld?: WorldCollisionWorld
  }): void {
    if (this.pulls.size === 0 || input.dtSeconds <= 0) return
    const zonePx = resolveZonePxPerMeter(input.collisionWorld?.getZonePxPerMeter())
    const enemyById = new Map(input.enemies.map((e) => [e.id, e]))

    for (const [targetId, pull] of this.pulls.entries()) {
      const enemy = enemyById.get(targetId)
      if (!enemy || !isEligibleForVortexPull(enemy)) {
        this.pulls.delete(targetId)
        continue
      }
      const center = pull.anchorMode === 'impact_point' ? pull.fallbackCenter : (input.liveCenter ?? pull.fallbackCenter)
      const effDt = Math.min(pull.remainingSec, input.dtSeconds)
      const delta = worldGroundDeltaMeters(center.x - enemy.position.x, center.y - enemy.position.y, zonePx)

      if (effDt > 0 && delta.distM > pull.stopDistM + 0.005) {
        const stepM = Math.min(effDt * pull.speedMPerSec, delta.distM - pull.stopDistM)
        const dirWx = delta.dwx / delta.distM
        const dirWz = delta.dwz / delta.distM
        const movePx = worldDirToLogicalDeltaPx(dirWx, dirWz, stepM, zonePx)
        const desired = { x: enemy.position.x + movePx.dxPx, y: enemy.position.y + movePx.dyPx }
        const nextPos = input.collisionWorld ? input.collisionWorld.clampWalkableStep(enemy.position, desired, 14) : desired
        enemy.position.x = nextPos.x
        enemy.position.y = nextPos.y
        enemy.isMoving = false
      }

      pull.remainingSec -= input.dtSeconds
      if (pull.remainingSec <= 0) this.pulls.delete(targetId)
    }
  }
}
