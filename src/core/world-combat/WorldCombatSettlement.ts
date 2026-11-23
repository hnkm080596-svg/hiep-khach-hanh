// Pure M1 kill settlement for real-time world combat.
// Delegates defeat vitals to EntityVitalsSystem and enforces bounded combatExp.

import type { WorldEnemyTier } from '../contracts/worldRuntime'
import type { WorldSlice } from '../contracts/saveSlices'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'

const TIER_EXP_MULTIPLIER: Readonly<Record<WorldEnemyTier, number>> = {
  normal: 1,
  elite: 2.5,
  leader: 4,
  boss: 8,
}

const TIER_BASE_SILVER_REWARD: Readonly<Record<WorldEnemyTier, number>> = {
  normal: 18,
  elite: 45,
  leader: 90,
  boss: 180,
}

export interface WorldKillSettlementOutcome {
  readonly settled: boolean
  readonly packCleared: boolean
  readonly combatExpGained: number
  readonly silverReward: number
}

export class WorldCombatSettlement {
  private readonly settledActorIds = new Set<string>()
  private readonly settledSpawnIds = new Set<string>()

  constructor(private readonly vitals: EntityVitalsSystem) {}

  clearSpawnSettlement(spawnId: string): void {
    this.settledSpawnIds.delete(spawnId)
    for (const actorId of [...this.settledActorIds]) {
      if (actorId.startsWith(`${spawnId}__`)) {
        this.settledActorIds.delete(actorId)
      }
    }
  }

  resetAll(): void {
    this.settledActorIds.clear()
    this.settledSpawnIds.clear()
  }

  settleEnemyDefeat(input: {
    readonly enemy: WorldEnemyActor
    readonly killerId: string
    readonly baseExpReward: number
    readonly remainingAliveInSpawn: number
    readonly worldSlice: WorldSlice
    readonly nowMs: number
  }): WorldKillSettlementOutcome {
    const { enemy, killerId, baseExpReward, remainingAliveInSpawn, worldSlice, nowMs } = input

    if (enemy.spawnSpec.isImmortalDummy || enemy.combatEntity.undefeatable) {
      return { settled: false, packCleared: false, combatExpGained: 0, silverReward: 0 }
    }
    if (this.settledActorIds.has(enemy.id)) {
      return { settled: false, packCleared: false, combatExpGained: 0, silverReward: 0 }
    }

    this.settledActorIds.add(enemy.id)
    this.vitals.markDefeated(enemy.combatEntity, killerId)
    enemy.actorState = 'dead'

    const tierMult = TIER_EXP_MULTIPLIER[enemy.spawnSpec.tier] ?? 1
    const safeBaseExp = Number.isFinite(baseExpReward) ? Math.max(0, baseExpReward) : 0
    const combatExpGained = Math.round(safeBaseExp * tierMult)

    let packCleared = false
    const spawnId = enemy.spawnSpec.spawnId
    if (remainingAliveInSpawn <= 0 && !this.settledSpawnIds.has(spawnId)) {
      this.settledSpawnIds.add(spawnId)
      packCleared = true
      worldSlice.defeatedSpawns[spawnId] = nowMs + Math.max(1000, enemy.spawnSpec.respawnMs)
      worldSlice.spawnKillCounts[spawnId] = (worldSlice.spawnKillCounts[spawnId] ?? 0) + 1
    }

    const baseSilver = TIER_BASE_SILVER_REWARD[enemy.spawnSpec.tier] ?? 18
    const silverReward = Math.round(baseSilver * (1 + Math.max(0, enemy.spawnSpec.zoneTierIndex) * 0.5))

    return {
      settled: true,
      packCleared,
      combatExpGained,
      silverReward,
    }
  }
}
