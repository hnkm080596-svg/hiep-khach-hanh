<script setup lang="ts">
// Full ornate scroll dialog shell keeping native 778:625 aspect, crest banner, badge, and diamond close button (Owner 19).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { wuxiaDialogUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    title?: string
    titleId?: string
    badge?: 'alert' | 'info' | 'none'
    showClose?: boolean
    closeLabel?: string
    width?: string
  }>(),
  {
    title: undefined,
    titleId: undefined,
    badge: 'none',
    showClose: false,
    closeLabel: undefined,
    width: undefined,
  },
)

const emit = defineEmits<{ (e: 'close'): void }>()
const { t } = useI18n()

const frameUrl = wuxiaDialogUrl('dialog-frame-ornate-v1')
const bannerUrl = wuxiaDialogUrl('title-banner-crest-v1')
const closeUrl = wuxiaDialogUrl('button-close-v1')
const badgeUrl = computed(() => {
  if (props.badge === 'alert') return wuxiaDialogUrl('badge-alert-v1')
  if (props.badge === 'info') return wuxiaDialogUrl('badge-info-v1')
  return undefined
})
const resolvedCloseLabel = computed(() => props.closeLabel ?? t('common.close'))
const dialogStyle = computed(() => (props.width ? { width: props.width } : undefined))
</script>

<template>
  <div class="wx-ornate-dialog" :style="dialogStyle" tabindex="-1">
    <img class="wx-ornate-dialog__frame" :src="frameUrl" alt="" aria-hidden="true" draggable="false" />
    <div class="wx-ornate-dialog__chrome">
      <header v-if="title" class="wx-ornate-dialog__titleband">
        <img class="wx-ornate-dialog__titleband-art" :src="bannerUrl" alt="" aria-hidden="true" draggable="false" />
        <h3 :id="titleId" class="wx-ornate-dialog__title">{{ title }}</h3>
      </header>
      <img
        v-if="badgeUrl"
        class="wx-ornate-dialog__badge"
        :src="badgeUrl"
        alt=""
        aria-hidden="true"
        draggable="false"
      />
      <div class="wx-ornate-dialog__body"><slot /></div>
      <footer v-if="$slots.actions" class="wx-ornate-dialog__actions"><slot name="actions" /></footer>
    </div>
    <button
      v-if="showClose"
      type="button"
      class="wx-ornate-dialog__close"
      :aria-label="resolvedCloseLabel"
      @click="emit('close')"
    >
      <img :src="closeUrl" alt="" aria-hidden="true" draggable="false" />
    </button>
  </div>
</template>

<style scoped>
.wx-ornate-dialog {
  position: relative;
  isolation: isolate;
  width: min(560px, 94%);
  aspect-ratio: 778 / 625;
  container-type: size;
  color: #302719;
  font-family: var(--hk-font-ui);
  outline: none;
  pointer-events: auto;
}

.wx-ornate-dialog__frame {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}

.wx-ornate-dialog__chrome {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.wx-ornate-dialog__titleband {
  position: relative;
  flex: none;
  width: 66%;
  margin-top: 3.1%;
}

.wx-ornate-dialog__titleband-art {
  display: block;
  width: 100%;
}

.wx-ornate-dialog__title {
  position: absolute;
  left: 6%;
  right: 6%;
  top: 63%;
  transform: translateY(-50%);
  margin: 0;
  font-family: var(--hk-font-display);
  font-weight: 700;
  font-size: min(4.3cqh, 23px);
  letter-spacing: 0.03em;
  line-height: 1.32;
  padding-block: 2px;
  text-align: center;
  color: #3a2c14;
  text-shadow: 0 1px 0 rgba(255, 244, 214, 0.55);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wx-ornate-dialog__badge {
  flex: none;
  height: 21cqh;
  margin-top: 1%;
  pointer-events: none;
  user-select: none;
}

.wx-ornate-dialog__body {
  flex: 1 1 auto;
  min-height: 0;
  width: 68%;
  margin-top: 0.8%;
  display: flex;
  flex-direction: column;
  align-items: center;
  overflow: hidden;
}

.wx-ornate-dialog__actions {
  flex: none;
  height: var(--ornate-actions-h, 17cqh);
  margin-bottom: 0.8cqh;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4cqw;
}

.wx-ornate-dialog__close {
  position: absolute;
  top: 9.2%;
  right: 1.8%;
  z-index: 2;
  width: 9.4%;
  aspect-ratio: 103 / 105;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
  transition: transform var(--hk-motion-micro) var(--hk-ease-standard);
}

.wx-ornate-dialog__close img {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.wx-ornate-dialog__close:hover {
  transform: scale(1.06);
}

.wx-ornate-dialog__close:active {
  transform: scale(0.96);
}

.wx-ornate-dialog__close:focus-visible {
  outline: 2px solid var(--hk-gold-bright, #e8c35a);
  outline-offset: 2px;
  border-radius: 10px;
}
</style>
