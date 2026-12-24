// Dedicated multi-stage combo state machine (One Rule, One Owner; reusable across all 19 kits).
// Enforces 1.0x natural animation playback across 3 cases:
//   Case A (Same-target direct chain): enters at stage.chainStartFrame (comboEntryMode = 'chained').
//   Case B (Target switch or returned to stance within comboWindow): enters at f0 ('from_stance')
//          while preserving stageIndex until comboWindowRemainingSec expires.
//   Case C (Final stage finisher): plays full natural clip, resets stageIndex to 0, and adds
//          skill.comboCycleCooldownSec before the next fresh combo cycle can begin.

import {
  clampAttackSpeedScale,
  deriveSkillStageTiming,
  resolveEffectiveCooldownSec,
  resolvePlayerAutoCadenceSec,
} from '../combat/CombatTiming'
import type { CombatSkillDef, SkillSlotId, SkillStageDeliverySpec } from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'

export const DEFAULT_COMBO_WINDOW_SEC = 2.5
const DIRECT_CHAIN_GRACE_SEC = 0.35

export type ComboEntryMode = 'chained' | 'from_stance'

export interface ComboStanceResetPlayer {
  attackPoseRemainingSec: number
  activeAnimClip: string | null
  activeAnimStartOffsetSec: number
  comboEntryMode: ComboEntryMode | null
}

interface SkillComboTrack {
  stageIndex: number
  lastTargetId: string | null
  comboWindowRemainingSec: number
  directChainRemainingSec: number
  returnedToStance: boolean
}

export interface ComboCastResolution {
  readonly stageIndex: number
  readonly stage: SkillStageDeliverySpec
  readonly comboEntryMode: ComboEntryMode
  readonly animStartOffsetSec: number
  readonly attackPoseDurationSec: number
  readonly cooldownSec: number
  readonly animTimeScale: number
  readonly isFinisher: boolean
}

function resolveNaturalDurationSec(stage: SkillStageDeliverySpec, animTimeScale = 1): number {
  return Math.max(0.22, deriveSkillStageTiming(stage, animTimeScale).animDurationMs / 1000)
}

function resolveFollowThroughSec(
  stage: SkillStageDeliverySpec,
  animStartOffsetSec: number,
  animTimeScale = 1,
): number {
  const safeScale = clampAttackSpeedScale(animTimeScale)
  const fps = Math.max(1, stage.animFps) * safeScale
  const rawFrame = stage.chainFollowThroughFrame ?? Math.min(stage.animFrames, stage.contactFrame + 3)
  const fullFollowSec = rawFrame / fps
  return Math.max(0.18, fullFollowSec - animStartOffsetSec / safeScale)
}

function resolveBaseStageCadenceSec(
  skill: CombatSkillDef,
  slotId: SkillSlotId,
  weaponKey: WeaponQualificationKey,
  stage: SkillStageDeliverySpec,
  cooldownReductionPercent: number,
  attackSpeed = 1,
): number {
  return slotId === 'auto' && skill.cooldownSec === 0
    ? resolvePlayerAutoCadenceSec(skill, weaponKey, stage, attackSpeed)
    : resolveEffectiveCooldownSec(skill.cooldownSec, cooldownReductionPercent)
}

function countUnlockedStagesByAttackSpeed(
  stages: readonly SkillStageDeliverySpec[],
  attackSpeedScale: number,
): number {
  let unlocked = 0
  for (const st of stages) {
    if (st.minAttackSpeed !== undefined && attackSpeedScale + 1e-6 < st.minAttackSpeed) break
    unlocked += 1
  }
  return Math.max(1, unlocked)
}

function resolveChainedStartOffsetSec(stage: SkillStageDeliverySpec, canDirectChain: boolean): number {
  if (!canDirectChain || stage.chainStartFrame === undefined || stage.chainStartFrame >= stage.animFrames) {
    return 0
  }
  const safeFps = Math.max(1, stage.animFps)
  return Number((stage.chainStartFrame / safeFps).toFixed(4))
}

function buildFinisherResolution(
  skill: CombatSkillDef,
  stage: SkillStageDeliverySpec,
  stageIndex: number,
  comboEntryMode: ComboEntryMode,
  animStartOffsetSec: number,
  remainingAnimSec: number,
  baseCadenceSec: number,
  animTimeScale: number,
): ComboCastResolution {
  const isRapidFlurryFinisher =
    stage.chainFollowThroughFrame === undefined &&
    stage.stageCadenceSec !== undefined &&
    Boolean(stage.repeatHitSpec)
  const finisherBase = isRapidFlurryFinisher
    ? baseCadenceSec
    : Math.max(baseCadenceSec, remainingAnimSec)
  return {
    stageIndex,
    stage,
    comboEntryMode,
    animStartOffsetSec,
    attackPoseDurationSec: remainingAnimSec,
    cooldownSec: Number(Math.max(0.22, finisherBase + (skill.comboCycleCooldownSec ?? 0) / animTimeScale).toFixed(4)),
    animTimeScale,
    isFinisher: true,
  }
}

