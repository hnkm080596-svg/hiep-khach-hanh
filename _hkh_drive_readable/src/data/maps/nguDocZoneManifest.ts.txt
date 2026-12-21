// Static Ngu Doc Giao manifest (98x76m -> 4508x2168px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import nguDocBundle from './sect_ngu_doc.bundle.json'
import { NGU_DOC_ZONE_ID } from './zoneIds'

export { NGU_DOC_ZONE_ID }

const adaptedNguDocBundle = adaptMcsCompiledBundle(nguDocBundle)

export const NGU_DOC_ZONE_DEF: WorldZoneDef = {
  id: NGU_DOC_ZONE_ID,
  name: 'Ngu Doc Giao',
  subtitle: 'Van Doc Quat - Hanh Moc Ta Phai',
  description:
    'Unorthodox Miao Frontier three-tier jungle sanctuary featuring Venom Trial Gate, Natal Gu breeding grotto, and red-name safe harbor.',
  isSafeZone: true,
  zoneTierIndex: 3,
  mapCoordinates: { x: 290, y: 260 },
  width: adaptedNguDocBundle.zoneWidth,
  height: adaptedNguDocBundle.zoneHeight,
  pxPerMeter: 31.9188,
  safeSpawn: adaptedNguDocBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'wave2_sect_ngu_doc_open',
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: true,
  colliders: [],
  portals: [
    {
      id: 'portal_ngu_doc_to_hac_thuy',
      zoneId: NGU_DOC_ZONE_ID,
      x: 2187,
      y: 1998,
      radius: 96,
      label: 'portals.ngu_doc_to_hac_thuy',
      targetZoneId: 'town_hac_thuy',
      targetSpawn: { x: 4285, y: 1426 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_ngu_doc_tan_tien',
      label: 'relay.stations.ngu_doc_tan_tien',
      position: { x: 2187, y: 1887 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_ngu_doc_lam_phuong_hoang',
      nameKey: 'npc.ngu_doc_lam_phuong_hoang.name',
      role: 'sect_envoy',
      position: { x: 2143, y: 1319 },
      interactRadiusPx: 110,
      sectId: 'ngu_doc',
      dialogKey: 'npc.ngu_doc_lam_phuong_hoang.dialog',
    },
    {
      npcId: 'npc_ngu_doc_ha_thiet_thu',
      nameKey: 'npc.ngu_doc_ha_thiet_thu.name',
      role: 'sect_elder',
      position: { x: 1003, y: 1679 },
      interactRadiusPx: 110,
      sectId: 'ngu_doc',
      requiredSectId: 'ngu_doc',
      dialogKey: 'npc.ngu_doc_ha_thiet_thu.dialog',
    },
    {
      npcId: 'npc_ngu_doc_bach_mo',
      nameKey: 'npc.ngu_doc_bach_mo.name',
      role: 'sect_elder',
      position: { x: 3416, y: 1651 },
      interactRadiusPx: 110,
      sectId: 'ngu_doc',
      dialogKey: 'npc.ngu_doc_bach_mo.dialog',
    },
    {
      npcId: 'npc_ngu_doc_huyet_xa',
      nameKey: 'npc.ngu_doc_huyet_xa.name',
      role: 'sect_elder',
      position: { x: 4176, y: 1444 },
      interactRadiusPx: 110,
      sectId: 'ngu_doc',
      requiredSectId: 'ngu_doc',
      dialogKey: 'npc.ngu_doc_huyet_xa.dialog',
    },
  ],
}

export const NGU_DOC_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: NGU_DOC_ZONE_ID,
  ...adaptedNguDocBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
