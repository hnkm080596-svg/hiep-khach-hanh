import { createResultBook } from './MinigameReceipt'
// Pure Khai Khoang 8x6 Match-3 engine for Du Tien Dao Cliff Mining (v3.7 Ngu Dai Khai Thac).
// 48 tiles (8x6), 10 moves/run, Match-4 vein burst, Match-5/L-T 3x3 core detonation, pure un-gated mineral pool.

import type { EquipmentRarity } from '../contracts/equipment'

export const KHAI_KHOANG_COLS = 8
export const KHAI_KHOANG_ROWS = 6
export const KHAI_KHOANG_BOARD_SIZE = KHAI_KHOANG_ROWS * KHAI_KHOANG_COLS
export const KHAI_KHOANG_MAX_MOVES = 10
export const KHAI_KHOANG_GRADE_GOOD_SCORE = 380
export const KHAI_KHOANG_GRADE_PERFECT_SCORE = 650
const KHAI_KHOANG_GRADE_PERFECT_SPECIAL_SCORE = 520
const KHAI_KHOANG_GRADE_PERFECT_SPECIAL_COUNT = 2

export const KHAI_KHOANG_TILE_KINDS = [
  'iron',
  'coal',
  'jade',
  'obsidian',
  'crimson',
  'celestial',
] as const

export const KHAI_KHOANG_PRECIOUS_MINERAL_IDS = [
  'han_thiet',
  'xich_viem_dong',
  'huyen_thiet_khoang',
  'bich_lan_tinh',
  'van_thiet_sa',
  'thanh_ngoc_tuy',
] as const

export type KhaiKhoangTileKind = (typeof KHAI_KHOANG_TILE_KINDS)[number]
export type KhaiKhoangGrade = 'pass' | 'good' | 'perfect'
export type KhaiKhoangStatus = 'playing' | 'completed' | 'cancelled'

export interface KhaiKhoangMineralCandidate {
  readonly materialId: string
  readonly rarity: EquipmentRarity
  readonly weight: number
}

export interface KhaiKhoangCascadeStep {
  readonly depth: number
  readonly boardBefore: readonly KhaiKhoangTileKind[]
  readonly matchedIndices: readonly number[]
  readonly matchedKinds: readonly KhaiKhoangTileKind[]
  readonly burstRows: readonly number[]
  readonly burstCols: readonly number[]
  readonly coreCenters: readonly number[]
  readonly boardAfter: readonly KhaiKhoangTileKind[]
  readonly fallRows: readonly number[]
  readonly scoreDelta: number
}

export interface KhaiKhoangMoveResult {
  readonly ok: boolean
  readonly reason?: string
  readonly cascadeDepth: number
  readonly clearedCount: number
  readonly veinBurstTriggered: number
  readonly coreDetonationTriggered: number
  readonly steps: readonly KhaiKhoangCascadeStep[]
  readonly reshuffled: boolean
  readonly boardBeforeReshuffle?: readonly KhaiKhoangTileKind[]
}

export interface KhaiKhoangSnapshot {
  readonly status: KhaiKhoangStatus
  readonly rows: number
  readonly cols: number
  readonly board: readonly KhaiKhoangTileKind[]
  readonly movesRemaining: number
  readonly maxMoves: number
  readonly score: number
  readonly veinBursts: number
  readonly coreDetonations: number
  readonly lastCascadeDepth: number
  readonly lastClearedIndices: readonly number[]
  readonly lastMoveSteps: readonly KhaiKhoangCascadeStep[]
  readonly lastMoveReshuffled: boolean
  readonly clearedByTile: Readonly<Record<KhaiKhoangTileKind, number>>
  readonly estimatedGrade: KhaiKhoangGrade
}

export interface KhaiKhoangOutcome {
  readonly status: 'completed' | 'cancelled'
  readonly grade: KhaiKhoangGrade | null
  readonly score: number
  readonly veinBursts: number
  readonly coreDetonations: number
  readonly clearedByTile: Readonly<Record<KhaiKhoangTileKind, number>>
}

export interface KhaiKhoangMatch3Session {
  swapTiles(idxA: number, idxB: number): KhaiKhoangMoveResult
  cancel(): KhaiKhoangOutcome
  getSnapshot(): KhaiKhoangSnapshot
  toOutcome(): KhaiKhoangOutcome | null
}

