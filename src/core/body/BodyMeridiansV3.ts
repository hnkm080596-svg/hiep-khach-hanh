// 5-Chapter Linear Body Progression: Toi Cot (0..24), 8 Meridians x 4 Direct Integer Ranks,
// Cuu Chuyen (0..36), Ngu Khi Quy Tang (5 Organs x 4 Ranks + 4 Resonances), and Bat Hoai Kim Cang (0..9).

import { z } from 'zod'
import type { StatContribution } from '../kernel/GameModule'
import {
  createZeroPianxiang,
  pianxiangIdSchema,
  type PianxiangId,
  type PianxiangRecord,
} from '../pianxiang/pianxiang'
import {
  BODY_RANK_REWARD_SCALES,
  CUU_CHUYEN_STEP_COSTS_36,
  getCuuChuyenStepDelta,
  getKimCangStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  KIM_CANG_STEP_COSTS_9,
  MAX_CUU_CHUYEN_STEPS,
  MAX_KIM_CANG_LEVEL,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  MERIDIAN_RANK_COSTS,
  mergeBodyStatDeltas,
  ORGAN_IDS,
  ORGAN_RANK_COST_BY_RANK,
  ORGAN_RESONANCE_MILESTONES,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  type BodyStatDelta,
  type MeridianId,
  type OrganId,
} from './BodyChaptersV3Tables'

export {
  BODY_RANK_REWARD_SCALES,
  getCuuChuyenStepDelta,
  getKimCangStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  MAX_CUU_CHUYEN_STEPS,
  MAX_KIM_CANG_LEVEL,
  MAX_MERIDIAN_RANK,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  ORGAN_IDS,
  ORGAN_RESONANCE_MILESTONES,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  type BodyStatDelta,
  type MeridianId,
  type OrganId,
}

export function createZeroMeridianRecord(): Record<MeridianId, number> {
  return {
    nham: 0,
    doi: 0,
    am_kieu: 0,
    am_duy: 0,
    duong_duy: 0,
    duong_kieu: 0,
    xung: 0,
    doc: 0,
  }
}

function createZeroOrganRecord(): Record<OrganId, number> {
  return { can: 0, tam: 0, ty: 0, phe: 0, than: 0 }
}

export const bodyChaptersV3StateSchema = z
  .object({
    toiCotLevel: z.number().int().min(0).max(66),
    meridianRanks: z.record(z.enum(MERIDIAN_IDS), z.number().int().min(0).max(6)),
    meridianSubNodes: z.record(z.enum(MERIDIAN_IDS), z.number().int().min(0).max(10)).optional(),
    meridianPianxiangAlloc: z.record(z.enum(MERIDIAN_IDS), pianxiangIdSchema),
    cuuChuyenStep: z.number().int().min(0).max(36),
    nguTangStep: z.number().int().min(0).max(20),
    organRanks: z.record(z.enum(ORGAN_IDS), z.number().int().min(0).max(4)).optional(),
    kimCangLevel: z.number().int().min(0).max(9),
    quanTheRate: z.union([z.literal(0), z.literal(0.3), z.literal(0.4), z.literal(0.5)]).optional().default(0),
    bodyExpPool: z.number().finite().min(0),
  })
  .strict()

export type BodyChaptersV3State = z.infer<typeof bodyChaptersV3StateSchema>

export function createInitialBodyChaptersV3State(): BodyChaptersV3State {
  return {
    toiCotLevel: 0,
    meridianRanks: createZeroMeridianRecord(),
    meridianSubNodes: createZeroMeridianRecord(),
    meridianPianxiangAlloc: {
      nham: 'yin',
      doi: 'rou',
      am_kieu: 'rou',
      am_duy: 'yin',
      duong_duy: 'yang',
      duong_kieu: 'gang',
      xung: 'gang',
      doc: 'yang',
    },
    cuuChuyenStep: 0,
    nguTangStep: 0,
    organRanks: createZeroOrganRecord(),
    kimCangLevel: 0,
    quanTheRate: 0,
    bodyExpPool: 0,
  }
}

