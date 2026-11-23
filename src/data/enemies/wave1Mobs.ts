// Wave 1 M1 enemy templates, Thanh Phong Thon spawns, and Novice Road spawns
// using verified walkable coordinates from compiled WS 3D bundles.

import type { FiveBaseStats } from '../../core/contracts/stats'
import {
  worldEnemySpawnSpecSchema,
  type WorldEnemySpawnSpec,
} from '../../core/contracts/worldRuntime'
import type { ElementType } from '../../core/foundation/element'
import type { ZoneId } from '../../core/foundation/ids'
import type { RealmId } from '../../core/foundation/realm'
import { ROAD_SO_CAP_ZONE_ID } from '../maps/roadSoCapZoneManifest'
import { STARTER_ZONE_ID } from '../maps/starterZoneManifest'
import { getWave4WorldSpawnsForZone } from './wave4WorldSpawns'

export interface Wave1EnemyTemplate {
  readonly templateId: string
  readonly spritePackId: string
  readonly displayName: string
  readonly realmId: RealmId
  readonly element: ElementType | 'physical'
  readonly baseStats: FiveBaseStats
  readonly maxHpBonus: number
  readonly speed: number
  readonly combatExpReward: number
  readonly isImmortalDummy: boolean
}

export const WAVE1_ENEMY_TEMPLATES: Readonly<Record<string, Wave1EnemyTemplate>> = {
  son_tac_bc003: {
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    displayName: 'Sơn Tặc Lục Lâm',
    realmId: 'postnatal',
    element: 'metal',
    baseStats: {
      strength: 12,
      dexterity: 10,
      intelligence: 10,
      attunement: 10,
      vitality: 12,
    },
    maxHpBonus: 30,
    speed: 95,
    combatExpReward: 30,
    isImmortalDummy: false,
  },
  moc_nhan_za001: {
    templateId: 'moc_nhan_za001',
    spritePackId: 'mob_moc_nhan_za001',
    displayName: 'Mộc Nhân Thử Chiêu',
    realmId: 'postnatal',
    element: 'wood',
    baseStats: {
      strength: 10,
      dexterity: 10,
      intelligence: 10,
      attunement: 10,
      vitality: 50,
    },
    maxHpBonus: 200,
    speed: 60,
    combatExpReward: 0,
    isImmortalDummy: true,
  },
  boss_tam_ma_tong_su: {
    templateId: 'boss_tam_ma_tong_su',
    spritePackId: 'boss_tam_ma_tong_su',
    displayName: 'Tâm Ma Thủ Lĩnh',
    realmId: 'postnatal',
    element: 'fire',
    baseStats: {
      strength: 16,
      dexterity: 14,
      intelligence: 14,
      attunement: 12,
      vitality: 22,
    },
    maxHpBonus: 320,
    speed: 105,
    combatExpReward: 120,
    isImmortalDummy: false,
  },
}

const RAW_STARTER_ZONE_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  {
    spawnId: 'spawn_thanh_phong_son_tac_west',
    zoneId: STARTER_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.name',
    tier: 'normal',
    realmId: 'postnatal',
    zoneTierIndex: 0,
    element: 'metal',
    behaviorType: 'aggressive',
    position: { x: 2935, y: 992 },
    patrolWaypoints: [
      { x: 2852, y: 981 },
      { x: 3008, y: 1021 },
    ],
    count: 2,
    spawnRadiusPx: 36,
    aggroRadiusPx: 145,
    attackRangePx: 62,
    leashRadiusPx: 320,
    respawnMs: 8000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_son_tac_east',
    zoneId: STARTER_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.eliteName',
    tier: 'elite',
    realmId: 'postnatal',
    zoneTierIndex: 0,
    element: 'fire',
    behaviorType: 'aggressive',
    position: { x: 3275, y: 1050 },
    patrolWaypoints: [
      { x: 3202, y: 1078 },
      { x: 3340, y: 1015 },
    ],
    count: 1,
    spawnRadiusPx: 24,
    aggroRadiusPx: 155,
    attackRangePx: 68,
    leashRadiusPx: 340,
    respawnMs: 12_000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_thanh_phong_moc_nhan',
    zoneId: STARTER_ZONE_ID,
    templateId: 'moc_nhan_za001',
    spritePackId: 'mob_moc_nhan_za001',
    nameKey: 'enemies.moc_nhan_za001.name',
    tier: 'normal',
    realmId: 'postnatal',
    zoneTierIndex: 0,
    element: 'wood',
    behaviorType: 'passive',
    position: { x: 1389, y: 582 },
    count: 1,
    spawnRadiusPx: 0,
    aggroRadiusPx: 0,
    attackRangePx: 48,
    leashRadiusPx: 100,
    respawnMs: 5000,
    isImmortalDummy: true,
  },
]

export const STARTER_ZONE_SPAWNS: readonly WorldEnemySpawnSpec[] = RAW_STARTER_ZONE_SPAWNS.map(
  (spec) => worldEnemySpawnSpecSchema.parse(spec),
)

export const ROAD_SO_CAP_SPAWNS: readonly WorldEnemySpawnSpec[] = [
  {
    spawnId: 'spawn_bandit_ambush_1',
    zoneId: ROAD_SO_CAP_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.name',
    tier: 'normal',
    realmId: 'innate',
    zoneTierIndex: 1,
    element: 'metal',
    behaviorType: 'aggressive',
    position: { x: 3220, y: 742 },
    patrolWaypoints: [
      { x: 3105, y: 713 },
      { x: 3335, y: 784 },
    ],
    count: 2,
    spawnRadiusPx: 36,
    aggroRadiusPx: 145,
    attackRangePx: 62,
    leashRadiusPx: 340,
    respawnMs: 8000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_bandit_ambush_2',
    zoneId: ROAD_SO_CAP_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.name',
    tier: 'normal',
    realmId: 'innate',
    zoneTierIndex: 1,
    element: 'earth',
    behaviorType: 'aggressive',
    position: { x: 3404, y: 1098 },
    patrolWaypoints: [
      { x: 3266, y: 1070 },
      { x: 3542, y: 1127 },
    ],
    count: 2,
    spawnRadiusPx: 36,
    aggroRadiusPx: 145,
    attackRangePx: 62,
    leashRadiusPx: 340,
    respawnMs: 8000,
    isImmortalDummy: false,
  },
  {
    spawnId: 'spawn_bandit_ambush_3',
    zoneId: ROAD_SO_CAP_ZONE_ID,
    templateId: 'son_tac_bc003',
    spritePackId: 'mob_son_tac_bc003',
    nameKey: 'enemies.son_tac_bc003.eliteName',
    tier: 'elite',
    realmId: 'innate',
    zoneTierIndex: 1,
    element: 'fire',
    behaviorType: 'aggressive',
    position: { x: 3565, y: 1326 },
    patrolWaypoints: [
      { x: 3450, y: 1298 },
      { x: 3657, y: 1355 },
    ],
    count: 1,
    spawnRadiusPx: 28,
    aggroRadiusPx: 155,
    attackRangePx: 68,
    leashRadiusPx: 340,
    respawnMs: 12_000,
    isImmortalDummy: false,
  },
].map((spec) => worldEnemySpawnSpecSchema.parse(spec))

export function getWorldSpawnsForZone(zoneId: ZoneId): readonly WorldEnemySpawnSpec[] {
  if (zoneId === STARTER_ZONE_ID) return STARTER_ZONE_SPAWNS
  if (zoneId === ROAD_SO_CAP_ZONE_ID) return ROAD_SO_CAP_SPAWNS
  return getWave4WorldSpawnsForZone(zoneId)
}
