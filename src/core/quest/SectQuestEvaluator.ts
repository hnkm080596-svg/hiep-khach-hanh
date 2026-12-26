// Rule A13 pure evaluator for modular 6-Pillar Sect Quests:
// predicate checks, multi-step progression, choice doctrine retries, material submissions,
// conditional_state repeatability, [F] guidance resolution, and sect-exit quest cleanup.
// Zero concrete sectId literals or direct sect-module imports.
import { routeForProgress } from '../sect/sectQuestRoute'
import type { WuxiaContentSlice } from '../contracts/wuxiaContent'
import { getRealmTierIndex } from '../foundation/realm'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { evaluateActiveSectCombatGauge, promoteSectRank } from '../sect/MartialSectSystem'
import { getSectBranchRanks } from '../sect/sectLifecycleHelpers'
import type {
  SectQuestDef,
  SectQuestGuidanceTarget,
  SectQuestRewardExtension,
  SectQuestStatePredicate,
  SectQuestStepChoiceDef,
  SectQuestStepDef,
} from '../sect/SectQuestContracts'
import { hasQuestReceipt, recordQuestReceipt } from './ProgressReceiptLedger'
import { isRecurringQuestClaimed, markRecurringQuestClaimed } from './RecurringSchedule'
import { applyQuestEnrollment, applyWuxiaRewards, type RewardApplicationContext } from './WuxiaRewardApplier'
function readOwnedScrollSet(ctx: RewardApplicationContext): ReadonlySet<string> {
  const out = new Set<string>()
  for (const id of ctx.ownedScrollIds ?? []) if (id) out.add(id)
  for (const id of ctx.xinfaState?.ownedScrollIds ?? []) if (id) out.add(id)
  return out
}
function readCurrentSectRankIndex(ctx: RewardApplicationContext, targetSect: string): number {
  const mod = ctx.sectRegistry?.get(targetSect)
  const sectSlice = ctx.sectSlice
  if (!mod || !sectSlice || sectSlice.activeSectId !== targetSect) return 0
  const idx = getSectBranchRanks(mod, sectSlice.sectStateById[targetSect]).findIndex((r) => r.rankId === sectSlice.rankId)
  return idx >= 0 ? idx : 0
}
function resolveBranchThreshold(
  branch: string | undefined,
  byBranch: Readonly<Record<string, number>> | undefined,
  fallback: number | undefined,
): number | undefined {
  if (branch && byBranch && byBranch[branch] !== undefined) return byBranch[branch]
  return fallback
}
function checkBranchRankAndPenancePredicates(
  pred: SectQuestStatePredicate,
  targetSect: string,
  ctx: RewardApplicationContext,
): string | null {
  const sectSlice = ctx.sectSlice
  const state = (sectSlice?.sectStateById[targetSect] ?? {}) as Record<string, unknown>
  const branch = typeof state.branch === 'string' ? state.branch : undefined
  if (pred.requiredBranch && branch !== pred.requiredBranch) return 'sect_branch_mismatch'
  const rankIdx = readCurrentSectRankIndex(ctx, targetSect)
  if (pred.minRankIndex !== undefined && rankIdx < pred.minRankIndex) return 'insufficient_sect_rank'
  if (pred.maxRankIndex !== undefined && rankIdx > pred.maxRankIndex) return 'sect_rank_exceeded'
  if (pred.minContribution !== undefined && (sectSlice?.contribution ?? 0) < pred.minContribution) {
    return 'insufficient_sect_contribution'
  }
  const penanceSec = typeof state.penanceRemainingSeconds === 'number' ? state.penanceRemainingSeconds : 0
  const hasPenance = penanceSec > 0 || state.tangKinhCacFrozen === true || state.taoHeartShattered === true || (sectSlice?.satKhi ?? 0) > 0
  if (pred.requireZeroPenance && hasPenance) return 'sect_penance_active'
  return null
}
function checkSignatureGaugePredicates(
  pred: SectQuestStatePredicate,
  targetSect: string,
  ctx: RewardApplicationContext,
): string | null {
  const sectSlice = ctx.sectSlice
  const state = (sectSlice?.sectStateById[targetSect] ?? {}) as Record<string, unknown>
  const branch = typeof state.branch === 'string' ? state.branch : undefined
  const gauge =
    sectSlice && ctx.sectRegistry
      ? evaluateActiveSectCombatGauge(sectSlice, ctx.progressionSlice, ctx.sectRegistry, ctx.activePassiveIds, ctx.nowMs)
      : undefined
  const minPrimary = resolveBranchThreshold(branch, pred.minSignaturePrimaryByBranch, pred.minSignaturePrimary)
  if (minPrimary !== undefined && (gauge?.primaryValue ?? 0) < minPrimary) return 'signature_gauge_too_low'
  const minMargin = resolveBranchThreshold(branch, pred.minSignatureMarginByBranch, pred.minSignatureMargin)
  if (minMargin !== undefined && (gauge?.marginValue ?? 0) < minMargin) return 'signature_margin_too_low'
  if (pred.minActiveSecondaryLoad !== undefined && (gauge?.secondaryValue ?? 0) < pred.minActiveSecondaryLoad) {
    return 'signature_secondary_load_too_low'
  }
  if (!pred.requireAbnormalOrPenanceState) return null
  const penanceSec = typeof state.penanceRemainingSeconds === 'number' ? state.penanceRemainingSeconds : 0
  const isAbnormal =
    penanceSec > 0 || state.tangKinhCacFrozen === true || (sectSlice?.satKhi ?? 0) > 0 || (gauge?.marginValue ?? 0) < 0
  return isAbnormal ? null : 'sect_penance_not_needed'
}

