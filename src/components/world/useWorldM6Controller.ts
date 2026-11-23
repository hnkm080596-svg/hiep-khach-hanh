// Presentation controller for M6 ClaimResourcePool (24h), 7 Cao Vo 2.5D Dungeons,
// JX1 Bestiary, Daily Assassin Contracts, Golden World Bosses, and Pending Offers.

import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M6ActionCommand, M6ActionResult } from '@/core/orchestration/SessionM6Actions'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM6ErrorKey(reason?: string): string {
  return `m6.errors.${reason ?? 'blocked'}`
}

export function createWorldM6Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly onAfterMutation: () => void
}) {
  function syncM6Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM6State(coordinator.getM6Snapshot(), coordinator.timeAuthority.now())
  }

  function openDungeonDrawer(): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      deps.onAfterMutation()
      syncM6Projection()
    }
    deps.hudStore.setM6StatusKey(null)
    deps.hudStore.setActiveM2Drawer('dungeon_bestiary')
  }

  function handleM6Action(cmd: M6ActionCommand): M6ActionResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    const result = coordinator.performM6Action(cmd)
    if (!result.ok) {
      deps.hudStore.setM6StatusKey(resolveM6ErrorKey(result.reason))
      syncM6Projection()
      return result
    }

    deps.hudStore.setM6StatusKey(null)
    coordinator.saveNow()
    syncM6Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  return {
    syncM6Projection,
    openDungeonDrawer,
    handleM6Action,
  }
}
