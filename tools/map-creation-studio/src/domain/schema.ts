// JSON Schema validation for SceneDocument, split source files, and compiled bundles
// using Ajv (R0 ADR-002, SPEC section 10.1/16). Also enforces Amendment S-07 art-source
// hash binding on parse so mismatched art drafts fail closed.

import Ajv, { type ErrorObject } from 'ajv'
import {
  SCENE_DOCUMENT_SCHEMA_VERSION,
  sha256Hex,
  stableStringify,
  type SceneDocument,
  type SplitNavigationFile,
  type SplitSceneMetaFile,
} from './sceneDocument'
import type { CompiledMapRuntimeBundle } from '../compiler/bundleTypes'

const ajv = new Ajv({ allErrors: true, strict: false })

const pointSchema = {
  type: 'object',
  required: ['x', 'y'],
  additionalProperties: false,
  properties: {
    x: { type: 'number' },
    y: { type: 'number' },
  },
}

const polygonSchema = {
  type: 'array',
  minItems: 3,
  items: pointSchema,
}

const projectionSchema = {
  type: 'object',
  required: ['projectionId', 'version', 'canvas', 'scale', 'tierOffsets', 'yPositive'],
  additionalProperties: false,
  properties: {
    projectionId: { type: 'string', minLength: 1 },
    version: { type: 'number', minimum: 1 },
    canvas: {
      type: 'object',
      required: ['width', 'height'],
      additionalProperties: false,
      properties: {
        width: { type: 'integer', minimum: 1 },
        height: { type: 'integer', minimum: 1 },
      },
    },
    scale: { type: 'number', exclusiveMinimum: 0 },
    tierOffsets: {
      type: 'object',
      additionalProperties: pointSchema,
    },
    yPositive: { type: 'string', enum: ['down'] },
  },
}

const tierSchema = {
  type: 'object',
  required: ['id', 'elevationUnits'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    elevationUnits: { type: 'number' },
  },
}

const actorProfileSchema = {
  type: 'object',
  required: ['id', 'footRadiusX', 'footRadiusY', 'plannerRadiusX', 'plannerRadiusY'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    footRadiusX: { type: 'number', exclusiveMinimum: 0 },
    footRadiusY: { type: 'number', exclusiveMinimum: 0 },
    plannerRadiusX: { type: 'number', exclusiveMinimum: 0 },
    plannerRadiusY: { type: 'number', exclusiveMinimum: 0 },
  },
}

const walkRegionSchema = {
  type: 'object',
  required: ['id', 'tierId', 'authoringSource', 'outer'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    tierId: { type: 'string', minLength: 1 },
    authoringSource: { type: 'string', enum: ['user-drawn', 'user-accepted-proposal'] },
    outer: polygonSchema,
  },
}

const walkHoleSchema = {
  type: 'object',
  required: ['id', 'regionId', 'poly'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    regionId: { type: 'string', minLength: 1 },
    poly: polygonSchema,
  },
}

const staticBlockerSchema = {
  type: 'object',
  required: ['id', 'tierId', 'label', 'sourceRef', 'poly'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    tierId: { type: 'string', minLength: 1 },
    label: { type: 'string', minLength: 1 },
    sourceRef: { type: 'string', minLength: 1 },
    poly: polygonSchema,
  },
}

const exclusionSchema = {
  type: 'object',
  required: ['id', 'kind', 'priority', 'poly', 'tierId'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    kind: { type: 'string', enum: ['keepClear', 'corridor', 'combatReserve'] },
    priority: { type: 'number' },
    poly: polygonSchema,
    tierId: { type: 'string', minLength: 1 },
  },
}

const connectorSchema = {
  type: 'object',
  required: [
    'id',
    'kind',
    'fromRegionId',
    'toRegionId',
    'tierFrom',
    'tierTo',
    'corridorPoly',
    'entryAnchor',
    'exitAnchor',
    'bidirectional',
  ],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    kind: { type: 'string', enum: ['ramp', 'stair', 'bridge', 'portal'] },
    fromRegionId: { type: 'string', minLength: 1 },
    toRegionId: { type: 'string', minLength: 1 },
    tierFrom: { type: 'string', minLength: 1 },
    tierTo: { type: 'string', minLength: 1 },
    corridorPoly: polygonSchema,
    entryAnchor: pointSchema,
    exitAnchor: pointSchema,
    bidirectional: { type: 'boolean' },
    unlockFlag: { type: 'string', minLength: 1 },
  },
}

