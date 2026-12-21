// Pure helper module keeping WorldCombatM2Bridge concise (< 400 LOC):
// resolves Tier 1 attack/defender qualifications, breakthrough grade sync, and sect channel overrides.

import {
  COMBAT_HEART_METHODS,
  getCombatHeartMethodById,
  getSharedPassiveById,
} from '../../data/heart-methods/heartMethodsCatalog'
import type { BreakthroughQualityGrade } from '../contracts/breakthrough'
import type { CombatSkillDef, ElementOrPhysical, SkillSlotId } from '../contracts/combat'
import type { ProgressionSlice, SharedPassiveDef } from '../contracts/progression'
import { resolveQualificationProfile, type WeaponQualificationKey } from '../contracts/qualifications'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import { getBestBreakthroughQuality } from '../nodes/NodeSystem'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { isSectBranchNodeAllowed } from '../sect/MartialSectSystem'
import {
  applyQualificationGains,
  resolveArchetypeWeaponQualification,
} from '../stats/QualificationSystem'

export interface M2CombatBonusOutput {
  readonly bonusDamage: number
  readonly healHp: number
  readonly restoreMp: number
  readonly shieldWard: number
  readonly agileCooldownReduceSec: number
  readonly cooldownReduceBySlot?: Partial<Record<SkillSlotId, number>>
  readonly targetMpDrainRatio?: number
  readonly healCutFraction?: number
  readonly slowFraction?: number
}

const BREAKTHROUGH_GRADE_BY_QUALITY: Readonly<Record<BreakthroughQualityGrade, number>> = {
  pham: 1,
  huyen: 2,
  dia: 3,
  thien: 4,
  vo_song: 5,
}

export function getBreakthroughGradeFromProgression(progression: ProgressionSlice): number {
  const best = getBestBreakthroughQuality(progression)
  return BREAKTHROUGH_GRADE_BY_QUALITY[best]
}

export function filterAllowedSectNodeLevels(
  rawLevels: Readonly<Record<string, number>>,
  sectSlice?: SectSlice,
  sectRegistry?: MartialSectRegistry,
): Record<string, number> {
  if (!sectSlice || !sectRegistry) return { ...rawLevels }
  const out: Record<string, number> = {}
  for (const [nodeId, level] of Object.entries(rawLevels)) {
    if (isSectBranchNodeAllowed(sectSlice, sectRegistry, nodeId)) out[nodeId] = level
  }
  return out
}

export function resolveEquippedSharedPassives(
  equippedPassiveIds: readonly string[],
  sectRegistry?: MartialSectRegistry,
): SharedPassiveDef[] {
  return equippedPassiveIds
    .map((id) => getSharedPassiveById(id) ?? sectRegistry?.findPassive(id))
    .filter((passive): passive is SharedPassiveDef => passive !== undefined)
}

export function resolveBridgeAttackQualifications(input: {
  readonly equippedCombatKitId?: string
  readonly sectRegistry?: MartialSectRegistry
  readonly progression: ProgressionSlice
  readonly skillElement: ElementOrPhysical
  readonly skillWeaponQualification?: WeaponQualificationKey
}): {
  readonly weaponKey: WeaponQualificationKey
  readonly weaponQualification: number
  readonly elementQualification: number
} {
  const kit =
    (input.equippedCombatKitId
      ? getCombatHeartMethodById(input.equippedCombatKitId) ??
        input.sectRegistry?.findCombatBox(input.equippedCombatKitId)
      : undefined) ?? COMBAT_HEART_METHODS[0]
  const quals = resolveQualificationProfile(input.progression.qualifications)
  const weaponKey =
    input.skillWeaponQualification ??
    (kit ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification) : 'fist')
  const elementQualification =
    input.skillElement === 'physical' ? 0 : quals.elements[input.skillElement]
  return { weaponKey, weaponQualification: quals.weapons[weaponKey], elementQualification }
}

export function resolveBridgeDefenderWeaponQualification(
  progression: ProgressionSlice,
  weaponKey: WeaponQualificationKey,
): number {
  const quals = resolveQualificationProfile(progression.qualifications)
  return quals.weapons[weaponKey]
}

export function grantKillWeaponQualification(input: {
  readonly equippedCombatKitId?: string
  readonly sectRegistry?: MartialSectRegistry
  readonly playerSlice: PlayerSlice
  readonly progression: ProgressionSlice
  readonly killElement?: ElementOrPhysical
  readonly skillWeaponQualification?: WeaponQualificationKey
}): void {
  const kit = input.equippedCombatKitId
    ? getCombatHeartMethodById(input.equippedCombatKitId) ??
      input.sectRegistry?.findCombatBox(input.equippedCombatKitId)
    : undefined
  const weaponKey =
    input.skillWeaponQualification ??
    (kit ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification) : undefined)
  const weaponDeltas = weaponKey ? { [weaponKey]: 0.5 } : undefined
  const elementDeltas =
    input.killElement && input.killElement !== 'physical'
      ? { [input.killElement]: 0.5 }
      : undefined
  if (!weaponDeltas && !elementDeltas) return
  input.progression.qualifications = applyQualificationGains({
    profile: input.progression.qualifications,
    weaponDeltas,
    elementDeltas,
  })
}

export function applySectElementChannelOverride(
  skill: CombatSkillDef,
  sectRegistry?: MartialSectRegistry,
  sectSlice?: SectSlice,
): CombatSkillDef {
  if (skill.slotId !== 'special' || skill.element === 'physical' || !sectSlice?.activeSectId || !sectRegistry) {
    return skill
  }
  const hook = sectRegistry.get(sectSlice.activeSectId)?.ports.elementChannelHook?.resolveElementOverride
  if (!hook) return skill
  const state = sectSlice.sectStateById[sectSlice.activeSectId] ?? {}
  const overridden = hook(skill.element, state)
  if (overridden === skill.element) return skill
  return {
    ...skill,
    element: overridden,
    sealElement: overridden,
    damageComponents: skill.damageComponents.map((c) =>
      c.kind === 'element' ? { ...c, element: overridden } : c,
    ),
  }
}
