// Greenfield 8h-capped offline cultivation settlement with Chu Thien remainder carry-over,
// Cultivation Heart Method rates, Quan The 40% diversion, StatCap ceiling, 24h stamina refill,
// offline Talents, and strict idempotency.

import { getCultivationHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import { applyQuanTheInsightStream } from '../body/QuanTheDiversion'
import { applyCappedNguCanGains } from '../body/StatCap'
import type { ProgressionSlice } from '../contracts/progression'
import {
  offlineSettlementReportSchema,
  type ClockSlice,
  type NguCanDelta,
  type OfflineSettlementReport,
  type PlayerSlice,
} from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import { FIVE_BASE_STAT_KEYS, type FiveBaseStats } from '../contracts/stats'
import {
  CHU_THIEN_MAJOR_SECONDS,
  CLAIM_POOL_FULL_REFILL_SECONDS,
  DEFAULT_MAX_OFFLINE_SECONDS,
  EXTENDED_MAX_OFFLINE_SECONDS,
} from '../foundation/clock'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge } from '../sect/MartialSectSystem'
import { calculateOfflineSeconds, decomposeChuThien } from './GameClock'

export interface OfflineSettlementOptions {
  readonly insightMultiplier?: number
  readonly maxOfflineSeconds?: number
  readonly sectRegistry?: MartialSectRegistry
  readonly sectSlice?: SectSlice
}

const ZERO_NGU_CAN_DELTA: NguCanDelta = {
  strength: 0,
  dexterity: 0,
  intelligence: 0,
  attunement: 0,
  vitality: 0,
}

function resolveTalentOfflineModifiers(progression?: ProgressionSlice): {
  readonly insightMult: number
  readonly nguCanMult: number
  readonly staminaMult: number
  readonly maxOfflineSeconds: number
} {
  if (!progression) {
    return {
      insightMult: 1,
      nguCanMult: 1,
      staminaMult: 1,
      maxOfflineSeconds: DEFAULT_MAX_OFFLINE_SECONDS,
    }
  }
  const selected = new Set(progression.selectedTalentIds)
  let insightMult = 1
  if (selected.has('tu_chat_binh_pham')) insightMult *= 0.25
  else if (selected.has('dai_tri_nhuoc_ngu')) insightMult *= 1.25

  let additivePct = 0
  if (selected.has('tam_nhu_chi_thuy')) additivePct += 0.08
  if (selected.has('hau_tich_bat_phat')) additivePct += 0.1
  insightMult *= 1 + additivePct

  const nguCanMult = selected.has('tay_tuy_phat_mao') ? 1.25 : 1
  const staminaMult = selected.has('khi_huyet_phuong_cuong') ? 1.15 : 1
  const maxOfflineSeconds = selected.has('hai_nap_bach_xuyen')
    ? EXTENDED_MAX_OFFLINE_SECONDS
    : DEFAULT_MAX_OFFLINE_SECONDS
  return { insightMult, nguCanMult, staminaMult, maxOfflineSeconds }
}

