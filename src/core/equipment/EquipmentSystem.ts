// Authoritative Pillar 4 Equipment domain: 7 slots (incl. mount #7), EnhanceCurve,
// Wash/Refine/Dissolve with Set protection, Bag (100/500/20 overflow),
// 10 2-purpose Wu Xing Gems, Cross-Tier 12 Set counting, and Silver NPC Merchant.

import {
  EQUIPMENT_SET_BY_ID,
} from '../../data/equipment/equipmentSetsCatalog'
import {
  buildSlotBaseModifiers,
  createEquipmentItemInstance,
  SUB_AFFIX_POOL_KEYS,
  WU_XING_GEM_BY_ID,
} from '../../data/equipment/gemsAndItemsCatalog'
import { STARTER_MERCHANT_BY_ID } from '../../data/shops/starterMerchantCatalog'
import {
  EQUIPMENT_BAG_SOFT_CAP,
  EQUIPMENT_OVERFLOW_CAP,
  EQUIPMENT_RARITIES,
  EQUIPMENT_SLOT_IDS,
  MAX_SLOT_ENHANCE_LEVEL,
  SOCKETABLE_COMBAT_SLOTS,
  type EquipmentItemInstance,
  type EquipmentRarity,
  type EquipmentSetDef,
  type EquipmentSlice,
  type EquipmentSlotId,
  type SetActiveBonusDescriptor,
  type SocketableSlotId,
  type WuXingGemDef,
} from '../contracts/equipment'
import type { WeaponQualificationKey } from '../contracts/qualifications'
import { inferWeaponQualificationFromTemplateId } from '../stats/QualificationSystem'
import { isPlayerBareHanded } from './UnarmedMastery'
import type { StatModifier } from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'

export interface ResolvedEquipmentSetSummary {
  readonly countsBySetId: Readonly<Record<string, number>>
  readonly activeSets: readonly {
    readonly setDef: EquipmentSetDef
    readonly count: number
    readonly unlockedBonuses: readonly SetActiveBonusDescriptor[]
  }[]
}

export interface EffectiveSocketedGemEntry {
  readonly slotId: SocketableSlotId
  readonly gem: WuXingGemDef
}

export function createDefaultEquipmentSlice(initialSilver = 0): EquipmentSlice {
  return {
    silver: Math.max(0, initialSilver),
    slotEnhanceLevels: {
      weapon: 0,
      helmet: 0,
      armor: 0,
      boots: 0,
      ring: 0,
      necklace: 0,
      mount: 0,
    },
    equipped: {},
    bag: [],
    overflowQueue: [],
    materials: {},
    ownedGems: {},
  }
}

function getSlotEnhanceScale(level: number): number {
  const clamped = Math.max(0, Math.min(MAX_SLOT_ENHANCE_LEVEL, level))
  return 1 + clamped * 0.1
}

function getSlotEnhanceSilverCost(currentLevel: number): number {
  return Math.round(50 * Math.pow(1.25, Math.max(0, currentLevel)))
}

export function addEquipmentToBag(
  slice: EquipmentSlice,
  item: EquipmentItemInstance,
): { readonly ok: boolean; readonly destination: 'bag' | 'overflow' | 'full' } {
  if (slice.bag.length < EQUIPMENT_BAG_SOFT_CAP) {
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
  let moved = 0
  while (slice.overflowQueue.length > 0 && slice.bag.length < EQUIPMENT_BAG_SOFT_CAP) {
    const next = slice.overflowQueue.shift()!
    slice.bag.push(next)
    moved += 1
  }
  return moved
}

export function equipItemFromBag(
  slice: EquipmentSlice,
  instanceId: string,
): { readonly ok: boolean; readonly reason?: 'not_found' | 'bag_and_overflow_full' } {
  const bagIdx = slice.bag.findIndex((i) => i.instanceId === instanceId)
  if (bagIdx < 0) return { ok: false, reason: 'not_found' }
  const target = slice.bag[bagIdx]!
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
  return { ok: true }
}

export function unequipSlotToBag(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
): { readonly ok: boolean; readonly reason?: 'empty_slot' | 'bag_and_overflow_full' } {
  const current = slice.equipped[slotId]
  if (!current) return { ok: false, reason: 'empty_slot' }
  const added = addEquipmentToBag(slice, current)
  if (!added.ok) return { ok: false, reason: 'bag_and_overflow_full' }
  slice.equipped[slotId] = undefined
  return { ok: true }
}

export function enhanceEquipmentSlot(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
): { readonly ok: boolean; readonly reason?: 'max_level' | 'insufficient_silver'; readonly newLevel?: number } {
  const level = slice.slotEnhanceLevels[slotId]
  if (level >= MAX_SLOT_ENHANCE_LEVEL) return { ok: false, reason: 'max_level' }
  const cost = getSlotEnhanceSilverCost(level)
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost
  const next = level + 1
  slice.slotEnhanceLevels[slotId] = next
  return { ok: true, newLevel: next }
}

function findItemByInstanceId(slice: EquipmentSlice, instanceId: string): EquipmentItemInstance | null {
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const eq = slice.equipped[slotId]
    if (eq && eq.instanceId === instanceId) return eq
  }
  return slice.bag.find((i) => i.instanceId === instanceId) ?? null
}

