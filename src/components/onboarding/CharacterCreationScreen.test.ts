// @vitest-environment jsdom
import { createApp, defineComponent, h } from 'vue'
import { createPinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import viLocale from '@/locales/vi.json'
import enLocale from '@/locales/en.json'
import type { CharacterCreationDraft } from '@/core/character/CharacterCreationSystem'
import { mountCharacterPreviewStage } from '@/game/ws3d/ws3dCharacterPreviewStage'
import type { SheetPreviewRenderInput } from '@/game/ws3d/ws3dCharacterPreviewPreload'
import CharacterCreationScreen from './CharacterCreationScreen.vue'

const hoistedPreviewMocks = vi.hoisted(() => ({
  acquireRig: null as (() => unknown) | null,
  getStore: null as (() => unknown) | null,
}))

vi.mock('@/game/ws3d/ws3dCharacterPreviewPreload', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/game/ws3d/ws3dCharacterPreviewPreload')>()
  return {
    ...actual,
    acquireSharedPreviewGpuRig: () =>
      hoistedPreviewMocks.acquireRig ? hoistedPreviewMocks.acquireRig() : actual.acquireSharedPreviewGpuRig(),
    getSharedCharacterPreviewRig2dStore: () =>
      hoistedPreviewMocks.getStore ? hoistedPreviewMocks.getStore() : actual.getSharedCharacterPreviewRig2dStore(),
  }
})

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 15))
}

