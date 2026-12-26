// Session restore, avatar customization hydration, and mountPhaserHost wiring extracted from WorldViewport (Owner 19).
import {
  CHARACTER_CREATION_HAIR_IDS,
  CHARACTER_CREATION_OUTFIT_IDS,
  type CharacterCreationDraft,
} from '@/core/character/CharacterCreationSystem'
import { getSnapshotIslandActivity } from '@/core/world-combat/WorldCombatSnapshot'
import type { SaveEnvelopeV1 } from '@/core/foundation/saveContracts'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { getIncenseShrineById } from '@/data/world/incenseShrineCatalog'
import { getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import { STARTER_ZONE_ID } from '@/data/maps/zoneIds'
import {
  mountPhaserHost,
  type ModularHairId,
  type ModularOutfitId,
  type MountedPhaserHost,
} from '@/game/PhaserHost'
import type { AuthenticationMode } from '@/services/auth/AuthService'
import { computeFirebaseContentHash } from '@/services/firebase/FirebaseCloudSaveHelpers'
import { isCloudOnlySaveMode } from '@/services/firebase/FirebaseConfig'
import {
  checkpointSessionToCloudWithCasRetry,
  reconcileAuthenticatedCloudSave,
  type CloudCheckpointResult,
} from '@/services/save/CloudSaveSyncHelper'
import {
  LocalSaveRepository,
  resolveActiveSaveStorage,
  resolveLocalSaveKey,
} from '@/services/save/LocalSaveRepository'
import type { CombatCommand } from '@/core/contracts/combat'
import type { AuthAudioPrefsState } from '@/stores/authSettingsStore'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import type { createWorldViewportControllers } from './createWorldViewportControllers'

type WorldHudStore = ReturnType<typeof useWorldHudStore>
type WorldControllers = ReturnType<typeof createWorldViewportControllers>

export interface BootWorldSessionInput {
  readonly hostEl: HTMLElement | null
  readonly userId?: string | null
  readonly authMode?: AuthenticationMode
  readonly initialCreation: CharacterCreationDraft | null | undefined
  readonly skipInitialCloudReconcile?: boolean
  readonly hudStore: WorldHudStore
  readonly authPrefs: AuthAudioPrefsState
  readonly controllers: WorldControllers
  readonly isOverlayBlockingWorld: () => boolean
  readonly isDisposed: () => boolean
  readonly translate: (key: string) => string
  readonly onCreationApplied: () => void
  readonly onClickNpc: (npcId: string) => void
  readonly onClickResourceNode?: (nodeId: string) => void
  readonly onClickEncounterSpot?: (encounterId: string) => void
  readonly onClickIncenseShrine?: (shrineId: string) => void
  readonly onClickFishingDock?: (dockId: string) => void
  readonly onClickChoppableTree?: (treeId: string) => void
  readonly onContextInteract?: () => void
  readonly onGuidingWindPulse?: () => void
  readonly onToggleAutoCombat?: () => void
  readonly onToggleMount?: () => void
  readonly onCycleTarget?: () => void
  readonly onCommandRejected?: (reason: string, cmd: CombatCommand) => void
  readonly onCoordinatorReady: (coordinator: SessionCoordinator) => void
  readonly onPhaserHostReady?: (mounted: MountedPhaserHost) => void
  readonly onSnapshotProjected?: (snapshot: WorldCombatStateSnapshot) => void
  readonly onInitialCloudCasConflict?: () => void
  readonly onCloudBootUnavailable?: (reason: 'cloud_unavailable' | 'cloud_payload_invalid') => void
}

export function installUnloadSaveFlush(
  getCoordinator: () => SessionCoordinator | null,
  onBeforeSave?: () => void,
  onVisibilityHide?: (envelope: SaveEnvelopeV1) => void,
  onPageUnload?: (envelope: SaveEnvelopeV1) => void,
  onVisibilityResume?: (report: ReturnType<SessionCoordinator['resumeFromBackground']>) => void,
  hasUnconfirmedCloudSave?: (envelope: SaveEnvelopeV1 | null) => boolean,
): () => void {
  if (typeof window === 'undefined') return () => {}
  let lastUnloadFlushMs = -1
  let lastUnloadContentHash = ''
  const settlePendingSleepGap = (): ReturnType<SessionCoordinator['resumeFromBackground']> => {
    const coord = getCoordinator()
    if (!coord) return null
    try {
      return coord.resumeFromBackground()
    } catch (err) {
      console.warn('Failed to settle background tab resume:', err)
      return null
    }
  }
  const flushWritable = (): SaveEnvelopeV1 | null => {
    const coord = getCoordinator()
    if (!coord || coord.isSaveQuarantined()) return null
    try {
      // Settle any >=60s OS sleep gap BEFORE saveNowIfWritable overwrites lastSavedWallMs.
      settlePendingSleepGap()
      onBeforeSave?.()
      return coord.saveNowIfWritable()
    } catch (err) {
      console.warn('Failed to flush local save on page unload/hide:', err)
      return null
    }
  }
  const handlePageUnload = (event: Event): void => {
    const env = flushWritable()
    if (event.type === 'beforeunload' && hasUnconfirmedCloudSave?.(env)) {
      event.preventDefault()
      ;(event as BeforeUnloadEvent).returnValue = ''
    }
    if (!env) return
    const nowMs = getCoordinator()?.timeAuthority.now() ?? 0
    const nextHash = computeFirebaseContentHash(env)
    if (lastUnloadFlushMs >= 0 && nowMs - lastUnloadFlushMs < 1_500 && nextHash === lastUnloadContentHash) {
      return
    }
    lastUnloadFlushMs = nowMs
    lastUnloadContentHash = nextHash
    onPageUnload?.(env)
  }
  const handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return
    if (document.visibilityState === 'hidden') {
      const env = flushWritable()
      if (env) onVisibilityHide?.(env)
      return
    }
    if (document.visibilityState === 'visible') {
      const report = settlePendingSleepGap()
      onVisibilityResume?.(report)
    }
  }
  const handlePageShow = (ev: PageTransitionEvent): void => {
    if (ev.persisted) {
      const report = settlePendingSleepGap()
      onVisibilityResume?.(report)
    }
  }
  window.addEventListener('pagehide', handlePageUnload)
  window.addEventListener('beforeunload', handlePageUnload)
  window.addEventListener('pageshow', handlePageShow)
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }
  return () => {
    window.removeEventListener('pagehide', handlePageUnload)
    window.removeEventListener('beforeunload', handlePageUnload)
    window.removeEventListener('pageshow', handlePageShow)
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }
}

