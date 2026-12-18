<script setup lang="ts">
// Dual-mode Wuxia transition curtain: pixel-art burn-away (defeat respawn) and Xuan-paper cloud + crane + blossom storm (fast travel / portals).
// Root mounts strictly via v-if="active" so idle state has DOM count === 0 (required by E2E m8/m9/m10).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GridSheetSprite from '@/components/scenes/login/GridSheetSprite.vue'
import { LOGIN_ART } from '@/components/scenes/login/loginArt'
import { BURN_CANVAS_H, BURN_CANVAS_W, drawBurnAwayToCanvas, type BurnAwayPhase } from '@/ui/transitions/burnAwayCurtain'
import {
  buildPetalSprites, createPetals, petalCountFor, renderStormFrame,
  type PetalSprites, type StormMode, type StormPetal,
} from '@/ui/transitions/peachBlossomStorm'
import { wuxiaSourceUrl } from '@/ui/wuxiaChrome'

export type CurtainVisualMode = 'burn' | 'cloud-blossom'

const props = withDefaults(defineProps<{
  active: boolean
  mode: CurtainVisualMode
  phase: BurnAwayPhase
  phaseStartedAtMs: number
  phaseDurationMs: number
  transitionKey: number
  zoneName?: string
  subtitle?: string
}>(), { zoneName: '', subtitle: '' })

const { t } = useI18n()
const titleCloudUrl = wuxiaSourceUrl('shared-title-cloud-v1')
const burnCanvasRef = ref<HTMLCanvasElement | null>(null)
const stormCanvasRef = ref<HTMLCanvasElement | null>(null)

let rafId: number | null = null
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

function drawActiveCanvasFrame(): void {
  if (!props.active) return
  const now = nowPerfMs()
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

function stopLoop(): void {
  if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(rafId)
  }
  rafId = null
}

function startLoop(): void {
  stopLoop()
  drawActiveCanvasFrame()
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return
  let lastDrawMs = nowPerfMs()
  const step = (): void => {
    if (!props.active) { rafId = null; return }
    const now = nowPerfMs()
    if (now - lastDrawMs >= 33) {
      lastDrawMs = now
      drawActiveCanvasFrame()
    }
    rafId = window.requestAnimationFrame(step)
  }
  rafId = window.requestAnimationFrame(step)
}

watch(
  () => [props.active, props.mode, props.phase, props.transitionKey] as const,
  ([isActive]) => { if (isActive) startLoop(); else stopLoop() },
  { immediate: true, flush: 'post' },
)
onBeforeUnmount(stopLoop)

const ariaLabel = computed(() => props.subtitle || props.zoneName || t('common.loading'))
</script>

<template>
  <div
    v-if="active"
    class="wuxia-zone-curtain"
    :class="[`wuxia-zone-curtain--${mode}`, `is-${phase}`]"
    role="status"
    aria-live="polite"
    :aria-label="ariaLabel"
    :data-mode="mode"
    :data-phase="phase"
    data-testid="world-zone-transition-curtain"
  >
    <template v-if="mode === 'burn'">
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
.curtain-burn-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; }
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
.curtain-crest { position: absolute; left: 50%; top: 22%; z-index: 5; transform: translateX(-50%); width: min(540px, 84vw); display: flex; flex-direction: column; align-items: center; text-align: center; pointer-events: none; opacity: 0; transition: opacity 280ms ease; }
.wuxia-zone-curtain--cloud-blossom.is-covered .curtain-crest { opacity: 1; }
.curtain-crest__cloud { position: absolute; top: -18px; left: 50%; transform: translateX(-50%); width: 420px; height: 88px; background-position: center; background-size: contain; background-repeat: no-repeat; opacity: 0.44; z-index: -1; }
.curtain-crest__zone { margin: 0; font-size: clamp(32px, 4vw, 48px); color: #2c1e0e; text-shadow: 0 2px 0 rgba(255, 250, 236, 0.88), 0 6px 18px rgba(102, 72, 28, 0.22); }
.curtain-crest__sub { margin: 8px 0 0; padding: 4px 16px; border-radius: 999px; border: 1px solid rgba(165, 128, 59, 0.58); background: rgba(250, 240, 218, 0.9); color: #5d431d; font-size: 13.5px; font-weight: 700; }
@keyframes wx-curtain-fade-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
@keyframes wx-curtain-crane-bob { 0%, 100% { transform: translateY(0) rotate(-1deg); } 30% { transform: translateY(-7px) rotate(-2deg); } 72% { transform: translateY(6px) rotate(1deg); } }
</style>
