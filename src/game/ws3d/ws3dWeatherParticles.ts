// GPU weather particle pool, 2x2 botanical leaf atlas delegation, zero-GC wrap, and fireflies for ws3dAtmosphere.

import * as THREE from 'three'
import { createAutumnLeafAtlasTexture } from './ws3dAutumnLeafAtlas'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { WeatherOverrideMode } from './ws3dSchema'

export interface ParticleInstance {
  x: number; y: number; z: number
  readonly speed: number; readonly scale: number; readonly phase: number; readonly rotY: number
}
export interface RainSplashInstance {
  wx: number; wy: number; wz: number; prevPulse: number
  readonly phase: number; readonly seedX: number; readonly seedZ: number
}
export type ActiveWeatherKind = 'clear' | 'rain' | 'cherry-blossoms' | 'falling-leaves' | 'snow' | 'spores' | 'mist'
export interface WeatherStyleSpec {
  readonly colorHex: number; readonly opacity: number; readonly count: number; readonly fallRate: number; readonly windMult: number
}
export interface FireflyMoteState {
  readonly homeX: number; readonly homeZ: number; readonly baseY: number
  readonly phase: number; readonly speed: number; readonly radiusX: number; readonly radiusZ: number
}
export interface FireflyPoolRuntime {
  readonly coreMesh: THREE.InstancedMesh; readonly haloMesh: THREE.InstancedMesh
  readonly coreMat: THREE.MeshBasicMaterial; readonly haloMat: THREE.MeshBasicMaterial
  readonly motes: readonly FireflyMoteState[]
}

export interface WeatherParallaxState { prevFocusX: number; prevFocusZ: number; initialized: boolean }
export interface WeatherStepOptions {
  readonly camYawRad?: number
  readonly cameraPos?: THREE.Vector3
  readonly parallaxState?: WeatherParallaxState
  readonly countScale?: number
  readonly gustEnvelope01?: number
}

const WEATHER_WRAP_HALF_X = 42; const WEATHER_WRAP_SPAN_X = WEATHER_WRAP_HALF_X * 2
const WEATHER_WRAP_HALF_Z = 36; const WEATHER_WRAP_SPAN_Z = WEATHER_WRAP_HALF_Z * 2
const WEATHER_NORTH_BIAS_Z = -18
const LEAF_WRAP_HALF_X = 22; const LEAF_WRAP_SPAN_X = LEAF_WRAP_HALF_X * 2
const LEAF_WRAP_HALF_Z = 14; const LEAF_WRAP_SPAN_Z = LEAF_WRAP_HALF_Z * 2
const LEAF_NORTH_BIAS_Z = -4
const LEAF_WRAP_MAX_Y = 7.4
const RAIN_WRAP_HALF_X = 42; const RAIN_WRAP_SPAN_X = RAIN_WRAP_HALF_X * 2
const RAIN_WRAP_HALF_Z = 36; const RAIN_WRAP_SPAN_Z = RAIN_WRAP_HALF_Z * 2
const RAIN_NORTH_BIAS_Z = -18
export const RAIN_PARALLAX_COMPENSATION = 0
const SPRING_PETAL_HUES = [0xffa6ca, 0xffc6dc, 0xfff0f5, 0xffb4d2, 0xffd8e8] as const
const AUTUMN_LEAF_HUES = [0xe63b28, 0xf27a24, 0xffca2e, 0xee9626, 0xd43024] as const
const TMP_PARTICLE_COLOR = new THREE.Color()
const NOOP_FIREFLY_RAYCAST = (): void => undefined
const DEFAULT_PARALLAX_BY_POOL = new WeakMap<ParticleInstance[], WeatherParallaxState>()
const LEAF_FALL_ASPECT_X = 0.28 / 0.18
let sharedBlossomTex: THREE.DataTexture | null = null
let sharedAutumnLeafTex: THREE.DataTexture | null = null

