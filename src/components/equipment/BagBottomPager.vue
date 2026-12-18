<script setup lang="ts">
// Shared bottom pagination bar (< 1/N >) with optional docked overflow popover for Equipment & Storage grids.
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import { readGameUiFrame, useLiveGameUiFrame } from '@/composables/gameUiFrame'
import { EQUIPMENT_OVERFLOW_CAP, type EquipmentItemInstance } from '@/core/contracts/equipment'
import { NEXT_GLYPH, PREV_GLYPH, resolveWeaponSlotArtUrl } from './equipmentUiHelpers'

const props = withDefaults(
  defineProps<{
    pageIndex: number
    pageCount: number
    testIdPrefix: string
    overflowItems?: readonly EquipmentItemInstance[]
    overflowCap?: number
    canExpandBag?: boolean
    expandSilverCost?: number
    silverBalance?: number
  }>(),
  {
    overflowItems: () => [],
    overflowCap: EQUIPMENT_OVERFLOW_CAP,
    canExpandBag: false,
    expandSilverCost: 0,
    silverBalance: 0,
  },
)

const emit = defineEmits<{
  (e: 'prev'): void
  (e: 'next'): void
  (e: 'hoverOverflowItem', item: EquipmentItemInstance, el: HTMLElement): void
  (e: 'leaveOverflowItem'): void
  (e: 'expandBagSlot'): void
}>()

const { t, te } = useI18n()
const liveFrame = useLiveGameUiFrame()
const popScale = computed(() => liveFrame.value?.scale ?? 1)
const overflowOpen = ref(false)
const hoveringOverflow = ref(false)
const overflowBtnRef = ref<HTMLElement | null>(null)
const overflowPopoverRef = ref<HTMLElement | null>(null)

function clearOverflowHover(): void {
  if (!hoveringOverflow.value) return
  hoveringOverflow.value = false
  emit('leaveOverflowItem')
}

function onOverflowSlotHover(item: EquipmentItemInstance, el: HTMLElement): void {
  hoveringOverflow.value = true
  emit('hoverOverflowItem', item, el)
}

function onOverflowSlotLeave(): void {
  hoveringOverflow.value = false
  emit('leaveOverflowItem')
}

function onExpandOverflowClick(): void {
  overflowOpen.value = false
  clearOverflowHover()
  emit('expandBagSlot')
}

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function readBoundaryRect() {
  const f = readGameUiFrame()
  return { x: f.left, y: f.top, width: f.width, height: f.height }
}

const { floatingStyles } = useFloating(overflowBtnRef, overflowPopoverRef, {
  open: overflowOpen,
  placement: 'top-end',
  strategy: 'fixed',
  whileElementsMounted: (refEl, floatEl, update) => autoUpdate(refEl, floatEl, update),
  middleware: [
    offset(6),
    flip(() => ({
      rootBoundary: readBoundaryRect(),
      fallbackPlacements: ['bottom-end', 'top-start'],
    })),
    shift(() => ({
      rootBoundary: readBoundaryRect(),
      padding: 10,
    })),
  ],
})

let detachOverflowListeners: (() => void) | null = null

function clearOverflowListeners(): void {
  detachOverflowListeners?.()
  detachOverflowListeners = null
}

watch(overflowOpen, (isOpen) => {
  clearOverflowListeners()
  if (!isOpen) {
    clearOverflowHover()
    return
  }
  if (typeof document === 'undefined') return
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (!target) return
    if (overflowPopoverRef.value?.contains(target) || overflowBtnRef.value?.contains(target)) return
    overflowOpen.value = false
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    overflowOpen.value = false
  }
  document.addEventListener('pointerdown', onPointerDown, true)
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true)
  detachOverflowListeners = () => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true)
  }
})

watch(
  () => props.overflowItems.length,
  (len) => {
    if (len === 0) overflowOpen.value = false
  },
)

function closeOverflowPopover(): void {
  clearOverflowListeners()
  overflowOpen.value = false
  clearOverflowHover()
}

onDeactivated(closeOverflowPopover)
onBeforeUnmount(closeOverflowPopover)
</script>

