// Live world enemy spawns for Southwest Canyon Pass (road_hiem_dia_tay_nam) PvP highway.
// Uses verified walkable coordinates from compiled WS 3D bundles (zero equipmentDrops).

import {
  worldEnemySpawnSpecSchema,
  type WorldEnemySpawnSpec,
} from '../../core/contracts/worldRuntime'
import type { ZoneId } from '../../core/foundation/ids'
import { ROAD_HIEM_DIA_ZONE_ID } from '../maps/roadHiemDiaZoneManifest'

export const ROAD_HIEM_DIA_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  {
    spawnId: 'spawn_road_hiem_dia_bandit_1',
    zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.name',
    tier: 'normal',
    realmId: 'grandmaster',
    zoneTierIndex: 2,
    element: 'metal',
    behaviorType: 'aggressive',
    position: { x: 2392, y: 1041 },
    patrolWaypoints: [
      { x: 2231, y: 1027 },
      { x: 2553, y: 1070 },
    ],
    count: 2,
    spawnRadiusPx: 32,
    aggroRadiusPx: 145,
    attackRangePx: 64,
    leashRadiusPx: 340,
    respawnMs: 8000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_hiem_dia_bandit_2',
    zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.eliteName',
    tier: 'elite',
    realmId: 'grandmaster',
    zoneTierIndex: 2,
    element: 'earth',
    behaviorType: 'aggressive',
    position: { x: 2875, y: 1255 },
    patrolWaypoints: [
      { x: 2737, y: 1226 },
      { x: 2990, y: 1283 },
    ],
    count: 1,
    spawnRadiusPx: 28,
    aggroRadiusPx: 155,
    attackRangePx: 68,
    leashRadiusPx: 360,
    respawnMs: 12_000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'boss_road_hiem_dia',
    zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'boss_tam_ma_tong_su',
    spritePackId: 'boss_tam_ma_tong_su',
    nameKey: 'enemies.boss_tam_ma_tong_su.name',
    tier: 'boss',
    realmId: 'great_grandmaster',
    zoneTierIndex: 2,
    element: 'fire',
    behaviorType: 'boss',
    position: { x: 3910, y: 884 },
    patrolWaypoints: [
      { x: 3818, y: 856 },
      { x: 4025, y: 927 },
    ],
    count: 1,
    spawnRadiusPx: 16,
    aggroRadiusPx: 180,
    attackRangePx: 76,
    leashRadiusPx: 420,
    respawnMs: 30_000,
    isImmortalDummy: false,
  },
].map((spec) => worldEnemySpawnSpecSchema.parse(spec))

const WAVE4_SPAWNS_BY_ZONE = new Map<ZoneId, readonly WorldEnemySpawnSpec[]>([
  [ROAD_HIEM_DIA_ZONE_ID, ROAD_HIEM_DIA_SPAWNS],
])

export function getWave4WorldSpawnsForZone(zoneId: ZoneId): readonly WorldEnemySpawnSpec[] {
  return WAVE4_SPAWNS_BY_ZONE.get(zoneId) ?? []
}
