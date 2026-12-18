// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, ref, toRaw, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StorageBagTab from '@/components/equipment/StorageBagTab.vue'
import { equipmentSliceSchema } from '@/core/contracts/equipment'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  assignEquipmentQuickbarSlot,
  normalizeQuickbarSlots,
} from '@/core/orchestration/SessionM2EquipmentActions'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatConsumableQuickbar from './CombatConsumableQuickbar.vue'
import {
  applyQuickbarFallbackAssign,
  listOwnedCombatConsumables,
  patchEquipmentWithFallbackQuickbar,
  resolveQuickbarSlots,
  resolveQuickCombatConsumableForSlot,
} from './combatConsumableHelpers'
import { createWorldViewportInputHandlers } from './useWorldViewportHotkeys'

function mountReactive(
  component: Component,
  propsObj: Record<string, unknown>,
  options: { readonly provides?: Record<string, unknown> } = {},
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  for (const [k, v] of Object.entries(options.provides ?? {})) {
    app.provide(k, v)
  }
  app.mount(host)
  return {
    host,
    state,
    unmount() {
      app.unmount()
      host.remove()
    },
  }
}

afterEach(() => {
  for (const el of document.body.querySelectorAll('[data-testid="storage-quickbar-popover"]')) {
    el.remove()
  }
})