function checkScrollAffinityAndWeaponPredicates(
  pred: SectQuestStatePredicate,
  targetSect: string,
  ctx: RewardApplicationContext,
): string | null {
  const owned = readOwnedScrollSet(ctx)
  if (pred.requiredOwnedScrollIds?.some((id) => !owned.has(id))) return 'required_scroll_missing'
  if (pred.minOwnedSectScrolls && pred.minOwnedSectScrolls > 0) {
    const mod = ctx.sectRegistry?.get(targetSect)
    const sectScrolls = new Set<string>([
      ...(mod?.heartMethods.canonicalV3ScrollIds ?? []),
      ...(mod?.heartMethods.v3CodexScrolls?.map((s) => s.scrollId) ?? []),
    ])
    let ownedCount = 0
    for (const id of sectScrolls) if (owned.has(id)) ownedCount += 1
    if (ownedCount < pred.minOwnedSectScrolls) return 'insufficient_owned_sect_scrolls'
  }
  if (pred.minNpcAffinity && (ctx.npcAffinityById?.[pred.minNpcAffinity.npcId] ?? 0) < pred.minNpcAffinity.score) {
    return 'npc_affinity_too_low'
  }
  if (pred.minWeaponMastery && (ctx.weaponMasteries?.[pred.minWeaponMastery.weaponKey] ?? 0) < pred.minWeaponMastery.score) {
    return 'weapon_mastery_too_low'
  }
  if (pred.anyOfWeaponPaths?.length) {
    const qualified = pred.anyOfWeaponPaths.some(
      (p) => (ctx.weaponMasteries?.[p.weaponKey] ?? 0) >= p.minScore && (!p.requiredScrollId || owned.has(p.requiredScrollId)),
    )
    if (!qualified) return 'weapon_path_qualification_unmet'
  }
  return null
}

function evaluateSectQuestPredicate(
  pred: SectQuestStatePredicate,
  targetSect: string,
  ctx: RewardApplicationContext,
  activeSectId: string | null,
): string | null {
  if (pred.requireNoActiveSect) {
    if (activeSectId !== null) return 'already_in_sect'
    const wasBetrayed = ctx.sectSlice?.betrayalRecords.some((b) => {
      const betrayedTarget = b.sectId
      return betrayedTarget === targetSect
    })
    if (pred.forbidBetrayedSect !== false && wasBetrayed) return 'betrayed_sect_barred'
  } else if (activeSectId !== targetSect) {
    return 'sect_requirement_unmet'
  }
  return (
    checkBranchRankAndPenancePredicates(pred, targetSect, ctx) ??
    checkSignatureGaugePredicates(pred, targetSect, ctx) ??
    checkScrollAffinityAndWeaponPredicates(pred, targetSect, ctx)
  )
}

