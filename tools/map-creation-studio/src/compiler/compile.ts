// Geometry/Navigation Compiler (R0 ADR-002/003/004, SPEC v2.3).
// SceneDocument (tier-true canonical) -> CompiledMapRuntimeBundle v1 (projected single plane).
// Fail-closed: any P0 error blocks bundle emission (SPEC 4.4).

import type {
  ActorProfileDef,
  McsPoint,
  SceneDocument,
  TierConnectorDef,
  WalkRegionDef,
} from '../domain/sceneDocument'
import { computeDomainHashes, sha256Hex, stableStringify } from '../domain/sceneDocument'
import {
  boundingBox,
  distancePointToPolygon,
  minimumDistanceBetweenPolygons,
  normalizeWinding,
  pointInPolygon,
  pointStrictlyInPolygon,
  polygonArea,
  polygonCentroid,
  polygonContainedIn,
  polygonsIntersectOrTouch,
} from '../geometry/primitives'
import { validatePolygon } from '../geometry/polygonRules'
import { createNavKernel, type NavGeometry, type NavKernel, type NavSurfaceDef } from '../geometry/kernel'
import { projectPoint, projectPolygon } from '../projection/projection'
import type {
  CompiledConditionalState,
  CompiledMapRuntimeBundle,
  CompiledPortal,
  CompiledPrimitive,
  CompiledRoute,
  CompiledSpawn,
  CompileError,
  CompileErrorCode,
  CompileReport,
  CompileWarning,
  ReachabilityReport,
} from './bundleTypes'

/** Production runtime enforces a hard 24px border margin (WorldMovementSystem). */
export const RUNTIME_BORDER_MARGIN_PX = 24

interface RegionContext {
  readonly region: WalkRegionDef
  readonly projectedOuter: readonly McsPoint[]
}

interface NonBorderObstacle {
  readonly id: string
  readonly tierId: string
  readonly provenance: string
  readonly projectedPoints: readonly McsPoint[]
}

function tierOf(doc: SceneDocument, tierId: string): boolean {
  return doc.tiers.some((tier) => tier.id === tierId)
}

function regionById(doc: SceneDocument, id: string): WalkRegionDef | undefined {
  return doc.walkRegions.find((region) => region.id === id)
}

function actorProfileById(doc: SceneDocument, id: string): ActorProfileDef | undefined {
  return doc.actorProfiles.find((profile) => profile.id === id)
}

function approxPolygonThickness(points: readonly McsPoint[]): number {
  const area = polygonArea(points)
  let maxEdge = 0
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!
    const b = points[(i + 1) % points.length]!
    maxEdge = Math.max(maxEdge, Math.hypot(b.x - a.x, b.y - a.y))
  }
  return maxEdge > 0 ? area / maxEdge : 0
}

function hasSafeSpawnClearance(
  kernel: NavKernel,
  pt: McsPoint,
  safeFootprintRadius: number,
  actorRadiusX: number,
  actorRadiusY: number,
): boolean {
  if (!kernel.canStand(pt)) return false
  const extraX = Math.max(0, safeFootprintRadius - actorRadiusX)
  const extraY = Math.max(0, safeFootprintRadius - actorRadiusY)
  if (extraX <= 0 && extraY <= 0) return true
  const probes: McsPoint[] = []
  if (extraX > 0) {
    probes.push({ x: pt.x + extraX, y: pt.y }, { x: pt.x - extraX, y: pt.y })
  }
  if (extraY > 0) {
    probes.push({ x: pt.x, y: pt.y + extraY }, { x: pt.x, y: pt.y - extraY })
  }
  return probes.every((probe) => kernel.canStand(probe))
}

function collectDuplicateIds(items: readonly { readonly id: string }[]): string[] {
  const seen = new Set<string>()
  const duplicates: string[] = []
  for (const item of items) {
    if (seen.has(item.id)) duplicates.push(item.id)
    seen.add(item.id)
  }
  return duplicates
}

function closestPointOnSegment(p: McsPoint, a: McsPoint, b: McsPoint): McsPoint {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return { x: a.x, y: a.y }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return { x: a.x + t * dx, y: a.y + t * dy }
}

/**
 * Checks obstacle minimum interior thickness across sharp triangles and opposing/acute walls
 * using dense sampling along all edges (closing both short subdivided <minPx edges AND
 * tapered n >= 4 blades whose midpoints exceed minPx while tips narrow below minPx), while
 * using strict interior checks so compact boxes and concave exterior notches are never flagged.
 */
function hasThinObstacleSection(points: readonly McsPoint[], minPx = 6): boolean {
  const n = points.length
  if (n < 3) return true
  const ccw = normalizeWinding(points, true)
  if (n === 3) {
    const area = polygonArea(ccw)
    let maxEdgeLen = 0
    for (let i = 0; i < 3; i += 1) {
      const a = ccw[i]!
      const b = ccw[(i + 1) % 3]!
      maxEdgeLen = Math.max(maxEdgeLen, Math.hypot(b.x - a.x, b.y - a.y))
    }
    return maxEdgeLen === 0 || (2 * area) / maxEdgeLen < minPx
  }
  const normals: { readonly nx: number; readonly ny: number }[] = []
  for (let i = 0; i < n; i += 1) {
    const a = ccw[i]!
    const b = ccw[(i + 1) % n]!
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy)
    normals.push(len > 0 ? { nx: -dy / len, ny: dx / len } : { nx: 0, ny: 0 })
  }
  const sampleStep = Math.max(2, minPx / 2)
  for (let i = 0; i < n; i += 1) {
    const a = ccw[i]!
    const b = ccw[(i + 1) % n]!
    const ni = normals[i]!
    if (ni.nx === 0 && ni.ny === 0) continue
    const edgeLen = Math.hypot(b.x - a.x, b.y - a.y)
    const steps = Math.max(2, Math.ceil(edgeLen / sampleStep))
    const prevIdx = (i + n - 1) % n
    const nextIdx = (i + 1) % n
    for (let s = 1; s < steps; s += 1) {
      const t = s / steps
      const pt: McsPoint = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
      for (let j = 0; j < n; j += 1) {
        if (j === i) continue
        const nj = normals[j]!
        if (ni.nx * nj.nx + ni.ny * nj.ny > -0.5) continue
        // For adjacent acute corners (< 60deg), ignore sample points right next to the shared apex.
        if (j === prevIdx || j === nextIdx) {
          const shared = j === nextIdx ? b : a
          if (Math.hypot(pt.x - shared.x, pt.y - shared.y) < minPx * 1.2) continue
        }
        const c = ccw[j]!
        const d = ccw[(j + 1) % n]!
        const q = closestPointOnSegment(pt, c, d)
        if (Math.hypot(pt.x - q.x, pt.y - q.y) < minPx) {
          if (pointStrictlyInPolygon((pt.x + q.x) / 2, (pt.y + q.y) / 2, ccw)) {
            return true
          }
        }
      }
    }
  }
  return false
}

