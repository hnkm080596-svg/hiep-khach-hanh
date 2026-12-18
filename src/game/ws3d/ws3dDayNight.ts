// Warm-sun / cool-shadow HD-2D Dawn-Noon-Dusk-Night atmosphere controller with gentle seasonal daylight tint.

import * as THREE from 'three'
import { WORLD_DAY_DURATION_SEC } from '@/core/world/WorldClock'
import type { Ws3dActiveSeason } from './ws3dLivingWorldTypes'
import type { TimeOfDayMode } from './ws3dSchema'
import type { ActiveWeatherKind } from './ws3dWeatherParticles'

export type Ws3dDayPhase = 'dawn' | 'noon' | 'dusk' | 'night'

export interface Ws3dDayNightBiomeTint {
  readonly skyTintDay?: string; readonly skyTintDusk?: string
  readonly skyTintNight?: string; readonly dayNightBias?: string
}

export interface Ws3dDayNightState {
  readonly phase: Ws3dDayPhase; readonly nightFactor: number; readonly cycleProgress01: number
  readonly sunDir: THREE.Vector3; readonly tintColor: THREE.Color
  readonly skyTopColor: THREE.Color; readonly skyHorizonColor: THREE.Color; readonly fogColor: THREE.Color
  readonly fogDensity: number; readonly fogStartM: number; readonly fogMaxOpacity: number; readonly ambientGlowStrength: number
  readonly sunColor?: THREE.Color; readonly sunIntensity?: number
}

export interface Ws3dGlowTarget {
  readonly light?: THREE.PointLight; readonly emissiveMat?: THREE.MeshStandardMaterial
  readonly haloSprite?: THREE.Sprite; readonly haloMat?: THREE.SpriteMaterial; readonly haloBaseOpacity?: number
  readonly baseIntensity: number; readonly alwaysLit?: boolean; readonly zeroAtDay?: boolean; readonly flickerSeed?: number
}

interface DayNightKeyframe {
  readonly t: number; readonly phase: Ws3dDayPhase; readonly nightFactor: number
  readonly sunElevDeg: number; readonly sunAzimDeg: number; readonly sunColor: number; readonly sunIntensity: number
  readonly hemiSky: number; readonly hemiGround: number; readonly hemiIntensity: number
  readonly bounceColor: number; readonly bounceIntensity: number
  readonly fogColor: number; readonly fogDensity: number; readonly fogMaxOpacity: number
  readonly skyTop: number; readonly skyHorizon: number; readonly tintColor: number
}

interface SeasonalDaylightTint {
  readonly sunHex: number; readonly sunMix: number; readonly sunScale: number
  readonly hemiHex: number; readonly hemiMix: number
  readonly bounceHex: number; readonly bounceMix: number
  readonly fogHex: number; readonly fogMix: number
}

const DEFAULT_CYCLE_SECONDS = WORLD_DAY_DURATION_SEC
const AUTO_START_PROGRESS_OFFSET = 0.25
export const WS3D_FOG_START_M = 62.0
const OVERCAST_SUN_COLOR = new THREE.Color(0xbfd4e6); const OVERCAST_HEMI_SKY = new THREE.Color(0x7d9ab5)
const OVERCAST_FOG_COLOR = new THREE.Color(0x8ea4b5); const OVERCAST_SKY_TOP = new THREE.Color(0x5d7488)
const OVERCAST_SKY_HORIZON = new THREE.Color(0x93a8b8); const OVERCAST_TINT_COLOR = new THREE.Color(0xc9dae8)
const NIGHT_OVERCAST_SUN_COLOR = new THREE.Color(0x5c7eb0); const NIGHT_OVERCAST_HEMI_SKY = new THREE.Color(0x223862)
const NIGHT_OVERCAST_FOG_COLOR = new THREE.Color(0x0a1324); const NIGHT_OVERCAST_SKY_TOP = new THREE.Color(0x081020)
const NIGHT_OVERCAST_SKY_HORIZON = new THREE.Color(0x142440); const NIGHT_OVERCAST_TINT_COLOR = new THREE.Color(0x7e96bc)

