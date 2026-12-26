import { describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { QuestReceiptEntry, WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import { PROLOGUE_MILESTONE_IDS, PROLOGUE_MILESTONES } from '@/data/quests/wuxiaStoryQuests'
import {
  PROLOGUE_LOCKS_EXPLORATION,
  claimPrologueMilestone,
  evaluatePrologueMilestones,
  extractPrologueSignalsFromUiState,
  resolvePrologueGuideAction,
  type PrologueProgressSignals,
} from './PrologueGuideSystem'

function makeBaseSignals(overrides: Partial<PrologueProgressSignals> = {}): PrologueProgressSignals {
  return {
    currentZoneId: 'tieu_vien_gia_vien',
    visitedZoneIds: ['tieu_vien_gia_vien'],
    hasMainHeartMethodEquipped: false,
    newlyLearnedXinfaNodeCount: 0,
    hasPlantedAnyPlot: false,
    hasUsedMusicOrChess: false,
    combatExpTotal: 0,
    enemiesDefeatedCount: 0,
    activeSectId: null,
    dungeonsEnteredCount: 0,
    claimedStepIds: [],
    ...overrides,
  }
}

describe('PrologueGuideSystem ("So Nhap Giang Ho", 6 Non-Blocking Milestones)', () => {
  it('defines all 6 canonical milestones with clean starter rewards (zero wardrobe currency or Wu Xing items)', () => {
    expect(PROLOGUE_LOCKS_EXPLORATION).toBe(false)
    expect(PROLOGUE_MILESTONES.map((s) => s.stepId)).toEqual([...PROLOGUE_MILESTONE_IDS])

    for (const step of PROLOGUE_MILESTONES) {
      expect(step.rewards.outfitTokens).toBeUndefined()
      expect(step.rewards.cosmeticSilk).toBeUndefined()
      expect(step.rewards.professionExpElement).toBeUndefined()
      expect(step.rewards.silver ?? 0).toBeGreaterThan(0)
      for (const matId of Object.keys(step.rewards.materials ?? {})) {
        expect(matId).not.toContain('ngu_hanh')
      }
    }

    // Verify canonical guide targets + Guiding Wind [F]
    expect(resolvePrologueGuideAction('PROLOGUE_01')?.zoneId).toBe('tieu_vien_gia_vien')
    expect(resolvePrologueGuideAction('PROLOGUE_02')?.zoneId).toBe('tieu_vien_gia_vien')
    expect(resolvePrologueGuideAction('PROLOGUE_03')?.zoneId).toBe('town_gia_hung')
    expect(resolvePrologueGuideAction('PROLOGUE_04')?.zoneId).toBe('zone_starter_courtyard')
    expect(resolvePrologueGuideAction('PROLOGUE_05')?.targetKind).toBe('panel')
    expect(resolvePrologueGuideAction('PROLOGUE_05')?.panelId).toBe('heart_methods')
    expect(resolvePrologueGuideAction('PROLOGUE_06')?.zoneId).toBe('sect_tung_son_thieu_lam')
    expect(resolvePrologueGuideAction('PROLOGUE_06')?.alternateZoneIds).toContain('sect_vo_dang')
    expect(resolvePrologueGuideAction('PROLOGUE_03')?.hotkeyHint).toBe('[F]')
  })

  it('evaluates milestones non-blockingly in any order without locking later steps behind earlier ones', () => {
    // Player skips homestead and directly fights bandits + visits Wudang
    const outOfOrder = evaluatePrologueMilestones(
      makeBaseSignals({
        currentZoneId: 'sect_vo_dang',
        visitedZoneIds: ['tieu_vien_gia_vien', 'sect_vo_dang'],
        hasMainHeartMethodEquipped: false,
        combatExpTotal: 75,
        enemiesDefeatedCount: 1,
      }),
    )

    expect(outOfOrder.blocksFreeExploration).toBe(false)
    const statusById = new Map(outOfOrder.steps.map((s) => [s.def.stepId, s.status]))
    expect(statusById.get('PROLOGUE_01')).toBe('active')
    expect(statusById.get('PROLOGUE_02')).toBe('active')
    expect(statusById.get('PROLOGUE_03')).toBe('active')
    expect(statusById.get('PROLOGUE_04')).toBe('ready')
    expect(statusById.get('PROLOGUE_05')).toBe('active')
    expect(statusById.get('PROLOGUE_06')).toBe('ready')
    expect(outOfOrder.readyCount).toBe(2)
    expect(outOfOrder.recommendedNextStep?.def.stepId).toBe('PROLOGUE_04')
  })

  it('satisfies every individual milestone condition including alternative paths', () => {
    // PROLOGUE_02 via Music/Chess pavilion even without planting a plot
    const viaMusic = evaluatePrologueMilestones(makeBaseSignals({ hasUsedMusicOrChess: true }))
    expect(viaMusic.steps.find((s) => s.def.stepId === 'PROLOGUE_02')?.status).toBe('ready')

    // PROLOGUE_03 via visiting Gia Hung Town
    const viaGiaHung = evaluatePrologueMilestones(
      makeBaseSignals({ visitedZoneIds: ['tieu_vien_gia_vien', 'town_gia_hung'] }),
    )
    expect(viaGiaHung.steps.find((s) => s.def.stepId === 'PROLOGUE_03')?.status).toBe('ready')

    // PROLOGUE_05 via newly learned Xinfa node
    const viaXinfaNode = evaluatePrologueMilestones(
      makeBaseSignals({ newlyLearnedXinfaNodeCount: 1 }),
    )
    expect(viaXinfaNode.steps.find((s) => s.def.stepId === 'PROLOGUE_05')?.status).toBe('ready')

    // PROLOGUE_06 via unaligned Dungeon entry without joining any sect
    const viaDungeon = evaluatePrologueMilestones(
      makeBaseSignals({ activeSectId: null, dungeonsEnteredCount: 1 }),
    )
    expect(viaDungeon.steps.find((s) => s.def.stepId === 'PROLOGUE_06')?.status).toBe('ready')

    // PROLOGUE_06 via joining a sect
    const viaSect = evaluatePrologueMilestones(makeBaseSignals({ activeSectId: 'thieu_lam' }))
    expect(viaSect.steps.find((s) => s.def.stepId === 'PROLOGUE_06')?.status).toBe('ready')
  })

  it('claims milestones idempotently via receipt ledger and rejects unready or duplicate claims', () => {
    const receipts: Record<string, QuestReceiptEntry> = {}
    const applied: WuxiaRewardBundle[] = []
    const onApply = vi.fn((r: WuxiaRewardBundle) => applied.push(r))

    // Unready step rejected
    const notReady = claimPrologueMilestone({
      stepId: 'PROLOGUE_02',
      signals: makeBaseSignals(),
      nowMs: 1_000,
      receipts,
      onApplyRewards: onApply,
    })
    expect(notReady).toEqual({
      ok: false,
      reason: 'prologue_step_not_ready',
      stepId: 'PROLOGUE_02',
    })
    expect(onApply).not.toHaveBeenCalled()

    // Ready step succeeds once and records receipt
    const readySignals = makeBaseSignals({ hasPlantedAnyPlot: true })
    const claimed = claimPrologueMilestone({
      stepId: 'PROLOGUE_02',
      signals: readySignals,
      nowMs: 2_000,
      receipts,
      onApplyRewards: onApply,
    })
    expect(claimed.ok).toBe(true)
    expect(claimed.rewards?.silver).toBe(90)
    expect(claimed.rewards?.materials).toEqual({ duong_quy: 2, tam_that: 2 })
    expect(receipts.PROLOGUE_02).toEqual({ claimedAtMs: 2_000 })
    expect(onApply).toHaveBeenCalledTimes(1)

    // Duplicate claim rejected idempotently
    const dup = claimPrologueMilestone({
      stepId: 'PROLOGUE_02',
      signals: readySignals,
      nowMs: 3_000,
      receipts,
      onApplyRewards: onApply,
    })
    expect(dup.ok).toBe(false)
    expect(dup.reason).toBe('prologue_step_already_claimed')
    expect(onApply).toHaveBeenCalledTimes(1)

    // Unknown step rejected cleanly
    const unknown = claimPrologueMilestone({
      stepId: 'PROLOGUE_99',
      signals: readySignals,
      nowMs: 3_000,
    })
    expect(unknown.ok).toBe(false)
    expect(unknown.reason).toBe('unknown_prologue_step')
  })

  it('extracts live prologue signals cleanly from a booted SessionCoordinator v3Contracts bundle', () => {
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => 1_750_000_000_000, monotonicNow: () => 0 }),
      random: () => 0.5,
    })
    coord.bootOrRestore()
    const v3Contracts = coord.exportV3UiContracts('solo')
    const snap = coord.getSnapshot()

    const signals = extractPrologueSignalsFromUiState({
      currentZoneId: snap.zoneId,
      activeSectId: snap.playerSectId,
      v3Contracts,
      questReceipts: coord.getM5Snapshot().wuxiaContent.questReceipts,
    })

    // Fresh boot already equips co_ban_noi_cong (1 root node) in Main slot -> PROLOGUE_01 ready, PROLOGUE_05 still active
    expect(signals.hasMainHeartMethodEquipped).toBe(true)
    expect(signals.newlyLearnedXinfaNodeCount).toBe(0)

    const evaluated = evaluatePrologueMilestones(signals)
    expect(evaluated.steps.find((s) => s.def.stepId === 'PROLOGUE_01')?.status).toBe('ready')
    expect(evaluated.steps.find((s) => s.def.stepId === 'PROLOGUE_05')?.status).toBe('active')

    // Learning 1 child node on co_ban_noi_cong advances PROLOGUE_05 to ready, while legacy 3-node starter graphs stay at 0.
    const withOneChild = extractPrologueSignalsFromUiState({
      currentZoneId: snap.zoneId,
      activeSectId: snap.playerSectId,
      v3Contracts: {
        ...v3Contracts,
        xinfaAndSkillBar: {
          ...v3Contracts.xinfaAndSkillBar!,
          scrollGraphsById: { co_ban_noi_cong: { nodeLevels: { cbnc_root: 1, cbnc_luyen_hinh: 1 } } },
        },
      },
      questReceipts: {},
    })
    expect(withOneChild.newlyLearnedXinfaNodeCount).toBe(1)

    const legacyThreeStarterNodes = extractPrologueSignalsFromUiState({
      currentZoneId: snap.zoneId,
      activeSectId: snap.playerSectId,
      v3Contracts: {
        ...v3Contracts,
        xinfaAndSkillBar: {
          ...v3Contracts.xinfaAndSkillBar!,
          scrollGraphsById: {
            starter_tho_nap_thuat: { nodeLevels: { tnt_root: 1, tnt_sk_quyen: 1, tnt_sk_con: 1 } },
          },
        },
      },
      questReceipts: {},
    })
    expect(legacyThreeStarterNodes.newlyLearnedXinfaNodeCount).toBe(0)
  })

  it('counts an active sword drill before it finishes, but never the unopened station alone', () => {
    for (const started of [false, true]) {
      const signals = extractPrologueSignalsFromUiState({
        currentZoneId: 'tieu_vien_gia_vien', activeSectId: null,
        v3Contracts: { hudHeaderAndPools: { combatExp: 0 }, sixArtsHomestead: { activeIslandActivity: started ? { spotId: 'drill_dien_vo' } : null } } as unknown as Parameters<typeof extractPrologueSignalsFromUiState>[0]['v3Contracts'],
      })
      expect(evaluatePrologueMilestones(signals).steps[1]?.status).toBe(started ? 'ready' : 'active')
    }
  })

  it('recognizes all Du Tien Dao island crafts and activities (fishing, mining, brewing, alchemy, forging) for PROLOGUE_02', () => {
    const withFishingOrDone = extractPrologueSignalsFromUiState({
      currentZoneId: 'tieu_vien_gia_vien',
      activeSectId: null,
      v3Contracts: {
        sixArtsHomestead: {
          plots: [],
          musicChessPavilion: { camDaiNextAvailableAtMs: 0, kyBanNextAvailableAtMs: 0, solvedSteleIds: [] },
          dailyGardenRunCount: 0,
          dailyMiningRunCount: 0,
          hasCompletedHomesteadActivity: true,
          sixArts: {},
        },
        hudHeaderAndPools: { combatExp: 0 },
      } as unknown as Parameters<typeof extractPrologueSignalsFromUiState>[0]['v3Contracts'],
      questReceipts: {},
    })
    expect(withFishingOrDone.hasCompletedAnyIslandActivity).toBe(true)
    const evalFishing = evaluatePrologueMilestones(withFishingOrDone)
    expect(evalFishing.steps.find((s) => s.def.stepId === 'PROLOGUE_02')?.status).toBe('ready')

    const withMiningOnly = extractPrologueSignalsFromUiState({
      currentZoneId: 'tieu_vien_gia_vien',
      activeSectId: null,
      v3Contracts: {
        sixArtsHomestead: {
          plots: [],
          musicChessPavilion: {},
          dailyGardenRunCount: 0,
          dailyMiningRunCount: 1,
          sixArts: {},
        },
        hudHeaderAndPools: { combatExp: 0 },
      } as unknown as Parameters<typeof extractPrologueSignalsFromUiState>[0]['v3Contracts'],
      questReceipts: {},
    })
    expect(evaluatePrologueMilestones(withMiningOnly).steps.find((s) => s.def.stepId === 'PROLOGUE_02')?.status).toBe('ready')

    const withAlchemyExpOnly = extractPrologueSignalsFromUiState({
      currentZoneId: 'tieu_vien_gia_vien',
      activeSectId: null,
      v3Contracts: {
        sixArtsHomestead: {
          plots: [],
          musicChessPavilion: {},
          dailyGardenRunCount: 0,
          dailyMiningRunCount: 0,
          sixArts: { y_thuat: { exp: 20, level: 0, score: 0 } },
        },
        hudHeaderAndPools: { combatExp: 0 },
      } as unknown as Parameters<typeof extractPrologueSignalsFromUiState>[0]['v3Contracts'],
      questReceipts: {},
    })
    expect(evaluatePrologueMilestones(withAlchemyExpOnly).steps.find((s) => s.def.stepId === 'PROLOGUE_02')?.status).toBe('ready')
  })
})
