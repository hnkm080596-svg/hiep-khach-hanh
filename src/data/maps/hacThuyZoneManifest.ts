// Static Hac Thuy Bien Tran manifest (96x76m -> 4416x2168px) derived from compiled WS 3D bundle.
// Free-trade border town granting taxPunishExemptForEvilSect: true for red-name / unorthodox players.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import hacThuyBundle from './town_hac_thuy.bundle.json'

export const HAC_THUY_TOWN_ID = 'town_hac_thuy'

const adaptedHacThuyBundle = adaptMcsCompiledBundle(hacThuyBundle)

export const HAC_THUY_TOWN_DEF: WorldZoneDef = {
  id: HAC_THUY_TOWN_ID,
  name: 'O Nham Bien Tran',
  subtitle: 'Bien Cuong Tu Do - Mien Thue Ta Phai',
  description:
    'Lawless Miao frontier black-market haven exempting red-name wanderers and unorthodox sects from orthodox town surcharges.',
  isSafeZone: true,
  zoneTierIndex: 3,
  mapCoordinates: { x: 180, y: 460 },
  width: adaptedHacThuyBundle.zoneWidth,
  height: adaptedHacThuyBundle.zoneHeight,
  pxPerMeter: 33.4719,
  safeSpawn: adaptedHacThuyBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: true,
  colliders: [],
  portals: [
    {
      id: 'portal_hac_thuy_to_road_hiem_dia',
      zoneId: HAC_THUY_TOWN_ID,
      x: 158,
      y: 1235,
      radius: 96,
      label: 'portals.hac_thuy_to_road_hiem_dia',
      targetZoneId: 'road_hiem_dia_tay_nam',
      targetSpawn: { x: 4626, y: 1456 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_hac_thuy_to_ngu_doc',
      zoneId: HAC_THUY_TOWN_ID,
      x: 4329,
      y: 1424,
      radius: 96,
      label: 'portals.hac_thuy_to_ngu_doc',
      targetZoneId: 'sect_ngu_doc',
      targetSpawn: { x: 2182, y: 1954 },
      arrowDirection: 'east',
      requiredStoryFlag: 'wave2_sect_ngu_doc_open',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_hac_thuy',
      label: 'relay.stations.town_hac_thuy',
      position: { x: 509, y: 1715 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_hac_thuy_magistrate',
      nameKey: 'npc.hac_thuy_magistrate.name',
      role: 'magistrate',
      position: { x: 486, y: 1410 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_magistrate.dialog',
    },
    {
      npcId: 'npc_hac_thuy_black_market_merchant',
      nameKey: 'npc.hac_thuy_black_market_merchant.name',
      role: 'merchant',
      position: { x: 931, y: 1293 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_black_market_merchant.dialog',
    },
    {
      npcId: 'npc_hac_thuy_smithy',
      nameKey: 'npc.hac_thuy_smithy.name',
      role: 'profession_master',
      position: { x: 486, y: 1134 },
      interactRadiusPx: 100,
      professionElement: 'metal',
      dialogKey: 'npc.hac_thuy_smithy.dialog',
    },
    {
      npcId: 'npc_hac_thuy_apothecary',
      nameKey: 'npc.hac_thuy_apothecary.name',
      role: 'profession_master',
      position: { x: 1423, y: 1671 },
      interactRadiusPx: 100,
      professionElement: 'water',
      dialogKey: 'npc.hac_thuy_apothecary.dialog',
    },
    {
      npcId: 'npc_hac_thuy_tavern',
      nameKey: 'npc.hac_thuy_tavern.name',
      role: 'profession_master',
      position: { x: 1236, y: 1090 },
      interactRadiusPx: 100,
      professionElement: 'fire',
      dialogKey: 'npc.hac_thuy_tavern.dialog',
    },
    {
      npcId: 'npc_hac_thuy_convoy_master',
      nameKey: 'npc.hac_thuy_convoy_master.name',
      role: 'profession_master',
      position: { x: 1587, y: 1773 },
      interactRadiusPx: 110,
      professionElement: 'earth',
      dialogKey: 'npc.hac_thuy_convoy_master.dialog',
    },
    {
      npcId: 'npc_hac_thuy_innkeeper',
      nameKey: 'npc.hac_thuy_innkeeper.name',
      role: 'merchant',
      position: { x: 252, y: 887 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_innkeeper.dialog',
    },
    {
      npcId: 'npc_hac_thuy_breakthrough_gate',
      nameKey: 'npc.hac_thuy_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 1728, y: 1134 },
      interactRadiusPx: 120,
      dialogKey: 'npc.hac_thuy_breakthrough_gate.dialog',
    },
    {
      npcId: 'npc_hac_thuy_beggar_intel',
      nameKey: 'npc.hac_thuy_beggar_intel.name',
      role: 'beggar_intel',
      position: { x: 1892, y: 1555 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_beggar_intel.dialog',
    },
    {
      npcId: 'npc_hac_thuy_ma_phu',
      nameKey: 'npc.dialogue.profiles.mount_merchant.name',
      role: 'merchant',
      position: { x: 455, y: 1680 },
      interactRadiusPx: 110,
      dialogKey: 'npc.dialogue.profiles.mount_merchant.nodes.root',
    },
  ],
}

export const HAC_THUY_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: HAC_THUY_TOWN_ID,
  ...adaptedHacThuyBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
