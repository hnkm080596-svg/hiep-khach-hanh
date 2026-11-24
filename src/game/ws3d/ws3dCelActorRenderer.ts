// GPU-shared 3D-to-2D live cel-pixel actor cache: discrete 8-dir snap, steady 30FPS sprite cadence, and instant gear swaps.

import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import { z } from 'zod'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { applyCelAnimeRigMaterials, type Ws3dCelMaterialSet } from './ws3dCelShader'
import {
  applyActorSkinSlotOverrideToRig,
  type Ws3dActorSkinSlotId,
  type Ws3dActorSkinSlotOverride,
} from './ws3dActorSkinSlots'
import {
  createSpriteCardRig,
  disposeObjectGpuResources,
  Ws3dSharedSpriteBaker,
  type Ws3dSpriteCardGrounding,
  type Ws3dSpriteCardRig,
} from './ws3dSpriteBaker'

export const WS3D_ACTORS_SCHEMA_VERSION = '1.0.0-ws3d-actors' as const
export type Ws3dActorPose = 'idle' | 'walk' | 'run' | 'attack' | 'hurt' | 'die' | 'rest' | 'talk'
const NEAR_FPS = 30
const MID_FPS = 18
const FAR_FPS = 10
const ONE_SHOT_CLIPS = new Set(['die', 'hurt'])
const NEAR_LOD_DIST_M = 18
const MID_LOD_DIST_M = 32
const SHADOW_CAST_DIST_M = 18
const NEUTRAL_BAKE_TINT = new THREE.Color(0xffffff)

const ws3dActorPackEntrySchema = z.object({
  file: z.string().min(1),
  heightM: z.number().positive(),
  radiusM: z.number().positive(),
  triCount: z.number().int().positive(),
  clips: z.array(z.string().min(1)).min(1).refine(
    (clips) => !clips.some((c) => (WUXIA_FORBIDDEN_POSES as readonly string[]).includes(c)),
    'Forbidden pose name in actor manifest clips',
  ),
  outlineThickness: z.number().positive(),
})

export const ws3dActorsManifestSchema = z.object({
  schemaVersion: z.literal(WS3D_ACTORS_SCHEMA_VERSION),
  packs: z.record(z.string(), ws3dActorPackEntrySchema),
})

export type Ws3dActorPackEntry = z.infer<typeof ws3dActorPackEntrySchema>
export type Ws3dActorsManifest = z.infer<typeof ws3dActorsManifestSchema>

export const COMPASS_TO_YAW_RAD: Readonly<Record<CompassDirection, number>> = {
  south: 0, 'south-east': Math.PI * 0.25, east: Math.PI * 0.5, 'north-east': Math.PI * 0.75,
  north: Math.PI, 'north-west': -Math.PI * 0.75, west: -Math.PI * 0.5, 'south-west': -Math.PI * 0.25,
}

export interface Ws3dCelActorCacheOptions {
  readonly baseUrl?: string
  readonly fetchFn?: typeof fetch
  readonly animeStepFps?: number
  readonly parseGlbFn?: (buffer: ArrayBuffer, url: string) => Promise<GLTF>
}

interface CachedActorTemplate {
  readonly entry: Ws3dActorPackEntry
  readonly scene: THREE.Object3D
  readonly animations: readonly THREE.AnimationClip[]
}

function normalizeBaseUrl(raw?: string): string {
  const val = (raw ?? '/').trim()
  return !val || val === '/' ? '/' : val.endsWith('/') ? val : `${val}/`
}

function normalizeActorAction(rawAction: string): string {
  const clean = rawAction.trim().toLowerCase()
  if (!clean) return 'idle'
  return (WUXIA_FORBIDDEN_POSES as readonly string[]).includes(clean) ? 'rest' : clean
}

function computeSpriteCadenceIntervalSec(distToHeroM: number, isHero: boolean, nearFps: number): number {
  if (isHero || distToHeroM < NEAR_LOD_DIST_M) return 1 / Math.max(1, nearFps)
  return distToHeroM < MID_LOD_DIST_M ? 1 / MID_FPS : 1 / FAR_FPS
}

export class Ws3dCelActorInstance {
  public readonly packId: string
  public readonly root = new THREE.Group()
  public readonly heightM: number
  public readonly radiusM: number

