// Authoritative Pillar 4 Equipment domain: 7 slots (incl. mount #7), EnhanceCurve,
// Wash/Refine/Dissolve, 4-page Bag (40/page + 20 overflow),
// 3-Tier Wuxia Blueprint/Mineral Ladder, and Silver NPC Merchant.

import {
  BLUEPRINT_PASSIVE_BY_ID,
  resolvePreciousMineralBonuses,
} from '../../data/equipment/blueprintsAndMineralsCatalog'
import { createEquipmentItemInstance } from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_BY_ID, STARTER_MERCHANT_CATALOG } from '../../data/shops/starterMerchantCatalog'
import {
  EQUIPMENT_OVERFLOW_CAP, EQUIPMENT_PROTECTION_CAP, EQUIPMENT_RARITIES,
  EQUIPMENT_SLOT_IDS, MAX_SLOT_ENHANCE_LEVEL, SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance, type EquipmentRarity, type EquipmentSlice,
  type EquipmentSlotId, type V3SubAffixEntry,
} from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { inferWeaponQualificationFromTemplateId } from '../stats/QualificationSystem'
import { isPlayerBareHanded } from './UnarmedMastery'
import type { StatModifier } from '../contracts/stats'
import type { ProfessionEconomySlice, SilverLedgerState } from '../contracts/professionEconomy'
import { creditSilver, previewSilverCredit } from '../economy/SilverLedger'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import {
  evaluateEquipmentStatRequirement,
  type EquipmentStatRequirementResult,
  type SelfCultivatedBaseStats,
} from '../stats/SelfCultivatedStats'
import { findItemAcrossAllPages, syncActivePageMirror } from './ChienBaoPhoSystem'
import { getEquipmentBagCapacity } from './EquipmentBagPageSystem'
import { canAddStorageStack, creditMaterialWithStorageGuard } from './InventoryBagCatalog'
import {
  computeRefineSilverCost,
  computeWashSilverCost,
  refineV3SubAffixesUpward,
  resolveCongTuongForgePerks,
  rollV3SubAffixesForWash,
} from './CongTuongForgePolicy'
import { ITEM_RARITY_FORGE_USES, resolveItemForgeUses, v3SubAffixesToStatModifiers } from './V3SubAffixCatalog'

export function createDefaultEquipmentSlice(
  initialSilver = 0,
): EquipmentSlice & { unlockedBagPages: number; unlockedStoragePages: number } {
  return {
    silver: Math.max(0, initialSilver),
    slotEnhanceLevels: {
      weapon: 0, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 0,
    },
    equipped: {},
    equipmentPages: { '0': {} },
    activeEquipmentPageIndex: 0,
    unlockedEquipmentPages: 1,
    unlockedBagPages: 1,
    unlockedStoragePages: 1,
    mountState: { tier: 0, mountId: null },
    bag: [],
    overflowQueue: [],
    materials: {},
  }
}

function getSlotEnhanceScale(slotId: EquipmentSlotId, level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SLOT_ENHANCE_LEVEL, level))
  return slotId === 'mount' ? 1 + clamped * 0.01 : 1 + clamped * 0.04
}

function getSlotEnhanceSilverCost(currentLevel: number): number {
  return Math.round(50 * Math.pow(1.25, Math.max(0, currentLevel)))
}

export function addEquipmentToBag(
  slice: EquipmentSlice,
  item: EquipmentItemInstance,
): { readonly ok: boolean; readonly destination: 'bag' | 'overflow' | 'full' } {
  if (slice.bag.length < getEquipmentBagCapacity(slice)) {
    slice.bag.push(item)
    return { ok: true, destination: 'bag' }
  }
  if (slice.overflowQueue.length < EQUIPMENT_OVERFLOW_CAP) {
    slice.overflowQueue.push(item)
    return { ok: true, destination: 'overflow' }
  }
  return { ok: false, destination: 'full' }
}

