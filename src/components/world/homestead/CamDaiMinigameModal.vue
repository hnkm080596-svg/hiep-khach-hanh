<script setup lang="ts">
// Painterly Where-Winds-Meet Rosewood Guqin Pavilion rhythm modal for Cam Dai.
import { getActivePinia, type Pinia } from 'pinia'
import { computed, getCurrentInstance, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import InkNineSlice from '@/components/common/InkNineSlice.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import type { CamDaiChallengeOutcome, CamDaiChallengeSpec } from '@/core/homestead/CamDaiChallengeCharts'
import { getCamDaiTrackScale, midiToFreqHz } from '@/core/homestead/CamDaiNoteMelodies'
import {
  buildCamDaiCountdownVisibleNotes,
  CAM_DAI_DIFFICULTIES, CAM_DAI_LANE_COUNT, CAM_DAI_LANE_DEFINITIONS, CAM_DAI_RHYTHM_CHARTS,
  createCamDaiRhythmSession, getCamDaiChartByTrackId, resolveCamDaiLaneIndexFromKey,
  type CamDaiDifficultyTier, type CamDaiJudgeEvent, type CamDaiMinigameOutcome, type CamDaiRhythmSession, type CamDaiSessionSnapshot,
} from '@/core/homestead/CamDaiRhythmEngine'
import {
  playGuqinMelodyPluck,
  playGuqinMutedThunk,
} from '@/presentation/audio/camDaiGuqinSynth'
import { CamDaiTrackAudioPlayer } from '@/presentation/audio/camDaiTrackPlayer'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { CAM_NGHE_SEAL_URL, wuxiaControlSvgUrl, wuxiaControlUrl, wuxiaDialogUrl, wuxiaSourceUrl } from '@/ui/wuxiaChrome'
import CamDaiGuqinStage from './CamDaiGuqinStage.vue'
import { isHomesteadWorldAudioMuted } from './homesteadAudioPrefs'

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const DEFAULT_COUNTDOWN_MS = 2400
const clamp01 = (v: unknown, fb: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : fb)

const props = withDefaults(
  defineProps<{
    readonly initialTrackId?: string | null
    readonly initialDifficulty?: CamDaiDifficultyTier
    readonly autoStart?: boolean
    readonly countdownMs?: number
    readonly challengeSpec?: CamDaiChallengeSpec | null
  }>(),
  { initialTrackId: null, initialDifficulty: 'beginner', autoStart: false, countdownMs: DEFAULT_COUNTDOWN_MS, challengeSpec: null },
)
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: CamDaiMinigameOutcome): void
  (e: 'challengeResult', payload: CamDaiChallengeOutcome): void
}>()
const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) => (te(key) ? (params ? t(key, params) : t(key)) : key)

const EMBLEM_URL = CAM_NGHE_SEAL_URL
const camDaiHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('cam_dai', tr))
const DIVIDER_URL = wuxiaDialogUrl('divider-ornate-v1')
const CLOSE_URL = wuxiaDialogUrl('button-close-v1')
const WATERMARK_URL = wuxiaSourceUrl('warm-landscape-header-v1')
const PAVILION_STYLE = {
  '--cam-frame': `url('${wuxiaControlUrl('character-card-nine-slice-v2')}')`,
  '--cam-slider-track': `url('${wuxiaControlSvgUrl('slider-track-clean')}')`,
  '--cam-slider-fill': `url('${wuxiaControlSvgUrl('slider-fill-clean')}')`,
  '--cam-seal-red': "url('/assets/ui/creation-v4/art/seal_red.png')",
}

const isChallengeMode = computed(() => Boolean(props.challengeSpec))
const initialLockedTrack = props.challengeSpec?.lockedTrackId ?? props.initialTrackId
const initialResolvedDifficulty: CamDaiDifficultyTier = props.challengeSpec ? 'intermediate' : props.initialDifficulty
const selectedTrackId = ref<string>(getCamDaiChartByTrackId(initialLockedTrack, initialResolvedDifficulty).trackId)
const selectedDifficulty = ref<CamDaiDifficultyTier>(initialResolvedDifficulty)
const audioMuted = ref(false)
const phase = ref<'ready' | 'countdown' | 'playing' | 'completed'>('ready')
const countdownRemainingMs = ref(0)
const sessionRef = ref<CamDaiRhythmSession>(createCamDaiRhythmSession(selectedTrackId.value, { difficulty: selectedDifficulty.value }))
const snapshot = ref<CamDaiSessionSnapshot>(sessionRef.value.getSnapshot())
const stageRef = ref<InstanceType<typeof CamDaiGuqinStage> | null>(null)
const judgeSeq = ref(0)
let challengeSettled = false

