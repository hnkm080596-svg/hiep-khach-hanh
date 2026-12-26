<script setup lang="ts">
// Unified Wuxia transition curtain: "Trang Chu Hoa Diep" (Butterfly Dream) unified in-game transition,
// plus legacy burn-away & cloud-blossom modes retained for renderer compatibility.
// Root mounts strictly via v-if="active" so idle state has DOM count === 0 (required by E2E m8/m9/m10).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GridSheetSprite from '@/components/scenes/login/GridSheetSprite.vue'
import { LOGIN_ART } from '@/components/scenes/login/loginArt'
import { BURN_CANVAS_H, BURN_CANVAS_W, drawBurnAwayToCanvas, type BurnAwayPhase } from '@/ui/transitions/burnAwayCurtain'
import {
  BUTTERFLY_DREAM_H, BUTTERFLY_DREAM_W, computeButterflyDreamAudioOpenness,
  createButterflyOverlayDirtyState, drawButterflyOverlayToCanvas,
  evaluateButterflyDreamGpuSweep, isButterflyDreamOpaqueBlackBackdrop,
  type CapturedTransitionScene,
} from '@/ui/transitions/butterflyDreamTransition'
import {
  buildPetalSprites, createPetals, petalCountFor, renderStormFrame,
  type PetalSprites, type StormMode, type StormPetal,
} from '@/ui/transitions/peachBlossomStorm'
import { wuxiaSourceUrl } from '@/ui/wuxiaChrome'

export type CurtainVisualMode = 'butterfly-dream' | 'burn' | 'cloud-blossom'

const props = withDefaults(defineProps<{
  active: boolean
  mode: CurtainVisualMode
  phase: BurnAwayPhase
  phaseStartedAtMs: number
  phaseDurationMs: number
  transitionKey: number
  zoneName?: string
  subtitle?: string
  sourceScene?: CapturedTransitionScene | null
  destScene?: CapturedTransitionScene | null
}>(), { zoneName: '', subtitle: '', sourceScene: null, destScene: null })

const emit = defineEmits<{
  (e: 'audio-openness', openness01: number): void
  (e: 'gpu-sweep', sweep: ReturnType<typeof evaluateButterflyDreamGpuSweep>): void
}>()

const { t } = useI18n()
const titleCloudUrl = wuxiaSourceUrl('shared-title-cloud-v1')
const butterflyCanvasRef = ref<HTMLCanvasElement | null>(null)
const burnCanvasRef = ref<HTMLCanvasElement | null>(null)
const stormCanvasRef = ref<HTMLCanvasElement | null>(null)

const blackBackdrop = ref(false)
let rafId: number | null = null
let loopActive = false
const butterflyDirty = createButterflyOverlayDirtyState()
let simTimeSec = 0
let phaseElapsedMs = 0
let activePhaseTag: BurnAwayPhase = 'idle'
let lastSimClockMs: number | null = null
let lastEmittedOpenness = -1
let cachedPetals: StormPetal[] = []
let cachedStormKey = -1
let cachedSprites: PetalSprites | undefined
let spritesBuilt = false

const nowPerfMs = (): number => (typeof performance !== 'undefined' ? performance.now() : 0)

function mapPhaseToStormMode(phase: BurnAwayPhase): StormMode {
  if (phase === 'closing') return 'closing'
  if (phase === 'covered') return 'closed'
  return phase === 'opening' ? 'opening' : 'opened'
}

function ensurePetalSprites(): PetalSprites | undefined {
  if (spritesBuilt) return cachedSprites
  spritesBuilt = true
  if (typeof document === 'undefined') return undefined
  cachedSprites = buildPetalSprites((size) => {
    const off = document.createElement('canvas')
    off.width = size; off.height = size
    const ctx = off.getContext('2d')
    return ctx ? { image: off, ctx } : undefined
  })
  return cachedSprites
}

