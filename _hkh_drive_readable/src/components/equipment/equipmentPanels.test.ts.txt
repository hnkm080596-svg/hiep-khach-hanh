// @vitest-environment jsdom
import { createApp, h, KeepAlive, nextTick, reactive, ref, type Component } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi as vitestVi } from 'vitest'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_PROTECTION_CAP,
  EQUIPMENT_SLOT_IDS,
  MATERIAL_BAG_SLOT_CAPACITY,
  type EquipmentSlice,
} from '@/core/contracts/equipment'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { createEquipmentItemInstance } from '@/data/equipment/gemsAndItemsCatalog'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import EquipmentPanel from './EquipmentPanel.vue'
import EquipmentTooltipCard from './EquipmentTooltipCard.vue'
import StorageTooltipCard from './StorageTooltipCard.vue'
import CongTuongForgePanel from './CongTuongForgePanel.vue'
import MerchantPanel from './MerchantPanel.vue'
import IslandStationModal from '@/components/world/IslandStationModal.vue'
import WorldM2DrawerHost from '@/components/world/WorldM2DrawerHost.vue'
import { executeM2PanelActionDetailed } from '@/components/world/dispatchM2Action'
import { resolveM2ActionToast } from '@/components/world/dispatchM2Toast'
import { buildStorageStacksForTab } from '@/core/equipment/InventoryBagCatalog'
import { executeRealEquipmentForge, LIVE_FORGE_REALM_TIERS } from '@/core/equipment/RealForgingSystem'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import {
  computeTooltipBoxStyle,
  resolveBlueprintPassiveDisplay,
  resolveItemTierOriginKey,
  resolveMineralDisplayDetails,
  resolveWeaponSlotArtUrl,
} from './equipmentUiHelpers'

function mountPanel(component: Component, props: Record<string, unknown>, keepAliveOpen?: { value: boolean }) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(props)
  const app = createApp({
    render: () =>
      keepAliveOpen
        ? h(KeepAlive, null, { default: () => (keepAliveOpen.value ? h(component as never, state) : null) })
        : h(component as never, state),
  })
    .use(pinia)
    .use(i18n)
  app.mount(host)
  return {
    host,
    state,
    t: (key: string, params?: Record<string, unknown>) =>
      params ? i18n.global.t(key, params) : i18n.global.t(key),
    unmount() {
      app.unmount()
      host.remove()
      for (const el of document.body.querySelectorAll(
        '.wx-confirm-backdrop, .bag-expand-popover, .bp-overflow-popover, [data-testid="equipment-hover-tooltip"]',
      )) {
        el.remove()
      }
    },
  }
}

function makeRichEquipmentSlice(): EquipmentSlice {
  const bag = Array.from({ length: 42 }, (_, idx) => {
    const isMasterwork = idx === 0
    const item = createEquipmentItemInstance({
      instanceId: `bag_item_${idx}`,
      templateId: idx % 2 === 0 ? 'iron_dao_t0' : 'starter_jian_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: idx === 0 ? 'weapon' : idx === 1 ? 'helmet' : 'armor',
      ...(idx === 0 ? { weaponType: 'saber' as const } : {}),
      tierIndex: idx % 4,
      rarity: idx === 0 ? 'legendary' : idx % 2 === 0 ? 'epic' : 'rare',
      origin: isMasterwork ? 'crafted' : 'merchant',
      ...(isMasterwork
        ? {
            tierOrigin: 'masterwork_blueprint' as const,
            blueprintId: 'bp_mw_nhan_linh_dao',
            blueprintPassiveId: 'trong_dao_pha_thuan',
            infusedMineralId: 'xich_viem_dong',
          }
        : {}),
    })
    if (idx === 2) item.locked = true
    return item
  })

  return {
    silver: 1_250,
    slotEnhanceLevels: { weapon: 3, helmet: 2, armor: 1, boots: 0, ring: 0, necklace: 0, mount: 0 },
    equipped: {
      weapon: {
        instanceId: 'eq_w_1',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'weapon',
        weaponType: 'saber',
        tierIndex: 0,
        rarity: 'rare',
        baseModifiers: [{ id: 'w1', sourceId: 'iron_dao_t0', sourceType: 'equipment', stat: 'might', flat: 28 }],
        subAffixes: [{ id: 'ws1', sourceId: 'iron_dao_t0', sourceType: 'equipment', stat: 'criticalRate', flat: 0.05 }],
        origin: 'crafted',
        tierOrigin: 'masterwork_blueprint',
        blueprintId: 'bp_mw_nhan_linh_dao',
        blueprintPassiveId: 'trong_dao_pha_thuan',
        infusedMineralId: 'xich_viem_dong',
      },
    },
    equipmentPages: { '0': {} },
    activeEquipmentPageIndex: 0,
    unlockedEquipmentPages: 1,
    mountState: { tier: 1, mountId: 'tuan_ma_thuong' },
    bag,
    overflowQueue: [
      createEquipmentItemInstance({
        instanceId: 'overflow_0',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'boots',
        tierIndex: 0,
        rarity: 'common',
        origin: 'merchant',
      }),
    ],
    materials: {
      quang_sat: 1_250,
      han_thiet: 1_005,
      iron_scrap: 9,
      thong_mach_dan: 4,
      bound_cuu_hoa_ngoc_lo_hoan: 2,
      thanh_tam_tra: 3,
      my_tuu_ngo_dao: 2,
    },
  }
}

function makeStubV3Contracts(): V3OwnerUiContractsBundle {
  return {
    equipmentSectMarket: {
      equipmentV3: {
        equipped: { weapon: { slotId: 'weapon' }, mount: { slotId: 'mount' } },
        resolvedWeapon: { weaponType: 'dao', weaponWeiLi: 88, bareHanded: false },
      },
    },
    sixArtsHomestead: {
      permanentFoodStatGained: 4,
    },
  } as unknown as V3OwnerUiContractsBundle
}

