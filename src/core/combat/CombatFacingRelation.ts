// Meter-space facing relation between an attacker and a target's aim direction.
// Split out of assembledCombatAdapter to keep that file under the QA LOC gate.

import { DEFAULT_WORLD_PX_PER_METER, WORLD_25D_GROUND_Y_RATIO, type WorldPoint } from '../foundation/spatial25d'

export type AttackFacingRelation = 'front' | 'flank' | 'back'

export function resolveMeterSpaceFacingRelation(
  attackerPos: WorldPoint,
  targetPos: WorldPoint,
  targetAimAngleRad: number,
  pxPerMeter = DEFAULT_WORLD_PX_PER_METER,
): AttackFacingRelation {
  const safePxM = pxPerMeter > 0 && Number.isFinite(pxPerMeter) ? pxPerMeter : DEFAULT_WORLD_PX_PER_METER
  const pyPerM = safePxM * WORLD_25D_GROUND_Y_RATIO
  const dxM = (attackerPos.x - targetPos.x) / safePxM
  const dzM = (attackerPos.y - targetPos.y) / pyPerM
  const distM = Math.hypot(dxM, dzM)
  if (distM <= 1e-4) return 'front'
  const aimFxM = Math.cos(targetAimAngleRad) / safePxM
  const aimFzM = Math.sin(targetAimAngleRad) / pyPerM
  const aimLenM = Math.hypot(aimFxM, aimFzM)
  if (aimLenM <= 1e-4) return 'front'
  const dot = (dxM / distM) * (aimFxM / aimLenM) + (dzM / distM) * (aimFzM / aimLenM)
  if (dot < -0.5) return 'back'
  if (dot <= 0.35) return 'flank'
  return 'front'
}