function emitAudioOpennessIfChanged(nextOpenness: number): void {
  if (Math.abs(nextOpenness - lastEmittedOpenness) > 0.004 || nextOpenness === 0 || nextOpenness === 1) {
    lastEmittedOpenness = nextOpenness
    emit('audio-openness', nextOpenness)
  }
}

function drawButterflyDreamToCanvas(nowMs: number): void {
  if (activePhaseTag !== props.phase) {
    activePhaseTag = props.phase
    phaseElapsedMs = 0
    lastSimClockMs = null
  }
  const dtMs = lastSimClockMs === null ? 0 : Math.min(50, Math.max(0, nowMs - lastSimClockMs))
  lastSimClockMs = nowMs
  phaseElapsedMs += dtMs
  simTimeSec += (dtMs > 0 ? dtMs : 16) * 0.001
  const progress01 = Math.min(1, phaseElapsedMs / Math.max(1, props.phaseDurationMs))
  emitAudioOpennessIfChanged(computeButterflyDreamAudioOpenness(props.phase, progress01))
  blackBackdrop.value = isButterflyDreamOpaqueBlackBackdrop(props.phase, progress01)
  const srcNx = props.sourceScene?.heroNx ?? 0.5, srcNy = props.sourceScene?.heroNy ?? 0.54
  const dstNx = props.destScene?.heroNx ?? 0.5, dstNy = props.destScene?.heroNy ?? 0.54
  emit('gpu-sweep', evaluateButterflyDreamGpuSweep({ phase: props.phase, progress01, timeSec: simTimeSec, srcNx, srcNy, dstNx, dstNy }))
  const ctx = butterflyCanvasRef.value?.getContext('2d')
  if (ctx) drawButterflyOverlayToCanvas(ctx, butterflyDirty, { phase: props.phase, progress01, timeSec: simTimeSec, srcNx, srcNy, dstNx, dstNy })
}

function drawActiveCanvasFrame(): void {
  if (!props.active) return
  const now = nowPerfMs()
  if (props.mode === 'butterfly-dream') { drawButterflyDreamToCanvas(now); return }
  const progress01 = Math.min(1, Math.max(0, now - props.phaseStartedAtMs) / Math.max(1, props.phaseDurationMs))
  if (props.mode === 'burn') {
    const canvas = burnCanvasRef.value
    if (canvas) drawBurnAwayToCanvas(canvas, props.phase, progress01, now * 0.001, 3 + (props.transitionKey % 7))
    return
  }
  const canvas = stormCanvasRef.value
  if (!canvas) return
  const width = Math.max(320, canvas.clientWidth || window.innerWidth || 1280)
  const height = Math.max(180, canvas.clientHeight || window.innerHeight || 720)
  const dpr = 1
  const targetW = Math.round(width * dpr), targetH = Math.round(height * dpr)
  if (canvas.width !== targetW) canvas.width = targetW
  if (canvas.height !== targetH) canvas.height = targetH
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (cachedStormKey !== props.transitionKey || cachedPetals.length === 0) {
    cachedStormKey = props.transitionKey
    cachedPetals = createPetals(101 + props.transitionKey * 37, petalCountFor(width, height))
  }
  renderStormFrame(ctx, cachedPetals, mapPhaseToStormMode(props.phase), progress01, now, width, height, dpr, ensurePetalSprites())
}

function cancelRafOnly(): void {
  if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(rafId)
  }
  rafId = null
}

function stopLoop(): void {
  const wasActive = loopActive
  cancelRafOnly()
  loopActive = false
  lastSimClockMs = null
  phaseElapsedMs = 0
  activePhaseTag = 'idle'
  blackBackdrop.value = false
  butterflyDirty.hasDirty = false
  lastEmittedOpenness = -1
  if (wasActive) emit('gpu-sweep', null)
}

