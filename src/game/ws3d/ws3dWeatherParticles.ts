// GPU weather particle pool, crisp alpha textures, and style tables for ws3dAtmosphere.

import * as THREE from 'three'
import type { WeatherOverrideMode } from './ws3dSchema'

export interface ParticleInstance {
  x: number
  y: number
  z: number
  readonly speed: number
  readonly scale: number
  readonly phase: number
  readonly rotY: number
}

export type ActiveWeatherKind =
  | 'clear'
  | 'rain'
  | 'cherry-blossoms'
  | 'falling-leaves'
  | 'snow'
  | 'spores'
  | 'mist'

export interface WeatherStyleSpec {
  readonly colorHex: number
  readonly opacity: number
  readonly count: number
  readonly fallRate: number
  readonly windMult: number
}

export const WEATHER_STYLE_TABLE: Readonly<Record<ActiveWeatherKind, WeatherStyleSpec>> = {
  clear: { colorHex: 0xffffff, opacity: 0, count: 0, fallRate: 0, windMult: 1 },
  rain: { colorHex: 0xcbe8f6, opacity: 0.58, count: 220, fallRate: 14.5, windMult: 1.8 },
  'cherry-blossoms': { colorHex: 0xffb7d5, opacity: 0.88, count: 140, fallRate: 1.75, windMult: 2.6 },
  'falling-leaves': { colorHex: 0xd97c38, opacity: 0.9, count: 130, fallRate: 1.75, windMult: 2.6 },
  snow: { colorHex: 0xf0f6ff, opacity: 0.85, count: 180, fallRate: 1.5, windMult: 2.1 },
  spores: { colorHex: 0x78f0b8, opacity: 0.82, count: 110, fallRate: -0.55, windMult: 1.6 },
  mist: { colorHex: 0xd8e8ea, opacity: 0.18, count: 42, fallRate: -0.15, windMult: 1.3 },
}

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

export function resolveEffectiveWeather(mode: WeatherOverrideMode, biomeDefault: string): ActiveWeatherKind {
  return mode === 'biome' ? normalizeWeatherKind(biomeDefault) : mode
}

export function sampleWindAt(
  wx: number,
  wz: number,
  elapsedSec: number,
  strength = 0.6,
  angleRad = 0.25,
): { readonly x: number; readonly z: number } {
  const gust = 0.65 + 0.35 * Math.sin(elapsedSec * 1.45 + wx * 0.22 + wz * 0.18)
  const flutter = 0.22 * Math.cos(elapsedSec * 3.1 - wx * 0.45 + wz * 0.38)
  const mag = strength * (gust + flutter)
  return { x: Math.cos(angleRad) * mag, z: Math.sin(angleRad) * mag }
}

export function createWeatherParticlePool(count: number, seed = 42071): ParticleInstance[] {
  let s = seed >>> 0
  const rng = (): number => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pool: ParticleInstance[] = []
  for (let i = 0; i < count; i += 1) {
    pool.push({
      x: (rng() - 0.5) * 34,
      y: rng() * 11,
      z: (rng() - 0.5) * 26,
      speed: 0.75 + rng() * 0.65,
      scale: 0.7 + rng() * 0.65,
      phase: rng() * Math.PI * 2,
      rotY: rng() * Math.PI * 2,
    })
  }
  return pool
}

export function createMistPuffTexture(disposables: { dispose: () => void }[]): THREE.DataTexture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    const ny = ((y + 0.5) / size) * 2 - 1
    for (let x = 0; x < size; x += 1) {
      const nx = ((x + 0.5) / size) * 2 - 1
      const r = Math.hypot(nx, ny)
      const alpha = r >= 0.92 ? 0 : Math.round(Math.pow(Math.cos((r / 0.92) * Math.PI * 0.5), 2) * 235)
      const idx = (y * size + x) * 4
      data[idx] = 236
      data[idx + 1] = 244
      data[idx + 2] = 248
      data[idx + 3] = alpha
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  disposables.push(tex)
  return tex
}

export function createPixelFlakeTexture(disposables: { dispose: () => void }[]): THREE.DataTexture {
  const size = 8
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.hypot(x - 3.5, y - 3.5)
      const alpha = r > 3.6 ? 0 : r > 2.4 ? 185 : 255
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = 255
      data[idx + 2] = 255
      data[idx + 3] = alpha
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  disposables.push(tex)
  return tex
}

