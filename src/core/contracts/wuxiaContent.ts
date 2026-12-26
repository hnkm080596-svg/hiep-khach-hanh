// Pure TypeScript and Zod contracts for Milestone M5:
// 5-Tier Wuxia Quests, Idempotent Receipt Ledger, UTC+0 Recurring Schedule,
// Random Encounter Director (RQ-COM / RQ-LEG), Achievements/Titles, and Server-Safe Outfit Gacha.

import { z } from 'zod'
import type { ElementType } from '../foundation/element'
import type { RealmId } from '../foundation/realm'
import { kyNgoPlayerSliceSchema } from '../ky-ngo/KyNgoContracts'
import type { SixArtKey } from '../stats/CompactRealmCaps'

export const WUXIA_QUEST_TIERS = [
  'unique_side',
  'random_common',
  'random_legendary',
  'sect_story',
  'profession_mastery',
  'recurring_daily',
  'recurring_weekly',
] as const
export type WuxiaQuestTier = (typeof WUXIA_QUEST_TIERS)[number]

export type ServerWideEncounterPhase = 'idle' | 'rumor' | 'active'

export interface ServerWideEncounterSnapshot {
  readonly windowId: string
  readonly phase: ServerWideEncounterPhase
  readonly encounterId: string
  readonly tier: 'random_common' | 'random_legendary'
  readonly targetZoneId: string
  readonly rumorStartsAtMs: number
  readonly activeStartsAtMs: number
  readonly expiresAtMs: number
  readonly claimedByPlayer: boolean
}

export const OUTFIT_RARITIES = ['pham', 'huyen', 'dia', 'thien', 'tuyet_the'] as const
export type OutfitRarity = (typeof OUTFIT_RARITIES)[number]

export const OUTFIT_DROP_RATES: Readonly<Record<OutfitRarity, number>> = {
  pham: 0.7,
  huyen: 0.2,
  dia: 0.075,
  thien: 0.022,
  tuyet_the: 0.003,
}

export const OUTFIT_PITY_THRESHOLDS = {
  dia: 30,
  thien: 90,
  tuyet_the: 180,
} as const

// Zero starter wardrobe tokens while Tu Y Phuc + Gacha remains locked ("Chua Mo").
export const STARTER_OUTFIT_TOKENS = 0
export const RANDOM_COMMON_DAILY_CAP = 2
export const RANDOM_ENCOUNTER_DEFAULT_TTL_MS = 20 * 60_000
export const ZONE_TRANSITION_ENCOUNTER_COOLDOWN_MS = 2 * 60 * 60_000
export const DEFAULT_STARTER_OUTFIT_ID = 'outfit_vo_mon_nam_default'

export interface WuxiaRewardBundle {
  readonly silver?: number
  readonly insightCurrent?: number
  readonly combatExp?: number
  readonly professionExpElement?: ElementType
  readonly professionExp?: number
  readonly sixArtExpKey?: SixArtKey
  readonly sixArtExp?: number
  readonly materials?: Readonly<Record<string, number>>
  readonly outfitTokens?: number
  readonly cosmeticSilk?: number
  readonly titleId?: string
  readonly passiveId?: string
  readonly unlockScrollId?: string
  readonly marketSlotBonusDelta?: number
  readonly sectContributionDelta?: number
  readonly sectSignatureGaugeDelta?: number
  readonly npcAffinityDeltas?: Readonly<Record<string, number>>
  readonly duplicateScrollFallbackReward?: {
    readonly sectContributionRefund?: number
    readonly insightCurrent?: number
    readonly combatExp?: number
  }
  readonly sectDutyTrigger?: {
    readonly dutyId: string
    readonly params?: Readonly<Record<string, unknown>>
  }
}

export interface WuxiaQuestBranchDef {
  readonly branchId: string
  readonly nameKey: string
  readonly descriptionKey: string
  readonly rewards: WuxiaRewardBundle
}

export interface WuxiaQuestDef {
  readonly questId: string
  readonly tier: WuxiaQuestTier
  readonly act: number
  readonly nameKey: string
  readonly descriptionKey: string
  readonly targetCount: number
  readonly autoCompleteOnAccept?: boolean
  readonly targetZoneId?: string
  readonly requiredRealmId?: RealmId
  readonly requiredSectId?: string
  readonly requiredProfessionElement?: ElementType
  readonly requiredSixArtKey?: SixArtKey
  readonly minSixArtScore?: number
  readonly prerequisiteQuestIds?: readonly string[]
  readonly branches?: readonly WuxiaQuestBranchDef[]
  readonly rewards: WuxiaRewardBundle
}

export interface OutfitCatalogEntry {
  readonly outfitId: string
  readonly rarity: OutfitRarity
  readonly nameKey: string
  readonly descriptionKey: string
  readonly spritePackId: 'vo_mon_nam_ba026' | 'vo_mon_nu_dd001'
  readonly silkExchangeCost: number
  readonly duplicateSilkYield: number
}

