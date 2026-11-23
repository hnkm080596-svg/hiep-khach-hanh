// Static M3 Gia Hung Town manifest (96x76m -> 4416x2168px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import townGiaHungBundle from './town_gia_hung.bundle.json'

export const GIA_HUNG_TOWN_ID = 'town_gia_hung'

const adaptedGiaHungBundle = adaptMcsCompiledBundle(townGiaHungBundle)

export const GIA_HUNG_TOWN_DEF: WorldZoneDef = {
  id: GIA_HUNG_TOWN_ID,
  name: 'Gia Hung Tran',
  subtitle: 'Giang Nam Ven Do - Hau Thien',
  description:
    'Orthodox Jiangnan starter market town housing 5 Wu Xing trade masters, NPC Merchant, Breakthrough Gate, and sect envoys.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 120, y: 260 },
  width: adaptedGiaHungBundle.zoneWidth,
  height: adaptedGiaHungBundle.zoneHeight,
  safeSpawn: { x: 2208, y: 1654 },
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_gia_hung_to_thanh_phong',
      zoneId: GIA_HUNG_TOWN_ID,
      x: 469,
      y: 1098,
      radius: 96,
      label: 'portals.gia_hung_to_thanh_phong',
      targetZoneId: 'zone_starter_courtyard',
      targetSpawn: { x: 1932, y: 1717 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_gia_hung_to_road_so_cap',
      zoneId: GIA_HUNG_TOWN_ID,
      x: 3947,
      y: 1098,
      radius: 96,
      label: 'portals.gia_hung_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 391, y: 1027 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_gia_hung',
      label: 'relay.stations.town_gia_hung',
      position: { x: 2208, y: 1574 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_gia_hung_merchant',
      nameKey: 'npc.gia_hung_merchant.name',
      role: 'merchant',
      position: { x: 1012, y: 1860 },
      interactRadiusPx: 110,
      dialogKey: 'npc.gia_hung_merchant.dialog',
    },
    {
      npcId: 'npc_gia_hung_breakthrough_gate',
      nameKey: 'npc.gia_hung_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 2208, y: 656 },
      interactRadiusPx: 120,
      dialogKey: 'npc.gia_hung_breakthrough_gate.dialog',
    },
    {
      npcId: 'npc_gia_hung_thieu_lam_envoy',
      nameKey: 'npc.thieu_lam_envoy.name',
      role: 'sect_envoy',
      position: { x: 3220, y: 1032 },
      interactRadiusPx: 110,
      sectId: 'thieu_lam',
      dialogKey: 'npc.thieu_lam_envoy.dialog',
    },
    {
      npcId: 'npc_gia_hung_beggar_outpost',
      nameKey: 'npc.gia_hung_beggar_outpost.name',
      role: 'beggar_intel',
      position: { x: 1173, y: 1032 },
      interactRadiusPx: 110,
      dialogKey: 'npc.gia_hung_beggar_outpost.dialog',
    },
    {
      npcId: 'npc_master_metal',
      nameKey: 'npc.master_metal.name',
      role: 'profession_master',
      position: { x: 1380, y: 650 },
      interactRadiusPx: 100,
      professionElement: 'metal',
      dialogKey: 'npc.master_metal.dialog',
    },
    {
      npcId: 'npc_master_wood',
      nameKey: 'npc.master_wood.name',
      role: 'profession_master',
      position: { x: 1863, y: 650 },
      interactRadiusPx: 100,
      professionElement: 'wood',
      dialogKey: 'npc.master_wood.dialog',
    },
    {
      npcId: 'npc_master_water',
      nameKey: 'npc.master_water.name',
      role: 'profession_master',
      position: { x: 2553, y: 650 },
      interactRadiusPx: 100,
      professionElement: 'water',
      dialogKey: 'npc.master_water.dialog',
    },
    {
      npcId: 'npc_master_fire',
      nameKey: 'npc.master_fire.name',
      role: 'profession_master',
      position: { x: 3013, y: 650 },
      interactRadiusPx: 100,
      professionElement: 'fire',
      dialogKey: 'npc.master_fire.dialog',
    },
    {
      npcId: 'npc_master_earth',
      nameKey: 'npc.master_earth.name',
      role: 'profession_master',
      position: { x: 3404, y: 1860 },
      interactRadiusPx: 100,
      professionElement: 'earth',
      dialogKey: 'npc.master_earth.dialog',
    },
  ],
}

export const GIA_HUNG_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: GIA_HUNG_TOWN_ID,
  ...adaptedGiaHungBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
