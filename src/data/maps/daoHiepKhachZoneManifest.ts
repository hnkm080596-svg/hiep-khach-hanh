// Wave 6G original 18C HD-2D zone manifest: Dao Hiep Khach (126x98m volcanic martial island -> 5796x2795px).

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import compiledBundle from './dao_hiep_khach.bundle.json'

export const DAO_HIEP_KHACH_ZONE_ID = 'dao_hiep_khach'

const adaptedDaoHiepKhachBundle = adaptMcsCompiledBundle(compiledBundle)

export const DAO_HIEP_KHACH_ZONE_DEF: WorldZoneDef = {
  id: DAO_HIEP_KHACH_ZONE_ID,
  name: 'Dao Hiep Khach',
  subtitle: 'Hai Dao Co Tich - Huyen Thiet Lenh',
  description: 'Storm-ringed volcanic basalt island home to the austere Dien Lap Bat banquet plaza and the towering 24-verse cliff wall summit.',
  isSafeZone: false,
  zoneTierIndex: 4,
  mapCoordinates: { x: 540, y: 385 },
  width: adaptedDaoHiepKhachBundle.zoneWidth,
  height: adaptedDaoHiepKhachBundle.zoneHeight,
  pxPerMeter: 46.0,
  safeSpawn: adaptedDaoHiepKhachBundle.safeSpawn,
  defaultUnlocked: false,
  unlockStoryFlag: 'unlocked_dao_hiep_khach',
  regionCategory: 'wilderness',
  taxPunishExemptForEvilSect: true,
  colliders: [],
  portals: [
    {
      "id": "portal_dao_hiep_khach_to_gia_hung",
      "zoneId": "dao_hiep_khach",
      "x": 2898,
      "y": 2430,
      "radius": 110,
      "label": "portals.dao_hiep_khach_to_gia_hung",
      "targetZoneId": "town_gia_hung",
      "targetSpawn": {
        "x": 2208,
        "y": 1460
      },
      "arrowDirection": "south",
      "portalVisualStyle": "boat"
    }
  ],
  relayStations: [],
  npcPlacements: [],
}

export const DAO_HIEP_KHACH_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: DAO_HIEP_KHACH_ZONE_ID,
  ...adaptedDaoHiepKhachBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
