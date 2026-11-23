// 2.5D billboard orientation and orbital sandwich depth solver.

import { affine2DToQuad, decomposeAffine2DToSVD } from '../math/affine2d'
import { EPSILON, clamp, vec3Normalize } from '../math/vecAndAngle'
import {
  createGroundDecalAffine2D,
  project3DPlaneToAffine2D,
  projectWorldToScreen,
  projectWorldVectorToScreen,
} from '../projection/camera25dProjector'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import type {
  Affine2D,
  Camera25DProjectionConfig,
  ChiralitySign,
  ProjectedQuad2D,
  ReadonlyWorldVec3,
  ScreenPoint2D,
  WorldVec3,
} from '../types/spatialTypes'
import type {
  BillboardChiralityMode,
  BillboardDeterminantStatus,
  BillboardSolveRequest25D,
  BillboardUprightOrientation,
  BillboardWorkingState,
  RenderedChiralitySign,
  SolvedBillboardTransform25D,
} from './billboardTypes'
import { solveVelocityStretchedBillboard } from './billboardVelocity25D'

function solveScreenAlignedOrSpherical(
  request: BillboardSolveRequest25D,
  baseScaleX: number,
  baseScaleY: number,
  spin: number,
  chirality: ChiralitySign,
  work: BillboardWorkingState,
): void {
  const { projection, affine2D } = work
  let depthScale = 1
  if (request.mode === 'spherical_camera_facing' && request.depthPerspectiveFactorPer1000Y) {
    const dy = request.worldPosition.y - projection.worldOriginY
    depthScale = clamp(1 + (dy / 1000) * request.depthPerspectiveFactorPer1000Y, 0.5, 2.0)
  }
  const sx = baseScaleX * projection.cameraZoom * depthScale * chirality
  const sy = baseScaleY * projection.cameraZoom * depthScale
  const c = Math.cos(spin)
  const s = Math.sin(spin)
  affine2D.a = c * sx
  affine2D.b = s * sx
  affine2D.c = -s * sy
  affine2D.d = c * sy
  work.foreshortening = 1
  work.hasAnisotropicShear = false
}

function solveAxialCustom3D(
  request: BillboardSolveRequest25D,
  baseScaleX: number,
  baseScaleY: number,
  spin: number,
  chirality: ChiralitySign,
  work: BillboardWorkingState,
): void {
  const { projection, affine2D } = work
  const zoom = projection.cameraZoom
  const axis3D = vec3Normalize(request.customWorldAxis ?? { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: 1 })
  const projAxis = projectWorldVectorToScreen(axis3D, projection)
  const projLen = Math.hypot(projAxis.x, projAxis.y)
  const minFloor = clamp(request.minForeshorteningFloor ?? 0.35, 0.05, 1.5)
  work.foreshortening = Math.max(minFloor, projLen / Math.max(EPSILON, Math.abs(zoom)))

  const dirX = projLen > EPSILON ? projAxis.x / projLen : Math.cos(spin)
  const dirY = projLen > EPSILON ? projAxis.y / projLen : Math.sin(spin)
  const longScale = baseScaleX * zoom * work.foreshortening
  const transScale = baseScaleY * zoom

  affine2D.a = dirX * longScale
  affine2D.b = dirY * longScale
  affine2D.c = -dirY * chirality * transScale
  affine2D.d = dirX * chirality * transScale
  work.hasAnisotropicShear = false
}

function solveTiltedPlane3D(
  request: BillboardSolveRequest25D,
  baseScaleX: number,
  baseScaleY: number,
  spin: number,
  chirality: ChiralitySign,
  work: BillboardWorkingState,
): void {
  const { projection, affine2D } = work
  const basis = request.planeBasis3D
  if (!basis) {
    createGroundDecalAffine2D(
      request.worldPosition,
      spin,
      baseScaleX,
      baseScaleY,
      chirality,
      projection,
      affine2D,
    )
    work.foreshortening = projection.groundYScale
    work.hasAnisotropicShear = true
    return
  }

  const c = Math.cos(spin)
  const s = Math.sin(spin)
  const fx = basis.forward.x * basis.scale.x
  const fy = basis.forward.y * basis.scale.x
  const fz = basis.forward.z * basis.scale.x
  const rx = basis.right.x * basis.scale.y * chirality
  const ry = basis.right.y * basis.scale.y * chirality
  const rz = basis.right.z * basis.scale.y * chirality

  const uWorld: WorldVec3 = {
    x: (fx * c + rx * s) * baseScaleX,
    y: (fy * c + ry * s) * baseScaleX,
    z: (fz * c + rz * s) * baseScaleX,
  }
  const vWorld: WorldVec3 = {
    x: (-fx * s + rx * c) * baseScaleY,
    y: (-fy * s + ry * c) * baseScaleY,
    z: (-fz * s + rz * c) * baseScaleY,
  }
  project3DPlaneToAffine2D(request.worldPosition, uWorld, vWorld, projection, affine2D)
  const uLen = Math.hypot(affine2D.a, affine2D.b)
  work.foreshortening = clamp(uLen / Math.max(EPSILON, baseScaleX * projection.cameraZoom), 0.1, 1.5)
  work.hasAnisotropicShear = true
}

