// Extracted keyboard shortcut and quick world-interaction helpers for WorldViewport (Owner 19).
import type { Ref } from 'vue'
import type { CombatCommand } from '@/core/contracts/combat'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import type { ResourcePoolKey } from '@/core/economy/ResourcePoolsV3'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { resolveResourceNodeHeroClip } from '@/game/ws3d/ws3dHeroActionTrigger'
import type { useUiNotificationStore } from '@/stores/uiNotificationStore'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import { resolveCurrentZoneActiveEncounterSpots } from './useWorldM5Controller'
import {
  isWorldGlobalHotkeyBlocked,
  resolveNearestWorldInteractable,
  resolveQcbhDrawerHotkey,
} from './worldInteractResolver'

export interface WorldViewportHotkeyDeps {
  readonly hudStore: ReturnType<typeof useWorldHudStore>
  readonly toastStore: ReturnType<typeof useUiNotificationStore>
  readonly dockCollapsed: Ref<boolean>
  readonly poolPopoverOpen: Ref<boolean>
  readonly confirmReturnTitleOpen: Ref<boolean>
  readonly poolFeedbackKey: Ref<string | null>
  readonly poolFeedbackTone: Ref<'success' | 'error' | null>
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly syncAllProjections: () => void
  readonly handleToggleDrawer: (drawerId: M2DrawerId) => void
  readonly handleWorldNpcClick: (npcId: string) => void
  readonly handleRelayClick: (relayId: string) => void
  readonly handlePortalTrigger: (portalId: string) => void
  readonly handleIslandSpotClick: (spotId: string) => void
  readonly handleEncounterSpotClick: (encounterId: string) => void
  readonly handleIncenseShrineClick?: (shrineId: string) => void
  readonly handleFishingDockClick?: (dockId: string) => void
  readonly tryChopNearestTree?: () => boolean
  readonly openRelayModal: () => void
  readonly openBoatMapModal?: () => void
  readonly selectGuidingTarget: (zoneId: string | null) => void
  readonly pulseGuidingWind?: () => boolean
  readonly harvestResourceNode: (nodeId: string) => { readonly ok: boolean }
  readonly triggerQuickConsumableSlot?: (slotIndex: number) => void
  readonly isOverworldFishingOpen?: () => boolean
}

const CONSUMABLE_HOTKEY_INDEX: Readonly<Record<string, number>> = {
  Digit4: 0,
  Digit5: 1,
  Digit6: 2,
  Digit7: 3,
  Numpad4: 0,
  Numpad5: 1,
  Numpad6: 2,
  Numpad7: 3,
  F1: 0,
  F2: 1,
  F3: 2,
  F4: 3,
}

