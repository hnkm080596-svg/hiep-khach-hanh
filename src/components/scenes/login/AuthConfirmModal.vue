<script setup lang="ts">
// Accessible dark-ink confirmation modal for cross-account switching in Auth Scene.
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogFocus } from '@/composables/useDialogFocus'
import AuthPillButton from './AuthPillButton.vue'

const props = defineProps<{
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
const { t } = useI18n()
const panel = ref<HTMLElement | null>(null)
const titleId = useId()
const messageId = useId()

useDialogFocus(
  panel,
  computed(() => props.open),
  { onEscape: () => emit('cancel') },
)
</script>

<template>
  <div v-if="open" class="auth-confirm-backdrop" data-testid="auth-confirm-modal">
    <div
      ref="panel"
      class="auth-confirm-panel"
      role="alertdialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      :aria-describedby="messageId"
      tabindex="-1"
    >
      <h3 :id="titleId" class="auth-confirm-panel__title">{{ title }}</h3>
      <p :id="messageId" class="auth-confirm-panel__message">{{ message }}</p>
      <div class="auth-confirm-panel__actions">
        <AuthPillButton variant="secondary" data-testid="auth-confirm-cancel" @click="emit('cancel')">
          {{ cancelLabel ?? t('onboarding.auth.exit.cancel') }}
        </AuthPillButton>
        <AuthPillButton variant="secondary" data-testid="auth-confirm-accept" @click="emit('confirm')">
          {{ confirmLabel ?? t('onboarding.auth.crossAccount.confirm') }}
        </AuthPillButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
.auth-confirm-backdrop {
  position: absolute;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(12, 10, 7, 0.72);
}
.auth-confirm-panel {
  width: 460px;
  max-width: 90%;
  padding: 28px 30px;
  background: linear-gradient(175deg, #241c11, #141009);
  border: 2px solid #b99559;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.65);
  color: #f0e1bf;
  text-align: center;
}
.auth-confirm-panel__title {
  margin: 0 0 12px;
  font: 600 24px/1.3 var(--hk-font-ui, 'PC Paper Serif', serif);
  color: #ffdf8e;
}
.auth-confirm-panel__message {
  margin: 0 0 22px;
  font-size: 15px;
  line-height: 1.5;
  color: #dfd0ab;
}
.auth-confirm-panel__actions {
  display: flex;
  gap: 12px;
}
</style>
