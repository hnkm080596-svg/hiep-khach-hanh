// Visual specification registry for all 15 canonical Wuxia v3.4 Heart Method auras.
// Wave 5C: every Heart Method owns a bespoke 256x256 WC3-inspired R/G/B/A flow-phase map
// (lazy-loaded on equip / F9 preview, zero boot preloads) paired with restrained vertical
// rising qi curtains, protective bell/ward domes, helical ribbons, and motes (<0.95 rest HDR).

import type { HeartMethodAuraVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dLiveTunerOverrides } from './ws3dLivingWorldTypes'
import { TAY_TUY_KINH_AURA_SPEC, TIEN_THIEN_THAI_CUC_AURA_SPEC } from './ws3dHeartMethodAuraExtraSpecs'

export type HeartRingPatternStyle = 0 | 1 | 2 | 3 | 4
export type HeartWallPatternStyle = 0 | 1 | 2 | 3
export type HeartShieldDomeMode = 'none' | 'reactive' | 'always_subtle'
export type HeartShroudArchetypeId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17

export interface HeartMethodAuraSpec {
  readonly scrollId: string
  readonly tier: 1 | 2 | 3 | 4 | 5
  readonly designed: boolean
  readonly shroudArchetype: HeartShroudArchetypeId
  readonly auraFlowTexPath: string
  readonly fusionAuraFlowTexPath?: string
  readonly flowSpeed: number
  readonly monochrome?: boolean
  readonly ringStyle: HeartRingPatternStyle
  readonly wallStyle: HeartWallPatternStyle
  readonly outerRadiusM: number
  readonly innerRadiusM: number
  readonly wallHeightM: number
  readonly wallRadiusBottomM: number
  readonly wallRadiusTopM: number
  readonly wallOpacity: number
  readonly wallRiseSpeed: number
  readonly outerTex: string | null
  readonly innerTex: string | null
  readonly wallTex: string | null
  readonly moteTex: string
  readonly moteAdditive: boolean
  readonly shieldDomeMode: HeartShieldDomeMode
  readonly inkHex: number
  readonly primaryHex: number
  readonly accentHex: number
  readonly reactiveHex: number
  readonly restOpacity: number
  readonly innerOpacityRatio: number
  readonly outerSpinRadSec: number
  readonly innerSpinRadSec: number
  readonly ribbonCount: 0 | 1 | 2
  readonly reactiveRibbonOnly: boolean
  readonly moteCount: number
  readonly steppedArc: boolean
  readonly hdrBurstPeak: number
}

const LEGACY_SCROLL_ALIASES: Readonly<Record<string, string>> = {
  thieu_lam_la_han_phuc_ma_cong: 'thieu_lam_thien_tong_van_thu',
}

