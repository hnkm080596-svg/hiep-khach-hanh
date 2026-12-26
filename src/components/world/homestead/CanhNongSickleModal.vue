<script setup lang="ts">
// Canh Nong 6x5 One-Stroke Hamiltonian Path modal ("Nhat But Dien Canh", v3.8):
// Preserves WuxiaMinigameShell 960x620 obsidian split UI + soil plate + wave-sprout intro,
// upgrading gameplay to a genuine win/lose 1-stroke puzzle around mossy stone boulders.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import {
  arePlotsOrthogonalAdjacent,
  CANH_NONG_COLS,
  CANH_NONG_ROWS,
  createCanhNongSickleSession,
  resolveCanhNongPlotSpecs,
  resolveCanhNongPossibleDrops,
  type CanhNongGrade,
  type CanhNongPlotKind,
  type CanhNongPoolId,
  type CanhNongSickleSession,
  type CanhNongSnapshot,
} from '@/core/homestead/CanhNongSickleEngine'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import { isHomesteadWorldAudioMuted } from './homesteadAudioPrefs'

const ROCK_ICON_URL = '/assets/ui/wuxia-ui/homestead/farm-rock-block.svg'
const SPROUT_INTRO_MS = 440

const props = withDefaults(
  defineProps<{
    readonly poolId: CanhNongPoolId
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

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'selectPool', poolId: CanhNongPoolId): void
  (
    e: 'complete',
    payload: {
      readonly receipt: object
      readonly poolId: CanhNongPoolId
      readonly grade: CanhNongGrade
      readonly harvestedByMaterial: Readonly<Record<string, number>>
      readonly hoanhTaoBursts: number
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

let session: CanhNongSickleSession = createCanhNongSickleSession({
  poolId: props.poolId,
  masteryScore: props.masteryScore,
  random: props.randomFn,
})
const snap = ref<CanhNongSnapshot>(session.getSnapshot())
const introPhase = ref<'ready' | 'sprouting' | 'active'>('ready')
const isDragging = ref(false)
let sproutTimer: ReturnType<typeof setTimeout> | null = null
let rafId: number | null = null
let lastFrameMs: number | null = null
let openerEl: HTMLElement | null = null
const isPlaying = computed(() => snap.value.status === 'playing')
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const pathSet = computed(() => new Set<number>(snap.value.path))
const headIndex = computed(() => snap.value.path[snap.value.path.length - 1] ?? snap.value.startIndex)
const prevIndex = computed(() => (snap.value.path.length >= 2 ? snap.value.path[snap.value.path.length - 2]! : -1))
const progressRatio = computed(() =>
  Math.max(0, Math.min(1, snap.value.path.length / Math.max(1, snap.value.totalCropCells))),
)
const progressFillStyle = computed(() => ({ transform: `scaleX(${progressRatio.value.toFixed(4)})` }))
const possibleDrops = computed(() => resolveCanhNongPossibleDrops(props.poolId, props.masteryScore))
const lastRewardEntries = computed(() => Object.entries(props.lastRewards ?? {}).filter(([, q]) => q > 0))
const iconMap = computed(() => {
  const m = new Map<string, string>([['stone', ROCK_ICON_URL]])
  for (const s of resolveCanhNongPlotSpecs(props.poolId, props.masteryScore)) m.set(s.plotKind, s.iconPath)
  return m
})
const collectedEntries = computed(() =>
  Object.entries(snap.value.harvestedByMaterial)
    .filter(([, qty]) => qty > 0)
    .map(([matId, qty]) => ({ matId, qty, iconUrl: resolveItemIconUrlById(matId) })),
)
const pathPointsSvg = computed(() =>
  snap.value.path
    .map((idx) => {
      const x = ((idx % CANH_NONG_COLS) + 0.5) * (100 / CANH_NONG_COLS)
      const y = (Math.floor(idx / CANH_NONG_COLS) + 0.5) * (100 / CANH_NONG_ROWS)
      return `${x.toFixed(2)},${y.toFixed(2)}`
    })
    .join(' '),
)
function isNextSelectable(idx: number, kind: CanhNongPlotKind): boolean {
  if (introPhase.value !== 'active' || !isPlaying.value || snap.value.isDeadEnd) return false
  return kind !== 'stone' && !pathSet.value.has(idx) && arePlotsOrthogonalAdjacent(headIndex.value, idx)
}

function plotIconUrl(kind: CanhNongPlotKind): string {
  return iconMap.value.get(kind) ?? ROCK_ICON_URL
}

function plotInlineStyle(idx: number): Record<string, string> | undefined {
  if (introPhase.value !== 'sprouting') return undefined
  const delay = (Math.floor(idx / CANH_NONG_COLS) + (idx % CANH_NONG_COLS)) * 26
  return { '--sprout-delay': `${delay}ms` }
}

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function stepFrame(ts: number): void {
  if (introPhase.value !== 'active' || !isPlaying.value) { stopLoop(); return }
  if (lastFrameMs === null) lastFrameMs = ts
  const dt = Math.max(0, Math.min(80, ts - lastFrameMs))
  lastFrameMs = ts
  const next = session.stepTime(dt)
  snap.value = next
  if (next.status === 'lost') {
    isDragging.value = false
    playKyNgoUiSfx('ui_error_seal', isHomesteadWorldAudioMuted())
    stopLoop()
    return
  }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startActiveLoop(): void {
  introPhase.value = 'active'
  lastFrameMs = null
  if (rafId === null && typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function handleStartSprout(): void {
  if (introPhase.value !== 'ready' || !props.canStart) return
  if (prefersReducedMotion()) { startActiveLoop(); return }
  introPhase.value = 'sprouting'
  sproutTimer = setTimeout(() => { sproutTimer = null; startActiveLoop() }, SPROUT_INTRO_MS)
}
function applyStepTo(idx: number): void {
  if (introPhase.value === 'sprouting') { if (sproutTimer) { clearTimeout(sproutTimer); sproutTimer = null } startActiveLoop() }
  if (introPhase.value !== 'active' || !isPlaying.value) return
  const res = session.stepTo(idx)
  if (!res.ok) return
  snap.value = session.getSnapshot()
  const muted = isHomesteadWorldAudioMuted()
  if (res.status === 'completed') {
    isDragging.value = false
    stopLoop()
    playKyNgoUiSfx('ui_coin_pouch', muted)
  } else if (res.status === 'lost' || res.deadEnd) {
    isDragging.value = false
    playKyNgoUiSfx('ui_error_seal', muted)
    if (res.status === 'lost') stopLoop()
  } else {
    playKyNgoUiSfx('bmse_collectherb01', muted)
  }
}

function handlePlotPointerDown(idx: number, event: PointerEvent): void {
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return
  if (introPhase.value !== 'active' && introPhase.value !== 'sprouting') return
  isDragging.value = true
  if (idx !== headIndex.value) applyStepTo(idx)
}

function handlePlotPointerEnter(idx: number): void {
  if (!isDragging.value) return
  if (idx === headIndex.value) return
  applyStepTo(idx)
}

function stopDrag(): void {
  isDragging.value = false
}

function handleResetPath(): void {
  if (session.resetPath()) {
    isDragging.value = false
    snap.value = session.getSnapshot()
    playKyNgoUiSfx('bmse_collectcloth01', isHomesteadWorldAudioMuted())
  }
}
function handleRetryNewBoard(): void {
  if (!props.canStart) return
  stopLoop()
  isDragging.value = false
  session = createCanhNongSickleSession({
    poolId: props.poolId,
    masteryScore: props.masteryScore,
    random: props.randomFn,
  })
  snap.value = session.getSnapshot()
  startActiveLoop()
}

function handleCancel(): void {
  stopLoop()
  if (sproutTimer) { clearTimeout(sproutTimer); sproutTimer = null }
  session.cancel()
  emit('close')
}

function handleClaim(): void {
  const outcome = session.toOutcome()
  if (!outcome || outcome.status !== 'completed' || !outcome.grade) return
  emit('complete', {
    receipt: outcome,
    poolId: outcome.poolId,
    grade: outcome.grade,
    harvestedByMaterial: outcome.harvestedByMaterial,
    hoanhTaoBursts: outcome.hoanhTaoBursts,
  })
}

function handleDismissOrClaim(): void {
  if (snap.value.status === 'completed') { handleClaim(); return }
  handleCancel()
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if ((event.key === ' ' || event.key === 'Enter') && introPhase.value === 'ready') {
    event.preventDefault()
    handleStartSprout()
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
  if (sproutTimer) { clearTimeout(sproutTimer); sproutTimer = null }
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleWindowKeydown, { capture: true })
  if (openerEl && typeof openerEl.focus === 'function' && openerEl.isConnected) openerEl.focus()
})
</script>

<template>
  <WuxiaMinigameShell
    variant="obsidian"
    backdrop-mode="seamless"
    layout="split"
    test-id="farm-sickle-modal"
    title-id="fm-modal-title"
    aria-labelledby="fm-modal-title"
    @backdrop-click="isPlaying && handleCancel()"
  >
    <template #header>
      <div class="fm-head">
        <h2 id="fm-modal-title" class="fm-title">{{ tr('homestead.farmSickle.modalTitle') }}</h2>
        <span class="fm-chip">{{ quotaText || tr(`homestead.farmSickle.pools.${snap.poolId}.title`) }}</span>
      </div>
    </template>

    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-farm-sickle-cancel" @click="handleDismissOrClaim">
        {{ isPlaying && introPhase === 'active' ? tr('homestead.farmSickle.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div class="fm-board-stage" @pointerup="stopDrag" @pointercancel="stopDrag" @pointerleave="stopDrag">
      <div class="fm-board" :class="{ 'is-dead-end': snap.isDeadEnd }" data-testid="farm-sickle-board">
        <svg v-if="introPhase === 'active' && snap.path.length > 1" class="fm-stroke-svg" viewBox="0 0 100 100" preserveAspectRatio="none" data-testid="farm-one-stroke-svg" aria-hidden="true">
          <polyline class="fm-stroke-line" :points="pathPointsSvg" />
        </svg>
        <button
          v-for="(kind, idx) in snap.board"
          :key="idx"
          type="button"
          class="fm-plot"
          :class="{
            'is-pre-sprout': introPhase === 'ready',
            'is-sprouting': introPhase === 'sprouting',
            'is-stone': kind === 'stone',
            'is-visited': introPhase === 'active' && pathSet.has(idx),
            'is-start': introPhase === 'active' && idx === snap.startIndex,
            'is-head': introPhase === 'active' && idx === headIndex,
            'is-valid-next': isNextSelectable(idx, kind),
            'is-prev': introPhase === 'active' && !snap.isDeadEnd && idx === prevIndex,
          }"
          :style="plotInlineStyle(idx)"
          :disabled="introPhase === 'ready' || !isPlaying || kind === 'stone'"
          :data-testid="`farm-plot-${idx}`"
          :data-plot-kind="kind"
          @pointerdown.prevent="handlePlotPointerDown(idx, $event)"
          @pointerenter="handlePlotPointerEnter(idx)"
          @click="applyStepTo(idx)"
        >
          <img class="fm-plot-icon" :src="plotIconUrl(kind)" alt="" draggable="false" />
        </button>

        <div v-if="introPhase === 'ready'" class="fm-start-overlay" data-testid="farm-start-overlay">
          <WuxiaActionButton :filter-art="false" :gold="canStart" :disabled="!canStart" data-testid="btn-farm-sickle-start" @click="handleStartSprout">
            {{ tr('homestead.farmSickle.startBtn') }}
          </WuxiaActionButton>
          <span class="fm-start-hint">{{ quotaText || tr('homestead.farmSickle.prepHint') }}</span>
        </div>
      </div>
    </div>
    <template #sidebar>
      <div class="fm-sidebar">
        <div v-if="allowPoolSwitch && introPhase === 'ready'" class="fm-pool-switch" data-testid="farm-pool-switch">
          <button type="button" class="fm-pool-tab" :class="{ 'is-active': snap.poolId === 'wine_grain' }" data-testid="btn-farm-pool-wine_grain" @click="emit('selectPool', 'wine_grain')">
            {{ tr('homestead.farmSickle.pools.wine_grain.title') }}
          </button>
          <button type="button" class="fm-pool-tab" :class="{ 'is-active': snap.poolId === 'silk' }" data-testid="btn-farm-pool-silk" @click="emit('selectPool', 'silk')">
            {{ tr('homestead.farmSickle.pools.silk.title') }}
          </button>
        </div>

        <div class="fm-side-card">
          <div class="fm-metric-row">
            <span class="fm-timer" :class="{ 'is-urgent': remainingSec <= 8 }" data-testid="farm-timer">{{ remainingSec }}s</span>
            <span class="fm-grade-chip" data-testid="farm-sickle-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          </div>
          <div class="fm-metric-row">
            <span data-testid="farm-progress-stat">{{ tr('homestead.farmSickle.oneStrokeStat', { done: snap.path.length, total: snap.totalCropCells }) }}</span>
            <span data-testid="farm-resets-left">{{ tr('homestead.farmSickle.resetsLeft', { count: snap.resetsRemaining }) }}</span>
          </div>
          <div class="fm-progress-track" data-testid="farm-grade-progress">
            <div class="fm-progress-fill" :style="progressFillStyle" />
          </div>
        </div>
        <div class="fm-side-card" data-testid="farm-possible-drops">
          <strong class="fm-side-label">{{ tr('homestead.farmSickle.possibleDropsLabel') }}</strong>
          <div class="fm-possible-row">
            <span v-for="item in possibleDrops" :key="item.materialId" class="fm-possible-pill" :class="`is-r-${item.rarity}`" :title="tr(item.nameKey)">
              <img :src="item.iconPath" alt="" draggable="false" />
            </span>
          </div>
        </div>

        <div class="fm-side-card fm-side-card--grow" data-testid="farm-collected-tally">
          <strong class="fm-side-label">{{ tr('homestead.farmSickle.collectedLabel') }}</strong>
          <div v-if="introPhase === 'ready' && lastRewardEntries.length > 0" class="fm-collected-grid" data-testid="farm-last-rewards">
            <div v-for="[matId, qty] in lastRewardEntries" :key="matId" class="fm-collected-item">
              <img v-if="resolveItemIconUrlById(matId)" :src="resolveItemIconUrlById(matId)!" alt="" draggable="false" />
              <strong>&times;{{ qty }}</strong>
            </div>
          </div>
          <div v-else-if="collectedEntries.length > 0" class="fm-collected-grid">
            <div v-for="entry in collectedEntries" :key="entry.matId" class="fm-collected-item">
              <img v-if="entry.iconUrl" :src="entry.iconUrl" alt="" draggable="false" />
              <strong>&times;{{ entry.qty }}</strong>
            </div>
          </div>
          <span v-else class="fm-empty-note">{{ tr('homestead.farmSickle.collectedEmpty') }}</span>
        </div>
      </div>
    </template>
    <template #footer>
      <div v-if="isPlaying" class="fm-footer-row">
        <span class="fm-hint" :class="{ 'is-alert': snap.isDeadEnd }">
          {{ snap.isDeadEnd ? tr('homestead.farmSickle.deadEndHint') : tr('homestead.farmSickle.oneStrokeHint') }}
        </span>
        <WuxiaActionButton
          v-if="introPhase === 'active'"
          :filter-art="false"
          :gold="snap.isDeadEnd"
          :disabled="snap.resetsRemaining <= 0 || snap.path.length <= 1"
          data-testid="btn-farm-reset-path"
          @click="handleResetPath"
        >
          {{ tr('homestead.farmSickle.resetPathBtn', { count: snap.resetsRemaining }) }}
        </WuxiaActionButton>
      </div>
      <div v-else class="fm-footer-row" data-testid="farm-sickle-result">
        <div class="fm-result-copy">
          <strong>{{ snap.status === 'completed' ? tr('homestead.farmSickle.completedTitle') : tr('homestead.farmSickle.lostTitle') }}</strong>
          <span>
            {{
              snap.status === 'completed'
                ? tr('homestead.farmSickle.oneStrokeWonDesc', { grade: tr(`homestead.minigame.grades.${snap.estimatedGrade}`) })
                : tr('homestead.farmSickle.lostZeroCostDesc')
            }}
          </span>
        </div>
        <WuxiaActionButton v-if="snap.status === 'completed'" :filter-art="false" :gold="true" data-testid="btn-farm-sickle-claim" @click="handleClaim">
          {{ tr('homestead.farmSickle.claimBtn') }}
        </WuxiaActionButton>
        <div v-else class="fm-loss-actions">
          <WuxiaActionButton :filter-art="false" :gold="canStart" :disabled="!canStart" data-testid="btn-farm-sickle-retry" @click="handleRetryNewBoard">
            {{ tr('homestead.farmSickle.retryBtn') }}
          </WuxiaActionButton>
          <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-farm-sickle-close" @click="handleCancel">
            {{ tr('common.close') }}
          </WuxiaActionButton>
        </div>
      </div>
    </template>
  </WuxiaMinigameShell>
</template>
<style scoped>
.fm-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.fm-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #f3e4c3; }
.fm-chip, .fm-grade-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(214, 168, 74, 0.48); background: rgba(34, 27, 19, 0.9); color: #ebd7ae; }
.fm-grade-chip { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #2b1a06; border-color: #9c7224; }
.fm-board-stage { flex: 1 1 0; min-height: 0; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; padding: 10px 14px; border-radius: 8px; border: 1px solid rgba(196, 152, 74, 0.36); background: radial-gradient(ellipse at 50% 45%, rgba(36, 27, 17, 0.96), rgba(16, 12, 8, 0.98)); box-sizing: border-box; overflow: hidden; user-select: none; touch-action: none; }
.fm-board { position: relative; width: min(564px, 100%); max-height: 100%; aspect-ratio: 6 / 5; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-template-rows: repeat(5, minmax(0, 1fr)); gap: 8px; box-sizing: border-box; }
.fm-board.is-dead-end { animation: fmDeadShake 0.32s ease; }
.fm-stroke-svg { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 3; pointer-events: none; }
.fm-stroke-line { fill: none; stroke: #f2cf78; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.fm-plot { position: relative; width: 100%; height: 100%; padding: 10%; border: 0; border-radius: 8px; background: url('/assets/ui/wuxia-ui/homestead/farm-soil-plate.svg') center / 100% 100% no-repeat; display: flex; align-items: center; justify-content: center; cursor: pointer; box-sizing: border-box; transition: transform 0.16s ease, opacity 0.16s ease; z-index: 1; }
.fm-plot.is-pre-sprout .fm-plot-icon { opacity: 0; transform: scale(0.4); }
.fm-plot.is-sprouting .fm-plot-icon { animation: fmSproutPop 0.3s cubic-bezier(0.22, 1, 0.36, 1) var(--sprout-delay, 0ms) both; }
.fm-plot.is-stone { cursor: not-allowed; opacity: 0.92; }
.fm-plot.is-visited { box-shadow: inset 0 0 0 2px rgba(102, 206, 146, 0.85); }
.fm-plot.is-visited .fm-plot-icon { opacity: 0.32; transform: scale(0.84); }
.fm-plot.is-start { box-shadow: inset 0 0 0 2.5px #d6a84a; }
.fm-plot.is-head { box-shadow: inset 0 0 0 3px #ffe28a; transform: scale(1.04); z-index: 2; }
.fm-plot.is-head .fm-plot-icon { opacity: 0.92; transform: scale(0.98); }
.fm-plot.is-valid-next { box-shadow: inset 0 0 0 2px rgba(242, 207, 120, 0.62); }
.fm-plot-icon { width: 82%; height: 82%; object-fit: contain; pointer-events: none; transition: transform 0.16s ease, opacity 0.16s ease; }
.fm-start-overlay { position: absolute; inset: 0; z-index: 5; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; background: rgba(14, 11, 8, 0.42); border-radius: 8px; }
.fm-start-hint { font-size: 11.5px; font-weight: 600; padding: 3px 12px; border-radius: 999px; background: rgba(18, 14, 9, 0.88); color: #ebd9b4; }
.fm-sidebar { height: 100%; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.fm-pool-switch { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.fm-pool-tab { height: 32px; border-radius: 6px; border: 1px solid rgba(196, 152, 74, 0.42); background: rgba(28, 22, 16, 0.88); color: #d8c39a; font-size: 12px; font-weight: 700; cursor: pointer; transition: background 0.16s ease, border-color 0.16s ease; }
.fm-pool-tab.is-active { background: linear-gradient(180deg, #f3dc97, #d6a84a); border-color: #9c7224; color: #2b1a06; }
.fm-side-card { padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(196, 152, 74, 0.36); background: rgba(28, 22, 16, 0.88); display: flex; flex-direction: column; gap: 7px; }
.fm-side-card--grow { flex: 1 1 0; min-height: 0; overflow: hidden; }
.fm-side-label { font-size: 11.5px; color: #ebd7ae; }
.fm-metric-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 11.5px; font-weight: 700; color: #e2cfa6; font-variant-numeric: tabular-nums; }
.fm-timer { font-family: var(--hk-font-display); font-size: 22px; font-weight: 700; line-height: 1; color: #f6e4bc; }
.fm-timer.is-urgent { color: #ef6a5a; }
.fm-progress-track { height: 8px; border-radius: 999px; overflow: hidden; background: rgba(255, 236, 196, 0.12); border: 1px solid rgba(196, 152, 74, 0.36); }
.fm-progress-fill { width: 100%; height: 100%; transform-origin: left center; background: linear-gradient(90deg, #3da872, #e5b95b); transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1); }
.fm-possible-row { display: flex; flex-wrap: wrap; gap: 6px; }
.fm-possible-pill { width: 28px; height: 28px; padding: 3px; border-radius: 5px; border: 1px solid rgba(196, 152, 74, 0.42); background: rgba(42, 33, 23, 0.94); display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; }
.fm-possible-pill.is-r-rare { border-color: #4f9fd1; }
.fm-possible-pill.is-r-epic { border-color: #a970db; }
.fm-possible-pill img, .fm-collected-item img { width: 100%; height: 100%; object-fit: contain; }
.fm-collected-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; overflow-y: auto; }
.fm-collected-item { height: 28px; padding: 2px 6px; border-radius: 5px; border: 1px solid rgba(76, 178, 122, 0.45); background: rgba(26, 52, 38, 0.85); display: flex; align-items: center; justify-content: center; gap: 4px; font-size: 11.5px; color: #b9f0cf; }
.fm-collected-item img { width: 20px; height: 20px; }
.fm-empty-note { font-size: 11px; color: #a7926d; font-style: italic; }
.fm-footer-row { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.fm-hint { font-size: 12.5px; font-weight: 600; color: #e2cfa6; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fm-hint.is-alert { color: #f47c6c; font-weight: 700; }
.fm-result-copy { display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12.5px; color: #ebd7ae; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fm-loss-actions { display: flex; gap: 8px; flex-shrink: 0; }
@keyframes fmSproutPop { 0% { opacity: 0; transform: scale(0.4); } 100% { opacity: 1; transform: scale(1); } }
@keyframes fmDeadShake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@media (prefers-reduced-motion: reduce) { .fm-plot, .fm-plot-icon, .fm-progress-fill, .fm-board { transition: none; animation: none; } }
:global(html[data-reduced-motion='true']) .fm-plot, :global(html[data-reduced-motion='true']) .fm-plot-icon, :global(html[data-reduced-motion='true']) .fm-progress-fill, :global(html[data-reduced-motion='true']) .fm-board { transition: none; animation: none; }
</style>
