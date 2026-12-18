// Declarative 1-of-1 bespoke skill kits for all 13 official Wuxia bosses
// (5 Golden World Bosses, 7 Bi Canh Dungeon Bosses, 1 Wilderness Boss),
// 1-skill Elite kits, synchronized Sect Exit Formation kits, and clean NPC Spar duelist kit.
// Pure data + table lookup (zero content-ID branching, zero vitals mutation).

import type { ElementOrPhysical } from '../contracts/combat'
import type { EnemyTelegraphShapeKind, EnemyTelegraphVisualKind, WorldEnemyTier } from '../contracts/worldRuntime'

export type EnemyAttackStyle = 'melee' | 'ranged'
export type EnemyTelegraphKind = EnemyTelegraphVisualKind
export type EnemySkillShape = EnemyTelegraphShapeKind

export interface EnemySkillDef {
  readonly skillId: string; readonly nameKey: string; readonly telegraphKind: EnemyTelegraphKind
  readonly shape: EnemySkillShape; readonly phaseMin: 1 | 2; readonly windupSec: number
  readonly cooldownSec: number; readonly rangePx: number; readonly radiusPx: number
  readonly innerRadiusPx?: number; readonly arcAngleDeg?: number; readonly powerMultiplier: number
  readonly parryBreakBonus: number; readonly animClip?: string
  readonly projectileCount?: number; readonly projectileSpreadDeg?: number
  readonly projectileSpeedPxPerSec?: number; readonly groundZoneDurationSec?: number
  readonly element?: ElementOrPhysical
}

const sk = (spec: Omit<EnemySkillDef, 'nameKey' | 'parryBreakBonus'> & { readonly parryBreakBonus?: number }): EnemySkillDef => ({
  ...spec,
  nameKey: `enemySkills.${spec.skillId}.name`,
  parryBreakBonus: spec.parryBreakBonus ?? 0,
})

// 1-signature-telegraph Elite kits
const ELITE_MELEE_KIT_V34: readonly EnemySkillDef[] = [
  sk({
    skillId: 'elite_gold_heavy_cleave', telegraphKind: 'amber_directional', shape: 'melee_cleave',
    phaseMin: 1, windupSec: 0.75, cooldownSec: 5.8, rangePx: 94, radiusPx: 108, arcAngleDeg: 120, powerMultiplier: 1.55,
  }),
]

const ELITE_RANGED_KIT_V34: readonly EnemySkillDef[] = [
  sk({
    skillId: 'elite_gold_piercing_volley', telegraphKind: 'amber_directional', shape: 'projectile_volley',
    phaseMin: 1, windupSec: 0.72, cooldownSec: 5.8, rangePx: 260, radiusPx: 22, powerMultiplier: 1.35,
    projectileCount: 3, projectileSpreadDeg: 28, projectileSpeedPxPerSec: 420,
  }),
]

const ELITE_POISON_KIT_V34: readonly EnemySkillDef[] = [
  sk({
    skillId: 'elite_red_venom_burst', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone',
    phaseMin: 1, windupSec: 0.95, cooldownSec: 8.5, rangePx: 235, radiusPx: 118, powerMultiplier: 1.55,
    groundZoneDurationSec: 4.2, element: 'wood',
  }),
]

// Synchronized Sect Exit Formation kits (1 coordinated telegraph every 6-8s across the formation)
const FORMATION_THAP_BAT_DONG_NHAN_KIT: readonly EnemySkillDef[] = [
  sk({
    skillId: 'form_thap_bat_dong_nhan_tran', telegraphKind: 'crimson_heavy', shape: 'circle_aoe',
    phaseMin: 1, windupSec: 0.95, cooldownSec: 7.0, rangePx: 145, radiusPx: 142, powerMultiplier: 1.75, element: 'metal',
  }),
]

const FORMATION_CHAN_VO_THAT_TIET_KIT: readonly EnemySkillDef[] = [
  sk({
    skillId: 'form_chan_vo_that_tiet_kiem', telegraphKind: 'amber_directional', shape: 'cone_aoe',
    phaseMin: 1, windupSec: 0.85, cooldownSec: 6.8, rangePx: 160, radiusPx: 160, arcAngleDeg: 95, powerMultiplier: 1.7, element: 'earth',
  }),
]

