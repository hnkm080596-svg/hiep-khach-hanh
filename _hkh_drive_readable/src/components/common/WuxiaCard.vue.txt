<script setup lang="ts">
// Chamfered card framed by 9-slice character-card art with seamless Model-B top-inner title (Owner 19).
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'
import WuxiaCardTitle from './WuxiaCardTitle.vue'

withDefaults(
  defineProps<{
    title?: string
    frameSrc?: string
    as?: 'div' | 'section' | 'article' | 'aside' | 'ul'
    tone?: 'dark' | 'paper'
  }>(),
  {
    title: undefined,
    frameSrc: undefined,
    as: 'section',
    tone: 'dark',
  },
)

const defaultFrame = wuxiaControlUrl('character-card-nine-slice-v2')
</script>

<template>
  <component
    :is="as"
    class="wx-card"
    :class="{
      'wx-card--titled': Boolean(title) || Boolean($slots.title),
      'wx-card--paper': tone === 'paper',
    }"
  >
    <component :is="as === 'ul' ? 'li' : 'span'" class="wx-card__fill" aria-hidden="true" />
    <component
      :is="as === 'ul' ? 'li' : 'span'"
      class="wx-card__frame"
      :style="{ borderImageSource: `url('${frameSrc ?? defaultFrame}')` }"
      aria-hidden="true"
    />
    <slot />
    <div v-if="title || $slots.title" class="wx-card__title">
      <slot name="title">
        <WuxiaCardTitle :label="title ?? ''" :tone="tone" />
      </slot>
    </div>
  </component>
</template>

<style scoped>
.wx-card {
  --wx-card-frame-top: 0px;
  --wx-card-inner-top: calc(var(--wx-card-frame-top) + 7px);
  --wx-card-inner-side: 4px;
  --wx-card-inner-bottom: 8px;
  box-sizing: border-box;
  position: relative;
  isolation: isolate;
  min-width: 0;
  min-height: 0;
  padding: 14px 16px;
  border: 0;
  background: transparent;
  color: #f3e4c4;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  clip-path: inset(5.1px 2.1px 5.7px 2.2px round 6px);
}

.wx-card > .wx-card__frame {
  box-sizing: border-box;
  position: absolute;
  inset: var(--wx-card-frame-top) 0 0;
  z-index: -1;
  pointer-events: none;
  clip-path: inset(5.1px 2.1px 5.7px 2.2px round 6px);
  border: 15px solid transparent;
  border-image-slice: var(--wx-card-frame-slice, 160);
  border-image-width: var(--wx-card-frame-width, 15px);
  border-image-repeat: stretch;
}

.wx-card > .wx-card__fill {
  position: absolute;
  inset: var(--wx-card-inner-top) var(--wx-card-inner-side) var(--wx-card-inner-bottom);
  z-index: -2;
  pointer-events: none;
  background: rgba(9, 14, 11, 0.88);
  clip-path: polygon(
    9px 0,
    calc(100% - 9px) 0,
    100% 9px,
    100% calc(100% - 9px),
    calc(100% - 9px) 100%,
    9px 100%,
    0 calc(100% - 9px),
    0 9px
  );
}

.wx-card--paper {
  color: #2c1e0e;
}

.wx-card--paper > .wx-card__fill {
  background: rgba(244, 231, 204, 0.94);
}

.wx-card--titled {
  --wx-card-frame-top: 0px;
  padding: 36px 16px 14px;
}

.wx-card__title {
  position: absolute;
  top: 11px;
  left: 16px;
  right: 16px;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
</style>