export interface BootWorldSessionResult {
  readonly mounted: MountedPhaserHost | null
  readonly heroHairId: ModularHairId
  readonly heroOutfitId: ModularOutfitId
}

function buildEnemyTelemetrySig(enemies: WorldCombatStateSnapshot['enemies']): string {
  return enemies
    .map((e) =>
      e.tier === 'boss'
        ? `${e.id}:${e.alive ? 1 : 0}:${Math.round(e.x / 4)},${Math.round(e.y / 4)}:${Math.round(e.hp)}:${Math.round(e.ward)}:${Math.round(e.breakGauge ?? 0)}:${e.isBroken ? 1 : 0}:${e.bossPhase ?? 1}:${e.activeSkillId ?? ''}:${Math.round(e.windupProgressPct ?? 0)}`
        : `${e.id}:${e.alive ? 1 : 0}:${Math.round(e.x / 4)},${Math.round(e.y / 4)}`,
    )
    .join('|')
}

function resolveEncounterSpotClickHandler(
  input: BootWorldSessionInput,
  getMounted: () => MountedPhaserHost,
): (encounterId: string) => void {
  if (input.onClickEncounterSpot) return input.onClickEncounterSpot
  return (encounterId) => {
    input.controllers.m5.handleEncounterSpotClick(encounterId, { host: getMounted() })
  }
}

function resolveHeroLookFromPlayer(player: { readonly hairId?: string; readonly outfitId?: string }): {
  readonly heroHairId: ModularHairId
  readonly heroOutfitId: ModularOutfitId
} {
  const heroHairId: ModularHairId =
    player.hairId && (CHARACTER_CREATION_HAIR_IDS as readonly string[]).includes(player.hairId)
      ? (player.hairId as ModularHairId)
      : 'default'
  const heroOutfitId: ModularOutfitId =
    player.outfitId && (CHARACTER_CREATION_OUTFIT_IDS as readonly string[]).includes(player.outfitId)
      ? (player.outfitId as ModularOutfitId)
      : 'default'
  return { heroHairId, heroOutfitId }
}