export const WEATHER_STYLE_TABLE: Readonly<Record<ActiveWeatherKind, WeatherStyleSpec>> = {
  clear: { colorHex: 0xffffff, opacity: 0, count: 0, fallRate: 0, windMult: 1 },
  rain: { colorHex: 0xd2e8f6, opacity: 0.56, count: 480, fallRate: 33.0, windMult: 1.6 },
  'cherry-blossoms': { colorHex: 0xffffff, opacity: 0.92, count: 140, fallRate: 1.55, windMult: 2.3 },
  'falling-leaves': { colorHex: 0xffffff, opacity: 0.96, count: 280, fallRate: 1.42, windMult: 2.35 },
  snow: { colorHex: 0xf0f6ff, opacity: 0.85, count: 180, fallRate: 1.5, windMult: 2.1 },
  spores: { colorHex: 0x78f0b8, opacity: 0.82, count: 140, fallRate: -0.55, windMult: 1.6 },
  mist: { colorHex: 0xd8e8ea, opacity: 0.18, count: 56, fallRate: -0.15, windMult: 1.3 },
}

export const RAIN_SPLASH_VERT = /* glsl */ `
attribute float aPulse; varying vec2 vUv; varying float vPulse;
void main() {
  vUv = uv; vPulse = aPulse; vec4 mvPos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    mvPos = instanceMatrix * mvPos;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * mvPos;
}`

export const RAIN_SPLASH_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying float vPulse;
void main() {
  float d = length((vUv - 0.5) * 2.0);
  float ring1 = 1.0 - smoothstep(0.0, 0.14, abs(d - clamp(0.18 + vPulse * 0.72, 0.0, 1.0)));
  float ring2 = (1.0 - smoothstep(0.0, 0.11, abs(d - clamp(0.06 + vPulse * 0.44, 0.0, 1.0)))) * 0.55;
  float core = (1.0 - smoothstep(0.0, 0.22, d)) * max(0.0, 1.0 - vPulse * 3.5) * 0.8;
  float alpha = clamp((ring1 + ring2 + core) * sin(clamp(vPulse, 0.0, 1.0) * 3.14159265) * (1.0 - smoothstep(0.82, 1.0, d)), 0.0, 1.0) * uOpacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(uColor, alpha);
}`

export const LIGHT_BEAM_VERT = /* glsl */ `
varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

export const LIGHT_BEAM_FRAG = /* glsl */ `
uniform float uTime; uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
void main() {
  float bands = 0.74 + 0.26 * sin(vUv.x * 18.0 + uTime * 0.35) * cos(vUv.x * 9.0 - uTime * 0.22);
  float alpha = pow(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 1.65) * smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.34, vUv.y) * bands * uOpacity;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(uColor, alpha);
}`

export const FOG_SHEET_VERT = /* glsl */ `
varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`

export const FOG_SHEET_FRAG = /* glsl */ `
uniform float uTime; uniform float uOpacity; uniform vec3 uFogColor; uniform float uPhaseOffset; varying vec2 vUv;
float fHash(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 34.5); return fract(p.x * p.y); }
float fNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  float radial = 1.0 - smoothstep(0.32, 0.98, length((vUv - 0.5) * 2.0 * vec2(1.0, 1.15)));
  float wisps = fNoise(vUv * vec2(3.6, 2.2) + vec2(uTime * 0.035 + uPhaseOffset, -uTime * 0.012)) * 0.65
              + fNoise(vUv * vec2(6.4, 4.1) + vec2(-uTime * 0.022 + uPhaseOffset * 1.7, uTime * 0.018)) * 0.35;
  float alpha = radial * smoothstep(0.24, 0.82, wisps) * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(uFogColor, alpha);
}`

export function normalizeWeatherKind(raw: string): ActiveWeatherKind {
  const lower = raw.trim().toLowerCase()
  if (lower.includes('rain') || lower.includes('storm')) return 'rain'
  if (lower.includes('cherry') || lower.includes('blossom') || lower.includes('petal')) return 'cherry-blossoms'
  if (lower.includes('leaf') || lower.includes('leaves') || lower.includes('autumn')) return 'falling-leaves'
  if (lower.includes('snow') || lower.includes('frost')) return 'snow'
  if (lower.includes('spore') || lower.includes('poison') || lower.includes('miasma')) return 'spores'
  if (lower.includes('mist') || lower.includes('fog')) return 'mist'
  return 'clear'
}

const VALID_ACTIVE_WEATHER_KINDS: ReadonlySet<string> = new Set<ActiveWeatherKind>([
  'clear',
  'rain',
  'cherry-blossoms',
  'falling-leaves',
  'snow',
  'spores',
  'mist',
])

export function resolveEffectiveWeather(mode: WeatherOverrideMode, biomeDefault: string): ActiveWeatherKind {
  if (mode === 'biome') return normalizeWeatherKind(biomeDefault)
  return VALID_ACTIVE_WEATHER_KINDS.has(mode) ? (mode as ActiveWeatherKind) : normalizeWeatherKind(biomeDefault)
}

