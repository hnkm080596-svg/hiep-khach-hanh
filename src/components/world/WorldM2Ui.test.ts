// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, nextTick, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { nguDocModule } from '@/core/sect/modules/ngu_doc/nguDocModule'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { listAllTravelZones } from '@/data/world/giaHungTownCatalog'
import { DEFAULT_WS3D_LIVE_TUNER_OVERRIDES } from '@/game/ws3d/ws3dLivingWorldTypes'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import MerchantPanel from '@/components/equipment/MerchantPanel.vue'
import DuTienDaoIslandHudHost from './DuTienDaoIslandHudHost.vue'
import NpcDialogOverlay from './NpcDialogOverlay.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldM2DrawerHost from './WorldM2DrawerHost.vue'
import WorldLShapeDock from './WorldLShapeDock.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import Ws3dLiveTunerOverlay from './Ws3dLiveTunerOverlay.vue'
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
  it('mounts WorldLShapeDock, WorldZoneMinimap, WorldM2DrawerHost, RelayTravelModal, and NpcDialogOverlay cleanly with 14-zone parity', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const mountedBar = mountComp(WorldLShapeDock, { collapsed: false, activeDrawer: 'progression' })
    expect(mountedBar.host.querySelector('[data-testid="home-dock-master-toggle"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-progression"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-realm"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-body"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-heart_methods"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-martial_arts"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-equipment"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-natal_weapon"]')).toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-du_tien_dao"]')).toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-profession_market"]')).toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-jianghu_chronicle"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-dungeon_bestiary"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-multiplayer_hub"]')).toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-merchant"]')).toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-drawer-sect"]')).not.toBeNull()
    expect(mountedBar.host.querySelector('[data-testid="btn-dock-settings"]')).toBeNull()
    mountedBar.unmount()

    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    const sectSnapshot = coordinator.getSectStateSnapshot()
    let closeCount = 0
    const mountedHost = mountComp(WorldM2DrawerHost, {
      activeDrawer: 'sect',
      progression: slices.progression,
      equipment: slices.equipment,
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
      onClose: () => {
        closeCount += 1
      },
    })
    const backdrop = mountedHost.host.querySelector('[data-testid="m2-drawer-host"]') as HTMLElement | null
    expect(backdrop).not.toBeNull()
    expect(mountedHost.host.querySelector('[data-testid="btn-close-m2-drawer"]')).toBeNull()
    backdrop?.dispatchEvent(new MouseEvent('click', { bubbles: false }))
    expect(closeCount).toBe(1)
    mountedHost.unmount()

    const mountedRelay = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: slices.world.currentZoneId,
      satKhi: 1,
      redNameRelayExempt: false,
    })
    expect(mountedRelay.host.querySelector('[data-testid="relay-travel-modal"]')).not.toBeNull()
    expect(mountedRelay.host.querySelector('[data-testid="relay-harbor-mode-tabs"]')).toBeNull()
    expect(mountedRelay.host.textContent).toContain(viLocale.world.giaHungTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.roadSoCap)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.thieuLamTu)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.lacDuongTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.voDangSect)
    expect(mountedRelay.host.textContent).not.toContain(viLocale.world.caiBangSect)
    expect(mountedRelay.host.textContent).not.toContain(viLocale.world.daoHoaSect)
    expect(mountedRelay.host.textContent).not.toContain(viLocale.world.nguDocSect)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.hacThuyTown)
    expect(mountedRelay.host.textContent).toContain(viLocale.world.roadHiemDia)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_gia_hung)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.road_so_cap)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_lac_duong)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.town_hac_thuy)
    expect(mountedRelay.host.textContent).toContain(viLocale.relay.stations.road_hiem_dia_tay_nam)
    mountedRelay.unmount()

    const connectedEmitted: string[] = []
    const mountedConnected = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: ['relay_tung_son_thieu_lam'],
      currentZoneId: 'town_gia_hung',
      satKhi: 0,
      redNameRelayExempt: false,
      onTravel: (relayId: string) => connectedEmitted.push(relayId),
    })
    const tlPin = mountedConnected.host.querySelector(
      '[data-testid="map-node-zone-sect_tung_son_thieu_lam"]',
    ) as HTMLButtonElement | null
    expect(tlPin).not.toBeNull()
    expect(tlPin!.disabled).toBe(false)
    tlPin!.click()
    await nextTick()
    expect(mountedConnected.host.querySelector('[data-testid="map-node-popover"]')).not.toBeNull()
    ;(mountedConnected.host.querySelector('[data-testid="btn-confirm-map-travel"]') as HTMLButtonElement).click()
    expect(connectedEmitted).toEqual(['relay_tung_son_thieu_lam'])
    const vdPin = mountedConnected.host.querySelector(
      '[data-testid="map-node-zone-sect_vo_dang"]',
    ) as HTMLButtonElement | null
    expect(vdPin).not.toBeNull()
    expect(vdPin!.disabled).toBe(true)
    mountedConnected.unmount()

    // Unified map from Van Te Dao: sea harbors are 0-Silver free with zero toll badges, combat lock, and inland cross-sea lock.
    const mountedFreeSea = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: 'tieu_vien_gia_vien',
      satKhi: 0,
      redNameRelayExempt: false,
      storyFlags: { unlocked_dao_hiep_khach: true },
    })
    expect((mountedFreeSea.host.querySelector('[data-testid="map-node-zone-dao_hiep_khach"]') as HTMLButtonElement).disabled).toBe(false)
    expect((mountedFreeSea.host.querySelector('[data-testid="map-node-zone-town_gia_hung"]') as HTMLButtonElement).disabled).toBe(false)
    expect(mountedFreeSea.host.querySelector('.toll-pill')).toBeNull()
    expect(mountedFreeSea.host.querySelector('[data-testid^="relay-toll-badge-"]')).toBeNull()
    ;(mountedFreeSea.host.querySelector('[data-testid="map-node-zone-dao_hiep_khach"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mountedFreeSea.host.querySelector('[data-testid="map-node-popover"]')).not.toBeNull()
    expect(mountedFreeSea.host.querySelector('[data-testid="map-popover-toll"]')).toBeNull()
    mountedFreeSea.unmount()

    const mountedCombat = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: 'tieu_vien_gia_vien',
      satKhi: 0,
      redNameRelayExempt: false,
      inCombat: true,
    })
    expect(mountedCombat.host.querySelector('[data-testid="relay-combat-lock-banner"]')).not.toBeNull()
    expect((mountedCombat.host.querySelector('[data-testid="map-node-zone-town_gia_hung"]') as HTMLButtonElement).disabled).toBe(true)
    mountedCombat.unmount()

    const boatEmitted: string[] = []
    const mountedBoat = mountComp(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: [],
      currentZoneId: 'tieu_vien_gia_vien',
      satKhi: 0,
      redNameRelayExempt: false,
      storyFlags: { unlocked_dao_hiep_khach: true },
      mode: 'boat',
      onTeleportZone: (zoneId: string) => boatEmitted.push(zoneId),
    })
    for (const harborId of ['tieu_vien_gia_vien', 'town_gia_hung', 'dao_hiep_khach'] as const) {
      expect(mountedBoat.host.querySelector(`[data-testid="map-node-zone-${harborId}"]`)?.getAttribute('data-harbor')).toBe('true')
    }
    expect(mountedBoat.host.querySelector('[data-testid="map-node-zone-sect_dao_hoa_dao"]')).toBeNull()
    expect(mountedBoat.host.querySelector('[data-testid="map-node-zone-sect_cai_bang"]')).toBeNull()
    expect(mountedBoat.host.querySelector('[data-testid="map-node-zone-sect_ngu_doc"]')).toBeNull()
    expect((mountedBoat.host.querySelector('[data-testid="map-node-zone-tieu_vien_gia_vien"]') as HTMLButtonElement).disabled).toBe(true)

    const giaHungPin = mountedBoat.host.querySelector('[data-testid="map-node-zone-town_gia_hung"]') as HTMLButtonElement
    expect(giaHungPin.disabled).toBe(false)
    giaHungPin.click()
    await nextTick()
    expect(mountedBoat.host.querySelector('[data-testid="map-node-popover"]')).not.toBeNull()
    ;(mountedBoat.host.querySelector('[data-testid="btn-confirm-map-travel"]') as HTMLButtonElement).click()
    expect(boatEmitted).toEqual(['town_gia_hung'])

    for (const inlandId of [
      'zone_starter_courtyard',
      'road_so_cap_giang_nam',
      'foot_thieu_lam',
      'sect_tung_son_thieu_lam',
      'foot_vo_dang',
      'sect_vo_dang',
      'town_lac_duong',
      'road_hiem_dia_tay_nam',
      'town_hac_thuy',
    ] as const) {
      const pinBtn = mountedBoat.host.querySelector(`[data-testid="map-node-zone-${inlandId}"]`) as HTMLButtonElement
      expect(pinBtn.disabled, `${inlandId} should be disabled cross-sea from Van Te Dao`).toBe(true)
      expect(pinBtn.getAttribute('data-harbor')).toBe('false')
      pinBtn.click()
    }
    expect(boatEmitted).toEqual(['town_gia_hung'])
    mountedBoat.unmount()

    expect(Object.keys(WORLD_ZONE_TITLE_KEYS)).toHaveLength(17)
    for (const [zoneId, expectedText] of [
      ['tieu_vien_gia_vien', viLocale.world.duTienDao],
      ['zone_starter_courtyard', viLocale.world.starterCourtyard],
      ['town_gia_hung', viLocale.world.giaHungTown],
      ['road_so_cap_giang_nam', viLocale.world.roadSoCap],
      ['foot_thieu_lam', viLocale.world.footThieuLam],
      ['sect_tung_son_thieu_lam', viLocale.world.thieuLamTu],
      ['foot_vo_dang', viLocale.world.footVoDang],
      ['sect_vo_dang', viLocale.world.voDangSect],
      ['sect_cai_bang', viLocale.world.caiBangSect],
      ['town_lac_duong', viLocale.world.lacDuongTown],
      ['road_hiem_dia_tay_nam', viLocale.world.roadHiemDia],
      ['sect_dao_hoa_dao', viLocale.world.daoHoaSect],
      ['town_hac_thuy', viLocale.world.hacThuyTown],
      ['sect_ngu_doc', viLocale.world.nguDocSect],
      ['vo_luong_son', viLocale.world.voLuongSon],
      ['dong_phu_vo_luong_son', viLocale.world.dongPhuVoLuongSon],
      ['dao_hiep_khach', viLocale.world.daoHiepKhach],
    ] as const) {
      const mm = mountComp(WorldZoneMinimap, {
        zone: { ...HAC_THUY_TOWN_DEF, id: zoneId, name: expectedText },
        playerPos: { x: 100, y: 100 },
      })
      expect(mm.host.querySelector('[data-testid="btn-open-relays"]')).not.toBeNull()
      expect(mm.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(expectedText)
      mm.unmount()
    }
    const hdr = mountComp(WorldHudHeader, {
      activeRealmId: 'grandmaster',
      activeSectId: null,
      silver: 1250,
      insightPool: 40,
    })
    expect(hdr.host.querySelector('[data-testid="hud-identity-seal"]')).toBeNull()
    expect(hdr.host.querySelector('[data-testid="hud-realm"]')).toBeNull()
    expect(hdr.host.querySelector('[data-testid="hud-currency-silver"]')?.textContent).toContain('1,250')
    expect(hdr.host.querySelector('[data-testid="hud-world-clock"]')).not.toBeNull()
    hdr.unmount()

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
    expect(hudStore.effectiveStatCap).toBe(300)
    expect(hudStore.travelZones.length).toBeGreaterThanOrEqual(2)

    // Legacy breakthrough talent roll is purged in v3.2: selectedTalentIds remains empty.
    m2.dispatchPanelAction({ kind: 'roll_starter_talent' })
    expect(hudStore.progression?.selectedTalentIds.length).toBe(0)

    const atShaolin = coordinator.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    const shNow = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: shNow, slices: atShaolin }, shNow)
    expect(m3.dispatchSectAction({ kind: 'enroll_sect', sectId: 'thieu_lam' }).reason).toBe('entry_quest_required')
    const returning = coordinator.getDetachedSlices()
    returning.wuxiaContent!.questReceipts['SQ-TL-01'] = { claimedAtMs: shNow }
    returning.wuxiaContent!.questReceipts['SQ-TL-02'] = { claimedAtMs: shNow }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: shNow, slices: returning }, shNow)
    const enrolled = m3.dispatchSectAction({
      kind: 'enroll_sect',
      sectId: 'thieu_lam',
      branch: 'tuc_gia',
      starterCombatKitId: 'shaolin_la_han_ban_nhuoc',
    })
    expect(enrolled.ok).toBe(true)
    const backStarter = coordinator.getDetachedSlices()
    backStarter.world.currentZoneId = 'zone_starter_courtyard'
    const stNow = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: stNow, slices: backStarter }, stNow)
    m3.syncM3Projection()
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

    // Out-of-range portal interaction sets localized toast without auto-walking.
    const spyMove = vi.fn()
    const m3RangeTest = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
    })
    m3RangeTest.handlePortalTrigger('portal_thanh_phong_to_gia_hung')
    expect(spyMove).not.toHaveBeenCalled()
    expect(hudStore.travelToastKey).toBe('world.errors.moveCloserToInteract')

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
    cTravel.restoreAndSettle(savedEnvelope as never, coordinator.timeAuthority.now())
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
    cTown.restoreAndSettle(savedEnvelope as never, coordinator.timeAuthority.now())
    const m3Town = createWorldM3Controller({
      hudStore,
      getCoordinator: () => cTown,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
    })
    m3Town.handleNpcInteract('npc_gia_hung_merchant')
    expect(hudStore.activeNpcDialog?.blockedReason).toBe('sat_khi_locked')

    // Clearing penance restores orthodox town merchant access through 5-Port NpcDialogOverlay -> Port 5 Merchant drawer.
    m3Town.dispatchSectAction({ kind: 'duty', dutyId: 'penance' })
    m3Town.handleNpcInteract('npc_gia_hung_merchant')
    expect(hudStore.activeNpcDialog?.npcId).toBe('npc_gia_hung_merchant')
    expect(hudStore.activeNpcDialog?.kind).toBe('open_merchant')
    expect(hudStore.activeNpcDialog?.blockedReason).toBeUndefined()
    m3Town.openNpcService(hudStore.activeNpcDialog!.kind)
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

    // Ngu Doc enrollment is locked in live v3.2; preserved evil-sect surcharge hook still renders on hydrated saves.
    expect(m3.dispatchSectAction({ kind: 'enroll_sect', sectId: 'ngu_doc' })).toEqual({
      ok: false,
      reason: 'sect_not_open_yet',
    })
    const nguDocSeed = cNguDoc.getDetachedSlices()
    nguDocSeed.player.sectId = 'ngu_doc'
    nguDocSeed.sect!.activeSectId = 'ngu_doc'
    nguDocSeed.sect!.rankId = nguDocModule.ranksAndDuties[0]!.rankId
    nguDocSeed.sect!.sectStateById.ngu_doc = nguDocModule.createDefaultState() as unknown as Record<string, unknown>
    expect(cNguDoc.restoreAndSettle({ version: 3, savedAtMs: cNguDoc.timeAuthority.now(), slices: nguDocSeed }).restored).toBe(true)
    m3.syncM3Projection()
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
    expect(cNguDoc.restoreAndSettle({ version: 3, savedAtMs: cNguDoc.timeAuthority.now(), slices: hacThuySeed }).restored).toBe(true)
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

  it('requires manual movement into portal range before traversing and clears travel toast on success', () => {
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
    expect(hudStore.travelToastKey).toBe('world.errors.moveCloserToInteract')
    expect(coord.getSnapshot().zoneId).toBe('zone_starter_courtyard')

    const portal = coord.getResolvedWorldZone('zone_starter_courtyard')!.portals.find((p) => p.id === 'portal_thanh_phong_to_gia_hung')!
    const snap = coord.getSnapshot()
    const dx = portal.x - snap.player.x
    const dy = portal.y - snap.player.y
    const dist = Math.hypot(dx, dy)
    coord.dispatchCommand({ kind: 'move_direction', dx: dx / dist, dy: dy / dist })
    for (let i = 0; i < 60 && coord.getSnapshot().zoneId !== 'town_gia_hung'; i += 1) {
      coord.stepFrame(250)
      const cur = coord.getSnapshot()
      if (Math.hypot(portal.x - cur.player.x, portal.y - cur.player.y) <= portal.radius) {
        coord.dispatchCommand({ kind: 'stop_move' })
        m3.handlePortalTrigger('portal_thanh_phong_to_gia_hung')
      }
    }
    expect(coord.getSnapshot().zoneId).toBe('town_gia_hung')
    expect(hudStore.travelToastKey).toBeNull()
  })

  it('exposes the live tuner pill on all 17 zones and supports in-panel 17-zone quick teleport', () => {
    setActivePinia(createPinia())
    const zones = listAllTravelZones()
    expect(zones).toHaveLength(17)

    for (const nonIslandZoneId of ['town_gia_hung', 'sect_tung_son_thieu_lam', 'sect_vo_dang'] as const) {
      const hudHost = mountComp(DuTienDaoIslandHudHost, {
        currentZoneId: nonIslandZoneId,
        activeDrawer: null,
        activeStationSpotId: null,
        pendingWalkSpotId: null,
        activeActivity: null,
        v3Contracts: null,
        equipment: null,
        nowMs: 1000,
        statusKey: null,
        liveTunerOpen: false,
      })
      expect(hudHost.host.querySelector('[data-testid="btn-dtd-live-tuner-pill"]')).not.toBeNull()
      expect(hudHost.host.querySelector('[data-testid="dtd-quick-walk-bar"]')).toBeNull()
      hudHost.unmount()
    }

    const emittedZones: string[] = []
    const tuner = mountComp(Ws3dLiveTunerOverlay, {
      open: true,
      qualityProfile: 'high',
      seasonMode: 'summer',
      timeOfDayMode: 'noon',
      weatherMode: 'clear',
      dofEnabled: true,
      overrides: { ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES },
      currentZoneId: 'town_gia_hung',
      travelZones: zones,
      onTeleportZone: (zoneId: string) => emittedZones.push(zoneId),
    })

    const tunerBody = tuner.host.querySelector('.ws3d-tuner__body')
    expect(tunerBody?.firstElementChild?.getAttribute('data-testid')).toBe('live-tuner-skill-section')
    for (const basicSkillId of [
      'skill_basic_quyen_phap',
      'skill_basic_dao_phap',
      'skill_basic_con_phap',
      'skill_basic_kiem_phap',
      'skill_basic_am_khi',
      'skill_basic_tieu_phap',
    ]) {
      expect(
        tuner.host.querySelector(`[data-testid="live-tuner-skill-${basicSkillId}"]`),
        `missing basic skill button ${basicSkillId}`,
      ).not.toBeNull()
    }

    for (const zone of zones) {
      const btn = tuner.host.querySelector(`[data-testid="live-tuner-teleport-${zone.id}"]`) as HTMLButtonElement | null
      expect(btn, `missing teleport button for ${zone.id}`).not.toBeNull()
      if (zone.id === 'town_gia_hung') {
        expect(btn!.disabled).toBe(true)
        expect(btn!.classList.contains('is-active')).toBe(true)
      } else {
        expect(btn!.disabled).toBe(false)
      }
    }

    const voDangBtn = tuner.host.querySelector('[data-testid="live-tuner-teleport-sect_vo_dang"]') as HTMLButtonElement
    voDangBtn.click()
    const starterBtn = tuner.host.querySelector('[data-testid="live-tuner-teleport-zone_starter_courtyard"]') as HTMLButtonElement
    starterBtn.click()
    expect(emittedZones).toEqual(['sect_vo_dang', 'zone_starter_courtyard'])
    tuner.unmount()
  })
})
