// Presentation controller for M5 Wuxia Quests, Random Encounters, Achievements,
// Player Titles, and Server-Safe Outfit Gacha (live Full Model Swap).

import { getActivePinia } from 'pinia'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import {
  decodeKyNgoEncounterTargetId,
  encodeKyNgoEncounterTargetId,
  type KyNgoActiveSpawn,
  type KyNgoStepDef,
} from '@/core/ky-ngo/KyNgoContracts'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { getActiveWorldKyNgoController } from './useWorldKyNgoController'
import type { M5ActionCommand, M5ActionResult } from '@/core/orchestration/SessionM5Actions'
import { resolveServerWideEncounterWorldPoint } from '@/core/quest/ServerWideEncounterScheduler'
import {
  evaluateActiveWorldEncounterSpots,
  resolveEffectiveScheduleState,
  SCHEDULED_ENCOUNTER_BY_ID,
  type ScheduleTimeOverride,
} from '@/core/world/WorldScheduleSystem'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { resolveEncounterSpotHeroClip } from '@/game/ws3d/ws3dHeroActionTrigger'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM5ErrorKey(reason?: string): string {
  return `m5.errors.${reason ?? 'blocked'}`
}

function resolveControllerActiveKyNgo(
  coordinator: SessionCoordinator,
  zoneId: string,
): { readonly spawn: KyNgoActiveSpawn; readonly step: KyNgoStepDef } | null {
  const readonlyFn = (
    coordinator as {
      getActiveKyNgoSpawnReadonly?: () =>
        | KyNgoActiveSpawn
        | { readonly activeSpawn: KyNgoActiveSpawn | null; readonly activeStepDef?: KyNgoStepDef | null }
        | null
    }
  ).getActiveKyNgoSpawnReadonly
  if (typeof readonlyFn === 'function') {
    const raw = readonlyFn.call(coordinator)
    if (!raw) return null
    const spawn = 'activeSpawn' in raw ? raw.activeSpawn : raw
    if (!spawn || spawn.zoneId !== zoneId) return null
    const step = ('activeStepDef' in raw ? raw.activeStepDef : undefined) ?? getKyNgoStepDef(spawn.stepId)
    return step ? { spawn, step } : null
  }
  const kyNgoSnap = coordinator.getKyNgoSnapshot?.()
  if (!kyNgoSnap?.activeSpawn || kyNgoSnap.activeSpawn.zoneId !== zoneId) return null
  const step = kyNgoSnap.activeStepDef ?? getKyNgoStepDef(kyNgoSnap.activeSpawn.stepId)
  return step ? { spawn: kyNgoSnap.activeSpawn, step } : null
}