export const HEART_METHOD_AURA_SPECS: Readonly<Record<string, HeartMethodAuraSpec>> = {
  co_ban_noi_cong: {
    scrollId: 'co_ban_noi_cong',
    tier: 1,
    designed: true,
    shroudArchetype: 0,
    auraFlowTexPath: 'assets/hd2d/auras/aura_co_ban_noi_cong.webp',
    flowSpeed: 0.48,
    ringStyle: 0,
    wallStyle: 0,
    outerRadiusM: 1.04,
    innerRadiusM: 0.62,
    wallHeightM: 0.52,
    wallRadiusBottomM: 0.56,
    wallRadiusTopM: 0.64,
    wallOpacity: 0.14,
    wallRiseSpeed: 0.36,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_cyclone_smoke',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x101b16,
    primaryHex: 0x4fb396,
    accentHex: 0xe2fff3,
    reactiveHex: 0xfff0c8,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.14,
    innerSpinRadSec: -0.20,
    ribbonCount: 0,
    reactiveRibbonOnly: false,
    moteCount: 2,
    steppedArc: false,
    hdrBurstPeak: 1.25,
  },
  thieu_lam_thien_tong_van_thu: {
    scrollId: 'thieu_lam_thien_tong_van_thu',
    tier: 2,
    designed: true,
    shroudArchetype: 1,
    auraFlowTexPath: 'assets/hd2d/auras/aura_thieu_lam_thien_tong_van_thu.webp',
    flowSpeed: 0.62,
    ringStyle: 1,
    wallStyle: 3,
    outerRadiusM: 1.20,
    innerRadiusM: 0.72,
    wallHeightM: 0.86,
    wallRadiusBottomM: 0.62,
    wallRadiusTopM: 0.72,
    wallOpacity: 0.18,
    wallRiseSpeed: 0.44,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_di_hoa_rays',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x261505,
    primaryHex: 0xd4942a,
    accentHex: 0xfff0b8,
    reactiveHex: 0xfff8d6,
    restOpacity: 0.93,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.16,
    innerSpinRadSec: -0.24,
    ribbonCount: 0,
    reactiveRibbonOnly: false,
    moteCount: 4,
    steppedArc: false,
    hdrBurstPeak: 1.38,
  },
  vo_dang_noi_dan_tam_phap: {
    scrollId: 'vo_dang_noi_dan_tam_phap',
    tier: 2,
    designed: true,
    shroudArchetype: 2,
    auraFlowTexPath: 'assets/hd2d/auras/aura_vo_dang_noi_dan_tam_phap.webp',
    flowSpeed: 0.68,
    ringStyle: 2,
    wallStyle: 2,
    outerRadiusM: 1.20,
    innerRadiusM: 0.72,
    wallHeightM: 0.86,
    wallRadiusBottomM: 0.62,
    wallRadiusTopM: 0.72,
    wallOpacity: 0.18,
    wallRiseSpeed: 0.46,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_cyclone_flow',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x0b1f22,
    primaryHex: 0x48b8a8,
    accentHex: 0xc8fff6,
    reactiveHex: 0xdffef8,
    restOpacity: 0.90,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.22,
    innerSpinRadSec: -0.32,
    ribbonCount: 0,
    reactiveRibbonOnly: false,
    moteCount: 4,
    steppedArc: false,
    hdrBurstPeak: 1.38,
  },
  thieu_lam_kim_chung_trao: {
    scrollId: 'thieu_lam_kim_chung_trao',
    tier: 3,
    designed: true,
    shroudArchetype: 3,
    auraFlowTexPath: 'assets/hd2d/auras/aura_thieu_lam_kim_chung_trao.webp',
    flowSpeed: 0.72,
    ringStyle: 1,
    wallStyle: 3,
    outerRadiusM: 1.30,
    innerRadiusM: 0.82,
    wallHeightM: 1.18,
    wallRadiusBottomM: 0.68,
    wallRadiusTopM: 0.78,
    wallOpacity: 0.22,
    wallRiseSpeed: 0.52,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_fx_caustics_gold',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'always_subtle',
    inkHex: 0x241604,
    primaryHex: 0xe2aa32,
    accentHex: 0xffec9e,
    reactiveHex: 0xfff5be,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.18,
    innerSpinRadSec: -0.30,
    ribbonCount: 1,
    reactiveRibbonOnly: true,
    moteCount: 6,
    steppedArc: true,
    hdrBurstPeak: 1.62,
  },
  vo_dang_cuu_duong_cong: {
    scrollId: 'vo_dang_cuu_duong_cong',
    tier: 3,
    designed: true,
    shroudArchetype: 4,
    auraFlowTexPath: 'assets/hd2d/auras/aura_vo_dang_cuu_duong_cong.webp',
    flowSpeed: 0.82,
    ringStyle: 2,
    wallStyle: 1,
    outerRadiusM: 1.32,
    innerRadiusM: 0.80,
    wallHeightM: 1.18,
    wallRadiusBottomM: 0.66,
    wallRadiusTopM: 0.78,
    wallOpacity: 0.22,
    wallRiseSpeed: 0.58,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_nm_fire_blade_aura',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'reactive',
    inkHex: 0x071a2e,
    primaryHex: 0x2278e8,
    accentHex: 0x74e8ff,
    reactiveHex: 0xf0fbff,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.24,
    innerSpinRadSec: -0.36,
    ribbonCount: 1,
    reactiveRibbonOnly: true,
    moteCount: 6,
    steppedArc: false,
    hdrBurstPeak: 1.48,
  },
  giang_ho_van_doc_chan_kinh: {
    scrollId: 'giang_ho_van_doc_chan_kinh',
    tier: 3,
    designed: true,
    shroudArchetype: 5,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_van_doc_chan_kinh.webp',
    flowSpeed: 0.66,
    ringStyle: 3,
    wallStyle: 0,
    outerRadiusM: 1.32,
    innerRadiusM: 0.80,
    wallHeightM: 1.16,
    wallRadiusBottomM: 0.66,
    wallRadiusTopM: 0.82,
    wallOpacity: 0.22,
    wallRiseSpeed: 0.48,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_ink_dissolve_noise',
    moteTex: 'tex_moc_bamboo_leaf',
    moteAdditive: false,
    shieldDomeMode: 'none',
    inkHex: 0x140a1d,
    primaryHex: 0x5cc448,
    accentHex: 0xc078ff,
    reactiveHex: 0xc8ff78,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: -0.22,
    innerSpinRadSec: 0.34,
    ribbonCount: 0,
    reactiveRibbonOnly: false,
    moteCount: 6,
    steppedArc: false,
    hdrBurstPeak: 1.48,
  },
  giang_ho_huyen_am_tam_phap: {
    scrollId: 'giang_ho_huyen_am_tam_phap',
    tier: 3,
    designed: true,
    shroudArchetype: 6,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_huyen_am_tam_phap.webp',
    flowSpeed: 0.74,
    ringStyle: 3,
    wallStyle: 2,
    outerRadiusM: 1.32,
    innerRadiusM: 0.82,
    wallHeightM: 1.16,
    wallRadiusBottomM: 0.66,
    wallRadiusTopM: 0.80,
    wallOpacity: 0.22,
    wallRiseSpeed: 0.50,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_fluid_wave_lines',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x081424,
    primaryHex: 0x4ca0de,
    accentHex: 0xd4f4ff,
    reactiveHex: 0xe8faff,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: -0.20,
    innerSpinRadSec: 0.32,
    ribbonCount: 0,
    reactiveRibbonOnly: false,
    moteCount: 6,
    steppedArc: true,
    hdrBurstPeak: 1.54,
  },
  giang_ho_thien_nhan_quyet: {
    scrollId: 'giang_ho_thien_nhan_quyet',
    tier: 3,
    designed: true,
    shroudArchetype: 7,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_thien_nhan_quyet.webp',
    flowSpeed: 0.98,
    ringStyle: 4,
    wallStyle: 1,
    outerRadiusM: 1.32,
    innerRadiusM: 0.80,
    wallHeightM: 1.16,
    wallRadiusBottomM: 0.66,
    wallRadiusTopM: 0.78,
    wallOpacity: 0.22,
    wallRiseSpeed: 0.72,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_spin_ribbon',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x22080b,
    primaryHex: 0xd6403c,
    accentHex: 0xffbea8,
    reactiveHex: 0xffdcb8,
    restOpacity: 0.92,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.46,
    innerSpinRadSec: -0.64,
    ribbonCount: 1,
    reactiveRibbonOnly: false,
    moteCount: 6,
    steppedArc: false,
    hdrBurstPeak: 1.52,
  },
  thieu_lam_cuu_duong_cong: {
    scrollId: 'thieu_lam_cuu_duong_cong',
    tier: 4,
    designed: true,
    shroudArchetype: 8,
    auraFlowTexPath: 'assets/hd2d/auras/aura_thieu_lam_cuu_duong_cong.webp',
    flowSpeed: 0.86,
    ringStyle: 1,
    wallStyle: 1,
    outerRadiusM: 1.42,
    innerRadiusM: 0.90,
    wallHeightM: 1.36,
    wallRadiusBottomM: 0.69,
    wallRadiusTopM: 0.86,
    wallOpacity: 0.26,
    wallRiseSpeed: 0.78,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_nm_fire_blade_aura',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x260d04,
    primaryHex: 0xe86c22,
    accentHex: 0xffd86e,
    reactiveHex: 0xffee96,
    restOpacity: 0.94,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.28,
    innerSpinRadSec: -0.44,
    ribbonCount: 1,
    reactiveRibbonOnly: false,
    moteCount: 8,
    steppedArc: false,
    hdrBurstPeak: 1.60,
  },
  vo_dang_thai_cuc_than_cong: {
    scrollId: 'vo_dang_thai_cuc_than_cong',
    tier: 4,
    designed: true,
    shroudArchetype: 9,
    auraFlowTexPath: 'assets/hd2d/auras/aura_vo_dang_thai_cuc_than_cong.webp',
    flowSpeed: 0.72,
    ringStyle: 2,
    wallStyle: 2,
    outerRadiusM: 1.42,
    innerRadiusM: 0.90,
    wallHeightM: 1.36,
    wallRadiusBottomM: 0.70,
    wallRadiusTopM: 0.86,
    wallOpacity: 0.24,
    wallRiseSpeed: 0.56,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_cyclone_flow',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'reactive',
    monochrome: true,
    inkHex: 0x050608,
    primaryHex: 0x181b22,
    accentHex: 0xf4f6fa,
    reactiveHex: 0xffffff,
    restOpacity: 0.94,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.22,
    innerSpinRadSec: -0.36,
    ribbonCount: 1,
    reactiveRibbonOnly: false,
    moteCount: 8,
    steppedArc: false,
    hdrBurstPeak: 1.55,
  },
  giang_ho_than_chieu_cong: {
    scrollId: 'giang_ho_than_chieu_cong',
    tier: 4,
    designed: true,
    shroudArchetype: 10,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_than_chieu_cong.webp',
    flowSpeed: 0.64,
    ringStyle: 3,
    wallStyle: 3,
    outerRadiusM: 1.42,
    innerRadiusM: 0.88,
    wallHeightM: 1.36,
    wallRadiusBottomM: 0.70,
    wallRadiusTopM: 0.86,
    wallOpacity: 0.24,
    wallRiseSpeed: 0.50,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_di_hoa_rays',
    moteTex: 'tex_nm_lotus_petal',
    moteAdditive: false,
    shieldDomeMode: 'reactive',
    inkHex: 0x221208,
    primaryHex: 0xe69538,
    accentHex: 0xffe8b0,
    reactiveHex: 0xfff7dc,
    restOpacity: 0.94,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.18,
    innerSpinRadSec: -0.30,
    ribbonCount: 1,
    reactiveRibbonOnly: false,
    moteCount: 8,
    steppedArc: false,
    hdrBurstPeak: 1.65,
  },
  thieu_lam_dich_can_kinh: {
    scrollId: 'thieu_lam_dich_can_kinh',
    tier: 5,
    designed: true,
    shroudArchetype: 11,
    auraFlowTexPath: 'assets/hd2d/auras/aura_thieu_lam_dich_can_kinh.webp',
    flowSpeed: 0.84,
    ringStyle: 1,
    wallStyle: 3,
    outerRadiusM: 1.54,
    innerRadiusM: 1.02,
    wallHeightM: 1.54,
    wallRadiusBottomM: 0.72,
    wallRadiusTopM: 0.94,
    wallOpacity: 0.28,
    wallRiseSpeed: 0.64,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_di_hoa_rays',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'reactive',
    inkHex: 0x221403,
    primaryHex: 0xe2a628,
    accentHex: 0xfff4bc,
    reactiveHex: 0xfff9d4,
    restOpacity: 0.95,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.22,
    innerSpinRadSec: -0.40,
    ribbonCount: 2,
    reactiveRibbonOnly: false,
    moteCount: 10,
    steppedArc: true,
    hdrBurstPeak: 1.68,
  },
  thieu_lam_tay_tuy_kinh: TAY_TUY_KINH_AURA_SPEC,
  vo_dang_tien_thien_thai_cuc_dien: TIEN_THIEN_THAI_CUC_AURA_SPEC,
  vo_dang_thuan_duong_vo_cuc: {
    scrollId: 'vo_dang_thuan_duong_vo_cuc',
    tier: 5,
    designed: true,
    shroudArchetype: 12,
    auraFlowTexPath: 'assets/hd2d/auras/aura_vo_dang_thuan_duong_vo_cuc.webp',
    flowSpeed: 0.86,
    ringStyle: 2,
    wallStyle: 2,
    outerRadiusM: 1.54,
    innerRadiusM: 1.02,
    wallHeightM: 1.54,
    wallRadiusBottomM: 0.72,
    wallRadiusTopM: 0.94,
    wallOpacity: 0.28,
    wallRiseSpeed: 0.74,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_cyclone_flow',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x180b24,
    primaryHex: 0x8e5ad0,
    accentHex: 0xffe088,
    reactiveHex: 0xffefaa,
    restOpacity: 0.95,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.24,
    innerSpinRadSec: -0.44,
    ribbonCount: 2,
    reactiveRibbonOnly: false,
    moteCount: 10,
    steppedArc: false,
    hdrBurstPeak: 1.68,
  },
  giang_ho_thai_huyen_than_cong: {
    scrollId: 'giang_ho_thai_huyen_than_cong',
    tier: 5,
    designed: true,
    shroudArchetype: 13,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_thai_huyen_than_cong.webp',
    flowSpeed: 1.02,
    ringStyle: 4,
    wallStyle: 3,
    outerRadiusM: 1.56,
    innerRadiusM: 1.00,
    wallHeightM: 1.56,
    wallRadiusBottomM: 0.72,
    wallRadiusTopM: 0.96,
    wallOpacity: 0.28,
    wallRiseSpeed: 0.88,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_fluid_wave_lines',
    moteTex: 'tex_hit_spark_cross',
    moteAdditive: true,
    shieldDomeMode: 'none',
    inkHex: 0x071022,
    primaryHex: 0x5a94e8,
    accentHex: 0xe6f3ff,
    reactiveHex: 0xf5fbff,
    restOpacity: 0.95,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.36,
    innerSpinRadSec: -0.58,
    ribbonCount: 2,
    reactiveRibbonOnly: false,
    moteCount: 10,
    steppedArc: true,
    hdrBurstPeak: 1.72,
  },
  giang_ho_bac_minh_than_cong: {
    scrollId: 'giang_ho_bac_minh_than_cong',
    tier: 5,
    designed: true,
    shroudArchetype: 14,
    auraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_bac_minh_than_cong.webp',
    fusionAuraFlowTexPath: 'assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp',
    flowSpeed: 0.72,
    monochrome: true,
    ringStyle: 4,
    wallStyle: 2,
    outerRadiusM: 1.56,
    innerRadiusM: 0.90,
    wallHeightM: 1.54,
    wallRadiusBottomM: 0.72,
    wallRadiusTopM: 0.94,
    wallOpacity: 0.24,
    wallRiseSpeed: 0.56,
    outerTex: null,
    innerTex: null,
    wallTex: 'tex_vd_fluid_wave_lines',
    moteTex: 'tex_util_radial_glow',
    moteAdditive: true,
    shieldDomeMode: 'reactive',
    inkHex: 0x040b14,
    primaryHex: 0x165b7a,
    accentHex: 0x7adbf0,
    reactiveHex: 0xd6f7ff,
    restOpacity: 0.95,
    innerOpacityRatio: 0.0,
    outerSpinRadSec: 0.24,
    innerSpinRadSec: -0.24,
    ribbonCount: 2,
    reactiveRibbonOnly: false,
    moteCount: 10,
    steppedArc: true,
    hdrBurstPeak: 1.65,
  },
}

