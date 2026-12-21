// Canonical Wuxia enemy templates (melee, ranged, poison, JX1 elites, and 5 Golden World Bosses)
// plus Thanh Phong Thon and Novice Road spawns on verified walkable WS 3D coordinates.
// Strictly uses combat-capable GLB packs only (zero npc_* packs, zero finished gear drops).

import type { EnemyArchetypeRole } from '../../core/combat/EnemyStatsV3'
import type { Jx1AuraAffixId } from '../../core/contracts/dungeonReward'
import type { WeaponQualificationKey } from '../../core/contracts/qualifications'
import type { FiveBaseStats } from '../../core/contracts/stats'
import { worldEnemySpawnSpecSchema, type WorldEnemySpawnSpec } from '../../core/contracts/worldRuntime'
import type { ElementType } from '../../core/foundation/element'
import type { ZoneId } from '../../core/foundation/ids'
import type { RealmId } from '../../core/foundation/realm'
import type { EnemyAttackStyle } from '../../core/world-combat/EnemySkillAndPhaseAi'
import { ROAD_SO_CAP_ZONE_ID, STARTER_ZONE_ID } from '../maps/zoneIds'
import { getWave4WorldSpawnsForZone } from './wave4WorldSpawns'
import { getWave6WildernessSpawnsForZone } from './wave6WildernessSpawns'

export interface Wave1EnemyTemplate {
  readonly templateId: string
  readonly spritePackId: string
  readonly displayName: string
  readonly realmId: RealmId
  readonly element: ElementType | 'physical'
  readonly weaponQualification?: WeaponQualificationKey
  readonly attackStyle?: EnemyAttackStyle
  readonly archetypeRole?: EnemyArchetypeRole
  readonly jx1Auras?: readonly Jx1AuraAffixId[]
  readonly hpBandFactor?: number
  readonly projectileSpeedPxPerSec?: number
  readonly skillKitId?: string
  readonly baseStats: FiveBaseStats
  readonly maxHpBonus: number
  readonly speed: number
  readonly combatExpReward: number
  readonly isImmortalDummy: boolean
}

const STD_STATS: FiveBaseStats = { strength: 12, dexterity: 10, intelligence: 10, attunement: 10, vitality: 12 }