interface InternalMatch3State {
  status: KhaiKhoangStatus
  board: KhaiKhoangTileKind[]
  movesRemaining: number
  score: number
  veinBursts: number
  coreDetonations: number
  lastCascadeDepth: number
  lastClearedIndices: number[]
  lastMoveSteps: KhaiKhoangCascadeStep[]
  lastMoveReshuffled: boolean
  clearedByTile: Record<KhaiKhoangTileKind, number>
  stepSalt: number
}

interface MatchScanResult {
  readonly matchedSet: Set<number>
  readonly veinBursts: number
  readonly coreDetonations: number
  readonly burstRows: readonly number[]
  readonly burstCols: readonly number[]
  readonly coreCenters: readonly number[]
}

function clampUnit01(rng: () => number): number {
  const raw = rng()
  if (!Number.isFinite(raw)) return 0.35
  return Math.max(0, Math.min(0.999999, raw))
}

function createEmptyTileCounts(): Record<KhaiKhoangTileKind, number> {
  return { iron: 0, coal: 0, jade: 0, obsidian: 0, crimson: 0, celestial: 0 }
}

function areAdjacent(idxA: number, idxB: number): boolean {
  if (!Number.isInteger(idxA) || !Number.isInteger(idxB)) return false
  if (idxA < 0 || idxB < 0 || idxA >= KHAI_KHOANG_BOARD_SIZE || idxB >= KHAI_KHOANG_BOARD_SIZE) return false
  const ra = Math.floor(idxA / KHAI_KHOANG_COLS)
  const ca = idxA % KHAI_KHOANG_COLS
  const rb = Math.floor(idxB / KHAI_KHOANG_COLS)
  const cb = idxB % KHAI_KHOANG_COLS
  return Math.abs(ra - rb) + Math.abs(ca - cb) === 1
}

function scanHorizontalRuns(board: readonly KhaiKhoangTileKind[], hMatched: Set<number>, burstRows: Set<number>, superCells: Set<number>): void {
  for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) {
    let c = 0
    while (c < KHAI_KHOANG_COLS) {
      const kind = board[r * KHAI_KHOANG_COLS + c]!
      let end = c + 1
      while (end < KHAI_KHOANG_COLS && board[r * KHAI_KHOANG_COLS + end] === kind) end += 1
      const len = end - c
      if (len >= 3) {
        for (let k = c; k < end; k += 1) hMatched.add(r * KHAI_KHOANG_COLS + k)
        if (len === 4) burstRows.add(r)
        if (len >= 5) superCells.add(r * KHAI_KHOANG_COLS + Math.floor((c + end - 1) / 2))
      }
      c = end
    }
  }
}

function scanVerticalRuns(board: readonly KhaiKhoangTileKind[], vMatched: Set<number>, burstCols: Set<number>, superCells: Set<number>): void {
  for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
    let r = 0
    while (r < KHAI_KHOANG_ROWS) {
      const kind = board[r * KHAI_KHOANG_COLS + c]!
      let end = r + 1
      while (end < KHAI_KHOANG_ROWS && board[end * KHAI_KHOANG_COLS + c] === kind) end += 1
      const len = end - r
      if (len >= 3) {
        for (let k = r; k < end; k += 1) vMatched.add(k * KHAI_KHOANG_COLS + c)
        if (len === 4) burstCols.add(c)
        if (len >= 5) superCells.add(Math.floor((r + end - 1) / 2) * KHAI_KHOANG_COLS + c)
      }
      r = end
    }
  }
}

export function findKhaiKhoangMatches(board: readonly KhaiKhoangTileKind[]): MatchScanResult {
  const hMatched = new Set<number>()
  const vMatched = new Set<number>()
  const burstRows = new Set<number>()
  const burstCols = new Set<number>()
  const superCells = new Set<number>()

  scanHorizontalRuns(board, hMatched, burstRows, superCells)
  scanVerticalRuns(board, vMatched, burstCols, superCells)

  const matchedSet = new Set<number>([...hMatched, ...vMatched])
  for (const idx of hMatched) {
    if (vMatched.has(idx)) superCells.add(idx)
  }
  for (const r of burstRows) {
    for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) matchedSet.add(r * KHAI_KHOANG_COLS + c)
  }
  for (const c of burstCols) {
    for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) matchedSet.add(r * KHAI_KHOANG_COLS + c)
  }
  for (const center of superCells) {
    const cr = Math.floor(center / KHAI_KHOANG_COLS)
    const cc = center % KHAI_KHOANG_COLS
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        const rr = cr + dr
        const cc2 = cc + dc
        if (rr >= 0 && rr < KHAI_KHOANG_ROWS && cc2 >= 0 && cc2 < KHAI_KHOANG_COLS) {
          matchedSet.add(rr * KHAI_KHOANG_COLS + cc2)
        }
      }
    }
  }
  return {
    matchedSet,
    veinBursts: burstRows.size + burstCols.size,
    coreDetonations: superCells.size,
    burstRows: [...burstRows].sort((a, b) => a - b),
    burstCols: [...burstCols].sort((a, b) => a - b),
    coreCenters: [...superCells].sort((a, b) => a - b),
  }
}

