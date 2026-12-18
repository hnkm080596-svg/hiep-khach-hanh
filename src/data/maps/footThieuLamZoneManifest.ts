// Static Chan Nui Thieu Lam mountain-foot manifest (68x58m -> 3128x1654px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './foot_thieu_lam.bundle.json'
import { FOOT_THIEU_LAM_ZONE_ID } from './zoneIds'

export { FOOT_THIEU_LAM_ZONE_ID }

const adaptedFootThieuLamBundle = adaptMcsCompiledBundle(compiledBundle)

export const FOOT_THIEU_LAM_ZONE_DEF: WorldZoneDef = {
  id: FOOT_THIEU_LAM_ZONE_ID,
  name: 'Tung Duong Son Lo',
  subtitle: 'Tung Son Son Mon - Dich Tram',
  description: 'Songshan terraced foothills with ochre V-notch crags, Co Long stone archway, carved stone stairs ascending to Shaolin, compact Relay Post, and four fortified bandit camps.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 245, y: 165 },
  width: adaptedFootThieuLamBundle.zoneWidth,
  height: adaptedFootThieuLamBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedFootThieuLamBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'wilderness',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_foot_thieu_lam_to_road_so_cap",
      "zoneId": "foot_thieu_lam",
      "x": 1564,
      "y": 1540,
      "radius": 96,
      "label": "portals.foot_thieu_lam_to_road_so_cap",
      "targetZoneId": "road_so_cap_giang_nam",
      "targetSpawn": {
        "x": 3220,
        "y": 390
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    },
    {
      "id": "portal_foot_thieu_lam_to_thieu_lam",
      "zoneId": "foot_thieu_lam",
      "x": 1564,
      "y": 114,
      "radius": 84,
      "label": "portals.foot_thieu_lam_to_thieu_lam",
      "targetZoneId": "sect_tung_son_thieu_lam",
      "targetSpawn": {
        "x": 2576,
        "y": 2168
      },
      "arrowDirection": "north",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [
    {
      "id": "relay_tung_son_thieu_lam",
      "label": "relay.stations.tung_son_thieu_lam",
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

export const FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: FOOT_THIEU_LAM_ZONE_ID,
  ...adaptedFootThieuLamBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
