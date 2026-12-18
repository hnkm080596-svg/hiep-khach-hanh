// Coordinated startup preloader for Scene 01B Character Creation:
// warms the async Vue/Three.js chunk, web fonts, 2D creation art/thumbnails, and 3D hero rigs.

import type { Component } from 'vue'
import {
  FEMALE_HAIR_IDS, FEMALE_OUTFIT_IDS, MALE_HAIR_IDS, MALE_OUTFIT_IDS,
  type CharacterCreationHairId, type CharacterCreationOutfitId, type CharacterGender,
} from '@/core/character/CharacterCreationSystem'
import { wuxiaControlSvgUrl, wuxiaControlUrl, wuxiaRuntimeUrl, wuxiaSourceUrl } from '@/ui/wuxiaChrome'

export type CharacterCreationPreloadStageKey = 'authOpening.stages.creationArt' | 'authOpening.stages.creationActors'

export interface CharacterCreationPreloadProgress {
  readonly progress01: number
  readonly stageKey: CharacterCreationPreloadStageKey
}

export interface CharacterCreationPreloadResult {
  readonly chunkReady: boolean
  readonly decodedImageCount: number
  readonly totalImageCount: number
  readonly warmedFontCount: number
  readonly totalFontCount: number
  readonly actorsReady: boolean
  readonly gpuWarmed: boolean
}

export interface CharacterCreationPreloadDeps {
  readonly loadScreenChunk?: () => Promise<{ readonly default: Component }>
  readonly loadImage?: (url: string) => Promise<boolean>
  readonly loadFont?: (spec: string) => Promise<boolean>
  readonly loadPreview3d?: (options: {
    readonly onProgress?: (progress01: number) => void
    readonly skipGpuWarmup?: boolean
  }) => Promise<{ readonly loadedActorPacks: readonly string[]; readonly gpuWarmed: boolean }>
}

export interface CharacterCreationPreloadOptions {
  readonly onProgress?: (state: CharacterCreationPreloadProgress) => void
  readonly deps?: CharacterCreationPreloadDeps
}

export interface OpeningCurtainPreloadOptions {
  readonly curtainTask?: Promise<unknown>
  readonly authTasks: readonly (Promise<unknown> | undefined)[]
  readonly onUpdate: (progress01: number, stageKey: string) => void
  readonly signal?: AbortSignal
  readonly skipCreationPreload?: boolean
  readonly preloadCreation?: (onProgress: (state: CharacterCreationPreloadProgress) => void) => Promise<unknown>
}

type CharacterCreationModule = typeof import('@/components/onboarding/CharacterCreationScreen.vue')
type Preview3dPreloadModule = typeof import('@/game/ws3d/ws3dCharacterPreviewPreload')

const CORE_CREATION_IMAGE_URLS: readonly string[] = [
  wuxiaSourceUrl('shared-paper-page-v1'),
  wuxiaControlUrl('trial-creation-panel-v2'),
  '/assets/ui/creation-v4/art/bg_card_active_shan_shui.jpg',
  '/assets/ui/creation-v4/art/bg_card_inactive_ink_wash.jpg',
  '/assets/ui/creation-v4/art/bagua_jade_astrolabe.jpg',
  '/assets/ui/creation-v4/art/coin_bronze.png',
  '/assets/ui/creation-v4/art/seal_red.png',
  wuxiaControlSvgUrl('btn9-secondary'),
  wuxiaControlSvgUrl('btn9-primary'),
  wuxiaControlSvgUrl('btn9-pressed'),
  wuxiaControlSvgUrl('btn9-danger'),
  wuxiaRuntimeUrl('cloud-ornament@2x'),
]

const CHARACTER_CREATION_FONT_SPECS: readonly string[] = [
  '400 16px "UTM OngDoGia"', '400 16px "PC Paper Serif"', '700 16px "PC Paper Serif"',
]

