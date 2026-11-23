// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import MerchantPanel from '@/components/equipment/MerchantPanel.vue'
import NpcDialogOverlay from './NpcDialogOverlay.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldM2DrawerHost from './WorldM2DrawerHost.vue'
import WorldM2Toolbar from './WorldM2Toolbar.vue'
import { WORLD_ZONE_TITLE_KEYS } from './worldZoneTitles'
import { mergeSectHeartMethodCatalogs } from './dispatchM3Action'
import { createWorldM2Controller } from './useWorldM2Controller'
import { createWorldM3Controller } from './useWorldM3Controller'

function mountComp(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

describe('M2+M3 World toolbar, drawer host, overlays, and controllers', () => {
  it('mounts WorldM2Toolbar, WorldM2DrawerHost, RelayTravelModal, and NpcDialogOverlay cleanly with 11-zone parity', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mountedBar = mountComp(WorldM2Toolbar, { activeDrawer: 'progression' })
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-heart_methods"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-progression"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-equipment"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-natal_weapon"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-profession_market"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-jianghu_chronicle"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-dungeon_bestiary"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-multiplayer_hub"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-merchant"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-sect"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-open-relays"]')).not.toBeNull()
    mountedBar.unmount()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    const sectSnapshot = coordinator.getSectStateSnapshot()
    const mountedHost = mountComp(WorldM2DrawerHost, {
      activeDrawer: 'sect',
      progression: slices.progression,
      equipment: slices.equipment,
      breakthroughEligibility: coordinator.getBreakthroughEligibility(),
      equippedCombatKitId: slices.combat.equippedCombatKitId,
      playerRealmId: slices.player.realmId,
      playerSectId: slices.player.sectId,
      insightPool: slices.player.insightCurrent,
      projectedCombatExp: slices.player.combatExp,
      projectedProfessionExp: slices.player.professionExp,
      offlineMaxHours: 8,
      professionCooldownDaysLeft: 0,
      baseStats: slices.player.baseStats,
      effectiveStatCap: 20,
      sectSnapshot,
      merchantPriceMultiplier: 1.3,
    })
    expect(mountedHost.host.querySelector('[data-testid="m2-drawer-host"]')).not.toBeNull()
    expect(mountedHost.host.querySelector('[data-testid="btn-close-m2-drawer"]')).not.toBeNull()
    mountedHost.unmount()

    const mountedRelay = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: slices.world.currentZoneId,
      satKhi: 1,
      redNameRelayExempt: false,
    })
    expect(mountedRelay.host.querySelector('[data-testid="relay-travel-modal"]')).not.toBeNull()
    expect(mountedRelay.host.textContent).toContain(viLocale.world.giaHungTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.roadSoCap)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.thieuLamTu)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.lacDuongTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.voDangSect)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.caiBangSect)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.daoHoaSect)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.nguDocSect)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.hacThuyTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.roadHiemDia)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_gia_hung)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.road_so_cap)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_lac_duong)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_hac_thuy)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.road_hiem_dia_tay_nam)
    mountedRelay.unmount()

    expect(Object.keys(WORLD_ZONE_TITLE_KEYS)).toHaveLength(11)
    for (const [zoneId, expectedText] of [
      ['zone_starter_courtyard', viLocale.world.starterCourtyard],
      ['town_gia_hung', viLocale.world.giaHungTown],
      ['road_so_cap_giang_nam', viLocale.world.roadSoCap],
      ['sect_tung_son_thieu_lam', viLocale.world.thieuLamTu],
      ['sect_vo_dang', viLocale.world.voDangSect],
      ['sect_cai_bang', viLocale.world.caiBangSect],
      ['town_lac_duong', viLocale.world.lacDuongTown],
      ['road_hiem_dia_tay_nam', viLocale.world.roadHiemDia],
      ['sect_dao_hoa_dao', viLocale.world.daoHoaSect],
      ['town_hac_thuy', viLocale.world.hacThuyTown],
      ['sect_ngu_doc', viLocale.world.nguDocSect],
    ] as const) {
      const hdr = mountComp(WorldHudHeader, {
        activeRealmId: 'grandmaster',
        activeSectId: null,
        currentZoneId: zoneId,
        simTickCount: 1,
        simElapsedSeconds: 0.1,
        phaserReady: true,
      })
      expect(hdr.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(expectedText)
      hdr.unmount()
    }

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()

    const mountedNpc = mountComp(NpcDialogOverlay, {
      dialog: {
        npcId: 'npc_master_metal',
        nameKey: 'npc.master_metal.name',
        dialogKey: 'npc.master_metal.dialog',
        kind: 'open_profession_master',
      },
    })
    expect(mountedNpc.host.querySelector('[data-testid="npc-dialog-overlay"]')).not.toBeNull()
    mountedNpc.unmount()
  })

  it('syncs M2+M3 projections and handles sect enroll, portal walk-to-range, NPC routing, and relay locks', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const coordinator = new SessionCoordinator({ random: () => 0.5 })
    coordinator.bootOrRestore()
    const dispatchedCmds: unknown[] = []

    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
    })
    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: (cmd) => dispatchedCmds.push(cmd),
      onSyncM2: () => m2.syncM2Projection(false),
    })

    m2.toggleDrawer('progression')
    m3.syncM3Projection()
    expect(hudStore.effectiveStatCap).toBe(20)
    expect(hudStore.travelZones.length).toBeGreaterThanOrEqual(2)

    m2.dispatchPanelAction({ kind: 'roll_starter_talent' })
    expect(hudStore.progression?.selectedTalentIds.length).toBe(1)

    m3.dispatchSectAction({ kind: 'advance_trial', sectId: 'thieu_lam', steps: 3, branch: 'tuc_gia' })
    const enrolled = m3.dispatchSectAction({
      kind: 'enroll_sect',
      sectId: 'thieu_lam',
      branch: 'tuc_gia',
      starterCombatKitId: 'shaolin_la_han_ban_nhuoc',
    })
    expect(enrolled.ok).toBe(true)
    expect(hudStore.sectSnapshot?.sect.activeSectId).toBe('thieu_lam')
    expect(hudStore.merchantPriceMultiplier).toBe(1)
    expect(coordinator.evaluateSectMerchantPrice('tang_kinh_cac_scroll', 100)).toBe(130)

    const merged = mergeSectHeartMethodCatalogs({
      baseCultivation: [],
      baseCombat: [],
      basePassives: [],
      sectSnapshot: hudStore.sectSnapshot,
    })
    expect(merged.combatDefs.length).toBeGreaterThan(0)

    // Portal from spawn initially walks toward portal range.
    const spyMove = vi.fn()
    const m3RangeTest = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
    })
    m3RangeTest.handlePortalTrigger('portal_thanh_phong_to_gia_hung')
    expect(spyMove).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'move_to_point' }),
    )

    // Stepping onto portal traverses to town_gia_hung cleanly.
    const starterPortal = coordinator
      .getResolvedWorldZone('zone_starter_courtyard')
      ?.portals.find((p) => p.id === 'portal_thanh_phong_to_gia_hung')
    expect(starterPortal).toBeDefined()
    const travelSlices = coordinator.getDetachedSlices()
    travelSlices.world.position = { x: starterPortal!.x, y: starterPortal!.y }
    let savedEnvelope: unknown = { ...coordinator.saveNow(), slices: travelSlices }
    const cTravel = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      storage: {
        loadRaw: () => savedEnvelope,
        saveRaw: (env) => {
          savedEnvelope = env
        },
      },
    })
    cTravel.bootOrRestore()
    const m3Travel = createWorldM3Controller({
      hudStore,
      getCoordinator: () => cTravel,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
    })
    m3Travel.handlePortalTrigger('portal_thanh_phong_to_gia_hung')
    expect(cTravel.getSnapshot().zoneId).toBe('town_gia_hung')

    // Red-name (satKhi > 0) locks town merchant and orthodox relays.
    cTravel.performSectAction({ kind: 'adjust_sat_khi', delta: 1 })
    const townMerchant = cTravel
      .getResolvedWorldZone('town_gia_hung')
      ?.npcPlacements?.find((n) => n.npcId === 'npc_gia_hung_merchant')
    expect(townMerchant).toBeDefined()
    const townSlices = cTravel.getDetachedSlices()
    townSlices.world.position = { ...townMerchant!.position }
    savedEnvelope = { ...cTravel.saveNow(), slices: townSlices }
    const cTown = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      storage: {
        loadRaw: () => savedEnvelope,
        saveRaw: (env) => {
          savedEnvelope = env
        },
      },
    })
    cTown.bootOrRestore()
    const m3Town = createWorldM3Controller({
      hudStore,
      getCoordinator: () => cTown,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
    })
    m3Town.handleNpcInteract('npc_gia_hung_merchant')
    expect(hudStore.activeNpcDialog?.blockedReason).toBe('sat_khi_locked')

    // Clearing penance restores orthodox town merchant access.
    m3Town.dispatchSectAction({ kind: 'duty', dutyId: 'penance' })
    m3Town.handleNpcInteract('npc_gia_hung_merchant')
    expect(hudStore.activeM2Drawer).toBe('merchant')

    // Locked relay triggers error toast cleanly.
    m3.fastTravelRelay('relay_town_gia_hung')
    expect(hudStore.travelToastKey).toContain('relay.errors.')
  })

  it('refreshes merchantPriceMultiplier on zone switch and renders Hac Thuy 0% free-trade badge vs orthodox +20% surcharge', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const cNguDoc = new SessionCoordinator()
    cNguDoc.bootOrRestore()

    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => cNguDoc,
      getPhaserHost: () => null,
      isDisposed: () => false,
    })
    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => cNguDoc,
      dispatchWorldCommand: () => {},
      onSyncM2: () => m2.syncM2Projection(false),
    })

    m3.dispatchSectAction({ kind: 'advance_trial', sectId: 'ngu_doc', steps: 3 })
    expect(m3.dispatchSectAction({ kind: 'enroll_sect', sectId: 'ngu_doc' }).ok).toBe(true)
    expect(hudStore.merchantPriceMultiplier).toBe(1.2)

    const orthodoxMerchant = mountComp(MerchantPanel, {
      entries: [],
      silver: 500,
      playerRealmId: 'postnatal',
      currentZoneId: 'town_lac_duong',
      priceMultiplier: hudStore.merchantPriceMultiplier,
    })
    const orthodoxBadge = orthodoxMerchant.host.querySelector('[data-testid="merchant-tax-status-badge"]')
    expect(orthodoxBadge?.getAttribute('data-tax-status')).toBe('surcharge')
    expect(orthodoxBadge?.textContent).toContain('20%')
    orthodoxMerchant.unmount()

    const hacThuySeed = cNguDoc.getDetachedSlices()
    hacThuySeed.world.currentZoneId = HAC_THUY_TOWN_DEF.id
    hacThuySeed.world.position = { ...HAC_THUY_TOWN_DEF.safeSpawn }
    expect(cNguDoc.restoreAndSettle({ version: 1, savedAtMs: cNguDoc.timeAuthority.now(), slices: hacThuySeed }).restored).toBe(true)
    m3.syncM3Projection()
    expect(hudStore.merchantPriceMultiplier).toBe(1)

    const freeTradeMerchant = mountComp(MerchantPanel, {
      entries: [],
      silver: 500,
      playerRealmId: 'postnatal',
      currentZoneId: HAC_THUY_TOWN_DEF.id,
      priceMultiplier: hudStore.merchantPriceMultiplier,
    })
    const freeTradeBadge = freeTradeMerchant.host.querySelector('[data-testid="merchant-tax-status-badge"]')
    expect(freeTradeBadge?.getAttribute('data-tax-status')).toBe('free_trade')
    expect(freeTradeBadge?.textContent?.trim()).toBe(viLocale.merchant.taxStatus.free_trade)
    freeTradeMerchant.unmount()

    hudStore.setZoneTransition(true, 'town_lac_duong')
    expect(hudStore.zoneTransitioning).toBe(true)
    expect(hudStore.transitionTargetZoneId).toBe('town_lac_duong')
    hudStore.setZoneTransition(false, 'town_lac_duong')
    expect(hudStore.zoneTransitioning).toBe(false)
    expect(hudStore.transitionTargetZoneId).toBeNull()
  })

  it('auto-completes out-of-range portal arrival inside pollPendingNpcInteract and clears travel toast', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const coord = new SessionCoordinator()
    coord.bootOrRestore()
    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => null,
      isDisposed: () => false,
    })
    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coord,
      dispatchWorldCommand: (cmd) => coord.dispatchCommand(cmd),
      onSyncM2: () => m2.syncM2Projection(false),
    })

    m3.handlePortalTrigger('portal_thanh_phong_to_gia_hung')
    expect(hudStore.travelToastKey).toBeNull()
    for (let i = 0; i < 60 && coord.getSnapshot().zoneId !== 'town_gia_hung'; i += 1) {
      coord.stepFrame(250)
      m3.pollPendingNpcInteract()
    }
    expect(coord.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(hudStore.travelToastKey).toBeNull()
  })
})
