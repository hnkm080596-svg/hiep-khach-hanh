// Warm flickering handheld night-lantern PointLight and radial halo for hero_mortal_auth.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { RIG2D_WORLD_ELEV_RAD, resolveActorWorldYawRad, snapDir8Index } from './ws3dRig2dMath'

const NOOP_RAYCAST = (): void => undefined
const LANTERN_LIGHT_COLOR_HEX = 0xffaa44
const LANTERN_HALO_COLOR_HEX = 0xffaa44
const LANTERN_LIGHT_BASE_INTENSITY = 4.2
const LANTERN_LIGHT_MOUNTED_INTENSITY = 4.6
const LANTERN_LIGHT_DISTANCE_M = 9.5
const LANTERN_LIGHT_DECAY = 1.85
const LANTERN_HALO_BASE_SIZE_M = 0.90
const LANTERN_HALO_MAX_OPACITY = 0.20
const LANTERN_FADE_RATE_PER_SEC = 6.5
// Measured quad-local candle core offsets in hero_mortal_auth_p0.png (texelM = 1.55 / 34).
const LANTERN_CORE_IDLE_X_M = 0.66
const LANTERN_CORE_IDLE_Y_M = 0.39
const LANTERN_CORE_WALK_X_M = 0.62
const LANTERN_CORE_WALK_Y_M = 0.36
const LANTERN_HALO_RAY_OFFSET_M = 0.15
const LANTERN_LIGHT_FOOT_HEIGHT_M = 1.15
const LANTERN_LIGHT_MOUNTED_HEIGHT_M = 1.45
const COS_ELEV = Math.cos(RIG2D_WORLD_ELEV_RAD)
const SIN_ELEV = Math.sin(RIG2D_WORLD_ELEV_RAD)

let sharedHeroLanternHaloTex: THREE.DataTexture | null = null

function getHeroLanternHaloTexture(): THREE.DataTexture {
  if (sharedHeroLanternHaloTex) return sharedHeroLanternHaloTex
  const size = 32
  const data = new Uint8Array(size * size * 4)
  const center = (size - 1) * 0.5
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = Math.min(1, Math.hypot((x - center) / center, (y - center) / center))
      const falloff = Math.pow(Math.max(0, 1 - r), 2.5)
      const warmCore = Math.pow(Math.max(0, 1 - r), 5.5)
      const idx = (y * size + x) * 4
      data[idx] = 255
      data[idx + 1] = Math.round(156 + warmCore * 94)
      data[idx + 2] = Math.round(58 + warmCore * 142)
      data[idx + 3] = Math.round(falloff * 255)
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  sharedHeroLanternHaloTex = tex
  return tex
}

/** Matches hero_mortal_auth DIR8_CANDIDATES: dirs 5/6/7 (NW/W/SW) hold lantern on screen-left (-1), others screen-right (+1). */
export function resolveHeroLanternSideSign(
  facing: CompassDirection,
  aimAngleRad: number | null | undefined,
  camYawRad: number,
): -1 | 1 {
  const actorYawRad = resolveActorWorldYawRad(facing, aimAngleRad)
  const dirIdx = snapDir8Index(actorYawRad, camYawRad)
  return dirIdx === 5 || dirIdx === 6 || dirIdx === 7 ? -1 : 1
}

export interface HeroLanternUpdateInput {
  readonly active: boolean
  readonly isWalking: boolean
  readonly isMounted?: boolean
  readonly nightFactor: number
  readonly elapsedSec: number
  readonly dtSec: number
  readonly facing: CompassDirection
  readonly aimAngleRad?: number | null
  readonly camYawRad: number
}

export class Ws3dHeroLanternLight {
  public readonly root = new THREE.Group()
  public readonly light: THREE.PointLight
  public readonly haloSprite: THREE.Sprite
  private readonly haloMat: THREE.SpriteMaterial
  private strength01 = 0
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_HeroNightLantern'
    this.root.userData.ws3dHasLight = true
    // Keep PointLight visible = true ALWAYS (intensity = 0 when inactive) to avoid Three.js NUM_POINT_LIGHTS shader stalls.
    this.light = new THREE.PointLight(LANTERN_LIGHT_COLOR_HEX, 0, LANTERN_LIGHT_DISTANCE_M, LANTERN_LIGHT_DECAY)
    this.light.name = 'WS3D_HeroNightLanternLight'
    this.light.visible = true
    this.light.position.set(0.56, 0.92, 0.28)

