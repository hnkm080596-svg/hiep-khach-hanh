// Zone-invariant 46 px/m VFX scale policy, tier peak-diameter safety caps,
// Hero-anchored melee classification, and selective bloom (threshold 1.0) guards.

import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import type { Ws3dVfxMeshKind } from './ws3dVfxAssetBank'

export const WS3D_VFX_CANONICAL_PX_PER_METER = 46

const WS3D_VFX_TIER_MAX_RADIUS_M = {
  basic: 0.9,
  vo_tuyet_agile: 1.3,
  tran_regular: 1.4,
  tran_climax: 2.0,
  hostile: 2.25,
} as const

export const WS3D_VFX_HERO_FORWARD_OFFSET_M = 0.42

const TRAN_CLIMAX_PRESET_IDS: ReadonlySet<string> = new Set([
  'tl_ban_nhuoc_3rd_sky_palm',
  'tl_ban_nhuoc_auto_palm',
  'tl_tam_gioi_detonate',
  'tl_phuc_ma_18_slam',
  'vd_thai_cuc_kiem_climax',
  'vd_thai_cuc_quyen_climax',
  'vd_thai_cuc_climax_diagram',
  'vd_cv_bac_dau_dai_kiem_giang',
  'vd_bac_dau_dai_kiem_giang',
  'vd_that_tinh_lien_chau',
  'gh_toai_mach_burst',
  'gh_bich_hai_3rd_blossom',
  'vd_thai_cuc_quy_nhat',
  'nm_khai_thien_cleave',
  'nm_nhat_thiem_detonate',
  'vd_quyen_bagua_64_finisher',
  'vd_but_thiet_hoach_seal',
  'vd_ytdl_climax_cast',
  'hoa_khang_long',
  'ultimate_slam',
])

const TRAN_REGULAR_PRESET_IDS: ReadonlySet<string> = new Set([
  'tl_tam_gioi_cleave',
  'tl_tam_gioi_luc_dao_burst',
  'tl_ban_nhuoc_palm_wave',
  'tl_phuc_ma_18_spin',
  'tl_phuc_ma_18_vortex',
  'vd_thai_cuc_auto_silent',
  'vd_thai_cuc_kiem_sweep',
  'vd_quyen_thai_cuc_palm',
  'vd_thai_cuc_quyen_tier_1',
  'vd_thai_cuc_quyen_tier_2',
  'vd_thai_cuc_quyen_tier_3',
  'vd_thai_cuc_quyen_push_burst',
  'vd_thai_cuc_quyen_vortex',
  'vd_ytdl_cast',
  'vd_ytdl_char_drop_1',
  'vd_ytdl_char_drop_2',
  'vd_ytdl_char_drop_3',
  'vd_ytdl_char_drop_4',
  'vd_ytdl_seal_slam',
  'vd_ytdl_seal_hit',
  'gh_bich_hai_tide',
  'gh_bich_hai_wave_explode',
  'gh_bich_hai_echo',
])

const PROJECTILE_CAST_SKIP_PRESET_IDS: ReadonlySet<string> = new Set([
  'basic_amkhi_bolt',
  'basic_tieu_ripple',
  'tl_phuc_ma_wave_proj',
  'tl_thien_truc_wave_proj',
  'gh_huyen_am_wave',
  'gh_truy_hon_dart',
  'gh_man_thien_fan',
  'gh_bao_vu_orb',
  'gh_bao_vu_needle',
  'gh_that_luat_crescent',
  'gh_bich_hai_wave_proj',
  'gh_bich_hai_3rd_wave_proj',
  'vd_cv_flying_sword_bolt',
])

const NON_AUTO_SKILL_TRACKING_PRESETS: ReadonlySet<string> = new Set([
  'gh_kim_nhan_glide',
  'gh_lang_ba_mirage',
  'tl_van_phat_swastika',
  'vd_luu_van_glide',
  'vd_luu_van_foot_tai_chi',
  'tp_kim_nhan_feather_burst',
  'tp_nhat_vi_water_step',
  'tp_the_van_cloud_step',
  'lang_ba_cuu_cung_stance',
  'lang_ba_micro_sidestep',
  'basic_con_shockring',
  'skill_return_origin',
])

const NON_AUTO_SKILL_TRACKING_ID_PREFIXES: readonly string[] = [
  'vfx_onhit_',
  'vfx_proj_hit_',
  'vfx_esk_',
  'vfx_bphase_',
  'vfx_hgz_',
  'vfx_aura_',
  'vfx_v34_',
  'vfx_return_',
  'vfx_windup_',
  'vfx_vital_',
  'vfx_secproj_',
  'vfx_skysword_',
  'vfx_contact_',
]

