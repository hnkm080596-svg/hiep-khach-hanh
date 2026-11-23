import { describe, expect, it } from 'vitest'
import {
  ALL_TALENTS_BY_ID,
  GREAT_WISDOM_TALENT_ID,
  ORDINARY_APTITUDE_TALENT_ID,
  STANDARD_TALENT_POOL_34,
} from '../../data/talents/talentPoolCatalog'
import type { ProgressionSlice } from '../contracts/progression'
import {
  pickPendingBreakthroughTalent,
  rollBreakthroughTalentChoices,
  rollStarterTalent,
  TalentRealtimeCombatState,
  transformOrdinaryAptitudeIfEligible,
} from './TalentSystem'

function makeProgression(): ProgressionSlice {
  return {
    equippedHeartMethods: { cultivationId: 'cultivation_vo_mon_basic', professionId: null },
    ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic'],
    ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
    ownedProfessionHeartMethodIds: ['profession_kim_thiet_tuong'],
    combatTechniqueProgress: { vo_mon_basic_kit: { level: 1, nodeLevels: {} } },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 0,
      unlockedMeridianIds: [],
      nineTurnsSteps: 0,
      fiveOrgansProgress: {},
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 0, successesToday: 0 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: false,
    breakthroughHistory: {},
  }
}

describe('TalentSystem: 34 equal-weight pool, Easter Egg transformation, and seconds combat runtime', () => {
  it('validates 34 equal-weight talents, transforms Tu Chat Binh Pham -> Dai Tri Nhuoc Ngu, and prioritizes profession cards', () => {
    expect(STANDARD_TALENT_POOL_34).toHaveLength(34)
    expect(STANDARD_TALENT_POOL_34.every((t) => t.weight === 1)).toBe(true)

    const prog = makeProgression()
    const starter = rollStarterTalent({
      progressionSlice: prog,
      catalog: {
        pool34: STANDARD_TALENT_POOL_34,
        ordinaryAptitudeId: ORDINARY_APTITUDE_TALENT_ID,
        greatWisdomId: GREAT_WISDOM_TALENT_ID,
        byId: ALL_TALENTS_BY_ID,
      },
      roll01: () => 0.05,
    })
    expect(starter.isOrdinaryAptitude).toBe(true)
    expect(prog.selectedTalentIds).toEqual([ORDINARY_APTITUDE_TALENT_ID])

    // Clearing standard breakthrough does not transform; equipment-suppressed transforms it.
    expect(
      transformOrdinaryAptitudeIfEligible(prog, ORDINARY_APTITUDE_TALENT_ID, GREAT_WISDOM_TALENT_ID, false),
    ).toBe(false)
    expect(
      transformOrdinaryAptitudeIfEligible(prog, ORDINARY_APTITUDE_TALENT_ID, GREAT_WISDOM_TALENT_ID, true),
    ).toBe(true)
    expect(prog.selectedTalentIds).toEqual([GREAT_WISDOM_TALENT_ID])

    const choices = rollBreakthroughTalentChoices({
      progressionSlice: prog,
      catalog: {
        pool34: STANDARD_TALENT_POOL_34,
        ordinaryAptitudeId: ORDINARY_APTITUDE_TALENT_ID,
        greatWisdomId: GREAT_WISDOM_TALENT_ID,
        byId: ALL_TALENTS_BY_ID,
      },
      activeProfessionElement: 'metal',
      roll01: () => 0.25,
    })
    expect(choices).toHaveLength(3)
    expect(choices.filter((id) => ALL_TALENTS_BY_ID.get(id)?.professionElement === 'metal')).toHaveLength(2)
    expect(pickPendingBreakthroughTalent(prog, choices[0]!)).toBe(true)
    expect(prog.pendingBreakthroughTalentChoices).toEqual([])
  })

  it('tracks real-time combat talents strictly in seconds with ICD and stack decay', () => {
    const state = new TalentRealtimeCombatState()
    const active = new Set(['khi_xuyen_kim_thach', 'lien_hoan_bat_tuyet', 'tat_phong_sau_vu', 'dap_tuyet_vo_ngan'])

    for (let i = 0; i < 4; i += 1) {
      state.recordPlayerHitLanded(active)
    }
    const bonus = state.consumeHitDamageBonuses(active, { targetHasSealsOrLowHp: false, playerHpFraction: 1 })
    expect(bonus.finalDamageBonus).toBeCloseTo(0.15, 4)
    expect(bonus.extraPenetration).toBeCloseTo(0.08, 4)

    state.recordPlayerKill(active)
    state.recordEvadeOrAgileSkill(active)
    expect(state.getDynamicStatModifiers().length).toBeGreaterThanOrEqual(3)

    // After 16 seconds all timed stacks expire cleanly.
    state.tick(16)
    expect(state.getDynamicStatModifiers()).toEqual([])
  })
})
