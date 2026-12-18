// Pure AI skill rotation, JX1 Elite Aura runtime, 2-tier dodge telegraph evaluation,
// and 2-phase Boss state transitions (<50% HP telegraphed Bao Khi shockwave + Phase 2 ultimates).
// Zero vitals mutation and zero sectId branching.

import type { ElementOrPhysical } from '../contracts/combat'
import type { Jx1AuraAffixId } from '../contracts/dungeonReward'
import type { WorldEnemyTier } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'
import { computeJx1AuraStatBonuses } from '../combat/EnemyStatsV3'
import { logicalAngleToWorldDir, worldDirToLogicalAngleRad } from './spatial/worldCombatMeters'
import {
  resolveSkillKitV34,
  type EnemyAttackStyle,
  type EnemySkillDef,
  type EnemySkillShape,
  type EnemyTelegraphKind,
} from './BossSkillKitsV34'

export type { EnemyAttackStyle, EnemySkillDef, EnemySkillShape, EnemyTelegraphKind }

export interface EnemyFireProjectileEvent {
  readonly enemyId: string; readonly templateId: string; readonly origin: WorldPoint
  readonly aimAngleRad: number; readonly speedPxPerSec: number; readonly radiusPx: number
  readonly maxRangePx: number; readonly element: ElementOrPhysical; readonly baseDamage: number
  readonly skillId: string; readonly parryable: boolean; readonly telegraphKind?: EnemyTelegraphKind
}

export interface EnemySkillHitEvent {
  readonly enemyId: string; readonly templateId: string; readonly skillId: string; readonly nameKey: string
  readonly telegraphKind: EnemyTelegraphKind; readonly parryable: boolean; readonly parryBreakBonus: number
  readonly shape: EnemySkillShape; readonly origin: WorldPoint; readonly aimAngleRad: number
  readonly radiusPx: number; readonly innerRadiusPx?: number; readonly arcAngleDeg?: number
  readonly powerMultiplier: number; readonly element: ElementOrPhysical; readonly phase: 1 | 2
  readonly groundZoneDurationSec?: number
}

export interface BossPhaseTransitionEvent {
  readonly enemyId: string; readonly templateId: string; readonly fromPhase: 1; readonly toPhase: 2
  readonly hpRatio: number; readonly shockwaveRadiusPx: number; readonly shockwaveDamageMultiplier: number
  readonly windupSec: number; readonly unlockedSkillIds: readonly string[]; readonly element: ElementOrPhysical
}

export interface BossPhase2ShockwaveEvent {
  readonly enemyId: string; readonly templateId: string; readonly origin: WorldPoint
  readonly radiusPx: number; readonly damageMultiplier: number; readonly element: ElementOrPhysical
}

export interface EnemyAuraPulseEvent {
  readonly enemyId: string; readonly auraId: Jx1AuraAffixId; readonly origin: WorldPoint
  readonly radiusPx: number; readonly damageMultiplier: number; readonly element: ElementOrPhysical
}

export interface EnemyTelegraphEmitEvent {
  readonly enemyId: string; readonly skillId: string; readonly telegraphKind: EnemyTelegraphKind
  readonly shape: EnemySkillShape; readonly origin: WorldPoint; readonly aimAngleRad: number
  readonly radiusPx: number; readonly innerRadiusPx?: number; readonly arcAngleDeg?: number
  readonly progress01: number; readonly windupDurationSec: number; readonly element: ElementOrPhysical
}

export interface PendingBossPhase2Shockwave {
  remainingSec: number
  readonly totalSec: number
  readonly radiusPx: number
  readonly damageMultiplier: number
  readonly element: ElementOrPhysical
  readonly origin: WorldPoint
}

export interface EnemyCombatAiState {
  readonly attackStyle: EnemyAttackStyle; readonly jx1Auras: readonly Jx1AuraAffixId[]
  readonly skillKitId: string; readonly skills: readonly EnemySkillDef[]
  bossPhase: 1 | 2; phase2TransitionTriggered: boolean; readonly phase2DamageMultiplier?: number
  skillCooldowns: Record<string, number>; activeSkill: EnemySkillDef | null
  activeSkillTargetOrigin: WorldPoint | null
  lockedAimAngleRad: number | null; aimLocked: boolean
  pendingPhase2Shockwave: PendingBossPhase2Shockwave | null
  formationNextSkillAtMs: number
  auraPulseCooldownSec: number; enragedActive: boolean
}

export interface LiveEnemyAuraModifiers {
  readonly moveSpeedMultiplier: number; readonly attackSpeedMultiplier: number
  readonly meleeReflectPct: number; readonly damageMultiplier: number
  readonly enragedActive: boolean; readonly hasPoisonAura: boolean
}

