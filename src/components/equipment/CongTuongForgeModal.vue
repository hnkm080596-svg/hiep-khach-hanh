<script setup lang="ts">
// Cong Tuong 2-phase Hammer & Quench minigame modal (Wave 3, x1 per forge).
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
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
    class="cfm-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="cfm-title"
    data-testid="forge-minigame-modal"
    @click.self="isSessionActive && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="cfm-panel" title-id="cfm-title">
      <template #header>
        <div class="cfm-head">
          <h2 id="cfm-title" class="wx-panel__title cfm-title">{{ tr('homestead.craftMinigames.forge.modalTitle') }}</h2>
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
          <span data-testid="forge-minigame-phase">
            {{ snap.phase === 'hammering' ? tr('homestead.craftMinigames.forge.phaseHammer', { current: Math.min(snap.totalStrikes, snap.strikeIndex + 1), total: snap.totalStrikes }) : tr('homestead.craftMinigames.forge.phaseQuench') }}
          </span>
          <span>{{ tr('homestead.craftMinigames.scoreStat', { score: snap.score }) }}</span>
          <span class="cfm-chip">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
        </div>

        <p class="cfm-hint">{{ tr('homestead.craftMinigames.forge.instructions') }}</p>

        <div class="cfm-track">
          <div class="cfm-zone-red" />
          <div class="cfm-zone-gold" />
          <div class="cfm-cursor-track" :style="{ transform: indicatorTransform }">
            <div
              class="cfm-cursor"
              data-testid="forge-minigame-indicator"
              :data-indicator="snap.indicator01.toFixed(3)"
            />
          </div>
        </div>

        <div class="cfm-strikes">
          <span v-for="(rating, idx) in snap.strikeRatings" :key="idx" class="cfm-badge" :class="`is-${rating}`">
            {{ idx + 1 }}: {{ rating.toUpperCase() }}
          </span>
          <span v-if="snap.quenchRating" class="cfm-badge" :class="`is-${snap.quenchRating}`">
            Q: {{ snap.quenchRating.toUpperCase() }}
          </span>
        </div>

        <div v-if="isPlayingPhase" class="cfm-cta-row">
          <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-forge-minigame-action" @click="handleAction">
            {{ snap.phase === 'hammering' ? tr('homestead.craftMinigames.forge.strikeBtn') : tr('homestead.craftMinigames.forge.quenchBtn') }}
          </WuxiaActionButton>
        </div>

        <div v-else-if="isFinished" class="cfm-result" data-testid="forge-minigame-result">
          <div class="cfm-result-copy">
            <strong>{{ snap.status === 'won' ? tr('homestead.craftMinigames.wonTitle') : tr('homestead.craftMinigames.lostTitle') }}</strong>
            <span>
              {{ snap.status === 'won' ? tr('homestead.craftMinigames.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.craftMinigames.zeroLossNote') }}
            </span>
          </div>
          <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-forge-minigame-claim" @click="handleClaim">
            {{ tr('homestead.craftMinigames.forge.claimBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-forge-minigame-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>

        <CraftPrepOverlay
          v-if="isSessionActive && phase !== 'playing'"
          :phase="phase"
          :title="`${tr('homestead.craftMinigames.forge.modalTitle')} (${slotLabel} - ${realmLabel})`"
          :instructions="tr('homestead.craftMinigames.forge.instructions')"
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
.cfm-backdrop { position: fixed; inset: 0; z-index: 80; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.82); pointer-events: auto; }
.cfm-panel { width: min(760px, 92%); max-height: 86%; display: flex; flex-direction: column; }
.cfm-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.cfm-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.cfm-panel .cfm-head .wx-panel__title.cfm-title { margin: 0; font-size: 23px; line-height: 28px; }
.cfm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.cfm-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(235, 222, 192, 0.85); color: #463218; }
.cfm-body { position: relative; flex: 1 1 auto; min-height: 260px; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
.cfm-metrics { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #463218; padding: 6px 10px; border-radius: 6px; background: rgba(235, 224, 199, 0.75); }
.cfm-hint { margin: 0; font-size: 11.5px; color: #5b4324; }
.cfm-track { position: relative; height: 28px; border-radius: 999px; background: linear-gradient(90deg, #3c2a1d, #4f3523); border: 1.5px solid #8b6834; overflow: hidden; }
.cfm-zone-red { position: absolute; left: 28%; width: 44%; top: 0; bottom: 0; background: rgba(212, 86, 46, 0.45); }
.cfm-zone-gold { position: absolute; left: 40%; width: 20%; top: 0; bottom: 0; background: rgba(238, 196, 78, 0.72); border-inline: 1px solid #fff3b8; }
.cfm-cursor-track { position: absolute; inset: 0; pointer-events: none; will-change: transform; }
.cfm-cursor { position: absolute; top: 2px; bottom: 2px; left: -3px; width: 6px; border-radius: 3px; background: #fffaf0; box-shadow: 0 0 8px #ffffff; }
.cfm-strikes { display: flex; flex-wrap: wrap; gap: 6px; min-height: 24px; }
.cfm-badge { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 4px; background: rgba(226, 212, 180, 0.75); color: #3d2e1b; }
.cfm-badge.is-gold { background: rgba(236, 188, 66, 0.3); color: #6c4608; }
.cfm-badge.is-red { background: rgba(206, 92, 46, 0.22); color: #7a2d12; }
.cfm-cta-row { display: flex; justify-content: center; }
.cfm-result { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.cfm-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
</style>
