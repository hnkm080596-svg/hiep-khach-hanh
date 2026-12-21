// Canonical 3 diegetic [E] Incense Shrines for non-cheat daily karma (+2 Fu Yuan/day, 0 Wu Xing, shared UTC cap).
// All coordinates verified walkable across Shaolin, Wudang, and Starter Courtyard zones.

import type { ZoneId } from '../../core/foundation/ids'
import type { WorldPoint } from '../../core/foundation/spatial25d'

export interface WorldIncenseShrineDef {
  readonly shrineId: string
  readonly zoneId: ZoneId
  readonly nameKey: string
  readonly position: WorldPoint
  readonly interactRadiusPx: number
}

export const WORLD_INCENSE_SHRINES: readonly WorldIncenseShrineDef[] = [
  {
    shrineId: 'shrine_thieu_lam_dai_hung',
    zoneId: 'sect_tung_son_thieu_lam',
    nameKey: 'world.shrines.thieuLamDaiHung',
    position: { x: 2600, y: 1200 },
    interactRadiusPx: 155,
  },
  {
    shrineId: 'shrine_vo_dang_tu_tieu',
    zoneId: 'sect_vo_dang',
    nameKey: 'world.shrines.voDangTuTieu',
    position: { x: 2600, y: 1500 },
    interactRadiusPx: 155,
  },
  {
    shrineId: 'shrine_starter_mieu_nho',
    zoneId: 'zone_starter_courtyard',
    nameKey: 'world.shrines.starterMieuNho',
    position: { x: 2050, y: 1050 },
    interactRadiusPx: 155,
  },
] as const

const SHRINES_BY_ID: ReadonlyMap<string, WorldIncenseShrineDef> = new Map(
  WORLD_INCENSE_SHRINES.map((s) => [s.shrineId, s]),
)

export function getIncenseShrineById(shrineId: string): WorldIncenseShrineDef | undefined {
  return SHRINES_BY_ID.get(shrineId)
}

export function getIncenseShrinesForZone(zoneId: ZoneId): readonly WorldIncenseShrineDef[] {
  return WORLD_INCENSE_SHRINES.filter((s) => s.zoneId === zoneId)
}
