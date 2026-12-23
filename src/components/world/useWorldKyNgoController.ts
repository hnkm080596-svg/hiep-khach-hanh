// Presentation controller for Wave 6A Per-Player Async Ky Ngo (Solo + Supabase Online RPC),
// real audio feedback, hero action clips (kneel_pray / drink_wine), and Playwright/F9 debug hook.

import type { CamDaiChallengeOutcome, CamDaiChallengeSpec } from '@/core/homestead/CamDaiChallengeCharts'
import type { KyBanChallengeOutcome, KyBanChallengeSpec } from '@/core/homestead/KyBanGomokuEngine'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import {
  decodeKyNgoEncounterTargetId,
  type KyNgoActiveSpawn,
  type KyNgoChoiceSpec,
  type KyNgoResolutionOutcome,
  type KyNgoStepDef,
  type KyNgoStepId,
} from '@/core/ky-ngo/KyNgoContracts'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { SixArtKey } from '@/core/stats/CompactRealmCaps'
import { resolveWorldClockState } from '@/core/world/WorldClock'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { resolveActivityPreloadPacksFor } from '@/game/ws3d/ws3dActivityPreload'
import { defaultKyNgoService } from '@/services/ky-ngo/KyNgoServiceFactory'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import type { LacThuPuzzleCompletionPayload } from './ky-ngo/LacThu9PuzzleModal.vue'
import {
  cancelPendingKyNgoSfxSequence,
  isVerifiedKyNgoSfxId,
  playKyNgoSfxSequence,
  playKyNgoUiSfx,
  resolveKyNgoHeroClipDurationSec,
  resolveKyNgoOutcomeSfxId,
} from './ky-ngo/kyNgoSfxCatalog'
import { createKyNgoWave6eHelper } from './ky-ngo/useKyNgoWave6eHelpers'

type WorldHudStore = ReturnType<typeof useWorldHudStore>

export interface WorldKyNgoController {
  readonly syncProjection: () => void
  readonly pollSpawn: () => Promise<void>
  readonly handleEncounterClick: (
    targetId: string,
    opts?: { readonly host?: MountedPhaserHost | null; readonly onOutOfRange?: () => void },
  ) => { readonly ok: boolean; readonly reason?: string }
  readonly submitChoice: (choiceId: string) => Promise<KyNgoResolutionOutcome | null>
  readonly completeCamDaiChallenge: (result: CamDaiChallengeOutcome) => Promise<KyNgoResolutionOutcome | null>
  readonly completeKyBanChallenge: (result: KyBanChallengeOutcome) => Promise<KyNgoResolutionOutcome | null>
  readonly completeLacThuPuzzle: (result: LacThuPuzzleCompletionPayload) => Promise<KyNgoResolutionOutcome | null>
  readonly handleKneelBow: () => Promise<KyNgoResolutionOutcome | null>
  readonly abortKneelRitual: (count?: number) => Promise<KyNgoResolutionOutcome | null>
  readonly syncCombatTrialSettlement: () => void
  readonly abortAndClose: (reason?: string) => Promise<void>
  readonly closeAfterOutcome: () => void
  readonly guideToActiveSpawn: () => void
  readonly performDailyKarma: () => { readonly ok: boolean; readonly reason?: string }
  readonly forceSpawnNearHero: (stepId: KyNgoStepId) => KyNgoActiveSpawn | null
  readonly forceSpawnAtCanonical: (stepId: KyNgoStepId, zoneId?: string) => KyNgoActiveSpawn | null
  readonly triggerHeroPoseClip: (clipName: string, durationSec?: number) => boolean
  readonly installDebugBridge: () => void
  readonly dispose: () => void
}

let activeKyNgoController: WorldKyNgoController | null = null

export function getActiveWorldKyNgoController(): WorldKyNgoController | null {
  return activeKyNgoController
}

