import { describe, expect, it } from 'vitest'
import { createDefaultCombatSlice } from '../../../../services/save/slices/combatSlice'
import { createDefaultPlayerSlice } from '../../../../services/save/slices/playerSlice'
import { createDefaultProgressionSlice } from '../../../heart-method/HeartMethodSystem'
import { createDefaultMartialSectRegistry } from '../../defaultSectRegistry'
import { MartialSectRegistry } from '../../MartialSectRegistry'
import {
  adjustSectMerchantPrice,
  advanceSectEntryTrial,
  betraySect,
  changeSectKillingIntent,
  createDefaultSectSlice,
  enrollIntoSect,
  evaluateActiveSectCombatGauge,
  isSectRelayExemptFromRedName,
  leaveSectLawfully,
  performActiveSectDuty,
} from '../../MartialSectSystem'
import { nguDocModule, nguDocPersistedStateSchema } from './nguDocModule'


function createUnlockedTestRegistry(): MartialSectRegistry {
  const reg = new MartialSectRegistry()
  reg.register({ ...nguDocModule, identity: { ...nguDocModule.identity, availability: 'live' } })
  return reg
}

describe('Sect #3: Ngu Doc Giao (Rule A13 isolated module)', () => {
  it('allows enrollment with satKhi > 0, exempts red-name cave relay, and charges +20% town merchant tax', () => {
    const defaultRegistry = createDefaultMartialSectRegistry()
    expect(defaultRegistry.get('ngu_doc')?.identity.availability).toBe('locked_coming_soon')
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    changeSectKillingIntent(sect, registry, 4)
    advanceSectEntryTrial(sect, registry, 'ngu_doc', 3)
    const enrollRes = enrollIntoSect({
      playerSlice: player,
      progressionSlice: progression,
      combatSlice: combat,
      sectSlice: sect,
      registry,
      sectId: 'ngu_doc', currentZoneId: 'sect_ngu_doc',
      nowMs: 1_000,
    })

    expect(enrollRes.ok).toBe(true)
    expect(isSectRelayExemptFromRedName(sect, registry)).toBe(true)
    expect(adjustSectMerchantPrice(sect, registry, 'merchant_item', 100)).toBe(120)

    const gauge = evaluateActiveSectCombatGauge(sect, progression, registry)
    expect(gauge.blocksAlcoholConsumables).toBe(false)
    expect(gauge.blocksConvoyPk).toBe(false)
  })

  it('manages Natal Bug selection/feeding, weekly chore idempotency, and lawful exit vs betrayal', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'ngu_doc', 3)
    expect(
      enrollIntoSect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        sectId: 'ngu_doc', currentZoneId: 'sect_ngu_doc',
        nowMs: 1_000,
      }).ok,
    ).toBe(true)

    expect(
      performActiveSectDuty({
        dutyId: 'select_natal_bug',
        params: { bugType: 'bang_tam' },
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 5_000,
      }).ok,
    ).toBe(true)
    expect(
      performActiveSectDuty({
        dutyId: 'feed_natal_bug',
        params: {},
        playerSlice: player,
        progressionSlice: progression,
        sectSlice: sect,
        registry,
        wallNowMs: 5_000,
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
        wallNowMs: 5_000,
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
        wallNowMs: 5_000,
      }),
    ).toEqual({ ok: false, reason: 'weekly_chore_already_done' })

    const parsed = nguDocPersistedStateSchema.safeParse(sect.sectStateById.ngu_doc)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.natalBugType).toBe('bang_tam')
      expect(parsed.data.natalBugFedUntilMs).toBeGreaterThan(5_000)
    }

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
        wallNowMs: 6_000,
      }).ok,
    ).toBe(true)
    expect(
      betraySect({
        playerSlice: player,
        progressionSlice: progression,
        combatSlice: combat,
        sectSlice: sect,
        registry,
        nowMs: 10_000,
        reason: 'voluntary',
      }).ok,
    ).toBe(true)
    expect(sect.lockedSectHeartMethodIds).toContain('ngudoc_mieu_cuong_dan_co')
    expect(nguDocModule.validatePersistedState({ sectElement: 'wood' }).ok).toBe(false)
  })

  it('caps daily chant duty to once per UTC day and unlocks cleanly next UTC day', () => {
    const registry = createUnlockedTestRegistry()
    const player = createDefaultPlayerSlice()
    const progression = createDefaultProgressionSlice()
    const combat = createDefaultCombatSlice()
    const sect = createDefaultSectSlice()

    advanceSectEntryTrial(sect, registry, 'ngu_doc', 3)
    enrollIntoSect({ playerSlice: player, progressionSlice: progression, combatSlice: combat, sectSlice: sect, registry, sectId: 'ngu_doc', currentZoneId: 'sect_ngu_doc', nowMs: 1_000 })

    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 1_000 }).ok).toBe(true)
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 + 5_000 })).toEqual({ ok: false, reason: 'daily_chant_already_done' })
    expect(performActiveSectDuty({ dutyId: 'chant', params: {}, playerSlice: player, progressionSlice: progression, sectSlice: sect, registry, wallNowMs: 86_400_000 * 2 + 1_000 }).ok).toBe(true)
  })
})
