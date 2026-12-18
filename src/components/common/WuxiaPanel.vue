<script setup lang="ts">
// Shared framed panel surface matching tutienidle GamePanel parchment or Huyen Kim dark lacquer (Owner 19).
import { computed } from 'vue'
import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import { wuxiaSourceUrl } from '@/ui/wuxiaChrome'
import { wuxiaVar } from '@/ui/wuxiaTokens'
import InkNineSlice from './InkNineSlice.vue'
import WuxiaHelpButton from './WuxiaHelpButton.vue'

const props = withDefaults(
  defineProps<{
    title?: string
    subtitle?: string
    variant?: 'dark' | 'paper'
    chromeId?: string
    frameChromeId?: string
    titleId?: string
    helpTooltip?: WuxiaTooltipPayload | null
    helpTestId?: string
  }>(),
  {
    title: undefined,
    subtitle: undefined,
    variant: 'dark',
    chromeId: 'surface-m-panel',
    frameChromeId: 'frame-m-modal',
    titleId: undefined,
    helpTooltip: null,
    helpTestId: undefined,
  },
)

const paperBackdrop = wuxiaSourceUrl('shared-paper-page-v1')
const paperStyle = computed(() =>
  props.variant === 'paper'
    ? {
        '--wx-panel-text': '#302519',
        backgroundImage: `url('${paperBackdrop}')`,
      }
    : {
        '--wx-panel-text': wuxiaVar('textPrimary'),
      },
)
</script>

<template>
  <section
    class="wx-panel"
    :class="variant === 'paper' ? 'wx-panel--paper' : 'wx-panel--dark'"
    :style="paperStyle"
  >
    <template v-if="variant === 'dark'">
      <InkNineSlice :chrome-id="chromeId" layer="surface" />
      <InkNineSlice :chrome-id="frameChromeId" layer="frame" :thickness="18" />
    </template>
    <header v-if="title || $slots.header || helpTooltip" class="wx-panel__head">
      <slot name="header">
        <div class="wx-panel__heading">
          <h3 :id="titleId" class="wx-panel__title">{{ title }}</h3>
          <p v-if="subtitle" class="wx-panel__subtitle">{{ subtitle }}</p>
        </div>
      </slot>
      <div v-if="$slots.actions || helpTooltip" class="wx-panel__actions">
        <WuxiaHelpButton
          v-if="helpTooltip"
          :tooltip="helpTooltip"
          :variant="variant"
          :test-id="helpTestId"
        />
        <slot name="actions" />
      </div>
      <div v-if="variant === 'paper'" class="wx-panel__line" aria-hidden="true" />
    </header>
    <div class="wx-panel__body">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="wx-panel__footer">
      <slot name="footer" />
    </footer>
  </section>
</template>

<style scoped>
.wx-panel {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  color: var(--wx-panel-text);
  overflow: hidden;
}

.wx-panel--dark {
  padding: 20px 24px;
  border-radius: var(--hk-radius-md);
  background: var(--hk-surface-raised);
}

.wx-panel--paper {
  padding: 12px 10px 10px;
  border: 3px double #b28a43;
  background-color: #f2e4c8;
  background-position: center;
  background-size: cover;
  background-repeat: no-repeat;
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.52);
  font-family: var(--hk-font-display);
}

.wx-panel__head {
  position: relative;
  z-index: 3;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  margin-bottom: 12px;
}

.wx-panel--dark .wx-panel__head {
  border-bottom: 1px solid rgba(178, 138, 67, 0.35);
}

.wx-panel--paper .wx-panel__head {
  min-height: 58px;
  align-items: flex-start;
  padding: 0 4px 0;
  margin-bottom: 6px;
  flex-shrink: 0;
}

.wx-panel__heading {
  position: relative;
  z-index: 2;
}

.wx-panel__actions {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding-top: 2px;
}

.wx-panel__line {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 33.333%;
  z-index: 1;
  height: 1px;
  background: #b28a43;
  pointer-events: none;
}

.wx-panel__title {
  position: relative;
  z-index: 2;
  margin: 0;
  font-family: var(--hk-font-display);
  font-weight: 400;
  line-height: 1.12;
}

.wx-panel--dark .wx-panel__title {
  font-size: 26px;
  color: var(--hk-gold-bright);
}

.wx-panel--paper .wx-panel__title,
.wx-panel--paper :deep(.wx-panel__title) {
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-weight: 400;
  font-size: 46px;
  line-height: 49px;
  color: #302519;
}

.wx-panel__subtitle {
  margin: 2px 0 0;
  font-family: var(--hk-font-ui);
  font-size: 13px;
}

.wx-panel--dark .wx-panel__subtitle {
  color: var(--hk-text-secondary);
}

.wx-panel--paper .wx-panel__subtitle {
  color: #6b5330;
}

.wx-panel__body {
  position: relative;
  z-index: 3;
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.wx-panel__footer {
  position: relative;
  z-index: 3;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 12px;
  margin-top: 10px;
  border-top: 1px solid rgba(178, 138, 67, 0.25);
}
</style>
