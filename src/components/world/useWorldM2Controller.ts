// Presentation controller coordinating M2 HUD projection sync and drawer actions.

import { getActivePinia } from 'pinia'
import { GLOBAL_LUC_CAN_TOTAL_CAP } from '@/core/stats/CompactRealmCaps'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import type { M2DrawerId, useWorldHudStore } from '@/stores/worldHudStore'
import {
  computeProfessionCooldownDaysLeft,
  executeM2PanelActionDetailed,
  type M2PanelAction,
} from './dispatchM2Action'
import { resolveM2ActionToast } from './dispatchM2Toast'

import {
  playWuxiaUiCue,
  resolveSemanticM2ActionUiCue,
} from '@/game/audio/WuxiaUiAudioDirector'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

function resolveActionSlotHint(coordinator: SessionCoordinator, action: M2PanelAction): string | null {
  if ('slotId' in action && typeof action.slotId === 'string') return action.slotId
  if (action.kind === 'equip_item') {
    const bag = coordinator.getDetachedSlices().equipment?.bag
    const found = bag?.find((it) => it && it.instanceId === action.instanceId)
    return found?.slotId ?? null
  }
  return null
}

export function createWorldM2Controller(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly isDisposed: () => boolean
  readonly onSyncM4?: () => void
  readonly onBlockedInCombat?: () => void
}) {
  let m2ItemSeq = 0

  function syncM2Projection(refreshCombatSnapshot = true): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const slices = coordinator.getDetachedSlices()
    const prog = slices.progression
    deps.hudStore.syncM2State({
      slices,
      effectiveStatCap: GLOBAL_LUC_CAN_TOTAL_CAP,
      offlineMaxHours: 8,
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
    const isClosing = deps.hudStore.activeM2Drawer === drawerId
    if (!isClosing) syncM2Projection(false)
    deps.hudStore.setActiveM2Drawer(drawerId)
  }

  function dispatchPanelAction(action: M2PanelAction): boolean {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return false
    const slotHint = resolveActionSlotHint(coordinator, action)
    m2ItemSeq += 1
    const outcome = executeM2PanelActionDetailed(coordinator, action, m2ItemSeq)
    const toast = resolveM2ActionToast(action, outcome)
    if (toast && getActivePinia()) {
      useUiNotificationStore().pushToast(toast)
    } else if (
      !outcome.ok &&
      coordinator.isInCombat() &&
      action.kind !== 'buy_merchant_entry' &&
      action.kind !== 'toggle_equipment_item_lock'
    ) {
      deps.onBlockedInCombat?.()
    }
    if (outcome.ok) {
      const cue = resolveSemanticM2ActionUiCue(action.kind, slotHint)
      if (cue) playWuxiaUiCue(cue)
      coordinator.saveNowIfWritable()
    } else {
      playWuxiaUiCue({ id: 'ui_error_seal', volume: 0.52 })
    }
    syncM2Projection()
    deps.onSyncM4?.()
    return outcome.ok
  }

  return {
    syncM2Projection,
    toggleDrawer,
    dispatchPanelAction,
  }
}