function applyMajorCycleNguCanGains(
  playerSlice: PlayerSlice,
  majorGained: number,
  progressionSlice: ProgressionSlice | undefined,
  nguCanMult: number,
  sectRegistry?: MartialSectRegistry,
): NguCanDelta {
  if (majorGained <= 0) return ZERO_NGU_CAN_DELTA
  const cultId = progressionSlice?.equippedHeartMethods.cultivationId
  const cultMethod = cultId
    ? (getCultivationHeartMethodById(cultId) ?? sectRegistry?.findCultivationMethod(cultId))
    : undefined
  const perCycle = cultMethod?.nguCanBonusPerMajorChuThien ?? {
    strength: 0.1,
    dexterity: 0.1,
    intelligence: 0.1,
    attunement: 0.1,
    vitality: 0.1,
  }
  const deltas: Partial<Record<keyof FiveBaseStats, number>> = {}
  for (const key of FIVE_BASE_STAT_KEYS) {
    deltas[key] = Number((perCycle[key] * majorGained * nguCanMult).toFixed(4))
  }
  const hiddenCount = progressionSlice?.completedHiddenBodyRealms.length ?? 0
  const capped = applyCappedNguCanGains(
    playerSlice.baseStats,
    deltas,
    playerSlice.realmId,
    hiddenCount,
  )
  playerSlice.baseStats = capped.nextStats
  return capped.appliedDelta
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

    const talentMods = resolveTalentOfflineModifiers(progressionSlice)
    const maxOfflineCap = options.maxOfflineSeconds ?? talentMods.maxOfflineSeconds
    const rawElapsedSeconds = Math.max(0, (safeNowMs - baselineMs) / 1000)
    const clampedElapsedSeconds = calculateOfflineSeconds(baselineMs, safeNowMs, maxOfflineCap)
    const wasCapped = rawElapsedSeconds > maxOfflineCap

    const prevRemainderMs = Math.round(
      Math.min(59.999, Math.max(0, playerSlice.chuThienRemainderSeconds)) * 1000,
    )
    const addedMs = Math.round(clampedElapsedSeconds * 1000)
    const totalMs = prevRemainderMs + addedMs
    const totalWholeSeconds = Math.floor(totalMs / 1000)
    const subSecondMs = totalMs % 1000
    const parts = decomposeChuThien(totalWholeSeconds)
    const nextRemainderSeconds = Number((parts.remainderSeconds + subSecondMs / 1000).toFixed(3))

    const prevWholeBeforeSettle = Math.floor(prevRemainderMs / 1000)
    const majorGained = Math.max(
      0,
      Math.floor(totalWholeSeconds / CHU_THIEN_MAJOR_SECONDS) -
        Math.floor(prevWholeBeforeSettle / CHU_THIEN_MAJOR_SECONDS),
    )

    const cultId = progressionSlice?.equippedHeartMethods.cultivationId
    const cultMethod = cultId
      ? (getCultivationHeartMethodById(cultId) ?? options.sectRegistry?.findCultivationMethod(cultId))
      : undefined
    const baseRate = cultMethod ? cultMethod.insightPerSecond : playerSlice.insightPerSecondBase
    let sectInsightMult = 1
    if (options.sectSlice && options.sectRegistry && progressionSlice) {
      const gauge = evaluateActiveSectCombatGauge(
        options.sectSlice,
        progressionSlice,
        options.sectRegistry,
      )
      if (gauge.blocksAlcoholConsumables && options.sectSlice.satKhi > 0) {
        sectInsightMult = 0.5
      }
    }
    const extMult =
      options.insightMultiplier !== undefined && Number.isFinite(options.insightMultiplier)
        ? Math.max(0, options.insightMultiplier)
        : 1

    const rawInsight = Number(
      (clampedElapsedSeconds * baseRate * talentMods.insightMult * sectInsightMult * extMult).toFixed(4),
    )
    const netInsight = progressionSlice
      ? applyQuanTheInsightStream(progressionSlice, rawInsight).netInsight
      : rawInsight

    playerSlice.insightCurrent = Number((playerSlice.insightCurrent + netInsight).toFixed(4))
    playerSlice.totalInsightGained = Number((playerSlice.totalInsightGained + netInsight).toFixed(4))
    playerSlice.chuThienRemainderSeconds = nextRemainderSeconds

    const nguCanDelta = applyMajorCycleNguCanGains(
      playerSlice,
      majorGained,
      progressionSlice,
      talentMods.nguCanMult,
      options.sectRegistry,
    )

    const staminaBaselineMs = Math.max(playerSlice.staminaLastRefillMs, baselineMs)
    const staminaElapsed = Math.max(0, (safeNowMs - staminaBaselineMs) / 1000)
    const rawStaminaGain =
      (playerSlice.staminaMax *
        talentMods.staminaMult *
        Math.min(CLAIM_POOL_FULL_REFILL_SECONDS, staminaElapsed)) /
      CLAIM_POOL_FULL_REFILL_SECONDS
    const staminaSpace = Math.max(0, playerSlice.staminaMax - playerSlice.staminaCurrent)
    const staminaRecovered = Number(Math.min(staminaSpace, rawStaminaGain).toFixed(4))
    playerSlice.staminaCurrent = Number(
      Math.min(playerSlice.staminaMax, playerSlice.staminaCurrent + staminaRecovered).toFixed(4),
    )
    playerSlice.staminaLastRefillMs = safeNowMs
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
      nguCanDelta,
    })
  }
}
