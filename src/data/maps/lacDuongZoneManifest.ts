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
  pxPerMeter: 46,
  safeSpawn: adaptedLacDuongBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_lac_duong_to_road_so_cap',
      zoneId: LAC_DUONG_TOWN_ID,
      x: 263,
      y: 1009,
      radius: 96,
      label: 'portals.lac_duong_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 3182, y: 1035 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_lac_duong_to_road_hiem_dia',
      zoneId: LAC_DUONG_TOWN_ID,
      x: 4376,
      y: 1282,
      radius: 96,
      label: 'portals.lac_duong_to_road_hiem_dia',
      targetZoneId: 'road_hiem_dia_tay_nam',
      targetSpawn: { x: 208, y: 1613 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_lac_duong',
      label: 'relay.stations.town_lac_duong',
      position: { x: 4250, y: 960 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_lac_duong_magistrate',
      nameKey: 'npc.lac_duong_magistrate.name',
      role: 'magistrate',
      position: { x: 4514, y: 786 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_magistrate.dialog',
    },
    {
      npcId: 'npc_lac_duong_merchant',
      nameKey: 'npc.lac_duong_merchant.name',
      role: 'merchant',
      position: { x: 3906, y: 1009 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_merchant.dialog',
    },
    {
      npcId: 'npc_lac_duong_breakthrough_gate',
      nameKey: 'npc.lac_duong_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 4182, y: 838 },
      interactRadiusPx: 120,
      dialogKey: 'npc.lac_duong_breakthrough_gate.dialog',
    },
    {
      npcId: 'npc_lac_duong_beggar_intel',
      nameKey: 'npc.lac_duong_beggar_intel.name',
      role: 'beggar_intel',
      position: { x: 3354, y: 752 },
      interactRadiusPx: 110,
      dialogKey: 'npc.lac_duong_beggar_intel.dialog',
    },
    {
      npcId: 'npc_lac_duong_escort',
      nameKey: 'npc.lac_duong_escort.name',
      role: 'profession_master',
      position: { x: 3465, y: 957 },
      interactRadiusPx: 110,
      professionElement: 'earth',
      dialogKey: 'npc.lac_duong_escort.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_metal',
      nameKey: 'npc.master_metal.name',
      role: 'profession_master',
      position: { x: 3879, y: 1608 },
      interactRadiusPx: 100,
      professionElement: 'metal',
      dialogKey: 'npc.master_metal.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_wood',
      nameKey: 'npc.master_wood.name',
      role: 'profession_master',
      position: { x: 4403, y: 1608 },
      interactRadiusPx: 100,
      professionElement: 'wood',
      dialogKey: 'npc.master_wood.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_water',
      nameKey: 'npc.master_water.name',
      role: 'profession_master',
      position: { x: 3106, y: 957 },
      interactRadiusPx: 100,
      professionElement: 'water',
      dialogKey: 'npc.master_water.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_fire',
      nameKey: 'npc.master_fire.name',
      role: 'profession_master',
      position: { x: 3327, y: 1402 },
      interactRadiusPx: 100,
      professionElement: 'fire',
      dialogKey: 'npc.master_fire.dialog',
    },
    {
      npcId: 'npc_lac_duong_master_earth',
      nameKey: 'npc.master_earth.name',
      role: 'profession_master',
      position: { x: 3051, y: 1334 },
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
