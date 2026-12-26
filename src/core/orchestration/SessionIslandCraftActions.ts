// Dedicated orchestration helper for Du Tien Dao Tuu Phuong (wine brewing),
// Cau Ca (fishing gathering), Vuon Duoc Match-2 (herb/poison/crop_silk), and Khai Khoang Match-3 (mining).
// Keeps SessionCoordinator untouched while enforcing strict 6 Six Arts (0 EXP on gathering minigames).

import type { AlchemyPoisonRecipeDef } from '../../data/professions/alchemyPoisonRecipes'
import {
  ISLAND_FISH_BY_ID,
  ISLAND_FISHING_HOAT_LUC_COST,
  rollIslandFishCatch,
  WUXIA_VEGETARIAN_RECIPES_BY_ID,
  WUXIA_VEGETARIAN_RECIPES_BY_OUTPUT_ID,
  WUXIA_WINE_RECIPES_BY_ID,
  type IslandFishDef,
  type IslandFishingMinigameGrade,
  type WuxiaVegetarianDishRecipeDef,
} from '../../data/professions/wineFishSilkCatalog'
import {
  getFishingDockById,
  getFishingDockRemainingCooldownSec,
  rollSpiritShoalRespawnMs,
  type WorldFishingDockDef,
} from '../../data/world/fishingDockCatalog'
import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import {
  computeDailySilverCapFromLucCanSum,
  ISLAND_FISHING_DAILY_SILVER_SUBCAP_RATIO,
} from '../contracts/professionEconomy'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { creditSilver, settlePendingSilverEscrow } from '../economy/SilverLedger'
import {
  computeCraftGradeExpMultiplier,
  normalizeCraftBatchSize,
  normalizeCraftMinigameGrade,
  resolveConsumableBatchOutputQty,
} from '../homestead/CraftMinigameGradePolicy'
import { rollCanhNongRewards, type CanhNongGrade, type CanhNongPoolId } from '../homestead/CanhNongSickleEngine'
import {
  FARM_MINIGAME_HOAT_LUC_COST,
  GARDEN_MINIGAME_HOAT_LUC_COST,
  MINING_MINIGAME_HOAT_LUC_COST,
  type SixArtsHomesteadState,
} from '../homestead/HomesteadSystem'
import { rollKhaiKhoangRewards, type KhaiKhoangGrade } from '../homestead/KhaiKhoangMatch3Engine'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { rollVuonDuocRewards, type VuonDuocGrade, type VuonDuocPoolId } from '../homestead/VuonDuocMatch2Engine'
import {
  isProtectedStoryTreeId,
  resolveWoodcutYieldByGrade,
  rollWoodcutYieldQty,
  WORLD_WOODCUT_HOAT_LUC_COST,
  type WorldWoodcutGrade,
} from '../homestead/WorldWoodcutEngine'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommand, KernelCommandResult } from '../kernel/GameModule'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { creditMaterialWithStorageGuard, decrementMaterialClean } from '../equipment/InventoryBagCatalog'
import { applyConsumableSideEffects } from './SessionConsumableEffects'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export interface IslandCraftActionContext {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly combatRuntime: WorldCombatRuntime
  readonly inCombat: boolean
  readonly nowMs: number
  readonly rng: () => number
  readonly sectRegistry?: MartialSectRegistry
}

let cachedDefaultSectRegistry: MartialSectRegistry | null = null

function resolveIslandSectRegistry(ctx: IslandCraftActionContext): MartialSectRegistry {
  if (ctx.sectRegistry) return ctx.sectRegistry
  if (!cachedDefaultSectRegistry) {
    cachedDefaultSectRegistry = createDefaultMartialSectRegistry()
  }
  return cachedDefaultSectRegistry
}

function readPlayerFuYuan(ctx: IslandCraftActionContext): number {
  return ctx.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)?.layer0BaseStats.fuYuan ?? 0
}

