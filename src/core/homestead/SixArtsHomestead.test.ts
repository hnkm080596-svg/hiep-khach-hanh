// Unit tests for Unified 6 Six Arts (0..200), Homestead 3D (Lv 1..12, 4 Hermit Scrolls,
// debit-on-harvest, 0 auto-harvest offline), homesteadExportQuota, and 100% PvE Escort (v3.1.1).

import { describe, expect, it } from 'vitest'
import { GameKernel } from '../kernel/GameKernel'
import {
  computeMasteredSixArtsWuXingBonus,
  evaluateSixArtCraftCompletion,
  gainSixArtExp,
  resolveSixArtRequiredTier,
  resolveSixArtTierProgress,
} from '../six-arts/SixArtsSystem'
import {
  claimCoopHomesteadVisitReward,
  completePveConvoy,
  consumeDailyGardenRun,
  consumeDailyMiningRun,
  consumeHomesteadExportQuota,
  createInitialSixArtsHomesteadState,
  DAILY_GARDEN_MINIGAME_CAP,
  DAILY_HOMESTEAD_EXPORT_SILVER_CAP,
  DAILY_MINING_MINIGAME_CAP,
  DAILY_PVE_CONVOY_CAP,
  GARDEN_MINIGAME_HOAT_LUC_COST,
  isTravelBlockedByPveConvoy,
  MINING_MINIGAME_HOAT_LUC_COST,
  normalizeHomesteadPlots,
  startPveConvoy,
  stripGhostHermitScrollIds,
  upgradeHomesteadLevel,
} from './HomesteadSystem'
import {
  createSixArtsHomesteadFeatureModule,
  SIX_ARTS_HOMESTEAD_MODULE_ID,
} from './SixArtsHomesteadModule'

