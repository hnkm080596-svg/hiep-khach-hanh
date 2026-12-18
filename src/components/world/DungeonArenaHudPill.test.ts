// @vitest-environment jsdom
// UI & WS3D routing tests for Bi Canh 3D instances: DungeonArenaHudPill, DungeonRunTab button lock + victory exit,
// and suppressBoats / unique textureNamespace / 17-catalog invariance on getProtoZoneRoute.

import * as THREE from 'three'
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import DungeonRunTab from '@/components/dungeon/DungeonRunTab.vue'
import DungeonArenaHudPill from '@/components/world/DungeonArenaHudPill.vue'
import RelayTravelModal from '@/components/world/RelayTravelModal.vue'
import WorldCombatHudOverlay from '@/components/world/WorldCombatHudOverlay.vue'
import WorldM2DrawerHost from '@/components/world/WorldM2DrawerHost.vue'
import { createWorldM6Controller } from '@/components/world/useWorldM6Controller'
import { buildSonHaDoMapLayout } from '@/components/world/worldMapTravelLayout'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DUNGEON_INSTANCE_ZONE_IDS, getDungeonInstanceZoneDef } from '@/core/world/dungeonInstanceZones'
import { buildZoneInteractiveMarkers } from '@/game/ws3d/ws3dInteractiveMarkers'
import { getProtoZoneRoute, PROTO_ZONE_CATALOG } from '@/game/ws3d/ws3dProtoCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'

function mountReactive(
  component: Component,
  propsObj: Record<string, unknown>,
  onEvents?: Record<string, unknown>,
  pinia?: ReturnType<typeof createPinia>,
) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi: viLocale, en } })
  const host = document.createElement('div')
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, { ...state, ...onEvents }) })
  if (pinia) app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return { host, state, unmount: () => app.unmount() }
}

function makeArenaSnap(overrides: Partial<DungeonArenaSnapshot> = {}): DungeonArenaSnapshot {
  return {
    dungeonId: 'dungeon_tang_kinh_cac',
    dungeonNameKey: 'dungeons.dungeon_tang_kinh_cac.name',
    stage: 'wave_1_elites',
    stageIndex: 1,
    totalStages: 3,
    bossPhase: null,
    bossPhase2TelegraphKey: null,
    bossDamageMultiplier: 1,
    bossNameKey: 'dungeonArena.bosses.dungeon_tang_kinh_cac',
    bossHp: 0,
    bossMaxHp: 0,
    livingEnemyCount: 2,
    totalWaveEnemyCount: 2,
    totalDamageDealt: 0,
    chestClaimUnlocked: false,
    bonusTanTuScrollId: null,
    rewardOfferId: null,
    staminaLost: 0,
    arenaZoneId: 'dungeon_tang_kinh_cac',
    previousZoneId: 'town_gia_hung',
    previousPosition: { x: 2208, y: 1200 },
    enemies: [],
    startedAtMs: 1_000,
    endedAtMs: null,
    ...overrides,
  }
}

