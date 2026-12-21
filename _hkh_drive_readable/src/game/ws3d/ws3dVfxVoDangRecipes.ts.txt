// Declarative 3D VFX shader, envelope math, and preset recipes for Vo Dang #1:
// Thai Cuc Vo Chieu (wudang_thai_cuc_vo_chieu, sword).
// Uses THREE.NormalBlending (toneMapped: false, depthWrite: false, renderOrder >= 24)
// on all primary Yin-Yang Taiji diagrams so contrast stays razor-sharp in bright noon sunlight.

import * as THREE from 'three'

const DEG2RAD = Math.PI / 180
const UP_AXIS = new THREE.Vector3(0, 1, 0)
const TMP_EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const TMP_TILT_QUAT = new THREE.Quaternion()
const TMP_SPIN_QUAT = new THREE.Quaternion()

const VO_DANG_VFX_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const VO_DANG_VFX_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uNoiseMap;
uniform float uCrescentMode;
uniform float uRibbonFeatherMode;
uniform float uDissolveMode;
uniform float uHasNoise;
uniform vec2 uUvTile;
uniform vec2 uUvScroll;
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
    float wisp = uHasNoise > 0.5 ? texture2D(uNoiseMap, vec2(vUv.x * 2.2 - uTime * 1.3, vUv.y * 1.6 - uTime * 2.0)).r : 0.55;
    float innerEdge = smoothstep(0.0, 0.24, vUv.y + (wisp - 0.5) * 0.12);
    float outerEdge = 1.0 - smoothstep(0.95, 1.0, vUv.y);
    float bellyMix = smoothstep(0.18, 0.58, vUv.y);
    float coreMix = smoothstep(0.70, 0.92, vUv.y);
    vec3 cRgb = mix(uEdgeColor, uColor, bellyMix);
    cRgb = mix(cRgb, uCoreColor, coreMix) * mix(0.96, 1.12, coreMix);
    float cAlpha = clamp(hornFade * innerEdge * outerEdge * uAlpha, 0.0, 1.0);
    if (cAlpha < 0.008) discard;
    gl_FragColor = vec4(cRgb, cAlpha);
    return;
  }
  vec2 uvMain = vUv * uUvTile + uUvScroll * uTime;
  if (uRibbonFeatherMode > 0.5) {
    uvMain.x = fract(uvMain.x);
  }
  vec4 tex = texture2D(uMap, uvMain);
  float mask = tex.a;
  if (uRibbonFeatherMode > 0.5) {
    float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
    float sideFade = pow(max(0.0, sin(vUv.y * 3.14159265)), 0.8);
    mask *= endFade * sideFade;
  }
  if (uDissolveMode > 0.5 && uHasNoise > 0.5 && uDissolve > 0.001) {
    float n = texture2D(uNoiseMap, vUv * 1.5).r;
    mask *= smoothstep(uDissolve, uDissolve + 0.28, n + 0.28 * (1.0 - uDissolve));
  }
  float alpha = clamp(mask * uAlpha, 0.0, 1.0);
  if (alpha < 0.008) discard;
  vec3 rgb = tex.rgb * uColor;
  gl_FragColor = vec4(rgb, alpha);
}`

export type VoDangLayerKind = 'flat_ground' | 'billboard' | 'mesh'
export type VoDangAnchorKind = 'hero' | 'origin' | 'midpoint' | 'target'
export type VoDangEnvelopeKind = 'linear' | 'open_hold_fade' | 'ascend_shrink' | 'open_then_close'

export interface VoDangVfxLayerSpec {
  readonly kind: VoDangLayerKind
  readonly anchor: VoDangAnchorKind
  readonly envelope: VoDangEnvelopeKind
  readonly meshId: string | null
  readonly textureId: string
  readonly noiseTextureId?: string
  readonly colorHex: number
  readonly edgeHex?: number
  readonly coreHex?: number
  readonly alpha: number
  readonly hdr: number
  readonly blendMode: 'alpha' | 'additive'
  readonly renderOrder: number
  readonly uvTile?: readonly [number, number]
  readonly uvScroll?: readonly [number, number]
  readonly rotSpeedRad: number
  readonly startYawRad?: number
  readonly endYawRad?: number
  readonly alignToEventAim?: boolean
  readonly localOffset?: readonly [number, number, number]
  readonly tiltDeg?: readonly [number, number, number]
  readonly scaleStart: readonly [number, number, number]
  readonly scalePeak?: number
  readonly openDurationSec?: number
  readonly scaleEnd: readonly [number, number, number]
  readonly yOffset: number
  readonly yEndOffset?: number
  readonly delaySec: number
  readonly durationSec: number
}

export interface VoDangPresetImpulseSpec {
  readonly delaySec: number
  readonly hitstopMs: number
  readonly shakePx: number
  readonly lightHex: number
  readonly lightRadiusM: number
  readonly lightIntensity: number
  readonly spawnQuyNhatCrater?: boolean
}

export const VO_DANG_PRESET_LAYERS: Readonly<Record<string, readonly VoDangVfxLayerSpec[]>> = {
  // [1] Pure "Vo Chieu" swordplay: ZERO slash arcs or hero ribbons on swing!
  // Lac Anh two-sided world-aligned chest-high midway Taiji open (f07) & 3D crossed-plane bisect cleave (f21), plus legacy Hit 1 & Hit 2 aliases.
  vd_thai_cuc_auto_silent: [],
  vd_thai_cuc_slash_1: [],
  vd_thai_cuc_slash_2: [],
  // Every-3rd-cast climax for Vo Dang Thai Cuc Kiem & Thai Cuc Quyen (split cleanly for Slice C bespoke art):
  // 3.5m wash-ink Taiji diagram with NormalBlending & hdr <= 0.85 (sumi-e dark/translucent, never white bloom!).
  vd_thai_cuc_kiem_climax: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_tho_taiji_ink',
      noiseTextureId: 'tex_vd_ink_dissolve_noise', colorHex: 0xd8e4ee, alpha: 0.86, hdr: 0.82, blendMode: 'alpha',
      renderOrder: 25, rotSpeedRad: 1.45, scaleStart: [0.85, 1.0, 0.85], scaleEnd: [3.5, 1.0, 3.5],
      yOffset: 0.055, delaySec: 0, durationSec: 0.68,
    },
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_then_close', meshId: null, textureId: 'tex_vd_tai_chi_yinyang',
      colorHex: 0xc2e0f4, alpha: 0.80, hdr: 0.85, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -1.9,
      scaleStart: [0.55, 1.0, 0.55], scalePeak: 2.35, openDurationSec: 0.22, scaleEnd: [0.35, 1.0, 0.35],
      yOffset: 0.065, delaySec: 0.02, durationSec: 0.62,
    },
  ],
  vd_thai_cuc_quyen_climax: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_tho_taiji_ink',
      noiseTextureId: 'tex_vd_ink_dissolve_noise', colorHex: 0xe6e0d2, alpha: 0.86, hdr: 0.82, blendMode: 'alpha',
      renderOrder: 25, rotSpeedRad: -1.25, scaleStart: [0.85, 1.0, 0.85], scaleEnd: [3.5, 1.0, 3.5],
      yOffset: 0.055, delaySec: 0, durationSec: 0.68,
    },
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_then_close', meshId: null, textureId: 'tex_vd_tai_chi_yinyang',
      colorHex: 0xdad4c6, alpha: 0.78, hdr: 0.85, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 1.65,
      scaleStart: [0.55, 1.0, 0.55], scalePeak: 2.35, openDurationSec: 0.22, scaleEnd: [0.35, 1.0, 0.35],
      yOffset: 0.065, delaySec: 0.02, durationSec: 0.62,
    },
  ],
  vd_thai_cuc_climax_diagram: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_hold_fade', meshId: null, textureId: 'tex_tho_taiji_ink',
      noiseTextureId: 'tex_vd_ink_dissolve_noise', colorHex: 0xd8e4ee, alpha: 0.86, hdr: 0.82, blendMode: 'alpha',
      renderOrder: 25, rotSpeedRad: 1.35, scaleStart: [0.85, 1.0, 0.85], scaleEnd: [3.5, 1.0, 3.5],
      yOffset: 0.055, delaySec: 0, durationSec: 0.68,
    },
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_then_close', meshId: null, textureId: 'tex_vd_tai_chi_yinyang',
      colorHex: 0xcbd8e4, alpha: 0.78, hdr: 0.85, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: -1.8,
      scaleStart: [0.55, 1.0, 0.55], scalePeak: 2.35, openDurationSec: 0.22, scaleEnd: [0.35, 1.0, 0.35],
      yOffset: 0.065, delaySec: 0.02, durationSec: 0.62,
    },
  ],
  vd_thai_cuc_hit1_ground_bloom: [],
  vd_thai_cuc_hit2_sword_ascend: [],
  vd_lac_anh_open_taiji: [],
  vd_lac_anh_cleave_taiji: [
    {
      kind: 'mesh', anchor: 'midpoint', envelope: 'linear', meshId: null, textureId: 'tex_util_radial_glow',
      colorHex: 0xfff6cf, alpha: 0.92, hdr: 1.55, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 0, alignToEventAim: true,
      scaleStart: [0.13, 1.74, 1.0], scaleEnd: [0.025, 2.08, 1.0], yOffset: 1.22, yEndOffset: 1.08, delaySec: 0, durationSec: 0.22,
    },
    {
      kind: 'mesh', anchor: 'midpoint', envelope: 'linear', meshId: null, textureId: 'tex_util_radial_glow',
      colorHex: 0xfffdf0, alpha: 0.88, hdr: 1.45, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 0, alignToEventAim: true,
      tiltDeg: [0, 90, 0], scaleStart: [0.11, 1.70, 1.0], scaleEnd: [0.02, 2.04, 1.0], yOffset: 1.22, yEndOffset: 1.08, delaySec: 0, durationSec: 0.20,
    },
    {
      kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_hit_spark_cross',
      colorHex: 0xffe892, alpha: 0.92, hdr: 1.65, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 0.8,
      scaleStart: [0.78, 0.78, 0.78], scaleEnd: [1.38, 1.38, 1.38], yOffset: 1.05, delaySec: 0, durationSec: 0.20,
    },
  ],

  // [3] E Luu Van enemy underfoot open-then-close Taiji (vd_luu_van_glide migrated to HD-2D Ws3dVfxThanPhapController).
  vd_luu_van_foot_tai_chi: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_then_close', meshId: null, textureId: 'tex_vd_tai_chi_yinyang',
      colorHex: 0xffffff, alpha: 0.96, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 3.6,
      scaleStart: [0.25, 1.0, 0.25], scalePeak: 2.35, openDurationSec: 0.26, scaleEnd: [0.12, 1.0, 0.12],
      yOffset: 0.05, delaySec: 0, durationSec: 0.62,
    },
  ],

  // [4] R Pha Chieu Vo Nga bursts: single directional Vital shatter & 4-Vital Grand Array Quy Nhat detonation.
  vd_pha_chieu_vital_hit: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_vd_pha_chieu_vital',
      colorHex: 0xffffff, alpha: 0.98, hdr: 1.0, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, alignToEventAim: true,
      localOffset: [0, 0, 0.26], scaleStart: [2.35, 1.0, 2.35], scaleEnd: [3.55, 1.0, 3.55], yOffset: 0.06, delaySec: 0, durationSec: 0.34,
    },
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_vd_pha_chieu_vital',
      colorHex: 0xfff6c4, alpha: 0.88, hdr: 1.0, blendMode: 'alpha', renderOrder: 26, rotSpeedRad: 0, alignToEventAim: true,
      localOffset: [0, 0, 0.36], scaleStart: [1.85, 1.0, 1.85], scaleEnd: [2.85, 1.0, 2.85], yOffset: 0.92, delaySec: 0, durationSec: 0.26,
    },
    {
      kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_hit_spark_cross',
      colorHex: 0xffe885, alpha: 0.98, hdr: 1.95, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 1.2,
      localOffset: [0, 0, 0.56], scaleStart: [1.25, 1.25, 1.25], scaleEnd: [2.25, 2.25, 2.25], yOffset: 1.08, delaySec: 0, durationSec: 0.24,
    },
  ],
  vd_thai_cuc_quy_nhat: [
    {
      kind: 'flat_ground', anchor: 'target', envelope: 'open_then_close', meshId: null, textureId: 'tex_vd_tai_chi_yinyang',
      colorHex: 0xffffff, alpha: 0.98, hdr: 1.0, blendMode: 'alpha', renderOrder: 25, rotSpeedRad: 6.4,
      scaleStart: [0.95, 1.0, 0.95], scalePeak: 3.8, openDurationSec: 0.24, scaleEnd: [0.14, 1.0, 0.14],
      yOffset: 0.05, delaySec: 0, durationSec: 0.56,
    },
    {
      kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'fluid_shock_disc', textureId: 'tex_vd_airflow_ring',
      colorHex: 0xf2c955, alpha: 0.84, hdr: 1.25, blendMode: 'additive', renderOrder: 24, rotSpeedRad: -2.2,
      scaleStart: [0.6, 1.0, 0.6], scaleEnd: [1.95, 1.0, 1.95], yOffset: 0.06, delaySec: 0.46, durationSec: 0.46,
    },
    {
      kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'shockwave_ring', textureId: 'tex_kim_vajra_ring',
      colorHex: 0xffd86b, alpha: 0.88, hdr: 1.28, blendMode: 'additive', renderOrder: 25, rotSpeedRad: 2.6,
      scaleStart: [0.6, 0.5, 0.6], scaleEnd: [1.85, 0.9, 1.85], yOffset: 0.08, delaySec: 0.46, durationSec: 0.44,
    },
    {
      kind: 'mesh', anchor: 'target', envelope: 'linear', meshId: 'vortex_pillar', textureId: 'tex_vd_luu_van_ribbon',
      colorHex: 0xf6ebd0, alpha: 0.92, hdr: 1.0, blendMode: 'alpha', renderOrder: 26,
      uvTile: [2, 1], uvScroll: [0.8, -1.9], rotSpeedRad: 4.8,
      scaleStart: [0.55, 0.35, 0.55], scaleEnd: [1.55, 1.65, 1.55], yOffset: 0.05, delaySec: 0.46, durationSec: 0.48,
    },
    {
      kind: 'billboard', anchor: 'target', envelope: 'linear', meshId: null, textureId: 'tex_hit_spark_cross',
      colorHex: 0xfff0a6, alpha: 0.98, hdr: 2.05, blendMode: 'additive', renderOrder: 27, rotSpeedRad: 1.2,
      scaleStart: [1.8, 1.8, 1.8], scaleEnd: [3.6, 3.6, 3.6], yOffset: 1.22, delaySec: 0.46, durationSec: 0.3,
    },
  ],
}

export const VO_DANG_PRESET_IMPULSES: Readonly<Record<string, VoDangPresetImpulseSpec>> = {
  vd_thai_cuc_kiem_climax: { delaySec: 0, hitstopMs: 24, shakePx: 3.0, lightHex: 0xc2e0f4, lightRadiusM: 4.2, lightIntensity: 0.95 },
  vd_thai_cuc_quyen_climax: { delaySec: 0, hitstopMs: 24, shakePx: 3.0, lightHex: 0xe2d8c5, lightRadiusM: 4.2, lightIntensity: 0.95 },
  vd_thai_cuc_climax_diagram: { delaySec: 0, hitstopMs: 24, shakePx: 3.0, lightHex: 0xcfdce8, lightRadiusM: 4.2, lightIntensity: 0.95 },
  vd_thai_cuc_hit1_ground_bloom: { delaySec: 0, hitstopMs: 12, shakePx: 1.6, lightHex: 0xcff5ea, lightRadiusM: 3.8, lightIntensity: 1.4 },
  vd_thai_cuc_hit2_sword_ascend: { delaySec: 0.42, hitstopMs: 18, shakePx: 2.2, lightHex: 0xffe88c, lightRadiusM: 4.2, lightIntensity: 1.55 },
  vd_lac_anh_open_taiji: { delaySec: 0, hitstopMs: 0, shakePx: 0, lightHex: 0xdcf5ec, lightRadiusM: 3.2, lightIntensity: 1.2 },
  vd_lac_anh_cleave_taiji: { delaySec: 0, hitstopMs: 18, shakePx: 2.4, lightHex: 0xffe896, lightRadiusM: 4.4, lightIntensity: 1.65 },
  vd_luu_van_foot_tai_chi: { delaySec: 0, hitstopMs: 10, shakePx: 1.4, lightHex: 0xd8f5ec, lightRadiusM: 3.6, lightIntensity: 1.4 },
  vd_pha_chieu_vital_hit: { delaySec: 0, hitstopMs: 26, shakePx: 3.2, lightHex: 0xffe885, lightRadiusM: 4.8, lightIntensity: 1.75 },
  vd_thai_cuc_quy_nhat: { delaySec: 0.46, hitstopMs: 48, shakePx: 5.8, lightHex: 0xf2c955, lightRadiusM: 7.5, lightIntensity: 2.05, spawnQuyNhatCrater: true },
}

export function createVoDangLayerMaterial(
  fallbackTex: THREE.Texture,
  blending: THREE.Blending = THREE.NormalBlending,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uNoiseMap: { value: fallbackTex },
      uCrescentMode: { value: 0 },
      uRibbonFeatherMode: { value: 0 },
      uDissolveMode: { value: 0 },
      uHasNoise: { value: 0 },
      uUvTile: { value: new THREE.Vector2(1, 1) },
      uUvScroll: { value: new THREE.Vector2(0, 0) },
      uColor: { value: new THREE.Color(0xffffff) },
      uEdgeColor: { value: new THREE.Color(0x4fc4b4) },
      uCoreColor: { value: new THREE.Color(0xf8fff6) },
      uAlpha: { value: 0 },
      uDissolve: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: VO_DANG_VFX_VERT,
    fragmentShader: VO_DANG_VFX_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending,
    toneMapped: false,
  })
}

export interface VoDangEnvelopeState {
  readonly scaleX: number; readonly scaleY: number; readonly scaleZ: number
  readonly alpha01: number; readonly dissolve01: number
}

function evalOpenHoldFade(spec: VoDangVfxLayerSpec, t: number): VoDangEnvelopeState {
  const openU = t < 0.38 ? 1 - Math.pow(1 - t / 0.38, 2.2) : 1
  const sc = spec.scaleStart[0] + (spec.scaleEnd[0] - spec.scaleStart[0]) * openU
  const fade = Math.min(1, t / 0.1) * (t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1)
  const dissolve01 = t > 0.68 ? ((t - 0.68) / 0.32) * 0.85 : 0
  return { scaleX: sc, scaleY: 1, scaleZ: sc, alpha01: spec.alpha * fade, dissolve01 }
}

function evalAscendShrink(spec: VoDangVfxLayerSpec, t: number): VoDangEnvelopeState {
  const peak = spec.scalePeak ?? spec.scaleStart[0]
  const sc = t <= 0.22
    ? spec.scaleStart[0] + (peak - spec.scaleStart[0]) * (t / 0.22)
    : peak + (spec.scaleEnd[0] - peak) * Math.pow((t - 0.22) / 0.78, 1.15)
  const fade = Math.min(1, t / 0.08) * (t > 0.86 ? Math.max(0, (1 - t) / 0.14) : 1)
  return { scaleX: sc, scaleY: sc, scaleZ: sc, alpha01: spec.alpha * fade, dissolve01: 0 }
}

function evalOpenThenClose(spec: VoDangVfxLayerSpec, elapsedSec: number, durationSec: number, t: number): VoDangEnvelopeState {
  const openDur = Math.max(0.05, Math.min(durationSec - 0.05, spec.openDurationSec ?? durationSec * 0.42))
  const peak = spec.scalePeak ?? spec.scaleStart[0]
  let sc = peak
  if (elapsedSec <= openDur) {
    sc = spec.scaleStart[0] + (peak - spec.scaleStart[0]) * (1 - Math.pow(1 - elapsedSec / openDur, 2.0))
  } else {
    const u = Math.min(1, (elapsedSec - openDur) / Math.max(0.05, durationSec - openDur))
    sc = peak + (spec.scaleEnd[0] - peak) * (u * u * (3 - 2 * u))
  }
  const fade = Math.min(1, t / 0.08) * (t > 0.88 ? Math.max(0, (1 - t) / 0.12) : 1)
  return { scaleX: sc, scaleY: 1, scaleZ: sc, alpha01: spec.alpha * fade, dissolve01: 0 }
}

export function computeVoDangEnvelopeState(
  spec: VoDangVfxLayerSpec, elapsedSec: number, durationSec: number,
): VoDangEnvelopeState {
  const t = Math.max(0, Math.min(1, elapsedSec / durationSec))
  if (spec.envelope === 'open_hold_fade') return evalOpenHoldFade(spec, t)
  if (spec.envelope === 'ascend_shrink') return evalAscendShrink(spec, t)
  if (spec.envelope === 'open_then_close') return evalOpenThenClose(spec, elapsedSec, durationSec, t)
  const s0 = spec.scaleStart; const s1 = spec.scaleEnd
  const fade = Math.min(1, t / 0.12) * (t > 0.65 ? Math.max(0, (1 - t) / 0.35) : 1)
  return {
    scaleX: s0[0] + (s1[0] - s0[0]) * t,
    scaleY: s0[1] + (s1[1] - s0[1]) * t,
    scaleZ: s0[2] + (s1[2] - s0[2]) * t,
    alpha01: spec.alpha * fade,
    dissolve01: 0,
  }
}

export function applyVoDangMeshOrientation(
  mesh: THREE.Mesh,
  spec: VoDangVfxLayerSpec,
  baseYawRad: number,
  elapsedSec: number,
  t: number,
): void {
  const tilt = spec.tiltDeg
  TMP_EULER.set((tilt?.[0] ?? 0) * DEG2RAD, baseYawRad + (tilt?.[1] ?? 0) * DEG2RAD, (tilt?.[2] ?? 0) * DEG2RAD, 'YXZ')
  TMP_TILT_QUAT.setFromEuler(TMP_EULER)
  const startYaw = spec.startYawRad ?? 0
  const localYaw = spec.endYawRad !== undefined
    ? startYaw + (spec.endYawRad - startYaw) * t
    : startYaw + elapsedSec * spec.rotSpeedRad
  TMP_SPIN_QUAT.setFromAxisAngle(UP_AXIS, localYaw)
  mesh.quaternion.copy(TMP_TILT_QUAT).multiply(TMP_SPIN_QUAT)
}
