// Per-slot capacity expansion for Equipment Bag (40..160 slots, 8x5) and Storage Bag (70..280 slots, 14x5).
// Base capacity is free (40 Bag / 70 Storage); each +1 slot costs min(35,000, round(250 * 1.18^n)) Silver independently per bag.

import {
  EQUIPMENT_SLOTS_PER_PAGE,
  MAX_BAG_PAGES,
  MAX_EQUIPMENT_BAG_SLOTS,
  MAX_STORAGE_BAG_SLOTS,
  STORAGE_SLOTS_PER_PAGE,
  type EquipmentSlice,
} from '../contracts/equipment'

export {
  EQUIPMENT_SLOTS_PER_PAGE,
  MAX_BAG_PAGES,
  MAX_EQUIPMENT_BAG_SLOTS,
  MAX_STORAGE_BAG_SLOTS,
  STORAGE_SLOTS_PER_PAGE,
}

export const BASE_BAG_SLOT_PRICE = 250
export const MAX_BAG_SLOT_PRICE = 35_000

export interface NextSlotUnlockInfo {
  readonly canExpand: boolean
  readonly currentSlots: number
  readonly maxSlots: number
  readonly nextSlotNumber: number | null
  readonly purchasedCount: number
  readonly silverCost: number
}

function clampBagPageCount(pages: number | undefined): number {
  if (typeof pages !== 'number' || !Number.isFinite(pages)) return 1
  return Math.max(1, Math.min(MAX_BAG_PAGES, Math.trunc(pages)))
}

export function computeNextBagSlotSilverCost(purchasedCount: number): number {
  const safeCount = Math.max(0, Math.trunc(Number.isFinite(purchasedCount) ? purchasedCount : 0))
  return Math.min(MAX_BAG_SLOT_PRICE, Math.round(BASE_BAG_SLOT_PRICE * Math.pow(1.18, safeCount)))
}

export function getEquipmentBagCapacity(
  slice: Pick<EquipmentSlice, 'unlockedBagPages' | 'unlockedBagSlots'> | undefined,
): number {
  const fromSlots =
    typeof slice?.unlockedBagSlots === 'number' && Number.isFinite(slice.unlockedBagSlots)
      ? Math.trunc(slice.unlockedBagSlots)
      : EQUIPMENT_SLOTS_PER_PAGE
  const fromPages = clampBagPageCount(slice?.unlockedBagPages) * EQUIPMENT_SLOTS_PER_PAGE
  return Math.max(
    EQUIPMENT_SLOTS_PER_PAGE,
    Math.min(MAX_EQUIPMENT_BAG_SLOTS, Math.max(fromSlots, fromPages)),
  )
}

export function getStorageBagCapacity(
  slice: Pick<EquipmentSlice, 'unlockedStoragePages' | 'unlockedStorageSlots'> | undefined,
): number {
  const fromSlots =
    typeof slice?.unlockedStorageSlots === 'number' && Number.isFinite(slice.unlockedStorageSlots)
      ? Math.trunc(slice.unlockedStorageSlots)
      : STORAGE_SLOTS_PER_PAGE
  const fromPages = clampBagPageCount(slice?.unlockedStoragePages) * STORAGE_SLOTS_PER_PAGE
  return Math.max(
    STORAGE_SLOTS_PER_PAGE,
    Math.min(MAX_STORAGE_BAG_SLOTS, Math.max(fromSlots, fromPages)),
  )
}

function buildSlotUnlockInfo(currentSlots: number, baseSlots: number, maxSlots: number): NextSlotUnlockInfo {
  const safeCurrent = Math.max(baseSlots, Math.min(maxSlots, currentSlots))
  if (safeCurrent >= maxSlots) {
    return {
      canExpand: false,
      currentSlots: safeCurrent,
      maxSlots,
      nextSlotNumber: null,
      purchasedCount: safeCurrent - baseSlots,
      silverCost: 0,
    }
  }
  const purchasedCount = Math.max(0, safeCurrent - baseSlots)
  return {
    canExpand: true,
    currentSlots: safeCurrent,
    maxSlots,
    nextSlotNumber: safeCurrent + 1,
    purchasedCount,
    silverCost: computeNextBagSlotSilverCost(purchasedCount),
  }
}

