// Canonical 7 Bi Canh 3D instanced arena registry decoupled from the 17 overworld travel zones.
// Reuses curated WS3D scene geometry with unique texture namespaces, boat suppression,
// heightfield-verified entrance spawns, and ahead-of-player wave formations.

import {
  DAO_HIEP_KHACH_GROUND_MANIFEST,
  DAO_HIEP_KHACH_ZONE_DEF,
  DAO_HIEP_KHACH_ZONE_ID,
} from '../../data/maps/daoHiepKhachZoneManifest'
import {
  DONG_PHU_VO_LUONG_SON_ZONE_DEF,
  DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST,
  DONG_PHU_VO_LUONG_SON_ZONE_ID,
} from '../../data/maps/dongPhuVoLuongSonZoneManifest'
import {
  FOOT_THIEU_LAM_ZONE_DEF,
  FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST,
  FOOT_THIEU_LAM_ZONE_ID,
} from '../../data/maps/footThieuLamZoneManifest'
import {
  NGU_DOC_ZONE_DEF,
  NGU_DOC_ZONE_GROUND_MANIFEST,
  NGU_DOC_ZONE_ID,
} from '../../data/maps/nguDocZoneManifest'
import {
  THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_GROUND_MANIFEST,
  THIEU_LAM_ZONE_ID,
} from '../../data/maps/thieuLamZoneManifest'
import {
  VO_DANG_ZONE_DEF,
  VO_DANG_ZONE_GROUND_MANIFEST,
  VO_DANG_ZONE_ID,
} from '../../data/maps/voDangZoneManifest'
import { WUXIA_DUNGEONS_BY_ID } from '../../data/dungeons/wuxiaDungeonsCatalog'
import type { ZoneId } from '../foundation/ids'
import type { WorldPoint } from '../foundation/spatial25d'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from './WorldMapContract'

export interface DungeonInstanceBiomeTint {
  readonly skyTintDay: string
  readonly skyTintDusk: string
  readonly skyTintNight: string
  readonly dayNightBias: 'balanced' | 'warm' | 'twilight' | 'nocturnal'
}

export interface DungeonInstanceBiomeTheme {
  readonly weatherDefault: string
  readonly windStrength: number
  readonly windAngleRad: number
  readonly biomeTint: DungeonInstanceBiomeTint
  readonly waterKind: string
  readonly waterTintShallow: string
  readonly waterTintDeep: string
  readonly smoothGroundFilter?: boolean
  readonly enableFourSeasons?: boolean
  readonly pixelWaterMode?: boolean
  readonly cameraBoundsM?: {
    readonly minX: number
    readonly maxX: number
    readonly minZ: number
    readonly maxZ: number
  }
  readonly northParallaxBackdrop?: {
    readonly texture: string
    readonly zM: number
    readonly baseYM: number
    readonly widthM: number
    readonly heightM: number
    readonly parallaxX: number
    readonly repeatX?: number
  }
  readonly mountainCloudBanks?: readonly {
    readonly centerX: number
    readonly centerY: number
    readonly centerZ: number
    readonly widthM: number
    readonly heightM: number
    readonly tiltXRad: number
    readonly opacity: number
    readonly driftSpeedMPerSec: number
    readonly bobAmplitudeM: number
    readonly phaseRad: number
  }[]
  readonly wildlife: readonly { readonly kind: 'fireflies' | 'bat' | 'bird' | 'crane'; readonly count: number }[]
}

export interface DungeonInstanceZoneSpec {
  readonly dungeonId: string
  readonly zoneId: ZoneId
  readonly baseZoneId: ZoneId
  readonly slug: string
  readonly sceneDir: string
  readonly sceneFile: string
  readonly textureNamespace: string
  readonly suppressBoats: true
  readonly excludedStaticActorIds?: readonly string[]
  readonly anchorSafeSpawn: WorldPoint
  readonly safeSpawn: WorldPoint
  readonly arenaCenter: WorldPoint
  readonly formationScaleX: number
  readonly biomeTheme: DungeonInstanceBiomeTheme
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
}

