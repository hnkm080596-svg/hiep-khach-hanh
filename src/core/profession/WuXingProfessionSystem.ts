// Authoritative 5-Element Wu Xing Profession manager (0 Stamina strictly).
// Binds strictly to Slot 3 Profession Heart Method, finishes finite batch jobs once mature,
// honors MartialSectKit hooks, and blocks alcohol for Xuat Gia monks.

import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { getProfessionHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import {
  WUXIA_WINE_COOLDOWN_SEC,
  WUXIA_WINE_DURATION_SEC,
  WUXIA_WINE_RECIPES_BY_OUTPUT_ID,
} from '../../data/professions/wineFishSilkCatalog'
import {
  PROFESSION_CONSUMABLES_BY_ID,
  PROFESSION_RECIPES_BY_ID,
} from '../../data/professions/wuXingProfessionCatalog'
import type { EquipmentRarity, EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type {
  ProfessionBatchJob,
  ProfessionConsumableDef,
  ProfessionEconomySlice,
  ProfessionElement,
  ProfessionRecipeDef,
} from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { StatModifier } from '../contracts/stats'
import { createDefaultSilverLedger, creditSilver, getUtcDayBucket } from '../economy/SilverLedger'
import { addEquipmentToBag } from '../equipment/EquipmentSystem'
import { recordMingJiProfessionTelemetry } from '../natal-weapon/MingJiSystem'
import { grantNatalWeaponExp } from '../natal-weapon/NatalWeaponSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { computeFortunePveProfessionBonuses } from '../stats/JianghuProfile'
import { applyQualificationGains } from '../stats/QualificationSystem'

const RARITY_UPGRADE_ORDER: readonly EquipmentRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary']
const MAX_PROF_LEVEL = 15
const lastWineDrinkAtMsByEconomy = new WeakMap<ProfessionEconomySlice, number>()

export function recordWineDrinkTimestamp(economy: ProfessionEconomySlice, nowMs: number): void {
  lastWineDrinkAtMsByEconomy.set(economy, Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0)
}

export function resolveWineDrinkCooldownRemainingMs(
  economy: ProfessionEconomySlice | undefined,
  nowMs: number,
  cooldownSec = WUXIA_WINE_COOLDOWN_SEC,
): number {
  if (!economy || cooldownSec <= 0) return 0
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
  const cooldownMs = cooldownSec * 1_000
  let latestDrinkMs = lastWineDrinkAtMsByEconomy.get(economy) ?? -1
  if (latestDrinkMs < 0) {
    for (const buff of economy.activeConsumableBuffs) {
      if (!buff.isAlcohol) continue
      const def = PROFESSION_CONSUMABLES_BY_ID.get(buff.consumableId)
      const durMs = (def?.durationSeconds ?? WUXIA_WINE_DURATION_SEC) * 1_000
      const inferredStartMs = Math.min(safeNow, buff.expiresAtMs - durMs)
      if (inferredStartMs >= 0 && inferredStartMs > latestDrinkMs) latestDrinkMs = inferredStartMs
    }
  }
  if (latestDrinkMs < 0) return 0
  const elapsed = safeNow - latestDrinkMs
  if (elapsed < 0) return cooldownMs
  return elapsed < cooldownMs ? cooldownMs - elapsed : 0
}

export function createDefaultProfessionEconomySlice(nowMs = 0): ProfessionEconomySlice {
  return {
    professionLevels: { metal: 1, wood: 1, water: 1, fire: 1, earth: 1 },
    professionExpByElement: { metal: 0, wood: 0, water: 0, fire: 0, earth: 0 },
    activeJobs: [],
    activeConsumableBuffs: [],
    dailyConvoyCount: 0,
    dailyConvoyUtcDayBucket: getUtcDayBucket(nowMs),
    contestedNodeReadyAtMs: {},
    silverLedger: createDefaultSilverLedger(nowMs),
    consignmentListings: [],
    marketMail: [],
    bonusConsignmentSlots: 0,
  }
}

export function getEquippedProfessionElement(progressionSlice: ProgressionSlice): ProfessionElement | null {
  const methodId = progressionSlice.equippedHeartMethods.professionId
  if (!methodId) return null
  return getProfessionHeartMethodById(methodId)?.element ?? null
}

function addProfessionExp(slice: ProfessionEconomySlice, element: ProfessionElement, expGain: number): number {
  const safe = Math.max(0, Math.round(expGain))
  slice.professionExpByElement[element] += safe
  while (slice.professionLevels[element] < MAX_PROF_LEVEL) {
    const req = slice.professionLevels[element] * 100
    if (slice.professionExpByElement[element] < req) break
    slice.professionExpByElement[element] -= req
    slice.professionLevels[element] += 1
  }
  return slice.professionLevels[element]
}

function hasAndConsumeMaterials(
  materials: Record<string, number>,
  recipeInputs: Readonly<Record<string, number>>,
  quantity: number,
  debitEnergy?: () => boolean,
): boolean {
  for (const [id, perUnit] of Object.entries(recipeInputs)) {
    if ((materials[id] ?? 0) < perUnit * quantity) return false
  }
  if (debitEnergy && !debitEnergy()) return false
  for (const [id, perUnit] of Object.entries(recipeInputs)) {
    materials[id] = Math.max(0, (materials[id] ?? 0) - perUnit * quantity)
  }
  return true
}

function craftBatchEquipmentOutput(input: {
  readonly recipe: ProfessionRecipeDef
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly instanceId: string
  readonly qualityBonus: number
}): void {
  const spec = input.recipe.craftEquipment
  if (!spec || !spec.blueprintId) return
  const level = input.economySlice.professionLevels[input.recipe.element]
  const rarityIdx = Math.min(3, Math.floor((level - 1) / 3) + (input.qualityBonus > 0 ? 1 : 0))
  const rarity = RARITY_UPGRADE_ORDER[rarityIdx] ?? 'common'
  const item = createEquipmentItemInstance({
    instanceId: input.instanceId,
    templateId: `${input.recipe.recipeId}_${spec.slotId}_t${spec.tierIndex}`,
    nameKey: `equipment.items.${input.recipe.recipeId}.name`,
    slotId: spec.slotId,
    tierIndex: spec.tierIndex,
    rarity,
    tierOrigin: 'basic_blueprint',
    blueprintId: spec.blueprintId,
    origin: 'crafted',
  })
  addEquipmentToBag(input.equipmentSlice, item)
}

function applyRecipeRewards(input: {
  readonly recipe: ProfessionRecipeDef
  readonly quantity: number
  readonly qualityBonus: number
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly natalWeaponSlice?: NatalWeaponSlice
  readonly selfLucCanSum?: number
  readonly nowMs: number
  readonly instanceIdPrefix: string
}): { readonly silverCredited: number } {
  const { recipe, quantity, qualityBonus, equipmentSlice, economySlice, natalWeaponSlice } = input
  const yieldBonus = computeFortunePveProfessionBonuses(input.playerSlice.jianghu?.fortune ?? 0).professionYieldBonus
  for (const [matId, qty] of Object.entries(recipe.outputMaterials)) {
    const baseOut = qty * quantity
    equipmentSlice.materials[matId] = (equipmentSlice.materials[matId] ?? 0) + baseOut + Math.floor(baseOut * yieldBonus) + qualityBonus
  }
  for (let i = 0; i < quantity; i += 1) {
    craftBatchEquipmentOutput({
      recipe, equipmentSlice, economySlice, instanceId: `${input.instanceIdPrefix}_${i}`,
      qualityBonus,
    })
  }
  let silverCredited = 0
  if (recipe.rewardSilver && recipe.rewardSilver > 0) {
    silverCredited = creditSilver(
      equipmentSlice, economySlice.silverLedger, recipe.rewardSilver * quantity,
      recipe.mode === 'convoy' ? 'convoy' : 'general', input.selfLucCanSum ?? 0, input.nowMs,
    ).credited
  }
  addProfessionExp(economySlice, recipe.element, recipe.professionExpGain * quantity)
  input.progressionSlice.qualifications = applyQualificationGains({
    profile: input.progressionSlice.qualifications,
    elementDeltas: { [recipe.element]: 0.5 * quantity },
  })
  if (natalWeaponSlice) {
    grantNatalWeaponExp(natalWeaponSlice, recipe.natalWeaponExpGain * quantity)
    recordMingJiProfessionTelemetry(natalWeaponSlice, { element: recipe.element, crafts: quantity, convoys: recipe.mode === 'convoy' ? quantity : 0 })
  }
  return { silverCredited }
}

export interface ProfessionJobStartResult {
  readonly ok: boolean
  readonly reason?:
    | 'unknown_recipe'
    | 'matching_profession_required'
    | 'profession_level_too_low'
    | 'insufficient_materials'
    | 'insufficient_activity_energy'
  readonly job?: ProfessionBatchJob
}

export function startTimedProfessionJob(input: {
  readonly recipeId: string
  readonly quantity?: number
  readonly jobId: string
  readonly spendActivityEnergy?: (amount: number) => boolean
  readonly nowMs: number
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly sectSlice?: SectSlice
  readonly sectRegistry?: MartialSectRegistry
}): ProfessionJobStartResult {
  const recipe = PROFESSION_RECIPES_BY_ID.get(input.recipeId)
  if (!recipe) return { ok: false, reason: 'unknown_recipe' }
  const activeElement = getEquippedProfessionElement(input.progressionSlice)
  if (activeElement !== recipe.element) return { ok: false, reason: 'matching_profession_required' }
  if (input.economySlice.professionLevels[recipe.element] < recipe.requiredProfLevel) {
    return { ok: false, reason: 'profession_level_too_low' }
  }
  const qty = Math.max(1, Math.min(20, Math.trunc(input.quantity ?? 1)))
  const bucket = getUtcDayBucket(input.nowMs)
  if (input.economySlice.dailyConvoyUtcDayBucket !== bucket) {
    input.economySlice.dailyConvoyUtcDayBucket = bucket
    input.economySlice.dailyConvoyCount = 0
  }
  let energyRejected = false
  if (!hasAndConsumeMaterials(input.equipmentSlice.materials, recipe.inputMaterials, qty, () => {
    energyRejected = input.spendActivityEnergy ? !input.spendActivityEnergy(qty * (recipe.mode === 'convoy' ? 25 : 10)) : false
    return !energyRejected
  })) {
    return { ok: false, reason: energyRejected ? 'insufficient_activity_energy' : 'insufficient_materials' }
  }
  if (recipe.mode === 'convoy') input.economySlice.dailyConvoyCount += qty

  const sectBonus =
    input.sectSlice && input.sectRegistry && input.sectSlice.activeSectId
      ? (input.sectRegistry.get(input.sectSlice.activeSectId)?.ports.professionSynergyHook?.getProfessionSynergyBonus?.(
          recipe.element,
          input.sectSlice.sectStateById[input.sectSlice.activeSectId] ?? {},
        ) ?? 0)
      : 0
  const speedMult = Math.max(0.5, 1 - Math.min(0.4, Math.max(0, sectBonus)))
  const durationMs = Math.max(1_000, Math.round(recipe.durationSeconds * qty * 1_000 * speedMult))
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  const job: ProfessionBatchJob = {
    jobId: input.jobId,
    recipeId: recipe.recipeId,
    professionElement: recipe.element,
    startedAtMs: safeNow,
    durationMs,
    completesAtMs: safeNow + durationMs,
    status: 'in_progress',
    quantity: qty,
  }
  input.economySlice.activeJobs.push(job)
  return { ok: true, job }
}

export function stepProfessionJobs(economySlice: ProfessionEconomySlice, nowMs: number): number {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  let matured = 0
  for (const job of economySlice.activeJobs) {
    if (job.status === 'in_progress' && safeNow >= job.completesAtMs) {
      job.status = 'ready_to_claim'
      matured += 1
    }
  }
  economySlice.activeConsumableBuffs = economySlice.activeConsumableBuffs.filter((b) => safeNow < b.expiresAtMs)
  return matured
}

export function claimMatureProfessionJob(input: {
  readonly jobId: string
  readonly nowMs: number
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly natalWeaponSlice?: NatalWeaponSlice
  readonly selfLucCanSum?: number
}): { readonly ok: boolean; readonly reason?: 'job_not_found' | 'job_not_ready' | 'unknown_recipe'; readonly silverCredited?: number } {
  const job = input.economySlice.activeJobs.find((j) => j.jobId === input.jobId)
  if (!job) return { ok: false, reason: 'job_not_found' }
  stepProfessionJobs(input.economySlice, input.nowMs)
  if (job.status !== 'ready_to_claim') return { ok: false, reason: 'job_not_ready' }
  const recipe = PROFESSION_RECIPES_BY_ID.get(job.recipeId)
  if (!recipe) return { ok: false, reason: 'unknown_recipe' }

  const res = applyRecipeRewards({
    recipe,
    quantity: job.quantity,
    qualityBonus: 0,
    playerSlice: input.playerSlice,
    progressionSlice: input.progressionSlice,
    equipmentSlice: input.equipmentSlice,
    economySlice: input.economySlice,
    natalWeaponSlice: input.natalWeaponSlice,
    nowMs: input.nowMs,
    instanceIdPrefix: `craft_${job.jobId}`,
    selfLucCanSum: input.selfLucCanSum,
  })
  job.status = 'claimed'
  return { ok: true, silverCredited: res.silverCredited }
}

export function executeManualProfessionCraft(input: {
  readonly recipeId: string
  readonly spendActivityEnergy?: (amount: number) => boolean
  readonly minigameScore01: number
  readonly instanceIdPrefix: string
  readonly nowMs: number
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly natalWeaponSlice?: NatalWeaponSlice
  readonly craftQualityBonus?: number
  readonly selfLucCanSum?: number
}): { readonly ok: boolean; readonly reason?: string } {
  const recipe = PROFESSION_RECIPES_BY_ID.get(input.recipeId)
  if (!recipe) return { ok: false, reason: 'unknown_recipe' }
  if (getEquippedProfessionElement(input.progressionSlice) !== recipe.element) {
    return { ok: false, reason: 'matching_profession_required' }
  }
  let energyRejected = false
  if (!hasAndConsumeMaterials(input.equipmentSlice.materials, recipe.inputMaterials, 1, () => {
    energyRejected = input.spendActivityEnergy ? !input.spendActivityEnergy(recipe.mode === 'convoy' ? 25 : 10) : false
    return !energyRejected
  })) {
    return { ok: false, reason: energyRejected ? 'insufficient_activity_energy' : 'insufficient_materials' }
  }
  const score = Math.max(0, Math.min(1, Number.isFinite(input.minigameScore01) ? input.minigameScore01 : 0))
  const qualityBoost = Math.max(0, Math.min(0.25, Number.isFinite(input.craftQualityBonus) ? (input.craftQualityBonus ?? 0) : 0))
  applyRecipeRewards({
    recipe,
    quantity: 1,
    qualityBonus: score + qualityBoost >= 0.8 ? 1 : 0,
    playerSlice: input.playerSlice,
    progressionSlice: input.progressionSlice,
    equipmentSlice: input.equipmentSlice,
    economySlice: input.economySlice,
    natalWeaponSlice: input.natalWeaponSlice,
    nowMs: input.nowMs,
    instanceIdPrefix: input.instanceIdPrefix,
    selfLucCanSum: input.selfLucCanSum,
  })
  return { ok: true }
}

export function consumeProfessionItem(input: {
  readonly consumableId: string
  readonly nowMs: number
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly sectSlice?: SectSlice
  readonly sectRegistry?: MartialSectRegistry
  readonly wineDurationBonus?: number
}): {
  readonly ok: boolean
  readonly reason?:
    | 'unknown_consumable'
    | 'insufficient_materials'
    | 'alcohol_forbidden_by_sect'
    | 'consumable_on_cooldown'
  readonly consumable?: ProfessionConsumableDef
  readonly cooldownRemainingSec?: number
} {
  const def = PROFESSION_CONSUMABLES_BY_ID.get(input.consumableId)
  if (!def) return { ok: false, reason: 'unknown_consumable' }
  if (def.isAlcohol && input.sectSlice && input.sectRegistry) {
    const gauge = evaluateActiveSectCombatGauge(input.sectSlice, input.progressionSlice, input.sectRegistry)
    if (gauge.blocksAlcoholConsumables) {
      return { ok: false, reason: 'alcohol_forbidden_by_sect' }
    }
  }
  const owned = input.equipmentSlice.materials[def.consumableId] ?? 0
  if (owned < 1) return { ok: false, reason: 'insufficient_materials' }
  const safeNow = Number.isFinite(input.nowMs) && input.nowMs >= 0 ? Math.trunc(input.nowMs) : 0
  if (def.isAlcohol) {
    const cooldownSec = WUXIA_WINE_RECIPES_BY_OUTPUT_ID.get(def.consumableId)?.cooldownSec ?? WUXIA_WINE_COOLDOWN_SEC
    const remainingMs = resolveWineDrinkCooldownRemainingMs(input.economySlice, safeNow, cooldownSec)
    if (remainingMs > 0) {
      return { ok: false, reason: 'consumable_on_cooldown', cooldownRemainingSec: Math.ceil(remainingMs / 1_000) }
    }
  }
  input.equipmentSlice.materials[def.consumableId] = owned - 1

  if (def.insightGain > 0) {
    input.playerSlice.insightCurrent += def.insightGain
    input.playerSlice.totalInsightGained += def.insightGain
  }
  if (def.isAlcohol) recordWineDrinkTimestamp(input.economySlice, safeNow)
  const wineBonus = def.isAlcohol
    ? Math.max(0, Math.min(1, Number.isFinite(input.wineDurationBonus) ? (input.wineDurationBonus ?? 0) : 0))
    : 0
  const durationMs = Math.round(def.durationSeconds * 1_000 * (1 + wineBonus))
  input.economySlice.activeConsumableBuffs = [
    ...input.economySlice.activeConsumableBuffs.filter(
      (b) => (def.isAlcohol ? !b.isAlcohol : b.consumableId !== def.consumableId) && safeNow < b.expiresAtMs,
    ),
    {
      consumableId: def.consumableId,
      nameKey: def.nameKey,
      isAlcohol: def.isAlcohol,
      expiresAtMs: safeNow + durationMs,
      insightBonusMultiplier: def.insightBonusMultiplier,
      statModifiers: [...def.statModifiers],
    },
  ]
  return { ok: true, consumable: def }
}

export function resolveProfessionConsumableStatModifiers(
  economySlice: ProfessionEconomySlice | undefined,
  nowMs: number,
): StatModifier[] {
  if (!economySlice) return []
  const mods: StatModifier[] = []
  for (const buff of economySlice.activeConsumableBuffs) {
    if (nowMs < buff.expiresAtMs) mods.push(...buff.statModifiers)
  }
  return mods
}
