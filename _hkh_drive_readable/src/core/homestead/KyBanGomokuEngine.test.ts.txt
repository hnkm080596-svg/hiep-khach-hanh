import { describe, expect, it } from 'vitest'
import {
  chooseKyBanAiMove,
  computeKyBanReward,
  createKyBanGomokuSession,
  findKyBanWinningLine,
  KY_BAN_BASE_EXP_GAIN,
  KY_BAN_BASE_MOOD_RECOVERY,
  KY_BAN_BOARD_SIZE,
  KY_BAN_CELL_COUNT,
  KY_BAN_STAR_INDICES,
  KY_BAN_WIN_EXP_GAIN,
  KY_BAN_WIN_MOOD_RECOVERY,
  type KyBanStone,
} from './KyBanGomokuEngine'

function emptyBoard(): KyBanStone[] {
  return Array<KyBanStone>(KY_BAN_CELL_COUNT).fill(0)
}

function idx(row: number, col: number): number {
  return row * KY_BAN_BOARD_SIZE + col
}

describe('KyBanGomokuEngine (15x15 Ngu Tu Ky / Caro)', () => {
  it('initializes a clean 15x15 board with 5 canonical star points', () => {
    const session = createKyBanGomokuSession({ random: () => 0.5 })
    const snap = session.getSnapshot()
    expect(snap.size).toBe(15)
    expect(snap.board).toHaveLength(225)
    expect(snap.status).toBe('playing')
    expect(snap.turn).toBe('player')
    expect(snap.lastMove).toBeNull()
    expect(snap.reward).toBeNull()
    expect(KY_BAN_STAR_INDICES).toEqual([48, 56, 112, 168, 176])
  })

  it('detects 5-in-a-row wins in horizontal, vertical, and both diagonal directions', () => {
    // Horizontal
    const h = emptyBoard()
    for (let c = 3; c < 8; c += 1) h[idx(7, c)] = 1
    expect(findKyBanWinningLine(h)).toEqual({
      stone: 1,
      indices: [idx(7, 3), idx(7, 4), idx(7, 5), idx(7, 6), idx(7, 7)],
    })

    // Vertical
    const v = emptyBoard()
    for (let r = 2; r < 7; r += 1) v[idx(r, 9)] = 2
    expect(findKyBanWinningLine(v)).toEqual({
      stone: 2,
      indices: [idx(2, 9), idx(3, 9), idx(4, 9), idx(5, 9), idx(6, 9)],
    })

    // Main diagonal (\)
    const d1 = emptyBoard()
    for (let k = 0; k < 5; k += 1) d1[idx(4 + k, 4 + k)] = 1
    expect(findKyBanWinningLine(d1)).toEqual({
      stone: 1,
      indices: [idx(4, 4), idx(5, 5), idx(6, 6), idx(7, 7), idx(8, 8)],
    })

    // Anti-diagonal (/)
    const d2 = emptyBoard()
    for (let k = 0; k < 5; k += 1) d2[idx(10 - k, 3 + k)] = 2
    expect(findKyBanWinningLine(d2)).toEqual({
      stone: 2,
      indices: [idx(10, 3), idx(9, 4), idx(8, 5), idx(7, 6), idx(6, 7)],
    })
  })

  it('AI takes immediate 5-in-a-row win, blocks 4-in-a-row, and blocks open-3 threats', () => {
    // 1. Immediate AI win beats player threat.
    const winBoard = emptyBoard()
    winBoard[idx(7, 3)] = 2
    winBoard[idx(7, 4)] = 2
    winBoard[idx(7, 5)] = 2
    winBoard[idx(7, 6)] = 2
    winBoard[idx(5, 3)] = 1
    winBoard[idx(5, 4)] = 1
    winBoard[idx(5, 5)] = 1
    winBoard[idx(5, 6)] = 1
    const winMove = chooseKyBanAiMove(winBoard, () => 0.5)
    expect([idx(7, 2), idx(7, 7)]).toContain(winMove)

    // 2. Immediate block against player 4-in-a-row.
    const block4Board = emptyBoard()
    block4Board[idx(6, 4)] = 1
    block4Board[idx(6, 5)] = 1
    block4Board[idx(6, 6)] = 1
    block4Board[idx(6, 7)] = 1
    block4Board[idx(6, 3)] = 2
    expect(chooseKyBanAiMove(block4Board, () => 0.5)).toBe(idx(6, 8))

    // 3. Urgent block against player open-3 (_ B B B _).
    const open3Board = emptyBoard()
    open3Board[idx(7, 6)] = 1
    open3Board[idx(7, 7)] = 1
    open3Board[idx(7, 8)] = 1
    open3Board[idx(4, 4)] = 2
    const open3Block = chooseKyBanAiMove(open3Board, () => 0.5)
    expect([idx(7, 5), idx(7, 9)]).toContain(open3Block)
  })

  it('tracks player & AI turns, rejects invalid cells, and computes boosted win vs guaranteed base floor rewards', () => {
    const session = createKyBanGomokuSession({ random: () => 0.5, baseRoll01: 0.25 })

    // Invalid out-of-bounds rejected.
    expect(session.placePlayerStone(-1).ok).toBe(false)
    expect(session.placePlayerStone(999).ok).toBe(false)

    // Valid player move at center (7, 7).
    const p1 = session.placePlayerStone(idx(7, 7))
    expect(p1.ok).toBe(true)
    expect(p1.snapshot.turn).toBe('ai')
    expect(p1.snapshot.lastMove).toBe(idx(7, 7))

    // Player cannot place twice before AI moves.
    expect(session.placePlayerStone(idx(7, 8)).ok).toBe(false)

    // AI responds cleanly.
    const ai1 = session.playAiTurn()
    expect(ai1.ok).toBe(true)
    expect(ai1.moveIndex).not.toBeNull()
    expect(ai1.snapshot.turn).toBe('player')
    expect(ai1.snapshot.movesCount).toBe(2)

    // Occupied cell rejected.
    expect(session.placePlayerStone(idx(7, 7)).ok).toBe(false)

    // Concede awards guaranteed base floor (+60 EXP, +14 Mood, +1 amkhi).
    const conceded = session.concede()
    expect(conceded.status).toBe('conceded')
    expect(conceded.reward).toMatchObject({
      outcome: 'conceded',
      expGain: KY_BAN_BASE_EXP_GAIN,
      moodRecovery: KY_BAN_BASE_MOOD_RECOVERY,
      masteryDelta: 1,
    })
    expect(session.toOutcome()?.outcome).toBe('conceded')

    // Compare win vs draw vs loss reward scaling.
    const winReward = computeKyBanReward('player_won', 0.2)
    const drawReward = computeKyBanReward('draw', 0.2)
    const lossReward = computeKyBanReward('ai_won', 0.2)

    expect(winReward.expGain).toBe(KY_BAN_WIN_EXP_GAIN)
    expect(winReward.moodRecovery).toBe(KY_BAN_WIN_MOOD_RECOVERY)
    expect(winReward.wuXingRoll01).toBeGreaterThanOrEqual(0.86)
    expect(winReward.wuXingBonusEstimate).toBe(2)

    expect(drawReward.expGain).toBeGreaterThan(KY_BAN_BASE_EXP_GAIN)
    expect(drawReward.moodRecovery).toBeGreaterThan(KY_BAN_BASE_MOOD_RECOVERY)
    expect(drawReward.wuXingRoll01).toBeGreaterThan(lossReward.wuXingRoll01)

    expect(lossReward.expGain).toBe(KY_BAN_BASE_EXP_GAIN)
    expect(lossReward.moodRecovery).toBe(KY_BAN_BASE_MOOD_RECOVERY)
    expect(lossReward.masteryDelta).toBe(1)

    // Reset restores clean board.
    const resetSnap = session.reset()
    expect(resetSnap.status).toBe('playing')
    expect(resetSnap.movesCount).toBe(0)
  })
})
