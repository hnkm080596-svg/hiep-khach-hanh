// Pure M1 kill settlement for real-time world combat.
// Delegates defeat vitals to EntityVitalsSystem and enforces bounded combatExp.

import type { WorldEnemyTier } from '../contracts/worldRuntime'
import { worldEnemyKills, type WorldSlice } from '../contracts/saveSlices'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { WorldEnemyActor } from './WorldCombatEnemyAi'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import { GOLDEN_WORLD_BOSSES_BY_ID } from '../../data/dungeons/wuxiaDungeonsCatalog'

const TIER_BASE_SILVER_REWARD: Readonly<Record<WorldEnemyTier, number>> = {
  normal: 18,
  elite: 45,
  leader: 90,
  boss: 180,
}

/** Cost per rewarded open-world kill. Golden bosses already settle via paid reward offers. */
function getWorldKillStaminaCost(enemy: WorldEnemyActor): number {
  if (GOLDEN_WORLD_BOSSES_BY_ID.has(enemy.spawnSpec.templateId)) return 0
  const zone = Math.max(0, Math.min(3, enemy.spawnSpec.zoneTierIndex))
  const base = [6, 10, 16, 24][zone] ?? 6
  const multiplier = { normal: 1, elite: 2.5, leader: 4, boss: 6 }[enemy.spawnSpec.tier]
  return Math.round(base * multiplier)
}

export interface WorldKillSettlementOutcome {
  readonly settled: boolean
  readonly packCleared: boolean
  readonly combatExpGained: number
  readonly silverReward: number
  readonly staminaSpent?: number
  readonly rewarded?: boolean
  readonly rewardReason?: 'insufficient_stamina' | 'claim_offer'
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
    readonly fortuneYieldBonusRate?: number
    readonly playerRealmId?: RealmId
    readonly spendStamina?: (amount: number) => boolean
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

    const safeBaseExp = Number.isFinite(baseExpReward) ? Math.max(0, baseExpReward) : 0
    const cost = getWorldKillStaminaCost(enemy)
    // Do not double-charge named world bosses: their earned chest is paid at claim.
    const rewarded = !input.spendStamina || (cost > 0 && input.spendStamina(cost))
    const gap = input.playerRealmId ? Math.max(0, getRealmTierIndex(input.playerRealmId) - enemy.spawnSpec.zoneTierIndex) : 0
    const realmYield = gap >= 3 ? 0.25 : gap === 2 ? 0.5 : 1
    const combatExpGained = rewarded ? Math.round(safeBaseExp * realmYield) : 0

    worldSlice.enemyKillsTotal = worldEnemyKills(worldSlice) + 1
    let packCleared = false
    const spawnId = enemy.spawnSpec.spawnId
    if (remainingAliveInSpawn <= 0 && !this.settledSpawnIds.has(spawnId)) {
      this.settledSpawnIds.add(spawnId)
      packCleared = true
      worldSlice.defeatedSpawns[spawnId] = nowMs + Math.max(1000, enemy.spawnSpec.respawnMs)
      worldSlice.spawnKillCounts[spawnId] = (worldSlice.spawnKillCounts[spawnId] ?? 0) + 1
    }

    const baseSilver = TIER_BASE_SILVER_REWARD[enemy.spawnSpec.tier] ?? 18
    const fortuneMult = 1 + Math.max(0, Math.min(1, Number.isFinite(input.fortuneYieldBonusRate) ? (input.fortuneYieldBonusRate ?? 0) : 0))
    const silverReward = rewarded ? Math.round((enemy.silverReward ?? baseSilver * (1 + Math.max(0, enemy.spawnSpec.zoneTierIndex) * 0.5)) * fortuneMult * realmYield) : 0

    return {
      settled: true,
      packCleared,
      combatExpGained,
      silverReward,
      staminaSpent: input.spendStamina && rewarded ? cost : 0,
      rewarded,
      ...(!rewarded ? { rewardReason: cost === 0 ? 'claim_offer' : 'insufficient_stamina' } : {}),
    }
  }
}
