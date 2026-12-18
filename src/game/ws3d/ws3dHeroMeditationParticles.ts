// Gentle ascending helical qi particle swirl around the seated hero while meditating
// ([Z] rest / Chu Thien and Dai Toa Thien), reusing cached TravelRespawn particle shaders
// with Heart-Method-tinted sub-bloom linear HDR palettes (< 1.0 RGB).

import * as THREE from 'three'
import { resolveHeartMethodAuraSpec } from './ws3dHeartMethodAuraSpecs'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import {
  commitInstancedMesh,
  createAdditiveShaderMat,
  createInstancedQuadBuffers,
  PIXEL_MOTE_FRAG,
  PIXEL_MOTE_VERT,
  STAR_FRAG,
  STAR_VERT,
  type InstancedParticleBuffers,
} from './ws3dTravelRespawnShaders'

export const MEDITATION_MOTE_COUNT = 48
export const MEDITATION_STAR_COUNT = 14

export interface HeroMeditationParticleUpdateInput {
  readonly elapsedSec: number
  readonly ramp01: number
  readonly heroVisible: boolean
  readonly scrollId: string | null
}

export interface HeroMeditationParticleDiagnostic {
  readonly active: boolean
  readonly scrollId: string | null
  readonly motesWritten: number
  readonly starsWritten: number
  readonly palettePeakRgb: number
}

interface MeditationMoteDesc {
  readonly phase: number
  readonly speed: number
  readonly angle0: number
  readonly dir: 1 | -1
  readonly omega: number
  readonly baseR: number
  readonly radialAmp: number
  readonly radialFreq: number
  readonly sizeM: number
  readonly stretch: number
  readonly paletteIdx: 0 | 1 | 2
  readonly seed: number
}

interface MeditationStarDesc {
  readonly phase: number
  readonly speed: number
  readonly angle0: number
  readonly omega: number
  readonly baseR: number
  readonly sizeM: number
  readonly rotRad: number
  readonly paletteIdx: 0 | 1 | 2
  readonly seed: number
}

type Rgb3 = readonly [number, number, number]
type MeditationPalette = readonly [Rgb3, Rgb3, Rgb3]

