// Natural episodic ambient wind weather: 4-6s gusts of wisps & seasonal leaves/winter flurries
// separated by 25-45s calm lulls, with spawn-locked world origin/heading and smooth gustEnvelope01.

import * as THREE from 'three'
import { createAutumnLeafAtlasTexture, createSnowflakeAtlasTexture } from './ws3dAutumnLeafAtlas'
import {
  buildMergedWindRibbonGeometry, createLeafSilhouetteTexture, createNaturalWindWispMaterial,
  createWindNoiseDataTexture, resolveBiomeWindPalette, smoothStepRange, type BiomeWindPalette,
} from './ws3dGuidingWindVisuals'
import { isIndoorOrDungeonZoneId, type Ws3dActiveSeason } from './ws3dLivingWorldTypes'

export { resolveBiomeWindPalette }

export interface AmbientWindOptions {
  readonly zoneId?: string | null; readonly indoorSuppressed?: boolean
  readonly getGroundHeight?: (wx: number, wz: number) => number; readonly rng?: () => number; readonly initialLullSec?: number
}

export interface AmbientWindDiagnostics {
  readonly phase: 'gust' | 'lull'; readonly suppressed: boolean; readonly phaseRemainingSec: number
  readonly activeWispCount: number; readonly activeLeafCount: number; readonly gustEnvelope01: number
}

export interface AmbientWispHeadingSnapshot {
  readonly spawnWx: number; readonly spawnWz: number; readonly dirX: number; readonly dirZ: number
}

interface AmbientWispSlot {
  active: boolean; ageSec: number; delaySec: number; ttlSec: number
  spawnWx: number; spawnWz: number; dirX: number; dirZ: number
  baseHeightM: number; lengthM: number; halfWidthM: number; archLiftM: number; speedMps: number; waveAmpM: number; seed: number
}

interface AmbientLeafSlot {
  active: boolean; ageSec: number; delaySec: number; ttlSec: number
  spawnWx: number; spawnWz: number; dirX: number; dirZ: number
  baseHeightM: number; speedMps: number; swayAmpM: number; spinSpeed: number; scale: number; seed: number
}

const NOOP_RAYCAST = (): void => undefined
const MAX_AMBIENT_WISPS = 7; const WISP_SEGMENTS = 18; const WISP_VERTS_PER_STRAND = (WISP_SEGMENTS + 1) * 2
const MAX_AMBIENT_LEAVES = 16; const MIN_WIND_STRENGTH = 0.05
const GUST_MIN_SEC = 4.0; const GUST_MAX_SEC = 6.0; const LULL_MIN_SEC = 25.0; const LULL_MAX_SEC = 45.0
const HEADING_DRIFT_RAD = (6 * Math.PI) / 180; const HEADING_DRIFT_PERIOD_SEC = 45.0
const CAM_ELEV_RAD = (20.6 * Math.PI) / 180; const COS_CAM_ELEV = Math.cos(CAM_ELEV_RAD); const SIN_CAM_ELEV = Math.sin(CAM_ELEV_RAD)

const SEASON_WIND_LEAVES: Readonly<Record<Ws3dActiveSeason, { readonly leaves: readonly [number, number, number]; readonly ribbonHex: number }>> = {
  spring: { leaves: [0xffa6cc, 0xffe6f0, 0x86db8e], ribbonHex: 0xf2d4e2 },
  summer: { leaves: [0x38c97a, 0x94de58, 0x52b86d], ribbonHex: 0xd8e4cc },
  autumn: { leaves: [0xd93a28, 0xea6e24, 0xf4bc28], ribbonHex: 0xebd09e },
  winter: { leaves: [0xebf4fc, 0xd8eaf8, 0xc8e0f4], ribbonHex: 0xcfe2f4 },
}

const AMBIENT_WIND_BY_ROOT = new WeakMap<THREE.Object3D, Ws3dAmbientWindWeather>()

export function isAmbientWindSuppressedZone(zoneId: string | null | undefined): boolean {
  return isIndoorOrDungeonZoneId(zoneId)
}

export function syncAmbientWindSeason(container: THREE.Object3D, season: Ws3dActiveSeason): void {
  const direct = AMBIENT_WIND_BY_ROOT.get(container)
  if (direct) { direct.setSeason(season); return }
  const node = container.getObjectByName('WS3D_AmbientWindWeather')
  if (node) AMBIENT_WIND_BY_ROOT.get(node)?.setSeason(season)
}

