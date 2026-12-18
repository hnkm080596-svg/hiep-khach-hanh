// Pure data catalog facade re-exporting all 17 canonical WS 3D core zones
// and travel lookup helpers compiled directly from multi-tier WS 3D bundles.

import type { ZoneId } from '../../core/foundation/ids'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '../../core/world/WorldMapContract'
import { getWorldZone } from '../../core/world/WorldZoneRegistry'
import {
  CAI_BANG_ZONE_DEF,
  CAI_BANG_ZONE_GROUND_MANIFEST,
  CAI_BANG_ZONE_ID,
} from '../maps/caiBangZoneManifest'
import {
  DAO_HIEP_KHACH_GROUND_MANIFEST,
  DAO_HIEP_KHACH_ZONE_DEF,
  DAO_HIEP_KHACH_ZONE_ID,
} from '../maps/daoHiepKhachZoneManifest'
import {
  DAO_HOA_ZONE_DEF,
  DAO_HOA_ZONE_GROUND_MANIFEST,
  DAO_HOA_ZONE_ID,
} from '../maps/daoHoaZoneManifest'
import {
  DONG_PHU_VO_LUONG_SON_ZONE_DEF,
  DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST,
  DONG_PHU_VO_LUONG_SON_ZONE_ID,
} from '../maps/dongPhuVoLuongSonZoneManifest'
import {
  DU_TIEN_DAO_ZONE_DEF,
  DU_TIEN_DAO_ZONE_GROUND_MANIFEST,
  DU_TIEN_DAO_ZONE_ID,
} from '../maps/duTienDaoZoneManifest'
import {
  FOOT_THIEU_LAM_ZONE_DEF,
  FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST,
  FOOT_THIEU_LAM_ZONE_ID,
} from '../maps/footThieuLamZoneManifest'
import {
  FOOT_VO_DANG_ZONE_DEF,
  FOOT_VO_DANG_ZONE_GROUND_MANIFEST,
  FOOT_VO_DANG_ZONE_ID,
} from '../maps/footVoDangZoneManifest'
import {
  GIA_HUNG_TOWN_DEF,
  GIA_HUNG_TOWN_ID,
  GIA_HUNG_ZONE_GROUND_MANIFEST,
} from '../maps/giaHungZoneManifest'
import {
  HAC_THUY_GROUND_MANIFEST,
  HAC_THUY_TOWN_DEF,
  HAC_THUY_TOWN_ID,
} from '../maps/hacThuyZoneManifest'
import {
  LAC_DUONG_GROUND_MANIFEST,
  LAC_DUONG_TOWN_DEF,
  LAC_DUONG_TOWN_ID,
} from '../maps/lacDuongZoneManifest'
import {
  NGU_DOC_ZONE_DEF,
  NGU_DOC_ZONE_GROUND_MANIFEST,
  NGU_DOC_ZONE_ID,
} from '../maps/nguDocZoneManifest'
import {
  ROAD_HIEM_DIA_GROUND_MANIFEST,
  ROAD_HIEM_DIA_ZONE_DEF,
  ROAD_HIEM_DIA_ZONE_ID,
} from '../maps/roadHiemDiaZoneManifest'
import {
  ROAD_SO_CAP_GROUND_MANIFEST,
  ROAD_SO_CAP_ZONE_DEF,
  ROAD_SO_CAP_ZONE_ID,
} from '../maps/roadSoCapZoneManifest'
import {
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
  STARTER_ZONE_ID,
} from '../maps/starterZoneManifest'
import {
  THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_GROUND_MANIFEST,
  THIEU_LAM_ZONE_ID,
} from '../maps/thieuLamZoneManifest'
import {
  VO_DANG_ZONE_DEF,
  VO_DANG_ZONE_GROUND_MANIFEST,
  VO_DANG_ZONE_ID,
} from '../maps/voDangZoneManifest'
import {
  VO_LUONG_SON_ZONE_DEF,
  VO_LUONG_SON_ZONE_GROUND_MANIFEST,
  VO_LUONG_SON_ZONE_ID,
} from '../maps/voLuongSonZoneManifest'

export {
  GIA_HUNG_TOWN_DEF,
  GIA_HUNG_TOWN_ID,
  THIEU_LAM_ZONE_DEF,
  THIEU_LAM_ZONE_ID,
}

export interface DefaultProductionZoneEntry {
  readonly id: ZoneId
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
}

