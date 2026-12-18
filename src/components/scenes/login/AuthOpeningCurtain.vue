<script setup lang="ts">
// Cloud-curtain opening veil with flying crane progress bar and Wuxia gameplay tips.
import { computed, nextTick, onBeforeUnmount, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { prepareRenderedImage } from '@/presentation/assets/prepareRenderedImage'
import { prefersReducedMotion } from '@/presentation/motionPreference'
import GridSheetSprite from './GridSheetSprite.vue'
import { LOGIN_ART } from './loginArt'

const props = defineProps<{ progress: number; stageKey?: string }>()
const { t, te } = useI18n()
const covered = shallowRef(true)
const revealing = shallowRef(false)
const cloud = useTemplateRef<HTMLElement>('cloud')
const nearCloud = useTemplateRef<HTMLImageElement>('nearCloud')
const crane = useTemplateRef<HTMLElement>('crane')
const craneSprite = useTemplateRef<InstanceType<typeof GridSheetSprite>>('craneSprite')
const cloudTexture = useTemplateRef<HTMLImageElement>('cloudTexture')

const animations = new Set<Animation>()
let activeAbort: (() => void) | undefined

const percent = computed(() =>
  revealing.value ? 100 : Math.floor(Math.max(0, Math.min(0.99, props.progress)) * 100),
)
const stageLabel = computed(() =>
  props.stageKey && te(props.stageKey) ? t(props.stageKey) : t('authOpening.loading'),
)
const cranePosition = computed(() => ({ left: `${27 + percent.value * 0.46}%` }))

async function prepare(signal: AbortSignal): Promise<void> {
  await Promise.all([
    prepareRenderedImage(cloudTexture.value, signal),
    prepareRenderedImage(nearCloud.value, signal),
    craneSprite.value ? craneSprite.value.prepare(signal) : Promise.resolve(),
  ])
}

async function open(signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new DOMException('Opening aborted', 'AbortError')
  revealing.value = true
  await nextTick()
  if (signal.aborted) {
    revealing.value = false
    throw new DOMException('Opening aborted', 'AbortError')
  }
  try {
    if (!prefersReducedMotion() && typeof cloud.value?.animate === 'function') {
      await new Promise<void>((resolve, reject) => {
        let settled = false
        const finish = (aborted: boolean) => {
          if (settled) return
          settled = true
          signal.removeEventListener('abort', abort)
          activeAbort = undefined
          for (const anim of animations) anim.cancel()
          animations.clear()
          if (aborted) reject(new DOMException('Opening aborted', 'AbortError'))
          else resolve()
        }
        const abort = () => finish(true)
        activeAbort = abort
        signal.addEventListener('abort', abort, { once: true })
        const tracks: Array<[HTMLElement | null, Keyframe[], number]> = [
          [cloud.value, [{ transform: 'translateX(0)' }, { transform: 'translateX(135%)' }], 850],
          [nearCloud.value, [{ transform: 'translateX(0)' }, { transform: 'translateX(150%)' }], 720],
          [
            crane.value,
            [
              { transform: 'translate(-50%, 0)', opacity: 1 },
              { transform: 'translate(calc(-50% + 900px), -160px)', opacity: 0 },
            ],
            720,
          ],
        ]
        for (const [el, frames, duration] of tracks) {
          if (el) {
            animations.add(
              el.animate(frames, { duration, easing: 'cubic-bezier(.42,0,.35,1)', fill: 'forwards' }),
            )
          }
        }
        void Promise.all([...animations].map((a) => a.finished)).then(
          () => finish(false),
          () => finish(true),
        )
      })
    }
    covered.value = false
    await nextTick()
  } catch (error) {
    activeAbort?.()
    revealing.value = false
    throw error
  }
}

onBeforeUnmount(() => activeAbort?.())
defineExpose({ open, prepare })
</script>

<template>
  <div
    v-if="covered"
    class="auth-opening-curtain"
    :class="{ 'is-revealing': revealing }"
    data-testid="auth-opening-curtain"
  >
    <div ref="cloud" class="auth-opening-cloud">
      <img
        ref="cloudTexture"
        class="auth-opening-cloud__texture"
        :src="LOGIN_ART.cloud"
        alt=""
        aria-hidden="true"
      />
    </div>
    <img
      ref="nearCloud"
      class="auth-opening-cloud-near"
      :src="LOGIN_ART.cloud"
      alt=""
      aria-hidden="true"
    />
    <div class="auth-opening-crest" :class="{ 'is-revealing': revealing }">
      <img class="auth-opening-crest__wordmark" :src="LOGIN_ART.wordmark" :alt="t('app.title')" />
    </div>
    <div class="auth-opening-loading" :class="{ 'is-revealing': revealing }">
      <div
        class="auth-opening-track"
        role="progressbar"
        :aria-label="stageLabel"
        :aria-valuenow="percent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span class="auth-opening-track__fill" :style="{ width: `${percent}%` }" />
      </div>
      <p class="auth-opening-loading__percent">{{ percent }}%</p>
      <p class="auth-opening-loading__label">{{ stageLabel }}</p>
      <div class="auth-opening-tips" data-testid="auth-opening-tips">
        <p class="auth-opening-tips__primary">{{ t('authOpening.tips.parry') }}</p>
        <p class="auth-opening-tips__item">{{ t('authOpening.tips.heartMethod') }}</p>
        <p class="auth-opening-tips__item">{{ t('authOpening.tips.pools') }}</p>
      </div>
    </div>
    <div ref="crane" class="auth-opening-crane" :style="cranePosition" aria-hidden="true">
      <div class="auth-opening-crane__bob">
        <GridSheetSprite
          ref="craneSprite"
          :src="LOGIN_ART.crane"
          :columns="1"
          :rows="41"
          :frame-width="212"
          :frame-height="120"
          :fps="28"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.auth-opening-curtain {
  position: absolute;
  inset: 0;
  z-index: 30;
  overflow: hidden;
  pointer-events: auto;
}
.auth-opening-cloud {
  position: absolute;
  inset: 0;
  background: #f5ebd7;
}
.auth-opening-cloud::before {
  content: '';
  position: absolute;
  inset: -10% 94% -10% -24%;
  background: linear-gradient(90deg, transparent, #f5ebd7 75%);
}
.auth-opening-cloud__texture {
  position: absolute;
  left: -18%;
  top: -18%;
  width: 135%;
  height: 140%;
  object-fit: fill;
}
.auth-opening-cloud-near {
  position: absolute;
  left: -30%;
  bottom: -38%;
  width: 160%;
  height: 125%;
  object-fit: fill;
  opacity: 0.75;
}
.auth-opening-crest {
  position: relative;
  z-index: 3;
  margin: min(8vh, 64px) auto 0;
  display: flex;
  justify-content: center;
  transition: opacity 180ms ease;
}
.auth-opening-crest__wordmark {
  width: min(390px, 66vw);
  max-height: 146px;
  object-fit: contain;
  filter: drop-shadow(0 6px 16px rgba(46, 30, 10, 0.22));
}
.auth-opening-crest.is-revealing {
  opacity: 0;
}
.auth-opening-loading {
  position: absolute;
  left: 24%;
  top: 56%;
  width: 52%;
  text-align: center;
  color: #634b25;
  transition: opacity 180ms ease;
}
.auth-opening-track {
  height: 8px;
  border: 1px solid #a5803b;
  background: #4e453332;
  box-shadow: 0 0 0 3px #f9eccc;
}
.auth-opening-track__fill {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #95662a, #e6c071);
  transition: width 180ms ease-out;
}
.auth-opening-loading__percent {
  margin: 16px 0 4px;
  font: 700 26px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
}
.auth-opening-loading__label {
  margin: 0;
  font: 600 18px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
}
.auth-opening-tips {
  margin: 14px auto 0;
  padding: 10px 18px;
  max-width: 640px;
  border-top: 1px solid rgba(165, 128, 59, 0.45);
  border-bottom: 1px solid rgba(165, 128, 59, 0.45);
  background: linear-gradient(
    90deg,
    transparent,
    rgba(245, 235, 215, 0.88) 15%,
    rgba(245, 235, 215, 0.88) 85%,
    transparent
  );
}
.auth-opening-tips__primary {
  margin: 0 0 6px;
  color: #432f13;
  font: 700 16px / 1.4 var(--hk-font-ui, 'PC Paper Serif', serif);
}
.auth-opening-tips__item {
  margin: 3px 0 0;
  color: #6b522c;
  font: 500 14px / 1.4 var(--hk-font-ui, 'PC Paper Serif', serif);
}
.auth-opening-crane {
  position: absolute;
  top: 45%;
  width: 155px;
  height: auto;
  transform: translateX(-50%);
  transition: left 180ms ease-out;
}
.auth-opening-crane__bob {
  animation: crane-bob 1500ms ease-in-out infinite;
  transform-origin: 55% 50%;
}
@keyframes crane-bob {
  0%,
  100% {
    transform: translateY(0) rotate(-1deg);
  }
  25% {
    transform: translateY(-8px) rotate(-2deg);
  }
  75% {
    transform: translateY(7px) rotate(1deg);
  }
}
.auth-opening-loading.is-revealing {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .auth-opening-crane__bob {
    animation: none;
  }
  .auth-opening-crane,
  .auth-opening-track__fill,
  .auth-opening-crest,
  .auth-opening-loading {
    transition: none;
  }
}
:global(html[data-reduced-motion='true'] .auth-opening-crane__bob) {
  animation: none;
}
:global(html[data-reduced-motion='true'] .auth-opening-crane),
:global(html[data-reduced-motion='true'] .auth-opening-track__fill),
:global(html[data-reduced-motion='true'] .auth-opening-loading) {
  transition: none;
}
</style>
