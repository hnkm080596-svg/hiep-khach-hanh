// Unified 2.5D Spatial VFX Engine routing projections, billboards, and Phaser transforms.

import type { SolvedBillboardTransform25D } from '../billboard/billboardTypes'
import {
  resolveWorldOctant,
  resolveWorldOctantFromScreenDelta,
  type OctantResolutionResult,
} from '../billboard/directionalOctant'
import {
  computeStackedParallaxSlices25D,
  type ParallaxSliceSpec3D,
  type ProjectedParallaxSlice25D,
} from '../billboard/directionalParallax25D'
import {
  resolveDirectionalSpriteVariant,
  type DirectionalSpriteDescriptor,
  type ResolvedDirectionalSpriteTransform25D,
} from '../billboard/directionalSpriteSolver'
import {
  getAttachedAffineQuadController,
  inspectPhaserGameObjectLifecycle,
  reinitializePooledSpatialGameObject,
  releasePooledSpatialGameObject,
} from '../phaser/phaserLifecycle'
import { attachPhaser4AffineQuadTransformer } from '../phaser/phaserQuadController'
import type {
  ApplySolvedBillboardOptions,
  PhaserQuadRenderableGameObjectLike,
} from '../phaser/phaserTypes'
import {
  resolveActorSocket25D,
  type ActorSocketSpec3D,
  type CanonicalActorSocketId,
  type ResolvedActorSocket25D,
  type VfxDepthOcclusionPolicy,
} from '../projection/actorSocket25D'
import {
  projectWorldToScreen,
  projectWorldVectorToScreen,
  unprojectScreenToWorldGround,
} from '../projection/camera25dProjector'
import { PROJECTION_PRESETS, createCamera25DProjection } from '../projection/projectionPresets'
import type {
  Affine2D,
  Camera25DProjectionConfig,
  ChiralitySign,
  OctantIndex,
  ProjectionPresetId,
  ScreenPoint2D,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'
import {
  applyTransformToFlexibleSprite,
  isPhaserQuadCapableSprite,
  resolveSpatialAim25D,
  solveEngineAxialVertical,
  solveEngineGroundDecal,
  solveEngineSagittalStrike,
  solveEngineVelocityBillboard,
} from './spatialEngineHelpers'
import {
  buildFallingStrike25D,
  buildFlightTrajectory3D,
  buildGroundArcPoints,
  buildGroundBoxPoints,
  buildGroundCirclePoints,
  buildGroundConePoints,
} from './spatialFlightAndFalling'
import type {
  SpatialAimResolution25D,
  SpatialAxialVerticalSpec,
  SpatialFallingStrikeSample25D,
  SpatialFallingStrikeSpec,
  SpatialFlexibleSpriteLike,
  SpatialFlightTrajectory25D,
  SpatialFlightTrajectoryOptions,
  SpatialGroundDecalSpec,
  SpatialSagittalStrikeSpec,
  SpatialVelocityBillboardSpec,
} from './spatialVfxTypes'

export class SpatialVfxEngine25D {
  public readonly projection: Camera25DProjectionConfig

  constructor(
    presetOrConfig: ProjectionPresetId | Partial<Camera25DProjectionConfig> = 'overworld_25d',
  ) {
    this.projection =
      typeof presetOrConfig === 'string'
        ? createCamera25DProjection(PROJECTION_PRESETS[presetOrConfig])
        : createCamera25DProjection(presetOrConfig)
  }

  public screenToWorldGround(screenX: number, screenY: number, elevationZ = 0): WorldVec3 {
    return unprojectScreenToWorldGround(screenX, screenY, elevationZ, this.projection)
  }

  public worldToScreen(worldPos: WorldVec3): ScreenPoint2D {
    return projectWorldToScreen(worldPos, this.projection)
  }

  public worldVectorToScreen(worldVec: WorldVec3): Vec2 {
    return projectWorldVectorToScreen(worldVec, this.projection)
  }

  public resolveAim25D(f: Vec2, t: Vec2, fallbackYaw = 0): SpatialAimResolution25D {
    return resolveSpatialAim25D(this.projection, f, t, fallbackYaw)
  }

  public resolveOctant25D(
    yaw: number,
    prev?: OctantIndex | null,
    hystDeg = 6.0,
  ): OctantResolutionResult {
    return resolveWorldOctant(yaw, prev, hystDeg)
  }

  public resolveOctantFromScreenDelta25D(
    dx: number,
    dy: number,
    prev?: OctantIndex | null,
    hystDeg = 6.0,
  ): OctantResolutionResult {
    return resolveWorldOctantFromScreenDelta(dx, dy, this.projection, prev, hystDeg)
  }

  public solveGroundDecal(spec: SpatialGroundDecalSpec): SolvedBillboardTransform25D {
    return solveEngineGroundDecal(this.projection, spec)
  }

  public solveSagittalStrike25D(spec: SpatialSagittalStrikeSpec): SolvedBillboardTransform25D {
    return solveEngineSagittalStrike(this.projection, spec)
  }

  public solveVelocityBillboard25D(spec: SpatialVelocityBillboardSpec): SolvedBillboardTransform25D {
    return solveEngineVelocityBillboard(this.projection, spec)
  }

  public solveAxialVertical25D(spec: SpatialAxialVerticalSpec): SolvedBillboardTransform25D {
    return solveEngineAxialVertical(this.projection, spec)
  }

  public resolveDirectionalSprite25D(
    descriptor: DirectionalSpriteDescriptor,
    screenX: number,
    screenY: number,
    worldYawRad: number,
    baseScaleX = 1,
    baseScaleY = baseScaleX,
    previousOctant?: OctantIndex | null,
    previousChirality?: ChiralitySign | null,
  ): ResolvedDirectionalSpriteTransform25D {
    return resolveDirectionalSpriteVariant(
      descriptor,
      this.screenToWorldGround(screenX, screenY, 0),
      worldYawRad,
      baseScaleX,
      baseScaleY,
      this.projection,
      previousOctant,
      previousChirality,
    )
  }

  public solveStackedParallaxSlices25D(
    slices: readonly ParallaxSliceSpec3D[],
    originScreen: Vec2,
    worldYawRad: number,
    baseScale = 1,
    chirality: ChiralitySign = 1,
    pitchRad = 0,
    rollRad = 0,
    elevationZ = 0,
  ): readonly ProjectedParallaxSlice25D[] {
    return computeStackedParallaxSlices25D(
      slices,
      this.screenToWorldGround(originScreen.x, originScreen.y, elevationZ),
      worldYawRad,
      pitchRad,
      rollRad,
      chirality,
      baseScale,
      this.projection,
    )
  }

  public applySolvedTransformToSprite(
    sprite: SpatialFlexibleSpriteLike,
    solved: SolvedBillboardTransform25D,
    options?: ApplySolvedBillboardOptions & { depthOverride?: number },
  ): { mode: 'exact_affine_quad' | 'exact_trs' | 'approximated_trs' | 'legacy_mock_trs' } {
    return applyTransformToFlexibleSprite(sprite, solved, options)
  }

  public applyGroundDecalToSprite(
    sprite: SpatialFlexibleSpriteLike,
    spec: SpatialGroundDecalSpec,
    depthOverride?: number,
  ): SolvedBillboardTransform25D {
    const solved = this.solveGroundDecal(spec)
    this.applySolvedTransformToSprite(sprite, solved, {
      allowExternalTakeover: spec.allowExternalTakeover,
      depthOverride,
    })
    return solved
  }

  public applySagittalStrikeToSprite(
    sprite: SpatialFlexibleSpriteLike,
    spec: SpatialSagittalStrikeSpec,
    depthOverride?: number,
  ): SolvedBillboardTransform25D {
    const solved = this.solveSagittalStrike25D(spec)
    this.applySolvedTransformToSprite(sprite, solved, {
      allowExternalTakeover: spec.allowExternalTakeover,
      depthOverride,
    })
    return solved
  }

  public applyVelocityBillboardToSprite(
    sprite: SpatialFlexibleSpriteLike,
    spec: SpatialVelocityBillboardSpec,
    depthOverride?: number,
  ): SolvedBillboardTransform25D {
    const solved = this.solveVelocityBillboard25D(spec)
    this.applySolvedTransformToSprite(sprite, solved, {
      allowExternalTakeover: spec.allowExternalTakeover,
      depthOverride,
    })
    return solved
  }

  public solveFallingStrike25D(spec: SpatialFallingStrikeSpec): SpatialFallingStrikeSample25D {
    return buildFallingStrike25D(this.projection, spec, (s) => this.solveGroundDecal(s))
  }

  public createFlightTrajectory3D(
    fromScreen: Vec2,
    toScreen: Vec2,
    options: SpatialFlightTrajectoryOptions = {},
  ): SpatialFlightTrajectory25D {
    return buildFlightTrajectory3D(this.projection, this.resolveAim25D(fromScreen, toScreen), options)
  }

  public projectGroundRingPoint(c: Vec2, r: number, angle: number, z = 0): ScreenPoint2D {
    const w = this.screenToWorldGround(c.x, c.y, 0)
    return projectWorldToScreen({ x: w.x + Math.cos(angle) * r, y: w.y + Math.sin(angle) * r, z }, this.projection)
  }

  public projectGroundCirclePoints(c: Vec2, r: number, segs = 24, z = 0): Vec2[] {
    return buildGroundCirclePoints(this.projection, c, r, segs, z)
  }

  public projectGroundArcPoints(c: Vec2, r: number, a0: number, a1: number, steps = 18, z = 0): Vec2[] {
    return buildGroundArcPoints(this.projection, c, r, a0, a1, steps, z)
  }

  public projectGroundConePoints(o: Vec2, yaw: number, spread: number, r: number, steps = 16, z = 0): Vec2[] {
    return buildGroundConePoints(this.projection, o, yaw, spread, r, steps, z)
  }

  public projectGroundBoxPoints(o: Vec2, yaw: number, len: number, width: number, z = 0): [Vec2, Vec2, Vec2, Vec2] {
    return buildGroundBoxPoints(this.projection, o, yaw, len, width, z)
  }

  public resolveActorSocketScreen25D(
    actorFootScreen: Vec2,
    facingYawRad: number,
    socketOrId: CanonicalActorSocketId | ActorSocketSpec3D,
    options?: {
      readonly scale?: number
      readonly chirality?: ChiralitySign
      readonly visualFootOffsetY?: number
      readonly actorRenderDepth?: number
      readonly occlusionPolicyOverride?: VfxDepthOcclusionPolicy
    },
  ): ResolvedActorSocket25D {
    return resolveActorSocket25D(
      {
        worldPosition: this.screenToWorldGround(actorFootScreen.x, actorFootScreen.y, 0),
        facingYawRad,
        scale: options?.scale ?? 1,
        chirality: options?.chirality ?? 1,
        visualFootOffsetY: options?.visualFootOffsetY ?? 0,
        actorRenderDepth: options?.actorRenderDepth,
      },
      socketOrId,
      this.projection,
      options?.occlusionPolicyOverride,
    )
  }

  public releasePooledSprite(sprite: unknown): void {
    if (!sprite || typeof sprite !== 'object') return
    ;(sprite as SpatialFlexibleSpriteLike).setVisible?.(false)
    if (isPhaserQuadCapableSprite(sprite)) releasePooledSpatialGameObject(sprite)
    else getAttachedAffineQuadController(sprite as PhaserQuadRenderableGameObjectLike)?.detach()
  }

  public reinitializePooledSprite(sprite: unknown): void {
    if (!sprite || typeof sprite !== 'object') return
    if (inspectPhaserGameObjectLifecycle(sprite).isPooled) {
      reinitializePooledSpatialGameObject(sprite as PhaserQuadRenderableGameObjectLike)
    }
  }

  public attachAffineQuadControllerIfSupported(sprite: unknown, affine2D: Affine2D, depth?: number) {
    if (!isPhaserQuadCapableSprite(sprite)) return undefined
    const ctrl = attachPhaser4AffineQuadTransformer(sprite, affine2D)
    if (typeof depth === 'number') ctrl.setAffine2D(affine2D, depth)
    return ctrl
  }
}

export function createSpatialVfxEngine25D(
  presetOrConfig: ProjectionPresetId | Partial<Camera25DProjectionConfig> = 'overworld_25d',
): SpatialVfxEngine25D {
  return new SpatialVfxEngine25D(presetOrConfig)
}

export const GAME_SPATIAL_VFX_ENGINE = new SpatialVfxEngine25D('overworld_25d')
