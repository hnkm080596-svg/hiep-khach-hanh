// Active ON/OFF Quan The insight diversion mechanic (Ch. #6).
// Defaults OFF; when ON, diverts 40% of incoming insight toward Hidden Innate Body progress
// and never freezes totalInsightGained when disabled.

import type { ProgressionSlice } from '../contracts/progression'

const QUAN_THE_DIVERSION_FRACTION = 0.4
export const QUAN_THE_REQUIRED_INSIGHT = 40_320

export interface QuanTheDiversionResult {
  readonly divertedInsight: number
  readonly netInsight: number
  readonly completedNow: boolean
}

export function setQuanTheEnabled(
  progressionSlice: ProgressionSlice,
  enabled: boolean,
): boolean {
  progressionSlice.bodyChapters.quanTheEnabled = Boolean(enabled)
  return progressionSlice.bodyChapters.quanTheEnabled
}

function isQuanTheCompleted(progressionSlice: ProgressionSlice): boolean {
  return (
    progressionSlice.completedHiddenBodyRealms.includes('innate') ||
    progressionSlice.bodyChapters.quanTheProgress >= QUAN_THE_REQUIRED_INSIGHT
  )
}

export function applyQuanTheInsightStream(
  progressionSlice: ProgressionSlice,
  rawInsightGained: number,
): QuanTheDiversionResult {
  const safeRaw = Number.isFinite(rawInsightGained) && rawInsightGained > 0 ? rawInsightGained : 0
  if (safeRaw === 0 || !progressionSlice.bodyChapters.quanTheEnabled || isQuanTheCompleted(progressionSlice)) {
    return { divertedInsight: 0, netInsight: safeRaw, completedNow: false }
  }

  const remainingNeeded = Math.max(
    0,
    QUAN_THE_REQUIRED_INSIGHT - progressionSlice.bodyChapters.quanTheProgress,
  )
  const desiredDivert = safeRaw * QUAN_THE_DIVERSION_FRACTION
  const divertedInsight = Number(Math.min(remainingNeeded, desiredDivert).toFixed(4))
  const netInsight = Number(Math.max(0, safeRaw - divertedInsight).toFixed(4))
  progressionSlice.bodyChapters.quanTheProgress = Number(
    (progressionSlice.bodyChapters.quanTheProgress + divertedInsight).toFixed(4),
  )

  let completedNow = false
  if (progressionSlice.bodyChapters.quanTheProgress >= QUAN_THE_REQUIRED_INSIGHT) {
    completedNow = true
    if (!progressionSlice.completedHiddenBodyRealms.includes('innate')) {
      progressionSlice.completedHiddenBodyRealms.push('innate')
    }
    progressionSlice.bodyChapters.quanTheEnabled = false
  }

  return { divertedInsight, netInsight, completedNow }
}
