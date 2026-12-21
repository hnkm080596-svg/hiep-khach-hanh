// Declarative auto-progressed Daily & Weekly Sect Duty Board (Cong Khoa Ngay/Tuan, v3.2 #13 + A7).
// Strictly Rule A13 compliant: ZERO concrete sectId branches.

import type { SectDutyBoardState, SectSlice } from '../contracts/sect'
import { utcDayBucket, utcWeekBucket } from '../idle/GameClock'
import type { MartialSectRegistry } from './MartialSectRegistry'

export type SectAutoDutyPeriod = 'daily' | 'weekly'
export type SectAutoDutyMetric = 'kills' | 'rest_cycles' | 'craft_or_drills'

export interface SectAutoDutyDef {
  readonly dutyKey: string
  readonly period: SectAutoDutyPeriod
  readonly metric: SectAutoDutyMetric
  readonly targetCount: number
  readonly contributionReward: number
  readonly nameKey: string
  readonly descKey: string
}

export const SECT_AUTO_DUTY_CATALOG: readonly SectAutoDutyDef[] = [
  {
    dutyKey: 'sect_daily_patrol',
    period: 'daily',
    metric: 'kills',
    targetCount: 3,
    contributionReward: 40,
    nameKey: 'sects.duties.auto.sect_daily_patrol.name',
    descKey: 'sects.duties.auto.sect_daily_patrol.desc',
  },
  {
    dutyKey: 'sect_daily_meditate',
    period: 'daily',
    metric: 'rest_cycles',
    targetCount: 1,
    contributionReward: 35,
    nameKey: 'sects.duties.auto.sect_daily_meditate.name',
    descKey: 'sects.duties.auto.sect_daily_meditate.desc',
  },
  {
    dutyKey: 'sect_daily_discipline',
    period: 'daily',
    metric: 'craft_or_drills',
    targetCount: 1,
    contributionReward: 35,
    nameKey: 'sects.duties.auto.sect_daily_discipline.name',
    descKey: 'sects.duties.auto.sect_daily_discipline.desc',
  },
  {
    dutyKey: 'sect_weekly_vanquish',
    period: 'weekly',
    metric: 'kills',
    targetCount: 15,
    contributionReward: 150,
    nameKey: 'sects.duties.auto.sect_weekly_vanquish.name',
    descKey: 'sects.duties.auto.sect_weekly_vanquish.desc',
  },
  {
    dutyKey: 'sect_weekly_mastery',
    period: 'weekly',
    metric: 'craft_or_drills',
    targetCount: 5,
    contributionReward: 150,
    nameKey: 'sects.duties.auto.sect_weekly_mastery.name',
    descKey: 'sects.duties.auto.sect_weekly_mastery.desc',
  },
]

export function ensureSectDutyBoardSynced(sectSlice: SectSlice, nowMs: number): SectDutyBoardState {
  const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? nowMs : 0
  const day = Math.max(0, utcDayBucket(safeNow))
  const week = Math.max(0, utcWeekBucket(safeNow))
  if (!sectSlice.dutyBoard) {
    sectSlice.dutyBoard = {
      dayBucket: day,
      weekBucket: week,
      dailyKills: 0,
      dailyRestCycles: 0,
      dailyCraftOrDrills: 0,
      weeklyKills: 0,
      weeklyCraftOrDrills: 0,
      claimedDailyIds: [],
      claimedWeeklyIds: [],
    }
    return sectSlice.dutyBoard
  }
  const board = sectSlice.dutyBoard
  if (day > board.dayBucket) {
    board.dayBucket = day
    board.dailyKills = 0
    board.dailyRestCycles = 0
    board.dailyCraftOrDrills = 0
    board.claimedDailyIds = []
  }
  if (week > board.weekBucket) {
    board.weekBucket = week
    board.weeklyKills = 0
    board.weeklyCraftOrDrills = 0
    board.claimedWeeklyIds = []
  }
  return board
}

export function recordSectDutyActivity(
  sectSlice: SectSlice,
  metric: SectAutoDutyMetric,
  delta: number,
  nowMs: number,
): void {
  if (!sectSlice.activeSectId || delta <= 0) return
  const safeDelta = Math.max(1, Math.trunc(delta))
  const board = ensureSectDutyBoardSynced(sectSlice, nowMs)
  if (metric === 'kills') {
    board.dailyKills += safeDelta
    board.weeklyKills += safeDelta
  } else if (metric === 'rest_cycles') {
    board.dailyRestCycles += safeDelta
  } else {
    board.dailyCraftOrDrills += safeDelta
    board.weeklyCraftOrDrills += safeDelta
  }
}

export function getSectAutoDutyProgress(board: SectDutyBoardState, def: SectAutoDutyDef): number {
  if (def.period === 'daily') {
    if (def.metric === 'kills') return board.dailyKills
    if (def.metric === 'rest_cycles') return board.dailyRestCycles
    return board.dailyCraftOrDrills
  }
  if (def.metric === 'kills') return board.weeklyKills
  return board.weeklyCraftOrDrills
}

export function isSectAutoDutyClaimed(board: SectDutyBoardState, def: SectAutoDutyDef): boolean {
  const list = def.period === 'daily' ? board.claimedDailyIds : board.claimedWeeklyIds
  return list.includes(def.dutyKey)
}

export function claimSectAutoDuty(
  sectSlice: SectSlice,
  dutyKey: string,
  nowMs: number,
  registry?: MartialSectRegistry,
): { readonly ok: boolean; readonly reason?: string; readonly contributionDelta?: number } {
  const activeSectId = sectSlice.activeSectId
  if (!activeSectId) return { ok: false, reason: 'not_in_sect' }
  const def = SECT_AUTO_DUTY_CATALOG.find((d) => d.dutyKey === dutyKey)
  if (!def) return { ok: false, reason: 'unknown_sect_duty' }
  const board = ensureSectDutyBoardSynced(sectSlice, nowMs)
  if (isSectAutoDutyClaimed(board, def)) return { ok: false, reason: 'sect_duty_already_claimed' }
  const progress = getSectAutoDutyProgress(board, def)
  if (progress < def.targetCount) return { ok: false, reason: 'sect_duty_incomplete' }
  if (def.period === 'daily') board.claimedDailyIds.push(def.dutyKey)
  else board.claimedWeeklyIds.push(def.dutyKey)
  sectSlice.contribution += def.contributionReward
  if (registry) {
    const mod = registry.get(activeSectId)
    const sectState = sectSlice.sectStateById[activeSectId]
    if (mod && sectState) {
      mod.ports.combatGaugeHook?.onAutoDutyClaimed?.(def.period, sectState)
    }
  }
  return { ok: true, contributionDelta: def.contributionReward }
}
