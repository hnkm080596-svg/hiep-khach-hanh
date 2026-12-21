// Deferred onCoveredSwap() transition director for Wuxia defeat respawn, boat ferry, relay, and portal travel.
// Prevents blank frames by mutating core zone/respawn state ONLY behind a 100% opaque curtain,
// while providing a zero-timer synchronous fast path for headless tests and prefers-reduced-motion.

import { computed, getCurrentScope, onScopeDispose, ref, watch } from 'vue'
import type { CurtainVisualMode } from '@/components/fx/WorldZoneTransitionCurtain.vue'
import type { CombatCommand } from '@/core/contracts/combat'
import type { ZoneId } from '@/core/foundation/ids'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import { BURN_CLOSE_MS, BURN_MIN_HOLD_MS, BURN_OPEN_MS, type BurnAwayPhase } from '@/ui/transitions/burnAwayCurtain'
import { CLOUD_BLOSSOM_CLOSE_MS, CLOUD_BLOSSOM_MIN_HOLD_MS, CLOUD_BLOSSOM_OPEN_MS } from '@/ui/transitions/peachBlossomStorm'

type WorldHudStore = ReturnType<typeof useWorldHudStore>
type HeroArrivalReformKind = 'respawn' | 'home' | 'relay'

export interface CurtainRunOptions {
  readonly mode: CurtainVisualMode
  readonly targetZoneId?: string | null
  readonly subtitleKey?: string
  readonly onCoveredSwap: () => void
  readonly onOpeningStart?: () => void
  readonly onComplete?: () => void
}

export interface UseWorldTransitionDirectorDeps {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly dispatchWorldCommand: (cmd: CombatCommand) => void
  readonly isOverlayBlockingWorld?: () => boolean
  readonly onAfterWorldCommit?: () => void
}

export const DISINTEGRATE_PRE_CURTAIN_MS = 1150
export const DEPARTURE_SEAL_PRE_CURTAIN_MS = 650
const ZONE_READY_SAFETY_TIMEOUT_MS = 6000
const BOOT_REFORM_DELAY_MS = 180

const nowPerfMs = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
const isAnimatedHostReady = (host: MountedPhaserHost | null): boolean =>
  Boolean(host && !prefersReducedMotion() && typeof host.playHeroArrivalReform === 'function')

function syncHostWorldInput(host: MountedPhaserHost | null, isOverlayBlockingWorld?: () => boolean): void {
  if (typeof host?.setWorldInputEnabled === 'function') {
    host.setWorldInputEnabled(!(isOverlayBlockingWorld ? isOverlayBlockingWorld() : false))
  }
}

function isExplicitTravelLocked(
  preCurtain: boolean,
  curtainActive: boolean,
  curtainPhase: BurnAwayPhase,
  respawning: boolean,
): boolean {
  return preCurtain || (curtainActive ? curtainPhase !== 'opening' : respawning)
}

function isHeroLowerScreenForDock(visible: boolean, host: MountedPhaserHost | null): boolean {
  if (!visible) return false
  const ny = typeof host?.getHeroScreenYNormalized === 'function' ? host.getHeroScreenYNormalized() : null
  return ny !== null && ny > 0.66
}

function clearOptionalTimers(ids: ReadonlyArray<ReturnType<typeof globalThis.setTimeout> | undefined>): void {
  for (const id of ids) {
    if (id !== undefined) globalThis.clearTimeout(id)
  }
}

function resolveRelayDestZone(coord: SessionCoordinator, relayId: string): ZoneId | null {
  return coord.listResolvedTravelZones().find((z) => z.relayStations.some((r) => r.id === relayId))?.id ?? null
}

function resolvePortalDestZone(coord: SessionCoordinator, portalId: string): ZoneId | null {
  return coord.getResolvedWorldZone(coord.getSnapshot().zoneId)?.portals.find((p) => p.id === portalId)?.targetZoneId ?? null
}