export function washEquipmentSubAffixes(
  slice: EquipmentSlice,
  instanceId: string,
  rng: () => number,
): { readonly ok: boolean; readonly reason?: 'not_found' | 'insufficient_silver' } {
  const item = findItemByInstanceId(slice, instanceId)
  if (!item) return { ok: false, reason: 'not_found' }
  const cost = 40 * (item.tierIndex + 1)
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost

  const count = 1 + Math.min(3, EQUIPMENT_RARITIES.indexOf(item.rarity))
  const tierScale = Math.pow(10, Math.min(3, Math.max(0, item.tierIndex)))
  const nextAffixes: StatModifier[] = []
  for (let i = 0; i < count; i += 1) {
    const statIdx = Math.min(SUB_AFFIX_POOL_KEYS.length - 1, Math.floor(rng() * SUB_AFFIX_POOL_KEYS.length))
    const stat = SUB_AFFIX_POOL_KEYS[statIdx]!
    const flatValue =
      stat === 'speed' ? 4 + Math.floor(rng() * 9) : Math.round((8 + Math.floor(rng() * 15)) * tierScale)
    nextAffixes.push({
      id: `${item.instanceId}_sub_${i}`,
      sourceId: item.templateId,
      sourceType: 'equipment',
      stat,
      flat: flatValue,
    })
  }
  item.subAffixes = nextAffixes
  return { ok: true }
}

export function refineEquipmentItem(
  slice: EquipmentSlice,
  instanceId: string,
): { readonly ok: boolean; readonly reason?: 'not_found' | 'max_rarity' | 'insufficient_silver'; readonly rarity?: EquipmentRarity } {
  const item = findItemByInstanceId(slice, instanceId)
  if (!item) return { ok: false, reason: 'not_found' }
  const rarityIdx = EQUIPMENT_RARITIES.indexOf(item.rarity)
  if (rarityIdx < 0 || rarityIdx >= EQUIPMENT_RARITIES.length - 1) {
    return { ok: false, reason: 'max_rarity' }
  }
  const cost = 100 * (rarityIdx + 1) * (item.tierIndex + 1)
  if (slice.silver < cost) return { ok: false, reason: 'insufficient_silver' }
  slice.silver -= cost
  const nextRarity = EQUIPMENT_RARITIES[rarityIdx + 1]!
  item.rarity = nextRarity
  item.baseModifiers = buildSlotBaseModifiers(item.templateId, item.slotId, item.tierIndex, nextRarity)
  return { ok: true, rarity: nextRarity }
}

export function dissolveBagEquipment(
  slice: EquipmentSlice,
  instanceId: string,
): { readonly ok: boolean; readonly reason?: 'not_found' | 'protected_set_piece'; readonly silverGained?: number } {
  const idx = slice.bag.findIndex((i) => i.instanceId === instanceId)
  if (idx < 0) return { ok: false, reason: 'not_found' }
  const item = slice.bag[idx]!
  if (item.isSetPieceProtected || item.setId !== undefined) {
    return { ok: false, reason: 'protected_set_piece' }
  }
  if (item.socketedGemId) {
    slice.ownedGems[item.socketedGemId] = (slice.ownedGems[item.socketedGemId] ?? 0) + 1
  }
  slice.bag.splice(idx, 1)
  const rarityIdx = Math.max(0, EQUIPMENT_RARITIES.indexOf(item.rarity))
  const silverGained = 25 * (rarityIdx + 1) * (item.tierIndex + 1)
  slice.silver += silverGained
  slice.materials.iron_scrap = (slice.materials.iron_scrap ?? 0) + rarityIdx + 1
  claimOverflowToBag(slice)
  return { ok: true, silverGained }
}

export function socketGemOnEquippedSlot(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
  gemId: string,
): { readonly ok: boolean; readonly reason?: 'mount_not_socketable' | 'no_item' | 'unknown_gem' | 'slot_not_allowed' | 'no_gem_owned' } {
  if (slotId === 'mount') return { ok: false, reason: 'mount_not_socketable' }
  const item = slice.equipped[slotId]
  if (!item) return { ok: false, reason: 'no_item' }
  const gem = WU_XING_GEM_BY_ID.get(gemId)
  if (!gem) return { ok: false, reason: 'unknown_gem' }
  if (!gem.allowedSlots.includes(slotId)) return { ok: false, reason: 'slot_not_allowed' }
  if ((slice.ownedGems[gemId] ?? 0) < 1) return { ok: false, reason: 'no_gem_owned' }

  if (item.socketedGemId) {
    slice.ownedGems[item.socketedGemId] = (slice.ownedGems[item.socketedGemId] ?? 0) + 1
  }
  slice.ownedGems[gemId] = (slice.ownedGems[gemId] ?? 0) - 1
  item.socketedGemId = gemId
  return { ok: true }
}