  private readonly modelPivot = new THREE.Group()
  private readonly clonedScene: THREE.Object3D
  private readonly materialSet: Ws3dCelMaterialSet
  private readonly cardRig: Ws3dSpriteCardRig
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<string, THREE.AnimationAction>()
  private readonly slotAttachments = new Map<Ws3dActorSkinSlotId, THREE.Object3D>()
  private readonly overriddenSkinSlots = new Set<Ws3dActorSkinSlotId>()
  private readonly nearCadenceFps: number
  private readonly onDispose?: () => void
  private activeActionName: string | null = null
  private activeAction: THREE.AnimationAction | null = null
  private lastDirection: CompassDirection | null = null
  private snappedYawRad = 0
  private cadenceAccumSec = 0
  private shadowCasting = false
  private mixerStepCount = 0
  private bakeCount = 0
  private dirtyForBake = true
  private disposed = false

  constructor(
    packId: string, entry: Ws3dActorPackEntry, clonedScene: THREE.Object3D,
    animations: readonly THREE.AnimationClip[], nearCadenceFps = NEAR_FPS, onDispose?: () => void,
  ) {
    this.packId = packId
    this.heightM = entry.heightM
    this.radiusM = entry.radiusM
    this.nearCadenceFps = nearCadenceFps > 0 ? nearCadenceFps : NEAR_FPS
    this.clonedScene = clonedScene
    this.onDispose = onDispose
    this.root.name = `Ws3dActor_${packId}`
    this.modelPivot.name = `Ws3dBakePivot_${packId}`
    this.modelPivot.add(clonedScene)
    this.materialSet = applyCelAnimeRigMaterials(clonedScene, entry.outlineThickness, {
      include3dOutline: false, include3dXray: false,
    })
    this.cardRig = createSpriteCardRig(packId, entry.heightM)
    this.root.add(this.cardRig.cardMesh, this.cardRig.xrayMesh)
    this.mixer = new THREE.AnimationMixer(clonedScene)
    for (const clip of animations) {
      const key = normalizeActorAction(clip.name)
      const act = this.mixer.clipAction(clip)
      if (ONE_SHOT_CLIPS.has(key)) { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true }
      else act.setLoop(THREE.LoopRepeat, Infinity)
      this.actions.set(key, act)
    }
    this.transitionAction('idle', true)
    this.mixer.update(0)
  }

  public setPose(
    action: Ws3dActorPose | string, direction: CompassDirection, dtSec: number, distToHeroM: number, isHero: boolean,
  ): void {
    if (this.disposed) return
    const clampedDt = Math.max(0, Math.min(0.25, dtSec))
    const actionChanged = this.transitionAction(normalizeActorAction(action), false)
    if (direction !== this.lastDirection) {
      this.lastDirection = direction
      this.snappedYawRad = COMPASS_TO_YAW_RAD[direction] ?? 0
      this.modelPivot.rotation.y = this.snappedYawRad
      this.dirtyForBake = true
    }
    const shouldCastShadow = isHero || distToHeroM < SHADOW_CAST_DIST_M
    if (shouldCastShadow !== this.shadowCasting) {
      this.shadowCasting = shouldCastShadow
      this.cardRig.setCastShadow(shouldCastShadow)
    }
    const stepInterval = computeSpriteCadenceIntervalSec(distToHeroM, isHero, this.nearCadenceFps)
    this.cadenceAccumSec += clampedDt
    if (actionChanged || this.cadenceAccumSec >= stepInterval - 1e-6) {
      const stepDt = this.cadenceAccumSec > 0 ? this.cadenceAccumSec : clampedDt
      this.cadenceAccumSec = 0
      this.mixer.update(stepDt)
      this.mixerStepCount += 1
      this.dirtyForBake = true
    }
  }

  public setPhaseOffset(offsetSec: number): void {
    if (this.disposed || !Number.isFinite(offsetSec) || offsetSec <= 0) return
    this.mixer.update(offsetSec)
    this.dirtyForBake = true
  }

  public attachGearMesh(boneName: string, obj: THREE.Object3D): boolean {
    if (this.disposed) return false
    const needle = boneName.trim().toLowerCase()
    let targetBone: THREE.Object3D | null = null
    this.clonedScene.traverse((node) => { if (!targetBone && node.name.toLowerCase().includes(needle)) targetBone = node })
    if (!targetBone) return false
    ;(targetBone as THREE.Object3D).add(obj)
    this.dirtyForBake = true
    return true
  }

  public setMaterialTint(color: THREE.ColorRepresentation): void {
    if (!this.disposed) { this.materialSet.setMaterialTint(color); this.dirtyForBake = true }
  }

  public setMaterialTexture(pattern: string | RegExp, texture: THREE.Texture): number {
    if (this.disposed) return 0
    const count = this.materialSet.setMaterialTexture(pattern, texture)
    if (count > 0) this.dirtyForBake = true
    return count
  }

