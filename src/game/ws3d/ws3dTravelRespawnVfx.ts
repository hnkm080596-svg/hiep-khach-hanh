// Procedural 3D HDR pixel-particle VFX controller for Hero defeat disintegration (Crown -> Feet shatter),
// respawn/arrival particle convergence (3D inward vortex assembly, ZERO vertical light pillar),
// and boat/relay departure qi swirl (toneMapped: false, AdditiveBlending, zero external textures).

import * as THREE from 'three'
import { Ws3dPeerSpiritButterflyController, type Ws3dPeerButterflySyncEntry } from './ws3dPeerSpiritButterflyVfx'
import { HERO_DISSOLVE_PALETTE, HERO_DISSOLVE_TIMINGS } from './ws3dPlayerDissolve'
import {
  buildMoteDescriptors,
  buildStarDescriptors,
  buildStreakDescriptors,
  DEFAULT_HERO_SILHOUETTE_BOUNDS,
  heroContourRadiusM,
  MAX_ENERGY_STREAKS,
  MAX_PIXEL_MOTES,
  MAX_PIXEL_STARS,
  writeArrivalParticles,
  writeDepartureParticles,
  writeDisintegrateParticles,
  type HeroSilhouetteBounds,
  type MoteDescriptor,
  type ParticleWriteMetrics,
  type StarDescriptor,
  type StreakDescriptor,
} from './ws3dTravelRespawnParticles'
import {
  commitInstancedMesh,
  CONTOUR_RING_FRAG,
  CORE_FLASH_FRAG,
  CORE_FLASH_VERT,
  createAdditiveShaderMat,
  createInstancedQuadBuffers,
  PIXEL_MOTE_FRAG,
  PIXEL_MOTE_VERT,
  QUAD_VERT,
  STAR_FRAG,
  STAR_VERT,
  STREAK_FRAG,
  STREAK_VERT,
} from './ws3dTravelRespawnShaders'

export type { HeroSilhouetteBounds }
export type HeroArrivalReformVariant = 'respawn' | 'home' | 'relay'
export type TravelRespawnVfxMode = 'idle' | 'disintegrate' | 'departure_seal' | 'arrival_reform'

export const TRAVEL_RESPAWN_VFX_DURATIONS_MS = {
  disintegrate: HERO_DISSOLVE_TIMINGS.peelTotalMs,
  departureSeal: 650,
  arrivalRespawn: 1350,
  arrivalHomeRelay: 1650,
  scanRingTopM: 1.75,
  scanRingBottomM: 0.05,
} as const

export interface TravelRespawnVfxSnapshot {
  readonly mode: TravelRespawnVfxMode
  readonly variant: HeroArrivalReformVariant | null
  readonly elapsedMs: number
  readonly durationMs: number
  readonly scanRingHeightM: number
  readonly activeParticleCount: number
  readonly meanParticleRadiusM: number
  readonly active: boolean
}

const NOOP_RAYCAST = (): void => undefined
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
const cosineEase01 = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t))
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp01(t), 3)

function createRingMat(mode: number, innerHex: number, outerHex: number): THREE.ShaderMaterial {
  return createAdditiveShaderMat(QUAD_VERT, CONTOUR_RING_FRAG, {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uHdr: { value: 1.45 },
    uMode: { value: mode },
    uColorInner: { value: new THREE.Color(innerHex) },
    uColorOuter: { value: new THREE.Color(outerHex) },
  })
}

function createCoreFlashMat(): THREE.ShaderMaterial {
  return createAdditiveShaderMat(CORE_FLASH_VERT, CORE_FLASH_FRAG, {
    uSizeM: { value: 1.2 },
    uViewZBias: { value: 0.18 },
    uOpacity: { value: 0 },
    uHdr: { value: 1.55 },
    uColorCore: { value: new THREE.Color(0xffffff) },
    uColorEdge: { value: new THREE.Color(HERO_DISSOLVE_PALETTE.peelGlowHex) },
  })
}

