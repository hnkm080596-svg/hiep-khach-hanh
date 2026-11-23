// Types and policies for 2.5D billboard orientation and depth solving.

import type {
  Affine2D,
  Affine2DSvdDecomposition,
  Camera25DProjectionConfig,
  ChiralitySign,
  ReadonlyWorldVec3,
  ScreenPoint2D,
  SpatialBasis3D,
} from '../types/spatialTypes'

export type BillboardMode25D =
  | 'screen_aligned'
  | 'spherical_camera_facing'
  | 'axial_vertical_z'
  | 'axial_custom_3d'
  | 'velocity_stretched'
  | 'ground_plane_decal'
  | 'tilted_plane_3d'

export type VelocityBillboardUprightPolicy =
  | 'orthogonal_continuous'
  | 'hemisphere_mirror'
  | 'sagittal_upright'
  | 'paper_flip_edge_on'

export interface BillboardOrientationState {
  readonly hemisphereSign: ChiralitySign
}

export interface BillboardSolveRequest25D {
  readonly mode: BillboardMode25D
  readonly worldPosition: ReadonlyWorldVec3
  readonly scaleX?: number
  readonly scaleY?: number
  readonly spinAngleRad?: number
  readonly worldVelocity?: ReadonlyWorldVec3
  readonly customWorldAxis?: ReadonlyWorldVec3
  readonly planeBasis3D?: SpatialBasis3D
  readonly minForeshorteningFloor?: number
  readonly velocityStretchFactor?: number
  readonly preserveUprightLighting?: boolean
  readonly uprightPolicy?: VelocityBillboardUprightPolicy
  readonly state?: BillboardOrientationState
  readonly previousHemisphereSign?: ChiralitySign
  readonly previousChirality?: ChiralitySign
  readonly hysteresisDeg?: number
  readonly chirality?: ChiralitySign
  readonly depthPerspectiveFactorPer1000Y?: number
}

export type BillboardUprightOrientation = 'upright' | 'hysteresis_overshoot' | 'inverted'
export type BillboardChiralityMode = 'preserved_in_basis' | 'overridden_by_upright_policy'
export type RenderedChiralitySign = ChiralitySign | 0

export type BillboardDeterminantStatus =
  | 'invertible_positive'
  | 'invertible_negative'
  | 'intentional_edge_on_degenerate'
  | 'unexpected_degenerate'

export type BillboardLimitationCode =
  | 'upright_policy_overrides_base_chirality'
  | 'hysteresis_upright_overshoot'
  | 'sagittal_meridian_aim_clamp'
  | 'intentional_edge_on_collapse'
  | 'degenerate_undefined_chirality'

export interface SolvedBillboardTransform25D {
  readonly mode: BillboardMode25D
  readonly screenPosition: ScreenPoint2D
  readonly affine2D: Affine2D
  readonly svd: Affine2DSvdDecomposition
  readonly directTRS: {
    readonly x: number
    readonly y: number
    readonly rotationRad: number
    readonly scaleX: number
    readonly scaleY: number
    readonly flipX: boolean
    readonly flipY: boolean
  }
  readonly hasAnisotropicShear: boolean
  readonly foreshortening: number
  readonly determinant: number
  readonly quadAreaUnit: number
  readonly forwardAimErrorRad: number
  readonly isDegenerate: boolean
  readonly isIntentionalEdgeOnMode: boolean
  readonly determinantStatus: BillboardDeterminantStatus
  readonly hasWellDefinedChirality: boolean
  readonly baseChirality: ChiralitySign
  readonly hemisphereSign: ChiralitySign
  readonly renderedChirality: RenderedChiralitySign
  readonly resolvedChirality: ChiralitySign
  readonly chiralityMode: BillboardChiralityMode
  readonly isBaseChiralityEffectiveInMatrix: boolean
  readonly matchesRequestedChirality: boolean
  readonly requiresMirroredSpriteVariant: boolean
  readonly uprightOrientation: BillboardUprightOrientation
  readonly isUprightOnScreen: boolean
  readonly isWithinHysteresisBand: boolean
  readonly hysteresisUprightOvershoot: boolean
  readonly limitationNotes: readonly BillboardLimitationCode[]
  readonly state: BillboardOrientationState
  readonly appliedUprightPolicy?: VelocityBillboardUprightPolicy
  readonly depthSortKey: number
}

export interface BillboardWorkingState {
  readonly affine2D: Affine2D
  foreshortening: number
  hasAnisotropicShear: boolean
  forwardAimErrorRad: number
  isIntentionalEdgeOnMode: boolean
  hemisphereSign: ChiralitySign
  resolvedChirality: ChiralitySign
  chiralityMode: BillboardChiralityMode
  isWithinHysteresisBand: boolean
  hysteresisUprightOvershoot: boolean
  readonly limitationNotes: BillboardLimitationCode[]
  appliedUprightPolicy?: VelocityBillboardUprightPolicy
  readonly projection: Camera25DProjectionConfig
}
