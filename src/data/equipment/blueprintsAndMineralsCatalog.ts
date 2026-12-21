// Catalog of 12 Basic Blueprints, 12 Masterwork Blueprints, 12 Blueprint Passives,
// and 7 Precious Minerals for Huong 2B Blueprint-Gated Forging.

import type { CombatEquipmentSlotId } from '../../core/contracts/equipment'
import type { StatKey, StatModifier } from '../../core/contracts/stats'
import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { PianxiangId } from '../../core/pianxiang/pianxiang'

export type ForgeBlueprintRealmId = 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster'
export type MineralTierTuple = readonly [number, number, number, number]

const MINERAL_FORGE_QTY_BY_REALM_TIER: MineralTierTuple = [1, 2, 3, 5]

export function getMineralForgeCostByTier(tierIndex: number): number {
  const safeTier = Number.isFinite(tierIndex) ? Math.trunc(tierIndex) : 0
  const clamped = Math.max(0, Math.min(3, safeTier)) as 0 | 1 | 2 | 3
  return MINERAL_FORGE_QTY_BY_REALM_TIER[clamped]
}

export const PRECIOUS_MINERAL_IDS = [
  'han_thiet',
  'xich_viem_dong',
  'huyen_thiet_khoang',
  'to_bang_tam',
  'bich_lan_tinh',
  'van_thiet_sa',
  'thanh_ngoc_tuy',
] as const

export type PreciousMineralId = (typeof PRECIOUS_MINERAL_IDS)[number]

export interface PreciousMineralDef {
  readonly mineralId: PreciousMineralId
  readonly nameKey: string
  readonly descKey: string
  readonly pianXiang?: PianxiangId
  readonly pianXiangByTier?: MineralTierTuple
  readonly pctByTier?: Readonly<Record<string, MineralTierTuple>>
  readonly weaponAccessoryFlatByTier?: Readonly<Record<string, MineralTierTuple>>
  readonly armorFlatByTier?: Readonly<Record<string, MineralTierTuple>>
  readonly grantsHeavyCritSource?: boolean
}

export const PRECIOUS_MINERAL_CATALOG: readonly PreciousMineralDef[] = [
  {
    mineralId: 'han_thiet',
    nameKey: 'equipment.minerals.han_thiet.name',
    descKey: 'equipment.minerals.han_thiet.desc',
    pianXiang: 'yin',
    pianXiangByTier: [3, 6, 9, 12],
    pctByTier: { accuracy: [0.03, 0.05, 0.075, 0.1] },
  },
  {
    mineralId: 'xich_viem_dong',
    nameKey: 'equipment.minerals.xich_viem_dong.name',
    descKey: 'equipment.minerals.xich_viem_dong.desc',
    pianXiang: 'yang',
    pianXiangByTier: [3, 6, 9, 12],
    pctByTier: { allDamageBonusPct: [0.02, 0.04, 0.06, 0.08] },
  },
  {
    mineralId: 'huyen_thiet_khoang',
    nameKey: 'equipment.minerals.huyen_thiet_khoang.name',
    descKey: 'equipment.minerals.huyen_thiet_khoang.desc',
    pianXiang: 'gang',
    pianXiangByTier: [3, 6, 9, 12],
    weaponAccessoryFlatByTier: { breakBlockRating: [8, 13, 19, 25] },
    armorFlatByTier: { blockRating: [8, 13, 19, 25] },
  },
  {
    mineralId: 'to_bang_tam',
    nameKey: 'equipment.minerals.to_bang_tam.name',
    descKey: 'equipment.minerals.to_bang_tam.desc',
    pianXiang: 'rou',
    pianXiangByTier: [3, 6, 9, 12],
    pctByTier: {
      regenHpTurnPct: [0.01, 0.015, 0.02, 0.03],
      dodgeRate: [0.02, 0.03, 0.045, 0.06],
    },
  },
  {
    mineralId: 'bich_lan_tinh',
    nameKey: 'equipment.minerals.bich_lan_tinh.name',
    descKey: 'equipment.minerals.bich_lan_tinh.desc',
    pianXiang: 'du',
    pianXiangByTier: [3, 6, 9, 12],
    pctByTier: { leechRate: [0.02, 0.03, 0.045, 0.06] },
  },
  {
    mineralId: 'van_thiet_sa',
    nameKey: 'equipment.minerals.van_thiet_sa.name',
    descKey: 'equipment.minerals.van_thiet_sa.desc',
    pctByTier: { critRate: [0.02, 0.04, 0.06, 0.08] },
    grantsHeavyCritSource: true,
  },
  {
    mineralId: 'thanh_ngoc_tuy',
    nameKey: 'equipment.minerals.thanh_ngoc_tuy.name',
    descKey: 'equipment.minerals.thanh_ngoc_tuy.desc',
    pctByTier: {
      attackSpeedPct: [0.02, 0.04, 0.06, 0.08],
      mpCostReductionRate: [0.03, 0.05, 0.075, 0.1],
    },
  },
] as const

