<script lang="ts">
let closeActiveDropdown: (() => void) | null = null
</script>

<script setup lang="ts">
// Custom cloud-frame dropdown ported from tutienidle GameDropdownButton with WuxiaCard listbox and sr-only select sync (Owner 19).
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { wuxiaControlSvgUrl } from '@/ui/wuxiaChrome'

export interface WuxiaDropdownOption {
  readonly value: string
  readonly label: string
  readonly disabled?: boolean
  readonly icon?: string
  readonly badge?: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    options: readonly WuxiaDropdownOption[]
    label: string
    placement?: 'down' | 'up'
    size?: 'md' | 'sm'
    hideSelected?: boolean
    selectTestId?: string
    listWidth?: 'match' | 'auto'
  }>(),
  {
    placement: 'down',
    size: 'md',
    hideSelected: false,
    selectTestId: undefined,
    listWidth: 'auto',
  },
)

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'change', value: string): void
}>()

const frameUrl = wuxiaControlSvgUrl('dropdown-frame-cloud-v1')
const open = ref(false)
const activeIndex = ref(0)
const rootEl = ref<HTMLElement | null>(null)
const listScrollEl = ref<HTMLElement | null>(null)

function close(): void {
  open.value = false
  if (closeActiveDropdown === close) {
    closeActiveDropdown = null
  }
}

function onDocPointer(event: PointerEvent): void {
  if (rootEl.value && !rootEl.value.contains(event.target as Node)) close()
}

onMounted(() => document.addEventListener('pointerdown', onDocPointer, true))
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocPointer, true)
  if (closeActiveDropdown === close) {
    closeActiveDropdown = null
  }
})

const selectedOption = computed(
  () => props.options.find((o) => o.value === props.modelValue) ?? null,
)
const currentLabel = computed(() => selectedOption.value?.label ?? props.label)
const currentIcon = computed(() => selectedOption.value?.icon)
const currentBadge = computed(() => selectedOption.value?.badge)

const visibleOptions = computed(() =>
  props.hideSelected ? props.options.filter((o) => o.value !== props.modelValue) : props.options,
)

function findEnabledIndex(startIdx: number, step: 1 | -1): number {
  const opts = visibleOptions.value
  const len = opts.length
  if (len === 0) return 0
  for (let offset = 0; offset < len; offset += 1) {
    const idx = (((startIdx + offset * step) % len) + len) % len
    if (!opts[idx]?.disabled) return idx
  }
  return Math.max(0, Math.min(len - 1, startIdx))
}

function scrollActiveOptionIntoView(): void {
  void nextTick(() => {
    const container = listScrollEl.value
    if (!container) return
    const items = container.querySelectorAll<HTMLElement>('[role="option"]')
    const activeEl = items[activeIndex.value]
    if (!activeEl) return
    const top = activeEl.offsetTop
    const bottom = top + activeEl.offsetHeight
    if (top < container.scrollTop) {
      container.scrollTop = top
    } else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight
    }
  })
}

watch(visibleOptions, (opts) => {
  if (opts.length === 0) {
    activeIndex.value = 0
    return
  }
  if (activeIndex.value >= opts.length || opts[activeIndex.value]?.disabled) {
    activeIndex.value = findEnabledIndex(Math.min(activeIndex.value, opts.length - 1), 1)
  }
})

function toggle(): void {
  if (!open.value && closeActiveDropdown && closeActiveDropdown !== close) {
    closeActiveDropdown()
  }
  open.value = !open.value
  if (open.value) {
    closeActiveDropdown = close
    const idx = visibleOptions.value.findIndex((o) => o.value === props.modelValue && !o.disabled)
    activeIndex.value = idx >= 0 ? idx : findEnabledIndex(0, 1)
    scrollActiveOptionIntoView()
  } else if (closeActiveDropdown === close) {
    closeActiveDropdown = null
  }
}

function pick(value: string): void {
  if (props.options.find((o) => o.value === value)?.disabled) return
  emit('update:modelValue', value)
  emit('change', value)
  close()
}

function onNativeSelectChange(event: Event): void {
  const value = (event.target as HTMLSelectElement | null)?.value
  if (typeof value === 'string') pick(value)
}