export function createWorldViewportInputHandlers(deps: WorldViewportHotkeyDeps) {
  function handleClickResourceNode(nodeId: string): void {
    const node = deps.hudStore.m4Snapshot?.zoneResourceNodes.find((n) => n.nodeId === nodeId)
    const res = deps.harvestResourceNode(nodeId)
    if (!res.ok) {
      deps.toastStore.pushToast({ key: 'world.errors.moveCloserToInteract', tone: 'warning' })
      return
    }
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    const anim = resolveResourceNodeHeroClip(node)
    deps.getPhaserHost()?.triggerHeroActionClip?.(anim.clipName, anim.durationSec)
  }

  function handleCycleTarget(): void {
    const snap = deps.getCoordinator()?.getSnapshot()
    const alive = snap?.enemies.filter((e) => e.alive) ?? []
    if (alive.length === 0) return
    const curIdx = alive.findIndex((e) => e.id === deps.hudStore.selectedTarget?.id)
    const next = alive[(curIdx + 1) % alive.length]!
    deps.dispatchWorldCommand({ kind: 'select_target', actorId: next.id, engage: false })
  }

  function handleClearTarget(): void {
    deps.dispatchWorldCommand({ kind: 'select_target', actorId: null })
  }

  function handleConvertPool(payload: {
    readonly fromPool: ResourcePoolKey
    readonly toPool: ResourcePoolKey
    readonly requestedOutPct: number
  }): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const res = coordinator.dispatchKernelCommand({
      moduleId: RESOURCE_POOLS_MODULE_ID,
      action: 'convert_pool_pct',
      payload,
    })
    if (!res.ok) {
      deps.poolFeedbackTone.value = 'error'
      deps.poolFeedbackKey.value = `hud.traDao.errors.${res.reason ?? 'same_pool'}`
      deps.hudStore.bumpStatusChannelSeq('pool')
      return
    }
    coordinator.saveNowIfWritable()
    deps.syncAllProjections()
    deps.poolFeedbackTone.value = 'success'
    deps.poolFeedbackKey.value = 'hud.traDao.success'
    deps.hudStore.bumpStatusChannelSeq('pool')
  }

  function handleContextInteract(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const snap = coordinator.getSnapshot()
    const zone = coordinator.getResolvedWorldZone(snap.zoneId)
    const host = deps.getPhaserHost()
    const simEnv = host?.getSimulationEnvironmentState?.()
    const encounterSpots = resolveCurrentZoneActiveEncounterSpots(coordinator, 'auto', simEnv?.weather ?? 'clear')
    const hit = resolveNearestWorldInteractable({
      playerPos: { x: snap.player.x, y: snap.player.y },
      zone: zone ?? null,
      resourceNodes: deps.hudStore.m4Snapshot?.zoneResourceNodes,
      encounterSpots,
      storyFlags: coordinator.getDetachedSlices().world.storyFlags,
    })
    if (!hit) {
      if (deps.tryChopNearestTree?.()) return
      deps.toastStore.pushToast({ key: 'world.errors.noInteractableInRange', tone: 'info' })
      return
    }
    if (hit.kind === 'npc') deps.handleWorldNpcClick(hit.id)
    else if (hit.kind === 'relay') deps.handleRelayClick(hit.id)
    else if (hit.kind === 'portal') deps.handlePortalTrigger(hit.id)
    else if (hit.kind === 'islandSpot') deps.handleIslandSpotClick(hit.id)
    else if (hit.kind === 'resourceNode') handleClickResourceNode(hit.id)
    else if (hit.kind === 'encounterSpot') deps.handleEncounterSpotClick(hit.id)
    else if (hit.kind === 'incenseShrine') deps.handleIncenseShrineClick?.(hit.id)
    else if (hit.kind === 'fishingDock') deps.handleFishingDockClick?.(hit.id)
    else if (hit.kind === 'boat') (deps.openBoatMapModal ?? deps.openRelayModal)()
  }

  function handleGuidingWindPulse(): void {
    if (deps.pulseGuidingWind) {
      deps.pulseGuidingWind()
      return
    }
    deps.getPhaserHost()?.triggerGuidingWindPulse?.()
  }

  function handleToggleCollisionDebug(): void {
    const next = !deps.hudStore.collisionDebugVisible
    deps.hudStore.setCollisionDebugVisible(next)
    deps.getPhaserHost()?.setCollisionDebugVisible(next)
  }

  function handleEscapeKey(): void {
    const { hudStore } = deps
    if (hudStore.kyNgoModalOpen || hudStore.isKyNgoChallengeOpen) return
    if (hudStore.offlineReport) { hudStore.dismissOfflineReport(); return }
    if (deps.confirmReturnTitleOpen.value) deps.confirmReturnTitleOpen.value = false
    else if (hudStore.settingsDrawerOpen) hudStore.setSettingsDrawerOpen(false)
    else if (hudStore.escortModalOpen) hudStore.setEscortModalOpen(false)
    else if (hudStore.mountModalOpen) hudStore.setMountModalOpen(false)
    else if (hudStore.activeNpcDialog) hudStore.setActiveNpcDialog(null)
    else if (hudStore.relayModalOpen) hudStore.setRelayModalOpen(false)
    else if (hudStore.activeIslandStationSpotId) { hudStore.setActiveIslandStationSpotId(null); hudStore.setHomesteadStatusKey(null) }
    else if (hudStore.activeM2Drawer) hudStore.setActiveM2Drawer(null)
    else if (deps.poolPopoverOpen.value) deps.poolPopoverOpen.value = false
    else if (!deps.dockCollapsed.value) deps.dockCollapsed.value = true
    else if (hudStore.selectedTarget) handleClearTarget()
  }

  function isTextInputTarget(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null
    if (!el) return false
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
  }

  function isGlobalHotkeyBlocked(event: KeyboardEvent): boolean {
    const { hudStore } = deps
    return isWorldGlobalHotkeyBlocked({
      repeat: event.repeat,
      offlineReportOpen: Boolean(hudStore.offlineReport),
      confirmReturnTitleOpen: deps.confirmReturnTitleOpen.value,
      activeNpcDialogOpen: Boolean(hudStore.activeNpcDialog),
      relayModalOpen: hudStore.relayModalOpen,
      settingsDrawerOpen: hudStore.settingsDrawerOpen,
      poolPopoverOpen: deps.poolPopoverOpen.value,
      activeIslandStationOpen: Boolean(hudStore.activeIslandStationSpotId),
      escortModalOpen: hudStore.escortModalOpen,
      mountModalOpen: hudStore.mountModalOpen,
      overworldFishingOpen: Boolean(deps.isOverworldFishingOpen?.()),
      kyNgoModalOpen: hudStore.kyNgoModalOpen || hudStore.isKyNgoChallengeOpen,
    })
  }

  function handleGlobalKeydown(event: KeyboardEvent): void {
    if (isTextInputTarget(event.target)) return
    if (event.code === 'F3') {
      if (!import.meta.env.DEV) return
      event.preventDefault()
      handleToggleCollisionDebug()
      return
    }
    if (event.code === 'Escape') {
      if (event.defaultPrevented) return
      handleEscapeKey()
      return
    }
    if (isGlobalHotkeyBlocked(event)) return
    const quickSlotIdx = CONSUMABLE_HOTKEY_INDEX[event.code]
    if (quickSlotIdx !== undefined) {
      event.preventDefault()
      deps.triggerQuickConsumableSlot?.(quickSlotIdx)
      return
    }
    if (event.code === 'Tab') {
      event.preventDefault()
      deps.dockCollapsed.value = !deps.dockCollapsed.value
      return
    }
    const hotkey = resolveQcbhDrawerHotkey(event.code)
    if (!hotkey) return
    event.preventDefault()
    if (hotkey === 'map') {
      deps.openRelayModal()
      return
    }
    if (deps.hudStore.activeM2Drawer === hotkey) deps.hudStore.setActiveM2Drawer(null)
    else deps.handleToggleDrawer(hotkey)
  }

  return {
    handleClickResourceNode,
    handleCycleTarget,
    handleClearTarget,
    handleConvertPool,
    handleContextInteract,
    handleGuidingWindPulse,
    handleGlobalKeydown,
  }
}