function spendActivityEnergy(kernel: GameKernel, amount: number): KernelCommandResult {
  if (!kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) return { ok: true }
  const pools = kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  if (pools && pools.activityEnergy + 1e-6 < amount) {
    return { ok: false, reason: 'insufficient_activity_energy' }
  }
  return kernel.dispatchCommand({
    moduleId: RESOURCE_POOLS_MODULE_ID,
    action: 'spend_pool',
    payload: { poolKey: 'activityEnergy', amount },
  })
}

/** Brews 1, 3, or 5 batches of Wuxia wines or vegetarian tea/dishes at Tuu Phuong (crops/herbs + HL + Silver -> tuu_nghe EXP). */
export function execBrewIslandWine(
  ctx: IslandCraftActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const recipeId = typeof payload?.recipeId === 'string' ? payload.recipeId : ''
  const recipe = WUXIA_WINE_RECIPES_BY_ID.get(recipeId) ?? WUXIA_VEGETARIAN_RECIPES_BY_ID.get(recipeId)
  if (!recipe) return { ok: false, reason: 'unknown_recipe' }

  const batchCount = normalizeCraftBatchSize(payload?.batchCount)
  const grade = normalizeCraftMinigameGrade(payload?.minigameGrade)
  const totalHoatLuc = recipe.hoatLucCost * batchCount
  const totalSilver = recipe.silverCost * batchCount

  const homestead = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  if (!homestead) return { ok: false, reason: 'homestead_module_unavailable' }
  if ((homestead.sixArts.tuu_nghe?.score ?? 0) < recipe.requiredProfLevel) {
    return { ok: false, reason: 'insufficient_profession_level' }
  }

  const pools = ctx.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  if (pools && pools.activityEnergy + 1e-6 < totalHoatLuc) {
    return { ok: false, reason: 'insufficient_activity_energy' }
  }

  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  if (equipment.silver < totalSilver) return { ok: false, reason: 'insufficient_silver' }
  for (const ing of recipe.ingredients) {
    if ((equipment.materials[ing.itemId] ?? 0) < ing.qty * batchCount) {
      return { ok: false, reason: 'insufficient_materials' }
    }
  }

  const totalBaseExp = Math.round(recipe.profExpGain * batchCount * computeCraftGradeExpMultiplier(grade))
  const craftRes = ctx.kernel.dispatchCommand({
    moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
    action: 'complete_six_art_craft',
    payload: {
      artKey: 'tuu_nghe',
      activityEnergyCost: totalHoatLuc,
      status: 'awarded',
      baseExpGain: totalBaseExp,
    },
  })
  if (!craftRes.ok) return craftRes

  for (const ing of recipe.ingredients) {
    decrementMaterialClean(equipment.materials, ing.itemId, ing.qty * batchCount)
  }
  equipment.silver = Math.max(0, equipment.silver - totalSilver)
  syncEquipmentSilverToKernel(ctx.kernel, ctx.slices)
  const rolled = resolveConsumableBatchOutputQty({
    baseOutputQty: recipe.outputQty,
    batchCount,
    grade,
    rng: ctx.rng,
  })
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  creditMaterialWithStorageGuard(equipment, recipe.outputItemId, rolled.totalQty, {
    economySlice: professionEconomy,
    nowMs: ctx.nowMs,
  })

  return {
    ok: true,
    data: {
      recipeId: recipe.id,
      profession: 'tuu_nghe',
      outputItemId: recipe.outputItemId,
      outputQty: rolled.totalQty,
      bonusQty: rolled.bonusQty,
      batchCount,
      minigameGrade: grade,
      hoatLucSpent: totalHoatLuc,
      silverSpent: totalSilver,
      expGained: typeof craftRes.data?.gainedExp === 'number' ? craftRes.data.gainedExp : totalBaseExp,
      newScore: craftRes.data?.newScore,
    },
  }
}

function normalizeFishingGrade(raw: unknown): IslandFishingMinigameGrade {
  if (raw === 'perfect' || raw === 'good') return raw
  return 'pass'
}

