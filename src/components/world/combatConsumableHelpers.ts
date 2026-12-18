// Pure combat consumable quickbar resolver supporting manual [4..7] assignment,
// pinned 0-qty preservation, and owned combat consumable picker options.
import { toRaw } from 'vue'
import { QUICKBAR_SLOT_COUNT, type EquipmentSlice } from '@/core/contracts/equipment'
import { getConsumableMetaById } from '@/core/equipment/InventoryBagCatalog'
import {
  assignEquipmentQuickbarSlot,
  isCombatQuickbarConsumable,
  normalizeQuickbarSlots,
  type QuickbarAssignResult,
} from '@/core/orchestration/SessionM2EquipmentActions'
import { ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID } from '@/data/professions/alchemyPoisonRecipes'
import { WUXIA_WINE_RECIPES_BY_OUTPUT_ID } from '@/data/professions/wineFishSilkCatalog'
import { resolveItemIconUrlById } from '@/ui/wuxiaItemIcons'

export const QUICK_CONSUMABLE_HOTKEYS = ['4', '5', '6', '7'] as const

export interface QuickCombatConsumableEntry {
  readonly slotIndex: number
  readonly itemId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly qty: number
  readonly hotkeyLabel: string
  readonly sortOrder: number
}

export interface QuickbarPickerConsumableOption {
  readonly itemId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly qty: number
  readonly category: 'pill' | 'food_tea_wine'
  readonly isAlcohol: boolean
  readonly assignedSlotIndex: number | null
  readonly sortOrder: number
}

const DEFAULT_TEA_FOOD_ICON = '/assets/ui/wuxia-ui/controls/resource-essence-v1.png'
const DEFAULT_WINE_ICON = '/assets/ui/wuxia-ui/icons/production.png'

function resolveConsumableIcon(itemId: string, iconPath?: string, isAlcohol?: boolean): string {
  const painted = resolveItemIconUrlById(itemId)
  if (painted) return painted
  if (iconPath) return iconPath
  const alchemy = ALCHEMY_POISON_RECIPES_BY_OUTPUT_ID.get(itemId)
  if (alchemy?.iconPath) return alchemy.iconPath
  if (isAlcohol || WUXIA_WINE_RECIPES_BY_OUTPUT_ID.has(itemId)) return DEFAULT_WINE_ICON
  return DEFAULT_TEA_FOOD_ICON
}

function resolveSortPriority(itemId: string, category: string, isAlcohol?: boolean): number {
  if (category === 'pill') return 0
  if (isAlcohol || WUXIA_WINE_RECIPES_BY_OUTPUT_ID.has(itemId)) return 2
  return 1
}

function readSafeMatQty(equipment: EquipmentSlice | null, itemId: string): number {
  const raw = equipment?.materials?.[itemId]
  return Math.max(0, Math.floor(typeof raw === 'number' && Number.isFinite(raw) ? raw : 0))
}

export function resolveQuickbarSlots(
  equipment: EquipmentSlice | null,
): readonly (QuickCombatConsumableEntry | null)[] {
  const assignedIds = normalizeQuickbarSlots(equipment?.quickbarSlotItemIds)
  const out: (QuickCombatConsumableEntry | null)[] = []

  for (let idx = 0; idx < QUICKBAR_SLOT_COUNT; idx += 1) {
    const itemId = assignedIds[idx]
    if (!itemId) {
      out.push(null)
      continue
    }
    const meta = getConsumableMetaById(itemId)
    if (!meta || !meta.canConsume || meta.usableInCombat === false) {
      out.push(null)
      continue
    }
    out.push({
      slotIndex: idx,
      itemId,
      nameKey: meta.nameKey,
      iconPath: resolveConsumableIcon(itemId, meta.iconPath, meta.isAlcohol),
      qty: readSafeMatQty(equipment, itemId),
      hotkeyLabel: QUICK_CONSUMABLE_HOTKEYS[idx] ?? String(idx + 4),
      sortOrder: resolveSortPriority(itemId, meta.category, meta.isAlcohol),
    })
  }
  return out
}

export function resolveQuickCombatConsumableForSlot(
  equipment: EquipmentSlice | null,
  slotIndex: number,
): QuickCombatConsumableEntry | null {
  if (!Number.isInteger(slotIndex) || slotIndex < 0 || slotIndex >= QUICKBAR_SLOT_COUNT) return null
  const entry = resolveQuickbarSlots(equipment)[slotIndex] ?? null
  return entry && entry.qty > 0 ? entry : null
}

export function listOwnedCombatConsumables(
  equipment: EquipmentSlice | null,
): readonly QuickbarPickerConsumableOption[] {
  const mats = equipment?.materials ?? {}
  const assignedIds = normalizeQuickbarSlots(equipment?.quickbarSlotItemIds)
  const slotByItemId = new Map<string, number>()
  assignedIds.forEach((id, idx) => {
    if (id && !slotByItemId.has(id)) slotByItemId.set(id, idx)
  })

  const options: QuickbarPickerConsumableOption[] = []
  for (const [itemId, rawQty] of Object.entries(mats)) {
    const qty = Math.max(0, Math.floor(typeof rawQty === 'number' && Number.isFinite(rawQty) ? rawQty : 0))
    if (qty <= 0 || !isCombatQuickbarConsumable(itemId)) continue
    const meta = getConsumableMetaById(itemId)
    if (!meta) continue
    const cat = meta.category === 'pill' ? 'pill' : 'food_tea_wine'
    options.push({
      itemId,
      nameKey: meta.nameKey,
      iconPath: resolveConsumableIcon(itemId, meta.iconPath, meta.isAlcohol),
      qty,
      category: cat,
      isAlcohol: Boolean(meta.isAlcohol),
      assignedSlotIndex: slotByItemId.get(itemId) ?? null,
      sortOrder: resolveSortPriority(itemId, meta.category, meta.isAlcohol),
    })
  }

  options.sort((a, b) => a.sortOrder - b.sortOrder || a.itemId.localeCompare(b.itemId))
  return options
}

export function applyQuickbarFallbackAssign(
  equipment: EquipmentSlice,
  slotIndex: number,
  itemId: string | null,
  cachedFallback: readonly (string | null)[] | null,
): { readonly equipment: EquipmentSlice; readonly slots: (string | null)[] } | null {
  const nextEq = structuredClone(toRaw(equipment))
  if (cachedFallback && !nextEq.quickbarSlotItemIds) nextEq.quickbarSlotItemIds = [...cachedFallback]
  const res: QuickbarAssignResult = assignEquipmentQuickbarSlot(nextEq, slotIndex, itemId)
  return res.ok ? { equipment: nextEq, slots: [...res.slots] } : null
}

function quickbarArraysEqual(
  a: readonly (string | null)[] | undefined,
  b: readonly (string | null)[],
): boolean {
  if (!a || a.length !== QUICKBAR_SLOT_COUNT) return false
  for (let i = 0; i < QUICKBAR_SLOT_COUNT; i += 1) {
    if ((a[i] ?? null) !== (b[i] ?? null)) return false
  }
  return true
}

export function patchEquipmentWithFallbackQuickbar(
  equipment: EquipmentSlice | null,
  cachedFallback: readonly (string | null)[] | null,
): EquipmentSlice | null {
  if (!equipment || !cachedFallback) return null
  if (quickbarArraysEqual(equipment.quickbarSlotItemIds, cachedFallback)) return null
  const patched = structuredClone(toRaw(equipment))
  patched.quickbarSlotItemIds = [...cachedFallback]
  return patched
}
