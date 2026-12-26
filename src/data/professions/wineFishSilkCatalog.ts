// Canonical Wuxia v3.2 catalog for Du Tien Dao farm crops, Tuu Phuong wines,
// island fishing species, and silkworm sericulture (grounded in classic Wuxia RPG lore).
// Pure immutable data + deterministic roll helpers (0 Vue, 0 Three.js, 0 orchestration imports).

import type { EquipmentRarity } from '../../core/contracts/equipment'
import type { ProfessionConsumableDef } from '../../core/contracts/professionEconomy'
import type { StatKey, StatModifier } from '../../core/contracts/stats'
import type { ZoneId } from '../../core/foundation/ids'

export interface FarmCropDef {
  readonly id: string
  readonly seedId: string
  readonly nameKey: string
  readonly seedNameKey: string
  readonly rarity: EquipmentRarity
  readonly realmTier: 1 | 2
  readonly growMinutes: number
  readonly harvestHoatLuc: number
  readonly harvestYieldMin: number
  readonly harvestYieldMax: number
  readonly worldZones: readonly ZoneId[]
  readonly iconPath: string
  readonly starterMerchantPrice: number
}

export interface WineIngredientEntry {
  readonly itemId: string
  readonly qty: number
}

export interface WuxiaWineRecipeDef {
  readonly id: string
  readonly outputItemId: string
  readonly outputQty: number
  readonly nameKey: string
  readonly descKey: string
  readonly rarity: EquipmentRarity
  readonly requiredProfLevel: number
  readonly hoatLucCost: number
  readonly silverCost: number
  readonly profExpGain: number
  readonly ingredients: readonly WineIngredientEntry[]
  readonly isAlcohol: true
  readonly cooldownSec: number
  readonly moodRecovery: number
  readonly insightGain: number
  readonly chuThienInsightGainPct: number
  readonly durationSeconds: number
  readonly insightBonusMultiplier: number
  readonly statModifiers: readonly StatModifier[]
}

export interface IslandFishDef {
  readonly id: string
  readonly nameKey: string
  readonly descKey: string
  readonly rarity: EquipmentRarity
  readonly isMeat: true
  readonly sellSilver: number
  readonly moodRecovery: number
  readonly hpRecovery: number
  readonly baseWeight: number
  readonly luckWeightBonus: number
}

export const ISLAND_FISHING_HOAT_LUC_COST = 10
export const WUXIA_WINE_COOLDOWN_SEC = 60
export const WUXIA_WINE_DURATION_SEC = 1_800

function makeCrop(
  id: string,
  rarity: EquipmentRarity,
  realmTier: 1 | 2,
  growMinutes: number,
  harvestHoatLuc: number,
  harvestYieldMin: number,
  harvestYieldMax: number,
  starterMerchantPrice: number,
  worldZones: readonly ZoneId[],
): FarmCropDef {
  return {
    id,
    seedId: `seed_${id}`,
    nameKey: `materials.${id}`,
    seedNameKey: `materials.seed_${id}`,
    rarity,
    realmTier,
    growMinutes,
    harvestHoatLuc,
    harvestYieldMin,
    harvestYieldMax,
    worldZones,
    iconPath: `/assets/ui/wuxia-ui/icons/items/materials/${id}.png`,
    starterMerchantPrice,
  }
}

