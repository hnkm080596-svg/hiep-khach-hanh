<script setup lang="ts">
// Lo Dan (Y Thuat) 3-phase flame heat & herb-drop alchemy minigame modal (Wave 3, x1/x3/x5).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import type { CraftBatchSize, CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import {
  createLoDanAlchemySession,
  LO_DAN_HERB_WINDOWS,
  type LoDanDropTiming,
  type LoDanSnapshot,
} from '@/core/homestead/LoDanAlchemyEngine'
import CraftPrepOverlay from './CraftPrepOverlay.vue'
import {
  buildLoDanArcPath,
  LO_DAN_ARC_SWEEP_DEG,
  LO_DAN_DEFAULT_HERBS,
  LO_DAN_FALLBACK_VI,
  LoDanAudioController,
  LoDanCanvasFxController,
  measureLoDanStageTargets,
  type LoDanIngredientView,
} from './loDanCanvasFx'

const DEFAULT_COUNTDOWN_MS = 2400
const RING_CIRCUMFERENCE = 2 * Math.PI * 37

const props = withDefaults(
  defineProps<{
    readonly recipeName: string
    readonly batchCount: CraftBatchSize
    readonly recipeIconPath?: string
    readonly ingredients?: readonly LoDanIngredientView[]
    readonly autoStart?: boolean
    readonly countdownMs?: number
  }>(),
  {
    recipeIconPath: undefined,
    ingredients: undefined,
    autoStart: false,
    countdownMs: DEFAULT_COUNTDOWN_MS,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly grade: CraftMinigameGrade; readonly quality: number }): void
}>()

const { t, te } = useI18n()
function tr(key: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  let out = LO_DAN_FALLBACK_VI[key] ?? key
  if (params) {
    for (const [k, v] of Object.entries(params)) out = out.replaceAll(`{${k}}`, String(v))
  }
  return out
}

const session = createLoDanAlchemySession()
const snap = ref<LoDanSnapshot>(session.getSnapshot())
const phase = ref<'ready' | 'countdown' | 'playing'>('ready')
const countdownRemainingMs = ref(0)
const chamberRef = ref<HTMLElement | null>(null)
const cauldronRef = ref<HTMLElement | null>(null)
const leftHerbRef = ref<HTMLElement | null>(null)
const rightHerbRef = ref<HTMLElement | null>(null)
const fxCanvasRef = ref<HTMLCanvasElement | null>(null)

const audio = new LoDanAudioController()
let fxCtrl: LoDanCanvasFxController | null = null
let resizeObs: ResizeObserver | null = null
let rafId: number | null = null
let lastFrameMs: number | null = null
let openerEl: HTMLElement | null = null
let stokeWasPointerHold = false
let ventWasPointerHold = false
let stokeGuardResetTimer: ReturnType<typeof setTimeout> | null = null
let ventGuardResetTimer: ReturnType<typeof setTimeout> | null = null
let lastPhaseSeen = snap.value.phaseIndex
let lastStatusSeen = snap.value.status

const isSessionActive = computed(() => snap.value.status === 'playing')
const isPlayingPhase = computed(() => phase.value === 'playing' && isSessionActive.value)
const isFinished = computed(() => !isSessionActive.value)
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const countdownNumber = computed(() =>
  Math.min(3, Math.max(1, Math.ceil((countdownRemainingMs.value / Math.max(1, props.countdownMs)) * 3))),
)
const herbPair = computed<readonly [LoDanIngredientView, LoDanIngredientView]>(() => {
  const list = props.ingredients
  if (!list || list.length === 0) return LO_DAN_DEFAULT_HERBS
  return [list[0]!, list[1] ?? list[0]!]
})

const fullTrackArcPath = buildLoDanArcPath(0, 100)
const coolArcPath = buildLoDanArcPath(0, 32)
const warmArcPath = buildLoDanArcPath(32, 76)
const hotArcPath = buildLoDanArcPath(76, 100)
const optimalArcPath = computed(() => buildLoDanArcPath(snap.value.optimalMin, snap.value.optimalMax))
const inOptimalBand = computed(
  () => snap.value.heatExact >= snap.value.optimalMin && snap.value.heatExact <= snap.value.optimalMax,
)
const needleDeg = computed(() => ((snap.value.heatExact - 50) / 50) * (LO_DAN_ARC_SWEEP_DEG * 0.5))
const needleStyle = computed(() => ({
  transform: `translate3d(-50%, 0, 0) rotate(${needleDeg.value.toFixed(2)}deg)`,
}))

