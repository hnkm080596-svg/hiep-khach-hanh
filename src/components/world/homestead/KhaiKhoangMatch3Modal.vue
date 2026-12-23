<script setup lang="ts">
// Khai Khoang 6x6 Match-3 modal with verified ore icons, Canvas 2D shatter/blast FX,
// smooth gravity cascade, click/swipe controls, grade milestone bar, and pentatonic SFX.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaPanel from '@/components/common/WuxiaPanel.vue'
import {
  createKhaiKhoangMatch3Session,
  KHAI_KHOANG_COLS,
  KHAI_KHOANG_GRADE_GOOD_SCORE,
  KHAI_KHOANG_GRADE_PERFECT_SCORE,
  type KhaiKhoangCascadeStep,
  type KhaiKhoangGrade,
  type KhaiKhoangSnapshot,
  type KhaiKhoangTileKind,
} from '@/core/homestead/KhaiKhoangMatch3Engine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { KhaiKhoangAudioController } from './khaiKhoangAudio'
import { KHAI_KHOANG_TILE_VISUALS, KhaiKhoangFxController } from './khaiKhoangCanvasFx'

const EMPTY_NUM_SET: ReadonlySet<number> = new Set()
const SWIPE_THRESHOLD_PX = 20
const GOOD_MARKER_PCT = ((KHAI_KHOANG_GRADE_GOOD_SCORE / KHAI_KHOANG_GRADE_PERFECT_SCORE) * 100).toFixed(2)
const SWAP_SLIDE_MS = 110
const SHATTER_MS = 190
const DROP_MS = 230
const RESHUFFLE_MS = 240
const INVALID_MS = 170