function readSpiritShoalCooldownMap(ctx: IslandCraftActionContext): Readonly<Record<string, number>> {
  const kState = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  return kState?.spiritShoalReadyAtByDockId ?? ctx.slices.sixArtsHomestead?.spiritShoalReadyAtByDockId ?? {}
}

function commitSpiritShoalCooldown(ctx: IslandCraftActionContext, dock: WorldFishingDockDef): number | null {
  if (dock.tier !== 'spirit_shoal') return null
  const readyAtMs = ctx.nowMs + rollSpiritShoalRespawnMs({ next: ctx.rng })
  if (ctx.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
    ctx.kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'record_spirit_shoal_cooldown',
      payload: { dockId: dock.dockId, readyAtMs },
    })
  }
  if (ctx.slices.sixArtsHomestead) {
    ctx.slices.sixArtsHomestead.spiritShoalReadyAtByDockId = {
      ...ctx.slices.sixArtsHomestead.spiritShoalReadyAtByDockId,
      [dock.dockId]: readyAtMs,
    }
  }
  return readyAtMs
}

/** Casts a fishing line at Du Tien Dao or an Overworld Fishing Dock (10 Hoat Luc -> 1..2 fish + Perfect artifact chance). */
export function execCatchIslandFish(
  ctx: IslandCraftActionContext,
  payload?: Readonly<Record<string, unknown>>,
): KernelCommandResult {
  const rawDockId = typeof payload?.dockId === 'string' && payload.dockId.trim().length > 0 ? payload.dockId.trim() : null
  const dock = rawDockId ? getFishingDockById(rawDockId) : undefined
  if (rawDockId && !dock) return { ok: false, reason: 'unknown_fishing_dock' }
  if (dock?.tier === 'spirit_shoal' && getFishingDockRemainingCooldownSec(readSpiritShoalCooldownMap(ctx), dock.dockId, ctx.nowMs) > 0) {
    return { ok: false, reason: 'spirit_shoal_cooldown' }
  }

  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const spendRes = spendActivityEnergy(ctx.kernel, ISLAND_FISHING_HOAT_LUC_COST)
  if (!spendRes.ok) return spendRes

  const minigameGrade = normalizeFishingGrade(payload?.minigameGrade)
  const caught = rollIslandFishCatch({
    fuYuan: readPlayerFuYuan(ctx),
    minigameGrade,
    dockTier: dock?.tier ?? 'standard',
    speciesWeightMultipliers: dock?.speciesWeightMultipliers,
    rng: ctx.rng,
  })
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  creditMaterialWithStorageGuard(equipment, caught.fish.id, caught.qty, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  if (caught.bonusMaterialId) {
    creditMaterialWithStorageGuard(equipment, caught.bonusMaterialId, 1, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  }
  const spiritShoalReadyAtMs = dock ? commitSpiritShoalCooldown(ctx, dock) : null
  ctx.kernel.emitEvent('homestead:island_fish_caught', {
    fishId: caught.fish.id,
    qty: caught.qty,
    bonusMaterialId: caught.bonusMaterialId,
    dockId: dock?.dockId ?? null,
    minigameGrade,
  })
  return {
    ok: true,
    data: {
      fishId: caught.fish.id,
      qty: caught.qty,
      rarity: caught.fish.rarity,
      bonusMaterialId: caught.bonusMaterialId,
      dockId: dock?.dockId ?? null,
      spiritShoalReadyAtMs,
      minigameGrade,
      hoatLucSpent: ISLAND_FISHING_HOAT_LUC_COST,
      sixArtExpGained: 0,
    },
  }
}

/** Fells an existing walkable World 3D timber/bamboo tree on 3rd axe strike (10 Hoat Luc -> 8..10 go_tho, 0 Six Arts EXP). */
export function execChopWorldTree(
  ctx: IslandCraftActionContext,
  payload?: Readonly<Record<string, unknown>>,
): KernelCommandResult {
  if (ctx.inCombat) return { ok: false, reason: IN_COMBAT_LOCK_REASON }
  const treeId = typeof payload?.treeId === 'string' && payload.treeId.trim().length > 0 ? payload.treeId.trim() : null
  if (isProtectedStoryTreeId(treeId)) return { ok: false, reason: 'protected_story_tree' }
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const spendRes = spendActivityEnergy(ctx.kernel, WORLD_WOODCUT_HOAT_LUC_COST)
  if (!spendRes.ok) return spendRes

  const rawGrade = payload?.minigameGrade
  const grade: WorldWoodcutGrade | null =
    rawGrade === 'perfect' || rawGrade === 'good' || rawGrade === 'pass' ? rawGrade : null
  const qty = grade ? resolveWoodcutYieldByGrade(grade) : rollWoodcutYieldQty(ctx.rng)
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  creditMaterialWithStorageGuard(equipment, 'go_tho', qty, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  ctx.kernel.emitEvent('homestead:world_tree_chopped', { materialId: 'go_tho', qty, treeId })
  return {
    ok: true,
    data: {
      materialId: 'go_tho',
      qty,
      rewards: { go_tho: qty },
      treeId,
      hoatLucSpent: WORLD_WOODCUT_HOAT_LUC_COST,
      sixArtExpGained: 0,
    },
  }
}

/** Sells caught island fish directly for Silver subject to a 25% daily fishing Silver sub-cap. */
export function execSellIslandFish(
  ctx: IslandCraftActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const fish = ISLAND_FISH_BY_ID.get(typeof payload?.fishId === 'string' ? payload.fishId : '')
  if (!fish) return { ok: false, reason: 'unknown_fish' }
  const qty = Math.max(1, Math.floor(typeof payload?.qty === 'number' && Number.isFinite(payload.qty) ? payload.qty : 1))
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const owned = equipment.materials[fish.id] ?? 0
  if (owned < qty) return { ok: false, reason: 'insufficient_materials' }

  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  const lucCanSum = resolveSessionSelfCultivatedStats(ctx.slices, ctx.kernel).lucCanSum
  // Flush mature FIFO escrow first so post-escrow headroom determines exact sellQty (zero unpaid fish loss).
  const preEscrow = settlePendingSilverEscrow(equipment, professionEconomy.silverLedger, lucCanSum, ctx.nowMs)
  if (preEscrow.escrowReleased > 0) {
    syncEquipmentSilverToKernel(ctx.kernel, ctx.slices)
  }
  const dailyCap = computeDailySilverCapFromLucCanSum(lucCanSum)
  const fishingDailyCap = Math.floor(dailyCap * ISLAND_FISHING_DAILY_SILVER_SUBCAP_RATIO)
  const fishingUsed = Math.max(0, professionEconomy.silverLedger.dailyFishingEarned ?? 0)
  if (fishingDailyCap - fishingUsed <= 0) {
    return { ok: false, reason: 'daily_fishing_silver_cap_reached' }
  }
  const remainingHeadroom = Math.max(0, dailyCap - professionEconomy.silverLedger.dailyGeneralEarned)
  if (remainingHeadroom <= 0) {
    return { ok: false, reason: 'daily_silver_cap_reached' }
  }
  const maxByCap = Math.floor(
    Math.min(fishingDailyCap - fishingUsed, remainingHeadroom) / Math.max(1, fish.sellSilver),
  )
  const sellQty = Math.min(qty, maxByCap)
  if (sellQty <= 0) {
    return {
      ok: false,
      reason: remainingHeadroom < fish.sellSilver ? 'daily_silver_cap_reached' : 'daily_fishing_silver_cap_reached',
    }
  }
  const outcome = creditSilver(
    equipment,
    professionEconomy.silverLedger,
    fish.sellSilver * sellQty,
    'general',
    lucCanSum,
    ctx.nowMs,
    { fishingSale: true },
  )
  const fishSilverEarned = Math.max(0, outcome.credited - outcome.escrowReleased)
  if (fishSilverEarned <= 0) {
    return { ok: false, reason: 'daily_fishing_silver_cap_reached' }
  }

  decrementMaterialClean(equipment.materials, fish.id, sellQty)
  syncEquipmentSilverToKernel(ctx.kernel, ctx.slices)
  return {
    ok: true,
    data: {
      fishId: fish.id,
      qty: sellQty,
      silverGained: fishSilverEarned,
      silverEscrowed: outcome.escrowedAmount,
      escrowReleased: preEscrow.escrowReleased + outcome.escrowReleased,
    },
  }
}

function normalizeThreeTierGrade(raw: unknown): 'pass' | 'good' | 'perfect' {
  if (raw === 'perfect' || raw === 'good') return raw
  return 'pass'
}

function normalizeGardenPoolId(raw: unknown): VuonDuocPoolId | null {
  if (raw === 'herb' || raw === 'poison') return raw
  return null
}

function resolveGardenPoolMasteryScore(homestead: SixArtsHomesteadState | undefined, poolId: VuonDuocPoolId): number {
  if (!homestead) return 0
  if (poolId === 'herb') return homestead.sixArts.y_thuat?.score ?? 0
  return homestead.sixArts.doc_thuat?.score ?? 0
}

/** Completes a Vuon Duoc Match-2 run (10 HL + 6/UTC day cap -> 0 Six Arts EXP, credits pool materials). */
export function execCompleteGardenMatch2(
  ctx: IslandCraftActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const poolId = normalizeGardenPoolId(payload?.poolId)
  if (!poolId) return { ok: false, reason: 'invalid_garden_pool' }
  const grade: VuonDuocGrade = normalizeThreeTierGrade(payload?.grade)
  const homestead = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const masteryScore = resolveGardenPoolMasteryScore(homestead, poolId)

  const consumeRes = ctx.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'consume_daily_garden_run' })
  if (!consumeRes.ok) return consumeRes

  const matchedMaterialIds = Array.isArray(payload?.matchedMaterialIds)
    ? payload.matchedMaterialIds.filter((x): x is string => typeof x === 'string')
    : undefined
  const rewards = rollVuonDuocRewards({ poolId, masteryScore, grade, matchedMaterialIds, rng: ctx.rng })
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  for (const [matId, qty] of Object.entries(rewards)) {
    if (qty > 0) creditMaterialWithStorageGuard(equipment, matId, qty, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  }
  ctx.kernel.emitEvent('homestead:garden_match2_completed', { poolId, grade, rewards })
  ctx.kernel.emitEvent('homestead:plot_harvested', { poolId, grade, rewards })
  return {
    ok: true,
    data: {
      poolId,
      grade,
      rewards,
      hoatLucSpent: GARDEN_MINIGAME_HOAT_LUC_COST,
      remainingToday: consumeRes.data?.remainingToday ?? 0,
      sixArtExpGained: 0,
    },
  }
}

/** Completes a Khai Khoang 6x6 Match-3 run (10 HL + 6/UTC day cap -> 0 Six Arts EXP, cong_tuong-scaled ore drops). */
export function execCompleteMiningMatch3(
  ctx: IslandCraftActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const grade: KhaiKhoangGrade = normalizeThreeTierGrade(payload?.grade)
  const veinBursts = Math.max(0, Math.min(8, Math.floor(Number(payload?.veinBursts ?? 0)) || 0))
  const coreDetonations = Math.max(0, Math.min(4, Math.floor(Number(payload?.coreDetonations ?? 0)) || 0))
  const homestead = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const congTuongScore = homestead?.sixArts.cong_tuong?.score ?? 0

  const consumeRes = ctx.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'consume_daily_mining_run' })
  if (!consumeRes.ok) return consumeRes

  const rewards = rollKhaiKhoangRewards({ congTuongScore, grade, veinBursts, coreDetonations, rng: ctx.rng })
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  for (const [matId, qty] of Object.entries(rewards)) {
    if (qty > 0) creditMaterialWithStorageGuard(equipment, matId, qty, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  }
  ctx.kernel.emitEvent('homestead:mining_match3_completed', { grade, rewards, veinBursts, coreDetonations })
  return {
    ok: true,
    data: {
      grade,
      rewards,
      hoatLucSpent: MINING_MINIGAME_HOAT_LUC_COST,
      remainingToday: consumeRes.data?.remainingToday ?? 0,
      sixArtExpGained: 0,
    },
  }
}

/** Completes a Canh Nong 7x5 Sickle run (10 HL + 6/UTC day cap -> 0 Six Arts EXP, wine_grain or silk drops). */
export function execCompleteFarmHarvest(
  ctx: IslandCraftActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const rawPool = payload?.poolId
  if (rawPool !== 'wine_grain' && rawPool !== 'silk') return { ok: false, reason: 'invalid_farm_pool' }
  const poolId: CanhNongPoolId = rawPool
  const grade: CanhNongGrade = normalizeThreeTierGrade(payload?.grade)
  const hoanhTaoBursts = Math.max(0, Math.min(8, Math.floor(Number(payload?.hoanhTaoBursts ?? 0)) || 0))
  const homestead = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  const masteryScore =
    poolId === 'silk' ? (homestead?.sixArts.cong_tuong?.score ?? 0) : (homestead?.sixArts.tuu_nghe?.score ?? 0)

  const consumeRes = ctx.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'consume_daily_farm_run' })
  if (!consumeRes.ok) return consumeRes

  const rawHarvested = payload?.harvestedByMaterial
  const harvestedByMaterial =
    rawHarvested && typeof rawHarvested === 'object' ? (rawHarvested as Readonly<Record<string, number>>) : undefined
  const rewards = rollCanhNongRewards({ poolId, masteryScore, grade, harvestedByMaterial, hoanhTaoBursts, rng: ctx.rng })
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const { professionEconomy } = ensureM4SlicesPresent(ctx.slices, ctx.nowMs)
  for (const [matId, qty] of Object.entries(rewards)) {
    if (qty > 0) creditMaterialWithStorageGuard(equipment, matId, qty, { economySlice: professionEconomy, nowMs: ctx.nowMs })
  }
  ctx.kernel.emitEvent('homestead:farm_harvest_completed', { poolId, grade, rewards, hoanhTaoBursts })
  return {
    ok: true,
    data: {
      poolId,
      grade,
      rewards,
      hoatLucSpent: FARM_MINIGAME_HOAT_LUC_COST,
      remainingToday: consumeRes.data?.remainingToday ?? 0,
      sixArtExpGained: 0,
    },
  }
}

