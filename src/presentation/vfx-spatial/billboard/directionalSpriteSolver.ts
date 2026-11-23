// Multi-topology directional sprite variant solver for 2.5D spatial VFX.

import { decomposeAffine2DToSVD } from '../math/affine2d'
import { OCTANT_WORLD_YAW_RAD } from '../math/spatialFrame3D'
import { EPSILON, clamp, degToRad, shortestAngleDeltaRad, wrapAngleRad } from '../math/vecAndAngle'
import { createGroundDecalAffine2D, projectWorldToScreen } from '../projection/camera25dProjector'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import {
  WORLD_OCTANT_DIRECTIONS,
  type Affine2D,
  type Affine2DSvdDecomposition,
  type Camera25DProjectionConfig,
  type ChiralitySign,
  type OctantIndex,
  type ReadonlyWorldVec3,
  type ScreenPoint2D,
  type WorldOctantDirection,
} from '../types/spatialTypes'
import { resolveWorldOctant } from './directionalOctant'

export type DirectionalAssetTopology =
  | 'octant_8way'
  | 'symmetric_5way'
  | 'cardinal_4way'
  | 'east_side_profile_1way'
  | 'top_down_planar_1way'
  | 'sparse_custom'

export type MissingViewFallbackPolicy =
  | 'sagittal_vertical_affine2d'
  | 'velocity_stretched_upright'
  | 'paper_flip_affine2d'
  | 'require_north_south_art'
  | 'nearest_authored_plus_residual'
  | 'ground_planar_affine2d'

export interface DirectionalSpriteDescriptor {
  readonly id: string
  readonly topology: DirectionalAssetTopology
  readonly authoredOctants?: readonly OctantIndex[]
  readonly fallbackPolicy?: MissingViewFallbackPolicy
  readonly hasAsymmetricChirality?: boolean
  readonly hasBakedVerticalLighting?: boolean
  readonly minSagittalHorizontalScale?: number
  readonly hysteresisDeg?: number
}

export interface ResolvedDirectionalSpriteTransform25D {
  readonly selectedAuthoredOctant: OctantIndex
  readonly selectedDirectionName: WorldOctantDirection
  readonly isExactAuthoredView: boolean
  readonly appliedFallback: 'none' | MissingViewFallbackPolicy | 'east_west_mirror'
  readonly chirality: ChiralitySign
  readonly residualYawRad: number
  readonly forwardAimDeviationRad?: number
  readonly requiresDedicatedNorthSouthArt?: boolean
  readonly affine2D: Affine2D
  readonly svd: Affine2DSvdDecomposition
  readonly screenPosition: ScreenPoint2D
  readonly approximationNotes: readonly string[]
}

const HALF_SECTOR_RAD = Math.PI * 0.125

const SYMMETRIC_5WAY_MIRROR_MAP: Readonly<Record<OctantIndex, { source: OctantIndex; mirror: boolean }>> = {
  0: { source: 0, mirror: false },
  1: { source: 1, mirror: false },
  2: { source: 2, mirror: false },
  3: { source: 3, mirror: false },
  4: { source: 4, mirror: false },
  5: { source: 3, mirror: true },
  6: { source: 2, mirror: true },
  7: { source: 1, mirror: true },
}

