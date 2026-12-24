<script setup lang="ts">
// Ornate skill tree node mirroring E:\tutienidle SkillPaperNode.vue using wuxia-ui frames and V3 timed study rings.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useTooltip, type WuxiaTooltipLine, type WuxiaTooltipResourceRow } from '@/composables/useTooltip'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'
import { NODE_GROOVE_R, NODE_ICON_FIT, type NodeFrameKind } from './tamPhapTreeVisuals'

const props = defineProps<{
  nodeId: string
  status: 'learned' | 'learning' | 'available' | 'locked'
  unlocked?: boolean
  selected: boolean
  canStartNow: boolean
  frameKind: NodeFrameKind
  iconUrl: string
  label: string
  subText: string
  tooltipTitle: string
  tooltipDesc: string
  tooltipDescLines?: readonly WuxiaTooltipLine[]
  tooltipBadge?: string
  tooltipResourcesTitle?: string
  tooltipResources?: readonly WuxiaTooltipResourceRow[]
  learningProgress: { readonly progressPct: number; readonly remainingSec: number } | null
}>()

const emit = defineEmits<{ (e: 'select', nodeId: string): void }>()
const { showTooltip, hideTooltip } = useTooltip()

const bursting = ref(false)
let burstFallbackTimer: ReturnType<typeof setTimeout> | null = null

function clearBurstTimer(): void {
  if (burstFallbackTimer !== null) {
    clearTimeout(burstFallbackTimer)
    burstFallbackTimer = null
  }
}

function onBurstEnd(): void {
  clearBurstTimer()
  bursting.value = false
}

watch(
  () => props.status,
  (next, prev) => {
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (prev && prev !== 'learned' && next === 'learned' && !reduced) {
      bursting.value = true
      clearBurstTimer()
      burstFallbackTimer = setTimeout(onBurstEnd, 700)
    }
  },
)

onBeforeUnmount(() => {
  clearBurstTimer()
  hideTooltip()
})

onDeactivated(() => {
  hideTooltip()
})

const frameUrl = computed(() => wuxiaControlUrl(`skill-node-${props.frameKind}-v1`))
const iconFitStyle = computed(() => ({ '--i-size': `${NODE_ICON_FIT[props.frameKind]}%` }))
const grooveR = computed(() => NODE_GROOVE_R[props.frameKind] ?? 33.3)
const isSelfFramedSeal = computed(() => props.iconUrl.includes('/wuxia-seals/'))
const isMedallion = computed(
  () =>
    props.iconUrl.includes('/wuxia-skills/skill_') ||
    props.iconUrl.includes('/icons/passives/') ||
    props.iconUrl.includes('/icons/nodes/'),
)

function onEnter(event: MouseEvent | FocusEvent): void {
  showTooltip(event.currentTarget as HTMLElement, {
    title: props.tooltipTitle,
    badge: props.tooltipBadge,
    description: props.tooltipDesc,
    descriptionLines: props.tooltipDescLines,
    resourcesTitle: props.tooltipResourcesTitle,
    resources: props.tooltipResources,
  })
}
</script>