function onButtonKeydown(event: KeyboardEvent): void {
  if (open.value) {
    onListKeydown(event)
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    toggle()
  } else if (event.key === 'Escape') {
    close()
  }
}

function onListKeydown(event: KeyboardEvent): void {
  const len = visibleOptions.value.length
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    close()
    return
  }
  if (event.key === 'Tab') {
    close()
    return
  }
  if (len === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = findEnabledIndex(activeIndex.value + 1, 1)
    scrollActiveOptionIntoView()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    activeIndex.value = findEnabledIndex(activeIndex.value - 1, -1)
    scrollActiveOptionIntoView()
  } else if (event.key === 'Home') {
    event.preventDefault()
    activeIndex.value = findEnabledIndex(0, 1)
    scrollActiveOptionIntoView()
  } else if (event.key === 'End') {
    event.preventDefault()
    activeIndex.value = findEnabledIndex(len - 1, -1)
    scrollActiveOptionIntoView()
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    const opt = visibleOptions.value[activeIndex.value]
    if (opt) pick(opt.value)
  }
}
</script>

<template>
  <div
    ref="rootEl"
    class="wx-dropdown"
    :class="[
      `wx-dropdown--${size}`,
      `wx-dropdown--list-${listWidth}`,
      { 'is-open': open, 'opens-up': placement === 'up' },
    ]"
    :style="{ '--dropdown-frame': `url('${frameUrl}')` }"
  >
    <!-- Visually-hidden native select synced for automated select-change tooling compatibility -->
    <select
      v-if="selectTestId"
      class="wx-dropdown__sr-select"
      :value="modelValue"
      :aria-label="label"
      :data-testid="selectTestId"
      tabindex="-1"
      aria-hidden="true"
      @change="onNativeSelectChange"
    >
      <option v-for="opt in options" :key="opt.value" :value="opt.value" :disabled="opt.disabled">
        {{ opt.label }}
      </option>
    </select>

    <button
      type="button"
      class="wx-dropdown__button"
      :data-testid="selectTestId ? `${selectTestId}-trigger` : undefined"
      :aria-label="label"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
      @keydown="onButtonKeydown"
    >
      <img
        v-if="currentIcon"
        :src="currentIcon"
        alt=""
        aria-hidden="true"
        class="wx-dropdown__icon"
      />
      <span class="wx-dropdown__label">{{ currentLabel }}</span>
      <span v-if="currentBadge" class="wx-dropdown__badge wx-dropdown__badge--trigger">
        {{ currentBadge }}
      </span>
      <span class="wx-dropdown__caret" aria-hidden="true">&#9662;</span>
    </button>

    <div v-if="open" class="wx-dropdown__backdrop" @click="close" />

    <WuxiaCard
      v-if="open"
      as="div"
      class="wx-dropdown__list"
    >
      <ul
        ref="listScrollEl"
        class="wx-dropdown__scroll"
        role="listbox"
        :aria-label="label"
        tabindex="-1"
        @keydown="onListKeydown"
      >
        <li
          v-for="(opt, idx) in visibleOptions"
          :key="opt.value"
          role="option"
          :aria-selected="opt.value === modelValue"
          :aria-disabled="opt.disabled || undefined"
          class="wx-dropdown__option"
          :class="{ selected: opt.value === modelValue, active: idx === activeIndex && !opt.disabled }"
          :data-testid="selectTestId ? `${selectTestId}-opt-${opt.value}` : undefined"
          @click="pick(opt.value)"
          @mouseenter="!opt.disabled && (activeIndex = idx)"
        >
          <img
            v-if="opt.icon"
            :src="opt.icon"
            alt=""
            aria-hidden="true"
            class="wx-dropdown__icon"
          />
          <span class="wx-dropdown__option-label">{{ opt.label }}</span>
          <span v-if="opt.badge" class="wx-dropdown__badge">{{ opt.badge }}</span>
        </li>
      </ul>
    </WuxiaCard>
  </div>
</template>

<style scoped>
.wx-dropdown {
  position: relative;
  isolation: isolate;
  z-index: 30;
  flex: 0 0 auto;
  height: 47px;
  min-width: 152px;
  cursor: pointer;
}

.wx-dropdown.is-open {
  z-index: 48;
}

