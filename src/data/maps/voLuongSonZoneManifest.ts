// Static Vo Luong Son manifest (126x98m -> 5796x2795px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './vo_luong_son.bundle.json'

export const VO_LUONG_SON_ZONE_ID = 'vo_luong_son'

const adaptedVoLuongSonBundle = adaptMcsCompiledBundle(compiledBundle)

export const VO_LUONG_SON_ZONE_DEF: WorldZoneDef = {
  id: VO_LUONG_SON_ZONE_ID,
  name: 'Vo Luong Son',
  subtitle: 'Kiem Ho - Vo Luong Ngoc Bich',
  description: 'Hidden Yunnan jade-cliff gorge featuring mirror Kiem Ho lake, cascading jade waterfall, ancient pines, Lac Thu waterside altar, and vine-veiled cavern mouth.',
  isSafeZone: true,
  zoneTierIndex: 2,
  mapCoordinates: { x: 260, y: 455 },
  width: adaptedVoLuongSonBundle.zoneWidth,
  height: adaptedVoLuongSonBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedVoLuongSonBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'unlocked_vo_luong_son',
  regionCategory: 'wilderness',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_vo_luong_son_to_road_hiem_dia",
      "zoneId": "vo_luong_son",
      "x": 2898,
      "y": 2553,
      "radius": 96,
      "label": "portals.vo_luong_son_to_road_hiem_dia",
      "targetZoneId": "road_hiem_dia_tay_nam",
      "targetSpawn": {
        "x": 2125,
        "y": 527
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_vo_luong_son_to_dong_phu",
      "zoneId": "vo_luong_son",
      "x": 4002,
      "y": 728,
      "radius": 96,
      "label": "portals.vo_luong_son_to_dong_phu",
      "targetZoneId": "dong_phu_vo_luong_son",
      "targetSpawn": {
        "x": 1932,
        "y": 1939
      },
      "arrowDirection": "north",
      "portalVisualStyle": "pathway",
      "requiredStoryFlag": "ky_ngo_7b_opened_cavern"
    }
  ],
  relayStations: [],
  npcPlacements: [],
}

export const VO_LUONG_SON_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: VO_LUONG_SON_ZONE_ID,
  ...adaptedVoLuongSonBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
