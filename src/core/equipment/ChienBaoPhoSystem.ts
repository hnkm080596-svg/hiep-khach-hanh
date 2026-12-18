// Chien Bao Pho (Multi-Page Independent 6-Slot Equipment Loadouts, v3.2 #17, Phuong An 2).
// Each unlocked page holds its own independent 6 combat slots; switching swaps in place
// without returning items to StorageBag. Page 1 is free; Page 2 & 3 unlock via Silver + self-cultivated Luc Can.

import {
  MAX_EQUIPMENT_PAGES,
  SOCKETABLE_COMBAT_SLOTS,
  type CombatEquipmentSlotId,
  type EquipmentItemInstance,
  type EquipmentSlice,
  type EquippedSlots6,
} from '../contracts/equipment'
import {
  evaluateEquipmentStatRequirement,
  type EquipmentStatRequirementResult,
  type SelfCultivatedBaseStats,
} from '../stats/SelfCultivatedStats'

const EQUIPMENT_PAGE_2_STAT_THRESHOLD = 35
const EQUIPMENT_PAGE_3_GEN_GU_THRESHOLD = 85

const EQUIPMENT_PAGE_UNLOCK_SILVER_COST: Readonly<Record<number, number>> = {
  2: 10_000,
  3: 30_000,
}

export interface ChienBaoPhoPageSelfStats {
  readonly genGu: number
  readonly tiLi: number
}

export type ChienBaoPhoPageVisualStatus =
  | 'active'
  | 'unlocked'
  | 'unlockable'
  | 'locked_ineligible'

export interface ChienBaoPhoPageDescriptor {
  readonly pageIndex: 0 | 1 | 2
  readonly pageNumber: 1 | 2 | 3
  readonly status: ChienBaoPhoPageVisualStatus
  readonly silverCost: number
  readonly requirementMet: boolean
  readonly requiredGenGu: number
  readonly requiredTiLiOrGenGu: boolean
  readonly currentGenGu: number
  readonly currentTiLi: number
  readonly previousUnlocked: boolean
}

function meetsPageUnlockStats(pageNumber: number, selfStats?: ChienBaoPhoPageSelfStats): boolean {
  const genGu = selfStats?.genGu ?? 0
  const tiLi = selfStats?.tiLi ?? 0
  if (pageNumber <= 1) return true
  if (pageNumber === 2) {
    return genGu >= EQUIPMENT_PAGE_2_STAT_THRESHOLD || tiLi >= EQUIPMENT_PAGE_2_STAT_THRESHOLD
  }
  return genGu >= EQUIPMENT_PAGE_3_GEN_GU_THRESHOLD
}

export function getChienBaoPhoPageStatuses(
  slice: Pick<EquipmentSlice, 'unlockedEquipmentPages' | 'activeEquipmentPageIndex'> | undefined,
  selfStats?: ChienBaoPhoPageSelfStats,
): readonly ChienBaoPhoPageDescriptor[] {
  const rawUnlocked = slice?.unlockedEquipmentPages ?? 1
  const unlocked = Math.max(1, Math.min(MAX_EQUIPMENT_PAGES, Math.trunc(Number.isFinite(rawUnlocked) ? rawUnlocked : 1)))
  const rawActive = slice?.activeEquipmentPageIndex ?? 0
  const activeIdx = Math.max(0, Math.min(unlocked - 1, Math.trunc(Number.isFinite(rawActive) ? rawActive : 0)))
  const currentGenGu = Math.floor((selfStats?.genGu ?? 0) + 1e-6)
  const currentTiLi = Math.floor((selfStats?.tiLi ?? 0) + 1e-6)
  const indices: readonly (0 | 1 | 2)[] = [0, 1, 2]

  return indices.map((pageIndex) => {
    const pageNumber = (pageIndex + 1) as 1 | 2 | 3
    const silverCost = EQUIPMENT_PAGE_UNLOCK_SILVER_COST[pageNumber] ?? 0
    const requiredGenGu = pageNumber === 2 ? EQUIPMENT_PAGE_2_STAT_THRESHOLD : pageNumber === 3 ? EQUIPMENT_PAGE_3_GEN_GU_THRESHOLD : 0
    const requiredTiLiOrGenGu = pageNumber === 2
    const requirementMet = meetsPageUnlockStats(pageNumber, selfStats)
    const previousUnlocked = pageIndex < unlocked || pageIndex === unlocked

    let status: ChienBaoPhoPageVisualStatus
    if (pageIndex < unlocked) {
      status = pageIndex === activeIdx ? 'active' : 'unlocked'
    } else if (pageIndex === unlocked && requirementMet) {
      status = 'unlockable'
    } else {
      status = 'locked_ineligible'
    }

    return {
      pageIndex,
      pageNumber,
      status,
      silverCost,
      requirementMet,
      requiredGenGu,
      requiredTiLiOrGenGu,
      currentGenGu,
      currentTiLi,
      previousUnlocked,
    }
  })
}

