// Pure responsive square-slot bag grid layout solver ported from the canonical measurement model.
// Always fills available container width edge-to-edge using square cells targeting 68px (~8 cols in Equipment Bag, ~14 cols in Storage Bag).

const BAG_GRID_MIN_SLOT_SIZE = 55
const BAG_GRID_MAX_SLOT_SIZE = 90
export const BAG_GRID_TARGET_SLOT_SIZE = 68

export const BAG_GRID_MIN_COLUMNS = 5
export const BAG_GRID_MAX_COLUMNS = 14

export const BAG_GRID_MIN_ROWS = 3
const BAG_GRID_MAX_ROWS = 14

export const BAG_GRID_GAP = 4

export interface BagGridLayout {
  readonly columns: number
  readonly rows: number
  readonly slotSize: number
  readonly gap: number
}

export function calculateBagSlotSize(containerWidth: number, columns: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0 || columns <= 0) {
    return 0
  }
  return Math.max(0, Math.floor((containerWidth - BAG_GRID_GAP * (columns - 1)) / columns))
}

export function calculateBagColumns(containerWidth: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return BAG_GRID_MIN_COLUMNS
  }
  let bestColumns = BAG_GRID_MIN_COLUMNS
  let bestScore = Number.POSITIVE_INFINITY

  for (let columns = BAG_GRID_MIN_COLUMNS; columns <= BAG_GRID_MAX_COLUMNS; columns += 1) {
    const slotSize = calculateBagSlotSize(containerWidth, columns)
    const distance = Math.abs(slotSize - BAG_GRID_TARGET_SLOT_SIZE)
    const inRange = slotSize >= BAG_GRID_MIN_SLOT_SIZE && slotSize <= BAG_GRID_MAX_SLOT_SIZE
    const score = inRange ? distance : distance + 10_000

    if (score < bestScore) {
      bestScore = score
      bestColumns = columns
    }
  }

  return bestColumns
}

export function calculateBagRows(containerHeight: number, slotSize: number): number {
  if (!Number.isFinite(containerHeight) || containerHeight <= 0 || slotSize <= 0) {
    return BAG_GRID_MIN_ROWS
  }
  const fitted = Math.floor((containerHeight + BAG_GRID_GAP) / (slotSize + BAG_GRID_GAP))
  return Math.min(BAG_GRID_MAX_ROWS, Math.max(BAG_GRID_MIN_ROWS, fitted))
}

export function calculateBagGridLayout(containerWidth: number, containerHeight: number): BagGridLayout {
  const columns = calculateBagColumns(containerWidth)
  const slotSize = calculateBagSlotSize(containerWidth, columns)
  const exactSlotSize =
    Number.isFinite(containerWidth) && containerWidth > 0 && columns > 0
      ? Math.max(0, (containerWidth - BAG_GRID_GAP * (columns - 1)) / columns)
      : 0
  const rows = calculateBagRows(containerHeight, exactSlotSize > 0 ? exactSlotSize : slotSize)
  return { columns, rows, slotSize, gap: BAG_GRID_GAP }
}
