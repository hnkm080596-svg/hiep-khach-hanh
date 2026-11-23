// Runtime Wuxia sprite pack loader supporting 128px NEAREST and 256px HiDPI LINEAR packs,
// composite-before-layers priority, canonical 'rest' pose, and 8-dir placeholder fallback.

import {
  COMPASS_DIRECTIONS,
  WUXIA_FORBIDDEN_POSES,
  WUXIA_HIDPI_CELL_SIZE,
  WUXIA_LEVEL_B_CELL_SIZE,
  WUXIA_LEVEL_B_FOOT_PIVOT,
  WUXIA_SPRITE_PACK_ID_PATTERN,
  isSafeRelativeAssetPath,
  resolveActionKey,
  resolveDirectionEntry,
  resolveSpriteDisplayScale,
  resolveSpriteFilterMode,
  resolveSpriteLayerSources,
  validateWuxiaSpritePackManifest,
  type CompassDirection,
  type WuxiaSpriteFilterMode,
  type WuxiaSpritePackManifest,
} from './wuxiaSpritePack'
import {
  PHASER_LINEAR_FILTER,
  PHASER_NEAREST_FILTER,
  applyTextureFilter,
  compositeLayerImagesToCanvas,
  ensurePlaceholderTextures,
  type SpriteHostAdapter,
} from './WuxiaSpritePlaceholder'

export { PHASER_LINEAR_FILTER, PHASER_NEAREST_FILTER, type SpriteHostAdapter }

export interface SpritePackLoaderOptions {
  readonly baseUrl?: string
  readonly fetchFn?: typeof fetch
  readonly loadImageFn?: (url: string) => Promise<HTMLImageElement>
  readonly placeholderTintHex?: number
  readonly skipManifestFetch?: boolean
}

export interface ResolvedPoseVisual {
  readonly isPlaceholder: boolean
  readonly textureKey: string | null
  readonly animKey: string | null
  readonly action: string
  readonly direction: CompassDirection
  readonly frameCount: number
  readonly fps: number
  readonly loop: boolean
  readonly cellSize: number
  readonly displayScale: number
  readonly filterMode: WuxiaSpriteFilterMode
  readonly footPivot: { readonly x: number; readonly y: number }
}

export interface LoadedWuxiaSpritePack {
  readonly packId: string
  readonly isPlaceholder: boolean
  readonly fallbackReason?: string
  readonly cellSize: number
  readonly displayScale: number
  readonly filterMode: WuxiaSpriteFilterMode
  readonly footPivot: { readonly x: number; readonly y: number }
  readonly manifest: WuxiaSpritePackManifest | null
  resolvePoseVisual(pose: string, direction: CompassDirection): ResolvedPoseVisual
}

export function normalizeWuxiaPoseName(pose: string): string {
  const trimmed = pose.trim()
  if ((WUXIA_FORBIDDEN_POSES as readonly string[]).includes(trimmed)) {
    return 'rest'
  }
  return trimmed.length > 0 ? trimmed : 'idle'
}

export function resolveEnforcedFootPivot(
  manifest: Pick<WuxiaSpritePackManifest, 'cellSize' | 'footPivot'>,
): { readonly x: number; readonly y: number } {
  if (manifest.cellSize === WUXIA_LEVEL_B_CELL_SIZE || manifest.cellSize === WUXIA_HIDPI_CELL_SIZE) {
    return { x: WUXIA_LEVEL_B_FOOT_PIVOT.x, y: WUXIA_LEVEL_B_FOOT_PIVOT.y }
  }
  return { x: manifest.footPivot.x, y: manifest.footPivot.y }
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
      else reject(new Error(`Loaded zero-dimension sprite sheet: ${url}`))
    }
    img.onerror = () => reject(new Error(`Failed to load sprite image: ${url}`))
    img.src = url
  })
}

function addFramesAndAnim(
  host: SpriteHostAdapter,
  texKey: string,
  animKey: string,
  frameCount: number,
  fps: number,
  loop: boolean,
): void {
  if (host.anims && !host.anims.exists(animKey)) {
    const frames: { key: string; frame: number }[] = []
    for (let i = 0; i < frameCount; i += 1) {
      frames.push({ key: texKey, frame: i })
    }
    host.anims.create({
      key: animKey,
      frames,
      frameRate: Math.max(1, fps),
      repeat: loop ? -1 : 0,
    })
  }
}

export class WuxiaSpritePackLoader {
  private readonly host: SpriteHostAdapter | undefined
  private readonly baseUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly loadImageFn: (url: string) => Promise<HTMLImageElement>
  private readonly placeholderTintHex: number
  private readonly skipManifestFetch: boolean
  private readonly cache = new Map<string, Promise<LoadedWuxiaSpritePack>>()