async function createInitialCoordinatorRestore(input: BootWorldSessionInput, coordinator: SessionCoordinator) {
  if (!input.initialCreation) return coordinator.bootOrRestore()
  const initialEnv = coordinator.startNewCharacter(input.initialCreation)
  input.onCreationApplied()
  if (input.userId && input.authMode && input.authMode !== 'guest') {
    const cloudRes = await checkpointSessionToCloudWithCasRetry({
      getEnvelope: () => (coordinator.isSaveQuarantined() ? null : initialEnv),
      userId: input.userId,
      authMode: input.authMode,
      onCasConflictQuarantine: input.onInitialCloudCasConflict,
    })
    if (
      isCloudOnlySaveMode() &&
      !cloudRes.ok &&
      cloudRes.reason !== 'cas_revision_mismatch' &&
      !coordinator.isSaveQuarantined()
    ) {
      input.onCloudBootUnavailable?.('cloud_unavailable')
    }
  }
  return { restored: false, offlineReport: null, errors: [], executedPhases: [] }
}

function createSnapshotProjectionHandler(
  input: BootWorldSessionInput,
  coordinator: SessionCoordinator,
  getMounted: () => MountedPhaserHost,
): (snap: WorldCombatStateSnapshot) => void {
  let lastProjectedSimSeconds = -1
  let lastUiSig = ''
  let lastTelemetrySig = ''
  let lastIsResting = Boolean(input.hudStore.isResting)
  return (snap) => {
    if (input.isDisposed()) return
    const agileSlot = snap.skillSlots.find((s) => s.slotId === 'agile')
    const uiSig = `${snap.selectedTargetId ?? ''}:${snap.isResting ? 1 : 0}:${snap.autoCombatEnabled ? 1 : 0}:${snap.autoAttackEnabled !== false ? 1 : 0}:${agileSlot?.isActive || agileSlot?.isToggleActive ? 1 : 0}:${agileSlot?.isFusionActive ? 1 : 0}:${snap.player.alive ? 1 : 0}:${snap.zoneId}`
    if (snap.simTickCount !== 1 && uiSig === lastUiSig && snap.simElapsedSeconds - lastProjectedSimSeconds < 0.08) return
    lastProjectedSimSeconds = snap.simElapsedSeconds
    lastUiSig = uiSig
    const realmChanged = snap.playerRealmId !== input.hudStore.activeRealmId
    if (realmChanged && snap.simTickCount > 1) getMounted().triggerHeroQiBurst?.(0.9)
    const zoneChanged = snap.zoneId !== input.hudStore.currentZoneId
    const sectChanged = snap.playerSectId !== input.hudStore.activeSectId
    const restChanged = Boolean(snap.isResting) !== lastIsResting
    lastIsResting = Boolean(snap.isResting)
    input.hudStore.applySnapshot(snap)
    const act = getSnapshotIslandActivity(snap)
    const telSig = `${snap.zoneId}:${Math.round(snap.player.x / 2)},${Math.round(snap.player.y / 2)}:${snap.player.facing}:${Math.round((snap.player.aimAngleRad ?? 0) * 16)}:${buildEnemyTelemetrySig(snap.enemies)}:${act?.spotId ?? ''}:${act ? Math.round(act.progress01 * 100) : ''}`
    if (telSig !== lastTelemetrySig || restChanged) {
      lastTelemetrySig = telSig
      input.onSnapshotProjected?.(snap)
    }
    if (coordinator.getUnlockedRelayCount() !== input.hudStore.unlockedRelayStationIds.length) {
      input.controllers.m3.syncM3Projection()
    }
    input.controllers.syncDrawersOnTick(realmChanged, zoneChanged || sectChanged, !snap.player.alive, restChanged)
  }
}

function resolveSaveQuarantineBannerKey(
  cloudOnly = isCloudOnlySaveMode(),
  reason?: 'corrupt_local_save' | 'cloud_cas_conflict' | null,
): string {
  if (reason === 'corrupt_local_save') return 'settings.saveQuarantinedBanner'
  return cloudOnly || reason === 'cloud_cas_conflict'
    ? 'settings.cloudSaveConflictBanner'
    : 'settings.saveQuarantinedBanner'
}

