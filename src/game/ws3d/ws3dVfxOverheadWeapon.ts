// Zero-GC Overhead Vo Y calligraphy controller rendering 12-frame 16 FPS HD-2D seal-drop words above hero.
// Sweeps sumi-e ink backdrop left-to-right then slams letters/words across basic, bespoke 2-word, and climax [1] Auto skills.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import { isHostileFallbackBurst } from './ws3dVfxScalePolicy'

export type OverheadVoYWeaponKind =
  | 'fist'
  | 'saber'
  | 'staff'
  | 'sword'
  | 'hidden_weapon'
  | 'flute'

export type OverheadStampTier =
  | 'basic'
  | 'hou_tian'
  | 'xian_tian'
  | 'tong_su'
  | 'tuyet_hoc'
  | 'climax'

const NOOP_RAYCAST = (): void => undefined

const NON_OVERHEAD_PRESETS = new Set([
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
  'parry_clash',
  'skill_return_origin',
  'nm_nhat_thiem_detonate',
  'starter_fist_finisher',
  'tl_staff_deflect_flash',
  'tl_phuc_ho_van_tu_hit',
  'tl_phong_ma_staff_slam_hit',
  'tl_tam_gioi_slash_pulse',
  'tl_tam_gioi_luc_dao_burst',
  'tl_ban_nhuoc_sky_palm_drop',
  'gh_bich_hai_wave_explode',
  'vd_cv_trigram_spark',
  'vd_cv_trigram_lit',
  'vd_cv_bagua_trigram_lit',
  'vd_cv_sky_sword_drop',
  'vd_cv_sky_sword_impact',
  'vd_sword_than_mon_hit',
  'vd_mien_taiji_imprint_hit',
  'vd_thai_cuc_kiem_bagua_hit',
  'vd_thai_cuc_quyen_tier_1',
  'vd_thai_cuc_quyen_tier_2',
  'vd_thai_cuc_quyen_tier_3',
  'vd_thai_cuc_quyen_push_burst',
  'vd_but_huyen_hu_circle',
  'vd_but_diem_huyet_hit',
  'vd_but_ngan_cau_hit',
  'vd_ytdl_char_drop_1',
  'vd_ytdl_char_drop_2',
  'vd_ytdl_char_drop_3',
  'vd_ytdl_char_drop_4',
  'vd_ytdl_seal_slam',
  'vd_ytdl_seal_hit',
])

const NON_OVERHEAD_EVENT_ID_PREFIXES: readonly string[] = [
  'vfx_pulse_',
  'vfx_onhit_',
  'vfx_proj_hit_',
  'vfx_secproj_',
  'vfx_windup_',
  'vfx_return_',
  'vfx_vital_',
  'vfx_v34_stk_',
  'vfx_skysword_',
  'vfx_esk_',
  'vfx_bphase_',
  'vfx_aura_',
  'vfx_hgz_',
  'vfx_stance_',
  'vfx_langba_',
  'vfx_aerial_',
  'preview_pulse_',
  'preview_impact_',
]

const CLIMAX_ONLY_EVENT_ID_PREFIXES: readonly string[] = [
  'vfx_v34_det_',
  'vfx_v34_cmp_',
  'vfx_v34_fpc_',
  'vfx_contact_',
  'vfx_skybonus_',
]

export interface OverheadVoYSpec {
  readonly kind: OverheadVoYWeaponKind
  readonly tier: OverheadStampTier
  readonly label: string
  readonly fxId: string
  readonly widthM: number
  readonly heightM: number
  readonly baseHeightM: number
  readonly ttlSec: number
  readonly loop: boolean
  readonly flipX: boolean
  readonly replaceAllActive: boolean
}

function makeBasicStamp(kind: OverheadVoYWeaponKind, label: string, fxId: string): OverheadVoYSpec {
  return { kind, tier: 'basic', label, fxId, widthM: 1.88, heightM: 1.128, baseHeightM: 1.95, ttlSec: 0.75, loop: false, flipX: false, replaceAllActive: true }
}

function makeBespokeStamp(kind: OverheadVoYWeaponKind, tier: OverheadStampTier, label: string, fxId: string): OverheadVoYSpec {
  return { kind, tier, label, fxId, widthM: 2.63, heightM: 1.128, baseHeightM: 1.95, ttlSec: 0.75, loop: false, flipX: false, replaceAllActive: true }
}