// Clean 1-HP NPC Spar duelist kit (no poison pools or random auras)
const NPC_SPAR_DUELIST_KIT: readonly EnemySkillDef[] = [
  sk({
    skillId: 'npc_spar_luan_kiem', telegraphKind: 'amber_directional', shape: 'melee_cleave',
    phaseMin: 1, windupSec: 0.72, cooldownSec: 5.5, rangePx: 92, radiusPx: 98, arcAngleDeg: 110, powerMultiplier: 1.35,
  }),
]

// --- 5 Golden World Bosses ---
const KIT_BOSS_GOLD_METAL: readonly EnemySkillDef[] = [
  sk({ skillId: 'gm_kim_mao_cuong_tram', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.72, cooldownSec: 4.8, rangePx: 112, radiusPx: 128, arcAngleDeg: 140, powerMultiplier: 1.65, element: 'metal' }),
  sk({ skillId: 'gm_su_tu_hong_chan', telegraphKind: 'crimson_heavy', shape: 'cone_aoe', phaseMin: 1, windupSec: 0.92, cooldownSec: 7.4, rangePx: 145, radiusPx: 155, arcAngleDeg: 95, powerMultiplier: 1.95, element: 'metal' }),
  sk({ skillId: 'gm_kim_cang_hoanh_thien_tram', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.05, cooldownSec: 9.2, rangePx: 215, radiusPx: 215, innerRadiusPx: 75, powerMultiplier: 2.3, element: 'metal' }),
  sk({ skillId: 'gm_kim_dao_lien_hoan', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 2, windupSec: 0.76, cooldownSec: 6.6, rangePx: 270, radiusPx: 20, powerMultiplier: 1.45, projectileCount: 5, projectileSpreadDeg: 44, projectileSpeedPxPerSec: 450, element: 'metal' }),
]

// boss_gold_wood has verified baked attack_2 & attack_3 clips
const KIT_BOSS_GOLD_WOOD: readonly EnemySkillDef[] = [
  sk({ skillId: 'gw_doc_long_tram_phong', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 1, windupSec: 0.68, cooldownSec: 5.0, rangePx: 265, radiusPx: 20, powerMultiplier: 1.4, projectileCount: 3, projectileSpreadDeg: 30, projectileSpeedPxPerSec: 440, element: 'wood', animClip: 'attack_2' }),
  sk({ skillId: 'gw_mieu_cuong_chuong_khi', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 1, windupSec: 0.95, cooldownSec: 7.8, rangePx: 245, radiusPx: 130, powerMultiplier: 1.75, groundZoneDurationSec: 4.8, element: 'wood', animClip: 'attack_2' }),
  sk({ skillId: 'gw_van_xa_doc_vuc', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 1.02, cooldownSec: 9.2, rangePx: 250, radiusPx: 175, powerMultiplier: 2.15, groundZoneDurationSec: 6.0, element: 'wood', animClip: 'attack_3' }),
  sk({ skillId: 'gw_doc_long_xuyen_tam', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 2, windupSec: 0.72, cooldownSec: 6.4, rangePx: 245, radiusPx: 245, arcAngleDeg: 40, powerMultiplier: 1.85, element: 'wood', animClip: 'attack_3' }),
]

const KIT_BOSS_GOLD_WATER: readonly EnemySkillDef[] = [
  sk({ skillId: 'gwa_bich_ba_kiem_khi', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 1, windupSec: 0.68, cooldownSec: 5.0, rangePx: 265, radiusPx: 20, powerMultiplier: 1.38, projectileCount: 4, projectileSpreadDeg: 36, projectileSpeedPxPerSec: 455, element: 'water' }),
  sk({ skillId: 'gwa_han_bang_xuyen_lang', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.70, cooldownSec: 6.2, rangePx: 240, radiusPx: 240, arcAngleDeg: 42, powerMultiplier: 1.78, element: 'water' }),
  sk({ skillId: 'gwa_trieu_thuy_ngung_han', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.02, cooldownSec: 9.0, rangePx: 220, radiusPx: 220, innerRadiusPx: 80, powerMultiplier: 2.25, element: 'water' }),
  sk({ skillId: 'gwa_giao_long_cuon_song', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 0.98, cooldownSec: 8.6, rangePx: 245, radiusPx: 155, powerMultiplier: 1.95, groundZoneDurationSec: 5.0, element: 'water' }),
]