function resolveEastSideProfile(
  descriptor: DirectionalSpriteDescriptor,
  screenPosition: ScreenPoint2D,
  worldYawRad: number,
  baseScaleX: number,
  baseScaleY: number,
  projection: Camera25DProjectionConfig,
  previousChirality?: ChiralitySign | null,
): ResolvedDirectionalSpriteTransform25D {
  const zoom = projection.cameraZoom
  const notes: string[] = []
  const policy = descriptor.fallbackPolicy ?? 'sagittal_vertical_affine2d'
  const localYaw = worldYawRad - projection.cameraYawRad
  const cosYaw = Math.cos(localYaw)
  const sinYaw = Math.sin(localYaw)
  const hystSin = Math.sin(degToRad(clamp(descriptor.hysteresisDeg ?? 4.0, 0, 22.5)))

  let chirality: ChiralitySign = cosYaw < -1e-6 ? -1 : 1
  if (previousChirality === 1) {
    chirality = cosYaw < -hystSin ? -1 : 1
  } else if (previousChirality === -1) {
    chirality = cosYaw > hystSin ? 1 : -1
  }

  const minSagittal = clamp(descriptor.minSagittalHorizontalScale ?? 0.42, 0.2, 1.0)
  const trueForwardX = projection.groundXScale * cosYaw + projection.obliqueShearX * sinYaw
  const trueForwardY = projection.groundYScale * sinYaw

  if (policy === 'sagittal_vertical_affine2d' || policy === 'require_north_south_art') {
    const clampedAbsX = Math.max(minSagittal * projection.groundXScale, Math.abs(trueForwardX))
    const uScreenX = chirality * clampedAbsX * baseScaleX * zoom
    const uScreenY = trueForwardY * baseScaleX * zoom
    const vScreenY = projection.elevationZScale * baseScaleY * zoom
    const forwardAimDeviationRad = wrapAngleRad(
      Math.atan2(uScreenY, uScreenX) - Math.atan2(trueForwardY, trueForwardX),
    )
    const isEdgeOnZone = Math.abs(cosYaw) < minSagittal
    if (isEdgeOnZone) {
      notes.push(`Near-N/S sagittal edge-on zone (|cos(yaw)|=${Math.abs(cosYaw).toFixed(2)}).`)
    }
    const affine2D: Affine2D = {
      a: uScreenX,
      b: uScreenY,
      c: 0,
      d: vScreenY,
      tx: screenPosition.x,
      ty: screenPosition.y,
    }
    return {
      selectedAuthoredOctant: 2,
      selectedDirectionName: 'east',
      isExactAuthoredView: Math.abs(worldYawRad) < 0.1,
      appliedFallback: policy,
      chirality,
      residualYawRad: worldYawRad,
      forwardAimDeviationRad,
      requiresDedicatedNorthSouthArt: policy === 'require_north_south_art' && isEdgeOnZone,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      screenPosition,
      approximationNotes: notes,
    }
  }

  if (policy === 'paper_flip_affine2d') {
    const affine2D: Affine2D = {
      a: trueForwardX * baseScaleX * zoom,
      b: trueForwardY * baseScaleX * zoom,
      c: 0,
      d: projection.elevationZScale * baseScaleY * zoom,
      tx: screenPosition.x,
      ty: screenPosition.y,
    }
    return {
      selectedAuthoredOctant: 2,
      selectedDirectionName: 'east',
      isExactAuthoredView: Math.abs(worldYawRad) < 0.1,
      appliedFallback: 'paper_flip_affine2d',
      chirality,
      residualYawRad: worldYawRad,
      forwardAimDeviationRad: 0,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      screenPosition,
      approximationNotes: notes,
    }
  }

  const rawLen = Math.hypot(trueForwardX, trueForwardY)
  const projLen = Math.max(minSagittal, rawLen)
  const dirX = rawLen > EPSILON ? trueForwardX / rawLen : 1
  const dirY = rawLen > EPSILON ? trueForwardY / rawLen : 0
  const perpSign: ChiralitySign = descriptor.hasBakedVerticalLighting ? chirality : 1
  const affine2D: Affine2D = {
    a: dirX * projLen * baseScaleX * zoom,
    b: dirY * projLen * baseScaleX * zoom,
    c: -dirY * perpSign * baseScaleY * zoom * projection.elevationZScale,
    d: dirX * perpSign * baseScaleY * zoom * projection.elevationZScale,
    tx: screenPosition.x,
    ty: screenPosition.y,
  }
  return {
    selectedAuthoredOctant: 2,
    selectedDirectionName: 'east',
    isExactAuthoredView: false,
    appliedFallback: 'velocity_stretched_upright',
    chirality: perpSign,
    residualYawRad: worldYawRad,
    forwardAimDeviationRad: 0,
    affine2D,
    svd: decomposeAffine2DToSVD(affine2D),
    screenPosition,
    approximationNotes: notes,
  }
}

function resolveSparseOrCardinalVariant(
  descriptor: DirectionalSpriteDescriptor,
  screenPosition: ScreenPoint2D,
  worldYawRad: number,
  baseScaleX: number,
  baseScaleY: number,
  projection: Camera25DProjectionConfig,
  octantName: WorldOctantDirection,
): ResolvedDirectionalSpriteTransform25D {
  const authoredList: readonly OctantIndex[] =
    descriptor.authoredOctants && descriptor.authoredOctants.length > 0
      ? descriptor.authoredOctants
      : descriptor.topology === 'cardinal_4way'
        ? [0, 2, 4, 6]
        : [0, 1, 2, 3]

  let bestOctant: OctantIndex = authoredList[0] ?? 0
  let bestMirror = false
  let bestAbsDelta = Infinity
  let bestSignedResidual = 0

  for (const candidate of authoredList) {
    const centerDirect = OCTANT_WORLD_YAW_RAD[candidate]
    const deltaDirect = shortestAngleDeltaRad(centerDirect, worldYawRad)
    if (Math.abs(deltaDirect) < bestAbsDelta) {
      bestAbsDelta = Math.abs(deltaDirect)
      bestOctant = candidate
      bestMirror = false
      bestSignedResidual = deltaDirect
    }
    const centerMirrored = wrapAngleRad(Math.PI - centerDirect)
    const deltaMirrored = shortestAngleDeltaRad(centerMirrored, worldYawRad)
    if (Math.abs(deltaMirrored) + 1e-4 < bestAbsDelta) {
      bestAbsDelta = Math.abs(deltaMirrored)
      bestOctant = candidate
      bestMirror = true
      bestSignedResidual = deltaMirrored
    }
  }

  const chirality: ChiralitySign = bestMirror ? -1 : 1
  const isExact = bestAbsDelta <= HALF_SECTOR_RAD + 1e-3 && !bestMirror
  const residualToApply = bestAbsDelta > 1e-3 ? bestSignedResidual : 0
  const notes: string[] = []
  if (Math.abs(residualToApply) > 0.05) {
    notes.push(`Compensated missing view for ${octantName} from ${WORLD_OCTANT_DIRECTIONS[bestOctant]}.`)
  }

  const zoom = projection.cameraZoom
  const sx = baseScaleX * zoom * chirality
  const sy = baseScaleY * zoom * projection.elevationZScale
  const affine2D: Affine2D = {
    a: Math.cos(residualToApply) * sx,
    b: Math.sin(residualToApply) * projection.groundYScale * Math.abs(sx),
    c: 0,
    d: sy,
    tx: screenPosition.x,
    ty: screenPosition.y,
  }

  return {
    selectedAuthoredOctant: bestOctant,
    selectedDirectionName: WORLD_OCTANT_DIRECTIONS[bestOctant],
    isExactAuthoredView: isExact,
    appliedFallback: isExact ? 'none' : 'nearest_authored_plus_residual',
    chirality,
    residualYawRad: residualToApply,
    affine2D,
    svd: decomposeAffine2DToSVD(affine2D),
    screenPosition,
    approximationNotes: notes,
  }
}

