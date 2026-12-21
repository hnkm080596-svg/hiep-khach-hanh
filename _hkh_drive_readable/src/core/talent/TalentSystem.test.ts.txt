// Unit tests verifying Breakthrough Talent purge (v3.2):
// - Zero Breakthrough Talent stat or realtime combat modifiers remain active.
// - Legacy saves containing selectedTalentIds / pendingBreakthroughTalentChoices load cleanly and strip them.

import { describe, expect, it } from 'vitest'
import type { ProgressionSlice } from '../contracts/progression'
import { progressionSliceValidator } from '../../services/save/slices/progressionSlice'
import {
  aggregateStaticTalentStatModifiers,
  buildLowHpTalentStatModifiers,
  TalentRealtimeCombatState,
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
    selectedTalentIds: ['liet_tam', 'thanh_thu'],
    pendingBreakthroughTalentChoices: ['hai_nap_bach_xuyen'],
    ordinaryAptitudeStarterSeedRolled: true,
    breakthroughHistory: {},
  }
}

describe('TalentSystem (v3.2 Breakthrough Talent purge)', () => {
  it('returns zero static and realtime modifiers even when legacy talent IDs are supplied', () => {
    const prog = makeProgression()
    expect(aggregateStaticTalentStatModifiers(prog)).toEqual([])
    expect(buildLowHpTalentStatModifiers(new Set(prog.selectedTalentIds), 0.2)).toEqual([])

    const state = new TalentRealtimeCombatState()
    const legacy = new Set(['khi_xuyen_kim_thach', 'lien_hoan_bat_tuyet', 'tat_phong_sau_vu', 'dap_tuyet_vo_ngan'])
    for (let i = 0; i < 4; i += 1) state.recordPlayerHitLanded(legacy)
    expect(state.consumeHitDamageBonuses(legacy, { targetHasSealsOrLowHp: true, playerHpFraction: 0.2 })).toEqual({
      finalDamageBonus: 0,
      extraPenetration: 0,
    })
    state.recordPlayerKill(legacy)
    state.recordEvadeOrAgileSkill(legacy)
    expect(state.getDynamicStatModifiers()).toEqual([])
    expect(state.peekArmorPenetration(legacy)).toBe(0)
    expect(state.getIncomingDamageMultiplier(legacy, 0.2)).toBe(1)
  })

  it('clears legacy selectedTalentIds and pendingBreakthroughTalentChoices cleanly on save load', () => {
    const raw = makeProgression()
    const restored = progressionSliceValidator.validate(raw)
    expect(restored.ok).toBe(true)
    expect(restored.value?.selectedTalentIds).toEqual([])
    expect(restored.value?.pendingBreakthroughTalentChoices).toEqual([])
  })
})