const KIT_BOSS_GOLD_FIRE: readonly EnemySkillDef[] = [
  sk({ skillId: 'gf_xich_diem_liet_dao', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.70, cooldownSec: 4.8, rangePx: 114, radiusPx: 132, arcAngleDeg: 150, powerMultiplier: 1.68, element: 'fire' }),
  sk({ skillId: 'gf_hoa_lien_quat_thien', telegraphKind: 'crimson_heavy', shape: 'cone_aoe', phaseMin: 1, windupSec: 0.92, cooldownSec: 7.4, rangePx: 155, radiusPx: 168, arcAngleDeg: 105, powerMultiplier: 2.0, element: 'fire' }),
  sk({ skillId: 'gf_liet_hoa_phan_thien', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 1.0, cooldownSec: 9.0, rangePx: 220, radiusPx: 170, powerMultiplier: 2.1, groundZoneDurationSec: 5.5, element: 'fire' }),
  sk({ skillId: 'gf_hoa_vong_no_phat', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.02, cooldownSec: 9.2, rangePx: 215, radiusPx: 215, innerRadiusPx: 78, powerMultiplier: 2.3, element: 'fire' }),
]

const KIT_BOSS_GOLD_EARTH: readonly EnemySkillDef[] = [
  sk({ skillId: 'ge_son_nhac_tram_ap', telegraphKind: 'crimson_heavy', shape: 'circle_aoe', phaseMin: 1, windupSec: 0.92, cooldownSec: 6.4, rangePx: 128, radiusPx: 140, powerMultiplier: 1.9, element: 'earth' }),
  sk({ skillId: 'ge_thai_son_hoanh_tau', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.72, cooldownSec: 5.6, rangePx: 175, radiusPx: 175, arcAngleDeg: 48, powerMultiplier: 1.75, element: 'earth' }),
  sk({ skillId: 'ge_dia_liet_son_bang', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.08, cooldownSec: 9.4, rangePx: 225, radiusPx: 225, innerRadiusPx: 82, powerMultiplier: 2.35, element: 'earth' }),
  sk({ skillId: 'ge_thach_pha_kinh_thien', telegraphKind: 'crimson_heavy', shape: 'cone_aoe', phaseMin: 2, windupSec: 0.94, cooldownSec: 7.8, rangePx: 160, radiusPx: 175, arcAngleDeg: 115, powerMultiplier: 2.05, element: 'earth' }),
]

// --- 7 Bi Canh Dungeon Bosses ---
const KIT_BOSS_HO_KINH_KIM_CANG: readonly EnemySkillDef[] = [
  sk({ skillId: 'dkc_kim_cang_giang_ma_con', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.74, cooldownSec: 5.0, rangePx: 108, radiusPx: 122, arcAngleDeg: 135, powerMultiplier: 1.6, element: 'metal' }),
  sk({ skillId: 'dkc_la_han_hoanh_tao', telegraphKind: 'crimson_heavy', shape: 'circle_aoe', phaseMin: 1, windupSec: 0.90, cooldownSec: 7.2, rangePx: 122, radiusPx: 132, powerMultiplier: 1.88, element: 'metal' }),
  sk({ skillId: 'dkc_dai_bi_kim_chung_chan', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.04, cooldownSec: 9.0, rangePx: 208, radiusPx: 208, innerRadiusPx: 74, powerMultiplier: 2.25, element: 'metal' }),
  sk({ skillId: 'dkc_phuc_ma_truc_tam', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 2, windupSec: 0.70, cooldownSec: 6.2, rangePx: 170, radiusPx: 170, arcAngleDeg: 42, powerMultiplier: 1.8, element: 'metal' }),
]

// boss_huyet_cot_ma_quan has verified baked attack_2 & attack_3 clips
const KIT_BOSS_HUYET_COT_MA_QUAN: readonly EnemySkillDef[] = [
  sk({ skillId: 'dhc_huyet_sat_liet_trao', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.68, cooldownSec: 4.8, rangePx: 110, radiusPx: 125, arcAngleDeg: 145, powerMultiplier: 1.62, element: 'fire', animClip: 'attack_2' }),
  sk({ skillId: 'dhc_cot_hoa_xuyen_tam', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.72, cooldownSec: 6.2, rangePx: 168, radiusPx: 168, arcAngleDeg: 44, powerMultiplier: 1.78, element: 'fire', animClip: 'attack_2' }),
  sk({ skillId: 'dhc_huyet_tri_no_phat', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 0.98, cooldownSec: 8.8, rangePx: 215, radiusPx: 162, powerMultiplier: 2.05, groundZoneDurationSec: 5.2, element: 'fire', animClip: 'attack_3' }),
  sk({ skillId: 'dhc_ma_huyet_hoan_sat', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.04, cooldownSec: 9.2, rangePx: 210, radiusPx: 210, innerRadiusPx: 72, powerMultiplier: 2.25, element: 'fire', animClip: 'attack_3' }),
]