export function getNextBagSlotUnlockInfo(
  slice: Pick<EquipmentSlice, 'unlockedBagPages' | 'unlockedBagSlots'> | undefined,
): NextSlotUnlockInfo {
  return buildSlotUnlockInfo(getEquipmentBagCapacity(slice), EQUIPMENT_SLOTS_PER_PAGE, MAX_EQUIPMENT_BAG_SLOTS)
}

export function getNextStorageSlotUnlockInfo(
  slice: Pick<EquipmentSlice, 'unlockedStoragePages' | 'unlockedStorageSlots'> | undefined,
): NextSlotUnlockInfo {
  return buildSlotUnlockInfo(getStorageBagCapacity(slice), STORAGE_SLOTS_PER_PAGE, MAX_STORAGE_BAG_SLOTS)
}

export function unlockBagSlot(slice: EquipmentSlice): {
  readonly ok: boolean
  readonly reason?: 'max_slots_unlocked' | 'insufficient_silver'
  readonly unlockedBagSlots?: number
  readonly unlockedBagPages?: number
  readonly silverSpent?: number
} {
  const info = getNextBagSlotUnlockInfo(slice)
  if (!info.canExpand || info.nextSlotNumber === null) {
    return { ok: false, reason: 'max_slots_unlocked' }
  }
  const currentSilver = Number.isFinite(slice.silver) ? Math.max(0, slice.silver) : 0
  if (currentSilver < info.silverCost) {
    return { ok: false, reason: 'insufficient_silver', silverSpent: info.silverCost }
  }
  slice.silver = currentSilver - info.silverCost
  const nextSlots = info.nextSlotNumber
  const nextPages = Math.max(1, Math.min(MAX_BAG_PAGES, Math.floor(nextSlots / EQUIPMENT_SLOTS_PER_PAGE)))
  slice.unlockedBagSlots = nextSlots
  slice.unlockedBagPages = nextPages
  while (slice.overflowQueue.length > 0 && slice.bag.length < nextSlots) {
    const next = slice.overflowQueue.shift()
    if (next) slice.bag.push(next)
  }
  return {
    ok: true,
    unlockedBagSlots: nextSlots,
    unlockedBagPages: nextPages,
    silverSpent: info.silverCost,
  }
}

export function unlockStorageSlot(slice: EquipmentSlice): {
  readonly ok: boolean
  readonly reason?: 'max_slots_unlocked' | 'insufficient_silver'
  readonly unlockedStorageSlots?: number
  readonly unlockedStoragePages?: number
  readonly silverSpent?: number
} {
  const info = getNextStorageSlotUnlockInfo(slice)
  if (!info.canExpand || info.nextSlotNumber === null) {
    return { ok: false, reason: 'max_slots_unlocked' }
  }
  const currentSilver = Number.isFinite(slice.silver) ? Math.max(0, slice.silver) : 0
  if (currentSilver < info.silverCost) {
    return { ok: false, reason: 'insufficient_silver', silverSpent: info.silverCost }
  }
  slice.silver = currentSilver - info.silverCost
  const nextSlots = info.nextSlotNumber
  const nextPages = Math.max(1, Math.min(MAX_BAG_PAGES, Math.floor(nextSlots / STORAGE_SLOTS_PER_PAGE)))
  slice.unlockedStorageSlots = nextSlots
  slice.unlockedStoragePages = nextPages
  return {
    ok: true,
    unlockedStorageSlots: nextSlots,
    unlockedStoragePages: nextPages,
    silverSpent: info.silverCost,
  }
}
