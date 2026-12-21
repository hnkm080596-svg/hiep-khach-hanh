import { describe, expect, it } from 'vitest'
import type { MartialSectModule } from './MartialSectKit'
import { createDefaultMartialSectId, MartialSectRegistry } from './MartialSectRegistry'

interface MockSectState {
  readonly discipline: number
}

function createMockSectModule(sectId = 'mock_wuxia_sect'): MartialSectModule<MockSectState> {
  return {
    identity: {
      sectId,
      sectElement: 'metal',
      alignment: 'orthodox',
      hubZoneId: 'zone_mock_hub',
      keyNpcIds: ['npc_elder'],
    },
    entryTrial: {
      minRealmId: 'postnatal',
      trialQuestIds: ['quest_mock_trial'],
    },
    ranksAndDuties: [{ rankId: 'outer_disciple', requiredContribution: 0 }],
    heartMethods: {
      cultivationHeartMethodIds: ['hm_mock_cult'],
      combatHeartMethodIds: ['hm_mock_combat'],
      sectExclusive: true,
    },
    betrayalPolicy: {
      rejoinCooldownDays: 7,
      hostilesOnEnter: true,
    },
    ports: {
      combatGaugeHook: {
        onCombatTick: () => {},
        onHitResolved: (dmg) => dmg,
      },
      elementChannelHook: {
        resolveElementOverride: (el) => el,
        onChannelOpposedStatCheck: (a, b) => a - b,
      },
      passiveWeightHook: {
        evaluatePassiveWeight: () => 1,
        isBranchNodeAllowed: () => true,
      },
      merchantPriceHook: {
        adjustMerchantPrice: (_id, silver) => silver,
      },
      pkComplianceHook: {
        onKillingIntentChanged: () => {},
        isRelayExemptFromRedName: () => false,
      },
      offlineSettlementHook: {
        onOfflineChuThienSettled: () => {},
      },
      professionSynergyHook: {
        getAdditionalBoundRecipeIds: () => [],
        getProfessionSynergyBonus: () => 0,
      },
      marketIntelHook: {
        getConsignmentSlotDelta: () => 0,
        canAccessShardIntelFeed: () => false,
      },
    },
    createDefaultState: () => ({ discipline: 0 }),
    validatePersistedState: (raw) => {
      if (
        typeof raw === 'object' &&
        raw !== null &&
        typeof (raw as { discipline?: unknown }).discipline === 'number'
      ) {
        return { ok: true, value: raw as MockSectState, errors: [] }
      }
      return { ok: false, errors: ['invalid_mock_sect_state'] }
    },
  }
}

describe('MartialSectRegistry (Rule A13)', () => {
  it('defaults to null (sectless) and registers isolated modules safely', () => {
    expect(createDefaultMartialSectId()).toBeNull()

    const registry = new MartialSectRegistry()
    expect(registry.get(null)).toBeUndefined()

    const mod = createMockSectModule()
    registry.register(mod)

    expect(registry.listRegisteredIds()).toEqual(['mock_wuxia_sect'])
    expect(registry.get('mock_wuxia_sect')).toBe(mod)
    expect(mod.createDefaultState()).toEqual({ discipline: 0 })
    expect(mod.validatePersistedState({ discipline: 5 }).ok).toBe(true)
    expect(mod.validatePersistedState(null).ok).toBe(false)
    expect(() => registry.register(createMockSectModule())).toThrow(/Duplicate/)
  })
})