function corridorProjectedWidth(
  projectedCorridor: readonly McsPoint[],
  fromOuterProj: readonly McsPoint[],
  toOuterProj: readonly McsPoint[],
  entryProjected: McsPoint,
  exitProjected: McsPoint,
): number {
  const fromPts: McsPoint[] = []
  const toPts: McsPoint[] = []
  for (const p of projectedCorridor) {
    const dFrom = distancePointToPolygon(p, fromOuterProj)
    const dTo = distancePointToPolygon(p, toOuterProj)
    if (dFrom + 1e-3 < dTo) fromPts.push(p)
    else if (dTo + 1e-3 < dFrom) toPts.push(p)
  }
  const avg = (pts: readonly McsPoint[]): McsPoint => ({
    x: pts.reduce((acc, p) => acc + p.x, 0) / pts.length,
    y: pts.reduce((acc, p) => acc + p.y, 0) / pts.length,
  })
  const startAxis = fromPts.length > 0 ? avg(fromPts) : entryProjected
  const endAxis = toPts.length > 0 ? avg(toPts) : exitProjected
  const dx = endAxis.x - startAxis.x
  const dy = endAxis.y - startAxis.y
  const len = Math.hypot(dx, dy)
  if (len < 1) return approxPolygonThickness(projectedCorridor)
  const ux = dx / len
  const uy = dy / len
  const nx = -uy
  const ny = ux
  let minAlong = Number.POSITIVE_INFINITY
  let maxAlong = Number.NEGATIVE_INFINITY
  let minPerp = Number.POSITIVE_INFINITY
  let maxPerp = Number.NEGATIVE_INFINITY
  for (const p of projectedCorridor) {
    const along = p.x * ux + p.y * uy
    const perp = p.x * nx + p.y * ny
    minAlong = Math.min(minAlong, along)
    maxAlong = Math.max(maxAlong, along)
    minPerp = Math.min(minPerp, perp)
    maxPerp = Math.max(maxPerp, perp)
  }
  const spanAlong = Math.max(1, maxAlong - minAlong)
  const spanPerp = Math.max(0, maxPerp - minPerp)
  return Math.min(spanPerp, polygonArea(projectedCorridor) / spanAlong)
}

interface LabeledErodedGrid {
  readonly width: number
  readonly height: number
  readonly labels: Int32Array
}

function labelErodedComponents(kernel: NavKernel): LabeledErodedGrid {
  const W = kernel.width
  const H = kernel.height
  const eroded = kernel.erodedActorGrid()
  const labels = new Int32Array(W * H)
  const queue = new Int32Array(W * H)
  let currentLabel = 0

  for (let start = 0; start < eroded.length; start += 1) {
    if (eroded[start] !== 1 || labels[start] !== 0) continue
    currentLabel += 1
    let head = 0
    let tail = 0
    labels[start] = currentLabel
    queue[tail] = start
    tail += 1
    while (head < tail) {
      const idx = queue[head]!
      head += 1
      const x = idx % W
      const y = Math.floor(idx / W)
      if (x > 0) {
        const n = idx - 1
        if (eroded[n] === 1 && labels[n] === 0) {
          labels[n] = currentLabel
          queue[tail] = n
          tail += 1
        }
      }
      if (x + 1 < W) {
        const n = idx + 1
        if (eroded[n] === 1 && labels[n] === 0) {
          labels[n] = currentLabel
          queue[tail] = n
          tail += 1
        }
      }
      if (y > 0) {
        const n = idx - W
        if (eroded[n] === 1 && labels[n] === 0) {
          labels[n] = currentLabel
          queue[tail] = n
          tail += 1
        }
      }
      if (y + 1 < H) {
        const n = idx + W
        if (eroded[n] === 1 && labels[n] === 0) {
          labels[n] = currentLabel
          queue[tail] = n
          tail += 1
        }
      }
    }
  }
  return { width: W, height: H, labels }
}

function regionErodedComponentIds(labeled: LabeledErodedGrid, context: RegionContext): Set<number> {
  const { width: W, height: H, labels } = labeled
  const box = boundingBox(context.projectedOuter)
  const minX = Math.max(0, Math.floor(box.minX))
  const maxX = Math.min(W - 1, Math.ceil(box.maxX))
  const minY = Math.max(0, Math.floor(box.minY))
  const maxY = Math.min(H - 1, Math.ceil(box.maxY))
  const found = new Set<number>()
  for (let y = minY; y <= maxY; y += 1) {
    const rowOffset = y * W
    for (let x = minX; x <= maxX; x += 1) {
      const lbl = labels[rowOffset + x]!
      if (lbl > 0 && pointInPolygon(x, y, context.projectedOuter)) {
        found.add(lbl)
      }
    }
  }
  return found
}

function buildCanonicalAdjacency(
  doc: SceneDocument,
  regions: readonly RegionContext[],
  activeFlags: ReadonlySet<string>,
): Map<string, Set<string>> {
  const adjacency = new Map<string, Set<string>>()
  const link = (from: string, to: string): void => {
    if (!adjacency.has(from)) adjacency.set(from, new Set())
    adjacency.get(from)!.add(to)
  }
  for (const { region } of regions) adjacency.set(region.id, new Set())

  for (let i = 0; i < regions.length; i += 1) {
    for (let j = i + 1; j < regions.length; j += 1) {
      const a = regions[i]!
      const b = regions[j]!
      if (a.region.tierId !== b.region.tierId) continue
      if (polygonsIntersectOrTouch(a.projectedOuter, b.projectedOuter)) {
        link(a.region.id, b.region.id)
        link(b.region.id, a.region.id)
      }
    }
  }

  for (const connector of doc.connectors) {
    if (!connector.bidirectional) continue
    if (connector.unlockFlag && !activeFlags.has(connector.unlockFlag)) continue
    if (!adjacency.has(connector.fromRegionId) || !adjacency.has(connector.toRegionId)) continue
    link(connector.fromRegionId, connector.toRegionId)
    link(connector.toRegionId, connector.fromRegionId)
  }

  return adjacency
}

function canonicalReachableRegions(
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  startRegionId: string,
): Set<string> {
  const visited = new Set<string>([startRegionId])
  const queue = [startRegionId]
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const current = queue[cursor]!
    for (const next of adjacency.get(current) ?? []) {
      if (visited.has(next)) continue
      visited.add(next)
      queue.push(next)
    }
  }
  return visited
}

function canonicalComponentMap(
  adjacency: ReadonlyMap<string, ReadonlySet<string>>,
  regions: readonly RegionContext[],
): Map<string, number> {
  const compByRegion = new Map<string, number>()
  let compId = 0
  for (const { region } of regions) {
    if (compByRegion.has(region.id)) continue
    compId += 1
    for (const member of canonicalReachableRegions(adjacency, region.id)) {
      compByRegion.set(member, compId)
    }
  }
  return compByRegion
}

