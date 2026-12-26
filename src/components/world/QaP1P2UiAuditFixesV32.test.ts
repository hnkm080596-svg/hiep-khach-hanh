// @vitest-environment jsdom
// UI, controller, toast, and i18n regression tests covering Deep QA P1-1, P1-2, P1-7 (toast), P1-9,
// P2-1, P2-2 (i18n), P2-4, P2-5 (UI), and P2-6.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import EquipmentPanel from '@/components/equipment/EquipmentPanel.vue'
import QuestJournalTab from '@/components/jianghu/QuestJournalTab.vue'
import SectCodexCard from '@/components/sect/SectCodexCard.vue'
import AlchemyPoisonStationPanel from '@/components/world/AlchemyPoisonStationPanel.vue'
import HerbGardenStationSection from '@/components/world/HerbGardenStationSection.vue'
import { executeM2PanelActionDetailed } from '@/components/world/dispatchM2Action'
import { resolveM2ActionToast } from '@/components/world/dispatchM2Toast'
import { createWorldM4Controller } from '@/components/world/useWorldM4Controller'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { thieuLamModule } from '@/core/sect/modules/thieu_lam/thieuLamModule'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import type { OnlineConsignmentServicePort } from '@/services/market/ConsignmentServiceFactory'
import { useWorldHudStore } from '@/stores/worldHudStore'

