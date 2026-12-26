// Presentation-only bespoke visual themes, motifs, spatial layouts, and asset mappings for all 5 canonical sects.
// Strictly data-driven lookup dictionary (zero sectId equality branches or switch statements; Rule A13 pure).

import type { PianxiangId } from '@/core/pianxiang/pianxiang'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID, type V3MartialSkillEntry } from '@/data/xinfa/v3MartialSkillsCatalog'
import { XINFA_SCROLLS_BY_ID } from '@/data/xinfa/xinfaCatalogV3'

export type SectLayoutMode =
  | 'altar_symmetrical'
  | 'taiji_dual_polarity'
  | 'arcane_asymmetric'
  | 'pavilion_gallery'
  | 'brotherhood_ledger'

export type SectMotifId =
  | 'lotus_bell'
  | 'taiji_crane'
  | 'miao_cauldron'
  | 'peach_bagua'
  | 'bamboo_gourd'

export type SectFrameVariant = 'gold' | 'silver' | 'xuan_paper'
export type SectMeterStyle = 'gold_lotus' | 'jade_orb'
export type SectDutyGlyphId = 'broom' | 'censer' | 'trail' | 'contemplate' | 'scroll'
export type SectTitleFontStyle = 'ongdo' | 'italic_serif'

export interface SectDutyVisualMeta {
  readonly glyph: SectDutyGlyphId
  readonly labelKey: string
  readonly fallbackLabel: string
}

export interface SectPresentationTheme {
  readonly sectId: string
  readonly nature: PianxiangId
  readonly natureSealChar: string
  readonly natureSealVariant: 'vermilion_round' | 'taiji_round' | 'vajra_round'
  readonly layoutMode: SectLayoutMode
  readonly motif: SectMotifId
  readonly frameVariant: 'gold' | 'silver'
  readonly sanctumRankFrameVariant: SectFrameVariant
  readonly sanctumCodexFrameVariant: SectFrameVariant
  readonly sanctumPlaqueStyle: 'ornate' | 'clean'
  readonly titleFontStyle: SectTitleFontStyle
  readonly meterStyle: SectMeterStyle
  readonly showRankStampChop: boolean
  readonly hqZoneId: string
  readonly envoyNpcId: string
  readonly envoyNameKey: string
  readonly weapons: readonly WeaponMasteryKey[]
  readonly backdropImageUrl?: string
  readonly sanctumBackdropImageUrl?: string
  readonly backdropMotion?: 'breathing_halo' | 'drifting_mist'
  readonly backdropOpacity?: number
  readonly sanctumBackdropOpacity?: number
  readonly backdropBlurPx?: number
  readonly backdropVeil?: string
  readonly sanctumBackdropVeil?: string
  readonly emblemImageUrl?: string
  readonly sanctumBannerSpriteUrl?: string
  readonly sanctumBannerBgUrl?: string
  readonly sanctumPaperBgUrl?: string
  readonly rankEmblemUrl?: string
  readonly secondaryMetricLabel: string
  readonly sutraBtnKey: string
  readonly sutraBtnFallback: string
  readonly lawfulExitBtnKey: string
  readonly lawfulExitBtnFallback: string
  readonly dutyVisuals: Readonly<Record<string, SectDutyVisualMeta>>
  readonly cssVars: Readonly<Record<string, string>>
}

const DEFAULT_DUTY_VISUALS: Readonly<Record<string, SectDutyVisualMeta>> = {
  sect_daily_patrol: { glyph: 'trail', labelKey: 'sects.short.duties.dailyPatrol', fallbackLabel: 'Tuần Sơn' },
  sect_daily_meditate: { glyph: 'contemplate', labelKey: 'sects.short.duties.dailyContemplate', fallbackLabel: 'Tĩnh Tọa' },
  sect_daily_discipline: { glyph: 'scroll', labelKey: 'sects.short.duties.dailyDiscipline', fallbackLabel: 'Tu Tập' },
  sect_weekly_vanquish: { glyph: 'trail', labelKey: 'sects.short.duties.weeklyVanquish', fallbackLabel: 'Hành Hiệp' },
  sect_weekly_mastery: { glyph: 'scroll', labelKey: 'sects.short.duties.weeklyMastery', fallbackLabel: 'Chuyên Tu' },
}

