// Unit tests for Scene 01B Character Creation startup preloader:
// URL/font list completeness, parallel chunk/font/image/3D progress, document.fonts guards, and curtain blending.

import { defineComponent, h } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as preview3dPreload from '@/game/ws3d/ws3dCharacterPreviewPreload'
import {
  getLoadedCharacterCreationScreen,
  listCharacterCreationFontSpecs,
  listCharacterCreationImageUrls,
  preloadCharacterCreation,
  releaseCharacterCreationPreloadResources,
  resetCharacterCreationPreloadForTests,
  runOpeningCurtainPreload,
  type CharacterCreationPreloadProgress,
} from './characterCreationPreload'

const DummyCreation = defineComponent({
  name: 'DummyCreation',
  render: () => h('div'),
})

describe('presentation/assets: characterCreationPreload', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    resetCharacterCreationPreloadForTests()
  })

  it('lists all 40 deduplicated Character Creation image URLs in priority order', () => {
    const urls = listCharacterCreationImageUrls()
    expect(urls.length).toBe(40)
    expect(new Set(urls).size).toBe(urls.length)
    expect(urls[0]).toContain('shared-paper-page-v1.png')
    expect(urls).toContain('/assets/ui/wuxia-ui/controls/trial-creation-panel-v2.png')
    expect(urls).toContain('/assets/ui/creation-v4/art/bg_card_active_shan_shui.jpg')
    expect(urls).toContain('/assets/ui/creation-v4/hair/default_male.png')
    expect(urls).toContain('/assets/ui/creation-v4/hair/default_female.png')
    expect(urls).toContain('/assets/ui/creation-v4/outfits/outfit_ba006.png')
    expect(urls).toContain('/assets/ui/creation-v4/outfits/outfit_dd005.png')
  })

  it('lists Character Creation web font specs for UTM OngDoGia 400 and PC Paper Serif 400/700', () => {
    const specs = listCharacterCreationFontSpecs()
    expect(specs).toEqual([
      '400 16px "UTM OngDoGia"',
      '400 16px "PC Paper Serif"',
      '700 16px "PC Paper Serif"',
    ])
    expect(listCharacterCreationFontSpecs()).not.toBe(specs)
  })

  it('preloads chunk, web fonts, 2D art, and 3D actors in parallel with monotonic progress and caches resolved component', async () => {
    const events: CharacterCreationPreloadProgress[] = []
    let chunkCalls = 0
    const loadedUrls: string[] = []
    const loadedFonts: string[] = []

    const result = await preloadCharacterCreation({
      onProgress: (state) => events.push(state),
      deps: {
        loadScreenChunk: async () => {
          chunkCalls += 1
          return { default: DummyCreation }
        },
        loadFont: async (spec) => {
          loadedFonts.push(spec)
          return true
        },
        loadImage: async (url) => {
          loadedUrls.push(url)
          return true
        },
        loadPreview3d: async ({ onProgress }) => {
          onProgress?.(0.25)
          await Promise.resolve()
          onProgress?.(0.75)
          await Promise.resolve()
          onProgress?.(1)
          return { loadedActorPacks: ['vo_mon_nam_ba026', 'vo_mon_nu_dd001'], gpuWarmed: true }
        },
      },
    })

    expect(chunkCalls).toBe(1)
    expect(loadedUrls.length).toBe(40)
    expect(loadedFonts).toEqual(listCharacterCreationFontSpecs())
    expect(result).toEqual({
      chunkReady: true,
      decodedImageCount: 40,
      totalImageCount: 40,
      warmedFontCount: 3,
      totalFontCount: 3,
      actorsReady: true,
      gpuWarmed: true,
    })
    expect(getLoadedCharacterCreationScreen()).toBe(DummyCreation)
    expect(events.length).toBeGreaterThan(5)
    for (let i = 1; i < events.length; i += 1) {
      expect(events[i]!.progress01).toBeGreaterThanOrEqual(events[i - 1]!.progress01)
    }
    expect(events[events.length - 1]!.progress01).toBe(1)
    expect(events.some((e) => e.stageKey === 'authOpening.stages.creationActors')).toBe(true)
  })

  it('survives partial image, font, chunk, and 3D preload failures gracefully without rejecting', async () => {
    const events: CharacterCreationPreloadProgress[] = []
    let imgIdx = 0

    const result = await preloadCharacterCreation({
      onProgress: (state) => events.push(state),
      deps: {
        loadScreenChunk: async () => {
          throw new Error('chunk offline')
        },
        loadFont: async (spec) => {
          if (spec.includes('UTM OngDoGia')) throw new Error('font offline')
          return spec.startsWith('700 ')
        },
        loadImage: async () => {
          imgIdx += 1
          if (imgIdx % 4 === 0) throw new Error('decode failed')
          return imgIdx % 2 === 1
        },
        loadPreview3d: async () => {
          throw new Error('3d offline')
        },
      },
    })

    expect(result.chunkReady).toBe(false)
    expect(result.totalImageCount).toBe(40)
    expect(result.decodedImageCount).toBe(20)
    expect(result.totalFontCount).toBe(3)
    expect(result.warmedFontCount).toBe(1)
    expect(result.actorsReady).toBe(false)
    expect(result.gpuWarmed).toBe(false)
    expect(getLoadedCharacterCreationScreen()).toBeNull()
    expect(events[events.length - 1]!.progress01).toBe(1)
  })

  it('warms web fonts via feature-detected document.fonts.load with receiver binding, in-flight dedupe, and caching', async () => {
    const requestedSpecs: string[] = []
    const receivers: unknown[] = []
    let releaseDeferred!: () => void
    const deferred = new Promise<void>((resolve) => {
      releaseDeferred = resolve
    })
    const fakeFonts = {
      load(this: unknown, spec: string): Promise<Array<{ readonly status: string }>> {
        receivers.push(this)
        requestedSpecs.push(spec)
        return deferred.then(() => [{ status: 'loaded' }])
      },
    }
    vi.stubGlobal('document', { fonts: fakeFonts })

    const baseDeps = {
      loadScreenChunk: async () => ({ default: DummyCreation }),
      loadImage: async () => true,
      loadPreview3d: async () => ({ loadedActorPacks: ['vo_mon_nam_ba026'], gpuWarmed: true }),
    }

    const firstRun = preloadCharacterCreation({ deps: baseDeps })
    const secondRun = preloadCharacterCreation({ deps: baseDeps })
    await Promise.resolve()
    releaseDeferred()
    const [firstResult, secondResult] = await Promise.all([firstRun, secondRun])

    expect(requestedSpecs).toEqual(listCharacterCreationFontSpecs())
    expect(receivers.every((receiver) => receiver === fakeFonts)).toBe(true)
    expect(firstResult.warmedFontCount).toBe(3)
    expect(firstResult.totalFontCount).toBe(3)
    expect(secondResult.warmedFontCount).toBe(3)

    // Subsequent preload reuses the warmed font cache without calling document.fonts.load again.
    const thirdResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(thirdResult.warmedFontCount).toBe(3)
    expect(requestedSpecs.length).toBe(3)
  })

  it('handles missing document.fonts, synchronous throws, rejections, empty face lists, and retryable error faces', async () => {
    const baseDeps = {
      loadScreenChunk: async () => ({ default: DummyCreation }),
      loadImage: async () => true,
      loadPreview3d: async () => ({ loadedActorPacks: ['vo_mon_nam_ba026'], gpuWarmed: true }),
    }

    // 1. Node/SSR environment where global document is absent.
    const noDocResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(noDocResult.warmedFontCount).toBe(0)
    expect(noDocResult.totalFontCount).toBe(3)

    // 2. Document present without FontFaceSet or without fonts.load method.
    vi.stubGlobal('document', {})
    const noFontSetResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(noFontSetResult.warmedFontCount).toBe(0)

    vi.stubGlobal('document', { fonts: {} })
    const noLoadFnResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(noLoadFnResult.warmedFontCount).toBe(0)

    // 3. Synchronous throw, async rejection, and empty face list all fail safely without caching.
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          if (spec.includes('UTM OngDoGia')) throw new TypeError('sync font syntax error')
          if (spec.startsWith('400 ')) return Promise.reject(new Error('network 404'))
          return Promise.resolve([])
        },
      },
    })
    const events: CharacterCreationPreloadProgress[] = []
    const failedResult = await preloadCharacterCreation({
      onProgress: (state) => events.push(state),
      deps: baseDeps,
    })
    expect(failedResult.warmedFontCount).toBe(0)
    expect(failedResult.totalFontCount).toBe(3)
    expect(events[events.length - 1]!.progress01).toBe(1)

    // 4. Face with status "error" is not cached and succeeds on retry while already-loaded faces stay cached.
    let ongDoAttempts = 0
    const retrySpecs: string[] = []
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          retrySpecs.push(spec)
          if (spec.includes('UTM OngDoGia')) {
            ongDoAttempts += 1
            return Promise.resolve([{ status: ongDoAttempts === 1 ? 'error' : 'loaded' }])
          }
          return Promise.resolve([{ status: 'loaded' }])
        },
      },
    })
    const partialResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(partialResult.warmedFontCount).toBe(2)
    expect(retrySpecs.length).toBe(3)

    const retryResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(retryResult.warmedFontCount).toBe(3)
    expect(retrySpecs).toEqual([...listCharacterCreationFontSpecs(), '400 16px "UTM OngDoGia"'])
  })

  it('rejects non-loaded font face statuses and non-array load results without caching', async () => {
    const baseDeps = {
      loadScreenChunk: async () => ({ default: DummyCreation }),
      loadImage: async () => true,
      loadPreview3d: async () => ({ loadedActorPacks: ['vo_mon_nam_ba026'], gpuWarmed: true }),
    }
    const calls: string[] = []
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<unknown> {
          calls.push(spec)
          if (spec.includes('UTM OngDoGia')) return Promise.resolve([{ status: 'unloaded' }])
          if (spec.startsWith('400 ')) return Promise.resolve([{ status: 'loading' }])
          return Promise.resolve(undefined)
        },
      },
    })

    const badResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(badResult.warmedFontCount).toBe(0)
    expect(calls.length).toBe(3)

    // None of the three specs were cached, so a subsequent valid response warms all three.
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          calls.push(spec)
          return Promise.resolve([{ status: 'loaded' }])
        },
      },
    })
    const recovered = await preloadCharacterCreation({ deps: baseDeps })
    expect(recovered.warmedFontCount).toBe(3)
    expect(calls.length).toBe(6)
  })

  it('bounds stalled font loads with a soft timeout, skips duplicate stalled waits, promotes late loads, and cancels timers on release', async () => {
    vi.useFakeTimers()
    const baseDeps = {
      loadScreenChunk: async () => ({ default: DummyCreation }),
      loadImage: async () => true,
      loadPreview3d: async () => ({ loadedActorPacks: ['vo_mon_nam_ba026'], gpuWarmed: true }),
    }
    let resolveStalledOngDo!: (faces: Array<{ readonly status: string }>) => void
    const calls: string[] = []
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          calls.push(spec)
          if (spec.includes('UTM OngDoGia')) {
            return new Promise((resolve) => {
              resolveStalledOngDo = resolve
            })
          }
          return Promise.resolve([{ status: 'loaded' }])
        },
      },
    })

    const firstRun = preloadCharacterCreation({ deps: baseDeps })
    await vi.advanceTimersByTimeAsync(3500)
    const firstResult = await firstRun
    expect(firstResult.warmedFontCount).toBe(2)
    expect(firstResult.totalFontCount).toBe(3)
    expect(calls).toEqual(listCharacterCreationFontSpecs())

    // Repeat call while UTM OngDoGia is still stalled resolves immediately without re-waiting or re-calling load.
    const secondResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(secondResult.warmedFontCount).toBe(2)
    expect(calls.length).toBe(3)

    // Late successful resolution promotes UTM OngDoGia into the warmed cache for subsequent calls.
    resolveStalledOngDo([{ status: 'loaded' }])
    await vi.advanceTimersByTimeAsync(0)
    const thirdResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(thirdResult.warmedFontCount).toBe(3)
    expect(calls.length).toBe(3)

    // Releasing resources while a font wait is pending immediately settles the wait and leaves zero active timers.
    resetCharacterCreationPreloadForTests()
    const staleResolvers: Array<(faces: Array<{ readonly status: string }>) => void> = []
    vi.stubGlobal('document', {
      fonts: {
        load(): Promise<Array<{ readonly status: string }>> {
          return new Promise((resolve) => {
            staleResolvers.push(resolve)
          })
        },
      },
    })
    const pendingRun = preloadCharacterCreation({ deps: baseDeps })
    await Promise.resolve()
    await Promise.resolve()
    expect(staleResolvers.length).toBe(3)
    expect(vi.getTimerCount()).toBe(3)
    releaseCharacterCreationPreloadResources()
    const cancelledResult = await pendingRun
    expect(cancelledResult.warmedFontCount).toBe(0)
    expect(vi.getTimerCount()).toBe(0)

    // Stale cross-generation completions must not pollute the next generation's warmed font cache.
    for (const resolve of staleResolvers) resolve([{ status: 'loaded' }])
    await vi.advanceTimersByTimeAsync(0)
    const nextGenCalls: string[] = []
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          nextGenCalls.push(spec)
          return Promise.resolve([{ status: 'loaded' }])
        },
      },
    })
    const nextGenResult = await preloadCharacterCreation({ deps: baseDeps })
    expect(nextGenResult.warmedFontCount).toBe(3)
    expect(nextGenCalls).toEqual(listCharacterCreationFontSpecs())
  })

  it('retries incomplete font warming in production preloadCharacterCreation without deps and caches once complete', async () => {
    const previewSpy = vi
      .spyOn(preview3dPreload, 'preloadCharacterPreview3dAssets')
      .mockResolvedValue({
        manifestReady: true,
        loadedActorPacks: ['vo_mon_nam_ba026', 'vo_mon_nu_dd001'],
        loadedAnimPacks: ['assets/ws3d/actors/anims/hero_anim_weapon_locomotion.glb'],
        gpuWarmed: true,
      })

    let ongDoCalls = 0
    const fontCalls: string[] = []
    vi.stubGlobal('document', {
      fonts: {
        load(spec: string): Promise<Array<{ readonly status: string }>> {
          fontCalls.push(spec)
          if (spec.includes('UTM OngDoGia')) {
            ongDoCalls += 1
            return Promise.resolve(ongDoCalls === 1 ? [] : [{ status: 'loaded' }])
          }
          return Promise.resolve([{ status: 'loaded' }])
        },
      },
    })

    const first = await preloadCharacterCreation()
    expect(first.chunkReady).toBe(true)
    expect(first.actorsReady).toBe(true)
    expect(first.warmedFontCount).toBe(2)
    expect(first.totalFontCount).toBe(3)
    expect(previewSpy).toHaveBeenCalledTimes(1)

    // Incomplete first run was not frozen into lastCompletedResult, so retry warms the missing font only.
    const second = await preloadCharacterCreation()
    expect(second.warmedFontCount).toBe(3)
    expect(fontCalls).toEqual([...listCharacterCreationFontSpecs(), '400 16px "UTM OngDoGia"'])
    expect(previewSpy).toHaveBeenCalledTimes(2)

    // Complete second run IS cached, so third run returns immediately without re-invoking loaders.
    const progressEvents: CharacterCreationPreloadProgress[] = []
    const third = await preloadCharacterCreation({ onProgress: (s) => progressEvents.push(s) })
    expect(third).toEqual(second)
    expect(previewSpy).toHaveBeenCalledTimes(2)
    expect(fontCalls.length).toBe(4)
    expect(progressEvents).toEqual([{ progress01: 1, stageKey: 'authOpening.stages.creationActors' }])
  })

  it('blends auth opening tasks and creation preload monotonically and respects AbortSignal', async () => {
    const updates: Array<{ progress01: number; stageKey: string }> = []
    let resolveAuthA!: () => void
    let resolveAuthB!: () => void
    const authA = new Promise<void>((r) => {
      resolveAuthA = r
    })
    const authB = new Promise<void>((r) => {
      resolveAuthB = r
    })
    const authFail = Promise.reject(new Error('non-fatal vista failure'))

    let emitCreation!: (state: CharacterCreationPreloadProgress) => void
    let finishCreation!: () => void
    const creationPromise = new Promise<void>((r) => {
      finishCreation = r
    })

    const runPromise = runOpeningCurtainPreload({
      authTasks: [authA, authB, authFail],
      onUpdate: (progress01, stageKey) => updates.push({ progress01, stageKey }),
      preloadCreation: (onProgress) => {
        emitCreation = onProgress
        return creationPromise
      },
    })

    expect(updates[0]).toEqual({ progress01: 0.08, stageKey: 'authOpening.stages.opening' })
    resolveAuthA()
    await Promise.resolve()
    emitCreation({ progress01: 0.4, stageKey: 'authOpening.stages.creationArt' })
    resolveAuthB()
    await Promise.resolve()
    await Promise.resolve()
    emitCreation({ progress01: 0.85, stageKey: 'authOpening.stages.creationActors' })
    emitCreation({ progress01: 1, stageKey: 'authOpening.stages.creationActors' })
    finishCreation()
    await runPromise

    for (let i = 1; i < updates.length; i += 1) {
      expect(updates[i]!.progress01).toBeGreaterThanOrEqual(updates[i - 1]!.progress01)
    }
    expect(updates[updates.length - 1]!.progress01).toBe(0.99)
    expect(updates[updates.length - 1]!.stageKey).toBe('authOpening.stages.creationActors')

    // Aborted signal suppresses further UI updates cleanly.
    const controller = new AbortController()
    const abortedUpdates: number[] = []
    controller.abort()
    await runOpeningCurtainPreload({
      authTasks: [Promise.resolve()],
      signal: controller.signal,
      onUpdate: (p) => abortedUpdates.push(p),
      preloadCreation: async (onProgress) => {
        onProgress({ progress01: 1, stageKey: 'authOpening.stages.creationActors' })
      },
    })
    expect(abortedUpdates).toEqual([])
    releaseCharacterCreationPreloadResources()
  })

  it('caps concurrent 2D image decodes, prioritizes curtainTask, and skips creation preload for returning players', async () => {
    let activeImages = 0
    let maxActiveImages = 0
    await preloadCharacterCreation({
      deps: {
        loadScreenChunk: async () => ({ default: DummyCreation }),
        loadImage: async () => {
          activeImages += 1
          maxActiveImages = Math.max(maxActiveImages, activeImages)
          await Promise.resolve()
          activeImages -= 1
          return true
        },
        loadPreview3d: async () => ({ loadedActorPacks: ['vo_mon_nam_ba026'], gpuWarmed: true }),
      },
    })
    expect(maxActiveImages).toBeLessThanOrEqual(6)
    expect(maxActiveImages).toBeGreaterThan(1)

    // Prioritize curtainTask before starting creation preload.
    const order: string[] = []
    let finishCurtain!: () => void
    const curtainTask = new Promise<void>((r) => {
      finishCurtain = () => {
        order.push('curtain-done')
        r()
      }
    })
    const prioritizedRun = runOpeningCurtainPreload({
      curtainTask,
      authTasks: [Promise.resolve()],
      onUpdate: () => undefined,
      preloadCreation: async () => {
        order.push('creation-start')
      },
    })
    await Promise.resolve()
    expect(order).toEqual([])
    finishCurtain()
    await prioritizedRun
    expect(order).toEqual(['curtain-done', 'creation-start'])

    // Returning players skip Character Creation preload completely on boot curtain.
    let creationCalled = false
    const returningUpdates: Array<{ progress01: number; stageKey: string }> = []
    await runOpeningCurtainPreload({
      curtainTask: Promise.resolve(),
      authTasks: [Promise.resolve(), Promise.resolve()],
      skipCreationPreload: true,
      onUpdate: (progress01, stageKey) => returningUpdates.push({ progress01, stageKey }),
      preloadCreation: async () => {
        creationCalled = true
      },
    })
    expect(creationCalled).toBe(false)
    expect(returningUpdates[returningUpdates.length - 1]).toEqual({
      progress01: 0.99,
      stageKey: 'authOpening.stages.opening',
    })
  })
})
