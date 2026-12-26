// Homestead 3D (Tieu Vien Gia Vien / Du Tien Dao) + 6 Six Arts + 6 Fixed Farm Plots + 100% PvE Escort.
// Implements v3.2 contracts:
// - WWM debit-on-harvest rule (0 Activity Energy to plant/start; debit ONLY on manual harvest/claim).
// - 6 fixed farm plots (plot_1..plot_6) with zero island-level progression and zero ghost hermit scrolls.
// - Separate homesteadExportQuota for legacy save parity and 100% PvE Escort (max 5/UTC day).

import { z } from 'zod'
import { utcDayBucket } from '../idle/GameClock'
import {
  createInitialSixArtsProgress,
  sixArtsRecordSchema,
} from '../six-arts/SixArtsSystem'

export const MAX_HOMESTEAD_LEVEL = 12
export const DAILY_COOP_VISIT_REWARD_CAP = 3
export const DAILY_PVE_CONVOY_CAP = 5
export const DAILY_HOMESTEAD_EXPORT_SILVER_CAP = 1_500
export const DAILY_GARDEN_MINIGAME_CAP = 6
export const DAILY_MINING_MINIGAME_CAP = 6
export const DAILY_FARM_MINIGAME_CAP = 6
export const GARDEN_MINIGAME_HOAT_LUC_COST = 10
export const MINING_MINIGAME_HOAT_LUC_COST = 10
export const FARM_MINIGAME_HOAT_LUC_COST = 10
export const MUSIC_CHESS_COOLDOWN_MS = 8 * 3_600_000

export interface CamDaiBgmTrackDef {
  readonly trackId: string
  readonly nameKey: string
}

export const CAM_DAI_BGM_TRACKS: readonly CamDaiBgmTrackDef[] = [
  { trackId: 'bgm001', nameKey: 'homestead.camKhuc.tracks.bgm001' },
  { trackId: 'bgm002', nameKey: 'homestead.camKhuc.tracks.bgm002' },
  { trackId: 'bgm004', nameKey: 'homestead.camKhuc.tracks.bgm004' },
  { trackId: 'bgm007', nameKey: 'homestead.camKhuc.tracks.bgm007' },
  { trackId: 'bgm012', nameKey: 'homestead.camKhuc.tracks.bgm012' },
]

export function rollKyBanWuXingGain(roll01: number): 0 | 1 | 2 {
  const safe = Number.isFinite(roll01) ? Math.max(0, Math.min(0.999999, roll01)) : 0.5
  if (safe < 0.35) return 0
  if (safe < 0.85) return 1
  return 2
}

const PERMANENT_PLOT_SCHEMA_LEGACY_COMPAT = z
  .object({
    plotId: z.string().min(1),
    cropId: z.string().min(1).nullable(),
    plantedAtMs: z.number().finite().min(0),
    completesAtMs: z.number().finite().min(0),
    harvestActivityCost: z.number().finite().min(0),
  })
  .strict()

export function stripGhostHermitScrollIds(ids: readonly string[]): string[] {
  return ids.filter((id) => !id.startsWith('an_si_'))
}

const homesteadPlotSchema = PERMANENT_PLOT_SCHEMA_LEGACY_COMPAT

const activePveConvoySchema = z
  .object({
    convoyId: z.string().min(1),
    routeId: z.string().min(1),
    startedAtMs: z.number().finite().min(0),
    activityCostOnComplete: z.number().finite().min(0),
    rewardSilver: z.number().int().min(0),
  })
  .strict()

