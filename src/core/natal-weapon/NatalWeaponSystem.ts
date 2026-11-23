// Authoritative M4 4-Stage Natal Weapon domain manager.
// Type/path changes never reset progress; supports 5 grades (pham..tien) and Ming Ji scaling.

import {
  MING_JI_INSCRIPTIONS,
  NATAL_WEAPON_ARCHETYPES,
  NATAL_WEAPON_GRADES,
  NATAL_WEAPON_LEVEL_EXP_TABLE,
  NATAL_WEAPON_STAGES,
} from '../../data/natal-weapon/natalWeaponCatalog'
import type { EquipmentSlice } from '../contracts/equipment'
import {
  MAX_NATAL_WEAPON_LEVEL,
  MAX_NATAL_WEAPON_STAGE,
  NATAL_WEAPON_GRADES as GRADE_ORDER,
  type NatalWeaponGrade,
  type NatalWeaponPath,
  type NatalWeaponSlice,
  type NatalWeaponType,
} from '../contracts/natalWeapon'
import type { StatKey, StatModifier } from '../contracts/stats'
import { getRealmTierIndex, type RealmId } from '../foundation/realm'
import { computeMingJiCandidates, createDefaultMingJiTelemetry } from './MingJiSystem'

export function createDefaultNatalWeaponSlice(
  weaponType: NatalWeaponType = 'sword',
  selectedPath: NatalWeaponPath = 'attack',
): NatalWeaponSlice {
  return {
    weaponType,
    selectedPath,
    stage: 1,
    level: 1,
    exp: 0,
    grade: 'pham',
    inscribedCharacterId: null,
    inscribedAtMs: null,
    telemetry: createDefaultMingJiTelemetry(),
  }
}

export function selectNatalWeaponTypeOrPath(
  slice: NatalWeaponSlice,
  selection: { readonly weaponType?: NatalWeaponType; readonly selectedPath?: NatalWeaponPath },
): NatalWeaponSlice {
  if (selection.weaponType) slice.weaponType = selection.weaponType
  if (selection.selectedPath) slice.selectedPath = selection.selectedPath
  return slice
}

export function grantNatalWeaponExp(
  slice: NatalWeaponSlice,
  rawExp: number,
): { readonly levelBefore: number; readonly levelAfter: number; readonly expGained: number } {
  const safeExp = Number.isFinite(rawExp) && rawExp > 0 ? Math.round(rawExp) : 0
  const levelBefore = slice.level
  if (safeExp <= 0) return { levelBefore, levelAfter: levelBefore, expGained: 0 }

  slice.exp += safeExp
  while (slice.level < MAX_NATAL_WEAPON_LEVEL) {
    const nextThreshold = NATAL_WEAPON_LEVEL_EXP_TABLE[slice.level] ?? Number.POSITIVE_INFINITY
    if (slice.exp < nextThreshold) break
    slice.level += 1
  }
  return { levelBefore, levelAfter: slice.level, expGained: safeExp }
}

export interface NatalStageAdvanceResult {
  readonly ok: boolean
  readonly reason?: 'max_stage_reached' | 'realm_too_low' | 'level_too_low' | 'insufficient_materials'
  readonly stage: number
}

export function advanceNatalWeaponStage(
  slice: NatalWeaponSlice,
  playerRealmId: RealmId,
  equipmentSlice: EquipmentSlice,
): NatalStageAdvanceResult {
  if (slice.stage >= MAX_NATAL_WEAPON_STAGE) {
    return { ok: false, reason: 'max_stage_reached', stage: slice.stage }
  }
  const nextSpec = NATAL_WEAPON_STAGES.find((s) => s.stage === slice.stage + 1)
  if (!nextSpec) {
    return { ok: false, reason: 'max_stage_reached', stage: slice.stage }
  }
  if (getRealmTierIndex(playerRealmId) < getRealmTierIndex(nextSpec.minRealmId)) {
    return { ok: false, reason: 'realm_too_low', stage: slice.stage }
  }
  if (slice.level < nextSpec.minLevel) {
    return { ok: false, reason: 'level_too_low', stage: slice.stage }
  }
  for (const [matId, need] of Object.entries(nextSpec.materialCosts)) {
    if ((equipmentSlice.materials[matId] ?? 0) < need) {
      return { ok: false, reason: 'insufficient_materials', stage: slice.stage }
    }
  }
  for (const [matId, need] of Object.entries(nextSpec.materialCosts)) {
    equipmentSlice.materials[matId] = Math.max(0, (equipmentSlice.materials[matId] ?? 0) - need)
  }
  slice.stage = nextSpec.stage
  return { ok: true, stage: slice.stage }
}

export interface NatalGradeUpgradeResult {
  readonly ok: boolean
  readonly reason?: 'max_grade_reached' | 'insufficient_materials'
  readonly grade: NatalWeaponGrade
}

