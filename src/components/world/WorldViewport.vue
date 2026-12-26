<script setup lang="ts">
// Thin Vue shell composing PhaserHost, SessionCoordinator boot/restore, and read-only HUD panels.
import { computed, defineAsyncComponent, markRaw, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { IN_COMBAT_LOCK_REASON, SAFE_ZONE_REST_REASON } from '@/core/combat/CombatActionGuard'
import type { CharacterCreationDraft } from '@/core/character/CharacterCreationSystem'
import type { CombatCommand, SkillSlotId } from '@/core/contracts/combat'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { ActiveDuTienDaoActivity } from '@/core/homestead/DuTienDaoActivityRuntime'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import { getSnapshotIslandActivity } from '@/core/world-combat/WorldCombatSnapshot'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { QuickbarAssignResult } from '@/core/orchestration/SessionM2EquipmentActions'
import { getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import ConfirmModal from '@/components/common/ConfirmModal.vue'
import WorldZoneTransitionCurtain from '@/components/fx/WorldZoneTransitionCurtain.vue'
import SceneDesignCanvas from '@/components/onboarding/SceneDesignCanvas.vue'
import LoadingScreen from '@/components/shell/LoadingScreen.vue'
import SettingsDrawer from '@/components/shell/SettingsDrawer.vue'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useUiNotificationStore } from '@/stores/uiNotificationStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatDefeatReportCard from './CombatDefeatReportCard.vue'
import IslandFarewell from './IslandFarewell.vue'
import { DU_TIEN_DAO_BOAT_DOCK_POSITION } from '@/data/maps/duTienDaoZoneManifest'
import OfflineReportModal from './OfflineReportModal.vue'
import WorldChatLogCard from './WorldChatLogCard.vue'
import WorldCombatHudOverlay from './WorldCombatHudOverlay.vue'
import WorldHudHeader from './WorldHudHeader.vue'
import WorldLShapeDock, { type ToolbarBadgeMap } from './WorldLShapeDock.vue'
import WorldPlayerDefeatDock from './WorldPlayerDefeatDock.vue'
import WorldTopLeftDock from './WorldTopLeftDock.vue'
import { isCloudOnlySaveMode } from '@/services/firebase/FirebaseConfig'
import { getFishingDockHoatLucCost } from '@/data/world/fishingDockCatalog'
import DuTienDaoIslandHudHost from './DuTienDaoIslandHudHost.vue'
import IslandStationModal from './IslandStationModal.vue'
import OverworldFishingHud from './homestead/OverworldFishingHud.vue'
import OverworldWoodcutHud from './homestead/OverworldWoodcutHud.vue'
import { createWorldWoodcutController } from './useWorldWoodcutController'
import { createWorldViewportControllers } from './createWorldViewportControllers'
import { bootWorldViewportSession, createWorldCloudLifecycle, installUnloadSaveFlush, performIncenseShrineInteraction, resolveChuThienToggleToastKey } from './useWorldViewportMount'
import { useWorldVisualSettingsSync } from './useWorldVisualSettingsSync'
import {
  computeTopBannerOffsetPx,
  resolveNearestWorldInteractable,
  resolveWorldInteractLabel,
} from './worldInteractResolver'
import { createWorldViewportInputHandlers } from './useWorldViewportHotkeys'
import { applyQuickbarFallbackAssign, patchEquipmentWithFallbackQuickbar, resolveQuickCombatConsumableForSlot } from './combatConsumableHelpers'
import { resolveCurrentZoneActiveEncounterSpots } from './useWorldM5Controller'
import { extractStaminaCostsFromXinfa } from './controlSchemeLabels'

const isDevToolsEnabled = import.meta.env.DEV
const Ws3dLiveTunerOverlay = import.meta.env.DEV
  ? defineAsyncComponent({ loader: () => import('./Ws3dLiveTunerOverlay.vue'), suspensible: false })
  : null
import { notifyUiSurfaceOpenChange, playWuxiaUiCue } from '@/game/audio/WuxiaUiAudioDirector'
import { POST_REVEAL_WARMUP_DELAY_MS } from '@/game/ws3d/ws3dZoneLoadProgress'
import { prefetchPrimaryWorldDrawers } from './worldDrawerRegistry'
import { resolveZoneTitleKey } from './worldZoneTitles'

const WorldM2DrawerHost = defineAsyncComponent({ loader: () => import('./WorldM2DrawerHost.vue'), suspensible: false })
const WorldM3Overlays = defineAsyncComponent({ loader: () => import('./WorldM3Overlays.vue'), suspensible: false })

const props = defineProps<{
  initialCreation?: CharacterCreationDraft | null
  userId?: string | null
  authMode?: 'guest' | 'login' | 'register'
  skipInitialCloudReconcile?: boolean
}>()

const emit = defineEmits<{
  (e: 'creationApplied'): void
  (e: 'returnToTitle'): void
  (e: 'cloudUnavailable'): void
}>()

const { t, te } = useI18n()
const hudStore = useWorldHudStore()
const authSettings = useAuthSettingsStore()
const toastStore = useUiNotificationStore()

const canvasContainer = ref<HTMLElement | null>(null)
const confirmReturnTitleOpen = ref(false)
const showFarewell = ref(Boolean(props.initialCreation))
const poolPopoverOpen = ref(false)
const dockCollapsed = ref(true); const mountRideEnabled = ref(true)
const poolFeedbackKey = ref<string | null>(null)
const poolFeedbackTone = ref<'success' | 'error' | null>(null)
let coordinator: SessionCoordinator | null = null
let phaserHost: MountedPhaserHost | null = null
let uninstallUnloadFlush: (() => void) | null = null
let disposed = false
const lastInteractedNpcId = ref<string | null>(null)
const latestSnapshot = shallowRef<WorldCombatStateSnapshot | null>(null)

function pushChuThienWarningToast(reason: string): void {
  const toast = resolveChuThienToggleToastKey(reason)
  toastStore.pushToast({ key: te(toast.key) ? toast.key : toast.fallbackText, tone: 'warning' })
}

function handleCombatGuardRejection(reason: string, cmd?: CombatCommand): void {
  if (reason === SAFE_ZONE_REST_REASON) {
    toastStore.pushToast({ key: 'combat.errors.restRequiresSafeZone', tone: 'warning' })
  } else if (
    reason === 'missing_main_heart_method' ||
    reason === 'daily_online_chu_thien_cap_reached' ||
    reason === 'player_not_alive' ||
    (cmd?.kind === 'toggle_rest' && (reason === IN_COMBAT_LOCK_REASON || reason === 'locked_in_combat'))
  ) {
    pushChuThienWarningToast(reason)
  } else if (reason === IN_COMBAT_LOCK_REASON) {
    toastStore.pushToast({ key: 'combat.errors.blockedInCombat', tone: 'warning' })
  }
  if (cmd?.kind === 'toggle_rest') controllers.homestead.syncV3Projection()
}

const controllers = createWorldViewportControllers({
  hudStore,
  getCoordinator: () => coordinator,
  getPhaserHost: () => phaserHost,
  isDisposed: () => disposed,
  isOverlayBlockingWorld: () => isOverlayBlockingWorld.value,
  dispatchWorldCommand,
  onBlockedInCombat: () => handleCombatGuardRejection(IN_COMBAT_LOCK_REASON),
  translate: (key, params) => (te(key) ? t(key, params ?? {}) : null),
})
const { m2: m2Controller, m3: m3Controller, m4: m4Controller, m5: m5Controller, m6: m6Controller, transition: transitionDirector, syncAllProjections, handleToggleDrawer } = controllers

const staminaCosts = computed(() => extractStaminaCostsFromXinfa(hudStore.v3Contracts?.xinfaAndSkillBar))

const hasOpenStationModal = computed(() => Boolean((hudStore.currentZoneId === DU_TIEN_DAO_ZONE_ID || controllers.homestead.activeFishingDockId.value) && hudStore.activeIslandStationSpotId))
const isDrawerDimVisible = computed(() => Boolean(hudStore.activeM2Drawer || hasOpenStationModal.value))
const isModalLayerActive = computed(() =>
  Boolean(hudStore.relayModalOpen || hudStore.activeNpcDialog || hudStore.offlineReport || hudStore.settingsDrawerOpen || hudStore.mountModalOpen || hudStore.escortModalOpen || hudStore.kyNgoModalOpen || hudStore.isKyNgoChallengeOpen),
)
const isSoftNpcModalOnly = computed(() =>
  Boolean((hudStore.activeNpcDialog || hudStore.kyNgoModalOpen) && !hudStore.relayModalOpen && !hudStore.offlineReport && !hudStore.settingsDrawerOpen && !hudStore.mountModalOpen && !hudStore.escortModalOpen),
)

const isOverlayBlockingWorld = computed(
  () => (isCloudOnlySaveMode() && hudStore.saveQuarantined) || isDrawerDimVisible.value || poolPopoverOpen.value || isModalLayerActive.value || confirmReturnTitleOpen.value,
)
const canContinueFishing = computed(() =>
  Number(hudStore.v3Contracts?.hudHeaderAndPools.pools?.activityEnergy ?? 0) >= getFishingDockHoatLucCost(controllers.homestead.activeFishingDockId.value),
)
watch(() => hudStore.simElapsedSeconds, (sec) => { toastStore.syncSimSeconds(sec) }, { immediate: true })
watch(
  () => [props.authMode ?? 'guest', props.userId ?? null] as const,
  ([mode, uid]) => hudStore.setAuthContext(mode, uid),
  { immediate: true },
)

function handleDismissDrawerDim(): void {
  if (hudStore.activeIslandStationSpotId) { hudStore.setActiveIslandStationSpotId(null); hudStore.setHomesteadStatusKey(null) }
  else if (hudStore.activeM2Drawer) hudStore.setActiveM2Drawer(null)
}

function handleDismissModalDim(): void {
  if (confirmReturnTitleOpen.value || hudStore.offlineReport || hudStore.kyNgoModalOpen || hudStore.isKyNgoChallengeOpen) return
  if (hudStore.settingsDrawerOpen) hudStore.setSettingsDrawerOpen(false)
  else if (hudStore.escortModalOpen) hudStore.setEscortModalOpen(false)
  else if (hudStore.mountModalOpen) hudStore.setMountModalOpen(false)
  else if (hudStore.relayModalOpen) hudStore.setRelayModalOpen(false)
  else if (hudStore.activeNpcDialog) hudStore.setActiveNpcDialog(null)
}

const activeIslandActivity = computed(
  () => (hudStore.v3Contracts?.sixArtsHomestead?.activeIslandActivity as ActiveDuTienDaoActivity | null | undefined) ?? null,
)

const activeZoneDef = computed(
  () => coordinator?.getResolvedWorldZone(hudStore.currentZoneId) ?? getWorldZone(hudStore.currentZoneId) ?? null,
)

const activeGroundManifest = computed(() => getZoneGroundManifest(hudStore.currentZoneId) ?? null)

const toolbarBadges = computed<ToolbarBadgeMap>(() => ({
  progression: false,
  realm: false,
  jianghu_chronicle: false,
  dungeon_bestiary: hudStore.m6Snapshot?.dungeonReward.pendingOffers.length ?? 0,
}))

const liveWorldTelemetry = computed(() => {
  void hudStore.currentZoneId; void hudStore.phaserReady; void hudStore.zoneTransitioning
  const snap = latestSnapshot.value ?? coordinator?.getSnapshot()
  const zone = activeZoneDef.value
  const playerPos = snap ? { x: snap.player.x, y: snap.player.y } : (zone?.safeSpawn ?? { x: 0, y: 0 })
  const simEnv = phaserHost?.getSimulationEnvironmentState?.()
  const hit = resolveNearestWorldInteractable({
    playerPos, zone, resourceNodes: hudStore.m4Snapshot?.zoneResourceNodes, encounterSpots: coordinator ? resolveCurrentZoneActiveEncounterSpots(coordinator, 'auto', simEnv?.weather ?? 'clear') : undefined, storyFlags: hudStore.storyFlags,
  })
  return {
    playerPos,
    playerFacing: snap?.player.facing ?? 'south',
    aimAngleRad: snap?.player.aimAngleRad,
    enemies: snap?.enemies ?? [],
    boats: phaserHost?.getBoatPositions?.() ?? [],
    guidingWaypoints: phaserHost?.getGuidingWindWaypoints?.() ?? ([] as readonly { readonly x: number; readonly y: number }[]),
    nearestInteractable: hit
      ? {
          ...hit,
          label: resolveWorldInteractLabel({
            kind: hit.kind,
            id: hit.id,
            zone,
            resourceNodes: hudStore.m4Snapshot?.zoneResourceNodes,
            translate: (key) => t(key),
            hasKey: (key) => te(key),
          }),
        }
      : null,
  }
})

const overlayNearestInteractable = computed(() => {
  const hit = liveWorldTelemetry.value.nearestInteractable
  return hit ? { id: hit.id, label: hit.label, kind: hit.kind } : null
})

function formatZoneLabelById(zoneId: string): string {
  const key = resolveZoneTitleKey(zoneId)
  return key && te(key) ? t(key) : zoneId
}

const topBannerOffsetPx = computed(() => computeTopBannerOffsetPx(false, false))

const coverTipSeed = computed(() =>
  [...(hudStore.transitionTargetZoneId ?? hudStore.currentZoneId ?? 'zone')].reduce((acc, ch) => acc + ch.charCodeAt(0), 0),
)
const curtainZoneLabel = computed(() =>
  formatZoneLabelById(transitionDirector.curtainTargetZoneId.value ?? hudStore.transitionTargetZoneId ?? hudStore.currentZoneId),
)
const curtainSubtitle = computed(() =>
  te(transitionDirector.curtainSubtitleKey.value)
    ? t(transitionDirector.curtainSubtitleKey.value)
    : t('world.zoneTransitionLoading', { zone: curtainZoneLabel.value }),
)

watch(() => isDrawerDimVisible.value || isModalLayerActive.value, (open, prev) => { notifyUiSurfaceOpenChange(Boolean(prev), open) })
let drawerPrefetchTimer: ReturnType<typeof setTimeout> | null = null
watch(() => hudStore.phaserReady, (ready) => {
  if (!ready) return
  if (drawerPrefetchTimer !== null) clearTimeout(drawerPrefetchTimer)
  drawerPrefetchTimer = setTimeout(() => { drawerPrefetchTimer = null; if (!disposed) prefetchPrimaryWorldDrawers() }, POST_REVEAL_WARMUP_DELAY_MS)
})
const visualSync = useWorldVisualSettingsSync({ authSettings, hudStore, getPhaserHost: () => phaserHost })

watch(
  [() => hudStore.activeNpcDialog?.npcId ?? null, () => hudStore.activeM2Drawer, lastInteractedNpcId],
  ([dialogNpcId, activeDrawer, clickedNpcId]) => {
    const talkingNpcId = dialogNpcId ?? (activeDrawer ? clickedNpcId : null)
    phaserHost?.setActiveDialogNpcId?.(talkingNpcId)
  },
)

function handleWorldNpcClick(npcId: string): void { lastInteractedNpcId.value = npcId; m3Controller.handleNpcInteract(npcId) }
function handleEncounterSpotInteract(encounterId: string): void {
  m5Controller.handleEncounterSpotClick(encounterId, { host: phaserHost, onOutOfRange: () => toastStore.pushToast({ key: 'world.errors.moveCloserToInteract', tone: 'warning' }) })
}
function handleIncenseShrineClick(shrineId: string): void {
  performIncenseShrineInteraction({
    shrineId, snap: latestSnapshot.value ?? coordinator?.getSnapshot(),
    stopMove: () => dispatchWorldCommand({ kind: 'stop_move' }),
    performDailyKarma: () => controllers.kyNgo.performDailyKarma(),
    pushToast: (key, tone) => toastStore.pushToast({ key, tone }),
    onKarmaSucceeded: () => flushCloudCheckpoint(),
  })
}
function dispatchWorldCommand(cmd: CombatCommand): void {
  const activeMove = cmd.kind === 'move_direction' && Math.hypot(cmd.dx, cmd.dy) > 0.01
  if (activeMove || cmd.kind === 'move_to' || cmd.kind === 'cast_skill') controllers.homestead.cancelStationShowcase?.()
  if (phaserHost) {
    phaserHost.dispatchCommand(cmd)
    if (cmd.kind === 'toggle_rest') controllers.homestead.syncV3Projection()
    return
  }
  const res = coordinator?.dispatchCommand(cmd)
  if (res && !res.ok && res.reason) handleCombatGuardRejection(res.reason, cmd)
  else if (cmd.kind === 'toggle_rest' && res) {
    if (res.chuThienErrorReason) handleCombatGuardRejection(res.chuThienErrorReason, cmd)
    else if (res.autoStoppedCapReached) handleCombatGuardRejection('daily_online_chu_thien_cap_reached', cmd)
    controllers.homestead.syncV3Projection()
  }
}
function handleWorldKeydown(e: KeyboardEvent): void { if (isCloudOnlySaveMode() && hudStore.saveQuarantined) return; if (e.code === 'Escape' && controllers.homestead.cancelIntroShowcase?.()) { e.preventDefault(); return } handleGlobalKeydown(e) }
function handleCastSkill(slotId: SkillSlotId): void { dispatchWorldCommand({ kind: 'cast_skill', slotId }) }
function handleToggleRest(): void { dispatchWorldCommand({ kind: 'toggle_rest' }) }
function handleHomesteadOrChuThienAction(action: Parameters<typeof controllers.homestead.handleHomesteadAction>[0]): void {
  const res = controllers.homestead.handleHomesteadAction(action)
  if (action.kind !== 'toggle_chu_thien') return
  if (!res.ok) pushChuThienWarningToast(res.reason ?? 'blocked')
  else if (hudStore.v3Contracts?.hudHeaderAndPools.isCultivatingChuThien) toastStore.pushToast({ key: 'homestead.chuThienActiveBadge', tone: 'success' })
}
function handleToggleAutoCombat(): void { dispatchWorldCommand({ kind: 'toggle_auto_combat', enabled: !hudStore.autoCombatEnabled }) }
function handleToggleAutoAttack(): void { dispatchWorldCommand({ kind: 'toggle_auto_attack', enabled: !hudStore.autoAttackEnabled }) }
function handleToggleMount(): void { if ((hudStore.equipment?.mountState?.tier ?? 0) < 1) return; mountRideEnabled.value = !mountRideEnabled.value; playWuxiaUiCue({ id: 'ui_mount_saddle', volume: 0.52 }); phaserHost?.setHeroMountToggleEnabled?.(mountRideEnabled.value); dispatchWorldCommand({ kind: 'set_mount_ride', enabled: mountRideEnabled.value }) }
function handleUseQuickConsumable(itemId: string): void {
  const res = controllers.handleV3Action({ kind: 'six_arts_homestead_v3.consume_food_wine', itemId })
  if (res.ok) playWuxiaUiCue({ id: 'ui_consume_elixir', volume: 0.54 })
  else if (res.reason && res.reason !== IN_COMBAT_LOCK_REASON && res.reason !== 'locked_in_combat') {
    const errKey = `homestead.errors.${res.reason}`
    if (te(errKey)) toastStore.pushToast({ key: errKey, tone: 'warning' })
  }
}

type CoordQuickbar = SessionCoordinator & { assignQuickbarSlot?: (slotIndex: number, itemId: string | null) => QuickbarAssignResult }
const fallbackQuickbarSlots = ref<(string | null)[] | null>(null)
function handleAssignQuickbarSlot(slotIndex: number, itemId: string | null): void {
  const coord = coordinator as CoordQuickbar | null
  if (typeof coord?.assignQuickbarSlot === 'function') {
    if (coord.assignQuickbarSlot(slotIndex, itemId).ok) { fallbackQuickbarSlots.value = null; coord.saveNowIfWritable(); m2Controller.syncM2Projection(false) }
    return
  }
  const applied = hudStore.equipment ? applyQuickbarFallbackAssign(hudStore.equipment, slotIndex, itemId, fallbackQuickbarSlots.value) : null
  if (applied) { fallbackQuickbarSlots.value = applied.slots; hudStore.equipment = markRaw(applied.equipment) }
}
provide('hkh:assignQuickbarSlot', handleAssignQuickbarSlot)
watch(() => hudStore.equipment, (eq) => {
  if (typeof (coordinator as CoordQuickbar | null)?.assignQuickbarSlot === 'function') return
  const patched = patchEquipmentWithFallbackQuickbar(eq, fallbackQuickbarSlots.value)
  if (patched) hudStore.equipment = markRaw(patched)
})
watch(() => hudStore.equipment?.mountState?.tier ?? 0, (next, prev) => { if ((prev ?? 0) < 1 && next >= 1) { mountRideEnabled.value = true; phaserHost?.setHeroMountToggleEnabled?.(true) } })
function handleRespawn(): void { transitionDirector.triggerDefeatRespawn(DU_TIEN_DAO_ZONE_ID) }
const woodcutController = createWorldWoodcutController({ hudStore, getCoordinator: () => coordinator, getPhaserHost: () => phaserHost, dispatchWorldCommand, onAfterMutation: syncAllProjections, pushToast: (key, tone) => toastStore.pushToast({ key, tone }), translate: (key) => t(key) })
watch([isOverlayBlockingWorld, () => controllers.homestead.overworldFishingOpen.value, () => Boolean(woodcutController.activeTree.value)], ([blocked, fishing, chopping]) => {
  phaserHost?.setWorldInputEnabled(!(blocked || fishing || chopping))
  phaserHost?.setRenderThrottled?.(blocked)
  if (!blocked) lastInteractedNpcId.value = null
})
const {
  handleClickResourceNode, handleCycleTarget, handleClearTarget,
  handleConvertPool, handleContextInteract, handleGuidingWindPulse, handleGlobalKeydown,
} = createWorldViewportInputHandlers({
  hudStore, toastStore, dockCollapsed, poolPopoverOpen, confirmReturnTitleOpen, poolFeedbackKey, poolFeedbackTone,
  getCoordinator: () => coordinator, getPhaserHost: () => phaserHost, dispatchWorldCommand, syncAllProjections, handleToggleDrawer, handleWorldNpcClick,
  handleRelayClick: m3Controller.handleRelayClick, handlePortalTrigger: m3Controller.handlePortalTrigger, handleIslandSpotClick: controllers.homestead.handleWorldSpotClick,
  handleEncounterSpotClick: handleEncounterSpotInteract, handleIncenseShrineClick, handleFishingDockClick: controllers.homestead.handleFishingDockClick, tryChopNearestTree: () => woodcutController.tryChopNearestTree(),
  openRelayModal: m3Controller.openRelayModal,
  openBoatMapModal: m3Controller.openBoatMapModal,
  selectGuidingTarget: controllers.selectGuidingTarget, pulseGuidingWind: controllers.pulseGuidingWind,
  harvestResourceNode: (nodeId) => m4Controller.handleM4Action({ kind: 'world_harvest_node', nodeId }),
  triggerQuickConsumableSlot: (slotIndex) => {
    const entry = resolveQuickCombatConsumableForSlot(hudStore.equipment, slotIndex)
    if (entry) handleUseQuickConsumable(entry.itemId)
  },
  isOverworldFishingOpen: () => controllers.homestead.overworldFishingOpen.value,
})

let cloudAutosaveTimer: number | null = null
let returningToTitle = false
const cloudLifecycle = createWorldCloudLifecycle({
  getCoordinator: () => coordinator, getUserId: () => props.userId, getAuthMode: () => props.authMode,
  flushBeforeSave: () => transitionDirector.flushPendingCommitOnSaveOrUnload(), isDisposed: () => disposed,
  markSaved: () => hudStore.markSaved(), setHudSaveQuarantined: (q) => hudStore.setSaveQuarantined(q),
  setCloudSaveFailed: (failed) => hudStore.setCloudSaveFailed(failed),
  pushToast: (key, tone) => toastStore.pushToast({ key, tone }),
})
function flushCloudCheckpoint(keepalive = false, skipIfUnchanged = false) { return cloudLifecycle.flushCloudCheckpoint(keepalive, skipIfUnchanged) }
function handleSaveNow(): void { cloudLifecycle.handleSaveNow() }
function handleSelectBgmTrack(trackId: string | null): void { controllers.homestead.handleHomesteadAction({ kind: 'select_bgm_track', trackId }) }
function requestReturnToTitle(): void { confirmReturnTitleOpen.value = true }
async function confirmReturnToTitle(): Promise<void> {
  if (returningToTitle) return
  returningToTitle = true; confirmReturnTitleOpen.value = false
  try {
    if (!await cloudLifecycle.flushBeforeReturnToTitle()) {
      hudStore.setSettingsDrawerOpen(true)
      toastStore.pushToast({ key: 'settings.cloudSaveExitBlocked', tone: 'warning' })
      return
    }
    if (cloudAutosaveTimer !== null && typeof window !== 'undefined') { window.clearInterval(cloudAutosaveTimer); cloudAutosaveTimer = null }
    hudStore.setSettingsDrawerOpen(false); hudStore.setActiveM2Drawer(null); hudStore.setRelayModalOpen(false); hudStore.setEscortModalOpen(false); controllers.homestead.closeOverworldFishing(); phaserHost?.setOverworldFishingState?.(null); hudStore.setActiveNpcDialog(null); hudStore.resetKyNgoUiState(); emit('returnToTitle')
  } catch {
    hudStore.setSettingsDrawerOpen(true)
    toastStore.pushToast({ key: 'settings.cloudSaveExitBlocked', tone: 'warning' })
  } finally { returningToTitle = false }
}
function handleToggleMute(): void { authSettings.setEnabled(!authSettings.enabled) }
function handleCanvasBackgroundClick(): void {
  if (!dockCollapsed.value && !hudStore.activeM2Drawer && !hudStore.settingsDrawerOpen) {
    dockCollapsed.value = true
  }
}
function evaluateMerchantPrice(entryId: string, baseSilver: number): number { return coordinator?.resolveMerchantUnitCost(entryId, baseSilver).finalPrice ?? baseSilver }

watch([() => hudStore.activeIslandStationSpotId, () => hudStore.activeM2Drawer], () => controllers.homestead.syncStationOverlayClosed?.())
watch(() => hudStore.currentZoneId, (zoneId, prevZoneId) => {
  if (zoneId !== DU_TIEN_DAO_ZONE_ID) controllers.homestead.cancelStationShowcase?.()
  if (prevZoneId === DU_TIEN_DAO_ZONE_ID && zoneId !== prevZoneId) showFarewell.value = false
  if (prevZoneId && zoneId !== prevZoneId) {
    if (hudStore.activeIslandStationSpotId) hudStore.setActiveIslandStationSpotId(null); woodcutController.closeWoodcutHud()
    if (controllers.homestead.overworldFishingOpen.value) { controllers.homestead.closeOverworldFishing(); phaserHost?.setOverworldFishingState?.(null) }
  }
})

let lastLoggedTravelToast: string | null = null
watch(() => hudStore.travelToastKey, (key) => {
  if (!key) { lastLoggedTravelToast = null; return }
  if (key !== lastLoggedTravelToast) {
    lastLoggedTravelToast = key
    toastStore.pushToast({ key, tone: 'warning' })
  }
  if (!hudStore.relayModalOpen) hudStore.setTravelToastKey(null)
})

watch(() => hudStore.playerAlive, (alive) => {
  if (alive) return
  hudStore.setActiveM2Drawer(null); hudStore.setActiveIslandStationSpotId(null); hudStore.setRelayModalOpen(false)
  hudStore.setMountModalOpen(false); hudStore.setEscortModalOpen(false); hudStore.setActiveNpcDialog(null)
  hudStore.setSettingsDrawerOpen(false); poolPopoverOpen.value = false; woodcutController.closeWoodcutHud()
  if (controllers.homestead.overworldFishingOpen.value) { controllers.homestead.closeOverworldFishing(); phaserHost?.setOverworldFishingState?.(null) }
})

onMounted(async () => {
  window.addEventListener('keydown', handleWorldKeydown)
  const session = await bootWorldViewportSession({
    hostEl: canvasContainer.value, userId: props.userId, authMode: props.authMode, initialCreation: props.initialCreation, skipInitialCloudReconcile: props.skipInitialCloudReconcile,
    hudStore, authPrefs: { ...authSettings.$state, musicVolume: authSettings.effectiveMusicVolume }, controllers, isOverlayBlockingWorld: () => isOverlayBlockingWorld.value, isDisposed: () => disposed,
    translate: (key) => t(key), onCreationApplied: () => emit('creationApplied'), onClickNpc: handleWorldNpcClick, onClickResourceNode: handleClickResourceNode,
    onClickEncounterSpot: handleEncounterSpotInteract, onClickIncenseShrine: handleIncenseShrineClick, onClickChoppableTree: (id) => { woodcutController.handleTreeClick(id) }, onContextInteract: handleContextInteract, onGuidingWindPulse: handleGuidingWindPulse,
    onToggleAutoCombat: handleToggleAutoCombat, onToggleMount: handleToggleMount, onCycleTarget: handleCycleTarget, onCommandRejected: (reason, cmd) => handleCombatGuardRejection(reason, cmd),
    onCoordinatorReady: (activeCoordinator) => { coordinator = activeCoordinator },
    onInitialCloudCasConflict: cloudLifecycle.triggerCasQuarantine,
    onCloudBootUnavailable: () => { if (!disposed) emit('cloudUnavailable') },
    onPhaserHostReady: (mountedHost) => { phaserHost = mountedHost; mountedHost.setHeroMountToggleEnabled?.(mountRideEnabled.value); visualSync.syncAllToHost(); if (coordinator) latestSnapshot.value = coordinator.getSnapshot() },
    onSnapshotProjected: (snap) => { latestSnapshot.value = snap; woodcutController.stepPendingWoodcutArrival() },
  })
  phaserHost = session.mounted
  if (disposed || !session.mounted) return
  uninstallUnloadFlush = installUnloadSaveFlush(
    () => coordinator,
    () => transitionDirector.flushPendingCommitOnSaveOrUnload(),
    (env) => { void cloudLifecycle.flushCloudCheckpoint(false, true, env) },
    (env) => { void cloudLifecycle.flushCloudCheckpoint(true, true, env) },
    undefined,
    cloudLifecycle.hasUnconfirmedCloudSave,
  )
  if (typeof window !== 'undefined' && props.userId && props.authMode && props.authMode !== 'guest') cloudAutosaveTimer = window.setInterval(() => { void flushCloudCheckpoint(false, true) }, 45_000)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWorldKeydown)
  if (cloudAutosaveTimer !== null && typeof window !== 'undefined') { window.clearInterval(cloudAutosaveTimer); cloudAutosaveTimer = null }
  if (drawerPrefetchTimer !== null) { clearTimeout(drawerPrefetchTimer); drawerPrefetchTimer = null }
  uninstallUnloadFlush?.(); uninstallUnloadFlush = null; disposed = true; controllers.kyNgo.dispose(); transitionDirector.dispose(); phaserHost?.destroy(); phaserHost = null; coordinator = null
  hudStore.setSettingsDrawerOpen(false); hudStore.setPhaserReady(false); hudStore.setZoneTransition(false, null)
})
</script>