/**
 * Compiles a SceneDocument into a runtime bundle. Returns a report; the bundle is
 * present only when the report is ok (fail-closed, SPEC 4.4).
 */
export function compileScene(doc: SceneDocument): { report: CompileReport; bundle: CompiledMapRuntimeBundle | null } {
  const errors: CompileError[] = []
  const warnings: CompileWarning[] = []
  const fail = (code: CompileErrorCode, message: string, subjectId?: string): void => {
    errors.push(subjectId !== undefined ? { code, message, subjectId } : { code, message })
  }

  const hashes = computeDomainHashes(doc)
  const { projection } = doc
  const bounds = { width: projection.canvas.width, height: projection.canvas.height }

  // --- 1. Document validation -------------------------------------------------
  if (doc.walkRegions.length === 0) fail('noWalkRegions', 'Scene has no walk regions')
  if (doc.actorProfiles.length === 0) fail('unknownActorProfile', 'Scene must define at least one actor profile')
  if (!Number.isFinite(projection.scale) || projection.scale <= 0) {
    fail('dimensionGuard', 'Projection scale must be positive and finite')
  }
  const uniqueGroups: readonly [string, readonly { readonly id: string }[]][] = [
    ['tier', doc.tiers],
    ['actorProfile', doc.actorProfiles],
    ['walkRegion', doc.walkRegions],
    ['walkHole', doc.walkHoles],
    ['staticBlocker', doc.staticBlockers],
    ['exclusionZone', doc.exclusionZones],
    ['connector', doc.connectors],
    ['spawn', doc.spawns],
    ['portal', doc.portals],
    ['requiredRoute', doc.requiredRoutes],
  ]
  for (const [kind, items] of uniqueGroups) {
    for (const dupId of collectDuplicateIds(items)) {
      fail('unknownReference', `Duplicate ${kind} id '${dupId}'`, dupId)
    }
  }

  for (const tier of doc.tiers) {
    const offset = projection.tierOffsets[tier.id]
    if (!offset || !Number.isFinite(offset.x) || !Number.isFinite(offset.y)) {
      fail('unknownReference', `Tier ${tier.id} has missing or non-finite projection offset`, tier.id)
    }
  }
  for (const profile of doc.actorProfiles) {
    if (
      !Number.isFinite(profile.footRadiusX) ||
      !Number.isFinite(profile.footRadiusY) ||
      !Number.isFinite(profile.plannerRadiusX) ||
      !Number.isFinite(profile.plannerRadiusY) ||
      profile.footRadiusX <= 0 ||
      profile.footRadiusY <= 0 ||
      profile.plannerRadiusX <= 0 ||
      profile.plannerRadiusY <= 0
    ) {
      fail('invalidPolygon', `Actor profile ${profile.id} has non-finite or non-positive footprint radius`, profile.id)
    }
  }
  for (const region of doc.walkRegions) {
    if (!tierOf(doc, region.tierId)) {
      fail('unknownReference', `Region ${region.id} references unknown tier ${region.tierId}`, region.id)
      continue
    }
    for (const violation of validatePolygon(region.outer, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `${region.id}: ${violation.message}`, region.id)
    }
    for (const violation of validatePolygon(projectPolygon(projection, region.outer, region.tierId), bounds)) {
      fail('invalidPolygon', `${region.id} (projected): ${violation.message}`, region.id)
    }
  }
  for (const hole of doc.walkHoles) {
    const region = regionById(doc, hole.regionId)
    if (!region) {
      fail('unknownReference', `Hole ${hole.id} references unknown region ${hole.regionId}`, hole.id)
      continue
    }
    for (const violation of validatePolygon(hole.poly, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `${hole.id}: ${violation.message}`, hole.id)
    }
    if (!polygonContainedIn(hole.poly, region.outer)) {
      fail('holeNotContained', `${hole.id}: hole must lie fully inside region ${region.id}`, hole.id)
    }
    const holeProjected = projectPolygon(projection, hole.poly, region.tierId)
    for (const violation of validatePolygon(holeProjected, bounds)) {
      fail('invalidPolygon', `${hole.id} (projected): ${violation.message}`, hole.id)
    }
  }
  for (const blocker of doc.staticBlockers) {
    if (!tierOf(doc, blocker.tierId)) {
      fail('unknownReference', `Static blocker ${blocker.id} references unknown tier ${blocker.tierId}`, blocker.id)
      continue
    }
    for (const violation of validatePolygon(blocker.poly, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `Static blocker ${blocker.id}: ${violation.message}`, blocker.id)
    }
    const projectedBlocker = projectPolygon(projection, blocker.poly, blocker.tierId)
    for (const violation of validatePolygon(projectedBlocker, bounds)) {
      const code: CompileErrorCode = violation.ruleId === 'outOfBounds' ? 'staticBlockerOutsideBounds' : 'invalidPolygon'
      fail(code, `Static blocker ${blocker.id} (projected): ${violation.message}`, blocker.id)
    }
  }
  for (const exclusion of doc.exclusionZones) {
    if (!tierOf(doc, exclusion.tierId)) {
      fail('unknownReference', `Exclusion ${exclusion.id} references unknown tier ${exclusion.tierId}`, exclusion.id)
      continue
    }
    for (const violation of validatePolygon(exclusion.poly, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `Exclusion ${exclusion.id}: ${violation.message}`, exclusion.id)
    }
    for (const violation of validatePolygon(projectPolygon(projection, exclusion.poly, exclusion.tierId), bounds)) {
      fail('invalidPolygon', `Exclusion ${exclusion.id} (projected): ${violation.message}`, exclusion.id)
    }
  }
  for (const connector of doc.connectors) {
    if (!connector.bidirectional) {
      fail(
        'unsupportedOneWayConnector',
        `Connector ${connector.id} has bidirectional=false, which is unsupported by R1 single-plane flattening`,
        connector.id,
      )
    }
    const fromRegion = regionById(doc, connector.fromRegionId)
    const toRegion = regionById(doc, connector.toRegionId)
    if (!fromRegion || !toRegion) {
      fail('unknownReference', `Connector ${connector.id} references unknown region`, connector.id)
      continue
    }
    if (fromRegion.tierId !== connector.tierFrom || toRegion.tierId !== connector.tierTo) {
      fail(
        'connectorTierMismatch',
        `Connector ${connector.id} tier endpoints do not match its regions`,
        connector.id,
      )
    }
    for (const violation of validatePolygon(connector.corridorPoly, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `${connector.id}: ${violation.message}`, connector.id)
    }
    const projectedCorridor = projectPolygon(projection, connector.corridorPoly, connector.tierFrom)
    for (const violation of validatePolygon(projectedCorridor, bounds)) {
      fail('invalidPolygon', `${connector.id} (projected): ${violation.message}`, connector.id)
    }
    if (!Number.isFinite(connector.entryAnchor.x) || !Number.isFinite(connector.entryAnchor.y)) {
      fail('connectorAnchorOutsideRegion', `Connector ${connector.id} entryAnchor has non-finite coordinates`, connector.id)
      continue
    }
    if (!Number.isFinite(connector.exitAnchor.x) || !Number.isFinite(connector.exitAnchor.y)) {
      fail('connectorAnchorOutsideRegion', `Connector ${connector.id} exitAnchor has non-finite coordinates`, connector.id)
      continue
    }
    const entryBlocked =
      !pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, fromRegion.outer) ||
      doc.walkHoles.some(
        (hole) => hole.regionId === fromRegion.id && pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, hole.poly),
      ) ||
      doc.staticBlockers.some(
        (blocker) => blocker.tierId === fromRegion.tierId && pointInPolygon(connector.entryAnchor.x, connector.entryAnchor.y, blocker.poly),
      )
    if (entryBlocked) {
      fail('connectorAnchorOutsideRegion', `Connector ${connector.id} entry anchor outside standable ${fromRegion.id}`, connector.id)
    }
    const exitBlocked =
      !pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, toRegion.outer) ||
      doc.walkHoles.some(
        (hole) => hole.regionId === toRegion.id && pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, hole.poly),
      ) ||
      doc.staticBlockers.some(
        (blocker) => blocker.tierId === toRegion.tierId && pointInPolygon(connector.exitAnchor.x, connector.exitAnchor.y, blocker.poly),
      )
    if (exitBlocked) {
      fail('connectorAnchorOutsideRegion', `Connector ${connector.id} exit anchor outside standable ${toRegion.id}`, connector.id)
    }
    if (tierOf(doc, fromRegion.tierId) && tierOf(doc, toRegion.tierId)) {
      const fromOuterProj = projectPolygon(projection, fromRegion.outer, fromRegion.tierId)
      const toOuterProj = projectPolygon(projection, toRegion.outer, toRegion.tierId)
      if (!polygonsIntersectOrTouch(projectedCorridor, fromOuterProj) || !polygonsIntersectOrTouch(projectedCorridor, toOuterProj)) {
        fail('connectorAnchorOutsideRegion', `Connector ${connector.id} corridor polygon does not attach to both endpoints`, connector.id)
      }
    }
  }
  for (const spawn of doc.spawns) {
    if (!Number.isFinite(spawn.point.x) || !Number.isFinite(spawn.point.y)) {
      fail('spawnOutsideWalk', `Spawn ${spawn.id} has non-finite coordinates`, spawn.id)
    }
    if (!tierOf(doc, spawn.tierId)) {
      fail('unknownReference', `Spawn ${spawn.id} references unknown tier ${spawn.tierId}`, spawn.id)
    }
    if (!actorProfileById(doc, spawn.actorProfileId)) {
      fail('unknownActorProfile', `Spawn ${spawn.id} references unknown actor profile ${spawn.actorProfileId}`, spawn.id)
    }
  }
  for (const portal of doc.portals) {
    if (!Number.isFinite(portal.targetSpawn.x) || !Number.isFinite(portal.targetSpawn.y)) {
      fail('portalTargetUnstandable', `Portal ${portal.id} targetSpawn has non-finite coordinates`, portal.id)
    }
    if (!tierOf(doc, portal.tierId)) {
      fail('unknownReference', `Portal ${portal.id} references unknown tier ${portal.tierId}`, portal.id)
      continue
    }
    if (portal.targetSceneId === doc.sceneId && !tierOf(doc, portal.targetTierId)) {
      fail('unknownReference', `Portal ${portal.id} targetTierId ${portal.targetTierId} not found in self scene`, portal.id)
    }
    if (!Number.isFinite(portal.safeFootprintRadius) || portal.safeFootprintRadius <= 0) {
      fail('portalOutsideWalk', `Portal ${portal.id} must declare a positive safeFootprintRadius`, portal.id)
    }
    for (const violation of validatePolygon(portal.poly, bounds, { skipBounds: true })) {
      fail('invalidPolygon', `Portal ${portal.id}: ${violation.message}`, portal.id)
    }
    for (const violation of validatePolygon(projectPolygon(projection, portal.poly, portal.tierId), bounds)) {
      fail('invalidPolygon', `Portal ${portal.id} (projected): ${violation.message}`, portal.id)
    }
  }
  for (const route of doc.requiredRoutes) {
    if (
      !Number.isFinite(route.from.point.x) ||
      !Number.isFinite(route.from.point.y) ||
      !Number.isFinite(route.to.point.x) ||
      !Number.isFinite(route.to.point.y)
    ) {
      fail('requiredRouteUnreachable', `Required route ${route.id} has non-finite endpoint coordinates`, route.id)
    }
    if (!tierOf(doc, route.from.tierId) || !tierOf(doc, route.to.tierId)) {
      fail('unknownReference', `Required route ${route.id} references unknown tier`, route.id)
    }
    if (!actorProfileById(doc, route.actorProfileId)) {
      fail('unknownActorProfile', `Required route ${route.id} references unknown actor profile ${route.actorProfileId}`, route.id)
    }
  }

  // --- 2. Dimension guard (R0 F-03) ------------------------------------------
  if (
    !Number.isInteger(bounds.width) ||
    !Number.isInteger(bounds.height) ||
    bounds.width < RUNTIME_BORDER_MARGIN_PX * 2 ||
    bounds.height < RUNTIME_BORDER_MARGIN_PX * 2
  ) {
    fail('dimensionGuard', 'Canvas dimensions must be integers >= the runtime 48px border margin')
  }

  if (errors.length > 0) {
    return { report: { ok: false, errors, warnings, reachability: null, walkHash: hashes.walk }, bundle: null }
  }

  // --- 3. Build projected surfaces & obstacles per condition state ------------
  const regionContexts: RegionContext[] = doc.walkRegions.map((region) => ({
    region,
    projectedOuter: projectPolygon(projection, region.outer, region.tierId),
  }))
  const baseRegionSurfaces: NavSurfaceDef[] = regionContexts.map(({ region, projectedOuter }) => ({
    id: `walk_${region.id}`,
    points: projectedOuter,
    provenance: region.id,
  }))

  const nonBorderObstacles: NonBorderObstacle[] = []
  const obstacles: NavSurfaceDef[] = []
  for (const hole of doc.walkHoles) {
    const region = regionById(doc, hole.regionId)
    if (!region) continue
    const projectedPoints = projectPolygon(projection, hole.poly, region.tierId)
    obstacles.push({
      id: `hole_${hole.id}`,
      points: projectedPoints,
      provenance: hole.id,
    })
    nonBorderObstacles.push({
      id: `hole_${hole.id}`,
      tierId: region.tierId,
      provenance: hole.id,
      projectedPoints,
    })
  }

  const compiledStaticBlockers: CompiledPrimitive[] = []
  for (const blocker of doc.staticBlockers) {
    const projectedPoints = projectPolygon(projection, blocker.poly, blocker.tierId)
    const id = `blocker_${blocker.id}`
    const provenance = `blocker:${blocker.id}`
    compiledStaticBlockers.push({ id, points: projectedPoints, provenance })
    obstacles.push({ id, points: projectedPoints, provenance })
    nonBorderObstacles.push({ id, tierId: blocker.tierId, provenance, projectedPoints })
  }

  const W = bounds.width
  const H = bounds.height
  const M = RUNTIME_BORDER_MARGIN_PX
  const borderRects: readonly { id: string; points: readonly McsPoint[] }[] = [
    { id: 'border_top', points: [{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: M }, { x: 0, y: M }] },
    { id: 'border_bottom', points: [{ x: 0, y: H - M }, { x: W, y: H - M }, { x: W, y: H }, { x: 0, y: H }] },
    { id: 'border_left', points: [{ x: 0, y: 0 }, { x: M, y: 0 }, { x: M, y: H }, { x: 0, y: H }] },
    { id: 'border_right', points: [{ x: W - M, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: W - M, y: H }] },
  ]
  for (const rect of borderRects) obstacles.push({ id: rect.id, points: rect.points, provenance: 'borderMargin' })

  const connectorsByFlag = (activeFlags: ReadonlySet<string>): CompiledPrimitive[] =>
    doc.connectors
      .filter((connector) => !connector.unlockFlag || activeFlags.has(connector.unlockFlag))
      .map((connector: TierConnectorDef) => ({
        id: `corridor_${connector.id}`,
        points: projectPolygon(projection, connector.corridorPoly, connector.tierFrom),
        provenance: connector.id,
      }))

  const kernelCache = new Map<string, NavKernel>()
  const getKernel = (profileId: string, activeFlags: ReadonlySet<string>): NavKernel => {
    const flagKey = [...activeFlags].sort().join(',')
    const cacheKey = `${profileId}::${flagKey}`
    const cached = kernelCache.get(cacheKey)
    if (cached) return cached
    const profile = actorProfileById(doc, profileId)!
    const activeCorridors = connectorsByFlag(activeFlags)
    const surfaces: NavSurfaceDef[] = [
      ...baseRegionSurfaces,
      ...activeCorridors.map((c) => ({ id: c.id, points: c.points, provenance: c.provenance })),
    ]
    const navGeometry: NavGeometry = {
      width: bounds.width,
      height: bounds.height,
      surfaces,
      obstacles,
      actorFoot: { radiusX: profile.footRadiusX, radiusY: profile.footRadiusY },
      plannerFoot: { radiusX: profile.plannerRadiusX, radiusY: profile.plannerRadiusY },
      gridSize: 16,
    }
    const created = createNavKernel(navGeometry)
    kernelCache.set(cacheKey, created)
    return created
  }

  const baseFlags = new Set<string>()
  const baseCorridors = connectorsByFlag(baseFlags)
  const defaultProfile = doc.actorProfiles[0]!
  const primaryProfile =
    (doc.spawns[0] ? actorProfileById(doc, doc.spawns[0].actorProfileId) : undefined) ?? defaultProfile

  const pointOnDeclaredTierWalk = (point: McsPoint, tierId: string): boolean =>
    doc.walkRegions.some(
      (region) =>
        region.tierId === tierId &&
        pointInPolygon(point.x, point.y, region.outer) &&
        !doc.walkHoles.some((hole) => hole.regionId === region.id && pointInPolygon(point.x, point.y, hole.poly)),
    ) &&
    !doc.staticBlockers.some(
      (blocker) => blocker.tierId === tierId && pointInPolygon(point.x, point.y, blocker.poly),
    )

  // --- 4. Spawns, portals, and unconditional required routes ------------------
  const compiledSpawns: CompiledSpawn[] = []
  for (const spawn of doc.spawns) {
    const projected = projectPoint(projection, { point: spawn.point, tierId: spawn.tierId })
    const spawnKernel = getKernel(spawn.actorProfileId, baseFlags)
    if (!pointOnDeclaredTierWalk(spawn.point, spawn.tierId) || !spawnKernel.canStand(projected)) {
      fail('spawnOutsideWalk', `Spawn ${spawn.id} is not on usable walk surface of tier ${spawn.tierId}`, spawn.id)
    }
    compiledSpawns.push({ id: spawn.id, actorProfileId: spawn.actorProfileId, projected })
  }

  for (const connector of doc.connectors) {
    const connFlags = connector.unlockFlag ? new Set<string>([connector.unlockFlag]) : baseFlags
    const connKernel = getKernel(primaryProfile.id, connFlags)
    const entryProj = projectPoint(projection, { point: connector.entryAnchor, tierId: connector.tierFrom })
    const exitProj = projectPoint(projection, { point: connector.exitAnchor, tierId: connector.tierTo })
    if (!connKernel.canStand(entryProj)) {
      fail(
        'connectorAnchorOutsideRegion',
        `Connector ${connector.id} entry anchor is not on usable standable surface (check wall/border margin)`,
        connector.id,
      )
    }
    if (!connKernel.canStand(exitProj)) {
      fail(
        'connectorAnchorOutsideRegion',
        `Connector ${connector.id} exit anchor is not on usable standable surface (check wall/border margin)`,
        connector.id,
      )
    }
  }

  const basePrimaryKernel = getKernel(primaryProfile.id, baseFlags)
  const compiledPortals: CompiledPortal[] = []
  for (const portal of doc.portals) {
    const centerWorld = polygonCentroid(portal.poly)
    const polyProjected = projectPolygon(projection, portal.poly, portal.tierId)
    const centerProjected = polygonCentroid(polyProjected)
    const box = boundingBox(polyProjected)
    if (!pointOnDeclaredTierWalk(centerWorld, portal.tierId) || !basePrimaryKernel.canStand(centerProjected)) {
      fail('portalOutsideWalk', `Portal ${portal.id} center is not on usable walk surface of tier ${portal.tierId}`, portal.id)
    }
    const targetSpawnProjected =
      portal.targetSceneId === doc.sceneId
        ? projectPoint(projection, { point: portal.targetSpawn, tierId: portal.targetTierId })
        : portal.targetSpawn
    if (portal.targetSceneId === doc.sceneId) {
      if (
        !pointOnDeclaredTierWalk(portal.targetSpawn, portal.targetTierId) ||
        !hasSafeSpawnClearance(
          basePrimaryKernel,
          targetSpawnProjected,
          portal.safeFootprintRadius,
          primaryProfile.footRadiusX,
          primaryProfile.footRadiusY,
        )
      ) {
        fail('portalTargetUnstandable', `Portal ${portal.id} targetSpawn lacks safe clearance on tier ${portal.targetTierId}`, portal.id)
      }
      if (portal.bidirectional) {
        const hasReturn = doc.portals.some(
          (candidate) =>
            candidate.id === portal.targetConnectorId &&
            candidate.targetSceneId === doc.sceneId &&
            candidate.bidirectional &&
            candidate.targetConnectorId === portal.id,
        )
        if (!hasReturn) {
          fail(
            'portalOutsideWalk',
            `Bidirectional self-scene portal ${portal.id} lacks reciprocal portal '${portal.targetConnectorId}'`,
            portal.id,
          )
        }
      }
    }
    compiledPortals.push({
      id: portal.id,
      label: portal.label,
      centerProjected,
      polyProjected,
      boundsProjected: {
        x: Math.round(box.minX),
        y: Math.round(box.minY),
        width: Math.max(1, Math.round(box.maxX - box.minX)),
        height: Math.max(1, Math.round(box.maxY - box.minY)),
      },
      targetSceneId: portal.targetSceneId,
      targetConnectorId: portal.targetConnectorId,
      targetSpawnWorld: portal.targetSpawn,
      targetSpawnProjected,
      targetTierId: portal.targetTierId,
      targetFacing: portal.targetFacing,
      safeFootprintRadius: portal.safeFootprintRadius,
      ...(portal.requiredStoryFlag ? { requiredStoryFlag: portal.requiredStoryFlag } : {}),
      bidirectional: portal.bidirectional,
    })
  }

  const routes: CompiledRoute[] = []
  for (const route of doc.requiredRoutes) {
    if (route.worldCondition) continue
    const fromProjected = projectPoint(projection, route.from)
    const toProjected = projectPoint(projection, route.to)
    const endpointsOnTier =
      pointOnDeclaredTierWalk(route.from.point, route.from.tierId) &&
      pointOnDeclaredTierWalk(route.to.point, route.to.tierId)
    if (!endpointsOnTier) {
      fail(
        'requiredRouteUnreachable',
        `Required route ${route.id} endpoints must lie on walk regions of their declared tiers`,
        route.id,
      )
    }
    const routeKernel = getKernel(route.actorProfileId, baseFlags)
    const kernelRoute = routeKernel.findRoute(fromProjected, toProjected)
    if (route.mustBeReachable && kernelRoute.length === 0) {
      fail('requiredRouteUnreachable', `Required route ${route.id} has no kernel path`, route.id)
    }
    routes.push({
      id: route.id,
      actorProfileId: route.actorProfileId,
      fromProjected,
      toProjected,
      mustBeReachable: route.mustBeReachable,
      kernelRoute,
    })
  }

  // --- 5. Reachability isomorphism in base & conditional states (ADR-004) -----
  const primarySpawn = doc.spawns[0]
  const primaryCompiledSpawn = compiledSpawns[0]
  const primarySpawnRegion = primarySpawn
    ? doc.walkRegions.find(
        (region) =>
          region.tierId === primarySpawn.tierId &&
          pointInPolygon(primarySpawn.point.x, primarySpawn.point.y, region.outer),
      )
    : undefined

  if (primarySpawn && primaryCompiledSpawn && !primarySpawnRegion) {
    fail('spawnOutsideWalk', `Spawn ${primarySpawn.id} not inside any walk region on its tier`, primarySpawn.id)
  }

  const profileIdsToVerify = [...new Set([defaultProfile.id, ...doc.spawns.map((s) => s.actorProfileId)])]

  const evaluateReachability = (
    activeFlags: ReadonlySet<string>,
    label: string,
    subjectId?: string,
  ): ReachabilityReport | null => {
    const anchorRegion = primarySpawnRegion ?? doc.walkRegions[0]
    if (!anchorRegion) return null
    const adjacency = buildCanonicalAdjacency(doc, regionContexts, activeFlags)
    const canonical = canonicalReachableRegions(adjacency, anchorRegion.id)
    const canonComp = canonicalComponentMap(adjacency, regionContexts)

    let reportCompiled = new Set<string>()
    let isomorphic = true

    for (const profileId of profileIdsToVerify) {
      const profileKernel = getKernel(profileId, activeFlags)
      const labeled = labelErodedComponents(profileKernel)
      const erodedByRegion = new Map<string, Set<number>>()
      for (const ctx of regionContexts) {
        erodedByRegion.set(ctx.region.id, regionErodedComponentIds(labeled, ctx))
      }

      const sharesAnyLabel = (a: Set<number>, b: Set<number>): boolean => {
        for (const id of a) {
          if (b.has(id)) return true
        }
        return false
      }

      let profileIso = true
      for (const ctx of regionContexts) {
        if ((erodedByRegion.get(ctx.region.id)?.size ?? 0) !== 1) profileIso = false
      }
      for (let i = 0; i < regionContexts.length; i += 1) {
        const ra = regionContexts[i]!.region.id
        const compA = canonComp.get(ra)
        const labelsA = erodedByRegion.get(ra) ?? new Set<number>()
        for (let j = i + 1; j < regionContexts.length; j += 1) {
          const rb = regionContexts[j]!.region.id
          const compB = canonComp.get(rb)
          const labelsB = erodedByRegion.get(rb) ?? new Set<number>()
          const sameCanon = compA === compB
          const sameEroded = sharesAnyLabel(labelsA, labelsB)
          if (sameCanon !== sameEroded) {
            profileIso = false
            break
          }
        }
        if (!profileIso) break
      }

      if (profileId === (primarySpawn?.actorProfileId ?? defaultProfile.id)) {
        if (primaryCompiledSpawn) {
          const sx = Math.round(primaryCompiledSpawn.projected.x)
          const sy = Math.round(primaryCompiledSpawn.projected.y)
          const startLbl =
            sx >= 0 && sx < labeled.width && sy >= 0 && sy < labeled.height
              ? labeled.labels[sy * labeled.width + sx]!
              : 0
          if (startLbl > 0) {
            reportCompiled = new Set(
              regionContexts
                .filter((ctx) => erodedByRegion.get(ctx.region.id)?.has(startLbl))
                .map((ctx) => ctx.region.id),
            )
          }
        } else {
          const anchorLabels = erodedByRegion.get(anchorRegion.id) ?? new Set<number>()
          reportCompiled = new Set(
            regionContexts
              .filter((ctx) => sharesAnyLabel(erodedByRegion.get(ctx.region.id) ?? new Set(), anchorLabels))
              .map((ctx) => ctx.region.id),
          )
        }
        if (
          canonical.size !== reportCompiled.size ||
          ![...canonical].every((id) => reportCompiled.has(id))
        ) {
          profileIso = false
        }
      }

      if (!profileIso) isomorphic = false
    }

    if (!isomorphic) {
      fail(
        'reachabilityIsomorphism',
        `${label} topology differs between canonical and compiled eroded component graphs`,
        subjectId,
      )
    }
    return { canonical: [...canonical].sort(), compiled: [...reportCompiled].sort(), isomorphic }
  }

  const reachability = evaluateReachability(baseFlags, 'Compiled projected graph')

  // --- 6. Conditional connectivity & required routes (S-03 / R1 #6) -----------
  const conditionFlagSet = new Set<string>()
  for (const connector of doc.connectors) {
    if (connector.unlockFlag) conditionFlagSet.add(connector.unlockFlag)
  }
  for (const route of doc.requiredRoutes) {
    if (route.worldCondition) conditionFlagSet.add(route.worldCondition)
  }

  const conditionalStates: CompiledConditionalState[] = []
  for (const flag of [...conditionFlagSet].sort()) {
    const activeFlags = new Set<string>([flag])
    const enabledConnectorIds = doc.connectors
      .filter((c) => c.unlockFlag === flag)
      .map((c) => c.id)

    const condReachability = evaluateReachability(activeFlags, `Conditional state '${flag}'`, flag)

    const condRoutes: CompiledRoute[] = []
    for (const route of doc.requiredRoutes) {
      if (route.worldCondition !== flag) continue
      const fromProjected = projectPoint(projection, route.from)
      const toProjected = projectPoint(projection, route.to)

      // Locked base check: conditional routes must remain unreachable while the condition flag is locked.
      if (route.mustBeReachable) {
        const lockedKernel = getKernel(route.actorProfileId, baseFlags)
        const lockedPath = lockedKernel.findRoute(fromProjected, toProjected)
        if (lockedPath.length > 0) {
          fail(
            'conditionalStateMismatch',
            `Conditional route ${route.id} is already reachable while '${flag}' is locked`,
            route.id,
          )
        }
      }

      if (
        !pointOnDeclaredTierWalk(route.from.point, route.from.tierId) ||
        !pointOnDeclaredTierWalk(route.to.point, route.to.tierId)
      ) {
        fail(
          'requiredRouteUnreachable',
          `Conditional route ${route.id} endpoints must lie on walk regions of their declared tiers`,
          route.id,
        )
      }

      const unlockedKernel = getKernel(route.actorProfileId, activeFlags)
      const unlockedPath = unlockedKernel.findRoute(fromProjected, toProjected)
      if (route.mustBeReachable && unlockedPath.length === 0) {
        fail(
          'requiredRouteUnreachable',
          `Conditional route ${route.id} remains unreachable when '${flag}' is active`,
          route.id,
        )
      }
      const compiledCondRoute: CompiledRoute = {
        id: route.id,
        actorProfileId: route.actorProfileId,
        fromProjected,
        toProjected,
        mustBeReachable: route.mustBeReachable,
        worldCondition: flag,
        kernelRoute: unlockedPath,
      }
      condRoutes.push(compiledCondRoute)
      routes.push(compiledCondRoute)
    }

    conditionalStates.push({
      conditionFlag: flag,
      enabledConnectorIds,
      reachability: condReachability,
      routes: condRoutes,
    })
  }

  // --- 7. Spatial QA checks (R0 F-02 thinObstacle fail-closed + L4 & L5) -----
  const maxCardinalGap = Math.max(
    ...doc.actorProfiles.map((p) => Math.max(p.footRadiusX, p.footRadiusY)),
  )
  const minObstaclePx = Math.max(6, Math.ceil(maxCardinalGap + 1))
  for (const obstacle of nonBorderObstacles) {
    if (hasThinObstacleSection(obstacle.projectedPoints, minObstaclePx)) {
      fail(
        'thinObstacle',
        `Obstacle ${obstacle.id} has section < ${minObstaclePx}px - diagonal leak risk in production 5-point sampling (R0 F-02)`,
        obstacle.id,
      )
    }
  }

  const plannerCorridorThreshold = Math.max(38, 2 * defaultProfile.plannerRadiusX + 16)
  for (const connector of doc.connectors) {
    const projectedCorridor = projectPolygon(projection, connector.corridorPoly, connector.tierFrom)
    const fromRegion = regionById(doc, connector.fromRegionId)!
    const toRegion = regionById(doc, connector.toRegionId)!
    const fromOuterProj = projectPolygon(projection, fromRegion.outer, fromRegion.tierId)
    const toOuterProj = projectPolygon(projection, toRegion.outer, toRegion.tierId)
    const entryProj = projectPoint(projection, { point: connector.entryAnchor, tierId: connector.tierFrom })
    const exitProj = projectPoint(projection, { point: connector.exitAnchor, tierId: connector.tierTo })
    const thickness = corridorProjectedWidth(projectedCorridor, fromOuterProj, toOuterProj, entryProj, exitProj)
    if (thickness < plannerCorridorThreshold) {
      warnings.push({
        code: 'narrowCorridorL4',
        message: `Connector ${connector.id} estimated thickness ${thickness.toFixed(1)}px < L4 recommended ${plannerCorridorThreshold}px`,
        subjectId: connector.id,
      })
    }
  }

  for (let i = 0; i < nonBorderObstacles.length; i += 1) {
    for (let j = i + 1; j < nonBorderObstacles.length; j += 1) {
      const a = nonBorderObstacles[i]!
      const b = nonBorderObstacles[j]!
      const gap = minimumDistanceBetweenPolygons(a.projectedPoints, b.projectedPoints)
      if (gap >= 8 && gap < 56) {
        warnings.push({
          code: 'antiWedgeGapL5',
          message: `Gap between ${a.provenance} and ${b.provenance} is ${gap.toFixed(1)}px (inside L5 anti-wedge band 8-56px)`,
          subjectId: `${a.provenance}|${b.provenance}`,
        })
      }
    }
  }

  // --- 8. Assemble immutable bundle (fail-closed) -----------------------------
  if (errors.length > 0) {
    return { report: { ok: false, errors, warnings, reachability, walkHash: hashes.walk }, bundle: null }
  }

  const baseWalkSurfaces: CompiledPrimitive[] = [
    ...baseRegionSurfaces.map((s) => ({ id: s.id, points: s.points, provenance: s.provenance })),
    ...baseCorridors,
  ]
  const conditionalCorridors = doc.connectors
    .filter((connector) => Boolean(connector.unlockFlag))
    .map((connector) => ({
      id: `corridor_${connector.id}`,
      points: projectPolygon(projection, connector.corridorPoly, connector.tierFrom),
      provenance: connector.id,
      unlockFlag: connector.unlockFlag!,
    }))
  const compileReport: CompileReport = {
    ok: true,
    errors: [],
    warnings,
    reachability,
    walkHash: hashes.walk,
  }
  const bundle: CompiledMapRuntimeBundle = {
    schemaVersion: '1.0.0-mcs',
    sceneId: doc.sceneId,
    publishRevision: `r${doc.revision}-${hashes.walk.slice(0, 12)}-${hashes.projection.slice(0, 8)}`,
    zoneWidth: bounds.width,
    zoneHeight: bounds.height,
    projectionRef: `${projection.projectionId}@v${projection.version}`,
    worldGeometry: {
      tiers: doc.tiers.map((tier) => ({ id: tier.id, elevationUnits: tier.elevationUnits })),
      projectionScale: projection.scale,
      tierOffsets: projection.tierOffsets,
      projectedWalkSurfaces: baseWalkSurfaces,
      projectedObstacles: obstacles.map((obstacle) => ({
        id: obstacle.id,
        points: obstacle.points,
        provenance: obstacle.provenance,
      })),
      connectorCorridors: baseCorridors,
      conditionalCorridors,
      actorProfiles: doc.actorProfiles.map((profile) => ({
        id: profile.id,
        actorFoot: { radiusX: profile.footRadiusX, radiusY: profile.footRadiusY },
        plannerFoot: { radiusX: profile.plannerRadiusX, radiusY: profile.plannerRadiusY },
      })),
    },
    spawns: compiledSpawns,
    portals: compiledPortals,
    staticBlockers: compiledStaticBlockers,
    requiredRoutes: routes,
    conditionalStates,
    sourceHashes: { walk: hashes.walk, projection: hashes.projection, art: hashes.art },
    validationReportHash: sha256Hex(
      stableStringify({ errors, warnings, reachability, routes: routes.map((r) => r.id) }),
    ),
    compileReport,
  }

  return { report: compileReport, bundle }
}