export function sampleWindAt(
  wx: number, wz: number, elapsedSec: number, strength = 0.6, angleRad = 0.25,
): { readonly x: number; readonly z: number } {
  const mag = strength * (0.65 + 0.35 * Math.sin(elapsedSec * 1.45 + wx * 0.22 + wz * 0.18) + 0.22 * Math.cos(elapsedSec * 3.1 - wx * 0.45 + wz * 0.38))
  return { x: Math.cos(angleRad) * mag, z: Math.sin(angleRad) * mag }
}

/** Steady rain wind with ultra-slow atmospheric swell (eliminates windshield-wiper streak rocking). */
export function sampleRainWindAt(
  elapsedSec: number, strength = 0.6, angleRad = 0.25,
): { readonly x: number; readonly z: number } {
  const mag = strength * (0.68 + 0.06 * Math.sin(elapsedSec * 0.18))
  return { x: Math.cos(angleRad) * mag, z: Math.sin(angleRad) * mag }
}

function makeSeededRng(seed: number): () => number {
  let s = seed >>> 0
  return (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createWeatherParticlePool(count: number, seed = 42071): ParticleInstance[] {
  const rng = makeSeededRng(seed); const pool: ParticleInstance[] = []
  for (let i = 0; i < count; i += 1) {
    pool.push({
      x: (rng() - 0.5) * RAIN_WRAP_SPAN_X, y: rng() * 11, z: (rng() - 0.5) * RAIN_WRAP_SPAN_Z,
      speed: 0.75 + rng() * 0.65, scale: 0.7 + rng() * 0.65, phase: rng() * Math.PI * 2, rotY: rng() * Math.PI * 2,
    })
  }
  return pool
}

export function createRainSplashPool(count = 128, seed = 88103): RainSplashInstance[] {
  const rng = makeSeededRng(seed); const pool: RainSplashInstance[] = []
  for (let i = 0; i < count; i += 1) {
    pool.push({ wx: 0, wy: 0, wz: 0, prevPulse: -1, phase: rng() * Math.PI * 2, seedX: rng() - 0.5, seedZ: rng() - 0.5 })
  }
  return pool
}

function buildProceduralDataTexture(
  w: number, h: number, linear: boolean,
  paintPixel: (x: number, y: number, data: Uint8Array, idx: number) => void,
  disposables?: { dispose: () => void }[],
): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) paintPixel(x, y, data, (y * w + x) * 4)
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  const filter = linear ? THREE.LinearFilter : THREE.NearestFilter
  tex.magFilter = filter; tex.minFilter = filter
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false; tex.needsUpdate = true
  disposables?.push(tex)
  return tex
}

export function createRainStreakTexture(disposables: { dispose: () => void }[]): THREE.DataTexture {
  return buildProceduralDataTexture(16, 64, true, (x, y, data, idx) => {
    const ny = (y + 0.5) / 64; const nx = ((x + 0.5) / 16) * 2 - 1
    const vt = Math.pow(Math.sin(ny * Math.PI), 0.85) * (0.65 + 0.35 * (1 - ny))
    data[idx] = 228; data[idx + 1] = 242; data[idx + 2] = 255
    data[idx + 3] = Math.round(Math.min(1, Math.pow(Math.max(0, 1 - Math.abs(nx)), 1.35) * vt) * 245)
  }, disposables)
}

export function createMistPuffTexture(disposables: { dispose: () => void }[]): THREE.DataTexture {
  return buildProceduralDataTexture(32, 32, true, (x, y, data, idx) => {
    const r = Math.hypot(((x + 0.5) / 32) * 2 - 1, ((y + 0.5) / 32) * 2 - 1)
    data[idx] = 236; data[idx + 1] = 244; data[idx + 2] = 248
    data[idx + 3] = r >= 0.92 ? 0 : Math.round(Math.pow(Math.cos((r / 0.92) * Math.PI * 0.5), 2) * 235)
  }, disposables)
}

export function createPixelFlakeTexture(disposables: { dispose: () => void }[]): THREE.DataTexture {
  return buildProceduralDataTexture(8, 8, false, (x, y, data, idx) => {
    const r = Math.hypot(x - 3.5, y - 3.5)
    data[idx] = 255; data[idx + 1] = 255; data[idx + 2] = 255
    data[idx + 3] = r > 3.6 ? 0 : r > 2.4 ? 185 : 255
  }, disposables)
}