describe('SixArtsHomestead & 100% PvE Escort (v3.1.1, Ch. #14 & #20)', () => {
  it('enforces empty legacy plots, zero ghost hermit scrolls, zero island level, and 6/UTC day Match-2 / Match-3 quotas', () => {
    const startMs = 20 * 86_400_000
    const state = createInitialSixArtsHomesteadState(startMs)

    expect(state.plots).toEqual([])
    expect(upgradeHomesteadLevel({ state, availableSilver: 100_000 })).toMatchObject({
      ok: false,
      reason: 'island_has_no_level',
      silverSpent: 0,
    })

    // Legacy ghost an_si_* hermit scrolls and old fixed plot arrays are stripped cleanly on normalize.
    expect(stripGhostHermitScrollIds(['an_si_ngu_phu', 'an_si_doc_thu'])).toEqual([])
    expect(
      normalizeHomesteadPlots([
        { plotId: 'plot_1', cropId: 'linh_chi_thao', plantedAtMs: 100, completesAtMs: 500, harvestActivityCost: 12 },
        { plotId: 'plot_2', cropId: null, plantedAtMs: 0, completesAtMs: 0, harvestActivityCost: 0 },
      ]),
    ).toEqual([])

    // Insufficient Activity Energy blocks debiting without incrementing daily runs.
    expect(consumeDailyGardenRun({ state, availableActivityEnergy: GARDEN_MINIGAME_HOAT_LUC_COST - 1, nowMs: startMs }).reason).toBe(
      'insufficient_activity_energy',
    )
    expect(consumeDailyMiningRun({ state, availableActivityEnergy: MINING_MINIGAME_HOAT_LUC_COST - 1, nowMs: startMs }).reason).toBe(
      'insufficient_activity_energy',
    )

    // Enforces 6/UTC day caps for Garden Match-2 & Mining Match-3, then resets cleanly on next UTC day.
    for (let i = 0; i < DAILY_GARDEN_MINIGAME_CAP; i += 1) {
      expect(consumeDailyGardenRun({ state, availableActivityEnergy: 240, nowMs: startMs }).ok).toBe(true)
    }
    expect(consumeDailyGardenRun({ state, availableActivityEnergy: 240, nowMs: startMs }).reason).toBe('daily_garden_cap_reached')

    for (let i = 0; i < DAILY_MINING_MINIGAME_CAP; i += 1) {
      expect(consumeDailyMiningRun({ state, availableActivityEnergy: 240, nowMs: startMs }).ok).toBe(true)
    }
    expect(consumeDailyMiningRun({ state, availableActivityEnergy: 240, nowMs: startMs }).reason).toBe('daily_mining_cap_reached')

    const nextDayMs = startMs + 86_400_000
    expect(consumeDailyGardenRun({ state, availableActivityEnergy: 240, nowMs: nextDayMs }).remainingToday).toBe(
      DAILY_GARDEN_MINIGAME_CAP - 1,
    )
    expect(consumeDailyMiningRun({ state, availableActivityEnergy: 240, nowMs: nextDayMs }).remainingToday).toBe(
      DAILY_MINING_MINIGAME_CAP - 1,
    )
  })

  it('enforces 6 Six Arts (0..200) debit-on-success, homesteadExportQuota, coop visits (<=3), and PvE Escort (<=5)', () => {
    const nowMs = 30 * 86_400_000
    const state = createInitialSixArtsHomesteadState(nowMs)

    // Cancelled/failed Six Arts craft costs 0 Activity Energy.
    expect(
      evaluateSixArtCraftCompletion({
        sixArts: state.sixArts,
        artKey: 'cong_tuong',
        targetRealmId: 'postnatal',
        activityEnergyCost: 25,
        status: 'cancelled',
        baseExpGain: 100,
      }),
    ).toEqual({ ok: true, debitedActivityEnergy: 0, newScore: 0 })

    // Six Arts crafting is not realm-gated: innate recipe completes cleanly with score gained.
    const innateCraft = evaluateSixArtCraftCompletion({
      sixArts: state.sixArts,
      artKey: 'cong_tuong',
      targetRealmId: 'innate',
      activityEnergyCost: 25,
      status: 'awarded',
      baseExpGain: 100,
    })
    expect(innateCraft.ok).toBe(true)
    expect(innateCraft.debitedActivityEnergy).toBe(25)
    expect(innateCraft.newScore).toBeGreaterThan(0)

    gainSixArtExp({ sixArts: state.sixArts, artKey: 'cam_nghe', baseExp: 10_000 })
    gainSixArtExp({ sixArts: state.sixArts, artKey: 'ky_nghe', baseExp: 10_000 })
    expect(computeMasteredSixArtsWuXingBonus(state.sixArts)).toBe(6) // 2 mastered arts * +3 WuXing

    // Separate homesteadExportQuota caps market exports cleanly.
    expect(consumeHomesteadExportQuota(state, DAILY_HOMESTEAD_EXPORT_SILVER_CAP, nowMs).ok).toBe(true)
    expect(consumeHomesteadExportQuota(state, 1, nowMs).reason).toBe('homestead_export_quota_exceeded')

    // Coop homestead visits cap at 3/UTC day.
    for (let i = 0; i < 3; i += 1) expect(claimCoopHomesteadVisitReward(state, nowMs).ok).toBe(true)
    expect(claimCoopHomesteadVisitReward(state, nowMs).reason).toBe('daily_visit_reward_cap_reached')

    // 100% PvE Escort locks travel while active and caps at 5/UTC day.
    for (let i = 0; i < DAILY_PVE_CONVOY_CAP; i += 1) {
      expect(
        startPveConvoy({
          state,
          convoyId: `convoy_${i}`,
          routeId: 'route_gia_hung_lac_duong',
          activityCostOnComplete: 20,
          rewardSilver: 100,
          nowMs,
        }).ok,
      ).toBe(true)
      expect(isTravelBlockedByPveConvoy(state)).toBe(true)
      expect(completePveConvoy({ state, availableActivityEnergy: 240, nowMs }).ok).toBe(true)
      expect(isTravelBlockedByPveConvoy(state)).toBe(false)
    }
    expect(
      startPveConvoy({
        state,
        convoyId: 'convoy_over',
        routeId: 'route_gia_hung_lac_duong',
        activityCostOnComplete: 20,
        rewardSilver: 100,
        nowMs,
      }).reason,
    ).toBe('daily_convoy_cap_reached')
  })

  it('plugs SixArtsHomesteadFeatureModule into GameKernel, records daily Match-2/3 runs, and reports 0 mature plots offline', () => {
    const startMs = 1_700_000_000_000
    const kernel = new GameKernel({ nowMs: () => startMs })
    kernel.registerModule(createSixArtsHomesteadFeatureModule())

    expect(
      kernel.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'consume_daily_garden_run',
        payload: { availableActivityEnergy: 240 },
      }).ok,
    ).toBe(true)
    expect(
      kernel.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'consume_daily_mining_run',
        payload: { availableActivityEnergy: 240 },
      }).ok,
    ).toBe(true)

    const saved = kernel.saveAllSlices()
    const settle = kernel.restoreAndSettle(saved, startMs, startMs + 120_000)
    expect(settle.offlineReportsByModule[SIX_ARTS_HOMESTEAD_MODULE_ID]?.maturePlotCount).toBe(0)
    expect(kernel.unregisterModule(SIX_ARTS_HOMESTEAD_MODULE_ID)).toBe(true)
  })

  it('maps 0..200 Six Arts proficiency scores cleanly onto 10 Wuxia tiers and recipe thresholds', () => {
    expect(resolveSixArtTierProgress(0, 0)).toMatchObject({
      score: 0,
      tier: 1,
      maxTier: 10,
      tierTitleId: 'nhap_mon',
      tierProgressPct: 0,
    })
    expect(resolveSixArtTierProgress(12, 45)).toMatchObject({
      score: 12,
      tier: 1,
      tierTitleId: 'nhap_mon',
      pointsInTier: 12,
      tierProgressPct: 62,
    })
    expect(resolveSixArtTierProgress(20, 0)).toMatchObject({
      tier: 2,
      tierTitleId: 'so_nhap',
      pointsInTier: 0,
      tierProgressPct: 0,
    })
    expect(resolveSixArtTierProgress(179, 99)).toMatchObject({
      tier: 9,
      tierTitleId: 'dang_duong',
      tierProgressPct: 100,
    })
    expect(resolveSixArtTierProgress(180, 0)).toMatchObject({
      tier: 10,
      tierTitleId: 'tong_su',
      tierProgressPct: 0,
    })
    expect(resolveSixArtTierProgress(200, 0)).toMatchObject({
      score: 200,
      tier: 10,
      tierTitleId: 'tong_su',
      pointsInTier: 20,
      tierProgressPct: 100,
    })

    expect(resolveSixArtRequiredTier(0)).toEqual({ requiredScore: 0, tier: 1, subPct: 0 })
    expect(resolveSixArtRequiredTier(10)).toEqual({ requiredScore: 10, tier: 1, subPct: 50 })
    expect(resolveSixArtRequiredTier(20)).toEqual({ requiredScore: 20, tier: 2, subPct: 0 })
    expect(resolveSixArtRequiredTier(35)).toEqual({ requiredScore: 35, tier: 2, subPct: 75 })
    expect(resolveSixArtRequiredTier(100)).toEqual({ requiredScore: 100, tier: 6, subPct: 0 })
    expect(resolveSixArtRequiredTier(160)).toEqual({ requiredScore: 160, tier: 9, subPct: 0 })
    expect(resolveSixArtRequiredTier(170)).toEqual({ requiredScore: 170, tier: 9, subPct: 50 })
    expect(resolveSixArtRequiredTier(200)).toEqual({ requiredScore: 200, tier: 10, subPct: 0 })
  })
})