const spawnSchema = {
  type: 'object',
  required: ['id', 'tierId', 'point', 'actorProfileId'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    tierId: { type: 'string', minLength: 1 },
    point: pointSchema,
    actorProfileId: { type: 'string', minLength: 1 },
  },
}

const portalSchema = {
  type: 'object',
  required: [
    'id',
    'tierId',
    'poly',
    'label',
    'targetSceneId',
    'targetConnectorId',
    'targetSpawn',
    'targetTierId',
    'targetFacing',
    'safeFootprintRadius',
    'bidirectional',
  ],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    tierId: { type: 'string', minLength: 1 },
    poly: polygonSchema,
    label: { type: 'string' },
    targetSceneId: { type: 'string', minLength: 1 },
    targetConnectorId: { type: 'string', minLength: 1 },
    targetSpawn: pointSchema,
    targetTierId: { type: 'string', minLength: 1 },
    targetFacing: { type: 'string', enum: ['north', 'south', 'east', 'west'] },
    safeFootprintRadius: { type: 'number', exclusiveMinimum: 0 },
    requiredStoryFlag: { type: 'string', minLength: 1 },
    bidirectional: { type: 'boolean' },
  },
}

const requiredRouteSchema = {
  type: 'object',
  required: ['id', 'actorProfileId', 'from', 'to', 'mustBeReachable'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    actorProfileId: { type: 'string', minLength: 1 },
    from: {
      type: 'object',
      required: ['point', 'tierId'],
      additionalProperties: false,
      properties: { point: pointSchema, tierId: { type: 'string', minLength: 1 } },
    },
    to: {
      type: 'object',
      required: ['point', 'tierId'],
      additionalProperties: false,
      properties: { point: pointSchema, tierId: { type: 'string', minLength: 1 } },
    },
    mustBeReachable: { type: 'boolean' },
    worldCondition: { type: 'string', minLength: 1 },
  },
}

const visualBackdropSchema = {
  type: 'object',
  required: ['id', 'label', 'kind', 'artSha256'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    label: { type: 'string' },
    kind: { type: 'string', enum: ['none', 'solid', 'checker', 'fakeRoadOverlay', 'imageDataUrl'] },
    imageDataUrl: { type: 'string' },
    artSha256: { type: 'string', pattern: '^[0-9a-f]{64}$' },
  },
}

const splitSceneMetaSchema = {
  type: 'object',
  required: [
    'schemaVersion',
    'sceneId',
    'projection',
    'tiers',
    'actorProfiles',
    'artSourceHashes',
    'navigationStatus',
    'revision',
  ],
  additionalProperties: false,
  properties: {
    schemaVersion: { type: 'string', const: SCENE_DOCUMENT_SCHEMA_VERSION },
    sceneId: { type: 'string', minLength: 1 },
    projection: projectionSchema,
    tiers: { type: 'array', minItems: 1, items: tierSchema },
    actorProfiles: { type: 'array', minItems: 1, items: actorProfileSchema },
    artSourceHashes: { type: 'object', additionalProperties: { type: 'string' } },
    visualBackdrop: visualBackdropSchema,
    navigationStatus: { type: 'string', enum: ['draft', 'reviewed', 'approved', 'locked'] },
    revision: { type: 'integer', minimum: 1 },
  },
}

const splitNavigationSchema = {
  type: 'object',
  required: [
    'schemaVersion',
    'sceneId',
    'walkRegions',
    'walkHoles',
    'staticBlockers',
    'exclusionZones',
    'connectors',
    'spawns',
    'portals',
    'requiredRoutes',
  ],
  additionalProperties: false,
  properties: {
    schemaVersion: { type: 'string', const: SCENE_DOCUMENT_SCHEMA_VERSION },
    sceneId: { type: 'string', minLength: 1 },
    walkRegions: { type: 'array', items: walkRegionSchema },
    walkHoles: { type: 'array', items: walkHoleSchema },
    staticBlockers: { type: 'array', items: staticBlockerSchema },
    exclusionZones: { type: 'array', items: exclusionSchema },
    connectors: { type: 'array', items: connectorSchema },
    spawns: { type: 'array', items: spawnSchema },
    portals: { type: 'array', items: portalSchema },
    requiredRoutes: { type: 'array', items: requiredRouteSchema },
  },
}