export function resolveCurrentZoneActiveEncounterSpots(
  coordinator: SessionCoordinator,
  timeOfDayOverride: ScheduleTimeOverride = 'auto',
  activeWeather = 'clear',
) {
  const snap = coordinator.getSnapshot()
  const zone = coordinator.getResolvedWorldZone(snap.zoneId)
  const renderInput = coordinator.getActiveEncounterRenderInput?.()
  const m5 = renderInput ? null : coordinator.getM5Snapshot()
  const nowMs = coordinator.timeAuthority?.now?.()
  const sw = renderInput?.serverWide ?? m5!.serverWideEncounter
  const wuxiaSlice = renderInput
    ? {
        questReceipts: {},
        randomEncounters: {
          commonDayBucket: 0,
          commonClaimedToday: renderInput.commonClaimedToday,
          lifetimeCommonClaimedCount: renderInput.commonClaimedToday,
          lastZoneRollCheckAtMs: 0,
          legendaryPityScore: 0,
          lastLegendaryTriggerAtMs: 0,
          activeEncounter: renderInput.activeRandom,
          claimedServerWindowIds: renderInput.serverWide.claimedByPlayer
            ? [renderInput.serverWide.windowId]
            : [],
        },
      }
    : m5!.wuxiaContent
  const scheduleState = resolveEffectiveScheduleState({
    worldTimeOfDay01: snap.worldTimeOfDay01,
    worldDayCount: snap.worldDayCount,
    timeOfDayOverride,
    activeWeather,
  })
  const baseSpots = evaluateActiveWorldEncounterSpots({
    zoneId: snap.zoneId,
    scheduleState,
    wuxiaSlice,
    serverWideTargetZoneId: sw.targetZoneId,
    serverWideEncounterId: sw.encounterId,
    serverWidePhase: sw.phase,
    serverWideWindowId: sw.windowId,
    serverWideClaimedByPlayer: sw.claimedByPlayer,
    nowMs,
    zoneSafeSpawn: zone?.safeSpawn,
  })
  const activeKyNgo = resolveControllerActiveKyNgo(coordinator, snap.zoneId)
  const kyNgoCombatActive = Boolean(coordinator.getActiveKyNgoCombatTrial?.())
  if (!kyNgoCombatActive && activeKyNgo) {
    return [
      ...baseSpots,
      {
        encounterId: encodeKyNgoEncounterTargetId(activeKyNgo.spawn.stepId),
        tier: 'legendary' as const,
        zoneId: activeKyNgo.spawn.zoneId,
        position: { ...activeKyNgo.spawn.position },
        validShichenIds: ['ty'] as const,
        markerKind: activeKyNgo.step.propKind,
        npcPackId: activeKyNgo.step.npcPackId,
        nameKey: activeKyNgo.step.titleKey,
        interactRadiusPx: 165,
        source: 'server_wide' as const,
      },
    ]
  }
  return baseSpots
}

function resolveEncounterSpotTarget(
  coordinator: SessionCoordinator,
  zoneId: string,
  encounterId: string,
  timeOfDayOverride: ScheduleTimeOverride,
  activeWeather: string,
) {
  const spots = resolveCurrentZoneActiveEncounterSpots(coordinator, timeOfDayOverride, activeWeather)
  const matchedSpot = spots.find((s) => s.encounterId === encounterId)
  const fallbackSpot = SCHEDULED_ENCOUNTER_BY_ID.get(encounterId)
  if (matchedSpot || fallbackSpot) {
    return {
      matchedSpot,
      position: matchedSpot?.position ?? fallbackSpot!.position,
      interactRadius: matchedSpot?.interactRadiusPx ?? fallbackSpot!.interactRadiusPx,
      markerKind: matchedSpot?.markerKind ?? fallbackSpot!.markerKind,
    }
  }
  const sw = coordinator.getM5Snapshot().serverWideEncounter
  if (sw.phase !== 'active' || sw.targetZoneId !== zoneId || sw.encounterId !== encounterId) {
    return null
  }
  const zone = coordinator.getResolvedWorldZone(zoneId)
  const swPoint = resolveServerWideEncounterWorldPoint(encounterId, zoneId, zone?.safeSpawn)
  if (!swPoint) return null
  return {
    matchedSpot: undefined,
    position: swPoint.position,
    interactRadius: 140,
    markerKind: 'scroll_stele' as const,
  }
}

