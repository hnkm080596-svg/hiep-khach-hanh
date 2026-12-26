<script setup lang="ts">
// Overworld 3D Woodcutting inside unified WuxiaMinigameShell 960x620 cutoutStage (v3.8):
// "Chem Trung 3 Van Mo An Hien": 3 un-numbered randomly angled breathing wood-grain lines over the 642x492 3D trunk window.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaMinigameShell from '@/components/common/WuxiaMinigameShell.vue'
import { playKyNgoUiSfx } from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import {
  computeGrainVisibilityAlpha,
  createWorldWoodcutSession,
  WORLD_WOODCUT_MAX_YIELD,
  WORLD_WOODCUT_MIN_YIELD,
  WORLD_WOODCUT_STAGE_HEIGHT,
  WORLD_WOODCUT_STAGE_WIDTH,
  type WorldWoodcutGrade,
  type WorldWoodcutGrainLine,
  type WorldWoodcutSession,
  type WorldWoodcutSnapshot,
} from '@/core/homestead/WorldWoodcutEngine'
import type { Ws3dOverworldWoodcutVisualState } from '@/game/ws3d/Ws3dChoppableTreeController'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'
import { isHomesteadWorldAudioMuted } from './homesteadAudioPrefs'

interface WoodcutFxChip {
  x: number
  y: number
  vx: number
  vy: number
  lifeMs: number
  maxLifeMs: number
  gold: boolean
}

const props = withDefaults(
  defineProps<{
    readonly treeId: string
    readonly treeCoreX: number
    readonly treeCoreY: number
    readonly autoStart?: boolean
    readonly canChopNext?: boolean
    readonly lastChoppedQty?: number | null
    readonly sessionCollectedQty?: number
    readonly randomFn?: () => number
  }>(),
  {
    autoStart: false,
    canChopNext: false,
    lastChoppedQty: null,
    sessionCollectedQty: 0,
    randomFn: () => Math.random(),
  },
)

const emit = defineEmits<{
  (e: 'cancel'): void
  (e: 'complete', payload: { readonly receipt?: object; readonly treeId: string; readonly grade: WorldWoodcutGrade }): void
  (e: 'chopNext'): void
  (e: 'close'): void
  (e: 'visualUpdate', state: Ws3dOverworldWoodcutVisualState | null): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const goThoIconUrl = computed(() => resolveItemIconUrlById('go_tho'))
const stageEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
let session: WorldWoodcutSession = createWorldWoodcutSession(props.treeId, {
  random: props.randomFn,
  autoStart: props.autoStart,
})
const snap = ref<WorldWoodcutSnapshot>(session.getSnapshot())
const missFlash = ref(false)
let rafId: number | null = null
let lastFrameMs: number | null = null
let completionEmitted = false
let missTimer: ReturnType<typeof setTimeout> | null = null
let activeSlash: { pointerId: number; startX: number; startY: number; curX: number; curY: number } | null = null
const fxChips: WoodcutFxChip[] = []

const isLive = computed(() => snap.value.status === 'chopping')
const remainingSec = computed(() => Math.max(0, Math.ceil(snap.value.remainingMs / 1000)))
const progressFillStyle = computed(() => ({ transform: `scaleX(${snap.value.progress01.toFixed(4)})` }))

function stopLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = null
  lastFrameMs = null
}

function pushVisualState(current: WorldWoodcutSnapshot): void {
  emit('visualUpdate', {
    active: current.status !== 'cancelled',
    treeId: current.treeId,
    treeCoreX: props.treeCoreX,
    treeCoreY: props.treeCoreY,
    progress01: current.progress01,
    strikesCompleted: current.strikesCompleted,
    totalStrikes: current.totalStrikes,
  })
}

