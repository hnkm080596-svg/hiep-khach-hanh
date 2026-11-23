// Test/studio-only injection seam (R0 ADR-001, finding F-09).
// Delegates directly to WorldZoneRegistry's isolated synthetic registration API,
// which refuses to overwrite or unregister any registered production zone ID.

export {
  registerSyntheticZone,
  unregisterSyntheticZone,
  type SyntheticZoneRegistration,
} from '@/core/world/WorldZoneRegistry'
