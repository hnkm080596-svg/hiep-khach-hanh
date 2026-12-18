<script setup lang="ts">
// Reusable 9-slice Wuxia UI chrome layer backed by wuxiaChrome.ts with pure CSS token fallback.
import { computed, type CSSProperties } from 'vue'
import { chromeSlice, WUXIA_CHROME } from '@/ui/wuxiaChrome'
import { wuxiaVar } from '@/ui/wuxiaTokens'

const props = withDefaults(
  defineProps<{
    chromeId?: string
    layer?: 'surface' | 'frame'
    opacity?: number
    thickness?: number
  }>(),
  {
    chromeId: 'surface-m-panel',
    layer: 'surface',
    opacity: 1,
    thickness: undefined,
  },
)

const sliceInfo = computed(() => chromeSlice(props.chromeId))
const meta = computed(() => WUXIA_CHROME[props.chromeId])

const styleObj = computed<CSSProperties>(() => {
  const vars: CSSProperties = {
    zIndex: props.layer === 'frame' ? 2 : 0,
    opacity: String(props.opacity),
    backgroundColor: meta.value?.center === 'transparent' ? 'transparent' : wuxiaVar('surfaceRaised'),
    borderColor: wuxiaVar('borderMuted'),
  }
  const c = sliceInfo.value
  const m = meta.value
  if (!c || !m) return vars

  const pct = (v: number, total: number): string => `${Number(((v / total) * 100).toFixed(4))}%`
  const fill = m.center === 'transparent' ? '' : ' fill'
  const slice = `${pct(c.slices.top, m.sourceHeight)} ${pct(c.slices.right, m.sourceWidth)} ${pct(c.slices.bottom, m.sourceHeight)} ${pct(c.slices.left, m.sourceWidth)}${fill}`
  const wTop = props.thickness ?? Math.min(c.slices.top, 28)
  const wRight = props.thickness ?? Math.min(c.slices.right, 28)
  const wBottom = props.thickness ?? Math.min(c.slices.bottom, 28)
  const wLeft = props.thickness ?? Math.min(c.slices.left, 28)

  return {
    ...vars,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderWidth: '1px',
    borderImageSource: `image-set(url("${c.url1x}") 1x, url("${c.url2x}") 2x)`,
    borderImageSlice: slice,
    borderImageWidth: `${wTop}px ${wRight}px ${wBottom}px ${wLeft}px`,
    borderImageRepeat: m.edgeMode === 'tile' ? 'round' : 'stretch',
    borderImageOutset: '0',
  }
})
</script>

<template>
  <span class="wx-nine-slice" :style="styleObj" aria-hidden="true" />
</template>

<style scoped>
.wx-nine-slice {
  position: absolute;
  inset: 0;
  pointer-events: none;
  border-radius: inherit;
}
</style>
