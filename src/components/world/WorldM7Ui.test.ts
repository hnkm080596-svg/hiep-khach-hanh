// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  HIEM_DIA_CONVOY_ROAD_ZONE_ID,
  NOVICE_CONVOY_ROAD_ZONE_ID,
  PRISON_DEBUFF_DURATION_MS,
} from '@/core/contracts/multiplayer'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M7ActionCommand } from '@/core/orchestration/SessionM7Actions'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { ROAD_HIEM_DIA_ZONE_DEF } from '@/data/maps/roadHiemDiaZoneManifest'
import { ROAD_SO_CAP_ZONE_DEF } from '@/data/maps/roadSoCapZoneManifest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import JiangHuMultiplayerPanel from '@/components/multiplayer/JiangHuMultiplayerPanel.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM6Controller } from './useWorldM6Controller'
import { createWorldM7Controller } from './useWorldM7Controller'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountReactiveComp(component: Component, propsObj: Record<string, unknown>) {
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(createTestI18n())
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

describe('M7 JiangHuMultiplayerPanel UI: Shards, Peers, Chat, Duel, Co-op, Convoy Lock & Bounty', () => {
  it('handles Shard Switch, Wuxia Peer Inspect, World Chat, 1v1 Duel 1HP floor, 3p Co-op Offer, and Convoy Fast-Travel Lock with 0 missing keys', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const wallMs = 1_700_000_000_000
    let savedEnvelope: unknown = null
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      storage: { loadRaw: () => savedEnvelope, saveRaw: (env) => (savedEnvelope = env) },
    })
    coordinator.bootOrRestore()

    const m6Controller = createWorldM6Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
    })
    const m3Controller = createWorldM3Controller({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: () => {},
      onSyncM2: () => {},
    })
    const m7Controller = createWorldM7Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {
        m3Controller.syncM3Projection()
        m6Controller.syncM6Projection()
      },
    })

    m7Controller.openMultiplayerDrawer()
    expect(hudStore.activeM2Drawer).toBe('multiplayer_hub')
    expect(hudStore.m7TransportMode).toBe('local_authoritative')
    expect(hudStore.m7Snapshot).not.toBeNull()

    const panel = mountReactiveComp(JiangHuMultiplayerPanel, {
      m7Snapshot: hudStore.m7Snapshot,
      transportMode: hudStore.m7TransportMode,
      nowMs: wallMs,
      statusKey: hudStore.m7StatusKey,
      runAction: (cmd: M7ActionCommand) => {
        const res = m7Controller.handleM7Action(cmd)
        panel.state.m7Snapshot = hudStore.m7Snapshot
        panel.state.statusKey = hudStore.m7StatusKey
        panel.state.transportMode = hudStore.m7TransportMode
        return res
      },
      onAction: (cmd: M7ActionCommand) => {
        m7Controller.handleM7Action(cmd)
        panel.state.m7Snapshot = hudStore.m7Snapshot
        panel.state.statusKey = hudStore.m7StatusKey
        panel.state.transportMode = hudStore.m7TransportMode
      },
    })

    // Shard selection + Peer Inspect Card + World Chat.
    expect(panel.host.querySelector('[data-testid="badge-transport-mode"]')).not.toBeNull()
    const firstShardId = hudStore.m7Snapshot!.shards[0]!.shardId
    ;(panel.host.querySelector(`[data-testid="btn-select-shard-${firstShardId}"]`) as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.preferredShardId).toBe(firstShardId)

    const remotePeer = hudStore.m7Snapshot!.nearbyPeers[1]!
    ;(panel.host.querySelector(`[data-testid="btn-inspect-peer-${remotePeer.peerId}"]`) as HTMLButtonElement).click()
    await nextTick()
    const inspectCard = panel.host.querySelector('[data-testid="peer-inspect-card"]')
    expect(inspectCard).not.toBeNull()
    expect(inspectCard?.textContent).toContain(remotePeer.displayName)
    expect(inspectCard?.textContent).toContain(viLocale.multiplayer.stances[remotePeer.stance])

    const chatInput = panel.host.querySelector('[data-testid="input-world-chat"]') as HTMLInputElement
    chatInput.value = 'Xin chao Vo Lam Trung Nguyen'
    chatInput.dispatchEvent(new Event('input'))
    ;(panel.host.querySelector('[data-testid="btn-send-world-chat"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="world-chat-list"]')?.textContent).toContain(
      'Xin chao Vo Lam Trung Nguyen',
    )

    // Tab 2: 1v1 Non-Lethal Duel (step countdown -> active, strike hits 1 HP floor) & 3p Co-op ClaimResourcePool.
    ;(panel.host.querySelector('[data-testid="m7-tab-duel-coop"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.querySelector('[data-testid="badge-duel-non-lethal"]')).not.toBeNull()
    expect(panel.host.querySelector('[data-testid="badge-coop-claim-pool"]')).not.toBeNull()

    ;(panel.host.querySelector('[data-testid="btn-duel-start"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.activeDuel?.status).toBe('countdown')
    for (let i = 0; i < 4; i += 1) {
      coordinator.stepFrame(1_000)
    }
    m7Controller.syncM7Projection()
    panel.state.m7Snapshot = hudStore.m7Snapshot
    await nextTick()
    expect(hudStore.m7Snapshot?.activeDuel?.status).toBe('active')

    ;(panel.host.querySelector('[data-testid="btn-duel-resolve-win"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.activeDuel?.status).toBe('finished')
    expect(hudStore.m7Snapshot?.activeDuel?.opponentHp).toBe(1)
    expect(hudStore.m7Snapshot?.duelWins).toBe(1)

    ;(panel.host.querySelector('[data-testid="btn-coop-create"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.activeCoop?.memberIds.length).toBe(3)
    const offersBefore = coordinator.getM6Snapshot().dungeonReward.pendingOffers.length
    ;(panel.host.querySelector('[data-testid="btn-coop-clear"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.coopClears).toBe(1)
    expect(coordinator.getM6Snapshot().dungeonReward.pendingOffers.length).toBe(offersBefore + 1)

    // Tab 3: Manual Convoy Fast-Travel Lock, localized route name & Safe Zone PK block.
    ;(panel.host.querySelector('[data-testid="m7-tab-convoy-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-convoy-start-safe"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.fastTravelLockedByConvoy).toBe(true)
    expect(panel.host.querySelector('[data-testid="convoy-fast-travel-lock"]')).not.toBeNull()
    const safeRouteLabel =
      panel.host.querySelector('[data-testid="active-convoy-route-label"]')?.textContent?.trim() ?? ''
    expect(safeRouteLabel).toBe(viLocale.world.roadSoCap)
    expect(safeRouteLabel).not.toBe(NOVICE_CONVOY_ROAD_ZONE_ID)

    m3Controller.fastTravelRelay('relay_thanh_phong_nam_mon')
    expect(hudStore.travelToastKey).toBe('relay.errors.convoy_blocks_fast_travel')

    ;(panel.host.querySelector('[data-testid="btn-convoy-deliver"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.fastTravelLockedByConvoy).toBe(false)

    // In Safe Zone, PK robbery cleanly surfaces safe_zone_blocks_pk error banner.
    ;(panel.host.querySelector('[data-testid="btn-convoy-rob-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7StatusKey).toBe('m7.errors.safe_zone_blocks_pk')
    expect(panel.host.querySelector('[data-testid="m7-status-banner"]')?.textContent?.trim()).toBe(
      viLocale.m7.errors.safe_zone_blocks_pk,
    )
    panel.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('enforces 0-PvP guard on novice road and executes real road_hiem_dia_tay_nam PK Robbery (+100 Sat Khi) and Level A Capture', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const wallMs = 1_700_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    coord.bootOrRestore()

    // Seed character onto real novice highway road_so_cap_giang_nam first to prove 0-PvP road guard.
    const noviceSeed = coord.getDetachedSlices()
    noviceSeed.world.currentZoneId = ROAD_SO_CAP_ZONE_DEF.id
    noviceSeed.world.position = { ...ROAD_SO_CAP_ZONE_DEF.safeSpawn }
    expect(coord.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: noviceSeed }).restored).toBe(true)

    const m7Ctrl = createWorldM7Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
    })
    m7Ctrl.openMultiplayerDrawer()

    const dispatchedCmds: M7ActionCommand[] = []
    const panel = mountReactiveComp(JiangHuMultiplayerPanel, {
      m7Snapshot: hudStore.m7Snapshot,
      transportMode: hudStore.m7TransportMode,
      nowMs: wallMs,
      statusKey: hudStore.m7StatusKey,
      runAction: (cmd: M7ActionCommand) => {
        dispatchedCmds.push(cmd)
        const res = m7Ctrl.handleM7Action(cmd)
        panel.state.m7Snapshot = hudStore.m7Snapshot
        panel.state.statusKey = hudStore.m7StatusKey
        return res
      },
      onAction: (cmd: M7ActionCommand) => {
        dispatchedCmds.push(cmd)
        m7Ctrl.handleM7Action(cmd)
        panel.state.m7Snapshot = hudStore.m7Snapshot
        panel.state.statusKey = hudStore.m7StatusKey
      },
    })

    ;(panel.host.querySelector('[data-testid="m7-tab-convoy-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-convoy-rob-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7StatusKey).toBe('m7.errors.novice_convoy_road_no_pvp')
    expect(hudStore.m7Snapshot?.satKhi).toBe(0)

    // Move onto real registered PvP highway (road_hiem_dia_tay_nam) with zero synthetic overrides.
    const pvpSeed = coord.getDetachedSlices()
    pvpSeed.world.currentZoneId = HIEM_DIA_CONVOY_ROAD_ZONE_ID
    pvpSeed.world.position = { ...ROAD_HIEM_DIA_ZONE_DEF.safeSpawn }
    expect(coord.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: pvpSeed }).restored).toBe(true)
    m7Ctrl.syncM7Projection()
    panel.state.m7Snapshot = hudStore.m7Snapshot
    panel.state.statusKey = hudStore.m7StatusKey
    await nextTick()

    // Convoy-road shard enforces 15-20 capacity and renders localized roadHiemDia label.
    expect(hudStore.m7Snapshot?.currentZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.pvpEnabledInCurrentZone).toBe(true)
    expect(hudStore.m7Snapshot?.shards[0]?.maxPlayers).toBeGreaterThanOrEqual(15)
    expect(hudStore.m7Snapshot?.shards[0]?.maxPlayers).toBeLessThanOrEqual(20)
    ;(panel.host.querySelector('[data-testid="m7-tab-shard"]') as HTMLButtonElement).click()
    await nextTick()
    expect(panel.host.textContent).toContain(viLocale.world.roadHiemDia)

    ;(panel.host.querySelector('[data-testid="m7-tab-convoy-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    // Complete 1 free novice convoy first so character holds >= 40 Silver for the PvP deposit.
    ;(panel.host.querySelector('[data-testid="btn-convoy-start-safe"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-convoy-deliver"]') as HTMLButtonElement).click()
    await nextTick()
    ;(panel.host.querySelector('[data-testid="btn-convoy-start-pvp"]') as HTMLButtonElement).click()
    await nextTick()

    const pvpStartCmd = dispatchedCmds.find(
      (c): c is Extract<M7ActionCommand, { kind: 'convoy_start' }> =>
        c.kind === 'convoy_start' && c.depositSilver === 40,
    )
    expect(pvpStartCmd?.routeZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.activeConvoy?.routeZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.activeConvoy?.pvpEnabled).toBe(true)
    const pvpRouteLabel =
      panel.host.querySelector('[data-testid="active-convoy-route-label"]')?.textContent?.trim() ?? ''
    expect(pvpRouteLabel).toBe(viLocale.world.roadHiemDia)
    expect(pvpRouteLabel).not.toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)

    ;(panel.host.querySelector('[data-testid="btn-convoy-rob-pvp"]') as HTMLButtonElement).click()
    await nextTick()

    expect(hudStore.m7Snapshot?.satKhi).toBe(100)
    expect(hudStore.m7Snapshot?.stolenContrabandSilver).toBeGreaterThan(0)
    expect(hudStore.m7Snapshot?.wantedBountySilver).toBeGreaterThan(0)

    ;(panel.host.querySelector('[data-testid="btn-bounty-capture-level-a"]') as HTMLButtonElement).click()
    await nextTick()

    expect(hudStore.m7Snapshot?.stolenContrabandSilver).toBe(0)
    expect(hudStore.m7Snapshot?.wantedBountySilver).toBe(0)
    expect(hudStore.m7Snapshot?.satKhi).toBe(0)
    expect(hudStore.m7Snapshot?.prisonDebuffUntilMs).toBe(wallMs + PRISON_DEBUFF_DURATION_MS)
    panel.unmount()

    // Verify High-Risk Hiem Dia Tay Nam convoy button starts convoy_start with HIEM_DIA_CONVOY_ROAD_ZONE_ID.
    const hiemDiaCoord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    hiemDiaCoord.bootOrRestore()
    const richSeed = hiemDiaCoord.getDetachedSlices()
    richSeed.equipment!.silver = 300
    richSeed.world.currentZoneId = HIEM_DIA_CONVOY_ROAD_ZONE_ID
    hiemDiaCoord.restoreAndSettle({ version: 1, savedAtMs: wallMs, slices: richSeed })
    const hiemDiaCtrl = createWorldM7Controller({
      hudStore,
      getCoordinator: () => hiemDiaCoord,
      onAfterMutation: () => {},
    })
    hiemDiaCtrl.openMultiplayerDrawer()
    const hiemDiaPanel = mountReactiveComp(JiangHuMultiplayerPanel, {
      m7Snapshot: hudStore.m7Snapshot,
      transportMode: hudStore.m7TransportMode,
      nowMs: wallMs,
      statusKey: hudStore.m7StatusKey,
      runAction: (cmd: M7ActionCommand) => {
        const res = hiemDiaCtrl.handleM7Action(cmd)
        hiemDiaPanel.state.m7Snapshot = hudStore.m7Snapshot
        hiemDiaPanel.state.statusKey = hudStore.m7StatusKey
        return res
      },
    })
    ;(hiemDiaPanel.host.querySelector('[data-testid="m7-tab-convoy-pvp"]') as HTMLButtonElement).click()
    await nextTick()
    ;(hiemDiaPanel.host.querySelector('[data-testid="btn-convoy-start-hiem-dia"]') as HTMLButtonElement).click()
    await nextTick()
    expect(hudStore.m7Snapshot?.activeConvoy?.routeZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.activeConvoy?.pvpEnabled).toBe(true)
    const hiemDiaLabel =
      hiemDiaPanel.host.querySelector('[data-testid="active-convoy-route-label"]')?.textContent?.trim() ?? ''
    expect(hiemDiaLabel).toBe(viLocale.world.roadHiemDia)
    expect(hiemDiaLabel).not.toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    hiemDiaPanel.unmount()

    // Verify HUD header and RelayTravelModal localize town_hac_thuy & road_hiem_dia_tay_nam cleanly.
    const hacThuyHud = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'grandmaster',
      activeSectId: null,
      currentZoneId: HAC_THUY_TOWN_DEF.id,
      equippedTitleId: null,
      simTickCount: 12,
      simElapsedSeconds: 0.6,
      phaserReady: true,
    })
    expect(hacThuyHud.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.hacThuyTown,
    )
    hacThuyHud.unmount()

    const roadHud = mountReactiveComp(WorldHudHeader, {
      activeRealmId: 'grandmaster',
      activeSectId: null,
      currentZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
      equippedTitleId: null,
      simTickCount: 13,
      simElapsedSeconds: 0.65,
      phaserReady: true,
    })
    expect(roadHud.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.roadHiemDia,
    )
    roadHud.unmount()

    const relayModal = mountReactiveComp(RelayTravelModal, {
      travelZones: [HAC_THUY_TOWN_DEF, ROAD_HIEM_DIA_ZONE_DEF],
      unlockedRelayIds: ['relay_town_hac_thuy', 'relay_road_hiem_dia_tay_nam'],
      currentZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
      satKhi: 0,
      redNameRelayExempt: false,
    })
    expect(relayModal.host.textContent).toContain(viLocale.world.hacThuyTown)
    expect(relayModal.host.textContent).toContain(viLocale.world.roadHiemDia)
    expect(relayModal.host.textContent).toContain(viLocale.relay.stations.town_hac_thuy)
    expect(relayModal.host.textContent).toContain(viLocale.relay.stations.road_hiem_dia_tay_nam)
    relayModal.unmount()

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })
})