const KIT_BOSS_XICH_THIET_LO_CHU: readonly EnemySkillDef[] = [
  sk({ skillId: 'dcl_xich_thiet_trong_chuy', telegraphKind: 'crimson_heavy', shape: 'circle_aoe', phaseMin: 1, windupSec: 0.90, cooldownSec: 6.4, rangePx: 126, radiusPx: 138, powerMultiplier: 1.9, element: 'fire' }),
  sk({ skillId: 'dcl_dung_nham_phun_trao', telegraphKind: 'amber_directional', shape: 'cone_aoe', phaseMin: 1, windupSec: 0.80, cooldownSec: 6.0, rangePx: 148, radiusPx: 158, arcAngleDeg: 95, powerMultiplier: 1.78, element: 'fire' }),
  sk({ skillId: 'dcl_thien_lo_hoa_vuc', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 1.0, cooldownSec: 9.0, rangePx: 220, radiusPx: 168, powerMultiplier: 2.1, groundZoneDurationSec: 5.5, element: 'fire' }),
  sk({ skillId: 'dcl_bach_luyen_chan_thien', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.05, cooldownSec: 9.4, rangePx: 216, radiusPx: 216, innerRadiusPx: 78, powerMultiplier: 2.3, element: 'fire' }),
]

const KIT_BOSS_VAN_DOC_DUOC_VUONG: readonly EnemySkillDef[] = [
  sk({ skillId: 'ddv_van_doc_tieu_vu', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 1, windupSec: 0.68, cooldownSec: 5.0, rangePx: 260, radiusPx: 20, powerMultiplier: 1.38, projectileCount: 4, projectileSpreadDeg: 34, projectileSpeedPxPerSec: 440, element: 'wood' }),
  sk({ skillId: 'ddv_duoc_vuong_doc_dam', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 1, windupSec: 0.94, cooldownSec: 7.6, rangePx: 240, radiusPx: 136, powerMultiplier: 1.75, groundZoneDurationSec: 5.0, element: 'wood' }),
  sk({ skillId: 'ddv_bach_thao_tu_vuc', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 1.02, cooldownSec: 9.2, rangePx: 250, radiusPx: 178, powerMultiplier: 2.15, groundZoneDurationSec: 6.0, element: 'wood' }),
  sk({ skillId: 'ddv_doc_vuong_phan_hoa', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.04, cooldownSec: 9.0, rangePx: 212, radiusPx: 212, innerRadiusPx: 76, powerMultiplier: 2.25, element: 'wood' }),
]

// boss_tu_bao_trang_chu has verified baked attack_2 clip
const KIT_BOSS_TU_BAO_TRANG_CHU: readonly EnemySkillDef[] = [
  sk({ skillId: 'dtb_kim_tien_phi_tieu', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 1, windupSec: 0.66, cooldownSec: 4.8, rangePx: 265, radiusPx: 18, powerMultiplier: 1.35, projectileCount: 5, projectileSpreadDeg: 42, projectileSpeedPxPerSec: 470, element: 'metal', animClip: 'attack_2' }),
  sk({ skillId: 'dtb_tu_bao_xuyen_van', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.72, cooldownSec: 6.2, rangePx: 235, radiusPx: 235, arcAngleDeg: 40, powerMultiplier: 1.75, element: 'metal', animClip: 'attack_2' }),
  sk({ skillId: 'dtb_thien_kim_tan_hoa', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 2, windupSec: 0.78, cooldownSec: 6.8, rangePx: 280, radiusPx: 18, powerMultiplier: 1.48, projectileCount: 7, projectileSpreadDeg: 58, projectileSpeedPxPerSec: 480, element: 'metal', animClip: 'attack_2' }),
  sk({ skillId: 'dtb_hoang_kim_tran_vuc', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.02, cooldownSec: 9.0, rangePx: 215, radiusPx: 215, innerRadiusPx: 76, powerMultiplier: 2.25, element: 'metal', animClip: 'attack_2' }),
]

