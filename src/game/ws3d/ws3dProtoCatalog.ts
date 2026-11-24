// Canonical 11-zone routing table, shared pool root, and biome moods for 1:1 proto 3D scenes.

import type { Ws3dDayNightBiomeTint } from './ws3dDayNight'
import type { Ws3dWildlifeSpawnSpec } from './ws3dWildlife'

export const PROTO_SHARED_ASSET_DIR = 'assets/ws3d/proto_wutong'

export interface ProtoZoneBiomeTheme {
  readonly weatherDefault: string
  readonly windStrength: number
  readonly windAngleRad: number
  readonly biomeTint: Ws3dDayNightBiomeTint
  readonly waterKind: string
  readonly waterTintShallow: string
  readonly waterTintDeep: string
  readonly wildlife: readonly Ws3dWildlifeSpawnSpec[]
}

export interface ProtoZoneRoute {
  readonly zoneId: string
  readonly slug: string
  readonly sceneDir: string
  readonly sceneFile: string
  readonly textureNamespace: string
  readonly biomeTheme: ProtoZoneBiomeTheme
}

export const PROTO_ZONE_CATALOG: Readonly<Record<string, ProtoZoneRoute>> = {
  zone_starter_courtyard: {
    zoneId: 'zone_starter_courtyard',
    slug: 'proto_wutong',
    sceneDir: PROTO_SHARED_ASSET_DIR,
    sceneFile: 'wutong_scene.json',
    textureNamespace: 'proto_wutong',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.42,
      windAngleRad: 0.32,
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
    sceneDir: 'assets/ws3d/proto_zones/gia_hung',
    sceneFile: 'scene.json',
    textureNamespace: 'town_gia_hung',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.42,
      windAngleRad: 0.24,
      biomeTint: {
        skyTintDay: '#cfe6f4',
        skyTintDusk: '#dd865c',
        skyTintNight: '#152038',
        dayNightBias: 'balanced',
      },
      waterKind: 'canal',
      waterTintShallow: '#7fd8cf',
      waterTintDeep: '#0d4f6b',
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
    slug: 'road_giang_nam',
    sceneDir: 'assets/ws3d/proto_zones/road_giang_nam',
    sceneFile: 'scene.json',
    textureNamespace: 'road_so_cap_giang_nam',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.52,
      windAngleRad: 0.35,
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
  sect_tung_son_thieu_lam: {
    zoneId: 'sect_tung_son_thieu_lam',
    slug: 'thieu_lam',
    sceneDir: 'assets/ws3d/proto_zones/thieu_lam',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_tung_son_thieu_lam',
    biomeTheme: {
      weatherDefault: 'falling-leaves',
      windStrength: 0.48,
      windAngleRad: 0.25,
      biomeTint: {
        skyTintDay: '#d8e4ec',
        skyTintDusk: '#d68052',
        skyTintNight: '#141e33',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#80d8d4',
      waterTintDeep: '#124c68',
      wildlife: [
        { kind: 'crane', count: 3 },
        { kind: 'bird', count: 4 },
        { kind: 'squirrel', count: 2 },
      ],
    },
  },
  sect_vo_dang: {
    zoneId: 'sect_vo_dang',
    slug: 'vo_dang',
    sceneDir: 'assets/ws3d/proto_zones/vo_dang',
    sceneFile: 'scene.json',
    textureNamespace: 'sect_vo_dang',
    biomeTheme: {
      weatherDefault: 'mist',
      windStrength: 0.5,
      windAngleRad: 0.22,
      biomeTint: {
        skyTintDay: '#c6dff0',
        skyTintDusk: '#ce8468',
        skyTintNight: '#131f38',
        dayNightBias: 'balanced',
      },
      waterKind: 'stream',
      waterTintShallow: '#8ae5e0',
      waterTintDeep: '#125a7a',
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
    slug: 'lac_duong',
    sceneDir: 'assets/ws3d/proto_zones/lac_duong',
    sceneFile: 'scene.json',
    textureNamespace: 'town_lac_duong',
    biomeTheme: {
      weatherDefault: 'clear',
      windStrength: 0.38,
      windAngleRad: 0.2,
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
}

export function getProtoZoneRoute(zoneId: string): ProtoZoneRoute | null {
  return PROTO_ZONE_CATALOG[zoneId] ?? null
}

export function resolveProtoSharedAssetDir(scene: { readonly assetBaseDir?: string }): string {
  return scene.assetBaseDir ?? PROTO_SHARED_ASSET_DIR
}
