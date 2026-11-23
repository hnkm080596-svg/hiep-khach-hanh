// Static M1 Thanh Phong Thon zone manifest (84x64m -> 3864x1825px) derived from compiled WS 3D bundle.

import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import type {
  WorldZoneDef,
  WorldZoneGroundManifestDef,
  ZonePortalDef,
} from '@/core/world/WorldMapContract'
import thanhPhongThonBundle from './thanh_phong_thon.bundle.json'

export const STARTER_ZONE_ID = 'zone_starter_courtyard'

const adaptedStarterBundle = adaptMcsCompiledBundle(thanhPhongThonBundle)

export const STARTER_TO_GIA_HUNG_PORTAL: ZonePortalDef = {
  id: 'portal_thanh_phong_to_gia_hung',
  zoneId: STARTER_ZONE_ID,
  x: 1932,
  y: 1717,
  radius: 96,
  label: 'portals.thanh_phong_to_gia_hung',
  targetZoneId: 'town_gia_hung',
  targetSpawn: { x: 469, y: 1098 },
  arrowDirection: 'south',
  portalVisualStyle: 'pathway',
}

export const STARTER_ZONE_DEF: WorldZoneDef = {
  id: STARTER_ZONE_ID,
  name: 'Thanh Phong Thon',
  subtitle: 'Hau Thien Khoi Diem',
  description: 'Three-tier Jiangnan brook village with upper martial terrace, stone stairs, bridges, and east bandit trail.',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 0, y: 0 },
  width: adaptedStarterBundle.zoneWidth,
  height: adaptedStarterBundle.zoneHeight,
  safeSpawn: adaptedStarterBundle.safeSpawn,
  defaultUnlocked: true,
  regionCategory: 'town',
  colliders: [],
  portals: [STARTER_TO_GIA_HUNG_PORTAL],
  relayStations: [
    {
      id: 'relay_thanh_phong_nam_mon',
      label: 'relay.stations.thanh_phong_nam_mon',
      position: { x: 2125, y: 1534 },
    },
  ],
}

export const STARTER_ZONE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: STARTER_ZONE_ID,
  ...adaptedStarterBundle.groundManifestParts,
  terrainBaseUrl: '',
  terrainChunks: [],
}
