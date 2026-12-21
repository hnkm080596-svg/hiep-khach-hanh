<script setup lang="ts">
// Shared Wuxia 9-slice button primitive with full hover glow, active press, active selection, and disabled states (Owner 19).
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
    size?: 'sm' | 'md' | 'lg'
    disabled?: boolean
    active?: boolean
    type?: 'button' | 'submit' | 'reset'
  }>(),
  {
    variant: 'primary',
    size: 'md',
    disabled: false,
    active: false,
    type: 'button',
  },
)

const emit = defineEmits<{ (e: 'click', event: MouseEvent): void }>()
</script>

<template>
  <button
    :type="type"
    class="pc-paper-button wx-btn"
    :class="[`pc-paper-button--${variant}`, `wx-btn--${size}`, { 'is-active': active }]"
    :disabled="disabled"
    @click="emit('click', $event)"
  >
    <slot />
  </button>
</template>

<style scoped>
.wx-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.wx-btn--sm {
  min-height: 32px;
  padding: 5px 14px;
  font-size: 13px;
}

.wx-btn--sm::before {
  border-width: 11px 16px;
  border-image-width: 11px 16px;
}

.wx-btn--lg {
  min-height: 48px;
  padding: 11px 28px;
  font-size: 17px;
}

.wx-btn--lg::before {
  border-width: 18px 26px;
  border-image-width: 18px 26px;
}

.wx-btn:not(:disabled):hover::before {
  filter: brightness(1.1) drop-shadow(0 0 5px rgba(239, 195, 100, 0.55));
}

.wx-btn:not(:disabled):active {
  transform: translateY(1px);
}

.wx-btn:not(:disabled):active::before {
  border-image-source: var(--pc-pressed-button);
  filter: none;
}

.wx-btn.is-active {
  color: #fff5dc;
}

.wx-btn.is-active::before {
  border-image-source: var(--pc-primary-button);
}
</style>
