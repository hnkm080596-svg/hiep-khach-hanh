// Rule A13 Martial Sect Isolation Kit with 8 narrow extension ports covering all 5 Wu Xing sects.
// Core systems only invoke this narrow interface and never branch on concrete sectId values.

import type { DualSealAffixDef } from '../contracts/dualSealAffix'
import type {
  CombatHeartMethodDef,
  CultivationHeartMethodDef,
  SharedPassiveDef,
} from '../contracts/progression'
import type { SectCombatGaugeSnapshot } from '../contracts/sect'
import type { ElementType } from '../foundation/element'
import type { SectId, SkillId, ZoneId } from '../foundation/ids'
import type { RealmId } from '../foundation/realm'
import type { SaveSliceValidationResult } from '../foundation/saveContracts'

export type MartialSectId = SectId | null

export type SectAlignment = 'orthodox' | 'unorthodox' | 'neutral'

// Canonical list of 8 narrow ports defined in Architecture Law 6 / Rule A13.
export const MARTIAL_SECT_KIT_PORT_NAMES = [
  'combatGaugeHook',
  'elementChannelHook',
  'passiveWeightHook',
  'merchantPriceHook',
  'pkComplianceHook',
  'offlineSettlementHook',
  'professionSynergyHook',
  'marketIntelHook',
] as const

export type MartialSectKitPortName = (typeof MARTIAL_SECT_KIT_PORT_NAMES)[number]

export interface SectIdentity {
  readonly sectId: SectId
  readonly sectElement: ElementType
  readonly alignment: SectAlignment
  readonly hubZoneId: ZoneId
  readonly keyNpcIds: readonly string[]
}

export interface SectEntryTrial {
  readonly minRealmId?: string
  readonly trialQuestIds: readonly string[]
}

export interface SectRankDuty {
  readonly rankId: string
  readonly requiredContribution: number
  readonly branch?: string
}

export interface SectHeartMethodGrant {
  readonly cultivationHeartMethodIds: readonly SkillId[]
  readonly combatHeartMethodIds: readonly SkillId[]
  readonly sectExclusive: true
}

export interface SectBetrayalPolicy {
  readonly rejoinCooldownDays: number
  readonly hostilesOnEnter: boolean
}

// Port 1: Combat Gauge / Counter / Burn-Burst hook (e.g. Shaolin, Wudang, Five Venoms, Peach Blossom, Beggar).
export interface SectCombatGaugeHook {
  onCombatTick?(dtSeconds: number, state: Record<string, unknown>): void
  onHitResolved?(damageDealt: number, state: Record<string, unknown>): number
  evaluateCombatGauge?(
    state: Record<string, unknown>,
    ctx: { readonly satKhi: number; readonly activePassiveWeight: number },
  ): SectCombatGaugeSnapshot
}

// Port 2: Dynamic Element Override & Channeling Opposed-Stat hook.
export interface SectElementChannelHook {
  resolveElementOverride?(baseElement: ElementType, state: Record<string, unknown>): ElementType
  onChannelOpposedStatCheck?(casterSpirit: number, targetSpirit: number): number
}

// Port 3: Passive Weight (e.g. Evil Intent weight) & Branch-only Node hook.
export interface SectPassiveWeightHook {
  evaluatePassiveWeight?(passiveId: string, state: Record<string, unknown>): number
  isBranchNodeAllowed?(nodeId: string, state: Record<string, unknown>): boolean
}

// Port 4: Consumable & Town Merchant Price Policy hook.
export interface SectMerchantPriceHook {
  adjustMerchantPrice?(itemId: string, baseSilver: number, state: Record<string, unknown>): number
}

// Port 5: PK / Killing Intent Violation & Relay Exemption Policy hook.
export interface SectPkComplianceHook {
  onKillingIntentChanged?(delta: number, state: Record<string, unknown>): void
  isRelayExemptFromRedName?(state: Record<string, unknown>): boolean
}