function mountScreen(onConfirm?: (draft: CharacterCreationDraft) => void, onBack?: () => void) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en: enLocale },
  })
  const Root = defineComponent({
    render() {
      return h(CharacterCreationScreen, { onConfirm, onBack })
    },
  })
  const app = createApp(Root)
  app.use(createPinia())
  app.use(i18n)
  app.mount(host)
  return {
    host,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('CharacterCreationScreen', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('renders clean zero-clutter stage, 6 Origins with seal-only Luc Can bonuses, zero wardrobe/fate controls, and emits draft', async () => {
    let emitted: CharacterCreationDraft | null = null
    let backed = false
    const mounted = mountScreen((d) => {
      emitted = d
    }, () => {
      backed = true
    })
    await flush()

    // Zero legacy weapon, hair, outfit, or fate-reroll controls.
    expect(mounted.host.querySelector('.creation-drag-hint')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="btn-weapon-"]').length).toBe(0)
    expect(mounted.host.querySelectorAll('[data-testid^="btn-hair-"]').length).toBe(0)
    expect(mounted.host.querySelectorAll('[data-testid^="btn-outfit-"]').length).toBe(0)
    expect(mounted.host.querySelector('[data-testid="btn-reroll-fate"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="creation-wuxing-value"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="creation-fuyuan-value"]')).toBeNull()

    // Zero text clutter and zero gender selector buttons on the single Pham Nhan hero showcase stage.
    expect(mounted.host.querySelector('.card-corner-seal')).toBeNull()
    expect(mounted.host.querySelector('.card-banner')).toBeNull()
    expect(mounted.host.querySelector('.stage-caption')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-gender-male"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-gender-female"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="hero-mortal-showcase"]')).not.toBeNull()

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-back-character-creation"]')!.click()
    await flush()
    expect(backed).toBe(true)

    // 6 Xuat Than Origins rendered with seal-only fixed Luc Can chips and starter kit details.
    expect(mounted.host.querySelectorAll('[data-testid^="btn-origin-"]').length).toBe(6)
    expect(mounted.host.textContent).toContain(viLocale.onboarding.creation.poolKey)
    expect(mounted.host.textContent).toContain(viLocale.onboarding.creation.fixedLucCanLabel)
    const initialSealChips = mounted.host.querySelectorAll('[data-testid^="origin-luccan-"]')
    expect(initialSealChips.length).toBe(3)
    for (const chip of initialSealChips) {
      expect(chip.querySelector('img')).not.toBeNull()
      expect(chip.textContent?.trim()).toMatch(/^\+\d+$/)
    }
    expect(mounted.host.querySelector('[data-testid="selected-origin-starter-kit"]')).not.toBeNull()

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-origin-thuong_gia"]')!.click()
    await flush()
    expect(mounted.host.querySelector('[data-testid="btn-origin-thuong_gia"]')?.classList.contains('is-active')).toBe(true)
    expect(mounted.host.querySelectorAll('[data-testid^="origin-luccan-"]').length).toBe(4)

    const nameInput = mounted.host.querySelector<HTMLInputElement>('[data-testid="input-char-name"]')!
    nameInput.value = 'Mộ Yên Vũ'
    nameInput.dispatchEvent(new Event('input'))
    await flush()

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-confirm-character-creation"]')!.click()
    await flush()

    expect(emitted).not.toBeNull()
    expect(emitted!.characterName).toBe('Mộ Yên Vũ')
    expect(emitted!.gender).toBe('male')
    expect(emitted!.originId).toBe('thuong_gia')
    expect(emitted!.hairId).toBe('hair_ba007')
    expect(emitted!.outfitId).toBe('outfit_ba020')
    expect('wuXing' in emitted!).toBe(false)
    expect('fuYuan' in emitted!).toBe(false)

    mounted.unmount()
  })

  it('plays live idle animation on hero_mortal_auth sheet showcase and renders synchronously on mount', async () => {
    const calls: Array<{ clipName: string; timeSec: number }> = []
    const origGetContext = HTMLCanvasElement.prototype.getContext
    const origRaf = globalThis.requestAnimationFrame
    const origCancelRaf = globalThis.cancelAnimationFrame
    let nextRafId = 1
    const rafQueue = new Map<number, FrameRequestCallback>()

    HTMLCanvasElement.prototype.getContext = function () {
      return {
        clearRect: () => {},
        drawImage: () => {},
        imageSmoothingEnabled: false,
      } as unknown as CanvasRenderingContext2D
    } as unknown as typeof HTMLCanvasElement.prototype.getContext

    globalThis.requestAnimationFrame = (cb: FrameRequestCallback) => {
      const id = nextRafId++
      rafQueue.set(id, cb)
      return id
    }
    globalThis.cancelAnimationFrame = (id: number) => {
      rafQueue.delete(id)
    }

    const fakeGpuRig = {
      isContextLost: () => false,
      warmupPipeline: () => {},
      dispose: () => {},
      renderBustToCanvas: () => {},
      renderSheetToCanvas: (input: SheetPreviewRenderInput) => {
        calls.push({ clipName: input.clipName, timeSec: input.timeSec })
      },
    }
    const fakeSheet = {
      clips: new Map([['idle', { fps: 2, loop: true, durationMs: 2000, frameCount: 4, firstFrameIdx: 0 }]]),
      manifest: {},
      def: { dirs: ['south'], frames3d: [], framesDir: [] },
      textures: [],
    }
    const fakeStore = {
      getSheetSync: () => fakeSheet,
      loadSheet: async () => fakeSheet,
      getBustActorSync: () => null,
      getBustModularSync: () => null,
      loadBustActor: async () => null,
      loadBustModular: async () => null,
    }
    hoistedPreviewMocks.acquireRig = () => fakeGpuRig
    hoistedPreviewMocks.getStore = () => fakeStore

    const runRafTick = (nowMs: number) => {
      const batch = [...rafQueue.entries()]
      rafQueue.clear()
      for (const [, cb] of batch) cb(nowMs)
    }

    try {
      const host = document.createElement('div')
      const stage = mountCharacterPreviewStage(host, {
        packId: 'hero_mortal_auth',
        poseMode: 'selected',
        framing: 'full',
        clipName: 'idle',
      })
      expect(calls[0]).toEqual({ clipName: 'idle', timeSec: 0 })

      let tickMs = Math.ceil(performance.now()) + 200
      for (let i = 0; i < 6; i += 1) runRafTick((tickMs += 150))
      const selectedCalls = calls.filter((c) => c.clipName === 'idle')
      expect(selectedCalls.length).toBeGreaterThanOrEqual(2)
      expect(selectedCalls.at(-1)!.timeSec).toBeGreaterThan(0)
      stage.dispose()

      // Integration check through CharacterCreationScreen: single Pham Nhan showcase renders live idle.
      calls.length = 0
      const mounted = mountScreen()
      await flush()
      for (let i = 0; i < 5; i += 1) runRafTick((tickMs += 150))
      expect(calls.some((c) => c.clipName === 'idle' && c.timeSec === 0)).toBe(true)
      expect(calls.some((c) => c.clipName === 'idle' && c.timeSec > 0)).toBe(true)

      mounted.unmount()
    } finally {
      hoistedPreviewMocks.acquireRig = null
      hoistedPreviewMocks.getStore = null
      HTMLCanvasElement.prototype.getContext = origGetContext
      globalThis.requestAnimationFrame = origRaf
      globalThis.cancelAnimationFrame = origCancelRaf
    }
  })
})
