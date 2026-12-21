// @vitest-environment jsdom
// Component & controller regression tests for Wave 6D:
// 1. Zero-spoiler KyNgoDialogueModal across kn_05a, kn_05b, kn_06a, kn_06b (zero badges, zero digits/manual leaks).
// 2. KyBanCaroModal Challenge Mode (hides Homestead rewards, suppresses Wu Xing gain end-to-end, fail on concede/abort).
// 3. CamDaiMinigameModal #6B Challenge Mode (failFastOnFirstMiss: false, minAccuracyPct: 92 pass/fail/abort).
// 4. Controller kn_06b without kn_06a does NOT open CamDaiMinigameModal; #5A hides [E] interact prompt during fight.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KN06_BICH_HAI_TRIEU_SINH_TRACK_ID,
  type CamDaiChallengeOutcome,
  type CamDaiChallengeSpec,
} from '@/core/homestead/CamDaiChallengeCharts'
import { CAM_DAI_LANE_DEFINITIONS, getCamDaiChartByTrackId } from '@/core/homestead/CamDaiRhythmEngine'
import {
  chooseKyBanAiMove,
  findKyBanWinningLine,
  type KyBanChallengeOutcome,
  type KyBanChallengeSpec,
  type KyBanStone,
} from '@/core/homestead/KyBanGomokuEngine'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import type { KyNgoActiveSpawn, KyNgoStepId } from '@/core/ky-ngo/KyNgoContracts'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { UnitStatsLayer0State } from '@/core/stats/UnitStatsModule'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoDialogueModal from './KyNgoDialogueModal.vue'
import CamDaiMinigameModal from './homestead/CamDaiMinigameModal.vue'
import KyBanCaroModal from './homestead/KyBanCaroModal.vue'
import { createWorldKyNgoController } from './useWorldKyNgoController'
import { resolveCurrentZoneActiveEncounterSpots } from './useWorldM5Controller'

function mountComponent(component: Component, props: Record<string, unknown>) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'vi',
    messages: { vi: viLocale, en },
  })
  const state = reactive(props)
  const app = createApp({ render: () => h(component, state) })
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    cleanup: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeSpawn(stepId: KyNgoStepId): KyNgoActiveSpawn {
  return {
    spawnId: `test_w6d_${stepId}`,
    chainId: stepId.startsWith('kn_05') ? 'kn_05_bao_vu' : 'kn_06_bich_hai',
    stepId,
    zoneId: 'town_gia_hung',
    position: { x: 1940, y: 1330 },
    spawnedAtMs: 1_765_000_000_000,
    expiresAtMs: 1_765_001_000_000,
    engaged: false,
    source: 'debug_forced',
  }
}

const KN06A_KY_BAN_SPEC: KyBanChallengeSpec = {
  suppressWuXingGain: true,
  zeroHomesteadCost: true,
  hideHomesteadRewards: true,
  abortCountsAsFail: true,
  bannerTitleKey: 'kyNgo.kyBan.kn06aBannerTitle',
  bannerSubKey: 'kyNgo.kyBan.kn06aBannerSub',
  opponentLabelKey: 'kyNgo.npcs.kn_06a',
}

