<script setup lang="ts">
// Renders inline text with unified word-only metallic gold UTM Ong Do calligraphy projections (Style P1).
// Glues immediately adjacent brackets/punctuation to the gold word to prevent orphaned line wraps.
import { computed } from 'vue'
import {
  tokenizeWuxiaProjectionText,
  type WuxiaProjectionToken,
} from '@/ui/wuxiaCalligraphyProjection'
import WuxiaCalligraphyWord from './WuxiaCalligraphyWord.vue'

const props = withDefaults(
  defineProps<{
    text: string
    precededByText?: boolean
    literal?: boolean
  }>(),
  {
    precededByText: false,
    literal: false,
  },
)

type RichRenderItem =
  | { readonly type: 'text'; readonly text: string }
  | ({
      readonly type: 'word'
      readonly precededByText: boolean
      readonly leadingPunct: string
      readonly trailingPunct: string
    } & WuxiaProjectionToken)

const LEADING_PUNCT_RE = /^(.*?)([(\[]+)$/s
const TRAILING_PUNCT_RE = /^([,.:;)\]?!\u2026]+)(.*)$/s

const items = computed<readonly RichRenderItem[]>(() => {
  if (props.literal) return props.text ? [{ type: 'text', text: props.text }] : []
  const raw = tokenizeWuxiaProjectionText(props.text)
  const out: RichRenderItem[] = []
  for (let i = 0; i < raw.length; i += 1) {
    const seg = raw[i]!
    if (seg.type === 'text') {
      out.push(seg)
      continue
    }
    let leadingPunct = ''
    let precededByText = props.precededByText
    const prevOut = out[out.length - 1]
    if (prevOut !== undefined) {
      if (prevOut.type === 'word') {
        precededByText = true
      } else {
        const lm = LEADING_PUNCT_RE.exec(prevOut.text)
        if (lm) {
          leadingPunct = lm[2]!
          const beforeLead = lm[1]!
          if (beforeLead.length > 0) out[out.length - 1] = { type: 'text', text: beforeLead }
          else out.pop()
          precededByText = true
        } else {
          const isBlankPrefix = out.length === 1 && /^\s*$/.test(prevOut.text)
          precededByText = props.precededByText || (!isBlankPrefix && !/\n\s*$/.test(prevOut.text))
        }
      }
    }
    let trailingPunct = ''
    const next = raw[i + 1]
    if (next && next.type === 'text') {
      const m = TRAILING_PUNCT_RE.exec(next.text)
      if (m) {
        trailingPunct = m[1]!
        const rest = m[2]!
        out.push({ ...seg, precededByText, leadingPunct, trailingPunct })
        if (rest.length > 0) out.push({ type: 'text', text: rest })
        i += 1
        continue
      }
    }
    out.push({ ...seg, precededByText, leadingPunct, trailingPunct })
  }
  return out
})
</script>

<template>
  <template v-for="(item, idx) in items" :key="idx">
    <span v-if="item.type === 'word' && (item.leadingPunct || item.trailingPunct)" class="wx-gold-glue">{{ item.leadingPunct }}<WuxiaCalligraphyWord
      :word="item.word"
      :kind="item.kind"
      :proj-key="item.key"
      :full-label="item.fullLabel"
      :preceded-by-text="item.precededByText"
    />{{ item.trailingPunct }}</span>
    <WuxiaCalligraphyWord
      v-else-if="item.type === 'word'"
      :word="item.word"
      :kind="item.kind"
      :proj-key="item.key"
      :full-label="item.fullLabel"
      :preceded-by-text="item.precededByText"
    />
    <template v-else>{{ item.text }}</template>
  </template>
</template>

<style scoped>
.wx-gold-glue {
  white-space: nowrap;
}
</style>
