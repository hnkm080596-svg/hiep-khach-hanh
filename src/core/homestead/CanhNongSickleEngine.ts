import { createResultBook } from './MinigameReceipt'
// Pure Canh Nong 6x5 One-Stroke Hamiltonian Path puzzle engine ("Nhat But Dien Canh", v3.8).
// 30 plots (6x5): 23..25 crop plots + 5..7 impassable stone obstacles + 1 marked starting plot.
// Player traces 1 unbroken orthogonal sickle path harvesting 100% of crops; dead-end with 0 resets or 40s timeout = real loss.

import type { EquipmentRarity } from '../contracts/equipment'

export const CANH_NONG_COLS = 6
export const CANH_NONG_ROWS = 5
export const CANH_NONG_BOARD_SIZE = CANH_NONG_COLS * CANH_NONG_ROWS
const CANH_NONG_TIME_LIMIT_MS = 40_000
const CANH_NONG_MAX_RESETS = 2

export type CanhNongPoolId = 'wine_grain' | 'silk'
export type CanhNongGrade = 'pass' | 'good' | 'perfect'
export type CanhNongStatus = 'playing' | 'completed' | 'lost' | 'cancelled'
export type CanhNongLossReason = 'dead_end' | 'timeout' | null
export type CanhNongPlotKind =
  | 'cao_luong'
  | 'gao_nep'
  | 'thanh_mai'
  | 'mulberry'
  | 'to_tam'
  | 'lua_tuyet'
  | 'stone'

export interface CanhNongPoolCandidate {
  readonly materialId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly rarity: EquipmentRarity
  readonly weight: number
}

export interface CanhNongPlotSpec {
  readonly plotKind: Exclude<CanhNongPlotKind, 'stone'>
  readonly rewardMaterialId: string
  readonly nameKey: string
  readonly iconPath: string
  readonly rarity: EquipmentRarity
  readonly weight: number
}

export interface CanhNongStepResult {
  readonly ok: boolean
  readonly action: 'advance' | 'undo' | 'blocked'
  readonly deadEnd: boolean
  readonly status: CanhNongStatus
}

export interface CanhNongSnapshot {
  readonly status: CanhNongStatus
  readonly lossReason: CanhNongLossReason
  readonly poolId: CanhNongPoolId
  readonly masteryScore: number
  readonly rows: number
  readonly cols: number
  readonly board: readonly CanhNongPlotKind[]
  readonly startIndex: number
  readonly path: readonly number[]
  readonly totalCropCells: number
  readonly isDeadEnd: boolean
  readonly resetsRemaining: number
  readonly maxResets: number
  readonly remainingMs: number
  readonly hoanhTaoBursts: number
  readonly harvestedByMaterial: Readonly<Record<string, number>>
  readonly estimatedGrade: CanhNongGrade
  readonly solutionPath: readonly number[]
}

export interface CanhNongOutcome {
  readonly status: 'completed' | 'lost' | 'cancelled'
  readonly poolId: CanhNongPoolId
  readonly grade: CanhNongGrade | null
  readonly hoanhTaoBursts: number
  readonly harvestedByMaterial: Readonly<Record<string, number>>
}

export interface CanhNongSickleSession {
  stepTo(idx: number): CanhNongStepResult
  resetPath(): boolean
  stepTime(dtMs: number): CanhNongSnapshot
  cancel(): CanhNongOutcome
  getSnapshot(): CanhNongSnapshot
  toOutcome(): CanhNongOutcome | null
}
function clampUnit01(rng: () => number): number {
  const raw = rng()
  return Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.35
}

export function arePlotsOrthogonalAdjacent(idxA: number, idxB: number): boolean {
  if (!Number.isInteger(idxA) || !Number.isInteger(idxB) || idxA === idxB) return false
  if (idxA < 0 || idxB < 0 || idxA >= CANH_NONG_BOARD_SIZE || idxB >= CANH_NONG_BOARD_SIZE) return false
  const ra = Math.floor(idxA / CANH_NONG_COLS)
  const ca = idxA % CANH_NONG_COLS
  const rb = Math.floor(idxB / CANH_NONG_COLS)
  const cb = idxB % CANH_NONG_COLS
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1
}

