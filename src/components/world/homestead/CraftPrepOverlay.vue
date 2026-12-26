<script setup lang="ts">
// Shared Ready + 3-2-1 Countdown overlay for all 4 reaction craft modals (non-blur crisp veil).
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'

defineProps<{
  readonly phase: 'ready' | 'countdown' | 'playing'
  readonly title: string
  readonly instructions: string
  readonly startBtnLabel: string
  readonly readyBadge: string
  readonly readyHint: string
  readonly countdownNumber: number
}>()

const emit = defineEmits<{
  (e: 'start'): void
}>()
</script>

<template>
  <div v-if="phase === 'ready'" class="cpo-overlay cpo-ready" data-testid="craft-ready-overlay">
    <div class="cpo-card">
      <span class="cpo-badge">{{ readyBadge }}</span>
      <h3 class="cpo-title">{{ title }}</h3>
      <p class="cpo-instructions">{{ instructions }}</p>
      <WuxiaActionButton :filter-art="false" :gold="true" data-testid="btn-craft-start" @click="emit('start')">
        {{ startBtnLabel }}
      </WuxiaActionButton>
      <span class="cpo-hint">{{ readyHint }}</span>
    </div>
  </div>
  <div
    v-else-if="phase === 'countdown'"
    class="cpo-overlay cpo-countdown"
    data-testid="craft-countdown-overlay"
    role="status"
    aria-live="assertive"
  >
    <span class="cpo-ring" aria-hidden="true" />
    <span :key="countdownNumber" class="cpo-num" data-testid="craft-countdown-num">{{ countdownNumber }}</span>
  </div>
</template>

<style scoped>
.cpo-overlay {
  position: absolute;
  inset: 0;
  z-index: 12;
  display: grid;
  place-items: center;
  padding: 12px;
  border-radius: 6px;
}
.cpo-ready {
  background: rgba(18, 14, 10, 0.62);
}
.cpo-card {
  width: min(520px, 92%);
  padding: 18px 24px;
  border-radius: 4px;
  border: 3px double #b28a43;
  background: linear-gradient(180deg, #fbf3e1 0%, #ede0c0 100%);
  box-shadow: 0 16px 36px rgba(0, 0, 0, 0.54), inset 0 0 0 1px rgba(255, 250, 238, 0.72);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 9px;
}
.cpo-badge {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 10px;
  border-radius: 3px;
  border: 1px solid rgba(154, 48, 36, 0.55);
  background: linear-gradient(180deg, #a63429, #82231a);
  color: #fdf3df;
}
.cpo-title {
  margin: 0;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', var(--hk-font-display));
  font-size: 24px;
  font-weight: 400;
  color: #2f2214;
}
.cpo-instructions {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
  color: #4e3b22;
}
.cpo-hint {
  font-size: 11.5px;
  font-weight: 600;
  color: #1f5c42;
}
.cpo-countdown {
  background: rgba(12, 9, 7, 0.72);
  pointer-events: none;
}
.cpo-ring {
  position: absolute;
  width: 112px;
  height: 112px;
  border-radius: 50%;
  border: 2px solid rgba(246, 213, 127, 0.65);
  box-shadow: 0 0 22px rgba(232, 195, 90, 0.45), inset 0 0 16px rgba(125, 196, 174, 0.28);
}
.cpo-num {
  position: relative;
  font-family: var(--hk-font-display);
  font-size: 68px;
  line-height: 1;
  color: #ffe69c;
  text-shadow: 0 0 20px rgba(232, 195, 90, 0.85), 0 4px 12px rgba(0, 0, 0, 0.92);
  animation: cpoCountPop 380ms cubic-bezier(0.22, 1, 0.36, 1);
}
@keyframes cpoCountPop {
  0% { opacity: 0.2; transform: scale(1.32); }
  100% { opacity: 1; transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .cpo-num { animation: none; }
}
:global(html[data-reduced-motion='true']) .cpo-num {
  animation: none;
}
</style>
