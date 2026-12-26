// Preload manifest IDs and playback rate / impact-ducking helpers for Wuxia combat SFX.

import type { AudioCategory, AudioTriggerEvent } from '@/core/contracts/audio'

export const COMBAT_SFX_PRELOAD_IDS: readonly string[] = [
  'sfx_fist_strike', 'sfx_fist_arhat_punch',
  'sfx_palm_qi', 'sfx_palm_vajra_blast', 'sfx_palm_sky_drop',
  'sfx_palm_soft_cotton', 'sfx_palm_bagua_yin', 'sfx_palm_bagua_yang', 'sfx_palm_taiji_pulse',
  'sfx_sword_slash', 'sfx_sword_qi_fly', 'sfx_sword_wind_cut',
  'sfx_sword_acupoint_ring', 'sfx_sword_sky_drop', 'sfx_sword_taiji_wheel',
  'sfx_saber_cleave', 'sfx_saber_gale_flurry', 'sfx_saber_qi_wave',
  'sfx_saber_fire_wave', 'sfx_saber_fire_slam',
  'sfx_staff_sweep', 'sfx_staff_ground_smash', 'sfx_staff_rapid_slam', 'sfx_staff_spin_tick',
  'sfx_dart_throw', 'sfx_dart_venom_shot', 'sfx_dart_fan_volley',
  'sfx_baovu_mech_launch', 'sfx_baovu_needle_ring',
  'sfx_guqin_wave', 'sfx_flute_wave', 'sfx_flute_homing_chord',
  'sfx_flute_seven_note', 'sfx_flute_tide_wave',
  'sfx_brush_ink_sweep', 'sfx_brush_iron_stroke', 'sfx_brush_glyph_drop', 'sfx_seal_vermilion_slam',
  'sfx_qinggong_dash', 'sfx_qinggong_feather_leap', 'sfx_qinggong_lang_ba',
  'sfx_qinggong_water_step', 'sfx_qinggong_cloud_step',
  'sfx_windup_fire_blade', 'sfx_windup_buddha_seal', 'sfx_windup_sword_array',
  'sfx_parry_clang', 'sfx_hit_impact', 'sfx_hit_crit', 'sfx_enemy_defeat', 'collapse',
  'uise_common_reward01', 'bmse_entervillage01',
  'sfx_climax_buddha_palm', 'sfx_climax_phuc_ma_con', 'sfx_climax_tinh_viem',
  'sfx_climax_toai_mach', 'sfx_climax_bac_dau', 'sfx_climax_taiji_chime', 'sfx_climax_bich_hai',
  'sfx_boss_telegraph_amber', 'sfx_boss_telegraph_crimson', 'sfx_boss_phase2_baokhi',
  'sfx_boss_heavy_impact', 'sfx_boss_break_stagger', 'sfx_boss_defeat_gong',
  'ui_hover_bamboo', 'ui_click_jade', 'ui_tab_paper', 'ui_drawer_open', 'ui_drawer_close',
  'ui_equip_jade', 'ui_consume_elixir', 'ui_mount_saddle', 'ui_coin_pouch',
  'ui_meridian_pulse', 'ui_breakthrough_gong', 'ui_error_seal',
  'ui_weiqi_stone', 'ui_scroll_impart', 'ui_fishing_cast', 'ui_fishing_splash',
  'uise_common_cancel01', 'uise_party_equipweapon01', 'uise_party_equiparmor01',
  'Road00', 'ST00', 'Grass_Audio00', 'Leaves00', 'Snow00', 'IsWater00', 'IsWater01', 'HObject00',
]

const JITTER_OFFSETS = [-0.04, 0.025, -0.02, 0.04, 0.0, -0.03, 0.03] as const
const MICRO_OFFSETS = [-0.008, 0.008, -0.005, 0.005, 0.0] as const

export function resolveSfxPlaybackRate(
  category: AudioCategory,
  explicitPitch: number | undefined,
  stepIndex: number,
): number {
  if (typeof explicitPitch === 'number' && Number.isFinite(explicitPitch)) {
    const micro = category === 'combat' ? MICRO_OFFSETS[stepIndex % MICRO_OFFSETS.length]! : 0
    return Math.max(0.5, Math.min(2.0, explicitPitch * (1 + micro)))
  }
  if (category === 'combat' || category === 'footstep') {
    return 1 + JITTER_OFFSETS[stepIndex % JITTER_OFFSETS.length]!
  }
  return 1
}

export function resolveEffectiveSfxVolume(
  event: AudioTriggerEvent,
  lastSkillCastSfxAtMs: number,
): number {
  const baseVol = Math.max(0, Math.min(1, event.volume ?? 1))
  if (
    event.action === 'play_sfx' &&
    event.id === 'sfx_hit_impact' &&
    event.timestampMs >= lastSkillCastSfxAtMs &&
    event.timestampMs - lastSkillCastSfxAtMs <= 48
  ) {
    return baseVol * 0.68
  }
  return baseVol
}
