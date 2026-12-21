// Complete 34 equal-weight (weight = 1) Talents + 1 Hidden Easter Egg pair (Ch. #9):
// Tu Chat Binh Pham (-75% offline) -> transforms to Dai Tri Nhuoc Ngu (+25% offline)
// on clearing Equipment-Suppressed Breakthrough Arena.

import { talentDefSchema, type TalentCategory, type TalentDef } from '../../core/contracts/progression'
import type { ElementType } from '../../core/foundation/element'
import type { StatKey } from '../../core/contracts/stats'

function makeTalent(
  talentId: string,
  category: TalentCategory,
  opts: {
    readonly stat?: StatKey
    readonly flat?: number
    readonly percent?: number
    readonly combatEffectId?: string
    readonly professionElement?: ElementType
    readonly isEasterEgg?: boolean
    readonly transformsToTalentId?: string
    readonly extraMod?: { readonly stat: StatKey; readonly flat?: number; readonly percent?: number }
  } = {},
): TalentDef {
  const mods = []
  if (opts.stat) {
    mods.push({
      id: `tal_mod_${talentId}_1`,
      sourceId: talentId,
      sourceType: 'heart_method' as const,
      stat: opts.stat,
      ...(opts.flat !== undefined ? { flat: opts.flat } : {}),
      ...(opts.percent !== undefined ? { percent: opts.percent } : {}),
    })
  }
  if (opts.extraMod) {
    mods.push({
      id: `tal_mod_${talentId}_2`,
      sourceId: talentId,
      sourceType: 'heart_method' as const,
      stat: opts.extraMod.stat,
      ...(opts.extraMod.flat !== undefined ? { flat: opts.extraMod.flat } : {}),
      ...(opts.extraMod.percent !== undefined ? { percent: opts.extraMod.percent } : {}),
    })
  }
  return talentDefSchema.parse({
    talentId,
    nameKey: `talents.${talentId}.name`,
    descriptionKey: `talents.${talentId}.desc`,
    category,
    weight: 1,
    ...(opts.isEasterEgg ? { isEasterEgg: true } : {}),
    ...(opts.transformsToTalentId ? { transformsToTalentId: opts.transformsToTalentId } : {}),
    ...(opts.professionElement ? { professionElement: opts.professionElement } : {}),
    statModifiers: mods,
    ...(opts.combatEffectId ? { combatEffectId: opts.combatEffectId } : {}),
  })
}