const sceneDocumentSchema = {
  type: 'object',
  required: [
    ...splitSceneMetaSchema.required,
    ...splitNavigationSchema.required.filter((k) => k !== 'schemaVersion' && k !== 'sceneId'),
  ],
  additionalProperties: false,
  properties: {
    ...splitSceneMetaSchema.properties,
    ...splitNavigationSchema.properties,
  },
}

const compiledPrimitiveSchema = {
  type: 'object',
  required: ['id', 'points', 'provenance'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    points: { type: 'array', minItems: 3, items: pointSchema },
    provenance: { type: 'string', minLength: 1 },
  },
}

const compiledConditionalCorridorSchema = {
  type: 'object',
  required: ['id', 'points', 'provenance', 'unlockFlag'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    points: { type: 'array', minItems: 3, items: pointSchema },
    provenance: { type: 'string', minLength: 1 },
    unlockFlag: { type: 'string', minLength: 1 },
  },
}

const navFootprintSchema = {
  type: 'object',
  required: ['radiusX', 'radiusY'],
  additionalProperties: false,
  properties: {
    radiusX: { type: 'number', exclusiveMinimum: 0 },
    radiusY: { type: 'number', exclusiveMinimum: 0 },
  },
}

const reachabilityReportSchema = {
  type: 'object',
  required: ['canonical', 'compiled', 'isomorphic'],
  additionalProperties: false,
  properties: {
    canonical: { type: 'array', items: { type: 'string', minLength: 1 } },
    compiled: { type: 'array', items: { type: 'string', minLength: 1 } },
    isomorphic: { type: 'boolean' },
  },
}

const compiledRouteSchema = {
  type: 'object',
  required: ['id', 'actorProfileId', 'fromProjected', 'toProjected', 'mustBeReachable', 'kernelRoute'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    actorProfileId: { type: 'string', minLength: 1 },
    fromProjected: pointSchema,
    toProjected: pointSchema,
    mustBeReachable: { type: 'boolean' },
    worldCondition: { type: 'string', minLength: 1 },
    kernelRoute: { type: 'array', items: pointSchema },
  },
}

const compiledSpawnSchema = {
  type: 'object',
  required: ['id', 'actorProfileId', 'projected'],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    actorProfileId: { type: 'string', minLength: 1 },
    projected: pointSchema,
  },
}

const compiledPortalSchema = {
  type: 'object',
  required: [
    'id',
    'label',
    'centerProjected',
    'polyProjected',
    'boundsProjected',
    'targetSceneId',
    'targetConnectorId',
    'targetSpawnWorld',
    'targetSpawnProjected',
    'targetTierId',
    'targetFacing',
    'safeFootprintRadius',
    'bidirectional',
  ],
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1 },
    label: { type: 'string' },
    centerProjected: pointSchema,
    polyProjected: { type: 'array', minItems: 3, items: pointSchema },
    boundsProjected: {
      type: 'object',
      required: ['x', 'y', 'width', 'height'],
      additionalProperties: false,
      properties: {
        x: { type: 'number' },
        y: { type: 'number' },
        width: { type: 'number', minimum: 1 },
        height: { type: 'number', minimum: 1 },
      },
    },
    targetSceneId: { type: 'string', minLength: 1 },
    targetConnectorId: { type: 'string', minLength: 1 },
    targetSpawnWorld: pointSchema,
    targetSpawnProjected: pointSchema,
    targetTierId: { type: 'string', minLength: 1 },
    targetFacing: { type: 'string', enum: ['north', 'south', 'east', 'west'] },
    safeFootprintRadius: { type: 'number', exclusiveMinimum: 0 },
    requiredStoryFlag: { type: 'string', minLength: 1 },
    bidirectional: { type: 'boolean' },
  },
}

const compileIssueSchema = {
  type: 'object',
  required: ['code', 'message'],
  additionalProperties: false,
  properties: {
    code: { type: 'string', minLength: 1 },
    message: { type: 'string', minLength: 1 },
    subjectId: { type: 'string' },
  },
}

