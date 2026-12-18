// @vitest-environment jsdom
// Unit & integration regression tests for chat-only once-per-spawn rumors,
// veiled 3D stranger nameplates, physical 3D M5 discovery, and anti-spoiler guarantees.

import * as THREE from 'three'
import { createPinia, getActivePinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { KY_NGO_STEPS, getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import type { KyNgoActiveSpawn } from '@/core/ky-ngo/KyNgoContracts'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import {
  evaluateServerWideEncounterSchedule,
  SERVER_ENCOUNTER_BASE_SLOT_MS,
} from '@/core/quest/ServerWideEncounterScheduler'
import { SCHEDULED_ENCOUNTER_BY_ID } from '@/core/world/WorldScheduleSystem'
import { WUXIA_LIVE_QUEST_CATALOG } from '@/data/quests/wuxiaQuestCatalog'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { createActorSharedAssets, disposeActorSharedAssets } from '@/game/ws3d/ws3dActorUi'
import { Ws3dAssetCache } from '@/game/ws3d/ws3dAssets'
import { DEFAULT_WS3D_COORD_MAPPER } from '@/game/ws3d/ws3dProtoSchema'
import { Ws3dRig2dAssetStore } from '@/game/ws3d/ws3dRig2dLoader'
import { Ws3dRig2dPool } from '@/game/ws3d/ws3dRig2dRenderer'
import { Ws3dRig2dSheetRenderer } from '@/game/ws3d/ws3dRig2dSheetRenderer'
import { Ws3dEncounterSpotsLayer, syncHostScheduleAndEncounters } from '@/game/ws3d/ws3dEncounterSpotsLayer'
import { Ws3dTransientKyNgoActorController } from '@/game/ws3d/ws3dTransientKyNgoActorHelper'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoAmbientToast from './KyNgoAmbientToast.vue'
import WorldM3Overlays from './WorldM3Overlays.vue'
import { formatCrypticKyNgoRumor, KY_NGO_RUMOR_CATALOG } from './kyNgoRumorCatalog'
import { createWorldKyNgoController } from './useWorldKyNgoController'
import { createWorldM5Controller, resolveCurrentZoneActiveEncounterSpots } from './useWorldM5Controller'

function createTestI18n() {
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
}

function mountReactiveComp<T extends Record<string, unknown>>(component: Component, propsObj: T) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj) as T
  const app = createApp({ render: () => h(component, state) }).use(createTestI18n())
  const pinia = getActivePinia()
  if (pinia) app.use(pinia)
  app.mount(host)
  return {
    host,
    state,
    cleanup: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeSpawn(overrides: Partial<KyNgoActiveSpawn> & { stepId: KyNgoActiveSpawn['stepId'] }): KyNgoActiveSpawn {
  const step = getKyNgoStepDef(overrides.stepId)!
  return {
    spawnId: overrides.spawnId ?? `spawn_${overrides.stepId}_1`,
    chainId: step.chainId,
    stepId: overrides.stepId,
    zoneId: overrides.zoneId ?? 'town_lac_duong',
    position: overrides.position ?? { x: 1000, y: 1000 },
    spawnedAtMs: 1_760_000_000_000,
    expiresAtMs: 1_760_001_000_000,
    engaged: overrides.engaged ?? false,
    source: 'debug_forced',
  }
}

describe('KyNgoAmbientToast & Physical 3D Encounter Overhaul', () => {
  it('covers all 19 Wave 6A steps and 11 M5 encounters cleanly with dynamic zone and zero spoilers', () => {
    const mapped = new Set(Object.keys(KY_NGO_RUMOR_CATALOG))
    for (const step of KY_NGO_STEPS) {
      expect(mapped.has(step.stepId), `Missing rumor mapping for ${step.stepId}`).toBe(true)
    }
    const encounterQuests = WUXIA_LIVE_QUEST_CATALOG.filter(
      (q) => q.tier === 'random_common' || q.tier === 'random_legendary',
    )
    expect(encounterQuests.length).toBe(11)
    for (const q of encounterQuests) {
      expect(mapped.has(q.questId), `Missing rumor mapping for ${q.questId}`).toBe(true)
    }

    const i18n = createTestI18n()
    const tFn = (k: string, p?: Record<string, string | number>) => i18n.global.t(k, p ?? {})
    const teFn = (k: string) => i18n.global.te(k)

    const kn02Rumor = formatCrypticKyNgoRumor({
      id: 'kn_02',
      zoneId: 'town_lac_duong',
      translate: tFn,
      hasKey: teFn,
    })
    expect(kn02Rumor).toContain('Trung Châu Thành')
    expect(kn02Rumor).not.toMatch(/Đường Môn|Mãn Thiên Hoa Vũ|Bao Vũ Lê Hoa|\d/)

    const kn04aRumor = formatCrypticKyNgoRumor({
      id: 'kn_04a',
      zoneId: 'road_so_cap_giang_nam',
      translate: tFn,
      hasKey: teFn,
    })
    expect(kn04aRumor).toContain('Trường Đình Quan Đạo')
    expect(kn04aRumor).not.toContain('Quan Đạo Giang Nam')

    const kn09bRumor = formatCrypticKyNgoRumor({
      id: 'kn_09b',
      zoneId: 'tieu_vien_gia_vien',
      translate: tFn,
      hasKey: teFn,
    })
    expect(kn09bRumor).toContain('Vân Tê Đảo')
    expect(kn09bRumor).not.toMatch(/Thái Huyền|Thai Xuan|Lý Bạch|\d|\|/)

    const kn08bRumor = formatCrypticKyNgoRumor({
      id: 'kn_08b',
      zoneId: 'sect_tieu_dao',
      translate: tFn,
      hasKey: teFn,
    })
    expect(kn08bRumor).not.toMatch(/Lăng Ba|Bắc Minh|\b(55|550|80)\b|\|/)
  })

  it('logs Ky Ngo rumors only once per spawnId across WorldM3Overlays modal and drawer toggles', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const notifStore = useUiNotificationStore()

    const mounted = mountReactiveComp(WorldM3Overlays, {
      relayModalOpen: false,
      travelModalMode: 'relay',
      travelZones: [],
      unlockedRelayIds: [],
      unlockedZoneIds: ['zone_starter_courtyard', 'town_lac_duong', 'du_tien_dao'],
      currentZoneId: 'town_lac_duong',
      satKhi: 0,
      redNameRelayExempt: false,
      activeNpcDialog: null,
      travelToastKey: null,
      mountModalOpen: false,
      escortModalOpen: false,
      equipment: null,
    })

    try {
      expect(mounted.host.querySelector('[data-testid="ky-ngo-ambient-toast"]')).toBeNull()

      const spawnA = makeSpawn({ stepId: 'kn_02', spawnId: 'spawn_kn02_once', zoneId: 'town_lac_duong' })
      hudStore.syncKyNgoState(spawnA)
      await nextTick()

      const sysAfterSpawnA = notifStore.history.filter((e) => e.channel === 'system')
      expect(sysAfterSpawnA.length).toBe(1)
      expect(sysAfterSpawnA[0]?.text).toContain('Trung Châu Thành')
      expect(sysAfterSpawnA[0]?.text).not.toMatch(/Mãn Thiên|Đường Môn|\d/)
      expect(hudStore.hasLoggedKyNgoSpawn('spawn_kn02_once')).toBe(true)

      // Toggle drawers, relay modal, mount modal, island station, and Ky Ngo modal multiple times.
      mounted.state.relayModalOpen = true
      hudStore.setActiveM2Drawer('jianghu_chronicle')
      hudStore.setActiveIslandStationSpotId('du_tien_dao_cam_dai')
      await nextTick()

      mounted.state.relayModalOpen = false
      mounted.state.mountModalOpen = true
      hudStore.setActiveM2Drawer(null)
      hudStore.setActiveIslandStationSpotId(null)
      await nextTick()

      mounted.state.mountModalOpen = false
      hudStore.openKyNgoModal()
      await nextTick()
      hudStore.closeKyNgoModal()
      hudStore.syncKyNgoState({ ...spawnA, engaged: true })
      await nextTick()

      // Must STILL have logged exactly once for spawn_kn02_once!
      expect(notifStore.history.filter((e) => e.channel === 'system').length).toBe(1)

      // Spawning a brand new spawnId emits a new once-only rumor in the new zone.
      hudStore.syncKyNgoState(
        makeSpawn({ stepId: 'kn_09b', spawnId: 'spawn_kn09b_next', zoneId: 'tieu_vien_gia_vien' }),
      )
      await nextTick()
      const sysAfterSpawnB = notifStore.history.filter((e) => e.channel === 'system')
      expect(sysAfterSpawnB.length).toBe(2)
      expect(sysAfterSpawnB[1]?.text).toContain('Vân Tê Đảo')
      expect(sysAfterSpawnB[1]?.text).not.toMatch(/Thái Huyền|Lý Bạch|\d/)
    } finally {
      mounted.cleanup()
    }
  })

  it('dedupes server-wide and personal M5 rumors via worldHudStore hooks and falls back cleanly without Pinia', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const markM5Spy = vi.spyOn(hudStore, 'markM5RumorLogged')

    const notifStore = useUiNotificationStore()
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => 1_760_000_000_000, monotonicNow: () => 0 }),
      random: () => 0.15,
    })
    coord.bootOrRestore()
    const baseM5 = coord.getM5Snapshot()

    const mounted = mountReactiveComp<{
      activeSpawn: KyNgoActiveSpawn | null
      m5Snapshot: M5UiSnapshot
    }>(KyNgoAmbientToast, {
      activeSpawn: null,
      m5Snapshot: {
        ...baseM5,
        serverWideEncounter: {
          ...baseM5.serverWideEncounter,
          windowId: 'sw_test_win_1',
          encounterId: 'RQ-COM-02',
          targetZoneId: 'town_lac_duong',
          phase: 'rumor',
          claimedByPlayer: false,
        },
        wuxiaContent: {
          ...baseM5.wuxiaContent,
          randomEncounters: {
            ...baseM5.wuxiaContent.randomEncounters,
            activeEncounter: {
              encounterId: 'RQ-LEG-01',
              tier: 'random_legendary',
              zoneId: 'tieu_vien_gia_vien',
              spawnedAtMs: 1_760_000_000_000,
              expiresAtMs: 1_760_000_600_000,
            },
          },
        },
      },
    })

    try {
      await nextTick()
      expect(markM5Spy).toHaveBeenCalledTimes(2)
      expect(hudStore.hasLoggedM5Rumor('sw_test_win_1')).toBe(true)
      expect(hudStore.hasLoggedM5Rumor('RQ-LEG-01:1760000000000')).toBe(true)
      expect(notifStore.history.length).toBe(2)
      expect(notifStore.history[0]?.text).toContain('Trung Châu Thành')
      expect(notifStore.history[1]?.text).toContain('Vân Tê Đảo')

      // Transitioning server-wide window from rumor -> active must NOT re-log the same windowId.
      mounted.state.m5Snapshot = {
        ...mounted.state.m5Snapshot,
        serverWideEncounter: {
          ...mounted.state.m5Snapshot.serverWideEncounter,
          phase: 'active',
        },
      }
      await nextTick()
      expect(notifStore.history.length).toBe(2)

      // Claimed server-wide window on a fresh windowId must emit zero rumor.
      mounted.state.m5Snapshot = {
        ...mounted.state.m5Snapshot,
        serverWideEncounter: {
          ...mounted.state.m5Snapshot.serverWideEncounter,
          windowId: 'sw_test_win_claimed',
          phase: 'active',
          claimedByPlayer: true,
        },
      }
      await nextTick()
      expect(notifStore.history.length).toBe(2)

      // Test standalone Pinia-free mount does not throw.
      setActivePinia(undefined as unknown as ReturnType<typeof createPinia>)
      const noPinia = mountReactiveComp(KyNgoAmbientToast, {
        activeSpawn: makeSpawn({ stepId: 'kn_01', spawnId: 'spawn_no_pinia' }),
      })
      await nextTick()
      noPinia.cleanup()
    } finally {
      mounted.cleanup()
    }
  })

  it('anonymizes overhead 3D stranger nameplate until engaged and reveals real name once engaged', () => {
    const root = new THREE.Group()
    const assets = createActorSharedAssets(new THREE.Texture())
    const cache = new Ws3dAssetCache()
    const rig2dStore = new Ws3dRig2dAssetStore({ resolveUrlFn: (p) => cache.resolveUrl(p) })
    const pool = new Ws3dRig2dPool(rig2dStore)
    const sheet = new Ws3dRig2dSheetRenderer(rig2dStore)

    const ctxStub = {
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      strokeText: vi.fn(),
      fillText: vi.fn(),
      textAlign: 'center',
      textBaseline: 'middle',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      font: '',
    }
    const origGetContext = HTMLCanvasElement.prototype.getContext
    const ctxSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => ctxStub as unknown as CanvasRenderingContext2D)

    try {
      const controller = new Ws3dTransientKyNgoActorController(
        root,
        assets,
        cache,
        pool,
        sheet,
        (k) => (k === 'kyNgo.ui.veiledStrangerNameplate' ? 'Kỳ Nhân Bí Ẩn' : k === 'kyNgo.worldBadge' ? 'Kỳ Ngộ' : 'Lão Độc Cổ'),
      )
      const step = getKyNgoStepDef('kn_01')!
      const unengagedSpawn = makeSpawn({ stepId: 'kn_01', engaged: false })
      controller.syncSpawn(
        { spawn: unengagedSpawn, step },
        DEFAULT_WS3D_COORD_MAPPER,
        () => 0,
        async () => {},
        () => {},
      )
      const unengagedCalls = ctxStub.fillText.mock.calls.map((c) => String(c[0]))
      expect(unengagedCalls).toContain('Kỳ Nhân Bí Ẩn')
      expect(unengagedCalls).not.toContain('Lão Độc Cổ')

      ctxStub.fillText.mockClear()
      controller.syncSpawn(
        { spawn: { ...unengagedSpawn, engaged: true }, step },
        DEFAULT_WS3D_COORD_MAPPER,
        () => 0,
        async () => {},
        () => {},
      )
      const engagedCalls = ctxStub.fillText.mock.calls.map((c) => String(c[0]))
      expect(engagedCalls).toContain('Lão Độc Cổ')
      expect(engagedCalls).not.toContain('Kỳ Nhân Bí Ẩn')
      controller.dispose()
    } finally {
      ctxSpy.mockRestore()
      HTMLCanvasElement.prototype.getContext = origGetContext
      pool.dispose()
      sheet.dispose()
      disposeActorSharedAssets(assets)
    }
  })

  it('resolves scheduled, active_random, and server_wide 3D encounter clicks in one action and logs loot', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const notifStore = useUiNotificationStore()

    // 1. Scheduled spot (RQ-COM-01 in town_gia_hung during dau/night shichen) at an idle slot timestamp.
    const schedSpot = SCHEDULED_ENCOUNTER_BY_ID.get('RQ-COM-01')!
    const idleSlotBase = Math.floor(1_760_000_000_000 / SERVER_ENCOUNTER_BASE_SLOT_MS) * SERVER_ENCOUNTER_BASE_SLOT_MS
    let wallMs = idleSlotBase + 1_000
    const idleCheck = evaluateServerWideEncounterSchedule(wallMs, [], {})
    if (idleCheck.phase !== 'idle') {
      wallMs = idleCheck.expiresAtMs + 1_000
    }
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.15,
    })
    coord.bootOrRestore()
    const seeded = coord.getDetachedSlices()
    seeded.clock.worldTimeOfDay01 = 0.75 // Ty hour (midnight) matches RQ-COM-01
    if (!seeded.world.unlockedZoneIds.includes(schedSpot.zoneId)) {
      seeded.world.unlockedZoneIds.push(schedSpot.zoneId)
    }
    seeded.world.currentZoneId = schedSpot.zoneId
    seeded.world.position = { ...schedSpot.position }
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: seeded }, wallMs)
    expect(coord.getSnapshot().zoneId).toBe(schedSpot.zoneId)

    const dispatchCommand = vi.fn()
    const triggerHeroActionClip = vi.fn()
    const m5Controller = createWorldM5Controller({
      hudStore,
      getCoordinator: () => coord,
      onAfterMutation: () => {},
    })

    const resSched = m5Controller.handleEncounterSpotClick('RQ-COM-01', {
      host: {
        dispatchCommand,
        triggerHeroActionClip,
        getSimulationEnvironmentState: () => ({ weather: 'clear', timeOfDay: 'auto' }),
      } as unknown as MountedPhaserHost,
    })
    expect(resSched.reason).toBeUndefined()
    expect(resSched.ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.randomEncounters.commonClaimedToday).toBe(1)
    expect(coord.getM5Snapshot().wuxiaContent.randomEncounters.activeEncounter).toBeNull()
    expect(dispatchCommand).toHaveBeenCalledWith({ kind: 'stop_move' })
    expect(triggerHeroActionClip).toHaveBeenCalledTimes(1)
    expect(
      notifStore.history.some((e) => e.channel === 'loot' && e.key === 'jianghu.quests.encounterHarvest.RQ-COM-01'),
    ).toBe(true)

    // 2. Active personal random encounter (RQ-LEG-01) claims in one click and records questReceipt.
    const rndSlices = coord.getDetachedSlices()
    rndSlices.world.currentZoneId = 'zone_starter_courtyard'
    rndSlices.world.position = { x: 1200, y: 1200 }
    rndSlices.wuxiaContent!.randomEncounters.activeEncounter = {
      encounterId: 'RQ-LEG-01',
      tier: 'random_legendary',
      zoneId: 'zone_starter_courtyard',
      spawnedAtMs: wallMs,
      expiresAtMs: wallMs + 600_000,
    }
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: rndSlices }, wallMs)
    const activeSpot = resolveCurrentZoneActiveEncounterSpots(coord).find((s) => s.encounterId === 'RQ-LEG-01')
    expect(activeSpot?.source).toBe('active_random')
    const moveToSpot = coord.getDetachedSlices()
    moveToSpot.world.position = { ...activeSpot!.position }
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: moveToSpot }, wallMs)

    const resActiveRandom = m5Controller.handleEncounterSpotClick('RQ-LEG-01')
    expect(resActiveRandom.ok).toBe(true)
    expect(coord.getM5Snapshot().wuxiaContent.questReceipts['RQ-LEG-01']).toBeDefined()
    expect(
      notifStore.history.some((e) => e.channel === 'loot' && e.key === 'jianghu.quests.encounterHarvest.RQ-LEG-01'),
    ).toBe(true)

    // 3. Active server_wide common spot resolves via server_encounter_claim and despawns cleanly.
    const baseSlot = Math.floor(wallMs / SERVER_ENCOUNTER_BASE_SLOT_MS) + 2
    let swSched = evaluateServerWideEncounterSchedule(baseSlot * SERVER_ENCOUNTER_BASE_SLOT_MS, [], {})
    for (let offset = 0; offset < 48; offset += 1) {
      const candidate = evaluateServerWideEncounterSchedule(
        (baseSlot + offset) * SERVER_ENCOUNTER_BASE_SLOT_MS,
        [],
        coord.getM5Snapshot().wuxiaContent.questReceipts,
      )
      const scheduledConflict = SCHEDULED_ENCOUNTER_BY_ID.get(candidate.encounterId)?.zoneId === candidate.targetZoneId
      if (candidate.tier === 'random_common' && !scheduledConflict) {
        swSched = candidate
        break
      }
    }
    wallMs = swSched.activeStartsAtMs + 5_000 // Active phase
    coord.timeAuthority.rebase(wallMs)
    const swSlices = coord.getDetachedSlices()
    if (!swSlices.world.unlockedZoneIds.includes(swSched.targetZoneId)) {
      swSlices.world.unlockedZoneIds.push(swSched.targetZoneId)
    }
    swSlices.world.currentZoneId = swSched.targetZoneId
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: swSlices }, wallMs)

    const swSpotsBefore = resolveCurrentZoneActiveEncounterSpots(coord)
    const swSpot = swSpotsBefore.find((s) => s.source === 'server_wide')
    expect(swSpot).toBeDefined()
    const moved = coord.getDetachedSlices()
    moved.world.position = { ...swSpot!.position }
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: moved }, wallMs)

    const resSw = m5Controller.handleEncounterSpotClick(swSpot!.encounterId)
    expect(resSw.ok).toBe(true)
    expect(coord.getM5Snapshot().serverWideEncounter.claimedByPlayer).toBe(true)
    const swSpotsAfter = resolveCurrentZoneActiveEncounterSpots(coord)
    expect(swSpotsAfter.some((s) => s.source === 'server_wide')).toBe(false)

    // 4. Bogus ID fails closed with encounter_not_found; night override resolves RQ-COM-01 during daytime clock.
    expect(m5Controller.handleEncounterSpotClick('bogus_encounter_99')).toEqual({
      ok: false,
      reason: 'encounter_not_found',
    })
    const noonSlices = coord.getDetachedSlices()
    noonSlices.clock.worldTimeOfDay01 = 0.25 // Noon shichen (RQ-COM-01 is night-only without override)
    if (!noonSlices.world.unlockedZoneIds.includes('town_gia_hung')) {
      noonSlices.world.unlockedZoneIds.push('town_gia_hung')
    }
    noonSlices.world.currentZoneId = 'town_gia_hung'
    noonSlices.world.position = { ...schedSpot.position }
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: noonSlices }, wallMs)
    const nightTunerRes = m5Controller.handleEncounterSpotClick('RQ-COM-01', {
      host: {
        dispatchCommand,
        triggerHeroActionClip,
        getSimulationEnvironmentState: () => ({ weather: 'clear', timeOfDay: 'night' }),
      } as unknown as MountedPhaserHost,
    })
    expect(nightTunerRes.ok).toBe(true)
  })

  it('memoizes syncHostScheduleAndEncounters with zero getM5Snapshot clones and supports monolith +36,+8 click + poll short-circuit', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()

    const idleSlotBase = Math.floor(1_760_000_000_000 / SERVER_ENCOUNTER_BASE_SLOT_MS) * SERVER_ENCOUNTER_BASE_SLOT_MS
    let wallMs = idleSlotBase + 1_000
    const idleCheck = evaluateServerWideEncounterSchedule(wallMs, [], {})
    if (idleCheck.phase !== 'idle') wallMs = idleCheck.expiresAtMs + 1_000

    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => 0 }),
      random: () => 0.15,
    })
    coord.bootOrRestore()

    const m5Spy = vi.spyOn(coord, 'getM5Snapshot')
    const layer = new Ws3dEncounterSpotsLayer()
    const syncSpotsSpy = vi.spyOn(layer, 'syncSpots')
    const setTransientSpy = vi.fn()
    const snap = coord.getSnapshot()

    // Repeated 60Hz ticks across >1s and anim changes: 0 getM5Snapshot calls and only 1 syncSpots call.
    syncHostScheduleAndEncounters({
      coordinator: coord,
      encounterSpots: layer,
      zoneId: snap.zoneId,
      snapshot: snap,
      timeOfDayMode: 'auto',
      activeWeather: 'clear',
      actorLayer: { setTransientKyNgoSpawn: setTransientSpy },
    })
    wallMs += 1_500
    syncHostScheduleAndEncounters({
      coordinator: coord,
      encounterSpots: layer,
      zoneId: snap.zoneId,
      snapshot: { ...snap, simElapsedSeconds: snap.simElapsedSeconds + 1.5, player: { ...snap.player, activeAnimClip: 'attack' } },
      timeOfDayMode: 'auto',
      activeWeather: 'clear',
      actorLayer: { setTransientKyNgoSpawn: setTransientSpy },
    })
    expect(m5Spy).toHaveBeenCalledTimes(0)
    expect(syncSpotsSpy).toHaveBeenCalledTimes(1)
    expect(setTransientSpy).toHaveBeenCalledTimes(1)

    // Changing timeOfDayMode invalidates memoization cleanly without calling getM5Snapshot.
    syncHostScheduleAndEncounters({
      coordinator: coord,
      encounterSpots: layer,
      zoneId: snap.zoneId,
      snapshot: snap,
      timeOfDayMode: 'noon',
      activeWeather: 'clear',
      actorLayer: { setTransientKyNgoSpawn: setTransientSpy },
    })
    expect(m5Spy).toHaveBeenCalledTimes(0)
    expect(syncSpotsSpy).toHaveBeenCalledTimes(2)

    // Fallback path when a mock coordinator omits getActiveEncounterRenderInput still memoizes syncSpots.
    const fallbackLayer = new Ws3dEncounterSpotsLayer()
    const fbSyncSpy = vi.spyOn(fallbackLayer, 'syncSpots')
    const mockSnap = coord.getM5Snapshot()
    const fallbackCoord = {
      timeAuthority: coord.timeAuthority,
      getM5Snapshot: vi.fn(() => mockSnap),
      getKyNgoSnapshot: () => ({ activeSpawn: null, activeStepDef: null }),
    } as unknown as SessionCoordinator
    syncHostScheduleAndEncounters({
      coordinator: fallbackCoord,
      encounterSpots: fallbackLayer,
      zoneId: snap.zoneId,
      snapshot: snap,
      timeOfDayMode: 'auto',
      activeWeather: 'clear',
    })
    syncHostScheduleAndEncounters({
      coordinator: fallbackCoord,
      encounterSpots: fallbackLayer,
      zoneId: snap.zoneId,
      snapshot: { ...snap, simElapsedSeconds: snap.simElapsedSeconds + 0.5 },
      timeOfDayMode: 'auto',
      activeWeather: 'clear',
    })
    expect(fbSyncSpy).toHaveBeenCalledTimes(1)
    layer.dispose()
    fallbackLayer.dispose()
    m5Spy.mockRestore()

    // useWorldKyNgoController: pollSpawn short-circuits via shouldSkipKyNgoPoll(), and monolith (+36,+8) click tolerance works.
    const rollSpy = vi.spyOn(coord, 'rollOrFetchActiveKyNgoSpawn')
    const skipSpy = vi.spyOn(coord, 'shouldSkipKyNgoPoll').mockReturnValue(true)
    const kyCtrl = createWorldKyNgoController({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => null,
      onAfterMutation: () => {},
    })
    await kyCtrl.pollSpawn()
    expect(skipSpy).toHaveBeenCalledTimes(1)
    expect(rollSpy).not.toHaveBeenCalled()
    skipSpy.mockRestore()

    const dhSlices = coord.getDetachedSlices()
    dhSlices.world.currentZoneId = 'dao_hiep_khach'
    dhSlices.world.storyFlags.unlocked_dao_hiep_khach = true
    dhSlices.world.position = { x: 2898 + 36 + 170, y: 450 + 8 } // 206px from spawn (>175), 170px from companion prop (<=175)
    coord.restoreAndSettle({ ...coord.saveNow(), savedAtMs: wallMs, slices: dhSlices }, wallMs)
    coord.forceSpawnKyNgoStepForTesting('kn_09c', { zoneId: 'dao_hiep_khach' })
    const monolithRes = kyCtrl.handleEncounterClick('ky_ngo:kn_09c')
    expect(monolithRes.ok).toBe(true)
    expect(hudStore.kyNgoModalOpen).toBe(true)
  })
})
