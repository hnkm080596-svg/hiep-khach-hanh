// Rig2D v4 math, 5-texture ShaderMaterial batch, HalfFloat offscreen targets, lit billboards, outline/dissolve/xray shaders.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { COMPASS_TO_YAW_RAD, RIG2D_COMPASS_DIRECTIONS, snapDir8, snapDir8Index } from './ws3dRig2dPlayback'

export { RIG2D_COMPASS_DIRECTIONS, snapDir8, snapDir8Index }

export const RIG2D_SPAN_M = 5.6123
export const RIG2D_RES_PX = 176
export const RIG2D_BUST_RES_PX = 176
export const RIG2D_BUST_SPAN_M = 5.6123
export const RIG2D_BUST_CAM_CENTER_Y = 1.02
export const RIG2D_TEXEL_M = RIG2D_SPAN_M / RIG2D_RES_PX
export const RIG2D_CAM_CENTER_Y = 1.02
// Counter-tilts the billboard perpendicular to the 20.6 deg world camera pitch (baked sprites use 6.0 deg elevation).
export const RIG2D_WORLD_ELEV_RAD = THREE.MathUtils.degToRad(20.6)
export const RIG2D_Y_COMP_SCALE = 1.0
export const RIG2D_DISPLAY_CENTER_Y = RIG2D_CAM_CENTER_Y * RIG2D_Y_COMP_SCALE

export const HERO_RIG2D_CLIPS = {
  IDLE: 'idle',
  IDLE_RELAXED_01: 'idle_relaxed_01',
  IDLE_RELAXED_03: 'idle_relaxed_03',
  WALK: 'walk',
  RUN: 'run',
  RUN_STOP: 'run_stop',
  REST: 'rest',
  REST_ENTER: 'rest_enter',
  REST_EXIT: 'rest_exit',
  DRILL_NOI_CONG: 'drill_noi_cong',
  DRILL_NGANH_CONG: 'drill_nganh_cong',
  DRILL_DOC_SACH: 'drill_doc_sach',
  DRILL_NHAN_NHI_CONG: 'drill_nhan_nhi_cong',
  DRILL_KHINH_CONG: 'drill_khinh_cong',
  ART_CAU_CA: 'art_cau_ca',
  ART_CAU_CA_WAIT: 'art_cau_ca_wait',
  SIT_ENTER: 'sit_enter',
  SIT_EXIT: 'sit_exit',
  ART_CAM_NGHE: 'art_cam_nghe',
  ART_KY_NGHE: 'art_ky_nghe',
  ART_Y_THUAT: 'art_y_thuat',
  ART_DOC_THUAT: 'art_doc_thuat',
  CROUCH_ENTER: 'crouch_enter',
  ART_TRONG_DUOC: 'art_trong_duoc',
  CROUCH_EXIT: 'crouch_exit',
  FORGE_ENTER: 'forge_enter',
  ART_CONG_TUONG: 'art_cong_tuong',
  FORGE_EXIT: 'forge_exit',
  ART_TUU_NGHE: 'art_tuu_nghe',
  ART_KHAI_KHOANG: 'art_khai_khoang',
  DRILL_WEAPON_QUYEN: 'drill_weapon_quyen',
  DRILL_WEAPON_KIEM: 'drill_weapon_kiem',
  DRILL_WEAPON_DAO: 'drill_weapon_dao',
  DRILL_WEAPON_CON: 'drill_weapon_con',
  DRILL_WEAPON_AMKHI: 'drill_weapon_amkhi',
  DRILL_WEAPON_AMLUAT: 'drill_weapon_amluat',
  JUMP_START: 'jump_start',
  JUMP_AIR: 'jump_air',
  JUMP_BACKFLIP: 'jump_backflip',
  JUMP_LAND: 'jump_land',
  DRAW_WEAPON: 'draw_weapon',
  SHEATH_WEAPON: 'sheath_weapon',
} as const

export function computeRig2dTexelM(spanM = RIG2D_SPAN_M, resPx = RIG2D_RES_PX): number {
  return resPx > 0 && spanM > 0 ? spanM / resPx : RIG2D_TEXEL_M
}
export function computeRig2dDisplayCenterY(camCenterY = RIG2D_CAM_CENTER_Y): number {
  return camCenterY * RIG2D_Y_COMP_SCALE
}

