// Organic Wandering Sword mountain brook, river, lake, and waterfall shaders driven by Ws3dElevationField stream masks.

import * as THREE from 'three'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dElevationField } from './ws3dElevation'
import type { Ws3dSceneManifest } from './ws3dSchema'

export interface Ws3dWaterArea { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

export interface Ws3dWaterUpdater {
  readonly update: (elapsedSec: number, dayNight: Ws3dDayNightState, wetness?: number) => void
  readonly dispose: () => void
}

export interface Ws3dWaterHandle extends Ws3dWaterUpdater {
  readonly material: THREE.ShaderMaterial
}

interface BiomeWaterTuning {
  readonly waveSpeed: number; readonly rippleScale: number; readonly foamBoost: number
  readonly selfGlow: number
}

const WATER_TUNING: Readonly<Record<string, BiomeWaterTuning>> = {
  stream: { waveSpeed: 0.72, rippleScale: 1.45, foamBoost: 0.85, selfGlow: 0.0 },
  canal: { waveSpeed: 0.52, rippleScale: 1.25, foamBoost: 0.7, selfGlow: 0.0 },
  river: { waveSpeed: 0.68, rippleScale: 1.35, foamBoost: 0.8, selfGlow: 0.0 },
  lake: { waveSpeed: 0.35, rippleScale: 1.05, foamBoost: 0.5, selfGlow: 0.0 },
  sea: { waveSpeed: 0.62, rippleScale: 1.15, foamBoost: 0.85, selfGlow: 0.0 },
  poison_marsh: { waveSpeed: 0.28, rippleScale: 1.55, foamBoost: 0.45, selfGlow: 0.42 },
  lava: { waveSpeed: 0.22, rippleScale: 1.2, foamBoost: 0.75, selfGlow: 0.92 },
}

const DEFAULT_WATER_TUNING = WATER_TUNING.stream!

const WATER_VERT = /* glsl */ `
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform float uNightFactor;
uniform float uWetness;
uniform vec3 uDayNightTint;
uniform vec3 uSunDir;
uniform vec3 uSkyColor;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform float uWaveSpeed;
uniform float uRippleScale;
uniform float uFoamBoost;
uniform float uSelfGlow;
uniform float uUseXAxis;
uniform float uBankWidthM;
uniform sampler2D uSplatMap;
uniform vec2 uWorldSize;
uniform float uUseSplatMask;
varying vec3 vWorldPos;
varying vec2 vUv;

float wHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
    mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec2 waterSplatUv(vec2 xz) {
  return vec2(clamp(xz.x / max(1.0, uWorldSize.x), 0.0, 1.0), 1.0 - clamp(xz.y / max(1.0, uWorldSize.y), 0.0, 1.0));
}

float sampleRippleHeight(vec2 xz, float t) {
  vec2 flow = uUseXAxis > 0.5 ? vec2(0.0, -1.0) : vec2(1.0, 0.14);
  vec2 pA = xz * (0.95 * uRippleScale) - flow * (t * uWaveSpeed * 1.15);
  vec2 pB = vec2(xz.x * 0.85 - xz.y * 0.52, xz.x * 0.52 + xz.y * 0.85) * (2.15 * uRippleScale) + flow * (t * uWaveSpeed * 0.72);
  float nA = wNoise(pA) * 0.62 + wNoise(pA * 2.03 + 7.1) * 0.38;
  float nB = wNoise(pB) * 0.58 + wNoise(pB * 1.97 - 4.3) * 0.42;
  return (nA + nB) * 0.5;
}

float sampleRainRings(vec2 xz, float t) {
  vec2 cell = floor(xz * 1.15);
  vec2 local = fract(xz * 1.15) - 0.5;
  float seed = wHash(cell);
  float phase = fract(t * 1.15 + seed * 4.3);
  vec2 jitter = (vec2(wHash(cell + 13.7), wHash(cell + 29.1)) - 0.5) * 0.42;
  float d = length(local - jitter);
  float radius = phase * 0.46;
  return exp(-pow((d - radius) * 24.0, 2.0)) * (1.0 - phase) * sin((d - radius) * 42.0);
}

void main() {
  vec2 xz = vWorldPos.xz;
  float edgeAlpha = 1.0;
  float depth01 = 0.7;

  if (uUseSplatMask > 0.5) {
    float c0 = texture2D(uSplatMap, waterSplatUv(xz)).a;
    float iL = texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.55, 0.0))).a;
    float iR = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.55, 0.0))).a;
    float iU = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.0, -0.55))).a;
    float iD = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.0, 0.55))).a;
    float oNW = texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.85, -0.85))).a;
    float oNE = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.85, -0.85))).a;
    float oSW = texture2D(uSplatMap, waterSplatUv(xz + vec2(-0.85, 0.85))).a;
    float oSE = texture2D(uSplatMap, waterSplatUv(xz + vec2(0.85, 0.85))).a;

    float wMask = c0 * 0.48 + (iL + iR + iU + iD) * 0.13;
    edgeAlpha = smoothstep(0.22, 0.56, wMask);
    if (edgeAlpha < 0.01) discard;
    float outerAvg = (iL + iR + iU + iD + oNW + oNE + oSW + oSE) * 0.125;
    depth01 = smoothstep(0.24, 0.92, outerAvg);
  } else {
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)) * uBankWidthM;
    edgeAlpha = smoothstep(0.0, 0.55, edgeDist);
    depth01 = smoothstep(0.05, 1.8, edgeDist);
  }

  float eps = 0.09;
  float hC = sampleRippleHeight(xz, uTime);
  float hX = sampleRippleHeight(xz + vec2(eps, 0.0), uTime);
  float hZ = sampleRippleHeight(xz + vec2(0.0, eps), uTime);
  float rainRipple = uWetness > 0.05 ? sampleRainRings(xz, uTime) * clamp(uWetness, 0.0, 1.0) : 0.0;
  vec3 N = normalize(vec3((hC - hX) * 2.1 + rainRipple * 0.25, 1.0, (hC - hZ) * 2.1 + rainRipple * 0.25));
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(uSunDir);

  vec3 baseCol = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depth01));
  float caustA = wNoise(xz * 2.6 + vec2(-uTime * 0.55, uTime * 0.22));
  float caustB = wNoise(xz * 3.9 + vec2(uTime * 0.35, -uTime * 0.42));
  float caustic = smoothstep(0.54, 0.86, 1.0 - abs(caustA - caustB) * 2.2) * (1.0 - depth01 * 0.52) * (1.0 - uNightFactor * 0.78);
  baseCol += uShallowColor * caustic * 0.26;

  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2) * mix(0.42, 0.54, uNightFactor);
  vec3 skyReflect = mix(uSkyColor, uShallowColor * 1.15, 0.25);
  vec3 col = mix(baseCol, skyReflect, fresnel);

  vec3 H = normalize(L + V);
  float specSharp = pow(max(dot(N, H), 0.0), 68.0) * 1.05;
  float specSoft = pow(max(dot(N, H), 0.0), 16.0) * 0.14;
  vec3 glintTint = mix(vec3(1.0, 0.95, 0.78), vec3(0.76, 0.88, 1.0), uNightFactor);
  col += glintTint * (specSharp + specSoft) * (0.45 + 0.55 * hC);

  float shoreBand = smoothstep(0.02, 0.15, depth01) * (1.0 - smoothstep(0.16, 0.44, depth01));
  float foamNoise = wNoise(xz * 3.8 - vec2(uTime * 0.65, uTime * 0.18)) * 0.65
                  + wNoise(xz * 7.4 + vec2(uTime * 0.32, -uTime * 0.45)) * 0.35;
  float foam = shoreBand * smoothstep(0.46, 0.74, foamNoise) * uFoamBoost * 0.62;
  foam += max(0.0, rainRipple) * 0.24;
  col = mix(col, vec3(0.92, 0.97, 0.96), clamp(foam, 0.0, 0.75));

  vec3 litCol = col * mix(uDayNightTint, vec3(1.0), uSelfGlow);
  float bodyAlpha = mix(0.28, 0.78, smoothstep(0.0, 0.92, depth01));
  float finalAlpha = clamp(bodyAlpha + foam * 0.32 + specSharp * 0.22, 0.0, 0.92) * edgeAlpha;
  gl_FragColor = vec4(litCol, finalAlpha);
}`

export function createBiomeWaterMaterial(
  waterKind: string,
  shallowHex = '#88e2d7',
  deepHex = '#0a4e6b',
  options: { readonly bankAxis?: 'x' | 'z'; readonly bankWidthM?: number; readonly splatMap?: THREE.Texture | null; readonly worldWidthM?: number; readonly worldDepthM?: number } = {},
): Ws3dWaterHandle {
  const tuning = WATER_TUNING[waterKind] ?? DEFAULT_WATER_TUNING
  const deepColor = new THREE.Color(deepHex || '#0a4e6b')
  const shallowColor = new THREE.Color(shallowHex || '#88e2d7')

  const uTime = { value: 0 }; const uNightFactor = { value: 0 }; const uWetness = { value: 0 }
  const uDayNightTint = { value: new THREE.Color(0xffffff) }
  const uSunDir = { value: new THREE.Vector3(0.48, 0.53, 0.7).normalize() }
  const uSkyColor = { value: new THREE.Color(0xf9ebd0) }

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime, uNightFactor, uWetness, uDayNightTint, uSunDir, uSkyColor,
      uDeepColor: { value: deepColor }, uShallowColor: { value: shallowColor },
      uWaveSpeed: { value: tuning.waveSpeed }, uRippleScale: { value: tuning.rippleScale },
      uFoamBoost: { value: tuning.foamBoost }, uSelfGlow: { value: tuning.selfGlow },
      uUseXAxis: { value: options.bankAxis === 'x' ? 1.0 : 0.0 },
      uBankWidthM: { value: options.bankWidthM ?? 3.2 },
      uSplatMap: { value: options.splatMap ?? null },
      uWorldSize: { value: new THREE.Vector2(options.worldWidthM ?? 84, options.worldDepthM ?? 64) },
      uUseSplatMask: { value: options.splatMap ? 1.0 : 0.0 },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
  })

  return {
    material,
    update(elapsedSec: number, dayNight: Ws3dDayNightState, wetness = 0) {
      uTime.value = elapsedSec; uNightFactor.value = dayNight.nightFactor; uWetness.value = wetness
      uDayNightTint.value.copy(dayNight.tintColor); uSunDir.value.copy(dayNight.sunDir); uSkyColor.value.copy(dayNight.skyHorizonColor)
    },
    dispose() { material.dispose() },
  }
}

