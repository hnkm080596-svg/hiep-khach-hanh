// Pure helper module keeping WorldCombatM2Bridge concise (< 400 LOC):
// resolves active Tier 4 Dual-Seal affixes, Tier 1 attack qualifications, and kill mastery gains.

import { getDualSealAffixById } from '../../data/heart-methods/dualSealAffixCatalog'
import { COMBAT_HEART_METHODS, getCombatHeartMethodById } from '../../data/heart-methods/heartMethodsCatalog'
import type { ElementOrPhysical } from '../contracts/combat'
import type { DualSealAffixDef } from '../contracts/dualSealAffix'
import type { CombatHeartMethodDef, ProgressionSlice, SharedPassiveDef } from '../contracts/progression'
import { resolveQualificationProfile } from '../contracts/qualifications'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { DualSealTriggerOutcome } from '../nodes/DualSealAffixRunner'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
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
}

export function collectActiveDualSealAffixes(
  combatKit: CombatHeartMethodDef | undefined,
  nodeLevels: Readonly<Record<string, number>>,
  passives: readonly SharedPassiveDef[],
): DualSealAffixDef[] {
  const seen = new Set<string>()
  const out: DualSealAffixDef[] = []
  const pushIds = (ids?: readonly string[]) => {
    if (!ids) return
    for (const id of ids) {
      if (seen.has(id)) continue
      const def = getDualSealAffixById(id)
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
}): { readonly weaponQualification: number; readonly elementQualification: number } {
  const kit =
    (input.equippedCombatKitId
      ? getCombatHeartMethodById(input.equippedCombatKitId) ??
        input.sectRegistry?.findCombatBox(input.equippedCombatKitId)
      : undefined) ?? COMBAT_HEART_METHODS[0]
  const quals = resolveQualificationProfile(input.progression.qualifications)
  const weaponKey = kit
    ? resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification)
    : 'fist'
  const elementQualification =
    input.skillElement === 'physical' ? 0 : quals.elements[input.skillElement]
  return { weaponQualification: quals.weapons[weaponKey], elementQualification }
}

export function grantKillWeaponQualification(input: {
  readonly equippedCombatKitId?: string
  readonly sectRegistry?: MartialSectRegistry
  readonly playerSlice: PlayerSlice
  readonly progression: ProgressionSlice
}): void {
  if (!input.equippedCombatKitId) return
  const kit =
    getCombatHeartMethodById(input.equippedCombatKitId) ??
    input.sectRegistry?.findCombatBox(input.equippedCombatKitId)
  if (!kit) return
  const weaponKey = resolveArchetypeWeaponQualification(kit.archetype, kit.weaponQualification)
  input.progression.qualifications = applyQualificationGains({
    profile: input.progression.qualifications,
    realmId: input.playerSlice.realmId,
    weaponDeltas: { [weaponKey]: 0.5 },
  })
}

export function mergeDualSealIntoM2Output(
  base: M2CombatBonusOutput,
  ds: DualSealTriggerOutcome,
  extraShieldWard = 0,
): M2CombatBonusOutput {
  return {
    bonusDamage: base.bonusDamage + ds.bonusDamage,
    healHp: base.healHp,
    restoreMp: base.restoreMp + ds.restoreMp,
    shieldWard: base.shieldWard + ds.shieldWard + extraShieldWard,
    agileCooldownReduceSec: base.agileCooldownReduceSec + (ds.cooldownReduceBySlot.agile ?? 0),
  }
}