const CHUNK_WEIGHT = 0.15
const FONTS_WEIGHT = 0.05
const IMAGES_WEIGHT = 0.3
const ACTORS_WEIGHT = 0.5
const IMAGE_DECODE_CONCURRENCY = 6
const CURTAIN_PRIORITY_CAP_MS = 1200
const FONT_WARM_TIMEOUT_MS = 3500

let screenModulePromise: Promise<CharacterCreationModule> | null = null
let resolvedScreenComponent: Component | null = null
let loadedPreview3dModule: Preview3dPreloadModule | null = null
let activePreloadPromise: Promise<CharacterCreationPreloadResult> | null = null
let activePreloadGen = -1
let lastCompletedResult: CharacterCreationPreloadResult | null = null
let resourcesReleased = false
let releaseGeneration = 0

const decodedImages = new Map<string, HTMLImageElement>()
const pendingImages = new Map<string, Promise<boolean>>()
const warmedFonts = new Set<string>()
const pendingFonts = new Map<string, Promise<boolean>>()
const stalledFonts = new Set<string>()
const cancelPendingFontWaits = new Set<() => void>()
const progressListeners = new Set<(state: CharacterCreationPreloadProgress) => void>()

function resolveWardrobeThumbUrl(folder: 'hair' | 'outfits', gender: CharacterGender, id: CharacterCreationHairId | CharacterCreationOutfitId): string {
  return `/assets/ui/creation-v4/${folder}/${id === 'default' ? `default_${gender}.png` : `${id}.png`}`
}

// Only legacy creation-v4 2D thumbnails exist on disk; newly packed 3D-only Origin hairs have no 2D swatch PNG.
const CREATION_V4_HAIR_THUMB_IDS: ReadonlySet<string> = new Set([
  'default', 'hair_bb033', 'hair_ba007', 'hair_ba010', 'hair_da001', 'hair_da004', 'hair_db016',
])
const CREATION_V4_OUTFIT_THUMB_IDS: ReadonlySet<string> = new Set([
  'default', 'outfit_ba001', 'outfit_ba004', 'outfit_ba005', 'outfit_ba006', 'outfit_ba007', 'outfit_ba010',
  'outfit_ba018', 'outfit_ba020', 'outfit_bb033', 'outfit_da001', 'outfit_da002', 'outfit_da004', 'outfit_da005',
  'outfit_da011', 'outfit_db005', 'outfit_db016', 'outfit_db018', 'outfit_dd005',
])

export function listCharacterCreationImageUrls(): readonly string[] {
  const ordered = new Set<string>(CORE_CREATION_IMAGE_URLS)
  for (const h of MALE_HAIR_IDS) if (CREATION_V4_HAIR_THUMB_IDS.has(h)) ordered.add(resolveWardrobeThumbUrl('hair', 'male', h))
  for (const o of MALE_OUTFIT_IDS) if (CREATION_V4_OUTFIT_THUMB_IDS.has(o)) ordered.add(resolveWardrobeThumbUrl('outfits', 'male', o))
  for (const h of FEMALE_HAIR_IDS) if (CREATION_V4_HAIR_THUMB_IDS.has(h)) ordered.add(resolveWardrobeThumbUrl('hair', 'female', h))
  for (const o of FEMALE_OUTFIT_IDS) if (CREATION_V4_OUTFIT_THUMB_IDS.has(o)) ordered.add(resolveWardrobeThumbUrl('outfits', 'female', o))
  return [...ordered]
}

export function listCharacterCreationFontSpecs(): readonly string[] { return [...CHARACTER_CREATION_FONT_SPECS] }

export function loadCharacterCreationScreenModule(): Promise<CharacterCreationModule> {
  if (!screenModulePromise) {
    screenModulePromise = import('@/components/onboarding/CharacterCreationScreen.vue').then(
      (mod) => { resolvedScreenComponent = mod.default; return mod },
      (err: unknown) => { screenModulePromise = null; throw err },
    )
  }
  return screenModulePromise
}

export function getLoadedCharacterCreationScreen(): Component | null { return resolvedScreenComponent }

