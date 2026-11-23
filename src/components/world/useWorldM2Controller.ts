// Presentation controller coordinating M2 HUD projection sync, drawer actions, and Breakthrough transitions.

import { getEffectiveMainStatCap } from '@/core/body/StatCap'
import type { BreakthroughArenaCommand } from '@/core/contracts/breakthrough'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import {
  computeProfessionCooldownDaysLeft,
  executeM2PanelAction,
  type M2PanelAction,
} from './dispatchM2Action'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export function createWorldM2Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly isDisposed: () => boolean
  readonly onSyncM4?: () => void
}) {
  let m2ItemSeq = 0

  function syncM2Projection(refreshCombatSnapshot = true): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    const prog = slices.progression
    const hiddenCount = prog?.completedHiddenBodyRealms.length ?? 0
    deps.hudStore.syncM2State({
      slices,
      eligibility: coordinator.getBreakthroughEligibility(),
      effectiveStatCap: getEffectiveMainStatCap(slices.player.realmId, hiddenCount),
      offlineMaxHours: prog?.selectedTalentIds.includes('hai_nap_bach_xuyen') ? 10 : 8,
      professionCooldownDaysLeft: computeProfessionCooldownDaysLeft(
        prog,
        coordinator.timeAuthority.now(),
      ),
    })
    if (refreshCombatSnapshot) {
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
    }
  }

  function toggleDrawer(drawerId: M2DrawerId): void {
    syncM2Projection(false)
    deps.hudStore.setActiveM2Drawer(drawerId)
  }

  function dispatchPanelAction(action: M2PanelAction): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    m2ItemSeq += 1
    executeM2PanelAction(coordinator, action, m2ItemSeq)
    coordinator.saveNow()
    syncM2Projection()
    deps.onSyncM4?.()
  }

  async function startBreakthrough(equipmentSuppressed: boolean): Promise<void> {
    const coordinator = deps.getCoordinator()
    const phaserHost = deps.getPhaserHost()
    if (!coordinator || !phaserHost) return
    const entry = coordinator.enterBreakthroughArena({ equipmentSuppressed })
    if (!entry.accepted) return
    coordinator.saveNow()
    deps.hudStore.setActiveM2Drawer(null)
    await phaserHost.enterBreakthroughArenaScene((arenaSnap) => {
      if (!deps.isDisposed()) deps.hudStore.setArenaSnapshot(arenaSnap)
    })
    const initialArena = coordinator.getBreakthroughArenaSnapshot()
    if (!deps.isDisposed() && initialArena) deps.hudStore.setArenaSnapshot(initialArena)
  }

  function dispatchArenaCommand(cmd: BreakthroughArenaCommand): void {
    const snap = deps.getPhaserHost()?.dispatchBreakthroughCommand(cmd)
    if (snap) {
      deps.hudStore.setArenaSnapshot(snap)
      return
    }
    const outcome = deps.getCoordinator()?.getLastBreakthroughOutcome()
    if (outcome && deps.hudStore.activeArenaSnapshot) {
      deps.hudStore.setArenaSnapshot({ ...deps.hudStore.activeArenaSnapshot, outcome })
    }
  }

  function confirmArenaExit(): void {
    deps.getPhaserHost()?.exitBreakthroughArenaScene()
    deps.hudStore.setArenaSnapshot(null)
    deps.getCoordinator()?.saveNow()
    syncM2Projection()
  }

  async function resumeArenaIfActive(): Promise<void> {
    const coordinator = deps.getCoordinator()
    const phaserHost = deps.getPhaserHost()
    if (!coordinator || !phaserHost) return
    const resumeArena = coordinator.getBreakthroughArenaSnapshot()
    if (!resumeArena) return
    await phaserHost.enterBreakthroughArenaScene((arenaSnap) => {
      if (!deps.isDisposed()) deps.hudStore.setArenaSnapshot(arenaSnap)
    })
    if (!deps.isDisposed()) deps.hudStore.setArenaSnapshot(resumeArena)
  }

  return {
    syncM2Projection,
    toggleDrawer,
    dispatchPanelAction,
    startBreakthrough,
    dispatchArenaCommand,
    confirmArenaExit,
    resumeArenaIfActive,
  }
}
