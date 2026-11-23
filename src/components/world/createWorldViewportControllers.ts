// Composes M2, M3, M4, and M5 presentation controllers for WorldViewport.vue
// while keeping viewport shell size and cognitive complexity well below limits.

import type { CombatCommand } from '@/core/contracts/combat'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import { createWorldM2Controller } from './useWorldM2Controller'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM4Controller } from './useWorldM4Controller'
import { createWorldM5Controller } from './useWorldM5Controller'
import { createWorldM6Controller } from './useWorldM6Controller'
import { createWorldM7Controller } from './useWorldM7Controller'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export function createWorldViewportControllers(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly isDisposed: () => boolean
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
}) {
  const m2 = createWorldM2Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    isDisposed: deps.isDisposed,
    onSyncM4: () => {
      m4.syncM4Projection()
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      syncM9Guidance(false)
    },
  })

  const m4 = createWorldM4Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    dispatchWorldCommand: deps.dispatchWorldCommand,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      syncM9Guidance(false)
    },
  })

  const m3 = createWorldM3Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    dispatchWorldCommand: deps.dispatchWorldCommand,
    onSyncM2: () => {
      m2.syncM2Projection(false)
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      syncM9Guidance(true)
    },
    onOpenProfessionMarket: () => m4.openProfessionMarketExclusive(),
  })

  const m5 = createWorldM5Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m4.syncM4Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      syncM9Guidance(false)
    },
  })

  const m6 = createWorldM6Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m4.syncM4Projection()
      m5.syncM5Projection()
      m7.syncM7Projection()
      syncM9Guidance(false)
    },
  })

  const m7 = createWorldM7Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m3.syncM3Projection()
      m4.syncM4Projection()
      m5.syncM5Projection()
      m6.syncM6Projection()
      syncM9Guidance(false)
    },
  })

  function syncM9Guidance(refreshRoute: boolean): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    deps.hudStore.syncM9Guidance({
      bottlenecks: coord.getProgressionBottlenecks(),
      defeatReport: coord.getLastDefeatTelemetryReport(),
    })
    if (!refreshRoute || !deps.hudStore.guidedZoneId) return
    const route = coord.getZoneGuidanceRoute(deps.hudStore.guidedZoneId)
    if (!route.found || route.alreadyInZone) {
      deps.hudStore.setGuidingGuidance(null, null)
      deps.getPhaserHost()?.setGuidingWindTarget(null)
      return
    }
    deps.hudStore.setGuidingGuidance(deps.hudStore.guidedZoneId, route)
    deps.getPhaserHost()?.setGuidingWindTarget(route.nextPortalPoint)
  }

  function selectGuidingTarget(zoneId: string | null): void {
    const coord = deps.getCoordinator()
    if (!coord || !zoneId) {
      deps.hudStore.setGuidingGuidance(null, null)
      deps.getPhaserHost()?.setGuidingWindTarget(null)
      return
    }
    const route = coord.getZoneGuidanceRoute(zoneId)
    if (!route.found || route.alreadyInZone) {
      deps.hudStore.setGuidingGuidance(null, null)
      deps.getPhaserHost()?.setGuidingWindTarget(null)
      return
    }
    deps.hudStore.setGuidingGuidance(zoneId, route)
    deps.hudStore.setRelayModalOpen(false)
    deps.getPhaserHost()?.setGuidingWindTarget(route.nextPortalPoint)
  }

  function dismissDefeatReport(): void {
    deps.getCoordinator()?.dismissDefeatTelemetryReport()
    syncM9Guidance(false)
  }

  function openDrawerExclusiveOrToggle(drawerId: M2DrawerId): void {
    if (deps.hudStore.activeM2Drawer === drawerId) return
    handleToggleDrawer(drawerId)
  }

  function syncAllProjections(): void {
    m2.syncM2Projection(false)
    m3.syncM3Projection()
    m4.syncM4Projection()
    m5.syncM5Projection()
    m6.syncM6Projection()
    m7.syncM7Projection()
    syncM9Guidance(true)
  }

  function handleToggleDrawer(drawerId: M2DrawerId): void {
    if (drawerId === 'natal_weapon' || drawerId === 'profession_market') {
      m4.openOrToggleDrawer(drawerId)
      return
    }
    if (drawerId === 'jianghu_chronicle') {
      m5.openOrToggleDrawer()
      return
    }
    if (drawerId === 'dungeon_bestiary') {
      m6.openDungeonDrawer()
      return
    }
    if (drawerId === 'multiplayer_hub') {
      m7.openMultiplayerDrawer()
      return
    }
    m2.toggleDrawer(drawerId)
  }

  function syncDrawersOnTick(
    realmChanged: boolean,
    zoneChanged: boolean,
    playerDead = false,
  ): void {
    const drawer = deps.hudStore.activeM2Drawer
    if (playerDead && !deps.hudStore.defeatReport) {
      syncM9Guidance(false)
    }
    if (!drawer && !realmChanged && !zoneChanged) return
    m2.syncM2Projection(false)
    if (zoneChanged || drawer === 'sect') m3.syncM3Projection()
    if (realmChanged || zoneChanged || drawer === 'natal_weapon' || drawer === 'profession_market') {
      m4.syncM4Projection()
    }
    if (realmChanged || zoneChanged || drawer === 'jianghu_chronicle') {
      m5.syncM5Projection()
    }
    if (realmChanged || zoneChanged || drawer === 'dungeon_bestiary') {
      m6.syncM6Projection()
    }
    if (realmChanged || zoneChanged || drawer === 'multiplayer_hub') {
      m7.syncM7Projection()
    }
    if (realmChanged || zoneChanged) {
      syncM9Guidance(zoneChanged)
    }
  }

  return {
    m2,
    m3,
    m4,
    m5,
    m6,
    m7,
    syncAllProjections,
    handleToggleDrawer,
    syncDrawersOnTick,
    syncM9Guidance,
    selectGuidingTarget,
    dismissDefeatReport,
    openDrawerExclusiveOrToggle,
  }
}
