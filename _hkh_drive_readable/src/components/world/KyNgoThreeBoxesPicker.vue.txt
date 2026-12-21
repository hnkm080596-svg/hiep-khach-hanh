<script setup lang="ts">
// Interactive 3-Box Tangmen lacquer picker embedded inside KyNgoDialogueModal.vue (#2 Man Thien Hoa Vu).
// Renders 3 tactile Song-Ming lacquer box cards with bespoke miniature SVG emblems, subtle craft
// flavor copy, hover seal glow, and full click + keyboard selection without revealing hidden mastery checks.

import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { KyNgoChoiceSpec } from '@/core/ky-ngo/KyNgoContracts'

const props = withDefaults(
  defineProps<{
    readonly choices: readonly KyNgoChoiceSpec[]
    readonly disabled?: boolean
  }>(),
  {
    disabled: false,
  },
)

const emit = defineEmits<{
  (e: 'select', choiceId: string): void
}>()

const { t, te } = useI18n()
const focusedIdx = ref<number>(0)
const cardRefs = ref<HTMLButtonElement[]>([])

function tr(key: string): string {
  return te(key) ? t(key) : key
}

function setCardRef(el: unknown, idx: number): void {
  if (el instanceof HTMLButtonElement) {
    cardRefs.value[idx] = el
  }
}

function selectBox(choiceId: string): void {
  if (props.disabled) return
  emit('select', choiceId)
}

function moveFocus(nextIdx: number): void {
  if (props.choices.length === 0) return
  const wrapped = ((nextIdx % props.choices.length) + props.choices.length) % props.choices.length
  focusedIdx.value = wrapped
  cardRefs.value[wrapped]?.focus()
}

function handlePickerKeydown(event: KeyboardEvent): void {
  if (props.disabled || props.choices.length === 0) return
  if (event.code === 'ArrowRight') {
    event.preventDefault()
    moveFocus(focusedIdx.value + 1)
    return
  }
  if (event.code === 'ArrowLeft') {
    event.preventDefault()
    moveFocus(focusedIdx.value - 1)
    return
  }
  const digitIndex =
    event.code === 'Digit1' ? 0 : event.code === 'Digit2' ? 1 : event.code === 'Digit3' ? 2 : -1
  if (digitIndex >= 0 && digitIndex < props.choices.length) {
    event.preventDefault()
    const picked = props.choices[digitIndex]
    if (picked) selectBox(picked.choiceId)
  }
}

onMounted(() => {
  window.addEventListener('keydown', handlePickerKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handlePickerKeydown)
})
</script>

