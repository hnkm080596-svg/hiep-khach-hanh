// Pure TypeScript and Zod contracts for ClaimResourcePool (24h), 7 Cao Vo 2.5D Dungeons,
// JX1 Bestiary Auras, Golden World Bosses, and Assassin Contracts (strictly 0 gear drops).

import { z } from 'zod'
import { PIANXIANG_IDS } from '../pianxiang/pianxiang'
import { REALM_IDS } from '../foundation/realm'

export const CLAIM_OFFER_TTL_MS = 72 * 3_600_000
// Soft admission limit: completed battle rewards are never silently evicted.
export const MAX_PENDING_REWARD_OFFERS = 20
export const ASSASSIN_CONTRACT_DAILY_CAP = 3

export const REWARD_CLAIM_TIERS = [1, 2, 3] as const
export type RewardClaimTier = (typeof REWARD_CLAIM_TIERS)[number]

export const JX1_AURA_AFFIX_IDS = [
  'phan_chan',
  'tat_phong',
  'thiet_huyet',
  'doc_vu',
  'ho_khang',
  'cuong_bao',
] as const
export type Jx1AuraAffixId = (typeof JX1_AURA_AFFIX_IDS)[number]

export const MOB_TIER_KINDS = [
  'normal',
  'elite_blue',
  'elite_gold',
  'assassin_boss',
  'golden_world_boss',
] as const
export type MobTierKind = (typeof MOB_TIER_KINDS)[number]

export const OFFER_SOURCE_KINDS = [
  'dungeon',
  'elite_gold',
  'assassin_boss',
  'golden_world_boss',
  'sect_arena',
] as const
export type OfferSourceKind = (typeof OFFER_SOURCE_KINDS)[number]

export const pendingOfferRewardsSchema = z
  .object({
    silver: z.number().int().nonnegative(),
    combatExp: z.number().int().nonnegative(),
    outfitTokens: z.number().int().nonnegative(),
    materials: z.record(z.string().min(1), z.number().int().positive()),
  })
  .strict()

export type PendingOfferRewards = z.infer<typeof pendingOfferRewardsSchema>

export const pendingBattleRewardOfferSchema = z
  .object({
    offerId: z.string().min(1),
    sourceKind: z.enum(OFFER_SOURCE_KINDS),
    sourceId: z.string().min(1),
    titleKey: z.string().min(1),
    createdAtMs: z.number().finite().nonnegative(),
    expiresAtMs: z.number().finite().nonnegative(),
    baseStaminaCost: z.number().int().positive(),
    zoneTierIndex: z.number().int().min(0).max(5),
    rewards: pendingOfferRewardsSchema,
    // Absent on old saves whose first rare roll was already committed.
    rareRollPending: z.boolean().optional(),
  })
  .strict()
  .superRefine((offer, ctx) => {
    if (offer.expiresAtMs < offer.createdAtMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['expiresAtMs'],
        message: 'expiresAtMs must be >= createdAtMs',
      })
    }
  })

export type PendingBattleRewardOffer = z.infer<typeof pendingBattleRewardOfferSchema>

const rareMaterialDropSchema = z
  .object({
    materialId: z.string().min(1),
    chance: z.number().finite().min(0).max(1),
    minQty: z.number().int().positive(),
    maxQty: z.number().int().positive(),
  })
  .strict()

export const dungeonDefSchema = z
  .object({
    dungeonId: z.string().min(1),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    minRealmId: z.enum(REALM_IDS),
    zoneTierIndex: z.number().int().min(0).max(5),
    baseStaminaCost: z.number().int().positive(),
    isWeeklyRanked: z.boolean(),
    allowCoop: z.boolean(),
    rewards: pendingOfferRewardsSchema,
    rareDrops: z.array(rareMaterialDropSchema).optional(),
  })
  .strict()

export type DungeonDef = z.infer<typeof dungeonDefSchema>

export const jx1AuraDefSchema = z
  .object({
    auraId: z.enum(JX1_AURA_AFFIX_IDS),
    nameKey: z.string().min(1),
    descriptionKey: z.string().min(1),
    maxHpBonusPct: z.number().finite().nonnegative(),
    speedBonusPct: z.number().finite().nonnegative(),
    meleeReflectPct: z.number().finite().nonnegative(),
    enrageBelowHpRatio: z.number().finite().min(0).max(1),
  })
  .strict()

export type Jx1AuraDef = z.infer<typeof jx1AuraDefSchema>

export const goldenWorldBossDefSchema = z
  .object({
    bossId: z.string().min(1),
    pianxiang: z.enum(PIANXIANG_IDS),
    nameKey: z.string().min(1),
    zoneId: z.string().min(1),
    zoneTierIndex: z.number().int().min(0).max(5),
    baseStaminaCost: z.number().int().positive(),
    rewards: pendingOfferRewardsSchema,
    rareDrops: z.array(rareMaterialDropSchema).optional(),
  })
  .strict()

export type GoldenWorldBossDef = z.infer<typeof goldenWorldBossDefSchema>

const assassinContractStateSchema = z
  .object({
    contractId: z.string().min(1),
    targetNameKey: z.string().min(1),
    zoneTierIndex: z.number().int().min(0).max(5),
    acceptedAtMs: z.number().finite().nonnegative(),
  })
  .strict()

export type AssassinContractState = z.infer<typeof assassinContractStateSchema>

export const dungeonRewardSliceSchema = z
  .object({
    activeDungeonId: z.string().min(1).nullable(),
    pendingOffers: z.array(pendingBattleRewardOfferSchema),
    dungeonClearCounts: z.record(z.string().min(1), z.number().int().nonnegative()),
    weeklyWorldBossDamage: z.number().finite().nonnegative(),
    weeklyDamageUtcWeekBucket: z.number().int().nonnegative(),
    dailyAssassinContractsUsed: z.number().int().min(0).max(ASSASSIN_CONTRACT_DAILY_CAP),
    dailyAssassinUtcDayBucket: z.number().int().nonnegative(),
    activeAssassinContract: assassinContractStateSchema.nullable(),
    offerSeqCounter: z.number().int().nonnegative(),
  })
  .strict()

export type DungeonRewardSlice = z.infer<typeof dungeonRewardSliceSchema>
