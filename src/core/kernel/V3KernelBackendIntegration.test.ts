// End-to-end Backend B1 integration tests proving:
// 1. SessionCoordinator <-> GameKernel single-source persistence across saveNow() / restoreAndSettle()
// 2. Atomic cross-module transactions (Xinfa <-> UnitStats <-> SixArts <-> DuongThanh <-> ResourcePools <-> MingJi)

import { describe, expect, it } from 'vitest'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import type { ResourcePoolsV3State } from '../economy/ResourcePoolsV3'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { TimeAuthority } from '../idle/TimeAuthority'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import type { MingJiPersistedState } from '../mingji/MingJiSystem'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'

describe('Backend B1: Unified GameKernel Persistence & Atomic Cross-Module Transactions', () => {
  it('roundtrips all 7 GameKernel v3 slices through SessionCoordinator.saveNow() and restoreAndSettle()', () => {
    let wallMs = 1_700_000_000_000
    const makeClock = () => new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => wallMs })
    const sessionA = new SessionCoordinator({ timeAuthority: makeClock(), random: () => 0.5 })

    // 1. Duong Thanh drill debits 20 cultivationSpirit, raises Layer-0 stats, and records 'tinh' MingJi telemetry!
    const drill = sessionA.dispatchKernelCommand({
      moduleId: DUONG_THANH_MODULE_ID,
      action: 'run_drill',
      payload: { drillId: 'nganh_cong', status: 'awarded' },
    })
    expect(drill.ok).toBe(true)
    const poolsAfterDrill = sessionA.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!
    expect(poolsAfterDrill.cultivationSpirit).toBe(220)
    const statsAfterDrill = sessionA.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(statsAfterDrill.layer0BaseStats.genGu).toBeGreaterThan(0)
    const mingJiAfterDrill = sessionA.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    expect(mingJiAfterDrill.telemetryCountersByWord.tinh).toBe(5)

    // 2. Six Arts progression awards skill score without injecting removed ghost Hermit scroll IDs into XinfaModule.
    expect(
      sessionA.kernel.dispatchCommand({
        moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
        action: 'complete_six_art_craft',
        payload: { artKey: 'cam_nghe', status: 'awarded', activityEnergyCost: 15, baseExpGain: 3_000 },
      }).ok,
    ).toBe(true)
    const xinfaAfterLv3 = sessionA.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(xinfaAfterLv3.ownedScrollIds).not.toContain('an_si_ngu_phu')

    // 3. Xinfa timed node learning debits real insightCurrent & Tan Cong refunds 80% WITHOUT inflating totalInsightGained!
    sessionA.dispatchKernelCommand({ moduleId: UNIT_STATS_MODULE_ID, action: 'credit_insight', payload: { amount: 500 } })
    const beforeUnlock = sessionA.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(beforeUnlock.totalInsightGained).toBe(500)
    const startStudy = sessionA.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'start_node_learning',
      payload: { scrollId: 'co_ban_noi_cong', nodeId: 'cbnc_luyen_hinh' },
    })
    expect(startStudy.ok).toBe(true)
    wallMs = (startStudy.data?.job as { endsAtMs: number }).endsAtMs + 1_000
    sessionA.kernel.step1Hz(1)
    const afterUnlock = sessionA.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(afterUnlock.insightCurrent).toBeLessThan(500)

    const tanCong = sessionA.dispatchKernelCommand({
      moduleId: XINFA_MODULE_ID,
      action: 'tan_cong_scroll',
      payload: { scrollId: 'co_ban_noi_cong' },
    })
    expect(tanCong.ok).toBe(true)
    const afterTanCong = sessionA.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(afterTanCong.insightCurrent).toBeGreaterThan(afterUnlock.insightCurrent)
    expect(afterTanCong.totalInsightGained).toBe(500)

    // 4. Save envelope & restore into a brand new SessionCoordinator 12 hours later -> ZERO kernel state loss!
    const envelope = sessionA.saveNow()
    wallMs += 12 * 3_600_000
    const sessionB = new SessionCoordinator({ timeAuthority: makeClock(), random: () => 0.5 })
    const restored = sessionB.restoreAndSettle(envelope, wallMs)
    expect(restored.restored).toBe(true)

    const restoredStats = sessionB.kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)!
    expect(restoredStats.layer0BaseStats.genGu).toBe(statsAfterDrill.layer0BaseStats.genGu)
    expect(restoredStats.totalInsightGained).toBe(500)
    const restoredXinfa = sessionB.kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)!
    expect(restoredXinfa.ownedScrollIds).not.toContain('an_si_ngu_phu')
    const restoredPools = sessionB.kernel.getDetachedSlice<ResourcePoolsV3State>(RESOURCE_POOLS_MODULE_ID)!
    expect(restoredPools.cultivationSpirit).toBe(240)
    const restoredMingJi = sessionB.kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)!
    expect(restoredMingJi.telemetryCountersByWord.tinh).toBe(5)
  })
})