function execEatIslandFish(
  ctx: IslandCraftActionContext,
  fish: IslandFishDef,
): KernelCommandResult {
  const { progression, equipment } = ensureM2SlicesPresent(ctx.slices)
  const owned = equipment.materials[fish.id] ?? 0
  if (owned < 1) return { ok: false, reason: 'insufficient_materials' }
  if (ctx.inCombat) return { ok: false, reason: IN_COMBAT_LOCK_REASON }

  // Enforce Shaolin Xuat Gia meat precept BEFORE healing HP or recovering Mood.
  const sect = ensureSectSlicePresent(ctx.slices)
  const gauge = evaluateActiveSectCombatGauge(sect, progression, resolveIslandSectRegistry(ctx))
  const blocksMeat = gauge.blocksMeatConsumables === true
  if (fish.isMeat && blocksMeat) {
    return { ok: false, reason: 'sect_precept_blocks_meat' }
  }

  const fishHealRecipe: AlchemyPoisonRecipeDef = {
    id: `fish_meal_${fish.id}`,
    profession: 'y_thuat',
    category: 'combat_heal',
    outputItemId: fish.id,
    outputQty: 1,
    nameKey: fish.nameKey,
    descKey: fish.descKey,
    rarity: fish.rarity,
    requiredProfLevel: 0,
    hoatLucCost: 0,
    silverCost: 0,
    profExpGain: 0,
    ingredients: [],
    iconPath: `/assets/ui/wuxia-ui/icons/items/fish/${fish.id}.png`,
    effect: { usableInCombat: false, cooldownSec: 0, hpRestoreFlat: fish.hpRecovery },
  }
  const moodRes = ctx.kernel.dispatchCommand({
    moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
    action: 'consume_food_wine',
    payload: {
      itemId: fish.id,
      isAlcohol: false,
      isMeat: true,
      blocksMeat,
      moodRecovery: fish.moodRecovery,
    },
  })
  if (!moodRes.ok) return moodRes
  const healRes = ctx.combatRuntime.useAlchemyConsumable(fishHealRecipe, 0, ctx.nowMs)
  decrementMaterialClean(equipment.materials, fish.id, 1)
  return {
    ok: true,
    data: {
      itemId: fish.id,
      moodDelta: moodRes.data?.moodDelta ?? fish.moodRecovery,
      hpRestored: healRes.hpRestored ?? 0,
    },
  }
}