export class Ws3dTravelRespawnVfxController {
  public readonly root = new THREE.Group()
  private readonly discGeo: THREE.PlaneGeometry
  private readonly flashGeo: THREE.PlaneGeometry
  private readonly scanRingMat = createRingMat(0, HERO_DISSOLVE_PALETTE.peelCoreHex, HERO_DISSOLVE_PALETTE.peelGlowHex)
  private readonly groundWaveMat = createRingMat(1, 0xdcffff, HERO_DISSOLVE_PALETTE.peelGlowHex)
  private readonly groundPoolMat = createRingMat(2, 0xdcfcf3, HERO_DISSOLVE_PALETTE.reformGlowHex)
  private readonly coreFlashMat = createCoreFlashMat()
  private readonly moteMat = createAdditiveShaderMat(PIXEL_MOTE_VERT, PIXEL_MOTE_FRAG)
  private readonly streakMat = createAdditiveShaderMat(STREAK_VERT, STREAK_FRAG)
  private readonly starMat = createAdditiveShaderMat(STAR_VERT, STAR_FRAG)
  private readonly moteBuf = createInstancedQuadBuffers(MAX_PIXEL_MOTES, true)
  private readonly streakBuf = createInstancedQuadBuffers(MAX_ENERGY_STREAKS, true)
  private readonly starBuf = createInstancedQuadBuffers(MAX_PIXEL_STARS, false)
  private readonly scanRingMesh: THREE.Mesh
  private readonly groundWaveMesh: THREE.Mesh
  private readonly groundPoolMesh: THREE.Mesh
  private readonly coreFlashMesh: THREE.Mesh
  private readonly pixelMotesMesh: THREE.Mesh
  private readonly streaksMesh: THREE.Mesh
  private readonly starsMesh: THREE.Mesh
  private readonly moteDescs: readonly MoteDescriptor[] = buildMoteDescriptors(MAX_PIXEL_MOTES)
  private readonly streakDescs: readonly StreakDescriptor[] = buildStreakDescriptors(MAX_ENERGY_STREAKS)
  private readonly starDescs: readonly StarDescriptor[] = buildStarDescriptors(MAX_PIXEL_STARS)
  private mode: TravelRespawnVfxMode = 'idle'
  private variant: HeroArrivalReformVariant | null = null
  private elapsedMs = 0
  private durationMs = 0
  private scanRingHeightM = 0
  private activeParticleCount = 0
  private meanParticleRadiusM = 0
  private readonly peerButterflies = new Ws3dPeerSpiritButterflyController()
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_TravelRespawnVfx'
    this.root.visible = this.peerButterflies.getActiveCount() > 0
    this.root.raycast = NOOP_RAYCAST
    this.discGeo = new THREE.PlaneGeometry(2, 2)
    this.discGeo.rotateX(-Math.PI / 2)
    this.flashGeo = new THREE.PlaneGeometry(1, 1)
    this.scanRingMesh = this.buildMesh('WS3D_HeroContourRing', this.discGeo, this.scanRingMat, 27)
    this.groundWaveMesh = this.buildMesh('WS3D_HeroGroundWave', this.discGeo, this.groundWaveMat, 25)
    this.groundPoolMesh = this.buildMesh('WS3D_HeroGroundPool', this.discGeo, this.groundPoolMat, 24)
    this.coreFlashMesh = this.buildMesh('WS3D_HeroCoreFlash', this.flashGeo, this.coreFlashMat, 29)
    this.pixelMotesMesh = this.buildMesh('WS3D_HeroPixelMotes', this.moteBuf.geometry, this.moteMat, 28)
    this.streaksMesh = this.buildMesh('WS3D_HeroEnergyStreaks', this.streakBuf.geometry, this.streakMat, 28)
    this.starsMesh = this.buildMesh('WS3D_HeroPixelStars', this.starBuf.geometry, this.starMat, 29)
    this.root.add(
      this.groundPoolMesh,
      this.groundWaveMesh,
      this.scanRingMesh,
      this.pixelMotesMesh,
      this.streaksMesh,
      this.starsMesh,
      this.coreFlashMesh,
      this.peerButterflies.root,
    )
  }

  private buildMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    mesh.visible = false
    mesh.renderOrder = order
    mesh.frustumCulled = false
    mesh.raycast = NOOP_RAYCAST
    return mesh
  }

  public playDisintegrate(): void {
    if (this.disposed) return
    this.mode = 'disintegrate'; this.variant = null; this.elapsedMs = 0
    this.durationMs = TRAVEL_RESPAWN_VFX_DURATIONS_MS.disintegrate
    this.scanRingHeightM = TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingTopM
    this.activeParticleCount = 0; this.meanParticleRadiusM = 0
    this.root.visible = true
  }

  public playDepartureSeal(): void {
    if (this.disposed) return
    this.mode = 'departure_seal'; this.variant = null; this.elapsedMs = 0
    this.durationMs = TRAVEL_RESPAWN_VFX_DURATIONS_MS.departureSeal
    this.scanRingHeightM = 0; this.activeParticleCount = 0; this.meanParticleRadiusM = 0
    this.root.visible = true
  }

  public playArrivalReform(variant: HeroArrivalReformVariant): void {
    if (this.disposed) return
    this.mode = 'arrival_reform'; this.variant = variant; this.elapsedMs = 0
    this.durationMs = variant === 'respawn'
      ? TRAVEL_RESPAWN_VFX_DURATIONS_MS.arrivalRespawn
      : TRAVEL_RESPAWN_VFX_DURATIONS_MS.arrivalHomeRelay
    this.scanRingHeightM = TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingBottomM
    this.activeParticleCount = 0; this.meanParticleRadiusM = 0
    this.root.visible = true
  }

  public syncPeerButterflies(entries: readonly Ws3dPeerButterflySyncEntry[]): void {
    if (this.disposed) return
    this.peerButterflies.syncPeers(entries)
    if (this.peerButterflies.getActiveCount() > 0) this.root.visible = true
  }

  public update(
    dtSec: number, heroWx: number, heroY: number, heroWz: number, camYawRad: number,
    silhouetteBounds?: HeroSilhouetteBounds,
  ): void {
    if (this.disposed) return
    const peerCount = this.peerButterflies.getActiveCount()
    if (peerCount > 0) { this.root.visible = true; this.root.position.set(heroWx, heroY, heroWz); this.peerButterflies.update(dtSec, 0, 0, 0, camYawRad) }
    if (this.mode === 'idle') { if (this.peerButterflies.getActiveCount() === 0) this.root.visible = false; return }
    const safeDtMs = Math.max(0, Math.min(100, Number.isFinite(dtSec) ? dtSec * 1000 : 0))
    this.elapsedMs += safeDtMs
    if (this.elapsedMs >= this.durationMs) { this.deactivate(); return }
    this.root.visible = true
    this.root.position.set(heroWx, heroY, heroWz)
    const bounds = silhouetteBounds ?? DEFAULT_HERO_SILHOUETTE_BOUNDS
    const useExplicitHeight = Boolean(silhouetteBounds)
    const timeSec = this.elapsedMs * 0.001
    if (this.mode === 'disintegrate') this.stepDisintegrate(timeSec, bounds, useExplicitHeight)
    else if (this.mode === 'departure_seal') this.stepDepartureSeal(timeSec, bounds)
    else this.stepArrivalReform(timeSec, bounds, useExplicitHeight)
  }

  private commitParticles(metrics: ParticleWriteMetrics): void {
    this.activeParticleCount = metrics.motesWritten
    this.meanParticleRadiusM = metrics.meanRadiusM
    commitInstancedMesh(this.pixelMotesMesh, this.moteBuf, metrics.motesWritten)
    commitInstancedMesh(this.streaksMesh, this.streakBuf, metrics.streaksWritten)
    commitInstancedMesh(this.starsMesh, this.starBuf, metrics.starsWritten)
  }

  private stepDisintegrate(timeSec: number, bounds: HeroSilhouetteBounds, useExplicitHeight: boolean): void {
    const t = this.elapsedMs
    const peelSpan = HERO_DISSOLVE_TIMINGS.peelCutEndMs - HERO_DISSOLVE_TIMINGS.peelFlashEndMs
    const peelT = clamp01((t - HERO_DISSOLVE_TIMINGS.peelFlashEndMs) / peelSpan)
    const easedDown = cosineEase01(peelT)
    const bodySpan = Math.max(0.35, bounds.topY - bounds.bottomY - 0.04)
    const visualRingY = bounds.bottomY + 0.03 + (1 - easedDown) * bodySpan
    const defaultSpan = TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingTopM - TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingBottomM
    this.scanRingHeightM = useExplicitHeight
      ? visualRingY
      : TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingTopM - easedDown * defaultSpan

    const groundScale = Math.max(1, bounds.widthM / 0.82)
    const poolAlpha = clamp01(t / 220) * (t > 920 ? clamp01((1200 - t) / 280) : 1) * 0.54
    this.syncRing(this.groundPoolMesh, this.groundPoolMat, 2, 0.032, 0.62 * groundScale, timeSec * 1.1, poolAlpha, 0.82, 0xdcffff, 0x64c7d8, timeSec)

    const waveK = (t - 220) / 560
    const waveAlpha = waveK > 0 && waveK < 1 ? (1 - waveK) * 0.82 : 0
    this.syncRing(this.groundWaveMesh, this.groundWaveMat, 1, 0.042, (0.30 + 0.96 * easeOutCubic(waveK)) * Math.min(1.5, groundScale), -timeSec * 0.9, waveAlpha, 1.38, 0xffffff, 0x7ce8ff, timeSec)

    const ringAlpha = t < HERO_DISSOLVE_TIMINGS.peelFlashEndMs ? 0 : t < 350 ? (t - HERO_DISSOLVE_TIMINGS.peelFlashEndMs) / 50 : t < 1140 ? 1 - Math.max(0, peelT - 0.84) / 0.16 : 0
    const ringRadius = heroContourRadiusM(1 - easedDown, bounds.widthM) + 0.06
    this.syncRing(this.scanRingMesh, this.scanRingMat, 0, visualRingY, ringRadius, -timeSec * 2.8, ringAlpha * 0.88, 1.48, 0xffffff, 0x7ce8ff, timeSec)

    const flashK = t >= 210 && t <= 330 ? Math.sin(clamp01((t - 210) / 120) * Math.PI) : 0
    this.syncCoreFlash(bounds.bottomY + bodySpan * 0.52, 0.52 + flashK * 0.24, flashK * 0.46, 1.16, 0xffffff, 0x7ce8ff)

    this.commitParticles(writeDisintegrateParticles(t, timeSec, bounds, this.moteDescs, this.streakDescs, this.starDescs, this.moteBuf, this.streakBuf, this.starBuf))
  }

  private stepArrivalReform(timeSec: number, bounds: HeroSilhouetteBounds, useExplicitHeight: boolean): void {
    const t = this.elapsedMs
    const total = this.durationMs
    const isHomeOrRelay = this.variant === 'home' || this.variant === 'relay'
    const riseSpan = HERO_DISSOLVE_TIMINGS.reformRiseEndMs - HERO_DISSOLVE_TIMINGS.reformHiddenEndMs
    const riseT = clamp01((t - HERO_DISSOLVE_TIMINGS.reformHiddenEndMs) / riseSpan)
    const easedUp = cosineEase01(riseT)
    const bodySpan = Math.max(0.35, bounds.topY - bounds.bottomY - 0.04)
    const visualRingY = bounds.bottomY + 0.03 + easedUp * bodySpan
    const defaultSpan = TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingTopM - TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingBottomM
    this.scanRingHeightM = useExplicitHeight
      ? visualRingY
      : TRAVEL_RESPAWN_VFX_DURATIONS_MS.scanRingBottomM + easedUp * defaultSpan

    const groundScale = Math.max(1, bounds.widthM / 0.82)
    const accentHex = isHomeOrRelay ? 0xf6d87a : HERO_DISSOLVE_PALETTE.reformGlowHex
    const poolFadeOut = t > 1120 ? clamp01((total - t) / Math.max(180, total - 1120)) : 1
    this.syncRing(this.groundPoolMesh, this.groundPoolMat, 2, 0.032, 0.64 * groundScale, -timeSec * 1.4, clamp01(t / 220) * poolFadeOut * 0.56, 0.82, 0xe8fff8, accentHex, timeSec)

    if (t < 420) {
      const k = clamp01(t / 420)
      this.syncRing(this.groundWaveMesh, this.groundWaveMat, 1, 0.042, lerp(1.52, 0.36, easeOutCubic(k)) * Math.min(1.4, groundScale), timeSec * 1.8, Math.sin(k * Math.PI) * 0.86, 1.38, 0xffffff, accentHex, timeSec)
    } else if (t >= 1120) {
      const k = clamp01((t - 1120) / Math.max(200, total - 1120))
      this.syncRing(this.groundWaveMesh, this.groundWaveMat, 1, 0.042, lerp(0.38, 1.05, easeOutCubic(k)) * Math.min(1.4, groundScale), -timeSec * 1.1, (1 - k) * 0.56, 1.18, 0xffffff, accentHex, timeSec)
    } else {
      this.groundWaveMesh.visible = false
    }

    const scanAlpha = t >= HERO_DISSOLVE_TIMINGS.reformHiddenEndMs && t <= 1150 ? Math.sin(riseT * Math.PI) * 0.88 : 0
    const ringRadius = heroContourRadiusM(easedUp, bounds.widthM) + 0.06
    this.syncRing(this.scanRingMesh, this.scanRingMat, 0, visualRingY, ringRadius, timeSec * 3.1, scanAlpha, 1.48, 0xffffff, 0x82ebd0, timeSec)

    const igniteK = t >= 250 && t <= 380 ? Math.sin(((t - 250) / 130) * Math.PI) : 0
    const finishK = t >= 1130 && t <= 1330 ? Math.sin(((t - 1130) / 200) * Math.PI) : 0
    if (finishK > igniteK) this.syncCoreFlash(bounds.bottomY + bodySpan * 0.58, 0.34 + finishK * 0.14, finishK * 0.22, 0.86, 0xffffff, accentHex)
    else this.syncCoreFlash(bounds.bottomY + 0.34, 0.46 + igniteK * 0.18, igniteK * 0.42, 1.15, 0xffffff, 0x82ebd0)

    this.commitParticles(writeArrivalParticles(t, total, timeSec, visualRingY, isHomeOrRelay, bounds, this.moteDescs, this.streakDescs, this.starDescs, this.moteBuf, this.streakBuf, this.starBuf))
  }

  private stepDepartureSeal(timeSec: number, bounds: HeroSilhouetteBounds): void {
    const p = clamp01(this.elapsedMs / this.durationMs)
    const env = clamp01(p / 0.18) * (p > 0.78 ? clamp01((1 - p) / 0.22) : 1)
    this.scanRingMesh.visible = false
    this.coreFlashMesh.visible = false
    const sealScale = (0.76 + 0.30 * cosineEase01(Math.min(1, p * 1.3))) * Math.max(1, bounds.widthM / 0.82)
    this.syncRing(this.groundWaveMesh, this.groundWaveMat, 3, 0.045, sealScale, timeSec * 2.6, env * 0.88, 1.48, 0xfff4c2, 0xeab64d, timeSec)
    this.syncRing(this.groundPoolMesh, this.groundPoolMat, 2, 0.032, sealScale * 0.78, -timeSec * 3.4, env * 0.66, 0.90, 0xe0fff6, 0x82ebd0, timeSec)
    this.commitParticles(writeDepartureParticles(p, env, timeSec, bounds, this.moteDescs, this.streakDescs, this.starDescs, this.moteBuf, this.streakBuf, this.starBuf))
  }

  private syncRing(
    mesh: THREE.Mesh, mat: THREE.ShaderMaterial, ringMode: number, yM: number, scale: number,
    rotY: number, opacity: number, hdr: number, innerHex: number, outerHex: number, timeSec: number,
  ): void {
    mesh.visible = opacity > 0.01
    if (!mesh.visible) return
    mesh.position.set(0, yM, 0); mesh.scale.set(scale, 1, scale); mesh.rotation.y = rotY
    mat.uniforms.uMode!.value = ringMode; mat.uniforms.uTime!.value = timeSec
    mat.uniforms.uOpacity!.value = opacity; mat.uniforms.uHdr!.value = hdr
    ;(mat.uniforms.uColorInner!.value as THREE.Color).setHex(innerHex)
    ;(mat.uniforms.uColorOuter!.value as THREE.Color).setHex(outerHex)
  }

  private syncCoreFlash(yM: number, sizeM: number, opacity: number, hdr: number, coreHex: number, edgeHex: number): void {
    this.coreFlashMesh.visible = opacity > 0.01
    if (!this.coreFlashMesh.visible) return
    this.coreFlashMesh.position.set(0, yM, 0)
    this.coreFlashMat.uniforms.uSizeM!.value = sizeM
    this.coreFlashMat.uniforms.uOpacity!.value = opacity
    this.coreFlashMat.uniforms.uHdr!.value = hdr
    ;(this.coreFlashMat.uniforms.uColorCore!.value as THREE.Color).setHex(coreHex)
    ;(this.coreFlashMat.uniforms.uColorEdge!.value as THREE.Color).setHex(edgeHex)
  }

  private deactivate(): void {
    this.mode = 'idle'; this.variant = null; this.elapsedMs = 0; this.durationMs = 0
    this.scanRingHeightM = 0; this.activeParticleCount = 0; this.meanParticleRadiusM = 0
    this.root.visible = this.peerButterflies.getActiveCount() > 0
    for (const m of [this.scanRingMesh, this.groundWaveMesh, this.groundPoolMesh, this.coreFlashMesh, this.pixelMotesMesh, this.streaksMesh, this.starsMesh]) {
      m.visible = false
    }
  }

  public getActiveState(): TravelRespawnVfxSnapshot {
    return {
      mode: this.mode, variant: this.variant, elapsedMs: this.elapsedMs, durationMs: this.durationMs,
      scanRingHeightM: this.scanRingHeightM, activeParticleCount: this.activeParticleCount,
      meanParticleRadiusM: this.meanParticleRadiusM, active: this.mode !== 'idle',
    }
  }

  public getActiveCount(): number {
    const peerCount = this.peerButterflies.getActiveCount()
    if (this.mode === 'idle' || !this.root.visible) return peerCount
    const count = [this.scanRingMesh, this.groundWaveMesh, this.groundPoolMesh, this.coreFlashMesh, this.pixelMotesMesh, this.streaksMesh, this.starsMesh].filter((m) => m.visible).length
    return Math.max(1, count) + peerCount
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.deactivate()
    this.peerButterflies.dispose()
    this.discGeo.dispose(); this.flashGeo.dispose()
    this.moteBuf.geometry.dispose(); this.streakBuf.geometry.dispose(); this.starBuf.geometry.dispose()
    this.scanRingMat.dispose(); this.groundWaveMat.dispose(); this.groundPoolMat.dispose()
    this.coreFlashMat.dispose(); this.moteMat.dispose(); this.streakMat.dispose(); this.starMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
