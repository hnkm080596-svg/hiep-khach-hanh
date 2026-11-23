// Presentation controller for M7 Shards, Peer Inspect, World Chat, 1v1 Non-Lethal Duel,
// 3-Player Co-op, Manual Convoy PK, and Level A Bounty backed by WorldMultiplayerClientService.

import type { TransportConnectionMode } from '@/core/multiplayer/MultiplayerShardPort'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M7ActionCommand, M7ActionResult } from '@/core/orchestration/SessionM7Actions'
import { WorldMultiplayerClientService } from '@/services/multiplayer/WorldMultiplayerClientService'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM7ErrorKey(reason?: string): string {
  return `m7.errors.${reason ?? 'blocked'}`
}

export function createWorldM7Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly onAfterMutation: () => void
}) {
  const transportService = new WorldMultiplayerClientService()

  function syncM7Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM7State(
      coordinator.getM7Snapshot(),
      coordinator.timeAuthority.now(),
      transportService.getTransportMode(),
    )
  }

  function connectTransport(
    mode: TransportConnectionMode = 'local_authoritative',
    endpointUrl?: string,
  ): void {
    void transportService.connectLocalOrRemote(mode, endpointUrl).then((resolved) => {
      const coordinator = deps.getCoordinator()
      if (!coordinator) return
      deps.hudStore.syncM7State(coordinator.getM7Snapshot(), coordinator.timeAuthority.now(), resolved)
    })
  }

  function openMultiplayerDrawer(): void {
    connectTransport('local_authoritative')
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      deps.onAfterMutation()
      syncM7Projection()
    }
    deps.hudStore.setM7StatusKey(null)
    deps.hudStore.setActiveM2Drawer('multiplayer_hub')
  }

  function handleM7Action(cmd: M7ActionCommand): M7ActionResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    const result = coordinator.performM7Action(cmd)
    if (!result.ok) {
      deps.hudStore.setM7StatusKey(resolveM7ErrorKey(result.reason))
      syncM7Projection()
      return result
    }

    deps.hudStore.setM7StatusKey(null)
    coordinator.saveNow()
    syncM7Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  return {
    syncM7Projection,
    connectTransport,
    openMultiplayerDrawer,
    handleM7Action,
    getTransportMode: () => transportService.getTransportMode(),
  }
}
