import { describe, expect, it } from 'vitest'
import { TRAINING_DRILL_IDS } from '../duong-thanh/DuongThanhSystem'
import { SIX_ARTS_KEYS } from '../stats/CompactRealmCaps'
import {
  computeDuTienDaoEfficiencyMultiplier,
  DU_TIEN_DAO_ACTIVITY_SPOTS,
  DU_TIEN_DAO_FERRY_TARGET_ZONE_ID,
  DU_TIEN_DAO_ZONE_ID,
  getDuTienDaoClusterSummary,
  getUnlockedDuTienDaoSpots,
  isDuTienDaoSpotUnlocked,
} from './DuTienDaoIslandCatalog'

describe('DuTienDaoIslandCatalog (separated Cam/Ky/Y/Doc spots, zero island level)', () => {
  it('opens all 18 separated spots immediately with 2-3s auto clips and covers all 6 Six Arts + 6 drills + Dien Trang', () => {
    expect(DU_TIEN_DAO_ZONE_ID).toBe('tieu_vien_gia_vien')
    expect(DU_TIEN_DAO_FERRY_TARGET_ZONE_ID).toBe('town_gia_hung')
    expect(DU_TIEN_DAO_ACTIVITY_SPOTS).toHaveLength(18)

    const ids = new Set(DU_TIEN_DAO_ACTIVITY_SPOTS.map((s) => s.spotId))
    expect(ids.size).toBe(18)
    expect(ids.has('art_cam_nghe')).toBe(true)
    expect(ids.has('art_ky_nghe')).toBe(true)
    expect(ids.has('art_y_thuat')).toBe(true)
    expect(ids.has('art_doc_thuat')).toBe(true)
    expect(ids.has('art_canh_nong')).toBe(true)
    expect(ids.has('drill_dien_vo')).toBe(true)

    expect(getUnlockedDuTienDaoSpots(1)).toHaveLength(18)
    expect(isDuTienDaoSpotUnlocked('spawn_home', 1)).toBe(true)
    expect(isDuTienDaoSpotUnlocked('art_trong_duoc', 1)).toBe(true)
    expect(isDuTienDaoSpotUnlocked('art_cong_tuong', 1)).toBe(true)
    expect(isDuTienDaoSpotUnlocked('unknown_spot', 12)).toBe(false)

    for (const spot of DU_TIEN_DAO_ACTIVITY_SPOTS) {
      expect(spot.unlockHomesteadLevel).toBe(1)
      expect(spot.requiresManualMinigame).toBe(false)
      if (spot.kind === 'core') {
        expect(spot.poolType).toBe('none')
        expect(spot.durationSec).toBe(0)
      } else {
        expect(spot.durationSec).toBeGreaterThanOrEqual(2.0)
        if (spot.spotId === 'drill_khinh_cong') {
          expect(spot.durationSec).toBe(4.4)
        } else {
          expect(spot.durationSec).toBeLessThanOrEqual(3.9)
        }
        expect(spot.animActionKey.startsWith('drill_') || spot.animActionKey.startsWith('art_')).toBe(true)
      }
      if (spot.kind === 'duong_thanh') {
        expect(spot.poolType).toBe('spirit')
        expect(spot.linkedTrainingDrillId).toBeTruthy()
      }
      if (spot.kind === 'luc_nghe') {
        expect(spot.poolType).toBe('activity')
        if (spot.spotId === 'art_cau_ca' || spot.spotId === 'art_khai_khoang' || spot.spotId === 'art_canh_nong') {
          expect(spot.linkedSixArtKey).toBeUndefined()
        } else {
          expect(spot.linkedSixArtKey).toBeTruthy()
        }
      }
    }

    const brewerySpot = DU_TIEN_DAO_ACTIVITY_SPOTS.find((s) => s.spotId === 'art_tuu_nghe')
    expect(brewerySpot?.linkedSixArtKey).toBe('tuu_nghe')

    const coveredSixArts = new Set(DU_TIEN_DAO_ACTIVITY_SPOTS.map((s) => s.linkedSixArtKey).filter(Boolean))
    for (const artKey of SIX_ARTS_KEYS) {
      expect(coveredSixArts.has(artKey)).toBe(true)
    }
    const coveredDrills = new Set(DU_TIEN_DAO_ACTIVITY_SPOTS.map((s) => s.linkedTrainingDrillId).filter(Boolean))
    for (const drillId of TRAINING_DRILL_IDS) {
      expect(coveredDrills.has(drillId)).toBe(true)
    }
  })

  it('keeps flat 1.0x island efficiency with zero island-level progression', () => {
    expect(computeDuTienDaoEfficiencyMultiplier(1)).toBe(1.0)
    expect(computeDuTienDaoEfficiencyMultiplier(12)).toBe(1.0)

    const summary = getDuTienDaoClusterSummary(1)
    expect(summary.allFunctionsOpen).toBe(true)
    expect(summary.unlockedSpotCount).toBe(18)
    expect(summary.totalSpotCount).toBe(18)
    expect(summary.islandEfficiencyMultiplier).toBe(1.0)
    expect(summary.nextClusterLevel).toBeNull()
  })
})