function mountReactive(
  component: Component,
  propsObj: Record<string, unknown>,
  locale: 'vi' | 'en' = 'vi',
) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale,
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component as never, state) })
    .use(pinia)
    .use(i18n)
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('Deep QA P1 & P2 UI & Controller Audit Fixes (v3.2)', () => {
  it('[P1-1] renders AlchemyPoisonStationPanel with zero raw i18n keys and zero unresolved {placeholders} across vi & en', () => {
    const eq = createDefaultEquipmentSlice()
    eq.silver = 500
    eq.materials.cam_thao = 10
    eq.materials.tam_that = 10

    for (const locale of ['vi', 'en'] as const) {
      for (const profession of ['y_thuat', 'doc_thuat'] as const) {
        const mounted = mountReactive(
          AlchemyPoisonStationPanel,
          {
            profession,
            professionScore: 100,
            activityEnergy: 200,
            equipment: eq,
          },
          locale,
        )
        const text = mounted.host.textContent ?? ''
        expect(text).not.toContain('homestead.alchemy.')
        expect(text).not.toMatch(/\{[a-zA-Z0-9_]+\}/)
        expect(text.length).toBeGreaterThan(20)
        mounted.unmount()
      }
    }
  })

  it('[P1-2] restores returned material & equipment from claim_market_mail_v3 itemPayload via useWorldM4Controller without duplicating sold items', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.setAuthContext('login', 'user-test-1')
    const nowMs = 1_760_600_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    coord.bootOrRestore()

    const returnedBlade = createEquipmentItemInstance({
      instanceId: 'returned_blade_mail_99',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 0,
      rarity: 'epic',
      origin: 'crafted',
    })

    const mockService = {
      listActiveListings: vi.fn(async () => ({ ok: true as const, listings: [] })),
      listUnclaimedMail: vi.fn(async () => ({ ok: true as const, mail: [] })),
      fetchPlayerWallet: vi.fn(async () => ({ ok: true as const, wallet: { marketSilver: 0 } })),
      claimMarketMail: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          kind: 'expired_return',
          creditedSilver: 0,
          itemPayload: { materialId: 'quang_sat', quantity: 4 },
        })
        .mockResolvedValueOnce({
          ok: true,
          kind: 'expired_return',
          creditedSilver: 0,
          itemPayload: { equipmentItem: returnedBlade },
        })
        .mockResolvedValueOnce({
          ok: true,
          kind: 'sale_proceeds',
          creditedSilver: 320,
          itemPayload: { materialId: 'quang_sat', quantity: 99 },
        }),
    } as unknown as OnlineConsignmentServicePort

    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
      consignmentService: mockService,
    })

    const quangBefore = coord.getDetachedSlices().equipment!.materials.quang_sat ?? 0
    const resMat = await m4.executeOnlineMarketCommand(coord, { kind: 'market_claim_mail', mailId: 'mail-mat' })
    expect(resMat.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.materials.quang_sat).toBe(quangBefore + 4)

    const resEq = await m4.executeOnlineMarketCommand(coord, { kind: 'market_claim_mail', mailId: 'mail-eq' })
    expect(resEq.ok).toBe(true)
    expect(coord.getDetachedSlices().equipment!.bag.some((b) => b.instanceId === 'returned_blade_mail_99')).toBe(true)

    const resSale = await m4.executeOnlineMarketCommand(coord, { kind: 'market_claim_mail', mailId: 'mail-sale' })
    expect(resSale.ok).toBe(true)
    // Sold item must NOT be restored into StorageBag, and lifetimeMarketEarned must increase.
    expect(coord.getDetachedSlices().equipment!.materials.quang_sat).toBe(quangBefore + 4)
    expect(coord.getDetachedSlices().professionEconomy!.silverLedger.lifetimeMarketEarned).toBeGreaterThanOrEqual(320)
  })

  it('[P1-7] surfaces combat.errors.blockedInCombat warning toast when swapping equipment during combat', () => {
    const wallMs = 1_760_700_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.4,
    })
    coord.bootOrRestore()
    const enemy = coord.getSnapshot().enemies.find((e) => e.alive)!
    const slices = coord.getDetachedSlices()
    slices.world.position = { x: enemy.x - 40, y: enemy.y }
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)
    coord.dispatchCommand({ kind: 'select_target', actorId: enemy.id, engage: true })
    coord.dispatchCommand({ kind: 'cast_skill', slotId: 'auto' })
    coord.stepFrame(100)
    expect(coord.isInCombat()).toBe(true)

    const slotOutcome = executeM2PanelActionDetailed(coord, { kind: 'unequip_slot', slotId: 'weapon' }, 1)
    expect(slotOutcome).toEqual({ ok: false, reason: 'blocked_in_combat' })
    expect(resolveM2ActionToast({ kind: 'unequip_slot', slotId: 'weapon' }, slotOutcome)).toEqual({
      key: 'combat.errors.blockedInCombat',
      tone: 'warning',
      params: undefined,
    })

    const itemOutcome = executeM2PanelActionDetailed(coord, { kind: 'equip_item', instanceId: 'any_item' }, 2)
    expect(itemOutcome).toEqual({ ok: false, reason: 'blocked_in_combat' })
    expect(resolveM2ActionToast({ kind: 'equip_item', instanceId: 'any_item' }, itemOutcome)).toEqual({
      key: 'combat.errors.blockedInCombat',
      tone: 'warning',
      params: undefined,
    })
  })

  it('[P1-9] renders HerbGardenStationSection direct-launch two-pool Match-2 controls cleanly and enforces HL only, not the old daily quota', async () => {
    const mounted = mountReactive(HerbGardenStationSection, {
      sixArts: {
        y_thuat: { score: 60, exp: 0 },
        doc_thuat: { score: 0, exp: 0 },
        tuu_nghe: { score: 0, exp: 0 },
        cong_tuong: { score: 0, exp: 0 },
      },
      activityEnergy: 40,
      dailyRunCount: 0,
      dailyRunCap: 6,
    })

    const btn = () => mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-garden-match2-start"]')!
    expect(btn().disabled).toBe(false)
    expect(mounted.host.querySelector('[data-testid="garden-possible-drops"] [title="Cam Thảo"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-plant-herb-plot_1"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-garden-pool-herb"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-garden-pool-poison"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-garden-pool-crop_silk"]')).toBeNull()

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-garden-pool-poison"]')!.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="btn-garden-pool-poison"]')?.classList.contains('is-active')).toBe(true)

    // A stale daily counter does not restrict play; only actual remaining Activity Energy matters.
    mounted.state.dailyRunCount = 6
    await nextTick()
    expect(btn().disabled).toBe(false)
    mounted.state.activityEnergy = 9
    await nextTick()
    expect(btn().disabled).toBe(true)
    mounted.unmount()
  })

  it('[P2-1 + P2-2] displays natural-trigger Ky Ngo copy in QuestJournalTab and aligns ach_six_arts_adept copy to level 10', async () => {
    const wallMs = 1_760_800_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore()

    const mounted = mountReactive(QuestJournalTab, {
      m5Snapshot: coord.getM5Snapshot(),
      currentZoneId: 'zone_starter_courtyard',
      playerRealmId: 'postnatal',
      playerSectId: null,
      nowMs: wallMs,
    })
    const filterButtons = Array.from(mounted.host.querySelectorAll('button'))
    const randomBtn = filterButtons.find((b) => b.textContent?.includes('Kỳ Ngộ'))
    expect(randomBtn).toBeTruthy()
    randomBtn!.click()
    await nextTick()

    const text = mounted.host.textContent ?? ''
    expect(text).not.toContain('Thăm Dò Kỳ Ngộ')
    expect(text).not.toContain('Nhận Kỳ Ngộ')
    expect(text).toContain('Nhật Ký Giang Hồ')
    mounted.unmount()

    expect(viLocale.achievements.ach_six_arts_adept.desc).toContain('10')
    expect(en.achievements.ach_six_arts_adept.desc).toContain('10')
  })

  it('[P2-4] maps numeric V3 scroll quality (0..5) to distinct SlotView rarities in SectCodexCard and provides sects.errors parity', () => {
    const wallMs = 1_760_900_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
    })
    coord.bootOrRestore()

    const mounted = mountReactive(SectCodexCard, {
      content: thieuLamModule.content!,
      progression: coord.getDetachedSlices().progression!,
      v3CodexScrolls: thieuLamModule.heartMethods.v3CodexScrolls,
      ownedV3ScrollIds: [],
      contribution: 2_000,
      currentRankIndex: 3,
      ranks: thieuLamModule.ranksAndDuties,
      activeBranch: 'xuat_gia',
      codexBookIcon: '/assets/ui/wuxia-ui/icons/book.png',
    })

    // Ensure multiple distinct rarity styles are rendered rather than all falling back to common.
    const slotFrames = Array.from(mounted.host.querySelectorAll<HTMLElement>('.codex-row .wx-slot'))
    const distinctSignatures = new Set(
      slotFrames.map((el) => `${el.className}|${el.style.getPropertyValue('--slot-rarity-color')}`),
    )
    expect(slotFrames.length).toBeGreaterThanOrEqual(4)
    expect(distinctSignatures.size).toBeGreaterThan(1)
    mounted.unmount()

    const requiredErrorKeys = [
      'max_rank_reached',
      'lawful_exit_trial_required',
      'betrayed_sect_barred',
      'already_unlocked',
    ] as const
    for (const k of requiredErrorKeys) {
      expect((viLocale.sects.errors as Record<string, string>)[k]).toBeTruthy()
      expect((en.sects.errors as Record<string, string>)[k]).toBeTruthy()
    }
  })

  it('[P2-5] keeps StorageTooltipCard visible for Precious Minerals in EquipmentPanel when equipment reactive state mutates', async () => {
    const eq = createDefaultEquipmentSlice()
    eq.materials.han_thiet = 2

    const mounted = mountReactive(EquipmentPanel, {
      equipment: eq,
      playerRealmId: 'postnatal',
    })

    mounted.host.querySelector<HTMLButtonElement>('[data-testid="eq-tab-storage"]')!.click()
    await nextTick()

    const mineralCell = mounted.host.querySelector<HTMLElement>('[data-testid="storage-item-han_thiet"]')
    expect(mineralCell).not.toBeNull()
    mineralCell!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="storage-hover-tooltip"]')).not.toBeNull()

    // Trigger deep watcher on equipment.materials -> Mineral tooltip must NOT vanish!
    ;(mounted.state.equipment as typeof eq).materials.cam_thao = 1
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="storage-hover-tooltip"]')).not.toBeNull()
    mounted.unmount()
  })
})
