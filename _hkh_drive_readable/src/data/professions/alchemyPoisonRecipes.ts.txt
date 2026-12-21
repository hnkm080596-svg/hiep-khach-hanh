// Canonical 24 Wuxia Alchemy (Lo Dan: 18 y_thuat) and Poison (Doc That: 6 doc_thuat) recipes (v3.2 #3 + A4).
// Profession EXP is strictly earned by crafting real recipes with Hoat Luc, real herbs, and Silver.

import type { EquipmentRarity } from '../../core/contracts/equipment'
import type { Layer0BaseStatKey } from '../../core/stats/CompactRealmCaps'
import { LIFETIME_LUC_CAN_ELIXIR_CAP } from './realHerbsCatalog'

export type AlchemyPoisonProfessionId = 'y_thuat' | 'doc_thuat'
export type AlchemyPoisonCategory =
  | 'combat_heal'
  | 'combat_mp'
  | 'detox_buff'
  | 'luc_can_elixir'
  | 'combat_poison'

export type PoisonDeliveryMode = 'blade_coating' | 'throwable_venom'

export interface RecipeIngredientSpec {
  readonly itemId: string
  readonly qty: number
}

export interface PoisonDotSpec {
  readonly effectId: string
  readonly dpsMightRatio: number
  readonly durationSec: number
  readonly maxStacks: number
  readonly healCutFraction?: number
}

export interface PoisonDebuffsSpec {
  readonly slowFraction?: number
  readonly slowDurationSec?: number
  readonly healCutFraction?: number
  readonly healCutDurationSec?: number
  readonly attackSlowFraction?: number
  readonly attackSlowDurationSec?: number
  readonly armorShredFraction?: number
  readonly armorShredDurationSec?: number
  readonly finalTickStaggerSec?: number
  readonly respectsBossStaggerImmunity?: boolean
}

export interface AlchemyPoisonEffectSpec {
  readonly usableInCombat: boolean
  readonly cooldownSec?: number
  readonly hpRestoreFlat?: number
  readonly hpRestorePctMax?: number
  readonly mpRestoreFlat?: number
  readonly mpRestorePctMax?: number
  readonly hotPctMaxPerTurn?: number
  readonly hotDurationSec?: number
  readonly mpRegenPerSec?: number
  readonly cleanseDebuffCount?: number
  readonly cleanseAllPoisonsAndHealCut?: boolean
  readonly cleanseAllDebuffs?: boolean
  readonly poisonImmuneSec?: number
  readonly debuffImmuneSec?: number
  readonly statLayer?: 3
  readonly tempFlatStats?: Readonly<Record<string, number>>
  readonly tempPctStats?: Readonly<Record<string, number>>
  readonly buffDurationSec?: number
  readonly permanentLucCanStatKey?: Layer0BaseStatKey
  readonly permanentStatDelta?: number
  readonly sharedLifetimeCapMax?: number
  readonly respectsRealmLayer0SubCap?: boolean
  readonly deliveryMode?: PoisonDeliveryMode
  readonly coatingDurationSec?: number
  readonly procIcdSec?: number
  readonly castRangeMeters?: number
  readonly aoeRadiusMeters?: number
  readonly pianxiang?: 'du'
  readonly dot?: PoisonDotSpec
  readonly debuffs?: PoisonDebuffsSpec
}

export interface AlchemyPoisonRecipeDef {
  readonly id: string
  readonly profession: AlchemyPoisonProfessionId
  readonly category: AlchemyPoisonCategory
  readonly rarity: EquipmentRarity
  readonly nameKey: string
  readonly descKey: string
  readonly iconPath: string
  readonly requiredProfLevel: number
  readonly hoatLucCost: number
  readonly silverCost: number
  readonly profExpGain: number
  readonly ingredients: readonly RecipeIngredientSpec[]
  readonly outputItemId: string
  readonly outputQty: number
  readonly effect: AlchemyPoisonEffectSpec
}

function resolveRecipeIcon(outputItemId: string): string {
  return `/assets/ui/wuxia-ui/icons/items/consumables/${outputItemId}.png`
}

