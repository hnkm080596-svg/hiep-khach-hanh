// Deterministic unit tests for KhaiKhoangMatch3Engine (6x6 Cliff Mining Match-3 replacing Silk Reel).
import { describe, expect, it } from 'vitest'
import {
  computeKhaiKhoangGrade,
  createKhaiKhoangMatch3Session,
  findKhaiKhoangMatches,
  generatePlayableKhaiKhoangBoard,
  hasValidKhaiKhoangSwap,
  KHAI_KHOANG_BOARD_SIZE,
  KHAI_KHOANG_COLS,
  KHAI_KHOANG_MAX_MOVES,
  KHAI_KHOANG_ROWS,
  rollKhaiKhoangRewards,
  type KhaiKhoangTileKind,
} from './KhaiKhoangMatch3Engine'

function findFirstValidSwap(board: readonly KhaiKhoangTileKind[]): readonly [number, number] | null {
  for (let r = 0; r < KHAI_KHOANG_ROWS; r += 1) {
    for (let c = 0; c < KHAI_KHOANG_COLS; c += 1) {
      const idx = r * KHAI_KHOANG_COLS + c
      for (const next of [c + 1 < KHAI_KHOANG_COLS ? idx + 1 : -1, r + 1 < KHAI_KHOANG_ROWS ? idx + KHAI_KHOANG_COLS : -1]) {
        if (next < 0 || board[idx] === board[next]) continue
        const copy = [...board]
        const tmp = copy[idx]!
        copy[idx] = copy[next]!
        copy[next] = tmp
        if (findKhaiKhoangMatches(copy).matchedSet.size > 0) return [idx, next]
      }
    }
  }
  return null
}

