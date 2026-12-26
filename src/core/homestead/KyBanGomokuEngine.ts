import { createResultBook } from './MinigameReceipt'
// Pure 15x15 Gomoku (Ngu Tu Ky / Caro) engine for the Du Tien Dao Ky Ban pavilion.
// Cleanly ported with zero Vue, DOM, wall-clock, or legacy dependencies.

import { rollKyBanWuXingGain } from './HomesteadSystem'

export const KY_BAN_BOARD_SIZE = 15
export const KY_BAN_CELL_COUNT = KY_BAN_BOARD_SIZE * KY_BAN_BOARD_SIZE
export const KY_BAN_STAR_INDICES: readonly number[] = [
  3 * KY_BAN_BOARD_SIZE + 3,
  3 * KY_BAN_BOARD_SIZE + 11,
  7 * KY_BAN_BOARD_SIZE + 7,
  11 * KY_BAN_BOARD_SIZE + 3,
  11 * KY_BAN_BOARD_SIZE + 11,
]

export const KY_BAN_BASE_EXP_GAIN = 60
export const KY_BAN_WIN_EXP_GAIN = 90
const KY_BAN_DRAW_EXP_GAIN = 72
export const KY_BAN_BASE_MOOD_RECOVERY = 14
export const KY_BAN_WIN_MOOD_RECOVERY = 22
const KY_BAN_DRAW_MOOD_RECOVERY = 18

export type KyBanStone = 0 | 1 | 2
export type KyBanMatchStatus = 'playing' | 'player_won' | 'ai_won' | 'draw' | 'conceded'
export type KyBanMatchOutcome = Exclude<KyBanMatchStatus, 'playing'>
export type KyBanTurn = 'player' | 'ai'

export interface KyBanWinningLine {
  readonly stone: 1 | 2
  readonly indices: readonly number[]
}

export interface KyBanRewardSummary {
  readonly outcome: KyBanMatchOutcome
  readonly expGain: number
  readonly moodRecovery: number
  readonly masteryDelta: 1
  readonly wuXingRoll01: number
  readonly wuXingBonusEstimate: 0 | 1 | 2
}

export interface KyBanGomokuSnapshot {
  readonly size: number
  readonly board: readonly KyBanStone[]
  readonly status: KyBanMatchStatus
  readonly turn: KyBanTurn
  readonly lastMove: number | null
  readonly winningLine: KyBanWinningLine | null
  readonly movesCount: number
  readonly playerMoves: number
  readonly aiMoves: number
  readonly reward: KyBanRewardSummary | null
}

export interface KyBanMinigameOutcome {
  readonly outcome: KyBanMatchOutcome
  readonly movesCount: number
  readonly reward: KyBanRewardSummary
}

export interface KyBanChallengeSpec {
  readonly suppressWuXingGain: boolean
  readonly zeroHomesteadCost: boolean
  readonly hideHomesteadRewards: boolean
  readonly abortCountsAsFail: boolean
  readonly bannerTitleKey: string
  readonly bannerSubKey: string
  readonly opponentLabelKey?: string
}

export interface KyBanChallengeOutcome {
  readonly outcome: KyBanMatchOutcome | 'aborted'
  readonly passed: boolean
  readonly movesCount: number
  readonly suppressWuXingGain: boolean
  readonly summary: KyBanMinigameOutcome | null
}

const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
]

function isInside(col: number, row: number, size: number): boolean {
  return col >= 0 && col < size && row >= 0 && row < size
}

function normalizeSample(random?: () => number): number {
  const raw = random ? random() : 0.5
  return Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, raw)) : 0.5
}

function measureLineFromCell(
  board: readonly KyBanStone[],
  size: number,
  index: number,
  stone: 1 | 2,
  dx: number,
  dy: number,
): { readonly count: number; readonly openEnds: number } {
  const col = index % size
  const row = Math.floor(index / size)
  let count = 1
  let openEnds = 0
  for (const sign of [-1, 1] as const) {
    let nx = col + dx * sign
    let ny = row + dy * sign
    while (isInside(nx, ny, size) && board[ny * size + nx] === stone) {
      count += 1
      nx += dx * sign
      ny += dy * sign
    }
    if (isInside(nx, ny, size) && board[ny * size + nx] === 0) {
      openEnds += 1
    }
  }
  return { count, openEnds }
}