export function resolveOrganRanks(state: BodyChaptersV3State): Record<OrganId, number> {
  const base = createZeroOrganRecord()
  if (state.organRanks) {
    for (const id of ORGAN_IDS) {
      const v = state.organRanks[id]
      base[id] = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(MAX_ORGAN_RANK, Math.trunc(v))) : 0
    }
    return base
  }
  // Backward-compatible migration from legacy flat nguTangStep -> balanced 5 organs.
  const total = Math.max(0, Math.min(20, Math.trunc(state.nguTangStep)))
  for (let i = 0; i < total; i += 1) {
    const id = ORGAN_IDS[i % ORGAN_IDS.length]!
    base[id] = Math.min(MAX_ORGAN_RANK, base[id] + 1)
  }
  return base
}

export function normalizeBodyChaptersV3State(state: BodyChaptersV3State): BodyChaptersV3State {
  const clampedToiCot = Number.isFinite(state.toiCotLevel)
    ? Math.max(0, Math.min(MAX_TOI_COT_LEVEL, Math.trunc(state.toiCotLevel)))
    : 0
  const clampedMeridians = createZeroMeridianRecord()
  for (const id of MERIDIAN_IDS) {
    const raw = state.meridianRanks?.[id]
    clampedMeridians[id] = typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.trunc(raw)))
      : 0
  }
  const clampedCuuChuyen = Number.isFinite(state.cuuChuyenStep)
    ? Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, Math.trunc(state.cuuChuyenStep)))
    : 0
  const organs = resolveOrganRanks(state)
  const organSum = ORGAN_IDS.reduce((sum, id) => sum + organs[id], 0)
  const clampedKimCang = Number.isFinite(state.kimCangLevel)
    ? Math.max(0, Math.min(MAX_KIM_CANG_LEVEL, Math.trunc(state.kimCangLevel)))
    : 0
  return {
    ...state,
    toiCotLevel: clampedToiCot,
    meridianRanks: clampedMeridians,
    meridianSubNodes: createZeroMeridianRecord(),
    cuuChuyenStep: clampedCuuChuyen,
    organRanks: organs,
    nguTangStep: organSum,
    kimCangLevel: clampedKimCang,
    quanTheRate: 0,
    bodyExpPool: Number.isFinite(state.bodyExpPool) && state.bodyExpPool > 0 ? state.bodyExpPool : 0,
  }
}

export function getActiveSequentialMeridian(
  state: BodyChaptersV3State,
): { readonly meridianId: MeridianId; readonly targetRank: number } | null {
  for (let rank = 1; rank <= MAX_MERIDIAN_RANK; rank += 1) {
    for (const id of MERIDIAN_IDS) {
      if ((state.meridianRanks[id] ?? 0) < rank) {
        return { meridianId: id, targetRank: rank }
      }
    }
  }
  return null
}

const MIN_TOI_COT_FOR_MERIDIANS = 6
const MIN_CUU_CHUYEN_FOR_ORGANS = 9
const MIN_ORGAN_RANK_FOR_KIM_CANG = 3

export interface BodyChapterLockInfo {
  readonly unlocked: boolean
  readonly unlockedMaxRank: number
  readonly currentRank: number
  readonly realmMaxRank: number
  readonly cappedForRealm: boolean
  readonly nextTargetRank: number | null
  readonly nextLockReason: string | null
  readonly progress: number
  readonly required: number
}

export interface BodyChaptersLockSummary {
  readonly realmMaxRank: number
  readonly toi_cot: BodyChapterLockInfo
  readonly meridian: BodyChapterLockInfo
  readonly cuu_chuyen: BodyChapterLockInfo
  readonly ngu_tang: BodyChapterLockInfo
  readonly kim_cang: BodyChapterLockInfo
}

function checkDirectMeridianPrereq(
  state: BodyChaptersV3State,
  meridianId: MeridianId,
): { readonly ok: boolean; readonly reason?: string; readonly nextRank: number } {
  const currentRank = state.meridianRanks[meridianId] ?? 0
  if (currentRank >= MAX_MERIDIAN_RANK) {
    return { ok: false, reason: 'chapter_capped_or_invalid', nextRank: currentRank }
  }
  if (state.toiCotLevel < MIN_TOI_COT_FOR_MERIDIANS) {
    return { ok: false, reason: 'meridians_locked_require_toi_cot', nextRank: currentRank }
  }
  return { ok: true, nextRank: currentRank + 1 }
}

