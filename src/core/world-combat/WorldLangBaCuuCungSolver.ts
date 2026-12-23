// Cuu Cung Do 16-Point Auto-Micro-Sidestep Solver for Lang Ba Vi Bo toggle stance.
// Pure spatial threat evaluator: checks walkability + threat geometry across 16 spots
// inside palaceRadiusM so the hero sidesteps cleanly just outside the strike edge while
// staying anchored at base position. Zero Vue/Three/skillId/sectId dependencies.

import type { WorldPoint } from '../foundation/spatial25d'
import type { EnemySkillHitEvent } from './EnemySkillAndPhaseAi'
import type { WorldCollisionWorld } from './spatial/WorldCollisionWorld'
import {
  isPointWithinWorldConePx46,
  logicalAngleToWorldDir,
  px46ToMeters,
  resolveThrustLineHalfWidthM,
  resolveZonePxPerMeter,
  worldDirToLogicalDeltaPx,
  worldGroundDeltaMeters,
  worldGroundDistanceMeters,
} from './spatial/worldCombatMeters'

export type IncomingThreatGeometry =
  | {
      readonly kind: 'melee_cone'
      readonly origin: WorldPoint
      readonly aimAngleRad: number
      readonly radiusPx: number
      readonly arcAngleDeg: number
    }
  | {
      readonly kind: 'circle'
      readonly origin: WorldPoint
      readonly radiusPx: number
    }
  | {
      readonly kind: 'ring'
      readonly origin: WorldPoint
      readonly radiusPx: number
      readonly innerRadiusPx: number
    }
  | {
      readonly kind: 'line_corridor'
      readonly origin: WorldPoint
      readonly aimAngleRad: number
      readonly lengthPx: number
      readonly halfWidthM: number
    }
  | {
      readonly kind: 'projectile'
      readonly origin: WorldPoint
      readonly dirWx: number
      readonly dirWz: number
      readonly radiusPx: number
      readonly maxRangePx?: number
    }

export interface CuuCungSolveInput {
  readonly playerPos: WorldPoint
  readonly playerBodyRadiusPx: number
  readonly palaceRadiusM: number
  readonly threat: IncomingThreatGeometry
  readonly collisionWorld: WorldCollisionWorld
  readonly zonePxPerMeter?: number
}

export type CuuCungSolveResult =
  | {
      readonly dodged: true
      readonly dodgeDirX: number
      readonly dodgeDirZ: number
      readonly dodgeOffsetM: number
      readonly safePoint: WorldPoint
    }
  | { readonly dodged: false }

interface CandidateOffset {
  readonly dirX: number
  readonly dirZ: number
  readonly distRatio: number
}

// 16 deterministic candidate spots around the Nine Palaces circle:
// 8 staggered inner-edge spots (0.64 * R) + 8 cardinal/diagonal outer-edge spots (0.96 * R),
// preserving minimal sidesteps for narrow strikes while unlocking full 1.15m cardinal/perpendicular
// reach inside the compact 1.2m radius against wide projectiles, corridors, and wall-adjacent swings.
const CUU_CUNG_CANDIDATES: readonly CandidateOffset[] = (() => {
  const list: CandidateOffset[] = []
  for (let i = 0; i < 8; i += 1) {
    const a = ((i + 0.5) * Math.PI * 2) / 8
    list.push({ dirX: Math.cos(a), dirZ: Math.sin(a), distRatio: 0.64 })
  }
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI * 2) / 8
    list.push({ dirX: Math.cos(a), dirZ: Math.sin(a), distRatio: 0.96 })
  }
  return list
})()

const EDGE_SAFETY_MARGIN_M = 0.08

function isPointInsideCorridor(
  point: WorldPoint,
  bodyRadiusM: number,
  origin: WorldPoint,
  dirWx: number,
  dirWz: number,
  lengthM: number,
  halfWidthM: number,
  zonePxPerMeter: number,
  behindExtentM = 0,
): boolean {
  const delta = worldGroundDeltaMeters(point.x - origin.x, point.y - origin.y, zonePxPerMeter)
  const along = delta.dwx * dirWx + delta.dwz * dirWz
  if (
    along < -(behindExtentM + bodyRadiusM + EDGE_SAFETY_MARGIN_M) ||
    along > lengthM + bodyRadiusM + EDGE_SAFETY_MARGIN_M
  ) {
    return false
  }
  const perp = Math.abs(-delta.dwx * dirWz + delta.dwz * dirWx)
  return perp <= halfWidthM + bodyRadiusM + EDGE_SAFETY_MARGIN_M
}

