import { describe, expect, it } from 'vitest'
import { WORLD_25D_GROUND_Y_RATIO } from '@/core/foundation/spatial25d'
import {
  CANONICAL_GAME_25D_PITCH_DEG,
  CANONICAL_GAME_25D_PROJECTION,
  CANONICAL_GAME_25D_Y_SCALE,
  GAME_SPATIAL_VFX_ENGINE,
  PROJECTION_PRESETS,
  SpatialVfxEngine25D,
  affine2DIdentity,
  affine2DInvert,
  affine2DMultiply,
  affine2DTransformPoint,
  affine2DTransformVector,
  analyzeSingleSprite2DLimitations,
  applySVDTransformToContainerAndSprite,
  applySolvedBillboardTRSApproximation,
  attachPhaser4AffineQuadTransformer,
  buildCurveArcLengthLUT,
  computeBillboardQuad2D,
  computeOrbitalSandwichDepth,
  createCamera25DFromPitchYaw,
  createSpatialFrame3D,
  createSpatialFrameFromAim3D,
  createSpatialVfxEngine25D,
  draw25DGroundCircleTelegraph,
  draw25DGroundConeTelegraph,
  draw25DRibbonStrip,
  evaluateBallisticParticle3DAtTime,
  evaluateRotationProjectionCommutator,
  getAttachedAffineQuadController,
  getProjectionPreset,
  getRegisteredAffineQuadController,
  inspectPhaserGameObjectLifecycle,
  inspectSpatialFrameInvertibility,
  lerpAngleRad,
  localNormalToWorld,
  mapArcFractionToParameterU,
  octantIndexToWorldYawRad,
  offsetCurveFrameIn3D,
  projectParticleStateTo25D,
  quatFromAxisAngle,
  quatFromUnitVectors,
  quatMultiply,
  quatSlerp,
  radToDeg,
  recomposeSVDToAffine2D,
  reflectSpatialFrameLateral,
  reinitializePooledSpatialGameObject,
  releasePooledSpatialGameObject,
  spawnParticle3D,
  stepParticleKinematics3D,
  transformCubicBezierToWorld,
  tryStepParticleKinematics3D,
  tryWorldPointToLocal,
  vec3,
  vec3Copy,
  vec3Lerp,
  vec3LenSq,
  vec3ScaleAndAdd,
  worldPointToLocal,
  worldVectorToLocal,
  worldYawToScreenAngle,
  writeRibbonStripToRopeVertices,
} from './index'

