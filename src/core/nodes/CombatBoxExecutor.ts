// Generic data-driven Combat Box Executor (zero skillId or sectId branching).
// Scales any CombatHeartMethodDef's 4 skills from technique level, node levels, and equipped passives.

import type { CombatSkillDef } from '../contracts/combat'
import type {
  CombatBoxArchetype,
  CombatBoxExecutorPort,
  CombatHeartMethodDef,
  SharedPassiveDef,
} from '../contracts/progression'
import type { StatModifier } from '../contracts/stats'

export class GenericCombatBoxExecutor implements CombatBoxExecutorPort {
  constructor(readonly archetype: CombatBoxArchetype) {}

  resolveActiveSkills(
    kit: CombatHeartMethodDef,
    nodeLevels: Readonly<Record<string, number>>,
    equippedPassives: readonly SharedPassiveDef[],
    kitLevel = 1,
    extraSkillDamagePercent = 0,
  ): readonly CombatSkillDef[] {
    const levelBonus = Math.max(0, kitLevel - 1) * 0.04
    const passiveBonus = equippedPassives.length * 0.015

    return kit.skills.map((skill) => {
      let slotDamageBonus = 0
      let cooldownDelta = 0
      for (const node of kit.nodes) {
        if (node.kind !== 'direct_enhancement') continue
        const lvl = nodeLevels[node.nodeId] ?? 0
        if (lvl <= 0) continue
        if (!node.skillSlotTarget || node.skillSlotTarget === skill.slotId) {
          slotDamageBonus += (node.skillDamageBonusPercent ?? 0) * lvl
          cooldownDelta += (node.cooldownDeltaSec ?? 0) * lvl
        }
      }
      const scale = Math.max(0.1, 1 + levelBonus + slotDamageBonus + passiveBonus + extraSkillDamagePercent)
      return {
        ...skill,
        powerMultiplier: Number((skill.powerMultiplier * scale).toFixed(4)),
        cooldownSec: Math.max(0, Number((skill.cooldownSec + cooldownDelta).toFixed(3))),
      }
    })
  }

  aggregateNodeStatModifiers(
    kit: CombatHeartMethodDef,
    nodeLevels: Readonly<Record<string, number>>,
  ): readonly StatModifier[] {
    const out: StatModifier[] = []
    for (const node of kit.nodes) {
      if (node.kind !== 'direct_enhancement') continue
      const lvl = nodeLevels[node.nodeId] ?? 0
      if (lvl <= 0) continue
      for (const mod of node.statModifiers) {
        out.push({
          ...mod,
          id: `${kit.id}:${node.nodeId}:${mod.id}`,
          stacks: lvl,
        })
      }
    }
    return out
  }
}

const EXECUTORS_BY_ARCHETYPE: Readonly<Record<CombatBoxArchetype, GenericCombatBoxExecutor>> = {
  unarmed: new GenericCombatBoxExecutor('unarmed'),
  sword: new GenericCombatBoxExecutor('sword'),
  body: new GenericCombatBoxExecutor('body'),
  palm: new GenericCombatBoxExecutor('palm'),
  saber: new GenericCombatBoxExecutor('saber'),
  spear_staff: new GenericCombatBoxExecutor('spear_staff'),
  dual_dagger: new GenericCombatBoxExecutor('dual_dagger'),
  hidden_flute: new GenericCombatBoxExecutor('hidden_flute'),
}

export function getCombatBoxExecutor(archetype: CombatBoxArchetype): GenericCombatBoxExecutor {
  return EXECUTORS_BY_ARCHETYPE[archetype]
}

export function aggregateAllCombatNodeAndPassiveModifiers(input: {
  readonly combatKit: CombatHeartMethodDef
  readonly combatNodeLevels: Readonly<Record<string, number>>
  readonly professionKit?: CombatHeartMethodDef | { readonly id: string; readonly nodes: CombatHeartMethodDef['nodes'] }
  readonly professionNodeLevels?: Readonly<Record<string, number>>
  readonly equippedPassives: readonly SharedPassiveDef[]
}): StatModifier[] {
  const executor = getCombatBoxExecutor(input.combatKit.archetype)
  const mods: StatModifier[] = [
    ...executor.aggregateNodeStatModifiers(input.combatKit, input.combatNodeLevels),
  ]

  if (input.professionKit && input.professionNodeLevels) {
    for (const node of input.professionKit.nodes) {
      if (node.kind !== 'direct_enhancement') continue
      const lvl = input.professionNodeLevels[node.nodeId] ?? 0
      if (lvl <= 0) continue
      for (const mod of node.statModifiers) {
        mods.push({
          ...mod,
          id: `${input.professionKit.id}:${node.nodeId}:${mod.id}`,
          stacks: lvl,
        })
      }
    }
  }

  for (const passive of input.equippedPassives) {
    for (const mod of passive.modifiers) {
      mods.push({
        ...mod,
        id: `equipped_passive:${passive.passiveId}:${mod.id}`,
      })
    }
  }

  return mods
}
