// Spec and output types for SpatialVfxEngine25D aligned to core spatial25d ratio.

import { WORLD_25D_GROUND_Y_RATIO } from '@/core/foundation/spatial25d'
import type {
  BillboardOrientationState,
  SolvedBillboardTransform25D,
  VelocityBillboardUprightPolicy,
} from '../billboard/billboardTypes'
import type { CubicBezier3DCurveSpec } from '../projection/curve3DEval'
import type { RibbonEdgeSample25D } from '../projection/curve3DRibbon'
import { PROJECTION_PRESETS } from '../projection/projectionPresets'
import type {
  Affine2D,
  Affine2DSvdDecomposition,
  Camera25DProjectionConfig,
  ChiralitySign,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'

export const CANONICAL_GAME_25D_Y_SCALE = WORLD_25D_GROUND_Y_RATIO
const CANONICAL_GAME_25D_PITCH_RAD = Math.asin(CANONICAL_GAME_25D_Y_SCALE)
export const CANONICAL_GAME_25D_PITCH_DEG = (CANONICAL_GAME_25D_PITCH_RAD * 180) / Math.PI
export const CANONICAL_GAME_25D_PROJECTION: Camera25DProjectionConfig =
  PROJECTION_PRESETS.overworld_25d

export interface SpatialGroundForeshorteningMetrics {
  readonly longitudinalScale: number
  readonly transverseScale: number
}

export interface SpatialAimResolution25D {
  readonly fromScreen: Vec2
  readonly toScreen: Vec2
  readonly fromWorld: WorldVec3
  readonly toWorld: WorldVec3
  readonly worldDelta: WorldVec3
  readonly screenDelta: Vec2
  readonly worldDistance: number
  readonly screenDistance: number
  readonly worldYawRad: number
  readonly screenAngleRad: number
  readonly chirality: ChiralitySign
  readonly foreshortening: SpatialGroundForeshorteningMetrics
}

export interface SpatialGroundDecalSpec {
  readonly screenX: number
  readonly screenY: number
  readonly scaleX: number
  readonly scaleY?: number
  readonly spinRad?: number
  readonly worldYawRad?: number
  readonly chirality?: ChiralitySign
  readonly elevationZ?: number
  readonly allowExternalTakeover?: boolean
}

export interface SpatialSagittalStrikeSpec {
  readonly screenX: number
  readonly screenY: number
  readonly worldYawRad: number
  readonly scaleX: number
  readonly scaleY?: number
  readonly chirality?: ChiralitySign
  readonly minForeshorteningFloor?: number
  readonly previousHemisphereSign?: ChiralitySign
  readonly state?: BillboardOrientationState
  readonly hysteresisDeg?: number
  readonly elevationZ?: number
  readonly allowExternalTakeover?: boolean
}

export interface SpatialVelocityBillboardSpec {
  readonly screenX: number
  readonly screenY: number
  readonly worldYawRad: number
  readonly pitchRad?: number
  readonly speedWorldPxPerSec?: number
  readonly scaleX: number
  readonly scaleY?: number
  readonly uprightPolicy?: VelocityBillboardUprightPolicy
  readonly preserveUprightLighting?: boolean
  readonly chirality?: ChiralitySign
  readonly minForeshorteningFloor?: number
  readonly velocityStretchFactor?: number
  readonly previousHemisphereSign?: ChiralitySign
  readonly state?: BillboardOrientationState
  readonly elevationZ?: number
  readonly allowExternalTakeover?: boolean
}

export interface SpatialAxialVerticalSpec {
  readonly screenX: number
  readonly screenY: number
  readonly scaleX: number
  readonly scaleY?: number
  readonly chirality?: ChiralitySign
  readonly elevationZ?: number
  readonly allowExternalTakeover?: boolean
}

export interface SpatialFlightTrajectoryOptions {
  readonly bendPx?: number
  readonly apexElevationZ?: number
  readonly lateralWeavePx?: number
  readonly startElevationZ?: number
  readonly endElevationZ?: number
  readonly baseScaleX?: number
  readonly baseScaleY?: number
  readonly velocityStretchFactor?: number
  readonly uprightPolicy?: VelocityBillboardUprightPolicy
}

export interface SpatialFlightSample25D {
  readonly progress: number
  readonly x: number
  readonly y: number
  readonly angle: number
  readonly angleDeg: number
  readonly worldPosition: WorldVec3
  readonly worldTangent: WorldVec3
  readonly billboard: SolvedBillboardTransform25D
  readonly depthSortKey: number
}

export interface SpatialFlightTrajectory25D {
  readonly p0: Vec2
  readonly p1: Vec2
  readonly p2: Vec2
  readonly p3: Vec2
  readonly curve3D: CubicBezier3DCurveSpec
  readonly aim: SpatialAimResolution25D
  sample(progress: number): SpatialFlightSample25D
  extrudeRibbon(
    progressStart: number,
    progressEnd: number,
    halfWidthPx: number,
    sampleCount?: number,
  ): readonly RibbonEdgeSample25D[]
}

export interface SpatialFallingStrikeSpec {
  readonly targetScreenX: number
  readonly targetScreenY: number
  readonly dropProgress: number
  readonly dropHeightZ?: number
  readonly approachWorldYawRad?: number
  readonly baseScale: number
  readonly chirality?: ChiralitySign
}

export interface SpatialFallingStrikeSample25D {
  readonly screenX: number
  readonly screenY: number
  readonly worldPosition: WorldVec3
  readonly scaleX: number
  readonly scaleY: number
  readonly rotationRad: number
  readonly flipX: boolean
  readonly affine2D: Affine2D
  readonly svd: Affine2DSvdDecomposition
  readonly groundImprint: SolvedBillboardTransform25D
}

export interface SpatialFlexibleSpriteLike {
  x?: number
  y?: number
  rotation?: number
  scaleX?: number
  scaleY?: number
  flipX?: boolean
  flipY?: boolean
  depth?: number
  setPosition?(x: number, y: number): unknown
  setScale?(scaleX: number, scaleY?: number): unknown
  setRotation?(radians: number): unknown
  setAngle?(degrees: number): unknown
  setFlipX?(flip: boolean): unknown
  setFlipY?(flip: boolean): unknown
  setDepth?(depth: number): unknown
  setVisible?(visible: boolean): unknown
  setAlpha?(alpha: number): unknown
  setOrigin?(originX: number, originY?: number): unknown
  setRenderNodeRole?(role: string, renderNode: unknown): unknown
  customRenderNodes?: object
  defaultRenderNodes?: object
}
