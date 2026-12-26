// GPU texture, decoupled Skin Slot, GLB buffer, and manifest cache for the clean WS 3D multi-tier engine.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import {
  hd2dFxManifestSchema,
  hd2dSpritePackSchema,
  ws3dSceneManifestSchema,
  type Hd2dFxEntryDef,
  type Hd2dFxManifest,
  type Hd2dSpritePackManifest,
  type Ws3dSceneManifest,
} from './ws3dSchema'

declare const __WS3D_ASSET_REV__: string | undefined

export interface Ws3dTextureOptions {
  readonly srgb?: boolean
  readonly repeat?: boolean
  readonly linearFilter?: boolean
  readonly fallbackColorHex?: number
  readonly cacheFallback?: boolean
  readonly preuploadOnLoad?: boolean
}

export interface Ws3dAssetCacheOptions {
  readonly baseUrl?: string
  readonly assetRev?: string
  readonly fetchFn?: typeof fetch
  readonly loadImageFn?: (url: string) => Promise<HTMLImageElement>
}

function normalizeBaseUrl(raw?: string): string {
  const val = (raw ?? '/').trim()
  if (!val || val === '/') return '/'
  return val.endsWith('/') ? val : `${val}/`
}

function getDefaultWs3dBaseUrl(): string {
  const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : '/'
  return normalizeBaseUrl(envBase)
}

function getDefaultWs3dAssetRev(): string {
  return typeof __WS3D_ASSET_REV__ === 'string' ? __WS3D_ASSET_REV__.trim() : ''
}

export function resolveWs3dAssetUrl(
  relPath: string,
  baseUrl = getDefaultWs3dBaseUrl(),
  assetRev = getDefaultWs3dAssetRev(),
): string {
  const normBase = normalizeBaseUrl(baseUrl)
  const clean = relPath.replace(/^\/+/, '')
  const url = `${normBase}${clean}`
  if (
    assetRev.length > 0 &&
    (clean.startsWith('assets/ws3d/') || clean.startsWith('assets/hd2d/') || clean.startsWith('assets/sprites/')) &&
    !clean.endsWith('/') &&
    !clean.includes('?')
  ) {
    return `${url}?v=${assetRev}`
  }
  return url
}

function loadHtmlImageDefault(url: string): Promise<HTMLImageElement> {
  if (typeof Image === 'undefined') {
    return Promise.reject(new Error('Image constructor unavailable in headless environment'))
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        if (typeof img.decode === 'function') { void img.decode().then(() => resolve(img), () => resolve(img)) }
        else resolve(img)
      } else {
        reject(new Error(`Zero-dimension image: ${url}`))
      }
    }
    img.onerror = () => reject(new Error(`Failed to load image: ${url}`))
    img.src = url
  })
}

function configurePixelTexture(tex: THREE.Texture, options: Ws3dTextureOptions): void {
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace
  const filter = options.linearFilter ? THREE.LinearFilter : THREE.NearestFilter
  tex.magFilter = filter
  tex.minFilter = filter
  tex.generateMipmaps = false
  const wrap = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapS = wrap
  tex.wrapT = wrap
}

function createFallbackTexture(options: Ws3dTextureOptions): THREE.DataTexture {
  const col = new THREE.Color(options.fallbackColorHex ?? 0x778866)
  const data = new Uint8Array([
    Math.round(col.r * 255),
    Math.round(col.g * 255),
    Math.round(col.b * 255),
    255,
  ])
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat)
  configurePixelTexture(tex, options)
  tex.needsUpdate = true
  return tex
}

export class Ws3dAssetCache {
  private readonly baseUrl: string
  private readonly assetRev: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly loadImageFn: (url: string) => Promise<HTMLImageElement>

