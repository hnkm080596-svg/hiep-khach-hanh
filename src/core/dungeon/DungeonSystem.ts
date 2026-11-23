// Authoritative Cao Vo 2.5D Dungeon Runner, Assassin Contracts (3/UTC-day), and Golden World
// Boss contribution reward emitter. Zero daily dungeon caps, zero sweep, zero Stamina on entry.

import {
  GOLDEN_WORLD_BOSSES_BY_ID,
  WUXIA_DUNGEONS_BY_ID,
  resolveRealmIdFromZoneTier,
} from '../../data/dungeons/wuxiaDungeonsCatalog'
import {
  ASSASSIN_CONTRACT_DAILY_CAP,
  type AssassinContractState,
  type DungeonRewardSlice,
  type PendingBattleRewardOffer,
} from '../contracts/dungeonReward'
import type { PlayerSlice } from '../contracts/saveSlices'
import { getUtcDayBucket } from '../economy/SilverLedger'
import { getRealmTierIndex } from '../foundation/realm'
import { utcWeekBucket } from '../idle/GameClock'
import { createPendingRewardOffer, pruneExpiredOffers } from '../reward/ClaimResourcePool'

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
  if (slice.dailyAssassinUtcDayBucket !== dayBucket) {
    slice.dailyAssassinUtcDayBucket = dayBucket
    slice.dailyAssassinContractsUsed = 0
  }
  const weekBucket = Math.max(0, utcWeekBucket(Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0))
  if (slice.weeklyDamageUtcWeekBucket !== weekBucket) {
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
}): { readonly ok: boolean; readonly reason?: 'unknown_dungeon' | 'realm_too_low' } {
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }
  if (getRealmTierIndex(input.playerSlice.realmId) < getRealmTierIndex(dungeon.minRealmId)) {
    return { ok: false, reason: 'realm_too_low' }
  }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  input.dungeonSlice.activeDungeonId = dungeon.dungeonId
  return { ok: true }
}

export function completeDungeonRun(input: {
  readonly dungeonId: string
  readonly damageDealt?: number
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: 'unknown_dungeon'; readonly offer?: PendingBattleRewardOffer } {
  const dungeon = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  if (!dungeon) return { ok: false, reason: 'unknown_dungeon' }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)

  input.dungeonSlice.dungeonClearCounts[dungeon.dungeonId] =
    (input.dungeonSlice.dungeonClearCounts[dungeon.dungeonId] ?? 0) + 1
  if (input.dungeonSlice.activeDungeonId === dungeon.dungeonId) {
    input.dungeonSlice.activeDungeonId = null
  }
  if (dungeon.isWeeklyRanked) {
    const safeDmg =
      typeof input.damageDealt === 'number' && Number.isFinite(input.damageDealt) && input.damageDealt > 0
        ? Math.round(input.damageDealt)
        : 1_000
    input.dungeonSlice.weeklyWorldBossDamage += safeDmg
  }

  const offer = createPendingRewardOffer({
    slice: input.dungeonSlice,
    sourceKind: 'dungeon',
    sourceId: dungeon.dungeonId,
    titleKey: dungeon.nameKey,
    baseStaminaCost: dungeon.baseStaminaCost,
    zoneTierIndex: dungeon.zoneTierIndex,
    rewards: dungeon.rewards,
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

export function completeAssassinContract(input: {
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: 'no_active_contract'; readonly offer?: PendingBattleRewardOffer } {
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  const active = input.dungeonSlice.activeAssassinContract
  if (!active) return { ok: false, reason: 'no_active_contract' }
  input.dungeonSlice.activeAssassinContract = null

  const tier = active.zoneTierIndex
  const gemCycle = ['pha_quan', 'tinh_nhan', 'huyet_phach', 'tat_anh'] as const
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
      },
      gemIds: [gemCycle[tier % gemCycle.length]!],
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
}): { readonly ok: boolean; readonly reason?: 'unknown_golden_boss' | 'invalid_damage'; readonly offer?: PendingBattleRewardOffer } {
  const boss = GOLDEN_WORLD_BOSSES_BY_ID.get(input.bossId)
  if (!boss) return { ok: false, reason: 'unknown_golden_boss' }
  if (!Number.isFinite(input.damageDealt) || input.damageDealt <= 0) {
    return { ok: false, reason: 'invalid_damage' }
  }
  syncDungeonSchedule(input.dungeonSlice, input.nowMs)
  input.dungeonSlice.weeklyWorldBossDamage += Math.round(input.damageDealt)
  // Resolve host realm from boss tier dynamically (never hardcoded mortal).
  const hostRealmId = resolveRealmIdFromZoneTier(boss.zoneTierIndex)
  void hostRealmId

  const offer = createPendingRewardOffer({
    slice: input.dungeonSlice,
    sourceKind: 'golden_world_boss',
    sourceId: boss.bossId,
    titleKey: boss.nameKey,
    baseStaminaCost: boss.baseStaminaCost,
    zoneTierIndex: boss.zoneTierIndex,
    rewards: boss.rewards,
    nowMs: input.nowMs,
  })
  return { ok: true, offer }
}