// Port 6: Offline Chu Thien Settlement hook.
export interface SectOfflineSettlementContext {
  readonly cultivationId: string
  readonly satKhi: number
  readonly realmId: RealmId
}

export interface SectOfflineSettlementHook {
  onOfflineChuThienSettled?(
    offlineSeconds: number,
    state: Record<string, unknown>,
    ctx?: SectOfflineSettlementContext,
  ): void
}

// Port 7: Multi-Profession Synergy & Bound Recipe hook.
export interface SectProfessionSynergyHook {
  getAdditionalBoundRecipeIds?(state: Record<string, unknown>): readonly string[]
  getProfessionSynergyBonus?(professionId: string, state: Record<string, unknown>): number
}

// Port 8: Consignment Market Slot Delta & VPS Shard Intel Feed hook.
export interface SectMarketIntelHook {
  getConsignmentSlotDelta?(state: Record<string, unknown>): number
  canAccessShardIntelFeed?(state: Record<string, unknown>): boolean
}

export interface MartialSectKitPorts {
  readonly combatGaugeHook?: SectCombatGaugeHook
  readonly elementChannelHook?: SectElementChannelHook
  readonly passiveWeightHook?: SectPassiveWeightHook
  readonly merchantPriceHook?: SectMerchantPriceHook
  readonly pkComplianceHook?: SectPkComplianceHook
  readonly offlineSettlementHook?: SectOfflineSettlementHook
  readonly professionSynergyHook?: SectProfessionSynergyHook
  readonly marketIntelHook?: SectMarketIntelHook
}

export interface SectModuleDutyContext {
  readonly satKhi: number
  readonly wallNowMs: number
  readonly rankId: string | null
  readonly unlockedPassiveIds: readonly string[]
  readonly equippedPassiveIds: readonly string[]
}

export interface SectModuleDutyResult {
  readonly ok: boolean
  readonly reason?: string
  readonly contributionDelta?: number
  readonly unlockedCultivationId?: string
  readonly unlockedCombatKitId?: string
  readonly unlockedPassiveId?: string
  readonly purgePassiveIds?: readonly string[]
  readonly purgeCultivationIds?: readonly string[]
  readonly clearSatKhi?: boolean
}

export interface SectModuleContentCatalog {
  readonly cultivationMethods: readonly CultivationHeartMethodDef[]
  readonly combatBoxes: readonly CombatHeartMethodDef[]
  readonly passives: readonly SharedPassiveDef[]
  readonly dualSealAffixes?: readonly DualSealAffixDef[]
}

export interface MartialSectModule<TPersisted = Record<string, unknown>> {
  readonly identity: SectIdentity
  readonly entryTrial: SectEntryTrial
  readonly ranksAndDuties: readonly SectRankDuty[]
  readonly heartMethods: SectHeartMethodGrant
  readonly betrayalPolicy: SectBetrayalPolicy
  readonly ports: MartialSectKitPorts
  readonly content?: SectModuleContentCatalog
  createDefaultState(params?: Record<string, unknown>): TPersisted
  validatePersistedState(raw: unknown): SaveSliceValidationResult<TPersisted>
  handleModuleDuty?(
    dutyId: string,
    params: Record<string, unknown>,
    persistedState: TPersisted,
    ctx: SectModuleDutyContext,
  ): SectModuleDutyResult
}

const MS_PER_UTC_DAY = 86_400_000

// Enforces once-per-UTC-day chant cap across isolated Rule A13 sect modules.
export function tryConsumeDailyChantDayBucket(
  params: Record<string, unknown>,
  state: { lastDailyChantDayBucket: number },
  wallNowMs: number,
): boolean {
  const dayBucket =
    typeof params.utcDayBucket === 'number' && Number.isFinite(params.utcDayBucket)
      ? Math.trunc(params.utcDayBucket)
      : Math.floor(Math.max(0, wallNowMs) / MS_PER_UTC_DAY)
  if (state.lastDailyChantDayBucket >= dayBucket) {
    return false
  }
  state.lastDailyChantDayBucket = dayBucket
  return true
}
