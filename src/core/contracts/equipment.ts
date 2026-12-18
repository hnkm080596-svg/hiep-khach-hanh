// Pure TypeScript and Zod contracts for M2 Pillar 4:
// 7 Equipment slots (with mount), 3-Tier Blueprint/Mineral Gear Ladder,
// 4-page Equipment Bag (40/page) + 4-page Storage Bag (70/page), and Starter NPC Merchant.

import { z } from 'zod'
import { REALM_IDS } from '../foundation/realm'
import { weaponQualificationKeySchema } from './qualifications'
import { statModifierSchema } from './stats'

export const EQUIPMENT_SLOT_IDS = [
  'weapon',
  'helmet',
  'armor',
  'boots',
  'ring',
  'necklace',
  'mount',
] as const
export type EquipmentSlotId = (typeof EQUIPMENT_SLOT_IDS)[number]

export const SOCKETABLE_COMBAT_SLOTS = [
  'weapon',
  'helmet',
  'armor',
  'boots',
  'ring',
  'necklace',
] as const
export type SocketableSlotId = (typeof SOCKETABLE_COMBAT_SLOTS)[number]
export type CombatEquipmentSlotId = SocketableSlotId

export const MAX_EQUIPMENT_PAGES = 3
export const MAX_BAG_PAGES = 4
export const EQUIPMENT_SLOTS_PER_PAGE = 40
export const STORAGE_SLOTS_PER_PAGE = 70
export const MAX_EQUIPMENT_BAG_SLOTS = MAX_BAG_PAGES * EQUIPMENT_SLOTS_PER_PAGE
export const MAX_STORAGE_BAG_SLOTS = MAX_BAG_PAGES * STORAGE_SLOTS_PER_PAGE
export const EQUIPMENT_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
export type EquipmentRarity = (typeof EQUIPMENT_RARITIES)[number]

export const EQUIPMENT_ORIGINS = ['crafted', 'merchant', 'consignment'] as const
export type EquipmentOrigin = (typeof EQUIPMENT_ORIGINS)[number]

export const EQUIPMENT_BAG_SOFT_CAP = 40
export const EQUIPMENT_BAG_HARD_CAP = 500
export const EQUIPMENT_OVERFLOW_CAP = 20
export const EQUIPMENT_PROTECTION_CAP = 10
export const MAX_SLOT_ENHANCE_LEVEL = 20
export const MAX_STACK_AMOUNT = 1000
export const MATERIAL_BAG_SLOT_CAPACITY = 70
export const QUICKBAR_SLOT_COUNT = 4

const quickbarSlotItemIdsSchema = z.array(z.string().min(1).nullable()).length(QUICKBAR_SLOT_COUNT)

export const v3SubAffixEntrySchema = z
  .object({
    id: z.string().min(1),
    statKey: z.string().min(1),
    kind: z.enum(['flat', 'pct']),
    value: z.number().finite().nonnegative(),
    rollTier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  })
  .strict()

export type V3SubAffixEntry = z.infer<typeof v3SubAffixEntrySchema>

export const EQUIPMENT_TIER_ORIGINS = [
  'merchant',
  'basic_blueprint',
  'masterwork_blueprint',
  'world_unique',
] as const
export type EquipmentTierOrigin = (typeof EQUIPMENT_TIER_ORIGINS)[number]

export const equipmentItemInstanceSchema = z
  .object({
    instanceId: z.string().min(1),
    templateId: z.string().min(1),
    nameKey: z.string().min(1),
    slotId: z.enum(EQUIPMENT_SLOT_IDS),
    weaponType: weaponQualificationKeySchema.optional(),
    tierIndex: z.number().int().min(0).max(5),
    rarity: z.enum(EQUIPMENT_RARITIES),
    baseModifiers: z.array(statModifierSchema),
    subAffixes: z.array(statModifierSchema).max(5),
    v3SubAffixes: z.array(v3SubAffixEntrySchema).max(5).optional(),
    blueprintId: z.string().min(1).optional(),
    blueprintPassiveId: z.string().min(1).optional(),
    infusedMineralId: z.string().min(1).optional(),
    tierOrigin: z.enum(EQUIPMENT_TIER_ORIGINS).optional(),
    baseRollFactor: z.number().finite().min(0.8).max(1.25).optional(),
    forgeUsesTotal: z.number().int().min(0).max(20).optional(),
    forgeUsesRemaining: z.number().int().min(0).max(20).optional(),
    isBound: z.boolean().optional(),
    locked: z.boolean().optional(),
    origin: z.enum(EQUIPMENT_ORIGINS),
  })
  .strict()