export function checkCuuChuyenPrereq(
  state: BodyChaptersV3State,
): { readonly ok: boolean; readonly reason?: string; readonly nextStep?: number; readonly targetRank?: number } {
  if (state.cuuChuyenStep >= MAX_CUU_CHUYEN_STEPS) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  const allMeridiansOpened = MERIDIAN_IDS.every((id) => (state.meridianRanks?.[id] ?? 0) >= 1)
  if (!allMeridiansOpened) {
    return { ok: false, reason: 'cuu_chuyen_locked_require_meridians', nextStep: state.cuuChuyenStep + 1, targetRank: 1 }
  }
  const nextStep = state.cuuChuyenStep + 1
  const targetRank = Math.floor(state.cuuChuyenStep / 9) + 1
  return { ok: true, nextStep, targetRank }
}

export function checkKimCangPrereq(
  state: BodyChaptersV3State,
): { readonly ok: boolean; readonly reason?: string; readonly nextStep?: number } {
  if (state.kimCangLevel >= MAX_KIM_CANG_LEVEL) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  const organs = resolveOrganRanks(state)
  if (!ORGAN_IDS.every((id) => organs[id] >= MIN_ORGAN_RANK_FOR_KIM_CANG)) {
    return { ok: false, reason: 'kim_cang_locked_require_ngu_tang' }
  }
  return { ok: true, nextStep: state.kimCangLevel + 1 }
}

export function upgradeMeridianRank(input: {
  readonly state: BodyChaptersV3State
  readonly meridianId: MeridianId
  readonly currentLayer?: number
}): { readonly ok: boolean; readonly reason?: string; readonly newRank?: number } {
  const check = checkDirectMeridianPrereq(input.state, input.meridianId)
  if (!check.ok) return { ok: false, reason: check.reason }
  if (!input.state.meridianSubNodes) {
    input.state.meridianSubNodes = createZeroMeridianRecord()
  }
  input.state.meridianSubNodes[input.meridianId] = 0
  input.state.meridianRanks[input.meridianId] = check.nextRank
  return { ok: true, newRank: check.nextRank }
}

export function upgradeOrganRank(input: {
  readonly state: BodyChaptersV3State
  readonly organId: OrganId
}): { readonly ok: boolean; readonly reason?: string; readonly newRank?: number } {
  const organs = resolveOrganRanks(input.state)
  const current = organs[input.organId] ?? 0
  if (current >= MAX_ORGAN_RANK) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  if (input.state.cuuChuyenStep < MIN_CUU_CHUYEN_FOR_ORGANS) {
    return { ok: false, reason: 'ngu_tang_locked_require_cuu_chuyen' }
  }
  const targetRank = current + 1
  organs[input.organId] = targetRank
  input.state.organRanks = organs
  input.state.nguTangStep = ORGAN_IDS.reduce((sum, id) => sum + organs[id], 0)
  return { ok: true, newRank: targetRank }
}

function buildMeridianLockInfo(state: BodyChaptersV3State): BodyChapterLockInfo {
  const unlocked = state.toiCotLevel >= MIN_TOI_COT_FOR_MERIDIANS
  const currentRank = Math.min(...MERIDIAN_IDS.map((id) => state.meridianRanks[id] ?? 0))
  const capped = MERIDIAN_IDS.every((id) => (state.meridianRanks[id] ?? 0) >= MAX_MERIDIAN_RANK)
  return {
    unlocked,
    unlockedMaxRank: unlocked ? MAX_MERIDIAN_RANK : 0,
    currentRank,
    realmMaxRank: MAX_MERIDIAN_RANK,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : unlocked ? Math.min(MAX_MERIDIAN_RANK, currentRank + 1) : 1,
    nextLockReason: unlocked ? null : 'meridians_locked_require_toi_cot',
    progress: Math.min(state.toiCotLevel, MIN_TOI_COT_FOR_MERIDIANS),
    required: MIN_TOI_COT_FOR_MERIDIANS,
  }
}