<template>
  <div
    class="tangmen-boxes-wrap"
    role="group"
    :aria-label="tr('kyNgo.steps.kn_02.pickerPrompt')"
    data-testid="ky-ngo-three-boxes-picker"
  >
    <div class="tangmen-boxes-prompt">{{ tr('kyNgo.steps.kn_02.pickerPrompt') }}</div>
    <div class="tangmen-boxes-grid">
      <button
        v-for="(choice, idx) in choices"
        :key="choice.choiceId"
        :ref="(el) => setCardRef(el, idx)"
        type="button"
        class="tangmen-box-card"
        :class="`tangmen-box-card--${choice.boxVariant ?? 'rosewood_silver'}`"
        :disabled="disabled"
        :data-testid="`ky-ngo-choice-${choice.choiceId}`"
        @focus="focusedIdx = idx"
        @click="selectBox(choice.choiceId)"
      >
        <div class="tangmen-box-card__top">
          <span class="tangmen-box-card__num">{{ idx + 1 }}</span>
          <span class="tangmen-box-card__seal">{{ tr('kyNgo.steps.kn_02.openBoxSeal') }}</span>
        </div>

        <div class="tangmen-box-card__emblem" aria-hidden="true">
          <!-- Rosewood with Silver Filigree Inlay -->
          <svg
            v-if="choice.boxVariant === 'rosewood_silver'"
            viewBox="0 0 120 80"
            class="tangmen-box-svg"
          >
            <defs>
              <linearGradient id="rosewoodGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#4e3026" />
                <stop offset="100%" stop-color="#221410" />
              </linearGradient>
              <linearGradient id="silverTrim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#eef5fa" />
                <stop offset="100%" stop-color="#96aab8" />
              </linearGradient>
            </defs>
            <polygon points="16,26 104,26 112,38 8,38" fill="#3a231c" stroke="url(#silverTrim)" stroke-width="2" />
            <rect x="10" y="38" width="100" height="32" rx="3" fill="url(#rosewoodGrad)" stroke="url(#silverTrim)" stroke-width="2" />
            <line x1="10" y1="45" x2="110" y2="45" stroke="url(#silverTrim)" stroke-width="1.6" />
            <path d="M16 42 L28 42 L28 64 L16 64 Z" fill="none" stroke="url(#silverTrim)" stroke-width="1.3" opacity="0.85" />
            <path d="M92 42 L104 42 L104 64 L92 64 Z" fill="none" stroke="url(#silverTrim)" stroke-width="1.3" opacity="0.85" />
            <rect x="52" y="40" width="16" height="14" rx="2" fill="url(#silverTrim)" stroke="#232c33" stroke-width="1.2" />
            <circle cx="60" cy="47" r="2.2" fill="#232c33" />
          </svg>

          <!-- Cinnabar Vermilion Lacquer with Brass Cloud Clasp -->
          <svg
            v-else-if="choice.boxVariant === 'cinnabar_lacquer'"
            viewBox="0 0 120 80"
            class="tangmen-box-svg"
          >
            <defs>
              <linearGradient id="cinnabarGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#c43a2e" />
                <stop offset="100%" stop-color="#6b1611" />
              </linearGradient>
              <linearGradient id="brassTrim" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#f7dc8e" />
                <stop offset="100%" stop-color="#b4832b" />
              </linearGradient>
            </defs>
            <polygon points="18,24 102,24 111,37 9,37" fill="#a82c22" stroke="url(#brassTrim)" stroke-width="2" />
            <rect x="10" y="37" width="100" height="33" rx="3" fill="url(#cinnabarGrad)" stroke="url(#brassTrim)" stroke-width="2" />
            <line x1="10" y1="45" x2="110" y2="45" stroke="url(#brassTrim)" stroke-width="1.8" />
            <path d="M22 57 Q34 50 44 57 Q34 64 22 57 Z" fill="none" stroke="url(#brassTrim)" stroke-width="1.4" opacity="0.9" />
            <path d="M76 57 Q86 50 98 57 Q86 64 76 57 Z" fill="none" stroke="url(#brassTrim)" stroke-width="1.4" opacity="0.9" />
            <path d="M50 39 H70 V50 Q60 57 50 50 Z" fill="url(#brassTrim)" stroke="#5c3610" stroke-width="1.2" />
            <circle cx="60" cy="46" r="2.5" fill="#5c3610" />
          </svg>

          <!-- Lockless Ironwood Mechanism Box -->
          <svg v-else viewBox="0 0 120 80" class="tangmen-box-svg">
            <defs>
              <linearGradient id="ironwoodGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#524d46" />
                <stop offset="100%" stop-color="#272420" />
              </linearGradient>
            </defs>
            <polygon points="18,26 102,26 110,38 10,38" fill="#413d37" stroke="#7d848b" stroke-width="1.8" />
            <rect x="10" y="38" width="100" height="32" rx="2" fill="url(#ironwoodGrad)" stroke="#7d848b" stroke-width="1.8" />
            <line x1="11" y1="46" x2="109" y2="46" stroke="#1b1916" stroke-width="1.5" stroke-dasharray="6 3" />
            <line x1="59.5" y1="38" x2="59.5" y2="70" stroke="#7d848b" stroke-width="1.5" opacity="0.8" />
            <rect x="26" y="38" width="5" height="32" fill="#32363b" opacity="0.85" />
            <rect x="89" y="38" width="5" height="32" fill="#32363b" opacity="0.85" />
            <circle cx="60" cy="54" r="3.5" fill="none" stroke="#9aa3ab" stroke-width="1.2" />
          </svg>
        </div>

        <h3 class="tangmen-box-card__title">{{ tr(choice.labelKey) }}</h3>
        <p v-if="choice.flavorKey" class="tangmen-box-card__flavor">{{ tr(choice.flavorKey) }}</p>
      </button>
    </div>
  </div>