export function updateWaterUniforms(handles: readonly Ws3dWaterUpdater[], elapsedSec: number, dayNight: Ws3dDayNightState, wetness = 0): void {
  for (const handle of handles) handle.update(elapsedSec, dayNight, wetness)
}

const NOOP_WATER_RAYCAST = (): void => undefined

export function buildWaterSurfaceRipples(
  zoneRoot: THREE.Group,
  waterAreas: readonly Ws3dWaterArea[],
  waterSurfaceY: number,
  disposables: { dispose: () => void }[],
): Ws3dWaterUpdater | null {
  if (waterAreas.length === 0) return null
  const ringCount = Math.min(8, Math.max(2, waterAreas.length))
  const ringGeo = new THREE.RingGeometry(0.18, 0.25, 24)
  ringGeo.rotateX(-Math.PI / 2)
  disposables.push(ringGeo)

  const rippleGroup = new THREE.Group()
  rippleGroup.name = 'WS3D_WaterSurfaceRipples'
  rippleGroup.raycast = NOOP_WATER_RAYCAST

  const rings: Array<{ readonly mesh: THREE.Mesh; readonly mat: THREE.MeshBasicMaterial; readonly phase: number; readonly maxScale: number }> = []
  for (let i = 0; i < ringCount; i += 1) {
    const areaIdx = Math.floor((i * waterAreas.length) / ringCount) % waterAreas.length
    const area = waterAreas[areaIdx]!
    const spanX = Math.max(0.4, area.maxX - area.minX)
    const spanZ = Math.max(0.4, area.maxZ - area.minZ)
    const fracX = 0.25 + ((i * 0.37) % 0.5)
    const fracZ = 0.25 + ((i * 0.53) % 0.5)
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe4f7f4,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(ringGeo, mat)
    mesh.position.set(area.minX + spanX * fracX, waterSurfaceY + 0.02, area.minZ + spanZ * fracZ)
    mesh.renderOrder = 3
    mesh.raycast = NOOP_WATER_RAYCAST
    disposables.push(mat)
    rippleGroup.add(mesh)
    rings.push({ mesh, mat, phase: (i / ringCount) + 0.13 * (i % 3), maxScale: 1.45 + (i % 3) * 0.35 })
  }
  zoneRoot.add(rippleGroup)

  return {
    update(elapsedSec: number, dayNight: Ws3dDayNightState) {
      const peakAlpha = 0.28 - dayNight.nightFactor * 0.08
      for (const r of rings) {
        const p = (elapsedSec * 0.32 + r.phase) % 1
        const s = 0.4 + p * r.maxScale
        r.mesh.scale.set(s, 1, s)
        r.mat.opacity = Math.sin(p * Math.PI) * peakAlpha
        r.mat.color.copy(dayNight.tintColor).lerp(dayNight.skyHorizonColor, 0.2)
      }
    },
    dispose() {
      rippleGroup.parent?.remove(rippleGroup)
    },
  }
}

