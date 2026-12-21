import { describe, expect, it } from 'vitest'
import {
  COMBAT_HEART_METHODS,
  CULTIVATION_HEART_METHODS,
  PROFESSION_HEART_METHODS,
} from '../../data/heart-methods/heartMethodsCatalog'
import type { ProgressionSlice } from '../contracts/progression'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import {
  equipCombatHeartMethodBox,
  equipCultivationHeartMethod,
  switchProfessionHeartMethod,
  upgradeCombatHeartMethodLevel,
} from './HeartMethodSystem'

function makeSlices(): {
  playerSlice: PlayerSlice
  combatSlice: CombatSlice
  progressionSlice: ProgressionSlice
} {
  return {
    playerSlice: {
      realmId: 'innate',
      sectId: null,
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 18 },
      insightCurrent: 400,
      totalInsightGained: 100_000,
      combatExp: 300,
      professionExp: 0,
      chuThienRemainderSeconds: 0,
      insightPerSecondBase: 1,
      staminaCurrent: 480,
      staminaMax: 480,
      staminaLastRefillMs: 0,
      spritePackId: 'vo_mon_nam_ba026',
    },
    combatSlice: {
      equippedCombatKitId: 'vo_mon_basic_kit',
      skillLevels: { vo_mon_tam_bo_quyen: 1 },
      autoCombatEnabled: false,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 1,
    },
    progressionSlice: {
      equippedHeartMethods: { cultivationId: 'cultivation_vo_mon_basic', professionId: null },
      ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic', 'cultivation_thanh_phong_tho_nap'],
      ownedCombatHeartMethodIds: ['vo_mon_basic_kit', 'thanh_phong_kiem_quyet'],
      ownedProfessionHeartMethodIds: [
        'profession_kim_thiet_tuong',
        'profession_thuy_y_su',
      ],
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
    },
  }
}

describe('HeartMethodSystem: 3-slot switching, single combatKit authority, weekly profession cooldown', () => {
  it('switches cultivation without erasing prior Ngu Can and levels/switches combat boxes cleanly', () => {
    const { playerSlice, combatSlice, progressionSlice } = makeSlices()
    const nextCult = CULTIVATION_HEART_METHODS[1]!
    expect(equipCultivationHeartMethod({ playerSlice, progressionSlice, method: nextCult }).ok).toBe(true)
    expect(playerSlice.baseStats.strength).toBe(18)
    expect(playerSlice.insightPerSecondBase).toBe(nextCult.insightPerSecond)

    const swordBox = COMBAT_HEART_METHODS[1]!
    expect(equipCombatHeartMethodBox({ playerSlice, combatSlice, progressionSlice, combatBox: swordBox }).ok).toBe(true)
    expect(combatSlice.equippedCombatKitId).toBe('thanh_phong_kiem_quyet')

    const lvlUp = upgradeCombatHeartMethodLevel({
      playerSlice,
      combatSlice,
      progressionSlice,
      combatBox: swordBox,
    })
    expect(lvlUp.ok).toBe(true)
    expect(progressionSlice.combatTechniqueProgress['thanh_phong_kiem_quyet']?.level).toBe(2)
    expect(combatSlice.skillLevels['thanh_phong_kiem_thuc']).toBe(2)
  })

  it('enforces single active Wu Xing profession with utcWeekBucket weekly cooldown', () => {
    const { progressionSlice } = makeSlices()
    const smith = PROFESSION_HEART_METHODS[0]!
    const healer = PROFESSION_HEART_METHODS[2]!
    const week0Ms = 1_700_000_000_000

    // Adopting first profession from null starts active profession cleanly.
    expect(switchProfessionHeartMethod({ progressionSlice, professionMethod: smith, wallNowMs: week0Ms }).ok).toBe(true)
    // Switching to healer consumes this UTC week's switch allowance.
    expect(
      switchProfessionHeartMethod({
        progressionSlice,
        professionMethod: healer,
        wallNowMs: week0Ms + 3_600_000,
      }).ok,
    ).toBe(true)

    // Switching again in the same UTC week is blocked.
    const sameWeek = switchProfessionHeartMethod({
      progressionSlice,
      professionMethod: smith,
      wallNowMs: week0Ms + 86_400_000,
    })
    expect(sameWeek.ok).toBe(false)
    expect(sameWeek.reason).toBe('weekly_cooldown_active')

    // Advancing 7 days clears the weekly switch lock while preserving healer progress.
    const nextWeek = switchProfessionHeartMethod({
      progressionSlice,
      professionMethod: smith,
      wallNowMs: week0Ms + 7 * 86_400_000,
    })
    expect(nextWeek.ok).toBe(true)
    expect(progressionSlice.equippedHeartMethods.professionId).toBe(smith.id)
    expect(progressionSlice.professionTechniqueProgress[healer.id]).toBeDefined()
  })
})