const RIG2D_XRAY_COLOR_HEX = 0x5ce8cc
export const RIG2D_XRAY_OPACITY = 0.54
export const RIG2D_XRAY_RENDER_ORDER = 25

const RIG2D_OUTLINE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const RIG2D_OUTLINE_FRAG = /* glsl */ `
uniform sampler2D uRawMap;
uniform vec2 uTexelSize;
uniform float uDissolveMode;
uniform float uDissolveCutV;
uniform float uDissolveTime;
uniform float uDissolveFlash;
uniform vec3 uDissolveRimCore;
uniform vec3 uDissolveRimGlow;
varying vec2 vUv;

float isRawOpaque(vec2 uv) {
  return step(0.5, texture2D(uRawMap, uv).a);
}

float willBeOpaque(vec2 uv) {
  if (isRawOpaque(uv) > 0.5) return 1.0;
  float n = isRawOpaque(uv + vec2(-uTexelSize.x, 0.0))
    + isRawOpaque(uv + vec2(uTexelSize.x, 0.0))
    + isRawOpaque(uv + vec2(0.0, uTexelSize.y))
    + isRawOpaque(uv + vec2(0.0, -uTexelSize.y));
  return step(0.5, n);
}

vec3 pickMedoidNeighbor(vec4 cL, vec4 cR, vec4 cU, vec4 cD, float sL, float sR, float sU, float sD) {
  vec3 bestCol = cU.rgb;
  float bestScore = 1e9;
  if (sU > 0.5) {
    float d = 0.0;
    if (sL > 0.5) { vec3 df = cU.rgb - cL.rgb; d += dot(df, df); }
    if (sR > 0.5) { vec3 df = cU.rgb - cR.rgb; d += dot(df, df); }
    if (sD > 0.5) { vec3 df = cU.rgb - cD.rgb; d += dot(df, df); }
    bestScore = d;
    bestCol = cU.rgb;
  }
  if (sL > 0.5) {
    float d = 0.0;
    if (sU > 0.5) { vec3 df = cL.rgb - cU.rgb; d += dot(df, df); }
    if (sR > 0.5) { vec3 df = cL.rgb - cR.rgb; d += dot(df, df); }
    if (sD > 0.5) { vec3 df = cL.rgb - cD.rgb; d += dot(df, df); }
    if (d < bestScore) { bestScore = d; bestCol = cL.rgb; }
  }
  if (sR > 0.5) {
    float d = 0.0;
    if (sU > 0.5) { vec3 df = cR.rgb - cU.rgb; d += dot(df, df); }
    if (sL > 0.5) { vec3 df = cR.rgb - cL.rgb; d += dot(df, df); }
    if (sD > 0.5) { vec3 df = cR.rgb - cD.rgb; d += dot(df, df); }
    if (d < bestScore) { bestScore = d; bestCol = cR.rgb; }
  }
  if (sD > 0.5) {
    float d = 0.0;
    if (sU > 0.5) { vec3 df = cD.rgb - cU.rgb; d += dot(df, df); }
    if (sL > 0.5) { vec3 df = cD.rgb - cL.rgb; d += dot(df, df); }
    if (sR > 0.5) { vec3 df = cD.rgb - cR.rgb; d += dot(df, df); }
    if (d < bestScore) { bestScore = d; bestCol = cD.rgb; }
  }
  return bestCol;
}

void main() {
  vec4 center = texture2D(uRawMap, vUv);
  vec4 outCol;
  if (center.a > 0.5) {
    outCol = vec4(center.rgb, 1.0);
  } else {
    vec4 cL = texture2D(uRawMap, vUv + vec2(-uTexelSize.x, 0.0));
    vec4 cR = texture2D(uRawMap, vUv + vec2( uTexelSize.x, 0.0));
    vec4 cU = texture2D(uRawMap, vUv + vec2(0.0,  uTexelSize.y));
    vec4 cD = texture2D(uRawMap, vUv + vec2(0.0, -uTexelSize.y));
    float sL = step(0.5, cL.a);
    float sR = step(0.5, cR.a);
    float sU = step(0.5, cU.a);
    float sD = step(0.5, cD.a);
    float n4 = sL + sR + sU + sD;
    if (n4 < 0.5) {
      float trapped = willBeOpaque(vUv + vec2(-uTexelSize.x, 0.0))
        * willBeOpaque(vUv + vec2( uTexelSize.x, 0.0))
        * willBeOpaque(vUv + vec2(0.0,  uTexelSize.y))
        * willBeOpaque(vUv + vec2(0.0, -uTexelSize.y));
      if (trapped < 0.5) discard;
      outCol = vec4(0.0110, 0.0079, 0.0065, 1.0);
    } else {
      bool opposingH = (sL > 0.5 && sR > 0.5);
      bool opposingV = (sU > 0.5 && sD > 0.5);
      float sL2 = step(0.5, texture2D(uRawMap, vUv + vec2(-2.0 * uTexelSize.x, 0.0)).a);
      float sR2 = step(0.5, texture2D(uRawMap, vUv + vec2( 2.0 * uTexelSize.x, 0.0)).a);
      float sU2 = step(0.5, texture2D(uRawMap, vUv + vec2(0.0,  2.0 * uTexelSize.y)).a);
      float sD2 = step(0.5, texture2D(uRawMap, vUv + vec2(0.0, -2.0 * uTexelSize.y)).a);
      bool enclosed =
        (sL > 0.5 || sL2 > 0.5) && (sR > 0.5 || sR2 > 0.5) && (sU > 0.5 || sU2 > 0.5) && (sD > 0.5 || sD2 > 0.5);
      if (opposingH || opposingV || n4 >= 3.0 || enclosed) {
        // Fill 1-2px interior joint gaps with the exact color-medoid opaque cardinal neighbor (zero blending).
        outCol = vec4(pickMedoidNeighbor(cL, cR, cU, cD, sL, sR, sU, sD), 1.0);
      } else {
        // Exterior-only 1px linear ink border corresponding to sRGB #1b1613.
        outCol = vec4(0.0110, 0.0079, 0.0065, 1.0);
      }
    }
  }
  if (uDissolveMode > 2.5) discard;
  if (uDissolveMode > 0.5) {
    float dEdgeSpan = smoothstep(0.0, 0.08, uDissolveCutV) * smoothstep(1.04, 0.94, uDissolveCutV);
    float dNx = clamp((vUv.x - 0.5) * 2.0, -1.0, 1.0);
    float dCyl = (sqrt(max(0.0, 1.0 - dNx * dNx)) - 0.45) * 0.085;
    float dWave = sin(vUv.x * 22.0 + uDissolveTime * 16.0) * 0.018;
    vec2 dCell = floor(vUv * 44.0);
    float dNoise = (fract(sin(dot(dCell, vec2(127.1, 311.7))) * 43758.5453) - 0.5) * 0.078;
    float effCutV = uDissolveCutV + (dCyl + dWave + dNoise) * dEdgeSpan;
    if (vUv.y > effCutV) discard;
    float dist = max(0.0, effCutV - vUv.y);
    float rimGlow = smoothstep(0.105, 0.0, dist);
    float rimCore = smoothstep(0.032, 0.0, dist);
    outCol.rgb = mix(outCol.rgb, uDissolveRimGlow, rimGlow * 0.88);
    outCol.rgb = mix(outCol.rgb, uDissolveRimCore, rimCore);
  }
  if (uDissolveFlash > 0.001) {
    float f = clamp(uDissolveFlash, 0.0, 1.0);
    vec3 flashTint = mix(uDissolveRimGlow, uDissolveRimCore, f * f);
    outCol.rgb = mix(outCol.rgb, flashTint, f * 0.72);
  }
  gl_FragColor = outCol;
  #include <colorspace_fragment>
}
`

