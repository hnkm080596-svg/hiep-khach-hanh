// Parity harness (R0 ADR-003, amendment S-02, SPEC section 14 R1): real production
// authority functions execute against compiled synthetic geometry via studio injection:
//   - Far-field consensus + near-boundary band bound + real movePlayer route traversal
//   - R0 F-03 dimension whitelist guard verification
//   - Static blocker denial parity with untouched user walk source
//   - Formal visual art-swap invariance / anti-dual-authority oracle
//   - Real 2-zone bidirectional portal gating + safe-spawn landing via usePortal()

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getWorldZone,
  has25dGroundForZone,
  registerProductionZone,
} from '@/core/world/WorldZoneRegistry'
import {
  STARTER_ZONE_DEF,
  STARTER_ZONE_GROUND_MANIFEST,
  STARTER_ZONE_ID,
} from '@/data/maps/starterZoneManifest'

registerProductionZone(STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST)
import { compileScene } from '../src/compiler/compile'
import { createNavKernel, type NavGeometry, type NavSurfaceDef } from '../src/geometry/kernel'
import { distancePointToPolygon } from '../src/geometry/primitives'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
  SYNTHETIC_ANNEX_SCENE_ID,
  SYNTHETIC_CANVAS,
} from '../fixtures/syntheticSpike'
import {
  createVisualBackdrop,
  freezeEditableSceneDocument,
  toEditableSceneDocument,
} from '../src/domain/sceneDocument'
import { buildProductionShapes } from '../src/adapters/world-runtime/productionShapes'
import { registerSyntheticZone, unregisterSyntheticZone } from '../src/adapters/world-runtime/testInjection'
import {
  advancePreviewStep,
  McsWorldRuntimeBridge,
  SAFE_MOVE_STEP_PX,
  walkRouteThroughProduction,
} from '../src/adapters/world-runtime/provider'

const doc = createSyntheticSpikeDocument()
const compiled = compileScene(doc)
const bundle = compiled.bundle!
const { zoneDef, manifestDef } = buildProductionShapes(bundle)
const ZONE_ID = bundle.sceneId

const annexDoc = createSyntheticAnnexDocument()
const annexCompiled = compileScene(annexDoc)
const annexShapes = buildProductionShapes(annexCompiled.bundle!)
const ANNEX_ID = annexCompiled.bundle!.sceneId

const humanProfile = bundle.worldGeometry.actorProfiles[0]!
const kernel = createNavKernel({
  width: SYNTHETIC_CANVAS.width,
  height: SYNTHETIC_CANVAS.height,
  surfaces: bundle.worldGeometry.projectedWalkSurfaces.map((p) => ({
    id: p.id,
    provenance: p.provenance,
    points: p.points,
  })),
  obstacles: bundle.worldGeometry.projectedObstacles.map((p) => ({
    id: p.id,
    provenance: p.provenance,
    points: p.points,
  })),
  actorFoot: { radiusX: humanProfile.actorFoot.radiusX, radiusY: humanProfile.actorFoot.radiusY },
  plannerFoot: { radiusX: humanProfile.plannerFoot.radiusX, radiusY: humanProfile.plannerFoot.radiusY },
  gridSize: 16,
} satisfies NavGeometry)

function distanceToNearestBoundary(point: { x: number; y: number }): number {
  const surfaces: NavSurfaceDef[] = bundle.worldGeometry.projectedWalkSurfaces.map((p) => ({
    id: p.id,
    provenance: p.provenance,
    points: p.points,
  }))
  const obstacles: NavSurfaceDef[] = bundle.worldGeometry.projectedObstacles.map((p) => ({
    id: p.id,
    provenance: p.provenance,
    points: p.points,
  }))
  let min = Number.POSITIVE_INFINITY
  for (const surface of surfaces) min = Math.min(min, distancePointToPolygon(point, surface.points))
  for (const obstacle of obstacles) min = Math.min(min, distancePointToPolygon(point, obstacle.points))
  return min
}

const FAR_FIELD_PX = humanProfile.plannerFoot.radiusX + 2

