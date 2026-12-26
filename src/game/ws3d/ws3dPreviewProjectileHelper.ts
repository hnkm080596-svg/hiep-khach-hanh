// Presentation-only projectile simulation helper for Ws3dSkillPreviewDriver:
// supports MP-ratio fan spread (7-ray sonic fan), curving/homing Arcane Missile notes,
// and Diablo-II-style radial Frozen Orb emission (periodic 360-deg rings + 12-needle final nova).

import type { ElementOrPhysical, SkillStageDeliverySpec } from '@/core/contracts/combat'
import type {
  SkillProjectileHomingSpec,
  SkillProjectileRadialEmitterSpec,
} from '@/core/contracts/combatVfx3d'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import {
  CANONICAL_PX_PER_METER,
  logicalAngleToWorldDir,
  normalizeSignedAngleRad,
  px46ToMeters,
  worldDirToLogicalAngleRad,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
} from '@/core/world-combat/spatial/worldCombatMeters'
import {
  computeHomingFallbackPoint,
  resolveProjectileLaunchAnglesDeg,
} from '@/core/world-combat/WorldProjectileBehaviorHelper'

export interface PreviewRadialEmitterState {
  readonly spec: SkillProjectileRadialEmitterSpec
  nextEmitAgeSec: number
  ringIndex: number
  readonly baseWorldAngleRad: number
  novaEmitted: boolean
}

export interface ActivePreviewProjectile {
  readonly projectileId: string
  readonly skillId: string
  x: number
  y: number
  vx: number
  vy: number
  dirWx: number
  dirWz: number
  speedPxPerSec: number
  rotationRad: number
  radiusPx: number
  readonly startRadiusPx?: number
  readonly endRadiusPx?: number
  readonly totalDurationSec?: number
  midSweepHitPending?: boolean
  readonly element: ElementOrPhysical
  readonly vfx3d?: SkillVfxEvent['vfx3d']
  readonly impactBurstKind: string
  readonly onHitBurstKind?: string
  readonly onHitVfx3d?: SkillVfxEvent['vfx3d']
  readonly onHitSkyBeamSpec?: SkillStageDeliverySpec['onHitSkyBeamSpec']
  skyBeamEmitted?: boolean
  ageSec: number
  remainingSec: number
  readonly homingSpec?: SkillProjectileHomingSpec
  homingTargetPt?: { readonly x: number; readonly y: number }
  readonly radialEmitter?: PreviewRadialEmitterState
}

const PREVIEW_HOMING_SPEED_RAMP_SEC = 0.35
const PREVIEW_HOMING_CLOSE_BOOST_MULT = 2.5

function createPreviewRadialEmitterState(
  spec: SkillProjectileRadialEmitterSpec | undefined,
  baseWorldAngleRad: number,
): PreviewRadialEmitterState | undefined {
  if (!spec) return undefined
  return {
    spec,
    nextEmitAgeSec: spec.firstEmitDelaySec,
    ringIndex: 0,
    baseWorldAngleRad,
    novaEmitted: false,
  }
}