let rafId: number | null = null
let lastFrameMs: number | null = null
let lastAudioTimeSec: number | null = null
let audioCtx: AudioContext | null = null
let lastProcessedJudgeRef: CamDaiJudgeEvent | null = null
let lastMissCountAudio = 0
const trackPlayer = new CamDaiTrackAudioPlayer()
const activeVoices: Array<(() => void) | null> = Array.from({ length: CAM_DAI_LANE_COUNT }, () => null)
const selectedChart = computed(() => getCamDaiChartByTrackId(selectedTrackId.value, selectedDifficulty.value))
const progressPct = computed(() => Math.round(snapshot.value.progress01 * 100))
const remainingSec = computed(() => Math.max(0, Math.ceil((snapshot.value.durationMs - snapshot.value.elapsedMs) / 1000)))
const countdownNumber = computed(() =>
  Math.min(3, Math.max(1, Math.ceil((countdownRemainingMs.value / Math.max(1, props.countdownMs)) * 3))),
)
const stagePhase = computed<'ready' | 'playing' | 'completed'>(() =>
  phase.value === 'countdown' ? 'playing' : phase.value,
)
const stageSnapshot = computed<CamDaiSessionSnapshot>(() => {
  if (phase.value === 'ready') return { ...snapshot.value, visibleNotes: [] }
  if (phase.value === 'countdown') {
    return {
      ...snapshot.value,
      visibleNotes: buildCamDaiCountdownVisibleNotes(selectedChart.value, countdownRemainingMs.value),
    }
  }
  return snapshot.value
})
const lastJudgementKey = computed(() =>
  snapshot.value.lastJudgement?.judgement ? `homestead.minigame.camDai.judge.${snapshot.value.lastJudgement.judgement}` : null,
)
const hudPills = computed(() => [
  { id: 'score', labelKey: 'homestead.minigame.camDai.scoreLabel', value: String(snapshot.value.score), testId: 'cam-dai-score' },
  { id: 'acc', labelKey: 'homestead.minigame.camDai.accuracyLabel', value: `${snapshot.value.accuracyPct.toFixed(1)}%`, testId: 'cam-dai-accuracy' },
  { id: 'time', labelKey: 'homestead.minigame.camDai.timeLeftLabel', value: `${remainingSec.value}s`, testId: undefined },
])

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
  lastAudioTimeSec = null
}

function releaseGuqinVoice(laneIndex: number): void {
  const stopVoice = activeVoices[laneIndex]
  if (!stopVoice) return
  activeVoices[laneIndex] = null
  stopVoice()
}