function claimOverflowToBag(slice: EquipmentSlice): number {
  const bagCapacity = getEquipmentBagCapacity(slice)
  let moved = 0
  while (slice.overflowQueue.length > 0 && slice.bag.length < bagCapacity) {
    const next = slice.overflowQueue.shift()!
    slice.bag.push(next)
    moved += 1
  }
  return moved
}

export function equipItemFromBag(
  slice: EquipmentSlice,
  instanceId: string,
  selfStats?: SelfCultivatedBaseStats,
): {
  readonly ok: boolean
  readonly reason?:
    | 'not_found'
    | 'bag_and_overflow_full'
    | 'mount_managed_by_ma_phu'
    | 'stat_requirement_unmet'
  readonly statRequirement?: EquipmentStatRequirementResult
} {
  const bagIdx = slice.bag.findIndex((i) => i.instanceId === instanceId)
  if (bagIdx < 0) return { ok: false, reason: 'not_found' }
  const target = slice.bag[bagIdx]!
  if (target.slotId === 'mount') return { ok: false, reason: 'mount_managed_by_ma_phu' }
  if (selfStats !== undefined) {
    const req = evaluateEquipmentStatRequirement(target, selfStats)
    if (!req.met) {
      return { ok: false, reason: 'stat_requirement_unmet', statRequirement: req }
    }
  }
  const prev = slice.equipped[target.slotId]
  slice.bag.splice(bagIdx, 1)
  slice.equipped[target.slotId] = target
  if (prev) {
    const added = addEquipmentToBag(slice, prev)
    if (!added.ok) {
      // Revert swap atomically if overflow is full.
      slice.equipped[target.slotId] = prev
      slice.bag.splice(bagIdx, 0, target)
      return { ok: false, reason: 'bag_and_overflow_full' }
    }
  }
  syncActivePageMirror(slice)
  return { ok: true }
}

export function unequipSlotToBag(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
): { readonly ok: boolean; readonly reason?: 'empty_slot' | 'bag_and_overflow_full' | 'mount_managed_by_ma_phu' } {
  if (slotId === 'mount') return { ok: false, reason: 'mount_managed_by_ma_phu' }
  const current = slice.equipped[slotId]
  if (!current) return { ok: false, reason: 'empty_slot' }
  const added = addEquipmentToBag(slice, current)
  if (!added.ok) return { ok: false, reason: 'bag_and_overflow_full' }
  slice.equipped[slotId] = undefined
  syncActivePageMirror(slice)
  return { ok: true }
}

export function enhanceEquipmentSlot(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
  options?: { readonly congTuongScore?: number },
): {
  readonly ok: boolean
  readonly reason?: 'max_level' | 'cong_tuong_cap_reached' | 'insufficient_silver' | 'mount_managed_by_ma_phu'
  readonly newLevel?: number
} {
  if (slotId === 'mount') return { ok: false, reason: 'mount_managed_by_ma_phu' }
  const level = slice.slotEnhanceLevels[slotId]
  if (level >= MAX_SLOT_ENHANCE_LEVEL) return { ok: false, reason: 'max_level' }
  const perks = resolveCongTuongForgePerks(options?.congTuongScore ?? 0)
  if (level >= perks.maxSlotEnhanceLevel) return { ok: false, reason: 'cong_tuong_cap_reached' }
  const cost = Math.max(1, Math.round(getSlotEnhanceSilverCost(level) * (1 - perks.silverFeeDiscountRate)))
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost
  const next = level + 1
  slice.slotEnhanceLevels[slotId] = next
  return { ok: true, newLevel: next }
}

function findItemByInstanceId(slice: EquipmentSlice, instanceId: string): EquipmentItemInstance | null {
  const equippedMatch = findItemAcrossAllPages(slice, instanceId)
  if (equippedMatch) return equippedMatch.item
  return slice.bag.find((i) => i.instanceId === instanceId) ?? null
}