function isPointInsideIncomingThreat(
  point: WorldPoint,
  playerBodyRadiusPx: number,
  threat: IncomingThreatGeometry,
  zonePxPerMeter?: number,
): boolean {
  const pxPerM = resolveZonePxPerMeter(zonePxPerMeter)
  const bodyM = px46ToMeters(playerBodyRadiusPx)

  if (threat.kind === 'circle') {
    const distM = worldGroundDistanceMeters(threat.origin, point, pxPerM)
    return distM <= px46ToMeters(threat.radiusPx) + bodyM + EDGE_SAFETY_MARGIN_M
  }

  if (threat.kind === 'ring') {
    const distM = worldGroundDistanceMeters(threat.origin, point, pxPerM)
    const outerM = px46ToMeters(threat.radiusPx) + bodyM + EDGE_SAFETY_MARGIN_M
    const innerM = Math.max(0, px46ToMeters(threat.innerRadiusPx) - bodyM - EDGE_SAFETY_MARGIN_M)
    return distM <= outerM && distM >= innerM
  }

  if (threat.kind === 'melee_cone') {
    const paddedRadiusPx = threat.radiusPx + 6
    const arcDeg = Math.min(360, threat.arcAngleDeg + 8)
    return isPointWithinWorldConePx46({
      origin: threat.origin,
      target: point,
      aimAngleRad: threat.aimAngleRad,
      radiusPx46: paddedRadiusPx,
      arcAngleDeg: arcDeg,
      bodyRadiusPx46: playerBodyRadiusPx,
      zonePxPerMeter: pxPerM,
    }).hit
  }

  if (threat.kind === 'line_corridor') {
    const { dirWx, dirWz } = logicalAngleToWorldDir(threat.aimAngleRad)
    return isPointInsideCorridor(
      point,
      bodyM,
      threat.origin,
      dirWx,
      dirWz,
      px46ToMeters(threat.lengthPx),
      threat.halfWidthM,
      pxPerM,
    )
  }

  const dirLen = Math.hypot(threat.dirWx, threat.dirWz)
  const ndx = dirLen > 1e-6 ? threat.dirWx / dirLen : 1
  const ndz = dirLen > 1e-6 ? threat.dirWz / dirLen : 0
  const maxRangeM = px46ToMeters(threat.maxRangePx ?? 480)
  return isPointInsideCorridor(
    point,
    bodyM,
    threat.origin,
    ndx,
    ndz,
    maxRangeM,
    px46ToMeters(threat.radiusPx),
    pxPerM,
    maxRangeM,
  )
}

function resolveThreatAxisDir(threat: IncomingThreatGeometry, playerPos: WorldPoint, pxPerM: number): { x: number; z: number } {
  if (threat.kind === 'projectile') {
    const len = Math.hypot(threat.dirWx, threat.dirWz)
    return len > 1e-6 ? { x: threat.dirWx / len, z: threat.dirWz / len } : { x: 1, z: 0 }
  }
  if (threat.kind === 'melee_cone' || threat.kind === 'line_corridor') {
    const { dirWx, dirWz } = logicalAngleToWorldDir(threat.aimAngleRad)
    return { x: dirWx, z: dirWz }
  }
  const d = worldGroundDeltaMeters(playerPos.x - threat.origin.x, playerPos.y - threat.origin.y, pxPerM)
  return d.distM > 1e-4 ? { x: d.dwx / d.distM, z: d.dwz / d.distM } : { x: 1, z: 0 }
}

export function solveCuuCungSafeSpot(input: CuuCungSolveInput): CuuCungSolveResult {
  const { playerPos, playerBodyRadiusPx, palaceRadiusM, threat, collisionWorld } = input
  if (!Number.isFinite(palaceRadiusM) || palaceRadiusM <= 0.1) return { dodged: false }
  const pxPerM = resolveZonePxPerMeter(input.zonePxPerMeter)
  const threatAxis = resolveThreatAxisDir(threat, playerPos, pxPerM)
  const navPadPx = Math.min(14, Math.max(1, playerBodyRadiusPx))

  let bestScore = Number.POSITIVE_INFINITY
  let bestRes: CuuCungSolveResult = { dodged: false }

  for (const cand of CUU_CUNG_CANDIDATES) {
    const offsetM = palaceRadiusM * cand.distRatio
    const deltaPx = worldDirToLogicalDeltaPx(cand.dirX, cand.dirZ, offsetM, pxPerM)
    const safePoint: WorldPoint = { x: playerPos.x + deltaPx.dxPx, y: playerPos.y + deltaPx.dyPx }

    if (collisionWorld.isPointBlocked(safePoint.x, safePoint.y, navPadPx)) continue
    if (!collisionWorld.isSegmentClearWithRadius(playerPos, safePoint, navPadPx)) continue
    if (isPointInsideIncomingThreat(safePoint, playerBodyRadiusPx, threat, pxPerM)) continue

    // Prefer minimal crisp edge-dodge distance and graceful perpendicular sidestep.
    const alignPenalty = Math.abs(cand.dirX * threatAxis.x + cand.dirZ * threatAxis.z) * 0.35
    const score = offsetM + alignPenalty
    if (score < bestScore) {
      bestScore = score
      bestRes = {
        dodged: true,
        dodgeDirX: cand.dirX,
        dodgeDirZ: cand.dirZ,
        dodgeOffsetM: offsetM,
        safePoint,
      }
    }
  }

  return bestRes
}

export function buildThreatFromEnemySkillEvent(ev: EnemySkillHitEvent): {
  readonly threat: IncomingThreatGeometry
  readonly isGroundHazard: boolean
} {
  if (ev.shape === 'expanding_ring') {
    return {
      threat: { kind: 'ring', origin: ev.origin, radiusPx: ev.radiusPx, innerRadiusPx: ev.innerRadiusPx ?? 0 },
      isGroundHazard: true,
    }
  }
  if (ev.shape === 'circle_aoe' || ev.shape === 'poison_ground_zone') {
    return {
      threat: { kind: 'circle', origin: ev.origin, radiusPx: ev.radiusPx },
      isGroundHazard: true,
    }
  }
  if (ev.shape === 'thrust_line') {
    return {
      threat: {
        kind: 'line_corridor',
        origin: ev.origin,
        aimAngleRad: ev.aimAngleRad,
        lengthPx: ev.radiusPx,
        halfWidthM: resolveThrustLineHalfWidthM(ev.radiusPx, ev.arcAngleDeg ?? 42),
      },
      isGroundHazard: false,
    }
  }
  return {
    threat: {
      kind: 'melee_cone',
      origin: ev.origin,
      aimAngleRad: ev.aimAngleRad,
      radiusPx: ev.radiusPx,
      arcAngleDeg: ev.arcAngleDeg ?? 90,
    },
    isGroundHazard: false,
  }
}