</template>

<style scoped>
.tangmen-boxes-wrap {
  margin-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tangmen-boxes-prompt {
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6c4a21;
}
.tangmen-boxes-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.tangmen-box-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  padding: 10px 11px 12px;
  border-radius: 10px;
  text-align: left;
  cursor: pointer;
  border: 1.5px solid rgba(145, 104, 45, 0.52);
  background: linear-gradient(180deg, rgba(255, 251, 242, 0.94) 0%, rgba(242, 229, 202, 0.94) 100%);
  color: #2c1e12;
  transition: transform 0.14s ease, box-shadow 0.16s ease, border-color 0.16s ease;
}
.tangmen-box-card:hover:not(:disabled),
.tangmen-box-card:focus-visible:not(:disabled) {
  outline: none;
  transform: translateY(-2px);
  border-color: #a92f22;
  box-shadow: 0 8px 20px rgba(139, 38, 29, 0.22), inset 0 0 0 1px rgba(212, 168, 79, 0.55);
}
.tangmen-box-card:disabled {
  opacity: 0.65;
  cursor: wait;
}
.tangmen-box-card--rosewood_silver {
  border-color: rgba(86, 102, 118, 0.62);
}
.tangmen-box-card--cinnabar_lacquer {
  border-color: rgba(158, 45, 34, 0.56);
}
.tangmen-box-card--ironwood_lockless {
  border-color: rgba(84, 79, 72, 0.64);
}
.tangmen-box-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.tangmen-box-card__num {
  width: 21px;
  height: 21px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(34, 24, 16, 0.1);
  border: 1px solid rgba(122, 86, 36, 0.42);
  font-size: 11px;
  font-weight: 800;
  color: #4f3314;
}
.tangmen-box-card__seal {
  padding: 2px 7px;
  border-radius: 4px;
  font-size: 10.5px;
  font-weight: 800;
  background-color: rgba(139, 38, 29, 0.12);
  border: 1px solid rgba(139, 38, 29, 0.36);
  color: #8b261d;
  opacity: 0.9;
  transition: opacity 0.12s ease, box-shadow 0.12s ease;
}
.tangmen-box-card:hover:not(:disabled) .tangmen-box-card__seal,
.tangmen-box-card:focus-visible:not(:disabled) .tangmen-box-card__seal {
  opacity: 1;
  background-color: #8b261d;
  border-color: #d9a441;
  color: #fff8e7;
  box-shadow: 0 2px 6px rgba(139, 38, 29, 0.35);
}
.tangmen-box-card__emblem {
  height: 68px;
  border-radius: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: radial-gradient(circle at 50% 60%, rgba(184, 139, 61, 0.16), rgba(34, 24, 15, 0.08));
  border: 1px solid rgba(145, 104, 45, 0.24);
}
.tangmen-box-svg {
  width: 96px;
  height: 64px;
}
.tangmen-box-card__title {
  margin: 2px 0 0;
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.3;
  color: #351e0f;
}
.tangmen-box-card__flavor {
  margin: 0;
  font-size: 12px;
  line-height: 1.42;
  color: #5b432b;
}
@media (max-width: 680px) {
  .tangmen-boxes-grid {
    grid-template-columns: 1fr;
  }
}
</style>