function finalizeSolvedBillboard(
  request: BillboardSolveRequest25D,
  screenPosition: ScreenPoint2D,
  chirality: ChiralitySign,
  work: BillboardWorkingState,
): SolvedBillboardTransform25D {
  const { affine2D, limitationNotes } = work
  const svd = decomposeAffine2DToSVD(affine2D)
  const colU = Math.hypot(affine2D.a, affine2D.b)
  const colV = Math.hypot(affine2D.c, affine2D.d)
  const rotationRad =
    colU > EPSILON ? Math.atan2(affine2D.b, affine2D.a) : Math.atan2(-affine2D.c, affine2D.d)
  const determinant = affine2D.a * affine2D.d - affine2D.b * affine2D.c
  const quadAreaUnit = Math.abs(determinant)
  const isDegenerate = quadAreaUnit <= 1e-6
  const hasWellDefinedChirality = !isDegenerate
  const flipY = determinant < -1e-6

  let renderedChirality: RenderedChiralitySign
  let determinantStatus: BillboardDeterminantStatus
  if (isDegenerate) {
    renderedChirality = 0
    determinantStatus = work.isIntentionalEdgeOnMode
      ? 'intentional_edge_on_degenerate'
      : 'unexpected_degenerate'
    if (!limitationNotes.includes('degenerate_undefined_chirality')) {
      limitationNotes.push('degenerate_undefined_chirality')
    }
  } else if (determinant < 0) {
    renderedChirality = -1
    work.resolvedChirality = -1
    determinantStatus = 'invertible_negative'
  } else {
    renderedChirality = 1
    work.resolvedChirality = 1
    determinantStatus = 'invertible_positive'
  }

  const isUprightOnScreen = affine2D.d >= -1e-9
  const uprightOrientation: BillboardUprightOrientation = isUprightOnScreen
    ? 'upright'
    : work.hysteresisUprightOvershoot
      ? 'hysteresis_overshoot'
      : 'inverted'
  const isBaseChiralityEffectiveInMatrix = work.chiralityMode === 'preserved_in_basis'

  return {
    mode: request.mode,
    screenPosition,
    affine2D,
    svd,
    directTRS: {
      x: affine2D.tx,
      y: affine2D.ty,
      rotationRad,
      scaleX: colU,
      scaleY: flipY ? -colV : colV,
      flipX: false,
      flipY,
    },
    hasAnisotropicShear: work.hasAnisotropicShear,
    foreshortening: work.foreshortening,
    determinant,
    quadAreaUnit,
    forwardAimErrorRad: work.forwardAimErrorRad,
    isDegenerate,
    isIntentionalEdgeOnMode: work.isIntentionalEdgeOnMode,
    determinantStatus,
    hasWellDefinedChirality,
    baseChirality: chirality,
    hemisphereSign: work.hemisphereSign,
    renderedChirality,
    resolvedChirality: work.resolvedChirality,
    chiralityMode: work.chiralityMode,
    isBaseChiralityEffectiveInMatrix,
    matchesRequestedChirality: hasWellDefinedChirality && renderedChirality === chirality,
    requiresMirroredSpriteVariant: !isBaseChiralityEffectiveInMatrix && chirality === -1,
    uprightOrientation,
    isUprightOnScreen,
    isWithinHysteresisBand: work.isWithinHysteresisBand,
    hysteresisUprightOvershoot: work.hysteresisUprightOvershoot,
    limitationNotes,
    state: { hemisphereSign: work.hemisphereSign },
    appliedUprightPolicy: work.appliedUprightPolicy,
    depthSortKey: screenPosition.depthSortKey,
  }
}

