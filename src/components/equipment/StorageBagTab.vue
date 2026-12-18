<script setup lang="ts">
// Full-width Tru Vat (Storage Bag) sharing identical 469px frame geometry & per-slot expansion (70..280) with EquipmentBagGrid.
import { autoUpdate, flip, offset, shift, useFloating } from '@floating-ui/vue'
import { computed, inject, nextTick, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import { resolveStorageCellIconUrl } from '@/components/common/slotViewVisuals'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import { readGameUiFrame, useLiveGameUiFrame } from '@/composables/gameUiFrame'
import { useBagGridLayout } from '@/composables/useBagGridLayout'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip } from '@/composables/useTooltip'
import { MAX_STORAGE_BAG_SLOTS, QUICKBAR_SLOT_COUNT, type EquipmentSlice } from '@/core/contracts/equipment'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import {
  getNextStorageSlotUnlockInfo,
  getStorageBagCapacity,
} from '@/core/equipment/EquipmentBagPageSystem'
import {
  buildStorageStacksForTab,
  type StorageStackCell,
  type StorageSubTabId,
} from '@/core/equipment/InventoryBagCatalog'
import { isCombatQuickbarConsumable, normalizeQuickbarSlots } from '@/core/orchestration/SessionM2EquipmentActions'
import BagBottomPager from './BagBottomPager.vue'
import BagSlotExpandPopover from './BagSlotExpandPopover.vue'
import {
  buildBagExpandBtnTooltip,
  buildBagLockedSlotTooltip,
  buildStorageCategoryOptions,
  buildStorageGridCells,
  buildStorageSortOptions,
  filterStorageStackCells,
  formatStorageConsumeErrorText,
  sortStorageStackCells,
  type StorageCategoryFilter,
  type StorageRenderCell,
  type StorageSortMode,
} from './bagUiSharedHelpers'
import './bag-grid-shared.css'
import {
  captureAnchorRect,
  DOWN_ARROW_GLYPH,
  UP_ARROW_GLYPH,
  WUXIA_COIN_ICON_URL,
  WUXIA_LOCK_ICON_URL,
  type StorageHoverState,
} from './equipmentUiHelpers'

const QUICKBAR_SLOT_KEYS = ['4', '5', '6', '7'] as const
const QUICKBAR_ASSIGN_INJECT_KEY = 'hkh:assignQuickbarSlot'

const props = withDefaults(
  defineProps<{
    equipment: EquipmentSlice
    activeSubTab?: StorageSubTabId
    v3Contracts?: V3OwnerUiContractsBundle | null
    v3ActionError?: string | null
    v3ActionErrorSeq?: number
  }>(),
  {
    activeSubTab: 'materials',
    v3Contracts: null,
    v3ActionError: null,
    v3ActionErrorSeq: 0,
  },
)

const emit = defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
  (e: 'hoverStorage', state: StorageHoverState): void
  (e: 'leaveStorage'): void
  (e: 'unlockStorageSlot'): void
  (e: 'assignQuickbarSlot', slotIndex: number, itemId: string | null): void
}>()

const injectedAssignQuickbar = inject<((slotIndex: number, itemId: string | null) => void) | null>(
  QUICKBAR_ASSIGN_INJECT_KEY,
  null,
)

const { t, te, locale } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const liveFrame = useLiveGameUiFrame()
const popScale = computed(() => liveFrame.value?.scale ?? 1)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

function trFb(key: string, viText: string, enText: string, params?: Record<string, string | number>): string {
  if (te(key)) return params ? t(key, params) : t(key)
  let raw = locale.value === 'en' ? enText : viText
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      raw = raw.replaceAll(`{${k}}`, String(v))
    }
  }
  return raw
}

const { gridRef, pageSize, gridStyle } = useBagGridLayout({ defaultColumns: 14, defaultRows: 5 })

const searchQuery = ref('')
const categoryFilter = ref<StorageCategoryFilter>('all')
const sortMode = ref<StorageSortMode>('default')
const sortDir = ref<'asc' | 'desc'>('desc')
const page = ref(0)
const pendingConsume = ref<{ itemId: string; nameKey: string; prevOwned: number } | null>(null)
const expandPopoverOpen = ref(false)
const expandAnchorEl = ref<HTMLElement | null>(null)

const quickbarTargetCell = ref<StorageStackCell | null>(null)
const quickbarAnchorEl = ref<HTMLElement | null>(null)
const quickbarPopoverRef = ref<HTMLElement | null>(null)
const quickbarPopoverOpen = computed(() => quickbarTargetCell.value !== null)

