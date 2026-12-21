<script setup lang="ts">
// Reusable Huyen Kim 3-slice horizontal status/boss bar with painted silk fills and combat game juice.
import { computed } from 'vue'
import { HUD_V3_MANIFEST, wuxiaHudV3Url, type HudV3AssetId } from '@/ui/wuxiaChrome'

export type HudBarVariant = 'std' | 'thin'
export type HudBarTone = 'hp' | 'mp' | 'stamina' | 'qi' | 'phase2' | 'broken'

const props = withDefaults(
  defineProps<{
    variant?: HudBarVariant
    tone?: HudBarTone
    pct: number
    ghostPct?: number
    wardPct?: number
    hitFlash?: boolean
    heavyHitShake?: boolean
    lowPulse?: boolean
    qiShimmer?: boolean
    readout?: string
    tooltip?: string
    ghostTestId?: string
    readoutTestId?: string
    wardTestId?: string
  }>(),
  {
    variant: 'std',
    tone: 'hp',
    ghostPct: 0,
    wardPct: 0,
    hitFlash: false,
    heavyHitShake: false,
    lowPulse: false,
    qiShimmer: false,
    readout: '',
    tooltip: undefined,
    ghostTestId: undefined,
    readoutTestId: undefined,
    wardTestId: undefined,
  },
)

const FILL_ASSET_BY_TONE: Readonly<Record<HudBarTone, HudV3AssetId>> = {
  hp: 'fill-crimson',
  phase2: 'fill-crimson',
  mp: 'fill-azure',
  stamina: 'fill-amber',
  qi: 'fill-gold-qi',
  broken: 'fill-gold-qi',
}

const barSpec = computed(() => HUD_V3_MANIFEST.bars[props.variant])
const capLeftUrl = computed(() => wuxiaHudV3Url(props.variant === 'thin' ? 'bar-thin-cap-left' : 'bar-std-cap-left'))
const capRightUrl = computed(() => wuxiaHudV3Url(props.variant === 'thin' ? 'bar-thin-cap-right' : 'bar-std-cap-right'))
const trackMidUrl = computed(() => wuxiaHudV3Url(props.variant === 'thin' ? 'bar-thin-track-mid' : 'bar-std-track-mid'))
const fillUrl = computed(() => wuxiaHudV3Url(FILL_ASSET_BY_TONE[props.tone]))

function clampPct(v: number): number {
  if (!Number.isFinite(v)) return 0
  return Math.max(0, Math.min(100, v))
}

const clampedPct = computed(() => clampPct(props.pct))
const clampedGhostPct = computed(() => clampPct(props.ghostPct))
const clampedWardPct = computed(() => clampPct(props.wardPct))
const showGhost = computed(() => clampedGhostPct.value > clampedPct.value + 0.25)

const apertureStyle = computed(() => ({
  top: `${barSpec.value.insetTopPct}%`,
  bottom: `${barSpec.value.insetBottomPct}%`,
}))
</script>

<template>
  <div
    class="hx-bar"
    :class="[
      `hx-bar--${variant}`,
      `hx-bar--${tone}`,
      { 'is-hit-flash': hitFlash, 'is-heavy-shake': heavyHitShake, 'is-low-pulse': lowPulse },
    ]"
    :title="tooltip"
  >
    <div class="hx-bar__chrome" aria-hidden="true">
      <img class="hx-bar__cap hx-bar__cap--left" :src="capLeftUrl" alt="" />
      <span class="hx-bar__mid" :style="{ backgroundImage: `url('${trackMidUrl}')` }" />
      <img class="hx-bar__cap hx-bar__cap--right" :src="capRightUrl" alt="" />
    </div>

    <div class="hx-bar__aperture" :style="apertureStyle">
      <div
        v-if="showGhost"
        class="hx-bar__ghost"
        :data-testid="ghostTestId"
        :style="{ width: `${clampedGhostPct.toFixed(2)}%` }"
      />
      <div
        class="hx-bar__fill"
        :style="{ transform: `scaleX(${(clampedPct / 100).toFixed(4)})`, backgroundImage: `url('${fillUrl}')` }"
      >
        <span v-if="qiShimmer && clampedPct > 4" class="hx-bar__qi-sheen" aria-hidden="true" />
      </div>
      <div
        v-if="clampedWardPct > 0"
        class="hx-bar__ward"
        :data-testid="wardTestId"
        :style="{ width: `${clampedWardPct.toFixed(2)}%` }"
      />
    </div>

    <span
      v-if="hitFlash"
      class="hx-bar__hit-flare"
      :style="{ left: `${Math.max(7, Math.min(93, clampedPct)).toFixed(2)}%` }"
      aria-hidden="true"
    />

    <span v-if="readout" class="hx-bar__readout" :data-testid="readoutTestId">{{ readout }}</span>
  </div>