function herbWindowDashOffset(idx: 0 | 1): string {
  if (snap.value.activeHerbWindowIndex !== idx) return '0'
  const [start, end] = LO_DAN_HERB_WINDOWS[idx]!
  const frac = Math.max(0, Math.min(1, (end - snap.value.elapsedMs) / Math.max(1, end - start)))
  return (RING_CIRCUMFERENCE * (1 - frac)).toFixed(2)
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function clearHoldInputs(): void {
  if (stokeGuardResetTimer !== null) { clearTimeout(stokeGuardResetTimer); stokeGuardResetTimer = null }
  if (ventGuardResetTimer !== null) { clearTimeout(ventGuardResetTimer); ventGuardResetTimer = null }
  stokeWasPointerHold = false
  ventWasPointerHold = false
  session.setStoking(false)
  session.setVenting(false)
  snap.value = session.getSnapshot()
}

function syncAudioAndFxState(next: LoDanSnapshot): void {
  if (next.phaseIndex !== lastPhaseSeen) {
    lastPhaseSeen = next.phaseIndex
    audio.playPhaseShift()
  }
  if (next.status !== lastStatusSeen) {
    lastStatusSeen = next.status
    if (next.status === 'won' || next.status === 'failed') {
      audio.playComplete(next.status === 'won', next.estimatedGrade)
    }
  }
}

function syncStageTargets(): void {
  const targets = measureLoDanStageTargets(chamberRef.value, cauldronRef.value, leftHerbRef.value, rightHerbRef.value)
  if (targets) fxCtrl?.setStageTargets(targets)
}

function scheduleDrainOrStop(): void {
  if (fxCtrl?.hasActiveEffects() && typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(stepFrame)
  } else {
    stopLoop()
  }
}

function stepFrame(timestamp: number): void {
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  if (!isSessionActive.value) {
    fxCtrl?.tickAndRender(dt / 1000, snap.value, false)
    scheduleDrainOrStop()
    return
  }
  if (phase.value === 'countdown') {
    countdownRemainingMs.value = Math.max(0, countdownRemainingMs.value - dt)
    if (countdownRemainingMs.value <= 0) phase.value = 'playing'
    fxCtrl?.tickAndRender(dt / 1000, snap.value, false)
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
    return
  }
  const next = session.step(dt)
  snap.value = next
  syncAudioAndFxState(next)
  fxCtrl?.tickAndRender(dt / 1000, next, isPlayingPhase.value)
  if (!isSessionActive.value) { clearHoldInputs(); scheduleDrainOrStop(); return }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startCraft(): void {
  if (phase.value !== 'ready' || !isSessionActive.value) return
  stopLoop()
  if (props.countdownMs > 0) {
    countdownRemainingMs.value = props.countdownMs
    phase.value = 'countdown'
  } else {
    countdownRemainingMs.value = 0
    phase.value = 'playing'
  }
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startStokeHold(event: PointerEvent): void {
  if (!isPlayingPhase.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if (stokeGuardResetTimer !== null) { clearTimeout(stokeGuardResetTimer); stokeGuardResetTimer = null }
  stokeWasPointerHold = true
  session.setStoking(true)
  audio.playStoke()
  fxCtrl?.emitStokeImpulse()
  snap.value = session.getSnapshot()
}

function stopStokeHold(resetClickGuard = false): void {
  if (stokeGuardResetTimer !== null) { clearTimeout(stokeGuardResetTimer); stokeGuardResetTimer = null }
  if (resetClickGuard) stokeWasPointerHold = false
  else if (stokeWasPointerHold) {
    stokeGuardResetTimer = setTimeout(() => { stokeGuardResetTimer = null; stokeWasPointerHold = false }, 0)
  }
  session.setStoking(false)
  snap.value = session.getSnapshot()
}

function handleStokeClick(): void {
  if (!isPlayingPhase.value) return
  if (stokeGuardResetTimer !== null) { clearTimeout(stokeGuardResetTimer); stokeGuardResetTimer = null }
  if (stokeWasPointerHold) { stokeWasPointerHold = false; return }
  session.stokeBellows()
  audio.playStoke()
  fxCtrl?.emitStokeImpulse()
  snap.value = session.getSnapshot()
}

function startVentHold(event: PointerEvent): void {
  if (!isPlayingPhase.value) return
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if (ventGuardResetTimer !== null) { clearTimeout(ventGuardResetTimer); ventGuardResetTimer = null }
  ventWasPointerHold = true
  session.setVenting(true)
  audio.playVent()
  fxCtrl?.emitVentImpulse()
  snap.value = session.getSnapshot()
}

function stopVentHold(resetClickGuard = false): void {
  if (ventGuardResetTimer !== null) { clearTimeout(ventGuardResetTimer); ventGuardResetTimer = null }
  if (resetClickGuard) ventWasPointerHold = false
  else if (ventWasPointerHold) {
    ventGuardResetTimer = setTimeout(() => { ventGuardResetTimer = null; ventWasPointerHold = false }, 0)
  }
  session.setVenting(false)
  snap.value = session.getSnapshot()
}

function handleVentClick(): void {
  if (!isPlayingPhase.value) return
  if (ventGuardResetTimer !== null) { clearTimeout(ventGuardResetTimer); ventGuardResetTimer = null }
  if (ventWasPointerHold) { ventWasPointerHold = false; return }
  session.ventSteam()
  audio.playVent()
  fxCtrl?.emitVentImpulse()
  snap.value = session.getSnapshot()
}

function triggerDropEffects(winIdx: number, timing: LoDanDropTiming): void {
  audio.playHerbDrop(timing)
  fxCtrl?.emitDropBurst(winIdx, timing, tr(`homestead.craftMinigames.alchemy.feedback.${timing}`))
  fxCtrl?.tickAndRender(0.016, snap.value, isPlayingPhase.value)
}

function handleDropHerb(): void {
  if (!isPlayingPhase.value) return
  const res = session.dropHerb()
  const next = session.getSnapshot()
  snap.value = next
  if (res.ok && res.timing && next.lastDropFeedback) {
    triggerDropEffects(next.lastDropFeedback.windowIndex, res.timing)
  }
}

function handleCancel(): void {
  stopLoop()
  clearHoldInputs()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', { grade: outcome.grade, quality: outcome.quality })
}

function handleDismissOrClaim(): void {
  if (snap.value.status === 'won') {
    handleClaim()
    return
  }
  handleCancel()
}

function isShiftKey(e: KeyboardEvent): boolean {
  return e.key === 'Shift' || e.code === 'ShiftLeft' || e.code === 'ShiftRight'
}

function isSpaceKey(e: KeyboardEvent): boolean {
  return e.code === 'Space' || e.key === ' '
}

function isHerbKey(e: KeyboardEvent): boolean {
  return e.code === 'KeyE' || e.key === 'e' || e.key === 'E'
}

function handlePlayingKeydown(event: KeyboardEvent): void {
  if (isSpaceKey(event)) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (!event.repeat) {
      session.setStoking(true); audio.playStoke(); fxCtrl?.emitStokeImpulse(); snap.value = session.getSnapshot()
    }
    return
  }
  if (isShiftKey(event)) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (!event.repeat) {
      session.setVenting(true); audio.playVent(); fxCtrl?.emitVentImpulse(); snap.value = session.getSnapshot()
    }
    return
  }
  if (isHerbKey(event)) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (!event.repeat) handleDropHerb()
  }
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' || event.code === 'Escape') {
    event.preventDefault(); event.stopImmediatePropagation(); handleDismissOrClaim(); return
  }
  const isStartKey = isSpaceKey(event) || event.code === 'Enter' || event.key === 'Enter'
  if (isStartKey && phase.value !== 'playing') {
    event.preventDefault(); event.stopImmediatePropagation()
    if (phase.value === 'ready' && !event.repeat) startCraft()
    return
  }
  if (!isPlayingPhase.value) {
    if (isSessionActive.value && phase.value === 'countdown' && (isShiftKey(event) || isHerbKey(event))) {
      event.preventDefault(); event.stopImmediatePropagation()
    }
    return
  }
  handlePlayingKeydown(event)
}

