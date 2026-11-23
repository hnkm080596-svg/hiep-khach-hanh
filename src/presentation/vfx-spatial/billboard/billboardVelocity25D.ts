// Velocity-stretched 2.5D billboard policy solver with meridian hysteresis.

import { EPSILON, clamp, degToRad, vec3Len, wrapAngleRad } from '../math/vecAndAngle'
import { projectWorldVectorToScreen } from '../projection/camera25dProjector'
import type {
  Camera25DProjectionConfig,
  ChiralitySign,
  ReadonlyWorldVec3,
} from '../types/spatialTypes'
import type {
  BillboardSolveRequest25D,
  BillboardWorkingState,
  VelocityBillboardUprightPolicy,
} from './billboardTypes'

function resolveMeridianHemisphere(
  vel3D: ReadonlyWorldVec3,
  dirX: number,
  request: BillboardSolveRequest25D,
  projection: Camera25DProjectionConfig,
): { readonly hemiSign: ChiralitySign; readonly withinBand: boolean } {
  const cosCam = Math.cos(-projection.cameraYawRad)
  const sinCam = Math.sin(-projection.cameraYawRad)
  const camVx = vel3D.x * cosCam - vel3D.y * sinCam
  const camVy = vel3D.x * sinCam + vel3D.y * cosCam
  const camGroundSpeed = Math.hypot(camVx, camVy)
  const meridianCos = camGroundSpeed > EPSILON ? camVx / camGroundSpeed : dirX

  const prevHemi: ChiralitySign | undefined =
    request.state?.hemisphereSign ?? request.previousHemisphereSign ?? request.previousChirality
  const hystDeg = clamp(request.hysteresisDeg ?? 4.0, 0, 45.0)
  const hystSin = hystDeg > 0 ? Math.sin(degToRad(hystDeg)) + 1e-9 : 0
  const withinBand = hystDeg > 0 && Math.abs(meridianCos) <= hystSin

  let hemiSign: ChiralitySign
  if (prevHemi === 1) {
    hemiSign = meridianCos < -hystSin ? -1 : 1
  } else if (prevHemi === -1) {
    hemiSign = meridianCos > hystSin ? 1 : -1
  } else {
    hemiSign = meridianCos < -1e-9 ? -1 : 1
  }
  return { hemiSign, withinBand }
}

function applyVelocityUprightPolicy(
  policy: VelocityBillboardUprightPolicy,
  dirX: number,
  dirY: number,
  longScale: number,
  transScale: number,
  baseScaleX: number,
  extraStretch: number,
  minFloor: number,
  chirality: ChiralitySign,
  hemiSign: ChiralitySign,
  work: BillboardWorkingState,
): void {
  const { affine2D, projection, limitationNotes } = work
  if (policy === 'orthogonal_continuous') {
    work.resolvedChirality = chirality
    work.chiralityMode = 'preserved_in_basis'
    affine2D.a = dirX * longScale
    affine2D.b = dirY * longScale
    affine2D.c = -dirY * chirality * transScale
    affine2D.d = dirX * chirality * transScale
    return
  }

  work.resolvedChirality = hemiSign
  work.chiralityMode = 'overridden_by_upright_policy'
  limitationNotes.push('upright_policy_overrides_base_chirality')

  if (policy === 'hemisphere_mirror') {
    affine2D.a = dirX * longScale
    affine2D.b = dirY * longScale
    affine2D.c = -dirY * hemiSign * transScale
    affine2D.d = dirX * hemiSign * transScale
    if (affine2D.d < -1e-9) {
      work.hysteresisUprightOvershoot = true
      limitationNotes.push('hysteresis_upright_overshoot')
    }
    return
  }

  if (policy === 'sagittal_upright') {
    const minHorizScale = minFloor * baseScaleX * Math.abs(projection.cameraZoom) * extraStretch
    affine2D.a = hemiSign * Math.max(minHorizScale, Math.abs(dirX * longScale))
    affine2D.b = dirY * longScale
    affine2D.c = 0
    affine2D.d = transScale * projection.elevationZScale
    work.hasAnisotropicShear = Math.abs(affine2D.b) > 1e-5
    const trueAimRad = Math.atan2(dirY, dirX)
    work.forwardAimErrorRad = wrapAngleRad(Math.atan2(affine2D.b, affine2D.a) - trueAimRad)
    if (Math.abs(work.forwardAimErrorRad) > 1e-5) {
      limitationNotes.push('sagittal_meridian_aim_clamp')
    }
    return
  }

  const edgeDirX = Math.abs(dirX) < 1e-12 ? 0 : dirX
  affine2D.a = edgeDirX * longScale
  affine2D.b = dirY * longScale
  affine2D.c = 0
  affine2D.d = transScale * projection.elevationZScale
  work.hasAnisotropicShear = Math.abs(affine2D.b) > 1e-5
  work.isIntentionalEdgeOnMode = true
  if (Math.abs(affine2D.a * affine2D.d) <= 1e-6) {
    limitationNotes.push('intentional_edge_on_collapse')
  }
}

export function solveVelocityStretchedBillboard(
  request: BillboardSolveRequest25D,
  baseScaleX: number,
  baseScaleY: number,
  spin: number,
  chirality: ChiralitySign,
  work: BillboardWorkingState,
): void {
  const { projection } = work
  const zoom = projection.cameraZoom
  const vel3D = request.worldVelocity ?? { x: 1, y: 0, z: 0 }
  const worldSpeed = vec3Len(vel3D)
  const projVel = projectWorldVectorToScreen(vel3D, projection)
  const screenSpeed = Math.hypot(projVel.x, projVel.y)

  const minFloor = clamp(request.minForeshorteningFloor ?? 0.38, 0.05, 1.5)
  const rawForeshortening =
    worldSpeed > EPSILON && screenSpeed > EPSILON
      ? screenSpeed / (worldSpeed * Math.max(EPSILON, Math.abs(zoom)))
      : worldSpeed > EPSILON
        ? minFloor
        : 1
  work.foreshortening = clamp(Math.max(minFloor, rawForeshortening), minFloor, 1.5)

  const extraStretch = 1 + Math.max(0, request.velocityStretchFactor ?? 0) * worldSpeed
  const longScale = baseScaleX * zoom * work.foreshortening * extraStretch
  const transScale = baseScaleY * zoom
  const dirX = screenSpeed > EPSILON ? projVel.x / screenSpeed : Math.cos(spin)
  const dirY = screenSpeed > EPSILON ? projVel.y / screenSpeed : Math.sin(spin)

  const policy: VelocityBillboardUprightPolicy =
    request.uprightPolicy ??
    (request.preserveUprightLighting ? 'hemisphere_mirror' : 'orthogonal_continuous')
  work.appliedUprightPolicy = policy

  const meridian = resolveMeridianHemisphere(vel3D, dirX, request, projection)
  work.hemisphereSign = meridian.hemiSign
  work.isWithinHysteresisBand = meridian.withinBand

  applyVelocityUprightPolicy(
    policy,
    dirX,
    dirY,
    longScale,
    transScale,
    baseScaleX,
    extraStretch,
    minFloor,
    chirality,
    meridian.hemiSign,
    work,
  )
}
