<script setup lang="ts">
// Vuon Duoc 5x4 Match-2 modal (v3.7): single herb-card plate + clean product art,
// Start -> center deck stack dealing 20 cards out to 5x4 grid, and Possible/Received right sidebar.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import {
  createVuonDuocMatch2Session,
  resolveVuonDuocPoolCandidates,
  VUON_DUOC_COLS,
  type VuonDuocCardState,
  type VuonDuocGrade,
  type VuonDuocPoolId,
  type VuonDuocSnapshot,
} from '@/core/homestead/VuonDuocMatch2Engine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import { resolveHomesteadSfxVolume } from './homesteadAudioPrefs'

const EMPTY_CARD_SET = new Set<number>()
const DEAL_OUT_TOTAL_MS = 520

const props = withDefaults(
  defineProps<{
    readonly poolId: VuonDuocPoolId
    readonly masteryScore: number
    readonly allowPoolSwitch?: boolean
    readonly canStart?: boolean
    readonly quotaText?: string
    readonly lastRewards?: Readonly<Record<string, number>> | null
    readonly randomFn?: () => number
  }>(),
  {
    allowPoolSwitch: false,
    canStart: true,
    quotaText: '',
    lastRewards: null,
    randomFn: () => Math.random(),
  },
)
const lastRewardEntries = computed(() => Object.entries(props.lastRewards ?? {}).filter(([, q]) => q > 0))

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'selectPool', poolId: VuonDuocPoolId): void
  (e: 'complete', payload: { readonly receipt: object; readonly poolId: VuonDuocPoolId; readonly grade: VuonDuocGrade; readonly matchedMaterialIds: readonly string[] }): void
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
const introPhase = ref<'ready' | 'dealing' | 'active'>('ready')
const dealDownDelays = ref<Readonly<Record<number, number>>>({})

let rafId: number | null = null
let lastFrameMs: number | null = null
let dealClearTimer: ReturnType<typeof setTimeout> | null = null
let dealOutTimer: ReturnType<typeof setTimeout> | null = null
let audioCtx: AudioContext | null = null
let openerEl: HTMLElement | null = null

const possibleCandidates = computed(() => resolveVuonDuocPoolCandidates(props.poolId, props.masteryScore))
const isLive = computed(() => snap.value.status === 'preview' || snap.value.status === 'playing')
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const previewSec = computed(() => Math.max(0, snap.value.previewRemainingMs / 1000).toFixed(1))

const collectedEntries = computed(() => {
  const counts = new Map<string, { readonly materialId: string; readonly iconPath: string; count: number }>()
  for (const card of snap.value.cards) {
    if (card.state !== 'matched') continue
    const cur = counts.get(card.materialId)
    if (cur) {
      cur.count += 1
    } else {
      counts.set(card.materialId, { materialId: card.materialId, iconPath: card.iconPath, count: 1 })
    }
  }
  return [...counts.values()].map((entry) => ({
    materialId: entry.materialId,
    iconPath: entry.iconPath,
    pairsQty: Math.max(1, Math.floor(entry.count / 2)),
  }))
})

const mismatchSet = computed(() => {
  const pair = snap.value.revealedIndices
  if (pair.length !== 2) return EMPTY_CARD_SET
  const first = snap.value.cards[pair[0]!]
  const second = snap.value.cards[pair[1]!]
  if (!first || !second || first.materialId === second.materialId) return EMPTY_CARD_SET
  return new Set(pair)
})

