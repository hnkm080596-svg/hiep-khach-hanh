// Real Wuxia v3.4 combat scaling bonuses at Mastery Tiers Lv 2 / 3 / 4 / 5 for ALL 36 active skills
// (6 Origin Basics + 10 Thieu Lam + 10 Vo Dang + 10 Giang Ho). Zero placeholders, Law #2 & #5 compliant.

export interface V34SkillTierBonus {
  readonly extraDamagePct?: number
  readonly extraCritRate?: number
  readonly extraArmorPierce?: number
  readonly breakDamageBonusFraction?: number
  readonly aoeRadiusBonusPx?: number
  readonly arcAngleBonusDeg?: number
  readonly dashDistanceBonusFraction?: number
  readonly iFrameBonusSec?: number
  readonly projectilePierceBonus?: number
  readonly restoreMpOnHitFlat?: number
  readonly restoreMpOnCastFlat?: number
  readonly externalWardMaxHpBonusFraction?: number
  readonly palaceRadiusBonusM?: number
  readonly dodgeRefundBonusFraction?: number
  readonly stanceDrainReductionFraction?: number
}

export interface V34SkillAllTiersSpec {
  readonly skillId: string
  readonly isAgileThanPhap?: boolean
  readonly lv2: V34SkillTierBonus
  readonly lv3: V34SkillTierBonus
  readonly lv4: V34SkillTierBonus
  readonly lv5: V34SkillTierBonus
}

function tierSet(
  skillId: string,
  lv2: V34SkillTierBonus,
  lv3: V34SkillTierBonus,
  lv4: V34SkillTierBonus,
  lv5: V34SkillTierBonus,
  isAgileThanPhap = false,
): readonly [string, V34SkillAllTiersSpec] {
  return [skillId, { skillId, ...(isAgileThanPhap ? { isAgileThanPhap: true } : {}), lv2, lv3, lv4, lv5 }]
}

