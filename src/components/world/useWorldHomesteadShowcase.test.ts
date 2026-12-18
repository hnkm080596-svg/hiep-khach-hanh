// Unit test for Du Tien Dao station showcase lifecycle (1.2s intro -> modal open -> closing exit + WASD/Esc cancel).
// @vitest-environment jsdom

import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION, DU_TIEN_DAO_ZONE_DEF } from '@/data/maps/duTienDaoZoneManifest'
import { useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldHomesteadController } from './useWorldHomesteadController'

describe('useWorldHomesteadController station showcase', () => {
  it('drives 1.2s station showcase before opening IslandStationModal, closes into closing exit, and cancels on WASD/Esc', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let wallMs = 1_700_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    // Place hero within arrival radius of art_cam_nghe (1615, 1475)
    slices.world.position = { x: 1615, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

    const phases: Array<{ spotId: string; phase: string; progress01: number } | null> = []
    const homestead = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
      onAfterMutation: () => {},
      onGuideZone: () => {},
      onStationShowcaseChange: (st) => phases.push(st),
    })

    const startRes = homestead.walkToAndInteractSpot('art_cam_nghe')
    expect(startRes.ok).toBe(true)
    expect(hudStore.activeIslandStationSpotId).toBeNull()
    expect(phases[0]?.phase).toBe('intro')

    // At 600ms showcase is still intro and modal stays closed.
    wallMs += 600
    coordinator.stepFrame(600)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBeNull()
    expect(phases[phases.length - 1]?.phase).toBe('intro')

    // At 1250ms showcase completes -> opens modal and switches showcase to 'open'.
    wallMs += 650
    coordinator.stepFrame(650)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBe('art_cam_nghe')
    expect(phases[phases.length - 1]?.phase).toBe('open')

    // Closing modal transitions cleanly to 'closing' (0.7s exit) then clears back to null.
    hudStore.setActiveIslandStationSpotId(null)
    homestead.syncStationOverlayClosed()
    expect(phases[phases.length - 1]?.phase).toBe('closing')
    wallMs += 350
    coordinator.stepFrame(350)
    homestead.checkPendingSpotArrival()
    expect(phases[phases.length - 1]?.phase).toBe('closing')
    wallMs += 400
    coordinator.stepFrame(400)
    homestead.checkPendingSpotArrival()
    expect(phases[phases.length - 1]).toBeNull()

    // cancelIntroShowcase cancels ONLY intro (never swallowing Esc when modal is open).
    homestead.walkToAndInteractSpot('art_cam_nghe')
    expect(homestead.cancelIntroShowcase()).toBe(true)
    expect(phases[phases.length - 1]).toBeNull()
    homestead.walkToAndInteractSpot('art_cam_nghe')
    wallMs += 1_250
    coordinator.stepFrame(1_250)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBe('art_cam_nghe')
    expect(homestead.cancelIntroShowcase()).toBe(false)
    hudStore.setActiveIslandStationSpotId(null)
    homestead.syncStationOverlayClosed()
    wallMs += 750
    coordinator.stepFrame(750)
    homestead.checkPendingSpotArrival()
    expect(phases[phases.length - 1]).toBeNull()

    // Canceling during intro via WASD aborts at 0 cost and never opens modal.
    homestead.walkToAndInteractSpot('art_cam_nghe')
    expect(phases[phases.length - 1]?.phase).toBe('intro')
    coordinator.dispatchCommand({ kind: 'move_direction', dx: 1, dy: 0 })
    wallMs += 50
    coordinator.stepFrame(50)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBeNull()
    expect(phases[phases.length - 1]).toBeNull()

    // External WorldScene cancellation syncs without resurrecting showcase or modal.
    const bridgeBox: { current: { spotId: string; phase: 'intro' | 'open' | 'closing'; progress01: number } | null } = {
      current: null,
    }
    ;(globalThis as { __hkhPhaserGame?: unknown }).__hkhPhaserGame = {
      scene: {
        getScene: (id: string) =>
          id === 'WorldScene'
            ? {
                setStationShowcaseState: (st: typeof bridgeBox.current) => {
                  bridgeBox.current = st
                },
                getStationShowcaseState: () => bridgeBox.current,
              }
            : undefined,
      },
    }
    try {
      homestead.walkToAndInteractSpot('art_cam_nghe')
      expect(bridgeBox.current?.phase).toBe('intro')
      // Simulated wall-blocked WASD cancel in Ws3dWorldHost sets showcase to null.
      bridgeBox.current = null
      wallMs += 1_250
      coordinator.stepFrame(1_250)
      homestead.checkPendingSpotArrival()
      expect(hudStore.activeIslandStationSpotId).toBeNull()
      expect(phases[phases.length - 1]).toBeNull()
    } finally {
      delete (globalThis as { __hkhPhaserGame?: unknown }).__hkhPhaserGame
    }

    // Toggling Chu Thien off clears isResting so hero stands up cleanly.
    expect(homestead.handleHomesteadAction({ kind: 'toggle_chu_thien' }).ok).toBe(true)
    expect(coordinator.getSnapshot().isResting).toBe(true)
    expect(homestead.handleHomesteadAction({ kind: 'toggle_chu_thien' }).ok).toBe(true)
    expect(coordinator.getSnapshot().isResting).toBe(false)
  })

  it('triggers showcase at dist === 99 inside [E] prompt range and keeps pendingWalkSpotId during zoneTransitioning', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let wallMs = 1_710_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
    // art_cam_nghe is at (1630, 1475) with interactRadiusPx: 100 -> place hero on walkable east bridge at dist === 99 (1729, 1475).
    slices.world.position = { x: 1729, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

    const phases: Array<{ spotId: string; phase: string; progress01: number } | null> = []
    const homestead = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
      onAfterMutation: () => {},
      onGuideZone: () => {},
      onStationShowcaseChange: (st) => phases.push(st),
    })

    const immediateRes = homestead.walkToAndInteractSpot('art_cam_nghe')
    expect(immediateRes).toEqual({ ok: true, data: { showcasingSpotId: 'art_cam_nghe' } })
    expect(homestead.pendingWalkSpotId.value).toBeNull()
    expect(phases[phases.length - 1]?.phase).toBe('intro')
    homestead.cancelStationShowcase()

    // Start outside arrival radius (dist === 130), move to dist === 99, then stop: checkPendingSpotArrival triggers showcase.
    slices.world.position = { x: 1760, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    const walkRes = homestead.walkToAndInteractSpot('art_cam_nghe')
    expect(walkRes).toEqual({ ok: true, data: { walkingToSpotId: 'art_cam_nghe' } })
    expect(homestead.pendingWalkSpotId.value).toBe('art_cam_nghe')
    slices.world.position = { x: 1729, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    homestead.checkPendingSpotArrival()
    expect(homestead.pendingWalkSpotId.value).toBeNull()
    expect(phases[phases.length - 1]?.phase).toBe('intro')
    wallMs += 1_250
    coordinator.stepFrame(1_250)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBe('art_cam_nghe')
    hudStore.setActiveIslandStationSpotId(null)
    homestead.cancelStationShowcase()

    // Zone transition curtain after boat teleport must NOT increment pendingWalkIdleTicks or clear pendingWalkSpotId.
    slices.world.position = { x: 1860, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    const idleHomestead = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: () => {},
      onAfterMutation: () => {},
      onGuideZone: () => {},
    })
    hudStore.setZoneTransition(true, DU_TIEN_DAO_ZONE_ID)
    idleHomestead.walkToAndInteractSpot('art_cam_nghe')
    expect(idleHomestead.pendingWalkSpotId.value).toBe('art_cam_nghe')
    for (let tick = 0; tick < 8; tick += 1) {
      idleHomestead.checkPendingSpotArrival()
    }
    expect(idleHomestead.pendingWalkSpotId.value).toBe('art_cam_nghe')

    // Once transition curtain clears and hero stays idle (> 4 ticks), pendingWalkSpotId clears normally.
    hudStore.setZoneTransition(false, DU_TIEN_DAO_ZONE_ID)
    for (let tick = 0; tick < 5; tick += 1) {
      idleHomestead.checkPendingSpotArrival()
    }
    expect(idleHomestead.pendingWalkSpotId.value).toBeNull()

    // Recovery flow: if hero resumes moving into dist === 99 after curtain clears, showcase still triggers.
    hudStore.setZoneTransition(true, DU_TIEN_DAO_ZONE_ID)
    slices.world.position = { x: 1860, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    const recoveredPhases: Array<{ spotId: string; phase: string } | null> = []
    const recoverHomestead = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
      onAfterMutation: () => {},
      onGuideZone: () => {},
      onStationShowcaseChange: (st) => recoveredPhases.push(st ? { spotId: st.spotId, phase: st.phase } : null),
    })
    recoverHomestead.walkToAndInteractSpot('art_cam_nghe')
    for (let tick = 0; tick < 8; tick += 1) recoverHomestead.checkPendingSpotArrival()
    expect(recoverHomestead.pendingWalkSpotId.value).toBe('art_cam_nghe')
    hudStore.setZoneTransition(false, DU_TIEN_DAO_ZONE_ID)
    slices.world.position = { x: 1729, y: 1475 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    recoverHomestead.checkPendingSpotArrival()
    expect(recoverHomestead.pendingWalkSpotId.value).toBeNull()
    expect(recoveredPhases[recoveredPhases.length - 1]).toEqual({ spotId: 'art_cam_nghe', phase: 'intro' })
    recoverHomestead.cancelStationShowcase()
  })

  it('enforces 104px arrival boundary on boat_dock and walks cleanly from art_cong_tuong to art_trong_duoc', () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    let wallMs = 1_720_000_000_000
    const coordinator = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
      random: () => 0.5,
    })
    coordinator.bootOrRestore()
    const slices = coordinator.getDetachedSlices()
    slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID

    let boatMapOpens = 0
    const phases: Array<{ spotId: string; phase: string } | null> = []
    const homestead = createWorldHomesteadController({
      hudStore,
      getCoordinator: () => coordinator,
      dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
      onAfterMutation: () => {},
      onGuideZone: () => {},
      onOpenBoatMap: () => {
        boatMapOpens += 1
      },
      onStationShowcaseChange: (st) => phases.push(st ? { spotId: st.spotId, phase: st.phase } : null),
    })

    // boat_dock at (757, 1787): dist === 104 triggers immediately, dist === 105 walks until dist <= 104.
    slices.world.position = { x: DU_TIEN_DAO_BOAT_DOCK_POSITION.x + 104, y: DU_TIEN_DAO_BOAT_DOCK_POSITION.y }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(homestead.walkToAndInteractSpot('boat_dock')).toEqual({ ok: true })
    expect(boatMapOpens).toBe(1)
    expect(homestead.pendingWalkSpotId.value).toBeNull()

    slices.world.position = { x: DU_TIEN_DAO_BOAT_DOCK_POSITION.x + 105, y: DU_TIEN_DAO_BOAT_DOCK_POSITION.y }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(homestead.walkToAndInteractSpot('boat_dock')).toEqual({ ok: true, data: { walkingToSpotId: 'boat_dock' } })
    expect(boatMapOpens).toBe(1)
    expect(homestead.pendingWalkSpotId.value).toBe('boat_dock')
    slices.world.position = { x: DU_TIEN_DAO_BOAT_DOCK_POSITION.x + 99, y: DU_TIEN_DAO_BOAT_DOCK_POSITION.y }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    homestead.checkPendingSpotArrival()
    expect(boatMapOpens).toBe(2)
    expect(homestead.pendingWalkSpotId.value).toBeNull()

    // Full pathing from art_cong_tuong (2555, 1443) to art_trong_duoc (3074, 1389) arrives cleanly and opens station.
    slices.world.position = { x: 2555, y: 1443 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(homestead.walkToAndInteractSpot('art_trong_duoc')).toEqual({ ok: true, data: { walkingToSpotId: 'art_trong_duoc' } })
    for (let step = 0; step < 300 && homestead.pendingWalkSpotId.value; step += 1) {
      wallMs += 16
      coordinator.stepFrame(16)
      homestead.checkPendingSpotArrival()
    }
    expect(homestead.pendingWalkSpotId.value).toBeNull()
    expect(phases[phases.length - 1]).toEqual({ spotId: 'art_trong_duoc', phase: 'intro' })
    wallMs += 1_250
    coordinator.stepFrame(1_250)
    homestead.checkPendingSpotArrival()
    expect(hudStore.activeIslandStationSpotId).toBe('art_trong_duoc')

    // High-refresh 1ms frames near forge anvil edge must not prematurely drop autoWalkTarget via 0.15px floor.
    hudStore.setActiveIslandStationSpotId(null)
    homestead.cancelStationShowcase()
    slices.world.position = { x: 2560, y: 1443 }
    coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)
    expect(homestead.walkToAndInteractSpot('art_trong_duoc')).toEqual({ ok: true, data: { walkingToSpotId: 'art_trong_duoc' } })
    for (let tick = 0; tick < 8; tick += 1) {
      wallMs += 1
      coordinator.stepFrame(1)
      homestead.checkPendingSpotArrival()
    }
    expect(homestead.pendingWalkSpotId.value).toBe('art_trong_duoc')
  })

  it('quick-walks cleanly from art_cong_tuong cluster positions to art_trong_duoc across 16ms, 50ms, and 100ms frame deltas', () => {
    const startPositions = [
      { x: 2555, y: 1443 },
      { x: 2560, y: 1443 },
      { x: 2560, y: 1435 },
      { x: 2560, y: 1455 },
    ] as const
    const frameDeltas = [16, 50, 100] as const

    for (const startPos of startPositions) {
      for (const dtMs of frameDeltas) {
        setActivePinia(createPinia())
        const hudStore = useWorldHudStore()
        let wallMs = 1_730_000_000_000
        const coordinator = new SessionCoordinator({
          timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
          random: () => 0.5,
        })
        coordinator.bootOrRestore()
        const slices = coordinator.getDetachedSlices()
        slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
        slices.world.position = { ...startPos }
        coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

        const phases: Array<{ spotId: string; phase: string } | null> = []
        const homestead = createWorldHomesteadController({
          hudStore,
          getCoordinator: () => coordinator,
          dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
          onAfterMutation: () => {},
          onGuideZone: () => {},
          onStationShowcaseChange: (st) => phases.push(st ? { spotId: st.spotId, phase: st.phase } : null),
        })

        expect(homestead.walkToAndInteractSpot('art_trong_duoc')).toEqual({
          ok: true,
          data: { walkingToSpotId: 'art_trong_duoc' },
        })
        const maxSteps = Math.ceil(10_000 / dtMs)
        let reachedIntro = false
        for (let step = 0; step < maxSteps; step += 1) {
          expect(homestead.pendingWalkSpotId.value).toBe('art_trong_duoc')
          wallMs += dtMs
          coordinator.stepFrame(dtMs)
          homestead.checkPendingSpotArrival()
          if (phases[phases.length - 1]?.phase === 'intro') {
            reachedIntro = true
            break
          }
        }
        expect(reachedIntro).toBe(true)
        expect(homestead.pendingWalkSpotId.value).toBeNull()

        wallMs += 1_250
        coordinator.stepFrame(1_250)
        homestead.checkPendingSpotArrival()
        expect(hudStore.activeIslandStationSpotId).toBe('art_trong_duoc')
      }
    }
  })

  it('quick-walks from Du Tien Dao west-shore boat arrival and safeSpawn across the wooden bridge past cleft_south to drill_noi_cong_rest across 16ms, 50ms, and 100ms frame deltas', () => {
    const westShoreAfterBoat = DU_TIEN_DAO_ZONE_DEF.relayStations[0]!.position
    const startPoints = [
      { label: 'west_shore_boat_arrival', pos: westShoreAfterBoat, expectBridgeCrossing: true },
      { label: 'safe_spawn', pos: DU_TIEN_DAO_ZONE_DEF.safeSpawn, expectBridgeCrossing: false },
    ] as const
    const frameDeltas = [16, 50, 100] as const

    for (const origin of startPoints) {
      for (const dtMs of frameDeltas) {
        setActivePinia(createPinia())
        const hudStore = useWorldHudStore()
        let wallMs = 1_740_000_000_000
        const coordinator = new SessionCoordinator({
          timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
          random: () => 0.5,
        })
        coordinator.bootOrRestore()
        const slices = coordinator.getDetachedSlices()
        slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
        slices.world.position = { ...origin.pos }
        coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

        const homestead = createWorldHomesteadController({
          hudStore,
          getCoordinator: () => coordinator,
          dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
          onAfterMutation: () => {},
          onGuideZone: () => {},
        })

        expect(homestead.walkToAndInteractSpot('drill_noi_cong_rest')).toEqual({
          ok: true,
          data: { walkingToSpotId: 'drill_noi_cong_rest' },
        })
        const maxSteps = Math.ceil(20_000 / dtMs)
        let crossedBridgeCorridor = false
        for (let step = 0; step < maxSteps && homestead.pendingWalkSpotId.value; step += 1) {
          wallMs += dtMs
          coordinator.stepFrame(dtMs)
          const snap = coordinator.getSnapshot()
          if (snap.player.x >= 1750 && snap.player.x <= 1980 && snap.player.y >= 1430 && snap.player.y <= 1525) {
            crossedBridgeCorridor = true
          }
          homestead.checkPendingSpotArrival()
        }
        expect(homestead.pendingWalkSpotId.value).toBeNull()
        expect(hudStore.activeIslandStationSpotId).toBe('drill_noi_cong_rest')
        if (origin.expectBridgeCrossing) {
          expect(crossedBridgeCorridor).toBe(true)
        }
      }
    }
  })

  it('quick-walks from Du Tien Dao west-shore boat arrival across the wooden bridge past cleft_north to art_y_thuat across 16ms, 50ms, and 100ms frame deltas', () => {
    const westShoreAfterBoat = DU_TIEN_DAO_ZONE_DEF.relayStations[0]!.position
    const frameDeltas = [16, 50, 100] as const

    for (const dtMs of frameDeltas) {
      setActivePinia(createPinia())
      const hudStore = useWorldHudStore()
      let wallMs = 1_750_000_000_000
      const coordinator = new SessionCoordinator({
        timeAuthority: new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs }),
        random: () => 0.5,
      })
      coordinator.bootOrRestore()
      const slices = coordinator.getDetachedSlices()
      slices.world.currentZoneId = DU_TIEN_DAO_ZONE_ID
      slices.world.position = { ...westShoreAfterBoat }
      coordinator.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs)

      const phases: Array<{ spotId: string; phase: string } | null> = []
      const homestead = createWorldHomesteadController({
        hudStore,
        getCoordinator: () => coordinator,
        dispatchWorldCommand: (cmd) => coordinator.dispatchCommand(cmd),
        onAfterMutation: () => {},
        onGuideZone: () => {},
        onStationShowcaseChange: (st) => phases.push(st ? { spotId: st.spotId, phase: st.phase } : null),
      })

      expect(homestead.walkToAndInteractSpot('art_y_thuat')).toEqual({
        ok: true,
        data: { walkingToSpotId: 'art_y_thuat' },
      })
      const maxSteps = Math.ceil(25_000 / dtMs)
      let crossedBridgeCorridor = false
      let reachedIntro = false
      for (let step = 0; step < maxSteps; step += 1) {
        expect(homestead.pendingWalkSpotId.value).toBe('art_y_thuat')
        wallMs += dtMs
        coordinator.stepFrame(dtMs)
        const snap = coordinator.getSnapshot()
        if (snap.player.x >= 1750 && snap.player.x <= 1980 && snap.player.y >= 1430 && snap.player.y <= 1525) {
          crossedBridgeCorridor = true
        }
        homestead.checkPendingSpotArrival()
        if (phases[phases.length - 1]?.phase === 'intro') {
          reachedIntro = true
          break
        }
      }
      expect(reachedIntro).toBe(true)
      expect(crossedBridgeCorridor).toBe(true)
      expect(homestead.pendingWalkSpotId.value).toBeNull()

      wallMs += 1_250
      coordinator.stepFrame(1_250)
      homestead.checkPendingSpotArrival()
      expect(hudStore.activeIslandStationSpotId).toBe('art_y_thuat')
    }
  })
})
