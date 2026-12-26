// Canonical Du Tien Dao island spot catalog (v3.2: all 17 functions open immediately, zero island level scaling).
// Pure immutable domain contract (0 Vue, 0 Three.js).

import type { TrainingDrillId } from '../duong-thanh/DuongThanhSystem'
import type { SixArtKey } from '../stats/CompactRealmCaps'

export const DU_TIEN_DAO_ZONE_ID = 'tieu_vien_gia_vien' as const
export const DU_TIEN_DAO_FERRY_TARGET_ZONE_ID = 'town_gia_hung' as const

export type DuTienDaoSpotKind = 'core' | 'duong_thanh' | 'luc_nghe'
export type DuTienDaoPoolType = 'none' | 'activity' | 'spirit'
export type DuTienDaoClusterUnlockLevel = 1 | 3 | 6 | 9 | 12

export interface DuTienDaoActivitySpotSpec {
  readonly spotId: string
  readonly kind: DuTienDaoSpotKind
  readonly unlockHomesteadLevel: 1
  readonly facilityMilestoneLevel: DuTienDaoClusterUnlockLevel
  readonly poolType: DuTienDaoPoolType
  readonly durationSec: number
  readonly animActionKey: string
  readonly requiresManualMinigame: false
  readonly linkedTrainingDrillId?: TrainingDrillId
  readonly linkedSixArtKey?: SixArtKey
  readonly hermitScrollMilestoneId?: string
}

export interface DuTienDaoClusterSummary {
  readonly homesteadLevel: number
  readonly allFunctionsOpen: true
  readonly islandEfficiencyMultiplier: number
  readonly unlockedSpotCount: number
  readonly totalSpotCount: number
  readonly unlockedSpotIds: readonly string[]
  readonly nextClusterLevel: DuTienDaoClusterUnlockLevel | null
}

export const DU_TIEN_DAO_ACTIVITY_SPOTS: readonly DuTienDaoActivitySpotSpec[] = [
  {
    spotId: 'spawn_home',
    kind: 'core',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'none',
    durationSec: 0,
    animActionKey: 'idle',
    requiresManualMinigame: false,
  },
  {
    spotId: 'boat_dock',
    kind: 'core',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'none',
    durationSec: 0,
    animActionKey: 'idle',
    requiresManualMinigame: false,
  },
  {
    spotId: 'drill_nganh_cong',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'spirit',
    durationSec: 3.5,
    animActionKey: 'drill_nganh_cong',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'nganh_cong',
  },
  {
    spotId: 'drill_noi_cong_rest',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'spirit',
    durationSec: 3.5,
    animActionKey: 'drill_noi_cong',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'noi_cong',
  },
  {
    spotId: 'art_cau_ca',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'activity',
    durationSec: 2.0,
    animActionKey: 'art_cau_ca',
    requiresManualMinigame: false,
  },
  {
    spotId: 'art_trong_duoc',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 3,
    poolType: 'activity',
    durationSec: 2.5,
    animActionKey: 'art_trong_duoc',
    requiresManualMinigame: false,
    linkedSixArtKey: 'y_thuat',
  },
  {
    spotId: 'drill_doc_sach',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 3,
    poolType: 'spirit',
    durationSec: 3.5,
    animActionKey: 'drill_doc_sach',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'doc_sach_ngo_dao',
  },
  {
    spotId: 'drill_dien_vo',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 1,
    poolType: 'spirit',
    durationSec: 3.9,
    animActionKey: 'drill_weapon_quyen',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'dien_vo_binh_khi',
  },
  {
    spotId: 'art_cam_nghe',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 3,
    poolType: 'activity',
    durationSec: 3.0,
    animActionKey: 'art_cam_nghe',
    requiresManualMinigame: false,
    linkedSixArtKey: 'cam_nghe',
  },
  {
    spotId: 'art_ky_nghe',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 3,
    poolType: 'activity',
    durationSec: 3.0,
    animActionKey: 'art_ky_nghe',
    requiresManualMinigame: false,
    linkedSixArtKey: 'ky_nghe',
  },
  {
    spotId: 'drill_khinh_cong',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 6,
    poolType: 'spirit',
    durationSec: 4.4,
    animActionKey: 'drill_khinh_cong',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'khinh_cong',
  },
  {
    spotId: 'art_khai_khoang',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 6,
    poolType: 'activity',
    durationSec: 2.0,
    animActionKey: 'art_khai_khoang',
    requiresManualMinigame: false,
  },
  {
    spotId: 'art_canh_nong',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 6,
    poolType: 'activity',
    durationSec: 2.5,
    animActionKey: 'art_trong_duoc',
    requiresManualMinigame: false,
  },
  {
    spotId: 'art_y_thuat',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 9,
    poolType: 'activity',
    durationSec: 2.5,
    animActionKey: 'art_y_thuat',
    requiresManualMinigame: false,
    linkedSixArtKey: 'y_thuat',
  },
  {
    spotId: 'art_doc_thuat',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 9,
    poolType: 'activity',
    durationSec: 2.5,
    animActionKey: 'art_doc_thuat',
    requiresManualMinigame: false,
    linkedSixArtKey: 'doc_thuat',
  },
  {
    spotId: 'art_tuu_nghe',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 9,
    poolType: 'activity',
    durationSec: 3.7,
    animActionKey: 'art_tuu_nghe',
    requiresManualMinigame: false,
    linkedSixArtKey: 'tuu_nghe',
  },
  {
    spotId: 'drill_nhan_nhi_cong',
    kind: 'duong_thanh',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 12,
    poolType: 'spirit',
    durationSec: 3.5,
    animActionKey: 'drill_nhan_nhi_cong',
    requiresManualMinigame: false,
    linkedTrainingDrillId: 'nhan_nhi_cong',
  },
  {
    spotId: 'art_cong_tuong',
    kind: 'luc_nghe',
    unlockHomesteadLevel: 1,
    facilityMilestoneLevel: 12,
    poolType: 'activity',
    durationSec: 2.6,
    animActionKey: 'art_cong_tuong',
    requiresManualMinigame: false,
    linkedSixArtKey: 'cong_tuong',
  },
]

export function computeDuTienDaoEfficiencyMultiplier(_homesteadLevel = 1): number {
  return 1.0
}

export function getUnlockedDuTienDaoSpots(_homesteadLevel: number): readonly DuTienDaoActivitySpotSpec[] {
  return DU_TIEN_DAO_ACTIVITY_SPOTS
}

export function isDuTienDaoSpotUnlocked(spotId: string, _homesteadLevel: number): boolean {
  return DU_TIEN_DAO_ACTIVITY_SPOTS.some((item) => item.spotId === spotId)
}

export function getDuTienDaoClusterSummary(_homesteadLevel: number): DuTienDaoClusterSummary {
  const unlocked = DU_TIEN_DAO_ACTIVITY_SPOTS
  return {
    homesteadLevel: 1,
    allFunctionsOpen: true,
    islandEfficiencyMultiplier: 1.0,
    unlockedSpotCount: unlocked.length,
    totalSpotCount: unlocked.length,
    unlockedSpotIds: unlocked.map((s) => s.spotId),
    nextClusterLevel: null,
  }
}
