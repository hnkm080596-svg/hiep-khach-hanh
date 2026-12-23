<script setup lang="ts">
// Doc That (Doc Thuat) 6-orb cauldron & jade-vial poison distillation minigame modal (Wave 3, x1/x3/x5).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import type { CraftBatchSize, CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import {
  createDocThatDistillSession,
  DOC_THAT_EARLY_PERFECT_PURITY,
  type DocThatCauldronSlot,
  type DocThatSnapshot,
} from '@/core/homestead/DocThatDistillEngine'
import CraftPrepOverlay from './CraftPrepOverlay.vue'
import {
  DOC_THAT_FALLBACK_VI,
  DocThatAudioController,
  DocThatCanvasFxController,
  measureDocThatStageTargets,
} from './docThatCanvasFx'

const DEFAULT_COUNTDOWN_MS = 2400
const ORB_CIRCUMFERENCE = 2 * Math.PI * 34
const SLOT_HOTKEYS = ['Q', 'W', 'E', 'A', 'S', 'D'] as const
const KEY_TO_SLOT: Readonly<Record<string, number>> = {
  KeyQ: 0, q: 0, Q: 0,
  KeyW: 1, w: 1, W: 1,
  KeyE: 2, e: 2, E: 2,
  KeyA: 3, a: 3, A: 3,
  KeyS: 4, s: 4, S: 4,
  KeyD: 5, d: 5, D: 5,
}

const props = withDefaults(
  defineProps<{
    readonly recipeName: string
    readonly batchCount: CraftBatchSize
    readonly recipeIconPath?: string
    readonly randomFn?: () => number
    readonly autoStart?: boolean
    readonly countdownMs?: number
  }>(),
  {
    recipeIconPath: undefined,
    randomFn: () => Math.random(),
    autoStart: false,
    countdownMs: DEFAULT_COUNTDOWN_MS,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly grade: CraftMinigameGrade; readonly purity: number }): void
}>()

const { t, te } = useI18n()
function tr(key: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  let out = DOC_THAT_FALLBACK_VI[key] ?? key
  if (params) {
    for (const [k, v] of Object.entries(params)) out = out.replaceAll(`{${k}}`, String(v))
  }
  return out
}

const session = createDocThatDistillSession({ random: props.randomFn })
const snap = ref<DocThatSnapshot>(session.getSnapshot())
const phase = ref<'ready' | 'countdown' | 'playing'>('ready')
const countdownRemainingMs = ref(0)
const isBacklashShake = ref(false)
const chamberRef = ref<HTMLElement | null>(null)
const cauldronBoxRef = ref<HTMLElement | null>(null)
const vialBoxRef = ref<HTMLElement | null>(null)
const slotBtnRefs: (HTMLElement | null)[] = [null, null, null, null, null, null]
const fxCanvasRef = ref<HTMLCanvasElement | null>(null)

const audio = new DocThatAudioController()
let fxCtrl: DocThatCanvasFxController | null = null
let resizeObs: ResizeObserver | null = null
let rafId: number | null = null
let lastFrameMs: number | null = null
let shakeTimer: ReturnType<typeof setTimeout> | null = null
let openerEl: HTMLElement | null = null
let lastStatusSeen = snap.value.status

const isSessionActive = computed(() => snap.value.status === 'playing')
const isPlayingPhase = computed(() => phase.value === 'playing' && isSessionActive.value)
const isFinished = computed(() => !isSessionActive.value)
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const countdownNumber = computed(() =>
  Math.min(3, Math.max(1, Math.ceil((countdownRemainingMs.value / Math.max(1, props.countdownMs)) * 3))),
)
const vialFillRatio = computed(() => Math.max(0, Math.min(1, snap.value.purity / DOC_THAT_EARLY_PERFECT_PURITY)))
const vialLiquidTransform = computed(() => `translateY(${((1 - vialFillRatio.value) * 118).toFixed(2)}px)`)
const purifyGaugeTransform = computed(
  () => `scaleX(${(snap.value.purifyCharge / Math.max(1, snap.value.maxPurifyCharge)).toFixed(3)})`,
)

