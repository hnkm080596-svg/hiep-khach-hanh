// Non-interactive living wildlife system: procedural instanced firefly motes, animated pixelfx critters, and ground animals.

import * as THREE from 'three'
import {
  evaluateWildlifeKindSchedule,
  resolveEffectiveScheduleState,
  type EffectiveScheduleState,
} from '@/core/world/WorldScheduleSystem'
import { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dWorldBounds } from './ws3dAtmosphere'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Hd2dFxEntryDef } from './ws3dSchema'
import type { Ws3dWaterPoint } from './ws3dElevation'
import type { Ws3dWaterArea } from './ws3dWater'
import { createProceduralFireflyPool, stepProceduralFireflyPool, type FireflyPoolRuntime } from './ws3dWeatherParticles'

export interface Ws3dWildlifeElevation {
  readonly waterSurfaceY: number
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly isDryAt: (wx: number, wz: number) => boolean
  readonly getTierElevation: (wx: number, wz: number) => number
  readonly hasWater: () => boolean
  readonly findWaterPoints: (maxCount?: number) => readonly Ws3dWaterPoint[]
}

export interface Ws3dWildlifeSpawnSpec {
  readonly kind: string
  readonly count: number
}

interface CritterRuntime {
  readonly kind: string
  readonly mesh: THREE.Mesh
  readonly texture: THREE.Texture
  readonly material: THREE.MeshBasicMaterial
  readonly entry: Hd2dFxEntryDef
  readonly homeX: number
  readonly homeZ: number
  readonly phase: number
  readonly speed: number
  lastFrame: number
  facingLeft: boolean
}

interface AnimalRuntime {
  readonly kind: string
  readonly mesh: THREE.Mesh
  readonly shadow: THREE.Mesh
  readonly homeX: number
  readonly homeZ: number
  readonly phase: number
  readonly heightM: number
  posX: number; posZ: number; targetX: number; targetZ: number; pauseTimer: number; facingLeft: boolean
}

const FX_CRITTER_IDS: Readonly<Record<string, string>> = {
  bird: 'critters/bird', butterfly: 'critters/butterfly', 'fish-school': 'critters/fish-school',
  frog: 'critters/frog', bat: 'critters/bat',
}

const ANIMAL_CUTOUT_FILES: Readonly<Record<string, readonly [string, number, number]>> = {
  chicken: ['chicken_1.png', 0.44, 0.44], chicken_1: ['chicken_1.png', 0.44, 0.44], chicken_2: ['chicken_2.png', 0.44, 0.44],
  rooster: ['rooster.png', 0.5, 0.5], crane: ['crane.png', 0.85, 1.05], cat: ['cat.png', 0.48, 0.42],
  squirrel: ['squirrel.png', 0.42, 0.38], deer: ['deer.png', 1.15, 1.25],
}

const CRITTER_SCALE_BY_KIND: Readonly<Record<string, number>> = {
  bird: 0.85, butterfly: 0.65, frog: 0.78, bat: 0.9, 'fish-school': 0.75,
}

type TrajectoryFn = (hx: number, hz: number, t: number) => readonly [number, number, number]

const CRITTER_TRAJECTORY: Readonly<Record<string, TrajectoryFn>> = {
  bird: (hx, hz, t) => [hx + Math.sin(t * 0.55) * 6.5, 4.9 + Math.sin(t * 1.4) * 0.75, hz + Math.cos(t * 0.42) * 4.5],
  bat: (hx, hz, t) => [hx + Math.sin(t * 0.7) * 5.8, 3.2 + Math.sin(t * 1.8) * 0.65, hz + Math.cos(t * 0.52) * 4.0],
  butterfly: (hx, hz, t) => [hx + Math.sin(t * 1.15) * 2.2, 1.15 + Math.sin(t * 2.7) * 0.42, hz + Math.cos(t * 0.95) * 1.9],
  'fish-school': (hx, hz, t) => [hx + Math.sin(t * 0.45) * 1.4, 0.03, hz + Math.cos(t * 0.35) * 1.0],
  frog: (hx, hz, t) => [hx + Math.sin(t * 0.25) * 0.7, -0.06 + Math.max(0, Math.sin(t * 1.6)) * 0.34, hz],
}