export const PRECIOUS_MINERAL_BY_ID: Readonly<Record<string, PreciousMineralDef>> = Object.freeze(
  Object.fromEntries(PRECIOUS_MINERAL_CATALOG.map((m) => [m.mineralId, m])),
)

export interface ResolvedMineralBonus {
  readonly flatStats: Readonly<Record<string, number>>
  readonly pctStats: Readonly<Record<string, number>>
  readonly pianXiang: Partial<Record<PianxiangId, number>>
  readonly tags: readonly string[]
  readonly statModifiers: readonly StatModifier[]
}

const WEAPON_OR_ACCESSORY_SLOTS: ReadonlySet<CombatEquipmentSlotId> = new Set([
  'weapon',
  'ring',
  'necklace',
])

const LEGACY_STAT_KEY_BY_MINERAL_PCT: Readonly<Record<string, { readonly stat: StatKey; readonly scaleFlat?: number }>> = {
  accuracy: { stat: 'accuracyRating', scaleFlat: 1_000 },
  allDamageBonusPct: { stat: 'skillDamagePercent' },
  regenHpTurnPct: { stat: 'hpRegenPerSecond', scaleFlat: 100 },
  dodgeRate: { stat: 'evasionRating', scaleFlat: 1_000 },
  leechRate: { stat: 'leechPercent' },
  critRate: { stat: 'critRating', scaleFlat: 2_000 },
  attackSpeedPct: { stat: 'speed', scaleFlat: 100 },
}

function makeEquipLegacyMod(
  sourceId: string,
  stat: StatKey,
  value: number,
  asPercent = false,
): StatModifier {
  return {
    id: `${sourceId}_${stat}`,
    sourceId,
    sourceType: 'equipment',
    stat,
    ...(asPercent ? { percent: value } : { flat: value }),
  }
}

export function resolvePreciousMineralBonuses(
  mineralId: string | undefined,
  tierIndex: number,
  slotId: CombatEquipmentSlotId,
): ResolvedMineralBonus {
  const def = mineralId ? PRECIOUS_MINERAL_BY_ID[mineralId] : undefined
  if (!def) {
    return { flatStats: {}, pctStats: {}, pianXiang: {}, tags: [], statModifiers: [] }
  }
  const safeTier = Number.isFinite(tierIndex) ? Math.trunc(tierIndex) : 0
  const idx = Math.max(0, Math.min(3, safeTier)) as 0 | 1 | 2 | 3
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  const pianXiang: Partial<Record<PianxiangId, number>> = {}
  const tags: string[] = []
  const statModifiers: StatModifier[] = []

  if (def.pianXiang && def.pianXiangByTier) {
    pianXiang[def.pianXiang] = def.pianXiangByTier[idx]
  }
  if (def.pctByTier) {
    for (const [k, tuple] of Object.entries(def.pctByTier)) {
      const val = tuple[idx]
      pctStats[k] = val
      const mapped = LEGACY_STAT_KEY_BY_MINERAL_PCT[k]
      if (mapped) {
        statModifiers.push(
          makeEquipLegacyMod(
            def.mineralId,
            mapped.stat,
            mapped.scaleFlat ? Math.round(val * mapped.scaleFlat) : val,
            k === 'attackSpeedPct',
          ),
        )
      }
    }
  }
  const slotFlatSource = WEAPON_OR_ACCESSORY_SLOTS.has(slotId)
    ? def.weaponAccessoryFlatByTier
    : def.armorFlatByTier
  if (slotFlatSource) {
    for (const [k, tuple] of Object.entries(slotFlatSource)) {
      flatStats[k] = tuple[idx]
    }
  }
  if (def.grantsHeavyCritSource) {
    tags.push('CRIT_SOURCE_HEAVY_1_8X')
  }
  return { flatStats, pctStats, pianXiang, tags, statModifiers }
}