export interface DungeonInstanceBlueprintInput {
  readonly dungeonId: string
  readonly baseZoneId: ZoneId
  readonly baseZoneDef: WorldZoneDef
  readonly baseGroundManifest: WorldZoneGroundManifestDef
  readonly slug: string
  readonly sceneDir: string
  readonly textureNamespace: string
  readonly arenaCenter: WorldPoint
  readonly safeSpawn: WorldPoint
  readonly formationScaleX?: number
  readonly excludedStaticActorIds?: readonly string[]
  readonly subtitle: string
  readonly description: string
  readonly biomeTheme: DungeonInstanceBiomeTheme
}

const FORMATION_OFFSETS_BY_COUNT: Readonly<Record<1 | 3 | 4 | 5, readonly WorldPoint[]>> = {
  1: [{ x: 0, y: -45 }],
  3: [
    { x: -110, y: -25 },
    { x: 0, y: -55 },
    { x: 110, y: -25 },
  ],
  4: [
    { x: -135, y: -15 },
    { x: -45, y: -55 },
    { x: 45, y: -55 },
    { x: 135, y: -15 },
  ],
  5: [
    { x: -150, y: -5 },
    { x: -75, y: -50 },
    { x: 0, y: -70 },
    { x: 75, y: -50 },
    { x: 150, y: -5 },
  ],
}

export const DUNGEON_INSTANCE_ZONE_IDS: readonly ZoneId[] = [
  'dungeon_tang_kinh_cac',
  'dungeon_huyet_tri_luyen_cot',
  'dungeon_co_lo_ren',
  'dungeon_duoc_vuong_coc',
  'dungeon_tu_bao_son_trang',
  'dungeon_vo_lam_loi_dai_tuan',
  'dungeon_tu_tuong_dai_boss',
]

function buildDungeonInstanceSpec(input: DungeonInstanceBlueprintInput): DungeonInstanceZoneSpec {
  const catalogEntry = WUXIA_DUNGEONS_BY_ID.get(input.dungeonId)
  const zoneTierIndex = catalogEntry?.zoneTierIndex ?? input.baseZoneDef.zoneTierIndex
  const zoneDef: WorldZoneDef = {
    id: input.dungeonId,
    name: input.dungeonId,
    subtitle: input.subtitle,
    description: input.description,
    isSafeZone: false,
    zoneTierIndex,
    mapCoordinates: { ...input.baseZoneDef.mapCoordinates },
    width: input.baseZoneDef.width,
    height: input.baseZoneDef.height,
    pxPerMeter: input.baseZoneDef.pxPerMeter,
    safeSpawn: { ...input.safeSpawn },
    defaultUnlocked: false,
    regionCategory: 'wilderness',
    taxPunishExemptForEvilSect: false,
    colliders: [],
    portals: [],
    relayStations: [],
    npcPlacements: [],
    islandSpots: [],
  }
  const excludedIds = input.excludedStaticActorIds ?? []
  const filteredObstacles =
    excludedIds.length > 0
      ? input.baseGroundManifest.walkableObstacles.filter(
          (obs) =>
            !excludedIds.some(
              (actorId) =>
                obs.id === actorId ||
                obs.id === `obs_${actorId}` ||
                obs.id.startsWith(`${actorId}_`) ||
                obs.id.startsWith(`obs_${actorId}_`),
            ),
        )
      : input.baseGroundManifest.walkableObstacles
  const groundManifest: WorldZoneGroundManifestDef = {
    ...input.baseGroundManifest,
    zoneId: input.dungeonId,
    walkableObstacles: filteredObstacles,
  }
  return {
    dungeonId: input.dungeonId,
    zoneId: input.dungeonId,
    baseZoneId: input.baseZoneId,
    slug: input.slug,
    sceneDir: input.sceneDir,
    sceneFile: 'scene.json',
    textureNamespace: input.textureNamespace,
    suppressBoats: true,
    ...(input.excludedStaticActorIds && input.excludedStaticActorIds.length > 0
      ? { excludedStaticActorIds: input.excludedStaticActorIds }
      : {}),
    anchorSafeSpawn: { ...input.baseZoneDef.safeSpawn },
    safeSpawn: { ...input.safeSpawn },
    arenaCenter: { ...input.arenaCenter },
    formationScaleX: input.formationScaleX ?? 1,
    biomeTheme: input.biomeTheme,
    zoneDef,
    groundManifest,
  }
}