export const sixArtsHomesteadStateSchema = z
  .object({
    sixArts: sixArtsRecordSchema,
    homesteadLevel: z.number().int().min(1).max(MAX_HOMESTEAD_LEVEL),
    unlockedHermitScrollIds: z.array(z.string().min(1)),
    plots: z.array(homesteadPlotSchema),
    musicChessPavilion: z
      .object({
        activeSongBuffId: z.string().min(1).nullable(),
        activeSongExpiresAtMs: z.number().finite().min(0),
        solvedSteleIds: z.array(z.string().min(1)),
        camDaiNextAvailableAtMs: z.number().finite().min(0).default(0),
        kyBanNextAvailableAtMs: z.number().finite().min(0).default(0),
        unlockedBgmTrackIds: z.array(z.string().min(1)).default([]),
        selectedBgmTrackId: z.string().min(1).nullable().default(null),
        suppressKyBanWuXingGain: z.boolean().optional().default(false),
      })
      .strict(),
    permanentFoodStatGained: z.number().finite().min(0),
    dailyHomesteadExportSilver: z.number().finite().min(0),
    exportDayBucket: z.number().int().min(0),
    dailyCoopVisitRewardCount: z.number().int().min(0),
    visitDayBucket: z.number().int().min(0),
    dailyPveConvoyCount: z.number().int().min(0),
    convoyDayBucket: z.number().int().min(0),
    activePveConvoyState: activePveConvoySchema.nullable(),
    dailyGardenRunCount: z.number().int().min(0).default(0),
    gardenDayBucket: z.number().int().min(0).default(0),
    dailyMiningRunCount: z.number().int().min(0).default(0),
    miningDayBucket: z.number().int().min(0).default(0),
    dailyFarmRunCount: z.number().int().min(0).default(0),
    farmDayBucket: z.number().int().min(0).default(0),
    spiritShoalReadyAtByDockId: z.record(z.string(), z.number().finite().min(0)).default({}),
    hasCompletedHomesteadActivity: z.boolean().optional(),
  })
  .strict()

export type SixArtsHomesteadState = z.infer<typeof sixArtsHomesteadStateSchema>

export function normalizeHomesteadPlots(
  _plots: SixArtsHomesteadState['plots'],
): SixArtsHomesteadState['plots'] {
  return []
}

export function createInitialSixArtsHomesteadState(nowMs = 0): SixArtsHomesteadState {
  const day = utcDayBucket(Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0)
  return {
    sixArts: createInitialSixArtsProgress(),
    homesteadLevel: 1,
    unlockedHermitScrollIds: [],
    plots: [],
    musicChessPavilion: {
      activeSongBuffId: null,
      activeSongExpiresAtMs: 0,
      solvedSteleIds: [],
      camDaiNextAvailableAtMs: 0,
      kyBanNextAvailableAtMs: 0,
      unlockedBgmTrackIds: [],
      selectedBgmTrackId: null,
      suppressKyBanWuXingGain: false,
    },
    permanentFoodStatGained: 0,
    dailyHomesteadExportSilver: 0,
    exportDayBucket: day,
    dailyCoopVisitRewardCount: 0,
    visitDayBucket: day,
    dailyPveConvoyCount: 0,
    convoyDayBucket: day,
    activePveConvoyState: null,
    dailyGardenRunCount: 0,
    gardenDayBucket: day,
    dailyMiningRunCount: 0,
    miningDayBucket: day,
    dailyFarmRunCount: 0,
    farmDayBucket: day,
    spiritShoalReadyAtByDockId: {},
  }
}

export function syncHomesteadDailyBuckets(state: SixArtsHomesteadState, nowMs: number): void {
  const day = utcDayBucket(nowMs)
  if (day > state.exportDayBucket) {
    state.exportDayBucket = day
    state.dailyHomesteadExportSilver = 0
  }
  if (day > state.visitDayBucket) {
    state.visitDayBucket = day
    state.dailyCoopVisitRewardCount = 0
  }
  if (day > state.convoyDayBucket) {
    state.convoyDayBucket = day
    state.dailyPveConvoyCount = 0
  }
  if (day > state.gardenDayBucket) {
    state.gardenDayBucket = day
    state.dailyGardenRunCount = 0
  }
  if (day > state.miningDayBucket) {
    state.miningDayBucket = day
    state.dailyMiningRunCount = 0
  }
  if (day > state.farmDayBucket) {
    state.farmDayBucket = day
    state.dailyFarmRunCount = 0
  }
}

