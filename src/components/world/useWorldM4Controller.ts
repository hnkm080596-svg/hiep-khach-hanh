// Presentation controller for M4 Natal Weapon, 13 Ming Ji, 5 Wu Xing Professions,
// Shared Resource Nodes, and Consignment Market projections/commands.

import type { CombatCommand } from '@/core/contracts/combat'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { M4ActionCommand, M4ActionResult } from '@/core/orchestration/SessionM4Actions'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveM4ErrorKey(reason?: string): string {
  if (reason === 'alcohol_forbidden_by_sect') {
    return 'sects.errors.alcohol_forbidden_by_sect'
  }
  return `m4.errors.${reason ?? 'blocked'}`
}

export function createWorldM4Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly onAfterMutation: () => void
}) {
  function syncM4Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    deps.hudStore.syncM4State(coordinator.getM4Snapshot(), coordinator.timeAuthority.now())
  }

  function seedMarketOnOpenIfEmpty(coordinator: SessionCoordinator): void {
    const snap = coordinator.getM4Snapshot()
    if (snap.activeMarketListings.length === 0) {
      coordinator.performM4Action({ kind: 'market_seed_offers' })
    }
  }

  function openOrToggleDrawer(drawerId: Extract<M2DrawerId, 'natal_weapon' | 'profession_market'>): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      if (drawerId === 'profession_market') {
        seedMarketOnOpenIfEmpty(coordinator)
      }
      deps.onAfterMutation()
      syncM4Projection()
    }
    deps.hudStore.setM4StatusKey(null)
    deps.hudStore.setActiveM2Drawer(drawerId)
  }

  function openProfessionMarketExclusive(): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) {
      seedMarketOnOpenIfEmpty(coordinator)
      deps.onAfterMutation()
      syncM4Projection()
    }
    deps.hudStore.setM4StatusKey(null)
    if (deps.hudStore.activeM2Drawer !== 'profession_market') {
      deps.hudStore.setActiveM2Drawer('profession_market')
    }
  }

  function handleM4Action(cmd: M4ActionCommand): M4ActionResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }

    const result = coordinator.performM4Action(cmd)
    if (!result.ok) {
      if (cmd.kind === 'world_harvest_node' && result.reason === 'out_of_range') {
        const node = coordinator
          .getM4Snapshot()
          .zoneResourceNodes.find((entry) => entry.nodeId === cmd.nodeId)
        if (node) {
          deps.dispatchWorldCommand({ kind: 'move_to_point', point: { ...node.position } })
        }
      }
      deps.hudStore.setM4StatusKey(resolveM4ErrorKey(result.reason))
      syncM4Projection()
      return result
    }

    deps.hudStore.setM4StatusKey(null)
    coordinator.saveNow()
    syncM4Projection()
    deps.onAfterMutation()
    return result
  }

  return {
    syncM4Projection,
    openOrToggleDrawer,
    openProfessionMarketExclusive,
    handleM4Action,
  }
}
