// Canonical visual casting map for all 59 world NPCs across 11 zones -> 34 Co Long cel-anime actor packs.

import type { CompassDirection } from '@/core/foundation/spatial25d'

export const NPC_ARCHETYPE_PACK_IDS: readonly string[] = [
  'npc_thieu_lam_phuong_truong_bb022',
  'npc_thieu_lam_thu_toa_bb021',
  'npc_thieu_lam_la_han_bd060',
  'npc_thieu_lam_tao_dia_bb019',
  'npc_thieu_lam_su_gia_bb027',
  'npc_vo_dang_chan_nhan_bb046',
  'npc_vo_dang_chuong_mon_bc031',
  'npc_vo_dang_dai_hiep_bb033',
  'npc_cai_bang_bang_chu_ba014',
  'npc_cai_bang_lao_tien_boi_ba016',
  'npc_cai_bang_truong_lao_ba015',
  'npc_cai_bang_de_tu_bd035',
  'npc_dao_hoa_dao_chu_bc030',
  'npc_dao_hoa_co_nuong_ea002',
  'npc_dao_hoa_su_huynh_bd073',
  'npc_ngu_doc_giao_chu_da009',
  'npc_ngu_doc_thieu_chu_dc001',
  'npc_ngu_doc_truong_lao_bc028',
  'npc_truong_thon_bb018',
  'npc_phu_doan_bb054',
  'npc_tuong_quan_bd070',
  'npc_vo_su_bb008',
  'npc_loi_dai_quan_bb058',
  'npc_thuong_hoi_bb056',
  'npc_tap_hoa_bb001',
  'npc_tieu_nhi_bc022',
  'npc_cho_den_bd104',
  'npc_thien_co_ba005',
  'npc_trinh_sat_bd058',
  'npc_nghe_kim_tho_ren_bc002',
  'npc_nghe_moc_lao_nong_bd076',
  'npc_nghe_thuy_dai_phu_bb003',
  'npc_nghe_hoa_tuu_quan_ec001',
  'npc_nghe_tho_tieu_dau_bb039',
] as const

