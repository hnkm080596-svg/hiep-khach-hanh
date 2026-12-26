// Unified "Trang Chu Hoa Diep" (Butterfly Dream) Wuxia in-game transition director for portals,
// relay horse, river boat, direct zone travel, dungeons, homestead, and defeat respawn.
// Freezes live world, peels true-color standing hero pixels into a black void with a wandering Spirit Butterfly,
// holds until destination zone finishes 100% loading, then crystallizes monochrome -> reforms hero -> bursts color & audio.

import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { CurtainVisualMode } from '@/components/fx/WorldZoneTransitionCurtain.vue'
import type { CombatCommand } from '@/core/contracts/combat'
import type { ZoneId } from '@/core/foundation/ids'
import { DU_TIEN_DAO_ZONE_ID } from '@/core/homestead/DuTienDaoIslandCatalog'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { Ws3dTransitionSweepUniforms } from '@/game/ws3d/ws3dPostPipeline'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import { BURN_CLOSE_MS, BURN_MIN_HOLD_MS, BURN_OPEN_MS, type BurnAwayPhase } from '@/ui/transitions/burnAwayCurtain'
import {
  BUTTERFLY_DREAM_CLOSE_MS, BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS, BUTTERFLY_DREAM_H,
  BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS, BUTTERFLY_DREAM_MIN_HOLD_MS, BUTTERFLY_DREAM_OPEN_MS,
  BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS, BUTTERFLY_DREAM_REFORM_PROGRESS, BUTTERFLY_DREAM_W, type CapturedTransitionScene,
} from '@/ui/transitions/butterflyDreamTransition'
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

const ZONE_READY_SAFETY_TIMEOUT_MS = 30_000
const BOOT_REFORM_DELAY_MS = 180

const nowPerfMs = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
const isAnimatedHostReady = (host: MountedPhaserHost | null): boolean =>
  Boolean(host && !prefersReducedMotion() && typeof host.playHeroArrivalReform === 'function')

function resolveCloseMs(mode: CurtainVisualMode): number {
  if (mode === 'butterfly-dream') return BUTTERFLY_DREAM_CLOSE_MS
  return mode === 'burn' ? BURN_CLOSE_MS : CLOUD_BLOSSOM_CLOSE_MS
}

function resolveHoldMs(mode: CurtainVisualMode): number {
  if (mode === 'butterfly-dream') return BUTTERFLY_DREAM_MIN_HOLD_MS
  return mode === 'burn' ? BURN_MIN_HOLD_MS : CLOUD_BLOSSOM_MIN_HOLD_MS
}

function resolveOpenMs(mode: CurtainVisualMode): number {
  if (mode === 'butterfly-dream') return BUTTERFLY_DREAM_OPEN_MS
  return mode === 'burn' ? BURN_OPEN_MS : CLOUD_BLOSSOM_OPEN_MS
}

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

function isSweepStillClosing(
  mode: CurtainVisualMode,
  waitedMs: number,
  peeling: boolean,
  sawLive: boolean,
  sweep: Ws3dTransitionSweepUniforms | null,
): boolean {
  if (mode !== 'butterfly-dream' || waitedMs >= 2400) return false
  return peeling || (sawLive && (sweep?.irisNorm01 ?? 0) > 0.025)
}

function isSweepStillOpening(
  waitedMs: number,
  sawLive: boolean,
  sweep: Ws3dTransitionSweepUniforms | null,
): boolean {
  if (!sawLive || waitedMs >= 2000) return false
  return (sweep?.irisNorm01 ?? 1) < 0.985 || (sweep?.blackFade01 ?? 0) > 0.02
}

