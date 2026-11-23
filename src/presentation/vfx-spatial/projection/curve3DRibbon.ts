// Twist-free Parallel Transport (Bishop RMF) ribbon sampling and 2.5D extrusion.

import {
  EPSILON,
  vec3Add,
  vec3Cross,
  vec3Dot,
  vec3Len,
  vec3Normalize,
  vec3Scale,
  vec3Sub,
} from '../math/vecAndAngle'
import type {
  Camera25DProjectionConfig,
  CurveFrame3D,
  SpatialBasis3D,
  Vec2,
  WorldVec3,
} from '../types/spatialTypes'
import { projectWorldToScreen, projectWorldVectorToScreen } from './camera25dProjector'
import { evaluateWorldCurve3D, type LocalCurve3DSpec } from './curve3DEval'
import { buildCurveArcLengthLUT, mapArcFractionToParameterU } from './curve3DLut'
import { PROJECTION_PRESETS } from './projectionPresets'

export type RibbonNormalMode = 'screen_ribbon' | 'world_ribbon'

export interface RibbonEdgeSample25D {
  readonly center: Vec2
  readonly left: Vec2
  readonly right: Vec2
  readonly halfWidthPx: number
  readonly u: number
  readonly arcFraction: number
  readonly depthSortKey: number
}

function propagateDoubleReflectionFrame(
  pos0: WorldVec3,
  t0: WorldVec3,
  n1_0: WorldVec3,
  pos1: WorldVec3,
  t1: WorldVec3,
  outN1: WorldVec3 = { x: 0, y: 0, z: 1 },
): WorldVec3 {
  const v1 = vec3Sub(pos1, pos0)
  const c1 = vec3Dot(v1, v1)
  if (c1 <= EPSILON * EPSILON) {
    outN1.x = n1_0.x
    outN1.y = n1_0.y
    outN1.z = n1_0.z
    return outN1
  }

  const twoOverC1 = 2 / c1
  const v1DotN = vec3Dot(v1, n1_0)
  const v1DotT = vec3Dot(v1, t0)

  const rL: WorldVec3 = {
    x: n1_0.x - twoOverC1 * v1DotN * v1.x,
    y: n1_0.y - twoOverC1 * v1DotN * v1.y,
    z: n1_0.z - twoOverC1 * v1DotN * v1.z,
  }
  const tL: WorldVec3 = {
    x: t0.x - twoOverC1 * v1DotT * v1.x,
    y: t0.y - twoOverC1 * v1DotT * v1.y,
    z: t0.z - twoOverC1 * v1DotT * v1.z,
  }

  const v2 = vec3Sub(t1, tL)
  const c2 = vec3Dot(v2, v2)
  if (c2 <= EPSILON * EPSILON) {
    return vec3Normalize(rL, { x: 0, y: 0, z: 1 }, outN1)
  }

  const twoOverC2 = 2 / c2
  const v2DotRL = vec3Dot(v2, rL)
  const rawN1: WorldVec3 = {
    x: rL.x - twoOverC2 * v2DotRL * v2.x,
    y: rL.y - twoOverC2 * v2DotRL * v2.y,
    z: rL.z - twoOverC2 * v2DotRL * v2.z,
  }

  const projT1 = vec3Dot(rawN1, t1)
  rawN1.x -= projT1 * t1.x
  rawN1.y -= projT1 * t1.y
  rawN1.z -= projT1 * t1.z

  return vec3Normalize(rawN1, { x: 0, y: 0, z: 1 }, outN1)
}

interface BishopStepCursor {
  prevU: number
  prevPos: WorldVec3
  prevT: WorldVec3
  currentN1: WorldVec3
}