// boss_vo_lam_loi_chu has verified baked attack_2 & attack_3 clips
const KIT_BOSS_VO_LAM_LOI_CHU: readonly EnemySkillDef[] = [
  sk({ skillId: 'dvl_loi_dai_ba_quyen', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.68, cooldownSec: 4.8, rangePx: 108, radiusPx: 120, arcAngleDeg: 130, powerMultiplier: 1.65, element: 'earth', animClip: 'attack_2' }),
  sk({ skillId: 'dvl_chan_khi_pha_khong', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.70, cooldownSec: 6.0, rangePx: 178, radiusPx: 178, arcAngleDeg: 46, powerMultiplier: 1.8, element: 'earth', animClip: 'attack_2' }),
  sk({ skillId: 'dvl_vo_lam_chi_ton_chan', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.04, cooldownSec: 9.2, rangePx: 220, radiusPx: 220, innerRadiusPx: 80, powerMultiplier: 2.35, element: 'earth', animClip: 'attack_3' }),
  sk({ skillId: 'dvl_cuong_phong_lien_quyen', telegraphKind: 'crimson_heavy', shape: 'cone_aoe', phaseMin: 2, windupSec: 0.90, cooldownSec: 7.4, rangePx: 158, radiusPx: 168, arcAngleDeg: 110, powerMultiplier: 2.05, element: 'earth', animClip: 'attack_3' }),
]

const KIT_BOSS_TU_TUONG_CO_TON: readonly EnemySkillDef[] = [
  sk({ skillId: 'dtt_thanh_long_kiem_quang', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.54, cooldownSec: 3.3, rangePx: 270, radiusPx: 270, arcAngleDeg: 58, powerMultiplier: 2.50, parryBreakBonus: 24, element: 'wood' }),
  sk({ skillId: 'dtt_chu_tuoc_hoa_vu', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 1, windupSec: 0.58, cooldownSec: 3.6, rangePx: 295, radiusPx: 22, powerMultiplier: 2.15, parryBreakBonus: 20, projectileCount: 7, projectileSpreadDeg: 58, projectileSpeedPxPerSec: 515, element: 'fire' }),
  sk({ skillId: 'dtt_huyen_vu_bang_tran', telegraphKind: 'crimson_heavy', shape: 'poison_ground_zone', phaseMin: 2, windupSec: 0.85, cooldownSec: 5.8, rangePx: 255, radiusPx: 190, powerMultiplier: 2.65, parryBreakBonus: 28, groundZoneDurationSec: 7.0, element: 'water' }),
  sk({ skillId: 'dtt_tu_tuong_dich_chuyen', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 0.90, cooldownSec: 6.0, rangePx: 255, radiusPx: 255, innerRadiusPx: 32, powerMultiplier: 3.25, parryBreakBonus: 35, element: 'water' }),
]

// --- 13th Boss: Wilderness World Boss (verified baked attack_2 & attack_3 clips) ---
const KIT_BOSS_TAM_MA_TONG_SU: readonly EnemySkillDef[] = [
  sk({ skillId: 'tm_tam_ma_kiem_tram', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.70, cooldownSec: 4.8, rangePx: 112, radiusPx: 130, arcAngleDeg: 145, powerMultiplier: 1.65, element: 'fire', animClip: 'attack_2' }),
  sk({ skillId: 'tm_ma_kiem_xuyen_hon', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.68, cooldownSec: 6.0, rangePx: 180, radiusPx: 180, arcAngleDeg: 44, powerMultiplier: 1.78, element: 'fire', animClip: 'attack_2' }),
  sk({ skillId: 'tm_hoa_ma_phap_an', telegraphKind: 'crimson_heavy', shape: 'cone_aoe', phaseMin: 1, windupSec: 0.92, cooldownSec: 7.6, rangePx: 150, radiusPx: 165, arcAngleDeg: 100, powerMultiplier: 2.0, element: 'fire', animClip: 'attack_2' }),
  sk({ skillId: 'tm_tam_ma_diet_the_hoan', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.05, cooldownSec: 9.2, rangePx: 222, radiusPx: 222, innerRadiusPx: 80, powerMultiplier: 2.35, element: 'fire', animClip: 'attack_3' }),
  sk({ skillId: 'tm_van_kiem_quy_ma', telegraphKind: 'amber_directional', shape: 'projectile_volley', phaseMin: 2, windupSec: 0.76, cooldownSec: 6.6, rangePx: 280, radiusPx: 20, powerMultiplier: 1.48, projectileCount: 5, projectileSpreadDeg: 48, projectileSpeedPxPerSec: 465, element: 'fire', animClip: 'attack_3' }),
]

