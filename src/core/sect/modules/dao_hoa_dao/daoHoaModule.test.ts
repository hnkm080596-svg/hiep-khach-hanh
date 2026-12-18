import { describe, expect, it } from 'vitest'
import { createDefaultCombatSlice } from '../../../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../../../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import { MartialSectRegistry } from '../../MartialSectRegistry'
import {
  advanceSectEntryTrial,
  betraySect,
  changeSectKillingIntent,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  leaveSectLawfully,
  performActiveSectDuty,
} from '../../MartialSectSystem'
import { DAO_HOA_BOUND_PILL_RECIPE_ID } from './daoHoaCatalog'
import { daoHoaModule, daoHoaPersistedStateSchema } from './daoHoaModule'


function createUnlockedTestRegistry(): MartialSectRegistry {
  const reg = new MartialSectRegistry()
  reg.register({ ...daoHoaModule, identity: { ...daoHoaModule.identity, availability: 'live' } })
  return reg
}

describe('Sect #4: Dao Hoa Dao (Rule A13 isolated module)', () => {
  it('supports neutral enrollment with satKhi > 0, elementChannelHook, and professionSynergyHook', () => {
    const defaultRegistry = createDefaultMartialSectRegistry()
    expect(defaultRegistry.get('dao_hoa_dao')?.identity.availability).toBe('locked_coming_soon')
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    changeSectKillingIntent(sect, registry, 2)
    advanceSectEntryTrial(sect, registry, 'dao_hoa_dao', 3)
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'dao_hoa_dao', currentZoneId: 'sect_dao_hoa_dao',
        nowMs: 1_000,
      }).ok,
    ).toBe(true)

    expect(
      performActiveSectDuty({
        dutyId: 'sync_hundred_arts',
        params: { masteredCount: 4 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'craft_jiu_hua_pill',
        params: { quantity: 3 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)

    const mod = registry.get('dao_hoa_dao')!
    const state = sect.sectStateById.dao_hoa_dao!
    expect(mod.ports.professionSynergyHook?.getAdditionalBoundRecipeIds?.(state)).toEqual([
      DAO_HOA_BOUND_PILL_RECIPE_ID,
    ])
    expect(mod.ports.professionSynergyHook?.getProfessionSynergyBonus?.('water', state)).toBeCloseTo(0.2, 5)
    expect(mod.ports.elementChannelHook?.resolveElementOverride?.('fire', state)).toBe('water')
    expect(mod.ports.elementChannelHook?.onChannelOpposedStatCheck?.(60, 20)).toBeGreaterThan(1)

    const gauge = evaluateActiveSectCombatGauge(sect, progression, registry)
    expect(gauge.blocksAlcoholConsumables).toBe(false)
    expect(gauge.blocksConvoyPk).toBe(false)
    expect(gauge.primaryValue).toBe(4)
    expect(gauge.secondaryValue).toBe(3)
  })

  it('enforces lawful exit trial before leaving and revokes sect assets on betrayal', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'dao_hoa_dao', 3)
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'dao_hoa_dao', currentZoneId: 'sect_dao_hoa_dao',
        nowMs: 1_000,
      }).ok,
    ).toBe(true)

    expect(
      leaveSectLawfully({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
      }),
    ).toEqual({ ok: false, reason: 'lawful_exit_trial_required' })

    expect(
      performActiveSectDuty({
        dutyId: 'clear_lawful_exit',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(
      leaveSectLawfully({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
      }).ok,
    ).toBe(true)

    advanceSectEntryTrial(sect, registry, 'dao_hoa_dao', 3)
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'dao_hoa_dao', currentZoneId: 'sect_dao_hoa_dao',
        nowMs: 3_000,
      }).ok,
    ).toBe(true)
    expect(
      betraySect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        nowMs: 4_000,
        reason: 'voluntary',
      }).ok,
    ).toBe(true)
    expect(sect.lockedSectHeartMethodIds).toContain('daohoa_dong_hai_bich_ba')
    expect(daoHoaModule.validatePersistedState({ masteredProfessionCount: 9 }).ok).toBe(false)
    expect(daoHoaPersistedStateSchema.safeParse(daoHoaModule.createDefaultState()).success).toBe(true)
  })

  it('caps daily chant duty to once per UTC day and unlocks cleanly next UTC day', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'dao_hoa_dao', 3)
    enrollIntoSect({ playerSlice: player, progressionSlice: progression, combatSlice: combat, sectSlice: sect, registry, sectId: 'dao_hoa_dao', currentZoneId: 'sect_dao_hoa_dao', nowMs: 1_000 })

    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 1_000 }).ok).toBe(true)
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 5_000 })).toEqual({ ok: false, reason: 'daily_chant_already_done' })
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 * 2 + 1_000 }).ok).toBe(true)
  })
})