// 34 equal-weight (weight = 1) Talents across Groups I..V (archived read-only reference).
const STANDARD_TALENT_POOL_34: readonly TalentDef[] = [
  // Group I: Combat Offense (6)
  makeTalent('tang_phong_lo_mang', 'combat_offense', {
    stat: 'skillDamagePercent',
    flat: 0.06,
    combatEffectId: 'tang_phong_lo_mang',
  }),
  makeTalent('khi_xuyen_kim_thach', 'combat_offense', { combatEffectId: 'khi_xuyen_kim_thach' }),
  makeTalent('lien_hoan_bat_tuyet', 'combat_offense', { combatEffectId: 'lien_hoan_bat_tuyet' }),
  makeTalent('thua_hu_nhi_nhap', 'combat_offense', { combatEffectId: 'thua_hu_nhi_nhap' }),
  makeTalent('co_chu_nhat_trich', 'combat_offense', { combatEffectId: 'co_chu_nhat_trich' }),
  makeTalent('tat_phong_sau_vu', 'combat_offense', { combatEffectId: 'tat_phong_sau_vu' }),

  // Group II: Combat Defense & Agility (6)
  makeTalent('thiet_cot_dong_bi', 'combat_defense', {
    stat: 'maxHp',
    percent: 0.08,
    extraMod: { stat: 'hpRegenPerSecond', percent: 0.15 },
    combatEffectId: 'thiet_cot_dong_bi',
  }),
  makeTalent('bat_dong_nhu_son', 'combat_defense', {
    stat: 'wardMax',
    percent: 0.1,
    extraMod: { stat: 'ailmentResistRating', percent: 0.1 },
    combatEffectId: 'bat_dong_nhu_son',
  }),
  makeTalent('dap_tuyet_vo_ngan', 'combat_defense', { combatEffectId: 'dap_tuyet_vo_ngan' }),
  makeTalent('huyet_chien_bat_khuat', 'combat_defense', { combatEffectId: 'huyet_chien_bat_khuat' }),
  makeTalent('ho_the_cuong_khi', 'combat_defense', { combatEffectId: 'ho_the_cuong_khi' }),
  makeTalent('boi_thuy_nhat_chien', 'combat_defense', { combatEffectId: 'boi_thuy_nhat_chien' }),

  // Group III: Cultivation & Insight (6)
  makeTalent('tam_nhu_chi_thuy', 'cultivation', { combatEffectId: 'tam_nhu_chi_thuy' }),
  makeTalent('hai_nap_bach_xuyen', 'cultivation', { combatEffectId: 'hai_nap_bach_xuyen' }),
  makeTalent('don_ngo_nhat_niem', 'cultivation', { combatEffectId: 'don_ngo_nhat_niem' }),
  makeTalent('di_chien_duong_vo', 'cultivation', { combatEffectId: 'di_chien_duong_vo' }),
  makeTalent('hau_tich_bat_phat', 'cultivation', { combatEffectId: 'hau_tich_bat_phat' }),
  makeTalent('tay_tuy_phat_mao', 'cultivation', { combatEffectId: 'tay_tuy_phat_mao' }),

  // Group IV: Jianghu & Utility (6)
  makeTalent('bach_nghe_thong_hieu', 'jianghu', { combatEffectId: 'bach_nghe_thong_hieu' }),
  makeTalent('tu_hai_vi_gia', 'jianghu', { combatEffectId: 'tu_hai_vi_gia' }),
  makeTalent('xao_doat_thien_cong', 'jianghu', { combatEffectId: 'xao_doat_thien_cong' }),
  makeTalent('ngu_phong_hanh_tau', 'jianghu', {
    stat: 'moveSpeedMultiplier',
    percent: 0.08,
    combatEffectId: 'ngu_phong_hanh_tau',
  }),
  makeTalent('khi_huyet_phuong_cuong', 'jianghu', { combatEffectId: 'khi_huyet_phuong_cuong' }),
  makeTalent('nghich_canh_thanh_tai', 'jianghu', { combatEffectId: 'nghich_canh_thanh_tai' }),

  // Group V: 5 Wu Xing Professions (2 per profession = 10)
  makeTalent('bach_luyen_thanh_cuong', 'profession', { professionElement: 'metal', combatEffectId: 'bach_luyen_thanh_cuong' }),
  makeTalent('tam_long_diem_mach', 'profession', { professionElement: 'metal', combatEffectId: 'tam_long_diem_mach' }),
  makeTalent('xuan_phong_hoa_vu', 'profession', { professionElement: 'wood', combatEffectId: 'xuan_phong_hoa_vu' }),
  makeTalent('co_moc_phung_xuan', 'profession', { professionElement: 'wood', combatEffectId: 'co_moc_phung_xuan' }),
  makeTalent('huyen_ho_te_the', 'profession', { professionElement: 'water', combatEffectId: 'huyen_ho_te_the' }),
  makeTalent('van_vu_dieu_hoa', 'profession', { professionElement: 'water', combatEffectId: 'van_vu_dieu_hoa' }),
  makeTalent('tuy_ong_chi_y', 'profession', { professionElement: 'fire', combatEffectId: 'tuy_ong_chi_y' }),
  makeTalent('hoa_hau_lo_thuan', 'profession', { professionElement: 'fire', combatEffectId: 'hoa_hau_lo_thuan' }),
  makeTalent('binh_an_bao_tieu', 'profession', { professionElement: 'earth', combatEffectId: 'binh_an_bao_tieu' }),
  makeTalent('lao_ma_thuc_do', 'profession', { professionElement: 'earth', combatEffectId: 'lao_ma_thuc_do' }),
]

export const ORDINARY_APTITUDE_TALENT_ID = 'tu_chat_binh_pham'
const GREAT_WISDOM_TALENT_ID = 'dai_tri_nhuoc_ngu'

const HIDDEN_EASTER_EGG_TALENTS: readonly TalentDef[] = [
  makeTalent(ORDINARY_APTITUDE_TALENT_ID, 'hidden_easter_egg', {
    isEasterEgg: true,
    transformsToTalentId: GREAT_WISDOM_TALENT_ID,
    combatEffectId: ORDINARY_APTITUDE_TALENT_ID,
  }),
  makeTalent(GREAT_WISDOM_TALENT_ID, 'hidden_easter_egg', {
    isEasterEgg: true,
    combatEffectId: GREAT_WISDOM_TALENT_ID,
  }),
]

const V3_NAMED_TALENT_ALIASES: readonly TalentDef[] = [
  makeTalent('thanh_thu', 'cultivation', { combatEffectId: 'thanh_thu' }),
  makeTalent('can_co_tham_hau', 'cultivation', { combatEffectId: 'can_co_tham_hau' }),
  makeTalent('luc_nghe_da_tai', 'jianghu', { combatEffectId: 'luc_nghe_da_tai' }),
  makeTalent('chuyen_tinh_mot_dao', 'combat_offense', { combatEffectId: 'chuyen_tinh_mot_dao' }),
]

export const ALL_TALENTS_BY_ID: ReadonlyMap<string, TalentDef> = new Map(
  [...STANDARD_TALENT_POOL_34, ...HIDDEN_EASTER_EGG_TALENTS, ...V3_NAMED_TALENT_ALIASES].map((t) => [t.talentId, t]),
)