.wx-dropdown--sm {
  height: 36px;
  min-width: 112px;
}

.wx-dropdown::before {
  content: '';
  position: absolute;
  inset: 5px;
  z-index: -1;
  background: rgba(9, 14, 11, 0.92);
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
  pointer-events: none;
}

.wx-dropdown::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border: 14px solid transparent;
  border-image: var(--dropdown-frame) 28 / 14px stretch;
  pointer-events: none;
}

.wx-dropdown--sm::after {
  border-width: 11px;
  border-image-width: 11px;
}

.wx-dropdown:hover::after,
.wx-dropdown.is-open::after {
  filter: brightness(1.22);
}

.wx-dropdown:active::after {
  filter: brightness(0.92);
}

.wx-dropdown__button {
  position: relative;
  z-index: 3;
  width: 100%;
  height: 100%;
  border: 0;
  background: transparent;
  color: #f2e3c2;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: 16px;
  font-weight: 700;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  padding: 0 18px;
}

.wx-dropdown--sm .wx-dropdown__button {
  font-size: 13px;
  padding: 0 13px;
}

.wx-dropdown--list-match {
  width: 100%;
}

.wx-dropdown--list-match .wx-dropdown__button {
  justify-content: flex-start;
  text-align: left;
}

.wx-dropdown.is-open .wx-dropdown__button {
  color: #ffe7ae;
}

.wx-dropdown__icon {
  width: 18px;
  height: 18px;
  object-fit: contain;
  flex-shrink: 0;
}

.wx-dropdown--sm .wx-dropdown__icon {
  width: 16px;
  height: 16px;
}

.wx-dropdown__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wx-dropdown--list-match .wx-dropdown__label {
  flex: 1 1 auto;
  min-width: 0;
  text-align: left;
}

.wx-dropdown__badge {
  flex-shrink: 0;
  margin-left: auto;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
  padding: 1px 6px;
  border-radius: 4px;
  border: 1px solid rgba(212, 175, 94, 0.38);
  background: rgba(20, 28, 22, 0.9);
  color: #f3dc9f;
}

.wx-dropdown__badge--trigger {
  margin-left: 0;
}

.wx-dropdown__caret {
  font-size: 11px;
  color: #dfbc71;
  flex-shrink: 0;
  transition: transform 140ms ease;
}

.wx-dropdown.is-open .wx-dropdown__caret {
  transform: rotate(180deg);
}

.wx-dropdown__button:focus-visible {
  outline: 2px solid #e5bd65;
  outline-offset: 2px;
}

.wx-dropdown__backdrop {
  position: fixed;
  inset: 0;
  z-index: 40;
}

.wx-dropdown__list.wx-card {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  width: max-content;
  min-width: max(112%, 152px);
  max-width: min(440px, 92vw);
  z-index: 50;
  padding: 8px;
  color: #f2e3c2;
  clip-path: none;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.72);
}

.wx-dropdown--list-match .wx-dropdown__list.wx-card {
  width: 100%;
  min-width: 100%;
  max-width: 100%;
}

.wx-dropdown__scroll {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 244px;
  overflow-y: auto;
  scrollbar-width: none;
}

.wx-dropdown__scroll::-webkit-scrollbar {
  display: none;
}

.opens-up .wx-dropdown__list.wx-card {
  top: auto;
  bottom: calc(100% + 4px);
}

.wx-dropdown__option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border-radius: 3px;
  font-family: var(--pc-font-body, 'PC Paper Serif', serif);
  font-size: 15px;
  font-weight: 700;
  color: #d8c49a;
  cursor: pointer;
  white-space: nowrap;
}

.wx-dropdown--sm .wx-dropdown__option {
  padding: 5px 10px;
  font-size: 13.5px;
}

.wx-dropdown__option-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wx-dropdown__option:not([aria-disabled='true']):hover,
.wx-dropdown__option:not([aria-disabled='true']).active {
  color: #ffe9ae;
  background: rgba(201, 169, 95, 0.18);
}

.wx-dropdown__option.selected {
  color: #ffd977;
}

.wx-dropdown__option[aria-disabled='true'] {
  opacity: 0.45;
  cursor: default;
}

.wx-dropdown__sr-select {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
  pointer-events: none;
}
</style>
