// Zero-GC 3D VFX controller for Vo Dang #2: Luong Nghi Hoa Kinh (Taiji Fist & 8-Station Bagua 64 Palms).
// 1:1 original Co Long / Ha Lac fidelity: HL-Q5 & HL-Q6 frozen-pose skinned Hero BONG afterimages + palm shock cones,
// Ink-Dragon Taiji & Ha Lac Bagua totem, ORIG-6A taunt swirl & burst, and CL-R2 Bagua fist-wind streaks.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dAfterimageActorHandle } from './ws3dRig2dAfterimages'
import type { HeroAfterimageSpawnerFn } from './ws3dSaberAfterimages'
import { WS3D_VFX_MESH_KINDS, type Ws3dVfxAssetBank, type Ws3dVfxMeshKind } from './ws3dVfxAssetBank'
import type { Ws3dVfxPools } from './ws3dVfxPools'
import type { ShaolinVfxDispatchContext } from './ws3dVfxShaolinBursts'
import { applyVoDangMeshOrientation, computeVoDangEnvelopeState, createVoDangLayerMaterial, type VoDangVfxLayerSpec } from './ws3dVfxVoDangRecipes'

const NOOP_RAYCAST = (): void => undefined
const LAYER_POOL_SIZE = 48; const ORB_POOL_SIZE = 8; const LOCKED_BAGUA_TTL_SEC = 2.65
const HERO_GHOST_TINT_HEX = 0xe4eaf4
const HERO_GHOST_PEAK_OPACITY = 0.56
const DU_LONG_GHOST_TIMES_SEC: readonly number[] = [0.09, 0.19, 0.30, 0.41, 0.52, 0.62, 0.73, 0.83, 0.93]
const DU_THAN_GHOST_SPECS: readonly (readonly [number, number, number])[] = [
  [0.01, 0.03, 0.56],
  [0.16, 0.16, 0.26],
  [0.25, 0.25, 0.26],
  [0.37, 0.37, 0.22],
  [0.53, 0.53, 0.22],
]

function resolveAimYawRad(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): number {
  const dx = ctx.endWx - ctx.heroWx; const dz = ctx.endWz - ctx.heroWz
  return Math.hypot(dx, dz) > 0.02 ? Math.atan2(dx, dz) : Math.PI * 0.5 - evt.rotationRad
}

