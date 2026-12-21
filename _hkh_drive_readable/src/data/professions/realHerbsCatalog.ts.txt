// Canonical catalog of 16 authentic Wuxia medicinal and toxic herbs (v3.2 #3 + A4).
// Zero fictional placeholder herbs; every botanical icon lives in /assets/ui/wuxia-ui/icons/herbs/<id>.png.

import type { EquipmentRarity } from '../../core/contracts/equipment'
import type { ZoneId } from '../../core/foundation/ids'

export const LIFETIME_LUC_CAN_ELIXIR_CAP = 12

export type RealHerbCategory = 'medicinal' | 'toxic'

export interface RealHerbDef {
  readonly id: string
  readonly seedId: string
  readonly nameKey: string
  readonly seedNameKey: string
  readonly category: RealHerbCategory
  readonly rarity: EquipmentRarity
  readonly realmTier: 1 | 2 | 3 | 4
  readonly growMinutes: number
  readonly harvestHoatLuc: number
  readonly harvestYieldMin: number
  readonly harvestYieldMax: number
  readonly worldZones: readonly ZoneId[]
  readonly iconPath: string
  readonly starterMerchantPrice?: number
}

function makeHerbDef(input: Omit<RealHerbDef, 'seedId' | 'nameKey' | 'seedNameKey' | 'iconPath'>): RealHerbDef {
  return {
    ...input,
    seedId: `seed_${input.id}`,
    nameKey: `materials.${input.id}`,
    seedNameKey: `materials.seed_${input.id}`,
    iconPath: `/assets/ui/wuxia-ui/icons/herbs/${input.id}.png`,
  }
}

