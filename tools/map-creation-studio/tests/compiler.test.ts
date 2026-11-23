import { describe, expect, it } from 'vitest'
import {
  compileScene,
  createBundleNavKernel,
  resolvePortalTargetSpawnProjected,
  validateCrossScenePortalContracts,
} from '../src/compiler/compile'
import {
  createSyntheticAnnexDocument,
  createSyntheticSpikeDocument,
} from '../fixtures/syntheticSpike'
import {
  freezeEditableSceneDocument,
  toEditableSceneDocument,
  type EditableSceneDocument,
} from '../src/domain/sceneDocument'

function withDoc(mutate: (doc: EditableSceneDocument) => void): EditableSceneDocument {
  const doc = toEditableSceneDocument(createSyntheticSpikeDocument())
  mutate(doc)
  return doc
}

describe('compiler: synthetic spike & annex happy path', () => {
  const doc = createSyntheticSpikeDocument()
  const { report, bundle } = compileScene(doc)

  it('compiles clean with zero warnings on well-formed spike fixture', () => {
    expect(report.ok).toBe(true)
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(bundle).not.toBeNull()
  })

  it('reachability isomorphic across tier flatten (base locked state leaves sealed_cave isolated)', () => {
    expect(report.reachability?.isomorphic).toBe(true)
    expect([...(report.reachability?.canonical ?? [])].sort()).toEqual([
      'courtyard_floor',
      'terrace_garden',
    ])
    expect([...(report.reachability?.compiled ?? [])].sort()).toEqual([
      'courtyard_floor',
      'terrace_garden',
    ])
  })

  it('evaluates conditional state with flag_cave_bridge_lowered and connects sealed_cave', () => {
    const cond = bundle?.conditionalStates.find(
      (c) => c.conditionFlag === 'flag_cave_bridge_lowered',
    )
    expect(cond).toBeDefined()
    expect(cond?.enabledConnectorIds).toEqual(['cave_drawbridge'])
    expect(cond?.reachability?.isomorphic).toBe(true)
    expect([...(cond?.reachability?.compiled ?? [])].sort()).toEqual([
      'courtyard_floor',
      'sealed_cave',
      'terrace_garden',
    ])
    const caveRoute = cond?.routes.find((r) => r.id === 'courtyard_to_cave')
    expect(caveRoute?.kernelRoute.length).toBeGreaterThan(0)
  })

  it('required route courtyard_to_garden traverses connector corridor into projected t1 band', () => {
    const route = bundle?.requiredRoutes.find((r) => r.id === 'courtyard_to_garden')
    expect(route).toBeDefined()
    expect(route!.kernelRoute.length).toBeGreaterThan(0)
    const last = route!.kernelRoute[route!.kernelRoute.length - 1]!
    expect(last.x).toBe(750)
    expect(last.y).toBe(300 - 96)
  })

  it('exports staticBlockers independently of user walkRegions/walkHoles', () => {
    const bundleSafe = bundle!
    expect(bundleSafe.staticBlockers).toHaveLength(1)
    expect(bundleSafe.staticBlockers[0]?.provenance).toBe('blocker:courtyard_statue')
    const obstacles = bundleSafe.worldGeometry.projectedObstacles
    expect(obstacles.filter((o) => o.provenance === 'borderMargin')).toHaveLength(4)
    expect(obstacles.some((o) => o.provenance === 'old_well')).toBe(true)
    expect(obstacles.some((o) => o.provenance === 'blocker:courtyard_statue')).toBe(true)
    expect(doc.walkHoles).toHaveLength(1) // static blocker never mutates walkHoles
    expect(bundleSafe.zoneWidth).toBe(1024)
    expect(bundleSafe.zoneHeight).toBe(768)
    expect(bundleSafe.schemaVersion).toBe('1.0.0-mcs')
  })

  it('validates bidirectional cross-scene portal contracts between spike and annex', () => {
    const annex = compileScene(createSyntheticAnnexDocument())
    expect(annex.report.ok).toBe(true)
    const map = new Map([
      [bundle!.sceneId, bundle!],
      [annex.bundle!.sceneId, annex.bundle!],
    ])
    expect(validateCrossScenePortalContracts(map)).toEqual([])
  })
})