const appPinia = getCurrentInstance()?.appContext.config.globalProperties.$pinia as Pinia | undefined
const authSettingsRef = shallowRef(appPinia ? useAuthSettingsStore(appPinia) : null)
const resolveAuthSettings = () => {
  if (!authSettingsRef.value) {
    const active = getActivePinia()
    if (active) authSettingsRef.value = useAuthSettingsStore(active)
  }
  return authSettingsRef.value
}
function readAudioPrefs() {
  try {
    const s = resolveAuthSettings()
    if (s) {
      return { enabled: s.enabled, master: clamp01(s.masterVolume, 0.8), music: clamp01(s.musicVolume, 0.6), sfx: clamp01(s.sfxVolume, 0.75) }
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (raw) {
      const p = JSON.parse(raw) as { enabled?: boolean; masterVolume?: number; musicVolume?: number; sfxVolume?: number }
      return { enabled: p.enabled !== false, master: clamp01(p.masterVolume, 0.8), music: clamp01(p.musicVolume, 0.6), sfx: clamp01(p.sfxVolume, 0.75) }
    }
  } catch (err) { void err }
  return { enabled: true, master: 0.8, music: 0.6, sfx: 0.75 }
}
function resolveBgmGain(): number {
  if (audioMuted.value || isHomesteadWorldAudioMuted(appPinia)) return 0
  const p = readAudioPrefs()
  return p.enabled ? clamp01(p.master * p.music, 0) : 0
}
function resolveSfxScale(): number {
  if (audioMuted.value || isHomesteadWorldAudioMuted(appPinia)) return 0
  const p = readAudioPrefs()
  return p.enabled ? clamp01(p.master * p.sfx, 0) : 0
}
const duckWorldBgm = (): void => { resolveAuthSettings()?.setBgmDucked(true) }
const restoreWorldBgm = (): void => { resolveAuthSettings()?.setBgmDucked(false) }

function unlockSynthAudioContext(): AudioContext | null {
  if (audioMuted.value || isHomesteadWorldAudioMuted(appPinia)) return null
  if (typeof window === 'undefined' || !window.AudioContext) return null
  if (!audioCtx) audioCtx = new window.AudioContext()
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') void audioCtx.resume()
  return audioCtx
}

function syncAudioTrackVolume(): void {
  trackPlayer.setVolume(resolveBgmGain(), audioMuted.value)
}

function playReadyPreviewPluck(laneIndex: number): void {
  const sfxScale = resolveSfxScale()
  if (sfxScale <= 0) return
  const ctx = unlockSynthAudioContext()
  if (!ctx) return
  const scale = getCamDaiTrackScale(selectedTrackId.value)
  const midiIdx = Math.min(scale.scaleMidi.length - 1, Math.max(0, laneIndex + 2))
  const freqHz = midiToFreqHz(scale.scaleMidi[midiIdx]!)
  releaseGuqinVoice(laneIndex)
  playGuqinMelodyPluck(ctx, { freqHz, scaleFactor: sfxScale, sustain: false, vibrato: false })
}

function playMissThunkSfx(): void {
  const sfxScale = resolveSfxScale()
  if (sfxScale <= 0) return
  const ctx = unlockSynthAudioContext()
  if (ctx) playGuqinMutedThunk(ctx, sfxScale)
}

function playLaneJudgeAudio(_laneIndex: number, evt: CamDaiJudgeEvent | null): void {
  // Pure Beat-Saber mode: real track plays without synth hit notes; play only soft thunk on miss/empty tap.
  if (!evt || evt.judgement !== 'miss') return
  playMissThunkSfx()
}

function toggleAudioMute(): void {
  audioMuted.value = !audioMuted.value
  syncAudioTrackVolume()
  if (audioMuted.value) {
    for (let i = 0; i < CAM_DAI_LANE_COUNT; i += 1) releaseGuqinVoice(i)
    return
  }
  if (phase.value === 'countdown' || phase.value === 'playing') {
    const ctx = unlockSynthAudioContext()
    lastAudioTimeSec = ctx ? ctx.currentTime : null
  }
}

function syncJudgeFeedback(evt: CamDaiJudgeEvent | null): void {
  if (!evt || evt === lastProcessedJudgeRef) return
  lastProcessedJudgeRef = evt
  judgeSeq.value += 1
  stageRef.value?.burstLane(evt.lane, evt.judgement)
}

function stopActivePerformanceAudio(): void {
  stopLoop()
  trackPlayer.stop()
  stageRef.value?.clearEffects()
  for (let i = 0; i < CAM_DAI_LANE_COUNT; i += 1) releaseGuqinVoice(i)
  restoreWorldBgm()
}

function settleChallenge(outcome: CamDaiChallengeOutcome['outcome']): void {
  if (!props.challengeSpec || challengeSettled) return
  challengeSettled = true
  phase.value = 'completed'
  stopActivePerformanceAudio()
  emit('challengeResult', { outcome, summary: sessionRef.value.toOutcome() })
}

function handleRequestDismiss(): void {
  if (phase.value === 'completed') return
  if (props.challengeSpec?.abortCountsAsFail) { settleChallenge('aborted'); return }
  stopActivePerformanceAudio()
  emit('close')
}

function checkChallengePostStep(nextSnap: CamDaiSessionSnapshot): boolean {
  if (!props.challengeSpec) return false
  if (props.challengeSpec.failFastOnFirstMiss && nextSnap.missCount >= 1) { settleChallenge('failed_miss'); return true }
  if (nextSnap.status !== 'completed') return false
  const minAcc = props.challengeSpec.minAccuracyPct
  settleChallenge(typeof minAcc === 'number' ? (nextSnap.accuracyPct >= minAcc ? 'passed' : 'failed_accuracy') : (nextSnap.missCount === 0 ? 'passed' : 'failed_miss'))
  return true
}

function resolveSyncedFrameDelta(rafDt: number): number {
  if (!audioCtx || audioCtx.state !== 'running' || typeof audioCtx.currentTime !== 'number') {
    lastAudioTimeSec = null
    return rafDt
  }
  const curAudioSec = audioCtx.currentTime
  if (lastAudioTimeSec === null) {
    lastAudioTimeSec = curAudioSec
    return rafDt
  }
  const audioDeltaMs = (curAudioSec - lastAudioTimeSec) * 1000
  lastAudioTimeSec = curAudioSec
  if (audioDeltaMs > 0.1 && audioDeltaMs <= 120) return audioDeltaMs
  return rafDt
}

function syncFrame(timestamp: number): void {
  if (phase.value !== 'countdown' && phase.value !== 'playing') { stopLoop(); return }
  if (lastFrameMs === null) lastFrameMs = timestamp
  const rafDt = Math.max(0, Math.min(50, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  const dt = phase.value === 'playing'
    ? trackPlayer.syncClockDeltaMs(resolveSyncedFrameDelta(rafDt))
    : resolveSyncedFrameDelta(rafDt)
  if (phase.value === 'countdown') {
    countdownRemainingMs.value = Math.max(0, countdownRemainingMs.value - dt)
    if (countdownRemainingMs.value <= 0) {
      phase.value = 'playing'
      trackPlayer.start(selectedTrackId.value, resolveBgmGain(), audioMuted.value)
    }
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(syncFrame)
    return
  }
  const nextSnap = sessionRef.value.step(dt)
  snapshot.value = nextSnap
  if (nextSnap.missCount > lastMissCountAudio) {
    lastMissCountAudio = nextSnap.missCount
    playMissThunkSfx()
  }
  syncJudgeFeedback(nextSnap.lastJudgement)
  if (checkChallengePostStep(nextSnap)) return
  if (nextSnap.status === 'completed') { phase.value = 'completed'; stopActivePerformanceAudio(); return }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(syncFrame)
}

function rebuildReadySession(): void {
  sessionRef.value = createCamDaiRhythmSession(selectedTrackId.value, { difficulty: selectedDifficulty.value })
  snapshot.value = sessionRef.value.getSnapshot()
  lastProcessedJudgeRef = null
  lastMissCountAudio = 0
}

function selectTrack(trackId: string): void {
  if (phase.value !== 'ready' || props.challengeSpec) return
  selectedTrackId.value = trackId
  trackPlayer.preload(trackId)
  rebuildReadySession()
}

function selectDifficulty(tier: CamDaiDifficultyTier): void {
  if (phase.value !== 'ready' || props.challengeSpec) return
  selectedDifficulty.value = tier
  rebuildReadySession()
}

function startPerformance(): void {
  stopLoop()
  stageRef.value?.clearEffects()
  for (let i = 0; i < CAM_DAI_LANE_COUNT; i += 1) releaseGuqinVoice(i)
  rebuildReadySession()
  if (resolveSfxScale() > 0 || resolveBgmGain() > 0) {
    const ctx = unlockSynthAudioContext()
    lastAudioTimeSec = ctx ? ctx.currentTime : null
  }
  duckWorldBgm()
  if (props.countdownMs > 0) {
    countdownRemainingMs.value = props.countdownMs
    phase.value = 'countdown'
    trackPlayer.preload(selectedTrackId.value)
  } else {
    countdownRemainingMs.value = 0
    phase.value = 'playing'
    trackPlayer.start(selectedTrackId.value, resolveBgmGain(), audioMuted.value)
  }
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(syncFrame)
}

function handleLanePress(laneIndex: number): void {
  const lane = CAM_DAI_LANE_DEFINITIONS[laneIndex]
  if (!lane) return
  stageRef.value?.flashLane(laneIndex)
  if (phase.value !== 'playing') {
    if (phase.value === 'ready') playReadyPreviewPluck(laneIndex)
    return
  }
  const evt = sessionRef.value.pressLane(laneIndex)
  const nextSnap = sessionRef.value.getSnapshot()
  snapshot.value = nextSnap
  if (nextSnap.missCount > lastMissCountAudio) lastMissCountAudio = nextSnap.missCount
  playLaneJudgeAudio(laneIndex, evt)
  syncJudgeFeedback(evt)
  checkChallengePostStep(nextSnap)
}

function handleLaneRelease(laneIndex: number): void {
  releaseGuqinVoice(laneIndex)
  if (phase.value !== 'playing') return
  const evt = sessionRef.value.releaseLane(laneIndex)
  const nextSnap = sessionRef.value.getSnapshot()
  snapshot.value = nextSnap
  syncJudgeFeedback(evt)
  checkChallengePostStep(nextSnap)
}

function handleWindowBlur(): void {
  stageRef.value?.clearEffects()
  for (let i = 0; i < CAM_DAI_LANE_COUNT; i += 1) {
    if (phase.value === 'playing' && snapshot.value.pressedLanes[i]) handleLaneRelease(i)
    else releaseGuqinVoice(i)
  }
}

function handleKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' || event.code === 'Escape') {
    event.preventDefault()
    event.stopImmediatePropagation()
    handleRequestDismiss()
    return
  }
  const isStartKey = event.code === 'Space' || event.key === ' ' || event.code === 'Enter' || event.key === 'Enter'
  if (isStartKey && phase.value !== 'completed') {
    event.preventDefault()
    event.stopImmediatePropagation()
    if (phase.value === 'ready' && !event.repeat) startPerformance()
    return
  }
  const lane = resolveCamDaiLaneIndexFromKey(event.code || event.key, event.key)
  if (lane === null) return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (!event.repeat && phase.value === 'playing') handleLanePress(lane)
}

function handleKeyUp(event: KeyboardEvent): void {
  const lane = resolveCamDaiLaneIndexFromKey(event.code || event.key, event.key)
  if (lane === null) return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (phase.value === 'playing') handleLaneRelease(lane)
}

function bindWindowEvents(bind: boolean): void {
  if (typeof window === 'undefined') return
  const fn = bind ? window.addEventListener.bind(window) : window.removeEventListener.bind(window)
  fn('keydown', handleKeyDown as EventListener, { capture: true })
  fn('keyup', handleKeyUp as EventListener, { capture: true })
  fn('blur', handleWindowBlur)
  fn('pagehide', restoreWorldBgm)
  fn('beforeunload', restoreWorldBgm)
}

onMounted(() => {
  if (!authSettingsRef.value && typeof queueMicrotask === 'function') queueMicrotask(() => { resolveAuthSettings() })
  trackPlayer.preload(selectedTrackId.value)
  bindWindowEvents(true)
  if (props.autoStart) startPerformance()
})
onBeforeUnmount(() => {
  stopActivePerformanceAudio()
  trackPlayer.dispose()
  bindWindowEvents(false)
  if (audioCtx && typeof audioCtx.close === 'function') { void audioCtx.close(); audioCtx = null }
})
</script>

<template>
  <div class="cam-backdrop" data-testid="cam-dai-minigame-modal" @click.self="!challengeSpec && phase !== 'playing' && handleRequestDismiss()">
    <section class="cam-pavilion" :style="PAVILION_STYLE">
      <span class="cam-pavilion-bg" aria-hidden="true" />
      <img class="cam-watermark" :src="WATERMARK_URL" alt="" aria-hidden="true" draggable="false" />
      <span class="cam-pavilion-frame" aria-hidden="true" />
      <header class="cam-header">
        <div class="cam-head-brand">
          <img class="cam-emblem" :src="EMBLEM_URL" alt="" aria-hidden="true" draggable="false" />
          <div class="cam-head-copy">
            <h2 class="cam-title">{{ challengeSpec ? tr(challengeSpec.bannerTitleKey) : tr('homestead.minigame.camDai.title') }}</h2>
            <p class="cam-sub">
              <template v-if="challengeSpec">
                {{ tr(selectedChart.nameKey) }} &middot; {{ selectedChart.bpm }} BPM &middot; {{ Math.round(selectedChart.durationMs / 1000) }}s
              </template>
              <template v-else>
                {{ tr(selectedChart.nameKey) }} &middot; {{ selectedChart.bpm }} BPM &middot; {{ tr(`homestead.minigame.camDai.difficulty.${selectedDifficulty}`) }}
              </template>
            </p>
          </div>
        </div>
        <div class="cam-head-actions">
          <button
            type="button"
            class="cam-mute-btn"
            data-testid="btn-cam-dai-audio-toggle"
            :aria-pressed="audioMuted"
            @click="toggleAudioMute"
          >
            {{ audioMuted ? tr('homestead.minigame.camDai.audioMutedLabel') : tr('homestead.minigame.camDai.audioOnLabel') }}
          </button>
          <WuxiaHelpButton :tooltip="camDaiHelpTooltip" variant="dark" test-id="cam-dai-help-btn" />
          <button v-if="phase !== 'completed'" type="button" class="cam-close-btn" data-testid="btn-cam-dai-close" :aria-label="tr('hud.m2.close')" @click="handleRequestDismiss">
            <img :src="CLOSE_URL" alt="" aria-hidden="true" draggable="false" />
          </button>
        </div>
      </header>
      <div class="cam-divider-row" aria-hidden="true"><img class="cam-divider-art" :src="DIVIDER_URL" alt="" draggable="false" /></div>

      <div v-if="phase !== 'completed'" class="cam-workspace">
        <div v-if="phase === 'ready' && challengeSpec" class="cam-challenge-banner" data-testid="cam-dai-challenge-banner">
          <strong class="cam-challenge-banner__title">{{ tr(challengeSpec.bannerTitleKey) }}</strong>
          <span class="cam-challenge-banner__sub">{{ tr(challengeSpec.bannerSubKey) }}</span>
        </div>

        <div v-if="phase === 'ready' && !isChallengeMode" class="cam-track-grid" data-testid="cam-dai-track-picker">
          <button
            v-for="chart in CAM_DAI_RHYTHM_CHARTS" :key="chart.trackId" type="button" class="cam-track-card cam-chrome-clean"
            :class="{ 'is-selected': selectedTrackId === chart.trackId }" :data-testid="`btn-cam-dai-track-${chart.trackId}`" @click="selectTrack(chart.trackId)"
          >
            <InkNineSlice chrome-id="scroll-title-plaque" layer="surface" />
            <span class="cam-track-name">{{ tr(chart.nameKey) }}</span>
            <span class="cam-track-foot">
              <span class="cam-diff-pips" aria-hidden="true"><i v-for="pip in 3" :key="pip" class="cam-jade-pip" :class="{ 'is-lit': pip <= chart.difficulty }" /></span>
              <span class="cam-track-meta">{{ chart.bpm }} BPM &middot; {{ Math.round(chart.durationMs / 1000) }}s</span>
            </span>
          </button>
        </div>

        <div v-if="phase === 'ready' && !isChallengeMode" class="cam-diff-bar" data-testid="cam-dai-difficulty-picker">
          <span class="cam-diff-lbl">{{ tr('homestead.minigame.camDai.difficultyLabel') }}</span>
          <div class="cam-diff-pills">
            <button
              v-for="tier in CAM_DAI_DIFFICULTIES"
              :key="tier"
              type="button"
              class="cam-diff-btn"
              :class="{ 'is-selected': selectedDifficulty === tier }"
              :data-testid="`btn-cam-dai-diff-${tier}`"
              @click="selectDifficulty(tier)"
            >
              {{ tr(`homestead.minigame.camDai.difficulty.${tier}`) }}
            </button>
          </div>
          <span class="cam-diff-summary">{{ tr(`homestead.minigame.camDai.difficultySummary.${selectedDifficulty}`) }}</span>
        </div>

        <template v-if="phase === 'countdown' || phase === 'playing'">
          <div class="cam-perf-strip">
            <div class="cam-pill-cluster">
              <div v-for="pill in hudPills" :key="pill.id" class="cam-res-pill cam-chrome-clean">
                <InkNineSlice chrome-id="resource-pill" layer="surface" />
                <span class="cam-pill-lbl">{{ tr(pill.labelKey) }}</span>
                <strong class="cam-pill-val" :data-testid="pill.testId">{{ pill.value }}</strong>
              </div>
            </div>
            <div class="cam-combo-callout">
              <div class="cam-combo-row">
                <strong class="cam-combo-num" :class="{ 'is-active': snapshot.combo > 0 }" data-testid="cam-dai-combo">{{ snapshot.combo }}</strong>
                <span class="cam-combo-mult" :class="{ 'is-boosted': snapshot.comboMultiplier > 1 }" data-testid="cam-dai-combo-mult">&times;{{ snapshot.comboMultiplier }}</span>
              </div>
              <span class="cam-combo-lbl">{{ tr('homestead.minigame.camDai.comboLabel') }}</span>
            </div>
            <div class="cam-grade-cluster">
              <span class="cam-grade-lbl">{{ tr('homestead.minigame.camDai.gradeLabel') }}</span>
              <div class="cam-grade-seal" :class="`is-grade-${snapshot.grade}`"><strong data-testid="cam-dai-live-grade">{{ snapshot.grade }}</strong></div>
            </div>
          </div>
          <div class="cam-incense-bar">
            <span class="cam-incense-track" aria-hidden="true" />
            <span class="cam-incense-fill" :style="{ transform: `scaleX(${progressPct / 100})`, opacity: progressPct > 0 ? 1 : 0 }" aria-hidden="true" />
          </div>
        </template>

        <div class="cam-stage-wrap">
          <CamDaiGuqinStage
            ref="stageRef" :phase="stagePhase" :snapshot="stageSnapshot" :judge-seq="judgeSeq" :last-judgement-key="lastJudgementKey"
            @press-lane="handleLanePress" @release-lane="handleLaneRelease" @start="startPerformance"
          />
          <div
            v-if="phase === 'countdown'"
            class="cam-countdown-overlay"
            data-testid="cam-dai-countdown-overlay"
            role="status"
            aria-live="assertive"
          >
            <span class="cam-countdown-ring" aria-hidden="true" />
            <span class="cam-countdown-num" :key="countdownNumber" data-testid="cam-dai-countdown-num">{{ countdownNumber }}</span>
          </div>
        </div>
      </div>

      <div v-else class="cam-result" data-testid="cam-dai-result-summary">
        <div class="cam-result-hero">
          <div class="cam-result-seal" :class="`is-grade-${snapshot.grade}`" data-testid="cam-dai-final-grade">{{ snapshot.grade }}</div>
          <div class="cam-result-stats">
            <h3 class="cam-result-heading">{{ tr('homestead.minigame.camDai.resultTitle') }}</h3>
            <p class="cam-result-line">{{ tr('homestead.minigame.camDai.resultStats', { score: snapshot.score, accuracy: snapshot.accuracyPct.toFixed(1), maxCombo: snapshot.maxCombo }) }}</p>
            <p class="cam-result-breakdown">{{ tr('homestead.minigame.camDai.resultBreakdown', { perfect: snapshot.perfectCount, good: snapshot.goodCount, miss: snapshot.missCount }) }}</p>
          </div>
        </div>
        <div v-if="!challengeSpec?.hideHomesteadRewards" class="cam-reward-box" data-testid="cam-dai-reward-preview">
          <span>{{ tr('homestead.minigame.camDai.rewardExp', { exp: snapshot.reward.expGain }) }}</span>
          <span>{{ tr('homestead.minigame.camDai.rewardMood', { mood: snapshot.reward.moodRecovery }) }}</span>
          <span>{{ tr('homestead.minigame.camDai.rewardMastery') }}</span>
          <span>{{ tr('homestead.minigame.camDai.rewardBgmUnlock') }}</span>
        </div>
        <div class="cam-footer-actions">
          <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-cam-dai-claim-reward" @click="emit('complete', sessionRef.toOutcome())">{{ tr('homestead.minigame.camDai.claimRewardBtn') }}</WuxiaActionButton>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.cam-backdrop { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.82); pointer-events: auto; }
.cam-pavilion { position: relative; isolation: isolate; width: min(940px, 94%); height: 91%; max-height: 92%; padding: 14px 22px 14px; display: flex; flex-direction: column; gap: 7px; overflow: hidden; box-shadow: 0 20px 44px rgba(0, 0, 0, 0.78); }
.cam-pavilion-bg { position: absolute; inset: 6px 4px 7px; z-index: 0; pointer-events: none; background: radial-gradient(ellipse at 22% 0%, rgba(232, 195, 90, 0.1), transparent 54%), linear-gradient(165deg, #14100d 0%, #1c1510 54%, #120d0a 100%); box-shadow: inset 0 0 38px rgba(0, 0, 0, 0.68); clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px); }
.cam-watermark { position: absolute; top: 8px; right: 8px; z-index: 1; height: 190px; width: auto; aspect-ratio: 2159 / 728; object-fit: contain; object-position: right top; mix-blend-mode: soft-light; opacity: 0.22; mask-image: linear-gradient(270deg, #000 0%, transparent 72%); -webkit-mask-image: linear-gradient(270deg, #000 0%, transparent 72%); pointer-events: none; }
.cam-pavilion-frame { position: absolute; inset: 0; z-index: 4; pointer-events: none; box-sizing: border-box; border: 15px solid transparent; border-image-source: var(--cam-frame); border-image-slice: 160; border-image-width: 15px; border-image-repeat: stretch; }
.cam-header, .cam-divider-row, .cam-workspace, .cam-result { position: relative; z-index: 3; }
.cam-header { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cam-head-actions { display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; }
.cam-mute-btn { padding: 4px 10px; border-radius: 999px; border: 1px solid rgba(212, 175, 94, 0.55); background: rgba(28, 22, 16, 0.88); color: #f4dca2; font-family: var(--hk-font-ui); font-size: 11px; font-weight: 600; cursor: pointer; transition: border-color 120ms ease, background-color 120ms ease; }
.cam-mute-btn:hover { border-color: #f6d57f; background: rgba(48, 36, 22, 0.94); }
.cam-mute-btn[aria-pressed='true'] { color: #b7a47d; border-color: rgba(164, 144, 108, 0.42); }
.cam-head-brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
.cam-emblem { width: 40px; height: 40px; object-fit: contain; flex-shrink: 0; }
.cam-head-copy, .cam-result-stats { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.cam-title { margin: 0; font-family: var(--hk-font-display); font-size: 23px; font-weight: 400; line-height: 1.1; color: #f6dc9c; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.72); }
.cam-sub { margin: 0; font-size: 12px; color: #c7b084; font-variant-numeric: tabular-nums; }
.cam-close-btn { width: 34px; aspect-ratio: 103 / 105; padding: 0; border: 0; background: none; cursor: pointer; flex-shrink: 0; transition: transform 120ms ease, filter 120ms ease; }
.cam-close-btn img { display: block; width: 100%; height: 100%; object-fit: contain; }
.cam-close-btn:hover { transform: scale(1.07); filter: brightness(1.12); }
.cam-divider-row { flex-shrink: 0; display: flex; align-items: center; justify-content: center; gap: 8px; }
.cam-divider-row::before, .cam-divider-row::after { content: ''; flex: 1; height: 1px; background: linear-gradient(90deg, transparent, rgba(212, 175, 94, 0.45), transparent); }
.cam-divider-art { display: block; width: min(440px, 84%); height: auto; aspect-ratio: 737 / 42; object-fit: contain; flex-shrink: 0; }
.cam-workspace, .cam-result { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 7px; }
.cam-stage-wrap { position: relative; flex: 1 1 0; min-height: 260px; display: flex; flex-direction: column; }
.cam-countdown-overlay { position: absolute; inset: 0; z-index: 10; pointer-events: none; display: grid; place-items: center; background: radial-gradient(circle at 50% 48%, rgba(18, 13, 9, 0.56), rgba(10, 7, 5, 0.18) 54%, transparent 76%); }
.cam-countdown-ring { position: absolute; width: 126px; height: 126px; border-radius: 50%; border: 2px solid rgba(246, 213, 127, 0.58); box-shadow: 0 0 24px rgba(232, 195, 90, 0.42), inset 0 0 18px rgba(125, 196, 174, 0.25); }
.cam-countdown-num { position: relative; font-family: var(--hk-font-display); font-size: 74px; line-height: 1; color: #ffe69c; text-shadow: 0 0 22px rgba(232, 195, 90, 0.85), 0 4px 12px rgba(0, 0, 0, 0.92); animation: camCountPop 380ms cubic-bezier(0.22, 1, 0.36, 1); }
@keyframes camCountPop { 0% { opacity: 0.2; transform: scale(1.32); } 100% { opacity: 1; transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .cam-countdown-num { animation: none; } }
:global(html[data-reduced-motion='true']) .cam-countdown-num { animation: none; }
.cam-chrome-clean :deep(.wx-nine-slice) { background-color: transparent !important; }
.cam-challenge-banner { flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 8px 14px; border-radius: 6px; border: 1px solid rgba(125, 196, 174, 0.44); background: linear-gradient(90deg, rgba(16, 30, 36, 0.78), rgba(24, 34, 42, 0.86), rgba(16, 30, 36, 0.78)); text-align: center; }
.cam-challenge-banner__title { font-family: var(--hk-font-display); font-size: 16px; color: #f6e1ad; letter-spacing: 0.04em; }
.cam-challenge-banner__sub { font-size: 12px; color: #a7dfd0; }
.cam-track-grid { flex-shrink: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 7px; }
.cam-diff-bar { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 5px 10px; border-radius: 6px; border: 1px solid rgba(212, 175, 94, 0.34); background: rgba(24, 18, 13, 0.72); }
.cam-diff-lbl { font-size: 11px; font-weight: 700; color: #d8c092; }
.cam-diff-pills { display: inline-flex; align-items: center; gap: 6px; }
.cam-diff-btn { padding: 3px 11px; border-radius: 999px; border: 1px solid rgba(212, 175, 94, 0.4); background: rgba(38, 29, 20, 0.84); color: #cdb68a; font-family: var(--hk-font-ui); font-size: 11px; font-weight: 600; cursor: pointer; transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease; }
.cam-diff-btn:hover { border-color: #f6d57f; color: #f6e4b4; }
.cam-diff-btn.is-selected { border-color: #f6d57f; background: rgba(124, 88, 28, 0.56); color: #fff0c2; box-shadow: 0 0 8px rgba(232, 195, 90, 0.36); }
.cam-diff-summary { font-size: 11px; color: #9ad8c3; }
.cam-track-card { position: relative; isolation: isolate; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 54px; padding: 7px 18px; border: 0; background: transparent; cursor: pointer; text-align: center; filter: brightness(0.86) saturate(0.88); transition: transform 120ms ease, filter 140ms ease; }
.cam-track-card:hover { filter: brightness(1.06); }
.cam-track-card.is-selected { filter: brightness(1.16); transform: translateY(-1px); }
.cam-track-card.is-selected::after { content: ''; position: absolute; left: 20%; right: 20%; bottom: 2px; height: 2px; z-index: 2; background: linear-gradient(90deg, transparent, #f6d57f, transparent); }
.cam-track-name { position: relative; z-index: 1; font-family: var(--hk-font-display); font-size: 13px; color: #f6e1ad; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.cam-track-foot { position: relative; z-index: 1; display: inline-flex; align-items: center; gap: 5px; }
.cam-diff-pips { display: inline-flex; align-items: center; gap: 3px; }
.cam-jade-pip { width: 5px; height: 5px; transform: rotate(45deg); background: rgba(154, 134, 98, 0.28); border: 1px solid rgba(186, 156, 98, 0.35); }
.cam-jade-pip.is-lit { background: #8ed4be; border-color: #dcf7ee; box-shadow: 0 0 5px rgba(125, 196, 174, 0.85); }
.cam-track-meta { font-size: 10px; color: #bda77e; font-variant-numeric: tabular-nums; white-space: nowrap; }
.cam-perf-strip { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 10px; }
.cam-pill-cluster { display: flex; align-items: center; gap: 6px; }
.cam-res-pill { position: relative; isolation: isolate; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 38px; padding: 4px 18px; line-height: 1.12; }
.cam-pill-lbl { position: relative; z-index: 1; font-size: 9.5px; color: #b79f74; letter-spacing: 0.03em; white-space: nowrap; }
.cam-pill-val { position: relative; z-index: 1; font-size: 13px; font-weight: 700; color: #f8e5b8; font-variant-numeric: tabular-nums; }
.cam-combo-callout { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 96px; line-height: 1; }
.cam-combo-row { display: inline-flex; align-items: baseline; gap: 5px; }
.cam-combo-num { font-family: var(--hk-font-display); font-size: 30px; font-weight: 400; font-variant-numeric: tabular-nums; color: #c7b187; text-shadow: 0 2px 5px rgba(0, 0, 0, 0.85); transition: color 120ms ease, text-shadow 120ms ease; }
.cam-combo-num.is-active { color: #ffe38e; text-shadow: 0 0 14px rgba(232, 195, 90, 0.72), 0 2px 5px rgba(0, 0, 0, 0.9); }
.cam-combo-mult { padding: 1px 6px; border-radius: 999px; border: 1px solid rgba(212, 175, 94, 0.42); background: rgba(34, 24, 15, 0.86); color: #cdb68a; font-size: 11px; font-weight: 700; font-variant-numeric: tabular-nums; }
.cam-combo-mult.is-boosted { border-color: #f6d57f; background: rgba(132, 92, 24, 0.62); color: #fff1bd; }
.cam-combo-lbl { font-size: 10px; letter-spacing: 0.09em; color: #bfa679; margin-top: 2px; }
.cam-grade-cluster { display: flex; align-items: center; justify-content: flex-end; gap: 8px; }
.cam-grade-lbl { font-size: 11px; color: #bfa679; letter-spacing: 0.04em; }
.cam-grade-seal { width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; border: 1.5px solid rgba(226, 188, 102, 0.72); background: radial-gradient(circle, rgba(58, 43, 22, 0.86), rgba(16, 12, 9, 0.95)); box-shadow: inset 0 0 8px rgba(232, 195, 90, 0.24), 0 0 10px rgba(0, 0, 0, 0.45); font-family: var(--hk-font-display); font-size: 20px; }
.cam-grade-seal.is-grade-S { color: #ffe285; border-color: #f6d57f; box-shadow: 0 0 12px rgba(232, 195, 90, 0.56); }
.cam-grade-seal.is-grade-A { color: #94dec7; border-color: #7dc4ae; }
.cam-grade-seal.is-grade-B { color: #a3c8ea; border-color: #7ca7cf; }
.cam-grade-seal.is-grade-C { color: #d4c4a2; }
.cam-incense-bar { position: relative; width: 100%; height: 12px; }
.cam-incense-track, .cam-incense-fill { position: absolute; top: 0; bottom: 0; left: 0; box-sizing: border-box; pointer-events: none; border-style: solid; border-color: transparent; border-image-repeat: stretch; }
.cam-incense-track { right: 0; border-width: 0 9px; border-image-source: var(--cam-slider-track); border-image-slice: 0 18 fill; border-image-width: 0 9px; }
.cam-incense-fill { width: 100%; border-width: 0 7px; border-image-source: var(--cam-slider-fill); border-image-slice: 0 14 fill; border-image-width: 0 7px; transform-origin: left center; transition: transform 80ms linear; }
.cam-result-hero { display: flex; align-items: center; gap: 18px; padding: 16px 18px; border-radius: 6px; border: 1px solid rgba(212, 175, 94, 0.45); background: linear-gradient(155deg, rgba(28, 20, 14, 0.92), rgba(15, 11, 8, 0.96)); }
.cam-result-seal { width: 76px; height: 76px; aspect-ratio: 1; flex-shrink: 0; display: grid; place-items: center; background-image: var(--cam-seal-red); background-size: contain; background-repeat: no-repeat; background-position: center; font-family: var(--hk-font-display); font-size: 36px; font-weight: 400; line-height: 1; color: #fff4d6; text-shadow: 0 2px 4px rgba(72, 10, 6, 0.88); }
.cam-result-seal.is-grade-S { border-radius: 50%; box-shadow: 0 0 14px rgba(232, 176, 86, 0.55); }
.cam-result-heading { margin: 0; font-family: var(--hk-font-display); font-size: 20px; font-weight: 400; color: #f9e1a8; }
.cam-result-line, .cam-result-breakdown { margin: 0; font-size: 12.5px; color: #d8c69d; font-variant-numeric: tabular-nums; }
.cam-reward-box { display: flex; flex-wrap: wrap; gap: 8px; padding: 10px 14px; border-radius: 6px; border: 1px solid rgba(125, 196, 174, 0.4); background: rgba(20, 38, 32, 0.56); color: #cdeee1; font-size: 12.5px; font-weight: 600; }
.cam-footer-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
</style>