function decodeBrowserImage(url: string, startGen: number): Promise<boolean> {
  if (decodedImages.has(url)) return Promise.resolve(true)
  const existing = pendingImages.get(url)
  if (existing) return existing
  if (typeof Image === 'undefined') return Promise.resolve(false)

  const promise = new Promise<boolean>((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    let settled = false
    const finish = (ok: boolean): void => {
      if (settled) return
      settled = true
      if (pendingImages.get(url) === promise) pendingImages.delete(url)
      if (ok && startGen === releaseGeneration && !resourcesReleased) decodedImages.set(url, img)
      resolve(ok)
    }
    const decodeAndFinish = (fallbackOk: boolean): void => {
      if (typeof img.decode === 'function') void img.decode().then(() => finish(true), () => finish(fallbackOk))
      else finish(fallbackOk)
    }
    img.onload = () => decodeAndFinish(img.naturalWidth > 0)
    img.onerror = () => finish(false)
    img.src = url
    if (img.complete && img.naturalWidth > 0) decodeAndFinish(true)
  })
  pendingImages.set(url, promise)
  return promise
}

const hasBrowserFontLoader = (): boolean => typeof document !== 'undefined' && typeof document.fonts?.load === 'function'

const isLoadedFontFaceList = (faces: unknown): boolean =>
  Array.isArray(faces) && faces.length > 0 && faces.every((face) => (face as { readonly status?: unknown } | null)?.status === 'loaded')

function isCompletePreloadResult(result: CharacterCreationPreloadResult): boolean {
  const fontsOk = !hasBrowserFontLoader() || result.warmedFontCount >= result.totalFontCount
  const imagesOk = typeof Image === 'undefined' || result.decodedImageCount >= result.totalImageCount
  return result.chunkReady && result.actorsReady && fontsOk && imagesOk
}

function clearPendingFontWaits(): void {
  for (const cancel of [...cancelPendingFontWaits]) cancel()
  pendingFonts.clear(); stalledFonts.clear()
}

function warmBrowserFont(spec: string, startGen: number): Promise<boolean> {
  if (warmedFonts.has(spec)) return Promise.resolve(true)
  const existing = pendingFonts.get(spec)
  if (existing) return existing
  if (stalledFonts.has(spec) || !hasBrowserFontLoader()) return Promise.resolve(false)

  const fontSet = document.fonts
  let settled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let resolveWait!: (ok: boolean) => void
  const onCancel = (): void => resolveWait(false)
  const waitPromise = new Promise<boolean>((resolve) => {
    resolveWait = (ok: boolean): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) { clearTimeout(timer); timer = undefined }
      cancelPendingFontWaits.delete(onCancel)
      if (pendingFonts.get(spec) === waitPromise) pendingFonts.delete(spec)
      resolve(ok)
    }
  })
  cancelPendingFontWaits.add(onCancel)
  timer = setTimeout(() => {
    if (startGen === releaseGeneration) stalledFonts.add(spec)
    resolveWait(false)
  }, FONT_WARM_TIMEOUT_MS)

  void Promise.resolve()
    .then(() => (startGen === releaseGeneration ? fontSet.load(spec) : []))
    .then(isLoadedFontFaceList, () => false)
    .then((ok) => {
      if (startGen === releaseGeneration) {
        stalledFonts.delete(spec)
        if (ok) warmedFonts.add(spec)
      }
      resolveWait(ok)
    })
  pendingFonts.set(spec, waitPromise)
  return waitPromise
}

async function runWithConcurrency<T>(items: readonly T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) { const idx = cursor; cursor += 1; await worker(items[idx]!) }
  })
  await Promise.all(runners)
}

async function runDefaultPreview3dPreload(
  startGen: number,
  onProgress: (progress01: number) => void,
): Promise<{ readonly loadedActorPacks: readonly string[]; readonly gpuWarmed: boolean }> {
  const mod = loadedPreview3dModule ?? (await import('@/game/ws3d/ws3dCharacterPreviewPreload'))
  loadedPreview3dModule = mod
  const result = await mod.preloadCharacterPreview3dAssets({ onProgress, skipGpuWarmup: startGen !== releaseGeneration })
  if (startGen !== releaseGeneration) {
    mod.releaseCharacterCreationPreviewGpu()
    return { loadedActorPacks: result.loadedActorPacks, gpuWarmed: false }
  }
  return result
}

