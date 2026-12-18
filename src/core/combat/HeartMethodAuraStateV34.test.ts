import { describe, expect, it } from 'vitest'
import { HEART_METHOD_SCROLLS_V3 } from '../../data/xinfa/xinfaCatalogV3'
import {
  buildRuntimeHeartMethodAuraState,
  evaluateHeartMethodAuraVisualState,
  HEART_METHOD_TIERS_V34,
  resolveCanonicalHeartMethodScrollId,
  type XinfaAuraTelemetrySignals,
} from './HeartMethodAuraStateV34'
import { XinfaPassiveRuntimeV34 } from './XinfaPassiveRuntimeV34'

const EMPTY_SIGNALS: XinfaAuraTelemetrySignals = {
  reactivePulseSeq: 0,
  thienDinhStacks: 0,
  kimChungShockwaveIcd: 0,
  thanhHuBuffRemainingSec: 0,
  soDuongWardRemainingSec: 0,
  sucTheStacks: 0,
  autoCounterIcd: 0,
  thapBoHasteRemainingSec: 0,
  huyenAmStacks: 0,
  thienNhanAutoHitCount: 0,
  tatPhongDiscountRemainingSec: 0,
  quyTucInvulnRemainingSec: 0,
  bachDocIcd: 0,
  maxVanDocStacks: 0,
  maxBanNhuocStacks: 0,
}

describe('HeartMethodAuraStateV34', () => {
  it('maps all 15 canonical heart_method scrolls plus legacy alias cleanly', () => {
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(15)
    for (const scroll of HEART_METHOD_SCROLLS_V3) {
      expect(HEART_METHOD_TIERS_V34[scroll.scrollId]).toBe(scroll.tier)
      const state = evaluateHeartMethodAuraVisualState({
        ...EMPTY_SIGNALS,
        mainScrollId: scroll.scrollId,
        playerHpRatio: 1,
        playerMpRatio: 1,
        playerWardRatio: 0,
        inCombat: false,
        isResting: false,
      })
      expect(state).not.toBeNull()
      expect(state?.scrollId).toBe(scroll.scrollId)
      expect(state?.tier).toBe(scroll.tier)
    }
    expect(resolveCanonicalHeartMethodScrollId('thieu_lam_la_han_phuc_ma_cong')).toBe('thieu_lam_thien_tong_van_thu')
    expect(resolveCanonicalHeartMethodScrollId('bk_vd_thai_cuc_kiem')).toBeNull()
    expect(resolveCanonicalHeartMethodScrollId(null)).toBeNull()
  })

  it('evaluates reactive intensities and monotonic pulse sequences via XinfaPassiveRuntimeV34', () => {
    const rt = new XinfaPassiveRuntimeV34()
    const before = rt.getAuraSignals()
    expect(before.reactivePulseSeq).toBe(0)

    const stepOut = rt.step({
      dtSec: 0.1,
      inCombat: true,
      activePassiveIds: ['passive_tl_hoanh_luyen_kim_chung'],
      playerMaxHp: 1000,
      playerMaxMp: 200,
      playerCurrentWard: 0,
    })
    expect(stepOut.grantWard).toBe(150)

    const afterWard = rt.getAuraSignals()
    expect(afterWard.reactivePulseSeq).toBe(1)

    const aura = buildRuntimeHeartMethodAuraState(
      'thieu_lam_kim_chung_trao',
      afterWard,
      { currentHp: 1000, maxHp: 1000, currentMp: 200, maxMp: 200, currentWard: 150, externalWard: null },
      true,
      false,
    )
    expect(aura).toEqual({
      scrollId: 'thieu_lam_kim_chung_trao',
      tier: 3,
      reactiveIntensity01: expect.any(Number),
      reactivePulseSeq: 1,
      stackRatio01: expect.any(Number),
    })
    expect(aura?.stackRatio01).toBeGreaterThan(0.6)
    expect(aura?.reactiveIntensity01).toBeGreaterThan(0.5)

    rt.onPlayerCastStarted({
      slotId: 'agile',
      castGroupId: 'cast-1',
      activePassiveIds: ['passive_vd_thanh_hu_linh_bo'],
      playerMaxMp: 200,
    })
    const afterDodge = rt.getAuraSignals()
    expect(afterDodge.reactivePulseSeq).toBe(2)

    const vdAura = buildRuntimeHeartMethodAuraState('vo_dang_noi_dan_tam_phap', afterDodge, null, false, false)
    expect(vdAura?.reactiveIntensity01).toBe(0.9)
    expect(vdAura?.reactivePulseSeq).toBe(2)

    rt.onPlayerHitLanded({
      activePassiveIds: ['passive_gh_bac_minh_hap_khi'],
      mainScrollId: 'giang_ho_bac_minh_than_cong',
      skillSlotId: 'auto',
      targetId: 'e1',
      isCrit: false,
      multiHitTriggered: false,
      multiHitIcdSec: 1.5,
      playerMaxHp: 1000,
      playerMaxMp: 200,
      dealtDamage: 120,
    })
    const bmAura = buildRuntimeHeartMethodAuraState(
      'giang_ho_bac_minh_than_cong',
      rt.getAuraSignals(),
      { currentHp: 1000, maxHp: 1000, currentMp: 180, maxMp: 200, currentWard: 0, externalWard: null },
      true,
      false,
    )
    expect(bmAura?.scrollId).toBe('giang_ho_bac_minh_than_cong')
    expect(bmAura?.tier).toBe(5)
    expect(bmAura?.reactiveIntensity01).toBe(1)
    expect(bmAura?.reactivePulseSeq).toBe(3)
  })
})
