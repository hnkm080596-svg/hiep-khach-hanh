<script setup lang="ts">
// Khai Khoang 8x6 Match-3 modal (v3.7): single stone-plate tile bg + clean product art,
// Start -> 48 random staggered falling ores choreography, and Possible/Received right sidebar.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import {
  createKhaiKhoangMatch3Session,
  KHAI_KHOANG_BOARD_SIZE,
  KHAI_KHOANG_COLS,
  KHAI_KHOANG_GRADE_GOOD_SCORE,
  KHAI_KHOANG_GRADE_PERFECT_SCORE,
  KHAI_KHOANG_ROWS,
  KHAI_KHOANG_TILE_KINDS,
  resolveKhaiKhoangPoolCandidates,
  type KhaiKhoangCascadeStep,
  type KhaiKhoangGrade,
  type KhaiKhoangSnapshot,
  type KhaiKhoangTileKind,
} from '@/core/homestead/KhaiKhoangMatch3Engine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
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
const INTRO_DROP_TOTAL_MS = 460

const props = withDefaults(
  defineProps<{
    readonly congTuongScore: number
    readonly canStart?: boolean
    readonly quotaText?: string
    readonly lastRewards?: Readonly<Record<string, number>> | null
    readonly randomFn?: () => number
  }>(),
  {
    canStart: true,
    quotaText: '',
    lastRewards: null,
    randomFn: () => Math.random(),
  },
)
const lastRewardEntries = computed(() => Object.entries(props.lastRewards ?? {}).filter(([, q]) => q > 0))