describe('compiler: fail-closed negatives & multi-profile/blocker/portal checks', () => {
  it('rejects hole outside its region', () => {
    const doc = withDoc((d) => {
      d.walkHoles[0]!.poly = [
        { x: 900, y: 600 },
        { x: 940, y: 600 },
        { x: 940, y: 640 },
        { x: 900, y: 640 },
      ]
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(false)
    expect(report.errors.some((e) => e.code === 'holeNotContained')).toBe(true)
  })

  it('rejects static blocker when it obstructs a required corridor, spawn, or portal', () => {
    const blockRampDoc = withDoc((d) => {
      d.staticBlockers.push({
        id: 'ramp_gate_closed',
        tierId: 't0',
        label: 'Blocking Wall',
        sourceRef: 'manual:wall',
        poly: [
          { x: 540, y: 370 },
          { x: 580, y: 370 },
          { x: 580, y: 480 },
          { x: 540, y: 480 },
        ],
      })
    })
    const blockedRamp = compileScene(blockRampDoc)
    expect(blockedRamp.report.ok).toBe(false)
    expect(blockedRamp.report.errors.some((e) => e.code === 'requiredRouteUnreachable')).toBe(true)
    expect(blockedRamp.bundle).toBeNull()

    const blockSpawnDoc = withDoc((d) => {
      d.staticBlockers.push({
        id: 'on_spawn',
        tierId: 't0',
        label: 'Crate on spawn',
        sourceRef: 'manual:crate',
        poly: [
          { x: 180, y: 380 },
          { x: 220, y: 380 },
          { x: 220, y: 420 },
          { x: 180, y: 420 },
        ],
      })
    })
    const blockedSpawn = compileScene(blockSpawnDoc)
    expect(blockedSpawn.report.ok).toBe(false)
    expect(blockedSpawn.report.errors.some((e) => e.code === 'spawnOutsideWalk')).toBe(true)

    const blockPortalDoc = withDoc((d) => {
      d.staticBlockers.push({
        id: 'on_portal',
        tierId: 't0',
        label: 'Pillar on portal',
        sourceRef: 'manual:pillar',
        poly: [
          { x: 450, y: 585 },
          { x: 490, y: 585 },
          { x: 490, y: 625 },
          { x: 450, y: 625 },
        ],
      })
    })
    const blockedPortal = compileScene(blockPortalDoc)
    expect(blockedPortal.report.ok).toBe(false)
    expect(blockedPortal.report.errors.some((e) => e.code === 'portalOutsideWalk')).toBe(true)
  })

  it('rejects a required route when a narrowed corridor blocks the large profile while passing human', () => {
    const doc = withDoc((d) => {
      // Narrow garden_ramp vertically to 26px: human (ry=5, 11px tall) passes, large (planner ry=12, 25px) fails!
      d.connectors[0]!.corridorPoly = [
        { x: 515, y: 412 },
        { x: 605, y: 412 },
        { x: 605, y: 438 },
        { x: 515, y: 438 },
      ]
      d.requiredRoutes.push({
        id: 'large_actor_to_garden',
        actorProfileId: 'large',
        from: { point: { x: 200, y: 400 }, tierId: 't0' },
        to: { point: { x: 750, y: 300 }, tierId: 't1' },
        mustBeReachable: true,
      })
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(false)
    expect(
      report.errors.some((e) => e.code === 'requiredRouteUnreachable' && e.subjectId === 'large_actor_to_garden'),
    ).toBe(true)
    expect(report.warnings.some((w) => w.code === 'narrowCorridorL4')).toBe(true)
  })

  it('validates all spawns (not only spawns[0]) and unknown actorProfileId references', () => {
    const doc = withDoc((d) => {
      d.spawns.push({
        id: 'spawn_2_bad',
        tierId: 't0',
        point: { x: 720, y: 620 },
        actorProfileId: 'human',
      })
    })
    const res = compileScene(doc)
    expect(res.report.ok).toBe(false)
    expect(res.report.errors.some((e) => e.code === 'spawnOutsideWalk' && e.subjectId === 'spawn_2_bad')).toBe(true)
  })

  it('detects conditionalStateMismatch when a story-gated island leaks reachable in base state', () => {
    const leakDoc = withDoc((d) => {
      // Keep cave_drawbridge locked, yet overlap sealed_cave directly into courtyard_floor.
      d.walkRegions[2]!.outer = [
        { x: 96, y: 40 },
        { x: 240, y: 40 },
        { x: 240, y: 340 },
        { x: 96, y: 340 },
      ]
    })
    const leakRes = compileScene(leakDoc)
    expect(leakRes.report.ok).toBe(false)
    expect(leakRes.report.errors.some((e) => e.code === 'conditionalStateMismatch')).toBe(true)
  })

  it('catches non-eroded 1px corner pinch via eroded flood-fill reachability isomorphism', () => {
    const doc = withDoc((d) => {
      // Connect courtyard (maxX=520) and terrace (minX=600) with a 2px-tall sliver corridor.
      // Raw polygons touch, yet actorFoot (ry=5) cannot walk across a 2px corridor!
      d.connectors[0]!.corridorPoly = [
        { x: 520, y: 424 },
        { x: 600, y: 424 },
        { x: 600, y: 426 },
        { x: 520, y: 426 },
      ]
      d.requiredRoutes = []
      d.connectors = [d.connectors[0]!]
    })
    const res = compileScene(doc)
    expect(res.report.ok).toBe(false)
    expect(res.report.errors.some((e) => e.code === 'reachabilityIsomorphism')).toBe(true)
  })

  it('rejects connector anchor outside its region', () => {
    const doc = withDoc((d) => {
      d.connectors[0]!.entryAnchor = { x: 100, y: 100 }
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(false)
    expect(report.errors.some((e) => e.code === 'connectorAnchorOutsideRegion')).toBe(true)
  })

  it('rejects a self-intersecting walk region', () => {
    const doc = withDoc((d) => {
      d.walkRegions[0]!.outer = [
        { x: 96, y: 320 },
        { x: 520, y: 656 },
        { x: 520, y: 320 },
        { x: 96, y: 656 },
      ]
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(false)
    expect(report.errors.some((e) => e.code === 'invalidPolygon')).toBe(true)
  })

  it('blocks publish (fail-closed CompileError) on thin diagonal sliver & thin protruding fin without falsely rejecting thick C-notches', () => {
    // 1. Thin diagonal sliver fails compile WITH thinObstacle error even WITHOUT any requiredRoute crossing it.
    const sliverDoc = withDoc((d) => {
      d.walkHoles.push({
        id: 'diagonal_sliver',
        regionId: 'courtyard_floor',
        poly: [
          { x: 100, y: 598 },
          { x: 516, y: 540 },
          { x: 516, y: 543 },
          { x: 100, y: 601 },
        ],
      })
      d.requiredRoutes = []
    })
    const sliverRes = compileScene(sliverDoc)
    expect(sliverRes.report.ok).toBe(false)
    expect(sliverRes.bundle).toBeNull()
    expect(sliverRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'hole_diagonal_sliver')).toBe(true)

    // 2. Large blocker with a protruding 3px thin fin (away from anchors/spawns) fails with thinObstacle error.
    const finDoc = withDoc((d) => {
      d.staticBlockers.push({
        id: 'finned_monolith',
        tierId: 't0',
        label: 'Finned Monolith',
        sourceRef: 'manual:fin',
        poly: [
          { x: 370, y: 330 },
          { x: 430, y: 330 },
          { x: 430, y: 380 },
          { x: 490, y: 380 },
          { x: 490, y: 383 },
          { x: 370, y: 383 },
        ],
      })
      d.requiredRoutes = []
    })
    const finRes = compileScene(finDoc)
    expect(finRes.report.ok).toBe(false)
    expect(finRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_finned_monolith')).toBe(true)

    // 3. Thick C-shaped blocker (>= 20px wall thickness, 4px exterior air mouth) is NOT a thin obstacle.
    const cShapeDoc = withDoc((d) => {
      d.staticBlockers.push({
        id: 'thick_c_shrine',
        tierId: 't0',
        label: 'Thick C Shrine',
        sourceRef: 'manual:c_shrine',
        poly: [
          { x: 370, y: 330 },
          { x: 460, y: 330 },
          { x: 460, y: 356 },
          { x: 400, y: 356 },
          { x: 400, y: 360 },
          { x: 460, y: 360 },
          { x: 460, y: 390 },
          { x: 370, y: 390 },
        ],
      })
      d.requiredRoutes = []
    })
    const cRes = compileScene(cShapeDoc)
    expect(cRes.report.ok).toBe(true)
    expect(cRes.report.errors.some((e) => e.code === 'thinObstacle')).toBe(false)

    // 4. Compact 16x16 square & 24x24 triangle pass (>= 15px cardinal clearance for large 14x7);
    // 10x10 pillar & 8px vertical wall fail R0 F-02 5-point cardinal blind-gap leak checks.
    const compactPassDoc = withDoc((d) => {
      d.requiredRoutes = []
      d.staticBlockers.push(
        {
          id: 'compact_post_16',
          tierId: 't0',
          label: 'Post 16x16',
          sourceRef: 'manual:post16',
          poly: [
            { x: 420, y: 340 },
            { x: 436, y: 340 },
            { x: 436, y: 356 },
            { x: 420, y: 356 },
          ],
        },
        {
          id: 'compact_tri_24',
          tierId: 't0',
          label: 'Tri 24x24',
          sourceRef: 'manual:tri24',
          poly: [
            { x: 442, y: 340 },
            { x: 466, y: 340 },
            { x: 442, y: 364 },
          ],
        },
      )
    })
    const compactRes = compileScene(compactPassDoc)
    expect(compactRes.report.ok).toBe(true)
    expect(compactRes.report.errors.some((e) => e.code === 'thinObstacle')).toBe(false)

    const leakPost10Res = compileScene(
      withDoc((d) => {
        d.requiredRoutes = []
        d.staticBlockers.push({
          id: 'compact_post_10',
          tierId: 't0',
          label: 'Post 10x10',
          sourceRef: 'manual:post10',
          poly: [
            { x: 420, y: 340 },
            { x: 430, y: 340 },
            { x: 430, y: 350 },
            { x: 420, y: 350 },
          ],
        })
      }),
    )
    expect(leakPost10Res.report.ok).toBe(false)
    expect(leakPost10Res.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_compact_post_10')).toBe(true)

    const leakVerticalWallRes = compileScene(
      withDoc((d) => {
        d.requiredRoutes = []
        d.staticBlockers.push({
          id: 'thin_vertical_wall_8',
          tierId: 't0',
          label: 'Vertical Wall 8px',
          sourceRef: 'manual:vwall8',
          poly: [
            { x: 201, y: 450 },
            { x: 209, y: 450 },
            { x: 209, y: 630 },
            { x: 201, y: 630 },
          ],
        })
      }),
    )
    expect(leakVerticalWallRes.report.ok).toBe(false)
    expect(leakVerticalWallRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_thin_vertical_wall_8')).toBe(true)

    const micro5Doc = withDoc((d) => {
      d.requiredRoutes = []
      d.staticBlockers.push({
        id: 'micro_post_5',
        tierId: 't0',
        label: 'Post 5x5',
        sourceRef: 'manual:post5',
        poly: [
          { x: 420, y: 340 },
          { x: 425, y: 340 },
          { x: 425, y: 345 },
          { x: 420, y: 345 },
        ],
      })
    })
    const micro5Res = compileScene(micro5Doc)
    expect(micro5Res.report.ok).toBe(false)
    expect(micro5Res.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_micro_post_5')).toBe(true)

    const subdividedFinDoc = withDoc((d) => {
      d.requiredRoutes = []
      d.staticBlockers.push({
        id: 'subdivided_fin',
        tierId: 't0',
        label: 'Subdivided Fin',
        sourceRef: 'manual:subfin',
        poly: [
          { x: 370, y: 330 },
          { x: 430, y: 330 },
          { x: 430, y: 380 },
          { x: 433, y: 380 },
          { x: 436, y: 380 },
          { x: 439, y: 380 },
          { x: 439, y: 383 },
          { x: 436, y: 383 },
          { x: 433, y: 383 },
          { x: 370, y: 383 },
        ],
      })
    })
    const subdividedFinRes = compileScene(subdividedFinDoc)
    expect(subdividedFinRes.report.ok).toBe(false)
    expect(subdividedFinRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_subdivided_fin')).toBe(true)
  })

  it('routes reliably across 47px worst-phase corridor via gridSize 16 and rejects fractional canvas dimensions', () => {
    // Vertical 47px corridor x=355..402 whose planner-safe X band [370..387] misses 32px centers (368, 400)
    // but hits 16px grid center x=376 and clears L4 threshold (2*15+16 = 46px).
    const narrowDoc = withDoc((d) => {
      d.walkHoles = []
      d.staticBlockers = []
      d.exclusionZones = []
      d.portals = []
      d.requiredRoutes = []
      d.tiers = [{ id: 't0', elevationUnits: 0 }]
      d.projection.tierOffsets = { t0: { x: 0, y: 0 } }
      d.walkRegions = [
        {
          id: 'north_hall',
          tierId: 't0',
          authoringSource: 'user-drawn',
          outer: [
            { x: 250, y: 100 },
            { x: 500, y: 100 },
            { x: 500, y: 250 },
            { x: 250, y: 250 },
          ],
        },
        {
          id: 'south_hall',
          tierId: 't0',
          authoringSource: 'user-drawn',
          outer: [
            { x: 250, y: 450 },
            { x: 500, y: 450 },
            { x: 500, y: 600 },
            { x: 250, y: 600 },
          ],
        },
      ]
      d.connectors = [
        {
          id: 'pass_47',
          kind: 'bridge',
          fromRegionId: 'north_hall',
          toRegionId: 'south_hall',
          tierFrom: 't0',
          tierTo: 't0',
          corridorPoly: [
            { x: 355, y: 250 },
            { x: 402, y: 250 },
            { x: 402, y: 450 },
            { x: 355, y: 450 },
          ],
          entryAnchor: { x: 378, y: 230 },
          exitAnchor: { x: 378, y: 470 },
          bidirectional: true,
        },
      ]
      d.spawns = [{ id: 's1', tierId: 't0', point: { x: 300, y: 175 }, actorProfileId: 'human' }]
    })
    const narrowRes = compileScene(narrowDoc)
    expect(narrowRes.report.ok).toBe(true)
    expect(narrowRes.report.warnings).toEqual([])
    expect(narrowRes.bundle).not.toBeNull()
    const navKernel = createBundleNavKernel(narrowRes.bundle!)
    expect(navKernel).not.toBeNull()
    const route = navKernel!.findRoute({ x: 300, y: 175 }, { x: 440, y: 525 })
    expect(route.length).toBeGreaterThan(0)

    const floatCanvasDoc = withDoc((d) => {
      d.projection.canvas = { width: 1024.5, height: 768 }
    })
    const floatRes = compileScene(floatCanvasDoc)
    expect(floatRes.report.ok).toBe(false)
    expect(floatRes.report.errors.some((e) => e.code === 'dimensionGuard')).toBe(true)
  })

  it('emits L5 antiWedgeGapL5 warning when two blockers leave an 8-56px actor trap gap', () => {
    const doc = withDoc((d) => {
      // courtyard_statue is x=128..188, y=520..576. Place neighbor 24px to the right (x=212..252).
      d.staticBlockers.push({
        id: 'neighbor_pillar',
        tierId: 't0',
        label: 'Neighbor Pillar',
        sourceRef: 'manual:pillar',
        poly: [
          { x: 212, y: 520 },
          { x: 252, y: 520 },
          { x: 252, y: 576 },
          { x: 212, y: 576 },
        ],
      })
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(true)
    expect(report.warnings.some((w) => w.code === 'antiWedgeGapL5')).toBe(true)
  })

  it('fails cross-scene portal validation when targetSpawn is blocked or return portal missing', () => {
    const primary = compileScene(createSyntheticSpikeDocument()).bundle!
    const badAnnexDoc = toEditableSceneDocument(createSyntheticAnnexDocument())
    // Place return portal target inside annex obelisk (500..620, 300..420)
    const primaryEdit = toEditableSceneDocument(createSyntheticSpikeDocument())
    primaryEdit.portals[0]!.targetSpawn = { x: 560, y: 360 }
    const badPrimary = compileScene(freezeEditableSceneDocument(primaryEdit)).bundle!
    const cleanAnnex = compileScene(freezeEditableSceneDocument(badAnnexDoc)).bundle!

    const errs1 = validateCrossScenePortalContracts(
      new Map([
        [badPrimary.sceneId, badPrimary],
        [cleanAnnex.sceneId, cleanAnnex],
      ]),
    )
    expect(errs1.some((e) => e.code === 'portalTargetUnstandable')).toBe(true)

    const noReturnAnnex = toEditableSceneDocument(createSyntheticAnnexDocument())
    noReturnAnnex.portals = []
    const badAnnexBundle = compileScene(freezeEditableSceneDocument(noReturnAnnex)).bundle!
    const errs2 = validateCrossScenePortalContracts(
      new Map([
        [primary.sceneId, primary],
        [badAnnexBundle.sceneId, badAnnexBundle],
      ]),
    )
    expect(errs2.some((e) => e.subjectId === 'exit_stub')).toBe(true)
  })

  it('rejects spawn outside walkable surface and scenes with no walk regions', () => {
    const badSpawn = withDoc((d) => {
      d.spawns[0]!.point = { x: 700, y: 600 }
    })
    expect(compileScene(badSpawn).report.errors.some((e) => e.code === 'spawnOutsideWalk')).toBe(true)

    const noRegions = withDoc((d) => {
      d.walkRegions = []
    })
    expect(compileScene(noRegions).report.errors.some((e) => e.code === 'noWalkRegions')).toBe(true)

    const dupRegion = withDoc((d) => {
      d.walkRegions.push({ ...d.walkRegions[0]! })
    })
    expect(compileScene(dupRegion).report.ok).toBe(false)
  })

  it('rejects concave walk-region holes whose edges cut outside across a notch', () => {
    const doc = withDoc((d) => {
      // Replace courtyard_floor with an L-shaped concave region (notch at top-right: x=260..520, y=320..480).
      d.walkRegions[0]!.outer = [
        { x: 96, y: 320 },
        { x: 260, y: 320 },
        { x: 260, y: 480 },
        { x: 520, y: 480 },
        { x: 520, y: 656 },
        { x: 96, y: 656 },
      ]
      // All 4 vertices sit inside the L arms, yet diagonal edges slice across the exterior notch!
      d.walkHoles[0]!.poly = [
        { x: 180, y: 360 },
        { x: 230, y: 360 },
        { x: 420, y: 510 },
        { x: 180, y: 540 },
      ]
      d.connectors = []
      d.requiredRoutes = []
      d.portals = []
    })
    const { report } = compileScene(doc)
    expect(report.ok).toBe(false)
    expect(report.errors.some((e) => e.code === 'holeNotContained')).toBe(true)
  })

  it('projects non-origin targetTierId spawns and rejects missing reciprocal targetConnectorId', () => {
    const spikeBundle = compileScene(createSyntheticSpikeDocument()).bundle!
    const annexT1 = toEditableSceneDocument(createSyntheticAnnexDocument())
    // Target spike t1 terrace_garden (world x=750, y=380 -> projected 750, 284 due to tierOffsets.t1.y = -96).
    annexT1.portals[0]!.targetTierId = 't1'
    annexT1.portals[0]!.targetSpawn = { x: 750, y: 380 }
    const annexBundle = compileScene(freezeEditableSceneDocument(annexT1)).bundle!

    const resolved = resolvePortalTargetSpawnProjected(annexBundle.portals[0]!, spikeBundle)
    expect(resolved).toEqual({ x: 750, y: 284 })

    const errors = validateCrossScenePortalContracts(
      new Map([
        [spikeBundle.sceneId, spikeBundle],
        [annexBundle.sceneId, annexBundle],
      ]),
    )
    expect(errors).toEqual([])

    const wrongTargetConnector = toEditableSceneDocument(createSyntheticSpikeDocument())
    // Exit portal targets annex_return_portal, whose targetConnectorId is mutated not to match exit_stub.
    const mismatchedAnnex = toEditableSceneDocument(createSyntheticAnnexDocument())
    mismatchedAnnex.portals[0]!.targetConnectorId = 'other_portal'
    const errsMismatch = validateCrossScenePortalContracts(
      new Map([
        [compileScene(freezeEditableSceneDocument(wrongTargetConnector)).bundle!.sceneId, compileScene(freezeEditableSceneDocument(wrongTargetConnector)).bundle!],
        [compileScene(freezeEditableSceneDocument(mismatchedAnnex)).bundle!.sceneId, compileScene(freezeEditableSceneDocument(mismatchedAnnex)).bundle!],
      ]),
    )
    expect(errsMismatch.some((e) => e.code === 'portalOutsideWalk' && e.subjectId === 'exit_stub')).toBe(true)

    const wrongConnector = toEditableSceneDocument(createSyntheticAnnexDocument())
    wrongConnector.portals[0]!.targetConnectorId = 'nonexistent_portal'
    const badBundle = compileScene(freezeEditableSceneDocument(wrongConnector)).bundle!
    const errsBad = validateCrossScenePortalContracts(
      new Map([
        [spikeBundle.sceneId, spikeBundle],
        [badBundle.sceneId, badBundle],
      ]),
    )
    expect(errsBad.some((e) => e.code === 'portalOutsideWalk')).toBe(true)
  })

  it('rejects one-way connectors (bidirectional=false), disconnected anchors/corridors, and verifies multi-component isomorphism even with empty spawns', () => {
    const oneWay = withDoc((d) => {
      d.connectors[0]!.bidirectional = false
    })
    const oneWayRes = compileScene(oneWay)
    expect(oneWayRes.report.ok).toBe(false)
    expect(oneWayRes.report.errors.some((e) => e.code === 'unsupportedOneWayConnector')).toBe(true)

    const detached = withDoc((d) => {
      // Shift corridor 25px away from terrace_garden without changing entry/exit anchors.
      d.connectors[0]!.corridorPoly = [
        { x: 520, y: 380 },
        { x: 575, y: 380 },
        { x: 575, y: 470 },
        { x: 520, y: 470 },
      ]
      d.requiredRoutes = []
    })
    expect(compileScene(detached).report.errors.some((e) => e.code === 'connectorAnchorOutsideRegion')).toBe(true)

    // Two overlapping disconnected tiers (`t0` & `t1`) with empty spawns must STILL trigger reachabilityIsomorphism!
    const emptySpawnFusion = withDoc((d) => {
      d.spawns = []
      d.connectors = []
      d.requiredRoutes = []
      d.portals = []
      d.walkHoles = []
      d.staticBlockers = []
      d.walkRegions = [
        {
          id: 'r0',
          tierId: 't0',
          authoringSource: 'user-drawn',
          outer: [{ x: 80, y: 200 }, { x: 300, y: 200 }, { x: 300, y: 420 }, { x: 80, y: 420 }],
        },
        {
          id: 'r1',
          tierId: 't1',
          authoringSource: 'user-drawn',
          // With t1 offset y=-96, projected y = 260..480 overlaps r0 y=200..420 without a connector!
          outer: [{ x: 140, y: 356 }, { x: 360, y: 356 }, { x: 360, y: 576 }, { x: 140, y: 576 }],
        },
      ]
    })
    const fusionRes = compileScene(emptySpawnFusion)
    expect(fusionRes.report.ok).toBe(false)
    expect(fusionRes.report.errors.some((e) => e.code === 'reachabilityIsomorphism')).toBe(true)
  })

  it('measures L4 corridor thickness orthogonal to travel axis and detects cross-tier L5 anti-wedge gaps', () => {
    const shortWideBridge = withDoc((d) => {
      // Short length along X (20px), wide perpendicular Y (90px inside 320..424 shared band) -> no false narrowCorridorL4.
      d.walkRegions[1]!.outer = [
        { x: 540, y: 240 },
        { x: 944, y: 240 },
        { x: 944, y: 520 },
        { x: 540, y: 520 },
      ]
      d.connectors[0]!.corridorPoly = [
        { x: 520, y: 330 },
        { x: 540, y: 330 },
        { x: 540, y: 420 },
        { x: 520, y: 420 },
      ]
      d.connectors[0]!.entryAnchor = { x: 510, y: 375 }
      d.connectors[0]!.exitAnchor = { x: 560, y: 471 }
    })
    const bridgeRes = compileScene(shortWideBridge)
    expect(bridgeRes.report.ok).toBe(true)
    expect(bridgeRes.report.warnings.some((w) => w.code === 'narrowCorridorL4')).toBe(false)

    // Cross-tier blocker on t1 whose projected position lands 20px away from t0 statue (128..188, 520..576).
    const crossTierWedge = withDoc((d) => {
      d.staticBlockers.push({
        id: 't1_projected_post',
        tierId: 't1',
        label: 'Upper Post',
        sourceRef: 'manual:upper_post',
        // World y=616..672 -> projected y=520..576 (t1 offset y=-96), x=208..268 -> 20px gap from courtyard_statue!
        poly: [
          { x: 208, y: 616 },
          { x: 268, y: 616 },
          { x: 268, y: 672 },
          { x: 208, y: 672 },
        ],
      })
    })
    const wedgeRes = compileScene(crossTierWedge)
    expect(wedgeRes.report.ok).toBe(true)
    expect(wedgeRes.report.warnings.some((w) => w.code === 'antiWedgeGapL5')).toBe(true)
  })

  it('catches tapered n>=4 blades, profile-scaled diagonal walls, unconditional leaks with empty unlockFlag matches, duplicate exclusions, and split single regions', () => {
    // 1. 4-vertex tapered blade (midpoint dist 10.8px >= 6px, right tip tapers to 2px).
    const taperedRes = compileScene(
      withDoc((d) => {
        d.requiredRoutes = []
        d.staticBlockers.push({
          id: 'tapered_blade',
          tierId: 't0',
          label: 'Tapered Blade',
          sourceRef: 'manual:tapered',
          poly: [
            { x: 150, y: 350 },
            { x: 250, y: 350 },
            { x: 250, y: 352 },
            { x: 150, y: 370 },
          ],
        })
      }),
    )
    expect(taperedRes.report.ok).toBe(false)
    expect(taperedRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_tapered_blade')).toBe(true)

    // 2. 12px strip passes human-only (10x5 -> minPx=11) threshold but fails when large (14x7 -> minPx=15) exists.
    const diagStrip: readonly { readonly x: number; readonly y: number }[] = [
      { x: 250, y: 350 },
      { x: 320, y: 385 },
      { x: 314.633, y: 395.733 },
      { x: 244.633, y: 360.733 },
    ]
    const humanOnlyRes = compileScene(
      withDoc((d) => {
        d.requiredRoutes = []
        d.actorProfiles = [d.actorProfiles[0]!]
        d.requiredRoutes = []
        d.staticBlockers.push({
          id: 'diag_strip',
          tierId: 't0',
          label: 'Diagonal Strip',
          sourceRef: 'manual:diag',
          poly: [...diagStrip],
        })
      }),
    )
    expect(humanOnlyRes.report.ok).toBe(true)
    const largeProfileRes = compileScene(
      withDoc((d) => {
        d.requiredRoutes = []
        d.staticBlockers.push({
          id: 'diag_strip',
          tierId: 't0',
          label: 'Diagonal Strip',
          sourceRef: 'manual:diag',
          poly: [...diagStrip],
        })
      }),
    )
    expect(largeProfileRes.report.ok).toBe(false)
    expect(largeProfileRes.report.errors.some((e) => e.code === 'thinObstacle' && e.subjectId === 'blocker_diag_strip')).toBe(true)

    // 3. Conditional route whose unlockFlag matches ZERO connectors must STILL fail if already reachable in base state.
    const leakZeroConnRes = compileScene(
      withDoc((d) => {
        d.connectors = d.connectors.map((c) => (c.id === 'garden_ramp' ? { ...c, unlockFlag: undefined } : c))
        d.requiredRoutes[0]!.worldCondition = 'typo_unmatched_flag'
      }),
    )
    expect(leakZeroConnRes.report.ok).toBe(false)
    expect(leakZeroConnRes.report.errors.some((e) => e.code === 'conditionalStateMismatch')).toBe(true)

    // 4. Duplicate exclusionZones ID fails closed.
    const dupExclRes = compileScene(
      withDoc((d) => {
        d.exclusionZones.push({ ...d.exclusionZones[0]! })
      }),
    )
    expect(dupExclRes.report.ok).toBe(false)
    expect(dupExclRes.report.errors.some((e) => e.code === 'unknownReference' && e.message.includes('exclusionZone'))).toBe(true)

    // 5. Self-split WalkRegion (hole leaving 2px pinch strips around split) fails reachabilityIsomorphism even with empty spawns.
    const splitRegionRes = compileScene(
      withDoc((d) => {
        d.spawns = []
        d.portals = []
        d.requiredRoutes = []
        d.connectors = []
        d.staticBlockers = []
        d.exclusionZones = []
        d.tiers = [{ id: 't0', elevationUnits: 0 }]
        d.projection.tierOffsets = { t0: { x: 0, y: 0 } }
        d.walkRegions = [d.walkRegions[0]!]
        d.walkHoles = [
          {
            id: 'splitter_moat',
            regionId: 'courtyard_floor',
            poly: [
              { x: 280, y: 324 },
              { x: 320, y: 324 },
              { x: 320, y: 652 },
              { x: 280, y: 652 },
            ],
          },
        ]
      }),
    )
    expect(splitRegionRes.report.ok).toBe(false)
    expect(splitRegionRes.report.errors.some((e) => e.code === 'reachabilityIsomorphism')).toBe(true)
  })
})

describe('compiler: determinism', () => {
  it('produces identical SHA-256 hashes for identical documents and distinct walkHash on edit', () => {
    const a = compileScene(createSyntheticSpikeDocument())
    const b = compileScene(createSyntheticSpikeDocument())
    expect(a.bundle?.sourceHashes.walk).toMatch(/^[0-9a-f]{64}$/)
    expect(a.bundle?.sourceHashes.walk).toBe(b.bundle?.sourceHashes.walk)
    expect(a.bundle?.validationReportHash).toBe(b.bundle?.validationReportHash)
    expect(a.bundle?.publishRevision).toBe(b.bundle?.publishRevision)

    const doc = toEditableSceneDocument(createSyntheticSpikeDocument())
    doc.walkRegions[0]!.outer = [
      { x: 96, y: 320 },
      { x: 524, y: 320 },
      { x: 524, y: 656 },
      { x: 96, y: 656 },
    ]
    const c = compileScene(freezeEditableSceneDocument(doc)).bundle?.sourceHashes.walk
    expect(a.bundle?.sourceHashes.walk).not.toBe(c)
  })

  it('changes publishRevision when only projection metadata changes while keeping walkHash identical', () => {
    const a = compileScene(createSyntheticSpikeDocument()).bundle!
    const edited = withDoc((doc) => {
      doc.projection.tierOffsets.t1 = { x: 0, y: -100 }
    })
    const bRes = compileScene(freezeEditableSceneDocument(edited))
    expect(bRes.report.ok).toBe(true)
    const b = bRes.bundle!
    expect(b.sourceHashes.walk).toBe(a.sourceHashes.walk)
    expect(b.sourceHashes.projection).not.toBe(a.sourceHashes.projection)
    expect(b.publishRevision).not.toBe(a.publishRevision)
  })
})

describe('compiler: primary profile portal clearance & connector anchor border margins', () => {
  it('enforces primary spawn actorProfile padding on portal center & self-target clearance', () => {
    const portalCenterDoc = withDoc((doc) => {
      doc.spawns[0]!.actorProfileId = 'large'
      doc.portals[0]!.poly = [
        { x: 500, y: 580 },
        { x: 516, y: 580 },
        { x: 516, y: 630 },
        { x: 500, y: 630 },
      ]
    })
    const centerRes = compileScene(freezeEditableSceneDocument(portalCenterDoc))
    expect(centerRes.report.ok).toBe(false)
    expect(centerRes.report.errors.some((e) => e.code === 'portalOutsideWalk')).toBe(true)

    const selfTargetDoc = withDoc((doc) => {
      doc.spawns[0]!.actorProfileId = 'large'
      doc.portals[0]!.targetSceneId = doc.sceneId
      doc.portals[0]!.targetConnectorId = doc.portals[0]!.id
      doc.portals[0]!.targetSpawn = { x: 108, y: 400 }
      doc.portals[0]!.safeFootprintRadius = 2
    })
    const selfRes = compileScene(freezeEditableSceneDocument(selfTargetDoc))
    expect(selfRes.report.ok).toBe(false)
    expect(selfRes.report.errors.some((e) => e.code === 'portalTargetUnstandable')).toBe(true)
  })

  it('rejects connector entryAnchor inside wall border clearance margin', () => {
    const doc = withDoc((editable) => {
      editable.connectors[0]!.entryAnchor = { x: 515, y: 330 }
    })
    const res = compileScene(freezeEditableSceneDocument(doc))
    expect(res.report.ok).toBe(false)
    expect(res.report.errors.some((e) => e.code === 'connectorAnchorOutsideRegion')).toBe(true)
  })

  it('enforces self-scene bidirectional portal reciprocity, multi-tier endpoint ownership, and finite profile radii', () => {
    // 1. Bidirectional self-scene portal lacking reciprocal fails compileScene with zero cross-scene portals.
    const selfMissingReciprocal = withDoc((editable) => {
      editable.portals = [
        {
          id: 'self_gate',
          tierId: 't0',
          poly: [
            { x: 440, y: 580 },
            { x: 500, y: 580 },
            { x: 500, y: 630 },
            { x: 440, y: 630 },
          ],
          label: 'Self Gate',
          targetSceneId: editable.sceneId,
          targetConnectorId: 'nonexistent_reciprocal',
          targetSpawn: { x: 200, y: 400 },
          targetTierId: 't0',
          targetFacing: 'south',
          safeFootprintRadius: 14,
          bidirectional: true,
        },
      ]
    })
    const selfRecipRes = compileScene(freezeEditableSceneDocument(selfMissingReciprocal))
    expect(selfRecipRes.report.ok).toBe(false)
    expect(selfRecipRes.report.errors.some((e) => e.code === 'portalOutsideWalk')).toBe(true)

    // 2. Non-primary spawn, portal, and requiredRoute declared on t1 whose projected coordinates hit t0 fail tier ownership.
    const tierSpawnRes = compileScene(
      freezeEditableSceneDocument(
        withDoc((editable) => {
          editable.spawns.push({
            id: 'wrong_tier_spawn_2',
            tierId: 't1',
            point: { x: 200, y: 496 },
            actorProfileId: 'human',
          })
        }),
      ),
    )
    expect(tierSpawnRes.report.ok).toBe(false)
    expect(tierSpawnRes.report.errors.some((e) => e.code === 'spawnOutsideWalk' && e.subjectId === 'wrong_tier_spawn_2')).toBe(true)

    const tierPortalRes = compileScene(
      freezeEditableSceneDocument(
        withDoc((editable) => {
          editable.portals[0]!.tierId = 't1'
          editable.portals[0]!.poly = [
            { x: 440, y: 676 },
            { x: 500, y: 676 },
            { x: 500, y: 726 },
            { x: 440, y: 726 },
          ]
        }),
      ),
    )
    expect(tierPortalRes.report.ok).toBe(false)
    expect(tierPortalRes.report.errors.some((e) => e.code === 'portalOutsideWalk')).toBe(true)

    const tierRouteRes = compileScene(
      freezeEditableSceneDocument(
        withDoc((editable) => {
          editable.requiredRoutes.push({
            id: 'wrong_tier_route',
            actorProfileId: 'human',
            from: { point: { x: 200, y: 400 }, tierId: 't0' },
            to: { point: { x: 240, y: 496 }, tierId: 't1' },
            mustBeReachable: true,
          })
        }),
      ),
    )
    expect(tierRouteRes.report.ok).toBe(false)
    expect(tierRouteRes.report.errors.some((e) => e.code === 'requiredRouteUnreachable' && e.subjectId === 'wrong_tier_route')).toBe(true)

    // 3. Direct compileScene with NaN / Infinity actor profile radii fails closed.
    const nanProfileRes = compileScene(
      freezeEditableSceneDocument(
        withDoc((editable) => {
          editable.actorProfiles[0]!.footRadiusX = Number.NaN
        }),
      ),
    )
    expect(nanProfileRes.report.ok).toBe(false)
    expect(nanProfileRes.report.errors.some((e) => e.code === 'invalidPolygon')).toBe(true)

    const infProfileRes = compileScene(
      freezeEditableSceneDocument(
        withDoc((editable) => {
          editable.actorProfiles[0]!.plannerRadiusY = Number.POSITIVE_INFINITY
        }),
      ),
    )
    expect(infProfileRes.report.ok).toBe(false)
    expect(infProfileRes.report.errors.some((e) => e.code === 'invalidPolygon')).toBe(true)
  })
})
