import { registerStandingTree } from '@/core/orchestration/SessionMinigameValidation'
// World 3D Woodcutting presentation controller (v3.7 Pillar #5).
// Coordinates walk-to-tree, [E] nearest-tree chop, WASD 0-loss cancel, 10 HL -> 8..10 go_tho commit, and Bayer tree fade-out.

import { computed, ref } from 'vue'
import type { CombatCommand } from '@/core/contracts/combat'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '@/core/economy/ResourcePoolsV3'
import { WORLD_WOODCUT_HOAT_LUC_COST } from '@/core/homestead/WorldWoodcutEngine'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { ChoppableTreeSummary, Ws3dOverworldWoodcutVisualState } from '@/game/ws3d/Ws3dChoppableTreeController'
import { getActivePinia } from 'pinia'
import { playKyNgoUiSfx } from './ky-ngo/kyNgoSfxCatalog'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import type { useWorldHudStore } from '@/stores/worldHudStore'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export function createWorldWoodcutController(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly onAfterMutation: () => void
  readonly pushToast: (key: string, tone: 'info' | 'warning' | 'success') => void
  readonly translate: (key: string) => string
}) {
  let pendingWalkTreeId: string | null = null
  let pendingWalkIdleTicks = 0
  const activeTree = ref<ChoppableTreeSummary | null>(null)
  const isChoppingLive = ref(false)
  const lastChoppedQty = ref<number | null>(null)
  const sessionCollectedQty = ref(0)

  const canChopNext = computed(() => {
    const hl = Number(deps.hudStore.v3Contracts?.hudHeaderAndPools.pools?.activityEnergy ?? 0)
    if (hl < WORLD_WOODCUT_HOAT_LUC_COST) return false
    const snap = deps.getCoordinator()?.getSnapshot()
    if (!snap) return false
    return Boolean(deps.getPhaserHost()?.findNearestStandingTree?.(snap.player.x, snap.player.y, 440))
  })

  function closeWoodcutHud(): void {
    pendingWalkTreeId = null
    activeTree.value = null
    isChoppingLive.value = false
    lastChoppedQty.value = null
    deps.getPhaserHost()?.setOverworldWoodcutState?.(null)
  }

  function beginTreeChopAtArrival(coordinator: SessionCoordinator, tree: ChoppableTreeSummary): boolean {
    const pools = coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    if ((pools?.activityEnergy ?? 0) < WORLD_WOODCUT_HOAT_LUC_COST) {
      deps.pushToast('homestead.errors.insufficient_activity_energy', 'warning')
      return false
    }
    if (coordinator.getSnapshot().isResting) deps.dispatchWorldCommand({ kind: 'toggle_rest', active: false })
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    lastChoppedQty.value = null
    isChoppingLive.value = true
    activeTree.value = tree
    return true
  }

  function handleTreeClick(treeId: string): boolean {
    const coordinator = deps.getCoordinator()
    const tree = deps.getPhaserHost()?.getChoppableTreeById?.(treeId)
    if (!coordinator || !tree || tree.state !== 'standing') return false
    const snap = coordinator.getSnapshot()
    if (snap.isInCombat) return false
    const pools = coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    if ((pools?.activityEnergy ?? 0) < WORLD_WOODCUT_HOAT_LUC_COST) {
      deps.pushToast('homestead.errors.insufficient_activity_energy', 'warning')
      return false
    }
    closeWoodcutHud()
    const dist = Math.hypot(snap.player.x - tree.coreX, snap.player.y - tree.coreY)
    if (dist <= (snap.player.isMoving ? 54 : 132)) return beginTreeChopAtArrival(coordinator, tree)
    pendingWalkTreeId = tree.treeId
    pendingWalkIdleTicks = 0
    deps.dispatchWorldCommand({ kind: 'move_to', target: { x: tree.coreX, y: tree.coreY }, stopRadiusPx: 38 })
    return true
  }

  function tryChopNearestTree(maxRadiusPx = 165): boolean {
    const snap = deps.getCoordinator()?.getSnapshot()
    if (!snap || snap.isInCombat) return false
    const nearest = deps.getPhaserHost()?.findNearestStandingTree?.(snap.player.x, snap.player.y, maxRadiusPx)
    if (!nearest) return false
    return handleTreeClick(nearest.treeId)
  }

  function stepPendingWoodcutArrival(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const snap = coordinator.getSnapshot()
    if (activeTree.value && isChoppingLive.value && (snap.player.isMoving || snap.isInCombat)) {
      closeWoodcutHud()
      return
    }
    if (!pendingWalkTreeId) return
    const tree = deps.getPhaserHost()?.getChoppableTreeById?.(pendingWalkTreeId)
    if (!tree || tree.state !== 'standing' || snap.isInCombat) {
      pendingWalkTreeId = null
      return
    }
    const dist = Math.hypot(snap.player.x - tree.coreX, snap.player.y - tree.coreY)
    if (dist <= (snap.player.isMoving ? 54 : 132)) {
      pendingWalkTreeId = null
      beginTreeChopAtArrival(coordinator, tree)
      return
    }
    if (!snap.player.isMoving && !deps.hudStore.zoneTransitioning) {
      pendingWalkIdleTicks += 1
      if (pendingWalkIdleTicks > 4) pendingWalkTreeId = null
    } else {
      pendingWalkIdleTicks = 0
    }
  }

  function completeTreeChop(payload: { readonly receipt?: object; readonly treeId: string; readonly grade?: 'pass' | 'good' | 'perfect' }): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) { closeWoodcutHud(); return }
    const live = deps.getPhaserHost()?.getChoppableTreeById?.(payload.treeId)
    if (!isChoppingLive.value || activeTree.value?.treeId !== payload.treeId || !live || live.state !== 'standing') {
      closeWoodcutHud()
      return
    }
    registerStandingTree(coordinator.kernel, coordinator.getSnapshot().zoneId, live)
    const res = coordinator.dispatchV3Action({ kind: 'six_arts_homestead_v3.chop_world_tree', receipt: payload.receipt, treeId: payload.treeId, minigameGrade: payload.grade })
    if (!res.ok) {
      deps.pushToast(`homestead.errors.${res.reason ?? 'blocked'}`, 'warning')
      closeWoodcutHud()
      return
    }
    isChoppingLive.value = false
    const qty = typeof res.data?.qty === 'number' ? res.data.qty : 8
    lastChoppedQty.value = qty
    sessionCollectedQty.value += qty
    deps.getPhaserHost()?.fellChoppableTree?.(payload.treeId)
    const label = `+${qty} ${deps.translate('materials.go_tho')}`
    if (getActivePinia()) useUiNotificationStore().pushChatEntry({ channel: 'loot', text: `${deps.translate('homestead.woodcut.title')}: ${label}`, tone: 'success' })
    coordinator.combatRuntime?.pushActivityCallout(label)
    playKyNgoUiSfx('bmse_collectwood01', deps.hudStore.audioMuted)
    coordinator.saveNowIfWritable()
    deps.onAfterMutation()
  }

  function chopNextNearbyTree(): void {
    if (!tryChopNearestTree(440)) closeWoodcutHud()
  }

  function handleVisualUpdate(state: Ws3dOverworldWoodcutVisualState | null): void {
    deps.getPhaserHost()?.setOverworldWoodcutState?.(state)
  }

  return {
    activeTree,
    isChoppingLive,
    lastChoppedQty,
    sessionCollectedQty,
    canChopNext,
    closeWoodcutHud,
    handleTreeClick,
    tryChopNearestTree,
    stepPendingWoodcutArrival,
    completeTreeChop,
    chopNextNearbyTree,
    handleVisualUpdate,
  }
}
