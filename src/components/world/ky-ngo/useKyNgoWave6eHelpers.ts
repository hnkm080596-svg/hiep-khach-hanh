// Wave 6E controller helpers for Ky Ngo #7 (Lac Thu 9-Palace Puzzle & 100-Kneel Jade Statue Ritual).
// Keeps useWorldKyNgoController.ts strictly under 700 LOC with clean single-purpose delegation.

import type { KyNgoResolutionOutcome } from '@/core/ky-ngo/KyNgoContracts'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { useWorldHudStore } from '@/stores/worldHudStore'
import type { LacThuPuzzleCompletionPayload } from './LacThu9PuzzleModal.vue'

const KNEEL_RITUAL_TARGET_COUNT = 100

type WorldHudStore = ReturnType<typeof useWorldHudStore>

// Canonical Bo Doan cushion center in dong_phu_vo_luong_son (world X=0, Z=7.2) facing North (_U) toward Ngoc Tuong.
const DONG_PHU_BO_DOAN_WORLD_ANCHOR = {
  zoneId: 'dong_phu_vo_luong_son',
  wx: 0.0,
  wz: 7.2,
  facing: 'north',
} as const

export interface KyNgoWave6eHelperDeps {
  readonly hudStore: WorldHudStore
  readonly getCoordinator: () => SessionCoordinator | null
  readonly getPhaserHost: () => MountedPhaserHost | null
  readonly playSfx: (sfxId: string) => void
  readonly executeChoiceResolution: (
    coord: SessionCoordinator,
    choiceId: string,
    opts?: { readonly minigamePassed?: boolean; readonly combatWon?: boolean },
  ) => Promise<KyNgoResolutionOutcome>
  readonly applyOutcomeFeedback: (
    coord: SessionCoordinator,
    outcome: KyNgoResolutionOutcome,
    reopenModal: boolean,
  ) => void
}

export interface KyNgoWave6eHelper {
  readonly launchLacThuPuzzle: (coord: SessionCoordinator, choiceId: string) => void
  readonly completeLacThuPuzzle: (payload: LacThuPuzzleCompletionPayload) => Promise<KyNgoResolutionOutcome | null>
  readonly launchKneel100Ritual: (coord: SessionCoordinator, choiceId: string) => void
  readonly handleKneelBow: () => Promise<KyNgoResolutionOutcome | null>
  readonly abortKneelRitual: (count?: number) => Promise<KyNgoResolutionOutcome | null>
  readonly stepKneelRitualForTesting: (targetCount: number) => Promise<KyNgoResolutionOutcome | null>
}

export function createKyNgoWave6eHelper(deps: KyNgoWave6eHelperDeps): KyNgoWave6eHelper {
  let kneelSettling = false

  function releaseKneelWorldLock(): void {
    deps.getPhaserHost()?.setKyNgoKneelRitualAnchor?.(null)
  }

  function launchLacThuPuzzle(coord: SessionCoordinator, choiceId: string): void {
    coord.markKyNgoSpawnEngaged(300_000)
    deps.getPhaserHost()?.dispatchCommand?.({ kind: 'stop_move' })
    deps.playSfx('uise_common_select01')
    deps.hudStore.openKyNgoLacThuChallenge(choiceId)
  }

  async function completeLacThuPuzzle(
    payload: LacThuPuzzleCompletionPayload,
  ): Promise<KyNgoResolutionOutcome | null> {
    const active = deps.hudStore.kyNgoLacThuChallenge
    deps.hudStore.closeKyNgoLacThuChallenge()
    const coord = deps.getCoordinator()
    if (!coord || !active) return null
    const outcome = await deps.executeChoiceResolution(coord, active.choiceId, {
      minigamePassed: payload.passed,
    })
    deps.applyOutcomeFeedback(coord, outcome, true)
    return outcome
  }

  function launchKneel100Ritual(coord: SessionCoordinator, choiceId: string): void {
    kneelSettling = false
    coord.markKyNgoSpawnEngaged(600_000)
    if (coord.getSnapshot().player.isResting) {
      coord.toggleChuThienCultivation?.()
    }
    const host = deps.getPhaserHost()
    host?.dispatchCommand?.({ kind: 'stop_move' })
    host?.setKyNgoKneelRitualAnchor?.(DONG_PHU_BO_DOAN_WORLD_ANCHOR)
    host?.triggerHeroActionClip?.('kneel_pray', 2.4)
    deps.playSfx('ST00')
    deps.hudStore.openKyNgoKneelRitual(choiceId, KNEEL_RITUAL_TARGET_COUNT)
  }

  async function settleKneelCompletion(
    coord: SessionCoordinator,
    choiceId: string,
  ): Promise<KyNgoResolutionOutcome> {
    kneelSettling = true
    deps.hudStore.closeKyNgoKneelRitual()
    const host = deps.getPhaserHost()
    host?.triggerJadeStatueSlide?.(1.65, 1.4)
    host?.triggerHeroQiBurst?.(1.6)
    releaseKneelWorldLock()
    try {
      const outcome = await deps.executeChoiceResolution(coord, choiceId, {
        minigamePassed: true,
      })
      deps.applyOutcomeFeedback(coord, outcome, true)
      return outcome
    } finally {
      kneelSettling = false
    }
  }

  async function handleKneelBow(): Promise<KyNgoResolutionOutcome | null> {
    const active = deps.hudStore.kyNgoKneelRitual
    const coord = deps.getCoordinator()
    if (!active || !coord || kneelSettling) return null
    const nextCount = Math.min(active.targetCount, active.count + 1)
    deps.hudStore.setKyNgoKneelRitualCount(nextCount)
    const host = deps.getPhaserHost()
    host?.triggerHeroActionClip?.('kneel_pray', 2.4)
    deps.playSfx('ST00')
    if (nextCount >= active.targetCount) {
      return settleKneelCompletion(coord, active.choiceId)
    }
    return null
  }

  async function abortKneelRitual(): Promise<KyNgoResolutionOutcome | null> {
    const active = deps.hudStore.kyNgoKneelRitual
    const coord = deps.getCoordinator()
    if (!active || !coord || kneelSettling) {
      deps.hudStore.closeKyNgoKneelRitual()
      releaseKneelWorldLock()
      return null
    }
    kneelSettling = true
    deps.hudStore.closeKyNgoKneelRitual()
    releaseKneelWorldLock()
    try {
      const outcome = await deps.executeChoiceResolution(coord, active.choiceId, {
        minigamePassed: false,
      })
      deps.applyOutcomeFeedback(coord, outcome, true)
      return outcome
    } finally {
      kneelSettling = false
    }
  }

  async function stepKneelRitualForTesting(
    targetCount: number,
  ): Promise<KyNgoResolutionOutcome | null> {
    const active = deps.hudStore.kyNgoKneelRitual
    const coord = deps.getCoordinator()
    if (!active || !coord || kneelSettling) return null
    const safeTarget = Math.max(0, Math.min(active.targetCount, Math.trunc(targetCount)))
    deps.hudStore.setKyNgoKneelRitualCount(safeTarget)
    const host = deps.getPhaserHost()
    host?.triggerHeroActionClip?.('kneel_pray', 2.8)
    deps.playSfx('ST00')
    if (safeTarget >= active.targetCount) {
      return settleKneelCompletion(coord, active.choiceId)
    }
    return null
  }

  return {
    launchLacThuPuzzle,
    completeLacThuPuzzle,
    launchKneel100Ritual,
    handleKneelBow,
    abortKneelRitual,
    stepKneelRitualForTesting,
  }
}
