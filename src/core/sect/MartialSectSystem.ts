// Authoritative Martial Sect System managing Sectless (null) origin, Trials,
// Enrollment, Rank ladders, Lawful Exit, Betrayal (Phan Phai), and all 8 MartialSectKit ports.
// Strictly Rule A13 compliant: ZERO concrete sectId values or branches exist in this file.

import type { ProgressionSlice } from '../contracts/progression'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectActionOutcome, SectCombatGaugeSnapshot, SectSlice } from '../contracts/sect'
import type { StatModifier } from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import type { SectOfflineSettlementContext } from './MartialSectKit'
import type { MartialSectRegistry } from './MartialSectRegistry'
import {
  applyModuleDutySideEffects,
  forfeitTatteredPageOnSectEnroll,
  getSectBranchRanks,
  revokeSectExclusiveAssets,
} from './sectLifecycleHelpers'

const MS_PER_DAY = 86_400_000

const SECTLESS_GAUGE_SNAPSHOT: SectCombatGaugeSnapshot = {
  sectId: null,
  gaugeNameKey: 'sects.sectless.gauge',
  stateId: 'sectless',
  primaryValue: 0,
  secondaryValue: 0,
  capValue: 0,
  marginValue: 0,
  damageReductionFraction: 0,
  healingEffectivenessMultiplier: 1,
  critDamagePenaltyFraction: 0,
  skillHpDrainFraction: 0,
  blocksAlcoholConsumables: false,
  blocksConvoyPk: false,
}

export function createDefaultSectSlice(): SectSlice {
  return {
    activeSectId: null,
    satKhi: 0,
    contribution: 0,
    rankId: null,
    trialProgressBySect: {},
    betrayalRecords: [],
    rejoinCooldownUntilMs: 0,
    sectStateById: {},
    lockedSectHeartMethodIds: [],
    lockedSectPassiveIds: [],
  }
}

export function advanceSectEntryTrial(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
  sectId: string,
  steps = 1,
  branch?: string,
): SectActionOutcome {
  const mod = registry.get(sectId)
  if (!mod) return { ok: false, reason: 'unknown_sect' }
  if (mod.identity.availability === 'locked_coming_soon') {
    return { ok: false, reason: 'sect_not_open_yet' }
  }
  const prev = sectSlice.trialProgressBySect[sectId] ?? { stepsCompleted: 0, completed: false }
  const maxSteps = Math.max(1, mod.entryTrial.trialQuestIds.length)
  const nextSteps = Math.min(maxSteps, prev.stepsCompleted + Math.max(1, Math.trunc(steps)))
  sectSlice.trialProgressBySect[sectId] = {
    stepsCompleted: nextSteps,
    completed: nextSteps >= maxSteps,
    ...(branch ?? prev.selectedBranch ? { selectedBranch: branch ?? prev.selectedBranch } : {}),
  }
  return { ok: true, sectId }
}