/** Creates a crisp 32x32 notched cherry/peach blossom petal silhouette texture. */
export function createBlossomPetalTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  return buildProceduralDataTexture(32, 32, true, (px, py, data, idx) => {
    const u = (px + 0.5) / 32; const v = (py + 0.5) / 32; const dx = Math.abs(u - 0.5) * 2.0
    const nv = Math.min(1, v + (v > 0.72 ? Math.exp(-dx * dx * 18.0) * (v - 0.72) * 1.45 : 0))
    const halfW = nv < 0.08 || nv > 0.94 ? 0 : Math.pow(Math.sin(((nv - 0.08) / 0.86) * Math.PI), 0.65) * (0.42 + nv * 0.44)
    const normD = halfW > 1e-4 ? dx / halfW : 2.0
    const alpha = Math.max(0, Math.min(1, 1 - (normD - 0.68) / 0.32))
    const val = Math.round(Math.max(0, Math.min(1, 0.86 + 0.14 * (1 - normD) - Math.exp(-dx * 16) * (1 - v) * 0.08)) * 255)
    data[idx] = 255; data[idx + 1] = Math.min(255, val); data[idx + 2] = Math.min(255, val + 4); data[idx + 3] = Math.round(alpha * 255)
  }, disposables)
}

/** Exports 128x128 2x2 botanical autumn leaf atlas for tests and air-drifting leaves. */
export function createAutumnLeafTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  return createAutumnLeafAtlasTexture(false, disposables)
}

function syncSeasonalParticleTexture(kind: ActiveWeatherKind, mat: THREE.MeshBasicMaterial | null, isSeasonal: boolean): void {
  if (!mat || !isSeasonal) return
  if (!sharedBlossomTex) sharedBlossomTex = createBlossomPetalTexture()
  if (!sharedAutumnLeafTex) sharedAutumnLeafTex = createAutumnLeafAtlasTexture(false)
  const nextTex = kind === 'cherry-blossoms' ? sharedBlossomTex : sharedAutumnLeafTex
  if (mat.map !== nextTex) swapWs3dMaterialMap(mat, nextTex)
}

function syncSeasonalParticleMaterial(kind: ActiveWeatherKind, particleMesh: THREE.InstancedMesh): void {
  const mat = particleMesh.material instanceof THREE.MeshBasicMaterial ? particleMesh.material : null
  const isSeasonal = kind === 'cherry-blossoms' || kind === 'falling-leaves'
  syncSeasonalParticleTexture(kind, mat, isSeasonal)
  const tileModeAttr = particleMesh.geometry.getAttribute('aTileVariant') as THREE.InstancedBufferAttribute | undefined
  if (particleMesh.userData.ws3dParticleHueKind === kind) return
  particleMesh.userData.ws3dParticleHueKind = kind
  const slotCount = particleMesh.instanceMatrix.count
  if (tileModeAttr) {
    for (let i = 0; i < slotCount; i += 1) {
      tileModeAttr.setX(i, kind === 'falling-leaves' ? i % 4 : -1)
    }
    tileModeAttr.needsUpdate = true
  }
  if (isSeasonal) {
    const hues = kind === 'cherry-blossoms' ? SPRING_PETAL_HUES : AUTUMN_LEAF_HUES
    for (let i = 0; i < slotCount; i += 1) {
      TMP_PARTICLE_COLOR.setHex(hues[i % hues.length]!).multiplyScalar(0.90 + ((i * 23) % 15) * 0.01)
      particleMesh.setColorAt(i, TMP_PARTICLE_COLOR)
    }
  } else if (particleMesh.instanceColor) {
    TMP_PARTICLE_COLOR.setHex(0xffffff)
    for (let i = 0; i < slotCount; i += 1) particleMesh.setColorAt(i, TMP_PARTICLE_COLOR)
  }
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true
}

function wrapAxisCoord(val: number, center: number, halfSpan: number, fullSpan: number): number {
  const min = center - halfSpan; const max = center + halfSpan
  if (val >= min && val <= max) return val
  return min + ((((val - min) % fullSpan) + fullSpan) % fullSpan)
}

