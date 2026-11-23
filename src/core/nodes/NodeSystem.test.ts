import { describe, expect, it } from 'vitest'
import { COMBAT_HEART_METHODS, getSharedPassiveById } from '../../data/heart-methods/heartMethodsCatalog'
import { DEFAULT_FIVE_BASE_STATS } from '../contracts/stats'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import { aggregateAllCombatNodeAndPassiveModifiers, getCombatBoxExecutor } from './CombatBoxExecutor'
import {
  equipSharedPassive,
  getMaxPassiveSlotsForRealm,
  respecHeartMethodNodes,
  unequipSharedPassive,
  upgradeHeartMethodNode,
} from './NodeSystem'

function makeState(): { playerSlice: PlayerSlice; progressionSlice: ProgressionSlice } {
  return {
    playerSlice: {
      realmId: 'postnatal',
      sectId: null,
      baseStats: { ...DEFAULT_FIVE_BASE_STATS },
      insightCurrent: 500,
      totalInsightGained: 500,
      combatExp: 200,
      professionExp: 0,
      chuThienRemainderSeconds: 0,
      insightPerSecondBase: 1,
      staminaCurrent: 480,
      staminaMax: 480,
      staminaLastRefillMs: 0,
      spritePackId: 'vo_mon_nam_ba026',
    },
    progressionSlice: {
      equippedHeartMethods: { cultivationId: 'cultivation_vo_mon_basic', professionId: null },
      ownedCultivationHeartMethodIds: ['cultivation_vo_mon_basic'],
      ownedCombatHeartMethodIds: ['vo_mon_basic_kit', 'thanh_phong_kiem_quyet'],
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
  }
}

describe('NodeSystem, Shared Passive Pool, and GenericCombatBoxExecutor', () => {
  it('upgrades direct + passive_unlock nodes, binds passives by ID across kits, and revokes on Respec', () => {
    const { playerSlice, progressionSlice } = makeState()
    const kit = COMBAT_HEART_METHODS[0]!

    // Prerequisite blocks unlocking passive before vo_mon_node_might.
    const blocked = upgradeHeartMethodNode({
      playerSlice,
      progressionSlice,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
      nodeId: 'vo_mon_node_p_steady',
    })
    expect(blocked.ok).toBe(false)
    expect(blocked.reason).toBe('prerequisite_not_met')

    const upDirect = upgradeHeartMethodNode({
      playerSlice,
      progressionSlice,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
      nodeId: 'vo_mon_node_might',
    })
    expect(upDirect.ok).toBe(true)
    expect(playerSlice.insightCurrent).toBe(470)

    const upPassive = upgradeHeartMethodNode({
      playerSlice,
      progressionSlice,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
      nodeId: 'vo_mon_node_p_steady',
    })
    expect(upPassive.ok).toBe(true)
    expect(progressionSlice.unlockedPassiveIds).toContain('passive_steady_stance')

    expect(getMaxPassiveSlotsForRealm('postnatal')).toBe(4)
    expect(getMaxPassiveSlotsForRealm('great_grandmaster')).toBe(7)
    expect(equipSharedPassive(playerSlice, progressionSlice, 'passive_steady_stance').ok).toBe(true)

    const executor = getCombatBoxExecutor(kit.archetype)
    const passiveDefs = progressionSlice.equippedPassiveIds
      .map((id) => getSharedPassiveById(id))
      .filter((p): p is NonNullable<typeof p> => p !== undefined)
    const scaled = executor.resolveActiveSkills(
      kit,
      progressionSlice.combatTechniqueProgress[kit.id]!.nodeLevels,
      passiveDefs,
      2,
    )
    expect(scaled[0]!.powerMultiplier).toBeGreaterThan(kit.skills[0]!.powerMultiplier)

    const mods = aggregateAllCombatNodeAndPassiveModifiers({
      combatKit: kit,
      combatNodeLevels: progressionSlice.combatTechniqueProgress[kit.id]!.nodeLevels,
      equippedPassives: passiveDefs,
    })
    expect(mods.some((m) => m.stat === 'might')).toBe(true)
    expect(mods.some((m) => m.stat === 'defense')).toBe(true)

    // Respec refunds all spent insight and revokes unlocked + equipped passive.
    const respec = respecHeartMethodNodes({
      playerSlice,
      progressionSlice,
      scope: 'combat',
      techniqueId: kit.id,
      nodes: kit.nodes,
    })
    expect(respec.refundedInsight).toBe(180)
    expect(playerSlice.insightCurrent).toBe(500)
    expect(progressionSlice.unlockedPassiveIds).toEqual([])
    expect(progressionSlice.equippedPassiveIds).toEqual([])
    expect(unequipSharedPassive(progressionSlice, 'passive_steady_stance').ok).toBe(false)
  })
})
