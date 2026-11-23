// @vitest-environment jsdom
import { createApp, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import EquipmentPanel from './EquipmentPanel.vue'
import MerchantPanel from './MerchantPanel.vue'

function mountPanel(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

function makeSampleEquipmentSlice(): EquipmentSlice {
  return {
    silver: 500,
    slotEnhanceLevels: { weapon: 2, helmet: 0, armor: 1, boots: 0, ring: 0, necklace: 0, mount: 0 },
    equipped: {
      weapon: {
        instanceId: 'eq_w_1',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'weapon',
        tierIndex: 0,
        rarity: 'common',
        baseModifiers: [],
        subAffixes: [],
        socketedGemId: 'liet_tam',
        isSetPieceProtected: false,
        origin: 'merchant',
      },
    },
    bag: [],
    overflowQueue: [],
    materials: {},
    ownedGems: {},
  }
}

describe('M2 equipment and merchant Vue panels', () => {
  it('mounts 7-slot EquipmentPanel (incl. mount) and MerchantPanel cleanly', () => {
    const mountedA = mountPanel(EquipmentPanel, {
      equipment: makeSampleEquipmentSlice(),
      setDefs: [],
      gemDefs: [],
    })
    expect(mountedA.host.querySelector('[data-testid="btn-enhance-mount"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="btn-unsocket-weapon"]')).not.toBeNull()
    expect(mountedA.host.textContent).toContain('500')
    mountedA.unmount()

    const mountedB = mountPanel(MerchantPanel, {
      entries: [],
      silver: 500,
      playerRealmId: 'postnatal',
    })
    expect(mountedB.host.querySelector('[data-testid="merchant-panel"]')).not.toBeNull()
    mountedB.unmount()
  })
})