/** Ordered list of all 15 canonical Heart Method aura IDs from T1 to T5 for live tuner preview. */
export const HEART_METHOD_AURA_ORDERED_IDS: readonly string[] = Object.values(HEART_METHOD_AURA_SPECS)
  .slice()
  .sort((a, b) => a.tier - b.tier || a.scrollId.localeCompare(b.scrollId))
  .map((spec) => spec.scrollId)

/** Resolves the visual aura recipe for any canonical or aliased Main Heart Method ID (including future Nga Mi Cuu Duong). */
export function resolveHeartMethodAuraSpec(scrollId: string | null | undefined): HeartMethodAuraSpec | null {
  if (!scrollId) return null
  if (scrollId === 'nga_mi_cuu_duong_cong') {
    return { ...HEART_METHOD_AURA_SPECS.thieu_lam_cuu_duong_cong!, scrollId: 'nga_mi_cuu_duong_cong', tier: 3, shroudArchetype: 15, inkHex: 0x260818, primaryHex: 0xd6336c, accentHex: 0xff85a9, reactiveHex: 0xfff0f6 }
  }
  const canonical = LEGACY_SCROLL_ALIASES[scrollId] ?? scrollId
  return HEART_METHOD_AURA_SPECS[canonical] ?? null
}

function clamp01(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0
  return Math.max(0, Math.min(1, value))
}