function resolveRecipeRarity(requiredProfLevel: number): EquipmentRarity {
  if (requiredProfLevel >= 145) return 'legendary'
  if (requiredProfLevel >= 95) return 'epic'
  if (requiredProfLevel >= 40) return 'rare'
  if (requiredProfLevel >= 10) return 'uncommon'
  return 'common'
}

function makeRecipe(
  spec: Omit<AlchemyPoisonRecipeDef, 'nameKey' | 'descKey' | 'iconPath' | 'rarity'> & {
    readonly rarity?: EquipmentRarity
  },
): AlchemyPoisonRecipeDef {
  return {
    ...spec,
    rarity: spec.rarity ?? resolveRecipeRarity(spec.requiredProfLevel),
    nameKey: `materials.${spec.outputItemId}`,
    descKey: `equipment.storage.desc.${spec.outputItemId}`,
    iconPath: resolveRecipeIcon(spec.outputItemId),
  }
}

export const ALCHEMY_POISON_RECIPES: readonly AlchemyPoisonRecipeDef[] = [
  // --- Y Thuat: Combat Heal (4) ---
  makeRecipe({
    id: 'recipe_kim_sang_duoc',
    profession: 'y_thuat',
    category: 'combat_heal',
    requiredProfLevel: 0,
    hoatLucCost: 8,
    silverCost: 25,
    profExpGain: 50,
    ingredients: [{ itemId: 'tam_that', qty: 2 }, { itemId: 'cam_thao', qty: 2 }],
    outputItemId: 'kim_sang_duoc',
    outputQty: 2,
    effect: { usableInCombat: true, cooldownSec: 12, hpRestoreFlat: 350, hpRestorePctMax: 0.12 },
  }),
  makeRecipe({
    id: 'recipe_tieu_hoan_dan',
    profession: 'y_thuat',
    category: 'combat_heal',
    requiredProfLevel: 35,
    hoatLucCost: 10,
    silverCost: 60,
    profExpGain: 85,
    ingredients: [{ itemId: 'duong_quy', qty: 2 }, { itemId: 'tam_that', qty: 2 }, { itemId: 'dan_sam', qty: 1 }],
    outputItemId: 'tieu_hoan_dan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 18,
      hpRestoreFlat: 900,
      hpRestorePctMax: 0.18,
      hotPctMaxPerTurn: 0.04,
      hotDurationSec: 6,
    },
  }),
  makeRecipe({
    id: 'recipe_cuu_hoa_ngoc_lo_hoan',
    profession: 'y_thuat',
    category: 'combat_heal',
    requiredProfLevel: 95,
    hoatLucCost: 14,
    silverCost: 150,
    profExpGain: 140,
    ingredients: [{ itemId: 'kim_ngan_hoa', qty: 3 }, { itemId: 'ha_thu_o', qty: 2 }, { itemId: 'nhan_sam', qty: 1 }],
    outputItemId: 'cuu_hoa_ngoc_lo_hoan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 25,
      hpRestoreFlat: 2200,
      hpRestorePctMax: 0.28,
      mpRestorePctMax: 0.15,
      hotPctMaxPerTurn: 0.05,
      hotDurationSec: 6,
    },
  }),
  makeRecipe({
    id: 'recipe_sinh_sinh_tao_hoa_dan',
    profession: 'y_thuat',
    category: 'combat_heal',
    requiredProfLevel: 155,
    hoatLucCost: 20,
    silverCost: 360,
    profExpGain: 220,
    ingredients: [{ itemId: 'nhan_sam', qty: 2 }, { itemId: 'linh_chi', qty: 1 }, { itemId: 'thien_son_tuyet_lien', qty: 1 }, { itemId: 'dong_trung_ha_thao', qty: 1 }],
    outputItemId: 'sinh_sinh_tao_hoa_dan',
    outputQty: 1,
    effect: {
      usableInCombat: true,
      cooldownSec: 40,
      hpRestorePctMax: 0.55,
      mpRestorePctMax: 0.35,
      cleanseDebuffCount: 2,
      hotPctMaxPerTurn: 0.06,
      hotDurationSec: 6,
    },
  }),
  // --- Y Thuat: Combat MP (4) ---
  makeRecipe({
    id: 'recipe_thua_khi_am',
    profession: 'y_thuat',
    category: 'combat_mp',
    requiredProfLevel: 10,
    hoatLucCost: 8,
    silverCost: 25,
    profExpGain: 55,
    ingredients: [{ itemId: 'cam_thao', qty: 2 }, { itemId: 'duong_quy', qty: 2 }],
    outputItemId: 'thua_khi_am',
    outputQty: 2,
    effect: { usableInCombat: true, cooldownSec: 12, mpRestoreFlat: 80, mpRestorePctMax: 0.2 },
  }),
  makeRecipe({
    id: 'recipe_sinh_mach_dan',
    profession: 'y_thuat',
    category: 'combat_mp',
    requiredProfLevel: 45,
    hoatLucCost: 10,
    silverCost: 65,
    profExpGain: 90,
    ingredients: [{ itemId: 'cam_thao', qty: 3 }, { itemId: 'phuc_linh', qty: 2 }, { itemId: 'dan_sam', qty: 1 }],
    outputItemId: 'sinh_mach_dan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 18,
      mpRestoreFlat: 160,
      mpRestorePctMax: 0.35,
      mpRegenPerSec: 6,
      buffDurationSec: 8,
    },
  }),
  makeRecipe({
    id: 'recipe_dai_hoan_dan',
    profession: 'y_thuat',
    category: 'combat_mp',
    requiredProfLevel: 105,
    hoatLucCost: 15,
    silverCost: 180,
    profExpGain: 155,
    ingredients: [{ itemId: 'hoang_tinh', qty: 2 }, { itemId: 'nhan_sam', qty: 2 }, { itemId: 'phuc_linh', qty: 2 }],
    outputItemId: 'dai_hoan_dan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 28,
      mpRestorePctMax: 0.5,
      hpRestorePctMax: 0.3,
      tempPctStats: { mpCostReductionRate: 0.1 },
      buffDurationSec: 10,
    },
  }),
  makeRecipe({
    id: 'recipe_thien_linh_nguyen_duong_dan',
    profession: 'y_thuat',
    category: 'combat_mp',
    requiredProfLevel: 160,
    hoatLucCost: 18,
    silverCost: 340,
    profExpGain: 210,
    ingredients: [{ itemId: 'dong_trung_ha_thao', qty: 2 }, { itemId: 'nhan_sam', qty: 2 }, { itemId: 'linh_chi', qty: 1 }],
    outputItemId: 'thien_linh_nguyen_duong_dan',
    outputQty: 1,
    effect: {
      usableInCombat: true,
      cooldownSec: 38,
      mpRestorePctMax: 0.8,
      mpRegenPerSec: 14,
      tempPctStats: { internalDamageBonusPct: 0.12 },
      buffDurationSec: 10,
    },
  }),
  // --- Y Thuat: Detox & Temp Combat Buff (4) ---
  makeRecipe({
    id: 'recipe_thanh_tam_giai_doc_dan',
    profession: 'y_thuat',
    category: 'detox_buff',
    requiredProfLevel: 20,
    hoatLucCost: 9,
    silverCost: 45,
    profExpGain: 70,
    ingredients: [{ itemId: 'kim_ngan_hoa', qty: 3 }, { itemId: 'cam_thao', qty: 2 }, { itemId: 'phuc_linh', qty: 1 }],
    outputItemId: 'thanh_tam_giai_doc_dan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 22,
      cleanseAllPoisonsAndHealCut: true,
      poisonImmuneSec: 12,
      tempPctStats: { ailmentResistPercent: 0.35 },
      buffDurationSec: 12,
    },
  }),
  makeRecipe({
    id: 'recipe_dai_luc_ho_cot_hoan',
    profession: 'y_thuat',
    category: 'detox_buff',
    requiredProfLevel: 55,
    hoatLucCost: 12,
    silverCost: 95,
    profExpGain: 105,
    ingredients: [{ itemId: 'duong_quy', qty: 2 }, { itemId: 'tam_that', qty: 2 }, { itemId: 'dan_sam', qty: 2 }, { itemId: 'phu_tu', qty: 1 }],
    outputItemId: 'dai_luc_ho_cot_hoan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 60,
      statLayer: 3,
      tempFlatStats: { tiLi: 15 },
      tempPctStats: { externalDamageBonusPct: 0.12, damageTakenReductionPct: 0.1 },
      buffDurationSec: 45,
    },
  }),
  makeRecipe({
    id: 'recipe_ngung_than_tu_khi_dan',
    profession: 'y_thuat',
    category: 'detox_buff',
    requiredProfLevel: 100,
    hoatLucCost: 14,
    silverCost: 140,
    profExpGain: 145,
    ingredients: [{ itemId: 'phuc_linh', qty: 2 }, { itemId: 'hoang_tinh', qty: 2 }, { itemId: 'ha_thu_o', qty: 2 }, { itemId: 'kim_ngan_hoa', qty: 2 }],
    outputItemId: 'ngung_than_tu_khi_dan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      cooldownSec: 60,
      statLayer: 3,
      tempFlatStats: { neiLi: 18 },
      tempPctStats: { internalDamageBonusPct: 0.12, critRate: 0.08, accuracy: 0.1 },
      buffDurationSec: 45,
    },
  }),
  makeRecipe({
    id: 'recipe_tuyet_lien_bang_tam_dan',
    profession: 'y_thuat',
    category: 'detox_buff',
    requiredProfLevel: 150,
    hoatLucCost: 18,
    silverCost: 300,
    profExpGain: 200,
    ingredients: [{ itemId: 'thien_son_tuyet_lien', qty: 1 }, { itemId: 'linh_chi', qty: 1 }, { itemId: 'kim_ngan_hoa', qty: 3 }],
    outputItemId: 'tuyet_lien_bang_tam_dan',
    outputQty: 1,
    effect: {
      usableInCombat: true,
      cooldownSec: 65,
      statLayer: 3,
      cleanseAllDebuffs: true,
      debuffImmuneSec: 8,
      tempPctStats: { allDamageBonusPct: 0.2, healingEffectiveness: 0.15 },
      buffDurationSec: 30,
    },
  }),
  // --- Y Thuat: Permanent Luc Can Elixirs (6, out-of-combat only, shared 0/12 cap) ---
  makeRecipe({
    id: 'recipe_man_luc_long_cot_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'epic',
    requiredProfLevel: 80,
    hoatLucCost: 18,
    silverCost: 220,
    profExpGain: 160,
    ingredients: [{ itemId: 'tam_that', qty: 3 }, { itemId: 'dan_sam', qty: 2 }, { itemId: 'hoang_tinh', qty: 2 }, { itemId: 'phu_tu', qty: 1 }],
    outputItemId: 'man_luc_long_cot_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'tiLi',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  makeRecipe({
    id: 'recipe_tat_phong_khinh_than_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'epic',
    requiredProfLevel: 80,
    hoatLucCost: 18,
    silverCost: 220,
    profExpGain: 160,
    ingredients: [{ itemId: 'duong_quy', qty: 3 }, { itemId: 'ha_thu_o', qty: 2 }, { itemId: 'kim_ngan_hoa', qty: 2 }, { itemId: 'hoang_tinh', qty: 1 }],
    outputItemId: 'tat_phong_khinh_than_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'shenFa',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  makeRecipe({
    id: 'recipe_thai_hu_can_cot_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'epic',
    requiredProfLevel: 110,
    hoatLucCost: 20,
    silverCost: 280,
    profExpGain: 185,
    ingredients: [{ itemId: 'linh_chi', qty: 1 }, { itemId: 'ha_thu_o', qty: 2 }, { itemId: 'hoang_tinh', qty: 2 }, { itemId: 'phuc_linh', qty: 2 }],
    outputItemId: 'thai_hu_can_cot_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'genGu',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  makeRecipe({
    id: 'recipe_uyen_hai_noi_tuc_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'epic',
    requiredProfLevel: 110,
    hoatLucCost: 20,
    silverCost: 280,
    profExpGain: 185,
    ingredients: [{ itemId: 'nhan_sam', qty: 2 }, { itemId: 'dong_trung_ha_thao', qty: 1 }, { itemId: 'phuc_linh', qty: 2 }, { itemId: 'cam_thao', qty: 3 }],
    outputItemId: 'uyen_hai_noi_tuc_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'neiLi',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  makeRecipe({
    id: 'recipe_minh_tam_kien_tinh_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'legendary',
    requiredProfLevel: 135,
    hoatLucCost: 22,
    silverCost: 350,
    profExpGain: 210,
    ingredients: [{ itemId: 'thien_son_tuyet_lien', qty: 1 }, { itemId: 'nhan_sam', qty: 1 }, { itemId: 'dan_sam', qty: 2 }, { itemId: 'kim_ngan_hoa', qty: 2 }],
    outputItemId: 'minh_tam_kien_tinh_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'zhiJue',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  makeRecipe({
    id: 'recipe_pha_vong_vo_tran_dan',
    profession: 'y_thuat',
    category: 'luc_can_elixir',
    rarity: 'legendary',
    requiredProfLevel: 135,
    hoatLucCost: 22,
    silverCost: 350,
    profExpGain: 210,
    ingredients: [{ itemId: 'thien_son_tuyet_lien', qty: 1 }, { itemId: 'linh_chi', qty: 1 }, { itemId: 'dong_trung_ha_thao', qty: 1 }, { itemId: 'phuc_linh', qty: 2 }],
    outputItemId: 'pha_vong_vo_tran_dan',
    outputQty: 1,
    effect: {
      usableInCombat: false,
      permanentLucCanStatKey: 'jingJue',
      permanentStatDelta: 1,
      sharedLifetimeCapMax: LIFETIME_LUC_CAN_ELIXIR_CAP,
      respectsRealmLayer0SubCap: true,
    },
  }),
  // --- Doc Thuat: Combat Poisons (6: 3 blade_coating, 3 throwable_venom) ---
  makeRecipe({
    id: 'recipe_o_dau_thoi_cot_cao',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 0,
    hoatLucCost: 9,
    silverCost: 35,
    profExpGain: 60,
    ingredients: [{ itemId: 'phu_tu', qty: 3 }, { itemId: 'cam_thao', qty: 1 }],
    outputItemId: 'o_dau_thoi_cot_cao',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      deliveryMode: 'blade_coating',
      cooldownSec: 25,
      coatingDurationSec: 45,
      procIcdSec: 1.0,
      pianxiang: 'du',
      dot: { effectId: 'doc_o_dau_thoi_cot', dpsMightRatio: 0.18, durationSec: 6, maxStacks: 3 },
      debuffs: { slowFraction: 0.15, slowDurationSec: 4 },
    },
  }),
  makeRecipe({
    id: 'recipe_ban_bo_thanh_doc',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 40,
    hoatLucCost: 11,
    silverCost: 75,
    profExpGain: 95,
    ingredients: [{ itemId: 'o_dau', qty: 2 }, { itemId: 'phu_tu', qty: 2 }, { itemId: 'tam_that', qty: 1 }],
    outputItemId: 'ban_bo_thanh_doc',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      deliveryMode: 'throwable_venom',
      cooldownSec: 20,
      castRangeMeters: 6.5,
      aoeRadiusMeters: 2.2,
      pianxiang: 'du',
      dot: { effectId: 'doc_ban_bo_thanh', dpsMightRatio: 0.28, durationSec: 8, maxStacks: 3, healCutFraction: 0.3 },
      debuffs: { slowFraction: 0.25, slowDurationSec: 6, healCutFraction: 0.3, healCutDurationSec: 8 },
    },
  }),
  makeRecipe({
    id: 'recipe_thap_huong_nhuoc_can_tan',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 85,
    hoatLucCost: 14,
    silverCost: 145,
    profExpGain: 145,
    ingredients: [{ itemId: 'doan_truong_thao', qty: 2 }, { itemId: 'o_dau', qty: 2 }, { itemId: 'kim_ngan_hoa', qty: 2 }],
    outputItemId: 'thap_huong_nhuoc_can_tan',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      deliveryMode: 'throwable_venom',
      cooldownSec: 28,
      castRangeMeters: 7.0,
      aoeRadiusMeters: 3.0,
      pianxiang: 'du',
      dot: { effectId: 'doc_thap_huong_nhuoc_can', dpsMightRatio: 0.22, durationSec: 8, maxStacks: 2 },
      debuffs: {
        attackSlowFraction: 0.35,
        attackSlowDurationSec: 8,
        slowFraction: 0.3,
        slowDurationSec: 8,
        armorShredFraction: 0.2,
        armorShredDurationSec: 8,
      },
    },
  }),
  makeRecipe({
    id: 'recipe_hac_ngoc_doan_truong_doc',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 110,
    hoatLucCost: 16,
    silverCost: 190,
    profExpGain: 170,
    ingredients: [{ itemId: 'doan_truong_thao', qty: 3 }, { itemId: 'o_dau', qty: 2 }, { itemId: 'ha_thu_o', qty: 1 }],
    outputItemId: 'hac_ngoc_doan_truong_doc',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      deliveryMode: 'blade_coating',
      cooldownSec: 35,
      coatingDurationSec: 50,
      procIcdSec: 1.0,
      pianxiang: 'du',
      dot: { effectId: 'doc_hac_ngoc_doan_truong', dpsMightRatio: 0.4, durationSec: 8, maxStacks: 5, healCutFraction: 0.4 },
      debuffs: { healCutFraction: 0.4, healCutDurationSec: 8, armorShredFraction: 0.22, armorShredDurationSec: 6 },
    },
  }),
  makeRecipe({
    id: 'recipe_man_da_la_me_hon_cao',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 145,
    hoatLucCost: 18,
    silverCost: 290,
    profExpGain: 205,
    ingredients: [{ itemId: 'man_da_la', qty: 2 }, { itemId: 'doan_truong_thao', qty: 1 }, { itemId: 'dan_sam', qty: 2 }],
    outputItemId: 'man_da_la_me_hon_cao',
    outputQty: 2,
    effect: {
      usableInCombat: true,
      deliveryMode: 'blade_coating',
      cooldownSec: 40,
      coatingDurationSec: 55,
      procIcdSec: 1.0,
      pianxiang: 'du',
      dot: { effectId: 'doc_man_da_la_me_hon', dpsMightRatio: 0.45, durationSec: 8, maxStacks: 4 },
      debuffs: { attackSlowFraction: 0.36, attackSlowDurationSec: 6, slowFraction: 0.32, slowDurationSec: 6 },
    },
  }),
  makeRecipe({
    id: 'recipe_tam_tieu_tieu_dao_tan',
    profession: 'doc_thuat',
    category: 'combat_poison',
    requiredProfLevel: 170,
    hoatLucCost: 22,
    silverCost: 390,
    profExpGain: 240,
    ingredients: [{ itemId: 'man_da_la', qty: 2 }, { itemId: 'doan_truong_thao', qty: 2 }, { itemId: 'phu_tu', qty: 2 }, { itemId: 'linh_chi', qty: 1 }],
    outputItemId: 'tam_tieu_tieu_dao_tan',
    outputQty: 1,
    effect: {
      usableInCombat: true,
      deliveryMode: 'throwable_venom',
      cooldownSec: 45,
      castRangeMeters: 7.5,
      aoeRadiusMeters: 3.2,
      pianxiang: 'du',
      dot: { effectId: 'doc_tam_tieu_tieu_dao', dpsMightRatio: 0.52, durationSec: 6, maxStacks: 3, healCutFraction: 0.45 },
      debuffs: {
        attackSlowFraction: 0.38,
        attackSlowDurationSec: 6,
        healCutFraction: 0.45,
        healCutDurationSec: 6,
        finalTickStaggerSec: 0.65,
        respectsBossStaggerImmunity: true,
      },
    },
  }),
]

export const ALCHEMY_POISON_RECIPES_BY_ID: ReadonlyMap<string, AlchemyPoisonRecipeDef> = new Map(
  ALCHEMY_POISON_RECIPES.map((r) => [r.id, r]),
)

export const ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID: ReadonlyMap<string, AlchemyPoisonRecipeDef> = new Map(
  ALCHEMY_POISON_RECIPES.map((r) => [r.outputItemId, r]),
)

export function listRecipesByProfession(profession: AlchemyPoisonProfessionId): readonly AlchemyPoisonRecipeDef[] {
  return ALCHEMY_POISON_RECIPES.filter((r) => r.profession === profession)
}