async function executePreload(
  startGen: number,
  notify: (state: CharacterCreationPreloadProgress) => void,
  deps?: CharacterCreationPreloadDeps,
): Promise<CharacterCreationPreloadResult> {
  const urls = listCharacterCreationImageUrls()
  const fontSpecs = listCharacterCreationFontSpecs()
  let chunkRatio = 0; let fontsRatio = 0; let imagesRatio = 0; let actorsRatio = 0; let lastEmitted = 0
  let chunkReady = false; let warmedFontCount = 0; let decodedCount = 0; let actorsReady = false; let gpuWarmed = false

  const report = (): void => {
    const raw = chunkRatio * CHUNK_WEIGHT + fontsRatio * FONTS_WEIGHT + imagesRatio * IMAGES_WEIGHT + actorsRatio * ACTORS_WEIGHT
    lastEmitted = Math.max(lastEmitted, Math.min(1, raw))
    const stageKey: CharacterCreationPreloadStageKey =
      imagesRatio >= 0.85 || (actorsRatio > 0 && actorsRatio < 1)
        ? 'authOpening.stages.creationActors'
        : 'authOpening.stages.creationArt'
    notify({ progress01: lastEmitted, stageKey })
  }

  const chunkTask = (async () => {
    try {
      const mod = await (deps?.loadScreenChunk ?? loadCharacterCreationScreenModule)()
      if (mod?.default) { resolvedScreenComponent = mod.default; chunkReady = true }
    } catch { chunkReady = false }
    finally { chunkRatio = 1; report() }
  })()

  const fontsTask = (async () => {
    if (fontSpecs.length === 0) { fontsRatio = 1; report(); return }
    let settled = 0
    const loader = deps?.loadFont ?? ((spec: string) => warmBrowserFont(spec, startGen))
    await Promise.all(fontSpecs.map(async (spec) => {
      try { if (await loader(spec)) warmedFontCount += 1 } catch { /* fallback to CSS font-display swap */ }
      finally { settled += 1; fontsRatio = settled / fontSpecs.length; report() }
    }))
  })()

  const imagesTask = (async () => {
    if (urls.length === 0) { imagesRatio = 1; report(); return }
    let settled = 0
    const loader = deps?.loadImage ?? ((url: string) => decodeBrowserImage(url, startGen))
    await runWithConcurrency(urls, IMAGE_DECODE_CONCURRENCY, async (url) => {
      try { if (await loader(url)) decodedCount += 1 } catch { /* fallback to DOM image fetch */ }
      finally { settled += 1; imagesRatio = settled / urls.length; report() }
    })
  })()

  const actorsTask = (async () => {
    try {
      const onActorProgress = (p: number): void => { actorsRatio = Math.max(actorsRatio, Math.min(1, p)); report() }
      const res = deps?.loadPreview3d
        ? await deps.loadPreview3d({ onProgress: onActorProgress, skipGpuWarmup: startGen !== releaseGeneration })
        : await runDefaultPreview3dPreload(startGen, onActorProgress)
      actorsReady = res.loadedActorPacks.length > 0
      gpuWarmed = res.gpuWarmed
    } catch { actorsReady = false; gpuWarmed = false }
    finally { actorsRatio = 1; report() }
  })()

  await Promise.all([chunkTask, fontsTask, imagesTask, actorsTask])
  return { chunkReady, decodedImageCount: decodedCount, totalImageCount: urls.length, warmedFontCount, totalFontCount: fontSpecs.length, actorsReady, gpuWarmed }
}

