<script setup lang="ts">
// Paginated Equipment Bag grid (8x5 target, 40..160 per-slot expansion) with bottom pager & silver chip.
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import WuxiaTabButton from '@/components/common/WuxiaTabButton.vue'
import { useBagGridLayout } from '@/composables/useBagGridLayout'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip } from '@/composables/useTooltip'
import {
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_PROTECTION_CAP,
  MAX_EQUIPMENT_BAG_SLOTS,
  type EquipmentItemInstance,
  type EquipmentSlice,
} from '@/core/contracts/equipment'
import {
  getEquipmentBagCapacity,
  getNextBagSlotUnlockInfo,
} from '@/core/equipment/EquipmentBagPageSystem'
import { countLockedEquipmentItems } from '@/core/equipment/EquipmentSystem'
import BagBottomPager from './BagBottomPager.vue'
import BagSlotExpandPopover from './BagSlotExpandPopover.vue'
import {
  buildBagExpandBtnTooltip,
  buildBagLockedSlotTooltip,
  buildGearGridCells,
  buildGearSlotFilterOptions,
  buildGearSortModeOptions,
  sortGearBagItems,
  type BagRenderCell,
  type GearSlotFilter,
  type GearSortMode,
} from './bagUiSharedHelpers'
import './bag-grid-shared.css'
import {
  captureAnchorRect,
  DOWN_ARROW_GLYPH,
  resolveWeaponSlotArtUrl,
  UP_ARROW_GLYPH,
  WUXIA_COIN_ICON_URL,
  WUXIA_LOCK_ICON_URL,
  type EquipmentHoverState,
} from './equipmentUiHelpers'

const props = defineProps<{ equipment: EquipmentSlice }>()

const emit = defineEmits<{
  (e: 'equipItem', instanceId: string): void
  (e: 'toggleItemLock', instanceId: string): void
  (e: 'unlockBagSlot'): void
  (e: 'hoverEquip', state: EquipmentHoverState): void
  (e: 'leaveEquip'): void
  (e: 'lockModeChanged', active: boolean): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const { gridRef, pageSize, gridStyle } = useBagGridLayout({ defaultColumns: 8, defaultRows: 5 })

const slotFilter = ref<GearSlotFilter>('all')
const sortMode = ref<GearSortMode>('default')
const sortDir = ref<'asc' | 'desc'>('desc')
const lockMode = ref(false)
const page = ref(0)
const expandPopoverOpen = ref(false)
const expandAnchorEl = ref<HTMLElement | null>(null)

const slotFilterOptions = computed<readonly WuxiaDropdownOption[]>(() => buildGearSlotFilterOptions(tr))
const sortModeOptions = computed<readonly WuxiaDropdownOption[]>(() => buildGearSortModeOptions(tr))
const lockedCount = computed(() => countLockedEquipmentItems(props.equipment))
const unlockedBagSlots = computed(() => getEquipmentBagCapacity(props.equipment))
const bagExpandInfo = computed(() => getNextBagSlotUnlockInfo(props.equipment))
const formattedSilver = computed(() => Math.floor(props.equipment.silver).toLocaleString('en-US'))

const filteredItems = computed<readonly EquipmentItemInstance[]>(() =>
  slotFilter.value === 'all' ? props.equipment.bag : props.equipment.bag.filter((it) => it.slotId === slotFilter.value),
)

const sortedItems = computed<readonly EquipmentItemInstance[]>(() =>
  sortGearBagItems(filteredItems.value, sortMode.value, sortDir.value, props.equipment, tr),
)

const unlockedCapacityPages = computed(() =>
  Math.max(1, Math.ceil(unlockedBagSlots.value / Math.max(1, pageSize.value))),
)
const pageCount = computed(() =>
  Math.max(unlockedCapacityPages.value, Math.ceil(sortedItems.value.length / Math.max(1, pageSize.value))),
)
const pageIndex = computed(() => Math.min(page.value, pageCount.value - 1))

watch(pageCount, (nextCount) => {
  if (page.value > nextCount - 1) page.value = Math.max(0, nextCount - 1)
})

const gridCells = computed<readonly BagRenderCell[]>(() =>
  buildGearGridCells(sortedItems.value, pageIndex.value, pageSize.value, unlockedBagSlots.value),
)

function toggleLockMode(): void {
  lockMode.value = !lockMode.value
  emit('lockModeChanged', lockMode.value)
}

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  page.value = 0
}

function onCellClick(item: EquipmentItemInstance): void {
  if (lockMode.value) emit('toggleItemLock', item.instanceId)
  else {
    emit('leaveEquip')
    emit('equipItem', item.instanceId)
  }
}

function onCellHover(el: HTMLElement, item: EquipmentItemInstance): void {
  emit('hoverEquip', { item, fromBag: true, anchorRect: captureAnchorRect(el) })
}

