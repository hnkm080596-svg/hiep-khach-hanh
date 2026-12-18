// Static Chan Nui Vo Dang mountain-foot manifest (68x58m -> 3128x1654px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './foot_vo_dang.bundle.json'
import { FOOT_VO_DANG_ZONE_ID } from './zoneIds'

export { FOOT_VO_DANG_ZONE_ID }

const adaptedFootVoDangBundle = adaptMcsCompiledBundle(compiledBundle)

export const FOOT_VO_DANG_ZONE_DEF: WorldZoneDef = {
  id: FOOT_VO_DANG_ZONE_ID,
  name: 'Huyen Nhac Son Lo',
  subtitle: 'Huyen Nhac Son Lo - Dich Tram',
  description: 'Wudang terraced karst foothills with crystal SW mountain stream spanned by Co Long stone bridge, carved staircase to the Taoist peaks, compact Relay Post, and four bandit camps.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 405, y: 145 },
  width: adaptedFootVoDangBundle.zoneWidth,
  height: adaptedFootVoDangBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedFootVoDangBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'wilderness',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_foot_vo_dang_to_road_so_cap",
      "zoneId": "foot_vo_dang",
      "x": 1564,
      "y": 1540,
      "radius": 96,
      "label": "portals.foot_vo_dang_to_road_so_cap",
      "targetZoneId": "road_so_cap_giang_nam",
      "targetSpawn": {
        "x": 1380,
        "y": 390
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_foot_vo_dang_to_vo_dang",
      "zoneId": "foot_vo_dang",
      "x": 1564,
      "y": 114,
      "radius": 84,
      "label": "portals.foot_vo_dang_to_vo_dang",
      "targetZoneId": "sect_vo_dang",
      "targetSpawn": {
        "x": 2714,
        "y": 2367
      },
      "arrowDirection": "north",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [
    {
      "id": "relay_vo_dang_tu_tieu",
      "label": "relay.stations.vo_dang_tu_tieu",
      "position": {
        "x": 2015,
        "y": 844
      }
    }
  ],
  npcPlacements: [
    {
      "npcId": "npc_tram_dich",
      "role": "relay_station",
      "nameKey": "npc.tram_dich.name",
      "dialogKey": "npc.tram_dich.dialog",
      "position": {
        "x": 1932,
        "y": 856
      },
      "interactRadiusPx": 110
    }
  ],
}

export const FOOT_VO_DANG_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: FOOT_VO_DANG_ZONE_ID,
  ...adaptedFootVoDangBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