export function resolveDirectionalSpriteVariant(
  descriptor: DirectionalSpriteDescriptor,
  worldPosition: ReadonlyWorldVec3,
  worldYawRad: number,
  baseScaleX = 1,
  baseScaleY = baseScaleX,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  previousOctant?: OctantIndex | null,
  previousChirality?: ChiralitySign | null,
): ResolvedDirectionalSpriteTransform25D {
  const octant = resolveWorldOctant(worldYawRad, previousOctant, descriptor.hysteresisDeg ?? 4.0)
  const screenPosition = projectWorldToScreen(worldPosition, projection)
  const zoom = projection.cameraZoom

  if (descriptor.topology === 'octant_8way') {
    const affine2D: Affine2D = {
      a: baseScaleX * zoom,
      b: 0,
      c: 0,
      d: baseScaleY * zoom * projection.elevationZScale,
      tx: screenPosition.x,
      ty: screenPosition.y,
    }
    return {
      selectedAuthoredOctant: octant.octantIndex,
      selectedDirectionName: octant.directionName,
      isExactAuthoredView: true,
      appliedFallback: 'none',
      chirality: 1,
      residualYawRad: octant.residualYawRad,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      screenPosition,
      approximationNotes: [],
    }
  }

  if (descriptor.topology === 'symmetric_5way') {
    const mapped = SYMMETRIC_5WAY_MIRROR_MAP[octant.octantIndex]
    const chirality: ChiralitySign = mapped.mirror ? -1 : 1
    const notes =
      mapped.mirror && descriptor.hasAsymmetricChirality
        ? ['Asymmetric chirality mirrored on West hemisphere.']
        : []
    const affine2D: Affine2D = {
      a: baseScaleX * zoom * chirality,
      b: 0,
      c: 0,
      d: baseScaleY * zoom * projection.elevationZScale,
      tx: screenPosition.x,
      ty: screenPosition.y,
    }
    return {
      selectedAuthoredOctant: mapped.source,
      selectedDirectionName: WORLD_OCTANT_DIRECTIONS[mapped.source],
      isExactAuthoredView: !mapped.mirror,
      appliedFallback: mapped.mirror ? 'east_west_mirror' : 'none',
      chirality,
      residualYawRad: octant.residualYawRad,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      screenPosition,
      approximationNotes: notes,
    }
  }

  if (
    descriptor.topology === 'top_down_planar_1way' ||
    descriptor.fallbackPolicy === 'ground_planar_affine2d'
  ) {
    const affine2D = createGroundDecalAffine2D(
      worldPosition,
      worldYawRad,
      baseScaleX,
      baseScaleY,
      1,
      projection,
    )
    return {
      selectedAuthoredOctant: 2,
      selectedDirectionName: 'east',
      isExactAuthoredView: false,
      appliedFallback: 'ground_planar_affine2d',
      chirality: 1,
      residualYawRad: worldYawRad,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      screenPosition,
      approximationNotes: [],
    }
  }

  if (descriptor.topology === 'east_side_profile_1way') {
    return resolveEastSideProfile(
      descriptor,
      screenPosition,
      worldYawRad,
      baseScaleX,
      baseScaleY,
      projection,
      previousChirality,
    )
  }

  return resolveSparseOrCardinalVariant(
    descriptor,
    screenPosition,
    worldYawRad,
    baseScaleX,
    baseScaleY,
    projection,
    octant.directionName,
  )
}