function startLoop(): void {
  cancelRafOnly()
  loopActive = true
  simTimeSec = 0
  phaseElapsedMs = 0
  activePhaseTag = props.phase
  lastSimClockMs = null
  butterflyDirty.hasDirty = false
  lastEmittedOpenness = -1
  drawActiveCanvasFrame()
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return
  let lastDrawMs = nowPerfMs()
  const step = (): void => {
    if (!props.active) { rafId = null; return }
    const now = nowPerfMs()
    if (props.mode === 'butterfly-dream' || now - lastDrawMs >= 33) { lastDrawMs = now; drawActiveCanvasFrame() }
    rafId = window.requestAnimationFrame(step)
  }
  rafId = window.requestAnimationFrame(step)
}

watch(
  () => [props.active, props.mode, props.transitionKey] as const,
  ([isActive]) => {
    if (isActive) startLoop()
    else stopLoop()
  },
  { immediate: true, flush: 'post' },
)
watch(
  () => props.phase,
  (nextPhase) => {
    if (!props.active || nextPhase === activePhaseTag) return
    activePhaseTag = nextPhase
    phaseElapsedMs = 0
    lastSimClockMs = null
    drawActiveCanvasFrame()
  },
  { flush: 'post' },
)
onBeforeUnmount(stopLoop)

const ariaLabel = computed(() => props.subtitle || props.zoneName || t('common.loading'))
</script>

<template>
  <div
    v-if="active"
    class="wuxia-zone-curtain"
    :class="[`wuxia-zone-curtain--${mode}`, `is-${phase}`, { 'is-black-backdrop': blackBackdrop }]"
    role="status"
    aria-live="polite"
    :aria-label="ariaLabel"
    :data-mode="mode"
    :data-phase="phase"
    data-testid="world-zone-transition-curtain"
  >
    <template v-if="mode === 'butterfly-dream'">
      <canvas ref="butterflyCanvasRef" class="curtain-butterfly-canvas" :width="BUTTERFLY_DREAM_W" :height="BUTTERFLY_DREAM_H" aria-hidden="true" />
    </template>

    <template v-else-if="mode === 'burn'">
      <canvas ref="burnCanvasRef" class="curtain-burn-canvas" :width="BURN_CANVAS_W" :height="BURN_CANVAS_H" aria-hidden="true" />
      <div v-if="phase === 'covered'" class="curtain-burn-caption">
        <p v-if="zoneName" class="curtain-burn-zone">{{ zoneName }}</p>
        <p v-if="subtitle" class="curtain-burn-sub">{{ subtitle }}</p>
      </div>
    </template>

    <template v-else>
      <canvas ref="stormCanvasRef" class="curtain-storm-canvas" aria-hidden="true" />
      <div class="curtain-cloud-layer curtain-cloud-layer--far" aria-hidden="true">
        <img class="curtain-cloud-img" :src="LOGIN_ART.cloud" alt="" />
      </div>
      <img class="curtain-cloud-layer curtain-cloud-layer--near" :src="LOGIN_ART.cloud" alt="" aria-hidden="true" />
      <div class="curtain-crane" aria-hidden="true">
        <div class="curtain-crane__bob">
          <GridSheetSprite :src="LOGIN_ART.crane" :columns="1" :rows="41" :frame-width="212" :frame-height="120" :fps="28" />
        </div>
      </div>
      <header class="curtain-crest">
        <span class="curtain-crest__cloud" :style="{ backgroundImage: `url('${titleCloudUrl}')` }" aria-hidden="true" />
        <h2 v-if="zoneName" class="wx-ongdo-heading curtain-crest__zone">{{ zoneName }}</h2>
        <p v-if="subtitle" class="curtain-crest__sub">{{ subtitle }}</p>
      </header>
    </template>
  </div>
</template>

