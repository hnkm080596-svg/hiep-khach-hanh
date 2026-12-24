// Real-time 2.5D combat cadence, attack interval, cooldown, and stage contact timing helpers.

import {
  isPvpCombatContext,
  type CombatContext,
  type CombatSkillDef,
  type SkillStageDeliverySpec,
} from '../contracts/combat'
import type { WeaponQualificationKey } from '../contracts/qualifications'

const MIN_BASIC_ATTACK_SPEED = 40
const MAX_BASIC_ATTACK_SPEED = 285
export const MIN_BASIC_ATTACK_INTERVAL_SEC = 0.35
const MIN_EXPLICIT_STAGE_CADENCE_SEC = 0.22
export const MIN_ENEMY_ATTACK_INTERVAL_SEC = 1.85
const MAX_COOLDOWN_REDUCTION_PVE = 0.6
export const MAX_COOLDOWN_REDUCTION_PVP = 0.45

export const FIXED_WEAPON_AUTO_CADENCE_SEC: Readonly<Record<WeaponQualificationKey, number>> = {
  dual_dagger: 0.55,
  fist: 0.65,
  sword: 0.7,
  hidden_flute: 0.72,
  saber: 0.8,
  spear_staff: 0.85,
}

export function clampAttackSpeedScale(attackSpeed: number | undefined): number {
  if (typeof attackSpeed !== 'number' || !Number.isFinite(attackSpeed)) return 1
  return Math.max(0.6, Math.min(2.0, attackSpeed))
}

export function resolvePlayerAutoCadenceSec(
  skill: Pick<CombatSkillDef, 'fixedCadenceSec'>,
  weaponKey: WeaponQualificationKey,
  stage?: Pick<SkillStageDeliverySpec, 'stageCadenceSec'>,
  attackSpeed = 1,
): number {
  const scale = clampAttackSpeedScale(attackSpeed)
  let baseSec: number
  if (stage?.stageCadenceSec !== undefined && Number.isFinite(stage.stageCadenceSec) && stage.stageCadenceSec > 0) {
    baseSec = stage.stageCadenceSec
  } else if (skill.fixedCadenceSec !== undefined && Number.isFinite(skill.fixedCadenceSec) && skill.fixedCadenceSec > 0) {
    baseSec = skill.fixedCadenceSec
  } else {
    baseSec = FIXED_WEAPON_AUTO_CADENCE_SEC[weaponKey]
  }
  return Number(Math.max(MIN_EXPLICIT_STAGE_CADENCE_SEC, baseSec / scale).toFixed(4))
}

export function sliceUnlockedStagesByAttackSpeed<T extends Pick<SkillStageDeliverySpec, 'minAttackSpeed'>>(
  stages: readonly T[],
  attackSpeed: number | undefined,
  comboMode?: CombatSkillDef['comboExecutionMode'],
): readonly T[] {
  if (stages.length <= 1 || comboMode === 'multi_hit_sequence') return stages
  const scale = clampAttackSpeedScale(attackSpeed)
  let unlocked = 0
  for (const st of stages) {
    if (st.minAttackSpeed !== undefined && scale + 1e-6 < st.minAttackSpeed) break
    unlocked += 1
  }
  return stages.slice(0, Math.max(1, unlocked))
}