function wrapWeatherY(p: ParticleInstance, groundY: number, isMist: boolean, isLeaf: boolean, forceRespawn: boolean): void {
  if (isMist) {
    if (forceRespawn || p.y > groundY + 4.2 || p.y < groundY + 0.5) p.y = groundY + 0.5 + ((p.phase * 0.52) % 3.3)
    return
  }
  const minY = groundY + 0.05
  const maxY = isLeaf ? LEAF_WRAP_MAX_Y : 11.4
  const spanY = maxY - 0.6
  if (p.y < minY) p.y = groundY + maxY - 0.05
  else if (p.y > groundY + maxY) p.y = groundY + 0.06
  else if (forceRespawn) p.y = groundY + ((((p.y - minY) % spanY) + spanY) % spanY) + 0.35
}

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-4, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function computeRainFade(
  p: ParticleInstance, centerX: number, centerZ: number, groundY: number,
  camX: number, camY: number, camZ: number,
): number {
  const edgeX = smoothstep01(0, 4.0, RAIN_WRAP_HALF_X - Math.abs(p.x - centerX))
  const edgeZ = smoothstep01(0, 4.0, RAIN_WRAP_HALF_Z - Math.abs(p.z - centerZ))
  const groundFade = smoothstep01(0.0, 0.55, p.y - groundY)
  const distToCam = Math.hypot(p.x - camX, p.y - camY, p.z - camZ)
  return edgeX * edgeZ * groundFade * smoothstep01(17.5, 24.0, distToCam)
}

function computeAmbientParticleFade(
  kind: ActiveWeatherKind, p: ParticleInstance, centerX: number, centerZ: number, groundY: number,
  camX: number, camY: number, camZ: number,
): number {
  const isLeaf = kind === 'falling-leaves'
  const halfX = isLeaf ? LEAF_WRAP_HALF_X : WEATHER_WRAP_HALF_X
  const halfZ = isLeaf ? LEAF_WRAP_HALF_Z : WEATHER_WRAP_HALF_Z
  const marginX = kind === 'mist' ? 5.5 : isLeaf ? 2.8 : 4.0
  const marginZ = kind === 'mist' ? 5.0 : isLeaf ? 2.8 : 4.0
  const edgeX = smoothstep01(0, marginX, halfX - Math.abs(p.x - centerX))
  const edgeZ = smoothstep01(0, marginZ, halfZ - Math.abs(p.z - centerZ))
  if (kind === 'mist') {
    const vertFade = smoothstep01(0.5, 1.35, p.y - groundY) * (1.0 - smoothstep01(3.15, 4.2, p.y - groundY))
    const distToCam = Math.hypot(p.x - camX, p.y - camY, p.z - camZ)
    return edgeX * edgeZ * vertFade * smoothstep01(12.0, 19.5, distToCam)
  }
  const groundFade = smoothstep01(0.05, 0.45, p.y - groundY)
  const topEdge = isLeaf ? LEAF_WRAP_MAX_Y : 11.4
  const topFade = 1.0 - smoothstep01(topEdge - 1.5, topEdge, p.y - groundY)
  return edgeX * edgeZ * groundFade * topFade
}