export const WAVE1_ENEMY_TEMPLATES: Readonly<Record<string, Wave1EnemyTemplate>> = {
  son_tac_bc003: {
    templateId: 'son_tac_bc003', spritePackId: 'mob_son_tac_bc003', displayName: 'Sơn Tặc Lục Lâm',
    realmId: 'postnatal', element: 'metal', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'melee_bruiser', hpBandFactor: 0.0, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 95, combatExpReward: 30, isImmortalDummy: false,
  },
  moc_nhan_za001: {
    templateId: 'moc_nhan_za001', spritePackId: 'mob_moc_nhan_za001', displayName: 'Mộc Nhân Thử Chiêu',
    realmId: 'postnatal', element: 'wood', weaponQualification: 'fist', attackStyle: 'melee',
    archetypeRole: 'training_dummy', baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 50 },
    maxHpBonus: 0, speed: 60, combatExpReward: 0, isImmortalDummy: true,
  },
  boss_tam_ma_tong_su: {
    templateId: 'boss_tam_ma_tong_su', spritePackId: 'boss_tam_ma_tong_su', displayName: 'Tâm Ma Tông Sư',
    realmId: 'great_grandmaster', element: 'fire', weaponQualification: 'sword', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['cuong_bao', 'phan_chan'], hpBandFactor: 0.45, skillKitId: 'kit_boss_tam_ma_tong_su',
    baseStats: { strength: 20, dexterity: 16, intelligence: 16, attunement: 16, vitality: 24 },
    maxHpBonus: 0, speed: 105, combatExpReward: 1_200, isImmortalDummy: false,
  },
  dao_khach_giang_ho: {
    templateId: 'dao_khach_giang_ho', spritePackId: 'mob_dao_khach_giang_ho', displayName: 'Đao Khách Lục Lâm',
    realmId: 'innate', element: 'metal', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'melee_bruiser', hpBandFactor: 0.5, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 98, combatExpReward: 72, isImmortalDummy: false,
  },
  thuong_khach_quan_dao: {
    templateId: 'thuong_khach_quan_dao', spritePackId: 'mob_thuong_khach_quan_dao', displayName: 'Thương Khách Quan Đạo',
    realmId: 'innate', element: 'earth', weaponQualification: 'spear_staff', attackStyle: 'melee',
    archetypeRole: 'spear_vanguard', hpBandFactor: 0.85, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 94, combatExpReward: 82, isImmortalDummy: false,
  },
  vo_tac_son_lam: {
    templateId: 'vo_tac_son_lam', spritePackId: 'mob_vo_tac_son_lam', displayName: 'Võ Tặc Sơn Lâm',
    realmId: 'postnatal', element: 'fire', weaponQualification: 'fist', attackStyle: 'melee',
    archetypeRole: 'melee_bruiser', hpBandFactor: 0.65, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 100, combatExpReward: 34, isImmortalDummy: false,
  },
  cung_thu_luc_lam: {
    templateId: 'cung_thu_luc_lam', spritePackId: 'mob_cung_thu_luc_lam', displayName: 'Cung Thủ Lục Lâm',
    realmId: 'postnatal', element: 'wood', weaponQualification: 'hidden_flute', attackStyle: 'ranged',
    archetypeRole: 'ranged_archer', hpBandFactor: 0.15, projectileSpeedPxPerSec: 380, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 102, combatExpReward: 34, isImmortalDummy: false,
  },
  am_khi_thu_giang_ho: {
    templateId: 'am_khi_thu_giang_ho', spritePackId: 'mob_am_khi_thu_giang_ho', displayName: 'Ám Khí Thủ Hắc Đạo',
    realmId: 'innate', element: 'water', weaponQualification: 'dual_dagger', attackStyle: 'ranged',
    archetypeRole: 'ranged_archer', hpBandFactor: 0.2, projectileSpeedPxPerSec: 440, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 108, combatExpReward: 80, isImmortalDummy: false,
  },
  doc_su_mieu_cuong: {
    templateId: 'doc_su_mieu_cuong', spritePackId: 'mob_doc_su_mieu_cuong', displayName: 'Độc Sư Miêu Cương',
    realmId: 'grandmaster', element: 'wood', weaponQualification: 'hidden_flute', attackStyle: 'ranged',
    archetypeRole: 'poison_adept', hpBandFactor: 0.35, projectileSpeedPxPerSec: 360, baseStats: STD_STATS,
    maxHpBonus: 0, speed: 98, combatExpReward: 165, isImmortalDummy: false,
  },
  tinh_anh_thiet_huyet: {
    templateId: 'tinh_anh_thiet_huyet', spritePackId: 'mob_tinh_anh_thiet_huyet', displayName: 'Tinh Anh · Thiết Huyết Đao Thủ',
    realmId: 'innate', element: 'metal', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'elite_champion', jx1Auras: ['thiet_huyet'], hpBandFactor: 0.6, skillKitId: 'kit_elite_melee', baseStats: STD_STATS,
    maxHpBonus: 0, speed: 100, combatExpReward: 180, isImmortalDummy: false,
  },
  tinh_anh_tat_phong: {
    templateId: 'tinh_anh_tat_phong', spritePackId: 'mob_tinh_anh_tat_phong', displayName: 'Tinh Anh · Tật Phong Sát Thủ',
    realmId: 'innate', element: 'water', weaponQualification: 'dual_dagger', attackStyle: 'ranged',
    archetypeRole: 'elite_champion', jx1Auras: ['tat_phong'], projectileSpeedPxPerSec: 460, skillKitId: 'kit_elite_ranged', baseStats: STD_STATS,
    maxHpBonus: 0, speed: 112, combatExpReward: 190, isImmortalDummy: false,
  },
  tinh_anh_doc_vu: {
    templateId: 'tinh_anh_doc_vu', spritePackId: 'mob_tinh_anh_doc_vu', displayName: 'Tinh Anh · Độc Vụ Trưởng Lão',
    realmId: 'great_grandmaster', element: 'wood', weaponQualification: 'hidden_flute', attackStyle: 'ranged',
    archetypeRole: 'elite_champion', jx1Auras: ['doc_vu'], projectileSpeedPxPerSec: 400, skillKitId: 'kit_elite_poison', baseStats: STD_STATS,
    maxHpBonus: 0, speed: 104, combatExpReward: 680, isImmortalDummy: false,
  },
  boss_gold_metal: {
    templateId: 'boss_gold_metal', spritePackId: 'boss_gold_metal', displayName: 'Kim Mao Sư Vương',
    realmId: 'innate', element: 'metal', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['phan_chan', 'thiet_huyet'], hpBandFactor: 0.7, skillKitId: 'kit_boss_gold_metal',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 106, combatExpReward: 760, isImmortalDummy: false,
  },
  boss_gold_wood: {
    templateId: 'boss_gold_wood', spritePackId: 'boss_gold_wood', displayName: 'Độc Long Miêu Cương',
    realmId: 'great_grandmaster', element: 'wood', weaponQualification: 'hidden_flute', attackStyle: 'ranged',
    archetypeRole: 'world_boss', jx1Auras: ['doc_vu', 'ho_khang'], hpBandFactor: 0.85, projectileSpeedPxPerSec: 430,
    skillKitId: 'kit_boss_gold_wood', baseStats: STD_STATS, maxHpBonus: 0, speed: 108, combatExpReward: 2_800, isImmortalDummy: false,
  },
  boss_gold_water: {
    templateId: 'boss_gold_water', spritePackId: 'boss_gold_water', displayName: 'Bích Ba Giao Chủ',
    realmId: 'grandmaster', element: 'water', weaponQualification: 'sword', attackStyle: 'ranged',
    archetypeRole: 'world_boss', jx1Auras: ['tat_phong', 'ho_khang'], hpBandFactor: 0.75, projectileSpeedPxPerSec: 450,
    skillKitId: 'kit_boss_gold_water', baseStats: STD_STATS, maxHpBonus: 0, speed: 110, combatExpReward: 1_600, isImmortalDummy: false,
  },
  boss_gold_fire: {
    templateId: 'boss_gold_fire', spritePackId: 'boss_gold_fire', displayName: 'Xích Diễm Pháp Vương',
    realmId: 'grandmaster', element: 'fire', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['cuong_bao', 'phan_chan'], hpBandFactor: 0.8, skillKitId: 'kit_boss_gold_fire',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 108, combatExpReward: 1_650, isImmortalDummy: false,
  },
  boss_gold_earth: {
    templateId: 'boss_gold_earth', spritePackId: 'boss_gold_earth', displayName: 'Sơn Nhạc Kim Cang',
    realmId: 'great_grandmaster', element: 'earth', weaponQualification: 'spear_staff', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['thiet_huyet', 'ho_khang'], hpBandFactor: 0.95, skillKitId: 'kit_boss_gold_earth',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 102, combatExpReward: 3_000, isImmortalDummy: false,
  },
  boss_ho_kinh_kim_cang: {
    templateId: 'boss_ho_kinh_kim_cang', spritePackId: 'boss_ho_kinh_kim_cang', displayName: 'Hộ Kinh Kim Cang',
    realmId: 'postnatal', element: 'metal', weaponQualification: 'spear_staff', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['thiet_huyet'], hpBandFactor: 0.55, skillKitId: 'kit_boss_ho_kinh_kim_cang',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 98, combatExpReward: 360, isImmortalDummy: false,
  },
  boss_huyet_cot_ma_quan: {
    templateId: 'boss_huyet_cot_ma_quan', spritePackId: 'boss_huyet_cot_ma_quan', displayName: 'Huyết Cốt Ma Quân',
    realmId: 'postnatal', element: 'fire', weaponQualification: 'saber', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['cuong_bao'], hpBandFactor: 0.6, skillKitId: 'kit_boss_huyet_cot_ma_quan',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 102, combatExpReward: 380, isImmortalDummy: false,
  },
  boss_xich_thiet_lo_chu: {
    templateId: 'boss_xich_thiet_lo_chu', spritePackId: 'boss_xich_thiet_lo_chu', displayName: 'Xích Thiết Lô Chủ',
    realmId: 'innate', element: 'fire', weaponQualification: 'spear_staff', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['thiet_huyet', 'phan_chan'], hpBandFactor: 0.7, skillKitId: 'kit_boss_xich_thiet_lo_chu',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 100, combatExpReward: 780, isImmortalDummy: false,
  },
  boss_van_doc_duoc_vuong: {
    templateId: 'boss_van_doc_duoc_vuong', spritePackId: 'boss_van_doc_duoc_vuong', displayName: 'Vạn Độc Dược Vương',
    realmId: 'innate', element: 'wood', weaponQualification: 'hidden_flute', attackStyle: 'ranged',
    archetypeRole: 'world_boss', jx1Auras: ['doc_vu'], hpBandFactor: 0.65, projectileSpeedPxPerSec: 420, skillKitId: 'kit_boss_van_doc_duoc_vuong',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 104, combatExpReward: 800, isImmortalDummy: false,
  },
  boss_tu_bao_trang_chu: {
    templateId: 'boss_tu_bao_trang_chu', spritePackId: 'boss_tu_bao_trang_chu', displayName: 'Tụ Bảo Trang Chủ',
    realmId: 'grandmaster', element: 'metal', weaponQualification: 'dual_dagger', attackStyle: 'ranged',
    archetypeRole: 'world_boss', jx1Auras: ['tat_phong', 'ho_khang'], hpBandFactor: 0.72, projectileSpeedPxPerSec: 460, skillKitId: 'kit_boss_tu_bao_trang_chu',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 110, combatExpReward: 1_550, isImmortalDummy: false,
  },
  boss_vo_lam_loi_chu: {
    templateId: 'boss_vo_lam_loi_chu', spritePackId: 'boss_vo_lam_loi_chu', displayName: 'Võ Lâm Lôi Chủ',
    realmId: 'grandmaster', element: 'earth', weaponQualification: 'fist', attackStyle: 'melee',
    archetypeRole: 'world_boss', jx1Auras: ['tat_phong', 'cuong_bao'], hpBandFactor: 0.8, skillKitId: 'kit_boss_vo_lam_loi_chu',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 108, combatExpReward: 1_750, isImmortalDummy: false,
  },
  boss_tu_tuong_co_ton: {
    templateId: 'boss_tu_tuong_co_ton', spritePackId: 'boss_tu_tuong_co_ton', displayName: 'Tứ Tượng Cổ Tôn',
    realmId: 'great_grandmaster', element: 'water', weaponQualification: 'sword', attackStyle: 'ranged',
    archetypeRole: 'world_boss', jx1Auras: ['ho_khang', 'cuong_bao'], hpBandFactor: 1.08, projectileSpeedPxPerSec: 485, skillKitId: 'kit_boss_tu_tuong_co_ton',
    baseStats: STD_STATS, maxHpBonus: 0, speed: 118, combatExpReward: 3_200, isImmortalDummy: false,
  },
}

