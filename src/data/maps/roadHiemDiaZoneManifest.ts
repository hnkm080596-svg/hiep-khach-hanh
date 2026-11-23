// Static Quan Dao Hiem Dia Tay Nam manifest (108x70m -> 4968x1996px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import roadHiemDiaBundle from './road_hiem_dia_tay_nam.bundle.json'

export const ROAD_HIEM_DIA_ZONE_ID = 'road_hiem_dia_tay_nam'

const adaptedRoadHiemDiaBundle = adaptMcsCompiledBundle(roadHiemDiaBundle)

export const ROAD_HIEM_DIA_ZONE_DEF: WorldZoneDef = {
  id: ROAD_HIEM_DIA_ZONE_ID,
  name: 'Quan Dao Hiem Dia Tay Nam',
  subtitle: 'Lac Duong -> Hac Thuy - Tong Su',
  description:
    'Precipitous mountain canyon pass connecting Luoyang Capital, Peach Blossom Island, and Hac Thuy Black-Market Town under PvP convoy rules.',
  isSafeZone: false,
  zoneTierIndex: 2,
  mapCoordinates: { x: 320, y: 390 },
  width: adaptedRoadHiemDiaBundle.zoneWidth,
  height: adaptedRoadHiemDiaBundle.zoneHeight,
  safeSpawn: { x: 897, y: 1055 },
  defaultUnlocked: false,
  regionCategory: 'convoy_road',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_road_hiem_dia_to_lac_duong',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 414,
      y: 1055,
      radius: 96,
      label: 'portals.road_hiem_dia_to_lac_duong',
      targetZoneId: 'town_lac_duong',
      targetSpawn: { x: 4301, y: 1397 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_hiem_dia_to_dao_hoa',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 2484,
      y: 1782,
      radius: 96,
      label: 'portals.road_hiem_dia_to_dao_hoa',
      targetZoneId: 'sect_dao_hoa_dao',
      targetSpawn: { x: 2208, y: 1925 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_hiem_dia_to_hac_thuy',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 4554,
      y: 1055,
      radius: 96,
      label: 'portals.road_hiem_dia_to_hac_thuy',
      targetZoneId: 'town_hac_thuy',
      targetSpawn: { x: 469, y: 1098 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_road_hiem_dia_tay_nam',
      label: 'relay.stations.road_hiem_dia_tay_nam',
      position: { x: 1104, y: 1055 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_road_hiem_dia_garrison_warden',
      nameKey: 'npc.road_hiem_dia_garrison_warden.name',
      role: 'magistrate',
      position: { x: 989, y: 913 },
      interactRadiusPx: 110,
      dialogKey: 'npc.road_hiem_dia_garrison_warden.dialog',
    },
    {
      npcId: 'npc_road_hiem_dia_convoy_scout',
      nameKey: 'npc.road_hiem_dia_convoy_scout.name',
      role: 'beggar_intel',
      position: { x: 1173, y: 1212 },
      interactRadiusPx: 110,
      dialogKey: 'npc.road_hiem_dia_convoy_scout.dialog',
    },
    {
      npcId: 'npc_road_hiem_dia_hermit_apothecary',
      nameKey: 'npc.road_hiem_dia_hermit_apothecary.name',
      role: 'profession_master',
      position: { x: 2139, y: 1312 },
      interactRadiusPx: 100,
      professionElement: 'wood',
      dialogKey: 'npc.road_hiem_dia_hermit_apothecary.dialog',
    },
  ],
}

export const ROAD_HIEM_DIA_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: ROAD_HIEM_DIA_ZONE_ID,
  ...adaptedRoadHiemDiaBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
