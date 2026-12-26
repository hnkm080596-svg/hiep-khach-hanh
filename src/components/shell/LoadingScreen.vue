<script setup lang="ts">
// Unified 1:1 tutienidle Xuan-paper Cloud & Flying Crane cover loading veil for boot, Suspense, and zone transitions (Owner 19).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GridSheetSprite from '@/components/scenes/login/GridSheetSprite.vue'
import { LOGIN_ART } from '@/components/scenes/login/loginArt'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import { wuxiaSourceUrl } from '@/ui/wuxiaChrome'

const ALL_TIP_KEYS = [
  'loading.tips.parry',
  'loading.tips.heartMethod',
  'loading.tips.pools',
  'loading.tips.dock',
  'loading.tips.respec',
  'loading.tips.guidingWind',
] as const

const props = withDefaults(
  defineProps<{
    visible?: boolean
    mode?: 'boot' | 'zone'
    zoneName?: string
    subtitle?: string
    progress?: number
    stageKey?: string
    tipSeed?: number
    overlay?: boolean
    coverTestId?: string
  }>(),
  {
    visible: true,
    mode: 'boot',
    zoneName: undefined,
    subtitle: undefined,
    progress: 0.42,
    stageKey: undefined,
    tipSeed: 0,
    overlay: false,
    coverTestId: 'loading-screen',
  },
)

const { t, te } = useI18n()
const paperUrl = wuxiaSourceUrl('shared-paper-page-v1')
const titleCloudUrl = wuxiaSourceUrl('shared-title-cloud-v1')

const isJsdomEnv = (): boolean => typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')
const rendered = ref(props.visible)
const revealing = ref(false)
const smoothedProgress = computed(() => Math.max(0, Math.min(1, Number.isFinite(props.progress) ? props.progress : 0.42)))
let revealTimer: ReturnType<typeof setTimeout> | undefined

function clearRevealTimer(): void {
  if (revealTimer !== undefined) {
    clearTimeout(revealTimer)
    revealTimer = undefined
  }
}

watch(
  () => props.visible,
  (nextVisible) => {
    clearRevealTimer()
    if (nextVisible) {
      rendered.value = true
      revealing.value = false
      return
    }
    if (isJsdomEnv() || prefersReducedMotion()) {
      rendered.value = false
      revealing.value = false
      return
    }
    revealing.value = true
    revealTimer = setTimeout(() => {
      revealTimer = undefined
      rendered.value = false
      revealing.value = false
    }, 540)
  },
)

onBeforeUnmount(clearRevealTimer)

const displayPercent = computed(() => {
  if (revealing.value) return 100
  const raw = isJsdomEnv() || prefersReducedMotion()
    ? (Number.isFinite(props.progress) ? props.progress : 0.42)
    : smoothedProgress.value
  return Math.round(Math.max(0, Math.min(1, raw)) * 100)
})

const craneStyle = computed(() => ({
  left: `${25 + displayPercent.value * 0.5}%`,
}))

const stageLine = computed(() => {
  if (props.stageKey && te(props.stageKey)) return t(props.stageKey)
  if (props.subtitle) return props.subtitle
  return te('loading.bootSubtitle') ? t('loading.bootSubtitle') : t('common.loading')
})

const zoneSubLine = computed(() => {
  if (props.subtitle) return props.subtitle
  if (props.zoneName && te('loading.enteringZone')) {
    return t('loading.enteringZone', { zone: props.zoneName })
  }
  return ''
})

const rotatedTips = computed(() => {
  const offset = Math.abs(Math.floor(props.tipSeed)) % ALL_TIP_KEYS.length
  return [0, 1, 2].map((i) => ALL_TIP_KEYS[(offset + i) % ALL_TIP_KEYS.length]!)
})
</script>