export function createWorldM5Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly onAfterMutation: () => void
}) {
  function syncM5Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM5State(coordinator.getM5Snapshot(), coordinator.timeAuthority.now())
  }

  function openOrToggleDrawer(): void {
    if (deps.hudStore.activeM2Drawer === 'jianghu_chronicle') {
      deps.hudStore.setActiveM2Drawer('jianghu_chronicle')
      return
    }
    if (deps.getCoordinator()) syncM5Projection()
    deps.hudStore.setM5StatusKey(null)
    deps.hudStore.setActiveM2Drawer('jianghu_chronicle')
  }

  function handleM5Action(cmd: M5ActionCommand): M5ActionResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    const result = coordinator.performM5Action(cmd)
    if (!result.ok) {
      deps.hudStore.setM5StatusKey(resolveM5ErrorKey(result.reason))
      syncM5Projection()
      return result
    }

    deps.hudStore.setM5StatusKey(null)
    if (result.details?.trialStarted) deps.hudStore.setActiveM2Drawer(null)
    coordinator.saveNowIfWritable()
    syncM5Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  function resolveAndClaimEncounterSpot(params: {
    readonly coordinator: SessionCoordinator
    readonly zoneId: string
    readonly encounterId: string
    readonly matchedSource?: 'scheduled' | 'active_random' | 'server_wide'
    readonly timeOfDayOverride: ScheduleTimeOverride
    readonly activeWeather: string
  }): M5ActionResult {
    const m5 = params.coordinator.getM5Snapshot()
    const nowMs = params.coordinator.timeAuthority?.now?.()
    const activeRandom = m5.wuxiaContent.randomEncounters.activeEncounter
    const activeRandomMatches =
      Boolean(activeRandom) &&
      activeRandom?.encounterId === params.encounterId &&
      (nowMs === undefined || nowMs < (activeRandom?.expiresAtMs ?? 0))
    if (params.matchedSource === 'active_random' || activeRandomMatches) {
      return handleM5Action({ kind: 'encounter_resolve', action: 'claim' })
    }
    const sw = m5.serverWideEncounter
    const isServerWide =
      params.matchedSource === 'server_wide' ||
      (sw.phase === 'active' &&
        !sw.claimedByPlayer &&
        sw.targetZoneId === params.zoneId &&
        sw.encounterId === params.encounterId)
    if (isServerWide) {
      return handleM5Action({ kind: 'server_encounter_claim' })
    }
    const triggerRes = handleM5Action({
      kind: 'encounter_trigger_scheduled',
      encounterId: params.encounterId,
      timeOfDayOverride: params.timeOfDayOverride,
      activeWeather: params.activeWeather,
    })
    return triggerRes.ok ? handleM5Action({ kind: 'encounter_resolve', action: 'claim' }) : triggerRes
  }

  function handleEncounterSpotClick(
    encounterId: string,
    opts: { readonly host?: MountedPhaserHost | null; readonly onOutOfRange?: () => void } = {},
  ): M5ActionResult {
    if (decodeKyNgoEncounterTargetId(encounterId)) {
      const kyNgoCtrl = getActiveWorldKyNgoController()
      if (kyNgoCtrl) return kyNgoCtrl.handleEncounterClick(encounterId, opts)
    }
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const snap = coordinator.getSnapshot()
    const simEnv = opts.host?.getSimulationEnvironmentState?.()
    const timeOfDayOverride: ScheduleTimeOverride =
      (simEnv?.timeOfDay as ScheduleTimeOverride | undefined) ?? 'auto'
    const activeWeather = simEnv?.weather ?? 'clear'
    const target = resolveEncounterSpotTarget(
      coordinator,
      snap.zoneId,
      encounterId,
      timeOfDayOverride,
      activeWeather,
    )
    if (!target) return { ok: false, reason: 'encounter_not_found' }

    if (Math.hypot(target.position.x - snap.player.x, target.position.y - snap.player.y) > target.interactRadius) {
      opts.onOutOfRange?.()
      return { ok: false, reason: 'out_of_range' }
    }

    const result = resolveAndClaimEncounterSpot({
      coordinator,
      zoneId: snap.zoneId,
      encounterId,
      matchedSource: target.matchedSpot?.source,
      timeOfDayOverride,
      activeWeather,
    })
    if (result.ok) {
      opts.host?.dispatchCommand?.({ kind: 'stop_move' })
      const anim = resolveEncounterSpotHeroClip(target.markerKind)
      opts.host?.triggerHeroActionClip?.(anim.clipName, anim.durationSec)
      const claimedId = result.details?.encounterId ?? encounterId
      if (getActivePinia()) {
        useUiNotificationStore().pushToast({
          key: `jianghu.quests.encounterHarvest.${claimedId}`,
          tone: 'success',
        })
      }
    }
    return result
  }

  return {
    syncM5Projection,
    openOrToggleDrawer,
    handleM5Action,
    handleEncounterSpotClick,
  }
}
