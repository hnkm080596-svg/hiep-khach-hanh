// 5-Chapter Sequential Body Progression (v3.6):
// Ch.1 Ren Than (0..24), Ch.2 Ky Kinh Bat Mach (32 = 4x8 + 4 Dai Chu Thien resonances, zero Pianxiang),
// Ch.3 Cuu Chuyen (0..36), Ch.4 Ngu Khi Quy Tang (45 = 9x5 Tam->Can->Ty->Phe->Than + 4 resonances at 1/3/6/9),
// and Ch.5 Hon Nguyen Cuu Trung (0..54 across 9 word rings 2..10).

import { z } from 'zod'
import type { StatContribution } from '../kernel/GameModule'
import { pianxiangIdSchema } from '../pianxiang/pianxiang'
import {
  BODY_RANK_REWARD_SCALES,
  countCompletedHonNguyenRings,
  CUU_CHUYEN_STEP_COSTS_36,
  getCuuChuyenStepDelta,
  getHonNguyenStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  HON_NGUYEN_RING_SPECS,
  HON_NGUYEN_STEP_COSTS_54,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_RANK,
  MAX_MERIDIAN_STEPS,
  MAX_NGU_TANG_STEPS,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  MERIDIAN_RANK_COSTS,
  MERIDIAN_RESONANCE_MILESTONES,
  mergeBodyStatDeltas,
  ORGAN_IDS,
  ORGAN_RANK_COST_BY_RANK,
  ORGAN_RESONANCE_MILESTONES,
  resolveHonNguyenStepMeta,
  TOI_COT_STAGE_IDS,
  TOI_COT_STEPS_24,
  type BodyStatDelta,
  type MeridianId,
  type OrganId,
} from './BodyChaptersV3Tables'

export {
  BODY_RANK_REWARD_SCALES,
  countCompletedHonNguyenRings,
  getCuuChuyenStepDelta,
  getHonNguyenStepDelta,
  getMeridianRankDelta,
  getOrganRankDelta,
  HON_NGUYEN_RING_SPECS,
  MAX_CUU_CHUYEN_STEPS,
  MAX_HON_NGUYEN_STEPS,
  MAX_MERIDIAN_RANK,
  MAX_MERIDIAN_STEPS,
  MAX_NGU_TANG_STEPS,
  MAX_ORGAN_RANK,
  MAX_TOI_COT_LEVEL,
  MERIDIAN_IDS,
  MERIDIAN_RESONANCE_MILESTONES,
  ORGAN_IDS,
  ORGAN_RESONANCE_MILESTONES,
  resolveHonNguyenStepMeta,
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
  return { tam: 0, can: 0, ty: 0, phe: 0, than: 0 }
}

// Backward-compatible schema accepting legacy saves (meridianPianxiangAlloc, meridianSubNodes,
// organRanks 0..4 -> 0..9, nguTangStep 0..20 -> 0..45, kimCangLevel 0..9 -> 0..54).
export const bodyChaptersV3StateSchema = z
  .object({
    toiCotLevel: z.number().int().min(0).max(66),
    meridianRanks: z.record(z.enum(MERIDIAN_IDS), z.number().int().min(0).max(6)),
    meridianSubNodes: z.record(z.enum(MERIDIAN_IDS), z.number().int().min(0).max(10)).optional(),
    meridianPianxiangAlloc: z.record(z.enum(MERIDIAN_IDS), pianxiangIdSchema).optional(),
    cuuChuyenStep: z.number().int().min(0).max(36),
    nguTangStep: z.number().int().min(0).max(45),
    organRanks: z.record(z.enum(ORGAN_IDS), z.number().int().min(0).max(9)).optional(),
    kimCangLevel: z.number().int().min(0).max(54),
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
  const total = Math.max(0, Math.min(MAX_NGU_TANG_STEPS, Math.trunc(state.nguTangStep)))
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
  const clampedHonNguyen = Number.isFinite(state.kimCangLevel)
    ? Math.max(0, Math.min(MAX_HON_NGUYEN_STEPS, Math.trunc(state.kimCangLevel)))
    : 0
  return {
    ...state,
    toiCotLevel: clampedToiCot,
    meridianRanks: clampedMeridians,
    meridianSubNodes: createZeroMeridianRecord(),
    cuuChuyenStep: clampedCuuChuyen,
    organRanks: organs,
    nguTangStep: organSum,
    kimCangLevel: clampedHonNguyen,
    quanTheRate: 0,
    bodyExpPool: Number.isFinite(state.bodyExpPool) && state.bodyExpPool > 0 ? state.bodyExpPool : 0,
  }
}

export function countMeridianSteps(state: BodyChaptersV3State): number {
  return MERIDIAN_IDS.reduce(
    (sum, id) => sum + Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.trunc(state.meridianRanks?.[id] ?? 0))),
    0,
  )
}

