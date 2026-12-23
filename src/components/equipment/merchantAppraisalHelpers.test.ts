// @vitest-environment jsdom
import { createApp, h } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { MerchantCatalogEntry } from '@/core/contracts/equipment'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import type { SelfCultivatedBaseStats } from '@/core/stats/SelfCultivatedStats'
import { REAL_HERBS_CATALOG } from '@/data/professions/realHerbsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldM6Controller } from '@/components/world/useWorldM6Controller'
import MerchantPanel from './MerchantPanel.vue'
import { buildMerchantComparisonRows } from './merchantAppraisalHelpers'

function makeTranslate() {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  return {
    i18n,
    t: (key: string, params?: Record<string, string | number>) =>
      i18n.global.t(key, params ?? {}),
    te: (key: string) => i18n.global.te(key),
  }
}

describe('Merchant appraisal & Convoy toast interpolation regression guards', () => {
  it('interpolates herb seed grow/yield/cost placeholders cleanly with zero raw braces', () => {
    const herb = REAL_HERBS_CATALOG[0]!
    const { t, te } = makeTranslate()
    const seedEntry: MerchantCatalogEntry = {
      entryId: `seed_${herb.seedId}`,
      entryKind: 'material',
      materialId: herb.seedId,
      templateId: herb.seedId,
      tierIndex: 0,
      baseModifiers: [],
      nameKey: herb.seedNameKey,
      rarity: 'common',
      silverPrice: 20,
    }
    const rows = buildMerchantComparisonRows(seedEntry, createDefaultEquipmentSlice(), t, te)
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      expect(row.label).not.toMatch(/\{[a-zA-Z0-9_]+\}/)
    }
    expect(rows[0]?.label).toContain(String(herb.growMinutes))
    expect(rows[1]?.label).toContain(`${herb.harvestYieldMin}-${herb.harvestYieldMax}`)
    expect(rows[2]?.label).toContain(String(herb.harvestHoatLuc))
  })

  it('passes selfCultivatedStats into MerchantPanel unarmed weapon comparison deltas', () => {
    const weaponEntry: MerchantCatalogEntry = {
      entryId: 'merch_sword_t0',
      entryKind: 'equipment',
      slotId: 'weapon',
      weaponType: 'sword',
      templateId: 'sword_starter_01',
      tierIndex: 0,
      baseModifiers: [],
      nameKey: 'equipment.slots.weapon',
      rarity: 'common',
      silverPrice: 80,
    }
    const highFistStats: SelfCultivatedBaseStats = {
      tiLi: 120,
      shenFa: 20,
      genGu: 20,
      neiLi: 100,
      zhiJue: 10,
      jingJue: 10,
      wuXing: 5,
      fuYuan: 5,
      lucCanSum: 280,
      weaponMasteries: { kiem: 0, dao: 0, con: 0, quyen: 150, amkhi: 0, amluat: 0 },
      highestWeaponMastery: 150,
    }
    const { i18n, t, te } = makeTranslate()
    const expectedRows = buildMerchantComparisonRows(
      weaponEntry,
      createDefaultEquipmentSlice(),
      t,
      te,
      [],
      highFistStats,
    )
    const defaultRows = buildMerchantComparisonRows(
      weaponEntry,
      createDefaultEquipmentSlice(),
      t,
      te,
      [],
    )
    expect(expectedRows[0]?.deltaText).not.toBe(defaultRows[0]?.deltaText)

    const host = document.createElement('div')
    const app = createApp({
      render: () =>
        h(MerchantPanel, {
          entries: [weaponEntry],
          silver: 500,
          playerRealmId: 'postnatal',
          equipment: createDefaultEquipmentSlice(),
          v3Contracts: {
            automaticRealm: { selfStats: highFistStats },
          } as never,
        }),
    }).use(i18n)
    app.mount(host)
    const appraisalText = host.querySelector('[data-testid="merchant-appraisal-card"]')?.textContent ?? ''
    expect(appraisalText).toContain(expectedRows[0]!.deltaText!)
    app.unmount()
  })

  it('populates {cost} and {cap} params when startEscortConvoy rejects with insufficient energy or daily cap', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore()
    const toastStore = useUiNotificationStore()
    let nextReason = 'insufficient_activity_energy'
    const fakeCoordinator = {
      startEscortConvoy: () => ({ ok: false, reason: nextReason }),
      getM6Snapshot: () => ({}) as never,
      timeAuthority: { now: () => 1_000 },
      getDetachedSlices: () => ({ world: { currentZoneId: 'town_gia_hung', position: { x: 0, y: 0 }, facing: 'south', unlockedZoneIds: [], unlockedRelayStationIds: [], storyFlags: {}, defeatedSpawns: {}, spawnKillCounts: {} } }),
      getActiveDungeonArena: () => null,
      getActiveEscortConvoy: () => null,
      getActiveSectExitTrial: () => null,
    }
    const ctrl = createWorldM6Controller({
      hudStore,
      getCoordinator: () => fakeCoordinator as never,
      onAfterMutation: () => {},
    })
    ctrl.startEscortConvoy('convoy_tier_normal')
    const energyToast = toastStore.toasts[toastStore.toasts.length - 1]
    expect(energyToast?.key).toBe('convoy.errors.insufficientEnergy')
    expect(energyToast?.params?.cost).toBe(25)

    nextReason = 'daily_convoy_cap_reached'
    ctrl.startEscortConvoy('convoy_tier_normal')
    const capToast = toastStore.toasts[toastStore.toasts.length - 1]
    expect(capToast?.key).toBe('convoy.errors.dailyCapReached')
    expect(capToast?.params?.cap).toBe(5)
  })
})
