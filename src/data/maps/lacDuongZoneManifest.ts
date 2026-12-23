// Static Lac Duong Capital manifest (104x80m -> 4784x2282px @ 46.0x28.52 px/m).

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './town_lac_duong.bundle.json'

export const LAC_DUONG_TOWN_ID = 'town_lac_duong'

const adaptedLacDuongBundle = adaptMcsCompiledBundle(compiledBundle)

export const LAC_DUONG_TOWN_DEF: WorldZoneDef = {
  id: LAC_DUONG_TOWN_ID,
  name: 'Trung Chau Thanh',
  subtitle: 'Trung Nguyen Kinh Do - Tong Su',
  description: 'Grand Song-Ming Central Plains imperial capital featuring glazed Yamen Terrace, twin Paifang arches, open Relay Plaza, and Five-Element Canal Craft Quarter.',
  isSafeZone: true,
  zoneTierIndex: 2,
  mapCoordinates: { x: 360, y: 160 },
  width: adaptedLacDuongBundle.zoneWidth,
  height: adaptedLacDuongBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedLacDuongBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_lac_duong_to_road_so_cap",
      "zoneId": "town_lac_duong",
      "x": 391,
      "y": 1198,
      "radius": 96,
      "label": "portals.lac_duong_to_road_so_cap",
      "targetZoneId": "road_so_cap_giang_nam",
      "targetSpawn": {
        "x": 4209,
        "y": 1083
      },
      "arrowDirection": "west",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_lac_duong_to_road_hiem_dia",
      "zoneId": "town_lac_duong",
      "x": 4393,
      "y": 1198,
      "radius": 96,
      "label": "portals.lac_duong_to_road_hiem_dia",
      "targetZoneId": "road_hiem_dia_tay_nam",
      "targetSpawn": {
        "x": 208,
        "y": 1613
      },
      "arrowDirection": "east",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [
    {
      "id": "relay_town_lac_duong",
      "label": "relay.stations.town_lac_duong",
      "position": {
        "x": 3979,
        "y": 1278
      }
    }
  ],
  npcPlacements: [
    {
      "npcId": "npc_lac_duong_magistrate",
      "nameKey": "npc.lac_duong_magistrate.name",
      "role": "magistrate",
      "position": {
        "x": 2392,
        "y": 644
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.lac_duong_magistrate.dialog"
    },
    {
      "npcId": "npc_lac_duong_merchant",
      "nameKey": "npc.lac_duong_merchant.name",
      "role": "merchant",
      "position": {
        "x": 805,
        "y": 1078
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.lac_duong_merchant.dialog"
    },
    {
      "npcId": "npc_lac_duong_breakthrough_gate",
      "nameKey": "npc.lac_duong_breakthrough_gate.name",
      "role": "breakthrough_gate",
      "position": {
        "x": 1334,
        "y": 644
      },
      "interactRadiusPx": 120,
      "dialogKey": "npc.lac_duong_breakthrough_gate.dialog"
    },
    {
      "npcId": "npc_lac_duong_beggar_intel",
      "nameKey": "npc.lac_duong_beggar_intel.name",
      "role": "beggar_intel",
      "position": {
        "x": 3473,
        "y": 644
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.lac_duong_beggar_intel.dialog"
    },
    {
      "npcId": "npc_lac_duong_escort",
      "nameKey": "npc.lac_duong_escort.name",
      "role": "profession_master",
      "position": {
        "x": 3979,
        "y": 1078
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.lac_duong_escort.dialog",
      "professionElement": "earth"
    },
    {
      "npcId": "npc_lac_duong_master_metal",
      "nameKey": "npc.master_metal.name",
      "role": "profession_master",
      "position": {
        "x": 920,
        "y": 1922
      },
      "interactRadiusPx": 100,
      "dialogKey": "npc.master_metal.dialog",
      "professionElement": "metal"
    },
    {
      "npcId": "npc_lac_duong_master_wood",
      "nameKey": "npc.master_wood.name",
      "role": "profession_master",
      "position": {
        "x": 1656,
        "y": 1928
      },
      "interactRadiusPx": 100,
      "dialogKey": "npc.master_wood.dialog",
      "professionElement": "wood"
    },
    {
      "npcId": "npc_lac_duong_master_water",
      "nameKey": "npc.master_water.name",
      "role": "profession_master",
      "position": {
        "x": 2392,
        "y": 1934
      },
      "interactRadiusPx": 100,
      "dialogKey": "npc.master_water.dialog",
      "professionElement": "water"
    },
    {
      "npcId": "npc_lac_duong_master_fire",
      "nameKey": "npc.master_fire.name",
      "role": "profession_master",
      "position": {
        "x": 3128,
        "y": 1928
      },
      "interactRadiusPx": 100,
      "dialogKey": "npc.master_fire.dialog",
      "professionElement": "fire"
    },
    {
      "npcId": "npc_lac_duong_ma_phu",
      "nameKey": "npc.dialogue.profiles.mount_merchant.name",
      "role": "merchant",
      "position": {
        "x": 4065,
        "y": 1245
      },
      "interactRadiusPx": 110,
      "dialogKey": "npc.dialogue.profiles.mount_merchant.nodes.root"
    }
  ],
}

export const LAC_DUONG_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: LAC_DUONG_TOWN_ID,
  ...adaptedLacDuongBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
