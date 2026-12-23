// Unified V3.3 Skill and Shared Passive lookup port.
// Live skill registry strictly exposes ONLY the 6 Origin basic skills (manual upgrade_basic_skill leveled)
// and Heart Method DAG tree skills - zero loose combatBoxes, NPC skills, or Vo Mon skills.

import {
  buildMergedSharedPassivesMap,
  SHARED_PASSIVES_BY_ID_V3,
  type SharedPassiveModifierDef,
} from '../../data/xinfa/sharedPassivesV3'
import {
  resolveStaticV3MartialSkill,
  STATIC_V3_MARTIAL_SKILLS_BY_ID,
  type V3MartialSkillEntry,
} from '../../data/xinfa/v3MartialSkillsCatalog'
import { XINFA_SCROLLS_BY_ID } from '../../data/xinfa/xinfaCatalogV3'
import type { CombatHeartMethodDef, SharedPassiveDef } from '../contracts/progression'
import {
  isBasicCastSkill,
  type TalentNodeDef,
  type XinfaPersistedState,
  type XinfaScrollDef,
} from './XinfaContracts'

export interface V3SectSkillPassivePort {
  listAllCombatBoxes(): readonly CombatHeartMethodDef[]
  listAllPassives(): readonly SharedPassiveDef[]
}

interface CachedSectRegistryPassives {
  readonly passiveCount: number
  readonly passiveMap: ReadonlyMap<string, SharedPassiveModifierDef>
  readonly passiveList: readonly SharedPassiveModifierDef[]
}

const STATIC_V3_MARTIAL_SKILLS_LIST: readonly V3MartialSkillEntry[] = [
  ...STATIC_V3_MARTIAL_SKILLS_BY_ID.values(),
]
const STATIC_SHARED_PASSIVES_LIST: readonly SharedPassiveModifierDef[] = [
  ...SHARED_PASSIVES_BY_ID_V3.values(),
]
const sectPassiveCache = new WeakMap<V3SectSkillPassivePort, CachedSectRegistryPassives>()

function getCachedSectPassives(sectRegistry: V3SectSkillPassivePort): CachedSectRegistryPassives {
  const passives = sectRegistry.listAllPassives()
  const existing = sectPassiveCache.get(sectRegistry)
  if (existing && existing.passiveCount === passives.length) {
    return existing
  }
  const passiveMap = buildMergedSharedPassivesMap(passives)
  const created: CachedSectRegistryPassives = {
    passiveCount: passives.length,
    passiveMap,
    passiveList: [...passiveMap.values()],
  }
  sectPassiveCache.set(sectRegistry, created)
  return created
}

export function resolveV3MartialSkill(
  skillId: string,
  _sectRegistry?: V3SectSkillPassivePort,
): V3MartialSkillEntry | undefined {
  return resolveStaticV3MartialSkill(skillId)
}

export function listAllV3MartialSkills(
  _sectRegistry?: V3SectSkillPassivePort,
): readonly V3MartialSkillEntry[] {
  return STATIC_V3_MARTIAL_SKILLS_LIST
}

export function buildCombinedSharedPassivesMap(
  sectRegistry?: V3SectSkillPassivePort,
): ReadonlyMap<string, SharedPassiveModifierDef> {
  if (!sectRegistry) return SHARED_PASSIVES_BY_ID_V3
  return getCachedSectPassives(sectRegistry).passiveMap
}

export function listAllV3SharedPassives(
  sectRegistry?: V3SectSkillPassivePort,
): readonly SharedPassiveModifierDef[] {
  if (!sectRegistry) return STATIC_SHARED_PASSIVES_LIST
  return getCachedSectPassives(sectRegistry).passiveList
}

export function findOwnerXinfaScrollForSkill(
  skillId: string,
  catalogById: ReadonlyMap<string, XinfaScrollDef> = XINFA_SCROLLS_BY_ID,
): { readonly scroll: XinfaScrollDef; readonly skillNode: TalentNodeDef } | null {
  for (const scroll of catalogById.values()) {
    for (const node of scroll.nodes) {
      if (node.type === 1 && node.unlocksSkillId === skillId) {
        return { scroll, skillNode: node }
      }
    }
  }
  return null
}

function resolveManualBasicSkillLevel(state: XinfaPersistedState, skillId: string): number {
  const raw = state.basicSkillLevelsById?.[skillId] ?? 1
  return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(1, Math.min(5, Math.floor(raw))) : 1
}

