// Flight trajectory 3D Bezier curves and sky-to-ground falling strike builders.

import { solveBillboardTransform25D } from '../billboard/billboardSolver25D'
import type { SolvedBillboardTransform25D } from '../billboard/billboardTypes'
import { decomposeAffine2DToSVD } from '../math/affine2d'
import { createSpatialFrame3D } from '../math/spatialFrame3D'
import { clamp, vec3Normalize } from '../math/vecAndAngle'
import {
  computeTransverseGroundWidthFactor,
  projectWorldToScreen,
  projectWorldVectorToScreen,
  unprojectScreenToWorldGround,
} from '../projection/camera25dProjector'
import { evaluateLocalCurve3D, type CubicBezier3DCurveSpec } from '../projection/curve3DEval'
import {
  extrudeRibbonStrip25D,
  sampleTrajectoryParallelTransportFrames,
} from '../projection/curve3DRibbon'
import type {
  Affine2D,
  Camera25DProjectionConfig,
  ChiralitySign,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'
import type {
  SpatialAimResolution25D,
  SpatialFallingStrikeSample25D,
  SpatialFallingStrikeSpec,
  SpatialFlightSample25D,
  SpatialFlightTrajectory25D,
  SpatialFlightTrajectoryOptions,
  SpatialGroundDecalSpec,
} from './spatialVfxTypes'

function sampleFlightPoint(
  curve3D: CubicBezier3DCurveSpec,
  aim: SpatialAimResolution25D,
  projection: Camera25DProjectionConfig,
  options: SpatialFlightTrajectoryOptions,
  progress: number,
): SpatialFlightSample25D {
  const t = clamp(progress, 0, 1)
  const evalPos: WorldVec3 = { x: 0, y: 0, z: 0 }
  const evalDeriv: WorldVec3 = { x: 1, y: 0, z: 0 }
  evaluateLocalCurve3D(curve3D, t, evalPos, evalDeriv)
  const projPos = projectWorldToScreen(evalPos, projection)

  const velScreen = projectWorldVectorToScreen(evalDeriv, projection)
  const angle =
    Math.hypot(velScreen.x, velScreen.y) > 1e-5
      ? Math.atan2(velScreen.y, velScreen.x)
      : aim.screenAngleRad

  const worldTangent = vec3Normalize(evalDeriv, {
    x: Math.cos(aim.worldYawRad),
    y: Math.sin(aim.worldYawRad),
    z: 0,
  })

  const hasDeriv = Math.hypot(evalDeriv.x, evalDeriv.y, evalDeriv.z) > 1e-4
  const worldVelocity = hasDeriv
    ? evalDeriv
    : { x: Math.cos(aim.worldYawRad) * 100, y: Math.sin(aim.worldYawRad) * 100, z: 0 }

  const billboard = solveBillboardTransform25D(
    {
      mode: 'velocity_stretched',
      uprightPolicy: options.uprightPolicy ?? 'hemisphere_mirror',
      preserveUprightLighting: true,
      worldPosition: evalPos,
      worldVelocity,
      scaleX: options.baseScaleX ?? 1,
      scaleY: options.baseScaleY ?? 1,
      velocityStretchFactor: options.velocityStretchFactor ?? 0.0012,
      chirality: aim.chirality,
    },
    projection,
  )

  return {
    progress: t,
    x: projPos.x,
    y: projPos.y,
    angle,
    angleDeg: (angle * 180) / Math.PI,
    worldPosition: evalPos,
    worldTangent,
    billboard,
    depthSortKey: projPos.depthSortKey,
  }
}

function buildSubBezierCurve(
  curve3D: CubicBezier3DCurveSpec,
  t0: number,
  t1: number,
): CubicBezier3DCurveSpec {
  if (t0 === 0 && t1 === 1) return curve3D
  return {
    kind: 'cubic_bezier3d',
    p0: evaluateLocalCurve3D(curve3D, t0, { x: 0, y: 0, z: 0 }).position,
    p1: evaluateLocalCurve3D(curve3D, t0 + (t1 - t0) / 3, { x: 0, y: 0, z: 0 }).position,
    p2: evaluateLocalCurve3D(curve3D, t0 + ((t1 - t0) * 2) / 3, { x: 0, y: 0, z: 0 }).position,
    p3: evaluateLocalCurve3D(curve3D, t1, { x: 0, y: 0, z: 0 }).position,
  }
}

export function buildFlightTrajectory3D(
  projection: Camera25DProjectionConfig,
  aim: SpatialAimResolution25D,
  options: SpatialFlightTrajectoryOptions = {},
): SpatialFlightTrajectory25D {
  const startZ = options.startElevationZ ?? 0
  const endZ = options.endElevationZ ?? 0
  const bendPx = options.bendPx ?? 0
  const apexZ = options.apexElevationZ ?? Math.max(0, startZ, endZ) + Math.abs(bendPx) * 0.85
  const lateralWeave = options.lateralWeavePx ?? bendPx * 0.25

  const dirX = aim.worldDistance > 1e-5 ? aim.worldDelta.x / aim.worldDistance : 1
  const dirY = aim.worldDistance > 1e-5 ? aim.worldDelta.y / aim.worldDistance : 0
  const perpX = -dirY
  const perpY = dirX

  const p0World: WorldVec3 = { x: aim.fromWorld.x, y: aim.fromWorld.y, z: startZ }
  const p3World: WorldVec3 = { x: aim.toWorld.x, y: aim.toWorld.y, z: endZ }
  const p1World: WorldVec3 = {
    x: aim.fromWorld.x + aim.worldDelta.x / 3 + perpX * lateralWeave,
    y: aim.fromWorld.y + aim.worldDelta.y / 3 + perpY * lateralWeave,
    z: startZ + (endZ - startZ) / 3 + apexZ,
  }
  const p2World: WorldVec3 = {
    x: aim.fromWorld.x + (aim.worldDelta.x * 2) / 3 + perpX * lateralWeave,
    y: aim.fromWorld.y + (aim.worldDelta.y * 2) / 3 + perpY * lateralWeave,
    z: startZ + ((endZ - startZ) * 2) / 3 + apexZ,
  }

  const curve3D: CubicBezier3DCurveSpec = {
    kind: 'cubic_bezier3d',
    p0: p0World,
    p1: p1World,
    p2: p2World,
    p3: p3World,
  }
  const identityWorldFrame = createSpatialFrame3D({
    origin: { x: 0, y: 0, z: 0 },
    yawRad: 0,
    pitchRad: 0,
    rollRad: 0,
    scale: 1,
    chirality: 1,
  })
  const p0Screen = projectWorldToScreen(p0World, projection)
  const p1Screen = projectWorldToScreen(p1World, projection)
  const p2Screen = projectWorldToScreen(p2World, projection)
  const p3Screen = projectWorldToScreen(p3World, projection)

  return {
    p0: { x: p0Screen.x, y: p0Screen.y },
    p1: { x: p1Screen.x, y: p1Screen.y },
    p2: { x: p2Screen.x, y: p2Screen.y },
    p3: { x: p3Screen.x, y: p3Screen.y },
    curve3D,
    aim,
    sample: (progress: number) => sampleFlightPoint(curve3D, aim, projection, options, progress),
    extrudeRibbon: (
      progressStart: number,
      progressEnd: number,
      halfWidthPx: number,
      sampleCount = 16,
    ) => {
      const t0 = clamp(Math.min(progressStart, progressEnd), 0, 1)
      const t1 = clamp(Math.max(progressStart, progressEnd), 0, 1)
      const count = Math.max(2, Math.floor(sampleCount))
      const subSpec = buildSubBezierCurve(curve3D, t0, t1)
      const frames = sampleTrajectoryParallelTransportFrames(
        subSpec,
        identityWorldFrame,
        projection,
        count,
        true,
        'screen_ribbon',
      )
      return extrudeRibbonStrip25D(
        frames,
        (arcFraction) => halfWidthPx * Math.sin(clamp(arcFraction, 0.05, 0.95) * Math.PI),
      )
    },
  }
}

export function buildFallingStrike25D(
  projection: Camera25DProjectionConfig,
  spec: SpatialFallingStrikeSpec,
  solveGroundDecalFn: (decalSpec: SpatialGroundDecalSpec) => SolvedBillboardTransform25D,
): SpatialFallingStrikeSample25D {
  const u = clamp(spec.dropProgress, 0, 1)
  const easeIn = u * u * (0.35 + 0.65 * u)
  const currentZ = (1 - easeIn) * (spec.dropHeightZ ?? 210)
  const targetWorld = unprojectScreenToWorldGround(
    spec.targetScreenX,
    spec.targetScreenY,
    0,
    projection,
  )

  const approachYaw = spec.approachWorldYawRad ?? -Math.PI / 2
  const currentWorld: WorldVec3 = { x: targetWorld.x, y: targetWorld.y, z: currentZ }
  const projected = projectWorldToScreen(currentWorld, projection)
  const perspScale = 1.32 - 0.32 * easeIn
  const transverseScale = computeTransverseGroundWidthFactor(approachYaw, projection)
  const scaleX = spec.baseScale * perspScale
  const scaleY = spec.baseScale * perspScale * (0.82 + 0.18 * transverseScale)

  const chirality: ChiralitySign = spec.chirality ?? (Math.cos(approachYaw) < -1e-6 ? -1 : 1)
  const groundImprint = solveGroundDecalFn({
    screenX: spec.targetScreenX,
    screenY: spec.targetScreenY,
    scaleX: spec.baseScale,
    scaleY: spec.baseScale,
    worldYawRad: approachYaw,
    chirality,
  })

  const tiltRad = (1 - easeIn) * clamp(Math.cos(approachYaw) * 0.22, -0.25, 0.25)
  const cosT = Math.cos(tiltRad)
  const sinT = Math.sin(tiltRad)
  const signedSX = chirality < 0 ? -scaleX : scaleX
  const affine2D: Affine2D = {
    a: cosT * signedSX,
    b: sinT * signedSX,
    c: -sinT * scaleY,
    d: cosT * scaleY,
    tx: projected.x,
    ty: projected.y,
  }

  return {
    screenX: projected.x,
    screenY: projected.y,
    worldPosition: currentWorld,
    scaleX,
    scaleY,
    rotationRad: tiltRad,
    flipX: chirality < 0,
    affine2D,
    svd: decomposeAffine2DToSVD(affine2D),
    groundImprint,
  }
}

export function buildGroundCirclePoints(
  projection: Camera25DProjectionConfig,
  centerScreen: Vec2,
  radiusWorldPx: number,
  segments = 24,
  elevationZ = 0,
): Vec2[] {
  const centerWorld = unprojectScreenToWorldGround(centerScreen.x, centerScreen.y, 0, projection)
  const count = Math.max(4, Math.floor(segments))
  const pts: Vec2[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const p = projectWorldToScreen(
      {
        x: centerWorld.x + Math.cos(a) * radiusWorldPx,
        y: centerWorld.y + Math.sin(a) * radiusWorldPx,
        z: elevationZ,
      },
      projection,
    )
    pts.push({ x: p.x, y: p.y })
  }
  return pts
}

export function buildGroundArcPoints(
  projection: Camera25DProjectionConfig,
  centerScreen: Vec2,
  radiusWorldPx: number,
  startWorldAngleRad: number,
  endWorldAngleRad: number,
  steps = 18,
  elevationZ = 0,
): Vec2[] {
  const centerWorld = unprojectScreenToWorldGround(centerScreen.x, centerScreen.y, 0, projection)
  const count = Math.max(2, Math.floor(steps))
  const pts: Vec2[] = []
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const a = startWorldAngleRad + (endWorldAngleRad - startWorldAngleRad) * t
    const p = projectWorldToScreen(
      {
        x: centerWorld.x + Math.cos(a) * radiusWorldPx,
        y: centerWorld.y + Math.sin(a) * radiusWorldPx,
        z: elevationZ,
      },
      projection,
    )
    pts.push({ x: p.x, y: p.y })
  }
  return pts
}