<template>
  <main class="wuxia-shell">
    <div class="wuxia-stage">
      <section
        ref="canvasContainer"
        class="wuxia-viewport"
        data-testid="phaser-host"
        @pointerdown="handleCanvasBackgroundClick"
      ></section>

      <LoadingScreen
        :visible="!hudStore.phaserReady" mode="boot"
        :zone-name="formatZoneLabelById(hudStore.currentZoneId)"
        :subtitle="t('loading.enteringZone', { zone: formatZoneLabelById(hudStore.currentZoneId) })"
        :progress="hudStore.loadingProgress" :stage-key="hudStore.loadingStageKey"
        :tip-seed="coverTipSeed" cover-test-id="world-boot-cover"
      />

      <WorldZoneTransitionCurtain
        :active="transitionDirector.curtainActive.value" :mode="transitionDirector.curtainMode.value"
        :phase="transitionDirector.curtainPhase.value" :phase-started-at-ms="transitionDirector.curtainPhaseStartedAtMs.value"
        :phase-duration-ms="transitionDirector.curtainPhaseDurationMs.value" :transition-key="transitionDirector.curtainKey.value"
        :zone-name="curtainZoneLabel" :subtitle="curtainSubtitle"
        :source-scene="transitionDirector.sourceScene.value" :dest-scene="transitionDirector.destScene.value"
        @audio-openness="transitionDirector.handleCurtainAudioOpenness" @gpu-sweep="transitionDirector.handleCurtainGpuSweep"
      />

      <!-- Full-viewport transparent click-catcher behind Layer 1 HUD when Tra Dao popover is open -->
      <div
        v-if="poolPopoverOpen && !isDrawerDimVisible"
        class="wuxia-letterbox-dim wuxia-letterbox-dim--popover"
        @click="poolPopoverOpen = false"
      />

      <!-- Layer 1: Full-viewport proportionally scaled HUD overlay pinning 4 corners to real screen edges -->
      <SceneDesignCanvas v-show="!transitionDirector.curtainActive.value" overlay fill-viewport :z-index="20" :respect-user-scale="true">
        <!-- Zone 1: Top-Left Minimap + Mini Control Bar + Collapsible Advisor -->
        <WorldTopLeftDock
          v-if="activeZoneDef"
          :zone="activeZoneDef" :ground-manifest="activeGroundManifest"
          :player-pos="liveWorldTelemetry.playerPos" :player-facing="liveWorldTelemetry.playerFacing" :aim-angle-rad="liveWorldTelemetry.aimAngleRad"
          :enemies="liveWorldTelemetry.enemies" :boats="liveWorldTelemetry.boats"
          :resource-nodes="hudStore.m4Snapshot?.zoneResourceNodes ?? []"
          :guiding-waypoints="liveWorldTelemetry.guidingWaypoints" :guiding-target="controllers.getGuidingTargetPoint()"
          :sim-tick-count="hudStore.simTickCount" :sim-elapsed-seconds="hudStore.simElapsedSeconds"
          :audio-muted="hudStore.audioMuted"
          :unlocked-bgm-track-ids="(hudStore.v3Contracts?.sixArtsHomestead?.musicChessPavilion as { unlockedBgmTrackIds?: readonly string[] } | undefined)?.unlockedBgmTrackIds ?? []"
          :selected-bgm-track-id="(hudStore.v3Contracts?.sixArtsHomestead?.musicChessPavilion as { selectedBgmTrackId?: string | null } | undefined)?.selectedBgmTrackId ?? null"
          :effective-bgm-track-id="phaserHost?.getEffectiveBgmTrackId?.()"
          @open-map="m3Controller.openRelayModal()" @toggle-mute="handleToggleMute"
          @open-settings="hudStore.setSettingsDrawerOpen(true)"
          @select-bgm-track="handleSelectBgmTrack"
        />

        <!-- Zone 2: Top-Right Row 1 Currency & Pool Ribbon Only -->
        <WorldHudHeader
          :active-realm-id="hudStore.activeRealmId" :active-sect-id="hudStore.activeSectId"
          :equipped-title-id="hudStore.m5Snapshot?.wuxiaContent.equippedTitleId ?? null"
          :silver="hudStore.equipment?.silver ?? 0" :insight-pool="hudStore.insightPool" :combat-exp="hudStore.projectedCombatExp"
          :v3-contracts="hudStore.v3Contracts" :pool-feedback-key="poolFeedbackKey"
          :pool-feedback-tone="poolFeedbackTone" :pool-popover-open="poolPopoverOpen"
          @open-character="handleToggleDrawer('progression')"
          @convert-pool="handleConvertPool"
          @popover-open-change="poolPopoverOpen = $event"
        />

        <!-- Zone 3: Bottom-Left Jianghu Journal Card -->
        <WorldChatLogCard
          :player-display-name="hudStore.playerDisplayName"
          :sim-elapsed-seconds="Math.floor(hudStore.simElapsedSeconds)"
          :panel-open="isOverlayBlockingWorld"
          :world-mode="hudStore.v3Contracts?.hudHeaderAndPools.worldMode ?? 'solo'"
        />

        <DuTienDaoIslandHudHost
          :current-zone-id="hudStore.currentZoneId" :active-drawer="hudStore.activeM2Drawer"
          :active-station-spot-id="hudStore.activeIslandStationSpotId"
          :active-activity="latestSnapshot ? getSnapshotIslandActivity(latestSnapshot) : activeIslandActivity"
          :status-key="hudStore.homesteadStatusKey"
          :live-tuner-open="visualSync.liveTunerOpen.value" :overworld-fishing-open="controllers.homestead.overworldFishingOpen.value"
          @action="controllers.homestead.handleHomesteadAction" @toggle-live-tuner="visualSync.toggleLiveTuner()"
        />


        <!-- Zone 4: Top-Center Target + Bottom-Center Frameless Combat Cluster -->
        <WorldCombatHudOverlay
          :player-display-name="hudStore.playerDisplayName"
          :hp="hudStore.playerHp" :max-hp="hudStore.playerMaxHp"
          :mp="hudStore.playerMp" :max-mp="hudStore.playerMaxMp"
          :battle-stamina="hudStore.playerBattleStamina" :max-battle-stamina="hudStore.playerMaxBattleStamina"
          :auto-stamina-cost="staminaCosts.autoAttackCost"
          :attack-speed="hudStore.playerAttackSpeed"
          :control-scheme="authSettings.controlScheme"
          :ward="hudStore.playerWard"
          :alive="hudStore.playerAlive" :is-in-combat="hudStore.isInCombat" :is-resting="hudStore.isResting"
          :is-cultivating-chu-thien="Boolean(hudStore.v3Contracts?.hudHeaderAndPools.isCultivatingChuThien)"
          :combat-exp="hudStore.projectedCombatExp" :insight-pool="hudStore.insightPool"
          :chu-thien-remainder-seconds="hudStore.chuThienRemainderSeconds"
          :selected-target="hudStore.selectedTarget"
          :target-windup-pct="hudStore.selectedTarget?.windupProgressPct ?? 0"
          :skill-slots="hudStore.skillSlots"
          :skill-bar-contracts="hudStore.v3Contracts?.skillBarHud ?? []"
          :auto-combat-enabled="hudStore.autoCombatEnabled" :auto-attack-enabled="hudStore.autoAttackEnabled" :mount-ride-enabled="mountRideEnabled"
          :nearest-interactable="overlayNearestInteractable"
          :can-pulse-guiding-wind="Boolean(hudStore.guidedZoneId || controllers.getGuidingTargetPoint())"
          :dock-open="!dockCollapsed" :top-target-offset-px="topBannerOffsetPx" :equipment="hudStore.equipment"
          :enemies="liveWorldTelemetry.enemies" :player-pos="liveWorldTelemetry.playerPos"
          @respawn="handleRespawn" @cast-skill="handleCastSkill"
          @toggle-rest="handleToggleRest" @toggle-auto-combat="handleToggleAutoCombat" @toggle-auto-attack="handleToggleAutoAttack" @toggle-mount="handleToggleMount"
          @interact="handleContextInteract" @pulse-wind="handleGuidingWindPulse"
          @cycle-target="handleCycleTarget"
          @clear-target="handleClearTarget"
          @use-consumable="handleUseQuickConsumable"
          @assign-quickbar-slot="handleAssignQuickbarSlot"
          @retreat-dungeon-arena="m6Controller.retreatDungeonArena()"
          @open-dungeon-offers="m6Controller.openDungeonDrawerWithOffers()"
        />

        <!-- Zone 5: Bottom-Right 1:1 L-Shape Sliding Dock ([Tab]) -->
        <WorldLShapeDock
          :collapsed="dockCollapsed"
          :active-drawer="hudStore.activeM2Drawer"
          :badges="toolbarBadges"
          @toggle-collapse="dockCollapsed = !dockCollapsed"
          @toggle-drawer="handleToggleDrawer"
        />
      </SceneDesignCanvas>

      <IslandFarewell
        v-if="showFarewell && hudStore.currentZoneId === DU_TIEN_DAO_ZONE_ID && !isModalLayerActive && !isDrawerDimVisible && !transitionDirector.curtainActive.value"
        @dismiss="showFarewell = false" @journal="showFarewell = false; handleToggleDrawer('jianghu_chronicle')"
        @dock="showFarewell = false; m6Controller.guideToWorldTarget(DU_TIEN_DAO_ZONE_ID, DU_TIEN_DAO_BOAT_DOCK_POSITION)"
      />
      <!-- Full-viewport letterbox dim between Layer 1 HUD and Layer 1.5 Drawers -->
      <div
        v-if="isDrawerDimVisible && !transitionDirector.curtainActive.value"
        class="wuxia-letterbox-dim wuxia-letterbox-dim--drawer"
        data-testid="world-drawer-letterbox-dim"
        @click="handleDismissDrawerDim"
      />

      <!-- Layer 1.5: Proportional M2 Drawers & Island Station Modal cleanly above HUD -->
      <SceneDesignCanvas v-show="!transitionDirector.curtainActive.value" overlay fill-viewport :z-index="30" :respect-user-scale="true" :publish-frame="false">
        <IslandStationModal v-if="hasOpenStationModal && hudStore.activeIslandStationSpotId" :spot-id="hudStore.activeIslandStationSpotId" :v3-contracts="hudStore.v3Contracts" :equipment="hudStore.equipment" :now-ms="hudStore.m4NowMs" :status-key="hudStore.homesteadStatusKey" :last-garden-rewards="controllers.homestead.lastGardenRewards.value" :last-mining-rewards="controllers.homestead.lastMiningRewards.value" :last-farm-rewards="controllers.homestead.lastFarmRewards.value" :active-fishing-dock-id="controllers.homestead.activeFishingDockId.value" @close="hudStore.setActiveIslandStationSpotId(null); hudStore.setHomesteadStatusKey(null)" @open-heart-methods="hudStore.setActiveIslandStationSpotId(null); hudStore.setHomesteadStatusKey(null); handleToggleDrawer('heart_methods')" @action="controllers.homestead.handleHomesteadAction" />
        <OverworldFishingHud v-if="controllers.homestead.overworldFishingOpen.value" :auto-start="false" :can-continue="canContinueFishing" :last-catch="controllers.homestead.lastFishingCatch.value" :dock-id="controllers.homestead.activeFishingDockId.value" :equipment="hudStore.equipment" @visual-update="(st) => phaserHost?.setOverworldFishingState?.(st)" @complete="({ grade, receipt }) => controllers.homestead.handleHomesteadAction({ kind: 'catch_island_fish', minigameGrade: grade, receipt })" @eat-fish="(fishId) => controllers.homestead.handleHomesteadAction({ kind: 'consume_food_wine', itemId: fishId })" @sell-fish="(fishId) => controllers.homestead.handleHomesteadAction({ kind: 'sell_island_fish', fishId })" @close="controllers.homestead.closeOverworldFishing(); phaserHost?.setOverworldFishingState?.(null)" />
        <OverworldWoodcutHud v-if="woodcutController.activeTree.value" :tree-id="woodcutController.activeTree.value.treeId" :tree-core-x="woodcutController.activeTree.value.coreX" :tree-core-y="woodcutController.activeTree.value.coreY" :can-chop-next="woodcutController.canChopNext.value" :last-chopped-qty="woodcutController.lastChoppedQty.value" :session-collected-qty="woodcutController.sessionCollectedQty.value" @visual-update="woodcutController.handleVisualUpdate" @complete="woodcutController.completeTreeChop" @chop-next="woodcutController.chopNextNearbyTree" @cancel="woodcutController.closeWoodcutHud" @close="woodcutController.closeWoodcutHud" />
        <KeepAlive :max="1">
          <WorldM2DrawerHost
            v-if="hudStore.activeM2Drawer && hudStore.progression && hudStore.equipment"
            :active-drawer="hudStore.activeM2Drawer"
            :evaluate-merchant-price="evaluateMerchantPrice" :run-v3-action="controllers.handleV3Action" :active-arena="hudStore.activeDungeonArena" :active-sect-exit-trial="hudStore.activeSectExitTrial"
            @action="m2Controller.dispatchPanelAction" @sect-action="m3Controller.dispatchSectAction"
            @m4-action="m4Controller.handleM4Action" @m5-action="m5Controller.handleM5Action" @m6-action="m6Controller.handleM6Action"
            @enter-dungeon-arena="m6Controller.enterDungeonArena" @start-sect-exit-trial="m6Controller.startSectExitTrial"
            @claim-prologue-milestone="m3Controller.claimPrologueMilestone"
            @homestead-action="handleHomesteadOrChuThienAction"
            @open-drawer="handleToggleDrawer"
            @open-mount-merchant="hudStore.setActiveM2Drawer(null); hudStore.setMountModalOpen(true)" @guide-zone="controllers.selectGuidingTarget"
            @guide-to-world-target="(z, pos) => m6Controller.guideToWorldTarget(z, pos)" @close="hudStore.setActiveM2Drawer(null)"
          />
        </KeepAlive>
      </SceneDesignCanvas>

      <!-- Full-viewport letterbox dim behind Layer 2 blocking modals -->
      <div
        v-if="isModalLayerActive && !hudStore.kyNgoKneelRitual && !transitionDirector.curtainActive.value"
        class="wuxia-letterbox-dim wuxia-letterbox-dim--modal"
        :class="{ 'is-soft': isSoftNpcModalOnly }"
        data-testid="world-modal-letterbox-dim"
        @click="handleDismissModalDim"
      />

      <!-- Layer 2: Proportional blocking modals above HUD & Drawers -->
      <SceneDesignCanvas v-show="!transitionDirector.curtainActive.value" overlay fill-viewport :z-index="40" :respect-user-scale="true" :publish-frame="false">
        <WorldM3Overlays
          :relay-modal-open="hudStore.relayModalOpen" :travel-modal-mode="hudStore.travelModalMode"
          :travel-zones="hudStore.travelZones" :mount-modal-open="hudStore.mountModalOpen"
          :equipment="hudStore.equipment"
          :unlocked-relay-ids="hudStore.unlockedRelayStationIds" :unlocked-zone-ids="hudStore.unlockedZoneIds"
          :current-zone-id="hudStore.currentZoneId"
          :sat-khi="hudStore.sectSnapshot?.sect.satKhi ?? 0"
          :red-name-relay-exempt="hudStore.sectSnapshot?.redNameRelayExempt ?? false"
          :convoy-locked="Boolean(hudStore.m7Snapshot?.fastTravelLockedByConvoy || hudStore.activeEscortConvoy?.status === 'in_progress')"
          :active-npc-dialog="hudStore.activeNpcDialog" :travel-toast-key="hudStore.travelToastKey"
          :escort-modal-open="hudStore.escortModalOpen" :active-escort="hudStore.activeEscortConvoy" :impart-heart-method-scroll="m3Controller.impartNpcScroll"
          @travel-relay="m3Controller.fastTravelRelay" @teleport-zone="m3Controller.teleportViaBoat"
          @close-mount-modal="hudStore.setMountModalOpen(false)" @upgrade-mount="m2Controller.dispatchPanelAction({ kind: 'upgrade_mount' })" @select-mount="(mountId: string) => m2Controller.dispatchPanelAction({ kind: 'select_mount', mountId })"
          @close-escort-modal="hudStore.setEscortModalOpen(false)"
          @start-escort="m6Controller.startEscortConvoy" @abandon-escort="m6Controller.abandonEscortConvoy"
          @close-relays="hudStore.setRelayModalOpen(false)" @close-npc-dialog="hudStore.setActiveNpcDialog(null)"
          @open-profession="m3Controller.openProfessionDrawer" @open-npc-service="m3Controller.openNpcService"
          @npc-gift="m3Controller.handleNpcGift" @npc-dialogue-affinity="m3Controller.handleNpcDialogueAffinity" @npc-spar="m3Controller.handleNpcSpar" @npc-impart="m3Controller.handleNpcImpart"
          @guide-zone="controllers.selectGuidingTarget" @guide-escort-road="(z, pos) => m6Controller.guideToWorldTarget(z, pos)" @clear-toast="hudStore.setTravelToastKey(null)"
        />
        <OfflineReportModal v-if="hudStore.offlineReport" :report="hudStore.offlineReport" @dismiss="hudStore.dismissOfflineReport()" />
        <SettingsDrawer :open="hudStore.settingsDrawerOpen" :in-world="true" @close="hudStore.setSettingsDrawerOpen(false)" @save-now="handleSaveNow" @return-to-title="requestReturnToTitle" @open-live-tuner="visualSync.openLiveTuner()" />
        <component
          :is="Ws3dLiveTunerOverlay"
          v-if="isDevToolsEnabled && Ws3dLiveTunerOverlay"
          :open="visualSync.liveTunerOpen.value" :quality-profile="authSettings.qualityProfile"
          :season-mode="authSettings.seasonMode" :time-of-day-mode="authSettings.timeOfDayMode"
          :weather-mode="authSettings.weatherMode" :dof-enabled="authSettings.dofEnabled"
          :overrides="visualSync.liveTunerOverrides.value" :current-zone-id="hudStore.currentZoneId" :travel-zones="hudStore.travelZones"
          @close="visualSync.closeLiveTuner()" @reset="visualSync.resetLiveTuner()" @teleport-zone="(z: string) => { visualSync.closeLiveTuner(); m3Controller.teleportToZone(z) }"
          @update:quality-profile="authSettings.setQualityProfile" @update:season-mode="authSettings.setSeasonMode"
          @update:time-of-day-mode="authSettings.setTimeOfDayMode" @update:weather-mode="authSettings.setWeatherMode"
          @update:dof-enabled="authSettings.setDofEnabled" @update:overrides="visualSync.updateLiveTunerOverrides"
        />
      </SceneDesignCanvas>

      <!-- Layer 2.5: Player Defeat Dock & Report strictly above drawers (z:30) and modals (z:40) -->
      <SceneDesignCanvas v-if="transitionDirector.isDefeatDockVisible.value || (hudStore.defeatReport && !transitionDirector.isRespawningTransition.value)" overlay fill-viewport :z-index="45" :respect-user-scale="true" :publish-frame="false">
        <WorldPlayerDefeatDock
          :visible="transitionDirector.isDefeatDockVisible.value" :top-docked="transitionDirector.isDefeatDockTopDocked.value"
          :current-zone-id="hudStore.currentZoneId" :convoy-locked="Boolean(hudStore.m7Snapshot?.fastTravelLockedByConvoy || hudStore.activeEscortConvoy?.status === 'in_progress')"
          @respawn="handleRespawn()"
        />
        <CombatDefeatReportCard v-if="hudStore.defeatReport && !transitionDirector.isRespawningTransition.value" :report="hudStore.defeatReport" @dismiss="controllers.dismissDefeatReport" />
      </SceneDesignCanvas>

      <!-- Full-viewport dim & Layer 3 confirmation dialog above SettingsDrawer (zero ultrawide seam) -->
      <div v-if="confirmReturnTitleOpen" class="wuxia-letterbox-dim wuxia-letterbox-dim--confirm" />
      <SceneDesignCanvas overlay fill-viewport :z-index="50" :respect-user-scale="true" :publish-frame="false">
        <ConfirmModal :open="confirmReturnTitleOpen" :title="t('settings.returnTitleConfirmTitle')" :message="t('settings.returnTitleConfirmMsg')" :danger="true" @confirm="confirmReturnToTitle" @cancel="confirmReturnTitleOpen = false" />
      </SceneDesignCanvas>
      <!-- Layer 4 non-blocking Truyen Am peek overlay strictly above drawers & modals -->
      <SceneDesignCanvas v-show="hudStore.phaserReady" overlay fill-viewport :z-index="70" :respect-user-scale="true" :publish-frame="false">
        <div id="world-chat-peek-host" class="world-chat-peek-host" />
      </SceneDesignCanvas>
    </div>
  </main>
</template>

<style scoped>
.wuxia-shell { display: flex; flex-direction: column; width: 100vw; height: 100vh; background: var(--hk-surface-base); color: var(--hk-text-primary); font-family: var(--hk-font-ui); overflow: hidden; }
.wuxia-stage { position: relative; flex: 1; min-height: 0; width: 100%; display: flex; }
.wuxia-viewport { flex: 1; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
.wuxia-letterbox-dim { position: fixed; inset: 0; pointer-events: auto; }
.wuxia-letterbox-dim--popover { z-index: 19; background: transparent; }
.wuxia-letterbox-dim--drawer { z-index: 29; background: rgba(8, 10, 9, 0.56); }
.wuxia-letterbox-dim--modal { z-index: 39; background: rgba(8, 10, 9, 0.72); }
.wuxia-letterbox-dim--modal.is-soft { background: rgba(8, 10, 9, 0.24); }
.wuxia-letterbox-dim--confirm { z-index: 49; background: rgba(8, 10, 9, 0.64); }
.world-chat-peek-host { position: absolute; inset: 0; pointer-events: none; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>
