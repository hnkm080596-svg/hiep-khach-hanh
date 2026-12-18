// Static M1 Thanh Phong Thon zone manifest (94x68m -> 4324x1939px @ 46.0x28.52 px/m).

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './thanh_phong_thon.bundle.json'
import { STARTER_ZONE_ID } from './zoneIds'

export { STARTER_ZONE_ID }

const adaptedStarterBundle = adaptMcsCompiledBundle(compiledBundle)

export const STARTER_ZONE_DEF: WorldZoneDef = {
  id: STARTER_ZONE_ID,
  name: 'Thach Khe Thon',
  subtitle: 'Hau Thien Khoi Diem',
  description: 'Rural Jiangnan mountain village with emerald stream, stone bridge, waterwheel, crop beds, and NE Luc Lam bandit ridge.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 0, y: 0 },
  width: adaptedStarterBundle.zoneWidth,
  height: adaptedStarterBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedStarterBundle.safeSpawn,
  defaultUnlocked: true,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_thanh_phong_to_gia_hung",
      "zoneId": "zone_starter_courtyard",
      "x": 2162,
      "y": 1700,
      "radius": 96,
      "label": "portals.thanh_phong_to_gia_hung",
      "targetZoneId": "town_gia_hung",
      "targetSpawn": {
        "x": 211,
        "y": 1201
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [
    {
      "id": "relay_thanh_phong_nam_mon",
      "label": "relay.stations.thanh_phong_nam_mon",
      "position": {
        "x": 2107,
        "y": 1589
      }
    }
  ],
  npcPlacements: [
    {
      "npcId": "npc_truong_thon",
      "nameKey": "npc.thanh_phong_truong_thon.name",
      "role": "magistrate",
      "position": {
        "x": 2185,
        "y": 842
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.thanh_phong_truong_thon.dialog"
    },
    {
      "npcId": "npc_vo_su",
      "nameKey": "npc.thanh_phong_vo_su.name",
      "role": "breakthrough_gate",
      "position": {
        "x": 1725,
        "y": 1329
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.thanh_phong_vo_su.dialog"
    },
    {
      "npcId": "npc_duoc_su",
      "nameKey": "npc.thanh_phong_duoc_su.name",
      "role": "profession_master",
      "position": {
        "x": 2650,
        "y": 956
      },
      "interactRadiusPx": 105,
      "dialogKey": "npc.thanh_phong_duoc_su.dialog",
      "professionElement": "water"
    },
    {
      "npcId": "npc_thuong_nhan",
      "nameKey": "npc.thanh_phong_thuong_nhan.name",
      "role": "merchant",
      "position": {
        "x": 1812,
        "y": 933
      },
      "interactRadiusPx": 105,
      "dialogKey": "npc.thanh_phong_thuong_nhan.dialog"
    },
    {
      "npcId": "npc_thien_co",
      "nameKey": "npc.thanh_phong_thien_co.name",
      "role": "beggar_intel",
      "position": {
        "x": 2861,
        "y": 1013
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.thanh_phong_thien_co.dialog"
    },
    {
      "npcId": "npc_tieu_nhi",
      "nameKey": "npc.thanh_phong_tieu_nhi.name",
      "role": "merchant",
      "position": {
        "x": 2512,
        "y": 1538
      },
      "interactRadiusPx": 105,
      "dialogKey": "npc.thanh_phong_tieu_nhi.dialog"
    }
  ],
}

export const STARTER_TO_GIA_HUNG_PORTAL = STARTER_ZONE_DEF.portals[0]!

export const STARTER_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: STARTER_ZONE_ID,
  ...adaptedStarterBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
