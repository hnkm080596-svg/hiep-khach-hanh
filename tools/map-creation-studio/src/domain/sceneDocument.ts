// SceneDocument - canonical authoring source of truth (SPEC v2.3 section 4, R0 ADR-002/004).
// Tier-true model: everything is authored in the world plane per tier; the compiler
// flattens to a projected single-plane bundle for the runtime (R0 ADR-004).
// Pure data + deterministic helpers: no Vue, Pinia, Phaser imports (R0 ADR-008).

import { sha256Hex } from './sha256'

export { sha256Hex } from './sha256'

export interface McsPoint {
  readonly x: number
  readonly y: number
}

/** Outer ring polygon in some coordinate space (world plane per tier, or projected). */
export type McsPolygon = readonly McsPoint[]

export interface ProjectionBible {
  /** Versioned projection identifier, e.g. 'mcs-ortho-25d-v1'. */
  readonly projectionId: string
  readonly version: number
  /** Projected canvas size = canonical bundle/runtime size (R0 F-03 dimension guard). */
  readonly canvas: { readonly width: number; readonly height: number }
  /** Uniform scale for the world->projected affine (M1 supports scale-only affine). */
  readonly scale: number
  /** Per-tier projected offset applied after the affine: S = A*W + h(tier). */
  readonly tierOffsets: Readonly<Record<string, McsPoint>>
  readonly yPositive: 'down'
}

export interface ElevationTierDef {
  readonly id: string
  /** Authoring elevation in world units (bigger = higher). Display ordering only. */
  readonly elevationUnits: number
}

export interface ActorProfileDef {
  readonly id: string
  readonly footRadiusX: number
  readonly footRadiusY: number
  readonly plannerRadiusX: number
  readonly plannerRadiusY: number
}

export type WalkAuthoringSource = 'user-drawn' | 'user-accepted-proposal'

export interface WalkRegionDef {
  readonly id: string
  readonly tierId: string
  readonly authoringSource: WalkAuthoringSource
  readonly outer: McsPolygon
}

/** Permanent no-walk hole carved out of a walk region (R0 F-01 model: separate entity, stable ID). */
export interface WalkHoleDef {
  readonly id: string
  readonly regionId: string
  readonly poly: McsPolygon
}

/**
 * Static blocker derived from placed obstacles/structures (SPEC 4.2/4.5).
 * Stored independently of user walkRegions and walkHoles so placing/removing
 * blockers never mutates user-authored walk geometry.
 */
export interface StaticBlockerDef {
  readonly id: string
  readonly tierId: string
  readonly label: string
  readonly sourceRef: string
  readonly poly: McsPolygon
}

export type ExclusionKind = 'keepClear' | 'corridor' | 'combatReserve'

export interface ExclusionZoneDef {
  readonly id: string
  readonly kind: ExclusionKind
  readonly priority: number
  readonly poly: McsPolygon
  readonly tierId: string
}

export type ConnectorKind = 'ramp' | 'stair' | 'bridge' | 'portal'

export interface TierConnectorDef {
  readonly id: string
  readonly kind: ConnectorKind
  readonly fromRegionId: string
  readonly toRegionId: string
  readonly tierFrom: string
  readonly tierTo: string
  /** Corridor polygon authored on the tierFrom world plane; projected with tierFrom offset. */
  readonly corridorPoly: McsPolygon
  /** Anchor that must sit inside fromRegion's usable area (tierFrom plane). */
  readonly entryAnchor: McsPoint
  /** Anchor that must sit inside toRegion's usable area (tierTo plane). */
  readonly exitAnchor: McsPoint
  readonly bidirectional: boolean
  /** Optional story flag that opens this connector when true (S-03 conditional connectivity). */
  readonly unlockFlag?: string
}

export interface SpawnPointDef {
  readonly id: string
  readonly tierId: string
  readonly point: McsPoint
  readonly actorProfileId: string
}

export type FacingDirection = 'north' | 'south' | 'east' | 'west'

/** Full transition contract for zone exits and cross-scene portals (SPEC 9.5, R1 #7). */
export interface PortalContractDef {
  readonly id: string
  readonly tierId: string
  readonly poly: McsPolygon
  readonly label: string
  readonly targetSceneId: string
  readonly targetConnectorId: string
  readonly targetSpawn: McsPoint
  readonly targetTierId: string
  readonly targetFacing: FacingDirection
  readonly safeFootprintRadius: number
  readonly requiredStoryFlag?: string
  readonly bidirectional: boolean
}

