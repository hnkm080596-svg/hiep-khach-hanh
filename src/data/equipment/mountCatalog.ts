// Canonical 10-Tier Wuxia Mount Progression & Exotic Jianghu Beast Mount Catalog (Ma Phu, v3.2 #17+).
// Mounts are linear progression upgrades (Tier 1..10), never StorageBag items and never dissolvable.
// Each unlocked tier grants its Warhorse plus a distinct redrawn Song-Ming Jianghu Beast companion;
// switching between unlocked companions preserves the player's highest unlocked moveSpeedBonus.

export const MAX_MOUNT_TIER = 10

const MOUNT_MERCHANT_TOWN_IDS = [
  'town_gia_hung',
  'town_lac_duong',
  'town_hac_thuy',
] as const

export type MountSpeciesKind = 'horse' | 'beast'

export interface MountTierDef {
  readonly tier: number
  readonly mountId: string
  readonly nameKey: string
  readonly flavorKey: string
  readonly moveSpeedBonus: number
  readonly silverCost: number
  readonly materialCosts: Readonly<Record<string, number>>
}

export interface MountCompanionDef {
  readonly mountId: string
  readonly unlockTier: number
  readonly speciesKind: MountSpeciesKind
  readonly nameKey: string
  readonly flavorKey: string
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
    materialCosts: { thien_tinh_thiet: 24, huyen_thiet_tinh: 16, hoa_vi_phoi: 8 },
  },
]

export const MOUNT_BEAST_CATALOG: readonly MountCompanionDef[] = [
  {
    mountId: 'thanh_lu_giang_ho',
    unlockTier: 1,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.thanh_lu_giang_ho.name',
    flavorKey: 'equipment.mounts.thanh_lu_giang_ho.flavor',
  },
  {
    mountId: 'thanh_nguu_dao_gia',
    unlockTier: 2,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.thanh_nguu_dao_gia.name',
    flavorKey: 'equipment.mounts.thanh_nguu_dao_gia.flavor',
  },
  {
    mountId: 'linh_loc_tien_son',
    unlockTier: 3,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.linh_loc_tien_son.name',
    flavorKey: 'equipment.mounts.linh_loc_tien_son.flavor',
  },
  {
    mountId: 'lac_da_tay_vuc',
    unlockTier: 4,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.lac_da_tay_vuc.name',
    flavorKey: 'equipment.mounts.lac_da_tay_vuc.flavor',
  },
  {
    mountId: 'kim_mao_son_tru',
    unlockTier: 5,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.kim_mao_son_tru.name',
    flavorKey: 'equipment.mounts.kim_mao_son_tru.flavor',
  },
  {
    mountId: 'thuong_lang_bac_nguyen',
    unlockTier: 6,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.thuong_lang_bac_nguyen.name',
    flavorKey: 'equipment.mounts.thuong_lang_bac_nguyen.flavor',
  },
  {
    mountId: 'huyen_bao_am_anh',
    unlockTier: 7,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.huyen_bao_am_anh.name',
    flavorKey: 'equipment.mounts.huyen_bao_am_anh.flavor',
  },
  {
    mountId: 'hac_hung_thuong_son',
    unlockTier: 8,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.hac_hung_thuong_son.name',
    flavorKey: 'equipment.mounts.hac_hung_thuong_son.flavor',
  },
  {
    mountId: 'thiet_giap_linh_te',
    unlockTier: 9,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.thiet_giap_linh_te.name',
    flavorKey: 'equipment.mounts.thiet_giap_linh_te.flavor',
  },
  {
    mountId: 'khieu_son_manh_ho',
    unlockTier: 10,
    speciesKind: 'beast',
    nameKey: 'equipment.mounts.khieu_son_manh_ho.name',
    flavorKey: 'equipment.mounts.khieu_son_manh_ho.flavor',
  },
]

const ALL_MOUNT_COMPANIONS: readonly MountCompanionDef[] = [
  ...MOUNT_TIER_CATALOG.map(
    (entry): MountCompanionDef => ({
      mountId: entry.mountId,
      unlockTier: entry.tier,
      speciesKind: 'horse',
      nameKey: entry.nameKey,
      flavorKey: entry.flavorKey,
    }),
  ),
  ...MOUNT_BEAST_CATALOG,
]

const MOUNT_TIER_BY_NUM: ReadonlyMap<number, MountTierDef> = new Map(
  MOUNT_TIER_CATALOG.map((entry) => [entry.tier, entry]),
)

const MOUNT_COMPANION_BY_ID: ReadonlyMap<string, MountCompanionDef> = new Map(
  ALL_MOUNT_COMPANIONS.map((entry) => [entry.mountId, entry]),
)

const BEAST_MOUNT_ID_SET: ReadonlySet<string> = new Set(
  MOUNT_BEAST_CATALOG.map((entry) => entry.mountId),
)

export function getMountTierDef(tier: number): MountTierDef | null {
  if (!Number.isInteger(tier) || tier < 1 || tier > MAX_MOUNT_TIER) return null
  return MOUNT_TIER_BY_NUM.get(tier) ?? null
}

export function getMountCompanionDef(mountId: string | null | undefined): MountCompanionDef | null {
  if (!mountId) return null
  return MOUNT_COMPANION_BY_ID.get(mountId.trim()) ?? null
}

export function isBeastMountSpecies(mountId: string | null | undefined): boolean {
  if (!mountId) return false
  return BEAST_MOUNT_ID_SET.has(mountId.trim())
}

export function resolveActiveMountCompanionDef(
  unlockedTier: number,
  mountId: string | null | undefined,
): MountCompanionDef | null {
  if (!Number.isFinite(unlockedTier) || unlockedTier < 1) return null
  const clamped = Math.max(1, Math.min(MAX_MOUNT_TIER, Math.trunc(unlockedTier)))
  const requested = getMountCompanionDef(mountId)
  if (requested && requested.unlockTier <= clamped) {
    return requested
  }
  const tierDef = getMountTierDef(clamped)
  return tierDef ? (getMountCompanionDef(tierDef.mountId) ?? null) : null
}

export function getMountMoveSpeedBonusByTier(tier: number): number {
  const def = getMountTierDef(Math.trunc(tier))
  return def ? def.moveSpeedBonus : 0
}

export function isMountMerchantTown(zoneId: string | null | undefined): boolean {
  if (!zoneId) return false
  return (MOUNT_MERCHANT_TOWN_IDS as readonly string[]).includes(zoneId)
}