function advanceBishopSubSteps(
  spec: LocalCurve3DSpec,
  frame: SpatialBasis3D,
  targetU: number,
  subSteps: number,
  cursor: BishopStepCursor,
): { readonly position: WorldVec3; readonly derivative: WorldVec3 } {
  const position: WorldVec3 = { x: 0, y: 0, z: 0 }
  const derivative: WorldVec3 = { x: 1, y: 0, z: 0 }
  const startU = cursor.prevU

  for (let s = 1; s <= subSteps; s++) {
    const subU = startU + ((targetU - startU) * s) / subSteps
    const subPos: WorldVec3 = { x: 0, y: 0, z: 0 }
    const subDeriv: WorldVec3 = { x: 1, y: 0, z: 0 }
    evaluateWorldCurve3D(spec, frame, subU, subPos, subDeriv)
    const subT = vec3Normalize(subDeriv, cursor.prevT)
    cursor.currentN1 = propagateDoubleReflectionFrame(
      cursor.prevPos,
      cursor.prevT,
      cursor.currentN1,
      subPos,
      subT,
    )
    cursor.prevPos = subPos
    cursor.prevT = subT
    if (s === subSteps) {
      position.x = subPos.x
      position.y = subPos.y
      position.z = subPos.z
      derivative.x = subDeriv.x
      derivative.y = subDeriv.y
      derivative.z = subDeriv.z
    }
  }
  cursor.prevU = targetU
  return { position, derivative }
}

function resolveScreenRibbonVectors(
  spec: LocalCurve3DSpec,
  frame: SpatialBasis3D,
  projection: Camera25DProjectionConfig,
  deriv: WorldVec3,
  tangent: WorldVec3,
  currentN1: WorldVec3,
  binormal: WorldVec3,
  ribbonMode: RibbonNormalMode,
  worldWeightN1: number,
  worldWeightN2: number,
  prevScreenTangent: Vec2,
): { readonly screenTangent: Vec2; readonly screenNormal: Vec2; readonly foreshortening: number } {
  const isHelixScreen = spec.kind === 'helix_spiral3d' && ribbonMode === 'screen_ribbon'
  const screenDerivVec = projectWorldVectorToScreen(deriv, projection)
  const carrierScreenVec = isHelixScreen
    ? projectWorldVectorToScreen(
        vec3Normalize({
          x: tangent.x + frame.forward.x * 2.4,
          y: tangent.y + frame.forward.y * 2.4,
          z: tangent.z + frame.forward.z * 2.4,
        }),
        projection,
      )
    : screenDerivVec

  const worldDerivLen = vec3Len(deriv)
  const screenDerivLen = Math.hypot(screenDerivVec.x, screenDerivVec.y)
  const carrierScreenLen = Math.hypot(carrierScreenVec.x, carrierScreenVec.y)
  const foreshortening =
    worldDerivLen > EPSILON
      ? Math.max(0, Math.min(1.5, screenDerivLen / (worldDerivLen * projection.cameraZoom)))
      : 1

  const screenTangent: Vec2 =
    carrierScreenLen > EPSILON
      ? { x: carrierScreenVec.x / carrierScreenLen, y: carrierScreenVec.y / carrierScreenLen }
      : prevScreenTangent

  const perpScreen: Vec2 = {
    x: -screenTangent.y * frame.chirality,
    y: screenTangent.x * frame.chirality,
  }

  if (ribbonMode === 'world_ribbon') {
    const worldBladeNormal: WorldVec3 = {
      x: currentN1.x * worldWeightN1 + binormal.x * worldWeightN2,
      y: currentN1.y * worldWeightN1 + binormal.y * worldWeightN2,
      z: currentN1.z * worldWeightN1 + binormal.z * worldWeightN2,
    }
    const projWorldN = projectWorldVectorToScreen(worldBladeNormal, projection)
    const projLen = Math.hypot(projWorldN.x, projWorldN.y)
    if (projLen > EPSILON) {
      return {
        screenTangent,
        screenNormal: { x: projWorldN.x / projLen, y: projWorldN.y / projLen },
        foreshortening,
      }
    }
  }
  return { screenTangent, screenNormal: perpScreen, foreshortening }
}