function formsFiveInRowAt(
  board: readonly KyBanStone[],
  size: number,
  index: number,
  stone: 1 | 2,
): boolean {
  for (const [dx, dy] of DIRECTIONS) {
    if (measureLineFromCell(board, size, index, stone, dx, dy).count >= 5) {
      return true
    }
  }
  return false
}

function collectDirectionRun(
  board: readonly KyBanStone[],
  size: number,
  col: number,
  row: number,
  stone: 1 | 2,
  dx: number,
  dy: number,
): number[] {
  const prevCol = col - dx
  const prevRow = row - dy
  if (isInside(prevCol, prevRow, size) && board[prevRow * size + prevCol] === stone) {
    return []
  }
  const indices: number[] = []
  let cx = col
  let cy = row
  while (isInside(cx, cy, size) && board[cy * size + cx] === stone) {
    indices.push(cy * size + cx)
    cx += dx
    cy += dy
  }
  return indices
}

export function findKyBanWinningLine(
  board: readonly KyBanStone[],
  size: number = KY_BAN_BOARD_SIZE,
): KyBanWinningLine | null {
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const stone = board[row * size + col]
      if (stone !== 1 && stone !== 2) continue
      for (const [dx, dy] of DIRECTIONS) {
        const run = collectDirectionRun(board, size, col, row, stone, dx, dy)
        if (run.length >= 5) {
          return { stone, indices: run.slice(0, 5) }
        }
      }
    }
  }
  return null
}

function scoreLineShape(count: number, openEnds: number, isAttack: boolean): number {
  if (count >= 5) return isAttack ? 1_000_000 : 900_000
  if (openEnds === 0) return 0
  if (count === 4) {
    if (openEnds === 2) return isAttack ? 220_000 : 185_000
    return isAttack ? 45_000 : 40_000
  }
  if (count === 3) {
    if (openEnds === 2) return isAttack ? 14_000 : 16_500
    return isAttack ? 1_400 : 1_200
  }
  if (count === 2) {
    return openEnds === 2 ? (isAttack ? 850 : 750) : 140
  }
  return openEnds === 2 ? 32 : 8
}

function evaluateCandidateCell(
  board: readonly KyBanStone[],
  size: number,
  index: number,
): number {
  let attackTotal = 0
  let defenseTotal = 0
  let attackThreats = 0
  let defenseThreats = 0

  for (const [dx, dy] of DIRECTIONS) {
    const atk = measureLineFromCell(board, size, index, 2, dx, dy)
    const def = measureLineFromCell(board, size, index, 1, dx, dy)
    attackTotal += scoreLineShape(atk.count, atk.openEnds, true)
    defenseTotal += scoreLineShape(def.count, def.openEnds, false)
    if ((atk.count >= 3 && atk.openEnds >= 2) || (atk.count >= 4 && atk.openEnds >= 1)) {
      attackThreats += 1
    }
    if ((def.count >= 3 && def.openEnds >= 2) || (def.count >= 4 && def.openEnds >= 1)) {
      defenseThreats += 1
    }
  }

  const forkBonus = (attackThreats >= 2 ? 32_000 : 0) + (defenseThreats >= 2 ? 26_000 : 0)
  const col = index % size
  const row = Math.floor(index / size)
  const centerBias = -(Math.abs(col - Math.floor(size / 2)) + Math.abs(row - Math.floor(size / 2))) * 2
  return attackTotal + defenseTotal + forkBonus + centerBias
}