export function buildBiomeWater(
  zoneRoot: THREE.Group,
  scene3d: Ws3dSceneManifest | null,
  elevation: Ws3dElevationField,
  splatTex: THREE.DataTexture,
  waterHandles: Ws3dWaterUpdater[],
  disposables: { dispose: () => void }[],
): Ws3dWaterArea[] {
  if (!elevation.hasWater()) return []
  const waterKind = scene3d?.biome.waterKind ?? 'stream'
  if (waterKind === 'none') return []
  const shallow = scene3d?.biome.waterTintShallow ?? '#88e2d7'
  const deep = scene3d?.biome.waterTintDeep ?? '#0a4e6b'
  const waterHandle = createBiomeWaterMaterial(waterKind, shallow, deep, {
    bankWidthM: 4,
    splatMap: splatTex,
    worldWidthM: elevation.worldWidthM,
    worldDepthM: elevation.worldDepthM,
  })
  const geo = new THREE.PlaneGeometry(elevation.worldWidthM, elevation.worldDepthM)
  geo.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(geo, waterHandle.material)
  mesh.position.set(elevation.worldWidthM * 0.5, elevation.waterSurfaceY, elevation.worldDepthM * 0.5)
  mesh.renderOrder = 2
  disposables.push(geo)
  waterHandles.push(waterHandle)
  zoneRoot.add(mesh)
  const areas = elevation.findWaterPoints(28).map((p) => ({ minX: p.wx - 1.2, maxX: p.wx + 1.2, minZ: p.wz - 1.0, maxZ: p.wz + 1.0 }))
  const ripples = buildWaterSurfaceRipples(zoneRoot, areas, elevation.waterSurfaceY, disposables)
  if (ripples) waterHandles.push(ripples)
  return areas
}
