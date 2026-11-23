// Presentation controller for M5 Wuxia Quests, Random Encounters, Achievements,
// Player Titles, and Server-Safe Outfit Gacha (live Full Model Swap).

import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M5ActionCommand, M5ActionResult } from '@/core/orchestration/SessionM5Actions'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM5ErrorKey(reason?: string): string {
  return `m5.errors.${reason ?? 'blocked'}`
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
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      deps.onAfterMutation()
      syncM5Projection()
    }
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
    coordinator.saveNow()
    syncM5Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return result
  }

  return {
    syncM5Projection,
    openOrToggleDrawer,
    handleM5Action,
  }
}
