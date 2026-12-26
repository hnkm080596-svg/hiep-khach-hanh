// Pure TypeScript and Zod contracts for Milestone M4 5-Element Professions (0 Stamina),
// UTC+0 Silver Ledger (market_sale uncapped), Shared Resource World, and 10%-tax Consignment Market.

import { z } from 'zod'
import { ELEMENTS, type ElementType } from '../foundation/element'
import type { SixArtKey } from '../stats/CompactRealmCaps'
import { equipmentItemInstanceSchema, type EquipmentSlotId } from './equipment'
import { statModifierSchema } from './stats'

export const PROFESSION_ELEMENTS = ELEMENTS
export type ProfessionElement = ElementType

export const SILVER_CREDIT_SOURCES = [
  'combat',
  'quest',
  'convoy',
  'general',
  'market_sale',
  'market_refund',
] as const
export type SilverCreditSource = (typeof SILVER_CREDIT_SOURCES)[number]

const MIN_DAILY_SILVER_CAP = 550
const MAX_DAILY_SILVER_CAP = 6_000

export function computeDailySilverCapFromLucCanSum(lucCanSum: number): number {
  const safeSum = Number.isFinite(lucCanSum) ? Math.max(0, lucCanSum) : 0
  const normalized = Math.max(0, Math.min(1, (safeSum - 15) / 585))
  return Math.round(MIN_DAILY_SILVER_CAP + (MAX_DAILY_SILVER_CAP - MIN_DAILY_SILVER_CAP) * Math.pow(normalized, 1.35))
}

export const ISLAND_FISHING_DAILY_SILVER_SUBCAP_RATIO = 0.25

export const CONSIGNMENT_TAX_RATE = 0.1
export const CONSIGNMENT_DEPOSIT_RATE = 0.02
export const CONSIGNMENT_LISTING_TTL_MS = 48 * 3_600_000
export const MARKET_MAIL_TTL_MS = 7 * 86_400_000
export const BASE_CONSIGNMENT_SLOTS = 3
export const MAX_CONSIGNMENT_SLOTS = 8

export const professionBatchJobSchema = z
  .object({
    jobId: z.string().min(1),
    recipeId: z.string().min(1),
    professionElement: z.enum(PROFESSION_ELEMENTS),
    startedAtMs: z.number().finite().nonnegative(),
    durationMs: z.number().int().positive(),
    completesAtMs: z.number().finite().nonnegative(),
    status: z.enum(['in_progress', 'ready_to_claim', 'claimed']),
    quantity: z.number().int().positive().max(20),
  })
  .strict()

export type ProfessionBatchJob = z.infer<typeof professionBatchJobSchema>

const activeConsumableBuffSchema = z
  .object({
    consumableId: z.string().min(1),
    nameKey: z.string().min(1),
    isAlcohol: z.boolean(),
    expiresAtMs: z.number().finite().nonnegative(),
    insightBonusMultiplier: z.number().finite().positive().max(3),
    statModifiers: z.array(statModifierSchema),
  })
  .strict()

const silverEscrowBatchSchema = z
  .object({
    amount: z.number().int().positive(),
    createdAtMs: z.number().finite().nonnegative(),
  })
  .strict()

export const silverLedgerStateSchema = z
  .object({
    utcDayBucket: z.number().int().nonnegative(),
    dailyGeneralEarned: z.number().finite().nonnegative(),
    dailyFishingEarned: z.number().finite().nonnegative().optional(),
    lifetimeMarketEarned: z.number().finite().nonnegative(),
    lifetimeGeneralEarned: z.number().finite().nonnegative(),
    lifetimeMerchantSpent: z.number().finite().nonnegative().optional(),
    pendingEscrowSilver: z.number().finite().nonnegative().optional(),
    escrowBatches: z.array(silverEscrowBatchSchema).optional(),
  })
  .strict()

export type SilverLedgerState = z.infer<typeof silverLedgerStateSchema>

export const consignmentListingSchema = z
  .object({
    listingId: z.string().min(1),
    sellerId: z.string().min(1),
    itemKind: z.enum(['material', 'equipment']),
    materialId: z.string().min(1).optional(),
    quantity: z.number().int().positive(),
    equipmentItem: equipmentItemInstanceSchema.optional(),
    unitPriceSilver: z.number().int().positive(),
    totalPriceSilver: z.number().int().positive(),
    depositSilver: z.number().int().nonnegative(),
    createdAtMs: z.number().finite().nonnegative(),
    expiresAtMs: z.number().finite().nonnegative(),
    status: z.enum(['active', 'sold', 'expired', 'cancelled']),
  })
  .strict()

export type ConsignmentListing = z.infer<typeof consignmentListingSchema>

