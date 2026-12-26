// Composes M2, M3, M4, and M5 presentation controllers for WorldViewport.vue
// while keeping viewport shell size and cognitive complexity well below limits.

import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { IN_COMBAT_LOCK_REASON } from '@/core/combat/CombatActionGuard'
import type { CombatCommand } from '@/core/contracts/combat'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { KernelCommandResult } from '@/core/kernel/GameModule'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { resolveCrossZoneGuidingPoint, resolveDefaultGuidingPoint } from './worldInteractResolver'
import { useWorldTransitionDirector } from '@/composables/useWorldTransitionDirector'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import {
  areConvoyEscortSnapshotsEqual,
  areDungeonArenaSnapshotsEqual,
  areSectExitTrialSnapshotsEqual,
} from '@/stores/worldHudSyncHelpers'
import { createWorldM2Controller } from './useWorldM2Controller'
import { createWorldM3Controller } from './useWorldM3Controller'
import { createWorldM4Controller } from './useWorldM4Controller'
import { createWorldM5Controller } from './useWorldM5Controller'
import { createWorldM6Controller } from './useWorldM6Controller'
import { createWorldM7Controller } from './useWorldM7Controller'
import { createWorldHomesteadController } from './useWorldHomesteadController'
import { emitHomesteadActionSuccessFeedback, type HomesteadTranslateFn } from './useWorldHomesteadFeedbackHelper'
import { createWorldKyNgoController } from './useWorldKyNgoController'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export function createWorldViewportControllers(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly isDisposed: () => boolean
  readonly isOverlayBlockingWorld?: () => boolean
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly onBlockedInCombat?: () => void
  readonly translate?: HomesteadTranslateFn
}) {
  let lastPeriodicSyncSec = -1
  let lastV3BackgroundSyncSec = -1
  let lastM5BackgroundSyncSec = -1
  let lastKyNgoPollSec = -1
  let lastDrawerSyncKey = ''
  let activeGuidingPoint: { readonly x: number; readonly y: number } | null = null
  let explicitZoneTargetPoint: { readonly zoneId: string; readonly x: number; readonly y: number } | null = null

  const transition = useWorldTransitionDirector({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    dispatchWorldCommand: deps.dispatchWorldCommand,
    isOverlayBlockingWorld: deps.isOverlayBlockingWorld,
    onAfterWorldCommit: () => syncAllProjections(),
  })

  const m2 = createWorldM2Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    isDisposed: deps.isDisposed,
    onBlockedInCombat: deps.onBlockedInCombat,
    onSyncM4: () => {
      m4.syncM4Projection()
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      homestead.syncV3Projection()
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
      homestead.syncV3Projection()
      syncM9Guidance(false)
    },
  })

  const m3 = createWorldM3Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    dispatchWorldCommand: deps.dispatchWorldCommand,
    transitionDirector: transition,
    onSyncM2: () => {
      m2.syncM2Projection(false)
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      homestead.syncV3Projection()
      syncM9Guidance(true)
    },
    onOpenProfessionMarket: () => handleToggleDrawer('cong_tuong_forge'),
    onPrepareCommerce: () => m4.prepareMarketForDrawer(),
    onSyncM7: () => m7.syncM7Projection(),
    onClearGuidingWind: () => selectGuidingTarget(null),
  })

  const m5 = createWorldM5Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m4.syncM4Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      homestead.syncV3Projection()
      syncM9Guidance(false)
    },
  })

  const m6 = createWorldM6Controller({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    selectGuidingTarget: (zoneId, npcId, pt) => selectGuidingTarget(zoneId, npcId, pt),
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m4.syncM4Projection()
      m5.syncM5Projection()
      m7.syncM7Projection()
      homestead.syncV3Projection()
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
      homestead.syncV3Projection()
      syncM9Guidance(false)
    },
  })

  const homestead = createWorldHomesteadController({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    dispatchWorldCommand: deps.dispatchWorldCommand,
    onAfterMutation: () => {
      m2.syncM2Projection(false)
      m4.syncM4Projection()
      m5.syncM5Projection()
      m6.syncM6Projection()
      m7.syncM7Projection()
      syncM9Guidance(false)
    },
    onOpenBoatMap: () => m3.openBoatMapModal(),
    onSelectBgmTrack: (trackId) => deps.getPhaserHost()?.setBgmOverride?.(trackId),
    translate: deps.translate,
  })

  function resolveGuidingPointForCurrentZone(
    coord: SessionCoordinator,
    targetZoneId: string,
    targetNpcId: string | null,
  ): { readonly x: number; readonly y: number } | null {
    const explicitPoint =
      explicitZoneTargetPoint && explicitZoneTargetPoint.zoneId === targetZoneId
        ? explicitZoneTargetPoint
        : null
    return resolveCrossZoneGuidingPoint({ coord, targetZoneId, targetNpcId, explicitPoint })
  }

  function clearGuidingWindState(): void {
    explicitZoneTargetPoint = null
    activeGuidingPoint = null
    deps.hudStore.setGuidingGuidance(null, null)
    deps.getPhaserHost()?.setGuidingWindTarget(null)
  }

  function syncM9Guidance(refreshRoute: boolean): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    deps.hudStore.syncM9Guidance({
      bottlenecks: [],
      defeatReport: coord.getLastDefeatTelemetryReport(),
    })
    if (refreshRoute && deps.hudStore.guidedZoneId) {
      const nextPt = resolveGuidingPointForCurrentZone(
        coord,
        deps.hudStore.guidedZoneId,
        deps.hudStore.guidedTargetNpcId,
      )
      if (!nextPt) {
        clearGuidingWindState()
      } else if (!activeGuidingPoint || activeGuidingPoint.x !== nextPt.x || activeGuidingPoint.y !== nextPt.y) {
        activeGuidingPoint = nextPt
        deps.getPhaserHost()?.setGuidingWindTarget(nextPt)
      }
    }
  }

  function selectGuidingTarget(
    zoneId: string | null,
    targetNpcId?: string | null,
    worldPoint?: { readonly x: number; readonly y: number } | null,
  ): void {
    if (!zoneId) {
      clearGuidingWindState()
      return
    }
    explicitZoneTargetPoint = worldPoint ? { zoneId, x: worldPoint.x, y: worldPoint.y } : null
    const coord = deps.getCoordinator()
    const pt = coord ? resolveGuidingPointForCurrentZone(coord, zoneId, targetNpcId ?? null) : (worldPoint ?? null)
    if (!pt) {
      clearGuidingWindState()
      return
    }
    activeGuidingPoint = pt
    deps.hudStore.setGuidingGuidance(zoneId, coord ? coord.getZoneGuidanceRoute(zoneId) : null, targetNpcId ?? null)
    const host = deps.getPhaserHost()
    host?.setGuidingWindTarget(pt)
    host?.triggerGuidingWindPulse?.()
  }

  function pulseGuidingWind(): boolean {
    const host = deps.getPhaserHost()
    if (activeGuidingPoint) {
      host?.setGuidingWindTarget(activeGuidingPoint)
      return host?.triggerGuidingWindPulse?.() ?? true
    }
    const coord = deps.getCoordinator()
    if (!coord) return false
    const kySnap = coord.getKyNgoSnapshot()
    if (kySnap.worldMode === 'solo' && kySnap.activeSpawn) {
      selectGuidingTarget(kySnap.activeSpawn.zoneId, null, kySnap.activeSpawn.position)
      return activeGuidingPoint !== null
    }
    const snap = coord.getSnapshot()
    const curZone = coord.getResolvedWorldZone(snap.zoneId)
    const def = resolveDefaultGuidingPoint(
      curZone ?? null,
      { x: snap.player.x, y: snap.player.y },
      coord.getDetachedSlices().world.storyFlags,
    )
    if (!def.point) return false
    activeGuidingPoint = def.point
    const nextZoneId = def.zoneId ?? snap.zoneId
    deps.hudStore.setGuidingGuidance(nextZoneId, coord.getZoneGuidanceRoute(nextZoneId), null)
    host?.setGuidingWindTarget(def.point)
    return host?.triggerGuidingWindPulse?.() ?? true
  }

  function dismissDefeatReport(): void {
    deps.getCoordinator()?.dismissDefeatTelemetryReport()
    syncM9Guidance(false)
  }

  function openDrawerExclusiveOrToggle(drawerId: M2DrawerId): void {
    if (deps.hudStore.activeM2Drawer === drawerId) return
    handleToggleDrawer(drawerId)
  }

  function handleV3Action(cmd: V3KernelAction): KernelCommandResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const res = coordinator.dispatchV3Action(cmd)
    if (res.ok) {
      if (cmd.kind === 'six_arts_homestead_v3.start_island_activity') {
        deps.dispatchWorldCommand({ kind: 'stop_move' })
        deps.hudStore.setActiveIslandStationSpotId(null)
        deps.hudStore.setActiveM2Drawer(null)
      } else if (cmd.kind === 'six_arts_homestead_v3.consume_food_wine') {
        emitHomesteadActionSuccessFeedback({
          coordinator,
          action: { kind: 'consume_food_wine', itemId: cmd.itemId },
          data: res.data,
          audioMuted: deps.hudStore.audioMuted,
          translate: deps.translate,
        })
      }
      coordinator.saveNowIfWritable()
    } else if (res.reason === IN_COMBAT_LOCK_REASON || res.reason === 'locked_in_combat') {
      deps.onBlockedInCombat?.()
    }
    syncAllProjections()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return res
  }

  function syncAllProjections(): void {
    m2.syncM2Projection(false)
    m3.syncM3Projection()
    m4.syncM4Projection()
    m5.syncM5Projection()
    m6.syncM6Projection()
    m7.syncM7Projection()
    homestead.syncV3Projection()
    kyNgo.syncProjection()
    syncM9Guidance(true)
  }

  const kyNgo = createWorldKyNgoController({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    onAfterMutation: () => syncAllProjections(),
    selectGuidingZone: (zoneId, point) => selectGuidingTarget(zoneId, null, point),
  })

  function handleToggleDrawer(drawerId: M2DrawerId): void {
    const isClosing = deps.hudStore.activeM2Drawer === drawerId
    if (drawerId === 'merchant') {
      if (!isClosing) {
        m3.syncM3Projection()
        m4.prepareMarketForDrawer()
        homestead.syncV3Projection()
      }
      m2.toggleDrawer('merchant')
      return
    }
    if (drawerId === 'cong_tuong_forge') {
      if (!isClosing) homestead.syncV3Projection()
      m2.toggleDrawer('cong_tuong_forge')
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
    if (!isClosing) homestead.syncV3Projection()
    m2.toggleDrawer(drawerId)
  }

  function syncPeriodicProjections(drawer: M2DrawerId | null): boolean {
    const nowSec = Math.floor((deps.getCoordinator()?.timeAuthority.now() ?? 0) / 1000)
    if (nowSec === lastPeriodicSyncSec) return false
    lastPeriodicSyncSec = nowSec
    const needsFastV3Sync =
      Boolean(drawer) ||
      Boolean(deps.hudStore.activeIslandStationSpotId) ||
      Boolean(deps.hudStore.v3Contracts?.sixArtsHomestead?.activeIslandActivity) ||
      Boolean(deps.hudStore.v3Contracts?.hudHeaderAndPools?.isCultivatingChuThien)
    const activeEcon = deps.hudStore.m4Snapshot?.professionEconomy
    const activePav = deps.hudStore.v3Contracts?.sixArtsHomestead?.musicChessPavilion as
      | { readonly activeSongBuffId?: string | null }
      | undefined
    const hasLiveTimedBuff = Boolean(
      (activeEcon?.activeConsumableBuffs?.length ?? 0) > 0 || activePav?.activeSongBuffId,
    )
    if (hasLiveTimedBuff && !drawer) {
      m4.syncM4Projection()
    }
    if (needsFastV3Sync || nowSec - lastV3BackgroundSyncSec >= 5) {
      lastV3BackgroundSyncSec = nowSec
      homestead.syncV3Projection()
    }
    if (drawer === 'jianghu_chronicle' || nowSec - lastM5BackgroundSyncSec >= 5) {
      lastM5BackgroundSyncSec = nowSec
      m5.syncM5Projection()
    }
    if (nowSec - lastKyNgoPollSec >= 15) {
      lastKyNgoPollSec = nowSec
      void kyNgo.pollSpawn()
    }
    if (
      deps.hudStore.escortModalOpen ||
      drawer === 'dungeon_bestiary' ||
      drawer === 'sect' ||
      deps.hudStore.activeEscortConvoy !== null ||
      deps.hudStore.activeDungeonArena !== null ||
      deps.hudStore.activeSectExitTrial !== null
    ) {
      m6.syncLiveActivityStates()
    }
    return true
  }

  function syncDrawerSlices(
    drawer: M2DrawerId | null,
    realmChanged: boolean,
    zoneChanged: boolean,
  ): void {
    m2.syncM2Projection(false)
    if (zoneChanged || drawer === 'sect' || drawer === 'merchant') m3.syncM3Projection()
    if (realmChanged || zoneChanged || drawer === 'merchant') {
      m4.syncM4Projection()
    }
    if (realmChanged || zoneChanged || drawer === 'jianghu_chronicle') m5.syncM5Projection()
    if (realmChanged || zoneChanged || drawer === 'dungeon_bestiary') m6.syncM6Projection()
    if (zoneChanged) m6.syncLiveActivityStates()
    if (realmChanged || zoneChanged) {
      m7.syncM7Projection()
      if (zoneChanged && !isDungeonInstanceZoneId(deps.hudStore.currentZoneId)) void kyNgo.pollSpawn()
      syncM9Guidance(zoneChanged)
    }
  }

  function reportFirstVictory(coord: SessionCoordinator): void {
    for (const ev of coord.consumeTelemetryEvents?.() ?? []) {
      if (ev.type !== 'actor_defeated' || !ev.firstVictory || ev.killerId !== 'player') continue
      deps.hudStore.syncWorldTelemetry(coord.getDetachedSlices().world)
      const { nameKey, staminaSpent, exhausted } = ev.firstVictory
      useUiNotificationStore().pushToast({
        key: exhausted ? 'hud.lesson.exhausted' : 'hud.lesson.victory',
        params: { name: deps.translate?.(nameKey) ?? nameKey, cost: staminaSpent, exp: ev.combatExpGained },
        tone: exhausted ? 'warning' : 'success', durationMs: 8500,
      })
    }
  }

  function syncDrawersOnTick(
    realmChanged: boolean,
    zoneChanged: boolean,
    playerDead = false,
    restChanged = false,
  ): void {
    homestead.checkPendingSpotArrival()
    homestead.pollUiFeedback()
    if (restChanged) homestead.syncV3Projection()
    kyNgo.syncCombatTrialSettlement()
    const coord = deps.getCoordinator()
    if (coord) reportFirstVictory(coord)
    if (
      coord &&
      (deps.hudStore.activeEscortConvoy?.status === 'in_progress' ||
        deps.hudStore.activeDungeonArena !== null ||
        deps.hudStore.activeSectExitTrial?.status === 'active')
    ) {
      const arena = coord.getActiveDungeonArena()
      const escort = coord.getActiveEscortConvoy()
      const trial = coord.getActiveSectExitTrial()
      if (
        !areDungeonArenaSnapshotsEqual(deps.hudStore.activeDungeonArena, arena) ||
        !areConvoyEscortSnapshotsEqual(deps.hudStore.activeEscortConvoy, escort) ||
        !areSectExitTrialSnapshotsEqual(deps.hudStore.activeSectExitTrial, trial)
      ) {
        m6.syncLiveActivityStates()
      }
    }
    const drawer = deps.hudStore.activeM2Drawer
    const wholeSecTicked = syncPeriodicProjections(drawer)
    if (playerDead && !deps.hudStore.defeatReport) {
      syncM9Guidance(false)
    }
    if (!drawer && !realmChanged && !zoneChanged) {
      lastDrawerSyncKey = ''
      return
    }
    const drawerKey = `${drawer ?? ''}:${deps.hudStore.projectedCombatExp}:${deps.hudStore.insightPool}:${deps.hudStore.activeRealmId}:${deps.hudStore.currentZoneId}:${deps.hudStore.activeSectId ?? ''}`
    if (!realmChanged && !zoneChanged && !wholeSecTicked && drawerKey === lastDrawerSyncKey) return
    lastDrawerSyncKey = drawerKey
    syncDrawerSlices(drawer, realmChanged, zoneChanged)
  }

  return {
    m2,
    m3,
    m4,
    m5,
    m6,
    m7,
    homestead,
    kyNgo,
    transition,
    syncAllProjections,
    handleToggleDrawer,
    syncDrawersOnTick,
    syncM9Guidance,
    selectGuidingTarget,
    pulseGuidingWind,
    getGuidingTargetPoint: () => activeGuidingPoint,
    dismissDefeatReport,
    openDrawerExclusiveOrToggle,
    handleV3Action,
  }
}