export function enrollIntoSect(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatSlice: CombatSlice
  readonly sectSlice: SectSlice
  readonly registry: MartialSectRegistry
  readonly sectId: string
  readonly nowMs: number
  readonly currentZoneId?: string
  readonly branch?: string
  readonly starterCombatKitId?: string
  readonly initialStateParams?: Readonly<Record<string, unknown>>
}): SectActionOutcome {
  const { playerSlice, progressionSlice, sectSlice, registry, sectId, nowMs } = input
  if (sectSlice.activeSectId !== null) return { ok: false, reason: 'already_in_sect' }
  const mod = registry.get(sectId)
  if (!mod) return { ok: false, reason: 'unknown_sect' }
  if (mod.identity.availability === 'locked_coming_soon') {
    return { ok: false, reason: 'sect_not_open_yet' }
  }
  if (new Set(sectSlice.betrayalRecords.map((b) => b.sectId)).has(sectId)) {
    return { ok: false, reason: 'betrayed_sect_barred' }
  }
  if (nowMs < sectSlice.rejoinCooldownUntilMs) {
    return { ok: false, reason: 'rejoin_cooldown_active' }
  }
  if (mod.identity.alignment === 'orthodox' && sectSlice.satKhi > 0) {
    return { ok: false, reason: 'sat_khi_must_be_zero' }
  }
  if (input.currentZoneId !== undefined && input.currentZoneId !== mod.identity.hubZoneId) {
    return { ok: false, reason: 'must_visit_sect_mountain_gate' }
  }
  const trial = sectSlice.trialProgressBySect[sectId]
  const chosenBranch = input.branch ?? trial?.selectedBranch
  const starterBox =
    input.starterCombatKitId && mod.heartMethods.combatHeartMethodIds.includes(input.starterCombatKitId)
      ? input.starterCombatKitId
      : mod.heartMethods.combatHeartMethodIds[0]

  const state = mod.createDefaultState({
    ...(chosenBranch ? { branch: chosenBranch } : {}),
    ...(starterBox ? { starterBoxId: starterBox } : {}),
    ...(input.initialStateParams ?? {}),
  }) as Record<string, unknown>

  sectSlice.activeSectId = sectId
  playerSlice.sectId = sectId
  sectSlice.contribution = 0
  sectSlice.sectStateById[sectId] = state
  const ranks = getSectBranchRanks(mod, state)
  sectSlice.rankId = ranks[0]?.rankId ?? null

  const starterCult = mod.heartMethods.cultivationHeartMethodIds[0]
  if (starterCult && !progressionSlice.ownedCultivationHeartMethodIds.includes(starterCult)) {
    progressionSlice.ownedCultivationHeartMethodIds.push(starterCult)
  }
  if (starterBox && !progressionSlice.ownedCombatHeartMethodIds.includes(starterBox)) {
    progressionSlice.ownedCombatHeartMethodIds.push(starterBox)
    progressionSlice.combatTechniqueProgress[starterBox] = { level: 1, nodeLevels: {} }
  }

  forfeitTatteredPageOnSectEnroll({
    progressionSlice,
    combatSlice: input.combatSlice,
    registry,
    starterBox,
  })

  return {
    ok: true,
    sectId,
    rankId: sectSlice.rankId,
    contribution: 0,
    gauge: evaluateActiveSectCombatGauge(sectSlice, progressionSlice, registry),
  }
}

export function addSectContribution(sectSlice: SectSlice, delta: number): SectActionOutcome {
  if (sectSlice.activeSectId === null) return { ok: false, reason: 'not_in_sect' }
  const safe = Number.isFinite(delta) && delta > 0 ? Math.round(delta) : 0
  sectSlice.contribution += safe
  return { ok: true, sectId: sectSlice.activeSectId, contribution: sectSlice.contribution }
}

export function meetsSectRankRealm(realmId: RealmId, nextIndex: number): boolean {
  return getRealmTierIndex(realmId) >= Math.min(3, nextIndex)
}

export function promoteSectRank(sectSlice: SectSlice, registry: MartialSectRegistry, realmId: RealmId = 'postnatal'): SectActionOutcome {
  const sectId = sectSlice.activeSectId
  if (!sectId) return { ok: false, reason: 'not_in_sect' }
  const mod = registry.get(sectId)
  if (!mod) return { ok: false, reason: 'unknown_sect' }
  const ranks = getSectBranchRanks(mod, sectSlice.sectStateById[sectId])
  const idx = ranks.findIndex((r) => r.rankId === sectSlice.rankId)
  const next = ranks[idx + 1]
  if (!next) return { ok: false, reason: 'max_rank_reached' }
  if (sectSlice.contribution < next.requiredContribution) {
    return { ok: false, reason: 'insufficient_contribution' }
  }
  const targetRankIdx = (idx >= 0 ? idx : 0) + 1
  if (!meetsSectRankRealm(realmId, targetRankIdx)) return { ok: false, reason: 'insufficient_sect_realm' }
  const hasRankTrial = Boolean(
    mod.sectQuests?.some((q) => q.pillar === 'rank_trial' && q.grantsRankClearanceIndex === targetRankIdx),
  )
  const state = sectSlice.sectStateById[sectId]
  const clearedIdx = typeof state?.rankTrialClearedIndex === 'number' ? state.rankTrialClearedIndex : undefined
  if (hasRankTrial && clearedIdx !== undefined && clearedIdx < targetRankIdx) {
    return { ok: false, reason: 'rank_trial_required' }
  }
  sectSlice.rankId = next.rankId
  return { ok: true, sectId, rankId: sectSlice.rankId, contribution: sectSlice.contribution }
}