const SECT_THEMES: Readonly<Record<string, SectPresentationTheme>> = {
  thieu_lam: {
    sectId: 'thieu_lam',
    nature: 'gang',
    natureSealChar: 'Cương',
    natureSealVariant: 'vajra_round',
    layoutMode: 'altar_symmetrical',
    motif: 'lotus_bell',
    frameVariant: 'gold',
    sanctumRankFrameVariant: 'gold',
    sanctumCodexFrameVariant: 'gold',
    sanctumPlaqueStyle: 'ornate',
    titleFontStyle: 'ongdo',
    meterStyle: 'gold_lotus',
    showRankStampChop: false,
    hqZoneId: 'sect_tung_son_thieu_lam',
    envoyNpcId: 'npc_thieu_lam_huyen_tu',
    envoyNameKey: 'npc.thieu_lam_huyen_tu.name',
    weapons: ['dao', 'con', 'quyen'],
    backdropImageUrl: '/assets/ui/sect/thieu-lam-silhouette-bg.webp',
    sanctumBackdropImageUrl: '/assets/ui/sect/thieu-lam-sanctum-bg.webp',
    backdropMotion: 'breathing_halo',
    backdropOpacity: 0.34,
    sanctumBackdropOpacity: 0.22,
    backdropBlurPx: 3,
    backdropVeil:
      'radial-gradient(ellipse 46% 84% at 50% 48%, rgba(16, 10, 4, 0.14) 0%, rgba(12, 8, 3, 0.48) 62%, rgba(7, 4, 2, 0.84) 100%)',
    sanctumBackdropVeil:
      'radial-gradient(ellipse 52% 72% at 50% 34%, rgba(14, 9, 4, 0.24) 0%, rgba(10, 6, 3, 0.56) 58%, rgba(7, 4, 2, 0.86) 100%)',
    emblemImageUrl: '/assets/ui/sect/emblem-van-thieu-lam.svg',
    sanctumBannerSpriteUrl: '/assets/ui/sect/emblem-van-thieu-lam.svg',
    rankEmblemUrl: '/assets/ui/sect/emblem-van-thieu-lam.svg',
    secondaryMetricLabel: 'Gánh Lệ Khí',
    sutraBtnKey: 'sects.thieu_lam.sanctum.short.sutraBtn',
    sutraBtnFallback: 'Tụng Kinh Sáng',
    lawfulExitBtnKey: 'sects.thieu_lam.sanctum.short.lawfulExitBtn',
    lawfulExitBtnFallback: 'Vượt Ải Xuất Sơn',
    dutyVisuals: {
      sect_daily_patrol: { glyph: 'broom', labelKey: 'sects.thieu_lam.sanctum.short.duties.dailyPatrol', fallbackLabel: 'Tảo Địa Thiền Tâm' },
      sect_daily_meditate: { glyph: 'censer', labelKey: 'sects.thieu_lam.sanctum.short.duties.dailyContemplate', fallbackLabel: 'Thắp Hương Bái Phật' },
      sect_daily_discipline: { glyph: 'broom', labelKey: 'sects.thieu_lam.sanctum.short.duties.dailyDiscipline', fallbackLabel: 'Luyện Công Thiền Viện' },
      sect_weekly_vanquish: { glyph: 'censer', labelKey: 'sects.thieu_lam.sanctum.short.duties.weeklyVanquish', fallbackLabel: 'Hộ Pháp Hàng Ma' },
      sect_weekly_mastery: { glyph: 'scroll', labelKey: 'sects.thieu_lam.sanctum.short.duties.weeklyMastery', fallbackLabel: 'Tụng Duyệt Kinh Tạng' },
    },
    cssVars: {
      '--sect-stage-bg': 'linear-gradient(180deg, #161008 0%, #0d0904 100%)',
      '--sect-card-bg': 'linear-gradient(180deg, rgba(19, 13, 6, 0.56), rgba(12, 8, 4, 0.68))',
      '--sect-focal-bg': 'linear-gradient(180deg, rgba(22, 15, 7, 0.60), rgba(14, 9, 4, 0.72))',
      '--sect-focal-text': '#f7e9ca',
      '--sect-focal-muted': '#cfba8e',
      '--sect-border': '#d79e34',
      '--sect-border-soft': 'rgba(215, 158, 52, 0.44)',
      '--sect-accent': '#f5c95e',
      '--sect-accent-strong': '#ffe49c',
      '--sect-text': '#f7ebd0',
      '--sect-muted': '#cdb88d',
      '--sect-meter-start': '#945a16',
      '--sect-meter-end': '#ffd978',
      '--sect-badge-bg': 'rgba(164, 114, 38, 0.24)',
      '--sect-badge-text': '#ffe5a3',
      '--sect-motif-focal': '#e8b954',
      '--sect-callig-bg': 'linear-gradient(180deg, #fff0ba 0%, #e6b450 56%, #b67b20 100%)',
      '--sect-callig-shadow': 'none',
      '--sect-done-text': '#94e4c2',
      '--sect-done-bg': 'rgba(47, 139, 109, 0.24)',
      '--sect-done-border': '#3fa68b',
    },
  },
  vo_dang: {
    sectId: 'vo_dang',
    nature: 'rou',
    natureSealChar: 'Nhu',
    natureSealVariant: 'taiji_round',
    layoutMode: 'taiji_dual_polarity',
    motif: 'taiji_crane',
    frameVariant: 'silver',
    sanctumRankFrameVariant: 'xuan_paper',
    sanctumCodexFrameVariant: 'xuan_paper',
    sanctumPlaqueStyle: 'clean',
    titleFontStyle: 'italic_serif',
    meterStyle: 'jade_orb',
    showRankStampChop: true,
    hqZoneId: 'sect_vo_dang',
    envoyNpcId: 'npc_vo_dang_truong_mon',
    envoyNameKey: 'npc.vo_dang_truong_mon.name',
    weapons: ['kiem', 'quyen', 'amkhi'],
    backdropImageUrl: '/assets/ui/sect/vo-dang-silhouette-bg.webp',
    sanctumBackdropImageUrl: '/assets/ui/sect/vo-dang-silhouette-bg.webp',
    backdropMotion: 'drifting_mist',
    backdropVeil:
      'linear-gradient(135deg, rgba(10, 14, 20, 0.32) 0%, rgba(18, 24, 32, 0.04) 54%, rgba(13, 18, 24, 0.24) 100%)',
    sanctumBackdropVeil:
      'linear-gradient(90deg, rgba(10, 14, 20, 0.34) 0%, rgba(18, 24, 32, 0.06) 50%, rgba(20, 26, 34, 0.18) 100%)',
    sanctumBannerBgUrl: '/assets/ui/sect/vo-dang-banner-pine.webp',
    sanctumPaperBgUrl: '/assets/ui/sect/vo-dang-xuan-paper.webp',
    rankEmblemUrl: '/assets/ui/sect/emblem-jade-pendant.webp',
    secondaryMetricLabel: 'Hiệp Nghĩa Tâm',
    sutraBtnKey: 'sects.vo_dang.sanctum.short.sutraBtn',
    sutraBtnFallback: 'Tĩnh Tọa Tụng Đạo',
    lawfulExitBtnKey: 'sects.vo_dang.sanctum.short.lawfulExitBtn',
    lawfulExitBtnFallback: 'Chân Võ Thất Tiết',
    dutyVisuals: {
      sect_daily_patrol: { glyph: 'trail', labelKey: 'sects.vo_dang.sanctum.short.duties.dailyPatrol', fallbackLabel: 'Tuần Sơn' },
      sect_daily_meditate: { glyph: 'contemplate', labelKey: 'sects.vo_dang.sanctum.short.duties.dailyContemplate', fallbackLabel: 'Tĩnh Tọa' },
      sect_daily_discipline: { glyph: 'scroll', labelKey: 'sects.vo_dang.sanctum.short.duties.dailyDiscipline', fallbackLabel: 'Đạo Khóa' },
      sect_weekly_vanquish: { glyph: 'trail', labelKey: 'sects.vo_dang.sanctum.short.duties.weeklyVanquish', fallbackLabel: 'Trấn Núi Trừ Tà' },
      sect_weekly_mastery: { glyph: 'scroll', labelKey: 'sects.vo_dang.sanctum.short.duties.weeklyMastery', fallbackLabel: 'Diễn Đạo Tử Tiêu' },
    },
    cssVars: {
      '--sect-stage-bg': 'linear-gradient(135deg, #0e141b 0%, #1d2632 58%, #2b3542 100%)',
      '--sect-card-bg': 'linear-gradient(180deg, rgba(14, 20, 28, 0.64), rgba(10, 15, 21, 0.78))',
      '--sect-focal-bg': 'linear-gradient(180deg, rgba(242, 246, 248, 0.94), rgba(226, 232, 238, 0.95))',
      '--sect-focal-text': '#161b22',
      '--sect-focal-muted': '#4d5866',
      '--sect-intro-dossier-bg': 'linear-gradient(180deg, rgba(14, 19, 26, 0.68), rgba(10, 14, 20, 0.78))',
      '--sect-intro-dossier-text': '#eef3f8',
      '--sect-intro-dossier-muted': '#b5c2cf',
      '--sect-intro-callig-bg': 'linear-gradient(180deg, #ffffff 0%, #dde6ef 60%, #a8b7c6 100%)',
      '--sect-border': '#aeb9c6',
      '--sect-border-soft': 'rgba(174, 185, 198, 0.44)',
      '--sect-accent': '#edf2f7',
      '--sect-accent-strong': '#ffffff',
      '--sect-text': '#eef2f6',
      '--sect-muted': '#b2becb',
      '--sect-meter-start': '#276b58',
      '--sect-meter-end': '#68d9ae',
      '--sect-badge-bg': 'rgba(28, 36, 46, 0.86)',
      '--sect-badge-text': '#eef4fa',
      '--sect-motif-focal': '#dbe4ee',
      '--sect-callig-bg': 'linear-gradient(180deg, #2b313a 0%, #14181e 60%, #06080b 100%)',
      '--sect-callig-shadow': 'none',
      '--sect-done-text': '#145c46',
      '--sect-done-bg': 'rgba(33, 128, 100, 0.16)',
      '--sect-done-border': '#218064',
    },
  },
  ngu_doc: {
    sectId: 'ngu_doc',
    nature: 'du',
    natureSealChar: 'Độc',
    natureSealVariant: 'vermilion_round',
    layoutMode: 'arcane_asymmetric',
    motif: 'miao_cauldron',
    frameVariant: 'silver',
    sanctumRankFrameVariant: 'silver',
    sanctumCodexFrameVariant: 'silver',
    sanctumPlaqueStyle: 'ornate',
    titleFontStyle: 'italic_serif',
    meterStyle: 'jade_orb',
    showRankStampChop: false,
    hqZoneId: 'sect_ngu_doc',
    envoyNpcId: 'npc_ngu_doc_lam_phuong_hoang',
    envoyNameKey: 'npc.ngu_doc_lam_phuong_hoang.name',
    weapons: ['amkhi', 'dao'],
    secondaryMetricLabel: 'Bậc Bổn Mệnh Cổ',
    sutraBtnKey: 'sects.short.sutraBtn',
    sutraBtnFallback: 'Tịnh Tâm',
    lawfulExitBtnKey: 'sects.dutyLawfulExitClear',
    lawfulExitBtnFallback: 'Giải Cổ Xuất Giáo',
    dutyVisuals: DEFAULT_DUTY_VISUALS,
    cssVars: {
      '--sect-stage-bg': 'linear-gradient(160deg, rgba(24, 15, 36, 0.97), rgba(13, 24, 24, 0.98))',
      '--sect-card-bg': 'linear-gradient(180deg, rgba(27, 18, 41, 0.95), rgba(16, 13, 27, 0.98))',
      '--sect-focal-bg': 'linear-gradient(180deg, rgba(35, 24, 52, 0.96), rgba(20, 32, 31, 0.96))',
      '--sect-focal-text': '#e8f7f0',
      '--sect-focal-muted': '#b7a9d4',
      '--sect-border': '#48d69c',
      '--sect-border-soft': 'rgba(155, 114, 214, 0.48)',
      '--sect-accent': '#54e8ad',
      '--sect-accent-strong': '#c8a6ff',
      '--sect-text': '#ece6f8',
      '--sect-muted': '#b6a7cf',
      '--sect-meter-start': '#8c52d9',
      '--sect-meter-end': '#3be0a0',
      '--sect-badge-bg': 'rgba(72, 214, 156, 0.18)',
      '--sect-badge-text': '#8cf5ca',
      '--sect-motif-focal': '#54e8ad',
      '--sect-callig-bg': 'linear-gradient(180deg, #fcf1c6 0%, #e8c26e 52%, #ba8734 100%)',
      '--sect-callig-shadow': 'none',
      '--sect-done-text': '#8af5ca',
      '--sect-done-bg': 'rgba(72, 214, 156, 0.2)',
      '--sect-done-border': '#48d69c',
    },
  },
  dao_hoa_dao: {
    sectId: 'dao_hoa_dao',
    nature: 'yin',
    natureSealChar: 'Âm',
    natureSealVariant: 'taiji_round',
    layoutMode: 'pavilion_gallery',
    motif: 'peach_bagua',
    frameVariant: 'silver',
    sanctumRankFrameVariant: 'silver',
    sanctumCodexFrameVariant: 'silver',
    sanctumPlaqueStyle: 'clean',
    titleFontStyle: 'italic_serif',
    meterStyle: 'jade_orb',
    showRankStampChop: false,
    hqZoneId: 'sect_dao_hoa_dao',
    envoyNpcId: 'npc_dao_hoa_hoang_duoc_su',
    envoyNameKey: 'npc.dao_hoa_hoang_duoc_su.name',
    weapons: ['amluat', 'kiem'],
    secondaryMetricLabel: 'Cửu Hoa Hoàn',
    sutraBtnKey: 'sects.short.sutraBtn',
    sutraBtnFallback: 'Tịnh Tâm',
    lawfulExitBtnKey: 'sects.dutyLawfulExitClear',
    lawfulExitBtnFallback: 'Vượt Bát Quái Trận',
    dutyVisuals: DEFAULT_DUTY_VISUALS,
    cssVars: {
      '--sect-stage-bg': 'linear-gradient(165deg, rgba(20, 37, 40, 0.96), rgba(34, 28, 36, 0.96))',
      '--sect-card-bg': 'linear-gradient(180deg, rgba(21, 38, 40, 0.95), rgba(15, 27, 30, 0.97))',
      '--sect-focal-bg': 'linear-gradient(180deg, rgba(251, 241, 239, 0.97), rgba(235, 243, 241, 0.95))',
      '--sect-focal-text': '#2c2329',
      '--sect-focal-muted': '#5b5660',
      '--sect-border': '#e294ad',
      '--sect-border-soft': 'rgba(107, 196, 189, 0.46)',
      '--sect-accent': '#f3acc2',
      '--sect-accent-strong': '#8ce0d8',
      '--sect-text': '#f4ecee',
      '--sect-muted': '#c4d4d4',
      '--sect-meter-start': '#57b8b0',
      '--sect-meter-end': '#f1a3bc',
      '--sect-badge-bg': 'rgba(232, 148, 173, 0.2)',
      '--sect-badge-text': '#ffd2e0',
      '--sect-motif-focal': '#b84b6e',
      '--sect-callig-bg': 'linear-gradient(180deg, #9c385a 0%, #6f223d 58%, #3f1829 100%)',
      '--sect-callig-shadow': 'none',
      '--sect-done-text': '#1b6457',
      '--sect-done-bg': 'rgba(87, 184, 176, 0.2)',
      '--sect-done-border': '#3ca097',
    },
  },
  cai_bang: {
    sectId: 'cai_bang',
    nature: 'yang',
    natureSealChar: 'Dương',
    natureSealVariant: 'vermilion_round',
    layoutMode: 'brotherhood_ledger',
    motif: 'bamboo_gourd',
    frameVariant: 'gold',
    sanctumRankFrameVariant: 'gold',
    sanctumCodexFrameVariant: 'gold',
    sanctumPlaqueStyle: 'clean',
    titleFontStyle: 'ongdo',
    meterStyle: 'gold_lotus',
    showRankStampChop: false,
    hqZoneId: 'sect_cai_bang',
    envoyNpcId: 'npc_cai_bang_kieu_phong',
    envoyNameKey: 'npc.cai_bang_kieu_phong.name',
    weapons: ['con', 'quyen'],
    secondaryMetricLabel: 'Số Bố Đại',
    sutraBtnKey: 'sects.short.sutraBtn',
    sutraBtnFallback: 'Tịnh Tâm',
    lawfulExitBtnKey: 'sects.dutyLawfulExitClear',
    lawfulExitBtnFallback: 'Giao Trả Bố Đại',
    dutyVisuals: DEFAULT_DUTY_VISUALS,
    cssVars: {
      '--sect-stage-bg': 'linear-gradient(180deg, rgba(39, 28, 19, 0.97), rgba(25, 20, 14, 0.98))',
      '--sect-card-bg': 'linear-gradient(180deg, rgba(35, 26, 18, 0.95), rgba(23, 18, 13, 0.98))',
      '--sect-focal-bg': 'linear-gradient(180deg, rgba(242, 226, 194, 0.96), rgba(226, 205, 165, 0.95))',
      '--sect-focal-text': '#342212',
      '--sect-focal-muted': '#684c2b',
      '--sect-border': '#c98842',
      '--sect-border-soft': 'rgba(103, 184, 122, 0.48)',
      '--sect-accent': '#e5a34d',
      '--sect-accent-strong': '#80d494',
      '--sect-text': '#f3e5cc',
      '--sect-muted': '#cbb899',
      '--sect-meter-start': '#c46438',
      '--sect-meter-end': '#71c784',
      '--sect-badge-bg': 'rgba(103, 184, 122, 0.2)',
      '--sect-badge-text': '#a2e8b2',
      '--sect-motif-focal': '#2d6e47',
      '--sect-callig-bg': 'linear-gradient(180deg, #8c4814 0%, #632f0a 58%, #3c1b04 100%)',
      '--sect-callig-shadow': 'none',
      '--sect-done-text': '#1f613b',
      '--sect-done-bg': 'rgba(103, 184, 122, 0.22)',
      '--sect-done-border': '#3b8c59',
    },
  },
}