function orbDashOffset(slot: DocThatCauldronSlot): string {
  if (slot.kind === 'empty' || slot.maxTtlMs <= 0) return ORB_CIRCUMFERENCE.toFixed(2)
  const frac = Math.max(0, Math.min(1, slot.ttlMs / slot.maxTtlMs))
  return (ORB_CIRCUMFERENCE * (1 - frac)).toFixed(2)
}

function slotShortLabel(slot: DocThatCauldronSlot): string {
  if (slot.kind === 'empty') return ''
  return tr(`homestead.craftMinigames.poison.shortKinds.${slot.kind}`)
}

function syncStageTargets(): void {
  const targets = measureDocThatStageTargets(chamberRef.value, slotBtnRefs, vialBoxRef.value, cauldronBoxRef.value)
  if (targets) fxCtrl?.setStageTargets(targets)
}

function scheduleDrainOrStop(): void {
  if (fxCtrl?.hasActiveEffects() && typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(stepFrame)
  } else {
    stopLoop()
  }
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function triggerShake(): void {
  if (shakeTimer !== null) clearTimeout(shakeTimer)
  isBacklashShake.value = true
  shakeTimer = setTimeout(() => { shakeTimer = null; isBacklashShake.value = false }, 340)
}

function checkTerminalAudio(next: DocThatSnapshot): void {
  if (next.status !== lastStatusSeen) {
    lastStatusSeen = next.status
    if (next.status === 'won' || next.status === 'failed') {
      audio.playComplete(next.status === 'won', next.estimatedGrade)
    }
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
  checkTerminalAudio(next)
  fxCtrl?.tickAndRender(dt / 1000, next, isPlayingPhase.value)
  if (!isSessionActive.value) { scheduleDrainOrStop(); return }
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

function handleSlotTap(slotIndex: number): void {
  if (!isPlayingPhase.value) return
  const res = session.tapSlot(slotIndex)
  if (!res.ok || !res.hitKind) return
  const next = session.getSnapshot()
  snap.value = next
  audio.playBubbleTap(res.hitKind, next.combo)
  if (res.hitKind === 'miasma') {
    triggerShake()
    fxCtrl?.emitBacklash(slotIndex, tr('homestead.craftMinigames.poison.feedback.backlash'))
  } else if (res.hitKind === 'essence' || res.hitKind === 'catalyst') {
    const comboNote = next.combo >= 2 ? tr('homestead.craftMinigames.poison.feedback.combo', { combo: next.combo }) : undefined
    fxCtrl?.emitExtraction(slotIndex, res.hitKind, res.purityDelta ?? 18, comboNote)
  }
  fxCtrl?.tickAndRender(0.016, next, isPlayingPhase.value)
  checkTerminalAudio(next)
}

function handlePurify(): void {
  if (!isPlayingPhase.value) return
  const res = session.triggerPurify()
  if (!res.ok) return
  const next = session.getSnapshot()
  snap.value = next
  audio.playPurify()
  const cleared = next.lastHit?.clearedSlots ?? []
  fxCtrl?.emitPurifyWave(cleared, tr('homestead.craftMinigames.poison.feedback.purify', { gain: res.purityGain }))
  fxCtrl?.tickAndRender(0.016, next, isPlayingPhase.value)
  checkTerminalAudio(next)
}

function handleCancel(): void {
  stopLoop()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', { grade: outcome.grade, purity: outcome.purity })
}

function handleDismissOrClaim(): void {
  if (snap.value.status === 'won') {
    handleClaim()
    return
  }
  handleCancel()
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' || event.code === 'Escape') {
    event.preventDefault(); event.stopImmediatePropagation(); handleDismissOrClaim(); return
  }
  const isSpace = event.code === 'Space' || event.key === ' '
  const isStartKey = isSpace || event.code === 'Enter' || event.key === 'Enter'
  if (isStartKey && (phase.value === 'ready' || phase.value === 'countdown')) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (phase.value === 'ready' && !event.repeat) startCraft()
    return
  }
  const mappedSlot = KEY_TO_SLOT[event.code] ?? KEY_TO_SLOT[event.key]
  if (isSessionActive.value && phase.value !== 'ready' && mappedSlot !== undefined) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (isPlayingPhase.value && !event.repeat) handleSlotTap(mappedSlot)
    return
  }
  if (!isPlayingPhase.value) return
  if (isSpace) {
    event.preventDefault(); event.stopImmediatePropagation()
    if (!event.repeat && snap.value.purifyReady) handlePurify()
  }
}

