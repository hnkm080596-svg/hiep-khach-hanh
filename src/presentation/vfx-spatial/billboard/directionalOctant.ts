// Canonical 8-direction octant resolver with hysteresis deadband.

import { OCTANT_WORLD_YAW_RAD } from '../math/spatialFrame3D'
import { EPSILON, degToRad, shortestAngleDeltaRad, wrapAngleRad } from '../math/vecAndAngle'
import { screenDeltaToWorldYaw } from '../projection/camera25dProjector'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import {
  WORLD_OCTANT_DIRECTIONS,
  type Camera25DProjectionConfig,
  type OctantIndex,
  type WorldOctantDirection,
} from '../types/spatialTypes'

export interface OctantResolutionResult {
  readonly octantIndex: OctantIndex
  readonly directionName: WorldOctantDirection
  readonly octantCenterYawRad: number
  readonly continuousYawRad: number
  readonly residualYawRad: number
  readonly isWestHemisphere: boolean
  readonly isNorthHemisphere: boolean
}

const SECTOR_STEP_RAD = Math.PI * 0.25
const HALF_SECTOR_RAD = Math.PI * 0.125

function buildOctantResult(octantIndex: OctantIndex, continuousYawRad: number): OctantResolutionResult {
  const octantCenterYawRad = OCTANT_WORLD_YAW_RAD[octantIndex]
  const residualYawRad = shortestAngleDeltaRad(octantCenterYawRad, continuousYawRad)
  return {
    octantIndex,
    directionName: WORLD_OCTANT_DIRECTIONS[octantIndex],
    octantCenterYawRad,
    continuousYawRad,
    residualYawRad,
    isWestHemisphere: octantIndex === 5 || octantIndex === 6 || octantIndex === 7,
    isNorthHemisphere: octantIndex === 3 || octantIndex === 4 || octantIndex === 5,
  }
}

export function resolveWorldOctant(
  worldYawRad: number,
  previousOctant?: OctantIndex | null,
  hysteresisMarginDeg = 6.0,
): OctantResolutionResult {
  const yaw = wrapAngleRad(worldYawRad)

  if (previousOctant !== undefined && previousOctant !== null) {
    const prevCenter = OCTANT_WORLD_YAW_RAD[previousOctant]
    const deltaFromPrev = shortestAngleDeltaRad(prevCenter, yaw)
    const holdThresholdRad = HALF_SECTOR_RAD + degToRad(Math.max(0, hysteresisMarginDeg))
    if (Math.abs(deltaFromPrev) <= holdThresholdRad) {
      return buildOctantResult(previousOctant, yaw)
    }
  }

  const rawSteps = Math.round((Math.PI * 0.5 - yaw) / SECTOR_STEP_RAD)
  const octantIndex = (((rawSteps % 8) + 8) % 8) as OctantIndex
  return buildOctantResult(octantIndex, yaw)
}

export function resolveWorldOctantFromScreenDelta(
  dxScreen: number,
  dyScreen: number,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  previousOctant?: OctantIndex | null,
  hysteresisMarginDeg = 6.0,
): OctantResolutionResult {
  if (Math.hypot(dxScreen, dyScreen) <= EPSILON) {
    const fallbackOctant: OctantIndex = previousOctant ?? 0
    return buildOctantResult(fallbackOctant, OCTANT_WORLD_YAW_RAD[fallbackOctant])
  }
  const trueWorldYaw = screenDeltaToWorldYaw(dxScreen, dyScreen, projection)
  return resolveWorldOctant(trueWorldYaw, previousOctant, hysteresisMarginDeg)
}
