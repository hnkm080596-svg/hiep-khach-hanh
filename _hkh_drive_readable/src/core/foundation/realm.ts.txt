// Canonical English realm IDs for clean Greenfield Save v1.

export const REALM_IDS = [
  'postnatal',
  'innate',
  'grandmaster',
  'great_grandmaster',
  'martial_sovereign',
  'martial_monarch',
] as const

export type RealmId = (typeof REALM_IDS)[number]

export const LIVE_REALM_IDS = [
  'postnatal',
  'innate',
  'grandmaster',
  'great_grandmaster',
] as const satisfies readonly RealmId[]

export function isRealmId(value: string): value is RealmId {
  return (REALM_IDS as readonly string[]).includes(value)
}

// Returns 0-based realm tier index used for exponential K_zone (10^tier) scaling.
export function getRealmTierIndex(realmId: RealmId): number {
  const index = REALM_IDS.indexOf(realmId)
  return index >= 0 ? index : 0
}