export function countLockedEquipmentItems(slice: EquipmentSlice): number {
  const seenLockedIds = new Set<string>()
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    const eq = slice.equipped[slotId]
    if (eq?.locked) seenLockedIds.add(eq.instanceId)
  }
  for (const page of Object.values(slice.equipmentPages ?? {})) {
    for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
      const item = page?.[slotId]
      if (item?.locked) seenLockedIds.add(item.instanceId)
    }
  }
  for (const item of slice.bag) {
    if (item.locked) seenLockedIds.add(item.instanceId)
  }
  for (const item of slice.overflowQueue) {
    if (item.locked) seenLockedIds.add(item.instanceId)
  }
  return seenLockedIds.size
}

export function toggleEquipmentItemLock(
  slice: EquipmentSlice,
  instanceId: string,
  nextLocked?: boolean,
): { readonly ok: boolean; readonly locked?: boolean; readonly reason?: 'not_found' | 'protection_cap' } {
  const item = findItemByInstanceId(slice, instanceId) ?? slice.overflowQueue.find((i) => i.instanceId === instanceId) ?? null
  if (!item) return { ok: false, reason: 'not_found' }
  const target = nextLocked ?? !Boolean(item.locked)
  if (target === Boolean(item.locked)) return { ok: true, locked: target }
  if (target && countLockedEquipmentItems(slice) >= EQUIPMENT_PROTECTION_CAP) return { ok: false, reason: 'protection_cap' }
  item.locked = target
  return { ok: true, locked: target }
}

export interface WashEquipmentOptions {
  readonly congTuongScore?: number
  readonly lockedIndices?: readonly number[]
  readonly commitImmediately?: boolean
  readonly nowMs?: number
}

export function washEquipmentSubAffixes(
  slice: EquipmentSlice,
  instanceId: string,
  rng: () => number,
  options?: WashEquipmentOptions,
): {
  readonly ok: boolean
  readonly reason?:
    | 'not_found'
    | 'no_sub_affixes'
    | 'no_forge_uses'
    | 'insufficient_silver'
    | 'pending_forge_preview_exists'
  readonly previewPending?: boolean
} {
  if (slice.pendingForgePreview) {
    return { ok: false, reason: 'pending_forge_preview_exists' }
  }
  const item = findItemByInstanceId(slice, instanceId)
  if (!item) return { ok: false, reason: 'not_found' }
  if (!item.v3SubAffixes || item.v3SubAffixes.length === 0) {
    return { ok: false, reason: 'no_sub_affixes' }
  }
  const forge = resolveItemForgeUses(item)
  if (forge.remaining <= 0) {
    return { ok: false, reason: 'no_forge_uses' }
  }
  const congTuongScore = options?.congTuongScore ?? 0
  const lockedIndices = options?.lockedIndices ?? []
  const rolled = rollV3SubAffixesForWash({
    item,
    lockedIndices,
    congTuongScore,
    rng,
  })
  const cost = computeWashSilverCost({
    tierIndex: item.tierIndex,
    lockedCount: rolled.appliedLockedIndices.length,
    congTuongScore,
  })
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost
  item.forgeUsesTotal = forge.total
  item.forgeUsesRemaining = forge.remaining - 1

  if (options?.commitImmediately === false) {
    slice.pendingForgePreview = {
      instanceId: item.instanceId,
      kind: 'wash',
      lockedIndices: rolled.appliedLockedIndices,
      candidateV3SubAffixes: rolled.entries,
      createdAtMs: Math.max(0, options?.nowMs ?? 0),
    }
    return { ok: true, previewPending: true }
  }

  item.v3SubAffixes = rolled.entries
  item.subAffixes = v3SubAffixesToStatModifiers(item)
  return { ok: true, previewPending: false }
}

export function commitForgePreview(
  slice: EquipmentSlice,
  instanceId?: string,
): { readonly ok: boolean; readonly reason?: 'no_pending_preview' | 'not_found' } {
  const preview = slice.pendingForgePreview
  if (!preview || (instanceId && preview.instanceId !== instanceId)) {
    return { ok: false, reason: 'no_pending_preview' }
  }
  const item = findItemByInstanceId(slice, preview.instanceId)
  if (!item) {
    slice.pendingForgePreview = undefined
    return { ok: false, reason: 'not_found' }
  }
  item.v3SubAffixes = preview.candidateV3SubAffixes.map((e) => ({ ...e }))
  item.subAffixes = v3SubAffixesToStatModifiers(item)
  slice.pendingForgePreview = undefined
  return { ok: true }
}