export function resolveCanhNongPlotSpecs(poolId: CanhNongPoolId, masteryScore: number): readonly CanhNongPlotSpec[] {
  const safe = Math.max(0, Math.min(200, Math.floor(Number.isFinite(masteryScore) ? masteryScore : 0)))
  const boost = 1 + 0.75 * (safe / 200)
  if (poolId === 'silk') {
    return [
      { plotKind: 'mulberry', rewardMaterialId: 'to_tam', nameKey: 'materials.la_dau_tam', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/la_dau_tam.png', rarity: 'common', weight: 38 },
      { plotKind: 'to_tam', rewardMaterialId: 'to_tam', nameKey: 'materials.to_tam', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/to_tam.png', rarity: 'uncommon', weight: 36 },
      { plotKind: 'lua_tuyet', rewardMaterialId: 'lua_tuyet', nameKey: 'materials.lua_tuyet', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/lua_tuyet.png', rarity: 'rare', weight: Number((22 * boost).toFixed(2)) },
    ]
  }
  return [
    { plotKind: 'cao_luong', rewardMaterialId: 'cao_luong', nameKey: 'materials.cao_luong', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/cao_luong.png', rarity: 'common', weight: 38 },
    { plotKind: 'gao_nep', rewardMaterialId: 'gao_nep', nameKey: 'materials.gao_nep', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/gao_nep.png', rarity: 'common', weight: 38 },
    { plotKind: 'thanh_mai', rewardMaterialId: 'thanh_mai', nameKey: 'materials.thanh_mai', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/thanh_mai.png', rarity: 'uncommon', weight: Number((24 * boost).toFixed(2)) },
  ]
}
export function resolveCanhNongPossibleDrops(poolId: CanhNongPoolId, masteryScore: number): readonly CanhNongPoolCandidate[] {
  const safe = Math.max(0, Math.min(200, Math.floor(Number.isFinite(masteryScore) ? masteryScore : 0)))
  const boost = 1 + 0.75 * (safe / 200)
  if (poolId === 'silk') {
    return [
      { materialId: 'to_tam', nameKey: 'materials.to_tam', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/to_tam.png', rarity: 'uncommon', weight: 68 },
      { materialId: 'lua_tuyet', nameKey: 'materials.lua_tuyet', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/lua_tuyet.png', rarity: 'rare', weight: Number((28 * boost).toFixed(2)) },
      { materialId: 'to_bang_tam', nameKey: 'materials.to_bang_tam', iconPath: '/assets/ui/wuxia-ui/icons/items/gems/sinh_mach_t2.png', rarity: 'epic', weight: Number((4 * boost).toFixed(2)) },
    ]
  }
  return [
    { materialId: 'cao_luong', nameKey: 'materials.cao_luong', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/cao_luong.png', rarity: 'common', weight: 38 },
    { materialId: 'gao_nep', nameKey: 'materials.gao_nep', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/gao_nep.png', rarity: 'common', weight: 38 },
    { materialId: 'thanh_mai', nameKey: 'materials.thanh_mai', iconPath: '/assets/ui/wuxia-ui/icons/items/materials/thanh_mai.png', rarity: 'uncommon', weight: Number((24 * boost).toFixed(2)) },
  ]
}

function pickWeightedPlotSpec(specs: readonly CanhNongPlotSpec[], rng: () => number): CanhNongPlotSpec {
  const total = specs.reduce((acc, s) => acc + s.weight, 0)
  let roll = clampUnit01(rng) * Math.max(0.01, total)
  for (const s of specs) {
    roll -= s.weight
    if (roll < 0) return s
  }
  return specs[0]!
}
export function rollCanhNongRewards(input: {
  readonly poolId: CanhNongPoolId
  readonly masteryScore: number
  readonly grade: CanhNongGrade
  readonly harvestedByMaterial?: Readonly<Record<string, number>>
  readonly hoanhTaoBursts?: number
  readonly rng: () => number
}): Readonly<Record<string, number>> {
  const specs = resolveCanhNongPlotSpecs(input.poolId, input.masteryScore)
  const allowedIds = new Set(specs.map((s) => s.rewardMaterialId))
  const bonusYield = input.grade === 'perfect' ? 6 : input.grade === 'good' ? 3 : 0
  const totalYield = 8 + bonusYield + Math.min(2, input.hoanhTaoBursts ?? 0)
  const out: Record<string, number> = {}
  const submitted = Object.entries(input.harvestedByMaterial ?? {}).filter(([id, q]) => allowedIds.has(id) && q > 0)
  const sumSub = submitted.reduce((a, [, q]) => a + q, 0)
  let assigned = 0
  for (const [id, q] of submitted) {
    const share = Math.min(totalYield - assigned, Math.floor((q / Math.max(1, sumSub)) * totalYield))
    if (share > 0) { out[id] = (out[id] ?? 0) + share; assigned += share }
  }
  while (assigned < totalYield) {
    const pickedId = pickWeightedPlotSpec(specs, input.rng).rewardMaterialId
    out[pickedId] = (out[pickedId] ?? 0) + 1
    assigned += 1
  }
  const bursts = input.hoanhTaoBursts ?? 0
  if (input.poolId === 'silk' && (input.grade === 'perfect' || bursts >= 1)) {
    const safe = Math.max(0, Math.min(200, Math.floor(Number.isFinite(input.masteryScore) ? input.masteryScore : 0)))
    if (clampUnit01(input.rng) < (input.grade === 'perfect' ? 0.24 : 0.14) + 0.12 * (safe / 200)) {
      out.to_bang_tam = (out.to_bang_tam ?? 0) + 1
    }
  }
  return out
}
function getOrthogonalNeighbors(idx: number): readonly number[] {
  const r = Math.floor(idx / CANH_NONG_COLS)
  const c = idx % CANH_NONG_COLS
  const out: number[] = []
  if (r > 0) out.push((r - 1) * CANH_NONG_COLS + c)
  if (r + 1 < CANH_NONG_ROWS) out.push((r + 1) * CANH_NONG_COLS + c)
  if (c > 0) out.push(r * CANH_NONG_COLS + (c - 1))
  if (c + 1 < CANH_NONG_COLS) out.push(r * CANH_NONG_COLS + (c + 1))
  return out
}

function buildFallbackSnakePath(targetLen: number, flipH: boolean, flipV: boolean): number[] {
  const full: number[] = []
  for (let rr = 0; rr < CANH_NONG_ROWS; rr += 1) {
    const r = flipV ? CANH_NONG_ROWS - 1 - rr : rr
    const rev = (rr % 2 === 1) !== flipH
    for (let cc = 0; cc < CANH_NONG_COLS; cc += 1) {
      const c = rev ? CANH_NONG_COLS - 1 - cc : cc
      full.push(r * CANH_NONG_COLS + c)
    }
  }
  return full.slice(0, targetLen)
}

function generateOneStrokePath(targetLen: number, rng: () => number): number[] {
  const start = Math.floor(clampUnit01(rng) * CANH_NONG_BOARD_SIZE)
  const visited = new Uint8Array(CANH_NONG_BOARD_SIZE)
  const path = [start]
  visited[start] = 1
  let budget = 460
  const dfs = (): boolean => {
    if (path.length >= targetLen) return true
    if (budget <= 0) return false
    budget -= 1
    const head = path[path.length - 1]!
    const nexts = getOrthogonalNeighbors(head)
      .filter((n) => visited[n] === 0)
      .map((n) => ({
        n,
        deg: getOrthogonalNeighbors(n).filter((k) => visited[k] === 0).length + clampUnit01(rng) * 1.4,
      }))
      .sort((a, b) => a.deg - b.deg)
    for (const item of nexts) {
      visited[item.n] = 1
      path.push(item.n)
      if (dfs()) return true
      path.pop()
      visited[item.n] = 0
    }
    return false
  }
  if (dfs()) return path
  return buildFallbackSnakePath(targetLen, clampUnit01(rng) >= 0.5, clampUnit01(rng) >= 0.5)
}
function hasValidForwardMove(board: readonly CanhNongPlotKind[], path: readonly number[]): boolean {
  const head = path[path.length - 1]
  if (head === undefined) return false
  const visited = new Set(path)
  return getOrthogonalNeighbors(head).some((n) => board[n] !== 'stone' && !visited.has(n))
}

function tallyPathMaterials(
  board: readonly CanhNongPlotKind[],
  path: readonly number[],
  rewardByPlot: ReadonlyMap<string, string>,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const idx of path) {
    const kind = board[idx]
    const matId = kind ? rewardByPlot.get(kind) : undefined
    if (matId) out[matId] = (out[matId] ?? 0) + 1
  }
  return out
}

interface InternalOneStrokeState {
  status: CanhNongStatus
  lossReason: CanhNongLossReason
  readonly poolId: CanhNongPoolId
  readonly masteryScore: number
  readonly board: readonly CanhNongPlotKind[]
  readonly solutionPath: readonly number[]
  readonly startIndex: number
  readonly rewardByPlot: ReadonlyMap<string, string>
  path: number[]
  isDeadEnd: boolean
  resetsRemaining: number
  remainingMs: number
}

function resolveGradeByResets(resetsRemaining: number): CanhNongGrade {
  const used = CANH_NONG_MAX_RESETS - resetsRemaining
  return used <= 0 ? 'perfect' : used === 1 ? 'good' : 'pass'
}

function buildSessionSnapshot(s: InternalOneStrokeState): CanhNongSnapshot {
  return {
    status: s.status,
    lossReason: s.lossReason,
    poolId: s.poolId,
    masteryScore: s.masteryScore,
    rows: CANH_NONG_ROWS,
    cols: CANH_NONG_COLS,
    board: [...s.board],
    startIndex: s.startIndex,
    path: [...s.path],
    totalCropCells: s.solutionPath.length,
    isDeadEnd: s.isDeadEnd,
    resetsRemaining: s.resetsRemaining,
    maxResets: CANH_NONG_MAX_RESETS,
    remainingMs: s.remainingMs,
    hoanhTaoBursts: Math.max(0, s.resetsRemaining),
    harvestedByMaterial: tallyPathMaterials(s.board, s.path, s.rewardByPlot),
    estimatedGrade: resolveGradeByResets(s.resetsRemaining),
    solutionPath: [...s.solutionPath],
  }
}

function buildSessionOutcome(s: InternalOneStrokeState): CanhNongOutcome | null {
  if (s.status === 'playing') return null
  const won = s.status === 'completed'
  return {
    status: s.status,
    poolId: s.poolId,
    grade: won ? resolveGradeByResets(s.resetsRemaining) : null,
    hoanhTaoBursts: won ? Math.max(0, s.resetsRemaining) : 0,
    harvestedByMaterial: won ? tallyPathMaterials(s.board, s.path, s.rewardByPlot) : {},
  }
}
function applySessionStepTo(s: InternalOneStrokeState, idx: number): CanhNongStepResult {
  if (s.status !== 'playing' || !Number.isInteger(idx) || idx < 0 || idx >= CANH_NONG_BOARD_SIZE) {
    return { ok: false, action: 'blocked', deadEnd: s.isDeadEnd, status: s.status }
  }
  if (!s.isDeadEnd && s.path.length >= 2 && idx === s.path[s.path.length - 2]) {
    s.path.pop()
    return { ok: true, action: 'undo', deadEnd: false, status: s.status }
  }
  const head = s.path[s.path.length - 1]!
  if (s.isDeadEnd || s.board[idx] === 'stone' || !arePlotsOrthogonalAdjacent(head, idx) || s.path.includes(idx)) {
    return { ok: false, action: 'blocked', deadEnd: s.isDeadEnd, status: s.status }
  }
  s.path.push(idx)
  if (s.path.length >= s.solutionPath.length) {
    s.status = 'completed'
    s.isDeadEnd = false
    return { ok: true, action: 'advance', deadEnd: false, status: s.status }
  }
  if (!hasValidForwardMove(s.board, s.path)) {
    s.isDeadEnd = true
    if (s.resetsRemaining <= 0) { s.status = 'lost'; s.lossReason = 'dead_end' }
  }
  return { ok: true, action: 'advance', deadEnd: s.isDeadEnd, status: s.status }
}
export function createCanhNongSickleSession(opts: {
  readonly poolId: CanhNongPoolId
  readonly masteryScore?: number
  readonly random?: () => number
}): CanhNongSickleSession {
  const rng = opts.random ?? (() => Math.random())
  const masteryScore = Math.max(0, Math.floor(opts.masteryScore ?? 0))
  const specs = resolveCanhNongPlotSpecs(opts.poolId, masteryScore)
  const rewardByPlot = new Map<string, string>(specs.map((s) => [s.plotKind, s.rewardMaterialId]))
  const solutionPath = generateOneStrokePath(23 + Math.floor(clampUnit01(rng) * 3), rng)
  const inSolution = new Set(solutionPath)
  const s: InternalOneStrokeState = {
    status: 'playing',
    lossReason: null,
    poolId: opts.poolId,
    masteryScore,
    board: Array.from({ length: CANH_NONG_BOARD_SIZE }, (_, idx) =>
      inSolution.has(idx) ? pickWeightedPlotSpec(specs, rng).plotKind : 'stone',
    ),
    solutionPath,
    startIndex: solutionPath[0]!,
    rewardByPlot,
    path: [solutionPath[0]!],
    isDeadEnd: false,
    resetsRemaining: CANH_NONG_MAX_RESETS,
    remainingMs: CANH_NONG_TIME_LIMIT_MS,
  }
  return {
    getSnapshot: () => buildSessionSnapshot(s),
    toOutcome: () => results.finish(s, buildSessionOutcome(s)),
    stepTo: (idx) => applySessionStepTo(s, idx),
    resetPath() {
      if (s.status !== 'playing' || s.resetsRemaining <= 0 || s.path.length <= 1) return false
      s.resetsRemaining -= 1
      s.path = [s.startIndex]
      s.isDeadEnd = false
      return true
    },
    stepTime(dtMs: number) {
      if (s.status === 'playing') {
        s.remainingMs = Math.max(0, s.remainingMs - Math.max(0, Number.isFinite(dtMs) ? dtMs : 0))
        if (s.remainingMs <= 0) { s.status = 'lost'; s.lossReason = 'timeout' }
      }
      return buildSessionSnapshot(s)
    },
    cancel() {
      if (s.status === 'playing') s.status = 'cancelled'
      return buildSessionOutcome(s)!
    },
  }
}

const results = createResultBook<CanhNongOutcome>()
export const consumeCanhNongSickleResult = results.consume
