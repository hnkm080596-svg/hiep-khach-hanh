// Pure M2 equipment orchestration helpers for manual combat quickbar [4..7] assignment.

import { QUICKBAR_SLOT_COUNT, type EquipmentSlice } from '../contracts/equipment'
import { getConsumableMetaById } from '../equipment/InventoryBagCatalog'

export type QuickbarAssignFailureReason = 'invalid_slot_index' | 'not_combat_consumable'

export type QuickbarAssignResult =
  | {
      readonly ok: true
      readonly slotIndex: number
      readonly itemId: string | null
      readonly slots: readonly (string | null)[]
    }
  | {
      readonly ok: false
      readonly reason: QuickbarAssignFailureReason
    }

export function isCombatQuickbarConsumable(itemId: string): boolean {
  if (!itemId) return false
  const meta = getConsumableMetaById(itemId)
  return Boolean(meta && meta.canConsume && meta.usableInCombat !== false)
}

export function normalizeQuickbarSlots(
  raw: readonly (string | null)[] | undefined,
): [string | null, string | null, string | null, string | null] {
  const out: [string | null, string | null, string | null, string | null] = [null, null, null, null]
  if (!Array.isArray(raw)) return out
  const seen = new Set<string>()
  for (let i = 0; i < QUICKBAR_SLOT_COUNT; i += 1) {
    const val = raw[i]
    if (typeof val === 'string' && val.length > 0 && isCombatQuickbarConsumable(val) && !seen.has(val)) {
      out[i] = val
      seen.add(val)
    }
  }
  return out
}

export function assignEquipmentQuickbarSlot(
  equipment: EquipmentSlice,
  slotIndex: number,
  itemId: string | null,
): QuickbarAssignResult {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= QUICKBAR_SLOT_COUNT) {
    return { ok: false, reason: 'invalid_slot_index' }
  }
  if (itemId !== null) {
    const rawTarget: unknown = itemId
    if (typeof rawTarget !== 'string' || !isCombatQuickbarConsumable(rawTarget)) {
      return { ok: false, reason: 'not_combat_consumable' }
    }
  }
  const next = normalizeQuickbarSlots(equipment.quickbarSlotItemIds)
  if (itemId !== null) {
    for (let i = 0; i < QUICKBAR_SLOT_COUNT; i += 1) {
      if (i !== slotIndex && next[i] === itemId) {
        next[i] = null
      }
    }
  }
  next[slotIndex] = itemId
  equipment.quickbarSlotItemIds = next
  return {
    ok: true,
    slotIndex,
    itemId,
    slots: [...next],
  }
}
