// Mathematical architecture guard for v2 multi-tier WS 3D worlds:
// enforces solid building obstacles, walkable gate archways/stairs/bridges, elevation monotonicity, and zero deprecated kits.

import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { getKyNgoStepDef } from '@/core/ky-ngo/KyNgoCatalog'
import {
  buildKyNgo4bAssassinWaveSpecs,
  buildKyNgo5aRobberWaveSpecs,
  buildKyNgo9dBossSpec,
} from '@/core/ky-ngo/KyNgoCombatTrialHelper'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { getWorldZone, registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { getWorldSpawnsForZone } from '@/data/enemies/wave1Mobs'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { Ws3dElevationField } from '@/game/ws3d/ws3dElevation'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { getProtoZoneRoute } from '@/game/ws3d/ws3dProtoCatalog'
import { isProtoActorSolidOccluder, isProtoActorWalkableSurface } from '@/game/ws3d/ws3dProtoMeshBank'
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

  it('aligns all 17 canonical proto zones to connected heightfields with zero gate/stair occluders and preserves Wutong stair guard', () => {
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

      for (const npc of zone.npcPlacements ?? []) {
        const isMaPhuNpc = npc.npcId === 'npc_ma_phu' || npc.npcId.endsWith('_ma_phu')
        if (isMaPhuNpc || ['npc_tong_tieu_dau', 'npc_gia_hung_breakthrough_gate'].includes(npc.npcId)) {
          const nw = mapper.coreToWorldXZ(npc.position.x, npc.position.y)
          expect(hf.isWalkable(nw.wx, nw.wz), `${route.slug} npc ${npc.npcId} heightfield walkable`).toBe(true)
          expect(isZonePointBlocked(zone, npc.position.x, npc.position.y, 24), `${route.slug} npc ${npc.npcId} >=24px bundle clearance`).toBe(false)
          if (isMaPhuNpc) {
            for (const relay of zone.relayStations) {
              const rw = mapper.coreToWorldXZ(relay.position.x, relay.position.y)
              expect(
                Math.hypot(nw.wx - rw.wx, nw.wz - rw.wz),
                `${route.slug} npc_ma_phu must not overlap relay ${relay.id} hit cylinder`,
              ).toBeGreaterThanOrEqual(1.9)
            }
          }
        }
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

      expect(isProtoActorWalkableSurface('gh_terrace_balustrade', 'wall_fence')).toBe(false)
      expect(isProtoActorWalkableSurface('gh_stone_balustrade', 'wall_fence')).toBe(false)
      expect(isProtoActorWalkableSurface('gh_stair_balustrade', 'wall_fence')).toBe(false)
      expect(isProtoActorWalkableSurface('gh_corral_fence', 'wall_fence')).toBe(false)
      expect(isProtoActorWalkableSurface('gh_courtyard_wall', 'wall_fence')).toBe(false)

      if (zone.id === STARTER_ZONE_DEF.id) {
        // WUTONG-BUG-05 regression guard: carved NE 3D stairs stay walkable while immediate flanking boulders block.
        for (const [wx, wz] of [
          [32.0, -5.0],
          [32.0, -10.5],
        ] as const) {
          expect(hf.isWalkable(wx, wz), `NE stair step (${wx},${wz}) must be walkable in heightfield`).toBe(true)
          const core = mapper.worldXZToCore(wx, wz)
          expect(isZonePointBlocked(zone, core.x, core.y), `NE stair step (${wx},${wz}) must be walkable in bundle`).toBe(false)
        }
        for (const [wx, wz] of [
          [28.8, -5.0],
          [35.2, -5.0],
          [28.8, -10.5],
          [35.2, -10.5],
        ] as const) {
          expect(hf.isWalkable(wx, wz), `Flanking boulder (${wx},${wz}) must be blocked in heightfield`).toBe(false)
          const core = mapper.worldXZToCore(wx, wz)
          expect(isZonePointBlocked(zone, core.x, core.y), `Flanking boulder (${wx},${wz}) must be blocked in bundle`).toBe(true)
        }
      }
    }
  })

  it('keeps all Wave 6B/6C/6D/6E/6F Ky Ngo spawns, companion props, #4B/#5A ambush rings, and Thach That Bac Minh arena heightfield-walkable and unobstructed', () => {
    const publicRoot = path.join(PROJECT_ROOT, 'public')
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      if (!getWorldZone(entry.id)) {
        registerProductionZone(entry.zoneDef, entry.groundManifest)
      }
    }

    const failures: string[] = []
    for (const stepId of ['kn_01', 'kn_02', 'kn_03', 'kn_04a', 'kn_04b', 'kn_05a', 'kn_05b', 'kn_06a', 'kn_06b', 'kn_07a', 'kn_07b', 'kn_07c', 'kn_08a', 'kn_08b', 'kn_08c', 'kn_09a', 'kn_09b', 'kn_09c', 'kn_09d'] as const) {
      const step = getKyNgoStepDef(stepId)!
      for (const zoneId of step.spawnZones) {
        const zone = getWorldZone(zoneId)
        const route = getProtoZoneRoute(zoneId)
        const pt = step.spawnPointsByZone[zoneId]
        if (!zone || !route || !pt) continue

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

        const propPt = { x: pt.x + 36, y: pt.y + 8 }
        const npcW = mapper.coreToWorldXZ(pt.x, pt.y)
        const propW = mapper.coreToWorldXZ(propPt.x, propPt.y)

        if (!hf.isWalkable(npcW.wx, npcW.wz) || isZonePointBlocked(zone, pt.x, pt.y, 16)) {
          failures.push(`${stepId}@${zoneId} NPC (${pt.x},${pt.y}) world=(${npcW.wx.toFixed(1)},${npcW.wz.toFixed(1)}) hf=${hf.isWalkable(npcW.wx, npcW.wz)} blk=${isZonePointBlocked(zone, pt.x, pt.y, 16)}`)
        }
        if (!hf.isWalkable(propW.wx, propW.wz) || isZonePointBlocked(zone, propPt.x, propPt.y, 14)) {
          failures.push(`${stepId}@${zoneId} PROP (${propPt.x},${propPt.y}) world=(${propW.wx.toFixed(1)},${propW.wz.toFixed(1)}) hf=${hf.isWalkable(propW.wx, propW.wz)} blk=${isZonePointBlocked(zone, propPt.x, propPt.y, 14)}`)
        }
        for (const npc of zone.npcPlacements ?? []) {
          const nw = mapper.coreToWorldXZ(npc.position.x, npc.position.y)
          const dNpc = Math.hypot(nw.wx - npcW.wx, nw.wz - npcW.wz)
          const dProp = Math.hypot(nw.wx - propW.wx, nw.wz - propW.wz)
          if (Math.min(dNpc, dProp) < 1.8) {
            failures.push(`${stepId}@${zoneId} overlaps NPC ${npc.npcId} (dist=${Math.min(dNpc, dProp).toFixed(2)}m)`)
          }
        }
        for (const spot of zone.islandSpots ?? []) {
          const sw = mapper.coreToWorldXZ(spot.position.x, spot.position.y)
          const dNpc = Math.hypot(sw.wx - npcW.wx, sw.wz - npcW.wz)
          const dProp = Math.hypot(sw.wx - propW.wx, sw.wz - propW.wz)
          if (Math.min(dNpc, dProp) < 1.8) {
            failures.push(`${stepId}@${zoneId} overlaps islandSpot ${spot.spotId} (dist=${Math.min(dNpc, dProp).toFixed(2)}m)`)
          }
        }
        for (const actor of scene.staticActors) {
          const cat = scene.meshes[actor.meshSlot]?.category ?? 'prop'
          if (!isProtoActorSolidOccluder(actor.meshSlot, cat, actor.id)) continue
          const dNpc = Math.hypot(actor.pos[0] - npcW.wx, actor.pos[2] - npcW.wz)
          const dProp = Math.hypot(actor.pos[0] - propW.wx, actor.pos[2] - propW.wz)
          if (Math.min(dNpc, dProp) < 1.4) {
            failures.push(`${stepId}@${zoneId} clips solid actor ${actor.id}[${actor.meshSlot}/${cat}] (dist=${Math.min(dNpc, dProp).toFixed(2)}m)`)
          }
        }
        if (stepId === 'kn_09d') {
          const bossSpec = buildKyNgo9dBossSpec({
            spawn: {
              spawnId: 'check',
              stepId: 'kn_09d',
              chainId: 'kn_09_thai_huyen',
              zoneId,
              position: pt,
              spawnedAtMs: 0,
              expiresAtMs: 1_000_000,
              engaged: false,
              source: 'debug_forced',
            },
            zoneId,
            anchorPos: pt,
            playerRealmId: 'grandmaster',
          })
          const bw = mapper.coreToWorldXZ(bossSpec.position.x, bossSpec.position.y)
          if (!hf.isWalkable(bw.wx, bw.wz) || isZonePointBlocked(zone, bossSpec.position.x, bossSpec.position.y, 18)) {
            failures.push(`kn_09d@${zoneId} BOSS (${bossSpec.position.x},${bossSpec.position.y}) hf=${hf.isWalkable(bw.wx, bw.wz)} blk=${isZonePointBlocked(zone, bossSpec.position.x, bossSpec.position.y, 18)}`)
          }
        }
        if (stepId === 'kn_04b' || stepId === 'kn_05a') {
          const wave =
            stepId === 'kn_04b'
              ? buildKyNgo4bAssassinWaveSpecs({
                  spawn: {
                    spawnId: 'check',
                    stepId: 'kn_04b',
                    chainId: 'kn_04_than_chieu',
                    zoneId,
                    position: pt,
                    spawnedAtMs: 0,
                    expiresAtMs: 1_000_000,
                    engaged: false,
                    source: 'debug_forced',
                  },
                  zoneId,
                  anchorPos: pt,
                  playerRealmId: 'postnatal',
                })
              : buildKyNgo5aRobberWaveSpecs({
                  spawn: {
                    spawnId: 'check',
                    stepId: 'kn_05a',
                    chainId: 'kn_05_bao_vu',
                    zoneId,
                    position: pt,
                    spawnedAtMs: 0,
                    expiresAtMs: 1_000_000,
                    engaged: false,
                    source: 'debug_forced',
                  },
                  zoneId,
                  anchorPos: pt,
                  playerRealmId: 'postnatal',
                })
          for (const attacker of wave) {
            const aw = mapper.coreToWorldXZ(attacker.position.x, attacker.position.y)
            if (!hf.isWalkable(aw.wx, aw.wz) || isZonePointBlocked(zone, attacker.position.x, attacker.position.y, 14)) {
              failures.push(`${stepId}@${zoneId} ATTACKER ${attacker.id} (${attacker.position.x},${attacker.position.y}) world=(${aw.wx.toFixed(1)},${aw.wz.toFixed(1)}) hf=${hf.isWalkable(aw.wx, aw.wz)} blk=${isZonePointBlocked(zone, attacker.position.x, attacker.position.y, 14)}`)
            }
          }
        }
      }
    }
    expect(failures).toEqual([])

    // Wave 6E: Thach That Bac Minh inner circular arena (center world 0, -23, R <= 6.2m) must be 100% obstacle-free walkable!
    const dongPhuZone = getWorldZone('dong_phu_vo_luong_son')!
    const dongPhuRoute = getProtoZoneRoute('dong_phu_vo_luong_son')!
    const dpDir = path.join(publicRoot, dongPhuRoute.sceneDir)
    const dpScene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(dpDir, dongPhuRoute.sceneFile), 'utf8')) as unknown,
    )
    const dpHf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse(
        JSON.parse(fs.readFileSync(path.join(dpDir, dpScene.landscape.heightfieldUrl), 'utf8')) as unknown,
      ),
    )
    const dpMapper = createProtoCoordMapper(dpScene, dongPhuZone)
    const bacMinhBlocked: string[] = []
    for (let dx = -6.0; dx <= 6.0; dx += 0.5) {
      for (let dz = -6.0; dz <= 6.0; dz += 0.5) {
        if (Math.hypot(dx, dz) > 6.2) continue
        const wx = dx
        const wz = -23.0 + dz
        const core = dpMapper.worldXZToCore(wx, wz)
        if (!dpHf.isWalkable(wx, wz) || isZonePointBlocked(dongPhuZone, core.x, core.y, 12)) {
          bacMinhBlocked.push(`(${wx.toFixed(1)},${wz.toFixed(1)})`)
        }
      }
    }
    expect(bacMinhBlocked).toEqual([])

    // Wave 6G: Dao Hiep Khach North Summit circular Boss Duel terrace (center world 0, -24.5, R <= 12.0m) must be 100% obstacle-free walkable!
    const dhkZone = getWorldZone('dao_hiep_khach')!
    const dhkRoute = getProtoZoneRoute('dao_hiep_khach')!
    const dhkDir = path.join(publicRoot, dhkRoute.sceneDir)
    const dhkScene = ws3dWutongSceneSchema.parse(
      JSON.parse(fs.readFileSync(path.join(dhkDir, dhkRoute.sceneFile), 'utf8')) as unknown,
    )
    const dhkHf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse(
        JSON.parse(fs.readFileSync(path.join(dhkDir, dhkScene.landscape.heightfieldUrl), 'utf8')) as unknown,
      ),
    )
    const dhkMapper = createProtoCoordMapper(dhkScene, dhkZone)
    const dhkSummitBlocked: string[] = []
    for (let dx = -12.0; dx <= 12.0; dx += 1.0) {
      for (let dz = -12.0; dz <= 12.0; dz += 1.0) {
        if (Math.hypot(dx, dz) > 12.0) continue
        const wx = dx
        const wz = -24.5 + dz
        const core = dhkMapper.worldXZToCore(wx, wz)
        if (!dhkHf.isWalkable(wx, wz) || isZonePointBlocked(dhkZone, core.x, core.y, 12)) {
          dhkSummitBlocked.push(`(${wx.toFixed(1)},${wz.toFixed(1)})`)
        }
      }
    }
    expect(dhkSummitBlocked).toEqual([])
  })
})