function createsMatchAt(board: readonly KhaiKhoangTileKind[], idxA: number, idxB: number): boolean {
  const copy = [...board]
  const tmp = copy[idxA]!
  copy[idxA] = copy[idxB]!
  copy[idxB] = tmp
  return findKhaiKhoangMatches(copy).matchedSet.size > 0
}

export function hasValidKhaiKhoangSwap(board: readonly KhaiKhoangTileKind[]): boolean {
  for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) {
    for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
      const idx = r * KHAI_KHOANG_COLS + c
      if (c + 1 < KHAI_KHOANG_COLS && board[idx] !== board[idx + 1] && createsMatchAt(board, idx, idx + 1)) return true
      if (r + 1 < KHAI_KHOANG_ROWS && board[idx] !== board[idx + KHAI_KHOANG_COLS] && createsMatchAt(board, idx, idx + KHAI_KHOANG_COLS)) return true
    }
  }
  return false
}

const FALLBACK_PLAYABLE_BASE_INDICES: readonly number[] = [
  0, 1, 2, 3, 4, 1, 2, 3,
  2, 3, 4, 0, 1, 2, 3, 4,
  4, 0, 0, 1, 2, 3, 4, 0,
  1, 2, 3, 4, 0, 4, 0, 1,
  3, 4, 1, 2, 3, 0, 1, 2,
  0, 1, 2, 3, 4, 1, 2, 3,
]

function buildPlayableCandidateBoard(rng: () => number, salt: number): KhaiKhoangTileKind[] {
  const board: KhaiKhoangTileKind[] = new Array(KHAI_KHOANG_BOARD_SIZE)
  for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) {
    for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
      const idx = r * KHAI_KHOANG_COLS + c
      const forbidden = new Set<KhaiKhoangTileKind>()
      if (c >= 2 && board[idx - 1] === board[idx - 2]) forbidden.add(board[idx - 1]!)
      if (r >= 2 && board[idx - KHAI_KHOANG_COLS] === board[idx - 2 * KHAI_KHOANG_COLS]) forbidden.add(board[idx - KHAI_KHOANG_COLS]!)
      const choices = KHAI_KHOANG_TILE_KINDS.filter((k) => !forbidden.has(k))
      const pick = (Math.floor(clampUnit01(rng) * choices.length) + r * 3 + c * 5 + salt) % choices.length
      board[idx] = choices[pick]!
    }
  }
  return board
}

function tryRepairDeadlockBoard(board: readonly KhaiKhoangTileKind[]): KhaiKhoangTileKind[] | null {
  for (let r = 1; r < KHAI_KHOANG_ROWS; r += 1) {
    for (let c = 0; c <= KHAI_KHOANG_COLS - 3; c += 1) {
      const i0 = r * KHAI_KHOANG_COLS + c
      const i1 = i0 + 1
      const i2 = i0 + 2
      const iAbove = (r - 1) * KHAI_KHOANG_COLS + (c + 2)
      for (const primary of KHAI_KHOANG_TILE_KINDS) {
        const alt = KHAI_KHOANG_TILE_KINDS.find((k) => k !== primary && k !== board[i2]) ?? KHAI_KHOANG_TILE_KINDS.find((k) => k !== primary)!
        const candidate = [...board]
        candidate[i0] = primary
        candidate[i1] = primary
        candidate[i2] = alt
        candidate[iAbove] = primary
        if (findKhaiKhoangMatches(candidate).matchedSet.size === 0 && hasValidKhaiKhoangSwap(candidate)) {
          return candidate
        }
      }
    }
  }
  return null
}

