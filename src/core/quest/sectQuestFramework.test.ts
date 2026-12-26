import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from '../orchestration/SessionCoordinator'
import { ensureM2SlicesPresent } from '../orchestration/SessionM2Actions'
import { execEnrollSect, execPerformSectAction, ensureSectSlicePresent } from '../orchestration/SessionM3Actions'
import { ensureM4SlicesPresent } from '../orchestration/SessionM4Actions'
import { ensureM5SlicePresent, execPerformM5Action } from '../orchestration/SessionM5Actions'
import type { MartialSectModule } from '../sect/MartialSectKit'
import { MartialSectRegistry } from '../sect/MartialSectRegistry'
import type { SectQuestDef } from '../sect/SectQuestContracts'
import { createInitialWeaponMasteries, type Layer0WeaponMasteries } from '../stats/CompactRealmCaps'
import {
  acceptWuxiaQuest,
  advanceWuxiaQuestProgress,
  claimWuxiaQuest,
  getActiveSectQuestGuidance,
  listAvailableSectQuests,
} from './WuxiaQuestSystem'
import type { RewardApplicationContext } from './WuxiaRewardApplier'

interface MockSectPersistedState {
  branch: 'inner' | 'outer'
  zenScore: number
  rankTrialClearedIndex: number
  penanceRemainingSeconds: number
  tangKinhCacFrozen: boolean
  isLawfulExitCleared: boolean
}

const mockSectStateSchema = z.object({
  branch: z.enum(['inner', 'outer']).default('outer'),
  zenScore: z.number().default(30),
  rankTrialClearedIndex: z.number().int().min(0).max(3).default(0),
  penanceRemainingSeconds: z.number().default(0),
  tangKinhCacFrozen: z.boolean().default(false),
  isLawfulExitCleared: z.boolean().default(true),
})