function handleWindowKeyup(event: KeyboardEvent): void {
  if (!isSessionActive.value) return
  if (isSpaceKey(event)) {
    event.preventDefault(); event.stopImmediatePropagation()
    session.setStoking(false); snap.value = session.getSnapshot()
  } else if (isShiftKey(event)) {
    event.preventDefault(); event.stopImmediatePropagation()
    session.setVenting(false); snap.value = session.getSnapshot()
  }
}

function handleWindowBlur(): void { clearHoldInputs() }

watch(
  () => fxCanvasRef.value,
  (canvas) => {
    if (!canvas || fxCtrl) return
    fxCtrl = new LoDanCanvasFxController(canvas)
    fxCtrl.tickAndRender(0.016, snap.value, false)
  },
  { immediate: true },
)

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleWindowKeydown, { capture: true })
    window.addEventListener('keyup', handleWindowKeyup, { capture: true })
    window.addEventListener('blur', handleWindowBlur)
  }
  if (fxCanvasRef.value && !fxCtrl) {
    fxCtrl = new LoDanCanvasFxController(fxCanvasRef.value)
    fxCtrl.tickAndRender(0.016, snap.value, false)
  }
  if (typeof ResizeObserver !== 'undefined' && chamberRef.value) {
    resizeObs = new ResizeObserver(() => {
      if (!chamberRef.value) return
      fxCtrl?.resize(chamberRef.value.clientWidth, chamberRef.value.clientHeight)
      syncStageTargets()
    })
    resizeObs.observe(chamberRef.value)
  }
  syncStageTargets()
  if (props.autoStart) startCraft()
})