  private readonly textures = new Map<string, THREE.Texture>()
  private readonly pendingTextures = new Map<string, Promise<THREE.Texture>>()
  private readonly gpuUploadQueue: THREE.Texture[] = []
  private readonly gpuUploadQueuedSet = new Set<THREE.Texture>()
  private readonly arrayBuffers = new Map<string, ArrayBuffer>()
  private readonly pendingArrayBuffers = new Map<string, Promise<ArrayBuffer | null>>()
  private arrayBufferCacheBytes = 0
  private static readonly MAX_ARRAY_BUFFER_CACHE_BYTES = 48 * 1024 * 1024
  private readonly ws3dSceneManifests = new Map<string, Promise<Ws3dSceneManifest | null>>()
  private readonly spriteManifests = new Map<string, Promise<Hd2dSpritePackManifest | null>>()
  private fxManifestPromise: Promise<Hd2dFxManifest | null> | null = null
  private loadActivityListener: ((completed: number, total: number) => void) | null = null
  private trackedTotal = 0
  private trackedCompleted = 0
  private disposed = false

  public setLoadActivityListener(fn: ((completed: number, total: number) => void) | null): void {
    this.loadActivityListener = fn
    this.trackedTotal = 0
    this.trackedCompleted = 0
  }

  private beginTrackedUnit(): () => void {
    if (!this.loadActivityListener) return () => undefined
    this.trackedTotal += 1
    this.loadActivityListener(this.trackedCompleted, this.trackedTotal)
    let done = false
    return () => {
      if (done) return
      done = true
      this.trackedCompleted += 1
      this.loadActivityListener?.(this.trackedCompleted, this.trackedTotal)
    }
  }

