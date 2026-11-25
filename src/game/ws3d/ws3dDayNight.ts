// Warm-sun / cool-shadow HD-2D Dawn-Noon-Dusk-Night atmosphere controller.

import * as THREE from 'three'
import type { TimeOfDayMode } from './ws3dSchema'

export type Ws3dDayPhase = 'dawn' | 'noon' | 'dusk' | 'night'

export interface Ws3dDayNightBiomeTint {
  readonly skyTintDay?: string
  readonly skyTintDusk?: string
  readonly skyTintNight?: string
  readonly dayNightBias?: string
}

export interface Ws3dDayNightState {
  readonly phase: Ws3dDayPhase
  readonly nightFactor: number
  readonly cycleProgress01: number
  readonly sunDir: THREE.Vector3
  readonly tintColor: THREE.Color
  readonly skyTopColor: THREE.Color
  readonly skyHorizonColor: THREE.Color
  readonly fogColor: THREE.Color
  readonly fogDensity: number
  readonly fogStartM: number
  readonly fogMaxOpacity: number
  readonly ambientGlowStrength: number
}

export interface Ws3dGlowTarget {
  readonly light?: THREE.PointLight
  readonly emissiveMat?: THREE.MeshStandardMaterial
  readonly haloSprite?: THREE.Sprite
  readonly haloMat?: THREE.SpriteMaterial
  readonly haloBaseOpacity?: number
  readonly baseIntensity: number
  readonly alwaysLit?: boolean
  readonly zeroAtDay?: boolean
  readonly flickerSeed?: number
}

interface DayNightKeyframe {
  readonly t: number
  readonly phase: Ws3dDayPhase
  readonly nightFactor: number
  readonly sunElevDeg: number
  readonly sunAzimDeg: number
  readonly sunColor: number
  readonly sunIntensity: number
  readonly hemiSky: number
  readonly hemiGround: number
  readonly hemiIntensity: number
  readonly bounceColor: number
  readonly bounceIntensity: number
  readonly fogColor: number
  readonly fogDensity: number
  readonly fogMaxOpacity: number
  readonly skyTop: number
  readonly skyHorizon: number
  readonly tintColor: number
}

const DEFAULT_CYCLE_SECONDS = 360
const AUTO_START_PROGRESS_OFFSET = 0.25
const WS3D_FOG_START_M = 34.0

// Verbatim WS BP_JHEnvironment_JN lighting: low 32 deg golden #fff1a9 sun, sapphire sky fill, start-24m warm/indigo fog.
const DAY_NIGHT_KEYFRAMES: readonly DayNightKeyframe[] = [
  {
    t: 0.0, phase: 'dawn', nightFactor: 0.16, sunElevDeg: 22, sunAzimDeg: 122,
    sunColor: 0xffe4aa, sunIntensity: 2.45, hemiSky: 0x628ef0, hemiGround: 0x4c4838, hemiIntensity: 0.86,
    bounceColor: 0xffe2b4, bounceIntensity: 0.52, fogColor: 0xf6dfc2, fogDensity: 0.004, fogMaxOpacity: 0.22,
    skyTop: 0x5c96d8, skyHorizon: 0xf8e0bd, tintColor: 0xffffff,
  },
  {
    t: 0.22, phase: 'noon', nightFactor: 0.0, sunElevDeg: 32, sunAzimDeg: 145,
    sunColor: 0xfff1a9, sunIntensity: 3.15, hemiSky: 0x5c8cff, hemiGround: 0x4b4a34, hemiIntensity: 0.92,
    bounceColor: 0xffebb8, bounceIntensity: 0.54, fogColor: 0xffecbf, fogDensity: 0.003, fogMaxOpacity: 0.20,
    skyTop: 0x5c9de0, skyHorizon: 0xf9ebd0, tintColor: 0xffffff,
  },
  {
    t: 0.40, phase: 'noon', nightFactor: 0.0, sunElevDeg: 32, sunAzimDeg: 132,
    sunColor: 0xfff0a4, sunIntensity: 3.05, hemiSky: 0x5e8ef8, hemiGround: 0x4d4a34, hemiIntensity: 0.90,
    bounceColor: 0xffe7b0, bounceIntensity: 0.52, fogColor: 0xffecbf, fogDensity: 0.003, fogMaxOpacity: 0.20,
    skyTop: 0x5a9ad8, skyHorizon: 0xfae7c6, tintColor: 0xffffff,
  },
  {
    t: 0.56, phase: 'dusk', nightFactor: 0.34, sunElevDeg: 20, sunAzimDeg: -135,
    sunColor: 0xffcb88, sunIntensity: 2.38, hemiSky: 0x5c7cd4, hemiGround: 0x463d48, hemiIntensity: 0.82,
    bounceColor: 0xffd5a2, bounceIntensity: 0.48, fogColor: 0xe6c3a4, fogDensity: 0.0042, fogMaxOpacity: 0.23,
    skyTop: 0x4e6cae, skyHorizon: 0xf2bf8c, tintColor: 0xfffdf8,
  },
  {
    t: 0.74, phase: 'night', nightFactor: 0.92, sunElevDeg: 36, sunAzimDeg: 150,
    sunColor: 0xa8ceff, sunIntensity: 1.78, hemiSky: 0x5e8ad4, hemiGround: 0x3b4b6e, hemiIntensity: 1.18,
    bounceColor: 0x82a8e6, bounceIntensity: 0.72, fogColor: 0x142448, fogDensity: 0.0056, fogMaxOpacity: 0.25,
    skyTop: 0x122244, skyHorizon: 0x2b4676, tintColor: 0xe4eefe,
  },
  {
    t: 0.92, phase: 'night', nightFactor: 0.84, sunElevDeg: 34, sunAzimDeg: -152,
    sunColor: 0xb2d4ff, sunIntensity: 1.72, hemiSky: 0x6490da, hemiGround: 0x405074, hemiIntensity: 1.16,
    bounceColor: 0x88aee8, bounceIntensity: 0.70, fogColor: 0x182a50, fogDensity: 0.0054, fogMaxOpacity: 0.24,
    skyTop: 0x16284c, skyHorizon: 0x345084, tintColor: 0xe8f1fe,
  },
]