export const NPC_VISUAL_PACK_MAP: Readonly<Record<string, string>> = {
  npc_cai_bang_hong_that_cong: 'npc_cai_bang_lao_tien_boi_ba016',
  npc_cai_bang_kieu_phong: 'npc_cai_bang_bang_chu_ba014',
  npc_cai_bang_lo_huu_cuoc: 'npc_cai_bang_truong_lao_ba015',
  npc_cai_bang_truong_lao_o_y: 'npc_cai_bang_truong_lao_ba015',
  npc_cai_bang_truong_lao_tinh_y: 'npc_cai_bang_truong_lao_ba015',
  npc_dao_hoa_hoang_dung: 'npc_dao_hoa_co_nuong_ea002',
  npc_dao_hoa_hoang_duoc_su: 'npc_dao_hoa_dao_chu_bc030',
  npc_dao_hoa_khuc_linh_phong: 'npc_dao_hoa_su_huynh_bd073',
  npc_dao_hoa_luc_thua_phong: 'npc_dao_hoa_su_huynh_bd073',
  npc_duoc_su: 'npc_nghe_thuy_dai_phu_bb003',
  npc_gia_hung_beggar_outpost: 'npc_cai_bang_de_tu_bd035',
  npc_gia_hung_breakthrough_gate: 'npc_loi_dai_quan_bb058',
  npc_gia_hung_merchant: 'npc_thuong_hoi_bb056',
  npc_gia_hung_thieu_lam_envoy: 'npc_thieu_lam_su_gia_bb027',
  npc_hac_thuy_apothecary: 'npc_nghe_thuy_dai_phu_bb003',
  npc_hac_thuy_beggar_intel: 'npc_cai_bang_de_tu_bd035',
  npc_hac_thuy_black_market_merchant: 'npc_cho_den_bd104',
  npc_hac_thuy_breakthrough_gate: 'npc_vo_su_bb008',
  npc_hac_thuy_convoy_master: 'npc_nghe_tho_tieu_dau_bb039',
  npc_hac_thuy_innkeeper: 'npc_tap_hoa_bb001',
  npc_hac_thuy_magistrate: 'npc_tuong_quan_bd070',
  npc_hac_thuy_smithy: 'npc_nghe_kim_tho_ren_bc002',
  npc_hac_thuy_tavern: 'npc_nghe_hoa_tuu_quan_ec001',
  npc_lac_duong_beggar_intel: 'npc_cai_bang_de_tu_bd035',
  npc_lac_duong_breakthrough_gate: 'npc_loi_dai_quan_bb058',
  npc_lac_duong_escort: 'npc_nghe_tho_tieu_dau_bb039',
  npc_lac_duong_magistrate: 'npc_phu_doan_bb054',
  npc_lac_duong_master_earth: 'npc_nghe_tho_tieu_dau_bb039',
  npc_lac_duong_master_fire: 'npc_nghe_hoa_tuu_quan_ec001',
  npc_lac_duong_master_metal: 'npc_nghe_kim_tho_ren_bc002',
  npc_lac_duong_master_water: 'npc_nghe_thuy_dai_phu_bb003',
  npc_lac_duong_master_wood: 'npc_nghe_moc_lao_nong_bd076',
  npc_lac_duong_merchant: 'npc_thuong_hoi_bb056',
  npc_master_earth: 'npc_nghe_tho_tieu_dau_bb039',
  npc_master_fire: 'npc_nghe_hoa_tuu_quan_ec001',
  npc_master_metal: 'npc_nghe_kim_tho_ren_bc002',
  npc_master_water: 'npc_nghe_thuy_dai_phu_bb003',
  npc_master_wood: 'npc_nghe_moc_lao_nong_bd076',
  npc_ngu_doc_bach_mo: 'npc_ngu_doc_truong_lao_bc028',
  npc_ngu_doc_ha_thiet_thu: 'npc_ngu_doc_thieu_chu_dc001',
  npc_ngu_doc_huyet_xa: 'npc_ngu_doc_truong_lao_bc028',
  npc_ngu_doc_lam_phuong_hoang: 'npc_ngu_doc_giao_chu_da009',
  npc_road_hiem_dia_convoy_scout: 'npc_trinh_sat_bd058',
  npc_road_hiem_dia_garrison_warden: 'npc_tuong_quan_bd070',
  npc_road_hiem_dia_hermit_apothecary: 'npc_nghe_moc_lao_nong_bd076',
  npc_thien_co: 'npc_thien_co_ba005',
  npc_thieu_lam_huyen_kho: 'npc_thieu_lam_thu_toa_bb021',
  npc_thieu_lam_huyen_tich: 'npc_thieu_lam_thu_toa_bb021',
  npc_thieu_lam_huyen_tu: 'npc_thieu_lam_phuong_truong_bb022',
  npc_thieu_lam_kho_tue: 'npc_thieu_lam_la_han_bd060',
  npc_thieu_lam_tao_dia_tang: 'npc_thieu_lam_tao_dia_bb019',
  npc_thuong_nhan: 'npc_tap_hoa_bb001',
  npc_tieu_nhi: 'npc_tieu_nhi_bc022',
  npc_truong_thon: 'npc_truong_thon_bb018',
  npc_vo_dang_du_lien_chau: 'npc_vo_dang_dai_hiep_bb033',
  npc_vo_dang_truong_mon: 'npc_vo_dang_chuong_mon_bc031',
  npc_vo_dang_truong_tam_phong: 'npc_vo_dang_chan_nhan_bb046',
  npc_vo_dang_truong_tung_khe: 'npc_vo_dang_dai_hiep_bb033',
  npc_vo_su: 'npc_vo_su_bb008',
}

const ROLE_FALLBACK_PACK_MAP: Readonly<Record<string, string>> = {
  merchant: 'npc_tap_hoa_bb001',
  breakthrough_gate: 'npc_vo_su_bb008',
  sect_envoy: 'npc_thieu_lam_su_gia_bb027',
  sect_elder: 'npc_vo_dang_dai_hiep_bb033',
  beggar_intel: 'npc_cai_bang_de_tu_bd035',
  profession_master: 'npc_nghe_thuy_dai_phu_bb003',
  magistrate: 'npc_truong_thon_bb018',
}

const DEFAULT_NPC_FALLBACK_PACK = 'npc_truong_thon_bb018'

const ORDERED_COMPASS_8: readonly CompassDirection[] = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
]

export function resolveNpcActorPackId(npcId: string, role?: string): string {
  const direct = NPC_VISUAL_PACK_MAP[npcId]
  if (direct) return direct
  if (role) {
    const byRole = ROLE_FALLBACK_PACK_MAP[role]
    if (byRole) return byRole
  }
  return DEFAULT_NPC_FALLBACK_PACK
}

// Deterministic FNV-1a phase offset in [0, 3.0) seconds so neighboring NPCs never sway in unison.
export function computeDeterministicPhaseOffsetSec(npcId: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < npcId.length; i += 1) {
    hash ^= npcId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return ((hash % 3000) / 1000)
}

// Maps world XZ vector from NPC toward hero into the nearest discrete 8-way compass facing.
export function directionFromDeltaXZ(
  dx: number,
  dz: number,
  fallback: CompassDirection = 'south',
): CompassDirection {
  if (dx * dx + dz * dz < 1e-4) return fallback
  const angleRad = Math.atan2(dx, dz)
  const sector = Math.round(angleRad / (Math.PI * 0.25))
  const idx = ((sector % 8) + 8) % 8
  return ORDERED_COMPASS_8[idx] ?? fallback
}