export const questReceiptEntrySchema = z
  .object({
    claimedAtMs: z.number().finite().nonnegative(),
    branchChoiceId: z.string().min(1).optional(),
  })
  .strict()

export type QuestReceiptEntry = z.infer<typeof questReceiptEntrySchema>

const activeQuestProgressSchema = z
  .object({
    questId: z.string().min(1),
    acceptedAtMs: z.number().finite().nonnegative(),
    sectRouteVersion: z.literal(2).optional(),
    currentStepIndex: z.number().int().nonnegative().optional(),
    stepChoicesByStepId: z.record(z.string().min(1), z.string().min(1)).optional(),
    progressCount: z.number().int().nonnegative(),
    targetCount: z.number().int().positive(),
    selectedBranchId: z.string().min(1).optional(),
    readyToClaim: z.boolean(),
  })
  .strict()

export const randomEncounterPersistedStateSchema = z
  .object({
    commonDayBucket: z.number().int().nonnegative(),
    commonClaimedToday: z.number().int().min(0).max(RANDOM_COMMON_DAILY_CAP),
    lifetimeCommonClaimedCount: z.number().int().nonnegative().optional(),
    lastZoneRollCheckAtMs: z.number().finite().nonnegative(),
    legendaryPityScore: z.number().finite().min(0),
    lastLegendaryTriggerAtMs: z.number().finite().nonnegative(),
    activeEncounter: z
      .object({
        encounterId: z.string().min(1),
        tier: z.enum(['random_common', 'random_legendary']),
        zoneId: z.string().min(1).optional(),
        spawnedAtMs: z.number().finite().nonnegative(),
        expiresAtMs: z.number().finite().nonnegative(),
      })
      .strict()
      .nullable(),
    claimedServerWindowIds: z.array(z.string().min(1)).default([]),
  })
  .strict()

export type RandomEncounterPersistedState = z.infer<typeof randomEncounterPersistedStateSchema>

export const recurringScheduleStateSchema = z
  .object({
    dailyBucket: z.number().int().nonnegative(),
    claimedDailyIds: z.array(z.string().min(1)),
    lifetimeDailyClaimedCount: z.number().int().nonnegative().optional(),
    dailyActivityPoints: z.number().int().min(0).max(100).default(0),
    claimedDailyChestThresholds: z.array(z.number().int()).default([]),
    weeklyBucket: z.number().int().nonnegative(),
    claimedWeeklyIds: z.array(z.string().min(1)),
    lifetimeWeeklyClaimedCount: z.number().int().nonnegative().optional(),
  })
  .strict()

export type RecurringScheduleState = z.infer<typeof recurringScheduleStateSchema>

const gachaHistoryEntrySchema = z
  .object({
    pullIndex: z.number().int().positive(),
    outfitId: z.string().min(1),
    rarity: z.enum(OUTFIT_RARITIES),
    wasDuplicate: z.boolean(),
    silkAwarded: z.number().int().nonnegative(),
    pulledAtMs: z.number().finite().nonnegative(),
  })
  .strict()

const cosmeticGachaStateSchema = z
  .object({
    outfitTokens: z.number().int().nonnegative(),
    cosmeticSilk: z.number().int().nonnegative(),
    totalPulls: z.number().int().nonnegative(),
    pitySinceDia: z.number().int().nonnegative(),
    pitySinceThien: z.number().int().nonnegative(),
    pitySinceTuyetThe: z.number().int().nonnegative(),
    ownedOutfitIds: z.array(z.string().min(1)).min(1),
    equippedOutfitId: z.string().min(1),
    recentPulls: z.array(gachaHistoryEntrySchema).max(50),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (!s.ownedOutfitIds.includes(s.equippedOutfitId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['equippedOutfitId'],
        message: 'equippedOutfitId must exist in ownedOutfitIds',
      })
    }
  })

export const wuxiaContentSliceSchema = z
  .object({
    questReceipts: z.record(z.string().min(1), questReceiptEntrySchema),
    activeQuests: z.array(activeQuestProgressSchema),
    recurringSchedule: recurringScheduleStateSchema,
    randomEncounters: randomEncounterPersistedStateSchema,
    achievementReceipts: z.record(z.string().min(1), z.number().finite().nonnegative()),
    unlockedTitleIds: z.array(z.string().min(1)),
    equippedTitleId: z.string().min(1).nullable(),
    cosmeticGacha: cosmeticGachaStateSchema,
    kyNgoV1: kyNgoPlayerSliceSchema.optional(),
  })
  .strict()
  .superRefine((slice, ctx) => {
    if (slice.equippedTitleId !== null && !slice.unlockedTitleIds.includes(slice.equippedTitleId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['equippedTitleId'],
        message: 'equippedTitleId must exist in unlockedTitleIds',
      })
    }
    if (new Set(slice.unlockedTitleIds).size !== slice.unlockedTitleIds.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unlockedTitleIds'],
        message: 'unlockedTitleIds must not contain duplicates',
      })
    }
  })

export type WuxiaContentSlice = z.infer<typeof wuxiaContentSliceSchema>