const SEASON_DAYLIGHT_TINTS: Readonly<Record<Exclude<Ws3dActiveSeason, 'summer'>, SeasonalDaylightTint>> = {
  spring: { sunHex: 0xfff3d4, sunMix: 0.16, sunScale: 1.0, hemiHex: 0x8ebaff, hemiMix: 0.12, bounceHex: 0xffeacc, bounceMix: 0.10, fogHex: 0xfff0da, fogMix: 0.10 },
  autumn: { sunHex: 0xffc86e, sunMix: 0.26, sunScale: 1.0, hemiHex: 0x8ca6e2, hemiMix: 0.10, bounceHex: 0xffbb60, bounceMix: 0.22, fogHex: 0xf7d8a4, fogMix: 0.16 },
  winter: { sunHex: 0xe2effe, sunMix: 0.22, sunScale: 0.94, hemiHex: 0x98bee8, hemiMix: 0.18, bounceHex: 0xd0e2f4, bounceMix: 0.14, fogHex: 0xd8e7f6, fogMix: 0.18 },
}

// Warm oblique 35-36 deg golden #fff1a9 sun, sapphire sky fill, opposite warm-cool bounce, start-62m fog.
const DAY_NIGHT_KEYFRAMES: readonly DayNightKeyframe[] = [
  { t: 0.0, phase: 'dawn', nightFactor: 0.16, sunElevDeg: 22, sunAzimDeg: 122, sunColor: 0xffe4aa, sunIntensity: 2.45, hemiSky: 0x628ef0, hemiGround: 0x4c4838, hemiIntensity: 0.86, bounceColor: 0xe6dcc8, bounceIntensity: 0.56, fogColor: 0xf6dfc2, fogDensity: 0.004, fogMaxOpacity: 0.22, skyTop: 0x5c96d8, skyHorizon: 0xf8e0bd, tintColor: 0xffffff },
  { t: 0.22, phase: 'noon', nightFactor: 0.0, sunElevDeg: 36, sunAzimDeg: 145, sunColor: 0xfff1a9, sunIntensity: 3.15, hemiSky: 0x5c8cff, hemiGround: 0x4b4a34, hemiIntensity: 0.92, bounceColor: 0xdce8f8, bounceIntensity: 0.62, fogColor: 0xffecbf, fogDensity: 0.003, fogMaxOpacity: 0.20, skyTop: 0x5c9de0, skyHorizon: 0xf9ebd0, tintColor: 0xffffff },
  { t: 0.40, phase: 'noon', nightFactor: 0.0, sunElevDeg: 35, sunAzimDeg: 132, sunColor: 0xfff0a4, sunIntensity: 3.05, hemiSky: 0x5e8ef8, hemiGround: 0x4d4a34, hemiIntensity: 0.90, bounceColor: 0xdce6f4, bounceIntensity: 0.60, fogColor: 0xffecbf, fogDensity: 0.003, fogMaxOpacity: 0.20, skyTop: 0x5a9ad8, skyHorizon: 0xfae7c6, tintColor: 0xffffff },
  { t: 0.56, phase: 'dusk', nightFactor: 0.34, sunElevDeg: 20, sunAzimDeg: -135, sunColor: 0xffcb88, sunIntensity: 2.38, hemiSky: 0x5c7cd4, hemiGround: 0x463d48, hemiIntensity: 0.82, bounceColor: 0xdec8c8, bounceIntensity: 0.54, fogColor: 0xe6c3a4, fogDensity: 0.0042, fogMaxOpacity: 0.23, skyTop: 0x4e6cae, skyHorizon: 0xf2bf8c, tintColor: 0xfffdf8 },
  { t: 0.74, phase: 'night', nightFactor: 0.92, sunElevDeg: 36, sunAzimDeg: 150, sunColor: 0x7ca6ea, sunIntensity: 0.58, hemiSky: 0x284374, hemiGround: 0x151e30, hemiIntensity: 0.36, bounceColor: 0x385686, bounceIntensity: 0.18, fogColor: 0x0c152b, fogDensity: 0.0064, fogMaxOpacity: 0.30, skyTop: 0x091326, skyHorizon: 0x1a2e52, tintColor: 0xa4bce0 },
  { t: 0.92, phase: 'night', nightFactor: 0.84, sunElevDeg: 34, sunAzimDeg: -152, sunColor: 0x84aeef, sunIntensity: 0.56, hemiSky: 0x2c487c, hemiGround: 0x182236, hemiIntensity: 0.38, bounceColor: 0x3c5c90, bounceIntensity: 0.19, fogColor: 0x0e1830, fogDensity: 0.0060, fogMaxOpacity: 0.28, skyTop: 0x0b162c, skyHorizon: 0x1e345c, tintColor: 0xa8c0e4 },
]