describe('DungeonArenaHudPill, DungeonRunTab & WS3D dungeon instance routes', () => {
  it('keeps PROTO_ZONE_CATALOG at 17 zones and routes all 7 dungeon instances with suppressBoats=true', () => {
    expect(Object.keys(PROTO_ZONE_CATALOG)).toHaveLength(17)
    const namespaces = new Set<string>()
    for (const id of DUNGEON_INSTANCE_ZONE_IDS) {
      const route = getProtoZoneRoute(id)
      expect(route).not.toBeNull()
      expect(route!.suppressBoats).toBe(true)
      expect(route!.anchorSafeSpawn).toBeDefined()
      expect(namespaces.has(route!.textureNamespace)).toBe(false)
      namespaces.add(route!.textureNamespace)
    }

    // buildZoneInteractiveMarkers suppresses boat markers inside dungeon_* zones even if stray boat spots exist.
    const dungeonZone = getDungeonInstanceZoneDef('dungeon_duoc_vuong_coc')!
    const group = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const markers = buildZoneInteractiveMarkers(
      group,
      dungeonZone,
      [],
      () => 0,
      disposables,
      undefined,
      [{ id: 'stray_boat_1', wx: 10, wz: 10 }],
    )
    expect(markers).toHaveLength(0)
    for (const d of disposables) d.dispose()
  })

  it('renders DungeonArenaHudPill for active combat & victory and emits retreat / openOffers cleanly', async () => {
    const onRetreat = vi.fn()
    const onOpenOffers = vi.fn()
    const mounted = mountReactive(
      DungeonArenaHudPill,
      { arenaSnapshot: makeArenaSnap() },
      { onRetreat, onOpenOffers },
    )
    expect(mounted.host.querySelector('[data-testid="dungeon-arena-hud-pill"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="dungeon-hud-title"]')?.textContent?.trim()).toBeTruthy()
    expect(mounted.host.querySelector('[data-testid="dungeon-hud-wave"]')?.textContent).toContain('1/3')
    expect(mounted.host.querySelector('[data-testid="dungeon-hud-status"]')?.textContent).toContain('2/2')

    const retreatBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-dungeon-hud-retreat"]')!
    expect(retreatBtn.textContent?.trim()).toBe('Rút Khỏi Bí Cảnh')
    retreatBtn.click()
    expect(onRetreat).toHaveBeenCalledTimes(1)

    // Switch to Boss Phase 2 and then Victory:
    mounted.state.arenaSnapshot = makeArenaSnap({
      stage: 'wave_3_boss',
      stageIndex: 3,
      bossPhase: 2,
      bossHp: 650,
      bossMaxHp: 2000,
      livingEnemyCount: 1,
      totalWaveEnemyCount: 1,
    })
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="dungeon-hud-wave"]')?.textContent).toContain('3/3')
    expect(mounted.host.querySelector('[data-testid="dungeon-hud-status"]')?.textContent).toContain('650/2000')

    mounted.state.arenaSnapshot = makeArenaSnap({
      stage: 'victory',
      stageIndex: 3,
      chestClaimUnlocked: true,
      livingEnemyCount: 0,
      totalWaveEnemyCount: 0,
    })
    await nextTick()
    const victoryLeaveBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-dungeon-hud-retreat"]')!
    expect(victoryLeaveBtn.textContent?.trim()).toBe('Rời Bí Cảnh')
    mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-dungeon-hud-offers"]')?.click()
    expect(onOpenOffers).toHaveBeenCalledTimes(1)

    // Idle / retreated hides pill completely:
    mounted.state.arenaSnapshot = null
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="dungeon-arena-hud-pill"]')).toBeNull()
    mounted.unmount()
  })

  it('disables all 7 Enter buttons in DungeonRunTab while any dungeon run is active and exposes victory exit', async () => {
    const coord = new SessionCoordinator()
    coord.bootOrRestore(50_000)
    const m6Snapshot = coord.getM6Snapshot()
    const onAction = vi.fn()
    const mounted = mountReactive(
      DungeonRunTab,
      {
        m6Snapshot,
        playerRealmId: 'postnatal',
        arenaSnapshot: makeArenaSnap({ dungeonId: 'dungeon_tang_kinh_cac', stage: 'wave_1_elites' }),
      },
      { onAction },
    )

    for (const dg of m6Snapshot.dungeons) {
      mounted.host.querySelector<HTMLButtonElement>(`[data-testid="dungeon-card-${dg.dungeonId}"]`)?.click()
      await nextTick()
      const enterBtn = mounted.host.querySelector<HTMLButtonElement>(`[data-testid="btn-dungeon-enter-${dg.dungeonId}"]`)!
      expect(enterBtn.disabled).toBe(true)
    }

    // Victory state shows exit button calling dungeon_abandon:
    mounted.state.arenaSnapshot = makeArenaSnap({
      dungeonId: 'dungeon_tang_kinh_cac',
      stage: 'victory',
      chestClaimUnlocked: true,
      livingEnemyCount: 0,
    })
    await nextTick()
    const leaveBtn = mounted.host.querySelector<HTMLButtonElement>('[data-testid="btn-dungeon-victory-leave"]')
    expect(leaveBtn).not.toBeNull()
    leaveBtn!.click()
    expect(onAction).toHaveBeenCalledWith({ kind: 'dungeon_abandon' })
    mounted.unmount()
  })

  it('wires m6.openDungeonDrawerWithOffers() into KeepAlive WorldM2DrawerHost -> Offers tab and locks Son Ha Do inside dungeon_*', async () => {
    const pinia = setActivePinia(createPinia())
    const hudStore = useWorldHudStore(pinia)
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => 1_760_900_000_000, monotonicNow: () => 0 }),
    })
    coordinator.bootOrRestore()
    const m6 = createWorldM6Controller({
      hudStore,
      getCoordinator: () => coordinator,
      onAfterMutation: () => {},
    })

    // First open drawer normally (defaults to Dungeons tab and caches via KeepAlive):
    m6.openDungeonDrawer()
    expect(hudStore.activeM2Drawer).toBe('dungeon_bestiary')
    const drawerMount = mountReactive(
      WorldM2DrawerHost,
      {
        activeDrawer: hudStore.activeM2Drawer,
        progression: coordinator.getDetachedSlices().progression,
        m6Snapshot: hudStore.m6Snapshot,
        activeArena: hudStore.activeDungeonArena,
      },
      undefined,
      pinia,
    )
    await vi.dynamicImportSettled()
    await nextTick()
    expect(drawerMount.host.querySelector('[data-testid="dungeon-master-detail"]')).not.toBeNull()

    // Switch drawer tab to heart_methods (KeepAlive caches DungeonBestiaryPanel on 'dungeons'), then call openDungeonDrawerWithOffers()!
    hudStore.setActiveM2Drawer('heart_methods')
    drawerMount.state.activeDrawer = hudStore.activeM2Drawer
    await vi.dynamicImportSettled()
    await nextTick()
    m6.openDungeonDrawerWithOffers()
    drawerMount.state.activeDrawer = hudStore.activeM2Drawer
    drawerMount.state.m6Snapshot = hudStore.m6Snapshot
    await vi.dynamicImportSettled()
    await nextTick()
    expect(hudStore.activeM2Drawer).toBe('dungeon_bestiary')
    expect(
      drawerMount.host.querySelector('[data-testid="reward-offers-list"], [data-testid="offers-empty-state"]'),
    ).not.toBeNull()

    // Calling openDungeonDrawerWithOffers() while already open keeps it open on Offers (does not toggle closed).
    m6.openDungeonDrawerWithOffers()
    await nextTick()
    expect(hudStore.activeM2Drawer).toBe('dungeon_bestiary')
    drawerMount.unmount()

    // Inside dungeon_co_lo_ren, buildSonHaDoMapLayout & RelayTravelModal lock all travel nodes cleanly.
    const layout = buildSonHaDoMapLayout({
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: new Set(['relay_gia_hung']),
      currentZoneId: 'dungeon_co_lo_ren',
      satKhi: 0,
      redNameRelayExempt: false,
      convoyLocked: false,
      inCombat: false,
    })
    for (const node of layout.nodes) {
      expect(node.canTravel).toBe(false)
      expect(node.isDisabled).toBe(true)
    }

    const relayMount = mountReactive(RelayTravelModal, {
      travelZones: coordinator.listResolvedTravelZones(),
      unlockedRelayIds: ['relay_gia_hung'],
      currentZoneId: 'dungeon_co_lo_ren',
      satKhi: 0,
      redNameRelayExempt: false,
    })
    expect(relayMount.host.querySelector('[data-testid="relay-dungeon-lock-banner"]')).not.toBeNull()
    expect(relayMount.host.querySelector('[data-testid="son-ha-do-statusbar"]')?.textContent).toContain(
      viLocale.dungeons.dungeon_co_lo_ren.name,
    )
    expect(relayMount.host.querySelector<HTMLButtonElement>('[data-testid="map-node-zone-town_gia_hung"]')?.disabled).toBe(true)
    relayMount.unmount()
  })

  it('mounts DungeonArenaHudPill inside WorldCombatHudOverlay and forwards retreatDungeonArena and openDungeonOffers', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore(pinia)
    hudStore.setActiveDungeonArena(
      makeArenaSnap({
        stage: 'victory',
        stageIndex: 3,
        chestClaimUnlocked: true,
        livingEnemyCount: 0,
        totalWaveEnemyCount: 0,
      }),
    )

    const onRetreatDungeonArena = vi.fn()
    const onOpenDungeonOffers = vi.fn()
    const mounted = mountReactive(
      WorldCombatHudOverlay,
      {
        playerDisplayName: 'Hiệp Khách',
        hp: 500,
        maxHp: 500,
        mp: 100,
        maxMp: 100,
        ward: 0,
        alive: true,
        isInCombat: false,
        isResting: false,
        combatExp: 0,
        insightPool: 0,
        chuThienRemainderSeconds: 0,
        selectedTarget: null,
        skillSlots: [],
        autoCombatEnabled: false,
      },
      { onRetreatDungeonArena, onOpenDungeonOffers },
      pinia,
    )
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="dungeon-arena-hud-pill"]')).not.toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-dungeon-hud-retreat"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="btn-dungeon-hud-offers"]') as HTMLButtonElement).click()
    expect(onRetreatDungeonArena).toHaveBeenCalledTimes(1)
    expect(onOpenDungeonOffers).toHaveBeenCalledTimes(1)

    hudStore.setActiveDungeonArena(null)
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="dungeon-arena-hud-pill"]')).toBeNull()
    mounted.unmount()
  })
})
