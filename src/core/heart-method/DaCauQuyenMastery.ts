// Authoritative domain owner for Da Cau Quyen (Vo Mon Tattered Page) infinite punch mastery.
// Pure realtime accumulation (0 offline gain, Moc Nhan dummy capped at 100 punches):
//   - Hidden discovery at 100 punches ("Khai Ngo")
//   - Opening Thai Huyen Kinh mystery quest hook at 9,999 punches (while holding Tattered Page)
//   - 10 breakthrough tiers (0 -> 999,999), with linear infinite flat bonus (y / 100) uncapped
//   - Damage evolution: 100% Physical -> Armor Pierce (T3+) -> Primordial True Damage (T5+, up to 55%)
//   - Progressive stance unlocks: T0-2 Chinh Kich (L/R), T3-5 Chinh Kich + Cau Quyen (L/R),
//     T6+ unlocks charged 3rd finisher Tan Phach Hoi Sinh (heavier damage & windup/impact VFX).

import type { CombatSkillDef, DamageComponentSpec } from '../contracts/combat'
import type { DaCauQuyenProgress, ProgressionSlice } from '../contracts/progression'

export const DA_CAU_DISCOVERY_THRESHOLD = 100
export const DA_CAU_DUMMY_PUNCH_CAP = 100
export const DA_CAU_THAI_HUYEN_HOOK_THRESHOLD = 9_999
const DA_CAU_MAX_TIER_PUNCHES = 999_999
const DA_CAU_LINEAR_DIVISOR = 100

interface DaCauQuyenTierSpec {
  readonly tier: number
  readonly minPunches: number
  readonly armorPierceBonus: number
  readonly primordialRatio: number
  readonly unlockedStageCount: 1 | 2 | 3
}

const DA_CAU_QUYEN_TIERS: readonly DaCauQuyenTierSpec[] = [
  { tier: 0, minPunches: 0, armorPierceBonus: 0, primordialRatio: 0, unlockedStageCount: 1 },
  { tier: 1, minPunches: 100, armorPierceBonus: 0, primordialRatio: 0, unlockedStageCount: 1 },
  { tier: 2, minPunches: 1_000, armorPierceBonus: 0, primordialRatio: 0, unlockedStageCount: 1 },
  { tier: 3, minPunches: 3_500, armorPierceBonus: 0.08, primordialRatio: 0, unlockedStageCount: 2 },
  { tier: 4, minPunches: 9_999, armorPierceBonus: 0.15, primordialRatio: 0, unlockedStageCount: 2 },
  { tier: 5, minPunches: 25_000, armorPierceBonus: 0.2, primordialRatio: 0.12, unlockedStageCount: 2 },
  { tier: 6, minPunches: 60_000, armorPierceBonus: 0.25, primordialRatio: 0.22, unlockedStageCount: 3 },
  { tier: 7, minPunches: 150_000, armorPierceBonus: 0.3, primordialRatio: 0.32, unlockedStageCount: 3 },
  { tier: 8, minPunches: 320_000, armorPierceBonus: 0.35, primordialRatio: 0.4, unlockedStageCount: 3 },
  { tier: 9, minPunches: 600_000, armorPierceBonus: 0.38, primordialRatio: 0.48, unlockedStageCount: 3 },
  { tier: 10, minPunches: 999_999, armorPierceBonus: 0.4, primordialRatio: 0.55, unlockedStageCount: 3 },
]

export interface DaCauQuyenMasterySnapshot {
  readonly punchCount: number
  readonly tier: number
  readonly nextTierPunches: number | null
  readonly discovered: boolean
  readonly tatteredPageForfeited: boolean
  readonly thaiHuyenQuestHookUnlocked: boolean
  readonly normalizedLogProgress: number
  readonly powerMultiplier: number
  readonly fixedCadenceSec: number
  readonly linearFlatBonusDamage: number
  readonly armorPierceBonus: number
  readonly primordialRatio: number
  readonly unlockedStageCount: 1 | 2 | 3
}

export interface DaCauQuyenPunchRecordResult {
  readonly incremented: boolean
  readonly newPunchCount: number
  readonly previousTier: number
  readonly newTier: number
  readonly discoveredNow: boolean
  readonly tierUpNow: boolean
  readonly thaiHuyenHookUnlockedNow: boolean
  readonly blockedByDummyCap: boolean
}

const LOG_DENOM = Math.log(1 + DA_CAU_MAX_TIER_PUNCHES / 100)

export function createDefaultDaCauQuyenProgress(): DaCauQuyenProgress {
  return {
    punchCount: 0,
    tatteredPageForfeited: false,
    thaiHuyenQuestHookUnlocked: false,
  }
}

function getOrInitDaCauQuyenProgress(progression: ProgressionSlice): DaCauQuyenProgress {
  if (!progression.daCauQuyen) {
    progression.daCauQuyen = createDefaultDaCauQuyenProgress()
  }
  return progression.daCauQuyen
}

function resolveDaCauQuyenTierSpec(punchCount: number): DaCauQuyenTierSpec {
  const safe = Math.max(0, Math.floor(Number.isFinite(punchCount) ? punchCount : 0))
  let active = DA_CAU_QUYEN_TIERS[0]!
  for (const spec of DA_CAU_QUYEN_TIERS) {
    if (safe >= spec.minPunches) active = spec
    else break
  }
  return active
}