const INK_NORMAL_BLEND_TEXTURES: ReadonlySet<string> = new Set([
  'tex_tho_taiji_ink',
  'tex_util_ink_splash',
  'tex_vd_tai_chi_yinyang',
  'tex_vd_taiji_half_yin',
  'tex_vd_taiji_half_yang',
])

const PRESET_ALIAS_MAP: Readonly<Record<string, string>> = {
  vo_mon_quyen_1: 'colong_133_chinh_kich_l',
  vo_mon_quyen_2: 'colong_133_chinh_kich_r',
  vo_mon_quyen_3: 'colong_134_cau_quyen_r',
  vd_dinh_giang_1: 'vd_auto_dinh_giang_1',
  vd_dinh_giang_2: 'vd_auto_dinh_giang_2',
  vd_dinh_giang_3: 'vd_auto_dinh_giang_3',
  vd_mien_chuong_palm: 'vd_quyen_mien_palm',
  vd_bat_quai_palm: 'vd_quyen_bat_quai_palm',
  vd_luong_nghi_chan_burst: 'vd_bat_quai_yinyang_burst',
  vd_thai_cuc_quyen_vortex: 'vd_quyen_thai_cuc_palm',
}

export function vfxPxToWorldMeters(px46: number): number {
  return Math.max(0, px46) / WS3D_VFX_CANONICAL_PX_PER_METER
}

export function resolveTelegraphRadiusM(radiusPx: number): number {
  return Math.max(0.45, vfxPxToWorldMeters(radiusPx))
}

export function resolveCanonicalPresetAlias(presetId: string | undefined): string | undefined {
  if (!presetId) return undefined
  return PRESET_ALIAS_MAP[presetId] ?? presetId
}

function resolveVfxTierMaxRadiusM(evt: SkillVfxEvent): number {
  const presetId = evt.vfx3d?.presetId ?? evt.burstKind
  if (
    !evt.vfx3d
    || presetId === 'boss_phase2_shockwave'
    || evt.burstKind.startsWith('enemy_')
    || evt.burstKind.startsWith('boss_')
    || evt.burstKind.startsWith('formation_')
  ) {
    return WS3D_VFX_TIER_MAX_RADIUS_M.hostile
  }
  if (
    presetId.startsWith('basic_')
    || presetId.startsWith('skill_basic_')
    || presetId.startsWith('vo_mon_quyen_')
    || presetId.startsWith('colong_133_')
    || presetId.startsWith('colong_134_')
  ) {
    return WS3D_VFX_TIER_MAX_RADIUS_M.basic
  }
  if (presetId === 'tl_van_phat_swastika' || presetId === 'tl_nhat_vi_slam') {
    return 1.15
  }
  if (presetId === 'tl_ban_nhuoc_3rd_sky_palm' || presetId === 'tl_ban_nhuoc_auto_palm') {
    return 1.85
  }
  if (TRAN_CLIMAX_PRESET_IDS.has(presetId) || TRAN_CLIMAX_PRESET_IDS.has(evt.burstKind)) {
    return WS3D_VFX_TIER_MAX_RADIUS_M.tran_climax
  }
  if (TRAN_REGULAR_PRESET_IDS.has(presetId)) {
    return WS3D_VFX_TIER_MAX_RADIUS_M.tran_regular
  }
  return WS3D_VFX_TIER_MAX_RADIUS_M.vo_tuyet_agile
}

export function resolveVfxEventRadiusM(evt: SkillVfxEvent): number {
  const presetId = evt.vfx3d?.presetId ?? evt.burstKind
  const baseM = vfxPxToWorldMeters(evt.radiusPx)
  if (presetId === 'tl_nhu_lai_sky_palm') {
    return Math.max(0.65, baseM * Math.max(0.5, evt.worldScale))
  }
  const maxR = resolveVfxTierMaxRadiusM(evt)
  const scaledM = baseM * Math.max(0.5, Math.min(1.25, evt.worldScale))
  return Math.max(0.45, Math.min(maxR, scaledM))
}

export function isProjectileCastSkipEvent(evt: SkillVfxEvent): boolean {
  const presetId = evt.vfx3d?.presetId ?? evt.burstKind
  return PROJECTILE_CAST_SKIP_PRESET_IDS.has(presetId)
}

export function resolveTrackedPlayerAutoSkillPreset(evt: SkillVfxEvent): string | null {
  if (evt.kind !== 'skill_burst' && evt.kind !== 'projectile') return null
  if (isHostileFallbackBurst(evt)) return null
  if (NON_AUTO_SKILL_TRACKING_ID_PREFIXES.some((prefix) => evt.id.startsWith(prefix))) return null
  const castPreset = evt.vfx3d?.presetId ?? evt.burstKind
  if (
    !castPreset
    || castPreset.endsWith('_hit')
    || castPreset.endsWith('_impact')
    || castPreset.startsWith('enemy_')
    || castPreset.startsWith('boss_')
    || castPreset.startsWith('formation_')
    || NON_AUTO_SKILL_TRACKING_PRESETS.has(castPreset)
  ) {
    return null
  }
  return castPreset
}

