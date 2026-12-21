// Runtime loader for 1.0.0-wuxia-vfx flipbook manifests with headless/missing-pack fallback.

import { z } from 'zod'
import { isSafeRelativeAssetPath, WUXIA_SPRITE_PACK_ID_PATTERN } from './wuxiaSpritePack'
import { applyNearestFilter, type SpriteHostAdapter } from './WuxiaSpritePlaceholder'

const WUXIA_VFX_MANIFEST_SCHEMA_VERSION = '1.0.0-wuxia-vfx'

const vfxManifestSchema = z.object({
  schemaVersion: z.literal(WUXIA_VFX_MANIFEST_SCHEMA_VERSION),
  vfxId: z.string().min(1),
  sheet: z.string().min(1),
  frameWidth: z.number().int().positive(),
  frameHeight: z.number().int().positive(),
  frameCount: z.number().int().positive(),
  fps: z.number().positive(),
  loop: z.boolean().default(false),
  blendMode: z.enum(['ADD', 'NORMAL', 'SCREEN']).default('ADD'),
  sampling: z.enum(['NEAREST', 'LINEAR']).default('LINEAR'),
  anchor: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
    })
    .default({ x: 0.5, y: 0.5 }),
  groundSquashY: z.number().positive().default(1),
})

export interface LoadedWuxiaVfxPack {
  readonly vfxId: string
  readonly isFallback: boolean
  readonly fallbackReason?: string
  readonly textureKey: string | null
  readonly animKey: string | null
  readonly frameWidth: number
  readonly frameHeight: number
  readonly frameCount: number
  readonly fps: number
  readonly loop: boolean
  readonly blendMode: 'ADD' | 'NORMAL' | 'SCREEN'
  readonly sampling: 'NEAREST' | 'LINEAR'
  readonly anchor: { readonly x: number; readonly y: number }
  readonly groundSquashY: number
}

export interface VfxLoaderOptions {
  readonly baseUrl?: string
  readonly fetchFn?: typeof fetch
  readonly loadImageFn?: (url: string) => Promise<HTMLImageElement>
  readonly skipManifestFetch?: boolean
}

function defaultLoadHtmlImage(url: string): Promise<HTMLImageElement> {
  if (typeof Image === 'undefined') {
    return Promise.reject(new Error('Image constructor unavailable in headless environment'))
  }
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) resolve(img)
      else reject(new Error(`Loaded zero-dimension VFX sheet: ${url}`))
    }
    img.onerror = () => reject(new Error(`Failed to load VFX image: ${url}`))
    img.src = url
  })
}

function makeFallbackVfxPack(vfxId: string, fallbackReason: string): LoadedWuxiaVfxPack {
  return {
    vfxId,
    isFallback: true,
    fallbackReason,
    textureKey: null,
    animKey: null,
    frameWidth: 128,
    frameHeight: 128,
    frameCount: 12,
    fps: 20,
    loop: false,
    blendMode: 'ADD',
    sampling: 'LINEAR',
    anchor: { x: 0.5, y: 0.5 },
    groundSquashY: 1,
  }
}

export class WuxiaVfxFlipbookLoader {
  private readonly host: SpriteHostAdapter | undefined
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly loadImageFn: (url: string) => Promise<HTMLImageElement>
  private readonly skipManifestFetch: boolean
  private readonly cache = new Map<string, Promise<LoadedWuxiaVfxPack>>()

  constructor(host?: SpriteHostAdapter, options: VfxLoaderOptions = {}) {
    this.host = host
    this.baseUrl = (options.baseUrl ?? 'assets/vfx').replace(/\/+$/, '')
    this.fetchFn =
      options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.loadImageFn = options.loadImageFn ?? defaultLoadHtmlImage
    this.skipManifestFetch = options.skipManifestFetch ?? false
  }

  public loadVfxPack(
    vfxId: string,
    optionsOverride?: { readonly skipManifestFetch?: boolean },
  ): Promise<LoadedWuxiaVfxPack> {
    if (!WUXIA_SPRITE_PACK_ID_PATTERN.test(vfxId)) {
      return Promise.resolve(makeFallbackVfxPack(vfxId, `Invalid vfxId '${vfxId}'`))
    }
    const existing = this.cache.get(vfxId)
    if (existing) return existing
    const skipFetch = optionsOverride?.skipManifestFetch ?? this.skipManifestFetch
    const task = this.loadInternal(vfxId, skipFetch)
    this.cache.set(vfxId, task)
    return task
  }

