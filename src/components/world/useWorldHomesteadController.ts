// Presentation controller for Du Tien Dao 2.B activities, quick-walk station arrival, and 3-pool balance.

import { ref } from 'vue'
import type { CombatCommand } from '@/core/contracts/combat'
import { isTrainingDrillAtCap } from '@/core/duong-thanh/DuongThanhSystem'
import { RESOURCE_POOLS_MODULE_ID } from '@/core/economy/ResourcePoolsModule'
import type { ResourcePoolKey, ResourcePoolsV3State } from '@/core/economy/ResourcePoolsV3'
import type { DuTienDaoActivityOutcome } from '@/core/homestead/DuTienDaoActivityRuntime'
import type { CanhNongGrade, CanhNongPoolId } from '@/core/homestead/CanhNongSickleEngine'
import type { CauCaFishingGrade } from '@/core/homestead/CauCaFishingEngine'
import type { CraftBatchSize, CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import type { KhaiKhoangGrade } from '@/core/homestead/KhaiKhoangMatch3Engine'
import type { VuonDuocGrade, VuonDuocPoolId } from '@/core/homestead/VuonDuocMatch2Engine'
import {
  DU_TIEN_DAO_ACTIVITY_SPOTS,
  DU_TIEN_DAO_ZONE_ID,
} from '@/core/homestead/DuTienDaoIslandCatalog'
import type { KernelCommandResult } from '@/core/kernel/GameModule'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '@/core/stats/UnitStatsModule'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION } from '@/data/maps/duTienDaoZoneManifest'
import {
  ISLAND_FISHING_HOAT_LUC_COST,
} from '@/data/professions/wineFishSilkCatalog'
import {
  getFishingDockById,
  getFishingDockRemainingCooldownSec,
} from '@/data/world/fishingDockCatalog'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import {
  STATION_SHOWCASE_DURATION_SEC,
  STATION_SHOWCASE_EXIT_SEC,
  STATION_SHOWCASE_SPOT_IDS,
  type StationShowcasePayload,
} from '@/game/ws3d/ws3dStationChoreography'
import type { OverworldFishingCatchInfo } from './homestead/OverworldFishingHud.vue'
import {
  dispatchHomesteadCoordinatorAction,
  drainCoordinatorUiFeedbackEvents,
  emitHomesteadActionSuccessFeedback,
  emitIslandActivityOutcomeFeedback,
  extractCaughtFishOutcome,
  type HomesteadTranslateFn,
} from './useWorldHomesteadFeedbackHelper'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

const ISLAND_STATION_MODAL_SPOT_IDS = new Set<string>([
  'art_trong_duoc',
  'art_cam_nghe',
  'art_ky_nghe',
  'art_tuu_nghe',
  'art_y_thuat',
  'art_doc_thuat',
  'art_cau_ca',
  'art_khai_khoang',
  'art_canh_nong',
  'drill_dien_vo',
  'drill_noi_cong_rest',
])

export type HomesteadPanelAction =
  | { readonly kind: 'start_spot'; readonly spotId: string; readonly targetWeaponKey?: WeaponMasteryKey }
  | { readonly kind: 'cancel_spot' }
  | {
      readonly kind: 'complete_garden_match2'
      readonly poolId: VuonDuocPoolId
      readonly grade: VuonDuocGrade
      readonly matchedMaterialIds?: readonly string[]
    }
  | {
      readonly kind: 'complete_mining_match3'
      readonly grade: KhaiKhoangGrade
      readonly clearedByTile?: Readonly<Record<string, number>>
      readonly veinBursts?: number
      readonly coreDetonations?: number
    }
  | {
      readonly kind: 'complete_farm_harvest'
      readonly poolId: CanhNongPoolId
      readonly grade: CanhNongGrade
      readonly harvestedByMaterial?: Readonly<Record<string, number>>
      readonly hoanhTaoBursts?: number
    }
  | {
      readonly kind: 'craft_alchemy_poison'
      readonly recipeId: string
      readonly batchCount?: CraftBatchSize
      readonly minigameGrade?: CraftMinigameGrade
    }
  | {
      readonly kind: 'brew_island_wine'
      readonly recipeId: string
      readonly batchCount?: CraftBatchSize
      readonly minigameGrade?: CraftMinigameGrade
    }
  | { readonly kind: 'start_fishing_minigame' }
  | { readonly kind: 'catch_island_fish'; readonly minigameGrade?: CauCaFishingGrade; readonly dockId?: string }
  | { readonly kind: 'sell_island_fish'; readonly fishId: string; readonly qty?: number }
  | { readonly kind: 'consume_food_wine'; readonly itemId: string }
  | {
      readonly kind: 'play_music'
      readonly songBuffId: string
      readonly moodRecovery?: number
      readonly expGain?: number
      readonly minigameScore?: number
      readonly grade?: string
      readonly accuracyPct?: number
      readonly trackId?: string
    }
  | { readonly kind: 'select_bgm_track'; readonly trackId: string | null }
  | {
      readonly kind: 'solve_chess'
      readonly steleId: string
      readonly moodRecovery?: number
      readonly expGain?: number
      readonly wuXingRoll01?: number
      readonly outcome?: string
      readonly movesCount?: number
    }
  | { readonly kind: 'toggle_chu_thien' }
  | {
      readonly kind: 'convert_pool'
      readonly fromPool: ResourcePoolKey
      readonly toPool: ResourcePoolKey
      readonly requestedOutPct: number
    }
  | { readonly kind: 'guide_ferry_target'; readonly zoneId: string }
  | { readonly kind: 'open_boat_map' }