export type EquipmentItemInstance = z.infer<typeof equipmentItemInstanceSchema>

const MERCHANT_ITEM_CATEGORIES = ['weapon', 'apparel', 'jewelry', 'seeds', 'manuals', 'blueprints'] as const

export const merchantCatalogEntrySchema = z
  .object({
    entryId: z.string().min(1),
    entryKind: z.enum(['equipment', 'material']).default('equipment'),
    category: z.enum(MERCHANT_ITEM_CATEGORIES).optional(),
    templateId: z.string().min(1),
    nameKey: z.string().min(1),
    slotId: z.enum(EQUIPMENT_SLOT_IDS).optional(),
    weaponType: weaponQualificationKeySchema.optional(),
    materialId: z.string().min(1).optional(),
    materialQty: z.number().int().positive().optional(),
    iconPath: z.string().min(1).optional(),
    tierIndex: z.number().int().min(0).max(5),
    rarity: z.enum(EQUIPMENT_RARITIES),
    silverPrice: z.number().int().positive(),
    minRealmId: z.enum(REALM_IDS).optional(),
    baseModifiers: z.array(statModifierSchema).default([]),
  })
  .strict()
  .superRefine((entry, ctx) => {
    if (entry.entryKind === 'material') {
      if (!entry.materialId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['materialId'],
          message: 'Material merchant entry requires materialId',
        })
      }
      return
    }
    if (!entry.slotId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['slotId'],
        message: 'Equipment merchant entry requires slotId',
      })
    }
  })

export type MerchantCatalogEntry = z.infer<typeof merchantCatalogEntrySchema>

const pendingForgePreviewSchema = z
  .object({
    instanceId: z.string().min(1),
    kind: z.enum(['wash', 'refine']),
    lockedIndices: z.array(z.number().int().min(0).max(4)),
    candidateV3SubAffixes: z.array(v3SubAffixEntrySchema).max(5),
    createdAtMs: z.number().finite().nonnegative(),
  })
  .strict()

export const equippedSlots6Schema = z
  .object({
    weapon: equipmentItemInstanceSchema.optional(),
    helmet: equipmentItemInstanceSchema.optional(),
    armor: equipmentItemInstanceSchema.optional(),
    boots: equipmentItemInstanceSchema.optional(),
    ring: equipmentItemInstanceSchema.optional(),
    necklace: equipmentItemInstanceSchema.optional(),
  })
  .strict()

export type EquippedSlots6 = z.infer<typeof equippedSlots6Schema>

export const mountStateSchema = z
  .object({
    tier: z.number().int().min(0).max(10),
    mountId: z.string().min(1).nullable(),
  })
  .strict()

export type MountState = z.infer<typeof mountStateSchema>

