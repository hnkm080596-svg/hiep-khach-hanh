// Shaolin Imperial Gold VFX shader and preset recipes for Vi Da Phuc Ma Con (#669/#670).
// Built exclusively on authentic 006/009/005+010/011 Co Long meshes & textures (zero recycled La Han assets,
// zero falling rocks on 005, zero giant staff/fissures on 011), tinted to Shaolin Buddha Gold + Deep Temple Bronze.

export const SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC = 0.75
export const SHAOLIN_LAC_TINH_LAND_DELAY_SEC = 1.417

export const VIDA_CO_LONG_VFX_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const VIDA_CO_LONG_VFX_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uNoiseMap;
uniform float uNoiseMode;
uniform vec2 uUvTile;
uniform vec2 uNoiseTile;
uniform vec2 uUvScroll;
uniform vec2 uSubUvRepeat;
uniform vec2 uSubUvOffset;
uniform vec3 uColor;
uniform float uAlpha;
uniform float uDissolve;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 mainUv = (vUv * uUvTile + uUvScroll * uTime) * uSubUvRepeat + uSubUvOffset;
  vec4 tex = texture2D(uMap, mainUv);
  float baseMask = clamp(tex.a * 1.85, 0.0, 1.0);
  float secondMask = 1.0;
  if (uNoiseMode > 0.5) {
    vec4 n = texture2D(uNoiseMap, vUv * uNoiseTile + uUvScroll * uTime * 0.75);
    secondMask = uNoiseMode > 1.5
      ? clamp(n.a * 1.5, 0.0, 1.0)
      : mix(1.0, smoothstep(uDissolve, uDissolve + 0.28, n.r), clamp(uDissolve * 3.2, 0.0, 1.0));
  }
  float alpha = clamp(baseMask * secondMask * uAlpha, 0.0, 1.0);
  if (alpha < 0.008) discard;
  vec3 rgb = uColor * mix(vec3(1.0), tex.rgb, 0.45);
  gl_FragColor = vec4(rgb, alpha);
}`

export type VidaLayerKind = 'mesh' | 'billboard' | 'orbit_billboards'
export type VidaAnchorKind = 'hero' | 'takeoff' | 'target' | 'landing_ground'

export interface VidaVfxLayerSpec {
  readonly kind: VidaLayerKind
  readonly anchor: VidaAnchorKind
  readonly meshId: string | null
  readonly textureId: string
  readonly noiseTextureId?: string
  readonly subuv?: readonly [number, number]
  readonly uvTile?: readonly [number, number]
  readonly noiseTile?: readonly [number, number]
  readonly colorHex: number
  readonly alpha: number
  readonly hdr: number
  readonly blendMode: 'alpha' | 'additive'
  readonly uvScroll?: readonly [number, number]
  readonly rotSpeedRad: number
  readonly startYawRad?: number
  readonly tiltDeg?: readonly [number, number, number]
  readonly scaleStart: readonly [number, number, number]
  readonly scaleEnd: readonly [number, number, number]
  readonly yOffset: number
  readonly delaySec: number
  readonly durationSec: number
  readonly orbitCount?: number
  readonly orbitRadiusM?: number
}

export interface VidaPresetImpulseSpec {
  readonly delaySec: number
  readonly hitstopMs: number
  readonly shakePx: number
  readonly lightHex: number
  readonly lightRadiusM: number
  readonly lightIntensity: number
}

// Shaolin Buddha Gold + Deep Temple Bronze calligraphy ring pair (NormalBlending for razor-sharp contrast).
function buildGoldBronzePair(
  delaySec: number, durationSec: number, rotSpeedRad: number, yaw: number,
  tiltDeg: readonly [number, number, number], s0: number, sy: number, s1: number, yOffset: number,
  goldAlpha = 0.9, bronzeAlpha = 0.78,
): readonly VidaVfxLayerSpec[] {
  return [
    {
      kind: 'mesh', anchor: 'hero', meshId: 'slash_arc_wide', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise',
      uvTile: [1.3, 1], noiseTile: [0.7, 2], colorHex: 0xffcb47, alpha: goldAlpha, hdr: 1.18, blendMode: 'alpha',
      rotSpeedRad, startYawRad: yaw, tiltDeg, scaleStart: [s0, sy, s0], scaleEnd: [s1, sy, s1], yOffset, delaySec, durationSec,
    },
    {
      kind: 'mesh', anchor: 'hero', meshId: 'slash_arc_wide', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise',
      uvTile: [1.3, 1], noiseTile: [0.7, 2], colorHex: 0x4a2605, alpha: bronzeAlpha, hdr: 1.0, blendMode: 'alpha',
      rotSpeedRad, startYawRad: yaw - 0.24, tiltDeg, scaleStart: [s0 * 1.06, sy * 1.12, s0 * 1.06], scaleEnd: [s1 * 1.06, sy * 1.12, s1 * 1.06], yOffset: yOffset - 0.05, delaySec: delaySec + 0.03, durationSec,
    },
  ]
}

// [1] Dinh Giang Con (006): PURE 3-hit staff thrust (dam) VFX - ZERO wide curved sweep arcs!
function buildDinhGiangHitLayers(
  scaleMul: number, yBase: number, contactDelaySec: number,
  extra: readonly VidaVfxLayerSpec[] = [],
): readonly VidaVfxLayerSpec[] {
  const s = (x: number, y = x, z = x): readonly [number, number, number] => [x * scaleMul, y * scaleMul, z * scaleMul]
  return [
    // Crisp Shaolin golden thrust impact starburst synced directly to staff thrust contact on target.
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffe680, alpha: 0.96, hdr: 1.48, blendMode: 'additive', rotSpeedRad: 0, scaleStart: s(1.85), scaleEnd: s(2.55), yOffset: yBase, delaySec: contactDelaySec, durationSec: 0.28 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffb830, alpha: 0.88, hdr: 1.42, blendMode: 'additive', rotSpeedRad: 0.7, scaleStart: s(1.65), scaleEnd: s(2.35), yOffset: yBase - 0.04, delaySec: contactDelaySec + 0.02, durationSec: 0.26 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_util_radial_glow', colorHex: 0xf29218, alpha: 0.9, hdr: 1.52, blendMode: 'additive', rotSpeedRad: 0, scaleStart: s(1.95), scaleEnd: s(2.7), yOffset: yBase - 0.02, delaySec: contactDelaySec + 0.02, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_vd_hit_shock_burst', colorHex: 0xffe994, alpha: 0.86, hdr: 1.46, blendMode: 'additive', rotSpeedRad: 0.4, scaleStart: s(1.45), scaleEnd: s(2.65), yOffset: yBase + 0.06, delaySec: contactDelaySec, durationSec: 0.34 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_vd_hit_flashes_3x3', subuv: [3, 3], colorHex: 0xffca4a, alpha: 0.82, hdr: 1.44, blendMode: 'additive', rotSpeedRad: 0, scaleStart: s(0.85, 1.4, 0.85), scaleEnd: s(1.25, 1.9, 1.25), yOffset: 1.1, delaySec: contactDelaySec + 0.02, durationSec: 0.3 },
    ...extra,
  ]
}

function buildHoanhTao009Layers(scaleMul = 1.0): readonly VidaVfxLayerSpec[] {
  const sm = (v: number): number => Number((v * scaleMul).toFixed(3))
  return [
    ...buildGoldBronzePair(0.16, 0.56, 5.2, 0.0, [-5.6, 0, -18.0], sm(2.15), sm(1.15), sm(2.65), 1.18),
    ...buildGoldBronzePair(0.45, 0.58, 5.6, 1.25, [4.4, 0, -5.0], sm(2.35), sm(1.25), sm(2.95), 1.26),
    ...buildGoldBronzePair(0.76, 0.58, 5.8, 2.4, [0.2, 0, 16.0], sm(2.55), sm(1.32), sm(3.15), 1.12),
    ...buildGoldBronzePair(1.1, 0.58, 6.0, 3.6, [-4.0, 0, -14.0], sm(2.75), sm(1.38), sm(3.35), 1.32),
    ...buildGoldBronzePair(1.38, 0.52, 6.2, 4.8, [10.0, 0, 10.0], sm(2.9), sm(1.42), sm(3.45), 1.34),
    // Overhead 009 spinning Shaolin gold-bronze cyclone (clears cleanly before f48 draw-back for f50 final sweep).
    { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_funnel_wide', textureId: 'tex_vd_cyclone_smoke', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [1, 1], colorHex: 0x8c4f0a, alpha: 0.8, hdr: 1.05, blendMode: 'alpha', uvScroll: [0.45, -0.35], rotSpeedRad: 5.5, scaleStart: [sm(2.1), sm(1.2), sm(2.1)], scaleEnd: [sm(3.25), sm(1.6), sm(3.25)], yOffset: 0.45, delaySec: 0.28, durationSec: 1.52 },
    { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_vd_cyclone_smoke', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [1, 1], colorHex: 0xd99622, alpha: 0.76, hdr: 1.12, blendMode: 'alpha', uvScroll: [0.35, 0], rotSpeedRad: 11.5, startYawRad: 0.5, scaleStart: [sm(2.2), sm(1.35), sm(2.2)], scaleEnd: [sm(3.45), sm(1.65), sm(3.45)], yOffset: 1.15, delaySec: 0.32, durationSec: 1.44 },
    { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_slash_daoguang_ribbon', uvTile: [2, 1], colorHex: 0xffe37d, alpha: 0.56, hdr: 1.24, blendMode: 'additive', uvScroll: [0.42, 0], rotSpeedRad: -12.5, startYawRad: 1.8, scaleStart: [sm(2.0), sm(1.1), sm(2.0)], scaleEnd: [sm(3.25), sm(1.38), sm(3.25)], yOffset: 1.32, delaySec: 0.42, durationSec: 1.32 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffe478, alpha: 0.92, hdr: 1.45, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [sm(1.85), sm(1.85), sm(1.85)], scaleEnd: [sm(2.5), sm(2.5), sm(2.5)], yOffset: 1.25, delaySec: 0.27, durationSec: 0.26 },
  ]
}

// Shaolin Gold + Deep Temple Bronze f50..f56 final horizontal knockback sweep + impact burst.
const HOANH_TAO_FINAL_SWEEP_LAYERS: readonly VidaVfxLayerSpec[] = [
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_vd_cyclone_smoke', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [1, 1], colorHex: 0x4a2605, alpha: 0.94, hdr: 1.0, blendMode: 'alpha', uvScroll: [0.55, 0], rotSpeedRad: 14.0, startYawRad: 0.0, scaleStart: [2.6, 1.35, 2.6], scaleEnd: [4.25, 1.55, 4.25], yOffset: 0.96, delaySec: 0.0, durationSec: 0.58 },
  { kind: 'mesh', anchor: 'hero', meshId: 'slash_arc_wide', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [1.3, 1], noiseTile: [0.7, 2], colorHex: 0x5c2e06, alpha: 0.92, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 12.0, startYawRad: 0.4, tiltDeg: [2, 0, -4], scaleStart: [2.85, 1.45, 2.85], scaleEnd: [4.35, 1.6, 4.35], yOffset: 1.04, delaySec: 0.0, durationSec: 0.54 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_funnel_wide', textureId: 'tex_vd_cyclone_smoke', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [1, 1], colorHex: 0x8a4e0c, alpha: 0.84, hdr: 1.06, blendMode: 'alpha', uvScroll: [0.5, -0.3], rotSpeedRad: 7.5, scaleStart: [2.45, 1.05, 2.45], scaleEnd: [4.05, 1.35, 4.05], yOffset: 0.42, delaySec: 0.0, durationSec: 0.62 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [0.8, 1.5], colorHex: 0xffd24c, alpha: 0.88, hdr: 1.24, blendMode: 'alpha', uvScroll: [0.65, 0], rotSpeedRad: -15.0, startYawRad: 1.2, scaleStart: [2.5, 1.15, 2.5], scaleEnd: [4.15, 1.3, 4.15], yOffset: 1.12, delaySec: 0.0, durationSec: 0.48 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_cone_shell', textureId: 'tex_vd_cyclone_flow', uvTile: [2, 1], colorHex: 0xffbe38, alpha: 0.48, hdr: 1.24, blendMode: 'additive', uvScroll: [0.3, -0.5], rotSpeedRad: -4.2, scaleStart: [2.25, 0.85, 2.25], scaleEnd: [4.05, 0.65, 4.05], yOffset: 0.25, delaySec: 0.03, durationSec: 0.56 },
  { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffe885, alpha: 0.92, hdr: 1.45, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.2, 2.2, 2.2], scaleEnd: [3.4, 3.4, 3.4], yOffset: 1.15, delaySec: 0.02, durationSec: 0.28 },
  { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_vd_hit_shock_burst', colorHex: 0xffb830, alpha: 0.86, hdr: 1.42, blendMode: 'additive', rotSpeedRad: 0.5, scaleStart: [2.0, 2.0, 2.0], scaleEnd: [3.6, 3.6, 3.6], yOffset: 1.08, delaySec: 0.02, durationSec: 0.34 },
  { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xd6a64c, alpha: 0.68, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 1.2, scaleStart: [1.5, 1.5, 1.5], scaleEnd: [2.75, 2.75, 2.75], yOffset: 0.52, delaySec: 0.06, durationSec: 0.78, orbitCount: 4, orbitRadiusM: 2.15 },
]

const HOANH_TAO_009_LAYERS: readonly VidaVfxLayerSpec[] = buildHoanhTao009Layers(1.0)

// [3] Lac Tinh Ha Thach (LP-C grounded pole-vault slam): staff plant + handstand at takeoff -> aerial leap -> full ground slam at f34 (1.417s).
const LAC_TINH_005_NO_ROCK_LAYERS: readonly VidaVfxLayerSpec[] = [
  { kind: 'billboard', anchor: 'takeoff', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xcfa45a, alpha: 0.5, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 0.35, scaleStart: [0.85, 0.85, 0.85], scaleEnd: [1.55, 1.55, 1.55], yOffset: 0.12, delaySec: 0.08, durationSec: 0.72 },
  { kind: 'billboard', anchor: 'takeoff', meshId: null, textureId: 'tex_vd_hit_shock_burst', colorHex: 0xffe27a, alpha: 0.78, hdr: 1.4, blendMode: 'additive', rotSpeedRad: 0.25, scaleStart: [1.15, 1.15, 1.15], scaleEnd: [2.2, 2.2, 2.2], yOffset: 0.22, delaySec: SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC, durationSec: 0.32 },
  // Exact f34 (1.417s) bold Shaolin Golden Ground Impact Slam (ZERO rocks/boulders!):
  // Deep bronze contrast ring + expanding golden fluid shock disc + vertical golden qi impact cone + bright starburst.
  { kind: 'mesh', anchor: 'landing_ground', meshId: 'fluid_shock_disc', textureId: 'tex_vd_airflow_ring', uvTile: [1, 1], colorHex: 0x542b06, alpha: 0.84, hdr: 1.0, blendMode: 'alpha', uvScroll: [0, 0.22], rotSpeedRad: -0.5, scaleStart: [1.25, 1, 1.25], scaleEnd: [4.45, 1, 4.45], yOffset: 0.04, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, durationSec: 0.72 },
  { kind: 'mesh', anchor: 'landing_ground', meshId: 'fluid_shock_disc', textureId: 'tex_fx_caustics_gold', noiseTextureId: 'tex_vd_fluid_wave_lines', uvTile: [6, 1], noiseTile: [1, 1], colorHex: 0xffc938, alpha: 0.92, hdr: 1.55, blendMode: 'additive', uvScroll: [0, 0.24], rotSpeedRad: 0.55, scaleStart: [1.2, 1, 1.2], scaleEnd: [4.3, 1, 4.3], yOffset: 0.06, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, durationSec: 0.82 },
  { kind: 'mesh', anchor: 'landing_ground', meshId: 'fluid_shock_disc', textureId: 'tex_vd_airflow_ring', noiseTextureId: 'tex_vd_fluid_wave_lines', uvTile: [1, 1], noiseTile: [1, 1], colorHex: 0xffe680, alpha: 0.86, hdr: 1.46, blendMode: 'additive', uvScroll: [0, 0.36], rotSpeedRad: -0.75, startYawRad: 0.3, scaleStart: [1.0, 1, 1.0], scaleEnd: [4.6, 1, 4.6], yOffset: 0.08, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC + 0.04, durationSec: 0.68 },
  { kind: 'mesh', anchor: 'landing_ground', meshId: 'cyclone_cone_shell', textureId: 'tex_vd_cyclone_flow', uvTile: [2, 1], colorHex: 0xffd452, alpha: 0.86, hdr: 1.42, blendMode: 'additive', uvScroll: [0.25, -0.65], rotSpeedRad: 3.4, scaleStart: [1.35, 0.65, 1.35], scaleEnd: [3.35, 1.65, 3.35], yOffset: 0.1, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, durationSec: 0.46 },
  { kind: 'billboard', anchor: 'landing_ground', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffe88c, alpha: 0.96, hdr: 1.55, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.1, 2.1, 2.1], scaleEnd: [3.35, 3.35, 3.35], yOffset: 0.92, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, durationSec: 0.32 },
  { kind: 'billboard', anchor: 'landing_ground', meshId: null, textureId: 'tex_vd_hit_shock_burst', colorHex: 0xffb82e, alpha: 0.92, hdr: 1.52, blendMode: 'additive', rotSpeedRad: 0.6, scaleStart: [1.8, 1.8, 1.8], scaleEnd: [3.5, 3.5, 3.5], yOffset: 0.68, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, durationSec: 0.38 },
  { kind: 'billboard', anchor: 'landing_ground', meshId: null, textureId: 'tex_vd_hit_flashes_3x3', subuv: [3, 3], colorHex: 0xffdc64, alpha: 0.84, hdr: 1.44, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [1.35, 1.9, 1.35], scaleEnd: [1.95, 2.65, 1.95], yOffset: 1.15, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC + 0.02, durationSec: 0.34 },
  { kind: 'orbit_billboards', anchor: 'landing_ground', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xd9aa52, alpha: 0.56, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 0.55, scaleStart: [1.15, 1.15, 1.15], scaleEnd: [2.35, 2.35, 2.35], yOffset: 0.28, delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC + 0.02, durationSec: 0.85, orbitCount: 4, orbitRadiusM: 1.85 },
]

// [4] Dat Ma Truong Phap 3.0s mobile spin channel: FULL 3D PROTECTIVE SPHERE of golden-bronze staff trails encasing Hero
// across equator + 48-deg diagonals + 3 steep 82-deg overhead meridians + criss-crossing spherical ribbons + golden sandstorm!
const DAT_MA_011_SPIN_LAYERS: readonly VidaVfxLayerSpec[] = [
  { kind: 'mesh', anchor: 'hero', meshId: 'staff_spin_twist', textureId: 'tex_vd_spin_ribbon', noiseTextureId: 'tex_vd_cyclone_flow', uvTile: [1, 1], noiseTile: [0.4, 1], colorHex: 0xffde70, alpha: 0.78, hdr: 1.34, blendMode: 'additive', uvScroll: [0.25, -0.65], rotSpeedRad: -4.8, scaleStart: [1.85, 2.05, 1.85], scaleEnd: [2.25, 2.25, 2.25], yOffset: 0.38, delaySec: 0.0, durationSec: 3.0 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_cone_shell', textureId: 'tex_vd_sand_smoke', uvTile: [2, 1], colorHex: 0xb88636, alpha: 0.54, hdr: 1.04, blendMode: 'alpha', uvScroll: [0.35, -0.25], rotSpeedRad: 3.6, scaleStart: [1.9, 0.95, 1.9], scaleEnd: [2.55, 1.15, 2.55], yOffset: 0.1, delaySec: 0, durationSec: 3.0 },
  { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_vd_sand_smoke', colorHex: 0xc28e3c, alpha: 0.62, hdr: 1.04, blendMode: 'alpha', rotSpeedRad: 2.8, scaleStart: [1.45, 1.45, 1.45], scaleEnd: [2.25, 2.25, 2.25], yOffset: 0.38, delaySec: 0, durationSec: 3.0, orbitCount: 4, orbitRadiusM: 1.75 },
  { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_vd_sand_powder_2x2', subuv: [2, 2], colorHex: 0xffd254, alpha: 0.82, hdr: 1.34, blendMode: 'additive', rotSpeedRad: 4.4, scaleStart: [0.85, 0.85, 0.85], scaleEnd: [1.35, 1.35, 1.35], yOffset: 0.95, delaySec: 0.04, durationSec: 2.96, orbitCount: 6, orbitRadiusM: 1.9 },
  // Crossed 64-deg glowing spherical ribbon shells wrapping Hero diagonally from head to foot.
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [0.8, 1.5], colorHex: 0xffe278, alpha: 0.64, hdr: 1.28, blendMode: 'additive', uvScroll: [0.5, 0], rotSpeedRad: 8.5, startYawRad: 0.2, tiltDeg: [64, 30, 0], scaleStart: [1.95, 1.05, 1.95], scaleEnd: [2.3, 1.15, 2.3], yOffset: 1.18, delaySec: 0.0, durationSec: 3.0 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_ribbon_sweep', textureId: 'tex_slash_daoguang_ribbon', noiseTextureId: 'tex_vd_ink_dissolve_noise', uvTile: [2, 1], noiseTile: [0.8, 1.5], colorHex: 0xffc844, alpha: 0.62, hdr: 1.26, blendMode: 'additive', uvScroll: [0.5, 0], rotSpeedRad: -8.5, startYawRad: 1.7, tiltDeg: [-64, 120, 0], scaleStart: [1.95, 1.05, 1.95], scaleEnd: [2.3, 1.15, 2.3], yOffset: 1.18, delaySec: 0.0, durationSec: 3.0 },
  // True 3D Spherical Cage of spinning Shaolin gold-bronze great-circle staff trails (equator + 48-deg diagonals + 3 steep 82-deg overhead meridians!).
  ...buildGoldBronzePair(0.0, 3.0, 7.6, 0.0, [10, 0, -6], 1.95, 1.02, 2.3, 1.12, 0.88, 0.72),
  ...buildGoldBronzePair(0.0, 3.0, -7.8, 0.8, [48, 25, 0], 1.95, 1.0, 2.3, 1.18, 0.86, 0.7),
  ...buildGoldBronzePair(0.0, 3.0, 7.8, 2.1, [-48, 115, 0], 1.95, 1.0, 2.3, 1.18, 0.86, 0.7),
  ...buildGoldBronzePair(0.0, 3.0, 8.2, 0.4, [82, 0, 0], 1.92, 0.96, 2.26, 1.24, 0.9, 0.74),
  ...buildGoldBronzePair(0.0, 3.0, -8.2, 1.5, [82, 60, 0], 1.92, 0.96, 2.26, 1.24, 0.9, 0.74),
  ...buildGoldBronzePair(0.0, 3.0, 8.4, 2.8, [82, 120, 0], 1.92, 0.96, 2.26, 1.24, 0.9, 0.74),
]

const DAT_MA_FINISHER_009_LAYERS: readonly VidaVfxLayerSpec[] = buildHoanhTao009Layers(1.12)

// Universal per-target on-hit impact flash layers (camera-facing starburst + shock burst on struck enemy torso).
export function buildTargetHitImpactLayers(colorHex: number, isCrit: boolean): readonly VidaVfxLayerSpec[] {
  const m = isCrit ? 1.3 : 1.0
  return [
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: isCrit ? 0xfff0a0 : colorHex, alpha: 0.94, hdr: isCrit ? 1.55 : 1.42, blendMode: 'additive', rotSpeedRad: 0.4, scaleStart: [1.35 * m, 1.35 * m, 1.35 * m], scaleEnd: [2.15 * m, 2.15 * m, 2.15 * m], yOffset: 1.18, delaySec: 0, durationSec: 0.24 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_vd_hit_shock_burst', colorHex, alpha: 0.86, hdr: isCrit ? 1.48 : 1.38, blendMode: 'additive', rotSpeedRad: -0.55, scaleStart: [1.15 * m, 1.15 * m, 1.15 * m], scaleEnd: [2.25 * m, 2.25 * m, 2.25 * m], yOffset: 1.12, delaySec: 0, durationSec: 0.28 },
  ]
}

export const VIDA_STAFF_PRESET_LAYERS: Readonly<Record<string, readonly VidaVfxLayerSpec[]>> = {
  vd_auto_dinh_giang_1: buildDinhGiangHitLayers(1.0, 1.26, 0.14, [
    { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xd4a65a, alpha: 0.46, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 0.3, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.15, 1.15, 1.15], yOffset: 0.12, delaySec: 0.04, durationSec: 0.72 },
  ]),
  vd_auto_dinh_giang_2: buildDinhGiangHitLayers(1.14, 1.02, 0.1),
  vd_auto_dinh_giang_3: buildDinhGiangHitLayers(1.28, 1.28, 0.1, [
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xffc983, alpha: 0.48, hdr: 1.0, blendMode: 'alpha', rotSpeedRad: 0.4, scaleStart: [1.1, 1.1, 1.1], scaleEnd: [1.95, 1.95, 1.95], yOffset: 0.72, delaySec: 0.12, durationSec: 0.85 },
  ]),
  vd_hoanh_tao_cyclone: HOANH_TAO_009_LAYERS,
  vd_hoanh_tao_final_sweep: HOANH_TAO_FINAL_SWEEP_LAYERS,
  vd_lac_tinh_qi_land: LAC_TINH_005_NO_ROCK_LAYERS,
  vd_dat_ma_spin_loop: DAT_MA_011_SPIN_LAYERS,
  vd_dat_ma_finisher: DAT_MA_FINISHER_009_LAYERS,
}

export const VIDA_STAFF_PRESET_IMPULSES: Readonly<Record<string, VidaPresetImpulseSpec>> = {
  vd_auto_dinh_giang_1: { delaySec: 0.14, hitstopMs: 0, shakePx: 0, lightHex: 0xffc844, lightRadiusM: 3.2, lightIntensity: 1.35 },
  vd_auto_dinh_giang_2: { delaySec: 0.1, hitstopMs: 0, shakePx: 1.4, lightHex: 0xffb830, lightRadiusM: 3.4, lightIntensity: 1.4 },
  vd_auto_dinh_giang_3: { delaySec: 0.1, hitstopMs: 25, shakePx: 3.2, lightHex: 0xffe066, lightRadiusM: 4.4, lightIntensity: 1.5 },
  vd_hoanh_tao_cyclone: { delaySec: 0.18, hitstopMs: 25, shakePx: 3.5, lightHex: 0xffc844, lightRadiusM: 5.0, lightIntensity: 1.38 },
  vd_hoanh_tao_final_sweep: { delaySec: 0, hitstopMs: 40, shakePx: 5.5, lightHex: 0xffe27a, lightRadiusM: 6.4, lightIntensity: 1.55 },
  vd_lac_tinh_qi_land: { delaySec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC, hitstopMs: 35, shakePx: 4.5, lightHex: 0xffce44, lightRadiusM: 5.8, lightIntensity: 1.55 },
  vd_dat_ma_finisher: { delaySec: 0.08, hitstopMs: 50, shakePx: 6.5, lightHex: 0xffdf7a, lightRadiusM: 5.8, lightIntensity: 1.48 },
}