export function useWorldTransitionDirector(deps: UseWorldTransitionDirectorDeps) {
  const curtainActive = ref(false)
  const curtainMode = ref<CurtainVisualMode>('butterfly-dream')
  const curtainPhase = ref<BurnAwayPhase>('idle')
  const curtainPhaseStartedAtMs = ref(0)
  const curtainPhaseDurationMs = ref(BUTTERFLY_DREAM_CLOSE_MS)
  const curtainKey = ref(0)
  const curtainTargetZoneId = ref<string | null>(null)
  const curtainSubtitleKey = ref<string>('world.transition.travelingLabel')
  const sourceScene = shallowRef<CapturedTransitionScene | null>(null)
  const destScene = shallowRef<CapturedTransitionScene | null>(null)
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
  let disintegrateTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let commitDelayTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let postLoadGlideTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let reformTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let openTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let bootReformTimer: ReturnType<typeof globalThis.setTimeout> | undefined
  let awaitingCrossZone = false, sawZoneTransitionStart = false, minHoldElapsed = false
  let targetZoneReady = false, undirectedZoneCover = false, bootArrivalFired = false
  let sawLiveSweepInPhase = false
  let lastLiveSweep: Ws3dTransitionSweepUniforms | null = null
  let pendingCoveredCommit: (() => void) | undefined
  let pendingOpeningCb: (() => void) | undefined
  let pendingCompleteCb: (() => void) | undefined

  function handleCurtainAudioOpenness(openness01: number): void {
    deps.getPhaserHost()?.setTransitionAudioOpenness?.(openness01)
  }

  function handleCurtainGpuSweep(sweep: Ws3dTransitionSweepUniforms | null): void {
    if (sweep) { sawLiveSweepInPhase = true; lastLiveSweep = sweep }
    deps.getPhaserHost()?.setTransitionSweep?.(sweep)
  }

  function flushPendingCommitOnSaveOrUnload(): void {
    const commit = pendingCoveredCommit
    pendingCoveredCommit = undefined
    commit?.()
  }

  function settleOpeningCurtainIfActive(): void {
    if (curtainActive.value && curtainPhase.value === 'opening') finishCurtain()
  }

  function clearCurtainTimers(): void {
    clearOptionalTimers([preCurtainTimer, disintegrateTimer, swapTimer, commitDelayTimer, minHoldTimer, safetyTimer, postLoadGlideTimer, reformTimer, openTimer, bootReformTimer])
    preCurtainTimer = disintegrateTimer = swapTimer = commitDelayTimer = minHoldTimer = safetyTimer = postLoadGlideTimer = reformTimer = openTimer = bootReformTimer = undefined
    awaitingCrossZone = sawZoneTransitionStart = minHoldElapsed = targetZoneReady = sawLiveSweepInPhase = false
    lastLiveSweep = null
  }

  function syncButterflyCombatAndPeers(
    phase: 'butterfly_arriving' | 'reforming' | 'active',
    graceSec = 1.5,
  ): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    if (phase === 'active') coord.combatRuntime?.setSpiritButterflyTransitionState?.(false, graceSec)
    else coord.combatRuntime?.setSpiritButterflyTransitionState?.(true)
    coord.performM7Action?.({ kind: 'sync_peer_transition', phase })
    if (deps.hudStore.m7Snapshot && typeof coord.getM7Snapshot === 'function') {
      deps.hudStore.syncM7State(coord.getM7Snapshot())
    }
  }

  function restoreLiveWorldAfterTransition(host: MountedPhaserHost | null): void {
    host?.setTransitionSweep?.(null)
    host?.setTransitionFrozen?.(false)
    host?.setTransitionAudioOpenness?.(1)
    host?.setHeroTransitionHidden?.(false)
    sourceScene.value = null
    destScene.value = null
  }

  function finishCurtain(): void {
    clearCurtainTimers()
    curtainActive.value = false; curtainPhase.value = 'idle'
    undirectedZoneCover = false; preCurtainActive.value = false; isRespawningTransition.value = false
    pendingCoveredCommit = undefined; pendingOpeningCb = undefined
    syncButterflyCombatAndPeers('active', 1.5)
    const host = deps.getPhaserHost()
    restoreLiveWorldAfterTransition(host)
    syncHostWorldInput(host, deps.isOverlayBlockingWorld)
    const done = pendingCompleteCb; pendingCompleteCb = undefined; done?.()
  }

  function fireOrDeferOpeningReform(onOpen: (() => void) | undefined, openMs: number, waitedMs: number): void {
    reformTimer = undefined
    if (!curtainActive.value) return
    if (isSweepStillOpening(waitedMs, sawLiveSweepInPhase, lastLiveSweep)) {
      reformTimer = globalThis.setTimeout(() => fireOrDeferOpeningReform(onOpen, openMs, waitedMs + 50), 50)
      return
    }
    syncButterflyCombatAndPeers('reforming')
    onOpen?.()
    if (waitedMs > 0) {
      if (openTimer !== undefined) globalThis.clearTimeout(openTimer)
      openTimer = globalThis.setTimeout(finishCurtain, Math.max(200, openMs - Math.round(openMs * BUTTERFLY_DREAM_REFORM_PROGRESS)))
    }
  }

  function beginCurtainOpening(): void {
    if (!curtainActive.value) return
    clearOptionalTimers([safetyTimer, postLoadGlideTimer, reformTimer]); safetyTimer = postLoadGlideTimer = reformTimer = undefined
    sawLiveSweepInPhase = false; lastLiveSweep = null
    const host = deps.getPhaserHost()
    const openMs = resolveOpenMs(curtainMode.value)
    if (curtainMode.value === 'butterfly-dream') {
      const dst = host?.getHeroChestNormalized?.() ?? { nx: 0.5, ny: 0.54 }
      destScene.value = { width: BUTTERFLY_DREAM_W, height: BUTTERFLY_DREAM_H, heroNx: dst.nx, heroNy: dst.ny }
      host?.setTransitionFrozen?.(true)
      host?.setHeroTransitionHidden?.(true)
      host?.setTransitionSweep?.({ centerNx: dst.nx, centerNy: dst.ny, irisNorm01: 0, blackFade01: 1, timeSec: 0 })
      const onOpen = pendingOpeningCb; pendingOpeningCb = undefined
      reformTimer = globalThis.setTimeout(() => fireOrDeferOpeningReform(onOpen, openMs, 0), Math.round(openMs * BUTTERFLY_DREAM_REFORM_PROGRESS))
    } else {
      host?.setTransitionFrozen?.(false)
      host?.setHeroTransitionHidden?.(false)
      syncHostWorldInput(host, deps.isOverlayBlockingWorld)
      const onOpen = pendingOpeningCb; pendingOpeningCb = undefined; onOpen?.()
    }
    curtainPhase.value = 'opening'; curtainPhaseStartedAtMs.value = nowPerfMs(); curtainPhaseDurationMs.value = openMs
    openTimer = globalThis.setTimeout(finishCurtain, openMs)
  }

  const tryAdvanceToOpening = (): void => {
    if (curtainPhase.value !== 'covered' || !minHoldElapsed || !targetZoneReady || deps.hudStore.zoneTransitioning) return
    if (curtainMode.value === 'butterfly-dream') {
      if (postLoadGlideTimer === undefined) {
        postLoadGlideTimer = globalThis.setTimeout(() => { postLoadGlideTimer = undefined; beginCurtainOpening() }, BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS)
      }
      return
    }
    beginCurtainOpening()
  }

  function runCoveredZoneCommit(): void {
    commitDelayTimer = undefined
    if (!curtainActive.value) return
    const host = deps.getPhaserHost()
    const beforeZoneId = deps.getCoordinator()?.getSnapshot().zoneId ?? deps.hudStore.currentZoneId
    flushPendingCommitOnSaveOrUnload()
    if (curtainMode.value === 'butterfly-dream') syncButterflyCombatAndPeers('butterfly_arriving')
    host?.notifyWorldZoneMutated?.()
    const afterZoneId = deps.getCoordinator()?.getSnapshot().zoneId ?? deps.hudStore.currentZoneId
    awaitingCrossZone = afterZoneId !== beforeZoneId || deps.hudStore.zoneTransitioning
    sawZoneTransitionStart = deps.hudStore.zoneTransitioning
    targetZoneReady = !awaitingCrossZone
    if (!targetZoneReady && safetyTimer === undefined) {
      safetyTimer = globalThis.setTimeout(() => { safetyTimer = undefined; targetZoneReady = true; tryAdvanceToOpening() }, ZONE_READY_SAFETY_TIMEOUT_MS)
    }
    tryAdvanceToOpening()
  }

  function completeCurtainCovered(opts: CurtainRunOptions, waitedPeelMs = 0): void {
    swapTimer = undefined
    if (!curtainActive.value) return
    if (isSweepStillClosing(opts.mode, waitedPeelMs, Boolean(deps.getPhaserHost()?.isHeroDissolvePeeling?.()), sawLiveSweepInPhase, lastLiveSweep)) {
      swapTimer = globalThis.setTimeout(() => completeCurtainCovered(opts, waitedPeelMs + 50), 50)
      return
    }
    sawLiveSweepInPhase = false; lastLiveSweep = null
    const holdMs = resolveHoldMs(opts.mode)
    curtainPhase.value = 'covered'; curtainPhaseStartedAtMs.value = nowPerfMs(); curtainPhaseDurationMs.value = holdMs
    const host = deps.getPhaserHost()
    host?.setTransitionSweep?.(null)
    host?.setHeroTransitionHidden?.(true)
    if (opts.mode === 'butterfly-dream') host?.setTransitionAudioOpenness?.(0)
    minHoldElapsed = false; targetZoneReady = false; awaitingCrossZone = true
    pendingOpeningCb = opts.onOpeningStart; pendingCompleteCb = opts.onComplete
    minHoldTimer = globalThis.setTimeout(() => { minHoldTimer = undefined; minHoldElapsed = true; tryAdvanceToOpening() }, holdMs)
    if (opts.mode === 'butterfly-dream') {
      commitDelayTimer = globalThis.setTimeout(runCoveredZoneCommit, BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS)
      return
    }
    runCoveredZoneCommit()
  }

  function startCurtainInternal(opts: CurtainRunOptions, preservePendingCommit: boolean): void {
    const host = deps.getPhaserHost()
    if (!isAnimatedHostReady(host)) {
      if (preservePendingCommit) flushPendingCommitOnSaveOrUnload()
      else opts.onCoveredSwap()
      syncButterflyCombatAndPeers('active', 1.5)
      opts.onOpeningStart?.(); opts.onComplete?.()
      return
    }
    clearCurtainTimers(); undirectedZoneCover = false
    if (!preservePendingCommit) pendingCoveredCommit = opts.onCoveredSwap
    const closeMs = resolveCloseMs(opts.mode)
    if (opts.mode === 'butterfly-dream') {
      syncButterflyCombatAndPeers('butterfly_arriving')
      const chest = host?.getHeroChestNormalized?.() ?? { nx: 0.5, ny: 0.54 }
      sourceScene.value = { width: BUTTERFLY_DREAM_W, height: BUTTERFLY_DREAM_H, heroNx: chest.nx, heroNy: chest.ny }
      destScene.value = null
      host?.setHeroTransitionHidden?.(false)
      host?.setTransitionFrozen?.(true)
      const triggerPeel = (): void => {
        disintegrateTimer = undefined
        const liveHost = deps.getPhaserHost()
        if (typeof liveHost?.playPeacefulHeroDisintegrate === 'function') liveHost.playPeacefulHeroDisintegrate()
        else liveHost?.playHeroDisintegrate?.()
      }
      if (BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS <= 0) triggerPeel()
      else disintegrateTimer = globalThis.setTimeout(triggerPeel, BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS)
      host?.setTransitionSweep?.({ centerNx: chest.nx, centerNy: chest.ny, irisNorm01: 1, blackFade01: 0, timeSec: 0 })
    }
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
      host?.playHeroArrivalReform?.(arrivalKind)
      return
    }
    isRespawningTransition.value = true
    startCurtain({
      mode: 'butterfly-dream',
      targetZoneId: homeZoneId,
      subtitleKey: 'world.transition.returningHomeLabel',
      onCoveredSwap: () => commitRespawnAction(homeZoneId),
      onOpeningStart: () => deps.getPhaserHost()?.playHeroArrivalReform(arrivalKind),
    })
  }

  function runUnifiedButterflyTravel(destZoneId: ZoneId, commitFn: () => void, closeOverlays = true): void {
    const host = deps.getPhaserHost()
    if (!isAnimatedHostReady(host)) { commitFn(); return }
    if (closeOverlays) {
      deps.hudStore.setRelayModalOpen(false)
      deps.hudStore.setActiveNpcDialog(null)
      deps.hudStore.setTravelToastKey(null)
      deps.hudStore.setActiveM2Drawer?.(null)
      deps.hudStore.setActiveIslandStationSpotId?.(null)
    }
    deps.dispatchWorldCommand({ kind: 'stop_move' })
    const isHome = destZoneId === DU_TIEN_DAO_ZONE_ID
    startCurtain({
      mode: 'butterfly-dream',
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
    runUnifiedButterflyTravel(zoneId, commitFn)
  }

  function requestDirectZoneTravel(zoneId: ZoneId, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canTeleportToZone(zoneId)
    if (!check.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${check.reason ?? 'blocked'}`); return }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    runUnifiedButterflyTravel(zoneId, commitFn)
  }

  function requestRelayTravel(relayId: string, commitFn: () => void): void {
    const coord = deps.getCoordinator()
    if (isExplicitTravelLocked(preCurtainActive.value, curtainActive.value, curtainPhase.value, isRespawningTransition.value) || !coord) return
    const check = coord.canFastTravelRelay(relayId)
    if (!check.ok) { deps.hudStore.setTravelToastKey(`relay.errors.${check.reason ?? 'blocked'}`); return }
    coord.combatRuntime?.armTravelDepartureProtection?.(2.5)
    settleOpeningCurtainIfActive()
    runUnifiedButterflyTravel(check.destinationZoneId ?? resolveRelayDestZone(coord, relayId) ?? deps.hudStore.currentZoneId, commitFn)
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
    runUnifiedButterflyTravel(
      check.destinationZoneId ?? resolvePortalDestZone(coord, portalId) ?? deps.hudStore.currentZoneId,
      commitFn,
      false,
    )
  }

  const stopZoneWatch = watch(() => deps.hudStore.zoneTransitioning, (transitioning) => {
    if (curtainActive.value && !undirectedZoneCover) {
      if (transitioning) { awaitingCrossZone = true; sawZoneTransitionStart = true; targetZoneReady = false; return }
      if (curtainPhase.value === 'covered' && awaitingCrossZone && sawZoneTransitionStart) { targetZoneReady = true; tryAdvanceToOpening() }
      return
    }
    const host = deps.getPhaserHost()
    if (transitioning && !preCurtainActive.value && isAnimatedHostReady(host)) {
      undirectedZoneCover = true; curtainKey.value += 1; curtainMode.value = 'butterfly-dream'
      sourceScene.value = null; destScene.value = null
      syncButterflyCombatAndPeers('butterfly_arriving')
      host?.setTransitionFrozen?.(true); host?.setTransitionAudioOpenness?.(0)
      curtainTargetZoneId.value = deps.hudStore.transitionTargetZoneId ?? deps.hudStore.currentZoneId
      curtainSubtitleKey.value = 'world.transition.travelingLabel'
      curtainPhase.value = 'covered'; curtainPhaseStartedAtMs.value = nowPerfMs()
      curtainPhaseDurationMs.value = BUTTERFLY_DREAM_MIN_HOLD_MS; curtainActive.value = true
    } else if (!transitioning && undirectedZoneCover) {
      undirectedZoneCover = false; beginCurtainOpening()
    }
  }, { flush: 'sync' })

  const stopBootWatch = watch(() => deps.hudStore.phaserReady, (ready) => {
    if (!ready || bootArrivalFired) return
    bootArrivalFired = true
    if (prefersReducedMotion()) { deps.getPhaserHost()?.playHeroArrivalReform?.('home'); return }
    if (bootReformTimer !== undefined) globalThis.clearTimeout(bootReformTimer)
    bootReformTimer = globalThis.setTimeout(() => { bootReformTimer = undefined; deps.getPhaserHost()?.playHeroArrivalReform?.('home') }, BOOT_REFORM_DELAY_MS)
  }, { immediate: true, flush: 'sync' })

  function dispose(): void {
    clearCurtainTimers()
    pendingCoveredCommit = undefined; pendingOpeningCb = undefined; pendingCompleteCb = undefined
    if (bootReformTimer !== undefined) { globalThis.clearTimeout(bootReformTimer); bootReformTimer = undefined }
    stopZoneWatch(); stopBootWatch()
    syncButterflyCombatAndPeers('active', 0)
    restoreLiveWorldAfterTransition(deps.getPhaserHost())
    curtainActive.value = false; curtainPhase.value = 'idle'
    isRespawningTransition.value = false; preCurtainActive.value = false; undirectedZoneCover = false
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return {
    curtainActive, curtainMode, curtainPhase, curtainPhaseStartedAtMs, curtainPhaseDurationMs,
    curtainKey, curtainTargetZoneId, curtainSubtitleKey, sourceScene, destScene,
    isRespawningTransition, isTransitioning, isDefeatDockVisible, isDefeatDockTopDocked,
    handleCurtainAudioOpenness, handleCurtainGpuSweep, startCurtain, triggerDefeatRespawn,
    requestBoatTravel, requestDirectZoneTravel, requestRelayTravel, requestPortalTravel, flushPendingCommitOnSaveOrUnload, dispose,
  }
}

export type WorldTransitionDirector = ReturnType<typeof useWorldTransitionDirector>
