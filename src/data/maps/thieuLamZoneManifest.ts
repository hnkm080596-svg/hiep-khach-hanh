// Static Songshan Shaolin Temple manifest (116x96m -> 5336x2738px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './sect_tung_son_thieu_lam.bundle.json'
import { THIEU_LAM_ZONE_ID } from './zoneIds'

export { THIEU_LAM_ZONE_ID }

const adaptedThieuLamBundle = adaptMcsCompiledBundle(compiledBundle)

export const THIEU_LAM_ZONE_DEF: WorldZoneDef = {
  id: THIEU_LAM_ZONE_ID,
  name: 'Thieu Lam Tu',
  subtitle: 'Tung Son - Hanh Kim Chinh Dao',
  description: 'Songshan orthodox Metal-element monastery featuring Son Mon Gate, Dai Hung Bao Dien, Moc Nhan Courts, Dat Ma Dong, Thap Bat Dong Nhan Arena, and Tang Xa East Wing.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 260, y: 120 },
  width: adaptedThieuLamBundle.zoneWidth,
  height: adaptedThieuLamBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedThieuLamBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_thieu_lam_to_foot",
      "zoneId": "sect_tung_son_thieu_lam",
      "x": 2576,
      "y": 2368,
      "radius": 96,
      "label": "portals.thieu_lam_to_foot",
      "targetZoneId": "foot_thieu_lam",
      "targetSpawn": {
        "x": 1564,
        "y": 214
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [],
  npcPlacements: [
    {
      "npcId": "npc_thieu_lam_huyen_tu",
      "nameKey": "npc.thieu_lam_huyen_tu.name",
      "role": "sect_envoy",
      "position": {
        "x": 2576,
        "y": 1889
      },
      "interactRadiusPx": 110,
      "sectId": "thieu_lam",
      "dialogKey": "npc.thieu_lam_huyen_tu.dialog"
    },
    {
      "npcId": "npc_thieu_lam_huyen_kho",
      "nameKey": "npc.thieu_lam_huyen_kho.name",
      "role": "sect_elder",
      "position": {
        "x": 1587,
        "y": 1184
      },
      "interactRadiusPx": 110,
      "sectId": "thieu_lam",
      "dialogKey": "npc.thieu_lam_huyen_kho.dialog",
      "requiredSectId": "thieu_lam"
    },
    {
      "npcId": "npc_thieu_lam_kho_tue",
      "nameKey": "npc.thieu_lam_kho_tue.name",
      "role": "sect_elder",
      "position": {
        "x": 2185,
        "y": 1184
      },
      "interactRadiusPx": 110,
      "sectId": "thieu_lam",
      "dialogKey": "npc.thieu_lam_kho_tue.dialog",
      "requiredSectId": "thieu_lam"
    },
    {
      "npcId": "npc_thieu_lam_tao_dia_tang",
      "nameKey": "npc.thieu_lam_tao_dia_tang.name",
      "role": "sect_elder",
      "position": {
        "x": 2944,
        "y": 1227
      },
      "interactRadiusPx": 110,
      "sectId": "thieu_lam",
      "dialogKey": "npc.thieu_lam_tao_dia_tang.dialog",
      "requiredSectId": "thieu_lam"
    },
    {
      "npcId": "npc_thieu_lam_huyen_tich",
      "nameKey": "npc.thieu_lam_huyen_tich.name",
      "role": "sect_elder",
      "position": {
        "x": 3542,
        "y": 1184
      },
      "interactRadiusPx": 110,
      "sectId": "thieu_lam",
      "dialogKey": "npc.thieu_lam_huyen_tich.dialog"
    }
  ],
}

export const THIEU_LAM_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: THIEU_LAM_ZONE_ID,
  ...adaptedThieuLamBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