export function buildGroundConePoints(
  projection: Camera25DProjectionConfig,
  originScreen: Vec2,
  worldYawRad: number,
  spreadRad: number,
  radiusWorldPx: number,
  steps = 16,
  elevationZ = 0,
): Vec2[] {
  const originWorld = unprojectScreenToWorldGround(originScreen.x, originScreen.y, 0, projection)
  const originProj = projectWorldToScreen(
    { x: originWorld.x, y: originWorld.y, z: elevationZ },
    projection,
  )
  const pts: Vec2[] = [{ x: originProj.x, y: originProj.y }]
  const count = Math.max(2, Math.floor(steps))
  const startAngle = worldYawRad - spreadRad * 0.5
  for (let i = 0; i <= count; i++) {
    const a = startAngle + (spreadRad * i) / count
    const p = projectWorldToScreen(
      {
        x: originWorld.x + Math.cos(a) * radiusWorldPx,
        y: originWorld.y + Math.sin(a) * radiusWorldPx,
        z: elevationZ,
      },
      projection,
    )
    pts.push({ x: p.x, y: p.y })
  }
  return pts
}

export function buildGroundBoxPoints(
  projection: Camera25DProjectionConfig,
  originScreen: Vec2,
  worldYawRad: number,
  lengthWorldPx: number,
  widthWorldPx: number,
  elevationZ = 0,
): [Vec2, Vec2, Vec2, Vec2] {
  const originWorld = unprojectScreenToWorldGround(originScreen.x, originScreen.y, 0, projection)
  const cos = Math.cos(worldYawRad)
  const sin = Math.sin(worldYawRad)
  const nx = -sin
  const ny = cos
  const hw = widthWorldPx * 0.5
  const c0 = projectWorldToScreen({ x: originWorld.x + nx * hw, y: originWorld.y + ny * hw, z: elevationZ }, projection)
  const c1 = projectWorldToScreen({ x: originWorld.x + cos * lengthWorldPx + nx * hw, y: originWorld.y + sin * lengthWorldPx + ny * hw, z: elevationZ }, projection)
  const c2 = projectWorldToScreen({ x: originWorld.x + cos * lengthWorldPx - nx * hw, y: originWorld.y + sin * lengthWorldPx - ny * hw, z: elevationZ }, projection)
  const c3 = projectWorldToScreen({ x: originWorld.x - nx * hw, y: originWorld.y - ny * hw, z: elevationZ }, projection)
  return [{ x: c0.x, y: c0.y }, { x: c1.x, y: c1.y }, { x: c2.x, y: c2.y }, { x: c3.x, y: c3.y }]
}