describe('parity: real production authority on compiled synthetic geometry', () => {
  beforeEach(() => {
    registerSyntheticZone({ zoneId: ZONE_ID, zoneDef, manifestDef })
    registerSyntheticZone({
      zoneId: ANNEX_ID,
      zoneDef: annexShapes.zoneDef,
      manifestDef: annexShapes.manifestDef,
    })
  })
  afterEach(() => {
    unregisterSyntheticZone(ZONE_ID)
    unregisterSyntheticZone(ANNEX_ID)
  })

  it('compiled bundle satisfies production dimension whitelist guard (R0 F-03)', () => {
    expect(compiled.report.ok).toBe(true)
    expect(manifestDef.sourceWidth).toBe(zoneDef.width)
    expect(manifestDef.sourceHeight).toBe(zoneDef.height)
    expect(has25dGroundForZone(zoneDef)).toBe(true)
    // Negative guard: mismatched non-whitelisted zone dimensions silently bypass 25D polygons.
    expect(has25dGroundForZone({ id: zoneDef.id, width: 1111, height: 777 })).toBe(false)
  })

  it('far-field consensus: kernel canStand == production isZonePointBlocked away from boundaries', () => {
    const bridge = new McsWorldRuntimeBridge(zoneDef)
    let farFieldSamples = 0
    let farFieldMismatches = 0
    let boundarySamples = 0
    let boundaryDivergences = 0
    const STEP = 3
    for (let y = 26; y < SYNTHETIC_CANVAS.height - 26; y += STEP) {
      for (let x = 26; x < SYNTHETIC_CANVAS.width - 26; x += STEP) {
        const point = { x, y }
        const kernelAllows = kernel.canStand(point)
        const productionAllows = bridge.canStand(point)
        if (distanceToNearestBoundary(point) >= FAR_FIELD_PX) {
          farFieldSamples += 1
          if (kernelAllows !== productionAllows) farFieldMismatches += 1
        } else {
          boundarySamples += 1
          if (kernelAllows !== productionAllows) boundaryDivergences += 1
        }
      }
    }
    expect(farFieldSamples).toBeGreaterThan(10000)
    expect(farFieldMismatches).toBe(0)
    expect(boundaryDivergences / Math.max(1, boundarySamples)).toBeLessThan(0.35)
  })

  it('real movePlayer traverses required route through ramp into terrace garden', () => {
    const bridge = new McsWorldRuntimeBridge(zoneDef)
    const route = bundle.requiredRoutes.find((r) => r.id === 'courtyard_to_garden')!
    expect(route.kernelRoute.length).toBeGreaterThan(0)
    const result = walkRouteThroughProduction(bridge, [{ x: 200, y: 400 }, ...route.kernelRoute])
    expect(result.reached).toBe(true)
    expect(result.finalPosition.y).toBeLessThan(340)
  })

  it('production denies movement into permanent holes, static blockers, void cave, and border', () => {
    const bridge = new McsWorldRuntimeBridge(zoneDef)
    expect(bridge.canStand({ x: 320, y: 470 })).toBe(false) // old_well hole
    expect(bridge.canStand({ x: 158, y: 548 })).toBe(false) // courtyard_statue static blocker
    expect(bridge.canStand({ x: 150, y: 250 })).toBe(false) // locked drawbridge gap
    expect(bridge.canStand({ x: 12, y: 300 })).toBe(false) // inside 24px border margin
    expect(bridge.canStand({ x: 200, y: 400 })).toBe(true)
  })

  it('art-swap invariance: painting a fake road over holes and gaps does not change collision or hashes', () => {
    const editable = toEditableSceneDocument(createSyntheticSpikeDocument())
    const fakeRoad = createVisualBackdrop('fakeRoadOverlay', 'Fake Paved Road')
    editable.visualBackdrop = { ...fakeRoad }
    editable.artSourceHashes.visualBackdrop = fakeRoad.artSha256
    const swappedDoc = freezeEditableSceneDocument(editable)
    const swappedCompiled = compileScene(swappedDoc)
    const swappedBundle = swappedCompiled.bundle!

    expect(swappedBundle.sourceHashes.walk).toBe(bundle.sourceHashes.walk)
    expect(swappedBundle.sourceHashes.art).not.toBe(bundle.sourceHashes.art)
    expect(swappedBundle.worldGeometry).toEqual(bundle.worldGeometry)

    const swappedShapes = buildProductionShapes(swappedBundle)
    unregisterSyntheticZone(ZONE_ID)
    registerSyntheticZone({
      zoneId: ZONE_ID,
      zoneDef: swappedShapes.zoneDef,
      manifestDef: swappedShapes.manifestDef,
    })

    const bridge = new McsWorldRuntimeBridge(swappedShapes.zoneDef)
    // Even with a road illustration painted straight over old_well and cave gap, authority denies them.
    expect(bridge.canStand({ x: 320, y: 470 })).toBe(false)
    expect(bridge.canStand({ x: 150, y: 250 })).toBe(false)
    expect(bridge.canStand({ x: 200, y: 400 })).toBe(true)
  })

  it('executes two-way story-gated portal transitions via real WorldMovementSystem.usePortal with safe spawns', () => {
    const bridge = new McsWorldRuntimeBridge(zoneDef)
    expect(bridge.currentZoneId).toBe(ZONE_ID)

    // Locked before flag_annex_pass is granted.
    const denied = bridge.usePortal('exit_stub')
    expect(denied.ok).toBe(false)
    expect(bridge.currentZoneId).toBe(ZONE_ID)

    // Unlocked: transitions into annex at standable safe targetSpawn.
    bridge.setStoryFlag('flag_annex_pass', true)
    const entered = bridge.usePortal('exit_stub')
    expect(entered.ok).toBe(true)
    expect(bridge.currentZoneId).toBe(SYNTHETIC_ANNEX_SCENE_ID)
    expect(bridge.position).toEqual({ x: 180, y: 260 })
    expect(bridge.canStand(bridge.position)).toBe(true)

    // Move inside annex and confirm annex static blocker (`annex_obelisk` 500..620, 300..420) blocks.
    expect(bridge.canStand({ x: 560, y: 360 })).toBe(false)

    // Return back to primary zone via annex_return_portal onto safe standable tile.
    const returned = bridge.usePortal('annex_return_portal')
    expect(returned.ok).toBe(true)
    expect(bridge.currentZoneId).toBe(ZONE_ID)
    expect(bridge.position).toEqual({ x: 420, y: 560 })
    expect(bridge.canStand(bridge.position)).toBe(true)
  })

  it('cannot publish bundle after unconditional connector removal', () => {
    const brokenDoc = toEditableSceneDocument(createSyntheticSpikeDocument())
    brokenDoc.connectors = []
    const brokenCompiled = compileScene(freezeEditableSceneDocument(brokenDoc))
    expect(brokenCompiled.report.ok).toBe(false)
    expect(brokenCompiled.report.errors.some((e) => e.code === 'requiredRouteUnreachable')).toBe(true)
    expect(brokenCompiled.bundle).toBeNull()
  })

  it('bounds every walkRouteThroughProduction moveStep delta <= maxStepPx and initializes bridge at safeSpawn', () => {
    const bridge = new McsWorldRuntimeBridge(zoneDef)
    expect(bridge.position).toEqual({
      x: Math.round(zoneDef.safeSpawn.x),
      y: Math.round(zoneDef.safeSpawn.y),
    })

    const spy = vi.spyOn(bridge, 'moveStep')
    const stepDeltas: number[] = []
    spy.mockImplementation((target) => {
      const before = bridge.position
      stepDeltas.push(Math.hypot(target.x - before.x, target.y - before.y))
      return McsWorldRuntimeBridge.prototype.moveStep.call(bridge, target)
    })

    const maxStepPx = 40
    const res = walkRouteThroughProduction(
      bridge,
      [{ x: 140, y: 380 }, { x: 496, y: 380 }],
      maxStepPx,
    )
    expect(res.reached).toBe(true)
    expect(stepDeltas.length).toBeGreaterThanOrEqual(8)
    for (const d of stepDeltas) expect(d).toBeLessThanOrEqual(SAFE_MOVE_STEP_PX + 0.01)
    spy.mockRestore()

    // Walking straight through a permanent obstacle (old_well center x=320, y=472) stops instead of tunneling.
    const blocked = walkRouteThroughProduction(
      bridge,
      [{ x: 240, y: 472 }, { x: 420, y: 472 }],
      maxStepPx,
    )
    expect(blocked.reached).toBe(false)
    expect(blocked.finalPosition.x).toBeLessThan(300)

    // 14px void gap non-tunneling: both walkRouteThroughProduction and advancePreviewStep stop instead of jumping into locked sealed_cave.
    const gapEditable = toEditableSceneDocument(createSyntheticSpikeDocument())
    gapEditable.walkRegions[2]!.outer = [
      { x: 40, y: 40 },
      { x: 240, y: 40 },
      { x: 240, y: 306 },
      { x: 40, y: 306 },
    ]
    const gapShapes = buildProductionShapes(compileScene(freezeEditableSceneDocument(gapEditable)).bundle!)
    const gapZoneId = 'mcs_void_gap_probe' as unknown as typeof gapShapes.zoneDef.id
    registerSyntheticZone({
      zoneId: gapZoneId,
      zoneDef: { ...gapShapes.zoneDef, id: gapZoneId },
      manifestDef: { ...gapShapes.manifestDef, zoneId: gapZoneId as unknown as typeof gapShapes.manifestDef.zoneId },
    })
    try {
      const gapBridge = new McsWorldRuntimeBridge({ ...gapShapes.zoneDef, id: gapZoneId })
      const routeBlocked = walkRouteThroughProduction(
        gapBridge,
        [{ x: 150, y: 326 }, { x: 150, y: 298 }],
      )
      expect(routeBlocked.reached).toBe(false)
      expect(routeBlocked.finalPosition.y).toBeGreaterThanOrEqual(320)

      gapBridge.teleport({ x: 150, y: 326 })
      let waypoints = [{ x: 150, y: 298 }]
      let stallFrames = 0
      let blockedFlag = false
      for (let frame = 0; frame < 10; frame += 1) {
        const stepRes = advancePreviewStep(gapBridge, waypoints, stallFrames)
        waypoints = stepRes.waypoints
        stallFrames = stepRes.stallFrames
        if (stepRes.blocked) {
          blockedFlag = true
          break
        }
      }
      expect(blockedFlag).toBe(true)
      expect(gapBridge.position.y).toBeGreaterThanOrEqual(320)
    } finally {
      unregisterSyntheticZone(gapZoneId)
    }
  })

  it('projects cross-scene non-origin targetTierId spawns when bundlesBySceneId is provided and blocks production ID collision', () => {
    const bundlesMap = new Map([
      [bundle.sceneId, bundle],
      [annexCompiled.bundle!.sceneId, annexCompiled.bundle!],
    ])
    const annexEditable = toEditableSceneDocument(createSyntheticAnnexDocument())
    annexEditable.portals[0]!.targetTierId = 't1'
    annexEditable.portals[0]!.targetSpawn = { x: 750, y: 380 }
    const projectedAnnex = compileScene(freezeEditableSceneDocument(annexEditable)).bundle!
    const shapes = buildProductionShapes(projectedAnnex, bundlesMap)
    expect(shapes.zoneDef.portals[0]!.targetSpawn).toEqual({ x: 750, y: 284 })

    const prodZone = getWorldZone(STARTER_ZONE_ID)!
    expect(prodZone).toBeDefined()
    expect(() =>
      registerSyntheticZone({
        zoneId: prodZone.id,
        zoneDef: { ...zoneDef, id: prodZone.id },
        manifestDef: { ...manifestDef, zoneId: prodZone.id },
      }),
    ).toThrow(/production zone id/i)
    expect(getWorldZone(prodZone.id)).toBe(prodZone)

    expect(() => unregisterSyntheticZone(prodZone.id)).toThrow(/production zone id/i)
    expect(getWorldZone(prodZone.id)).toBe(prodZone)

    // Fail-closed constructor guard: unregistered zone cannot instantiate McsWorldRuntimeBridge.
    const unregisteredZone = {
      ...zoneDef,
      id: 'mcs_unregistered_probe',
    }
    expect(() => new McsWorldRuntimeBridge(unregisteredZone)).toThrow(/registerSyntheticZone/i)
  })
})
