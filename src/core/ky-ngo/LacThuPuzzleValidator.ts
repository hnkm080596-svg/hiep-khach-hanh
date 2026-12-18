// Pure 3x3 Lo Shu (Lac Thu) Magic Square validator for Ky Ngo #7A (Bia Da Cuu Cung Trong Suong).
// Zero Vue/Pinia/Three imports (Rule A2); validates exact 1..9 distinct placement with all 8 lines summing to 15.

export const LAC_THU_GRID_SIZE = 9
const LAC_THU_MAGIC_SUM = 15

export type LacThuGrid = readonly (number | null)[]

// All 8 canonical 3x3 Lo Shu solutions (4 rotations x 2 reflections), stored row-major [0..8].
export const CANONICAL_LAC_THU_SOLUTIONS: readonly (readonly number[])[] = [
  [8, 1, 6, 3, 5, 7, 4, 9, 2],
  [6, 1, 8, 7, 5, 3, 2, 9, 4],
  [4, 9, 2, 3, 5, 7, 8, 1, 6],
  [2, 9, 4, 7, 5, 3, 6, 1, 8],
  [8, 3, 4, 1, 5, 9, 6, 7, 2],
  [4, 3, 8, 9, 5, 1, 2, 7, 6],
  [6, 7, 2, 1, 5, 9, 8, 3, 4],
  [2, 7, 6, 9, 5, 1, 4, 3, 8],
] as const

export type LacThuValidationReason =
  | 'invalid_length'
  | 'incomplete_or_out_of_range'
  | 'duplicate_value'
  | 'invalid_magic_sum'

export interface LacThuValidationResult {
  readonly ok: boolean
  readonly reason?: LacThuValidationReason
  readonly rowSums?: readonly [number, number, number]
  readonly colSums?: readonly [number, number, number]
  readonly diagSums?: readonly [number, number]
}

export function validateLacThuGrid(grid: LacThuGrid): LacThuValidationResult {
  if (!Array.isArray(grid) || grid.length !== LAC_THU_GRID_SIZE) {
    return { ok: false, reason: 'invalid_length' }
  }

  const values: number[] = []
  const seen = new Set<number>()
  for (let i = 0; i < LAC_THU_GRID_SIZE; i += 1) {
    const raw = grid[i]
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 9) {
      return { ok: false, reason: 'incomplete_or_out_of_range' }
    }
    if (seen.has(raw)) {
      return { ok: false, reason: 'duplicate_value' }
    }
    seen.add(raw)
    values.push(raw)
  }

  const rowSums: readonly [number, number, number] = [
    values[0]! + values[1]! + values[2]!,
    values[3]! + values[4]! + values[5]!,
    values[6]! + values[7]! + values[8]!,
  ]
  const colSums: readonly [number, number, number] = [
    values[0]! + values[3]! + values[6]!,
    values[1]! + values[4]! + values[7]!,
    values[2]! + values[5]! + values[8]!,
  ]
  const diagSums: readonly [number, number] = [
    values[0]! + values[4]! + values[8]!,
    values[2]! + values[4]! + values[6]!,
  ]

  const allEqual =
    rowSums.every((s) => s === LAC_THU_MAGIC_SUM) &&
    colSums.every((s) => s === LAC_THU_MAGIC_SUM) &&
    diagSums.every((s) => s === LAC_THU_MAGIC_SUM)

  if (!allEqual) {
    return {
      ok: false,
      reason: 'invalid_magic_sum',
      rowSums,
      colSums,
      diagSums,
    }
  }

  return {
    ok: true,
    rowSums,
    colSums,
    diagSums,
  }
}

export function isCompleteLacThuGrid(grid: LacThuGrid): boolean {
  if (!Array.isArray(grid) || grid.length !== LAC_THU_GRID_SIZE) return false
  for (let i = 0; i < LAC_THU_GRID_SIZE; i += 1) {
    const cell = grid[i]
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 1 || cell > 9) {
      return false
    }
  }
  return true
}