<template>
  <button
    type="button"
    class="skill-node"
    :class="[
      `skill-node--${frameKind}`,
      `skill-node--${status}`,
      { selected, bursting, 'is-unlocked': Boolean(unlocked) },
    ]"
    :data-node-id="nodeId"
    :data-testid="`tp-node-${nodeId}`"
    :aria-pressed="selected"
    :aria-label="`${label} - ${subText}`"
    @click="emit('select', nodeId)"
    @mouseenter="onEnter"
    @mouseleave="hideTooltip"
    @focus="onEnter"
    @blur="hideTooltip"
  >
    <span class="skill-node-disc" :style="iconFitStyle">
      <img
        class="skill-node-icon"
        :class="{ 'is-seal': isSelfFramedSeal, 'is-medallion': isMedallion }"
        :src="iconUrl"
        :alt="label"
      />
      <img class="skill-node-frame" :src="frameUrl" alt="" />

      <svg v-if="selected" class="skill-node-streak" viewBox="0 0 100 100" aria-hidden="true">
        <circle class="tail-far" cx="50" cy="50" :r="grooveR" pathLength="100" />
        <circle class="tail-near" cx="50" cy="50" :r="grooveR" pathLength="100" />
        <circle class="head" cx="50" cy="50" :r="grooveR" pathLength="100" />
      </svg>

      <svg
        v-if="status === 'learning' && learningProgress"
        class="skill-node-learning"
        viewBox="0 0 100 100"
        aria-hidden="true"
      >
        <circle class="learning-track" cx="50" cy="50" :r="grooveR" pathLength="100" />
        <circle
          class="learning-fill"
          cx="50"
          cy="50"
          :r="grooveR"
          pathLength="100"
          :stroke-dasharray="`${learningProgress.progressPct} 100`"
        />
      </svg>

      <svg v-if="status === 'available' && canStartNow" class="skill-node-can" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1 L15 13 L8 10 L1 13 Z" />
      </svg>

      <span v-if="bursting" class="skill-node-burst" aria-hidden="true" @animationend="onBurstEnd" />

      <span v-if="status === 'locked'" class="skill-node-lock" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <rect x="5" y="10" width="14" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
          <circle cx="12" cy="14" r="1" />
        </svg>
      </span>
    </span>

    <span class="sr-only">{{ label }} - {{ subText }}</span>
  </button>
</template>