function buildCuuChuyenLockInfo(state: BodyChaptersV3State): BodyChapterLockInfo {
  const readyCount = MERIDIAN_IDS.filter((id) => (state.meridianRanks[id] ?? 0) >= 1).length
  const unlocked = readyCount >= MERIDIAN_IDS.length
  const currentRank = Math.floor(state.cuuChuyenStep / 9)
  const capped = state.cuuChuyenStep >= MAX_CUU_CHUYEN_STEPS
  return {
    unlocked,
    unlockedMaxRank: unlocked ? MAX_MERIDIAN_RANK : 0,
    currentRank,
    realmMaxRank: MAX_MERIDIAN_RANK,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : unlocked ? Math.min(MAX_MERIDIAN_RANK, currentRank + 1) : 1,
    nextLockReason: unlocked ? null : 'cuu_chuyen_locked_require_meridians',
    progress: readyCount,
    required: MERIDIAN_IDS.length,
  }
}

function buildNguTangLockInfo(state: BodyChaptersV3State): BodyChapterLockInfo {
  const organs = resolveOrganRanks(state)
  const minOrganRank = Math.min(...ORGAN_IDS.map((id) => organs[id]))
  const unlocked = state.cuuChuyenStep >= MIN_CUU_CHUYEN_FOR_ORGANS
  const capped = ORGAN_IDS.every((id) => organs[id] >= MAX_ORGAN_RANK)
  return {
    unlocked,
    unlockedMaxRank: unlocked ? MAX_ORGAN_RANK : 0,
    currentRank: minOrganRank,
    realmMaxRank: MAX_ORGAN_RANK,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : unlocked ? Math.min(MAX_ORGAN_RANK, minOrganRank + 1) : 1,
    nextLockReason: unlocked ? null : 'ngu_tang_locked_require_cuu_chuyen',
    progress: Math.min(state.cuuChuyenStep, MIN_CUU_CHUYEN_FOR_ORGANS),
    required: MIN_CUU_CHUYEN_FOR_ORGANS,
  }
}

function buildKimCangLockInfo(state: BodyChaptersV3State): BodyChapterLockInfo {
  const organs = resolveOrganRanks(state)
  const readyOrgans = ORGAN_IDS.filter((id) => organs[id] >= MIN_ORGAN_RANK_FOR_KIM_CANG).length
  const allReady = readyOrgans >= ORGAN_IDS.length
  const capped = state.kimCangLevel >= MAX_KIM_CANG_LEVEL
  const currentRank = state.kimCangLevel >= 5 ? 4 : state.kimCangLevel >= 1 ? 3 : 0
  return {
    unlocked: allReady,
    unlockedMaxRank: allReady ? MAX_MERIDIAN_RANK : 0,
    currentRank,
    realmMaxRank: MAX_MERIDIAN_RANK,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : state.kimCangLevel >= 4 ? 4 : 3,
    nextLockReason: allReady ? null : 'kim_cang_locked_require_ngu_tang',
    progress: readyOrgans,
    required: ORGAN_IDS.length,
  }
}

export function evaluateBodyChapterLocks(state: BodyChaptersV3State): BodyChaptersLockSummary {
  const toiCotCapped = state.toiCotLevel >= MAX_TOI_COT_LEVEL
  return {
    realmMaxRank: MAX_MERIDIAN_RANK,
    toi_cot: {
      unlocked: true,
      unlockedMaxRank: MAX_MERIDIAN_RANK,
      currentRank: Math.floor(state.toiCotLevel / 6),
      realmMaxRank: MAX_MERIDIAN_RANK,
      cappedForRealm: toiCotCapped,
      nextTargetRank: toiCotCapped ? null : Math.floor(state.toiCotLevel / 6) + 1,
      nextLockReason: null,
      progress: state.toiCotLevel,
      required: MAX_TOI_COT_LEVEL,
    },
    meridian: buildMeridianLockInfo(state),
    cuu_chuyen: buildCuuChuyenLockInfo(state),
    ngu_tang: buildNguTangLockInfo(state),
    kim_cang: buildKimCangLockInfo(state),
  }
}