async function flushWorldCloudCheckpoint(input: {
  readonly coordinator: SessionCoordinator | null
  readonly userId?: string | null
  readonly authMode?: AuthenticationMode
  readonly keepalive?: boolean
  readonly skipIfUnchanged?: boolean
  readonly prebuiltEnvelope?: SaveEnvelopeV1 | null
  readonly onCasQuarantine: () => void
  readonly onSyncFailure?: (reason: string | undefined) => void
  readonly onSyncSucceeded?: (envelope: SaveEnvelopeV1) => void
}): Promise<CloudCheckpointResult | null> {
  const { coordinator, userId, authMode, keepalive, skipIfUnchanged } = input
  if (!coordinator || coordinator.isSaveQuarantined() || !userId || !authMode || authMode === 'guest') return null
  const env = input.prebuiltEnvelope ?? coordinator.saveNowIfWritable()
  if (!env) return null
  const res = await checkpointSessionToCloudWithCasRetry({
    getEnvelope: () => env,
    userId,
    authMode,
    keepalive,
    skipIfUnchanged,
    onCasConflictQuarantine: input.onCasQuarantine,
  })
  if (res.ok && (!isCloudOnlySaveMode() || (res.revision ?? 0) > 0)) input.onSyncSucceeded?.(env)
  else if (!res.skipped && res.reason !== 'cas_revision_mismatch' && res.reason !== 'revision_conflict' && res.reason !== 'superseded_by_another_tab') {
    input.onSyncFailure?.(res.reason)
  }
  return res
}

async function executeManualWorldSave(input: {
  readonly coordinator: SessionCoordinator | null
  readonly flushBeforeSave: () => void
  readonly flushCloud: (prebuiltEnvelope: SaveEnvelopeV1) => Promise<CloudCheckpointResult | null>
  readonly markSaved: () => void
  readonly markQuarantined: () => void
  readonly pushToast: (key: string, tone: 'success' | 'warning') => void
  readonly isDisposed?: () => boolean
}): Promise<void> {
  const { coordinator } = input
  if (!coordinator || input.isDisposed?.()) return
  if (coordinator.isSaveQuarantined()) {
    input.markQuarantined()
    input.pushToast(resolveSaveQuarantineBannerKey(isCloudOnlySaveMode(), coordinator.getSaveQuarantineReason()), 'warning')
    return
  }
  input.flushBeforeSave()
  const env = coordinator.saveNowIfWritable()
  if (!env) return
  if (!isCloudOnlySaveMode()) {
    void input.flushCloud(env)
    if (input.isDisposed?.()) return
    input.markSaved(); input.pushToast('settings.savedToast', 'success')
    return
  }
  const cloudRes = await input.flushCloud(env)
  if (input.isDisposed?.() || coordinator.isSaveQuarantined()) return
  if (!cloudRes?.ok || (cloudRes.revision ?? 0) < 1) {
    input.pushToast('settings.cloudSaveUnavailableBanner', 'warning'); return
  }
  input.markSaved(); input.pushToast('settings.savedToast', 'success')
}