function collectCandidateEmpties(board: readonly KyBanStone[], size: number): number[] {
  const occupied: number[] = []
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] !== 0) occupied.push(i)
  }
  if (occupied.length === 0) {
    const mid = Math.floor(size / 2)
    return [mid * size + mid]
  }
  const near = new Set<number>()
  for (const idx of occupied) {
    const c = idx % size
    const r = Math.floor(idx / size)
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        const nc = c + dx
        const nr = r + dy
        if (isInside(nc, nr, size) && board[nr * size + nc] === 0) {
          near.add(nr * size + nc)
        }
      }
    }
  }
  if (near.size > 0) return [...near]
  const fallback: number[] = []
  for (let i = 0; i < board.length; i += 1) {
    if (board[i] === 0) fallback.push(i)
  }
  return fallback
}

export function chooseKyBanAiMove(
  board: readonly KyBanStone[],
  random?: () => number,
  size: number = KY_BAN_BOARD_SIZE,
): number | null {
  const candidates = collectCandidateEmpties(board, size)
  if (candidates.length === 0) return null

  const immediateWin = candidates.find((idx) => formsFiveInRowAt(board, size, idx, 2))
  if (immediateWin !== undefined) return immediateWin

  const immediateBlock = candidates.find((idx) => formsFiveInRowAt(board, size, idx, 1))
  if (immediateBlock !== undefined) return immediateBlock

  let bestScore = -Infinity
  let bestMoves: number[] = []
  for (const idx of candidates) {
    const score = evaluateCandidateCell(board, size, idx)
    if (score > bestScore) {
      bestScore = score
      bestMoves = [idx]
    } else if (score === bestScore) {
      bestMoves.push(idx)
    }
  }
  const pickIdx = Math.floor(normalizeSample(random) * bestMoves.length)
  return bestMoves[pickIdx] ?? bestMoves[0] ?? null
}

export function computeKyBanReward(
  outcome: KyBanMatchOutcome,
  baseRoll01: number = 0.5,
  suppressWuXingGain = false,
): KyBanRewardSummary {
  const safeRoll = Number.isFinite(baseRoll01) ? Math.max(0, Math.min(0.999999, baseRoll01)) : 0.5
  if (outcome === 'player_won') {
    const boostedRoll = Math.min(0.99, Math.max(0.86, safeRoll + 0.45))
    return {
      outcome,
      expGain: KY_BAN_WIN_EXP_GAIN,
      moodRecovery: KY_BAN_WIN_MOOD_RECOVERY,
      masteryDelta: 1,
      wuXingRoll01: Number(boostedRoll.toFixed(4)),
      wuXingBonusEstimate: suppressWuXingGain ? 0 : rollKyBanWuXingGain(boostedRoll),
    }
  }
  if (outcome === 'draw') {
    const drawRoll = Math.min(0.84, Math.max(0.55, safeRoll + 0.15))
    return {
      outcome,
      expGain: KY_BAN_DRAW_EXP_GAIN,
      moodRecovery: KY_BAN_DRAW_MOOD_RECOVERY,
      masteryDelta: 1,
      wuXingRoll01: Number(drawRoll.toFixed(4)),
      wuXingBonusEstimate: suppressWuXingGain ? 0 : rollKyBanWuXingGain(drawRoll),
    }
  }
  if (outcome === 'conceded') {
    return {
      outcome,
      expGain: KY_BAN_BASE_EXP_GAIN,
      moodRecovery: KY_BAN_BASE_MOOD_RECOVERY,
      masteryDelta: 1,
      wuXingRoll01: 0,
      wuXingBonusEstimate: 0,
    }
  }
  const baseRoll = Math.min(0.84, safeRoll)
  return {
    outcome,
    expGain: KY_BAN_BASE_EXP_GAIN,
    moodRecovery: KY_BAN_BASE_MOOD_RECOVERY,
    masteryDelta: 1,
    wuXingRoll01: Number(baseRoll.toFixed(4)),
    wuXingBonusEstimate: suppressWuXingGain ? 0 : rollKyBanWuXingGain(baseRoll),
  }
}

export interface KyBanGomokuSession {
  placePlayerStone(index: number): { readonly ok: boolean; readonly snapshot: KyBanGomokuSnapshot }
  playAiTurn(): { readonly ok: boolean; readonly moveIndex: number | null; readonly snapshot: KyBanGomokuSnapshot }
  concede(): KyBanGomokuSnapshot
  reset(): KyBanGomokuSnapshot
  getSnapshot(): KyBanGomokuSnapshot
  toOutcome(): KyBanMinigameOutcome | null
}

