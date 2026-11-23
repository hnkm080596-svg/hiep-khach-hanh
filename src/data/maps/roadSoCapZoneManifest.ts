// Static Quan Dao So Cap (104x68m -> 4784x1939px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import roadBundle from './road_so_cap_giang_nam.bundle.json'

export const ROAD_SO_CAP_ZONE_ID = 'road_so_cap_giang_nam'

const adaptedRoadBundle = adaptMcsCompiledBundle(roadBundle)

export const ROAD_SO_CAP_ZONE_DEF: WorldZoneDef = {
  id: ROAD_SO_CAP_ZONE_ID,
  name: 'Quan Dao So Cap',
  subtitle: 'Giang Nam -> Trung Nguyen - Tien Thien',
  description:
    'Novice 0-PvP valley highway linking Gia Hung Town, Songshan Shaolin, Wudang Peak, Beggar Sect Camp, and Luoyang Capital.',
  isSafeZone: false,
  zoneTierIndex: 1,
  mapCoordinates: { x: 240, y: 210 },
  width: adaptedRoadBundle.zoneWidth,
  height: adaptedRoadBundle.zoneHeight,
  safeSpawn: { x: 920, y: 1027 },
  defaultUnlocked: false,
  regionCategory: 'convoy_road',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_road_to_gia_hung',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 391,
      y: 1027,
      radius: 96,
      label: 'portals.road_to_gia_hung',
      targetZoneId: 'town_gia_hung',
      targetSpawn: { x: 3947, y: 1098 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_thieu_lam',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 1058,
      y: 299,
      radius: 96,
      label: 'portals.road_so_cap_to_thieu_lam',
      targetZoneId: 'sect_tung_son_thieu_lam',
      targetSpawn: { x: 2300, y: 1954 },
      arrowDirection: 'north',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_vo_dang',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2346,
      y: 271,
      radius: 96,
      label: 'portals.road_so_cap_to_vo_dang',
      targetZoneId: 'sect_vo_dang',
      targetSpawn: { x: 2392, y: 2068 },
      arrowDirection: 'north',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_cai_bang',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2208,
      y: 1754,
      radius: 96,
      label: 'portals.road_so_cap_to_cai_bang',
      targetZoneId: 'sect_cai_bang',
      targetSpawn: { x: 2162, y: 1877 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_lac_duong',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 4393,
      y: 1027,
      radius: 96,
      label: 'portals.road_to_lac_duong',
      targetZoneId: 'town_lac_duong',
      targetSpawn: { x: 483, y: 1397 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_road_so_cap',
      label: 'relay.stations.road_so_cap',
      position: { x: 1196, y: 1027 },
    },
  ],
  npcPlacements: [],
}

export const ROAD_SO_CAP_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: ROAD_SO_CAP_ZONE_ID,
  ...adaptedRoadBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
