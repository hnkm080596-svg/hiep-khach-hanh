// Synthetic spike scenes (R0 ADR-009 / SPEC section 16 fixtures).
// Neutral geometry authored fresh for R1 verification:
//   - Primary (`mcs_synthetic_zone`): two tiers, three walk regions (including conditionally
//     connected sealed_cave), one permanent hole, one static blocker, one unconditional
//     ramp connector, one conditional drawbridge connector, two actor profiles, and a
//     story-gated bidirectional portal to `mcs_synthetic_annex`.
//   - Annex (`mcs_synthetic_annex`): second unrelated neutral scene proving multi-map reuse
//     (I-12) and two-way portal safe-spawn validation.
// Contains zero Thon Vo Danh (old or new) coordinates, names, or layout.

import type { SceneDocument } from '../src/domain/sceneDocument'
import { createEmptySceneDocument, createVisualBackdrop } from '../src/domain/sceneDocument'

export const SYNTHETIC_SCENE_ID = 'mcs_synthetic_zone'
export const SYNTHETIC_ZONE_ID = SYNTHETIC_SCENE_ID
export const SYNTHETIC_ANNEX_SCENE_ID = 'mcs_synthetic_annex'
export const SYNTHETIC_CANVAS = { width: 1024, height: 768 }

/**
 * Builds the canonical primary synthetic spike SceneDocument.
 * Layout invariants (asserted by tests):
 *  - t0 courtyard and t1 terrace are separated by an 80px projected gap;
 *  - `garden_ramp` unconditionally bridges courtyard -> terrace_garden;
 *  - `sealed_cave` stays unreachable while `flag_cave_bridge_lowered` is false, and
 *    becomes reachable via `cave_drawbridge` when that flag is active;
 *  - `courtyard_statue` static blocker leaves > 56px gap from `old_well` (no L5 wedge).
 */
export function createSyntheticSpikeDocument(): SceneDocument {
  const empty = createEmptySceneDocument(
    SYNTHETIC_SCENE_ID,
    SYNTHETIC_CANVAS.width,
    SYNTHETIC_CANVAS.height,
  )
  const backdrop = createVisualBackdrop('checker', 'Synthetic Grid')
  return {
    ...empty,
    projection: {
      projectionId: 'mcs-ortho-25d-v1',
      version: 1,
      canvas: { ...SYNTHETIC_CANVAS },
      scale: 1,
      tierOffsets: {
        t0: { x: 0, y: 0 },
        t1: { x: 0, y: -96 },
      },
      yPositive: 'down',
    },
    tiers: [
      { id: 't0', elevationUnits: 0 },
      { id: 't1', elevationUnits: 24 },
    ],
    actorProfiles: [
      { id: 'human', footRadiusX: 10, footRadiusY: 5, plannerRadiusX: 15, plannerRadiusY: 9 },
      { id: 'large', footRadiusX: 14, footRadiusY: 7, plannerRadiusX: 20, plannerRadiusY: 12 },
    ],
    walkRegions: [
      {
        id: 'courtyard_floor',
        tierId: 't0',
        authoringSource: 'user-drawn',
        outer: [
          { x: 96, y: 320 },
          { x: 520, y: 320 },
          { x: 520, y: 656 },
          { x: 96, y: 656 },
        ],
      },
      {
        id: 'terrace_garden',
        tierId: 't1',
        authoringSource: 'user-drawn',
        outer: [
          { x: 600, y: 240 },
          { x: 944, y: 240 },
          { x: 944, y: 520 },
          { x: 600, y: 520 },
        ],
      },
      {
        id: 'sealed_cave',
        tierId: 't0',
        authoringSource: 'user-drawn',
        outer: [
          { x: 40, y: 40 },
          { x: 240, y: 40 },
          { x: 240, y: 180 },
          { x: 40, y: 180 },
        ],
      },
    ],
    walkHoles: [
      {
        id: 'old_well',
        regionId: 'courtyard_floor',
        poly: [
          { x: 288, y: 440 },
          { x: 352, y: 440 },
          { x: 352, y: 504 },
          { x: 288, y: 504 },
        ],
      },
    ],
    staticBlockers: [
      {
        id: 'courtyard_statue',
        tierId: 't0',
        label: 'Test Plinth',
        sourceRef: 'provisional:plinth_01',
        poly: [
          { x: 128, y: 520 },
          { x: 188, y: 520 },
          { x: 188, y: 576 },
          { x: 128, y: 576 },
        ],
      },
    ],
    exclusionZones: [
      {
        id: 'spawn_keepclear',
        kind: 'keepClear',
        priority: 1,
        poly: [
          { x: 160, y: 360 },
          { x: 280, y: 360 },
          { x: 280, y: 440 },
          { x: 160, y: 440 },
        ],
        tierId: 't0',
      },
    ],
    connectors: [
      {
        id: 'garden_ramp',
        kind: 'ramp',
        fromRegionId: 'courtyard_floor',
        toRegionId: 'terrace_garden',
        tierFrom: 't0',
        tierTo: 't1',
        corridorPoly: [
          { x: 520, y: 380 },
          { x: 600, y: 380 },
          { x: 600, y: 470 },
          { x: 520, y: 470 },
        ],
        entryAnchor: { x: 510, y: 425 },
        exitAnchor: { x: 610, y: 425 },
        bidirectional: true,
      },
      {
        id: 'cave_drawbridge',
        kind: 'bridge',
        fromRegionId: 'courtyard_floor',
        toRegionId: 'sealed_cave',
        tierFrom: 't0',
        tierTo: 't0',
        corridorPoly: [
          { x: 110, y: 180 },
          { x: 190, y: 180 },
          { x: 190, y: 320 },
          { x: 110, y: 320 },
        ],
        entryAnchor: { x: 150, y: 332 },
        exitAnchor: { x: 150, y: 168 },
        bidirectional: true,
        unlockFlag: 'flag_cave_bridge_lowered',
      },
    ],
    spawns: [
      {
        id: 'start_plaza',
        tierId: 't0',
        point: { x: 200, y: 400 },
        actorProfileId: 'human',
      },
    ],
    portals: [
      {
        id: 'exit_stub',
        tierId: 't0',
        poly: [
          { x: 440, y: 580 },
          { x: 500, y: 580 },
          { x: 500, y: 630 },
          { x: 440, y: 630 },
        ],
        label: 'Annex Gate',
        targetSceneId: SYNTHETIC_ANNEX_SCENE_ID,
        targetConnectorId: 'annex_return_portal',
        targetSpawn: { x: 180, y: 260 },
        targetTierId: 't0',
        targetFacing: 'east',
        safeFootprintRadius: 14,
        requiredStoryFlag: 'flag_annex_pass',
        bidirectional: true,
      },
    ],
    requiredRoutes: [
      {
        id: 'courtyard_to_garden',
        actorProfileId: 'human',
        from: { point: { x: 200, y: 400 }, tierId: 't0' },
        to: { point: { x: 750, y: 300 }, tierId: 't1' },
        mustBeReachable: true,
      },
      {
        id: 'courtyard_to_cave',
        actorProfileId: 'human',
        from: { point: { x: 200, y: 400 }, tierId: 't0' },
        to: { point: { x: 150, y: 110 }, tierId: 't0' },
        mustBeReachable: true,
        worldCondition: 'flag_cave_bridge_lowered',
      },
    ],
    artSourceHashes: { visualBackdrop: backdrop.artSha256 },
    visualBackdrop: backdrop,
    navigationStatus: 'draft',
    revision: 1,
  }
}

