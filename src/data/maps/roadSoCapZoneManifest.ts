// Static Quan Dao So Cap manifest (104x68m -> 4784x1939px @ 46.0x28.52 px/m).

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './road_so_cap_giang_nam.bundle.json'
import { ROAD_SO_CAP_ZONE_ID } from './zoneIds'

export { ROAD_SO_CAP_ZONE_ID }

const adaptedRoadBundle = adaptMcsCompiledBundle(compiledBundle)

export const ROAD_SO_CAP_ZONE_DEF: WorldZoneDef = {
  id: ROAD_SO_CAP_ZONE_ID,
  name: 'Truong Dinh Quan Dao',
  subtitle: 'Giang Nam -> Trung Nguyen - Tien Thien',
  description: 'Novice 0-PvP imperial valley highway with jade river stone bridge, roadside tea crossroads, Dich Tram, and 5 Co Long ambush camps.',
  isSafeZone: false,
  zoneTierIndex: 1,
  mapCoordinates: { x: 240, y: 210 },
  width: adaptedRoadBundle.zoneWidth,
  height: adaptedRoadBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedRoadBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'convoy_road',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_road_to_gia_hung",
      "zoneId": "road_so_cap_giang_nam",
      "x": 414,
      "y": 1083,
      "radius": 96,
      "label": "portals.road_to_gia_hung",
      "targetZoneId": "town_gia_hung",
      "targetSpawn": {
        "x": 4291,
        "y": 1212
      },
      "arrowDirection": "west",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_road_to_vo_dang",
      "zoneId": "road_so_cap_giang_nam",
      "x": 1380,
      "y": 270,
      "radius": 96,
      "label": "portals.road_so_cap_to_vo_dang",
      "targetZoneId": "foot_vo_dang",
      "targetSpawn": {
        "x": 1564,
        "y": 1426
      },
      "arrowDirection": "north",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_road_to_thieu_lam",
      "zoneId": "road_so_cap_giang_nam",
      "x": 3220,
      "y": 270,
      "radius": 96,
      "label": "portals.road_so_cap_to_thieu_lam",
      "targetZoneId": "foot_thieu_lam",
      "targetSpawn": {
        "x": 1564,
        "y": 1426
      },
      "arrowDirection": "north",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_road_to_cai_bang",
      "zoneId": "road_so_cap_giang_nam",
      "x": 1932,
      "y": 1668,
      "radius": 96,
      "label": "portals.road_so_cap_to_cai_bang",
      "targetZoneId": "sect_cai_bang",
      "targetSpawn": {
        "x": 2195,
        "y": 1898
      },
      "arrowDirection": "south",
      "requiredStoryFlag": "wave2_sect_cai_bang_open",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_road_to_lac_duong",
      "zoneId": "road_so_cap_giang_nam",
      "x": 4370,
      "y": 1083,
      "radius": 96,
      "label": "portals.road_to_lac_duong",
      "targetZoneId": "town_lac_duong",
      "targetSpawn": {
        "x": 598,
        "y": 1198
      },
      "arrowDirection": "east",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [
    {
      "id": "relay_road_so_cap",
      "label": "relay.stations.road_so_cap",
      "position": {
        "x": 3427,
        "y": 1354
      }
    }
  ],
  npcPlacements: [],
}

export const ROAD_SO_CAP_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: ROAD_SO_CAP_ZONE_ID,
  ...adaptedRoadBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
