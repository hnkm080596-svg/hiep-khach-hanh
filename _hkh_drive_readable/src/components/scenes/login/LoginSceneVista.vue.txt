<script setup lang="ts">
// Ambient Wuxia autumn mountain vista with flying cranes and cliffside wanderer silhouette.
import { useTemplateRef } from 'vue'
import { prepareRenderedImage } from '@/presentation/assets/prepareRenderedImage'
import GridSheetSprite from './GridSheetSprite.vue'
import { LOGIN_ART } from './loginArt'

const flock = [
  { id: 'near', top: '21%', width: '78px', duration: '34s', delay: '-8s', fps: 28 },
  { id: 'middle', top: '15%', width: '57px', duration: '42s', delay: '-19s', fps: 25 },
  { id: 'far', top: '29%', width: '43px', duration: '49s', delay: '-34s', fps: 22 },
] as const

const birds = useTemplateRef<InstanceType<typeof GridSheetSprite>[]>('birds')
const backdrop = useTemplateRef<HTMLImageElement>('backdrop')
const wanderer = useTemplateRef<InstanceType<typeof GridSheetSprite>>('wanderer')

defineExpose({
  prepare: (signal: AbortSignal) =>
    Promise.all([
      prepareRenderedImage(backdrop.value, signal),
      ...(birds.value ?? []).map((bird) => bird.prepare(signal)),
      wanderer.value ? wanderer.value.prepare(signal) : Promise.resolve(),
    ]),
})
</script>

<template>
  <div class="login-vista" data-hkh-region="vista" aria-hidden="true">
    <img
      ref="backdrop"
      class="login-world-vista"
      :src="LOGIN_ART.backdrop"
      alt=""
      draggable="false"
    />
    <div
      v-for="bird in flock"
      :key="bird.id"
      class="login-vista__bird"
      :class="`login-vista__bird--${bird.id}`"
      :style="{
        top: bird.top,
        width: bird.width,
        animationDuration: bird.duration,
        animationDelay: bird.delay,
      }"
      data-testid="login-ambient-bird"
    >
      <div class="login-vista__bird-bob">
        <GridSheetSprite
          ref="birds"
          :src="LOGIN_ART.crane"
          :columns="1"
          :rows="41"
          :frame-width="212"
          :frame-height="120"
          :fps="bird.fps"
        />
      </div>
    </div>
    <GridSheetSprite
      ref="wanderer"
      class="login-vista__wanderer"
      :src="LOGIN_ART.wanderer"
      :columns="1"
      :rows="41"
      :frame-width="128"
      :frame-height="192"
      :fps="14"
    />
  </div>
</template>

<style scoped>
.login-vista {
  position: absolute;
  inset: 0;
  z-index: 0;
}
.login-vista::after {
  content: '';
  position: absolute;
  inset: 8px;
  border: 1px solid #b99559;
  outline: 1px solid #b9955960;
  outline-offset: -5px;
  pointer-events: none;
}
.login-world-vista {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  pointer-events: none;
  user-select: none;
}
.login-vista__wanderer {
  position: absolute;
  left: 12%;
  bottom: 19%;
  width: 14%;
  height: auto;
  pointer-events: none;
  user-select: none;
}
.login-vista__bird {
  position: absolute;
  left: 0;
  opacity: 0.85;
  pointer-events: none;
  animation: login-bird-cross linear infinite;
}
.login-vista__bird--middle {
  opacity: 0.68;
}
.login-vista__bird--far {
  opacity: 0.5;
}
.login-vista__bird-bob {
  animation: login-bird-bob 1.7s ease-in-out infinite;
}
.login-vista__bird--middle .login-vista__bird-bob {
  animation-duration: 2.1s;
  animation-delay: -0.6s;
}
.login-vista__bird--far .login-vista__bird-bob {
  animation-duration: 1.9s;
  animation-delay: -1.2s;
}
@keyframes login-bird-cross {
  from {
    transform: translateX(-180px);
  }
  to {
    transform: translateX(1620px);
  }
}
@keyframes login-bird-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-6px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .login-vista__bird {
    display: none;
  }
}
:global(html[data-reduced-motion='true'] .login-vista__bird) {
  display: none;
}
</style>
