// Pure M3 Sect action dispatcher and generic sect-catalog merger (zero sectId branching).

import type {
  CombatHeartMethodDef,
  CultivationHeartMethodDef,
  SharedPassiveDef,
} from '@/core/contracts/progression'
import type { SectActionOutcome } from '@/core/contracts/sect'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'

export type SectPanelAction =
  | { readonly kind: 'open_entry_quests'; readonly sectId: string; readonly branch?: string; readonly starterCombatKitId?: string }
  | {
      readonly kind: 'advance_trial'
      readonly sectId: string
      readonly steps?: number
      readonly branch?: string
    }
  | {
      readonly kind: 'enroll_sect'
      readonly sectId: string
      readonly branch?: string
      readonly starterCombatKitId?: string
    }
  | { readonly kind: 'promote_rank' }
  | { readonly kind: 'leave_lawfully' }
  | { readonly kind: 'betray_sect'; readonly reason?: 'voluntary' | 'expelled' }
  | {
      readonly kind: 'duty'
      readonly dutyId: string
      readonly params?: Record<string, unknown>
    }
  | { readonly kind: 'claim_auto_duty'; readonly dutyKey: string }
  | { readonly kind: 'unlock_v3_scroll'; readonly scrollId: string }
  | { readonly kind: 'unlock_sect_item'; readonly itemId: string }

export function executeSectPanelAction(
  coordinator: SessionCoordinator,
  action: SectPanelAction,
): SectActionOutcome {
  switch (action.kind) {
    case 'open_entry_quests':
      return { ok: true }
    case 'advance_trial':
      return coordinator.advanceSectTrial(action.sectId, action.steps ?? 1, action.branch)
    case 'enroll_sect':
      return coordinator.enrollSect(action.sectId, action.branch, action.starterCombatKitId)
    case 'promote_rank':
      return coordinator.performSectAction({ kind: 'promote_rank' })
    case 'leave_lawfully':
      return coordinator.performSectAction({ kind: 'leave_lawfully' })
    case 'betray_sect':
      return coordinator.performSectAction({ kind: 'betray_sect', reason: action.reason })
    case 'claim_auto_duty':
      return coordinator.performSectAction({ kind: 'claim_auto_duty', dutyKey: action.dutyKey })
    case 'unlock_v3_scroll':
      return coordinator.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_v3_scroll',
        params: { scrollId: action.scrollId },
      })
    case 'unlock_sect_item':
      return coordinator.performSectAction({
        kind: 'duty',
        dutyId: 'unlock_sect_item',
        params: { itemId: action.itemId },
      })
    case 'duty': {
      const baseParams = action.params ?? {}
      const params =
        action.dutyId === 'weekly_chore'
          ? { utcWeekBucket: coordinator.timeAuthority.weekBucket(), ...baseParams }
          : baseParams
      return coordinator.performSectAction({ kind: 'duty', dutyId: action.dutyId, params })
    }
  }
}

function mergeUniqueByKey<T>(
  baseList: readonly T[],
  extraLists: readonly (readonly T[])[],
  getKey: (item: T) => string,
): readonly T[] {
  const map = new Map<string, T>()
  for (const item of baseList) map.set(getKey(item), item)
  for (const list of extraLists) {
    for (const item of list) map.set(getKey(item), item)
  }
  return [...map.values()]
}

export function mergeSectHeartMethodCatalogs(input: {
  readonly baseCultivation: readonly CultivationHeartMethodDef[]
  readonly baseCombat: readonly CombatHeartMethodDef[]
  readonly basePassives: readonly SharedPassiveDef[]
  readonly sectSnapshot: SectUiSnapshot | null
}): {
  readonly cultivationDefs: readonly CultivationHeartMethodDef[]
  readonly combatDefs: readonly CombatHeartMethodDef[]
  readonly passiveDefs: readonly SharedPassiveDef[]
} {
  const sects = input.sectSnapshot?.availableSects ?? []
  const sectCults = sects.map((s) => s.content?.cultivationMethods ?? [])
  const sectCombats = sects.map((s) => s.content?.combatBoxes ?? [])
  const sectPassives = sects.map((s) => s.content?.passives ?? [])

  return {
    cultivationDefs: mergeUniqueByKey(input.baseCultivation, sectCults, (m) => m.id),
    combatDefs: mergeUniqueByKey(input.baseCombat, sectCombats, (b) => b.id),
    passiveDefs: mergeUniqueByKey(input.basePassives, sectPassives, (p) => p.passiveId),
  }
}
