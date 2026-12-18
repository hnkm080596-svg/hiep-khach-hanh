// Outer wilderness & mountain trail spawns across the 5 Sect maps plus World Golden Boss registry.
// Every spawn and patrol waypoint sits strictly OUTSIDE inner sanctuary safeZoneBounds
// and uses only combat-capable GLB packs (zero npc_* packs, zero completed gear drops).

import {
  worldEnemySpawnSpecSchema,
  type WorldEnemySpawnSpec,
} from '../../core/contracts/worldRuntime'
import type { ZoneId } from '../../core/foundation/ids'
import {
  CAI_BANG_ZONE_ID,
  DAO_HOA_ZONE_ID,
  FOOT_THIEU_LAM_ZONE_ID,
  FOOT_VO_DANG_ZONE_ID,
  NGU_DOC_ZONE_ID,
  ROAD_HIEM_DIA_ZONE_ID,
  THIEU_LAM_ZONE_ID,
  VO_DANG_ZONE_ID,
} from '../maps/zoneIds'

function parseSpawns(raw: readonly WorldEnemySpawnSpec[]): readonly WorldEnemySpawnSpec[] {
  return raw.map((spec) => worldEnemySpawnSpecSchema.parse(spec))
}

const THIEU_LAM_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_thieu_lam_outer_dao_khach', zoneId: THIEU_LAM_ZONE_ID, templateId: 'dao_khach_giang_ho',
    spritePackId: 'mob_dao_khach_giang_ho', nameKey: 'enemies.dao_khach_giang_ho.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'metal', behaviorType: 'aggressive',
    position: { x: 500, y: 360 }, patrolWaypoints: [{ x: 440, y: 340 }, { x: 620, y: 400 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 150, attackRangePx: 64, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thieu_lam_outer_cung_thu', zoneId: THIEU_LAM_ZONE_ID, templateId: 'cung_thu_luc_lam',
    spritePackId: 'mob_cung_thu_luc_lam', nameKey: 'enemies.cung_thu_luc_lam.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'wood', behaviorType: 'aggressive',
    position: { x: 740, y: 420 }, patrolWaypoints: [{ x: 660, y: 400 }, { x: 800, y: 520 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 185, attackRangePx: 230, leashRadiusPx: 360, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thieu_lam_outer_elite', zoneId: THIEU_LAM_ZONE_ID, templateId: 'tinh_anh_thiet_huyet',
    spritePackId: 'mob_tinh_anh_thiet_huyet', nameKey: 'enemies.tinh_anh_thiet_huyet.name', tier: 'elite',
    realmId: 'innate', zoneTierIndex: 1, element: 'metal', behaviorType: 'aggressive',
    position: { x: 540, y: 680 }, patrolWaypoints: [{ x: 450, y: 620 }, { x: 640, y: 760 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 165, attackRangePx: 74, leashRadiusPx: 360, respawnMs: 14_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_world_boss_gold_metal', zoneId: THIEU_LAM_ZONE_ID, templateId: 'boss_gold_metal',
    spritePackId: 'boss_gold_metal', nameKey: 'worldBosses.boss_gold_metal.name', tier: 'boss',
    realmId: 'innate', zoneTierIndex: 1, element: 'metal', behaviorType: 'boss',
    position: { x: 760, y: 840 }, patrolWaypoints: [{ x: 680, y: 780 }, { x: 840, y: 920 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 195, attackRangePx: 84, leashRadiusPx: 440, respawnMs: 45_000, isImmortalDummy: false,
  },
])

const VO_DANG_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_vo_dang_outer_thuong_khach', zoneId: VO_DANG_ZONE_ID, templateId: 'thuong_khach_quan_dao',
    spritePackId: 'mob_thuong_khach_quan_dao', nameKey: 'enemies.thuong_khach_quan_dao.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'earth', behaviorType: 'aggressive',
    position: { x: 460, y: 560 }, patrolWaypoints: [{ x: 380, y: 520 }, { x: 580, y: 660 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 150, attackRangePx: 70, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_vo_dang_outer_am_khi', zoneId: VO_DANG_ZONE_ID, templateId: 'am_khi_thu_giang_ho',
    spritePackId: 'mob_am_khi_thu_giang_ho', nameKey: 'enemies.am_khi_thu_giang_ho.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'water', behaviorType: 'aggressive',
    position: { x: 740, y: 780 }, patrolWaypoints: [{ x: 640, y: 720 }, { x: 840, y: 880 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 185, attackRangePx: 220, leashRadiusPx: 360, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_vo_dang_outer_elite', zoneId: VO_DANG_ZONE_ID, templateId: 'tinh_anh_tat_phong',
    spritePackId: 'mob_tinh_anh_tat_phong', nameKey: 'enemies.tinh_anh_tat_phong.name', tier: 'elite',
    realmId: 'innate', zoneTierIndex: 1, element: 'earth', behaviorType: 'aggressive',
    position: { x: 500, y: 1280 }, patrolWaypoints: [{ x: 420, y: 1180 }, { x: 640, y: 1360 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 175, attackRangePx: 210, leashRadiusPx: 380, respawnMs: 14_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_world_boss_gold_earth', zoneId: VO_DANG_ZONE_ID, templateId: 'boss_gold_earth',
    spritePackId: 'boss_gold_earth', nameKey: 'worldBosses.boss_gold_earth.name', tier: 'boss',
    realmId: 'great_grandmaster', zoneTierIndex: 3, element: 'earth', behaviorType: 'boss',
    position: { x: 760, y: 1740 }, patrolWaypoints: [{ x: 660, y: 1620 }, { x: 850, y: 1860 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 195, attackRangePx: 86, leashRadiusPx: 440, respawnMs: 60_000, isImmortalDummy: false,
  },
])

const FOOT_THIEU_LAM_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_world_boss_gold_water', zoneId: FOOT_THIEU_LAM_ZONE_ID, templateId: 'boss_gold_water',
    spritePackId: 'boss_gold_water', nameKey: 'worldBosses.boss_gold_water.name', tier: 'boss',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'water', behaviorType: 'boss',
    position: { x: 782, y: 1184 }, patrolWaypoints: [{ x: 730, y: 1160 }, { x: 820, y: 1200 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 200, attackRangePx: 210, leashRadiusPx: 440, respawnMs: 50_000, isImmortalDummy: false,
  },
])

const FOOT_VO_DANG_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_world_boss_gold_wood', zoneId: FOOT_VO_DANG_ZONE_ID, templateId: 'boss_gold_wood',
    spritePackId: 'boss_gold_wood', nameKey: 'worldBosses.boss_gold_wood.name', tier: 'boss',
    realmId: 'great_grandmaster', zoneTierIndex: 3, element: 'wood', behaviorType: 'boss',
    position: { x: 759, y: 585 }, patrolWaypoints: [{ x: 710, y: 560 }, { x: 800, y: 610 }],
    count: 1, spawnRadiusPx: 16, aggroRadiusPx: 205, attackRangePx: 215, leashRadiusPx: 450, respawnMs: 60_000, isImmortalDummy: false,
  },
])

const CAI_BANG_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_cai_bang_outer_vo_tac', zoneId: CAI_BANG_ZONE_ID, templateId: 'vo_tac_son_lam',
    spritePackId: 'mob_vo_tac_son_lam', nameKey: 'enemies.vo_tac_son_lam.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'fire', behaviorType: 'aggressive',
    position: { x: 1500, y: 1560 }, patrolWaypoints: [{ x: 1450, y: 1560 }, { x: 1550, y: 1560 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 150, attackRangePx: 64, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_cai_bang_outer_cung_thu', zoneId: CAI_BANG_ZONE_ID, templateId: 'cung_thu_luc_lam',
    spritePackId: 'mob_cung_thu_luc_lam', nameKey: 'enemies.cung_thu_luc_lam.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'wood', behaviorType: 'aggressive',
    position: { x: 2940, y: 1380 }, patrolWaypoints: [{ x: 2890, y: 1380 }, { x: 2990, y: 1380 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 185, attackRangePx: 230, leashRadiusPx: 360, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_cai_bang_outer_elite', zoneId: CAI_BANG_ZONE_ID, templateId: 'tinh_anh_thiet_huyet',
    spritePackId: 'mob_tinh_anh_thiet_huyet', nameKey: 'enemies.tinh_anh_thiet_huyet.name', tier: 'elite',
    realmId: 'innate', zoneTierIndex: 1, element: 'fire', behaviorType: 'aggressive',
    position: { x: 2940, y: 1860 }, patrolWaypoints: [{ x: 2890, y: 1860 }, { x: 2990, y: 1860 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 165, attackRangePx: 74, leashRadiusPx: 360, respawnMs: 14_000, isImmortalDummy: false,
  },
])

const DAO_HOA_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_dao_hoa_outer_am_khi', zoneId: DAO_HOA_ZONE_ID, templateId: 'am_khi_thu_giang_ho',
    spritePackId: 'mob_am_khi_thu_giang_ho', nameKey: 'enemies.am_khi_thu_giang_ho.name', tier: 'normal',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'water', behaviorType: 'aggressive',
    position: { x: 2940, y: 780 }, patrolWaypoints: [{ x: 2890, y: 780 }, { x: 2990, y: 780 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 190, attackRangePx: 225, leashRadiusPx: 360, respawnMs: 10_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_dao_hoa_outer_thuong_khach', zoneId: DAO_HOA_ZONE_ID, templateId: 'thuong_khach_quan_dao',
    spritePackId: 'mob_thuong_khach_quan_dao', nameKey: 'enemies.thuong_khach_quan_dao.name', tier: 'normal',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'metal', behaviorType: 'aggressive',
    position: { x: 3240, y: 1020 }, patrolWaypoints: [{ x: 3190, y: 1020 }, { x: 3290, y: 1020 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 155, attackRangePx: 70, leashRadiusPx: 360, respawnMs: 10_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_dao_hoa_outer_elite', zoneId: DAO_HOA_ZONE_ID, templateId: 'tinh_anh_tat_phong',
    spritePackId: 'mob_tinh_anh_tat_phong', nameKey: 'enemies.tinh_anh_tat_phong.name', tier: 'elite',
    realmId: 'grandmaster', zoneTierIndex: 2, element: 'water', behaviorType: 'aggressive',
    position: { x: 3060, y: 1680 }, patrolWaypoints: [{ x: 3010, y: 1680 }, { x: 3110, y: 1680 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 175, attackRangePx: 215, leashRadiusPx: 380, respawnMs: 15_000, isImmortalDummy: false,
  },
])

const NGU_DOC_OUTER_SPAWNS: readonly WorldEnemySpawnSpec[] = parseSpawns([
  {
    spawnId: 'spawn_ngu_doc_outer_doc_su', zoneId: NGU_DOC_ZONE_ID, templateId: 'doc_su_mieu_cuong',
    spritePackId: 'mob_doc_su_mieu_cuong', nameKey: 'enemies.doc_su_mieu_cuong.name', tier: 'normal',
    realmId: 'great_grandmaster', zoneTierIndex: 3, element: 'wood', behaviorType: 'aggressive',
    position: { x: 1800, y: 900 }, patrolWaypoints: [{ x: 1750, y: 900 }, { x: 1850, y: 900 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 190, attackRangePx: 225, leashRadiusPx: 360, respawnMs: 10_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_ngu_doc_outer_dao_khach', zoneId: NGU_DOC_ZONE_ID, templateId: 'dao_khach_giang_ho',
    spritePackId: 'mob_dao_khach_giang_ho', nameKey: 'enemies.dao_khach_giang_ho.name', tier: 'normal',
    realmId: 'great_grandmaster', zoneTierIndex: 3, element: 'earth', behaviorType: 'aggressive',
    position: { x: 2940, y: 780 }, patrolWaypoints: [{ x: 2890, y: 780 }, { x: 2990, y: 780 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 155, attackRangePx: 68, leashRadiusPx: 360, respawnMs: 10_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_ngu_doc_outer_elite', zoneId: NGU_DOC_ZONE_ID, templateId: 'tinh_anh_doc_vu',
    spritePackId: 'mob_tinh_anh_doc_vu', nameKey: 'enemies.tinh_anh_doc_vu.name', tier: 'elite',
    realmId: 'great_grandmaster', zoneTierIndex: 3, element: 'wood', behaviorType: 'aggressive',
    position: { x: 3480, y: 660 }, patrolWaypoints: [{ x: 3430, y: 660 }, { x: 3530, y: 660 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 180, attackRangePx: 210, leashRadiusPx: 380, respawnMs: 16_000, isImmortalDummy: false,
  },
])

export interface GoldenWorldBossSpawnLocator {
  readonly bossId: string
  readonly spawnId: string
  readonly zoneId: ZoneId
  readonly position: { readonly x: number; readonly y: number }
}

export const GOLDEN_WORLD_BOSS_LOCATORS: Readonly<Record<string, GoldenWorldBossSpawnLocator>> = {
  boss_gold_metal: { bossId: 'boss_gold_metal', spawnId: 'spawn_world_boss_gold_metal', zoneId: THIEU_LAM_ZONE_ID, position: { x: 760, y: 840 } },
  boss_gold_wood: { bossId: 'boss_gold_wood', spawnId: 'spawn_world_boss_gold_wood', zoneId: FOOT_VO_DANG_ZONE_ID, position: { x: 759, y: 585 } },
  boss_gold_water: { bossId: 'boss_gold_water', spawnId: 'spawn_world_boss_gold_water', zoneId: FOOT_THIEU_LAM_ZONE_ID, position: { x: 782, y: 1184 } },
  boss_gold_fire: { bossId: 'boss_gold_fire', spawnId: 'spawn_world_boss_gold_fire', zoneId: ROAD_HIEM_DIA_ZONE_ID, position: { x: 3600, y: 1680 } },
  boss_gold_earth: { bossId: 'boss_gold_earth', spawnId: 'spawn_world_boss_gold_earth', zoneId: VO_DANG_ZONE_ID, position: { x: 760, y: 1740 } },
}

export interface AssassinTierSpawnLocator {
  readonly zoneTierIndex: number
  readonly zoneId: ZoneId
  readonly spawnId: string
  readonly templateId: string
  readonly realmId: 'postnatal' | 'innate' | 'grandmaster' | 'great_grandmaster'
  readonly position: { readonly x: number; readonly y: number }
}

export const ASSASSIN_TIER_LOCATORS: readonly AssassinTierSpawnLocator[] = [
  { zoneTierIndex: 0, zoneId: 'zone_starter_courtyard', spawnId: 'spawn_thanh_phong_son_tac_east', templateId: 'son_tac_bc003', realmId: 'postnatal', position: { x: 3611, y: 1150 } },
  { zoneTierIndex: 1, zoneId: 'road_so_cap_giang_nam', spawnId: 'spawn_bandit_ambush_3', templateId: 'tinh_anh_tat_phong', realmId: 'innate', position: { x: 3818, y: 555 } },
  { zoneTierIndex: 2, zoneId: ROAD_HIEM_DIA_ZONE_ID, spawnId: 'spawn_road_hiem_dia_bandit_2', templateId: 'tinh_anh_thiet_huyet', realmId: 'grandmaster', position: { x: 2728, y: 1061 } },
  { zoneTierIndex: 3, zoneId: ROAD_HIEM_DIA_ZONE_ID, spawnId: 'boss_road_hiem_dia', templateId: 'boss_tam_ma_tong_su', realmId: 'great_grandmaster', position: { x: 3246, y: 860 } },
]

const WAVE6_SPAWNS_BY_ZONE = new Map<ZoneId, readonly WorldEnemySpawnSpec[]>([
  [FOOT_THIEU_LAM_ZONE_ID, FOOT_THIEU_LAM_OUTER_SPAWNS],
  [THIEU_LAM_ZONE_ID, THIEU_LAM_OUTER_SPAWNS],
  [FOOT_VO_DANG_ZONE_ID, FOOT_VO_DANG_OUTER_SPAWNS],
  [VO_DANG_ZONE_ID, VO_DANG_OUTER_SPAWNS],
  [CAI_BANG_ZONE_ID, CAI_BANG_OUTER_SPAWNS],
  [DAO_HOA_ZONE_ID, DAO_HOA_OUTER_SPAWNS],
  [NGU_DOC_ZONE_ID, NGU_DOC_OUTER_SPAWNS],
])

export function getWave6WildernessSpawnsForZone(zoneId: ZoneId): readonly WorldEnemySpawnSpec[] {
  return WAVE6_SPAWNS_BY_ZONE.get(zoneId) ?? []
}
