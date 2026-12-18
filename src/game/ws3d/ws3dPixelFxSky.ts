// Dynamic 320x180 nearest-neighbor PixelFX sky backdrop for all 4 day/night phases + rain storm.
// Weather rendering algorithms (clouds, shooting-stars, aurora, fog, storm, god-rays, Bayer 4x4 dither)
// ported cleanly from patch-gg/pixelfx (MIT License, Hugo Duprez / Sprite Fusion).

import * as THREE from 'three'
import type { Ws3dDayNightState } from './ws3dDayNight'
import {
  BAYER4, buildCloudPuffs, clamp01, CLOUD_SPECS, computeCloudPixelShade, evalPuffEnvelope, hash01,
  lerpNum, METEOR_SPECS, PHASE_PALETTES, PIXELFX_SKY_HEIGHT, PIXELFX_SKY_WIDTH, SKY_DRAW_HORIZON_Y,
  STAR_SPECS, STORM_DAY_STOPS, STORM_NIGHT_STOPS, type CloudSpec, type SkyPhasePalette,
} from './ws3dPixelFxSkyData'

export { PIXELFX_SKY_HEIGHT, PIXELFX_SKY_WIDTH }

const SKY_TEXTURE_BYTES = PIXELFX_SKY_WIDTH * PIXELFX_SKY_HEIGHT * 4
const CLEAR_REDRAW_INTERVAL_SEC = 1 / 10
const STORM_REDRAW_INTERVAL_SEC = 1 / 24
const AURORA_ZONE_IDS = new Set<string>(['sect_vo_dang'])
const FOG_ZONE_IDS = new Set<string>(['town_hac_thuy', 'sect_ngu_doc', 'town_gia_hung'])

const TELEPHOTO_LOOK_OFFSET = new THREE.Vector3(0, -0.3505, -0.9365).normalize()
const TELEPHOTO_RIGHT = new THREE.Vector3(1, 0, 0)
const TELEPHOTO_UP = new THREE.Vector3().crossVectors(TELEPHOTO_RIGHT, TELEPHOTO_LOOK_OFFSET).normalize()
const TMP_FWD = new THREE.Vector3()

export interface Ws3dPixelFxSkyFeatures {
  readonly aurora: boolean
  readonly moonlightFog: boolean
}

export function resolvePixelFxSkyFeatures(zoneId: string): Ws3dPixelFxSkyFeatures {
  return {
    aurora: AURORA_ZONE_IDS.has(zoneId),
    moonlightFog: FOG_ZONE_IDS.has(zoneId),
  }
}

export class Ws3dPixelFxSky {
  public readonly mesh: THREE.Mesh
  public readonly texture: THREE.DataTexture
  public readonly features: Ws3dPixelFxSkyFeatures

  private readonly pixels = new Uint8Array(SKY_TEXTURE_BYTES)
  private readonly material: THREE.MeshBasicMaterial
  private readonly geometry: THREE.PlaneGeometry
  private readonly stopR = new Uint8Array(5)
  private readonly stopG = new Uint8Array(5)
  private readonly stopB = new Uint8Array(5)
  private lastDrawSec = -10
  private lastPhase = ''
  private lastWeather = ''
  private hasDrawn = false
  private disposed = false