function readBoundaryRect() {
  const f = readGameUiFrame()
  return { x: f.left, y: f.top, width: f.width, height: f.height }
}

const { floatingStyles: quickbarFloatingStyles } = useFloating(quickbarAnchorEl, quickbarPopoverRef, {
  open: quickbarPopoverOpen,
  placement: 'bottom-start',
  strategy: 'fixed',
  whileElementsMounted: (refEl, floatEl, update) => autoUpdate(refEl, floatEl, update),
  middleware: [
    offset(6),
    flip(() => ({
      rootBoundary: readBoundaryRect(),
      fallbackPlacements: ['top-start', 'bottom-end', 'top-end'],
    })),
    shift(() => ({
      rootBoundary: readBoundaryRect(),
      padding: 10,
    })),
  ],
})

const normalizedQuickbarSlots = computed(() => normalizeQuickbarSlots(props.equipment.quickbarSlotItemIds))

function findAssignedQuickbarSlotIndex(itemId: string): number | null {
  const slots = normalizedQuickbarSlots.value
  for (let i = 0; i < QUICKBAR_SLOT_COUNT; i += 1) {
    if (slots[i] === itemId) return i
  }
  return null
}

function quickbarPinBadgeText(itemId: string): string {
  const idx = findAssignedQuickbarSlotIndex(itemId)
  return idx !== null ? `[${QUICKBAR_SLOT_KEYS[idx]}]` : '+'
}

const quickbarPinHintText = computed(() =>
  trFb(
    'equipment.storage.quickbarPinHint',
    'G\u1eafn / g\u1ee1 kh\u1ecfi \u00f4 nhanh [4..7]',
    'Pin / unpin from quickbar [4..7]',
  ),
)
const quickbarPopoverTitle = computed(() =>
  trFb('equipment.storage.assignQuickbarTitle', 'G\u1eafn v\u00e0o thanh nhanh', 'Assign to Quickbar'),
)
const quickbarClearLabel = computed(() => trFb('equipment.storage.clearQuickbarBtn', 'G\u1ee1', 'Clear'))
const assignedSlotForTarget = computed(() =>
  quickbarTargetCell.value ? findAssignedQuickbarSlotIndex(quickbarTargetCell.value.itemId) : null,
)

function assignSlotLabel(idx: number): string {
  const key = QUICKBAR_SLOT_KEYS[idx] ?? String(idx + 4)
  return trFb('equipment.storage.assignSlotBtn', 'G\u1eafn [{key}]', 'Set [{key}]', { key })
}

function openQuickbarPopover(cell: StorageStackCell, anchorEl: HTMLElement | null): void {
  if (!isCombatQuickbarConsumable(cell.itemId)) return
  hideTooltip()
  emit('leaveStorage')
  expandPopoverOpen.value = false
  if (quickbarTargetCell.value?.itemId === cell.itemId && quickbarAnchorEl.value === anchorEl) {
    closeQuickbarPopover()
    return
  }
  quickbarTargetCell.value = cell
  quickbarAnchorEl.value = anchorEl
}

function closeQuickbarPopover(): void {
  quickbarTargetCell.value = null
  quickbarAnchorEl.value = null
}

function applyQuickbarSlot(slotIndex: number, itemId: string | null): void {
  emit('assignQuickbarSlot', slotIndex, itemId)
  injectedAssignQuickbar?.(slotIndex, itemId)
  closeQuickbarPopover()
}

let detachQuickbarListeners: (() => void) | null = null

function clearQuickbarListeners(): void {
  detachQuickbarListeners?.()
  detachQuickbarListeners = null
}

watch(quickbarPopoverOpen, (isOpen) => {
  clearQuickbarListeners()
  if (!isOpen || typeof document === 'undefined') return
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (!target) return
    const wrap = quickbarAnchorEl.value?.closest('.storage-cell-wrap')
    if (quickbarPopoverRef.value?.contains(target) || quickbarAnchorEl.value?.contains(target) || wrap?.contains(target)) {
      return
    }
    closeQuickbarPopover()
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    closeQuickbarPopover()
  }
  document.addEventListener('pointerdown', onPointerDown, true)
  if (typeof window !== 'undefined') window.addEventListener('keydown', onKeyDown, true)
  detachQuickbarListeners = () => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    if (typeof window !== 'undefined') window.removeEventListener('keydown', onKeyDown, true)
  }
})

