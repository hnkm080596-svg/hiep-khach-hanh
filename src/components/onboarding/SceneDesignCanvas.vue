<script setup lang="ts">
// Fixed 1440x810 design-resolution stage scaled proportionally to fit any viewport (opaque scene or transparent HUD overlay).
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import {
  clearLiveGameUiFrame,
  computeGameUiFrame,
  GAME_UI_HEIGHT,
  GAME_UI_WIDTH,
  publishLiveGameUiFrame,
} from '@/composables/gameUiFrame'
import { activeUiScale, readActiveUiScale } from '@/composables/uiScale'

const props = withDefaults(
  defineProps<{
    width?: number
    height?: number
    overlay?: boolean
    zIndex?: number
    respectUserScale?: boolean
    publishFrame?: boolean
    fillViewport?: boolean
  }>(),
  {
    width: GAME_UI_WIDTH,
    height: GAME_UI_HEIGHT,
    overlay: false,
    zIndex: undefined,
    respectUserScale: false,
    publishFrame: true,
    fillViewport: false,
  },
)

const emit = defineEmits<{ layout: [] }>()
const viewport = useTemplateRef<HTMLElement>('viewport')
const frameOwnerToken = Symbol('scene-design-canvas')

function computeCurrentFrame(vw: number, vh: number) {
  return computeGameUiFrame(vw, vh, {
    baseWidth: props.width,
    baseHeight: props.height,
    userScale: readActiveUiScale(),
    respectUserScale: props.respectUserScale,
    fillViewport: props.fillViewport,
  })
}

const initialFrame =
  typeof window !== 'undefined'
    ? computeCurrentFrame(window.innerWidth, window.innerHeight)
    : computeCurrentFrame(props.width, props.height)

const scale = shallowRef(initialFrame.scale)
const stageWidth = shallowRef(initialFrame.stageWidth)
const stageHeight = shallowRef(initialFrame.stageHeight)

let observer: ResizeObserver | undefined

const viewportStyle = computed(() =>
  props.zIndex !== undefined ? { zIndex: props.zIndex } : undefined,
)

const canvasStyle = computed(() => ({
  width: `${stageWidth.value}px`,
  height: `${stageHeight.value}px`,
  transform: `translate(-50%, -50%) scale(${scale.value})`,
}))

function applyFrame(vw: number, vh: number): void {
  const frame = computeCurrentFrame(vw, vh)
  scale.value = frame.scale
  stageWidth.value = frame.stageWidth
  stageHeight.value = frame.stageHeight
  if (props.publishFrame) publishLiveGameUiFrame(frameOwnerToken, frame)
  void nextTick(() => emit('layout'))
}

function measure(): void {
  const w = viewport.value?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : props.width)
  const h = viewport.value?.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : props.height)
  if (w <= 0 || h <= 0) return
  applyFrame(w, h)
}

watch(
  () => [props.width, props.height, props.respectUserScale, props.fillViewport, activeUiScale.value] as const,
  () => measure(),
)

onMounted(() => {
  measure()
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(measure)
    if (viewport.value) observer.observe(viewport.value)
  }
  window.addEventListener('resize', measure, { passive: true })
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
  clearLiveGameUiFrame(frameOwnerToken)
})

defineExpose({ scale, stageWidth, stageHeight })
</script>

<template>
  <div
    ref="viewport"
    class="scene-viewport"
    :class="{ 'scene-viewport--overlay': overlay }"
    :style="viewportStyle"
    :data-testid="overlay ? 'scene-overlay-viewport' : 'scene-viewport'"
  >
    <div
      class="scene-design-canvas"
      :class="{
        'scene-design-canvas--overlay': overlay,
        'is-stage-compact': stageWidth < 1380 || stageHeight < 760,
        'is-stage-tight': stageWidth < 1220 || stageHeight < 690,
      }"
      :style="canvasStyle"
      :data-scale="scale.toFixed(4)"
    >
      <slot />
    </div>
  </div>
</template>

<style scoped>
.scene-viewport {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #111c21;
}

.scene-viewport--overlay {
  background: transparent;
  pointer-events: none;
  --wx-modal-backdrop-bg: transparent;
}

.scene-design-canvas {
  position: absolute;
  left: 50%;
  top: 50%;
  transform-origin: center;
  overflow: hidden;
  isolation: isolate;
}

.scene-design-canvas--overlay {
  pointer-events: none;
}
</style>
