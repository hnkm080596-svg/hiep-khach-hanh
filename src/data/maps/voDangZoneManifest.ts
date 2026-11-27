// Static Vo Dang Phai Temple manifest (104x78m -> 4784x2225px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import voDangBundle from './sect_vo_dang.bundle.json'

export const VO_DANG_ZONE_ID = 'sect_vo_dang'

const adaptedVoDangBundle = adaptMcsCompiledBundle(voDangBundle)

export const VO_DANG_ZONE_DEF: WorldZoneDef = {
  id: VO_DANG_ZONE_ID,
  name: 'Vo Dang Phai',
  subtitle: 'Tu Tieu Cung - Hanh Tho Chinh Dao',
  description:
    'Wudang Mountain four-tier orthodox Earth-element Taoist sanctuary featuring Nam Nham Son Mon gate, Tu Tieu Cung courtyard, and Chan Vo Kiem Dai.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 420, y: 100 },
  width: adaptedVoDangBundle.zoneWidth,
  height: adaptedVoDangBundle.zoneHeight,
  pxPerMeter: 37.5126,
  safeSpawn: adaptedVoDangBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_vo_dang_to_road_so_cap',
      zoneId: VO_DANG_ZONE_ID,
      x: 2392,
      y: 1815,
      radius: 96,
      label: 'portals.vo_dang_to_road_so_cap',
      targetZoneId: 'road_so_cap_giang_nam',
      targetSpawn: { x: 2597, y: 864 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [
    {
      id: 'relay_vo_dang_tu_tieu',
      label: 'relay.stations.vo_dang_tu_tieu',
      position: { x: 3699, y: 1993 },
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_vo_dang_truong_mon',
      nameKey: 'npc.vo_dang_truong_mon.name',
      role: 'sect_envoy',
      position: { x: 3827, y: 1736 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_truong_mon.dialog',
    },
    {
      npcId: 'npc_vo_dang_truong_tam_phong',
      nameKey: 'npc.vo_dang_truong_tam_phong.name',
      role: 'sect_elder',
      position: { x: 3412, y: 1696 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      requiredSectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_truong_tam_phong.dialog',
    },
    {
      npcId: 'npc_vo_dang_du_lien_chau',
      nameKey: 'npc.vo_dang_du_lien_chau.name',
      role: 'sect_elder',
      position: { x: 4400, y: 1459 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      requiredSectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_du_lien_chau.dialog',
    },
    {
      npcId: 'npc_vo_dang_truong_tung_khe',
      nameKey: 'npc.vo_dang_truong_tung_khe.name',
      role: 'sect_elder',
      position: { x: 4687, y: 1598 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_truong_tung_khe.dialog',
    },
  ],
}

export const VO_DANG_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: VO_DANG_ZONE_ID,
  ...adaptedVoDangBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