const emit = defineEmits<{
  (e: 'close'): void
  (
    e: 'complete',
    payload: {
      readonly receipt: object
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

const introPhase = ref<'ready' | 'dropping' | 'active'>('ready')
const introDelaysMs: readonly number[] = Array.from(
  { length: KHAI_KHOANG_BOARD_SIZE },
  (_, idx) => ((idx * 53 + Math.floor(idx / KHAI_KHOANG_COLS) * 29) % 210),
)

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

const possibleMinerals = computed(() => resolveKhaiKhoangPoolCandidates(props.congTuongScore))
const isPlaying = computed(() => displayStatus.value === 'playing')
const canInteract = computed(() => introPhase.value === 'active' && authSnap.value.status === 'playing')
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

function handleStartPrep(): void {
  if (introPhase.value !== 'ready' || !props.canStart) return
  audio.playSelect()
  if (prefersReducedMotion()) {
    introPhase.value = 'active'
    return
  }
  introPhase.value = 'dropping'
  const token = ++animRunToken
  scheduleTimer(() => {
    if (token !== animRunToken) return
    introPhase.value = 'active'
  }, INTRO_DROP_TOTAL_MS)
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
  if (introPhase.value === 'dropping') introPhase.value = 'active'
  if (!isAnimating.value && invalidPair.value.size === 0) return
  animRunToken += 1
  clearAllTimers()
  syncDisplayToAuthoritative()
}

function measureCellPitch(): { readonly x: number; readonly y: number } {
  const el = boardRef.value
  const w = el ? el.clientWidth : 0
  const h = el ? el.clientHeight : 0
  return {
    x: w > 40 ? (w - 16) / KHAI_KHOANG_COLS : 72,
    y: h > 40 ? (h - 16) / KHAI_KHOANG_ROWS : 72,
  }
}

function computeSwapOffsets(idxA: number, idxB: number): Readonly<Record<number, { readonly x: number; readonly y: number }>> {
  const pitch = measureCellPitch()
  const dx = ((idxB % KHAI_KHOANG_COLS) - (idxA % KHAI_KHOANG_COLS)) * pitch.x
  const dy = (Math.floor(idxB / KHAI_KHOANG_COLS) - Math.floor(idxA / KHAI_KHOANG_COLS)) * pitch.y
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
    const pitchY = measureCellPitch().y
    const nextFalls: Record<number, number> = {}
    for (let i = 0; i < step.fallRows.length; i += 1) {
      if (step.fallRows[i]! > 0) nextFalls[i] = -step.fallRows[i]! * pitchY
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
    const snap = session.getSnapshot()
    syncDisplayToAuthoritative()
    if (snap.status === 'completed') audio.playComplete(snap.estimatedGrade)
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
  if (introPhase.value === 'dropping') flushAnimationToAuthoritative()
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
  if (introPhase.value === 'dropping') flushAnimationToAuthoritative()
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
  if (nr >= 0 && nr < KHAI_KHOANG_ROWS && nc >= 0 && nc < KHAI_KHOANG_COLS) {
    swapHintKey.value = null
    attemptSwap(start, nr * KHAI_KHOANG_COLS + nc)
  }
}

function clearDragState(): void { dragState = null }

function tileInlineStyle(idx: number): Record<string, string> | undefined {
  if (introPhase.value === 'dropping') {
    const row = Math.floor(idx / KHAI_KHOANG_COLS)
    return {
      '--intro-delay': `${introDelaysMs[idx] ?? 0}ms`,
      '--intro-fall-y': `${-(160 + row * 24)}px`,
    }
  }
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
    receipt: outcome,
    grade: outcome.grade,
    clearedByTile: outcome.clearedByTile,
    veinBursts: outcome.veinBursts,
    coreDetonations: outcome.coreDetonations,
  })
}

function handleDismissOrClaim(): void {
  if (authSnap.value.status === 'completed') { handleClaim(); return }
  handleCancel()
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if ((event.key === ' ' || event.key === 'Enter') && introPhase.value === 'ready') {
    event.preventDefault()
    handleStartPrep()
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
  <WuxiaMinigameShell
    variant="paper"
    backdrop-mode="seamless"
    layout="split"
    test-id="mining-match3-modal"
    title-id="mm3-modal-title"
    aria-labelledby="mm3-modal-title"
    @backdrop-click="isPlaying && handleCancel()"
  >
    <template #header>
      <div class="mm3-head">
        <h2 id="mm3-modal-title" class="mm3-title">{{ tr('homestead.miningMatch3.modalTitle') }}</h2>
        <span class="mm3-tier-chip">{{ quotaText || tr('homestead.miningMatch3.congTuongReadout', { score: Math.floor(congTuongScore) }) }}</span>
      </div>
    </template>

    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-mining-match3-cancel" @click="handleDismissOrClaim">
        {{ isPlaying ? tr('homestead.miningMatch3.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div class="mm3-board-wrap">
      <div
        ref="boardRef"
        class="mm3-board"
        :class="[`is-shake-${boardShakeMode}`, { 'is-reshuffling': boardReshuffling }]"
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
              'is-pre-drop': introPhase === 'ready',
              'is-intro-dropping': introPhase === 'dropping',
              'is-selected': selectedIndex === idx,
              'is-clearing': clearingSet.has(idx),
              'is-swapping': Boolean(swapOffsets[idx]) && !invalidPair.has(idx),
              'is-invalid': invalidPair.has(idx),
              'is-falling': fallOffsets[idx] !== undefined,
            },
          ]"
          :style="tileInlineStyle(idx)"
          :disabled="introPhase === 'ready' || authSnap.status !== 'playing'"
          :data-testid="`mining-tile-${idx}`"
          :data-tile-kind="kind"
          :aria-label="tr(`homestead.miningMatch3.tiles.${kind}`)"
          @pointerdown="handleTilePointerDown(idx, $event)"
          @click="handleTileClick(idx)"
        >
          <img class="mm3-tile-icon" :src="KHAI_KHOANG_TILE_VISUALS[kind].iconUrl" alt="" draggable="false" />
        </button>

        <div v-if="introPhase === 'ready'" class="mm3-start-overlay" data-testid="mining-start-overlay">
          <strong class="mm3-start-badge">{{ tr('homestead.miningMatch3.prepBadge') }}</strong>
          <WuxiaActionButton :filter-art="false" :gold="canStart" :disabled="!canStart" data-testid="btn-mining-match3-start" @click="handleStartPrep">
            {{ tr('homestead.miningMatch3.startBtn') }}
          </WuxiaActionButton>
          <span class="mm3-start-hint">{{ quotaText || tr('homestead.miningMatch3.prepHint') }}</span>
        </div>

        <canvas ref="fxCanvasRef" class="mm3-fx-canvas" aria-hidden="true" />
      </div>
    </div>

    <template #sidebar>
      <div class="mm3-sidebar">
        <div class="mm3-side-card">
          <div class="mm3-metrics">
            <div class="mm3-metric-top">
              <span class="mm3-moves-badge" data-testid="mining-moves-left">{{ tr('homestead.miningMatch3.movesLeft', { count: authSnap.movesRemaining }) }}</span>
              <span class="mm3-grade-chip" data-testid="mining-match3-grade">{{ tr(`homestead.minigame.grades.${displayGrade}`) }}</span>
            </div>
            <div class="mm3-metric-top">
              <span data-testid="mining-score">{{ tr('homestead.miningMatch3.scoreStat', { score: displayScore }) }}</span>
              <span>{{ tr('homestead.miningMatch3.burstsStat', { bursts: displayVeinBursts, cores: displayCoreDetonations }) }}</span>
            </div>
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
        </div>

        <div class="mm3-possible-card" data-testid="mining-possible-drops">
          <strong class="mm3-tally-title">{{ tr('homestead.miningMatch3.possibleDropsLabel') }}</strong>
          <div class="mm3-possible-row">
            <span
              v-for="item in possibleMinerals"
              :key="item.materialId"
              class="mm3-possible-pill"
              :class="`is-r-${item.rarity}`"
              :title="tr(`materials.${item.materialId}`)"
            >
              <img
                v-if="resolveItemIconUrlById(item.materialId)"
                :src="resolveItemIconUrlById(item.materialId)!"
                alt=""
                draggable="false"
                class="mm3-possible-icon"
              />
            </span>
          </div>
        </div>

        <div class="mm3-tally-card" data-testid="mining-ore-tally">
          <strong class="mm3-tally-title">{{ tr('homestead.miningMatch3.collectedLabel') }}</strong>
          <div v-if="introPhase === 'ready' && lastRewardEntries.length > 0" class="mm3-tally-grid" data-testid="mining-last-rewards">
            <div v-for="[matId, qty] in lastRewardEntries" :key="matId" class="mm3-tally-item">
              <img v-if="resolveItemIconUrlById(matId)" class="mm3-tally-icon" :src="resolveItemIconUrlById(matId)!" alt="" draggable="false" />
              <div class="mm3-tally-meta">
                <span>{{ tr(`materials.${matId}`) }}</span>
                <strong>&times;{{ qty }}</strong>
              </div>
            </div>
          </div>
          <div v-else class="mm3-tally-grid">
            <div v-for="kind in KHAI_KHOANG_TILE_KINDS" :key="kind" class="mm3-tally-item">
              <img class="mm3-tally-icon" :src="KHAI_KHOANG_TILE_VISUALS[kind].iconUrl" alt="" draggable="false" />
              <div class="mm3-tally-meta">
                <span>{{ tr(`homestead.miningMatch3.tiles.${kind}`) }}</span>
                <strong>&times;{{ authSnap.clearedByTile[kind] ?? 0 }}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <p v-if="isPlaying" class="mm3-hint" :class="{ 'is-alert': Boolean(swapHintKey) }">
        {{ swapHintKey ? tr(swapHintKey) : tr('homestead.miningMatch3.instructions') }}
      </p>
      <div v-else class="mm3-result" data-testid="mining-match3-result">
        <div class="mm3-result-copy">
          <strong>{{ tr('homestead.miningMatch3.completedTitle') }}</strong>
          <span>{{ tr('homestead.miningMatch3.completedDesc', { score: displayScore, grade: tr(`homestead.minigame.grades.${displayGrade}`) }) }}</span>
        </div>
        <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-mining-match3-claim" @click="handleClaim">
          {{ tr('homestead.miningMatch3.claimBtn') }}
        </WuxiaActionButton>
      </div>
    </template>
  </WuxiaMinigameShell>
</template>

<style scoped>
.mm3-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.mm3-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mm3-tier-chip, .mm3-grade-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.9); color: #463218; }
.mm3-grade-chip { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.mm3-sidebar { height: 100%; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
.mm3-side-card, .mm3-possible-card, .mm3-tally-card { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.45); background: rgba(242, 232, 209, 0.84); }
.mm3-tally-card { flex: 1 1 0; justify-content: space-between; min-height: 0; }
.mm3-tally-title { font-size: 11.5px; color: #463218; }
.mm3-possible-row { display: flex; flex-wrap: wrap; gap: 5px; }
.mm3-possible-pill { width: 28px; height: 28px; padding: 2px; border-radius: 5px; border: 1px solid rgba(139, 104, 52, 0.45); background: rgba(252, 246, 232, 0.9); display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.mm3-possible-pill.is-r-rare { border-color: #3a7ca5; }
.mm3-possible-pill.is-r-epic { border-color: #7b4fa3; }
.mm3-possible-pill.is-r-legendary { border-color: #c9831d; background: rgba(255, 243, 214, 0.95); }
.mm3-possible-icon { width: 100%; height: 100%; object-fit: contain; }
.mm3-tally-grid { flex: 1 1 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(3, minmax(0, 1fr)); gap: 6px; min-height: 0; }
.mm3-tally-item { display: flex; align-items: center; gap: 7px; padding: 4px 7px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.34); background: rgba(252, 246, 232, 0.88); }
.mm3-tally-icon { width: 26px; height: 26px; object-fit: contain; flex-shrink: 0; }
.mm3-tally-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; font-size: 11px; color: #463218; font-variant-numeric: tabular-nums; }
.mm3-tally-meta strong { font-size: 12.5px; color: #2b1d0d; }
.mm3-metrics { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 700; color: #463218; font-variant-numeric: tabular-nums; }
.mm3-metric-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.mm3-moves-badge { font-size: 13.5px; color: #2b1d0d; }
.mm3-progress-wrap { position: relative; padding: 0 2px 14px; }
.mm3-progress-track { position: relative; height: 8px; border-radius: 999px; overflow: hidden; background: rgba(68, 52, 32, 0.24); border: 1px solid rgba(139, 104, 52, 0.45); }
.mm3-progress-fill { width: 100%; height: 100%; transform-origin: left center; background: #9c7b38; transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), background-color 0.22s ease; }
.mm3-progress-fill.is-good { background: #2f9668; }
.mm3-progress-fill.is-perfect { background: #e0a62e; }
.mm3-progress-tick { position: absolute; top: 0; bottom: 0; width: 2px; background: rgba(255, 248, 224, 0.78); transform: translateX(-1px); }
.mm3-progress-labels { position: relative; height: 13px; font-size: 10px; font-weight: 700; color: #6c5130; }
.mm3-progress-labels span { position: absolute; top: 2px; transform: translateX(-50%); white-space: nowrap; }
.mm3-progress-labels span.is-end { left: 100%; transform: translateX(-100%); }
.mm3-progress-labels span.is-reached { color: #2d6f4e; }
.mm3-hint { width: 100%; margin: 0; font-size: 12px; font-weight: 600; line-height: 1.35; color: #4e3920; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.mm3-hint.is-alert { color: #8c271e; font-weight: 700; }
.mm3-board-wrap { flex: 1 1 0; min-height: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 6px; border-radius: 8px; background: radial-gradient(ellipse at 50% 45%, rgba(36, 28, 19, 0.94), rgba(18, 14, 10, 0.98)); border: 1px solid rgba(139, 104, 52, 0.45); box-sizing: border-box; overflow: hidden; }
/* Synchronized strictly with BOARD_PAD_PX = 8 and BOARD_GAP_PX = 5 in khaiKhoangCanvasFx.ts */
.mm3-board { position: relative; width: min(626px, 100%); max-height: 100%; aspect-ratio: 8 / 6; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); grid-template-rows: repeat(6, minmax(0, 1fr)); gap: 5px; padding: 8px; box-sizing: border-box; touch-action: none; user-select: none; }
.mm3-board.is-shake-light { animation: mm3ShakeLight 0.18s ease-out; }
.mm3-board.is-shake-vein { animation: mm3ShakeVein 0.24s ease-out; }
.mm3-board.is-shake-core { animation: mm3ShakeCore 0.30s ease-out; }
.mm3-board.is-reshuffling { animation: mm3ReshufflePulse 0.24s ease-out; }
.mm3-fx-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4; }
.mm3-tile { position: relative; min-width: 0; min-height: 0; width: 100%; height: 100%; padding: 7%; border-radius: 8px; border: 1px solid rgba(196, 158, 92, 0.28); background: url('/assets/ui/wuxia-ui/homestead/ore-stone-plate.svg') center / 100% 100% no-repeat; display: flex; align-items: center; justify-content: center; cursor: pointer; touch-action: none; transition: transform 0.13s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.14s ease, opacity 0.14s ease; }
.mm3-tile.is-pre-drop { opacity: 0; transform: translate3d(0, -180px, 0); pointer-events: none; }
.mm3-tile.is-intro-dropping { animation: mm3IntroDrop 0.25s cubic-bezier(0.22, 1, 0.36, 1) var(--intro-delay, 0ms) both; }
.mm3-tile:hover:not(:disabled) { transform: scale(1.04); border-color: rgba(255, 232, 165, 0.62); }
.mm3-tile.is-selected { border-color: #ffe885; box-shadow: 0 0 0 2px #ffe885; transform: scale(1.06); z-index: 2; }
.mm3-tile.is-swapping { transform: translate3d(var(--swap-x, 0px), var(--swap-y, 0px), 0); z-index: 2; }
.mm3-tile.is-invalid { border-color: #e05246; animation: mm3InvalidBounce 0.17s ease-in-out; z-index: 2; }
.mm3-tile.is-clearing { animation: mm3TileShatter 0.19s cubic-bezier(0.22, 1, 0.36, 1) forwards; pointer-events: none; }
.mm3-tile.is-falling { animation: mm3TileDrop 0.23s cubic-bezier(0.22, 1, 0.36, 1); }
.mm3-tile.is-kind-iron { border-color: rgba(164, 194, 224, 0.44); }
.mm3-tile.is-kind-coal { border-color: rgba(232, 130, 62, 0.44); }
.mm3-tile.is-kind-jade { border-color: rgba(88, 214, 152, 0.46); }
.mm3-tile.is-kind-obsidian { border-color: rgba(176, 140, 240, 0.46); }
.mm3-tile.is-kind-crimson { border-color: rgba(238, 102, 88, 0.48); }
.mm3-tile.is-kind-celestial { border-color: rgba(242, 200, 96, 0.58); }
.mm3-tile-icon { width: 84%; height: 84%; object-fit: contain; pointer-events: none; background: transparent; border: 0; }
.mm3-start-overlay { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: radial-gradient(circle at 50% 50%, rgba(28, 21, 14, 0.78), rgba(16, 12, 8, 0.88)); border-radius: 7px; }
.mm3-start-badge { font-family: var(--pc-font-title, 'UTM OngDoGia', var(--hk-font-display)); font-size: 24px; font-weight: 400; color: #f3dc97; }
.mm3-start-hint { font-size: 11.5px; color: #d8c6a2; }
.mm3-result { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.mm3-result-copy { display: flex; align-items: baseline; gap: 10px; min-width: 0; font-size: 12.5px; color: #3d2c19; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@keyframes mm3IntroDrop { 0% { opacity: 0; transform: translate3d(0, var(--intro-fall-y, -180px), 0); } 78% { opacity: 1; transform: translate3d(0, 4px, 0); } 100% { opacity: 1; transform: translate3d(0, 0, 0); } }
@keyframes mm3TileShatter { 0% { transform: scale(1); opacity: 1; } 38% { transform: scale(1.14); opacity: 0.95; } 100% { transform: scale(0.24); opacity: 0; } }
@keyframes mm3TileDrop { 0% { transform: translate3d(0, var(--fall-y, -48px), 0); } 80% { transform: translate3d(0, 3px, 0); } 100% { transform: translate3d(0, 0, 0); } }
@keyframes mm3InvalidBounce { 0%, 100% { transform: translate3d(0, 0, 0); } 45% { transform: translate3d(calc(var(--swap-x, 0px) * 0.42), calc(var(--swap-y, 0px) * 0.42), 0); } }
@keyframes mm3ShakeLight { 0%, 100% { transform: translate3d(0, 0, 0); } 30% { transform: translate3d(-2px, 1px, 0); } 65% { transform: translate3d(2px, -1px, 0); } }
@keyframes mm3ShakeVein { 0%, 100% { transform: translate3d(0, 0, 0); } 25% { transform: translate3d(-4px, 2px, 0); } 55% { transform: translate3d(4px, -2px, 0); } 80% { transform: translate3d(-2px, 1px, 0); } }
@keyframes mm3ShakeCore { 0%, 100% { transform: translate3d(0, 0, 0); } 20% { transform: translate3d(-6px, 3px, 0); } 45% { transform: translate3d(6px, -4px, 0); } 70% { transform: translate3d(-4px, 2px, 0); } }
@keyframes mm3ReshufflePulse { 0% { transform: scale(0.985); opacity: 0.85; } 100% { transform: scale(1); opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .mm3-tile, .mm3-progress-fill, .mm3-board { transition: none; animation: none; } }
:global(html[data-reduced-motion='true']) .mm3-tile, :global(html[data-reduced-motion='true']) .mm3-progress-fill, :global(html[data-reduced-motion='true']) .mm3-board { transition: none; animation: none; }
</style>
