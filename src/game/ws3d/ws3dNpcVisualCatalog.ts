// Canonical visual casting helpers for all 59 world NPCs across 11 zones -> 34 Co Long cel-anime actor packs.

import type { CompassDirection } from '@/core/foundation/spatial25d'
export {
  NPC_ARCHETYPE_PACK_IDS,
  NPC_VISUAL_PACK_MAP,
  resolveNpcActorPackId,
} from '@/data/npcs/npcVisualPackMap'

const ORDERED_COMPASS_8: readonly CompassDirection[] = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
]

// Deterministic FNV-1a phase offset in [0, 3.0) seconds so neighboring NPCs never sway in unison.
export function computeDeterministicPhaseOffsetSec(npcId: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < npcId.length; i += 1) {
    hash ^= npcId.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return ((hash % 3000) / 1000)
}

// Maps world XZ vector from NPC toward hero into the nearest discrete 8-way compass facing.
export function directionFromDeltaXZ(
  dx: number,
  dz: number,
  fallback: CompassDirection = 'south',
): CompassDirection {
  if (dx * dx + dz * dz < 1e-4) return fallback
  const angleRad = Math.atan2(dx, dz)
  const sector = Math.round(angleRad / (Math.PI * 0.25))
  const idx = ((sector % 8) + 8) % 8
  return ORDERED_COMPASS_8[idx] ?? fallback
}