function execEatVegetarianDish(
  ctx: IslandCraftActionContext,
  dish: WuxiaVegetarianDishRecipeDef,
): KernelCommandResult {
  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const owned = equipment.materials[dish.outputItemId] ?? 0
  if (owned < 1) return { ok: false, reason: 'insufficient_materials' }
  const usableInCombat = dish.outputItemId === 'thanh_tam_tra'
  if (ctx.inCombat && !usableInCombat) return { ok: false, reason: IN_COMBAT_LOCK_REASON }

  const dishRestoreRecipe: AlchemyPoisonRecipeDef = {
    id: `veg_meal_${dish.outputItemId}`,
    profession: 'y_thuat',
    category: 'combat_heal',
    outputItemId: dish.outputItemId,
    outputQty: 1,
    nameKey: dish.nameKey,
    descKey: dish.descKey,
    rarity: dish.rarity,
    requiredProfLevel: 0,
    hoatLucCost: 0,
    silverCost: 0,
    profExpGain: 0,
    ingredients: [],
    iconPath: `/assets/ui/wuxia-ui/icons/items/consumables/${dish.outputItemId}.png`,
    effect: {
      usableInCombat,
      cooldownSec: 0,
      hpRestoreFlat: dish.hpRestoreFlat,
      mpRestoreFlat: dish.mpRestoreFlat,
    },
  }
  const moodRes = ctx.kernel.dispatchCommand({
    moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
    action: 'consume_food_wine',
    payload: {
      itemId: dish.outputItemId,
      isAlcohol: false,
      isMeat: false,
      moodRecovery: dish.moodRecovery,
    },
  })
  if (!moodRes.ok) return moodRes
  const healRes = ctx.combatRuntime.useAlchemyConsumable(dishRestoreRecipe, 0, ctx.nowMs)
  applyConsumableSideEffects(ctx.slices, dish.outputItemId, ctx.nowMs, ctx.kernel)
  return {
    ok: true,
    data: {
      itemId: dish.outputItemId,
      moodDelta: moodRes.data?.moodDelta ?? dish.moodRecovery,
      hpRestored: healRes.hpRestored ?? 0,
      mpRestored: healRes.mpRestored ?? 0,
    },
  }
}

/** Consumes caught island fish or vegetarian tea/dishes strictly out-of-combat to restore Mood + HP/MP. */
export function tryExecIslandFishConsumable(
  ctx: IslandCraftActionContext,
  command: KernelCommand,
): KernelCommandResult | null {
  const rawItemId = command.payload?.itemId
  const itemKey = typeof rawItemId === 'string' && rawItemId.length > 0 ? rawItemId : null
  if (!itemKey) return null
  const fish = ISLAND_FISH_BY_ID.get(itemKey)
  if (fish) return execEatIslandFish(ctx, fish)
  const vegetarianDish = WUXIA_VEGETARIAN_RECIPES_BY_OUTPUT_ID.get(itemKey)
  if (vegetarianDish) return execEatVegetarianDish(ctx, vegetarianDish)
  return null
}