function stepSingleWeatherParticle(
  kind: ActiveWeatherKind, spec: WeatherStyleSpec, p: ParticleInstance, dummy: THREE.Object3D,
  deltaSec: number, elapsedSec: number, centerX: number, centerZ: number,
  windX: number, windZ: number, shiftX: number, shiftZ: number, camYawRad: number,
  camX: number, camY: number, camZ: number, getGroundHeight?: (wx: number, wz: number) => number,
): number {
  const isRain = kind === 'rain'
  const isLeaf = kind === 'falling-leaves'
  const rock = isLeaf ? Math.sin(elapsedSec * (1.7 + p.speed * 0.7) + p.phase) : Math.sin(elapsedSec * 1.8 + p.phase)
  const vx = windX * spec.windMult + (isRain ? 0 : rock * (isLeaf ? 0.65 : 0.45))
  const vy = spec.fallRate * p.speed
  p.y -= vy * deltaSec
  p.x += vx * deltaSec + shiftX
  p.z += windZ * (isRain ? 0.6 : 1.8) * deltaSec + (isLeaf ? Math.cos(elapsedSec * 1.35 + p.phase) * 0.32 * deltaSec : 0) + shiftZ
  const halfX = isRain ? RAIN_WRAP_HALF_X : isLeaf ? LEAF_WRAP_HALF_X : WEATHER_WRAP_HALF_X
  const spanX = isRain ? RAIN_WRAP_SPAN_X : isLeaf ? LEAF_WRAP_SPAN_X : WEATHER_WRAP_SPAN_X
  const halfZ = isRain ? RAIN_WRAP_HALF_Z : isLeaf ? LEAF_WRAP_HALF_Z : WEATHER_WRAP_HALF_Z
  const spanZ = isRain ? RAIN_WRAP_SPAN_Z : isLeaf ? LEAF_WRAP_SPAN_Z : WEATHER_WRAP_SPAN_Z
  const nextX = wrapAxisCoord(p.x, centerX, halfX, spanX)
  const nextZ = wrapAxisCoord(p.z, centerZ, halfZ, spanZ)
  const wrapped = nextX !== p.x || nextZ !== p.z
  p.x = nextX; p.z = nextZ
  const groundY = getGroundHeight ? getGroundHeight(p.x, p.z) : 0
  wrapWeatherY(p, groundY, kind === 'mist', isLeaf, wrapped)
  dummy.position.set(p.x, p.y, p.z)
  if (isRain) {
    const vRight = vx * Math.cos(camYawRad) - windZ * 0.6 * Math.sin(camYawRad)
    const tiltZ = Math.max(-0.38, Math.min(0.38, Math.atan2(vRight, Math.max(1, vy))))
    dummy.rotation.set(0, camYawRad, tiltZ)
    dummy.scale.set(0.26 * (0.88 + p.scale * 0.26), 1.95 * p.scale, 1)
    dummy.updateMatrix()
    return computeRainFade(p, centerX, centerZ, groundY, camX, camY, camZ)
  }
  if (kind === 'mist') {
    dummy.rotation.set(-0.22, 0, 0); dummy.scale.set(16.0 * p.scale, 8.0 * p.scale, 1)
  } else if (kind === 'cherry-blossoms') {
    dummy.rotation.set(Math.sin(elapsedSec * 2.4 + p.phase) * 0.9, p.rotY + elapsedSec * 1.1, Math.cos(elapsedSec * 1.9 + p.phase) * 0.7)
    dummy.scale.set(0.92 * p.scale, 0.78 * p.scale, 1)
  } else if (isLeaf) {
    const pitch = rock * 0.72 - 0.32
    const roll = Math.cos(elapsedSec * (1.4 + p.speed * 0.5) + p.phase) * 0.55
    dummy.rotation.set(pitch, p.rotY + elapsedSec * (0.85 + p.speed * 0.5), roll)
    const leafS = 1.24 * p.scale
    dummy.scale.set(LEAF_FALL_ASPECT_X * leafS, leafS, 1)
  } else {
    dummy.rotation.set(elapsedSec * 1.6 + p.phase, p.rotY + elapsedSec * 0.9, p.phase)
    dummy.scale.setScalar((kind === 'spores' ? 0.55 : 0.85) * p.scale)
  }
  dummy.updateMatrix()
  return computeAmbientParticleFade(kind, p, centerX, centerZ, groundY, camX, camY, camZ)
}

function stepRainSplashInstances(
  particles: ParticleInstance[], rainSplashMesh: THREE.InstancedMesh, dummy: THREE.Object3D,
  elapsedSec: number, focusY: number, centerX: number, centerZ: number,
  rainSplashes?: RainSplashInstance[], getGroundHeight?: (wx: number, wz: number) => number,
): void {
  const splashCount = rainSplashes ? Math.min(128, rainSplashes.length) : Math.min(128, particles.length)
  rainSplashMesh.count = splashCount
  const pulseAttr = rainSplashMesh.geometry.getAttribute('aPulse') as THREE.InstancedBufferAttribute | undefined
  for (let i = 0; i < splashCount; i += 1) {
    let pulse = 0
    if (rainSplashes) {
      const s = rainSplashes[i]!
      pulse = (((elapsedSec * 2.8 + s.phase) % 1) + 1) % 1
      const farTeleport =
        Math.abs(s.wx - centerX) > RAIN_WRAP_HALF_X + 24 || Math.abs(s.wz - centerZ) > RAIN_WRAP_HALF_Z + 24
      if (s.prevPulse < 0 || pulse < s.prevPulse || farTeleport) {
        const jx = Math.sin(elapsedSec * 5.7 + s.phase * 11.3) * 0.18 + s.seedX
        const jz = Math.cos(elapsedSec * 4.9 + s.phase * 7.1) * 0.18 + s.seedZ
        s.wx = centerX + Math.max(-0.5, Math.min(0.5, jx)) * RAIN_WRAP_SPAN_X
        s.wz = centerZ + Math.max(-0.5, Math.min(0.5, jz)) * RAIN_WRAP_SPAN_Z
        s.wy = (getGroundHeight ? getGroundHeight(s.wx, s.wz) : focusY) + 0.03
      }
      s.prevPulse = pulse; dummy.position.set(s.wx, s.wy, s.wz)
    } else {
      const p = particles[i]!; pulse = (elapsedSec * 2.8 + p.phase) % 1
      dummy.position.set(p.x, (getGroundHeight ? getGroundHeight(p.x, p.z) : focusY) + 0.03, p.z)
    }
    dummy.scale.setScalar(0.55 + pulse * 0.55)
    if (pulseAttr) pulseAttr.setX(i, pulse)
    dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); rainSplashMesh.setMatrixAt(i, dummy.matrix)
  }
  if (pulseAttr) pulseAttr.needsUpdate = true
  rainSplashMesh.instanceMatrix.needsUpdate = true
}

