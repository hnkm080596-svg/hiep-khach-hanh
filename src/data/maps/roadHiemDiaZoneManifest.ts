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
  pxPerMeter: 38.9157,
  safeSpawn: adaptedRoadHiemDiaBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'convoy_road',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_road_hiem_dia_to_lac_duong',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 164,
      y: 1613,
      radius: 96,
      label: 'portals.road_hiem_dia_to_lac_duong',
      targetZoneId: 'town_lac_duong',
      targetSpawn: { x: 4373, y: 1238 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_hiem_dia_to_dao_hoa',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 2569,
      y: 1888,
      radius: 96,
      label: 'portals.road_hiem_dia_to_dao_hoa',
      targetZoneId: 'sect_dao_hoa_dao',
      targetSpawn: { x: 928, y: 1763 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_road_hiem_dia_to_hac_thuy',
      zoneId: ROAD_HIEM_DIA_ZONE_ID,
      x: 4670,
      y: 1454,
      radius: 96,
      label: 'portals.road_hiem_dia_to_hac_thuy',
      targetZoneId: 'town_hac_thuy',
      targetSpawn: { x: 200, y: 1248 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_road_hiem_dia_tay_nam',
      label: 'relay.stations.road_hiem_dia_tay_nam',
      position: { x: 1308, y: 1671 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_road_hiem_dia_garrison_warden',
      nameKey: 'npc.road_hiem_dia_garrison_warden.name',
      role: 'magistrate',
      position: { x: 1495, y: 1671 },
      interactRadiusPx: 110,
      dialogKey: 'npc.road_hiem_dia_garrison_warden.dialog',
    },
    {
      npcId: 'npc_road_hiem_dia_convoy_scout',
      nameKey: 'npc.road_hiem_dia_convoy_scout.name',
      role: 'beggar_intel',
      position: { x: 538, y: 1671 },
      interactRadiusPx: 110,
      dialogKey: 'npc.road_hiem_dia_convoy_scout.dialog',
    },
    {
      npcId: 'npc_road_hiem_dia_hermit_apothecary',
      nameKey: 'npc.road_hiem_dia_hermit_apothecary.name',
      role: 'profession_master',
      position: { x: 1775, y: 1121 },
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
