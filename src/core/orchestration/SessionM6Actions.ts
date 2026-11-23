// Authoritative M6 ClaimResourcePool (24h), 7 Cao Vo 2.5D Dungeons, JX1 Bestiary,
// and Beggar Intel orchestration actions for SessionCoordinator (Rule A13 pure).

import {
  GOLDEN_WORLD_BOSSES,
  JX1_AURAS_CATALOG,
  WUXIA_DUNGEONS_CATALOG,
} from '../../data/dungeons/wuxiaDungeonsCatalog'
import {
  ASSASSIN_CONTRACT_DAILY_CAP,
  MOB_TIER_KINDS,
  type DungeonDef,
  type DungeonRewardSlice,
  type GoldenWorldBossDef,
  type Jx1AuraDef,
  type MobTierKind,
  type RewardClaimTier,
} from '../contracts/dungeonReward'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import {
  acceptAssassinContract,
  completeAssassinContract,
  completeDungeonRun,
  createDefaultDungeonRewardSlice,
  enterDungeon,
  recordGoldenBossContribution,
  syncDungeonSchedule,
} from '../dungeon/DungeonSystem'
import {
  claimPendingRewardOffer,
  dismissPendingRewardOffer,
  refillClaimPool,
} from '../reward/ClaimResourcePool'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'

export type M6ActionCommand =
  | { readonly kind: 'dungeon_enter'; readonly dungeonId: string }
  | { readonly kind: 'dungeon_complete'; readonly dungeonId: string; readonly damageDealt?: number }
  | { readonly kind: 'reward_claim'; readonly offerId: string; readonly tier: RewardClaimTier }
  | { readonly kind: 'reward_dismiss'; readonly offerId: string }
  | { readonly kind: 'assassin_accept'; readonly zoneTierIndex?: number }
  | { readonly kind: 'assassin_complete' }
  | { readonly kind: 'golden_boss_contribute'; readonly bossId: string; readonly damageDealt: number }
  | { readonly kind: 'pool_refill' }

export interface M6UiSnapshot {
  readonly staminaCurrent: number
  readonly staminaMax: number
  readonly staminaLastRefillMs: number
  readonly dungeonReward: DungeonRewardSlice
  readonly dailyAssassinCap: number
  readonly canAccessBeggarIntel: boolean
  readonly dungeons: readonly DungeonDef[]
  readonly jx1Auras: readonly Jx1AuraDef[]
  readonly mobTiers: readonly MobTierKind[]
  readonly goldenWorldBosses: readonly GoldenWorldBossDef[]
}

export interface M6ActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly details?: Record<string, unknown>
}

export function ensureM6SlicePresent(slices: SaveV1SlicesBundle, nowMs = 0): DungeonRewardSlice {
  if (!slices.dungeonReward) slices.dungeonReward = createDefaultDungeonRewardSlice(nowMs)
  return slices.dungeonReward
}

function evaluateCanAccessBeggarIntel(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
): boolean {
  const sect = ensureSectSlicePresent(slices)
  if (!sect.activeSectId) return false
  const mod = sectRegistry.get(sect.activeSectId)
  const hook = mod?.ports.marketIntelHook?.canAccessShardIntelFeed
  if (!hook) return false
  return Boolean(hook(sect.sectStateById[sect.activeSectId] ?? {}))
}

export function execGetM6Snapshot(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  nowMs: number,
): M6UiSnapshot {
  const dungeonSlice = ensureM6SlicePresent(slices, nowMs)
  syncDungeonSchedule(dungeonSlice, nowMs)
  refillClaimPool(slices.player, nowMs)

  return structuredClone({
    staminaCurrent: slices.player.staminaCurrent,
    staminaMax: slices.player.staminaMax,
    staminaLastRefillMs: slices.player.staminaLastRefillMs,
    dungeonReward: dungeonSlice,
    dailyAssassinCap: ASSASSIN_CONTRACT_DAILY_CAP,
    canAccessBeggarIntel: evaluateCanAccessBeggarIntel(slices, sectRegistry),
    dungeons: WUXIA_DUNGEONS_CATALOG,
    jx1Auras: JX1_AURAS_CATALOG,
    mobTiers: MOB_TIER_KINDS,
    goldenWorldBosses: GOLDEN_WORLD_BOSSES,
  })
}

export function execPerformM6Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly cmd: M6ActionCommand
  readonly sectRegistry: MartialSectRegistry
  readonly nowMs: number
}): M6ActionResult {
  const { slices, cmd, nowMs } = input
  const { equipment } = ensureM2SlicesPresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const dungeonSlice = ensureM6SlicePresent(slices, nowMs)

  if (cmd.kind === 'pool_refill') {
    const res = refillClaimPool(slices.player, nowMs)
    return { ok: true, details: { ...res } }
  }
  if (cmd.kind === 'dungeon_enter') {
    return enterDungeon({ dungeonId: cmd.dungeonId, playerSlice: slices.player, dungeonSlice, nowMs })
  }
  if (cmd.kind === 'dungeon_complete') {
    const res = completeDungeonRun({
      dungeonId: cmd.dungeonId,
      damageDealt: cmd.damageDealt,
      dungeonSlice,
      nowMs,
    })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.offer ? { offerId: res.offer.offerId } : undefined,
    }
  }
  if (cmd.kind === 'reward_claim') {
    const res = claimPendingRewardOffer({
      offerId: cmd.offerId,
      tier: cmd.tier,
      nowMs,
      playerSlice: slices.player,
      equipmentSlice: equipment,
      economySlice: professionEconomy,
      dungeonSlice,
      wuxiaSlice,
    })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.ok ? { staminaSpent: res.staminaSpent, silverCredited: res.silverCredited } : undefined,
    }
  }
  if (cmd.kind === 'reward_dismiss') {
    return dismissPendingRewardOffer(dungeonSlice, cmd.offerId)
  }
  if (cmd.kind === 'assassin_accept') {
    return acceptAssassinContract({
      dungeonSlice,
      zoneTierIndex: cmd.zoneTierIndex ?? 0,
      nowMs,
    })
  }
  if (cmd.kind === 'assassin_complete') {
    const res = completeAssassinContract({ dungeonSlice, nowMs })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.offer ? { offerId: res.offer.offerId } : undefined,
    }
  }
  const res = recordGoldenBossContribution({
    bossId: cmd.bossId,
    damageDealt: cmd.damageDealt,
    dungeonSlice,
    nowMs,
  })
  return {
    ok: res.ok,
    reason: res.reason,
    details: res.offer ? { offerId: res.offer.offerId } : undefined,
  }
}