const bundleSchema = {
  type: 'object',
  required: [
    'schemaVersion',
    'sceneId',
    'publishRevision',
    'zoneWidth',
    'zoneHeight',
    'projectionRef',
    'worldGeometry',
    'spawns',
    'portals',
    'staticBlockers',
    'requiredRoutes',
    'conditionalStates',
    'sourceHashes',
    'validationReportHash',
    'compileReport',
  ],
  additionalProperties: false,
  properties: {
    schemaVersion: { type: 'string', const: '1.0.0-mcs' },
    sceneId: { type: 'string', minLength: 1 },
    publishRevision: { type: 'string', minLength: 1 },
    zoneWidth: { type: 'integer', minimum: 48 },
    zoneHeight: { type: 'integer', minimum: 48 },
    projectionRef: { type: 'string', minLength: 1 },
    worldGeometry: {
      type: 'object',
      required: [
        'tiers',
        'projectionScale',
        'tierOffsets',
        'projectedWalkSurfaces',
        'projectedObstacles',
        'connectorCorridors',
        'conditionalCorridors',
        'actorProfiles',
      ],
      additionalProperties: false,
      properties: {
        tiers: { type: 'array', minItems: 1, items: tierSchema },
        projectionScale: { type: 'number', exclusiveMinimum: 0 },
        tierOffsets: { type: 'object', additionalProperties: pointSchema },
        projectedWalkSurfaces: { type: 'array', minItems: 1, items: compiledPrimitiveSchema },
        projectedObstacles: { type: 'array', items: compiledPrimitiveSchema },
        connectorCorridors: { type: 'array', items: compiledPrimitiveSchema },
        conditionalCorridors: { type: 'array', items: compiledConditionalCorridorSchema },
        actorProfiles: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['id', 'actorFoot', 'plannerFoot'],
            additionalProperties: false,
            properties: {
              id: { type: 'string', minLength: 1 },
              actorFoot: navFootprintSchema,
              plannerFoot: navFootprintSchema,
            },
          },
        },
      },
    },
    spawns: { type: 'array', items: compiledSpawnSchema },
    portals: { type: 'array', items: compiledPortalSchema },
    staticBlockers: { type: 'array', items: compiledPrimitiveSchema },
    requiredRoutes: { type: 'array', items: compiledRouteSchema },
    conditionalStates: {
      type: 'array',
      items: {
        type: 'object',
        required: ['conditionFlag', 'enabledConnectorIds', 'reachability', 'routes'],
        additionalProperties: false,
        properties: {
          conditionFlag: { type: 'string', minLength: 1 },
          enabledConnectorIds: { type: 'array', items: { type: 'string', minLength: 1 } },
          reachability: { oneOf: [{ type: 'null' }, reachabilityReportSchema] },
          routes: { type: 'array', items: compiledRouteSchema },
        },
      },
    },
    sourceHashes: {
      type: 'object',
      required: ['walk', 'projection', 'art'],
      additionalProperties: false,
      properties: {
        walk: { type: 'string', pattern: '^[0-9a-f]{64}$' },
        projection: { type: 'string', pattern: '^[0-9a-f]{64}$' },
        art: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      },
    },
    validationReportHash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
    compileReport: {
      type: 'object',
      required: ['ok', 'errors', 'warnings', 'reachability', 'walkHash'],
      additionalProperties: false,
      properties: {
        ok: { type: 'boolean' },
        errors: { type: 'array', items: compileIssueSchema },
        warnings: { type: 'array', items: compileIssueSchema },
        reachability: { oneOf: [{ type: 'null' }, reachabilityReportSchema] },
        walkHash: { type: 'string', pattern: '^[0-9a-f]{64}$' },
      },
    },
  },
}

const validateDocFn = ajv.compile<SceneDocument>(sceneDocumentSchema)
const validateMetaFn = ajv.compile<SplitSceneMetaFile>(splitSceneMetaSchema)
const validateNavFn = ajv.compile<SplitNavigationFile>(splitNavigationSchema)
const validateBundleFn = ajv.compile<CompiledMapRuntimeBundle>(bundleSchema)

function formatErrors(errors: readonly ErrorObject[] | null | undefined): string[] {
  if (!errors || errors.length === 0) return ['Schema validation failed']
  return errors.map((e) => `${e.instancePath || '/'}: ${e.message ?? 'invalid'}`)
}