function getNextEquipmentPageUnlockInfo(
  unlockedPages: number,
  selfStats?: ChienBaoPhoPageSelfStats,
): {
  readonly nextPageNumber: number | null
  readonly silverCost: number
  readonly requirementMet: boolean
  readonly requiredGenGu: number
  readonly requiredTiLiOrGenGu: boolean
} {
  const safeUnlocked = Math.max(1, Math.min(MAX_EQUIPMENT_PAGES, Math.trunc(unlockedPages)))
  if (safeUnlocked >= MAX_EQUIPMENT_PAGES) {
    return {
      nextPageNumber: null,
      silverCost: 0,
      requirementMet: false,
      requiredGenGu: 0,
      requiredTiLiOrGenGu: false,
    }
  }
  const nextPageNumber = safeUnlocked + 1
  return {
    nextPageNumber,
    silverCost: EQUIPMENT_PAGE_UNLOCK_SILVER_COST[nextPageNumber] ?? 30_000,
    requirementMet: meetsPageUnlockStats(nextPageNumber, selfStats),
    requiredGenGu: nextPageNumber === 2 ? EQUIPMENT_PAGE_2_STAT_THRESHOLD : EQUIPMENT_PAGE_3_GEN_GU_THRESHOLD,
    requiredTiLiOrGenGu: nextPageNumber === 2,
  }
}

function extractCombatSlots6(
  equipped: Partial<Record<string, EquipmentItemInstance | undefined>> | undefined,
): EquippedSlots6 {
  const out: EquippedSlots6 = {}
  if (!equipped) return out
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    const item = equipped[slotId]
    if (item && item.slotId === slotId) {
      out[slotId] = item
    }
  }
  return out
}

export function syncActivePageMirror(slice: EquipmentSlice): void {
  const unlocked = Math.max(1, Math.min(MAX_EQUIPMENT_PAGES, Math.trunc(slice.unlockedEquipmentPages ?? 1)))
  const activeIdx = Math.max(0, Math.min(unlocked - 1, Math.trunc(slice.activeEquipmentPageIndex ?? 0)))
  slice.unlockedEquipmentPages = unlocked
  slice.activeEquipmentPageIndex = activeIdx
  if (!slice.equipmentPages) slice.equipmentPages = {}
  for (let i = 0; i < unlocked; i += 1) {
    if (!slice.equipmentPages[String(i)]) {
      slice.equipmentPages[String(i)] = {}
    }
  }
  const current6 = extractCombatSlots6(slice.equipped)
  slice.equipmentPages[String(activeIdx)] = current6
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    slice.equipped[slotId] = current6[slotId]
  }
  slice.equipped.mount = undefined
}

