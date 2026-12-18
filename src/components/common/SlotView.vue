<script setup lang="ts">
// Reusable full-fidelity Wuxia slot with quality tiers, ornament masks, border-beam auras, and enhance badges (Owner 19).
import { computed, onBeforeUnmount, onDeactivated } from 'vue'
import { useTooltip } from '@/composables/useTooltip'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import {
  resolveSlotAuraTier,
  resolveSlotStyleVars,
  type SlotVariant,
} from './slotViewVisuals'
import './slot-view.css'

const props = withDefaults(
  defineProps<{
    icon?: string
    backgroundIcon?: string
    label?: string
    description?: string
    count?: number | string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    variant?: SlotVariant
    rarity?: EquipmentRarity
    enhanceLevel?: number
    enhanceTestId?: string
    countTestId?: string
    cornerBadge?: string
    cornerBadgeTestId?: string
    badgeTone?: string
    tierLabel?: string
    round?: boolean
    empty?: boolean
    fillContainer?: boolean
    selected?: boolean
    highlighted?: boolean
    locked?: boolean
    allowSelectWhenLocked?: boolean
    interactive?: boolean
    draggable?: boolean
    suppressTooltip?: boolean
  }>(),
  {
    icon: undefined,
    backgroundIcon: undefined,
    label: undefined,
    description: undefined,
    count: undefined,
    size: 'md',
    variant: 'item',
    rarity: undefined,
    enhanceLevel: undefined,
    enhanceTestId: undefined,
    countTestId: undefined,
    cornerBadge: undefined,
    cornerBadgeTestId: undefined,
    badgeTone: undefined,
    tierLabel: undefined,
    round: false,
    empty: false,
    fillContainer: false,
    selected: false,
    highlighted: false,
    locked: false,
    allowSelectWhenLocked: false,
    interactive: false,
    draggable: false,
    suppressTooltip: false,
  },
)

const emit = defineEmits<{
  (e: 'click', event: MouseEvent): void
  (e: 'hover', el: HTMLElement): void
  (e: 'leave'): void
  (e: 'dragstart', event: DragEvent): void
  (e: 'dragend', event: DragEvent): void
}>()

const { showTooltip, hideTooltip } = useTooltip()

const styleVars = computed(() =>
  resolveSlotStyleVars(props.variant, props.empty ? undefined : props.rarity, props.round),
)
const auraTier = computed(() => resolveSlotAuraTier(props.rarity, props.empty))
const showBeam = computed(() => auraTier.value === 'beam' || auraTier.value === 'mythic')
const showOrnament = computed(() => !props.empty && Boolean(props.rarity) && !props.round)
const showSheen = computed(() => props.variant === 'socket' && !props.empty)
const isDraggable = computed(() =>
  Boolean(props.draggable && !props.empty && (!props.locked || props.allowSelectWhenLocked)),
)

const rootClasses = computed(() => [
  props.fillContainer ? 'wx-slot--fill' : `wx-slot--${props.size}`,
  `wx-slot--${props.variant}`,
  `wx-slot--aura-${auraTier.value}`,
  {
    'wx-slot--round': props.round,
    'is-empty': props.empty,
    'is-selected': props.selected,
    'is-highlighted': props.highlighted,
    'is-locked': props.locked,
    'is-draggable': isDraggable.value,
  },
])

function onEnter(event: MouseEvent | FocusEvent): void {
  const el = event.currentTarget as HTMLElement
  emit('hover', el)
  if (props.suppressTooltip || !props.label) return
  showTooltip(el, {
    title: props.label,
    description: props.description,
    rarityColor: styleVars.value['--slot-rarity-color'],
  })
}

function onLeave(): void {
  emit('leave')
  if (!props.suppressTooltip) hideTooltip()
}

function onDragStart(event: DragEvent): void {
  if (!isDraggable.value) {
    if (props.draggable && event.target === event.currentTarget) {
      event.preventDefault()
    }
    return
  }
  if (!props.suppressTooltip) hideTooltip()
  emit('dragstart', event)
}

function onDragEnd(event: DragEvent): void {
  if (!isDraggable.value) return
  emit('dragend', event)
}

onDeactivated(() => {
  if (!props.suppressTooltip) hideTooltip()
})
onBeforeUnmount(() => {
  if (!props.suppressTooltip) hideTooltip()
})
</script>

<template>
  <component
    :is="interactive ? 'button' : 'div'"
    :type="interactive ? 'button' : undefined"
    class="pc-paper-slot wx-slot"
    :class="rootClasses"
    :style="styleVars"
    :disabled="interactive ? (locked && !allowSelectWhenLocked) : undefined"
    :aria-disabled="interactive && locked && !allowSelectWhenLocked ? 'true' : undefined"
    :data-locked="locked ? 'true' : undefined"
    :draggable="isDraggable ? true : undefined"
    :aria-label="label"
    @click="interactive && (!locked || allowSelectWhenLocked) && emit('click', $event)"
    @mouseenter="onEnter"
    @mouseleave="onLeave"
    @focus="onEnter"
    @blur="onLeave"
    @dragstart="onDragStart"
    @dragend="onDragEnd"
  >
    <span v-if="!empty && rarity" class="wx-slot__aura" aria-hidden="true" />
    <span v-if="showOrnament" class="wx-slot__ornament" aria-hidden="true" />
    <span v-if="showBeam" class="wx-slot__beam" aria-hidden="true" />
    <span v-if="showSheen" class="wx-slot__sheen" aria-hidden="true" />
    <img
      v-if="backgroundIcon"
      class="wx-slot__bg-icon"
      :src="backgroundIcon"
      alt=""
      aria-hidden="true"
      draggable="false"
    />

    <span class="wx-slot__content">
      <slot name="icon">
        <img v-if="icon" class="wx-slot__img" :src="icon" :alt="label ?? ''" draggable="false" />
        <span v-else-if="!empty && !backgroundIcon" class="wx-slot__mono">{{ label ? label.slice(0, 1).toUpperCase() : '*' }}</span>
      </slot>
    </span>

    <span
      v-if="enhanceLevel !== undefined"
      class="wx-slot__enhance"
      :data-testid="enhanceTestId"
    >+{{ enhanceLevel }}</span>
    <span
      v-if="cornerBadge"
      class="wx-slot__corner"
      :class="badgeTone ? `wx-slot__corner--${badgeTone}` : undefined"
      :data-badge-tone="badgeTone || undefined"
      :data-testid="cornerBadgeTestId"
      aria-hidden="true"
    >{{ cornerBadge }}</span>
    <span v-if="tierLabel" class="wx-slot__tier">{{ tierLabel }}</span>
    <span v-if="count !== undefined" class="wx-slot__count" :data-testid="countTestId">{{ count }}</span>
    <slot name="overlay" />
  </component>
</template>
