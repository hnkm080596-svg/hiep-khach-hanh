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
  pxPerMeter: 46,
  safeSpawn: adaptedRoadBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'convoy_road',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_road_to_gia_hung',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2141,
      y: 1166,
      radius: 96,
      label: 'portals.road_to_gia_hung',
      targetZoneId: 'town_gia_hung',
      targetSpawn: { x: 4291, y: 1212 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_thieu_lam',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2900,
      y: 953,
      radius: 96,
      label: 'portals.road_so_cap_to_thieu_lam',
      targetZoneId: 'sect_tung_son_thieu_lam',
      targetSpawn: { x: 2171, y: 1941 },
      arrowDirection: 'north',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_vo_dang',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2578,
      y: 824,
      radius: 96,
      label: 'portals.road_so_cap_to_vo_dang',
      targetZoneId: 'sect_vo_dang',
      targetSpawn: { x: 2435, y: 1823 },
      arrowDirection: 'north',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_cai_bang',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 2647,
      y: 1594,
      radius: 96,
      label: 'portals.road_so_cap_to_cai_bang',
      targetZoneId: 'sect_cai_bang',
      targetSpawn: { x: 2195, y: 1898 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_to_lac_duong',
      zoneId: ROAD_SO_CAP_ZONE_ID,
      x: 3199,
      y: 995,
      radius: 96,
      label: 'portals.road_to_lac_duong',
      targetZoneId: 'town_lac_duong',
      targetSpawn: { x: 307, y: 1008 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_road_so_cap',
      label: 'relay.stations.road_so_cap',
      position: { x: 3176, y: 1723 },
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
