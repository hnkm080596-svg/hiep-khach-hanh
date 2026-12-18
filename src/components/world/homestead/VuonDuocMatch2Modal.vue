<script setup lang="ts">
// Vuon Duoc Match-2 (card memory) modal replacing timed herb plots at Du Tien Dao (Wave 2).
import { getActivePinia } from 'pinia'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import {
  createVuonDuocMatch2Session,
  type VuonDuocCardState,
  type VuonDuocGrade,
  type VuonDuocPoolId,
  type VuonDuocSnapshot,
} from '@/core/homestead/VuonDuocMatch2Engine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const EMPTY_CARD_SET = new Set<number>()

const props = withDefaults(
  defineProps<{
    readonly poolId: VuonDuocPoolId
    readonly masteryScore: number
    readonly randomFn?: () => number
  }>(),
  {
    randomFn: () => Math.random(),
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'complete', payload: { readonly poolId: VuonDuocPoolId; readonly grade: VuonDuocGrade; readonly matchedMaterialIds: readonly string[] }): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const session = createVuonDuocMatch2Session({
  poolId: props.poolId,
  masteryScore: props.masteryScore,
  random: props.randomFn,
})
const snap = ref<VuonDuocSnapshot>(session.getSnapshot())
const dealDownDelays = ref<Readonly<Record<number, number>>>({})
let rafId: number | null = null
let lastFrameMs: number | null = null
let dealClearTimer: ReturnType<typeof setTimeout> | null = null
let audioCtx: AudioContext | null = null
let openerEl: HTMLElement | null = null

const isLive = computed(() => snap.value.status === 'preview' || snap.value.status === 'playing')
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const previewSec = computed(() => Math.max(0, snap.value.previewRemainingMs / 1000).toFixed(1))
const mismatchSet = computed(() => {
  const pair = snap.value.revealedIndices
  if (pair.length !== 2) return EMPTY_CARD_SET
  const first = snap.value.cards[pair[0]!]
  const second = snap.value.cards[pair[1]!]
  if (!first || !second || first.materialId === second.materialId) return EMPTY_CARD_SET
  return new Set(pair)
})

const clamp01 = (val: unknown, fb: number) => (typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fb)
function resolveGardenSfxVolume(): number {
  try {
    if (getActivePinia()) {
      const store = useAuthSettingsStore()
      return store.enabled ? clamp01(store.masterVolume, 0.8) * clamp01(store.sfxVolume, 0.75) : 0
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (raw) {
      const p = JSON.parse(raw) as { enabled?: boolean; masterVolume?: number; sfxVolume?: number }
      return p.enabled === false ? 0 : clamp01(p.masterVolume, 0.8) * clamp01(p.sfxVolume, 0.75)
    }
  } catch (err) { void err }
  return 0.6
}
function ensureGardenAudioContext(): AudioContext | null {
  if (typeof window === 'undefined' || !window.AudioContext) return null
  if (!audioCtx) audioCtx = new window.AudioContext()
  if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') void audioCtx.resume()
  return audioCtx
}
function playSynthNote(ctx: AudioContext, wave: OscillatorType, freqStart: number, freqEnd: number, peakGain: number, durationSec: number, delaySec = 0): void {
  const start = ctx.currentTime + delaySec, osc = ctx.createOscillator(), gain = ctx.createGain()
  osc.type = wave; osc.frequency.setValueAtTime(freqStart, start)
  if (freqEnd !== freqStart) osc.frequency.exponentialRampToValueAtTime(freqEnd, start + durationSec)
  gain.gain.setValueAtTime(0.001, start); gain.gain.linearRampToValueAtTime(peakGain, start + 0.01); gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec)
  osc.connect(gain); gain.connect(ctx.destination); osc.start(start); osc.stop(start + durationSec + 0.015)
}
function playCardInteractionSfx(nextSnap: VuonDuocSnapshot, prevMatched: number, prevMistakes: number): void {
  const vol = resolveGardenSfxVolume()
  if (vol <= 0) return
  try {
    const ctx = ensureGardenAudioContext()
    if (!ctx) return
    if (nextSnap.matchedPairs > prevMatched) {
      const shift = 1 + Math.min(4, nextSnap.combo) * 0.04
      playSynthNote(ctx, 'sine', 523.25 * shift, 523.25 * shift, 0.08 * vol, 0.14)
      playSynthNote(ctx, 'sine', 659.25 * shift, 659.25 * shift, 0.085 * vol, 0.18, 0.055)
      if (nextSnap.status === 'won') playSynthNote(ctx, 'sine', 783.99, 783.99, 0.095 * vol, 0.26, 0.11)
      return
    }
    if (nextSnap.mistakes > prevMistakes) { playSynthNote(ctx, 'triangle', 190, 105, 0.075 * vol, 0.11); return }
    playSynthNote(ctx, 'triangle', 520, 310, 0.06 * vol, 0.055)
  } catch (err) { void err }
}

function clearDealWaveTimer(): void {
  if (dealClearTimer) {
    clearTimeout(dealClearTimer)
    dealClearTimer = null
  }
}

function triggerDealDownWave(cards: readonly VuonDuocCardState[], exemptIndex?: number): void {
  clearDealWaveTimer()
  if (prefersReducedMotion()) {
    dealDownDelays.value = {}
    return
  }
  const delays: Record<number, number> = {}
  for (const card of cards) {
    if (card.index === exemptIndex || card.state !== 'hidden') continue
    const row = Math.floor(card.index / 4)
    const col = card.index % 4
    delays[card.index] = (row + col) * 22
  }
  dealDownDelays.value = delays
  dealClearTimer = setTimeout(() => {
    dealClearTimer = null
    dealDownDelays.value = {}
  }, 540)
}

function cardInnerStyle(card: VuonDuocCardState): Record<string, string> | undefined {
  if (card.state !== 'hidden') return undefined
  const delay = dealDownDelays.value[card.index]
  return delay && delay > 0 ? { transitionDelay: `${delay}ms` } : undefined
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function stepFrame(timestamp: number): void {
  if (!isLive.value) { stopLoop(); return }
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  const prevStatus = snap.value.status
  const nextSnap = session.step(dt)
  snap.value = nextSnap
  if (prevStatus === 'preview' && nextSnap.status === 'playing') {
    triggerDealDownWave(nextSnap.cards)
  }
  if (!isLive.value) { stopLoop(); return }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function handleCardClick(index: number): void {
  if (!isLive.value) return
  const prevStatus = snap.value.status
  const prevMatched = snap.value.matchedPairs
  const prevMistakes = snap.value.mistakes
  const res = session.flipCard(index)
  if (!res.ok) return
  const nextSnap = session.getSnapshot()
  snap.value = nextSnap
  if (prevStatus === 'preview' && nextSnap.status === 'playing') {
    triggerDealDownWave(nextSnap.cards, index)
  } else if (dealDownDelays.value[index] !== undefined) {
    const nextDelays = { ...dealDownDelays.value }
    delete nextDelays[index]
    dealDownDelays.value = nextDelays
  }
  playCardInteractionSfx(nextSnap, prevMatched, prevMistakes)
}

function handleCancel(): void {
  stopLoop()
  clearDealWaveTimer()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', {
    poolId: outcome.poolId,
    grade: outcome.grade,
    matchedMaterialIds: outcome.matchedMaterialIds,
  })
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' && event.code !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  handleCancel()
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
})

