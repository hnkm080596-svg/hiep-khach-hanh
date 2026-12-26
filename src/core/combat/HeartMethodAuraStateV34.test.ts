import { describe, expect, it } from 'vitest'
import { HEART_METHOD_SCROLLS_V3 } from '../../data/xinfa/xinfaCatalogV3'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { XINFA_DAO_MASTERY_LEVEL, type XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import {
  buildRuntimeHeartMethodAuraState,
  evaluateHeartMethodAuraVisualState,
  HEART_METHOD_AURA_MIN_ROOT_LEVEL,
  HEART_METHOD_TIERS_V34,
  isHeartMethodAuraDaoUnlocked,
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
  it('suppresses aura across all 15 heart_method scrolls below Dao mastery (root levels 0..4) and unlocks strictly at Dao (Lv 5)', () => {
    expect(HEART_METHOD_AURA_MIN_ROOT_LEVEL).toBe(XINFA_DAO_MASTERY_LEVEL)
    expect(HEART_METHOD_AURA_MIN_ROOT_LEVEL).toBe(5)
    expect(HEART_METHOD_SCROLLS_V3).toHaveLength(17)

    for (const belowLv of [undefined, null, 0, 1, 2, 3, 4]) {
      expect(isHeartMethodAuraDaoUnlocked(belowLv)).toBe(false)
    }
    expect(isHeartMethodAuraDaoUnlocked(5)).toBe(true)

    for (const scroll of HEART_METHOD_SCROLLS_V3) {
      expect(HEART_METHOD_TIERS_V34[scroll.scrollId]).toBe(scroll.tier)
      for (const belowLv of [undefined, 0, 1, 2, 3, 4]) {
        const hidden = evaluateHeartMethodAuraVisualState({
          ...EMPTY_SIGNALS,
          mainScrollId: scroll.scrollId,
          mainScrollRootLevel: belowLv,
          playerHpRatio: 1,
          playerMpRatio: 1,
          playerWardRatio: 0,
          inCombat: false,
          isResting: false,
        })
        expect(hidden).toBeNull()
      }

      const daoState = evaluateHeartMethodAuraVisualState({
        ...EMPTY_SIGNALS,
        mainScrollId: scroll.scrollId,
        mainScrollRootLevel: XINFA_DAO_MASTERY_LEVEL,
        playerHpRatio: 1,
        playerMpRatio: 1,
        playerWardRatio: 0,
        inCombat: false,
        isResting: false,
      })
      expect(daoState).not.toBeNull()
      expect(daoState?.scrollId).toBe(scroll.scrollId)
      expect(daoState?.tier).toBe(scroll.tier)
    }
    expect(resolveCanonicalHeartMethodScrollId('thieu_lam_la_han_phuc_ma_cong')).toBe('thieu_lam_thien_tong_van_thu')
    expect(resolveCanonicalHeartMethodScrollId('bk_vd_thai_cuc_kiem')).toBeNull()
    expect(resolveCanonicalHeartMethodScrollId(null)).toBeNull()
  })

  it('evaluates reactive intensities and monotonic pulse sequences via XinfaPassiveRuntimeV34 when Dao mastery is reached', () => {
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

    // Root Lv 4 (Dang Phong Tao Cuc) -> still hidden even with active ward & signals!
    expect(
      buildRuntimeHeartMethodAuraState(
        'thieu_lam_kim_chung_trao',
        afterWard,
        { currentHp: 1000, maxHp: 1000, currentMp: 200, maxMp: 200, currentWard: 150, externalWard: null },
        true,
        false,
        4,
      ),
    ).toBeNull()

    const aura = buildRuntimeHeartMethodAuraState(
      'thieu_lam_kim_chung_trao',
      afterWard,
      { currentHp: 1000, maxHp: 1000, currentMp: 200, maxMp: 200, currentWard: 150, externalWard: null },
      true,
      false,
      XINFA_DAO_MASTERY_LEVEL,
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

    const vdAura = buildRuntimeHeartMethodAuraState(
      'vo_dang_noi_dan_tam_phap',
      afterDodge,
      null,
      false,
      false,
      XINFA_DAO_MASTERY_LEVEL,
    )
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
      XINFA_DAO_MASTERY_LEVEL,
    )
    expect(bmAura?.scrollId).toBe('giang_ho_bac_minh_than_cong')
    expect(bmAura?.tier).toBe(5)
    expect(bmAura?.reactiveIntensity01).toBe(1)
    expect(bmAura?.reactivePulseSeq).toBe(3)
  })

  it('keeps SessionCoordinator live snapshot aura hidden across Root Lv 1..4 and reveals immediately upon reaching Dao (Lv 5)', () => {
    let wallMs = 1_765_000_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const session = new SessionCoordinator({ timeAuthority: clock })
    session.bootOrRestore()

    const slices = session.getDetachedSlices()
    slices.player.insightCurrent = 500_000
    slices.player.totalInsightGained = 500_000
    expect(session.restoreAndSettle({ version: 3, savedAtMs: wallMs, slices }, wallMs).restored).toBe(true)

    // Starter co_ban_noi_cong begins equipped at Root Lv 1 (So Khuy Mon Kinh) -> NO aura!
    expect(session.getSnapshot().player.heartMethodAura).toBeUndefined()

    // Upgrade cbnc_root through Lv 2, Lv 3, Lv 4 -> aura must stay hidden until Lv 5 (Dao)!
    for (const targetLv of [2, 3, 4, 5]) {
      const startRes = session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'start_node_learning',
        payload: { scrollId: 'co_ban_noi_cong', nodeId: 'cbnc_root' },
      })
      expect(startRes.ok, `start cbnc_root -> Lv${targetLv}`).toBe(true)

      wallMs += 7_200_000
      monoMs += 7_200_000
      const snap = session.stepFrame(1000)
      const rootLv =
        session.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)?.scrollGraphsById.co_ban_noi_cong
          ?.nodeLevels.cbnc_root ?? 0
      expect(rootLv).toBe(targetLv)

      if (targetLv < XINFA_DAO_MASTERY_LEVEL) {
        expect(snap.player.heartMethodAura).toBeUndefined()
      } else {
        expect(snap.player.heartMethodAura?.scrollId).toBe('co_ban_noi_cong')
      }
    }

    // Acquire and equip a second Heart Method at Root Lv 1 -> aura hides immediately, then reappears on re-equipping Dao scroll!
    expect(session.impartHeartMethodScroll('giang_ho_thien_nhan_quyet').ok).toBe(true)
    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'start_node_learning',
        payload: { scrollId: 'giang_ho_thien_nhan_quyet', nodeId: 'ghtn_root' },
      }).ok,
    ).toBe(true)
    wallMs += 7_200_000
    monoMs += 7_200_000
    session.stepFrame(1000)

    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_main_scroll',
        payload: { scrollId: 'giang_ho_thien_nhan_quyet' },
      }).ok,
    ).toBe(true)
    expect(session.getSnapshot().player.heartMethodAura).toBeUndefined()

    expect(
      session.dispatchKernelCommand({
        moduleId: XINFA_MODULE_ID,
        action: 'equip_main_scroll',
        payload: { scrollId: 'co_ban_noi_cong' },
      }).ok,
    ).toBe(true)
    expect(session.getSnapshot().player.heartMethodAura?.scrollId).toBe('co_ban_noi_cong')
  })
})
