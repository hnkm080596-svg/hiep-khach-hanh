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
  pxPerMeter: 21.4701,
  safeSpawn: adaptedThieuLamBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_thieu_lam_to_road_so_cap',
      zoneId: THIEU_LAM_ZONE_ID,
      x: 2215,
      y: 1941,
      radius: 96,
      label: 'portals.thieu_lam_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 2903, y: 997 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_tung_son_thieu_lam',
      label: 'relay.stations.tung_son_thieu_lam',
      position: { x: 2103, y: 1961 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_thieu_lam_huyen_tu',
      nameKey: 'npc.thieu_lam_huyen_tu.name',
      role: 'sect_envoy',
      position: { x: 1926, y: 1795 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_tu.dialog',
    },
    {
      npcId: 'npc_thieu_lam_huyen_kho',
      nameKey: 'npc.thieu_lam_huyen_kho.name',
      role: 'sect_elder',
      position: { x: 1732, y: 1871 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      requiredSectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_kho.dialog',
    },
    {
      npcId: 'npc_thieu_lam_kho_tue',
      nameKey: 'npc.thieu_lam_kho_tue.name',
      role: 'sect_elder',
      position: { x: 1893, y: 1991 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      requiredSectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_kho_tue.dialog',
    },
    {
      npcId: 'npc_thieu_lam_huyen_tich',
      nameKey: 'npc.thieu_lam_huyen_tich.name',
      role: 'sect_elder',
      position: { x: 2457, y: 1871 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_huyen_tich.dialog',
    },
    {
      npcId: 'npc_thieu_lam_tao_dia_tang',
      nameKey: 'npc.thieu_lam_tao_dia_tang.name',
      role: 'sect_elder',
      position: { x: 2360, y: 1951 },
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
