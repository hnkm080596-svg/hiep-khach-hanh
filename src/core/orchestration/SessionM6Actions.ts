// Authoritative M6 ClaimResourcePool (24h), 7 Cao Vo 2.5D Dungeons, JX1 Bestiary,
// and Beggar Intel orchestration actions for SessionCoordinator (Rule A13 pure).

import {
  GOLDEN_WORLD_BOSSES,
  JX1_AURAS_CATALOG,
  WUXIA_DUNGEONS_CATALOG,
} from '../../data/dungeons/wuxiaDungeonsCatalog'
import {
  ASSASSIN_TIER_LOCATORS,
  GOLDEN_WORLD_BOSS_LOCATORS,
  type AssassinTierSpawnLocator,
} from '../../data/enemies/wave6WildernessSpawns'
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
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import {
  getResourcePoolMax,
  spendResourcePool,
  type ResourcePoolsV3State,
} from '../economy/ResourcePoolsV3'
import type { GameKernel } from '../kernel/GameKernel'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { rollUnalignedTanTuScrollsForClaim } from '../dungeon/DungeonArenaRuntime'
import {
  abandonAssassinContract,
  abandonDungeonRun,
  acceptAssassinContract,
  completeAssassinContract,
  completeDungeonRun,
  createDefaultDungeonRewardSlice,
  enterDungeon,
  recordGoldenBossContribution,
  syncDungeonSchedule,
} from '../dungeon/DungeonSystem'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import {
  claimPendingRewardOffer,
  dismissPendingRewardOffer,
  refillClaimPool,
  type CombatStaminaPoolPort,
} from '../reward/ClaimResourcePool'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { ensureM5SlicePresent } from './SessionM5Actions'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'

export type M6ActionCommand =
  | { readonly kind: 'dungeon_enter'; readonly dungeonId: string }
  | { readonly kind: 'dungeon_complete'; readonly dungeonId: string; readonly damageDealt?: number }
  | { readonly kind: 'dungeon_abandon' }
  | { readonly kind: 'reward_claim'; readonly offerId: string; readonly tier: RewardClaimTier }
  | { readonly kind: 'reward_dismiss'; readonly offerId: string }
  | { readonly kind: 'assassin_accept'; readonly zoneTierIndex?: number }
  | { readonly kind: 'assassin_abandon' }
  | { readonly kind: 'assassin_complete' }
  | { readonly kind: 'golden_boss_contribute'; readonly bossId: string; readonly damageDealt: number; readonly skipWeeklyDamageIncrement?: boolean }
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

export function resolveAssassinTierLocator(zoneTierIndex: number): AssassinTierSpawnLocator {
  const safeIdx = Math.max(0, Math.min(ASSASSIN_TIER_LOCATORS.length - 1, Math.trunc(zoneTierIndex)))
  return ASSASSIN_TIER_LOCATORS[safeIdx] ?? ASSASSIN_TIER_LOCATORS[0]!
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

function buildPoolPort(slices: SaveV1SlicesBundle, kernel?: GameKernel): CombatStaminaPoolPort | undefined {
  const maxStamina = getResourcePoolMax('combatStamina', resolveSessionSelfCultivatedStats(slices, kernel).genGu)
  if (kernel?.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    const pools = kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    if (!pools) return undefined
    return {
      combatStamina: pools.combatStamina,
      combatStaminaMax: maxStamina,
      lastRefillAtMs: pools.lastRefillAtMs,
      spend: (amount: number) =>
        kernel.dispatchCommand({
          moduleId: RESOURCE_POOLS_MODULE_ID,
          action: 'spend_pool',
          payload: { poolKey: 'combatStamina', amount },
        }).ok,
    }
  }
  const rp = slices.resourcePools
  if (!rp) return undefined
  return {
    combatStamina: rp.combatStamina,
    combatStaminaMax: maxStamina,
    lastRefillAtMs: rp.lastRefillAtMs,
    spend: (amount: number) => spendResourcePool(rp, 'combatStamina', amount).ok,
  }
}

export function execGetM6Snapshot(
  slices: SaveV1SlicesBundle,
  sectRegistry: MartialSectRegistry,
  nowMs: number,
  kernel?: GameKernel,
): M6UiSnapshot {
  const dungeonSlice = ensureM6SlicePresent(slices, nowMs)
  syncDungeonSchedule(dungeonSlice, nowMs)
  const poolPort = buildPoolPort(slices, kernel)
  if (poolPort) {
    slices.player.staminaMax = poolPort.combatStaminaMax
    slices.player.staminaCurrent = Number(Math.max(0, poolPort.combatStamina).toFixed(4))
    slices.player.staminaLastRefillMs = poolPort.lastRefillAtMs
  } else {
    refillClaimPool(slices.player, nowMs)
  }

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
    goldenWorldBosses: GOLDEN_WORLD_BOSSES.map((boss) => ({
      ...boss,
      zoneId: GOLDEN_WORLD_BOSS_LOCATORS[boss.bossId]?.zoneId ?? boss.zoneId,
    })),
  })
}

