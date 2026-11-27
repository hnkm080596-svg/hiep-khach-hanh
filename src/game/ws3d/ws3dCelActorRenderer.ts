// Template, shared animation pack, and modular weapon GLB cache for direct 3D cel-anime actors.

import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js'
import {
  findRigHandRightSocket,
  sampleRigSwordTipLocalOffset,
  setRigWeaponSubmeshesVisible,
  WP2001A_SWORD_TIP_LOCAL_OFFSET,
} from './ws3dActorSkinSlots'
import { disposeObjectGpuResources } from './ws3dCelShader'
import {
  Ws3dCelActorInstance,
  ws3dActorsManifestSchema,
  type Ws3dActorPackEntry,
  type Ws3dActorsManifest,
} from './ws3dCelActorInstance'

export { sampleRigSwordTipLocalOffset, WP2001A_SWORD_TIP_LOCAL_OFFSET }
export {
  COMPASS_TO_YAW_RAD,
  WS3D_ACTORS_SCHEMA_VERSION,
  Ws3dCelActorInstance,
  ws3dActorsManifestSchema,
  type Ws3dActorPackEntry,
  type Ws3dActorPose,
  type Ws3dActorsManifest,
} from './ws3dCelActorInstance'

const DEFAULT_NEAR_FPS = 30

export interface Ws3dAfterimageActorHandle {
  readonly root: THREE.Group
  update(dtSec: number, opacity01: number): void
  dispose(): void
}

const AFTERIMAGE_NOOP_RAYCAST = (): void => undefined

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

export class Ws3dCelActorCache {
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly nearCadenceFps: number
  private readonly parseGlbFn: (buffer: ArrayBuffer, url: string) => Promise<GLTF>
  private manifestPromise: Promise<Ws3dActorsManifest | null> | null = null
  private readonly templates = new Map<string, CachedActorTemplate>()
  private readonly pendingTemplates = new Map<string, Promise<CachedActorTemplate | null>>()
  private readonly animPacks = new Map<string, readonly THREE.AnimationClip[]>()
  private readonly pendingAnimPacks = new Map<string, Promise<readonly THREE.AnimationClip[] | null>>()
  private readonly weaponTemplates = new Map<string, THREE.Object3D>()
  private readonly pendingWeapons = new Map<string, Promise<THREE.Object3D | null>>()
  private readonly liveInstances = new Set<Ws3dCelActorInstance>()
  private disposed = false