export function generatePlayableKhaiKhoangBoard(rng: () => number, salt = 0): KhaiKhoangTileKind[] {
  const safeSalt = Math.abs(Math.floor(Number.isFinite(salt) ? salt : 0))
  let lastCandidate: KhaiKhoangTileKind[] = []
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const candidate = buildPlayableCandidateBoard(rng, safeSalt + attempt * 7)
    lastCandidate = candidate
    if (findKhaiKhoangMatches(candidate).matchedSet.size === 0 && hasValidKhaiKhoangSwap(candidate)) {
      return candidate
    }
  }
  const repaired = tryRepairDeadlockBoard(lastCandidate)
  if (repaired) return repaired
  const rot = (safeSalt + Math.floor(clampUnit01(rng) * KHAI_KHOANG_TILE_KINDS.length)) % KHAI_KHOANG_TILE_KINDS.length
  return FALLBACK_PLAYABLE_BASE_INDICES.map((n) => KHAI_KHOANG_TILE_KINDS[(n + rot) % KHAI_KHOANG_TILE_KINDS.length]!)
}

function refillColumnAfterClear(
  board: KhaiKhoangTileKind[],
  col: number,
  clearedSet: ReadonlySet<number>,
  rng: () => number,
  salt: number,
  fallRows?: number[],
): void {
  const survivors: { readonly kind: KhaiKhoangTileKind; readonly oldRow: number }[] = []
  for (let r = KHAI_KHOANG_ROWS - 1; r >= 0; r -= 1) {
    const idx = r * KHAI_KHOANG_COLS + col
    if (!clearedSet.has(idx)) survivors.push({ kind: board[idx]!, oldRow: r })
  }
  const spawnCount = KHAI_KHOANG_ROWS - survivors.length
  let sIdx = 0
  for (let r = KHAI_KHOANG_ROWS - 1; r >= 0; r -= 1) {
    const idx = r * KHAI_KHOANG_COLS + col
    if (sIdx < survivors.length) {
      const surv = survivors[sIdx]!
      board[idx] = surv.kind
      if (fallRows) fallRows[idx] = r - surv.oldRow
      sIdx += 1
    } else {
      const pick = (Math.floor(clampUnit01(rng) * KHAI_KHOANG_TILE_KINDS.length) + r * 7 + col * 3 + salt) % KHAI_KHOANG_TILE_KINDS.length
      board[idx] = KHAI_KHOANG_TILE_KINDS[pick]!
      if (fallRows) fallRows[idx] = spawnCount
    }
  }
}

export function computeKhaiKhoangGrade(score: number, specialCount: number): KhaiKhoangGrade {
  if (
    score >= KHAI_KHOANG_GRADE_PERFECT_SCORE ||
    (score >= KHAI_KHOANG_GRADE_PERFECT_SPECIAL_SCORE && specialCount >= KHAI_KHOANG_GRADE_PERFECT_SPECIAL_COUNT)
  ) {
    return 'perfect'
  }
  if (score >= KHAI_KHOANG_GRADE_GOOD_SCORE) return 'good'
  return 'pass'
}

export function resolveKhaiKhoangPoolCandidates(congTuongScore: number): readonly KhaiKhoangMineralCandidate[] {
  const safe = Math.max(0, Math.min(200, Math.floor(Number.isFinite(congTuongScore) ? congTuongScore : 0)))
  const ratio = safe / 200
  return [
    { materialId: 'quang_sat', rarity: 'common', weight: Number((30 * (1 - 0.35 * ratio)).toFixed(2)) },
    { materialId: 'than_cui', rarity: 'common', weight: Number((22 * (1 - 0.35 * ratio)).toFixed(2)) },
    { materialId: 'tho_tinh', rarity: 'uncommon', weight: Number((16 * (1 - 0.15 * ratio)).toFixed(2)) },
    { materialId: 'tinh_luyen_thiet', rarity: 'uncommon', weight: Number((14 * (1 + 0.55 * ratio)).toFixed(2)) },
    { materialId: 'nuoc_toi_thep', rarity: 'uncommon', weight: Number((10 * (1 + 0.45 * ratio)).toFixed(2)) },
    { materialId: 'doan_bao_thach', rarity: 'rare', weight: Number((7.5 * (1 + 1.05 * ratio)).toFixed(2)) },
    { materialId: 'huyen_thiet_tinh', rarity: 'epic', weight: Number((3.5 * (1 + 1.9 * ratio)).toFixed(2)) },
    { materialId: 'thien_tinh_thiet', rarity: 'epic', weight: Number((2.0 * (1 + 2.5 * ratio)).toFixed(2)) },
    { materialId: 'hoa_vi_phoi', rarity: 'legendary', weight: Number((0.9 * (1 + 2.8 * ratio)).toFixed(2)) },
  ]
}

