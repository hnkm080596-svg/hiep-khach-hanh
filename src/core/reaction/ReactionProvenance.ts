// Elemental seal provenance tracking and anti-self-detonate visibility rules.

import type { CombatEntityId } from '../foundation/ids'

export type SealSourceKind =
  | 'skill'
  | 'passive'
  | 'field'
  | 'formation'
  | 'artifact'
  | 'enemy'

export type CrossSourcePermission = 'same_owner_only' | 'party_shared' | 'global'
export type ReactionAttributionPolicy = 'trigger_owner' | 'seal_owner'
export type ReactionStatSnapshotPolicy = 'dynamic_on_trigger' | 'snapshot_on_apply'

export interface ElementalSealProvenance {
  readonly statusOwnerId: string
  readonly directSourceId: string
  readonly sourceKind: SealSourceKind
  readonly crossSourcePermission: CrossSourcePermission
  readonly attributionPolicy: ReactionAttributionPolicy
  readonly statSnapshotPolicy: ReactionStatSnapshotPolicy
  readonly tiePriority: number
  readonly residualLockedHitGroupId?: string
}

export function createDefaultSealProvenance(
  statusOwnerId: CombatEntityId,
  directSourceId = 'default_source',
  overrides: Partial<ElementalSealProvenance> = {},
): ElementalSealProvenance {
  return {
    statusOwnerId,
    directSourceId,
    sourceKind: 'skill',
    crossSourcePermission: 'same_owner_only',
    attributionPolicy: 'trigger_owner',
    statSnapshotPolicy: 'dynamic_on_trigger',
    tiePriority: 0,
    ...overrides,
  }
}

// Checks whether a trigger in `hitGroupId` by `triggerOwnerId` can consume a seal.
// Enforces `residualLockedHitGroupId` so residual seals never self-detonate inside the same hitGroupId.
export function isSealVisibleToTrigger(
  provenance: ElementalSealProvenance | undefined,
  triggerOwnerId: string,
  hitGroupId?: string,
  areAllies?: (a: string, b: string) => boolean,
): boolean {
  if (provenance === undefined) {
    return true
  }
  if (
    hitGroupId !== undefined &&
    provenance.residualLockedHitGroupId !== undefined &&
    provenance.residualLockedHitGroupId === hitGroupId
  ) {
    return false
  }
  if (provenance.crossSourcePermission === 'global') {
    return true
  }
  if (provenance.crossSourcePermission === 'party_shared') {
    if (provenance.statusOwnerId === triggerOwnerId) {
      return true
    }
    return areAllies ? areAllies(provenance.statusOwnerId, triggerOwnerId) : true
  }
  return provenance.statusOwnerId === triggerOwnerId
}