watch(
  () => fxCanvasRef.value,
  (canvas) => {
    if (!canvas || fxCtrl) return
    fxCtrl = new DocThatCanvasFxController(canvas)
    fxCtrl.tickAndRender(0.016, snap.value, false)
  },
  { immediate: true },
)

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
  if (fxCanvasRef.value && !fxCtrl) {
    fxCtrl = new DocThatCanvasFxController(fxCanvasRef.value)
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
  if (shakeTimer !== null) clearTimeout(shakeTimer)
  resizeObs?.disconnect()
  fxCtrl?.dispose()
  audio.dispose()
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="dtm-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="dtm-title"
    data-testid="poison-minigame-modal"
    @click.self="isSessionActive && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="dtm-panel" title-id="dtm-title">
      <template #header>
        <div class="dtm-head">
          <h2 id="dtm-title" class="wx-panel__title dtm-title">{{ tr('homestead.craftMinigames.poison.modalTitle') }}</h2>
          <span class="dtm-chip">
            <img v-if="recipeIconPath" :src="recipeIconPath" alt="" class="dtm-chip-icon" draggable="false" />
            <span>{{ recipeName }} x{{ batchCount }}</span>
          </span>
        </div>
      </template>

      <template #actions>
        <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-poison-cancel" @click="handleDismissOrClaim">
          {{ isSessionActive ? tr('homestead.craftMinigames.cancelBtn') : tr('common.close') }}
        </WuxiaActionButton>
      </template>

      <div class="dtm-body">
        <div class="dtm-metrics">
          <span class="dtm-pill is-purity" data-testid="poison-purity-value">
            {{ tr('homestead.craftMinigames.poison.purityLabel', { purity: snap.purity }) }}
          </span>
          <span class="dtm-pill is-backlash">
            {{ tr('homestead.craftMinigames.poison.backlashLabel', { count: snap.backlashCount, max: snap.maxBacklash }) }}
          </span>
          <span class="dtm-pill is-combo" :class="{ 'is-hot': snap.combo >= 2 }">
            {{ tr('homestead.craftMinigames.poison.comboLabel', { combo: snap.combo }) }}
          </span>
          <span class="dtm-chip is-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          <span class="dtm-pill dtm-timer">{{ remainingSec }}s</span>
        </div>

        <div ref="chamberRef" class="dtm-chamber" :class="{ 'is-backlash-shake': isBacklashShake }">
          <canvas ref="fxCanvasRef" class="dtm-canvas" aria-hidden="true" />
          <svg class="dtm-bridge-svg" viewBox="0 0 800 300" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="dtmBridgeGlass" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stop-color="rgba(130, 232, 178, 0.42)" />
                <stop offset="50%" stop-color="rgba(196, 236, 228, 0.45)" />
                <stop offset="100%" stop-color="rgba(116, 178, 168, 0.25)" />
              </linearGradient>
            </defs>
            <path d="M 380 250 C 482 238 525 142 606 68 C 646 34 686 48 686 92" fill="none" stroke="url(#dtmBridgeGlass)" stroke-width="13" stroke-linecap="round" />
            <path d="M 380 250 C 482 238 525 142 606 68 C 646 34 686 48 686 92" fill="none" stroke="rgba(226, 255, 245, 0.42)" stroke-width="2" stroke-linecap="round" />
            <ellipse cx="520" cy="158" rx="14" ry="20" transform="rotate(34 520 158)" fill="rgba(128, 228, 178, 0.28)" stroke="#a7e6d6" stroke-width="1.6" />
            <rect x="468" y="206" width="16" height="8" rx="2" transform="rotate(-48 476 210)" fill="#9c7538" stroke="#e4be6c" stroke-width="1.2" />
            <rect x="556" y="108" width="16" height="8" rx="2" transform="rotate(-42 564 112)" fill="#9c7538" stroke="#e4be6c" stroke-width="1.2" />
          </svg>
          <span class="dtm-corner dtm-corner-tl" aria-hidden="true" />
          <span class="dtm-corner dtm-corner-tr" aria-hidden="true" />
          <span class="dtm-corner dtm-corner-bl" aria-hidden="true" />
          <span class="dtm-corner dtm-corner-br" aria-hidden="true" />

          <div class="dtm-cauldron-zone">
            <div class="dtm-orb-grid">
              <button
                v-for="slot in snap.slots"
                :key="slot.slotIndex"
                :ref="(el) => { slotBtnRefs[slot.slotIndex] = el as HTMLElement | null }"
                type="button"
                class="dtm-orb-btn"
                :class="`is-${slot.kind}`"
                :disabled="!isPlayingPhase || slot.kind === 'empty'"
                :data-testid="`poison-slot-${slot.slotIndex}`"
                :data-bubble-kind="slot.kind"
                :aria-label="tr(`homestead.craftMinigames.poison.kinds.${slot.kind}`)"
                @click="handleSlotTap(slot.slotIndex)"
              >
                <span class="dtm-orb-ring-box">
                  <span class="dtm-hotkey">{{ SLOT_HOTKEYS[slot.slotIndex] }}</span>
                  <svg class="dtm-orb-ring-svg" viewBox="0 0 80 80" aria-hidden="true">
                    <circle cx="40" cy="40" r="34" class="dtm-ring-track" />
                    <circle
                      v-if="slot.kind !== 'empty'"
                      cx="40"
                      cy="40"
                      r="34"
                      class="dtm-ring-progress"
                      :class="`is-${slot.kind}`"
                      :stroke-dasharray="ORB_CIRCUMFERENCE.toFixed(2)"
                      :stroke-dashoffset="orbDashOffset(slot)"
                    />
                  </svg>
                  <span class="dtm-orb-core" :class="`is-${slot.kind}`">
                    <svg v-if="slot.kind === 'essence'" viewBox="0 0 40 40" class="dtm-sigil-svg" aria-hidden="true">
                      <path d="M20 6 C20 6 31 19 31 26 A11 11 0 1 1 9 26 C9 19 20 6 20 6 Z" fill="#63f5a4" stroke="#d8ffea" stroke-width="1.6" />
                      <path d="M16 25 Q18 18 20 14 Q21 20 18 27 Z" fill="#effff5" opacity="0.7" />
                    </svg>
                    <svg v-else-if="slot.kind === 'catalyst'" viewBox="0 0 40 40" class="dtm-sigil-svg" aria-hidden="true">
                      <path d="M20 19 C14 9 6 11 8 19 C6 25 13 28 20 22 C27 28 34 25 32 19 C34 11 26 9 20 19 Z" fill="#f2ca66" stroke="#fff6cf" stroke-width="1.3" />
                      <line x1="20" y1="11" x2="20" y2="31" stroke="#fff8d6" stroke-width="2" stroke-linecap="round" />
                      <circle cx="20" cy="11" r="2.2" fill="#ffe68c" />
                    </svg>
                    <svg v-else-if="slot.kind === 'miasma'" viewBox="0 0 40 40" class="dtm-sigil-svg" aria-hidden="true">
                      <path d="M20 5 L23 13 L31 9 L26 17 L35 21 L26 24 L31 32 L22 27 L19 35 L16 27 L8 31 L13 23 L5 19 L14 16 L10 8 L17 13 Z" fill="#2c0b0b" stroke="#ff7666" stroke-width="1.5" />
                      <circle cx="20" cy="20" r="6" fill="#ff5442" opacity="0.85" />
                    </svg>
                    <svg v-else viewBox="0 0 40 40" class="dtm-sigil-svg" aria-hidden="true">
                      <circle cx="20" cy="20" r="13" fill="none" stroke="#6f6652" stroke-width="2" stroke-dasharray="6 4" />
                    </svg>
                  </span>
                </span>
                <span class="dtm-orb-lbl">{{ slotShortLabel(slot) }}</span>
              </button>
            </div>

            <div ref="cauldronBoxRef" class="dtm-cauldron-base" aria-hidden="true">
              <svg viewBox="0 0 260 92" class="dtm-cauldron-svg">
                <defs>
                  <linearGradient id="dtmIronBody" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#6b5c42" />
                    <stop offset="45%" stop-color="#3c3427" />
                    <stop offset="100%" stop-color="#1b1814" />
                  </linearGradient>
                  <radialGradient id="dtmLiquidRim" cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0%" stop-color="#9cffbe" />
                    <stop offset="65%" stop-color="#3db876" />
                    <stop offset="100%" stop-color="#3b2059" />
                  </radialGradient>
                </defs>
                <path d="M 48 26 Q 22 22 25 42 Q 28 58 50 54" fill="none" stroke="#9e7f48" stroke-width="5.5" stroke-linecap="round" />
                <path d="M 212 26 Q 238 22 235 42 Q 232 58 210 54" fill="none" stroke="#9e7f48" stroke-width="5.5" stroke-linecap="round" />
                <path d="M 54 18 C 44 54 56 88 130 88 C 204 88 216 54 206 18 Z" fill="url(#dtmIronBody)" stroke="#b38e4d" stroke-width="1.8" />
                <ellipse cx="130" cy="18" rx="78" ry="11" fill="#8b6b36" stroke="#d8b467" stroke-width="1.4" />
                <ellipse cx="130" cy="18" rx="68" ry="8" fill="url(#dtmLiquidRim)" />
                <circle cx="130" cy="48" r="7" fill="#32b872" stroke="#e4c274" stroke-width="2" />
                <path d="M 80 50 Q 98 40 116 50 M 144 50 Q 162 40 180 50" fill="none" stroke="#b38e4d" stroke-width="1.8" opacity="0.7" />
              </svg>
              <span class="dtm-plaque">{{ tr('homestead.craftMinigames.poison.cauldronLabel') }}</span>
            </div>
          </div>

          <div class="dtm-divider" aria-hidden="true" />

          <div ref="vialBoxRef" class="dtm-vial-zone">
            <svg viewBox="0 0 180 260" class="dtm-vial-svg" aria-hidden="true">
              <defs>
                <linearGradient id="dtmElixirGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="#8cf7ad" />
                  <stop offset="55%" stop-color="#3bc47e" />
                  <stop offset="100%" stop-color="#7c4eb8" />
                </linearGradient>
                <clipPath id="dtmFlaskClip">
                  <path d="M 74 96 L 74 114 C 50 128 46 164 52 192 C 56 208 72 214 90 214 C 108 214 124 208 128 192 C 134 164 130 128 106 114 L 106 96 Z" />
                </clipPath>
              </defs>
              <rect x="70" y="76" width="40" height="14" rx="3" fill="#8b6239" stroke="#d4af66" stroke-width="1.2" />
              <g clip-path="url(#dtmFlaskClip)">
                <g class="dtm-liquid-rise" :style="{ transform: vialLiquidTransform }">
                  <rect x="40" y="98" width="100" height="126" fill="url(#dtmElixirGrad)" opacity="0.92" />
                  <path class="dtm-liquid-wave" d="M 20 98 Q 45 103 70 98 T 120 98 T 170 98 L 170 112 L 20 112 Z" fill="#b4ffd0" opacity="0.6" />
                </g>
              </g>
              <path d="M 72 90 L 72 114 C 46 128 42 166 49 194 C 54 211 72 217 90 217 C 108 217 126 211 131 194 C 138 166 134 128 108 114 L 108 90 Z" fill="rgba(196, 236, 228, 0.1)" stroke="#9ed8cd" stroke-width="2" />
              <path d="M 52 220 L 128 220 L 136 244 L 44 244 Z" fill="#634824" stroke="#cfa556" stroke-width="1.6" />
              <line x1="126" y1="174" x2="138" y2="174" stroke="#cfa556" stroke-width="1.4" />
              <line x1="126" y1="145" x2="138" y2="145" stroke="#cfa556" stroke-width="1.4" />
              <line x1="126" y1="116" x2="138" y2="116" stroke="#cfa556" stroke-width="1.4" />
              <text x="142" y="177" class="dtm-vial-tier-txt" :class="{ 'is-reached': snap.purity >= 45 }">{{ tr('homestead.craftMinigames.poison.tiers.pass') }}</text>
              <text x="142" y="148" class="dtm-vial-tier-txt" :class="{ 'is-reached': snap.purity >= 78 }">{{ tr('homestead.craftMinigames.poison.tiers.good') }}</text>
              <text x="142" y="119" class="dtm-vial-tier-txt" :class="{ 'is-reached': snap.purity >= 110 }">{{ tr('homestead.craftMinigames.poison.tiers.perfect') }}</text>
            </svg>
            <span class="dtm-plaque dtm-vial-plaque">{{ tr('homestead.craftMinigames.poison.vialLabel') }}</span>
          </div>
        </div>

        <div class="dtm-purify-bar">
          <div class="dtm-purify-gauge-col">
            <div class="dtm-purify-head">
              <span>{{ tr('homestead.craftMinigames.poison.purifyGaugeLabel', { charge: snap.purifyCharge, max: snap.maxPurifyCharge }) }}</span>
              <small>{{ tr('homestead.craftMinigames.poison.hotkeyHint') }}</small>
            </div>
            <div class="dtm-purify-track">
              <div class="dtm-purify-fill" :class="{ 'is-ready': snap.purifyReady }" :style="{ transform: purifyGaugeTransform }" />
              <span class="dtm-purify-tick" style="left: 25%" />
              <span class="dtm-purify-tick" style="left: 50%" />
              <span class="dtm-purify-tick" style="left: 75%" />
            </div>
          </div>
          <WuxiaActionButton
            :filter-art="false"
            :gold="snap.purifyReady"
            :disabled="!isPlayingPhase || !snap.purifyReady"
            data-testid="btn-poison-purify"
            @click="handlePurify"
          >
            {{ tr('homestead.craftMinigames.poison.purifyBtn') }}
          </WuxiaActionButton>
        </div>

        <div v-if="isFinished" class="dtm-result" data-testid="poison-minigame-result">
          <div class="dtm-result-copy">
            <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
            <span>
              {{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}
            </span>
          </div>
          <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-poison-claim" @click="handleClaim">
            {{ tr('homestead.craftMinigames.poison.claimBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-poison-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>

        <CraftPrepOverlay
          v-if="isSessionActive && phase !== 'playing'"
          :phase="phase"
          :title="`${tr('homestead.craftMinigames.poison.modalTitle')} (${recipeName} x${batchCount})`"
          :instructions="tr('homestead.craftMinigames.poison.instructions')"
          :start-btn-label="tr('homestead.craftMinigames.prep.startBtn')"
          :ready-badge="tr('homestead.craftMinigames.prep.readyBadge')"
          :ready-hint="tr('homestead.craftMinigames.prep.readyHint')"
          :countdown-number="countdownNumber"
          @start="startCraft"
        />
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.dtm-backdrop { position: fixed; inset: 0; z-index: 66; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.84); pointer-events: auto; }
.dtm-panel { width: min(840px, 95vw); max-height: 92vh; display: flex; flex-direction: column; }
.dtm-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.dtm-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.dtm-panel .dtm-head .wx-panel__title.dtm-title { margin: 0; font-size: 22px; line-height: 28px; }
.dtm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dtm-chip { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.9); color: #463218; }
.dtm-chip-icon { width: 16px; height: 16px; border-radius: 50%; object-fit: cover; }
.dtm-chip.is-grade { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.dtm-body { position: relative; flex: 1 1 auto; min-height: 360px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.dtm-metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #3d2c17; padding: 5px 10px; border-radius: 6px; background: rgba(232, 220, 194, 0.78); border: 1px solid rgba(139, 104, 52, 0.35); }
.dtm-pill { padding: 2px 8px; border-radius: 5px; background: rgba(255, 250, 236, 0.74); border: 1px solid rgba(139, 104, 52, 0.25); }
.dtm-pill.is-purity { color: #16593a; border-color: rgba(48, 152, 98, 0.45); }
.dtm-pill.is-backlash { color: #8c2419; border-color: rgba(185, 58, 44, 0.42); }
.dtm-pill.is-combo.is-hot { background: rgba(248, 218, 130, 0.78); border-color: #c28b22; color: #523204; }
.dtm-timer { font-family: var(--hk-font-mono); }
.dtm-chamber { position: relative; min-height: 296px; border-radius: 8px; overflow: hidden; background: radial-gradient(circle at 34% 48%, #162620 0%, #0d1613 68%, #080e0c 100%); border: 2px solid #96743c; box-shadow: inset 0 0 0 1px rgba(242, 212, 138, 0.25), inset 0 0 36px rgba(0, 0, 0, 0.65); display: grid; grid-template-columns: minmax(0, 7fr) 2px minmax(0, 3fr); align-items: stretch; padding: 12px 12px 8px; box-sizing: border-box; }
.dtm-chamber.is-backlash-shake { animation: dtmShake 0.32s ease-out; }
.dtm-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 5; }
.dtm-bridge-svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
.dtm-corner { position: absolute; width: 14px; height: 14px; border-color: #d6ae5a; border-style: solid; pointer-events: none; z-index: 3; opacity: 0.75; }
.dtm-corner-tl { top: 5px; left: 5px; border-width: 2px 0 0 2px; }
.dtm-corner-tr { top: 5px; right: 5px; border-width: 2px 2px 0 0; }
.dtm-corner-bl { bottom: 5px; left: 5px; border-width: 0 0 2px 2px; }
.dtm-corner-br { bottom: 5px; right: 5px; border-width: 0 2px 2px 0; }
.dtm-cauldron-zone { position: relative; z-index: 4; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding-right: 10px; }
.dtm-orb-grid { width: 100%; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px 10px; padding: 4px 10px; box-sizing: border-box; }
.dtm-orb-btn { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 4px 2px; border: 0; background: transparent; color: #e8f2ec; cursor: pointer; transition: transform 0.14s ease, opacity 0.16s ease; }
.dtm-orb-btn:not(:disabled):hover { transform: scale(1.06); }
.dtm-orb-btn.is-empty { opacity: 0.52; cursor: default; }
.dtm-hotkey { position: absolute; top: -2px; left: -4px; z-index: 3; font-family: var(--hk-font-mono); font-size: 10px; font-weight: 700; padding: 1px 5px; border-radius: 4px; background: rgba(18, 26, 22, 0.94); border: 1px solid #96743c; color: #f2d994; }
.dtm-orb-ring-box { position: relative; width: 72px; height: 72px; display: flex; align-items: center; justify-content: center; }
.dtm-orb-ring-svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); pointer-events: none; }
.dtm-ring-track { fill: none; stroke: rgba(154, 134, 92, 0.25); stroke-width: 3.5; }
.dtm-ring-progress { fill: none; stroke-width: 4; stroke-linecap: round; transition: stroke-dashoffset 0.08s linear; }
.dtm-ring-progress.is-essence { stroke: #76f7b2; }
.dtm-ring-progress.is-catalyst { stroke: #e8b5ff; }
.dtm-ring-progress.is-miasma { stroke: #ff7a6b; }
.dtm-orb-core { width: 54px; height: 54px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: 1.5px solid rgba(255, 255, 255, 0.22); }
.dtm-orb-core.is-essence { background: radial-gradient(circle at 32% 30%, #6cf0a8 0%, #24784c 65%, #113b25 100%); border-color: #88f7b8; box-shadow: 0 0 14px rgba(82, 232, 150, 0.42); }
.dtm-orb-core.is-catalyst { background: radial-gradient(circle at 32% 30%, #c886ff 0%, #622d9e 68%, #2e134d 100%); border-color: #f2ca66; box-shadow: 0 0 14px rgba(188, 124, 255, 0.48); }
.dtm-orb-core.is-miasma { background: radial-gradient(circle at 35% 32%, #a6342a 0%, #4d1412 72%, #240808 100%); border-color: #ff7062; box-shadow: 0 0 12px rgba(255, 92, 74, 0.4); }
.dtm-orb-core.is-empty { background: rgba(34, 42, 37, 0.65); border-color: rgba(138, 118, 78, 0.4); }
.dtm-sigil-svg { width: 34px; height: 34px; pointer-events: none; }
.dtm-orb-lbl { min-height: 15px; font-size: 11px; font-weight: 700; color: #ece3cc; text-shadow: 0 1px 2px #000; }
.dtm-cauldron-base { position: relative; width: 226px; display: flex; flex-direction: column; align-items: center; margin-top: 2px; pointer-events: none; }
.dtm-cauldron-svg { width: 100%; height: auto; display: block; }
.dtm-plaque { margin-top: -12px; padding: 1px 12px; border-radius: 4px; background: rgba(24, 20, 14, 0.92); border: 1px solid #b8914a; color: #f6df9d; font-size: 11px; font-weight: 700; }
.dtm-divider { width: 2px; background: linear-gradient(180deg, transparent 0%, #8b6a36 18%, #cfa65a 50%, #8b6a36 82%, transparent 100%); opacity: 0.72; }
.dtm-vial-zone { position: relative; z-index: 4; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-left: 8px; }
.dtm-vial-svg { width: min(168px, 100%); height: auto; display: block; overflow: visible; }
.dtm-liquid-rise { transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1); }
.dtm-liquid-wave { animation: dtmWave 2.4s ease-in-out infinite alternate; }
.dtm-vial-tier-txt { font-size: 10px; font-weight: 700; fill: #8c8570; }
.dtm-vial-tier-txt.is-reached { fill: #96f7bc; }
.dtm-vial-plaque { margin-top: -4px; }
.dtm-purify-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 6px 10px; border-radius: 6px; background: rgba(232, 220, 194, 0.78); border: 1px solid rgba(139, 104, 52, 0.38); }
.dtm-purify-gauge-col { flex: 1 1 240px; display: flex; flex-direction: column; gap: 4px; }
.dtm-purify-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; font-weight: 700; color: #3d2c17; }
.dtm-purify-head small { font-size: 10.5px; color: #664e2e; }
.dtm-purify-track { position: relative; height: 10px; border-radius: 999px; background: #1e2923; border: 1px solid #8b6834; overflow: hidden; }
.dtm-purify-fill { width: 100%; height: 100%; transform-origin: left center; background: linear-gradient(90deg, #35a86b, #82ebb0); transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
.dtm-purify-fill.is-ready { background: linear-gradient(90deg, #52e08e, #ffe278); }
.dtm-purify-tick { position: absolute; top: 0; bottom: 0; width: 1.5px; background: rgba(255, 244, 214, 0.45); }
.dtm-result { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.dtm-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
@keyframes dtmWave { 0% { transform: translateX(-14px); } 100% { transform: translateX(14px); } }
@keyframes dtmShake { 0%, 100% { transform: translate3d(0, 0, 0); } 25% { transform: translate3d(-4px, 2px, 0); } 55% { transform: translate3d(4px, -2px, 0); } 80% { transform: translate3d(-2px, 1px, 0); } }
@media (prefers-reduced-motion: reduce) { .dtm-liquid-wave, .dtm-chamber.is-backlash-shake { animation: none; } .dtm-orb-btn, .dtm-liquid-rise, .dtm-purify-fill, .dtm-ring-progress { transition: none; } }
:global(html[data-reduced-motion='true']) .dtm-liquid-wave, :global(html[data-reduced-motion='true']) .dtm-chamber.is-backlash-shake { animation: none; }
:global(html[data-reduced-motion='true']) .dtm-orb-btn, :global(html[data-reduced-motion='true']) .dtm-liquid-rise, :global(html[data-reduced-motion='true']) .dtm-purify-fill, :global(html[data-reduced-motion='true']) .dtm-ring-progress { transition: none; }
</style>