export function discardForgePreview(slice: EquipmentSlice): boolean {
  if (!slice.pendingForgePreview) return false
  slice.pendingForgePreview = undefined
  return true
}

export interface RefineEquipmentOptions {
  readonly congTuongScore?: number
  readonly rng?: () => number
}

// Strict monotonic-upward Tinh Luyen (Owner Ruling #5): never alters rarity or line count; only raises sub-affix values.
export function refineEquipmentItem(
  slice: EquipmentSlice,
  instanceId: string,
  options?: RefineEquipmentOptions,
): {
  readonly ok: boolean
  readonly reason?:
    | 'not_found'
    | 'no_sub_affixes'
    | 'no_forge_uses'
    | 'already_max_refined'
    | 'insufficient_silver'
    | 'pending_forge_preview_exists'
  readonly rarity?: EquipmentRarity
} {
  if (slice.pendingForgePreview) {
    return { ok: false, reason: 'pending_forge_preview_exists' }
  }
  const item = findItemByInstanceId(slice, instanceId)
  if (!item) return { ok: false, reason: 'not_found' }
  if (!item.v3SubAffixes || item.v3SubAffixes.length === 0) {
    return { ok: false, reason: 'no_sub_affixes' }
  }
  const forge = resolveItemForgeUses(item)
  if (forge.remaining <= 0) {
    return { ok: false, reason: 'no_forge_uses' }
  }
  const congTuongScore = options?.congTuongScore ?? 0
  const rng = options?.rng ?? (() => 0.5)

  const refined = refineV3SubAffixesUpward({
    item,
    congTuongScore,
    rng,
  })
  if (!refined.anyStatIncreased) {
    return { ok: false, reason: 'already_max_refined' }
  }
  const cost = computeRefineSilverCost({
    tierIndex: item.tierIndex,
    rarity: item.rarity,
    congTuongScore,
  })
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost
  item.forgeUsesTotal = forge.total
  item.forgeUsesRemaining = forge.remaining - 1

  item.v3SubAffixes = refined.entries
  item.subAffixes = v3SubAffixesToStatModifiers(item)
  return { ok: true, rarity: item.rarity }
}

function capDissolveSilverByMerchantCatalog(item: EquipmentItemInstance, rawSilver: number): number {
  const matched = STARTER_MERCHANT_CATALOG.filter((e) => e.templateId === item.templateId)
  if (matched.length === 0) return rawSilver
  let minMerchantPrice = Number.POSITIVE_INFINITY
  for (const entry of matched) {
    if (entry.silverPrice < minMerchantPrice) minMerchantPrice = entry.silverPrice
  }
  // Even with max 40% merchant discount (0.60x price), 0.45x base keeps dissolve <= 0.75x purchase silver (zero arbitrage).
  return Math.max(1, Math.min(rawSilver, Math.floor(minMerchantPrice * 0.45)))
}

