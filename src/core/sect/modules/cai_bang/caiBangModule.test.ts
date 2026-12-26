import { describe, expect, it } from 'vitest'
import { createDefaultCombatSlice } from '../../../../services/save/slices/combatSlice'
import { createDefaultEquipmentSlice } from '../../../../services/save/slices/equipmentSlice'
import { createDefaultPlayerSlice } from '../../../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../../../heart-method/HeartMethodSystem'
import { LocalConsignmentMarket } from '../../../market/LocalConsignmentMarket'
import { createDefaultProfessionEconomySlice } from '../../../profession/WuXingProfessionSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import { MartialSectRegistry } from '../../MartialSectRegistry'
import {
  advanceSectEntryTrial,
  betraySect,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  leaveSectLawfully,
  performActiveSectDuty,
  promoteSectRank,
} from '../../MartialSectSystem'
import { caiBangModule, caiBangPersistedStateSchema } from './caiBangModule'


function createUnlockedTestRegistry(): MartialSectRegistry {
  const reg = new MartialSectRegistry()
  reg.register({ ...caiBangModule, identity: { ...caiBangModule.identity, availability: 'live' } })
  return reg
}

describe('Sect #5: Cai Bang (Rule A13 isolated module & Market Intel Hook)', () => {
  it('enforces -2/+2 Consignment Market slots by branch, bound_* rejection, and pouch intel gating', () => {
    const defaultRegistry = createDefaultMartialSectRegistry()
    expect(defaultRegistry.get('cai_bang')?.identity.availability).toBe('locked_coming_soon')
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const equipment = createDefaultEquipmentSlice()
    const economy = createDefaultProfessionEconomySlice(1_000)
    const sect = createDefaultSectSlice()
    const market = new LocalConsignmentMarket()

    equipment.silver = 5_000
    equipment.materials.bound_cuu_hoa_ngoc_lo_hoan = 2
    expect(
      market.createListing({
        listingId: 'bad_bound',
        sellerId: 'player',
        itemKind: 'material',
        materialId: 'bound_cuu_hoa_ngoc_lo_hoan',
        quantity: 1,
        unitPriceSilver: 100,
        nowMs: 1_000,
        equipmentSlice: equipment,
        economySlice: economy,
      }),
    ).toEqual({ ok: false, reason: 'item_bound_untradable' })

    advanceSectEntryTrial(sect, registry, 'cai_bang', 3, 'o_y')
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'cai_bang', currentZoneId: 'sect_cai_bang',
        nowMs: 1_000,
        branch: 'o_y',
      }).ok,
    ).toBe(true)

    expect(market.getMaxSlots(economy, sect, registry)).toBe(3)
    const mod = registry.get('cai_bang')!
    expect(mod.ports.marketIntelHook?.canAccessShardIntelFeed?.(sect.sectStateById.cai_bang!)).toBe(true)

    // Promote rank then switch branch weekly o_y -> tinh_y (same week blocked on repeat).
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 1 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'chant',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 2 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'weekly_chore',
        params: { utcWeekBucket: 3 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(promoteSectRank(sect, registry, 'innate')).toMatchObject({ ok: true, rankId: 'cb_oy_4_tui' })

    expect(
      performActiveSectDuty({
        dutyId: 'switch_branch_weekly',
        params: { utcWeekBucket: 4 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }).ok,
    ).toBe(true)
    expect(sect.rankId).toBe('cb_ty_4_tui')
    expect(market.getMaxSlots(economy, sect, registry)).toBe(5)
    expect(
      performActiveSectDuty({
        dutyId: 'switch_branch_weekly',
        params: { utcWeekBucket: 4 },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }),
    ).toEqual({ ok: false, reason: 'branch_switch_cooldown_active' })

    const gauge = evaluateActiveSectCombatGauge(sect, progression, registry)
    expect(gauge.blocksAlcoholConsumables).toBe(false)
    expect(gauge.blocksConvoyPk).toBe(false)
  })

  it('supports promote_pouch up to 9, lawful exit, and betrayal asset locking', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'cai_bang', 3, 'tinh_y')
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'cai_bang', currentZoneId: 'sect_cai_bang',
        nowMs: 1_000,
        branch: 'tinh_y',
      }).ok,
    ).toBe(true)

    for (let i = 0; i < 6; i += 1) {
      expect(
        performActiveSectDuty({
          dutyId: 'promote_pouch',
          params: {},
          playerSlice: player,
          progressionSlice: progression,
          sectSlice: sect,
          registry,
          wallNowMs: 2_000,
        }).ok,
      ).toBe(true)
    }
    expect(
      performActiveSectDuty({
        dutyId: 'promote_pouch',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 2_000,
      }),
    ).toEqual({ ok: false, reason: 'max_pouch_reached' })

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
      betraySect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        nowMs: 3_000,
        reason: 'voluntary',
      }).ok,
    ).toBe(true)
    expect(sect.lockedSectHeartMethodIds).toContain('caibang_hon_thien_cong')
    expect(caiBangModule.validatePersistedState({ pouchCount: 12 }).ok).toBe(false)
    expect(caiBangPersistedStateSchema.safeParse(caiBangModule.createDefaultState()).success).toBe(true)
  })

  it('caps daily chant duty to once per UTC day and unlocks cleanly next UTC day', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'cai_bang', 3, 'tinh_y')
    enrollIntoSect({ playerSlice: player, progressionSlice: progression, combatSlice: combat, sectSlice: sect, registry, sectId: 'cai_bang', currentZoneId: 'sect_cai_bang', nowMs: 1_000, branch: 'tinh_y' })

    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 1_000 }).ok).toBe(true)
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 5_000 })).toEqual({ ok: false, reason: 'daily_chant_already_done' })
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 * 2 + 1_000 }).ok).toBe(true)
  })
})