const NOOP_RAYCAST = (): void => undefined

function markNonInteractive(obj: THREE.Object3D): void {
  obj.raycast = NOOP_RAYCAST
  obj.traverse((child) => { child.raycast = NOOP_RAYCAST })
}

function createHashRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickDryHomePoint(
  bounds: Ws3dWorldBounds,
  safeSpawnXZ: Ws3dWaterPoint | null,
  elevation: Ws3dWildlifeElevation | null,
  rng: () => number,
  spanX: number,
  spanZ: number,
): Ws3dWaterPoint {
  let wx = bounds.minX + spanX * (0.16 + rng() * 0.68)
  let wz = bounds.minZ + spanZ * (0.16 + rng() * 0.68)
  for (let a = 0; a < 16; a += 1) {
    const clearSpawn = !safeSpawnXZ || Math.hypot(wx - safeSpawnXZ.wx, wz - safeSpawnXZ.wz) >= 2.8
    const isDry = !elevation || (elevation.isDryAt(wx, wz) && elevation.getTierElevation(wx, wz) < 2.8)
    if (clearSpawn && isDry) break
    wx = bounds.minX + spanX * (0.15 + rng() * 0.7)
    wz = bounds.minZ + spanZ * (0.15 + rng() * 0.7)
  }
  return { wx, wz }
}

export class Ws3dWildlifeController {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache
  private readonly bounds: Ws3dWorldBounds
  private readonly waterAreas: readonly Ws3dWaterArea[]
  private readonly nocturnalBiome: boolean
  private readonly safeSpawnXZ: Ws3dWaterPoint | null
  private readonly elevation: Ws3dWildlifeElevation | null
  private readonly disposables: { dispose: () => void }[] = []
  private readonly critters: CritterRuntime[] = []
  private readonly animals: AnimalRuntime[] = []
  private readonly fireflyDummy = new THREE.Object3D()
  private fireflyPool: FireflyPoolRuntime | null = null
  private fireflyClusterCount = 0
  private readonly shadowGeo: THREE.PlaneGeometry
  private readonly shadowMat: THREE.MeshBasicMaterial
  private disposed = false