const BOSS_PHASE2_HP_THRESHOLD = 0.5
export const BOSS_PHASE2_SHOCKWAVE_RADIUS_PX = 150
export const BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC = 0.85
const BOSS_PHASE2_SHOCKWAVE_POWER_MULT = 1.35
const DOC_VU_AURA_PULSE_INTERVAL_SEC = 2.0
const DOC_VU_AURA_PULSE_RADIUS_PX = 135
const DOC_VU_AURA_PULSE_POWER_MULT = 0.35

export function resolveDefaultJx1AurasForTier(
  tier: WorldEnemyTier, templateId: string, explicit?: readonly Jx1AuraAffixId[],
): readonly Jx1AuraAffixId[] {
  if (explicit !== undefined) return [...explicit]
  if (tier === 'normal') return []
  const pool: readonly Jx1AuraAffixId[] = ['phan_chan', 'tat_phong', 'thiet_huyet', 'doc_vu', 'ho_khang', 'cuong_bao']
  let hash = 0
  for (let i = 0; i < templateId.length; i += 1) hash = (hash * 31 + templateId.charCodeAt(i)) >>> 0
  const first = pool[hash % pool.length]!
  if (tier === 'elite' || tier === 'leader') return [first]
  const second = pool[(hash + 3) % pool.length]!
  return second !== first ? [first, second] : [first]
}

export function createEnemyCombatAiState(input: {
  readonly tier: WorldEnemyTier; readonly templateId: string; readonly attackStyle?: EnemyAttackStyle
  readonly jx1Auras?: readonly Jx1AuraAffixId[]; readonly skillKitId?: string; readonly element?: ElementOrPhysical
  readonly phase2DamageMultiplier?: number
}): EnemyCombatAiState {
  const attackStyle: EnemyAttackStyle = input.attackStyle ?? 'melee'
  const jx1Auras = resolveDefaultJx1AurasForTier(input.tier, input.templateId, input.jx1Auras)
  const resolved = resolveSkillKitV34({
    tier: input.tier, templateId: input.templateId, attackStyle, skillKitId: input.skillKitId, element: input.element,
  })
  const skillCooldowns: Record<string, number> = {}
  for (let i = 0; i < resolved.skills.length; i += 1) {
    const sk = resolved.skills[i]!
    skillCooldowns[sk.skillId] = sk.phaseMin === 2 ? 0 : i === 0 ? 1.8 : 3.2 + i * 1.5
  }
  return {
    attackStyle, jx1Auras, skillKitId: resolved.skillKitId, skills: resolved.skills,
    bossPhase: 1, phase2TransitionTriggered: false,
    ...(input.phase2DamageMultiplier !== undefined ? { phase2DamageMultiplier: input.phase2DamageMultiplier } : {}),
    skillCooldowns, activeSkill: null,
    activeSkillTargetOrigin: null, lockedAimAngleRad: null, aimLocked: false,
    pendingPhase2Shockwave: null, formationNextSkillAtMs: 0,
    auraPulseCooldownSec: DOC_VU_AURA_PULSE_INTERVAL_SEC, enragedActive: false,
  }
}

export function resetEnemyCombatAiState(state: EnemyCombatAiState): void {
  state.bossPhase = 1
  state.phase2TransitionTriggered = false
  state.activeSkill = null
  state.activeSkillTargetOrigin = null
  state.lockedAimAngleRad = null
  state.aimLocked = false
  state.pendingPhase2Shockwave = null
  state.formationNextSkillAtMs = 0
  state.auraPulseCooldownSec = DOC_VU_AURA_PULSE_INTERVAL_SEC
  state.enragedActive = false
  for (let i = 0; i < state.skills.length; i += 1) {
    const sk = state.skills[i]!
    state.skillCooldowns[sk.skillId] = sk.phaseMin === 2 ? 0 : i === 0 ? 1.8 : 3.2 + i * 1.5
  }
}

export function evaluateLiveEnemyAuraModifiers(
  state: EnemyCombatAiState, currentHp: number, maxHp: number,
): LiveEnemyAuraModifiers {
  const bonuses = computeJx1AuraStatBonuses(state.jx1Auras)
  const hpRatio = maxHp > 0 ? currentHp / maxHp : 1
  const enragedActive = bonuses.enrageBelowHpRatio > 0 && hpRatio <= bonuses.enrageBelowHpRatio
  state.enragedActive = enragedActive
  const enrageSpeed = enragedActive ? 0.25 : 0
  const enrageDmg = enragedActive ? 0.35 : 0
  const phase2Haste = state.bossPhase === 2 ? 0.15 : 0
  const phase2DmgBonus = state.bossPhase === 2
    ? (state.phase2DamageMultiplier && state.phase2DamageMultiplier > 1 ? state.phase2DamageMultiplier - 1 : 0.15)
    : 0
  return {
    moveSpeedMultiplier: 1 + bonuses.speedBonusPct * 0.75 + enrageSpeed * 0.6,
    attackSpeedMultiplier: 1 + bonuses.speedBonusPct + enrageSpeed + phase2Haste,
    meleeReflectPct: bonuses.meleeReflectPct,
    damageMultiplier: 1 + bonuses.mightBonusPct + enrageDmg + phase2DmgBonus,
    enragedActive,
    hasPoisonAura: bonuses.hasPoisonAura,
  }
}

