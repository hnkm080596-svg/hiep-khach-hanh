<script setup lang="ts">
// Shared Wuxia confirmation dialog built 1:1 on WuxiaOrnateDialog, crest banner, divider, info card, and ornate gold/dark buttons (Owner 19).
import { computed, ref, useId, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogFocus } from '@/composables/useDialogFocus'
import WuxiaOrnateButton from './WuxiaOrnateButton.vue'
import WuxiaOrnateDialog from './WuxiaOrnateDialog.vue'
import WuxiaOrnateDivider from './WuxiaOrnateDivider.vue'
import WuxiaOrnateInfoCard from './WuxiaOrnateInfoCard.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    message: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
    bulletItems?: readonly string[]
    zIndex?: number
  }>(),
  {
    confirmLabel: undefined,
    cancelLabel: undefined,
    danger: false,
    bulletItems: undefined,
    zIndex: 50,
  },
)

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

const { t } = useI18n()
const titleId = useId()
const messageId = useId()
const dialogRef = ref<ComponentPublicInstance | null>(null)
const panelEl = (): HTMLElement | null => (dialogRef.value?.$el as HTMLElement | undefined) ?? null

useDialogFocus(panelEl, computed(() => props.open), {
  onEscape: () => emit('cancel'),
})
</script>

<template>
  <Transition name="wx-confirm-fade">
    <div v-if="open" class="wx-confirm-backdrop" :style="{ zIndex }">
      <WuxiaOrnateDialog
        ref="dialogRef"
        data-testid="wx-confirm-modal"
        role="alertdialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        :aria-describedby="messageId"
        :title="title"
        :title-id="titleId"
        :badge="danger ? 'alert' : 'info'"
        show-close
        @close="emit('cancel')"
      >
        <p :id="messageId" class="wx-confirm__msg">{{ message }}</p>
        <WuxiaOrnateDivider />
        <WuxiaOrnateInfoCard v-if="bulletItems && bulletItems.length > 0" class="wx-confirm__card">
          <ul class="wx-confirm__bullets">
            <li v-for="(item, idx) in bulletItems" :key="idx">{{ item }}</li>
          </ul>
        </WuxiaOrnateInfoCard>

        <template #actions>
          <WuxiaOrnateButton
            variant="gold"
            data-testid="wx-confirm-accept"
            @click="emit('confirm')"
          >
            {{ confirmLabel ?? t('common.confirm') }}
          </WuxiaOrnateButton>
          <WuxiaOrnateButton
            variant="dark"
            data-testid="wx-confirm-cancel"
            @click="emit('cancel')"
          >
            {{ cancelLabel ?? t('common.cancel') }}
          </WuxiaOrnateButton>
        </template>
      </WuxiaOrnateDialog>
    </div>
  </Transition>
</template>

<style scoped>
.wx-confirm-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--wx-modal-backdrop-bg, rgba(8, 12, 10, 0.64));
  pointer-events: auto;
}

.wx-confirm__msg {
  flex: none;
  margin: 0;
  max-width: 100%;
  color: #302719;
  font-size: min(3cqh, 15px);
  line-height: 1.5;
  text-align: center;
  word-break: break-word;
  white-space: pre-line;
}

.wx-confirm__card {
  --ornate-info-card-width: 92%;
  margin-top: 0.8cqh;
}

.wx-confirm__bullets {
  margin: 0;
  padding-left: 16px;
  color: #302719;
  font-size: min(2.4cqh, 13px);
  line-height: 1.45;
}

.wx-confirm-fade-enter-active,
.wx-confirm-fade-leave-active {
  transition: opacity var(--hk-motion-micro) var(--hk-ease-standard);
}

.wx-confirm-fade-enter-from,
.wx-confirm-fade-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .wx-confirm-fade-enter-active,
  .wx-confirm-fade-leave-active {
    transition: none;
  }
}
</style>