export function leaveSectLawfully(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatSlice: CombatSlice
  readonly sectSlice: SectSlice
  readonly registry: MartialSectRegistry
}): SectActionOutcome {
  const { sectSlice } = input
  const sectId = sectSlice.activeSectId
  if (!sectId) return { ok: false, reason: 'not_in_sect' }
  const state = sectSlice.sectStateById[sectId]
  if (state && state.lawfulExitCleared === false) {
    return { ok: false, reason: 'lawful_exit_trial_required' }
  }

  const revoked = revokeSectExclusiveAssets({ ...input, targetSect: sectId, lockPermanently: false })
  sectSlice.activeSectId = null
  input.playerSlice.sectId = null
  sectSlice.rankId = null
  sectSlice.contribution = 0
  return { ok: true, sectId: null, revokedIds: [...revoked.revokedHeartMethodIds, ...revoked.revokedPassiveIds] }
}

export function betraySect(input: {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly combatSlice: CombatSlice
  readonly sectSlice: SectSlice
  readonly registry: MartialSectRegistry
  readonly nowMs: number
  readonly reason: 'voluntary' | 'expelled'
}): SectActionOutcome {
  const { playerSlice, sectSlice, registry, nowMs, reason } = input
  const sectId = sectSlice.activeSectId
  if (!sectId) return { ok: false, reason: 'not_in_sect' }
  const mod = registry.get(sectId)
  const revoked = revokeSectExclusiveAssets({ ...input, targetSect: sectId, lockPermanently: true })
  const cooldownDays = mod?.betrayalPolicy.rejoinCooldownDays ?? 7

  sectSlice.betrayalRecords.push({
    sectId,
    betrayedAtMs: Math.max(0, nowMs),
    reason,
    revokedHeartMethodIds: revoked.revokedHeartMethodIds,
    revokedPassiveIds: revoked.revokedPassiveIds,
  })
  sectSlice.rejoinCooldownUntilMs = Math.max(0, nowMs) + cooldownDays * MS_PER_DAY
  sectSlice.activeSectId = null
  playerSlice.sectId = null
  sectSlice.rankId = null
  sectSlice.contribution = 0

  return {
    ok: true,
    sectId: null,
    revokedIds: [...revoked.revokedHeartMethodIds, ...revoked.revokedPassiveIds],
  }
}