<style scoped>
.skill-node { --node-size: 64px; position: relative; display: grid; place-items: center; width: var(--node-size); height: var(--node-size); padding: 0; border: 0; background: none; color: #f3e4c4; font-family: inherit; cursor: pointer; }
.skill-node--parent { --node-size: 80px; }
.skill-node--main, .skill-node--keystone { --node-size: 68px; }
.skill-node--passive { --node-size: 66px; }
.skill-node-disc { position: relative; display: grid; place-items: center; width: var(--node-size); height: var(--node-size); pointer-events: none; }
.skill-node-disc::before { content: ''; position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: var(--i-size, 66%); height: var(--i-size, 66%); border-radius: 50%; background: #1c231e; z-index: 0; }
.skill-node-icon { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: var(--i-size, 66%); height: var(--i-size, 66%); padding: 7%; box-sizing: border-box; object-fit: contain; z-index: 0; transition: transform 150ms ease, filter 150ms ease, opacity 150ms ease; }
.skill-node-icon.is-seal { padding: 0; transform: translate(-50%, -50%) scale(1.16); clip-path: circle(41% at 50% 50%); }
.skill-node-icon.is-medallion { padding: 4%; object-fit: contain; transform: translate(-50%, -50%) scale(1.06); clip-path: circle(49% at 50% 50%); }
.skill-node-frame { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; pointer-events: none; z-index: 1; transition: filter 150ms ease, transform 150ms ease; filter: drop-shadow(0 3px 3px rgba(24, 16, 6, 0.55)); }
.skill-node-streak { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; animation: node-streak-spin 1.5s linear infinite; }
.skill-node-streak circle { fill: none; stroke-linecap: round; }
.skill-node-streak .tail-far { stroke: #d4983d; stroke-width: 1.2; opacity: 0.4; stroke-dasharray: 9 91; }
.skill-node-streak .tail-near { stroke: #ffd17a; stroke-width: 1.8; opacity: 0.75; stroke-dasharray: 12 88; stroke-dashoffset: -9; filter: drop-shadow(0 0 1px #ffb84d); }
.skill-node-streak .head { stroke: #fff3c4; stroke-width: 3; stroke-dasharray: 4 96; stroke-dashoffset: -21; filter: drop-shadow(0 0 2px #ffe08a) drop-shadow(0 0 4px #ffb84d); }
@keyframes node-streak-spin { from { transform: rotate(-90deg); } to { transform: rotate(270deg); } }
.skill-node-learning { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; transform: rotate(-90deg); }
.skill-node-learning .learning-track { fill: none; stroke: rgba(212, 166, 74, 0.22); stroke-width: 6; }
.skill-node-learning .learning-fill { fill: none; stroke: #ffe9a3; stroke-width: 6.5; stroke-linecap: round; filter: drop-shadow(0 0 4px #ffb84d) drop-shadow(0 0 9px #d4983d); transition: stroke-dasharray 240ms linear; }
.skill-node-can { position: absolute; top: -7px; left: 50%; width: 14px; height: 14px; pointer-events: none; z-index: 2; fill: #7ee787; stroke: #1d5c33; stroke-width: 1; filter: drop-shadow(0 0 4px #58d68dcc); animation: node-can-bounce 1.1s ease-in-out infinite; }
@keyframes node-can-bounce { 0%, 100% { transform: translate(-50%, 0); opacity: 0.82; } 50% { transform: translate(-50%, -4px); opacity: 1; } }
.skill-node-lock { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; z-index: 2; color: #f0dfba; }
.skill-node-lock svg { width: 36%; height: 36%; filter: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.85)); }
.skill-node-burst { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: var(--i-size, 66%); height: var(--i-size, 66%); border-radius: 50%; pointer-events: none; z-index: 2; background: radial-gradient(circle, #fff9e6 0%, #ffd97a 45%, rgba(255, 217, 122, 0) 72%); animation: node-burst-flash 0.55s ease-out forwards; }
@keyframes node-burst-flash { 0% { transform: translate(-50%, -50%) scale(0.55); opacity: 0; } 22% { opacity: 0.95; } 100% { transform: translate(-50%, -50%) scale(1.7); opacity: 0; } }
.bursting .skill-node-disc { animation: node-pop 0.45s ease-out; }
@keyframes node-pop { 0% { transform: scale(1); } 35% { transform: scale(1.13); } 100% { transform: scale(1); } }
.skill-node--learned .skill-node-disc::after { content: ''; position: absolute; inset: 2%; border-radius: 50%; pointer-events: none; z-index: 1; box-shadow: 0 0 7px 1px rgba(233, 190, 105, 0.35), inset 0 0 9px rgba(233, 190, 105, 0.22); }
.skill-node--learning .skill-node-frame { filter: brightness(1.15) drop-shadow(0 0 7px rgba(245, 190, 79, 0.72)); }
.selected .skill-node-frame { filter: brightness(1.18) drop-shadow(0 0 5px #d8ab5599); }
.skill-node--available .skill-node-icon { filter: grayscale(0.75) brightness(0.72); opacity: 0.75; }
.skill-node--available .skill-node-frame { filter: saturate(0.55) brightness(0.8); }
.skill-node--available.is-unlocked .skill-node-icon { filter: none; opacity: 1; }
.skill-node--available.is-unlocked .skill-node-frame { filter: drop-shadow(0 0 5px rgba(233, 190, 105, 0.48)); }
.skill-node--locked .skill-node-icon { filter: grayscale(1) brightness(0.42); opacity: 0.45; }
.skill-node--locked .skill-node-frame { filter: saturate(0.2) brightness(0.52); }
.skill-node:not(.skill-node--locked):hover .skill-node-icon { transform: translate(-50%, -50%) scale(1.08); }
.skill-node:not(.skill-node--locked):hover .skill-node-icon.is-seal { transform: translate(-50%, -50%) scale(1.22); }
.skill-node:not(.skill-node--locked):hover .skill-node-icon.is-medallion { transform: translate(-50%, -50%) scale(1.11); }
.skill-node:not(.skill-node--locked):hover .skill-node-frame { filter: brightness(1.3) drop-shadow(0 0 5px #ffd17a) drop-shadow(0 0 8px #d4983d70); }
.skill-node--available:hover .skill-node-icon { filter: grayscale(0.3) brightness(0.95); opacity: 0.92; }
.skill-node:not(.skill-node--locked):active .skill-node-icon { transform: translate(-50%, -50%) scale(0.94); }
.skill-node:not(.skill-node--locked):active .skill-node-icon.is-seal { transform: translate(-50%, -50%) scale(1.08); }
.skill-node:not(.skill-node--locked):active .skill-node-icon.is-medallion { transform: translate(-50%, -50%) scale(0.96); }
.skill-node:focus-visible { outline: 2px solid #eab94f; outline-offset: 4px; border-radius: 6px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@media (prefers-reduced-motion: reduce) {
  .skill-node-frame, .skill-node-icon, .skill-node-streak, .skill-node-can, .skill-node-burst { animation: none; transition: none; }
}
</style>