export function dissolveBagEquipment(
  slice: EquipmentSlice,
  instanceId: string,
  ledgerContext?: {
    readonly ledger: SilverLedgerState
    readonly economySlice?: ProfessionEconomySlice
    readonly selfLucCanSum?: number
    readonly nowMs: number
    readonly congTuongScore?: number
  },
  congTuongScoreArg?: number,
): {
  readonly ok: boolean
  readonly reason?: 'not_found' | 'locked_item' | 'mount_cannot_dissolve' | 'silver_escrow_full'
  readonly escrowReleased?: number
  readonly silverEscrowed?: number
  readonly silverGained?: number
} {
  const idx = slice.bag.findIndex((i) => i.instanceId === instanceId)
  if (idx < 0) return { ok: false, reason: 'not_found' }
  const item = slice.bag[idx]!
  if (item.slotId === 'mount') return { ok: false, reason: 'mount_cannot_dissolve' }
  if (item.locked || slice.pendingForgePreview?.instanceId === item.instanceId) {
    return { ok: false, reason: 'locked_item' }
  }
  const rarityIdx = Math.max(0, EQUIPMENT_RARITIES.indexOf(item.rarity))
  const baseSalvage = 25 * (rarityIdx + 1) * (item.tierIndex + 1)
  const score = congTuongScoreArg ?? ledgerContext?.congTuongScore ?? 0
  const perks = resolveCongTuongForgePerks(score)
  const yieldMult = item.origin === 'merchant' ? 1 : perks.dissolveYieldMultiplier
  const scaledSalvage = Math.max(1, Math.round(baseSalvage * yieldMult))
  const rawSilver = item.origin === 'merchant' ? capDissolveSilverByMerchantCatalog(item, scaledSalvage) : scaledSalvage
  let silverGained = rawSilver
  let silverEscrowed = 0
  let escrowReleased = 0
  if (ledgerContext) {
    const quote = previewSilverCredit(slice, ledgerContext.ledger, rawSilver, 'general', ledgerContext.selfLucCanSum ?? 0, ledgerContext.nowMs)
    if (quote.cappedRemainder > 0) return { ok: false, reason: 'silver_escrow_full' }
    const result = creditSilver(
      slice,
      ledgerContext.ledger,
      rawSilver,
      'general',
      ledgerContext.selfLucCanSum ?? 0,
      ledgerContext.nowMs,
    )
    escrowReleased = result.escrowReleased
    silverGained = result.credited - escrowReleased
    silverEscrowed = result.escrowedAmount
  } else {
    slice.silver += rawSilver
  }
  slice.bag.splice(idx, 1)
  creditMaterialWithStorageGuard(slice, 'iron_scrap', rarityIdx + 1, { economySlice: ledgerContext?.economySlice, nowMs: ledgerContext?.nowMs })
  claimOverflowToBag(slice)
  return { ok: true, silverGained, silverEscrowed, escrowReleased }
}

function collectSingleSlotStatModifiers(
  slotId: EquipmentSlotId,
  item: EquipmentItemInstance,
  slotEnhanceLevel: number | undefined,
  mods: StatModifier[],
): void {
  const scale = getSlotEnhanceScale(slotId, slotEnhanceLevel ?? 0)
  for (const m of item.baseModifiers) {
    mods.push({
      ...m,
      ...(m.flat !== undefined ? { flat: Math.round(m.flat * scale * 100) / 100 } : {}),
      ...(m.percent !== undefined ? { percent: Math.round(m.percent * scale * 1000) / 1000 } : {}),
    })
  }
  const hasV3Subs = Boolean(item.v3SubAffixes && item.v3SubAffixes.length > 0)
  mods.push(...(hasV3Subs ? v3SubAffixesToStatModifiers(item) : item.subAffixes))
  if (slotId === 'mount') return
  if (item.infusedMineralId) {
    mods.push(...resolvePreciousMineralBonuses(item.infusedMineralId, item.tierIndex, slotId).statModifiers)
  }
  if (item.blueprintPassiveId) {
    const passive = BLUEPRINT_PASSIVE_BY_ID[item.blueprintPassiveId]
    if (passive) mods.push(...passive.legacyModifiers)
  }
}

export function aggregateEquipmentStatModifiers(slice: EquipmentSlice): StatModifier[] {
  const mods: StatModifier[] = []
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const item = slice.equipped[slotId]
    if (item) collectSingleSlotStatModifiers(slotId, item, slice.slotEnhanceLevels[slotId], mods)
  }
  return mods
}