export const DEFAULT_PRODUCTION_ZONE_ENTRIES: readonly DefaultProductionZoneEntry[] = [
  { id: STARTER_ZONE_ID, zoneDef: STARTER_ZONE_DEF, groundManifest: STARTER_ZONE_GROUND_MANIFEST },
  { id: GIA_HUNG_TOWN_ID, zoneDef: GIA_HUNG_TOWN_DEF, groundManifest: GIA_HUNG_ZONE_GROUND_MANIFEST },
  { id: ROAD_SO_CAP_ZONE_ID, zoneDef: ROAD_SO_CAP_ZONE_DEF, groundManifest: ROAD_SO_CAP_GROUND_MANIFEST },
  { id: FOOT_THIEU_LAM_ZONE_ID, zoneDef: FOOT_THIEU_LAM_ZONE_DEF, groundManifest: FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST },
  { id: THIEU_LAM_ZONE_ID, zoneDef: THIEU_LAM_ZONE_DEF, groundManifest: THIEU_LAM_ZONE_GROUND_MANIFEST },
  { id: FOOT_VO_DANG_ZONE_ID, zoneDef: FOOT_VO_DANG_ZONE_DEF, groundManifest: FOOT_VO_DANG_ZONE_GROUND_MANIFEST },
  { id: VO_DANG_ZONE_ID, zoneDef: VO_DANG_ZONE_DEF, groundManifest: VO_DANG_ZONE_GROUND_MANIFEST },
  { id: CAI_BANG_ZONE_ID, zoneDef: CAI_BANG_ZONE_DEF, groundManifest: CAI_BANG_ZONE_GROUND_MANIFEST },
  { id: LAC_DUONG_TOWN_ID, zoneDef: LAC_DUONG_TOWN_DEF, groundManifest: LAC_DUONG_GROUND_MANIFEST },
  { id: ROAD_HIEM_DIA_ZONE_ID, zoneDef: ROAD_HIEM_DIA_ZONE_DEF, groundManifest: ROAD_HIEM_DIA_GROUND_MANIFEST },
  { id: DAO_HOA_ZONE_ID, zoneDef: DAO_HOA_ZONE_DEF, groundManifest: DAO_HOA_ZONE_GROUND_MANIFEST },
  { id: HAC_THUY_TOWN_ID, zoneDef: HAC_THUY_TOWN_DEF, groundManifest: HAC_THUY_GROUND_MANIFEST },
  { id: NGU_DOC_ZONE_ID, zoneDef: NGU_DOC_ZONE_DEF, groundManifest: NGU_DOC_ZONE_GROUND_MANIFEST },
  { id: DU_TIEN_DAO_ZONE_ID, zoneDef: DU_TIEN_DAO_ZONE_DEF, groundManifest: DU_TIEN_DAO_ZONE_GROUND_MANIFEST },
  { id: VO_LUONG_SON_ZONE_ID, zoneDef: VO_LUONG_SON_ZONE_DEF, groundManifest: VO_LUONG_SON_ZONE_GROUND_MANIFEST },
  { id: DONG_PHU_VO_LUONG_SON_ZONE_ID, zoneDef: DONG_PHU_VO_LUONG_SON_ZONE_DEF, groundManifest: DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST },
  { id: DAO_HIEP_KHACH_ZONE_ID, zoneDef: DAO_HIEP_KHACH_ZONE_DEF, groundManifest: DAO_HIEP_KHACH_GROUND_MANIFEST },
]

export const HOMESTEAD_ZONE_ID: ZoneId = DU_TIEN_DAO_ZONE_ID

export const HOMESTEAD_ZONE_DEF: WorldZoneDef = DU_TIEN_DAO_ZONE_DEF

const CATALOG_ZONES_IN_ORDER: readonly WorldZoneDef[] = DEFAULT_PRODUCTION_ZONE_ENTRIES.map(
  (entry) => entry.zoneDef,
)

const CATALOG_ZONES_BY_ID = new Map<ZoneId, WorldZoneDef>(
  CATALOG_ZONES_IN_ORDER.map((zone) => [zone.id, zone] as const),
)

export function getWorldZoneOrM3Catalog(zoneId: ZoneId): WorldZoneDef | undefined {
  return getWorldZone(zoneId) ?? CATALOG_ZONES_BY_ID.get(zoneId)
}

export function listAllTravelZones(): readonly WorldZoneDef[] {
  return CATALOG_ZONES_IN_ORDER.map((zone) => getWorldZoneOrM3Catalog(zone.id) ?? zone)
}
