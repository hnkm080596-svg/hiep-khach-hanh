// Mathematical architecture guard for v2 multi-tier WS 3D worlds:
// enforces solid building obstacles, walkable gate archways/stairs/bridges, elevation monotonicity, and zero deprecated kits.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { getWorldZone, registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { getWorldSpawnsForZone } from '@/data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { Ws3dElevationField } from '@/game/ws3d/ws3dElevation'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { getProtoZoneRoute } from '@/game/ws3d/ws3dProtoCatalog'
import { isProtoActorSolidOccluder } from '@/game/ws3d/ws3dProtoMeshBank'
import { createProtoCoordMapper, ws3dWutongSceneSchema } from '@/game/ws3d/ws3dProtoSchema'
import {
  WS3D_PX_PER_METER_X,
  WS3D_PX_PER_METER_Z,
  ws3dSceneManifestSchema,
} from '@/game/ws3d/ws3dSchema'
import { PROJECT_ROOT } from './helpers/scanFiles'

const WS3D_ROOT = path.join(PROJECT_ROOT, 'public', 'assets', 'ws3d')

describe('architecture: WS 3D v2 multi-tier walkable clearance, stairs, bridges, and gate invariants', () => {
  it('ensures deprecated jiangnan_village kit is removed and every v2 scene aligns solid buildings, walkable arches, stairs, and bridges', () => {
    expect(fs.existsSync(path.join(WS3D_ROOT, 'kits', 'jiangnan_village'))).toBe(false)

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }

    const publicRoot = path.join(PROJECT_ROOT, 'public')
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const zone = entry.zoneDef
      const slug = entry.groundManifest.slug
      const protoRoute = getProtoZoneRoute(zone.id)
      if (protoRoute && fs.existsSync(path.join(publicRoot, protoRoute.sceneDir, protoRoute.sceneFile))) {
        continue
      }
      const scenePath = path.join(WS3D_ROOT, 'maps', slug, 'scene3d.json')
      const parsed = ws3dSceneManifestSchema.safeParse(JSON.parse(fs.readFileSync(scenePath, 'utf8')) as unknown)
      expect(parsed.success, `${slug}: ${parsed.success ? '' : parsed.error.message}`).toBe(true)
      if (!parsed.success) continue
      const scene = parsed.data
      const elevation = new Ws3dElevationField(scene)

      // Solid buildings must block their interior centers; open village gate arches must remain walkable through center.
      for (const b of scene.buildings) {
        const cx = Math.round(b.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(b.wz * WS3D_PX_PER_METER_Z)
        if (b.model === 'village_gate_arch.glb') {
          expect(
            isZonePointBlocked(zone, cx, cy),
            `${slug} gate arch ${b.id} walkthrough center (${cx},${cy}) must be walkable`,
          ).toBe(false)
        } else {
          expect(
            isZonePointBlocked(zone, cx, cy),
            `${slug} building ${b.id} (${b.model}) center (${cx},${cy}) must be blocked`,
          ).toBe(true)
        }
      }

      // Every staircase center must be walkable and smoothly interpolate elevation from fromY to toY.
      for (const stair of scene.stairs) {
        const cx = Math.round(stair.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(stair.wz * WS3D_PX_PER_METER_Z)
        expect(
          isZonePointBlocked(zone, cx, cy),
          `${slug} stair ${stair.id} center (${cx},${cy}) must be walkable`,
        ).toBe(false)
        const midY = elevation.getGroundHeight(stair.wx, stair.wz)
        expect(midY).toBeCloseTo((stair.fromY + stair.toY) * 0.5, 2)
      }

      // Every bridge center must be walkable and report dry arched deck height.
      for (const br of scene.bridges) {
        const cx = Math.round(br.wx * WS3D_PX_PER_METER_X)
        const cy = Math.round(br.wz * WS3D_PX_PER_METER_Z)
        expect(
          isZonePointBlocked(zone, cx, cy),
          `${slug} bridge ${br.id} center (${cx},${cy}) must be walkable`,
        ).toBe(false)
        expect(elevation.isDryAt(br.wx, br.wz), `${slug} bridge ${br.id} must be dry`).toBe(true)
        expect(elevation.getGroundHeight(br.wx, br.wz)).toBeCloseTo(br.wy + br.archHeightM, 2)
      }
    }
  })

  it('aligns all 11 canonical proto zones to connected heightfields with zero gate/stair occluders and preserves Wutong stair guard', () => {
    const publicRoot = path.join(PROJECT_ROOT, 'public')
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }

    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const zone = entry.zoneDef
      const route = getProtoZoneRoute(zone.id)
      expect(route, `Missing proto route for ${zone.id}`).not.toBeNull()
      if (!route) continue

      const sceneDir = path.join(publicRoot, route.sceneDir)
      const scene = ws3dWutongSceneSchema.parse(
        JSON.parse(fs.readFileSync(path.join(sceneDir, route.sceneFile), 'utf8')) as unknown,
      )
      const hf = new Ws3dHeightfield(
        ws3dHeightfieldSchema.parse(
          JSON.parse(fs.readFileSync(path.join(sceneDir, scene.landscape.heightfieldUrl), 'utf8')) as unknown,
        ),
      )
      const mapper = createProtoCoordMapper(scene, zone)
      expect(zone.pxPerMeter, `${zone.id} missing calibrated pxPerMeter`).toBeDefined()
      expect(zone.pxPerMeter!, `${zone.id} pxPerMeter parity`).toBeCloseTo(mapper.pxPerMeterX, 2)

      const spawn = scene.anchors.spawn
      expect(hf.isWalkable(spawn[0], spawn[2]), `${route.slug} spawn heightfield walkable`).toBe(true)
      const spawnCore = mapper.worldXZToCore(spawn[0], spawn[2])
      expect(isZonePointBlocked(zone, spawnCore.x, spawnCore.y), `${route.slug} spawn bundle walkable`).toBe(false)

      const bandit = scene.anchors.banditZone?.center
      if (bandit) {
        expect(hf.isWalkable(bandit[0], bandit[2]), `${route.slug} bandit center walkable`).toBe(true)
        if (zone.id === STARTER_ZONE_DEF.id) {
          expect(hf.sampleHeight(bandit[0], bandit[2]) - hf.sampleHeight(spawn[0], spawn[2])).toBeGreaterThanOrEqual(3.5)
        }
      }

      for (const anchor of [
        ...scene.anchors.npcs.map((n) => n.pos),
        ...scene.anchors.portals.map((p) => p.pos),
        ...scene.anchors.gatherNodes.map((g) => g.pos),
        scene.anchors.shrine,
        ...(scene.anchors.banditZone ? [scene.anchors.banditZone.gatePos] : []),
      ]) {
        expect(hf.isWalkable(anchor[0], anchor[2]), `${route.slug} anchor (${anchor[0]},${anchor[2]}) hf`).toBe(true)
        const core = mapper.worldXZToCore(anchor[0], anchor[2])
        expect(isZonePointBlocked(zone, core.x, core.y), `${route.slug} anchor (${core.x},${core.y}) bundle`).toBe(false)
      }

      for (const sp of getWorldSpawnsForZone(zone.id)) {
        for (const pt of [sp.position, ...(sp.patrolWaypoints ?? [])]) {
          const w = mapper.coreToWorldXZ(pt.x, pt.y)
          expect(hf.isWalkable(w.wx, w.wz), `${route.slug} enemy ${sp.spawnId} (${pt.x},${pt.y}) hf`).toBe(true)
          expect(isZonePointBlocked(zone, pt.x, pt.y), `${route.slug} enemy ${sp.spawnId} (${pt.x},${pt.y}) bundle`).toBe(false)
        }
      }

      for (const actor of scene.staticActors) {
        const cat = scene.meshes[actor.meshSlot]?.category ?? 'prop'
        const occludes = isProtoActorSolidOccluder(actor.meshSlot, cat, actor.id)
        if (cat === 'gate' || cat === 'stair' || cat === 'ground_road') {
          expect(occludes, `${route.slug} non-building ${actor.id} (${cat}) must never occlude`).toBe(false)
        }
      }

      if (zone.id === STARTER_ZONE_DEF.id) {
        // WUTONG-BUG-05 regression guard: east stone stairs must stay walkable while immediate flanking boulders block.
        for (const [wx, wz] of [
          [34.0, -10.0],
          [36.0, -19.5],
        ] as const) {
          expect(hf.isWalkable(wx, wz), `East stair step (${wx},${wz}) must be walkable in heightfield`).toBe(true)
          const core = mapper.worldXZToCore(wx, wz)
          expect(isZonePointBlocked(zone, core.x, core.y), `East stair step (${wx},${wz}) must be walkable in bundle`).toBe(false)
        }
        for (const [wx, wz] of [
          [32.5, -10.0],
          [35.5, -10.0],
          [34.5, -19.5],
          [37.5, -19.5],
        ] as const) {
          expect(hf.isWalkable(wx, wz), `Flanking boulder (${wx},${wz}) must be blocked in heightfield`).toBe(false)
          const core = mapper.worldXZToCore(wx, wz)
          expect(isZonePointBlocked(zone, core.x, core.y), `Flanking boulder (${wx},${wz}) must be blocked in bundle`).toBe(true)
        }
      }
    }
  })
})