export function buyFromStarterMerchant(input: {
  readonly slice: EquipmentSlice
  readonly entryId: string
  readonly playerRealmId?: RealmId
  readonly discountRatio?: number
  readonly surchargeRatio?: number
  readonly instanceId: string
  readonly rng?: () => number
  readonly v3SubAffixes?: readonly V3SubAffixEntry[]
}): {
  readonly ok: boolean
  readonly reason?: 'unknown_entry' | 'realm_too_low' | 'insufficient_silver' | 'bag_full'
  readonly item?: EquipmentItemInstance
  readonly materialId?: string
  readonly materialQty?: number
  readonly finalPrice?: number
} {
  const entry = STARTER_MERCHANT_BY_ID.get(input.entryId)
  if (!entry) return { ok: false, reason: 'unknown_entry' }
  if (input.playerRealmId && entry.minRealmId && getRealmTierIndex(input.playerRealmId) < getRealmTierIndex(entry.minRealmId)) {
    return { ok: false, reason: 'realm_too_low' }
  }
  const discount = Math.max(0, Math.min(0.4, input.discountRatio ?? 0))
  const surcharge = Math.max(0, Math.min(0.5, input.surchargeRatio ?? 0))
  const finalPrice = Math.max(1, Math.round(entry.silverPrice * (1 - discount) * (1 + surcharge)))
  if (input.slice.silver < finalPrice) return { ok: false, reason: 'insufficient_silver' }

  if (entry.entryKind === 'material' && entry.materialId) {
    const qty = Math.max(1, Math.trunc(entry.materialQty ?? 1))
    if (
      !canAddStorageStack({
        equipment: input.slice,
        itemId: entry.materialId,
        amount: qty,
      })
    ) {
      return { ok: false, reason: 'bag_full' }
    }
    input.slice.silver -= finalPrice
    input.slice.materials[entry.materialId] = (input.slice.materials[entry.materialId] ?? 0) + qty
    return { ok: true, materialId: entry.materialId, materialQty: qty, finalPrice }
  }

  const rng = input.rng ?? Math.random
  const rawRoll = rng()
  const unitRoll = Number.isFinite(rawRoll) ? Math.max(0, Math.min(0.999999, rawRoll)) : 0.5
  const baseRollFactor = Number((0.9 + unitRoll * 0.2).toFixed(4))
  const slotId = entry.slotId ?? 'weapon'
  const rarity: EquipmentRarity = entry.rarity ?? 'common'
  const forgeTotal = ITEM_RARITY_FORGE_USES[rarity] ?? 2
  const item = createEquipmentItemInstance({
    instanceId: input.instanceId,
    templateId: entry.templateId,
    nameKey: entry.nameKey,
    slotId,
    ...(entry.weaponType ? { weaponType: entry.weaponType } : {}),
    tierIndex: entry.tierIndex,
    rarity,
    origin: 'merchant',
    tierOrigin: 'merchant',
    baseRollFactor,
    forgeUsesTotal: forgeTotal,
    forgeUsesRemaining: forgeTotal,
    rng,
    ...(input.v3SubAffixes !== undefined
      ? { v3SubAffixes: input.v3SubAffixes }
      : { subAffixRollOptions: { minSubAffixCount: 1, maxSubAffixCount: 1 } }),
  })
  const added = addEquipmentToBag(input.slice, item)
  if (!added.ok) return { ok: false, reason: 'bag_full' }
  input.slice.silver -= finalPrice
  return { ok: true, item, finalPrice }
}

export function resolveEquippedWeaponQualification(
  equipment: EquipmentSlice | undefined,
  suppressed = false,
): WeaponQualificationKey {
  if (isPlayerBareHanded(equipment, suppressed)) return 'fist'
  const weapon = equipment!.equipped.weapon!
  if (weapon.weaponType) {
    if (weapon.weaponType !== 'fist') return weapon.weaponType
    const inferred = inferWeaponQualificationFromTemplateId(weapon.templateId)
    return inferred !== 'fist' && !/quyen|fist|claw|hand|chua/i.test(weapon.templateId) ? inferred : 'fist'
  }
  return inferWeaponQualificationFromTemplateId(weapon.templateId)
}