export function countOrganSteps(state: BodyChaptersV3State): number {
  const organs = resolveOrganRanks(state)
  return ORGAN_IDS.reduce((sum, id) => sum + organs[id], 0)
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

export function getActiveSequentialOrgan(
  state: BodyChaptersV3State,
): { readonly organId: OrganId; readonly targetRank: number } | null {
  const organs = resolveOrganRanks(state)
  for (let rank = 1; rank <= MAX_ORGAN_RANK; rank += 1) {
    for (const id of ORGAN_IDS) {
      if ((organs[id] ?? 0) < rank) {
        return { organId: id, targetRank: rank }
      }
    }
  }
  return null
}

// Strict 100% completion chain: 24/24 -> 32/32 -> 36/36 -> 45/45 -> 54/54.
const MIN_TOI_COT_FOR_MERIDIANS = MAX_TOI_COT_LEVEL
const MIN_MERIDIAN_RANK_FOR_CUU_CHUYEN = MAX_MERIDIAN_RANK
const MIN_CUU_CHUYEN_FOR_ORGANS = MAX_CUU_CHUYEN_STEPS
const MIN_ORGAN_RANK_FOR_HON_NGUYEN = MAX_ORGAN_RANK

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

function checkSequentialMeridianPrereq(
  state: BodyChaptersV3State,
  requestedMeridianId?: MeridianId,
): { readonly ok: boolean; readonly reason?: string; readonly meridianId?: MeridianId; readonly nextRank: number } {
  if (state.toiCotLevel < MIN_TOI_COT_FOR_MERIDIANS) {
    return { ok: false, reason: 'meridians_locked_require_toi_cot', nextRank: 0 }
  }
  const active = getActiveSequentialMeridian(state)
  if (!active) {
    return { ok: false, reason: 'chapter_capped_or_invalid', nextRank: MAX_MERIDIAN_RANK }
  }
  if (requestedMeridianId && requestedMeridianId !== active.meridianId) {
    return { ok: false, reason: 'meridian_out_of_order', meridianId: active.meridianId, nextRank: active.targetRank }
  }
  return { ok: true, meridianId: active.meridianId, nextRank: active.targetRank }
}

export function checkCuuChuyenPrereq(
  state: BodyChaptersV3State,
): { readonly ok: boolean; readonly reason?: string; readonly nextStep?: number; readonly targetRank?: number } {
  if (state.cuuChuyenStep >= MAX_CUU_CHUYEN_STEPS) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  const allMeridiansMaxed = MERIDIAN_IDS.every((id) => (state.meridianRanks?.[id] ?? 0) >= MIN_MERIDIAN_RANK_FOR_CUU_CHUYEN)
  if (!allMeridiansMaxed) {
    return { ok: false, reason: 'cuu_chuyen_locked_require_meridians', nextStep: state.cuuChuyenStep + 1, targetRank: 1 }
  }
  const nextStep = state.cuuChuyenStep + 1
  const targetRank = Math.floor(state.cuuChuyenStep / 9) + 1
  return { ok: true, nextStep, targetRank }
}

export function checkKimCangPrereq(
  state: BodyChaptersV3State,
): { readonly ok: boolean; readonly reason?: string; readonly nextStep?: number } {
  if (state.kimCangLevel >= MAX_HON_NGUYEN_STEPS) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  const organs = resolveOrganRanks(state)
  if (!ORGAN_IDS.every((id) => organs[id] >= MIN_ORGAN_RANK_FOR_HON_NGUYEN)) {
    return { ok: false, reason: 'kim_cang_locked_require_ngu_tang' }
  }
  return { ok: true, nextStep: state.kimCangLevel + 1 }
}

export function upgradeMeridianRank(input: {
  readonly state: BodyChaptersV3State
  readonly meridianId?: MeridianId
  readonly currentLayer?: number
}): { readonly ok: boolean; readonly reason?: string; readonly meridianId?: MeridianId; readonly newRank?: number } {
  const check = checkSequentialMeridianPrereq(input.state, input.meridianId)
  if (!check.ok || !check.meridianId) return { ok: false, reason: check.reason }
  if (!input.state.meridianSubNodes) {
    input.state.meridianSubNodes = createZeroMeridianRecord()
  }
  input.state.meridianSubNodes[check.meridianId] = 0
  input.state.meridianRanks[check.meridianId] = check.nextRank
  return { ok: true, meridianId: check.meridianId, newRank: check.nextRank }
}

export function upgradeOrganRank(input: {
  readonly state: BodyChaptersV3State
  readonly organId?: OrganId
}): { readonly ok: boolean; readonly reason?: string; readonly organId?: OrganId; readonly newRank?: number } {
  if (input.state.cuuChuyenStep < MIN_CUU_CHUYEN_FOR_ORGANS) {
    return { ok: false, reason: 'ngu_tang_locked_require_cuu_chuyen' }
  }
  const active = getActiveSequentialOrgan(input.state)
  if (!active) {
    return { ok: false, reason: 'chapter_capped_or_invalid' }
  }
  if (input.organId && input.organId !== active.organId) {
    return { ok: false, reason: 'organ_out_of_order' }
  }
  const organs = resolveOrganRanks(input.state)
  organs[active.organId] = active.targetRank
  input.state.organRanks = organs
  input.state.nguTangStep = ORGAN_IDS.reduce((sum, id) => sum + organs[id], 0)
  return { ok: true, organId: active.organId, newRank: active.targetRank }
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
  const meridianSteps = countMeridianSteps(state)
  const unlocked = MERIDIAN_IDS.every((id) => (state.meridianRanks[id] ?? 0) >= MIN_MERIDIAN_RANK_FOR_CUU_CHUYEN)
  const currentRank = Math.floor(state.cuuChuyenStep / 9)
  const capped = state.cuuChuyenStep >= MAX_CUU_CHUYEN_STEPS
  return {
    unlocked,
    unlockedMaxRank: unlocked ? 4 : 0,
    currentRank,
    realmMaxRank: 4,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : unlocked ? Math.min(4, currentRank + 1) : 1,
    nextLockReason: unlocked ? null : 'cuu_chuyen_locked_require_meridians',
    progress: Math.min(meridianSteps, MAX_MERIDIAN_STEPS),
    required: MAX_MERIDIAN_STEPS,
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

function buildHonNguyenLockInfo(state: BodyChaptersV3State): BodyChapterLockInfo {
  const organs = resolveOrganRanks(state)
  const organSteps = countOrganSteps(state)
  const allReady = ORGAN_IDS.every((id) => organs[id] >= MIN_ORGAN_RANK_FOR_HON_NGUYEN)
  const capped = state.kimCangLevel >= MAX_HON_NGUYEN_STEPS
  const currentRank = countCompletedHonNguyenRings(state.kimCangLevel)
  return {
    unlocked: allReady,
    unlockedMaxRank: allReady ? 9 : 0,
    currentRank,
    realmMaxRank: 9,
    cappedForRealm: capped,
    nextTargetRank: capped ? null : Math.min(9, currentRank + 1),
    nextLockReason: allReady ? null : 'kim_cang_locked_require_ngu_tang',
    progress: Math.min(organSteps, MAX_NGU_TANG_STEPS),
    required: MAX_NGU_TANG_STEPS,
  }
}

export function evaluateBodyChapterLocks(state: BodyChaptersV3State): BodyChaptersLockSummary {
  const toiCotCapped = state.toiCotLevel >= MAX_TOI_COT_LEVEL
  const completedStages = Math.floor(state.toiCotLevel / 4)
  return {
    realmMaxRank: MAX_MERIDIAN_RANK,
    toi_cot: {
      unlocked: true,
      unlockedMaxRank: 6,
      currentRank: completedStages,
      realmMaxRank: 6,
      cappedForRealm: toiCotCapped,
      nextTargetRank: toiCotCapped ? null : Math.min(6, completedStages + 1),
      nextLockReason: null,
      progress: state.toiCotLevel,
      required: MAX_TOI_COT_LEVEL,
    },
    meridian: buildMeridianLockInfo(state),
    cuu_chuyen: buildCuuChuyenLockInfo(state),
    ngu_tang: buildNguTangLockInfo(state),
    kim_cang: buildHonNguyenLockInfo(state),
  }
}

export function computeBodyCombatExpCost(insightCost: number): number {
  const safe = Number.isFinite(insightCost) ? Math.max(0, Math.floor(insightCost)) : 0
  if (safe <= 0) return 0
  return Math.max(5, Math.round(safe * 0.15))
}

export function computeMeridianUpgradeCost(nextRank: number): number {
  const rank = Math.max(1, Math.min(MAX_MERIDIAN_RANK, Math.trunc(nextRank)))
  return MERIDIAN_RANK_COSTS[rank] ?? 1040
}

export function computeOrganUpgradeCost(nextRank: number): number {
  const rank = Math.max(1, Math.min(MAX_ORGAN_RANK, Math.trunc(nextRank)))
  return ORGAN_RANK_COST_BY_RANK[rank] ?? 2600
}

export function computeBodyChapterStepCost(
  chapter: 'toi_cot' | 'cuu_chuyen' | 'ngu_tang' | 'kim_cang',
  nextStep: number,
): number {
  const step = Math.max(1, Math.trunc(nextStep))
  if (chapter === 'toi_cot') {
    return TOI_COT_STEPS_24[Math.min(TOI_COT_STEPS_24.length - 1, step - 1)]?.cost ?? 480
  }
  if (chapter === 'cuu_chuyen') {
    return CUU_CHUYEN_STEP_COSTS_36[Math.min(CUU_CHUYEN_STEP_COSTS_36.length - 1, step - 1)] ?? 2000
  }
  if (chapter === 'ngu_tang') {
    const rank = Math.min(MAX_ORGAN_RANK, Math.floor((step - 1) / ORGAN_IDS.length) + 1)
    return computeOrganUpgradeCost(rank)
  }
  return HON_NGUYEN_STEP_COSTS_54[Math.min(HON_NGUYEN_STEP_COSTS_54.length - 1, step - 1)] ?? 1960
}

export function computeMeridianResonanceTier(state: BodyChaptersV3State): number {
  const minRank = Math.min(...MERIDIAN_IDS.map((id) => Math.max(0, Math.trunc(state.meridianRanks?.[id] ?? 0))))
  let tier = 0
  for (const m of MERIDIAN_RESONANCE_MILESTONES) {
    if (minRank >= m.requiredMinRank) tier = m.tier
  }
  return tier
}

export function computeOrganResonanceTier(state: BodyChaptersV3State): number {
  const organs = resolveOrganRanks(state)
  const minRank = Math.min(...ORGAN_IDS.map((id) => organs[id]))
  let tier = 0
  for (const m of ORGAN_RESONANCE_MILESTONES) {
    if (minRank >= m.requiredMinRank) tier = m.tier
  }
  return tier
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

function sumAllMeridianDeltas(state: BodyChaptersV3State): BodyStatDelta {
  const list: BodyStatDelta[] = []
  let minRank = MAX_MERIDIAN_RANK
  for (const id of MERIDIAN_IDS) {
    const rank = Math.max(0, Math.min(MAX_MERIDIAN_RANK, Math.trunc(state.meridianRanks[id] ?? 0)))
    minRank = Math.min(minRank, rank)
    for (let r = 1; r <= rank; r += 1) {
      list.push(getMeridianRankDelta(id, r))
    }
  }
  for (const m of MERIDIAN_RESONANCE_MILESTONES) {
    if (minRank >= m.requiredMinRank) list.push(m)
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
  const clamped = Math.max(0, Math.min(MAX_HON_NGUYEN_STEPS, Math.trunc(stepCount)))
  const list: BodyStatDelta[] = []
  for (let s = 1; s <= clamped; s += 1) {
    list.push(getHonNguyenStepDelta(s))
  }
  return mergeBodyStatDeltas(list)
}

function collectAffordableBodyStepCosts(state: BodyChaptersV3State): number[] {
  const costs: number[] = []
  const toiCot = Math.max(0, state.toiCotLevel)
  if (toiCot < MAX_TOI_COT_LEVEL) {
    costs.push(computeBodyChapterStepCost('toi_cot', toiCot + 1))
    return costs
  }
  const activeMeridian = getActiveSequentialMeridian(state)
  if (activeMeridian) {
    costs.push(computeMeridianUpgradeCost(activeMeridian.targetRank))
    return costs
  }
  if (checkCuuChuyenPrereq(state).ok) {
    costs.push(computeBodyChapterStepCost('cuu_chuyen', Math.max(0, state.cuuChuyenStep) + 1))
    return costs
  }
  const activeOrgan = getActiveSequentialOrgan(state)
  if (state.cuuChuyenStep >= MIN_CUU_CHUYEN_FOR_ORGANS && activeOrgan) {
    costs.push(computeOrganUpgradeCost(activeOrgan.targetRank))
    return costs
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

// Body Cultivation contributes ZERO Pianxiang (Five Natures come exclusively from Heart Methods).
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
  }
}
