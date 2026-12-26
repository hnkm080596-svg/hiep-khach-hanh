import { describe, expect, it } from 'vitest'
import {
  arePlotsOrthogonalAdjacent,
  CANH_NONG_BOARD_SIZE,
  CANH_NONG_COLS,
  CANH_NONG_ROWS,
  createCanhNongSickleSession,
  rollCanhNongRewards,
} from './CanhNongSickleEngine'

describe('CanhNongSickleEngine v3.8 ("Nhat But Dien Canh" 6x5 One-Stroke Hamiltonian Path Puzzle)', () => {
  it('generates guaranteed-solvable 6x5 boards with stone obstacles and wins on 1 unbroken stroke', () => {
    expect(CANH_NONG_COLS).toBe(6)
    expect(CANH_NONG_ROWS).toBe(5)
    expect(CANH_NONG_BOARD_SIZE).toBe(30)

    const session = createCanhNongSickleSession({ poolId: 'wine_grain', masteryScore: 120, random: () => 0.37 })
    const initial = session.getSnapshot()
    expect(initial.totalCropCells).toBeGreaterThanOrEqual(23)
    expect(initial.totalCropCells).toBeLessThanOrEqual(25)
    expect(initial.board.filter((k) => k === 'stone').length).toBe(30 - initial.totalCropCells)
    expect(initial.path).toEqual([initial.startIndex])

    for (let i = 1; i < initial.solutionPath.length; i += 1) {
      expect(arePlotsOrthogonalAdjacent(initial.solutionPath[i - 1]!, initial.solutionPath[i]!)).toBe(true)
      expect(session.stepTo(initial.solutionPath[i]!).ok).toBe(true)
    }
    const done = session.getSnapshot()
    expect(done.status).toBe('completed')
    expect(done.estimatedGrade).toBe('perfect')
  })
  it('supports 1-step undo, resetPath grade downgrade, timeout real defeat, and pure pool rewards', () => {
    const session = createCanhNongSickleSession({ poolId: 'silk', masteryScore: 180, random: () => 0.18 })
    const sol = session.getSnapshot().solutionPath
    expect(session.stepTo(sol[1]!).action).toBe('advance')
    expect(session.stepTo(sol[0]!).action).toBe('undo')
    expect(session.getSnapshot().path).toEqual([sol[0]])

    expect(session.stepTo(sol[1]!).ok).toBe(true)
    expect(session.resetPath()).toBe(true)
    expect(session.getSnapshot().estimatedGrade).toBe('good')

    const timedOut = createCanhNongSickleSession({ poolId: 'wine_grain', random: () => 0.5 })
    expect(timedOut.stepTime(40_500).status).toBe('lost')
    expect(timedOut.toOutcome()?.grade).toBeNull()

    const rewards = rollCanhNongRewards({
      poolId: 'silk',
      masteryScore: 200,
      grade: 'perfect',
      harvestedByMaterial: { to_tam: 12, lua_tuyet: 6 },
      hoanhTaoBursts: 2,
      rng: () => 0.1,
    })
    expect((rewards.to_tam ?? 0) + (rewards.lua_tuyet ?? 0)).toBeGreaterThanOrEqual(14)
    expect(rewards.to_bang_tam).toBe(1)
  })
})