  constructor(zoneId: string) {
    this.features = resolvePixelFxSkyFeatures(zoneId)
    this.texture = new THREE.DataTexture(
      this.pixels,
      PIXELFX_SKY_WIDTH,
      PIXELFX_SKY_HEIGHT,
      THREE.RGBAFormat,
    )
    this.texture.minFilter = THREE.NearestFilter
    this.texture.magFilter = THREE.NearestFilter
    this.texture.generateMipmaps = false
    this.texture.flipY = true
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.needsUpdate = true

    this.geometry = new THREE.PlaneGeometry(1, 1)
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: true,
    })
    this.mesh = new THREE.Mesh(this.geometry, this.material)
    this.mesh.name = 'WS3D_PixelFxSkyBackdrop'
    this.mesh.renderOrder = -10
    this.mesh.frustumCulled = false
    this.mesh.userData.ws3dHideInReflection = true
  }

  public getDiagnostics() {
    return {
      width: PIXELFX_SKY_WIDTH,
      height: PIXELFX_SKY_HEIGHT,
      features: this.features,
      hasDrawn: this.hasDrawn,
      lastPhase: this.lastPhase,
      lastWeather: this.lastWeather,
    }
  }

  public samplePixel(x: number, y: number): readonly [number, number, number, number] {
    const cx = Math.max(0, Math.min(PIXELFX_SKY_WIDTH - 1, Math.floor(x)))
    const cy = Math.max(0, Math.min(PIXELFX_SKY_HEIGHT - 1, Math.floor(y)))
    const i = (cy * PIXELFX_SKY_WIDTH + cx) * 4
    return [this.pixels[i] ?? 0, this.pixels[i + 1] ?? 0, this.pixels[i + 2] ?? 0, this.pixels[i + 3] ?? 255]
  }

  public update(
    elapsedSec: number,
    cameraPos: THREE.Vector3,
    dayNight: Ws3dDayNightState,
    activeWeather = 'clear',
    camera?: THREE.PerspectiveCamera,
  ): void {
    if (this.disposed) return
    this.syncWorldTransform(cameraPos, camera)

    const isRaining = activeWeather === 'rain'
    const intervalSec = isRaining ? STORM_REDRAW_INTERVAL_SEC : CLEAR_REDRAW_INTERVAL_SEC
    const stateChanged =
      !this.hasDrawn || this.lastPhase !== dayNight.phase || this.lastWeather !== activeWeather
    if (!stateChanged && Math.abs(elapsedSec - this.lastDrawSec) < intervalSec) {
      return
    }
    this.lastDrawSec = elapsedSec
    this.lastPhase = dayNight.phase
    this.lastWeather = activeWeather
    this.hasDrawn = true

    this.renderFrame(elapsedSec, cameraPos.x, dayNight, isRaining)
    this.texture.needsUpdate = true
  }

  private syncWorldTransform(cameraPos: THREE.Vector3, camera?: THREE.PerspectiveCamera): void {
    const farClip = camera?.far && camera.far > 20 ? camera.far : 340
    const dist = Math.min(182, Math.max(70, farClip * 0.68))
    const fovDeg = camera?.fov && camera.fov > 5 ? camera.fov : 23.09
    const aspect = camera?.aspect && camera.aspect > 0.2 ? camera.aspect : 16 / 9
    const height = 2 * dist * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5)) * 1.06
    const width = height * aspect * 1.06

    if (camera) {
      camera.getWorldDirection(TMP_FWD)
      this.mesh.position.copy(cameraPos).addScaledVector(TMP_FWD, dist)
      this.mesh.quaternion.copy(camera.quaternion)
    } else {
      this.mesh.position.copy(cameraPos).addScaledVector(TELEPHOTO_LOOK_OFFSET, dist)
      this.mesh.lookAt(cameraPos)
      this.mesh.up.copy(TELEPHOTO_UP)
    }
    this.mesh.scale.set(width, height, 1)
  }

  private setPixel(x: number, y: number, r: number, g: number, b: number, alpha = 1): void {
    if (x < 0 || x >= PIXELFX_SKY_WIDTH || y < 0 || y >= PIXELFX_SKY_HEIGHT) return
    const idx = (y * PIXELFX_SKY_WIDTH + x) * 4
    if (alpha >= 0.999) {
      this.pixels[idx] = r
      this.pixels[idx + 1] = g
      this.pixels[idx + 2] = b
      this.pixels[idx + 3] = 255
      return
    }
    if (alpha <= 0.001) return
    const inv = 1 - alpha
    this.pixels[idx] = Math.round(this.pixels[idx]! * inv + r * alpha)
    this.pixels[idx + 1] = Math.round(this.pixels[idx + 1]! * inv + g * alpha)
    this.pixels[idx + 2] = Math.round(this.pixels[idx + 2]! * inv + b * alpha)
    this.pixels[idx + 3] = 255
  }

  private renderFrame(
    elapsedSec: number,
    camX: number,
    dayNight: Ws3dDayNightState,
    isRaining: boolean,
  ): void {
    const palette = PHASE_PALETTES[dayNight.phase] ?? PHASE_PALETTES.noon
    const nightWeight = clamp01((dayNight.nightFactor - 0.16) / 0.56)
    const stormWeight = isRaining ? 0.78 : 0
    const stormFlash = isRaining ? this.computeLightningFlash(elapsedSec) : 0
    this.material.color.setScalar(stormFlash > 0.25 ? 1 + stormFlash * 0.2 : 1)
    const parallaxPx = camX * 1.15

    this.drawSkyGradient(palette, nightWeight, stormWeight, stormFlash)

    if (nightWeight > 0.04) {
      this.drawStarsAndMilkyWay(elapsedSec, parallaxPx, nightWeight * (1 - stormWeight * 0.85))
      this.drawShootingStars(elapsedSec, nightWeight * (1 - stormWeight * 0.9))
    }

    if (this.features.aurora && nightWeight > 0.25 && !isRaining) {
      this.drawAurora(elapsedSec, parallaxPx, nightWeight)
    }

    const celestial = this.drawCelestialDisc(dayNight, palette, stormWeight)

    if ((dayNight.phase === 'dawn' || dayNight.phase === 'noon') && !isRaining) {
      this.drawGodRays(elapsedSec, dayNight)
    }

    this.drawParallaxClouds(elapsedSec, parallaxPx, palette, isRaining, stormFlash, celestial, nightWeight)

    if (isRaining && stormFlash > 0.02) {
      this.drawLightningBolt(elapsedSec, stormFlash)
    }

    if (this.features.moonlightFog && (nightWeight > 0.2 || dayNight.phase === 'dusk')) {
      this.drawMoonlightFog(elapsedSec, parallaxPx, Math.max(nightWeight, dayNight.phase === 'dusk' ? 0.35 : 0))
    }
  }

  private computeLightningFlash(elapsedSec: number): number {
    const cycle = elapsedSec % 6.4
    if (cycle < 0.14) return 1 - cycle / 0.14
    if (cycle > 0.24 && cycle < 0.34) return 0.7 * (1 - (cycle - 0.24) / 0.1)
    return 0
  }

  private drawSkyGradient(
    palette: SkyPhasePalette,
    nightWeight: number,
    stormWeight: number,
    stormFlash: number,
  ): void {
    const stormStops = nightWeight > 0.5 ? STORM_NIGHT_STOPS : STORM_DAY_STOPS
    for (let i = 0; i < 5; i += 1) {
      const base = palette.stops[i]!
      const st = stormStops[i]!
      const r = Math.min(255, Math.round(lerpNum(base[0], st[0], stormWeight) + stormFlash * 64))
      const g = Math.min(255, Math.round(lerpNum(base[1], st[1], stormWeight) + stormFlash * 70))
      const b = Math.min(255, Math.round(lerpNum(base[2], st[2], stormWeight) + stormFlash * 92))
      this.stopR[i] = r
      this.stopG[i] = g
      this.stopB[i] = b
    }

    const totalBands = 4
    for (let y = 0; y < PIXELFX_SKY_HEIGHT; y += 1) {
      const t = Math.min(1, y / SKY_DRAW_HORIZON_Y)
      const bandPos = t * totalBands
      const bandIdx = Math.min(totalBands - 1, Math.floor(bandPos))
      const localFrac = bandPos - bandIdx
      const r0 = this.stopR[bandIdx]!
      const g0 = this.stopG[bandIdx]!
      const b0 = this.stopB[bandIdx]!
      const r1 = this.stopR[bandIdx + 1]!
      const g1 = this.stopG[bandIdx + 1]!
      const b1 = this.stopB[bandIdx + 1]!
      const rowOffset = y * PIXELFX_SKY_WIDTH * 4
      const bayerRow = BAYER4[y & 3]!

      for (let x = 0; x < PIXELFX_SKY_WIDTH; x += 1) {
        const useNext = localFrac > bayerRow[x & 3]!
        const off = rowOffset + x * 4
        this.pixels[off] = useNext ? r1 : r0
        this.pixels[off + 1] = useNext ? g1 : g0
        this.pixels[off + 2] = useNext ? b1 : b0
        this.pixels[off + 3] = 255
      }
    }
  }

  private drawStarsAndMilkyWay(elapsedSec: number, parallaxPx: number, alphaScale: number): void {
    if (alphaScale <= 0.02) return
    const shiftX = Math.floor(parallaxPx * 0.2)
    for (let y = 2; y < 86; y += 2) {
      const bandCenter = 152 + (y - 40) * 1.15
      const bayerRow = BAYER4[y & 3]!
      for (let x = 0; x < PIXELFX_SKY_WIDTH; x += 2) {
        const dx = Math.abs(x - bandCenter)
        if (dx > 52) continue
        const density = (1 - dx / 52) * 0.45 * alphaScale
        const n = hash01(x * 13 + y * 29)
        if (n < density && n > bayerRow[x & 3]! * 0.45) {
          this.setPixel(x, y, 108, 98, 162, 0.36 * alphaScale)
        }
      }
    }
    for (const s of STAR_SPECS) {
      const x = (((s.x - shiftX) % PIXELFX_SKY_WIDTH) + PIXELFX_SKY_WIDTH) % PIXELFX_SKY_WIDTH
      const twinkle = 0.55 + 0.45 * Math.sin(elapsedSec * 2.1 + s.phase)
      const a = clamp01(s.bright * twinkle * alphaScale)
      const cr = Math.round(lerpNum(198, 250, twinkle))
      const cg = Math.round(lerpNum(214, 248, twinkle))
      const cb = Math.round(lerpNum(246, 232, twinkle))
      this.setPixel(x, s.y, cr, cg, cb, a)
      if (s.size === 2 && twinkle > 0.72) {
        this.setPixel(x - 1, s.y, cr, cg, cb, a * 0.45)
        this.setPixel(x + 1, s.y, cr, cg, cb, a * 0.45)
        this.setPixel(x, s.y - 1, cr, cg, cb, a * 0.45)
        this.setPixel(x, s.y + 1, cr, cg, cb, a * 0.45)
      }
    }
  }

  private drawShootingStars(elapsedSec: number, alphaScale: number): void {
    if (alphaScale <= 0.05) return
    for (const m of METEOR_SPECS) {
      const tCycle = (elapsedSec + m.offsetSec) % m.periodSec
      const activeDur = 0.85
      if (tCycle > activeDur) continue
      const u = tCycle / activeDur
      const startX = 56 + Math.floor(hash01(m.seed) * 204)
      const startY = 8 + Math.floor(hash01(m.seed + 7) * 24)
      const headX = Math.floor(startX - u * 54)
      const headY = Math.floor(startY + u * 28)
      const fade = Math.sin(u * Math.PI) * alphaScale
      for (let t = 0; t < 16; t += 1) {
        const px = headX + Math.round(t * 1.45)
        const py = headY - Math.round(t * 0.76)
        const f = t / 16
        const mr = Math.round(lerpNum(255, 224, f))
        const mg = Math.round(lerpNum(232, 96, f))
        const mb = Math.round(lerpNum(168, 122, f))
        this.setPixel(px, py, mr, mg, mb, fade * (1 - f))
      }
      this.setPixel(headX, headY, 255, 252, 240, fade)
    }
  }

  private drawAurora(elapsedSec: number, parallaxPx: number, nightWeight: number): void {
    const strength = clamp01((nightWeight - 0.2) / 0.55) * 0.72
    if (strength <= 0.01) return
    const shift = parallaxPx * 0.25
    for (let x = 0; x < PIXELFX_SKY_WIDTH; x += 2) {
      const wx = x + shift
      const waveA = Math.sin(wx * 0.038 + elapsedSec * 0.35) * 8 + Math.cos(wx * 0.017 - elapsedSec * 0.22) * 5
      const bottomY = Math.floor(42 + waveA)
      const height = 28 + Math.floor(10 * Math.sin(wx * 0.028 + elapsedSec * 0.45))
      const topY = Math.max(2, bottomY - height)
      const rayPulse = 0.65 + 0.35 * Math.sin(wx * 0.16 + elapsedSec * 1.2)
      for (let y = topY; y <= bottomY; y += 1) {
        const hFrac = (y - topY) / Math.max(1, bottomY - topY)
        const isHem = y >= bottomY - 2
        const fade = isHem ? 0.95 : Math.pow(hFrac, 1.35) * rayPulse
        const r = isHem ? 148 : Math.round(lerpNum(154, 66, hFrac))
        const g = isHem ? 248 : Math.round(lerpNum(92, 224, hFrac))
        const b = isHem ? 196 : Math.round(lerpNum(236, 168, hFrac))
        if (isHem || (BAYER4[y & 3]![x & 3] ?? 0) < fade * 1.15) {
          this.setPixel(x, y, r, g, b, strength * fade)
          this.setPixel(x + 1, y, r, g, b, strength * fade * 0.78)
        }
      }
    }
  }

  private drawCelestialDisc(
    dayNight: Ws3dDayNightState,
    palette: SkyPhasePalette,
    stormWeight: number,
  ): { readonly cx: number; readonly cy: number; readonly active: boolean } {
    const isNight = dayNight.nightFactor >= 0.45
    const cx = Math.round(160 + Math.sin(dayNight.cycleProgress01 * Math.PI * 2) * 68)
    const cy = isNight ? 24 : dayNight.phase === 'dawn' || dayNight.phase === 'dusk' ? 42 : 22
    const visibility = 1 - stormWeight * 0.85
    if (visibility <= 0.05) return { cx, cy, active: false }
    const radius = isNight ? 10 : 8
    const haloRadius = radius + 16

    for (let dy = -haloRadius; dy <= haloRadius; dy += 1) {
      for (let dx = -haloRadius; dx <= haloRadius; dx += 1) {
        this.paintCelestialSample(cx, cy, dx, dy, radius, haloRadius, isNight, palette, visibility)
      }
    }
    return { cx, cy, active: true }
  }

  private paintCelestialSample(
    cx: number,
    cy: number,
    dx: number,
    dy: number,
    radius: number,
    haloRadius: number,
    isNight: boolean,
    palette: SkyPhasePalette,
    visibility: number,
  ): void {
    const dist = Math.hypot(dx, dy)
    if (dist <= radius) {
      let [cr, cg, cb] = palette.celestialCore
      const isSea =
        isNight &&
        ((dx + 4) ** 2 + (dy + 2) ** 2 < 12 || (dx - 3) ** 2 + (dy - 4) ** 2 < 8 || (dx - 4) ** 2 + (dy + 4) ** 2 < 4)
      if (isSea) {
        cr = Math.round(cr * 0.8)
        cg = Math.round(cg * 0.83)
        cb = Math.round(cb * 0.84)
      } else if (dist > radius - 1.4 && dx + dy < 0) {
        cr = Math.min(255, cr + 14)
        cg = Math.min(255, cg + 10)
        cb = Math.min(255, cb + 12)
      }
      this.setPixel(cx + dx, cy + dy, cr, cg, cb, visibility)
      return
    }
    if (dist > haloRadius) return
    const fall = 1 - (dist - radius) / (haloRadius - radius)
    const haloAlpha = fall * fall * 0.24 * visibility
    const [hr, hg, hb] = palette.celestialHalo
    this.setPixel(cx + dx, cy + dy, hr, hg, hb, haloAlpha)
  }

  private drawGodRays(elapsedSec: number, dayNight: Ws3dDayNightState): void {
    const cx = Math.round(160 + Math.sin(dayNight.cycleProgress01 * Math.PI * 2) * 68)
    const rayAlphaBase = dayNight.phase === 'dawn' ? 0.16 : 0.1
    for (let r = 0; r < 5; r += 1) {
      const sway = Math.sin(elapsedSec * 0.28 + r * 1.4) * 5
      const slope = -0.55 + r * 0.28
      for (let y = 26; y < SKY_DRAW_HORIZON_Y; y += 2) {
        const span = (y - 24) / (SKY_DRAW_HORIZON_Y - 24)
        const rayX = Math.round(cx + sway + (y - 26) * slope)
        const halfW = 2 + Math.floor(span * 7)
        const a = rayAlphaBase * (1 - span * 0.75)
        for (let ox = -halfW; ox <= halfW; ox += 1) {
          if ((BAYER4[y & 3]![(rayX + ox) & 3] ?? 0) < 0.6) {
            this.setPixel(rayX + ox, y, 252, 236, 188, a)
          }
        }
      }
    }
  }

  private drawParallaxClouds(
    elapsedSec: number,
    parallaxPx: number,
    palette: SkyPhasePalette,
    isRaining: boolean,
    stormFlash: number,
    celestial: { readonly cx: number; readonly cy: number; readonly active: boolean },
    nightWeight: number,
  ): void {
    const wrapW = PIXELFX_SKY_WIDTH + 104
    const sr = isRaining ? Math.min(255, 28 + Math.round(stormFlash * 46)) : palette.cloudShadow[0]
    const sg = isRaining ? Math.min(255, 34 + Math.round(stormFlash * 52)) : palette.cloudShadow[1]
    const sb = isRaining ? Math.min(255, 48 + Math.round(stormFlash * 72)) : palette.cloudShadow[2]
    const rr = isRaining ? Math.min(255, 76 + Math.round(stormFlash * 96)) : palette.cloudRim[0]
    const rg = isRaining ? Math.min(255, 88 + Math.round(stormFlash * 102)) : palette.cloudRim[1]
    const rb = isRaining ? Math.min(255, 114 + Math.round(stormFlash * 118)) : palette.cloudRim[2]

    for (const c of CLOUD_SPECS) {
      const layerParallax = (c.layer + 1) * 0.22
      const cx = ((((c.baseX + elapsedSec * c.speed - parallaxPx * layerParallax) % wrapW) + wrapW) % wrapW) - 52
      const opacity = isRaining ? 0.86 : 0.62 + c.layer * 0.12
      this.paintPixelCloud(c, Math.round(cx), Math.round(c.baseY), sr, sg, sb, rr, rg, rb, opacity, celestial, nightWeight)
    }
  }

  private paintPixelCloud(
    spec: CloudSpec,
    cx: number,
    cy: number,
    sr: number,
    sg: number,
    sb: number,
    rr: number,
    rg: number,
    rb: number,
    opacity: number,
    celestial: { readonly cx: number; readonly cy: number; readonly active: boolean },
    nightWeight: number,
  ): void {
    const puffs = buildCloudPuffs(spec, cx, cy)
    const x0 = Math.max(0, Math.floor(cx - spec.w * 0.5 - spec.h))
    const x1 = Math.min(PIXELFX_SKY_WIDTH - 1, Math.ceil(cx + spec.w * 0.5 + spec.h))
    for (let x = x0; x <= x1; x += 1) {
      const px = x + 0.5
      const { top, top2 } = evalPuffEnvelope(px, puffs)
      if (!Number.isFinite(top)) continue
      const endFade = Math.min(px - x0, x1 - px) / Math.max(1, spec.h)
      const bot = cy + 1.5 + Math.sin(px * 0.21 + spec.seed) * 0.7 - (endFade < 1 ? (1 - endFade) * 3.5 : 0)
      if (bot <= top) continue
      const span = bot - top
      const lobeRow = top2 - top > 2.2 && top2 < bot - 1.5 ? Math.floor(top2) : -999
      const yStart = Math.max(0, Math.floor(top))
      const yEnd = Math.min(SKY_DRAW_HORIZON_Y, Math.ceil(bot))
      for (let y = yStart; y < yEnd; y += 1) {
        const shade = computeCloudPixelShade({
          x, y, px, top, span, lobeRow,
          celCx: celestial.cx, celCy: celestial.cy, celActive: celestial.active, nightWeight,
        })
        this.setPixel(x, y, Math.round(lerpNum(sr, rr, shade)), Math.round(lerpNum(sg, rg, shade)), Math.round(lerpNum(sb, rb, shade)), opacity)
      }
    }
  }

  private drawLightningBolt(elapsedSec: number, flash: number): void {
    const slot = Math.floor(elapsedSec / 6.4)
    let bx = 56 + Math.floor(hash01(slot * 37 + 1) * 208)
    for (let y = 18; y < 96; y += 1) {
      const j = hash01(slot * 19 + y * 7)
      bx += j < 0.35 ? -1 : j > 0.65 ? 1 : 0
      this.setPixel(bx, y, 240, 246, 255, flash)
      this.setPixel(bx + 1, y, 180, 212, 255, flash * 0.65)
      if (y === 44 || y === 64) {
        let forkX = bx
        for (let k = 0; k < 14; k += 1) {
          forkX += y === 44 ? 1 : -1
          this.setPixel(forkX, y + k, 210, 232, 255, flash * (1 - k / 14))
        }
      }
    }
  }

  private drawMoonlightFog(elapsedSec: number, parallaxPx: number, strength: number): void {
    const aBase = clamp01(strength) * 0.28
    if (aBase <= 0.02) return
    const shift = elapsedSec * 6.5 - parallaxPx * 0.35
    for (let y = 78; y < SKY_DRAW_HORIZON_Y + 8; y += 2) {
      const bandFrac = Math.sin(((y - 78) / 58) * Math.PI)
      const bayerRow = BAYER4[y & 3]!
      for (let x = 0; x < PIXELFX_SKY_WIDTH; x += 2) {
        const wisp = 0.5 + 0.5 * Math.sin((x + shift) * 0.045 + y * 0.14)
        const alpha = aBase * bandFrac * wisp
        if ((bayerRow[x & 3] ?? 0) < alpha * 2.1) {
          this.setPixel(x, y, 152, 178, 206, alpha)
          this.setPixel(x + 1, y, 152, 178, 206, alpha * 0.7)
        }
      }
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.mesh.parent?.remove(this.mesh)
    this.geometry.dispose()
    this.material.dispose()
    this.texture.dispose()
  }
}