export function unsocketGemFromEquippedSlot(
  slice: EquipmentSlice,
  slotId: EquipmentSlotId,
): boolean {
  if (slotId === 'mount') return false
  const item = slice.equipped[slotId]
  if (!item || !item.socketedGemId) return false
  const gemId = item.socketedGemId
  slice.ownedGems[gemId] = (slice.ownedGems[gemId] ?? 0) + 1
  item.socketedGemId = undefined
  return true
}

export function resolveEffectiveSocketedGems(slice: EquipmentSlice): readonly EffectiveSocketedGemEntry[] {
  const seenGemIds = new Set<string>()
  const effective: EffectiveSocketedGemEntry[] = []
  // Deduplicate duplicate gems: only the first matching gem in priority combat slot order counts.
  for (const slotId of SOCKETABLE_COMBAT_SLOTS) {
    const item = slice.equipped[slotId]
    if (!item?.socketedGemId || seenGemIds.has(item.socketedGemId)) continue
    const gem = WU_XING_GEM_BY_ID.get(item.socketedGemId)
    if (!gem) continue
    seenGemIds.add(gem.gemId)
    effective.push({ slotId, gem })
  }
  return effective
}

export function resolveEquippedSets(slice: EquipmentSlice): ResolvedEquipmentSetSummary {
  const counts: Record<string, number> = {}
  // Cross-Tier Set Counting: items with matching setId across ANY tiers stack together.
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const item = slice.equipped[slotId]
    if (!item?.setId) continue
    counts[item.setId] = (counts[item.setId] ?? 0) + 1
  }

  const activeSets: {
    readonly setDef: EquipmentSetDef
    readonly count: number
    readonly unlockedBonuses: readonly SetActiveBonusDescriptor[]
  }[] = []

  const bareHanded = isPlayerBareHanded(slice)
  for (const [setId, count] of Object.entries(counts)) {
    const setDef = EQUIPMENT_SET_BY_ID.get(setId)
    if (!setDef) continue
    // Vo Khi Quyen Y: when bare-handed, 5 matching non-weapon pieces activate the 6-piece bonus.
    const effectiveCount = bareHanded && count >= 5 ? Math.max(count, 6) : count
    const unlockedBonuses = setDef.bonuses.filter((b) => effectiveCount >= b.threshold)
    if (unlockedBonuses.length > 0) {
      activeSets.push({ setDef, count, unlockedBonuses })
    }
  }

  return { countsBySetId: counts, activeSets }
}

export function aggregateEquipmentStatModifiers(slice: EquipmentSlice): StatModifier[] {
  const mods: StatModifier[] = []
  for (const slotId of EQUIPMENT_SLOT_IDS) {
    const item = slice.equipped[slotId]
    if (!item) continue
    const scale = getSlotEnhanceScale(slice.slotEnhanceLevels[slotId])
    for (const m of item.baseModifiers) {
      mods.push({
        ...m,
        ...(m.flat !== undefined ? { flat: Math.round(m.flat * scale * 100) / 100 } : {}),
        ...(m.percent !== undefined ? { percent: Math.round(m.percent * scale * 1000) / 1000 } : {}),
      })
    }
    mods.push(...item.subAffixes)
  }

  for (const entry of resolveEffectiveSocketedGems(slice)) {
    mods.push(...entry.gem.socketModifiers)
  }
  return mods
}

export function buyFromStarterMerchant(input: {
  readonly slice: EquipmentSlice
  readonly entryId: string
  readonly playerRealmId: RealmId
  readonly discountRatio?: number
  readonly surchargeRatio?: number
  readonly instanceId: string
}): {
  readonly ok: boolean
  readonly reason?: 'unknown_entry' | 'realm_locked' | 'insufficient_silver' | 'bag_full'
  readonly item?: EquipmentItemInstance
  readonly finalPrice?: number
} {
  const entry = STARTER_MERCHANT_BY_ID.get(input.entryId)
  if (!entry) return { ok: false, reason: 'unknown_entry' }
  if (
    entry.minRealmId &&
    getRealmTierIndex(input.playerRealmId) < getRealmTierIndex(entry.minRealmId)
  ) {
    return { ok: false, reason: 'realm_locked' }
  }
  const discount = Math.max(0, Math.min(0.4, input.discountRatio ?? 0))
  const surcharge = Math.max(0, Math.min(0.5, input.surchargeRatio ?? 0))
  const finalPrice = Math.max(1, Math.round(entry.silverPrice * (1 - discount) * (1 + surcharge)))
  if (input.slice.silver < finalPrice) return { ok: false, reason: 'insufficient_silver' }

  const item = createEquipmentItemInstance({
    instanceId: input.instanceId,
    templateId: entry.templateId,
    nameKey: entry.nameKey,
    slotId: entry.slotId,
    ...(entry.weaponType ? { weaponType: entry.weaponType } : {}),
    tierIndex: entry.tierIndex,
    rarity: entry.rarity,
    origin: 'merchant',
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
  return weapon.weaponType && weapon.weaponType !== 'fist'
    ? weapon.weaponType
    : inferWeaponQualificationFromTemplateId(weapon.templateId)
}