export const FARM_CROPS_CATALOG: readonly FarmCropDef[] = [
  makeCrop('cao_luong', 'common', 1, 5, 4, 3, 5, 25, ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam']),
  makeCrop('gao_nep', 'common', 1, 6, 4, 3, 5, 28, ['town_gia_hung', 'road_so_cap_giang_nam', 'town_lac_duong']),
  makeCrop('thanh_mai', 'uncommon', 2, 10, 6, 2, 4, 45, ['town_gia_hung', 'sect_vo_dang', 'sect_dao_hoa_dao']),
]

export const FARM_CROPS_BY_ID: ReadonlyMap<string, FarmCropDef> = new Map(
  FARM_CROPS_CATALOG.map((crop) => [crop.id, crop]),
)
export const FARM_CROPS_BY_SEED_ID: ReadonlyMap<string, FarmCropDef> = new Map(
  FARM_CROPS_CATALOG.map((crop) => [crop.seedId, crop]),
)

function makeWineBuff(sourceId: string, stat: StatKey, flat: number): StatModifier {
  return { id: `buff_${sourceId}_${stat}`, sourceId, sourceType: 'buff', stat, flat }
}

function makeWine(
  outputItemId: string,
  rarity: EquipmentRarity,
  requiredProfLevel: number,
  hoatLucCost: number,
  silverCost: number,
  profExpGain: number,
  ingredients: readonly WineIngredientEntry[],
  effect: {
    readonly mood: number
    readonly chuThienPct: number
    readonly buffs: readonly (readonly [StatKey, number])[]
  },
): WuxiaWineRecipeDef {
  return {
    id: `recipe_${outputItemId}`,
    outputItemId,
    outputQty: 1,
    nameKey: `materials.${outputItemId}`,
    descKey: `equipment.storage.desc.${outputItemId}`,
    rarity,
    requiredProfLevel,
    hoatLucCost,
    silverCost,
    profExpGain,
    ingredients,
    isAlcohol: true,
    cooldownSec: WUXIA_WINE_COOLDOWN_SEC,
    moodRecovery: effect.mood,
    insightGain: 0,
    chuThienInsightGainPct: effect.chuThienPct,
    durationSeconds: WUXIA_WINE_DURATION_SEC,
    insightBonusMultiplier: Number((1 + effect.chuThienPct).toFixed(4)),
    statModifiers: effect.buffs.map(([stat, flat]) => makeWineBuff(outputItemId, stat, flat)),
  }
}

export const WUXIA_WINE_RECIPES: readonly WuxiaWineRecipeDef[] = [
  makeWine('ruou_thieu_dao_tu', 'common', 0, 8, 20, 55, [{ itemId: 'cao_luong', qty: 3 }], {
    mood: 10, chuThienPct: 0.08, buffs: [['might', 18], ['strength', 6]],
  }),
  makeWine('ruou_nu_nhi_hong', 'uncommon', 15, 10, 40, 80, [{ itemId: 'gao_nep', qty: 3 }, { itemId: 'thanh_mai', qty: 1 }], {
    mood: 14, chuThienPct: 0.12, buffs: [['maxHp', 260], ['hpRegenPerSecond', 8]],
  }),
  makeWine('ruou_truc_diep_thanh', 'uncommon', 35, 10, 55, 105, [{ itemId: 'gao_nep', qty: 2 }, { itemId: 'cam_thao', qty: 2 }], {
    mood: 16, chuThienPct: 0.15, buffs: [['mpRegenPerSecond', 5], ['dexterity', 10]],
  }),
  makeWine('ruou_do_khang', 'rare', 70, 12, 90, 145, [{ itemId: 'cao_luong', qty: 3 }, { itemId: 'phuc_linh', qty: 2 }], {
    mood: 20, chuThienPct: 0.2, buffs: [['might', 36], ['critRating', 60]],
  }),
  makeWine('ruou_hau_nhi', 'epic', 110, 14, 140, 190, [{ itemId: 'thanh_mai', qty: 3 }, { itemId: 'hoang_tinh', qty: 2 }], {
    mood: 24, chuThienPct: 0.25, buffs: [['maxHp', 480], ['speed', 10], ['critRating', 90]],
  }),
  makeWine(
    'ruou_tuy_sinh_mong_tu',
    'legendary',
    150,
    18,
    240,
    260,
    [{ itemId: 'cao_luong', qty: 3 }, { itemId: 'thien_son_tuyet_lien', qty: 1 }, { itemId: 'linh_chi', qty: 1 }],
    { mood: 30, chuThienPct: 0.32, buffs: [['might', 65], ['critRating', 130], ['mpRegenPerSecond', 8]] },
  ),
]

export const WUXIA_WINE_RECIPES_BY_ID: ReadonlyMap<string, WuxiaWineRecipeDef> = new Map(
  WUXIA_WINE_RECIPES.map((recipe) => [recipe.id, recipe]),
)

export const WUXIA_WINE_RECIPES_BY_OUTPUT_ID: ReadonlyMap<string, WuxiaWineRecipeDef> = new Map(
  WUXIA_WINE_RECIPES.map((recipe) => [recipe.outputItemId, recipe]),
)

export const WUXIA_WINE_CONSUMABLES: readonly ProfessionConsumableDef[] = WUXIA_WINE_RECIPES.map((recipe) => ({
  consumableId: recipe.outputItemId,
  nameKey: recipe.nameKey,
  isAlcohol: true,
  durationSeconds: recipe.durationSeconds,
  insightGain: 0,
  insightBonusMultiplier: recipe.insightBonusMultiplier,
  statModifiers: recipe.statModifiers,
}))

export interface WuxiaVegetarianDishRecipeDef {
  readonly id: string
  readonly outputItemId: string
  readonly outputQty: number
  readonly nameKey: string
  readonly descKey: string
  readonly rarity: EquipmentRarity
  readonly requiredProfLevel: number
  readonly hoatLucCost: number
  readonly silverCost: number
  readonly profExpGain: number
  readonly ingredients: readonly WineIngredientEntry[]
  readonly isAlcohol: false
  readonly isMeat: false
  readonly moodRecovery: number
  readonly hpRestoreFlat: number
  readonly mpRestoreFlat: number
}

export const WUXIA_VEGETARIAN_RECIPES: readonly WuxiaVegetarianDishRecipeDef[] = [
  {
    id: 'recipe_com_chay_tinh_tam',
    outputItemId: 'com_chay_tinh_tam',
    outputQty: 1,
    nameKey: 'materials.com_chay_tinh_tam',
    descKey: 'equipment.storage.desc.com_chay_tinh_tam',
    rarity: 'common',
    requiredProfLevel: 0,
    hoatLucCost: 6,
    silverCost: 10,
    profExpGain: 40,
    ingredients: [
      { itemId: 'gao_nep', qty: 2 },
      { itemId: 'cao_luong', qty: 1 },
    ],
    isAlcohol: false,
    isMeat: false,
    moodRecovery: 14,
    hpRestoreFlat: 180,
    mpRestoreFlat: 45,
  },
  {
    id: 'recipe_thanh_tam_tra',
    outputItemId: 'thanh_tam_tra',
    outputQty: 1,
    nameKey: 'materials.thanh_tam_tra',
    descKey: 'equipment.storage.desc.thanh_tam_tra',
    rarity: 'uncommon',
    requiredProfLevel: 20,
    hoatLucCost: 8,
    silverCost: 18,
    profExpGain: 60,
    ingredients: [
      { itemId: 'cam_thao', qty: 2 },
      { itemId: 'duong_quy', qty: 1 },
    ],
    isAlcohol: false,
    isMeat: false,
    moodRecovery: 20,
    hpRestoreFlat: 240,
    mpRestoreFlat: 80,
  },
]

export const WUXIA_VEGETARIAN_RECIPES_BY_ID: ReadonlyMap<string, WuxiaVegetarianDishRecipeDef> = new Map(
  WUXIA_VEGETARIAN_RECIPES.map((recipe) => [recipe.id, recipe]),
)

export const WUXIA_VEGETARIAN_RECIPES_BY_OUTPUT_ID: ReadonlyMap<string, WuxiaVegetarianDishRecipeDef> = new Map(
  WUXIA_VEGETARIAN_RECIPES.map((recipe) => [recipe.outputItemId, recipe]),
)

function makeFish(
  id: string,
  rarity: EquipmentRarity,
  sellSilver: number,
  moodRecovery: number,
  hpRecovery: number,
  baseWeight: number,
  luckWeightBonus: number,
): IslandFishDef {
  return {
    id,
    nameKey: `materials.${id}`,
    descKey: `equipment.storage.desc.${id}`,
    rarity,
    isMeat: true,
    sellSilver,
    moodRecovery,
    hpRecovery,
    baseWeight,
    luckWeightBonus,
  }
}

export const ISLAND_FISH_CATALOG: readonly IslandFishDef[] = [
  makeFish('ca_chep_thanh_giang', 'common', 10, 16, 360, 42, 0),
  makeFish('ca_tram_co', 'common', 14, 20, 440, 32, 0),
  makeFish('ca_loc_hac_thuy', 'uncommon', 24, 28, 640, 16, 6),
  makeFish('ngan_ngu_thai_ho', 'rare', 44, 40, 1000, 7, 10),
  makeFish('ca_que_kim_tuyen', 'epic', 72, 56, 1600, 3, 12),
]

export const ISLAND_FISH_BY_ID: ReadonlyMap<string, IslandFishDef> = new Map(
  ISLAND_FISH_CATALOG.map((fish) => [fish.id, fish]),
)

function clampUnit01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.5
  return Math.max(0, Math.min(0.999999, raw))
}