export const DUNGEON_INSTANCE_ZONES: Readonly<Record<string, DungeonInstanceZoneSpec>> = {
  dungeon_tang_kinh_cac: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_tang_kinh_cac',
    baseZoneId: THIEU_LAM_ZONE_ID,
    baseZoneDef: THIEU_LAM_ZONE_DEF,
    baseGroundManifest: THIEU_LAM_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_tang_kinh_cac',
    sceneDir: 'assets/ws3d/original_zones/thieu_lam',
    textureNamespace: 'inst_dungeon_tang_kinh_cac',
    arenaCenter: { x: 2576, y: 1968 },
    safeSpawn: { x: 2576, y: 2123 },
    excludedStaticActorIds: ['Gate_SonMon', 'Wall_S_2', 'Wall_S_3', 'Censer_DaiLuHuong'],
    subtitle: 'Tang Kinh Cac - Kim Chung Tran Thu',
    description: 'Instanced Shaolin Sutra Library courtyard arena.',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.48,
      windAngleRad: 0.34,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -55.0, maxX: 55.0, minZ: -31.0, maxZ: 28.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -51.0,
        baseYM: -6.8,
        widthM: 120.0,
        heightM: 5.4,
        parallaxX: 0.45,
        repeatX: 2,
      },
      biomeTint: {
        skyTintDay: '#dcc99e',
        skyTintDusk: '#d07d4f',
        skyTintNight: '#181e2c',
        dayNightBias: 'warm',
      },
      waterKind: 'stream',
      waterTintShallow: '#7ecac0',
      waterTintDeep: '#0d465e',
      wildlife: [
        { kind: 'crane', count: 2 },
        { kind: 'fireflies', count: 4 },
      ],
    },
  }),
  dungeon_huyet_tri_luyen_cot: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_huyet_tri_luyen_cot',
    baseZoneId: DONG_PHU_VO_LUONG_SON_ZONE_ID,
    baseZoneDef: DONG_PHU_VO_LUONG_SON_ZONE_DEF,
    baseGroundManifest: DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_huyet_tri_luyen_cot',
    sceneDir: 'assets/ws3d/original_zones/dong_phu_vo_luong_son',
    textureNamespace: 'inst_dungeon_huyet_tri_luyen_cot',
    arenaCenter: { x: 1932, y: 599 },
    safeSpawn: { x: 1932, y: 754 },
    excludedStaticActorIds: ['Passage_NorthArch'],
    subtitle: 'Huyet Tri Luyen Cot - Huyet Ma Dao Tran',
    description: 'Instanced subterranean crimson blood-tempering sanctum.',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.14,
      windAngleRad: 0.0,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -28.0, maxX: 28.0, minZ: -32.0, maxZ: 28.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -48.0,
        baseYM: -1.5,
        widthM: 120.0,
        heightM: 14.0,
        parallaxX: 0.18,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#421a24',
        skyTintDusk: '#5a1e28',
        skyTintNight: '#1c0c12',
        dayNightBias: 'twilight',
      },
      waterKind: 'lake',
      waterTintShallow: '#9e2e3d',
      waterTintDeep: '#3a0b15',
      wildlife: [
        { kind: 'bat', count: 5 },
        { kind: 'fireflies', count: 6 },
      ],
    },
  }),
  dungeon_co_lo_ren: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_co_lo_ren',
    baseZoneId: DONG_PHU_VO_LUONG_SON_ZONE_ID,
    baseZoneDef: DONG_PHU_VO_LUONG_SON_ZONE_DEF,
    baseGroundManifest: DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_co_lo_ren',
    sceneDir: 'assets/ws3d/original_zones/dong_phu_vo_luong_son',
    textureNamespace: 'inst_dungeon_co_lo_ren',
    arenaCenter: { x: 1932, y: 1739 },
    safeSpawn: { x: 1932, y: 1894 },
    subtitle: 'Co Lo Ren - Xich Hoa Thiet Dai',
    description: 'Instanced ancient forge stone hall lit by dying embers.',
    biomeTheme: {
      weatherDefault: 'spores',
      windStrength: 0.22,
      windAngleRad: 0.15,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -28.0, maxX: 28.0, minZ: -32.0, maxZ: 28.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -48.0,
        baseYM: -1.5,
        widthM: 120.0,
        heightM: 14.0,
        parallaxX: 0.18,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#4c2c1f',
        skyTintDusk: '#783b22',
        skyTintNight: '#1d120e',
        dayNightBias: 'warm',
      },
      waterKind: 'lake',
      waterTintShallow: '#c87038',
      waterTintDeep: '#481a0d',
      wildlife: [
        { kind: 'fireflies', count: 8 },
        { kind: 'bat', count: 3 },
      ],
    },
  }),
  dungeon_duoc_vuong_coc: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_duoc_vuong_coc',
    baseZoneId: NGU_DOC_ZONE_ID,
    baseZoneDef: NGU_DOC_ZONE_DEF,
    baseGroundManifest: NGU_DOC_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_duoc_vuong_coc',
    sceneDir: 'assets/ws3d/proto_zones/ngu_doc',
    textureNamespace: 'inst_dungeon_duoc_vuong_coc',
    arenaCenter: { x: 2155, y: 832 },
    safeSpawn: { x: 2155, y: 940 },
    formationScaleX: 0.7,
    subtitle: 'Linh Thao Tham Coc - Van Doc Chuong Khi',
    description: 'Instanced venom-shrouded medicinal valley plateau.',
    biomeTheme: {
      weatherDefault: 'spores',
      windStrength: 0.42,
      windAngleRad: 0.25,
      enableFourSeasons: false,
      biomeTint: {
        skyTintDay: '#72a390',
        skyTintDusk: '#7c5870',
        skyTintNight: '#0d1a1f',
        dayNightBias: 'twilight',
      },
      waterKind: 'poison_marsh',
      waterTintShallow: '#64d88c',
      waterTintDeep: '#143d2c',
      wildlife: [
        { kind: 'fireflies', count: 8 },
        { kind: 'bat', count: 4 },
      ],
    },
  }),
  dungeon_tu_bao_son_trang: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_tu_bao_son_trang',
    baseZoneId: FOOT_THIEU_LAM_ZONE_ID,
    baseZoneDef: FOOT_THIEU_LAM_ZONE_DEF,
    baseGroundManifest: FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_tu_bao_son_trang',
    sceneDir: 'assets/ws3d/original_zones/foot_thieu_lam',
    textureNamespace: 'inst_dungeon_tu_bao_son_trang',
    arenaCenter: { x: 1564, y: 1055 },
    safeSpawn: { x: 1564, y: 1210 },
    subtitle: 'Tu Bao Son Trang - Ho Bao Kim Dien',
    description: 'Instanced mountain manor courtyard guarded by elite retainers.',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.46,
      windAngleRad: 0.3,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -31.5, maxX: 31.5, minZ: -14.0, maxZ: 12.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -34.5,
        baseYM: -2.2,
        widthM: 88.0,
        heightM: 9.2,
        parallaxX: 0.24,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#d7ddca',
        skyTintDusk: '#cf8254',
        skyTintNight: '#162034',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#82dad0',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'bird', count: 3 },
        { kind: 'fireflies', count: 4 },
      ],
    },
  }),
  dungeon_vo_lam_loi_dai_tuan: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_vo_lam_loi_dai_tuan',
    baseZoneId: VO_DANG_ZONE_ID,
    baseZoneDef: VO_DANG_ZONE_DEF,
    baseGroundManifest: VO_DANG_ZONE_GROUND_MANIFEST,
    slug: 'dungeon_vo_lam_loi_dai_tuan',
    sceneDir: 'assets/ws3d/original_zones/vo_dang',
    textureNamespace: 'inst_dungeon_vo_lam_loi_dai_tuan',
    arenaCenter: { x: 2714, y: 1882 },
    safeSpawn: { x: 2714, y: 2037 },
    subtitle: 'Vo Lam Loi Dai - Thai Cuc Dao Tran',
    description: 'Instanced Wudang martial tournament terrace above sea of clouds.',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.54,
      windAngleRad: 0.28,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -56.0, maxX: 56.0, minZ: -32.0, maxZ: 29.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -52.5,
        baseYM: -4.0,
        widthM: 124.0,
        heightM: 4.8,
        parallaxX: 0.45,
        repeatX: 2,
      },
      mountainCloudBanks: [
        {
          centerX: 14.0,
          centerY: -1.4,
          centerZ: -47.2,
          widthM: 42.0,
          heightM: 4.2,
          tiltXRad: -0.62,
          opacity: 0.72,
          driftSpeedMPerSec: 0.38,
          bobAmplitudeM: 0.16,
          phaseRad: 0.6,
        },
        {
          centerX: -12.0,
          centerY: -1.0,
          centerZ: -50.0,
          widthM: 46.0,
          heightM: 4.6,
          tiltXRad: -0.6,
          opacity: 0.78,
          driftSpeedMPerSec: -0.32,
          bobAmplitudeM: 0.18,
          phaseRad: 3.1,
        },
      ],
      biomeTint: {
        skyTintDay: '#c7dce8',
        skyTintDusk: '#cf7d5c',
        skyTintNight: '#131d33',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#88e2d7',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'crane', count: 3 },
      ],
    },
  }),
  dungeon_tu_tuong_dai_boss: buildDungeonInstanceSpec({
    dungeonId: 'dungeon_tu_tuong_dai_boss',
    baseZoneId: DAO_HIEP_KHACH_ZONE_ID,
    baseZoneDef: DAO_HIEP_KHACH_ZONE_DEF,
    baseGroundManifest: DAO_HIEP_KHACH_GROUND_MANIFEST,
    slug: 'dungeon_tu_tuong_dai_boss',
    sceneDir: 'assets/ws3d/original_zones/dao_hiep_khach',
    textureNamespace: 'inst_dungeon_tu_tuong_dai_boss',
    arenaCenter: { x: 2898, y: 599 },
    safeSpawn: { x: 2898, y: 754 },
    excludedStaticActorIds: ['dhk_thai_huyen_monument'],
    subtitle: 'Tu Tuong Dai Boss - Tu Thanh Vay Tran',
    description: 'Instanced volcanic stone summit plaza where Four Guardians converge.',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.74,
      windAngleRad: 0.45,
      smoothGroundFilter: false,
      enableFourSeasons: false,
      pixelWaterMode: false,
      cameraBoundsM: { minX: -52.0, maxX: 52.0, minZ: -38.0, maxZ: 36.0 },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -56.0,
        baseYM: 1.5,
        widthM: 172.0,
        heightM: 22.0,
        parallaxX: 0.24,
        repeatX: 1,
      },
      mountainCloudBanks: [
        {
          centerX: -16.0,
          centerY: 5.5,
          centerZ: -46.0,
          widthM: 52.0,
          heightM: 5.2,
          tiltXRad: -0.54,
          opacity: 0.72,
          driftSpeedMPerSec: 0.42,
          bobAmplitudeM: 0.16,
          phaseRad: 0.6,
        },
        {
          centerX: 20.0,
          centerY: 6.4,
          centerZ: -49.0,
          widthM: 48.0,
          heightM: 4.8,
          tiltXRad: -0.58,
          opacity: 0.68,
          driftSpeedMPerSec: -0.36,
          bobAmplitudeM: 0.14,
          phaseRad: 2.5,
        },
      ],
      biomeTint: {
        skyTintDay: '#7f93a8',
        skyTintDusk: '#996458',
        skyTintNight: '#0d1522',
        dayNightBias: 'twilight',
      },
      waterKind: 'sea',
      waterTintShallow: '#28526a',
      waterTintDeep: '#081929',
      wildlife: [
        { kind: 'bird', count: 4 },
      ],
    },
  }),
}

