// Static Cai Bang Headquarters manifest (94x72m -> 4324x2053px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import caiBangBundle from './sect_cai_bang.bundle.json'
import { CAI_BANG_ZONE_ID } from './zoneIds'

export { CAI_BANG_ZONE_ID }

const adaptedCaiBangBundle = adaptMcsCompiledBundle(caiBangBundle)

export const CAI_BANG_ZONE_DEF: WorldZoneDef = {
  id: CAI_BANG_ZONE_ID,
  name: 'Cai Bang · Dong Dinh Da',
  subtitle: 'Dong Dinh Da - Hanh Hoa Chinh Dao',
  description:
    'Beggar Sect three-tier riverside fortress camp housing 1-to-9 Pouch hall, Da Cau martial dais, and intelligence network.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 460, y: 200 },
  width: adaptedCaiBangBundle.zoneWidth,
  height: adaptedCaiBangBundle.zoneHeight,
  pxPerMeter: 36.351,
  safeSpawn: adaptedCaiBangBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'wave2_sect_cai_bang_open',
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_cai_bang_to_road_so_cap',
      zoneId: CAI_BANG_ZONE_ID,
      x: 2195,
      y: 1942,
      radius: 96,
      label: 'portals.cai_bang_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 1932, y: 1525 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_cai_bang_temple',
      label: 'relay.stations.cai_bang_temple',
      position: { x: 2399, y: 885 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_cai_bang_kieu_phong',
      nameKey: 'npc.cai_bang_kieu_phong.name',
      role: 'sect_envoy',
      position: { x: 2577, y: 806 },
      interactRadiusPx: 110,
      sectId: 'cai_bang',
      dialogKey: 'npc.cai_bang_kieu_phong.dialog',
    },
    {
      npcId: 'npc_cai_bang_hong_that_cong',
      nameKey: 'npc.cai_bang_hong_that_cong.name',
      role: 'sect_elder',
      position: { x: 1915, y: 585 },
      interactRadiusPx: 110,
      sectId: 'cai_bang',
      requiredSectId: 'cai_bang',
      dialogKey: 'npc.cai_bang_hong_that_cong.dialog',
    },
    {
      npcId: 'npc_cai_bang_lo_huu_cuoc',
      nameKey: 'npc.cai_bang_lo_huu_cuoc.name',
      role: 'sect_elder',
      position: { x: 2449, y: 332 },
      interactRadiusPx: 110,
      sectId: 'cai_bang',
      dialogKey: 'npc.cai_bang_lo_huu_cuoc.dialog',
    },
    {
      npcId: 'npc_cai_bang_truong_lao_tinh_y',
      nameKey: 'npc.cai_bang_truong_lao_tinh_y.name',
      role: 'beggar_intel',
      position: { x: 2297, y: 1484 },
      interactRadiusPx: 110,
      sectId: 'cai_bang',
      dialogKey: 'npc.cai_bang_truong_lao_tinh_y.dialog',
    },
    {
      npcId: 'npc_cai_bang_truong_lao_o_y',
      nameKey: 'npc.cai_bang_truong_lao_o_y.name',
      role: 'sect_elder',
      position: { x: 2068, y: 1484 },
      interactRadiusPx: 110,
      sectId: 'cai_bang',
      requiredSectId: 'cai_bang',
      dialogKey: 'npc.cai_bang_truong_lao_o_y.dialog',
    },
  ],
}

export const CAI_BANG_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: CAI_BANG_ZONE_ID,
  ...adaptedCaiBangBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
