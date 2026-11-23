// Static Hac Thuy Bien Tran manifest (96x76m -> 4416x2168px) derived from compiled WS 3D bundle.
// Free-trade border town granting taxPunishExemptForEvilSect: true for red-name / unorthodox players.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import hacThuyBundle from './town_hac_thuy.bundle.json'

export const HAC_THUY_TOWN_ID = 'town_hac_thuy'

const adaptedHacThuyBundle = adaptMcsCompiledBundle(hacThuyBundle)

export const HAC_THUY_TOWN_DEF: WorldZoneDef = {
  id: HAC_THUY_TOWN_ID,
  name: 'Hac Thuy Bien Tran',
  subtitle: 'Bien Cuong Tu Do - Mien Thue Ta Phai',
  description:
    'Lawless Miao frontier black-market haven exempting red-name wanderers and unorthodox sects from orthodox town surcharges.',
  isSafeZone: true,
  zoneTierIndex: 3,
  mapCoordinates: { x: 180, y: 460 },
  width: adaptedHacThuyBundle.zoneWidth,
  height: adaptedHacThuyBundle.zoneHeight,
  safeSpawn: { x: 2208, y: 1654 },
  defaultUnlocked: false,
  regionCategory: 'town',
  taxPunishExemptForEvilSect: true,
  colliders: [],
  portals: [
    {
      id: 'portal_hac_thuy_to_road_hiem_dia',
      zoneId: HAC_THUY_TOWN_ID,
      x: 469,
      y: 1098,
      radius: 96,
      label: 'portals.hac_thuy_to_road_hiem_dia',
      targetZoneId: 'road_hiem_dia_tay_nam',
      targetSpawn: { x: 4554, y: 1055 },
      arrowDirection: 'west',
      portalVisualStyle: 'pathway',
    },
    {
      id: 'portal_hac_thuy_to_ngu_doc',
      zoneId: HAC_THUY_TOWN_ID,
      x: 3947,
      y: 1098,
      radius: 96,
      label: 'portals.hac_thuy_to_ngu_doc',
      targetZoneId: 'sect_ngu_doc',
      targetSpawn: { x: 2254, y: 1917 },
      arrowDirection: 'east',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_town_hac_thuy',
      label: 'relay.stations.town_hac_thuy',
      position: { x: 2208, y: 1563 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_hac_thuy_magistrate',
      nameKey: 'npc.hac_thuy_magistrate.name',
      role: 'magistrate',
      position: { x: 2208, y: 684 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_magistrate.dialog',
    },
    {
      npcId: 'npc_hac_thuy_black_market_merchant',
      nameKey: 'npc.hac_thuy_black_market_merchant.name',
      role: 'merchant',
      position: { x: 1104, y: 1868 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_black_market_merchant.dialog',
    },
    {
      npcId: 'npc_hac_thuy_smithy',
      nameKey: 'npc.hac_thuy_smithy.name',
      role: 'profession_master',
      position: { x: 1173, y: 690 },
      interactRadiusPx: 100,
      professionElement: 'metal',
      dialogKey: 'npc.hac_thuy_smithy.dialog',
    },
    {
      npcId: 'npc_hac_thuy_apothecary',
      nameKey: 'npc.hac_thuy_apothecary.name',
      role: 'profession_master',
      position: { x: 3243, y: 690 },
      interactRadiusPx: 100,
      professionElement: 'water',
      dialogKey: 'npc.hac_thuy_apothecary.dialog',
    },
    {
      npcId: 'npc_hac_thuy_tavern',
      nameKey: 'npc.hac_thuy_tavern.name',
      role: 'profession_master',
      position: { x: 2208, y: 1782 },
      interactRadiusPx: 100,
      professionElement: 'fire',
      dialogKey: 'npc.hac_thuy_tavern.dialog',
    },
    {
      npcId: 'npc_hac_thuy_convoy_master',
      nameKey: 'npc.hac_thuy_convoy_master.name',
      role: 'profession_master',
      position: { x: 3312, y: 1868 },
      interactRadiusPx: 110,
      professionElement: 'earth',
      dialogKey: 'npc.hac_thuy_convoy_master.dialog',
    },
    {
      npcId: 'npc_hac_thuy_innkeeper',
      nameKey: 'npc.hac_thuy_innkeeper.name',
      role: 'merchant',
      position: { x: 1748, y: 1070 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_innkeeper.dialog',
    },
    {
      npcId: 'npc_hac_thuy_breakthrough_gate',
      nameKey: 'npc.hac_thuy_breakthrough_gate.name',
      role: 'breakthrough_gate',
      position: { x: 2668, y: 1070 },
      interactRadiusPx: 120,
      dialogKey: 'npc.hac_thuy_breakthrough_gate.dialog',
    },
    {
      npcId: 'npc_hac_thuy_beggar_intel',
      nameKey: 'npc.hac_thuy_beggar_intel.name',
      role: 'beggar_intel',
      position: { x: 1127, y: 1098 },
      interactRadiusPx: 110,
      dialogKey: 'npc.hac_thuy_beggar_intel.dialog',
    },
  ],
}

export const HAC_THUY_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: HAC_THUY_TOWN_ID,
  ...adaptedHacThuyBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