const LOCKED_MODE_PROGRESS: Readonly<Record<Exclude<TimeOfDayMode, 'auto'>, number>> = {
  dawn: 0.06, noon: 0.28, dusk: 0.56, night: 0.78,
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const lerpScalar = (a: number, b: number, t: number): number => a + (b - a) * t
const lerpAngleDeg = (a: number, b: number, t: number): number => a + (((((b - a) % 360) + 540) % 360) - 180) * t

function sampleKeyframes(progress01: number): { readonly k0: DayNightKeyframe; readonly k1: DayNightKeyframe; readonly alpha: number } {
  const count = DAY_NIGHT_KEYFRAMES.length
  const p = ((progress01 % 1) + 1) % 1
  for (let i = 0; i < count; i += 1) {
    const cur = DAY_NIGHT_KEYFRAMES[i]!
    const next = DAY_NIGHT_KEYFRAMES[(i + 1) % count]!
    const span = next.t > cur.t ? next.t - cur.t : 1 - cur.t + next.t
    const dist = p >= cur.t ? p - cur.t : 1 - cur.t + p
    if (dist <= span) return { k0: cur, k1: next, alpha: span > 0 ? clamp01(dist / span) : 0 }
  }
  return { k0: DAY_NIGHT_KEYFRAMES[0]!, k1: DAY_NIGHT_KEYFRAMES[0]!, alpha: 0 }
}

function computeNightBiasShift(bias?: string): number {
  if (bias === 'twilight' || bias === 'nocturnal') return 0.14
  if (bias === 'bright') return -0.08
  return 0
}

export function syncOppositeBounceLight(bounceLight: THREE.DirectionalLight, sunDir: THREE.Vector3): void {
  const horiz = Math.hypot(sunDir.x, sunDir.z)
  const scale = horiz > 1e-4 ? 22 / Math.max(0.45, horiz) : 22
  bounceLight.position.set(-sunDir.x * scale, 11.5, -sunDir.z * scale)
}

export class Ws3dDayNightController {
  private readonly sunDir = new THREE.Vector3(0.48, 0.58, 0.65).normalize()
  private readonly sunColor = new THREE.Color(0xfff1a9)
  private readonly tintColor = new THREE.Color(0xffffff)
  private readonly skyTopColor = new THREE.Color(0x6db6e2)
  private readonly skyHorizonColor = new THREE.Color(0xedf2e2)
  private readonly fogColor = new THREE.Color(0xffecbf)
  private readonly scratchA = new THREE.Color()
  private readonly scratchB = new THREE.Color()

  private readonly glowTargets: Ws3dGlowTarget[] = []
  private readonly sunLight: THREE.DirectionalLight | null
  private readonly hemiLight: THREE.HemisphereLight | null
  private readonly bounceLight: THREE.DirectionalLight | null
  private readonly scene: THREE.Scene | null

  private sunIntensity = 3.15
  private flickerClock = 0
  private cycleSeconds: number
  private maxPointLights = 8
  private activeSeason: Ws3dActiveSeason = 'summer'
  private state: Ws3dDayNightState

  constructor(
    targets: {
      readonly scene?: THREE.Scene; readonly sunLight?: THREE.DirectionalLight
      readonly hemiLight?: THREE.HemisphereLight; readonly bounceLight?: THREE.DirectionalLight; readonly cycleSeconds?: number
    } = {},
  ) {
    this.scene = targets.scene ?? null
    this.sunLight = targets.sunLight ?? null
    this.hemiLight = targets.hemiLight ?? null
    this.bounceLight = targets.bounceLight ?? null
    this.cycleSeconds = Math.max(30, targets.cycleSeconds ?? DEFAULT_CYCLE_SECONDS)
    this.state = this.buildStateSnapshot('noon', 0, 0.32, 0.003, 0.20, 0.08)
  }

  private buildStateSnapshot(
    phase: Ws3dDayPhase, nightFactor: number, cycleProgress01: number,
    fogDensity: number, fogMaxOpacity: number, ambientGlowStrength: number,
  ): Ws3dDayNightState {
    return {
      phase, nightFactor, cycleProgress01, sunDir: this.sunDir, tintColor: this.tintColor,
      skyTopColor: this.skyTopColor, skyHorizonColor: this.skyHorizonColor, fogColor: this.fogColor,
      fogDensity, fogStartM: WS3D_FOG_START_M, fogMaxOpacity, ambientGlowStrength,
      sunColor: this.sunColor, sunIntensity: this.sunIntensity,
    }
  }

  public setActiveSeason(season: Ws3dActiveSeason): void { this.activeSeason = season }
  public setMaxPointLights(maxCount: number): void { this.maxPointLights = Math.max(0, Math.floor(maxCount)) }
  public getMaxPointLights(): number { return this.maxPointLights }
  public getActiveSeason(): Ws3dActiveSeason { return this.activeSeason }
  public registerGlowTarget(target: Ws3dGlowTarget): void { this.glowTargets.push(target) }
  public clearGlowTargets(): void { this.glowTargets.length = 0 }
  public getState(): Ws3dDayNightState { return this.state }

  public update(
    simElapsedSeconds: number, deltaSec: number, mode: TimeOfDayMode,
    biomeTint: Ws3dDayNightBiomeTint = {}, activeWeather?: ActiveWeatherKind, activeSeason?: Ws3dActiveSeason,
    persistedTimeOfDay01?: number,
  ): Ws3dDayNightState {
    if (activeSeason) this.activeSeason = activeSeason
    this.flickerClock += Math.max(0, deltaSec)
    const progress01 = mode === 'auto'
      ? (persistedTimeOfDay01 !== undefined && Number.isFinite(persistedTimeOfDay01)
          ? ((persistedTimeOfDay01 % 1) + 1) % 1
          : (((Math.max(0, simElapsedSeconds) / this.cycleSeconds + AUTO_START_PROGRESS_OFFSET) % 1) + 1) % 1)
      : LOCKED_MODE_PROGRESS[mode]

    const { k0, k1, alpha } = sampleKeyframes(progress01)
    const smooth = alpha * alpha * (3 - 2 * alpha)
    const nightFactor = clamp01(lerpScalar(k0.nightFactor, k1.nightFactor, smooth) + (mode === 'auto' ? computeNightBiasShift(biomeTint.dayNightBias) : 0))
    const phase = alpha < 0.5 ? k0.phase : k1.phase

    const elevRad = THREE.MathUtils.degToRad(lerpScalar(k0.sunElevDeg, k1.sunElevDeg, smooth))
    const azimRad = THREE.MathUtils.degToRad(lerpAngleDeg(k0.sunAzimDeg, k1.sunAzimDeg, smooth))
    this.sunDir.set(Math.sin(azimRad) * Math.cos(elevRad), Math.sin(elevRad), -Math.cos(azimRad) * Math.cos(elevRad)).normalize()

    this.lerpColors(k0, k1, smooth, biomeTint)
    let fogDensity = lerpScalar(k0.fogDensity, k1.fogDensity, smooth)
    let fogMaxOpacity = lerpScalar(k0.fogMaxOpacity, k1.fogMaxOpacity, smooth)
    const glowRamp = clamp01((nightFactor - 0.22) / 0.45)

    this.applySceneLights(k0, k1, smooth, fogDensity)
    this.applySeasonalDaylightTint(nightFactor)
    if (activeWeather === 'rain') {
      const overcast = this.applyRainOvercast(fogDensity, fogMaxOpacity, nightFactor)
      fogDensity = overcast.fogDensity; fogMaxOpacity = overcast.fogMaxOpacity
    }
    this.updateGlowTargets(glowRamp)

    this.state = this.buildStateSnapshot(phase, nightFactor, progress01, fogDensity, fogMaxOpacity, 0.08 + glowRamp * 1.52)
    return this.state
  }

  private applySeasonalDaylightTint(nightFactor: number): void {
    if (this.activeSeason === 'summer') return
    const dayWeight = clamp01(1 - nightFactor * 1.45)
    if (dayWeight <= 0.01) return
    const tint = SEASON_DAYLIGHT_TINTS[this.activeSeason]
    this.sunColor.lerp(this.scratchA.setHex(tint.sunHex), tint.sunMix * dayWeight)
    this.sunIntensity *= lerpScalar(1, tint.sunScale, dayWeight)
    if (this.sunLight) {
      this.sunLight.color.copy(this.sunColor)
      this.sunLight.intensity = this.sunIntensity
    }
    if (this.hemiLight) this.hemiLight.color.lerp(this.scratchA.setHex(tint.hemiHex), tint.hemiMix * dayWeight)
    if (this.bounceLight) this.bounceLight.color.lerp(this.scratchA.setHex(tint.bounceHex), tint.bounceMix * dayWeight)
    this.fogColor.lerp(this.scratchA.setHex(tint.fogHex), tint.fogMix * dayWeight)
    this.skyHorizonColor.lerp(this.scratchA.setHex(tint.fogHex), tint.fogMix * 0.65 * dayWeight)
    if (this.scene?.background instanceof THREE.Color) this.scene.background.copy(this.fogColor)
    if (this.scene?.fog instanceof THREE.FogExp2 || this.scene?.fog instanceof THREE.Fog) this.scene.fog.color.copy(this.fogColor)
  }

  private resolveOvercastTarget(dayColor: THREE.Color, nightColor: THREE.Color, nightFactor: number): THREE.Color {
    const nightDarken = Math.max(0.18, 1.0 - nightFactor * 0.72)
    return this.scratchA.copy(dayColor).multiplyScalar(nightDarken).lerp(nightColor, clamp01(nightFactor))
  }

  private applyRainOvercast(
    fogDensity: number, fogMaxOpacity: number, nightFactor: number,
  ): { readonly fogDensity: number; readonly fogMaxOpacity: number } {
    this.fogColor.lerp(this.resolveOvercastTarget(OVERCAST_FOG_COLOR, NIGHT_OVERCAST_FOG_COLOR, nightFactor), 0.48)
    this.skyTopColor.lerp(this.resolveOvercastTarget(OVERCAST_SKY_TOP, NIGHT_OVERCAST_SKY_TOP, nightFactor), 0.48)
    this.skyHorizonColor.lerp(this.resolveOvercastTarget(OVERCAST_SKY_HORIZON, NIGHT_OVERCAST_SKY_HORIZON, nightFactor), 0.48)
    this.tintColor.lerp(this.resolveOvercastTarget(OVERCAST_TINT_COLOR, NIGHT_OVERCAST_TINT_COLOR, nightFactor), 0.32)
    this.sunColor.lerp(this.resolveOvercastTarget(OVERCAST_SUN_COLOR, NIGHT_OVERCAST_SUN_COLOR, nightFactor), 0.45)
    this.sunIntensity *= 0.58
    if (this.sunLight) {
      this.sunLight.color.copy(this.sunColor)
      this.sunLight.intensity = this.sunIntensity
    }
    if (this.hemiLight) {
      this.hemiLight.color.lerp(this.resolveOvercastTarget(OVERCAST_HEMI_SKY, NIGHT_OVERCAST_HEMI_SKY, nightFactor), 0.4)
      this.hemiLight.intensity *= lerpScalar(1.08, 0.88, nightFactor)
    }
    if (this.bounceLight) this.bounceLight.intensity *= 0.72
    const nextDensity = Math.min(0.018, fogDensity * 1.45)
    const nextOpacity = Math.min(0.38, fogMaxOpacity + 0.08)
    if (this.scene?.background instanceof THREE.Color) this.scene.background.copy(this.fogColor)
    if (this.scene?.fog instanceof THREE.FogExp2) { this.scene.fog.color.copy(this.fogColor); this.scene.fog.density = nextDensity }
    return { fogDensity: nextDensity, fogMaxOpacity: nextOpacity }
  }

  private lerpColors(k0: DayNightKeyframe, k1: DayNightKeyframe, t: number, biomeTint: Ws3dDayNightBiomeTint): void {
    this.fogColor.copy(this.scratchA.setHex(k0.fogColor)).lerp(this.scratchB.setHex(k1.fogColor), t)
    this.skyTopColor.copy(this.scratchA.setHex(k0.skyTop)).lerp(this.scratchB.setHex(k1.skyTop), t)
    this.skyHorizonColor.copy(this.scratchA.setHex(k0.skyHorizon)).lerp(this.scratchB.setHex(k1.skyHorizon), t)
    this.tintColor.copy(this.scratchA.setHex(k0.tintColor)).lerp(this.scratchB.setHex(k1.tintColor), t)
    if (k1.phase === 'night' && biomeTint.skyTintNight) this.skyTopColor.lerp(this.scratchA.set(biomeTint.skyTintNight), t * 0.35)
    else if (k1.phase === 'dusk' && biomeTint.skyTintDusk) this.skyHorizonColor.lerp(this.scratchA.set(biomeTint.skyTintDusk), t * 0.35)
    else if (biomeTint.skyTintDay && k0.phase === 'noon') this.skyHorizonColor.lerp(this.scratchA.set(biomeTint.skyTintDay), (1 - t) * 0.25)
  }

  private applySceneLights(k0: DayNightKeyframe, k1: DayNightKeyframe, t: number, fogDensity: number): void {
    this.sunColor.copy(this.scratchA.setHex(k0.sunColor)).lerp(this.scratchB.setHex(k1.sunColor), t)
    this.sunIntensity = lerpScalar(k0.sunIntensity, k1.sunIntensity, t)
    if (this.sunLight) {
      this.sunLight.color.copy(this.sunColor)
      this.sunLight.intensity = this.sunIntensity
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.scratchA.setHex(k0.hemiSky)).lerp(this.scratchB.setHex(k1.hemiSky), t)
      this.hemiLight.groundColor.copy(this.scratchA.setHex(k0.hemiGround)).lerp(this.scratchB.setHex(k1.hemiGround), t)
      this.hemiLight.intensity = lerpScalar(k0.hemiIntensity, k1.hemiIntensity, t)
    }
    if (this.bounceLight) {
      this.bounceLight.color.copy(this.scratchA.setHex(k0.bounceColor)).lerp(this.scratchB.setHex(k1.bounceColor), t)
      this.bounceLight.intensity = lerpScalar(k0.bounceIntensity, k1.bounceIntensity, t)
      syncOppositeBounceLight(this.bounceLight, this.sunDir)
    }
    if (this.scene) {
      if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.fogColor)
      if (this.scene.fog instanceof THREE.FogExp2) { this.scene.fog.color.copy(this.fogColor); this.scene.fog.density = fogDensity }
      else if (this.scene.fog instanceof THREE.Fog) this.scene.fog.color.copy(this.fogColor)
    }
  }

  private updateGlowTargets(glowRamp: number): void {
    let activeLightCount = 0
    for (const target of this.glowTargets) {
      const seed = target.flickerSeed ?? 0
      const flicker = 1 + Math.sin(this.flickerClock * 6.8 + seed) * 0.08 + Math.sin(this.flickerClock * 13.1 + seed * 1.7) * 0.05
      const activeRatio = target.alwaysLit
        ? Math.max(0.42, 0.42 + glowRamp * (0.85 - 0.42))
        : target.zeroAtDay ? glowRamp * 0.95 : 0.08 + glowRamp * 0.95
      if (target.light) {
        // Keep visible = true ALWAYS to eliminate NUM_POINT_LIGHTS shader recompiles on dawn/dusk transitions.
        target.light.visible = true
        const shouldEnable = activeRatio > 0.001 && activeLightCount < this.maxPointLights
        if (shouldEnable) {
          target.light.intensity = target.baseIntensity * activeRatio * flicker
          activeLightCount += 1
        } else {
          target.light.intensity = 0
        }
      }
      if (target.emissiveMat) target.emissiveMat.emissiveIntensity = activeRatio * 0.75 * flicker
      if (target.haloSprite && target.haloMat) {
        const visible = activeRatio > 0.015
        target.haloSprite.visible = visible
        if (visible) {
          const haloScale = Math.min(1, activeRatio / 0.85)
          target.haloMat.opacity = Math.min(0.20, (target.haloBaseOpacity ?? 0.20) * haloScale * (0.94 + (flicker - 1) * 0.6))
        }
      }
    }
  }
}