const NOOP_RAYCAST = (): void => undefined
const TWO_PI = Math.PI * 2
const HDR_CAP = 0.88
const DEFAULT_PALETTE: MeditationPalette = [
  [0.24, 0.78, 0.60],
  [0.86, 0.64, 0.22],
  [0.76, 0.88, 0.84],
]
const TMP_COLOR = new THREE.Color()
const PALETTE_CACHE = new Map<string, MeditationPalette>()

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const smoothstep01 = (edge0: number, edge1: number, x: number): number => {
  const t = clamp01((x - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildMeditationMotes(): readonly MeditationMoteDesc[] {
  const rng = createMulberry32(0x4a82e9c1)
  const out: MeditationMoteDesc[] = []
  for (let i = 0; i < MEDITATION_MOTE_COUNT; i += 1) {
    const isOuterCounter = i % 4 === 0
    const palRoll = rng()
    out.push({
      phase: (i + rng() * 0.65) / MEDITATION_MOTE_COUNT,
      speed: 0.22 + rng() * 0.14,
      angle0: rng() * TWO_PI,
      dir: isOuterCounter ? -1 : 1,
      omega: isOuterCounter ? 0.65 + rng() * 0.30 : 0.95 + rng() * 0.50,
      baseR: 0.38 + rng() * 0.40,
      radialAmp: 0.035 + rng() * 0.04,
      radialFreq: 1.6 + rng() * 1.4,
      sizeM: 0.036 + rng() * 0.022,
      stretch: i % 4 === 1 ? 0.22 + rng() * 0.14 : 0,
      paletteIdx: palRoll < 0.50 ? 0 : palRoll < 0.80 ? 1 : 2,
      seed: rng() * 100,
    })
  }
  return out
}

function buildMeditationStars(): readonly MeditationStarDesc[] {
  const rng = createMulberry32(0x9b1f73d5)
  const out: MeditationStarDesc[] = []
  for (let i = 0; i < MEDITATION_STAR_COUNT; i += 1) {
    out.push({
      phase: (i + 0.3 + rng() * 0.5) / MEDITATION_STAR_COUNT,
      speed: 0.18 + rng() * 0.11,
      angle0: (i / MEDITATION_STAR_COUNT) * TWO_PI + (rng() - 0.5) * 0.3,
      omega: 0.82 + rng() * 0.42,
      baseR: 0.42 + rng() * 0.34,
      sizeM: 0.056 + rng() * 0.032,
      rotRad: (rng() - 0.5) * 0.2,
      paletteIdx: i % 3 === 0 ? 1 : i % 5 === 0 ? 2 : 0,
      seed: rng() * 80,
    })
  }
  return out
}

function toCappedLinearRgb(hex: number, scale = 1.0): Rgb3 {
  TMP_COLOR.setHex(hex)
  const peak = Math.max(TMP_COLOR.r, TMP_COLOR.g, TMP_COLOR.b, 1e-4)
  const gain = Math.min(scale, HDR_CAP / peak)
  return [TMP_COLOR.r * gain, TMP_COLOR.g * gain, TMP_COLOR.b * gain]
}

export function resolveMeditationPalette(scrollId: string | null): MeditationPalette {
  if (!scrollId || scrollId === 'co_ban_noi_cong') return DEFAULT_PALETTE
  const cached = PALETTE_CACHE.get(scrollId)
  if (cached) return cached
  const spec = resolveHeartMethodAuraSpec(scrollId)
  if (!spec || spec.scrollId === 'co_ban_noi_cong') {
    PALETTE_CACHE.set(scrollId, DEFAULT_PALETTE)
    return DEFAULT_PALETTE
  }
  const palette: MeditationPalette = [
    toCappedLinearRgb(spec.primaryHex, 0.96),
    toCappedLinearRgb(spec.reactiveHex, 0.86),
    toCappedLinearRgb(spec.accentHex, 0.82),
  ]
  PALETTE_CACHE.set(scrollId, palette)
  return palette
}

function peakPaletteChannel(pal: MeditationPalette): number {
  let maxVal = 0
  for (const rgb of pal) {
    maxVal = Math.max(maxVal, rgb[0], rgb[1], rgb[2])
  }
  return maxVal
}

export class Ws3dHeroMeditationParticles {
  public readonly root = new THREE.Group()
  private readonly moteMat = createAdditiveShaderMat(PIXEL_MOTE_VERT, PIXEL_MOTE_FRAG)
  private readonly starMat = createAdditiveShaderMat(STAR_VERT, STAR_FRAG)
  private readonly moteBuf: InstancedParticleBuffers = createInstancedQuadBuffers(MEDITATION_MOTE_COUNT, true)
  private readonly starBuf: InstancedParticleBuffers = createInstancedQuadBuffers(MEDITATION_STAR_COUNT, false)
  private readonly motesMesh: THREE.Mesh
  private readonly starsMesh: THREE.Mesh
  private readonly moteDescs = buildMeditationMotes()
  private readonly starDescs = buildMeditationStars()
  private active = false
  private lastScrollId: string | null = null
  private lastMotesWritten = 0
  private lastStarsWritten = 0
  private lastPeakRgb = 0
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_HeroMeditationParticles'
    this.root.raycast = NOOP_RAYCAST
    this.motesMesh = this.buildMesh('WS3D_HeroMeditationMotes', this.moteBuf.geometry, this.moteMat, 26)
    this.starsMesh = this.buildMesh('WS3D_HeroMeditationStars', this.starBuf.geometry, this.starMat, 27)
    this.root.add(this.motesMesh, this.starsMesh)
    setWs3dSubtreeActive(this.root, false)
  }

  private buildMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, renderOrder: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    mesh.visible = false
    mesh.renderOrder = renderOrder
    mesh.frustumCulled = false
    mesh.raycast = NOOP_RAYCAST
    return mesh
  }

  public update(input: HeroMeditationParticleUpdateInput): void {
    if (this.disposed) return
    const ramp = clamp01(input.ramp01)
    const shouldShow = input.heroVisible && ramp > 0.008
    if (!shouldShow) {
      if (this.active) {
        this.active = false
        this.lastMotesWritten = 0
        this.lastStarsWritten = 0
        commitInstancedMesh(this.motesMesh, this.moteBuf, 0)
        commitInstancedMesh(this.starsMesh, this.starBuf, 0)
      }
      setWs3dSubtreeActive(this.root, false)
      return
    }

    this.active = true
    setWs3dSubtreeActive(this.root, true)
    const elapsed = Number.isFinite(input.elapsedSec) ? input.elapsedSec : 0
    const palette = resolveMeditationPalette(input.scrollId)
    this.lastScrollId = input.scrollId
    this.lastPeakRgb = peakPaletteChannel(palette)

    for (let i = 0; i < this.moteDescs.length; i += 1) {
      const m = this.moteDescs[i]!
      const u = (((elapsed * m.speed + m.phase) % 1) + 1) % 1
      const y = 0.08 + u * 1.24
      const rad = m.baseR * (0.82 + 0.22 * Math.sin(u * Math.PI)) + Math.sin(elapsed * m.radialFreq + m.seed) * m.radialAmp
      const ang = m.angle0 + m.dir * elapsed * m.omega + m.dir * u * 1.65
      const cosA = Math.cos(ang)
      const sinA = Math.sin(ang)
      const tangVel = m.dir * m.omega * rad
      const alpha = smoothstep01(0, 0.18, u) * (1 - smoothstep01(0.72, 1.0, u)) * ramp * 0.72
      const rgb = palette[m.paletteIdx]!
      const o3 = i * 3
      const p4 = i * 4
      this.moteBuf.offsetArr[o3] = cosA * rad
      this.moteBuf.offsetArr[o3 + 1] = y
      this.moteBuf.offsetArr[o3 + 2] = sinA * rad
      if (this.moteBuf.velArr) {
        this.moteBuf.velArr[o3] = -sinA * tangVel
        this.moteBuf.velArr[o3 + 1] = m.speed * 1.24
        this.moteBuf.velArr[o3 + 2] = cosA * tangVel
      }
      this.moteBuf.colorArr[o3] = rgb[0]
      this.moteBuf.colorArr[o3 + 1] = rgb[1]
      this.moteBuf.colorArr[o3 + 2] = rgb[2]
      this.moteBuf.paramsArr[p4] = m.sizeM * (0.88 + 0.20 * Math.sin(u * Math.PI))
      this.moteBuf.paramsArr[p4 + 1] = alpha
      this.moteBuf.paramsArr[p4 + 2] = m.stretch
      this.moteBuf.paramsArr[p4 + 3] = 0.08
    }

    for (let i = 0; i < this.starDescs.length; i += 1) {
      const s = this.starDescs[i]!
      const u = (((elapsed * s.speed + s.phase) % 1) + 1) % 1
      const y = 0.12 + u * 1.18
      const rad = s.baseR * (0.84 + 0.20 * Math.sin(u * Math.PI))
      const ang = s.angle0 + elapsed * s.omega
      const twinkle = 0.78 + 0.22 * Math.sin(elapsed * 4.5 + s.seed)
      const alpha = smoothstep01(0, 0.20, u) * (1 - smoothstep01(0.74, 1.0, u)) * ramp * twinkle * 0.74
      const rgb = palette[s.paletteIdx]!
      const o3 = i * 3
      const p4 = i * 4
      this.starBuf.offsetArr[o3] = Math.cos(ang) * rad
      this.starBuf.offsetArr[o3 + 1] = y
      this.starBuf.offsetArr[o3 + 2] = Math.sin(ang) * rad
      this.starBuf.colorArr[o3] = rgb[0]
      this.starBuf.colorArr[o3 + 1] = rgb[1]
      this.starBuf.colorArr[o3 + 2] = rgb[2]
      this.starBuf.paramsArr[p4] = s.sizeM * (0.86 + 0.24 * Math.sin(u * Math.PI))
      this.starBuf.paramsArr[p4 + 1] = alpha
      this.starBuf.paramsArr[p4 + 2] = s.rotRad
      this.starBuf.paramsArr[p4 + 3] = 0.10
    }

    this.lastMotesWritten = MEDITATION_MOTE_COUNT
    this.lastStarsWritten = MEDITATION_STAR_COUNT
    commitInstancedMesh(this.motesMesh, this.moteBuf, MEDITATION_MOTE_COUNT)
    commitInstancedMesh(this.starsMesh, this.starBuf, MEDITATION_STAR_COUNT)
  }

  public getDiagnostic(): HeroMeditationParticleDiagnostic {
    return {
      active: this.active,
      scrollId: this.lastScrollId,
      motesWritten: this.lastMotesWritten,
      starsWritten: this.lastStarsWritten,
      palettePeakRgb: this.lastPeakRgb,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.active = false
    this.moteBuf.geometry.dispose()
    this.starBuf.geometry.dispose()
    this.moteMat.dispose()
    this.starMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