/** Applies live tuner aura preview override over runtime aura telemetry without mutating save state. */
export function resolveEffectiveHeartMethodAura(
  liveAura: HeartMethodAuraVisualState | null | undefined,
  overrides:
    | Pick<Ws3dLiveTunerOverrides, 'heartAuraPreviewScrollId' | 'heartAuraPreviewReactive01' | 'heartAuraPreviewPulseSeq'>
    | null
    | undefined,
): HeartMethodAuraVisualState | null {
  const previewId = overrides?.heartAuraPreviewScrollId
  if (previewId === 'off') return null
  const previewReactive01 = clamp01(overrides?.heartAuraPreviewReactive01)
  const pulseRaw = overrides?.heartAuraPreviewPulseSeq ?? 0
  const previewPulseSeq = Number.isFinite(pulseRaw) ? Math.max(0, Math.floor(pulseRaw)) : 0
  if (previewId) {
    const spec = resolveHeartMethodAuraSpec(previewId)
    if (spec) {
      return {
        scrollId: spec.scrollId,
        tier: spec.tier,
        reactiveIntensity01: previewReactive01,
        reactivePulseSeq: previewPulseSeq,
        stackRatio01: previewReactive01,
      }
    }
  }
  if (!liveAura) return null
  if (previewReactive01 <= 0 && previewPulseSeq <= 0) return liveAura
  return {
    ...liveAura,
    reactiveIntensity01: Math.max(liveAura.reactiveIntensity01, previewReactive01),
    stackRatio01: Math.max(liveAura.stackRatio01, previewReactive01),
    reactivePulseSeq: liveAura.reactivePulseSeq + previewPulseSeq,
  }
}