onBeforeUnmount(() => {
  stopLoop()
  clearDealWaveTimer()
  if (audioCtx && typeof audioCtx.close === 'function') {
    void audioCtx.close()
    audioCtx = null
  }
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="gm2-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="gm2-modal-title"
    data-testid="garden-match2-modal"
    @click.self="isLive && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="gm2-panel" title-id="gm2-modal-title">
      <template #header>
        <div class="gm2-head">
          <h2 id="gm2-modal-title" class="wx-panel__title gm2-title">{{ tr('homestead.gardenMatch2.modalTitle') }}</h2>
          <span class="gm2-pool-badge">{{ tr(`homestead.gardenMatch2.pools.${snap.poolId}.title`) }}</span>
        </div>
      </template>

      <template #actions>
        <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-garden-match2-cancel" @click="handleCancel">
          {{ isLive ? tr('homestead.gardenMatch2.cancelBtn') : tr('common.close') }}
        </WuxiaActionButton>
      </template>

      <div class="gm2-body">
        <div class="gm2-metrics">
          <span>{{ tr('homestead.gardenMatch2.pairsStat', { done: snap.matchedPairs, total: snap.totalPairs }) }}</span>
          <span>{{ tr('homestead.gardenMatch2.comboStat', { combo: snap.combo }) }}</span>
          <span>{{ tr('homestead.gardenMatch2.mistakesStat', { count: snap.mistakes }) }}</span>
          <span class="gm2-grade-chip" data-testid="garden-match2-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          <span data-testid="garden-match2-timer">{{ remainingSec }}s</span>
        </div>

        <p
          class="gm2-preview-banner"
          :class="{ 'is-playing': snap.status !== 'preview' }"
          data-testid="garden-match2-preview"
        >
          {{
            snap.status === 'preview'
              ? tr('homestead.gardenMatch2.previewHint', { sec: previewSec })
              : snap.status === 'playing'
                ? tr('homestead.gardenMatch2.playHint')
                : snap.status === 'won'
                  ? tr('homestead.gardenMatch2.wonTitle')
                  : tr('homestead.gardenMatch2.lostTitle')
          }}
        </p>

        <div class="gm2-board" data-testid="garden-match2-board">
          <button
            v-for="card in snap.cards"
            :key="card.index"
            type="button"
            class="gm2-card"
            :class="[
              `is-${card.state}`,
              {
                'is-face-up': card.state !== 'hidden',
                'is-mismatch': mismatchSet.has(card.index),
              },
            ]"
            :disabled="!isLive || card.state === 'matched'"
            :data-testid="`garden-card-${card.index}`"
            :aria-label="card.state === 'hidden' ? tr('homestead.gardenMatch2.cardBackAria') : tr('homestead.gardenMatch2.cardSlotAria', { index: card.index + 1 })"
            @click="handleCardClick(card.index)"
          >
            <span class="gm2-card-inner" :style="cardInnerStyle(card)">
              <span class="gm2-face gm2-face-back" :aria-hidden="card.state !== 'hidden'">
                <span class="gm2-card-back">{{ tr('homestead.gardenMatch2.cardBackSigil') }}</span>
              </span>
              <span class="gm2-face gm2-face-front" :aria-hidden="card.state === 'hidden'">
                <img class="gm2-card-icon" :src="card.iconPath" alt="" draggable="false" />
              </span>
            </span>
          </button>
        </div>

        <div v-if="!isLive" class="gm2-result" data-testid="garden-match2-result">
          <div class="gm2-result-copy">
            <strong>
              {{ snap.status === 'won' ? tr('homestead.gardenMatch2.wonTitle') : tr('homestead.gardenMatch2.lostTitle') }}
            </strong>
            <span>
              {{ snap.status === 'won' ? tr('homestead.gardenMatch2.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.gardenMatch2.zeroLossNote') }}
            </span>
          </div>
          <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-garden-match2-claim" @click="handleClaim">
            {{ tr('homestead.gardenMatch2.claimBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-garden-match2-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.gm2-backdrop { position: fixed; inset: 0; z-index: 64; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.80); pointer-events: auto; }
.gm2-panel { width: min(580px, 92vw); height: auto; max-height: 92vh; display: flex; flex-direction: column; }
.gm2-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.gm2-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.gm2-panel .gm2-head .wx-panel__title.gm2-title { margin: 0; font-size: 24px; line-height: 28px; }
.gm2-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.gm2-pool-badge, .gm2-grade-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(235, 222, 192, 0.85); color: #463218; }
.gm2-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
.gm2-metrics { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #463218; padding: 6px 10px; border-radius: 6px; background: rgba(235, 224, 199, 0.75); }
.gm2-preview-banner { flex-shrink: 0; margin: 0; height: 28px; padding: 0 10px; border-radius: 6px; background: rgba(34, 102, 70, 0.14); color: #1a5438; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gm2-preview-banner.is-playing { background: rgba(139, 104, 52, 0.12); color: #463218; }
.gm2-board { flex: 0 0 auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: none; gap: 8px; }
.gm2-card { position: relative; aspect-ratio: 1; height: auto; min-height: 0; padding: 0; border: 0; border-radius: 7px; background: transparent; perspective: 760px; cursor: pointer; }
.gm2-card-inner { position: relative; display: block; width: 100%; height: 100%; border-radius: 7px; transform-style: preserve-3d; transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1); }
.gm2-card.is-hidden:hover .gm2-card-inner { transform: translateY(-2px); }
.gm2-card.is-face-up .gm2-card-inner { transform: rotateY(180deg); }
.gm2-face { position: absolute; inset: 0; border-radius: 7px; padding: 6%; box-sizing: border-box; backface-visibility: hidden; -webkit-backface-visibility: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; transition: border-color 0.2s ease, box-shadow 0.24s ease, background 0.2s ease; }
.gm2-face-back { border: 1.5px solid rgba(139, 104, 52, 0.62); background: linear-gradient(160deg, rgba(64, 48, 28, 0.94), rgba(40, 29, 16, 0.96)); color: #f4e6c6; transform: rotateY(0deg); z-index: 1; transition: opacity 0.12s ease; }
.gm2-card.is-hidden:hover .gm2-face-back { border-color: #d8b25a; }
.gm2-face-front { border: 1.5px solid #c28e34; background: rgba(255, 250, 236, 0.96); color: #2f2214; transform: rotateY(180deg); z-index: 2; }
.gm2-card.is-face-up .gm2-face-back { opacity: 0; transition: opacity 0.12s ease 0.14s; }
.gm2-card.is-matched .gm2-face-front { background: rgba(226, 245, 233, 0.96); color: #194d35; border-color: #3a9668; box-shadow: inset 0 0 10px rgba(58, 150, 104, 0.3), 0 0 12px rgba(216, 178, 90, 0.45); animation: gm2MatchGlow 0.56s cubic-bezier(0.22, 1, 0.36, 1); }
.gm2-card.is-matched .gm2-card-icon { animation: gm2MatchIconPop 0.38s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both; }
.gm2-card.is-mismatch .gm2-face-front { border-color: #c93b32; background: rgba(255, 234, 232, 0.98); box-shadow: inset 0 0 10px rgba(201, 59, 50, 0.28); }
.gm2-card.is-mismatch { animation: gm2MismatchShake 0.38s ease; }
@keyframes gm2MatchGlow { 0% { opacity: 1; transform: rotateY(180deg) scale(0.97); } 45% { opacity: 1; transform: rotateY(180deg) scale(1.04); } 100% { opacity: 1; transform: rotateY(180deg) scale(1); } }
@keyframes gm2MatchIconPop { 0% { transform: scale(0.92); } 50% { transform: scale(1.1); } 100% { transform: scale(1); } }
@keyframes gm2MismatchShake { 0%, 100% { transform: translateX(0); } 22% { transform: translateX(-4px); } 48% { transform: translateX(4px); } 74% { transform: translateX(-2px); } }
@media (prefers-reduced-motion: reduce) { .gm2-card-inner { transition: none; transition-delay: 0ms !important; } .gm2-card.is-mismatch, .gm2-card.is-matched .gm2-face-front, .gm2-card.is-matched .gm2-card-icon { animation: none; } }
:global(html[data-reduced-motion='true']) .gm2-card-inner { transition: none; transition-delay: 0ms !important; }
:global(html[data-reduced-motion='true']) .gm2-card.is-mismatch, :global(html[data-reduced-motion='true']) .gm2-card.is-matched .gm2-face-front, :global(html[data-reduced-motion='true']) .gm2-card.is-matched .gm2-card-icon { animation: none; }
.gm2-card-icon { width: 82%; height: 82%; border-radius: 6px; object-fit: contain; background: #161c18; flex-shrink: 0; }
.gm2-card-back { font-family: var(--hk-font-display); font-size: 22px; color: #d8b566; }
.gm2-result { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.gm2-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
</style>