const KN06B_CAM_DAI_SPEC: CamDaiChallengeSpec = {
  lockedTrackId: KN06_BICH_HAI_TRIEU_SINH_TRACK_ID,
  failFastOnFirstMiss: false,
  minAccuracyPct: 92,
  zeroHomesteadCost: true,
  hideHomesteadRewards: true,
  abortCountsAsFail: true,
  bannerTitleKey: 'kyNgo.camDai.kn06bBannerTitle',
  bannerSubKey: 'kyNgo.camDai.kn06bBannerSub',
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Wave 6D UI Regression: Zero-Spoiler #5/#6, KyBan & CamDai Challenge Modes, & #5A Prompt Guard', () => {
  it('renders zero-spoiler KyNgoDialogueModal across kn_05a..kn_06b with zero digits or pre-unlock manual leaks', async () => {
    for (const stepId of ['kn_05a', 'kn_05b', 'kn_06a', 'kn_06b'] as const) {
      const mounted = mountComponent(KyNgoDialogueModal, {
        open: true,
        activeSpawn: makeSpawn(stepId),
        outcome: null,
        onChoose: () => undefined,
        onAbort: () => undefined,
        onCloseOutcome: () => undefined,
      })
      await nextTick()

      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn__tag')).toHaveLength(0)
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--lethal')).toHaveLength(0)
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--altruistic')).toHaveLength(0)

      const text = mounted.host.textContent ?? ''
      expect(text).not.toContain('Bạo Vũ Lê Hoa Châm')
      expect(text).not.toContain('Bích Hải Triều Sinh Khúc')
      expect(text).not.toMatch(/\b(100|80|55|60|92)\b/)
      mounted.cleanup()
    }

    // Also audit lowWuXing outcomes & clueWuXing for kn_05b and kn_06b: zero digits, zero manual leaks, never missing-predecessor clue!
    for (const [stepId, narrativeKey, clueKey] of [
      ['kn_05b', 'kyNgo.steps.kn_05b.outcomeLowWuXing', 'kyNgo.steps.kn_05b.clueWuXing'],
      ['kn_06b', 'kyNgo.steps.kn_06b.outcomeLowWuXing', 'kyNgo.steps.kn_06b.clueWuXing'],
    ] as const) {
      const mounted = mountComponent(KyNgoDialogueModal, {
        open: true,
        activeSpawn: null,
        outcome: {
          ok: false,
          consumedSpawn: true,
          status: 'gate_failed',
          stepId,
          chainId: stepId === 'kn_05b' ? 'kn_05_bao_vu' : 'kn_06_bich_hai',
          narrativeKey,
          clueKey,
        },
        onChoose: () => undefined,
        onAbort: () => undefined,
        onCloseOutcome: () => undefined,
      })
      await nextTick()
      const text = mounted.host.textContent ?? ''
      expect(text).not.toContain('Bạo Vũ Lê Hoa Châm')
      expect(text).not.toContain('Bích Hải Triều Sinh Khúc')
      expect(text).not.toMatch(/\d/)
      expect(mounted.host.querySelector('[data-testid="ky-ngo-clue"]')?.textContent).not.toContain('ván cờ dang dở')
      expect(mounted.host.querySelector('[data-testid="ky-ngo-clue"]')?.textContent).not.toContain('giật mất giữa đường')
      mounted.cleanup()
    }
  })

  it('KyBanCaroModal Challenge Mode hides Homestead rewards, aborts on Escape/close, and win proves wuXing is 100% unchanged end-to-end', async () => {
    const onComplete = vi.fn()
    const onChallengeResult = vi.fn<(payload: KyBanChallengeOutcome) => void>()
    const mounted = mountComponent(KyBanCaroModal, {
      aiDelayMs: 0,
      baseRoll01: 0.99,
      challengeSpec: KN06A_KY_BAN_SPEC,
      onComplete,
      onChallengeResult,
    })
    await nextTick()

    const bannerEl = mounted.host.querySelector('[data-testid="ky-ban-challenge-banner"]')
    expect(bannerEl).not.toBeNull()
    expect(bannerEl?.textContent).not.toContain('Ván Cờ Bến Nước')
    expect(mounted.host.textContent).toContain('Thanh Y Quái Khách')

    // Conceding displays outcome without Homestead rewards strip and emits failed challengeResult (never Homestead complete).
    ;(mounted.host.querySelector('[data-testid="btn-ky-ban-concede"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ky-ban-outcome-overlay"]')?.classList.contains('is-loss')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="ky-ban-result-summary"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-homestead-rewards"]')).toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]') as HTMLButtonElement).click()
    await nextTick()

    expect(onComplete).not.toHaveBeenCalled()
    expect(onChallengeResult).toHaveBeenCalledTimes(1)
    expect(onChallengeResult.mock.calls[0]?.[0]).toMatchObject({
      outcome: 'conceded',
      passed: false,
      suppressWuXingGain: true,
    })
    mounted.cleanup()

    // Pressing Escape mid-match emits aborted challengeResult.
    const onAbort = vi.fn<(payload: KyBanChallengeOutcome) => void>()
    const abortMounted = mountComponent(KyBanCaroModal, {
      aiDelayMs: 0,
      challengeSpec: KN06A_KY_BAN_SPEC,
      onChallengeResult: onAbort,
    })
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
    await nextTick()
    expect(onAbort).toHaveBeenCalledTimes(1)
    expect(onAbort.mock.calls[0]?.[0]).toMatchObject({ outcome: 'aborted', passed: false })
    abortMounted.cleanup()

    // End-to-end controller test: winning kn_06a marks kn_06a, awards ky_nghe EXP, and NEVER mutates permanent wuXing!
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore()
    hudStore.audioMuted = true
    const nowMs = 1_765_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }),
    })
    coord.startNewCharacter({
      characterName: 'LowWuXingHero',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const beforeWx = (coord.getDetachedSlices().unitStatsV3 as UnitStatsLayer0State).layer0BaseStats.wuXing
    const triggeredClips: string[] = []
    const ctrl = createWorldKyNgoController({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => ({
        dispatchCommand: () => undefined,
        triggerHeroActionClip: (clip: string) => triggeredClips.push(clip),
      } as never),
      onAfterMutation: () => undefined,
    })
    coord.forceSpawnKyNgoStepForTesting('kn_06a', { zoneId: 'town_gia_hung' })
    hudStore.syncKyNgoState(coord.getKyNgoSnapshot().activeSpawn)
    hudStore.openKyNgoModal()

    await ctrl.submitChoice('kn_06a_play_go')
    expect(triggeredClips).toContain('art_ky_nghe')
    expect(hudStore.kyNgoKyBanChallenge?.spec.suppressWuXingGain).toBe(true)
    expect(hudStore.kyNgoKyBanChallenge?.spec.hideHomesteadRewards).toBe(true)

    const outcome = await ctrl.completeKyBanChallenge({
      outcome: 'player_won',
      passed: true,
      movesCount: 11,
      suppressWuXingGain: true,
      summary: null,
    })
    expect(outcome?.status).toBe('secret_success')
    expect(coord.getKyNgoSnapshot().slice.completedStepIds).toContain('kn_06a')
    expect((coord.getDetachedSlices().unitStatsV3 as UnitStatsLayer0State).layer0BaseStats.wuXing).toBe(beforeWx)
    expect(hudStore.kyNgoKyBanChallenge).toBeNull()

    // Verify real 5-in-a-row win played directly through KyBanCaroModal Challenge Mode emits
    // outcome: 'player_won', passed: true, suppressWuXingGain: true, & wuXingBonusEstimate: 0 (NEVER Homestead complete)!
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const onWinComplete = vi.fn()
    const onWinChallenge = vi.fn<(payload: KyBanChallengeOutcome) => void>()
    const winMounted = mountComponent(KyBanCaroModal, {
      aiDelayMs: 0,
      baseRoll01: 0.99,
      challengeSpec: KN06A_KY_BAN_SPEC,
      onComplete: onWinComplete,
      onChallengeResult: onWinChallenge,
    })
    try {
      await nextTick()
      const cells = Array.from(winMounted.host.querySelectorAll<HTMLButtonElement>('.ky-cell'))
      const readDomBoard = (): KyBanStone[] =>
        cells.map((cell) => {
          const stoneEl = cell.firstElementChild
          if (!stoneEl) return 0
          return stoneEl.classList.contains('ky-stone--black') ? 1 : 2
        })
      const getNearEmpties = (board: KyBanStone[]): number[] => {
        const near = new Set<number>()
        for (let i = 0; i < board.length; i += 1) {
          if (board[i] === 0) continue
          const r0 = Math.floor(i / 15)
          const c0 = i % 15
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              const r = r0 + dr
              const c = c0 + dc
              if (r >= 0 && r < 15 && c >= 0 && c < 15 && board[r * 15 + c] === 0) near.add(r * 15 + c)
            }
          }
        }
        return [...near]
      }
      const hasImmediateWin = (board: KyBanStone[], candidates: readonly number[], stone: 1 | 2): number | null => {
        for (const i of candidates) {
          if (board[i] !== 0) continue
          board[i] = stone
          const won = findKyBanWinningLine(board)?.stone === stone
          board[i] = 0
          if (won) return i
        }
        return null
      }
      const pickBlackMove = (board: KyBanStone[], turn: number): number | null => {
        if (turn === 0) return 7 * 15 + 7
        if (turn === 1 && board[8 * 15 + 8] === 0) return 8 * 15 + 8
        const near = getNearEmpties(board)
        const winNow = hasImmediateWin(board, near, 1)
        if (winNow !== null) return winNow
        const blockNow = hasImmediateWin(board, near, 2)
        if (blockNow !== null) return blockNow
        for (const i of near) {
          board[i] = 1
          let forkWins = 0
          for (const j of near) {
            if (j === i || board[j] !== 0) continue
            board[j] = 1
            if (findKyBanWinningLine(board)?.stone === 1) forkWins += 1
            board[j] = 0
            if (forkWins >= 2) break
          }
          board[i] = 0
          if (forkWins >= 2) return i
        }
        const swapped: KyBanStone[] = board.map((s) => (s === 1 ? 2 : s === 2 ? 1 : 0))
        return chooseKyBanAiMove(swapped, () => 0.25)
      }
      for (let turn = 0; turn < 90; turn += 1) {
        if (winMounted.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]')) break
        const move = pickBlackMove(readDomBoard(), turn)
        if (move === null) break
        const btn = cells[move]
        if (!btn) break
        btn.click()
        await nextTick()
      }
      expect(winMounted.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]')).not.toBeNull()
      expect(winMounted.host.querySelector('[data-testid="ky-ban-outcome-overlay"]')?.classList.contains('is-win')).toBe(true)
      expect(winMounted.host.querySelector('[data-testid="ky-ban-homestead-rewards"]')).toBeNull()
      ;(winMounted.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]') as HTMLButtonElement).click()
      await nextTick()
      expect(onWinComplete).not.toHaveBeenCalled()
      expect(onWinChallenge).toHaveBeenCalledTimes(1)
      expect(onWinChallenge.mock.calls[0]?.[0]).toMatchObject({
        outcome: 'player_won',
        passed: true,
        suppressWuXingGain: true,
      })
      expect(onWinChallenge.mock.calls[0]?.[0].summary?.reward.wuXingBonusEstimate).toBe(0)
    } finally {
      randomSpy.mockRestore()
      winMounted.cleanup()
    }

    // Verify resetKyNgoUiState() clears all Ky Ngo challenge/combat flags on Return-to-Title.
    hudStore.openKyNgoKyBanChallenge('kn_06a_play_go', KN06A_KY_BAN_SPEC)
    hudStore.setKyNgoCombatTrialActive(true)
    expect(hudStore.isKyNgoChallengeOpen).toBe(true)
    hudStore.resetKyNgoUiState()
    expect(hudStore.isKyNgoChallengeOpen).toBe(false)
    expect(hudStore.kyNgoKyBanChallenge).toBeNull()
    expect(hudStore.kyNgoCamDaiChallenge).toBeNull()
    expect(hudStore.kyNgoCombatTrialActive).toBe(false)
  }, 15_000)

  it('CamDaiMinigameModal #6B Challenge Mode allows 1 miss (>= 92% pass), fails < 92%, and controller skips CamDai without kn_06a', async () => {
    const runChartWithMissIds = async (skipIndices: ReadonlySet<number>) => {
      let rafNow = 0
      const rafQueue: Array<(ts: number) => void> = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafQueue.push(cb)
        return rafQueue.length
      })
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
      vi.spyOn(performance, 'now').mockImplementation(() => rafNow)

      const onChallengeResult = vi.fn<(payload: CamDaiChallengeOutcome) => void>()
      const mounted = mountComponent(CamDaiMinigameModal, {
        challengeSpec: KN06B_CAM_DAI_SPEC,
        onChallengeResult,
      })
      try {
        await nextTick()
        ;(mounted.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement).click()
        await nextTick()

        // Drain 2400ms countdown frames before tracking chart elapsedMs from 0.
        for (let step = 0; step < 80 && mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]'); step += 1) {
          rafNow += 40
          const cb = rafQueue.shift()
          if (cb) cb(rafNow)
          await nextTick()
        }
        const countdownEndMs = rafNow

        const chart = getCamDaiChartByTrackId(KN06_BICH_HAI_TRIEU_SINH_TRACK_ID)
        const pressed = new Set<number>()
        const released = new Set<number>()
        for (let elapsed = 40; elapsed <= chart.durationMs + 280 && onChallengeResult.mock.calls.length === 0; elapsed += 40) {
          rafNow = countdownEndMs + elapsed
          const cb = rafQueue.shift()
          if (cb) cb(rafNow)
          chart.notes.forEach((note, idx) => {
            if (skipIndices.has(idx)) return
            const lane = CAM_DAI_LANE_DEFINITIONS[note.lane]!
            if (!pressed.has(note.id) && Math.abs(elapsed - note.hitTimeMs) <= 45) {
              pressed.add(note.id)
              window.dispatchEvent(new KeyboardEvent('keydown', { code: lane.keyCode, key: lane.keyLabel, bubbles: true }))
            }
            const releaseAt = note.hitTimeMs + note.holdDurationMs
            if (note.isHold && pressed.has(note.id) && !released.has(note.id) && elapsed >= releaseAt - 30) {
              released.add(note.id)
              window.dispatchEvent(new KeyboardEvent('keyup', { code: lane.keyCode, key: lane.keyLabel, bubbles: true }))
            }
          })
        }
        await nextTick()
        return onChallengeResult.mock.calls[0]?.[0]
      } finally {
        mounted.cleanup()
      }
    }

    // 1 miss out of 32 notes = 96.9% >= 92% -> MUST PASS (not fail-fast on 1st miss)!
    const passWith1Miss = await runChartWithMissIds(new Set([0]))
    expect(passWith1Miss?.outcome).toBe('passed')
    expect(passWith1Miss?.summary.missCount).toBe(1)
    expect(passWith1Miss?.summary.accuracyPct).toBeGreaterThanOrEqual(92)

    // 4 misses out of 32 notes = 87.5% < 92% -> MUST FAIL accuracy!
    const failWith4Misses = await runChartWithMissIds(new Set([0, 1, 2, 3]))
    expect(failWith4Misses?.outcome).toBe('failed_accuracy')
    expect(failWith4Misses?.summary.accuracyPct).toBeLessThan(92)

    // Controller test: kn_06b WITHOUT kn_06a MUST NOT open CamDaiMinigameModal; returns chained fallback directly!
    const pinia = createPinia()
    setActivePinia(pinia)
    const hudStore = useWorldHudStore()
    hudStore.audioMuted = true
    const nowMs = 1_765_000_000_000
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => 0 }),
    })
    coord.startNewCharacter({
      characterName: 'MoonlitNoPrev',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const ctrl = createWorldKyNgoController({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => null,
      onAfterMutation: () => undefined,
    })
    coord.forceSpawnKyNgoStepForTesting('kn_06b', { zoneId: 'tieu_vien_gia_vien' })
    hudStore.syncKyNgoState(coord.getKyNgoSnapshot().activeSpawn)
    hudStore.openKyNgoModal()

    const fb = await ctrl.submitChoice('kn_06b_harmonize_tide')
    expect(hudStore.kyNgoCamDaiChallenge).toBeNull()
    expect(fb?.status).toBe('normal_fallback')
    expect(fb?.awardedScrollId).toBeUndefined()
  })

  it('hides the [E] interactable Ky Ngo encounter spot while #5A robber ambush combat trial is active', () => {
    const now = 1_765_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'Ambush5aPromptTest',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = 'road_so_cap_giang_nam'
    if (!slices.world.unlockedZoneIds.includes('road_so_cap_giang_nam')) {
      slices.world.unlockedZoneIds.push('road_so_cap_giang_nam')
    }
    session.restoreAndSettle({ version: 3, savedAtMs: now + 1000, slices }, now + 1000)
    session.forceSpawnKyNgoStepForTesting('kn_05a', { zoneId: 'road_so_cap_giang_nam' })

    expect(
      resolveCurrentZoneActiveEncounterSpots(session, 'noon', 'clear').some(
        (s) => s.encounterId === 'ky_ngo:kn_05a',
      ),
    ).toBe(true)

    expect(session.startKyNgoCombatTrial('kn_05a_reclaim_blueprint').ok).toBe(true)
    expect(
      resolveCurrentZoneActiveEncounterSpots(session, 'noon', 'clear').some(
        (s) => s.encounterId === 'ky_ngo:kn_05a',
      ),
    ).toBe(false)
  })
})