const DEFAULT_SECT_THEME: SectPresentationTheme = SECT_THEMES.thieu_lam!

const SECT_BY_ZONE_ID: Readonly<Record<string, string>> = Object.fromEntries(
  Object.values(SECT_THEMES).map((theme) => [theme.hqZoneId, theme.sectId]),
)

export function getSectPresentationTheme(sectId: string | null | undefined): SectPresentationTheme {
  if (!sectId) return DEFAULT_SECT_THEME
  return SECT_THEMES[sectId] ?? DEFAULT_SECT_THEME
}

export function resolveSectIdByHqZone(zoneId: string | null | undefined): string | null {
  if (!zoneId) return null
  return SECT_BY_ZONE_ID[zoneId] ?? null
}

export function resolveSectDutyVisual(
  sectId: string | null | undefined,
  dutyKey: string,
): SectDutyVisualMeta {
  const theme = getSectPresentationTheme(sectId)
  return theme.dutyVisuals[dutyKey] ?? DEFAULT_DUTY_VISUALS[dutyKey] ?? {
    glyph: 'scroll',
    labelKey: `sects.duties.auto.${dutyKey}.name`,
    fallbackLabel: dutyKey,
  }
}

const STARTER_KIT_BOOK_SCROLL_ID_BY_BOX: Readonly<Record<string, string>> = {
  shaolin_la_han_ban_nhuoc: 'bk_tl_la_han_quyen',
  shaolin_vi_da_phuc_ma: 'bk_tl_vi_da_con',
  shaolin_nhien_moc_tu_bi: 'bk_tl_phuc_ma_dao',
  wudang_thai_cuc_vo_chieu: 'bk_vd_than_mon_thap_tam_kiem',
  wudang_luong_nghi_hoa_kinh: 'bk_vd_mien_chuong',
  wudang_chan_vo_that_tiet: 'bk_vd_huyen_hu_diem_huyet',
}