export interface RequiredRouteDef {
  readonly id: string
  readonly actorProfileId: string
  readonly from: { readonly point: McsPoint; readonly tierId: string }
  readonly to: { readonly point: McsPoint; readonly tierId: string }
  readonly mustBeReachable: boolean
  /** Declared unlock condition for conditionally-reachable routes (R0 F-04 scope note). */
  readonly worldCondition?: string
}

export type VisualBackdropKind = 'none' | 'solid' | 'checker' | 'fakeRoadOverlay' | 'imageDataUrl'

/**
 * Pure presentation backdrop for art-swap invariance tests and R1 visual preview.
 * Excluded from walkHash so swapping art never alters collision or navigation hashes.
 */
export interface VisualBackdropDef {
  readonly id: string
  readonly label: string
  readonly kind: VisualBackdropKind
  readonly imageDataUrl?: string
  readonly artSha256: string
}

/** Draft/Reviewed/Approved/Locked per SPEC 5.2. */
export type GateStatus = 'draft' | 'reviewed' | 'approved' | 'locked'

export const SCENE_DOCUMENT_SCHEMA_VERSION = '2.3.0-mcs1' as const

export interface SceneDocument {
  readonly schemaVersion: typeof SCENE_DOCUMENT_SCHEMA_VERSION
  readonly sceneId: string
  readonly projection: ProjectionBible
  readonly tiers: readonly ElevationTierDef[]
  readonly actorProfiles: readonly ActorProfileDef[]
  readonly walkRegions: readonly WalkRegionDef[]
  readonly walkHoles: readonly WalkHoleDef[]
  readonly staticBlockers: readonly StaticBlockerDef[]
  readonly exclusionZones: readonly ExclusionZoneDef[]
  readonly connectors: readonly TierConnectorDef[]
  readonly spawns: readonly SpawnPointDef[]
  readonly portals: readonly PortalContractDef[]
  readonly requiredRoutes: readonly RequiredRouteDef[]
  /** Amendment S-07: binds draft revisions to art sources. */
  readonly artSourceHashes: Readonly<Record<string, string>>
  readonly visualBackdrop?: VisualBackdropDef
  readonly navigationStatus: GateStatus
  /** Monotonic edit revision; approvals pin this plus domain hashes (R0 ADR-006). */
  readonly revision: number
}

/** Split persistence shape for source/scene.json (SPEC 10.1/16). */
export interface SplitSceneMetaFile {
  readonly schemaVersion: typeof SCENE_DOCUMENT_SCHEMA_VERSION
  readonly sceneId: string
  readonly projection: ProjectionBible
  readonly tiers: readonly ElevationTierDef[]
  readonly actorProfiles: readonly ActorProfileDef[]
  readonly artSourceHashes: Readonly<Record<string, string>>
  readonly visualBackdrop?: VisualBackdropDef
  readonly navigationStatus: GateStatus
  readonly revision: number
}

/** Split persistence shape for source/navigation.json (SPEC 10.1/16). */
export interface SplitNavigationFile {
  readonly schemaVersion: typeof SCENE_DOCUMENT_SCHEMA_VERSION
  readonly sceneId: string
  readonly walkRegions: readonly WalkRegionDef[]
  readonly walkHoles: readonly WalkHoleDef[]
  readonly staticBlockers: readonly StaticBlockerDef[]
  readonly exclusionZones: readonly ExclusionZoneDef[]
  readonly connectors: readonly TierConnectorDef[]
  readonly spawns: readonly SpawnPointDef[]
  readonly portals: readonly PortalContractDef[]
  readonly requiredRoutes: readonly RequiredRouteDef[]
}