export function tickEnemySkillCooldownsAndPhase(input: {
  readonly state: EnemyCombatAiState; readonly tier: WorldEnemyTier; readonly enemyId: string
  readonly templateId: string; readonly currentHp: number; readonly maxHp: number
  readonly element: ElementOrPhysical; readonly dtSeconds: number; readonly speedStat?: number
}): BossPhaseTransitionEvent | null {
  const { state, dtSeconds } = input
  const speedScale = input.speedStat !== undefined ? Math.max(0.1, Math.min(1.6, input.speedStat / 96)) : 1.0
  const cdRate = (state.bossPhase === 2 ? 1.2 : 1.0) * speedScale
  for (const sk of state.skills) {
    const rem = state.skillCooldowns[sk.skillId] ?? 0
    if (rem > 0) state.skillCooldowns[sk.skillId] = Math.max(0, rem - dtSeconds * cdRate)
  }
  if (input.tier !== 'boss' || state.phase2TransitionTriggered || input.maxHp <= 0) return null
  const hpRatio = input.currentHp / input.maxHp
  if (hpRatio <= 0 || hpRatio > BOSS_PHASE2_HP_THRESHOLD) return null

  state.bossPhase = 2
  state.phase2TransitionTriggered = true
  const unlockedSkillIds = state.skills.filter((s) => s.phaseMin === 2).map((s) => s.skillId)
  for (const id of unlockedSkillIds) state.skillCooldowns[id] = 0.25
  return {
    enemyId: input.enemyId, templateId: input.templateId, fromPhase: 1, toPhase: 2,
    hpRatio: Number(hpRatio.toFixed(4)), shockwaveRadiusPx: BOSS_PHASE2_SHOCKWAVE_RADIUS_PX,
    shockwaveDamageMultiplier: BOSS_PHASE2_SHOCKWAVE_POWER_MULT, windupSec: BOSS_PHASE2_SHOCKWAVE_WINDUP_SEC,
    unlockedSkillIds, element: input.element,
  }
}

export function tickEnemyPoisonAuraPulse(input: {
  readonly state: EnemyCombatAiState; readonly enemyId: string; readonly origin: WorldPoint
  readonly distToPlayer: number; readonly dtSeconds: number; readonly isInCombat: boolean
}): EnemyAuraPulseEvent | null {
  if (!input.state.jx1Auras.includes('doc_vu') || !input.isInCombat) return null
  input.state.auraPulseCooldownSec = Math.max(0, input.state.auraPulseCooldownSec - input.dtSeconds)
  if (input.state.auraPulseCooldownSec > 0.001 || input.distToPlayer > DOC_VU_AURA_PULSE_RADIUS_PX) return null
  input.state.auraPulseCooldownSec = DOC_VU_AURA_PULSE_INTERVAL_SEC
  return {
    enemyId: input.enemyId, auraId: 'doc_vu', origin: { x: input.origin.x, y: input.origin.y },
    radiusPx: DOC_VU_AURA_PULSE_RADIUS_PX, damageMultiplier: DOC_VU_AURA_PULSE_POWER_MULT, element: 'wood',
  }
}

export function selectReadyEnemySkill(state: EnemyCombatAiState, distToPlayer: number): EnemySkillDef | null {
  if (state.skills.length === 0) return null
  let best: EnemySkillDef | null = null
  for (const sk of state.skills) {
    if (sk.phaseMin > state.bossPhase) continue
    if ((state.skillCooldowns[sk.skillId] ?? 0) > 0.001) continue
    if (distToPlayer > sk.rangePx + 18) continue
    if (!best || sk.phaseMin > best.phaseMin) best = sk
  }
  return best
}

export function resolveTelegraphThreatTier(
  telegraphKind: EnemyTelegraphKind | null | undefined,
): { readonly dodgeTier: 'directional' | 'heavy' | 'none'; readonly heavyWarning: boolean } {
  if (telegraphKind === 'crimson_heavy') return { dodgeTier: 'heavy', heavyWarning: true }
  if (telegraphKind === 'amber_directional') return { dodgeTier: 'directional', heavyWarning: false }
  return { dodgeTier: 'none', heavyWarning: false }
}

