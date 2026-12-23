import { describe, expect, it } from 'vitest'
import { OfflineProgressSystem } from '../../../idle/OfflineProgressSystem'
import { createDefaultClockSlice } from '../../../../services/save/slices/clockSlice'
import { createDefaultCombatSlice } from '../../../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../../../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import {
  advanceSectEntryTrial,
  changeSectKillingIntent,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  isSectBranchNodeAllowed,
  performActiveSectDuty,
  settleOfflineSectHooks,
} from '../../MartialSectSystem'
import {
  evaluateShaolinPhatPhapGauge,
  shaolinPersistedStateSchema,
  thieuLamModule,
} from './thieuLamModule'

describe('Thieu Lam Sect Module (17B)', () => {
  it('validates Shaolin persisted state bounds strictly for tuc_gia <= 45 and xuat_gia <= 100', () => {
    const validTucGia = thieuLamModule.createDefaultState({ branch: 'tuc_gia' })
    expect(shaolinPersistedStateSchema.safeParse(validTucGia).success).toBe(true)

    expect(
      thieuLamModule.validatePersistedState({ ...validTucGia, phatPhapPoints: 46 }).ok,
    ).toBe(false)

    const validXuatGia = thieuLamModule.createDefaultState({ branch: 'xuat_gia' })
    expect(
      thieuLamModule.validatePersistedState({ ...validXuatGia, phatPhapPoints: 100 }).ok,
    ).toBe(true)
    expect(
      thieuLamModule.validatePersistedState({ ...validXuatGia, phatPhapPoints: 101 }).ok,
    ).toBe(false)
  })

  it('computes Phat Quang Ho The, Dieu Hoa, Le Khi Phan Phe, and Tu Bi Gioi accurately', () => {
    const xuatGia = thieuLamModule.createDefaultState({ branch: 'xuat_gia' })
    // 35 - 1*15 = +20 -> Phat Quang Ho The (>= +20, xuat_gia, satKhi=0, penance=0).
    const hoThe = evaluateShaolinPhatPhapGauge(xuatGia, 0, 1)
    expect(hoThe.stateId).toBe('phat_quang_ho_the')
    expect(hoThe.damageReductionFraction).toBeCloseTo(0.08, 4)
    expect(hoThe.critDamagePenaltyFraction).toBe(0.08)
    expect(hoThe.blocksAlcoholConsumables).toBe(true)
    expect(hoThe.blocksConvoyPk).toBe(true)

    const maxHoThe = evaluateShaolinPhatPhapGauge({ ...xuatGia, phatPhapPoints: 100 }, 0, 0)
    expect(maxHoThe.damageReductionFraction).toBeCloseTo(0.14, 4)

    // 35 - 2*15 = +5 -> Dieu Hoa.
    const dieuHoa = evaluateShaolinPhatPhapGauge(xuatGia, 0, 2)
    expect(dieuHoa.stateId).toBe('dieu_hoa')
    expect(dieuHoa.skillHpDrainFraction).toBe(0)

    // 35 - 4*15 = -25 -> Le Khi Phan Phe (excessTier=2 -> 4.5% HP drain, 70% healing).
    const backlash = evaluateShaolinPhatPhapGauge(xuatGia, 0, 4)
    expect(backlash.stateId).toBe('le_khi_phan_phe')
    expect(backlash.skillHpDrainFraction).toBeCloseTo(0.045, 4)
    expect(backlash.healingEffectivenessMultiplier).toBeCloseTo(0.7, 4)

    // tuc_gia avoids Tu Bi Gioi penalty, keeps dieu_hoa state, and earns 3%..6% righteous DR at margin >= 15.
    const tucGia = thieuLamModule.createDefaultState({ branch: 'tuc_gia' })
    tucGia.phatPhapPoints = 45
    const tucGiaSnap = evaluateShaolinPhatPhapGauge(tucGia, 0, 0)
    expect(tucGiaSnap.stateId).toBe('dieu_hoa')
    expect(tucGiaSnap.damageReductionFraction).toBeCloseTo(0.06, 4)
    expect(tucGiaSnap.critDamagePenaltyFraction).toBe(0)
    expect(tucGiaSnap.blocksAlcoholConsumables).toBe(false)
  })

  it('enforces branch rules, sat_phat node blocking, conversion purge, and satKhi penance + offline Dich Can Kinh decay', () => {
    const registry = createDefaultMartialSectRegistry()
    const player = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'thieu_lam', 3, 'tuc_gia')
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'thieu_lam',
        nowMs: 1_000,
      }).ok,
    ).toBe(true)

    // tuc_gia allows sat_phat branch nodes and blocks upper-tier passives.
    expect(isSectBranchNodeAllowed(sect, registry, 'tl_bn_sat_pierce')).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'unlock_sect_item',
        params: { itemId: 'tl_kim_chung_trao' },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }),
    ).toEqual({ ok: false, reason: 'upper_tier_xuat_gia_only' })

    // tuc_gia unlocks shaolin_kim_cang_pha_tran & equips it; adding satKhi freezes Tang Kinh Cac.
    expect(
      performActiveSectDuty({
        dutyId: 'unlock_sect_item',
        params: { itemId: 'shaolin_kim_cang_pha_tran' },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    progression.equippedHeartMethods.cultivationId = 'shaolin_kim_cang_pha_tran'

    changeSectKillingIntent(sect, registry, 1)
    expect((sect.sectStateById.thieu_lam as { tangKinhCacFrozen?: boolean }).tangKinhCacFrozen).toBe(
      true,
    )
    expect(
      performActiveSectDuty({
        dutyId: 'convert_to_xuat_gia',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }),
    ).toEqual({ ok: false, reason: 'sat_khi_must_be_zero' })

    // Penance clears satKhi & Tang Kinh Cac freeze; convert_to_xuat_gia purges Kim Cang Pha Tran.
    expect(
      performActiveSectDuty({
        dutyId: 'penance',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_500,
      }).ok,
    ).toBe(true)
    expect(sect.satKhi).toBe(0)

    expect(
      performActiveSectDuty({
        dutyId: 'convert_to_xuat_gia',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 3_000,
      }).ok,
    ).toBe(true)
    expect(sect.rankId).toBe('tl_sa_di')
    expect(progression.equippedHeartMethods.cultivationId).toBe('cultivation_vo_mon_basic')
    expect(isSectBranchNodeAllowed(sect, registry, 'tl_bn_sat_pierce')).toBe(false)

    // Weekly chore only once per UTC week bucket.
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 10 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 3_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 10 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 3_500,
      }),
    ).toEqual({ ok: false, reason: 'weekly_chore_already_done' })

    // Unlock & equip Dich Can Kinh and verify satKhi > 0 halves insight offline gain + burns Phat Phap slowly.
    performActiveSectDuty({
      dutyId: 'unlock_sect_item',
      params: { itemId: 'shaolin_dich_can_kinh' },
      playerSlice: player,
      progressionSlice: progression,
      sectSlice: sect,
      registry,
      wallNowMs: 4_000,
    })
    progression.equippedHeartMethods.cultivationId = 'shaolin_dich_can_kinh'

    const offline = new OfflineProgressSystem()
    const cleanClock = createDefaultClockSlice(0)
    const cleanReport = offline.settle(cleanClock, structuredClone(player), 3600_000, progression, {
      sectRegistry: registry,
      sectSlice: sect,
    })

    sect.satKhi = 2
    const guiltyClock = createDefaultClockSlice(0)
    const guiltyReport = offline.settle(guiltyClock, structuredClone(player), 3600_000, progression, {
      sectRegistry: registry,
      sectSlice: sect,
    })
    expect(guiltyReport.insightGained).toBeCloseTo(cleanReport.insightGained * 0.5, 2)

    const beforePoints = (sect.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints
    settleOfflineSectHooks(sect, registry, 28_800)
    const afterPoints = (sect.sectStateById.thieu_lam as { phatPhapPoints: number }).phatPhapPoints
    expect(afterPoints).toBeLessThanOrEqual(beforePoints)
    expect(afterPoints).toBeGreaterThanOrEqual(25)
    expect(evaluateActiveSectCombatGauge(sect, progression, registry).sectId).toBe('thieu_lam')
  })

  it('caps daily chant duty to once per UTC day and advances cleanly on the next UTC day', () => {
    const registry = createDefaultMartialSectRegistry()
    const player = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'thieu_lam', 3, 'xuat_gia')
    enrollIntoSect({ playerSlice: player, progressionSlice: progression, combatSlice: combat, sectSlice: sect, registry, sectId: 'thieu_lam', nowMs: 1_000 })

    const chantRes = performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 1_000 })
    expect(chantRes.ok).toBe(true)
    expect(chantRes.moodRecoveryDelta).toBe(20)
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 5_000 })).toEqual({ ok: false, reason: 'daily_chant_already_done' })
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 * 2 + 1_000 }).ok).toBe(true)
  })

  it('supports Shaolin sutra_chant_mood (15 Hoat Luc, +22/+16 Mood, 3/UTC day cap, +2 Dharma) and backward-compatible Save v3 schema', () => {
    const legacyState = thieuLamModule.createDefaultState({ branch: 'xuat_gia' }) as Record<string, unknown>
    delete legacyState.lastSutraChantMoodDayBucket
    delete legacyState.sutraChantMoodCountToday
    const validatedLegacy = shaolinPersistedStateSchema.safeParse(legacyState)
    expect(validatedLegacy.success).toBe(true)
    if (validatedLegacy.success) {
      expect(validatedLegacy.data.lastSutraChantMoodDayBucket).toBe(-1)
      expect(validatedLegacy.data.sutraChantMoodCountToday).toBe(0)
    }

    const registry = createDefaultMartialSectRegistry()
    const player = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'thieu_lam', 3, 'xuat_gia')
    enrollIntoSect({ playerSlice: player, progressionSlice: progression, combatSlice: combat, sectSlice: sect, registry, sectId: 'thieu_lam', nowMs: 1_000 })

    const day1 = 86_400_000 * 3 + 10_000
    expect(
      performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: { availableActivityEnergy: 14 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: day1,
      }),
    ).toEqual({ ok: false, reason: 'insufficient_activity_energy' })

    const contribBefore = sect.contribution
    for (let i = 0; i < 3; i += 1) {
      const res = performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: {},
        availableActivityEnergy: 60,
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: day1 + i * 1_000,
      })
      expect(res.ok).toBe(true)
      expect(res.activityEnergyCost).toBe(15)
      expect(res.moodRecoveryDelta).toBe(22)
      expect(res.contribution).toBe(contribBefore)
      expect(res.gauge?.sutraChantMood).toEqual({
        dailyUsed: i + 1,
        dailyCap: 3,
        hoatLucCost: 15,
        moodGain: 22,
      })
    }

    expect(
      performActiveSectDuty({
        dutyId: 'sutra_chant_mood',
        params: {},
        availableActivityEnergy: 60,
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: day1 + 5_000,
      }),
    ).toEqual({ ok: false, reason: 'daily_sutra_chant_mood_cap_reached' })

    // Next UTC day resets counter cleanly to 0/3 in both gauge snapshot and duty execution.
    const day2 = day1 + 86_400_000
    expect(evaluateActiveSectCombatGauge(sect, progression, registry, undefined, day2).sutraChantMood?.dailyUsed).toBe(0)
    const nextDayRes = performActiveSectDuty({
      dutyId: 'sutra_chant_mood',
      params: {},
      availableActivityEnergy: 30,
      playerSlice: player,
      progressionSlice: progression,
      sectSlice: sect,
      registry,
      wallNowMs: day2,
    })
    expect(nextDayRes.ok).toBe(true)
    expect(nextDayRes.gauge?.sutraChantMood?.dailyUsed).toBe(1)
  })
})