function pickWeightedMineral(candidates: readonly KhaiKhoangMineralCandidate[], rng: () => number): KhaiKhoangMineralCandidate {
  const total = candidates.reduce((acc, c) => acc + c.weight, 0)
  let roll = clampUnit01(rng) * Math.max(0.01, total)
  for (const item of candidates) {
    roll -= item.weight
    if (roll < 0) return item
  }
  return candidates[0]!
}

export function rollKhaiKhoangRewards(input: {
  readonly congTuongScore: number
  readonly grade: KhaiKhoangGrade
  readonly veinBursts?: number
  readonly coreDetonations?: number
  readonly rng: () => number
}): Readonly<Record<string, number>> {
  const candidates = resolveKhaiKhoangPoolCandidates(input.congTuongScore)
  const rareCandidates = candidates.filter((c) => c.rarity === 'rare' || c.rarity === 'epic' || c.rarity === 'legendary')
  const totalYield =
    7 + (input.grade === 'perfect' ? 5 : input.grade === 'good' ? 2 : 0) + Math.min(2, Math.floor((input.veinBursts ?? 0) / 2))
  const out: Record<string, number> = { quang_sat: 1 }

  for (let i = 1; i < totalYield; i += 1) {
    const picked = pickWeightedMineral(candidates, input.rng)
    out[picked.materialId] = (out[picked.materialId] ?? 0) + 1
  }

  const detonations = input.coreDetonations ?? 0
  if (input.grade === 'perfect' || detonations >= 1) {
    const bonusRolls = input.grade === 'perfect' && detonations >= 1 ? 2 : 1
    for (let i = 0; i < bonusRolls; i += 1) {
      const rarePick = pickWeightedMineral(rareCandidates, input.rng)
      out[rarePick.materialId] = (out[rarePick.materialId] ?? 0) + 1
    }
    // Preserve the previous upper bound at full mastery.
    const mastery = Math.min(1, Math.max(0, input.congTuongScore / 200))
    const preciousChance = (input.grade === 'perfect' && detonations >= 1 ? 0.30 : 0.16) * (0.4 + mastery * 0.6)
    if (clampUnit01(input.rng) < preciousChance) {
      const idx = Math.floor(clampUnit01(input.rng) * KHAI_KHOANG_PRECIOUS_MINERAL_IDS.length)
      const preciousId = KHAI_KHOANG_PRECIOUS_MINERAL_IDS[idx]!
      out[preciousId] = (out[preciousId] ?? 0) + 1
    }
  } else if (input.grade === 'good') {
    const rarePick = pickWeightedMineral(rareCandidates, input.rng)
    out[rarePick.materialId] = (out[rarePick.materialId] ?? 0) + 1
  }
  return out
}

function buildMatch3Snapshot(s: InternalMatch3State): KhaiKhoangSnapshot {
  return {
    status: s.status,
    rows: KHAI_KHOANG_ROWS,
    cols: KHAI_KHOANG_COLS,
    board: [...s.board],
    movesRemaining: s.movesRemaining,
    maxMoves: KHAI_KHOANG_MAX_MOVES,
    score: s.score,
    veinBursts: s.veinBursts,
    coreDetonations: s.coreDetonations,
    lastCascadeDepth: s.lastCascadeDepth,
    lastClearedIndices: [...s.lastClearedIndices],
    lastMoveSteps: s.lastMoveSteps,
    lastMoveReshuffled: s.lastMoveReshuffled,
    clearedByTile: { ...s.clearedByTile },
    estimatedGrade: computeKhaiKhoangGrade(s.score, s.veinBursts + s.coreDetonations),
  }
}

function buildMatch3Outcome(s: InternalMatch3State): KhaiKhoangOutcome | null {
  if (s.status === 'playing') return null
  return {
    status: s.status,
    grade: s.status === 'completed' ? computeKhaiKhoangGrade(s.score, s.veinBursts + s.coreDetonations) : null,
    score: s.score,
    veinBursts: s.veinBursts,
    coreDetonations: s.coreDetonations,
    clearedByTile: { ...s.clearedByTile },
  }
}

