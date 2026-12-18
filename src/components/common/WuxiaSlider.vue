<script setup lang="ts">
// Ornate Wuxia horizontal slider styled with clean 9-slice SVG track + fill and glowing thumb art (Owner 19).
import { computed } from 'vue'
import { wuxiaControlSvgUrl, wuxiaRuntimeUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    modelValue: number
    min?: number
    max?: number
    step?: number
    disabled?: boolean
    testId?: string
    ariaLabel?: string
  }>(),
  {
    min: 0,
    max: 100,
    step: 1,
    disabled: false,
    testId: undefined,
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{ (e: 'update:modelValue', value: number): void }>()

const trackUrl = wuxiaControlSvgUrl('slider-track-clean')
const fillUrl = wuxiaControlSvgUrl('slider-fill-clean')
const thumbUrl = wuxiaRuntimeUrl('slider-thumb@2x')

const fillPercent = computed(() => {
  const span = props.max - props.min
  if (!Number.isFinite(span) || span <= 0) return 0
  const clamped = Math.min(props.max, Math.max(props.min, props.modelValue))
  return ((clamped - props.min) / span) * 100
})

function onInput(event: Event): void {
  const num = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(num)) emit('update:modelValue', num)
}
</script>

<template>
  <div
    class="wx-slider-wrap"
    :class="{ 'is-disabled': disabled }"
    :style="{
      '--hk-slider-track': `url('${trackUrl}')`,
      '--hk-slider-fill': `url('${fillUrl}')`,
      '--hk-slider-thumb': `url('${thumbUrl}')`,
    }"
  >
    <div class="wx-slider-track" aria-hidden="true" />
    <div
      v-if="fillPercent > 0"
      class="wx-slider-fill"
      :style="{ width: `${fillPercent}%` }"
      aria-hidden="true"
    />
    <input
      type="range"
      class="wx-slider"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :disabled="disabled"
      :data-testid="testId"
      :aria-label="ariaLabel"
      @input="onInput"
    />
  </div>
</template>

<style scoped>
.wx-slider-wrap {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  height: 24px;
}

.wx-slider-wrap.is-disabled {
  opacity: 0.5;
}

.wx-slider-track,
.wx-slider-fill {
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  height: 12px;
  pointer-events: none;
  box-sizing: border-box;
}

.wx-slider-track {
  right: 0;
  border-style: solid;
  border-color: transparent;
  border-width: 0 9px;
  border-image-source: var(--hk-slider-track);
  border-image-slice: 0 18 fill;
  border-image-width: 0 9px;
  border-image-repeat: stretch;
}

.wx-slider-fill {
  border-style: solid;
  border-color: transparent;
  border-width: 0 7px;
  border-image-source: var(--hk-slider-fill);
  border-image-slice: 0 14 fill;
  border-image-width: 0 7px;
  border-image-repeat: stretch;
}

.wx-slider {
  position: relative;
  z-index: 1;
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 24px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}

.wx-slider::-webkit-slider-runnable-track {
  height: 12px;
  background: transparent;
}

.wx-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 20px;
  height: 20px;
  margin-top: -4px;
  border: 0;
  background:
    var(--hk-slider-thumb) center / contain no-repeat,
    radial-gradient(circle, rgba(212, 169, 78, 0.54) 30%, transparent 68%);
  filter: brightness(1.55) saturate(1.2) drop-shadow(0 0 6px #e8c56a);
  cursor: grab;
}

.wx-slider:not(:disabled):active::-webkit-slider-thumb {
  cursor: grabbing;
  transform: scale(1.1);
}

.wx-slider::-moz-range-track {
  height: 12px;
  background: transparent;
}

.wx-slider::-moz-range-thumb {
  width: 20px;
  height: 20px;
  border: 0;
  background:
    var(--hk-slider-thumb) center / contain no-repeat,
    radial-gradient(circle, rgba(212, 169, 78, 0.54) 30%, transparent 68%);
  filter: brightness(1.55) saturate(1.2) drop-shadow(0 0 6px #e8c56a);
  cursor: grab;
}

.wx-slider:focus-visible {
  outline: 2px solid var(--hk-ivory);
  outline-offset: 3px;
}

.wx-slider:disabled {
  cursor: not-allowed;
}
</style>