const ALL_33_SKILL_TIER_ENTRIES: readonly (readonly [string, V34SkillAllTiersSpec])[] = [
  // === 6 ORIGIN BASICS (also trigger Lv 5 Cao Cap in v34MartialSkillSpecs) ===
  tierSet(
    'skill_basic_quyen_phap',
    { extraDamagePct: 0.03, breakDamageBonusFraction: 0.06 },
    { extraDamagePct: 0.06, breakDamageBonusFraction: 0.12, extraCritRate: 0.02 },
    { extraDamagePct: 0.10, breakDamageBonusFraction: 0.18, extraCritRate: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.14, breakDamageBonusFraction: 0.24, extraCritRate: 0.06, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
  ),
  tierSet(
    'skill_basic_dao_phap',
    { extraDamagePct: 0.03, arcAngleBonusDeg: 8 },
    { extraDamagePct: 0.06, arcAngleBonusDeg: 14, extraCritRate: 0.03 },
    { extraDamagePct: 0.10, arcAngleBonusDeg: 20, extraCritRate: 0.05, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.14, arcAngleBonusDeg: 28, extraCritRate: 0.08, extraArmorPierce: 0.04, breakDamageBonusFraction: 0.1 },
  ),
  tierSet(
    'skill_basic_con_phap',
    { extraDamagePct: 0.03, aoeRadiusBonusPx: 6, breakDamageBonusFraction: 0.05 },
    { extraDamagePct: 0.06, aoeRadiusBonusPx: 10, breakDamageBonusFraction: 0.10 },
    { extraDamagePct: 0.10, aoeRadiusBonusPx: 14, breakDamageBonusFraction: 0.16, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.14, aoeRadiusBonusPx: 18, breakDamageBonusFraction: 0.22, extraArmorPierce: 0.05 },
  ),
  tierSet(
    'skill_basic_kiem_phap',
    { extraDamagePct: 0.03, extraCritRate: 0.02 },
    { extraDamagePct: 0.06, extraCritRate: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.10, extraCritRate: 0.07, extraArmorPierce: 0.04 },
    { extraDamagePct: 0.14, extraCritRate: 0.10, extraArmorPierce: 0.06 },
  ),
  tierSet(
    'skill_basic_am_khi',
    { extraDamagePct: 0.03, extraCritRate: 0.02 },
    { extraDamagePct: 0.06, extraCritRate: 0.05, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.10, extraCritRate: 0.08, extraArmorPierce: 0.04 },
    { extraDamagePct: 0.14, extraCritRate: 0.10, extraArmorPierce: 0.06, restoreMpOnHitFlat: 1 },
  ),
  tierSet(
    'skill_basic_tieu_phap',
    { extraDamagePct: 0.03, aoeRadiusBonusPx: 4 },
    { extraDamagePct: 0.06, aoeRadiusBonusPx: 8, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.10, aoeRadiusBonusPx: 12, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.14, aoeRadiusBonusPx: 16, extraArmorPierce: 0.06, restoreMpOnHitFlat: 2 },
  ),

  // === 10 THIEU LAM ===
  tierSet(
    'tl_phuc_ma_dao',
    { extraDamagePct: 0.04, breakDamageBonusFraction: 0.06 },
    { extraDamagePct: 0.08, breakDamageBonusFraction: 0.12, arcAngleBonusDeg: 10 },
    { extraDamagePct: 0.12, breakDamageBonusFraction: 0.18, arcAngleBonusDeg: 16, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.16, breakDamageBonusFraction: 0.25, arcAngleBonusDeg: 22, extraArmorPierce: 0.05 },
  ),
  tierSet(
    'tl_thien_truc_tuyet_dao',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.08, extraArmorPierce: 0.04, extraCritRate: 0.03 },
    { extraDamagePct: 0.13, extraArmorPierce: 0.06, extraCritRate: 0.06, arcAngleBonusDeg: 12 },
    { extraDamagePct: 0.18, extraArmorPierce: 0.08, extraCritRate: 0.09, arcAngleBonusDeg: 18 },
  ),
  tierSet(
    'tl_tam_gioi_quy_thien',
    { extraDamagePct: 0.04, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.09, aoeRadiusBonusPx: 14, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.14, aoeRadiusBonusPx: 20, extraArmorPierce: 0.05, extraCritRate: 0.05 },
    { extraDamagePct: 0.20, aoeRadiusBonusPx: 26, extraArmorPierce: 0.08, extraCritRate: 0.08 },
  ),
  tierSet(
    'la_han_phuc_ho_quyen',
    { extraDamagePct: 0.04, breakDamageBonusFraction: 0.08 },
    { extraDamagePct: 0.08, breakDamageBonusFraction: 0.15, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.12, breakDamageBonusFraction: 0.22, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.16, breakDamageBonusFraction: 0.30, extraArmorPierce: 0.06, restoreMpOnHitFlat: 2 },
  ),
  tierSet(
    'dai_luc_kim_cang_chuong',
    { extraDamagePct: 0.04, breakDamageBonusFraction: 0.08 },
    { extraDamagePct: 0.08, breakDamageBonusFraction: 0.16, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.13, breakDamageBonusFraction: 0.24, aoeRadiusBonusPx: 12, extraArmorPierce: 0.04 },
    { extraDamagePct: 0.18, breakDamageBonusFraction: 0.32, aoeRadiusBonusPx: 18, extraArmorPierce: 0.06 },
  ),
  tierSet(
    'thieu_lam_ban_nhuoc_chuong',
    { extraDamagePct: 0.05, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.10, extraArmorPierce: 0.04, aoeRadiusBonusPx: 10 },
    { extraDamagePct: 0.15, extraArmorPierce: 0.07, aoeRadiusBonusPx: 16, breakDamageBonusFraction: 0.15 },
    { extraDamagePct: 0.20, extraArmorPierce: 0.10, aoeRadiusBonusPx: 24, breakDamageBonusFraction: 0.25 },
  ),
  tierSet(
    'vi_da_tao_duong',
    { extraDamagePct: 0.04, aoeRadiusBonusPx: 6 },
    { extraDamagePct: 0.08, aoeRadiusBonusPx: 12, breakDamageBonusFraction: 0.10 },
    { extraDamagePct: 0.12, aoeRadiusBonusPx: 18, breakDamageBonusFraction: 0.16, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.16, aoeRadiusBonusPx: 24, breakDamageBonusFraction: 0.24, extraArmorPierce: 0.05 },
  ),
  tierSet(
    'phong_ma_toan_truong',
    { extraDamagePct: 0.04, aoeRadiusBonusPx: 8, breakDamageBonusFraction: 0.06 },
    { extraDamagePct: 0.08, aoeRadiusBonusPx: 14, breakDamageBonusFraction: 0.12 },
    { extraDamagePct: 0.13, aoeRadiusBonusPx: 20, breakDamageBonusFraction: 0.18, extraCritRate: 0.04 },
    { extraDamagePct: 0.18, aoeRadiusBonusPx: 26, breakDamageBonusFraction: 0.25, extraCritRate: 0.07, extraArmorPierce: 0.05 },
  ),
  tierSet(
    'thieu_lam_phuc_ma_thap_bat_con',
    { extraDamagePct: 0.05, breakDamageBonusFraction: 0.08, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.10, breakDamageBonusFraction: 0.16, extraArmorPierce: 0.04, aoeRadiusBonusPx: 10 },
    { extraDamagePct: 0.15, breakDamageBonusFraction: 0.24, extraArmorPierce: 0.06, aoeRadiusBonusPx: 16 },
    { extraDamagePct: 0.20, breakDamageBonusFraction: 0.34, extraArmorPierce: 0.09, aoeRadiusBonusPx: 22 },
  ),
  tierSet(
    'tl_nhat_vi_do_giang',
    { dashDistanceBonusFraction: 0.06, iFrameBonusSec: 0.02, externalWardMaxHpBonusFraction: 0.01 },
    { dashDistanceBonusFraction: 0.12, iFrameBonusSec: 0.04, externalWardMaxHpBonusFraction: 0.02, aoeRadiusBonusPx: 8 },
    { dashDistanceBonusFraction: 0.18, iFrameBonusSec: 0.06, externalWardMaxHpBonusFraction: 0.03, aoeRadiusBonusPx: 14, extraDamagePct: 0.10 },
    { dashDistanceBonusFraction: 0.24, iFrameBonusSec: 0.08, externalWardMaxHpBonusFraction: 0.04, aoeRadiusBonusPx: 20, extraDamagePct: 0.16 },
    true,
  ),

  // === 10 VO DANG ===
  tierSet(
    'than_mon_thap_tam_kiem',
    { extraDamagePct: 0.04, extraCritRate: 0.02 },
    { extraDamagePct: 0.08, extraCritRate: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.12, extraCritRate: 0.07, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.16, extraCritRate: 0.10, extraArmorPierce: 0.06, restoreMpOnHitFlat: 2 },
  ),
  tierSet(
    'vd_chan_vo_that_tiet_kiem',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02, extraCritRate: 0.02 },
    { extraDamagePct: 0.08, extraArmorPierce: 0.04, extraCritRate: 0.04, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.13, extraArmorPierce: 0.06, extraCritRate: 0.07, aoeRadiusBonusPx: 14 },
    { extraDamagePct: 0.18, extraArmorPierce: 0.09, extraCritRate: 0.10, aoeRadiusBonusPx: 20 },
  ),
  tierSet(
    'vo_dang_thai_cuc_kiem',
    { extraDamagePct: 0.05, extraArmorPierce: 0.02, extraCritRate: 0.02 },
    { extraDamagePct: 0.10, extraArmorPierce: 0.04, extraCritRate: 0.05, restoreMpOnHitFlat: 2 },
    { extraDamagePct: 0.15, extraArmorPierce: 0.07, extraCritRate: 0.08, restoreMpOnHitFlat: 3, aoeRadiusBonusPx: 12 },
    { extraDamagePct: 0.20, extraArmorPierce: 0.10, extraCritRate: 0.12, restoreMpOnHitFlat: 4, aoeRadiusBonusPx: 18 },
  ),
  tierSet(
    'vo_dang_mien_chuong',
    { extraDamagePct: 0.04, externalWardMaxHpBonusFraction: 0.005 },
    { extraDamagePct: 0.08, externalWardMaxHpBonusFraction: 0.01, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.12, externalWardMaxHpBonusFraction: 0.015, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.16, externalWardMaxHpBonusFraction: 0.02, extraArmorPierce: 0.06, restoreMpOnHitFlat: 2 },
  ),
  tierSet(
    'vd_bat_quai_du_than_chuong',
    { extraDamagePct: 0.04, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.08, aoeRadiusBonusPx: 14, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.13, aoeRadiusBonusPx: 20, extraArmorPierce: 0.05, extraCritRate: 0.04 },
    { extraDamagePct: 0.18, aoeRadiusBonusPx: 26, extraArmorPierce: 0.08, extraCritRate: 0.08 },
  ),
  tierSet(
    'vo_dang_thai_cuc_quyen',
    { extraDamagePct: 0.05, breakDamageBonusFraction: 0.06, externalWardMaxHpBonusFraction: 0.008 },
    { extraDamagePct: 0.10, breakDamageBonusFraction: 0.12, externalWardMaxHpBonusFraction: 0.015, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.15, breakDamageBonusFraction: 0.18, externalWardMaxHpBonusFraction: 0.022, extraArmorPierce: 0.06 },
    { extraDamagePct: 0.20, breakDamageBonusFraction: 0.26, externalWardMaxHpBonusFraction: 0.03, extraArmorPierce: 0.09, restoreMpOnHitFlat: 3 },
  ),
  tierSet(
    'vd_huyen_hu_diem_huyet',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.08, extraArmorPierce: 0.04, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.12, extraArmorPierce: 0.06, restoreMpOnHitFlat: 2, extraCritRate: 0.04 },
    { extraDamagePct: 0.16, extraArmorPierce: 0.08, restoreMpOnHitFlat: 3, extraCritRate: 0.08 },
  ),
  tierSet(
    'vd_ngan_cau_thiet_hoach',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02, aoeRadiusBonusPx: 4 },
    { extraDamagePct: 0.09, extraArmorPierce: 0.04, aoeRadiusBonusPx: 8, breakDamageBonusFraction: 0.08 },
    { extraDamagePct: 0.14, extraArmorPierce: 0.07, aoeRadiusBonusPx: 12, breakDamageBonusFraction: 0.16, extraCritRate: 0.04 },
    { extraDamagePct: 0.19, extraArmorPierce: 0.10, aoeRadiusBonusPx: 16, breakDamageBonusFraction: 0.24, extraCritRate: 0.08 },
  ),
  tierSet(
    'vo_dang_y_thien_do_long_cong',
    { extraDamagePct: 0.05, extraArmorPierce: 0.03, extraCritRate: 0.03 },
    { extraDamagePct: 0.10, extraArmorPierce: 0.05, extraCritRate: 0.06, breakDamageBonusFraction: 0.10, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.15, extraArmorPierce: 0.08, extraCritRate: 0.09, breakDamageBonusFraction: 0.18, aoeRadiusBonusPx: 14, restoreMpOnHitFlat: 2 },
    { extraDamagePct: 0.20, extraArmorPierce: 0.12, extraCritRate: 0.12, breakDamageBonusFraction: 0.26, aoeRadiusBonusPx: 20, restoreMpOnHitFlat: 4 },
  ),
  tierSet(
    'the_van_dap_khong',
    { dashDistanceBonusFraction: 0.06, iFrameBonusSec: 0.02, extraDamagePct: 0.04 },
    { dashDistanceBonusFraction: 0.12, iFrameBonusSec: 0.04, extraDamagePct: 0.08, aoeRadiusBonusPx: 8 },
    { dashDistanceBonusFraction: 0.18, iFrameBonusSec: 0.06, extraDamagePct: 0.12, aoeRadiusBonusPx: 14, extraCritRate: 0.04 },
    { dashDistanceBonusFraction: 0.25, iFrameBonusSec: 0.08, extraDamagePct: 0.16, aoeRadiusBonusPx: 20, extraCritRate: 0.08 },
    true,
  ),

  // === 10 GIANG HO ===
  tierSet(
    'skill_gh_ngu_phong_kiem_quyet',
    { extraDamagePct: 0.04, extraCritRate: 0.02 },
    { extraDamagePct: 0.08, extraCritRate: 0.05, arcAngleBonusDeg: 10 },
    { extraDamagePct: 0.12, extraCritRate: 0.08, arcAngleBonusDeg: 16, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.16, extraCritRate: 0.11, arcAngleBonusDeg: 22, extraArmorPierce: 0.05 },
  ),
  tierSet(
    'skill_gh_cuong_phong_dao_phap',
    { extraDamagePct: 0.04, breakDamageBonusFraction: 0.06 },
    { extraDamagePct: 0.08, breakDamageBonusFraction: 0.12, extraCritRate: 0.03 },
    { extraDamagePct: 0.12, breakDamageBonusFraction: 0.18, extraCritRate: 0.06, arcAngleBonusDeg: 14 },
    { extraDamagePct: 0.16, breakDamageBonusFraction: 0.25, extraCritRate: 0.09, arcAngleBonusDeg: 20 },
  ),
  tierSet(
    'skill_gh_huyen_am_tieu_phap',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.08, extraArmorPierce: 0.04, aoeRadiusBonusPx: 6 },
    { extraDamagePct: 0.12, extraArmorPierce: 0.06, aoeRadiusBonusPx: 12, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.16, extraArmorPierce: 0.08, aoeRadiusBonusPx: 18, restoreMpOnHitFlat: 2 },
  ),
  tierSet(
    'skill_gh_truy_hon_doc_tieu',
    { extraDamagePct: 0.04, extraCritRate: 0.02 },
    { extraDamagePct: 0.08, extraCritRate: 0.04, extraArmorPierce: 0.02, projectilePierceBonus: 1 },
    { extraDamagePct: 0.12, extraCritRate: 0.07, extraArmorPierce: 0.04, projectilePierceBonus: 1 },
    { extraDamagePct: 0.16, extraCritRate: 0.10, extraArmorPierce: 0.06, projectilePierceBonus: 2 },
  ),
  tierSet(
    'skill_gh_man_thien_hoa_vu',
    { extraDamagePct: 0.04, extraCritRate: 0.02, projectilePierceBonus: 1 },
    { extraDamagePct: 0.09, extraCritRate: 0.05, projectilePierceBonus: 1, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.14, extraCritRate: 0.08, projectilePierceBonus: 2, extraArmorPierce: 0.05 },
    { extraDamagePct: 0.19, extraCritRate: 0.12, projectilePierceBonus: 2, extraArmorPierce: 0.08 },
  ),
  tierSet(
    'skill_gh_bao_vu_le_hoa_cham',
    { extraDamagePct: 0.05, extraArmorPierce: 0.03, projectilePierceBonus: 1 },
    { extraDamagePct: 0.10, extraArmorPierce: 0.05, projectilePierceBonus: 2, extraCritRate: 0.04 },
    { extraDamagePct: 0.15, extraArmorPierce: 0.08, projectilePierceBonus: 2, extraCritRate: 0.08 },
    { extraDamagePct: 0.20, extraArmorPierce: 0.12, projectilePierceBonus: 3, extraCritRate: 0.12 },
  ),
  tierSet(
    'skill_gh_that_luat_doan_hon_tieu',
    { extraDamagePct: 0.04, extraArmorPierce: 0.02 },
    { extraDamagePct: 0.09, extraArmorPierce: 0.04, aoeRadiusBonusPx: 8 },
    { extraDamagePct: 0.14, extraArmorPierce: 0.07, aoeRadiusBonusPx: 14, restoreMpOnHitFlat: 2 },
    { extraDamagePct: 0.19, extraArmorPierce: 0.10, aoeRadiusBonusPx: 20, restoreMpOnHitFlat: 3, extraCritRate: 0.08 },
  ),
  tierSet(
    'skill_gh_bich_hai_trieu_sinh_khuc',
    { extraDamagePct: 0.05, aoeRadiusBonusPx: 8, restoreMpOnHitFlat: 1 },
    { extraDamagePct: 0.10, aoeRadiusBonusPx: 16, restoreMpOnHitFlat: 2, extraArmorPierce: 0.03 },
    { extraDamagePct: 0.15, aoeRadiusBonusPx: 24, restoreMpOnHitFlat: 3, extraArmorPierce: 0.06 },
    { extraDamagePct: 0.20, aoeRadiusBonusPx: 32, restoreMpOnHitFlat: 4, extraArmorPierce: 0.09 },
  ),
  tierSet(
    'skill_gh_kim_nhan_cong',
    { dashDistanceBonusFraction: 0.06, iFrameBonusSec: 0.02 },
    { dashDistanceBonusFraction: 0.12, iFrameBonusSec: 0.04, restoreMpOnCastFlat: 1 },
    { dashDistanceBonusFraction: 0.18, iFrameBonusSec: 0.06, restoreMpOnCastFlat: 2 },
    { dashDistanceBonusFraction: 0.24, iFrameBonusSec: 0.08, restoreMpOnCastFlat: 3 },
    true,
  ),
  tierSet(
    'skill_gh_lang_ba_vi_bo',
    { palaceRadiusBonusM: 0.08, stanceDrainReductionFraction: 0.05 },
    { palaceRadiusBonusM: 0.15, stanceDrainReductionFraction: 0.10, dodgeRefundBonusFraction: 0.005 },
    { palaceRadiusBonusM: 0.22, stanceDrainReductionFraction: 0.15, dodgeRefundBonusFraction: 0.01 },
    { palaceRadiusBonusM: 0.30, stanceDrainReductionFraction: 0.20, dodgeRefundBonusFraction: 0.015 },
    true,
  ),
] as const

export const V34_SKILL_TIER_BONUSES_BY_ID: ReadonlyMap<string, V34SkillAllTiersSpec> = new Map(ALL_33_SKILL_TIER_ENTRIES)

export function resolveV34SkillTierBonus(skillId: string, skillLevel: number): V34SkillTierBonus | null {
  if (!Number.isFinite(skillLevel) || skillLevel < 2) return null
  const spec = V34_SKILL_TIER_BONUSES_BY_ID.get(skillId)
  if (!spec) return null
  const clamped = Math.min(5, Math.max(2, Math.trunc(skillLevel)))
  if (clamped === 2) return spec.lv2
  if (clamped === 3) return spec.lv3
  if (clamped === 4) return spec.lv4
  return spec.lv5
}