export const VO_DANG_QUYEN_PRESET_LAYERS: Readonly<Record<string, readonly VoDangVfxLayerSpec[]>> = {
  vd_quyen_parry_stance: [
    { kind: 'flat_ground', anchor: 'hero', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_tai_chi_yinyang', colorHex: 0xfff0b5, alpha: 0.45, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 1.8, scaleStart: [0.85, 1, 0.85], scaleEnd: [1.55, 1, 1.55], yOffset: 0.05, delaySec: 0, durationSec: 0.24 },
  ],
  vd_quyen_du_long_counter: [
    { kind: 'flat_ground', anchor: 'origin', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xd8b464, alpha: 0.65, hdr: 0.95, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: 0.65, scaleStart: [0.6, 1, 0.6], scaleEnd: [1.25, 1, 1.25], yOffset: 0.045, delaySec: 0.28, durationSec: 0.24 },
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xd8b464, alpha: 0.68, hdr: 0.95, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: -0.65, scaleStart: [0.65, 1, 0.65], scaleEnd: [1.3, 1, 1.3], yOffset: 0.045, delaySec: 0.61, durationSec: 0.24 },
    { kind: 'billboard', anchor: 'target', localOffset: [-0.36, 0, -0.14], envelope: 'linear', meshId: null, textureId: 'tex_vd_di_hoa_cloud', colorHex: 0xffe89e, alpha: 0.94, hdr: 0.96, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0.45, scaleStart: [1.55, 1.3, 1.55], scaleEnd: [2.75, 2.15, 2.75], yOffset: 1.04, delaySec: 0.89, durationSec: 0.38 },
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xd29c46, alpha: 0.95, hdr: 0.92, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: -0.55, scaleStart: [1.3, 1, 1.3], scaleEnd: [3.25, 1, 3.25], yOffset: 0.05, delaySec: 0.91, durationSec: 0.48 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'shockwave_ring', textureId: 'tex_vd_airflow_ring', colorHex: 0xf6e2a2, alpha: 0.92, hdr: 1.05, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: -2.2, scaleStart: [0.65, 0.45, 0.65], scaleEnd: [1.68, 0.78, 1.68], yOffset: 0.96, delaySec: 0.93, durationSec: 0.26 },
  ],
  vd_quyen_du_than_counter: [
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_slash_daoguang_ribbon', colorHex: 0xffeaa8, alpha: 0.96, hdr: 1.05, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [0.95, 0.95, 1.05], scaleEnd: [1.55, 1.55, 1.85], yOffset: 1.0, delaySec: 0.35, durationSec: 0.18 },
    { kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_vd_airflow_ring', colorHex: 0xf6e0a8, alpha: 0.9, hdr: 1.05, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 1.8, scaleStart: [0.75, 0.75, 0.75], scaleEnd: [1.65, 1.65, 1.65], yOffset: 1.02, delaySec: 0.36, durationSec: 0.16 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_slash_daoguang_ribbon', colorHex: 0xffeaa8, alpha: 0.96, hdr: 1.05, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, tiltDeg: [6, 0, 14], scaleStart: [1.0, 1.0, 1.1], scaleEnd: [1.62, 1.62, 1.92], yOffset: 1.04, delaySec: 0.55, durationSec: 0.18 },
    { kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_vd_airflow_ring', colorHex: 0xf6e0a8, alpha: 0.9, hdr: 1.05, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -1.8, scaleStart: [0.8, 0.8, 0.8], scaleEnd: [1.72, 1.72, 1.72], yOffset: 1.04, delaySec: 0.56, durationSec: 0.16 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'thrust_cone', localOffset: [0, 0, -0.85], textureId: 'tex_vd_luu_van_ribbon', colorHex: 0xebf5ed, alpha: 0.92, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 0, scaleStart: [0.6, 0.52, 1.2], scaleEnd: [0.95, 0.75, 2.2], yOffset: 1.08, delaySec: 0.64, durationSec: 0.16 },
    { kind: 'mesh', anchor: 'target', localOffset: [0, 0, 0.22], envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_slash_daoguang_ribbon', colorHex: 0xffe9a0, alpha: 0.98, hdr: 1.08, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [1.25, 1.25, 1.2], scaleEnd: [2.15, 2.0, 2.45], yOffset: 1.0, delaySec: 0.77, durationSec: 0.26 },
    { kind: 'mesh', anchor: 'target', localOffset: [0, 0, 0.06], envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_vd_di_hoa_cloud', colorHex: 0xffe28c, alpha: 0.9, hdr: 0.96, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 0, scaleStart: [1.4, 1.4, 1.3], scaleEnd: [2.35, 2.15, 2.6], yOffset: 1.0, delaySec: 0.77, durationSec: 0.28 },
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xdca44c, alpha: 0.95, hdr: 0.92, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: -0.75, scaleStart: [1.35, 1, 1.35], scaleEnd: [3.4, 1, 3.4], yOffset: 0.05, delaySec: 0.79, durationSec: 0.4 },
  ],
  // Crisp v3.4 Vo Dang fist/palm kits (1.8-2.4m Hero-anchored cones & sumi-e ink ground accents).
  vd_quyen_mien_palm: [
    { kind: 'mesh', anchor: 'origin', localOffset: [0, 0, 0.55], envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_vd_fluid_wave_lines', colorHex: 0x9edbff, alpha: 0.92, hdr: 0.9, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [1.05, 1.05, 1.05], scaleEnd: [1.65, 1.55, 1.78], yOffset: 1.05, delaySec: 0, durationSec: 0.24 },
    { kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_vd_airflow_ring', colorHex: 0xb4ecff, alpha: 0.8, hdr: 0.92, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 1.6, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.35, 1.35, 1.35], yOffset: 1.06, delaySec: 0.04, durationSec: 0.22 },
  ],
  vd_quyen_bat_quai_palm: [
    { kind: 'mesh', anchor: 'origin', localOffset: [0, 0, 0.55], envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_slash_daoguang_ribbon', colorHex: 0xffe49c, alpha: 0.92, hdr: 0.92, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [1.1, 1.1, 1.12], scaleEnd: [1.72, 1.62, 1.86], yOffset: 1.05, delaySec: 0, durationSec: 0.24 },
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_bagua_8trigram', colorHex: 0xdce8f4, alpha: 0.62, hdr: 0.88, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: 1.4, scaleStart: [0.95, 1, 0.95], scaleEnd: [1.95, 1, 1.95], yOffset: 0.05, delaySec: 0.02, durationSec: 0.34 },
  ],
  vd_bat_quai_yinyang_burst: [
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_tai_chi_yinyang', colorHex: 0xe6eef6, alpha: 0.82, hdr: 0.85, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 2.2, scaleStart: [1.1, 1, 1.1], scaleEnd: [2.4, 1, 2.4], yOffset: 0.05, delaySec: 0, durationSec: 0.44 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'shockwave_ring', textureId: 'tex_vd_airflow_ring', colorHex: 0xffe8a6, alpha: 0.78, hdr: 0.95, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -1.8, scaleStart: [0.55, 0.4, 0.55], scaleEnd: [1.22, 0.65, 1.22], yOffset: 0.96, delaySec: 0, durationSec: 0.28 },
  ],
  vd_quyen_thai_cuc_palm: [
    { kind: 'mesh', anchor: 'origin', localOffset: [0, 0, 0.55], envelope: 'linear', meshId: 'palm_shock_cone', textureId: 'tex_vd_luu_van_ribbon', colorHex: 0xd8e4ee, alpha: 0.88, hdr: 0.85, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [1.12, 1.12, 1.15], scaleEnd: [1.78, 1.68, 1.92], yOffset: 1.05, delaySec: 0, durationSec: 0.26 },
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_tho_taiji_ink', colorHex: 0xcfdbe6, alpha: 0.68, hdr: 0.82, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 1.5, scaleStart: [1.0, 1, 1.0], scaleEnd: [2.25, 1, 2.25], yOffset: 0.05, delaySec: 0.02, durationSec: 0.36 },
  ],
  vd_quyen_di_hoa_swirl: [
    { kind: 'flat_ground', anchor: 'hero', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_di_hoa_vortex', colorHex: 0xffffff, alpha: 0.98, hdr: 1.12, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 3.4, scaleStart: [3.6, 1, 3.6], scaleEnd: [6.2, 1, 6.2], yOffset: 0.055, delaySec: 0, durationSec: 1.06 },
    { kind: 'flat_ground', anchor: 'hero', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_di_hoa_vortex', colorHex: 0xffe496, alpha: 0.88, hdr: 1.18, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 4.8, startYawRad: 1.15, scaleStart: [1.9, 1, 1.9], scaleEnd: [3.95, 1, 3.95], yOffset: 0.065, delaySec: 0.04, durationSec: 1.02 },
    { kind: 'billboard', anchor: 'hero', envelope: 'linear', meshId: null, textureId: 'tex_util_radial_glow', colorHex: 0xffe89c, alpha: 0.95, hdr: 1.45, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 1.2, scaleStart: [0.45, 0.45, 0.45], scaleEnd: [1.55, 1.55, 1.55], yOffset: 1.12, delaySec: 0.42, durationSec: 0.62 },
  ],
  vd_quyen_di_hoa_taunt: [
    { kind: 'mesh', anchor: 'hero', envelope: 'linear', meshId: 'shield_dome', textureId: 'tex_vd_di_hoa_cloud', colorHex: 0xffe594, alpha: 1.55, hdr: 1.18, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 0.8, scaleStart: [1.55, 1.05, 1.55], scaleEnd: [2.55, 1.65, 2.55], yOffset: 0.06, delaySec: 1.08, durationSec: 0.64 },
    { kind: 'billboard', anchor: 'hero', envelope: 'linear', meshId: null, textureId: 'tex_vd_di_hoa_cloud', colorHex: 0xffe89e, alpha: 1.45, hdr: 1.16, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -0.35, scaleStart: [2.2, 1.6, 2.2], scaleEnd: [3.6, 2.45, 3.6], yOffset: 0.94, delaySec: 1.08, durationSec: 0.58 },
    { kind: 'mesh', anchor: 'hero', envelope: 'linear', meshId: 'vortex_pillar', textureId: 'tex_vd_di_hoa_rays', uvTile: [2, 1], colorHex: 0xffe89c, alpha: 1.45, hdr: 1.38, blendMode: 'alpha', renderOrder: 27, rotSpeedRad: 0.35, scaleStart: [1.05, 1.25, 1.05], scaleEnd: [1.75, 2.05, 1.75], yOffset: 0.08, delaySec: 1.08, durationSec: 0.64 },
    { kind: 'mesh', anchor: 'hero', envelope: 'linear', meshId: 'cyclone_cone_shell', textureId: 'tex_vd_di_hoa_rays', uvTile: [3, 1], colorHex: 0xffd670, alpha: 1.40, hdr: 1.28, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -0.28, scaleStart: [1.45, 4.8, 1.45], scaleEnd: [2.55, 9.2, 2.55], yOffset: 0.12, delaySec: 1.10, durationSec: 0.66 },
    { kind: 'flat_ground', anchor: 'hero', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xdca44c, alpha: 1.40, hdr: 1.0, blendMode: 'alpha', renderOrder: 24, rotSpeedRad: -0.9, scaleStart: [1.8, 1, 1.8], scaleEnd: [4.2, 1, 4.2], yOffset: 0.05, delaySec: 1.10, durationSec: 0.82 },
    { kind: 'mesh', anchor: 'hero', envelope: 'linear', meshId: 'vortex_pillar', textureId: 'tex_nm_ember_sparks', uvTile: [2, 2], uvScroll: [0.1, -0.85], colorHex: 0xffdf80, alpha: 1.25, hdr: 1.35, blendMode: 'alpha', renderOrder: 27, rotSpeedRad: 0.9, scaleStart: [1.2, 0.7, 1.2], scaleEnd: [2.4, 1.45, 2.4], yOffset: 0.35, delaySec: 1.24, durationSec: 0.66 },
  ],
  vd_quyen_stamp_yin: [{ kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_taiji_half_yin', colorHex: 0xf0ebd8, alpha: 0.55, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 1.2, scaleStart: [0.85, 1, 0.85], scaleEnd: [1.65, 1, 1.65], yOffset: 0.05, delaySec: 0, durationSec: 0.32 }],
  vd_quyen_stamp_yang: [{ kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_taiji_half_yang', colorHex: 0xffe89e, alpha: 0.55, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: -1.2, scaleStart: [0.85, 1, 0.85], scaleEnd: [1.65, 1, 1.65], yOffset: 0.05, delaySec: 0, durationSec: 0.32 }],
  vd_quyen_am_duong_nhat_no: [
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_tai_chi_yinyang', colorHex: 0xfff2c2, alpha: 0.88, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 2.4, scaleStart: [1.1, 1, 1.1], scaleEnd: [2.3, 1, 2.3], yOffset: 0.05, delaySec: 0, durationSec: 0.48 },
  ],
  vd_quyen_bagua_8station_open: [],
  vd_quyen_bagua_8quai_open: [],
  vd_quyen_bagua_station_flash: [
    { kind: 'mesh', anchor: 'origin', envelope: 'linear', meshId: 'thrust_cone', textureId: 'tex_thrust_wind_cut', colorHex: 0xfff0b5, alpha: 0.9, hdr: 1.08, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, scaleStart: [0.68, 0.58, 1.15], scaleEnd: [1.12, 0.92, 2.35], yOffset: 1.02, delaySec: 0, durationSec: 0.24 },
    { kind: 'mesh', anchor: 'origin', envelope: 'linear', meshId: 'thrust_cone', textureId: 'tex_vd_airflow_ring', colorHex: 0xfff5cc, alpha: 0.86, hdr: 1.1, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 4.5, scaleStart: [0.55, 0.55, 0.95], scaleEnd: [0.98, 0.98, 2.05], yOffset: 1.04, delaySec: 0.02, durationSec: 0.22 },
    { kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_hit_spark_cross', colorHex: 0xfff5cc, alpha: 0.9, hdr: 1.18, blendMode: 'alpha', renderOrder: 27, rotSpeedRad: 1.2, scaleStart: [0.85, 0.85, 0.85], scaleEnd: [1.75, 1.75, 1.75], yOffset: 1.05, delaySec: 0.03, durationSec: 0.2 },
  ],
  vd_quyen_bagua_64_finisher: [
    { kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_vd_bagua_8trigram', colorHex: 0xe6c473, alpha: 0.62, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 2.2, scaleStart: [2.2, 1, 2.2], scaleEnd: [3.85, 1, 3.85], yOffset: 0.05, delaySec: 0, durationSec: 0.58 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'fluid_shock_disc', textureId: 'tex_vd_airflow_ring', colorHex: 0xfff5cc, alpha: 0.88, hdr: 1.12, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 2.4, scaleStart: [1.1, 1, 1.1], scaleEnd: [3.6, 1, 3.6], yOffset: 0.08, delaySec: 0, durationSec: 0.48 },
    { kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'shockwave_ring', textureId: 'tex_vd_airflow_ring', colorHex: 0xfff0b5, alpha: 0.82, hdr: 1.08, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -2.8, scaleStart: [0.9, 0.55, 0.9], scaleEnd: [2.8, 0.85, 2.8], yOffset: 0.96, delaySec: 0, durationSec: 0.36 },
  ],
}

const QUYEN_IMPULSES: Readonly<Record<string, { readonly hs: number; readonly sh: number; readonly hex: number; readonly rad: number }>> = {
  vd_quyen_parry_stance: { hs: 0, sh: 0.8, hex: 0xfff0b5, rad: 3.0 },
  vd_quyen_du_long_counter: { hs: 20, sh: 2.6, hex: 0xfff0b5, rad: 4.2 },
  vd_quyen_du_than_counter: { hs: 30, sh: 3.8, hex: 0xfff3c4, rad: 4.8 },
  vd_quyen_mien_palm: { hs: 10, sh: 1.2, hex: 0x9edbff, rad: 3.0 },
  vd_quyen_bat_quai_palm: { hs: 12, sh: 1.5, hex: 0xffe49c, rad: 3.2 },
  vd_bat_quai_yinyang_burst: { hs: 20, sh: 2.6, hex: 0xe6eef6, rad: 4.0 },
  vd_quyen_thai_cuc_palm: { hs: 14, sh: 1.8, hex: 0xd8e4ee, rad: 3.4 },
  vd_quyen_di_hoa_swirl: { hs: 0, sh: 0.8, hex: 0xe8be68, rad: 3.8 },
  vd_quyen_di_hoa_taunt: { hs: 16, sh: 2.2, hex: 0xffe89e, rad: 4.6 },
  vd_quyen_stamp_yin: { hs: 6, sh: 0.8, hex: 0xf0ebd8, rad: 2.8 },
  vd_quyen_stamp_yang: { hs: 6, sh: 0.8, hex: 0xffe89e, rad: 2.8 },
  vd_quyen_am_duong_nhat_no: { hs: 36, sh: 4.8, hex: 0xfff2c2, rad: 5.2 },
  vd_quyen_bagua_8station_open: { hs: 14, sh: 2.0, hex: 0xe6c473, rad: 5.2 },
  vd_quyen_bagua_8quai_open: { hs: 14, sh: 2.0, hex: 0xe6c473, rad: 5.2 },
  vd_quyen_bagua_station_flash: { hs: 8, sh: 1.4, hex: 0xfff0b5, rad: 3.6 },
  vd_quyen_bagua_64_finisher: { hs: 48, sh: 6.2, hex: 0xfff5cc, rad: 6.6 },
}

interface QuyenLayerSlot {
  readonly mesh: THREE.Mesh
  readonly normalMaterial: THREE.ShaderMaterial
  readonly additiveMaterial: THREE.ShaderMaterial
  material: THREE.ShaderMaterial
  active: boolean; spec: VoDangVfxLayerSpec | null; delaySec: number; elapsedSec: number; durationSec: number
  ox: number; oy: number; oz: number; tx: number; ty: number; tz: number; yawRad: number
}
interface ReturnSpiritOrb { readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial; active: boolean; elapsedSec: number; sx: number; sy: number; sz: number }
interface HeroGhostClone {
  readonly handle: Ws3dAfterimageActorHandle | null; readonly fallbackMesh: THREE.Mesh | null; readonly fallbackMat: THREE.MeshBasicMaterial | null
  readonly delaySec: number; readonly durationSec: number; readonly poseOffsetSec: number; readonly freezePose: boolean
  elapsedSec: number; started: boolean
}

export class Ws3dVoDangQuyenVfxController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank; private readonly pools: Ws3dVfxPools
  private readonly billboardGeo = new THREE.PlaneGeometry(1, 1); private readonly flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI * 0.5)
  private readonly orbGeo = new THREE.SphereGeometry(0.14, 10, 8); private readonly ghostFallbackGeo = new THREE.CylinderGeometry(0.26, 0.34, 1.72, 10).translate(0, 0.88, 0)
  private readonly slotPool: QuyenLayerSlot[] = []; private readonly orbPool: ReturnSpiritOrb[] = []; private readonly activeGhosts: HeroGhostClone[] = []
  private readonly dotGroup = new THREE.Group(); private readonly dotBaguaMat: THREE.MeshBasicMaterial; private readonly dotTaijiMat: THREE.MeshBasicMaterial
  private readonly dotBaguaMesh: THREE.Mesh; private readonly dotTaijiMesh: THREE.Mesh
  private readonly lockedGroup = new THREE.Group(); private readonly lockedBaguaMat: THREE.MeshBasicMaterial; private readonly lockedTaijiMat: THREE.MeshBasicMaterial
  private readonly lockedBaguaMesh: THREE.Mesh; private readonly lockedTaijiMesh: THREE.Mesh
  private afterimageSpawner: HeroAfterimageSpawnerFn | null = null
  private dotFade01 = 0; private lockedRemainingSec = 0; private clockSec = 0; private slotCursor = 0; private orbCursor = 0; private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_VoDangQuyenVfx'; this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank; this.pools = pools; const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < LAYER_POOL_SIZE; i += 1) {
      const normalMaterial = createVoDangLayerMaterial(fallback, THREE.NormalBlending)
      const additiveMaterial = createVoDangLayerMaterial(fallback, THREE.AdditiveBlending)
      const mesh = new THREE.Mesh(this.billboardGeo, normalMaterial)
      mesh.visible = false; mesh.renderOrder = 25; mesh.frustumCulled = false; mesh.raycast = NOOP_RAYCAST
      this.slotPool.push({ mesh, normalMaterial, additiveMaterial, material: normalMaterial, active: false, spec: null, delaySec: 0, elapsedSec: 0, durationSec: 0.4, ox: 0, oy: 0, oz: 0, tx: 0, ty: 0, tz: 0, yawRad: 0 })
      this.root.add(mesh)
    }
    for (let i = 0; i < ORB_POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe89e, transparent: true, opacity: 0, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false })
      const mesh = new THREE.Mesh(this.orbGeo, mat); mesh.visible = false; mesh.renderOrder = 26; mesh.raycast = NOOP_RAYCAST
      this.orbPool.push({ mesh, mat, active: false, elapsedSec: 0, sx: 0, sy: 0, sz: 0 }); this.root.add(mesh)
    }
    const mkDisc = (color: number, order: number, scale: number): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } => {
      const mat = new THREE.MeshBasicMaterial({ map: fallback, color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.NormalBlending, toneMapped: false })
      const mesh = new THREE.Mesh(this.flatGeo, mat); mesh.scale.set(scale, 1, scale); mesh.renderOrder = order; mesh.raycast = NOOP_RAYCAST
      return { mesh, mat }
    }
    const dB = mkDisc(0xeec868, 24, 3.05); const dT = mkDisc(0xfff2c6, 25, 1.95)
    this.dotBaguaMesh = dB.mesh; this.dotBaguaMat = dB.mat; this.dotTaijiMesh = dT.mesh; this.dotTaijiMat = dT.mat
    this.dotTaijiMesh.position.y = 0.005; this.dotGroup.visible = false; this.dotGroup.add(dB.mesh, dT.mesh); this.root.add(this.dotGroup)

    const lB = mkDisc(0xe6c473, 24, 3.75); const lT = mkDisc(0xfff0b5, 25, 1.95)
    this.lockedBaguaMesh = lB.mesh; this.lockedBaguaMat = lB.mat; this.lockedTaijiMesh = lT.mesh; this.lockedTaijiMat = lT.mat
    this.lockedTaijiMesh.position.y = 0.006; this.lockedGroup.visible = false; this.lockedGroup.add(lB.mesh, lT.mesh); this.root.add(this.lockedGroup)
  }

  public setHeroAfterimageSpawner(fn: HeroAfterimageSpawnerFn | null): void { this.afterimageSpawner = fn }

  public handleEvent(evt: SkillVfxEvent, ctx: ShaolinVfxDispatchContext): boolean {
    const presetId = evt.vfx3d?.presetId ?? evt.burstKind
    const layers = presetId ? VO_DANG_QUYEN_PRESET_LAYERS[presetId] : undefined
    if (!presetId || !layers) return false
    const aimYaw = resolveAimYawRad(evt, ctx)
    if (presetId === 'vd_quyen_du_than_counter') {
      this.dispatchDuThanCounter(layers, ctx, aimYaw)
    } else {
      for (const spec of layers) this.spawnSlot(spec, ctx, aimYaw)
    }
    if (presetId === 'vd_quyen_du_long_counter') {
      this.spawnDuLongAfterimages(ctx, aimYaw)
    } else if (presetId === 'vd_quyen_stamp_yin' || presetId === 'vd_quyen_stamp_yang') {
      this.spawnReturnOrb(ctx.endWx, ctx.endY + 1.05, ctx.endWz, presetId === 'vd_quyen_stamp_yin' ? 0xf0ebd8 : 0xffe89e)
    } else if (presetId === 'vd_quyen_bagua_8station_open' || presetId === 'vd_quyen_bagua_8quai_open') {
      this.lockedGroup.position.set(ctx.endWx, ctx.endY + 0.045, ctx.endWz); this.lockedGroup.visible = true; this.lockedRemainingSec = LOCKED_BAGUA_TTL_SEC
    } else if (presetId === 'vd_quyen_bagua_station_flash') {
      this.spawnHeroAfterimage('skill_vd_da_ty_station', 0xfff0b5, ctx.heroWx, ctx.heroY, ctx.heroWz, aimYaw, 0, 0.3, 0.04)
    } else if (presetId === 'vd_quyen_bagua_64_finisher') {
      this.lockedRemainingSec = Math.min(this.lockedRemainingSec, 0.25)
    }
    const imp = QUYEN_IMPULSES[presetId]
    if (imp) {
      this.pools.spawnImpactLight(ctx.endWx, ctx.endY, ctx.endWz, imp.hex, imp.rad, 1.45, ctx.nightFactor)
      if (imp.hs > 0 || imp.sh > 0) ctx.onImpulse(imp.hs, imp.sh)
    }
    return true
  }

  private spawnDuLongAfterimages(ctx: ShaolinVfxDispatchContext, aimYaw: number): void {
    // 9 frozen-pose translucent Hero afterimage snapshots anchored at front origin along 1.50s Bagua step.
    for (const t of DU_LONG_GHOST_TIMES_SEC) {
      this.spawnHeroAfterimage('attack_vd_du_long_counter', HERO_GHOST_TINT_HEX, ctx.heroWx, ctx.heroY, ctx.heroWz, aimYaw, t, 0.26, t, true)
    }
  }

  private dispatchDuThanCounter(layers: readonly VoDangVfxLayerSpec[], ctx: ShaolinVfxDispatchContext, aimYaw: number): void {
    // 5 frozen-pose translucent Hero afterimages (BONG #1 crouched at front origin for 0.56s while Hero strikes behind Target in 1.48s).
    for (const [delaySec, poseOffsetSec, durationSec] of DU_THAN_GHOST_SPECS) {
      this.spawnHeroAfterimage('attack_vd_du_than_counter', HERO_GHOST_TINT_HEX, ctx.heroWx, ctx.heroY, ctx.heroWz, aimYaw, delaySec, durationSec, poseOffsetSec, true)
    }
    const reverseAimYaw = aimYaw + Math.PI
    for (const spec of layers) this.spawnSlot(spec, ctx, reverseAimYaw)
  }

  private spawnSlot(spec: VoDangVfxLayerSpec, ctx: ShaolinVfxDispatchContext, yawRad: number): void {
    const s = this.slotPool.find((x) => !x.active) ?? this.slotPool[this.slotCursor++ % this.slotPool.length]!
    s.active = true; s.spec = spec; s.delaySec = spec.delaySec; s.elapsedSec = 0; s.durationSec = Math.max(0.1, spec.durationSec)
    s.ox = ctx.heroWx; s.oy = ctx.heroY; s.oz = ctx.heroWz; s.tx = ctx.endWx; s.ty = ctx.endY; s.tz = ctx.endWz; s.yawRad = yawRad
    s.mesh.geometry = this.resolveGeo(spec); s.mesh.renderOrder = spec.renderOrder; s.mesh.visible = false
    const nextMat = spec.blendMode === 'additive' ? s.additiveMaterial : s.normalMaterial
    if (s.material !== nextMat) { s.material = nextMat; s.mesh.material = nextMat }
    const u = s.material.uniforms
    ;(u.uUvTile!.value as THREE.Vector2).set(spec.uvTile?.[0] ?? 1, spec.uvTile?.[1] ?? 1)
    ;(u.uUvScroll!.value as THREE.Vector2).set(spec.uvScroll?.[0] ?? 0, spec.uvScroll?.[1] ?? 0)
    ;(u.uColor!.value as THREE.Color).setHex(spec.colorHex).multiplyScalar(spec.hdr)
    u.uCrescentMode!.value = 0; u.uRibbonFeatherMode!.value = 0; u.uDissolveMode!.value = 0; u.uAlpha!.value = 0
  }

  private resolveGeo(spec: VoDangVfxLayerSpec): THREE.BufferGeometry {
    if (spec.kind === 'flat_ground') return this.flatGeo
    if (!spec.meshId) return this.billboardGeo
    if ((WS3D_VFX_MESH_KINDS as readonly string[]).includes(spec.meshId)) return this.assetBank.getMeshGeometry(spec.meshId as Ws3dVfxMeshKind)
    return this.assetBank.getCustomMeshGeometry(spec.meshId)
  }

  private spawnReturnOrb(sx: number, sy: number, sz: number, colorHex: number): void {
    const o = this.orbPool.find((x) => !x.active) ?? this.orbPool[this.orbCursor++ % this.orbPool.length]!
    o.active = true; o.elapsedSec = 0; o.sx = sx; o.sy = sy; o.sz = sz
    o.mat.color.setHex(colorHex); o.mat.opacity = 0.85; o.mesh.position.set(sx, sy, sz); o.mesh.visible = true
  }

  public spawnHeroAfterimage(
    clipName: string, tintHex: number, wx: number, wy: number, wz: number,
    yawRad: number, delaySec = 0, durationSec = 0.6, poseOffsetSec = 0, freezePose = false,
  ): void {
    const handle = this.afterimageSpawner?.(clipName, tintHex) ?? null
    let fallbackMesh: THREE.Mesh | null = null; let fallbackMat: THREE.MeshBasicMaterial | null = null
    const visibleNow = delaySec <= 1e-6
    if (handle) {
      handle.root.position.set(wx, wy, wz); handle.root.rotation.set(0, yawRad, 0); handle.root.visible = visibleNow
      if (visibleNow) handle.update(poseOffsetSec, HERO_GHOST_PEAK_OPACITY)
      this.root.add(handle.root)
    } else {
      fallbackMat = new THREE.MeshBasicMaterial({ color: tintHex, transparent: true, opacity: visibleNow ? HERO_GHOST_PEAK_OPACITY : 0, depthWrite: false, blending: THREE.NormalBlending, toneMapped: false })
      fallbackMesh = new THREE.Mesh(this.ghostFallbackGeo, fallbackMat)
      fallbackMesh.position.set(wx, wy, wz); fallbackMesh.rotation.set(0, yawRad, 0); fallbackMesh.visible = visibleNow
      fallbackMesh.renderOrder = 24; fallbackMesh.raycast = NOOP_RAYCAST
      this.root.add(fallbackMesh)
    }
    this.activeGhosts.push({
      handle, fallbackMesh, fallbackMat, delaySec, durationSec: Math.max(0.12, durationSec),
      poseOffsetSec, freezePose, elapsedSec: 0, started: visibleNow,
    })
  }

  public update(
    dtSec: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number,
    groundAuraKind: string | null | undefined, alive = true, activeAnimClip?: string | null,
  ): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec)); this.clockSec += dt
    const suppressDotRing = activeAnimClip === 'attack_vd_du_long_counter'
      || activeAnimClip === 'attack_vd_du_than_counter'
      || activeAnimClip === 'skill_vd_di_hoa_taunt'
    this.stepDotAura(dt, heroWx, heroY, heroWz, alive && !suppressDotRing && groundAuraKind === 'luong_nghi_dot_ring')
    this.stepLockedBagua(dt); this.stepReturnOrbs(dt, heroWx, heroY + 1.08, heroWz); this.stepGhosts(dt, camYawRad)
    for (const s of this.slotPool) if (s.active && s.spec) this.stepSlot(s, dt, heroWx, heroY, heroWz, camYawRad)
  }

  private stepDotAura(dt: number, hx: number, hy: number, hz: number, active: boolean): void {
    this.dotFade01 = active ? Math.min(1, this.dotFade01 + dt * 5.0) : Math.max(0, this.dotFade01 - dt * 5.0)
    this.dotGroup.visible = this.dotFade01 > 0.01
    if (!this.dotGroup.visible) return
    this.dotGroup.position.set(hx, hy + 0.04, hz)
    const baguaTex = this.assetBank.getTexture('tex_vd_bagua_8trigram').texture; const taijiTex = this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture
    swapWs3dMaterialMap(this.dotBaguaMat, baguaTex)
    swapWs3dMaterialMap(this.dotTaijiMat, taijiTex)
    this.dotBaguaMesh.rotation.y = this.clockSec * 0.58; this.dotTaijiMesh.rotation.y = -this.clockSec * 0.82
    this.dotBaguaMat.opacity = this.dotFade01 * 0.62; this.dotTaijiMat.opacity = this.dotFade01 * 0.58
  }

  private stepLockedBagua(dt: number): void {
    if (this.lockedRemainingSec <= 0) { this.lockedGroup.visible = false; return }
    this.lockedRemainingSec = Math.max(0, this.lockedRemainingSec - dt)
    const baguaTex = this.assetBank.getTexture('tex_vd_bagua_8trigram').texture; const taijiTex = this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture
    swapWs3dMaterialMap(this.lockedBaguaMat, baguaTex)
    swapWs3dMaterialMap(this.lockedTaijiMat, taijiTex)
    const fade = this.lockedRemainingSec < 0.3 ? this.lockedRemainingSec / 0.3 : 1
    this.lockedBaguaMesh.rotation.y = this.clockSec * 0.42; this.lockedTaijiMesh.rotation.y = -this.clockSec * 1.15
    this.lockedBaguaMat.opacity = 0.55 * fade; this.lockedTaijiMat.opacity = 0.44 * fade; this.lockedGroup.visible = fade > 0.01
  }

  private stepReturnOrbs(dt: number, hx: number, hy: number, hz: number): void {
    for (const o of this.orbPool) {
      if (!o.active) continue
      o.elapsedSec += dt; const u = Math.min(1, o.elapsedSec / 0.34)
      if (u >= 1) { o.active = false; o.mesh.visible = false; continue }
      const ease = u * u * (3 - 2 * u)
      o.mesh.position.set(o.sx + (hx - o.sx) * ease, o.sy + (hy - o.sy) * ease + Math.sin(u * Math.PI) * 0.45, o.sz + (hz - o.sz) * ease)
      o.mat.opacity = 0.85 * (1 - u * 0.35)
    }
  }

  private stepGhosts(dt: number, camYawRad?: number): void {
    for (let i = this.activeGhosts.length - 1; i >= 0; i -= 1) {
      const g = this.activeGhosts[i]!; g.elapsedSec += dt
      if (g.elapsedSec < g.delaySec) continue
      const u = (g.elapsedSec - g.delaySec) / g.durationSec
      if (u >= 1) { g.handle?.dispose(); g.fallbackMesh?.parent?.remove(g.fallbackMesh); g.fallbackMat?.dispose(); this.activeGhosts.splice(i, 1); continue }
      const op = HERO_GHOST_PEAK_OPACITY * (1 - u * u)
      if (!g.started) {
        g.started = true
        if (g.handle) { g.handle.root.visible = op > 0.02; g.handle.update(g.poseOffsetSec, op, camYawRad) }
        else if (g.fallbackMat && g.fallbackMesh) { g.fallbackMat.opacity = op; g.fallbackMesh.visible = op > 0.02 }
        continue
      }
      if (g.handle) { g.handle.root.visible = op > 0.02; g.handle.update(g.freezePose ? 0 : dt * 0.25, op, camYawRad) }
      else if (g.fallbackMat && g.fallbackMesh) { g.fallbackMat.opacity = op; g.fallbackMesh.visible = op > 0.02 }
    }
  }

  private stepSlot(s: QuyenLayerSlot, dt: number, hx: number, hy: number, hz: number, camYawRad: number): void {
    const spec = s.spec!
    if (s.delaySec > 1e-6) { s.delaySec -= dt; s.mesh.visible = false; if (s.delaySec > 1e-6) return }
    s.elapsedSec += dt; const t = Math.min(1, s.elapsedSec / s.durationSec)
    if (t >= 1) { s.active = false; s.mesh.visible = false; return }
    const env = computeVoDangEnvelopeState(spec, s.elapsedSec, s.durationSec)
    const bx = spec.anchor === 'hero' ? hx : spec.anchor === 'origin' ? s.ox : s.tx
    const by = spec.anchor === 'hero' ? hy : spec.anchor === 'origin' ? s.oy : s.ty
    const bz = spec.anchor === 'hero' ? hz : spec.anchor === 'origin' ? s.oz : s.tz
    const aimYaw = spec.anchor === 'origin' && Math.hypot(s.tx - s.ox, s.tz - s.oz) > 0.05 ? Math.atan2(s.tx - s.ox, s.tz - s.oz) : s.yawRad
    const loc = spec.localOffset; const sinY = Math.sin(aimYaw); const cosY = Math.cos(aimYaw)
    const lx = loc ? loc[0] * cosY + loc[2] * sinY : 0; const ly = loc ? loc[1] : 0; const lz = loc ? -loc[0] * sinY + loc[2] * cosY : 0
    s.mesh.position.set(bx + lx, by + spec.yOffset + ly, bz + lz)
    s.mesh.scale.set(env.scaleX, env.scaleY, env.scaleZ)
    if (spec.kind === 'flat_ground') s.mesh.rotation.set(0, (spec.startYawRad ?? 0) + s.elapsedSec * spec.rotSpeedRad, 0)
    else if (spec.kind === 'billboard') s.mesh.rotation.set(0, camYawRad, s.elapsedSec * spec.rotSpeedRad)
    else applyVoDangMeshOrientation(s.mesh, spec, aimYaw, s.elapsedSec, t)
    s.material.uniforms.uMap!.value = this.assetBank.getTexture(spec.textureId).texture
    s.material.uniforms.uAlpha!.value = env.alpha01; s.material.uniforms.uTime!.value = s.elapsedSec; s.mesh.visible = env.alpha01 > 0.008
  }

  public isLuongNghiDotRingVisible(): boolean { return this.dotGroup.visible }
  public isLockedBaguaVisible(): boolean { return this.lockedGroup.visible }
  public getLockedBaguaScale(): number { return this.lockedBaguaMesh.scale.x }
  public getActiveGhostCount(): number { return this.activeGhosts.length }
  public getActiveSlots(): ReadonlyArray<{ readonly spec: VoDangVfxLayerSpec; readonly mesh: THREE.Mesh; readonly yawRad: number; readonly delaySec: number; readonly elapsedSec: number }> {
    return this.slotPool.filter((s): s is QuyenLayerSlot & { readonly spec: VoDangVfxLayerSpec } => s.active && s.spec !== null)
  }
  public getActiveCount(): number {
    let c = (this.dotGroup.visible ? 2 : 0) + (this.lockedGroup.visible ? 2 : 0) + this.activeGhosts.length
    for (const s of this.slotPool) if (s.active && s.mesh.visible) c += 1
    for (const o of this.orbPool) if (o.active && o.mesh.visible) c += 1
    return c
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const g of this.activeGhosts) { g.handle?.dispose(); g.fallbackMesh?.parent?.remove(g.fallbackMesh); g.fallbackMat?.dispose() }
    this.activeGhosts.length = 0
    for (const s of this.slotPool) { s.normalMaterial.dispose(); s.additiveMaterial.dispose() }
    for (const o of this.orbPool) o.mat.dispose()
    this.dotBaguaMat.dispose(); this.dotTaijiMat.dispose(); this.lockedBaguaMat.dispose(); this.lockedTaijiMat.dispose()
    this.billboardGeo.dispose(); this.flatGeo.dispose(); this.orbGeo.dispose(); this.ghostFallbackGeo.dispose()
    this.slotPool.length = 0; this.orbPool.length = 0; this.root.parent?.remove(this.root)
  }
}