export function splitSceneDocument(doc: SceneDocument): {
  readonly sceneMeta: SplitSceneMetaFile
  readonly navigation: SplitNavigationFile
} {
  return {
    sceneMeta: {
      schemaVersion: doc.schemaVersion,
      sceneId: doc.sceneId,
      projection: doc.projection,
      tiers: doc.tiers,
      actorProfiles: doc.actorProfiles,
      artSourceHashes: doc.artSourceHashes,
      ...(doc.visualBackdrop ? { visualBackdrop: doc.visualBackdrop } : {}),
      navigationStatus: doc.navigationStatus,
      revision: doc.revision,
    },
    navigation: {
      schemaVersion: doc.schemaVersion,
      sceneId: doc.sceneId,
      walkRegions: doc.walkRegions,
      walkHoles: doc.walkHoles,
      staticBlockers: doc.staticBlockers,
      exclusionZones: doc.exclusionZones,
      connectors: doc.connectors,
      spawns: doc.spawns,
      portals: doc.portals,
      requiredRoutes: doc.requiredRoutes,
    },
  }
}

export function mergeSceneDocument(
  sceneMeta: SplitSceneMetaFile,
  navigation: SplitNavigationFile,
): SceneDocument {
  if (sceneMeta.sceneId !== navigation.sceneId) {
    throw new Error(
      `Split document sceneId mismatch: scene.json (${sceneMeta.sceneId}) !== navigation.json (${navigation.sceneId})`,
    )
  }
  if (sceneMeta.schemaVersion !== navigation.schemaVersion) {
    throw new Error(
      `Split document schemaVersion mismatch: ${sceneMeta.schemaVersion} !== ${navigation.schemaVersion}`,
    )
  }
  return {
    schemaVersion: sceneMeta.schemaVersion,
    sceneId: sceneMeta.sceneId,
    projection: sceneMeta.projection,
    tiers: sceneMeta.tiers,
    actorProfiles: sceneMeta.actorProfiles,
    walkRegions: navigation.walkRegions,
    walkHoles: navigation.walkHoles,
    staticBlockers: navigation.staticBlockers,
    exclusionZones: navigation.exclusionZones,
    connectors: navigation.connectors,
    spawns: navigation.spawns,
    portals: navigation.portals,
    requiredRoutes: navigation.requiredRoutes,
    artSourceHashes: sceneMeta.artSourceHashes,
    ...(sceneMeta.visualBackdrop ? { visualBackdrop: sceneMeta.visualBackdrop } : {}),
    navigationStatus: sceneMeta.navigationStatus,
    revision: sceneMeta.revision,
  }
}

export function createProjectionBible(canvasWidth: number, canvasHeight: number): ProjectionBible {
  return {
    projectionId: 'mcs-ortho-25d-v1',
    version: 1,
    canvas: { width: canvasWidth, height: canvasHeight },
    scale: 1,
    tierOffsets: { t0: { x: 0, y: 0 } },
    yPositive: 'down',
  }
}

// Editable mirrors: authoring mutates drafts, approvals freeze them back into the
// canonical readonly document. Editor store and test fixtures share these types.
export type EditableProjectionBible = {
  projectionId: string
  version: number
  canvas: { width: number; height: number }
  scale: number
  tierOffsets: Record<string, McsPoint>
  yPositive: 'down'
}

export type EditableVisualBackdropDef = {
  id: string
  label: string
  kind: VisualBackdropKind
  imageDataUrl?: string
  artSha256: string
}

export type EditableSceneDocument = {
  schemaVersion: typeof SCENE_DOCUMENT_SCHEMA_VERSION
  sceneId: string
  projection: EditableProjectionBible
  tiers: { id: string; elevationUnits: number }[]
  actorProfiles: {
    id: string
    footRadiusX: number
    footRadiusY: number
    plannerRadiusX: number
    plannerRadiusY: number
  }[]
  walkRegions: { id: string; tierId: string; authoringSource: WalkAuthoringSource; outer: McsPoint[] }[]
  walkHoles: { id: string; regionId: string; poly: McsPoint[] }[]
  staticBlockers: { id: string; tierId: string; label: string; sourceRef: string; poly: McsPoint[] }[]
  exclusionZones: { id: string; kind: ExclusionKind; priority: number; poly: McsPoint[]; tierId: string }[]
  connectors: {
    id: string
    kind: ConnectorKind
    fromRegionId: string
    toRegionId: string
    tierFrom: string
    tierTo: string
    corridorPoly: McsPoint[]
    entryAnchor: McsPoint
    exitAnchor: McsPoint
    bidirectional: boolean
    unlockFlag?: string
  }[]
  spawns: { id: string; tierId: string; point: McsPoint; actorProfileId: string }[]
  portals: {
    id: string
    tierId: string
    poly: McsPoint[]
    label: string
    targetSceneId: string
    targetConnectorId: string
    targetSpawn: McsPoint
    targetTierId: string
    targetFacing: FacingDirection
    safeFootprintRadius: number
    requiredStoryFlag?: string
    bidirectional: boolean
  }[]
  requiredRoutes: {
    id: string
    actorProfileId: string
    from: { point: McsPoint; tierId: string }
    to: { point: McsPoint; tierId: string }
    mustBeReachable: boolean
    worldCondition?: string
  }[]
  artSourceHashes: Record<string, string>
  visualBackdrop?: EditableVisualBackdropDef
  navigationStatus: GateStatus
  revision: number
}