export function checkSectQuestAcceptEligibility(input: {
  readonly def: SectQuestDef
  readonly nowMs: number
  readonly rewardCtx: RewardApplicationContext
  readonly activeSectId: string | null
}): string | null {
  const { def, nowMs, rewardCtx, activeSectId } = input
  const { wuxiaSlice } = rewardCtx
  if (wuxiaSlice.activeQuests.some((q) => q.questId === def.questId)) return 'quest_already_active'
  if (def.repeatPolicy === 'recurring_daily' || def.repeatPolicy === 'recurring_weekly') {
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, def.questId, def.repeatPolicy, nowMs)) {
      return 'quest_already_claimed'
    }
  } else if (
    (def.repeatPolicy === 'once_ever' || def.repeatPolicy === 'once_per_enrollment') &&
    hasQuestReceipt(wuxiaSlice.questReceipts, def.questId)
  ) {
    return 'quest_already_claimed'
  }
  if (def.prerequisiteQuestIds?.some((pre) => !hasQuestReceipt(wuxiaSlice.questReceipts, pre))) {
    return 'quest_prerequisite_unmet'
  }
  if (def.requiredRealmId && getRealmTierIndex(rewardCtx.playerSlice.realmId) < getRealmTierIndex(def.requiredRealmId)) {
    return 'realm_requirement_unmet'
  }
  if (def.requiredSixArtKey && def.minSixArtScore && (rewardCtx.sixArts?.[def.requiredSixArtKey]?.score ?? 0) < def.minSixArtScore) {
    return 'matching_profession_required'
  }
  return evaluateSectQuestPredicate(def.unlockPredicate, def.sectId, rewardCtx, activeSectId)
}

function validateStepChoice(
  step: SectQuestStepDef,
  choiceId: string | undefined,
  ctx: RewardApplicationContext | undefined,
): { readonly ok: boolean; readonly reason?: string; readonly choice?: SectQuestStepChoiceDef } {
  if (!step.choices?.length) return { ok: true }
  if (!choiceId) return { ok: false, reason: 'step_choice_required' }
  const choice = step.choices.find((c) => c.choiceId === choiceId)
  if (!choice) return { ok: false, reason: 'invalid_step_choice' }
  if (choice.requiresOwnedScrollId && ctx && !readOwnedScrollSet(ctx).has(choice.requiresOwnedScrollId)) {
    return { ok: false, reason: 'required_scroll_missing' }
  }
  if (choice.requiresWeaponMastery && ctx) {
    if ((ctx.weaponMasteries?.[choice.requiresWeaponMastery.weaponKey] ?? 0) < choice.requiresWeaponMastery.minScore) {
      return { ok: false, reason: 'weapon_mastery_too_low' }
    }
  }
  return { ok: true, choice }
}

function tryConsumeStepMaterials(
  materials: Readonly<Record<string, number>> | undefined,
  ctx: RewardApplicationContext | undefined,
): string | null {
  if (!materials) return null
  if (!ctx) return 'quest_context_required'
  const bag = ctx.equipmentSlice.materials
  for (const [matId, qty] of Object.entries(materials)) {
    if (qty > 0 && (bag[matId] ?? 0) < qty) return 'insufficient_quest_materials'
  }
  for (const [matId, qty] of Object.entries(materials)) {
    if (qty > 0) bag[matId] = Math.max(0, (bag[matId] ?? 0) - qty)
  }
  return null
}

export interface AdvanceSectQuestStepOutcome {
  readonly ok: boolean
  readonly reason?: string
  readonly retryNodeId?: string
  readonly stepAdvanced?: boolean
  readonly currentStepIndex?: number
  readonly readyToClaim?: boolean
}