function makeClimaxStamp(kind: OverheadVoYWeaponKind, label: string, fxId: string): OverheadVoYSpec {
  return { kind, tier: 'climax', label, fxId, widthM: 2.95, heightM: 1.28, baseHeightM: 2.02, ttlSec: 0.85, loop: false, flipX: false, replaceAllActive: true }
}

const PRESET_PREFIX_RULES: readonly { readonly prefixes: readonly string[]; readonly kind: OverheadVoYWeaponKind }[] = [
  { prefixes: ['basic_dao_', 'gh_cuong_phong_', 'nm_', 'tl_tam_gioi_', 'tl_saber_'], kind: 'saber' },
  { prefixes: ['basic_con_', 'vd_hoanh_tao', 'vd_lac_tinh', 'tl_phuc_ma_18_', 'tl_staff_', 'vd_dinh_giang', 'vd_auto_dinh_giang', 'vd_dat_ma_'], kind: 'staff' },
  { prefixes: ['basic_kiem_', 'gh_ngu_phong_', 'vd_than_mon_', 'vd_sword_', 'vd_cv_', 'vd_bac_dau_', 'vd_thai_cuc_auto', 'vd_thai_cuc_kiem', 'vd_thai_cuc_climax'], kind: 'sword' },
  { prefixes: ['basic_amkhi_', 'gh_truy_hon_', 'gh_man_thien_', 'gh_bao_vu_', 'gh_toai_mach_', 'vd_but_', 'vd_ytdl_'], kind: 'hidden_weapon' },
  { prefixes: ['basic_tieu_', 'gh_huyen_am_', 'gh_that_luat_', 'gh_bich_hai_'], kind: 'flute' },
  { prefixes: ['basic_quyen_', 'colong_133_', 'colong_134_', 'tl_auto_gold_', 'tl_fist_', 'tl_dai_luc_', 'tl_ban_nhuoc_', 'vd_quyen_', 'vd_bat_quai_', 'vd_thai_cuc_quyen'], kind: 'fist' },
]

const WEAPON_FALLBACK_KIND: Readonly<Record<string, OverheadVoYWeaponKind>> = {
  fist: 'fist',
  saber: 'saber',
  spear_staff: 'staff',
  sword: 'sword',
  dual: 'sword',
  dual_dagger: 'hidden_weapon',
  hidden_weapon: 'hidden_weapon',
  hidden_flute: 'flute',
  fan: 'flute',
}

const BASIC_STAMP_BY_KIND: Readonly<Record<OverheadVoYWeaponKind, OverheadVoYSpec>> = {
  fist: makeBasicStamp('fist', 'Quy\u1ec1n', 'combat/voy-stamp-quyen'),
  saber: makeBasicStamp('saber', '\u0110ao', 'combat/voy-stamp-dao'),
  staff: makeBasicStamp('staff', 'C\u00f4n', 'combat/voy-stamp-con'),
  sword: makeBasicStamp('sword', 'Ki\u1ebfm', 'combat/voy-stamp-kiem'),
  hidden_weapon: makeBasicStamp('hidden_weapon', '\u00c1m', 'combat/voy-stamp-am'),
  flute: makeBasicStamp('flute', 'C\u1ea7m', 'combat/voy-stamp-cam'),
}

const STAMP_PHUC_MA = makeBespokeStamp('saber', 'hou_tian', 'Ph\u1ee5c Ma', 'combat/voy-stamp-phuc-ma')
const STAMP_PHUC_HO = makeBespokeStamp('fist', 'hou_tian', 'Ph\u1ee5c H\u1ed5', 'combat/voy-stamp-phuc-ho')
const STAMP_VI_DA = makeBespokeStamp('staff', 'hou_tian', 'Vi \u0110\u00e0', 'combat/voy-stamp-vi-da')

