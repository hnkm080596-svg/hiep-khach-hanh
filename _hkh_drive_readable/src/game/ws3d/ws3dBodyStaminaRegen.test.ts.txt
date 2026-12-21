// Regression test for Ch.3 Cuu Chuyen battleStaminaRegenBonus live sync into combat stamina regen.
import { describe, expect, it } from 'vitest'
import {
  buildBodyLayer1Contribution,
  createInitialBodyChaptersV3State,
  MAX_CUU_CHUYEN_STEPS,
  MERIDIAN_IDS,
} from '@/core/body/BodyMeridiansV3'
import { createDefaultEquipmentSlice } from '@/core/equipment/EquipmentSystem'
import { createDefaultProgressionSlice } from '@/core/heart-method/HeartMethodSystem'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import { assembleUnitStats } from '@/core/stats/UnitStatAssembler'
import { syncPlayerXinfaStaminaSpec } from '@/core/world-combat/WorldCombatCastHelper'
import type { WorldCombatM2Context } from '@/core/world-combat/WorldCombatM2Bridge'

function makePlayerActor(): Parameters<typeof syncPlayerXinfaStaminaSpec>[0] {
  return {
    maxBattleStamina: 100,
    battleStamina: 0,
    battleStaminaRegenPerSec: 10,
    autoAttackStaminaCost: 15,
  } as Parameters<typeof syncPlayerXinfaStaminaSpec>[0]
}

describe('ws3d/combat Cuu Chuyen battleStaminaRegenBonus sync', () => {
  it('uses Layer-1 assembled battleStaminaRegenPerSec (incl. Cuu Chuyen) even when xinfaStaminaSpec fallback is set', () => {
    const baseState = createInitialBodyChaptersV3State()
    const baseAssembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [buildBodyLayer1Contribution(baseState)],
    })

    const state = createInitialBodyChaptersV3State()
    state.toiCotLevel = 6
    for (const id of MERIDIAN_IDS) state.meridianRanks[id] = 1
    state.cuuChuyenStep = MAX_CUU_CHUYEN_STEPS

    const assembled = assembleUnitStats({
      realmId: 'postnatal',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      contributions: [buildBodyLayer1Contribution(state)],
    })
    expect(assembled.battleStaminaRegenPerSec).toBeGreaterThan(baseAssembled.battleStaminaRegenPerSec + 8)

    const player = makePlayerActor()
    const m2Context: WorldCombatM2Context = {
      progression: createDefaultProgressionSlice(),
      equipment: createDefaultEquipmentSlice(),
      xinfaStaminaSpec: {
        maxBattleStamina: 100,
        regenPerSec: 10,
        autoAttackCost: 15,
      },
      getV3AssembledStats: () => assembled,
    }

    syncPlayerXinfaStaminaSpec(player, m2Context, true)
    expect(player.battleStaminaRegenPerSec).toBeCloseTo(assembled.battleStaminaRegenPerSec, 4)
    expect(player.battleStaminaRegenPerSec).toBeGreaterThan(18)
    expect(player.battleStamina).toBe(player.maxBattleStamina)
  })

  it('falls back to explicit xinfaStaminaSpec when getV3AssembledStats is absent', () => {
    const player = makePlayerActor()
    const m2Context: WorldCombatM2Context = {
      progression: createDefaultProgressionSlice(),
      equipment: createDefaultEquipmentSlice(),
      xinfaStaminaSpec: {
        maxBattleStamina: 140,
        regenPerSec: 12.5,
        autoAttackCost: 12,
      },
    }

    syncPlayerXinfaStaminaSpec(player, m2Context, true)
    expect(player.maxBattleStamina).toBe(140)
    expect(player.battleStaminaRegenPerSec).toBe(12.5)
    expect(player.autoAttackStaminaCost).toBe(12)
  })
})
