// Strict Zod boundary schemas and inferred TS types for Greenfield Save v1 domain slices
// and idempotent 8h-capped offline cultivation settlement reports.

import { z } from 'zod'
import { EXTENDED_MAX_OFFLINE_SECONDS } from '../foundation/clock'
import { REALM_IDS } from '../foundation/realm'
import { COMPASS_DIRECTIONS } from '../foundation/spatial25d'
import { overworldAnchorSchema } from './breakthrough'
import { SAFE_ASSET_PACK_ID_RE, worldPointSchema } from './combat'
import { dungeonRewardSliceSchema } from './dungeonReward'
import { equipmentSliceSchema } from './equipment'
import { jianghuProfileSchema } from './jianghu'
import { multiplayerSliceSchema } from './multiplayer'
import { natalWeaponSliceSchema } from './natalWeapon'
import { professionEconomySliceSchema } from './professionEconomy'
import { progressionSliceSchema } from './progression'
import { sectSliceSchema } from './sect'
import { fiveBaseStatsSchema } from './stats'
import { wuxiaContentSliceSchema } from './wuxiaContent'

export const SAVE_SLICE_KEYS = ['clock', 'player', 'world', 'combat'] as const
export const M2_OPTIONAL_SAVE_SLICE_KEYS = ['progression', 'equipment'] as const

export const clockSliceSchema = z
  .object({
    lastSavedWallMs: z.number().finite().nonnegative(),
    lastSettledAtMs: z.number().finite().nonnegative(),
    totalPlaySeconds: z.number().finite().nonnegative(),
  })
  .strict()

export type ClockSlice = z.infer<typeof clockSliceSchema>

export const playerSliceSchema = z
  .object({
    realmId: z.enum(REALM_IDS),
    sectId: z.string().min(1).nullable(),
    baseStats: fiveBaseStatsSchema,
    insightCurrent: z.number().finite().nonnegative(),
    totalInsightGained: z.number().finite().nonnegative(),
    combatExp: z.number().finite().nonnegative(),
    professionExp: z.number().finite().nonnegative(),
    chuThienRemainderSeconds: z.number().finite().min(0).lt(60),
    insightPerSecondBase: z.number().finite().nonnegative(),
    staminaCurrent: z.number().finite().nonnegative(),
    staminaMax: z.number().finite().positive(),
    staminaLastRefillMs: z.number().finite().nonnegative(),
    spritePackId: z.string().regex(SAFE_ASSET_PACK_ID_RE),
    jianghu: jianghuProfileSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.totalInsightGained < data.insightCurrent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['totalInsightGained'],
        message: 'totalInsightGained must be monotonic and >= insightCurrent',
      })
    }
    if (data.staminaCurrent > data.staminaMax) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['staminaCurrent'],
        message: 'staminaCurrent cannot exceed staminaMax',
      })
    }
  })

export type PlayerSlice = z.infer<typeof playerSliceSchema>

export const worldSliceSchema = z
  .object({
    currentZoneId: z.string().min(1),
    position: worldPointSchema,
    facing: z.enum(COMPASS_DIRECTIONS),
    unlockedZoneIds: z.array(z.string().min(1)),
    unlockedRelayStationIds: z.array(z.string().min(1)),
    storyFlags: z.record(z.string().min(1), z.boolean()),
    defeatedSpawns: z.record(z.string().min(1), z.number().finite().nonnegative()),
    spawnKillCounts: z.record(z.string().min(1), z.number().int().nonnegative()),
    savedOverworldAnchor: overworldAnchorSchema.optional(),
  })
  .strict()

export type WorldSlice = z.infer<typeof worldSliceSchema>

export const combatSliceSchema = z
  .object({
    equippedCombatKitId: z.string().min(1),
    skillLevels: z.record(z.string().min(1), z.number().int().min(1).max(10)),
    autoCombatEnabled: z.boolean(),
    autoCastBySlot: z
      .object({
        auto: z.boolean(),
        special: z.boolean(),
        agile: z.boolean(),
        ultimate: z.boolean(),
      })
      .strict(),
    lastHpRatio: z.number().finite().min(0).max(1),
    lastMpRatio: z.number().finite().min(0).max(1),
  })
  .strict()

export type CombatSlice = z.infer<typeof combatSliceSchema>

export const nguCanDeltaSchema = z
  .object({
    strength: z.number().finite().nonnegative(),
    dexterity: z.number().finite().nonnegative(),
    intelligence: z.number().finite().nonnegative(),
    attunement: z.number().finite().nonnegative(),
    vitality: z.number().finite().nonnegative(),
  })
  .strict()

export type NguCanDelta = z.infer<typeof nguCanDeltaSchema>

export const offlineSettlementReportSchema = z
  .object({
    settledAtMs: z.number().finite().nonnegative(),
    previousSavedAtMs: z.number().finite().nonnegative(),
    rawElapsedSeconds: z.number().finite().nonnegative(),
    clampedElapsedSeconds: z.number().finite().min(0).max(EXTENDED_MAX_OFFLINE_SECONDS),
    wasCapped: z.boolean(),
    idempotentDuplicate: z.boolean(),
    insightGained: z.number().finite().nonnegative(),
    staminaRecovered: z.number().finite().nonnegative(),
    chuThienMinorGained: z.number().int().nonnegative(),
    chuThienMajorGained: z.number().int().nonnegative(),
    chuThienPerfectGained: z.number().int().nonnegative(),
    chuThienRemainderSeconds: z.number().finite().min(0).lt(60),
    nguCanDelta: nguCanDeltaSchema,
  })
  .strict()

export type OfflineSettlementReport = z.infer<typeof offlineSettlementReportSchema>

export const saveV1SlicesBundleSchema = z
  .object({
    clock: clockSliceSchema,
    player: playerSliceSchema,
    world: worldSliceSchema,
    combat: combatSliceSchema,
    progression: progressionSliceSchema.optional(),
    equipment: equipmentSliceSchema.optional(),
    sect: sectSliceSchema.optional(),
    natalWeapon: natalWeaponSliceSchema.optional(),
    professionEconomy: professionEconomySliceSchema.optional(),
    wuxiaContent: wuxiaContentSliceSchema.optional(),
    dungeonReward: dungeonRewardSliceSchema.optional(),
    multiplayer: multiplayerSliceSchema.optional(),
  })
  .strict()

export type SaveV1SlicesBundle = z.infer<typeof saveV1SlicesBundleSchema>