/** Deep-clones a document into its editable form (structured clone, no shared refs). */
export function toEditableSceneDocument(doc: SceneDocument): EditableSceneDocument {
  return structuredClone(doc) as EditableSceneDocument
}

/** Freezes an edited draft back into the canonical readonly document shape. */
export function freezeEditableSceneDocument(doc: EditableSceneDocument): SceneDocument {
  return structuredClone(doc) as SceneDocument
}

export function createVisualBackdrop(
  kind: VisualBackdropKind,
  label: string,
  imageDataUrl?: string,
): VisualBackdropDef {
  const payload = stableStringify({ kind, imageDataUrl: imageDataUrl ?? null })
  return {
    id: `backdrop_${kind}`,
    label,
    kind,
    ...(imageDataUrl ? { imageDataUrl } : {}),
    artSha256: sha256Hex(payload),
  }
}

export function createEmptySceneDocument(
  sceneId: string,
  canvasWidth = 1024,
  canvasHeight = 768,
): SceneDocument {
  return {
    schemaVersion: SCENE_DOCUMENT_SCHEMA_VERSION,
    sceneId,
    projection: createProjectionBible(canvasWidth, canvasHeight),
    tiers: [{ id: 't0', elevationUnits: 0 }],
    actorProfiles: [
      { id: 'human', footRadiusX: 10, footRadiusY: 5, plannerRadiusX: 15, plannerRadiusY: 9 },
    ],
    walkRegions: [],
    walkHoles: [],
    staticBlockers: [],
    exclusionZones: [],
    connectors: [],
    spawns: [],
    portals: [],
    requiredRoutes: [],
    artSourceHashes: {},
    visualBackdrop: createVisualBackdrop('none', 'No visual backdrop'),
    navigationStatus: 'draft',
    revision: 1,
  }
}

/** Canonical JSON stringify (sorted object keys) so hashes are stable across reloads. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`
}

/** Deterministic SHA-256 hex digest of any canonical JSON value. */
export function hashJson(value: unknown): string {
  return sha256Hex(stableStringify(value))
}

/** Per-domain SHA-256 hashes for precise invalidation (SPEC 4.5). */
export interface DomainHashes {
  readonly projection: string
  readonly walk: string
  readonly art: string
  readonly ground: string
  readonly massing: string
  readonly brief: string
}

export function computeDomainHashes(doc: SceneDocument): DomainHashes {
  const walkPayload = stableStringify({
    regions: doc.walkRegions,
    holes: doc.walkHoles,
    staticBlockers: doc.staticBlockers,
    exclusions: doc.exclusionZones,
    connectors: doc.connectors,
    spawns: doc.spawns,
    portals: doc.portals,
    routes: doc.requiredRoutes,
    profiles: doc.actorProfiles,
    tiers: doc.tiers,
  })
  const artPayload = stableStringify({
    artSourceHashes: doc.artSourceHashes,
    visualBackdrop: doc.visualBackdrop ?? null,
  })
  return {
    projection: sha256Hex(stableStringify(doc.projection)),
    walk: sha256Hex(walkPayload),
    art: sha256Hex(artPayload),
    // M2 stages; empty domains hash deterministically with SHA-256.
    ground: sha256Hex('mcs:ground:unset'),
    massing: sha256Hex('mcs:massing:unset'),
    brief: sha256Hex('mcs:brief:unset'),
  }
}