export function performActiveSectDuty(input: {
  readonly dutyId: string
  readonly params: Record<string, unknown>
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly sectSlice: SectSlice
  readonly registry: MartialSectRegistry
  readonly wallNowMs: number
  readonly availableActivityEnergy?: number
  readonly ownedV3ScrollIds?: readonly string[]
  readonly activePassiveIds?: readonly string[]
}): SectActionOutcome {
  const {
    dutyId,
    params,
    playerSlice,
    progressionSlice,
    sectSlice,
    registry,
    wallNowMs,
    availableActivityEnergy,
    ownedV3ScrollIds,
    activePassiveIds,
  } = input
  const sectId = sectSlice.activeSectId
  if (!sectId) return { ok: false, reason: 'not_in_sect' }
  const mod = registry.get(sectId)
  if (!mod?.handleModuleDuty) return { ok: false, reason: 'unsupported_duty' }
  const state = sectSlice.sectStateById[sectId] ?? {}
  const ranks = getSectBranchRanks(mod, state)
  const currentRankIndex = Math.max(0, ranks.findIndex((r) => r.rankId === sectSlice.rankId))
  const effectiveEquippedPassives =
    activePassiveIds && activePassiveIds.length > 0
      ? Array.from(new Set([...activePassiveIds, ...progressionSlice.equippedPassiveIds]))
      : progressionSlice.equippedPassiveIds
  const res = mod.handleModuleDuty(dutyId, params, state, {
    satKhi: sectSlice.satKhi,
    wallNowMs,
    rankId: sectSlice.rankId,
    currentRankIndex,
    contribution: sectSlice.contribution,
    ...(availableActivityEnergy !== undefined ? { availableActivityEnergy } : {}),
    ownedV3ScrollIds,
    unlockedPassiveIds: progressionSlice.unlockedPassiveIds,
    equippedPassiveIds: effectiveEquippedPassives,
  })
  if (!res.ok) return { ok: false, reason: res.reason }

  applyModuleDutySideEffects({ dutyId, res, mod, state, playerSlice, progressionSlice, sectSlice })
  return {
    ok: true,
    sectId,
    rankId: sectSlice.rankId,
    contribution: sectSlice.contribution,
    ...(typeof res.moodRecoveryDelta === 'number' && res.moodRecoveryDelta > 0
      ? { moodRecoveryDelta: res.moodRecoveryDelta }
      : {}),
    ...(typeof res.activityEnergyCost === 'number' && res.activityEnergyCost > 0
      ? { activityEnergyCost: res.activityEnergyCost }
      : {}),
    ...(res.unlockedV3ScrollId ? { unlockedV3ScrollId: res.unlockedV3ScrollId } : {}),
    gauge: evaluateActiveSectCombatGauge(sectSlice, progressionSlice, registry, activePassiveIds, wallNowMs),
  }
}

export function evaluateEquippedPassiveWeights(
  sectSlice: SectSlice,
  progressionSlice: ProgressionSlice,
  registry: MartialSectRegistry,
  activePassiveIds?: readonly string[],
): number {
  const sectId = sectSlice.activeSectId
  if (!sectId) return 0
  const mod = registry.get(sectId)
  const hook = mod?.ports.passiveWeightHook?.evaluatePassiveWeight
  if (!hook) return 0
  const state = sectSlice.sectStateById[sectId] ?? {}
  const passivePool =
    activePassiveIds && activePassiveIds.length > 0
      ? Array.from(new Set([...activePassiveIds, ...progressionSlice.equippedPassiveIds]))
      : progressionSlice.equippedPassiveIds
  return passivePool.reduce((sum, id) => sum + Math.max(0, hook(id, state)), 0)
}

export function evaluateActiveSectCombatGauge(
  sectSlice: SectSlice,
  progressionSlice: ProgressionSlice,
  registry: MartialSectRegistry,
  activePassiveIds?: readonly string[],
  wallNowMs?: number,
): SectCombatGaugeSnapshot {
  const sectId = sectSlice.activeSectId
  if (!sectId) return SECTLESS_GAUGE_SNAPSHOT
  const mod = registry.get(sectId)
  const hook = mod?.ports.combatGaugeHook?.evaluateCombatGauge
  if (!hook) return { ...SECTLESS_GAUGE_SNAPSHOT, sectId }
  const state = sectSlice.sectStateById[sectId] ?? {}
  const passivePool =
    activePassiveIds && activePassiveIds.length > 0
      ? Array.from(new Set([...activePassiveIds, ...progressionSlice.equippedPassiveIds]))
      : progressionSlice.equippedPassiveIds
  const activePassiveWeight = evaluateEquippedPassiveWeights(
    sectSlice,
    progressionSlice,
    registry,
    activePassiveIds,
  )
  return hook(state, {
    satKhi: sectSlice.satKhi,
    activePassiveWeight,
    activePassiveIds: passivePool,
    ...(wallNowMs !== undefined ? { wallNowMs } : {}),
  })
}

