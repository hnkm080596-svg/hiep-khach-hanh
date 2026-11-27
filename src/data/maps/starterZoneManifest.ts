// Static M1 Thanh Phong Thon zone manifest (3864x1825px) aligned 1:1 to Wutong Village prototype anchors.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type {
  WorldZoneDef,
  WorldZoneGroundManifestDef,
  ZonePortalDef,
} from '@/core/world/WorldMapContract'
import thanhPhongThonBundle from './thanh_phong_thon.bundle.json'

export const STARTER_ZONE_ID = 'zone_starter_courtyard'

const adaptedStarterBundle = adaptMcsCompiledBundle(thanhPhongThonBundle)

export const STARTER_TO_GIA_HUNG_PORTAL: ZonePortalDef = {
  id: 'portal_thanh_phong_to_gia_hung',
  zoneId: STARTER_ZONE_ID,
  x: 1910,
  y: 1594,
  radius: 96,
  label: 'portals.thanh_phong_to_gia_hung',
  targetZoneId: 'town_gia_hung',
  targetSpawn: { x: 211, y: 1201 },
  arrowDirection: 'south',
  portalVisualStyle: 'pathway',
}

export const STARTER_ZONE_DEF: WorldZoneDef = {
  id: STARTER_ZONE_ID,
  name: 'Thanh Phong Thon',
  subtitle: 'Hau Thien Khoi Diem',
  description: 'Three-tier Jiangnan mountain village with terraced roads, stone stairs, inn square, and northeast bandit camp.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 0, y: 0 },
  width: adaptedStarterBundle.zoneWidth,
  height: adaptedStarterBundle.zoneHeight,
  pxPerMeter: 29.099,
  safeSpawn: adaptedStarterBundle.safeSpawn,
  defaultUnlocked: true,
  regionCategory: 'town',
  colliders: [],
  portals: [STARTER_TO_GIA_HUNG_PORTAL],
  relayStations: [
    {
      id: 'relay_thanh_phong_nam_mon',
      label: 'relay.stations.thanh_phong_nam_mon',
      position: { x: 1867, y: 1378 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_truong_thon',
      nameKey: 'npc.thanh_phong_truong_thon.name',
      role: 'magistrate',
      position: { x: 2041, y: 1093 },
      interactRadiusPx: 110,
      dialogKey: 'npc.thanh_phong_truong_thon.dialog',
    },
    {
      npcId: 'npc_vo_su',
      nameKey: 'npc.thanh_phong_vo_su.name',
      role: 'breakthrough_gate',
      position: { x: 1976, y: 972 },
      interactRadiusPx: 110,
      dialogKey: 'npc.thanh_phong_vo_su.dialog',
    },
    {
      npcId: 'npc_duoc_su',
      nameKey: 'npc.thanh_phong_duoc_su.name',
      role: 'profession_master',
      professionElement: 'water',
      position: { x: 2077, y: 1012 },
      interactRadiusPx: 105,
      dialogKey: 'npc.thanh_phong_duoc_su.dialog',
    },
    {
      npcId: 'npc_thuong_nhan',
      nameKey: 'npc.thanh_phong_thuong_nhan.name',
      role: 'merchant',
      position: { x: 1801, y: 863 },
      interactRadiusPx: 105,
      dialogKey: 'npc.thanh_phong_thuong_nhan.dialog',
    },
    {
      npcId: 'npc_thien_co',
      nameKey: 'npc.thanh_phong_thien_co.name',
      role: 'beggar_intel',
      position: { x: 2368, y: 1130 },
      interactRadiusPx: 110,
      dialogKey: 'npc.thanh_phong_thien_co.dialog',
    },
    {
      npcId: 'npc_tieu_nhi',
      nameKey: 'npc.thanh_phong_tieu_nhi.name',
      role: 'merchant',
      position: { x: 2040, y: 1305 },
      interactRadiusPx: 105,
      dialogKey: 'npc.thanh_phong_tieu_nhi.dialog',
    },
  ],
}

export const STARTER_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: STARTER_ZONE_ID,
  ...adaptedStarterBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
