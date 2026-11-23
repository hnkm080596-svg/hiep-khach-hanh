// CompiledMapRuntimeBundle v1 contract (R0 ADR-002, SPEC v2.3 section 1.3/10.3).
// Immutable, read-only at runtime; gameplay authority and renderer consume the same
// snapshot. R1 scope: navigation geometry, static blockers, conditional connectivity,
// portal contracts, multi-profile/multi-spawn support, and SHA-256 provenance.

import type { FacingDirection, McsPoint } from '../domain/sceneDocument'
import type { NavFootprint } from '../geometry/kernel'

export type BundleSchemaVersion = '1.0.0-mcs'

/** One projected-plane walkable or blocker polygon with provenance back to source IDs. */
export interface CompiledPrimitive {
  readonly id: string
  readonly points: readonly McsPoint[]
  /** sourcePolygonIds -> compiled primitive (SPEC 10.5 preservation mapping). */
  readonly provenance: string
}

export interface CompiledConditionalCorridor extends CompiledPrimitive {
  readonly unlockFlag: string
}

export interface CompiledWorldGeometry {
  /** Canonical tier definitions kept for renderer tier bias (ADR-004). */
  readonly tiers: readonly { readonly id: string; readonly elevationUnits: number }[]
  readonly projectionScale: number
  readonly tierOffsets: Readonly<Record<string, McsPoint>>
  readonly projectedWalkSurfaces: readonly CompiledPrimitive[]
  readonly projectedObstacles: readonly CompiledPrimitive[]
  readonly connectorCorridors: readonly CompiledPrimitive[]
  readonly conditionalCorridors: readonly CompiledConditionalCorridor[]
  readonly actorProfiles: readonly {
    readonly id: string
    readonly actorFoot: NavFootprint
    readonly plannerFoot: NavFootprint
  }[]
}

export interface CompiledRoute {
  readonly id: string
  readonly actorProfileId: string
  readonly fromProjected: McsPoint
  readonly toProjected: McsPoint
  readonly mustBeReachable: boolean
  readonly worldCondition?: string
  /** Kernel route for the compiled geometry; empty when unreachable (fail-closed). */
  readonly kernelRoute: readonly McsPoint[]
}

export interface CompiledSpawn {
  readonly id: string
  readonly actorProfileId: string
  readonly projected: McsPoint
}

export interface CompiledPortal {
  readonly id: string
  readonly label: string
  readonly centerProjected: McsPoint
  readonly polyProjected: readonly McsPoint[]
  readonly boundsProjected: {
    readonly x: number
    readonly y: number
    readonly width: number
    readonly height: number
  }
  readonly targetSceneId: string
  readonly targetConnectorId: string
  readonly targetSpawnWorld: McsPoint
  readonly targetSpawnProjected: McsPoint
  readonly targetTierId: string
  readonly targetFacing: FacingDirection
  readonly safeFootprintRadius: number
  readonly requiredStoryFlag?: string
  readonly bidirectional: boolean
}

export interface CompiledConditionalState {
  readonly conditionFlag: string
  readonly enabledConnectorIds: readonly string[]
  readonly reachability: ReachabilityReport | null
  readonly routes: readonly CompiledRoute[]
}

export interface CompiledMapRuntimeBundle {
  readonly schemaVersion: BundleSchemaVersion
  readonly sceneId: string
  readonly publishRevision: string
  /** Zone size for the production whitelist path (R0 F-03 guard: must equal projection canvas). */
  readonly zoneWidth: number
  readonly zoneHeight: number
  readonly projectionRef: string
  readonly worldGeometry: CompiledWorldGeometry
  readonly spawns: readonly CompiledSpawn[]
  readonly portals: readonly CompiledPortal[]
  readonly staticBlockers: readonly CompiledPrimitive[]
  readonly requiredRoutes: readonly CompiledRoute[]
  readonly conditionalStates: readonly CompiledConditionalState[]
  readonly sourceHashes: {
    readonly walk: string
    readonly projection: string
    readonly art: string
  }
  /** SHA-256 hex digest of validation + compile report metadata. */
  readonly validationReportHash: string
  readonly compileReport: CompileReport
}

export interface CompileError {
  readonly code: CompileErrorCode
  readonly message: string
  readonly subjectId?: string
}

export type CompileErrorCode =
  | 'invalidPolygon'
  | 'holeNotContained'
  | 'connectorAnchorOutsideRegion'
  | 'connectorTierMismatch'
  | 'unsupportedOneWayConnector'
  | 'thinObstacle'
  | 'dimensionGuard'
  | 'requiredRouteUnreachable'
  | 'reachabilityIsomorphism'
  | 'spawnOutsideWalk'
  | 'portalOutsideWalk'
  | 'portalTargetUnstandable'
  | 'staticBlockerOutsideBounds'
  | 'conditionalStateMismatch'
  | 'unknownActorProfile'
  | 'unknownReference'
  | 'noWalkRegions'

export type CompileWarningCode =
  | 'divergenceBand'
  | 'narrowCorridorL4'
  | 'antiWedgeGapL5'

export interface CompileWarning {
  readonly code: CompileWarningCode
  readonly message: string
  readonly subjectId?: string
}

export interface ReachabilityReport {
  /** Region ids reachable from spawn in the canonical tier graph. */
  readonly canonical: readonly string[]
  /** Region ids reachable from spawn in the compiled projected graph (eroded walkability). */
  readonly compiled: readonly string[]
  readonly isomorphic: boolean
}

export interface CompileReport {
  readonly ok: boolean
  readonly errors: readonly CompileError[]
  readonly warnings: readonly CompileWarning[]
  readonly reachability: ReachabilityReport | null
  readonly walkHash: string
}
