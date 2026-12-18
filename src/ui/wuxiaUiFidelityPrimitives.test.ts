// @vitest-environment jsdom
// Unit tests for Option A proportional 1440x810 overlay scaling and Package 1/2 Wuxia UI primitives.

import { createApp, h, nextTick, ref, type Component } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SlotView from '@/components/common/SlotView.vue'
import { resolveStorageCellIconUrl } from '@/components/common/slotViewVisuals'
import Tooltip from '@/components/common/Tooltip.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import { captureAnchorRect, computeTooltipBoxStyle } from '@/components/equipment/equipmentUiHelpers'
import SceneDesignCanvas from '@/components/onboarding/SceneDesignCanvas.vue'
import {
  clearLiveGameUiFrame,
  computeGameUiFrame,
  GAME_UI_HEIGHT,
  GAME_UI_WIDTH,
  publishLiveGameUiFrame,
  readGameUiFrame,
  useLiveGameUiFrame,
  useStageDensity,
} from '@/composables/gameUiFrame'
import { applyUiScale, readActiveUiScale, UI_SCALE_OPTIONS } from '@/composables/uiScale'
import { useTooltip } from '@/composables/useTooltip'
import { useTypewriterText } from '@/composables/useTypewriterText'

function mountNode(component: Component, rootProps?: Record<string, unknown>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const app = createApp(component, rootProps)
  app.mount(host)
  return {
    host,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('Option A proportional 1440x810 UI frame and --hkh-ui-scale', () => {
  beforeEach(() => {
    applyUiScale(1)
  })

  afterEach(() => {
    document.body.innerHTML = ''
    applyUiScale(1)
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('exposes [0.9, 1.0, 1.1, 1.25] UI_SCALE_OPTIONS and clamps invalid scales safely', () => {
    expect(UI_SCALE_OPTIONS).toEqual([0.9, 1.0, 1.1, 1.25])
    applyUiScale(1.25)
    expect(readActiveUiScale()).toBe(1.25)
    expect(document.documentElement.style.getPropertyValue('--hkh-ui-scale')).toBe('1.25')

    applyUiScale(0.2)
    expect(readActiveUiScale()).toBe(0.85)
    applyUiScale(4.5)
    expect(readActiveUiScale()).toBe(1.25)
    applyUiScale(Number.NaN)
    expect(readActiveUiScale()).toBe(1)
  })

  it('computes 1440x810 proportional geometry across standard, scaled, ultrawide, tall, and 0x0 viewports', () => {
    const fhd = computeGameUiFrame(1920, 1080, { respectUserScale: true, userScale: 1 })
    expect(fhd.scale).toBeCloseTo(1920 / 1440, 4)
    expect(fhd.stageWidth).toBe(1440)
    expect(fhd.stageHeight).toBe(810)
    expect(fhd.left).toBeCloseTo(0, 2)
    expect(fhd.top).toBeCloseTo(0, 2)

    // At 1.25x user scale, stage shrinks inversely so canonical 1065x608 panels still fit with margin.
    const scaled125 = computeGameUiFrame(1920, 1080, { respectUserScale: true, userScale: 1.25 })
    expect(scaled125.stageWidth).toBe(1152)
    expect(scaled125.stageHeight).toBe(648)
    expect(scaled125.stageWidth).toBeGreaterThan(1065)
    expect(scaled125.stageHeight).toBeGreaterThan(608)
    expect(scaled125.scale).toBeCloseTo((1920 / 1440) * 1.25, 4)

    const ultrawide = computeGameUiFrame(2560, 1080, { respectUserScale: false })
    expect(ultrawide.left).toBeGreaterThan(300)
    expect(ultrawide.top).toBeCloseTo(0, 2)
    expect(ultrawide.height).toBeCloseTo(1080, 1)

    const tall = computeGameUiFrame(1280, 1024, { respectUserScale: false })
    expect(tall.left).toBeCloseTo(0, 2)
    expect(tall.top).toBeGreaterThan(100)
    expect(tall.width).toBeCloseTo(1280, 1)

    const empty = computeGameUiFrame(0, 0, { respectUserScale: true, userScale: 1 })
    expect(empty.stageWidth).toBe(GAME_UI_WIDTH)
    expect(empty.stageHeight).toBe(GAME_UI_HEIGHT)
    expect(Number.isFinite(empty.scale)).toBe(true)

    // Dynamic full-viewport HUD mode anchors all 4 corners to physical viewport edges across any aspect ratio.
    const viewports: Array<readonly [number, number, number]> = [
      [1920, 1080, 1],
      [2560, 1080, 1],
      [3840, 1080, 1],
      [1280, 1024, 1],
      [1440, 900, 1],
      [1366, 768, 1.25],
      [2560, 1080, 0.9],
    ]
    for (const [vw, vh, userScale] of viewports) {
      const f = computeGameUiFrame(vw, vh, { respectUserScale: true, userScale, fillViewport: true })
      expect(f.left).toBe(0)
      expect(f.top).toBe(0)
      expect(f.width).toBe(vw)
      expect(f.height).toBe(vh)
      expect(f.stageWidth * f.scale).toBeCloseTo(vw, 0)
      expect(f.stageHeight * f.scale).toBeCloseTo(vh, 0)
    }
  })

  it('guards live frame publishing with owner tokens and mounts SceneDesignCanvas overlay cleanly', async () => {
    const ownerA = Symbol('A')
    const ownerB = Symbol('B')
    const sample = computeGameUiFrame(1920, 1080, { respectUserScale: false })
    publishLiveGameUiFrame(ownerA, sample)
    expect(useLiveGameUiFrame().value).toEqual(sample)
    expect(readGameUiFrame()).toEqual(sample)

    // Non-owner token must not clear active frame.
    clearLiveGameUiFrame(ownerB)
    expect(useLiveGameUiFrame().value).toEqual(sample)
    clearLiveGameUiFrame(ownerA)
    expect(useLiveGameUiFrame().value).toBeNull()

    const mountedCanvas = mountNode(SceneDesignCanvas, {
      overlay: true,
      zIndex: 25,
      respectUserScale: true,
      publishFrame: true,
    })
    await nextTick()

    const viewport = mountedCanvas.host.querySelector('.scene-viewport--overlay') as HTMLElement | null
    expect(viewport).not.toBeNull()
    expect(viewport?.style.zIndex).toBe('25')
    expect(useLiveGameUiFrame().value).not.toBeNull()

    mountedCanvas.unmount()
    expect(useLiveGameUiFrame().value).toBeNull()
  })
})

describe('Package 2 UI primitives: WuxiaDropdownButton, SlotView, useTypewriterText, scaled tooltip math', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('supports trigger click, keyboard ArrowDown/Enter/Escape, disabled options, outside pointerdown, and sr-select in WuxiaDropdownButton', async () => {
    const options: WuxiaDropdownOption[] = [
      { value: 'all', label: 'Tat Ca' },
      { value: 'weapon', label: 'Binh Khi' },
      { value: 'locked', label: 'Khoa', disabled: true },
    ]
    const current = ref('all')
    const changes: string[] = []
    const mounted = mountNode({
      render: () =>
        h(WuxiaDropdownButton, {
          modelValue: current.value,
          options,
          label: 'Bo loc',
          selectTestId: 'test-dd',
          'onUpdate:modelValue': (val: string) => {
            current.value = val
          },
          onChange: (val: string) => changes.push(val),
        }),
    })
    const { host } = mounted

    const root = host.querySelector('.wx-dropdown') as HTMLElement
    expect(root.style.getPropertyValue('--dropdown-frame')).toContain('dropdown-frame-cloud-v1.svg')

    const trigger = host.querySelector('[data-testid="test-dd-trigger"]') as HTMLButtonElement
    trigger.click()
    await nextTick()
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()

    // Click disabled option should keep listbox open and not change value.
    const disabledOpt = host.querySelector('[data-testid="test-dd-opt-locked"]') as HTMLElement
    disabledOpt.click()
    await nextTick()
    expect(current.value).toBe('all')
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()

    // Outside pointerdown closes listbox.
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    // Keyboard: ArrowDown opens -> ArrowDown moves to 'weapon' -> Enter selects and closes.
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(current.value).toBe('weapon')
    expect(changes).toEqual(['weapon'])
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    // Escape closes without emitting and stops propagation so parent drawer stays open.
    let windowEscCount = 0
    const onWinEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') windowEscCount += 1
    }
    window.addEventListener('keydown', onWinEsc)
    trigger.click()
    await nextTick()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    window.removeEventListener('keydown', onWinEsc)
    expect(host.querySelector('[role="listbox"]')).toBeNull()
    expect(windowEscCount).toBe(0)

    // Visually-hidden native select change stays synced.
    const srSelect = host.querySelector('[data-testid="test-dd"]') as HTMLSelectElement
    srSelect.value = 'all'
    srSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(current.value).toBe('all')
    expect(changes).toEqual(['weapon', 'all'])

    mounted.unmount()
  })

  it('renders SlotView quality aura, ornament mask, border-beam, worn socket sheen, and trimmed badges', () => {
    const mountedSlot = mountNode(SlotView, {
      variant: 'socket',
      rarity: 'legendary',
      enhanceLevel: 5,
      enhanceTestId: 'slot-enh',
      count: 12,
      countTestId: 'slot-cnt',
      tierLabel: 'T3',
      cornerBadge: 'L',
      label: 'Thanh Long Kiem',
    })

    expect(mountedSlot.host.querySelector('.wx-slot__aura')).not.toBeNull()
    expect(mountedSlot.host.querySelector('.wx-slot__ornament')).not.toBeNull()
    expect(mountedSlot.host.querySelector('.wx-slot__beam')).not.toBeNull()
    expect(mountedSlot.host.querySelector('.wx-slot__sheen')).not.toBeNull()
    expect(mountedSlot.host.querySelector('[data-testid="slot-enh"]')?.textContent).toBe('+5')
    expect(mountedSlot.host.querySelector('[data-testid="slot-cnt"]')?.textContent).toBe('12')
    expect(mountedSlot.host.querySelector('.wx-slot__tier')?.textContent).toBe('T3')
    mountedSlot.unmount()

    // Empty socket suppresses beam, ornament, and mirror sheen.
    const mountedEmpty = mountNode(SlotView, { variant: 'socket', rarity: 'legendary', empty: true })
    expect(mountedEmpty.host.querySelector('.wx-slot__beam')).toBeNull()
    expect(mountedEmpty.host.querySelector('.wx-slot__ornament')).toBeNull()
    expect(mountedEmpty.host.querySelector('.wx-slot__sheen')).toBeNull()
    mountedEmpty.unmount()

    // Storage category icons map to real disk image paths.
    const makeCell = (
      itemId: string,
      category: 'mineral' | 'blueprint' | 'elixir' | 'pill' | 'food_tea_wine' | 'ore' | 'herb' | 'wood' | 'other',
    ) => ({
      stackKey: `${itemId}:0`,
      itemId,
      stackAmount: 5,
      totalOwned: 5,
      stackIndex: 0,
      meta: {
        id: itemId,
        tab: category === 'pill' ? ('pills' as const) : category === 'food_tea_wine' ? ('food_wine' as const) : ('materials' as const),
        category,
        quality: 'rare' as const,
        nameKey: 'k',
        descKey: 'd',
        sourceKey: 's',
        canConsume: category === 'pill' || category === 'food_tea_wine',
      },
    })
    expect(resolveStorageCellIconUrl(makeCell('han_thiet', 'mineral'))).toContain('/assets/ui/wuxia-ui/icons/items/gems/')
    expect(resolveStorageCellIconUrl(makeCell('bp_basic_weapon_postnatal', 'blueprint'))).toContain(
      '/assets/ui/wuxia-ui/icons/items/materials/giay_vo_kinh.png',
    )
    expect(resolveStorageCellIconUrl(makeCell('ngoc_lo', 'elixir'))).toContain('resource-crystal-v1.png')
    expect(resolveStorageCellIconUrl(makeCell('thanh_tam_tra', 'food_tea_wine'))).toContain(
      '/assets/ui/wuxia-ui/icons/items/consumables/thanh_tam_tra.png',
    )
    expect(resolveStorageCellIconUrl(makeCell('com_chay_tinh_tam', 'food_tea_wine'))).toContain(
      '/assets/ui/wuxia-ui/icons/items/consumables/com_chay_tinh_tam.png',
    )
    expect(resolveStorageCellIconUrl(makeCell('thiet_khoang', 'ore'))).toContain('forge.png')
    expect(resolveStorageCellIconUrl(makeCell('bach_thao', 'herb'))).toContain('alchemy.png')
    expect(resolveStorageCellIconUrl(makeCell('van_moc', 'wood'))).toContain('production.png')
    expect(resolveStorageCellIconUrl(makeCell('misc_item', 'other'))).toContain('inventory.png')
  })

  it('reveals text progressively in useTypewriterText and supports finishNow and source changes', async () => {
    vi.useFakeTimers()
    const source = ref('Xin chao Hiep Khach')
    let api!: ReturnType<typeof useTypewriterText>
    const mountedTw = mountNode({
      setup() {
        api = useTypewriterText(source, { charsPerSec: 50 })
        return () => h('p', api.displayedText.value)
      },
    })

    expect(api.displayedText.value).toBe('X')
    expect(api.isTyping.value).toBe(true)

    vi.advanceTimersByTime(100)
    expect(api.displayedText.value.length).toBeGreaterThan(1)
    expect(api.displayedText.value.length).toBeLessThan(source.value.length)

    api.finishNow()
    expect(api.displayedText.value).toBe('Xin chao Hiep Khach')
    expect(api.isTyping.value).toBe(false)

    // Source change resets typing; empty string resolves immediately.
    source.value = ''
    await nextTick()
    expect(api.displayedText.value).toBe('')
    expect(api.isTyping.value).toBe(false)
    mountedTw.unmount()
  })

  it('maps scaled SceneDesignCanvas anchor rects into local coordinates and keeps tooltips inside stage bounds', () => {
    const canvas = document.createElement('div')
    canvas.className = 'scene-design-canvas'
    Object.defineProperty(canvas, 'offsetWidth', { value: 1440 })
    Object.defineProperty(canvas, 'offsetHeight', { value: 810 })
    canvas.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1920, height: 1080, right: 1920, bottom: 1080, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect

    const cell = document.createElement('button')
    canvas.appendChild(cell)
    // Placed near right edge of 1920px viewport (local x = 1200, width = 60).
    cell.getBoundingClientRect = () =>
      ({ left: 1600, top: 200, width: 80, height: 80, right: 1680, bottom: 280, x: 1600, y: 200, toJSON: () => ({}) }) as DOMRect

    const snap = captureAnchorRect(cell)
    expect(snap.left).toBeCloseTo(1200, 1)
    expect(snap.top).toBeCloseTo(150, 1)
    expect(snap.width).toBeCloseTo(60, 1)
    expect(snap.stageWidth).toBe(1440)
    expect(snap.stageHeight).toBe(810)

    // 380px tooltip near x=1200 must flip left so left + 380 <= 1428 and clamp maxHeight within stage.
    const style = computeTooltipBoxStyle(snap, 380, 260)
    const computedLeft = Number.parseInt(style.left ?? '0', 10)
    expect(computedLeft).toBeLessThan(1200)
    expect(computedLeft + 380).toBeLessThanOrEqual(1428)
    expect(Number.parseInt(style.maxHeight ?? '0', 10)).toBeLessThanOrEqual(810 - 24)

    // At 125% scale (1152x648 stage), maxHeight clamps strictly inside the shrunk stage.
    const tightSnap = { ...snap, stageWidth: 1152, stageHeight: 648 }
    const tightStyle = computeTooltipBoxStyle(tightSnap, 380, 720)
    expect(Number.parseInt(tightStyle.maxHeight ?? '0', 10)).toBeLessThanOrEqual(648 - 24)
  })

  it('toggles compact and tight stage classes on SceneDesignCanvas for 110% and 125% scales', async () => {
    const mountedCanvas = mountNode(SceneDesignCanvas, {
      overlay: true,
      respectUserScale: true,
      publishFrame: true,
    })
    const density = useStageDensity()
    await nextTick()
    const designEl = mountedCanvas.host.querySelector('.scene-design-canvas') as HTMLElement

    applyUiScale(1.0)
    await nextTick()
    expect(designEl.classList.contains('is-stage-compact')).toBe(false)
    expect(designEl.classList.contains('is-stage-tight')).toBe(false)
    expect(density.value).toBe('normal')

    applyUiScale(1.1)
    await nextTick()
    expect(designEl.classList.contains('is-stage-compact')).toBe(true)
    expect(designEl.classList.contains('is-stage-tight')).toBe(false)
    expect(density.value).toBe('compact')

    applyUiScale(1.25)
    await nextTick()
    expect(designEl.classList.contains('is-stage-compact')).toBe(true)
    expect(designEl.classList.contains('is-stage-tight')).toBe(true)
    expect(density.value).toBe('tight')

    applyUiScale(1.0)
    mountedCanvas.unmount()
  })

  it('wraps WuxiaDropdownButton scroll listbox inside WuxiaCard frame chrome', async () => {
    const mounted = mountNode(WuxiaDropdownButton, {
      modelValue: 'all',
      label: 'Slot Filter',
      options: [
        { value: 'all', label: 'All' },
        { value: 'weapon', label: 'Weapon' },
      ],
      selectTestId: 'scroll-dd',
    })
    const trigger = mounted.host.querySelector('[data-testid="scroll-dd-trigger"]') as HTMLButtonElement
    trigger.click()
    await nextTick()
    const card = mounted.host.querySelector('.wx-dropdown__list')
    const listbox = mounted.host.querySelector('.wx-dropdown__scroll[role="listbox"]')
    expect(card).not.toBeNull()
    expect(listbox).not.toBeNull()
    expect(card?.contains(listbox)).toBe(true)
    mounted.unmount()
  })

  it('auto-hides global Tooltip on Escape and when its reference element detaches', async () => {
    vi.useFakeTimers()
    const { content, showTooltip, hideTooltip } = useTooltip()
    const mountedTip = mountNode(Tooltip)
    const anchor = document.createElement('button')
    document.body.appendChild(anchor)

    showTooltip(anchor, { title: 'The Luc', description: 'Mo ta chi so' })
    await nextTick()
    expect(content.value?.title).toBe('The Luc')
    expect(document.body.querySelector('[data-testid="wx-tooltip"]')).not.toBeNull()

    // Pressing Escape dismisses tooltip state immediately.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(content.value).toBeNull()

    // Detached reference element is pruned automatically on guard tick.
    showTooltip(anchor, { title: 'Can Cot', description: 'Thuoc tinh' })
    await nextTick()
    expect(content.value?.title).toBe('Can Cot')
    anchor.remove()
    vi.advanceTimersByTime(220)
    await nextTick()
    expect(content.value).toBeNull()

    hideTooltip()
    mountedTip.unmount()
  })
})
