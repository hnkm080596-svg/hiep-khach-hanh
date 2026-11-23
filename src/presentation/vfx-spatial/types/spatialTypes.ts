// Core types and coordinate space contracts for 2.5D spatial VFX transformations.
// Coordinate spaces:
// 1. LocalSpace3D (LocalVec3): +x forward, +y lateral starboard, +z elevation up.
// 2. WorldSpace3D (WorldVec3): +x east, +y south, +z elevation up above Z = 0.
// 3. CameraSpace3D (CameraVec3): +x right, +y down, +z depth along view ray.
// 4. ScreenSpace2D (ScreenPoint2D): +x right, +y down, depthSortKey from ground foot Y.

import {
  COMPASS_DIRECTIONS,
  WORLD_25D_GROUND_Y_RATIO,
  type CompassDirection,
} from '@/core/foundation/spatial25d'

export const WORLD_OCTANT_DIRECTIONS = COMPASS_DIRECTIONS

export type WorldOctantDirection = CompassDirection

// Row index 0..7 matching COMPASS_DIRECTIONS:
// 0: south (+90 deg), 1: south-east (+45 deg), 2: east (0 deg), 3: north-east (-45 deg),
// 4: north (-90 deg), 5: north-west (-135 deg), 6: west (180 deg), 7: south-west (+135 deg).
export type OctantIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7

// Lateral handedness sign: +1 = standard right-handed frame, -1 = mirrored sagittal frame.
export type ChiralitySign = 1 | -1

export interface Vec2 {
  x: number
  y: number
}

export interface LocalVec3 {
  x: number
  y: number
  z: number
}

export interface ReadonlyLocalVec3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface WorldVec3 {
  x: number
  y: number
  z: number
}

export interface ReadonlyWorldVec3 {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface ScreenPoint2D {
  x: number
  y: number
  // Ground-level screen Y (Z_w = 0) used for 2.5D painter's algorithm depth sorting.
  groundY: number
  elevationZ: number
  depthSortKey: number
}

// 2D affine matrix: | a c tx | b d ty | 0 0 1 | mapping (u, v) -> (a*u + c*v + tx, b*u + d*v + ty).
export interface Affine2D {
  a: number
  b: number
  c: number
  d: number
  tx: number
  ty: number
}

export interface ReadonlyAffine2D {
  readonly a: number
  readonly b: number
  readonly c: number
  readonly d: number
  readonly tx: number
  readonly ty: number
}

// Closed-form 2D SVD decomposition: M_2x2 = R(outerRotationRad) * S(scaleX, scaleY) * R(innerRotationRad).
export interface Affine2DSvdDecomposition {
  readonly tx: number
  readonly ty: number
  readonly outerRotationRad: number
  readonly scaleX: number
  readonly scaleY: number
  readonly innerRotationRad: number
  readonly determinant: number
  readonly chirality: ChiralitySign
}

// 4-corner quad in Phaser 4 vertex order: [TL, BL, BR, TR].
export interface ProjectedQuad2D {
  readonly tlX: number
  readonly tlY: number
  readonly blX: number
  readonly blY: number
  readonly brX: number
  readonly brY: number
  readonly trX: number
  readonly trY: number
  readonly determinant: number
  readonly chirality: ChiralitySign
}

export interface Quat {
  x: number
  y: number
  z: number
  w: number
}

export interface ReadonlyQuat {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly w: number
}

// Orthonormal or scaled 3D spatial basis mapping LocalSpace3D <-> WorldSpace3D.
export interface SpatialBasis3D {
  readonly origin: WorldVec3
  readonly forward: WorldVec3
  readonly right: WorldVec3
  readonly up: WorldVec3
  readonly scale: LocalVec3
  readonly chirality: ChiralitySign
  readonly yawRad: number
  readonly pitchRad: number
  readonly rollRad: number
}

// Canonical 2.5D projection preset identifiers (overworld_25d uses WORLD_25D_GROUND_Y_RATIO).
export type ProjectionPresetId =
  | 'overworld_25d'
  | 'combat_ground'
  | 'dimetric_2to1'
  | 'actor_shadow'
  | 'arena_dais'
  | 'skill_delivery'
  | 'isotropic_topdown'

export const OVERWORLD_GROUND_Y_SCALE = WORLD_25D_GROUND_Y_RATIO

export interface Camera25DProjectionConfig {
  readonly id: string
  readonly groundXScale: number
  readonly groundYScale: number
  readonly elevationZScale: number
  readonly obliqueShearX: number
  readonly cameraYawRad: number
  readonly cameraZoom: number
  readonly worldOriginX: number
  readonly worldOriginY: number
  readonly screenOriginX: number
  readonly screenOriginY: number
  readonly baseDepthOffset: number
  readonly depthYMultiplier: number
  readonly depthZTieBreaker: number
}

// Moving Parallel-Transport (Bishop) frame evaluated along a 3D parametric trajectory.
export interface CurveFrame3D {
  readonly u: number
  readonly arcFraction: number
  readonly arcLength: number
  readonly position: WorldVec3
  readonly derivative: WorldVec3
  readonly tangent: WorldVec3
  readonly normal: WorldVec3
  readonly binormal: WorldVec3
  readonly screenPos: ScreenPoint2D
  readonly screenTangent: Vec2
  readonly screenNormal: Vec2
  readonly foreshortening: number
}