export function buildSkillNodeLevelMap(
  state: XinfaPersistedState | null | undefined,
  catalogById: ReadonlyMap<string, XinfaScrollDef> = XINFA_SCROLLS_BY_ID,
): Record<string, number> {
  const result: Record<string, number> = {}
  if (!state) return result
  for (const [scrollId, graph] of Object.entries(state.scrollGraphsById)) {
    const scroll = catalogById.get(scrollId)
    if (!scroll) continue
    for (const node of scroll.nodes) {
      if (!node.unlocksSkillId) continue
      const rawLv = graph.nodeLevels[node.nodeId]
      const lv = typeof rawLv === 'number' && Number.isFinite(rawLv) ? Math.min(5, Math.max(0, Math.floor(rawLv))) : 0
      if (lv >= 1 && lv > (result[node.unlocksSkillId] ?? 0)) {
        result[node.unlocksSkillId] = lv
      }
    }
  }
  for (const skillId of state.learnedSkillIds) {
    if (isBasicCastSkill(skillId)) {
      result[skillId] = resolveManualBasicSkillLevel(state, skillId)
      continue
    }
    if ((result[skillId] ?? 0) < 1) {
      result[skillId] = 1
    }
  }
  return result
}

export function resolveSkillNodeLevel(
  state: XinfaPersistedState | null | undefined,
  skillId: string,
  catalogById: ReadonlyMap<string, XinfaScrollDef> = XINFA_SCROLLS_BY_ID,
): number {
  if (!state) return 0
  if (isBasicCastSkill(skillId)) {
    if (!state.learnedSkillIds.includes(skillId)) return 0
    return resolveManualBasicSkillLevel(state, skillId)
  }
  let best = 0
  for (const [scrollId, graph] of Object.entries(state.scrollGraphsById)) {
    const scroll = catalogById.get(scrollId)
    if (!scroll) continue
    for (const node of scroll.nodes) {
      if (node.unlocksSkillId !== skillId) continue
      const rawLv = graph.nodeLevels[node.nodeId]
      const lv = typeof rawLv === 'number' && Number.isFinite(rawLv) ? Math.min(5, Math.max(0, Math.floor(rawLv))) : 0
      if (lv > best) best = lv
    }
  }
  if (best >= 1) return best
  return state.learnedSkillIds.includes(skillId) ? 1 : 0
}

function pushUniqueNonEmpty(target: string[], raw: unknown): void {
  if (typeof raw === 'string' && raw.length > 0 && !target.includes(raw)) target.push(raw)
}

function syncAutoEquipSlotsV34(
  state: XinfaPersistedState,
  autoEquipSlots: Readonly<Record<string, unknown>>,
  sectRegistry?: V3SectSkillPassivePort,
  betrayedSectIds?: readonly string[],
): void {
  for (const [slotKey, rawSkillId] of Object.entries(autoEquipSlots)) {
    if (slotKey !== 'slot1' && slotKey !== 'slot3') continue
    if (typeof rawSkillId !== 'string' || rawSkillId.length === 0) continue
    pushUniqueNonEmpty(state.learnedSkillIds, rawSkillId)
    const entry = resolveV3MartialSkill(rawSkillId, sectRegistry)
    const sectBlocked = Boolean(
      entry?.sectExclusiveAffiliation && betrayedSectIds?.includes(entry.sectExclusiveAffiliation),
    )
    if (entry && (entry.slotRole !== slotKey || sectBlocked)) continue
    state.equippedSkillLoadout[slotKey] = rawSkillId
  }
  state.equippedSkillLoadout.slotQ = null
}

export function applyExternalSkillAndPassiveSync(
  state: XinfaPersistedState,
  payload: Readonly<Record<string, unknown>> | undefined,
  sectRegistry?: V3SectSkillPassivePort,
  _activeSectId: string | null = null,
): void {
  const betrayedSectIds = Array.isArray(payload?.betrayedSectIds)
    ? payload.betrayedSectIds.filter((x): x is string => typeof x === 'string')
    : undefined
  const skillIds = Array.isArray(payload?.skillIds) ? payload.skillIds : []
  for (const rawId of skillIds) pushUniqueNonEmpty(state.learnedSkillIds, rawId)
  const passiveIds = Array.isArray(payload?.passiveIds) ? payload.passiveIds : []
  for (const rawId of passiveIds) pushUniqueNonEmpty(state.unlockedPassiveIds, rawId)
  if (betrayedSectIds && betrayedSectIds.length > 0) {
    for (const slotKey of ['slot1', 'slot3'] as const) {
      const cur = state.equippedSkillLoadout[slotKey]
      const entry = cur ? resolveV3MartialSkill(cur, sectRegistry) : undefined
      if (entry?.sectExclusiveAffiliation && betrayedSectIds.includes(entry.sectExclusiveAffiliation)) {
        state.equippedSkillLoadout[slotKey] = null
      }
    }
  }
  if (payload?.autoEquipSlots && typeof payload.autoEquipSlots === 'object') {
    syncAutoEquipSlotsV34(state, payload.autoEquipSlots as Readonly<Record<string, unknown>>, sectRegistry, betrayedSectIds)
  }
}