const MOCK_SECT_QUESTS: readonly SectQuestDef[] = [
  {
    questId: 'SQ-MOCK-ENTRY',
    sectId: 'mock_zen_sect',
    pillar: 'entry',
    repeatPolicy: 'once_ever',
    sortOrder: 10,
    giverNpcId: 'npc_mock_abbot',
    turnInNpcId: 'npc_mock_abbot',
    nameKey: 'mock.entry.name',
    summaryKey: 'mock.entry.summary',
    unlockPredicate: { requireNoActiveSect: true, forbidBetrayedSect: true },
    steps: [
      {
        stepId: 'step_shrine',
        titleKey: 'mock.entry.s1',
        descriptionKey: 'mock.entry.s1d',
        objectiveKind: 'interact_shrine',
        targetId: 'shrine_mock_hall',
        targetCount: 1,
        guidance: { zoneId: 'zone_mock_hq', targetKind: 'shrine', targetId: 'shrine_mock_hall', fallbackPosition: { x: 100, y: 200 } },
      },
      {
        stepId: 'step_vow',
        titleKey: 'mock.entry.s2',
        descriptionKey: 'mock.entry.s2d',
        objectiveKind: 'talk_npc',
        targetId: 'npc_mock_abbot',
        targetCount: 1,
        choices: [
          { choiceId: 'vow_wrong', labelKey: 'mock.vow.wrong', responseKey: 'mock.vow.retry', wrongDoctrineRetryNodeId: 'retry_vow_node' },
          {
            choiceId: 'vow_inner',
            labelKey: 'mock.vow.inner',
            responseKey: 'mock.vow.ok',
            npcAffinityDelta: { npcId: 'npc_mock_abbot', delta: 12 },
            bonusRewards: {
              sectDutyTrigger: { dutyId: 'enroll_into_sect', params: { sectId: 'mock_zen_sect', branch: 'inner', initialSignatureDelta: 10 } },
            },
          },
        ],
        guidance: { zoneId: 'zone_mock_hq', targetKind: 'npc', targetId: 'npc_mock_abbot', fallbackPosition: { x: 300, y: 400 } },
      },
    ],
    rewards: { silver: 50, insightCurrent: 120, sectContributionDelta: 150 },
  },
  {
    questId: 'SQ-MOCK-RANK1',
    sectId: 'mock_zen_sect',
    pillar: 'rank_trial',
    repeatPolicy: 'once_per_enrollment',
    sortOrder: 20,
    giverNpcId: 'npc_mock_elder',
    turnInNpcId: 'npc_mock_elder',
    nameKey: 'mock.rank1.name',
    summaryKey: 'mock.rank1.summary',
    unlockPredicate: { minRankIndex: 0, maxRankIndex: 0, minContribution: 120, requireZeroPenance: true },
    grantsRankClearanceIndex: 1,
    steps: [
      {
        stepId: 'step_submit_herbs',
        titleKey: 'mock.rank1.s1',
        descriptionKey: 'mock.rank1.s1d',
        objectiveKind: 'submit_materials',
        targetId: 'linh_thao_ha',
        targetCount: 3,
        consumeSubmittedMaterials: { linh_thao_ha: 3 },
        guidance: { zoneId: 'zone_mock_hq', targetKind: 'npc', targetId: 'npc_mock_elder' },
      },
    ],
    rewards: { insightCurrent: 100, combatExp: 80 },
  },
  {
    questId: 'SQ-MOCK-PENANCE',
    sectId: 'mock_zen_sect',
    pillar: 'penance',
    repeatPolicy: 'conditional_state',
    sortOrder: 30,
    giverNpcId: 'npc_mock_judge',
    turnInNpcId: 'npc_mock_judge',
    nameKey: 'mock.penance.name',
    summaryKey: 'mock.penance.summary',
    unlockPredicate: { requireAbnormalOrPenanceState: true },
    steps: [
      {
        stepId: 'step_repent',
        titleKey: 'mock.penance.s1',
        descriptionKey: 'mock.penance.s1d',
        objectiveKind: 'interact_shrine',
        targetId: 'shrine_mock_hall',
        targetCount: 2,
        guidance: { zoneId: 'zone_mock_hq', targetKind: 'shrine', targetId: 'shrine_mock_hall' },
      },
    ],
    rewards: { sectDutyTrigger: { dutyId: 'clear_penance' }, sectSignatureGaugeDelta: 15 },
  },
  {
    questId: 'SQ-MOCK-MANUAL',
    sectId: 'mock_zen_sect',
    pillar: 'secret_manual',
    repeatPolicy: 'once_ever',
    sortOrder: 40,
    giverNpcId: 'npc_mock_elder',
    turnInNpcId: 'npc_mock_elder',
    nameKey: 'mock.manual.name',
    summaryKey: 'mock.manual.summary',
    unlockPredicate: {
      minRankIndex: 1,
      minSignaturePrimaryByBranch: { inner: 50, outer: 40 },
      minNpcAffinity: { npcId: 'npc_mock_abbot', score: 10 },
      anyOfWeaponPaths: [{ weaponKey: 'con', minScore: 40 }],
    },
    steps: [
      {
        stepId: 'step_spar',
        titleKey: 'mock.manual.s1',
        descriptionKey: 'mock.manual.s1d',
        objectiveKind: 'spar_npc',
        targetId: 'npc_mock_elder',
        targetCount: 1,
        stopAtHp: 1,
        guidance: { zoneId: 'zone_mock_hq', targetKind: 'npc', targetId: 'npc_mock_elder' },
      },
    ],
    rewards: {
      insightCurrent: 200,
      unlockScrollId: 'mock_zen_scroll_v3',
      duplicateScrollFallbackReward: {
        sectContributionRefund: 500,
        insightCurrent: 320,
        combatExp: 180,
      },
    },
  },
]

