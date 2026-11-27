// @vitest-environment jsdom
import { createApp, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import type { ProgressionSlice } from '@/core/contracts/progression'
import en from '@/locales/en.json'
import vi from '@/locales/vi.json'
import { COMBAT_HEART_METHODS } from '@/data/heart-methods/combatHeartMethodBoxes'
import CharacterProgressionPanel from './CharacterProgressionPanel.vue'
import HeartMethodCombatTab from './HeartMethodCombatTab.vue'
import HeartMethodPanel from './HeartMethodPanel.vue'

function mountPanel(component: Component, props: Record<string, unknown>) {
  const i18n = createI18n({ legacy: false, locale: 'vi', fallbackLocale: 'en', messages: { vi, en } })
  const host = document.createElement('div')
  const app = createApp(component, props).use(i18n)
  app.mount(host)
  return { host, unmount: () => app.unmount() }
}

function makeSampleProgression(): ProgressionSlice {
  return {
    equippedHeartMethods: { cultivationId: 'hm_cult_base', professionId: null },
    ownedCultivationHeartMethodIds: ['hm_cult_base'],
    ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
    ownedProfessionHeartMethodIds: [],
    combatTechniqueProgress: { vo_mon_basic_kit: { level: 1, nodeLevels: {} } },
    professionTechniqueProgress: {},
    unlockedPassiveIds: [],
    equippedPassiveIds: [],
    lastProfessionSwitchWeekBucket: -1,
    completedHiddenBodyRealms: [],
    bodyChapters: {
      refinementTier: 2,
      unlockedMeridianIds: ['m1'],
      nineTurnsSteps: 3,
      fiveOrgansProgress: { heart: 1 },
      quanTheEnabled: false,
      quanTheProgress: 0,
      hiddenExtremeProgress: {},
    },
    nguCanTrainingDaily: { utcDayBucket: 1, successesToday: 1 },
    selectedTalentIds: [],
    pendingBreakthroughTalentChoices: [],
    ordinaryAptitudeStarterSeedRolled: true,
    breakthroughHistory: {},
  }
}

describe('M2 progression Vue panels', () => {
  it('mounts HeartMethodPanel with 3 fixed tabs and renders 2-decimal Ngu Can stats in CharacterProgressionPanel', () => {
    const prog = makeSampleProgression()
    const mountedA = mountPanel(HeartMethodPanel, {
      progression: prog,
      equippedCombatKitId: 'vo_mon_basic_kit',
      playerRealmId: 'innate',
      playerSectId: null,
      insightPool: 120,
      projectedCombatExp: 40,
      professionExp: 0,
      offlineMaxHours: 8,
      cultivationDefs: [],
      combatDefs: [],
      professionDefs: [],
      passiveDefs: [],
      professionCooldownDaysLeft: 0,
    })
    expect(mountedA.host.querySelector('[data-testid="hm-tab-cultivation"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="hm-tab-combat"]')).not.toBeNull()
    expect(mountedA.host.querySelector('[data-testid="hm-tab-profession"]')).not.toBeNull()
    mountedA.unmount()

    const mountedB = mountPanel(CharacterProgressionPanel, {
      baseStats: { strength: 12.34, dexterity: 10.5, intelligence: 10, attunement: 11.25, vitality: 10.05 },
      effectiveStatCap: 20,
      progression: prog,
      breakthroughEligibility: {
        currentRealmId: 'postnatal',
        nextRealmId: 'innate',
        subTier: 12,
        eligibleStandard: true,
        eligibleExtreme: false,
        staminaCost: 0,
        missingInsight: 0,
      },
      talentDefs: [],
    })
    expect(mountedB.host.querySelector('[data-testid="stat-strength"]')?.textContent).toBe('12.34')
    expect(mountedB.host.querySelector('[data-testid="stat-vitality"]')?.textContent).toBe('10.05')
    mountedB.unmount()
  })

  it('keeps Da Cau Quyen mastery hidden below 100 punches and reveals Khai Ngo and Thai Huyen hook at thresholds', () => {
    const baseProps = {
      equippedCombatKitId: 'vo_mon_basic_kit',
      playerRealmId: 'postnatal',
      insightPool: 0,
      projectedCombatExp: 0,
      combatDefs: COMBAT_HEART_METHODS,
      passiveDefs: [],
    }
    const pHidden = makeSampleProgression()
    pHidden.daCauQuyen = { punchCount: 99, tatteredPageForfeited: false, thaiHuyenQuestHookUnlocked: false }
    const mHidden = mountPanel(HeartMethodCombatTab, { ...baseProps, progression: pHidden })
    expect(mHidden.host.querySelector('[data-testid="da-cau-mastery-card"]')).toBeNull()
    mHidden.unmount()

    const pDiscovered = makeSampleProgression()
    pDiscovered.daCauQuyen = { punchCount: 100, tatteredPageForfeited: false, thaiHuyenQuestHookUnlocked: false }
    const mDisc = mountPanel(HeartMethodCombatTab, { ...baseProps, progression: pDiscovered })
    expect(mDisc.host.querySelector('[data-testid="da-cau-mastery-card"]')).not.toBeNull()
    expect(mDisc.host.querySelector('[data-testid="da-cau-thai-huyen-hook"]')).toBeNull()
    mDisc.unmount()

    const pHook = makeSampleProgression()
    pHook.daCauQuyen = { punchCount: 9_999, tatteredPageForfeited: false, thaiHuyenQuestHookUnlocked: true }
    const mHook = mountPanel(HeartMethodCombatTab, { ...baseProps, progression: pHook })
    expect(mHook.host.querySelector('[data-testid="da-cau-thai-huyen-hook"]')).not.toBeNull()
    mHook.unmount()
  })
})