export function computeAmbientWindHeading(
  baseWindAngleRad: number, elapsedSec: number,
): { readonly angleRad: number; readonly dirX: number; readonly dirZ: number } {
  const angleRad = baseWindAngleRad + Math.sin((elapsedSec * Math.PI * 2) / HEADING_DRIFT_PERIOD_SEC) * HEADING_DRIFT_RAD
  return { angleRad, dirX: Math.cos(angleRad), dirZ: Math.sin(angleRad) }
}

const makeWispSlot = (seed: number): AmbientWispSlot => ({
  active: false, ageSec: 0, delaySec: 0, ttlSec: 3.0, spawnWx: 0, spawnWz: 0, dirX: 1, dirZ: 0,
  baseHeightM: 1.0, lengthM: 8.5, halfWidthM: 0.062, archLiftM: 0.24, speedMps: 4.8, waveAmpM: 0.34, seed,
})

const makeLeafSlot = (seed: number): AmbientLeafSlot => ({
  active: false, ageSec: 0, delaySec: 0, ttlSec: 3.2, spawnWx: 0, spawnWz: 0, dirX: 1, dirZ: 0,
  baseHeightM: 1.2, speedMps: 4.5, swayAmpM: 0.48, spinSpeed: 2.0, scale: 0.8, seed,
})

export class Ws3dAmbientWindWeather {
  public readonly root = new THREE.Group()
  private readonly noiseTex = createWindNoiseDataTexture()
  private readonly leafTex = createLeafSilhouetteTexture()
  private readonly autumnAtlasTex = createAutumnLeafAtlasTexture(false)
  private readonly winterSnowTex = createSnowflakeAtlasTexture()
  private readonly ribbonGeo = buildMergedWindRibbonGeometry(MAX_AMBIENT_WISPS, WISP_SEGMENTS)
  private readonly ribbonMat: THREE.ShaderMaterial
  private readonly ribbonMesh: THREE.Mesh
  private readonly leafGeo = new THREE.PlaneGeometry(0.24, 0.14)
  private readonly leafMat: THREE.MeshBasicMaterial
  private readonly leafMesh: THREE.InstancedMesh
  private readonly wisps: AmbientWispSlot[]
  private readonly leaves: AmbientLeafSlot[]
  private readonly getGroundHeight: (wx: number, wz: number) => number
  private readonly rng: () => number
  private readonly tmpTan = new THREE.Vector3(); private readonly tmpView = new THREE.Vector3(0, SIN_CAM_ELEV, COS_CAM_ELEV)
  private readonly tmpB = new THREE.Vector3(); private readonly tmpN = new THREE.Vector3(); private readonly tmpCross = new THREE.Vector3()
  private readonly tmpPos = new THREE.Vector3(); private readonly tmpQuat = new THREE.Quaternion(); private readonly tmpEuler = new THREE.Euler()
  private readonly tmpScale = new THREE.Vector3(); private readonly tmpMat4 = new THREE.Matrix4(); private readonly tmpColor = new THREE.Color()
  private palette: BiomeWindPalette; private suppressed: boolean; private phase: 'gust' | 'lull' = 'lull'
  private phaseRemainingSec: number; private phaseDurationSec: number; private gustEnvelope01 = 0
  private activeSeason: Ws3dActiveSeason | null = null
  private clockSec = 0; private activeWispCount = 0; private activeLeafCount = 0; private disposed = false

