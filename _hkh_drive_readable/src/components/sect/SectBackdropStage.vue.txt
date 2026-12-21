<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'

// Non-interactive atmospheric silhouette backdrop layer for Martial Sect panels (Rule A13 pure).
const props = defineProps<{
  backdropImageUrl?: string | null
  motionStyle?: 'breathing_halo' | 'drifting_mist'
  veilCss?: string
  backdropOpacity?: number
  backdropBlurPx?: number
}>()

const backdropLayerStyle = computed<CSSProperties>(() => ({
  position: 'absolute',
  inset: '0',
  pointerEvents: 'none',
  opacity: props.backdropOpacity ?? 1,
  ...(props.backdropBlurPx && props.backdropBlurPx > 0
    ? { filter: `blur(${props.backdropBlurPx}px)`, transform: 'scale(1.05)' }
    : {}),
}))
</script>

<template>
  <div class="sect-backdrop-stage" aria-hidden="true">
    <div v-if="backdropImageUrl" class="sect-backdrop-layer" :style="backdropLayerStyle">
      <img
        :src="backdropImageUrl"
        alt=""
        class="sect-backdrop-img"
        :class="motionStyle ? `is-${motionStyle}` : ''"
        data-testid="sect-backdrop-image"
      />
    </div>
    <div
      class="sect-backdrop-veil"
      :style="veilCss ? { background: veilCss } : undefined"
    />
    <div
      class="sect-backdrop-mist"
      :class="motionStyle ? `is-${motionStyle}` : ''"
    />
  </div>
</template>

<style scoped>
.sect-backdrop-stage {
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
  user-select: none;
}

.sect-backdrop-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  transform-origin: center center;
  will-change: transform, opacity;
}

.sect-backdrop-img.is-breathing_halo {
  animation: sect-halo-breathe 14s ease-in-out infinite alternate;
}

.sect-backdrop-img.is-drifting_mist {
  animation: sect-mist-glide 18s ease-in-out infinite alternate;
}

.sect-backdrop-veil {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.sect-backdrop-mist {
  position: absolute;
  inset: -12%;
  pointer-events: none;
  opacity: 0.24;
  will-change: transform, opacity;
  background: radial-gradient(
    ellipse 55% 42% at 52% 48%,
    rgba(255, 224, 152, 0.2) 0%,
    rgba(255, 255, 255, 0) 72%
  );
}

.sect-backdrop-mist.is-breathing_halo {
  animation: sect-incense-pulse 11s ease-in-out infinite alternate;
}

.sect-backdrop-mist.is-drifting_mist {
  background: radial-gradient(
    ellipse 62% 48% at 58% 42%,
    rgba(218, 232, 244, 0.22) 0%,
    rgba(218, 232, 244, 0) 72%
  );
  animation: sect-fog-drift 15s ease-in-out infinite alternate;
}

@keyframes sect-halo-breathe {
  0% {
    opacity: 0.86;
    transform: scale(1) translate3d(0, 0, 0);
  }
  100% {
    opacity: 1;
    transform: scale(1.036) translate3d(0, -3px, 0);
  }
}

@keyframes sect-mist-glide {
  0% {
    opacity: 0.88;
    transform: scale(1.025) translate3d(-1.2%, 0.4%, 0);
  }
  100% {
    opacity: 1;
    transform: scale(1.055) translate3d(1.2%, -0.5%, 0);
  }
}

@keyframes sect-incense-pulse {
  0% {
    opacity: 0.14;
    transform: translate3d(0, 2%, 0) scale(0.96);
  }
  100% {
    opacity: 0.34;
    transform: translate3d(0, -2%, 0) scale(1.06);
  }
}

@keyframes sect-fog-drift {
  0% {
    opacity: 0.16;
    transform: translate3d(-3%, 1.5%, 0) scale(0.98);
  }
  100% {
    opacity: 0.36;
    transform: translate3d(3%, -1.5%, 0) scale(1.06);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sect-backdrop-img,
  .sect-backdrop-mist {
    animation: none;
  }
}
</style>
