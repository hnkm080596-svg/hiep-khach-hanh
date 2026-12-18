// Ngu Can 5-minigame daily training system following Where Winds Meet Stamina Law:
// 5 awarded completions per UTC day bucket, 10x realm-scaled reward clamped by StatCap,
// and Stamina deducted strictly on 'awarded' (zero deduction on practice/capped/failed/expired).

import {
  TRAINING_DAILY_SUCCESS_CAP,
  type NguCanTrainingGameId,
  type NguCanTrainingStatus,
  type ProgressionSlice,
} from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { FiveBaseStatKey } from '../contracts/stats'
import { getRealmTierIndex } from '../foundation/realm'
import { utcDayBucket } from '../idle/GameClock'
import { applyCappedNguCanGains } from './StatCap'

function computeUtcDayBucket(wallNowMs: number): number {
  const safeMs = Number.isFinite(wallNowMs) && wallNowMs >= 0 ? wallNowMs : 0
  return Math.max(0, utcDayBucket(safeMs))
}

export interface NguCanTrainingAttemptInput {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly gameId: NguCanTrainingGameId
  readonly statKey: FiveBaseStatKey
  readonly staminaCost: number
  readonly baseGainAtPostnatal: number
  readonly outcomeStatus: NguCanTrainingStatus
  readonly wallNowMs: number
  readonly talentTrainingBonusFraction?: number
}

export interface NguCanTrainingAttemptResult {
  readonly status: NguCanTrainingStatus
  readonly staminaDeducted: number
  readonly statGained: number
  readonly successesToday: number
  readonly dailyRemaining: number
}

function syncTrainingDailyQuota(
  progressionSlice: ProgressionSlice,
  wallNowMs: number,
): number {
  const todayBucket = computeUtcDayBucket(wallNowMs)
  if (progressionSlice.nguCanTrainingDaily.utcDayBucket !== todayBucket) {
    progressionSlice.nguCanTrainingDaily.utcDayBucket = todayBucket
    progressionSlice.nguCanTrainingDaily.successesToday = 0
  }
  return TRAINING_DAILY_SUCCESS_CAP - progressionSlice.nguCanTrainingDaily.successesToday
}

export function resolveNguCanTrainingAttempt(
  input: NguCanTrainingAttemptInput,
): NguCanTrainingAttemptResult {
  const { playerSlice, progressionSlice, wallNowMs, outcomeStatus } = input
  const remainingBefore = syncTrainingDailyQuota(progressionSlice, wallNowMs)

  // Non-awarded outcomes strictly spend 0 stamina and consume 0 daily quota.
  if (outcomeStatus !== 'awarded') {
    return {
      status: outcomeStatus,
      staminaDeducted: 0,
      statGained: 0,
      successesToday: progressionSlice.nguCanTrainingDaily.successesToday,
      dailyRemaining: remainingBefore,
    }
  }

  if (remainingBefore <= 0) {
    return {
      status: 'capped',
      staminaDeducted: 0,
      statGained: 0,
      successesToday: progressionSlice.nguCanTrainingDaily.successesToday,
      dailyRemaining: 0,
    }
  }

  const cost = Math.max(0, input.staminaCost)
  if (playerSlice.staminaCurrent < cost) {
    return {
      status: 'failed',
      staminaDeducted: 0,
      statGained: 0,
      successesToday: progressionSlice.nguCanTrainingDaily.successesToday,
      dailyRemaining: remainingBefore,
    }
  }

  const realmScale = Math.pow(10, Math.min(3, getRealmTierIndex(playerSlice.realmId)))
  const bonusMult = 1 + Math.max(0, input.talentTrainingBonusFraction ?? 0)
  const rawGain = input.baseGainAtPostnatal * realmScale * bonusMult

  playerSlice.staminaCurrent = Number((playerSlice.staminaCurrent - cost).toFixed(4))
  progressionSlice.nguCanTrainingDaily.successesToday += 1

  const { nextStats, appliedDelta } = applyCappedNguCanGains(
    playerSlice.baseStats,
    { [input.statKey]: rawGain },
    playerSlice.realmId,
    progressionSlice.completedHiddenBodyRealms.length,
  )
  playerSlice.baseStats = nextStats

  return {
    status: 'awarded',
    staminaDeducted: cost,
    statGained: appliedDelta[input.statKey],
    successesToday: progressionSlice.nguCanTrainingDaily.successesToday,
    dailyRemaining: TRAINING_DAILY_SUCCESS_CAP - progressionSlice.nguCanTrainingDaily.successesToday,
  }
}