// Free out-of-combat Dieu Khi allocation (+rank points per completed Dai Mach -> +8..+32 total).
export function allocateMeridianPianxiang(input: {
  readonly state: BodyChaptersV3State
  readonly meridianId: MeridianId
  readonly pianxiang: PianxiangId
  readonly inCombat?: boolean
}): { readonly ok: boolean; readonly reason?: string } {
  if (input.inCombat) return { ok: false, reason: 'cannot_reallocate_in_combat' }
  if ((input.state.meridianRanks[input.meridianId] ?? 0) <= 0) {
    return { ok: false, reason: 'meridian_not_unlocked' }
  }
  input.state.meridianPianxiangAlloc[input.meridianId] = input.pianxiang
  return { ok: true }
}

export function computeMeridianPianxiangTotals(state: BodyChaptersV3State): PianxiangRecord {
  const totals = createZeroPianxiang()
  for (const id of MERIDIAN_IDS) {
    const rank = state.meridianRanks[id] ?? 0
    if (rank <= 0) continue
    const target = state.meridianPianxiangAlloc[id] ?? 'yang'
    totals[target] += rank
  }
  return totals
}

export function computeBodyCombatExpCost(insightCost: number): number {
  const safe = Number.isFinite(insightCost) ? Math.max(0, Math.floor(insightCost)) : 0
  if (safe <= 0) return 0
  return Math.max(5, Math.round(safe * 0.15))
}

export function computeMeridianUpgradeCost(nextRank: number): number {
  const rank = Math.max(1, Math.min(MAX_MERIDIAN_RANK, Math.trunc(nextRank)))
  return MERIDIAN_RANK_COSTS[rank] ?? 7000
}

export function computeOrganUpgradeCost(nextRank: number): number {
  const rank = Math.max(1, Math.min(MAX_ORGAN_RANK, Math.trunc(nextRank)))
  return ORGAN_RANK_COST_BY_RANK[rank] ?? 4000
}

export function computeBodyChapterStepCost(
  chapter: 'toi_cot' | 'cuu_chuyen' | 'ngu_tang' | 'kim_cang',
  nextStep: number,
): number {
  const step = Math.max(1, Math.trunc(nextStep))
  if (chapter === 'toi_cot') {
    return TOI_COT_STEPS_24[Math.min(TOI_COT_STEPS_24.length - 1, step - 1)]?.cost ?? 8400
  }
  if (chapter === 'cuu_chuyen') {
    return CUU_CHUYEN_STEP_COSTS_36[Math.min(CUU_CHUYEN_STEP_COSTS_36.length - 1, step - 1)] ?? 3600
  }
  if (chapter === 'ngu_tang') {
    const rank = Math.min(4, Math.floor((step - 1) / ORGAN_IDS.length) + 1)
    return computeOrganUpgradeCost(rank)
  }
  return KIM_CANG_STEP_COSTS_9[Math.min(KIM_CANG_STEP_COSTS_9.length - 1, step - 1)] ?? 2400
}

export function computeOrganResonanceTier(state: BodyChaptersV3State): number {
  const organs = resolveOrganRanks(state)
  return Math.min(4, Math.min(...ORGAN_IDS.map((id) => organs[id])))
}

export function sumToiCotDeltas(steps: number): BodyStatDelta {
  const count = Math.max(0, Math.min(TOI_COT_STEPS_24.length, Math.trunc(steps)))
  const list: BodyStatDelta[] = []
  for (let i = 0; i < count; i += 1) {
    list.push(TOI_COT_STEPS_24[i]!)
  }
  return mergeBodyStatDeltas(list)
}

export function sumSingleMeridianDeltas(meridianId: MeridianId, rank: number): BodyStatDelta {
  const clamped = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.trunc(rank)))
  const list: BodyStatDelta[] = []
  for (let r = 1; r <= clamped; r += 1) {
    list.push(getMeridianRankDelta(meridianId, r))
  }
  return mergeBodyStatDeltas(list)
}

export function sumAllMeridianDeltas(state: BodyChaptersV3State): BodyStatDelta {
  const list: BodyStatDelta[] = []
  for (const id of MERIDIAN_IDS) {
    const rank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.trunc(state.meridianRanks[id] ?? 0)))
    for (let r = 1; r <= rank; r += 1) {
      list.push(getMeridianRankDelta(id, r))
    }
  }
  return mergeBodyStatDeltas(list)
}

