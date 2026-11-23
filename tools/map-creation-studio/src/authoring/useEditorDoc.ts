// Authoring store (Pinia) - single owner of the editable SceneDocument draft,
// edit history, lock/change-request guards, persistence sync, and compile lifecycle
// (R0 ADR-002/005/006, SPEC section 5.4).

import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import {
  computeDomainHashes,
  createEmptySceneDocument,
  createVisualBackdrop,
  freezeEditableSceneDocument,
  sha256Hex,
  toEditableSceneDocument,
  type ConnectorKind,
  type DomainHashes,
  type EditableSceneDocument,
  type FacingDirection,
  type McsPoint,
  type SceneDocument,
  type VisualBackdropKind,
} from '../domain/sceneDocument'
import { validateSceneDocumentSchema } from '../domain/schema'
import { validatePolygon } from '../geometry/polygonRules'
import { pointInPolygon, polygonCentroid, polygonContainedIn, polygonsIntersectOrTouch } from '../geometry/primitives'
import { type NavKernel } from '../geometry/kernel'
import { compileScene, createBundleNavKernel } from '../compiler/compile'
import type { CompiledMapRuntimeBundle, CompileReport } from '../compiler/bundleTypes'
import { projectPoint, projectPolygon, unprojectPoint } from '../projection/projection'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
} from '../../fixtures/syntheticSpike'

export type EditorTool =
  | 'select'
  | 'drawWalk'
  | 'drawHole'
  | 'drawBlocker'
  | 'drawExclusion'
  | 'drawConnector'
  | 'placeSpawn'
  | 'placePortal'
  | 'pathTest'

export type PolygonEntityKind = 'region' | 'hole' | 'blocker' | 'connector' | 'exclusion' | 'portal'

export interface VertexTarget {
  readonly kind: PolygonEntityKind
  readonly id: string
  readonly index: number
}

export interface ValidationIssue {
  readonly subject: string
  readonly message: string
}

export interface PathTestResult {
  readonly ok: boolean
  readonly reason: string
  readonly route: readonly McsPoint[]
}

export interface LocalLedgerRecord {
  readonly id: string
  readonly action: 'FREEZE_NAVIGATION' | 'CHANGE_REQUEST'
  readonly revision: number
  readonly walkHash: string
  readonly reason: string
  readonly recordedAt: string
}

export interface ProjectSummaryDto {
  readonly sceneId: string
  readonly revision: number
  readonly navigationStatus: SceneDocument['navigationStatus']
  readonly walkHash: string
}

export interface ConnectorPatch {
  readonly kind?: ConnectorKind
  readonly fromRegionId?: string
  readonly toRegionId?: string
  readonly tierFrom?: string
  readonly tierTo?: string
  readonly bidirectional?: boolean
  readonly unlockFlag?: string
}

export interface PortalPatch {
  readonly label?: string
  readonly targetSceneId?: string
  readonly targetConnectorId?: string
  readonly targetSpawnX?: number
  readonly targetSpawnY?: number
  readonly targetTierId?: string
  readonly targetFacing?: FacingDirection
  readonly safeFootprintRadius?: number
  readonly requiredStoryFlag?: string
  readonly bidirectional?: boolean
}

const HISTORY_LIMIT = 100

/**
 * Recursively copies an object/array graph through property reads (preserving Vue
 * reactive dependency tracking in computed callers) into plain unproxied objects so
 * structuredClone works reliably.
 */
function deepToRaw<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((entry) => deepToRaw(entry)) as unknown as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value)) {
      out[key] = deepToRaw((value as Record<string, unknown>)[key])
    }
    return out as T
  }
  return value
}

function nextSequentialId(prefix: string, items: readonly { readonly id: string }[]): string {
  let maxNum = 0
  const pattern = new RegExp(`^${prefix}_(\\d+)$`)
  for (const item of items) {
    const match = pattern.exec(item.id)
    if (match) maxNum = Math.max(maxNum, Number(match[1]))
  }
  return `${prefix}_${maxNum + 1}`
}