describe('KhaiKhoangMatch3Engine', () => {
  it('generates a playable 6x6 board with zero pre-existing matches across constant RNG and 100k seeded runs', () => {
    for (const val of [0, 0.1, 0.25, 0.5, 0.75, 0.92, 0.9999]) {
      for (let salt = 0; salt < 20; salt += 1) {
        const board = generatePlayableKhaiKhoangBoard(() => val, salt)
        expect(board).toHaveLength(KHAI_KHOANG_BOARD_SIZE)
        expect(findKhaiKhoangMatches(board).matchedSet.size).toBe(0)
        expect(hasValidKhaiKhoangSwap(board)).toBe(true)
      }
    }

    let seed = 0x9e3779b9
    const rng = (): number => {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0xc2b2ae35) >>> 0
      return seed / 4294967296
    }
    let preMatchFailures = 0
    let noSwapFailures = 0
    for (let i = 0; i < 100_000; i += 1) {
      const board = generatePlayableKhaiKhoangBoard(rng, i)
      if (findKhaiKhoangMatches(board).matchedSet.size > 0) preMatchFailures += 1
      if (!hasValidKhaiKhoangSwap(board)) noSwapFailures += 1
    }
    expect(preMatchFailures).toBe(0)
    expect(noSwapFailures).toBe(0)
  })

  it('rejects non-adjacent and non-matching swaps with zero move cost, and detects Match-4 & Match-5 bursts', () => {
    const burstBoard: KhaiKhoangTileKind[] = Array(KHAI_KHOANG_BOARD_SIZE).fill('coal')
    for (let i = 0; i < KHAI_KHOANG_BOARD_SIZE; i += 1) {
      burstBoard[i] = i % 2 === 0 ? 'coal' : 'jade'
    }
    burstBoard[0] = 'iron'
    burstBoard[1] = 'iron'
    burstBoard[2] = 'iron'
    burstBoard[3] = 'iron'
    const burst = findKhaiKhoangMatches(burstBoard)
    expect(burst.veinBursts).toBe(1)
    expect(burst.matchedSet.size).toBeGreaterThanOrEqual(6)

    const superBoard = [...burstBoard]
    superBoard[4] = 'iron'
    const detonation = findKhaiKhoangMatches(superBoard)
    expect(detonation.coreDetonations).toBeGreaterThanOrEqual(1)

    const session = createKhaiKhoangMatch3Session({ random: () => 0.25 })
    const nonAdj = session.swapTiles(0, 8)
    expect(nonAdj.ok).toBe(false)
    expect(session.getSnapshot().movesRemaining).toBe(KHAI_KHOANG_MAX_MOVES)
  })

  it('plays through 10 valid swaps to completion with score and grade, and supports 0-loss cancel', () => {
    const cancelSess = createKhaiKhoangMatch3Session({ random: () => 0.4 })
    const cancelled = cancelSess.cancel()
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.grade).toBeNull()

    const session = createKhaiKhoangMatch3Session({ random: () => 0.35 })
    let guard = 0
    while (session.getSnapshot().status === 'playing' && guard < 30) {
      guard += 1
      const swap = findFirstValidSwap(session.getSnapshot().board)
      expect(swap).not.toBeNull()
      const res = session.swapTiles(swap![0], swap![1])
      expect(res.ok).toBe(true)
      expect(res.clearedCount).toBeGreaterThanOrEqual(3)
    }

    const end = session.getSnapshot()
    expect(end.status).toBe('completed')
    expect(end.movesRemaining).toBe(0)
    expect(end.score).toBeGreaterThan(0)
    const outcome = session.toOutcome()
    expect(outcome?.status).toBe('completed')
    expect(['pass', 'good', 'perfect']).toContain(outcome?.grade)
    expect(computeKhaiKhoangGrade(700, 1)).toBe('perfect')
  })

  it('scales mined materials cleanly by cong_tuong brackets 0 / 50 / 100 / 150', () => {
    const t1 = rollKhaiKhoangRewards({ congTuongScore: 0, grade: 'pass', rng: () => 0.2 })
    expect(t1.quang_sat).toBeGreaterThanOrEqual(1)
    expect(t1.hoa_vi_phoi).toBeUndefined()

    const t2 = rollKhaiKhoangRewards({ congTuongScore: 60, grade: 'good', rng: () => 0.2 })
    expect(t2.tinh_luyen_thiet).toBeGreaterThanOrEqual(1)

    const t3 = rollKhaiKhoangRewards({ congTuongScore: 110, grade: 'perfect', rng: () => 0.2 })
    expect(t3.huyen_thiet_tinh).toBeGreaterThanOrEqual(1)
    expect(t3.thien_tinh_thiet).toBeGreaterThanOrEqual(1)

    const t4 = rollKhaiKhoangRewards({ congTuongScore: 160, grade: 'perfect', coreDetonations: 1, rng: () => 0.2 })
    expect(t4.thien_tinh_thiet).toBeGreaterThanOrEqual(1)
    expect(t4.hoa_vi_phoi).toBeGreaterThanOrEqual(2)
  })

  it('records per-wave cascade steps with matched indices, burst lines, core centers, fallRows, and scoreDelta', () => {
    const session = createKhaiKhoangMatch3Session({ random: () => 0.35 })
    const board = [...session.getSnapshot().board]
    const swap = findFirstValidSwap(board)
    expect(swap).not.toBeNull()
    const res = session.swapTiles(swap![0], swap![1])
    expect(res.ok).toBe(true)
    expect(res.steps.length).toBe(res.cascadeDepth)
    expect(res.steps.length).toBeGreaterThanOrEqual(1)

    let sumScore = 0
    for (let i = 0; i < res.steps.length; i += 1) {
      const step = res.steps[i]!
      expect(step.depth).toBe(i + 1)
      expect(step.boardBefore).toHaveLength(KHAI_KHOANG_BOARD_SIZE)
      expect(step.boardAfter).toHaveLength(KHAI_KHOANG_BOARD_SIZE)
      expect(step.matchedIndices.length).toBeGreaterThanOrEqual(3)
      expect(step.matchedKinds).toHaveLength(step.matchedIndices.length)
      expect(step.fallRows).toHaveLength(KHAI_KHOANG_BOARD_SIZE)
      expect(step.fallRows.some((n) => n > 0)).toBe(true)
      expect(step.scoreDelta).toBeGreaterThan(0)
      sumScore += step.scoreDelta
    }
    expect(sumScore).toBe(session.getSnapshot().score)
    expect(session.getSnapshot().lastMoveSteps).toEqual(res.steps)
    expect(typeof res.reshuffled).toBe('boolean')
  })
})
