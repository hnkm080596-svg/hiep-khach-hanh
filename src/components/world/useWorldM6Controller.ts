// Presentation controller for M6 3D Bi Canh Arena, Bestiary Guiding Wind [F],
// Tieu Cuc 3D PvE Escort Agency, ClaimResourcePool (24h), and Pending Offers.

import { getActivePinia } from 'pinia'
import {
  computeEscortDepositSilver,
  CONVOY_COMPLETION_ACTIVITY_ENERGY_COST,
  CONVOY_DAILY_CAP,
  CONVOY_ESCORT_ROUTES,
  type ConvoyEscortRouteId,
  type ConvoyEscortSnapshot,
} from '@/core/convoy/ConvoyEscortRuntime'
import { DUNGEON_ARENA_BLUEPRINTS, type DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M6ActionCommand, M6ActionResult } from '@/core/orchestration/SessionM6Actions'
import type { SectExitFormationId, SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import { isDungeonInstanceZoneId } from '@/core/world/dungeonInstanceZones'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import { resolveCrossZoneGuidingPoint } from './worldInteractResolver'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { resolveActivityPreloadPacksFor } from '@/game/ws3d/ws3dActivityPreload'
import { useUiNotificationStore, type UiToastTone } from '@/stores/uiNotificationStore'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export interface WorldGuidePoint {
  readonly x: number
  readonly y: number
}

function resolveM6ErrorKey(reason?: string): string {
  return `m6.errors.${reason ?? 'blocked'}`
}

function resolveConvoyErrorToast(
  routeId: ConvoyEscortRouteId,
  reason?: string,
): { readonly key: string; readonly params?: Readonly<Record<string, string | number>> } {
  const route = CONVOY_ESCORT_ROUTES.find((r) => r.routeId === routeId)
  if (reason === 'escort_already_active') return { key: 'convoy.errors.escortActive' }
  if (reason === 'insufficient_activity_energy') {
    return {
      key: 'convoy.errors.insufficientEnergy',
      params: { cost: route?.activityEnergyCost ?? CONVOY_COMPLETION_ACTIVITY_ENERGY_COST },
    }
  }
  if (reason === 'insufficient_silver') {
    return {
      key: 'convoy.errors.insufficientDeposit',
      params: { deposit: computeEscortDepositSilver(route?.baseSilverPayout ?? 0) },
    }
  }
  if (reason === 'daily_convoy_cap_reached') {
    return { key: 'convoy.errors.dailyCapReached', params: { cap: CONVOY_DAILY_CAP } }
  }
  if (reason === 'unknown_route') return { key: 'convoy.errors.unknownRoute' }
  return { key: resolveM6ErrorKey(reason) }
}

function resolveM6SuccessKey(cmd: M6ActionCommand): string | null {
  if (cmd.kind === 'dungeon_enter') return 'dungeon.status.entered'
  if (cmd.kind === 'dungeon_complete') return 'dungeon.status.cleared'
  if (cmd.kind === 'dungeon_abandon') return 'dungeon.status.abandoned'
  return null
}

function pushUiToast(
  key: string,
  tone: UiToastTone,
  params?: Readonly<Record<string, string | number>>,
): void {
  if (!getActivePinia()) return
  useUiNotificationStore().pushToast({ key, tone, ...(params ? { params } : {}) })
}

export function createWorldM6Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost?: () => MountedPhaserHost | null
  readonly selectGuidingTarget?: (
    zoneId: string | null,
    targetNpcId?: string | null,
    worldPoint?: WorldGuidePoint | null,
  ) => void
  readonly onAfterMutation: () => void
}) {
  function syncLiveActivityStates(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.setActiveDungeonArena(coordinator.getActiveDungeonArena())
    deps.hudStore.setActiveEscortConvoy(coordinator.getActiveEscortConvoy())
    deps.hudStore.setActiveSectExitTrial(coordinator.getActiveSectExitTrial())
  }

  function syncM6Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM6State(coordinator.getM6Snapshot(), coordinator.timeAuthority.now())
    deps.hudStore.syncWorldTelemetry(coordinator.getDetachedSlices().world)
    syncLiveActivityStates()
  }

  function startSectExitTrial(formationId: SectExitFormationId): {
    readonly ok: boolean
    readonly reason?: string
    readonly state?: SectExitTrialSnapshot
  } {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('sect_exit', formationId))
    const result = coordinator.startSectExitTrial(formationId)
    if (!result.ok) {
      const errKey = result.reason ? `sects.errors.${result.reason}` : 'sectExit.trialFailedToast'
      deps.hudStore.setSectStatusKey(errKey)
      if (deps.hudStore.activeM2Drawer !== 'sect') pushUiToast('sectExit.trialFailedToast', 'warning')
      syncLiveActivityStates()
      return result
    }
    const nextState = result.state ?? coordinator.getActiveSectExitTrial()
    deps.hudStore.setActiveSectExitTrial(nextState)
    if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
    playKyNgoUiSfx('ui_breakthrough_gong', Boolean(deps.hudStore.audioMuted))
    pushUiToast('sectExit.trialStartedToast', 'success')
    coordinator.saveNowIfWritable()
    syncM6Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  function openDungeonDrawer(): void {
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('dungeon'))
    if (deps.hudStore.activeM2Drawer === 'dungeon_bestiary') {
      deps.hudStore.setActiveM2Drawer('dungeon_bestiary')
      return
    }
    if (deps.getCoordinator()) syncM6Projection()
    deps.hudStore.setM6StatusKey(null)
    deps.hudStore.setActiveM2Drawer('dungeon_bestiary')
  }

  function openDungeonDrawerWithOffers(): void {
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('dungeon'))
    deps.hudStore.requestDungeonDrawerTab('offers')
    if (deps.getCoordinator()) syncM6Projection()
    deps.hudStore.setM6StatusKey(null)
    if (deps.hudStore.activeM2Drawer !== 'dungeon_bestiary') {
      deps.hudStore.setActiveM2Drawer('dungeon_bestiary')
    }
  }

  function enterDungeonArena(dungeonId: string): {
    readonly ok: boolean
    readonly reason?: string
    readonly state?: DungeonArenaSnapshot
  } {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('dungeon', dungeonId))

    const result = coordinator.enterDungeonArena(dungeonId)
    if (!result.ok) {
      const errKey = resolveM6ErrorKey(result.reason)
      deps.hudStore.setM6StatusKey(errKey)
      if (deps.hudStore.activeM2Drawer !== 'dungeon_bestiary') pushUiToast(errKey, 'warning')
      syncM6Projection()
      return result
    }
    const blueprint = DUNGEON_ARENA_BLUEPRINTS[dungeonId]
    if (blueprint) {
      deps.getPhaserHost?.()?.preloadActorPacks?.([blueprint.eliteSpritePackId, blueprint.bossSpritePackId])
    }

    if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
    if (deps.hudStore.relayModalOpen) deps.hudStore.setRelayModalOpen(false)
    deps.hudStore.setActiveNpcDialog(null)
    deps.hudStore.syncWorldTelemetry(coordinator.getDetachedSlices().world)
    deps.hudStore.setActiveDungeonArena(result.state ?? coordinator.getActiveDungeonArena())
    deps.hudStore.setM6StatusKey('dungeon.status.entered')
    playKyNgoUiSfx('ui_breakthrough_gong', Boolean(deps.hudStore.audioMuted))
    pushUiToast('dungeon.status.entered', 'success')
    coordinator.saveNowIfWritable()
    syncM6Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  function retreatDungeonArena(): { readonly ok: boolean; readonly previousZoneId?: string } {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false }

    const result = coordinator.retreatDungeonArena()
    deps.hudStore.setActiveDungeonArena(coordinator.getActiveDungeonArena())
    if (result.ok) {
      if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
      deps.hudStore.syncWorldTelemetry(coordinator.getDetachedSlices().world)
      deps.hudStore.setM6StatusKey('dungeon.status.abandoned')
      if (deps.hudStore.activeM2Drawer !== 'dungeon_bestiary') pushUiToast('dungeon.status.abandoned', 'info')
      coordinator.saveNowIfWritable()
      syncM6Projection()
      deps.onAfterMutation()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
    }
    return result
  }

  function guideToWorldTarget(
    zoneId: string,
    position: WorldGuidePoint,
    phaserHost?: MountedPhaserHost | null,
    _formatZoneLabel?: (id: string) => string,
  ): void {
    if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
    if (deps.hudStore.escortModalOpen) deps.hudStore.setEscortModalOpen(false)
    if (deps.selectGuidingTarget && !phaserHost) {
      deps.selectGuidingTarget(zoneId, null, position)
      return
    }
    const coord = deps.getCoordinator()
    const host = phaserHost ?? deps.getPhaserHost?.() ?? null
    const targetPt = coord
      ? resolveCrossZoneGuidingPoint({ coord, targetZoneId: zoneId, explicitPoint: position })
      : position
    if (!targetPt) {
      deps.hudStore.setGuidingGuidance(null, null)
      host?.setGuidingWindTarget(null)
      return
    }
    deps.hudStore.setGuidingGuidance(zoneId, coord ? coord.getZoneGuidanceRoute(zoneId) : null, null)
    host?.setGuidingWindTarget(targetPt)
    host?.triggerGuidingWindPulse?.()
  }

  function openEscortAgencyModal(): void {
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('convoy'))
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      deps.hudStore.setActiveEscortConvoy(coordinator.getActiveEscortConvoy())
    }
    deps.hudStore.setActiveNpcDialog(null)
    if (deps.hudStore.activeM2Drawer) deps.hudStore.setActiveM2Drawer(null)
    deps.hudStore.setEscortModalOpen(true)
  }

  function startEscortConvoy(routeId: ConvoyEscortRouteId): {
    readonly ok: boolean
    readonly reason?: string
    readonly state?: ConvoyEscortSnapshot
  } {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    deps.getPhaserHost?.()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('convoy', routeId))

    const result = coordinator.startEscortConvoy(routeId)
    if (!result.ok) {
      const errToast = resolveConvoyErrorToast(routeId, result.reason)
      pushUiToast(errToast.key, 'warning', errToast.params)
      syncM6Projection()
      return result
    }

    deps.hudStore.setActiveEscortConvoy(result.state ?? coordinator.getActiveEscortConvoy())
    deps.hudStore.setEscortModalOpen(false)
    playKyNgoUiSfx('bmse_carriage01', Boolean(deps.hudStore.audioMuted))
    pushUiToast('convoy.status.in_progress', 'success')
    coordinator.saveNowIfWritable()
    syncM6Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  function abandonEscortConvoy(): { readonly ok: boolean; readonly depositLost: number } {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, depositLost: 0 }

    const result = coordinator.abandonEscortConvoy()
    deps.hudStore.setActiveEscortConvoy(coordinator.getActiveEscortConvoy())
    if (result.ok) {
      pushUiToast('convoy.status.abandoned', 'info')
      coordinator.saveNowIfWritable()
      syncM6Projection()
      deps.onAfterMutation()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
    }
    return result
  }

  function handleM6Action(cmd: M6ActionCommand): M6ActionResult {
    if (
      cmd.kind === 'dungeon_complete' ||
      cmd.kind === 'assassin_complete' ||
      cmd.kind === 'golden_boss_contribute'
    ) {
      deps.hudStore.setM6StatusKey(resolveM6ErrorKey('live_combat_required'))
      return { ok: false, reason: 'live_combat_required' }
    }
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    if (cmd.kind === 'dungeon_abandon') {
      const liveArena = coordinator.getActiveDungeonArena()
      if (
        (liveArena && liveArena.stage !== 'idle' && liveArena.stage !== 'retreated') ||
        isDungeonInstanceZoneId(coordinator.getSnapshot().zoneId)
      ) {
        const retreated = retreatDungeonArena()
        return retreated.ok ? { ok: true } : { ok: false, reason: 'no_active_dungeon' }
      }
    }

    const result = coordinator.performM6Action(cmd)
    if (!result.ok) {
      deps.hudStore.setM6StatusKey(resolveM6ErrorKey(result.reason))
      syncM6Projection()
      return result
    }

    showSilverReceipt(cmd, result)
    deps.hudStore.setM6StatusKey(resolveM6SuccessKey(cmd))
    coordinator.saveNowIfWritable()
    syncM6Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  return {
    syncM6Projection,
    syncLiveActivityStates,
    openDungeonDrawer,
    openDungeonDrawerWithOffers,
    enterDungeonArena,
    retreatDungeonArena,
    startSectExitTrial,
    guideToWorldTarget,
    openEscortAgencyModal,
    startEscortConvoy,
    abandonEscortConvoy,
    handleM6Action,
  }
}

function showSilverReceipt(cmd: M6ActionCommand, result: M6ActionResult): void {
    if (cmd.kind === 'reward_claim' && result.details) {
      pushUiToast('offers.silverReceipt', 'success', {
        credited: Number(result.details.silverCredited ?? 0),
        pending: Number(result.details.silverEscrowed ?? 0),
        released: Number(result.details.escrowReleased ?? 0),
      })
    }
}
