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

// Default horizontal core pixels per 3D world meter (overridden per zone when bounded).
export const DEFAULT_WORLD_PX_PER_METER = 46

// Safety border margin inside every zone perimeter (matches MCS NavKernel).
export const WORLD_BORDER_MARGIN_PX = 24

export function computeGroundDistanceMeters(
  a: WorldPoint,
  b: WorldPoint,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
): number {
  const safePx = pxPerMeter > 0 && Number.isFinite(pxPerMeter) ? pxPerMeter : DEFAULT_WORLD_PX_PER_METER
  const dxM = (b.x - a.x) / safePx
  const dzM = (b.y - a.y) / (safePx * WORLD_25D_GROUND_Y_RATIO)
  return Math.hypot(dxM, dzM)
}

export function resolveStandoffPointFromTarget(
  from: WorldPoint,
  target: WorldPoint,
  standoffM: number,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
): WorldPoint {
  const safePx = pxPerMeter > 0 && Number.isFinite(pxPerMeter) ? pxPerMeter : DEFAULT_WORLD_PX_PER_METER
  const dxM = (from.x - target.x) / safePx
  const dzM = (from.y - target.y) / (safePx * WORLD_25D_GROUND_Y_RATIO)
  const distM = Math.hypot(dxM, dzM)
  const ux = distM > 1e-4 ? dxM / distM : -1
  const uz = distM > 1e-4 ? dzM / distM : 0
  return {
    x: target.x + ux * standoffM * safePx,
    y: target.y + uz * standoffM * safePx * WORLD_25D_GROUND_Y_RATIO,
  }
}