function createMockSectModule(): MartialSectModule<MockSectPersistedState> {
  return {
    identity: {
      sectId: 'mock_zen_sect',
      sectElement: 'earth',
      alignment: 'orthodox',
      hubZoneId: 'zone_mock_hq',
      keyNpcIds: ['npc_mock_abbot', 'npc_mock_elder', 'npc_mock_judge'],
    },
    entryTrial: {
      trialQuestIds: ['SQ-MOCK-ENTRY'],
    },
    ranksAndDuties: [
      { rankId: 'mock_r0', requiredContribution: 0 },
      { rankId: 'mock_r1', requiredContribution: 120 },
    ],
    heartMethods: {
      cultivationHeartMethodIds: [],
      combatHeartMethodIds: [],
      canonicalV3ScrollIds: ['mock_zen_scroll_v3'],
      v3CodexScrolls: [{ scrollId: 'mock_zen_scroll_v3', requiredRankIndex: 1, contributionCost: 500 }],
      sectExclusive: true,
    },
    betrayalPolicy: {
      rejoinCooldownDays: 7,
      hostilesOnEnter: true,
    },
    ports: {
      combatGaugeHook: {
        evaluateCombatGauge: (raw) => {
          const s = mockSectStateSchema.parse(raw)
          return {
            sectId: 'mock_zen_sect',
            gaugeNameKey: 'mock.gauge',
            stateId: s.penanceRemainingSeconds > 0 ? 'penance' : 'calm',
            primaryValue: s.zenScore,
            secondaryValue: 0,
            capValue: 100,
            marginValue: s.zenScore - 20,
            damageReductionFraction: 0,
            healingEffectivenessMultiplier: 1,
            critDamagePenaltyFraction: 0,
            skillHpDrainFraction: 0,
            blocksAlcoholConsumables: false,
            blocksConvoyPk: false,
          }
        },
      },
    },
    sectQuests: MOCK_SECT_QUESTS,
    createDefaultState: (params) => ({
      branch: params?.branch === 'inner' ? 'inner' : 'outer',
      zenScore: params?.branch === 'inner' ? 45 : 30,
      rankTrialClearedIndex: 0,
      penanceRemainingSeconds: 0,
      tangKinhCacFrozen: false,
      isLawfulExitCleared: true,
    }),
    validatePersistedState: (raw) => {
      const parsed = mockSectStateSchema.safeParse(raw ?? {})
      return parsed.success
        ? { ok: true, value: parsed.data, errors: [] }
        : { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`) }
    },
    handleModuleDuty: (dutyId, params, state) => {
      if (dutyId === 'adjust_signature_gauge') {
        const d = typeof params.delta === 'number' ? params.delta : 0
        state.zenScore = Math.max(0, Math.min(100, state.zenScore + d))
        return { ok: true }
      }
      if (dutyId === 'grant_rank_clearance') {
        const idx = typeof params.clearanceIndex === 'number' ? params.clearanceIndex : 0
        state.rankTrialClearedIndex = Math.max(state.rankTrialClearedIndex, idx)
        return { ok: true }
      }
      if (dutyId === 'clear_penance') {
        state.penanceRemainingSeconds = 0
        state.tangKinhCacFrozen = false
        return { ok: true, clearSatKhi: true }
      }
      return { ok: false, reason: 'unknown_sect_duty' }
    },
  }
}

function createTestHarness() {
  const nowMs = 1_780_000_000_000
  const coord = new SessionCoordinator({
    timeAuthority: new TimeAuthority({ wallNow: () => nowMs, monotonicNow: () => nowMs }),
    random: () => 0.5,
  })
  coord.bootOrRestore()
  const slices = coord.getDetachedSlices()
  slices.world.currentZoneId = 'zone_mock_hq'
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const sectSlice = ensureSectSlicePresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const ownedScrollIds: string[] = []
  const weaponMasteries: Layer0WeaponMasteries = createInitialWeaponMasteries()
  if (slices.unitStatsV3) slices.unitStatsV3.layer0WeaponMasteries = weaponMasteries
  const npcAffinityById: Record<string, number> = {}
  const registry = new MartialSectRegistry()
  registry.register(createMockSectModule())

  const buildCtx = (): RewardApplicationContext => ({
    playerSlice: slices.player,
    progressionSlice: progression,
    equipmentSlice: equipment,
    economySlice: professionEconomy,
    wuxiaSlice,
    combatSlice: slices.combat,
    sectSlice,
    sectRegistry: registry,
    ownedScrollIds,
    onUnlockScroll: (id) => {
      if (!ownedScrollIds.includes(id)) ownedScrollIds.push(id)
    },
    weaponMasteries,
    npcAffinityById,
    nowMs,
  })
  return { slices, sectSlice, equipment, wuxiaSlice, registry, ownedScrollIds, weaponMasteries, npcAffinityById, nowMs, buildCtx }
}

describe('Rule A13 6-Pillar Sect Quest Framework (Batch B)', () => {
  it('progresses multi-step entry quest, handles wrongDoctrineRetryNodeId non-destructively, tracks [F] guidance, and enrolls with 0 energy cost', () => {
    const h = createTestHarness()
    const available = listAvailableSectQuests({
      sectRegistry: h.registry,
      nowMs: h.nowMs,
      rewardCtx: h.buildCtx(),
      activeSectId: h.sectSlice.activeSectId,
    })
    expect(available.map((q) => q.questId)).toEqual(['SQ-MOCK-ENTRY'])

    expect(
      acceptWuxiaQuest({ questId: 'SQ-MOCK-ENTRY', nowMs: h.nowMs, rewardCtx: h.buildCtx(), activeSectId: null }),
    ).toEqual({ ok: true })
    expect(getActiveSectQuestGuidance(h.wuxiaSlice, 'SQ-MOCK-ENTRY', h.registry)?.targetId).toBe('shrine_mock_hall')

    // Advance step 0 -> moves to step 1 (currentStepIndex = 1)
    const s0 = advanceWuxiaQuestProgress({
      wuxiaSlice: h.wuxiaSlice,
      questId: 'SQ-MOCK-ENTRY',
      rewardCtx: h.buildCtx(),
    })
    expect(s0).toMatchObject({ ok: true, currentStepIndex: 1, readyToClaim: false })
    expect(getActiveSectQuestGuidance(h.wuxiaSlice, 'SQ-MOCK-ENTRY', h.registry)?.targetId).toBe('npc_mock_abbot')

    // Wrong doctrine choice returns retryNodeId without failing or resetting step 1
    const wrong = advanceWuxiaQuestProgress({
      wuxiaSlice: h.wuxiaSlice,
      questId: 'SQ-MOCK-ENTRY',
      branchId: 'vow_wrong',
      rewardCtx: h.buildCtx(),
    })
    expect(wrong).toEqual({
      ok: true,
      retryNodeId: 'retry_vow_node',
      stepAdvanced: false,
      currentStepIndex: 1,
      readyToClaim: false,
    })

    // Valid doctrine choice completes step 1 -> readyToClaim
    const right = advanceWuxiaQuestProgress({
      wuxiaSlice: h.wuxiaSlice,
      questId: 'SQ-MOCK-ENTRY',
      branchId: 'vow_inner',
      rewardCtx: h.buildCtx(),
    })
    expect(right).toMatchObject({ ok: true, currentStepIndex: 1, readyToClaim: true })
    expect(getActiveSectQuestGuidance(h.wuxiaSlice, 'SQ-MOCK-ENTRY', h.registry)).toMatchObject({
      targetKind: 'npc',
      targetId: 'npc_mock_abbot',
    })

    const claim = claimWuxiaQuest({
      questId: 'SQ-MOCK-ENTRY',
      currentZoneId: 'zone_mock_hq',
      rewardCtx: h.buildCtx(),
    })
    expect(claim.ok).toBe(true)
    expect(h.sectSlice.activeSectId).toBe('mock_zen_sect')
    expect(h.sectSlice.contribution).toBe(150)
    expect((h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).branch).toBe('inner')
    expect((h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).zenScore).toBe(55)
    expect(h.npcAffinityById.npc_mock_abbot).toBe(12)
  })

  it('enforces atomic material consumption, grants rank clearance on rank_trial claim, and repeats conditional_state penance', () => {
    const h = createTestHarness()
    h.wuxiaSlice.questReceipts['SQ-MOCK-ENTRY'] = { claimedAtMs: h.nowMs }
    expect(execEnrollSect(h.slices, h.registry, 'mock_zen_sect', h.nowMs, 'inner').ok).toBe(true)
    h.sectSlice.contribution = 150

    // Direct promotion checks both realm (innate for Rank 1) and rank trial clearance
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'promote_rank' }, h.nowMs)).toEqual({
      ok: false,
      reason: 'insufficient_sect_realm',
    })
    h.slices.player.realmId = 'innate'
    expect(execPerformSectAction(h.slices, h.registry, { kind: 'promote_rank' }, h.nowMs)).toEqual({
      ok: false,
      reason: 'rank_trial_required',
    })

    // Penance quest is NOT available while sect state is clean
    expect(
      acceptWuxiaQuest({
        questId: 'SQ-MOCK-PENANCE',
        nowMs: h.nowMs,
        rewardCtx: h.buildCtx(),
        activeSectId: 'mock_zen_sect',
      }),
    ).toEqual({ ok: false, reason: 'sect_penance_not_needed' })

    // Rank 1 trial material check is atomic: 2/3 herbs rejects without deducting
    expect(
      acceptWuxiaQuest({
        questId: 'SQ-MOCK-RANK1',
        nowMs: h.nowMs,
        rewardCtx: h.buildCtx(),
        activeSectId: 'mock_zen_sect',
      }).ok,
    ).toBe(true)
    h.equipment.materials.linh_thao_ha = 2
    expect(
      advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-MOCK-RANK1', delta: 3, rewardCtx: h.buildCtx() }),
    ).toEqual({ ok: false, reason: 'insufficient_quest_materials' })
    expect(h.equipment.materials.linh_thao_ha).toBe(2)

    h.equipment.materials.linh_thao_ha = 4
    expect(
      advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-MOCK-RANK1', delta: 3, rewardCtx: h.buildCtx() }).readyToClaim,
    ).toBe(true)
    expect(h.equipment.materials.linh_thao_ha).toBe(1)

    expect(claimWuxiaQuest({ questId: 'SQ-MOCK-RANK1', currentZoneId: 'zone_mock_hq', rewardCtx: h.buildCtx() }).ok).toBe(true)
    expect(h.sectSlice.rankId).toBe('mock_r1')

    // Trigger penance state twice and verify conditional_state quest can be completed multiple times
    for (let round = 0; round < 2; round += 1) {
      ;(h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).penanceRemainingSeconds = 180
      expect(acceptWuxiaQuest({ questId: 'SQ-MOCK-PENANCE', nowMs: h.nowMs, rewardCtx: h.buildCtx(), activeSectId: 'mock_zen_sect' }).ok).toBe(true)
      // Raw dispatch cannot fabricate the real shrine interaction; use the pure evaluator here.
      expect(execPerformM5Action({ slices: h.slices, cmd: { kind: 'quest_advance', questId: 'SQ-MOCK-PENANCE', delta: 2 }, nowMs: h.nowMs, sectRegistry: h.registry }).ok).toBe(false)
      expect(advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-MOCK-PENANCE', delta: 2, rewardCtx: h.buildCtx() }).readyToClaim).toBe(true)
      expect(claimWuxiaQuest({ questId: 'SQ-MOCK-PENANCE', currentZoneId: 'zone_mock_hq', rewardCtx: h.buildCtx() }).ok).toBe(true)
      expect((h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).penanceRemainingSeconds).toBe(0)
    }
  })

  it('applies duplicateScrollFallbackReward when scroll is pre-owned and purges active sect quests on exit with 0 scroll lock', () => {
    const h = createTestHarness()
    h.wuxiaSlice.questReceipts['SQ-MOCK-ENTRY'] = { claimedAtMs: h.nowMs }
    expect(execEnrollSect(h.slices, h.registry, 'mock_zen_sect', h.nowMs, 'inner').ok).toBe(true)
    h.sectSlice.rankId = 'mock_r1'
    ;(h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).zenScore = 60
    h.npcAffinityById.npc_mock_abbot = 15
    h.weaponMasteries.con = 50

    // Player already exchanged mock_zen_scroll_v3 at Tang Kinh Cac before running SQ-MOCK-MANUAL
    h.ownedScrollIds.push('mock_zen_scroll_v3')
    const insightBefore = h.slices.player.insightCurrent
    const combatExpBefore = h.slices.player.combatExp
    const contribBefore = h.sectSlice.contribution

    expect(
      acceptWuxiaQuest({ questId: 'SQ-MOCK-MANUAL', nowMs: h.nowMs, rewardCtx: h.buildCtx(), activeSectId: 'mock_zen_sect' }).ok,
    ).toBe(true)
    advanceWuxiaQuestProgress({ wuxiaSlice: h.wuxiaSlice, questId: 'SQ-MOCK-MANUAL', rewardCtx: h.buildCtx() })
    const claim = claimWuxiaQuest({ questId: 'SQ-MOCK-MANUAL', currentZoneId: 'zone_mock_hq', rewardCtx: h.buildCtx() })
    expect(claim).toMatchObject({ ok: true, duplicateScrollFallbackApplied: true })
    expect(h.sectSlice.contribution).toBe(contribBefore + 500)
    expect(h.slices.player.insightCurrent).toBe(insightBefore + 200 + 320)
    expect(h.slices.player.combatExp).toBe(combatExpBefore + 180)

    // Accept an in-progress sect quest, then leave sect lawfully -> active sect quest purged, V3 scroll 100% preserved
    ;(h.sectSlice.sectStateById.mock_zen_sect as unknown as MockSectPersistedState).penanceRemainingSeconds = 60
    acceptWuxiaQuest({ questId: 'SQ-MOCK-PENANCE', nowMs: h.nowMs, rewardCtx: h.buildCtx(), activeSectId: 'mock_zen_sect' })
    expect(h.wuxiaSlice.activeQuests.some((q) => q.questId === 'SQ-MOCK-PENANCE')).toBe(true)

    const leaveRes = execPerformSectAction(h.slices, h.registry, { kind: 'leave_lawfully' }, h.nowMs)
    expect(leaveRes.ok).toBe(true)
    expect(h.wuxiaSlice.activeQuests.some((q) => q.questId === 'SQ-MOCK-PENANCE')).toBe(false)
    expect(h.ownedScrollIds).toContain('mock_zen_scroll_v3')
  })
})