export const BLUEPRINT_PASSIVE_IDS = [
  'lien_hoan_kinh',
  'minh_kinh_chi_thuy',
  'khinh_kiem_xuyen_hu',
  'trong_dao_pha_thuan',
  'lang_khong_bo',
  'tram_con_chan_dia',
  'tat_anh_doat_menh',
  'thanh_am_tu_khi',
  'ho_tam_nhuyen_giap',
  'nhat_kich_tat_trung',
  'dieu_hoa_kinh_mach',
  'vo_song_tao_nghe',
] as const

export type BlueprintPassiveId = (typeof BLUEPRINT_PASSIVE_IDS)[number]

export interface BlueprintPassiveDef {
  readonly passiveId: BlueprintPassiveId
  readonly nameKey: string
  readonly descKey: string
  readonly flatStats: Readonly<Record<string, number>>
  readonly pctStats: Readonly<Record<string, number>>
  readonly equipBaseHpBonusPct?: number
  readonly extraForgeUses?: number
  readonly legacyModifiers: readonly StatModifier[]
}

export const BLUEPRINT_PASSIVE_CATALOG: readonly BlueprintPassiveDef[] = [
  {
    passiveId: 'lien_hoan_kinh',
    nameKey: 'equipment.passives.lien_hoan_kinh.name',
    descKey: 'equipment.passives.lien_hoan_kinh.desc',
    flatStats: {},
    pctStats: { multiHitRate: 0.06 },
    legacyModifiers: [makeEquipLegacyMod('lien_hoan_kinh', 'multiHitRate', 0.06)],
  },
  {
    passiveId: 'minh_kinh_chi_thuy',
    nameKey: 'equipment.passives.minh_kinh_chi_thuy.name',
    descKey: 'equipment.passives.minh_kinh_chi_thuy.desc',
    flatStats: { jingJue: 10 },
    pctStats: { regenMpTurnPct: 0.01 },
    legacyModifiers: [makeEquipLegacyMod('minh_kinh_chi_thuy', 'regenMpTurnPct', 0.01)],
  },
  {
    passiveId: 'khinh_kiem_xuyen_hu',
    nameKey: 'equipment.passives.khinh_kiem_xuyen_hu.name',
    descKey: 'equipment.passives.khinh_kiem_xuyen_hu.desc',
    flatStats: {},
    pctStats: { armorPenRate: 0.08 },
    legacyModifiers: [makeEquipLegacyMod('khinh_kiem_xuyen_hu', 'chanceToIgnoreResistance', 0.08)],
  },
  {
    passiveId: 'trong_dao_pha_thuan',
    nameKey: 'equipment.passives.trong_dao_pha_thuan.name',
    descKey: 'equipment.passives.trong_dao_pha_thuan.desc',
    flatStats: { breakBlockRating: 18 },
    pctStats: { externalDamageBonusPct: 0.06 },
    legacyModifiers: [
      makeEquipLegacyMod('trong_dao_pha_thuan', 'breakBlockRating', 18),
      makeEquipLegacyMod('trong_dao_pha_thuan', 'might', 0.06, true),
    ],
  },
  {
    passiveId: 'lang_khong_bo',
    nameKey: 'equipment.passives.lang_khong_bo.name',
    descKey: 'equipment.passives.lang_khong_bo.desc',
    flatStats: {},
    pctStats: { moveSpeedMultiplier: 0.08, dodgeRate: 0.05 },
    legacyModifiers: [
      makeEquipLegacyMod('lang_khong_bo', 'moveSpeedMultiplier', 0.08),
      makeEquipLegacyMod('lang_khong_bo', 'evasionRating', 50),
    ],
  },
  {
    passiveId: 'tram_con_chan_dia',
    nameKey: 'equipment.passives.tram_con_chan_dia.name',
    descKey: 'equipment.passives.tram_con_chan_dia.desc',
    flatStats: { blockRating: 22 },
    pctStats: { neiDefenceAddRate: 0.05 },
    legacyModifiers: [
      makeEquipLegacyMod('tram_con_chan_dia', 'blockRating', 22),
      makeEquipLegacyMod('tram_con_chan_dia', 'defense', 0.05, true),
    ],
  },
  {
    passiveId: 'tat_anh_doat_menh',
    nameKey: 'equipment.passives.tat_anh_doat_menh.name',
    descKey: 'equipment.passives.tat_anh_doat_menh.desc',
    flatStats: {},
    pctStats: { critRate: 0.06, attackSpeedPct: 0.06 },
    legacyModifiers: [
      makeEquipLegacyMod('tat_anh_doat_menh', 'critRating', 120),
      makeEquipLegacyMod('tat_anh_doat_menh', 'speed', 0.06, true),
    ],
  },
  {
    passiveId: 'thanh_am_tu_khi',
    nameKey: 'equipment.passives.thanh_am_tu_khi.name',
    descKey: 'equipment.passives.thanh_am_tu_khi.desc',
    flatStats: {},
    pctStats: { mpCostReductionRate: 0.08, internalDamageBonusPct: 0.06 },
    legacyModifiers: [makeEquipLegacyMod('thanh_am_tu_khi', 'skillDamagePercent', 0.06)],
  },
  {
    passiveId: 'ho_tam_nhuyen_giap',
    nameKey: 'equipment.passives.ho_tam_nhuyen_giap.name',
    descKey: 'equipment.passives.ho_tam_nhuyen_giap.desc',
    flatStats: {},
    pctStats: { neiDefenceAddRate: 0.08 },
    equipBaseHpBonusPct: 0.12,
    legacyModifiers: [makeEquipLegacyMod('ho_tam_nhuyen_giap', 'defense', 0.08, true)],
  },
  {
    passiveId: 'nhat_kich_tat_trung',
    nameKey: 'equipment.passives.nhat_kich_tat_trung.name',
    descKey: 'equipment.passives.nhat_kich_tat_trung.desc',
    flatStats: { zhiJue: 18 },
    pctStats: { accuracy: 0.05 },
    legacyModifiers: [makeEquipLegacyMod('nhat_kich_tat_trung', 'accuracyRating', 50)],
  },
  {
    passiveId: 'dieu_hoa_kinh_mach',
    nameKey: 'equipment.passives.dieu_hoa_kinh_mach.name',
    descKey: 'equipment.passives.dieu_hoa_kinh_mach.desc',
    flatStats: {},
    pctStats: { healingEffectiveness: 0.12, regenHpTurnPct: 0.015 },
    legacyModifiers: [
      makeEquipLegacyMod('dieu_hoa_kinh_mach', 'healingEffectivenessPercent', 0.12),
      makeEquipLegacyMod('dieu_hoa_kinh_mach', 'hpRegenPerSecond', 4),
    ],
  },
  {
    passiveId: 'vo_song_tao_nghe',
    nameKey: 'equipment.passives.vo_song_tao_nghe.name',
    descKey: 'equipment.passives.vo_song_tao_nghe.desc',
    flatStats: {},
    pctStats: { allDamageBonusPct: 0.05 },
    extraForgeUses: 1,
    legacyModifiers: [makeEquipLegacyMod('vo_song_tao_nghe', 'skillDamagePercent', 0.05)],
  },
] as const

