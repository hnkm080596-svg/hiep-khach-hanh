// @vitest-environment jsdom
import { createApp, h, nextTick, reactive } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import LoadingScreen from './LoadingScreen.vue'

function mountLoading(propsObj: Record<string, unknown>) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(LoadingScreen, state) }).use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('LoadingScreen Wuxia Cloud & Crane Cover', () => {
  it('renders boot cover with HKH wordmark, cloud-curtain, crane sprite, progress bar, and rotating Wuxia tips', () => {
    const mounted = mountLoading({
      visible: true,
      mode: 'boot',
      zoneName: 'Vân Tê Đảo',
      progress: 0.38,
      stageKey: 'loading.stages.terrain',
      tipSeed: 1,
      coverTestId: 'world-boot-cover',
    })

    const root = mounted.host.querySelector('[data-testid="world-boot-cover"]')
    expect(root).not.toBeNull()
    expect(root?.querySelector('.wx-cover-crest__wordmark')?.getAttribute('src')).toContain('wordmark-hkh.png')
    expect(root?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('38')
    expect(root?.textContent).toContain('38%')
    expect(root?.textContent).toContain(viLocale.loading.stages.terrain)
    expect(root?.querySelector('[data-testid="loading-cover-tips"]')?.textContent).toContain(viLocale.loading.tips.heartMethod)
    expect(root?.textContent?.toLowerCase()).not.toContain('tu tien')
    mounted.unmount()
  })

  it('renders zone transition calligraphy heading and unmounts cleanly on visible=false in jsdom', async () => {
    const mounted = mountLoading({
      visible: true,
      mode: 'zone',
      overlay: true,
      zoneName: 'Thủy Vân Trấn',
      progress: 0.76,
      stageKey: 'loading.stages.actors',
      tipSeed: 4,
      coverTestId: 'world-zone-transition-curtain',
    })

    const root = mounted.host.querySelector('[data-testid="world-zone-transition-curtain"]')
    expect(root).not.toBeNull()
    expect(root?.querySelector('.wx-cover-crest__zone-title')?.textContent?.trim()).toBe('Thủy Vân Trấn')
    expect(root?.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('76')
    expect(root?.textContent).toContain(viLocale.loading.stages.actors)

    mounted.state.visible = false
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="world-zone-transition-curtain"]')).toBeNull()
    mounted.unmount()
  })

  it('fades .wx-cover-backdrop on reveal and immediately pauses crane requestAnimationFrame loop', async () => {
    vi.useFakeTimers()
    const uaSpy = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 Chrome/126.0')
    let nextRafId = 100
    const rafCallbacks = new Map<number, FrameRequestCallback>()
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      const id = (nextRafId += 1)
      rafCallbacks.set(id, cb)
      return id
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id: number) => {
      rafCallbacks.delete(id)
    })

    const mounted = mountLoading({
      visible: true,
      mode: 'boot',
      zoneName: 'Vân Tê Đảo',
      progress: 0.64,
      coverTestId: 'world-boot-cover',
    })
    try {
      const root = mounted.host.querySelector('[data-testid="world-boot-cover"]')
      expect(root).not.toBeNull()
      const backdrop = root?.querySelector('.wx-cover-backdrop')
      expect(backdrop).not.toBeNull()
      expect(root?.classList.contains('is-revealing')).toBe(false)

      const craneImg = root?.querySelector('.grid-sheet-sprite__source') as HTMLImageElement | null
      expect(craneImg).not.toBeNull()
      Object.defineProperty(craneImg!, 'naturalWidth', { configurable: true, value: 212 })
      craneImg!.dispatchEvent(new Event('load'))
      await nextTick()
      expect(rafSpy).toHaveBeenCalledTimes(1)
      expect(rafCallbacks.size).toBe(1)

      mounted.state.visible = false
      await nextTick()

      expect(root?.classList.contains('is-revealing')).toBe(true)
      expect(root?.querySelector('.wx-cover-backdrop')).not.toBeNull()
      expect(cancelSpy).toHaveBeenCalled()
      expect(rafCallbacks.size).toBe(0)

      const callsAfterPause = rafSpy.mock.calls.length
      vi.advanceTimersByTime(540)
      await nextTick()
      expect(mounted.host.querySelector('[data-testid="world-boot-cover"]')).toBeNull()
      expect(rafSpy.mock.calls.length).toBe(callsAfterPause)

      // Re-showing cover resumes crane rAF cleanly and toggling visible=false pauses again.
      mounted.state.visible = true
      await nextTick()
      const resumedRoot = mounted.host.querySelector('[data-testid="world-boot-cover"]')
      expect(resumedRoot).not.toBeNull()
      expect(resumedRoot?.classList.contains('is-revealing')).toBe(false)
      const resumedCraneImg = resumedRoot?.querySelector('.grid-sheet-sprite__source') as HTMLImageElement | null
      expect(resumedCraneImg).not.toBeNull()
      Object.defineProperty(resumedCraneImg!, 'naturalWidth', { configurable: true, value: 212 })
      resumedCraneImg!.dispatchEvent(new Event('load'))
      await nextTick()
      expect(rafCallbacks.size).toBe(1)

      mounted.state.visible = false
      await nextTick()
      expect(resumedRoot?.classList.contains('is-revealing')).toBe(true)
      expect(rafCallbacks.size).toBe(0)
      vi.advanceTimersByTime(540)
      await nextTick()
      expect(mounted.host.querySelector('[data-testid="world-boot-cover"]')).toBeNull()
    } finally {
      mounted.unmount()
      uaSpy.mockRestore()
      rafSpy.mockRestore()
      cancelSpy.mockRestore()
      vi.useRealTimers()
    }
  })
})
