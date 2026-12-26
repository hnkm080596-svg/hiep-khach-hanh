<script setup lang="ts">
// Cong Tuong 2-phase Hammer & Quench minigame modal (Wave 3, x1 per forge).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import { mountMinigameCanvasFx, type MinigameCanvasFxHandle } from '@/components/common/wuxiaMinigameCanvasFx'
import CraftPrepOverlay from '@/components/world/homestead/CraftPrepOverlay.vue'
import {
  createCongTuongForgeSession,
  type CongTuongForgeSnapshot,
} from '@/core/homestead/CongTuongForgeEngine'
import type { CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'

const DEFAULT_COUNTDOWN_MS = 2400

const props = withDefaults(
  defineProps<{
    readonly slotLabel: string
    readonly realmLabel: string
    readonly randomFn?: () => number
    readonly autoStart?: boolean
    readonly countdownMs?: number
  }>(),
  {
    randomFn: () => Math.random(),
    autoStart: false,
    countdownMs: DEFAULT_COUNTDOWN_MS,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly grade: CraftMinigameGrade; readonly score: number }): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const session = createCongTuongForgeSession({ random: props.randomFn })
const snap = ref<CongTuongForgeSnapshot>(session.getSnapshot())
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
const indicatorTransform = computed(() => `translate3d(${(snap.value.indicator01 * 100).toFixed(3)}%, 0, 0)`)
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

function handleAction(): void {
  if (!isPlayingPhase.value) return
  if (snap.value.phase === 'hammering') session.strike()
  else session.quench()
  snap.value = session.getSnapshot()
  fxHandle?.burst(snap.value.indicator01, 0.54, 1.35)
}

function handleCancel(): void {
  stopLoop()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', { grade: outcome.grade, score: outcome.score })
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
    handleAction()
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
  if (fxCanvasRef.value) fxHandle = mountMinigameCanvasFx(fxCanvasRef.value, 'forge-sparks')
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
  <WuxiaMinigameShell variant="paper" backdrop-mode="standalone" test-id="forge-minigame-modal" title-id="cfm-title" aria-labelledby="cfm-title" @backdrop-click="isSessionActive && handleCancel()">
    <template #header>
      <div class="cfm-head">
        <h2 id="cfm-title" class="cfm-title">{{ tr('homestead.craftMinigames.forge.modalTitle') }}</h2>
        <span class="cfm-chip">{{ slotLabel }} - {{ realmLabel }}</span>
      </div>
    </template>
    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-forge-minigame-cancel" @click="handleDismissOrClaim">
        {{ isSessionActive ? tr('homestead.craftMinigames.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>
    <div class="cfm-body">
      <div class="cfm-metrics">
        <span class="cfm-pill" data-testid="forge-minigame-phase">
          {{ snap.phase === 'hammering' ? tr('homestead.craftMinigames.forge.phaseHammer', { current: Math.min(snap.totalStrikes, snap.strikeIndex + 1), total: snap.totalStrikes }) : tr('homestead.craftMinigames.forge.phaseQuench') }}
        </span>
        <span class="cfm-pill">{{ tr('homestead.craftMinigames.scoreStat', { score: snap.score }) }}</span>
        <span class="cfm-chip is-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
      </div>
      <div class="cfm-chamber">
        <canvas ref="fxCanvasRef" class="cfm-canvas" aria-hidden="true" />
        <p class="cfm-hint">{{ tr('homestead.craftMinigames.forge.instructions') }}</p>
        <svg class="cfm-anvil-svg" viewBox="0 0 440 144" aria-hidden="true">
          <ellipse cx="220" cy="134" rx="134" ry="8" fill="rgba(0,0,0,0.62)" />
          <path d="M142 96 L298 96 L316 132 L124 132 Z" fill="#2c241d" stroke="#9e7b43" stroke-width="2" />
          <path d="M98 70 L338 70 L306 96 L134 96 Z" fill="#463a2e" stroke="#cfa556" stroke-width="2" />
          <rect x="132" y="58" width="176" height="10" rx="4" :fill="snap.phase === 'hammering' ? '#ff7d3b' : '#7ee3b8'" stroke="#fff1bd" stroke-width="1.4" />
        </svg>
        <div class="cfm-track">
          <div class="cfm-zone-red" />
          <div class="cfm-zone-gold" />
          <div class="cfm-cursor-track" :style="{ transform: indicatorTransform }">
            <div class="cfm-cursor" data-testid="forge-minigame-indicator" :data-indicator="snap.indicator01.toFixed(3)" />
          </div>
        </div>
        <div class="cfm-strikes">
          <span v-for="(rating, idx) in snap.strikeRatings" :key="idx" class="cfm-badge" :class="`is-${rating}`">{{ idx + 1 }}: {{ rating.toUpperCase() }}</span>
          <span v-if="snap.quenchRating" class="cfm-badge" :class="`is-${snap.quenchRating}`">Q: {{ snap.quenchRating.toUpperCase() }}</span>
        </div>
      </div>
      <CraftPrepOverlay v-if="isSessionActive && phase !== 'playing'" :phase="phase" :title="`${tr('homestead.craftMinigames.forge.modalTitle')} (${slotLabel} - ${realmLabel})`" :instructions="tr('homestead.craftMinigames.forge.instructions')" :start-btn-label="tr('homestead.craftMinigames.prep.startBtn')" :ready-badge="tr('homestead.craftMinigames.prep.readyBadge')" :ready-hint="tr('homestead.craftMinigames.prep.readyHint')" :countdown-number="countdownNumber" @start="startCraft" />
    </div>

    <template #footer>
      <div v-if="isPlayingPhase" class="cfm-foot-live">
        <span class="cfm-foot-hint">{{ tr('homestead.craftMinigames.forge.instructions') }}</span>
        <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-forge-minigame-action" @click="handleAction">
          {{ snap.phase === 'hammering' ? tr('homestead.craftMinigames.forge.strikeBtn') : tr('homestead.craftMinigames.forge.quenchBtn') }}
        </WuxiaActionButton>
      </div>
      <div v-else-if="isFinished" class="cfm-result" data-testid="forge-minigame-result">
        <div class="cfm-result-copy">
          <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
          <span>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}</span>
        </div>
        <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-forge-minigame-claim" @click="handleClaim">{{ tr('homestead.craftMinigames.forge.claimBtn') }}</WuxiaActionButton>
        <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-forge-minigame-close" @click="handleCancel">{{ tr('common.close') }}</WuxiaActionButton>
      </div>
      <span v-else class="cfm-foot-hint">{{ tr('homestead.craftMinigames.prep.readyHint') }}</span>
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.cfm-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.cfm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cfm-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.9); color: #463218; }
.cfm-chip.is-grade { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.cfm-body { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: 8px; }
.cfm-metrics { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12.5px; font-weight: 700; color: #3d2c17; padding: 6px 12px; border-radius: 6px; background: rgba(232, 220, 194, 0.82); border: 1px solid rgba(139, 104, 52, 0.38); font-variant-numeric: tabular-nums; }
.cfm-pill { padding: 3px 10px; border-radius: 5px; background: rgba(255, 250, 236, 0.78); border: 1px solid rgba(139, 104, 52, 0.28); }
.cfm-chamber { position: relative; flex: 1 1 0; min-height: 0; border-radius: 8px; overflow: hidden; background: radial-gradient(circle at 50% 56%, #332015 0%, #1a120e 65%, #0d0a09 100%); border: 2px solid #96743c; box-shadow: inset 0 0 0 1px rgba(242, 212, 138, 0.28), inset 0 0 38px rgba(0, 0, 0, 0.68); display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 16px 28px 18px; box-sizing: border-box; }
.cfm-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 3; }
.cfm-hint { position: relative; z-index: 4; margin: 0; padding: 5px 16px; border-radius: 999px; background: rgba(24, 18, 13, 0.9); border: 1px solid rgba(206, 168, 92, 0.48); font-size: 12.5px; color: #efe0bd; text-align: center; }
.cfm-anvil-svg { position: relative; z-index: 2; width: min(650px, 88%); height: auto; max-height: 232px; pointer-events: none; }
.cfm-track { position: relative; z-index: 4; width: min(768px, 92%); height: 38px; border-radius: 999px; background: linear-gradient(90deg, #2b1d14, #3f2a1b); border: 2px solid #b58d46; overflow: hidden; box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.55); }
.cfm-zone-red { position: absolute; left: 28%; width: 44%; top: 0; bottom: 0; background: rgba(212, 86, 46, 0.48); }
.cfm-zone-gold { position: absolute; left: 40%; width: 20%; top: 0; bottom: 0; background: rgba(238, 196, 78, 0.8); border-inline: 1.5px solid #fff3b8; }
.cfm-cursor-track { position: absolute; inset: 0; pointer-events: none; will-change: transform; }
.cfm-cursor { position: absolute; top: 2px; bottom: 2px; left: -4px; width: 8px; border-radius: 4px; background: #fffaf0; box-shadow: 0 0 10px #ffffff; }
.cfm-strikes { position: relative; z-index: 4; display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; min-height: 26px; }
.cfm-badge { font-size: 11.5px; font-weight: 700; padding: 3px 11px; border-radius: 5px; background: rgba(236, 224, 196, 0.9); color: #3d2e1b; }
.cfm-badge.is-gold { background: rgba(248, 212, 112, 0.96); color: #4d2e04; }
.cfm-badge.is-red { background: rgba(232, 152, 124, 0.94); color: #5c1908; }
.cfm-foot-live, .cfm-result { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cfm-foot-hint { font-size: 12px; font-weight: 600; color: #4e3920; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cfm-result-copy { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: 12.5px; color: #3d2c19; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