export function solveBillboardTransform25D(
  request: BillboardSolveRequest25D,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): SolvedBillboardTransform25D {
  const screenPosition = projectWorldToScreen(request.worldPosition, projection)
  const baseScaleX = request.scaleX ?? 1
  const baseScaleY = request.scaleY ?? baseScaleX
  const spin = request.spinAngleRad ?? 0
  const chirality: ChiralitySign = request.chirality === -1 ? -1 : 1
  const affine2D: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: screenPosition.x, ty: screenPosition.y }

  const work: BillboardWorkingState = {
    affine2D,
    foreshortening: 1,
    hasAnisotropicShear: false,
    forwardAimErrorRad: 0,
    isIntentionalEdgeOnMode: false,
    hemisphereSign: 1,
    resolvedChirality: chirality,
    chiralityMode: 'preserved_in_basis' as BillboardChiralityMode,
    isWithinHysteresisBand: false,
    hysteresisUprightOvershoot: false,
    limitationNotes: [],
    projection,
  }

  switch (request.mode) {
    case 'screen_aligned':
    case 'spherical_camera_facing':
      solveScreenAlignedOrSpherical(request, baseScaleX, baseScaleY, spin, chirality, work)
      break
    case 'axial_vertical_z': {
      affine2D.a = baseScaleX * projection.cameraZoom * projection.groundXScale * chirality
      affine2D.b = 0
      affine2D.c = 0
      affine2D.d = baseScaleY * projection.cameraZoom * projection.elevationZScale
      work.foreshortening = projection.elevationZScale
      break
    }
    case 'axial_custom_3d':
      solveAxialCustom3D(request, baseScaleX, baseScaleY, spin, chirality, work)
      break
    case 'velocity_stretched':
      solveVelocityStretchedBillboard(request, baseScaleX, baseScaleY, spin, chirality, work)
      break
    case 'ground_plane_decal': {
      createGroundDecalAffine2D(
        request.worldPosition,
        spin,
        baseScaleX,
        baseScaleY,
        chirality,
        projection,
        affine2D,
      )
      work.foreshortening = projection.groundYScale
      work.hasAnisotropicShear =
        Math.abs(projection.groundXScale - projection.groundYScale) > 1e-4 &&
        Math.abs(Math.sin(spin * 2)) > 1e-4
      break
    }
    case 'tilted_plane_3d':
      solveTiltedPlane3D(request, baseScaleX, baseScaleY, spin, chirality, work)
      break
  }

  return finalizeSolvedBillboard(request, screenPosition, chirality, work)
}

export function computeBillboardQuad2D(
  solved: SolvedBillboardTransform25D,
  frameWidthPx: number,
  frameHeightPx: number,
  originX = 0.5,
  originY = 0.5,
): ProjectedQuad2D {
  const left = -frameWidthPx * originX
  const right = frameWidthPx * (1 - originX)
  const top = -frameHeightPx * originY
  const bottom = frameHeightPx * (1 - originY)
  return affine2DToQuad(solved.affine2D, left, top, right, bottom)
}

export function computeOrbitalSandwichDepth(
  vfxWorldPos: ReadonlyWorldVec3,
  actorWorldYOrPos: number | ReadonlyWorldVec3,
  actorBaseDepth: number,
  actorLayerBias = 0.6,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): {
  readonly layer: 'behind_actor' | 'in_front_of_actor'
  readonly depthSortKey: number
  readonly relativeWorldY: number
} {
  const actorX = typeof actorWorldYOrPos === 'number' ? vfxWorldPos.x : actorWorldYOrPos.x
  const actorY = typeof actorWorldYOrPos === 'number' ? actorWorldYOrPos : actorWorldYOrPos.y
  const dx = vfxWorldPos.x - actorX
  const dy = vfxWorldPos.y - actorY
  const relativeWorldY =
    -dx * Math.sin(projection.cameraYawRad) + dy * Math.cos(projection.cameraYawRad)
  const isInFront = relativeWorldY >= 0
  const layer = isInFront ? 'in_front_of_actor' : 'behind_actor'
  const signBias = isInFront ? actorLayerBias : -actorLayerBias
  const depthSortKey =
    actorBaseDepth + signBias + relativeWorldY * 0.01 + vfxWorldPos.z * 0.0001
  return { layer, depthSortKey, relativeWorldY }
}
