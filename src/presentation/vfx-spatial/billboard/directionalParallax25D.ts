// View-dependent stacked parallax slices and sprite recoverability classifier.

import { decomposeAffine2DToSVD } from '../math/affine2d'
import { createSpatialFrame3D, localPointToWorld } from '../math/spatialFrame3D'
import { projectWorldToScreen } from '../projection/camera25dProjector'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import type {
  Affine2D,
  Affine2DSvdDecomposition,
  Camera25DProjectionConfig,
  ChiralitySign,
  ReadonlyWorldVec3,
  ScreenPoint2D,
} from '../types/spatialTypes'
import type {
  DirectionalSpriteDescriptor,
  MissingViewFallbackPolicy,
} from './directionalSpriteSolver'

export interface ParallaxSliceSpec3D {
  readonly sliceId: string
  readonly forwardOffsetX: number
  readonly lateralOffsetY?: number
  readonly verticalOffsetZ?: number
  readonly scaleMultiplier?: number
  readonly alphaMultiplier?: number
}

export interface ProjectedParallaxSlice25D {
  readonly sliceId: string
  readonly worldPosition: ReadonlyWorldVec3
  readonly screenPosition: ScreenPoint2D
  readonly affine2D: Affine2D
  readonly svd: Affine2DSvdDecomposition
  readonly scaleMultiplier: number
  readonly alphaMultiplier: number
  readonly renderOrderIndex: number
  readonly depthSortKey: number
}

export function computeStackedParallaxSlices25D(
  slices: readonly ParallaxSliceSpec3D[],
  originWorld: ReadonlyWorldVec3,
  worldYawRad: number,
  pitchRad = 0,
  rollRad = 0,
  chirality: ChiralitySign = 1,
  baseScale = 1,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): readonly ProjectedParallaxSlice25D[] {
  const frame = createSpatialFrame3D({
    origin: originWorld,
    yawRad: worldYawRad,
    pitchRad,
    rollRad,
    chirality,
  })
  const zoom = projection.cameraZoom
  const localYaw = worldYawRad - projection.cameraYawRad
  const cosYaw = Math.cos(localYaw)
  const sinYaw = Math.sin(localYaw)
  const signX: ChiralitySign = cosYaw < 0 ? -1 : 1

  const evaluated = slices.map((slice, idx) => {
    const worldPos = localPointToWorld(frame, {
      x: slice.forwardOffsetX,
      y: slice.lateralOffsetY ?? 0,
      z: slice.verticalOffsetZ ?? 0,
    })
    const screenPos = projectWorldToScreen(worldPos, projection)
    const sliceScale = baseScale * (slice.scaleMultiplier ?? 1)
    const horizScale = Math.max(0.55, Math.abs(cosYaw) * 0.7 + 0.3) * sliceScale * zoom
    const affine2D: Affine2D = {
      a: signX * horizScale,
      b: sinYaw * projection.groundYScale * sliceScale * zoom * 0.45,
      c: 0,
      d: sliceScale * zoom * projection.elevationZScale,
      tx: screenPos.x,
      ty: screenPos.y,
    }
    const viewDepthKey =
      screenPos.depthSortKey + slice.forwardOffsetX * Math.sin(localYaw) * 0.05 + idx * 1e-5
    return {
      sliceId: slice.sliceId,
      worldPosition: worldPos,
      screenPosition: screenPos,
      affine2D,
      svd: decomposeAffine2DToSVD(affine2D),
      scaleMultiplier: slice.scaleMultiplier ?? 1,
      alphaMultiplier: slice.alphaMultiplier ?? 1,
      renderOrderIndex: 0,
      depthSortKey: viewDepthKey,
    }
  })

  return [...evaluated]
    .sort((a, b) => a.depthSortKey - b.depthSortKey)
    .map((item, renderOrderIndex) => ({ ...item, renderOrderIndex }))
}

export interface Sprite3DRecoverabilityAudit {
  readonly canComputeExactlyByMath: readonly string[]
  readonly canApproximateByAffineAndParallax: readonly string[]
  readonly impossibleWithoutExtraGeometryOrArt: readonly string[]
  readonly recommendedFallbackStrategy: MissingViewFallbackPolicy
}

export function analyzeSingleSprite2DLimitations(
  descriptor: DirectionalSpriteDescriptor,
): Sprite3DRecoverabilityAudit {
  const impossibleWithoutExtraGeometryOrArt: string[] = [
    'Hidden back-face or occluded 3D geometry across arbitrary camera azimuths',
    'True non-coplanar 3D self-occlusion without authored views',
  ]
  if (descriptor.hasAsymmetricChirality) {
    impossibleWithoutExtraGeometryOrArt.push(
      'Asymmetric left/right weapon handedness under horizontal mirroring',
    )
  }
  if (descriptor.hasBakedVerticalLighting) {
    impossibleWithoutExtraGeometryOrArt.push(
      'Baked top-down lighting highlights under 180-deg screen rotation',
    )
  }

  let recommendedFallbackStrategy: MissingViewFallbackPolicy = 'nearest_authored_plus_residual'
  if (descriptor.topology === 'top_down_planar_1way') {
    recommendedFallbackStrategy = 'ground_planar_affine2d'
  } else if (descriptor.topology === 'east_side_profile_1way') {
    recommendedFallbackStrategy = 'sagittal_vertical_affine2d'
  }

  return {
    canComputeExactlyByMath: [
      '3D center-of-mass trajectories and constant-speed arc length',
      '2.5D ground-plane affine projection and exact 2D SVD',
      'Vertical +Z_w preservation via sagittal-plane affine projection',
      '3D anatomical socket attachment positions and groundY depth sorting',
    ],
    canApproximateByAffineAndParallax: [
      'Longitudinal foreshortening along 2.5D ground aim vector',
      'Volumetric depth cues via stacked parallax slices',
      'Bounded residual 2.5D horizontal shear from nearest authored view',
    ],
    impossibleWithoutExtraGeometryOrArt,
    recommendedFallbackStrategy,
  }
}
