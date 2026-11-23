// Helper functions for SpatialVfxEngine25D aim, billboard specs, and sprite application.

import { solveBillboardTransform25D } from '../billboard/billboardSolver25D'
import type { SolvedBillboardTransform25D } from '../billboard/billboardTypes'
import { wrapAngleRad } from '../math/vecAndAngle'
import { applySolvedBillboardToSprite } from '../phaser/phaserGraphicsAndApply'
import type {
  ApplySolvedBillboardOptions,
  PhaserQuadRenderableGameObjectLike,
} from '../phaser/phaserTypes'
import {
  computeGroundDirectionForeshortening,
  computeTransverseGroundWidthFactor,
  projectWorldVectorToScreen,
  unprojectScreenToWorldGround,
} from '../projection/camera25dProjector'
import type { Camera25DProjectionConfig, Vec2 } from '../types/spatialTypes'
import type {
  SpatialAimResolution25D,
  SpatialAxialVerticalSpec,
  SpatialFlexibleSpriteLike,
  SpatialGroundDecalSpec,
  SpatialSagittalStrikeSpec,
  SpatialVelocityBillboardSpec,
} from './spatialVfxTypes'

export function isPhaserQuadCapableSprite(
  sprite: unknown,
): sprite is PhaserQuadRenderableGameObjectLike {
  if (!sprite || typeof sprite !== 'object') return false
  const candidate = sprite as Record<string, unknown>
  const hasPositionProps =
    typeof candidate.x === 'number' &&
    typeof candidate.y === 'number' &&
    typeof candidate.rotation === 'number' &&
    typeof candidate.scaleX === 'number' &&
    typeof candidate.scaleY === 'number' &&
    typeof candidate.flipX === 'boolean' &&
    typeof candidate.flipY === 'boolean'
  const hasRenderNodeSupport =
    typeof candidate.setRenderNodeRole === 'function' ||
    (candidate.customRenderNodes !== null && typeof candidate.customRenderNodes === 'object')
  return hasPositionProps && hasRenderNodeSupport
}

export function resolveSpatialAim25D(
  projection: Camera25DProjectionConfig,
  fromScreen: Vec2,
  toScreen: Vec2,
  fallbackWorldYawRad = 0,
): SpatialAimResolution25D {
  const fromWorld = unprojectScreenToWorldGround(fromScreen.x, fromScreen.y, 0, projection)
  const toWorld = unprojectScreenToWorldGround(toScreen.x, toScreen.y, 0, projection)
  const dWx = toWorld.x - fromWorld.x
  const dWy = toWorld.y - fromWorld.y
  const worldDistance = Math.hypot(dWx, dWy)
  const dSx = toScreen.x - fromScreen.x
  const dSy = toScreen.y - fromScreen.y
  const screenDistance = Math.hypot(dSx, dSy)

  const worldYawRad =
    worldDistance > 1e-5 ? Math.atan2(dWy, dWx) : wrapAngleRad(fallbackWorldYawRad)
  const projectedDir = projectWorldVectorToScreen(
    { x: Math.cos(worldYawRad), y: Math.sin(worldYawRad), z: 0 },
    projection,
  )
  const screenAngleRad =
    screenDistance > 1e-5 ? Math.atan2(dSy, dSx) : Math.atan2(projectedDir.y, projectedDir.x)

  return {
    fromScreen: { x: fromScreen.x, y: fromScreen.y },
    toScreen: { x: toScreen.x, y: toScreen.y },
    fromWorld,
    toWorld,
    worldDelta: { x: dWx, y: dWy, z: 0 },
    screenDelta: { x: dSx, y: dSy },
    worldDistance,
    screenDistance,
    worldYawRad,
    screenAngleRad,
    chirality: Math.cos(worldYawRad - projection.cameraYawRad) < -1e-6 ? -1 : 1,
    foreshortening: {
      longitudinalScale: computeGroundDirectionForeshortening(worldYawRad, projection),
      transverseScale: computeTransverseGroundWidthFactor(worldYawRad, projection),
    },
  }
}

export function solveEngineGroundDecal(
  projection: Camera25DProjectionConfig,
  spec: SpatialGroundDecalSpec,
): SolvedBillboardTransform25D {
  return solveBillboardTransform25D(
    {
      mode: 'ground_plane_decal',
      worldPosition: unprojectScreenToWorldGround(spec.screenX, spec.screenY, spec.elevationZ ?? 0, projection),
      spinAngleRad: (spec.spinRad ?? 0) + (spec.worldYawRad ?? 0),
      scaleX: spec.scaleX,
      scaleY: spec.scaleY ?? spec.scaleX,
      chirality: spec.chirality ?? 1,
    },
    projection,
  )
}