    this.haloMat = new THREE.SpriteMaterial({
      map: getHeroLanternHaloTexture(),
      color: new THREE.Color(LANTERN_HALO_COLOR_HEX),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: true,
    })
    this.haloSprite = new THREE.Sprite(this.haloMat)
    this.haloSprite.name = 'WS3D_HeroNightLanternHalo'
    this.haloSprite.position.set(
      LANTERN_CORE_IDLE_X_M,
      LANTERN_CORE_IDLE_Y_M * COS_ELEV + LANTERN_HALO_RAY_OFFSET_M * SIN_ELEV,
      -LANTERN_CORE_IDLE_Y_M * SIN_ELEV + LANTERN_HALO_RAY_OFFSET_M * COS_ELEV,
    )
    this.haloSprite.scale.set(LANTERN_HALO_BASE_SIZE_M, LANTERN_HALO_BASE_SIZE_M, 1)
    this.haloSprite.visible = false
    this.haloSprite.renderOrder = 10
    this.haloSprite.raycast = NOOP_RAYCAST
    this.haloSprite.userData.ws3dHideInReflection = true

    this.root.add(this.light, this.haloSprite)
  }

  public getWarmStrength01(): number {
    return this.strength01
  }

  public update(input: HeroLanternUpdateInput): number {
    if (this.disposed) return 0
    const safeNight = Number.isFinite(input.nightFactor) ? input.nightFactor : 0
    const nightRamp = Math.max(0, Math.min(1, (safeNight - 0.32) / 0.45))
    const target01 = input.active ? Math.max(0.55, nightRamp) : 0
    const step = Math.min(1, Math.max(0.05, Math.max(0, input.dtSec) * LANTERN_FADE_RATE_PER_SEC))
    this.strength01 += (target01 - this.strength01) * step
    if (this.strength01 < 0.004 && target01 === 0) this.strength01 = 0

    if (this.strength01 <= 0.001) {
      this.light.intensity = 0
      this.haloSprite.visible = false
      this.haloMat.opacity = 0
      return 0
    }

    const sideSign = resolveHeroLanternSideSign(input.facing, input.aimAngleRad, input.camYawRad)
    const cosCam = Math.cos(input.camYawRad)
    const sinCam = Math.sin(input.camYawRad)
    const bobY = input.isWalking ? Math.sin(input.elapsedSec * 11.5) * 0.028 : Math.sin(input.elapsedSec * 2.4) * 0.012
    const swayX = input.isWalking ? Math.cos(input.elapsedSec * 11.5) * 0.022 : 0
    const baseCoreX = input.isWalking ? LANTERN_CORE_WALK_X_M : LANTERN_CORE_IDLE_X_M
    const baseCoreY = input.isWalking ? LANTERN_CORE_WALK_Y_M : LANTERN_CORE_IDLE_Y_M
    const lateralM = sideSign * (baseCoreX + swayX)
    const coreY = baseCoreY + bobY

    const flicker =
      1 +
      Math.sin(input.elapsedSec * 7.1 + 0.9) * 0.065 +
      Math.sin(input.elapsedSec * 14.3 + 2.1) * 0.035

    const baseLightHeight = input.isMounted ? LANTERN_LIGHT_MOUNTED_HEIGHT_M : LANTERN_LIGHT_FOOT_HEIGHT_M
    this.light.position.set(
      lateralM * cosCam + 0.25 * sinCam,
      baseLightHeight + bobY,
      -lateralM * sinCam + 0.25 * cosCam,
    )
    const baseIntensity = input.isMounted ? LANTERN_LIGHT_MOUNTED_INTENSITY : LANTERN_LIGHT_BASE_INTENSITY
    this.light.intensity = baseIntensity * this.strength01 * flicker

    if (input.isMounted) {
      // Mounted pose has no handheld lantern sprite; keep PointLight & sheet warmth active without floating halo.
      this.haloSprite.visible = false
      this.haloMat.opacity = 0
      return this.strength01
    }

    // Project exact candle core along the 20.6-deg camera viewing ray (+0.15m toward camera) for zero screen parallax.
    const haloLocalY = coreY * COS_ELEV + LANTERN_HALO_RAY_OFFSET_M * SIN_ELEV
    const haloLocalZ = -coreY * SIN_ELEV + LANTERN_HALO_RAY_OFFSET_M * COS_ELEV
    this.haloSprite.position.set(
      lateralM * cosCam + haloLocalZ * sinCam,
      haloLocalY,
      -lateralM * sinCam + haloLocalZ * cosCam,
    )
    const haloScale = LANTERN_HALO_BASE_SIZE_M * (0.95 + 0.05 * flicker)
    this.haloSprite.scale.set(haloScale, haloScale, 1)
    this.haloSprite.visible = true
    this.haloMat.opacity = Math.min(LANTERN_HALO_MAX_OPACITY, LANTERN_HALO_MAX_OPACITY * this.strength01 * (0.94 + (flicker - 1) * 0.6))
    return this.strength01
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.light.intensity = 0
    this.light.dispose()
    this.haloMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
