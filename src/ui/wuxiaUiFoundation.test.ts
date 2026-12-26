// @vitest-environment jsdom
// Wave 0 UI foundation verification tests: tokens, chrome PNGs, 4-channel audio, DoF toggle, and shell components.

import { createApp, defineComponent, h, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConfirmModal from '@/components/common/ConfirmModal.vue'
import ToastContainer from '@/components/common/ToastContainer.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaOrnateButton from '@/components/common/WuxiaOrnateButton.vue'
import WuxiaSlider from '@/components/common/WuxiaSlider.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import ErrorBoundary from '@/components/shell/ErrorBoundary.vue'
import SettingsDrawer from '@/components/shell/SettingsDrawer.vue'
import WorldTopLeftDock from '@/components/world/WorldTopLeftDock.vue'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dPostPipeline } from '@/game/ws3d/ws3dPostPipeline'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import chromeManifest from './wuxia-chrome.json'
import { CANONICAL_XINFA_BOOK_SCROLL_IDS, installWuxiaUiAssets, wuxiaXinfaBookUrl } from './wuxiaChrome'
import { WUXIA_UI_TOKENS, wuxiaVar, type WuxiaTokenKey } from './wuxiaTokens'

function mountWithPlugins(component: Parameters<typeof createApp>[0], rootProps?: Record<string, unknown>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'vi',
    messages: { vi: viLocale, en: enLocale },
  })
  const app = createApp(component, rootProps)
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    pinia,
    i18n,
    unmount() {
      app.unmount()
      host.remove()
    },
  }
}

