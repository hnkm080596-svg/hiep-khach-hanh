<script setup lang="ts">
// Tuu Phuong (Tuu Nghe) distillation heart-stream & wax-seal minigame modal (Wave 3, x1/x3/x5).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import { mountMinigameCanvasFx, type MinigameCanvasFxHandle } from '@/components/common/wuxiaMinigameCanvasFx'
import type { CraftBatchSize, CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import {
  createTuuPhuongDistillSession,
  type TuuPhuongSnapshot,
} from '@/core/homestead/TuuPhuongDistillEngine'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import CraftPrepOverlay from './CraftPrepOverlay.vue'
import { isHomesteadWorldAudioMuted } from './homesteadAudioPrefs'

const DEFAULT_COUNTDOWN_MS = 2400

const props = withDefaults(
  defineProps<{
    readonly recipeName: string
    readonly batchCount: CraftBatchSize
    readonly autoStart?: boolean
    readonly countdownMs?: number
  }>(),
  {
    autoStart: false,
    countdownMs: DEFAULT_COUNTDOWN_MS,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly receipt: object; readonly grade: CraftMinigameGrade; readonly score: number }): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const session = createTuuPhuongDistillSession()
const snap = ref<TuuPhuongSnapshot>(session.getSnapshot())
const phase = ref<'ready' | 'countdown' | 'playing'>('ready')
const countdownRemainingMs = ref(0)
let rafId: number | null = null
let lastFrameMs: number | null = null
const fxCanvasRef = ref<HTMLCanvasElement | null>(null)
let fxHandle: MinigameCanvasFxHandle | null = null
let openerEl: HTMLElement | null = null

const isSessionActive = computed(() => snap.value.status === 'playing')
const isPlayingPhase = computed(() => phase.value === 'playing' && isSessionActive.value)
const isFinished = computed(() => !isSessionActive.value)
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const countdownNumber = computed(() =>
  Math.min(3, Math.max(1, Math.ceil((countdownRemainingMs.value / Math.max(1, props.countdownMs)) * 3))),
)

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function stepFrame(timestamp: number): void {
  if (!isSessionActive.value) { stopLoop(); return }
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  if (phase.value === 'countdown') {
    countdownRemainingMs.value = Math.max(0, countdownRemainingMs.value - dt)
    if (countdownRemainingMs.value <= 0) phase.value = 'playing'
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
    return
  }
  snap.value = session.step(dt)
  fxHandle?.setIntensity(snap.value.streamPhase === 'heart' ? 0.88 : 0.42)
  if (!isSessionActive.value) { stopLoop(); return }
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

function handleJarToggle(): void {
  if (!isPlayingPhase.value || snap.value.stage !== 'distilling') return
  session.toggleJarCatching()
  snap.value = session.getSnapshot()
  fxHandle?.burst(0.64, 0.56, snap.value.streamPhase === 'heart' ? 1.15 : 0.7)
  playKyNgoUiSfx('Drink01', isHomesteadWorldAudioMuted())
}

function handleSeal(): void {
  if (!isPlayingPhase.value || snap.value.stage !== 'sealing') return
  session.sealJar()
  snap.value = session.getSnapshot()
  fxHandle?.burst(0.5, 0.5, 1.35)
  playKyNgoUiSfx('ui_consume_elixir', isHomesteadWorldAudioMuted())
}

function handleCancel(): void {
  stopLoop()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', { receipt: outcome, grade: outcome.grade, score: outcome.score })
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
    event.preventDefault()
    event.stopImmediatePropagation()
    handleDismissOrClaim()
    return
  }
  const isStartKey = event.code === 'Space' || event.key === ' ' || event.code === 'Enter' || event.key === 'Enter'
  if (isStartKey && (phase.value === 'ready' || phase.value === 'countdown')) {
    event.preventDefault()
    event.stopImmediatePropagation()
    if (phase.value === 'ready' && !event.repeat) startCraft()
    return
  }
  if (!isPlayingPhase.value) return
  if (event.code === 'Space' || event.key === ' ') {
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.repeat) return
    if (snap.value.stage === 'distilling') handleJarToggle()
    else handleSeal()
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
  if (fxCanvasRef.value) fxHandle = mountMinigameCanvasFx(fxCanvasRef.value, 'wine-steam')
  if (props.autoStart) startCraft()
})

