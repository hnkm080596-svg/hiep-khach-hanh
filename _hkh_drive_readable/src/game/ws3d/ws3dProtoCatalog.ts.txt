// Canonical 16-zone routing table, shared pool root, and biome moods for 1:1 proto & original 3D scenes.

import { DUNGEON_INSTANCE_ZONES } from '@/core/world/dungeonInstanceZones'
import type { Ws3dDayNightBiomeTint } from './ws3dDayNight'
import type { Ws3dMountainCloudLayerSpec } from './ws3dMountainClouds'
import type { Ws3dWildlifeSpawnSpec } from './ws3dWildlife'
import { WAVE6E_SECRET_PROTO_ZONE_ROUTES } from './ws3dProtoSecretZoneRoutes'

export const PROTO_SHARED_ASSET_DIR = 'assets/ws3d/proto_wutong'

export interface Ws3dCameraBoundsM {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

export interface Ws3dNorthParallaxSpec {
  readonly texture: string
  readonly zM: number
  readonly baseYM: number
  readonly widthM: number
  readonly heightM: number
  readonly parallaxX: number
  readonly repeatX?: number
}

export interface ProtoZoneBiomeTheme {
  readonly weatherDefault: string
  readonly windStrength: number
  readonly windAngleRad: number
  readonly biomeTint: Ws3dDayNightBiomeTint
  readonly waterKind: string
  readonly waterTintShallow: string
  readonly waterTintDeep: string
  readonly wildlife: readonly Ws3dWildlifeSpawnSpec[]
  readonly smoothGroundFilter?: boolean
  readonly enableFourSeasons?: boolean
  readonly pixelWaterMode?: boolean
  readonly cameraBoundsM?: Ws3dCameraBoundsM
  readonly northParallaxBackdrop?: Ws3dNorthParallaxSpec
  readonly mountainCloudBanks?: readonly Ws3dMountainCloudLayerSpec[]
}

export interface ProtoZoneRoute {
  readonly zoneId: string
  readonly slug: string
  readonly sceneDir: string
  readonly sceneFile: string
  readonly textureNamespace: string
  readonly suppressBoats?: boolean
  readonly excludedStaticActorIds?: readonly string[]
  readonly anchorSafeSpawn?: { readonly x: number; readonly y: number }
  readonly biomeTheme: ProtoZoneBiomeTheme
}

export const PROTO_ZONE_CATALOG: Readonly<Record<string, ProtoZoneRoute>> = {
  zone_starter_courtyard: {
    zoneId: 'zone_starter_courtyard',
    slug: 'thanh_phong_thon',
    sceneDir: 'assets/ws3d/original_zones/thanh_phong_thon',
    sceneFile: 'scene.json',
    textureNamespace: 'thanh_phong_thon',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.42,
      windAngleRad: 0.32,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -41.0,
        maxX: 41.0,
        minZ: -27.5,
        maxZ: 28.5,
      },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -38.5,
        baseYM: 0.5,
        widthM: 120.0,
        heightM: 14.5,
        parallaxX: 0.28,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#cfe4f2',
        skyTintDusk: '#d9825b',
        skyTintNight: '#162138',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#84ddd2',
      waterTintDeep: '#0d506b',
      wildlife: [
        { kind: 'bird', count: 3 },
        { kind: 'butterfly', count: 4 },
        { kind: 'fireflies', count: 4 },
        { kind: 'chicken', count: 2 },
      ],
    },
  },
  town_gia_hung: {
    zoneId: 'town_gia_hung',
    slug: 'gia_hung',
    sceneDir: 'assets/ws3d/original_zones/gia_hung',
    sceneFile: 'scene.json',
    textureNamespace: 'town_gia_hung',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.42,
      windAngleRad: 0.24,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -45.5,
        maxX: 45.5,
        minZ: -21.0,
        maxZ: 15.0,
      },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -35.0,
        baseYM: -4.2,
        widthM: 96.0,
        heightM: 6.4,
        parallaxX: 0.55,
        repeatX: 3,
      },
      biomeTint: {
        skyTintDay: '#e8e0cf',
        skyTintDusk: '#d88856',
        skyTintNight: '#161f33',
        dayNightBias: 'balanced',
      },
      waterKind: 'canal',
      waterTintShallow: '#5d9e94',
      waterTintDeep: '#1a424d',
      wildlife: [
        { kind: 'bird', count: 4 },
        { kind: 'butterfly', count: 4 },
        { kind: 'fish-school', count: 3 },
        { kind: 'chicken', count: 2 },
        { kind: 'cat', count: 2 },
      ],
    },
  },
  road_so_cap_giang_nam: {
    zoneId: 'road_so_cap_giang_nam',
    slug: 'road_so_cap_giang_nam',
    sceneDir: 'assets/ws3d/original_zones/road_so_cap_giang_nam',
    sceneFile: 'scene.json',
    textureNamespace: 'road_so_cap_giang_nam',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.52,
      windAngleRad: 0.35,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -46.0,
        maxX: 46.0,
        minZ: -28.0,
        maxZ: 28.0,
      },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -39.0,
        baseYM: -3.6,
        widthM: 165.0,
        heightM: 18.0,
        parallaxX: 0.28,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#d8e3dc',
        skyTintDusk: '#df8452',
        skyTintNight: '#182236',
        dayNightBias: 'balanced',
      },
      waterKind: 'river',
      waterTintShallow: '#7bd8cc',
      waterTintDeep: '#0e546d',
      wildlife: [
        { kind: 'bird', count: 4 },
        { kind: 'deer', count: 2 },
        { kind: 'squirrel', count: 3 },
        { kind: 'butterfly', count: 3 },
      ],
    },
  },
  foot_thieu_lam: {
    zoneId: 'foot_thieu_lam',
    slug: 'foot_thieu_lam',
    sceneDir: 'assets/ws3d/original_zones/foot_thieu_lam',
    sceneFile: 'scene.json',
    textureNamespace: 'foot_thieu_lam',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.48,
      windAngleRad: 0.30,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -31.5,
        maxX: 31.5,
        minZ: -14.0,
        maxZ: 12.0,
      },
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
        skyTintDay: '#cfe4f2',
        skyTintDusk: '#d9825b',
        skyTintNight: '#162138',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#88e2d7',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'bird', count: 4 },
        { kind: 'butterfly', count: 3 },
      ],
    },
  },
  sect_tung_son_thieu_lam: {
    zoneId: 'sect_tung_son_thieu_lam',
    slug: 'thieu_lam',
    sceneDir: 'assets/ws3d/original_zones/thieu_lam',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_tung_son_thieu_lam',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.48,
      windAngleRad: 0.34,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -55.0,
        maxX: 55.0,
        minZ: -31.0,
        maxZ: 28.0,
      },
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
        skyTintDay: '#cfe4f2',
        skyTintDusk: '#d9825b',
        skyTintNight: '#162138',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#88e2d7',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'crane', count: 3 },
        { kind: 'bird', count: 4 },
        { kind: 'squirrel', count: 2 },
      ],
    },
  },
  foot_vo_dang: {
    zoneId: 'foot_vo_dang',
    slug: 'foot_vo_dang',
    sceneDir: 'assets/ws3d/original_zones/foot_vo_dang',
    sceneFile: 'scene.json',
    textureNamespace: 'foot_vo_dang',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.48,
      windAngleRad: 0.30,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -31.5,
        maxX: 31.5,
        minZ: -14.0,
        maxZ: 12.0,
      },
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
        skyTintDay: '#cfe4f2',
        skyTintDusk: '#ce8468',
        skyTintNight: '#162138',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#88e2d7',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'bird', count: 4 },
        { kind: 'butterfly', count: 3 },
      ],
    },
  },
  sect_vo_dang: {
    zoneId: 'sect_vo_dang',
    slug: 'vo_dang',
    sceneDir: 'assets/ws3d/original_zones/vo_dang',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_vo_dang',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.52,
      windAngleRad: 0.28,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -56.0,
        maxX: 56.0,
        minZ: -32.0,
        maxZ: 29.0,
      },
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
          tiltXRad: -0.60,
          opacity: 0.78,
          driftSpeedMPerSec: -0.32,
          bobAmplitudeM: 0.18,
          phaseRad: 3.1,
        },
      ],
      biomeTint: {
        skyTintDay: '#cfe4f2',
        skyTintDusk: '#d9825b',
        skyTintNight: '#162138',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#88e2d7',
      waterTintDeep: '#0a4e6b',
      wildlife: [
        { kind: 'crane', count: 4 },
        { kind: 'bird', count: 3 },
        { kind: 'butterfly', count: 2 },
      ],
    },
  },
  sect_cai_bang: {
    zoneId: 'sect_cai_bang',
    slug: 'cai_bang',
    sceneDir: 'assets/ws3d/proto_zones/cai_bang',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_cai_bang',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.45,
      windAngleRad: 0.34,
      enableFourSeasons: true,
      biomeTint: {
        skyTintDay: '#dce2d4',
        skyTintDusk: '#e2834e',
        skyTintNight: '#192030',
        dayNightBias: 'warm',
      },
      waterKind: 'river',
      waterTintShallow: '#76cfc2',
      waterTintDeep: '#124c5c',
      wildlife: [
        { kind: 'bird', count: 4 },
        { kind: 'chicken', count: 3 },
        { kind: 'cat', count: 2 },
        { kind: 'fireflies', count: 4 },
      ],
    },
  },
  town_lac_duong: {
    zoneId: 'town_lac_duong',
    slug: 'town_lac_duong',
    sceneDir: 'assets/ws3d/original_zones/town_lac_duong',
    sceneFile: 'scene.json',
    textureNamespace: 'town_lac_duong',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.38,
      windAngleRad: 0.2,
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -45.5,
        maxX: 45.5,
        minZ: -32.5,
        maxZ: 32.5,
      },
      northParallaxBackdrop: {
        texture: 'north_vista_parallax.png',
        zM: -45.0,
        baseYM: -2.0,
        widthM: 165.0,
        heightM: 18.0,
        parallaxX: 0.25,
        repeatX: 1,
      },
      biomeTint: {
        skyTintDay: '#d4e6f4',
        skyTintDusk: '#e08456',
        skyTintNight: '#151e34',
        dayNightBias: 'balanced',
      },
      waterKind: 'canal',
      waterTintShallow: '#7ad6cc',
      waterTintDeep: '#0e4b68',
      wildlife: [
        { kind: 'bird', count: 5 },
        { kind: 'butterfly', count: 3 },
        { kind: 'fish-school', count: 3 },
        { kind: 'cat', count: 2 },
      ],
    },
  },
  road_hiem_dia_tay_nam: {
    zoneId: 'road_hiem_dia_tay_nam',
    slug: 'road_tay_nam',
    sceneDir: 'assets/ws3d/proto_zones/road_tay_nam',
    sceneFile: 'scene.json',
    textureNamespace: 'road_hiem_dia_tay_nam',
    biomeTheme: {
      weatherDefault: 'rain',
      windStrength: 0.62,
      windAngleRad: 0.4,
      enableFourSeasons: true,
      biomeTint: {
        skyTintDay: '#9cb4c2',
        skyTintDusk: '#b86b52',
        skyTintNight: '#121a2a',
        dayNightBias: 'twilight',
      },
      waterKind: 'river',
      waterTintShallow: '#66b8b2',
      waterTintDeep: '#0c3c52',
      wildlife: [
        { kind: 'bird', count: 3 },
        { kind: 'deer', count: 2 },
        { kind: 'bat', count: 2 },
      ],
    },
  },
  sect_dao_hoa_dao: {
    zoneId: 'sect_dao_hoa_dao',
    slug: 'dao_hoa_dao',
    sceneDir: 'assets/ws3d/proto_zones/dao_hoa_dao',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_dao_hoa_dao',
    biomeTheme: {
      weatherDefault: 'cherry-blossoms',
      windStrength: 0.46,
      windAngleRad: 0.28,
      enableFourSeasons: true,
      biomeTint: {
        skyTintDay: '#d8ecfa',
        skyTintDusk: '#e88b76',
        skyTintNight: '#15233e',
        dayNightBias: 'balanced',
      },
      waterKind: 'sea',
      waterTintShallow: '#72e6dc',
      waterTintDeep: '#0e5a7e',
      wildlife: [
        { kind: 'butterfly', count: 7 },
        { kind: 'bird', count: 4 },
        { kind: 'crane', count: 2 },
        { kind: 'fish-school', count: 3 },
      ],
    },
  },
  town_hac_thuy: {
    zoneId: 'town_hac_thuy',
    slug: 'hac_thuy',
    sceneDir: 'assets/ws3d/proto_zones/hac_thuy',
    sceneFile: 'scene.json',
    textureNamespace: 'town_hac_thuy',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.44,
      windAngleRad: 0.32,
      enableFourSeasons: true,
      biomeTint: {
        skyTintDay: '#98aeb8',
        skyTintDusk: '#b26952',
        skyTintNight: '#101828',
        dayNightBias: 'twilight',
      },
      waterKind: 'canal',
      waterTintShallow: '#449080',
      waterTintDeep: '#0a2a30',
      wildlife: [
        { kind: 'bat', count: 4 },
        { kind: 'fireflies', count: 6 },
        { kind: 'frog', count: 3 },
        { kind: 'cat', count: 2 },
      ],
    },
  },
  sect_ngu_doc: {
    zoneId: 'sect_ngu_doc',
    slug: 'ngu_doc',
    sceneDir: 'assets/ws3d/proto_zones/ngu_doc',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_ngu_doc',
    biomeTheme: {
      weatherDefault: 'spores',
      windStrength: 0.42,
      windAngleRad: 0.25,
      enableFourSeasons: true,
      biomeTint: {
        skyTintDay: '#84aa9c',
        skyTintDusk: '#8e6274',
        skyTintNight: '#0e1a22',
        dayNightBias: 'twilight',
      },
      waterKind: 'poison_marsh',
      waterTintShallow: '#64d88c',
      waterTintDeep: '#143d2c',
      wildlife: [
        { kind: 'fireflies', count: 8 },
        { kind: 'frog', count: 5 },
        { kind: 'bat', count: 4 },
      ],
    },
  },
  tieu_vien_gia_vien: {
    zoneId: 'tieu_vien_gia_vien',
    slug: 'du_tien_dao',
    sceneDir: 'assets/ws3d/original_zones/du_tien_dao',
    sceneFile: 'scene.json',
    textureNamespace: 'tieu_vien_gia_vien',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.68,
      windAngleRad: 0.25,
      biomeTint: {
        skyTintDay: '#d6eefc',
        skyTintDusk: '#eb966c',
        skyTintNight: '#152540',
        dayNightBias: 'balanced',
      },
      waterKind: 'sea',
      waterTintShallow: '#74e6dc',
      waterTintDeep: '#0d5b80',
      smoothGroundFilter: false,
      enableFourSeasons: true,
      pixelWaterMode: false,
      cameraBoundsM: {
        minX: -48.0,
        maxX: 51.0,
        minZ: -36.0,
        maxZ: 38.0,
      },
      wildlife: [
        { kind: 'butterfly', count: 6 },
        { kind: 'bird', count: 5 },
        { kind: 'crane', count: 2 },
        { kind: 'fish-school', count: 4 },
      ],
    },
  },
  ...WAVE6E_SECRET_PROTO_ZONE_ROUTES,
}

const DUNGEON_PROTO_ZONE_ROUTES: Readonly<Record<string, ProtoZoneRoute>> = Object.fromEntries(
  Object.values(DUNGEON_INSTANCE_ZONES).map((spec) => [
    spec.zoneId,
    {
      zoneId: spec.zoneId,
      slug: spec.slug,
      sceneDir: spec.sceneDir,
      sceneFile: spec.sceneFile,
      textureNamespace: spec.textureNamespace,
      suppressBoats: spec.suppressBoats,
      excludedStaticActorIds: spec.excludedStaticActorIds,
      anchorSafeSpawn: spec.anchorSafeSpawn,
      biomeTheme: spec.biomeTheme,
    } satisfies ProtoZoneRoute,
  ]),
)

export function getProtoZoneRoute(zoneId: string): ProtoZoneRoute | null {
  return PROTO_ZONE_CATALOG[zoneId] ?? DUNGEON_PROTO_ZONE_ROUTES[zoneId] ?? null
}

export function resolveProtoSharedAssetDir(scene: { readonly assetBaseDir?: string }): string {
  return scene.assetBaseDir ?? PROTO_SHARED_ASSET_DIR
}