function spawnChips(cx: number, cy: number, angleRad: number, gold: boolean): void {
  const count = gold ? 12 : 7
  for (let i = 0; i < count; i += 1) {
    const spread = angleRad + (i % 2 === 0 ? 1.25 : -1.25) + ((i * 0.37) % 0.7 - 0.35)
    const speed = (gold ? 110 : 75) + (i % 4) * 28
    fxChips.push({
      x: cx + Math.cos(angleRad) * ((i - count * 0.5) * 8),
      y: cy + Math.sin(angleRad) * ((i - count * 0.5) * 8),
      vx: Math.cos(spread) * speed,
      vy: Math.sin(spread) * speed - (gold ? 35 : 15),
      lifeMs: 0,
      maxLifeMs: gold ? 380 : 240,
      gold,
    })
  }
}
function drawGrainLine(ctx: CanvasRenderingContext2D, g: WorldWoodcutGrainLine, elapsedMs: number): void {
  const alpha = computeGrainVisibilityAlpha(g, elapsedMs)
  const half = g.lengthPx * 0.5
  const dx = Math.cos(g.angleRad) * half
  const dy = Math.sin(g.angleRad) * half
  const x0 = g.centerX - dx
  const y0 = g.centerY - dy
  const x1 = g.centerX + dx
  const y1 = g.centerY + dy
  ctx.save()
  ctx.lineCap = 'round'
  if (g.cleaved) {
    ctx.strokeStyle = 'rgba(110, 232, 166, 0.86)'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x1, y1)
    ctx.stroke()
    ctx.restore()
    return
  }
  ctx.strokeStyle = `rgba(218, 170, 78, ${(alpha * 0.34).toFixed(3)})`
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
  ctx.strokeStyle = `rgba(255, 240, 198, ${alpha.toFixed(3)})`
  ctx.lineWidth = 2.6
  ctx.setLineDash([16, 7, 9, 6])
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
  ctx.restore()
}

