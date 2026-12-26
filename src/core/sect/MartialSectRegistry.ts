// Authoritative registry for Martial Sect modules (defaults cleanly to sectless null)
// and generic index of sect-contributed Cultivation, Combat, and Shared Passive definitions.

import type { DualSealAffixDef } from '../contracts/dualSealAffix'
import type {
  CombatHeartMethodDef,
  CultivationHeartMethodDef,
  SharedPassiveDef,
} from '../contracts/progression'
import type { SectId } from '../foundation/ids'
import type { MartialSectId, MartialSectModule } from './MartialSectKit'
import type { SectQuestDef } from './SectQuestContracts'

export class MartialSectRegistry {
  private readonly modules = new Map<SectId, MartialSectModule>()
  private readonly cultivationById = new Map<string, CultivationHeartMethodDef>()
  private readonly combatBoxById = new Map<string, CombatHeartMethodDef>()
  private readonly passiveById = new Map<string, SharedPassiveDef>()
  private readonly dualSealAffixById = new Map<string, DualSealAffixDef>()
  private readonly sectQuestById = new Map<string, SectQuestDef>()
  private readonly sectQuestsBySectId = new Map<SectId, readonly SectQuestDef[]>()

  register<TPersisted>(module: MartialSectModule<TPersisted>): void {
    const id = module.identity.sectId
    if (this.modules.has(id)) {
      throw new Error(`Duplicate MartialSectModule registration for '${id}'`)
    }
    this.modules.set(id, module as unknown as MartialSectModule)
    if (module.content) {
      for (const m of module.content.cultivationMethods) this.cultivationById.set(m.id, m)
      for (const b of module.content.combatBoxes) this.combatBoxById.set(b.id, b)
      for (const p of module.content.passives) this.passiveById.set(p.passiveId, p)
      for (const a of module.content.dualSealAffixes ?? []) this.dualSealAffixById.set(a.affixId, a)
    }
    if (module.sectQuests?.length) {
      this.sectQuestsBySectId.set(id, [...module.sectQuests])
      for (const q of module.sectQuests) this.sectQuestById.set(q.questId, q)
    }
  }

  get(sectId: MartialSectId): MartialSectModule | undefined {
    if (sectId === null) {
      return undefined
    }
    return this.modules.get(sectId)
  }

  listRegisteredIds(): readonly SectId[] {
    return [...this.modules.keys()]
  }

  findCultivationMethod(id: string): CultivationHeartMethodDef | undefined {
    return this.cultivationById.get(id)
  }

  findCombatBox(id: string): CombatHeartMethodDef | undefined {
    return this.combatBoxById.get(id)
  }

  findPassive(id: string): SharedPassiveDef | undefined {
    return this.passiveById.get(id)
  }

  findDualSealAffix(id: string): DualSealAffixDef | undefined {
    return this.dualSealAffixById.get(id)
  }

  listDualSealAffixes(): readonly DualSealAffixDef[] {
    return [...this.dualSealAffixById.values()]
  }

  listExclusiveHeartMethodIds(sectId: SectId): readonly string[] {
    const mod = this.modules.get(sectId)
    if (!mod) return []
    const ids = new Set<string>([
      ...mod.heartMethods.cultivationHeartMethodIds,
      ...mod.heartMethods.combatHeartMethodIds,
    ])
    if (mod.content) {
      for (const m of mod.content.cultivationMethods) if (m.sectExclusive) ids.add(m.id)
      for (const b of mod.content.combatBoxes) if (b.sectExclusive) ids.add(b.id)
    }
    return [...ids]
  }

  listExclusivePassiveIds(sectId: SectId): readonly string[] {
    const mod = this.modules.get(sectId)
    if (!mod?.content) return []
    return mod.content.passives.filter((p) => p.sectExclusive).map((p) => p.passiveId)
  }

  listAllCombatBoxes(): readonly CombatHeartMethodDef[] {
    return [...this.combatBoxById.values()]
  }

  listAllPassives(): readonly SharedPassiveDef[] {
    return [...this.passiveById.values()]
  }

  findSectQuest(questId: string): SectQuestDef | undefined {
    return this.sectQuestById.get(questId)
  }

  listSectQuests(sectId?: SectId): readonly SectQuestDef[] {
    if (sectId !== undefined) return this.sectQuestsBySectId.get(sectId) ?? []
    return [...this.sectQuestById.values()]
  }
}

export function createDefaultMartialSectId(): MartialSectId {
  return null
}