export function spawnPreviewProjectilesIntoList(input: {
  readonly list: ActivePreviewProjectile[]
  readonly nextId: () => string
  readonly skillId: string
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly aimAngleRad: number
  readonly projSpec: NonNullable<SkillStageDeliverySpec['projectileSpec']>
  readonly vfx3d: SkillVfxEvent['vfx3d']
  readonly burstKind: string
  readonly onHitBurstKind?: string
  readonly onHitVfx3d?: SkillVfxEvent['vfx3d']
  readonly onHitSkyBeamSpec?: SkillStageDeliverySpec['onHitSkyBeamSpec']
  readonly skipSpawnOffset?: boolean
}): void {
  const { list, nextId, skillId, element, startX, startY, aimAngleRad, projSpec, vfx3d, burstKind, onHitBurstKind, onHitVfx3d, onHitSkyBeamSpec, skipSpawnOffset } = input
  const maxDurSec = projSpec.radialEmitterSpec ? 1.45 : projSpec.homingSpec ? 0.85 : 0.65
  const rangeSec = Math.max(0.18, Math.min(maxDurSec, projSpec.maxRangePx / Math.max(180, projSpec.speedPxPerSec)))
  const baseDir = logicalAngleToWorldDir(aimAngleRad)
  const baseWorldAng = Math.atan2(baseDir.dirWz, baseDir.dirWx)
  const speedM = px46ToMeters(projSpec.speedPxPerSec)
  const spawnOffsetM = skipSpawnOffset ? 0 : px46ToMeters(18)
  const launchAnglesDeg = resolveProjectileLaunchAnglesDeg(projSpec, 1.0)
  const hasMidSweepHit = Boolean(projSpec.pierceAll && projSpec.endRadiusPx !== undefined && (onHitBurstKind || onHitSkyBeamSpec))
  const homingTargetPt = projSpec.homingSpec
    ? computeHomingFallbackPoint(
      { x: startX, y: startY },
      aimAngleRad,
      Math.min(220, projSpec.homingSpec.fallbackForwardDistPx),
      CANONICAL_PX_PER_METER,
    )
    : undefined

  for (const offsetDeg of launchAnglesDeg) {
    const worldAng = baseWorldAng + (offsetDeg * Math.PI) / 180
    const dirWx = Math.cos(worldAng)
    const dirWz = Math.sin(worldAng)
    const offPx = worldDirToLogicalDeltaPx(dirWx, dirWz, spawnOffsetM)
    const velPx = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM)
    const radialEmitter = createPreviewRadialEmitterState(projSpec.radialEmitterSpec, worldAng)
    list.push({
      projectileId: nextId(),
      skillId,
      x: startX + offPx.dxPx,
      y: startY + offPx.dyPx,
      vx: velPx.dxPx,
      vy: velPx.dyPx,
      dirWx,
      dirWz,
      speedPxPerSec: projSpec.speedPxPerSec,
      rotationRad: worldDirToLogicalAngleRad(dirWx, dirWz),
      radiusPx: Math.max(12, projSpec.radiusPx),
      startRadiusPx: Math.max(12, projSpec.radiusPx),
      ...(projSpec.endRadiusPx !== undefined ? { endRadiusPx: projSpec.endRadiusPx } : {}),
      ...(hasMidSweepHit ? { midSweepHitPending: true } : {}),
      totalDurationSec: rangeSec,
      element,
      ...(vfx3d ? { vfx3d } : {}),
      impactBurstKind: burstKind,
      ...(onHitBurstKind ? { onHitBurstKind } : {}),
      ...(onHitVfx3d ? { onHitVfx3d } : {}),
      ...(onHitSkyBeamSpec ? { onHitSkyBeamSpec } : {}),
      ageSec: 0,
      remainingSec: rangeSec,
      ...(projSpec.homingSpec ? { homingSpec: projSpec.homingSpec, homingTargetPt } : {}),
      ...(radialEmitter ? { radialEmitter } : {}),
    })
  }
}