/**
 * Second independent synthetic scene (`mcs_synthetic_annex`) paired with
 * `mcs_synthetic_zone` to prove multi-map reuse (I-12) and bidirectional
 * cross-scene portal safe-spawn validation (R1 #7).
 */
export function createSyntheticAnnexDocument(): SceneDocument {
  const empty = createEmptySceneDocument(
    SYNTHETIC_ANNEX_SCENE_ID,
    SYNTHETIC_CANVAS.width,
    SYNTHETIC_CANVAS.height,
  )
  const annexBackdrop = createVisualBackdrop('solid', 'Annex Slate')
  return {
    ...empty,
    walkRegions: [
      {
        id: 'annex_courtyard',
        tierId: 't0',
        authoringSource: 'user-drawn',
        outer: [
          { x: 80, y: 160 },
          { x: 920, y: 160 },
          { x: 920, y: 620 },
          { x: 80, y: 620 },
        ],
      },
    ],
    staticBlockers: [
      {
        id: 'annex_obelisk',
        tierId: 't0',
        label: 'Annex Obelisk',
        sourceRef: 'provisional:obelisk_01',
        poly: [
          { x: 500, y: 300 },
          { x: 620, y: 300 },
          { x: 620, y: 420 },
          { x: 500, y: 420 },
        ],
      },
    ],
    spawns: [
      {
        id: 'annex_spawn',
        tierId: 't0',
        point: { x: 180, y: 260 },
        actorProfileId: 'human',
      },
    ],
    portals: [
      {
        id: 'annex_return_portal',
        tierId: 't0',
        poly: [
          { x: 120, y: 480 },
          { x: 200, y: 480 },
          { x: 200, y: 540 },
          { x: 120, y: 540 },
        ],
        label: 'Return Gate',
        targetSceneId: SYNTHETIC_SCENE_ID,
        targetConnectorId: 'exit_stub',
        targetSpawn: { x: 420, y: 560 },
        targetTierId: 't0',
        targetFacing: 'west',
        safeFootprintRadius: 14,
        bidirectional: true,
      },
    ],
    requiredRoutes: [
      {
        id: 'annex_traverse',
        actorProfileId: 'human',
        from: { point: { x: 180, y: 260 }, tierId: 't0' },
        to: { point: { x: 780, y: 500 }, tierId: 't0' },
        mustBeReachable: true,
      },
    ],
    artSourceHashes: { visualBackdrop: annexBackdrop.artSha256 },
    visualBackdrop: annexBackdrop,
    navigationStatus: 'draft',
    revision: 1,
  }
}
