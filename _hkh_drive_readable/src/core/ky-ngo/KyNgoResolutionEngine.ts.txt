// Pure deterministic Ky Ngo Resolution Engine enforcing all 4 locked Wave 6A global laws:
// 1. Strict 1-Interaction-Per-Spawn consumption on every terminal action.
// 2. Chained A -> B fallback awarding normal rewards + clue without the exclusive manual.
// 3. Hard permanent layer0BaseStats.wuXing comprehension gate (never temporary buffs/wines).
// 4. Scripted defeat output for lethal choices/traps (#1, #7C, #8B, #9B, #9C).

import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import { getKyNgoStepDef } from './KyNgoCatalog'
import {
  isKyNgoExclusiveScrollId,
  KY_NGO_MANUAL_WUXING_RULES,
  KY_NGO_MAX_ROLL_INTERVAL_MS,
  KY_NGO_MIN_ROLL_INTERVAL_MS,
  KY_NGO_STEP_COOLDOWN_MS,
  type KyNgoChoiceFailOutcome,
  type KyNgoChoiceSpec,
  type KyNgoCombatEffectSpec,
  type KyNgoPlayerSlice,
  type KyNgoResolutionOutcome,
  type KyNgoRewardSpec,
  type KyNgoStepDef,
  type KyNgoStepId,
} from './KyNgoContracts'
import { computeAltruisticEncounterFuYuanAward } from './KyNgoFuYuanProgression'
import { evaluateWave6gPreFallbackGates, evaluateWave6gSilverGate } from './KyNgoChoiceGateChecks'

export interface ManualWuXingGateResult {
  readonly ok: boolean
  readonly reason?: 'wu_xing_below_min' | 'wu_xing_too_high_for_thai_huyen' | 'fu_yuan_below_min'
  readonly requiredMinWuXing?: number
  readonly maxWuXingExclusive?: number
  readonly requiredMinFuYuan?: number
}

// Evaluates the permanent layer0BaseStats.wuXing (and optional fuYuan for #9) comprehension gate.
// Callers MUST pass permanent layer0BaseStats.wuXing ONLY, never wine/buff-boosted effective wuXing.
export function evaluateManualWuXingGate(
  scrollId: string,
  permanentWuXing: number,
  permanentFuYuan?: number,
): ManualWuXingGateResult {
  if (!isKyNgoExclusiveScrollId(scrollId)) return { ok: true }
  const rule = KY_NGO_MANUAL_WUXING_RULES[scrollId]
  const safeWuXing = Number.isFinite(permanentWuXing) ? permanentWuXing : 0
  if (typeof rule.minWuXing === 'number' && safeWuXing < rule.minWuXing) {
    return {
      ok: false,
      reason: 'wu_xing_below_min',
      requiredMinWuXing: rule.minWuXing,
    }
  }
  if (
    typeof rule.maxWuXingExclusive === 'number' &&
    (!Number.isFinite(permanentWuXing) || permanentWuXing >= rule.maxWuXingExclusive)
  ) {
    return {
      ok: false,
      reason: 'wu_xing_too_high_for_thai_huyen',
      maxWuXingExclusive: rule.maxWuXingExclusive,
    }
  }
  if (typeof rule.minFuYuan === 'number' && permanentFuYuan !== undefined) {
    const safeFuYuan = Number.isFinite(permanentFuYuan) ? permanentFuYuan : 0
    if (safeFuYuan < rule.minFuYuan) {
      return {
        ok: false,
        reason: 'fu_yuan_below_min',
        requiredMinFuYuan: rule.minFuYuan,
      }
    }
  }
  return { ok: true }
}

export function computeNextRollCooldownMs(seed: number, permanentFuYuan: number): number {
  const safeFuYuan = Number.isFinite(permanentFuYuan) ? Math.max(0, Math.min(100, permanentFuYuan)) : 0
  // Higher Fu Yuan gently narrows the upper half of the 2h..4h window without going below 2h.
  const fuYuanBonusMs = Math.floor((safeFuYuan / 100) * 60 * 60_000)
  const effectiveMax = Math.max(KY_NGO_MIN_ROLL_INTERVAL_MS, KY_NGO_MAX_ROLL_INTERVAL_MS - fuYuanBonusMs)
  const span = Math.max(1, effectiveMax - KY_NGO_MIN_ROLL_INTERVAL_MS)
  const normalized = (Math.abs(seed) % 10_000) / 10_000
  return KY_NGO_MIN_ROLL_INTERVAL_MS + Math.floor(normalized * span)
}

