<script setup lang="ts">
// Slide-in right dark-ink drawer with ornate 9-slice gold frame and focus trap.
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogFocus } from '@/composables/useDialogFocus'

const props = defineProps<{ open: boolean; title: string; busy: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const panel = ref<HTMLElement | null>(null)
const titleId = useId()

function close(): void {
  if (!props.busy) emit('close')
}

useDialogFocus(
  panel,
  computed(() => props.open),
  { onEscape: close },
)
</script>

<template>
  <div class="login-drawer-layer" :class="{ 'login-drawer-layer--open': open }">
    <div class="login-drawer-scrim" @click="close" />
    <aside
      ref="panel"
      class="login-side-drawer"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      tabindex="-1"
      data-testid="entry-drawer"
    >
      <span class="login-side-drawer__frame" aria-hidden="true" />
      <div :key="title" class="login-side-drawer__swap">
        <header class="login-side-drawer__header">
          <h2 :id="titleId">{{ title }}</h2>
          <button
            type="button"
            class="login-side-drawer__close"
            :disabled="busy"
            :aria-label="t('hud.m2.close')"
            data-testid="entry-drawer-close"
            @click="close"
          >
            <svg viewBox="0 0 24 24" class="login-side-drawer__close-svg" aria-hidden="true">
              <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
            </svg>
          </button>
        </header>
        <div class="login-side-drawer__content"><slot /></div>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.login-drawer-layer {
  position: absolute;
  inset: 0;
  z-index: 10;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition:
    opacity 320ms ease,
    visibility 0s linear 320ms;
}
.login-drawer-layer--open {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition:
    opacity 320ms ease,
    visibility 0s linear 0s;
}
.login-drawer-scrim {
  position: absolute;
  inset: 0;
  background: #30281933;
}
.login-side-drawer {
  position: absolute;
  right: 18px;
  top: 18px;
  bottom: 18px;
  width: 440px;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  padding: 30px;
  color: #e6d5ac;
  background: linear-gradient(175deg, #211a10f2, #141009f5);
  border: 1px solid #6b5324;
  box-shadow: -18px 0 50px #48351b40;
  transform: translateX(calc(100% + 20px));
  transition: transform 320ms cubic-bezier(0.22, 0.8, 0.3, 1);
}
.login-side-drawer__frame {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  border-style: solid;
  border-color: transparent;
  border-width: 1px;
  border-image-source: image-set(
    url('/assets/ui/auth-opening/drawer-frame@1x.png') 1x,
    url('/assets/ui/auth-opening/drawer-frame@2x.png') 2x
  );
  border-image-slice: 14% 14% 14% 14%;
  border-image-width: 34px;
  border-image-repeat: stretch;
}
.login-side-drawer > :not(.login-side-drawer__frame) {
  position: relative;
  z-index: 2;
}
.login-drawer-layer--open .login-side-drawer {
  transform: translateX(0);
}
.login-side-drawer__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid #c9a66a80;
  padding-bottom: 12px;
}
.login-side-drawer__header h2 {
  margin: 0;
  font: 600 30px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
  color: #f5e6c6;
}
.login-side-drawer__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 38px;
  min-height: 38px;
  border: 1px solid #8f7844;
  border-radius: 3px;
  background: #1d150c;
  color: #e6d5ac;
  cursor: pointer;
}
.login-side-drawer__close-svg {
  width: 18px;
  height: 18px;
}
.login-side-drawer__close:hover:not(:disabled) {
  border-color: #d4a94e;
  color: #ffdf8e;
}
.login-side-drawer__swap {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  animation: login-drawer-content-in 200ms ease-out;
}
@keyframes login-drawer-content-in {
  from {
    opacity: 0;
    transform: translate(12px, -8px);
  }
  to {
    opacity: 1;
    transform: translate(0, 0);
  }
}
.login-side-drawer__content {
  min-height: 0;
  overflow-y: auto;
  flex: 1;
  padding-top: 16px;
  scrollbar-width: none;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.login-side-drawer__content::-webkit-scrollbar {
  display: none;
}
.login-drawer-swap-enter-active,
.login-drawer-swap-leave-active {
  transition:
    opacity 220ms ease,
    transform 220ms ease;
}
.login-drawer-swap-enter-from {
  opacity: 0;
  transform: translate(16px, -12px);
}
.login-drawer-swap-leave-to {
  opacity: 0;
  transform: translate(-16px, 12px);
}
@media (prefers-reduced-motion: reduce) {
  .login-drawer-layer,
  .login-drawer-layer--open,
  .login-side-drawer,
  .login-drawer-swap-enter-active,
  .login-drawer-swap-leave-active {
    transition: none;
  }
}
</style>
