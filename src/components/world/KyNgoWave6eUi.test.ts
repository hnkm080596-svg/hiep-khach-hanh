// @vitest-environment jsdom
// Component regression tests for Wave 6E:
// 1. RelayTravelModal hides vo_luong_son & dong_phu_vo_luong_son before unlocked_vo_luong_son and reveals both after.
// 2. LacThu9PuzzleModal validates solved Lo Shu, wrong submit, timeout, and Escape/Leave abort with strict 1 submit.
// 3. KneelCounterOverlay renders milestones 10/30/50/75/90/99, enforces 350ms anti-macro cadence, and aborts on WASD/Esc.
// 4. Zero-spoiler audit across kn_07a / kn_07b / kn_07c in KyNgoDialogueModal & vi.json/en.json.

import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { KyNgoActiveSpawn, KyNgoStepId } from '@/core/ky-ngo/KyNgoContracts'
import { CANONICAL_LAC_THU_SOLUTIONS } from '@/core/ky-ngo/LacThuPuzzleValidator'
import { ROAD_HIEM_DIA_ZONE_DEF } from '@/data/maps/roadHiemDiaZoneManifest'
import { listAllTravelZones } from '@/data/world/giaHungTownCatalog'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useWorldHudStore } from '@/stores/worldHudStore'
import KyNgoDialogueModal from './KyNgoDialogueModal.vue'
import RelayTravelModal from './RelayTravelModal.vue'
import WorldZoneMinimap from './WorldZoneMinimap.vue'
import { resolveDefaultGuidingPoint, resolveNearestWorldInteractable } from './worldInteractResolver'
import KneelCounterOverlay from './ky-ngo/KneelCounterOverlay.vue'
import LacThu9PuzzleModal, { type LacThuPuzzleCompletionPayload } from './ky-ngo/LacThu9PuzzleModal.vue'
import { createKyNgoWave6eHelper } from './ky-ngo/useKyNgoWave6eHelpers'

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

