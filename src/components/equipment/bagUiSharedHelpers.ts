// Shared option builders, sorters, cell builders, and tooltip formatters for EquipmentBagGrid and StorageBagTab.
import type { WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import type { WuxiaTooltipPayload } from '@/composables/useTooltip'
import {
  EQUIPMENT_RARITIES,
  MAX_EQUIPMENT_BAG_SLOTS,
  MAX_STORAGE_BAG_SLOTS,
  SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance,
  type EquipmentSlice,
  type EquipmentSlotId,
} from '@/core/contracts/equipment'
import type { NextSlotUnlockInfo } from '@/core/equipment/EquipmentBagPageSystem'
import { computeEquipmentItemV3Power } from '@/core/equipment/EquipmentV3Policy'
import {
  getQualityRank,
  type ConsumableCategoryKey,
  type MaterialCategoryKey,
  type StorageStackCell,
  type StorageSubTabId,
} from '@/core/equipment/InventoryBagCatalog'

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string
export type GearSlotFilter = 'all' | EquipmentSlotId
export type GearSortMode = 'default' | 'rarity' | 'realm' | 'slot' | 'name' | 'power'
export type StorageSortMode = 'default' | 'quality' | 'amount' | 'name' | 'category'
export type StorageCategoryFilter = 'all' | MaterialCategoryKey | ConsumableCategoryKey

export interface BagRenderCell {
  readonly key: string
  readonly item: EquipmentItemInstance | null
  readonly globalSlotIndex: number
  readonly isLocked: boolean
}

export interface StorageRenderCell {
  readonly key: string
  readonly cell: StorageStackCell | null
  readonly globalSlotIndex: number
  readonly isLocked: boolean
}

const MATERIAL_CATEGORIES: readonly MaterialCategoryKey[] = ['ore', 'wood', 'herb', 'elixir', 'mineral', 'blueprint', 'other']

export function buildGearSlotFilterOptions(tr: TranslateFn): readonly WuxiaDropdownOption[] {
  return [
    { value: 'all', label: tr('equipment.bagUi.slotFilterAll') },
    ...SOCKETABLE_COMBAT_SLOTS.map((slotId) => ({ value: slotId, label: tr(`equipment.slots.${slotId}`) })),
  ]
}

export function buildGearSortModeOptions(tr: TranslateFn): readonly WuxiaDropdownOption[] {
  return [
    { value: 'default', label: tr('equipment.bagUi.sortModes.default') },
    { value: 'rarity', label: tr('equipment.bagUi.sortModes.rarity') },
    { value: 'realm', label: tr('equipment.bagUi.sortModes.realm') },
    { value: 'slot', label: tr('equipment.bagUi.sortModes.slot') },
    { value: 'name', label: tr('equipment.bagUi.sortModes.name') },
    { value: 'power', label: tr('equipment.bagUi.sortModes.power') },
  ]
}

export function sortGearBagItems(
  items: readonly EquipmentItemInstance[],
  sortMode: GearSortMode,
  sortDir: 'asc' | 'desc',
  equipment: EquipmentSlice,
  tr: TranslateFn,
): readonly EquipmentItemInstance[] {
  if (sortMode === 'default') return items
  const dir = sortDir === 'asc' ? 1 : -1
  return [...items].sort((a, b) => {
    let cmp = 0
    if (sortMode === 'rarity') {
      cmp = EQUIPMENT_RARITIES.indexOf(a.rarity) - EQUIPMENT_RARITIES.indexOf(b.rarity)
    } else if (sortMode === 'realm') {
      cmp = a.tierIndex - b.tierIndex
    } else if (sortMode === 'slot') {
      cmp =
        SOCKETABLE_COMBAT_SLOTS.indexOf(a.slotId as (typeof SOCKETABLE_COMBAT_SLOTS)[number]) -
        SOCKETABLE_COMBAT_SLOTS.indexOf(b.slotId as (typeof SOCKETABLE_COMBAT_SLOTS)[number])
    } else if (sortMode === 'name') {
      cmp = tr(a.nameKey).localeCompare(tr(b.nameKey))
    } else if (sortMode === 'power') {
      const powA = computeEquipmentItemV3Power(a, equipment.slotEnhanceLevels[a.slotId] ?? 0)
      const powB = computeEquipmentItemV3Power(b, equipment.slotEnhanceLevels[b.slotId] ?? 0)
      cmp = powA - powB
    }
    return cmp * dir
  })
}

export function buildGearGridCells(
  items: readonly EquipmentItemInstance[],
  pageIndex: number,
  pageSize: number,
  unlockedSlots: number,
): readonly BagRenderCell[] {
  const start = pageIndex * pageSize
  const cells: BagRenderCell[] = []
  for (let idx = 0; idx < pageSize; idx += 1) {
    const globalSlotIndex = start + idx
    const item = items[globalSlotIndex] ?? null
    const isLocked = !item && globalSlotIndex >= unlockedSlots && globalSlotIndex < MAX_EQUIPMENT_BAG_SLOTS
    cells.push({
      key: item ? item.instanceId : isLocked ? `locked-${globalSlotIndex}` : `empty-${idx}`,
      item,
      globalSlotIndex,
      isLocked,
    })
  }
  return cells
}

export function buildStorageCategoryOptions(tr: TranslateFn): readonly WuxiaDropdownOption[] {
  return [
    { value: 'all', label: tr('equipment.storage.categories.all') },
    ...MATERIAL_CATEGORIES.map((cat) => ({ value: cat, label: tr(`equipment.storage.categories.${cat}`) })),
  ]
}

export function buildStorageSortOptions(tr: TranslateFn, activeSubTab: StorageSubTabId): readonly WuxiaDropdownOption[] {
  const base: WuxiaDropdownOption[] = [
    { value: 'default', label: tr('equipment.storage.sortModes.default') },
    { value: 'quality', label: tr('equipment.storage.sortModes.quality') },
    { value: 'amount', label: tr('equipment.storage.sortModes.amount') },
    { value: 'name', label: tr('equipment.storage.sortModes.name') },
  ]
  if (activeSubTab === 'materials') {
    base.push({ value: 'category', label: tr('equipment.storage.sortModes.category') })
  }
  return base
}

export function filterStorageStackCells(
  stacks: readonly StorageStackCell[],
  activeSubTab: StorageSubTabId,
  categoryFilter: StorageCategoryFilter,
  searchQuery: string,
  tr: TranslateFn,
): readonly StorageStackCell[] {
  const q = searchQuery.trim().toLowerCase()
  return stacks.filter((cell) => {
    if (activeSubTab === 'materials' && categoryFilter !== 'all' && cell.meta.category !== categoryFilter) {
      return false
    }
    if (!q) return true
    return tr(cell.meta.nameKey).toLowerCase().includes(q) || cell.itemId.toLowerCase().includes(q)
  })
}

export function sortStorageStackCells(
  stacks: readonly StorageStackCell[],
  sortMode: StorageSortMode,
  sortDir: 'asc' | 'desc',
  tr: TranslateFn,
): readonly StorageStackCell[] {
  if (sortMode === 'default') return stacks
  const dir = sortDir === 'asc' ? 1 : -1
  return [...stacks].sort((a, b) => {
    if (a.itemId === b.itemId) return a.stackIndex - b.stackIndex
    let cmp = 0
    if (sortMode === 'quality') cmp = getQualityRank(a.meta.quality) - getQualityRank(b.meta.quality)
    else if (sortMode === 'amount') cmp = a.totalOwned - b.totalOwned
    else if (sortMode === 'name') cmp = tr(a.meta.nameKey).localeCompare(tr(b.meta.nameKey))
    else if (sortMode === 'category') cmp = a.meta.category.localeCompare(b.meta.category)
    if (cmp !== 0) return cmp * dir
    return a.itemId.localeCompare(b.itemId)
  })
}

export function buildStorageGridCells(
  stacks: readonly StorageStackCell[],
  pageIndex: number,
  pageSize: number,
  unlockedSlots: number,
): readonly StorageRenderCell[] {
  const start = pageIndex * pageSize
  const cells: StorageRenderCell[] = []
  for (let idx = 0; idx < pageSize; idx += 1) {
    const globalSlotIndex = start + idx
    const cell = stacks[globalSlotIndex] ?? null
    const isLocked = !cell && globalSlotIndex >= unlockedSlots && globalSlotIndex < MAX_STORAGE_BAG_SLOTS
    cells.push({
      key: cell ? cell.stackKey : isLocked ? `st-locked-${globalSlotIndex}` : `st-empty-${idx}`,
      cell,
      globalSlotIndex,
      isLocked,
    })
  }
  return cells
}

export function buildBagExpandBtnTooltip(
  tr: TranslateFn,
  keyPrefix: 'equipment.bagUi' | 'equipment.storage',
  maxTitleKey: string,
  info: NextSlotUnlockInfo,
  maxSlots: number,
): WuxiaTooltipPayload {
  if (!info.canExpand) {
    return {
      title: tr(maxTitleKey),
      description: tr(`${keyPrefix}.maxSlotsHint`, { max: maxSlots }),
      maxWidthPx: 250,
    }
  }
  return {
    title: tr(`${keyPrefix}.expandConfirmTitle`),
    description: tr(`${keyPrefix}.expandSlotBtnHint`, {
      cost: info.silverCost.toLocaleString('en-US'),
    }),
    maxWidthPx: 250,
  }
}

export function buildBagLockedSlotTooltip(
  tr: TranslateFn,
  keyPrefix: 'equipment.bagUi' | 'equipment.storage',
  info: NextSlotUnlockInfo,
): WuxiaTooltipPayload {
  return {
    title: tr(`${keyPrefix}.expandConfirmTitle`),
    description: tr(`${keyPrefix}.lockedSlotTooltip`, {
      cost: info.silverCost.toLocaleString('en-US'),
    }),
    maxWidthPx: 250,
  }
}

export function formatStorageConsumeErrorText(
  reason: string,
  t: TranslateFn,
  te: (key: string) => boolean,
  tr: TranslateFn,
): string {
  const mappedKey = `equipment.storage.errors.${reason}`
  const localized = te(mappedKey)
    ? t(mappedKey)
    : te('equipment.storage.errors.unknown_error')
      ? t('equipment.storage.errors.unknown_error')
      : reason
  return tr('equipment.storage.consumeErrorPrefix', { reason: localized })
}