function renderOverlayCanvas(dtMs: number): void {
  const cvs = canvasEl.value
  if (!cvs || typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return
  const ctx = cvs.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, WORLD_WOODCUT_STAGE_WIDTH, WORLD_WOODCUT_STAGE_HEIGHT)
  if (snap.value.status === 'chopping' || snap.value.status === 'completed') {
    for (const g of snap.value.grains) drawGrainLine(ctx, g, snap.value.elapsedMs)
  }
  if (activeSlash && snap.value.status === 'chopping') {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.strokeStyle = 'rgba(255, 236, 178, 0.92)'
    ctx.lineWidth = 3.5
    ctx.beginPath()
    ctx.moveTo(activeSlash.startX, activeSlash.startY)
    ctx.lineTo(activeSlash.curX, activeSlash.curY)
    ctx.stroke()
    ctx.restore()
  }
  for (let i = fxChips.length - 1; i >= 0; i -= 1) {
    const p = fxChips[i]!
    p.lifeMs += dtMs
    if (p.lifeMs >= p.maxLifeMs) { fxChips.splice(i, 1); continue }
    const dt = dtMs / 1000
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.vy += 320 * dt
    const a = Math.max(0, 1 - p.lifeMs / p.maxLifeMs)
    ctx.fillStyle = p.gold ? `rgba(246, 206, 114, ${a.toFixed(2)})` : `rgba(196, 198, 204, ${a.toFixed(2)})`
    ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5)
  }
}
function stepFrame(timestamp: number): void {
  if (snap.value.status !== 'chopping' && fxChips.length === 0) { stopLoop(); return }
  if (lastFrameMs === null) lastFrameMs = timestamp
  const dt = Math.max(0, Math.min(80, timestamp - lastFrameMs))
  lastFrameMs = timestamp
  if (snap.value.status === 'chopping') {
    const { snapshot: next } = session.step(dt)
    snap.value = next
    if (next.status === 'failed') {
      activeSlash = null
      playKyNgoUiSfx('ui_error_seal', isHomesteadWorldAudioMuted())
    }
  }
  renderOverlayCanvas(dt)
  if (snap.value.status !== 'chopping' && fxChips.length === 0) { stopLoop(); return }
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startLoop(): void {
  if (rafId !== null) return
  lastFrameMs = typeof performance !== 'undefined' ? performance.now() : 0
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(stepFrame)
}

function startChopping(): void {
  if (snap.value.status === 'failed') {
    session = createWorldWoodcutSession(props.treeId, { random: props.randomFn, autoStart: true })
  } else if (snap.value.status === 'ready') {
    session.start()
  } else {
    return
  }
  completionEmitted = false
  activeSlash = null
  snap.value = session.getSnapshot()
  pushVisualState(snap.value)
  renderOverlayCanvas(0)
  startLoop()
}

function toStagePoint(event: PointerEvent): { readonly x: number; readonly y: number } {
  const el = stageEl.value
  const rect = el ? el.getBoundingClientRect() : null
  if (!rect || rect.width <= 1 || rect.height <= 1) return { x: event.offsetX || 0, y: event.offsetY || 0 }
  return {
    x: ((event.clientX - rect.left) / rect.width) * WORLD_WOODCUT_STAGE_WIDTH,
    y: ((event.clientY - rect.top) / rect.height) * WORLD_WOODCUT_STAGE_HEIGHT,
  }
}

function handlePointerDown(event: PointerEvent): void {
  if (snap.value.status !== 'chopping') return
  if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return
  const pt = toStagePoint(event)
  activeSlash = { pointerId: event.pointerId ?? 0, startX: pt.x, startY: pt.y, curX: pt.x, curY: pt.y }
  try { stageEl.value?.setPointerCapture?.(event.pointerId) } catch { /* jsdom */ }
}

function handlePointerMove(event: PointerEvent): void {
  if (!activeSlash || (event.pointerId ?? 0) !== activeSlash.pointerId) return
  const pt = toStagePoint(event)
  activeSlash.curX = pt.x
  activeSlash.curY = pt.y
  renderOverlayCanvas(0)
}
function finishSlash(event: PointerEvent): void {
  if (!activeSlash || (event.pointerId ?? 0) !== activeSlash.pointerId) return
  const pt = toStagePoint(event)
  const slash = { startX: activeSlash.startX, startY: activeSlash.startY, endX: pt.x, endY: pt.y }
  activeSlash = null
  const dragLen = Math.hypot(slash.endX - slash.startX, slash.endY - slash.startY)
  if (snap.value.status !== 'chopping' || dragLen < 24) { renderOverlayCanvas(0); return }
  const res = session.slash(slash)
  snap.value = session.getSnapshot()
  if (res.hit && res.grainIndex !== null) {
    const g = snap.value.grains[res.grainIndex]!
    spawnChips(g.centerX, g.centerY, g.angleRad, true)
    playKyNgoUiSfx('bmse_collectwood01', isHomesteadWorldAudioMuted())
    pushVisualState(snap.value)
    startLoop()
    if (res.newlyCompleted && !completionEmitted) {
      completionEmitted = true
      emit('complete', { receipt: res.receipt, treeId: snap.value.treeId, grade: snap.value.estimatedGrade })
    }
    return
  }
  spawnChips((slash.startX + slash.endX) * 0.5, (slash.startY + slash.endY) * 0.5, Math.atan2(slash.endY - slash.startY, slash.endX - slash.startX), false)
  playKyNgoUiSfx('ui_error_seal', isHomesteadWorldAudioMuted())
  missFlash.value = true
  if (missTimer) clearTimeout(missTimer)
  missTimer = setTimeout(() => { missTimer = null; missFlash.value = false }, 260)
  startLoop()
}

function handleCancelOrClose(): void {
  stopLoop()
  activeSlash = null
  if (missTimer) { clearTimeout(missTimer); missTimer = null }
  const wasActive = snap.value.status === 'ready' || snap.value.status === 'chopping'
  session.cancel()
  emit('visualUpdate', null)
  if (wasActive) emit('cancel')
  else emit('close')
}

watch(
  () => props.treeId,
  (nextId) => {
    stopLoop()
    activeSlash = null
    fxChips.length = 0
    completionEmitted = false
    session = createWorldWoodcutSession(nextId, { random: props.randomFn, autoStart: props.autoStart })
    snap.value = session.getSnapshot()
    pushVisualState(snap.value)
    renderOverlayCanvas(0)
    if (props.autoStart) startLoop()
  },
)

function handleKeyDown(event: KeyboardEvent): void {
  if ((event.code === 'Space' || event.key === 'Enter') && (snap.value.status === 'ready' || snap.value.status === 'failed')) {
    event.preventDefault()
    startChopping()
    return
  }
  if (event.code !== 'Escape' && event.key !== 'Escape') return
  event.preventDefault()
  event.stopImmediatePropagation()
  handleCancelOrClose()
}

onMounted(() => {
  pushVisualState(snap.value)
  renderOverlayCanvas(0)
  if (snap.value.status === 'chopping') startLoop()
  if (typeof window !== 'undefined') window.addEventListener('keydown', handleKeyDown, { capture: true })
})

onBeforeUnmount(() => {
  stopLoop()
  if (missTimer) { clearTimeout(missTimer); missTimer = null }
  emit('visualUpdate', null)
  if (typeof window !== 'undefined') window.removeEventListener('keydown', handleKeyDown, { capture: true })
})
</script>

<template>
  <WuxiaMinigameShell
    variant="paper"
    backdrop-mode="seamless"
    layout="split"
    :cutout-stage="true"
    test-id="overworld-woodcut-hud"
    title-id="wc-modal-title"
    aria-labelledby="wc-modal-title"
    @backdrop-click="isLive && handleCancelOrClose()"
  >
    <template #header>
      <div class="wc-head">
        <h2 id="wc-modal-title" class="wc-title">{{ tr('homestead.woodcut.title') }}</h2>
        <span class="wc-chip">{{ tr('homestead.woodcut.costChip') }}</span>
      </div>
    </template>

    <template #actions>
      <WuxiaActionButton :filter-art="false" :gold="false" data-testid="btn-woodcut-cancel" @click="handleCancelOrClose">
        {{ isLive ? tr('homestead.woodcut.cancelBtn') : tr('common.close') }}
      </WuxiaActionButton>
    </template>

    <div
      ref="stageEl"
      class="wc-cutout-stage"
      :class="{ 'is-miss': missFlash, 'is-chopping': isLive }"
      data-testid="woodcut-camera-stage"
      @pointerdown.prevent="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="finishSlash"
      @pointercancel="finishSlash"
    >
      <canvas
        ref="canvasEl"
        class="wc-grain-canvas"
        :width="WORLD_WOODCUT_STAGE_WIDTH"
        :height="WORLD_WOODCUT_STAGE_HEIGHT"
        data-testid="woodcut-grain-canvas"
        aria-hidden="true"
      />
    </div>
    <template #sidebar>
      <div class="wc-sidebar" data-testid="woodcut-right-hud">
        <div class="wc-side-card">
          <div class="wc-metric-row">
            <span class="wc-timer" :class="{ 'is-urgent': isLive && remainingSec <= 5 }" data-testid="woodcut-timer">{{ remainingSec }}s</span>
            <span class="wc-grade-chip" data-testid="woodcut-grade">{{ tr(`homestead.minigame.grades.${snap.estimatedGrade}`) }}</span>
          </div>
          <div class="wc-metric-row">
            <span data-testid="woodcut-strikes-stat">{{ tr('homestead.woodcut.grainsStat', { done: snap.strikesCompleted, total: snap.totalStrikes }) }}</span>
            <span>{{ tr('homestead.woodcut.mistakesStat', { count: snap.mistakes }) }}</span>
          </div>
          <div class="wc-progress-track" aria-hidden="true">
            <div class="wc-progress-fill" :style="progressFillStyle" />
          </div>
        </div>

        <div class="wc-side-card" data-testid="woodcut-possible-drops">
          <strong class="wc-side-label">{{ tr('homestead.woodcut.possibleLabel') }}</strong>
          <div class="wc-item-pill" data-testid="woodcut-possible-go_tho">
            <img v-if="goThoIconUrl" :src="goThoIconUrl" alt="" draggable="false" />
            <span>{{ tr('materials.go_tho') }} ({{ WORLD_WOODCUT_MIN_YIELD }}-{{ WORLD_WOODCUT_MAX_YIELD }})</span>
          </div>
        </div>

        <div class="wc-side-card wc-side-card--grow" data-testid="woodcut-collected-drops">
          <strong class="wc-side-label">{{ tr('homestead.woodcut.collectedLabel') }}</strong>
          <div v-if="sessionCollectedQty > 0" class="wc-item-pill is-gain" data-testid="woodcut-collected-go_tho">
            <img v-if="goThoIconUrl" :src="goThoIconUrl" alt="" draggable="false" />
            <strong>{{ tr('materials.go_tho') }} x{{ sessionCollectedQty }}</strong>
          </div>
          <span v-else class="wc-empty-note">{{ tr('homestead.woodcut.collectedEmpty') }}</span>
        </div>
      </div>
    </template>
    <template #footer>
      <div v-if="snap.status === 'ready'" class="wc-footer-row" data-testid="woodcut-ready-footer">
        <span class="wc-hint">{{ tr('homestead.woodcut.readyHint') }}</span>
        <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-woodcut-start" @click="startChopping">
          {{ tr('homestead.woodcut.startBtn') }}
        </WuxiaActionButton>
      </div>
      <div v-else-if="isLive" class="wc-footer-row">
        <span class="wc-hint">{{ tr('homestead.woodcut.slashHint') }}</span>
      </div>
      <div v-else class="wc-footer-row" data-testid="woodcut-result-footer">
        <div class="wc-result-copy">
          <strong>{{ snap.status === 'completed' ? tr('homestead.woodcut.completedTitle') : tr('homestead.woodcut.failedTitle') }}</strong>
          <span v-if="snap.status === 'completed' && lastChoppedQty">+{{ lastChoppedQty }} {{ tr('materials.go_tho') }}</span>
          <span v-else>{{ tr('homestead.woodcut.zeroLossNote') }}</span>
        </div>
        <WuxiaActionButton v-if="snap.status === 'completed' && canChopNext" :filter-art="false" :gold="true" data-testid="btn-woodcut-next" @click="emit('chopNext')">
          {{ tr('homestead.woodcut.chopNextBtn') }}
        </WuxiaActionButton>
        <WuxiaActionButton v-else-if="snap.status === 'failed'" :filter-art="false" :gold="true" data-testid="btn-woodcut-retry" @click="startChopping">
          {{ tr('homestead.woodcut.retryBtn') }}
        </WuxiaActionButton>
      </div>
    </template>
  </WuxiaMinigameShell>
</template>
<style scoped>
.wc-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.wc-title { margin: 0; font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display)); font-weight: 400; font-size: 28px; line-height: 1.1; color: #302519; }
.wc-chip, .wc-grade-chip { font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; border: 1px solid rgba(139, 104, 52, 0.55); background: rgba(235, 222, 192, 0.92); color: #463218; }
.wc-grade-chip { background: linear-gradient(180deg, #f3dc97, #d6a84a); color: #362208; border-color: #9c7224; }
.wc-cutout-stage { position: relative; flex: 1 1 0; width: 100%; height: 100%; min-height: 0; border-radius: 8px; border: 1px solid rgba(214, 168, 74, 0.55); box-shadow: inset 0 0 24px rgba(10, 8, 5, 0.36); user-select: none; touch-action: none; overflow: hidden; }
.wc-cutout-stage.is-chopping { cursor: crosshair; }
.wc-cutout-stage.is-miss { border-color: #c93b32; }
.wc-grain-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; pointer-events: none; }
.wc-sidebar { height: 100%; display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.wc-side-card { padding: 10px 12px; border-radius: 7px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(242, 232, 209, 0.86); display: flex; flex-direction: column; gap: 7px; }
.wc-side-card--grow { flex: 1 1 0; min-height: 0; }
.wc-side-label { font-size: 11.5px; color: #463218; }
.wc-metric-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11.5px; font-weight: 700; color: #463218; font-variant-numeric: tabular-nums; }
.wc-timer { font-family: var(--hk-font-display); font-size: 22px; font-weight: 700; line-height: 1; color: #2f2214; }
.wc-timer.is-urgent { color: #a82c22; }
.wc-progress-track { height: 8px; border-radius: 999px; overflow: hidden; background: rgba(68, 52, 32, 0.22); border: 1px solid rgba(139, 104, 52, 0.42); }
.wc-progress-fill { width: 100%; height: 100%; transform-origin: left center; background: linear-gradient(90deg, #2d8a5e, #d6a84a); transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1); }
.wc-item-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 6px; border: 1px solid rgba(139, 104, 52, 0.44); background: rgba(252, 246, 232, 0.92); font-size: 12px; color: #3d2c19; width: fit-content; }
.wc-item-pill.is-gain { border-color: rgba(58, 150, 104, 0.45); background: rgba(232, 246, 238, 0.9); color: #194d35; }
.wc-item-pill img { width: 22px; height: 22px; object-fit: contain; }
.wc-empty-note { font-size: 11px; color: #6c5130; font-style: italic; }
.wc-footer-row { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.wc-hint { font-size: 12.5px; font-weight: 600; color: #463218; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wc-result-copy { display: flex; align-items: baseline; gap: 8px; min-width: 0; font-size: 12.5px; color: #3d2c19; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