export function computeHomesteadUpgradeSilverCost(currentLevel: number): number {
  return Math.round(300 * Math.pow(1.45, Math.max(0, currentLevel - 1)))
}

export function upgradeHomesteadLevel(input: {
  readonly state: SixArtsHomesteadState
  readonly availableSilver: number
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly newLevel: number
  readonly silverSpent: number
  readonly unlockedHermitScrollId: string | null
} {
  return {
    ok: false,
    reason: 'island_has_no_level',
    newLevel: input.state.homesteadLevel,
    silverSpent: 0,
    unlockedHermitScrollId: null,
  }
}

export function consumeDailyGardenRun(input: {
  readonly state: SixArtsHomesteadState
  readonly availableActivityEnergy: number
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: string; readonly debitedActivityEnergy: number; readonly remainingToday: number } {
  syncHomesteadDailyBuckets(input.state, input.nowMs)
  if (input.state.dailyGardenRunCount >= DAILY_GARDEN_MINIGAME_CAP) {
    return { ok: false, reason: 'daily_garden_cap_reached', debitedActivityEnergy: 0, remainingToday: 0 }
  }
  if (input.availableActivityEnergy + 1e-6 < GARDEN_MINIGAME_HOAT_LUC_COST) {
    return {
      ok: false,
      reason: 'insufficient_activity_energy',
      debitedActivityEnergy: 0,
      remainingToday: DAILY_GARDEN_MINIGAME_CAP - input.state.dailyGardenRunCount,
    }
  }
  input.state.dailyGardenRunCount += 1
  return {
    ok: true,
    debitedActivityEnergy: GARDEN_MINIGAME_HOAT_LUC_COST,
    remainingToday: DAILY_GARDEN_MINIGAME_CAP - input.state.dailyGardenRunCount,
  }
}

export function consumeDailyMiningRun(input: {
  readonly state: SixArtsHomesteadState
  readonly availableActivityEnergy: number
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: string; readonly debitedActivityEnergy: number; readonly remainingToday: number } {
  syncHomesteadDailyBuckets(input.state, input.nowMs)
  if (input.state.dailyMiningRunCount >= DAILY_MINING_MINIGAME_CAP) {
    return { ok: false, reason: 'daily_mining_cap_reached', debitedActivityEnergy: 0, remainingToday: 0 }
  }
  if (input.availableActivityEnergy + 1e-6 < MINING_MINIGAME_HOAT_LUC_COST) {
    return {
      ok: false,
      reason: 'insufficient_activity_energy',
      debitedActivityEnergy: 0,
      remainingToday: DAILY_MINING_MINIGAME_CAP - input.state.dailyMiningRunCount,
    }
  }
  input.state.dailyMiningRunCount += 1
  return {
    ok: true,
    debitedActivityEnergy: MINING_MINIGAME_HOAT_LUC_COST,
    remainingToday: DAILY_MINING_MINIGAME_CAP - input.state.dailyMiningRunCount,
  }
}

export function consumeDailyFarmRun(input: {
  readonly state: SixArtsHomesteadState
  readonly availableActivityEnergy: number
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: string; readonly debitedActivityEnergy: number; readonly remainingToday: number } {
  syncHomesteadDailyBuckets(input.state, input.nowMs)
  if (input.state.dailyFarmRunCount >= DAILY_FARM_MINIGAME_CAP) {
    return { ok: false, reason: 'daily_farm_cap_reached', debitedActivityEnergy: 0, remainingToday: 0 }
  }
  if (input.availableActivityEnergy + 1e-6 < FARM_MINIGAME_HOAT_LUC_COST) {
    return {
      ok: false,
      reason: 'insufficient_activity_energy',
      debitedActivityEnergy: 0,
      remainingToday: DAILY_FARM_MINIGAME_CAP - input.state.dailyFarmRunCount,
    }
  }
  input.state.dailyFarmRunCount += 1
  return {
    ok: true,
    debitedActivityEnergy: FARM_MINIGAME_HOAT_LUC_COST,
    remainingToday: DAILY_FARM_MINIGAME_CAP - input.state.dailyFarmRunCount,
  }
}

export function consumeHomesteadExportQuota(
  state: SixArtsHomesteadState,
  saleSilver: number,
  nowMs: number,
): { readonly ok: boolean; readonly reason?: string; readonly remainingQuota: number } {
  syncHomesteadDailyBuckets(state, nowMs)
  const amount = Math.max(0, Math.round(saleSilver))
  if (state.dailyHomesteadExportSilver + amount > DAILY_HOMESTEAD_EXPORT_SILVER_CAP) {
    return {
      ok: false,
      reason: 'homestead_export_quota_exceeded',
      remainingQuota: Math.max(0, DAILY_HOMESTEAD_EXPORT_SILVER_CAP - state.dailyHomesteadExportSilver),
    }
  }
  state.dailyHomesteadExportSilver += amount
  return { ok: true, remainingQuota: Math.max(0, DAILY_HOMESTEAD_EXPORT_SILVER_CAP - state.dailyHomesteadExportSilver) }
}

export function claimCoopHomesteadVisitReward(
  state: SixArtsHomesteadState,
  nowMs: number,
): { readonly ok: boolean; readonly reason?: string; readonly remainingToday: number } {
  syncHomesteadDailyBuckets(state, nowMs)
  if (state.dailyCoopVisitRewardCount >= DAILY_COOP_VISIT_REWARD_CAP) {
    return { ok: false, reason: 'daily_visit_reward_cap_reached', remainingToday: 0 }
  }
  state.dailyCoopVisitRewardCount += 1
  return { ok: true, remainingToday: DAILY_COOP_VISIT_REWARD_CAP - state.dailyCoopVisitRewardCount }
}

// 100% PvE Escort (Decision 1A): max 5/UTC day, blocks fast travel & portals while active.
export function startPveConvoy(input: {
  readonly state: SixArtsHomesteadState
  readonly convoyId: string
  readonly routeId: string
  readonly activityCostOnComplete: number
  readonly rewardSilver: number
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: string } {
  syncHomesteadDailyBuckets(input.state, input.nowMs)
  if (input.state.activePveConvoyState !== null) return { ok: false, reason: 'convoy_already_active' }
  if (input.state.dailyPveConvoyCount >= DAILY_PVE_CONVOY_CAP) return { ok: false, reason: 'daily_convoy_cap_reached' }
  input.state.activePveConvoyState = {
    convoyId: input.convoyId,
    routeId: input.routeId,
    startedAtMs: input.nowMs,
    activityCostOnComplete: Math.max(0, input.activityCostOnComplete),
    rewardSilver: Math.max(0, Math.round(input.rewardSilver)),
  }
  return { ok: true }
}

export function completePveConvoy(input: {
  readonly state: SixArtsHomesteadState
  readonly availableActivityEnergy: number
  readonly nowMs: number
}): { readonly ok: boolean; readonly reason?: string; readonly debitedActivityEnergy: number; readonly rewardSilver: number } {
  syncHomesteadDailyBuckets(input.state, input.nowMs)
  const active = input.state.activePveConvoyState
  if (!active) return { ok: false, reason: 'no_active_convoy', debitedActivityEnergy: 0, rewardSilver: 0 }
  if (input.availableActivityEnergy + 1e-6 < active.activityCostOnComplete) {
    return { ok: false, reason: 'insufficient_activity_energy', debitedActivityEnergy: 0, rewardSilver: 0 }
  }
  input.state.activePveConvoyState = null
  input.state.dailyPveConvoyCount += 1
  return { ok: true, debitedActivityEnergy: active.activityCostOnComplete, rewardSilver: active.rewardSilver }
}

export function isTravelBlockedByPveConvoy(state: SixArtsHomesteadState): boolean {
  return state.activePveConvoyState !== null
}
