import { describe, expect, it } from 'vitest'
import { createDefaultCombatSlice } from '../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../heart-method/HeartMethodSystem'
import type { MartialSectModule } from './MartialSectKit'
import { MartialSectRegistry } from './MartialSectRegistry'
import {
  addSectContribution,
  advanceSectEntryTrial,
  adjustSectMerchantPrice,
  betraySect,
  changeSectKillingIntent,
  collectSectCombatStatModifiers,
  createDefaultSectSlice,
  enrollIntoSect,
  isSectBranchNodeAllowed,
  isSectRelayExemptFromRedName,
  leaveSectLawfully,
  performActiveSectDuty,
  promoteSectRank,
  settleOfflineSectHooks,
} from './MartialSectSystem'

interface MockSectState {
  lawfulExitCleared: boolean
  branch: string
  settledSec: number
  pkDelta: number
}

function buildMockSectModule(): MartialSectModule<MockSectState> {
  return {
    identity: {
      sectId: 'mock_orthodox',
      sectElement: 'water',
      alignment: 'orthodox',
      hubZoneId: 'zone_mock_hub',
      keyNpcIds: ['npc_mock_elder'],
    },
    entryTrial: { minRealmId: 'postnatal', trialQuestIds: ['q1', 'q2'] },
    ranksAndDuties: [
      { rankId: 'mock_novice', requiredContribution: 0 },
      { rankId: 'mock_senior', requiredContribution: 250 },
    ],
    heartMethods: {
      cultivationHeartMethodIds: ['mock_cult_1'],
      combatHeartMethodIds: ['mock_box_1'],
      sectExclusive: true,
    },
    betrayalPolicy: { rejoinCooldownDays: 7, hostilesOnEnter: true },
    createDefaultState: (params) => ({
      lawfulExitCleared: false,
      branch: typeof params?.branch === 'string' ? params.branch : 'main',
      settledSec: 0,
      pkDelta: 0,
    }),
    validatePersistedState: (raw) => ({ ok: true, value: raw as MockSectState, errors: [] }),
    handleModuleDuty: (dutyId, _params, state) => {
      if (dutyId === 'clear_exit') {
        state.lawfulExitCleared = true
        return { ok: true }
      }
      return { ok: false, reason: 'unknown_duty' }
    },
    ports: {
      combatGaugeHook: {
        evaluateCombatGauge: () => ({
          sectId: 'mock_orthodox',
          gaugeNameKey: 'sects.mock.gauge',
          stateId: 'active',
          primaryValue: 10,
          secondaryValue: 0,
          capValue: 100,
          marginValue: 10,
          damageReductionFraction: 0.05,
          healingEffectivenessMultiplier: 0.85,
          critDamagePenaltyFraction: 0.1,
          skillHpDrainFraction: 0,
          blocksAlcoholConsumables: false,
          blocksConvoyPk: false,
        }),
      },
      passiveWeightHook: {
        evaluatePassiveWeight: (pid) => (pid === 'mock_passive' ? 2 : 0),
        isBranchNodeAllowed: (nodeId, state) => !(state.branch === 'main' && nodeId === 'alt_node'),
      },
      merchantPriceHook: {
        adjustMerchantPrice: (_id, silver) => Math.round(silver * 0.8),
      },
      pkComplianceHook: {
        onKillingIntentChanged: (delta, state) => {
          ;(state as unknown as MockSectState).pkDelta += delta
        },
        isRelayExemptFromRedName: () => true,
      },
      offlineSettlementHook: {
        onOfflineChuThienSettled: (sec, state) => {
          ;(state as unknown as MockSectState).settledSec += sec
        },
      },
    },
  }
}

