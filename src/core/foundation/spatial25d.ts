// Spatial 2.5D coordinates, compass directions, and projection constants.

export interface WorldPoint {
  readonly x: number
  readonly y: number
}

export type WorldDirection =
  | 'north'
  | 'north-east'
  | 'east'
  | 'south-east'
  | 'south'
  | 'south-west'
  | 'west'
  | 'north-west'

export const COMPASS_DIRECTIONS = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
] as const

export type CompassDirection = (typeof COMPASS_DIRECTIONS)[number]

// 2.5D oblique projection Y-foreshortening ratio.
export const WORLD_25D_GROUND_Y_RATIO = 0.62

// Safety border margin inside every zone perimeter (matches MCS NavKernel).
export const WORLD_BORDER_MARGIN_PX = 24
