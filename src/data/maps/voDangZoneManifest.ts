// Static Vo Dang Phai Temple manifest (118x98m -> 5428x2795px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './sect_vo_dang.bundle.json'
import { VO_DANG_ZONE_ID } from './zoneIds'

export { VO_DANG_ZONE_ID }

const adaptedVoDangBundle = adaptMcsCompiledBundle(compiledBundle)

export const VO_DANG_ZONE_DEF: WorldZoneDef = {
  id: VO_DANG_ZONE_ID,
  name: 'Vo Dang Son',
  subtitle: 'Tu Tieu Cung - Hanh Tho Chinh Dao',
  description: 'Wudang Mountain Taoist sanctuary featuring Nam Nham Gate, Taiji Courtyard, Chan Vo Dien, Inverted-L Stairway, Vong Van Pavilion, elevated To Su Dien, and Chan Vo Kiem Dai.',
  isSafeZone: true,
  zoneTierIndex: 1,
  mapCoordinates: { x: 420, y: 100 },
  width: adaptedVoDangBundle.zoneWidth,
  height: adaptedVoDangBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedVoDangBundle.safeSpawn,
  defaultUnlocked: false,
  regionCategory: 'sect_hub',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      id: 'portal_vo_dang_to_foot',
      zoneId: 'sect_vo_dang',
      x: 2714,
      y: 2567,
      radius: 96,
      label: 'portals.vo_dang_to_foot',
      targetZoneId: 'foot_vo_dang',
      targetSpawn: { x: 1564, y: 214 },
      arrowDirection: 'south',
      portalVisualStyle: 'pathway',
    },
  ],
  relayStations: [],
  landmarks: [
    {
      landmarkId: 'landmark_vo_dang_tu_qua_nhai',
      nameKey: 'world.landmarks.voDangTuQuaNhai',
      position: { x: 1810, y: 605 },
      interactRadiusPx: 140,
      requiredSectId: 'vo_dang',
    },
    {
      landmarkId: 'landmark_vo_dang_thai_cuc_thach_bich',
      nameKey: 'world.landmarks.voDangThaiCucThachBich',
      position: { x: 3670, y: 520 },
      interactRadiusPx: 140,
      requiredSectId: 'vo_dang',
    },
  ],
  npcPlacements: [
    {
      npcId: 'npc_vo_dang_truong_mon',
      nameKey: 'npc.vo_dang_truong_mon.name',
      role: 'sect_envoy',
      position: { x: 2714, y: 1454 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_truong_mon.dialog',
    },
    {
      npcId: 'npc_vo_dang_truong_tam_phong',
      nameKey: 'npc.vo_dang_truong_tam_phong.name',
      role: 'sect_elder',
      position: { x: 3496, y: 485 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_truong_tam_phong.dialog',
      requiredSectId: 'vo_dang',
    },
    {
      npcId: 'npc_vo_dang_du_lien_chau',
      nameKey: 'npc.vo_dang_du_lien_chau.name',
      role: 'sect_elder',
      position: { x: 4508, y: 1711 },
      interactRadiusPx: 110,
      sectId: 'vo_dang',
      dialogKey: 'npc.vo_dang_du_lien_chau.dialog',
    },
    {
      npcId: 'npc_vo_dang_truong_tung_khe',
      nameKey: 'npc.vo_dang_truong_tung_khe.name',
      role: 'sect_elder',
      position: { x: 2024, y: 2082 },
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
