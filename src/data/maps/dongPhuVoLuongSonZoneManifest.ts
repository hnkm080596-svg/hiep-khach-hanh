// Static Dong Phu Vo Luong Son manifest (84x92m -> 3864x2624px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './dong_phu_vo_luong_son.bundle.json'

export const DONG_PHU_VO_LUONG_SON_ZONE_ID = 'dong_phu_vo_luong_son'

const adaptedDongPhuVoLuongSonBundle = adaptMcsCompiledBundle(compiledBundle)

export const DONG_PHU_VO_LUONG_SON_ZONE_DEF: WorldZoneDef = {
  id: DONG_PHU_VO_LUONG_SON_ZONE_ID,
  name: 'Dong Phu Vo Luong Son',
  subtitle: 'Lang Hoan Phuc Dia - Thach That Bac Minh',
  description: 'Subterranean cutaway jade cavern housing Lang Hoan Phuc Dia scroll library, the luminous Jade Maiden statue and crimson Bo Doan cushion, and the North Thach That Bac Minh 64-Hexagram chamber.',
  isSafeZone: false,
  zoneTierIndex: 3,
  mapCoordinates: { x: 205, y: 420 },
  width: adaptedDongPhuVoLuongSonBundle.zoneWidth,
  height: adaptedDongPhuVoLuongSonBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedDongPhuVoLuongSonBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'ky_ngo_7b_opened_cavern',
  regionCategory: 'wilderness',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [
    {
      "id": "portal_dong_phu_to_vo_luong_son",
      "zoneId": "dong_phu_vo_luong_son",
      "x": 1932,
      "y": 2082,
      "radius": 96,
      "label": "portals.dong_phu_to_vo_luong_son",
      "targetZoneId": "vo_luong_son",
      "targetSpawn": {
        "x": 4002,
        "y": 799
      },
      "arrowDirection": "south",
      "portalVisualStyle": "pathway"
    }
  ],
  relayStations: [],
  npcPlacements: [],
}

export const DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: DONG_PHU_VO_LUONG_SON_ZONE_ID,
  ...adaptedDongPhuVoLuongSonBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