function resolveDefaultDungeonDamage(kernel?: GameKernel): number | undefined {
  if (!kernel) return undefined
  const s = assembleKernelUnitStats(kernel)
  const basePower = s.tiLi * 12 + s.neiLi * 12 + s.weaponWeiLi + s.externalDamageFlat
  return Math.max(1_000, Math.round(basePower * (1 + s.allDamageBonusPct)))
}

function execDungeonAction(input: {
  readonly cmd: Extract<M6ActionCommand, { readonly kind: 'dungeon_enter' | 'dungeon_abandon' | 'dungeon_complete' }>
  readonly slices: SaveV1SlicesBundle
  readonly dungeonSlice: DungeonRewardSlice
  readonly nowMs: number
  readonly kernel?: GameKernel
  readonly rng?: () => number
}): M6ActionResult {
  const { cmd, slices, dungeonSlice, nowMs, kernel, rng } = input
  if (cmd.kind === 'dungeon_enter') {
    return enterDungeon({ dungeonId: cmd.dungeonId, playerSlice: slices.player, dungeonSlice, nowMs })
  }
  if (cmd.kind === 'dungeon_abandon') {
    const res = abandonDungeonRun({ dungeonSlice })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.abandonedDungeonId ? { abandonedDungeonId: res.abandonedDungeonId } : undefined,
    }
  }
  const damageDealt = typeof cmd.damageDealt === 'number' ? cmd.damageDealt : resolveDefaultDungeonDamage(kernel)
  const res = completeDungeonRun({ dungeonId: cmd.dungeonId, damageDealt, dungeonSlice, nowMs, ...(rng ? { rng } : {}) })
  return {
    ok: res.ok,
    reason: res.reason,
    details: res.offer ? { offerId: res.offer.offerId } : undefined,
  }
}

function execPoolRefillAction(slices: SaveV1SlicesBundle, nowMs: number, kernel?: GameKernel): M6ActionResult {
  if (kernel?.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    kernel.dispatchCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'sync_claim_refill' })
    const refreshed = kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    if (refreshed) {
      slices.player.staminaMax = getResourcePoolMax(
        'combatStamina',
        resolveSessionSelfCultivatedStats(slices, kernel).genGu,
      )
      slices.player.staminaCurrent = Number(
        Math.max(0, Math.min(slices.player.staminaMax, refreshed.combatStamina)).toFixed(4),
      )
      slices.player.staminaLastRefillMs = refreshed.lastRefillAtMs
      return { ok: true, details: { staminaCurrent: slices.player.staminaCurrent, gained: 0 } }
    }
  }
  const res = refillClaimPool(slices.player, nowMs)
  return { ok: true, details: { ...res } }
}