const props = withDefaults(
  defineProps<{
    readonly congTuongScore: number
    readonly randomFn?: () => number
  }>(),
  {
    randomFn: () => Math.random(),
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'complete',
    payload: {
      readonly grade: KhaiKhoangGrade
      readonly clearedByTile: Readonly<Record<string, number>>
      readonly veinBursts: number
      readonly coreDetonations: number
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const session = createKhaiKhoangMatch3Session({ random: props.randomFn })
const initialSnap = session.getSnapshot()
const authSnap = ref<KhaiKhoangSnapshot>(initialSnap)
const displayBoard = ref<readonly KhaiKhoangTileKind[]>([...initialSnap.board])
const displayScore = ref<number>(initialSnap.score)
const displayVeinBursts = ref<number>(initialSnap.veinBursts)
const displayCoreDetonations = ref<number>(initialSnap.coreDetonations)
const displayGrade = ref<KhaiKhoangGrade>(initialSnap.estimatedGrade)
const displayStatus = ref<KhaiKhoangSnapshot['status']>(initialSnap.status)

const selectedIndex = ref<number | null>(null)
const swapHintKey = ref<string | null>(null)
const invalidPair = ref<ReadonlySet<number>>(EMPTY_NUM_SET)
const clearingSet = ref<ReadonlySet<number>>(EMPTY_NUM_SET)
const swapOffsets = ref<Readonly<Record<number, { readonly x: number; readonly y: number }>>>({})
const fallOffsets = ref<Readonly<Record<number, number>>>({})
const boardShakeMode = ref<'none' | 'light' | 'vein' | 'core'>('none')
const boardReshuffling = ref<boolean>(false)
const isAnimating = ref<boolean>(false)

const boardRef = ref<HTMLElement | null>(null)
const fxCanvasRef = ref<HTMLCanvasElement | null>(null)
const audio = new KhaiKhoangAudioController()
let fxCtrl: KhaiKhoangFxController | null = null
let resizeObs: ResizeObserver | null = null
let openerEl: HTMLElement | null = null
const activeTimers: ReturnType<typeof setTimeout>[] = []
let animRunToken = 0
const nowMonotonicMs = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)
let suppressClickUntilMs = 0
let dragState: { startIdx: number; pointerId: number; startX: number; startY: number; triggered: boolean } | null = null

const isPlaying = computed(() => displayStatus.value === 'playing')
const canInteract = computed(() => authSnap.value.status === 'playing')
const progressRatio = computed(() => Math.max(0, Math.min(1, displayScore.value / KHAI_KHOANG_GRADE_PERFECT_SCORE)))
const progressFillStyle = computed(() => ({ transform: `scaleX(${progressRatio.value.toFixed(4)})` }))

function scheduleTimer(fn: () => void, ms: number): void {
  const id = setTimeout(() => {
    const pos = activeTimers.indexOf(id)
    if (pos >= 0) activeTimers.splice(pos, 1)
    fn()
  }, ms)
  activeTimers.push(id)
}

function clearAllTimers(): void {
  while (activeTimers.length > 0) {
    const id = activeTimers.pop()
    if (id !== undefined) clearTimeout(id)
  }
}

function syncDisplayToAuthoritative(): void {
  const snap = session.getSnapshot()
  authSnap.value = snap
  displayBoard.value = [...snap.board]
  displayScore.value = snap.score
  displayVeinBursts.value = snap.veinBursts
  displayCoreDetonations.value = snap.coreDetonations
  displayGrade.value = snap.estimatedGrade
  displayStatus.value = snap.status
  invalidPair.value = EMPTY_NUM_SET
  clearingSet.value = EMPTY_NUM_SET
  swapOffsets.value = {}
  fallOffsets.value = {}
  boardShakeMode.value = 'none'
  boardReshuffling.value = false
  isAnimating.value = false
}

function flushAnimationToAuthoritative(): void {
  if (!isAnimating.value && invalidPair.value.size === 0) return
  animRunToken += 1
  clearAllTimers()
  syncDisplayToAuthoritative()
}

function measureCellPitch(): number {
  const el = boardRef.value
  const w = el ? el.clientWidth : 0
  return w > 40 ? (w - 16) / KHAI_KHOANG_COLS : 64
}

function computeSwapOffsets(idxA: number, idxB: number): Readonly<Record<number, { readonly x: number; readonly y: number }>> {
  const pitch = measureCellPitch()
  const dx = ((idxB % KHAI_KHOANG_COLS) - (idxA % KHAI_KHOANG_COLS)) * pitch
  const dy = (Math.floor(idxB / KHAI_KHOANG_COLS) - Math.floor(idxA / KHAI_KHOANG_COLS)) * pitch
  return { [idxA]: { x: dx, y: dy }, [idxB]: { x: -dx, y: -dy } }
}

function isAdjacent(idxA: number, idxB: number): boolean {
  return (
    Math.abs(Math.floor(idxA / KHAI_KHOANG_COLS) - Math.floor(idxB / KHAI_KHOANG_COLS))
    + Math.abs((idxA % KHAI_KHOANG_COLS) - (idxB % KHAI_KHOANG_COLS))
  ) === 1
}

function triggerWaveFx(step: KhaiKhoangCascadeStep): void {
  clearingSet.value = new Set(step.matchedIndices)
  boardShakeMode.value = step.coreCenters.length > 0 ? 'core' : step.burstRows.length + step.burstCols.length > 0 ? 'vein' : 'light'
  fxCtrl?.emitWave(step, {
    veinBurstBanner: tr('homestead.miningMatch3.veinBurstBanner'),
    coreDetonationBanner: tr('homestead.miningMatch3.coreDetonationBanner'),
    comboBanner: tr('homestead.miningMatch3.comboBanner', { depth: step.depth }),
  })
  audio.playWaveShatter(step.depth, step.burstRows.length + step.burstCols.length > 0, step.coreCenters.length > 0)
  displayScore.value += step.scoreDelta
  displayVeinBursts.value += step.burstRows.length + step.burstCols.length
  displayCoreDetonations.value += step.coreCenters.length
}

function runCascadeStep(
  steps: readonly KhaiKhoangCascadeStep[], idx: number, reshuffled: boolean, token: number,
): void {
  if (token !== animRunToken) return
  if (idx >= steps.length) {
    finishCascadeSequence(reshuffled, token)
    return
  }
  const step = steps[idx]!
  displayBoard.value = [...step.boardBefore]
  swapOffsets.value = {}
  fallOffsets.value = {}
  triggerWaveFx(step)

  scheduleTimer(() => {
    if (token !== animRunToken) return
    clearingSet.value = EMPTY_NUM_SET
    boardShakeMode.value = 'none'
    const pitch = measureCellPitch()
    const nextFalls: Record<number, number> = {}
    for (let i = 0; i < step.fallRows.length; i += 1) {
      if (step.fallRows[i]! > 0) nextFalls[i] = -step.fallRows[i]! * pitch
    }
    displayBoard.value = [...step.boardAfter]
    fallOffsets.value = nextFalls
    scheduleTimer(() => {
      if (token !== animRunToken) return
      fallOffsets.value = {}
      runCascadeStep(steps, idx + 1, reshuffled, token)
    }, DROP_MS)
  }, SHATTER_MS)
}

function finishCascadeSequence(reshuffled: boolean, token: number): void {
  if (token !== animRunToken) return
  if (!reshuffled) {
    const finalGrade = session.getSnapshot().estimatedGrade
    const ended = session.getSnapshot().status === 'completed'
    syncDisplayToAuthoritative()
    if (ended) audio.playComplete(finalGrade)
    return
  }
  boardReshuffling.value = true
  swapHintKey.value = 'homestead.miningMatch3.reshuffledHint'
  fxCtrl?.emitReshuffleSweep()
  audio.playReshuffle()
  scheduleTimer(() => {
    if (token !== animRunToken) return
    const snap = session.getSnapshot()
    syncDisplayToAuthoritative()
    if (snap.status === 'completed') audio.playComplete(snap.estimatedGrade)
  }, RESHUFFLE_MS)
}

function attemptSwap(idxA: number, idxB: number): void {
  if (!canInteract.value || !isAdjacent(idxA, idxB)) return
  const res = session.swapTiles(idxA, idxB)
  selectedIndex.value = null
  const token = ++animRunToken
  const reduced = prefersReducedMotion()

  if (!res.ok) {
    swapHintKey.value = 'homestead.miningMatch3.noMatchHint'
    audio.playInvalidSwap()
    if (reduced) { syncDisplayToAuthoritative(); return }
    invalidPair.value = new Set([idxA, idxB])
    swapOffsets.value = computeSwapOffsets(idxA, idxB)
    isAnimating.value = true
    scheduleTimer(() => {
      if (token !== animRunToken) return
      invalidPair.value = EMPTY_NUM_SET
      swapOffsets.value = {}
      isAnimating.value = false
    }, INVALID_MS)
    return
  }

  authSnap.value = session.getSnapshot()
  if (reduced || res.steps.length === 0) {
    for (const s of res.steps) triggerWaveFx(s)
    if (res.reshuffled) {
      swapHintKey.value = 'homestead.miningMatch3.reshuffledHint'
      fxCtrl?.emitReshuffleSweep()
      audio.playReshuffle()
    }
    syncDisplayToAuthoritative()
    if (authSnap.value.status === 'completed') audio.playComplete(authSnap.value.estimatedGrade)
    return
  }

  isAnimating.value = true
  swapOffsets.value = computeSwapOffsets(idxA, idxB)
  scheduleTimer(() => runCascadeStep(res.steps, 0, res.reshuffled, token), SWAP_SLIDE_MS)
}

function handleTileClick(idx: number): void {
  if (nowMonotonicMs() < suppressClickUntilMs) return
  if (!canInteract.value) return
  flushAnimationToAuthoritative()
  swapHintKey.value = null
  const sel = selectedIndex.value
  if (sel === null) { selectedIndex.value = idx; audio.playSelect(); return }
  if (sel === idx) { selectedIndex.value = null; return }
  if (!isAdjacent(sel, idx)) { selectedIndex.value = idx; audio.playSelect(); return }
  attemptSwap(sel, idx)
}

function handleTilePointerDown(idx: number, event: PointerEvent): void {
  if (!canInteract.value) return
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return
  flushAnimationToAuthoritative()
  dragState = { startIdx: idx, pointerId: event.pointerId ?? 0, startX: event.clientX, startY: event.clientY, triggered: false }
}

function handleBoardPointerMove(event: PointerEvent): void {
  if (!dragState || dragState.triggered || (event.pointerId ?? 0) !== dragState.pointerId) return
  const dx = event.clientX - dragState.startX
  const dy = event.clientY - dragState.startY
  if (Math.hypot(dx, dy) < SWIPE_THRESHOLD_PX) return
  dragState.triggered = true
  suppressClickUntilMs = nowMonotonicMs() + 260
  const start = dragState.startIdx
  const dc = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : -1) : 0
  const dr = Math.abs(dx) >= Math.abs(dy) ? 0 : (dy > 0 ? 1 : -1)
  const nr = Math.floor(start / KHAI_KHOANG_COLS) + dr
  const nc = (start % KHAI_KHOANG_COLS) + dc
  if (nr >= 0 && nr < KHAI_KHOANG_COLS && nc >= 0 && nc < KHAI_KHOANG_COLS) {
    swapHintKey.value = null
    attemptSwap(start, nr * KHAI_KHOANG_COLS + nc)
  }
}

function clearDragState(): void { dragState = null }

function tileInlineStyle(idx: number): Record<string, string> | undefined {
  const sw = swapOffsets.value[idx]
  if (sw) return { '--swap-x': `${sw.x.toFixed(1)}px`, '--swap-y': `${sw.y.toFixed(1)}px` }
  const fy = fallOffsets.value[idx]
  if (fy !== undefined) return { '--fall-y': `${fy.toFixed(1)}px` }
  return undefined
}

function handleCancel(): void {
  flushAnimationToAuthoritative()
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  flushAnimationToAuthoritative()
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'completed' || !outcome.grade) return
  emit('complete', {
    grade: outcome.grade,
    clearedByTile: outcome.clearedByTile,
    veinBursts: outcome.veinBursts,
    coreDetonations: outcome.coreDetonations,
  })
}

