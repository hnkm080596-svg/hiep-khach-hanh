// Real Forging System (Huong 2B): 100% Blueprint-Gated Forging + Optional Precious Mineral Infusion.
// Zero blind forging without a Blueprint; consumes 1 Blueprint + optional Mineral (1/2/3/5 by realm) +
// forging materials + Silver + Hoat Luc, awarding Cong Tuong EXP.

import {
  BLUEPRINT_BY_ID,
  getMineralForgeCostByTier,
  PRECIOUS_MINERAL_BY_ID,
  type ForgeBlueprintDef,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import {
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_RARITIES,
  SOCKETABLE_COMBAT_SLOTS,
  type CombatEquipmentSlotId,
  type EquipmentItemInstance,
  type EquipmentRarity,
  type EquipmentSlice,
} from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { getRealmTierIndex } from '../foundation/realm'
import {
  normalizeCraftMinigameGrade,
  type CraftMinigameGrade,
} from '../homestead/CraftMinigameGradePolicy'
import {
  resolveCongTuongForgePerks,
  resolveSilkTailoringMaterial,
} from './CongTuongForgePolicy'
import { getEquipmentBagCapacity } from './EquipmentBagPageSystem'
import { addEquipmentToBag } from './EquipmentSystem'

export const LIVE_FORGE_REALM_TIERS = [
  'postnatal',
  'innate',
  'grandmaster',
  'great_grandmaster',
] as const
export type LiveForgeRealmId = (typeof LIVE_FORGE_REALM_TIERS)[number]

export interface RealForgeRecipeSpec {
  readonly realmId: LiveForgeRealmId
  readonly tierIndex: 0 | 1 | 2 | 3
  readonly minCongTuongScore: number
  readonly activityEnergyCost: number
  readonly baseSilverCost: number
  readonly materialCosts: Readonly<Record<string, number>>
  readonly congTuongExpGain: number
}

export const REAL_FORGE_RECIPES: Readonly<Record<LiveForgeRealmId, RealForgeRecipeSpec>> = {
  postnatal: {
    realmId: 'postnatal',
    tierIndex: 0,
    minCongTuongScore: 0,
    activityEnergyCost: 15,
    baseSilverCost: 80,
    materialCosts: { quang_sat: 3, than_cui: 2 },
    congTuongExpGain: 100,
  },
  innate: {
    realmId: 'innate',
    tierIndex: 1,
    minCongTuongScore: 50,
    activityEnergyCost: 20,
    baseSilverCost: 240,
    materialCosts: { tinh_luyen_thiet: 4, go_than: 2 },
    congTuongExpGain: 140,
  },
  grandmaster: {
    realmId: 'grandmaster',
    tierIndex: 2,
    minCongTuongScore: 100,
    activityEnergyCost: 25,
    baseSilverCost: 680,
    materialCosts: { huyen_thiet_tinh: 4, doan_bao_thach: 2 },
    congTuongExpGain: 180,
  },
  great_grandmaster: {
    realmId: 'great_grandmaster',
    tierIndex: 3,
    minCongTuongScore: 150,
    activityEnergyCost: 30,
    baseSilverCost: 1_600,
    materialCosts: { thien_tinh_thiet: 4, hoa_vi_phoi: 1 },
    congTuongExpGain: 240,
  },
}

const RARITY_WEIGHTS_BY_BRACKET: Readonly<
  Record<'apprentice' | 'journeyman' | 'artisan' | 'master_smith', readonly (readonly [EquipmentRarity, number])[]>
> = {
  apprentice: [
    ['common', 38],
    ['uncommon', 38],
    ['rare', 18],
    ['epic', 5],
    ['legendary', 1],
  ],
  journeyman: [
    ['common', 16],
    ['uncommon', 36],
    ['rare', 30],
    ['epic', 14],
    ['legendary', 4],
  ],
  artisan: [
    ['common', 4],
    ['uncommon', 22],
    ['rare', 38],
    ['epic', 26],
    ['legendary', 10],
  ],
  master_smith: [
    ['common', 3],
    ['uncommon', 11],
    ['rare', 32],
    ['epic', 34],
    ['legendary', 20],
  ],
}

function clampRoll01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

function resolveRarityGradeMultiplier(rarity: EquipmentRarity, grade: CraftMinigameGrade): number {
  if (grade === 'good') {
    if (rarity === 'rare') return 1.25
    if (rarity === 'epic') return 1.45
    if (rarity === 'legendary') return 1.5
    return 1
  }
  if (grade === 'perfect') {
    if (rarity === 'common') return 0
    if (rarity === 'epic') return 2.2
    if (rarity === 'legendary') return 2.8
    return 1
  }
  return 1
}

function rollCraftedRarity(
  congTuongScore: number,
  rng: () => number,
  minigameGrade: CraftMinigameGrade = 'pass',
): EquipmentRarity {
  const rollOnce = (): EquipmentRarity => {
    const bracketId = resolveCongTuongForgePerks(congTuongScore).bracketId
    const table = RARITY_WEIGHTS_BY_BRACKET[bracketId].map(([rarity, weight]) => [
      rarity,
      weight * resolveRarityGradeMultiplier(rarity, minigameGrade),
    ] as const)
    const total = table.reduce((sum, [, w]) => sum + w, 0)
    let pick = clampRoll01(rng) * total
    for (const [rarity, weight] of table) {
      if (weight <= 0) continue
      pick -= weight
      if (pick < 0) return rarity
    }
    return 'rare'
  }
  const first = rollOnce()
  if (minigameGrade !== 'perfect') return first
  const second = rollOnce()
  return EQUIPMENT_RARITIES.indexOf(second) > EQUIPMENT_RARITIES.indexOf(first) ? second : first
}

export function computeRealForgeSilverCost(realmId: LiveForgeRealmId, congTuongScore: number): number {
  const recipe = REAL_FORGE_RECIPES[realmId]
  const discount = resolveCongTuongForgePerks(congTuongScore).silverFeeDiscountRate
  return Math.max(10, Math.round(recipe.baseSilverCost * (1 - discount)))
}

export function resolveRealForgeMaterialCosts(
  realmId: LiveForgeRealmId,
  slotId: CombatEquipmentSlotId,
): Readonly<Record<string, number>> {
  const recipe = REAL_FORGE_RECIPES[realmId]
  const silkReq = resolveSilkTailoringMaterial(recipe.tierIndex, slotId)
  if (!silkReq) return { ...recipe.materialCosts }
  const adjusted: Record<string, number> = { ...recipe.materialCosts }
  const entries = Object.entries(adjusted)
  if (entries.length > 0) {
    const [leadMat, leadQty] = entries[0]!
    if (leadQty > 1) adjusted[leadMat] = leadQty - 1
  }
  adjusted[silkReq.materialId] = (adjusted[silkReq.materialId] ?? 0) + silkReq.qty
  return adjusted
}

export interface ExecuteRealForgeInput {
  readonly slice: EquipmentSlice
  readonly blueprintId: string
  readonly slotId?: CombatEquipmentSlotId
  readonly weaponType?: WeaponQualificationKey
  readonly mineralId?: string
  readonly minigameGrade?: CraftMinigameGrade
  readonly congTuongScore: number
  readonly availableActivityEnergy: number
  readonly instanceId: string
  readonly rng?: () => number
}

export interface ExecuteRealForgeResult {
  readonly ok: boolean
  readonly reason?:
    | 'missing_blueprint'
    | 'unknown_blueprint'
    | 'insufficient_blueprint'
    | 'invalid_slot'
    | 'slot_not_allowed_for_blueprint'
    | 'cong_tuong_score_too_low'
    | 'bag_full'
    | 'insufficient_activity_energy'
    | 'insufficient_silver'
    | 'insufficient_materials'
    | 'unknown_mineral'
    | 'insufficient_mineral'
  readonly item?: EquipmentItemInstance
  readonly recipe?: RealForgeRecipeSpec
  readonly silverSpent?: number
  readonly missingMaterialId?: string
  readonly blueprintConsumed?: string
  readonly mineralConsumed?: { readonly mineralId: string; readonly qty: number }
}

type ForgePrecheckOutcome =
  | { readonly ok: false; readonly failure: ExecuteRealForgeResult }
  | {
      readonly ok: true
      readonly blueprint: ForgeBlueprintDef
      readonly targetSlotId: CombatEquipmentSlotId
      readonly effectiveRecipe: RealForgeRecipeSpec
      readonly silverCost: number
      readonly mineralCost?: { readonly mineralId: string; readonly qty: number }
    }

function validateRealForgePreconditions(input: ExecuteRealForgeInput): ForgePrecheckOutcome {
  if (!input.blueprintId) {
    return { ok: false, failure: { ok: false, reason: 'missing_blueprint' } }
  }
  const blueprint = BLUEPRINT_BY_ID[input.blueprintId]
  if (!blueprint) {
    return { ok: false, failure: { ok: false, reason: 'unknown_blueprint' } }
  }
  const targetSlotId: CombatEquipmentSlotId = input.slotId ?? blueprint.allowedSlots[0]!
  if (!(SOCKETABLE_COMBAT_SLOTS as readonly string[]).includes(targetSlotId)) {
    return { ok: false, failure: { ok: false, reason: 'invalid_slot' } }
  }
  if (!blueprint.allowedSlots.includes(targetSlotId)) {
    return { ok: false, failure: { ok: false, reason: 'slot_not_allowed_for_blueprint' } }
  }
  const recipe = REAL_FORGE_RECIPES[blueprint.realmId]
  if ((input.slice.materials[blueprint.blueprintId] ?? 0) < 1) {
    return {
      ok: false,
      failure: {
        ok: false,
        reason: 'insufficient_blueprint',
        recipe,
        missingMaterialId: blueprint.blueprintId,
      },
    }
  }
  if (input.congTuongScore < recipe.minCongTuongScore) {
    return { ok: false, failure: { ok: false, reason: 'cong_tuong_score_too_low', recipe } }
  }
  if (
    input.slice.bag.length >= getEquipmentBagCapacity(input.slice) &&
    input.slice.overflowQueue.length >= EQUIPMENT_OVERFLOW_CAP
  ) {
    return { ok: false, failure: { ok: false, reason: 'bag_full', recipe } }
  }
  if (input.availableActivityEnergy + 1e-6 < recipe.activityEnergyCost) {
    return { ok: false, failure: { ok: false, reason: 'insufficient_activity_energy', recipe } }
  }
  const silverCost = computeRealForgeSilverCost(blueprint.realmId, input.congTuongScore)
  if (input.slice.silver < silverCost) {
    return { ok: false, failure: { ok: false, reason: 'insufficient_silver', recipe, silverSpent: silverCost } }
  }
  const materialCosts = resolveRealForgeMaterialCosts(blueprint.realmId, targetSlotId)
  const effectiveRecipe: RealForgeRecipeSpec = { ...recipe, materialCosts }
  for (const [matId, needed] of Object.entries(materialCosts)) {
    if ((input.slice.materials[matId] ?? 0) < needed) {
      return {
        ok: false,
        failure: { ok: false, reason: 'insufficient_materials', recipe: effectiveRecipe, missingMaterialId: matId },
      }
    }
  }
  if (input.mineralId !== undefined && input.mineralId !== '') {
    const mineral = PRECIOUS_MINERAL_BY_ID[input.mineralId]
    if (!mineral) {
      return { ok: false, failure: { ok: false, reason: 'unknown_mineral', recipe: effectiveRecipe } }
    }
    const mineralQty = getMineralForgeCostByTier(blueprint.tierIndex)
    if ((input.slice.materials[mineral.mineralId] ?? 0) < mineralQty) {
      return {
        ok: false,
        failure: {
          ok: false,
          reason: 'insufficient_mineral',
          recipe: effectiveRecipe,
          missingMaterialId: mineral.mineralId,
        },
      }
    }
    return {
      ok: true,
      blueprint,
      targetSlotId,
      effectiveRecipe,
      silverCost,
      mineralCost: { mineralId: mineral.mineralId, qty: mineralQty },
    }
  }
  return { ok: true, blueprint, targetSlotId, effectiveRecipe, silverCost }
}

export function executeRealEquipmentForge(input: ExecuteRealForgeInput): ExecuteRealForgeResult {
  const precheck = validateRealForgePreconditions(input)
  if (!precheck.ok) return precheck.failure
  const { blueprint, targetSlotId, effectiveRecipe, silverCost, mineralCost } = precheck
  const grade = normalizeCraftMinigameGrade(input.minigameGrade)
  const rng = input.rng ?? Math.random
  const rarity = rollCraftedRarity(input.congTuongScore, rng, grade)
  const tierIndex = getRealmTierIndex(blueprint.realmId)
  const resolvedWeaponType: WeaponQualificationKey | undefined =
    targetSlotId === 'weapon' ? (blueprint.fixedWeaponType ?? input.weaponType ?? 'sword') : undefined

  const templateId =
    blueprint.bespokeTemplateId ??
    (resolvedWeaponType ? `crafted_weapon_${resolvedWeaponType}_t${tierIndex}` : `crafted_${targetSlotId}_t${tierIndex}`)
  const nameKey =
    blueprint.bespokeTemplateId !== undefined
      ? `equipment.items.${blueprint.bespokeTemplateId}.name`
      : resolvedWeaponType
        ? `equipment.items.crafted_weapon_${resolvedWeaponType}_t${tierIndex}.name`
        : `equipment.items.crafted_${targetSlotId}_t${tierIndex}.name`

  const gradeMinRollFrac = grade === 'perfect' ? 0.65 : grade === 'good' ? 0.35 : 0
  const item = createEquipmentItemInstance({
    instanceId: input.instanceId,
    templateId,
    nameKey,
    slotId: targetSlotId,
    ...(resolvedWeaponType ? { weaponType: resolvedWeaponType } : {}),
    tierIndex,
    rarity,
    origin: 'crafted',
    tierOrigin: blueprint.kind === 'masterwork' ? 'masterwork_blueprint' : 'basic_blueprint',
    blueprintId: blueprint.blueprintId,
    ...(blueprint.passiveId ? { blueprintPassiveId: blueprint.passiveId } : {}),
    ...(mineralCost ? { infusedMineralId: mineralCost.mineralId } : {}),
    rng,
    subAffixRollOptions: {
      minSubAffixCount: blueprint.kind === 'masterwork' ? 2 : 1,
      maxSubAffixCount: 4,
      ...(gradeMinRollFrac > 0 ? { minRollFrac: gradeMinRollFrac } : {}),
      ...(grade === 'perfect' ? { biasHighAffixCount: true } : {}),
    },
  })

  const added = addEquipmentToBag(input.slice, item)
  if (!added.ok) {
    return { ok: false, reason: 'bag_full', recipe: effectiveRecipe }
  }

  input.slice.silver -= silverCost
  input.slice.materials[blueprint.blueprintId] = Math.max(
    0,
    (input.slice.materials[blueprint.blueprintId] ?? 0) - 1,
  )
  for (const [matId, needed] of Object.entries(effectiveRecipe.materialCosts)) {
    input.slice.materials[matId] = Math.max(0, (input.slice.materials[matId] ?? 0) - needed)
  }
  if (mineralCost) {
    input.slice.materials[mineralCost.mineralId] = Math.max(
      0,
      (input.slice.materials[mineralCost.mineralId] ?? 0) - mineralCost.qty,
    )
  }

  return {
    ok: true,
    item,
    recipe: effectiveRecipe,
    silverSpent: silverCost,
    blueprintConsumed: blueprint.blueprintId,
    ...(mineralCost ? { mineralConsumed: mineralCost } : {}),
  }
}
