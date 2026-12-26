// Canonical Song-Ming 128x128 item icon resolver shared by slots, rewards, bags, forge, and merchant.
import {
  BASIC_BLUEPRINT_CATALOG,
  MASTERWORK_BLUEPRINT_CATALOG,
  PRECIOUS_MINERAL_IDS,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import type { EquipmentSlotId } from '@/core/contracts/equipment'
import type { WeaponQualificationKey } from '@/core/contracts/qualifications'
import {
  CANONICAL_XINFA_BOOK_SCROLL_IDS,
  wuxiaControlUrl,
  wuxiaXinfaBookUrl,
} from '@/ui/wuxiaChrome'

const WUXIA_ITEM_ICON_BASE = '/assets/ui/wuxia-ui/icons/items'
const WUXIA_HERB_ICON_BASE = '/assets/ui/wuxia-ui/icons/herbs'

export const CANONICAL_EQUIPMENT_ICON_FAMILIES = [
  'sword',
  'saber',
  'spear_staff',
  'fist',
  'dual_dagger',
  'hidden_flute',
  'helmet',
  'armor',
  'boots',
  'ring',
  'necklace',
] as const

export const CANONICAL_MINERAL_ICON_IDS = PRECIOUS_MINERAL_IDS

export const CANONICAL_HORSE_TIER_ICON_IDS = [
  'tuan_ma_thuong',
  'hoang_phieu_ma',
  'bach_ngoc_cau',
  'o_truy_tuan_ma',
  'xich_tho_truy_phong',
  'tuyet_anh_hac_ma',
  'han_huyet_bao_ma',
  'da_chieu_ngoc_su_tu',
  'thien_ly_truy_van',
  'dich_lo_tuyet_anh',
] as const

export const CANONICAL_BEAST_MOUNT_ICON_IDS = [
  'thanh_lu_giang_ho',
  'thanh_nguu_dao_gia',
  'linh_loc_tien_son',
  'lac_da_tay_vuc',
  'kim_mao_son_tru',
  'thuong_lang_bac_nguyen',
  'huyen_bao_am_anh',
  'hac_hung_thuong_son',
  'thiet_giap_linh_te',
  'khieu_son_manh_ho',
] as const

export const CANONICAL_MOUNT_ICON_IDS = [
  ...CANONICAL_HORSE_TIER_ICON_IDS,
  ...CANONICAL_BEAST_MOUNT_ICON_IDS,
] as const

export const CANONICAL_HERB_ICON_IDS = [
  'cam_thao',
  'duong_quy',
  'tam_that',
  'phu_tu',
  'phuc_linh',
  'kim_ngan_hoa',
  'dan_sam',
  'o_dau',
  'ha_thu_o',
  'hoang_tinh',
  'nhan_sam',
  'doan_truong_thao',
  'linh_chi',
  'dong_trung_ha_thao',
  'thien_son_tuyet_lien',
  'man_da_la',
] as const

const CANONICAL_HERB_SET: ReadonlySet<string> = new Set(CANONICAL_HERB_ICON_IDS)
const CANONICAL_MOUNT_SET: ReadonlySet<string> = new Set(CANONICAL_MOUNT_ICON_IDS)

export const ITEM_ICON_RELATIVE_PATHS: Readonly<Record<string, string>> = {
  // Fish (5 isMeat species)
  ca_chep_thanh_giang: 'fish/ca_chep_thanh_giang',
  ca_tram_co: 'fish/ca_tram_co',
  ca_loc_hac_thuy: 'fish/ca_loc_hac_thuy',
  ngan_ngu_thai_ho: 'fish/ngan_ngu_thai_ho',
  ca_que_kim_tuyen: 'fish/ca_que_kim_tuyen',
  // Wines (6 brewable + Dao wine)
  ruou_thieu_dao_tu: 'consumables/ruou_thieu_dao_tu',
  ruou_nu_nhi_hong: 'consumables/ruou_nu_nhi_hong',
  ruou_truc_diep_thanh: 'consumables/ruou_truc_diep_thanh',
  ruou_do_khang: 'consumables/ruou_do_khang',
  ruou_hau_nhi: 'consumables/ruou_hau_nhi',
  ruou_tuy_sinh_mong_tu: 'consumables/ruou_tuy_sinh_mong_tu',
  my_tuu_ngo_dao: 'consumables/my_tuu_ngo_dao',
  // Shaolin vegetarian dishes, teas & rations
  com_chay_tinh_tam: 'consumables/com_chay_tinh_tam',
  thanh_tam_tra: 'consumables/thanh_tam_tra',
  tra_long_tinh: 'consumables/tra_long_tinh',
  luong_kho_chien_tieu: 'consumables/luong_kho_chien_tieu',
  // Alchemy pills, elixirs & poisons (26)
  kim_sang_duoc: 'consumables/kim_sang_duoc',
  tieu_hoan_dan: 'consumables/tieu_hoan_dan',
  cuu_hoa_ngoc_lo_hoan: 'consumables/cuu_hoa_ngoc_lo_hoan',
  bound_cuu_hoa_ngoc_lo_hoan: 'consumables/bound_cuu_hoa_ngoc_lo_hoan',
  sinh_sinh_tao_hoa_dan: 'consumables/sinh_sinh_tao_hoa_dan',
  thua_khi_am: 'consumables/thua_khi_am',
  sinh_mach_dan: 'consumables/sinh_mach_dan',
  dai_hoan_dan: 'consumables/dai_hoan_dan',
  thien_linh_nguyen_duong_dan: 'consumables/thien_linh_nguyen_duong_dan',
  thanh_tam_giai_doc_dan: 'consumables/thanh_tam_giai_doc_dan',
  dai_luc_ho_cot_hoan: 'consumables/dai_luc_ho_cot_hoan',
  ngung_than_tu_khi_dan: 'consumables/ngung_than_tu_khi_dan',
  tuyet_lien_bang_tam_dan: 'consumables/tuyet_lien_bang_tam_dan',
  thong_mach_dan: 'consumables/thong_mach_dan',
  man_luc_long_cot_dan: 'consumables/man_luc_long_cot_dan',
  tat_phong_khinh_than_dan: 'consumables/tat_phong_khinh_than_dan',
  thai_hu_can_cot_dan: 'consumables/thai_hu_can_cot_dan',
  uyen_hai_noi_tuc_dan: 'consumables/uyen_hai_noi_tuc_dan',
  minh_tam_kien_tinh_dan: 'consumables/minh_tam_kien_tinh_dan',
  pha_vong_vo_tran_dan: 'consumables/pha_vong_vo_tran_dan',
  o_dau_thoi_cot_cao: 'consumables/o_dau_thoi_cot_cao',
  ban_bo_thanh_doc: 'consumables/ban_bo_thanh_doc',
  thap_huong_nhuoc_can_tan: 'consumables/thap_huong_nhuoc_can_tan',
  hac_ngoc_doan_truong_doc: 'consumables/hac_ngoc_doan_truong_doc',
  man_da_la_me_hon_cao: 'consumables/man_da_la_me_hon_cao',
  tam_tieu_tieu_dao_tan: 'consumables/tam_tieu_tieu_dao_tan',
  // Ores, forging stones, materials, silk, woods, crops & bait (27)
  quang_sat: 'materials/quang_sat',
  iron_scrap: 'materials/iron_scrap',
  tinh_luyen_thiet: 'materials/tinh_luyen_thiet',
  huyen_thiet_tinh: 'materials/huyen_thiet_tinh',
  thien_tinh_thiet: 'materials/thien_tinh_thiet',
  hoa_vi_phoi: 'materials/hoa_vi_phoi',
  than_binh_nguyen_phoi: 'materials/than_binh_nguyen_phoi',
  doan_bao_thach: 'materials/doan_bao_thach',
  huyet_tinh_thach: 'materials/huyet_tinh_thach',
  tho_tinh: 'materials/tho_tinh',
  nuoc_toi_thep: 'materials/nuoc_toi_thep',
  ngu_hanh_tinh_hoa: 'materials/ngu_hanh_tinh_hoa',
  tinh_hoa_bao_the: 'materials/tinh_hoa_bao_the',
  tuy_co_ngoc_gian: 'materials/tuy_co_ngoc_gian',
  giay_vo_kinh: 'materials/giay_vo_kinh',
  to_tam: 'materials/to_tam',
  lua_tuyet: 'materials/lua_tuyet',
  moi_cau: 'materials/moi_cau',
  go_tho: 'materials/go_tho',
  go_than: 'materials/go_than',
  than_cui: 'materials/than_cui',
  cao_luong: 'materials/cao_luong',
  gao_nep: 'materials/gao_nep',
  thanh_mai: 'materials/thanh_mai',
  la_dau_tam: 'materials/la_dau_tam',
  hat_giong_luong: 'materials/hat_giong_luong',
  nong_san_luong: 'materials/nong_san_luong',
  // 7 Precious Minerals (mapped cleanly to verified crystal art)
  han_thiet: 'gems/tinh_hon_t2',
  xich_viem_dong: 'gems/liet_tam_t2',
  huyen_thiet_khoang: 'gems/tran_son_t2',
  to_bang_tam: 'gems/sinh_mach_t2',
  bich_lan_tinh: 'gems/tu_hai_t2',
  van_thiet_sa: 'gems/pha_quan_t3',
  thanh_ngoc_tuy: 'gems/tinh_nhan_t3',
  // 12 Basic + 12 Masterwork Blueprints
  ...Object.fromEntries(
    BASIC_BLUEPRINT_CATALOG.map((bp) => [bp.blueprintId, 'materials/giay_vo_kinh']),
  ),
  ...Object.fromEntries(
    MASTERWORK_BLUEPRINT_CATALOG.map((bp) => [bp.blueprintId, 'materials/tuy_co_ngoc_gian']),
  ),
  // 12 Bespoke Masterwork Templates
  mw_lan_bi_trien_thu_t0: 'equipment/fist_t0',
  mw_tinh_tam_quan_mao_t0: 'equipment/helmet_t0',
  mw_thanh_suong_kiem_t1: 'equipment/sword_t1',
  mw_nhan_linh_dao_t1: 'equipment/saber_t1',
  mw_tat_phong_ngoa_t1: 'equipment/boots_t1',
  mw_huyen_thiet_con_t2: 'equipment/spear_staff_t2',
  mw_khong_tuoc_tram_t2: 'equipment/dual_dagger_t2',
  mw_luc_khoi_cam_t2: 'equipment/hidden_flute_t2',
  mw_o_kim_nhuyen_giap_t2: 'equipment/armor_t2',
  mw_huyen_ngoc_chi_t2: 'equipment/ring_t2',
  mw_bang_tam_ngoc_boi_t3: 'equipment/necklace_t3',
  mw_thien_cong_luyen_khi_t3: 'equipment/armor_t3',
}

const ITEM_ID_ALIASES: Readonly<Record<string, string>> = {
  courier_steed_t0: 'tuan_ma_thuong',
  ngo_dao_tuu: 'my_tuu_ngo_dao',
  tinh_tam_tra: 'thanh_tam_tra',
  ngoc_lo_hoan: 'cuu_hoa_ngoc_lo_hoan',
  tinh_thiet: 'thien_tinh_thiet',
  huyen_thiet: 'huyen_thiet_tinh',
  da_tro_ren: 'doan_bao_thach',
  da_ren: 'doan_bao_thach',
  tho_ngoc: 'tho_tinh',
  phoi_hoa_vi: 'hoa_vi_phoi',
  nguyen_phoi_than_binh: 'than_binh_nguyen_phoi',
  silk_cocoons: 'to_tam',
  mulberry_leaf: 'la_dau_tam',
}

const WEAPON_QUAL_KEYS: ReadonlySet<string> = new Set([
  'sword',
  'saber',
  'spear_staff',
  'fist',
  'dual_dagger',
  'hidden_flute',
])

export function resolveEmptyEquipmentSlotIconUrl(slotId: EquipmentSlotId | 'mount'): string {
  return wuxiaControlUrl(`equipment-slot-${slotId}-v1`)
}

const WEAPON_MASTERY_ALIASES: Readonly<Record<string, WeaponQualificationKey>> = {
  quyen: 'fist',
  kiem: 'sword',
  dao: 'saber',
  con: 'spear_staff',
  amkhi: 'dual_dagger',
  am_khi: 'dual_dagger',
  amluat: 'hidden_flute',
  am_luat: 'hidden_flute',
  staff: 'spear_staff',
  spear: 'spear_staff',
  polearm: 'spear_staff',
  dagger: 'dual_dagger',
  dual: 'dual_dagger',
  flute: 'hidden_flute',
  hidden: 'hidden_flute',
  throwing: 'hidden_flute',
  glove: 'fist',
  gauntlet: 'fist',
  claw: 'fist',
}

function normalizeWeaponFamily(
  weaponType?: WeaponQualificationKey | string | null,
  templateId?: string | null,
): WeaponQualificationKey | null {
  const rawType = (weaponType ?? '').trim().toLowerCase()
  if (WEAPON_QUAL_KEYS.has(rawType)) {
    return rawType as WeaponQualificationKey
  }
  const mappedAlias = WEAPON_MASTERY_ALIASES[rawType]
  if (mappedAlias) return mappedAlias

  const tpl = (templateId ?? '').trim().toLowerCase()
  if (!tpl) return null
  if (
    tpl.includes('spear_staff') ||
    tpl.includes('staff') ||
    tpl.includes('spear') ||
    tpl.includes('truong') ||
    tpl.includes('bong') ||
    /(?:^|_)con(?:_|$)/.test(tpl)
  ) {
    return 'spear_staff'
  }
  if (
    tpl.includes('dual_dagger') ||
    tpl.includes('dagger') ||
    tpl.includes('am_khi') ||
    tpl.includes('amkhi') ||
    tpl.includes('khong_tuoc') ||
    tpl.includes('song_') ||
    tpl.includes('chuy') ||
    tpl.includes('doan') ||
    /(?:^|_)trao(?:_|$)/.test(tpl)
  ) {
    return 'dual_dagger'
  }
  if (
    tpl.includes('hidden_flute') ||
    tpl.includes('flute') ||
    tpl.includes('am_luat') ||
    tpl.includes('amluat') ||
    tpl.includes('luc_khoi') ||
    /(?:^|_)cam(?:_|$)/.test(tpl) ||
    /(?:^|_)dich(?:_|$)/.test(tpl) ||
    tpl.includes('tieu') ||
    tpl.includes('cham') ||
    /(?:^|_)dart(?:_|$)/.test(tpl)
  ) {
    return 'hidden_flute'
  }
  if (
    tpl.includes('fist') ||
    tpl.includes('gauntlet') ||
    tpl.includes('quyen') ||
    tpl.includes('ho_uyen') ||
    tpl.includes('trien_thu') ||
    tpl.includes('thu_sao')
  ) {
    return 'fist'
  }
  if (
    tpl.includes('saber') ||
    tpl.includes('blade') ||
    tpl.includes('gioi_dao') ||
    /(?:^|_)dao(?:_|$)/.test(tpl)
  ) {
    return 'saber'
  }
  if (tpl.includes('sword') || tpl.includes('jian') || tpl.includes('kiem')) {
    return 'sword'
  }
  return null
}

function resolveEquipmentTierIndex(tierIndex?: number | null, templateId?: string | null): number {
  if (typeof tierIndex === 'number' && Number.isFinite(tierIndex)) {
    return Math.max(0, Math.min(3, Math.floor(tierIndex)))
  }
  const tpl = (templateId ?? '').toLowerCase()
  if (!tpl) return 0
  const suffixMatch = tpl.match(/_t(\d+)(?:_|$)/)
  if (suffixMatch) {
    return Math.max(0, Math.min(3, Number(suffixMatch[1])))
  }
  if (tpl.includes('great_grandmaster') || tpl.includes('dai_tong_su') || tpl.includes('legendary') || tpl.includes('imperial')) {
    return 3
  }
  if (tpl.includes('grandmaster') || tpl.includes('tong_su') || tpl.includes('epic')) {
    return 2
  }
  if (tpl.includes('innate') || tpl.includes('tien_thien') || tpl.includes('rare')) {
    return 1
  }
  return 0
}

export function resolveMountIconUrl(
  mountIdOrTier?: string | number | null,
  fallbackTier?: number | null,
): string {
  if (typeof mountIdOrTier === 'string' && mountIdOrTier.trim().length > 0) {
    const cleaned = mountIdOrTier.trim().toLowerCase().replace(/^(?:shop_|mount_)/, '')
    const canonical = ITEM_ID_ALIASES[cleaned] ?? cleaned
    if (CANONICAL_MOUNT_SET.has(canonical)) {
      return `${WUXIA_ITEM_ICON_BASE}/mounts/${canonical}.png`
    }
    const tierToken = cleaned.match(/^(?:mount_tier_|tier_)?(\d+)$/)
    if (tierToken) {
      const idx = Math.max(0, Math.min(CANONICAL_HORSE_TIER_ICON_IDS.length - 1, Number(tierToken[1]) - 1))
      const resolvedId = CANONICAL_HORSE_TIER_ICON_IDS[idx] ?? 'tuan_ma_thuong'
      return `${WUXIA_ITEM_ICON_BASE}/mounts/${resolvedId}.png`
    }
  }
  const rawTier = typeof mountIdOrTier === 'number' ? mountIdOrTier : (fallbackTier ?? 1)
  const clampedIdx = Math.max(
    0,
    Math.min(CANONICAL_HORSE_TIER_ICON_IDS.length - 1, Math.floor(rawTier) - 1),
  )
  const fallbackId = CANONICAL_HORSE_TIER_ICON_IDS[clampedIdx] ?? 'tuan_ma_thuong'
  return `${WUXIA_ITEM_ICON_BASE}/mounts/${fallbackId}.png`
}

export function resolveEquipmentItemIconUrl(
  slotId: EquipmentSlotId | 'mount',
  weaponType?: WeaponQualificationKey | string | null,
  templateId?: string | null,
  tierIndex?: number | null,
): string {
  if (slotId === 'mount') {
    return resolveMountIconUrl(templateId, tierIndex)
  }
  const tpl = (templateId ?? '').toLowerCase()
  const tier = resolveEquipmentTierIndex(tierIndex, tpl)
  if (slotId === 'weapon') {
    if (tpl.includes('cuu_hoan_gioi_dao')) {
      return `${WUXIA_ITEM_ICON_BASE}/equipment/cuu_hoan_gioi_dao_t0.png`
    }
    const family = normalizeWeaponFamily(weaponType, tpl) ?? 'sword'
    return `${WUXIA_ITEM_ICON_BASE}/equipment/${family}_t${tier}.png`
  }
  return `${WUXIA_ITEM_ICON_BASE}/equipment/${slotId}_t${tier}.png`
}

function stripKnownPrefix(rawId: string): string {
  return rawId
    .replace(/^(?:shop_|item_|mat_|herb_|food_|wine_|pill_|stone_|seed_|crate_|box_)/, '')
}

export function resolveItemIconUrlById(
  rawItemId: string,
  options?: {
    readonly mountTier?: number
    readonly slotId?: EquipmentSlotId | 'mount'
    readonly weaponType?: WeaponQualificationKey | string
    readonly tierIndex?: number
  },
): string | null {
  const lower = rawItemId.trim().toLowerCase()
  if (!lower) return null

  const candidate = ITEM_ID_ALIASES[lower] ?? stripKnownPrefix(lower)
  const resolvedKey = ITEM_ID_ALIASES[candidate] ?? candidate

  const directRel = ITEM_ICON_RELATIVE_PATHS[resolvedKey] ?? ITEM_ICON_RELATIVE_PATHS[lower]
  if (directRel) {
    return `${WUXIA_ITEM_ICON_BASE}/${directRel}.png`
  }

  if (CANONICAL_HERB_SET.has(resolvedKey) || CANONICAL_HERB_SET.has(lower)) {
    const herbId = CANONICAL_HERB_SET.has(lower) ? lower : resolvedKey
    return `${WUXIA_HERB_ICON_BASE}/${herbId}.png`
  }

  if (CANONICAL_MOUNT_SET.has(resolvedKey) || lower.startsWith('mount_')) {
    return resolveMountIconUrl(resolvedKey, options?.mountTier)
  }

  if (lower.startsWith('scroll_manual_')) {
    const scrollId = lower.slice('scroll_manual_'.length)
    if (CANONICAL_XINFA_BOOK_SCROLL_IDS.has(scrollId)) {
      return wuxiaXinfaBookUrl('yin', scrollId)
    }
  }

  if (options?.slotId) {
    return resolveEquipmentItemIconUrl(
      options.slotId,
      options.weaponType,
      lower,
      options.tierIndex,
    )
  }

  return null
}