function resolveRainParallaxDelta(
  kind: ActiveWeatherKind, particles: ParticleInstance[], focusPos: THREE.Vector3, state?: WeatherParallaxState,
): { readonly shiftX: number; readonly shiftZ: number } {
  let tracker = state ?? DEFAULT_PARALLAX_BY_POOL.get(particles)
  if (!tracker) {
    tracker = { prevFocusX: focusPos.x, prevFocusZ: focusPos.z, initialized: false }
    DEFAULT_PARALLAX_BY_POOL.set(particles, tracker)
  }
  if (!tracker.initialized) {
    tracker.prevFocusX = focusPos.x; tracker.prevFocusZ = focusPos.z; tracker.initialized = true
    return { shiftX: 0, shiftZ: 0 }
  }
  const dfx = focusPos.x - tracker.prevFocusX; const dfz = focusPos.z - tracker.prevFocusZ
  tracker.prevFocusX = focusPos.x; tracker.prevFocusZ = focusPos.z
  if (kind !== 'rain' || Math.hypot(dfx, dfz) >= 12) return { shiftX: 0, shiftZ: 0 }
  return { shiftX: dfx * RAIN_PARALLAX_COMPENSATION, shiftZ: dfz * RAIN_PARALLAX_COMPENSATION }
}

export function stepWeatherParticleMesh(
  kind: ActiveWeatherKind, spec: WeatherStyleSpec, particles: ParticleInstance[],
  particleMesh: THREE.InstancedMesh, rainSplashMesh: THREE.InstancedMesh, dummy: THREE.Object3D,
  deltaSec: number, elapsedSec: number, focusPos: THREE.Vector3, windX: number, windZ: number,
  rainSplashes?: RainSplashInstance[], getGroundHeight?: (wx: number, wz: number) => number,
  options?: WeatherStepOptions,
): void {
  const isRain = kind === 'rain'
  const isLeaf = kind === 'falling-leaves'
  const centerX = isLeaf ? (options?.cameraPos?.x ?? focusPos.x) : focusPos.x
  const centerZ = focusPos.z + (isRain ? RAIN_NORTH_BIAS_Z : isLeaf ? LEAF_NORTH_BIAS_Z : WEATHER_NORTH_BIAS_Z)
  const camYawRad = options?.camYawRad ?? 0
  const camX = options?.cameraPos?.x ?? (focusPos.x + Math.sin(camYawRad) * 30.52)
  const camY = options?.cameraPos?.y ?? (focusPos.y + 12.62)
  const camZ = options?.cameraPos?.z ?? (focusPos.z + Math.cos(camYawRad) * 30.52)
  const { shiftX, shiftZ } = resolveRainParallaxDelta(kind, particles, focusPos, options?.parallaxState)
  const countScale = options?.countScale ?? 1.0
  const activeCount = Math.min(particles.length, Math.max(1, Math.round(spec.count * Math.max(0.2, Math.min(1, countScale)))))
  const gustGain = 1.0 + (options?.gustEnvelope01 ?? 0) * 1.35
  const fadeAttr = particleMesh.geometry.getAttribute('aAlphaFade') as THREE.InstancedBufferAttribute | undefined
  particleMesh.count = activeCount
  syncSeasonalParticleMaterial(kind, particleMesh)
  for (let i = 0; i < activeCount; i += 1) {
    const fade = stepSingleWeatherParticle(
      kind, spec, particles[i]!, dummy, deltaSec, elapsedSec, centerX, centerZ,
      windX * gustGain, windZ * gustGain, shiftX, shiftZ, camYawRad, camX, camY, camZ, getGroundHeight,
    )
    particleMesh.setMatrixAt(i, dummy.matrix)
    if (fadeAttr) fadeAttr.setX(i, fade)
  }
  if (fadeAttr) fadeAttr.needsUpdate = true
  particleMesh.instanceMatrix.needsUpdate = true
  if (isRain) {
    stepRainSplashInstances(particles, rainSplashMesh, dummy, elapsedSec, focusPos.y, centerX, centerZ, rainSplashes, getGroundHeight)
  }
}

