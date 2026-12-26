// Static Du Tien Dao (tieu_vien_gia_vien) manifest derived from original 120x96m Gate 9 WS3D bundle (4416x2736px).

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import duTienDaoBundle from './tieu_vien_gia_vien.bundle.json'

export const DU_TIEN_DAO_ZONE_ID = 'tieu_vien_gia_vien'
export const DU_TIEN_DAO_BOAT_DOCK_POSITION = { x: 757, y: 1787 } as const
export const DU_TIEN_DAO_PAVILION_MEDITATION_POS = { x: 2295, y: 1623 } as const

const adaptedDuTienDaoBundle = adaptMcsCompiledBundle(duTienDaoBundle)

export const DU_TIEN_DAO_ZONE_DEF: WorldZoneDef = {
  id: DU_TIEN_DAO_ZONE_ID,
  name: 'Du Tien Dao',
  subtitle: 'Dong Hai Tieu Vien - Duong Thanh Luc Nghe',
  description:
    'East Sea hermit sanctuary featuring martial drills, open-air Six Arts spots, and a direct sampan berth to the mainland jianghu.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 60, y: 240 },
  width: adaptedDuTienDaoBundle.zoneWidth,
  height: adaptedDuTienDaoBundle.zoneHeight,
  pxPerMeter: 43.3131,
  safeSpawn: adaptedDuTienDaoBundle.safeSpawn,
  defaultUnlocked: true,
  regionCategory: 'homestead',
  taxPunishExemptForEvilSect: false,
  colliders: [],
  portals: [],
  relayStations: [
    {
      id: 'relay_tieu_vien_gia_vien',
      label: 'relay.stations.tieu_vien_gia_vien',
      position: { x: 1026, y: 1717 },
    },
  ],
  npcPlacements: [],
  islandSpots: [
    { spotId: 'drill_nganh_cong', kind: 'duong_thanh', position: { x: 2461, y: 1312 }, interactRadiusPx: 100 },
    { spotId: 'drill_noi_cong_rest', kind: 'duong_thanh', position: { ...DU_TIEN_DAO_PAVILION_MEDITATION_POS }, interactRadiusPx: 100 },
    { spotId: 'art_cau_ca', kind: 'luc_nghe', position: { x: 1768, y: 1811 }, interactRadiusPx: 100 },
    { spotId: 'art_trong_duoc', kind: 'luc_nghe', position: { x: 3083, y: 1435 }, interactRadiusPx: 100 },
    { spotId: 'drill_doc_sach', kind: 'duong_thanh', position: { x: 2308, y: 992 }, interactRadiusPx: 100 },
    { spotId: 'drill_dien_vo', kind: 'duong_thanh', position: { x: 2208, y: 1368 }, interactRadiusPx: 100 },
    { spotId: 'art_cam_nghe', kind: 'luc_nghe', position: { x: 1630, y: 1475 }, interactRadiusPx: 100 },
    { spotId: 'art_ky_nghe', kind: 'luc_nghe', position: { x: 1444, y: 1577 }, interactRadiusPx: 100 },
    { spotId: 'drill_khinh_cong', kind: 'duong_thanh', position: { x: 2771, y: 1704 }, interactRadiusPx: 100 },
    { spotId: 'art_khai_khoang', kind: 'luc_nghe', position: { x: 3191, y: 1191 }, interactRadiusPx: 100 },
    { spotId: 'art_y_thuat', kind: 'luc_nghe', position: { x: 2134, y: 952 }, interactRadiusPx: 100 },
    { spotId: 'art_doc_thuat', kind: 'luc_nghe', position: { x: 2641, y: 952 }, interactRadiusPx: 100 },
    { spotId: 'art_tuu_nghe', kind: 'luc_nghe', position: { x: 2871, y: 960 }, interactRadiusPx: 100 },
    { spotId: 'drill_nhan_nhi_cong', kind: 'duong_thanh', position: { x: 3105, y: 960 }, interactRadiusPx: 100 },
    { spotId: 'art_cong_tuong', kind: 'luc_nghe', position: { x: 2555, y: 1443 }, interactRadiusPx: 100 },
    { spotId: 'art_canh_nong', kind: 'luc_nghe', position: { x: 2825, y: 1439 }, interactRadiusPx: 100 },
  ],
}

export const DU_TIEN_DAO_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: DU_TIEN_DAO_ZONE_ID,
  ...adaptedDuTienDaoBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