export function createKyBanGomokuSession(options?: {
  readonly random?: () => number
  readonly baseRoll01?: number
  readonly suppressWuXingGain?: boolean
}): KyBanGomokuSession {
  const random = options?.random
  const baseRoll01 = options?.baseRoll01 ?? 0.5
  const suppressWuXingGain = Boolean(options?.suppressWuXingGain)
  let board: KyBanStone[] = Array<KyBanStone>(KY_BAN_CELL_COUNT).fill(0)
  let round = {}
  let status: KyBanMatchStatus = 'playing'
  let turn: KyBanTurn = 'player'
  let lastMove: number | null = null
  let winningLine: KyBanWinningLine | null = null
  let playerMoves = 0
  let aiMoves = 0

  function getSnapshot(): KyBanGomokuSnapshot {
    const reward = status === 'playing' || (playerMoves === 0 && !suppressWuXingGain) ? null : computeKyBanReward(status, baseRoll01, suppressWuXingGain)
    return {
      size: KY_BAN_BOARD_SIZE,
      board: [...board],
      status,
      turn,
      lastMove,
      winningLine: winningLine ? { stone: winningLine.stone, indices: [...winningLine.indices] } : null,
      movesCount: playerMoves + aiMoves,
      playerMoves,
      aiMoves,
      reward,
    }
  }

  function hasEmptyCells(): boolean {
    return board.includes(0)
  }

  return {
    placePlayerStone(index: number) {
      if (status !== 'playing' || turn !== 'player') {
        return { ok: false, snapshot: getSnapshot() }
      }
      if (!Number.isInteger(index) || index < 0 || index >= board.length || board[index] !== 0) {
        return { ok: false, snapshot: getSnapshot() }
      }
      board[index] = 1
      playerMoves += 1
      lastMove = index
      const win = findKyBanWinningLine(board, KY_BAN_BOARD_SIZE)
      if (win && win.stone === 1) {
        winningLine = win
        status = 'player_won'
      } else if (!hasEmptyCells()) {
        status = 'draw'
      } else {
        turn = 'ai'
      }
      return { ok: true, snapshot: getSnapshot() }
    },

    playAiTurn() {
      if (status !== 'playing' || turn !== 'ai') {
        return { ok: false, moveIndex: null, snapshot: getSnapshot() }
      }
      const move = chooseKyBanAiMove(board, random, KY_BAN_BOARD_SIZE)
      if (move === null || board[move] !== 0) {
        status = 'draw'
        turn = 'player'
        return { ok: false, moveIndex: null, snapshot: getSnapshot() }
      }
      board[move] = 2
      aiMoves += 1
      lastMove = move
      const win = findKyBanWinningLine(board, KY_BAN_BOARD_SIZE)
      if (win && win.stone === 2) {
        winningLine = win
        status = 'ai_won'
      } else if (!hasEmptyCells()) {
        status = 'draw'
      } else {
        turn = 'player'
      }
      return { ok: true, moveIndex: move, snapshot: getSnapshot() }
    },

    concede(): KyBanGomokuSnapshot {
      if (status === 'playing') {
        status = 'conceded'
      }
      return getSnapshot()
    },

    reset(): KyBanGomokuSnapshot {
      round = {}
      board = Array<KyBanStone>(KY_BAN_CELL_COUNT).fill(0)
      status = 'playing'
      turn = 'player'
      lastMove = null
      winningLine = null
      playerMoves = 0
      aiMoves = 0
      return getSnapshot()
    },

    getSnapshot,

    toOutcome(): KyBanMinigameOutcome | null {
      if (status === 'playing' || playerMoves === 0) return null
      return results.finish(round, {
        outcome: status,
        movesCount: playerMoves + aiMoves,
        reward: computeKyBanReward(status, baseRoll01, suppressWuXingGain),
      })
    },
  }
}

const results = createResultBook<KyBanMinigameOutcome>()
export const consumeKyBanGomokuResult = results.consume
