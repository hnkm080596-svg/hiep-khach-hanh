<script setup lang="ts">
// Top-level runtime error boundary built 1:1 on WuxiaOrnateDialog with recovery actions (Owner 19).
import { onErrorCaptured, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaOrnateButton from '@/components/common/WuxiaOrnateButton.vue'
import WuxiaOrnateDialog from '@/components/common/WuxiaOrnateDialog.vue'
import WuxiaOrnateDivider from '@/components/common/WuxiaOrnateDivider.vue'

const emit = defineEmits<{ (e: 'returnToTitle'): void; (e: 'retry'): void }>()
const { t } = useI18n()
const titleId = useId()

const capturedError = ref<string | null>(null)
const resetNonce = ref(0)
let boundaryMounted = false

onMounted(() => {
  boundaryMounted = true
})

onErrorCaptured((err) => {
  const msg = err instanceof Error ? err.message : String(err)
  if (boundaryMounted) {
    capturedError.value = msg
  } else {
    queueMicrotask(() => {
      capturedError.value = msg
    })
  }
  return false
})

function handleRetry(): void {
  capturedError.value = null
  resetNonce.value += 1
  emit('retry')
}

function handleReturnToTitle(): void {
  capturedError.value = null
  resetNonce.value += 1
  emit('returnToTitle')
}
</script>

<template>
  <div
    v-if="capturedError"
    key="error-fallback"
    class="wx-error-backdrop"
    role="alert"
    data-testid="error-boundary-fallback"
  >
    <WuxiaOrnateDialog
      :title="t('errorBoundary.title')"
      :title-id="titleId"
      badge="alert"
      width="min(620px, 94vw)"
      role="alertdialog"
      aria-modal="true"
      :aria-labelledby="titleId"
    >
      <p class="wx-error-subtitle">{{ t('errorBoundary.subtitle') }}</p>
      <WuxiaOrnateDivider />
      <p class="wx-error-detail" data-testid="error-boundary-message">{{ capturedError }}</p>

      <template #actions>
        <WuxiaOrnateButton
          variant="gold"
          data-testid="error-boundary-retry"
          @click="handleRetry"
        >
          {{ t('errorBoundary.retry') }}
        </WuxiaOrnateButton>
        <WuxiaOrnateButton
          variant="dark"
          data-testid="error-boundary-title"
          @click="handleReturnToTitle"
        >
          {{ t('errorBoundary.returnToTitle') }}
        </WuxiaOrnateButton>
      </template>
    </WuxiaOrnateDialog>
  </div>
  <div v-else :key="`pass-${resetNonce}`" class="wx-error-passthrough">
    <slot />
  </div>
</template>

<style scoped>
.wx-error-passthrough {
  display: contents;
}

.wx-error-backdrop {
  position: fixed;
  inset: 0;
  z-index: 80;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: radial-gradient(circle at center, rgba(16, 26, 20, 0.92), rgba(7, 10, 8, 0.98));
}

.wx-error-subtitle {
  margin: 0;
  color: #302719;
  font-size: min(2.8cqh, 14px);
  line-height: 1.45;
  text-align: center;
}

.wx-error-detail {
  margin: 1cqh 0 0;
  padding: 8px 12px;
  max-width: 100%;
  border-radius: var(--hk-radius-sm);
  border: 1px solid rgba(139, 53, 39, 0.45);
  background: rgba(36, 26, 15, 0.08);
  color: #5b1d13;
  font-family: var(--hk-font-mono);
  font-size: min(2.2cqh, 12px);
  line-height: 1.45;
  text-align: center;
  word-break: break-word;
}
</style>