describe('SpatialVfxEngine25D and modular 2.5D spatial math', () => {
  it('synchronizes canonical camera projection (0.62) with core spatial25d ratio', () => {
    expect(CANONICAL_GAME_25D_Y_SCALE).toBe(0.62)
    expect(WORLD_25D_GROUND_Y_RATIO).toBe(CANONICAL_GAME_25D_Y_SCALE)
    expect(CANONICAL_GAME_25D_PITCH_DEG).toBeCloseTo(38.3163, 3)
    expect(CANONICAL_GAME_25D_PROJECTION.groundYScale).toBe(0.62)
    expect(GAME_SPATIAL_VFX_ENGINE.projection.groundYScale).toBe(0.62)
    expect(getProjectionPreset('combat_ground').groundYScale).toBe(0.55)
    expect(createCamera25DFromPitchYaw(30).groundYScale).toBeCloseTo(0.5, 3)
    expect(createSpatialVfxEngine25D('dimetric_2to1').projection.groundYScale).toBe(0.5)
  })

  it('resolves true 3D aim without double-foreshortening and projects rings/cones', () => {
    const engine = new SpatialVfxEngine25D('overworld_25d')
    const fromScreen = { x: 400, y: 300 }
    const aim = engine.resolveAim25D(fromScreen, { x: 500, y: 362 })
    expect(aim.worldYawRad).toBeCloseTo(Math.PI / 4, 5)
    expect(aim.worldDistance).toBeCloseTo(Math.hypot(100, 100), 5)
    expect(aim.chirality).toBe(1)

    const aimWest = engine.resolveAim25D(fromScreen, { x: 300, y: 362 })
    expect(aimWest.worldYawRad).toBeCloseTo((3 * Math.PI) / 4, 5)
    expect(aimWest.chirality).toBe(-1)

    const circle = engine.projectGroundCirclePoints(fromScreen, 100, 4)
    expect(circle[1]?.y).toBeCloseTo(362, 4)
    const cone = engine.projectGroundConePoints(fromScreen, -Math.PI / 2, Math.PI / 2, 100, 2)
    expect(cone[2]?.y).toBeCloseTo(238, 4)
    expect(engine.projectGroundArcPoints(fromScreen, 80, 0, Math.PI, 4)).toHaveLength(5)
    expect(engine.projectGroundBoxPoints(fromScreen, 0, 120, 40)).toHaveLength(4)
    expect(engine.projectGroundRingPoint(fromScreen, 100, Math.PI / 2).y).toBeCloseTo(362, 4)
    expect(worldYawToScreenAngle(0, PROJECTION_PRESETS.overworld_25d)).toBeCloseTo(0, 5)
    expect(evaluateRotationProjectionCommutator(100, 0, Math.PI / 4).errorDistancePx).toBeGreaterThan(1)
  })

  it('solves ground decals across 360 deg without vertical distortion and keeps sagittal +Z upright', () => {
    const engine = GAME_SPATIAL_VFX_ENGINE
    for (let deg = 0; deg < 360; deg += 45) {
      const decal = engine.solveGroundDecal({
        screenX: 500,
        screenY: 400,
        scaleX: 2.0,
        scaleY: 2.0,
        spinRad: (deg * Math.PI) / 180,
      })
      expect(decal.isDegenerate).toBe(false)
      expect(decal.determinant).toBeCloseTo(2.0 * 2.0 * 0.62, 4)
      const quad = computeBillboardQuad2D(decal, 64, 64)
      expect(Math.abs(quad.determinant)).toBeGreaterThan(1)
    }

    for (let oct = 0; oct < 8; oct += 1) {
      const strike = engine.solveSagittalStrike25D({
        screenX: 320,
        screenY: 240,
        worldYawRad: octantIndexToWorldYawRad(oct as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7),
        scaleX: 1.5,
      })
      expect(strike.isDegenerate).toBe(false)
      expect(strike.affine2D.c).toBeCloseTo(0, 6)
      expect(strike.affine2D.d).toBeGreaterThan(0)
    }

    const axial = engine.solveAxialVertical25D({ screenX: 100, screenY: 100, scaleX: 1 })
    expect(axial.affine2D.c).toBe(0)
    const vel = engine.solveVelocityBillboard25D({ screenX: 100, screenY: 100, worldYawRad: 0, scaleX: 1 })
    expect(vel.isDegenerate).toBe(false)
    expect(computeOrbitalSandwichDepth({ x: 10, y: 20, z: 0 }, 10, 100).layer).toBe('in_front_of_actor')
  })

  it('supports 3D math, frames, curves, particles, directional sprites, and Phaser quad lifecycle', () => {
    const m = affine2DIdentity()
    expect(affine2DTransformPoint(m, 3, 4)).toEqual({ x: 3, y: 4 })
    expect(affine2DTransformVector(m, 2, -1)).toEqual({ x: 2, y: -1 })
    expect(affine2DInvert(affine2DMultiply(m, m))).not.toBeNull()
    expect(recomposeSVDToAffine2D(GAME_SPATIAL_VFX_ENGINE.solveGroundDecal({ screenX: 0, screenY: 0, scaleX: 1 }).svd).a).toBeCloseTo(1, 5)

    const v = vec3(1, 2, 3)
    expect(vec3LenSq(vec3Copy(v))).toBe(14)
    expect(vec3Lerp(v, vec3(3, 6, 9), 0.5).x).toBeCloseTo(2, 5)
    expect(vec3ScaleAndAdd(v, vec3(1, 0, 0), 2).x).toBe(3)
    expect(radToDeg(lerpAngleRad(0, Math.PI / 2, 0.5))).toBeCloseTo(45, 5)

    const q1 = quatFromAxisAngle({ x: 0, y: 0, z: 1 }, 0)
    const q2 = quatFromUnitVectors({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
    expect(quatSlerp(quatMultiply(q1, q2), q2, 0.5).w).toBeGreaterThan(0)

    const frame = createSpatialFrameFromAim3D({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 })
    expect(inspectSpatialFrameInvertibility(frame).isInvertible).toBe(true)
    expect(localNormalToWorld(frame, { x: 0, y: 0, z: 1 }).z).toBeCloseTo(1, 5)
    expect(tryWorldPointToLocal(frame, { x: 5, y: 0, z: 0 }).ok).toBe(true)
    expect(worldPointToLocal(frame, { x: 5, y: 0, z: 0 }).x).toBeCloseTo(5, 5)
    expect(worldVectorToLocal(frame, { x: 0, y: 3, z: 0 }).y).toBeCloseTo(3, 5)
    expect(reflectSpatialFrameLateral(createSpatialFrame3D({ yawRad: 0 })).chirality).toBe(-1)

    const traj = GAME_SPATIAL_VFX_ENGINE.createFlightTrajectory3D(
      { x: 200, y: 300 },
      { x: 600, y: 300 },
      { bendPx: 60 },
    )
    expect(traj.sample(0.5).worldPosition.z).toBeGreaterThan(20)
    const ribbon = traj.extrudeRibbon(0.1, 0.9, 14, 8)
    expect(ribbon).toHaveLength(8)

    const bezierWorld = transformCubicBezierToWorld(traj.curve3D, frame)
    const lut = buildCurveArcLengthLUT(bezierWorld, frame, 16)
    expect(mapArcFractionToParameterU(lut, 0.5)).toBeGreaterThan(0)

    const particle = spawnParticle3D(frame, { x: 0, y: 0, z: 10 }, { x: 20, y: 0, z: 50 })
    expect(tryStepParticleKinematics3D(particle, 0.1, frame).ok).toBe(true)
    stepParticleKinematics3D(particle, 0.1, frame)
    expect(projectParticleStateTo25D(particle, frame).normalizedAge).toBeGreaterThan(0)
    expect(evaluateBallisticParticle3DAtTime(frame, { x: 0, y: 0, z: 10 }, { x: 10, y: 0, z: 40 }, 0.2, { collideWithGround: true }).worldPos.z).toBeGreaterThanOrEqual(0)

    const sock = GAME_SPATIAL_VFX_ENGINE.resolveActorSocketScreen25D({ x: 300, y: 200 }, Math.PI / 2, 'hand_main')
    expect(sock.isInFrontOfActorBody).toBe(true)
    expect(GAME_SPATIAL_VFX_ENGINE.resolveOctant25D(0).directionName).toBe('east')
    expect(GAME_SPATIAL_VFX_ENGINE.resolveOctantFromScreenDelta25D(0, 62).directionName).toBe('south')

    const dirRes = GAME_SPATIAL_VFX_ENGINE.resolveDirectionalSprite25D(
      { id: 'palm', topology: 'east_side_profile_1way' },
      100,
      100,
      Math.PI,
    )
    expect(dirRes.chirality).toBe(-1)
    expect(analyzeSingleSprite2DLimitations({ id: 'palm', topology: 'east_side_profile_1way' }).recommendedFallbackStrategy).toBe('sagittal_vertical_affine2d')
    expect(GAME_SPATIAL_VFX_ENGINE.solveStackedParallaxSlices25D([{ sliceId: 'core', forwardOffsetX: 0 }], { x: 100, y: 100 }, 0)).toHaveLength(1)
    expect(GAME_SPATIAL_VFX_ENGINE.solveFallingStrike25D({ targetScreenX: 200, targetScreenY: 200, dropProgress: 0.5, baseScale: 1 }).screenX).toBeCloseTo(200, 3)

    const mockSprite = {
      x: 0,
      y: 0,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      flipX: false,
      flipY: false,
      depth: 0,
      customRenderNodes: {} as Record<string, unknown>,
      defaultRenderNodes: { Transformer: { name: 'default' } },
      setRenderNodeRole(_r: string, _n: unknown) {
        return this
      },
    }
    const ctrl = attachPhaser4AffineQuadTransformer(mockSprite)
    expect(getAttachedAffineQuadController(mockSprite)).toBe(ctrl)
    expect(getRegisteredAffineQuadController(mockSprite)).toBe(ctrl)
    expect(inspectPhaserGameObjectLifecycle(mockSprite).canAttach).toBe(true)
    const decalSolved = GAME_SPATIAL_VFX_ENGINE.applyGroundDecalToSprite(mockSprite, { screenX: 50, screenY: 60, scaleX: 1 })
    applySVDTransformToContainerAndSprite({ x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }, decalSolved.svd)
    applySolvedBillboardTRSApproximation(mockSprite, decalSolved)
    GAME_SPATIAL_VFX_ENGINE.applySagittalStrikeToSprite(mockSprite, { screenX: 10, screenY: 20, worldYawRad: 0, scaleX: 1 })
    GAME_SPATIAL_VFX_ENGINE.applyVelocityBillboardToSprite(mockSprite, { screenX: 10, screenY: 20, worldYawRad: 0, scaleX: 1 })
    GAME_SPATIAL_VFX_ENGINE.attachAffineQuadControllerIfSupported(mockSprite, decalSolved.affine2D, 10)
    releasePooledSpatialGameObject(mockSprite)
    expect(reinitializePooledSpatialGameObject(mockSprite).ok).toBe(true)
    GAME_SPATIAL_VFX_ENGINE.reinitializePooledSprite(mockSprite)
    GAME_SPATIAL_VFX_ENGINE.releasePooledSprite(mockSprite)

    const gCommands: string[] = []
    const mockGraphics = {
      lineStyle: () => gCommands.push('lineStyle'),
      fillStyle: () => gCommands.push('fillStyle'),
      beginPath: () => gCommands.push('beginPath'),
      moveTo: () => gCommands.push('moveTo'),
      lineTo: () => gCommands.push('lineTo'),
      closePath: () => gCommands.push('closePath'),
      fillPath: () => gCommands.push('fillPath'),
      strokePath: () => gCommands.push('strokePath'),
    }
    draw25DGroundCircleTelegraph(mockGraphics, { x: 0, y: 0, z: 0 }, 40, PROJECTION_PRESETS.overworld_25d, { fillColor: 0xff0000, fillAlpha: 0.3 })
    draw25DGroundConeTelegraph(mockGraphics, { x: 0, y: 0, z: 0 }, 0, 0.5, 40, PROJECTION_PRESETS.overworld_25d, { strokeColor: 0x00ff00 })
    draw25DRibbonStrip(mockGraphics, ribbon, { fillColor: 0xffffff })

    const rope = { vertices: new Float32Array(32), dirty: true }
    expect(writeRibbonStripToRopeVertices(rope, ribbon)).toBe(8)
    expect(rope.dirty).toBe(false)
    expect(
      offsetCurveFrameIn3D(
        {
          u: 0, arcFraction: 0, arcLength: 0, position: { x: 0, y: 0, z: 0 },
          derivative: { x: 1, y: 0, z: 0 }, tangent: { x: 1, y: 0, z: 0 },
          normal: { x: 0, y: 1, z: 0 }, binormal: { x: 0, y: 0, z: 1 },
          screenPos: { x: 0, y: 0, groundY: 0, elevationZ: 0, depthSortKey: 0 },
          screenTangent: { x: 1, y: 0 }, screenNormal: { x: 0, y: 1 }, foreshortening: 1,
        },
        2,
        3,
      ),
    ).toEqual({ x: 0, y: 2, z: 3 })
  })
})
