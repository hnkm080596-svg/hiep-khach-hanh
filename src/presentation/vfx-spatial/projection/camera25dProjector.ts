// Forward, inverse, Jacobian, and planar 2.5D orthographic camera projection.

import { EPSILON, wrapAngleRad } from '../math/vecAndAngle'
import type {
  Affine2D,
  Camera25DProjectionConfig,
  ReadonlyWorldVec3,
  ScreenPoint2D,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'
import { PROJECTION_PRESETS } from './projectionPresets'

export function projectWorldToScreen(
  worldPoint: ReadonlyWorldVec3,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  out: ScreenPoint2D = { x: 0, y: 0, groundY: 0, elevationZ: 0, depthSortKey: 0 },
): ScreenPoint2D {
  const dx = worldPoint.x - config.worldOriginX
  const dy = worldPoint.y - config.worldOriginY
  const z = worldPoint.z

  let rx = dx
  let ry = dy
  if (Math.abs(config.cameraYawRad) > EPSILON) {
    const c = Math.cos(-config.cameraYawRad)
    const s = Math.sin(-config.cameraYawRad)
    rx = dx * c - dy * s
    ry = dx * s + dy * c
  }

  const zoom = config.cameraZoom
  const groundScreenX =
    config.screenOriginX + zoom * (config.groundXScale * rx + config.obliqueShearX * ry)
  const groundScreenY = config.screenOriginY + zoom * (config.groundYScale * ry)
  const visualScreenY = groundScreenY - zoom * config.elevationZScale * z

  out.x = groundScreenX
  out.y = visualScreenY
  out.groundY = groundScreenY
  out.elevationZ = z
  out.depthSortKey =
    config.baseDepthOffset +
    groundScreenY * config.depthYMultiplier +
    z * config.depthZTieBreaker
  return out
}

export function projectWorldVectorToScreen(
  worldVec: ReadonlyWorldVec3,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  out: Vec2 = { x: 0, y: 0 },
): Vec2 {
  let rx = worldVec.x
  let ry = worldVec.y
  if (Math.abs(config.cameraYawRad) > EPSILON) {
    const c = Math.cos(-config.cameraYawRad)
    const s = Math.sin(-config.cameraYawRad)
    rx = worldVec.x * c - worldVec.y * s
    ry = worldVec.x * s + worldVec.y * c
  }

  const zoom = config.cameraZoom
  out.x = zoom * (config.groundXScale * rx + config.obliqueShearX * ry)
  out.y = zoom * (config.groundYScale * ry - config.elevationZScale * worldVec.z)
  return out
}

export function unprojectScreenToWorldGround(
  screenX: number,
  screenY: number,
  fixedElevationZ = 0,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const zoom = Math.abs(config.cameraZoom) > EPSILON ? config.cameraZoom : 1
  const sx = Math.abs(config.groundXScale) > EPSILON ? config.groundXScale : 1
  const sy = Math.abs(config.groundYScale) > EPSILON ? config.groundYScale : 1

  const relScreenX = (screenX - config.screenOriginX) / zoom
  const relGroundY =
    (screenY - config.screenOriginY) / zoom + config.elevationZScale * fixedElevationZ

  const ry = relGroundY / sy
  const rx = (relScreenX - config.obliqueShearX * ry) / sx

  let dx = rx
  let dy = ry
  if (Math.abs(config.cameraYawRad) > EPSILON) {
    const c = Math.cos(config.cameraYawRad)
    const s = Math.sin(config.cameraYawRad)
    dx = rx * c - ry * s
    dy = rx * s + ry * c
  }

  out.x = config.worldOriginX + dx
  out.y = config.worldOriginY + dy
  out.z = fixedElevationZ
  return out
}

// Recovers true isotropic world yaw from foreshortened screen deltas.
export function screenDeltaToWorldYaw(
  dxScreen: number,
  dyScreen: number,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): number {
  const sx = Math.abs(config.groundXScale) > EPSILON ? config.groundXScale : 1
  const sy = Math.abs(config.groundYScale) > EPSILON ? config.groundYScale : 1

  const ry = dyScreen / sy
  const rx = (dxScreen - config.obliqueShearX * ry) / sx
  return wrapAngleRad(Math.atan2(ry, rx) + config.cameraYawRad)
}

export function worldYawToScreenAngle(
  worldYawRad: number,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): number {
  const localYaw = worldYawRad - config.cameraYawRad
  const vx = config.groundXScale * Math.cos(localYaw) + config.obliqueShearX * Math.sin(localYaw)
  const vy = config.groundYScale * Math.sin(localYaw)
  return Math.atan2(vy, vx)
}

export function computeGroundDirectionForeshortening(
  worldYawRad: number,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): number {
  const localYaw = worldYawRad - config.cameraYawRad
  const c = Math.cos(localYaw)
  const s = Math.sin(localYaw)
  const vx = config.groundXScale * c + config.obliqueShearX * s
  const vy = config.groundYScale * s
  return Math.hypot(vx, vy)
}

export function computeTransverseGroundWidthFactor(
  worldYawRad: number,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): number {
  const localYaw = worldYawRad - config.cameraYawRad
  const rx = -Math.sin(localYaw)
  const ry = Math.cos(localYaw)
  const vx = config.groundXScale * rx + config.obliqueShearX * ry
  const vy = config.groundYScale * ry
  return Math.hypot(vx, vy)
}

const SCRATCH_PLANE_ORIGIN_SCREEN: ScreenPoint2D = {
  x: 0,
  y: 0,
  groundY: 0,
  elevationZ: 0,
  depthSortKey: 0,
}
const SCRATCH_PLANE_U_SCREEN: Vec2 = { x: 0, y: 0 }
const SCRATCH_PLANE_V_SCREEN: Vec2 = { x: 0, y: 0 }
const SCRATCH_DECAL_U_WORLD: WorldVec3 = { x: 1, y: 0, z: 0 }
const SCRATCH_DECAL_V_WORLD: WorldVec3 = { x: 0, y: 1, z: 0 }

export function project3DPlaneToAffine2D(
  originWorld: ReadonlyWorldVec3,
  axisUWorld: ReadonlyWorldVec3,
  axisVWorld: ReadonlyWorldVec3,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
): Affine2D {
  const originScreen = projectWorldToScreen(originWorld, config, SCRATCH_PLANE_ORIGIN_SCREEN)
  const uScreen = projectWorldVectorToScreen(axisUWorld, config, SCRATCH_PLANE_U_SCREEN)
  const vScreen = projectWorldVectorToScreen(axisVWorld, config, SCRATCH_PLANE_V_SCREEN)

  out.a = uScreen.x
  out.b = uScreen.y
  out.c = vScreen.x
  out.d = vScreen.y
  out.tx = originScreen.x
  out.ty = originScreen.y
  return out
}

export function createGroundDecalAffine2D(
  originWorld: ReadonlyWorldVec3,
  spinAngleRad: number,
  scaleX = 1,
  scaleY = scaleX,
  chirality: 1 | -1 = 1,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  out: Affine2D = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 },
): Affine2D {
  const c = Math.cos(spinAngleRad)
  const s = Math.sin(spinAngleRad)

  SCRATCH_DECAL_U_WORLD.x = c * scaleX
  SCRATCH_DECAL_U_WORLD.y = s * scaleX
  SCRATCH_DECAL_U_WORLD.z = 0

  SCRATCH_DECAL_V_WORLD.x = -s * scaleY * chirality
  SCRATCH_DECAL_V_WORLD.y = c * scaleY * chirality
  SCRATCH_DECAL_V_WORLD.z = 0

  return project3DPlaneToAffine2D(
    originWorld,
    SCRATCH_DECAL_U_WORLD,
    SCRATCH_DECAL_V_WORLD,
    config,
    out,
  )
}