onBeforeUnmount(() => {
  stopLoop()
  clearHoldInputs()
  resizeObs?.disconnect()
  fxCtrl?.dispose()
  audio.dispose()
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
    window.removeEventListener('keyup', handleWindowKeyup, { capture: true })
    window.removeEventListener('blur', handleWindowBlur)
  }
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="lam-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="lam-title"
    data-testid="alchemy-minigame-modal"
    @click.self="isSessionActive && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="lam-panel" title-id="lam-title">
      <template #header>
        <div class="lam-head">
          <h2 id="lam-title" class="wx-panel__title lam-title">{{ tr('homestead.craftMinigames.alchemy.modalTitle') }}</h2>
          <span class="lam-chip">
            <img v-if="recipeIconPath" :src="recipeIconPath" alt="" class="lam-chip-icon" draggable="false" />
            <span>{{ recipeName }} x{{ batchCount }}</span>
          </span>
        </div>
      </template>

      <template #actions>
        <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-alchemy-cancel" @click="handleDismissOrClaim">
          {{ isSessionActive ? tr('homestead.craftMinigames.cancelBtn') : tr('common.close') }}
        </WuxiaActionButton>
      </template>

      <div class="lam-body">
        <div class="lam-metrics">
          <span class="lam-pill" :class="{ 'is-optimal': inOptimalBand }" data-testid="alchemy-heat-value">
            {{ tr('homestead.craftMinigames.alchemy.heatLabel', { heat: Math.round(snap.heat) }) }}
          </span>
          <span class="lam-pill">{{ tr('homestead.craftMinigames.alchemy.qualityLabel', { quality: snap.quality }) }}</span>
          <span class="lam-chip is-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          <span class="lam-pill lam-timer">{{ remainingSec }}s</span>
        </div>

        <div ref="chamberRef" class="lam-chamber" :aria-label="tr('homestead.craftMinigames.alchemy.cauldronAria')">
          <canvas ref="fxCanvasRef" class="lam-canvas" aria-hidden="true" />
          <span class="lam-corner lam-corner-tl" aria-hidden="true" />
          <span class="lam-corner lam-corner-tr" aria-hidden="true" />
          <span class="lam-corner lam-corner-bl" aria-hidden="true" />
          <span class="lam-corner lam-corner-br" aria-hidden="true" />

          <div class="lam-phase-pill" :data-phase-index="snap.phaseIndex">
            <span>{{ tr(`homestead.craftMinigames.alchemy.phases.${snap.phaseIndex}`) }}</span>
            <small>{{ tr('homestead.craftMinigames.alchemy.bandRange', { min: Math.round(snap.optimalMin), max: Math.round(snap.optimalMax) }) }}</small>
          </div>

          <div class="lam-arc-wrap">
            <svg class="lam-arc-svg" viewBox="0 0 360 196" aria-hidden="true">
              <defs>
                <linearGradient id="lamBronzeGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stop-color="#c9a45c" />
                  <stop offset="50%" stop-color="#7c5b28" />
                  <stop offset="100%" stop-color="#b88c42" />
                </linearGradient>
                <linearGradient id="lamOptimalGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stop-color="#48d88a" />
                  <stop offset="50%" stop-color="#ffe078" />
                  <stop offset="100%" stop-color="#48d88a" />
                </linearGradient>
              </defs>
              <path :d="fullTrackArcPath" class="lam-arc-bezel" />
              <path :d="fullTrackArcPath" class="lam-arc-groove" />
              <path :d="coolArcPath" class="lam-arc-cool" />
              <path :d="warmArcPath" class="lam-arc-warm" />
              <path :d="hotArcPath" class="lam-arc-hot" />
              <path :d="optimalArcPath" class="lam-arc-optimal" :class="{ 'is-active': inOptimalBand }" />
              <path :d="optimalArcPath" class="lam-arc-optimal-core" :class="{ 'is-active': inOptimalBand }" />
            </svg>
            <div class="lam-needle-track" :style="needleStyle">
              <svg viewBox="0 0 18 112" class="lam-needle-blade" :class="{ 'is-optimal': inOptimalBand, 'is-extreme': snap.extremeMs > 0 }" aria-hidden="true">
                <polygon points="9,2 15,34 11,94 7,94 3,34" :fill="snap.extremeMs > 0 ? '#ff6f52' : inOptimalBand ? '#8ff5b6' : '#e6b85c'" stroke="#3e270b" stroke-width="1.2" />
                <polygon points="9,2 15,34 9,92" fill="rgba(255, 252, 224, 0.45)" />
                <circle cx="9" cy="96" r="4" fill="#d9ad54" stroke="#4a3110" stroke-width="1.2" />
              </svg>
            </div>
          </div>

          <div class="lam-stage-row">
            <div
              v-for="(herb, idx) in herbPair"
              :key="`${idx}-${herb.itemId}`"
              class="lam-herb-slot"
              :class="{
                'is-left': idx === 0,
                'is-right': idx === 1,
                'is-window-active': snap.activeHerbWindowIndex === idx,
                'is-dropped': snap.droppedWindows[idx],
              }"
            >
              <div
                :ref="(el) => { if (idx === 0) leftHerbRef = el as HTMLElement | null; else rightHerbRef = el as HTMLElement | null }"
                class="lam-herb-frame"
              >
                <svg class="lam-herb-ring-svg" viewBox="0 0 84 84" aria-hidden="true">
                  <circle cx="42" cy="42" r="37" class="lam-ring-bg" />
                  <circle
                    v-if="snap.activeHerbWindowIndex === idx"
                    cx="42"
                    cy="42"
                    r="37"
                    class="lam-ring-fg"
                    :stroke-dasharray="RING_CIRCUMFERENCE.toFixed(2)"
                    :stroke-dashoffset="herbWindowDashOffset(idx as 0 | 1)"
                  />
                </svg>
                <svg class="lam-herb-oct-svg" viewBox="0 0 76 76" aria-hidden="true">
                  <polygon points="24,4 52,4 72,24 72,52 52,72 24,72 4,52 4,24" class="lam-oct-outer" />
                  <polygon points="26,8 50,8 68,26 68,50 50,68 26,68 8,50 8,26" class="lam-oct-inner" />
                </svg>
                <div class="lam-herb-oct">
                  <img :src="herb.iconPath" :alt="herb.name" class="lam-herb-icon" draggable="false" />
                </div>
                <span v-if="snap.activeHerbWindowIndex === idx" class="lam-herb-badge is-ready">
                  {{ tr('homestead.craftMinigames.alchemy.dropPrompt') }}
                </span>
                <span v-else-if="snap.droppedWindows[idx]" class="lam-herb-badge is-done">
                  {{ tr('homestead.craftMinigames.alchemy.droppedDone') }}
                </span>
              </div>
              <span class="lam-herb-name">{{ herb.name }}</span>
            </div>

            <div ref="cauldronRef" class="lam-cauldron-box" aria-hidden="true">
              <svg class="lam-cauldron-svg" viewBox="0 0 220 156">
                <defs>
                  <linearGradient id="lamCauldronMetal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#9e7f48" />
                    <stop offset="35%" stop-color="#5e4929" />
                    <stop offset="100%" stop-color="#2c2112" />
                  </linearGradient>
                  <linearGradient id="lamRimGold" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stop-color="#7c5d2c" />
                    <stop offset="50%" stop-color="#e3be6d" />
                    <stop offset="100%" stop-color="#7c5d2c" />
                  </linearGradient>
                  <radialGradient id="lamMouthGlow" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0%" stop-color="#fff8c8" />
                    <stop offset="55%" stop-color="#8de6a2" />
                    <stop offset="100%" stop-color="#284c38" />
                  </radialGradient>
                </defs>
                <ellipse cx="110" cy="146" rx="82" ry="7" fill="rgba(8, 12, 10, 0.72)" />
                <line x1="76" y1="145" x2="144" y2="136" stroke="#5b3416" stroke-width="5" stroke-linecap="round" />
                <line x1="76" y1="136" x2="144" y2="145" stroke="#47260e" stroke-width="5" stroke-linecap="round" />
                <path d="M 60 105 L 54 140 Q 60 144 68 139 L 76 112 Z" fill="url(#lamCauldronMetal)" stroke="#b38e4d" stroke-width="1.4" />
                <path d="M 160 105 L 166 140 Q 160 144 152 139 L 144 112 Z" fill="url(#lamCauldronMetal)" stroke="#b38e4d" stroke-width="1.4" />
                <path d="M 103 114 L 105 144 Q 110 147 115 144 L 117 114 Z" fill="url(#lamCauldronMetal)" stroke="#b38e4d" stroke-width="1.4" />
                <path d="M 46 56 Q 26 52 28 72 Q 30 88 49 85" fill="none" stroke="url(#lamRimGold)" stroke-width="6" stroke-linecap="round" />
                <path d="M 174 56 Q 194 52 192 72 Q 190 88 171 85" fill="none" stroke="url(#lamRimGold)" stroke-width="6" stroke-linecap="round" />
                <path d="M 52 44 C 44 82 54 122 110 122 C 166 122 176 82 168 44 Z" fill="url(#lamCauldronMetal)" stroke="#c7a055" stroke-width="1.8" />
                <path d="M 70 76 Q 82 64 94 76 T 118 76 T 146 76" fill="none" stroke="#c7a055" stroke-width="2" opacity="0.68" />
                <path d="M 74 96 Q 92 106 110 96 Q 128 106 146 96" fill="none" stroke="#9e7f48" stroke-width="1.8" opacity="0.62" />
                <ellipse cx="110" cy="44" rx="60" ry="11" fill="url(#lamRimGold)" stroke="#f2d68a" stroke-width="1.4" />
                <ellipse cx="110" cy="44" rx="50" ry="7.5" fill="url(#lamMouthGlow)" />
              </svg>
            </div>
          </div>

          <div class="lam-hearth-floor" aria-hidden="true" />
        </div>

        <div class="lam-window-slot">
          <div v-if="snap.activeHerbWindowIndex !== null" class="lam-window-alert" data-testid="alchemy-herb-window-banner">
            {{ tr('homestead.craftMinigames.alchemy.herbWindowReady', { step: snap.activeHerbWindowIndex + 1 }) }}
          </div>
          <p v-else class="lam-hint">{{ tr('homestead.craftMinigames.alchemy.instructions') }}</p>
        </div>

        <div v-if="isPlayingPhase" class="lam-controls">
          <WuxiaActionButton :filter-art="false" :gold="snap.isStoking" data-testid="btn-alchemy-stoke" @pointerdown="startStokeHold" @pointerup="stopStokeHold(false)" @pointerleave="stopStokeHold(true)" @pointercancel="stopStokeHold(true)" @click="handleStokeClick">
            {{ tr('homestead.craftMinigames.alchemy.stokeBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton :filter-art="false" :gold="snap.isVenting" data-testid="btn-alchemy-vent" @pointerdown="startVentHold" @pointerup="stopVentHold(false)" @pointerleave="stopVentHold(true)" @pointercancel="stopVentHold(true)" @click="handleVentClick">
            {{ tr('homestead.craftMinigames.alchemy.ventBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton :filter-art="false" :gold="snap.activeHerbWindowIndex !== null" data-testid="btn-alchemy-drop-herb" @click="handleDropHerb">
            {{ tr('homestead.craftMinigames.alchemy.dropHerbBtn') }}
          </WuxiaActionButton>
        </div>

        <div v-else-if="isFinished" class="lam-result" data-testid="alchemy-minigame-result">
          <div class="lam-result-copy">
            <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
            <span>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}</span>
          </div>
          <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-alchemy-claim" @click="handleClaim">
            {{ tr('homestead.craftMinigames.alchemy.claimBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-alchemy-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>

        <CraftPrepOverlay v-if="isSessionActive && phase !== 'playing'" :phase="phase" :title="`${tr('homestead.craftMinigames.alchemy.modalTitle')} (${recipeName} x${batchCount})`" :instructions="tr('homestead.craftMinigames.alchemy.instructions')" :start-btn-label="tr('homestead.craftMinigames.prep.startBtn')" :ready-badge="tr('homestead.craftMinigames.prep.readyBadge')" :ready-hint="tr('homestead.craftMinigames.prep.readyHint')" :countdown-number="countdownNumber" @start="startCraft" />
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.lam-backdrop { position: fixed; inset: 0; z-index: 66; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.84); pointer-events: auto; }
.lam-panel { width: min(820px, 94vw); max-height: 92vh; display: flex; flex-direction: column; }
.lam-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.lam-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.lam-panel .lam-head .wx-panel__title.lam-title { margin: 0; font-size: 22px; line-height: 28px; }
.lam-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.lam-chip { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.9); color: #463218; }
.lam-chip-icon { width: 16px; height: 16px; border-radius: 50%; object-fit: cover; }
.lam-chip.is-grade { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.lam-body { position: relative; flex: 1 1 auto; min-height: 360px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.lam-metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #3d2c17; padding: 5px 10px; border-radius: 6px; background: rgba(232, 220, 194, 0.78); border: 1px solid rgba(139, 104, 52, 0.35); }
.lam-pill { padding: 2px 8px; border-radius: 5px; background: rgba(255, 250, 236, 0.72); border: 1px solid rgba(139, 104, 52, 0.25); transition: border-color 0.2s ease, background-color 0.2s ease; }
.lam-pill.is-optimal { background: rgba(212, 245, 224, 0.9); border-color: #2f9668; color: #154e34; }
.lam-timer { font-family: var(--hk-font-mono); }
.lam-chamber { position: relative; min-height: 316px; border-radius: 8px; overflow: hidden; background: radial-gradient(circle at 50% 42%, #192d26 0%, #101b17 65%, #0a120f 100%); border: 2px solid #96743c; box-shadow: inset 0 0 0 1px rgba(242, 212, 138, 0.26), inset 0 0 36px rgba(0, 0, 0, 0.65); display: flex; flex-direction: column; align-items: center; justify-content: flex-start; padding: 10px 14px 14px; box-sizing: border-box; }
.lam-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; }
.lam-corner { position: absolute; width: 14px; height: 14px; border-color: #d6ae5a; border-style: solid; pointer-events: none; z-index: 3; opacity: 0.75; }
.lam-corner-tl { top: 5px; left: 5px; border-width: 2px 0 0 2px; }
.lam-corner-tr { top: 5px; right: 5px; border-width: 2px 2px 0 0; }
.lam-corner-bl { bottom: 5px; left: 5px; border-width: 0 0 2px 2px; }
.lam-corner-br { bottom: 5px; right: 5px; border-width: 0 2px 2px 0; }
.lam-phase-pill { position: relative; z-index: 6; display: inline-flex; align-items: center; gap: 8px; padding: 3px 12px; border-radius: 999px; background: rgba(20, 31, 27, 0.94); border: 1.5px solid #c79e4e; color: #ffe7a3; font-size: 12px; font-weight: 700; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.5); }
.lam-phase-pill small { color: #9de8bd; font-size: 10.5px; }
.lam-arc-wrap { position: relative; z-index: 3; width: min(360px, 84%); margin-top: -4px; aspect-ratio: 360 / 196; pointer-events: none; }
.lam-arc-svg { width: 100%; height: 100%; overflow: visible; }
.lam-arc-bezel { fill: none; stroke: url(#lamBronzeGrad); stroke-width: 20; stroke-linecap: round; }
.lam-arc-groove { fill: none; stroke: #0c1411; stroke-width: 13; stroke-linecap: round; }
.lam-arc-cool { fill: none; stroke: rgba(56, 162, 224, 0.52); stroke-width: 9; stroke-linecap: round; }
.lam-arc-warm { fill: none; stroke: rgba(182, 134, 58, 0.32); stroke-width: 9; }
.lam-arc-hot { fill: none; stroke: rgba(214, 64, 46, 0.58); stroke-width: 9; stroke-linecap: round; }
.lam-arc-optimal { fill: none; stroke: url(#lamOptimalGrad); stroke-width: 11; stroke-linecap: round; opacity: 0.82; transition: opacity 0.2s ease; }
.lam-arc-optimal-core { fill: none; stroke: #fff8cf; stroke-width: 2.5; stroke-linecap: round; opacity: 0.48; transition: opacity 0.2s ease; }
.lam-arc-optimal.is-active, .lam-arc-optimal-core.is-active { opacity: 1; }
.lam-needle-track { position: absolute; left: 50%; bottom: 9%; width: 18px; height: 64%; transform-origin: 50% 100%; will-change: transform; z-index: 4; }
.lam-needle-blade { width: 100%; height: 90%; display: block; }
.lam-stage-row { position: relative; z-index: 4; width: 100%; margin-top: -54px; display: flex; align-items: flex-end; justify-content: space-between; gap: 8px; padding: 0 18px; box-sizing: border-box; }
.lam-herb-slot { width: 92px; display: flex; flex-direction: column; align-items: center; gap: 4px; transition: transform 0.2s ease, opacity 0.2s ease; }
.lam-herb-slot.is-left { order: 0; }
.lam-herb-slot.is-right { order: 2; }
.lam-herb-slot.is-window-active { transform: scale(1.06); }
.lam-herb-slot.is-dropped { opacity: 0.72; }
.lam-herb-frame { position: relative; width: 76px; height: 76px; display: flex; align-items: center; justify-content: center; }
.lam-herb-ring-svg { position: absolute; inset: -4px; width: 84px; height: 84px; transform: rotate(-90deg); pointer-events: none; z-index: 3; }
.lam-ring-bg { fill: none; stroke: rgba(196, 158, 86, 0.28); stroke-width: 2.5; }
.lam-ring-fg { fill: none; stroke: #ffe27a; stroke-width: 4; stroke-linecap: round; }
.lam-herb-oct-svg { position: absolute; inset: 0; width: 76px; height: 76px; pointer-events: none; z-index: 1; }
.lam-oct-outer { fill: #193127; stroke: #d3a754; stroke-width: 2.4; }
.lam-oct-inner { fill: #12261e; stroke: rgba(242, 212, 138, 0.55); stroke-width: 1.2; }
.lam-herb-slot.is-window-active .lam-oct-outer { fill: #244a37; stroke: #ffe88a; }
.lam-herb-oct { position: relative; z-index: 2; width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; }
.lam-herb-icon { width: 46px; height: 46px; object-fit: contain; pointer-events: none; }
.lam-herb-badge { position: absolute; bottom: -5px; z-index: 4; padding: 1px 6px; border-radius: 999px; font-size: 9.5px; font-weight: 700; white-space: nowrap; }
.lam-herb-badge.is-ready { background: #ffe27a; color: #362004; border: 1px solid #8a5e14; animation: lamPulse 0.8s ease-in-out infinite; }
.lam-herb-badge.is-done { background: #266b4b; color: #e2fff0; border: 1px solid #6bd69e; }
.lam-herb-name { font-size: 11px; font-weight: 700; color: #efe2c0; text-align: center; text-shadow: 0 1px 2px #000; }
.lam-cauldron-box { order: 1; flex: 0 0 auto; width: 176px; pointer-events: none; }
.lam-cauldron-svg { width: 100%; height: auto; display: block; }
.lam-hearth-floor { position: absolute; left: 8%; right: 8%; bottom: 0; height: 14px; border-top: 1px solid rgba(196, 158, 88, 0.35); background: linear-gradient(180deg, rgba(38, 32, 24, 0.55), rgba(16, 14, 11, 0.9)); z-index: 1; }
.lam-window-slot { min-height: 30px; display: flex; align-items: center; justify-content: center; }
.lam-hint { margin: 0; padding: 3px 12px; border-radius: 6px; background: rgba(242, 232, 208, 0.88); font-size: 11.5px; font-weight: 600; color: #36220a; text-align: center; }
.lam-window-alert { width: 100%; padding: 5px 10px; border-radius: 6px; background: rgba(238, 188, 66, 0.28); border: 1px solid #c58c24; color: #694206; font-size: 12px; font-weight: 700; text-align: center; box-sizing: border-box; }
.lam-controls { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
.lam-result { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.lam-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
@keyframes lamPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.08); } }
@media (prefers-reduced-motion: reduce) { .lam-herb-badge.is-ready { animation: none; } .lam-herb-slot { transition: none; } }
:global(html[data-reduced-motion='true']) .lam-herb-badge.is-ready { animation: none; }
:global(html[data-reduced-motion='true']) .lam-herb-slot { transition: none; }
</style>