function validateSectStepContext(input: { readonly def: SectQuestDef; readonly delta?: number; readonly rewardCtx?: RewardApplicationContext }, step: SectQuestStepDef): string | null {
  if (!Number.isFinite(input.delta ?? 1) || (input.delta ?? 1) <= 0) return 'invalid_quest_progress'
  if (!input.rewardCtx && (step.stateGoal || step.consumeSubmittedMaterials || step.choices?.some((c) => c.requiresOwnedScrollId || c.requiresWeaponMastery))) {
    return 'quest_context_required'
  }
  if (input.rewardCtx && (input.def.unlockPredicate.requireNoActiveSect
    ? input.rewardCtx.sectSlice?.activeSectId != null
    : input.rewardCtx.sectSlice?.activeSectId !== input.def.sectId)) return 'sect_requirement_unmet'
  return null
}

export function advanceSectQuestStep(input: {
  readonly wuxiaSlice: WuxiaContentSlice
  readonly def: SectQuestDef
  readonly delta?: number
  readonly choiceId?: string
  readonly rewardCtx?: RewardApplicationContext
}): AdvanceSectQuestStepOutcome {
  const active = input.wuxiaSlice.activeQuests.find((q) => q.questId === input.def.questId)
  if (!active) return { ok: false, reason: 'quest_not_active' }
  if (active.readyToClaim) {
    return { ok: true, stepAdvanced: false, currentStepIndex: active.currentStepIndex ?? 0, readyToClaim: true }
  }
  const { steps } = routeForProgress(input.def, active)
  const stepIdx = Math.min(steps.length - 1, Math.max(0, active.currentStepIndex ?? 0))
  const step = steps[stepIdx]
  if (!step) return { ok: false, reason: 'invalid_quest_step' }

  const contextError = validateSectStepContext(input, step)
  if (contextError) return { ok: false, reason: contextError }
  const choiceCheck = validateStepChoice(step, input.choiceId ?? active.stepChoicesByStepId?.[step.stepId], input.rewardCtx)
  if (!choiceCheck.ok) return { ok: false, reason: choiceCheck.reason }
  if (choiceCheck.choice?.wrongDoctrineRetryNodeId) {
    return { ok: true, retryNodeId: choiceCheck.choice.wrongDoctrineRetryNodeId, stepAdvanced: false, currentStepIndex: stepIdx, readyToClaim: false }
  }
  if (step.stateGoal && input.rewardCtx) {
    const stateErr = evaluateSectQuestPredicate(step.stateGoal, input.def.sectId, input.rewardCtx, input.rewardCtx.sectSlice?.activeSectId ?? null)
    if (stateErr) return { ok: false, reason: stateErr }
  }

  const nextCount = Math.min(step.targetCount, active.progressCount + Math.max(0, Math.trunc(input.delta ?? 1)))
  if (nextCount >= step.targetCount) {
    const matErr = tryConsumeStepMaterials(step.consumeSubmittedMaterials, input.rewardCtx)
    if (matErr) return { ok: false, reason: matErr }
  }
  active.progressCount = nextCount
  if (choiceCheck.choice) {
    active.stepChoicesByStepId = { ...(active.stepChoicesByStepId ?? {}), [step.stepId]: choiceCheck.choice.choiceId }
    if (!step.validationOnly) active.selectedBranchId = choiceCheck.choice.choiceId
  }
  if (active.progressCount < step.targetCount) {
    return { ok: true, stepAdvanced: false, currentStepIndex: stepIdx, readyToClaim: false }
  }
  const nextIdx = stepIdx + 1
  const nextStep = steps[nextIdx]
  if (!nextStep) {
    active.currentStepIndex = stepIdx
    active.targetCount = step.targetCount
    active.readyToClaim = true
    return { ok: true, stepAdvanced: true, currentStepIndex: stepIdx, readyToClaim: true }
  }
  active.currentStepIndex = nextIdx
  active.progressCount = 0
  active.targetCount = nextStep.targetCount
  active.readyToClaim = false
  return { ok: true, stepAdvanced: true, currentStepIndex: nextIdx, readyToClaim: false }
}