function tryGrantClaimBonusTanTuScrolls(input: {
  readonly slices: SaveV1SlicesBundle
  readonly dungeonId: string
  readonly tier: 1 | 2 | 3
  readonly kernel?: GameKernel
  readonly rng?: () => number
}): readonly string[] {
  const { slices, dungeonId, tier, kernel, rng } = input
  const ownedScrollIds = kernel?.hasModule(XINFA_MODULE_ID)
    ? (kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.ownedScrollIds ?? [])
    : (slices.xinfaV3?.ownedScrollIds ?? [])
  const rolledScrolls = rollUnalignedTanTuScrollsForClaim({
    dungeonId, tier, ownedScrollIds, ...(rng ? { rng } : {}),
  })
  const granted: string[] = []
  for (const scrollId of rolledScrolls) {
    if (kernel?.hasModule(XINFA_MODULE_ID)) {
      if (kernel.dispatchCommand({
        moduleId: XINFA_MODULE_ID, action: 'impart_scroll', payload: { scrollId },
      }).ok) granted.push(scrollId)
    } else if (slices.xinfaV3 && !slices.xinfaV3.ownedScrollIds.includes(scrollId)) {
      slices.xinfaV3.ownedScrollIds.push(scrollId)
      granted.push(scrollId)
    }
  }
  return granted
}

function execRewardClaimAction(input: {
  readonly slices: SaveV1SlicesBundle
  readonly offerId: string
  readonly tier: 1 | 2 | 3
  readonly nowMs: number
  readonly kernel?: GameKernel
  readonly rng?: () => number
}): M6ActionResult {
  const { slices, offerId, tier, nowMs, kernel, rng } = input
  const { equipment } = ensureM2SlicesPresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const dungeonSlice = ensureM6SlicePresent(slices, nowMs)
  const targetOffer = dungeonSlice.pendingOffers.find((o) => o.offerId === offerId)
  const res = claimPendingRewardOffer({
    offerId,
    tier,
    nowMs,
    playerSlice: slices.player,
    equipmentSlice: equipment,
    economySlice: professionEconomy,
    dungeonSlice,
    wuxiaSlice,
    poolPort: buildPoolPort(slices, kernel),
    fortuneYieldBonusRate: kernel ? assembleKernelUnitStats(kernel).fortuneYieldBonusRate : 0,
    selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
    ...(rng ? { rng } : {}),
  })
  const bonusTanTuScrollIds =
    res.ok && targetOffer?.sourceKind === 'dungeon'
      ? tryGrantClaimBonusTanTuScrolls({ slices, dungeonId: targetOffer.sourceId, tier, kernel, rng })
      : []
  if (res.ok && kernel) syncEquipmentSilverToKernel(kernel, slices)
  return {
    ok: res.ok,
    reason: res.reason,
    details: res.ok
      ? {
          staminaSpent: res.staminaSpent,
          silverCredited: res.silverCredited,
          ...(bonusTanTuScrollIds.length ? { bonusTanTuScrollId: bonusTanTuScrollIds[0], bonusTanTuScrollIds } : {}),
        }
      : undefined,
  }
}

export function execPerformM6Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly cmd: M6ActionCommand
  readonly sectRegistry: MartialSectRegistry
  readonly nowMs: number
  readonly kernel?: GameKernel
  readonly rng?: () => number
}): M6ActionResult {
  const { slices, cmd, nowMs, kernel, rng } = input
  ensureM2SlicesPresent(slices)
  ensureM4SlicesPresent(slices, nowMs)
  ensureM5SlicePresent(slices, nowMs)
  const dungeonSlice = ensureM6SlicePresent(slices, nowMs)

  if (cmd.kind === 'pool_refill') {
    return execPoolRefillAction(slices, nowMs, kernel)
  }
  if (cmd.kind === 'dungeon_enter' || cmd.kind === 'dungeon_abandon' || cmd.kind === 'dungeon_complete') {
    return execDungeonAction({ cmd, slices, dungeonSlice, nowMs, kernel, rng })
  }
  if (cmd.kind === 'reward_claim') {
    return execRewardClaimAction({ slices, offerId: cmd.offerId, tier: cmd.tier, nowMs, kernel, rng })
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
  if (cmd.kind === 'assassin_abandon') {
    const res = abandonAssassinContract({ dungeonSlice, nowMs })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.abandonedContractId ? { abandonedContractId: res.abandonedContractId } : undefined,
    }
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
    skipWeeklyDamageIncrement: cmd.skipWeeklyDamageIncrement,
    ...(rng ? { rng } : {}),
  })
  return {
    ok: res.ok,
    reason: res.reason,
    details: res.offer ? { offerId: res.offer.offerId } : undefined,
  }
}