export function resolveEffectiveAutoCycleCadenceSec(
  combatDef:
    | Pick<
        CombatSkillDef,
        'fixedCadenceSec' | 'comboExecutionMode' | 'comboCycleCooldownSec' | 'stages' | 'weaponQualification'
      >
    | null
    | undefined,
  fallbackWeaponKey: WeaponQualificationKey = 'sword',
  attackSpeed = 1,
): number {
  const weaponKey = combatDef?.weaponQualification ?? fallbackWeaponKey
  const safeScale = clampAttackSpeedScale(attackSpeed)
  const rawStages = combatDef?.stages ?? []
  if (!combatDef || rawStages.length === 0) {
    return resolvePlayerAutoCadenceSec({ fixedCadenceSec: combatDef?.fixedCadenceSec }, weaponKey, undefined, safeScale)
  }
  if (combatDef.comboExecutionMode === 'multi_hit_sequence') {
    const first = rawStages[0]!
    return resolvePlayerAutoCadenceSec(combatDef, weaponKey, first, first.fixedTiming ? 1 : safeScale)
  }
  const unlocked = sliceUnlockedStagesByAttackSpeed(rawStages, safeScale, combatDef.comboExecutionMode)
  let sumSec = 0
  for (let i = 0; i < unlocked.length; i += 1) {
    const st = unlocked[i]!
    const effScale = st.fixedTiming ? 1 : safeScale
    const stageSec = resolvePlayerAutoCadenceSec(combatDef, weaponKey, st, effScale)
    const cycleTail = i === unlocked.length - 1 ? (combatDef.comboCycleCooldownSec ?? 0) / effScale : 0
    sumSec += stageSec + cycleTail
  }
  return Number(Math.max(MIN_EXPLICIT_STAGE_CADENCE_SEC, sumSec / unlocked.length).toFixed(4))
}

export interface DerivedSkillStageTiming {
  readonly animDurationMs: number
  readonly contactDelayMs: number
  readonly vfxPeakOffsetMs: number
  readonly vfxDelayMs: number
}

export function basicAttackIntervalSeconds(speed: number): number {
  const safeSpeed = Number.isFinite(speed)
    ? Math.min(MAX_BASIC_ATTACK_SPEED, Math.max(MIN_BASIC_ATTACK_SPEED, speed))
    : MIN_BASIC_ATTACK_SPEED
  return Math.max(MIN_BASIC_ATTACK_INTERVAL_SEC, 100 / safeSpeed)
}

export function computeEnemyBasicAttackIntervalSec(speed: number): number {
  const baseSec = basicAttackIntervalSeconds(speed)
  return Number(Math.max(MIN_ENEMY_ATTACK_INTERVAL_SEC, baseSec * 1.85).toFixed(4))
}

export function resolveEffectiveCooldownSec(
  baseCooldownSec: number,
  cooldownReductionPercent: number,
  combatContext: CombatContext = 'pve',
): number {
  const safeCd = Number.isFinite(baseCooldownSec) ? Math.max(0, baseCooldownSec) : 0
  const maxCdr = isPvpCombatContext(combatContext)
    ? MAX_COOLDOWN_REDUCTION_PVP
    : MAX_COOLDOWN_REDUCTION_PVE
  const safeCdr = Number.isFinite(cooldownReductionPercent)
    ? Math.min(maxCdr, Math.max(0, cooldownReductionPercent))
    : 0
  return safeCd * (1 - safeCdr)
}

export function deriveSkillStageTiming(
  spec: SkillStageDeliverySpec,
  animTimeScale = 1,
): DerivedSkillStageTiming {
  const safeScale = clampAttackSpeedScale(animTimeScale)
  const safeAnimFps = Math.max(1, spec.animFps) * safeScale
  const safeVfxFps = Math.max(1, spec.vfx.vfxFps) * safeScale
  const animDurationMs = Math.round((spec.animFrames / safeAnimFps) * 1000)
  const contactDelayMs = Math.round((spec.contactFrame / safeAnimFps) * 1000)
  const activePeakSpan = Math.max(0, spec.vfx.vfxPeakFrame - spec.vfx.vfxStartFrame)
  const vfxPeakOffsetMs = Math.round((activePeakSpan / safeVfxFps) * 1000)
  const vfxDelayMs = Math.max(0, contactDelayMs - vfxPeakOffsetMs)
  return {
    animDurationMs,
    contactDelayMs,
    vfxPeakOffsetMs,
    vfxDelayMs,
  }
}