function buildChoiceRewardBundle(ch: SectQuestStepChoiceDef): SectQuestRewardExtension {
  const gaugeDelta = (ch.bonusRewards?.sectSignatureGaugeDelta ?? 0) + (ch.signatureGaugeDelta ?? 0)
  return {
    ...(ch.bonusRewards ?? {}),
    ...(gaugeDelta !== 0 ? { sectSignatureGaugeDelta: gaugeDelta } : {}),
    ...(ch.npcAffinityDelta
      ? {
          npcAffinityDeltas: {
            ...(ch.bonusRewards?.npcAffinityDeltas ?? {}),
            [ch.npcAffinityDelta.npcId]:
              (ch.bonusRewards?.npcAffinityDeltas?.[ch.npcAffinityDelta.npcId] ?? 0) + ch.npcAffinityDelta.delta,
          },
        }
      : {}),
  }
}

function collectChosenStepChoices(
  def: SectQuestDef,
  stepChoicesByStepId: Readonly<Record<string, string>> | undefined,
): readonly SectQuestStepChoiceDef[] {
  const out: SectQuestStepChoiceDef[] = []
  for (const step of def.steps) {
    if (step.validationOnly || !step.choices?.length) continue
    const cid = stepChoicesByStepId?.[step.stepId]
    const matched = cid ? step.choices.find((c) => c.choiceId === cid && !c.wrongDoctrineRetryNodeId) : undefined
    if (matched) out.push(matched)
  }
  return out
}

function validateSectClaimContext(def: SectQuestDef, active: WuxiaContentSlice['activeQuests'][number], currentZoneId: string, rewardCtx: RewardApplicationContext): string | null {
  const hub = rewardCtx.sectRegistry?.get(def.sectId)?.identity.hubZoneId
  if (!hub || currentZoneId !== hub) return 'wrong_quest_zone'
  const activeSect = rewardCtx.sectSlice?.activeSectId ?? null
  if (def.unlockPredicate.requireNoActiveSect ? activeSect !== null : activeSect !== def.sectId) return 'sect_requirement_unmet'
  if (def.steps.some((step) => step.choices?.length && !step.choices.some((choice) =>
    choice.choiceId === active.stepChoicesByStepId?.[step.stepId] && !choice.wrongDoctrineRetryNodeId))) {
    return 'step_choice_required'
  }
  return null
}

