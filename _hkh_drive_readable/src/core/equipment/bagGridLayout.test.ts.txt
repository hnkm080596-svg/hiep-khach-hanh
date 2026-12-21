import { describe, expect, it } from 'vitest'
import {
  BAG_GRID_GAP,
  BAG_GRID_MAX_COLUMNS,
  BAG_GRID_MIN_COLUMNS,
  BAG_GRID_MIN_ROWS,
  calculateBagColumns,
  calculateBagGridLayout,
  calculateBagRows,
  calculateBagSlotSize,
} from './bagGridLayout'

describe('bagGridLayout pure measurement solver', () => {
  it('fills Equipment Bag (~577x390) with 8 columns x 5 rows of ~68px square slots', () => {
    const layout = calculateBagGridLayout(577, 390)
    expect(layout.columns).toBe(8)
    expect(layout.rows).toBe(5)
    expect(layout.slotSize).toBe(68)
    expect(layout.gap).toBe(BAG_GRID_GAP)
    const occupiedWidth = layout.columns * layout.slotSize + (layout.columns - 1) * layout.gap
    expect(occupiedWidth).toBeGreaterThanOrEqual(570)
    expect(occupiedWidth).toBeLessThanOrEqual(577)
  })

  it('fills full-width Storage Bag (~1005x363) with 14 columns x 5 rows of ~68px square slots matching Equipment Bag', () => {
    const layout = calculateBagGridLayout(1005, 363)
    expect(layout.columns).toBe(14)
    expect(layout.rows).toBe(5)
    expect(layout.slotSize).toBe(68)
    const occupiedWidth = layout.columns * layout.slotSize + (layout.columns - 1) * layout.gap
    expect(occupiedWidth).toBe(1004)
    const occupiedHeight = layout.rows * layout.slotSize + (layout.rows - 1) * layout.gap
    expect(occupiedHeight).toBeLessThanOrEqual(363)
  })

  it('clamps columns and rows cleanly on extreme narrow, ultrawide, and invalid inputs', () => {
    expect(calculateBagColumns(240)).toBe(BAG_GRID_MIN_COLUMNS)
    expect(calculateBagColumns(1800)).toBe(BAG_GRID_MAX_COLUMNS)
    expect(calculateBagSlotSize(0, 8)).toBe(0)
    expect(calculateBagSlotSize(500, 0)).toBe(0)
    expect(calculateBagRows(0, 68)).toBe(BAG_GRID_MIN_ROWS)
    expect(calculateBagRows(120, 68)).toBe(BAG_GRID_MIN_ROWS)
    expect(calculateBagGridLayout(Number.NaN, -100)).toEqual({
      columns: BAG_GRID_MIN_COLUMNS,
      rows: BAG_GRID_MIN_ROWS,
      slotSize: 0,
      gap: BAG_GRID_GAP,
    })
  })

  it('uses exact fractional CSS cell height for row fitting so rendered grid never clips vertically', () => {
    // Width 579 -> 8 cols: floor size = 68, exact CSS cell size = (579 - 28) / 8 = 68.875.
    // At height 358: 5 * 68 + 16 = 356 (would falsely fit if floored), while 5 * 68.875 + 16 = 360.375 > 358 (would clip).
    const layout = calculateBagGridLayout(579, 358)
    expect(layout.columns).toBe(8)
    const exactCell = (579 - BAG_GRID_GAP * (layout.columns - 1)) / layout.columns
    expect(layout.rows * exactCell + (layout.rows - 1) * BAG_GRID_GAP).toBeLessThanOrEqual(358)
    expect(layout.rows).toBe(4)
  })
})