export function isDungeonInstanceZoneId(zoneId: string | null | undefined): zoneId is ZoneId {
  return Boolean(zoneId && Object.prototype.hasOwnProperty.call(DUNGEON_INSTANCE_ZONES, zoneId))
}

function getDungeonInstanceSpec(dungeonIdOrZoneId: string): DungeonInstanceZoneSpec | undefined {
  return Object.prototype.hasOwnProperty.call(DUNGEON_INSTANCE_ZONES, dungeonIdOrZoneId)
    ? DUNGEON_INSTANCE_ZONES[dungeonIdOrZoneId]
    : undefined
}

export function getDungeonInstanceZoneId(dungeonId: string): ZoneId | null {
  return getDungeonInstanceSpec(dungeonId)?.zoneId ?? null
}

export function getDungeonInstanceZoneDef(zoneId: ZoneId): WorldZoneDef | undefined {
  return getDungeonInstanceSpec(zoneId)?.zoneDef
}

export function getDungeonInstanceGroundManifest(zoneId: ZoneId): WorldZoneGroundManifestDef | undefined {
  return getDungeonInstanceSpec(zoneId)?.groundManifest
}

export function getDungeonInstanceBaseMinimapZoneId(zoneId: string): ZoneId | null {
  return getDungeonInstanceSpec(zoneId)?.baseZoneId ?? null
}