function consumeActiveSpawnState(
  slice: KyNgoPlayerSlice,
  stepId: KyNgoStepId,
  nowMs: number,
  permanentFuYuan: number,
): void {
  slice.activeSpawn = null
  slice.stepCooldownUntilMs[stepId] = nowMs + KY_NGO_STEP_COOLDOWN_MS
  slice.attemptCounts[stepId] = (slice.attemptCounts[stepId] ?? 0) + 1
  slice.rollNonce += 1
  const seed = slice.rollNonce * 2654435761 + stepId.length * 97
  slice.nextRollEligibleAtMs = nowMs + computeNextRollCooldownMs(seed, permanentFuYuan)
}

export interface KyNgoResolutionContext {
  readonly permanentWuXing: number
  readonly permanentFuYuan: number
  readonly layer0NeiLi?: number
  readonly layer0GenGu?: number
  readonly assembledMaxHp?: number
  readonly assembledMaxMp?: number
  readonly assembledDuResist?: number
  readonly poisonImmune?: boolean
  readonly playerSilver?: number
  readonly inventoryMaterials?: Readonly<Record<string, number>>
  readonly sixArtScores?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly weaponMasteries?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly minigamePassed?: boolean
  readonly combatWon?: boolean
}

export interface ResolveKyNgoAttemptInput extends KyNgoResolutionContext {
  readonly slice: KyNgoPlayerSlice
  readonly choiceId: string
  readonly nowMs: number
}

function buildChoiceFailOutcome(
  step: KyNgoStepDef,
  fail: KyNgoChoiceFailOutcome,
  reason: string,
): KyNgoResolutionOutcome {
  return {
    ok: false,
    consumedSpawn: true,
    status: fail.status,
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: fail.narrativeKey,
    ...(fail.clueKey ? { clueKey: fail.clueKey } : {}),
    ...(fail.reward ? { reward: fail.reward } : {}),
    ...(fail.triggerHeroClip ? { triggerHeroClip: fail.triggerHeroClip } : {}),
    ...(fail.scriptedDefeat ? { triggerScriptedDefeat: fail.scriptedDefeat } : {}),
    ...(fail.combatEffect ? { combatEffect: fail.combatEffect } : {}),
    ...(fail.sfxIds ? { sfxIds: fail.sfxIds } : {}),
    reason,
  }
}

function buildSuccessCombatEffect(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
): KyNgoCombatEffectSpec | undefined {
  if (!choice.drainCurrentMpFraction && !choice.successVfxBurstKind) return undefined
  return {
    sourceId: `${step.stepId}_${choice.choiceId}`,
    ...(choice.drainCurrentMpFraction ? { drainCurrentMpFraction: choice.drainCurrentMpFraction } : {}),
    ...(choice.successVfxBurstKind ? { vfxBurstKind: choice.successVfxBurstKind } : {}),
  }
}

function attachChoiceFuYuanAward(
  baseReward: KyNgoRewardSpec,
  choice: KyNgoChoiceSpec,
  permanentFuYuan: number,
): KyNgoRewardSpec {
  const rawDelta = choice.fuYuanDelta ?? baseReward.fuYuanDelta
  if (!rawDelta || rawDelta <= 0) return baseReward
  const clamped = computeAltruisticEncounterFuYuanAward(rawDelta, permanentFuYuan)
  return { ...baseReward, fuYuanDelta: clamped.fuYuanDelta }
}

function buildStandardGateFailedOutcome(
  step: KyNgoStepDef,
  reason: string,
): KyNgoResolutionOutcome {
  return {
    ok: false,
    consumedSpawn: true,
    status: 'gate_failed',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: 'kyNgo.outcomes.gateFailed',
    clueKey: step.fallbackClueKey,
    reward: step.normalFallbackReward,
    reason,
  }
}

function checkInnerQiGate(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (!choice.requiredInnerQi) return null
  const neiLi = Number.isFinite(input.layer0NeiLi) ? input.layer0NeiLi! : 0
  const maxMp = Number.isFinite(input.assembledMaxMp) ? input.assembledMaxMp! : 0
  if (neiLi >= choice.requiredInnerQi.minNeiLi || maxMp >= choice.requiredInnerQi.minMaxMp) {
    return null
  }
  return choice.onInnerQiFail
    ? buildChoiceFailOutcome(step, choice.onInnerQiFail, 'insufficient_inner_qi')
    : buildStandardGateFailedOutcome(step, 'insufficient_inner_qi')
}