export const marketMailItemSchema = z
  .object({
    mailId: z.string().min(1),
    recipientId: z.string().min(1).optional(),
    kind: z.enum(['sale_proceeds', 'expired_return', 'purchased_item']),
    silverAmount: z.number().int().nonnegative(),
    refundDepositSilver: z.number().int().nonnegative(),
    materialId: z.string().min(1).optional(),
    quantity: z.number().int().nonnegative(),
    equipmentItem: equipmentItemInstanceSchema.optional(),
    createdAtMs: z.number().finite().nonnegative(),
    expiresAtMs: z.number().finite().nonnegative(),
    claimed: z.boolean(),
  })
  .strict()

export type MarketMailItem = z.infer<typeof marketMailItemSchema>

export function isLocalMaterialOverflow(mail: MarketMailItem): boolean {
  return mail.mailId.startsWith('mail_ovf_') && mail.recipientId === 'local_player' &&
    mail.kind === 'expired_return' && !!mail.materialId && mail.quantity > 0 &&
    !mail.equipmentItem && mail.silverAmount === 0 && mail.refundDepositSilver === 0
}

export const professionEconomySliceSchema = z
  .object({
    professionLevels: z
      .object({
        metal: z.number().int().min(1).max(15),
        wood: z.number().int().min(1).max(15),
        water: z.number().int().min(1).max(15),
        fire: z.number().int().min(1).max(15),
        earth: z.number().int().min(1).max(15),
      })
      .strict(),
    professionExpByElement: z
      .object({
        metal: z.number().finite().nonnegative(),
        wood: z.number().finite().nonnegative(),
        water: z.number().finite().nonnegative(),
        fire: z.number().finite().nonnegative(),
        earth: z.number().finite().nonnegative(),
      })
      .strict(),
    activeJobs: z.array(professionBatchJobSchema),
    activeConsumableBuffs: z.array(activeConsumableBuffSchema),
    dailyConvoyCount: z.number().int().nonnegative(),
    dailyConvoyUtcDayBucket: z.number().int().nonnegative(),
    contestedNodeReadyAtMs: z.record(z.string().min(1), z.number().finite().nonnegative()),
    silverLedger: silverLedgerStateSchema,
    consignmentListings: z.array(consignmentListingSchema),
    marketMail: z.array(marketMailItemSchema),
    bonusConsignmentSlots: z.number().int().min(0).max(5),
  })
  .strict()

export type ProfessionEconomySlice = z.infer<typeof professionEconomySliceSchema>

export interface SharedResourceRareDropDef {
  readonly materialId: string
  readonly chance: number
  readonly minQty: number
  readonly maxQty: number
}

const WORLD_RESOURCE_COMMON_HOAT_LUC_COST = 10
const WORLD_RESOURCE_RARE_HOAT_LUC_COST = 20

export function getWorldResourceHoatLucCost(node: Pick<SharedResourceNodeDef, 'availability'>): number {
  return node.availability === 'contested' ? WORLD_RESOURCE_RARE_HOAT_LUC_COST : WORLD_RESOURCE_COMMON_HOAT_LUC_COST
}

export interface SharedResourceNodeDef {
  readonly nodeId: string
  readonly zoneId: string
  readonly element: ProfessionElement
  readonly sixArtKey?: SixArtKey
  readonly availability: 'unlimited' | 'contested'
  readonly nameKey: string
  readonly position: { readonly x: number; readonly y: number }
  readonly interactRadiusPx: number
  readonly cooldownSeconds: number
  readonly rewardMaterials: Readonly<Record<string, number>>
  readonly rareDrops?: readonly SharedResourceRareDropDef[]
  readonly professionExpGain: number
}

export interface ProfessionCraftEquipmentSpec {
  readonly slotId: EquipmentSlotId
  readonly tierIndex: number
  readonly blueprintId: string
}

export interface ProfessionRecipeDef {
  readonly recipeId: string
  readonly element: ProfessionElement
  readonly sixArtKey?: SixArtKey
  readonly nameKey: string
  readonly mode: 'timed_or_manual' | 'convoy'
  readonly durationSeconds: number
  readonly requiredProfLevel: number
  readonly inputMaterials: Readonly<Record<string, number>>
  readonly outputMaterials: Readonly<Record<string, number>>
  readonly craftEquipment?: ProfessionCraftEquipmentSpec
  readonly rewardSilver?: number
  readonly professionExpGain: number
  readonly natalWeaponExpGain: number
}

export interface ProfessionConsumableDef {
  readonly consumableId: string
  readonly nameKey: string
  readonly isAlcohol: boolean
  readonly durationSeconds: number
  readonly insightGain: number
  readonly insightBonusMultiplier: number
  readonly statModifiers: readonly z.infer<typeof statModifierSchema>[]
}