function checkArtSourceBinding(doc: SceneDocument): string[] {
  const errors: string[] = []
  if (doc.visualBackdrop) {
    const computedBackdropSha = sha256Hex(
      stableStringify({
        kind: doc.visualBackdrop.kind,
        imageDataUrl: doc.visualBackdrop.imageDataUrl ?? null,
      }),
    )
    if (doc.visualBackdrop.artSha256 !== computedBackdropSha) {
      errors.push(
        `visualBackdrop.artSha256 (${doc.visualBackdrop.artSha256}) does not match backdrop payload digest`,
      )
    }
    if (
      doc.visualBackdrop.kind !== 'none' &&
      !Object.prototype.hasOwnProperty.call(doc.artSourceHashes, 'visualBackdrop')
    ) {
      errors.push(
        `artSourceHashes.visualBackdrop binding required when visualBackdrop.kind='${doc.visualBackdrop.kind}'`,
      )
    }
  }
  if (Object.prototype.hasOwnProperty.call(doc.artSourceHashes, 'visualBackdrop')) {
    const expectedBackdropHash = doc.artSourceHashes.visualBackdrop
    if (!doc.visualBackdrop) {
      errors.push(
        `artSourceHashes.visualBackdrop (${expectedBackdropHash}) is set but visualBackdrop is missing`,
      )
    } else if (expectedBackdropHash !== doc.visualBackdrop.artSha256) {
      errors.push(
        `artSourceHashes.visualBackdrop (${expectedBackdropHash}) does not match visualBackdrop.artSha256 (${doc.visualBackdrop.artSha256})`,
      )
    }
  }
  return errors
}

function findNonFinitePath(value: unknown, prefix = ''): string | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? null : prefix || '/'
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findNonFinitePath(value[i], `${prefix}/${i}`)
      if (hit) return hit
    }
    return null
  }
  if (value !== null && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const hit = findNonFinitePath(v, `${prefix}/${k}`)
      if (hit) return hit
    }
  }
  return null
}

export function validateSceneDocumentSchema(
  raw: unknown,
): { readonly ok: true; readonly value: SceneDocument } | { readonly ok: false; readonly errors: readonly string[] } {
  const nonFinite = findNonFinitePath(raw)
  if (nonFinite) {
    return { ok: false, errors: [`${nonFinite}: number must be finite`] }
  }
  if (!validateDocFn(raw)) {
    return { ok: false, errors: formatErrors(validateDocFn.errors) }
  }
  const bindingErrors = checkArtSourceBinding(raw)
  if (bindingErrors.length > 0) return { ok: false, errors: bindingErrors }
  return { ok: true, value: raw }
}

export function validateSplitSceneMetaSchema(
  raw: unknown,
): { readonly ok: true; readonly value: SplitSceneMetaFile } | { readonly ok: false; readonly errors: readonly string[] } {
  const nonFinite = findNonFinitePath(raw)
  if (nonFinite) {
    return { ok: false, errors: [`${nonFinite}: number must be finite`] }
  }
  if (!validateMetaFn(raw)) {
    return { ok: false, errors: formatErrors(validateMetaFn.errors) }
  }
  return { ok: true, value: raw }
}

export function validateSplitNavigationSchema(
  raw: unknown,
): { readonly ok: true; readonly value: SplitNavigationFile } | { readonly ok: false; readonly errors: readonly string[] } {
  const nonFinite = findNonFinitePath(raw)
  if (nonFinite) {
    return { ok: false, errors: [`${nonFinite}: number must be finite`] }
  }
  if (!validateNavFn(raw)) {
    return { ok: false, errors: formatErrors(validateNavFn.errors) }
  }
  return { ok: true, value: raw }
}

export function validateBundleSchema(
  raw: unknown,
): { readonly ok: true; readonly value: CompiledMapRuntimeBundle } | { readonly ok: false; readonly errors: readonly string[] } {
  const nonFinite = findNonFinitePath(raw)
  if (nonFinite) {
    return { ok: false, errors: [`${nonFinite}: number must be finite`] }
  }
  if (!validateBundleFn(raw)) {
    return { ok: false, errors: formatErrors(validateBundleFn.errors) }
  }
  return { ok: true, value: raw }
}