const RAW_STARTER_ZONE_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  // Thanh Phong Thon east bandit trailhead & immortal Moc Nhan coordinates (46x28.52 px/m).
  {
    spawnId: 'spawn_thanh_phong_son_tac_west', zoneId: STARTER_ZONE_ID, templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003', nameKey: 'enemies.son_tac_bc003.name', tier: 'normal',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'metal', behaviorType: 'aggressive',
    position: { x: 3294, y: 1275 }, patrolWaypoints: [{ x: 3261, y: 1235 }, { x: 3294, y: 1327 }],
    count: 2, spawnRadiusPx: 42, aggroRadiusPx: 145, attackRangePx: 62, leashRadiusPx: 320, respawnMs: 8_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_son_tac_east', zoneId: STARTER_ZONE_ID, templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003', nameKey: 'enemies.son_tac_bc003.name', tier: 'normal',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'fire', behaviorType: 'aggressive',
    position: { x: 3611, y: 1150 }, patrolWaypoints: [{ x: 3560, y: 1178 }, { x: 3643, y: 1104 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 145, attackRangePx: 62, leashRadiusPx: 340, respawnMs: 10_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_moc_nhan', zoneId: STARTER_ZONE_ID, templateId: 'moc_nhan_za001',
    spritePackId: 'mob_moc_nhan_za001', nameKey: 'enemies.moc_nhan_za001.name', tier: 'normal',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'wood', behaviorType: 'passive',
    position: { x: 1877, y: 1395 }, count: 1, spawnRadiusPx: 0, aggroRadiusPx: 0, attackRangePx: 48, leashRadiusPx: 100, respawnMs: 5_000, isImmortalDummy: true,
  },
  // Outer northern/western wilderness bandit camps strictly outside Thanh Phong sanctuary bounds.
  {
    spawnId: 'spawn_thanh_phong_cung_thu_north', zoneId: STARTER_ZONE_ID, templateId: 'cung_thu_luc_lam',
    spritePackId: 'mob_cung_thu_luc_lam', nameKey: 'enemies.cung_thu_luc_lam.name', tier: 'normal',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'wood', behaviorType: 'aggressive',
    position: { x: 2507, y: 374 }, patrolWaypoints: [{ x: 2429, y: 374 }, { x: 2585, y: 374 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 175, attackRangePx: 225, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_vo_tac_west', zoneId: STARTER_ZONE_ID, templateId: 'vo_tac_son_lam',
    spritePackId: 'mob_vo_tac_son_lam', nameKey: 'enemies.vo_tac_son_lam.name', tier: 'normal',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'fire', behaviorType: 'aggressive',
    position: { x: 713, y: 474 }, patrolWaypoints: [{ x: 644, y: 474 }, { x: 782, y: 474 }],
    count: 2, spawnRadiusPx: 32, aggroRadiusPx: 145, attackRangePx: 64, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_tinh_anh_ridge', zoneId: STARTER_ZONE_ID, templateId: 'tinh_anh_thiet_huyet',
    spritePackId: 'mob_tinh_anh_thiet_huyet', nameKey: 'enemies.tinh_anh_thiet_huyet.name', tier: 'elite',
    realmId: 'postnatal', zoneTierIndex: 0, element: 'metal', behaviorType: 'aggressive',
    position: { x: 3634, y: 417 }, patrolWaypoints: [{ x: 3560, y: 417 }, { x: 3708, y: 417 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 160, attackRangePx: 72, leashRadiusPx: 360, respawnMs: 14_000, isImmortalDummy: false,
  },
]

export const STARTER_ZONE_SPAWNS: readonly WorldEnemySpawnSpec[] = RAW_STARTER_ZONE_SPAWNS.map(
  (spec) => worldEnemySpawnSpecSchema.parse(spec),
)

export const ROAD_SO_CAP_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  {
    spawnId: 'spawn_bandit_ambush_1', zoneId: ROAD_SO_CAP_ZONE_ID, templateId: 'dao_khach_giang_ho',
    spritePackId: 'mob_dao_khach_giang_ho', nameKey: 'enemies.dao_khach_giang_ho.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'metal', behaviorType: 'aggressive',
    position: { x: 3381, y: 869 }, patrolWaypoints: [{ x: 3312, y: 883 }, { x: 3450, y: 855 }],
    count: 2, spawnRadiusPx: 36, aggroRadiusPx: 145, attackRangePx: 64, leashRadiusPx: 340, respawnMs: 8_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_bandit_ambush_2', zoneId: ROAD_SO_CAP_ZONE_ID, templateId: 'cung_thu_luc_lam',
    spritePackId: 'mob_cung_thu_luc_lam', nameKey: 'enemies.cung_thu_luc_lam.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'wood', behaviorType: 'aggressive',
    position: { x: 2668, y: 527 }, patrolWaypoints: [{ x: 2599, y: 547 }, { x: 2737, y: 507 }],
    count: 2, spawnRadiusPx: 36, aggroRadiusPx: 165, attackRangePx: 230, leashRadiusPx: 340, respawnMs: 8_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_bandit_ambush_3', zoneId: ROAD_SO_CAP_ZONE_ID, templateId: 'tinh_anh_tat_phong',
    spritePackId: 'mob_tinh_anh_tat_phong', nameKey: 'enemies.tinh_anh_tat_phong.name', tier: 'elite',
    realmId: 'innate', zoneTierIndex: 1, element: 'fire', behaviorType: 'aggressive',
    position: { x: 3818, y: 555 }, patrolWaypoints: [{ x: 3749, y: 570 }, { x: 3887, y: 541 }],
    count: 1, spawnRadiusPx: 28, aggroRadiusPx: 155, attackRangePx: 210, leashRadiusPx: 340, respawnMs: 12_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_so_cap_vanguard', zoneId: ROAD_SO_CAP_ZONE_ID, templateId: 'thuong_khach_quan_dao',
    spritePackId: 'mob_thuong_khach_quan_dao', nameKey: 'enemies.thuong_khach_quan_dao.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'earth', behaviorType: 'aggressive',
    position: { x: 1035, y: 641 }, patrolWaypoints: [{ x: 966, y: 655 }, { x: 1104, y: 627 }],
    count: 2, spawnRadiusPx: 28, aggroRadiusPx: 145, attackRangePx: 70, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_road_so_cap_assassin', zoneId: ROAD_SO_CAP_ZONE_ID, templateId: 'am_khi_thu_giang_ho',
    spritePackId: 'mob_am_khi_thu_giang_ho', nameKey: 'enemies.am_khi_thu_giang_ho.name', tier: 'normal',
    realmId: 'innate', zoneTierIndex: 1, element: 'water', behaviorType: 'aggressive',
    position: { x: 3956, y: 1468 }, patrolWaypoints: [{ x: 3887, y: 1454 }, { x: 4025, y: 1482 }],
    count: 1, spawnRadiusPx: 24, aggroRadiusPx: 150, attackRangePx: 220, leashRadiusPx: 340, respawnMs: 9_000, isImmortalDummy: false,
  },
].map((spec) => worldEnemySpawnSpecSchema.parse(spec))

export function getWorldSpawnsForZone(zoneId: ZoneId): readonly WorldEnemySpawnSpec[] {
  if (zoneId === STARTER_ZONE_ID) return STARTER_ZONE_SPAWNS
  if (zoneId === ROAD_SO_CAP_ZONE_ID) return ROAD_SO_CAP_SPAWNS
  const wave4 = getWave4WorldSpawnsForZone(zoneId)
  if (wave4.length > 0) return wave4
  return getWave6WildernessSpawnsForZone(zoneId)
}