function stepPreviewProjectileHoming(proj: ActivePreviewProjectile, dt: number): void {
  const spec = proj.homingSpec
  if (!spec || proj.ageSec < spec.homingDelaySec) return
  const homingAge = proj.ageSec - spec.homingDelaySec
  const curSpeed = proj.speedPxPerSec * (1 + (spec.maxSpeedMultiplier - 1) * Math.min(1, homingAge / PREVIEW_HOMING_SPEED_RAMP_SEC))
  if (proj.homingTargetPt) {
    const delta = worldGroundDeltaMeters(proj.homingTargetPt.x - proj.x, proj.homingTargetPt.y - proj.y, CANONICAL_PX_PER_METER)
    const distPx = delta.distM * CANONICAL_PX_PER_METER
    const fwdDot = delta.dwx * proj.dirWx + delta.dwz * proj.dirWz
    if (distPx <= 22 || fwdDot <= 0) {
      proj.homingTargetPt = undefined
    } else if (delta.distM > 1e-4) {
      const curAngle = Math.atan2(proj.dirWz, proj.dirWx)
      const desiredAngle = Math.atan2(delta.dwz, delta.dwx)
      const angleDiff = normalizeSignedAngleRad(desiredAngle - curAngle)
      const closeBoost = spec.closeRangeTurnBoostPx > 0 && distPx < spec.closeRangeTurnBoostPx
        ? 1 + PREVIEW_HOMING_CLOSE_BOOST_MULT * (1 - distPx / spec.closeRangeTurnBoostPx)
        : 1
      const maxTurn = (spec.turnRateRadPerSec + spec.turnAccelRadPerSec2 * homingAge) * closeBoost * dt
      const nextAngle = curAngle + Math.max(-maxTurn, Math.min(maxTurn, angleDiff))
      proj.dirWx = Math.cos(nextAngle)
      proj.dirWz = Math.sin(nextAngle)
      proj.rotationRad = worldDirToLogicalAngleRad(proj.dirWx, proj.dirWz)
    }
  }
  const velPx = worldDirToLogicalDeltaPx(proj.dirWx, proj.dirWz, px46ToMeters(curSpeed))
  proj.vx = velPx.dxPx
  proj.vy = velPx.dyPx
}

function emitPreviewRadialRing(
  parent: ActivePreviewProjectile,
  emitter: PreviewRadialEmitterState,
  count: number,
  ringBaseWorldAngleRad: number,
  nextId: () => string,
  outChildren: ActivePreviewProjectile[],
): void {
  if (count <= 0) return
  const { spec } = emitter
  const speedM = px46ToMeters(spec.childSpeedPxPerSec)
  const rimM = px46ToMeters(spec.childSpawnRimOffsetPx)
  const childRangeSec = Math.max(0.18, Math.min(0.45, spec.childMaxRangePx / Math.max(180, spec.childSpeedPxPerSec)))
  const parentLayer = parent.vfx3d?.previewLayer
  const childVfx3d = parentLayer && parentLayer !== 'full' ? { ...spec.childVfx3d, previewLayer: parentLayer } : spec.childVfx3d
  const allowChildHit = parentLayer !== 'skill_only'
  for (let i = 0; i < count; i += 1) {
    const worldAng = ringBaseWorldAngleRad + (Math.PI * 2 * i) / count
    const dirWx = Math.cos(worldAng)
    const dirWz = Math.sin(worldAng)
    const offPx = worldDirToLogicalDeltaPx(dirWx, dirWz, rimM)
    const velPx = worldDirToLogicalDeltaPx(dirWx, dirWz, speedM)
    outChildren.push({
      projectileId: nextId(),
      skillId: parent.skillId,
      x: parent.x + offPx.dxPx,
      y: parent.y + offPx.dyPx,
      vx: velPx.dxPx,
      vy: velPx.dyPx,
      dirWx,
      dirWz,
      speedPxPerSec: spec.childSpeedPxPerSec,
      rotationRad: worldDirToLogicalAngleRad(dirWx, dirWz),
      radiusPx: Math.max(10, spec.childRadiusPx),
      element: parent.element,
      vfx3d: childVfx3d,
      impactBurstKind: spec.childBurstKind,
      ...(allowChildHit && spec.childOnHitBurstKind ? { onHitBurstKind: spec.childOnHitBurstKind } : {}),
      ...(allowChildHit && spec.childOnHitVfx3d ? { onHitVfx3d: spec.childOnHitVfx3d } : {}),
      ageSec: 0,
      remainingSec: childRangeSec,
    })
  }
}

