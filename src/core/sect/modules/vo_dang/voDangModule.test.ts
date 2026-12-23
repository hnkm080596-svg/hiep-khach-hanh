// Unit and Rule A13 behavioral tests for Sect #2 Vo Dang Phai.

import { describe, expect, it } from 'vitest'
import { createDefaultCombatSlice } from '../../../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../../../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import {
  advanceSectEntryTrial,
  betraySect,
  changeSectKillingIntent,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  leaveSectLawfully,
  performActiveSectDuty,
  settleOfflineSectHooks,
} from '../../MartialSectSystem'
import { VO_DANG_COMBAT_BOXES, VO_DANG_CULTIVATION_METHODS, VO_DANG_PASSIVES } from './voDangCatalog'
import {
  voDangModule,
  voDangPersistedStateSchema,
  type VoDangPersistedState,
} from './voDangModule'

describe('Vo Dang Phai (Sect #2, Earth, Orthodox)', () => {
  it('enrolls without branches, leaves alcohol/convoy unlocked, and isolates 2 cultivation, 3 boxes, 6 passives', () => {
    const registry = createDefaultMartialSectRegistry()
    expect(registry.listRegisteredIds()).toContain('vo_dang')
    expect(VO_DANG_CULTIVATION_METHODS).toHaveLength(2)
    expect(VO_DANG_COMBAT_BOXES).toHaveLength(3)
    expect(VO_DANG_PASSIVES).toHaveLength(6)

    const sectSlice = createDefaultSectSlice()
    const playerSlice = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()

    advanceSectEntryTrial(sectSlice, registry, 'vo_dang', 3)
    const res = enrollIntoSect({
      sectId: 'vo_dang',
      starterCombatKitId: 'wudang_thai_cuc_vo_chieu',
      sectSlice,
      playerSlice,
      progressionSlice: progression,
      combatSlice: combat,
      registry,
      nowMs: 1_000,
    })

    expect(res.ok).toBe(true)
    expect(res.rankId).toBe('wd_ngoai_son_de_tu')
    expect(res.gauge?.blocksAlcoholConsumables).toBe(false)
    expect(res.gauge?.blocksConvoyPk).toBe(false)
    expect(progression.ownedCultivationHeartMethodIds).toContain('wudang_cuu_duong')
    expect(progression.ownedCombatHeartMethodIds).toContain('wudang_thai_cuc_vo_chieu')
  })

  it('tracks Thuan Duong Vo Cuc purity up to realm caps, shatters cleanly on satKhi > 0, and supports SectPanel duties + lawful exit', () => {
    const registry = createDefaultMartialSectRegistry()
    const sectSlice = createDefaultSectSlice()
    const playerSlice = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()

    advanceSectEntryTrial(sectSlice, registry, 'vo_dang', 3)
    enrollIntoSect({
      sectId: 'vo_dang',
      sectSlice,
      playerSlice,
      progressionSlice: progression,
      combatSlice: combat,
      registry,
      nowMs: 1_000,
    })

    // Unlock Thuan Duong Vo Cuc and secondary box/passive via SectPanel duty ID.
    expect(
      performActiveSectDuty({
        dutyId: 'unlock_sect_item',
        params: { itemId: 'wudang_thuan_duong_vo_cuc' },
        playerSlice,
        progressionSlice: progression,
        sectSlice,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)

    // Without Thuan Duong Vo Cuc equipped: offline settlement does NOT increment purity.
    settleOfflineSectHooks(sectSlice, registry, 28_800, {
      cultivationId: 'wudang_cuu_duong',
      satKhi: 0,
      realmId: 'postnatal',
    })
    const state = sectSlice.sectStateById.vo_dang as VoDangPersistedState
    expect(state.cleanPerfectChuThienCount).toBe(0)

    // 1x 8h Chu Thien (count=1, hiep=0) stays in dieu_hoa (2% DR) before reaching highHarmony (>=2 or hiep>=35).
    settleOfflineSectHooks(sectSlice, registry, 28_800, {
      cultivationId: 'wudang_thuan_duong_vo_cuc',
      satKhi: 0,
      realmId: 'postnatal',
    })
    expect(state.cleanPerfectChuThienCount).toBe(1)
    const earlyGauge = evaluateActiveSectCombatGauge(sectSlice, progression, registry)
    expect(earlyGauge.stateId).toBe('dieu_hoa')
    expect(earlyGauge.damageReductionFraction).toBeCloseTo(0.02, 4)

    // Further 5x 8h settled on postnatal clamps cleanly at postnatal cap (3) -> phat_quang_ho_the (<= 12% DR cap).
    settleOfflineSectHooks(sectSlice, registry, 28_800 * 5, {
      cultivationId: 'wudang_thuan_duong_vo_cuc',
      satKhi: 0,
      realmId: 'postnatal',
    })
    expect(state.cleanPerfectChuThienCount).toBe(3)
    const highGauge = evaluateActiveSectCombatGauge(sectSlice, progression, registry)
    expect(highGauge.stateId).toBe('phat_quang_ho_the')
    expect(highGauge.damageReductionFraction).toBeGreaterThan(0.04)
    expect(highGauge.damageReductionFraction).toBeLessThanOrEqual(0.12)

    // Weekly chore + mountain patrol duties boost contribution & hiepNghiaTam.
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 1 },
        playerSlice,
        progressionSlice: progression,
        sectSlice,
        registry,
        wallNowMs: 3_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'patrol_mountain',
        params: {},
        playerSlice,
        progressionSlice: progression,
        sectSlice,
        registry,
        wallNowMs: 4_000,
      }).ok,
    ).toBe(true)
    expect(state.hiepNghiaTam).toBe(35)
    expect(sectSlice.contribution).toBe(145)

    // Acquiring satKhi > 0 shatters cleanPerfectChuThienCount -> 0 and locks gauge to le_khi_phan_phe.
    changeSectKillingIntent(sectSlice, registry, 2)
    expect(state.cleanPerfectChuThienCount).toBe(0)
    expect(state.taoHeartShattered).toBe(true)
    expect(state.satKhiOffenseCount).toBe(1)
    expect(evaluateActiveSectCombatGauge(sectSlice, progression, registry).stateId).toBe('le_khi_phan_phe')
    expect(
      voDangModule.validatePersistedState({ ...state, cleanPerfectChuThienCount: 2 }).ok,
    ).toBe(false)

    // Penance clears satKhi & restores taoHeart; Chan Vo That Tiet trial allows clean exit vs betrayal.
    expect(
      performActiveSectDuty({
        dutyId: 'penance',
        params: {},
        playerSlice,
        progressionSlice: progression,
        sectSlice,
        registry,
        wallNowMs: 5_000,
      }).ok,
    ).toBe(true)
    expect(sectSlice.satKhi).toBe(0)
    expect(state.taoHeartShattered).toBe(false)

    expect(leaveSectLawfully({ playerSlice, progressionSlice: progression, combatSlice: combat, sectSlice, registry }).ok).toBe(false)
    expect(
      performActiveSectDuty({
        dutyId: 'clear_lawful_exit',
        params: {},
        playerSlice,
        progressionSlice: progression,
        sectSlice,
        registry,
        wallNowMs: 6_000,
      }).ok,
    ).toBe(true)
    expect(leaveSectLawfully({ playerSlice, progressionSlice: progression, combatSlice: combat, sectSlice, registry }).ok).toBe(true)

    // Re-enroll with betrayed sect barred check.
    const s2 = createDefaultSectSlice()
    const p2 = createDefaultPlayerSlice(0)
    const pr2 = createDefaultProgressionSlice()
    const c2 = createDefaultCombatSlice()
    advanceSectEntryTrial(s2, registry, 'vo_dang', 3)
    enrollIntoSect({ sectId: 'vo_dang', sectSlice: s2, playerSlice: p2, progressionSlice: pr2, combatSlice: c2, registry, nowMs: 100 })
    const b = betraySect({ playerSlice: p2, progressionSlice: pr2, combatSlice: c2, sectSlice: s2, registry, nowMs: 200, reason: 'voluntary' })
    expect(b.ok).toBe(true)
    expect(s2.lockedSectHeartMethodIds).toContain('wudang_cuu_duong')
  })

  it('caps daily chant duty to once per UTC day and resets on next UTC day', () => {
    const registry = createDefaultMartialSectRegistry()
    const sectSlice = createDefaultSectSlice()
    const playerSlice = createDefaultPlayerSlice(0)
    const progressionSlice = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()

    advanceSectEntryTrial(sectSlice, registry, 'vo_dang', 3)
    enrollIntoSect({ sectId: 'vo_dang', sectSlice, playerSlice, progressionSlice, combatSlice: combat, registry, nowMs: 1_000 })

    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice, progressionSlice, sectSlice, registry, wallNowMs: 86_400_000 + 1_000 }).ok).toBe(true)
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice, progressionSlice, sectSlice, registry, wallNowMs: 86_400_000 + 5_000 })).toEqual({ ok: false, reason: 'daily_chant_already_done' })
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice, progressionSlice, sectSlice, registry, wallNowMs: 86_400_000 * 2 + 1_000 }).ok).toBe(true)
  })

  it('wires all 3 handcrafted Vo Dang Combat Boxes with Earth element, weapon qualifications, and floating_back_swords stance mode', () => {
    const [box1, box2, box3] = VO_DANG_COMBAT_BOXES
    expect(box1?.id).toBe('wudang_thai_cuc_vo_chieu')
    expect(box1?.archetype).toBe('sword')
    expect(box1?.weaponQualification).toBe('sword')
    expect(box1?.skills.map((s) => s.skillId)).toEqual([
      'nhieu_chi_nhu_kiem',
      'luu_van_ho_than_khi',
      'luu_van_kiem_bo',
      'pha_chieu_vo_nga',
    ])

    expect(box2?.id).toBe('wudang_luong_nghi_hoa_kinh')
    expect(box2?.archetype).toBe('body')
    expect(box2?.weaponQualification).toBe('fist')
    expect(box2?.skills.map((s) => s.skillId)).toEqual([
      'di_hoa_khieu_khich',
      'am_duong_dong_hien',
      'bat_quai_luc_thap_tu_chuong',
    ])
    expect(box2?.parryCounterSkills?.map((s) => s.skillId)).toEqual(['thai_cuc_hoa_kinh'])

    expect(box3?.id).toBe('wudang_chan_vo_that_tiet')
    expect(box3?.archetype).toBe('sword')
    expect(box3?.weaponQualification).toBe('sword')
    expect(box3?.stanceVisualMode).toBe('floating_back_swords')
    expect(box3?.skills.map((s) => s.skillId)).toEqual([
      'lang_khong_luc_kiem_chi',
      'chan_vo_thien_kiem_lac',
      'dap_hac_trich_tinh',
      'chan_vo_bat_quai_tuong',
    ])

    for (const box of VO_DANG_COMBAT_BOXES) {
      for (const sk of box.skills) {
        expect(sk.element).toBe('earth')
      }
    }
  })

  it('supports Vo Dang sutra_chant_mood (15 Hoat Luc, +20 Mood, 3/UTC day cap, +4 hiepNghiaTam) and backward-compatible Save v3 schema', () => {
    const legacyState = voDangModule.createDefaultState({ starterBoxId: 'wudang_thai_cuc_vo_chieu' }) as Record<
      string,
      unknown
    >
    delete legacyState.lastSutraChantMoodDayBucket
    delete legacyState.sutraChantMoodCountToday
    const validatedLegacy = voDangPersistedStateSchema.safeParse(legacyState)
    expect(validatedLegacy.success).toBe(true)
    if (validatedLegacy.success) {
      expect(validatedLegacy.data.lastSutraChantMoodDayBucket).toBe(-1)
      expect(validatedLegacy.data.sutraChantMoodCountToday).toBe(0)
    }

    const registry = createDefaultMartialSectRegistry()
    const playerSlice = createDefaultPlayerSlice(0)
    const progressionSlice = createDefaultProgressionSlice()
    const combatSlice = createDefaultCombatSlice()
    const sectSlice = createDefaultSectSlice()

    advanceSectEntryTrial(sectSlice, registry, 'vo_dang', 3)
    enrollIntoSect({
      playerSlice,
      progressionSlice,
      combatSlice,
      sectSlice,
      registry,
      sectId: 'vo_dang',
      nowMs: 1_000,
    })

    const day1 = 86_400_000 * 3 + 10_000
    expect(
      performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: { availableActivityEnergy: 14 },
        playerSlice,
        progressionSlice,
        sectSlice,
        registry,
        wallNowMs: day1,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_activity_energy' })

    const contribBefore = sectSlice.contribution
    for (let i = 0; i < 3; i += 1) {
      const res = performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: {},
        availableActivityEnergy: 60,
        playerSlice,
        progressionSlice,
        sectSlice,
        registry,
        wallNowMs: day1 + i * 1_000,
      })
      expect(res.ok).toBe(true)
      expect(res.activityEnergyCost).toBe(15)
      expect(res.moodRecoveryDelta).toBe(20)
      expect(res.contribution).toBe(contribBefore)
      expect(res.gauge?.sutraChantMood).toEqual({
        dailyUsed: i + 1,
        dailyCap: 3,
        hoatLucCost: 15,
        moodGain: 20,
      })
    }

    const stateAfter = sectSlice.sectStateById.vo_dang as VoDangPersistedState
    expect(stateAfter.hiepNghiaTam).toBe(12)

    expect(
      performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: {},
        availableActivityEnergy: 60,
        playerSlice,
        progressionSlice,
        sectSlice,
        registry,
        wallNowMs: day1 + 5_000,
      }),
    ).toEqual({ ok: false, reason: 'daily_sutra_chant_mood_cap_reached' })

    const day2 = day1 + 86_400_000
    expect(evaluateActiveSectCombatGauge(sectSlice, progressionSlice, registry, undefined, day2).sutraChantMood?.dailyUsed).toBe(0)
    const nextDayRes = performActiveSectDuty({
      dutyId: 'sutra_chant_mood',
      params: {},
      availableActivityEnergy: 30,
      playerSlice,
      progressionSlice,
      sectSlice,
      registry,
      wallNowMs: day2,
    })
    expect(nextDayRes.ok).toBe(true)
    expect(nextDayRes.gauge?.sutraChantMood?.dailyUsed).toBe(1)
  })
})
