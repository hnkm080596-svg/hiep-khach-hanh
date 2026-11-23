// Static Lac Duong Capital manifest (104x80m -> 4784x2282px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import lacDuongBundle from './town_lac_duong.bundle.json'

export const LAC_DUONG_TOWN_ID = 'town_lac_duong'

const adaptedLacDuongBundle = adaptMcsCompiledBundle(lacDuongBundle)

export const LAC_DUONG_TOWN_DEF: WorldZoneDef = {
  id: LAC_DUONG_TOWN_ID,
  name: 'Lac Duong Thanh',
  subtitle: 'Trung Nguyen Kinh Do - Tong Su',
  description:
    'Grand Central Plains three-tier commercial capital housing Yamen Bounty Hall, Consignment Plaza, and Five Element masters.',
  isSafeZone: true,
  zoneTierIndex: 2,
  mapCoordinates: { x: 360, y: 160 },
  width: adaptedLacDuongBundle.zoneWidth,
  height: adaptedLacDuongBundle.zoneHeight,
  safeSpawn: { x: 2392, y: 1412 },
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_lac_duong_to_road_so_cap',
      zoneId: LAC_DUONG_TOWN_ID,
      x: 483,
      y: 1397,
      radius: 96,
      label: 'portals.lac_duong_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 4393, y: 1027 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_lac_duong_to_road_hiem_dia',
      zoneId: LAC_DUONG_TOWN_ID,
      x: 4301,
      y: 1397,
      radius: 96,
      label: 'portals.lac_duong_to_road_hiem_dia',
      targetZoneId: 'road_hiem_dia_tay_nam',
      targetSpawn: { x: 414, y: 1055 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_lac_duong',
      label: 'relay.stations.town_lac_duong',
      position: { x: 2645, y: 1412 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_lac_duong_magistrate',
      nameKey: 'npc.lac_duong_magistrate.name',
      role: 'magistrate',
      position: { x: 2392, y: 559 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_magistrate.dialog',
    },
    {
      npcId: 'npc_lac_duong_merchant',
      nameKey: 'npc.lac_duong_merchant.name',
      role: 'merchant',
      position: { x: 1196, y: 1868 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_merchant.dialog',
    },
    {
      npcId: 'npc_lac_duong_breakthrough_gate',
      nameKey: 'npc.lac_duong_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 2392, y: 813 },
      interactRadiusPx: 120,
      dialogKey: 'npc.lac_duong_breakthrough_gate.dialog',
    },
    {
      npcId: 'npc_lac_duong_beggar_intel',
      nameKey: 'npc.lac_duong_beggar_intel.name',
      role: 'beggar_intel',
      position: { x: 1794, y: 1412 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_beggar_intel.dialog',
    },
    {
      npcId: 'npc_lac_duong_escort',
      nameKey: 'npc.lac_duong_escort.name',
      role: 'profession_master',
      position: { x: 3588, y: 1868 },
      interactRadiusPx: 110,
      professionElement: 'earth',
      dialogKey: 'npc.lac_duong_escort.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_metal',
      nameKey: 'npc.master_metal.name',
      role: 'profession_master',
      position: { x: 1518, y: 955 },
      interactRadiusPx: 100,
      professionElement: 'metal',
      dialogKey: 'npc.master_metal.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_wood',
      nameKey: 'npc.master_wood.name',
      role: 'profession_master',
      position: { x: 1978, y: 955 },
      interactRadiusPx: 100,
      professionElement: 'wood',
      dialogKey: 'npc.master_wood.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_water',
      nameKey: 'npc.master_water.name',
      role: 'profession_master',
      position: { x: 2392, y: 955 },
      interactRadiusPx: 100,
      professionElement: 'water',
      dialogKey: 'npc.master_water.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_fire',
      nameKey: 'npc.master_fire.name',
      role: 'profession_master',
      position: { x: 2806, y: 955 },
      interactRadiusPx: 100,
      professionElement: 'fire',
      dialogKey: 'npc.master_fire.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_earth',
      nameKey: 'npc.master_earth.name',
      role: 'profession_master',
      position: { x: 3266, y: 955 },
      interactRadiusPx: 100,
      professionElement: 'earth',
      dialogKey: 'npc.master_earth.dialog',
    },
  ],
}

export const LAC_DUONG_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: LAC_DUONG_TOWN_ID,
  ...adaptedLacDuongBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