export function upgradeNatalWeaponGrade(
  slice: NatalWeaponSlice,
  equipmentSlice: EquipmentSlice,
): NatalGradeUpgradeResult {
  const idx = GRADE_ORDER.indexOf(slice.grade)
  const nextGrade = GRADE_ORDER[idx + 1]
  const currentSpec = NATAL_WEAPON_GRADES[slice.grade]
  if (!nextGrade || currentSpec.upgradeStoneCost === null) {
    return { ok: false, reason: 'max_grade_reached', grade: slice.grade }
  }
  const owned = equipmentSlice.materials[currentSpec.upgradeStoneId] ?? 0
  if (owned < currentSpec.upgradeStoneCost) {
    return { ok: false, reason: 'insufficient_materials', grade: slice.grade }
  }
  equipmentSlice.materials[currentSpec.upgradeStoneId] = owned - currentSpec.upgradeStoneCost
  slice.grade = nextGrade
  return { ok: true, grade: slice.grade }
}

function makeScaledWeaponMod(id: string, stat: StatKey, flat: number): StatModifier {
  return {
    id,
    sourceId: 'natal_weapon',
    sourceType: 'natal_weapon',
    stat,
    flat: Math.round(flat * 10000) / 10000,
  }
}

const PATH_LINE_SPECS: Readonly<
  Record<
    NatalWeaponPath,
    {
      readonly line1: { readonly stat: StatKey; readonly base: number }
      readonly line2: { readonly stat: StatKey; readonly base: number }
      readonly line3: { readonly stat: StatKey; readonly base: number }
      readonly line4: { readonly stat: StatKey; readonly base: number }
    }
  >
> = {
  attack: {
    line1: { stat: 'might', base: 36 },
    line2: { stat: 'critRating', base: 55 },
    line3: { stat: 'critDamageRating', base: 70 },
    line4: { stat: 'finalDamagePercent', base: 0.06 },
  },
  defense: {
    line1: { stat: 'maxHp', base: 240 },
    line2: { stat: 'wardMax', base: 140 },
    line3: { stat: 'armorRating', base: 75 },
    line4: { stat: 'finalDamageReductionPercent', base: 0.05 },
  },
  control: {
    line1: { stat: 'ailmentPotencyRating', base: 50 },
    line2: { stat: 'reactionEffectPercent', base: 0.08 },
    line3: { stat: 'cooldownReductionPercent', base: 0.05 },
    line4: { stat: 'chanceToIgnoreResistance', base: 0.08 },
  },
}

export function resolveNatalWeaponStatModifiers(
  slice: NatalWeaponSlice,
  equipmentSuppressed = false,
): StatModifier[] {
  if (equipmentSuppressed) return []
  const gradeMult = NATAL_WEAPON_GRADES[slice.grade].statMultiplier
  const levelScale = 1 + (Math.max(1, slice.level) - 1) * 0.14
  const scale = gradeMult * levelScale
  const pathSpec = PATH_LINE_SPECS[slice.selectedPath]
  const archetype = NATAL_WEAPON_ARCHETYPES[slice.weaponType]
  const mods: StatModifier[] = [
    makeScaledWeaponMod('nw_archetype', archetype.biasStat, 25 * scale),
    makeScaledWeaponMod('nw_line1', pathSpec.line1.stat, pathSpec.line1.base * scale),
  ]

  if (slice.stage >= 2) {
    mods.push(makeScaledWeaponMod('nw_line2', pathSpec.line2.stat, pathSpec.line2.base * scale))
  }
  if (slice.stage >= 3) {
    mods.push(makeScaledWeaponMod('nw_line3', pathSpec.line3.stat, pathSpec.line3.base * scale))
  }
  if (slice.stage >= 4) {
    mods.push(makeScaledWeaponMod('nw_line4', pathSpec.line4.stat, pathSpec.line4.base * gradeMult))
  }

  // Stage 2 unlocks 25% Ming Ji preview from top behavioral candidate; Stage 3+ unlocks 100% inscribed Ming Ji.
  const activeMingJiId =
    slice.stage >= 3 && slice.inscribedCharacterId !== null
      ? slice.inscribedCharacterId
      : slice.stage === 2
        ? computeMingJiCandidates(slice.telemetry)[0]?.characterId
        : undefined
  const mingJiFrac =
    slice.stage >= 3 && slice.inscribedCharacterId !== null ? 1.0 : slice.stage === 2 ? 0.25 : 0

  if (activeMingJiId && mingJiFrac > 0) {
    const def = MING_JI_INSCRIPTIONS[activeMingJiId]
    for (const m of def.statModifiers) {
      mods.push(makeScaledWeaponMod(m.id, m.stat, (m.flat ?? 0) * mingJiFrac * gradeMult))
    }
  }
  return mods
}
