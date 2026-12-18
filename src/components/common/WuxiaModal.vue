<script setup lang="ts">
// Accessible modal dialog shell wrapping 1:1 WuxiaPanel (parchment GamePanel or dark lacquer) (Owner 19).
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDialogFocus } from '@/composables/useDialogFocus'
import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import WuxiaPanel from './WuxiaPanel.vue'
import WuxiaTabButton from './WuxiaTabButton.vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    subtitle?: string
    variant?: 'dark' | 'paper'
    width?: string
    height?: string
    closeOnBackdrop?: boolean
    showClose?: boolean
    zIndex?: number
    helpTooltip?: WuxiaTooltipPayload | null
    helpTestId?: string
  }>(),
  {
    subtitle: undefined,
    variant: 'dark',
    width: 'min(880px, 94%)',
    height: 'auto',
    closeOnBackdrop: true,
    showClose: true,
    zIndex: 40,
    helpTooltip: null,
    helpTestId: undefined,
  },
)

const emit = defineEmits<{ (e: 'close'): void }>()
const { t } = useI18n()
const titleId = useId()
const cardRef = ref<HTMLElement | null>(null)

useDialogFocus(cardRef, computed(() => props.open), {
  onEscape: () => emit('close'),
})

function onBackdropClick(): void {
  if (props.closeOnBackdrop) emit('close')
}
</script>

<template>
  <Transition name="wx-modal-fade">
    <div v-if="open" class="wx-modal-backdrop" :style="{ zIndex }" @click.self="onBackdropClick">
      <div
        ref="cardRef"
        class="wx-modal-frame"
        :style="{ width, height }"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
      >
        <WuxiaPanel
          :variant="variant"
          :title="title"
          :subtitle="subtitle"
          :title-id="titleId"
          :help-tooltip="helpTooltip"
          :help-test-id="helpTestId"
          class="wx-modal-panel"
        >
          <template #actions>
            <WuxiaTabButton
              v-if="showClose"
              data-testid="wx-modal-close"
              @click="emit('close')"
            >
              {{ t('common.close') }}
            </WuxiaTabButton>
          </template>
          <div class="wx-modal-scroll">
            <slot />
          </div>
          <template v-if="$slots.footer" #footer>
            <slot name="footer" />
          </template>
        </WuxiaPanel>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.wx-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: var(--wx-modal-backdrop-bg, rgba(8, 12, 10, 0.8));
  pointer-events: auto;
}

.wx-modal-frame {
  max-height: calc(100% - 16px);
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  outline: none;
  box-shadow: 0 20px 56px var(--hk-shadow-high);
}

.wx-modal-panel {
  width: 100%;
  height: 100%;
  min-height: 0;
}

.wx-modal-scroll {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.wx-modal-fade-enter-active,
.wx-modal-fade-leave-active {
  transition: opacity var(--hk-motion-micro) var(--hk-ease-standard);
}

.wx-modal-fade-enter-from,
.wx-modal-fade-leave-to {
  opacity: 0;
}
</style>