export function createWorldCloudLifecycle(deps: {
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getUserId: () => string | null | undefined
  readonly getAuthMode: () => AuthenticationMode | undefined
  readonly flushBeforeSave: () => void
  readonly isDisposed: () => boolean
  readonly markSaved: () => void
  readonly setHudSaveQuarantined: (q: boolean) => void
  readonly setCloudSaveFailed?: (failed: boolean) => void
  readonly pushToast: (key: string, tone: 'success' | 'warning') => void
}) {
  let manualSaveBusy = false
  let confirmedCloudHash: string | null = null
  let syncFailStreak = 0
  let lastSyncWarnAtMs = -60_000

  function triggerCasQuarantine(): void {
    if (deps.isDisposed()) return
    deps.getCoordinator()?.markSaveQuarantined('cloud_cas_conflict')
    deps.setHudSaveQuarantined(true)
    deps.pushToast(resolveSaveQuarantineBannerKey(true, 'cloud_cas_conflict'), 'warning')
  }

  function flushCloudCheckpoint(
    keepalive = false,
    skipIfUnchanged = false,
    prebuiltEnvelope?: SaveEnvelopeV1 | null,
  ): Promise<CloudCheckpointResult | null> {
    if (deps.isDisposed()) return Promise.resolve(null)
    return flushWorldCloudCheckpoint({
      coordinator: deps.getCoordinator(),
      userId: deps.getUserId(),
      authMode: deps.getAuthMode(),
      keepalive,
      skipIfUnchanged,
      prebuiltEnvelope,
      onCasQuarantine: triggerCasQuarantine,
      onSyncSucceeded: (envelope) => {
        confirmedCloudHash = computeFirebaseContentHash(envelope)
        syncFailStreak = 0
        deps.setCloudSaveFailed?.(false)
      },
      onSyncFailure: (reason) => {
        if (deps.isDisposed() || keepalive) return
        if (isCloudOnlySaveMode()) deps.setCloudSaveFailed?.(true)
        const fatal =
          reason === 'unauthenticated_or_offline' || reason === 'permission_denied' || reason === 'payload_too_large' || reason === 'cloud_configuration_invalid'
        syncFailStreak += 1
        const nowMs = deps.getCoordinator()?.timeAuthority.now() ?? 0
        if ((fatal || syncFailStreak >= 2) && (lastSyncWarnAtMs < 0 || nowMs - lastSyncWarnAtMs >= 60_000)) {
          lastSyncWarnAtMs = nowMs
          deps.pushToast('settings.cloudSaveUnavailableBanner', 'warning')
        }
      },
    })
  }

  function handleSaveNow(): void {
    if (manualSaveBusy) return
    manualSaveBusy = true
    void executeManualWorldSave({
      coordinator: deps.getCoordinator(),
      flushBeforeSave: deps.flushBeforeSave,
      flushCloud: (env) => flushCloudCheckpoint(false, false, env),
      markSaved: deps.markSaved,
      markQuarantined: () => deps.setHudSaveQuarantined(true),
      pushToast: deps.pushToast,
      isDisposed: deps.isDisposed,
    })
      .catch(() => deps.pushToast('settings.cloudSaveUnavailableBanner', 'warning'))
      .finally(() => {
        manualSaveBusy = false
      })
  }

  function hasUnconfirmedCloudSave(envelope: SaveEnvelopeV1 | null): boolean {
    if (!isCloudOnlySaveMode() || !deps.getUserId()) return false
    return !envelope || confirmedCloudHash !== computeFirebaseContentHash(envelope)
  }

  async function flushBeforeReturnToTitle(): Promise<boolean> {
    const coord = deps.getCoordinator()
    const cloudOnly = isCloudOnlySaveMode()
    if (!coord || coord.isSaveQuarantined()) return !cloudOnly
    deps.flushBeforeSave()
    const env = coord.saveNowIfWritable()
    if (!env) return !cloudOnly
    if (!cloudOnly) {
      void flushCloudCheckpoint(false, true, env)
      return true
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        flushCloudCheckpoint(false, true, env),
        new Promise<null>((resolve) => { timer = globalThis.setTimeout(() => resolve(null), 12_000) }),
      ])
      return result?.ok === true && (result.revision ?? 0) > 0 &&
        !coord.isSaveQuarantined() && !deps.isDisposed()
    } finally {
      if (timer !== undefined) globalThis.clearTimeout(timer)
    }
  }

  return { triggerCasQuarantine, flushCloudCheckpoint, handleSaveNow, flushBeforeReturnToTitle, hasUnconfirmedCloudSave }
}

export function performIncenseShrineInteraction(input: {
  readonly shrineId: string
  readonly snap: WorldCombatStateSnapshot | null | undefined
  readonly stopMove: () => void
  readonly performDailyKarma: () => { readonly ok: boolean; readonly reason?: string }
  readonly pushToast: (key: string, tone: 'success' | 'info' | 'warning') => void
  readonly onKarmaSucceeded: () => void
}): void {
  const shrine = getIncenseShrineById(input.shrineId)
  if (shrine && input.snap) {
    const dist = Math.hypot(shrine.position.x - input.snap.player.x, shrine.position.y - input.snap.player.y)
    if (dist > Math.max(185, shrine.interactRadiusPx + 20)) {
      input.pushToast('world.errors.moveCloserToInteract', 'warning')
      return
    }
  }
  input.stopMove()
  const res = input.performDailyKarma()
  if (res.ok) {
    input.onKarmaSucceeded()
    input.pushToast('kyNgo.incenseShrine.successToast', 'success')
  } else if (res.reason === 'daily_karma_cap_reached') {
    input.pushToast('kyNgo.incenseShrine.dailyCapToast', 'info')
  } else if (res.reason === 'fu_yuan_already_capped') {
    input.pushToast('kyNgo.incenseShrine.fuYuanCapToast', 'info')
  } else {
    input.pushToast('kyNgo.incenseShrine.unavailableToast', 'warning')
  }
}