export class WorldComboSystem {
  private readonly tracks = new Map<string, SkillComboTrack>()
  private readonly lastHandBySkill = new Map<string, 'left' | 'right'>()

  reset(): void {
    this.tracks.clear()
    this.lastHandBySkill.clear()
  }

  getStageIndex(skillId: string): number {
    return this.tracks.get(skillId)?.stageIndex ?? 0
  }

  getComboWindowRemainingSec(skillId: string): number {
    return this.tracks.get(skillId)?.comboWindowRemainingSec ?? 0
  }

  private resolveStageVariant(
    skillId: string,
    stage: SkillStageDeliverySpec,
    randomFn: () => number,
  ): SkillStageDeliverySpec {
    const variants = stage.variantSpecs
    if (!variants || variants.length === 0) {
      this.lastHandBySkill.delete(skillId)
      return stage
    }
    const prevHand = this.lastHandBySkill.get(skillId)
    const desiredHand: 'left' | 'right' = prevHand
      ? prevHand === 'left'
        ? 'right'
        : 'left'
      : randomFn() < 0.5
        ? 'left'
        : 'right'
    const matching = variants.filter((v) => v.hand === desiredHand)
    const pool = matching.length > 0 ? matching : variants
    const roll = Math.max(0, Math.min(0.999999, randomFn()))
    const chosen = pool[Math.floor(roll * pool.length)] ?? pool[0]!
    this.lastHandBySkill.set(skillId, chosen.hand)
    return {
      ...stage,
      animClipOverride: chosen.animClipOverride,
      animFrames: chosen.animFrames,
      animFps: chosen.animFps,
      contactFrame: chosen.contactFrame,
      ...(chosen.targetHurtAnimClip ? { targetHurtAnimClip: chosen.targetHurtAnimClip } : {}),
      ...(chosen.targetHeavyHurtAnimClip ? { targetHeavyHurtAnimClip: chosen.targetHeavyHurtAnimClip } : {}),
      ...(chosen.vfx ? { vfx: chosen.vfx } : {}),
    }
  }

  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    for (const [skillId, track] of this.tracks.entries()) {
      if (track.directChainRemainingSec > 0) {
        track.directChainRemainingSec = Math.max(0, track.directChainRemainingSec - dtSeconds)
        if (track.directChainRemainingSec <= 0) {
          track.returnedToStance = true
        }
      }
      if (track.comboWindowRemainingSec > 0) {
        track.comboWindowRemainingSec = Math.max(0, track.comboWindowRemainingSec - dtSeconds)
        if (track.comboWindowRemainingSec <= 0) {
          this.tracks.delete(skillId)
          this.lastHandBySkill.delete(skillId)
        }
      }
    }
  }

  /**
   * Handle switching targets (explicit select_target or engaging a new enemy after a kill).
   * Returns hero cleanly to combat stance while keeping stageIndex alive inside comboWindow.
   */
  onTargetChanged(
    newTargetId: string | null,
    player: ComboStanceResetPlayer | null,
    hasPendingMultiHitChannel = false,
  ): boolean {
    let switchedActiveCombo = false
    for (const track of this.tracks.values()) {
      if (track.stageIndex <= 0 || track.comboWindowRemainingSec <= 0) continue
      if (track.lastTargetId !== null && newTargetId !== track.lastTargetId) {
        track.returnedToStance = true
        track.directChainRemainingSec = 0
        switchedActiveCombo = true
      }
    }
    if (switchedActiveCombo && player && !hasPendingMultiHitChannel) {
      player.attackPoseRemainingSec = 0
      player.activeAnimClip = null
      player.activeAnimStartOffsetSec = 0
      player.comboEntryMode = null
    }
    return switchedActiveCombo
  }

  resolveAndAdvanceCast(input: {
    readonly skill: CombatSkillDef
    readonly slotId: SkillSlotId
    readonly weaponKey: WeaponQualificationKey
    readonly cooldownReductionPercent: number
    readonly attackSpeed?: number
    readonly targetId: string | null
    readonly random?: () => number
  }): ComboCastResolution {
    const { skill, slotId, weaponKey, cooldownReductionPercent, targetId } = input
    const rand = input.random ?? Math.random
    // Scale playback & cadence strictly for [Auto] skills; stages with fixedTiming convert Attack Speed into stage unlocks!
    const rawAttackSpeed = slotId === 'auto' ? clampAttackSpeedScale(input.attackSpeed) : 1
    const isMultiHit = skill.comboExecutionMode === 'multi_hit_sequence' && skill.stages.length > 1
    const unlockedCount = isMultiHit ? skill.stages.length : countUnlockedStagesByAttackSpeed(skill.stages, rawAttackSpeed)
    const supportsSingleStageChain = skill.stages[0]?.chainStartFrame !== undefined
    if (isMultiHit || (unlockedCount <= 1 && !supportsSingleStageChain)) {
      const stage = this.resolveStageVariant(skill.skillId, skill.stages[0]!, rand)
      const effScale = stage.fixedTiming ? 1 : rawAttackSpeed
      return {
        stageIndex: 0,
        stage,
        comboEntryMode: 'from_stance',
        animStartOffsetSec: 0,
        attackPoseDurationSec: resolveNaturalDurationSec(stage, effScale),
        cooldownSec: resolveBaseStageCadenceSec(skill, slotId, weaponKey, stage, cooldownReductionPercent, effScale),
        animTimeScale: effScale,
        isFinisher: false,
      }
    }

    const existing = this.tracks.get(skill.skillId)
    const stageIndex =
      existing && existing.comboWindowRemainingSec > 0 ? existing.stageIndex % unlockedCount : 0
    const rawStage = skill.stages[stageIndex] ?? skill.stages[0]!
    const stage = this.resolveStageVariant(skill.skillId, rawStage, rand)
    const animTimeScale = stage.fixedTiming ? 1 : rawAttackSpeed
    const sameTarget = Boolean(existing?.lastTargetId && targetId && existing.lastTargetId === targetId)
    const canDirectChain =
      stage.chainStartFrame !== undefined &&
      sameTarget &&
      Boolean(existing && existing.directChainRemainingSec > 0 && !existing.returnedToStance)

    const comboEntryMode: ComboEntryMode = canDirectChain ? 'chained' : 'from_stance'
    const animStartOffsetSec = resolveChainedStartOffsetSec(stage, canDirectChain)
    const remainingAnimSec = Math.max(0.22, resolveNaturalDurationSec(stage, animTimeScale) - animStartOffsetSec / animTimeScale)
    const baseCadenceSec = resolveBaseStageCadenceSec(skill, slotId, weaponKey, stage, cooldownReductionPercent, animTimeScale)
    const isFinisherStage =
      stageIndex >= unlockedCount - 1 &&
      (stage.chainFollowThroughFrame === undefined || (skill.comboCycleCooldownSec ?? 0) > 0)

    if (isFinisherStage) {
      this.tracks.delete(skill.skillId)
      return buildFinisherResolution(
        skill, stage, stageIndex, comboEntryMode, animStartOffsetSec, remainingAnimSec, baseCadenceSec, animTimeScale,
      )
    }

    const followThroughSec = resolveFollowThroughSec(stage, animStartOffsetSec, animTimeScale)
    const minAutoStepSec = 0.22
    const autoStepFloor = stage.chainFollowThroughFrame !== undefined ? followThroughSec : baseCadenceSec
    const stepCooldownSec = slotId === 'auto' && skill.cooldownSec === 0 ? Math.max(minAutoStepSec, autoStepFloor) : baseCadenceSec
    const comboWindowSec = Math.max(stepCooldownSec + 0.5, skill.comboResetTimeoutSec ?? DEFAULT_COMBO_WINDOW_SEC)
    const directChainSec = Math.max(stepCooldownSec + DIRECT_CHAIN_GRACE_SEC, followThroughSec + DIRECT_CHAIN_GRACE_SEC)

    this.tracks.set(skill.skillId, {
      stageIndex: (stageIndex + 1) % unlockedCount,
      lastTargetId: targetId,
      comboWindowRemainingSec: comboWindowSec,
      directChainRemainingSec: directChainSec,
      returnedToStance: false,
    })

    return {
      stageIndex,
      stage,
      comboEntryMode,
      animStartOffsetSec,
      attackPoseDurationSec: remainingAnimSec,
      cooldownSec: Number(stepCooldownSec.toFixed(4)),
      animTimeScale,
      isFinisher: false,
    }
  }
}