export function resolveSectStarterKitScrollId(boxId: string): string | null {
  return STARTER_KIT_BOOK_SCROLL_ID_BY_BOX[boxId] ?? null
}

export function resolveSectStarterKitWeaponBranch(boxId: string | null | undefined): WeaponMasteryKey | null {
  if (!boxId) return null
  const scrollId = resolveSectStarterKitScrollId(boxId)
  const scroll = scrollId ? XINFA_SCROLLS_BY_ID.get(scrollId) : undefined
  const skillNode = scroll?.nodes.find((n) => n.type === 1 && n.skillWeaponLock && n.skillWeaponLock !== 'any')
  return (skillNode?.skillWeaponLock as WeaponMasteryKey | undefined) ?? null
}

export type SectMartialBranchKey = WeaponMasteryKey | 'than_phap'

export interface SectMartialWeaponPath {
  readonly branchKey: SectMartialBranchKey
  readonly weaponKey: WeaponMasteryKey | null
  readonly skills: readonly V3MartialSkillEntry[]
}

const TIER_SORT_WEIGHT: Readonly<Record<string, number>> = {
  vo: 1,
  tuyet: 2,
  tran: 3,
  than: 4,
}

export function buildSectMartialWeaponPaths(sectId: string | null | undefined): readonly SectMartialWeaponPath[] {
  if (!sectId) return []
  const theme = getSectPresentationTheme(sectId)
  const grouped = new Map<SectMartialBranchKey, V3MartialSkillEntry[]>()
  for (const wp of theme.weapons) {
    grouped.set(wp, [])
  }
  for (const entry of STATIC_V3_MARTIAL_SKILLS_BY_ID.values()) {
    if (entry.sectExclusiveAffiliation !== sectId) continue
    const firstWp = entry.requiredWeaponTypes[0]
    const key: SectMartialBranchKey =
      entry.slotRole === 'slot3' || !firstWp || firstWp === 'any' ? 'than_phap' : firstWp
    const bucket = grouped.get(key) ?? []
    bucket.push(entry)
    grouped.set(key, bucket)
  }
  const paths: SectMartialWeaponPath[] = []
  for (const [branchKey, list] of grouped.entries()) {
    if (list.length === 0) continue
    list.sort((a, b) => (TIER_SORT_WEIGHT[a.skillTier ?? 'vo'] ?? 9) - (TIER_SORT_WEIGHT[b.skillTier ?? 'vo'] ?? 9))
    paths.push({
      branchKey,
      weaponKey: branchKey === 'than_phap' ? null : branchKey,
      skills: list,
    })
  }
  return paths
}