export type HomesteadStationAction = Exclude<
  HomesteadPanelAction,
  { readonly kind: 'guide_ferry_target' | 'open_boat_map' | 'start_fishing_minigame' }
>

export function createWorldHomesteadController(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly dispatchWorldCommand?: (cmd: CombatCommand) => void
  readonly onAfterMutation: () => void
  readonly onGuideZone?: (zoneId: string) => void
  readonly onOpenBoatMap?: () => void
  readonly onSelectBgmTrack?: (trackId: string | null) => void
  readonly onStationShowcaseChange?: (payload: StationShowcasePayload | null) => void
  readonly translate?: HomesteadTranslateFn
}) {
  let lastOutcomeSeq: number | null = null
  let pendingWalkSpotId: string | null = null
  let pendingWalkIdleTicks = 0
  let pendingShowcase: {
    readonly spotId: string
    phase: 'intro' | 'open' | 'closing'
    startedAtMs: number
    durationMs: number
  } | null = null
  let pendingWalkDockId: string | null = null
  const pendingWalkSpotIdRef = ref<string | null>(null)
  const activeFishingDockId = ref<string | null>(null)
  const overworldFishingOpen = ref(false)
  const lastFishingCatch = ref<OverworldFishingCatchInfo | null>(null)
  const lastGardenRewards = ref<Readonly<Record<string, number>> | null>(null)
  const lastMiningRewards = ref<Readonly<Record<string, number>> | null>(null)
  const lastFarmRewards = ref<Readonly<Record<string, number>> | null>(null)
  const activeStationShowcase = ref<StationShowcasePayload | null>(null)

  type WorldSceneShowcaseBridge = {
    readonly setStationShowcaseState?: (st: StationShowcasePayload | null) => void
    readonly getStationShowcaseState?: () => StationShowcasePayload | null
  }

  function getWorldSceneShowcaseBridge(): WorldSceneShowcaseBridge | undefined {
    const g = globalThis as {
      __hkhPhaserGame?: { scene?: { getScene?: (id: string) => WorldSceneShowcaseBridge | undefined } }
    }
    return g.__hkhPhaserGame?.scene?.getScene?.('WorldScene')
  }

  function clearHeroRestingState(coordinator: SessionCoordinator): void {
    if (!coordinator.getSnapshot().isResting) return
    if (deps.dispatchWorldCommand) deps.dispatchWorldCommand({ kind: 'toggle_rest', active: false })
    else coordinator.dispatchCommand({ kind: 'toggle_rest', active: false })
    if (coordinator.getSnapshot().isResting) coordinator.toggleChuThienCultivation()
  }

  function publishStationShowcase(payload: StationShowcasePayload | null, pushToWorldScene = true): void {
    activeStationShowcase.value = payload
    deps.onStationShowcaseChange?.(payload)
    if (pushToWorldScene) {
      getWorldSceneShowcaseBridge()?.setStationShowcaseState?.(payload)
    }
  }

  function cancelStationShowcase(): boolean {
    if (!pendingShowcase) return false
    pendingShowcase = null
    publishStationShowcase(null)
    return true
  }

  function cancelIntroShowcase(): boolean {
    if (pendingShowcase?.phase !== 'intro') return false
    return cancelStationShowcase()
  }

  function closeOverworldFishing(): void {
    overworldFishingOpen.value = false
    lastFishingCatch.value = null
    if (deps.hudStore.activeIslandStationSpotId !== 'art_cau_ca') {
      activeFishingDockId.value = null
    }
    syncStationOverlayClosed()
  }

  function resolveCurrentWorldMode(): 'solo' | 'online_hub' | 'coop_instance' {
    const m7 = deps.hudStore.m7Snapshot
    if (m7?.activeCoop) return 'coop_instance'
    if (deps.hudStore.m7TransportMode === 'remote_ws_supabase' && m7?.preferredShardId) return 'online_hub'
    return 'solo'
  }

  function clearPendingWalk(): void {
    pendingWalkSpotId = null
    pendingWalkSpotIdRef.value = null
    pendingWalkIdleTicks = 0
  }

  function resolveSpotTarget(coordinator: SessionCoordinator, spotId: string) {
    if (spotId === 'boat_dock') {
      return { position: { ...DU_TIEN_DAO_BOAT_DOCK_POSITION }, arrivalRadiusPx: 104 }
    }
    const zone = coordinator.getResolvedWorldZone(DU_TIEN_DAO_ZONE_ID)
    const spot = zone?.islandSpots?.find((s) => s.spotId === spotId)
    if (!spot) return null
    const baseRadius = Number.isFinite(spot.interactRadiusPx) ? spot.interactRadiusPx : 100
    return { position: spot.position, arrivalRadiusPx: Math.max(104, Math.min(180, baseRadius) + 4) }
  }

  function isDirectDrillAtCap(coordinator: SessionCoordinator, spotId: string): boolean {
    const spec = DU_TIEN_DAO_ACTIVITY_SPOTS.find((item) => item.spotId === spotId)
    if (!spec || spec.kind !== 'duong_thanh' || !spec.linkedTrainingDrillId) return false
    // drill_dien_vo and drill_noi_cong_rest open multi-action station modal (6 weapons or Chu Thien).
    if (spec.spotId === 'drill_dien_vo' || spec.spotId === 'drill_noi_cong_rest') return false
    const stats = coordinator.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    if (!stats) return false
    return isTrainingDrillAtCap({
      drillId: spec.linkedTrainingDrillId,
      realmId: stats.realmId,
      baseStats: stats.layer0BaseStats,
      weaponMasteries: stats.layer0WeaponMasteries,
    })
  }

  function syncV3Projection(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    const bundle = coordinator.exportV3UiContracts(resolveCurrentWorldMode())
    deps.hudStore.syncV3Contracts(bundle)

    const homestead = bundle.sixArtsHomestead
    const outcome = homestead?.lastIslandActivityOutcome as DuTienDaoActivityOutcome | null | undefined
    const outcomeSeq = typeof outcome?.seq === 'number' ? outcome.seq : null
    if (lastOutcomeSeq === null) {
      lastOutcomeSeq = outcomeSeq ?? 0
    } else if (outcome && outcomeSeq !== null && outcomeSeq > lastOutcomeSeq) {
      lastOutcomeSeq = outcomeSeq
      emitIslandActivityOutcomeFeedback({
        coordinator,
        outcome,
        audioMuted: deps.hudStore.audioMuted,
        translate: deps.translate,
      })
      coordinator.saveNowIfWritable()
      deps.onAfterMutation()
      deps.hudStore.applySnapshot(coordinator.getSnapshot())
    }
    drainCoordinatorUiFeedbackEvents({
      coordinator,
      audioMuted: deps.hudStore.audioMuted,
      translate: deps.translate,
    })
  }

  function pollUiFeedback(): void {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return
    drainCoordinatorUiFeedbackEvents({
      coordinator,
      audioMuted: deps.hudStore.audioMuted,
      translate: deps.translate,
    })
  }

  function hasActiveIslandActivity(): boolean {
    const homestead = deps.hudStore.v3Contracts?.sixArtsHomestead as { activeIslandActivity?: unknown } | null | undefined
    return Boolean(homestead?.activeIslandActivity)
  }

  function recordGatheringOutcome(
    action: HomesteadStationAction,
    data: Readonly<Record<string, unknown>> | undefined,
  ): void {
    if (action.kind === 'catch_island_fish') {
      const caught = extractCaughtFishOutcome(data)
      if (caught) lastFishingCatch.value = caught
      return
    }
    const raw = data?.rewards
    if (!raw || typeof raw !== 'object') return
    const copy = { ...(raw as Record<string, number>) }
    if (action.kind === 'complete_garden_match2') lastGardenRewards.value = copy
    else if (action.kind === 'complete_mining_match3') lastMiningRewards.value = copy
    else if (action.kind === 'complete_farm_harvest') lastFarmRewards.value = copy
  }

  function executeCoordinatorAction(
    coordinator: SessionCoordinator,
    action: HomesteadStationAction,
  ): KernelCommandResult {
    const res = dispatchHomesteadCoordinatorAction(coordinator, action)
    if (!res.ok) {
      deps.hudStore.setHomesteadStatusKey(`homestead.errors.${res.reason ?? 'blocked'}`)
      syncV3Projection()
      return res
    }
    deps.hudStore.setHomesteadStatusKey(null)
    if (action.kind === 'start_spot') {
      deps.dispatchWorldCommand?.({ kind: 'stop_move' })
      deps.hudStore.setActiveIslandStationSpotId(null)
    }
    recordGatheringOutcome(action, res.data)
    if (action.kind === 'select_bgm_track') {
      deps.onSelectBgmTrack?.(action.trackId)
    } else if (action.kind === 'play_music') {
      const pav = res.data?.musicChessPavilion as { selectedBgmTrackId?: string | null } | undefined
      if (pav?.selectedBgmTrackId) deps.onSelectBgmTrack?.(pav.selectedBgmTrackId)
    }
    coordinator.saveNowIfWritable()
    emitHomesteadActionSuccessFeedback({
      coordinator,
      action,
      data: res.data,
      audioMuted: deps.hudStore.audioMuted,
      translate: deps.translate,
    })
    syncV3Projection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coordinator.getSnapshot())
    return res
  }

  function openStationModalOrForge(coordinator: SessionCoordinator, spotId: string): KernelCommandResult {
    if (spotId === 'art_cau_ca') {
      syncV3Projection()
      deps.hudStore.setActiveIslandStationSpotId(null)
      deps.hudStore.setHomesteadStatusKey(null)
      lastFishingCatch.value = null
      overworldFishingOpen.value = true
      return { ok: true }
    }
    if (spotId === 'art_cong_tuong') {
      syncV3Projection()
      deps.hudStore.setHomesteadStatusKey(null)
      if (deps.hudStore.activeM2Drawer !== 'cong_tuong_forge') {
        deps.hudStore.setActiveM2Drawer('cong_tuong_forge')
      }
      return { ok: true }
    }
    if (ISLAND_STATION_MODAL_SPOT_IDS.has(spotId)) {
      syncV3Projection()
      deps.hudStore.setHomesteadStatusKey(null)
      deps.hudStore.setActiveIslandStationSpotId(spotId)
      return { ok: true }
    }
    return { ok: false, reason: 'unknown_island_spot' }
  }

  function syncStationOverlayClosed(): void {
    if (!deps.hudStore.activeIslandStationSpotId) {
      deps.hudStore.setHomesteadStatusKey(null)
      if (!overworldFishingOpen.value) activeFishingDockId.value = null
    }
    if (!pendingShowcase || pendingShowcase.phase !== 'open') return
    const stillOpen =
      pendingShowcase.spotId === 'art_cong_tuong'
        ? deps.hudStore.activeM2Drawer === 'cong_tuong_forge'
        : deps.hudStore.activeIslandStationSpotId === pendingShowcase.spotId ||
          (pendingShowcase.spotId === 'art_cau_ca' && overworldFishingOpen.value)
    if (stillOpen) return
    const coordinator = deps.getCoordinator()
    const nowMs = coordinator?.timeAuthority.now() ?? 0
    pendingShowcase = {
      spotId: pendingShowcase.spotId,
      phase: 'closing',
      startedAtMs: nowMs,
      durationMs: Math.round(STATION_SHOWCASE_EXIT_SEC * 1000),
    }
    publishStationShowcase({ spotId: pendingShowcase.spotId, phase: 'closing', progress01: 0 })
  }

  function stepIntroShowcase(
    coordinator: SessionCoordinator,
    nowMs: number,
    p01: number,
    hasWorldBridge: boolean,
    worldState: StationShowcasePayload | null | undefined,
  ): void {
    if (!pendingShowcase) return
    const done = hasWorldBridge ? (worldState?.phase === 'open' || p01 >= 1) : p01 >= 1
    if (!done) {
      publishStationShowcase(
        { spotId: pendingShowcase.spotId, phase: 'intro', progress01: worldState?.progress01 ?? p01 },
        !hasWorldBridge,
      )
      return
    }
    const spotId = pendingShowcase.spotId
    pendingShowcase = { spotId, phase: 'open', startedAtMs: nowMs, durationMs: 0 }
    publishStationShowcase({ spotId, phase: 'open', progress01: 1 })
    openStationModalOrForge(coordinator, spotId)
  }

  function stepClosingShowcase(
    p01: number,
    hasWorldBridge: boolean,
    worldState: StationShowcasePayload | null | undefined,
  ): void {
    if (!pendingShowcase || p01 >= 1) {
      cancelStationShowcase()
      return
    }
    publishStationShowcase(
      { spotId: pendingShowcase.spotId, phase: 'closing', progress01: worldState?.progress01 ?? p01 },
      !hasWorldBridge,
    )
  }

  function stepStationShowcase(coordinator: SessionCoordinator): void {
    if (!pendingShowcase) return
    const bridge = getWorldSceneShowcaseBridge()
    const hasWorldBridge = typeof bridge?.getStationShowcaseState === 'function'
    const worldState = hasWorldBridge ? bridge!.getStationShowcaseState!() : undefined
    if (hasWorldBridge && worldState === null) {
      cancelStationShowcase()
      return
    }
    if (pendingShowcase.phase === 'open') {
      syncStationOverlayClosed()
      return
    }
    const snap = coordinator.getSnapshot()
    if (snap.zoneId !== DU_TIEN_DAO_ZONE_ID || snap.player.isMoving || snap.isInCombat) {
      cancelStationShowcase()
      return
    }
    const nowMs = coordinator.timeAuthority.now()
    const elapsedMs = Math.max(0, nowMs - pendingShowcase.startedAtMs)
    const p01 = Math.max(0, Math.min(1, elapsedMs / Math.max(1, pendingShowcase.durationMs)))
    if (pendingShowcase.phase === 'intro') {
      stepIntroShowcase(coordinator, nowMs, p01, hasWorldBridge, worldState)
      return
    }
    stepClosingShowcase(p01, hasWorldBridge, worldState)
  }

  function interactWithArrivedSpot(coordinator: SessionCoordinator, spotId: string): KernelCommandResult {
    if (coordinator.getSnapshot().player.isMoving) {
      deps.dispatchWorldCommand?.({ kind: 'stop_move' })
    }
    if (spotId === 'boat_dock') {
      deps.hudStore.setHomesteadStatusKey(null)
      deps.onOpenBoatMap?.()
      return { ok: true }
    }
    clearHeroRestingState(coordinator)
    if (STATION_SHOWCASE_SPOT_IDS.has(spotId)) {
      const nowMs = coordinator.timeAuthority.now()
      pendingShowcase = {
        spotId,
        phase: 'intro',
        startedAtMs: nowMs,
        durationMs: Math.round(STATION_SHOWCASE_DURATION_SEC * 1000),
      }
      deps.hudStore.setHomesteadStatusKey(null)
      publishStationShowcase({ spotId, phase: 'intro', progress01: 0 })
      return { ok: true, data: { showcasingSpotId: spotId } }
    }
    if (spotId === 'art_cong_tuong' || ISLAND_STATION_MODAL_SPOT_IDS.has(spotId)) {
      return openStationModalOrForge(coordinator, spotId)
    }
    return executeCoordinatorAction(coordinator, { kind: 'start_spot', spotId })
  }

  function walkToAndInteractSpot(spotId: string): KernelCommandResult {
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    const snap = coordinator.getSnapshot()
    if (snap.zoneId !== DU_TIEN_DAO_ZONE_ID) {
      return { ok: false, reason: 'must_return_to_du_tien_dao' }
    }
    cancelStationShowcase()
    if (isDirectDrillAtCap(coordinator, spotId)) {
      clearPendingWalk()
      deps.hudStore.setHomesteadStatusKey('homestead.errors.stat_at_cap')
      return { ok: false, reason: 'stat_at_cap' }
    }
    const target = resolveSpotTarget(coordinator, spotId)
    if (!target) return { ok: false, reason: 'unknown_island_spot' }
    closeOverworldFishing()
    deps.hudStore.setActiveIslandStationSpotId(null)
    deps.hudStore.setHomesteadStatusKey(null)
    const dist = Math.hypot(snap.player.x - target.position.x, snap.player.y - target.position.y)
    const entryRadiusPx = snap.player.isMoving ? Math.min(target.arrivalRadiusPx, 42) : target.arrivalRadiusPx
    if (dist <= entryRadiusPx) {
      clearPendingWalk()
      return interactWithArrivedSpot(coordinator, spotId)
    }
    pendingWalkSpotId = spotId
    pendingWalkSpotIdRef.value = spotId
    pendingWalkIdleTicks = 0
    deps.dispatchWorldCommand?.({ kind: 'move_to', target: target.position, stopRadiusPx: 18 })
    return { ok: true, data: { walkingToSpotId: spotId } }
  }

  function openArrivedFishingDock(coordinator: SessionCoordinator, dockId: string): KernelCommandResult {
    if (coordinator.getSnapshot().player.isMoving) deps.dispatchWorldCommand?.({ kind: 'stop_move' })
    clearHeroRestingState(coordinator)
    syncV3Projection()
    activeFishingDockId.value = dockId
    deps.hudStore.setHomesteadStatusKey(null)
    deps.hudStore.setActiveIslandStationSpotId('art_cau_ca')
    return { ok: true, data: { dockId } }
  }

  function stepPendingDockWalk(coordinator: SessionCoordinator | null): void {
    if (!pendingWalkDockId) return
    const dock = getFishingDockById(pendingWalkDockId)
    const snap = coordinator?.getSnapshot()
    if (!coordinator || !dock || !snap || snap.zoneId !== dock.zoneId) {
      pendingWalkDockId = null
      return
    }
    const dist = Math.hypot(snap.player.x - dock.position.x, snap.player.y - dock.position.y)
    const arrivalPx = snap.player.isMoving ? 44 : Math.max(108, dock.interactRadiusPx)
    if (dist <= arrivalPx) {
      const arrivedDockId = pendingWalkDockId
      pendingWalkDockId = null
      openArrivedFishingDock(coordinator, arrivedDockId)
      return
    }
    if (!snap.player.isMoving && !deps.hudStore.zoneTransitioning) {
      pendingWalkIdleTicks += 1
      if (pendingWalkIdleTicks > 4) pendingWalkDockId = null
    } else {
      pendingWalkIdleTicks = 0
    }
  }

  function handleFishingDockClick(dockId: string): KernelCommandResult {
    const coordinator = deps.getCoordinator()
    const dock = getFishingDockById(dockId)
    if (!coordinator || !dock) return { ok: false, reason: 'unknown_fishing_dock' }
    const snap = coordinator.getSnapshot()
    if (snap.zoneId !== dock.zoneId) return { ok: false, reason: 'wrong_zone' }
    cancelStationShowcase()
    clearPendingWalk()
    closeOverworldFishing()
    deps.hudStore.setActiveIslandStationSpotId(null)
    const dist = Math.hypot(snap.player.x - dock.position.x, snap.player.y - dock.position.y)
    const entryPx = snap.player.isMoving ? 44 : Math.max(108, dock.interactRadiusPx)
    if (dist <= entryPx) return openArrivedFishingDock(coordinator, dock.dockId)
    pendingWalkDockId = dock.dockId
    pendingWalkIdleTicks = 0
    deps.dispatchWorldCommand?.({ kind: 'move_to', target: dock.position, stopRadiusPx: 18 })
    return { ok: true, data: { walkingToDockId: dock.dockId } }
  }

  function checkPendingSpotArrival(): void {
    const coordinator = deps.getCoordinator()
    if (coordinator) stepStationShowcase(coordinator)
    stepPendingDockWalk(coordinator)
    if (!pendingWalkSpotId) return
    if (!coordinator) { clearPendingWalk(); return }
    const snap = coordinator.getSnapshot()
    if (snap.zoneId !== DU_TIEN_DAO_ZONE_ID) { clearPendingWalk(); return }
    const target = resolveSpotTarget(coordinator, pendingWalkSpotId)
    if (!target) { clearPendingWalk(); return }
    const dist = Math.hypot(snap.player.x - target.position.x, snap.player.y - target.position.y)
    const effectiveArrivalPx = snap.player.isMoving ? Math.min(target.arrivalRadiusPx, 42) : target.arrivalRadiusPx
    if (dist <= effectiveArrivalPx) {
      const arrivedId = pendingWalkSpotId
      clearPendingWalk()
      deps.dispatchWorldCommand?.({ kind: 'stop_move' })
      interactWithArrivedSpot(coordinator, arrivedId)
      return
    }
    if (!snap.player.isMoving) {
      if (!deps.hudStore.zoneTransitioning) pendingWalkIdleTicks += 1
      if (pendingWalkIdleTicks > 4) clearPendingWalk()
    } else {
      pendingWalkIdleTicks = 0
    }
  }

  function handleWorldSpotClick(spotId: string): void {
    walkToAndInteractSpot(spotId)
  }

  function readShoalCooldownSec(coordinator: SessionCoordinator, dockId: string): number {
    const map = (deps.hudStore.v3Contracts?.sixArtsHomestead as { spiritShoalReadyAtByDockId?: Record<string, number> } | undefined)?.spiritShoalReadyAtByDockId
    return getFishingDockRemainingCooldownSec(map, dockId, coordinator.timeAuthority.now())
  }

  function startFishingMinigame(coordinator: SessionCoordinator): KernelCommandResult {
    const snap = coordinator.getSnapshot()
    const dock = getFishingDockById(activeFishingDockId.value)
    if (snap.zoneId !== DU_TIEN_DAO_ZONE_ID && (!dock || dock.zoneId !== snap.zoneId)) {
      deps.hudStore.setHomesteadStatusKey('homestead.errors.must_return_to_du_tien_dao')
      return { ok: false, reason: 'must_return_to_du_tien_dao' }
    }
    if (dock?.tier === 'spirit_shoal' && readShoalCooldownSec(coordinator, dock.dockId) > 0) {
      deps.hudStore.setHomesteadStatusKey('homestead.errors.spirit_shoal_cooldown')
      return { ok: false, reason: 'spirit_shoal_cooldown' }
    }
    const pools = coordinator.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)
    if ((pools?.activityEnergy ?? 0) < ISLAND_FISHING_HOAT_LUC_COST) {
      deps.hudStore.setHomesteadStatusKey('homestead.errors.insufficient_activity_energy')
      return { ok: false, reason: 'insufficient_activity_energy' }
    }
    clearHeroRestingState(coordinator)
    deps.dispatchWorldCommand?.({ kind: 'stop_move' })
    deps.hudStore.setActiveIslandStationSpotId(null)
    deps.hudStore.setHomesteadStatusKey(null)
    lastFishingCatch.value = null
    overworldFishingOpen.value = true
    return { ok: true }
  }

  function handleHomesteadAction(action: HomesteadPanelAction): KernelCommandResult {
    if (action.kind === 'guide_ferry_target') { deps.onGuideZone?.(action.zoneId); return { ok: true } }
    if (action.kind === 'open_boat_map') { deps.onOpenBoatMap?.(); return { ok: true } }
    const coordinator = deps.getCoordinator()
    if (!coordinator) return { ok: false, reason: 'coordinator_unavailable' }
    if (action.kind === 'start_fishing_minigame') return startFishingMinigame(coordinator)
    const enriched =
      action.kind === 'catch_island_fish' && !action.dockId && activeFishingDockId.value
        ? { ...action, dockId: activeFishingDockId.value }
        : action
    return executeCoordinatorAction(coordinator, enriched)
  }

  return {
    pendingWalkSpotId: pendingWalkSpotIdRef,
    activeFishingDockId,
    overworldFishingOpen,
    lastFishingCatch,
    lastGardenRewards,
    lastMiningRewards,
    lastFarmRewards,
    activeStationShowcase,
    cancelStationShowcase,
    cancelIntroShowcase,
    syncStationOverlayClosed,
    closeOverworldFishing,
    syncV3Projection,
    pollUiFeedback,
    hasActiveIslandActivity,
    walkToAndInteractSpot,
    checkPendingSpotArrival,
    handleWorldSpotClick,
    handleFishingDockClick,
    handleHomesteadAction,
  }
}