export function createWorldKyNgoController(deps: {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly onAfterMutation: () => void
  readonly selectGuidingZone?: (zoneId: string, point?: { readonly x: number; readonly y: number }) => void
}): WorldKyNgoController {
  let pollInFlight = false
  let remoteSettlementInFlight = false
  let satTranBgmActive = false
  let lastPollMs = -1

  function syncProjection(): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    const snap = coord.getKyNgoSnapshot()
    deps.hudStore.syncKyNgoState(snap.worldMode === 'solo' ? snap.activeSpawn : null)
    deps.hudStore.setKyNgoCombatTrialActive(Boolean(coord.getActiveKyNgoCombatTrial()))
  }

  function buildZoneUnlockFlagMap(zones: readonly { id: string; unlockStoryFlag?: string }[]): Record<string, string | undefined> {
    const unlockFlagById: Record<string, string | undefined> = {}
    for (const z of zones) {
      if (z.unlockStoryFlag) unlockFlagById[z.id] = z.unlockStoryFlag
    }
    return unlockFlagById
  }

  function buildSixArtScoreMap(slices: ReturnType<SessionCoordinator['getDetachedSlices']>): Partial<Record<SixArtKey, number>> {
    const sixArtScores: Partial<Record<SixArtKey, number>> = {}
    for (const [k, entry] of Object.entries(slices.sixArtsHomestead?.sixArts ?? {})) {
      if (entry && typeof entry.score === 'number') sixArtScores[k as SixArtKey] = entry.score
    }
    return sixArtScores
  }

  function isPollBlocked(coord: SessionCoordinator): boolean {
    return (
      deps.hudStore.kyNgoModalOpen ||
      deps.hudStore.isKyNgoChallengeOpen ||
      Boolean(coord.getActiveKyNgoCombatTrial())
    )
  }

  async function pollRemoteSpawn(
    coord: SessionCoordinator,
    kyNgoSnap: ReturnType<SessionCoordinator['getKyNgoSnapshot']>,
    nowMs: number,
  ): Promise<void> {
    const slices = coord.getDetachedSlices()
    const zones = deps.hudStore.travelZones
    const res = await defaultKyNgoService.rollOrFetchSpawn({
      worldMode: kyNgoSnap.worldMode,
      slice: kyNgoSnap.slice,
      userId: deps.hudStore.onlineUserId || 'guest',
      nowMs,
      currentZoneId: slices.world.currentZoneId,
      availableZoneIds: zones.map((z) => z.id),
      zoneUnlockFlagById: buildZoneUnlockFlagMap(zones),
      storyFlags: slices.world.storyFlags,
      clockState: resolveWorldClockState({
        worldTimeOfDay01: slices.clock.worldTimeOfDay01,
        worldDayCount: slices.clock.worldDayCount,
      }),
      weather: deps.getPhaserHost()?.getSimulationEnvironmentState?.()?.weather ?? 'clear',
      playerRealmId: slices.player.realmId,
      selfCultivatedNeiLi: kyNgoSnap.layer0NeiLi,
      sixArtScores: buildSixArtScoreMap(slices),
      permanentFuYuan: kyNgoSnap.permanentFuYuan,
      getSaveEnvelopeForCloudFlush: () => (coord.isSaveQuarantined() ? null : coord.saveNow()),
    })
    coord.syncRemoteKyNgoActiveSpawn(res.activeSpawn, kyNgoSnap.slice.nextRollEligibleAtMs)
    syncProjection()
  }

  async function pollSpawn(): Promise<void> {
    const coord = deps.getCoordinator()
    if (!coord || pollInFlight || remoteSettlementInFlight) return
    if (isPollBlocked(coord)) return
    const nowMs = coord.timeAuthority.now()
    if (lastPollMs >= 0 && nowMs >= lastPollMs && nowMs - lastPollMs < 10_000) return
    if (coord.shouldSkipKyNgoPoll?.()) return
    lastPollMs = nowMs
    pollInFlight = true
    try {
      const kyNgoSnap = coord.getKyNgoSnapshot()
      if (kyNgoSnap.worldMode !== 'solo') {
        syncProjection()
        return
      }
      coord.rollOrFetchActiveKyNgoSpawn(
        deps.hudStore.onlineUserId || deps.hudStore.playerDisplayName || 'guest',
        deps.getPhaserHost()?.getSimulationEnvironmentState?.()?.weather ?? 'clear',
      )
      syncProjection()
      void pollRemoteSpawn
    } finally {
      pollInFlight = false
    }
  }

  function handleEncounterClick(
    targetId: string,
    opts: { readonly host?: MountedPhaserHost | null; readonly onOutOfRange?: () => void } = {},
  ): { readonly ok: boolean; readonly reason?: string } {
    const stepId = decodeKyNgoEncounterTargetId(targetId)
    const coord = deps.getCoordinator()
    if (!stepId || !coord) return { ok: false, reason: 'ky_ngo_not_found' }
    const kyNgoSnap = coord.getKyNgoSnapshot()
    if (kyNgoSnap.worldMode !== 'solo') return { ok: false, reason: 'online_ky_ngo_disabled' }
    const active = kyNgoSnap.activeSpawn
    if (!active || active.stepId !== stepId) return { ok: false, reason: 'no_active_spawn' }
    if (coord.getActiveKyNgoCombatTrial() || deps.hudStore.isKyNgoChallengeOpen) {
      return { ok: false, reason: 'ky_ngo_trial_active' }
    }

    const worldSnap = coord.getSnapshot()
    const distToSpawn = Math.hypot(active.position.x - worldSnap.player.x, active.position.y - worldSnap.player.y)
    const distToCompanionProp = Math.hypot(
      active.position.x + 36 - worldSnap.player.x,
      active.position.y + 8 - worldSnap.player.y,
    )
    if (Math.min(distToSpawn, distToCompanionProp) > 175) {
      opts.onOutOfRange?.()
      return { ok: false, reason: 'out_of_range' }
    }

    const host = opts.host ?? deps.getPhaserHost()
    host?.dispatchCommand?.({ kind: 'stop_move' })
    if (active.stepId && /^(kn_04b|kn_05a|kn_08c|kn_09d)$/i.test(active.stepId)) {
      host?.preloadActorPacks?.(resolveActivityPreloadPacksFor('ky_ngo', active.stepId))
    }
    coord.markKyNgoSpawnEngaged()
    syncProjection()
    const introSfx = kyNgoSnap.activeStepDef?.introSfxId
    playKyNgoUiSfx(
      introSfx && isVerifiedKyNgoSfxId(introSfx) ? introSfx : 'uise_common_select01',
      deps.hudStore.audioMuted,
    )
    deps.hudStore.openKyNgoModal()
    return { ok: true }
  }

  async function executeChoiceResolution(
    coord: SessionCoordinator,
    choiceId: string,
    opts?: { readonly minigamePassed?: boolean; readonly combatWon?: boolean },
  ): Promise<KyNgoResolutionOutcome> {
    const kyNgoSnap = coord.getKyNgoSnapshot()
    if (kyNgoSnap.worldMode === 'solo') {
      return coord.resolveKyNgoChoice(choiceId, opts).outcome
    }
    const slices = coord.getDetachedSlices()
    const remoteOutcome = await defaultKyNgoService.resolveAttempt({
      worldMode: kyNgoSnap.worldMode,
      slice: kyNgoSnap.slice,
      choiceId,
      nowMs: coord.timeAuthority.now(),
      permanentWuXing: kyNgoSnap.permanentWuXing,
      permanentFuYuan: kyNgoSnap.permanentFuYuan,
      layer0NeiLi: kyNgoSnap.layer0NeiLi,
      layer0GenGu: kyNgoSnap.layer0GenGu,
      assembledMaxHp: kyNgoSnap.assembledMaxHp,
      assembledMaxMp: kyNgoSnap.assembledMaxMp,
      assembledDuResist: kyNgoSnap.assembledDuResist,
      poisonImmune: kyNgoSnap.poisonImmune,
      playerSilver: kyNgoSnap.playerSilver,
      weaponMasteries: kyNgoSnap.assembledWeaponMasteries,
      inventoryMaterials: slices.equipment?.materials,
      minigamePassed: opts?.minigamePassed,
      combatWon: opts?.combatWon,
      getSaveEnvelopeForCloudFlush: () => (coord.isSaveQuarantined() ? null : coord.saveNow()),
    })
    coord.applyRemoteKyNgoOutcome(remoteOutcome, kyNgoSnap.slice.activeSpawn)
    return remoteOutcome
  }

  function applyOutcomeFeedbackAndPresentation(
    coord: SessionCoordinator,
    outcome: KyNgoResolutionOutcome,
    reopenModal: boolean,
  ): void {
    if (outcome.triggerHeroClip) {
      deps
        .getPhaserHost()
        ?.triggerHeroActionClip?.(
          outcome.triggerHeroClip,
          resolveKyNgoHeroClipDurationSec(outcome.triggerHeroClip),
        )
    }
    if (outcome.sfxIds && outcome.sfxIds.length > 0) {
      // executeWorldCombatScriptedDefeat already emits 'collapse' through WuxiaAudioBridge; avoid double-play.
      const dedupedSfx =
        outcome.status === 'scripted_defeat'
          ? outcome.sfxIds.filter((id) => id !== 'collapse')
          : outcome.sfxIds
      playKyNgoSfxSequence(dedupedSfx, deps.hudStore.audioMuted)
    } else if (outcome.status !== 'scripted_defeat') {
      playKyNgoUiSfx(resolveKyNgoOutcomeSfxId(outcome), deps.hudStore.audioMuted)
    }

    if (!coord.isSaveQuarantined()) coord.saveNow()
    if (outcome.status === 'scripted_defeat') {
      deps.hudStore.closeKyNgoModal()
    } else if (reopenModal) {
      deps.hudStore.openKyNgoOutcomeModal(outcome)
    } else if (deps.hudStore.kyNgoModalOpen) {
      deps.hudStore.setKyNgoLastOutcome(outcome)
    }
    syncProjection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coord.getSnapshot())
  }

  function launchKyBanChallenge(
    coord: SessionCoordinator,
    step: NonNullable<ReturnType<SessionCoordinator['getKyNgoSnapshot']>['activeStepDef']>,
    choiceId: string,
  ): void {
    // 15x15 Gomoku duels may take several minutes; extend engaged grace to 10 minutes.
    coord.markKyNgoSpawnEngaged(600_000)
    deps.getPhaserHost()?.dispatchCommand?.({ kind: 'stop_move' })
    deps.getPhaserHost()?.triggerHeroActionClip?.('art_ky_nghe', resolveKyNgoHeroClipDurationSec('art_ky_nghe'))
    playKyNgoUiSfx('sfx_flute_wave', deps.hudStore.audioMuted)
    const spec: KyBanChallengeSpec = {
      suppressWuXingGain: true,
      zeroHomesteadCost: true,
      hideHomesteadRewards: true,
      abortCountsAsFail: true,
      bannerTitleKey: 'kyNgo.kyBan.kn06aBannerTitle',
      bannerSubKey: 'kyNgo.kyBan.kn06aBannerSub',
      opponentLabelKey: step.npcNameKey,
    }
    deps.hudStore.openKyNgoKyBanChallenge(choiceId, spec)
  }

  function launchCamDaiChallenge(
    coord: SessionCoordinator,
    choice: NonNullable<ReturnType<SessionCoordinator['getKyNgoSnapshot']>['activeStepDef']>['choices'][number],
    choiceId: string,
  ): void {
    if (!choice.startsMinigameTrackId) return
    coord.markKyNgoSpawnEngaged()
    deps.getPhaserHost()?.dispatchCommand?.({ kind: 'stop_move' })
    deps.getPhaserHost()?.triggerHeroActionClip?.('art_cam_nghe', resolveKyNgoHeroClipDurationSec('art_cam_nghe'))
    const cfg = choice.camDaiChallengeConfig
    const startSfx = cfg?.startSfxId && isVerifiedKyNgoSfxId(cfg.startSfxId) ? cfg.startSfxId : 'sfx_guqin_wave'
    playKyNgoUiSfx(startSfx, deps.hudStore.audioMuted)
    const spec: CamDaiChallengeSpec = {
      lockedTrackId: choice.startsMinigameTrackId,
      failFastOnFirstMiss: cfg?.failFastOnFirstMiss ?? true,
      ...(typeof cfg?.minAccuracyPct === 'number' ? { minAccuracyPct: cfg.minAccuracyPct } : {}),
      zeroHomesteadCost: true,
      hideHomesteadRewards: true,
      abortCountsAsFail: true,
      bannerTitleKey: cfg?.bannerTitleKey ?? 'kyNgo.camDai.bannerTitle',
      bannerSubKey: cfg?.bannerSubKey ?? 'kyNgo.camDai.bannerSub',
    }
    deps.hudStore.openKyNgoCamDaiChallenge(choiceId, spec)
  }

  function launchCombatWaveTrial(coord: SessionCoordinator, choiceId: string, isSatTran = false): void {
    deps.hudStore.closeKyNgoModal()
    const kyNgoStepId = coord.getKyNgoSnapshot().activeSpawn?.stepId ?? choiceId
    deps.getPhaserHost()?.preloadActorPacks?.(resolveActivityPreloadPacksFor('ky_ngo', kyNgoStepId))
    const started = coord.startKyNgoCombatTrial(choiceId)
    if (!started.ok) return
    if (isSatTran) {
      deps.getPhaserHost()?.setBgmOverride?.('bgm012')
      satTranBgmActive = true
    }
    playKyNgoUiSfx(isSatTran ? 'sfx_boss_telegraph_crimson' : 'burst', deps.hudStore.audioMuted)
    syncProjection()
    deps.onAfterMutation()
    deps.hudStore.applySnapshot(coord.getSnapshot())
  }

  const wave6eHelper = createKyNgoWave6eHelper({
    hudStore: deps.hudStore,
    getCoordinator: deps.getCoordinator,
    getPhaserHost: deps.getPhaserHost,
    playSfx: (sfxId) => {
      if (isVerifiedKyNgoSfxId(sfxId)) playKyNgoUiSfx(sfxId, deps.hudStore.audioMuted)
    },
    executeChoiceResolution,
    applyOutcomeFeedback: applyOutcomeFeedbackAndPresentation,
  })

  function tryLaunchInteractiveStepChallenge(
    coord: SessionCoordinator,
    step: KyNgoStepDef | null,
    choice: KyNgoChoiceSpec | undefined,
    choiceId: string,
    prevReady: boolean,
  ): boolean {
    if (!step || !choice) return false
    if (step.interactionMode === 'combat_wave' && choice.startsCombatWaveTag) {
      launchCombatWaveTrial(coord, choiceId)
      return true
    }
    if (!prevReady) return false
    if (step.interactionMode === 'ky_ban' && choice.startsKyBanChallenge) {
      launchKyBanChallenge(coord, step, choiceId)
      return true
    }
    if (step.interactionMode === 'cam_dai' && choice.startsMinigameTrackId) {
      launchCamDaiChallenge(coord, choice, choiceId)
      return true
    }
    if (step.interactionMode === 'lac_thu_9' && choice.startsLacThuPuzzle) {
      wave6eHelper.launchLacThuPuzzle(coord, choiceId)
      return true
    }
    if (step.interactionMode === 'kneel_100' && choice.startsKneel100Ritual) {
      wave6eHelper.launchKneel100Ritual(coord, choiceId)
      return true
    }
    if (
      (step.interactionMode === 'sat_tran_8c' && choice.startsSatTran8c) ||
      (step.interactionMode === 'boss_duel_9d' && choice.startsCombatWaveTag)
    ) {
      launchCombatWaveTrial(coord, choiceId, true)
      return true
    }
    return false
  }

  async function submitChoice(choiceId: string): Promise<KyNgoResolutionOutcome | null> {
    const coord = deps.getCoordinator()
    if (!coord) return null
    const kyNgoSnap = coord.getKyNgoSnapshot()
    if (!kyNgoSnap.activeSpawn) return null
    const step = kyNgoSnap.activeStepDef
    const choice = step?.choices.find((c) => c.choiceId === choiceId)
    const prevReady = step
      ? step.requiredPrevStepIds.every((id) => kyNgoSnap.slice.completedStepIds.includes(id))
      : true

    if (tryLaunchInteractiveStepChallenge(coord, step, choice, choiceId, prevReady)) {
      return null
    }

    const outcome = await executeChoiceResolution(coord, choiceId)
    applyOutcomeFeedbackAndPresentation(coord, outcome, false)
    return outcome
  }

  async function completeCamDaiChallenge(
    result: CamDaiChallengeOutcome,
  ): Promise<KyNgoResolutionOutcome | null> {
    const activeChallenge = deps.hudStore.kyNgoCamDaiChallenge
    deps.hudStore.closeKyNgoCamDaiChallenge()
    const coord = deps.getCoordinator()
    if (!coord || !activeChallenge) return null
    const minAcc = activeChallenge.spec.minAccuracyPct
    const passed =
      result.outcome === 'passed' &&
      (typeof minAcc === 'number'
        ? result.summary.accuracyPct >= minAcc
        : result.summary.missCount === 0)
    const outcome = await executeChoiceResolution(coord, activeChallenge.choiceId, {
      minigamePassed: passed,
    })
    applyOutcomeFeedbackAndPresentation(coord, outcome, true)
    return outcome
  }

  async function completeKyBanChallenge(
    result: KyBanChallengeOutcome,
  ): Promise<KyNgoResolutionOutcome | null> {
    const activeChallenge = deps.hudStore.kyNgoKyBanChallenge
    deps.hudStore.closeKyNgoKyBanChallenge()
    const coord = deps.getCoordinator()
    if (!coord || !activeChallenge) return null
    const passed = result.passed && result.outcome === 'player_won'
    const outcome = await executeChoiceResolution(coord, activeChallenge.choiceId, {
      minigamePassed: passed,
    })
    applyOutcomeFeedbackAndPresentation(coord, outcome, true)
    return outcome
  }

  function syncCombatTrialSettlement(): void {
    const coord = deps.getCoordinator()
    if (!coord) return
    const activeTrial = Boolean(coord.getActiveKyNgoCombatTrial())
    if (deps.hudStore.kyNgoCombatTrialActive !== activeTrial) {
      deps.hudStore.setKyNgoCombatTrialActive(activeTrial)
    }
    const trialBgmLive = Boolean(coord.getSnapshot().bacMinhSatTran?.active) || activeTrial
    if (satTranBgmActive && !trialBgmLive) {
      const savedSelectedBgmTrackId =
        (
          coord.exportV3UiContracts?.()?.sixArtsHomestead?.musicChessPavilion as
            | { readonly selectedBgmTrackId?: string | null }
            | undefined
        )?.selectedBgmTrackId ??
        (
          deps.hudStore.v3Contracts?.sixArtsHomestead?.musicChessPavilion as
            | { readonly selectedBgmTrackId?: string | null }
            | undefined
        )?.selectedBgmTrackId ??
        null
      deps.getPhaserHost()?.setBgmOverride?.(savedSelectedBgmTrackId)
      satTranBgmActive = false
    }
    const pending = coord.consumePendingKyNgoCombatResolution()
    if (!pending) return
    const snapNow = coord.getSnapshot()
    const showTrialFleeOutcome =
      pending.settlement.result === 'fled' &&
      snapNow.player.alive &&
      ((pending.settlement.dynamicTag === 'sat_tran_8c' && snapNow.zoneId === 'dong_phu_vo_luong_son') ||
        (pending.settlement.dynamicTag === 'ky_ngo_9d' && snapNow.zoneId === 'dao_hiep_khach'))
    const showOutcomeModal = pending.settlement.result === 'victory' || showTrialFleeOutcome
    if (pending.kind === 'resolved') {
      applyOutcomeFeedbackAndPresentation(coord, pending.outcome, showOutcomeModal)
      return
    }
    if (remoteSettlementInFlight) return
    remoteSettlementInFlight = true
    const remoteOpts =
      pending.settlement.dynamicTag === 'sat_tran_8c'
        ? { minigamePassed: pending.settlement.result === 'victory' }
        : { combatWon: pending.settlement.result === 'victory' }
    void executeChoiceResolution(coord, pending.settlement.choiceId, remoteOpts)
      .then((outcome) => {
        applyOutcomeFeedbackAndPresentation(coord, outcome, showOutcomeModal)
      })
      .finally(() => {
        remoteSettlementInFlight = false
      })
  }

  async function abortAndClose(reason = 'modal_dismissed'): Promise<void> {
    const coord = deps.getCoordinator()
    if (coord) {
      const snap = coord.getKyNgoSnapshot()
      if (snap.activeSpawn) {
        if (snap.worldMode === 'solo') {
          coord.consumeActiveKyNgoSpawn(reason)
        } else {
          const res = await defaultKyNgoService.consumeOnAbort({
            worldMode: snap.worldMode,
            slice: snap.slice,
            nowMs: coord.timeAuthority.now(),
            permanentFuYuan: snap.permanentFuYuan,
            reason,
          })
          if (res.consumedSpawn) {
            coord.syncRemoteKyNgoActiveSpawn(null, res.nextRollEligibleAtMs ?? snap.slice.nextRollEligibleAtMs)
          }
        }
        if (!coord.isSaveQuarantined()) coord.saveNow()
      }
      syncProjection()
      deps.onAfterMutation()
    }
    cancelPendingKyNgoSfxSequence()
    playKyNgoUiSfx('uise_common_cancel01', deps.hudStore.audioMuted)
    deps.hudStore.closeKyNgoModal()
  }

  function closeAfterOutcome(): void {
    cancelPendingKyNgoSfxSequence()
    playKyNgoUiSfx('uise_common_select01', deps.hudStore.audioMuted)
    deps.hudStore.closeKyNgoModal()
    syncProjection()
  }

  function guideToActiveSpawn(): void {
    const coord = deps.getCoordinator()
    const active = coord?.getKyNgoSnapshot().activeSpawn
    if (!active) return
    deps.selectGuidingZone?.(active.zoneId, active.position)
  }

  function dispose(): void {
    cancelPendingKyNgoSfxSequence()
    if (satTranBgmActive) {
      deps.getPhaserHost()?.setBgmOverride?.(null)
      satTranBgmActive = false
    }
    if (activeKyNgoController === controller) {
      activeKyNgoController = null
    }
    if (typeof window !== 'undefined' && '__HKH_KY_NGO_TEST__' in window) {
      delete (window as { __HKH_KY_NGO_TEST__?: unknown }).__HKH_KY_NGO_TEST__
    }
  }

  function performDailyKarma(): { readonly ok: boolean; readonly reason?: string } {
    const coord = deps.getCoordinator()
    if (!coord) return { ok: false, reason: 'coordinator_unavailable' }
    const res = coord.performDailyDangHuongKarma()
    if (res.ok) {
      playKyNgoUiSfx('uise_common_reward01', deps.hudStore.audioMuted)
      deps.getPhaserHost()?.triggerHeroActionClip?.('kneel_pray', 2.0)
      if (!coord.isSaveQuarantined()) coord.saveNow()
      syncProjection()
      deps.onAfterMutation()
    } else {
      playKyNgoUiSfx('uise_common_cancel01', deps.hudStore.audioMuted)
    }
    return { ok: res.ok, reason: res.reason }
  }

  function forceSpawnNearHero(stepId: KyNgoStepId): KyNgoActiveSpawn | null {
    const coord = deps.getCoordinator()
    if (!coord || !getKyNgoStepDef(stepId)) return null
    const snap = coord.getSnapshot()
    const spawn = coord.forceSpawnKyNgoStepForTesting(stepId, {
      zoneId: snap.zoneId,
      position: { x: Math.round(snap.player.x + 86), y: Math.round(snap.player.y - 12) },
    })
    deps.hudStore.dismissKyNgoAmbientToast?.(null)
    syncProjection()
    deps.onAfterMutation()
    return spawn
  }

  function forceSpawnAtCanonical(stepId: KyNgoStepId, zoneId?: string): KyNgoActiveSpawn | null {
    const coord = deps.getCoordinator()
    const step = getKyNgoStepDef(stepId)
    if (!coord || !step) return null
    const targetZone = zoneId ?? coord.getSnapshot().zoneId
    const canonicalPos = step.spawnPointsByZone[targetZone]
    const spawn = coord.forceSpawnKyNgoStepForTesting(stepId, {
      zoneId: targetZone,
      ...(canonicalPos ? { position: canonicalPos } : {}),
    })
    deps.hudStore.dismissKyNgoAmbientToast?.(null)
    syncProjection()
    deps.onAfterMutation()
    return spawn
  }

  function triggerHeroPoseClip(clipName: string, durationSec = 2.4): boolean {
    const host = deps.getPhaserHost()
    if (!host?.triggerHeroActionClip) return false
    host.dispatchCommand?.({ kind: 'stop_move' })
    host.triggerHeroActionClip(clipName, durationSec)
    return true
  }

  function installDebugBridge(): void {
    if (!import.meta.env.DEV || typeof window === 'undefined') return
    window.__HKH_KY_NGO_TEST__ = {
      getState: () => {
        const coord = deps.getCoordinator()
        return coord ? coord.getKyNgoSnapshot() : null
      },
      forceSpawnNearHero: (stepId: KyNgoStepId) => forceSpawnNearHero(stepId),
      forceSpawnAtCanonical: (stepId: KyNgoStepId, zoneId?: string) =>
        forceSpawnAtCanonical(stepId, zoneId),
      openModal: () => {
        const coord = deps.getCoordinator()
        if (!coord) return false
        const snap = coord.getKyNgoSnapshot()
        if (!snap.activeSpawn) return false
        coord.markKyNgoSpawnEngaged()
        syncProjection()
        const introSfx = snap.activeStepDef?.introSfxId
        playKyNgoUiSfx(
          introSfx && isVerifiedKyNgoSfxId(introSfx) ? introSfx : 'uise_common_select01',
          deps.hudStore.audioMuted,
        )
        deps.hudStore.openKyNgoModal()
        return true
      },
      choose: (choiceId: string) => submitChoice(choiceId),
      abort: (reason?: string) => abortAndClose(reason),
      performDailyKarma: () => performDailyKarma(),
      triggerHeroClip: (clipName: string, durationSec?: number) =>
        triggerHeroPoseClip(clipName, durationSec),
      openLacThuPuzzle: (choiceId = 'kn_07a_solve_lac_thu') => {
        const coord = deps.getCoordinator()
        if (!coord) return false
        wave6eHelper.launchLacThuPuzzle(coord, choiceId)
        return true
      },
      stepKneelRitual: (targetCount: number) => wave6eHelper.stepKneelRitualForTesting(targetCount),
      triggerScriptedDefeat: (sourceId: string, reasonKey: string) => {
        const coord = deps.getCoordinator()
        if (!coord) return false
        const ok = coord.triggerScriptedDefeat(sourceId, reasonKey)
        if (ok) {
          deps.hudStore.closeKyNgoModal()
          syncProjection()
          deps.hudStore.applySnapshot(coord.getSnapshot())
          deps.onAfterMutation()
        }
        return ok
      },
    }
  }

  const controller: WorldKyNgoController = {
    syncProjection,
    pollSpawn,
    handleEncounterClick,
    submitChoice,
    completeCamDaiChallenge,
    completeKyBanChallenge,
    completeLacThuPuzzle: wave6eHelper.completeLacThuPuzzle,
    handleKneelBow: wave6eHelper.handleKneelBow,
    abortKneelRitual: wave6eHelper.abortKneelRitual,
    syncCombatTrialSettlement,
    abortAndClose,
    closeAfterOutcome,
    guideToActiveSpawn,
    performDailyKarma,
    forceSpawnNearHero,
    forceSpawnAtCanonical,
    triggerHeroPoseClip,
    installDebugBridge,
    dispose,
  }
  activeKyNgoController = controller
  return controller
}
