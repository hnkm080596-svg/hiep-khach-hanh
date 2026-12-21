// Live world enemy spawns for Southwest Canyon Pass (road_hiem_dia_tay_nam) combat highway.
// Includes melee vanguards, ranged assassins, poison adepts, JX1 elites, and 2-phase world bosses.
// Uses verified walkable coordinates from compiled WS 3D bundles (zero equipmentDrops).

import {
  worldEnemySpawnSpecSchema,
  type WorldEnemySpawnSpec,
} from '../../core/contracts/worldRuntime'
import type { ZoneId } from '../../core/foundation/ids'
import { ROAD_HIEM_DIA_ZONE_ID } from '../maps/zoneIds'

export const ROAD_HIEM_DIA_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  {
    spawnId: 'spawn_road_hiem_dia_bandit_1', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'thuong_khach_quan_dao', spritePackId: 'mob_thuong_khach_quan_dao',
    nameKey: 'enemies.thuong_khach_quan_dao.name', tier: 'normal',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'metal', behaviorType: 'aggressive',
    position: { x: 2172, y: 1251 }, patrolWaypoints: [{ x: 2247, y: 1251 }, { x: 2103, y: 1280 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 145, attackRangePx: 70, leashRadiusPx: 340, respawnMs: 8_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_hiem_dia_am_khi', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'am_khi_thu_giang_ho', spritePackId: 'mob_am_khi_thu_giang_ho',
    nameKey: 'enemies.am_khi_thu_giang_ho.name', tier: 'normal',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'water', behaviorType: 'aggressive',
    position: { x: 2880, y: 660 }, patrolWaypoints: [{ x: 2830, y: 660 }, { x: 2930, y: 660 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 185, attackRangePx: 225, leashRadiusPx: 360, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_hiem_dia_doc_su', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'doc_su_mieu_cuong', spritePackId: 'mob_doc_su_mieu_cuong',
    nameKey: 'enemies.doc_su_mieu_cuong.name', tier: 'normal',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'wood', behaviorType: 'aggressive',
    position: { x: 3360, y: 1320 }, patrolWaypoints: [{ x: 3310, y: 1320 }, { x: 3410, y: 1320 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 185, attackRangePx: 225, leashRadiusPx: 360, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_hiem_dia_bandit_2', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'tinh_anh_thiet_huyet', spritePackId: 'mob_tinh_anh_thiet_huyet',
    nameKey: 'enemies.tinh_anh_thiet_huyet.name', tier: 'elite',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'earth', behaviorType: 'aggressive',
    position: { x: 2728, y: 1061 }, patrolWaypoints: [{ x: 2803, y: 1061 }, { x: 2757, y: 1130 }],
    count: 1, spawnRadiusPx: 28, aggroRadiusPx: 155, attackRangePx: 74, leashRadiusPx: 360, respawnMs: 12_000, isImmortalDummy: false,
  },
  {
    spawnId: 'boss_road_hiem_dia', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'boss_tam_ma_tong_su', spritePackId: 'boss_tam_ma_tong_su',
    nameKey: 'enemies.boss_tam_ma_tong_su.name', tier: 'boss',
    realmId: 'great_grandmaster', zoneTierIndex: 2, element: 'fire', behaviorType: 'boss',
    position: { x: 3246, y: 860 }, patrolWaypoints: [{ x: 3321, y: 860 }, { x: 3275, y: 929 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 180, attackRangePx: 82, leashRadiusPx: 420, respawnMs: 30_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_world_boss_gold_fire', zoneId: ROAD_HIEM_DIA_ZONE_ID,
    templateId: 'boss_gold_fire', spritePackId: 'boss_gold_fire',
    nameKey: 'worldBosses.boss_gold_fire.name', tier: 'boss',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'fire', behaviorType: 'boss',
    position: { x: 3600, y: 1680 }, patrolWaypoints: [{ x: 3550, y: 1680 }, { x: 3650, y: 1680 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 195, attackRangePx: 86, leashRadiusPx: 440, respawnMs: 50_000, isImmortalDummy: false,
  },
].map((spec) => worldEnemySpawnSpecSchema.parse(spec))

const WAVE4_SPAWNS_BY_ZONE = new Map<ZoneId, readonly WorldEnemySpawnSpec[]>([
  [ROAD_HIEM_DIA_ZONE_ID, ROAD_HIEM_DIA_SPAWNS],
])

export function getWave4WorldSpawnsForZone(zoneId: ZoneId): readonly WorldEnemySpawnSpec[] {
  return WAVE4_SPAWNS_BY_ZONE.get(zoneId) ?? []
}