onBeforeUnmount(() => {
  stopLoop()
  fxHandle?.dispose()
  fxHandle = null
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <WuxiaMinigameShell variant="paper" backdrop-mode="seamless" test-id="brew-minigame-modal" title-id="tpm-title" aria-labelledby="tpm-title" @backdrop-click="isSessionActive && handleCancel()">
    <template #header>
      <div class="tpm-head">
        <h2 id="tpm-title" class="tpm-title">{{ tr('homestead.craftMinigames.brew.modalTitle') }}</h2>
        <span class="tpm-chip">{{ recipeName }} x{{ batchCount }}</span>
      </div>
    </template>
    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-brew-cancel" @click="handleDismissOrClaim">
        {{ isSessionActive ? tr('homestead.craftMinigames.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>
    <div class="tpm-body">
      <div class="tpm-metrics">
        <span class="tpm-pill">{{ tr('homestead.craftMinigames.brew.heartLabel', { fill: snap.heartFill }) }}</span>
        <span class="tpm-pill">{{ tr('homestead.craftMinigames.brew.impurityLabel', { qty: snap.impurity }) }}</span>
        <span class="tpm-chip is-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
        <span class="tpm-pill tpm-timer">{{ remainingSec }}s</span>
      </div>
      <div class="tpm-chamber">
        <canvas ref="fxCanvasRef" class="tpm-canvas" aria-hidden="true" />
        <p class="tpm-hint">{{ tr('homestead.craftMinigames.brew.instructions') }}</p>
        <svg class="tpm-still-svg" viewBox="0 0 420 154" aria-hidden="true">
          <ellipse cx="122" cy="142" rx="64" ry="8" fill="rgba(0,0,0,0.55)" />
          <ellipse cx="304" cy="142" rx="50" ry="7" fill="rgba(0,0,0,0.55)" />
          <path d="M74 88 C68 126 84 140 122 140 C160 140 176 126 170 88 Z" fill="#5e4625" stroke="#d5ad5b" stroke-width="2" />
          <ellipse cx="122" cy="88" rx="48" ry="11" fill="#8d6a36" stroke="#efd18c" stroke-width="1.6" />
          <path d="M122 77 C122 36 248 28 296 72" fill="none" stroke="#cfa556" stroke-width="7" stroke-linecap="round" />
          <path d="M296 72 L296 90" fill="none" stroke="#f7df99" stroke-width="3" stroke-dasharray="4 3" />
          <path d="M272 94 C264 118 274 140 304 140 C334 140 344 118 336 94 Z" :fill="snap.isJarCatching ? '#296c52' : '#2b3634'" stroke="#9de3c6" stroke-width="2" />
          <rect x="286" y="85" width="36" height="9" rx="3" fill="#a63429" stroke="#f6d88c" stroke-width="1.3" />
        </svg>
        <div v-if="snap.stage === 'distilling'" class="tpm-stream-box" :class="`is-${snap.streamPhase}`" data-testid="brew-stream-phase" :data-stream-phase="snap.streamPhase">
          <strong>{{ tr(`homestead.craftMinigames.brew.streams.${snap.streamPhase}`) }}</strong>
          <span>{{ snap.isJarCatching ? tr('homestead.craftMinigames.brew.catchingOn') : tr('homestead.craftMinigames.brew.catchingOff') }}</span>
        </div>
        <div v-else class="tpm-seal-track">
          <div class="tpm-seal-gold" />
          <div class="tpm-seal-cursor-track" :style="{ transform: `translate3d(${(snap.sealIndicator01 * 100).toFixed(3)}%, 0, 0)` }">
            <div class="tpm-seal-cursor" />
          </div>
        </div>
      </div>
      <CraftPrepOverlay v-if="isSessionActive && phase !== 'playing'" :phase="phase" :title="`${tr('homestead.craftMinigames.brew.modalTitle')} (${recipeName} x${batchCount})`" :instructions="tr('homestead.craftMinigames.brew.instructions')" :start-btn-label="tr('homestead.craftMinigames.prep.startBtn')" :ready-badge="tr('homestead.craftMinigames.prep.readyBadge')" :ready-hint="tr('homestead.craftMinigames.prep.readyHint')" :countdown-number="countdownNumber" @start="startCraft" />
    </div>

    <template #footer>
      <div v-if="isPlayingPhase" class="tpm-foot-live">
        <span class="tpm-foot-hint">{{ tr('homestead.craftMinigames.brew.instructions') }}</span>
        <WuxiaActionButton v-if="snap.stage === 'distilling'" :filter-art="false" :gold="snap.streamPhase === 'heart' || snap.isJarCatching" data-testid="btn-brew-jar-toggle" @click="handleJarToggle">
          {{ snap.isJarCatching ? tr('homestead.craftMinigames.brew.pullJarBtn') : tr('homestead.craftMinigames.brew.placeJarBtn') }}
        </WuxiaActionButton>
        <WuxiaActionButton v-else :filter-art="false" :gold="true" data-testid="btn-brew-seal" @click="handleSeal">
          {{ tr('homestead.craftMinigames.brew.sealBtn') }}
        </WuxiaActionButton>
      </div>
      <div v-else-if="isFinished" class="tpm-result" data-testid="brew-minigame-result">
        <div class="tpm-result-copy">
          <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
          <span>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}</span>
        </div>
        <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-brew-claim" @click="handleClaim">{{ tr('homestead.craftMinigames.brew.claimBtn') }}</WuxiaActionButton>
        <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-brew-close" @click="handleCancel">{{ tr('common.close') }}</WuxiaActionButton>
      </div>
      <span v-else class="tpm-foot-hint">{{ tr('homestead.craftMinigames.prep.readyHint') }}</span>
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.tpm-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.tpm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tpm-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.9); color: #463218; }
.tpm-chip.is-grade { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.tpm-body { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 8px; }
.tpm-metrics { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; font-weight: 700; color: #3d2c17; padding: 6px 12px; border-radius: 6px; background: rgba(232, 220, 194, 0.82); border: 1px solid rgba(139, 104, 52, 0.38); font-variant-numeric: tabular-nums; }
.tpm-pill { padding: 3px 10px; border-radius: 5px; background: rgba(255, 250, 236, 0.78); border: 1px solid rgba(139, 104, 52, 0.28); }
.tpm-timer { font-family: var(--hk-font-mono); }
.tpm-chamber { position: relative; flex: 1 1 0; min-height: 0; border-radius: 8px; overflow: hidden; background: radial-gradient(circle at 50% 46%, #26221b 0%, #161411 66%, #0c0c0b 100%); border: 2px solid #96743c; box-shadow: inset 0 0 0 1px rgba(242, 212, 138, 0.28), inset 0 0 38px rgba(0, 0, 0, 0.68); display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 16px 28px 20px; box-sizing: border-box; }
.tpm-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
.tpm-hint { position: relative; z-index: 4; margin: 0; padding: 5px 16px; border-radius: 999px; background: rgba(24, 20, 15, 0.9); border: 1px solid rgba(206, 168, 92, 0.48); font-size: 12.5px; color: #efe0bd; text-align: center; }
.tpm-still-svg { position: relative; z-index: 2; width: min(640px, 88%); height: auto; max-height: 248px; pointer-events: none; }
.tpm-stream-box { position: relative; z-index: 4; width: min(760px, 92%); display: flex; align-items: center; justify-content: space-between; padding: 14px 22px; border-radius: 8px; border: 1.5px solid rgba(182, 142, 76, 0.66); background: rgba(240, 228, 202, 0.95); color: #3a2b17; font-size: 14.5px; box-sizing: border-box; }
.tpm-stream-box.is-heart { background: rgba(252, 232, 166, 0.97); border-color: #d69c2a; color: #523202; box-shadow: 0 0 18px rgba(232, 184, 72, 0.38); }
.tpm-stream-box.is-head { background: rgba(248, 218, 212, 0.96); border-color: #b93f28; color: #6e1f11; }
.tpm-stream-box.is-tail { background: rgba(216, 228, 240, 0.96); border-color: #4b6d8a; color: #1c3549; }
.tpm-seal-track { position: relative; z-index: 4; width: min(760px, 92%); height: 38px; border-radius: 999px; background: #2c2016; border: 2px solid #b58d46; overflow: hidden; box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.55); }
.tpm-seal-gold { position: absolute; left: 40%; width: 20%; top: 0; bottom: 0; background: rgba(238, 196, 78, 0.8); border-inline: 1.5px solid #fff3b8; }
.tpm-seal-cursor-track { position: absolute; inset: 0; pointer-events: none; will-change: transform; }
.tpm-seal-cursor { position: absolute; top: 2px; bottom: 2px; left: -4px; width: 8px; border-radius: 4px; background: #fffaf0; box-shadow: 0 0 10px #ffffff; }
.tpm-foot-live, .tpm-result { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.tpm-foot-hint { font-size: 12px; font-weight: 600; color: #4e3920; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tpm-result-copy { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: 12.5px; color: #3d2c19; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