export function sumCuuChuyenDeltas(stepCount: number): BodyStatDelta {
  const clamped = Math.max(0, Math.min(MAX_CUU_CHUYEN_STEPS, Math.trunc(stepCount)))
  const list: BodyStatDelta[] = []
  for (let s = 1; s <= clamped; s += 1) {
    list.push(getCuuChuyenStepDelta(s))
  }
  return mergeBodyStatDeltas(list)
}

export function sumSingleOrganDeltas(organId: OrganId, rank: number): BodyStatDelta {
  const clamped = Math.max(0, Math.min(MAX_ORGAN_RANK, Math.trunc(rank)))
  const list: BodyStatDelta[] = []
  for (let r = 1; r <= clamped; r += 1) {
    list.push(getOrganRankDelta(organId, r))
  }
  return mergeBodyStatDeltas(list)
}

export function sumKimCangDeltas(stepCount: number): BodyStatDelta {
  const clamped = Math.max(0, Math.min(MAX_KIM_CANG_LEVEL, Math.trunc(stepCount)))
  const list: BodyStatDelta[] = []
  for (let s = 1; s <= clamped; s += 1) {
    list.push(getKimCangStepDelta(s))
  }
  return mergeBodyStatDeltas(list)
}

function collectAffordableBodyStepCosts(state: BodyChaptersV3State): number[] {
  const costs: number[] = []
  const toiCot = Math.max(0, state.toiCotLevel)
  if (toiCot < MAX_TOI_COT_LEVEL) {
    costs.push(computeBodyChapterStepCost('toi_cot', toiCot + 1))
  }
  if (toiCot >= MIN_TOI_COT_FOR_MERIDIANS) {
    for (const id of MERIDIAN_IDS) {
      const r = Math.max(0, state.meridianRanks?.[id] ?? 0)
      if (r < MAX_MERIDIAN_RANK) costs.push(computeMeridianUpgradeCost(r + 1))
    }
  }
  if (checkCuuChuyenPrereq(state).ok) {
    costs.push(computeBodyChapterStepCost('cuu_chuyen', Math.max(0, state.cuuChuyenStep) + 1))
  }
  if (state.cuuChuyenStep >= MIN_CUU_CHUYEN_FOR_ORGANS) {
    const organs = resolveOrganRanks(state)
    for (const id of ORGAN_IDS) {
      const r = Math.max(0, organs[id] ?? 0)
      if (r < MAX_ORGAN_RANK) costs.push(computeOrganUpgradeCost(r + 1))
    }
  }
  if (checkKimCangPrereq(state).ok) {
    costs.push(computeBodyChapterStepCost('kim_cang', Math.max(0, state.kimCangLevel) + 1))
  }
  return costs
}

export function canAdvanceAnyBodyChapter(
  state: BodyChaptersV3State,
  insightCurrent: number,
  combatExp: number,
): boolean {
  const availInsight = Math.max(0, insightCurrent) + Math.max(0, state.bodyExpPool)
  const availCombat = Math.max(0, combatExp)
  for (const insightCost of collectAffordableBodyStepCosts(state)) {
    const expCost = computeBodyCombatExpCost(insightCost)
    if (availInsight >= insightCost && availCombat >= expCost) return true
  }
  return false
}

export function buildBodyLayer1Contribution(state: BodyChaptersV3State): StatContribution {
  const organs = resolveOrganRanks(state)
  const minOrganRank = Math.min(...ORGAN_IDS.map((id) => organs[id]))
  const deltas: BodyStatDelta[] = [
    sumToiCotDeltas(state.toiCotLevel),
    sumAllMeridianDeltas(state),
    sumCuuChuyenDeltas(state.cuuChuyenStep),
    ...ORGAN_IDS.map((id) => sumSingleOrganDeltas(id, organs[id])),
    ...ORGAN_RESONANCE_MILESTONES.filter((m) => minOrganRank >= m.requiredMinRank),
    sumKimCangDeltas(state.kimCangLevel),
  ]
  const merged = mergeBodyStatDeltas(deltas)
  return {
    sourceId: 'body_chapters_v3',
    layer: 1,
    flatStats: merged.flatStats ?? {},
    pctStats: merged.pctStats ?? {},
    pianXiang: computeMeridianPianxiangTotals(state),
  }
}