export const equipmentSliceSchema = z
  .object({
    silver: z.number().finite().nonnegative(),
    slotEnhanceLevels: z
      .object({
        weapon: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        helmet: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        armor: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        boots: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        ring: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        necklace: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
        mount: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL).default(0),
      })
      .strict(),
    equipped: z
      .object({
        weapon: equipmentItemInstanceSchema.optional(),
        helmet: equipmentItemInstanceSchema.optional(),
        armor: equipmentItemInstanceSchema.optional(),
        boots: equipmentItemInstanceSchema.optional(),
        ring: equipmentItemInstanceSchema.optional(),
        necklace: equipmentItemInstanceSchema.optional(),
        mount: equipmentItemInstanceSchema.optional(),
      })
      .strict(),
    equipmentPages: z.record(z.string().regex(/^[0-2]$/), equippedSlots6Schema).default({}),
    activeEquipmentPageIndex: z.number().int().min(0).max(MAX_EQUIPMENT_PAGES - 1).default(0),
    unlockedEquipmentPages: z.number().int().min(1).max(MAX_EQUIPMENT_PAGES).default(1),
    unlockedBagPages: z.number().int().min(1).max(MAX_BAG_PAGES).default(1),
    unlockedStoragePages: z.number().int().min(1).max(MAX_BAG_PAGES).default(1),
    unlockedBagSlots: z
      .number()
      .int()
      .min(EQUIPMENT_SLOTS_PER_PAGE)
      .max(MAX_EQUIPMENT_BAG_SLOTS)
      .optional(),
    unlockedStorageSlots: z
      .number()
      .int()
      .min(STORAGE_SLOTS_PER_PAGE)
      .max(MAX_STORAGE_BAG_SLOTS)
      .optional(),
    mountState: mountStateSchema.default({ tier: 0, mountId: null }),
    bag: z.array(equipmentItemInstanceSchema).max(EQUIPMENT_BAG_HARD_CAP),
    overflowQueue: z.array(equipmentItemInstanceSchema).max(EQUIPMENT_OVERFLOW_CAP),
    materials: z.record(z.string().min(1), z.number().int().nonnegative()),
    quickbarSlotItemIds: quickbarSlotItemIdsSchema.optional(),
    pendingForgePreview: pendingForgePreviewSchema.optional(),
  })
  .strict()
  .superRefine((slice, ctx) => {
    const seenIds = new Set<string>()
    for (const slotKey of EQUIPMENT_SLOT_IDS) {
      const item = slice.equipped[slotKey]
      if (!item) continue
      if (item.slotId !== slotKey) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['equipped', slotKey],
          message: `Equipped slot '${slotKey}' holds mismatched item slotId '${item.slotId}'`,
        })
      }
      if (seenIds.has(item.instanceId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['equipped', slotKey],
          message: `Duplicate equipment instanceId '${item.instanceId}'`,
        })
      }
      seenIds.add(item.instanceId)
    }
    const activePageKey = String(slice.activeEquipmentPageIndex)
    for (const [pageKey, pageSlots] of Object.entries(slice.equipmentPages)) {
      for (const slotKey of SOCKETABLE_COMBAT_SLOTS) {
        const item = pageSlots[slotKey]
        if (!item) continue
        if (item.slotId !== slotKey) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['equipmentPages', pageKey, slotKey],
            message: `Page '${pageKey}' slot '${slotKey}' holds mismatched item slotId '${item.slotId}'`,
          })
        }
        if (pageKey === activePageKey && slice.equipped[slotKey]?.instanceId === item.instanceId) {
          continue
        }
        if (seenIds.has(item.instanceId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['equipmentPages', pageKey, slotKey],
            message: `Duplicate equipment instanceId '${item.instanceId}'`,
          })
        }
        seenIds.add(item.instanceId)
      }
    }
    for (let i = 0; i < slice.bag.length; i += 1) {
      const item = slice.bag[i]!
      if (seenIds.has(item.instanceId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bag', i, 'instanceId'],
          message: `Duplicate equipment instanceId '${item.instanceId}'`,
        })
      }
      seenIds.add(item.instanceId)
    }
    for (let i = 0; i < slice.overflowQueue.length; i += 1) {
      const item = slice.overflowQueue[i]!
      if (seenIds.has(item.instanceId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['overflowQueue', i, 'instanceId'],
          message: `Duplicate equipment instanceId '${item.instanceId}'`,
        })
      }
      seenIds.add(item.instanceId)
    }
  })

type EquipmentSliceParsed = z.infer<typeof equipmentSliceSchema>
export type EquipmentSlice = Omit<
  EquipmentSliceParsed,
  'unlockedBagPages' | 'unlockedStoragePages' | 'unlockedBagSlots' | 'unlockedStorageSlots'
> & {
  unlockedBagPages?: number
  unlockedStoragePages?: number
  unlockedBagSlots?: number
  unlockedStorageSlots?: number
}

