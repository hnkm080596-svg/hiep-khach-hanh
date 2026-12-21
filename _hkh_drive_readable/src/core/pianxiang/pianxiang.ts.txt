// Canonical 5 Internal Natures (Pianxiang) 1:1 from XiaYiZhanJiangHu1 (v3.1.1).
// Replaces legacy Wu Xing completely: yin, rou, yang, gang, du.
// Provides the 5x5 cross-matrix, GetMainPianxiang() (Decision 2A), and one-way counters.

import { z } from 'zod'

export const PIANXIANG_IDS = ['yin', 'rou', 'yang', 'gang', 'du'] as const
export type PianxiangId = (typeof PIANXIANG_IDS)[number]

export type PianxiangRecord = Record<PianxiangId, number>
export type ReadonlyPianxiangRecord = Readonly<Record<PianxiangId, number>>

export const pianxiangIdSchema = z.enum(PIANXIANG_IDS)

export function createZeroPianxiang(): PianxiangRecord {
  return { yin: 0, rou: 0, yang: 0, gang: 0, du: 0 }
}

export function createPianxiangRecord(partial?: Partial<ReadonlyPianxiangRecord>): PianxiangRecord {
  return {
    yin: sanitizeNonNeg(partial?.yin),
    rou: sanitizeNonNeg(partial?.rou),
    yang: sanitizeNonNeg(partial?.yang),
    gang: sanitizeNonNeg(partial?.gang),
    du: sanitizeNonNeg(partial?.du),
  }
}

export function addPianxiang(
  base: ReadonlyPianxiangRecord,
  delta: Partial<ReadonlyPianxiangRecord>,
  scale = 1,
): PianxiangRecord {
  const safeScale = Number.isFinite(scale) ? scale : 0
  return {
    yin: sanitizeNonNeg(base.yin + (delta.yin ?? 0) * safeScale),
    rou: sanitizeNonNeg(base.rou + (delta.rou ?? 0) * safeScale),
    yang: sanitizeNonNeg(base.yang + (delta.yang ?? 0) * safeScale),
    gang: sanitizeNonNeg(base.gang + (delta.gang ?? 0) * safeScale),
    du: sanitizeNonNeg(base.du + (delta.du ?? 0) * safeScale),
  }
}

export function sumPianxiang(record: ReadonlyPianxiangRecord): number {
  return record.yin + record.rou + record.yang + record.gang + record.du
}

// Cross-matrix alpha[unitNature][skillNature] (Ch. #10 Sec 3.1).
// Same nature = +1.00; opposing polarity = negative; cross-support = positive; du supports all (+0.42).
export const PIANXIANG_CROSS_MATRIX: Readonly<Record<PianxiangId, Readonly<Record<PianxiangId, number>>>> = {
  yin: { yin: 1.0, rou: 0.38, yang: -0.38, gang: 0.38, du: 0.38 },
  rou: { yin: 0.41, rou: 1.0, yang: 0.41, gang: -0.41, du: 0.41 },
  yang: { yin: -0.39, rou: 0.39, yang: 1.0, gang: 0.39, du: 0.39 },
  gang: { yin: 0.4, rou: -0.4, yang: 0.4, gang: 1.0, du: 0.4 },
  du: { yin: 0.42, rou: 0.42, yang: 0.42, gang: 0.42, du: 1.0 },
}

// Decision 2A: Anchor off-nature x0.67 penalty on GetMainPianxiang().
// Picks highest total among 5 natures; ties prefer mainScrollPrimaryPianxiang; returns null if all 5 are 0.
export function getMainPianxiang(
  totals: ReadonlyPianxiangRecord,
  mainScrollPrimaryPianxiang: PianxiangId | null = null,
): PianxiangId | null {
  let maxValue = 0
  for (const id of PIANXIANG_IDS) {
    const val = sanitizeNonNeg(totals[id])
    if (val > maxValue) maxValue = val
  }
  if (maxValue <= 0) return null

  const epsilon = 1e-6
  if (
    mainScrollPrimaryPianxiang !== null &&
    Math.abs(sanitizeNonNeg(totals[mainScrollPrimaryPianxiang]) - maxValue) <= epsilon
  ) {
    return mainScrollPrimaryPianxiang
  }

  for (const id of PIANXIANG_IDS) {
    if (Math.abs(sanitizeNonNeg(totals[id]) - maxValue) <= epsilon) {
      return id
    }
  }
  return null
}

// One-way counter check: Rou > Gang, Yang > Yin (Ch. #10 Step 6).
function isOneWayCounter(attackerNature: PianxiangId, defenderMainNature: PianxiangId | null): boolean {
  if (defenderMainNature === null) return false
  return (
    (attackerNature === 'rou' && defenderMainNature === 'gang') ||
    (attackerNature === 'yang' && defenderMainNature === 'yin')
  )
}

// Smooth stretched counter multiplier (1.00 .. 1.45) scaled by NeiLi (60->1.135, 120->1.226, 200->1.332, 300->1.450).
export function computeOneWayCounterMultiplier(
  attackerNature: PianxiangId,
  defenderMainNature: PianxiangId | null,
  attackerNeiLi: number,
): number {
  if (!isOneWayCounter(attackerNature, defenderMainNature)) return 1.0
  const safeNeiLi = sanitizeNonNeg(attackerNeiLi)
  if (safeNeiLi <= 0) return 1.0
  const bonus = Math.min(0.45, Math.max(0, 0.45 * Math.pow(safeNeiLi / 300, 0.75)))
  return 1.0 + bonus
}

function sanitizeNonNeg(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}