<style scoped>
.wuxia-zone-curtain { position: fixed; inset: 0; z-index: 80; overflow: hidden; pointer-events: auto; user-select: none; font-family: var(--hk-font-ui, 'PC Paper Serif', serif); }
.wuxia-zone-curtain.is-opening { pointer-events: none; }
.wuxia-zone-curtain--butterfly-dream.is-black-backdrop { background: #000; }
.curtain-butterfly-canvas, .curtain-burn-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; }
.curtain-burn-caption { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; text-align: center; pointer-events: none; animation: wx-curtain-fade-in 260ms ease forwards; }
.curtain-burn-zone { margin: 0; font-family: var(--hk-font-display, 'PC Paper Serif', serif); font-size: clamp(26px, 3vw, 38px); font-weight: 700; letter-spacing: 0.08em; color: #f6d38b; text-shadow: 0 2px 14px rgba(255, 118, 42, 0.55), 0 1px 4px #000; }
.curtain-burn-sub { margin: 0; padding: 4px 16px; border-radius: 999px; border: 1px solid rgba(232, 174, 86, 0.42); background: rgba(24, 14, 14, 0.72); color: #ebd5b4; font-size: 13.5px; letter-spacing: 0.04em; }
.curtain-storm-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; z-index: 2; }
.curtain-cloud-layer { position: absolute; pointer-events: none; z-index: 3; transition: transform 740ms cubic-bezier(0.38, 0, 0.28, 1), opacity 460ms ease; }
.curtain-cloud-layer--far { inset: -14% -16%; opacity: 0.62; }
.curtain-cloud-img { width: 100%; height: 100%; object-fit: fill; }
.curtain-cloud-layer--near { left: -26%; bottom: -34%; width: 158%; height: 118%; object-fit: fill; opacity: 0.48; }
.wuxia-zone-curtain--cloud-blossom.is-closing .curtain-cloud-layer--far { transform: translateX(-14%); }
.wuxia-zone-curtain--cloud-blossom.is-closing .curtain-cloud-layer--near { transform: translateX(-22%); }
.wuxia-zone-curtain--cloud-blossom.is-covered .curtain-cloud-layer--far,
.wuxia-zone-curtain--cloud-blossom.is-covered .curtain-cloud-layer--near { transform: translateX(0); }
.wuxia-zone-curtain--cloud-blossom.is-opening .curtain-cloud-layer--far { transform: translateX(118%); opacity: 0; }
.wuxia-zone-curtain--cloud-blossom.is-opening .curtain-cloud-layer--near { transform: translateX(132%); opacity: 0; }
.curtain-crane { position: absolute; top: 40%; left: 50%; width: 148px; z-index: 4; transform: translateX(-50%); pointer-events: none; transition: transform 760ms cubic-bezier(0.32, 0, 0.24, 1), opacity 420ms ease; }
.wuxia-zone-curtain--cloud-blossom.is-closing .curtain-crane { transform: translate(-155%, 18px); }
.wuxia-zone-curtain--cloud-blossom.is-covered .curtain-crane { transform: translate(-50%, 0); }
.wuxia-zone-curtain--cloud-blossom.is-opening .curtain-crane { transform: translate(160%, -96px); opacity: 0; }
.curtain-crane__bob { animation: wx-curtain-crane-bob 1450ms ease-in-out infinite; }
.curtain-crest { position: absolute; left: 50%; top: 53%; z-index: 5; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; pointer-events: none; transition: opacity 320ms ease; }
.wuxia-zone-curtain--cloud-blossom.is-opening .curtain-crest { opacity: 0; }
.curtain-crest__cloud { width: 320px; height: 64px; background-repeat: no-repeat; background-position: center; background-size: contain; opacity: 0.72; }
.curtain-crest__zone { margin: -52px 0 0; font-size: clamp(28px, 3.2vw, 42px); color: #3a2314; text-shadow: 0 1px 0 rgba(255, 250, 240, 0.85), 0 2px 12px rgba(255, 244, 224, 0.85); }
.curtain-crest__sub { margin: 2px 0 0; padding: 3px 14px; border-radius: 999px; background: rgba(52, 33, 20, 0.78); color: #f7ead2; font-size: 13px; letter-spacing: 0.04em; }
@keyframes wx-curtain-crane-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
@keyframes wx-curtain-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
</style>