describe('wuxiaUiFoundation Wave 0 contracts', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('maps every key in WUXIA_UI_TOKENS to a valid --hk-* CSS custom property expression', () => {
    const tokenKeys = Object.keys(WUXIA_UI_TOKENS) as WuxiaTokenKey[]
    const uniqueVars = new Set<string>()
    for (const key of tokenKeys) {
      const varExpr = wuxiaVar(key)
      expect(varExpr).toMatch(/^var\(--hk-[a-z0-9-]+\)$/)
      uniqueVars.add(varExpr)
    }
    expect(uniqueVars.size).toBe(tokenKeys.length)
  })

  it('verifies all 44 nine-slice chrome entries are ready and Wuxia-clean', () => {
    expect(chromeManifest.assets.length).toBe(44)
    const serialized = JSON.stringify(chromeManifest)
    expect(serialized).not.toContain(['tien', 'hiep'].join('-'))
    for (const asset of chromeManifest.assets) {
      expect(asset.status).toBe('ready')
      expect(asset.url1x.startsWith('/assets/ui/wuxia-ui/')).toBe(true)
      expect(asset.url2x.startsWith('/assets/ui/wuxia-ui/')).toBe(true)
    }
  })

  it('installs PC Paper controls and surface art variables onto root element', () => {
    const el = document.createElement('div')
    installWuxiaUiAssets(el)
    expect(el.style.getPropertyValue('--pc-primary-button')).toContain('/assets/ui/wuxia-ui/controls/btn9-primary.svg')
    expect(el.style.getPropertyValue('--pc-secondary-button')).toContain('/assets/ui/wuxia-ui/controls/btn9-secondary.svg')
    expect(el.style.getPropertyValue('--pc-danger-button')).toContain('/assets/ui/wuxia-ui/controls/btn9-danger.svg')
    expect(el.style.getPropertyValue('--pc-pressed-button')).toContain('/assets/ui/wuxia-ui/controls/btn9-pressed.svg')
    expect(el.style.getPropertyValue('--pc-slider-track')).toContain('/assets/ui/wuxia-ui/controls/slider-track-clean.svg')
    expect(el.style.getPropertyValue('--pc-slider-fill')).toContain('/assets/ui/wuxia-ui/controls/slider-fill-clean.svg')
    expect(el.style.getPropertyValue('--pc-slot-art')).toContain('/assets/ui/wuxia-ui/controls/item-slot-v1.png')
    expect(el.style.getPropertyValue('--wx-art-paper-surface')).toContain('/assets/ui/wuxia-ui/runtime/paper-surface.png')
    expect(el.style.getPropertyValue('--hk-font-display')).toContain('PC Paper Serif')
  })

  it('resolves per-scroll Ong Do Heart Method & Martial Manual book PNGs for all 41 live scrolls with pianxiang fallback', () => {
    expect(CANONICAL_XINFA_BOOK_SCROLL_IDS.size).toBe(47)
    for (const id of CANONICAL_XINFA_BOOK_SCROLL_IDS) {
      expect(wuxiaXinfaBookUrl('yang', id)).toBe(`/assets/ui/wuxia-ui/xinfa/books/${id}.png`)
    }
    expect(wuxiaXinfaBookUrl('yang', 'thieu_lam_thien_tong_van_thu')).toBe(
      '/assets/ui/wuxia-ui/xinfa/books/thieu_lam_thien_tong_van_thu.png',
    )
    expect(wuxiaXinfaBookUrl('rou', 'bk_vd_thai_cuc_kiem')).toBe(
      '/assets/ui/wuxia-ui/xinfa/books/bk_vd_thai_cuc_kiem.png',
    )
    expect(wuxiaXinfaBookUrl('yin')).toBe('/assets/ui/wuxia-ui/xinfa/codex-yin.png')
    expect(wuxiaXinfaBookUrl('du', 'unknown_scroll_id')).toBe('/assets/ui/wuxia-ui/xinfa/codex-du.png')
  })

  it('routes WuxiaAudioBridge across 4 independent gain buses (bgm/ambient/sfx/ui)', async () => {
    const createdGains: Array<{ gain: { value: number; setValueAtTime: ReturnType<typeof vi.fn> }; connect: ReturnType<typeof vi.fn> }> = []
    const mockCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: vi.fn(() => {
        const node = {
          gain: { value: 1, setValueAtTime: vi.fn() },
          connect: vi.fn(),
        }
        createdGains.push(node)
        return node
      }),
    }

    const bridge = new WuxiaAudioBridge({
      createAudioContext: () => mockCtx as unknown as AudioContext,
      initialMuted: false,
    })

    expect(await bridge.unlock()).toBe(true)
    // 1 master gain + 4 channel buses (bgm, ambient, sfx, ui)
    expect(createdGains.length).toBe(5)

    bridge.applyAudioPreferences({
      enabled: true,
      masterVolume: 0.9,
      musicVolume: 0.4,
      ambientVolume: 0.5,
      sfxVolume: 0.8,
      uiVolume: 0.6,
    })
    bridge.setChannelVolume('ambient', 0.25)

    const status = bridge.getStatus()
    expect(status.masterVolume).toBe(0.9)
    expect(status.channelVolumes).toEqual({
      bgm: 0.4,
      ambient: 0.25,
      sfx: 0.8,
      ui: 0.6,
    })
    bridge.dispose()
  })

  it('toggles Depth of Field uniform state cleanly on Ws3dPostPipeline', () => {
    const mockRenderer = {
      getPixelRatio: () => 1,
      getDrawingBufferSize: (target: THREE.Vector2) => target.set(128, 72),
      getSize: (target: THREE.Vector2) => target.set(128, 72),
      capabilities: { isWebGL2: true, maxSamples: 0 },
      setRenderTarget: () => undefined,
      clear: () => undefined,
      render: () => undefined,
    } as unknown as THREE.WebGLRenderer

    const pipeline = new Ws3dPostPipeline(
      mockRenderer,
      new THREE.Scene(),
      new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 160),
      128,
      72,
    )
    expect(pipeline.isDofEnabled()).toBe(true)
    pipeline.setDofEnabled(false)
    expect(pipeline.isDofEnabled()).toBe(false)
    pipeline.setDofEnabled(true)
    expect(pipeline.isDofEnabled()).toBe(true)
    pipeline.dispose()
  })

  it('updates authSettingsStore volumes and DoF toggle interactively via SettingsDrawer', async () => {
    const onSaveNow = vi.fn()
    const onReturnToTitle = vi.fn()
    const mounted = mountWithPlugins(SettingsDrawer, {
      open: true,
      inWorld: true,
      onSaveNow,
      onReturnToTitle,
    })
    const store = useAuthSettingsStore()
    expect(store.dofEnabled).toBe(true)

    const ambientSlider = mounted.host.querySelector('[data-testid="settings-slider-ambient"]') as HTMLInputElement
    ambientSlider.value = '35'
    ambientSlider.dispatchEvent(new Event('input'))
    await nextTick()
    expect(store.ambientVolume).toBeCloseTo(0.35, 3)

    ;(mounted.host.querySelector('[data-testid="settings-tab-display"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="settings-toggle-dof"]') as HTMLButtonElement).click()
    await nextTick()
    expect(store.dofEnabled).toBe(false)

    ;(mounted.host.querySelector('[data-testid="settings-tab-system"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="settings-save-now"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="settings-return-title"]') as HTMLButtonElement).click()
    expect(onSaveNow).toHaveBeenCalledTimes(1)
    expect(onReturnToTitle).toHaveBeenCalledTimes(1)
    mounted.unmount()

    const dock = mountWithPlugins(WorldTopLeftDock, {
      zone: STARTER_ZONE_DEF,
      playerPos: STARTER_ZONE_DEF.safeSpawn,
      simTickCount: 1,
      simElapsedSeconds: 0.5,
      audioMuted: false,
    })
    expect(dock.host.querySelector('[data-testid="btn-save-now"]')).toBeNull()
    expect(dock.host.textContent).not.toContain('Lưu')
    expect(dock.host.textContent).not.toContain('[M]')
    expect(dock.host.querySelector('[data-testid="world-mini-control-bar"] [data-testid="btn-toggle-mute"]')).not.toBeNull()
    expect(dock.host.querySelector('[data-testid="world-mini-control-bar"] [data-testid="btn-open-settings"]')).not.toBeNull()
    expect(dock.host.querySelector('[data-testid="minimap-svg"]')?.getAttribute('preserveAspectRatio')).toBe('xMidYMid slice')
    dock.unmount()
  })

  it('captures child render errors in ErrorBoundary and supports ConfirmModal + ToastContainer', async () => {
    const { ref: vueRef } = await import('vue')
    const triggerCrash = vueRef(false)
    const onReturnToTitle = vi.fn()
    const errorHarness = defineComponent({
      render() {
        return h(
          ErrorBoundary,
          { onReturnToTitle },
          {
            default: () =>
              h({
                render() {
                  if (triggerCrash.value) {
                    throw new Error('Synthetic UI subtree boom')
                  }
                  return h('div', { 'data-testid': 'healthy-child' }, 'ok')
                },
              }),
          },
        )
      },
    })

    const mountedBoundary = mountWithPlugins(errorHarness)
    expect(mountedBoundary.host.querySelector('[data-testid="healthy-child"]')).not.toBeNull()
    triggerCrash.value = true
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await nextTick()
    const fallback = mountedBoundary.host.querySelector('[data-testid="error-boundary-fallback"]')
    expect(fallback).not.toBeNull()
    expect(mountedBoundary.host.textContent).toContain('Synthetic UI subtree boom')
    ;(mountedBoundary.host.querySelector('[data-testid="error-boundary-title"]') as HTMLButtonElement).click()
    expect(onReturnToTitle).toHaveBeenCalledTimes(1)
    mountedBoundary.unmount()

    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    const mountedConfirm = mountWithPlugins(ConfirmModal, {
      open: true,
      title: 'Test Title',
      message: 'Proceed?',
      danger: true,
      bulletItems: ['Detail line A'],
      onConfirm,
      onCancel,
    })
    expect(mountedConfirm.host.querySelector('.wx-ornate-info-card')).not.toBeNull()
    ;(mountedConfirm.host.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement).click()
    ;(mountedConfirm.host.querySelector('[data-testid="wx-confirm-cancel"]') as HTMLButtonElement).click()
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
    mountedConfirm.unmount()

    const mountedToast = mountWithPlugins(ToastContainer)
    const toastStore = useUiNotificationStore()
    toastStore.pushToast({ key: 'settings.savedToast', tone: 'success' })
    await nextTick()
    const toastEl = mountedToast.host.querySelector('[data-testid="wx-toast-success"]')
    expect(toastEl?.textContent).toContain(viLocale.settings.savedToast)
    mountedToast.unmount()
  })

  it('renders 1:1 common button states, ornate dialog buttons, card, and ornate slider', async () => {
    const tabClicks = vi.fn()
    const mountedTab = mountWithPlugins(
      WuxiaTabButton,
      { selected: true, locked: false, onClick: tabClicks },
    )
    const tabBtn = mountedTab.host.querySelector('button.wx-tab-btn') as HTMLButtonElement
    expect(tabBtn.classList.contains('selected')).toBe(true)
    expect(tabBtn.getAttribute('aria-pressed')).toBe('true')
    tabBtn.click()
    expect(tabClicks).toHaveBeenCalledTimes(1)
    mountedTab.unmount()

    const mountedLocked = mountWithPlugins(WuxiaTabButton, { selected: false, locked: true })
    const lockedBtn = mountedLocked.host.querySelector('button.wx-tab-btn') as HTMLButtonElement
    expect(lockedBtn.disabled).toBe(true)
    expect(lockedBtn.classList.contains('locked')).toBe(true)
    mountedLocked.unmount()

    const mountedAction = mountWithPlugins(WuxiaActionButton, { danger: true, disabled: true })
    const actionBtn = mountedAction.host.querySelector('button.wx-action-btn') as HTMLButtonElement
    expect(actionBtn.classList.contains('danger')).toBe(true)
    expect(actionBtn.classList.contains('gold')).toBe(false)
    expect(actionBtn.disabled).toBe(true)
    mountedAction.unmount()

    const mountedDangerPriority = mountWithPlugins(WuxiaActionButton, { danger: true, filterArt: false })
    const dangerBtn = mountedDangerPriority.host.querySelector('button.wx-action-btn') as HTMLButtonElement
    expect(dangerBtn.classList.contains('danger')).toBe(true)
    expect(dangerBtn.classList.contains('gold')).toBe(false)
    mountedDangerPriority.unmount()

    const mountedGoldSolid = mountWithPlugins(WuxiaActionButton, { gold: true, filterArt: false })
    const goldBtn = mountedGoldSolid.host.querySelector('button.wx-action-btn') as HTMLButtonElement
    expect(goldBtn.classList.contains('gold')).toBe(true)
    expect(goldBtn.classList.contains('filter-art')).toBe(false)
    mountedGoldSolid.unmount()

    const sliderValues: number[] = []
    const mountedSlider = mountWithPlugins(WuxiaSlider, {
      modelValue: 65,
      testId: 'test-wx-slider',
      'onUpdate:modelValue': (v: number) => sliderValues.push(v),
    })
    expect(mountedSlider.host.querySelector('.wx-slider-track')).not.toBeNull()
    expect(mountedSlider.host.querySelector('.wx-slider-fill')).not.toBeNull()
    const input = mountedSlider.host.querySelector('[data-testid="test-wx-slider"]') as HTMLInputElement
    input.value = '42'
    input.dispatchEvent(new Event('input'))
    expect(sliderValues).toEqual([42])
    mountedSlider.unmount()

    const mountedCard = mountWithPlugins(WuxiaCard, { title: 'Card Title' })
    expect(mountedCard.host.querySelector('.wx-card-title')?.textContent).toContain('Card Title')
    mountedCard.unmount()

    const mountedOrnateGold = mountWithPlugins(WuxiaOrnateButton, { variant: 'gold' })
    expect(mountedOrnateGold.host.querySelector('.wx-ornate-btn--gold')).not.toBeNull()
    mountedOrnateGold.unmount()
  })
})