export const BLUEPRINT_PASSIVE_BY_ID: Readonly<Record<string, BlueprintPassiveDef>> = Object.freeze(
  Object.fromEntries(BLUEPRINT_PASSIVE_CATALOG.map((p) => [p.passiveId, p])),
)

export interface ForgeBlueprintDef {
  readonly blueprintId: string
  readonly kind: 'basic' | 'masterwork'
  readonly nameKey: string
  readonly descKey: string
  readonly realmId: ForgeBlueprintRealmId
  readonly tierIndex: 0 | 1 | 2 | 3
  readonly allowedSlots: readonly CombatEquipmentSlotId[]
  readonly fixedWeaponType?: WeaponQualificationKey
  readonly selectableWeaponType: boolean
  readonly baseStatMultiplier: number
  readonly passiveId?: BlueprintPassiveId
  readonly bespokeTemplateId?: string
  readonly merchantSilverPrice?: number
  readonly dropSourceIds: readonly string[]
}

const REALM_TIER_INDEX: Readonly<Record<ForgeBlueprintRealmId, 0 | 1 | 2 | 3>> = {
  postnatal: 0,
  innate: 1,
  grandmaster: 2,
  great_grandmaster: 3,
}

const BASIC_BLUEPRINT_MERCHANT_PRICES: Readonly<Record<ForgeBlueprintRealmId, number>> = {
  postnatal: 80,
  innate: 200,
  grandmaster: 480,
  great_grandmaster: 1_100,
}