function wrapWeatherY(p: ParticleInstance, isMist: boolean): void {
  if (isMist) {
    if (p.y > 4.0) p.y = 0.5 + ((p.phase * 0.52) % 3.3)
    else if (p.y < 0.5) p.y = 3.8
    return
  }
  if (p.y < 0.05) p.y = 10.8
  if (p.y > 11.2) p.y = 0.35
}

export function stepWeatherParticleMesh(
  kind: ActiveWeatherKind,
  spec: WeatherStyleSpec,
  particles: ParticleInstance[],
  particleMesh: THREE.InstancedMesh,
  rainSplashMesh: THREE.InstancedMesh,
  dummy: THREE.Object3D,
  deltaSec: number,
  elapsedSec: number,
  focusPos: THREE.Vector3,
  windX: number,
  windZ: number,
): void {
  const isRain = kind === 'rain'
  const isMist = kind === 'mist'
  const isSpore = kind === 'spores'
  particleMesh.count = spec.count

  for (let i = 0; i < spec.count; i += 1) {
    const p = particles[i]!
    p.y -= spec.fallRate * p.speed * deltaSec
    p.x += (windX * spec.windMult + Math.sin(elapsedSec * 1.8 + p.phase) * 0.45) * deltaSec
    p.z += windZ * 1.8 * deltaSec
    wrapWeatherY(p, isMist)
    if (p.x > 17) p.x -= 34
    if (p.x < -17) p.x += 34
    if (p.z > 13) p.z -= 26
    if (p.z < -13) p.z += 26

    dummy.position.set(focusPos.x + p.x, focusPos.y + p.y, focusPos.z + p.z)
    if (isRain) {
      dummy.rotation.set(0, 0, -0.16)
      dummy.scale.set(0.24, 2.2 * p.scale, 1)
    } else if (isMist) {
      dummy.rotation.set(-0.22, 0, 0)
      dummy.scale.set(16.0 * p.scale, 8.0 * p.scale, 1)
    } else {
      dummy.rotation.set(elapsedSec * 1.6 + p.phase, p.rotY + elapsedSec * 0.9, p.phase)
      dummy.scale.setScalar(isSpore ? 0.55 * p.scale : 0.85 * p.scale)
    }
    dummy.updateMatrix()
    particleMesh.setMatrixAt(i, dummy.matrix)
  }
  particleMesh.instanceMatrix.needsUpdate = true

  if (!isRain) return
  rainSplashMesh.count = 72
  for (let i = 0; i < 72; i += 1) {
    const p = particles[i]!
    const pulse = (elapsedSec * 2.8 + p.phase) % 1
    dummy.position.set(focusPos.x + p.x, focusPos.y + 0.03, focusPos.z + p.z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.setScalar(0.5 + pulse * 1.45)
    dummy.updateMatrix()
    rainSplashMesh.setMatrixAt(i, dummy.matrix)
  }
  rainSplashMesh.instanceMatrix.needsUpdate = true
}

export const LIGHT_BEAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const LIGHT_BEAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float sideFade = pow(clamp(sin(vUv.x * 3.14159265), 0.0, 1.0), 1.65);
  float topFade = smoothstep(1.0, 0.72, vUv.y);
  float botFade = smoothstep(0.0, 0.34, vUv.y);
  float bands = 0.74 + 0.26 * sin(vUv.x * 18.0 + uTime * 0.35) * cos(vUv.x * 9.0 - uTime * 0.22);
  float alpha = sideFade * topFade * botFade * bands * uOpacity;
  if (alpha < 0.002) discard;
  gl_FragColor = vec4(uColor, alpha);
}`

export const FOG_SHEET_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

export const FOG_SHEET_FRAG = /* glsl */ `
uniform float uTime;
uniform float uOpacity;
uniform vec3 uFogColor;
uniform float uPhaseOffset;
varying vec2 vUv;
float fHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}
float fNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x),
    mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}
void main() {
  vec2 c = (vUv - 0.5) * 2.0;
  float radial = 1.0 - smoothstep(0.32, 0.98, length(c * vec2(1.0, 1.15)));
  float wisps = fNoise(vUv * vec2(3.6, 2.2) + vec2(uTime * 0.035 + uPhaseOffset, -uTime * 0.012)) * 0.65
              + fNoise(vUv * vec2(6.4, 4.1) + vec2(-uTime * 0.022 + uPhaseOffset * 1.7, uTime * 0.018)) * 0.35;
  float alpha = radial * smoothstep(0.24, 0.82, wisps) * uOpacity;
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(uFogColor, alpha);
}`
