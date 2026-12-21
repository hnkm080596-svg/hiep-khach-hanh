// 1:1 authentic VFX shader, celestial golden Phap Tuong hologram shader, and preset recipes
// for Shaolin #3 Nhien Moc Tu Bi Dao (shaolin_nhien_moc_tu_bi, saber, #696/#699).

import * as THREE from 'three'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'

const NHIEN_MOC_KHAI_THIEN_CONTACT_SEC = 1.625
export const NHIEN_MOC_NHAT_THIEM_VANISH_SEC = 0.88
export const NHIEN_MOC_NHAT_THIEM_DETONATE_DELAY_SEC = 0
const NOOP_RAYCAST = (): void => undefined
const DEG2RAD = Math.PI / 180
const UP_AXIS = new THREE.Vector3(0, 1, 0)
const TMP_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const TMP_TILT_QUAT = new THREE.Quaternion()
const TMP_SPIN_QUAT = new THREE.Quaternion()

const NHIEN_MOC_VFX_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const NHIEN_MOC_VFX_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uNoiseMap;
uniform float uNoiseMode;
uniform float uCrescentMode;
uniform float uHasNoise;
uniform vec2 uUvTile;
uniform vec2 uNoiseTile;
uniform vec2 uUvScroll;
uniform vec2 uSubUvRepeat;
uniform vec2 uSubUvOffset;
uniform vec3 uColor;
uniform vec3 uEdgeColor;
uniform vec3 uCoreColor;
uniform float uAlpha;
uniform float uDissolve;
uniform float uTime;
varying vec2 vUv;
void main() {
  if (uCrescentMode > 0.5) {
    float hornFade = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
    float wisp = uHasNoise > 0.5 ? texture2D(uNoiseMap, vec2(vUv.x * 2.4 - uTime * 1.4, vUv.y * 1.8 - uTime * 2.2)).a : 0.55;
    float innerEdge = smoothstep(0.0, 0.25, vUv.y + (wisp - 0.5) * 0.14);
    float outerEdge = 1.0 - smoothstep(0.95, 1.0, vUv.y);
    float bellyMix = smoothstep(0.18, 0.56, vUv.y);
    float coreMix = smoothstep(0.70, 0.92, vUv.y);
    vec3 cRgb = mix(uEdgeColor, uColor, bellyMix);
    cRgb = mix(cRgb, uCoreColor, coreMix) * mix(0.96, 1.16, coreMix);
    float cAlpha = clamp(hornFade * innerEdge * outerEdge * mix(0.76, 0.98, smoothstep(0.24, 0.78, vUv.y)) * uAlpha, 0.0, 1.0);
    if (cAlpha < 0.01) discard;
    gl_FragColor = vec4(cRgb, cAlpha);
    return;
  }
  vec2 mainUv = (vUv * uUvTile + uUvScroll * uTime) * uSubUvRepeat + uSubUvOffset;
  vec4 tex = texture2D(uMap, mainUv);
  float baseMask = tex.a;
  float secondMask = 1.0;
  if (uNoiseMode > 0.5) {
    vec4 n = texture2D(uNoiseMap, vUv * uNoiseTile + uUvScroll * uTime * 0.75);
    secondMask = uNoiseMode > 1.5 ? mix(0.42, 1.0, n.a) : smoothstep(uDissolve, uDissolve + 0.34, n.r);
  }
  float alpha = clamp(baseMask * secondMask * uAlpha, 0.0, 1.0);
  if (alpha < 0.008) discard;
  vec3 rgb = uColor * mix(vec3(1.0), tex.rgb, 0.6);
  gl_FragColor = vec4(rgb, alpha);
}`

export type SaberLayerKind = 'mesh' | 'billboard' | 'orbit_billboards'
export type SaberAnchorKind = 'hero' | 'origin' | 'target'

export interface SaberVfxLayerSpec {
  readonly kind: SaberLayerKind
  readonly anchor: SaberAnchorKind
  readonly meshId: string | null
  readonly textureId: string
  readonly noiseTextureId?: string
  readonly subuv?: readonly [number, number]
  readonly uvTile?: readonly [number, number]
  readonly noiseTile?: readonly [number, number]
  readonly colorHex: number
  readonly edgeHex?: number
  readonly coreHex?: number
  readonly alpha: number
  readonly hdr: number
  readonly blendMode: 'alpha' | 'additive'
  readonly uvScroll?: readonly [number, number]
  readonly rotSpeedRad: number
  readonly startYawRad?: number
  readonly endYawRad?: number
  readonly localOffset?: readonly [number, number, number]
  readonly tiltDeg?: readonly [number, number, number]
  readonly scaleStart: readonly [number, number, number]
  readonly scaleEnd: readonly [number, number, number]
  readonly yOffset: number
  readonly delaySec: number
  readonly durationSec: number
  readonly orbitCount?: number
  readonly orbitRadiusM?: number
}

export interface SaberPresetImpulseSpec {
  readonly delaySec: number
  readonly hitstopMs: number
  readonly shakePx: number
  readonly lightHex: number
  readonly lightRadiusM: number
  readonly lightIntensity: number
}

function buildPhachTuyetFlurry(scaleMul: number): readonly SaberVfxLayerSpec[] {
  // Compact 2.1m-2.5m Hero-anchored crescent flurry: Slash A (0.11..0.24s Gold) -> Slash B (0.33..0.47s Crimson).
  const sA0 = 0.98 * scaleMul; const sA1 = 1.15 * scaleMul
  const sB0 = 1.0 * scaleMul; const sB1 = 1.16 * scaleMul
  return [
    {
      kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura',
      colorHex: 0xffe048, edgeHex: 0xff9a18, coreHex: 0xffffdf, alpha: 0.96, hdr: 1.0, blendMode: 'alpha',
      startYawRad: -0.92, endYawRad: 0.88, rotSpeedRad: 13.8, localOffset: [0.14, 0, 0.4], tiltDeg: [0, 0, -12],
      scaleStart: [sA0, 1.0, sA0], scaleEnd: [sA1, 1.0, sA1], yOffset: 1.24, delaySec: 0.11, durationSec: 0.13,
    },
    {
      kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_spark_cross',
      colorHex: 0xfff088, alpha: 0.92, hdr: 1.32, blendMode: 'additive', rotSpeedRad: 1.4, localOffset: [-0.46, 0, 0],
      scaleStart: [0.65 * scaleMul, 0.65 * scaleMul, 0.65 * scaleMul], scaleEnd: [1.02 * scaleMul, 1.02 * scaleMul, 1.02 * scaleMul],
      yOffset: 1.38, delaySec: 0.15, durationSec: 0.15,
    },
    {
      kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4],
      colorHex: 0xffe47a, alpha: 0.9, hdr: 1.28, blendMode: 'additive', rotSpeedRad: 0, localOffset: [-0.46, 0, 0],
      scaleStart: [0.62 * scaleMul, 0.62 * scaleMul, 0.62 * scaleMul], scaleEnd: [0.96 * scaleMul, 0.96 * scaleMul, 0.96 * scaleMul],
      yOffset: 1.38, delaySec: 0.15, durationSec: 0.15,
    },
    {
      kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura',
      colorHex: 0xff4214, edgeHex: 0xb81404, coreHex: 0xffd278, alpha: 0.95, hdr: 1.0, blendMode: 'alpha',
      startYawRad: 0.92, endYawRad: -0.88, rotSpeedRad: -12.8, localOffset: [-0.14, 0, 0.4], tiltDeg: [0, 0, 12],
      scaleStart: [sB0, 1.0, sB0], scaleEnd: [sB1, 1.0, sB1], yOffset: 0.96, delaySec: 0.33, durationSec: 0.14,
    },
    {
      kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_spark_cross',
      colorHex: 0xff5e22, alpha: 0.92, hdr: 1.32, blendMode: 'additive', rotSpeedRad: -1.4, localOffset: [0.46, 0, 0],
      scaleStart: [0.68 * scaleMul, 0.68 * scaleMul, 0.68 * scaleMul], scaleEnd: [1.06 * scaleMul, 1.06 * scaleMul, 1.06 * scaleMul],
      yOffset: 0.92, delaySec: 0.37, durationSec: 0.16,
    },
    {
      kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4],
      colorHex: 0xff8833, alpha: 0.9, hdr: 1.28, blendMode: 'additive', rotSpeedRad: -0.8, localOffset: [0.46, 0, 0],
      scaleStart: [0.64 * scaleMul, 0.64 * scaleMul, 0.64 * scaleMul], scaleEnd: [0.98 * scaleMul, 0.98 * scaleMul, 0.98 * scaleMul],
      yOffset: 0.92, delaySec: 0.37, durationSec: 0.16,
    },
  ]
}

function buildPhachTuyetFullLayers(): readonly SaberVfxLayerSpec[] {
  return [0, 1, 2, 3, 4, 5].flatMap((i): SaberVfxLayerSpec[] => {
    const even = i % 2 === 0
    const mul = 0.96 + (i >> 1) * 0.05
    const sc0 = 0.98 * mul; const sc1 = 1.14 * mul
    const dSlash = Number((0.18 + i * 0.28).toFixed(2))
    const dSpark = Number((0.22 + i * 0.28).toFixed(2))
    return [
      {
        kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura',
        colorHex: even ? 0xffe048 : 0xff4214, edgeHex: even ? 0xff9a18 : 0xb81404, coreHex: even ? 0xffffdf : 0xffd278,
        alpha: 0.96, hdr: 1.0, blendMode: 'alpha',
        startYawRad: even ? -0.92 : 0.92, endYawRad: even ? 0.88 : -0.88, rotSpeedRad: even ? 13.8 : -12.8,
        localOffset: [even ? 0.14 : -0.14, 0, 0.4], tiltDeg: [0, 0, even ? -12 : 12],
        scaleStart: [sc0, 1.0, sc0], scaleEnd: [sc1, 1.0, sc1], yOffset: even ? 1.24 : 0.96, delaySec: dSlash, durationSec: 0.14,
      },
      {
        kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_spark_cross',
        colorHex: even ? 0xfff088 : 0xff5e22, alpha: 0.92, hdr: 1.32, blendMode: 'additive', rotSpeedRad: even ? 1.4 : -1.4,
        localOffset: [even ? -0.46 : 0.46, 0, 0],
        scaleStart: [0.66 * mul, 0.66 * mul, 0.66 * mul], scaleEnd: [1.04 * mul, 1.04 * mul, 1.04 * mul],
        yOffset: even ? 1.38 : 0.92, delaySec: dSpark, durationSec: 0.16,
      },
    ]
  })
}

const KHAI_THIEN_LAYERS: readonly SaberVfxLayerSpec[] = [
  // Rising golden-crimson flame charge while Hero leaps and raises saber (0.00s..1.58s).
  { kind: 'mesh', anchor: 'hero', meshId: 'saber_flurry_arc', textureId: 'tex_nm_fire_blade_aura', uvTile: [2, 1], colorHex: 0xff9e24, alpha: 0.68, hdr: 1.55, blendMode: 'additive', uvScroll: [0.4, -1.6], rotSpeedRad: 4.6, scaleStart: [1.05, 0.5, 1.05], scaleEnd: [1.85, 0.85, 1.85], yOffset: 0.55, delaySec: 0.05, durationSec: 1.48 },
  { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffba30, alpha: 0.82, hdr: 1.7, blendMode: 'additive', rotSpeedRad: 4.2, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.2, 1.2, 1.2], yOffset: 1.15, delaySec: 0.1, durationSec: 1.45, orbitCount: 4, orbitRadiusM: 1.15 },
  // Exact f39 (1.625s) sky-cleave impact: giant vertical overhead crimson-gold saber crescent + magma wave + golden lightning!
  { kind: 'mesh', anchor: 'hero', meshId: 'saber_wave_crescent', textureId: 'tex_nm_slash_trail_gold', noiseTextureId: 'tex_nm_fire_blade_aura', uvTile: [1, 1], noiseTile: [1, 2], colorHex: 0xff5518, alpha: 0.96, hdr: 2.1, blendMode: 'additive', uvScroll: [0, -1.8], rotSpeedRad: 0, tiltDeg: [0, 0, 0], scaleStart: [1.45, 2.25, 1.95], scaleEnd: [1.85, 2.65, 2.5], yOffset: 1.68, delaySec: NHIEN_MOC_KHAI_THIEN_CONTACT_SEC, durationSec: 0.44 },
  { kind: 'mesh', anchor: 'target', meshId: 'fluid_shock_disc', textureId: 'tex_nm_slash_trail_gold', uvTile: [1, 1], colorHex: 0xffaa22, alpha: 0.82, hdr: 1.85, blendMode: 'additive', rotSpeedRad: 0.9, scaleStart: [1.15, 1, 1.15], scaleEnd: [3.85, 1, 3.85], yOffset: 0.08, delaySec: NHIEN_MOC_KHAI_THIEN_CONTACT_SEC + 0.01, durationSec: 0.65 },
  { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_kim_thunder_arc', subuv: [8, 8], colorHex: 0xff6a22, alpha: 0.92, hdr: 1.95, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.2, 2.2, 2.2], scaleEnd: [2.85, 2.85, 2.85], yOffset: 1.38, delaySec: NHIEN_MOC_KHAI_THIEN_CONTACT_SEC + 0.01, durationSec: 0.45 },
  { kind: 'orbit_billboards', anchor: 'target', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffcc44, alpha: 0.94, hdr: 2.0, blendMode: 'additive', rotSpeedRad: 2.8, scaleStart: [1.1, 1.1, 1.1], scaleEnd: [2.15, 2.15, 2.15], yOffset: 0.95, delaySec: NHIEN_MOC_KHAI_THIEN_CONTACT_SEC + 0.02, durationSec: 0.55, orbitCount: 4, orbitRadiusM: 1.45 },
]

const TU_BI_ROAR_LAYERS: readonly SaberVfxLayerSpec[] = [
  // 0.04s..0.88s inward-contracting 360 suction vortex -> f24 (0.98s) explosive Buddhist script shockwave!
  { kind: 'mesh', anchor: 'hero', meshId: 'fluid_shock_disc', textureId: 'tex_nm_slash_trail_gold', uvTile: [1, 1], colorHex: 0xffd24c, alpha: 0.86, hdr: 1.85, blendMode: 'additive', rotSpeedRad: 3.6, scaleStart: [4.8, 1, 4.8], scaleEnd: [0.85, 1, 0.85], yOffset: 0.08, delaySec: 0.04, durationSec: 0.84 },
  { kind: 'mesh', anchor: 'hero', meshId: 'cyclone_funnel_wide', textureId: 'tex_nm_fire_blade_aura', uvTile: [2, 1], uvScroll: [0.6, 1.6], colorHex: 0xffaa28, alpha: 0.72, hdr: 1.65, blendMode: 'additive', rotSpeedRad: 4.8, scaleStart: [3.8, 0.65, 3.8], scaleEnd: [0.95, 1.35, 0.95], yOffset: 0.06, delaySec: 0.06, durationSec: 0.82 },
  { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffd24c, alpha: 0.9, hdr: 1.85, blendMode: 'additive', rotSpeedRad: 3.4, scaleStart: [0.75, 0.75, 0.75], scaleEnd: [1.85, 1.85, 1.85], yOffset: 1.1, delaySec: 0.2, durationSec: 1.45, orbitCount: 5, orbitRadiusM: 1.55 },
  { kind: 'mesh', anchor: 'hero', meshId: 'fluid_shock_disc', textureId: 'tex_nm_buddha_script_ring', uvTile: [1, 1], colorHex: 0xffc93c, alpha: 0.88, hdr: 1.8, blendMode: 'additive', rotSpeedRad: 0.72, scaleStart: [1.15, 1, 1.15], scaleEnd: [4.0, 1, 4.0], yOffset: 0.06, delaySec: 0.96, durationSec: 1.15 },
  { kind: 'mesh', anchor: 'hero', meshId: 'fluid_shock_disc', textureId: 'tex_nm_slash_trail_gold', uvTile: [1, 1], colorHex: 0xff9e24, alpha: 0.78, hdr: 1.72, blendMode: 'additive', rotSpeedRad: -1.2, scaleStart: [0.95, 1, 0.95], scaleEnd: [3.6, 1, 3.6], yOffset: 0.1, delaySec: 0.98, durationSec: 0.76 },
]

export const SABER_PRESET_LAYERS: Readonly<Record<string, readonly SaberVfxLayerSpec[]>> = {
  // Compact 2.1m-2.5m Hero-anchored crescent slashes (scaleX === scaleZ, 0 downward pitch, chest-level).
  nm_tu_bi_slash_1: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffd442, edgeHex: 0xff8218, coreHex: 0xfff8c8, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', startYawRad: -0.84, endYawRad: 0.56, rotSpeedRad: 7.0, localOffset: [-0.14, 0, 0.42], tiltDeg: [0, 0, -9], scaleStart: [0.96, 1.0, 0.96], scaleEnd: [1.14, 1.0, 1.14], yOffset: 1.15, delaySec: 0.23, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffa62e, alpha: 0.9, hdr: 1.25, blendMode: 'additive', rotSpeedRad: 0.4, scaleStart: [0.62, 0.62, 0.62], scaleEnd: [0.95, 0.95, 0.95], yOffset: 1.12, delaySec: 0.32, durationSec: 0.22 },
  ],
  nm_tu_bi_slash_2: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffa424, edgeHex: 0xff5a12, coreHex: 0xfff4c2, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', startYawRad: 0.8, endYawRad: -0.66, rotSpeedRad: -7.6, localOffset: [0.18, 0, 0.4], tiltDeg: [0, 0, 10], scaleStart: [0.94, 1.0, 0.94], scaleEnd: [1.12, 1.0, 1.12], yOffset: 1.16, delaySec: 0.27, durationSec: 0.18 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffd466, alpha: 0.88, hdr: 1.25, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [0.98, 0.98, 0.98], yOffset: 1.1, delaySec: 0.36, durationSec: 0.2 },
  ],
  nm_tu_bi_slash_3: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffd442, edgeHex: 0xff7814, coreHex: 0xfff8c8, alpha: 0.97, hdr: 1.0, blendMode: 'alpha', startYawRad: -0.91, endYawRad: 0.98, rotSpeedRad: 7.9, localOffset: [-0.1, 0, 0.42], tiltDeg: [0, 0, -5], scaleStart: [1.02, 1.0, 1.02], scaleEnd: [1.22, 1.0, 1.22], yOffset: 1.08, delaySec: 0.3, durationSec: 0.22 },
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xff5a16, edgeHex: 0xd92e08, coreHex: 0xffd666, alpha: 0.86, hdr: 1.0, blendMode: 'alpha', startYawRad: -1.0, endYawRad: 0.88, rotSpeedRad: 7.6, localOffset: [-0.1, 0, 0.42], tiltDeg: [0, 0, -5], scaleStart: [1.06, 1.0, 1.06], scaleEnd: [1.25, 1.0, 1.25], yOffset: 1.04, delaySec: 0.32, durationSec: 0.22 },
    { kind: 'orbit_billboards', anchor: 'target', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xff8c22, alpha: 0.9, hdr: 1.28, blendMode: 'additive', rotSpeedRad: 3.4, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.0, 1.0, 1.0], yOffset: 0.98, delaySec: 0.4, durationSec: 0.28, orbitCount: 3, orbitRadiusM: 0.55 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_fx_fog_dust_8x8', subuv: [8, 8], colorHex: 0xffc983, alpha: 0.34, hdr: 0.95, blendMode: 'alpha', rotSpeedRad: 0.35, scaleStart: [0.7, 0.7, 0.7], scaleEnd: [1.05, 1.05, 1.05], yOffset: 0.35, delaySec: 0.4, durationSec: 0.46 },
  ],
  // Tran regular swing for tl_tam_gioi_quy_thien: Hero-anchored ~2.5m flame saber arc (0 giant ground mandala).
  tl_tam_gioi_cleave: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xff7d24, edgeHex: 0xc82808, coreHex: 0xffe488, alpha: 0.96, hdr: 1.05, blendMode: 'alpha', startYawRad: -0.95, endYawRad: 0.95, rotSpeedRad: 8.2, localOffset: [0, 0, 0.42], tiltDeg: [0, 0, -8], scaleStart: [1.05, 1.0, 1.05], scaleEnd: [1.26, 1.0, 1.26], yOffset: 1.12, delaySec: 0.04, durationSec: 0.22 },
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffc83c, edgeHex: 0xff6218, coreHex: 0xfff6c0, alpha: 0.85, hdr: 1.0, blendMode: 'alpha', startYawRad: -0.88, endYawRad: 0.86, rotSpeedRad: 7.8, localOffset: [0, 0, 0.42], tiltDeg: [0, 0, -5], scaleStart: [0.96, 1.0, 0.96], scaleEnd: [1.18, 1.0, 1.18], yOffset: 1.16, delaySec: 0.06, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffa634, alpha: 0.9, hdr: 1.28, blendMode: 'additive', rotSpeedRad: 0.6, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.05, 1.05, 1.05], yOffset: 1.1, delaySec: 0.08, durationSec: 0.22 },
  ],
  nm_phach_tuyet_full: buildPhachTuyetFullLayers(),
  nm_phach_tuyet_1: buildPhachTuyetFlurry(0.96),
  nm_phach_tuyet_2: buildPhachTuyetFlurry(1.02),
  nm_phach_tuyet_3: buildPhachTuyetFlurry(1.08),
  // Normal [2] W Stage 1 & 2: waist-level horizontal compact cleave + tiny hilt flash on wave release (0 chest disc!).
  nm_bat_phuong_charge_slash_1: [
    { kind: 'mesh', anchor: 'hero', meshId: 'fluid_shock_disc', textureId: 'tex_nm_buddha_script_ring', uvTile: [1, 1], colorHex: 0xffc83c, alpha: 0.82, hdr: 1.15, blendMode: 'additive', rotSpeedRad: -2.6, scaleStart: [1.35, 1, 1.35], scaleEnd: [0.65, 1, 0.65], yOffset: 0.08, delaySec: 0.02, durationSec: 0.56 },
    { kind: 'mesh', anchor: 'hero', meshId: 'saber_flurry_arc', textureId: 'tex_nm_fire_blade_aura', uvTile: [2, 1], colorHex: 0xff9e24, alpha: 0.78, hdr: 1.15, blendMode: 'additive', uvScroll: [0.5, -1.8], rotSpeedRad: 5.4, scaleStart: [1.18, 0.55, 1.18], scaleEnd: [0.85, 0.95, 0.85], yOffset: 0.72, delaySec: 0.02, durationSec: 0.56 },
    { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffd24c, alpha: 0.88, hdr: 1.25, blendMode: 'additive', rotSpeedRad: 5.4, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.0, 1.0, 1.0], yOffset: 0.98, delaySec: 0.04, durationSec: 0.56, orbitCount: 4, orbitRadiusM: 0.85 },
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffc826, edgeHex: 0xff7d14, coreHex: 0xfff8c8, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', startYawRad: 0.7, endYawRad: -0.77, rotSpeedRad: -6.7, localOffset: [0.16, 0, 0.42], tiltDeg: [0, 0, -2], scaleStart: [1.02, 1.0, 1.02], scaleEnd: [1.24, 1.0, 1.24], yOffset: 0.96, delaySec: 0.58, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffd24c, alpha: 0.84, hdr: 1.22, blendMode: 'additive', rotSpeedRad: 0, localOffset: [0, 0, 1.1], scaleStart: [0.65, 0.65, 0.65], scaleEnd: [0.95, 0.95, 0.95], yOffset: 0.96, delaySec: 0.66, durationSec: 0.2 },
  ],
  nm_bat_phuong_melee_cleave: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade_long', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffc826, edgeHex: 0xff7d14, coreHex: 0xfff8c8, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', startYawRad: -0.91, endYawRad: 0.98, rotSpeedRad: 7.9, localOffset: [-0.12, 0, 0.42], tiltDeg: [0, 0, 2], scaleStart: [1.02, 1.0, 1.02], scaleEnd: [1.24, 1.0, 1.24], yOffset: 0.96, delaySec: 0.26, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffc842, alpha: 0.84, hdr: 1.22, blendMode: 'additive', rotSpeedRad: 0, localOffset: [0, 0, 1.1], scaleStart: [0.65, 0.65, 0.65], scaleEnd: [0.95, 0.95, 0.95], yOffset: 0.96, delaySec: 0.34, durationSec: 0.2 },
  ],
  nm_bat_phuong_wave: [
    // Compact <= 0.88m hilt flash on wave release (4.30m chest fluid_shock_disc removed).
    { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffcc44, alpha: 0.82, hdr: 1.2, blendMode: 'additive', rotSpeedRad: 0, localOffset: [0, 0, 0.45], scaleStart: [0.55, 0.55, 0.55], scaleEnd: [0.88, 0.88, 0.88], yOffset: 0.96, delaySec: 0, durationSec: 0.16 },
  ],
  nm_bat_phuong_wave_hit: [
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffe47a, alpha: 0.9, hdr: 1.3, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.05, 1.05, 1.05], yOffset: 1.04, delaySec: 0, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_spark_cross', colorHex: 0xff9a28, alpha: 0.9, hdr: 1.3, blendMode: 'additive', rotSpeedRad: 0.8, scaleStart: [0.62, 0.62, 0.62], scaleEnd: [1.08, 1.08, 1.08], yOffset: 1.04, delaySec: 0, durationSec: 0.2 },
  ],
  // Agile [3] E: waist-level horizontal reappear slash + wave -> dramatic multi-layer face-on + 3D X-explosion on final hit!
  nm_nhat_thiem_reappear_slash: [
    { kind: 'mesh', anchor: 'hero', meshId: 'fluid_shock_disc', textureId: 'tex_nm_buddha_script_ring', uvTile: [1, 1], colorHex: 0xffe47a, alpha: 0.88, hdr: 1.2, blendMode: 'additive', rotSpeedRad: -4.2, scaleStart: [0.6, 1, 0.6], scaleEnd: [1.35, 1, 1.35], yOffset: 0.12, delaySec: 0, durationSec: 0.28 },
    { kind: 'orbit_billboards', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffd24c, alpha: 0.9, hdr: 1.25, blendMode: 'additive', rotSpeedRad: -4.8, scaleStart: [0.65, 0.65, 0.65], scaleEnd: [1.05, 1.05, 1.05], yOffset: 1.02, delaySec: 0, durationSec: 0.28, orbitCount: 3, orbitRadiusM: 0.55 },
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffc826, edgeHex: 0xff7d14, coreHex: 0xfff8c8, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', startYawRad: 0.7, endYawRad: -0.77, rotSpeedRad: -6.7, localOffset: [0.16, 0, 0.38], tiltDeg: [0, 0, -2], scaleStart: [0.96, 1.0, 0.96], scaleEnd: [1.18, 1.0, 1.18], yOffset: 0.96, delaySec: 0.18, durationSec: 0.22 },
  ],
  nm_nhat_thiem_wave: [
    { kind: 'mesh', anchor: 'hero', meshId: 'golden_crescent_blade', textureId: 'tex_nm_fire_blade_aura', noiseTextureId: 'tex_nm_fire_blade_aura', colorHex: 0xffd244, edgeHex: 0xff7d14, coreHex: 0xfff8c8, alpha: 0.92, hdr: 1.0, blendMode: 'alpha', startYawRad: 0.55, endYawRad: -0.6, rotSpeedRad: -5.8, localOffset: [0.16, 0, 0.38], tiltDeg: [0, 0, -2], scaleStart: [0.96, 1.0, 0.96], scaleEnd: [1.18, 1.0, 1.18], yOffset: 0.96, delaySec: 0, durationSec: 0.2 },
    { kind: 'billboard', anchor: 'hero', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffcc44, alpha: 0.84, hdr: 1.22, blendMode: 'additive', rotSpeedRad: 0.4, scaleStart: [0.6, 0.6, 0.6], scaleEnd: [0.92, 0.92, 0.92], yOffset: 0.96, delaySec: 0.02, durationSec: 0.18 },
  ],
  nm_nhat_thiem_detonate: [
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hoa_fire_burst', subuv: [8, 8], colorHex: 0xff6a1e, alpha: 0.98, hdr: 2.1, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.1, 2.1, 2.1], scaleEnd: [4.1, 4.1, 4.1], yOffset: 1.25, delaySec: 0, durationSec: 0.44 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_spark_cross', colorHex: 0xfff099, alpha: 0.98, hdr: 2.2, blendMode: 'additive', rotSpeedRad: 0.8, scaleStart: [2.4, 2.4, 2.4], scaleEnd: [4.6, 4.6, 4.6], yOffset: 1.25, delaySec: 0, durationSec: 0.3 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_hit_flashes_7x4', subuv: [7, 4], colorHex: 0xffd858, alpha: 0.96, hdr: 2.0, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.5, 2.5, 2.5], scaleEnd: [4.2, 4.2, 4.2], yOffset: 1.22, delaySec: 0.02, durationSec: 0.28 },
    { kind: 'billboard', anchor: 'target', meshId: null, textureId: 'tex_kim_thunder_arc', subuv: [8, 8], colorHex: 0xff9e2c, alpha: 0.94, hdr: 2.0, blendMode: 'additive', rotSpeedRad: 0, scaleStart: [2.0, 2.0, 2.0], scaleEnd: [3.4, 3.4, 3.4], yOffset: 1.32, delaySec: 0.02, durationSec: 0.38 },
    { kind: 'mesh', anchor: 'target', meshId: 'vortex_pillar', textureId: 'tex_nm_fire_blade_aura', uvTile: [2, 1], uvScroll: [0.6, -2.2], colorHex: 0xff8c24, alpha: 0.88, hdr: 1.9, blendMode: 'additive', rotSpeedRad: 4.5, scaleStart: [0.85, 0.55, 0.85], scaleEnd: [1.95, 1.85, 1.95], yOffset: 0.05, delaySec: 0, durationSec: 0.38 },
    { kind: 'mesh', anchor: 'target', meshId: 'fluid_shock_disc', textureId: 'tex_nm_buddha_script_ring', uvTile: [1, 1], colorHex: 0xffd24c, alpha: 0.92, hdr: 1.9, blendMode: 'additive', rotSpeedRad: -1.8, scaleStart: [1.1, 1, 1.1], scaleEnd: [4.2, 1, 4.2], yOffset: 0.08, delaySec: 0, durationSec: 0.42 },
  ],
  nm_nhat_thiem_return: [
    // Khinh Cong [3] E return-to-origin shadow-step: golden flash-ring + ember puff at BOTH departure (origin) and arrival (target, #736 Fix #5).
    { kind: 'mesh', anchor: 'origin', meshId: 'fluid_shock_disc', textureId: 'tex_nm_slash_trail_gold', uvTile: [1, 1], colorHex: 0xffd858, alpha: 0.92, hdr: 1.9, blendMode: 'additive', rotSpeedRad: 5.2, scaleStart: [0.65, 1, 0.65], scaleEnd: [2.25, 1, 2.25], yOffset: 0.14, delaySec: 0, durationSec: 0.28 },
    { kind: 'orbit_billboards', anchor: 'origin', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffc642, alpha: 0.92, hdr: 1.85, blendMode: 'additive', rotSpeedRad: 4.5, scaleStart: [0.85, 0.85, 0.85], scaleEnd: [1.45, 1.45, 1.45], yOffset: 0.95, delaySec: 0, durationSec: 0.3, orbitCount: 3, orbitRadiusM: 0.55 },
    { kind: 'mesh', anchor: 'target', meshId: 'fluid_shock_disc', textureId: 'tex_nm_buddha_script_ring', uvTile: [1, 1], colorHex: 0xffe47a, alpha: 0.94, hdr: 1.95, blendMode: 'additive', rotSpeedRad: -4.2, scaleStart: [0.75, 1, 0.75], scaleEnd: [2.45, 1, 2.45], yOffset: 0.12, delaySec: 0.02, durationSec: 0.32 },
    { kind: 'orbit_billboards', anchor: 'target', meshId: null, textureId: 'tex_nm_ember_sparks', subuv: [2, 2], colorHex: 0xffd24c, alpha: 0.96, hdr: 1.95, blendMode: 'additive', rotSpeedRad: -4.8, scaleStart: [0.95, 0.95, 0.95], scaleEnd: [1.65, 1.65, 1.65], yOffset: 1.05, delaySec: 0.02, durationSec: 0.34, orbitCount: 3, orbitRadiusM: 0.62 },
  ],
  nm_khai_thien_cleave: KHAI_THIEN_LAYERS,
  nm_tu_bi_phap_tuong_roar: TU_BI_ROAR_LAYERS,
}

export const SABER_PRESET_IMPULSES: Readonly<Record<string, SaberPresetImpulseSpec>> = {
  nm_tu_bi_slash_1: { delaySec: 0.32, hitstopMs: 0, shakePx: 0, lightHex: 0xffd24c, lightRadiusM: 3.4, lightIntensity: 1.4 },
  nm_tu_bi_slash_2: { delaySec: 0.36, hitstopMs: 12, shakePx: 1.5, lightHex: 0xff9c24, lightRadiusM: 3.6, lightIntensity: 1.45 },
  nm_tu_bi_slash_3: { delaySec: 0.4, hitstopMs: 24, shakePx: 2.8, lightHex: 0xffd859, lightRadiusM: 4.6, lightIntensity: 1.6 },
  tl_tam_gioi_cleave: { delaySec: 0.08, hitstopMs: 20, shakePx: 2.6, lightHex: 0xff7d24, lightRadiusM: 4.0, lightIntensity: 1.25 },
  nm_phach_tuyet_full: { delaySec: 0.22, hitstopMs: 26, shakePx: 3.5, lightHex: 0xffd04a, lightRadiusM: 5.2, lightIntensity: 1.72 },
  nm_phach_tuyet_1: { delaySec: 0.15, hitstopMs: 10, shakePx: 1.6, lightHex: 0xffd04a, lightRadiusM: 4.4, lightIntensity: 1.55 },
  nm_phach_tuyet_2: { delaySec: 0.15, hitstopMs: 14, shakePx: 2.0, lightHex: 0xff8b25, lightRadiusM: 4.8, lightIntensity: 1.62 },
  nm_phach_tuyet_3: { delaySec: 0.15, hitstopMs: 26, shakePx: 3.5, lightHex: 0xff5233, lightRadiusM: 5.4, lightIntensity: 1.72 },
  nm_bat_phuong_charge_slash_1: { delaySec: 0.66, hitstopMs: 18, shakePx: 2.4, lightHex: 0xffd24c, lightRadiusM: 5.0, lightIntensity: 1.6 },
  nm_bat_phuong_melee_cleave: { delaySec: 0.34, hitstopMs: 24, shakePx: 3.0, lightHex: 0xffd24c, lightRadiusM: 5.4, lightIntensity: 1.65 },
  nm_bat_phuong_wave: { delaySec: 0.02, hitstopMs: 14, shakePx: 1.8, lightHex: 0xff9a1c, lightRadiusM: 4.8, lightIntensity: 1.45 },
  nm_bat_phuong_wave_hit: { delaySec: 0, hitstopMs: 14, shakePx: 2.0, lightHex: 0xffad24, lightRadiusM: 4.6, lightIntensity: 1.7 },
  nm_nhat_thiem_reappear_slash: { delaySec: 0.18, hitstopMs: 14, shakePx: 2.0, lightHex: 0xffe07a, lightRadiusM: 4.8, lightIntensity: 1.75 },
  nm_nhat_thiem_wave: { delaySec: 0.02, hitstopMs: 14, shakePx: 1.8, lightHex: 0xff9a1c, lightRadiusM: 4.8, lightIntensity: 1.45 },
  nm_nhat_thiem_return: { delaySec: 0, hitstopMs: 0, shakePx: 1.4, lightHex: 0xffd858, lightRadiusM: 4.8, lightIntensity: 1.65 },
  nm_khai_thien_cleave: { delaySec: NHIEN_MOC_KHAI_THIEN_CONTACT_SEC, hitstopMs: 55, shakePx: 7.0, lightHex: 0xff5233, lightRadiusM: 8.5, lightIntensity: 2.1 },
  nm_tu_bi_phap_tuong_roar: { delaySec: 0.98, hitstopMs: 45, shakePx: 6.0, lightHex: 0xffd04a, lightRadiusM: 8.0, lightIntensity: 2.0 },
}

export interface PhapTuongRig {
  readonly root: THREE.Group
  readonly scriptRingMesh: THREE.Mesh; readonly scriptRingMat: THREE.MeshBasicMaterial; readonly scriptRingGeo: THREE.PlaneGeometry
  readonly wispMeshes: readonly THREE.Mesh[]; readonly wispMat: THREE.MeshBasicMaterial; readonly wispGeo: THREE.PlaneGeometry
  readonly swastikaMesh: THREE.Mesh; readonly swastikaMat: THREE.MeshBasicMaterial; readonly swastikaGeo: THREE.PlaneGeometry
  fade01: number; swastikaFade01: number; elapsedSec: number
}

export function createSaberLayerMaterial(
  fallbackTex: THREE.Texture,
  blending: THREE.Blending = THREE.AdditiveBlending,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uNoiseMap: { value: fallbackTex }, uNoiseMode: { value: 0 },
      uCrescentMode: { value: 0 }, uHasNoise: { value: 0 },
      uUvTile: { value: new THREE.Vector2(1, 1) }, uNoiseTile: { value: new THREE.Vector2(1, 1) },
      uUvScroll: { value: new THREE.Vector2(0, 0) }, uSubUvRepeat: { value: new THREE.Vector2(1, 1) },
      uSubUvOffset: { value: new THREE.Vector2(0, 0) }, uColor: { value: new THREE.Color(0xffffff) },
      uEdgeColor: { value: new THREE.Color(0xff7d14) }, uCoreColor: { value: new THREE.Color(0xfff8c8) },
      uAlpha: { value: 0 }, uDissolve: { value: 0 }, uTime: { value: 0 },
    },
    vertexShader: NHIEN_MOC_VFX_VERT, fragmentShader: NHIEN_MOC_VFX_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending, toneMapped: false,
  })
}

export function createPhapTuongRig(assetBank: Ws3dVfxAssetBank): PhapTuongRig {
  const root = new THREE.Group()
  root.name = 'WS3D_PhapTuongHaloAndWisps'; root.visible = false; root.raycast = NOOP_RAYCAST

  // Delicate airy translucent golden Buddhist script halo behind Hero's shoulders (NO chunky donut or solid statue, #708 Fix #1).
  const scriptRingGeo = new THREE.PlaneGeometry(1.85, 1.85)
  const scriptRingMat = new THREE.MeshBasicMaterial({
    map: assetBank.getTexture('tex_nm_buddha_script_ring').texture,
    color: 0xe8a82c, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: true,
  })
  const scriptRingMesh = new THREE.Mesh(scriptRingGeo, scriptRingMat)
  scriptRingMesh.position.set(0, 1.65, -0.35); scriptRingMesh.renderOrder = 15; scriptRingMesh.raycast = NOOP_RAYCAST
  root.add(scriptRingMesh)

  // Subtle rising translucent golden Qi wisps floating gently around Hero's spectral shroud.
  const wispGeo = new THREE.PlaneGeometry(0.42, 0.42)
  const wispMat = new THREE.MeshBasicMaterial({
    map: assetBank.getTexture('tex_nm_ember_sparks').texture,
    color: 0xffb838, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: true,
  })
  const wispMeshes: THREE.Mesh[] = []
  for (let i = 0; i < 5; i += 1) {
    const m = new THREE.Mesh(wispGeo, wispMat)
    m.renderOrder = 18; m.raycast = NOOP_RAYCAST
    wispMeshes.push(m); root.add(m)
  }
  // Flat rotating golden Swastika ground aura beneath Hero's feet (groundAuraKind === 'swastika_golden', #726 Fix #3).
  const swastikaGeo = new THREE.PlaneGeometry(3.5, 3.5)
  swastikaGeo.rotateX(-Math.PI * 0.5)
  const swastikaMat = new THREE.MeshBasicMaterial({
    map: assetBank.getTexture('tex_nm_swastika_aura').texture,
    color: 0xffd24c, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, toneMapped: true,
  })
  const swastikaMesh = new THREE.Mesh(swastikaGeo, swastikaMat)
  swastikaMesh.visible = false; swastikaMesh.renderOrder = 11; swastikaMesh.raycast = NOOP_RAYCAST

  return { root, scriptRingMesh, scriptRingMat, scriptRingGeo, wispMeshes, wispMat, wispGeo, swastikaMesh, swastikaMat, swastikaGeo, fade01: 0, swastikaFade01: 0, elapsedSec: 0 }
}

export function applySaberAnchorOffset(
  mesh: THREE.Mesh, spec: SaberVfxLayerSpec, ax: number, ay: number, az: number, yawRad: number,
): void {
  const off = spec.localOffset
  if (!off) { mesh.position.set(ax, ay + spec.yOffset, az); return }
  const sinY = Math.sin(yawRad); const cosY = Math.cos(yawRad)
  mesh.position.set(ax - off[0] * cosY + off[2] * sinY, ay + spec.yOffset + off[1], az + off[0] * sinY + off[2] * cosY)
}

export function applySaberMeshPose(
  mesh: THREE.Mesh, spec: SaberVfxLayerSpec, ax: number, ay: number, az: number, heroAimYawRad: number, elapsedSec: number, t: number,
): void {
  applySaberAnchorOffset(mesh, spec, ax, ay, az, heroAimYawRad)
  const tilt = spec.tiltDeg
  TMP_EULER.set((tilt?.[0] ?? 0) * DEG2RAD, heroAimYawRad + (tilt?.[1] ?? 0) * DEG2RAD, (tilt?.[2] ?? 0) * DEG2RAD, 'YXZ')
  TMP_TILT_QUAT.setFromEuler(TMP_EULER)
  const startYaw = spec.startYawRad ?? 0
  const localYaw = spec.endYawRad !== undefined
    ? startYaw + (spec.endYawRad - startYaw) * t
    : startYaw + elapsedSec * spec.rotSpeedRad
  TMP_SPIN_QUAT.setFromAxisAngle(UP_AXIS, localYaw)
  mesh.quaternion.copy(TMP_TILT_QUAT).multiply(TMP_SPIN_QUAT)
}
