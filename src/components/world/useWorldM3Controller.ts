// Presentation controller for M3 multi-zone portal/relay travel, NPC interaction, and Sect UI.

import type { CombatCommand } from '@/core/contracts/combat'
import type { SectActionOutcome } from '@/core/contracts/sect'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import { executeSectPanelAction, type SectPanelAction } from './dispatchM3Action'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

interface PendingWorldTargetWalk {
  readonly kind: 'npc' | 'portal'
  readonly targetId: string
  readonly zoneId: string
  readonly targetX: number
  readonly targetY: number
  readonly radiusPx: number
  minDistPx: number
  sawMoving: boolean
  idleTicks: number
}

export function createWorldM3Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly onSyncM2: () => void
  readonly onOpenProfessionMarket?: () => void
}) {
  let pendingWalk: PendingWorldTargetWalk | null = null

  function clearPendingNpcInteract(): void {
    pendingWalk = null
  }

  function syncM3Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    const rawPrice = coordinator.evaluateSectMerchantPrice('starter_shop', 100)
    const mult =
      Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round((rawPrice / 100) * 1000) / 1000 : 1
    deps.hudStore.syncM3State({
      sectSnapshot: coordinator.getSectStateSnapshot(),
      unlockedRelayStationIds: slices.world.unlockedRelayStationIds,
      travelZones: coordinator.listResolvedTravelZones(),
      merchantPriceMultiplier: mult,
    })
  }

  function openRelayModal(): void {
    clearPendingNpcInteract()
    syncM3Projection()
    deps.hudStore.setRelayModalOpen(true)
  }

  function openDrawerExclusive(drawer: M2DrawerId): void {
    clearPendingNpcInteract()
    deps.onSyncM2()
    syncM3Projection()
    if (deps.hudStore.activeM2Drawer !== drawer) {
      deps.hudStore.setActiveM2Drawer(drawer)
    }
  }

  function dispatchSectAction(action: SectPanelAction): SectActionOutcome {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const outcome = executeSectPanelAction(coordinator, action)
    if (outcome.ok) {
      coordinator.saveNow()
      deps.hudStore.setTravelToastKey(null)
    } else if (outcome.reason) {
      deps.hudStore.setTravelToastKey(`sects.errors.${outcome.reason}`)
    }
    deps.onSyncM2()
    syncM3Projection()
    return outcome
  }

  function handlePortalTrigger(portalId: string): void {
    clearPendingNpcInteract()
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.traverseWorldPortal(portalId)
    if (outcome.ok) {
      coordinator.saveNow()
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      deps.onSyncM2()
      syncM3Projection()
      return
    }

    if (outcome.reason === 'out_of_portal_range') {
      const snap = coordinator.getSnapshot()
      const portal = coordinator
        .getResolvedWorldZone(snap.zoneId)
        ?.portals.find((p) => p.id === portalId)
      if (portal) {
        const dist = Math.hypot(snap.player.x - portal.x, snap.player.y - portal.y)
        pendingWalk = {
          kind: 'portal',
          targetId: portalId,
          zoneId: snap.zoneId,
          targetX: portal.x,
          targetY: portal.y,
          radiusPx: portal.radius,
          minDistPx: dist,
          sawMoving: false,
          idleTicks: 0,
        }
        deps.dispatchWorldCommand({ kind: 'move_to_point', point: { x: portal.x, y: portal.y } })
        deps.hudStore.setTravelToastKey(null)
        return
      }
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function handleRelayClick(relayId: string): void {
    clearPendingNpcInteract()
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    if (!slices.world.unlockedRelayStationIds.includes(relayId)) {
      const relay = coordinator
        .getResolvedWorldZone(slices.world.currentZoneId)
        ?.relayStations.find((r) => r.id === relayId)
      if (relay) {
        deps.dispatchWorldCommand({ kind: 'move_to_point', point: { ...relay.position } })
        return
      }
    }
    syncM3Projection()
    deps.hudStore.setRelayModalOpen(true)
  }

  function fastTravelRelay(relayId: string): void {
    clearPendingNpcInteract()
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const outcome = coordinator.fastTravelRelay(relayId)
    if (outcome.ok) {
      deps.hudStore.setRelayModalOpen(false)
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      coordinator.saveNow()
      deps.onSyncM2()
      syncM3Projection()
      return
    }
    deps.hudStore.setTravelToastKey(`relay.errors.${outcome.reason ?? 'blocked'}`)
  }

  function handleNpcInteract(npcId: string): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const snap = coordinator.getSnapshot()
    const zone = coordinator.getResolvedWorldZone(snap.zoneId)
    const npc = zone?.npcPlacements?.find((item) => item.npcId === npcId)
    const outcome = coordinator.interactWorldNpc(npcId)

    if (!outcome.ok) {
      if (outcome.reason === 'out_of_range' && npc) {
        const dist = Math.hypot(snap.player.x - npc.position.x, snap.player.y - npc.position.y)
        pendingWalk = {
          kind: 'npc',
          targetId: npcId,
          zoneId: snap.zoneId,
          targetX: npc.position.x,
          targetY: npc.position.y,
          radiusPx: npc.interactRadiusPx,
          minDistPx: dist,
          sawMoving: false,
          idleTicks: 0,
        }
        deps.dispatchWorldCommand({ kind: 'move_to_point', point: { ...npc.position } })
        return
      }
      pendingWalk = null
      deps.hudStore.setActiveNpcDialog({
        npcId,
        nameKey: npc?.nameKey ?? npcId,
        dialogKey: npc?.dialogKey ?? 'npc.blockedTitle',
        kind: 'blocked',
        blockedReason: outcome.reason,
      })
      return
    }
    pendingWalk = null

    if (outcome.kind === 'open_merchant') {
      deps.hudStore.setActiveNpcDialog(null)
      openDrawerExclusive('merchant')
      deps.hudStore.setMerchantPriceMultiplier(outcome.priceMultiplier)
      return
    }
    if (outcome.kind === 'enter_breakthrough_gate') {
      deps.hudStore.setActiveNpcDialog(null)
      openDrawerExclusive('progression')
      return
    }
    if (outcome.kind === 'open_sect_recruitment' || outcome.kind === 'open_sect_hall') {
      deps.hudStore.setActiveNpcDialog(null)
      openDrawerExclusive('sect')
      return
    }

    if (outcome.kind === 'open_profession_master') {
      deps.onSyncM2()
    }
    deps.hudStore.setActiveNpcDialog({
      npcId: outcome.npcId,
      nameKey: npc?.nameKey ?? outcome.npcId,
      dialogKey: outcome.dialogKey,
      kind: outcome.kind,
      ...(outcome.kind === 'open_profession_master'
        ? { professionElement: outcome.professionElement }
        : {}),
    })
  }

  function pollPendingNpcInteract(): void {
    const pending = pendingWalk
    if (!pending) return
    const coordinator = deps.getCoordinator()
    if (!coordinator) {
      pendingWalk = null
      return
    }
    const snap = coordinator.getSnapshot()
    if (
      snap.zoneId !== pending.zoneId ||
      !snap.player.alive ||
      snap.isResting ||
      snap.selectedTargetId !== null
    ) {
      pendingWalk = null
      return
    }
    const dist = Math.hypot(snap.player.x - pending.targetX, snap.player.y - pending.targetY)
    if (dist <= pending.radiusPx) {
      const { kind, targetId } = pending
      pendingWalk = null
      if (kind === 'portal') handlePortalTrigger(targetId)
      else handleNpcInteract(targetId)
      return
    }
    if (dist < pending.minDistPx) pending.minDistPx = dist
    if (dist > pending.minDistPx + 6) {
      pendingWalk = null
      return
    }
    if (snap.player.isMoving) {
      pending.sawMoving = true
      pending.idleTicks = 0
      return
    }
    if (pending.sawMoving || pending.idleTicks >= 3) {
      pendingWalk = null
      return
    }
    pending.idleTicks += 1
  }

  function openProfessionDrawer(): void {
    clearPendingNpcInteract()
    deps.hudStore.setActiveNpcDialog(null)
    if (deps.onOpenProfessionMarket) {
      deps.onOpenProfessionMarket()
      return
    }
    openDrawerExclusive('profession_market')
  }

  return {
    syncM3Projection,
    openRelayModal,
    clearPendingNpcInteract,
    pollPendingNpcInteract,
    dispatchSectAction,
    handlePortalTrigger,
    handleRelayClick,
    fastTravelRelay,
    handleNpcInteract,
    openProfessionDrawer,
  }
}