  public applySkinSlotOverride(slotId: Ws3dActorSkinSlotId, override: Ws3dActorSkinSlotOverride): boolean {
    if (this.disposed) return false
    const changed = applyActorSkinSlotOverrideToRig(this.clonedScene, this.materialSet.celMaterials, this.slotAttachments, slotId, override)
    if (changed) { this.overriddenSkinSlots.add(slotId); this.dirtyForBake = true }
    return changed
  }

  public clearSkinSlotAttachment(slotId: Ws3dActorSkinSlotId): boolean {
    if (this.disposed) return false
    const prev = this.slotAttachments.get(slotId)
    if (!prev) return false
    prev.parent?.remove(prev); this.slotAttachments.delete(slotId); this.dirtyForBake = true
    return true
  }

  public setOccluded(occluded: boolean): void { if (!this.disposed) this.cardRig.setOccluded(occluded) }
  public setBillboardYaw(yawRad: number): void { if (!this.disposed) this.cardRig.setBillboardYaw(yawRad) }
  public setHitFlash(intensity01: number): void { if (!this.disposed) this.cardRig.setHitFlash(intensity01) }
  public setAliveOpacity(alive: boolean): void { if (!this.disposed) this.cardRig.setOpacity(alive ? 1 : 0.42) }
  public applyDayNight(nightFactor: number, tintColor: THREE.Color): void {
    if (this.disposed) return
    this.materialSet.applyDayNight(nightFactor, NEUTRAL_BAKE_TINT)
    this.cardRig.applyDayNight(nightFactor, tintColor)
  }

  public getActiveAction(): string { return this.activeActionName ?? 'idle' }
  public isCastingShadow(): boolean { return this.shadowCasting }
  public getMixerStepCount(): number { return this.mixerStepCount }
  public getBakeCount(): number { return this.bakeCount }
  public is2dCardActive(): boolean { return !this.disposed }
  public getSnappedYawRad(): number { return this.snappedYawRad }
  public isDirtyForBake(): boolean { return !this.disposed && this.dirtyForBake }
  public getSpriteCardGrounding(): Ws3dSpriteCardGrounding { return this.cardRig.grounding }
  public getActiveSkinSlotOverrides(): readonly Ws3dActorSkinSlotId[] { return [...this.overriddenSkinSlots] }

  public bakeIfDirty(baker: Ws3dSharedSpriteBaker, renderer: THREE.WebGLRenderer | null, nightFactor = 0): boolean {
    if (this.disposed || !this.dirtyForBake || !renderer) return false
    if (!baker.bake(renderer, this.cardRig, this.modelPivot, nightFactor)) return false
    this.dirtyForBake = false
    this.bakeCount += 1
    return true
  }

  private transitionAction(targetName: string, immediate: boolean): boolean {
    const resolved = this.actions.has(targetName)
      ? targetName
      : this.actions.has('idle') ? 'idle' : (this.actions.keys().next().value ?? null)
    if (!resolved || resolved === this.activeActionName) return false
    const nextAct = this.actions.get(resolved)
    if (!nextAct) return false
    const prevAct = this.activeAction
    nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play()
    if (prevAct && !immediate) {
      prevAct.crossFadeTo(nextAct, resolved === 'attack' || resolved === 'hurt' ? 0.06 : 0.12, false)
    } else if (prevAct) prevAct.stop()
    this.activeActionName = resolved
    this.activeAction = nextAct
    this.dirtyForBake = true
    return true
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.onDispose?.()
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.clonedScene)
    this.actions.clear()
    for (const att of this.slotAttachments.values()) att.parent?.remove(att)
    this.slotAttachments.clear()
    this.overriddenSkinSlots.clear()
    this.materialSet.dispose()
    this.cardRig.dispose()
    this.root.parent?.remove(this.root)
  }
}

export class Ws3dCelActorCache {
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly nearCadenceFps: number
  private readonly parseGlbFn: (buffer: ArrayBuffer, url: string) => Promise<GLTF>
  private readonly spriteBaker = new Ws3dSharedSpriteBaker()
  private manifestPromise: Promise<Ws3dActorsManifest | null> | null = null
  private readonly templates = new Map<string, CachedActorTemplate>()
  private readonly pendingTemplates = new Map<string, Promise<CachedActorTemplate | null>>()
  private readonly liveInstances = new Set<Ws3dCelActorInstance>()
  private disposed = false