export function useWorldTransitionDirector(deps: UseWorldTransitionDirectorDeps) {
  const curtainActive = ref(false)
  const curtainMode = ref<CurtainVisualMode>('cloud-blossom')
  const curtainPhase = ref<BurnAwayPhase>('idle')
  const curtainPhaseStartedAtMs = ref(0)
  const curtainPhaseDurationMs = ref(CLOUD_BLOSSOM_CLOSE_MS)
  const curtainKey = ref(0)
  const curtainTargetZoneId = ref<string | null>(null)
  const curtainSubtitleKey = ref<string>('world.transition.travelingLabel')
  const isRespawningTransition = ref(false)
  const preCurtainActive = ref(false)

  const isTransitioning = computed(() => curtainActive.value || isRespawningTransition.value || preCurtainActive.value)
  const isDefeatDockVisible = computed(() => !deps.hudStore.playerAlive && !isRespawningTransition.value)
  const isDefeatDockTopDocked = computed(() => {
    void deps.hudStore.simTickCount
    return isHeroLowerScreenForDock(isDefeatDockVisible.value, deps.getPhaserHost())
  })

  let preCurtainTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let swapTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let minHoldTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let safetyTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let openTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let bootReformTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let awaitingCrossZone = false, sawZoneTransitionStart = false, minHoldElapsed = false
  let targetZoneReady = false, undirectedZoneCover = false, bootArrivalFired = false
  let pendingCoveredCommit: (() => void) | undefined
  let pendingOpeningCb: (() => void) | undefined
  let pendingCompleteCb: (() => void) | undefined

  function flushPendingCommitOnSaveOrUnload(): void {
    const commit = pendingCoveredCommit
    pendingCoveredCommit = undefined
    commit?.()
  }

  function settleOpeningCurtainIfActive(): void {
    if (curtainActive.value && curtainPhase.value === 'opening') finishCurtain()
  }

  function clearCurtainTimers(): void {
    clearOptionalTimers([preCurtainTimer, swapTimer, minHoldTimer, safetyTimer, openTimer])
    preCurtainTimer = swapTimer = minHoldTimer = safetyTimer = openTimer = undefined
    awaitingCrossZone = sawZoneTransitionStart = minHoldElapsed = targetZoneReady = false
  }

  function finishCurtain(): void {
    clearCurtainTimers()
    curtainActive.value = false; curtainPhase.value = 'idle'
    undirectedZoneCover = false; preCurtainActive.value = false; isRespawningTransition.value = false
    pendingCoveredCommit = undefined; pendingOpeningCb = undefined
    deps.getCoordinator()?.combatRuntime?.armTravelDepartureProtection?.(0)
    const host = deps.getPhaserHost()
    host?.setHeroTransitionHidden?.(false)
    syncHostWorldInput(host, deps.isOverlayBlockingWorld)
    const done = pendingCompleteCb; pendingCompleteCb = undefined; done?.()
  }

  function beginCurtainOpening(): void {
    if (!curtainActive.value) return
    clearOptionalTimers([safetyTimer]); safetyTimer = undefined
    const openMs = curtainMode.value === 'burn' ? BURN_OPEN_MS : CLOUD_BLOSSOM_OPEN_MS
    curtainPhase.value = 'opening'; curtainPhaseStartedAtMs.value = nowPerfMs(); curtainPhaseDurationMs.value = openMs
    const host = deps.getPhaserHost()
    host?.setHeroTransitionHidden?.(false)
    syncHostWorldInput(host, deps.isOverlayBlockingWorld)
    const onOpen = pendingOpeningCb; pendingOpeningCb = undefined; onOpen?.()
    openTimer = globalThis.setTimeout(finishCurtain, openMs)
  }

  const tryAdvanceToOpening = (): void => {
    if (curtainPhase.value === 'covered' && minHoldElapsed && targetZoneReady && !deps.hudStore.zoneTransitioning) {
      beginCurtainOpening()
    }
  }

  function completeCurtainCovered(opts: CurtainRunOptions): void {
    swapTimer = undefined
    if (!curtainActive.value) return
    const holdMs = opts.mode === 'burn' ? BURN_MIN_HOLD_MS : CLOUD_BLOSSOM_MIN_HOLD_MS
    curtainPhase.value = 'covered'; curtainPhaseStartedAtMs.value = nowPerfMs(); curtainPhaseDurationMs.value = holdMs
    const host = deps.getPhaserHost()
    if (typeof host?.setHeroTransitionHidden === 'function') host.setHeroTransitionHidden(true)
    const beforeZoneId = deps.getCoordinator()?.getSnapshot().zoneId ?? deps.hudStore.currentZoneId
    flushPendingCommitOnSaveOrUnload()
    const afterZoneId = deps.getCoordinator()?.getSnapshot().zoneId ?? deps.hudStore.currentZoneId
    awaitingCrossZone = afterZoneId !== beforeZoneId || deps.hudStore.zoneTransitioning
    sawZoneTransitionStart = deps.hudStore.zoneTransitioning
    minHoldElapsed = false; targetZoneReady = !awaitingCrossZone
    pendingOpeningCb = opts.onOpeningStart; pendingCompleteCb = opts.onComplete
    minHoldTimer = globalThis.setTimeout(() => { minHoldTimer = undefined; minHoldElapsed = true; tryAdvanceToOpening() }, holdMs)
    if (!targetZoneReady) {
      safetyTimer = globalThis.setTimeout(() => { safetyTimer = undefined; targetZoneReady = true; tryAdvanceToOpening() }, ZONE_READY_SAFETY_TIMEOUT_MS)
    }
  }

  function startCurtainInternal(opts: CurtainRunOptions, preservePendingCommit: boolean): void {
    const host = deps.getPhaserHost()
    if (!isAnimatedHostReady(host)) {
      if (preservePendingCommit) flushPendingCommitOnSaveOrUnload()
      else opts.onCoveredSwap()
      opts.onOpeningStart?.(); opts.onComplete?.(); return
    }
    clearCurtainTimers(); undirectedZoneCover = false
    if (!preservePendingCommit) pendingCoveredCommit = opts.onCoveredSwap
    const closeMs = opts.mode === 'burn' ? BURN_CLOSE_MS : CLOUD_BLOSSOM_CLOSE_MS
    curtainKey.value += 1; curtainMode.value = opts.mode
    curtainTargetZoneId.value = opts.targetZoneId ?? deps.hudStore.currentZoneId
    curtainSubtitleKey.value = opts.subtitleKey ?? 'world.transition.travelingLabel'
    curtainPhase.value = 'closing'; curtainPhaseStartedAtMs.value = nowPerfMs(); curtainPhaseDurationMs.value = closeMs
    curtainActive.value = true
    host?.setWorldInputEnabled(false)
    swapTimer = globalThis.setTimeout(() => completeCurtainCovered(opts), closeMs)
  }

  function startCurtain(opts: CurtainRunOptions): void {
    startCurtainInternal(opts, false)
  }

  function runWithPreCurtain(preMs: number, playPreVfx: () => void, curtainOpts: CurtainRunOptions): void {
    clearCurtainTimers(); pendingCoveredCommit = curtainOpts.onCoveredSwap; preCurtainActive.value = true
    deps.getPhaserHost()?.setWorldInputEnabled(false); playPreVfx()
    preCurtainTimer = globalThis.setTimeout(() => {
      preCurtainTimer = undefined; preCurtainActive.value = false; startCurtainInternal(curtainOpts, true)
    }, preMs)
  }

  function commitRespawnAction(_targetZoneId?: ZoneId): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    const res = coord.respawnPlayer(DU_TIEN_DAO_ZONE_ID)
    if (!res.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${res.reason ?? 'blocked'}`); return }
    deps.hudStore.applySnapshot(coord.getSnapshot()); deps.onAfterWorldCommit?.()
  }

  function triggerDefeatRespawn(_targetZoneId?: ZoneId): void {
    if (isTransitioning.value || !deps.getCoordinator()) return
    const homeZoneId: ZoneId = DU_TIEN_DAO_ZONE_ID
    const arrivalKind: HeroArrivalReformKind = 'home'
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    const host = deps.getPhaserHost()
    if (!isAnimatedHostReady(host)) {
      commitRespawnAction(homeZoneId)
      if (typeof host?.playHeroArrivalReform === 'function') host.playHeroArrivalReform(arrivalKind)
      return
    }
    isRespawningTransition.value = true
    runWithPreCurtain(DISINTEGRATE_PRE_CURTAIN_MS, () => host?.playHeroDisintegrate(), {
      mode: 'burn',
      targetZoneId: homeZoneId,
      subtitleKey: 'world.transition.returningHomeLabel',
      onCoveredSwap: () => commitRespawnAction(homeZoneId),
      onOpeningStart: () => deps.getPhaserHost()?.playHeroArrivalReform(arrivalKind),
    })
  }

  function runSealedCloudTravel(destZoneId: ZoneId, commitFn: () => void): void {
    const host = deps.getPhaserHost()
    if (!isAnimatedHostReady(host)) { commitFn(); return }
    deps.hudStore.setRelayModalOpen(false); deps.hudStore.setActiveNpcDialog(null); deps.hudStore.setTravelToastKey(null)
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    const isHome = destZoneId === DU_TIEN_DAO_ZONE_ID
    runWithPreCurtain(DEPARTURE_SEAL_PRE_CURTAIN_MS, () => host?.playHeroDepartureSeal(), {
      mode: 'cloud-blossom',
      targetZoneId: destZoneId,
      subtitleKey: isHome ? 'world.transition.returningHomeLabel' : 'world.transition.travelingLabel',
      onCoveredSwap: commitFn,
      onOpeningStart: () => deps.getPhaserHost()?.playHeroArrivalReform(isHome ? 'home' : 'relay'),
    })
  }

  function requestBoatTravel(zoneId: ZoneId, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canTeleportViaBoat(zoneId)
    if (!check.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${check.reason ?? 'blocked'}`); return }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    runSealedCloudTravel(zoneId, commitFn)
  }

  function requestDirectZoneTravel(zoneId: ZoneId, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canTeleportToZone(zoneId)
    if (!check.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${check.reason ?? 'blocked'}`); return }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    runSealedCloudTravel(zoneId, commitFn)
  }

  function requestRelayTravel(relayId: string, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canFastTravelRelay(relayId)
    if (!check.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${check.reason ?? 'blocked'}`); return }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    runSealedCloudTravel(check.destinationZoneId ?? resolveRelayDestZone(coord, relayId) ?? deps.hudStore.currentZoneId, commitFn)
  }

  function requestPortalTravel(portalId: string, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canTraversePortal(portalId)
    if (!check.ok) {
      deps.hudStore.setTravelToastKey(
        check.reason === 'out_of_portal_range' ? 'world.errors.moveCloserToInteract' : `relay.errors.${check.reason ?? 'blocked'}`,
      )
      return
    }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    if (!isAnimatedHostReady(deps.getPhaserHost())) { commitFn(); return }
    startCurtain({
      mode: 'cloud-blossom',
      targetZoneId: check.destinationZoneId ?? resolvePortalDestZone(coord, portalId) ?? deps.hudStore.currentZoneId,
      subtitleKey: 'world.transition.travelingLabel',
      onCoveredSwap: commitFn,
      onOpeningStart: () => deps.getPhaserHost()?.playHeroArrivalReform('relay'),
    })
  }

  const stopZoneWatch = watch(() => deps.hudStore.zoneTransitioning, (transitioning) => {
    if (curtainActive.value && !undirectedZoneCover) {
      if (transitioning) { awaitingCrossZone = true; sawZoneTransitionStart = true; targetZoneReady = false; return }
      if (curtainPhase.value === 'covered' && awaitingCrossZone && sawZoneTransitionStart) { targetZoneReady = true; tryAdvanceToOpening() }
      return
    }
    if (transitioning && !preCurtainActive.value && isAnimatedHostReady(deps.getPhaserHost())) {
      undirectedZoneCover = true; curtainKey.value += 1; curtainMode.value = 'cloud-blossom'
      curtainTargetZoneId.value = deps.hudStore.transitionTargetZoneId ?? deps.hudStore.currentZoneId
      curtainSubtitleKey.value = 'world.transition.travelingLabel'
      curtainPhase.value = 'covered'; curtainPhaseStartedAtMs.value = nowPerfMs()
      curtainPhaseDurationMs.value = CLOUD_BLOSSOM_MIN_HOLD_MS; curtainActive.value = true
    } else if (!transitioning && undirectedZoneCover) {
      undirectedZoneCover = false; beginCurtainOpening()
    }
  }, { flush: 'sync' })

  const stopBootWatch = watch(() => deps.hudStore.phaserReady, (ready) => {
    if (!ready || bootArrivalFired) return
    bootArrivalFired = true
    const host = deps.getPhaserHost()
    if (typeof host?.playHeroArrivalReform !== 'function') return
    if (prefersReducedMotion()) { host.playHeroArrivalReform('home'); return }
    if (bootReformTimer !== undefined) globalThis.clearTimeout(bootReformTimer)
    bootReformTimer = globalThis.setTimeout(() => { bootReformTimer = undefined; deps.getPhaserHost()?.playHeroArrivalReform('home') }, BOOT_REFORM_DELAY_MS)
  }, { immediate: true, flush: 'sync' })

  function dispose(): void {
    clearCurtainTimers()
    pendingCoveredCommit = undefined; pendingOpeningCb = undefined; pendingCompleteCb = undefined
    if (bootReformTimer !== undefined) { globalThis.clearTimeout(bootReformTimer); bootReformTimer = undefined }
    stopZoneWatch(); stopBootWatch()
    curtainActive.value = false; curtainPhase.value = 'idle'
    isRespawningTransition.value = false; preCurtainActive.value = false; undirectedZoneCover = false
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return {
    curtainActive, curtainMode, curtainPhase, curtainPhaseStartedAtMs, curtainPhaseDurationMs,
    curtainKey, curtainTargetZoneId, curtainSubtitleKey, isRespawningTransition, isTransitioning,
    isDefeatDockVisible, isDefeatDockTopDocked, startCurtain, triggerDefeatRespawn,
    requestBoatTravel, requestDirectZoneTravel, requestRelayTravel, requestPortalTravel, flushPendingCommitOnSaveOrUnload, dispose,
  }
}

export type WorldTransitionDirector = ReturnType<typeof useWorldTransitionDirector>