type Ws3dMeleeAnchorMode = 'hero_forward' | 'hero_center' | 'target'

export function resolveMeleeSwingAnchorMode(
  meshKind: Ws3dVfxMeshKind,
  customMeshId?: string,
): Ws3dMeleeAnchorMode {
  if (customMeshId === 'staff_spin_twist' || customMeshId === 'cyclone_ribbon_sweep') {
    return 'hero_center'
  }
  if (
    meshKind === 'slash_arc_wide'
    || meshKind === 'slash_arc_crescent'
    || meshKind === 'thrust_cone'
    || customMeshId === 'saber_flurry_arc'
    || customMeshId === 'palm_shock_cone'
  ) {
    return 'hero_forward'
  }
  return 'target'
}

export function resolveDecalAndSecondaryPolicy(
  evt: SkillVfxEvent,
  meshKind: Ws3dVfxMeshKind,
  customMeshId?: string,
): { readonly allowDecal: boolean; readonly allowSecondary: boolean } {
  if (resolveMeleeSwingAnchorMode(meshKind, customMeshId) !== 'target') {
    return { allowDecal: false, allowSecondary: false }
  }
  return { allowDecal: Boolean(evt.vfx3d?.groundConform), allowSecondary: true }
}

const SUPPRESSED_LEGACY_WEAPON_IMPACT_PRESETS: ReadonlySet<string> = new Set([
  'gh_cuong_phong_flurry',
  'gh_bich_hai_wave_proj',
  'gh_bich_hai_3rd_wave_proj',
  'gh_bich_hai_wave_explode',
  'nm_tu_bi_slash_1',
  'nm_tu_bi_slash_2',
  'nm_tu_bi_slash_3',
  'tl_saber_phuc_ma',
  'tl_phuc_ma_wave_proj',
  'nm_phach_tuyet_1',
  'tl_thien_truc_wave_proj',
  'nm_bat_phuong_wave',
  'tl_tam_gioi_cleave',
  'tl_tam_gioi_slash_pulse',
  'tl_tam_gioi_luc_dao_burst',
  'tl_tam_gioi_detonate',
  'tl_phuc_ho_van_tu_hit',
  'tl_ban_nhuoc_sky_palm_drop',
  'vd_auto_dinh_giang_1',
  'vd_auto_dinh_giang_2',
  'vd_auto_dinh_giang_3',
  'tl_staff_vi_da',
  'vd_hoanh_tao_cyclone',
  'tl_phong_ma_staff_slam_hit',
  'tl_phuc_ma_18_spin',
  'tl_phuc_ma_18_slam',
])

export function isLegacyWeaponImpactSuppressedPreset(presetId: string | null): boolean {
  if (!presetId) return false
  const canonical = resolveCanonicalPresetAlias(presetId) ?? presetId
  return canonical.startsWith('basic_') || SUPPRESSED_LEGACY_WEAPON_IMPACT_PRESETS.has(canonical)
}

export function isHostileFallbackBurst(evt: SkillVfxEvent): boolean {
  if (evt.vfx3d) return false
  return (
    evt.burstKind === 'boss_phase2_shockwave'
    || evt.burstKind.startsWith('enemy_')
    || evt.burstKind.startsWith('boss_')
    || evt.burstKind.startsWith('formation_')
  )
}

export function isInkNormalBlendTexture(textureSlot: string): boolean {
  return INK_NORMAL_BLEND_TEXTURES.has(textureSlot)
}

export function resolveSelectiveBloomParams(
  _presetId: string | undefined,
  textureSlot: string,
  requestedHdr: number,
  requestedBlend?: 'additive' | 'alpha',
): { readonly hdrIntensity: number; readonly blendMode: 'additive' | 'alpha'; readonly opacityScale: number } {
  if (INK_NORMAL_BLEND_TEXTURES.has(textureSlot)) {
    return { hdrIntensity: Math.min(0.85, requestedHdr), blendMode: 'alpha', opacityScale: 0.92 }
  }
  if (textureSlot === 'tex_hit_flash_burst') {
    return { hdrIntensity: Math.min(1.28, requestedHdr), blendMode: requestedBlend ?? 'additive', opacityScale: 0.72 }
  }
  return { hdrIntensity: Math.min(1.35, requestedHdr), blendMode: requestedBlend ?? 'additive', opacityScale: 1.0 }
}
