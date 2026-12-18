// Pure Wave 6G Ky Ngo choice gate evaluators extracted from KyNgoResolutionEngine
// to enforce <= 700 LOC and low cognitive complexity.

import type {
  KyNgoChoiceFailOutcome,
  KyNgoChoiceSpec,
  KyNgoResolutionOutcome,
  KyNgoStepDef,
} from './KyNgoContracts'

export interface Wave6gChoiceGateStatsInput {
  readonly permanentWuXing: number
  readonly layer0GenGu?: number
  readonly assembledMaxHp?: number
  readonly assembledDuResist?: number
  readonly poisonImmune?: boolean
  readonly playerSilver?: number
}

function buildWave6gFailOutcome(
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

function evaluateLabaPorridgeSurvival(
  choice: KyNgoChoiceSpec,
  input: Wave6gChoiceGateStatsInput,
): boolean {
  const req = choice.requiredLabaSurvival
  if (!req) return true
  const maxHp = typeof input.assembledMaxHp === 'number' && Number.isFinite(input.assembledMaxHp)
    ? input.assembledMaxHp
    : 0
  if (maxHp < req.minMaxHp) return false
  const genGu = typeof input.layer0GenGu === 'number' && Number.isFinite(input.layer0GenGu)
    ? input.layer0GenGu
    : 0
  const duResist = typeof input.assembledDuResist === 'number' && Number.isFinite(input.assembledDuResist)
    ? input.assembledDuResist
    : 0
  const poisonImmune = req.allowPoisonImmune !== false && Boolean(input.poisonImmune)
  return genGu >= req.minGenGu || duResist >= req.minDuResist || poisonImmune
}

export function evaluateWave6gPreFallbackGates(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: Wave6gChoiceGateStatsInput,
): KyNgoResolutionOutcome | null {
  if (choice.requiredLabaSurvival && !evaluateLabaPorridgeSurvival(choice, input)) {
    if (choice.onLabaPoisonFail) {
      return buildWave6gFailOutcome(step, choice.onLabaPoisonFail, 'laba_porridge_poison_lethal')
    }
  }
  if (choice.lethalOnHighWuXing) {
    if (
      !Number.isFinite(input.permanentWuXing) ||
      input.permanentWuXing >= choice.lethalOnHighWuXing.maxWuXingExclusive
    ) {
      return buildWave6gFailOutcome(
        step,
        choice.lethalOnHighWuXing.onHighWuXingFail,
        'wu_xing_literate_qi_deviation',
      )
    }
  }
  return null
}

export function evaluateWave6gSilverGate(
  step: KyNgoStepDef,
  choice: KyNgoChoiceSpec,
  input: Wave6gChoiceGateStatsInput,
): KyNgoResolutionOutcome | null {
  if (typeof choice.requiredSilver !== 'number' || choice.requiredSilver <= 0) return null
  const ownedSilver = typeof input.playerSilver === 'number' && Number.isFinite(input.playerSilver)
    ? Math.max(0, Math.floor(input.playerSilver))
    : 0
  if (ownedSilver >= choice.requiredSilver) return null
  if (choice.onInsufficientSilverFail) {
    return buildWave6gFailOutcome(step, choice.onInsufficientSilverFail, 'insufficient_silver')
  }
  return {
    ok: false,
    consumedSpawn: true,
    status: 'gate_failed',
    stepId: step.stepId,
    chainId: step.chainId,
    narrativeKey: 'kyNgo.outcomes.gateFailed',
    reason: 'insufficient_silver',
  }
}