  constructor(options: Ws3dCelActorCacheOptions = {}) {
    const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : '/'
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? envBase)
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    const reqFps = options.animeStepFps ?? NEAR_FPS
    this.nearCadenceFps = reqFps > 0 ? reqFps : NEAR_FPS
    this.parseGlbFn = options.parseGlbFn ?? Ws3dCelActorCache.defaultParseGlb
  }

  private static defaultParseGlb(buffer: ArrayBuffer, url: string): Promise<GLTF> {
    const loader = new GLTFLoader()
    return new Promise<GLTF>((resolve, reject) => loader.parse(buffer, url, resolve, reject))
  }

  public resolveUrl(relPath: string): string { return `${this.baseUrl}${relPath.replace(/^\/+/, '')}` }

  public loadManifest(): Promise<Ws3dActorsManifest | null> {
    if (this.disposed || !this.fetchFn) return Promise.resolve(null)
    if (this.manifestPromise) return this.manifestPromise
    const fetchFn = this.fetchFn
    this.manifestPromise = (async (): Promise<Ws3dActorsManifest | null> => {
      try {
        const res = await fetchFn(this.resolveUrl('assets/ws3d/actors/manifest.json'))
        if (!res.ok) return null
        const parsed = ws3dActorsManifestSchema.safeParse(await res.json())
        return parsed.success ? parsed.data : null
      } catch { return null }
    })()
    return this.manifestPromise
  }

  public async hasPack(packId: string): Promise<boolean> { return Boolean((await this.loadManifest())?.packs[packId]) }

  private async loadTemplate(packId: string, entry: Ws3dActorPackEntry): Promise<CachedActorTemplate | null> {
    if (this.disposed || !this.fetchFn) return null
    const existing = this.templates.get(packId) ?? this.pendingTemplates.get(packId)
    if (existing) return existing
    const fetchFn = this.fetchFn
    const glbUrl = this.resolveUrl(`assets/ws3d/actors/${entry.file}`)
    const promise = (async (): Promise<CachedActorTemplate | null> => {
      try {
        const res = await fetchFn(glbUrl)
        if (!res.ok) return null
        const buffer = await res.arrayBuffer()
        if (this.disposed || buffer.byteLength === 0) return null
        const gltf = await this.parseGlbFn(buffer, glbUrl)
        if (this.disposed || !gltf.scene) { if (gltf.scene) disposeObjectGpuResources(gltf.scene); return null }
        const tpl: CachedActorTemplate = { entry, scene: gltf.scene, animations: gltf.animations ?? [] }
        this.templates.set(packId, tpl)
        return tpl
      } catch { return null } finally { this.pendingTemplates.delete(packId) }
    })()
    this.pendingTemplates.set(packId, promise)
    return promise
  }

  public async loadActor(packId: string): Promise<Ws3dCelActorInstance | null> {
    if (this.disposed || !packId.trim()) return null
    const entry = (await this.loadManifest())?.packs[packId]
    if (!entry) return null
    const tpl = await this.loadTemplate(packId, entry)
    if (this.disposed || !tpl) return null
    let instance: Ws3dCelActorInstance | null = null
    instance = new Ws3dCelActorInstance(
      packId, tpl.entry, SkeletonUtils.clone(tpl.scene), tpl.animations, this.nearCadenceFps,
      () => { if (instance) this.liveInstances.delete(instance) },
    )
    this.liveInstances.add(instance)
    return instance
  }

  public bakeDirtyActors(renderer: THREE.WebGLRenderer | null, dayNight?: { readonly nightFactor: number }): number {
    if (this.disposed || !renderer) return 0
    const nf = dayNight?.nightFactor ?? 0
    let baked = 0
    for (const inst of this.liveInstances) if (inst.bakeIfDirty(this.spriteBaker, renderer, nf)) baked += 1
    return baked
  }

  public getCachedPackIds(): readonly string[] { return [...this.templates.keys()] }

  public releaseUnusedTemplates(keepPackIds: ReadonlySet<string>): number {
    if (this.disposed) return 0
    const livePacks = new Set<string>()
    for (const inst of this.liveInstances) livePacks.add(inst.packId)
    let released = 0
    for (const [packId, tpl] of this.templates.entries()) {
      if (livePacks.has(packId) || keepPackIds.has(packId)) continue
      disposeObjectGpuResources(tpl.scene)
      this.templates.delete(packId)
      released += 1
    }
    return released
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.liveInstances.clear()
    this.spriteBaker.dispose()
    for (const tpl of this.templates.values()) disposeObjectGpuResources(tpl.scene)
    this.templates.clear()
    this.pendingTemplates.clear()
    this.manifestPromise = null
  }
}
