// Authoritative Cao Vo 2.5D Dungeon Runner, Assassin Contracts (3/UTC-day), and Golden World
// Boss contribution reward emitter. Zero daily dungeon caps, zero sweep, zero Stamina on entry.

import {
  GOLDEN_WORLD_BOSSES_BY_ID,
  WUXIA_DUNGEONS_BY_ID,
} from '../../data/dungeons/wuxiaDungeonsCatalog'
import {
  ASSASSIN_CONTRACT_DAILY_CAP,
  type AssassinContractState,
  type DungeonRewardSlice,
  type PendingBattleRewardOffer,
} from '../contracts/dungeonReward'
import type { PlayerSlice } from '../contracts/saveSlices'
import { getUtcDayBucket } from '../economy/SilverLedger'
import type { RealmId } from '../foundation/realm'
import { utcWeekBucket } from '../idle/GameClock'
import { createPendingRewardOffer, pruneExpiredOffers } from '../reward/ClaimResourcePool'
import {
  computeWeeklyLeaderboardDamage,
  isEligibleForCoopDungeonChest,
} from './DungeonPolicyV3'

export function createDefaultDungeonRewardSlice(nowMs = 0): DungeonRewardSlice {
  return {
    activeDungeonId: null,
    pendingOffers: [],
    dungeonClearCounts: {},
    weeklyWorldBossDamage: 0,
    weeklyDamageUtcWeekBucket: Math.max(0, utcWeekBucket(Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0)),
    dailyAssassinContractsUsed: 0,
    dailyAssassinUtcDayBucket: getUtcDayBucket(nowMs),
    activeAssassinContract: null,
    offerSeqCounter: 0,
  }
}

export function syncDungeonSchedule(slice: DungeonRewardSlice, nowMs: number): void {
  const dayBucket = getUtcDayBucket(nowMs)
  // Monotonic forward-only rollover preserves in-progress assassin contracts across UTC midnight
  // while blocking local clock-rollback quota resets.
  if (dayBucket > slice.dailyAssassinUtcDayBucket) {
    slice.dailyAssassinUtcDayBucket = dayBucket
    slice.dailyAssassinContractsUsed = 0
  }
  const weekBucket = Math.max(0, utcWeekBucket(Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0))
  if (weekBucket > slice.weeklyDamageUtcWeekBucket) {
    slice.weeklyDamageUtcWeekBucket = weekBucket
    slice.weeklyWorldBossDamage = 0
  }
  pruneExpiredOffers(slice, nowMs)
}

export function enterDungeon(input: {
  readonly dungeonId: string
  readonly playerSlice: PlayerSlice
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: 'unknown_dungeon' } {
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  input.dungeonSlice.activeDungeonId = dungeon.dungeonId
  return { ok: true }
}

export function abandonDungeonRun(input: {
  readonly dungeonSlice: DungeonRewardSlice
}): { readonly ok: boolean; readonly reason?: 'no_active_dungeon'; readonly abandonedDungeonId?: string } {
  const activeId = input.dungeonSlice.activeDungeonId
  if (!activeId) return { ok: false, reason: 'no_active_dungeon' }
  input.dungeonSlice.activeDungeonId = null
  return { ok: true, abandonedDungeonId: activeId }
}

export function completeDungeonRun(input: {
  readonly dungeonId: string
  readonly damageDealt?: number
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
  readonly playerRealmId?: RealmId
  readonly hostRealmId?: RealmId
  readonly isCoop?: boolean
  readonly bossMaxHp?: number
  readonly rng?: () => number
}): {
  readonly ok: boolean
  readonly reason?: 'unknown_dungeon' | 'coop_contribution_too_low'
  readonly offer?: PendingBattleRewardOffer
} {
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)

  if (input.isCoop && typeof input.bossMaxHp === 'number' && input.bossMaxHp > 0) {
    const ratio = (input.damageDealt ?? 0) / input.bossMaxHp
    if (!isEligibleForCoopDungeonChest(ratio)) {
      return { ok: false, reason: 'coop_contribution_too_low' }
    }
  }

  input.dungeonSlice.dungeonClearCounts[dungeon.dungeonId] =
    (input.dungeonSlice.dungeonClearCounts[dungeon.dungeonId] ?? 0) + 1
  if (input.dungeonSlice.activeDungeonId === dungeon.dungeonId) {
    input.dungeonSlice.activeDungeonId = null
  }
  if (dungeon.isWeeklyRanked) {
    const playerDmg = computeWeeklyLeaderboardDamage(
      typeof input.damageDealt === 'number' ? input.damageDealt : 1_000,
    )
    input.dungeonSlice.weeklyWorldBossDamage = Math.max(input.dungeonSlice.weeklyWorldBossDamage, playerDmg)
  }

  const effectiveTier = dungeon.zoneTierIndex
  const rng = input.rng ?? Math.random
  const rolledMaterials: Record<string, number> = { ...dungeon.rewards.materials }
  for (const drop of dungeon.rareDrops ?? []) {
    const raw = rng()
    const unit = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.5
    if (unit < drop.chance) {
      const span = Math.max(1, drop.maxQty - drop.minQty + 1)
      const qRaw = rng()
      const qUnit = Number.isFinite(qRaw) ? Math.max(0, Math.min(0.999999, qRaw)) : 0
      const qty = drop.minQty + Math.floor(qUnit * span)
      rolledMaterials[drop.materialId] = (rolledMaterials[drop.materialId] ?? 0) + qty
    }
  }

  const offer = createPendingRewardOffer({
    slice: input.dungeonSlice,
    sourceKind: 'dungeon',
    sourceId: dungeon.dungeonId,
    titleKey: dungeon.nameKey,
    baseStaminaCost: dungeon.baseStaminaCost,
    zoneTierIndex: effectiveTier,
    rewards: {
      ...dungeon.rewards,
      materials: rolledMaterials,
    },
    nowMs: input.nowMs,
  })
  return { ok: true, offer }
}

