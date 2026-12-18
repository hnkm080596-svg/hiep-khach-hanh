// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import {
  HIEM_DIA_CONVOY_ROAD_ZONE_ID,
  NOVICE_CONVOY_ROAD_ZONE_ID,
} from '@/core/contracts/multiplayer'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { ROAD_HIEM_DIA_ZONE_DEF } from '@/data/maps/roadHiemDiaZoneManifest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldLShapeDock from './WorldLShapeDock.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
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

describe('M7 Core Controller: Shards, Duel, Co-op, Convoy Lock & Removed Lien Tang UI', () => {
  it('omits removed Lien Tang dock button while preserving M7 core controller state, duel 1HP floor, co-op offers, and convoy lock', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const dock = mountReactiveComp(WorldLShapeDock, { collapsed: false, activeDrawer: null })
    expect(dock.host.querySelector('[data-testid="btn-drawer-multiplayer_hub"]')).toBeNull()
    dock.unmount()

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

    m7Controller.connectTransport('local_authoritative')
    m7Controller.syncM7Projection()
    expect(hudStore.m7TransportMode).toBe('local_authoritative')
    expect(hudStore.m7Snapshot).not.toBeNull()

    const firstShardId = hudStore.m7Snapshot!.shards[0]!.shardId
    expect(m7Controller.handleM7Action({ kind: 'join_shard', shardId: firstShardId })).toEqual({
      ok: false,
      reason: 'feature_not_open_yet',
    })
    expect(
      m7Controller.handleM7Action({
        kind: 'post_chat',
        senderName: 'Hiep Khach',
        channel: 'world',
        text: 'Xin chao Vo Lam Trung Nguyen',
      }),
    ).toEqual({ ok: false, reason: 'feature_not_open_yet' })

    const remotePeer = hudStore.m7Snapshot!.nearbyPeers[1]!
    expect(
      m7Controller.handleM7Action({
        kind: 'duel_invite',
        opponentId: remotePeer.peerId,
        opponentName: remotePeer.displayName,
      }),
    ).toEqual({ ok: false, reason: 'feature_not_open_yet' })
    expect(m7Controller.handleM7Action({ kind: 'coop_create', dungeonId: 'dungeon_co_lo_ren' })).toEqual({
      ok: false,
      reason: 'feature_not_open_yet',
    })

    expect(
      m7Controller.handleM7Action({
        kind: 'convoy_start',
        routeZoneId: NOVICE_CONVOY_ROAD_ZONE_ID,
        depositSilver: 0,
        cargoValueSilver: 120,
      }).ok,
    ).toBe(true)
    expect(hudStore.m7Snapshot?.fastTravelLockedByConvoy).toBe(true)

    m3Controller.fastTravelRelay('relay_thanh_phong_nam_mon')
    expect(hudStore.travelToastKey).toBe('relay.errors.convoy_blocks_fast_travel')

    expect(m7Controller.handleM7Action({ kind: 'convoy_advance', deltaProgress01: 1 }).ok).toBe(true)
    expect(m7Controller.handleM7Action({ kind: 'convoy_deliver' }).ok).toBe(true)
    expect(hudStore.m7Snapshot?.fastTravelLockedByConvoy).toBe(false)

    expect(m7Controller.handleM7Action({ kind: 'convoy_pk_telegraph' })).toEqual({
      ok: false,
      reason: 'pvp_convoy_dormant',
    })

    const intlifyWarns = warnSpy.mock.calls.filter((args) =>
      String(args[0] ?? '').includes('[intlify]'),
    )
    expect(intlifyWarns).toEqual([])
    warnSpy.mockRestore()
  })

  it('enforces 100% PvE escort on hiem_dia roads and localizes Hac Thuy / Hiem Dia minimap and relay UI', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const wallMs = 1_700_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
    })
    coord.bootOrRestore()

    const m7Ctrl = createWorldM7Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
    })

    const pvpSeed = coord.getDetachedSlices()
    pvpSeed.equipment!.silver = 300
    pvpSeed.world.currentZoneId = HIEM_DIA_CONVOY_ROAD_ZONE_ID
    pvpSeed.world.position = { ...ROAD_HIEM_DIA_ZONE_DEF.safeSpawn }
    expect(coord.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices: pvpSeed }).restored).toBe(true)
    m7Ctrl.syncM7Projection()

    expect(hudStore.m7Snapshot?.currentZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.pvpEnabledInCurrentZone).toBe(false)
    expect(hudStore.m7Snapshot?.shards[0]?.maxPlayers).toBeGreaterThanOrEqual(15)
    expect(hudStore.m7Snapshot?.shards[0]?.maxPlayers).toBeLessThanOrEqual(20)

    expect(
      m7Ctrl.handleM7Action({
        kind: 'convoy_start',
        routeZoneId: HIEM_DIA_CONVOY_ROAD_ZONE_ID,
        depositSilver: 40,
        cargoValueSilver: 260,
      }).ok,
    ).toBe(true)
    expect(hudStore.m7Snapshot?.activeConvoy?.routeZoneId).toBe(HIEM_DIA_CONVOY_ROAD_ZONE_ID)
    expect(hudStore.m7Snapshot?.activeConvoy?.pvpEnabled).toBe(false)
    expect(m7Ctrl.handleM7Action({ kind: 'convoy_pk_robbery', targetConvoyCargoSilver: 260, elapsedTelegraphSec: 3 })).toEqual({
      ok: false,
      reason: 'pvp_convoy_dormant',
    })
    expect(hudStore.m7Snapshot?.satKhi).toBe(0)

    const { getWorldZone } = await import('@/core/world/WorldZoneRegistry')
    const hacThuyHud = mountReactiveComp(WorldZoneMinimap, {
      zone: getWorldZone(HAC_THUY_TOWN_DEF.id)!,
      playerPos: { x: 100, y: 100 },
    })
    expect(hacThuyHud.host.querySelector('[data-testid="hud-zone"]')?.textContent?.trim()).toBe(
      viLocale.world.hacThuyTown,
    )
    hacThuyHud.unmount()

    const roadHud = mountReactiveComp(WorldZoneMinimap, {
      zone: getWorldZone(HIEM_DIA_CONVOY_ROAD_ZONE_ID)!,
      playerPos: { x: 100, y: 100 },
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
