// Pure helper module keeping WorldCombatM2Bridge concise (< 400 LOC):
// resolves active Tier 4 Dual-Seal affixes, Tier 1 attack/defender qualifications,
// breakthrough grade sync, and combat/reaction mastery gains.

import { getDualSealAffixById } from '../../data/heart-methods/dualSealAffixCatalog'
import {
  COMBAT_HEART_METHODS,
  getCombatHeartMethodById,
  getSharedPassiveById,
} from '../../data/heart-methods/heartMethodsCatalog'
import type { BreakthroughQualityGrade } from '../contracts/breakthrough'
import type { CombatSkillDef, ElementOrPhysical, SkillSlotId } from '../contracts/combat'
import type { DualSealAffixDef } from '../contracts/dualSealAffix'
import type { CombatHeartMethodDef, ProgressionSlice, SharedPassiveDef } from '../contracts/progression'
import { resolveQualificationProfile, type WeaponQualificationKey } from '../contracts/qualifications'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { ElementType } from '../foundation/element'
import type { DualSealTriggerOutcome } from '../nodes/DualSealAffixRunner'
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

export function collectActiveDualSealAffixes(
  combatKit: CombatHeartMethodDef | undefined,
  nodeLevels: Readonly<Record<string, number>>,
  passives: readonly SharedPassiveDef[],
  sectRegistry?: MartialSectRegistry,
): DualSealAffixDef[] {
  const seen = new Set<string>()
  const out: DualSealAffixDef[] = []
  const pushIds = (ids?: readonly string[]) => {
    if (!ids) return
    for (const id of ids) {
      if (seen.has(id)) continue
      const def = getDualSealAffixById(id) ?? sectRegistry?.findDualSealAffix(id)
      if (def) {
        seen.add(id)
        out.push(def)
      }
    }
  }
  for (const passive of passives) pushIds(passive.conditionalAffixIds)
  if (combatKit) {
    for (const node of combatKit.nodes) {
      if ((nodeLevels[node.nodeId] ?? 0) > 0) pushIds(node.conditionalAffixIds)
    }
  }
  return out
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
    realmId: input.playerSlice.realmId,
    weaponDeltas,
    elementDeltas,
  })
}

export function grantReactionElementQualification(input: {
  readonly playerSlice: PlayerSlice
  readonly progression: ProgressionSlice
  readonly triggerElement: ElementType
}): void {
  input.progression.qualifications = applyQualificationGains({
    profile: input.progression.qualifications,
    realmId: input.playerSlice.realmId,
    elementDeltas: { [input.triggerElement]: 0.25 },
  })
}

export function mergeDualSealOutcomes(
  first: DualSealTriggerOutcome,
  second: DualSealTriggerOutcome,
): DualSealTriggerOutcome {
  const cooldownReduceBySlot: Partial<Record<SkillSlotId, number>> = {
    ...first.cooldownReduceBySlot,
  }
  for (const [slot, sec] of Object.entries(second.cooldownReduceBySlot) as [SkillSlotId, number][]) {
    cooldownReduceBySlot[slot] = (cooldownReduceBySlot[slot] ?? 0) + sec
  }
  return {
    bonusDamage: first.bonusDamage + second.bonusDamage,
    shieldWard: first.shieldWard + second.shieldWard,
    restoreMp: first.restoreMp + second.restoreMp,
    targetMpDrainRatio: Math.min(0.25, first.targetMpDrainRatio + second.targetMpDrainRatio),
    cooldownReduceBySlot,
    healCutFraction: Math.max(first.healCutFraction, second.healCutFraction),
    slowFraction: Math.max(first.slowFraction, second.slowFraction),
    triggeredAffixIds: [...first.triggeredAffixIds, ...second.triggeredAffixIds],
  }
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

export function mergeDualSealIntoM2Output(
  base: M2CombatBonusOutput,
  ds: DualSealTriggerOutcome,
  extraShieldWard = 0,
): M2CombatBonusOutput {
  const cooldownReduceBySlot: Partial<Record<SkillSlotId, number>> = {
    ...(base.cooldownReduceBySlot ?? {}),
  }
  for (const [slot, sec] of Object.entries(ds.cooldownReduceBySlot) as [SkillSlotId, number][]) {
    cooldownReduceBySlot[slot] = (cooldownReduceBySlot[slot] ?? 0) + sec
  }
  const agileReduce =
    base.agileCooldownReduceSec + (ds.cooldownReduceBySlot.agile ?? 0)
  return {
    bonusDamage: base.bonusDamage + ds.bonusDamage,
    healHp: base.healHp,
    restoreMp: base.restoreMp + ds.restoreMp,
    shieldWard: base.shieldWard + ds.shieldWard + extraShieldWard,
    agileCooldownReduceSec: agileReduce,
    cooldownReduceBySlot,
    targetMpDrainRatio: Math.min(0.25, (base.targetMpDrainRatio ?? 0) + ds.targetMpDrainRatio),
    healCutFraction: Math.max(base.healCutFraction ?? 0, ds.healCutFraction),
    slowFraction: Math.max(base.slowFraction ?? 0, ds.slowFraction),
  }
}