  public clearCache(): void {
    this.cache.clear()
  }

  private async loadInternal(vfxId: string, skipFetch: boolean): Promise<LoadedWuxiaVfxPack> {
    if (skipFetch || !this.fetchFn) {
      return makeFallbackVfxPack(
        vfxId,
        skipFetch ? 'VFX fetch disabled by caller' : 'fetch API unavailable',
      )
    }

    const manifestOrError = await this.fetchAndParseManifest(vfxId)
    if ('fallback' in manifestOrError) {
      return manifestOrError.fallback
    }

    const parsedManifest = manifestOrError.manifest
    if (!isSafeRelativeAssetPath(parsedManifest.sheet)) {
      return makeFallbackVfxPack(vfxId, `Unsafe VFX sheet path '${parsedManifest.sheet}'`)
    }

    const texKey = `wuxia_vfx_${vfxId}`
    const animKey = `wuxia_vfx_anim_${vfxId}`
    const texFailure = await this.ensureVfxTextureLoaded(vfxId, texKey, parsedManifest)
    if (texFailure) return texFailure

    this.ensureVfxAnimationRegistered(texKey, animKey, parsedManifest)

    return {
      vfxId,
      isFallback: false,
      textureKey: texKey,
      animKey,
      frameWidth: parsedManifest.frameWidth,
      frameHeight: parsedManifest.frameHeight,
      frameCount: parsedManifest.frameCount,
      fps: parsedManifest.fps,
      loop: parsedManifest.loop,
      blendMode: parsedManifest.blendMode,
      sampling: parsedManifest.sampling,
      anchor: { ...parsedManifest.anchor },
      groundSquashY: parsedManifest.groundSquashY,
    }
  }

  private async fetchAndParseManifest(
    vfxId: string,
  ): Promise<
    | { readonly manifest: z.infer<typeof vfxManifestSchema> }
    | { readonly fallback: LoadedWuxiaVfxPack }
  > {
    const manifestUrl = `${this.baseUrl}/${vfxId}/${vfxId}.vfx.json`
    try {
      const response = await this.fetchFn!(manifestUrl)
      if (!response.ok) {
        return {
          fallback: makeFallbackVfxPack(vfxId, `HTTP ${response.status} loading ${manifestUrl}`),
        }
      }
      const raw: unknown = await response.json()
      const parsed = vfxManifestSchema.safeParse(raw)
      if (!parsed.success) {
        return {
          fallback: makeFallbackVfxPack(vfxId, `Invalid VFX manifest schema for ${vfxId}`),
        }
      }
      return { manifest: parsed.data }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return {
        fallback: makeFallbackVfxPack(vfxId, `VFX manifest load failed: ${msg}`),
      }
    }
  }

  private async ensureVfxTextureLoaded(
    vfxId: string,
    texKey: string,
    parsedManifest: z.infer<typeof vfxManifestSchema>,
  ): Promise<LoadedWuxiaVfxPack | null> {
    if (!this.host || this.host.textures.exists(texKey)) return null
    try {
      const img = await this.loadImageFn(`${this.baseUrl}/${vfxId}/${parsedManifest.sheet}`)
      const tex = this.host.textures.addSpriteSheet?.(texKey, img, {
        frameWidth: parsedManifest.frameWidth,
        frameHeight: parsedManifest.frameHeight,
      })
      if (!tex) {
        return makeFallbackVfxPack(vfxId, `Texture manager rejected VFX sheet ${texKey}`)
      }
      if (parsedManifest.sampling === 'NEAREST') {
        applyNearestFilter(tex)
      }
      return null
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return makeFallbackVfxPack(vfxId, `VFX sheet image failed: ${msg}`)
    }
  }

  private ensureVfxAnimationRegistered(
    texKey: string,
    animKey: string,
    parsedManifest: z.infer<typeof vfxManifestSchema>,
  ): void {
    if (!this.host?.anims || this.host.anims.exists(animKey)) return
    const frames: { key: string; frame: number }[] = []
    for (let i = 0; i < parsedManifest.frameCount; i += 1) {
      frames.push({ key: texKey, frame: i })
    }
    this.host.anims.create({
      key: animKey,
      frames,
      frameRate: Math.max(1, parsedManifest.fps),
      repeat: parsedManifest.loop ? -1 : 0,
    })
  }
}
