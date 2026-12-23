<script setup lang="ts">
// Shared Wuxia ink-gold pill button used across Auth Scene actions and drawers.
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const props = withDefaults(
  defineProps<{
    type?: 'button' | 'submit'
    variant?: 'pill' | 'secondary'
    disabled?: boolean
    sound?: boolean
  }>(),
  { type: 'button', variant: 'pill', disabled: false, sound: true },
)

const emit = defineEmits<{ click: [event: MouseEvent] }>()
const settings = useAuthSettingsStore()

function playClickSfx(): void {
  if (!props.sound || !settings.enabled || settings.uiVolume <= 0) return
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')) return
  try {
    const rawBase = typeof import.meta !== 'undefined' ? (import.meta.env?.BASE_URL ?? '/') : '/'
    const prefix = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
    const audio = new Audio(`${prefix}assets/audio/ui/uise_common_select01.mp3`)
    audio.volume = Math.max(0, Math.min(1, settings.masterVolume * settings.uiVolume))
    void audio.play().catch(() => undefined)
  } catch {
    // Ignore audio errors in headless environments.
  }
}

function handleClick(event: MouseEvent): void {
  if (props.disabled) return
  playClickSfx()
  emit('click', event)
}
</script>

<template>
  <button
    :type="type"
    class="auth-pill-button"
    :class="`auth-pill-button--${variant}`"
    :disabled="disabled"
    @click="handleClick"
  >
    <span class="auth-pill-button__label"><slot /></span>
  </button>
</template>

<style scoped>
.auth-pill-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 62px;
  padding: 12px 24px;
  border: 0;
  background: transparent;
  color: #f5e6c6;
  font: 600 24px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
  letter-spacing: 0.03em;
  cursor: pointer;
  user-select: none;
  transition: color 140ms ease, transform 120ms ease;
}
.auth-pill-button::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  border-style: solid;
  border-color: transparent;
  border-width: 18px 26px;
  border-image-source: url('/assets/ui/wuxia-ui/controls/btn9-secondary.svg');
  border-image-slice: 18 26 fill;
  border-image-width: 18px 26px;
  border-image-repeat: stretch;
  pointer-events: none;
}
.auth-pill-button__label {
  position: relative;
  z-index: 1;
  line-height: 1.2;
  text-shadow: 0 1px 3px rgba(20, 12, 4, 0.85);
}
.auth-pill-button:not(:disabled):is(:hover, :focus-visible) {
  color: #fff8e2;
}
.auth-pill-button:not(:disabled):is(:hover, :focus-visible)::before {
  border-image-source: url('/assets/ui/wuxia-ui/controls/btn9-primary.svg');
  filter: brightness(1.06) drop-shadow(0 0 6px rgba(235, 190, 96, 0.4));
}
.auth-pill-button:not(:disabled):active::before {
  border-image-source: url('/assets/ui/wuxia-ui/controls/btn9-pressed.svg');
  filter: none;
}
.auth-pill-button--secondary {
  min-height: 50px;
  font-size: 19px;
}
.auth-pill-button--secondary::before {
  border-width: 14px 20px;
  border-image-width: 14px 20px;
}
.auth-pill-button:focus-visible {
  outline: 3px solid #836126;
  outline-offset: 4px;
}
.auth-pill-button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.auth-pill-button[aria-busy='true']:disabled {
  cursor: wait;
}
@media (prefers-reduced-motion: reduce) {
  .auth-pill-button {
    transition: none;
  }
}
</style>
