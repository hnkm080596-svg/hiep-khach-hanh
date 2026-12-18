// @vitest-environment jsdom
// Unit tests for world QCBH drawer hotkeys (including [N] -> body), dock [N] hint, and modal hotkey guard.
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import WorldLShapeDock from './WorldLShapeDock.vue'
import { isWorldGlobalHotkeyBlocked, resolveQcbhDrawerHotkey, type GlobalHotkeyBlockState } from './worldInteractResolver'

function makeOpenHotkeyState(overrides: Partial<GlobalHotkeyBlockState> = {}): GlobalHotkeyBlockState {
  return {
    repeat: false,
    offlineReportOpen: false,
    confirmReturnTitleOpen: false,
    activeNpcDialogOpen: false,
    relayModalOpen: false,
    settingsDrawerOpen: false,
    poolPopoverOpen: false,
    activeIslandStationOpen: false,
    escortModalOpen: false,
    mountModalOpen: false,
    overworldFishingOpen: false,
    kyNgoModalOpen: false,
    ...overrides,
  }
}

describe('worldInteractResolver', () => {
  it('maps KeyN directly to body and resolves all canonical QCBH hotkeys', () => {
    expect(resolveQcbhDrawerHotkey('KeyN')).toBe('body')
    expect(resolveQcbhDrawerHotkey('KeyC')).toBe('progression')
    expect(resolveQcbhDrawerHotkey('KeyK')).toBe('heart_methods')
    expect(resolveQcbhDrawerHotkey('KeyB')).toBe('equipment')
    expect(resolveQcbhDrawerHotkey('KeyJ')).toBe('jianghu_chronicle')
    expect(resolveQcbhDrawerHotkey('KeyM')).toBe('map')
    expect(resolveQcbhDrawerHotkey('KeyZ')).toBeNull()
  })

  it('blocks global drawer hotkeys when repeat or blocking overlays are active', () => {
    expect(isWorldGlobalHotkeyBlocked(makeOpenHotkeyState())).toBe(false)
    expect(isWorldGlobalHotkeyBlocked(makeOpenHotkeyState({ repeat: true }))).toBe(true)
    expect(isWorldGlobalHotkeyBlocked(makeOpenHotkeyState({ activeNpcDialogOpen: true }))).toBe(true)
    expect(isWorldGlobalHotkeyBlocked(makeOpenHotkeyState({ kyNgoModalOpen: true }))).toBe(true)
  })

  it('displays [N] hotkey badge and tooltip on the L-shape Body dock icon', async () => {
    const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const app = createApp({
      render: () => h(WorldLShapeDock, { collapsed: false, activeDrawer: null }),
    }).use(i18n)
    app.mount(host)
    await nextTick()

    const bodyBtn = host.querySelector('[data-testid="btn-drawer-body"]') as HTMLButtonElement | null
    expect(bodyBtn).not.toBeNull()
    expect(bodyBtn?.title).toContain('[N]')
    expect(bodyBtn?.querySelector('.wuxia-dock-btn__hotkey')?.textContent?.trim()).toBe('[N]')

    app.unmount()
    host.remove()
  })
})
