// Smooth sim-clock radial suction vortex tracker owned by WorldTimedStatusSystem.
// Pulls surrounding non-boss, non-dummy enemies inward toward the caster over durationSec
// while respecting walkable collision bounds. Zero Date.now() or skillId/sectId branching.

import type { SkillVortexPullSpec } from '../contracts/combat'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

interface ActiveVortexPullEntry {
  readonly targetId: string
  readonly fallbackCenter: WorldPoint
  readonly speedPxPerSec: number
  readonly minDistPx: number
  remainingSec: number
}

function isEligibleForVortexPull(enemy: WorldEnemyActor): boolean {
  if (enemy.actorState === 'dead' || !enemy.combatEntity.alive || enemy.combatEntity.currentHp <= 0) return false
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

  start(input: {
    readonly spec: SkillVortexPullSpec
    readonly center: WorldPoint
    readonly enemies: readonly WorldEnemyActor[]
  }): void {
    const { spec, center, enemies } = input
    if (!Number.isFinite(spec.durationSec) || spec.durationSec <= 0 || spec.pullDistancePx <= 0) return
    const speedPxPerSec = spec.pullDistancePx / Math.max(0.05, spec.durationSec)

    for (const enemy of enemies) {
      if (!isEligibleForVortexPull(enemy)) continue
      const dist = Math.hypot(enemy.position.x - center.x, enemy.position.y - center.y)
      if (dist > spec.radiusPx + enemy.bodyRadiusPx) continue
      if (enemy.actorState === 'windup') {
        enemy.actorState = 'chase'
        enemy.windupElapsedSec = 0
      }
      enemy.isMoving = false
      this.pulls.set(enemy.id, {
        targetId: enemy.id,
        fallbackCenter: { x: center.x, y: center.y },
        speedPxPerSec,
        minDistPx: spec.minDistanceFromCasterPx,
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
    const enemyById = new Map(input.enemies.map((e) => [e.id, e]))

    for (const [targetId, pull] of this.pulls.entries()) {
      const enemy = enemyById.get(targetId)
      if (!enemy || !isEligibleForVortexPull(enemy)) {
        this.pulls.delete(targetId)
        continue
      }
      const center = input.liveCenter ?? pull.fallbackCenter
      const effDt = Math.min(pull.remainingSec, input.dtSeconds)
      const dx = center.x - enemy.position.x
      const dy = center.y - enemy.position.y
      const dist = Math.hypot(dx, dy)

      if (effDt > 0 && dist > pull.minDistPx + 0.25) {
        const stepPx = Math.min(effDt * pull.speedPxPerSec, dist - pull.minDistPx)
        const desired = { x: enemy.position.x + (dx / dist) * stepPx, y: enemy.position.y + (dy / dist) * stepPx }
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