function handleDismissOrClaim(): void {
  if (authSnap.value.status === 'completed') {
    handleClaim()
    return
  }
  handleCancel()
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' && event.code !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  handleDismissOrClaim()
}

onMounted(() => {
  if (typeof document !== 'undefined') openerEl = document.activeElement as HTMLElement | null
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleWindowKeydown, { capture: true })
  if (fxCanvasRef.value) fxCtrl = new KhaiKhoangFxController(fxCanvasRef.value)
  if (typeof ResizeObserver !== 'undefined' && boardRef.value) {
    resizeObs = new ResizeObserver(() => {
      if (boardRef.value) fxCtrl?.resize(boardRef.value.clientWidth, boardRef.value.clientHeight)
    })
    resizeObs.observe(boardRef.value)
  }
})

onBeforeUnmount(() => {
  animRunToken += 1
  clearAllTimers()
  resizeObs?.disconnect()
  fxCtrl?.dispose()
  audio.dispose()
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <div
    class="mm3-backdrop"
    role="dialog"
    aria-modal="true"
    aria-labelledby="mm3-modal-title"
    data-testid="mining-match3-modal"
    @click.self="isPlaying && handleCancel()"
  >
    <WuxiaPanel variant="paper" class="mm3-panel" title-id="mm3-modal-title">
      <template #header>
        <div class="mm3-head">
          <h2 id="mm3-modal-title" class="wx-panel__title mm3-title">{{ tr('homestead.miningMatch3.modalTitle') }}</h2>
          <span class="mm3-tier-chip">{{ tr('homestead.miningMatch3.congTuongReadout', { score: Math.floor(congTuongScore) }) }}</span>
        </div>
      </template>

      <template #actions>
        <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-mining-match3-cancel" @click="handleDismissOrClaim">
          {{ isPlaying ? tr('homestead.miningMatch3.cancelBtn') : tr('common.close') }}
        </WuxiaActionButton>
      </template>

      <div class="mm3-body">
        <div class="mm3-metrics">
          <span data-testid="mining-moves-left">{{ tr('homestead.miningMatch3.movesLeft', { count: authSnap.movesRemaining }) }}</span>
          <span data-testid="mining-score">{{ tr('homestead.miningMatch3.scoreStat', { score: displayScore }) }}</span>
          <span>{{ tr('homestead.miningMatch3.burstsStat', { bursts: displayVeinBursts, cores: displayCoreDetonations }) }}</span>
          <span class="mm3-grade-chip" data-testid="mining-match3-grade">{{ tr(`homestead.minigame.grades.${displayGrade}`) }}</span>
        </div>

        <div class="mm3-progress-wrap" data-testid="mining-grade-progress">
          <div class="mm3-progress-track">
            <div class="mm3-progress-fill" :class="`is-${displayGrade}`" :style="progressFillStyle" />
            <span class="mm3-progress-tick" :style="{ left: `${GOOD_MARKER_PCT}%` }" />
          </div>
          <div class="mm3-progress-labels">
            <span :class="{ 'is-reached': displayScore >= KHAI_KHOANG_GRADE_GOOD_SCORE }" :style="{ left: `${GOOD_MARKER_PCT}%` }">
              {{ tr('homestead.miningMatch3.progressGood', { score: KHAI_KHOANG_GRADE_GOOD_SCORE }) }}
            </span>
            <span class="is-end" :class="{ 'is-reached': displayScore >= KHAI_KHOANG_GRADE_PERFECT_SCORE }">
              {{ tr('homestead.miningMatch3.progressPerfect', { score: KHAI_KHOANG_GRADE_PERFECT_SCORE }) }}
            </span>
          </div>
        </div>

        <p v-if="swapHintKey" class="mm3-hint">{{ tr(swapHintKey) }}</p>
        <p v-else class="mm3-hint">{{ tr('homestead.miningMatch3.instructions') }}</p>

        <div class="mm3-board-wrap">
          <div
            class="mm3-board-frame"
            :class="[`is-shake-${boardShakeMode}`, { 'is-reshuffling': boardReshuffling }]"
          >
            <div
              ref="boardRef"
              class="mm3-board"
              data-testid="mining-match3-board"
              @pointermove="handleBoardPointerMove"
              @pointerup="clearDragState"
              @pointercancel="clearDragState"
              @pointerleave="clearDragState"
            >
              <button
                v-for="(kind, idx) in displayBoard"
                :key="idx"
                type="button"
                class="mm3-tile"
                :class="[
                  `is-kind-${kind}`,
                  {
                    'is-selected': selectedIndex === idx,
                    'is-clearing': clearingSet.has(idx),
                    'is-swapping': Boolean(swapOffsets[idx]) && !invalidPair.has(idx),
                    'is-invalid': invalidPair.has(idx),
                    'is-falling': fallOffsets[idx] !== undefined,
                  },
                ]"
                :style="tileInlineStyle(idx)"
                :disabled="!canInteract"
                :data-testid="`mining-tile-${idx}`"
                :data-tile-kind="kind"
                :aria-label="tr(`homestead.miningMatch3.tiles.${kind}`)"
                @pointerdown="handleTilePointerDown(idx, $event)"
                @click="handleTileClick(idx)"
              >
                <img class="mm3-tile-icon" :src="KHAI_KHOANG_TILE_VISUALS[kind].iconUrl" alt="" draggable="false" />
              </button>
              <canvas ref="fxCanvasRef" class="mm3-fx-canvas" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div v-if="!isPlaying" class="mm3-result" data-testid="mining-match3-result">
          <div class="mm3-result-copy">
            <strong>{{ tr('homestead.miningMatch3.completedTitle') }}</strong>
            <span>{{ tr('homestead.miningMatch3.completedDesc', { score: displayScore, grade: tr(`homestead.minigame.grades.${displayGrade}`) }) }}</span>
          </div>
          <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-mining-match3-claim" @click="handleClaim">
            {{ tr('homestead.miningMatch3.claimBtn') }}
          </WuxiaActionButton>
        </div>
      </div>
    </WuxiaPanel>
  </div>
</template>

<style scoped>
.mm3-backdrop { position: fixed; inset: 0; z-index: 64; display: flex; align-items: center; justify-content: center; background: rgba(10, 8, 6, 0.82); pointer-events: auto; }
.mm3-panel { width: min(740px, 92%); height: 90%; max-height: 92%; display: flex; flex-direction: column; }
.mm3-panel.wx-panel :deep(.wx-panel__head) { min-height: 40px; align-items: center; padding-bottom: 8px; margin-bottom: 6px; }
.mm3-panel.wx-panel :deep(.wx-panel__line) { bottom: 0; }
.mm3-panel .mm3-head .wx-panel__title.mm3-title { margin: 0; font-size: 24px; line-height: 28px; }
.mm3-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mm3-tier-chip, .mm3-grade-chip { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.52); background: rgba(235, 222, 192, 0.85); color: #463218; }
.mm3-body { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.mm3-metrics { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 700; color: #463218; padding: 6px 10px; border-radius: 6px; background: rgba(235, 224, 199, 0.78); }
.mm3-progress-wrap { flex-shrink: 0; position: relative; padding: 0 2px 15px; }
.mm3-progress-track { position: relative; height: 7px; border-radius: 999px; overflow: hidden; background: rgba(68, 52, 32, 0.24); border: 1px solid rgba(139, 104, 52, 0.45); }
.mm3-progress-fill { width: 100%; height: 100%; transform-origin: left center; background: #9c7b38; transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease; }
.mm3-progress-fill.is-good { background: #2f9668; }
.mm3-progress-fill.is-perfect { background: #e0a62e; }
.mm3-progress-tick { position: absolute; top: 0; bottom: 0; width: 2px; background: rgba(255, 248, 224, 0.78); transform: translateX(-1px); }
.mm3-progress-labels { position: relative; height: 14px; font-size: 10px; font-weight: 700; color: #6c5130; }
.mm3-progress-labels span { position: absolute; top: 2px; transform: translateX(-50%); white-space: nowrap; }
.mm3-progress-labels span.is-end { left: 100%; transform: translateX(-100%); }
.mm3-progress-labels span.is-reached { color: #2d6f4e; }
.mm3-hint { flex-shrink: 0; margin: 0; font-size: 11.5px; color: #5b4324; }
.mm3-board-wrap { flex: 1 1 0; min-height: 0; width: 100%; display: flex; align-items: center; justify-content: center; }
.mm3-board-frame { height: 100%; max-height: 100%; max-width: 100%; aspect-ratio: 1; padding: 6px; border-radius: 10px; border: 2px solid #8a6a38; background: linear-gradient(155deg, #2d261e, #1a1511); box-shadow: inset 0 0 0 1px rgba(235, 206, 138, 0.34), 0 8px 20px rgba(8, 6, 4, 0.45); box-sizing: border-box; }
.mm3-board-frame.is-shake-light { animation: mm3ShakeLight 0.18s ease-out; }
.mm3-board-frame.is-shake-vein { animation: mm3ShakeVein 0.24s ease-out; }
.mm3-board-frame.is-shake-core { animation: mm3ShakeCore 0.30s ease-out; }
.mm3-board-frame.is-reshuffling { animation: mm3ReshufflePulse 0.24s ease-out; }
.mm3-board { position: relative; width: 100%; height: 100%; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-template-rows: repeat(6, minmax(0, 1fr)); gap: 5px; padding: 8px; border-radius: 7px; background: radial-gradient(circle at 50% 35%, #2b241d, #171310); border: 1px solid rgba(196, 158, 92, 0.42); box-sizing: border-box; touch-action: none; user-select: none; }
.mm3-fx-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4; }
.mm3-tile { position: relative; min-width: 0; min-height: 0; width: 100%; height: 100%; padding: 6%; border-radius: 7px; border: 1.5px solid rgba(255, 245, 220, 0.18); display: flex; align-items: center; justify-content: center; cursor: pointer; touch-action: none; transition: transform 0.13s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.14s ease, background-color 0.14s ease, opacity 0.14s ease; }
.mm3-tile:hover { transform: scale(1.04); border-color: rgba(255, 232, 165, 0.55); }
.mm3-tile.is-selected { border-color: #ffe885; box-shadow: inset 0 0 10px rgba(255, 232, 133, 0.55), 0 0 0 2px #ffe885; transform: scale(1.06); z-index: 2; }
.mm3-tile.is-swapping { transform: translate3d(var(--swap-x, 0px), var(--swap-y, 0px), 0); z-index: 2; }
.mm3-tile.is-invalid { border-color: #e05246; animation: mm3InvalidBounce 0.17s ease-in-out; z-index: 2; }
.mm3-tile.is-clearing { animation: mm3TileShatter 0.19s cubic-bezier(0.22, 1, 0.36, 1) forwards; pointer-events: none; }
.mm3-tile.is-falling { animation: mm3TileDrop 0.23s cubic-bezier(0.22, 1, 0.36, 1); }
.mm3-tile.is-kind-iron { background: radial-gradient(circle at 35% 30%, #4e5e70, #232c36); border-color: rgba(164, 194, 224, 0.42); }
.mm3-tile.is-kind-coal { background: radial-gradient(circle at 35% 30%, #4c3b32, #1b1614); border-color: rgba(232, 130, 62, 0.42); }
.mm3-tile.is-kind-jade { background: radial-gradient(circle at 35% 30%, #24684d, #0f3023); border-color: rgba(88, 214, 152, 0.44); }
.mm3-tile.is-kind-obsidian { background: radial-gradient(circle at 35% 30%, #47366d, #1e1633); border-color: rgba(176, 140, 240, 0.44); }
.mm3-tile.is-kind-crimson { background: radial-gradient(circle at 35% 30%, #7d2c25, #38110e); border-color: rgba(238, 102, 88, 0.46); }
.mm3-tile.is-kind-celestial { background: radial-gradient(circle at 35% 30%, #86601e, #3d2a0b); border-color: rgba(242, 200, 96, 0.54); }
.mm3-tile-icon { width: 84%; height: 84%; object-fit: contain; pointer-events: none; border-radius: 5px; background: rgba(12, 10, 8, 0.28); }
.mm3-result { flex-shrink: 0; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.5); background: rgba(242, 233, 211, 0.9); }
.mm3-result-copy { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #3d2c19; }
@keyframes mm3TileShatter { 0% { transform: scale(1); opacity: 1; } 38% { transform: scale(1.14); opacity: 0.95; } 100% { transform: scale(0.24); opacity: 0; } }
@keyframes mm3TileDrop { 0% { transform: translate3d(0, var(--fall-y, -48px), 0); } 80% { transform: translate3d(0, 3px, 0); } 100% { transform: translate3d(0, 0, 0); } }
@keyframes mm3InvalidBounce { 0%, 100% { transform: translate3d(0, 0, 0); } 45% { transform: translate3d(calc(var(--swap-x, 0px) * 0.42), calc(var(--swap-y, 0px) * 0.42), 0); } }
@keyframes mm3ShakeLight { 0%, 100% { transform: translate3d(0, 0, 0); } 30% { transform: translate3d(-2px, 1px, 0); } 65% { transform: translate3d(2px, -1px, 0); } }
@keyframes mm3ShakeVein { 0%, 100% { transform: translate3d(0, 0, 0); } 25% { transform: translate3d(-4px, 2px, 0); } 55% { transform: translate3d(4px, -2px, 0); } 80% { transform: translate3d(-2px, 1px, 0); } }
@keyframes mm3ShakeCore { 0%, 100% { transform: translate3d(0, 0, 0); } 20% { transform: translate3d(-6px, 3px, 0); } 45% { transform: translate3d(6px, -4px, 0); } 70% { transform: translate3d(-4px, 2px, 0); } }
@keyframes mm3ReshufflePulse { 0% { transform: scale(0.985); opacity: 0.85; } 100% { transform: scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .mm3-tile, .mm3-progress-fill, .mm3-board-frame { transition: none; animation: none; } }
:global(html[data-reduced-motion='true']) .mm3-tile, :global(html[data-reduced-motion='true']) .mm3-progress-fill, :global(html[data-reduced-motion='true']) .mm3-board-frame { transition: none; animation: none; }
</style>