export function evaluateRotationProjectionCommutator(
  localX: number,
  localY: number,
  yawRad: number,
  config: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
): {
  readonly rotateBeforeProject: Vec2
  readonly projectBeforeRotate: Vec2
  readonly errorDistancePx: number
} {
  const c = Math.cos(yawRad)
  const s = Math.sin(yawRad)

  const worldRotated: WorldVec3 = {
    x: localX * c - localY * s,
    y: localX * s + localY * c,
    z: 0,
  }
  const rbpScreen = projectWorldToScreen(worldRotated, config)
  const rotateBeforeProject: Vec2 = { x: rbpScreen.x, y: rbpScreen.y }

  const unrotatedScreen = projectWorldToScreen({ x: localX, y: localY, z: 0 }, config)
  const dx0 = unrotatedScreen.x - config.screenOriginX
  const dy0 = unrotatedScreen.y - config.screenOriginY
  const projectBeforeRotate: Vec2 = {
    x: config.screenOriginX + (dx0 * c - dy0 * s),
    y: config.screenOriginY + (dx0 * s + dy0 * c),
  }

  const errorDistancePx = Math.hypot(
    rotateBeforeProject.x - projectBeforeRotate.x,
    rotateBeforeProject.y - projectBeforeRotate.y,
  )

  return {
    rotateBeforeProject,
    projectBeforeRotate,
    errorDistancePx,
  }
}