// --- Wave 6G Grand Ky Ngo #9D Boss: Huyen Anh Thach Bich (2-phase Golden-Ink Sword Phantom) ---
const KIT_BOSS_THAI_HUYEN_PHANTOM: readonly EnemySkillDef[] = [
  sk({ skillId: 'thp_thap_bo_kiem_tram', telegraphKind: 'amber_directional', shape: 'melee_cleave', phaseMin: 1, windupSec: 0.70, cooldownSec: 4.6, rangePx: 118, radiusPx: 136, arcAngleDeg: 145, powerMultiplier: 1.62, element: 'metal', animClip: 'attack_2' }),
  sk({ skillId: 'thp_ngo_cau_xuyen_suong', telegraphKind: 'amber_directional', shape: 'thrust_line', phaseMin: 1, windupSec: 0.68, cooldownSec: 5.6, rangePx: 210, radiusPx: 210, arcAngleDeg: 42, powerMultiplier: 1.75, element: 'metal', animClip: 'attack_2' }),
  sk({ skillId: 'thp_thach_bich_kim_van', telegraphKind: 'crimson_heavy', shape: 'expanding_ring', phaseMin: 2, windupSec: 1.02, cooldownSec: 8.6, rangePx: 228, radiusPx: 228, innerRadiusPx: 76, powerMultiplier: 2.28, element: 'metal', animClip: 'attack_3' }),
  sk({ skillId: 'thp_thai_huyen_kiem_vu', telegraphKind: 'crimson_heavy', shape: 'projectile_volley', phaseMin: 2, windupSec: 0.78, cooldownSec: 6.4, rangePx: 285, radiusPx: 20, powerMultiplier: 1.52, projectileCount: 6, projectileSpreadDeg: 52, projectileSpeedPxPerSec: 475, element: 'metal', animClip: 'attack_3' }),
]

export const BOSS_SKILL_KITS_BY_ID: Readonly<Record<string, readonly EnemySkillDef[]>> = {
  // 5 Golden World Bosses (+ legacy golden_*_boss aliases)
  kit_boss_gold_metal: KIT_BOSS_GOLD_METAL,
  golden_metal_boss: KIT_BOSS_GOLD_METAL,
  kit_boss_gold_wood: KIT_BOSS_GOLD_WOOD,
  golden_poison_boss: KIT_BOSS_GOLD_WOOD,
  kit_boss_gold_water: KIT_BOSS_GOLD_WATER,
  golden_water_boss: KIT_BOSS_GOLD_WATER,
  kit_boss_gold_fire: KIT_BOSS_GOLD_FIRE,
  golden_fire_boss: KIT_BOSS_GOLD_FIRE,
  kit_boss_gold_earth: KIT_BOSS_GOLD_EARTH,
  golden_earth_boss: KIT_BOSS_GOLD_EARTH,
  // 7 Bi Canh Dungeon Bosses
  kit_boss_ho_kinh_kim_cang: KIT_BOSS_HO_KINH_KIM_CANG,
  kit_boss_huyet_cot_ma_quan: KIT_BOSS_HUYET_COT_MA_QUAN,
  kit_boss_xich_thiet_lo_chu: KIT_BOSS_XICH_THIET_LO_CHU,
  kit_boss_van_doc_duoc_vuong: KIT_BOSS_VAN_DOC_DUOC_VUONG,
  kit_boss_tu_bao_trang_chu: KIT_BOSS_TU_BAO_TRANG_CHU,
  kit_boss_vo_lam_loi_chu: KIT_BOSS_VO_LAM_LOI_CHU,
  kit_boss_tu_tuong_co_ton: KIT_BOSS_TU_TUONG_CO_TON,
  // Wilderness World Boss & Wave 6G #9D Stone Wall Phantom Boss
  kit_boss_tam_ma_tong_su: KIT_BOSS_TAM_MA_TONG_SU,
  kit_boss_thai_huyen_phantom: KIT_BOSS_THAI_HUYEN_PHANTOM,
  // Elites, Sect Exit Formations, NPC Spar
  kit_elite_melee: ELITE_MELEE_KIT_V34,
  kit_elite_ranged: ELITE_RANGED_KIT_V34,
  kit_elite_poison: ELITE_POISON_KIT_V34,
  kit_formation_thap_bat_dong_nhan: FORMATION_THAP_BAT_DONG_NHAN_KIT,
  kit_formation_chan_vo_that_tiet: FORMATION_CHAN_VO_THAT_TIET_KIT,
  kit_npc_spar_duelist: NPC_SPAR_DUELIST_KIT,
}