function settlePendingConsume(): void {
  const pending = pendingConsume.value
  if (!pending) return
  const currentOwned = props.equipment.materials[pending.itemId] ?? 0
  if (currentOwned < pending.prevOwned) {
    pushSystemNotification(tr('equipment.storage.consumeOkFeedback', { name: tr(pending.nameKey) }), 'success')
    pendingConsume.value = null
    return
  }
  if (props.v3ActionError) {
    pushSystemNotification(formatStorageConsumeErrorText(props.v3ActionError, t, te, tr), 'error')
    pendingConsume.value = null
  }
}

watch(
  () => {
    const pending = pendingConsume.value
    const owned = pending ? (props.equipment.materials[pending.itemId] ?? 0) : -1
    return `${props.v3ActionError ?? ''}|${props.v3ActionErrorSeq}|${pending?.itemId ?? ''}:${owned}`
  },
  () => settlePendingConsume(),
)

watch([searchQuery, categoryFilter, sortMode, sortDir, page], () => {
  closeQuickbarPopover()
})

watch(
  () => props.activeSubTab,
  (tab) => {
    categoryFilter.value = 'all'
    if (tab !== 'materials' && sortMode.value === 'category') sortMode.value = 'default'
    searchQuery.value = ''
    page.value = 0
    pendingConsume.value = null
    expandPopoverOpen.value = false
    closeQuickbarPopover()
    hideTooltip()
    emit('leaveStorage')
  },
)

const storageData = computed(() =>
  buildStorageStacksForTab({ equipment: props.equipment, tab: props.activeSubTab }),
)
const unlockedStorageSlots = computed(() => getStorageBagCapacity(props.equipment))
const storageExpandInfo = computed(() => getNextStorageSlotUnlockInfo(props.equipment))
const formattedSilver = computed(() => Math.floor(props.equipment.silver).toLocaleString('en-US'))

const categoryDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() => buildStorageCategoryOptions(tr))
const sortDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() =>
  buildStorageSortOptions(tr, props.activeSubTab),
)

const permanentFoodGained = computed(() => {
  const val = props.v3Contracts?.sixArtsHomestead?.permanentFoodStatGained
  return typeof val === 'number' && Number.isFinite(val) ? val : 0
})

const filteredStacks = computed<readonly StorageStackCell[]>(() =>
  filterStorageStackCells(storageData.value.stacks, props.activeSubTab, categoryFilter.value, searchQuery.value, tr),
)

const sortedStacks = computed<readonly StorageStackCell[]>(() =>
  sortStorageStackCells(filteredStacks.value, sortMode.value, sortDir.value, tr),
)

const unlockedCapacityPages = computed(() =>
  Math.max(1, Math.ceil(unlockedStorageSlots.value / Math.max(1, pageSize.value))),
)
const pageCount = computed(() =>
  Math.max(unlockedCapacityPages.value, Math.ceil(sortedStacks.value.length / Math.max(1, pageSize.value))),
)
const pageIndex = computed(() => Math.min(page.value, pageCount.value - 1))

watch(pageCount, (nextCount) => {
  if (page.value > nextCount - 1) page.value = Math.max(0, nextCount - 1)
})

const gridCells = computed<readonly StorageRenderCell[]>(() =>
  buildStorageGridCells(sortedStacks.value, pageIndex.value, pageSize.value, unlockedStorageSlots.value),
)

function resolveCellIcon(cell: StorageStackCell): string {
  return resolveStorageCellIconUrl(cell)
}

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  page.value = 0
}

function onCellClick(cell: StorageStackCell): void {
  if (!cell.meta.canConsume) return
  closeQuickbarPopover()
  pendingConsume.value = { itemId: cell.itemId, nameKey: cell.meta.nameKey, prevOwned: cell.totalOwned }
  emit('v3Action', { kind: 'six_arts_homestead_v3.consume_food_wine', itemId: cell.itemId })
  void nextTick(() => settlePendingConsume())
}

function onCellHover(el: HTMLElement, cell: StorageStackCell): void {
  emit('hoverStorage', { cell, anchorRect: captureAnchorRect(el) })
}

function onPermanentStatHover(event: MouseEvent): void {
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  showTooltip(el, {
    title: tr('equipment.storage.permanentStatTooltipTitle', { used: permanentFoodGained.value }),
    description: tr('equipment.storage.permanentStatTooltipDesc'),
    badge: `${permanentFoodGained.value}/12`,
    maxWidthPx: 270,
  })
}