describe('MartialSectSystem lifecycle, Rule A13 isolation & Betrayal', () => {
  it('starts sectless, enforces trial & satKhi = 0 on orthodox enrollment, promotes ranks, and dispatches all ports', () => {
    const registry = new MartialSectRegistry()
    registry.register(buildMockSectModule())
    const player = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    expect(sect.activeSectId).toBeNull()
    expect(player.sectId).toBeNull()

    // Cannot enroll when physically away from the sect mountain gate.
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'mock_orthodox',
        nowMs: 1000,
        currentZoneId: 'town_gia_hung',
      }),
    ).toEqual({ ok: false, reason: 'must_visit_sect_mountain_gate' })

    expect(advanceSectEntryTrial(sect, registry, 'mock_orthodox', 1).ok).toBe(true)
    expect(sect.trialProgressBySect.mock_orthodox?.completed).toBe(false)
    advanceSectEntryTrial(sect, registry, 'mock_orthodox', 1)
    expect(sect.trialProgressBySect.mock_orthodox?.completed).toBe(true)

    sect.satKhi = 1
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'mock_orthodox',
        nowMs: 1000,
        currentZoneId: 'zone_mock_hub',
      }),
    ).toEqual({ ok: false, reason: 'sat_khi_must_be_zero' })

    sect.satKhi = 0
    const enrolled = enrollIntoSect({
      playerSlice: player,
      progressionSlice: progression,
      combatSlice: combat,
      sectSlice: sect,
      registry,
      sectId: 'mock_orthodox',
      nowMs: 1000,
      currentZoneId: 'zone_mock_hub',
    })
    expect(enrolled.ok).toBe(true)
    expect(sect.activeSectId).toBe('mock_orthodox')
    expect(player.sectId).toBe('mock_orthodox')
    expect(sect.rankId).toBe('mock_novice')
    expect(progression.ownedCombatHeartMethodIds).toContain('mock_box_1')

    expect(promoteSectRank(sect, registry, 'innate')).toEqual({ ok: false, reason: 'insufficient_contribution' })
    addSectContribution(sect, 300)
    expect(promoteSectRank(sect, registry, 'innate')).toMatchObject({ ok: true, rankId: 'mock_senior' })

    expect(isSectBranchNodeAllowed(sect, registry, 'alt_node')).toBe(false)
    expect(adjustSectMerchantPrice(sect, registry, 'potion', 100)).toBe(80)
    expect(isSectRelayExemptFromRedName(sect, registry)).toBe(true)
    expect(changeSectKillingIntent(sect, registry, 2)).toBe(2)
    settleOfflineSectHooks(sect, registry, 120)
    expect((sect.sectStateById.mock_orthodox as unknown as MockSectState).settledSec).toBe(120)
    expect((sect.sectStateById.mock_orthodox as unknown as MockSectState).pkDelta).toBe(2)

    const statMods = collectSectCombatStatModifiers(sect, progression, registry)
    expect(statMods.modifiers.map((m) => m.stat)).toEqual([
      'criticalDamage',
      'healingEffectivenessPercent',
    ])
  })

  it('requires lawful exit trial clearance before leaving cleanly, and locks exclusives + bars rejoin on Phan Phai', () => {
    const registry = new MartialSectRegistry()
    registry.register(buildMockSectModule())
    const player = createDefaultPlayerSlice(0)
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'mock_orthodox', 2)
    enrollIntoSect({
      playerSlice: player,
      progressionSlice: progression,
      combatSlice: combat,
      sectSlice: sect,
      registry,
      sectId: 'mock_orthodox',
      nowMs: 5000,
    })
    progression.equippedHeartMethods.cultivationId = 'mock_cult_1'
    combat.equippedCombatKitId = 'mock_box_1'

    expect(
      leaveSectLawfully({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
      }),
    ).toEqual({ ok: false, reason: 'lawful_exit_trial_required' })

    // Betrayal strips & locks exclusives permanently and applies 7-day rejoin cooldown.
    const betrayed = betraySect({
      playerSlice: player,
      progressionSlice: progression,
      combatSlice: combat,
      sectSlice: sect,
      registry,
      nowMs: 10_000,
      reason: 'voluntary',
    })
    expect(betrayed.ok).toBe(true)
    expect(sect.activeSectId).toBeNull()
    expect(player.sectId).toBeNull()
    expect(combat.equippedCombatKitId).toBe('vo_mon_tan_tu_quyen')
    expect(progression.ownedCombatHeartMethodIds).not.toContain('vo_mon_basic_kit')
    expect(progression.equippedHeartMethods.cultivationId).toBe('cultivation_vo_mon_basic')
    expect(sect.lockedSectHeartMethodIds).toContain('mock_box_1')
    expect(sect.betrayalRecords).toHaveLength(1)
    expect(sect.rejoinCooldownUntilMs).toBe(10_000 + 7 * 86_400_000)

    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'mock_orthodox',
        nowMs: 999_999_999,
      }),
    ).toEqual({ ok: false, reason: 'betrayed_sect_barred' })

    // Lawful exit after clearing duty succeeds without permanent lock.
    const sect2 = createDefaultSectSlice()
    const player2 = createDefaultPlayerSlice(0)
    const prog2 = createDefaultProgressionSlice()
    const combat2 = createDefaultCombatSlice()
    advanceSectEntryTrial(sect2, registry, 'mock_orthodox', 2)
    enrollIntoSect({
      playerSlice: player2,
      progressionSlice: prog2,
      combatSlice: combat2,
      sectSlice: sect2,
      registry,
      sectId: 'mock_orthodox',
      nowMs: 5000,
    })
    performActiveSectDuty({
      dutyId: 'clear_exit',
      params: {},
      playerSlice: player2,
      progressionSlice: prog2,
      sectSlice: sect2,
      registry,
      wallNowMs: 6000,
    })
    expect(
      leaveSectLawfully({
        playerSlice: player2,
        progressionSlice: prog2,
        combatSlice: combat2,
        sectSlice: sect2,
        registry,
      }).ok,
    ).toBe(true)
    expect(sect2.lockedSectHeartMethodIds).toEqual([])
  })
})
