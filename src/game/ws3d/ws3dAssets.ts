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

export interface Ws3dTextureOptions {
  readonly srgb?: boolean
  readonly repeat?: boolean
  readonly linearFilter?: boolean
  readonly fallbackColorHex?: number
}

export interface Ws3dAssetCacheOptions {
  readonly baseUrl?: string
  readonly fetchFn?: typeof fetch
  readonly loadImageFn?: (url: string) => Promise<HTMLImageElement>
}

function normalizeBaseUrl(raw?: string): string {
  const val = (raw ?? '/').trim()
  if (!val || val === '/') return '/'
  return val.endsWith('/') ? val : `${val}/`
}

function loadHtmlImageDefault(url: string): Promise<HTMLImageElement> {
  if (typeof Image === 'undefined') {
    return Promise.reject(new Error('Image constructor unavailable in headless environment'))
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img)
      else reject(new Error(`Zero-dimension image: ${url}`))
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
  private readonly fetchFn: typeof fetch | undefined
  private readonly loadImageFn: (url: string) => Promise<HTMLImageElement>

  private readonly textures = new Map<string, THREE.Texture>()
  private readonly pendingTextures = new Map<string, Promise<THREE.Texture>>()
  private readonly ws3dSceneManifests = new Map<string, Promise<Ws3dSceneManifest | null>>()
  private readonly spriteManifests = new Map<string, Promise<Hd2dSpritePackManifest | null>>()
  private fxManifestPromise: Promise<Hd2dFxManifest | null> | null = null
  private disposed = false

  constructor(options: Ws3dAssetCacheOptions = {}) {
    const envBase = typeof import.meta !== 'undefined' ? import.meta.env?.BASE_URL : '/'
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? envBase)
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.loadImageFn = options.loadImageFn ?? loadHtmlImageDefault
  }

  public static skinSlotKey(skinTheme: string, slotFile: string): string {
    return `ws3d:skin:${skinTheme}:${slotFile}`
  }

  public static zoneAssetKey(zoneSlug: string, assetKey: string): string {
    return `ws3d:zone:${zoneSlug}:${assetKey}`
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
    return `${this.baseUrl}${relPath.replace(/^\/+/, '')}`
  }

  public async fetchArrayBuffer(relUrl: string): Promise<ArrayBuffer | null> {
    if (this.disposed || !this.fetchFn) return null
    try {
      const response = await this.fetchFn(this.resolveUrl(relUrl))
      if (!response.ok) return null
      return await response.arrayBuffer()
    } catch {
      return null
    }
  }

  private async fetchAndValidate<T>(relUrl: string, parse: (raw: unknown) => T | null): Promise<T | null> {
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
    const promise = this.fetchAndValidate(`assets/ws3d/maps/${zoneSlug}/scene3d.json`, (raw) => {
      const parsed = ws3dSceneManifestSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    })
    this.ws3dSceneManifests.set(zoneSlug, promise)
    return promise
  }

  public loadFxManifest(): Promise<Hd2dFxManifest | null> {
    if (this.fxManifestPromise) return this.fxManifestPromise
    this.fxManifestPromise = this.fetchAndValidate('assets/hd2d/fx/fx-manifest.json', (raw) => {
      const parsed = hd2dFxManifestSchema.safeParse(raw)
      return parsed.success ? parsed.data : null
    })
    return this.fxManifestPromise
  }

  public loadSpritePackManifest(packId: string): Promise<Hd2dSpritePackManifest | null> {
    const cached = this.spriteManifests.get(packId)
    if (cached) return cached
    const promise = (async (): Promise<Hd2dSpritePackManifest | null> => {
      const hd2d = await this.fetchAndValidate(`assets/hd2d/sprites/${packId}/manifest.json`, (raw) => {
        const parsed = hd2dSpritePackSchema.safeParse(raw)
        return parsed.success ? parsed.data : null
      })
      if (hd2d) return hd2d
      return this.fetchAndValidate(`assets/sprites/${packId}/manifest.json`, (raw) => {
        const parsed = hd2dSpritePackSchema.safeParse(raw)
        return parsed.success ? parsed.data : null
      })
    })()
    this.spriteManifests.set(packId, promise)
    return promise
  }

  public loadTexture(semanticKey: string, relUrl: string, options: Ws3dTextureOptions = {}): Promise<THREE.Texture> {
    const existing = this.textures.get(semanticKey)
    if (existing) return Promise.resolve(existing)
    const inflight = this.pendingTextures.get(semanticKey)
    if (inflight) return inflight

    const promise = this.loadImageFn(this.resolveUrl(relUrl))
      .then((img) => {
        if (this.disposed) return createFallbackTexture(options)
        const tex = new THREE.Texture(img)
        configurePixelTexture(tex, options)
        tex.needsUpdate = true
        this.textures.set(semanticKey, tex)
        this.pendingTextures.delete(semanticKey)
        return tex
      })
      .catch(() => {
        const fb = createFallbackTexture(options)
        if (!this.disposed) this.textures.set(semanticKey, fb)
        this.pendingTextures.delete(semanticKey)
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
    })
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
    this.ws3dSceneManifests.clear()
    this.spriteManifests.clear()
    this.fxManifestPromise = null
  }
}