function makeBasicBlueprint(
  category: 'weapon' | 'armor' | 'accessory',
  realmId: ForgeBlueprintRealmId,
): ForgeBlueprintDef {
  const blueprintId = `bp_basic_${category}_${realmId}`
  const allowedSlots: readonly CombatEquipmentSlotId[] =
    category === 'weapon'
      ? ['weapon']
      : category === 'armor'
        ? ['helmet', 'armor', 'boots']
        : ['ring', 'necklace']
  const basePrice = BASIC_BLUEPRINT_MERCHANT_PRICES[realmId]
  return {
    blueprintId,
    kind: 'basic',
    nameKey: `equipment.blueprints.${blueprintId}.name`,
    descKey: `equipment.blueprints.${blueprintId}.desc`,
    realmId,
    tierIndex: REALM_TIER_INDEX[realmId],
    allowedSlots,
    selectableWeaponType: category === 'weapon',
    baseStatMultiplier: 1.0,
    merchantSilverPrice: category === 'weapon' ? basePrice : Math.round(basePrice * 0.8),
    dropSourceIds: ['merchant_starter'],
  }
}

export const BASIC_BLUEPRINT_CATALOG: readonly ForgeBlueprintDef[] = [
  makeBasicBlueprint('weapon', 'postnatal'),
  makeBasicBlueprint('weapon', 'innate'),
  makeBasicBlueprint('weapon', 'grandmaster'),
  makeBasicBlueprint('weapon', 'great_grandmaster'),
  makeBasicBlueprint('armor', 'postnatal'),
  makeBasicBlueprint('armor', 'innate'),
  makeBasicBlueprint('armor', 'grandmaster'),
  makeBasicBlueprint('armor', 'great_grandmaster'),
  makeBasicBlueprint('accessory', 'postnatal'),
  makeBasicBlueprint('accessory', 'innate'),
  makeBasicBlueprint('accessory', 'grandmaster'),
  makeBasicBlueprint('accessory', 'great_grandmaster'),
] as const

export const MASTERWORK_BLUEPRINT_BASELINE_MULT = 1.12
export const MERCHANT_TIER1_BASELINE_MULT = 0.85

