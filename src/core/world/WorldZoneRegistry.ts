// Authoritative registry for production world zones and studio synthetic test zones.
// Enforces fail-closed protection against overwriting or unregistering production zone IDs.

import type {
  WorldZoneDef,
  WorldZoneGroundManifestDef,
  ZonePortalDef,
} from './WorldMapContract'
import type { ZoneId } from '../foundation/ids'
import {
  getDungeonInstanceGroundManifest,
  getDungeonInstanceZoneDef,
} from './dungeonInstanceZones'

export interface SyntheticZoneRegistration {
  readonly zoneId: ZoneId
  readonly zoneDef: WorldZoneDef
  readonly manifestDef: WorldZoneGroundManifestDef
}

const productionZoneIds = new Set<string>()
const registeredSyntheticIds = new Set<string>()
const zoneCatalog = new Map<string, WorldZoneDef>()
const groundManifestCatalog = new Map<string, WorldZoneGroundManifestDef>()

export function registerProductionZone(
  zoneDef: WorldZoneDef,
  manifestDef: WorldZoneGroundManifestDef,
): void {
  if (zoneDef.id !== manifestDef.zoneId) {
    throw new Error(
      `Zone id mismatch: zoneDef='${zoneDef.id}' vs manifestDef='${manifestDef.zoneId}'`,
    )
  }
  productionZoneIds.add(zoneDef.id)
  registeredSyntheticIds.delete(zoneDef.id)
  zoneCatalog.set(zoneDef.id, zoneDef)
  groundManifestCatalog.set(zoneDef.id, manifestDef)
}

export function registerSyntheticZone(registration: SyntheticZoneRegistration): void {
  if (productionZoneIds.has(registration.zoneId)) {
    throw new Error(
      `Refusing to overwrite production zone id '${registration.zoneId}' via synthetic injection`,
    )
  }
  zoneCatalog.set(registration.zoneId, registration.zoneDef)
  groundManifestCatalog.set(registration.zoneId, registration.manifestDef)
  registeredSyntheticIds.add(registration.zoneId)
}

export function unregisterSyntheticZone(zoneId: ZoneId): void {
  if (productionZoneIds.has(zoneId)) {
    throw new Error(
      `Refusing to unregister production zone id '${zoneId}' via synthetic injection`,
    )
  }
  if (!registeredSyntheticIds.has(zoneId)) {
    return
  }
  zoneCatalog.delete(zoneId)
  groundManifestCatalog.delete(zoneId)
  registeredSyntheticIds.delete(zoneId)
}

export function getWorldZone(zoneId: ZoneId): WorldZoneDef | undefined {
  return zoneCatalog.get(zoneId) ?? getDungeonInstanceZoneDef(zoneId)
}

export function getResolvedWorldZone(zoneId: ZoneId): WorldZoneDef | undefined {
  return getWorldZone(zoneId)
}

export function getZoneGroundManifest(zoneId: ZoneId): WorldZoneGroundManifestDef | undefined {
  return groundManifestCatalog.get(zoneId) ?? getDungeonInstanceGroundManifest(zoneId)
}

export function has25dGroundForZone(zone: {
  readonly id?: string
  readonly width: number
  readonly height: number
}): boolean {
  if (!zone.id) {
    return false
  }
  const manifest = getZoneGroundManifest(zone.id)
  if (!manifest || manifest.walkableSurfaces.length === 0) {
    return false
  }
  return manifest.sourceWidth === zone.width && manifest.sourceHeight === zone.height
}

export function getZonePortals(zoneId: ZoneId): readonly ZonePortalDef[] {
  return getWorldZone(zoneId)?.portals ?? []
}

export function listProductionZoneIds(): readonly ZoneId[] {
  return [...productionZoneIds]
}
