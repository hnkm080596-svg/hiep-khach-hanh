// @vitest-environment jsdom
// Component regression tests for Wave 6C:
// 1. Zero-spoiler KyNgoDialogueModal (ZERO spoiler badges, ZERO --lethal/--altruistic modifier classes,
//    and zero numeric Wu Xing/Fu Yuan thresholds leaked in clues across vi.json & en.json).
// 2. CamDaiMinigameModal Challenge Mode (fail-fast on 1st miss, abort on Esc/close, 100% Full Combo pass).
// 3. CombatVitalsHud displays player-internal-injury-chip cleanly.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  KN03_DOAN_HON_CAM_TRACK_ID,
  type CamDaiChallengeOutcome,
  type CamDaiChallengeSpec,
} from '@/core/homestead/CamDaiChallengeCharts'
import { CAM_DAI_LANE_DEFINITIONS, getCamDaiChartByTrackId } from '@/core/homestead/CamDaiRhythmEngine'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import type { KyNgoActiveSpawn, KyNgoStepId } from '@/core/ky-ngo/KyNgoContracts'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CombatVitalsHud from './CombatVitalsHud.vue'
import KyNgoDialogueModal from './KyNgoDialogueModal.vue'
import CamDaiMinigameModal from './homestead/CamDaiMinigameModal.vue'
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
  const app = createApp({
    render: () => h(component, state),
  })
  app.use(pinia)
  app.use(i18n)
  app.mount(host)
  return {
    host,
    state,
    cleanup: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeSpawn(stepId: KyNgoStepId): KyNgoActiveSpawn {
  return {
    spawnId: `test_w6c_${stepId}`,
    chainId:
      stepId === 'kn_03'
        ? 'kn_03_that_luat'
        : stepId.startsWith('kn_04')
          ? 'kn_04_than_chieu'
          : stepId === 'kn_07c'
            ? 'kn_07_lang_ba'
            : stepId === 'kn_05a'
              ? 'kn_05_bao_vu'
              : 'kn_01_van_doc',
    stepId,
    zoneId: 'town_gia_hung',
    position: { x: 2380, y: 1325 },
    spawnedAtMs: 1_760_000_000_000,
    expiresAtMs: 1_760_001_000_000,
    engaged: false,
    source: 'debug_forced',
  }
}

const KN03_CHALLENGE_SPEC: CamDaiChallengeSpec = {
  lockedTrackId: KN03_DOAN_HON_CAM_TRACK_ID,
  failFastOnFirstMiss: true,
  zeroHomesteadCost: true,
  hideHomesteadRewards: true,
  abortCountsAsFail: true,
  bannerTitleKey: 'kyNgo.camDai.bannerTitle',
  bannerSubKey: 'kyNgo.camDai.bannerSub',
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Wave 6C UI Regression: Zero-Spoiler KyNgoDialogueModal, CamDai Challenge Mode, & Internal Injury HUD', () => {
  it('renders ZERO spoiler badges and ZERO --lethal/--altruistic classes across all Ky Ngo encounter archetypes', async () => {
    for (const stepId of ['kn_01', 'kn_03', 'kn_04a', 'kn_04b', 'kn_05a', 'kn_07c'] as const) {
      const mounted = mountComponent(KyNgoDialogueModal, {
        open: true,
        activeSpawn: makeSpawn(stepId),
        outcome: null,
        onChoose: () => undefined,
        onAbort: () => undefined,
        onCloseOutcome: () => undefined,
      })
      await nextTick()

      // Strictly zero spoiler tags or red/green choice hint classes!
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn__tag')).toHaveLength(0)
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--lethal')).toHaveLength(0)
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--altruistic')).toHaveLength(0)
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--secret')).toHaveLength(0)

      const text = mounted.host.textContent ?? ''
      expect(text).not.toContain('Nguy Hiểm')
      expect(text).not.toContain('Thiện Duyên')
      expect(text).not.toContain('Quỳ Bái')
      expect(text).not.toContain('Uống Rượu')
      mounted.cleanup()
    }

    // Also verify zero numeric stat threshold spoilers remain in any step clue across vi.json & en.json!
    for (const [stepId, stepCopy] of Object.entries(viLocale.kyNgo.steps)) {
      const clue = (stepCopy as { clue?: string }).clue ?? ''
      expect(clue, `Numeric stat spoiler in vi.json kyNgo.steps.${stepId}.clue: ${clue}`).not.toMatch(/\d+/)
    }
    for (const [stepId, stepCopy] of Object.entries(en.kyNgo.steps)) {
      const clue = (stepCopy as { clue?: string }).clue ?? ''
      expect(clue, `Numeric stat spoiler in en.json kyNgo.steps.${stepId}.clue: ${clue}`).not.toMatch(/\d+/)
    }
  })

  it('CamDaiMinigameModal Challenge Mode hides Homestead pickers and fails fast on the 1st missed note', async () => {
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
      challengeSpec: KN03_CHALLENGE_SPEC,
      onChallengeResult,
    })
    try {
      await nextTick()

      expect(mounted.host.querySelector('[data-testid="cam-dai-challenge-banner"]')).not.toBeNull()
      expect(mounted.host.querySelector('[data-testid="cam-dai-track-picker"]')).toBeNull()
      expect(mounted.host.querySelector('[data-testid="cam-dai-difficulty-picker"]')).toBeNull()
      // Ready phase must NOT render the live playing performance strip or incense bar prematurely.
      expect(mounted.host.querySelector('.cam-perf-strip')).toBeNull()
      expect(mounted.host.querySelector('.cam-incense-bar')).toBeNull()

      // Start performance: enters 2400ms countdown first, then live playing strip appears cleanly.
      const startBtn = mounted.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement
      startBtn.click()
      await nextTick()
      expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).not.toBeNull()

      for (let step = 0; step < 80 && mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]'); step += 1) {
        rafNow += 45
        const cb = rafQueue.shift()
        if (cb) cb(rafNow)
        await nextTick()
      }
      expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).toBeNull()
      expect(mounted.host.querySelector('.cam-perf-strip')).not.toBeNull()
      expect(mounted.host.querySelector('.cam-incense-bar')).not.toBeNull()

      for (let step = 0; step < 120 && onChallengeResult.mock.calls.length === 0; step += 1) {
        rafNow += 45
        const cb = rafQueue.shift()
        if (cb) cb(rafNow)
        await nextTick()
      }

      expect(onChallengeResult).toHaveBeenCalledTimes(1)
      expect(onChallengeResult.mock.calls[0]?.[0].outcome).toBe('failed_miss')
      expect(onChallengeResult.mock.calls[0]?.[0].summary.missCount).toBeGreaterThanOrEqual(1)
    } finally {
      mounted.cleanup()
    }
  })

  it('CamDaiMinigameModal Challenge Mode emits aborted on Escape and passed on 100% Full Combo clean finish', async () => {
    // 1. Escape key mid-challenge emits outcome: 'aborted'.
    const onAbortResult = vi.fn<(payload: CamDaiChallengeOutcome) => void>()
    const abortMounted = mountComponent(CamDaiMinigameModal, {
      challengeSpec: KN03_CHALLENGE_SPEC,
      onChallengeResult: onAbortResult,
    })
    try {
      await nextTick()
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
      await nextTick()
      expect(onAbortResult).toHaveBeenCalledTimes(1)
      expect(onAbortResult.mock.calls[0]?.[0].outcome).toBe('aborted')
    } finally {
      abortMounted.cleanup()
    }

    // 2. 100% Full Combo clean play through all notes of kn03_doan_hon_cam emits outcome: 'passed' with missCount === 0!
    let rafNow = 0
    const rafQueue: Array<(ts: number) => void> = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)
    vi.spyOn(performance, 'now').mockImplementation(() => rafNow)

    const onPassResult = vi.fn<(payload: CamDaiChallengeOutcome) => void>()
    const passMounted = mountComponent(CamDaiMinigameModal, {
      challengeSpec: KN03_CHALLENGE_SPEC,
      onChallengeResult: onPassResult,
    })
    try {
      await nextTick()
      const startBtn = passMounted.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement
      startBtn.click()
      await nextTick()

      // Drain 2400ms countdown frames before tracking chart elapsedMs from 0.
      for (let step = 0; step < 80 && passMounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]'); step += 1) {
        rafNow += 40
        const cb = rafQueue.shift()
        if (cb) cb(rafNow)
        await nextTick()
      }
      expect(passMounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).toBeNull()
      const countdownEndMs = rafNow

      const chart = getCamDaiChartByTrackId(KN03_DOAN_HON_CAM_TRACK_ID)
      const triggeredPress = new Set<number>()
      const triggeredRelease = new Set<number>()
      for (let elapsed = 40; elapsed <= chart.durationMs + 250 && onPassResult.mock.calls.length === 0; elapsed += 40) {
        rafNow = countdownEndMs + elapsed
        const cb = rafQueue.shift()
        if (cb) cb(rafNow)
        for (const note of chart.notes) {
          const lane = CAM_DAI_LANE_DEFINITIONS[note.lane]!
          if (!triggeredPress.has(note.id) && Math.abs(elapsed - note.hitTimeMs) <= 45) {
            triggeredPress.add(note.id)
            window.dispatchEvent(new KeyboardEvent('keydown', { code: lane.keyCode, key: lane.keyLabel, bubbles: true }))
          }
          const releaseAt = note.hitTimeMs + note.holdDurationMs
          if (note.isHold && triggeredPress.has(note.id) && !triggeredRelease.has(note.id) && elapsed >= releaseAt - 30) {
            triggeredRelease.add(note.id)
            window.dispatchEvent(new KeyboardEvent('keyup', { code: lane.keyCode, key: lane.keyLabel, bubbles: true }))
          }
        }
      }
      await nextTick()

      expect(onPassResult).toHaveBeenCalledTimes(1)
      const passPayload = onPassResult.mock.calls[0]?.[0]
      expect(passPayload?.outcome).toBe('passed')
      expect(passPayload?.summary.missCount).toBe(0)
      expect((passPayload?.summary.perfectCount ?? 0) + (passPayload?.summary.goodCount ?? 0)).toBe(chart.notes.length)
    } finally {
      passMounted.cleanup()
    }
  })

  it('displays player-internal-injury-chip in CombatVitalsHud when worldHudStore reports active internal injury', async () => {
    const mounted = mountComponent(CombatVitalsHud, {
      playerDisplayName: 'Wave6C Hero',
      hp: 500,
      maxHp: 1000,
      mp: 120,
      maxMp: 200,
      ward: 0,
      earthArmor: 0,
      alive: true,
      isInCombat: false,
      isResting: false,
      autoCombatEnabled: false,
      combatExp: 0,
      insightPool: 0,
      chuThienRemainderSeconds: 0,
    })
    const hudStore = useWorldHudStore()
    hudStore.playerInternalInjuryRemainingSec = 6
    await nextTick()

    const chip = mounted.host.querySelector('[data-testid="player-internal-injury-chip"]')
    expect(chip).not.toBeNull()
    expect(chip?.textContent).toContain(viLocale.hud.internalInjury)
    expect(chip?.textContent).toContain('6s')

    hudStore.playerInternalInjuryRemainingSec = 0
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="player-internal-injury-chip"]')).toBeNull()
    mounted.cleanup()
  })

  it('hides the [E] interactable Ky Ngo encounter spot while #4B ambush combat trial is active', () => {
    const now = 1_760_000_000_000
    const session = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => now, monotonicNow: () => 0 }),
    })
    session.startNewCharacter({
      characterName: 'AmbushPromptTest',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    const slices = session.getDetachedSlices()
    slices.world.currentZoneId = 'road_hiem_dia_tay_nam'
    if (!slices.world.unlockedZoneIds.includes('road_hiem_dia_tay_nam')) {
      slices.world.unlockedZoneIds.push('road_hiem_dia_tay_nam')
    }
    session.restoreAndSettle({ version: 3, savedAtMs: now + 1000, slices }, now + 1000)
    session.forceSpawnKyNgoStepForTesting('kn_04b', { zoneId: 'road_hiem_dia_tay_nam' })

    // Before combat starts, kn_04b is interactable via [E].
    const beforeSpots = resolveCurrentZoneActiveEncounterSpots(session, 'dusk', 'clear')
    expect(beforeSpots.some((s) => s.encounterId === 'ky_ngo:kn_04b')).toBe(true)

    // Once ambush combat wave starts, kn_04b [E] prompt is hidden so it never clutters combat HUD.
    expect(session.startKyNgoCombatTrial('kn_04b_defend_prisoner').ok).toBe(true)
    const duringSpots = resolveCurrentZoneActiveEncounterSpots(session, 'dusk', 'clear')
    expect(duringSpots.some((s) => s.encounterId === 'ky_ngo:kn_04b')).toBe(false)
  })
})