export function isSectBranchNodeAllowed(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
  nodeId: string,
): boolean {
  const sectId = sectSlice.activeSectId
  if (!sectId) return true
  const mod = registry.get(sectId)
  const hook = mod?.ports.passiveWeightHook?.isBranchNodeAllowed
  if (!hook) return true
  return hook(nodeId, sectSlice.sectStateById[sectId] ?? {})
}

export function adjustSectMerchantPrice(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
  itemId: string,
  baseSilver: number,
  zoneTaxExempt = false,
): number {
  const sectId = sectSlice.activeSectId
  if (!sectId) return baseSilver
  const mod = registry.get(sectId)
  const hook = mod?.ports.merchantPriceHook?.adjustMerchantPrice
  if (!hook) return baseSilver
  const adjusted = hook(itemId, baseSilver, sectSlice.sectStateById[sectId] ?? {})
  if (zoneTaxExempt && adjusted > baseSilver) return baseSilver
  return adjusted
}

export function changeSectKillingIntent(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
  delta: number,
): number {
  const next = Math.max(0, Math.round(sectSlice.satKhi + delta))
  const applied = next - sectSlice.satKhi
  sectSlice.satKhi = next
  const sectId = sectSlice.activeSectId
  if (sectId) {
    const mod = registry.get(sectId)
    mod?.ports.pkComplianceHook?.onKillingIntentChanged?.(applied, sectSlice.sectStateById[sectId] ?? {})
  }
  return sectSlice.satKhi
}

export function isSectRelayExemptFromRedName(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
): boolean {
  const sectId = sectSlice.activeSectId
  if (!sectId) return false
  const mod = registry.get(sectId)
  return mod?.ports.pkComplianceHook?.isRelayExemptFromRedName?.(sectSlice.sectStateById[sectId] ?? {}) === true
}

export function settleOfflineSectHooks(
  sectSlice: SectSlice,
  registry: MartialSectRegistry,
  offlineSeconds: number,
  ctx?: SectOfflineSettlementContext,
): void {
  const sectId = sectSlice.activeSectId
  if (!sectId || offlineSeconds <= 0) return
  const mod = registry.get(sectId)
  mod?.ports.offlineSettlementHook?.onOfflineChuThienSettled?.(
    offlineSeconds,
    sectSlice.sectStateById[sectId] ?? {},
    ctx,
  )
}

export function collectSectCombatStatModifiers(
  sectSlice: SectSlice | undefined,
  progressionSlice: ProgressionSlice,
  registry: MartialSectRegistry | undefined,
  activePassiveIds?: readonly string[],
): { readonly gauge: SectCombatGaugeSnapshot; readonly modifiers: StatModifier[] } {
  if (!sectSlice || !registry) {
    return { gauge: SECTLESS_GAUGE_SNAPSHOT, modifiers: [] }
  }
  const gauge = evaluateActiveSectCombatGauge(sectSlice, progressionSlice, registry, activePassiveIds)
  const modifiers: StatModifier[] = []
  if (gauge.critDamagePenaltyFraction > 0) {
    modifiers.push({
      id: 'sect_gauge_crit_dmg_penalty',
      sourceId: gauge.sectId ?? 'sect',
      sourceType: 'sect',
      stat: 'criticalDamage',
      flat: -gauge.critDamagePenaltyFraction,
    })
  }
  if (gauge.healingEffectivenessMultiplier < 1) {
    modifiers.push({
      id: 'sect_gauge_heal_penalty',
      sourceId: gauge.sectId ?? 'sect',
      sourceType: 'sect',
      stat: 'healingEffectivenessPercent',
      flat: -(1 - gauge.healingEffectivenessMultiplier),
    })
  }
  return { gauge, modifiers }
}
