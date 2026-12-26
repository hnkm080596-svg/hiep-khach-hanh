import { enrollReturningSectMemberForTest } from '../../core/orchestration/sectEnrollmentTestFixture'
// @vitest-environment jsdom
import { afterMinigame } from '../../../tests/fixtures/settlement'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, type Component, type VNode } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { PROFESSION_HEART_METHODS } from '@/data/heart-methods/heartMethodsCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import ProfessionMarketPanel from '@/components/profession/ProfessionMarketPanel.vue'
import { useWorldHudStore } from '@/stores/worldHudStore'
import NpcDialogOverlay from './NpcDialogOverlay.vue'
import { createWorldM2Controller } from './useWorldM2Controller'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM4Controller } from './useWorldM4Controller'
import { createWorldViewportControllers } from './createWorldViewportControllers'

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

function mountRender(renderFn: () => VNode | null) {
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  const app = createApp({ render: renderFn }).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

describe('M4 Client UI: 5 Professions, Nodes & Market', () => {
  it('wires ProfessionMarketPanel 0 Stamina craft/jobs, Xuat Gia alcohol block, Shared Nodes range check, and Consignment Market', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const nowMs = 8_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    // Setup Metal profession, materials, Silver, Xuat Gia Shaolin membership, and stand next to starter iron node.
    const slices = coordinator.getDetachedSlices()
    const ironNode = coordinator
      .getM4Snapshot()
      .zoneResourceNodes.find((n) => n.nodeId === 'node_starter_iron_unlimited')!
    slices.world.position = { ...ironNode.position }
    slices.progression!.ownedProfessionHeartMethodIds.push(PROFESSION_HEART_METHODS[0]!.id)
    slices.progression!.equippedHeartMethods.professionId = PROFESSION_HEART_METHODS[0]!.id
    slices.equipment!.silver = 3_000
    slices.equipment!.materials = {
      quang_sat: 12,
      than_cui: 6,
      tinh_luyen_thiet: 4,
      my_tuu_ngo_dao: 2,
    }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)
    const atShaolin = coordinator.getDetachedSlices()
    atShaolin.world.currentZoneId = 'sect_tung_son_thieu_lam'
    const m4Now = coordinator.timeAuthority.now()
    coordinator.restoreAndSettle({ version: 3, savedAtMs: m4Now, slices: atShaolin }, m4Now)
    expect(enrollReturningSectMemberForTest(coordinator, 'thieu_lam', 'xuat_gia').ok).toBe(true)
    const backStarter = coordinator.getDetachedSlices()
    backStarter.world.currentZoneId = 'zone_starter_courtyard'
    coordinator.restoreAndSettle({ version: 3, savedAtMs: m4Now, slices: backStarter }, m4Now)

    const spyMove = vi.fn()
    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      onSyncM4: () => m4.syncM4Projection(),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onAfterMutation: () => m2.syncM2Projection(false),
    })
    const m3 = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: spyMove,
      onSyncM2: () => m2.syncM2Projection(false),
      onOpenProfessionMarket: () => {
        m2.toggleDrawer('cong_tuong_forge')
      },
    })

    // NPC dialog openProfession opens world-station cong_tuong_forge cleanly (no global craft drawer).
    hudStore.setActiveNpcDialog({
      npcId: 'npc_master_metal',
      nameKey: 'npc.master_metal.name',
      dialogKey: 'npc.master_metal.dialog',
      kind: 'open_profession_master',
    })
    const mountedNpc = mountComp(NpcDialogOverlay, {
      dialog: hudStore.activeNpcDialog,
      onClose: () => hudStore.setActiveNpcDialog(null),
      onOpenProfession: m3.openProfessionDrawer,
    })
    ;(mountedNpc.host.querySelector('[data-testid="btn-npc-open-profession"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.activeNpcDialog).toBeNull()
    expect(hudStore.activeM2Drawer).toBe('cong_tuong_forge')
    mountedNpc.unmount()

    // Unified NPC dialog exposes chat flavor, service action, and inline 0-Spirit item gifting (zero Nhan Du button).
    hudStore.setActiveNpcDialog({
      npcId: 'npc_dao_hoa_hoang_dung',
      nameKey: 'npc.dao_hoa_hoang_dung.name',
      dialogKey: 'npc.gia_hung_merchant.dialog',
      kind: 'open_merchant',
    })
    const controllers = createWorldViewportControllers({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      dispatchWorldCommand: spyMove,
    })
    controllers.syncAllProjections()
    const slicesPreGift = coordinator.getDetachedSlices()
    slicesPreGift.equipment!.materials.tra_long_tinh = 2
    const envPreGift = { ...coordinator.saveNow(), slices: slicesPreGift }
    const giftCoord = new SessionCoordinator({
      timeAuthority: coordinator.timeAuthority,
      storage: { loadRaw: () => envPreGift, saveRaw: () => {} },
    })
    giftCoord.bootOrRestore()
    hudStore.applySnapshot(giftCoord.getSnapshot())
    controllers.homestead.syncV3Projection()
    const mountedMerchantNpc = mountComp(NpcDialogOverlay, {
      dialog: hudStore.activeNpcDialog,
      onClose: () => hudStore.setActiveNpcDialog(null),
      onOpenProfession: m3.openProfessionDrawer,
      onOpenService: (kind: string) => m3.openNpcService(kind),
    })
    // v3.2 #7: unfinished NPC gifting, affinity, and teaching triggers are parked out of NpcDialogOverlay.
    expect(mountedMerchantNpc.host.querySelector('[data-testid="btn-npc-open-nhan-du"]')).toBeNull()
    expect(mountedMerchantNpc.host.querySelector('[data-testid="npc-inline-gift-section"]')).toBeNull()
    expect(mountedMerchantNpc.host.querySelector('[data-testid="btn-npc-gift-tra_long_tinh"]')).toBeNull()
    ;(mountedMerchantNpc.host.querySelector('[data-testid="btn-npc-open-service"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.activeM2Drawer).toBe('merchant')
    expect(hudStore.activeNpcDialog).toBeNull()
    mountedMerchantNpc.unmount()

    m4.syncM4Projection()
    // Guest mode locks Consignment Market cleanly with zero fake seeded local offers.
    expect(hudStore.m4Snapshot!.activeMarketListings.length).toBe(0)
    const mountedPm = mountRender(() =>
      hudStore.m4Snapshot && hudStore.equipment
        ? h(ProfessionMarketPanel, {
            m4Snapshot: hudStore.m4Snapshot,
            equipment: hudStore.equipment,
            m4NowMs: hudStore.m4NowMs,
            statusKey: hudStore.m4StatusKey,
            onlineSessionActive: false,
            onAction: m4.handleM4Action,
          })
        : null,
    )
    expect(mountedPm.host.querySelector('[data-testid="m4-tab-profession"]')).toBeNull()
    expect(mountedPm.host.querySelector('[data-testid="m4-tab-nodes"]')).toBeNull()
    expect(mountedPm.host.querySelector('[data-testid="consignment-guest-lock-card"]')).not.toBeNull()
    expect(mountedPm.host.querySelector('[data-testid="btn-market-create-listing"]')).toBeNull()
    mountedPm.unmount()

    // Core M4 0-Stamina profession learn/equip, harvest range guard, and alcohol sect block work directly via m4Controller.
    const outRangeHarvest = m4.handleM4Action({ kind: 'world_harvest_node', nodeId: 'node_starter_bamboo_unlimited' })
    expect(outRangeHarvest.ok).toBe(false)
    expect(hudStore.m4StatusKey).toBe('m4.errors.out_of_range')
    m4.handleM4Action({ kind: 'profession_consume', consumableId: 'my_tuu_ngo_dao' })
    expect(hudStore.m4StatusKey).toBe('sects.errors.alcohol_forbidden_by_sect')
  })

  it('learns an unowned profession cleanly via M4 actions, equips it, and gathers/crafts with 0 Stamina', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let nowMs = 9_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })

    const m2 = createWorldM2Controller({
      hudStore,
      getCoordinator: () => coordinator,
      getPhaserHost: () => null,
      isDisposed: () => false,
      onSyncM4: () => m4.syncM4Projection(),
    })
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: vi.fn(),
      onAfterMutation: () => m2.syncM2Projection(false),
    })

    m2.syncM2Projection(false)
    m4.syncM4Projection()

    expect(m4.handleM4Action({ kind: 'profession_learn_method', methodId: 'profession_moc_lam_nong' }).ok).toBe(true)
    expect(m2.dispatchPanelAction({ kind: 'equip_profession', methodId: 'profession_moc_lam_nong' })).toBe(true)
    expect(hudStore.m4Snapshot?.activeProfessionElement).toBe('wood')

    // Move into range of bamboo grove to harvest herbs; timber now comes from world tree chopping, not herb nodes.
    const bambooNode = coordinator
      .getM4Snapshot()
      .zoneResourceNodes.find((n) => n.nodeId === 'node_starter_bamboo_unlimited')!
    const snapNow = coordinator.getSnapshot()
    const dx = bambooNode.position.x - snapNow.player.x
    const dy = bambooNode.position.y - snapNow.player.y
    const dist = Math.hypot(dx, dy)
    if (dist > 1) {
      coordinator.dispatchCommand({ kind: 'move_direction', dx: dx / dist, dy: dy / dist })
    }
    for (let i = 0; i < 140; i += 1) {
      nowMs += 50
      coordinator.stepFrame(50)
      const cur = coordinator.getSnapshot()
      if (Math.hypot(bambooNode.position.x - cur.player.x, bambooNode.position.y - cur.player.y) <= 80) {
        coordinator.dispatchCommand({ kind: 'stop_move' })
        break
      }
    }
    const harvestRes = m4.handleM4Action({
      kind: 'world_harvest_node',
      nodeId: 'node_starter_bamboo_unlimited',
    })
    expect(harvestRes.ok).toBe(true)
    expect(coordinator.getDetachedSlices().equipment!.materials.cam_thao).toBeGreaterThanOrEqual(3)
    // Chopping requires no combat pressure; return to a safe island checkpoint for the timber stage.
    const safe = coordinator.getDetachedSlices()
    safe.world.currentZoneId = 'tieu_vien_gia_vien'
    expect(coordinator.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices: safe }, nowMs).restored).toBe(true)
    const chopRes = afterMinigame(() => coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.chop_world_tree', treeId: 'tree_island_timber', minigameGrade: 'good' }))
    expect(chopRes, chopRes.reason).toMatchObject({ ok: true })
    expect(coordinator.getDetachedSlices().equipment!.materials.go_tho).toBeGreaterThanOrEqual(2)
    const craftRes = m4.handleM4Action({
      kind: 'profession_manual_craft',
      recipeId: 'wood_log_bamboo_lumber',
      minigameScore01: 0.9,
    })
    expect(craftRes.ok).toBe(true)
    expect(coordinator.getDetachedSlices().player.staminaCurrent).toBe(480)
    expect(coordinator.getDetachedSlices().equipment!.materials.go_than).toBeGreaterThanOrEqual(2)
  })

  it('skips syncUnifiedWallet and online market RPCs in prepareMarketForDrawer/openCommerceDrawer while consignment is launch-locked', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    hudStore.setAuthContext('login', 'online-tester-silver-guard')
    const nowMs = 9_500_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    })
    const slices = coordinator.getDetachedSlices()
    slices.equipment!.silver = 12_345
    coordinator.restoreAndSettle({ version: 3, savedAtMs: nowMs, slices }, nowMs)

    const syncUnifiedWallet = vi.fn()
    const listActiveListings = vi.fn()
    const listUnclaimedMail = vi.fn()
    const fetchPlayerWallet = vi.fn()
    const m4 = createWorldM4Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
      consignmentService: {
        syncUnifiedWallet,
        listActiveListings,
        listUnclaimedMail,
        fetchPlayerWallet,
      } as unknown as Parameters<typeof createWorldM4Controller>[0]['consignmentService'],
    })

    m4.prepareMarketForDrawer()
    m4.openCommerceDrawer()
    expect(syncUnifiedWallet).not.toHaveBeenCalled()
    expect(listActiveListings).not.toHaveBeenCalled()
    expect(listUnclaimedMail).not.toHaveBeenCalled()
    expect(fetchPlayerWallet).not.toHaveBeenCalled()
    expect(coordinator.getDetachedSlices().equipment!.silver).toBe(12_345)
    expect(hudStore.onlineWalletSilver).toBeNull()
  })
})
