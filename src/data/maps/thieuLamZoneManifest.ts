// Static Songshan Shaolin Temple manifest (100x76m -> 4600x2168px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import thieuLamBundle from './sect_tung_son_thieu_lam.bundle.json'

export const THIEU_LAM_ZONE_ID = 'sect_tung_son_thieu_lam'

const adaptedThieuLamBundle = adaptMcsCompiledBundle(thieuLamBundle)

export const THIEU_LAM_ZONE_DEF: WorldZoneDef = {
  id: THIEU_LAM_ZONE_ID,
  name: 'Chua Thieu Lam Tu',
  subtitle: 'Tung Son - Hanh Kim Chinh Dao',
  description:
    'Songshan three-tier orthodox Metal-element monastery featuring Mountain Gate terrace, Arhat Hall, Dharma Hall, and Scripture Pavilion.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 260, y: 120 },
  width: adaptedThieuLamBundle.zoneWidth,
  height: adaptedThieuLamBundle.zoneHeight,
  safeSpawn: { x: 2300, y: 1141 },
  defaultUnlocked: false,
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_thieu_lam_to_road_so_cap',
      zoneId: THIEU_LAM_ZONE_ID,
      x: 2300,
      y: 1954,
      radius: 96,
      label: 'portals.thieu_lam_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 1058, y: 299 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_tung_son_thieu_lam',
      label: 'relay.stations.tung_son_thieu_lam',
      position: { x: 2539, y: 1754 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_thieu_lam_huyen_tu',
      nameKey: 'npc.thieu_lam_huyen_tu.name',
      role: 'sect_envoy',
      position: { x: 2300, y: 650 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_tu.dialog',
    },
    {
      npcId: 'npc_thieu_lam_huyen_kho',
      nameKey: 'npc.thieu_lam_huyen_kho.name',
      role: 'sect_elder',
      position: { x: 1978, y: 1041 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      requiredSectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_kho.dialog',
    },
    {
      npcId: 'npc_thieu_lam_kho_tue',
      nameKey: 'npc.thieu_lam_kho_tue.name',
      role: 'sect_elder',
      position: { x: 2622, y: 1041 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      requiredSectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_kho_tue.dialog',
    },
    {
      npcId: 'npc_thieu_lam_huyen_tich',
      nameKey: 'npc.thieu_lam_huyen_tich.name',
      role: 'sect_elder',
      position: { x: 1495, y: 1041 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_tich.dialog',
    },
    {
      npcId: 'npc_thieu_lam_tao_dia_tang',
      nameKey: 'npc.thieu_lam_tao_dia_tang.name',
      role: 'sect_elder',
      position: { x: 3105, y: 1041 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      requiredSectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_tao_dia_tang.dialog',
    },
  ],
}

export const THIEU_LAM_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: THIEU_LAM_ZONE_ID,
  ...adaptedThieuLamBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