/**
 * Builds a NavKernel snapshot from a compiled bundle for a specific actor profile and
 * active conditional flags (shared authority across compiler, authoring preview, and Phaser).
 */
export function createBundleNavKernel(
  bundle: CompiledMapRuntimeBundle,
  options?: { readonly profileId?: string; readonly activeFlags?: ReadonlySet<string> },
): NavKernel | null {
  const profile = options?.profileId
    ? bundle.worldGeometry.actorProfiles.find((p) => p.id === options.profileId) ??
      bundle.worldGeometry.actorProfiles[0]
    : bundle.worldGeometry.actorProfiles[0]
  if (!profile) return null
  const activeFlags = options?.activeFlags
  const extraSurfaces: NavSurfaceDef[] =
    activeFlags && activeFlags.size > 0
      ? bundle.worldGeometry.conditionalCorridors
          .filter((c) => activeFlags.has(c.unlockFlag))
          .map((c) => ({ id: c.id, points: c.points, provenance: c.provenance }))
      : []
  return createNavKernel({
    width: bundle.zoneWidth,
    height: bundle.zoneHeight,
    surfaces: [
      ...bundle.worldGeometry.projectedWalkSurfaces.map((s) => ({
        id: s.id,
        points: s.points,
        provenance: s.provenance,
      })),
      ...extraSurfaces,
    ],
    obstacles: bundle.worldGeometry.projectedObstacles.map((o) => ({
      id: o.id,
      points: o.points,
      provenance: o.provenance,
    })),
    actorFoot: profile.actorFoot,
    plannerFoot: profile.plannerFoot,
    gridSize: 16,
  })
}

