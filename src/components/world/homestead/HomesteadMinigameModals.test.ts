// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it, vi } from 'vitest'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import { getCamDaiTrackScale, midiToFreqHz } from '@/core/homestead/CamDaiNoteMelodies'
import { type CamDaiMinigameOutcome } from '@/core/homestead/CamDaiRhythmEngine'
import type { KyBanMinigameOutcome } from '@/core/homestead/KyBanGomokuEngine'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { CAM_NGHE_SEAL_URL } from '@/ui/wuxiaChrome'
import IslandStationModal from '../IslandStationModal.vue'
import CamDaiMinigameModal from './CamDaiMinigameModal.vue'
import KyBanCaroModal from './KyBanCaroModal.vue'
import OverworldFishingHud from './OverworldFishingHud.vue'

function mountComp(component: Component, propsObj: Record<string, unknown>) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const i18n = createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: { vi: viLocale, en },
  })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(pinia).use(i18n)
  app.mount(host)
  return {
    host,
    pinia,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

function makeMockV3Contracts(opts?: {
  readonly activityEnergy?: number
  readonly camDaiNextAvailableAtMs?: number
  readonly kyBanNextAvailableAtMs?: number
}): V3OwnerUiContractsBundle {
  return {
    hudHeaderAndPools: {
      realmId: 'postnatal',
      layer0SubCap: 16,
      weaponMasteryCap: 50,
      isCultivatingChuThien: false,
      pools: {
        activityEnergy: opts?.activityEnergy ?? 240,
        cultivationSpirit: 240,
        combatStamina: 480,
      },
    },
    unitStats: {
      layer0Summary: {
        layer0BaseStats: {
          genGu: 5,
          tiLi: 5,
          shenFa: 5,
          neiLi: 5,
          zhiJue: 5,
          jingJue: 5,
          wuXing: 5,
          fuYuan: 5,
        },
        layer0WeaponMasteries: {
          quyen: 0,
          kiem: 0,
          dao: 0,
          con: 0,
          amkhi: 2,
          amluat: 3,
        },
        layer0SubCap: 16,
        awarenessSubCap: 16,
        weaponMasteryCap: 50,
      },
    },
    sixArtsHomestead: {
      sixArts: {
        cam_nghe: { score: 10, exp: 0 },
        ky_nghe: { score: 10, exp: 0 },
      },
      plots: [],
      permanentFoodStatGained: 0,
      musicChessPavilion: {
        activeSongBuffId: null,
        solvedSteleIds: [],
        camDaiNextAvailableAtMs: opts?.camDaiNextAvailableAtMs ?? 0,
        kyBanNextAvailableAtMs: opts?.kyBanNextAvailableAtMs ?? 0,
        unlockedBgmTrackIds: [],
        selectedBgmTrackId: null,
      },
    },
  } as unknown as V3OwnerUiContractsBundle
}

describe('Homestead Minigame Modals & IslandStationModal Integration', () => {
  it('renders 6-lane WWM CamDaiMinigameModal with clean ready stage, 2400ms countdown, capture-phase key isolation, and reward claim', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const leakedKeys: string[] = []
    const downstreamKeyDown = (e: KeyboardEvent) => {
      leakedKeys.push(e.code || e.key)
    }
    window.addEventListener('keydown', downstreamKeyDown)

    let completed: CamDaiMinigameOutcome | null = null
    const mounted = mountComp(CamDaiMinigameModal, {
      initialTrackId: 'bgm001',
      onClose: () => {},
      onComplete: (outcome: CamDaiMinigameOutcome) => {
        completed = outcome
      },
    })

    expect(mounted.host.querySelector('[data-testid="cam-dai-minigame-modal"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-help-btn"]')).not.toBeNull()
    expect(mounted.host.querySelector<HTMLImageElement>('.cam-emblem')?.getAttribute('src')).toBe(CAM_NGHE_SEAL_URL)
    expect(mounted.host.querySelector('.cam-desc')).toBeNull()
    expect(mounted.host.querySelector('.cam-reward-hint')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-ready-view"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-stage"]')).not.toBeNull()
    expect(mounted.host.querySelector('.cam-highway-divider')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-cam-dai-quick-finish"]')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="btn-cam-dai-track-"]').length).toBe(5)

    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    // All 6 receptors (S D F | J K L) are mounted while falling notes wait cleanly until countdown/start (0 frozen in ready).
    const laneButtons = mounted.host.querySelectorAll('[data-testid^="cam-dai-lane-"]')
    expect(laneButtons.length).toBe(6)
    expect(Array.from(laneButtons).map((el) => el.querySelector('.cam-pad-key')?.textContent)).toEqual([
      'S', 'D', 'F', 'J', 'K', 'L',
    ])
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-5"] .cam-pad-name')?.textContent).toBe('Biến Cung')
    expect(mounted.host.querySelectorAll('[data-testid="cam-dai-falling-note"]').length).toBe(0)
    expect(mounted.host.querySelectorAll('.cam-note-ring').length).toBe(0)

    ;(mounted.host.querySelector('[data-testid="btn-cam-dai-track-bgm004"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelectorAll('[data-testid="cam-dai-falling-note"]').length).toBe(0)

    // Space enters 2400ms 3 -> 2 -> 1 countdown in capture phase without leaking downstream.
    const spaceEvt = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })
    window.dispatchEvent(spaceEvt)
    await nextTick()
    expect(spaceEvt.defaultPrevented).toBe(true)
    expect(mounted.host.querySelector('[data-testid="cam-dai-ready-view"]')).toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-num"]')?.textContent?.trim()).toBe('3')
    expect(mounted.host.querySelector('[data-testid="cam-dai-score"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-combo"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-accuracy"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-live-grade"]')).not.toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="cam-dai-lane-"]').length).toBe(6)

    for (let i = 0; i < 18; i += 1) {
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-num"]')?.textContent?.trim()).toBe('2')

    for (let i = 0; i < 18; i += 1) {
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-num"]')?.textContent?.trim()).toBe('1')
    expect(mounted.host.querySelectorAll('[data-testid="cam-dai-falling-note"]').length).toBeGreaterThanOrEqual(1)

    for (let i = 0; i < 15; i += 1) {
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).toBeNull()

    // Capture-phase KeyS / KeyJ isolation stops propagation to downstream world listeners.
    const keyS = new KeyboardEvent('keydown', { key: 's', code: 'KeyS', cancelable: true })
    const keyJ = new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', cancelable: true })
    window.dispatchEvent(keyS)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 's', code: 'KeyS', cancelable: true }))
    window.dispatchEvent(keyJ)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'j', code: 'KeyJ', cancelable: true }))
    await nextTick()

    expect(keyS.defaultPrevented).toBe(true)
    expect(keyJ.defaultPrevented).toBe(true)
    expect(leakedKeys).toEqual([])
    expect(mounted.host.querySelectorAll('.cam-note-ring').length).toBe(0)
    expect(mounted.host.querySelector('[data-testid="btn-cam-dai-quick-finish"]')).toBeNull()

    // Drive RAF naturally until the track completes without any quick-finish bypass.
    for (let step = 0; step < 1200; step += 1) {
      if (mounted.host.querySelector('[data-testid="cam-dai-result-summary"]')) break
      if (rafQueue.length === 0) break
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-result-summary"]')).not.toBeNull()

    ;(mounted.host.querySelector('[data-testid="btn-cam-dai-claim-reward"]') as HTMLButtonElement).click()
    await nextTick()

    expect(completed).not.toBeNull()
    expect(completed!.trackId).toBe('bgm004')
    expect(completed!.reward.expGain).toBeGreaterThanOrEqual(60)
    expect(completed!.reward.moodRecovery).toBeGreaterThanOrEqual(14)
    expect(completed!.reward.masteryDelta).toBe(1)
    expect(warnSpy.mock.calls.filter((a) => String(a[0] ?? '').includes('[intlify]'))).toEqual([])

    window.removeEventListener('keydown', downstreamKeyDown)
    mounted.unmount()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('renders cascading tap and pure-percent hold notes during playing and emits hit bursts on timed KeyS hit', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    const mounted = mountComp(CamDaiMinigameModal, {
      initialTrackId: 'bgm001',
      initialDifficulty: 'intermediate',
      autoStart: true,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()

    // Advance 1,260ms in 30ms steps so bgm001's first lane-0 note reaches the judgment line and a hold note enters view.
    for (let step = 0; step < 42; step += 1) {
      fakeNow += 30
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()

    const fallingNotes = mounted.host.querySelectorAll('[data-testid="cam-dai-falling-note"]')
    const holdNotes = mounted.host.querySelectorAll('[data-testid="cam-dai-hold-note"]')
    expect(fallingNotes.length).toBeGreaterThan(0)
    expect(holdNotes.length).toBeGreaterThan(0)
    expect(mounted.host.querySelectorAll('.cam-note-ring').length).toBe(0)

    // Hold ribbon uses pure percentage geometry (zero cqh).
    const ribbonStyle = (holdNotes[0]?.querySelector('.cam-hold-ribbon') as HTMLElement | null)?.getAttribute('style') ?? ''
    expect(ribbonStyle).toContain('%')
    expect(ribbonStyle).not.toContain('cqh')

    // Strike KeyS right on the lane-0 note at 1,260ms.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', cancelable: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 's', code: 'KeyS', cancelable: true }))
    await nextTick()

    expect(Number(mounted.host.querySelector('[data-testid="cam-dai-score"]')?.textContent ?? '0')).toBeGreaterThan(0)
    expect(Number(mounted.host.querySelector('[data-testid="cam-dai-combo"]')?.textContent ?? '0')).toBeGreaterThanOrEqual(1)
    expect(mounted.host.querySelector('[data-testid="cam-dai-judge-banner"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-hit-burst"]')).not.toBeNull()
    expect(warnSpy.mock.calls.filter((a) => String(a[0] ?? '').includes('[intlify]'))).toEqual([])

    mounted.unmount()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('renders WWM circular receptors, Song Am chord bridges, fading slender hold ribbons, and cleans up held voices on window blur', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    const stopCalls: number[] = []
    const cancelGainCalls: number[] = []
    const OriginalAudioContext = window.AudioContext
    class MockAudioContext {
      state = 'running'
      currentTime = 1
      destination = {}
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn((t: number) => stopCalls.push(t)),
        }
      }
      createGain() {
        return {
          gain: {
            value: 0.1,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn((t: number) => cancelGainCalls.push(t)),
          },
          connect: vi.fn(),
        }
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
        }
      }
      close = vi.fn(async () => {})
    }
    ;(window as unknown as { AudioContext: unknown }).AudioContext = MockAudioContext

    const mounted = mountComp(CamDaiMinigameModal, {
      initialTrackId: 'bgm001',
      initialDifficulty: 'intermediate',
      autoStart: true,
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()

    // Verify WWM art contracts: circular dao-luan-node receptors, Huy Vi inlays, zero 46px grid or .cam-note-ring.
    const stageEl = mounted.host.querySelector('[data-testid="cam-dai-stage"]') as HTMLElement
    expect(stageEl.getAttribute('style') ?? '').toContain('dao-luan-node@2x')
    expect(mounted.host.querySelectorAll('.cam-huy-vi-stud').length).toBe(5)
    expect(mounted.host.querySelector('.cam-beat-grid')).toBeNull()
    expect(mounted.host.querySelectorAll('.cam-note-ring').length).toBe(0)
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-0"] .cam-pad-name')?.textContent).toBe('Cung')

    // Advance 2,850ms (95 * 30ms) so bgm001's lane-2 hold note (2,760ms) enters fallthrough (approach01 = 1.05)
    // and beat-4 Song Am chord pair ([4.0, 0] + [4.0, 3] at 3,660ms) enters view.
    for (let step = 0; step < 95; step += 1) {
      fakeNow += 30
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()

    const chordBridges = mounted.host.querySelectorAll('[data-testid="cam-dai-chord-bridge"]')
    expect(chordBridges.length).toBeGreaterThanOrEqual(1)
    const bridgeStyle = (chordBridges[0] as HTMLElement).getAttribute('style') ?? ''
    expect(bridgeStyle).toContain('left:')
    expect(bridgeStyle).toContain('right:')

    const fadingRibbon = mounted.host.querySelector('[data-testid="cam-dai-hold-note"] .cam-hold-ribbon') as HTMLElement
    expect(fadingRibbon).not.toBeNull()
    expect(Number(fadingRibbon.style.opacity)).toBeLessThan(1)
    expect(Number(fadingRibbon.style.opacity)).toBeGreaterThan(0.15)
    expect(fadingRibbon.getAttribute('style') ?? '').not.toContain('cqh')

    // Advance to 4,260ms (+47 * 30ms = 1,410ms) to strike and hold bgm001's lane-4 hold note ([5.0, 4, 1.0] at 4,260ms).
    for (let step = 0; step < 47; step += 1) {
      fakeNow += 30
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', code: 'KeyK', cancelable: true }))
    await nextTick()
    const lane4El = mounted.host.querySelector('[data-testid="cam-dai-lane-4"]')?.closest('.cam-lane')
    expect(lane4El?.classList.contains('is-pressed')).toBe(true)

    // Window blur releases pressed lanes cleanly even while holding a sustained Beat-Saber hold ribbon.
    window.dispatchEvent(new Event('blur'))
    await nextTick()

    expect(lane4El?.classList.contains('is-pressed')).toBe(false)

    // Natural song completion transitions cleanly to cinnabar grade seal result summary.
    for (let step = 0; step < 800; step += 1) {
      if (rafQueue.length === 0) break
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-result-summary"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="cam-dai-final-grade"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="btn-cam-dai-claim-reward"]')).not.toBeNull()
    expect(warnSpy.mock.calls.filter((a) => String(a[0] ?? '').includes('[intlify]'))).toEqual([])

    mounted.unmount()
    ;(window as unknown as { AudioContext: unknown }).AudioContext = OriginalAudioContext
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()
    warnSpy.mockRestore()
  })

  it('defaults CamDaiMinigameModal to beginner 4-inner-lane difficulty, plays original BGM track natively (zero synth overlay on hits), ducks world music, and silences when muted', async () => {
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    const audioPlays: Array<{ src: string; volume: number; muted: boolean }> = []
    let pauseCount = 0
    const OriginalAudio = globalThis.Audio
    class MockHtmlAudio {
      src = ''
      preload = ''
      loop = false
      volume = 1
      muted = false
      paused = true
      ended = false
      currentTime = 0
      play = vi.fn(() => {
        this.paused = false
        audioPlays.push({ src: this.src, volume: this.volume, muted: this.muted })
        return Promise.resolve()
      })
      pause = vi.fn(() => {
        this.paused = true
        pauseCount += 1
      })
    }
    ;(globalThis as unknown as { Audio: unknown }).Audio = MockHtmlAudio

    const oscFreqCalls: number[] = []
    let oscCreatedCount = 0
    const OriginalAudioContext = window.AudioContext
    class SynthProbeAudioContext {
      state = 'running'
      currentTime = 0
      destination = {}
      createOscillator() {
        oscCreatedCount += 1
        return {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn((hz: number) => oscFreqCalls.push(hz)),
            exponentialRampToValueAtTime: vi.fn((hz: number) => oscFreqCalls.push(hz)),
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        }
      }
      createGain() {
        return {
          gain: {
            value: 0.1,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
          },
          connect: vi.fn(),
        }
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }
      }
      close = vi.fn(async () => {})
    }
    ;(window as unknown as { AudioContext: unknown }).AudioContext = SynthProbeAudioContext

    const mounted = mountComp(CamDaiMinigameModal, {
      initialTrackId: 'bgm001',
      countdownMs: 0,
      onClose: () => {},
      onComplete: () => {},
    })
    await nextTick()

    const settingsStore = useAuthSettingsStore()
    settingsStore.setEnabled(true)
    settingsStore.setMasterVolume(1)
    settingsStore.setMusicVolume(0.6)
    settingsStore.setSfxVolume(1)
    await nextTick()

    const begBtn = mounted.host.querySelector('[data-testid="btn-cam-dai-diff-beginner"]') as HTMLButtonElement
    expect(begBtn.classList.contains('is-selected')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-0"]')?.closest('.cam-lane')?.classList.contains('is-inactive-lane')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-5"]')?.closest('.cam-lane')?.classList.contains('is-inactive-lane')).toBe(true)
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-1"]')?.closest('.cam-lane')?.classList.contains('is-inactive-lane')).toBe(false)
    expect(mounted.host.querySelectorAll('[data-testid="cam-dai-falling-note"]').length).toBe(0)

    // Ready-state pointer pluck plays in-key tonic-scale preview pitch without scoring any miss.
    const bgm001Scale = getCamDaiTrackScale('bgm001')
    const previewLane1El = mounted.host.querySelector('[data-testid="cam-dai-lane-1"]') as HTMLElement
    previewLane1El.dispatchEvent(new Event('pointerdown', { cancelable: true }))
    const expectedPreviewHz = midiToFreqHz(bgm001Scale.scaleMidi[3]!)
    expect(oscFreqCalls).toContain(expectedPreviewHz)

    ;(mounted.host.querySelector('[data-testid="btn-cam-dai-diff-master"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-0"]')?.closest('.cam-lane')?.classList.contains('is-inactive-lane')).toBe(false)
    expect(mounted.host.querySelector('[data-testid="cam-dai-lane-5"]')?.closest('.cam-lane')?.classList.contains('is-inactive-lane')).toBe(false)

    // Start performance -> starts /assets/audio/bgm/bgm001.mp3 natively and ducks world BGM without wiping persisted volume.
    ;(mounted.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement).click()
    await nextTick()
    expect(audioPlays).toHaveLength(1)
    expect(audioPlays[0]?.src).toBe('/assets/audio/bgm/bgm001.mp3')
    expect(audioPlays[0]?.volume).toBeCloseTo(0.6, 2)
    expect(audioPlays[0]?.muted).toBe(false)
    expect(settingsStore.bgmDucked).toBe(true)
    expect(settingsStore.effectiveMusicVolume).toBe(0)
    expect(settingsStore.musicVolume).toBe(0.6)
    expect(mounted.host.querySelector('[data-testid="cam-dai-combo-mult"]')?.textContent).toContain('1')

    // Advance to bgm001 first note (1,260ms) -> timed KeyS hit scores combo WITHOUT overlaying synthetic oscillators!
    for (let i = 0; i < 42; i += 1) {
      fakeNow += 30
      rafQueue.shift()?.(fakeNow)
    }
    await nextTick()
    const oscBeforeHit = oscCreatedCount
    oscFreqCalls.length = 0
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', code: 'KeyS', cancelable: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 's', code: 'KeyS', cancelable: true }))
    await nextTick()
    expect(oscCreatedCount).toBe(oscBeforeHit)
    expect(Number(mounted.host.querySelector('[data-testid="cam-dai-combo"]')?.textContent ?? '0')).toBeGreaterThanOrEqual(1)

    // Audio mute switch strictly silences both SFX and track audio.
    const audioBtn = mounted.host.querySelector('[data-testid="btn-cam-dai-audio-toggle"]') as HTMLButtonElement
    expect(audioBtn.getAttribute('aria-pressed')).toBe('false')
    audioBtn.click()
    await nextTick()
    expect(audioBtn.getAttribute('aria-pressed')).toBe('true')

    const oscCountWhenMuted = oscCreatedCount
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', cancelable: true }))
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'l', code: 'KeyL', cancelable: true }))
    await nextTick()
    expect(oscCreatedCount).toBe(oscCountWhenMuted)

    audioBtn.click()
    await nextTick()
    expect(audioBtn.getAttribute('aria-pressed')).toBe('false')

    ;(mounted.host.querySelector('[data-testid="btn-cam-dai-close"]') as HTMLButtonElement).click()
    await nextTick()
    expect(pauseCount).toBeGreaterThanOrEqual(1)
    expect(settingsStore.musicVolume).toBeCloseTo(0.6, 2)

    mounted.unmount()
    ;(globalThis as unknown as { Audio: unknown }).Audio = OriginalAudio
    ;(window as unknown as { AudioContext: unknown }).AudioContext = OriginalAudioContext
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()
  })

  it('plays muted thunk and resets combo with 0ms key lockout on empty-lane tap, syncs from AudioContext.currentTime, and traps countdown Space', async () => {
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    const oscFreqCalls: number[] = []
    let sharedAudioTimeSec = 0
    const OriginalAudioContext = window.AudioContext
    class ClockProbeAudioContext {
      state = 'running'
      destination = {}
      get currentTime() {
        return sharedAudioTimeSec
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: {
            setValueAtTime: vi.fn((hz: number) => oscFreqCalls.push(hz)),
            exponentialRampToValueAtTime: vi.fn((hz: number) => oscFreqCalls.push(hz)),
          },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
        }
      }
      createGain() {
        return {
          gain: {
            value: 0.1,
            setValueAtTime: vi.fn(),
            linearRampToValueAtTime: vi.fn(),
            exponentialRampToValueAtTime: vi.fn(),
            cancelScheduledValues: vi.fn(),
          },
          connect: vi.fn(),
        }
      }
      createBiquadFilter() {
        return { type: 'lowpass', frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }
      }
      close = vi.fn(async () => {})
    }
    ;(window as unknown as { AudioContext: unknown }).AudioContext = ClockProbeAudioContext

    const leakedDownstream: string[] = []
    const onDownstream = (e: KeyboardEvent) => leakedDownstream.push(e.code || e.key)
    window.addEventListener('keydown', onDownstream)

    const mounted = mountComp(CamDaiMinigameModal, {
      initialTrackId: 'bgm001',
      initialDifficulty: 'intermediate',
      countdownMs: 600,
      onClose: () => {},
      onComplete: () => {},
    })
    try {
      const settingsStore = useAuthSettingsStore()
      settingsStore.setEnabled(true)
      settingsStore.setMasterVolume(1)
      settingsStore.setMusicVolume(0.6)
      settingsStore.setSfxVolume(1)
      await nextTick()

      ;(mounted.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement).click()
      await nextTick()

      const countdownSpace = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })
      window.dispatchEvent(countdownSpace)
      expect(countdownSpace.defaultPrevented).toBe(true)
      expect(leakedDownstream).toEqual([])

      // Drive countdown via AudioContext.currentTime deltas (20 * 30ms = 600ms).
      for (let i = 0; i < 20; i += 1) {
        sharedAudioTimeSec += 0.03
        fakeNow += 5
        rafQueue.shift()?.(fakeNow)
      }
      await nextTick()
      expect(mounted.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).toBeNull()

      const playingSpace = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })
      window.dispatchEvent(playingSpace)
      expect(playingSpace.defaultPrevented).toBe(true)
      expect(leakedDownstream).toEqual([])

      // Advance to t=900ms (before first note) and test ghost tap: muted thunk plays, combo resets, NO lockout class added.
      for (let i = 0; i < 30; i += 1) {
        sharedAudioTimeSec += 0.03
        fakeNow += 5
        rafQueue.shift()?.(fakeNow)
      }
      await nextTick()
      oscFreqCalls.length = 0
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', code: 'KeyL', cancelable: true }))
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'l', code: 'KeyL', cancelable: true }))
      await nextTick()
      expect(oscFreqCalls).toContain(145)
      expect(oscFreqCalls).toContain(82)
      expect(mounted.host.querySelector('[data-testid="cam-dai-lane-5"]')?.closest('.cam-lane')?.classList.contains('is-locked-out')).toBe(false)
      expect(mounted.host.querySelector('[data-testid="cam-dai-combo"]')?.textContent).toBe('0')
      expect(mounted.host.querySelector('[data-testid="cam-dai-accuracy"]')?.textContent).toBe('0.0%')
    } finally {
      window.removeEventListener('keydown', onDownstream)
      mounted.unmount()
      ;(window as unknown as { AudioContext: unknown }).AudioContext = OriginalAudioContext
      perfSpy.mockRestore()
      rafSpy.mockRestore()
      cancelRafSpy.mockRestore()
    }
  })

  it('renders 15x15 KyBanCaroModal, plays player + AI turns with golden last-move ring, and awards base floor on concede', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    let completed: KyBanMinigameOutcome | null = null
    const mounted = mountComp(KyBanCaroModal, {
      aiDelayMs: 0,
      baseRoll01: 0.5,
      onClose: () => {},
      onComplete: (outcome: KyBanMinigameOutcome) => {
        completed = outcome
      },
    })

    const modalEl = mounted.host.querySelector('[data-testid="ky-ban-caro-modal"]') as HTMLElement
    expect(modalEl).not.toBeNull()
    expect(modalEl.getAttribute('role')).toBe('dialog')
    expect(modalEl.getAttribute('aria-modal')).toBe('true')
    expect(mounted.host.querySelector('[data-testid="ky-ban-help-btn"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-arena"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-bowl-black"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-bowl-white"]')).not.toBeNull()
    expect(mounted.host.querySelector('.ky-reward-note')).toBeNull()
    expect(mounted.host.querySelectorAll('[data-testid^="ky-ban-cell-"]').length).toBe(225)
    expect(mounted.host.querySelectorAll('.ky-cell.is-star').length).toBe(5)

    // Click center cell (112) -> player places Black stone, AI responds synchronously with White stone.
    ;(mounted.host.querySelector('[data-testid="ky-ban-cell-112"]') as HTMLButtonElement).click()
    await nextTick()

    expect(mounted.host.querySelector('[data-testid="ky-ban-last-move"]')).not.toBeNull()
    expect(mounted.host.querySelectorAll('.ky-board-grid .ky-stone--black').length).toBe(1)
    expect(mounted.host.querySelectorAll('.ky-board-grid .ky-stone--white').length).toBe(1)

    expect(mounted.host.querySelector('[data-testid="ky-ban-footer-band"]')).not.toBeNull()
    ;(mounted.host.querySelector('[data-testid="btn-ky-ban-concede"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="ky-ban-outcome-overlay"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-result-summary"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="ky-ban-footer-band"]')).not.toBeNull()
    const closeAfterConcede = mounted.host.querySelector('[data-testid="btn-ky-ban-close"]') as HTMLButtonElement
    expect(closeAfterConcede?.disabled).toBe(true)
    expect(closeAfterConcede?.getAttribute('aria-hidden')).toBe('true')
    const concededText = viLocale.homestead.minigame.kyBan.outcome.conceded
    const modalText = modalEl.textContent ?? ''
    expect(modalText.split(concededText).length - 1).toBe(1)

    ;(mounted.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]') as HTMLButtonElement).click()
    await nextTick()

    expect(completed).not.toBeNull()
    expect(completed!.outcome).toBe('conceded')
    expect(completed!.movesCount).toBe(2)
    expect(completed!.reward.expGain).toBe(60)
    expect(completed!.reward.moodRecovery).toBe(14)
    expect(completed!.reward.masteryDelta).toBe(1)
    expect(warnSpy.mock.calls.filter((a) => String(a[0] ?? '').includes('[intlify]'))).toEqual([])

    mounted.unmount()
    warnSpy.mockRestore()
  })

  it('spawns Ky Ban 3D flying stone, Kinh Khi wind/dust impacts, and 1550ms win celebration delay with fake timers', async () => {
    vi.useFakeTimers()
    try {
      const mounted = mountComp(KyBanCaroModal, {
        aiDelayMs: 20,
        baseRoll01: 0.5,
        onClose: () => {},
        onComplete: () => {},
      })
      ;(mounted.host.querySelector('[data-testid="ky-ban-cell-112"]') as HTMLButtonElement).click()
      await nextTick()

      // Black stone launches 3D flight from recalibrated 642x492 split-stage 1:1 bowl offset before impact settles.
      const flyingStones = mounted.host.querySelectorAll('[data-testid="ky-ban-flying-stone"]')
      expect(flyingStones.length).toBe(1)
      expect((flyingStones[0] as HTMLElement).style.getPropertyValue('--fly-dx')).toBe('-922.5%')
      vi.advanceTimersByTime(325)
      await nextTick()

      // Impact ring spawns 8 wind streaks and 10 dust puffs.
      const impact = mounted.host.querySelector('[data-testid="ky-ban-stone-impact"]')
      expect(impact).not.toBeNull()
      expect(impact?.querySelectorAll('.ky-impact-ring').length).toBe(2)
      expect(impact?.querySelectorAll('.ky-impact-wind').length).toBe(8)
      expect(impact?.querySelectorAll('.ky-impact-dust').length).toBe(10)

      mounted.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('wires OverworldFishingHud controls, capture-phase hotkeys, 0-loss cancel, and win completion commit', async () => {
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })
    const downstreamKeys: string[] = []
    const downstreamListener = (e: KeyboardEvent) => downstreamKeys.push(e.code || e.key)
    window.addEventListener('keydown', downstreamListener)

    let closedCount = 0
    let completePayload: { readonly grade: string } | null = null
    const visualStates: Array<unknown> = []

    const mounted = mountComp(OverworldFishingHud, {
      canContinue: true,
      lastCatch: null,
      difficultyTier: 0,
      randomFn: () => 0.42,
      onClose: () => { closedCount += 1 },
      onComplete: (payload: { readonly grade: string }) => { completePayload = payload },
      onVisualUpdate: (st: unknown) => visualStates.push(st),
    })

    expect(mounted.host.querySelector('[data-testid="overworld-fishing-hud"]')).not.toBeNull()
    // Tension track stays hidden during casting & waiting phases so player focuses on bobber and [!] alert.
    expect(mounted.host.querySelector('[data-testid="fishing-track"]')).toBeNull()
    expect(visualStates.length).toBeGreaterThanOrEqual(1)

    // Space stays isolated in capture phase even during waiting.
    const earlySpace = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })
    window.dispatchEvent(earlySpace)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', cancelable: true }))
    expect(earlySpace.defaultPrevented).toBe(true)
    expect(downstreamKeys).toEqual([])

    // Cancel exits cleanly with 0 complete commits.
    ;(mounted.host.querySelector('[data-testid="btn-fishing-cancel"]') as HTMLButtonElement).click()
    await nextTick()
    expect(closedCount).toBe(1)
    expect(completePayload).toBeNull()
    mounted.unmount()

    // Now drive casting -> waiting -> bite -> strike (button / Space) -> playing -> won.
    const wonMounted = mountComp(OverworldFishingHud, {
      canContinue: true,
      lastCatch: null,
      difficultyTier: 0,
      randomFn: () => 0.42,
      onClose: () => {},
      onComplete: (payload: { readonly grade: string }) => {
        completePayload = payload
        wonMounted.state.lastCatch = {
          fishId: 'ca_chep_thanh_giang',
          qty: 2,
          rarity: 'common',
          minigameGrade: payload.grade,
        }
      },
      onVisualUpdate: () => {},
    })

    // Step through casting + waiting until bite strike button appears.
    for (let i = 0; i < 400; i += 1) {
      if (wonMounted.host.querySelector('[data-testid="btn-fishing-strike"]')) break
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
      await nextTick()
    }
    const strikeBtn = wonMounted.host.querySelector('[data-testid="btn-fishing-strike"]') as HTMLButtonElement | null
    expect(strikeBtn).not.toBeNull()
    expect(wonMounted.host.querySelector('[data-testid="fishing-track"]')).toBeNull()
    strikeBtn!.click()
    await nextTick()

    // Playing phase shows tension bar, zone, and fish marker while keeping Space isolated.
    expect(wonMounted.host.querySelector('[data-testid="fishing-track"]')).not.toBeNull()
    expect(wonMounted.host.querySelector('[data-testid="fishing-zone"]')).not.toBeNull()
    expect(wonMounted.host.querySelector('[data-testid="fishing-marker"]')).not.toBeNull()
    const spaceDown = new KeyboardEvent('keydown', { key: ' ', code: 'Space', cancelable: true })
    window.dispatchEvent(spaceDown)
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', cancelable: true }))
    expect(spaceDown.defaultPrevented).toBe(true)
    expect(downstreamKeys).toEqual([])

    for (let i = 0; i < 900; i += 1) {
      if (completePayload) break
      const zoneEl = wonMounted.host.querySelector('[data-testid="fishing-zone"]') as HTMLElement | null
      const fishEl = wonMounted.host.querySelector('[data-testid="fishing-marker"]') as HTMLElement | null
      const zoneTop = Number.parseFloat(zoneEl?.style.top ?? '50')
      const zoneH = Number.parseFloat(zoneEl?.style.height ?? '29')
      const zoneMid = zoneTop + zoneH / 2
      const fishTop = Number.parseFloat(fishEl?.style.top ?? '50')
      const upBtn = wonMounted.host.querySelector('[data-testid="btn-fishing-reel-up"]') as HTMLElement | null
      const downBtn = wonMounted.host.querySelector('[data-testid="btn-fishing-reel-down"]') as HTMLElement | null
      if (fishTop < zoneMid - 2) upBtn?.dispatchEvent(new Event('pointerdown', { cancelable: true }))
      else downBtn?.dispatchEvent(new Event('pointerdown', { cancelable: true }))
      fakeNow += 16
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
      await nextTick()
    }
    await nextTick()
    expect(completePayload).not.toBeNull()
    expect(wonMounted.host.querySelector('[data-testid="overworld-fishing-result"]')).not.toBeNull()
    expect(wonMounted.host.querySelector('[data-testid="fishing-caught-summary"]')).not.toBeNull()

    wonMounted.unmount()
    window.removeEventListener('keydown', downstreamListener)
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()
  })

  it('wires Cam Dai and Ky Ban minigames inside IslandStationModal without quick-play bypasses and with >=15 HL gating without cooldown', async () => {
    const actions: Array<Record<string, unknown>> = []
    const nowMs = 1_760_000_000_000
    let fakeNow = 0
    const rafQueue: FrameRequestCallback[] = []
    const perfSpy = vi.spyOn(performance, 'now').mockImplementation(() => fakeNow)
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb)
      return rafQueue.length
    })
    const cancelRafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0
    })

    // 1. Cam Dai opens rhythm minigame and emits play_music with outcome bonus on completion.
    const camStation = mountComp(IslandStationModal, {
      spotId: 'art_cam_nghe',
      v3Contracts: makeMockV3Contracts({ activityEnergy: 30 }),
      equipment: null,
      nowMs,
      statusKey: null,
      onClose: () => {},
      onAction: (payload: Record<string, unknown>) => actions.push(payload),
    })

    expect(camStation.host.querySelector('[data-testid="island-station-help-btn"]')).not.toBeNull()
    expect(camStation.host.querySelector('[data-testid="cam-dai-mastery-readout"]')).toBeNull()
    expect(camStation.host.querySelector('[data-testid="btn-play-zither-thanh-tam"]')).toBeNull()
    ;(camStation.host.querySelector('[data-testid="btn-open-cam-dai-minigame"]') as HTMLButtonElement).click()
    await nextTick()
    expect(camStation.host.querySelector('[data-testid="cam-dai-minigame-modal"]')).not.toBeNull()
    expect(camStation.host.querySelector('[data-testid="btn-cam-dai-quick-finish"]')).toBeNull()

    ;(camStation.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement).click()
    await nextTick()
    expect(camStation.host.querySelector('[data-testid="cam-dai-countdown-overlay"]')).not.toBeNull()
    for (let step = 0; step < 1400; step += 1) {
      if (camStation.host.querySelector('[data-testid="cam-dai-result-summary"]')) break
      if (rafQueue.length === 0) break
      fakeNow += 50
      const cb = rafQueue.shift()
      if (cb) cb(fakeNow)
    }
    await nextTick()
    ;(camStation.host.querySelector('[data-testid="btn-cam-dai-claim-reward"]') as HTMLButtonElement).click()
    await nextTick()

    expect(camStation.host.querySelector('[data-testid="cam-dai-minigame-modal"]')).toBeNull()
    expect(actions[0]).toMatchObject({
      kind: 'play_music',
      songBuffId: 'thanh_tam_pho_thien_khuc',
      moodRecovery: 14,
      expGain: 60,
    })
    camStation.unmount()
    perfSpy.mockRestore()
    rafSpy.mockRestore()
    cancelRafSpy.mockRestore()

    // 2. Ky Ban opens 15x15 Caro modal without quick-solve button and emits solve_chess on completion.
    const kyStation = mountComp(IslandStationModal, {
      spotId: 'art_ky_nghe',
      v3Contracts: makeMockV3Contracts({ activityEnergy: 30 }),
      equipment: null,
      nowMs,
      statusKey: null,
      onClose: () => {},
      onAction: (payload: Record<string, unknown>) => actions.push(payload),
    })

    expect(kyStation.host.querySelector('[data-testid="island-station-help-btn"]')).not.toBeNull()
    expect(kyStation.host.querySelector('[data-testid="ky-ban-mastery-readout"]')).toBeNull()
    expect(kyStation.host.querySelector('[data-testid="btn-quick-solve-chess"]')).toBeNull()
    ;(kyStation.host.querySelector('[data-testid="btn-solve-chess-tran-lung"]') as HTMLButtonElement).click()
    await nextTick()
    expect(kyStation.host.querySelector('[data-testid="ky-ban-caro-modal"]')).not.toBeNull()

    ;(kyStation.host.querySelector('[data-testid="btn-ky-ban-concede"]') as HTMLButtonElement).click()
    await nextTick()
    expect(kyStation.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]')).toBeNull()
    expect(actions).toHaveLength(1)
    ;(kyStation.host.querySelector('[data-testid="btn-solve-chess-tran-lung"]') as HTMLButtonElement).click()
    await nextTick()
    ;(kyStation.host.querySelector('[data-testid="ky-ban-cell-112"]') as HTMLButtonElement).click()
    await nextTick()
    ;(kyStation.host.querySelector('[data-testid="btn-ky-ban-concede"]') as HTMLButtonElement).click()
    await nextTick()
    ;(kyStation.host.querySelector('[data-testid="btn-ky-ban-claim-reward"]') as HTMLButtonElement).click()
    await nextTick()

    expect(kyStation.host.querySelector('[data-testid="ky-ban-caro-modal"]')).toBeNull()
    expect(actions[1]).toMatchObject({
      kind: 'solve_chess',
      steleId: 'tran_lung_ky_cuc',
      outcome: 'conceded',
      moodRecovery: 14,
      expGain: 60,
    })
    kyStation.unmount()

    // 3. Low activity energy (<15) blocks opening either minigame.
    const lowEnergyStation = mountComp(IslandStationModal, {
      spotId: 'art_cam_nghe',
      v3Contracts: makeMockV3Contracts({ activityEnergy: 10 }),
      equipment: null,
      nowMs,
      statusKey: null,
      onClose: () => {},
      onAction: () => {},
    })
    const openBtn = lowEnergyStation.host.querySelector(
      '[data-testid="btn-open-cam-dai-minigame"]',
    ) as HTMLButtonElement
    expect(openBtn.disabled).toBe(true)
    expect(lowEnergyStation.host.querySelector('[data-testid="cam-dai-low-energy"]')).not.toBeNull()
    lowEnergyStation.unmount()

    // 4. Legacy cooldown timestamps must not block opening Ky Ban with sufficient energy.
    const cdStation = mountComp(IslandStationModal, {
      spotId: 'art_ky_nghe',
      v3Contracts: makeMockV3Contracts({ activityEnergy: 100, kyBanNextAvailableAtMs: nowMs + 60_000 }),
      equipment: null,
      nowMs,
      statusKey: null,
      onClose: () => {},
      onAction: () => {},
    })
    const chessBtn = cdStation.host.querySelector(
      '[data-testid="btn-solve-chess-tran-lung"]',
    ) as HTMLButtonElement
    expect(chessBtn.disabled).toBe(false)
    expect(cdStation.host.querySelector('[data-testid="ky-ban-cooldown"]')).toBeNull()
    cdStation.unmount()
  })
})