</template>

<style scoped>
.hx-bar {
  --hx-bar-h: 22px;
  position: relative;
  display: block;
  width: 100%;
  height: var(--hx-bar-h);
  overflow: visible;
}

.hx-bar--thin {
  --hx-bar-h: 9px;
}

.hx-bar.is-heavy-shake {
  animation: hx-bar-shake 0.15s ease-out;
}

.hx-bar__chrome {
  position: relative;
  display: flex;
  align-items: stretch;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1;
}

.hx-bar__cap {
  height: 100%;
  width: auto;
  flex-shrink: 0;
  object-fit: contain;
  display: block;
}

.hx-bar__cap--left {
  margin-right: -1px;
}

.hx-bar__cap--right {
  margin-left: -1px;
}

.hx-bar__mid {
  flex: 1 1 auto;
  min-width: 8px;
  height: 100%;
  background-repeat: repeat-x;
  background-size: auto 100%;
  background-position: left center;
}

.hx-bar__aperture {
  position: absolute;
  left: calc(var(--hx-bar-h) * 0.34);
  right: calc(var(--hx-bar-h) * 0.34);
  overflow: hidden;
  z-index: 2;
  clip-path: polygon(
    calc(var(--hx-bar-h) * 0.24) 0,
    calc(100% - var(--hx-bar-h) * 0.24) 0,
    100% 50%,
    calc(100% - var(--hx-bar-h) * 0.24) 100%,
    calc(var(--hx-bar-h) * 0.24) 100%,
    0 50%
  );
  pointer-events: none;
}

.hx-bar__ghost {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 1;
  background: linear-gradient(180deg, rgba(255, 224, 146, 0.92), rgba(242, 138, 42, 0.94) 55%, rgba(180, 68, 16, 0.9));
  box-shadow: 0 0 10px rgba(255, 178, 66, 0.72);
  border-right: 1px solid rgba(255, 240, 194, 0.85);
}

.hx-bar__fill {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  transform-origin: left center;
  background-repeat: repeat-x;
  background-size: auto 100%;
  background-position: left center;
  transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), filter 0.12s ease;
  overflow: hidden;
}

.hx-bar.is-hit-flash .hx-bar__fill {
  filter: brightness(1.38) saturate(1.12);
}

.hx-bar--phase2 .hx-bar__fill {
  filter: hue-rotate(-14deg) saturate(1.22) brightness(1.06);
}

.hx-bar--broken .hx-bar__fill {
  filter: sepia(0.35) hue-rotate(-32deg) saturate(1.8) brightness(1.15);
}

.hx-bar.is-low-pulse .hx-bar__fill {
  animation: hx-low-pulse 1.15s ease-in-out infinite;
}

.hx-bar__qi-sheen {
  position: absolute;
  inset: 0;
  width: 42%;
  background: linear-gradient(105deg, transparent 15%, rgba(255, 248, 220, 0.36) 50%, transparent 85%);
  animation: hx-qi-flow 2.8s linear infinite;
}

.hx-bar__ward {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  z-index: 3;
  background: linear-gradient(180deg, rgba(226, 242, 255, 0.56), rgba(244, 217, 139, 0.36));
  border-top: 1px solid rgba(255, 252, 232, 0.82);
  box-shadow: inset 0 -1px 0 rgba(164, 216, 255, 0.45);
}

.hx-bar__hit-flare {
  position: absolute;
  top: -42%;
  bottom: -42%;
  width: 3px;
  transform: translateX(-50%);
  border-radius: 999px;
  background: linear-gradient(180deg, transparent, #fffbe2 34%, #ffffff 50%, #ffdf88 66%, transparent);
  box-shadow: 0 0 9px 2px rgba(255, 232, 162, 0.96), 0 0 18px 4px rgba(255, 164, 58, 0.55);
  z-index: 5;
  pointer-events: none;
}

.hx-bar__readout {
  position: absolute;
  inset: 0 12px;
  z-index: 4;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--hk-font-mono);
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: #fff6df;
  text-shadow: 0 1px 2px #000, 0 0 3px #000, 0 0 6px rgba(0, 0, 0, 0.96);
  white-space: nowrap;
  pointer-events: none;
}

@keyframes hx-bar-shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-2.5px); }
  55% { transform: translateX(2.2px); }
  80% { transform: translateX(-1px); }
}

@keyframes hx-low-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.66; }
}

@keyframes hx-qi-flow {
  from { transform: translateX(-120%); }
  to { transform: translateX(300%); }
}

@media (prefers-reduced-motion: reduce) {
  .hx-bar.is-heavy-shake,
  .hx-bar.is-low-pulse .hx-bar__fill,
  .hx-bar__qi-sheen {
    animation: none;
  }
  .hx-bar__fill {
    transition: none;
  }
}
</style>