  constructor(options: AmbientWindOptions = {}) {
    this.root.name = 'WS3D_AmbientWindWeather'; this.root.raycast = NOOP_RAYCAST
    AMBIENT_WIND_BY_ROOT.set(this.root, this)
    this.autumnAtlasTex.repeat.set(0.5, 0.5); this.autumnAtlasTex.offset.set(0, 0.5)
    this.winterSnowTex.repeat.set(0.5, 0.5); this.winterSnowTex.offset.set(0, 0.5)
    this.getGroundHeight = options.getGroundHeight ?? (() => 0)
    this.rng = options.rng ?? Math.random
    this.palette = resolveBiomeWindPalette(options.zoneId)
    this.suppressed = options.indoorSuppressed ?? isAmbientWindSuppressedZone(options.zoneId)
    this.phaseRemainingSec = options.initialLullSec ?? (7.0 + this.nextRand() * 6.0)
    this.phaseDurationSec = Math.max(0.2, this.phaseRemainingSec)
    this.wisps = Array.from({ length: MAX_AMBIENT_WISPS }, (_, i) => makeWispSlot(1.3 + i * 1.71))
    this.leaves = Array.from({ length: MAX_AMBIENT_LEAVES }, (_, i) => makeLeafSlot(2.1 + i * 1.37))

    this.ribbonMat = createNaturalWindWispMaterial(this.noiseTex, this.palette.ribbonPrimary)
    this.ribbonMesh = new THREE.Mesh(this.ribbonGeo, this.ribbonMat)
    this.ribbonMesh.visible = false; this.ribbonMesh.frustumCulled = false
    this.ribbonMesh.renderOrder = 20; this.ribbonMesh.raycast = NOOP_RAYCAST
    this.root.add(this.ribbonMesh)

    this.leafMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, map: this.leafTex, transparent: true, alphaTest: 0.06, opacity: 0.78,
      side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: true,
    })
    this.leafMesh = new THREE.InstancedMesh(this.leafGeo, this.leafMat, MAX_AMBIENT_LEAVES)
    this.leafMesh.visible = false; this.leafMesh.frustumCulled = false
    this.leafMesh.renderOrder = 21; this.leafMesh.raycast = NOOP_RAYCAST
    this.applyLeafColors([this.palette.particleA, this.palette.particleB, this.palette.particleA])
    this.hideAllInstances(); this.root.add(this.leafMesh)
  }

  private applyLeafColors(paletteHex: readonly [number, number, number]): void {
    for (let i = 0; i < MAX_AMBIENT_LEAVES; i += 1) {
      this.tmpColor.setHex(paletteHex[i % paletteHex.length]!)
      this.tmpColor.multiplyScalar(0.88 + ((i * 29) % 17) * 0.01)
      this.leafMesh.setColorAt(i, this.tmpColor)
    }
    if (this.leafMesh.instanceColor) this.leafMesh.instanceColor.needsUpdate = true
  }

  public setSeason(season: Ws3dActiveSeason): void {
    if (this.disposed || this.activeSeason === season) return
    this.activeSeason = season
    const spec = SEASON_WIND_LEAVES[season]
    this.applyLeafColors(spec.leaves)
    const nextMap = season === 'winter' ? this.winterSnowTex : season === 'autumn' ? this.autumnAtlasTex : this.leafTex
    if (this.leafMat.map !== nextMap) this.leafMat.map = nextMap
    const biomeTint = this.ribbonMat.uniforms.uBiomeTint?.value
    if (biomeTint instanceof THREE.Color) biomeTint.setHex(spec.ribbonHex)
  }

  public getGustEnvelope01(): number { return this.gustEnvelope01 }

  private nextRand(): number {
    const v = this.rng()
    return Number.isFinite(v) ? Math.max(0, Math.min(0.999999, v)) : 0.5
  }

  private hideAllInstances(): void {
    this.tmpScale.set(0, 0, 0); this.tmpPos.set(0, 0, 0); this.tmpQuat.identity()
    this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale)
    for (let i = 0; i < MAX_AMBIENT_LEAVES; i += 1) this.leafMesh.setMatrixAt(i, this.tmpMat4)
    this.leafMesh.instanceMatrix.needsUpdate = true
    this.leafMesh.visible = false; this.ribbonMesh.visible = false
  }

  public setSuppressed(suppressed: boolean): void {
    this.suppressed = suppressed
    if (suppressed) { this.gustEnvelope01 = 0; this.clearActiveParticles() }
  }

  private clearActiveParticles(): void {
    for (const w of this.wisps) w.active = false
    for (const l of this.leaves) l.active = false
    this.activeWispCount = 0; this.activeLeafCount = 0; this.hideAllInstances()
  }

  private spawnGustBurst(focusPos: THREE.Vector3, windStrength: number, heading: { readonly dirX: number; readonly dirZ: number }): void {
    const strength01 = Math.max(0.25, Math.min(1.5, windStrength))
    const perpX = -heading.dirZ; const perpZ = heading.dirX
    const wispCount = 4 + Math.floor(this.nextRand() * 4)
    for (let i = 0; i < MAX_AMBIENT_WISPS; i += 1) {
      const w = this.wisps[i]!
      if (i >= wispCount) { w.active = false; continue }
      const along = -14.5 + this.nextRand() * 14.0; const lat = (this.nextRand() * 2 - 1) * 15.5
      Object.assign(w, {
        active: true, ageSec: 0, delaySec: this.nextRand() * 1.4, ttlSec: 2.6 + this.nextRand() * 1.6,
        spawnWx: focusPos.x + heading.dirX * along + perpX * lat, spawnWz: focusPos.z + heading.dirZ * along + perpZ * lat,
        dirX: heading.dirX, dirZ: heading.dirZ, baseHeightM: 0.35 + this.nextRand() * 2.4, lengthM: 7.5 + this.nextRand() * 5.8,
        halfWidthM: 0.052 + this.nextRand() * 0.032, archLiftM: 0.18 + this.nextRand() * 0.28,
        speedMps: (4.1 + this.nextRand() * 2.2) * (0.72 + strength01 * 0.55),
        waveAmpM: 0.26 + this.nextRand() * 0.32, seed: 0.9 + this.nextRand() * 11.0,
      })
    }
    const leafCount = 10 + Math.floor(this.nextRand() * 7)
    for (let i = 0; i < MAX_AMBIENT_LEAVES; i += 1) {
      const lf = this.leaves[i]!
      if (i >= leafCount) { lf.active = false; continue }
      const along = -15.5 + this.nextRand() * 16.0; const lat = (this.nextRand() * 2 - 1) * 16.5
      Object.assign(lf, {
        active: true, ageSec: 0, delaySec: this.nextRand() * 1.8, ttlSec: 2.8 + this.nextRand() * 1.9,
        spawnWx: focusPos.x + heading.dirX * along + perpX * lat, spawnWz: focusPos.z + heading.dirZ * along + perpZ * lat,
        dirX: heading.dirX, dirZ: heading.dirZ, baseHeightM: 0.4 + this.nextRand() * 2.9,
        speedMps: (3.8 + this.nextRand() * 2.4) * (0.72 + strength01 * 0.55),
        swayAmpM: 0.32 + this.nextRand() * 0.45, spinSpeed: 1.4 + this.nextRand() * 1.8,
        scale: 0.68 + this.nextRand() * 0.42, seed: this.nextRand() * 12.0,
      })
    }
  }

  private stepGustStateMachine(
    dtSec: number, elapsedSec: number, focusPos: THREE.Vector3, windStrength: number, windAngleRad: number,
  ): void {
    this.phaseRemainingSec -= dtSec
    if (this.phaseRemainingSec > 0) return
    if (this.phase === 'lull') {
      this.phase = 'gust'
      const dur = GUST_MIN_SEC + this.nextRand() * (GUST_MAX_SEC - GUST_MIN_SEC)
      this.phaseDurationSec = dur; this.phaseRemainingSec = dur
      this.spawnGustBurst(focusPos, windStrength, computeAmbientWindHeading(windAngleRad, elapsedSec))
      return
    }
    this.phase = 'lull'
    const strengthBias = Math.max(0, Math.min(1, (windStrength - 0.25) / 0.85))
    const maxLull = LULL_MAX_SEC - strengthBias * 8.0
    const dur = Math.max(LULL_MIN_SEC, LULL_MIN_SEC + this.nextRand() * Math.max(4.0, maxLull - LULL_MIN_SEC))
    this.phaseDurationSec = dur; this.phaseRemainingSec = dur
  }

  private stepGustEnvelope(dtSec: number): void {
    let target = 0
    if (this.phase === 'gust') {
      const p = 1 - Math.max(0, Math.min(1, this.phaseRemainingSec / Math.max(0.2, this.phaseDurationSec)))
      target = Math.max(0.28, smoothStepRange(0.0, 0.2, p) * (1 - smoothStepRange(0.72, 1.0, p)))
    } else if (this.activeWispCount > 0) {
      target = Math.min(0.16, (this.activeWispCount / MAX_AMBIENT_WISPS) * 0.16)
    }
    const rate = target > this.gustEnvelope01 ? 3.2 : 1.75
    this.gustEnvelope01 += (target - this.gustEnvelope01) * Math.min(1, dtSec * rate)
    if (this.gustEnvelope01 < 0.002 && target === 0) this.gustEnvelope01 = 0
  }

  private writeWispRibbon(
    w: AmbientWispSlot, baseVert: number, flightSec: number, strengthAlpha: number,
    posAttr: THREE.BufferAttribute, lifeAttr: THREE.BufferAttribute,
  ): void {
    const life = Math.sin(Math.min(1, flightSec / w.ttlSec) * Math.PI) * strengthAlpha
    const travel = w.speedMps * flightSec
    const headX = w.spawnWx + w.dirX * travel; const headZ = w.spawnWz + w.dirZ * travel
    const perpX = -w.dirZ; const perpZ = w.dirX
    const g0 = this.getGroundHeight(headX, headZ)
    const g1 = this.getGroundHeight(headX + w.dirX * w.lengthM * 0.5, headZ + w.dirZ * w.lengthM * 0.5)
    const g2 = this.getGroundHeight(headX + w.dirX * w.lengthM, headZ + w.dirZ * w.lengthM)

    for (let i = 0; i <= WISP_SEGMENTS; i += 1) {
      const u = i / WISP_SEGMENTS; const invU = 1 - u; const dist = u * w.lengthM
      const curl = Math.sin(dist * 0.32 - this.clockSec * 1.2 + w.seed) * w.waveAmpM
      const px = headX + w.dirX * dist + perpX * curl; const pz = headZ + w.dirZ * dist + perpZ * curl
      const smoothG = invU * invU * g0 + 2 * invU * u * g1 + u * u * g2
      const slopeY = (2 * invU * (g1 - g0) + 2 * u * (g2 - g1)) / w.lengthM
      const py = smoothG + w.baseHeightM + Math.sin(u * Math.PI) * w.archLiftM
      this.tmpTan.set(w.dirX, slopeY + (Math.cos(u * Math.PI) * w.archLiftM * Math.PI) / w.lengthM, w.dirZ).normalize()
      const hw = w.halfWidthM * Math.pow(Math.max(1e-3, u), 0.72) * Math.pow(Math.max(1e-3, 1 - u), 1.3) * 3.0
      this.tmpB.crossVectors(this.tmpTan, this.tmpView)
      if (this.tmpB.lengthSq() < 1e-5) this.tmpB.set(1, 0, 0)
      else this.tmpB.normalize()
      this.tmpN.crossVectors(this.tmpB, this.tmpTan).normalize()
      const tw = (w.seed + u * 1.1 - this.clockSec * 0.45) * 0.25
      const c = Math.cos(tw); const sn = Math.sin(tw)
      this.tmpCross.set(this.tmpB.x * c + this.tmpN.x * sn, this.tmpB.y * c + this.tmpN.y * sn, this.tmpB.z * c + this.tmpN.z * sn).normalize()
      const v0 = baseVert + i * 2
      posAttr.setXYZ(v0, px - this.tmpCross.x * hw, py - this.tmpCross.y * hw, pz - this.tmpCross.z * hw)
      posAttr.setXYZ(v0 + 1, px + this.tmpCross.x * hw, py + this.tmpCross.y * hw, pz + this.tmpCross.z * hw)
      lifeAttr.setX(v0, life); lifeAttr.setX(v0 + 1, life)
    }
  }

  private stepWisps(dtSec: number, windStrength: number, nightFactor: number): void {
    const posAttr = this.ribbonGeo.getAttribute('position') as THREE.BufferAttribute
    const lifeAttr = this.ribbonGeo.getAttribute('aLife') as THREE.BufferAttribute
    const strengthAlpha = Math.max(0.45, Math.min(1.0, 0.52 + windStrength * 0.65))
    let liveCount = 0
    for (let s = 0; s < MAX_AMBIENT_WISPS; s += 1) {
      const w = this.wisps[s]!; const baseVert = s * WISP_VERTS_PER_STRAND
      if (w.active) { w.ageSec += dtSec; if (w.ageSec >= w.delaySec + w.ttlSec) w.active = false }
      const flightSec = w.ageSec - w.delaySec
      if (!w.active || flightSec <= 0) {
        for (let i = 0; i <= WISP_SEGMENTS; i += 1) { lifeAttr.setX(baseVert + i * 2, 0); lifeAttr.setX(baseVert + i * 2 + 1, 0) }
        continue
      }
      liveCount += 1; this.writeWispRibbon(w, baseVert, flightSec, strengthAlpha, posAttr, lifeAttr)
    }
    this.activeWispCount = liveCount; this.ribbonMesh.visible = liveCount > 0
    if (liveCount > 0) {
      posAttr.needsUpdate = true; lifeAttr.needsUpdate = true
      this.ribbonMat.uniforms.uTime!.value = this.clockSec
      this.ribbonMat.uniforms.uPulse!.value = Math.min(0.65, windStrength * 0.55)
      this.ribbonMat.uniforms.uNightFactor!.value = nightFactor
    }
  }

  private stepLeaves(dtSec: number): void {
    let liveCount = 0
    const yAspect = this.activeSeason === 'winter' || this.activeSeason === 'autumn' ? 1.65 : 1.0
    for (let i = 0; i < MAX_AMBIENT_LEAVES; i += 1) {
      const lf = this.leaves[i]!
      if (lf.active) { lf.ageSec += dtSec; if (lf.ageSec >= lf.delaySec + lf.ttlSec) lf.active = false }
      const flightSec = lf.ageSec - lf.delaySec
      if (!lf.active || flightSec <= 0) {
        this.tmpScale.set(0, 0, 0); this.tmpPos.set(0, 0, 0); this.tmpQuat.identity()
        this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale); this.leafMesh.setMatrixAt(i, this.tmpMat4)
        continue
      }
      liveCount += 1
      const life01 = Math.min(1, flightSec / lf.ttlSec)
      const env = Math.pow(Math.max(0, Math.sin(life01 * Math.PI)), 0.55)
      const travel = lf.speedMps * flightSec; const sway = Math.sin(this.clockSec * 1.85 + lf.seed) * lf.swayAmpM
      const px = lf.spawnWx + lf.dirX * travel - lf.dirZ * sway; const pz = lf.spawnWz + lf.dirZ * travel + lf.dirX * sway
      const gy = this.getGroundHeight(px, pz)
      this.tmpPos.set(px, Math.max(gy + 0.12, gy + lf.baseHeightM + Math.sin(life01 * Math.PI * 2 + lf.seed) * 0.28), pz)
      this.tmpEuler.set(this.clockSec * lf.spinSpeed + lf.seed, this.clockSec * 1.4 + lf.seed, Math.sin(this.clockSec * 2.2 + lf.seed) * 0.9)
      this.tmpQuat.setFromEuler(this.tmpEuler)
      const s = env * lf.scale
      this.tmpScale.set(s, s * yAspect, s)
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale); this.leafMesh.setMatrixAt(i, this.tmpMat4)
    }
    this.activeLeafCount = liveCount; this.leafMesh.visible = liveCount > 0
    if (liveCount > 0) this.leafMesh.instanceMatrix.needsUpdate = true
  }

  public update(
    dtSec: number, elapsedSec: number, focusPos: THREE.Vector3, windStrength: number, windAngleRad: number,
    nightFactor = 0, camYawRad = 0,
  ): void {
    if (this.disposed) return
    const safeDt = Math.max(0, Math.min(0.25, Number.isFinite(dtSec) ? dtSec : 0))
    this.clockSec += safeDt
    if (this.suppressed || !Number.isFinite(windStrength) || windStrength <= MIN_WIND_STRENGTH) {
      if (this.activeWispCount > 0 || this.activeLeafCount > 0) this.clearActiveParticles()
      this.phase = 'lull'; this.gustEnvelope01 = Math.max(0, this.gustEnvelope01 - safeDt * 2.5); return
    }
    this.tmpView.set(Math.sin(camYawRad) * COS_CAM_ELEV, SIN_CAM_ELEV, Math.cos(camYawRad) * COS_CAM_ELEV)
    this.stepGustStateMachine(safeDt, elapsedSec, focusPos, windStrength, windAngleRad)
    this.stepWisps(safeDt, windStrength, nightFactor); this.stepLeaves(safeDt); this.stepGustEnvelope(safeDt)
  }

  public getDiagnostics(): AmbientWindDiagnostics {
    return {
      phase: this.phase, suppressed: this.suppressed, phaseRemainingSec: Math.max(0, this.phaseRemainingSec),
      activeWispCount: this.activeWispCount, activeLeafCount: this.activeLeafCount, gustEnvelope01: this.gustEnvelope01,
    }
  }

  public getActiveWispHeadings(): readonly AmbientWispHeadingSnapshot[] {
    const out: AmbientWispHeadingSnapshot[] = []
    for (const w of this.wisps) if (w.active) out.push({ spawnWx: w.spawnWx, spawnWz: w.spawnWz, dirX: w.dirX, dirZ: w.dirZ })
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; AMBIENT_WIND_BY_ROOT.delete(this.root)
    this.ribbonGeo.dispose(); this.ribbonMat.dispose(); this.leafGeo.dispose(); this.leafMat.dispose()
    this.leafMesh.dispose(); this.noiseTex.dispose(); this.leafTex.dispose()
    this.autumnAtlasTex.dispose(); this.winterSnowTex.dispose()
    this.root.parent?.remove(this.root)
  }
}