<template>
  <div class="bag-bottom-pager" :data-testid="`${testIdPrefix}-bottom-pager`">
    <div class="bp-side bp-left" />

    <div class="bp-nav">
      <button
        type="button"
        class="bp-btn"
        :data-testid="`${testIdPrefix}-page-prev`"
        :disabled="pageIndex <= 0"
        :aria-label="tr('equipment.bagUi.pagePrev')"
        @click="emit('prev')"
      >
        {{ PREV_GLYPH }}
      </button>
      <span class="bp-label" :data-testid="`${testIdPrefix}-page-label`">
        {{ pageIndex + 1 }}/{{ pageCount }}
      </span>
      <button
        type="button"
        class="bp-btn"
        :data-testid="`${testIdPrefix}-page-next`"
        :disabled="pageIndex >= pageCount - 1"
        :aria-label="tr('equipment.bagUi.pageNext')"
        @click="emit('next')"
      >
        {{ NEXT_GLYPH }}
      </button>
    </div>

    <div class="bp-side bp-right">
      <button
        v-if="overflowItems.length > 0"
        ref="overflowBtnRef"
        type="button"
        class="bp-overflow-pill"
        data-testid="eq-bag-overflow-strip"
        @click="overflowOpen = !overflowOpen"
      >
        {{ tr('equipment.bagUi.overflowBadge', { used: overflowItems.length, cap: overflowCap }) }}
      </button>
    </div>

    <Teleport to="body">
      <div
        v-if="overflowOpen && overflowItems.length > 0"
        ref="overflowPopoverRef"
        class="bp-overflow-popover"
        :style="floatingStyles"
        data-testid="eq-bag-overflow-popover"
      >
        <WuxiaCard tone="dark" class="bp-overflow-card" :style="popScale !== 1 ? { zoom: popScale } : undefined">
          <div class="bp-overflow-title">
            {{ tr('equipment.bagUi.overflowPopoverTitle', { used: overflowItems.length, cap: overflowCap }) }}
          </div>
          <p class="bp-overflow-hint">{{ tr('equipment.bagUi.overflowHint') }}</p>
          <div class="bp-overflow-list">
            <SlotView
              v-for="ov in overflowItems"
              :key="ov.instanceId"
              variant="equipment"
              size="sm"
              :interactive="true"
              :suppress-tooltip="true"
              :icon="resolveWeaponSlotArtUrl(ov.slotId, ov.weaponType, ov.templateId, ov.tierIndex)"
              :rarity="ov.rarity"
              :tier-label="`T${ov.tierIndex + 1}`"
              :label="tr(ov.nameKey)"
              @hover="(el) => onOverflowSlotHover(ov, el)"
              @leave="onOverflowSlotLeave"
            />
          </div>
          <div v-if="canExpandBag" class="bp-overflow-footer">
            <span class="bp-overflow-expand-hint">
              {{ tr('equipment.bagUi.overflowExpandHint', { cost: expandSilverCost.toLocaleString('en-US') }) }}
            </span>
            <button
              type="button"
              class="bp-overflow-expand-btn"
              :disabled="silverBalance < expandSilverCost"
              data-testid="btn-overflow-expand-bag"
              @click="onExpandOverflowClick"
            >
              {{ tr('equipment.bagUi.expandConfirmBtn') }}
            </button>
          </div>
        </WuxiaCard>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.bag-bottom-pager {
  /* Height-neutral upward shift (-4.6 + 28 + 4.6 = 28px) keeps .hkh-bag-grid flex height unchanged. */
  margin-top: -4.6px;
  margin-bottom: 4.6px;
  height: 28px;
  min-height: 28px;
  flex-shrink: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 8px;
  width: 100%;
}

.bp-side { display: flex; align-items: center; min-width: 0; }
.bp-right { justify-content: flex-end; }
.bp-nav { display: inline-flex; align-items: center; justify-content: center; gap: 6px; }

.bp-btn {
  width: 24px; height: 24px; padding: 0; border-radius: 4px;
  border: 1px solid rgba(196, 156, 78, 0.62); background: rgba(22, 28, 24, 0.9); color: #efe0b8;
  font-size: 14px; font-weight: 700; line-height: 1; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.bp-btn:hover:not(:disabled) { border-color: #e6be6a; background: rgba(42, 50, 44, 0.95); color: #fff2ce; }
.bp-btn:disabled { opacity: 0.36; cursor: not-allowed; }

.bp-label {
  min-width: 34px; height: 24px; line-height: 1; text-align: center;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 12px; font-weight: 700; color: #e8d9ae; font-variant-numeric: tabular-nums;
}

.bp-overflow-pill {
  height: 24px; padding: 0 9px; line-height: 1; border-radius: 4px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid rgba(219, 98, 72, 0.78); background: rgba(138, 36, 22, 0.45); color: #ffd4ca;
  font-size: 11px; font-weight: 700; white-space: nowrap; cursor: pointer;
}
.bp-overflow-pill:hover { background: rgba(164, 44, 28, 0.65); }
.bp-overflow-popover { position: fixed; z-index: 140; width: 280px; pointer-events: auto; }
.bp-overflow-card {
  padding: 10px 12px; display: flex; flex-direction: column; gap: 6px;
  color: #f0e3c0; box-shadow: 0 14px 32px rgba(0, 0, 0, 0.58);
}
.bp-overflow-title { font-size: 12.5px; font-weight: 700; color: #ff9c87; }
.bp-overflow-hint { margin: 0; font-size: 11px; color: #dfd0aa; }
.bp-overflow-list { display: flex; flex-wrap: wrap; gap: 5px; max-height: 150px; overflow-y: auto; }
.bp-overflow-footer {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding-top: 6px; border-top: 1px solid rgba(196, 155, 72, 0.28);
}
.bp-overflow-expand-hint { font-size: 11px; line-height: 1.3; color: #e6d7b2; }
.bp-overflow-expand-btn {
  flex: 0 0 auto; height: 24px; padding: 0 9px; border-radius: 4px;
  border: 1px solid #8a5e18; background: linear-gradient(180deg, #ecd082 0%, #c89636 100%);
  color: #2b1806; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;
}
.bp-overflow-expand-btn:disabled { opacity: 0.45; cursor: not-allowed; }
</style>