export const useEditorDoc = defineStore('mcsEditorDoc', () => {
  // --- State -----------------------------------------------------------------
  const doc = ref<EditableSceneDocument>(toEditableSceneDocument(createSyntheticSpikeDocument()))
  const activeTierId = ref(doc.value.tiers[0]?.id ?? 't0')
  const activeProfileId = ref(doc.value.actorProfiles[0]?.id ?? 'human')
  const activeConditionFlag = ref<string | null>(null)
  const tool = ref<EditorTool>('select')
  const draftPolygon = ref<McsPoint[]>([])
  const selectedRegionId = ref<string | null>(null)
  const selectedConnectorId = ref<string | null>(null)
  const selectedPortalId = ref<string | null>(null)
  const pathTest = shallowRef<PathTestResult | null>(null)
  const compileState = shallowRef<{
    report: CompileReport
    bundle: CompiledMapRuntimeBundle | null
    stale: boolean
  } | null>(null)
  const lastNotice = ref<{ kind: 'error' | 'info' | 'ok'; text: string } | null>(null)
  const localLedger = shallowRef<LocalLedgerRecord[]>([])
  const savedProjects = shallowRef<ProjectSummaryDto[]>([])
  const persistedOnDisk = ref(false)
  const lastSavedWalkHash = ref<string | null>(null)
  const lastSavedProjectionHash = ref<string | null>(null)
  let docEpoch = 0
  let loadRequestSeq = 0
  const overlays = reactive({
    walk: true,
    holes: true,
    blockers: true,
    exclusions: false,
    connectors: true,
    effective: false,
    grid: true,
    snapGrid: false,
  })

  // --- History (frozen snapshots, max 100) -----------------------------------
  const past = shallowRef<SceneDocument[]>([])
  const future = shallowRef<SceneDocument[]>([])

  const isLocked = computed(() => doc.value.navigationStatus === 'locked')

  function setNotice(kind: 'error' | 'info' | 'ok', text: string): void {
    lastNotice.value = { kind, text }
  }

  function guardUnlocked(actionName: string): boolean {
    if (gateTransitionInFlight.value) {
      setNotice('error', `Gate transition in progress - cannot ${actionName}`)
      return false
    }
    if (!isLocked.value) return true
    setNotice('error', `Navigation is locked (G2) - use Change Request before ${actionName}`)
    return false
  }

  function reconcileSelections(): void {
    if (selectedRegionId.value && !doc.value.walkRegions.some((r) => r.id === selectedRegionId.value)) {
      selectedRegionId.value = null
    }
    if (selectedConnectorId.value && !doc.value.connectors.some((c) => c.id === selectedConnectorId.value)) {
      selectedConnectorId.value = null
    }
    if (selectedPortalId.value && !doc.value.portals.some((p) => p.id === selectedPortalId.value)) {
      selectedPortalId.value = null
    }
  }

  function snapshot(): void {
    const nextPast = [...past.value, freezeEditableSceneDocument(deepToRaw(doc.value))]
    if (nextPast.length > HISTORY_LIMIT) nextPast.shift()
    past.value = nextPast
    future.value = []
    doc.value.revision += 1
    if (doc.value.navigationStatus === 'reviewed') {
      doc.value.navigationStatus = 'draft'
    }
    if (compileState.value) compileState.value = { ...compileState.value, stale: true }
  }

  function undo(): boolean {
    if (!guardUnlocked('undo')) return false
    if (past.value.length === 0) return false
    const nextRevision = doc.value.revision + 1
    const previous = past.value[past.value.length - 1]!
    past.value = past.value.slice(0, -1)
    future.value = [...future.value, freezeEditableSceneDocument(deepToRaw(doc.value))]
    const restored = toEditableSceneDocument(previous)
    restored.revision = nextRevision
    doc.value = restored
    reconcileSelections()
    if (compileState.value) compileState.value = { ...compileState.value, stale: true }
    cancelDraft()
    return true
  }

  function redo(): boolean {
    if (!guardUnlocked('redo')) return false
    if (future.value.length === 0) return false
    const nextRevision = doc.value.revision + 1
    const next = future.value[future.value.length - 1]!
    future.value = future.value.slice(0, -1)
    past.value = [...past.value, freezeEditableSceneDocument(deepToRaw(doc.value))]
    const restored = toEditableSceneDocument(next)
    restored.revision = nextRevision
    doc.value = restored
    reconcileSelections()
    if (compileState.value) compileState.value = { ...compileState.value, stale: true }
    cancelDraft()
    return true
  }

  // --- Live validation -------------------------------------------------------
  const validationIssues = computed<ValidationIssue[]>(() => {
    const issues: ValidationIssue[] = []
    const bounds = {
      width: doc.value.projection.canvas.width,
      height: doc.value.projection.canvas.height,
    }
    if (
      !Number.isInteger(bounds.width) ||
      !Number.isInteger(bounds.height) ||
      bounds.width < 48 ||
      bounds.height < 48
    ) {
      issues.push({ subject: 'canvas', message: 'Canvas dimensions must be integers >= 48px' })
    }
    if (!Number.isFinite(doc.value.projection.scale) || doc.value.projection.scale <= 0) {
      issues.push({ subject: 'projection', message: 'Projection scale must be positive and finite' })
    }
    for (const tier of doc.value.tiers) {
      const offset = doc.value.projection.tierOffsets[tier.id]
      if (!offset || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) {
        issues.push({ subject: `tier ${tier.id}`, message: 'Missing or non-finite projection tier offset' })
      }
    }
    const idGroups: readonly [string, readonly { readonly id: string }[]][] = [
      ['tier', doc.value.tiers],
      ['actorProfile', doc.value.actorProfiles],
      ['walkRegion', doc.value.walkRegions],
      ['walkHole', doc.value.walkHoles],
      ['staticBlocker', doc.value.staticBlockers],
      ['exclusionZone', doc.value.exclusionZones],
      ['connector', doc.value.connectors],
      ['spawn', doc.value.spawns],
      ['portal', doc.value.portals],
      ['requiredRoute', doc.value.requiredRoutes],
    ]
    for (const [kind, items] of idGroups) {
      const seen = new Set<string>()
      for (const item of items) {
        if (seen.has(item.id)) {
          issues.push({ subject: `${kind} ${item.id}`, message: `Duplicate ${kind} id` })
        }
        seen.add(item.id)
      }
    }
    for (const region of doc.value.walkRegions) {
      for (const violation of validatePolygon(region.outer, bounds, { skipBounds: true })) {
        issues.push({ subject: `region ${region.id}`, message: violation.message })
      }
      for (const violation of validatePolygon(
        projectPolygon(doc.value.projection, region.outer, region.tierId),
        bounds,
      )) {
        issues.push({ subject: `region ${region.id} (projected)`, message: violation.message })
      }
    }
    for (const hole of doc.value.walkHoles) {
      const region = doc.value.walkRegions.find((r) => r.id === hole.regionId)
      if (!region) {
        issues.push({ subject: `hole ${hole.id}`, message: `unknown region ${hole.regionId}` })
        continue
      }
      for (const violation of validatePolygon(hole.poly, bounds, { skipBounds: true })) {
        issues.push({ subject: `hole ${hole.id}`, message: violation.message })
      }
      for (const violation of validatePolygon(
        projectPolygon(doc.value.projection, hole.poly, region.tierId),
        bounds,
      )) {
        issues.push({ subject: `hole ${hole.id} (projected)`, message: violation.message })
      }
      if (!polygonContainedIn(hole.poly, region.outer)) {
        issues.push({ subject: `hole ${hole.id}`, message: 'hole must lie inside its walk region' })
      }
    }
    for (const blocker of doc.value.staticBlockers) {
      for (const violation of validatePolygon(blocker.poly, bounds, { skipBounds: true })) {
        issues.push({ subject: `blocker ${blocker.id}`, message: violation.message })
      }
      for (const violation of validatePolygon(
        projectPolygon(doc.value.projection, blocker.poly, blocker.tierId),
        bounds,
      )) {
        issues.push({ subject: `blocker ${blocker.id} (projected)`, message: violation.message })
      }
    }
    for (const exclusion of doc.value.exclusionZones) {
      for (const violation of validatePolygon(exclusion.poly, bounds, { skipBounds: true })) {
        issues.push({ subject: `exclusion ${exclusion.id}`, message: violation.message })
      }
      for (const violation of validatePolygon(
        projectPolygon(doc.value.projection, exclusion.poly, exclusion.tierId),
        bounds,
      )) {
        issues.push({ subject: `exclusion ${exclusion.id} (projected)`, message: violation.message })
      }
    }
    for (const connector of doc.value.connectors) {
      if (!connector.bidirectional) {
        issues.push({
          subject: `connector ${connector.id}`,
          message: 'one-way connectors (bidirectional=false) are unsupported in R1 single-plane flattening',
        })
      }
      const fromRegion = doc.value.walkRegions.find((r) => r.id === connector.fromRegionId)
      const toRegion = doc.value.walkRegions.find((r) => r.id === connector.toRegionId)
      if (!fromRegion) {
        issues.push({ subject: `connector ${connector.id}`, message: `unknown fromRegion ${connector.fromRegionId}` })
      }
      if (!toRegion) {
        issues.push({ subject: `connector ${connector.id}`, message: `unknown toRegion ${connector.toRegionId}` })
      }
      if (fromRegion && fromRegion.tierId !== connector.tierFrom) {
        issues.push({ subject: `connector ${connector.id}`, message: 'tierFrom does not match fromRegion tier' })
      }
      if (toRegion && toRegion.tierId !== connector.tierTo) {
        issues.push({ subject: `connector ${connector.id}`, message: 'tierTo does not match toRegion tier' })
      }
      for (const violation of validatePolygon(connector.corridorPoly, bounds, { skipBounds: true })) {
        issues.push({ subject: `connector ${connector.id}`, message: violation.message })
      }
      const projectedCorridor = projectPolygon(doc.value.projection, connector.corridorPoly, connector.tierFrom)
      for (const violation of validatePolygon(projectedCorridor, bounds)) {
        issues.push({ subject: `connector ${connector.id} (projected)`, message: violation.message })
      }
      if (fromRegion) {
        const entryBlocked =
          !pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, fromRegion.outer) ||
          doc.value.walkHoles.some(
            (h) => h.regionId === fromRegion.id && pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, h.poly),
          ) ||
          doc.value.staticBlockers.some(
            (b) => b.tierId === fromRegion.tierId && pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, b.poly),
          )
        if (entryBlocked) {
          issues.push({ subject: `connector ${connector.id}`, message: 'entry anchor outside standable from-region' })
        }
        const fromOuterProj = projectPolygon(doc.value.projection, fromRegion.outer, fromRegion.tierId)
        if (!polygonsIntersectOrTouch(projectedCorridor, fromOuterProj)) {
          issues.push({ subject: `connector ${connector.id}`, message: 'corridor does not attach to from-region' })
        }
      }
      if (toRegion) {
        const exitBlocked =
          !pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, toRegion.outer) ||
          doc.value.walkHoles.some(
            (h) => h.regionId === toRegion.id && pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, h.poly),
          ) ||
          doc.value.staticBlockers.some(
            (b) => b.tierId === toRegion.tierId && pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, b.poly),
          )
        if (exitBlocked) {
          issues.push({ subject: `connector ${connector.id}`, message: 'exit anchor outside standable to-region' })
        }
        const toOuterProj = projectPolygon(doc.value.projection, toRegion.outer, toRegion.tierId)
        if (!polygonsIntersectOrTouch(projectedCorridor, toOuterProj)) {
          issues.push({ subject: `connector ${connector.id}`, message: 'corridor does not attach to to-region' })
        }
      }
    }
    for (const spawn of doc.value.spawns) {
      const projSpawn = projectPoint(doc.value.projection, { point: spawn.point, tierId: spawn.tierId })
      const inBorder =
        projSpawn.x >= 24 &&
        projSpawn.y >= 24 &&
        projSpawn.x < bounds.width - 24 &&
        projSpawn.y < bounds.height - 24
      const onWalk = doc.value.walkRegions.some(
        (r) =>
          r.tierId === spawn.tierId &&
          pointInPolygon(spawn.point.x, spawn.point.y, r.outer) &&
          !doc.value.walkHoles.some((h) => h.regionId === r.id && pointInPolygon(spawn.point.x, spawn.point.y, h.poly)),
      )
      const blockedByStatic = doc.value.staticBlockers.some(
        (b) => b.tierId === spawn.tierId && pointInPolygon(spawn.point.x, spawn.point.y, b.poly),
      )
      if (!inBorder || !onWalk || blockedByStatic) {
        issues.push({ subject: `spawn ${spawn.id}`, message: 'spawn is outside standable walk region or inside obstacle/margin' })
      }
    }
    for (const portal of doc.value.portals) {
      for (const violation of validatePolygon(portal.poly, bounds, { skipBounds: true })) {
        issues.push({ subject: `portal ${portal.id}`, message: violation.message })
      }
      const projPortalPoly = projectPolygon(doc.value.projection, portal.poly, portal.tierId)
      for (const violation of validatePolygon(projPortalPoly, bounds)) {
        issues.push({ subject: `portal ${portal.id} (projected)`, message: violation.message })
      }
      const centroid = polygonCentroid(portal.poly)
      const projCenter = projectPoint(doc.value.projection, { point: centroid, tierId: portal.tierId })
      const centerValid =
        projCenter.x >= 24 &&
        projCenter.y >= 24 &&
        projCenter.x < bounds.width - 24 &&
        projCenter.y < bounds.height - 24 &&
        doc.value.walkRegions.some(
          (r) =>
            r.tierId === portal.tierId &&
            pointInPolygon(centroid.x, centroid.y, r.outer) &&
            !doc.value.walkHoles.some((h) => h.regionId === r.id && pointInPolygon(centroid.x, centroid.y, h.poly)),
        ) &&
        !doc.value.staticBlockers.some((b) => b.tierId === portal.tierId && pointInPolygon(centroid.x, centroid.y, b.poly))
      if (!centerValid) {
        issues.push({ subject: `portal ${portal.id}`, message: 'portal center is outside standable walk surface or margin' })
      }
    }
    return issues
  })

  const availableConditionFlags = computed<readonly string[]>(() => {
    const flags = new Set<string>()
    for (const c of doc.value.connectors) {
      if (c.unlockFlag) flags.add(c.unlockFlag)
    }
    for (const r of doc.value.requiredRoutes) {
      if (r.worldCondition) flags.add(r.worldCondition)
    }
    return [...flags].sort()
  })

  // --- Compile & kernel preview lifecycle ------------------------------------
  function compile(): CompileReport | null {
    const result = compileScene(freezeEditableSceneDocument(deepToRaw(doc.value)))
    compileState.value = { report: result.report, bundle: result.bundle, stale: false }
    if (result.report.ok) {
      setNotice('ok', `Compiled ${doc.value.sceneId} rev ${doc.value.revision}`)
    } else {
      setNotice('error', `Compile failed with ${result.report.errors.length} error(s)`)
    }
    return result.report
  }

  const kernel = computed<NavKernel | null>(() => {
    const bundle = compileState.value?.bundle
    if (!bundle) return null
    const activeFlags = activeConditionFlag.value ? new Set([activeConditionFlag.value]) : undefined
    return createBundleNavKernel(bundle, {
      profileId: activeProfileId.value,
      activeFlags,
    })
  })

  // --- Shared polygon lookup -------------------------------------------------
  function resolvePolygonArray(kind: PolygonEntityKind, id: string): McsPoint[] | null {
    if (kind === 'region') {
      return doc.value.walkRegions.find((r) => r.id === id)?.outer ?? null
    }
    if (kind === 'hole') {
      return doc.value.walkHoles.find((h) => h.id === id)?.poly ?? null
    }
    if (kind === 'blocker') {
      return doc.value.staticBlockers.find((b) => b.id === id)?.poly ?? null
    }
    if (kind === 'connector') {
      return doc.value.connectors.find((c) => c.id === id)?.corridorPoly ?? null
    }
    if (kind === 'exclusion') {
      return doc.value.exclusionZones.find((e) => e.id === id)?.poly ?? null
    }
    return doc.value.portals.find((p) => p.id === id)?.poly ?? null
  }

  function findRegionForConnectorEndpoint(
    worldPt: McsPoint,
    sourceTierId: string,
  ): { readonly regionId: string; readonly tierId: string } | null {
    const activeSameTier = doc.value.walkRegions.find(
      (r) => r.tierId === sourceTierId && pointInPolygon(worldPt.x, worldPt.y, r.outer),
    )
    if (activeSameTier) {
      return { regionId: activeSameTier.id, tierId: activeSameTier.tierId }
    }
    const projectedPt = projectPoint(doc.value.projection, { point: worldPt, tierId: sourceTierId })
    for (const region of doc.value.walkRegions) {
      const projOuter = projectPolygon(doc.value.projection, region.outer, region.tierId)
      if (pointInPolygon(projectedPt.x, projectedPt.y, projOuter)) {
        return { regionId: region.id, tierId: region.tierId }
      }
    }
    return null
  }

  // --- Draft & entity lifecycle ----------------------------------------------
  function addDraftVertex(point: McsPoint): boolean {
    if (!guardUnlocked('drawing vertices')) return false
    const last = draftPolygon.value[draftPolygon.value.length - 1]
    if (last && last.x === point.x && last.y === point.y) return true
    draftPolygon.value.push({ x: point.x, y: point.y })
    return true
  }

  function closeDraftPolygon(): boolean {
    if (!guardUnlocked('committing polygon')) return false
    if (draftPolygon.value.length < 3) return false
    const poly = draftPolygon.value.map((p) => ({ x: p.x, y: p.y }))
    const activeTier = activeTierId.value

    if (tool.value === 'drawWalk') {
      snapshot()
      const id = nextSequentialId('walk', doc.value.walkRegions)
      doc.value.walkRegions.push({
        id,
        tierId: activeTier,
        authoringSource: 'user-drawn',
        outer: poly,
      })
      selectedRegionId.value = id
    } else if (tool.value === 'drawHole') {
      const selectedHost = selectedRegionId.value
        ? doc.value.walkRegions.find((r) => r.id === selectedRegionId.value)
        : undefined
      if (selectedRegionId.value && !selectedHost) {
        selectedRegionId.value = null
      }
      if (selectedHost && selectedHost.tierId !== activeTier) {
        setNotice(
          'error',
          `Selected region '${selectedHost.id}' belongs to ${selectedHost.tierId}, not active tier ${activeTier}`,
        )
        return false
      }
      const host =
        selectedHost ??
        doc.value.walkRegions.find(
          (r) => r.tierId === activeTier && pointInPolygon(poly[0]!.x, poly[0]!.y, r.outer),
        )
      if (!host) {
        setNotice('error', `Select or draw inside a host walk region on ${activeTier} before closing a hole`)
        return false
      }
      snapshot()
      doc.value.walkHoles.push({
        id: nextSequentialId('hole', doc.value.walkHoles),
        regionId: host.id,
        poly,
      })
    } else if (tool.value === 'drawBlocker') {
      snapshot()
      const id = nextSequentialId('blocker', doc.value.staticBlockers)
      doc.value.staticBlockers.push({
        id,
        tierId: activeTier,
        label: `Static ${id}`,
        sourceRef: `manual:${id}`,
        poly,
      })
    } else if (tool.value === 'drawExclusion') {
      snapshot()
      doc.value.exclusionZones.push({
        id: nextSequentialId('excl', doc.value.exclusionZones),
        kind: 'keepClear',
        priority: 1,
        poly,
        tierId: activeTier,
      })
    } else if (tool.value === 'drawConnector') {
      if (doc.value.walkRegions.length === 0) {
        setNotice('error', 'Create at least one walk region before drawing a connector')
        return false
      }
      const projectedCorridor = poly.map((pt) => projectPoint(doc.value.projection, { point: pt, tierId: activeTier }))
      const vertexMatches = poly.map((pt) => ({
        pt,
        match: findRegionForConnectorEndpoint(pt, activeTier),
      }))
      const fallbackRegion =
        doc.value.walkRegions.find((r) => r.id === selectedRegionId.value) ??
        doc.value.walkRegions.find((r) => r.tierId === activeTier) ??
        doc.value.walkRegions[0]!

      const firstHit = vertexMatches.find((v) => v.match !== null)
      let fromMatch = firstHit?.match ?? null
      let toMatch = vertexMatches[vertexMatches.length - 1]?.match ?? null
      const entrySourcePt = firstHit?.pt ?? poly[0]!
      let exitSourcePt = poly[poly.length - 1]!

      if (fromMatch && (!toMatch || toMatch.regionId === fromMatch.regionId)) {
        // Rectangular loops place vertex 0 & vertex n-1 on the same side: scan all vertices farthest from start for a distinct region.
        const distinctHits = vertexMatches.filter(
          (v) => v.match !== null && v.match.regionId !== fromMatch!.regionId,
        )
        if (distinctHits.length > 0) {
          let best = distinctHits[0]!
          let bestDist = -1
          for (const candidate of distinctHits) {
            const d = Math.hypot(candidate.pt.x - entrySourcePt.x, candidate.pt.y - entrySourcePt.y)
            if (d > bestDist) {
              bestDist = d
              best = candidate
            }
          }
          toMatch = best.match
          exitSourcePt = best.pt
        }
      }
      if (!fromMatch || !toMatch || fromMatch.regionId === toMatch.regionId) {
        const touched = doc.value.walkRegions.filter((r) =>
          polygonsIntersectOrTouch(projectedCorridor, projectPolygon(doc.value.projection, r.outer, r.tierId)),
        )
        if (!fromMatch && touched[0]) {
          fromMatch = { regionId: touched[0].id, tierId: touched[0].tierId }
        }
        const otherTouched = touched.find((r) => r.id !== fromMatch?.regionId)
        if (otherTouched && (!toMatch || toMatch.regionId === fromMatch?.regionId)) {
          toMatch = { regionId: otherTouched.id, tierId: otherTouched.tierId }
          const otherProj = projectPolygon(doc.value.projection, otherTouched.outer, otherTouched.tierId)
          const avgPt = polygonCentroid(otherProj)
          exitSourcePt = unprojectPoint(doc.value.projection, avgPt, activeTier)
        }
      }

      const fromRegionId = fromMatch?.regionId ?? fallbackRegion.id
      const tierFrom = fromMatch?.tierId ?? fallbackRegion.tierId
      const toRegionId = toMatch?.regionId ?? fallbackRegion.id
      const tierTo = toMatch?.tierId ?? fallbackRegion.tierId

      const toTierWorld = (pt: McsPoint, targetTierId: string): McsPoint => {
        if (activeTier === targetTierId) return { x: pt.x, y: pt.y }
        const projected = projectPoint(doc.value.projection, { point: pt, tierId: activeTier })
        return unprojectPoint(doc.value.projection, projected, targetTierId)
      }

      const corridorInTierFrom = poly.map((pt) => toTierWorld(pt, tierFrom))
      const entryAnchor = toTierWorld(entrySourcePt, tierFrom)
      const exitAnchor = toTierWorld(exitSourcePt, tierTo)

      snapshot()
      const id = nextSequentialId('conn', doc.value.connectors)
      doc.value.connectors.push({
        id,
        kind: 'ramp',
        fromRegionId,
        toRegionId,
        tierFrom,
        tierTo,
        corridorPoly: corridorInTierFrom,
        entryAnchor,
        exitAnchor,
        bidirectional: true,
      })
      selectedConnectorId.value = id
    } else {
      return false
    }

    draftPolygon.value = []
    return true
  }

  function cancelDraft(): void {
    draftPolygon.value = []
  }

  function placeSpawn(worldPoint: McsPoint): boolean {
    if (!guardUnlocked('placing spawn')) return false
    snapshot()
    doc.value.spawns.splice(0, doc.value.spawns.length, {
      id: 'spawn_1',
      tierId: activeTierId.value,
      point: { x: worldPoint.x, y: worldPoint.y },
      actorProfileId: activeProfileId.value,
    })
    return true
  }

  function placePortal(worldPoint: McsPoint): boolean {
    if (!guardUnlocked('placing portal')) return false
    snapshot()
    const id = nextSequentialId('portal', doc.value.portals)
    const fallbackSpawn = doc.value.spawns[0]
    doc.value.portals.push({
      id,
      tierId: activeTierId.value,
      poly: [
        { x: worldPoint.x - 24, y: worldPoint.y - 16 },
        { x: worldPoint.x + 24, y: worldPoint.y - 16 },
        { x: worldPoint.x + 24, y: worldPoint.y + 16 },
        { x: worldPoint.x - 24, y: worldPoint.y + 16 },
      ],
      label: `Portal ${id}`,
      targetSceneId: doc.value.sceneId,
      targetConnectorId: 'self_spawn',
      targetSpawn: fallbackSpawn
        ? { x: fallbackSpawn.point.x, y: fallbackSpawn.point.y }
        : { x: worldPoint.x, y: worldPoint.y },
      targetTierId: fallbackSpawn?.tierId ?? activeTierId.value,
      targetFacing: 'south',
      safeFootprintRadius: 14,
      bidirectional: false,
    })
    selectedPortalId.value = id
    return true
  }

  function runPathTest(start: McsPoint, end: McsPoint): void {
    const activeKernel = kernel.value
    if (!activeKernel) {
      pathTest.value = { ok: false, reason: 'compile first', route: [] }
      return
    }
    const route = activeKernel.findRoute(start, end)
    pathTest.value = route.length
      ? { ok: true, reason: `${route.length} waypoints`, route }
      : { ok: false, reason: 'no route (unreachable or too thin)', route: [] }
  }

  function beginVertexDrag(target: VertexTarget): boolean {
    if (!guardUnlocked('dragging vertex')) return false
    const poly = resolvePolygonArray(target.kind, target.id)
    if (!poly || !poly[target.index]) return false
    snapshot()
    return true
  }

  function moveVertex(target: VertexTarget, point: McsPoint): boolean {
    if (isLocked.value || gateTransitionInFlight.value) return false
    const poly = resolvePolygonArray(target.kind, target.id)
    if (!poly || !poly[target.index]) return false
    poly[target.index] = { x: point.x, y: point.y }
    return true
  }

  function insertVertexOnEdge(
    target: { readonly kind: PolygonEntityKind; readonly id: string; readonly edgeIndex: number },
    point: McsPoint,
  ): boolean {
    if (!guardUnlocked('inserting vertex')) return false
    const poly = resolvePolygonArray(target.kind, target.id)
    if (!poly || target.edgeIndex < 0 || target.edgeIndex >= poly.length) return false
    snapshot()
    poly.splice(target.edgeIndex + 1, 0, { x: point.x, y: point.y })
    return true
  }

  function deleteVertex(target: VertexTarget): boolean {
    if (!guardUnlocked('deleting vertex')) return false
    const poly = resolvePolygonArray(target.kind, target.id)
    if (!poly || !poly[target.index] || poly.length <= 3) {
      setNotice('error', 'Polygon must keep at least 3 vertices')
      return false
    }
    snapshot()
    poly.splice(target.index, 1)
    return true
  }

  function beginConnectorAnchorDrag(connectorId: string): boolean {
    if (!guardUnlocked('moving connector anchor')) return false
    const connector = doc.value.connectors.find((c) => c.id === connectorId)
    if (!connector) return false
    snapshot()
    return true
  }

  function moveConnectorAnchor(
    connectorId: string,
    anchorKind: 'entry' | 'exit',
    worldPoint: McsPoint,
  ): boolean {
    if (isLocked.value || gateTransitionInFlight.value) return false
    const connector = doc.value.connectors.find((c) => c.id === connectorId)
    if (!connector) return false
    if (anchorKind === 'entry') {
      connector.entryAnchor = { x: worldPoint.x, y: worldPoint.y }
    } else {
      connector.exitAnchor = { x: worldPoint.x, y: worldPoint.y }
    }
    return true
  }

  function updateConnector(id: string, patch: ConnectorPatch): boolean {
    if (!guardUnlocked('editing connector')) return false
    const connector = doc.value.connectors.find((c) => c.id === id)
    if (!connector) return false
    snapshot()
    const prevTierFrom = connector.tierFrom
    if (patch.kind !== undefined) connector.kind = patch.kind
    if (patch.fromRegionId !== undefined) {
      connector.fromRegionId = patch.fromRegionId
      const region = doc.value.walkRegions.find((r) => r.id === patch.fromRegionId)
      if (region) {
        connector.tierFrom = region.tierId
        if (!pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, region.outer)) {
          connector.entryAnchor = polygonCentroid(region.outer)
        }
      }
    }
    if (patch.toRegionId !== undefined) {
      connector.toRegionId = patch.toRegionId
      const region = doc.value.walkRegions.find((r) => r.id === patch.toRegionId)
      if (region) {
        connector.tierTo = region.tierId
        if (!pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, region.outer)) {
          connector.exitAnchor = polygonCentroid(region.outer)
        }
      }
    }
    if (patch.tierFrom !== undefined) connector.tierFrom = patch.tierFrom
    if (patch.tierTo !== undefined) connector.tierTo = patch.tierTo
    if (connector.tierFrom !== prevTierFrom) {
      connector.corridorPoly = connector.corridorPoly.map((pt) => {
        const projected = projectPoint(doc.value.projection, { point: pt, tierId: prevTierFrom })
        return unprojectPoint(doc.value.projection, projected, connector.tierFrom)
      })
    }
    if (patch.bidirectional !== undefined) connector.bidirectional = patch.bidirectional
    if (patch.unlockFlag !== undefined) {
      const trimmed = patch.unlockFlag.trim()
      if (trimmed) connector.unlockFlag = trimmed
      else delete connector.unlockFlag
    }
    return true
  }

  function updatePortal(id: string, patch: PortalPatch): boolean {
    if (!guardUnlocked('editing portal')) return false
    const portal = doc.value.portals.find((p) => p.id === id)
    if (!portal) return false
    const cleanScene = patch.targetSceneId !== undefined ? patch.targetSceneId.trim() : undefined
    if (cleanScene !== undefined && !cleanScene) {
      setNotice('error', 'Portal targetSceneId cannot be empty')
      return false
    }
    const cleanConnector =
      patch.targetConnectorId !== undefined ? patch.targetConnectorId.trim() : undefined
    if (cleanConnector !== undefined && !cleanConnector) {
      setNotice('error', 'Portal targetConnectorId cannot be empty')
      return false
    }
    snapshot()
    if (patch.label !== undefined) portal.label = patch.label
    if (cleanScene !== undefined) portal.targetSceneId = cleanScene
    if (cleanConnector !== undefined) portal.targetConnectorId = cleanConnector
    if (patch.targetSpawnX !== undefined || patch.targetSpawnY !== undefined) {
      const nextX =
        patch.targetSpawnX !== undefined && Number.isFinite(patch.targetSpawnX)
          ? patch.targetSpawnX
          : portal.targetSpawn.x
      const nextY =
        patch.targetSpawnY !== undefined && Number.isFinite(patch.targetSpawnY)
          ? patch.targetSpawnY
          : portal.targetSpawn.y
      portal.targetSpawn = { x: nextX, y: nextY }
    }
    if (patch.targetTierId !== undefined) portal.targetTierId = patch.targetTierId
    if (patch.targetFacing !== undefined) portal.targetFacing = patch.targetFacing
    if (
      patch.safeFootprintRadius !== undefined &&
      Number.isFinite(patch.safeFootprintRadius) &&
      patch.safeFootprintRadius > 0
    ) {
      portal.safeFootprintRadius = patch.safeFootprintRadius
    }
    if (patch.requiredStoryFlag !== undefined) {
      const trimmed = patch.requiredStoryFlag.trim()
      if (trimmed) portal.requiredStoryFlag = trimmed
      else delete portal.requiredStoryFlag
    }
    if (patch.bidirectional !== undefined) portal.bidirectional = patch.bidirectional
    return true
  }

  function deleteEntity(kind: PolygonEntityKind, id: string): boolean {
    if (!guardUnlocked('deleting entity')) return false
    snapshot()
    if (kind === 'region') {
      doc.value.walkRegions = doc.value.walkRegions.filter((r) => r.id !== id)
      doc.value.walkHoles = doc.value.walkHoles.filter((h) => h.regionId !== id)
      if (selectedRegionId.value === id) selectedRegionId.value = null
    }
    if (kind === 'hole') doc.value.walkHoles = doc.value.walkHoles.filter((h) => h.id !== id)
    if (kind === 'blocker') doc.value.staticBlockers = doc.value.staticBlockers.filter((b) => b.id !== id)
    if (kind === 'connector') {
      doc.value.connectors = doc.value.connectors.filter((c) => c.id !== id)
      if (selectedConnectorId.value === id) selectedConnectorId.value = null
    }
    if (kind === 'exclusion') doc.value.exclusionZones = doc.value.exclusionZones.filter((e) => e.id !== id)
    if (kind === 'portal') {
      doc.value.portals = doc.value.portals.filter((p) => p.id !== id)
      if (selectedPortalId.value === id) selectedPortalId.value = null
    }
    return true
  }

  const gateTransitionInFlight = ref(false)

  function appendLocalLedgerUnique(record: LocalLedgerRecord): void {
    if (localLedger.value.some((existing) => existing.id === record.id)) return
    localLedger.value = [...localLedger.value, record]
  }

  /**
   * Swaps presentation backdrop without mutating walk geometry or invalidating
   * compiled walkHashes (I-03 / I-04 / R1 art-swap invariance).
   */
  function setVisualBackdrop(
    kind: VisualBackdropKind,
    label?: string,
    imageDataUrl?: string,
  ): boolean {
    if (!guardUnlocked('swapping backdrop')) return false
    const nextBackdrop = createVisualBackdrop(
      kind,
      label ?? `Backdrop (${kind})`,
      imageDataUrl,
    )
    snapshot()
    doc.value.visualBackdrop = { ...nextBackdrop }
    doc.value.artSourceHashes.visualBackdrop = nextBackdrop.artSha256
    setNotice('info', `Visual backdrop swapped (${kind}); walkHash unchanged`)
    return true
  }

  function markReviewed(): boolean {
    if (!guardUnlocked('marking reviewed')) return false
    snapshot()
    doc.value.navigationStatus = 'reviewed'
    return true
  }

  // --- Gate transitions (fail-closed lock + CAS change request) --------------
  async function freezeNavigation(): Promise<boolean> {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return false
    }
    if (isLocked.value) {
      setNotice('info', 'Navigation is already locked')
      return true
    }
    const report = compile()
    if (!report || !report.ok || !compileState.value?.bundle || validationIssues.value.length > 0) {
      setNotice('error', 'Cannot freeze navigation: validation or compile errors remain')
      return false
    }

    const currentHashes = domainHashes()
    const idempotencyKey = `freeze_${doc.value.sceneId}_r${doc.value.revision}_${currentHashes.walk.slice(0, 12)}`
    const snapshotDoc = freezeEditableSceneDocument(deepToRaw(doc.value))

    if (typeof fetch === 'function' && persistedOnDisk.value) {
      gateTransitionInFlight.value = true
      try {
        const saveOk = await persistDraftToDisk()
        if (!saveOk) return false
        const res = await fetch(`/api/mcs/projects/${encodeURIComponent(snapshotDoc.sceneId)}/freeze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expectedRevision: snapshotDoc.revision,
            expectedWalkHash: currentHashes.walk,
            expectedProjectionHash: currentHashes.projection,
            idempotencyKey,
          }),
        })
        const data = (await res.json()) as {
          entry?: LocalLedgerRecord
          doc?: SceneDocument
          message?: string
        }
        if (!res.ok || !data.doc) {
          setNotice('error', data.message ?? `Freeze rejected (${res.status})`)
          return false
        }
        const savedHashes = computeDomainHashes(data.doc)
        doc.value = toEditableSceneDocument(data.doc)
        lastSavedWalkHash.value = savedHashes.walk
        lastSavedProjectionHash.value = savedHashes.projection
        past.value = []
        future.value = []
        if (data.entry) appendLocalLedgerUnique(data.entry)
        compile()
        void refreshProjectList()
        setNotice('ok', `Frozen & persisted rev ${doc.value.revision}`)
        return true
      } catch (error: unknown) {
        setNotice('error', error instanceof Error ? error.message : 'Freeze request failed')
        return false
      } finally {
        gateTransitionInFlight.value = false
      }
    }

    doc.value.navigationStatus = 'locked'
    past.value = []
    future.value = []
    compile()
    appendLocalLedgerUnique({
      id: `apr_${sha256Hex(`${snapshotDoc.sceneId}:${idempotencyKey}`).slice(0, 12)}`,
      action: 'FREEZE_NAVIGATION',
      revision: doc.value.revision,
      walkHash: currentHashes.walk,
      reason: 'User locked G2 navigation topology (local session)',
      recordedAt: new Date().toISOString(),
    })
    setNotice('ok', `Frozen locally at rev ${doc.value.revision}`)
    return true
  }

  async function unlockWithChangeRequest(reason: string): Promise<boolean> {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return false
    }
    if (!isLocked.value) {
      setNotice('info', 'Navigation is already unlocked')
      return true
    }
    const cleanReason = reason.trim()
    if (!cleanReason) {
      setNotice('error', 'Change Request requires a non-empty reason')
      return false
    }
    const idempotencyKey = `chg_${doc.value.sceneId}_r${doc.value.revision}_${sha256Hex(cleanReason).slice(0, 8)}`
    if (typeof fetch === 'function' && persistedOnDisk.value) {
      gateTransitionInFlight.value = true
      try {
        const res = await fetch(
          `/api/mcs/projects/${encodeURIComponent(doc.value.sceneId)}/change-request`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedRevision: doc.value.revision,
              reason: cleanReason,
              idempotencyKey,
            }),
          },
        )
        const data = (await res.json()) as {
          entry?: LocalLedgerRecord
          doc?: SceneDocument
          message?: string
        }
        if (!res.ok || !data.doc) {
          setNotice('error', data.message ?? `Change Request rejected (${res.status})`)
          return false
        }
        const savedHashes = computeDomainHashes(data.doc)
        doc.value = toEditableSceneDocument(data.doc)
        lastSavedWalkHash.value = savedHashes.walk
        lastSavedProjectionHash.value = savedHashes.projection
        if (data.entry) appendLocalLedgerUnique(data.entry)
        if (compileState.value) compileState.value = { ...compileState.value, stale: true }
        void refreshProjectList()
        setNotice('info', `Unlocked via Change Request (rev ${doc.value.revision})`)
        return true
      } catch (error: unknown) {
        setNotice('error', error instanceof Error ? error.message : 'Change Request failed')
        return false
      } finally {
        gateTransitionInFlight.value = false
      }
    }

    const walk = domainHashes().walk
    doc.value.revision += 1
    doc.value.navigationStatus = 'draft'
    if (compileState.value) compileState.value = { ...compileState.value, stale: true }
    appendLocalLedgerUnique({
      id: `chg_${sha256Hex(`${doc.value.sceneId}:${idempotencyKey}`).slice(0, 12)}`,
      action: 'CHANGE_REQUEST',
      revision: doc.value.revision,
      walkHash: walk,
      reason: cleanReason,
      recordedAt: new Date().toISOString(),
    })
    setNotice('info', `Unlocked via Change Request (rev ${doc.value.revision})`)
    return true
  }

  // --- Persistence (disk middleware + JSON import/export) --------------------
  async function refreshProjectList(): Promise<void> {
    if (typeof fetch !== 'function') return
    try {
      const res = await fetch('/api/mcs/projects')
      if (!res.ok) return
      const data = (await res.json()) as { projects?: ProjectSummaryDto[] }
      savedProjects.value = data.projects ?? []
    } catch {
      // Offline / unit-test context without Vite server middleware.
    }
  }

  async function persistDraftToDisk(): Promise<boolean> {
    if (typeof fetch !== 'function') return false
    const startEpoch = docEpoch
    const rawDoc = freezeEditableSceneDocument(deepToRaw(doc.value))
    const rawHashes = computeDomainHashes(rawDoc)
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (persistedOnDisk.value && lastSavedWalkHash.value) {
      headers['x-mcs-expected-walk-hash'] = lastSavedWalkHash.value
    }
    if (persistedOnDisk.value && lastSavedProjectionHash.value) {
      headers['x-mcs-expected-projection-hash'] = lastSavedProjectionHash.value
    }
    try {
      const res = await fetch(`/api/mcs/projects/${encodeURIComponent(rawDoc.sceneId)}/draft`, {
        method: 'PUT',
        headers,
        body: JSON.stringify(rawDoc),
      })
      const data = (await res.json()) as { doc?: SceneDocument; message?: string }
      if (docEpoch !== startEpoch || doc.value.sceneId !== rawDoc.sceneId) {
        return false
      }
      if (!res.ok) {
        setNotice('error', data.message ?? `Save failed (${res.status})`)
        return false
      }
      persistedOnDisk.value = true
      lastSavedWalkHash.value = rawHashes.walk
      lastSavedProjectionHash.value = rawHashes.projection
      await refreshProjectList()
      if (docEpoch !== startEpoch || doc.value.sceneId !== rawDoc.sceneId) {
        return false
      }
      setNotice('ok', `Saved ${rawDoc.sceneId} (scene.json + navigation.json)`)
      return true
    } catch (error: unknown) {
      if (docEpoch === startEpoch && doc.value.sceneId === rawDoc.sceneId) {
        setNotice('error', error instanceof Error ? error.message : 'Disk save unavailable')
      }
      return false
    }
  }

  async function saveProjectToDisk(): Promise<boolean> {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return false
    }
    return persistDraftToDisk()
  }

  async function loadProjectFromDisk(sceneId: string): Promise<boolean> {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return false
    }
    if (typeof fetch !== 'function') return false
    const seq = ++loadRequestSeq
    const startEpoch = docEpoch
    try {
      const res = await fetch(`/api/mcs/projects/${encodeURIComponent(sceneId)}`)
      const data = (await res.json()) as {
        doc?: SceneDocument
        ledger?: LocalLedgerRecord[]
        message?: string
      }
      if (gateTransitionInFlight.value || seq !== loadRequestSeq || docEpoch !== startEpoch) {
        return false
      }
      if (!res.ok || !data.doc) {
        setNotice('error', data.message ?? `Load failed (${res.status})`)
        return false
      }
      applyLoadedDocument(data.doc, true, data.ledger ?? [])
      setNotice('ok', `Loaded project '${sceneId}'`)
      return true
    } catch (error: unknown) {
      if (!gateTransitionInFlight.value && seq === loadRequestSeq && docEpoch === startEpoch) {
        setNotice('error', error instanceof Error ? error.message : 'Disk load unavailable')
      }
      return false
    }
  }

  function exportProjectJson(): string {
    return `${JSON.stringify(freezeEditableSceneDocument(deepToRaw(doc.value)), null, 2)}\n`
  }

  function importProjectJson(jsonText: string): { readonly ok: true } | { readonly ok: false; readonly errors: readonly string[] } {
    if (gateTransitionInFlight.value) {
      const err = ['Gate transition already in progress']
      setNotice('error', err[0]!)
      return { ok: false, errors: err }
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(jsonText)
    } catch {
      const err = ['Invalid JSON syntax']
      setNotice('error', err[0]!)
      return { ok: false, errors: err }
    }
    const validation = validateSceneDocumentSchema(parsed)
    if (!validation.ok) {
      setNotice('error', validation.errors.join('; '))
      return { ok: false, errors: validation.errors }
    }
    applyLoadedDocument(validation.value, false, [])
    setNotice('ok', `Imported '${validation.value.sceneId}'`)
    return { ok: true }
  }

  function applyLoadedDocument(
    loaded: SceneDocument,
    onDisk: boolean,
    ledger: readonly LocalLedgerRecord[],
  ): void {
    docEpoch += 1
    doc.value = toEditableSceneDocument(loaded)
    activeTierId.value = doc.value.tiers[0]?.id ?? 't0'
    activeProfileId.value = doc.value.actorProfiles[0]?.id ?? 'human'
    activeConditionFlag.value = null
    selectedRegionId.value = null
    selectedConnectorId.value = null
    selectedPortalId.value = null
    past.value = []
    future.value = []
    compileState.value = null
    pathTest.value = null
    persistedOnDisk.value = onDisk
    const loadedHashes = onDisk ? computeDomainHashes(loaded) : null
    lastSavedWalkHash.value = loadedHashes?.walk ?? null
    lastSavedProjectionHash.value = loadedHashes?.projection ?? null
    localLedger.value = [...ledger]
    cancelDraft()
    compile()
  }

  watch(
    [activeTierId, tool],
    () => {
      if (draftPolygon.value.length > 0) {
        cancelDraft()
      }
    },
    { flush: 'sync' },
  )

  function loadSyntheticFixture(): void {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return
    }
    applyLoadedDocument(createSyntheticSpikeDocument(), false, [])
    setNotice('info', 'Loaded primary synthetic spike scene')
  }

  function loadSyntheticAnnex(): void {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return
    }
    applyLoadedDocument(createSyntheticAnnexDocument(), false, [])
    setNotice('info', 'Loaded secondary synthetic annex scene')
  }

  function createBlankDocument(sceneId = `mcs_scene_${Date.now()}`): void {
    if (gateTransitionInFlight.value) {
      setNotice('info', 'Gate transition already in progress')
      return
    }
    const cleanId = sceneId.toLowerCase().replace(/[^a-z0-9_-]+/g, '_')
    applyLoadedDocument(createEmptySceneDocument(cleanId, 1024, 768), false, [])
    setNotice('info', `Created blank scene '${cleanId}'`)
  }

  function domainHashes(): DomainHashes & { readonly revision: number; readonly status: string } {
    const hashes = computeDomainHashes(freezeEditableSceneDocument(deepToRaw(doc.value)))
    return { ...hashes, revision: doc.value.revision, status: doc.value.navigationStatus }
  }

  // Initial compile for the fixture so the editor opens with live overlays.
  compile()

  return {
    doc,
    activeTierId,
    activeProfileId,
    activeConditionFlag,
    availableConditionFlags,
    tool,
    draftPolygon,
    selectedRegionId,
    selectedConnectorId,
    selectedPortalId,
    pathTest,
    compileState,
    lastNotice,
    localLedger,
    savedProjects,
    persistedOnDisk,
    overlays,
    isLocked,
    isGateBusy: computed(() => gateTransitionInFlight.value),
    canUndo: computed(() => past.value.length > 0),
    canRedo: computed(() => future.value.length > 0),
    validationIssues,
    kernel,
    undo,
    redo,
    snapshot,
    compile,
    addDraftVertex,
    closeDraftPolygon,
    cancelDraft,
    placeSpawn,
    placePortal,
    runPathTest,
    beginVertexDrag,
    moveVertex,
    insertVertexOnEdge,
    deleteVertex,
    beginConnectorAnchorDrag,
    moveConnectorAnchor,
    updateConnector,
    updatePortal,
    deleteEntity,
    setVisualBackdrop,
    markReviewed,
    freezeNavigation,
    unlockWithChangeRequest,
    refreshProjectList,
    saveProjectToDisk,
    loadProjectFromDisk,
    exportProjectJson,
    importProjectJson,
    loadSyntheticFixture,
    loadSyntheticAnnex,
    createBlankDocument,
    domainHashes,
  }
})