export function resolveDungeonWaveEnemyPositions(
  dungeonId: string,
  unitCount: number,
): readonly WorldPoint[] {
  const spec = getDungeonInstanceSpec(dungeonId)
  const center = spec?.arenaCenter ?? { x: 2400, y: 1400 }
  const scaleX = spec?.formationScaleX ?? 1
  if (unitCount <= 1) {
    const off = FORMATION_OFFSETS_BY_COUNT[1][0]!
    return [{ x: Math.round(center.x + off.x * scaleX), y: Math.round(center.y + off.y) }]
  }
  const preset =
    unitCount === 3
      ? FORMATION_OFFSETS_BY_COUNT[3]
      : unitCount === 4
        ? FORMATION_OFFSETS_BY_COUNT[4]
        : FORMATION_OFFSETS_BY_COUNT[5]
  if (unitCount <= preset.length) {
    return preset.slice(0, unitCount).map((off) => ({
      x: Math.round(center.x + off.x * scaleX),
      y: Math.round(center.y + off.y),
    }))
  }
  const positions: WorldPoint[] = []
  for (let i = 0; i < unitCount; i += 1) {
    const angle = -Math.PI + ((i + 0.5) / unitCount) * Math.PI
    positions.push({
      x: Math.round(center.x + Math.cos(angle) * 145 * scaleX),
      y: Math.round(center.y + Math.sin(angle) * 65 - 15),
    })
  }
  return positions
}