  constructor(options: Ws3dCelActorCacheOptions = {}) {
    const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : '/'
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? envBase)
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.nearCadenceFps = (options.animeStepFps ?? DEFAULT_NEAR_FPS) > 0 ? (options.animeStepFps ?? DEFAULT_NEAR_FPS) : DEFAULT_NEAR_FPS
    this.parseGlbFn = options.parseGlbFn ?? Ws3dCelActorCache.defaultParseGlb
  }

  private static defaultParseGlb(buffer: ArrayBuffer, url: string): Promise<GLTF> {
    const loader = new GLTFLoader()
    return new Promise<GLTF>((resolve, reject) => loader.parse(buffer, url, resolve, reject))
  }

  public resolveUrl(relPath: string): string {
    return `${this.baseUrl}${relPath.replace(/^\/+/, '')}`
  }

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
      } catch {
        return null
      }
    })()
    return this.manifestPromise
  }

  public async hasPack(packId: string): Promise<boolean> {
    return Boolean((await this.loadManifest())?.packs[packId])
  }

  private async fetchAndParseGlb(relPath: string): Promise<GLTF | null> {
    if (this.disposed || !this.fetchFn) return null
    const url = this.resolveUrl(relPath)
    try {
      const res = await this.fetchFn(url)
      if (!res.ok) return null
      const buffer = await res.arrayBuffer()
      if (this.disposed || buffer.byteLength === 0) return null
      return await this.parseGlbFn(buffer, url)
    } catch {
      return null
    }
  }

  private async loadTemplate(packId: string, entry: Ws3dActorPackEntry): Promise<CachedActorTemplate | null> {
    const existing = this.templates.get(packId) ?? this.pendingTemplates.get(packId)
    if (existing) return existing
    const promise = (async (): Promise<CachedActorTemplate | null> => {
      try {
        const gltf = await this.fetchAndParseGlb(`assets/ws3d/actors/${entry.file}`)
        if (this.disposed || !gltf?.scene) {
          if (gltf?.scene) disposeObjectGpuResources(gltf.scene)
          return null
        }
        const tpl: CachedActorTemplate = { entry, scene: gltf.scene, animations: gltf.animations ?? [] }
        this.templates.set(packId, tpl)
        return tpl
      } finally {
        this.pendingTemplates.delete(packId)
      }
    })()
    this.pendingTemplates.set(packId, promise)
    return promise
  }

  public async loadAnimPackClips(relPath: string): Promise<readonly THREE.AnimationClip[] | null> {
    if (this.disposed || !this.fetchFn || !relPath.trim()) return null
    const existing = this.animPacks.get(relPath) ?? this.pendingAnimPacks.get(relPath)
    if (existing) return existing
    const promise = (async (): Promise<readonly THREE.AnimationClip[] | null> => {
      try {
        const gltf = await this.fetchAndParseGlb(relPath)
        if (gltf?.scene) disposeObjectGpuResources(gltf.scene)
        if (this.disposed || !gltf?.animations?.length) return null
        this.animPacks.set(relPath, gltf.animations)
        return gltf.animations
      } finally {
        this.pendingAnimPacks.delete(relPath)
      }
    })()
    this.pendingAnimPacks.set(relPath, promise)
    return promise
  }

  public async loadWeaponInstance(weaponId: string, relPath: string): Promise<THREE.Object3D | null> {
    if (this.disposed || !this.fetchFn || !weaponId.trim() || !relPath.trim()) return null
    let tpl: THREE.Object3D | null = this.weaponTemplates.get(weaponId) ?? null
    if (!tpl) {
      let pending = this.pendingWeapons.get(weaponId)
      if (!pending) {
        pending = (async (): Promise<THREE.Object3D | null> => {
          try {
            const gltf = await this.fetchAndParseGlb(relPath)
            if (this.disposed || !gltf?.scene) {
              if (gltf?.scene) disposeObjectGpuResources(gltf.scene)
              return null
            }
            this.weaponTemplates.set(weaponId, gltf.scene)
            return gltf.scene
          } finally {
            this.pendingWeapons.delete(weaponId)
          }
        })()
        this.pendingWeapons.set(weaponId, pending)
      }
      tpl = await pending
    }
    if (this.disposed || !tpl) return null
    return SkeletonUtils.clone(tpl)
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

  public createTranslucentAfterimageClone(
    packId: string,
    weaponId: string | null,
    clipName: string,
    tintHex: number,
  ): Ws3dAfterimageActorHandle | null {
    if (this.disposed) return null
    const tpl = this.templates.get(packId)
    if (!tpl) return null
    const clone = SkeletonUtils.clone(tpl.scene)
    setRigWeaponSubmeshesVisible(clone, false)
    if (weaponId) {
      const wpTpl = this.weaponTemplates.get(weaponId)
      const socket = wpTpl ? findRigHandRightSocket(clone) : null
      if (wpTpl && socket) socket.add(SkeletonUtils.clone(wpTpl))
    }
    const ghostMats: THREE.MeshBasicMaterial[] = []
    const matByKey = new Map<string, THREE.MeshBasicMaterial>()
    const getOrCreateGhostMat = (rawMat: THREE.Material | THREE.Material[]): THREE.MeshBasicMaterial => {
      const src = Array.isArray(rawMat) ? rawMat[0] : rawMat
      const withMap = src as (THREE.Material & { map?: THREE.Texture | null; alphaTest?: number }) | undefined
      const map = withMap?.map instanceof THREE.Texture ? withMap.map : null
      const alphaTest = typeof withMap?.alphaTest === 'number' && Number.isFinite(withMap.alphaTest) ? withMap.alphaTest : 0
      const side = src?.side ?? THREE.FrontSide
      const key = `${map?.uuid ?? 'nomap'}|${alphaTest}|${side}`
      const existing = matByKey.get(key)
      if (existing) return existing
      const mat = new THREE.MeshBasicMaterial({
        map,
        color: tintHex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side,
        alphaTest,
        toneMapped: false,
      })
      matByKey.set(key, mat)
      ghostMats.push(mat)
      return mat
    }
    clone.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.material = getOrCreateGhostMat(node.material)
      node.castShadow = false
      node.receiveShadow = false
      node.frustumCulled = false
      node.renderOrder = 19
      node.raycast = AFTERIMAGE_NOOP_RAYCAST
    })
    const mixer = new THREE.AnimationMixer(clone)
    const needle = clipName.trim().toLowerCase()
    const allClips: THREE.AnimationClip[] = [...tpl.animations]
    for (const pack of this.animPacks.values()) allClips.push(...pack)
    const clip = allClips.find((c) => c.name.trim().toLowerCase() === needle) ?? allClips[0]
    if (clip) {
      const act = mixer.clipAction(clip)
      act.setLoop(THREE.LoopOnce, 1)
      act.clampWhenFinished = true
      act.reset().play()
      mixer.update(0)
    }
    const root = new THREE.Group()
    root.name = `WS3D_Afterimage_${packId}`
    root.add(clone)
    return {
      root,
      update(dtSec: number, opacity01: number): void {
        mixer.update(Math.max(0, dtSec))
        const clamped = Math.max(0, Math.min(1, opacity01))
        for (const m of ghostMats) m.opacity = clamped
        root.visible = clamped > 0.02
      },
      dispose(): void {
        mixer.stopAllAction()
        mixer.uncacheRoot(clone)
        for (const m of ghostMats) m.dispose()
        root.parent?.remove(root)
      },
    }
  }

  public getCachedPackIds(): readonly string[] {
    return [...this.templates.keys()]
  }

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
    for (const tpl of this.templates.values()) disposeObjectGpuResources(tpl.scene)
    for (const wp of this.weaponTemplates.values()) disposeObjectGpuResources(wp)
    this.templates.clear()
    this.pendingTemplates.clear()
    this.animPacks.clear()
    this.pendingAnimPacks.clear()
    this.weaponTemplates.clear()
    this.pendingWeapons.clear()
    this.manifestPromise = null
  }
}