export function switchEquipmentPage(
  slice: EquipmentSlice,
  targetPageIndex: number,
  selfStats?: SelfCultivatedBaseStats,
): {
  readonly ok: boolean
  readonly reason?: 'invalid_page_index' | 'page_locked' | 'stat_requirement_unmet'
  readonly activePageIndex?: number
  readonly statRequirement?: EquipmentStatRequirementResult
} {
  syncActivePageMirror(slice)
  if (!Number.isInteger(targetPageIndex) || targetPageIndex < 0 || targetPageIndex >= MAX_EQUIPMENT_PAGES) {
    return { ok: false, reason: 'invalid_page_index' }
  }
  if (targetPageIndex >= slice.unlockedEquipmentPages) {
    return { ok: false, reason: 'page_locked' }
  }
  if (targetPageIndex === slice.activeEquipmentPageIndex) {
    return { ok: true, activePageIndex: targetPageIndex }
  }

  const targetSlots = extractCombatSlots6(slice.equipmentPages[String(targetPageIndex)])
  if (selfStats !== undefined) {
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      const candidate = targetSlots[slotId]
      if (!candidate) continue
      const req = evaluateEquipmentStatRequirement(candidate, selfStats)
      if (!req.met) {
        return { ok: false, reason: 'stat_requirement_unmet', statRequirement: req }
      }
    }
  }

  // Persist current active page's 6 slots in place (never returning items to bag).
  slice.equipmentPages[String(slice.activeEquipmentPageIndex)] = extractCombatSlots6(slice.equipped)
  slice.activeEquipmentPageIndex = targetPageIndex

  // Activate target page's 6 slots directly onto slice.equipped.
  slice.equipmentPages[String(targetPageIndex)] = targetSlots
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    slice.equipped[slotId] = targetSlots[slotId]
  }
  slice.equipped.mount = undefined
  return { ok: true, activePageIndex: targetPageIndex }
}

export function unlockEquipmentPage(
  slice: EquipmentSlice,
  selfStats?: ChienBaoPhoPageSelfStats,
): {
  readonly ok: boolean
  readonly reason?: 'max_pages_unlocked' | 'stat_requirement_unmet' | 'insufficient_silver'
  readonly unlockedEquipmentPages?: number
  readonly silverSpent?: number
  readonly requiredGenGu?: number
  readonly requiredTiLiOrGenGu?: boolean
} {
  syncActivePageMirror(slice)
  const info = getNextEquipmentPageUnlockInfo(slice.unlockedEquipmentPages, selfStats)
  if (info.nextPageNumber === null) {
    return { ok: false, reason: 'max_pages_unlocked' }
  }
  if (!info.requirementMet) {
    return {
      ok: false,
      reason: 'stat_requirement_unmet',
      requiredGenGu: info.requiredGenGu,
      requiredTiLiOrGenGu: info.requiredTiLiOrGenGu,
    }
  }
  if (slice.silver < info.silverCost) {
    return { ok: false, reason: 'insufficient_silver', silverSpent: info.silverCost }
  }

  slice.silver -= info.silverCost
  const nextCount = slice.unlockedEquipmentPages + 1
  slice.unlockedEquipmentPages = nextCount
  slice.equipmentPages[String(nextCount - 1)] = {}
  return {
    ok: true,
    unlockedEquipmentPages: nextCount,
    silverSpent: info.silverCost,
  }
}

export function isItemEquippedOnAnyPage(slice: EquipmentSlice, instanceId: string): boolean {
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    if (slice.equipped[slotId]?.instanceId === instanceId) return true
  }
  for (const page of Object.values(slice.equipmentPages ?? {})) {
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      if (page?.[slotId]?.instanceId === instanceId) return true
    }
  }
  return false
}

export function findItemAcrossAllPages(
  slice: EquipmentSlice,
  instanceId: string,
): { readonly item: EquipmentItemInstance; readonly pageIndex: number; readonly slotId: CombatEquipmentSlotId } | null {
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    const eq = slice.equipped[slotId]
    if (eq && eq.instanceId === instanceId) {
      return { item: eq, pageIndex: slice.activeEquipmentPageIndex ?? 0, slotId }
    }
  }
  for (const [pageKey, page] of Object.entries(slice.equipmentPages ?? {})) {
    const pageIndex = Number(pageKey)
    if (!Number.isInteger(pageIndex) || pageIndex === (slice.activeEquipmentPageIndex ?? 0)) continue
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      const item = page?.[slotId]
      if (item && item.instanceId === instanceId) {
        return { item, pageIndex, slotId }
      }
    }
  }
  return null
}