export function evaluateDaCauQuyenMastery(
  state: DaCauQuyenProgress | undefined,
): DaCauQuyenMasterySnapshot {
  const safeState = state ?? createDefaultDaCauQuyenProgress()
  const punchCount = Math.max(0, Math.floor(Number.isFinite(safeState.punchCount) ? safeState.punchCount : 0))
  const tierSpec = resolveDaCauQuyenTierSpec(punchCount)
  const nextTier = DA_CAU_QUYEN_TIERS.find((t) => t.tier === tierSpec.tier + 1) ?? null
  const u = Math.min(1, Math.log(1 + punchCount / 100) / LOG_DENOM)
  const powerMultiplier = Number((0.9 + 0.55 * u).toFixed(4))
  const fixedCadenceSec = Number((0.65 - 0.13 * u).toFixed(4))
  // Uncapped linear punch damage bonus: y / 100 forever.
  const linearFlatBonusDamage = Number((punchCount / DA_CAU_LINEAR_DIVISOR).toFixed(4))

  return {
    punchCount,
    tier: tierSpec.tier,
    nextTierPunches: nextTier ? nextTier.minPunches : null,
    discovered: !safeState.tatteredPageForfeited && punchCount >= DA_CAU_DISCOVERY_THRESHOLD,
    tatteredPageForfeited: safeState.tatteredPageForfeited,
    thaiHuyenQuestHookUnlocked:
      !safeState.tatteredPageForfeited &&
      (safeState.thaiHuyenQuestHookUnlocked || punchCount >= DA_CAU_THAI_HUYEN_HOOK_THRESHOLD),
    normalizedLogProgress: Number(u.toFixed(6)),
    powerMultiplier,
    fixedCadenceSec,
    linearFlatBonusDamage,
    armorPierceBonus: tierSpec.armorPierceBonus,
    primordialRatio: tierSpec.primordialRatio,
    unlockedStageCount: tierSpec.unlockedStageCount,
  }
}

export function recordDaCauQuyenPunchLanded(input: {
  readonly progression: ProgressionSlice
  readonly targetIsImmortalDummy: boolean
}): DaCauQuyenPunchRecordResult {
  const state = getOrInitDaCauQuyenProgress(input.progression)
  const prevTier = resolveDaCauQuyenTierSpec(state.punchCount).tier
  if (state.tatteredPageForfeited) {
    return {
      incremented: false,
      newPunchCount: state.punchCount,
      previousTier: prevTier,
      newTier: prevTier,
      discoveredNow: false,
      tierUpNow: false,
      thaiHuyenHookUnlockedNow: false,
      blockedByDummyCap: false,
    }
  }
  if (input.targetIsImmortalDummy && state.punchCount >= DA_CAU_DUMMY_PUNCH_CAP) {
    return {
      incremented: false,
      newPunchCount: state.punchCount,
      previousTier: prevTier,
      newTier: prevTier,
      discoveredNow: false,
      tierUpNow: false,
      thaiHuyenHookUnlockedNow: false,
      blockedByDummyCap: true,
    }
  }

  const prevCount = state.punchCount
  state.punchCount = prevCount + 1
  const newTier = resolveDaCauQuyenTierSpec(state.punchCount).tier
  const discoveredNow = prevCount < DA_CAU_DISCOVERY_THRESHOLD && state.punchCount >= DA_CAU_DISCOVERY_THRESHOLD
  const thaiHuyenHookUnlockedNow =
    !state.thaiHuyenQuestHookUnlocked && state.punchCount >= DA_CAU_THAI_HUYEN_HOOK_THRESHOLD
  if (thaiHuyenHookUnlockedNow) {
    state.thaiHuyenQuestHookUnlocked = true
  }

  return {
    incremented: true,
    newPunchCount: state.punchCount,
    previousTier: prevTier,
    newTier,
    discoveredNow,
    tierUpNow: newTier > prevTier,
    thaiHuyenHookUnlockedNow,
    blockedByDummyCap: false,
  }
}

export function applyDaCauQuyenScalingToSkill(
  skill: CombatSkillDef,
  progression: ProgressionSlice,
): CombatSkillDef {
  if (!skill.scalesWithDaCauQuyen) return skill
  const state = progression.daCauQuyen
  if (state?.tatteredPageForfeited) return skill

  const snap = evaluateDaCauQuyenMastery(state)
  const damageComponents: DamageComponentSpec[] =
    snap.primordialRatio > 0
      ? [
          { kind: 'physical', ratio: Number((1 - snap.primordialRatio).toFixed(4)) },
          { kind: 'primordial', ratio: snap.primordialRatio },
        ]
      : [{ kind: 'physical', ratio: 1 }]

  const unlockedStages = skill.stages.slice(0, Math.min(skill.stages.length, snap.unlockedStageCount))
  const rawStages = unlockedStages.length > 0 ? unlockedStages : [skill.stages[0]!]
  let activeStages = rawStages
  if (snap.unlockedStageCount >= 2 && rawStages.length >= 2) {
    const s0Vars = rawStages[0]!.variantSpecs ?? []
    const s1Vars = rawStages[1]!.variantSpecs ?? []
    if (s0Vars.length > 0 && s1Vars.length > 0) {
      const combinedVariants = [...s0Vars, ...s1Vars]
      activeStages = rawStages.map((st, idx) =>
        idx < 2 ? { ...st, variantSpecs: combinedVariants } : st,
      )
    }
  }

  // Preserve node/level multipliers already baked onto skill.powerMultiplier relative to its 1.0 base.
  const scaledPower = Number((skill.powerMultiplier * snap.powerMultiplier).toFixed(4))
  const combinedArmorPierce = Math.min(0.9, Number(((skill.armorPierceFraction ?? 0) + snap.armorPierceBonus).toFixed(4)))

  return {
    ...skill,
    powerMultiplier: scaledPower,
    flatBonusDamage: Number(((skill.flatBonusDamage ?? 0) + snap.linearFlatBonusDamage).toFixed(4)),
    armorPierceFraction: combinedArmorPierce,
    fixedCadenceSec: snap.fixedCadenceSec,
    damageComponents,
    stages: activeStages,
  }
}