  constructor(options: Ws3dAssetCacheOptions = {}) {
    const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : '/'
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? envBase)
    this.assetRev =
      typeof options.assetRev === 'string'
        ? options.assetRev.trim()
        : typeof __WS3D_ASSET_REV__ === 'string'
          ? __WS3D_ASSET_REV__
          : ''
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.loadImageFn = options.loadImageFn ?? loadHtmlImageDefault
  }

  public static skinSlotKey(skinTheme: string, slotFile: string): string {
    return `ws3d:skin:${skinTheme}:${slotFile}`
  }

  public static zoneAssetKey(zoneSlug: string, assetKey: string): string {
    return `ws3d:zone:${zoneSlug}:${assetKey}`
  }

  public static sharedAssetKey(namespace: string, assetKey: string): string {
    return `ws3d:shared:${namespace}:${assetKey}`
  }

  public static spriteSheetKey(packId: string, action: string, dir: CompassDirection): string {
    return `wuxia_sprite:${packId}:${action}_${dir}`
  }

  public static fxSheetKey(fxId: string): string {
    return `pixelfx:${fxId}`
  }

  public static wildlifeKey(kind: string): string {
    return `hd2d:wildlife:${kind}`
  }

  public resolveUrl(relPath: string): string {
    return resolveWs3dAssetUrl(relPath, this.baseUrl, this.assetRev)
  }

  private shouldCacheArrayBuffer(relUrl: string): boolean {
    return relUrl.includes('proto_wutong/meshes/') || relUrl.includes('original_kits/')
  }

  private storeArrayBufferCache(relUrl: string, buffer: ArrayBuffer): void {
    if (buffer.byteLength > Ws3dAssetCache.MAX_ARRAY_BUFFER_CACHE_BYTES) return
    const existing = this.arrayBuffers.get(relUrl)
    if (existing) {
      this.arrayBufferCacheBytes -= existing.byteLength
      this.arrayBuffers.delete(relUrl)
    }
    while (
      this.arrayBufferCacheBytes + buffer.byteLength > Ws3dAssetCache.MAX_ARRAY_BUFFER_CACHE_BYTES
      && this.arrayBuffers.size > 0
    ) {
      const oldestKey = this.arrayBuffers.keys().next().value
      if (oldestKey === undefined) break
      const oldest = this.arrayBuffers.get(oldestKey)
      if (oldest) this.arrayBufferCacheBytes -= oldest.byteLength
      this.arrayBuffers.delete(oldestKey)
    }
    this.arrayBuffers.set(relUrl, buffer)
    this.arrayBufferCacheBytes += buffer.byteLength
  }

  public async fetchArrayBuffer(relUrl: string): Promise<ArrayBuffer | null> {
    if (this.disposed || !this.fetchFn) return null
    const cacheable = this.shouldCacheArrayBuffer(relUrl)
    if (cacheable) {
      const cached = this.arrayBuffers.get(relUrl)
      if (cached) {
        this.arrayBuffers.delete(relUrl)
        this.arrayBuffers.set(relUrl, cached)
        return cached.slice(0)
      }
      const inflight = this.pendingArrayBuffers.get(relUrl)
      if (inflight) {
        const res = await inflight
        return res ? res.slice(0) : null
      }
    }
    const finishTrack = this.beginTrackedUnit()
    const loadPromise = (async (): Promise<ArrayBuffer | null> => {
      try {
        const response = await this.fetchFn!(this.resolveUrl(relUrl))
        if (!response.ok) return null
        const buf = await response.arrayBuffer()
        if (cacheable && !this.disposed) this.storeArrayBufferCache(relUrl, buf)
        return buf
      } catch {
        return null
      } finally {
        if (cacheable) this.pendingArrayBuffers.delete(relUrl)
        finishTrack()
      }
    })()
    if (cacheable) this.pendingArrayBuffers.set(relUrl, loadPromise)
    const buf = await loadPromise
    return cacheable && buf ? buf.slice(0) : buf
  }

  public async fetchJson<T>(relUrl: string, parse: (raw: unknown) => T | null): Promise<T | null> {
    if (this.disposed || !this.fetchFn) return null
    try {
      const response = await this.fetchFn(this.resolveUrl(relUrl))
      if (!response.ok) return null
      const json: unknown = await response.json()
      return parse(json)
    } catch {
      return null
    }
  }

  public loadWs3dSceneManifest(zoneSlug: string): Promise<Ws3dSceneManifest | null> {
    const cached = this.ws3dSceneManifests.get(zoneSlug)
    if (cached) return cached
    const promise = this.fetchJson(`assets/ws3d/maps/${zoneSlug}/scene3d.json`, (raw) => {
      const parsed = ws3dSceneManifestSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    })
    this.ws3dSceneManifests.set(zoneSlug, promise)
    return promise
  }

  public loadFxManifest(): Promise<Hd2dFxManifest | null> {
    if (this.fxManifestPromise) return this.fxManifestPromise
    this.fxManifestPromise = this.fetchJson('assets/hd2d/fx/fx-manifest.json', (raw) => {
      const parsed = hd2dFxManifestSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    })
    return this.fxManifestPromise
  }

  private readonly spritePackBaseDirs = new Map<string, string>()

  public resolveSpritePackBaseDir(packId: string, filterMode?: string): string {
    return this.spritePackBaseDirs.get(packId) ?? (filterMode === 'LINEAR' ? 'assets/sprites' : 'assets/hd2d/sprites')
  }

  public loadSpritePackManifest(packId: string): Promise<Hd2dSpritePackManifest | null> {
    const cached = this.spriteManifests.get(packId)
    if (cached) return cached
    const promise = (async (): Promise<Hd2dSpritePackManifest | null> => {
      const primary = await this.fetchJson(`assets/sprites/${packId}/manifest.json`, (raw) => {
        const parsed = hd2dSpritePackSchema.safeParse(raw)
        return parsed.success ? parsed.data : null
      })
      if (primary) {
        this.spritePackBaseDirs.set(packId, 'assets/sprites')
        return primary
      }
      const hd2d = await this.fetchJson(`assets/hd2d/sprites/${packId}/manifest.json`, (raw) => {
        const parsed = hd2dSpritePackSchema.safeParse(raw)
        return parsed.success ? parsed.data : null
      })
      if (hd2d) this.spritePackBaseDirs.set(packId, 'assets/hd2d/sprites')
      return hd2d
    })()
    this.spriteManifests.set(packId, promise)
    return promise
  }

  public loadTexture(semanticKey: string, relUrl: string, options: Ws3dTextureOptions = {}): Promise<THREE.Texture> {
    const existing = this.textures.get(semanticKey)
    if (existing) return Promise.resolve(existing)
    const inflight = this.pendingTextures.get(semanticKey)
    if (inflight) return inflight

    const finishTexTrack = this.beginTrackedUnit()
    const promise = this.loadImageFn(this.resolveUrl(relUrl))
      .then((img) => {
        if (this.disposed) return createFallbackTexture(options)
        const tex = new THREE.Texture(img)
        configurePixelTexture(tex, options)
        tex.needsUpdate = true
        this.textures.set(semanticKey, tex)
        this.pendingTextures.delete(semanticKey)
        if (options.preuploadOnLoad) this.enqueueGpuTextureUpload(tex)
        finishTexTrack()
        return tex
      })
      .catch(() => {
        const fb = createFallbackTexture(options)
        if (!this.disposed && options.cacheFallback !== false) this.textures.set(semanticKey, fb)
        this.pendingTextures.delete(semanticKey)
        finishTexTrack()
        return fb
      })

    this.pendingTextures.set(semanticKey, promise)
    return promise
  }

  public loadSkinTexture(skinTheme: string, slotFile: string, options: Ws3dTextureOptions = {}): Promise<THREE.Texture> {
    return this.loadTexture(
      Ws3dAssetCache.skinSlotKey(skinTheme, slotFile),
      `assets/ws3d/skins/${skinTheme}/${slotFile}`,
      options,
    )
  }

  public loadFxTexture(entry: Hd2dFxEntryDef): Promise<THREE.Texture> {
    return this.loadTexture(Ws3dAssetCache.fxSheetKey(entry.id), `assets/hd2d/fx/${entry.sheet}`, {
      srgb: true,
      repeat: false,
      cacheFallback: false,
      preuploadOnLoad: true,
    })
  }

  public enqueueGpuTextureUpload(tex: THREE.Texture): void {
    if (this.disposed || tex instanceof THREE.DataTexture || this.gpuUploadQueuedSet.has(tex)) return
    this.gpuUploadQueuedSet.add(tex)
    this.gpuUploadQueue.push(tex)
  }

  public stepGpuTextureUploads(renderer: THREE.WebGLRenderer | null, maxUploadsPerFrame = 2): number {
    if (this.disposed || !renderer || typeof renderer.initTexture !== 'function' || this.gpuUploadQueue.length === 0) {
      return 0
    }
    const limit = Math.max(1, maxUploadsPerFrame)
    let uploaded = 0
    while (uploaded < limit && this.gpuUploadQueue.length > 0) {
      const tex = this.gpuUploadQueue.shift()!
      this.gpuUploadQueuedSet.delete(tex)
      const img = (tex as { readonly image?: unknown }).image
      if (!img) continue
      try {
        renderer.initTexture(tex)
      } catch {
        // Ignore headless mock renderers without GPU texture backing.
      }
      uploaded += 1
    }
    return uploaded
  }

  public loadWildlifeTexture(kind: string, sheetFile: string): Promise<THREE.Texture> {
    return this.loadTexture(Ws3dAssetCache.wildlifeKey(kind), `assets/hd2d/fx/${sheetFile}`, {
      srgb: true,
      repeat: false,
    })
  }

  public getTexture(semanticKey: string): THREE.Texture | null {
    return this.textures.get(semanticKey) ?? null
  }

  public getLoadedKeys(): readonly string[] {
    return [...this.textures.keys()]
  }

  public disposeZoneTextures(zoneSlug: string): number {
    return this.disposeByPrefix(`ws3d:zone:${zoneSlug}:`) + this.disposeByPrefix(`hd2d:${zoneSlug}:`)
  }

  public disposeByPrefix(prefix: string): number {
    let removed = 0
    for (const [key, tex] of this.textures.entries()) {
      if (!key.startsWith(prefix)) continue
      tex.dispose()
      this.textures.delete(key)
      removed += 1
    }
    return removed
  }

  public disposeAll(): void {
    this.disposed = true
    for (const tex of this.textures.values()) tex.dispose()
    this.textures.clear()
    this.pendingTextures.clear()
    this.gpuUploadQueue.length = 0
    this.gpuUploadQueuedSet.clear()
    this.arrayBuffers.clear()
    this.pendingArrayBuffers.clear()
    this.arrayBufferCacheBytes = 0
    this.ws3dSceneManifests.clear()
    this.spriteManifests.clear()
    this.fxManifestPromise = null
  }
}