export function createKhaiKhoangMatch3Session(opts?: { readonly random?: () => number }): KhaiKhoangMatch3Session {
  const rng = opts?.random ?? (() => 0.35)
  const s: InternalMatch3State = {
    status: 'playing',
    board: generatePlayableKhaiKhoangBoard(rng, 1),
    movesRemaining: KHAI_KHOANG_MAX_MOVES,
    score: 0,
    veinBursts: 0,
    coreDetonations: 0,
    lastCascadeDepth: 0,
    lastClearedIndices: [],
    lastMoveSteps: [],
    lastMoveReshuffled: false,
    clearedByTile: createEmptyTileCounts(),
    stepSalt: 2,
  }

  const rejectMove = (reason: string): KhaiKhoangMoveResult => ({
    ok: false,
    reason,
    cascadeDepth: 0,
    clearedCount: 0,
    veinBurstTriggered: 0,
    coreDetonationTriggered: 0,
    steps: [],
    reshuffled: false,
  })

  return {
    swapTiles(idxA: number, idxB: number): KhaiKhoangMoveResult {
      if (s.status !== 'playing') return rejectMove('session_ended')
      if (!areAdjacent(idxA, idxB)) return rejectMove('not_adjacent')
      const tmp = s.board[idxA]!
      s.board[idxA] = s.board[idxB]!
      s.board[idxB] = tmp
      if (findKhaiKhoangMatches(s.board).matchedSet.size === 0) {
        s.board[idxB] = s.board[idxA]!
        s.board[idxA] = tmp
        return rejectMove('no_match')
      }

      s.movesRemaining -= 1
      let depth = 0
      let totalCleared = 0
      let bursts = 0
      let detonations = 0
      const clearedIndices = new Set<number>()
      const steps: KhaiKhoangCascadeStep[] = []

      while (depth < 12) {
        const match = findKhaiKhoangMatches(s.board)
        if (match.matchedSet.size === 0) break
        depth += 1
        bursts += match.veinBursts
        detonations += match.coreDetonations
        totalCleared += match.matchedSet.size
        const boardBefore = [...s.board]
        const matchedIndices = [...match.matchedSet].sort((a, b) => a - b)
        const matchedKinds = matchedIndices.map((idx) => boardBefore[idx]!)
        for (const idx of matchedIndices) {
          clearedIndices.add(idx)
          s.clearedByTile[boardBefore[idx]!] += 1
        }
        const scoreDelta = match.matchedSet.size * 12 * depth + match.veinBursts * 45 + match.coreDetonations * 85
        s.score += scoreDelta
        const fallRows = new Array<number>(KHAI_KHOANG_BOARD_SIZE).fill(0)
        for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
          refillColumnAfterClear(s.board, c, match.matchedSet, rng, s.stepSalt++, fallRows)
        }
        steps.push({
          depth,
          boardBefore,
          matchedIndices,
          matchedKinds,
          burstRows: match.burstRows,
          burstCols: match.burstCols,
          coreCenters: match.coreCenters,
          boardAfter: [...s.board],
          fallRows,
          scoreDelta,
        })
      }

      s.veinBursts += bursts
      s.coreDetonations += detonations
      s.lastCascadeDepth = depth
      s.lastClearedIndices = [...clearedIndices]
      let reshuffled = false
      let boardBeforeReshuffle: readonly KhaiKhoangTileKind[] | undefined
      if (s.movesRemaining > 0 && !hasValidKhaiKhoangSwap(s.board)) {
        reshuffled = true
        boardBeforeReshuffle = [...s.board]
        s.board = generatePlayableKhaiKhoangBoard(rng, s.stepSalt++)
      }
      s.lastMoveSteps = steps
      s.lastMoveReshuffled = reshuffled
      if (s.movesRemaining <= 0) s.status = 'completed'
      return {
        ok: true,
        cascadeDepth: depth,
        clearedCount: totalCleared,
        veinBurstTriggered: bursts,
        coreDetonationTriggered: detonations,
        steps,
        reshuffled,
        ...(boardBeforeReshuffle ? { boardBeforeReshuffle } : {}),
      }
    },
    cancel(): KhaiKhoangOutcome {
      if (s.status === 'playing') s.status = 'cancelled'
      return buildMatch3Outcome(s)!
    },
    getSnapshot: () => buildMatch3Snapshot(s),
    toOutcome: () => results.finish(s, buildMatch3Outcome(s)),
  }
}

const results = createResultBook<KhaiKhoangOutcome>()
export const consumeKhaiKhoangMatch3Result = results.consume