/** Resolves effective heart aura + hidden Bac Minh x Lang Ba visual fusion state for WS3D presentation. */
export function resolveWs3dHeartAndLangBaState(input: {
  readonly liveAura: HeartMethodAuraVisualState | null | undefined
  readonly overrides:
    | Pick<Ws3dLiveTunerOverrides, 'heartAuraPreviewScrollId' | 'heartAuraPreviewReactive01' | 'heartAuraPreviewPulseSeq'>
    | null
    | undefined
  readonly langBaStanceActive: boolean | undefined
  readonly langBaPalaceRadiusM: number | undefined
  readonly langBaBacMinhFusionActive?: boolean | undefined
}): {
  readonly playerHeartMethodAura: HeartMethodAuraVisualState | null
  readonly playerLangBaStanceActive: boolean
  readonly playerLangBaPalaceRadiusM: number | undefined
  readonly playerLangBaFusionActive: boolean
} {
  const playerHeartMethodAura = resolveEffectiveHeartMethodAura(input.liveAura, input.overrides)
  const playerLangBaStanceActive = Boolean(input.langBaStanceActive)
  const hasExplicitPreview = Boolean(input.overrides?.heartAuraPreviewScrollId)
  const playerLangBaFusionActive =
    playerLangBaStanceActive &&
    (hasExplicitPreview
      ? playerHeartMethodAura?.scrollId === 'giang_ho_bac_minh_than_cong'
      : Boolean(input.langBaBacMinhFusionActive) || playerHeartMethodAura?.scrollId === 'giang_ho_bac_minh_than_cong')
  const resolvedRadius =
    typeof input.langBaPalaceRadiusM === 'number' && Number.isFinite(input.langBaPalaceRadiusM) && input.langBaPalaceRadiusM > 0
      ? input.langBaPalaceRadiusM
      : undefined
  return {
    playerHeartMethodAura,
    playerLangBaStanceActive,
    playerLangBaPalaceRadiusM: resolvedRadius ?? (playerLangBaFusionActive ? 1.7 : undefined),
    playerLangBaFusionActive,
  }
}