export const REAL_HERBS_CATALOG: readonly RealHerbDef[] = [
  makeHerbDef({
    id: 'cam_thao',
    category: 'medicinal',
    rarity: 'common',
    realmTier: 1,
    growMinutes: 5,
    harvestHoatLuc: 4,
    harvestYieldMin: 3,
    harvestYieldMax: 5,
    worldZones: ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam'],
    starterMerchantPrice: 30,
  }),
  makeHerbDef({
    id: 'duong_quy',
    category: 'medicinal',
    rarity: 'common',
    realmTier: 1,
    growMinutes: 6,
    harvestHoatLuc: 4,
    harvestYieldMin: 3,
    harvestYieldMax: 5,
    worldZones: ['zone_starter_courtyard', 'town_gia_hung', 'road_so_cap_giang_nam'],
    starterMerchantPrice: 35,
  }),
  makeHerbDef({
    id: 'tam_that',
    category: 'medicinal',
    rarity: 'uncommon',
    realmTier: 1,
    growMinutes: 8,
    harvestHoatLuc: 5,
    harvestYieldMin: 2,
    harvestYieldMax: 4,
    worldZones: ['town_gia_hung', 'road_so_cap_giang_nam', 'sect_tung_son_thieu_lam'],
    starterMerchantPrice: 45,
  }),
  makeHerbDef({
    id: 'phu_tu',
    category: 'toxic',
    rarity: 'uncommon',
    realmTier: 1,
    growMinutes: 10,
    harvestHoatLuc: 6,
    harvestYieldMin: 2,
    harvestYieldMax: 4,
    worldZones: ['road_so_cap_giang_nam', 'sect_cai_bang', 'road_hiem_dia_tay_nam'],
    starterMerchantPrice: 50,
  }),
  makeHerbDef({
    id: 'phuc_linh',
    category: 'medicinal',
    rarity: 'uncommon',
    realmTier: 2,
    growMinutes: 12,
    harvestHoatLuc: 6,
    harvestYieldMin: 2,
    harvestYieldMax: 4,
    worldZones: ['town_lac_duong', 'sect_tung_son_thieu_lam', 'sect_vo_dang'],
  }),
  makeHerbDef({
    id: 'kim_ngan_hoa',
    category: 'medicinal',
    rarity: 'uncommon',
    realmTier: 2,
    growMinutes: 12,
    harvestHoatLuc: 6,
    harvestYieldMin: 3,
    harvestYieldMax: 5,
    worldZones: ['town_gia_hung', 'town_lac_duong', 'sect_vo_dang'],
  }),
  makeHerbDef({
    id: 'dan_sam',
    category: 'medicinal',
    rarity: 'rare',
    realmTier: 2,
    growMinutes: 15,
    harvestHoatLuc: 7,
    harvestYieldMin: 2,
    harvestYieldMax: 4,
    worldZones: ['town_lac_duong', 'sect_tung_son_thieu_lam', 'sect_cai_bang'],
  }),
  makeHerbDef({
    id: 'o_dau',
    category: 'toxic',
    rarity: 'rare',
    realmTier: 2,
    growMinutes: 18,
    harvestHoatLuc: 8,
    harvestYieldMin: 2,
    harvestYieldMax: 3,
    worldZones: ['sect_cai_bang', 'road_hiem_dia_tay_nam', 'town_hac_thuy'],
  }),
  makeHerbDef({
    id: 'ha_thu_o',
    category: 'medicinal',
    rarity: 'rare',
    realmTier: 3,
    growMinutes: 22,
    harvestHoatLuc: 9,
    harvestYieldMin: 2,
    harvestYieldMax: 3,
    worldZones: ['sect_vo_dang', 'sect_dao_hoa_dao', 'road_hiem_dia_tay_nam'],
  }),
  makeHerbDef({
    id: 'hoang_tinh',
    category: 'medicinal',
    rarity: 'rare',
    realmTier: 3,
    growMinutes: 22,
    harvestHoatLuc: 9,
    harvestYieldMin: 2,
    harvestYieldMax: 3,
    worldZones: ['sect_vo_dang', 'sect_dao_hoa_dao', 'sect_tung_son_thieu_lam'],
  }),
  makeHerbDef({
    id: 'nhan_sam',
    category: 'medicinal',
    rarity: 'epic',
    realmTier: 3,
    growMinutes: 30,
    harvestHoatLuc: 10,
    harvestYieldMin: 1,
    harvestYieldMax: 3,
    worldZones: ['sect_vo_dang', 'sect_dao_hoa_dao', 'road_hiem_dia_tay_nam'],
  }),
  makeHerbDef({
    id: 'doan_truong_thao',
    category: 'toxic',
    rarity: 'epic',
    realmTier: 3,
    growMinutes: 28,
    harvestHoatLuc: 10,
    harvestYieldMin: 1,
    harvestYieldMax: 3,
    worldZones: ['road_hiem_dia_tay_nam', 'town_hac_thuy', 'sect_ngu_doc'],
  }),
  makeHerbDef({
    id: 'linh_chi',
    category: 'medicinal',
    rarity: 'epic',
    realmTier: 4,
    growMinutes: 40,
    harvestHoatLuc: 12,
    harvestYieldMin: 1,
    harvestYieldMax: 2,
    worldZones: ['sect_dao_hoa_dao', 'road_hiem_dia_tay_nam', 'town_hac_thuy'],
  }),
  makeHerbDef({
    id: 'dong_trung_ha_thao',
    category: 'medicinal',
    rarity: 'legendary',
    realmTier: 4,
    growMinutes: 45,
    harvestHoatLuc: 14,
    harvestYieldMin: 1,
    harvestYieldMax: 2,
    worldZones: ['road_hiem_dia_tay_nam', 'town_hac_thuy'],
  }),
  makeHerbDef({
    id: 'thien_son_tuyet_lien',
    category: 'medicinal',
    rarity: 'legendary',
    realmTier: 4,
    growMinutes: 50,
    harvestHoatLuc: 15,
    harvestYieldMin: 1,
    harvestYieldMax: 2,
    worldZones: ['sect_dao_hoa_dao', 'town_hac_thuy'],
  }),
  makeHerbDef({
    id: 'man_da_la',
    category: 'toxic',
    rarity: 'legendary',
    realmTier: 4,
    growMinutes: 45,
    harvestHoatLuc: 14,
    harvestYieldMin: 1,
    harvestYieldMax: 2,
    worldZones: ['town_hac_thuy', 'sect_ngu_doc'],
  }),
]

export const REAL_HERBS_BY_ID: ReadonlyMap<string, RealHerbDef> = new Map(
  REAL_HERBS_CATALOG.map((herb) => [herb.id, herb]),
)

export const REAL_HERBS_BY_SEED_ID: ReadonlyMap<string, RealHerbDef> = new Map(
  REAL_HERBS_CATALOG.map((herb) => [herb.seedId, herb]),
)

export const STARTER_T1_HERB_DEFS: readonly RealHerbDef[] = REAL_HERBS_CATALOG.filter(
  (herb) => herb.realmTier === 1 && herb.starterMerchantPrice !== undefined,
)

export function getRealHerbIconPath(itemId: string): string | null {
  const byHerb = REAL_HERBS_BY_ID.get(itemId)
  if (byHerb) return byHerb.iconPath
  const bySeed = REAL_HERBS_BY_SEED_ID.get(itemId)
  if (bySeed) return bySeed.iconPath
  return null
}