describe('Quick items bar [4..7] assignment contract, UI picker, StorageBagTab, and hotkeys', () => {
  it('validates Save v3 schema optional quickbarSlotItemIds and pure assignEquipmentQuickbarSlot rules', () => {
    const legacy = createDefaultEquipmentSlice(100)
    expect(legacy.quickbarSlotItemIds).toBeUndefined()
    expect(equipmentSliceSchema.safeParse(legacy).success).toBe(true)

    const withSlots = {
      ...legacy,
      quickbarSlotItemIds: [null, 'kim_sang_duoc', null, 'ruou_hau_nhi'],
    }
    expect(equipmentSliceSchema.safeParse(withSlots).success).toBe(true)
    expect(
      equipmentSliceSchema.safeParse({ ...legacy, quickbarSlotItemIds: ['kim_sang_duoc'] }).success,
    ).toBe(false)
    expect(
      equipmentSliceSchema.safeParse({ ...legacy, quickbarSlotItemIds: ['', null, null, null] }).success,
    ).toBe(false)

    // Invalid slot indices and non-combat consumables are cleanly rejected.
    expect(assignEquipmentQuickbarSlot(legacy, -1, 'kim_sang_duoc')).toEqual({
      ok: false,
      reason: 'invalid_slot_index',
    })
    expect(assignEquipmentQuickbarSlot(legacy, 4, 'kim_sang_duoc')).toEqual({
      ok: false,
      reason: 'invalid_slot_index',
    })
    expect(assignEquipmentQuickbarSlot(legacy, 0, 'quang_sat')).toEqual({
      ok: false,
      reason: 'not_combat_consumable',
    })
    expect(assignEquipmentQuickbarSlot(legacy, 0, 'thong_mach_dan')).toEqual({
      ok: false,
      reason: 'not_combat_consumable',
    })

    // Valid assignment & deduplication across slots & clearing with null.
    const r0 = assignEquipmentQuickbarSlot(legacy, 0, 'kim_sang_duoc')
    expect(r0).toEqual({
      ok: true,
      slotIndex: 0,
      itemId: 'kim_sang_duoc',
      slots: ['kim_sang_duoc', null, null, null],
    })
    const r2 = assignEquipmentQuickbarSlot(legacy, 2, 'kim_sang_duoc')
    expect(r2).toEqual({
      ok: true,
      slotIndex: 2,
      itemId: 'kim_sang_duoc',
      slots: [null, null, 'kim_sang_duoc', null],
    })
    const rClear = assignEquipmentQuickbarSlot(legacy, 2, null)
    expect(rClear).toEqual({
      ok: true,
      slotIndex: 2,
      itemId: null,
      slots: [null, null, null, null],
    })

    // Corrupt duplicate entries in Save v3 arrays must deduplicate first-occurrence only.
    expect(
      normalizeQuickbarSlots([
        'thanh_tam_tra',
        'thanh_tam_tra',
        'kim_sang_duoc',
        'thanh_tam_tra',
      ]),
    ).toEqual(['thanh_tam_tra', null, 'kim_sang_duoc', null])
  })

  it('preserves pinned 0-qty slots in resolveQuickbarSlots, disables hotkey trigger at 0, and auto-refills on restock', () => {
    const eq = createDefaultEquipmentSlice(0)
    expect(resolveQuickbarSlots(eq)).toEqual([null, null, null, null])
    expect(resolveQuickCombatConsumableForSlot(eq, 0)).toBeNull()

    eq.materials.kim_sang_duoc = 2
    eq.materials.thanh_tam_tra = 1
    eq.materials.thong_mach_dan = 5
    eq.materials.quang_sat = 20
    assignEquipmentQuickbarSlot(eq, 1, 'thanh_tam_tra')

    const owned = listOwnedCombatConsumables(eq)
    expect(owned.map((o) => o.itemId)).toEqual(['kim_sang_duoc', 'thanh_tam_tra'])
    expect(owned.find((o) => o.itemId === 'thanh_tam_tra')?.assignedSlotIndex).toBe(1)

    // Slot 0 unassigned, slot 1 assigned.
    expect(resolveQuickCombatConsumableForSlot(eq, 0)).toBeNull()
    expect(resolveQuickCombatConsumableForSlot(eq, 1)?.itemId).toBe('thanh_tam_tra')

    // Depleting thanh_tam_tra to 0 keeps it pinned in slot 1 with qty 0, but blocks hotkey consumption.
    eq.materials.thanh_tam_tra = 0
    const depletedSlots = resolveQuickbarSlots(eq)
    expect(depletedSlots[1]).toMatchObject({ itemId: 'thanh_tam_tra', qty: 0, hotkeyLabel: '5' })
    expect(resolveQuickCombatConsumableForSlot(eq, 1)).toBeNull()

    // Restocking refills qty automatically.
    eq.materials.thanh_tam_tra = 3
    expect(resolveQuickCombatConsumableForSlot(eq, 1)?.qty).toBe(3)
  })

  it('supports CombatConsumableQuickbar empty picker assignment, contextmenu/edit badge clear, and depleted 0-qty state', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const eq = createDefaultEquipmentSlice(0)
    eq.materials.kim_sang_duoc = 2
    eq.materials.thanh_tam_tra = 4
    eq.materials.thong_mach_dan = 3

    const assignedCalls: Array<{ slotIndex: number; itemId: string | null }> = []
    const usedIds: string[] = []

    const mounted = mountReactive(CombatConsumableQuickbar, {
      equipment: eq,
      onAssignSlot: (slotIndex: number, itemId: string | null) => {
        assignedCalls.push({ slotIndex, itemId })
        const next = structuredClone(toRaw(mounted.state.equipment)) as typeof eq
        assignEquipmentQuickbarSlot(next, slotIndex, itemId)
        mounted.state.equipment = next
      },
      onUseConsumable: (id: string) => usedIds.push(id),
    })

    // Empty slots are clickable (no pointer-events: none).
    const emptySlot1 = mounted.host.querySelector('[data-testid="btn-quick-slot-empty-1"]') as HTMLButtonElement
    expect(emptySlot1).not.toBeNull()
    emptySlot1.click()
    await nextTick()

    const picker = mounted.host.querySelector('[data-testid="quickbar-picker-popover"]')
    expect(picker).not.toBeNull()
    expect(picker?.querySelector('[data-testid="btn-quickbar-pick-thong_mach_dan"]')).toBeNull()
    expect(picker?.querySelector('[data-testid="btn-quickbar-clear-slot"]')).toBeNull()

    ;(picker!.querySelector('[data-testid="btn-quickbar-pick-thanh_tam_tra"]') as HTMLButtonElement).click()
    await nextTick()
    expect(assignedCalls).toEqual([{ slotIndex: 1, itemId: 'thanh_tam_tra' }])
    expect(mounted.host.querySelector('[data-testid="quickbar-picker-popover"]')).toBeNull()

    // Filled slot left-click consumes when qty > 0.
    const filledBtn = mounted.host.querySelector('[data-testid="btn-quick-consumable-thanh_tam_tra"]') as HTMLButtonElement
    filledBtn.click()
    expect(usedIds).toEqual(['thanh_tam_tra'])

    // Depleted pinned slot (qty === 0): stays pinned dimmed with 0, left-click does NOT consume.
    const depletedEq = structuredClone(toRaw(mounted.state.equipment)) as typeof eq
    depletedEq.materials.thanh_tam_tra = 0
    mounted.state.equipment = depletedEq
    await nextTick()
    const depletedBtn = mounted.host.querySelector('[data-testid="btn-quick-consumable-thanh_tam_tra"]') as HTMLButtonElement
    expect(depletedBtn.classList.contains('is-depleted')).toBe(true)
    expect(depletedBtn.textContent).toContain('0')
    depletedBtn.click()
    expect(usedIds).toEqual(['thanh_tam_tra'])

    // Right-click opens picker with "Go" clear button; Escape closes it; corner edit button clears slot.
    depletedBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="btn-quickbar-clear-slot"]')?.textContent?.trim()).toBe('Gỡ')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="quickbar-picker-popover"]')).toBeNull()

    ;(mounted.host.querySelector('[data-testid="btn-quick-slot-edit-1"]') as HTMLButtonElement).click()
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="btn-quickbar-clear-slot"]') as HTMLButtonElement).click()
    await nextTick()
    expect(assignedCalls.at(-1)).toEqual({ slotIndex: 1, itemId: null })
    expect(mounted.host.querySelector('[data-testid="btn-quick-slot-empty-1"]')).not.toBeNull()

    expect(warnSpy.mock.calls.filter((c) => String(c[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
    mounted.unmount()
  })

  it('adds quickbar [4..7] assignment menu in StorageBagTab while preserving consume on left-click', async () => {
    const eq = createDefaultEquipmentSlice(0)
    eq.materials.kim_sang_duoc = 2
    eq.materials.thong_mach_dan = 4

    const emittedAssigns: Array<{ slotIndex: number; itemId: string | null }> = []
    const injectedAssigns: Array<{ slotIndex: number; itemId: string | null }> = []
    const v3Actions: unknown[] = []

    const mounted = mountReactive(
      StorageBagTab,
      {
        equipment: eq,
        activeSubTab: 'pills',
        onV3Action: (cmd: unknown) => v3Actions.push(cmd),
        onAssignQuickbarSlot: (slotIndex: number, itemId: string | null) => {
          emittedAssigns.push({ slotIndex, itemId })
          const next = structuredClone(toRaw(mounted.state.equipment)) as typeof eq
          assignEquipmentQuickbarSlot(next, slotIndex, itemId)
          mounted.state.equipment = next
        },
      },
      {
        provides: {
          'hkh:assignQuickbarSlot': (slotIndex: number, itemId: string | null) => {
            injectedAssigns.push({ slotIndex, itemId })
          },
        },
      },
    )
    await nextTick()

    // Non-combat pill (thong_mach_dan) has no quickbar pin button; combat pill (kim_sang_duoc) has one.
    expect(mounted.host.querySelector('[data-testid="btn-storage-quickbar-menu-thong_mach_dan"]')).toBeNull()
    const pinBtn = mounted.host.querySelector('[data-testid="btn-storage-quickbar-menu-kim_sang_duoc"]') as HTMLButtonElement
    expect(pinBtn).not.toBeNull()
    expect(pinBtn.textContent?.trim()).toBe('+')

    // Clicking the cell itself still triggers consume_food_wine.
    ;(mounted.host.querySelector('[data-testid="storage-item-kim_sang_duoc"]') as HTMLButtonElement).click()
    expect(v3Actions).toContainEqual({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId: 'kim_sang_duoc' })

    // Opening quickbar popover and clicking "Gan [5]" pins to slot index 1.
    pinBtn.click()
    await nextTick()
    const popover = document.body.querySelector('[data-testid="storage-quickbar-popover"]')
    expect(popover).not.toBeNull()
    const slot5Btn = popover!.querySelector('[data-testid="btn-storage-assign-slot-1"]') as HTMLButtonElement
    expect(slot5Btn.textContent).toContain('Gắn [5]')
    slot5Btn.click()
    await nextTick()

    expect(emittedAssigns).toEqual([{ slotIndex: 1, itemId: 'kim_sang_duoc' }])
    expect(injectedAssigns).toEqual([{ slotIndex: 1, itemId: 'kim_sang_duoc' }])
    expect(pinBtn.textContent?.trim()).toBe('[5]')

    // Reopening popover shows "Go" and clears the slot cleanly.
    pinBtn.click()
    await nextTick()
    const clearBtn = document.body.querySelector('[data-testid="btn-storage-clear-slot"]') as HTMLButtonElement
    expect(clearBtn.textContent?.trim()).toBe('Gỡ')
    clearBtn.click()
    await nextTick()
    expect(emittedAssigns.at(-1)).toEqual({ slotIndex: 1, itemId: null })
    expect(pinBtn.textContent?.trim()).toBe('+')

    mounted.unmount()
  })

  it('routes Digit4..Digit7 and F1..F4 hotkeys cleanly through assigned quickbar slots', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore(pinia)
    const toastStore = useUiNotificationStore(pinia)

    const eq = createDefaultEquipmentSlice(0)
    eq.materials.thanh_tam_tra = 2
    eq.materials.kim_sang_duoc = 0
    assignEquipmentQuickbarSlot(eq, 0, 'kim_sang_duoc')
    assignEquipmentQuickbarSlot(eq, 2, 'thanh_tam_tra')
    hudStore.equipment = eq

    const triggered: string[] = []
    const handlers = createWorldViewportInputHandlers({
      hudStore,
      toastStore,
      dockCollapsed: ref(true),
      poolPopoverOpen: ref(false),
      confirmReturnTitleOpen: ref(false),
      poolFeedbackKey: ref(null),
      poolFeedbackTone: ref(null),
      getCoordinator: () => null,
      getPhaserHost: () => null,
      dispatchWorldCommand: () => {},
      syncAllProjections: () => {},
      handleToggleDrawer: () => {},
      handleWorldNpcClick: () => {},
      handleRelayClick: () => {},
      handlePortalTrigger: () => {},
      handleIslandSpotClick: () => {},
      handleEncounterSpotClick: () => {},
      openRelayModal: () => {},
      selectGuidingTarget: () => {},
      harvestResourceNode: () => ({ ok: true }),
      triggerQuickConsumableSlot: (slotIndex) => {
        const entry = resolveQuickCombatConsumableForSlot(hudStore.equipment, slotIndex)
        if (entry) triggered.push(entry.itemId)
      },
    })

    // Slot 0 ([4]) has qty=0 -> no trigger; Slot 1 ([5]) unassigned -> no trigger; Slot 2 ([6]) -> thanh_tam_tra!
    handlers.handleGlobalKeydown(new KeyboardEvent('keydown', { code: 'Digit4', cancelable: true }))
    handlers.handleGlobalKeydown(new KeyboardEvent('keydown', { code: 'Digit5', cancelable: true }))
    handlers.handleGlobalKeydown(new KeyboardEvent('keydown', { code: 'Digit6', cancelable: true }))
    handlers.handleGlobalKeydown(new KeyboardEvent('keydown', { code: 'F4', cancelable: true }))
    expect(triggered).toEqual(['thanh_tam_tra'])

    // Numpad4..Numpad7 hotkeys also map onto quickbar slots 0..3.
    triggered.length = 0
    handlers.handleGlobalKeydown(new KeyboardEvent('keydown', { code: 'Numpad6', cancelable: true }))
    expect(triggered).toEqual(['thanh_tam_tra'])

    // Vue reactive Proxy objects must clone cleanly in fallback helpers without DataCloneError.
    const reactiveEq = reactive(createDefaultEquipmentSlice(0))
    reactiveEq.materials.kim_sang_duoc = 2
    const applied = applyQuickbarFallbackAssign(reactiveEq, 1, 'kim_sang_duoc', null)
    expect(applied?.slots).toEqual([null, 'kim_sang_duoc', null, null])
    const resynced = reactive(createDefaultEquipmentSlice(0))
    const patched = patchEquipmentWithFallbackQuickbar(resynced, applied?.slots ?? null)
    expect(patched?.quickbarSlotItemIds).toEqual([null, 'kim_sang_duoc', null, null])

    // Even if Save v3 projection already has a stale quickbarSlotItemIds array, session fallback must persist across syncM2Projection.
    const staleResync = reactive(createDefaultEquipmentSlice(0))
    staleResync.quickbarSlotItemIds = ['thanh_tam_tra', null, null, null]
    const patchedStale = patchEquipmentWithFallbackQuickbar(staleResync, applied?.slots ?? null)
    expect(patchedStale?.quickbarSlotItemIds).toEqual([null, 'kim_sang_duoc', null, null])
    expect(patchEquipmentWithFallbackQuickbar(patchedStale, applied?.slots ?? null)).toBeNull()

    // worldHudStore.syncM2State must clone equipment.quickbarSlotItemIds cleanly so store mutations cannot alias source slices.
    const slices = new SessionCoordinator().getDetachedSlices()
    const sourceEq = createDefaultEquipmentSlice(0)
    sourceEq.quickbarSlotItemIds = ['kim_sang_duoc', null, null, null]
    slices.equipment = sourceEq
    hudStore.syncM2State({
      slices,
      effectiveStatCap: 300,
      offlineMaxHours: 8,
      professionCooldownDaysLeft: 0,
    })
    expect(hudStore.equipment?.quickbarSlotItemIds).toEqual(['kim_sang_duoc', null, null, null])
    sourceEq.quickbarSlotItemIds[0] = null
    expect(hudStore.equipment?.quickbarSlotItemIds).toEqual(['kim_sang_duoc', null, null, null])
  })
})