  constructor(host?: SpriteHostAdapter, options: SpritePackLoaderOptions = {}) {
    this.host = host
    this.baseUrl = (options.baseUrl ?? 'assets/sprites').replace(/\/+$/, '')
    this.fetchFn =
      options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.loadImageFn = options.loadImageFn ?? defaultLoadHtmlImage
    this.placeholderTintHex = options.placeholderTintHex ?? 0x4b7f6e
    this.skipManifestFetch = options.skipManifestFetch ?? false
  }

  public loadPack(
    packId: string,
    tintHexOverride?: number,
    optionsOverride?: { readonly skipManifestFetch?: boolean },
  ): Promise<LoadedWuxiaSpritePack> {
    if (!WUXIA_SPRITE_PACK_ID_PATTERN.test(packId)) {
      return Promise.resolve(
        this.createPlaceholderPack(
          packId,
          `Invalid packId '${packId}'`,
          tintHexOverride ?? this.placeholderTintHex,
        ),
      )
    }

    const existing = this.cache.get(packId)
    if (existing) return existing

    const skipFetch = optionsOverride?.skipManifestFetch ?? this.skipManifestFetch
    const task = this.loadPackInternal(
      packId,
      tintHexOverride ?? this.placeholderTintHex,
      skipFetch,
    )
    this.cache.set(packId, task)
    return task
  }

  public clearCache(): void {
    this.cache.clear()
  }

  private async loadPackInternal(
    packId: string,
    tintHex: number,
    skipFetch: boolean,
  ): Promise<LoadedWuxiaSpritePack> {
    if (skipFetch || !this.fetchFn) {
      return this.createPlaceholderPack(
        packId,
        skipFetch ? 'Manifest fetch disabled by caller' : 'fetch API unavailable',
        tintHex,
      )
    }

    const manifestUrl = `${this.baseUrl}/${packId}/manifest.json`
    let manifest: WuxiaSpritePackManifest
    try {
      const response = await this.fetchFn(manifestUrl)
      if (!response.ok) {
        return this.createPlaceholderPack(packId, `HTTP ${response.status} loading ${manifestUrl}`, tintHex)
      }
      const rawJson: unknown = await response.json()
      manifest = validateWuxiaSpritePackManifest(rawJson)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      return this.createPlaceholderPack(packId, `Manifest load failed: ${msg}`, tintHex)
    }

    const footPivot = resolveEnforcedFootPivot(manifest)
    const registered = await this.registerPackTextures(manifest, tintHex)
    if (registered.loadedKeys === 0) {
      return this.createPlaceholderPack(
        packId,
        registered.lastError ?? 'No directional sprite sheets could be loaded',
        tintHex,
      )
    }

    return this.createManifestPack(manifest, footPivot, registered.textureMap, registered.animMap)
  }

  private async registerPackTextures(
    manifest: WuxiaSpritePackManifest,
    tintHex: number,
  ): Promise<{
    readonly loadedKeys: number
    readonly lastError?: string
    readonly textureMap: Map<string, string>
    readonly animMap: Map<string, string>
  }> {
    const textureMap = new Map<string, string>()
    const animMap = new Map<string, string>()
    let loadedKeys = 0
    let lastError: string | undefined

    if (!this.host) {
      return { loadedKeys: 0, lastError: 'No Phaser texture host attached', textureMap, animMap }
    }

    const filterMode = resolveSpriteFilterMode(manifest)
    for (const [actionName, actionDef] of Object.entries(manifest.actions)) {
      for (const dir of COMPASS_DIRECTIONS) {
        const resolvedDir = resolveDirectionEntry(actionDef, dir)
        if (!resolvedDir) continue
        const sources = resolveSpriteLayerSources(resolvedDir.entry)
        if (sources.paths.length === 0 || !sources.paths.every(isSafeRelativeAssetPath)) continue

        const lookupKey = `${actionName}:${dir}`
        const texKey = `wuxia_sprite:${manifest.packId}:${actionName}:${resolvedDir.direction}`
        const animKey = `wuxia_anim:${manifest.packId}:${actionName}:${resolvedDir.direction}`

        try {
          if (!this.host.textures.exists(texKey)) {
            await this.registerSingleSheet(
              manifest.packId,
              texKey,
              sources.mode,
              sources.paths,
              manifest.cellSize,
              actionDef.frameCount,
              filterMode,
            )
          } else {
            applyTextureFilter(this.host.textures.get?.(texKey), filterMode)
          }
          addFramesAndAnim(this.host, texKey, animKey, actionDef.frameCount, actionDef.fps, actionDef.loop)
          textureMap.set(lookupKey, texKey)
          animMap.set(lookupKey, animKey)
          loadedKeys += 1
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err)
        }
      }
    }

