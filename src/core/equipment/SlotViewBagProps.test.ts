// @vitest-environment jsdom
// Tests for SlotView optional backgroundIcon, draggable, highlighted, and badgeTone props,
// plus useWorldM4Controller dynamic bag capacity precheck.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, nextTick, type Component } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SlotView from '@/components/common/SlotView.vue'
import { createWorldM4Controller } from '@/components/world/useWorldM4Controller'
import { EQUIPMENT_OVERFLOW_CAP, type EquipmentItemInstance } from '@/core/contracts/equipment'
import type { ConsignmentListing } from '@/core/contracts/professionEconomy'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import type { OnlineConsignmentServicePort } from '@/services/market/ConsignmentServiceFactory'
import { useWorldHudStore } from '@/stores/worldHudStore'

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

function makeGear(instanceId: string): EquipmentItemInstance {
  return createEquipmentItemInstance({
    instanceId,
    templateId: 'iron_dao_t0',
    nameKey: 'equipment.templates.iron_dao_t0.name',
    slotId: 'weapon',
    weaponType: 'saber',
    tierIndex: 0,
    rarity: 'common',
    origin: 'merchant',
  })
}

describe('SlotView extended props (Item 21/22) & useWorldM4Controller bag capacity', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('renders backgroundIcon watermark, forwards draggable & drag events cleanly, and supports highlighted/badgeTone', async () => {
    const events: string[] = []
    const mounted = mountNode(SlotView, {
      interactive: true,
      draggable: true,
      highlighted: true,
      backgroundIcon: '/assets/ui/wuxia-ui/controls/equipment-slot-weapon-v1.png',
      icon: '/assets/ui/wuxia-ui/controls/resource-jade-v1.png',
      cornerBadge: 'K',
      badgeTone: 'gold',
      label: 'Test Slot',
      onDragstart: () => events.push('dragstart'),
      onDragend: () => events.push('dragend'),
    })
    await nextTick()

    const btn = mounted.host.querySelector('button.wx-slot') as HTMLButtonElement
    expect(btn.getAttribute('draggable')).toBe('true')
    expect(btn.classList.contains('is-highlighted')).toBe(true)
    expect(btn.classList.contains('is-draggable')).toBe(true)

    const bgImg = mounted.host.querySelector('.wx-slot__bg-icon') as HTMLImageElement
    const fgImg = mounted.host.querySelector('.wx-slot__img') as HTMLImageElement
    expect(bgImg.getAttribute('src')).toBe('/assets/ui/wuxia-ui/controls/equipment-slot-weapon-v1.png')
    expect(bgImg.getAttribute('draggable')).toBe('false')
    expect(fgImg.getAttribute('draggable')).toBe('false')

    const badge = mounted.host.querySelector('.wx-slot__corner') as HTMLElement
    expect(badge.classList.contains('wx-slot__corner--gold')).toBe(true)
    expect(badge.getAttribute('data-badge-tone')).toBe('gold')

    btn.dispatchEvent(new Event('dragstart', { bubbles: true }))
    btn.dispatchEvent(new Event('dragend', { bubbles: true }))
    expect(events).toEqual(['dragstart', 'dragend'])

    mounted.unmount()

    // Empty slot with backgroundIcon suppresses fallback '*' monogram and omits draggable when false.
    const mountedEmpty = mountNode(SlotView, {
      interactive: true,
      empty: true,
      backgroundIcon: '/assets/ui/wuxia-ui/controls/equipment-slot-helmet-v1.png',
      label: 'Empty Helm',
    })
    await nextTick()
    const emptyBtn = mountedEmpty.host.querySelector('button.wx-slot') as HTMLButtonElement
    expect(emptyBtn.getAttribute('draggable')).toBeNull()
    expect(mountedEmpty.host.querySelector('.wx-slot__bg-icon')).not.toBeNull()
    expect(mountedEmpty.host.querySelector('.wx-slot__mono')).toBeNull()
    mountedEmpty.unmount()

    // Empty slot with draggable=true stays non-draggable and suppresses dragstart emit.
    const emptyDragEvents: string[] = []
    const mountedEmptyDraggable = mountNode(SlotView, {
      interactive: true,
      empty: true,
      draggable: true,
      label: 'Empty Draggable Guard',
      onDragstart: () => emptyDragEvents.push('dragstart'),
    })
    await nextTick()
    const emptyDragBtn = mountedEmptyDraggable.host.querySelector('button.wx-slot') as HTMLButtonElement
    expect(emptyDragBtn.getAttribute('draggable')).toBeNull()
    expect(emptyDragBtn.classList.contains('is-draggable')).toBe(false)
    emptyDragBtn.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
    expect(emptyDragEvents).toEqual([])
    mountedEmptyDraggable.unmount()

    // Semantic badgeTone='danger' applies class/data attr, and draggable=false does not cancel child dragstart.
    const mountedDanger = mountNode(SlotView, {
      interactive: true,
      draggable: false,
      cornerBadge: '!',
      badgeTone: 'danger',
      label: 'Non-Draggable Danger Slot',
    })
    await nextTick()
    const dangerBadge = mountedDanger.host.querySelector('.wx-slot__corner') as HTMLElement
    expect(dangerBadge.classList.contains('wx-slot__corner--danger')).toBe(true)
    expect(dangerBadge.getAttribute('data-badge-tone')).toBe('danger')
    const childDragEvent = new Event('dragstart', { bubbles: true, cancelable: true })
    dangerBadge.dispatchEvent(childDragEvent)
    expect(childDragEvent.defaultPrevented).toBe(false)
    mountedDanger.unmount()
  })

  it('respects unlockedBagPages capacity in useWorldM4Controller online purchase precheck', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.setAuthContext('login', 'buyer-1')
    const nowMs = 1_765_100_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    coord.bootOrRestore()

    const mockService = {
      fetchPlayerWallet: vi.fn(async () => ({
        ok: true as const,
        wallet: { userId: 'buyer-1', marketSilver: 2000, pendingEscrowSilver: 0, escrowExpiresAt: null },
      })),
      listActiveListings: vi.fn(async () => ({ ok: true as const, listings: [] })),
      listUnclaimedMail: vi.fn(async () => ({ ok: true as const, mail: [] })),
      syncUnifiedWallet: vi.fn(async (inp: { localSilver: number }) => ({
        ok: true as const,
        walletSilver: inp.localSilver,
      })),
      purchaseListing: vi.fn(async () => ({
        ok: true as const,
        listingId: 'lst-eq-page2',
        totalPriceSilver: 200,
        itemKind: 'equipment' as const,
        quantity: 1,
        itemPayload: { equipmentItem: makeGear('bought_page2') },
        walletSilver: 1800,
      })),
    } as unknown as OnlineConsignmentServicePort

    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
      consignmentService: mockService,
    })
    m4.syncM4Projection()

    const listing: ConsignmentListing = {
      listingId: 'lst-eq-page2',
      sellerId: 'other-seller',
      itemKind: 'equipment',
      quantity: 1,
      equipmentItem: makeGear('bought_page2'),
      unitPriceSilver: 200,
      totalPriceSilver: 200,
      depositSilver: 4,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + 86_400_000,
      status: 'active',
    }
    hudStore.applyOnlineMarketSnapshot([listing], [])

    // Page 1 (40 bag + 20 overflow) -> blocked as buyer_bag_full.
    const slices1 = coord.getDetachedSlices()
    slices1.equipment!.silver = 2000
    slices1.equipment!.unlockedBagPages = 1
    slices1.equipment!.bag = Array.from({ length: 40 }, (_, i) => makeGear(`p1_${i}`))
    slices1.equipment!.overflowQueue = Array.from({ length: EQUIPMENT_OVERFLOW_CAP }, (_, i) => makeGear(`ov_${i}`))
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: slices1 }, nowMs)
    const blocked = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'lst-eq-page2',
    })
    expect(blocked).toEqual({ ok: false, reason: 'buyer_bag_full' })

    // Unlock Page 2 (capacity 80) with same 40 bag + 20 overflow -> purchase precheck passes & delivers into bag!
    const slices2 = coord.getDetachedSlices()
    slices2.equipment!.unlockedBagPages = 2
    coord.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: slices2 }, nowMs)
    const allowed = await m4.executeOnlineMarketCommand(coord, {
      kind: 'market_buy_listing',
      listingId: 'lst-eq-page2',
    })
    expect(allowed.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.bag.some((i) => i.instanceId === 'bought_page2')).toBe(true)
  })
})