function findMatchedRequiredItemId(
  choice: KyNgoChoiceSpec,
  inventoryMaterials?: Readonly<Record<string, number>>,
): string | null | undefined {
  const qtyNeeded = choice.requiredItemQty ?? 1
  if (choice.requiredAnyItemIds && choice.requiredAnyItemIds.length > 0) {
    for (const itemId of choice.requiredAnyItemIds) {
      if ((inventoryMaterials?.[itemId] ?? 0) >= qtyNeeded) return itemId
    }
    return null
  }
  if (choice.requiredItemId) {
    return (inventoryMaterials?.[choice.requiredItemId] ?? 0) >= qtyNeeded
      ? choice.requiredItemId
      : null
  }
  return undefined
}

function checkRequiredItemGate(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  const matched = findMatchedRequiredItemId(choice, input.inventoryMaterials)
  if (matched !== null) return null
  return choice.onMissingItemFail
    ? buildChoiceFailOutcome(step, choice.onMissingItemFail, 'missing_required_item')
    : buildStandardGateFailedOutcome(step, 'missing_required_item')
}

function checkRequiredMaterialsGate(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (!choice.requiredMaterials) return null
  for (const [matId, qtyNeeded] of Object.entries(choice.requiredMaterials)) {
    if (qtyNeeded > 0 && (input.inventoryMaterials?.[matId] ?? 0) < qtyNeeded) {
      return choice.onMissingItemFail
        ? buildChoiceFailOutcome(step, choice.onMissingItemFail, 'missing_required_materials')
        : buildStandardGateFailedOutcome(step, 'missing_required_materials')
    }
  }
  return null
}

function checkSixArtGate(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (!choice.requiredSixArt) return null
  const score = input.sixArtScores?.[choice.requiredSixArt.key] ?? 0
  if (score >= choice.requiredSixArt.minScore) return null
  return choice.onSixArtFail
    ? buildChoiceFailOutcome(step, choice.onSixArtFail, 'insufficient_six_art')
    : buildStandardGateFailedOutcome(step, 'insufficient_six_art')
}

function checkWeaponMasteryGate(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (!choice.requiredWeaponMastery) return null
  const score = input.weaponMasteries?.[choice.requiredWeaponMastery.key] ?? 0
  if (score >= choice.requiredWeaponMastery.minScore) return null
  return choice.onWeaponMasteryFail
    ? buildChoiceFailOutcome(step, choice.onWeaponMasteryFail, 'insufficient_weapon_mastery')
    : buildStandardGateFailedOutcome(step, 'insufficient_weapon_mastery')
}

function evaluatePreWuXingChoiceGates(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  return (
    checkInnerQiGate(choice, step, input) ??
    checkRequiredItemGate(choice, step, input) ??
    checkRequiredMaterialsGate(choice, step, input) ??
    checkSixArtGate(choice, step, input) ??
    checkWeaponMasteryGate(choice, step, input)
  )
}

function evaluateWuXingOutcomeIfBlocked(
  choice: KyNgoChoiceSpec,
  step: KyNgoStepDef,
  input: ResolveKyNgoAttemptInput,
  extras: {
    readonly combatEffect?: KyNgoCombatEffectSpec
    readonly consumedItemId?: string
    readonly consumedMaterials?: Readonly<Record<string, number>>
  },
): KyNgoResolutionOutcome | null {
  if (!choice.requiredWuXingCheck && !step.isFinalChainStep) return null
  const gate = evaluateManualWuXingGate(
    step.rewardScrollId,
    input.permanentWuXing,
    input.permanentFuYuan,
  )
  if (gate.ok) return null
  const baseReward = choice.lowWuXingReward ?? step.normalFallbackReward
  const reward = attachChoiceFuYuanAward(baseReward, choice, input.permanentFuYuan)
  const narrativeKey =
    gate.reason === 'wu_xing_too_high_for_thai_huyen'
      ? 'kyNgo.outcomes.thaiHuyenTooClever'
      : (choice.lowWuXingNarrativeKey ?? 'kyNgo.outcomes.gateFailed')
  return {
    ok: false,
    consumedSpawn: true,
    status: 'gate_failed',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey,
    clueKey: choice.lowWuXingClueKey ?? step.fallbackClueKey,
    reward,
    ...(extras.consumedItemId ? { consumedItemId: extras.consumedItemId } : {}),
    ...(extras.consumedMaterials ? { consumedMaterials: extras.consumedMaterials } : {}),
    ...(choice.requiredHeroClip ? { triggerHeroClip: choice.requiredHeroClip } : {}),
    ...(extras.combatEffect ? { combatEffect: extras.combatEffect } : {}),
    ...(choice.lowWuXingSfxIds ? { sfxIds: choice.lowWuXingSfxIds } : {}),
    reason: gate.reason ?? 'wu_xing_gate_failed',
  }
}

