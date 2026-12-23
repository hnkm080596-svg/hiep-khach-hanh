// Unit tests for DungeonPolicyV3 (min(player, host) reward cap, Solo 1.0x HP zero NPC follow,
// Co-op +65%/human HP & >= 5% contribution anti-AFK guard, leaderboard human-only damage).

import { describe, expect, it } from 'vitest'
import { GOLDEN_WORLD_BOSSES, WUXIA_DUNGEONS_CATALOG } from '../../data/dungeons/wuxiaDungeonsCatalog'
import { WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import { computeDailySilverCapFromLucCanSum } from '../contracts/professionEconomy'
import { createDefaultSilverLedger, creditSilver } from '../economy/SilverLedger'
import { createDefaultEquipmentSlice } from '../equipment/EquipmentSystem'
import {
  computeDungeonBossHpMultiplier,
  computeWeeklyLeaderboardDamage,
  evaluateCoopRewardEligibility,
  isEligibleForCoopDungeonChest,
} from './DungeonPolicyV3'
import {
  acceptAssassinContract,
  completeAssassinContract,
  createDefaultDungeonRewardSlice,
  syncDungeonSchedule,
} from './DungeonSystem'

describe('DungeonPolicyV3 (Co-op Contribution/Clear, Solo 1.0x HP & Anti-AFK, Phuong An 2)', () => {
  it('gates Co-op chest rewards on clear progression + >= 5% contribution instead of realm clamping', () => {
    expect(evaluateCoopRewardEligibility({ contributionRatio: 0.049, cleared: true })).toEqual({
      eligible: false,
      reason: 'coop_contribution_too_low',
    })
    expect(evaluateCoopRewardEligibility({ contributionRatio: 0.5, cleared: false })).toEqual({
      eligible: false,
      reason: 'coop_not_cleared',
    })
    expect(evaluateCoopRewardEligibility({ contributionRatio: 0.05, cleared: true })).toEqual({
      eligible: true,
    })
  })

  it('keeps Solo Boss HP at 1.0x, scales Co-op +65%/extra human, and enforces 5% anti-AFK', () => {
    expect(computeDungeonBossHpMultiplier({ worldMode: 'solo', humanPlayerCount: 1 })).toBe(1.0)
    expect(computeDungeonBossHpMultiplier({ worldMode: 'coop_instance', humanPlayerCount: 2 })).toBe(1.65)
    expect(computeDungeonBossHpMultiplier({ worldMode: 'coop_instance', humanPlayerCount: 3 })).toBe(2.3)

    expect(isEligibleForCoopDungeonChest(0.049)).toBe(false)
    expect(isEligibleForCoopDungeonChest(0.05)).toBe(true)
    expect(computeWeeklyLeaderboardDamage(42_500.4)).toBe(42_500)
  })

  it('zeroes locked outfitTokens/cosmeticSilk across dungeons, bosses, assassin contracts, and quests (#5)', () => {
    for (const dungeon of WUXIA_DUNGEONS_CATALOG) {
      expect(dungeon.rewards.outfitTokens, `${dungeon.dungeonId} outfitTokens`).toBe(0)
      expect(dungeon.rewards.silver).toBeGreaterThan(0)
      expect(dungeon.rewards.combatExp).toBeGreaterThan(0)
    }
    for (const boss of GOLDEN_WORLD_BOSSES) {
      expect(boss.rewards.outfitTokens, `${boss.bossId} outfitTokens`).toBe(0)
      expect(boss.rewards.silver).toBeGreaterThan(0)
      expect(boss.rewards.combatExp).toBeGreaterThan(0)
    }
    const dungeonSlice = createDefaultDungeonRewardSlice(1_000)
    expect(acceptAssassinContract({ dungeonSlice, zoneTierIndex: 2, nowMs: 1_000 }).ok).toBe(true)
    const contractDone = completeAssassinContract({ dungeonSlice, nowMs: 2_000 })
    expect(contractDone.ok).toBe(true)
    expect(contractDone.offer?.rewards.outfitTokens).toBe(0)

    for (const quest of WUXIA_QUEST_CATALOG) {
      expect(quest.rewards.outfitTokens ?? 0, `${quest.questId} outfitTokens`).toBe(0)
      expect(quest.rewards.cosmeticSilk ?? 0, `${quest.questId} cosmeticSilk`).toBe(0)
      for (const branch of quest.branches ?? []) {
        expect(branch.rewards.outfitTokens ?? 0, `${quest.questId}:${branch.branchId} outfitTokens`).toBe(0)
        expect(branch.rewards.cosmeticSilk ?? 0, `${quest.questId}:${branch.branchId} cosmeticSilk`).toBe(0)
      }
    }
  })

  it('keeps SilverLedger daily PvE cap scaling smoothly by self-cultivated Luc Can sum with FIFO escrow', () => {
    const eq = createDefaultEquipmentSlice(0)
    const ledger = createDefaultSilverLedger(0)
    const starterCap = computeDailySilverCapFromLucCanSum(10)
    expect(starterCap).toBe(550)
    expect(computeDailySilverCapFromLucCanSum(900)).toBeGreaterThan(starterCap)
    expect(computeDailySilverCapFromLucCanSum(1_800)).toBe(6_000)

    const pveRes = creditSilver(eq, ledger, 700, 'combat', 10, 5_000)
    expect(pveRes.credited).toBe(550)
    expect(pveRes.escrowedAmount).toBe(150)
    expect(pveRes.bypassedDailyCap).toBe(false)
    expect(eq.silver).toBe(550)

    const exemptRes = creditSilver(eq, ledger, 120, 'quest', 10, 5_500, { bypassDailyCap: true })
    expect(exemptRes.credited).toBe(120)
    expect(exemptRes.bypassedDailyCap).toBe(true)
    expect(ledger.dailyGeneralEarned).toBe(550)
    expect(eq.silver).toBe(670)

    const marketRes = creditSilver(eq, ledger, 500, 'market_sale', 10, 6_000)
    expect(marketRes.credited).toBe(500)
    expect(marketRes.bypassedDailyCap).toBe(true)
    expect(eq.silver).toBe(1_170)
  })

  it('preserves active assassin contract across UTC midnight rollover and resists local clock rollback', () => {
    const day10LateMs = 10 * 86_400_000 + 86_300_000
    const day11EarlyMs = 11 * 86_400_000 + 30_000
    const slice = createDefaultDungeonRewardSlice(day10LateMs)

    const accepted = acceptAssassinContract({ dungeonSlice: slice, zoneTierIndex: 1, nowMs: day10LateMs })
    expect(accepted.ok).toBe(true)
    expect(slice.dailyAssassinContractsUsed).toBe(1)
    expect(slice.activeAssassinContract?.contractId).toBe(accepted.contract?.contractId)

    // Crossing 00:00 UTC resets the daily new-contract quota to 0 WITHOUT wiping the in-progress hunt.
    syncDungeonSchedule(slice, day11EarlyMs)
    expect(slice.dailyAssassinContractsUsed).toBe(0)
    expect(slice.activeAssassinContract?.contractId).toBe(accepted.contract?.contractId)

    // Rolling the local clock backward does NOT reset dailyAssassinContractsUsed or weeklyWorldBossDamage.
    slice.weeklyWorldBossDamage = 18_500
    const done = completeAssassinContract({ dungeonSlice: slice, nowMs: day11EarlyMs + 5_000 })
    expect(done.ok).toBe(true)
    expect(acceptAssassinContract({ dungeonSlice: slice, zoneTierIndex: 1, nowMs: day11EarlyMs + 6_000 }).ok).toBe(true)
    expect(slice.dailyAssassinContractsUsed).toBe(1)
    syncDungeonSchedule(slice, day10LateMs - 7 * 86_400_000)
    expect(slice.dailyAssassinContractsUsed).toBe(1)
    expect(slice.weeklyWorldBossDamage).toBe(18_500)
  })
})
