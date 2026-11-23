// Pure geometry and HUD snapshot helpers for the 2.5D Breakthrough Arena.

import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  type BreakthroughPhaseId,
} from '../contracts/breakthrough'
import { SKILL_SLOT_IDS, type CombatSkillDef, type SkillSlotId } from '../contracts/combat'
import type { WorldSkillSlotHudState } from '../contracts/worldRuntime'
import { WORLD_25D_GROUND_Y_RATIO, type WorldPoint } from '../foundation/spatial25d'

export const TOTAL_BREAKTHROUGH_WAVES = 9
export const DAIS_CENTER = BREAKTHROUGH_ARENA_DIMENSIONS.daisCenter
export const MAX_ARENA_PLAYER_DIST_PX = BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx - 20
export const QI_NODE_INTERACT_RADIUS_PX = 68

const SLOT_KEY_LABELS: Readonly<Record<SkillSlotId, string>> = {
  auto: '1',
  special: '2',
  agile: '3',
  ultimate: '4',
}

export function daisGroundDistance(a: WorldPoint, b: WorldPoint): number {
  const dx = a.x - b.x
  const dyNorm = (a.y - b.y) / WORLD_25D_GROUND_Y_RATIO
  return Math.hypot(dx, dyNorm)
}

export function clampPointToDais(point: WorldPoint, maxRadius: number): WorldPoint {
  const dx = point.x - DAIS_CENTER.x
  const dyNorm = (point.y - DAIS_CENTER.y) / WORLD_25D_GROUND_Y_RATIO
  const dist = Math.hypot(dx, dyNorm)
  if (dist <= maxRadius || dist <= 0) return point
  const scale = maxRadius / dist
  return {
    x: DAIS_CENTER.x + dx * scale,
    y: DAIS_CENTER.y + dyNorm * scale * WORLD_25D_GROUND_Y_RATIO,
  }
}

export function phaseForBreakthroughWave(wave: number): Exclude<BreakthroughPhaseId, 'settled'> {
  if (wave <= 3) return 'mind_demon'
  if (wave <= 6) return 'inner_fire'
  return 'grandmaster_phantom'
}

export function buildBreakthroughSkillHudSlots(
  equipped: Readonly<Record<SkillSlotId, CombatSkillDef>>,
  slotCooldowns: Readonly<Record<SkillSlotId, number>>,
  playerMp: number,
): WorldSkillSlotHudState[] {
  return SKILL_SLOT_IDS.map((slotId) => {
    const skill = equipped[slotId]
    const rem = slotCooldowns[slotId]
    return {
      slotId,
      keyLabel: SLOT_KEY_LABELS[slotId],
      skillId: skill.skillId,
      nameKey: skill.nameKey,
      element: skill.element,
      mpCost: skill.mpCost,
      cooldownSec: skill.cooldownSec,
      remainingCooldownSec: Math.round(rem * 100) / 100,
      engageRangePx: skill.engageRangePx,
      isReady: rem <= 0 && playerMp >= skill.mpCost,
    }
  })
}