function resolveTerminalNonSecretChoice(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome {
  if (choice.kind === 'leave') {
    return {
      ok: true,
      consumedSpawn: true,
      status: 'aborted',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: choice.outcomeNarrativeKey,
      ...(choice.normalSfxIds ? { sfxIds: choice.normalSfxIds } : {}),
      reason: 'player_left',
    }
  }
  if (choice.kind === 'wrong') {
    return {
      ok: false,
      consumedSpawn: true,
      status: 'wrong_choice',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: choice.outcomeNarrativeKey,
      ...(choice.normalSfxIds ? { sfxIds: choice.normalSfxIds } : {}),
      reason: 'wrong_choice',
    }
  }
  if (choice.kind === 'lethal' && choice.scriptedDefeat) {
    return {
      ok: false,
      consumedSpawn: true,
      status: 'scripted_defeat',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: choice.outcomeNarrativeKey,
      triggerScriptedDefeat: choice.scriptedDefeat,
      ...(choice.lethalCombatEffect ? { combatEffect: choice.lethalCombatEffect } : {}),
      ...(choice.lethalSfxIds ? { sfxIds: choice.lethalSfxIds } : {}),
      reason: 'scripted_defeat',
    }
  }
  if (choice.kind === 'altruistic') {
    const fuYuan = computeAltruisticEncounterFuYuanAward(
      choice.fuYuanDelta ?? 2,
      input.permanentFuYuan,
    )
    return {
      ok: true,
      consumedSpawn: true,
      status: 'altruistic_success',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: choice.outcomeNarrativeKey,
      reward: {
        ...step.normalFallbackReward,
        fuYuanDelta: fuYuan.fuYuanDelta,
      },
      triggerHeroClip: choice.requiredHeroClip,
    }
  }
  return {
    ok: true,
    consumedSpawn: true,
    status: 'normal_fallback',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: choice.outcomeNarrativeKey,
    ...(choice.suppressReward ? {} : { clueKey: step.fallbackClueKey, reward: step.normalFallbackReward }),
    triggerHeroClip: choice.requiredHeroClip,
    ...(choice.normalSfxIds ? { sfxIds: choice.normalSfxIds } : {}),
  }
}

function buildMinigameFailedOutcome(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
): KyNgoResolutionOutcome {
  return choice.onMinigameFail
    ? buildChoiceFailOutcome(step, choice.onMinigameFail, 'minigame_failed')
    : {
        ok: false,
        consumedSpawn: true,
        status: 'minigame_failed',
        stepId: step.stepId,
        chainId: step.chainId,
        narrativeKey: 'kyNgo.outcomes.minigameFailed',
        reason: 'minigame_failed',
      }
}

function buildCombatFailedOutcome(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
): KyNgoResolutionOutcome {
  return choice.onCombatFail
    ? buildChoiceFailOutcome(step, choice.onCombatFail, 'combat_failed')
    : {
        ok: false,
        consumedSpawn: true,
        status: 'combat_failed',
        stepId: step.stepId,
        chainId: step.chainId,
        narrativeKey: 'kyNgo.outcomes.combatFailed',
        reason: 'combat_failed',
      }
}

function checkPreFallbackTrialFailure(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (input.minigamePassed === false) {
    return buildMinigameFailedOutcome(step, choice)
  }
  if (input.combatWon === false) {
    return buildCombatFailedOutcome(step, choice)
  }
  return evaluateWave6gPreFallbackGates(step, choice, input)
}

function checkPostFallbackMinigameRequired(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome | null {
  if (Boolean(choice.startsCombatWaveTag) && input.combatWon !== true) {
    return buildCombatFailedOutcome(step, choice)
  }
  const requiresMinigame =
    Boolean(choice.startsMinigameTrackId) ||
    Boolean(choice.startsKyBanChallenge) ||
    Boolean(choice.startsLacThuPuzzle) ||
    Boolean(choice.startsKneel100Ritual) ||
    Boolean(choice.startsSatTran8c)
  if (requiresMinigame && input.minigamePassed !== true) {
    return buildMinigameFailedOutcome(step, choice)
  }
  return null
}

function buildChainedFallbackOutcome(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
): KyNgoResolutionOutcome {
  const skipHeroClip =
    Boolean(choice.startsMinigameTrackId) ||
    Boolean(choice.startsKneel100Ritual) ||
    Boolean(choice.startsSatTran8c) ||
    Boolean(choice.requiredMaterials)
  return {
    ok: true,
    consumedSpawn: true,
    status: 'normal_fallback',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: choice.chainedFallbackNarrativeKey ?? 'kyNgo.outcomes.chainedFallback',
    clueKey: step.fallbackClueKey,
    reward: step.normalFallbackReward,
    ...(skipHeroClip ? {} : { triggerHeroClip: choice.requiredHeroClip }),
    ...(choice.chainedFallbackSfxIds ? { sfxIds: choice.chainedFallbackSfxIds } : {}),
    reason: 'prerequisite_chain_incomplete',
  }
}

function finalizeSecretSuccessOutcome(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: ResolveKyNgoAttemptInput,
  ctx: {
    readonly combatEffect?: KyNgoResolutionOutcome['combatEffect']
    readonly consumedItemId?: string
    readonly consumedMaterials?: Readonly<Record<string, number>>
    readonly consumedSilver?: number
  },
): KyNgoResolutionOutcome {
  if (!input.slice.completedStepIds.includes(step.stepId)) {
    input.slice.completedStepIds.push(step.stepId)
  }
  const awardedScrollId =
    step.isFinalChainStep && !input.slice.claimedManualScrollIds.includes(step.rewardScrollId)
      ? step.rewardScrollId
      : undefined
  if (awardedScrollId) {
    input.slice.claimedManualScrollIds.push(awardedScrollId)
  }
  const rewardWithFuYuan = attachChoiceFuYuanAward(
    {
      ...step.secretReward,
      ...(awardedScrollId ? { scrollId: awardedScrollId } : { scrollId: undefined }),
      ...(step.unlocksStoryFlags ? { storyFlags: step.unlocksStoryFlags } : {}),
    },
    choice,
    input.permanentFuYuan,
  )
  return {
    ok: true,
    consumedSpawn: true,
    status: 'secret_success',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: choice.outcomeNarrativeKey,
    ...(choice.successClueKey ? { clueKey: choice.successClueKey } : {}),
    awardedScrollId,
    reward: rewardWithFuYuan,
    ...(ctx.consumedItemId ? { consumedItemId: ctx.consumedItemId } : {}),
    ...(ctx.consumedMaterials ? { consumedMaterials: ctx.consumedMaterials } : {}),
    ...(ctx.consumedSilver ? { consumedSilver: ctx.consumedSilver } : {}),
    completedStepId: step.stepId,
    triggerHeroClip: choice.requiredHeroClip,
    ...(ctx.combatEffect ? { combatEffect: ctx.combatEffect } : {}),
    ...(choice.successSfxIds ? { sfxIds: choice.successSfxIds } : {}),
  }
}

function resolveSecretChoiceAttempt(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: ResolveKyNgoAttemptInput,
): KyNgoResolutionOutcome {
  const preTrialFailure = checkPreFallbackTrialFailure(step, choice, input)
  if (preTrialFailure) return preTrialFailure

  const prevReady = step.requiredPrevStepIds.every((prevId) =>
    input.slice.completedStepIds.includes(prevId),
  )
  if (!prevReady) return buildChainedFallbackOutcome(step, choice)

  const minigameRequiredFailure = checkPostFallbackMinigameRequired(step, choice, input)
  if (minigameRequiredFailure) return minigameRequiredFailure

  const preGateFailure = evaluateWave6gSilverGate(step, choice, input) ?? evaluatePreWuXingChoiceGates(choice, step, input)
  if (preGateFailure) return preGateFailure

  const matchedItemId = findMatchedRequiredItemId(choice, input.inventoryMaterials)
  const consumedItemId =
    choice.consumeRequiredItem && typeof matchedItemId === 'string' ? matchedItemId : undefined
  const consumedMaterials =
    choice.consumeRequiredMaterials && choice.requiredMaterials
      ? { ...choice.requiredMaterials }
      : undefined
  const consumedSilver =
    choice.consumeRequiredSilver && typeof choice.requiredSilver === 'number' && choice.requiredSilver > 0
      ? Math.trunc(choice.requiredSilver)
      : undefined
  const combatEffect = buildSuccessCombatEffect(step, choice)
  const wuXingBlocked = evaluateWuXingOutcomeIfBlocked(choice, step, input, {
    combatEffect,
    consumedItemId,
    consumedMaterials,
  })
  if (wuXingBlocked) return wuXingBlocked

  return finalizeSecretSuccessOutcome(step, choice, input, {
    combatEffect,
    consumedItemId,
    consumedMaterials,
    consumedSilver,
  })
}

export function resolveKyNgoAttempt(input: ResolveKyNgoAttemptInput): KyNgoResolutionOutcome {
  const active = input.slice.activeSpawn
  if (!active) {
    return {
      ok: false,
      consumedSpawn: false,
      status: 'no_active_spawn',
      narrativeKey: 'kyNgo.outcomes.noActiveSpawn',
      reason: 'no_active_spawn',
    }
  }
  const step = getKyNgoStepDef(active.stepId)
  if (!step) {
    input.slice.activeSpawn = null
    return {
      ok: false,
      consumedSpawn: true,
      status: 'wrong_choice',
      narrativeKey: 'kyNgo.outcomes.spawnVanished',
      reason: 'unknown_step',
    }
  }
  if (input.nowMs >= active.expiresAtMs) {
    consumeActiveSpawnState(input.slice, step.stepId, input.nowMs, input.permanentFuYuan)
    return {
      ok: false,
      consumedSpawn: true,
      status: 'aborted',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: 'kyNgo.outcomes.spawnVanished',
      nextRollEligibleAtMs: input.slice.nextRollEligibleAtMs,
      reason: 'spawn_expired',
    }
  }
  const choice = step.choices.find((c) => c.choiceId === input.choiceId)
  // Strict Law 1: consume activeSpawn on EVERY terminal interaction before returning.
  consumeActiveSpawnState(input.slice, step.stepId, input.nowMs, input.permanentFuYuan)

  if (!choice) {
    return {
      ok: false,
      consumedSpawn: true,
      status: 'wrong_choice',
      stepId: step.stepId,
      chainId: step.chainId,
      narrativeKey: 'kyNgo.outcomes.wrongChoice',
      reason: 'invalid_choice',
    }
  }
  if (choice.kind !== 'secret') {
    return resolveTerminalNonSecretChoice(step, choice, input)
  }
  return resolveSecretChoiceAttempt(step, choice, input)
}

export function markKyNgoSpawnEngaged(
  slice: KyNgoPlayerSlice,
  nowMs?: number,
  graceMs = 180_000,
): boolean {
  if (!slice.activeSpawn) return false
  const safeGraceMs = Number.isFinite(graceMs)
    ? Math.max(180_000, Math.min(900_000, Math.trunc(graceMs)))
    : 180_000
  const graceExpiresAtMs =
    typeof nowMs === 'number' && Number.isFinite(nowMs) && nowMs > 0
      ? Math.max(slice.activeSpawn.expiresAtMs, nowMs + safeGraceMs)
      : slice.activeSpawn.expiresAtMs
  slice.activeSpawn = { ...slice.activeSpawn, engaged: true, expiresAtMs: graceExpiresAtMs }
  return true
}

export function consumeKyNgoSpawnOnAbort(
  slice: KyNgoPlayerSlice,
  nowMs: number,
  permanentFuYuan: number,
  reason = 'modal_dismissed',
): KyNgoResolutionOutcome {
  const active = slice.activeSpawn
  if (!active) {
    return {
      ok: false,
      consumedSpawn: false,
      status: 'no_active_spawn',
      narrativeKey: 'kyNgo.outcomes.noActiveSpawn',
      reason: 'no_active_spawn',
    }
  }
  consumeActiveSpawnState(slice, active.stepId, nowMs, permanentFuYuan)
  return {
    ok: true,
    consumedSpawn: true,
    status: 'aborted',
    stepId: active.stepId,
    chainId: active.chainId,
    narrativeKey: 'kyNgo.outcomes.abortedQuietly',
    reason,
  }
}