function stepPreviewProjectileRadius(
  proj: ActivePreviewProjectile,
  onArrival: (proj: ActivePreviewProjectile) => void,
): void {
  if (proj.endRadiusPx === undefined || proj.startRadiusPx === undefined || !proj.totalDurationSec) return
  const frac = Math.max(0, Math.min(1, proj.ageSec / Math.max(0.05, proj.totalDurationSec)))
  proj.radiusPx = Math.round((proj.startRadiusPx + (proj.endRadiusPx - proj.startRadiusPx) * frac) * 100) / 100
  if (proj.midSweepHitPending && frac >= 0.45 && proj.remainingSec > 0) {
    proj.midSweepHitPending = false
    onArrival(proj)
  }
}

function stepPreviewRadialEmitter(
  proj: ActivePreviewProjectile,
  nextId: () => string,
  spawnedChildren: ActivePreviewProjectile[],
  onRadialAudioCue?: (cue: { readonly id: string; readonly pitch?: number; readonly volume?: number }) => void,
): void {
  const emitter = proj.radialEmitter
  if (!emitter) return
  const stepRad = (emitter.spec.ringAngularStepDeg * Math.PI) / 180
  while (proj.ageSec + 1e-6 >= emitter.nextEmitAgeSec && proj.remainingSec > 0) {
    emitPreviewRadialRing(proj, emitter, emitter.spec.needlesPerRing, emitter.baseWorldAngleRad + emitter.ringIndex * stepRad, nextId, spawnedChildren)
    if (emitter.spec.ringAudioId) {
      onRadialAudioCue?.({ id: emitter.spec.ringAudioId, pitch: Number((0.97 + Math.min(4, emitter.ringIndex) * 0.035).toFixed(3)), volume: 0.8 })
    }
    emitter.ringIndex += 1
    emitter.nextEmitAgeSec += emitter.spec.emitIntervalSec
  }
}

function finalizeExpiredPreviewProjectile(
  proj: ActivePreviewProjectile,
  nextId: () => string,
  spawnedChildren: ActivePreviewProjectile[],
  onArrival: (proj: ActivePreviewProjectile) => void,
  onRadialAudioCue?: (cue: { readonly id: string; readonly pitch?: number; readonly volume?: number }) => void,
): void {
  const emitter = proj.radialEmitter
  if (emitter && !emitter.novaEmitted && emitter.spec.finalNovaCount > 0) {
    emitter.novaEmitted = true
    const stepRad = (emitter.spec.ringAngularStepDeg * Math.PI) / 180
    emitPreviewRadialRing(proj, emitter, emitter.spec.finalNovaCount, emitter.baseWorldAngleRad + emitter.ringIndex * stepRad, nextId, spawnedChildren)
    const novaAudio = emitter.spec.finalNovaAudioId ?? emitter.spec.ringAudioId
    if (novaAudio) onRadialAudioCue?.({ id: novaAudio, pitch: 0.92, volume: 0.94 })
    return
  }
  if (!emitter) onArrival(proj)
}

export function stepPreviewProjectilesList(input: {
  readonly list: ActivePreviewProjectile[]
  readonly dt: number
  readonly nextId: () => string
  readonly onArrival: (proj: ActivePreviewProjectile) => void
  readonly onRadialAudioCue?: (cue: { readonly id: string; readonly pitch?: number; readonly volume?: number }) => void
}): void {
  const { list, dt, nextId, onArrival, onRadialAudioCue } = input
  const spawnedChildren: ActivePreviewProjectile[] = []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const proj = list[i]!
    proj.ageSec += dt
    if (proj.homingSpec) stepPreviewProjectileHoming(proj, dt)
    proj.x += proj.vx * dt
    proj.y += proj.vy * dt
    proj.remainingSec -= dt
    stepPreviewProjectileRadius(proj, onArrival)
    stepPreviewRadialEmitter(proj, nextId, spawnedChildren, onRadialAudioCue)
    if (proj.remainingSec <= 0) {
      list.splice(i, 1)
      finalizeExpiredPreviewProjectile(proj, nextId, spawnedChildren, onArrival, onRadialAudioCue)
    }
  }
  for (const child of spawnedChildren) list.push(child)
}