<template>
  <div
    v-if="rendered"
    class="wx-cover-loading"
    :class="{
      'wx-cover-loading--overlay': overlay,
      'wx-cover-loading--zone': mode === 'zone',
      'is-revealing': revealing,
    }"
    role="status"
    aria-live="polite"
    :data-testid="coverTestId"
  >
    <div class="wx-cover-backdrop" aria-hidden="true" />
    <div class="wx-cover-paper" :style="{ backgroundImage: `url('${paperUrl}')` }" aria-hidden="true" />
    <div class="wx-cover-vignette" aria-hidden="true" />

    <!-- Dual drifting ink-cloud curtain layers parting horizontally on reveal -->
    <div class="wx-cover-cloud-far" aria-hidden="true">
      <img class="wx-cover-cloud-img wx-cover-cloud-img--far" :src="LOGIN_ART.cloud" alt="" />
    </div>
    <img class="wx-cover-cloud-near" :src="LOGIN_ART.cloud" alt="" aria-hidden="true" />

    <!-- Top calligraphic brand crest or destination zone calligraphy banner -->
    <header class="wx-cover-crest" :class="{ 'is-revealing': revealing }">
      <span
        class="wx-cover-crest__cloud"
        :style="{ backgroundImage: `url('${titleCloudUrl}')` }"
        aria-hidden="true"
      />
      <template v-if="mode === 'boot'">
        <img class="wx-cover-crest__wordmark" :src="LOGIN_ART.wordmark" :alt="t('app.title')" />
        <p v-if="zoneSubLine" class="wx-cover-crest__dest">{{ zoneSubLine }}</p>
      </template>
      <template v-else>
        <h2 class="wx-ongdo-heading wx-cover-crest__zone-title">
          {{ zoneName || t('app.title') }}
        </h2>
        <p v-if="zoneSubLine" class="wx-cover-crest__dest">{{ zoneSubLine }}</p>
      </template>
    </header>

    <!-- Gliding crane sprite riding above the golden progress bar -->
    <div class="wx-cover-crane" :style="craneStyle" aria-hidden="true">
      <div class="wx-cover-crane__bob">
        <GridSheetSprite
          :src="LOGIN_ART.crane"
          :columns="1"
          :rows="41"
          :frame-width="212"
          :frame-height="120"
          :fps="28"
          :paused="revealing"
        />
      </div>
    </div>

    <!-- Center progress gauge, stage label & Wuxia guidance band -->
    <div class="wx-cover-gauge">
      <div
        class="wx-cover-track"
        role="progressbar"
        :aria-label="stageLine"
        :aria-valuenow="displayPercent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span class="wx-cover-track__fill" :style="{ transform: `scaleX(${displayPercent / 100})` }" />
      </div>
      <p class="wx-cover-percent">{{ displayPercent }}%</p>
      <p class="wx-cover-stage">{{ stageLine }}</p>

      <div class="wx-cover-tips" data-testid="loading-cover-tips">
        <span v-if="te('loading.tipBadge')" class="wx-cover-tips__badge">{{ t('loading.tipBadge') }}</span>
        <p class="wx-cover-tips__primary">
          <svg viewBox="0 0 14 14" class="wx-cover-star" aria-hidden="true">
            <path d="M7 0.5L8.7 5.3L13.5 7L8.7 8.7L7 13.5L5.3 8.7L0.5 7L5.3 5.3Z" fill="currentColor" />
          </svg>
          <span>{{ te(rotatedTips[0]!) ? t(rotatedTips[0]!) : t('authOpening.tips.parry') }}</span>
        </p>
        <p class="wx-cover-tips__item">{{ te(rotatedTips[1]!) ? t(rotatedTips[1]!) : '' }}</p>
        <p class="wx-cover-tips__item">{{ te(rotatedTips[2]!) ? t(rotatedTips[2]!) : '' }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wx-cover-loading { position: fixed; inset: 0; z-index: 48; overflow: hidden; background: transparent; color: #4f3a19; font-family: var(--hk-font-ui, 'PC Paper Serif', serif); pointer-events: auto; }
.wx-cover-loading.is-revealing { pointer-events: none; }
.wx-cover-backdrop { position: absolute; inset: 0; background: #f5ebd7; opacity: 1; pointer-events: none; transition: opacity 360ms ease; }
.wx-cover-loading.is-revealing .wx-cover-backdrop { opacity: 0; }
.wx-cover-paper { position: absolute; inset: 0; background-position: center; background-size: cover; opacity: 0.34; transition: opacity 420ms ease; }
.wx-cover-vignette { position: absolute; inset: 0; background: radial-gradient(ellipse at center, transparent 42%, rgba(92, 68, 30, 0.24) 100%); pointer-events: none; transition: opacity 420ms ease; }
.wx-cover-cloud-far { position: absolute; inset: 0; background: rgba(245, 235, 215, 0.86); will-change: transform, opacity; transition: transform 540ms cubic-bezier(0.42, 0, 0.35, 1), opacity 420ms ease; }
.wx-cover-cloud-img--far { position: absolute; left: -18%; top: -18%; width: 136%; height: 140%; object-fit: fill; opacity: 0.88; }
.wx-cover-cloud-near { position: absolute; left: -30%; bottom: -36%; width: 162%; height: 122%; object-fit: fill; opacity: 0.72; will-change: transform, opacity; transition: transform 520ms cubic-bezier(0.42, 0, 0.35, 1), opacity 420ms ease; }
.wx-cover-loading.is-revealing .wx-cover-cloud-far { transform: translateX(120%); opacity: 0; }
.wx-cover-loading.is-revealing .wx-cover-cloud-near { transform: translateX(135%); opacity: 0; }
.wx-cover-loading.is-revealing .wx-cover-paper,
.wx-cover-loading.is-revealing .wx-cover-vignette,
.wx-cover-loading.is-revealing .wx-cover-gauge,
.wx-cover-loading.is-revealing .wx-cover-crest { opacity: 0; }
.wx-cover-crest { position: relative; z-index: 4; margin: min(9vh, 72px) auto 0; width: min(560px, 84vw); display: flex; flex-direction: column; align-items: center; text-align: center; transition: opacity 260ms ease; }
.wx-cover-crest__cloud { position: absolute; top: -18px; left: 50%; transform: translateX(-50%); width: 440px; height: 92px; background-position: center; background-size: contain; background-repeat: no-repeat; opacity: 0.42; pointer-events: none; z-index: -1; }
.wx-cover-crest__wordmark { width: min(390px, 66vw); max-height: 146px; object-fit: contain; }
.wx-cover-crest__zone-title { margin: 10px 0 4px; font-size: clamp(36px, 4.4vw, 54px); color: #2c1e0e; text-shadow: 0 2px 0 rgba(255, 250, 236, 0.85), 0 6px 18px rgba(102, 72, 28, 0.22); }
.wx-cover-crest__dest { margin: 4px 0 0; padding: 3px 16px; border-radius: 999px; border: 1px solid rgba(165, 128, 59, 0.55); background: rgba(250, 240, 218, 0.86); color: #5d431d; font-size: 13.5px; font-weight: 700; }
.wx-cover-crane { position: absolute; top: 41%; z-index: 5; width: 150px; transform: translateX(-50%); pointer-events: none; will-change: transform, opacity; transition: left 200ms ease-out, transform 520ms ease, opacity 420ms ease; }
.wx-cover-loading.is-revealing .wx-cover-crane { transform: translate(calc(-50% + 420px), -120px); opacity: 0; }
.wx-cover-crane__bob { animation: wx-crane-bob 1500ms ease-in-out infinite; transform-origin: 55% 50%; }
@keyframes wx-crane-bob { 0%, 100% { transform: translateY(0) rotate(-1deg); } 25% { transform: translateY(-7px) rotate(-2deg); } 75% { transform: translateY(6px) rotate(1deg); } }
.wx-cover-gauge { position: absolute; left: 24%; top: 54%; width: 52%; z-index: 4; text-align: center; transition: opacity 220ms ease; }
.wx-cover-track { height: 8px; border: 1px solid #a5803b; background: rgba(78, 69, 51, 0.2); box-shadow: 0 0 0 3px #f9eccc; border-radius: 2px; }
.wx-cover-track__fill { display: block; width: 100%; height: 100%; background: linear-gradient(90deg, #95662a, #e6c071); transform-origin: left center; transition: transform 200ms ease-out; }
.wx-cover-percent { margin: 12px 0 3px; font-size: 26px; font-weight: 700; color: #5b4219; font-variant-numeric: tabular-nums; }
.wx-cover-stage { margin: 0; font-size: 16.5px; font-weight: 600; color: #4f3a19; }
.wx-cover-tips { position: relative; margin: 14px auto 0; padding: 14px 20px 11px; max-width: 700px; border-top: 1px solid rgba(165, 128, 59, 0.45); border-bottom: 1px solid rgba(165, 128, 59, 0.45); background: linear-gradient(90deg, transparent, rgba(248, 239, 220, 0.9) 14%, rgba(248, 239, 220, 0.9) 86%, transparent); }
.wx-cover-tips__badge { position: absolute; top: -10px; left: 50%; transform: translateX(-50%); padding: 1px 12px; border-radius: 999px; border: 1px solid #b28a43; background: #f5ebd7; color: #7c5620; font-size: 10.5px; font-weight: 700; letter-spacing: 0.04em; }
.wx-cover-tips__primary { display: inline-flex; align-items: flex-start; justify-content: center; gap: 7px; margin: 2px 0 5px; color: #412c11; font-size: 14.5px; font-weight: 700; line-height: 1.4; text-align: left; }
.wx-cover-star { width: 12px; height: 12px; margin-top: 4px; color: #b2812b; flex: none; }
.wx-cover-tips__item { margin: 3px 0 0; color: #6b522c; font-size: 13px; line-height: 1.4; }
@media (max-height: 760px) { .wx-cover-crest { margin-top: 4vh; } .wx-cover-crest__wordmark { max-height: 112px; } .wx-cover-crane { top: 38%; width: 132px; } .wx-cover-gauge { left: 18%; width: 64%; top: 51%; } }
@media (prefers-reduced-motion: reduce) { .wx-cover-crane__bob { animation: none; } .wx-cover-backdrop, .wx-cover-cloud-far, .wx-cover-cloud-near, .wx-cover-crane, .wx-cover-track__fill, .wx-cover-gauge, .wx-cover-crest { transition: none; } }
</style>