const LEGACY_PRE2B_EQUIPMENT_SLICE_KEYS = ['ownedGems', 'setProtectionUnlocked'] as const
const LEGACY_PRE2B_ITEM_KEYS = [
  'setId',
  'socketedGemId',
  'gemTier',
  'assistGemId',
  'isSetPieceProtected',
  'durability',
] as const
const LEGACY_PRE2B_JOB_KEYS = ['assistGemId', 'targetSetId'] as const

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function hasAnyKey(obj: unknown, keys: readonly string[]): boolean {
  return isPlainRecord(obj) && keys.some((k) => k in obj)
}

export function isLegacyPre2BEquipmentPayload(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false
  if (hasAnyKey(raw, LEGACY_PRE2B_EQUIPMENT_SLICE_KEYS)) return true
  if (isPlainRecord(raw.equipped) && Object.values(raw.equipped).some((v) => hasAnyKey(v, LEGACY_PRE2B_ITEM_KEYS))) {
    return true
  }
  if (Array.isArray(raw.bag) && raw.bag.some((v) => hasAnyKey(v, LEGACY_PRE2B_ITEM_KEYS))) return true
  if (Array.isArray(raw.overflowQueue) && raw.overflowQueue.some((v) => hasAnyKey(v, LEGACY_PRE2B_ITEM_KEYS))) {
    return true
  }
  if (isPlainRecord(raw.equipmentPages)) {
    return Object.values(raw.equipmentPages).some(
      (page) => isPlainRecord(page) && Object.values(page).some((v) => hasAnyKey(v, LEGACY_PRE2B_ITEM_KEYS)),
    )
  }
  return false
}

export function isLegacyPre2BEquipmentV3Payload(raw: unknown): boolean {
  if (!isPlainRecord(raw)) return false
  if (hasAnyKey(raw, LEGACY_PRE2B_EQUIPMENT_SLICE_KEYS)) return true
  return isPlainRecord(raw.equipped) && Object.values(raw.equipped).some((v) => hasAnyKey(v, LEGACY_PRE2B_ITEM_KEYS))
}

export function cleanLegacyPre2BProfessionEconomyPayload(raw: unknown): unknown {
  if (!isPlainRecord(raw)) return raw
  let changed = false
  const next: Record<string, unknown> = { ...raw }
  if (Array.isArray(raw.activeJobs) && raw.activeJobs.some((j) => hasAnyKey(j, LEGACY_PRE2B_JOB_KEYS))) {
    next.activeJobs = raw.activeJobs.filter((j) => !hasAnyKey(j, LEGACY_PRE2B_JOB_KEYS))
    changed = true
  }
  if (
    Array.isArray(raw.consignmentListings) &&
    raw.consignmentListings.some((l) => isPlainRecord(l) && hasAnyKey(l.equipmentItem, LEGACY_PRE2B_ITEM_KEYS))
  ) {
    next.consignmentListings = raw.consignmentListings.filter(
      (l) => !(isPlainRecord(l) && hasAnyKey(l.equipmentItem, LEGACY_PRE2B_ITEM_KEYS)),
    )
    changed = true
  }
  if (
    Array.isArray(raw.marketMail) &&
    raw.marketMail.some((m) => isPlainRecord(m) && hasAnyKey(m.equipmentItem, LEGACY_PRE2B_ITEM_KEYS))
  ) {
    next.marketMail = raw.marketMail.filter(
      (m) => !(isPlainRecord(m) && hasAnyKey(m.equipmentItem, LEGACY_PRE2B_ITEM_KEYS)),
    )
    changed = true
  }
  return changed ? next : raw
}

export function cleanLegacyPre2BDungeonRewardPayload(raw: unknown): unknown {
  if (!isPlainRecord(raw) || !Array.isArray(raw.pendingOffers)) return raw
  const hasLegacyOffer = raw.pendingOffers.some(
    (offer) => isPlainRecord(offer) && isPlainRecord(offer.rewards) && 'gemIds' in offer.rewards,
  )
  if (!hasLegacyOffer) return raw
  return {
    ...raw,
    pendingOffers: raw.pendingOffers.filter(
      (offer) => !(isPlainRecord(offer) && isPlainRecord(offer.rewards) && 'gemIds' in offer.rewards),
    ),
  }
}
