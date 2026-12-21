// Canonical 10-Tier Wuxia Mount Progression Catalog (Ma Phu / Thuong Nhan Buon Ngua, v3.2 #17).
// Mounts are linear progression upgrades (Tier 1..10), never StorageBag items and never dissolvable.

export const MAX_MOUNT_TIER = 10

const MOUNT_MERCHANT_TOWN_IDS = [
  'town_gia_hung',
  'town_lac_duong',
  'town_hac_thuy',
] as const

export interface MountTierDef {
  readonly tier: number
  readonly mountId: string
  readonly nameKey: string
  readonly flavorKey: string
  readonly moveSpeedBonus: number
  readonly silverCost: number
  readonly materialCosts: Readonly<Record<string, number>>
}

export const MOUNT_TIER_CATALOG: readonly MountTierDef[] = [
  {
    tier: 1,
    mountId: 'tuan_ma_thuong',
    nameKey: 'equipment.mounts.tuan_ma_thuong.name',
    flavorKey: 'equipment.mounts.tuan_ma_thuong.flavor',
    moveSpeedBonus: 0.08,
    silverCost: 200,
    materialCosts: { go_tho: 4, quang_sat: 2 },
  },
  {
    tier: 2,
    mountId: 'hoang_phieu_ma',
    nameKey: 'equipment.mounts.hoang_phieu_ma.name',
    flavorKey: 'equipment.mounts.hoang_phieu_ma.flavor',
    moveSpeedBonus: 0.11,
    silverCost: 450,
    materialCosts: { go_tho: 8, quang_sat: 6 },
  },
  {
    tier: 3,
    mountId: 'bach_ngoc_cau',
    nameKey: 'equipment.mounts.bach_ngoc_cau.name',
    flavorKey: 'equipment.mounts.bach_ngoc_cau.flavor',
    moveSpeedBonus: 0.14,
    silverCost: 900,
    materialCosts: { go_than: 6, tinh_luyen_thiet: 6 },
  },
  {
    tier: 4,
    mountId: 'o_truy_tuan_ma',
    nameKey: 'equipment.mounts.o_truy_tuan_ma.name',
    flavorKey: 'equipment.mounts.o_truy_tuan_ma.flavor',
    moveSpeedBonus: 0.17,
    silverCost: 1_600,
    materialCosts: { go_than: 10, tinh_luyen_thiet: 10, than_cui: 8 },
  },
  {
    tier: 5,
    mountId: 'xich_tho_truy_phong',
    nameKey: 'equipment.mounts.xich_tho_truy_phong.name',
    flavorKey: 'equipment.mounts.xich_tho_truy_phong.flavor',
    moveSpeedBonus: 0.21,
    silverCost: 2_800,
    materialCosts: { tinh_luyen_thiet: 14, huyen_thiet_tinh: 6, than_cui: 12 },
  },
  {
    tier: 6,
    mountId: 'tuyet_anh_hac_ma',
    nameKey: 'equipment.mounts.tuyet_anh_hac_ma.name',
    flavorKey: 'equipment.mounts.tuyet_anh_hac_ma.flavor',
    moveSpeedBonus: 0.25,
    silverCost: 4_500,
    materialCosts: { huyen_thiet_tinh: 12, go_than: 14, tho_tinh: 6 },
  },
  {
    tier: 7,
    mountId: 'han_huyet_bao_ma',
    nameKey: 'equipment.mounts.han_huyet_bao_ma.name',
    flavorKey: 'equipment.mounts.han_huyet_bao_ma.flavor',
    moveSpeedBonus: 0.29,
    silverCost: 7_000,
    materialCosts: { huyen_thiet_tinh: 18, nhan_sam: 6, doan_bao_thach: 4 },
  },
  {
    tier: 8,
    mountId: 'da_chieu_ngoc_su_tu',
    nameKey: 'equipment.mounts.da_chieu_ngoc_su_tu.name',
    flavorKey: 'equipment.mounts.da_chieu_ngoc_su_tu.flavor',
    moveSpeedBonus: 0.33,
    silverCost: 10_500,
    materialCosts: { thien_tinh_thiet: 10, lua_tuyet: 6, doan_bao_thach: 6 },
  },
  {
    tier: 9,
    mountId: 'thien_ly_truy_van',
    nameKey: 'equipment.mounts.thien_ly_truy_van.name',
    flavorKey: 'equipment.mounts.thien_ly_truy_van.flavor',
    moveSpeedBonus: 0.36,
    silverCost: 15_000,
    materialCosts: { thien_tinh_thiet: 16, hoa_vi_phoi: 4, tho_tinh: 10 },
  },
  {
    tier: 10,
    mountId: 'dich_lo_tuyet_anh',
    nameKey: 'equipment.mounts.dich_lo_tuyet_anh.name',
    flavorKey: 'equipment.mounts.dich_lo_tuyet_anh.flavor',
    moveSpeedBonus: 0.4,
    silverCost: 22_000,
    materialCosts: { thien_tinh_thiet: 24, than_binh_nguyen_phoi: 2, hoa_vi_phoi: 6 },
  },
]

const MOUNT_TIER_BY_NUM: ReadonlyMap<number, MountTierDef> = new Map(
  MOUNT_TIER_CATALOG.map((entry) => [entry.tier, entry]),
)

export function getMountTierDef(tier: number): MountTierDef | null {
  if (!Number.isInteger(tier) || tier < 1 || tier > MAX_MOUNT_TIER) return null
  return MOUNT_TIER_BY_NUM.get(tier) ?? null
}

export function getMountMoveSpeedBonusByTier(tier: number): number {
  const def = getMountTierDef(Math.trunc(tier))
  return def ? def.moveSpeedBonus : 0
}

export function isMountMerchantTown(zoneId: string | null | undefined): boolean {
  if (!zoneId) return false
  return (MOUNT_MERCHANT_TOWN_IDS as readonly string[]).includes(zoneId)
}