    if (loadedKeys === 0) {
      ensurePlaceholderTextures(this.host, manifest.packId, tintHex)
    }

    return { loadedKeys, lastError, textureMap, animMap }
  }

  private async registerSingleSheet(
    packId: string,
    texKey: string,
    mode: 'composite' | 'layers',
    relPaths: readonly string[],
    cellSize: number,
    frameCount: number,
    filterMode: WuxiaSpriteFilterMode,
  ): Promise<void> {
    if (!this.host) return
    const urls = relPaths.map((p) => `${this.baseUrl}/${packId}/${p}`)

    if (mode === 'composite') {
      const firstUrl = urls[0]
      if (!firstUrl) throw new Error('Composite path list is empty')
      const img = await this.loadImageFn(firstUrl)
      if (this.host.textures.exists(texKey)) {
        applyTextureFilter(this.host.textures.get?.(texKey), filterMode)
        return
      }
      const tex = this.host.textures.addSpriteSheet?.(texKey, img, {
        frameWidth: cellSize,
        frameHeight: cellSize,
      })
      applyTextureFilter(tex, filterMode)
      return
    }

    const images = await Promise.all(urls.map((u) => this.loadImageFn(u)))
    if (this.host.textures.exists(texKey)) {
      applyTextureFilter(this.host.textures.get?.(texKey), filterMode)
      return
    }
    const canvas = compositeLayerImagesToCanvas(images, cellSize, frameCount)
    if (!canvas || !this.host.textures.addCanvas) {
      throw new Error('Cannot composite modular sprite layers without Canvas support')
    }
    const canvasTex = this.host.textures.addCanvas(texKey, canvas)
    for (let idx = 0; idx < frameCount; idx += 1) {
      canvasTex?.add?.(idx, 0, idx * cellSize, 0, cellSize, cellSize)
    }
    applyTextureFilter(canvasTex, filterMode)
  }

  private createManifestPack(
    manifest: WuxiaSpritePackManifest,
    footPivot: { readonly x: number; readonly y: number },
    textureMap: Map<string, string>,
    animMap: Map<string, string>,
  ): LoadedWuxiaSpritePack {
    const displayScale = resolveSpriteDisplayScale(manifest)
    const filterMode = resolveSpriteFilterMode(manifest)
    return {
      packId: manifest.packId,
      isPlaceholder: false,
      cellSize: manifest.cellSize,
      displayScale,
      filterMode,
      footPivot,
      manifest,
      resolvePoseVisual: (pose: string, direction: CompassDirection): ResolvedPoseVisual => {
        const normalizedPose = normalizeWuxiaPoseName(pose)
        const actionKey =
          resolveActionKey(manifest, [normalizedPose, 'idle', 'walk', 'rest']) ??
          manifest.defaultAction
        const actionDef = manifest.actions[actionKey]
        const lookupKey = `${actionKey}:${direction}`
        const texKey = textureMap.get(lookupKey) ?? null
        const animKey = animMap.get(lookupKey) ?? null
        return {
          isPlaceholder: texKey === null,
          textureKey: texKey,
          animKey,
          action: actionKey,
          direction,
          frameCount: actionDef?.frameCount ?? 1,
          fps: actionDef?.fps ?? 8,
          loop: actionDef?.loop ?? true,
          cellSize: manifest.cellSize,
          displayScale,
          filterMode,
          footPivot,
        }
      },
    }
  }

  private createPlaceholderPack(
    packId: string,
    fallbackReason: string,
    tintHex: number,
  ): LoadedWuxiaSpritePack {
    const texByDir = ensurePlaceholderTextures(this.host, packId, tintHex)
    return {
      packId,
      isPlaceholder: true,
      fallbackReason,
      cellSize: WUXIA_LEVEL_B_CELL_SIZE,
      displayScale: 1,
      filterMode: 'NEAREST',
      footPivot: { ...WUXIA_LEVEL_B_FOOT_PIVOT },
      manifest: null,
      resolvePoseVisual: (pose: string, direction: CompassDirection): ResolvedPoseVisual => {
        const normalizedPose = normalizeWuxiaPoseName(pose)
        return {
          isPlaceholder: true,
          textureKey: texByDir[direction] ?? null,
          animKey: null,
          action: normalizedPose,
          direction,
          frameCount: 1,
          fps: 6,
          loop: true,
          cellSize: WUXIA_LEVEL_B_CELL_SIZE,
          displayScale: 1,
          filterMode: 'NEAREST',
          footPivot: { ...WUXIA_LEVEL_B_FOOT_PIVOT },
        }
      },
    }
  }
}