function onExpandBtnHover(event: MouseEvent): void {
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  showTooltip(el, buildBagExpandBtnTooltip(tr, 'equipment.storage', 'equipment.tabs.storage', storageExpandInfo.value, MAX_STORAGE_BAG_SLOTS))
}

function onLockedSlotHover(el: HTMLElement | null): void {
  if (!el || !storageExpandInfo.value.canExpand) return
  showTooltip(el, buildBagLockedSlotTooltip(tr, 'equipment.storage', storageExpandInfo.value))
}

function openExpandPopover(anchorEl: HTMLElement | null): void {
  hideTooltip()
  closeQuickbarPopover()
  if (!storageExpandInfo.value.canExpand) {
    pushSystemNotification(tr('equipment.storage.maxSlotsHint', { max: MAX_STORAGE_BAG_SLOTS }), 'info')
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
  emit('unlockStorageSlot')
}

function closeExpandPopover(): void {
  expandPopoverOpen.value = false
}

onDeactivated(() => {
  hideTooltip()
  expandPopoverOpen.value = false
  closeQuickbarPopover()
  clearQuickbarListeners()
})
onBeforeUnmount(() => {
  hideTooltip()
  expandPopoverOpen.value = false
  closeQuickbarPopover()
  clearQuickbarListeners()
})
</script>

<template>
  <div class="storage-layout" data-testid="storage-bag-tab">
    <WuxiaCard as="section" class="storage-card" data-testid="storage-bag-card">
      <div class="storage-toolbar hkh-bag-toolbar" data-testid="storage-toolbar">
        <div class="hkh-storage-search-plaque">
          <input
            v-model="searchQuery"
            type="search"
            class="hkh-storage-search"
            :placeholder="tr('equipment.storage.searchPlaceholder')"
            :aria-label="tr('equipment.storage.searchPlaceholder')"
            data-testid="storage-search-input"
            @input="page = 0"
          />
        </div>
        <WuxiaDropdownButton
          v-if="activeSubTab === 'materials'"
          :model-value="categoryFilter"
          :options="categoryDropdownOptions"
          :label="tr('equipment.storage.categoryLabel')"
          size="sm"
          select-test-id="storage-category-filter"
          @update:model-value="(val) => { categoryFilter = val as StorageCategoryFilter; page = 0 }"
        />
        <WuxiaDropdownButton
          :model-value="sortMode"
          :options="sortDropdownOptions"
          :label="tr('equipment.bagUi.sortLabel')"
          size="sm"
          select-test-id="storage-sort-select"
          @update:model-value="(val) => { sortMode = val as StorageSortMode; page = 0 }"
        />
        <WuxiaActionButton
          :filter-art="true"
          :gold="false"
          class="hkh-bag-compact-btn"
          data-testid="storage-sort-dir"
          :title="sortDir === 'asc' ? tr('equipment.bagUi.sortDirAsc') : tr('equipment.bagUi.sortDirDesc')"
          @click="toggleSortDir"
        >
          {{ sortDir === 'asc' ? UP_ARROW_GLYPH : DOWN_ARROW_GLYPH }}
        </WuxiaActionButton>

        <button
          v-if="v3Contracts?.sixArtsHomestead"
          type="button"
          class="hkh-storage-stat-badge"
          data-testid="storage-permanent-food-pill"
          @mouseenter="onPermanentStatHover"
          @mouseleave="hideTooltip"
        >
          {{ tr('equipment.storage.permanentStatBadge', { used: permanentFoodGained }) }}
        </button>

        <div class="hkh-bag-cap-chip">
          <span class="hkh-bag-cap-label" data-testid="storage-slot-capacity">
            {{ tr('equipment.storage.capacityLabel', { used: storageData.totalSlotsUsed, cap: unlockedStorageSlots }) }}
          </span>
          <button
            type="button"
            class="hkh-bag-expand-plus"
            :aria-label="tr('equipment.storage.expandSlotAria')"
            :aria-disabled="!storageExpandInfo.canExpand ? 'true' : undefined"
            data-testid="storage-expand-btn"
            @mouseenter="onExpandBtnHover"
            @mouseleave="hideTooltip"
            @click="openExpandPopover($event.currentTarget as HTMLElement)"
          >
            {{ '+' }}
          </button>
        </div>

        <div class="hkh-bag-silver-chip" data-testid="storage-silver">
          <img :src="WUXIA_COIN_ICON_URL" alt="" aria-hidden="true" class="hkh-bag-coin-icon" />
          <span>{{ formattedSilver }}</span>
        </div>
      </div>

      <div ref="gridRef" class="storage-grid hkh-bag-grid" :style="gridStyle" data-testid="storage-grid">
        <template v-for="(entry, idx) in gridCells" :key="entry.key">
          <div v-if="entry.cell && isCombatQuickbarConsumable(entry.cell.itemId)" class="storage-cell-wrap">
            <SlotView
              variant="bag"
              :fill-container="true"
              :interactive="true"
              :suppress-tooltip="true"
              :rarity="entry.cell.meta.quality"
              :icon="resolveCellIcon(entry.cell)"
              :label="`${tr(entry.cell.meta.nameKey)} (${entry.cell.stackAmount})`"
              :count="entry.cell.stackAmount"
              :count-test-id="`storage-qty-${entry.cell.stackKey}`"
              class="storage-cell hkh-bag-cell storage-cell--filled is-consumable"
              :data-testid="`storage-item-${entry.cell.stackKey}`"
              @click="onCellClick(entry.cell)"
              @contextmenu.prevent="openQuickbarPopover(entry.cell, $event.currentTarget as HTMLElement)"
              @hover="(el) => onCellHover(el, entry.cell!)"
              @leave="emit('leaveStorage')"
            />
            <button
              type="button"
              class="storage-quickbar-pin-btn"
              :class="{ 'is-pinned': findAssignedQuickbarSlotIndex(entry.cell.itemId) !== null }"
              :title="quickbarPinHintText"
              :aria-label="quickbarPinHintText"
              :data-testid="`btn-storage-quickbar-menu-${entry.cell.stackKey}`"
              @click.stop="openQuickbarPopover(entry.cell, $event.currentTarget as HTMLElement)"
            >
              {{ quickbarPinBadgeText(entry.cell.itemId) }}
            </button>
          </div>
          <SlotView
            v-else-if="entry.cell"
            variant="bag"
            :fill-container="true"
            :interactive="true"
            :suppress-tooltip="true"
            :rarity="entry.cell.meta.quality"
            :icon="resolveCellIcon(entry.cell)"
            :label="`${tr(entry.cell.meta.nameKey)} (${entry.cell.stackAmount})`"
            :count="entry.cell.stackAmount"
            :count-test-id="`storage-qty-${entry.cell.stackKey}`"
            class="storage-cell hkh-bag-cell storage-cell--filled"
            :class="{ 'is-consumable': entry.cell.meta.canConsume }"
            :data-testid="`storage-item-${entry.cell.stackKey}`"
            @click="onCellClick(entry.cell)"
            @hover="(el) => onCellHover(el, entry.cell!)"
            @leave="emit('leaveStorage')"
          />
          <SlotView
            v-else-if="entry.isLocked"
            variant="bag"
            :fill-container="true"
            :empty="true"
            :interactive="true"
            :suppress-tooltip="true"
            :label="tr('equipment.storage.expandConfirmTitle')"
            class="storage-cell hkh-bag-cell hkh-bag-cell--locked storage-cell--locked"
            :data-testid="`storage-locked-cell-${entry.globalSlotIndex}`"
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
            variant="bag"
            fill-container empty suppress-tooltip
            class="storage-cell hkh-bag-cell hkh-bag-cell--empty storage-cell--empty"
            :data-testid="`storage-empty-cell-${idx}`"
            aria-hidden="true"
          />
        </template>
      </div>

      <BagBottomPager
        :page-index="pageIndex" :page-count="pageCount" test-id-prefix="storage"
        @prev="page = Math.max(0, pageIndex - 1)" @next="page = Math.min(pageCount - 1, pageIndex + 1)"
      />
    </WuxiaCard>

    <BagSlotExpandPopover
      :open="expandPopoverOpen" :anchor-el="expandAnchorEl" kind="storage"
      :current-slots="storageExpandInfo.currentSlots" :next-slots="storageExpandInfo.nextSlotNumber"
      :max-slots="storageExpandInfo.maxSlots" :silver-cost="storageExpandInfo.silverCost"
      :silver-balance="equipment.silver" :can-expand="storageExpandInfo.canExpand"
      @confirm="confirmBuySlot" @cancel="closeExpandPopover"
    />

    <Teleport to="body">
      <div
        v-if="quickbarPopoverOpen && quickbarTargetCell"
        ref="quickbarPopoverRef"
        class="storage-quickbar-popover"
        :style="quickbarFloatingStyles"
        role="dialog"
        :aria-label="quickbarPopoverTitle"
        data-testid="storage-quickbar-popover"
      >
        <WuxiaCard tone="dark" class="storage-qb-card" :style="popScale !== 1 ? { zoom: popScale } : undefined">
          <div class="storage-qb-head">
            <strong class="storage-qb-title">{{ quickbarPopoverTitle }}</strong>
            <button
              type="button"
              class="storage-qb-close"
              aria-label="Close"
              data-testid="btn-storage-quickbar-close"
              @click="closeQuickbarPopover"
            >
              x
            </button>
          </div>
          <div class="storage-qb-item-name">{{ tr(quickbarTargetCell.meta.nameKey) }}</div>
          <div class="storage-qb-slots">
            <button
              v-for="(hk, sIdx) in QUICKBAR_SLOT_KEYS"
              :key="`qb-slot-${hk}`"
              type="button"
              class="storage-qb-btn"
              :class="{ 'is-active': assignedSlotForTarget === sIdx }"
              :data-testid="`btn-storage-assign-slot-${sIdx}`"
              @click="applyQuickbarSlot(sIdx, quickbarTargetCell.itemId)"
            >
              {{ assignSlotLabel(sIdx) }}
            </button>
          </div>
          <button
            v-if="assignedSlotForTarget !== null"
            type="button"
            class="storage-qb-clear"
            data-testid="btn-storage-clear-slot"
            @click="applyQuickbarSlot(assignedSlotForTarget, null)"
          >
            {{ quickbarClearLabel }}
          </button>
        </WuxiaCard>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.storage-layout { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.storage-card.wx-card { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; padding: 12px 14px 14px; clip-path: none; }
.storage-grid { grid-template-columns: repeat(var(--grid-columns, 14), minmax(0, 1fr)); }
.storage-cell-wrap { position: relative; width: 100%; aspect-ratio: 1 / 1; }
.storage-cell--filled { cursor: default; }
.storage-cell--filled.is-consumable { cursor: pointer; }
.storage-quickbar-pin-btn {
  position: absolute;
  top: 2px;
  left: 2px;
  z-index: 6;
  min-width: 15px;
  height: 15px;
  padding: 0 3px;
  border-radius: 3px;
  border: 1px solid rgba(196, 158, 88, 0.78);
  background: rgba(14, 18, 15, 0.92);
  color: #f3d284;
  font-family: var(--hk-font-mono);
  font-size: 9px;
  font-weight: 800;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.storage-quickbar-pin-btn:hover { background: rgba(62, 46, 20, 0.96); color: #fff6db; }
.storage-quickbar-pin-btn.is-pinned { border-color: #6bc49c; background: rgba(24, 68, 48, 0.95); color: #b9f5d8; }
.storage-quickbar-popover { position: fixed; z-index: 145; width: 210px; pointer-events: auto; }
.storage-qb-card { padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; color: #f0e3c0; font-family: var(--hk-font-ui); box-shadow: 0 14px 32px rgba(0, 0, 0, 0.62); }
.storage-qb-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-bottom: 4px; border-bottom: 1px solid rgba(196, 155, 72, 0.3); }
.storage-qb-title { font-size: 12px; font-weight: 700; color: #f3d284; }
.storage-qb-close { width: 18px; height: 18px; padding: 0; border-radius: 3px; border: 1px solid rgba(178, 138, 67, 0.45); background: rgba(34, 38, 32, 0.9); color: #e6d4ad; font-size: 10px; line-height: 1; cursor: pointer; }
.storage-qb-item-name { font-size: 11.5px; font-weight: 600; color: #e8dec6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.storage-qb-slots { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
.storage-qb-btn {
  height: 26px; padding: 0 6px; border-radius: 4px; border: 1px solid rgba(196, 155, 72, 0.45);
  background: rgba(28, 34, 29, 0.92); color: #f0dfba; font-size: 11px; font-weight: 700; cursor: pointer;
}
.storage-qb-btn:hover { border-color: #ecd082; background: rgba(64, 50, 22, 0.92); color: #fff6db; }
.storage-qb-btn.is-active { border-color: #6bc49c; background: rgba(32, 82, 58, 0.65); color: #dcf9eb; }
.storage-qb-clear {
  height: 24px; padding: 0 8px; border-radius: 4px; border: 1px solid rgba(196, 78, 62, 0.75);
  background: rgba(120, 32, 24, 0.85); color: #ffdcd6; font-size: 11px; font-weight: 700; cursor: pointer;
}
.storage-qb-clear:hover { background: rgba(154, 42, 32, 0.95); }
</style>
