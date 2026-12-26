// Dedicated orchestration helper for v3.2 Pillar 1 (#3 + A4):
// - Real herb seed planting (0 Hoat Luc on plant) & harvesting (credits real herbs directly into StorageBag).
// - Real Lo Dan (y_thuat) & Doc That (doc_thuat) crafting (strictly craft-only EXP + y_gia +10% EXP bonus).
// - Combat medicine/buff/poison usage (y_gia +15% heal bonus, per-item cooldowns) and out-of-combat Luc Can elixirs (0/12 cap).

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import {
  ALCHEMY_POISON_RECIPES_BY_ID,
  ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID,
} from '../../data/professions/alchemyPoisonRecipes'
import { IN_COMBAT_LOCK_REASON } from '../combat/CombatActionGuard'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import {
  computeCraftGradeExpMultiplier,
  normalizeCraftBatchSize,
  normalizeCraftMinigameGrade,
  resolveConsumableBatchOutputQty,
} from '../homestead/CraftMinigameGradePolicy'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommand, KernelCommandResult } from '../kernel/GameModule'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import {
  execBrewIslandWine,
  execCatchIslandFish,
  execChopWorldTree,
  execCompleteFarmHarvest,
  execCompleteGardenMatch2,
  execCompleteMiningMatch3,
  execSellIslandFish,
  tryExecIslandFishConsumable,
} from './SessionIslandCraftActions'
import { creditMaterialWithStorageGuard, decrementMaterialClean } from '../equipment/InventoryBagCatalog'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export interface HerbsAlchemyActionContext {
  readonly kernel: GameKernel
  readonly slices: SaveV1SlicesBundle
  readonly combatRuntime: WorldCombatRuntime
  readonly inCombat: boolean
  readonly nowMs: number
  readonly rng: () => number
  readonly onPlotHarvested?: (herbId: string, qty: number) => void
  readonly onAlchemyPoisonCrafted?: (profession: 'y_thuat' | 'doc_thuat' | 'tuu_nghe', recipeId: string) => void
}

function execCraftAlchemyOrPoisonRecipe(
  ctx: HerbsAlchemyActionContext,
  payload: Readonly<Record<string, unknown>> | undefined,
): KernelCommandResult {
  const recipeId = typeof payload?.recipeId === 'string' ? payload.recipeId : ''
  const recipe = ALCHEMY_POISON_RECIPES_BY_ID.get(recipeId)
  if (!recipe) return { ok: false, reason: 'unknown_recipe' }

  const batchCount = normalizeCraftBatchSize(payload?.batchCount)
  const grade = normalizeCraftMinigameGrade(payload?.minigameGrade)
  const totalHoatLuc = recipe.hoatLucCost * batchCount
  const totalSilver = recipe.silverCost * batchCount

  const homestead = ctx.kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
  if (!homestead) return { ok: false, reason: 'homestead_module_unavailable' }
  const profScore = homestead.sixArts[recipe.profession]?.score ?? 0
  if (profScore < recipe.requiredProfLevel) {
    return { ok: false, reason: 'insufficient_profession_level' }
  }

  const pools = ctx.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
  if (pools && pools.activityEnergy + 1e-6 < totalHoatLuc) {
    return { ok: false, reason: 'insufficient_activity_energy' }
  }

  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  if (equipment.silver < totalSilver) {
    return { ok: false, reason: 'insufficient_silver' }
  }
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
      artKey: recipe.profession,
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
  for (let i = 0; i < batchCount; i += 1) {
    ctx.onAlchemyPoisonCrafted?.(recipe.profession, recipe.id)
  }

  return {
    ok: true,
    data: {
      recipeId: recipe.id,
      profession: recipe.profession,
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

function tryExecAlchemyOrPoisonConsumable(
  ctx: HerbsAlchemyActionContext,
  command: KernelCommand,
): KernelCommandResult | null {
  const rawItemId = command.payload?.itemId
  const itemKey = typeof rawItemId === 'string' && rawItemId.length > 0 ? rawItemId : null
  if (!itemKey) return null
  const recipe = ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID.get(itemKey)
  if (!recipe) return null

  const { equipment } = ensureM2SlicesPresent(ctx.slices)
  const owned = equipment.materials[itemKey] ?? 0
  if (owned < 1) return { ok: false, reason: 'insufficient_materials' }

  if (recipe.category === 'luc_can_elixir') {
    if (ctx.inCombat) return { ok: false, reason: IN_COMBAT_LOCK_REASON }
    const res = ctx.kernel.dispatchCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'consume_food_wine',
      payload: {
        itemId: itemKey,
        moodRecovery: 12,
        permanentStatKey: recipe.effect.permanentLucCanStatKey,
        permanentStatDelta: recipe.effect.permanentStatDelta ?? 1,
        requirePermanentStatHeadroom: true,
      },
    })
    if (res.ok) {
      decrementMaterialClean(equipment.materials, itemKey, 1)
    }
    return res
  }

  const originHealBonusPct = getOriginPassiveModifiers(ctx.slices.player.originId).medicineRecoveryBonusPct
  const useRes = ctx.combatRuntime.useAlchemyConsumable(recipe, originHealBonusPct, ctx.nowMs)
  if (!useRes.ok) {
    return {
      ok: false,
      reason: useRes.reason ?? 'consumable_use_failed',
      ...(useRes.cooldownRemainingSec !== undefined
        ? { data: { cooldownRemainingSec: useRes.cooldownRemainingSec } }
        : {}),
    }
  }
  decrementMaterialClean(equipment.materials, itemKey, 1)
  return {
    ok: true,
    data: {
      itemId: itemKey,
      category: recipe.category,
      ...useRes,
    },
  }
}

export function tryInterceptHerbsAlchemyCommand(
  ctx: HerbsAlchemyActionContext,
  command: KernelCommand,
): KernelCommandResult | null {
  if (command.moduleId !== SIX_ARTS_HOMESTEAD_MODULE_ID) return null
  if (command.action === 'complete_garden_match2') {
    const res = execCompleteGardenMatch2(ctx, command.payload)
    if (res.ok) ctx.onPlotHarvested?.('garden_match2', 1)
    return res
  }
  if (command.action === 'complete_mining_match3') return execCompleteMiningMatch3(ctx, command.payload)
  if (command.action === 'complete_farm_harvest') return execCompleteFarmHarvest(ctx, command.payload)
  if (command.action === 'craft_alchemy_poison') return execCraftAlchemyOrPoisonRecipe(ctx, command.payload)
  if (command.action === 'brew_island_wine') {
    const res = execBrewIslandWine(ctx, command.payload)
    if (res.ok) {
      const batchCount = normalizeCraftBatchSize(command.payload?.batchCount)
      const recipeId = String(command.payload?.recipeId ?? '')
      for (let i = 0; i < batchCount; i += 1) {
        ctx.onAlchemyPoisonCrafted?.('tuu_nghe', recipeId)
      }
    }
    return res
  }
  if (command.action === 'catch_island_fish') return execCatchIslandFish(ctx, command.payload)
  if (command.action === 'chop_world_tree') return execChopWorldTree(ctx, command.payload)
  if (command.action === 'sell_island_fish') return execSellIslandFish(ctx, command.payload)
  if (command.action === 'consume_food_wine') {
    return tryExecAlchemyOrPoisonConsumable(ctx, command) ?? tryExecIslandFishConsumable(ctx, command)
  }
  return null
}