const SKILL_STAMP_OVERRIDES: Readonly<Record<string, OverheadVoYSpec>> = {
  // Giang Ho 8 bespoke [1] Auto stamps
  gh_ngu_phong_slash: makeBespokeStamp('sword', 'hou_tian', 'Ng\u1ef1 Phong', 'combat/voy-stamp-ngu-phong'),
  gh_cuong_phong_flurry: makeBespokeStamp('saber', 'hou_tian', 'Cu\u1ed3ng Phong', 'combat/voy-stamp-cuong-phong'),
  gh_truy_hon_dart: makeBespokeStamp('hidden_weapon', 'hou_tian', 'Truy H\u1ed3n', 'combat/voy-stamp-truy-hon'),
  gh_man_thien_fan: makeBespokeStamp('hidden_weapon', 'tong_su', 'M\u00e3n Thi\u00ean', 'combat/voy-stamp-man-thien'),
  gh_bao_vu_orb: makeBespokeStamp('hidden_weapon', 'tuyet_hoc', 'B\u1ea1o V\u0169', 'combat/voy-stamp-bao-vu'),
  gh_bao_vu_needle: makeBespokeStamp('hidden_weapon', 'tuyet_hoc', 'B\u1ea1o V\u0169', 'combat/voy-stamp-bao-vu'),
  gh_huyen_am_wave: makeBespokeStamp('flute', 'hou_tian', 'Huy\u1ec1n \u00c2m', 'combat/voy-stamp-huyen-am'),
  gh_that_luat_crescent: makeBespokeStamp('flute', 'tong_su', 'Th\u1ea5t Lu\u1eadt', 'combat/voy-stamp-that-luat'),
  gh_bich_hai_tide: makeBespokeStamp('flute', 'tuyet_hoc', 'B\u00edch H\u1ea3i', 'combat/voy-stamp-bich-hai'),
  gh_bich_hai_wave_proj: makeBespokeStamp('flute', 'tuyet_hoc', 'B\u00edch H\u1ea3i', 'combat/voy-stamp-bich-hai'),
  // Thieu Lam 9 bespoke [1] Auto stamps
  nm_tu_bi_slash_1: STAMP_PHUC_MA,
  nm_tu_bi_slash_2: STAMP_PHUC_MA,
  nm_tu_bi_slash_3: STAMP_PHUC_MA,
  tl_saber_phuc_ma: STAMP_PHUC_MA,
  tl_phuc_ma_wave_proj: STAMP_PHUC_MA,
  nm_phach_tuyet_1: makeBespokeStamp('saber', 'tong_su', 'Thi\u00ean Tr\u00fac', 'combat/voy-stamp-thien-truc'),
  tl_thien_truc_wave_proj: makeBespokeStamp('saber', 'tong_su', 'Thi\u00ean Tr\u00fac', 'combat/voy-stamp-thien-truc'),
  tl_tam_gioi_cleave: makeBespokeStamp('saber', 'tuyet_hoc', 'Tam Gi\u1edbi', 'combat/voy-stamp-tam-gioi'),
  tl_auto_gold_jab: STAMP_PHUC_HO,
  tl_auto_gold_hook: STAMP_PHUC_HO,
  tl_auto_gold_shoulder: STAMP_PHUC_HO,
  tl_fist_phuc_ho: STAMP_PHUC_HO,
  tl_dai_luc_palm_cone: makeBespokeStamp('fist', 'tong_su', 'Kim Cang', 'combat/voy-stamp-kim-cang'),
  tl_ban_nhuoc_palm_wave: makeBespokeStamp('fist', 'tuyet_hoc', 'B\u00e0n Nh\u01b0\u1ee3c', 'combat/voy-stamp-ban-nhuoc'),
  vd_auto_dinh_giang_1: STAMP_VI_DA,
  vd_auto_dinh_giang_2: STAMP_VI_DA,
  vd_auto_dinh_giang_3: STAMP_VI_DA,
  tl_staff_vi_da: STAMP_VI_DA,
  vd_hoanh_tao_cyclone: makeBespokeStamp('staff', 'tong_su', 'Phong Ma', 'combat/voy-stamp-phong-ma'),
  tl_phuc_ma_18_spin: makeBespokeStamp('staff', 'tuyet_hoc', 'Th\u1eadp B\u00e1t', 'combat/voy-stamp-thap-bat'),
  // Vo Dang 6 bespoke [1] Auto stamps (Thai Cuc Kiem & Thai Cuc Quyen split cleanly)
  vd_than_mon_slash: makeBespokeStamp('sword', 'hou_tian', 'Nhi\u1ec5u Nhu', 'combat/voy-stamp-than-mon'),
  vd_sword_than_mon: makeBespokeStamp('sword', 'hou_tian', 'Nhi\u1ec5u Nhu', 'combat/voy-stamp-than-mon'),
  vd_cv_flying_sword_bolt: makeBespokeStamp('sword', 'tong_su', 'Ch\u00e2n V\u00f5', 'combat/voy-stamp-chan-vo'),
  vd_cv_sky_sword_cast: makeBespokeStamp('sword', 'tong_su', 'Ch\u00e2n V\u00f5', 'combat/voy-stamp-chan-vo'),
  vd_thai_cuc_auto_silent: makeBespokeStamp('sword', 'tuyet_hoc', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-thai-cuc-kiem'),
  vd_thai_cuc_kiem_arc: makeBespokeStamp('sword', 'tuyet_hoc', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-thai-cuc-kiem'),
  vd_quyen_mien_palm: makeBespokeStamp('fist', 'hou_tian', 'Mi\u00ean Ch\u01b0\u1edfng', 'combat/voy-stamp-mien-chuong'),
  vd_quyen_bat_quai_palm: makeBespokeStamp('fist', 'tong_su', 'B\u00e1t Qu\u00e1i', 'combat/voy-stamp-bat-quai'),
  vd_quyen_bat_quai_yin: makeBespokeStamp('fist', 'tong_su', 'B\u00e1t Qu\u00e1i', 'combat/voy-stamp-bat-quai'),
  vd_quyen_bat_quai_yang: makeBespokeStamp('fist', 'tong_su', 'B\u00e1t Qu\u00e1i', 'combat/voy-stamp-bat-quai'),
  vd_quyen_thai_cuc_palm: makeBespokeStamp('fist', 'tuyet_hoc', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-thai-cuc-quyen'),
  vd_but_huyen_hu_slash: makeBespokeStamp('hidden_weapon', 'hou_tian', 'Huy\u1ec1n H\u01b0', 'combat/voy-stamp-huyen-hu'),
  vd_but_ngan_cau_cast: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c0: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c1: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c2: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c3: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c4: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_but_ngan_cau_c5: makeBespokeStamp('hidden_weapon', 'tong_su', 'Ng\u00e2n C\u00e2u', 'combat/voy-stamp-ngan-cau'),
  vd_ytdl_cast: makeBespokeStamp('hidden_weapon', 'tuyet_hoc', '\u1ef6 Thi\u00ean', 'combat/voy-stamp-y-thien'),
}

const CLIMAX_STAMP_OVERRIDES: Readonly<Record<string, OverheadVoYSpec>> = {
  tl_ban_nhuoc_3rd_sky_palm: makeClimaxStamp('fist', 'B\u00e0n Nh\u01b0\u1ee3c', 'combat/voy-stamp-climax-ban-nhuoc'),
  tl_phuc_ma_18_slam: makeClimaxStamp('staff', 'Ph\u1ee5c Ma', 'combat/voy-stamp-climax-phuc-ma-con'),
  vd_thai_cuc_kiem_climax: makeClimaxStamp('sword', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-climax-thai-cuc-kiem'),
  vd_thai_cuc_quyen_climax: makeClimaxStamp('fist', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-climax-thai-cuc-quyen'),
  vd_thai_cuc_climax_diagram: makeClimaxStamp('sword', 'Th\u00e1i C\u1ef1c', 'combat/voy-stamp-climax-thai-cuc'),
  gh_bich_hai_3rd_wave_proj: makeClimaxStamp('flute', 'Tri\u1ec1u Sinh', 'combat/voy-stamp-climax-trieu-sinh'),
  gh_bich_hai_3rd_blossom: makeClimaxStamp('flute', 'Tri\u1ec1u Sinh', 'combat/voy-stamp-climax-trieu-sinh'),
  tl_tam_gioi_detonate: makeClimaxStamp('saber', 'T\u1ecbnh Vi\u00eam', 'combat/voy-stamp-climax-tinh-viem'),
  vd_cv_bac_dau_dai_kiem_giang: makeClimaxStamp('sword', 'B\u1eafc \u0110\u1ea9u', 'combat/voy-stamp-climax-bac-dau'),
  vd_bac_dau_dai_kiem_giang: makeClimaxStamp('sword', 'B\u1eafc \u0110\u1ea9u', 'combat/voy-stamp-climax-bac-dau'),
  vd_that_tinh_lien_chau: makeClimaxStamp('sword', 'B\u1eafc \u0110\u1ea9u', 'combat/voy-stamp-climax-bac-dau'),
  vd_bat_quai_yinyang_burst: makeClimaxStamp('fist', 'L\u01b0\u1ee1ng Nghi', 'combat/voy-stamp-climax-luong-nghi'),
  gh_toai_mach_burst: makeClimaxStamp('hidden_weapon', 'To\u00e1i M\u1ea1ch', 'combat/voy-stamp-climax-toai-mach'),
  vd_but_thiet_hoach_seal: makeClimaxStamp('hidden_weapon', 'Thi\u1ebft Ho\u1ea1ch', 'combat/voy-stamp-climax-thiet-hoach'),
  vd_ytdl_climax_cast: makeClimaxStamp('hidden_weapon', '\u1ef6 Thi\u00ean', 'combat/voy-stamp-climax-y-thien'),
}

const BASIC_OVERHEAD_VOY_FX_IDS: readonly string[] = Array.from(
  new Set(Object.values(BASIC_STAMP_BY_KIND).map((s) => s.fxId)),
)

function resolveKindFromPreset(preset: string, weaponType: string | null): OverheadVoYWeaponKind {
  for (const rule of PRESET_PREFIX_RULES) {
    if (rule.prefixes.some((prefix) => preset.startsWith(prefix))) return rule.kind
  }
  return weaponType ? (WEAPON_FALLBACK_KIND[weaponType] ?? 'fist') : 'fist'
}

export function resolveOverheadWeaponSpec(evt: SkillVfxEvent, equippedWeaponType: string | null): OverheadVoYSpec | null {
  if (evt.vfx3d?.previewLayer === 'impact_only') return null
  if (evt.kind !== 'skill_burst' && evt.kind !== 'projectile') return null
  if (NON_OVERHEAD_EVENT_ID_PREFIXES.some((prefix) => evt.id.startsWith(prefix))) return null
  const preset = evt.vfx3d?.presetId ?? evt.burstKind ?? ''
  if (!preset || preset.endsWith('_hit') || preset.endsWith('_impact') || preset.startsWith('colong_091_')) return null
  if (NON_OVERHEAD_PRESETS.has(preset) || preset.includes('telegraph') || isHostileFallbackBurst(evt)) return null

  const climaxOverride = CLIMAX_STAMP_OVERRIDES[preset]
  if (climaxOverride) {
    if (preset === 'vd_thai_cuc_climax_diagram') {
      const kind: OverheadVoYWeaponKind = evt.element === 'earth' || equippedWeaponType === 'fist' ? 'fist' : 'sword'
      return kind === climaxOverride.kind ? climaxOverride : { ...climaxOverride, kind }
    }
    return climaxOverride
  }
  if (CLIMAX_ONLY_EVENT_ID_PREFIXES.some((prefix) => evt.id.startsWith(prefix))) return null

  const customOverride = SKILL_STAMP_OVERRIDES[preset]
  if (customOverride) return customOverride

  const kind = resolveKindFromPreset(preset, equippedWeaponType)
  return BASIC_STAMP_BY_KIND[kind]
}

export function resolveScaledOverheadTtlSec(baseTtlSec: number, attackSpeed: number | null | undefined): number {
  const hasteScale = typeof attackSpeed === 'number' && Number.isFinite(attackSpeed)
    ? Math.max(1.0, Math.min(2.0, attackSpeed))
    : 1.0
  return Number((baseTtlSec / hasteScale).toFixed(4))
}

export class Ws3dOverheadWeaponVfxController {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private lastHeroWx = 0
  private lastHeroY = 0
  private lastHeroWz = 0
  private currentAttackSpeed = 1
  private activeStampTier: OverheadStampTier | null = null
  private activeStampKind: OverheadVoYWeaponKind | null = null
  private activeStampElapsedSec = 999
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_OverheadWeaponVfx'
    this.root.userData.ws3dHideInReflection = true
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = new Ws3dVfxPixelFlipbookPool(assetBank.getAssetCache(), 10, 'WS3D_OverheadPixelFlipbooks')
    // Eagerly preload only the 6 starter basic stamps on boot; 23 bespoke + 7 climax stamps lazy-load cleanly on first cast.
    this.flipbookPool.preloadIds(BASIC_OVERHEAD_VOY_FX_IDS)
    this.root.add(this.flipbookPool.root)
  }

  public setAttackSpeed(attackSpeed: number | null | undefined): void {
    this.currentAttackSpeed =
      typeof attackSpeed === 'number' && Number.isFinite(attackSpeed)
        ? Math.max(0.6, Math.min(2.0, attackSpeed))
        : 1
  }

  public onSkillEvent(evt: SkillVfxEvent, equippedWeaponType: string | null, attackSpeed?: number | null): boolean {
    if (this.disposed) return false
    const spec = resolveOverheadWeaponSpec(evt, equippedWeaponType)
    if (!spec) return false
    const haste = Math.max(1.0, Math.min(2.0, attackSpeed ?? this.currentAttackSpeed))
    const sameCastClimaxGuardSec = 0.16 / haste
    // Preserve an active climax stamp from being clobbered on the same cast tick by its own regular base stamp,
    // without blocking rapid 2.0x attack-speed follow-up casts or switching to a different weapon/skill.
    if (
      spec.tier !== 'climax' &&
      this.activeStampTier === 'climax' &&
      this.activeStampKind === spec.kind &&
      this.getActiveCount() > 0 &&
      this.activeStampElapsedSec < sameCastClimaxGuardSec
    ) {
      return false
    }
    const effectiveTtlSec = resolveScaledOverheadTtlSec(spec.ttlSec, attackSpeed ?? this.currentAttackSpeed)

    this.activeStampTier = spec.tier
    this.activeStampKind = spec.kind
    this.activeStampElapsedSec = 0
    this.flipbookPool.spawn({
      fxId: spec.fxId,
      wx: this.lastHeroWx,
      wy: this.lastHeroY + spec.baseHeightM,
      wz: this.lastHeroWz,
      widthM: spec.widthM,
      heightM: spec.heightM,
      ttlSec: effectiveTtlSec,
      flipX: spec.flipX,
      orientation: 'billboard',
      opacity: 1,
      hdr: spec.tier === 'climax' ? 1.04 : 0.94,
      renderOrder: 22,
      trackHeroDy: spec.baseHeightM,
      loop: spec.loop,
      replaceAllActive: spec.replaceAllActive,
    })
    return true
  }

  public triggerDrillStamp(
    kind: OverheadVoYWeaponKind,
    heroPos?: { readonly wx: number; readonly wy: number; readonly wz: number },
  ): boolean {
    if (this.disposed) return false
    const spec = BASIC_STAMP_BY_KIND[kind]
    if (!spec) return false
    if (heroPos) {
      this.lastHeroWx = heroPos.wx
      this.lastHeroY = heroPos.wy
      this.lastHeroWz = heroPos.wz
    }
    this.activeStampTier = spec.tier
    this.activeStampKind = spec.kind
    this.activeStampElapsedSec = 0
    this.flipbookPool.spawn({
      fxId: spec.fxId,
      wx: this.lastHeroWx,
      wy: this.lastHeroY + spec.baseHeightM,
      wz: this.lastHeroWz,
      widthM: spec.widthM,
      heightM: spec.heightM,
      ttlSec: spec.ttlSec,
      flipX: spec.flipX,
      orientation: 'billboard',
      opacity: 1,
      hdr: 0.92,
      renderOrder: 22,
      trackHeroDy: spec.baseHeightM,
      loop: false,
      replaceAllActive: true,
    })
    return true
  }

  public update(dtSec: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number): void {
    if (this.disposed) return
    this.lastHeroWx = heroWx
    this.lastHeroY = heroY
    this.lastHeroWz = heroWz
    if (this.flipbookPool.getActiveCount() === 0) {
      this.activeStampTier = null
      this.activeStampKind = null
      this.flipbookPool.syncCameraYaw(camYawRad)
      return
    }
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.activeStampElapsedSec += dt
    this.flipbookPool.update(dt, camYawRad, heroWx, heroY, heroWz)
    if (this.flipbookPool.getActiveCount() === 0) {
      this.activeStampTier = null
      this.activeStampKind = null
    }
  }

  public getActiveCount(): number {
    return this.flipbookPool.getActiveCount()
  }

  public getActiveWeaponCount(): number {
    return this.flipbookPool.getActiveCount()
  }

  public getFlipbookPool(): Ws3dVfxPixelFlipbookPool {
    return this.flipbookPool
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.flipbookPool.dispose()
    this.root.parent?.remove(this.root)
  }
}