const CHU_THIEN_FALLBACKS: Readonly<Record<string, string>> = {
  daily_online_chu_thien_cap_reached: 'Đã đạt giới hạn 4 giờ/ngày tọa thiền Chu Thiên trực tuyến.',
  missing_main_heart_method: 'Cần trang bị Chủ Tâm Pháp trước khi vận công Chu Thiên!',
  locked_in_combat: 'Đang giao chiến, không thể nhập định Chu Thiên!',
  player_not_alive: 'Nhân vật đang trọng thương, không thể nhập định Chu Thiên.',
  must_be_in_safe_zone: 'Chỉ có thể tọa thiền tại khu vực an toàn.',
}

export function resolveChuThienToggleToastKey(reason?: string): { readonly key: string; readonly tone: 'warning'; readonly fallbackText: string } {
  const map: Readonly<Record<string, string>> = {
    locked_in_combat: 'homestead.chuThienErrors.locked_in_combat',
    missing_main_heart_method: 'homestead.chuThienErrors.missing_main_heart_method',
    daily_online_chu_thien_cap_reached: 'homestead.chuThienErrors.daily_online_chu_thien_cap_reached',
    player_not_alive: 'homestead.chuThienErrors.player_not_alive',
  }
  const normalized = reason ?? 'must_be_in_safe_zone'
  return {
    key: map[normalized] ?? 'homestead.chuThienErrors.must_be_in_safe_zone',
    tone: 'warning',
    fallbackText: CHU_THIEN_FALLBACKS[normalized] ?? CHU_THIEN_FALLBACKS.must_be_in_safe_zone!,
  }
}