const DEFAULT_SKILL_KIT_ID_BY_TEMPLATE: Readonly<Record<string, string>> = {
  boss_gold_metal: 'kit_boss_gold_metal',
  boss_gold_wood: 'kit_boss_gold_wood',
  boss_gold_water: 'kit_boss_gold_water',
  boss_gold_fire: 'kit_boss_gold_fire',
  boss_gold_earth: 'kit_boss_gold_earth',
  boss_ho_kinh_kim_cang: 'kit_boss_ho_kinh_kim_cang',
  boss_huyet_cot_ma_quan: 'kit_boss_huyet_cot_ma_quan',
  boss_xich_thiet_lo_chu: 'kit_boss_xich_thiet_lo_chu',
  boss_van_doc_duoc_vuong: 'kit_boss_van_doc_duoc_vuong',
  boss_tu_bao_trang_chu: 'kit_boss_tu_bao_trang_chu',
  boss_vo_lam_loi_chu: 'kit_boss_vo_lam_loi_chu',
  boss_tu_tuong_co_ton: 'kit_boss_tu_tuong_co_ton',
  boss_tam_ma_tong_su: 'kit_boss_tam_ma_tong_su',
  boss_ky_ngo_9d_thai_huyen_phantom: 'kit_boss_thai_huyen_phantom',
  tinh_anh_thiet_huyet: 'kit_elite_melee',
  tinh_anh_tat_phong: 'kit_elite_ranged',
  tinh_anh_doc_vu: 'kit_elite_poison',
}

export const CANONICAL_13_BOSS_TEMPLATE_IDS: readonly string[] = [
  'boss_gold_metal', 'boss_gold_wood', 'boss_gold_water', 'boss_gold_fire', 'boss_gold_earth',
  'boss_ho_kinh_kim_cang', 'boss_huyet_cot_ma_quan', 'boss_xich_thiet_lo_chu', 'boss_van_doc_duoc_vuong',
  'boss_tu_bao_trang_chu', 'boss_vo_lam_loi_chu', 'boss_tu_tuong_co_ton', 'boss_tam_ma_tong_su',
]

export function resolveSkillKitV34(input: {
  readonly tier: WorldEnemyTier
  readonly templateId: string
  readonly attackStyle: EnemyAttackStyle
  readonly skillKitId?: string
  readonly element?: ElementOrPhysical
}): { readonly skillKitId: string; readonly skills: readonly EnemySkillDef[] } {
  if (input.tier === 'normal') return { skillKitId: 'normal_basic', skills: [] }
  const explicitKitId = input.skillKitId ?? DEFAULT_SKILL_KIT_ID_BY_TEMPLATE[input.templateId]
  if (explicitKitId && BOSS_SKILL_KITS_BY_ID[explicitKitId]) {
    return { skillKitId: explicitKitId, skills: BOSS_SKILL_KITS_BY_ID[explicitKitId]! }
  }
  if (input.tier === 'elite' || input.tier === 'leader') {
    if (input.element === 'wood' && input.attackStyle === 'ranged') {
      return { skillKitId: 'kit_elite_poison', skills: ELITE_POISON_KIT_V34 }
    }
    return input.attackStyle === 'ranged'
      ? { skillKitId: 'kit_elite_ranged', skills: ELITE_RANGED_KIT_V34 }
      : { skillKitId: 'kit_elite_melee', skills: ELITE_MELEE_KIT_V34 }
  }
  if (input.element === 'wood') return { skillKitId: 'kit_boss_gold_wood', skills: KIT_BOSS_GOLD_WOOD }
  if (input.attackStyle === 'ranged') return { skillKitId: 'kit_boss_gold_water', skills: KIT_BOSS_GOLD_WATER }
  return { skillKitId: 'kit_boss_tam_ma_tong_su', skills: KIT_BOSS_TAM_MA_TONG_SU }
}