function onOverflowCellHover(el: HTMLElement, item: EquipmentItemInstance): void {
  emit('hoverEquip', { item, fromBag: true, fromOverflow: true, anchorRect: captureAnchorRect(el) })
}

function onExpandBtnHover(event: MouseEvent): void {
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  showTooltip(el, buildBagExpandBtnTooltip(tr, 'equipment.bagUi', 'equipment.bagUi.title', bagExpandInfo.value, MAX_EQUIPMENT_BAG_SLOTS))
}

function onLockedSlotHover(el: HTMLElement | null): void {
  if (!el || !bagExpandInfo.value.canExpand) return
  showTooltip(el, buildBagLockedSlotTooltip(tr, 'equipment.bagUi', bagExpandInfo.value))
}

function openExpandPopover(anchorEl: HTMLElement | null): void {
  hideTooltip()
  if (!bagExpandInfo.value.canExpand) {
    pushSystemNotification(tr('equipment.bagUi.maxSlotsHint', { max: MAX_EQUIPMENT_BAG_SLOTS }), 'info')
    return
  }
  if (expandPopoverOpen.value && expandAnchorEl.value === anchorEl) {
    expandPopoverOpen.value = false
    return
  }
  expandAnchorEl.value = anchorEl
  expandPopoverOpen.value = true
}

function confirmBuySlot(): void {
  expandPopoverOpen.value = false
  emit('unlockBagSlot')
}

function closeExpandPopover(): void {
  expandPopoverOpen.value = false
}

onDeactivated(() => {
  hideTooltip()
  expandPopoverOpen.value = false
})

onBeforeUnmount(() => {
  hideTooltip()
  expandPopoverOpen.value = false
})
</script>

