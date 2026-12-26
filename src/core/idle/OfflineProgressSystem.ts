// Greenfield 24h-capped offline cultivation settlement with Chu Thien remainder carry-over,
// Cultivation Heart Method rates, 24h stamina refill, and idempotency (24h cap at one-third rate, zero breakthrough talent overrides).

import { getCultivationHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import type { ProgressionSlice } from '../contracts/progression'
import {
  offlineSettlementReportSchema,
  type ClockSlice,
  type NguCanDelta,
  type OfflineSettlementReport,
  type PlayerSlice,
} from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import {
  CHU_THIEN_MINOR_SECONDS,
  CLAIM_POOL_FULL_REFILL_SECONDS,
  DEFAULT_MAX_OFFLINE_SECONDS,
  OFFLINE_CHU_THIEN_RATE,
} from '../foundation/clock'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { calculateOfflineSeconds, decomposeChuThien } from './GameClock'

export interface OfflineSettlementOptions {
  readonly insightMultiplier?: number
  readonly baseInsightPerSecondOverride?: number
  readonly maxOfflineSeconds?: number
  readonly sectRegistry?: MartialSectRegistry
  readonly sectSlice?: SectSlice
  readonly cultivationActive?: boolean
  readonly remainderModSeconds?: number
}

const ZERO_NGU_CAN_DELTA: NguCanDelta = {
  strength: 0,
  dexterity: 0,
  intelligence: 0,
  attunement: 0,
  vitality: 0,
}

function resolveCultivationBaseRate(
  playerSlice: PlayerSlice,
  progressionSlice: ProgressionSlice | undefined,
  options: OfflineSettlementOptions,
): number {
  const hasOverride =
    options.baseInsightPerSecondOverride !== undefined && Number.isFinite(options.baseInsightPerSecondOverride)
  if (hasOverride) return Math.max(0, options.baseInsightPerSecondOverride!)
  const cultId = progressionSlice?.equippedHeartMethods.cultivationId
  const cultMethod = cultId
    ? (getCultivationHeartMethodById(cultId) ?? options.sectRegistry?.findCultivationMethod(cultId))
    : undefined
  return cultMethod ? cultMethod.insightPerSecond : playerSlice.insightPerSecondBase
}

function computeOfflineNetInsight(input: {
  readonly clampedElapsedSeconds: number
  readonly playerSlice: PlayerSlice
  readonly progressionSlice?: ProgressionSlice
  readonly options: OfflineSettlementOptions
}): number {
  const baseRate = resolveCultivationBaseRate(input.playerSlice, input.progressionSlice, input.options)
  let sectInsightMult = 1
  if (input.options.sectSlice && input.options.sectRegistry && input.progressionSlice) {
    const gauge = evaluateActiveSectCombatGauge(
      input.options.sectSlice,
      input.progressionSlice,
      input.options.sectRegistry,
    )
    if (gauge.blocksAlcoholConsumables && input.options.sectSlice.satKhi > 0) sectInsightMult = 0.5
  }
  const rawExtMult = input.options.insightMultiplier
  const extMult = rawExtMult !== undefined && Number.isFinite(rawExtMult) ? Math.max(0, rawExtMult) : 1
  return Number(
    (input.clampedElapsedSeconds * OFFLINE_CHU_THIEN_RATE * baseRate * sectInsightMult * extMult).toFixed(4),
  )
}

function applyOfflineStaminaRecovery(
  playerSlice: PlayerSlice,
  baselineMs: number,
  safeNowMs: number,
): number {
  const staminaBaselineMs =
    playerSlice.staminaLastRefillMs > 0 ? Math.min(playerSlice.staminaLastRefillMs, safeNowMs) : baselineMs
  const staminaElapsed = Math.max(0, (safeNowMs - staminaBaselineMs) / 1000)
  const rawStaminaGain =
    (playerSlice.staminaMax * Math.min(CLAIM_POOL_FULL_REFILL_SECONDS, staminaElapsed)) /
    CLAIM_POOL_FULL_REFILL_SECONDS
  const staminaSpace = Math.max(0, playerSlice.staminaMax - playerSlice.staminaCurrent)
  const staminaRecovered = Number(Math.min(staminaSpace, rawStaminaGain).toFixed(4))
  playerSlice.staminaCurrent = Number(
    Math.min(playerSlice.staminaMax, playerSlice.staminaCurrent + staminaRecovered).toFixed(4),
  )
  playerSlice.staminaLastRefillMs = safeNowMs
  return staminaRecovered
}

export class OfflineProgressSystem {
  settle(
    clockSlice: ClockSlice,
    playerSlice: PlayerSlice,
    nowMs: number,
    progressionSlice?: ProgressionSlice,
    options: OfflineSettlementOptions = {},
  ): OfflineSettlementReport {
    const safeNowMs = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
    const baselineMs = Math.max(clockSlice.lastSavedWallMs, clockSlice.lastSettledAtMs)

    if (safeNowMs <= clockSlice.lastSettledAtMs || safeNowMs <= baselineMs) {
      return offlineSettlementReportSchema.parse({
        settledAtMs: Math.max(safeNowMs, clockSlice.lastSettledAtMs),
        previousSavedAtMs: clockSlice.lastSavedWallMs,
        rawElapsedSeconds: 0,
        clampedElapsedSeconds: 0,
        wasCapped: false,
        idempotentDuplicate: true,
        insightGained: 0,
        staminaRecovered: 0,
        chuThienMinorGained: 0,
        chuThienMajorGained: 0,
        chuThienPerfectGained: 0,
        chuThienRemainderSeconds: playerSlice.chuThienRemainderSeconds,
        nguCanDelta: ZERO_NGU_CAN_DELTA,
      })
    }

    const rawCap = options.maxOfflineSeconds ?? DEFAULT_MAX_OFFLINE_SECONDS
    const isCultivating = options.cultivationActive !== false
    const maxOfflineCap = Math.min(
      DEFAULT_MAX_OFFLINE_SECONDS,
      Math.max(0, Number.isFinite(rawCap) ? rawCap : DEFAULT_MAX_OFFLINE_SECONDS),
    )
    const rawElapsedSeconds = Math.max(0, (safeNowMs - baselineMs) / 1000)
    const clampedElapsedSeconds = calculateOfflineSeconds(baselineMs, safeNowMs, maxOfflineCap)
    const wasCapped = rawElapsedSeconds > maxOfflineCap

    const prevRemainderMs = Math.round(
      Math.min(1439.999, Math.max(0, playerSlice.chuThienRemainderSeconds)) * 1000,
    )
    const elapsedMs = Math.round(clampedElapsedSeconds * OFFLINE_CHU_THIEN_RATE * 1000)
    const totalMs = prevRemainderMs + elapsedMs
    const carriedSubMinorMs = prevRemainderMs % (CHU_THIEN_MINOR_SECONDS * 1000)
    const parts = isCultivating
      ? decomposeChuThien(Math.floor((carriedSubMinorMs + elapsedMs) / 1000))
      : { minorCount: 0, majorCount: 0, perfectCount: 0, remainderSeconds: 0 }
    let nextRemainderSeconds = Number((prevRemainderMs / 1000).toFixed(3))
    let netInsight = 0

    if (isCultivating) {
      const hasCustomMod = options.remainderModSeconds !== undefined && options.remainderModSeconds > 0
      if (hasCustomMod) {
        const modMs = Math.max(1000, Math.round(options.remainderModSeconds! * 1000))
        nextRemainderSeconds = Number(((totalMs % modMs) / 1000).toFixed(3))
      } else {
        nextRemainderSeconds = Number((parts.remainderSeconds + (totalMs % 1000) / 1000).toFixed(3))
      }
      netInsight = computeOfflineNetInsight({
        clampedElapsedSeconds,
        playerSlice,
        progressionSlice,
        options,
      })
      playerSlice.insightCurrent = Number((playerSlice.insightCurrent + netInsight).toFixed(4))
      playerSlice.totalInsightGained = Number((playerSlice.totalInsightGained + netInsight).toFixed(4))
      playerSlice.chuThienRemainderSeconds = nextRemainderSeconds
    }

    const staminaRecovered = applyOfflineStaminaRecovery(playerSlice, baselineMs, safeNowMs)
    clockSlice.lastSettledAtMs = safeNowMs

    return offlineSettlementReportSchema.parse({
      settledAtMs: safeNowMs,
      previousSavedAtMs: clockSlice.lastSavedWallMs,
      rawElapsedSeconds,
      clampedElapsedSeconds,
      wasCapped,
      idempotentDuplicate: false,
      insightGained: netInsight,
      staminaRecovered,
      chuThienMinorGained: parts.minorCount,
      chuThienMajorGained: parts.majorCount,
      chuThienPerfectGained: parts.perfectCount,
      chuThienRemainderSeconds: nextRemainderSeconds,
      nguCanDelta: ZERO_NGU_CAN_DELTA,
    })
  }
}
