// Static M3 Gia Hung Town manifest (97x55.5m coastal inverted-T -> 4416x1760px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import townGiaHungBundle from './town_gia_hung.bundle.json'

export const GIA_HUNG_TOWN_ID = 'town_gia_hung'

const adaptedGiaHungBundle = adaptMcsCompiledBundle(townGiaHungBundle)

export const GIA_HUNG_TOWN_DEF: WorldZoneDef = {
  id: GIA_HUNG_TOWN_ID,
  name: 'Thuy Van Tran',
  subtitle: 'Giang Nam Ven Do - Hau Thien',
  description:
    'Compact Watercloud coastal market town focused on Escort logistics, Merchant Guild trade, and scenic waterfront sightseeing.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 120, y: 260 },
  width: adaptedGiaHungBundle.zoneWidth,
  height: adaptedGiaHungBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedGiaHungBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_gia_hung_to_thanh_phong',
      zoneId: GIA_HUNG_TOWN_ID,
      x: 129,
      y: 1230,
      radius: 96,
      label: 'portals.gia_hung_to_thanh_phong',
      targetZoneId: 'zone_starter_courtyard',
      targetSpawn: { x: 2162, y: 1560 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_gia_hung_to_road_so_cap',
      zoneId: GIA_HUNG_TOWN_ID,
      x: 4287,
      y: 1230,
      radius: 96,
      label: 'portals.gia_hung_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 575, y: 1083 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_gia_hung_to_dao_hiep_khach',
      zoneId: GIA_HUNG_TOWN_ID,
      x: 2208,
      y: 1460,
      radius: 104,
      label: 'portals.gia_hung_to_dao_hiep_khach',
      targetZoneId: 'dao_hiep_khach',
      targetSpawn: { x: 2898, y: 2324 },
      arrowDirection: 'south',
      portalVisualStyle: 'boat',
      requiredStoryFlag: 'unlocked_dao_hiep_khach',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_gia_hung',
      label: 'relay.stations.town_gia_hung',
      position: { x: 534, y: 1118 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_gia_hung_merchant',
      nameKey: 'npc.gia_hung_merchant.name',
      role: 'merchant',
      position: { x: 1237, y: 1104 },
      interactRadiusPx: 110,
      dialogKey: 'npc.gia_hung_merchant.dialog',
    },
    {
      npcId: 'npc_gia_hung_ma_phu',
      nameKey: 'npc.dialogue.profiles.mount_merchant.name',
      role: 'merchant',
      position: { x: 575, y: 1064 },
      interactRadiusPx: 110,
      dialogKey: 'npc.dialogue.profiles.mount_merchant.nodes.root',
    },
    {
      npcId: 'npc_tong_tieu_dau',
      nameKey: 'npc.dialogue.profiles.escort_agency.title',
      role: 'profession_master',
      position: { x: 3137, y: 1104 },
      interactRadiusPx: 110,
      professionElement: 'earth',
      dialogKey: 'npc.dialogue.profiles.escort_agency.nodes.root',
    },
    {
      npcId: 'npc_gia_hung_breakthrough_gate',
      nameKey: 'npc.gia_hung_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 2208, y: 748 },
      interactRadiusPx: 120,
      dialogKey: 'npc.gia_hung_breakthrough_gate.dialog',
    },
  ],
}

export const GIA_HUNG_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: GIA_HUNG_TOWN_ID,
  ...adaptedGiaHungBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