export async function bootWorldViewportSession(
  input: BootWorldSessionInput,
): Promise<BootWorldSessionResult> {
  if (
    !input.initialCreation &&
    !input.skipInitialCloudReconcile &&
    input.userId &&
    input.authMode &&
    input.authMode !== 'guest'
  ) {
    const reconcileRes = await reconcileAuthenticatedCloudSave({
      session: { mode: input.authMode, userId: input.userId },
    })
    if (input.isDisposed()) return { mounted: null, heroHairId: 'default', heroOutfitId: 'default' }
    if (
      isCloudOnlySaveMode() &&
      (reconcileRes.source === 'cloud_unavailable' || reconcileRes.source === 'cloud_payload_invalid')
    ) {
      input.onCloudBootUnavailable?.(reconcileRes.source)
      return { mounted: null, heroHairId: 'default', heroOutfitId: 'default' }
    }
  }
  if (input.isDisposed()) return { mounted: null, heroHairId: 'default', heroOutfitId: 'default' }
  const coordinator = new SessionCoordinator({
    storage: new LocalSaveRepository(resolveActiveSaveStorage(), resolveLocalSaveKey(input.userId, input.authMode)),
  })
  input.onCoordinatorReady(coordinator)

  const restoreResult = await createInitialCoordinatorRestore(input, coordinator)
  if (input.isDisposed()) return { mounted: null, heroHairId: 'default', heroOutfitId: 'default' }
  input.hudStore.setSaveQuarantined(coordinator.isSaveQuarantined())

  const { heroHairId, heroOutfitId } = resolveHeroLookFromPlayer(coordinator.getDetachedSlices().player)
  const initialSnapshot = coordinator.getSnapshot()
  input.hudStore.applySnapshot(initialSnapshot)
  input.onSnapshotProjected?.(initialSnapshot)
  input.controllers.syncAllProjections()
  input.hudStore.setOfflineReport(restoreResult.offlineReport)

  const zoneDef = coordinator.getResolvedWorldZone(initialSnapshot.zoneId) ?? getWorldZone(initialSnapshot.zoneId)
  const groundManifest = getZoneGroundManifest(initialSnapshot.zoneId) ?? getZoneGroundManifest(STARTER_ZONE_ID)
  if (!input.hostEl || !zoneDef || !groundManifest) {
    return { mounted: null, heroHairId, heroOutfitId }
  }

  let mountedRef: MountedPhaserHost | null = null
  const mounted = await mountPhaserHost({
    container: input.hostEl,
    coordinator,
    zoneDef,
    groundManifest,
    initialCollisionDebug: input.hudStore.collisionDebugVisible,
    initialWorldInputEnabled: !input.isOverlayBlockingWorld(),
    initialAudioPrefs: {
      enabled: input.authPrefs.enabled,
      masterVolume: input.authPrefs.masterVolume,
      musicVolume: input.authPrefs.musicVolume,
      ambientVolume: input.authPrefs.ambientVolume,
      sfxVolume: input.authPrefs.sfxVolume,
      uiVolume: input.authPrefs.uiVolume,
    },
    initialDofEnabled: input.authPrefs.dofEnabled,
    initialQualityProfile: input.authPrefs.qualityProfile,
    initialSeasonMode: input.authPrefs.seasonMode,
    initialEnvironmentMode: {
      timeOfDay: input.authPrefs.timeOfDayMode,
      weather: input.authPrefs.weatherMode,
    },
    initialControlScheme: input.authPrefs.controlScheme,
    initialWorldMode: input.hudStore.v3Contracts?.hudHeaderAndPools.worldMode ?? 'solo',
    translate: input.translate,
    onClickPortal: input.controllers.m3.handlePortalTrigger,
    onClickRelay: input.controllers.m3.handleRelayClick,
    onClickNpc: input.onClickNpc,
    onClickBoat: input.controllers.m3.handleBoatClick,
    onClickIslandSpot: input.controllers.homestead.handleWorldSpotClick,
    onClickResourceNode: input.onClickResourceNode,
    onClickEncounterSpot: resolveEncounterSpotClickHandler(input, () => mounted),
    onClickIncenseShrine: input.onClickIncenseShrine,
    onClickFishingDock: input.onClickFishingDock ?? input.controllers.homestead.handleFishingDockClick,
    onClickChoppableTree: input.onClickChoppableTree,
    onContextInteract: input.onContextInteract,
    onGuidingWindPulse: input.onGuidingWindPulse,
    onToggleAutoCombat: input.onToggleAutoCombat,
    onToggleMount: input.onToggleMount,
    onCycleTarget: input.onCycleTarget,
    onReady: () => !input.isDisposed() && input.hudStore.setPhaserReady(true),
    onLoadingProgress: (progress, stageKey) => !input.isDisposed() && input.hudStore.setLoadingProgress(progress, stageKey),
    onZoneTransitionChange: (transitioning, zoneId) => !input.isDisposed() && input.hudStore.setZoneTransition(transitioning, zoneId),
    onCommandRejected: input.onCommandRejected,
    onSnapshot: createSnapshotProjectionHandler(input, coordinator, () => mountedRef!),
  })
  mountedRef = mounted

  if (input.isDisposed()) {
    mounted.destroy()
    return { mounted: null, heroHairId, heroOutfitId }
  }
  input.onPhaserHostReady?.(mounted)
  if (import.meta.env.DEV) {
    input.controllers.kyNgo.installDebugBridge()
  }
  void input.controllers.kyNgo.pollSpawn()
  const savedBgmTrackId = (
    coordinator.exportV3UiContracts().sixArtsHomestead?.musicChessPavilion as
      | { readonly selectedBgmTrackId?: string | null }
      | undefined
  )?.selectedBgmTrackId ?? null
  if (savedBgmTrackId) mounted.setBgmOverride?.(savedBgmTrackId)
  mounted.setHeroHairId?.(heroHairId)
  mounted.setHeroOutfitId?.(heroOutfitId)
  const overlayBlocked = input.isOverlayBlockingWorld()
  mounted.setWorldInputEnabled(!overlayBlocked)
  mounted.setRenderThrottled?.(overlayBlocked)
  input.hudStore.setAudioMuted(!input.authPrefs.enabled)
  return { mounted, heroHairId, heroOutfitId }
}