export function solveEngineSagittalStrike(
  projection: Camera25DProjectionConfig,
  spec: SpatialSagittalStrikeSpec,
): SolvedBillboardTransform25D {
  return solveBillboardTransform25D(
    {
      mode: 'velocity_stretched',
      uprightPolicy: 'sagittal_upright',
      worldPosition: unprojectScreenToWorldGround(spec.screenX, spec.screenY, spec.elevationZ ?? 0, projection),
      worldVelocity: { x: Math.cos(spec.worldYawRad) * 100, y: Math.sin(spec.worldYawRad) * 100, z: 0 },
      scaleX: spec.scaleX,
      scaleY: spec.scaleY ?? spec.scaleX,
      minForeshorteningFloor: spec.minForeshorteningFloor ?? 0.42,
      chirality: spec.chirality ?? 1,
      previousHemisphereSign: spec.previousHemisphereSign,
      state: spec.state,
      hysteresisDeg: spec.hysteresisDeg ?? 4.0,
    },
    projection,
  )
}

export function solveEngineVelocityBillboard(
  projection: Camera25DProjectionConfig,
  spec: SpatialVelocityBillboardSpec,
): SolvedBillboardTransform25D {
  const speed = Math.max(1, spec.speedWorldPxPerSec ?? 100)
  const pitch = spec.pitchRad ?? 0
  const cosP = Math.cos(pitch)
  return solveBillboardTransform25D(
    {
      mode: 'velocity_stretched',
      uprightPolicy: spec.uprightPolicy,
      preserveUprightLighting: spec.preserveUprightLighting ?? true,
      worldPosition: unprojectScreenToWorldGround(spec.screenX, spec.screenY, spec.elevationZ ?? 0, projection),
      worldVelocity: {
        x: Math.cos(spec.worldYawRad) * cosP * speed,
        y: Math.sin(spec.worldYawRad) * cosP * speed,
        z: Math.sin(pitch) * speed,
      },
      scaleX: spec.scaleX,
      scaleY: spec.scaleY ?? spec.scaleX,
      minForeshorteningFloor: spec.minForeshorteningFloor ?? 0.38,
      velocityStretchFactor: spec.velocityStretchFactor ?? 0,
      chirality: spec.chirality ?? 1,
      previousHemisphereSign: spec.previousHemisphereSign,
      state: spec.state,
    },
    projection,
  )
}

export function solveEngineAxialVertical(
  projection: Camera25DProjectionConfig,
  spec: SpatialAxialVerticalSpec,
): SolvedBillboardTransform25D {
  return solveBillboardTransform25D(
    {
      mode: 'axial_vertical_z',
      worldPosition: unprojectScreenToWorldGround(spec.screenX, spec.screenY, spec.elevationZ ?? 0, projection),
      scaleX: spec.scaleX,
      scaleY: spec.scaleY ?? spec.scaleX,
      chirality: spec.chirality ?? 1,
    },
    projection,
  )
}

export function applyTransformToFlexibleSprite(
  sprite: SpatialFlexibleSpriteLike,
  solved: SolvedBillboardTransform25D,
  options?: ApplySolvedBillboardOptions & { depthOverride?: number },
): { mode: 'exact_affine_quad' | 'exact_trs' | 'approximated_trs' | 'legacy_mock_trs' } {
  if (isPhaserQuadCapableSprite(sprite)) {
    const res = applySolvedBillboardToSprite(sprite, solved, options)
    if (typeof options?.depthOverride === 'number') {
      if (typeof sprite.setDepth === 'function') sprite.setDepth(options.depthOverride)
      else sprite.depth = options.depthOverride
    }
    return { mode: res.mode }
  }

  const { svd, affine2D, screenPosition } = solved
  sprite.setPosition?.(affine2D.tx, affine2D.ty)
  if (typeof sprite.x === 'number') sprite.x = affine2D.tx
  if (typeof sprite.y === 'number') sprite.y = affine2D.ty
  sprite.setScale?.(Math.abs(svd.scaleX), Math.abs(svd.scaleY))
  if (typeof sprite.scaleX === 'number') sprite.scaleX = Math.abs(svd.scaleX)
  if (typeof sprite.scaleY === 'number') sprite.scaleY = Math.abs(svd.scaleY)
  if (typeof sprite.setFlipX === 'function') sprite.setFlipX(svd.chirality < 0)
  else if (typeof sprite.flipX === 'boolean') sprite.flipX = svd.chirality < 0

  if (typeof sprite.setRotation === 'function') sprite.setRotation(svd.outerRotationRad)
  else if (typeof sprite.setAngle === 'function') sprite.setAngle((svd.outerRotationRad * 180) / Math.PI)
  else if (typeof sprite.rotation === 'number') sprite.rotation = svd.outerRotationRad

  const targetDepth = options?.depthOverride ?? screenPosition.depthSortKey
  if (typeof sprite.setDepth === 'function' && Number.isFinite(targetDepth)) {
    sprite.setDepth(targetDepth)
  }
  return { mode: 'legacy_mock_trs' }
}