export type IslandFishingMinigameGrade = 'pass' | 'good' | 'perfect'
export type FishingDockTierInput = 'standard' | 'spirit_shoal'
export type FishingPerfectBonusMaterialId = 'han_thiet' | 'thanh_ngoc_tuy'

function computeGradeFishWeight(
  fish: IslandFishDef,
  luckFactor: number,
  grade: IslandFishingMinigameGrade,
  dockTier: FishingDockTierInput,
  speciesMult: number,
): number {
  let weight = (fish.baseWeight + fish.luckWeightBonus * luckFactor) * Math.max(0.1, speciesMult)
  if (grade === 'perfect') {
    if (fish.rarity === 'epic') weight *= 1.65
    else if (fish.rarity === 'rare') weight *= 1.35
    else if (fish.rarity === 'uncommon') weight *= 1.15
  } else if (grade === 'good') {
    if (fish.rarity === 'epic') weight *= 1.25
    else if (fish.rarity === 'rare') weight *= 1.18
  }
  if (dockTier === 'spirit_shoal') {
    if (fish.rarity === 'epic') weight *= 3.1
    else if (fish.rarity === 'rare') weight *= 2.35
    else if (fish.rarity === 'uncommon') weight *= 1.45
  }
  return weight
}

export function rollIslandFishCatch(input: {
  readonly homesteadLevel?: number
  readonly fuYuan: number
  readonly minigameGrade?: IslandFishingMinigameGrade
  readonly dockTier?: FishingDockTierInput
  readonly speciesWeightMultipliers?: Readonly<Record<string, number>>
  readonly rng: () => number
}): {
  readonly fish: IslandFishDef
  readonly qty: 1 | 2
  readonly bonusMaterialId: FishingPerfectBonusMaterialId | null
} {
  // Zero island-level scaling: fishing luck scales from Fu Yuan (0..100), manual catch grade, and regional/shoal weights.
  const grade = input.minigameGrade ?? 'pass'
  const dockTier = input.dockTier ?? 'standard'
  const rawFuYuan = Math.max(0, Math.min(100, Number.isFinite(input.fuYuan) ? input.fuYuan : 0))
  const effectiveFuYuan = grade === 'perfect' ? Math.min(165, rawFuYuan + 65) : grade === 'good' ? Math.min(130, rawFuYuan + 30) : rawFuYuan
  const luckFactor = effectiveFuYuan / 100

  const weights = ISLAND_FISH_CATALOG.map((fish) =>
    computeGradeFishWeight(fish, luckFactor, grade, dockTier, input.speciesWeightMultipliers?.[fish.id] ?? 1),
  )
  const totalWeight = weights.reduce((acc, w) => acc + w, 0)
  let pick = clampUnit01(input.rng) * totalWeight
  let selected = ISLAND_FISH_CATALOG[0]!
  for (let i = 0; i < ISLAND_FISH_CATALOG.length; i += 1) {
    pick -= weights[i]!
    if (pick < 0) {
      selected = ISLAND_FISH_CATALOG[i]!
      break
    }
  }
  const doubleChance = Math.min(0.85, 0.35 + 0.3 * Math.min(1, rawFuYuan / 100))
  const baseQty: 1 | 2 = clampUnit01(input.rng) < doubleChance ? 2 : 1
  if (grade === 'perfect') {
    const artifactChance = dockTier === 'spirit_shoal' ? 0.28 : 0.12
    const rollArtifact = clampUnit01(input.rng)
    const bonusMaterialId: FishingPerfectBonusMaterialId | null =
      rollArtifact < artifactChance
        ? clampUnit01(input.rng) < 0.55
          ? 'han_thiet'
          : 'thanh_ngoc_tuy'
        : null
    return { fish: selected, qty: 2, bonusMaterialId }
  }
  if (grade === 'good' && clampUnit01(input.rng) < 0.3) {
    return { fish: selected, qty: 2, bonusMaterialId: null }
  }
  return { fish: selected, qty: baseQty, bonusMaterialId: null }
}