export function claimSectQuest(input: {
  readonly def: SectQuestDef
  readonly currentZoneId: string
  readonly rewardCtx: RewardApplicationContext
}): {
  readonly ok: boolean
  readonly reason?: string
  readonly silverCredited?: number
  readonly duplicateScrollFallbackApplied?: boolean
} {
  const { currentZoneId, rewardCtx } = input
  const { wuxiaSlice, nowMs } = rewardCtx
  const idx = wuxiaSlice.activeQuests.findIndex((q) => q.questId === input.def.questId)
  if (idx < 0) return { ok: false, reason: 'quest_not_active' }
  const active = wuxiaSlice.activeQuests[idx]!
  if (!active.readyToClaim) return { ok: false, reason: 'quest_not_ready' }

  const def = routeForProgress(input.def, active)
  const claimError = validateSectClaimContext(def, active, currentZoneId, rewardCtx)
  if (claimError) return { ok: false, reason: claimError }
  const chosenChoices = collectChosenStepChoices(def, active.stepChoicesByStepId)
  const recordedChoiceId = chosenChoices[chosenChoices.length - 1]?.choiceId
  // Enrollment is the only irreversible entry effect. Check receipt first, and apply it before crediting any reward.
  const enrollment = chosenChoices.map((c) => c.bonusRewards?.sectDutyTrigger).find((d) => d?.dutyId === 'enroll_into_sect')
  if (enrollment) {
    if (hasQuestReceipt(wuxiaSlice.questReceipts, def.questId)) return { ok: false, reason: 'quest_already_claimed' }
    const result = applyQuestEnrollment(enrollment.params, rewardCtx, currentZoneId)
    if (!result.ok) return result
  }
  if (def.repeatPolicy === 'recurring_daily' || def.repeatPolicy === 'recurring_weekly') {
    if (isRecurringQuestClaimed(wuxiaSlice.recurringSchedule, def.questId, def.repeatPolicy, nowMs)) {
      return { ok: false, reason: 'quest_already_claimed' }
    }
    markRecurringQuestClaimed(wuxiaSlice.recurringSchedule, def.questId, def.repeatPolicy, nowMs)
  } else if (def.repeatPolicy === 'once_ever' || def.repeatPolicy === 'once_per_enrollment') {
    if (!recordQuestReceipt(wuxiaSlice.questReceipts, def.questId, nowMs, recordedChoiceId)) {
      return { ok: false, reason: 'quest_already_claimed' }
    }
  }

  const bypassOpts = { bypassDailySilverCap: ['once_ever', 'once_per_enrollment', 'recurring_daily', 'recurring_weekly'].includes(def.repeatPolicy) }
  let duplicateScrollFallbackApplied = false
  let choiceSilver = 0
  for (const ch of chosenChoices) {
    const bundle = buildChoiceRewardBundle(ch)
    const chRes = applyWuxiaRewards(bundle.sectDutyTrigger?.dutyId === 'enroll_into_sect'
      ? { ...bundle, sectDutyTrigger: undefined } : bundle, rewardCtx, bypassOpts)
    choiceSilver += chRes.silverCredited
    if (chRes.duplicateScrollFallbackApplied) duplicateScrollFallbackApplied = true
  }
  const baseRes = applyWuxiaRewards(def.rewards, rewardCtx, bypassOpts)
  if (baseRes.duplicateScrollFallbackApplied) duplicateScrollFallbackApplied = true

  if (def.grantsRankClearanceIndex && rewardCtx.sectSlice && rewardCtx.sectRegistry) {
    applyWuxiaRewards(
      { sectDutyTrigger: { dutyId: 'grant_rank_clearance', params: { clearanceIndex: def.grantsRankClearanceIndex } } },
      rewardCtx,
    )
    promoteSectRank(rewardCtx.sectSlice, rewardCtx.sectRegistry, rewardCtx.playerSlice.realmId)
  }
  wuxiaSlice.activeQuests.splice(idx, 1)
  return { ok: true, silverCredited: choiceSilver + baseRes.silverCredited, duplicateScrollFallbackApplied }
}

export function getActiveSectQuestGuidance(
  wuxiaSlice: WuxiaContentSlice,
  questId: string,
  sectRegistry?: MartialSectRegistry,
): SectQuestGuidanceTarget | null {
  const registered = sectRegistry?.findSectQuest(questId)
  const active = wuxiaSlice.activeQuests.find((q) => q.questId === questId)
  if (!registered || !active) return null
  const def = routeForProgress(registered, active)
  if (active.readyToClaim) {
    const lastGuidance = def.steps[def.steps.length - 1]?.guidance
    return {
      zoneId: lastGuidance?.zoneId ?? def.steps[0]!.guidance.zoneId,
      targetKind: 'npc',
      targetId: def.turnInNpcId,
      ...(lastGuidance?.fallbackPosition ? { fallbackPosition: lastGuidance.fallbackPosition } : {}),
    }
  }
  const idx = Math.min(def.steps.length - 1, Math.max(0, active.currentStepIndex ?? 0))
  return def.steps[idx]?.guidance ?? null
}

export function purgeActiveSectQuestsOnExit(
  wuxiaSlice: WuxiaContentSlice | undefined,
  exitedSectId: string | null | undefined,
  sectRegistry?: MartialSectRegistry,
): string[] {
  if (!wuxiaSlice || !exitedSectId || !sectRegistry) return []
  const purged: string[] = []
  wuxiaSlice.activeQuests = wuxiaSlice.activeQuests.filter((active) => {
    const ownerSect = sectRegistry.findSectQuest(active.questId)?.sectId
    if (ownerSect === exitedSectId) {
      purged.push(active.questId)
      return false
    }
    return true
  })
  for (const def of sectRegistry.listSectQuests(exitedSectId)) {
    if (def.repeatPolicy === 'once_per_enrollment') delete wuxiaSlice.questReceipts[def.questId]
  }
  return purged
}