export function buildHostileVolleyProjectiles(input: {
  readonly enemyId: string; readonly templateId: string; readonly origin: WorldPoint
  readonly aimAngleRad: number; readonly baseMight: number; readonly element: ElementOrPhysical; readonly skill: EnemySkillDef
}): readonly EnemyFireProjectileEvent[] {
  const count = Math.max(1, input.skill.projectileCount ?? 1)
  const spreadRad = ((input.skill.projectileSpreadDeg ?? 0) * Math.PI) / 180
  const speed = input.skill.projectileSpeedPxPerSec ?? 420
  const baseWorldAngle = logicalAngleToWorldDir(input.aimAngleRad).worldAngleRad
  const events: EnemyFireProjectileEvent[] = []
  for (let i = 0; i < count; i += 1) {
    const offset = count === 1 ? 0 : -spreadRad * 0.5 + (spreadRad * i) / (count - 1)
    const worldAngle = baseWorldAngle + offset
    const logicalAim = worldDirToLogicalAngleRad(Math.cos(worldAngle), Math.sin(worldAngle))
    events.push({
      enemyId: input.enemyId, templateId: input.templateId, origin: { x: input.origin.x, y: input.origin.y },
      aimAngleRad: logicalAim, speedPxPerSec: speed,
      radiusPx: Math.max(12, Math.min(28, input.skill.radiusPx)), maxRangePx: Math.max(220, input.skill.rangePx + 80),
      element: input.skill.element ?? input.element,
      baseDamage: Math.max(10, Math.round(input.baseMight * input.skill.powerMultiplier)),
      skillId: input.skill.skillId, parryable: false,
      telegraphKind: input.skill.telegraphKind,
    })
  }
  return events
}

export function buildEnemySkillHitEvent(input: {
  readonly enemyId: string; readonly templateId: string; readonly origin: WorldPoint
  readonly aimAngleRad: number; readonly element: ElementOrPhysical; readonly phase: 1 | 2
  readonly auraDmgMult: number; readonly skill: EnemySkillDef
}): EnemySkillHitEvent {
  return {
    enemyId: input.enemyId, templateId: input.templateId, skillId: input.skill.skillId, nameKey: input.skill.nameKey,
    telegraphKind: input.skill.telegraphKind, parryable: false,
    parryBreakBonus: 0, shape: input.skill.shape,
    origin: { x: input.origin.x, y: input.origin.y }, aimAngleRad: input.aimAngleRad,
    radiusPx: input.skill.radiusPx,
    ...(input.skill.innerRadiusPx !== undefined ? { innerRadiusPx: input.skill.innerRadiusPx } : {}),
    arcAngleDeg: input.skill.arcAngleDeg,
    powerMultiplier: Number((input.skill.powerMultiplier * input.auraDmgMult).toFixed(3)),
    element: input.skill.element ?? input.element, phase: input.phase,
    groundZoneDurationSec: input.skill.groundZoneDurationSec,
  }
}

export function buildEnemyBasicRangedProjectile(input: {
  readonly enemyId: string; readonly templateId: string; readonly origin: WorldPoint
  readonly aimAngleRad: number; readonly speedPxPerSec: number; readonly attackRangePx: number
  readonly element: ElementOrPhysical; readonly baseDamage: number
}): EnemyFireProjectileEvent {
  return {
    enemyId: input.enemyId, templateId: input.templateId, origin: { x: input.origin.x, y: input.origin.y },
    aimAngleRad: input.aimAngleRad, speedPxPerSec: input.speedPxPerSec, radiusPx: 14,
    maxRangePx: Math.max(240, input.attackRangePx + 80), element: input.element,
    baseDamage: input.baseDamage, skillId: `${input.templateId}_ranged_shot`, parryable: false,
  }
}

export function buildEnemyTelegraphEmitEvent(input: {
  readonly enemyId: string; readonly origin: WorldPoint; readonly aimAngleRad: number
  readonly progress01: number; readonly windupDurationSec: number
  readonly fallbackElement: ElementOrPhysical; readonly skill: EnemySkillDef
}): EnemyTelegraphEmitEvent {
  const isVolley = input.skill.shape === 'projectile_volley'
  const radiusPx = isVolley ? Math.max(input.skill.rangePx, 180) : input.skill.radiusPx
  const arcAngleDeg = isVolley
    ? Math.max(24, input.skill.projectileSpreadDeg ?? 36)
    : input.skill.arcAngleDeg
  return {
    enemyId: input.enemyId, skillId: input.skill.skillId, telegraphKind: input.skill.telegraphKind,
    shape: input.skill.shape, origin: { x: input.origin.x, y: input.origin.y }, aimAngleRad: input.aimAngleRad,
    radiusPx,
    ...(input.skill.innerRadiusPx !== undefined ? { innerRadiusPx: input.skill.innerRadiusPx } : {}),
    arcAngleDeg,
    progress01: input.progress01, windupDurationSec: input.windupDurationSec,
    element: input.skill.element ?? input.fallbackElement,
  }
}
