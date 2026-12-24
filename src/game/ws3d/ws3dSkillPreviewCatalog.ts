// Zero-Three static catalog of all 36 canonical v3.4 martial skills for the F9 Skill VFX Tester.

import { V34_MARTIAL_SKILL_SPECS_BY_ID } from '@/data/xinfa/v34MartialSkillSpecs'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'

export type SkillPreviewGroupId = 'basic_agile' | 'giang_ho' | 'thieu_lam' | 'vo_dang'

export interface SkillPreviewCatalogEntry {
  readonly skillId: string
  readonly group: SkillPreviewGroupId
  readonly badge: string
  readonly tierLabel: string
  readonly hasClimax: boolean
  readonly hasKite: boolean
}

const ORDERED_CATALOG_DEFS: readonly { readonly skillId: string; readonly group: SkillPreviewGroupId; readonly badge: string }[] = [
  // Batch 1: 6 Origin Basic Auto + 4 [Space] Than Phap
  { skillId: 'skill_basic_quyen_phap', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_basic_dao_phap', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_basic_con_phap', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_basic_kiem_phap', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_basic_am_khi', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_basic_tieu_phap', group: 'basic_agile', badge: 'CB' },
  { skillId: 'skill_gh_kim_nhan_cong', group: 'basic_agile', badge: 'T2·TP' },
  { skillId: 'tl_nhat_vi_do_giang', group: 'basic_agile', badge: 'T3·TP' },
  { skillId: 'the_van_dap_khong', group: 'basic_agile', badge: 'T3·TP' },
  { skillId: 'skill_gh_lang_ba_vi_bo', group: 'basic_agile', badge: 'T5·TP' },

  // Batch 2: 8 Giang Ho Auto
  { skillId: 'skill_gh_ngu_phong_kiem_quyet', group: 'giang_ho', badge: 'T2' },
  { skillId: 'skill_gh_cuong_phong_dao_phap', group: 'giang_ho', badge: 'T2' },
  { skillId: 'skill_gh_huyen_am_tieu_phap', group: 'giang_ho', badge: 'T2' },
  { skillId: 'skill_gh_truy_hon_doc_tieu', group: 'giang_ho', badge: 'T2' },
  { skillId: 'skill_gh_man_thien_hoa_vu', group: 'giang_ho', badge: 'T3' },
  { skillId: 'skill_gh_that_luat_doan_hon_tieu', group: 'giang_ho', badge: 'T3' },
  { skillId: 'skill_gh_bao_vu_le_hoa_cham', group: 'giang_ho', badge: 'T5' },
  { skillId: 'skill_gh_bich_hai_trieu_sinh_khuc', group: 'giang_ho', badge: 'T5' },

  // Batch 3: 9 Thieu Lam Auto
  { skillId: 'tl_phuc_ma_dao', group: 'thieu_lam', badge: 'T2' },
  { skillId: 'la_han_phuc_ho_quyen', group: 'thieu_lam', badge: 'T2' },
  { skillId: 'vi_da_tao_duong', group: 'thieu_lam', badge: 'T2' },
  { skillId: 'tl_thien_truc_tuyet_dao', group: 'thieu_lam', badge: 'T3' },
  { skillId: 'dai_luc_kim_cang_chuong', group: 'thieu_lam', badge: 'T3' },
  { skillId: 'phong_ma_toan_truong', group: 'thieu_lam', badge: 'T3' },
  { skillId: 'tl_tam_gioi_quy_thien', group: 'thieu_lam', badge: 'T5' },
  { skillId: 'thieu_lam_ban_nhuoc_chuong', group: 'thieu_lam', badge: 'T5' },
  { skillId: 'thieu_lam_phuc_ma_thap_bat_con', group: 'thieu_lam', badge: 'T5' },

  // Batch 4: 9 Vo Dang Auto (Sword + Fist + Calligraphy Acupoint)
  { skillId: 'than_mon_thap_tam_kiem', group: 'vo_dang', badge: 'T2' },
  { skillId: 'vo_dang_mien_chuong', group: 'vo_dang', badge: 'T2' },
  { skillId: 'vd_huyen_hu_diem_huyet', group: 'vo_dang', badge: 'T2' },
  { skillId: 'vd_bat_quai_du_than_chuong', group: 'vo_dang', badge: 'T3' },
  { skillId: 'vd_ngan_cau_thiet_hoach', group: 'vo_dang', badge: 'T3' },
  { skillId: 'vd_chan_vo_that_tiet_kiem', group: 'vo_dang', badge: 'T4' },
  { skillId: 'vo_dang_thai_cuc_kiem', group: 'vo_dang', badge: 'T5' },
  { skillId: 'vo_dang_thai_cuc_quyen', group: 'vo_dang', badge: 'T5' },
  { skillId: 'vo_dang_y_thien_do_long_cong', group: 'vo_dang', badge: 'T5' },
]

export const SKILL_PREVIEW_CATALOG: readonly SkillPreviewCatalogEntry[] = ORDERED_CATALOG_DEFS.map((def) => {
  const spec = V34_MARTIAL_SKILL_SPECS_BY_ID.get(def.skillId)
  const meta = STATIC_V3_MARTIAL_SKILLS_BY_ID.get(def.skillId)
  return {
    skillId: def.skillId,
    group: def.group,
    badge: def.badge,
    tierLabel: meta?.skillTier ?? 'basic',
    hasClimax: Boolean(
      spec?.everyNthCastClimax ||
      spec?.finalRepeatPulseClimax ||
      spec?.effects?.targetStackDetonation ||
      spec?.effects?.castHitCompletion ||
      spec?.stages[0]?.sectGaugeBarrageSpec ||
      spec?.stages[0]?.skyConstellationBarrageSpec,
    ),
    hasKite: Boolean(spec?.stages[0]?.continuousMobileLoop || spec?.stages[0]?.channelSpec?.continuousUntilStopped),
  }
})

export const SKILL_PREVIEW_CATALOG_BY_ID: ReadonlyMap<string, SkillPreviewCatalogEntry> = new Map(
  SKILL_PREVIEW_CATALOG.map((e) => [e.skillId, e]),
)
