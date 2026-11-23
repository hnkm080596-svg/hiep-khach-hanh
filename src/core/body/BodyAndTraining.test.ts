import { describe, expect, it } from 'vitest'
import {
  BODY_REFINEMENT_TIERS,
  EIGHT_MERIDIANS,
  FIVE_ORGANS_LIST,
  HIDDEN_BODY_TRIAL_TARGETS,
  TINH_HOA_BAO_THE_MATERIAL_ID,
} from '../../data/body/bodyProgressionCatalog'
import type { EquipmentSlice } from '../contracts/equipment'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import {
  advanceBodyRefinementTier,
  advanceHiddenBodyTrialStep,
  aggregateBodyStatModifiers,
  unlockMeridianNode,
} from './BodyProgressionSystem'
import { resolveNguCanTrainingAttempt } from './NguCanTrainingSystem'
import { applyQuanTheInsightStream, QUAN_THE_REQUIRED_INSIGHT, setQuanTheEnabled } from './QuanTheDiversion'

function makeSlices(): {
  playerSlice: PlayerSlice
  progressionSlice: ProgressionSlice
  equipmentSlice: EquipmentSlice
} {
  return {
    playerSlice: {
      realmId: 'innate',
      sectId: null,
      baseStats: { ...DEFAULT_FIVE_BASE_STATS, strength: 15 },
      insightCurrent: 2000,
      totalInsightGained: 100_000,
      combatExp: 0,
      professionExp: 0,
      chuThienRemainderSeconds: 0,
      insightPerSecondBase: 1,
      staminaCurrent: 200,
      staminaMax: 480,
      staminaLastRefillMs: 0,
      spritePackId: 'vo_mon_nam_ba026',
    },
    progressionSlice: {
      equippedHeartMethods: { cultivationId: 'cultivation_vo_mon_basic', professionId: null },
      ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic'],
      ownedCombatHeartMethodIds: ['vo_mon_basic_kit'],
      ownedProfessionHeartMethodIds: [],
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
    equipmentSlice: {
      silver: 0,
      slotEnhanceLevels: { weapon: 0, helmet: 0, armor: 0, boots: 0, ring: 0, necklace: 0, mount: 0 },
      equipped: {},
      bag: [],
      overflowQueue: [],
      materials: { [TINH_HOA_BAO_THE_MATERIAL_ID]: 5 },
      ownedGems: {},
    },
  }
}

describe('BodyProgression, Quan The Diversion, and Ngu Can WWM Training', () => {
  it('enforces Quan The default OFF and 40% diversion when ON without blocking insight when OFF', () => {
    const { progressionSlice } = makeSlices()
    const offRes = applyQuanTheInsightStream(progressionSlice, 1000)
    expect(offRes.divertedInsight).toBe(0)
    expect(offRes.netInsight).toBe(1000)

    setQuanTheEnabled(progressionSlice, true)
    const onRes = applyQuanTheInsightStream(progressionSlice, 1000)
    expect(onRes.divertedInsight).toBe(400)
    expect(onRes.netInsight).toBe(600)

    // Completing Quan The unlocks Innate Hidden Extreme Body Realm and auto-disables switch.
    const doneRes = applyQuanTheInsightStream(progressionSlice, QUAN_THE_REQUIRED_INSIGHT * 3)
    expect(doneRes.completedNow).toBe(true)
    expect(progressionSlice.completedHiddenBodyRealms).toContain('innate')
    expect(progressionSlice.bodyChapters.quanTheEnabled).toBe(false)
  })

  it('enforces WWM stamina law (deduct strictly on awarded) and 5/day UTC quota with 10x realm scale', () => {
    const { playerSlice, progressionSlice } = makeSlices()
    const dayMs = 1_700_000_000_000

    for (const status of ['practice', 'failed', 'expired'] as const) {
      const res = resolveNguCanTrainingAttempt({
        playerSlice,
        progressionSlice,
        gameId: 'strength_stone',
        statKey: 'strength',
        staminaCost: 40,
        baseGainAtPostnatal: 0.4,
        outcomeStatus: status,
        wallNowMs: dayMs,
      })
      expect(res.staminaDeducted).toBe(0)
      expect(res.statGained).toBe(0)
    }
    expect(playerSlice.staminaCurrent).toBe(200)

    // Innate realmIndex=1 scales base 0.4 * 10 = 4.0 strength.
    const awarded = resolveNguCanTrainingAttempt({
      playerSlice,
      progressionSlice,
      gameId: 'strength_stone',
      statKey: 'strength',
      staminaCost: 40,
      baseGainAtPostnatal: 0.4,
      outcomeStatus: 'awarded',
      wallNowMs: dayMs,
    })
    expect(awarded.status).toBe('awarded')
    expect(awarded.staminaDeducted).toBe(40)
    expect(awarded.statGained).toBe(4)
    expect(playerSlice.baseStats.strength).toBe(19)
    expect(playerSlice.staminaCurrent).toBe(160)
  })

  it('advances Body chapters, 8 meridians at exact sub-tiers, and hidden extreme body trials', () => {
    const { playerSlice, progressionSlice, equipmentSlice } = makeSlices()
    expect(
      advanceBodyRefinementTier({
        playerSlice,
        progressionSlice,
        nextTierInsightCost: BODY_REFINEMENT_TIERS[0]!.insightCost,
      }).ok,
    ).toBe(true)

    const xun = EIGHT_MERIDIANS[2]!
    expect(xun.requiredSubTier).toBe(4)
    expect(
      unlockMeridianNode({
        playerSlice,
        progressionSlice,
        equipmentSlice,
        meridianId: xun.meridianId,
        requiredSubTier: xun.requiredSubTier,
        materialId: TINH_HOA_BAO_THE_MATERIAL_ID,
        materialCost: xun.materialCost,
        insightCost: xun.insightCost,
        currentSubTier: 3,
      }).reason,
    ).toBe('sub_tier_too_low')

    expect(
      unlockMeridianNode({
        playerSlice,
        progressionSlice,
        equipmentSlice,
        meridianId: xun.meridianId,
        requiredSubTier: xun.requiredSubTier,
        materialId: TINH_HOA_BAO_THE_MATERIAL_ID,
        materialCost: xun.materialCost,
        insightCost: xun.insightCost,
        currentSubTier: 4,
      }).ok,
    ).toBe(true)

    for (let i = 0; i < HIDDEN_BODY_TRIAL_TARGETS.postnatal; i += 1) {
      advanceHiddenBodyTrialStep({
        progressionSlice,
        realmId: 'postnatal',
        targetSteps: HIDDEN_BODY_TRIAL_TARGETS.postnatal,
      })
    }
    expect(progressionSlice.completedHiddenBodyRealms).toContain('postnatal')

    const mods = aggregateBodyStatModifiers({
      progressionSlice,
      refinementTiers: BODY_REFINEMENT_TIERS,
      meridians: EIGHT_MERIDIANS,
      organs: FIVE_ORGANS_LIST,
    })
    expect(mods.some((m) => m.stat === 'critRating')).toBe(true)
  })
})