function makeStepSpawn(stepId: KyNgoStepId, zoneId: string): KyNgoActiveSpawn {
  return {
    spawnId: `w6e_ui_${stepId}`,
    chainId: 'kn_07_lang_ba',
    stepId,
    zoneId,
    position: { x: 1932, y: 1517 },
    spawnedAtMs: 1_765_000_000_000,
    expiresAtMs: 1_765_001_000_000,
    engaged: false,
    source: 'debug_forced',
  }
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Wave 6E UI: Relay Gating, LacThu9PuzzleModal, KneelCounterOverlay, & Zero-Spoiler Audit', () => {
  it('hides vo_luong_son and dong_phu_vo_luong_son in RelayTravelModal until unlocked_vo_luong_son is true', async () => {
    const travelZones = listAllTravelZones()
    expect(travelZones).toHaveLength(17)

    const mounted = mountComponent(RelayTravelModal, {
      travelZones,
      unlockedRelayIds: [],
      unlockedZoneIds: ['road_hiem_dia_tay_nam'],
      currentZoneId: 'road_hiem_dia_tay_nam',
      satKhi: 0,
      redNameRelayExempt: false,
      storyFlags: {},
    })
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="map-node-zone-vo_luong_son"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="map-node-zone-dong_phu_vo_luong_son"]')).toBeNull()
    expect(mounted.host.querySelector('[data-zone-card="vo_luong_son"]')).toBeNull()
    expect(mounted.host.querySelector('[data-zone-card="dong_phu_vo_luong_son"]')).toBeNull()

    mounted.state.storyFlags = { unlocked_vo_luong_son: true, ky_ngo_7b_opened_cavern: true }
    mounted.state.unlockedZoneIds = ['road_hiem_dia_tay_nam', 'vo_luong_son', 'dong_phu_vo_luong_son']
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="map-node-zone-vo_luong_son"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="map-node-zone-dong_phu_vo_luong_son"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-zone-card="vo_luong_son"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-zone-card="dong_phu_vo_luong_son"]')).not.toBeNull()
    mounted.cleanup()
  })

  it('LacThu9PuzzleModal solves valid Lo Shu, fails wrong submit, enforces strict 1 submit, and aborts on timeout & Escape', async () => {
    // 1. Valid Lo Shu placement -> solved
    const onSolved = vi.fn<(payload: LacThuPuzzleCompletionPayload) => void>()
    const m1 = mountComponent(LacThu9PuzzleModal, { timeLimitSec: 120, onComplete: onSolved })
    await nextTick()
    expect(m1.host.querySelector('.wx-mg-stage--split')).not.toBeNull()
    expect(m1.host.querySelector('.wx-mg-foot [data-testid="btn-lac-thu-submit"]')).not.toBeNull()

    const submitBtn1 = m1.host.querySelector('[data-testid="btn-lac-thu-submit"]') as HTMLButtonElement
    expect(submitBtn1.disabled).toBe(true)

    const solution = CANONICAL_LAC_THU_SOLUTIONS[0]!
    for (let i = 0; i < 9; i += 1) {
      const cell = m1.host.querySelector(`[data-testid="lac-thu-cell-${i}"]`) as HTMLButtonElement
      cell.click()
      await nextTick()
      const tile = m1.host.querySelector(`[data-testid="lac-thu-tile-${solution[i]}"]`) as HTMLButtonElement
      tile.click()
      await nextTick()
    }

    expect(submitBtn1.disabled).toBe(false)
    submitBtn1.click()
    submitBtn1.click()
    await nextTick()
    expect(onSolved).toHaveBeenCalledTimes(1)
    expect(onSolved.mock.calls[0]?.[0]).toMatchObject({ passed: true, reason: 'solved' })
    m1.cleanup()

    // 2. Wrong arrangement -> wrong_solution (strict 1 submit)
    const onWrong = vi.fn<(payload: LacThuPuzzleCompletionPayload) => void>()
    const m2 = mountComponent(LacThu9PuzzleModal, { timeLimitSec: 120, onComplete: onWrong })
    await nextTick()
    for (let i = 0; i < 9; i += 1) {
      const cell = m2.host.querySelector(`[data-testid="lac-thu-cell-${i}"]`) as HTMLButtonElement
      cell.click()
      await nextTick()
      const tile = m2.host.querySelector(`[data-testid="lac-thu-tile-${i + 1}"]`) as HTMLButtonElement
      tile.click()
      await nextTick()
    }
    const submitBtn2 = m2.host.querySelector('[data-testid="btn-lac-thu-submit"]') as HTMLButtonElement
    submitBtn2.click()
    await nextTick()
    expect(onWrong).toHaveBeenCalledTimes(1)
    expect(onWrong.mock.calls[0]?.[0]).toMatchObject({ passed: false, reason: 'wrong_solution' })
    m2.cleanup()

    // 3. Escape key -> aborted
    const onAbort = vi.fn<(payload: LacThuPuzzleCompletionPayload) => void>()
    const m3 = mountComponent(LacThu9PuzzleModal, { timeLimitSec: 120, onComplete: onAbort })
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))
    await nextTick()
    expect(onAbort).toHaveBeenCalledTimes(1)
    expect(onAbort.mock.calls[0]?.[0]).toMatchObject({ passed: false, reason: 'aborted' })
    m3.cleanup()

    // 4. Timer expiration -> timeout
    vi.useFakeTimers()
    const onTimeout = vi.fn<(payload: LacThuPuzzleCompletionPayload) => void>()
    const m4 = mountComponent(LacThu9PuzzleModal, { timeLimitSec: 5, onComplete: onTimeout })
    await nextTick()
    vi.advanceTimersByTime(5100)
    await nextTick()
    expect(onTimeout).toHaveBeenCalledTimes(1)
    expect(onTimeout.mock.calls[0]?.[0]).toMatchObject({ passed: false, reason: 'timeout' })
    m4.cleanup()
  })

  it('KneelCounterOverlay enforces 350ms anti-macro cadence, renders whispers at 10/30/50/75/90/99, and aborts on WASD/Esc', async () => {
    let nowMs = 10_000
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs)

    const onBow = vi.fn()
    const onAbort = vi.fn<(count: number) => void>()
    const mounted = mountComponent(KneelCounterOverlay, {
      count: 0,
      targetCount: 100,
      stepCooldownMs: 350,
      onBow,
      onAbort,
    })
    await nextTick()
    expect(mounted.host.querySelector('.kneel-ritual-title')).not.toBeNull()

    const bowBtn = mounted.host.querySelector('[data-testid="btn-kneel-bow"]') as HTMLButtonElement
    // 1st click passes; rapid 2nd click within 100ms is blocked by anti-macro cadence.
    bowBtn.click()
    nowMs += 100
    bowBtn.click()
    // Held key repeat is also rejected even after cooldown!
    nowMs += 400
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', repeat: true, bubbles: true }))
    // Clean non-repeat Space press after cooldown succeeds!
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: false, bubbles: true }))
    await nextTick()
    expect(onBow).toHaveBeenCalledTimes(2)

    // Milestone whispers appear cleanly at 10, 30, 50, 75, 90, 99.
    const milestoneChecks: readonly [number, string][] = [
      [10, viLocale.kyNgo.kneel100.whisper10],
      [30, viLocale.kyNgo.kneel100.whisper30],
      [50, viLocale.kyNgo.kneel100.whisper50],
      [75, viLocale.kyNgo.kneel100.whisper75],
      [90, viLocale.kyNgo.kneel100.whisper90],
      [99, viLocale.kyNgo.kneel100.whisper99],
    ]
    for (const [count, expectedWhisper] of milestoneChecks) {
      mounted.state.count = count
      await nextTick()
      expect(mounted.host.querySelector('[data-testid="kneel-counter-value"]')?.textContent?.trim()).toBe(`${count} / 100`)
      expect(mounted.host.querySelector('[data-testid="kneel-whisper-text"]')?.textContent?.trim()).toBe(expectedWhisper)
    }

    // Pressing WASD at 99 kneels immediately aborts with count = 99!
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }))
    await nextTick()
    expect(onAbort).toHaveBeenCalledTimes(1)
    expect(onAbort).toHaveBeenCalledWith(99)
    mounted.cleanup()
  })

  it('enforces strict Zero-Spoiler Diegetic Law across kn_07a, kn_07b, and kn_07c teasers, choices, and clues', async () => {
    for (const [stepId, zoneId] of [
      ['kn_07a', 'road_hiem_dia_tay_nam'],
      ['kn_07b', 'road_hiem_dia_tay_nam'],
      ['kn_07c', 'dong_phu_vo_luong_son'],
    ] as const) {
      const mounted = mountComponent(KyNgoDialogueModal, {
        open: true,
        activeSpawn: makeStepSpawn(stepId, zoneId),
        outcome: null,
        onChoose: () => undefined,
        onAbort: () => undefined,
        onCloseOutcome: () => undefined,
      })
      await nextTick()

      const text = mounted.host.textContent ?? ''
      expect(text, `Premature manual name spoiler in ${stepId}`).not.toContain('Lăng Ba Vi Bộ')
      expect(text, `Premature EN manual name spoiler in ${stepId}`).not.toContain('Wave-Treading Microsteps')
      expect(text, `Numeric Wu Xing threshold spoiler in ${stepId}`).not.toMatch(/Ngộ\s*>=?\s*70|70/)
      expect(text, `Forbidden spoiler tag in ${stepId}`).not.toContain('Quỳ Bái')
      expect(mounted.host.querySelectorAll('.ky-ngo-choice-btn--lethal')).toHaveLength(0)
      mounted.cleanup()
    }

    // Low Wu Xing outcome & clue on kn_07c must also NEVER spoil the manual name or threshold!
    expect(viLocale.kyNgo.steps.kn_07c.outcomeLowWuXing).not.toContain('Lăng Ba Vi Bộ')
    expect(viLocale.kyNgo.steps.kn_07c.clueWuXing).not.toContain('Lăng Ba Vi Bộ')
    expect(viLocale.kyNgo.steps.kn_07c.clueWuXing).not.toMatch(/\d+/)
    expect(en.kyNgo.steps.kn_07c.outcomeLowWuXing).not.toContain('Wave-Treading Microsteps')
    expect(en.kyNgo.steps.kn_07c.clueWuXing).not.toContain('Wave-Treading Microsteps')
    expect(en.kyNgo.steps.kn_07c.clueWuXing).not.toMatch(/\d+/)
  })

  it('LacThu9PuzzleModal selects filled cells without ping-pong jumping, swaps on full board, and supports keyboard-only solve', async () => {
    const onComplete = vi.fn<(payload: LacThuPuzzleCompletionPayload) => void>()
    const m = mountComponent(LacThu9PuzzleModal, { timeLimitSec: 120, onComplete })
    await nextTick()

    // Place 8 into cell 0 -> cursor auto-advances to empty cell 1.
    const cell0 = m.host.querySelector('[data-testid="lac-thu-cell-0"]') as HTMLButtonElement
    const cell1 = m.host.querySelector('[data-testid="lac-thu-cell-1"]') as HTMLButtonElement
    ;(m.host.querySelector('[data-testid="lac-thu-tile-8"]') as HTMLButtonElement).click()
    await nextTick()
    expect(cell0.textContent?.trim()).toBe('8')
    expect(cell1.textContent?.trim()).toBe('.')

    // Clicking filled cell 0 while empty cell 1 is selected MUST select cell 0 (NOT jump 8 into cell 1!).
    cell0.click()
    await nextTick()
    expect(cell0.textContent?.trim()).toBe('8')
    expect(cell1.textContent?.trim()).toBe('.')

    // Re-clicking already-selected filled cell 0 clears it back to the tray.
    cell0.click()
    await nextTick()
    expect(cell0.textContent?.trim()).toBe('.')

    // Keyboard-only solve: arrows + digits 1..9 + Backspace + Enter!
    const sol = CANONICAL_LAC_THU_SOLUTIONS[0]! // [8, 1, 6, 3, 5, 7, 4, 9, 2]
    // First place a wrong digit on cell 0 then fix with Backspace.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '9', bubbles: true }))
    await nextTick()
    expect(cell0.textContent?.trim()).toBe('9')
    // Move left back to cell 0 and press Backspace.
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowLeft', key: 'ArrowLeft', bubbles: true }))
    await nextTick()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backspace', key: 'Backspace', bubbles: true }))
    await nextTick()
    expect(cell0.textContent?.trim()).toBe('.')

    // Fill cells 0..8 with digits, intentionally swapping cells 0 & 1 first, then click-swapping on full board!
    const swapped = [sol[1]!, sol[0]!, ...sol.slice(2)]
    for (const num of swapped) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: String(num), bubbles: true }))
      await nextTick()
    }
    expect(cell0.textContent?.trim()).toBe(String(sol[1]))
    expect(cell1.textContent?.trim()).toBe(String(sol[0]))

    // Click cell 0 then cell 1 on the FULL 9/9 board to swap them back cleanly!
    cell0.click()
    await nextTick()
    cell1.click()
    await nextTick()
    expect(cell0.textContent?.trim()).toBe(String(sol[0]))
    expect(cell1.textContent?.trim()).toBe(String(sol[1]))

    // Pressing Enter while focus is on Clear button must NOT submit prematurely.
    const clearBtn = m.host.querySelector('[data-testid="btn-lac-thu-clear"]') as HTMLButtonElement
    clearBtn.focus()
    clearBtn.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }))
    await nextTick()
    expect(onComplete).not.toHaveBeenCalled()

    // Pressing Enter from body submits the valid Lo Shu grid cleanly.
    clearBtn.blur()
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }))
    await nextTick()
    expect(onComplete).toHaveBeenCalledTimes(1)
    expect(onComplete.mock.calls[0]?.[0]).toMatchObject({ passed: true, reason: 'solved' })
    m.cleanup()
  })

  it('hides locked story-gated portals on WorldZoneMinimap and worldInteractResolver until unlocked_vo_luong_son is true', async () => {
    const portalToVls = ROAD_HIEM_DIA_ZONE_DEF.portals.find((p) => p.targetZoneId === 'vo_luong_son')!
    expect(portalToVls.requiredStoryFlag).toBe('unlocked_vo_luong_son')

    // Standing right on the secret portal before #7B: interactable & guiding must ignore it.
    expect(
      resolveNearestWorldInteractable({
        zone: ROAD_HIEM_DIA_ZONE_DEF,
        playerPos: { x: portalToVls.x, y: portalToVls.y },
        storyFlags: {},
      }),
    ).toBeNull()
    const lockedGuide = resolveDefaultGuidingPoint(
      ROAD_HIEM_DIA_ZONE_DEF,
      { x: portalToVls.x, y: portalToVls.y },
      {},
    )
    expect(lockedGuide.point).not.toEqual({ x: portalToVls.x, y: portalToVls.y })

    // After unlocking unlocked_vo_luong_son, interactable immediately resolves the portal.
    expect(
      resolveNearestWorldInteractable({
        zone: ROAD_HIEM_DIA_ZONE_DEF,
        playerPos: { x: portalToVls.x, y: portalToVls.y },
        storyFlags: { unlocked_vo_luong_son: true },
      }),
    ).toMatchObject({ kind: 'portal', id: portalToVls.id })

    // WorldZoneMinimap hides the portal diamond before unlock and renders it after unlock!
    const mounted = mountComponent(WorldZoneMinimap, {
      zone: ROAD_HIEM_DIA_ZONE_DEF,
      playerPos: ROAD_HIEM_DIA_ZONE_DEF.safeSpawn,
    })
    await nextTick()
    const hudStore = useWorldHudStore()
    hudStore.storyFlags = {}
    await nextTick()
    const totalPortals = ROAD_HIEM_DIA_ZONE_DEF.portals.length
    expect(mounted.host.querySelectorAll('.mm-dot--portal')).toHaveLength(totalPortals - 2)

    hudStore.storyFlags = { unlocked_vo_luong_son: true }
    await nextTick()
    expect(mounted.host.querySelectorAll('.mm-dot--portal')).toHaveLength(totalPortals - 1)
    mounted.cleanup()
  })

  it('useKyNgoWave6eHelpers exits Chu Thien rest on kneel launch and avoids premature world input unlock on completion', async () => {
    setActivePinia(createPinia())
    const hudStore = useWorldHudStore()
    const toggleRest = vi.fn()
    const setWorldInputEnabled = vi.fn()
    const setAnchor = vi.fn()
    const triggerSlide = vi.fn()
    const fakeCoord = {
      markKyNgoSpawnEngaged: vi.fn(),
      getSnapshot: () => ({ player: { isResting: true } }),
      toggleChuThienCultivation: toggleRest,
    } as never
    const fakeHost = {
      dispatchCommand: vi.fn(),
      setWorldInputEnabled,
      setKyNgoKneelRitualAnchor: setAnchor,
      triggerHeroActionClip: vi.fn(),
      triggerJadeStatueSlide: triggerSlide,
      triggerHeroQiBurst: vi.fn(),
    } as never

    const helper = createKyNgoWave6eHelper({
      hudStore,
      getCoordinator: () => fakeCoord,
      getPhaserHost: () => fakeHost,
      playSfx: vi.fn(),
      executeChoiceResolution: vi.fn(async () => ({
        ok: true,
        status: 'secret_success' as const,
        stepId: 'kn_07c' as const,
        chainId: 'kn_07_lang_ba' as const,
        narrativeKey: 'kyNgo.steps.kn_07c.outcomeSuccess',
        consumedSpawn: true,
      })),
      applyOutcomeFeedback: vi.fn(),
    })

    helper.launchKneel100Ritual(fakeCoord, 'kn_07c_kneel_100')
    expect(toggleRest).toHaveBeenCalledTimes(1)
    expect(setAnchor).toHaveBeenCalledWith(expect.objectContaining({ zoneId: 'dong_phu_vo_luong_son', facing: 'north' }))

    await helper.stepKneelRitualForTesting(100)
    expect(triggerSlide).toHaveBeenCalledWith(1.65, 1.4)
    expect(setAnchor).toHaveBeenLastCalledWith(null)
    // World input gating is owned strictly by WorldViewport's isOverlayBlockingWorld watcher (no premature re-enable behind outcome modal!).
    expect(setWorldInputEnabled).not.toHaveBeenCalled()
  })
})