export function acceptAssassinContract(input: {
  readonly dungeonSlice: DungeonRewardSlice
  readonly zoneTierIndex: number
  readonly nowMs: number
}): {
  readonly ok: boolean
  readonly reason?: 'contract_already_active' | 'daily_assassin_cap_reached'
  readonly contract?: AssassinContractState
} {
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  if (input.dungeonSlice.activeAssassinContract) {
    return { ok: false, reason: 'contract_already_active' }
  }
  if (input.dungeonSlice.dailyAssassinContractsUsed >= ASSASSIN_CONTRACT_DAILY_CAP) {
    return { ok: false, reason: 'daily_assassin_cap_reached' }
  }
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  const tier = Math.max(0, Math.min(3, Math.trunc(input.zoneTierIndex)))
  input.dungeonSlice.dailyAssassinContractsUsed += 1
  const contract: AssassinContractState = {
    contractId: `assassin_${input.dungeonSlice.dailyAssassinUtcDayBucket}_${input.dungeonSlice.dailyAssassinContractsUsed}`,
    targetNameKey: `bestiary.assassin.tier_${tier}`,
    zoneTierIndex: tier,
    acceptedAtMs: safeNow,
  }
  input.dungeonSlice.activeAssassinContract = contract
  return { ok: true, contract }
}

export function abandonAssassinContract(input: {
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: 'no_active_contract'; readonly abandonedContractId?: string } {
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  const active = input.dungeonSlice.activeAssassinContract
  if (!active) return { ok: false, reason: 'no_active_contract' }
  input.dungeonSlice.activeAssassinContract = null
  return { ok: true, abandonedContractId: active.contractId }
}

export function completeAssassinContract(input: {
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: 'no_active_contract'; readonly offer?: PendingBattleRewardOffer } {
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  const active = input.dungeonSlice.activeAssassinContract
  if (!active) return { ok: false, reason: 'no_active_contract' }
  input.dungeonSlice.activeAssassinContract = null

  const tier = active.zoneTierIndex
  const mineralCycle = ['huyen_thiet_khoang', 'van_thiet_sa', 'xich_viem_dong', 'thanh_ngoc_tuy'] as const
  const bonusMineral = mineralCycle[tier % mineralCycle.length]!
  const offer = createPendingRewardOffer({
    slice: input.dungeonSlice,
    sourceKind: 'assassin_boss',
    sourceId: active.contractId,
    titleKey: active.targetNameKey,
    baseStaminaCost: 50 + tier * 15,
    zoneTierIndex: tier,
    rewards: {
      silver: 110 + tier * 50,
      combatExp: 180 + tier * 90,
      outfitTokens: 0,
      materials: {
        doan_bao_thach: 2 + tier,
        tinh_luyen_thiet: 3 + tier * 2,
        [bonusMineral]: 1,
      },
    },
    nowMs: input.nowMs,
  })
  return { ok: true, offer }
}

export function recordGoldenBossContribution(input: {
  readonly bossId: string
  readonly damageDealt: number
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
  readonly playerRealmId?: RealmId
  readonly isCoop?: boolean
  readonly bossMaxHp?: number
  readonly skipWeeklyDamageIncrement?: boolean
  readonly rng?: () => number
}): {
  readonly ok: boolean
  readonly reason?: 'unknown_golden_boss' | 'invalid_damage' | 'coop_contribution_too_low'
  readonly offer?: PendingBattleRewardOffer
} {
  const boss = GOLDEN_WORLD_BOSSES_BY_ID.get(input.bossId)
  if (!boss) return { ok: false, reason: 'unknown_golden_boss' }
  const leaderboardDamage = computeWeeklyLeaderboardDamage(input.damageDealt)
  if (leaderboardDamage <= 0) {
    return { ok: false, reason: 'invalid_damage' }
  }
  if (input.isCoop && typeof input.bossMaxHp === 'number' && input.bossMaxHp > 0) {
    if (!isEligibleForCoopDungeonChest(input.damageDealt / input.bossMaxHp)) {
      return { ok: false, reason: 'coop_contribution_too_low' }
    }
  }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  if (!input.skipWeeklyDamageIncrement) {
    input.dungeonSlice.weeklyWorldBossDamage = Math.max(
      input.dungeonSlice.weeklyWorldBossDamage,
      leaderboardDamage,
    )
  }
  const effectiveTier = boss.zoneTierIndex
  const rng = input.rng ?? Math.random
  const rolledMaterials: Record<string, number> = { ...boss.rewards.materials }
  for (const drop of boss.rareDrops ?? []) {
    const raw = rng()
    const unit = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.5
    if (unit < drop.chance) {
      const span = Math.max(1, drop.maxQty - drop.minQty + 1)
      const qRaw = rng()
      const qUnit = Number.isFinite(qRaw) ? Math.max(0, Math.min(0.999999, qRaw)) : 0
      const qty = drop.minQty + Math.floor(qUnit * span)
      rolledMaterials[drop.materialId] = (rolledMaterials[drop.materialId] ?? 0) + qty
    }
  }

  const offer = createPendingRewardOffer({
    slice: input.dungeonSlice,
    sourceKind: 'golden_world_boss',
    sourceId: boss.bossId,
    titleKey: boss.nameKey,
    baseStaminaCost: boss.baseStaminaCost,
    zoneTierIndex: effectiveTier,
    rewards: {
      ...boss.rewards,
      materials: rolledMaterials,
    },
    nowMs: input.nowMs,
  })
  return { ok: true, offer }
}