export function sampleTrajectoryParallelTransportFrames(
  spec: LocalCurve3DSpec,
  frame: SpatialBasis3D,
  projection: Camera25DProjectionConfig = PROJECTION_PRESETS.overworld_25d,
  sampleCount = 32,
  constantSpeed = true,
  ribbonMode: RibbonNormalMode = 'screen_ribbon',
): readonly CurveFrame3D[] {
  const count = Math.max(2, Math.floor(sampleCount))
  const lut = buildCurveArcLengthLUT(spec, frame, 512)
  const results: CurveFrame3D[] = []

  const pos0: WorldVec3 = { x: 0, y: 0, z: 0 }
  const deriv0: WorldVec3 = { x: 1, y: 0, z: 0 }
  evaluateWorldCurve3D(spec, frame, 0, pos0, deriv0)
  const t0 = vec3Normalize(deriv0, frame.forward)

  const seedUp = Math.abs(vec3Dot(t0, frame.up)) < 0.92 ? frame.up : frame.right
  const projSeed = vec3Dot(seedUp, t0)
  const initialN1 = vec3Normalize({
    x: seedUp.x - projSeed * t0.x,
    y: seedUp.y - projSeed * t0.y,
    z: seedUp.z - projSeed * t0.z,
  })
  const b0 = vec3Normalize(vec3Scale(vec3Cross(t0, initialN1), frame.chirality), frame.right)

  const pN1 = projectWorldVectorToScreen(initialN1, projection)
  const pN2 = projectWorldVectorToScreen(b0, projection)
  const preferN1 = Math.hypot(pN1.x, pN1.y) >= Math.hypot(pN2.x, pN2.y)
  const worldWeightN1 = preferN1 ? 1 : 0
  const worldWeightN2 = preferN1 ? 0 : 1

  const cursor: BishopStepCursor = {
    prevU: 0,
    prevPos: { ...pos0 },
    prevT: { ...t0 },
    currentN1: initialN1,
  }
  let prevScreenTangent: Vec2 = { x: 1, y: 0 }
  const subStepsPerInterval = Math.max(1, Math.ceil(256 / Math.max(1, count - 1)))

  for (let i = 0; i < count; i++) {
    const arcFraction = i / (count - 1)
    const u = constantSpeed ? mapArcFractionToParameterU(lut, arcFraction) : arcFraction
    const sample =
      i > 0
        ? advanceBishopSubSteps(spec, frame, u, subStepsPerInterval, cursor)
        : evaluateWorldCurve3D(spec, frame, u)

    const tangent = vec3Normalize(sample.derivative, frame.forward)
    const binormal = vec3Normalize(
      vec3Scale(vec3Cross(tangent, cursor.currentN1), frame.chirality),
      frame.right,
    )
    const screenPos = projectWorldToScreen(sample.position, projection)
    const screenVecs = resolveScreenRibbonVectors(
      spec,
      frame,
      projection,
      sample.derivative,
      tangent,
      cursor.currentN1,
      binormal,
      ribbonMode,
      worldWeightN1,
      worldWeightN2,
      prevScreenTangent,
    )
    prevScreenTangent = screenVecs.screenTangent

    results.push({
      u,
      arcFraction,
      arcLength: arcFraction * lut.totalLength,
      position: sample.position,
      derivative: sample.derivative,
      tangent,
      normal: { ...cursor.currentN1 },
      binormal,
      screenPos,
      screenTangent: screenVecs.screenTangent,
      screenNormal: screenVecs.screenNormal,
      foreshortening: screenVecs.foreshortening,
    })
  }

  return results
}

export function extrudeRibbonStrip25D(
  frames: readonly CurveFrame3D[],
  halfWidthFn: number | ((arcFraction: number, frame: CurveFrame3D) => number),
  minForeshorteningRatio = 0.42,
): readonly RibbonEdgeSample25D[] {
  return frames.map((f) => {
    const baseHalfWidth =
      typeof halfWidthFn === 'function' ? halfWidthFn(f.arcFraction, f) : halfWidthFn
    const scaleFactor = Math.max(minForeshorteningRatio, Math.min(1, f.foreshortening + 0.25))
    const halfW = baseHalfWidth * scaleFactor
    const nx = f.screenNormal.x * halfW
    const ny = f.screenNormal.y * halfW

    return {
      center: { x: f.screenPos.x, y: f.screenPos.y },
      left: { x: f.screenPos.x - nx, y: f.screenPos.y - ny },
      right: { x: f.screenPos.x + nx, y: f.screenPos.y + ny },
      halfWidthPx: halfW,
      u: f.u,
      arcFraction: f.arcFraction,
      depthSortKey: f.screenPos.depthSortKey,
    }
  })
}

export function offsetCurveFrameIn3D(
  curveFrame: CurveFrame3D,
  normalOffset: number,
  binormalOffset: number,
  out: WorldVec3 = { x: 0, y: 0, z: 0 },
): WorldVec3 {
  const nScaled = vec3Scale(curveFrame.normal, normalOffset)
  const bScaled = vec3Scale(curveFrame.binormal, binormalOffset)
  return vec3Add(curveFrame.position, vec3Add(nScaled, bScaled), out)
}