const LOCKED_MODE_PROGRESS: Readonly<Record<Exclude<TimeOfDayMode, 'auto'>, number>> = {
  dawn: 0.06,
  noon: 0.28,
  dusk: 0.56,
  night: 0.78,
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function lerpScalar(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function sampleKeyframes(progress01: number): {
  readonly k0: DayNightKeyframe
  readonly k1: DayNightKeyframe
  readonly alpha: number
} {
  const count = DAY_NIGHT_KEYFRAMES.length
  const p = ((progress01 % 1) + 1) % 1
  for (let i = 0; i < count; i += 1) {
    const cur = DAY_NIGHT_KEYFRAMES[i]!
    const next = DAY_NIGHT_KEYFRAMES[(i + 1) % count]!
    const span = next.t > cur.t ? next.t - cur.t : 1 - cur.t + next.t
    const dist = p >= cur.t ? p - cur.t : 1 - cur.t + p
    if (dist <= span) {
      return { k0: cur, k1: next, alpha: span > 0 ? clamp01(dist / span) : 0 }
    }
  }
  return { k0: DAY_NIGHT_KEYFRAMES[0]!, k1: DAY_NIGHT_KEYFRAMES[0]!, alpha: 0 }
}

function computeNightBiasShift(bias?: string): number {
  if (bias === 'twilight' || bias === 'nocturnal') return 0.14
  if (bias === 'bright') return -0.08
  return 0
}

export class Ws3dDayNightController {
  private readonly sunDir = new THREE.Vector3(-0.5, 0.72, -0.45).normalize()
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

  private flickerClock = 0
  private cycleSeconds: number
  private state: Ws3dDayNightState

  constructor(
    targets: {
      readonly scene?: THREE.Scene
      readonly sunLight?: THREE.DirectionalLight
      readonly hemiLight?: THREE.HemisphereLight
      readonly bounceLight?: THREE.DirectionalLight
      readonly cycleSeconds?: number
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
    phase: Ws3dDayPhase,
    nightFactor: number,
    cycleProgress01: number,
    fogDensity: number,
    fogMaxOpacity: number,
    ambientGlowStrength: number,
  ): Ws3dDayNightState {
    return {
      phase,
      nightFactor,
      cycleProgress01,
      sunDir: this.sunDir,
      tintColor: this.tintColor,
      skyTopColor: this.skyTopColor,
      skyHorizonColor: this.skyHorizonColor,
      fogColor: this.fogColor,
      fogDensity,
      fogStartM: WS3D_FOG_START_M,
      fogMaxOpacity,
      ambientGlowStrength,
    }
  }

  public registerGlowTarget(target: Ws3dGlowTarget): void {
    this.glowTargets.push(target)
  }

  public clearGlowTargets(): void {
    this.glowTargets.length = 0
  }

  public getState(): Ws3dDayNightState {
    return this.state
  }

  public update(
    simElapsedSeconds: number,
    deltaSec: number,
    mode: TimeOfDayMode,
    biomeTint: Ws3dDayNightBiomeTint = {},
  ): Ws3dDayNightState {
    this.flickerClock += Math.max(0, deltaSec)
    const progress01 =
      mode === 'auto'
        ? (((Math.max(0, simElapsedSeconds) / this.cycleSeconds + AUTO_START_PROGRESS_OFFSET) % 1) + 1) % 1
        : LOCKED_MODE_PROGRESS[mode]

    const { k0, k1, alpha } = sampleKeyframes(progress01)
    const smooth = alpha * alpha * (3 - 2 * alpha)
    const nightBias = computeNightBiasShift(biomeTint.dayNightBias)
    const nightFactor = clamp01(lerpScalar(k0.nightFactor, k1.nightFactor, smooth) + (mode === 'auto' ? nightBias : 0))
    const phase = alpha < 0.5 ? k0.phase : k1.phase

    const elevRad = THREE.MathUtils.degToRad(lerpScalar(k0.sunElevDeg, k1.sunElevDeg, smooth))
    const azimRad = THREE.MathUtils.degToRad(lerpScalar(k0.sunAzimDeg, k1.sunAzimDeg, smooth))
    this.sunDir
      .set(Math.sin(azimRad) * Math.cos(elevRad), Math.sin(elevRad), -Math.cos(azimRad) * Math.cos(elevRad))
      .normalize()

    this.lerpColors(k0, k1, smooth, biomeTint)
    const fogDensity = lerpScalar(k0.fogDensity, k1.fogDensity, smooth)
    const fogMaxOpacity = lerpScalar(k0.fogMaxOpacity, k1.fogMaxOpacity, smooth)
    const glowRamp = clamp01((nightFactor - 0.22) / 0.45)
    const ambientGlowStrength = 0.08 + glowRamp * 1.52

    this.applySceneLights(k0, k1, smooth, fogDensity)
    this.updateGlowTargets(glowRamp)

    this.state = this.buildStateSnapshot(phase, nightFactor, progress01, fogDensity, fogMaxOpacity, ambientGlowStrength)
    return this.state
  }

  private lerpColors(
    k0: DayNightKeyframe,
    k1: DayNightKeyframe,
    t: number,
    biomeTint: Ws3dDayNightBiomeTint,
  ): void {
    this.fogColor.copy(this.scratchA.setHex(k0.fogColor)).lerp(this.scratchB.setHex(k1.fogColor), t)
    this.skyTopColor.copy(this.scratchA.setHex(k0.skyTop)).lerp(this.scratchB.setHex(k1.skyTop), t)
    this.skyHorizonColor.copy(this.scratchA.setHex(k0.skyHorizon)).lerp(this.scratchB.setHex(k1.skyHorizon), t)
    this.tintColor.copy(this.scratchA.setHex(k0.tintColor)).lerp(this.scratchB.setHex(k1.tintColor), t)

    if (k1.phase === 'night' && biomeTint.skyTintNight) {
      this.skyTopColor.lerp(this.scratchA.set(biomeTint.skyTintNight), t * 0.35)
    } else if (k1.phase === 'dusk' && biomeTint.skyTintDusk) {
      this.skyHorizonColor.lerp(this.scratchA.set(biomeTint.skyTintDusk), t * 0.35)
    } else if (biomeTint.skyTintDay && k0.phase === 'noon') {
      this.skyHorizonColor.lerp(this.scratchA.set(biomeTint.skyTintDay), (1 - t) * 0.25)
    }
  }

  private applySceneLights(k0: DayNightKeyframe, k1: DayNightKeyframe, t: number, fogDensity: number): void {
    if (this.sunLight) {
      this.sunLight.color.copy(this.scratchA.setHex(k0.sunColor)).lerp(this.scratchB.setHex(k1.sunColor), t)
      this.sunLight.intensity = lerpScalar(k0.sunIntensity, k1.sunIntensity, t)
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(this.scratchA.setHex(k0.hemiSky)).lerp(this.scratchB.setHex(k1.hemiSky), t)
      this.hemiLight.groundColor.copy(this.scratchA.setHex(k0.hemiGround)).lerp(this.scratchB.setHex(k1.hemiGround), t)
      this.hemiLight.intensity = lerpScalar(k0.hemiIntensity, k1.hemiIntensity, t)
    }
    if (this.bounceLight) {
      this.bounceLight.color.copy(this.scratchA.setHex(k0.bounceColor)).lerp(this.scratchB.setHex(k1.bounceColor), t)
      this.bounceLight.intensity = lerpScalar(k0.bounceIntensity, k1.bounceIntensity, t)
    }
    if (this.scene) {
      if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.fogColor)
      if (this.scene.fog instanceof THREE.FogExp2) {
        this.scene.fog.color.copy(this.fogColor)
        this.scene.fog.density = fogDensity
      } else if (this.scene.fog instanceof THREE.Fog) {
        this.scene.fog.color.copy(this.fogColor)
      }
    }
  }

  private updateGlowTargets(glowRamp: number): void {
    for (const target of this.glowTargets) {
      const seed = target.flickerSeed ?? 0
      const flicker =
        1 +
        Math.sin(this.flickerClock * 6.8 + seed) * 0.08 +
        Math.sin(this.flickerClock * 13.1 + seed * 1.7) * 0.05
      const activeRatio = target.alwaysLit
        ? Math.max(0.75, 0.75 + glowRamp * 0.7)
        : target.zeroAtDay
          ? glowRamp * 1.45
          : 0.08 + glowRamp * 1.45
      if (target.light) target.light.intensity = target.baseIntensity * activeRatio * flicker
      if (target.emissiveMat) target.emissiveMat.emissiveIntensity = activeRatio * 0.75 * flicker
      if (target.haloSprite && target.haloMat) {
        const visible = activeRatio > 0.015
        target.haloSprite.visible = visible
        if (visible) {
          const haloScale = Math.min(1, activeRatio / 1.2)
          target.haloMat.opacity = Math.min(0.65, (target.haloBaseOpacity ?? 0.42) * haloScale * (0.94 + (flicker - 1) * 0.6))
        }
      }
    }
  }
}

const NOOP_LANTERN_RAYCAST = (): void => undefined

function createSoftRadialGlowTexture(): THREE.DataTexture {
  const size = 32
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - center) / center, (y - center) / center))
      const falloff = Math.pow(Math.max(0, 1 - r), 2.8)
      const warmCore = Math.pow(Math.max(0, 1 - r), 6.0)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = Math.round(190 + warmCore * 60)
      data[idx + 2] = Math.round(92 + warmCore * 115)
      data[idx + 3] = Math.round(falloff * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export function attachWarmLanternPool(
  root: THREE.Group,
  dayNight: Ws3dDayNightController,
  disposables: { dispose: () => void }[],
  pos: readonly [number, number, number],
  options: { readonly color?: string; readonly intensity?: number; readonly distance?: number; readonly withHalo?: boolean; readonly haloSizeM?: number } = {},
): void {
  const color = options.color ?? '#ffba5c'
  const baseIntensity = options.intensity ?? 6.8
  const light = new THREE.PointLight(color, 0, options.distance ?? 20, 1.15)
  light.position.set(pos[0], pos[1], pos[2])
  root.add(light)

  let haloSprite: THREE.Sprite | undefined
  let haloMat: THREE.SpriteMaterial | undefined
  if (options.withHalo === true) {
    const tex = createSoftRadialGlowTexture()
    haloMat = new THREE.SpriteMaterial({
      map: tex,
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    haloSprite = new THREE.Sprite(haloMat)
    haloSprite.name = 'WS3D_NightLanternHalo'
    haloSprite.position.set(pos[0], pos[1], pos[2])
    const sizeM = options.haloSizeM ?? 1.45
    haloSprite.scale.set(sizeM, sizeM, 1)
    haloSprite.visible = false
    haloSprite.renderOrder = 8
    haloSprite.raycast = NOOP_LANTERN_RAYCAST
    root.add(haloSprite)
    disposables.push(tex, haloMat)
  }

  dayNight.registerGlowTarget({
    light, haloSprite, haloMat, haloBaseOpacity: 0.44, baseIntensity, alwaysLit: false, zeroAtDay: true,
    flickerSeed: pos[0] * 0.37 + pos[2] * 0.53,
  })
}