<template>
  <div class="bag-wrap" data-testid="equipment-bag-section">
    <div class="bag-toolbar hkh-bag-toolbar" data-testid="eq-bag-toolbar">
      <WuxiaDropdownButton
        :model-value="slotFilter"
        :options="slotFilterOptions"
        :label="tr('equipment.bagUi.slotFilterAll')"
        size="sm"
        select-test-id="eq-bag-slot-filter"
        @update:model-value="(val) => { slotFilter = val as GearSlotFilter; page = 0 }"
      />
      <WuxiaDropdownButton
        :model-value="sortMode"
        :options="sortModeOptions"
        :label="tr('equipment.bagUi.sortLabel')"
        size="sm"
        select-test-id="eq-bag-sort-select"
        @update:model-value="(val) => { sortMode = val as GearSortMode; page = 0 }"
      />
      <WuxiaActionButton
        :filter-art="true"
        :gold="false"
        class="hkh-bag-compact-btn"
        data-testid="eq-bag-sort-dir"
        :title="sortDir === 'asc' ? tr('equipment.bagUi.sortDirAsc') : tr('equipment.bagUi.sortDirDesc')"
        @click="toggleSortDir"
      >
        {{ sortDir === 'asc' ? UP_ARROW_GLYPH : DOWN_ARROW_GLYPH }}
      </WuxiaActionButton>
      <WuxiaTabButton
        :selected="lockMode"
        class="bag-lock-tab"
        :title="tr('equipment.bagUi.lockModeHint', { cap: EQUIPMENT_PROTECTION_CAP })"
        data-testid="equipment-lock-mode-toggle"
        @click="toggleLockMode"
      >
        <img :src="WUXIA_LOCK_ICON_URL" alt="" aria-hidden="true" class="bag-lock-icon" />
        <span>{{ tr('equipment.bagUi.lockCountLabel', { used: lockedCount, cap: EQUIPMENT_PROTECTION_CAP }) }}</span>
      </WuxiaTabButton>

      <div class="hkh-bag-cap-chip">
        <span class="hkh-bag-cap-label" data-testid="eq-bag-capacity">
          {{ tr('equipment.bagUi.capacityLabel', { used: equipment.bag.length, soft: unlockedBagSlots }) }}
        </span>
        <button
          type="button"
          class="hkh-bag-expand-plus"
          :aria-label="tr('equipment.bagUi.expandSlotAria')"
          :aria-disabled="!bagExpandInfo.canExpand ? 'true' : undefined"
          data-testid="eq-bag-expand-btn"
          @mouseenter="onExpandBtnHover"
          @mouseleave="hideTooltip"
          @click="openExpandPopover($event.currentTarget as HTMLElement)"
        >
          {{ '+' }}
        </button>
      </div>

      <div class="hkh-bag-silver-chip" data-testid="eq-bag-silver">
        <img :src="WUXIA_COIN_ICON_URL" alt="" aria-hidden="true" class="hkh-bag-coin-icon" />
        <span>{{ formattedSilver }}</span>
      </div>
    </div>

    <div ref="gridRef" class="bag-grid hkh-bag-grid" :style="gridStyle" data-testid="eq-bag-grid">
      <template v-for="(cell, idx) in gridCells" :key="cell.key">
        <SlotView
          v-if="cell.item"
          variant="equipment"
          :fill-container="true"
          :interactive="true"
          :suppress-tooltip="true"
          :rarity="cell.item.rarity"
          :icon="resolveWeaponSlotArtUrl(cell.item.slotId, cell.item.weaponType, cell.item.templateId, cell.item.tierIndex)"
          :label="tr(cell.item.nameKey)"
          :tier-label="`T${cell.item.tierIndex + 1}`"
          class="bag-cell hkh-bag-cell bag-cell--filled"
          :class="{ 'is-lock-mode': lockMode }"
          :data-testid="`bag-item-${cell.item.instanceId}`"
          @click="onCellClick(cell.item)"
          @hover="(el) => onCellHover(el, cell.item!)"
          @leave="emit('leaveEquip')"
        >
          <template #overlay>
            <img
              v-if="cell.item.locked"
              :src="WUXIA_LOCK_ICON_URL"
              alt=""
              aria-hidden="true"
              class="bag-corner-icon"
              :data-testid="`badge-locked-${cell.item.instanceId}`"
            />
          </template>
        </SlotView>
        <SlotView
          v-else-if="cell.isLocked"
          variant="equipment"
          :fill-container="true"
          :empty="true"
          :interactive="true"
          :suppress-tooltip="true"
          :label="tr('equipment.bagUi.expandConfirmTitle')"
          class="bag-cell hkh-bag-cell hkh-bag-cell--locked bag-cell--locked"
          :data-testid="`bag-locked-cell-${cell.globalSlotIndex}`"
          @hover="(el) => onLockedSlotHover(el)"
          @leave="hideTooltip"
          @click="openExpandPopover($event.currentTarget as HTMLElement)"
        >
          <template #overlay>
            <img :src="WUXIA_LOCK_ICON_URL" alt="" aria-hidden="true" class="hkh-bag-locked-overlay" />
          </template>
        </SlotView>
        <SlotView
          v-else
          variant="equipment"
          :fill-container="true"
          :empty="true"
          :suppress-tooltip="true"
          class="bag-cell hkh-bag-cell hkh-bag-cell--empty bag-cell--empty"
          :data-testid="`bag-empty-cell-${idx}`"
          aria-hidden="true"
        />
      </template>
    </div>

    <BagBottomPager
      :page-index="pageIndex"
      :page-count="pageCount"
      test-id-prefix="eq-bag"
      :overflow-items="equipment.overflowQueue"
      :overflow-cap="EQUIPMENT_OVERFLOW_CAP"
      :can-expand-bag="bagExpandInfo.canExpand"
      :expand-silver-cost="bagExpandInfo.silverCost"
      :silver-balance="equipment.silver"
      @prev="page = Math.max(0, pageIndex - 1)"
      @next="page = Math.min(pageCount - 1, pageIndex + 1)"
      @hover-overflow-item="(item, el) => onOverflowCellHover(el, item)"
      @leave-overflow-item="emit('leaveEquip')"
      @expand-bag-slot="emit('unlockBagSlot')"
    />

    <BagSlotExpandPopover
      :open="expandPopoverOpen"
      :anchor-el="expandAnchorEl"
      kind="bag"
      :current-slots="bagExpandInfo.currentSlots"
      :next-slots="bagExpandInfo.nextSlotNumber"
      :max-slots="bagExpandInfo.maxSlots"
      :silver-cost="bagExpandInfo.silverCost"
      :silver-balance="equipment.silver"
      :can-expand="bagExpandInfo.canExpand"
      @confirm="confirmBuySlot"
      @cancel="closeExpandPopover"
    />
  </div>
</template>

<style scoped>
.bag-wrap { display: flex; flex-direction: column; gap: 6px; height: 100%; min-height: 0; }
.bag-toolbar :deep(.wx-dropdown--sm) {
  min-width: 90px;
  max-width: 112px;
  flex: 0 1 auto;
}
.bag-toolbar :deep(.wx-dropdown--sm .wx-dropdown__button) {
  padding: 0 9px;
  font-size: 12px;
  gap: 4px;
}
.bag-lock-tab.wx-tab-btn {
  flex: 0 0 auto;
  height: 36px;
  padding: 0 9px;
  gap: 4px;
  font-size: 12px;
}
.bag-lock-icon {
  width: 13px;
  height: 13px;
  object-fit: contain;
  flex-shrink: 0;
}
.bag-grid {
  grid-template-columns: repeat(var(--grid-columns, 8), minmax(0, 1fr));
}
.bag-corner-icon {
  position: absolute;
  top: 3px;
  right: 3px;
  z-index: 5;
  width: 15px;
  height: 15px;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.9));
}
.bag-cell--filled.is-lock-mode { filter: drop-shadow(0 0 3px rgba(240, 196, 90, 0.85)) brightness(1.06); }
</style>