describe('M2 equipment, both bags (Trang Bi & Tru Vat), and merchant Vue panels', () => {
  it('mounts 7-slot Trang Bi paperdoll + 8x5 bag with zero Forge/Gem action buttons inside EquipmentPanel', async () => {
    const unequippedSlots: string[] = []
    const equippedIds: string[] = []
    const toggledLockIds: string[] = []
    const v3Cmds: V3KernelAction[] = []

    const mountedA = mountPanel(EquipmentPanel, {
      equipment: makeRichEquipmentSlice(),
      v3Contracts: makeStubV3Contracts(),
      onUnequipSlot: (slotId: string) => unequippedSlots.push(slotId),
      onEquipItem: (instanceId: string) => equippedIds.push(instanceId),
      onToggleItemLock: (instanceId: string) => toggledLockIds.push(instanceId),
      onV3Action: (cmd: V3KernelAction) => v3Cmds.push(cmd),
    })

    // Must NOT contain Enhance / Wash / Refine / Dissolve / Gem-socket controls inside EquipmentPanel.
    expect(mountedA.host.querySelector('[data-testid="btn-enhance-mount"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="btn-enhance-weapon"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="btn-unsocket-weapon"]')).toBeNull()

    // 2 canonical top tabs (Trang Bi & Tru Vat - zero Minh Ky UI, zero WeaponWeiLi pill, zero Set filter, zero header silver/CBP bar).
    expect(mountedA.host.querySelector('[data-testid="eq-tab-gear"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-tab-storage"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-tab-mingji"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="v3-weapon-weili-badge"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-bag-set-filter"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="chien-bao-pho-bar"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-silver-pill"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="storage-subtab-materials"]')).toBeNull()

    // Strictly 6 combat Paperdoll sockets; Mount via Ma Phu; 3-button [1][2][3] Chien Bao Pho inside paperdoll without caption.
    const combatSlots = EQUIPMENT_SLOT_IDS.filter((s) => s !== 'mount')
    for (const slotId of combatSlots) {
      expect(mountedA.host.querySelector(`[data-testid="paperdoll-slot-${slotId}"]`)).not.toBeNull()
    }
    expect(mountedA.host.querySelector('[data-testid="paperdoll-slot-mount"]')).toBeNull()
    const paperdoll = mountedA.host.querySelector('[data-testid="equipment-paperdoll"]')!
    expect(paperdoll.textContent).not.toContain('Chiến Bào Phổ')
    const cbpButtons = paperdoll.querySelectorAll('[data-testid^="btn-equip-page-"]')
    expect(cbpButtons.length).toBe(3)
    expect(paperdoll.querySelector('[data-testid="btn-unlock-equip-page"]')).toBeNull()
    expect(paperdoll.querySelector('[data-testid="btn-equip-page-0"]')?.getAttribute('data-state')).toBe('active')
    expect(paperdoll.querySelector('[data-testid="btn-equip-page-1"]')?.getAttribute('data-state')).toBe('locked_ineligible')
    expect(mountedA.host.querySelector('[data-testid="paperdoll-mount-summary"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="slot-enhance-helmet"]')?.textContent).toBe('+2')
    expect(mountedA.host.querySelector('[data-testid="forge-uses-weapon"]')?.textContent).toMatch(/\d+\/\d+/)
    expect(mountedA.host.querySelector('[data-testid="paperdoll-passive-effect-slot"]')).not.toBeNull()

    // Clicking an equipped slot unequips it; summary card renders compact V3 stats cleanly.
    ;(mountedA.host.querySelector('[data-testid="paperdoll-slot-weapon"]') as HTMLButtonElement).click()
    expect(unequippedSlots).toEqual(['weapon'])
    const summaryText = mountedA.host.querySelector('[data-testid="equipment-summary-card"]')?.textContent ?? ''
    expect(summaryText).toContain(vi.v3.char.detailStats.weaponWeiLi.label)

    // Right column: 8x5 = 40 cells per page, capacity 42/40 +, coin silver 1,250, bottom pager 1/2 + overflow popover.
    const bagGrid = mountedA.host.querySelector('[data-testid="eq-bag-grid"]')!
    expect(bagGrid.querySelectorAll('.bag-cell').length).toBe(40)
    expect(mountedA.host.querySelector('[data-testid="eq-bag-capacity"]')?.textContent).toContain(`42/${EQUIPMENT_BAG_SOFT_CAP}`)
    expect(mountedA.host.querySelector('[data-testid="eq-bag-expand-btn"]')).not.toBeNull()
    const bagSilverChip = mountedA.host.querySelector('[data-testid="eq-bag-silver"]')!
    expect(bagSilverChip.textContent).toContain('1,250')
    expect(bagSilverChip.textContent).not.toContain('Ngân Lượng')
    expect(bagSilverChip.querySelector('img')?.getAttribute('src')).toContain('resource-coin-v1')
    expect(mountedA.host.querySelector('[data-testid="eq-bag-bottom-pager"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-bag-overflow-strip"]')?.textContent).toContain(`1/${EQUIPMENT_OVERFLOW_CAP}`)
    ;(mountedA.host.querySelector('[data-testid="eq-bag-overflow-strip"]') as HTMLButtonElement).click()
    await nextTick()
    expect(document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="eq-bag-page-label"]')?.textContent).toBe('1/2')

    // Badges: manual lock on item 2 and zero set-protection shields.
    expect(mountedA.host.querySelector('[data-testid="badge-set-protected-bag_item_0"]')).toBeNull()
    expect(mountedA.host.querySelector('[data-testid="badge-locked-bag_item_2"]')).not.toBeNull()

    // Hover comparison tooltip against equipped weapon shows Tier Origin, WeaponWeiLi, Blueprint Passive, and Infused Mineral.
    const firstBagBtn = mountedA.host.querySelector('[data-testid="bag-item-bag_item_0"]') as HTMLButtonElement
    firstBagBtn.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    const tip = mountedA.host.querySelector('[data-testid="equipment-hover-tooltip"]')
    expect(tip).not.toBeNull()
    expect(tip?.textContent).toContain(vi.equipment.rarities.legendary)
    expect(tip?.textContent).toContain(vi.equipment.tooltip.weaponWeiLiLabel)
    expect(tip?.textContent).toContain(vi.equipment.tierOrigins.masterwork_blueprint)
    expect(tip?.textContent).toContain(vi.equipment.passives.trong_dao_pha_thuan.name)
    expect(tip?.textContent).toContain(vi.equipment.minerals.xich_viem_dong.name)
    expect(tip?.textContent).toContain(vi.equipment.tooltip.equippedCompareTitle)
    // Comparison card (idx === 1) must not repeat the click-to-equip action hint.
    expect(tip?.querySelectorAll('.eq-tip-hint').length).toBe(1)

    // Clicking bag item emits equipItem by default; toggling Lock Mode (cap 10) emits toggleItemLock instead.
    firstBagBtn.click()
    expect(equippedIds).toEqual(['bag_item_0'])

    const lockBtn = mountedA.host.querySelector('[data-testid="equipment-lock-mode-toggle"]') as HTMLButtonElement
    expect(lockBtn.textContent).toContain(`1/${EQUIPMENT_PROTECTION_CAP}`)
    lockBtn.click()
    await nextTick()
    firstBagBtn.click()
    expect(toggledLockIds).toEqual(['bag_item_0'])

    // Page navigation and slot filter (set filter removed for single-row toolbar).
    ;(mountedA.host.querySelector('[data-testid="eq-bag-page-next"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mountedA.host.querySelector('[data-testid="eq-bag-page-label"]')?.textContent).toBe('2/2')

    const slotSelect = mountedA.host.querySelector('[data-testid="eq-bag-slot-filter"]') as HTMLSelectElement
    slotSelect.value = 'helmet'
    slotSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(bagGrid.querySelectorAll('[data-testid^="bag-item-"]').length).toBe(1)
    expect(mountedA.host.querySelector('[data-testid="bag-item-bag_item_1"]')).not.toBeNull()

    mountedA.unmount()

    const mountedB = mountPanel(MerchantPanel, {
      entries: [
        {
          entryId: 'm_armor',
          templateId: 'leather_vest_t0',
          nameKey: 'equipment.templates.leather_vest_t0.name',
          slotId: 'armor',
          rarity: 'rare',
          tierIndex: 0,
          silverPrice: 120,
        },
      ],
      silver: 500,
      playerRealmId: 'postnatal',
    })
    expect(mountedB.host.querySelector('[data-testid="merchant-panel"]')).not.toBeNull()
    const merchImg = mountedB.host.querySelector<HTMLImageElement>('[data-testid="merchant-panel"] .wx-slot__img')
    expect(merchImg?.getAttribute('src')).toContain('/assets/ui/wuxia-ui/icons/items/equipment/armor_t0.png')
    mountedB.unmount()
  })

  it('renders Tru Vat Storage Bag (100 slot cap, 1,000/stack split, search/filter/tooltip & clickable consumables)', async () => {
    const v3Cmds: V3KernelAction[] = []
    const mounted = mountPanel(EquipmentPanel, {
      equipment: makeRichEquipmentSlice(),
      v3Contracts: makeStubV3Contracts(),
      onV3Action: (cmd: V3KernelAction) => v3Cmds.push(cmd),
    })

    ;(mounted.host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="storage-bag-tab"]')).not.toBeNull()
    expect(mounted.host.querySelector('.eq-header [data-testid="storage-subtab-materials"]')).not.toBeNull()
    expect(mounted.host.querySelector('.eq-header [data-testid="storage-subtab-pills"]')).not.toBeNull()
    expect(mounted.host.querySelector('.eq-header [data-testid="storage-subtab-food_wine"]')).not.toBeNull()
    expect(mounted.host.querySelector('.storage-head-bar')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="storage-kind-count"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="storage-grid"]')?.querySelectorAll('.storage-cell').length).toBe(70)
    expect(mounted.host.querySelector('[data-testid="storage-slot-capacity"]')?.textContent).toContain(
      `5/${MATERIAL_BAG_SLOT_CAPACITY}`,
    )
    expect(mounted.host.querySelector('[data-testid="storage-expand-btn"]')).not.toBeNull()
    const storageSilver = mounted.host.querySelector('[data-testid="storage-silver"]')!
    expect(storageSilver.textContent).toContain('1,250')
    expect(storageSilver.textContent).not.toContain('Ngân Lượng')
    expect(storageSilver.querySelector('img')?.getAttribute('src')).toContain('resource-coin-v1')
    expect(mounted.host.querySelector('[data-testid="storage-bottom-pager"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="storage-permanent-food-pill"]')?.textContent).toContain('4/12')

    // quang_sat (1,250) and han_thiet (1,005) split at 1,000/stack.
    expect(mounted.host.querySelector('[data-testid="storage-qty-quang_sat"]')?.textContent).toBe('1000')
    expect(mounted.host.querySelector('[data-testid="storage-qty-quang_sat#1"]')?.textContent).toBe('250')
    expect(mounted.host.querySelector('[data-testid="storage-qty-han_thiet"]')?.textContent).toBe('1000')
    expect(mounted.host.querySelector('[data-testid="storage-qty-han_thiet#1"]')?.textContent).toBe('5')

    // Focus Precious Mineral cell shows Storage tooltip with Mineral preview section.
    const mineralBtn = mounted.host.querySelector('[data-testid="storage-item-han_thiet"]') as HTMLButtonElement
    mineralBtn.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    const stTip = mounted.host.querySelector('[data-testid="storage-hover-tooltip"]')
    expect(stTip).not.toBeNull()
    expect(stTip?.textContent).toContain(vi.equipment.tooltip.mineralTitle)
    expect(stTip?.textContent).toContain(vi.equipment.minerals.han_thiet.name)

    // Category filter ('mineral') + search query filter cleanly.
    const catSelect = mounted.host.querySelector('[data-testid="storage-category-filter"]') as HTMLSelectElement
    catSelect.value = 'mineral'
    catSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(mounted.host.querySelectorAll('[data-testid^="storage-item-"]').length).toBe(2)

    catSelect.value = 'all'
    catSelect.dispatchEvent(new Event('change'))
    const searchInput = mounted.host.querySelector('[data-testid="storage-search-input"]') as HTMLInputElement
    searchInput.value = 'iron_scrap'
    searchInput.dispatchEvent(new Event('input'))
    await nextTick()
    expect(mounted.host.querySelectorAll('[data-testid^="storage-item-"]').length).toBe(1)
    expect(mounted.host.querySelector('[data-testid="storage-item-iron_scrap"]')).not.toBeNull()

    // Separate Pills (Dan Duoc) and Food/Wine (Tuu Thuc) sub-tabs render cleanly and omit no-op category sort.
    const matSortSelect = mounted.host.querySelector('[data-testid="storage-sort-select"]') as HTMLSelectElement
    expect(Array.from(matSortSelect.options).map((o) => o.value)).toContain('category')
    matSortSelect.value = 'category'
    matSortSelect.dispatchEvent(new Event('change'))
    await nextTick()
    ;(mounted.host.querySelector('[data-testid="storage-subtab-pills"]') as HTMLButtonElement).click()
    await nextTick()
    expect(Array.from(matSortSelect.options).map((o) => o.value)).not.toContain('category')
    expect(matSortSelect.value).toBe('default')
    expect(mounted.host.querySelector('[data-testid="storage-permanent-food-pill"]')?.textContent).toContain('4/12')
    expect(mounted.host.querySelector('[data-testid="storage-item-thong_mach_dan"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="storage-item-thanh_tam_tra"]')).toBeNull()

    ;(mounted.host.querySelector('[data-testid="storage-subtab-food_wine"]') as HTMLButtonElement).click()
    await nextTick()
    expect(Array.from(matSortSelect.options).map((o) => o.value)).not.toContain('category')
    expect(mounted.host.querySelector('[data-testid="storage-permanent-food-pill"]')?.textContent).toContain('4/12')
    expect(mounted.host.querySelector('[data-testid="storage-item-thong_mach_dan"]')).toBeNull()
    const teaBtn = mounted.host.querySelector('[data-testid="storage-item-thanh_tam_tra"]') as HTMLButtonElement
    expect(teaBtn).not.toBeNull()
    teaBtn.click()
    expect(v3Cmds).toContainEqual(
      expect.objectContaining({
        kind: 'six_arts_homestead_v3.consume_food_wine',
        itemId: 'thanh_tam_tra',
      }),
    )

    mounted.unmount()
  })

  it('clears equip tooltip on equip, renders Precious Mineral and Blueprint Passive cleanly, groups multi-stacks on amount sort, and shows consume feedback/errors', async () => {
    const slice = makeRichEquipmentSlice()
    slice.bag[0]!.tierOrigin = 'masterwork_blueprint'
    slice.bag[0]!.blueprintId = 'bp_mw_khong_tuoc_tram'
    slice.bag[0]!.blueprintPassiveId = 'tat_anh_doat_menh'
    slice.bag[0]!.infusedMineralId = 'van_thiet_sa'
    slice.materials = {
      ...slice.materials,
      my_tuu_ngo_dao: 2,
      thanh_tam_tra: 2,
      doan_bao_thach: 400,
    }
    const mounted = mountPanel(EquipmentPanel, {
      equipment: slice,
      v3Contracts: makeStubV3Contracts(),
      v3ActionError: null as string | null,
      onEquipItem: () => {
        mounted.state.equipment = { ...slice, bag: slice.bag.slice(1) }
      },
      onV3Action: (cmd: V3KernelAction) => {
        if (cmd.kind !== 'six_arts_homestead_v3.consume_food_wine') return
        if (cmd.itemId === 'my_tuu_ngo_dao') {
          mounted.state.v3ActionError = 'sect_precept_blocks_alcohol'
        } else if (cmd.itemId === 'thanh_tam_tra') {
          const currentEq = mounted.state.equipment as EquipmentSlice
          mounted.state.v3ActionError = null
          mounted.state.equipment = {
            ...currentEq,
            materials: {
              ...currentEq.materials,
              thanh_tam_tra: 1,
            },
          }
        }
      },
    })

    // 1. Focus infused item: renders Tier Origin, Blueprint Passive, and Precious Mineral cleanly; equip clears tooltip.
    const bag0 = mounted.host.querySelector('[data-testid="bag-item-bag_item_0"]') as HTMLButtonElement
    bag0.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    const tip = mounted.host.querySelector('[data-testid="equipment-hover-tooltip"]')
    expect(tip).not.toBeNull()
    expect(tip?.textContent).toContain(vi.equipment.tierOrigins.masterwork_blueprint)
    expect(tip?.textContent).toContain(vi.equipment.tooltip.mineralSectionLabel)
    expect(tip?.textContent).toContain(vi.equipment.minerals.van_thiet_sa.name)
    expect(tip?.textContent).toContain(vi.equipment.tooltip.mineralHeavyCritGrant)
    expect(tip?.textContent).toContain(vi.equipment.passives.tat_anh_doat_menh.name)
    expect(tip?.textContent).not.toContain('[T1]')

    bag0.click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="equipment-hover-tooltip"]')).toBeNull()

    // 2. Storage amount sort keeps split stacks of quang_sat adjacent (1000 before 250).
    ;(mounted.host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()
    const sortSelect = mounted.host.querySelector('[data-testid="storage-sort-select"]') as HTMLSelectElement
    sortSelect.value = 'amount'
    sortSelect.dispatchEvent(new Event('change'))
    await nextTick()
    const renderedIds = Array.from(mounted.host.querySelectorAll('[data-testid^="storage-item-"]')).map((el) =>
      el.getAttribute('data-testid'),
    )
    const idxA = renderedIds.indexOf('storage-item-quang_sat')
    const idxB = renderedIds.indexOf('storage-item-quang_sat#1')
    expect(idxA).toBeGreaterThanOrEqual(0)
    expect(idxB).toBe(idxA + 1)

    ;(mounted.host.querySelector('[data-testid="storage-sort-dir"]') as HTMLButtonElement).click()
    await nextTick()
    const ascIds = Array.from(mounted.host.querySelectorAll('[data-testid^="storage-item-"]')).map((el) =>
      el.getAttribute('data-testid'),
    )
    const ascA = ascIds.indexOf('storage-item-quang_sat')
    const ascB = ascIds.indexOf('storage-item-quang_sat#1')
    expect(ascA).toBeGreaterThanOrEqual(0)
    expect(ascB).toBe(ascA + 1)

    // 3. Alcohol blocked routes localized error feedback to Truyen Am (zero inline banner); tea success pushes notice.
    const notifyStore = useUiNotificationStore()
    ;(mounted.host.querySelector('[data-testid="storage-subtab-food_wine"]') as HTMLButtonElement).click()
    await nextTick()
    const wineBtn = mounted.host.querySelector('[data-testid="storage-item-my_tuu_ngo_dao"]') as HTMLButtonElement
    wineBtn.click()
    await nextTick()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="storage-consume-feedback"]')).toBeNull()
    expect(notifyStore.history.at(-1)?.text).toContain(
      vi.equipment.storage.errors.sect_precept_blocks_alcohol,
    )

    wineBtn.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.at(-1)?.text).toContain(
      vi.equipment.storage.errors.sect_precept_blocks_alcohol,
    )

    const teaBtn = mounted.host.querySelector('[data-testid="storage-item-thanh_tam_tra"]') as HTMLButtonElement
    teaBtn.click()
    await nextTick()
    await nextTick()
    expect(notifyStore.history.at(-1)?.text).toContain(
      vi.materials.thanh_tam_tra,
    )

    mounted.unmount()
  })

  it('renders CongTuongForgePanel with strictly 2 tabs (craft/enhance), provenance info, forge uses, and wash', async () => {
    const equipment = makeRichEquipmentSlice()
    const equippedWeapon = createEquipmentItemInstance({
      instanceId: 'eq_forge_w',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 1,
      rarity: 'legendary',
      origin: 'crafted',
      tierOrigin: 'masterwork_blueprint',
      blueprintId: 'bp_mw_nhan_linh_dao',
      blueprintPassiveId: 'trong_dao_pha_thuan',
      infusedMineralId: 'xich_viem_dong',
    })
    const bagWeapon = createEquipmentItemInstance({
      instanceId: 'bag_forge_w',
      templateId: 'iron_dao_t0',
      nameKey: 'equipment.templates.iron_dao_t0.name',
      slotId: 'weapon',
      weaponType: 'saber',
      tierIndex: 0,
      rarity: 'epic',
      origin: 'crafted',
      tierOrigin: 'basic_blueprint',
      blueprintId: 'bp_basic_weapon_postnatal',
    })
    equipment.equipped.weapon = equippedWeapon
    equipment.bag[0] = bagWeapon

    const washed: string[] = []
    const mounted = mountPanel(CongTuongForgePanel, {
      equipment,
      onWashItem(instanceId: string) {
        washed.push(instanceId)
      },
    })
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="forge-mode-craft"]')).toBeTruthy()
    expect(mounted.host.querySelector('[data-testid="forge-mode-enhance"]')).toBeTruthy()
    expect(mounted.host.querySelector('[data-testid="forge-mode-gems"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="forge-source-equipped"]')).toBeTruthy()
    expect(mounted.host.querySelector('[data-testid="forge-source-bag"]')).toBeTruthy()
    const durText = mounted.host.querySelector('[data-testid="forge-selected-durability"]')?.textContent ?? ''
    expect(durText).toContain(vi.equipment.tooltip.forgeUsesLabel)
    expect(durText).toContain(`${equippedWeapon.forgeUsesRemaining}/${equippedWeapon.forgeUsesTotal}`)
    const provText = mounted.host.querySelector('[data-testid="forge-provenance-section"]')?.textContent ?? ''
    expect(provText).toContain(vi.equipment.tierOrigins.masterwork_blueprint)
    expect(provText).toContain(vi.equipment.minerals.xich_viem_dong.name)

    ;(mounted.host.querySelector('[data-testid="btn-forge-wash"]') as HTMLButtonElement).click()
    await nextTick()
    expect(washed).toContain('eq_forge_w')

    ;(mounted.host.querySelector('[data-testid="forge-source-bag"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="forge-selected-durability"]')?.textContent).toContain(
      `${bagWeapon.forgeUsesRemaining}/${bagWeapon.forgeUsesTotal}`,
    )

    mounted.unmount()
  })

  it('clears hovered EquipmentTooltipCard and StorageTooltipCard when EquipmentPanel deactivates inside KeepAlive', async () => {
    const open = ref(true)
    const mounted = mountPanel(
      EquipmentPanel,
      {
        equipment: makeRichEquipmentSlice(),
        v3Contracts: makeStubV3Contracts(),
      },
      open,
    )
    await nextTick()

    const weaponBtn = mounted.host.querySelector('[data-testid="paperdoll-slot-weapon"]') as HTMLElement | null
    expect(weaponBtn).not.toBeNull()
    weaponBtn?.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(document.querySelector('[data-testid="equipment-hover-tooltip"]')).not.toBeNull()

    // Deactivate inside KeepAlive (simulating pressing Escape without moving the mouse), then reopen.
    open.value = false
    await nextTick()
    expect(document.querySelector('[data-testid="equipment-hover-tooltip"]')).toBeNull()

    open.value = true
    await nextTick()
    expect(document.querySelector('[data-testid="equipment-hover-tooltip"]')).toBeNull()

    mounted.unmount()
  })

  it('clamps tall EquipmentTooltipCard without clipping at 810px and 720px heights and renders StorageTooltipCard mineral info once', async () => {
    const style810 = computeTooltipBoxStyle({ left: 820, top: 320, width: 56, height: 56, stageWidth: 1440, stageHeight: 810 }, 666, 550)
    expect(Number.parseInt(style810.maxHeight!, 10)).toBeGreaterThanOrEqual(550)
    const style720 = computeTooltipBoxStyle({ left: 720, top: 320, width: 56, height: 56, stageWidth: 1280, stageHeight: 720 }, 666, 550)
    expect(Number.parseInt(style720.maxHeight!, 10)).toBeGreaterThanOrEqual(550)

    const mounted = mountPanel(EquipmentPanel, {
      equipment: makeRichEquipmentSlice(),
      v3Contracts: makeStubV3Contracts(),
    })
    ;(mounted.host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()
    const mineralBtn = mounted.host.querySelector('[data-testid="storage-item-han_thiet"]') as HTMLButtonElement
    mineralBtn.dispatchEvent(new FocusEvent('focus'))
    await nextTick()
    const tipText = mounted.host.querySelector('[data-testid="storage-hover-tooltip"]')?.textContent ?? ''
    const mineralDesc = vi.equipment.minerals.han_thiet.desc
    const occurrences = tipText.split(mineralDesc).length - 1
    expect(occurrences).toBe(1)
    mounted.unmount()
  })

  it('allows clicking locked higher-realm merchant slots for appraisal, renders weapon calligraphy subtitle, and emits zero intlify warnings', async () => {
    const warnSpy = vitestVi.spyOn(console, 'warn').mockImplementation(() => {})
    const bought: string[] = []
    const mounted = mountPanel(MerchantPanel, {
      entries: [
        {
          entryId: 'shop_postnatal_weapon_iron_blade',
          templateId: 'iron_dao_t0',
          nameKey: 'equipment.templates.iron_dao_t0.name',
          slotId: 'weapon',
          weaponType: 'saber',
          tierIndex: 0,
          rarity: 'common',
          silverPrice: 120,
          minRealmId: 'postnatal',
          baseModifiers: [],
        },
        {
          entryId: 'shop_innate_weapon_fine_jian',
          templateId: 'fine_jian_t1',
          nameKey: 'equipment.templates.fine_jian_t1.name',
          slotId: 'weapon',
          weaponType: 'sword',
          tierIndex: 1,
          rarity: 'rare',
          silverPrice: 1_200,
          minRealmId: 'innate',
          baseModifiers: [],
        },
      ],
      silver: 2_000,
      playerRealmId: 'postnatal',
      onBuyEntry: (id: string) => bought.push(id),
    })

    const appraisal = mounted.host.querySelector('[data-testid="merchant-appraisal-card"]')!
    expect(appraisal.textContent).toContain('Binh Khí')
    expect(appraisal.textContent).toContain('Đao')
    expect(appraisal.textContent).toContain('Phàm')

    const higherTierSlot = mounted.host.querySelector<HTMLButtonElement>('[data-testid="merchant-slot-shop_innate_weapon_fine_jian"]')!
    expect(higherTierSlot.classList.contains('is-locked')).toBe(false)
    expect(higherTierSlot.disabled).toBe(false)

    higherTierSlot.click()
    await nextTick()
    expect(higherTierSlot.classList.contains('is-selected')).toBe(true)
    expect(appraisal.textContent).toContain('Kiếm')

    const buyHigherBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-buy-shop_innate_weapon_fine_jian"]')!
    expect(buyHigherBtn.disabled).toBe(false)
    buyHigherBtn.click()
    expect(bought).toEqual(['shop_innate_weapon_fine_jian'])

    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
    mounted.unmount()
  })

  it('wires WorldM2DrawerHost Bag/Storage + Mo unlocks, renders Mount SlotView & inline headers, and distinguishes all 6 weapon silhouettes', async () => {
    const warnSpy = vitestVi.spyOn(console, 'warn').mockImplementation(() => {})
    const coord = new SessionCoordinator()
    coord.bootOrRestore(1_000_000)
    const seeded = coord.getDetachedSlices()
    seeded.player.realmId = 'great_grandmaster'
    if (seeded.unitStatsV3) {
      seeded.unitStatsV3.layer0BaseStats.genGu = 100
      seeded.unitStatsV3.layer0BaseStats.tiLi = 100
    }
    seeded.equipment!.silver = 15_000
    seeded.equipment!.mountState = { tier: 2, mountId: 'hoang_phieu_ma' }
    coord.restoreAndSettle({ version: 3, savedAtMs: 1_000_000, slices: seeded }, 1_000_000)

    const m2Messages: string[] = []
    const mounted = mountPanel(WorldM2DrawerHost as never, {
      activeDrawer: 'equipment' as const,
      equipment: coord.getDetachedSlices().equipment!,
      playerRealmId: 'great_grandmaster' as const,
      v3Contracts: coord.exportV3UiContracts('solo'),
      onAction: (action: unknown) => {
        const res = executeM2PanelActionDetailed(coord, action as never, 1_000_000)
        const toast = resolveM2ActionToast(action as never, res)
        if (toast) m2Messages.push(mounted.t(toast.key, toast.params ?? {}))
        mounted.state.equipment = coord.getDetachedSlices().equipment!
        mounted.state.v3Contracts = coord.exportV3UiContracts('solo')
      },
    })
    const { host } = mounted
    for (let i = 0; i < 40; i += 1) {
      await nextTick()
      if (host.querySelector('[data-testid="equipment-panel"]')) break
      await new Promise((r) => setTimeout(r, 10))
    }

    // Mount renders inside SlotView wrapper (Bac 2, never +0), opening Ma Phu on click.
    const mountSlot = host.querySelector('[data-testid="paperdoll-mount-summary"]')
    expect(mountSlot).not.toBeNull()
    expect(mountSlot?.querySelector('[data-testid="btn-open-ma-phu-from-paperdoll"]')).not.toBeNull()
    expect(mountSlot?.textContent).toContain('Bậc 2')
    expect(mountSlot?.textContent).not.toContain('+0')

    // 3-button Chien Bao Pho in Paperdoll: active / unlockable (dark) / locked_ineligible (gray) + ConfirmModal gate.
    expect(host.querySelector('[data-testid="chien-bao-pho-bar"]')).toBeNull()
    const btnP1 = host.querySelector('[data-testid="btn-equip-page-0"]') as HTMLButtonElement
    const btnP2 = host.querySelector('[data-testid="btn-equip-page-1"]') as HTMLButtonElement
    const btnP3 = host.querySelector('[data-testid="btn-equip-page-2"]') as HTMLButtonElement
    expect(btnP1.getAttribute('data-state')).toBe('active')
    expect(btnP2.getAttribute('data-state')).toBe('unlockable')
    expect(btnP3.getAttribute('data-state')).toBe('locked_ineligible')

    // Clicking locked Page 3 never spends silver or opens modal.
    btnP3.click()
    await nextTick()
    expect(document.body.querySelector('[data-testid="wx-confirm-modal"]')).toBeNull()
    expect(coord.getDetachedSlices().equipment!.silver).toBe(15_000)

    // Clicking unlockable Page 2 opens ConfirmModal; Cancel preserves Silver, Confirm spends 10,000 Silver.
    btnP2.click()
    await nextTick()
    const modal = document.body.querySelector('[data-testid="wx-confirm-modal"]')
    expect(modal).not.toBeNull()
    expect(modal?.textContent).toContain('10,000')
    ;(document.body.querySelector('[data-testid="wx-confirm-cancel"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(1)

    btnP2.click()
    await nextTick()
    ;(document.body.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(2)
    expect(coord.getDetachedSlices().equipment!.silver).toBe(5_000)
    expect(btnP2.getAttribute('data-state')).toBe('unlocked')
    expect(btnP3.getAttribute('data-state')).toBe('unlockable')

    // Equipment Bag +1 slot popover: 40 -> 41 (250 Silver), page 2 renders slot 40 open + slots 41..79 dimmed locked!
    expect(host.querySelector('[data-testid="eq-bag-capacity"]')?.textContent).toContain('/40')
    ;(host.querySelector('[data-testid="eq-bag-expand-btn"]') as HTMLButtonElement).click()
    await nextTick()
    const bagPopover = document.body.querySelector('[data-testid="bag-expand-popover"]')
    expect(bagPopover).not.toBeNull()
    expect(bagPopover?.textContent).toContain('41/160')
    expect(bagPopover?.textContent).toContain('250')
    ;(document.body.querySelector('[data-testid="btn-confirm-bag-expand"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="eq-bag-capacity"]')?.textContent).toContain('/41')
    expect(m2Messages.at(-1)).toBe('Đã mở rộng Túi Trang Bị lên 41 ô.')
    expect(host.querySelector('[data-testid="eq-bag-page-label"]')?.textContent).toBe('1/2')

    ;(host.querySelector('[data-testid="eq-bag-page-next"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="bag-empty-cell-0"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-testid^="bag-locked-cell-"]').length).toBe(39)
    const locked41 = host.querySelector('[data-testid="bag-locked-cell-41"]') as HTMLButtonElement
    locked41.click()
    await nextTick()
    const nextPopover = document.body.querySelector('[data-testid="bag-expand-popover"]')
    expect(nextPopover?.textContent).toContain('42/160')
    expect(nextPopover?.textContent).toContain('295')
    ;(document.body.querySelector('[data-testid="btn-cancel-bag-expand"]') as HTMLButtonElement).click()
    await nextTick()

    // Switch to Storage tab -> click + -> Confirm unlocks 70 -> 71 shared across subtabs!
    ;(host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="storage-slot-capacity"]')?.textContent).toContain('/70')
    ;(host.querySelector('[data-testid="storage-expand-btn"]') as HTMLButtonElement).click()
    await nextTick()
    const stPopover = document.body.querySelector('[data-testid="bag-expand-popover"]')
    expect(stPopover?.textContent).toContain('71/280')
    expect(stPopover?.textContent).toContain('250')
    ;(document.body.querySelector('[data-testid="btn-confirm-bag-expand"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="storage-slot-capacity"]')?.textContent).toContain('/71')
    expect(m2Messages.at(-1)).toBe('Đã mở rộng Kho Trữ Vật lên 71 ô.')
    ;(host.querySelector('[data-testid="storage-subtab-pills"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="storage-slot-capacity"]')?.textContent).toContain('/71')

    // Verify all 6 weapon silhouettes resolve distinct PNG URLs.
    const weaponUrls = (['sword', 'saber', 'spear_staff', 'fist', 'dual_dagger', 'hidden_flute'] as const).map((wk) =>
      resolveWeaponSlotArtUrl('weapon', wk),
    )
    expect(new Set(weaponUrls).size).toBe(6)

    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0] ?? '').includes('[intlify]'))
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
    mounted.unmount()
  })

  it('supports overflow hover tooltip teleport, quick reclaim expand, Escape isolation, Page 3 30k modal, and Storage Page 2 locked cells', async () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore(2_000_000)
    const seeded = coord.getDetachedSlices()
    seeded.player.realmId = 'great_grandmaster'
    if (seeded.unitStatsV3) {
      seeded.unitStatsV3.layer0BaseStats.genGu = 100
      seeded.unitStatsV3.layer0BaseStats.tiLi = 100
    }
    seeded.equipment!.silver = 36_000
    for (let i = 0; i < 40; i += 1) {
      seeded.equipment!.bag.push(
        createEquipmentItemInstance({
          instanceId: `full_bag_ui_${i}`,
          templateId: 'iron_dao_t0',
          nameKey: 'equipment.templates.iron_dao_t0.name',
          slotId: 'weapon',
          weaponType: 'saber',
          tierIndex: 0,
          rarity: 'common',
          origin: 'merchant',
        }),
      )
    }
    seeded.equipment!.overflowQueue.push(
      createEquipmentItemInstance({
        instanceId: 'ov_hover_item_1',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'weapon',
        weaponType: 'sword',
        tierIndex: 1,
        rarity: 'epic',
        origin: 'crafted',
      }),
      createEquipmentItemInstance({
        instanceId: 'ov_hover_item_2',
        templateId: 'iron_dao_t0',
        nameKey: 'equipment.templates.iron_dao_t0.name',
        slotId: 'armor',
        tierIndex: 0,
        rarity: 'rare',
        origin: 'merchant',
      }),
    )
    coord.restoreAndSettle({ version: 3, savedAtMs: 2_000_000, slices: seeded }, 2_000_000)

    const mounted = mountPanel(WorldM2DrawerHost as never, {
      activeDrawer: 'equipment' as const,
      equipment: coord.getDetachedSlices().equipment!,
      playerRealmId: 'great_grandmaster' as const,
      v3Contracts: coord.exportV3UiContracts('solo'),
      onAction: (action: unknown) => {
        executeM2PanelActionDetailed(coord, action as never, 2_000_000)
        mounted.state.equipment = coord.getDetachedSlices().equipment!
        mounted.state.v3Contracts = coord.exportV3UiContracts('solo')
      },
    })
    const { host } = mounted
    for (let i = 0; i < 40; i += 1) {
      await nextTick()
      if (host.querySelector('[data-testid="equipment-panel"]')) break
      await new Promise((r) => setTimeout(r, 10))
    }

    // 1. Toggle bag-expand-popover on same anchor + Escape closes only popover without bubbling preventDefault check.
    const expandBtn = host.querySelector('[data-testid="eq-bag-expand-btn"]') as HTMLButtonElement
    expandBtn.click()
    await nextTick()
    expect(document.body.querySelector('[data-testid="bag-expand-popover"]')).not.toBeNull()
    expandBtn.click()
    await nextTick()
    expect(document.body.querySelector('[data-testid="bag-expand-popover"]')).toBeNull()

    expandBtn.click()
    await nextTick()
    expect(document.body.querySelector('[data-testid="bag-expand-popover"]')).not.toBeNull()
    const escEvent = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true, bubbles: true })
    window.dispatchEvent(escEvent)
    await nextTick()
    expect(escEvent.defaultPrevented).toBe(true)
    expect(document.body.querySelector('[data-testid="bag-expand-popover"]')).toBeNull()

    // 2. Overflow strip -> popover -> hover slot mounts teleported z=160 tooltip -> quick reclaim buys +1 slot & drains 1 item.
    const ovStrip = host.querySelector('[data-testid="eq-bag-overflow-strip"]') as HTMLButtonElement
    expect(ovStrip).not.toBeNull()
    ovStrip.click()
    await nextTick()
    const ovPopover = document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')
    expect(ovPopover).not.toBeNull()
    const ovSlot = ovPopover!.querySelector('.wx-slot') as HTMLElement
    ovSlot.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    const teleportedTip = document.body.querySelector(':scope > [data-testid="equipment-hover-tooltip"]')
    expect(teleportedTip).not.toBeNull()
    expect(teleportedTip?.classList.contains('is-teleported')).toBe(true)
    expect(teleportedTip?.textContent).toContain('Giải phóng chỗ trong Túi Trang Bị')

    const ovExpandBtn = ovPopover!.querySelector('[data-testid="btn-overflow-expand-bag"]') as HTMLButtonElement
    expect(ovExpandBtn.disabled).toBe(false)
    ovExpandBtn.click()
    await nextTick()
    expect(coord.getDetachedSlices().equipment!.unlockedBagSlots).toBe(41)
    expect(coord.getDetachedSlices().equipment!.bag).toHaveLength(41)
    expect(coord.getDetachedSlices().equipment!.overflowQueue).toHaveLength(1)

    // 3. Page 2 (10,000) -> Page 3 (30,000, shortfall warning first when < 30k, then funded Confirm).
    ;(host.querySelector('[data-testid="btn-equip-page-1"]') as HTMLButtonElement).click()
    await nextTick()
    ;(document.body.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(2)

    // Silver is 25,500 (< 30,000) -> Page 3 ConfirmModal displays insufficient-silver bullet.
    ;(host.querySelector('[data-testid="btn-equip-page-2"]') as HTMLButtonElement).click()
    await nextTick()
    const p3ModalShort = document.body.querySelector('[data-testid="wx-confirm-modal"]')
    expect(p3ModalShort?.textContent).toContain('30,000')
    expect(p3ModalShort?.textContent).toContain('Chưa đủ ngân lượng')
    ;(document.body.querySelector('[data-testid="wx-confirm-cancel"]') as HTMLButtonElement).click()
    await nextTick()

    const s2 = coord.getDetachedSlices()
    s2.equipment!.silver = 40_000
    coord.restoreAndSettle({ version: 3, savedAtMs: 2_000_100, slices: s2 }, 2_000_100)
    mounted.state.equipment = coord.getDetachedSlices().equipment!
    await nextTick()

    ;(host.querySelector('[data-testid="btn-equip-page-2"]') as HTMLButtonElement).click()
    await nextTick()
    ;(document.body.querySelector('[data-testid="wx-confirm-accept"]') as HTMLButtonElement).click()
    await nextTick()
    expect(coord.getDetachedSlices().equipment!.unlockedEquipmentPages).toBe(3)
    expect(coord.getDetachedSlices().equipment!.silver).toBe(10_000)

    // 4. Storage Page 2 after +1 slot (70 -> 71) shows 69 dimmed locked slots (`storage-locked-cell-71..139`).
    ;(host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()
    ;(host.querySelector('[data-testid="storage-expand-btn"]') as HTMLButtonElement).click()
    await nextTick()
    ;(document.body.querySelector('[data-testid="btn-confirm-bag-expand"]') as HTMLButtonElement).click()
    await nextTick()
    ;(host.querySelector('[data-testid="storage-page-next"]') as HTMLButtonElement).click()
    await nextTick()
    expect(host.querySelector('[data-testid="storage-empty-cell-0"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-testid^="storage-locked-cell-"]').length).toBe(69)

    mounted.unmount()
  })

  it('keeps BagBottomPager nav, overflow pill, and Escape/disabled states consistent across Balo and Tru Vat', async () => {
    const mounted = mountPanel(EquipmentPanel, {
      equipment: makeRichEquipmentSlice(),
      v3Contracts: makeStubV3Contracts(),
    })
    await nextTick()

    const bagGrid = mounted.host.querySelector('[data-testid="eq-bag-grid"]')!
    expect(bagGrid.classList.contains('hkh-bag-grid')).toBe(true)
    expect(bagGrid.querySelectorAll('.bag-cell').length).toBe(40)

    const bagPager = mounted.host.querySelector('[data-testid="eq-bag-bottom-pager"]')!
    expect(bagPager.classList.contains('bag-bottom-pager')).toBe(true)
    expect(bagPager.querySelector('.bp-nav')).not.toBeNull()
    const bagPrev = mounted.host.querySelector('[data-testid="eq-bag-page-prev"]') as HTMLButtonElement
    const bagNext = mounted.host.querySelector('[data-testid="eq-bag-page-next"]') as HTMLButtonElement
    const bagLabel = mounted.host.querySelector('[data-testid="eq-bag-page-label"]')!
    expect(bagLabel.textContent).toBe('1/2')
    expect(bagPrev.disabled).toBe(true)
    expect(bagNext.disabled).toBe(false)

    const ovStrip = bagPager.querySelector('.bp-right > [data-testid="eq-bag-overflow-strip"]') as HTMLButtonElement
    expect(ovStrip).not.toBeNull()
    ovStrip.click()
    await nextTick()
    const ovPop = document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')
    expect(ovPop).not.toBeNull()
    const ovSlot = ovPop!.querySelector('.wx-slot') as HTMLElement
    ovSlot.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(document.body.querySelector('[data-testid="equipment-hover-tooltip"]')).not.toBeNull()
    const esc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true, bubbles: true })
    window.dispatchEvent(esc)
    await nextTick()
    expect(esc.defaultPrevented).toBe(true)
    expect(document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')).toBeNull()
    expect(document.body.querySelector('[data-testid="equipment-hover-tooltip"]')).toBeNull()

    // Outside click also closes overflow popover and clears hovered overflow tooltip.
    ovStrip.click()
    await nextTick()
    const ovPop2 = document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')
    expect(ovPop2).not.toBeNull()
    ;(ovPop2!.querySelector('.wx-slot') as HTMLElement).dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
    await nextTick()
    expect(document.body.querySelector('[data-testid="equipment-hover-tooltip"]')).not.toBeNull()
    bagGrid.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(document.body.querySelector('[data-testid="eq-bag-overflow-popover"]')).toBeNull()
    expect(document.body.querySelector('[data-testid="equipment-hover-tooltip"]')).toBeNull()

    bagNext.click()
    await nextTick()
    expect(bagLabel.textContent).toBe('2/2')
    expect(bagPrev.disabled).toBe(false)
    expect(bagNext.disabled).toBe(true)
    bagPrev.click()
    await nextTick()
    expect(bagLabel.textContent).toBe('1/2')

    ;(mounted.host.querySelector('[data-testid="eq-tab-storage"]') as HTMLButtonElement).click()
    await nextTick()

    const storageGrid = mounted.host.querySelector('[data-testid="storage-grid"]')!
    expect(storageGrid.classList.contains('hkh-bag-grid')).toBe(true)
    expect(storageGrid.querySelectorAll('.storage-cell').length).toBe(70)
    const storagePager = mounted.host.querySelector('[data-testid="storage-bottom-pager"]')!
    expect(storagePager.classList.contains('bag-bottom-pager')).toBe(true)
    expect(storagePager.querySelector('.bp-nav')).not.toBeNull()
    expect(storagePager.querySelector('[data-testid="eq-bag-overflow-strip"]')).toBeNull()
    const stPrev = mounted.host.querySelector('[data-testid="storage-page-prev"]') as HTMLButtonElement
    const stNext = mounted.host.querySelector('[data-testid="storage-page-next"]') as HTMLButtonElement
    expect(mounted.host.querySelector('[data-testid="storage-page-label"]')?.textContent).toBe('1/1')
    expect(stPrev.disabled).toBe(true)
    expect(stNext.disabled).toBe(true)

    mounted.unmount()
  })

  it('displays Cong Tuong EXP progress + craft-only note and accurate IslandStationModal EXP/decimal stats', async () => {
    const warnSpy = vitestVi.spyOn(console, 'warn').mockImplementation(() => {})
    const session = new SessionCoordinator({ random: () => 0.4 })
    session.startNewCharacter({
      characterName: 'Tho Ren',
      originId: 'vo_gia',
      gender: 'male',
      wuXing: 6,
      fuYuan: 4,
      hairId: 'default',
      outfitId: 'default',
    })
    const v3 = session.exportV3UiContracts('solo')
    const contractsWithArts = {
      ...v3,
      unitStats: {
        ...v3.unitStats,
        layer0Summary: {
          ...(v3.unitStats.layer0Summary ?? {}),
          layer0BaseStats: { tiLi: 6.85, shenFa: 4, genGu: 5, neiLi: 3.4, zhiJue: 2, jingJue: 1, wuXing: 10, fuYuan: 10 },
          layer0WeaponMasteries: { kiem: 4.85, dao: 0, con: 0, quyen: 5, amkhi: 0, amluat: 0 },
        },
      },
      sixArtsHomestead: {
        ...(v3.sixArtsHomestead ?? {}),
        sixArts: {
          cong_tuong: { score: 12, exp: 45 },
          cam_nghe: { score: 7, exp: 82 },
          ky_nghe: { score: 0, exp: 0 },
          y_thuat: { score: 3, exp: 15 },
          doc_thuat: { score: 0, exp: 0 },
          tuu_nghe: { score: 0, exp: 0 },
        },
      },
    } as unknown as V3OwnerUiContractsBundle
    const eq = session.getDetachedSlices().equipment!

    const forgeMounted = mountPanel(CongTuongForgePanel, {
      equipment: eq,
      currentZoneId: 'du_tien_dao',
      v3Contracts: contractsWithArts,
    })
    await nextTick()
    const forgeScoreTxt = forgeMounted.host.querySelector('[data-testid="forge-cong-tuong-score"]')?.textContent ?? ''
    expect(forgeScoreTxt).toContain('Bậc 1/10 · Học Đồ')
    expect(forgeScoreTxt).not.toContain('/ 200')
    expect(forgeScoreTxt).not.toContain('Cấp')
    expect(forgeScoreTxt).not.toContain('KN')
    const expFill = forgeMounted.host.querySelector('[data-testid="forge-cong-tuong-exp-bar"] div') as HTMLElement | null
    expect(expFill?.style.width).toBe('62%')
    expect(forgeMounted.host.querySelector('[data-testid="forge-craft-only-exp-note"]')?.textContent).toContain('0 KN')
    forgeMounted.unmount()

    const camDai = mountPanel(IslandStationModal, {
      spotId: 'art_cam_nghe',
      v3Contracts: contractsWithArts,
      equipment: eq,
      nowMs: 1_760_000_000_000,
    })
    await nextTick()
    const camDaiScoreTxt = camDai.host.querySelector('[data-testid="island-station-six-art-score"]')?.textContent ?? ''
    expect(camDaiScoreTxt).toContain('Bậc 1/10 · Nhập Môn')
    expect(camDaiScoreTxt).not.toContain('/ 200')
    expect(camDaiScoreTxt).not.toContain('Cấp')
    expect(camDaiScoreTxt).not.toContain('KN')
    expect(camDai.host.querySelector('[data-testid="island-station-six-art-exp-bar"]')).not.toBeNull()
    camDai.unmount()

    const alchemyProps = reactive<Record<string, unknown>>({
      spotId: 'art_y_thuat',
      v3Contracts: contractsWithArts,
      equipment: eq,
      nowMs: 1_760_000_000_000,
      statusKey: null,
    })
    const alchemy = mountPanel(IslandStationModal, alchemyProps)
    await nextTick()
    const alchemyScoreTxt = alchemy.host.querySelector('[data-testid="island-station-six-art-score"]')?.textContent ?? ''
    expect(alchemyScoreTxt).toContain('Bậc 1/10 · Nhập Môn')
    expect(alchemyScoreTxt).not.toContain('/ 200')
    expect(alchemyScoreTxt).not.toContain('Cấp')
    expect(alchemyScoreTxt).not.toContain('KN')
    expect(alchemy.host.querySelector('[data-testid="island-station-six-art-exp-bar"]')).not.toBeNull()
    const hud = useWorldHudStore()
    hud.setHomesteadStatusKey('homestead.errors.stat_at_cap')
    alchemyProps.statusKey = 'homestead.errors.stat_at_cap'
    await nextTick()
    const notify = useUiNotificationStore()
    expect(notify.history.some((e) => e.tone === 'warning' && e.channel === 'system')).toBe(true)
    alchemy.unmount()

    const garden = mountPanel(IslandStationModal, {
      spotId: 'art_trong_duoc',
      v3Contracts: contractsWithArts,
      equipment: eq,
      nowMs: 1_760_000_000_000,
    })
    await nextTick()
    expect(garden.host.querySelector('[data-testid="island-station-six-art-score"]')).toBeNull()
    garden.unmount()

    const drill = mountPanel(IslandStationModal, {
      spotId: 'drill_nganh_cong',
      v3Contracts: contractsWithArts,
      equipment: eq,
      nowMs: 1_760_000_000_000,
    })
    await nextTick()
    expect(drill.host.textContent).toContain('6.8')
    drill.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) => String(args[0]).includes('[intlify]'))
    expect(intlifyWarns).toHaveLength(0)
    warnSpy.mockRestore()
  })

  it('renders Precious Mineral and Masterwork Blueprint details cleanly across EquipmentTooltipCard and StorageTooltipCard', async () => {
    const slice = makeRichEquipmentSlice()
    slice.materials = {
      ...slice.materials,
      to_bang_tam: 5,
      van_thiet_sa: 3,
      thanh_ngoc_tuy: 3,
      bp_mw_khong_tuoc_tram: 1,
    }
    const baseItem = slice.bag[0]!
    const anchorRect = { left: 100, top: 100, width: 48, height: 48, stageWidth: 1280, stageHeight: 720 }

    const toBangTamItem = {
      ...baseItem,
      tierIndex: 1,
      tierOrigin: 'basic_blueprint' as const,
      blueprintId: 'bp_basic_armor_innate',
      blueprintPassiveId: undefined,
      infusedMineralId: 'to_bang_tam',
    }
    const tipToBangTam = mountPanel(EquipmentTooltipCard, {
      hover: { item: toBangTamItem, fromBag: true, anchorRect },
      equipment: slice,
    })
    await nextTick()
    const toBangTamText = tipToBangTam.host.textContent ?? ''
    expect(toBangTamText).toContain(vi.equipment.minerals.to_bang_tam.name)
    expect(toBangTamText).toContain('Né Tránh')
    expect(toBangTamText).toContain('+3%')
    expect(toBangTamText).toContain('+1.5%')
    expect(toBangTamText).not.toMatch(/\[T[1-4]\]/)
    tipToBangTam.unmount()

    const vanThietItem = {
      ...baseItem,
      tierIndex: 2,
      tierOrigin: 'masterwork_blueprint' as const,
      blueprintId: 'bp_mw_khong_tuoc_tram',
      blueprintPassiveId: 'tat_anh_doat_menh',
      infusedMineralId: 'van_thiet_sa',
    }
    const tipVanThiet = mountPanel(EquipmentTooltipCard, {
      hover: { item: vanThietItem, fromBag: true, anchorRect },
      equipment: slice,
    })
    await nextTick()
    const vanThietText = tipVanThiet.host.textContent ?? ''
    expect(vanThietText).toContain(vi.equipment.minerals.van_thiet_sa.name)
    expect(vanThietText).toContain('+6%')
    expect(vanThietText).toContain(vi.equipment.tooltip.mineralHeavyCritGrant)
    expect(vanThietText).toContain(vi.equipment.passives.tat_anh_doat_menh.name)
    tipVanThiet.unmount()

    const { stacks } = buildStorageStacksForTab({
      equipment: slice,
      tab: 'materials',
    })
    const checkStorageCell = async (matId: string, expectedTokens: readonly string[]) => {
      const cell = stacks.find((s) => s.meta.id === matId)
      expect(cell).toBeDefined()
      const st = mountPanel(StorageTooltipCard, { hover: { cell: cell!, anchorRect } })
      await nextTick()
      const txt = st.host.textContent ?? ''
      for (const tok of expectedTokens) expect(txt).toContain(tok)
      st.unmount()
    }
    await checkStorageCell('to_bang_tam', [vi.equipment.tooltip.mineralTitle, vi.equipment.minerals.to_bang_tam.name, '+2%'])
    await checkStorageCell('van_thiet_sa', [vi.equipment.tooltip.mineralTitle, vi.equipment.tooltip.mineralHeavyCritGrant])
    await checkStorageCell('thanh_ngoc_tuy', [vi.equipment.tooltip.mineralTitle, vi.v3.equipment.statLabels.attackSpeedPct])
    await checkStorageCell('bp_mw_khong_tuoc_tram', [
      vi.equipment.tooltip.blueprintTitle,
      vi.equipment.tierOrigins.masterwork_blueprint,
      vi.equipment.passives.tat_anh_doat_menh.name,
    ])

    // Non-finite tierIndex safely clamps to postnatal (tierIndex 0) instead of producing NaN.
    const nanMineralInfo = resolveMineralDisplayDetails('to_bang_tam', Number.NaN, 'boots')
    expect(nanMineralInfo).not.toBeNull()
    expect(nanMineralInfo?.pianxiangVal).toBe(3)
    expect(nanMineralInfo?.statRows.length).toBeGreaterThan(0)
    expect(resolveItemTierOriginKey({ origin: 'crafted', tierOrigin: 'masterwork_blueprint' })).toBe(
      'equipment.tierOrigins.masterwork_blueprint',
    )
    expect(resolveBlueprintPassiveDisplay('tat_anh_doat_menh')?.nameKey).toBe(
      'equipment.passives.tat_anh_doat_menh.name',
    )
  })

  it('resolves weapon-type + tier-specific generic nameKeys in executeRealEquipmentForge across all weapon types and tiers', () => {
    const weaponTypes = ['sword', 'saber', 'spear_staff', 'fist', 'dual_dagger', 'hidden_flute'] as const
    const bannedRelics = [
      'Chân Võ',
      'Thiên Cơ',
      'Cửu Hoàn',
      'Ỷ Thiên',
      'Đồ Long',
      'True Martial',
      'Celestial Mechanism',
      'Nine-Ring',
      'Heavenly Sword',
      'Dragon Slaying',
      'Zhenwu',
      'T0',
      'T1',
      'T2',
      'T3',
    ]

    for (const realmId of LIVE_FORGE_REALM_TIERS) {
      const tierIdx = LIVE_FORGE_REALM_TIERS.indexOf(realmId)
      const blueprintId = `bp_basic_weapon_${realmId}`
      for (const weaponType of weaponTypes) {
        const slice = makeRichEquipmentSlice()
        slice.silver = 50_000
        slice.bag = []
        slice.materials = {
          [blueprintId]: 1,
          quang_sat: 20,
          than_cui: 20,
          tinh_luyen_thiet: 20,
          go_than: 20,
          huyen_thiet_tinh: 20,
          doan_bao_thach: 20,
          thien_tinh_thiet: 20,
          hoa_vi_phoi: 10,
          to_tam: 10,
          lua_tuyet: 10,
        }
        const res = executeRealEquipmentForge({
          slice,
          blueprintId,
          slotId: 'weapon',
          weaponType,
          congTuongScore: 200,
          availableActivityEnergy: 100,
          instanceId: `forge_${weaponType}_${tierIdx}`,
          rng: () => 0.35,
        })
        expect(res.ok).toBe(true)
        expect(res.item?.tierOrigin).toBe('basic_blueprint')
        expect(res.item?.blueprintId).toBe(blueprintId)
        const expectedKey = `equipment.items.crafted_weapon_${weaponType}_t${tierIdx}.name`
        expect(res.item?.nameKey).toBe(expectedKey)
        const itemKeyId = `crafted_weapon_${weaponType}_t${tierIdx}`
        const viName = (vi.equipment.items as Record<string, { name: string }>)[itemKeyId]?.name
        const enName = (en.equipment.items as Record<string, { name: string }>)[itemKeyId]?.name
        expect(typeof viName).toBe('string')
        expect(typeof enName).toBe('string')
        for (const banned of bannedRelics) {
          expect(viName).not.toContain(banned)
          expect(enName).not.toContain(banned)
        }
      }
    }

    for (const group of [vi.equipment.templates, en.equipment.templates, vi.equipment.items, en.equipment.items]) {
      for (const entry of Object.values(group as Record<string, { name: string }>)) {
        for (const banned of bannedRelics) {
          expect(entry.name).not.toContain(banned)
        }
      }
    }

    const armorSlice = makeRichEquipmentSlice()
    armorSlice.silver = 50_000
    armorSlice.bag = []
    armorSlice.materials = { bp_basic_armor_postnatal: 1, quang_sat: 20, than_cui: 20, to_tam: 10 }
    const armorRes = executeRealEquipmentForge({
      slice: armorSlice,
      blueprintId: 'bp_basic_armor_postnatal',
      slotId: 'armor',
      congTuongScore: 200,
      availableActivityEnergy: 100,
      instanceId: 'forge_armor_0',
      rng: () => 0.35,
    })
    expect(armorRes.ok).toBe(true)
    expect(armorRes.item?.nameKey).toBe('equipment.items.crafted_armor_t0.name')
  })

  it('renders ForgeCraftTab dropdown selectors with sorted owned blueprints/minerals, icons, and slot/weapon selectors', async () => {
    const slice = makeRichEquipmentSlice()
    slice.materials = {
      ...slice.materials,
      bp_basic_armor_postnatal: 3,
      bp_mw_thanh_suong_kiem: 1,
      xich_viem_dong: 2,
    }
    const mounted = mountPanel(CongTuongForgePanel, {
      equipment: slice,
      v3Contracts: makeStubV3Contracts(),
    })
    ;(mounted.host.querySelector('[data-testid="forge-mode-craft"]') as HTMLButtonElement).click()
    await nextTick()

    const bpTrigger = mounted.host.querySelector('[data-testid="forge-craft-bp-select-trigger"]') as HTMLButtonElement
    expect(bpTrigger).not.toBeNull()
    expect(bpTrigger.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toContain('giay_vo_kinh')
    bpTrigger.click()
    await nextTick()

    const bpOpts = Array.from(mounted.host.querySelectorAll('[data-testid^="forge-craft-bp-select-opt-"]'))
    expect(bpOpts).toHaveLength(24)
    expect(bpOpts[0]?.getAttribute('data-testid')).toBe('forge-craft-bp-select-opt-bp_basic_armor_postnatal')
    expect(bpOpts[1]?.getAttribute('data-testid')).toBe('forge-craft-bp-select-opt-bp_mw_thanh_suong_kiem')
    expect(bpOpts[1]?.textContent).toContain(vi.realms.innate)
    expect(bpOpts[1]?.textContent).toContain('x1')

    const slotTrigger = mounted.host.querySelector('[data-testid="forge-craft-slot-select-trigger"]') as HTMLButtonElement
    expect(slotTrigger).not.toBeNull()
    slotTrigger.click()
    await nextTick()
    const slotOpts = Array.from(mounted.host.querySelectorAll('[data-testid^="forge-craft-slot-select-opt-"]'))
    expect(slotOpts.map((el) => el.getAttribute('data-testid'))).toEqual([
      'forge-craft-slot-select-opt-helmet',
      'forge-craft-slot-select-opt-armor',
      'forge-craft-slot-select-opt-boots',
    ])
    expect(slotOpts[0]?.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toContain('helmet_t0.png')
    ;(mounted.host.querySelector('[data-testid="forge-craft-slot-select-opt-boots"]') as HTMLElement).click()
    await nextTick()
    expect(slotTrigger.textContent).toContain(vi.equipment.slots.boots)

    const mineralTrigger = mounted.host.querySelector('[data-testid="forge-craft-mineral-select-trigger"]') as HTMLButtonElement
    mineralTrigger.click()
    await nextTick()
    const minOpts = Array.from(mounted.host.querySelectorAll('[data-testid^="forge-craft-mineral-select-opt-"]'))
    expect(minOpts[0]?.getAttribute('data-testid')).toBe('forge-craft-mineral-select-opt-')
    expect(minOpts[1]?.getAttribute('data-testid')).toBe('forge-craft-mineral-select-opt-han_thiet')
    expect(minOpts[2]?.getAttribute('data-testid')).toBe('forge-craft-mineral-select-opt-xich_viem_dong')
    ;(mounted.host.querySelector('[data-testid="forge-craft-mineral-select-opt-xich_viem_dong"]') as HTMLElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="forge-craft-mineral-desc"]')).not.toBeNull()

    // Selecting a fixed-weapon masterwork blueprint shows passive preview and read-only slot/weapon tags.
    const bpSelect = mounted.host.querySelector('[data-testid="forge-craft-bp-select"]') as HTMLSelectElement
    bpSelect.value = 'bp_mw_thanh_suong_kiem'
    bpSelect.dispatchEvent(new Event('change'))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="forge-craft-slot-readonly"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="forge-craft-weapon-readonly"]')?.textContent).toContain(
      vi.v3.weapons.kiem,
    )
    expect(mounted.host.querySelector('[data-testid="forge-craft-passive-preview"]')?.textContent).toContain(
      vi.equipment.passives.khinh_kiem_xuyen_hu.name,
    )

    // Selecting a selectable weapon blueprint shows the 6-weapon dropdown with icons.
    bpSelect.value = 'bp_basic_weapon_postnatal'
    bpSelect.dispatchEvent(new Event('change'))
    await nextTick()
    const weaponTrigger = mounted.host.querySelector('[data-testid="forge-craft-weapon-select-trigger"]') as HTMLButtonElement
    weaponTrigger.click()
    await nextTick()
    const weaponOpts = Array.from(mounted.host.querySelectorAll('[data-testid^="forge-craft-weapon-select-opt-"]'))
    expect(weaponOpts).toHaveLength(6)
    expect(weaponOpts[0]?.querySelector('.wx-dropdown__icon')?.getAttribute('src')).toContain('.png')

    // Keyboard ArrowDown skips disabled minerals cleanly inside CongTuongForgePanel -> ForgeCraftTab.
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    mineralTrigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    await nextTick()
    const activeMinOpt = mounted.host.querySelector('.wx-dropdown.is-open .wx-dropdown__option.active')
    expect(activeMinOpt?.getAttribute('aria-disabled')).toBeNull()
    expect(activeMinOpt?.getAttribute('data-testid')).toBe('forge-craft-mineral-select-opt-')

    mounted.unmount()
  })
})