/**
 * Resolves a portal's destination world coordinates into the target bundle's projected
 * single-plane coordinates using the target bundle's scale and tier offset.
 */
export function resolvePortalTargetSpawnProjected(
  portal: CompiledPortal,
  targetBundle: CompiledMapRuntimeBundle,
): McsPoint {
  const offset = targetBundle.worldGeometry.tierOffsets[portal.targetTierId] ?? { x: 0, y: 0 }
  const scale = targetBundle.worldGeometry.projectionScale
  return {
    x: Math.round((portal.targetSpawnWorld.x * scale + offset.x) * 100) / 100,
    y: Math.round((portal.targetSpawnWorld.y * scale + offset.y) * 100) / 100,
  }
}

/**
 * Validates cross-scene portal target contracts across a set of compiled bundles
 * (SPEC 9.5, R1 #7): target bundle must exist, targetSpawn must be standable with
 * safeFootprintRadius clearance, and bidirectional portals require a reciprocal return portal.
 */
export function validateCrossScenePortalContracts(
  bundlesBySceneId: ReadonlyMap<string, CompiledMapRuntimeBundle>,
): readonly CompileError[] {
  const errors: CompileError[] = []
  const targetKernelCache = new Map<string, NavKernel>()

  const getTargetKernel = (bundle: CompiledMapRuntimeBundle): NavKernel => {
    const existing = targetKernelCache.get(bundle.sceneId)
    if (existing) return existing
    const profileId = bundle.spawns[0]?.actorProfileId ?? bundle.worldGeometry.actorProfiles[0]?.id
    const kernel = createBundleNavKernel(bundle, profileId ? { profileId } : undefined)!
    targetKernelCache.set(bundle.sceneId, kernel)
    return kernel
  }

  for (const sourceBundle of bundlesBySceneId.values()) {
    for (const portal of sourceBundle.portals) {
      const targetBundle = bundlesBySceneId.get(portal.targetSceneId)
      if (!targetBundle) {
        errors.push({
          code: 'unknownReference',
          subjectId: portal.id,
          message: `Portal ${portal.id} targets missing scene '${portal.targetSceneId}'`,
        })
        continue
      }
      if (!targetBundle.worldGeometry.tiers.some((t) => t.id === portal.targetTierId)) {
        errors.push({
          code: 'unknownReference',
          subjectId: portal.id,
          message: `Portal ${portal.id} targets unknown tier '${portal.targetTierId}' in scene '${targetBundle.sceneId}'`,
        })
        continue
      }
      const targetKernel = getTargetKernel(targetBundle)
      const pt = resolvePortalTargetSpawnProjected(portal, targetBundle)
      const targetProfileId = targetBundle.spawns[0]?.actorProfileId
      const profile =
        (targetProfileId
          ? targetBundle.worldGeometry.actorProfiles.find((p) => p.id === targetProfileId)
          : undefined) ?? targetBundle.worldGeometry.actorProfiles[0]!
      if (
        !hasSafeSpawnClearance(
          targetKernel,
          pt,
          portal.safeFootprintRadius,
          profile.actorFoot.radiusX,
          profile.actorFoot.radiusY,
        )
      ) {
        errors.push({
          code: 'portalTargetUnstandable',
          subjectId: portal.id,
          message: `Portal ${portal.id} targetSpawn (${pt.x}, ${pt.y}) in '${targetBundle.sceneId}' lacks safeFootprintRadius ${portal.safeFootprintRadius}px`,
        })
        continue
      }
      if (portal.bidirectional) {
        const hasReturn = targetBundle.portals.some(
          (candidate) =>
            candidate.id === portal.targetConnectorId &&
            candidate.targetSceneId === sourceBundle.sceneId &&
            candidate.bidirectional &&
            candidate.targetConnectorId === portal.id,
        )
        if (!hasReturn) {
          errors.push({
            code: 'portalOutsideWalk',
            subjectId: portal.id,
            message: `Bidirectional portal ${portal.id} lacks reciprocal portal '${portal.targetConnectorId}' from '${targetBundle.sceneId}' back to '${sourceBundle.sceneId}'`,
          })
        }
      }
    }
  }

  return errors
}
