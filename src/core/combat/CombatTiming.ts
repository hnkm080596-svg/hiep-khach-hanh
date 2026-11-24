// Real-time 2.5D combat cadence, attack interval, cooldown, and stage contact timing helpers.

import { isPvpCombatContext, type CombatContext, type SkillStageDeliverySpec } from '../contracts/combat'

const MIN_BASIC_ATTACK_SPEED = 10
export const MIN_ENEMY_ATTACK_INTERVAL_SEC = 1.85
const MAX_COOLDOWN_REDUCTION_PVE = 0.6
export const MAX_COOLDOWN_REDUCTION_PVP = 0.45

export interface DerivedSkillStageTiming {
  readonly animDurationMs: number
  readonly contactDelayMs: number
  readonly vfxPeakOffsetMs: number
  readonly vfxDelayMs: number
}

export function basicAttackIntervalSeconds(speed: number): number {
  const safeSpeed = Number.isFinite(speed)
    ? Math.max(MIN_BASIC_ATTACK_SPEED, speed)
    : MIN_BASIC_ATTACK_SPEED
  return 100 / safeSpeed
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
): DerivedSkillStageTiming {
  const safeAnimFps = Math.max(1, spec.animFps)
  const safeVfxFps = Math.max(1, spec.vfx.vfxFps)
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