  constructor(
    assetCache: Ws3dAssetCache,
    bounds: Ws3dWorldBounds,
    waterAreas: readonly Ws3dWaterArea[],
    nocturnalBiome = false,
    safeSpawnXZ: Ws3dWaterPoint | null = null,
    elevation: Ws3dWildlifeElevation | null = null,
  ) {
    this.root.name = 'WS3D_NonInteractiveWildlife'
    this.root.userData.ws3dHideInReflection = true
    markNonInteractive(this.root)
    this.assetCache = assetCache
    this.bounds = bounds
    this.waterAreas = waterAreas
    this.nocturnalBiome = nocturnalBiome
    this.safeSpawnXZ = safeSpawnXZ
    this.elevation = elevation

    this.shadowGeo = new THREE.PlaneGeometry(0.65, 0.34)
    this.shadowGeo.rotateX(-Math.PI / 2)
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x161422, transparent: true, opacity: 0.36, depthWrite: false })
    this.disposables.push(this.shadowGeo, this.shadowMat)
  }

  public getCount(): number {
    return this.critters.length + this.animals.length + this.fireflyClusterCount
  }

  public async spawnAll(specs: readonly Ws3dWildlifeSpawnSpec[]): Promise<void> {
    if (this.disposed) return
    const needsFxManifest = specs.some((s) => Boolean(FX_CRITTER_IDS[s.kind]) && s.count > 0)
    const fxManifest = needsFxManifest ? await this.assetCache.loadFxManifest() : null
    if (this.disposed) return

    const rng = createHashRng(18493)
    const spanX = Math.max(8, this.bounds.maxX - this.bounds.minX)
    const spanZ = Math.max(8, this.bounds.maxZ - this.bounds.minZ)
    let requestedFireflies = 0

    for (const spec of specs) {
      const safeCount = Math.max(0, Math.min(24, spec.count))
      if (spec.kind === 'fireflies') { requestedFireflies += safeCount; continue }
      const fxId = FX_CRITTER_IDS[spec.kind]
      if (fxId && fxManifest) {
        const entry = fxManifest.effects.find((e) => e.id === fxId)
        if (entry) await this.spawnFxCritterGroup(spec.kind, safeCount, entry, rng, spanX, spanZ)
        continue
      }
      const animalSpec = ANIMAL_CUTOUT_FILES[spec.kind]
      if (animalSpec) await this.spawnAnimalGroup(spec.kind, safeCount, animalSpec, rng, spanX, spanZ)
    }
    if (requestedFireflies > 0 && !this.disposed) {
      this.fireflyPool = createProceduralFireflyPool(
        this.root, requestedFireflies, this.bounds, (wx, wz) => this.elevation?.getGroundHeight(wx, wz) ?? 0, rng, this.disposables,
      )
      this.fireflyClusterCount += requestedFireflies
    }
  }

  private async spawnFxCritterGroup(
    kind: string,
    count: number,
    entry: Hd2dFxEntryDef,
    rng: () => number,
    spanX: number,
    spanZ: number,
  ): Promise<void> {
    const needsWater = kind === 'fish-school' || kind === 'frog'
    const streamWaterPts = this.elevation?.hasWater() ? this.elevation.findWaterPoints(24) : []
    if (needsWater && (this.elevation ? streamWaterPts.length === 0 : this.waterAreas.length === 0)) return
    const baseTex = await this.assetCache.loadFxTexture(entry)
    if (this.disposed) return

    const scale = CRITTER_SCALE_BY_KIND[kind] ?? 0.85
    const geo = new THREE.PlaneGeometry((entry.frameWidth / 96) * scale, (entry.frameHeight / 96) * scale)
    this.disposables.push(geo)
    const isFish = kind === 'fish-school'

    for (let i = 0; i < count; i += 1) {
      const tex = baseTex.clone()
      tex.magFilter = THREE.NearestFilter
      tex.minFilter = THREE.NearestFilter
      tex.generateMipmaps = false
      tex.repeat.set(1 / entry.cols, 1 / entry.rows)
      tex.offset.set(0, 1 - 1 / entry.rows)
      tex.needsUpdate = true
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: isFish ? 0.30 : 0.08,
        opacity: isFish ? 0.88 : kind === 'bird' ? 0.86 : 0.96,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 6
      markNonInteractive(mesh)
      let homeX = this.bounds.minX + spanX * (0.14 + rng() * 0.72)
      let homeZ = this.bounds.minZ + spanZ * (0.14 + rng() * 0.72)
      if (needsWater && streamWaterPts.length > 0) {
        const pt = streamWaterPts[(i * 7) % streamWaterPts.length]!
        homeX = pt.wx; homeZ = pt.wz
      } else if (needsWater) {
        const wBox = this.waterAreas[i % this.waterAreas.length]!
        homeX = wBox.minX + rng() * Math.max(0.4, wBox.maxX - wBox.minX)
        homeZ = wBox.minZ + rng() * Math.max(0.4, wBox.maxZ - wBox.minZ)
      }
      const gY = this.elevation?.getGroundHeight(homeX, homeZ) ?? 0
      mesh.position.set(homeX, kind === 'fish-school' ? (this.elevation?.waterSurfaceY ?? -0.22) : gY + 1.4, homeZ)
      if (kind === 'fish-school') mesh.rotation.x = -Math.PI / 2
      this.disposables.push(tex, mat)
      this.root.add(mesh)
      this.critters.push({ kind, mesh, texture: tex, material: mat, entry, homeX, homeZ, phase: rng() * Math.PI * 2, speed: 0.7 + rng() * 0.7, lastFrame: -1, facingLeft: false })
    }
  }

  private async spawnAnimalGroup(
    kind: string,
    count: number,
    spec: readonly [string, number, number],
    rng: () => number,
    spanX: number,
    spanZ: number,
  ): Promise<void> {
    const [fileName, widthM, heightM] = spec
    const tex = await this.assetCache.loadTexture(
      Ws3dAssetCache.wildlifeKey(kind),
      `assets/hd2d/wildlife/${fileName}`,
      { srgb: true, fallbackColorHex: 0xd8c89c },
    )
    if (this.disposed) return

    const geo = new THREE.PlaneGeometry(widthM, heightM)
    const mat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.48, side: THREE.DoubleSide, roughness: 0.9 })
    this.disposables.push(geo, mat)

    for (let i = 0; i < count; i += 1) {
      const { wx: homeX, wz: homeZ } = pickDryHomePoint(this.bounds, this.safeSpawnXZ, this.elevation, rng, spanX, spanZ)
      const gY = this.elevation?.getGroundHeight(homeX, homeZ) ?? 0
      const mesh = new THREE.Mesh(geo, mat)
      mesh.position.set(homeX, gY + heightM * 0.5 - 0.04, homeZ)
      mesh.castShadow = true
      mesh.receiveShadow = true
      markNonInteractive(mesh)
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat)
      shadow.position.set(homeX, gY + 0.015, homeZ)
      markNonInteractive(shadow)
      this.root.add(mesh, shadow)
      this.animals.push({
        kind,
        mesh, shadow, homeX, homeZ, heightM, phase: rng() * Math.PI * 2, posX: homeX, posZ: homeZ,
        targetX: homeX + (rng() - 0.5) * 3.5, targetZ: homeZ + (rng() - 0.5) * 3.0, pauseTimer: rng() * 2.5, facingLeft: rng() > 0.5,
      })
    }
  }

  public update(
    deltaSec: number,
    elapsedSec: number,
    dayNight: Ws3dDayNightState,
    camAwayXZ: THREE.Vector3,
    scheduleState?: EffectiveScheduleState,
  ): void {
    if (this.disposed) return
    const effective = scheduleState ?? resolveEffectiveScheduleState({ worldTimeOfDay01: dayNight.cycleProgress01 })
    const yawAngle = Math.atan2(-camAwayXZ.x, -camAwayXZ.z)
    this.stepCritters(elapsedSec, effective, yawAngle)
    const fireflyVisible = evaluateWildlifeKindSchedule('fireflies', effective)
    const fireflyNightFactor = fireflyVisible ? Math.max(dayNight.nightFactor, 0.72) : 0
    stepProceduralFireflyPool(this.fireflyPool, this.fireflyDummy, elapsedSec, fireflyNightFactor)
    this.stepAnimals(deltaSec, elapsedSec, effective, yawAngle)
  }

  private stepCritters(elapsedSec: number, scheduleState: EffectiveScheduleState, yawAngle: number): void {
    const forceDaylight = scheduleState.overrideMode === 'noon' || scheduleState.overrideMode === 'dawn'
    for (const c of this.critters) {
      const scheduledActive = evaluateWildlifeKindSchedule(c.kind, scheduleState)
      const isActive = c.kind === 'bat' ? (scheduledActive || (this.nocturnalBiome && !forceDaylight)) : scheduledActive
      c.mesh.visible = isActive
      if (!isActive) continue
      const prevX = c.mesh.position.x
      const traj = CRITTER_TRAJECTORY[c.kind] ?? CRITTER_TRAJECTORY.butterfly!
      const [px, py, pz] = traj(c.homeX, c.homeZ, elapsedSec * c.speed + c.phase)
      const baseY = c.kind === 'fish-school'
        ? (this.elevation?.waterSurfaceY ?? -0.22)
        : c.kind === 'frog' ? 0 : (this.elevation?.getGroundHeight(px, pz) ?? 0)
      c.mesh.position.set(px, baseY + py, pz)
      if (Math.abs(px - prevX) > 0.002) c.facingLeft = px < prevX
      c.mesh.rotation.set(c.kind === 'fish-school' ? -Math.PI / 2 : 0, c.kind === 'fish-school' ? 0 : yawAngle, 0)
      this.syncCritterSpriteFrame(c, elapsedSec)
    }
  }

  private syncCritterSpriteFrame(c: CritterRuntime, elapsedSec: number): void {
    const frame = Math.floor(elapsedSec * c.entry.fps + c.phase * 4) % c.entry.frameCount
    const col = frame % c.entry.cols
    const row = Math.floor(frame / c.entry.cols)
    const uScale = c.facingLeft ? -1 / c.entry.cols : 1 / c.entry.cols
    const uOffset = c.facingLeft ? (col + 1) / c.entry.cols : col / c.entry.cols
    if (frame !== c.lastFrame || c.texture.repeat.x !== uScale) {
      c.lastFrame = frame
      c.texture.repeat.set(uScale, 1 / c.entry.rows)
      c.texture.offset.set(uOffset, 1 - (row + 1) / c.entry.rows)
    }
  }

  private stepAnimals(
    deltaSec: number,
    elapsedSec: number,
    scheduleState: EffectiveScheduleState,
    yawAngle: number,
  ): void {
    for (const a of this.animals) {
      const isActive = evaluateWildlifeKindSchedule(a.kind, scheduleState)
      a.mesh.visible = isActive
      a.shadow.visible = isActive
      if (!isActive) continue
      const curY = this.elevation?.getGroundHeight(a.posX, a.posZ) ?? 0
      if (a.pauseTimer > 0) {
        a.pauseTimer -= deltaSec
        const peckBob = Math.max(0, Math.sin(elapsedSec * 4.5 + a.phase)) * 0.03
        a.mesh.position.y = curY + a.heightM * 0.5 - 0.04 - peckBob
        a.shadow.position.y = curY + 0.015
      } else {
        const dx = a.targetX - a.posX
        const dz = a.targetZ - a.posZ
        const dist = Math.hypot(dx, dz)
        if (dist <= 0.14) {
          a.pauseTimer = 1.6 + ((a.phase * 1.7) % 2.2)
          const candX = a.homeX + Math.cos(elapsedSec * 1.3 + a.phase) * 3.4
          const candZ = a.homeZ + Math.sin(elapsedSec * 1.1 + a.phase) * 2.8
          const keepDry = !this.elevation || this.elevation.isDryAt(candX, candZ)
          a.targetX = keepDry ? candX : a.homeX
          a.targetZ = keepDry ? candZ : a.homeZ
        } else {
          const step = Math.min(dist, 1.35 * deltaSec)
          a.posX += (dx / dist) * step
          a.posZ += (dz / dist) * step
          a.facingLeft = dx < 0
          const nextY = this.elevation?.getGroundHeight(a.posX, a.posZ) ?? 0
          const hop = Math.abs(Math.sin(elapsedSec * 9.0 + a.phase)) * 0.12
          a.mesh.position.set(a.posX, nextY + a.heightM * 0.5 - 0.04 + hop, a.posZ)
          a.shadow.position.set(a.posX, nextY + 0.015, a.posZ)
        }
      }
      a.mesh.rotation.set(0, yawAngle, 0)
      a.mesh.scale.set(a.facingLeft ? -1 : 1, 1, 1)
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.root.parent?.remove(this.root)
    for (const d of this.disposables) d.dispose()
    this.disposables.length = 0
    this.critters.length = 0
    this.animals.length = 0
    this.fireflyPool = null
    this.fireflyClusterCount = 0
  }
}
