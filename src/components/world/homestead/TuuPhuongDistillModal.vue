<script setup lang="ts">
// Tuu Phuong (Tuu Nghe) distillation heart-stream & wax-seal minigame modal (Wave 3, x1/x3/x5).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import type { CraftBatchSize, CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import {
  createTuuPhuongDistillSession,
  type TuuPhuongSnapshot,
} from '@/core/homestead/TuuPhuongDistillEngine'
import CraftPrepOverlay from './CraftPrepOverlay.vue'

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
  (e: 'complete', payload: { readonly grade: CraftMinigameGrade; readonly score: number }): void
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
}

function handleSeal(): void {
  if (!isPlayingPhase.value || snap.value.stage !== 'sealing') return
  session.sealJar()
  snap.value = session.getSnapshot()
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
    if (snap.value.stage === 'distilling') handleJarToggle()
    else handleSeal()
  }
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
  if (props.autoStart) startCraft()
})

onBeforeUnmount(() => {
  stopLoop()
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="tpm-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="tpm-title"
    data-testid="brew-minigame-modal"
    @click.self="isSessionActive && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="tpm-panel" title-id="tpm-title">
      <template #header>
        <div class="tpm-head">
          <h2 id="tpm-title" class="wx-panel__title tpm-title">{{ tr('homestead.craftMinigames.brew.modalTitle') }}</h2>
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
          <span>{{ tr('homestead.craftMinigames.brew.heartLabel', { fill: snap.heartFill }) }}</span>
          <span>{{ tr('homestead.craftMinigames.brew.impurityLabel', { qty: snap.impurity }) }}</span>
          <span class="tpm-chip">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          <span>{{ remainingSec }}s</span>
        </div>

        <p class="tpm-hint">{{ tr('homestead.craftMinigames.brew.instructions') }}</p>

        <div
          v-if="snap.stage === 'distilling'"
          class="tpm-stream-box"
          :class="`is-${snap.streamPhase}`"
          data-testid="brew-stream-phase"
          :data-stream-phase="snap.streamPhase"
        >
          <strong>{{ tr(`homestead.craftMinigames.brew.streams.${snap.streamPhase}`) }}</strong>
          <span>{{ snap.isJarCatching ? tr('homestead.craftMinigames.brew.catchingOn') : tr('homestead.craftMinigames.brew.catchingOff') }}</span>
        </div>

        <div v-else class="tpm-seal-track">
          <div class="tpm-seal-gold" />
          <div
            class="tpm-seal-cursor-track"
            :style="{ transform: `translate3d(${(snap.sealIndicator01 * 100).toFixed(3)}%, 0, 0)` }"
          >
            <div class="tpm-seal-cursor" />
          </div>
        </div>

        <div v-if="isPlayingPhase" class="tpm-cta-row">
          <WuxiaActionButton
            v-if="snap.stage === 'distilling'"
            :filter-art="false"
            :gold="snap.streamPhase === 'heart' || snap.isJarCatching"
            data-testid="btn-brew-jar-toggle"
            @click="handleJarToggle"
          >
            {{ snap.isJarCatching ? tr('homestead.craftMinigames.brew.pullJarBtn') : tr('homestead.craftMinigames.brew.placeJarBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="true" data-testid="btn-brew-seal" @click="handleSeal">
            {{ tr('homestead.craftMinigames.brew.sealBtn') }}
          </WuxiaActionButton>
        </div>

        <div v-else-if="isFinished" class="tpm-result" data-testid="brew-minigame-result">
          <div class="tpm-result-copy">
            <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
            <span>
              {{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}
            </span>
          </div>
          <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-brew-claim" @click="handleClaim">
            {{ tr('homestead.craftMinigames.brew.claimBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-brew-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>

        <CraftPrepOverlay
          v-if="isSessionActive && phase !== 'playing'"
          :phase="phase"
          :title="`${tr('homestead.craftMinigames.brew.modalTitle')} (${recipeName} x${batchCount})`"
          :instructions="tr('homestead.craftMinigames.brew.instructions')"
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
.tpm-backdrop { position: fixed; inset: 0; z-index: 66; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.82); pointer-events: auto; }
.tpm-panel { width: min(760px, 92%); max-height: 86%; display: flex; flex-direction: column; }
.tpm-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.tpm-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.tpm-panel .tpm-head .wx-panel__title.tpm-title { margin: 0; font-size: 23px; line-height: 28px; }
.tpm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tpm-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(235, 222, 192, 0.85); color: #463218; }
.tpm-body { position: relative; flex: 1 1 auto; min-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.tpm-metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #463218; padding: 6px 10px; border-radius: 6px; background: rgba(235, 224, 199, 0.75); }
.tpm-hint { margin: 0; font-size: 11.5px; color: #5b4324; }
.tpm-stream-box { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-radius: 8px; border: 1.5px solid rgba(139, 104, 52, 0.55); background: rgba(232, 221, 195, 0.85); color: #3a2b17; font-size: 13px; }
.tpm-stream-box.is-heart { background: rgba(246, 214, 118, 0.38); border-color: #c98f21; color: #5f3c04; }
.tpm-stream-box.is-head { background: rgba(196, 86, 62, 0.2); border-color: #a93b25; color: #6e1f11; }
.tpm-stream-box.is-tail { background: rgba(98, 126, 152, 0.22); border-color: #4b6d8a; color: #223b50; }
.tpm-seal-track { position: relative; height: 26px; border-radius: 999px; background: #36281c; border: 1.5px solid #8b6834; overflow: hidden; }
.tpm-seal-gold { position: absolute; left: 40%; width: 20%; top: 0; bottom: 0; background: rgba(238, 196, 78, 0.75); }
.tpm-seal-cursor-track { position: absolute; inset: 0; pointer-events: none; will-change: transform; }
.tpm-seal-cursor { position: absolute; top: 2px; bottom: 2px; left: -3px; width: 6px; border-radius: 3px; background: #fffaf0; box-shadow: 0 0 8px #ffffff; }
.tpm-cta-row { display: flex; justify-content: center; }
.tpm-result { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.tpm-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
</style>