const RIG2D_BATCH_VERT = /* glsl */ `
attribute float aTexIdx;
varying vec2 vUv;
varying float vTexIdx;
void main() { vUv = uv; vTexIdx = aTexIdx; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const RIG2D_BATCH_FRAG = /* glsl */ `
uniform sampler2D uTex0;
uniform sampler2D uTex1;
uniform sampler2D uTex2;
uniform sampler2D uTex3;
uniform sampler2D uTex4;
varying vec2 vUv;
varying float vTexIdx;
void main() {
  vec4 c;
  if (vTexIdx < 0.5) c = texture2D(uTex0, vUv);
  else if (vTexIdx < 1.5) c = texture2D(uTex1, vUv);
  else if (vTexIdx < 2.5) c = texture2D(uTex2, vUv);
  else if (vTexIdx < 3.5) c = texture2D(uTex3, vUv);
  else c = texture2D(uTex4, vUv);
  if (c.a <= 0.01) discard;
  gl_FragColor = c;
}
`

const RIG2D_JADE_XRAY_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec4 clipPos = projectionMatrix * mvPosition;
  clipPos.z -= 4.0e-6 * clipPos.w;
  gl_Position = clipPos;
}
`

const RIG2D_JADE_XRAY_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float a = texture2D(uMap, vUv).a;
  if (a <= 0.5 || uOpacity <= 0.01) discard;
  gl_FragColor = vec4(uColor, uOpacity);
}
`

export function createRig2dOutlineMaterial(
  rawMap: THREE.Texture,
  resPx = RIG2D_RES_PX,
): THREE.ShaderMaterial {
  const safeRes = Math.max(1, resPx)
  return new THREE.ShaderMaterial({
    uniforms: {
      uRawMap: { value: rawMap },
      uTexelSize: { value: new THREE.Vector2(1 / safeRes, 1 / safeRes) },
      uDissolveMode: { value: 0 },
      uDissolveCutV: { value: 1 },
      uDissolveTime: { value: 0 },
      uDissolveFlash: { value: 0 },
      uDissolveRimCore: { value: new THREE.Color(0xffffff) },
      uDissolveRimGlow: { value: new THREE.Color(0x7ce8ff) },
    },
    vertexShader: RIG2D_OUTLINE_VERT,
    fragmentShader: RIG2D_OUTLINE_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
}

export function createRig2dJadeXrayMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uColor: { value: new THREE.Color(RIG2D_XRAY_COLOR_HEX) },
      uOpacity: { value: RIG2D_XRAY_OPACITY },
    },
    vertexShader: RIG2D_JADE_XRAY_VERT,
    fragmentShader: RIG2D_JADE_XRAY_FRAG,
    transparent: true,
    depthTest: true,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export function resolveActorWorldYawRad(facing: CompassDirection, aimAngleRad?: number | null): number {
  if (typeof aimAngleRad === 'number' && Number.isFinite(aimAngleRad)) {
    return Math.PI * 0.5 - aimAngleRad
  }
  return COMPASS_TO_YAW_RAD[facing] ?? 0
}

export function selectRig2dSteppedFrameIndex(
  timeSec: number,
  durationMs: number,
  frameCount: number,
  loop = true,
  reverse = false,
): number {
  if (frameCount <= 1) return 0
  const durSec = Math.max(1e-4, durationMs / 1000)
  let idx: number
  if (loop) {
    const wrapped = ((timeSec % durSec) + durSec) % durSec
    idx = Math.floor((wrapped / durSec) * frameCount) % frameCount
  } else {
    const clamped = Math.max(0, Math.min(durSec, timeSec))
    idx = Math.min(frameCount - 1, Math.max(0, Math.floor((clamped / durSec) * frameCount)))
  }
  return reverse ? (frameCount - 1) - idx : idx
}

export function smoothHeroMortalIdleFrameIndex(packId: string, clipName: string, frameIdx: number, frameCount: number): number {
  if (packId !== 'hero_mortal_auth' || frameCount !== 4) return frameIdx
  if (clipName !== 'idle' && clipName !== 'lantern_idle' && clipName !== 'umbrella_idle' && clipName !== 'idle_relaxed_03') return frameIdx
  return frameIdx >= 2 ? 1 : 0
}

function snapMetersToTexelGrid(meters: number, texelM = RIG2D_TEXEL_M): number {
  if (!Number.isFinite(meters) || texelM <= 0) return 0
  return Math.round(meters / texelM) * texelM
}

export function snapRig2dAnchorToTexelGrid(
  wx: number,
  wy: number,
  wz: number,
  camYawRad: number,
  out: THREE.Vector3,
  texelM = RIG2D_TEXEL_M,
): THREE.Vector3 {
  const c = Math.cos(camYawRad)
  const s = Math.sin(camYawRad)
  const sx = snapMetersToTexelGrid(wx * c - wz * s, texelM)
  const sy = snapMetersToTexelGrid(wy, texelM)
  const sz = snapMetersToTexelGrid(wx * s + wz * c, texelM)
  return out.set(sx * c + sz * s, sy, -sx * s + sz * c)
}

export function setAffine2d(
  out: Float32Array,
  off: number,
  x: number,
  y: number,
  rot: number,
  sx: number,
  sy: number,
): void {
  const c = Math.cos(rot)
  const s = Math.sin(rot)
  out[off] = c * sx
  out[off + 1] = s * sx
  out[off + 2] = -s * sy
  out[off + 3] = c * sy
  out[off + 4] = x
  out[off + 5] = y
}

export function mulAffine2d(
  l: Float32Array,
  lOff: number,
  r: Float32Array,
  rOff: number,
  out: Float32Array,
  outOff: number,
): void {
  const la = l[lOff] ?? 0, lb = l[lOff + 1] ?? 0, lc = l[lOff + 2] ?? 0
  const ld = l[lOff + 3] ?? 0, ltx = l[lOff + 4] ?? 0, lty = l[lOff + 5] ?? 0
  const ra = r[rOff] ?? 0, rb = r[rOff + 1] ?? 0, rc = r[rOff + 2] ?? 0
  const rd = r[rOff + 3] ?? 0, rtx = r[rOff + 4] ?? 0, rty = r[rOff + 5] ?? 0
  out[outOff] = la * ra + lc * rb
  out[outOff + 1] = lb * ra + ld * rb
  out[outOff + 2] = la * rc + lc * rd
  out[outOff + 3] = lb * rc + ld * rd
  out[outOff + 4] = la * rtx + lc * rty + ltx
  out[outOff + 5] = lb * rtx + ld * rty + lty
}

export function invertAffine2d(src: Float32Array, srcOff: number, out: Float32Array, outOff: number): void {
  const a = src[srcOff] ?? 0, b = src[srcOff + 1] ?? 0, c = src[srcOff + 2] ?? 0, d = src[srcOff + 3] ?? 0
  const tx = src[srcOff + 4] ?? 0, ty = src[srcOff + 5] ?? 0
  const det = a * d - b * c
  if (Math.abs(det) < 1e-8) {
    out[outOff] = 1; out[outOff + 1] = 0; out[outOff + 2] = 0; out[outOff + 3] = 1; out[outOff + 4] = 0; out[outOff + 5] = 0
    return
  }
  const inv = 1 / det
  out[outOff] = d * inv; out[outOff + 1] = -b * inv; out[outOff + 2] = -c * inv; out[outOff + 3] = a * inv
  out[outOff + 4] = (c * ty - d * tx) * inv; out[outOff + 5] = (b * tx - a * ty) * inv
}

function createTransparent1x1Texture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export class Rig2dDrawBatch {
  public readonly geometry = new THREE.BufferGeometry()
  public readonly material: THREE.ShaderMaterial
  public readonly mesh: THREE.Mesh
  private readonly fallbackTex = createTransparent1x1Texture()
  private readonly positions: Float32Array
  private readonly uvs: Float32Array
  private readonly texIndices: Float32Array
  private readonly indices: Uint16Array
  private vertCount = 0
  private indexCount = 0

  constructor(private readonly maxVerts = 2048, private readonly maxIndices = 6144) {
    this.positions = new Float32Array(maxVerts * 3)
    this.uvs = new Float32Array(maxVerts * 2)
    this.texIndices = new Float32Array(maxVerts)
    this.indices = new Uint16Array(maxIndices)

    const bindDyn = (name: string, arr: Float32Array, itemSize: number): void => {
      const attr = new THREE.BufferAttribute(arr, itemSize)
      attr.setUsage(THREE.DynamicDrawUsage)
      this.geometry.setAttribute(name, attr)
    }
    bindDyn('position', this.positions, 3)
    bindDyn('uv', this.uvs, 2)
    bindDyn('aTexIdx', this.texIndices, 1)
    const idxAttr = new THREE.BufferAttribute(this.indices, 1)
    idxAttr.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setIndex(idxAttr)

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTex0: { value: this.fallbackTex },
        uTex1: { value: this.fallbackTex },
        uTex2: { value: this.fallbackTex },
        uTex3: { value: this.fallbackTex },
        uTex4: { value: this.fallbackTex },
      },
      vertexShader: RIG2D_BATCH_VERT,
      fragmentShader: RIG2D_BATCH_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
  }

  public reset(): void { this.vertCount = 0; this.indexCount = 0 }
  public getVertCount(): number { return this.vertCount }

  public setTextures(
    t0: THREE.Texture | null,
    t1: THREE.Texture | null = null,
    t2: THREE.Texture | null = null,
    t3: THREE.Texture | null = null,
    t4: THREE.Texture | null = null,
  ): void {
    const u = this.material.uniforms
    if (u.uTex0) u.uTex0.value = t0 ?? this.fallbackTex
    if (u.uTex1) u.uTex1.value = t1 ?? this.fallbackTex
    if (u.uTex2) u.uTex2.value = t2 ?? this.fallbackTex
    if (u.uTex3) u.uTex3.value = t3 ?? this.fallbackTex
    if (u.uTex4) u.uTex4.value = t4 ?? this.fallbackTex
  }

  public pushVertex(x: number, y: number, z: number, u: number, v: number, texIdx = 0): number {
    if (this.vertCount >= this.maxVerts) return -1
    const i = this.vertCount
    this.positions[i * 3] = x; this.positions[i * 3 + 1] = y; this.positions[i * 3 + 2] = z
    this.uvs[i * 2] = u; this.uvs[i * 2 + 1] = v
    this.texIndices[i] = texIdx
    this.vertCount += 1
    return i
  }

  public pushTri(a: number, b: number, c: number): void {
    if (a < 0 || b < 0 || c < 0 || this.indexCount + 3 > this.maxIndices) return
    const i = this.indexCount
    this.indices[i] = a; this.indices[i + 1] = b; this.indices[i + 2] = c
    this.indexCount += 3
  }

  public commit(): void {
    ;(this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    ;(this.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true
    ;(this.geometry.attributes.aTexIdx as THREE.BufferAttribute).needsUpdate = true
    const idxAttr = this.geometry.getIndex()
    if (idxAttr) idxAttr.needsUpdate = true
    this.geometry.setDrawRange(0, this.indexCount)
  }

  public dispose(): void { this.geometry.dispose(); this.material.dispose(); this.fallbackTex.dispose() }
}

const NIGHT_FILL_COLOR = new THREE.Color(0x7094d8)
const OVERCAST_FILL_COLOR = new THREE.Color(0xc2d4e4)
const WHITE_COLOR = new THREE.Color(0xffffff)

export interface Rig2dWarmLightSource {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly radiusM: number
  readonly intensity01: number
}

export interface Rig2dLitQuadMaterialHandle {
  readonly material: THREE.MeshBasicMaterial
  readonly uSceneLightColor: { value: THREE.Color }
  readonly uSceneSunBoost: { value: number }
  readonly uHitFlash: { value: number }
  readonly uDissolveMode: { value: number }
  readonly uDissolveCutV: { value: number }
  readonly uDissolveTime: { value: number }
  readonly uDissolveFlash: { value: number }
  readonly uDissolveRimCore: { value: THREE.Color }
  readonly uDissolveRimGlow: { value: THREE.Color }
  readonly uCellUBounds: { value: THREE.Vector2 }
  readonly uCellVBounds: { value: THREE.Vector2 }
  readonly uCoatTint: { value: THREE.Color }
  readonly uCoatTintStrength: { value: number }
}

const RIG2D_LIT_FRAG_BODY = /* glsl */ `
if (uCoatTintStrength > 0.001) {
  float coatLuma = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float coatSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float coatMask = smoothstep(0.072, 0.105, coatLuma) * (1.0 - smoothstep(0.06, 0.13, coatSat));
  vec3 tintedCoat = uCoatTint * clamp(pow(max(coatLuma, 0.001), 0.72) * 1.28, 0.0, 1.35);
  diffuseColor.rgb = mix(diffuseColor.rgb, tintedCoat, coatMask * uCoatTintStrength);
}
vec3 rigLit = diffuseColor.rgb * uSceneLightColor * uSceneSunBoost;
vec3 rigOver = max(rigLit - vec3(0.84), vec3(0.0));
diffuseColor.rgb = min(rigLit, vec3(0.84) + rigOver / (vec3(1.0) + rigOver * 5.2));
if (uHitFlash > 0.001) {
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.92, 0.80), clamp(uHitFlash, 0.0, 1.0) * 0.48);
}`

const RIG2D_LIT_DISSOLVE_FRAG_HEAD = /* glsl */ `
float rigNormU = clamp((vRigRawUv.x - uCellUBounds.x) / max(1e-4, uCellUBounds.y), 0.0, 1.0);
float rigNormV = clamp((vRigRawUv.y - uCellVBounds.x) / max(1e-4, uCellVBounds.y), 0.0, 1.0);
float rigEffCutV = uDissolveCutV;
if (uDissolveMode > 2.5) discard;
if (uDissolveMode > 0.5) {
  float dEdgeSpan = smoothstep(0.0, 0.08, uDissolveCutV) * smoothstep(1.04, 0.94, uDissolveCutV);
  float dNx = clamp((rigNormU - 0.5) * 2.0, -1.0, 1.0);
  float dCyl = (sqrt(max(0.0, 1.0 - dNx * dNx)) - 0.45) * 0.085;
  float dWave = sin(rigNormU * 22.0 + uDissolveTime * 16.0) * 0.018;
  vec2 dCell = floor(vec2(rigNormU, rigNormV) * 44.0);
  float dNoise = (fract(sin(dot(dCell, vec2(127.1, 311.7))) * 43758.5453) - 0.5) * 0.078;
  rigEffCutV = uDissolveCutV + (dCyl + dWave + dNoise) * dEdgeSpan;
  if (rigNormV > rigEffCutV) discard;
}`

const RIG2D_LIT_DISSOLVE_FRAG_TAIL = /* glsl */ `
if (uDissolveMode > 0.5) {
  float dDist = max(0.0, rigEffCutV - rigNormV);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDissolveRimGlow * 1.06, smoothstep(0.10, 0.0, dDist) * 0.88);
  diffuseColor.rgb = mix(diffuseColor.rgb, uDissolveRimCore * 1.18, smoothstep(0.030, 0.0, dDist));
}
if (uDissolveFlash > 0.001) {
  float dF = clamp(uDissolveFlash, 0.0, 1.0);
  vec3 dFlashCol = mix(uDissolveRimGlow, uDissolveRimCore, dF * dF) * 0.94;
  diffuseColor.rgb = mix(diffuseColor.rgb, dFlashCol, dF * 0.72);
}`

export function createRig2dLitQuadMaterial(map: THREE.Texture, supportDissolve = false): Rig2dLitQuadMaterialHandle {
  const uSceneLightColor = { value: new THREE.Color(0xffffff) }, uSceneSunBoost = { value: 1.0 }, uHitFlash = { value: 0.0 }
  const uDissolveMode = { value: 0.0 }, uDissolveCutV = { value: 1.0 }, uDissolveTime = { value: 0.0 }, uDissolveFlash = { value: 0.0 }
  const uDissolveRimCore = { value: new THREE.Color(0xffffff) }, uDissolveRimGlow = { value: new THREE.Color(0x7ce8ff) }
  const uCellUBounds = { value: new THREE.Vector2(0, 1) }, uCellVBounds = { value: new THREE.Vector2(0, 1) }
  const uCoatTint = { value: new THREE.Color(0xffffff) }, uCoatTintStrength = { value: 0.0 }

  const material = new THREE.MeshBasicMaterial({
    map, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
  })
  const handle: Rig2dLitQuadMaterialHandle = {
    material, uSceneLightColor, uSceneSunBoost, uHitFlash,
    uDissolveMode, uDissolveCutV, uDissolveTime, uDissolveFlash, uDissolveRimCore, uDissolveRimGlow, uCellUBounds, uCellVBounds,
    uCoatTint, uCoatTintStrength,
  }
  material.userData.rig2dLightUniforms = { uSceneLightColor, uSceneSunBoost }
  material.userData.rig2dLitHandle = handle
  material.customProgramCacheKey = () => (supportDissolve ? 'rig2d_lit_billboard_dissolve_v6' : 'rig2d_lit_billboard_v4')
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSceneLightColor = uSceneLightColor; shader.uniforms.uSceneSunBoost = uSceneSunBoost
    shader.uniforms.uHitFlash = uHitFlash; shader.uniforms.uCoatTint = uCoatTint; shader.uniforms.uCoatTintStrength = uCoatTintStrength
    if (supportDissolve) {
      shader.uniforms.uDissolveMode = uDissolveMode; shader.uniforms.uDissolveCutV = uDissolveCutV
      shader.uniforms.uDissolveTime = uDissolveTime; shader.uniforms.uDissolveFlash = uDissolveFlash
      shader.uniforms.uDissolveRimCore = uDissolveRimCore; shader.uniforms.uDissolveRimGlow = uDissolveRimGlow
      shader.uniforms.uCellUBounds = uCellUBounds; shader.uniforms.uCellVBounds = uCellVBounds
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vRigRawUv;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvRigRawUv = uv;')
    }
    const baseUniforms = 'uniform vec3 uSceneLightColor;\nuniform float uSceneSunBoost;\nuniform float uHitFlash;\nuniform vec3 uCoatTint;\nuniform float uCoatTintStrength;'
    const extraUniforms = supportDissolve
      ? `${baseUniforms}\nvarying vec2 vRigRawUv;\nuniform vec2 uCellUBounds;\nuniform vec2 uCellVBounds;\nuniform float uDissolveMode;\nuniform float uDissolveCutV;\nuniform float uDissolveTime;\nuniform float uDissolveFlash;\nuniform vec3 uDissolveRimCore;\nuniform vec3 uDissolveRimGlow;`
      : baseUniforms
    const fragPatch = supportDissolve
      ? `#include <alphatest_fragment>\n${RIG2D_LIT_DISSOLVE_FRAG_HEAD}\n${RIG2D_LIT_FRAG_BODY}\n${RIG2D_LIT_DISSOLVE_FRAG_TAIL}`
      : `#include <alphatest_fragment>\n${RIG2D_LIT_FRAG_BODY}`
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${extraUniforms}`)
      .replace('#include <alphatest_fragment>', fragPatch)
  }
  return handle
}

export function computeRig2dSceneLighting(
  dayNight?: Ws3dDayNightState, activeWeather?: string, sunLightColor?: THREE.Color, outColor = new THREE.Color(),
): number {
  if (!dayNight) { outColor.copy(WHITE_COLOR); return 1.0 }
  const nf = Math.max(0, Math.min(1, dayNight.nightFactor))
  outColor.copy(WHITE_COLOR)
  if (sunLightColor) outColor.lerp(sunLightColor, 0.36 * (1 - nf * 0.45))
  outColor.lerp(dayNight.tintColor, 0.72)
  if (nf > 0.05) outColor.lerp(NIGHT_FILL_COLOR, 0.42 * nf)
  let sunBoost = 1.18 - nf * 0.72
  if (activeWeather === 'rain') { outColor.lerp(OVERCAST_FILL_COLOR, 0.26); sunBoost *= 0.88 }
  else if (activeWeather === 'mist') { sunBoost *= 0.94 }
  return Math.max(0.50, Math.min(1.28, sunBoost))
}

export function computeRig2dWarmLight01(
  worldX: number, worldY: number, worldZ: number, sources: readonly Rig2dWarmLightSource[], baseWarm01 = 0,
): number {
  let maxWarm = Math.max(0, Math.min(1, baseWarm01))
  for (let i = 0; i < sources.length; i += 1) {
    const src = sources[i]!; const rad = src.radiusM
    if (rad <= 0.01 || src.intensity01 <= 0.001) continue
    const dx = worldX - src.x, dy = worldY + 0.85 - src.y, dz = worldZ - src.z
    const distSq = dx * dx + dy * dy + dz * dz
    if (distSq >= rad * rad) continue
    const falloff = 1 - Math.sqrt(distSq) / rad, smooth = falloff * falloff * (3 - 2 * falloff)
    const contrib = Math.min(1, src.intensity01 * smooth)
    if (contrib > maxWarm) maxWarm = contrib
  }
  return maxWarm
}

export function createNearestTarget(isHdrRaw: boolean, resPx: number): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(resPx, resPx, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RGBAFormat,
    type: isHdrRaw ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false,
  })
  target.texture.generateMipmaps = false; target.texture.minFilter = THREE.NearestFilter; target.texture.magFilter = THREE.NearestFilter
  target.texture.colorSpace = isHdrRaw ? THREE.NoColorSpace : THREE.SRGBColorSpace
  return target
}

export function createSkyTiltedCardGeo(spanM = RIG2D_SPAN_M, centerY = RIG2D_DISPLAY_CENTER_Y): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(spanM, spanM * RIG2D_Y_COMP_SCALE); geo.translate(0, centerY, 0); return geo
}