function isCardFaceUp(card: VuonDuocCardState): boolean {
  return introPhase.value === 'active' && card.state !== 'hidden'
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
  const vol = resolveHomesteadSfxVolume()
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

function clearDealTimers(): void {
  if (dealClearTimer) { clearTimeout(dealClearTimer); dealClearTimer = null }
  if (dealOutTimer) { clearTimeout(dealOutTimer); dealOutTimer = null }
}

function startActiveLoop(): void {
  introPhase.value = 'active'
  lastFrameMs = null
  if (rafId === null && typeof requestAnimationFrame === 'function') {
    rafId = requestAnimationFrame(stepFrame)
  }
}

function handleStartDeal(): void {
  if (introPhase.value !== 'ready' || !props.canStart) return
  if (prefersReducedMotion()) {
    startActiveLoop()
    return
  }
  introPhase.value = 'dealing'
  dealOutTimer = setTimeout(() => {
    dealOutTimer = null
    startActiveLoop()
  }, DEAL_OUT_TOTAL_MS)
}

function triggerDealDownWave(cards: readonly VuonDuocCardState[], exemptIndex?: number): void {
  if (dealClearTimer) { clearTimeout(dealClearTimer); dealClearTimer = null }
  if (prefersReducedMotion()) {
    dealDownDelays.value = {}
    return
  }
  const delays: Record<number, number> = {}
  for (const card of cards) {
    if (card.index === exemptIndex || card.state !== 'hidden') continue
    const row = Math.floor(card.index / VUON_DUOC_COLS)
    const col = card.index % VUON_DUOC_COLS
    delays[card.index] = (row + col) * 22
  }
  dealDownDelays.value = delays
  dealClearTimer = setTimeout(() => {
    dealClearTimer = null
    dealDownDelays.value = {}
  }, 580)
}

function cardOuterStyle(card: VuonDuocCardState): Record<string, string> | undefined {
  if (introPhase.value === 'active') return undefined
  const col = card.index % VUON_DUOC_COLS
  const row = Math.floor(card.index / VUON_DUOC_COLS)
  return {
    '--stack-dx': `calc(${(2 - col).toFixed(2)} * (100% + 9px))`,
    '--stack-dy': `calc(${(1.5 - row).toFixed(2)} * (100% + 9px))`,
    '--stack-lift': `${-Math.min(10, Math.floor(card.index * 0.5))}px`,
    '--deal-out-delay': `${card.index * 16}ms`,
  }
}

function cardInnerStyle(card: VuonDuocCardState): Record<string, string> | undefined {
  if (introPhase.value !== 'active' || card.state !== 'hidden') return undefined
  const delay = dealDownDelays.value[card.index]
  return delay && delay > 0 ? { transitionDelay: `${delay}ms` } : undefined
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function stepFrame(timestamp: number): void {
  if (introPhase.value !== 'active' || !isLive.value) { stopLoop(); return }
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
  if (introPhase.value === 'ready') return
  if (introPhase.value === 'dealing') {
    if (dealOutTimer) { clearTimeout(dealOutTimer); dealOutTimer = null }
    startActiveLoop()
  }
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
  clearDealTimers()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'won' || !outcome.grade) return
  emit('complete', {
    receipt: outcome,
    poolId: outcome.poolId,
    grade: outcome.grade,
    matchedMaterialIds: outcome.matchedMaterialIds,
  })
}

function handleDismissOrClaim(): void {
  if (snap.value.status === 'won') { handleClaim(); return }
  handleCancel()
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if ((event.key === ' ' || event.key === 'Enter') && introPhase.value === 'ready') {
    event.preventDefault()
    handleStartDeal()
    return
  }
  if (event.key !== 'Escape' && event.code !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  handleDismissOrClaim()
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
})

onBeforeUnmount(() => {
  stopLoop()
  clearDealTimers()
  if (audioCtx && typeof audioCtx.close === 'function') {
    void audioCtx.close()
    audioCtx = null
  }
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})

const pairProgressStyle = computed(() => ({
  transform: `scaleX(${(snap.value.matchedPairs / Math.max(1, snap.value.totalPairs)).toFixed(4)})`,
}))
</script>

<template>
  <WuxiaMinigameShell
    variant="paper"
    backdrop-mode="seamless"
    layout="split"
    test-id="garden-match2-modal"
    title-id="gm2-modal-title"
    aria-labelledby="gm2-modal-title"
    @backdrop-click="isLive && handleCancel()"
  >
    <template #header>
      <div class="gm2-head">
        <h2 id="gm2-modal-title" class="gm2-title">{{ tr('homestead.gardenMatch2.modalTitle') }}</h2>
        <span class="gm2-pool-badge">{{ quotaText || tr(`homestead.gardenMatch2.pools.${snap.poolId}.title`) }}</span>
      </div>
    </template>

    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-garden-match2-cancel" @click="handleDismissOrClaim">
        {{ isLive ? tr('homestead.gardenMatch2.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div class="gm2-board-stage">
      <div class="gm2-board" data-testid="garden-match2-board">
        <button
          v-for="card in snap.cards"
          :key="card.index"
          type="button"
          class="gm2-card"
          :class="[
            introPhase === 'active' ? `is-${card.state}` : 'is-hidden',
            {
              'is-deck-stacked': introPhase === 'ready',
              'is-dealing': introPhase === 'dealing',
              'is-face-up': isCardFaceUp(card),
              'is-mismatch': introPhase === 'active' && mismatchSet.has(card.index),
            },
          ]"
          :style="cardOuterStyle(card)"
          :disabled="introPhase === 'ready' || !isLive || card.state === 'matched'"
          :data-testid="`garden-card-${card.index}`"
          :aria-label="!isCardFaceUp(card) ? tr('homestead.gardenMatch2.cardBackAria') : tr('homestead.gardenMatch2.cardSlotAria', { index: card.index + 1 })"
          @click="handleCardClick(card.index)"
        >
          <span class="gm2-card-inner" :style="cardInnerStyle(card)">
            <span class="gm2-face gm2-face-back" :aria-hidden="isCardFaceUp(card)">
              <span class="gm2-card-back">{{ tr('homestead.gardenMatch2.cardBackSigil') }}</span>
            </span>
            <span class="gm2-face gm2-face-front" :aria-hidden="!isCardFaceUp(card)">
              <img class="gm2-card-icon" :src="card.iconPath" alt="" draggable="false" />
            </span>
          </span>
        </button>

        <div v-if="introPhase === 'ready'" class="gm2-start-overlay" data-testid="garden-start-overlay">
          <WuxiaActionButton :filter-art="false" :gold="canStart" :disabled="!canStart" data-testid="btn-garden-match2-start" @click="handleStartDeal">
            {{ tr('homestead.gardenMatch2.startBtn') }}
          </WuxiaActionButton>
          <span class="gm2-start-hint">{{ quotaText || tr('homestead.gardenMatch2.prepHint') }}</span>
        </div>
      </div>
    </div>

    <template #sidebar>
      <div class="gm2-sidebar">
        <div v-if="allowPoolSwitch && introPhase === 'ready'" class="gm2-pool-switch" data-testid="garden-pool-switch">
          <button type="button" class="gm2-pool-tab" :class="{ 'is-active': snap.poolId === 'herb' }" data-testid="btn-garden-pool-herb" @click="emit('selectPool', 'herb')">
            {{ tr('homestead.gardenMatch2.pools.herb.title') }}
          </button>
          <button type="button" class="gm2-pool-tab" :class="{ 'is-active': snap.poolId === 'poison' }" data-testid="btn-garden-pool-poison" @click="emit('selectPool', 'poison')">
            {{ tr('homestead.gardenMatch2.pools.poison.title') }}
          </button>
        </div>
        <div class="gm2-metrics">
          <div class="gm2-metric-row">
            <span class="gm2-clock-val" :class="{ 'is-urgent': remainingSec <= 8 }" data-testid="garden-match2-timer">{{ remainingSec }}s</span>
            <span class="gm2-grade-chip" data-testid="garden-match2-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          </div>
          <div class="gm2-metric-row">
            <span>{{ tr('homestead.gardenMatch2.pairsStat', { done: snap.matchedPairs, total: snap.totalPairs }) }}</span>
            <span class="gm2-scale-pill">{{ tr(`homestead.gardenMatch2.pools.${snap.poolId}.scaleLabel`, { lv: Math.floor(masteryScore) }) }}</span>
          </div>
          <div class="gm2-pair-track" aria-hidden="true">
            <div class="gm2-pair-fill" :style="pairProgressStyle" />
          </div>
          <div class="gm2-metric-split">
            <span>{{ tr('homestead.gardenMatch2.comboStat', { combo: snap.combo }) }}</span>
            <span>{{ tr('homestead.gardenMatch2.mistakesStat', { count: snap.mistakes }) }}</span>
          </div>
        </div>

        <div class="gm2-possible-card" data-testid="garden-possible-drops">
          <strong class="gm2-side-label">{{ tr('homestead.gardenMatch2.possibleDropsLabel') }}</strong>
          <div class="gm2-possible-row">
            <span
              v-for="item in possibleCandidates"
              :key="item.materialId"
              class="gm2-possible-pill"
              :class="`is-r-${item.rarity}`"
              :title="tr(item.nameKey)"
            >
              <img :src="item.iconPath" alt="" draggable="false" class="gm2-possible-icon" />
            </span>
          </div>
        </div>

        <div class="gm2-collected-card" data-testid="garden-collected-tally">
          <strong class="gm2-side-label">{{ tr('homestead.gardenMatch2.collectedLabel') }}</strong>
          <div v-if="introPhase === 'ready' && lastRewardEntries.length > 0" class="gm2-collected-grid" data-testid="garden-last-rewards">
            <div v-for="[matId, qty] in lastRewardEntries" :key="matId" class="gm2-collected-item">
              <img v-if="resolveItemIconUrlById(matId)" :src="resolveItemIconUrlById(matId)!" alt="" draggable="false" class="gm2-collected-icon" />
              <strong>&times;{{ qty }}</strong>
            </div>
          </div>
          <div v-else-if="collectedEntries.length > 0" class="gm2-collected-grid">
            <div v-for="entry in collectedEntries" :key="entry.materialId" class="gm2-collected-item">
              <img :src="entry.iconPath" alt="" draggable="false" class="gm2-collected-icon" />
              <strong>&times;{{ entry.pairsQty }}</strong>
            </div>
          </div>
          <span v-else class="gm2-collected-empty">{{ tr('homestead.gardenMatch2.collectedEmpty') }}</span>
        </div>
      </div>
    </template>

    <template #footer>
      <p
        v-if="isLive"
        class="gm2-preview-banner"
        :class="{ 'is-playing': introPhase === 'active' && snap.status !== 'preview' }"
        data-testid="garden-match2-preview"
      >
        {{
          introPhase !== 'active'
            ? tr('homestead.gardenMatch2.prepHint')
            : snap.status === 'preview'
              ? tr('homestead.gardenMatch2.previewHint', { sec: previewSec })
              : tr('homestead.gardenMatch2.playHint')
        }}
      </p>
      <div v-else class="gm2-result" data-testid="garden-match2-result">
        <div class="gm2-result-copy">
          <strong>{{ snap.status === 'won' ? tr('homestead.gardenMatch2.wonTitle') : tr('homestead.gardenMatch2.lostTitle') }}</strong>
          <span>{{ snap.status === 'won' ? tr('homestead.gardenMatch2.wonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }) : tr('homestead.gardenMatch2.zeroLossNote') }}</span>
        </div>
        <WuxiaActionButton v-if="snap.status === 'won'" :filter-art="false" :gold="true" data-testid="btn-garden-match2-claim" @click="handleClaim">
          {{ tr('homestead.gardenMatch2.claimBtn') }}
        </WuxiaActionButton>
        <WuxiaActionButton v-else :filter-art="false" :gold="false" data-testid="btn-garden-match2-close" @click="handleCancel">
          {{ tr('common.close') }}
        </WuxiaActionButton>
      </div>
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.gm2-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.gm2-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.gm2-pool-badge, .gm2-grade-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.92); color: #463218; }
.gm2-grade-chip { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.gm2-board-stage { flex: 1 1 0; min-height: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 8px 10px; border-radius: 8px; border: 1px solid rgba(139, 104, 52, 0.48); background: radial-gradient(ellipse at 50% 45%, rgba(38, 30, 19, 0.94), rgba(19, 15, 10, 0.98)); box-sizing: border-box; overflow: hidden; }
.gm2-board { position: relative; width: min(605px, 100%); max-height: 100%; aspect-ratio: 5 / 4; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); grid-template-rows: repeat(4, minmax(0, 1fr)); gap: 9px; box-sizing: border-box; }
.gm2-card { position: relative; width: 100%; height: 100%; min-height: 0; padding: 0; border: 0; border-radius: 8px; background: transparent; perspective: 780px; cursor: pointer; }
.gm2-card.is-deck-stacked { transform: translate3d(var(--stack-dx, 0px), calc(var(--stack-dy, 0px) + var(--stack-lift, 0px)), 0) scale(0.86); pointer-events: none; z-index: 2; }
.gm2-card.is-dealing { animation: gm2DealFromCenter 0.34s cubic-bezier(0.22, 1, 0.36, 1) var(--deal-out-delay, 0ms) both; pointer-events: none; z-index: 2; }
.gm2-start-overlay { position: absolute; inset: 0; z-index: 4; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 24px; gap: 8px; pointer-events: auto; }
.gm2-start-hint { font-size: 11.5px; font-weight: 600; padding: 3px 12px; border-radius: 999px; background: rgba(20, 16, 11, 0.78); color: #ebd9b4; }
.gm2-sidebar { height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
.gm2-pool-switch { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.gm2-pool-tab { height: 32px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.48); background: rgba(242, 232, 209, 0.8); color: #543d20; font-size: 12px; font-weight: 700; cursor: pointer; transition: background 0.16s ease, border-color 0.16s ease; }
.gm2-pool-tab.is-active { background: linear-gradient(180deg, #f3dc97, #d6a84a); border-color: #9c7224; color: #2f1d07; }
.gm2-metrics, .gm2-possible-card, .gm2-collected-card { padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(242, 232, 209, 0.84); display: flex; flex-direction: column; gap: 7px; }
.gm2-collected-card { flex: 1 1 0; min-height: 0; justify-content: flex-start; }
.gm2-side-label { font-size: 11.5px; color: #463218; }
.gm2-scale-pill { font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(44, 122, 87, 0.15); color: #194d35; }
.gm2-clock-val { font-family: var(--hk-font-display); font-size: 24px; font-weight: 700; line-height: 1; color: #2f2214; font-variant-numeric: tabular-nums; }
.gm2-clock-val.is-urgent { color: #a82c22; }
.gm2-metric-row, .gm2-metric-split { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11.5px; font-weight: 700; color: #463218; font-variant-numeric: tabular-nums; }
.gm2-pair-track { height: 8px; border-radius: 999px; overflow: hidden; background: rgba(68, 52, 32, 0.22); border: 1px solid rgba(139, 104, 52, 0.42); }
.gm2-pair-fill { width: 100%; height: 100%; transform-origin: left center; background: linear-gradient(90deg, #2d8a5e, #d6a84a); transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1); }
.gm2-possible-row { display: flex; flex-wrap: wrap; gap: 5px; }
.gm2-possible-pill { width: 27px; height: 27px; padding: 2px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(252, 246, 232, 0.92); display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.gm2-possible-pill.is-r-rare { border-color: #3a7ca5; }
.gm2-possible-pill.is-r-epic { border-color: #7b4fa3; }
.gm2-possible-pill.is-r-legendary { border-color: #c9831d; background: rgba(255, 243, 214, 0.96); }
.gm2-possible-icon { width: 100%; height: 100%; object-fit: contain; }
.gm2-collected-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; overflow-y: auto; }
.gm2-collected-item { display: flex; align-items: center; justify-content: center; gap: 5px; padding: 4px 6px; border-radius: 6px; border: 1px solid rgba(58, 150, 104, 0.4); background: rgba(232, 246, 238, 0.85); font-size: 12px; color: #194d35; font-variant-numeric: tabular-nums; }
.gm2-collected-icon { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; }
.gm2-collected-empty { font-size: 11px; color: #6c5130; font-style: italic; }
.gm2-preview-banner { width: 100%; margin: 0; height: 34px; padding: 0 14px; border-radius: 6px; background: rgba(34, 102, 70, 0.16); border: 1px solid rgba(34, 102, 70, 0.34); color: #194f35; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gm2-preview-banner.is-playing { background: rgba(139, 104, 52, 0.14); border-color: rgba(139, 104, 52, 0.35); color: #463218; }
.gm2-card-inner { position: relative; display: block; width: 100%; height: 100%; border-radius: 8px; transform-style: preserve-3d; transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1); }
.gm2-card.is-hidden:hover:not(:disabled) .gm2-card-inner { transform: translateY(-2px); }
.gm2-card.is-face-up .gm2-card-inner { transform: rotateY(180deg); }
.gm2-face { position: absolute; inset: 0; border-radius: 8px; padding: 7%; box-sizing: border-box; backface-visibility: hidden; -webkit-backface-visibility: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; transition: border-color 0.2s ease, opacity 0.14s ease; }
.gm2-face-back { background: url('/assets/ui/wuxia-ui/homestead/herb-card-back.svg') center / 100% 100% no-repeat; color: #f4e6c6; transform: rotateY(0deg); z-index: 1; }
.gm2-face-front { background: url('/assets/ui/wuxia-ui/homestead/herb-card-plate.svg') center / 100% 100% no-repeat; color: #2f2214; transform: rotateY(180deg); z-index: 2; }
.gm2-card.is-face-up .gm2-face-back { opacity: 0; transition: opacity 0.12s ease 0.14s; }
.gm2-card.is-matched .gm2-face-front { box-shadow: inset 0 0 0 2px #3a9668; animation: gm2MatchGlow 0.56s cubic-bezier(0.22, 1, 0.36, 1); }
.gm2-card.is-matched .gm2-card-icon { animation: gm2MatchIconPop 0.38s cubic-bezier(0.22, 1, 0.36, 1) 0.14s both; }
.gm2-card.is-mismatch .gm2-face-front { box-shadow: inset 0 0 0 2px #c93b32; }
.gm2-card.is-mismatch { animation: gm2MismatchShake 0.38s ease; }
@keyframes gm2DealFromCenter { 0% { transform: translate3d(var(--stack-dx, 0px), calc(var(--stack-dy, 0px) + var(--stack-lift, 0px)), 0) scale(0.86); } 100% { transform: translate3d(0, 0, 0) scale(1); } }
@keyframes gm2MatchGlow { 0% { opacity: 1; transform: rotateY(180deg) scale(0.97); } 45% { opacity: 1; transform: rotateY(180deg) scale(1.04); } 100% { opacity: 1; transform: rotateY(180deg) scale(1); } }
@keyframes gm2MatchIconPop { 0% { transform: scale(0.92); } 50% { transform: scale(1.1); } 100% { transform: scale(1); } }
@keyframes gm2MismatchShake { 0%, 100% { transform: translateX(0); } 22% { transform: translateX(-4px); } 48% { transform: translateX(4px); } 74% { transform: translateX(-2px); } }
@media (prefers-reduced-motion: reduce) { .gm2-card, .gm2-card-inner, .gm2-pair-fill { transition: none; animation: none; transition-delay: 0ms !important; } .gm2-card.is-mismatch, .gm2-card.is-matched .gm2-face-front, .gm2-card.is-matched .gm2-card-icon { animation: none; } }
:global(html[data-reduced-motion='true']) .gm2-card, :global(html[data-reduced-motion='true']) .gm2-card-inner, :global(html[data-reduced-motion='true']) .gm2-pair-fill { transition: none; animation: none; transition-delay: 0ms !important; }
:global(html[data-reduced-motion='true']) .gm2-card.is-mismatch, :global(html[data-reduced-motion='true']) .gm2-card.is-matched .gm2-face-front, :global(html[data-reduced-motion='true']) .gm2-card.is-matched .gm2-card-icon { animation: none; }
.gm2-card-icon { width: 82%; height: 82%; object-fit: contain; background: transparent; border: 0; flex-shrink: 0; }
.gm2-card-back { font-family: var(--hk-font-display); font-size: 22px; color: #e2c178; }
.gm2-result { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.gm2-result-copy { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: 12.5px; color: #3d2c19; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
