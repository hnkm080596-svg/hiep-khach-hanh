// Branded and canonical identity types for core gameplay domains.

export type CombatEntityId = string & { readonly __brand?: 'CombatEntityId' }
export type BuffInstanceId = string & { readonly __brand?: 'BuffInstanceId' }
export type ZoneId = string
export type PortalId = string
export type SectId = string
export type SkillId = string

export function asCombatEntityId(raw: string): CombatEntityId {
  return raw as CombatEntityId
}

export function asBuffInstanceId(raw: string): BuffInstanceId {
  return raw as BuffInstanceId
}