export async function preloadCharacterCreation(options: CharacterCreationPreloadOptions = {}): Promise<CharacterCreationPreloadResult> {
  if (options.deps) return executePreload(releaseGeneration, (state) => options.onProgress?.(state), options.deps)
  if (options.onProgress) progressListeners.add(options.onProgress)

  if (activePreloadPromise && activePreloadGen === releaseGeneration) {
    try { return await activePreloadPromise }
    finally { if (options.onProgress) progressListeners.delete(options.onProgress) }
  }
  if (lastCompletedResult && !resourcesReleased) {
    options.onProgress?.({ progress01: 1, stageKey: 'authOpening.stages.creationActors' })
    if (options.onProgress) progressListeners.delete(options.onProgress)
    return lastCompletedResult
  }

  resourcesReleased = false
  const startGen = releaseGeneration
  const promise = executePreload(startGen, (state) => { for (const listener of progressListeners) listener(state) })
  activePreloadPromise = promise
  activePreloadGen = startGen
  try {
    const result = await promise
    if (startGen === releaseGeneration && isCompletePreloadResult(result)) lastCompletedResult = result
    return result
  } finally {
    if (activePreloadPromise === promise) { activePreloadPromise = null; activePreloadGen = -1 }
    if (options.onProgress) progressListeners.delete(options.onProgress)
  }
}

async function waitWithSoftCap(task: Promise<unknown> | undefined, capMs: number): Promise<void> {
  if (!task) return
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      task.then(() => undefined, () => undefined),
      new Promise<void>((resolve) => { timer = setTimeout(resolve, capMs) }),
    ])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

export async function runOpeningCurtainPreload(options: OpeningCurtainPreloadOptions): Promise<void> {
  const skipCreation = Boolean(options.skipCreationPreload)
  const allAuthTasks = options.curtainTask ? [options.curtainTask, ...options.authTasks] : [...options.authTasks]
  const totalAuth = Math.max(1, allAuthTasks.length)
  let authDone = 0
  let creationRatio = 0
  let creationStage: CharacterCreationPreloadStageKey = 'authOpening.stages.creationArt'

  const emit = (): void => {
    if (options.signal?.aborted) return
    const authRatio = Math.min(1, authDone / totalAuth)
    const blended = skipCreation
      ? Math.min(0.99, 0.08 + authRatio * 0.91)
      : Math.min(0.99, 0.08 + authRatio * 0.32 + creationRatio * 0.6)
    const stageKey = skipCreation || authDone < totalAuth ? 'authOpening.stages.opening' : creationStage
    options.onUpdate(blended, stageKey)
  }

  emit()
  const authSettled = allAuthTasks.map((task) => (task ?? Promise.resolve()).then(() => { authDone += 1; emit() }, () => { authDone += 1; emit() }))
  if (skipCreation) { await Promise.allSettled(authSettled); return }

  // Let the curtain's own cloud/crane assets settle first so 40 creation images do not starve them.
  await waitWithSoftCap(options.curtainTask, CURTAIN_PRIORITY_CAP_MS)
  if (options.signal?.aborted) return

  const runCreation = options.preloadCreation ?? ((onProgress: (state: CharacterCreationPreloadProgress) => void) => preloadCharacterCreation({ onProgress }))
  await Promise.allSettled([
    ...authSettled,
    runCreation(({ progress01, stageKey }) => {
      creationRatio = Math.max(creationRatio, Math.min(1, progress01))
      creationStage = stageKey
      emit()
    }),
  ])
}

export function releaseCharacterCreationPreloadResources(): void {
  releaseGeneration += 1
  resourcesReleased = true
  activePreloadPromise = null; activePreloadGen = -1; lastCompletedResult = null
  clearPendingFontWaits()
  decodedImages.clear(); pendingImages.clear()
  loadedPreview3dModule?.releaseCharacterCreationPreviewGpu()
}

export function resetCharacterCreationPreloadForTests(): void {
  releaseGeneration += 1
  resourcesReleased = false
  screenModulePromise = null; resolvedScreenComponent = null; loadedPreview3dModule = null
  activePreloadPromise = null; activePreloadGen = -1; lastCompletedResult = null
  clearPendingFontWaits()
  warmedFonts.clear(); decodedImages.clear(); pendingImages.clear(); progressListeners.clear()
}