const NOOP_LANTERN_RAYCAST = (): void => undefined

let sharedRadialGlowTex: THREE.DataTexture | null = null

function getSharedSoftRadialGlowTexture(): THREE.DataTexture {
  if (sharedRadialGlowTex) return sharedRadialGlowTex
  const size = 32; const data = new Uint8Array(size * size * 4); const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - center) / center, (y - center) / center))
      const falloff = Math.pow(Math.max(0, 1 - r), 2.8); const warmCore = Math.pow(Math.max(0, 1 - r), 6.0)
      const idx = (y * size + x) * 4
      data[idx] = 255; data[idx + 1] = Math.round(190 + warmCore * 60)
      data[idx + 2] = Math.round(92 + warmCore * 115); data[idx + 3] = Math.round(falloff * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false; tex.needsUpdate = true
  sharedRadialGlowTex = tex
  return tex
}

export function attachWarmLanternPool(
  root: THREE.Group, dayNight: Ws3dDayNightController, disposables: { dispose: () => void }[],
  pos: readonly [number, number, number],
  options: { readonly color?: string; readonly intensity?: number; readonly distance?: number; readonly withHalo?: boolean; readonly haloSizeM?: number } = {},
): void {
  const color = options.color ?? '#ffba5c'; const baseIntensity = options.intensity ?? 4.2
  const light = new THREE.PointLight(color, 0, options.distance ?? 16, 1.80)
  // Keep visible = true ALWAYS (intensity = 0 at daytime) so dawn/dusk never stalls scene shaders.
  light.visible = true
  light.position.set(pos[0], pos[1], pos[2]); light.updateMatrix(); light.matrixAutoUpdate = false; light.matrixWorldAutoUpdate = false
  root.add(light)

  let haloSprite: THREE.Sprite | undefined; let haloMat: THREE.SpriteMaterial | undefined
  if (options.withHalo === true) {
    const tex = getSharedSoftRadialGlowTexture()
    haloMat = new THREE.SpriteMaterial({
      map: tex, color: new THREE.Color(color), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    haloSprite = new THREE.Sprite(haloMat)
    haloSprite.name = 'WS3D_NightLanternHalo'; haloSprite.position.set(pos[0], pos[1], pos[2])
    const sizeM = options.haloSizeM ?? 0.90
    haloSprite.scale.set(sizeM, sizeM, 1); haloSprite.visible = false
    haloSprite.renderOrder = 8; haloSprite.raycast = NOOP_LANTERN_RAYCAST
    haloSprite.updateMatrix(); haloSprite.matrixAutoUpdate = false; haloSprite.matrixWorldAutoUpdate = false
    haloSprite.userData.ws3dHideInReflection = true
    root.add(haloSprite); disposables.push(haloMat)
  }
  dayNight.registerGlowTarget({
    light, haloSprite, haloMat, haloBaseOpacity: 0.20, baseIntensity, alwaysLit: false, zeroAtDay: true,
    flickerSeed: pos[0] * 0.37 + pos[2] * 0.53,
  })
}
