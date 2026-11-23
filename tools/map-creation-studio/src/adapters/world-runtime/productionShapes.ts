// Compiled bundle -> production data shapes (R0 ADR-001: generated catalog entry path).
// Builds the exact object shapes the production lookups expect so the REAL runtime
// functions can execute against compiled studio geometry.

import type {
  WalkablePolygonDef,
  World25dFootprintDef,
  WorldZoneDef,
  WorldZoneGroundManifestDef,
  ZonePortalDef,
} from '@/core/world/WorldMapContract'
import type { CompiledMapRuntimeBundle } from '../../compiler/bundleTypes'
import { resolvePortalTargetSpawnProjected } from '../../compiler/compile'
import type { McsPoint } from '../../domain/sceneDocument'

function toTuplePoints(points: readonly McsPoint[]): readonly (readonly [number, number])[] {
  return points.map((p) => [p.x, p.y] as const)
}

function toWalkablePolygonDefs(
  primitives: CompiledMapRuntimeBundle['worldGeometry']['projectedWalkSurfaces'],
): readonly WalkablePolygonDef[] {
  return primitives.map((primitive) => ({
    id: primitive.id,
    points: toTuplePoints(primitive.points),
  }))
}

export interface ProductionShapes {
  readonly zoneDef: WorldZoneDef
  readonly manifestDef: WorldZoneGroundManifestDef
}

export function buildProductionShapes(
  bundle: CompiledMapRuntimeBundle,
  bundlesBySceneId?: ReadonlyMap<string, CompiledMapRuntimeBundle>,
): ProductionShapes {
  const spawnProfileId = bundle.spawns[0]?.actorProfileId
  const profile =
    (spawnProfileId
      ? bundle.worldGeometry.actorProfiles.find((p) => p.id === spawnProfileId)
      : undefined) ?? bundle.worldGeometry.actorProfiles[0]
  if (!profile) throw new Error('Bundle has no actor profile')

  // Holes + static blockers go to walkableObstacles; border margin is enforced by the
  // production runtime's own border rule, so only non-border primitives are exported.
  const obstacles = bundle.worldGeometry.projectedObstacles.filter(
    (primitive) => primitive.provenance !== 'borderMargin',
  )

  const zoneId = bundle.sceneId
  const manifestDef: WorldZoneGroundManifestDef = {
    zoneId,
    slug: bundle.sceneId,
    sourceWidth: bundle.zoneWidth,
    sourceHeight: bundle.zoneHeight,
    terrainBaseUrl: `/assets/mcs-studio/${bundle.sceneId}`,
    terrainChunks: [],
    actorFoot: {
      radiusX: profile.actorFoot.radiusX,
      radiusY: profile.actorFoot.radiusY,
    } satisfies World25dFootprintDef,
    plannerFoot: {
      radiusX: profile.plannerFoot.radiusX,
      radiusY: profile.plannerFoot.radiusY,
    } satisfies World25dFootprintDef,
    walkableSurfaces: toWalkablePolygonDefs(bundle.worldGeometry.projectedWalkSurfaces),
    walkableObstacles: toWalkablePolygonDefs(obstacles),
  }

  const portals: ZonePortalDef[] = bundle.portals.map((portal) => {
    const targetBundle = bundlesBySceneId?.get(portal.targetSceneId)
    const targetProjected = targetBundle
      ? resolvePortalTargetSpawnProjected(portal, targetBundle)
      : portal.targetSpawnProjected
    return {
      id: portal.id,
      zoneId,
      x: Math.round(portal.centerProjected.x),
      y: Math.round(portal.centerProjected.y),
      radius: Math.max(
        20,
        Math.round(Math.max(portal.boundsProjected.width, portal.boundsProjected.height) / 2),
      ),
      label: portal.label,
      targetZoneId: portal.targetSceneId,
      targetSpawn: {
        x: Math.round(targetProjected.x),
        y: Math.round(targetProjected.y),
      },
      arrowDirection: portal.targetFacing,
      ...(portal.requiredStoryFlag ? { requiredStoryFlag: portal.requiredStoryFlag } : {}),
    }
  })

  const spawn = bundle.spawns[0]
  const zoneDef: WorldZoneDef = {
    id: zoneId,
    name: bundle.sceneId,
    subtitle: 'MCS synthetic zone',
    description: 'Map Creation Studio compiled synthetic zone (not production content).',
    isSafeZone: true,
    zoneTierIndex: 0,
    mapCoordinates: { x: 0, y: 0 },
    width: bundle.zoneWidth,
    height: bundle.zoneHeight,
    safeSpawn: spawn ? { ...spawn.projected } : { x: 48, y: 48 },
    defaultUnlocked: true,
    colliders: [],
    portals,
    relayStations: [],
  }

  return { zoneDef, manifestDef }
}
