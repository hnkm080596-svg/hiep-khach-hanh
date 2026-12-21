<script setup lang="ts">
// Unified bare calligraphic UTM Ong Do word projection in warm metallic gold (Style P1: zero circular disc, zero chips).
import { computed } from 'vue'
import type { WuxiaProjectionKind } from '@/ui/wuxiaCalligraphyProjection'

const props = withDefaults(
  defineProps<{
    word: string
    kind?: WuxiaProjectionKind
    projKey?: string
    fullLabel?: string
    precededByText?: boolean
  }>(),
  {
    kind: undefined,
    projKey: undefined,
    fullLabel: undefined,
    precededByText: false,
  },
)

const hasInlineDBar = computed(() => props.precededByText && props.word.startsWith('\u0110'))
</script>

<template>
  <span
    class="wx-gold-word"
    :class="{ 'wx-gold-word--dbar-inline': hasInlineDBar }"
    :data-proj-kind="kind"
    :data-proj-key="projKey"
    :title="fullLabel || undefined"
    :aria-label="fullLabel || word"
  >{{ word }}</span>
</template>

<style scoped>
.wx-gold-word {
  display: inline-block;
  font-family: var(--pc-font-title, 'UTM OngDoGia', 'PC Paper Serif', serif);
  font-weight: 400;
  font-style: normal;
  font-size: 1.46em;
  line-height: 1.28;
  vertical-align: baseline;
  letter-spacing: 0.01em;
  white-space: nowrap;
  padding: 0.22em 0.22em 0.16em 0.26em;
  margin: -0.22em -0.20em -0.16em -0.26em;
  background: var(--wx-callig-bg, linear-gradient(180deg, #fcf1c6 0%, #e8c26e 52%, #ba8734 100%));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  -webkit-text-fill-color: transparent;
  text-shadow: none;
  filter: var(--wx-callig-shadow, drop-shadow(0 1px 1.4px rgba(0, 0, 0, 0.92)));
}

.wx-gold-word--dbar-inline {
  margin-left: -0.02em;
}
</style>
