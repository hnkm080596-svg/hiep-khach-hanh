// Zod-validated runtime adapter converting compiled Map Creation Studio (MCS) bundles
// into clean WorldZoneDef / WorldZoneGroundManifestDef geometry with zero tools/ imports.

import { z } from 'zod'
import type { WorldPoint } from '../foundation/spatial25d'
import type {
  WalkablePolygonDef,
  World25dFootprintDef,
  WorldZoneGroundManifestDef,
} from './WorldMapContract'

const mcsPointSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
  })
  .strict()

const mcsPrimitiveSchema = z
  .object({
    id: z.string().min(1),
    points: z.array(mcsPointSchema).min(3),
    provenance: z.string().min(1),
  })
  .passthrough()

const mcsFootprintSchema = z
  .object({
    radiusX: z.number().finite().positive(),
    radiusY: z.number().finite().positive(),
  })
  .strict()

const mcsActorProfileSchema = z
  .object({
    id: z.string().min(1),
    actorFoot: mcsFootprintSchema,
    plannerFoot: mcsFootprintSchema,
  })
  .passthrough()

const mcsSpawnSchema = z
  .object({
    id: z.string().min(1),
    actorProfileId: z.string().min(1),
    projected: mcsPointSchema,
  })
  .passthrough()

const mcsCompiledBundleSubsetSchema = z
  .object({
    schemaVersion: z.literal('1.0.0-mcs'),
    sceneId: z.string().min(1),
    zoneWidth: z.number().int().min(48),
    zoneHeight: z.number().int().min(48),
    worldGeometry: z
      .object({
        projectedWalkSurfaces: z.array(mcsPrimitiveSchema).min(1),
        projectedObstacles: z.array(mcsPrimitiveSchema),
        actorProfiles: z.array(mcsActorProfileSchema).min(1),
      })
      .passthrough(),
    spawns: z.array(mcsSpawnSchema).min(1),
  })
  .passthrough()

export type McsGroundManifestParts = Pick<
  WorldZoneGroundManifestDef,
  | 'slug'
  | 'sourceWidth'
  | 'sourceHeight'
  | 'actorFoot'
  | 'plannerFoot'
  | 'walkableSurfaces'
  | 'walkableObstacles'
>

export interface AdaptedMcsZoneGeometry {
  readonly sceneId: string
  readonly zoneWidth: number
  readonly zoneHeight: number
  readonly safeSpawn: WorldPoint
  readonly groundManifestParts: McsGroundManifestParts
}

function toWalkablePolygonDefs(
  primitives: readonly z.infer<typeof mcsPrimitiveSchema>[],
): readonly WalkablePolygonDef[] {
  return primitives.map((primitive) => ({
    id: primitive.id,
    points: primitive.points.map((pt) => [pt.x, pt.y] as const),
  }))
}

export function adaptMcsCompiledBundle(rawBundle: unknown): AdaptedMcsZoneGeometry {
  const bundle = mcsCompiledBundleSubsetSchema.parse(rawBundle)
  const primarySpawn =
    bundle.spawns.find((spawn) => spawn.id === 'safe_spawn') ?? bundle.spawns[0]!
  const profile =
    bundle.worldGeometry.actorProfiles.find(
      (candidate) => candidate.id === primarySpawn.actorProfileId,
    ) ?? bundle.worldGeometry.actorProfiles[0]!

  const nonBorderObstacles = bundle.worldGeometry.projectedObstacles.filter(
    (obstacle) => obstacle.provenance !== 'borderMargin',
  )

  return {
    sceneId: bundle.sceneId,
    zoneWidth: bundle.zoneWidth,
    zoneHeight: bundle.zoneHeight,
    safeSpawn: {
      x: Math.round(primarySpawn.projected.x),
      y: Math.round(primarySpawn.projected.y),
    },
    groundManifestParts: {
      slug: bundle.sceneId,
      sourceWidth: bundle.zoneWidth,
      sourceHeight: bundle.zoneHeight,
      actorFoot: {
        radiusX: profile.actorFoot.radiusX,
        radiusY: profile.actorFoot.radiusY,
      } satisfies World25dFootprintDef,
      plannerFoot: {
        radiusX: profile.plannerFoot.radiusX,
        radiusY: profile.plannerFoot.radiusY,
      } satisfies World25dFootprintDef,
      walkableSurfaces: toWalkablePolygonDefs(bundle.worldGeometry.projectedWalkSurfaces),
      walkableObstacles: toWalkablePolygonDefs(nonBorderObstacles),
    },
  }
}
