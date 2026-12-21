// @vitest-environment jsdom
// Component test for Blueprint-Gated Forging & optional Precious Mineral selector in ForgeCraftTab.

import { createApp, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import ForgeCraftTab from './ForgeCraftTab.vue'

describe('ForgeCraftTab Blueprint-Gated Forging & Mineral selector', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('requires Blueprint selection, supports optional Precious Mineral (1/2/3/5), opens minigame, and emits blueprintId + mineralId', async () => {
    let fakeNow = 1_000
    const queue: FrameRequestCallback[] = []
    vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { queue.push(cb); return queue.length })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    const equipment = createDefaultEquipmentSlice(2_000)
    equipment.materials.quang_sat = 10
    equipment.materials.than_cui = 10
    equipment.materials.bp_basic_weapon_postnatal = 2
    equipment.materials.van_thiet_sa = 2

    const emitted: Array<{
      blueprintId: string
      slotId?: string
      weaponType?: string
      mineralId?: string
      minigameGrade?: string
    }> = []
    const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
    const host = document.createElement('div')
    const app = createApp(ForgeCraftTab, {
      equipment,
      congTuongScore: 50,
      onForgeEquipment: (payload: {
        blueprintId: string
        slotId?: string
        weaponType?: string
        mineralId?: string
        minigameGrade?: string
      }) => {
        emitted.push(payload)
      },
    }).use(i18n)
    app.mount(host)
    await nextTick()

    // Open Mineral dropdown: usable owned mineral sorts first before disabled unowned minerals; icons and badges render cleanly.
    const mineralTrigger = host.querySelector('[data-testid="forge-craft-mineral-select-trigger"]') as HTMLButtonElement
    expect(mineralTrigger).not.toBeNull()
    mineralTrigger.click()
    await nextTick()

    const mineralOptEls = Array.from(host.querySelectorAll('[data-testid^="forge-craft-mineral-select-opt-"]'))
    const mineralTestIds = mineralOptEls.map((el) => el.getAttribute('data-testid'))
    expect(mineralTestIds[0]).toBe('forge-craft-mineral-select-opt-')
    expect(mineralTestIds[1]).toBe('forge-craft-mineral-select-opt-van_thiet_sa')

    const unownedMinOpt = host.querySelector('[data-testid="forge-craft-mineral-select-opt-han_thiet"]') as HTMLElement
    expect(unownedMinOpt.getAttribute('aria-disabled')).toBe('true')
    expect(unownedMinOpt.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toBeTruthy()
    unownedMinOpt.click()
    await nextTick()
    expect(host.querySelector('[data-testid="forge-craft-mineral-cost-row"]')).toBeNull()

    const ownedMinOpt = host.querySelector('[data-testid="forge-craft-mineral-select-opt-van_thiet_sa"]') as HTMLElement
    expect(ownedMinOpt.getAttribute('aria-disabled')).toBeNull()
    expect(ownedMinOpt.textContent).toContain('(2/1)')
    ownedMinOpt.click()
    await nextTick()

    expect(host.querySelector('[data-testid="forge-craft-bp-cost-row"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="forge-craft-mineral-cost-row"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="forge-craft-mineral-desc"]')).not.toBeNull()
    expect(mineralTrigger.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toBeTruthy()

    // Open Blueprint dropdown: owned blueprint sorts at the top with icon + x2 badge; single-slot blueprint shows read-only slot tag.
    const bpTrigger = host.querySelector('[data-testid="forge-craft-bp-select-trigger"]') as HTMLButtonElement
    expect(bpTrigger.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toBeTruthy()
    expect(bpTrigger.textContent).toContain('x2')
    bpTrigger.click()
    await nextTick()
    const bpOptEls = Array.from(host.querySelectorAll('[data-testid^="forge-craft-bp-select-opt-"]'))
    expect(bpOptEls[0]?.getAttribute('data-testid')).toBe('forge-craft-bp-select-opt-bp_basic_weapon_postnatal')
    expect(bpOptEls[0]?.textContent).toContain('x2')
    expect(host.querySelector('[data-testid="forge-craft-slot-readonly"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="forge-craft-weapon-select"]')).not.toBeNull()

    // Switching to an innate blueprint (requires 2 minerals) keeps van_thiet_sa (owned 2 >= 2);
    // switching to a great_grandmaster blueprint (bp_mw_thien_cong_luyen_khi, requires 5 > 2) auto-clears it
    // and reveals the slot dropdown (armor & weapon) + passive preview.
    const bpSelect = host.querySelector('[data-testid="forge-craft-bp-select"]') as HTMLSelectElement
    bpSelect.value = 'bp_basic_weapon_innate'
    bpSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(host.querySelector('[data-testid="forge-craft-mineral-cost-row"]')?.textContent ?? '').toContain('2 / 2')

    bpSelect.value = 'bp_mw_thien_cong_luyen_khi'
    bpSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(host.querySelector('[data-testid="forge-craft-mineral-cost-row"]')).toBeNull()
    const slotTrigger = host.querySelector('[data-testid="forge-craft-slot-select-trigger"]') as HTMLButtonElement
    expect(slotTrigger).not.toBeNull()
    slotTrigger.click()
    await nextTick()
    expect(host.querySelector('[data-testid="forge-craft-slot-select-opt-armor"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="forge-craft-slot-select-opt-weapon"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="forge-craft-passive-preview"]')?.textContent ?? '').toContain(
      viLocale.equipment.passives.vo_song_tao_nghe.name,
    )

    // Selecting weapon slot on bp_mw_thien_cong_luyen_khi reveals the weapon type dropdown with tier-3 icons.
    const armorOpt = host.querySelector('[data-testid="forge-craft-slot-select-opt-armor"]') as HTMLElement
    expect(armorOpt.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toContain('armor_t3.png')
    ;(host.querySelector('[data-testid="forge-craft-slot-select-opt-weapon"]') as HTMLElement).click()
    await nextTick()
    const weaponTrigger = host.querySelector('[data-testid="forge-craft-weapon-select-trigger"]') as HTMLButtonElement
    expect(weaponTrigger).not.toBeNull()
    expect(weaponTrigger.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toContain('_t3.png')

    bpSelect.value = 'bp_basic_weapon_postnatal'
    bpSelect.dispatchEvent(new Event('change'))
    await nextTick()

    // Keyboard-only navigation on mineral dropdown skips disabled unowned minerals cleanly and supports Tab close.
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(host.querySelector('.wx-dropdown.is-open .wx-dropdown__option.active')?.getAttribute('data-testid')).toBe(
      'forge-craft-mineral-select-opt-van_thiet_sa',
    )
    // Pressing ArrowDown past last enabled mineral wraps back to "None" instead of landing on disabled han_thiet.
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(host.querySelector('.wx-dropdown.is-open .wx-dropdown__option.active')?.getAttribute('data-testid')).toBe(
      'forge-craft-mineral-select-opt-',
    )
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    await nextTick()
    expect(host.querySelector('.wx-dropdown.is-open .wx-dropdown__option.active')?.getAttribute('data-testid')).toBe(
      'forge-craft-mineral-select-opt-van_thiet_sa',
    )
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await nextTick()
    expect(host.querySelector('[data-testid="forge-craft-mineral-cost-row"]')?.textContent ?? '').toContain(
      viLocale.equipment.minerals.van_thiet_sa.name,
    )

    // Tab closes an open dropdown cleanly without leaving backdrop/listbox open.
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    expect(host.querySelector('[role="listbox"]')).not.toBeNull()
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    await nextTick()
    expect(host.querySelector('[role="listbox"]')).toBeNull()

    ;(host.querySelector('[data-testid="btn-forge-craft-equipment"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="forge-minigame-modal"]')).not.toBeNull()
    expect(host.querySelector('[data-testid="craft-ready-overlay"]')).not.toBeNull()
    ;(host.querySelector('[data-testid="btn-craft-start"]') as HTMLButtonElement).click()
    await nextTick()
    for (let tick = 0; tick < 80 && host.querySelector('[data-testid="craft-countdown-overlay"]'); tick += 1) {
      fakeNow += 50
      queue.shift()?.(fakeNow)
      await nextTick()
    }
    expect(host.querySelector('[data-testid="craft-countdown-overlay"]')).toBeNull()

    for (let s = 0; s < 6; s += 1) {
      for (let tick = 0; tick < 30; tick += 1) {
        fakeNow += 40
        queue.shift()?.(fakeNow)
        await nextTick()
        const ind = Number(host.querySelector('[data-testid="forge-minigame-indicator"]')?.getAttribute('data-indicator') ?? 0)
        if (ind >= 0.4 && ind <= 0.6) break
      }
      ;(host.querySelector('[data-testid="btn-forge-minigame-action"]') as HTMLButtonElement).click()
      await nextTick()
    }
    ;(host.querySelector('[data-testid="btn-forge-minigame-claim"]') as HTMLButtonElement).click()
    await nextTick()

    expect(emitted).toHaveLength(1)
    expect(emitted[0]).toMatchObject({
      blueprintId: 'bp_basic_weapon_postnatal',
      slotId: 'weapon',
      mineralId: 'van_thiet_sa',
      minigameGrade: 'perfect',
    })

    app.unmount()
  })
})
