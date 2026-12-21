// Static Dao Hoa Dao manifest (96x76m -> 4416x2168px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import daoHoaBundle from './sect_dao_hoa_dao.bundle.json'
import { DAO_HOA_ZONE_ID } from './zoneIds'

export { DAO_HOA_ZONE_ID }

const adaptedDaoHoaBundle = adaptMcsCompiledBundle(daoHoaBundle)

export const DAO_HOA_ZONE_DEF: WorldZoneDef = {
  id: DAO_HOA_ZONE_ID,
  name: 'Dao Hoa Dao',
  subtitle: 'Tich Thuy Am - Hanh Thuy Trung Lap',
  description:
    'East Sea three-tier peach-blossom island sanctuary of Dong Ta Hoang Duoc Su featuring Jade Flute Pavilion and Hundred Arts Hall.',
  isSafeZone: true,
  zoneTierIndex: 2,
  mapCoordinates: { x: 180, y: 340 },
  width: adaptedDaoHoaBundle.zoneWidth,
  height: adaptedDaoHoaBundle.zoneHeight,
  pxPerMeter: 40.3656,
  safeSpawn: adaptedDaoHoaBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'wave2_sect_dao_hoa_open',
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_dao_hoa_to_road_hiem_dia',
      zoneId: DAO_HOA_ZONE_ID,
      x: 955,
      y: 1728,
      radius: 96,
      label: 'portals.dao_hoa_to_road_hiem_dia',
      targetZoneId: 'road_hiem_dia_tay_nam',
      targetSpawn: { x: 2526, y: 1880 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_dao_hoa_bich_hai',
      label: 'relay.stations.dao_hoa_bich_hai',
      position: { x: 915, y: 1853 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_dao_hoa_hoang_duoc_su',
      nameKey: 'npc.dao_hoa_hoang_duoc_su.name',
      role: 'sect_envoy',
      position: { x: 633, y: 1966 },
      interactRadiusPx: 110,
      sectId: 'dao_hoa_dao',
      dialogKey: 'npc.dao_hoa_hoang_duoc_su.dialog',
    },
    {
      npcId: 'npc_dao_hoa_hoang_dung',
      nameKey: 'npc.dao_hoa_hoang_dung.name',
      role: 'sect_elder',
      position: { x: 370, y: 2041 },
      interactRadiusPx: 110,
      sectId: 'dao_hoa_dao',
      dialogKey: 'npc.dao_hoa_hoang_dung.dialog',
    },
    {
      npcId: 'npc_dao_hoa_khuc_linh_phong',
      nameKey: 'npc.dao_hoa_khuc_linh_phong.name',
      role: 'sect_elder',
      position: { x: 935, y: 1453 },
      interactRadiusPx: 110,
      sectId: 'dao_hoa_dao',
      requiredSectId: 'dao_hoa_dao',
      dialogKey: 'npc.dao_hoa_khuc_linh_phong.dialog',
    },
    {
      npcId: 'npc_dao_hoa_luc_thua_phong',
      nameKey: 'npc.dao_hoa_luc_thua_phong.name',
      role: 'sect_elder',
      position: { x: 895, y: 1628 },
      interactRadiusPx: 110,
      sectId: 'dao_hoa_dao',
      dialogKey: 'npc.dao_hoa_luc_thua_phong.dialog',
    },
  ],
}

export const DAO_HOA_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: DAO_HOA_ZONE_ID,
  ...adaptedDaoHoaBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
