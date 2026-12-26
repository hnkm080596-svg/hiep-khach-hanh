// @vitest-environment jsdom
import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import { createPinia, setActivePinia } from 'pinia'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldM4Controller } from './useWorldM4Controller'
import CommerceHallPanel from './CommerceHallPanel.vue'
import viLocale from '@/locales/vi.json'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import { executeM2PanelActionDetailed } from './dispatchM2Action'
import { expect, it } from 'vitest'
import { createDefaultM2SaveV1Slices } from '@/services/save/SaveCoordinator'
import { creditMaterialWithStorageGuard } from '@/core/equipment/InventoryBagCatalog'
import { getStorageBagCapacity } from '@/core/equipment/EquipmentBagPageSystem'
import { MAX_STACK_AMOUNT } from '@/core/contracts/equipment'
import { createDefaultMartialSectRegistry } from '@/core/sect/defaultSectRegistry'
import { execPerformM4Action } from '@/core/orchestration/SessionM4Actions'
it('lets a solo player collect material overflow when P2P consignment is locked', () => {
  const nowMs = 1000000
  const slices = createDefaultM2SaveV1Slices(nowMs)
  const equipment = slices.equipment!
  const economy = slices.professionEconomy!
  equipment.materials = { iron_scrap: getStorageBagCapacity(equipment) * MAX_STACK_AMOUNT }
  const grant = creditMaterialWithStorageGuard(equipment, 'audit_material', 3, {
    economySlice: economy,
    nowMs,
  })
  expect(grant).toEqual({ addedToBag: 0, mailedOverflow: 3 })
  const mail = economy.marketMail[0]!
  delete equipment.materials.iron_scrap
  const claim = execPerformM4Action({
    slices,
    cmd: { kind: 'market_claim_mail', mailId: mail.mailId },
    sectRegistry: createDefaultMartialSectRegistry(),
    nowMs: nowMs + 1000,
  })

  expect(claim.ok).toBe(true)
  expect(equipment.materials.audit_material).toBe(3)
})

it('salvages via M2 into a full tab without scrap, claims once after reload and keeps P2P locked', () => {
  const c = new SessionCoordinator()
  c.bootOrRestore()
  const slices = c.getDetachedSlices()
  const eq = slices.equipment!
  eq.materials = { tinh_luyen_thiet: getStorageBagCapacity(eq) * MAX_STACK_AMOUNT }
  eq.bag.push(
    createEquipmentItemInstance({
      instanceId: 'overflow_blade',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 0,
      rarity: 'epic',
      origin: 'crafted',
    }),
  )
  const restore = (data: typeof slices) => {
    const now = c.timeAuthority.now()
    expect(c.restoreAndSettle({ version: 3, savedAtMs: now, slices: data }, now).restored).toBe(
      true,
    )
  }
  restore(slices)
  expect(
    executeM2PanelActionDetailed(c, { kind: 'dissolve_item', instanceId: 'overflow_blade' }, 1).ok,
  ).toBe(true)
  const saved = c.getDetachedSlices()
  const mail = saved.professionEconomy!.marketMail.find((m) => m.materialId === 'iron_scrap')!
  expect(mail.quantity).toBeGreaterThan(0)
  const claim = { kind: 'market_claim_mail', mailId: mail.mailId } as const
  expect(c.performM4Action(claim).reason).toBe('bag_full')
  expect(c.performM4Action({ kind: 'market_buy_listing', listingId: 'blocked' }).reason).toBe(
    'feature_not_open_yet',
  )
  delete saved.equipment!.materials.tinh_luyen_thiet
  mail.recipientId = 'other'
  restore(saved)
  expect(c.performM4Action(claim).ok).toBe(false)
  mail.recipientId = 'local_player'
  restore(saved)
  const pinia = createPinia()
  setActivePinia(pinia)
  const ctrl = createWorldM4Controller({
    hudStore: useWorldHudStore(),
    getCoordinator: () => c,
    onAfterMutation: () => {},
  })
  const host = document.createElement('div')
  const app = createApp(CommerceHallPanel, {
    entries: [],
    silver: eq.silver,
    playerRealmId: saved.player.realmId,
    m4Snapshot: c.getM4Snapshot(),
    m4NowMs: c.timeAuthority.now(),
    onM4Action: ctrl.handleM4Action,
  })
  app
    .use(pinia)
    .use(createI18n({ legacy: false, locale: 'vi', messages: { vi: viLocale } }))
    .mount(host)
  try {
    const button = host.querySelector<HTMLButtonElement>('[data-testid="claim-overflow-mail"]')
    expect(button).toBeTruthy()
    button!.click()
    expect(c.getDetachedSlices().equipment!.materials.iron_scrap).toBe(mail.quantity)
  } finally {
    app.unmount()
  }
  expect(c.restoreAndSettle(c.saveNow(), c.timeAuthority.now()).restored).toBe(true)
  expect(c.performM4Action(claim).ok).toBe(false)
  expect(c.getDetachedSlices().equipment!.materials.iron_scrap).toBe(mail.quantity)
})