export const MASTERWORK_BLUEPRINT_CATALOG: readonly ForgeBlueprintDef[] = [
  {
    blueprintId: 'bp_mw_lan_bi_trien_thu',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_lan_bi_trien_thu.name',
    descKey: 'equipment.blueprints.bp_mw_lan_bi_trien_thu.desc',
    realmId: 'postnatal',
    tierIndex: 0,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'fist',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'lien_hoan_kinh',
    bespokeTemplateId: 'mw_lan_bi_trien_thu_t0',
    dropSourceIds: ['dungeon_tang_kinh_cac', 'dungeon_huyet_tri_luyen_cot'],
  },
  {
    blueprintId: 'bp_mw_tinh_tam_quan_mao',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_tinh_tam_quan_mao.name',
    descKey: 'equipment.blueprints.bp_mw_tinh_tam_quan_mao.desc',
    realmId: 'postnatal',
    tierIndex: 0,
    allowedSlots: ['helmet'],
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'minh_kinh_chi_thuy',
    bespokeTemplateId: 'mw_tinh_tam_quan_mao_t0',
    dropSourceIds: ['dungeon_tang_kinh_cac'],
  },
  {
    blueprintId: 'bp_mw_thanh_suong_kiem',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_thanh_suong_kiem.name',
    descKey: 'equipment.blueprints.bp_mw_thanh_suong_kiem.desc',
    realmId: 'innate',
    tierIndex: 1,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'sword',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'khinh_kiem_xuyen_hu',
    bespokeTemplateId: 'mw_thanh_suong_kiem_t1',
    dropSourceIds: ['dungeon_co_lo_ren', 'boss_gold_water'],
  },
  {
    blueprintId: 'bp_mw_nhan_linh_dao',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_nhan_linh_dao.name',
    descKey: 'equipment.blueprints.bp_mw_nhan_linh_dao.desc',
    realmId: 'innate',
    tierIndex: 1,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'saber',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'trong_dao_pha_thuan',
    bespokeTemplateId: 'mw_nhan_linh_dao_t1',
    dropSourceIds: ['dungeon_co_lo_ren', 'dungeon_huyet_tri_luyen_cot'],
  },
  {
    blueprintId: 'bp_mw_tat_phong_ngoa',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_tat_phong_ngoa.name',
    descKey: 'equipment.blueprints.bp_mw_tat_phong_ngoa.desc',
    realmId: 'innate',
    tierIndex: 1,
    allowedSlots: ['boots'],
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'lang_khong_bo',
    bespokeTemplateId: 'mw_tat_phong_ngoa_t1',
    dropSourceIds: ['dungeon_duoc_vuong_coc', 'boss_gold_wood'],
  },
  {
    blueprintId: 'bp_mw_huyen_thiet_con',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_huyen_thiet_con.name',
    descKey: 'equipment.blueprints.bp_mw_huyen_thiet_con.desc',
    realmId: 'grandmaster',
    tierIndex: 2,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'spear_staff',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'tram_con_chan_dia',
    bespokeTemplateId: 'mw_huyen_thiet_con_t2',
    dropSourceIds: ['dungeon_tu_bao_son_trang', 'boss_gold_metal'],
  },
  {
    blueprintId: 'bp_mw_khong_tuoc_tram',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_khong_tuoc_tram.name',
    descKey: 'equipment.blueprints.bp_mw_khong_tuoc_tram.desc',
    realmId: 'grandmaster',
    tierIndex: 2,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'dual_dagger',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'tat_anh_doat_menh',
    bespokeTemplateId: 'mw_khong_tuoc_tram_t2',
    dropSourceIds: ['dungeon_duoc_vuong_coc', 'boss_gold_wood'],
  },
  {
    blueprintId: 'bp_mw_luc_khoi_cam',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_luc_khoi_cam.name',
    descKey: 'equipment.blueprints.bp_mw_luc_khoi_cam.desc',
    realmId: 'grandmaster',
    tierIndex: 2,
    allowedSlots: ['weapon'],
    fixedWeaponType: 'hidden_flute',
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'thanh_am_tu_khi',
    bespokeTemplateId: 'mw_luc_khoi_cam_t2',
    dropSourceIds: ['dungeon_tu_bao_son_trang', 'dungeon_vo_lam_loi_dai_tuan'],
  },
  {
    blueprintId: 'bp_mw_o_kim_nhuyen_giap',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_o_kim_nhuyen_giap.name',
    descKey: 'equipment.blueprints.bp_mw_o_kim_nhuyen_giap.desc',
    realmId: 'grandmaster',
    tierIndex: 2,
    allowedSlots: ['armor'],
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'ho_tam_nhuyen_giap',
    bespokeTemplateId: 'mw_o_kim_nhuyen_giap_t2',
    dropSourceIds: ['dungeon_tu_bao_son_trang', 'boss_gold_earth'],
  },
  {
    blueprintId: 'bp_mw_huyen_ngoc_chi',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_huyen_ngoc_chi.name',
    descKey: 'equipment.blueprints.bp_mw_huyen_ngoc_chi.desc',
    realmId: 'grandmaster',
    tierIndex: 2,
    allowedSlots: ['ring'],
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'nhat_kich_tat_trung',
    bespokeTemplateId: 'mw_huyen_ngoc_chi_t2',
    dropSourceIds: ['dungeon_vo_lam_loi_dai_tuan', 'boss_gold_fire'],
  },
  {
    blueprintId: 'bp_mw_bang_tam_ngoc_boi',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_bang_tam_ngoc_boi.name',
    descKey: 'equipment.blueprints.bp_mw_bang_tam_ngoc_boi.desc',
    realmId: 'great_grandmaster',
    tierIndex: 3,
    allowedSlots: ['necklace'],
    selectableWeaponType: false,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'dieu_hoa_kinh_mach',
    bespokeTemplateId: 'mw_bang_tam_ngoc_boi_t3',
    dropSourceIds: ['dungeon_tu_tuong_dai_boss'],
  },
  {
    blueprintId: 'bp_mw_thien_cong_luyen_khi',
    kind: 'masterwork',
    nameKey: 'equipment.blueprints.bp_mw_thien_cong_luyen_khi.name',
    descKey: 'equipment.blueprints.bp_mw_thien_cong_luyen_khi.desc',
    realmId: 'great_grandmaster',
    tierIndex: 3,
    allowedSlots: ['armor', 'weapon'],
    selectableWeaponType: true,
    baseStatMultiplier: MASTERWORK_BLUEPRINT_BASELINE_MULT,
    passiveId: 'vo_song_tao_nghe',
    bespokeTemplateId: 'mw_thien_cong_luyen_khi_t3',
    dropSourceIds: ['dungeon_tu_tuong_dai_boss'],
  },
] as const

export const ALL_BLUEPRINTS_CATALOG: readonly ForgeBlueprintDef[] = [
  ...BASIC_BLUEPRINT_CATALOG,
  ...MASTERWORK_BLUEPRINT_CATALOG,
]

export const BLUEPRINT_BY_ID: Readonly<Record<string, ForgeBlueprintDef>> = Object.freeze(
  Object.fromEntries(ALL_BLUEPRINTS_CATALOG.map((b) => [b.blueprintId, b])),
)
