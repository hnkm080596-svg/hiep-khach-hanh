// Pure TypeScript and Zod contracts for M2 Pillar 4:
// 7 Equipment slots (with mount), decoupled 12 Cross-Tier Sets, 10 2-purpose Wu Xing Gems,
// 100-soft-cap Bag with set protection, and Starter NPC Merchant (zero mob equipment drops).

import { z } from 'zod'
import { ELEMENTS } from '../foundation/element'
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

export const EQUIPMENT_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const
export type EquipmentRarity = (typeof EQUIPMENT_RARITIES)[number]

export const EQUIPMENT_ORIGINS = ['crafted', 'merchant', 'consignment'] as const
export type EquipmentOrigin = (typeof EQUIPMENT_ORIGINS)[number]

export const EQUIPMENT_BAG_SOFT_CAP = 100
export const EQUIPMENT_BAG_HARD_CAP = 500
export const EQUIPMENT_OVERFLOW_CAP = 20
export const MAX_SLOT_ENHANCE_LEVEL = 20

export const equipmentItemInstanceSchema = z
  .object({
    instanceId: z.string().min(1),
    templateId: z.string().min(1),
    nameKey: z.string().min(1),
    slotId: z.enum(EQUIPMENT_SLOT_IDS),
    weaponType: weaponQualificationKeySchema.optional(),
    tierIndex: z.number().int().min(0).max(5),
    rarity: z.enum(EQUIPMENT_RARITIES),
    setId: z.string().min(1).optional(),
    baseModifiers: z.array(statModifierSchema),
    subAffixes: z.array(statModifierSchema).max(4),
    socketedGemId: z.string().min(1).optional(),
    isSetPieceProtected: z.boolean(),
    origin: z.enum(EQUIPMENT_ORIGINS),
  })
  .strict()
  .superRefine((item, ctx) => {
    if (item.slotId === 'mount' && item.socketedGemId !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['socketedGemId'],
        message: 'Mount slot #7 does not accept combat gem sockets',
      })
    }
  })

export type EquipmentItemInstance = z.infer<typeof equipmentItemInstanceSchema>

export const setActiveBonusDescriptorSchema = z
  .object({
    threshold: z.union([z.literal(2), z.literal(4), z.literal(6)]),
    effectId: z.string().min(1),
    descriptionKey: z.string().min(1),
    triggerEvent: z.enum([
      'on_hit',
      'on_crit',
      'on_agile_cast',
      'on_skill_cast',
      'on_reaction_triggered',
      'on_damage_taken',
      'on_periodic',
      'on_combo_3_skills',
    ]),
    cooldownSec: z.number().finite().nonnegative(),
    durationSec: z.number().finite().nonnegative(),
    damageScaleCoeff: z.number().finite().nonnegative(),
    scaleSource: z.enum(['physical', 'elemental', 'highest', 'max_hp', 'max_mp']),
    passiveModifiers: z.array(statModifierSchema),
  })
  .strict()

export type SetActiveBonusDescriptor = z.infer<typeof setActiveBonusDescriptorSchema>

export const equipmentSetDefSchema = z
  .object({
    setId: z.string().min(1),
    nameKey: z.string().min(1),
    archetypeLabelKey: z.string().min(1),
    bonuses: z.tuple([
      setActiveBonusDescriptorSchema,
      setActiveBonusDescriptorSchema,
      setActiveBonusDescriptorSchema,
    ]),
  })
  .strict()

export type EquipmentSetDef = z.infer<typeof equipmentSetDefSchema>

export const wuXingGemDefSchema = z
  .object({
    gemId: z.string().min(1),
    element: z.enum(ELEMENTS),
    nameKey: z.string().min(1),
    allowedSlots: z.tuple([z.enum(SOCKETABLE_COMBAT_SLOTS), z.enum(SOCKETABLE_COMBAT_SLOTS)]),
    forgeEffect: z
      .object({
        kind: z.enum(['double_roll_quality', 'boost_affix_group', 'raise_sub_roll']),
        descriptionKey: z.string().min(1),
        targetTags: z.array(z.string().min(1)),
      })
      .strict(),
    socketModifiers: z.array(statModifierSchema).min(1),
  })
  .strict()

export type WuXingGemDef = z.infer<typeof wuXingGemDefSchema>

export const merchantCatalogEntrySchema = z
  .object({
    entryId: z.string().min(1),
    templateId: z.string().min(1),
    nameKey: z.string().min(1),
    slotId: z.enum(EQUIPMENT_SLOT_IDS),
    weaponType: weaponQualificationKeySchema.optional(),
    tierIndex: z.number().int().min(0).max(5),
    rarity: z.enum(EQUIPMENT_RARITIES),
    silverPrice: z.number().int().positive(),
    minRealmId: z.enum(REALM_IDS).optional(),
    baseModifiers: z.array(statModifierSchema),
  })
  .strict()

export type MerchantCatalogEntry = z.infer<typeof merchantCatalogEntrySchema>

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
        mount: z.number().int().min(0).max(MAX_SLOT_ENHANCE_LEVEL),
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
    bag: z.array(equipmentItemInstanceSchema).max(EQUIPMENT_BAG_HARD_CAP),
    overflowQueue: z.array(equipmentItemInstanceSchema).max(EQUIPMENT_OVERFLOW_CAP),
    materials: z.record(z.string().min(1), z.number().int().nonnegative()),
    ownedGems: z.record(z.string().min(1), z.number().int().nonnegative()),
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

export type EquipmentSlice = z.infer<typeof equipmentSliceSchema>