export function createProceduralFireflyPool(
  root: THREE.Group, clusterCount: number,
  bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
  getGroundHeight: (wx: number, wz: number) => number, rng: () => number, disposables: { dispose: () => void }[],
): FireflyPoolRuntime {
  const spanX = Math.max(8, bounds.maxX - bounds.minX); const spanZ = Math.max(8, bounds.maxZ - bounds.minZ)
  const moteCount = Math.min(48, Math.max(4, clusterCount * 5)); const motes: FireflyMoteState[] = []
  for (let i = 0; i < moteCount; i += 1) {
    const homeX = bounds.minX + spanX * (0.14 + rng() * 0.72); const homeZ = bounds.minZ + spanZ * (0.14 + rng() * 0.72)
    motes.push({
      homeX, homeZ, baseY: getGroundHeight(homeX, homeZ) + 0.95 + rng() * 1.15,
      phase: rng() * Math.PI * 2, speed: 0.55 + rng() * 0.65, radiusX: 1.6 + rng() * 2.2, radiusZ: 1.4 + rng() * 2.0,
    })
  }
  const coreGeo = new THREE.IcosahedronGeometry(0.042, 1); const haloGeo = new THREE.IcosahedronGeometry(0.115, 1)
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xf4ffaa, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xffd966, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
  const coreMesh = new THREE.InstancedMesh(coreGeo, coreMat, moteCount); const haloMesh = new THREE.InstancedMesh(haloGeo, haloMat, moteCount)
  coreMesh.name = 'WS3D_ProceduralFireflyCores'; haloMesh.name = 'WS3D_ProceduralFireflyHalos'
  coreMesh.frustumCulled = false; haloMesh.frustumCulled = false; coreMesh.renderOrder = 7; haloMesh.renderOrder = 7
  coreMesh.visible = false; haloMesh.visible = false; coreMesh.raycast = NOOP_FIREFLY_RAYCAST; haloMesh.raycast = NOOP_FIREFLY_RAYCAST
  disposables.push(coreGeo, haloGeo, coreMat, haloMat, coreMesh, haloMesh); root.add(haloMesh, coreMesh)
  return { coreMesh, haloMesh, coreMat, haloMat, motes }
}

export function stepProceduralFireflyPool(
  pool: FireflyPoolRuntime | null, dummy: THREE.Object3D, elapsedSec: number, nightFactor: number,
): void {
  if (!pool) return
  const nightVis = Math.max(0, Math.min(1, (nightFactor - 0.25) / 0.32))
  const visible = nightVis > 0.02
  pool.coreMesh.visible = visible; pool.haloMesh.visible = visible
  if (!visible) return
  pool.coreMat.opacity = 0.88 * nightVis; pool.haloMat.opacity = 0.16 * nightVis
  for (let i = 0; i < pool.motes.length; i += 1) {
    const m = pool.motes[i]!; const t = elapsedSec * m.speed + m.phase
    const pulse = 0.55 + 0.45 * Math.sin(elapsedSec * 3.4 + m.phase * 2.3)
    dummy.position.set(m.homeX + Math.sin(t * 0.65) * m.radiusX, m.baseY + Math.sin(t * 1.45 + m.phase) * 0.42, m.homeZ + Math.cos(t * 0.52) * m.radiusZ)
    dummy.scale.setScalar(0.75 + pulse * 0.55); dummy.updateMatrix(); pool.coreMesh.setMatrixAt(i, dummy.matrix)
    dummy.scale.setScalar(0.85 + pulse * 0.75); dummy.updateMatrix(); pool.haloMesh.setMatrixAt(i, dummy.matrix)
  }
  pool.coreMesh.instanceMatrix.needsUpdate = true; pool.haloMesh.instanceMatrix.needsUpdate = true
}
