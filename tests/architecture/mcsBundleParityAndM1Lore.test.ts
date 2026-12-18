// Verifies all 14 WS 3D compiled zone bundles, M1 Thanh Phong Thon lore exclusions,
// and walkability alignment for safeSpawn, relay stations, portals, targetSpawns, NPCs, spawns, and resource nodes.

import fs from 'node:fs'
import path from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { adaptMcsCompiledBundle } from '@/core/world/mcsBundleAdapter'
import { isZonePointBlocked } from '@/core/world/WorldMovementSystem'
import { registerProductionZone } from '@/core/world/WorldZoneRegistry'
import { computeGuidingWindWaypoints } from '@/game/ws3d/ws3dGuidingWindNav'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from '@/game/ws3d/ws3dHeightfield'
import { resolveGroundClickRay } from '@/game/ws3d/ws3dInputBindings'
import { isProtoActorWalkableSurface } from '@/game/ws3d/ws3dProtoMeshBank'
import { createProtoCoordMapper, type Ws3dWutongScene } from '@/game/ws3d/ws3dProtoSchema'
import { Ws3dWalkableSurfaceIndex } from '@/game/ws3d/ws3dWalkableSurface'
import { getWorldSpawnsForZone, STARTER_ZONE_SPAWNS, WAVE1_ENEMY_TEMPLATES } from '@/data/enemies/wave1Mobs'
import { CAI_BANG_ZONE_DEF, CAI_BANG_ZONE_GROUND_MANIFEST } from '@/data/maps/caiBangZoneManifest'
import { DAO_HOA_ZONE_DEF, DAO_HOA_ZONE_GROUND_MANIFEST } from '@/data/maps/daoHoaZoneManifest'
import {
  DU_TIEN_DAO_BOAT_DOCK_POSITION,
  DU_TIEN_DAO_ZONE_DEF,
  DU_TIEN_DAO_ZONE_GROUND_MANIFEST,
} from '@/data/maps/duTienDaoZoneManifest'
import { FOOT_THIEU_LAM_ZONE_DEF, FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST } from '@/data/maps/footThieuLamZoneManifest'
import { FOOT_VO_DANG_ZONE_DEF, FOOT_VO_DANG_ZONE_GROUND_MANIFEST } from '@/data/maps/footVoDangZoneManifest'
import { GIA_HUNG_TOWN_DEF, GIA_HUNG_ZONE_GROUND_MANIFEST } from '@/data/maps/giaHungZoneManifest'
import { HAC_THUY_GROUND_MANIFEST, HAC_THUY_TOWN_DEF } from '@/data/maps/hacThuyZoneManifest'
import { LAC_DUONG_GROUND_MANIFEST, LAC_DUONG_TOWN_DEF } from '@/data/maps/lacDuongZoneManifest'
import { NGU_DOC_ZONE_DEF, NGU_DOC_ZONE_GROUND_MANIFEST } from '@/data/maps/nguDocZoneManifest'
import { ROAD_HIEM_DIA_GROUND_MANIFEST, ROAD_HIEM_DIA_ZONE_DEF } from '@/data/maps/roadHiemDiaZoneManifest'
import { ROAD_SO_CAP_GROUND_MANIFEST, ROAD_SO_CAP_ZONE_DEF } from '@/data/maps/roadSoCapZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { THIEU_LAM_ZONE_DEF, THIEU_LAM_ZONE_GROUND_MANIFEST } from '@/data/maps/thieuLamZoneManifest'
import { VO_DANG_ZONE_DEF, VO_DANG_ZONE_GROUND_MANIFEST } from '@/data/maps/voDangZoneManifest'
import { VO_LUONG_SON_ZONE_DEF, VO_LUONG_SON_ZONE_GROUND_MANIFEST } from '@/data/maps/voLuongSonZoneManifest'
import { DONG_PHU_VO_LUONG_SON_ZONE_DEF, DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST } from '@/data/maps/dongPhuVoLuongSonZoneManifest'
import { DAO_HIEP_KHACH_GROUND_MANIFEST, DAO_HIEP_KHACH_ZONE_DEF } from '@/data/maps/daoHiepKhachZoneManifest'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { PROJECT_ROOT, readRepoFile } from './helpers/scanFiles'

const INTERCONNECTED_ZONES = [
  {
    slug: 'thanh_phong_thon',
    manifestPath: 'src/data/maps/starterZoneManifest.ts',
    zoneDef: STARTER_ZONE_DEF,
    groundManifest: STARTER_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_gia_hung',
    manifestPath: 'src/data/maps/giaHungZoneManifest.ts',
    zoneDef: GIA_HUNG_TOWN_DEF,
    groundManifest: GIA_HUNG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'road_so_cap_giang_nam',
    manifestPath: 'src/data/maps/roadSoCapZoneManifest.ts',
    zoneDef: ROAD_SO_CAP_ZONE_DEF,
    groundManifest: ROAD_SO_CAP_GROUND_MANIFEST,
  },
  {
    slug: 'foot_thieu_lam',
    manifestPath: 'src/data/maps/footThieuLamZoneManifest.ts',
    zoneDef: FOOT_THIEU_LAM_ZONE_DEF,
    groundManifest: FOOT_THIEU_LAM_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'sect_tung_son_thieu_lam',
    manifestPath: 'src/data/maps/thieuLamZoneManifest.ts',
    zoneDef: THIEU_LAM_ZONE_DEF,
    groundManifest: THIEU_LAM_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'foot_vo_dang',
    manifestPath: 'src/data/maps/footVoDangZoneManifest.ts',
    zoneDef: FOOT_VO_DANG_ZONE_DEF,
    groundManifest: FOOT_VO_DANG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'sect_vo_dang',
    manifestPath: 'src/data/maps/voDangZoneManifest.ts',
    zoneDef: VO_DANG_ZONE_DEF,
    groundManifest: VO_DANG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'sect_cai_bang',
    manifestPath: 'src/data/maps/caiBangZoneManifest.ts',
    zoneDef: CAI_BANG_ZONE_DEF,
    groundManifest: CAI_BANG_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_lac_duong',
    manifestPath: 'src/data/maps/lacDuongZoneManifest.ts',
    zoneDef: LAC_DUONG_TOWN_DEF,
    groundManifest: LAC_DUONG_GROUND_MANIFEST,
  },
  {
    slug: 'road_hiem_dia_tay_nam',
    manifestPath: 'src/data/maps/roadHiemDiaZoneManifest.ts',
    zoneDef: ROAD_HIEM_DIA_ZONE_DEF,
    groundManifest: ROAD_HIEM_DIA_GROUND_MANIFEST,
  },
  {
    slug: 'sect_dao_hoa_dao',
    manifestPath: 'src/data/maps/daoHoaZoneManifest.ts',
    zoneDef: DAO_HOA_ZONE_DEF,
    groundManifest: DAO_HOA_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'town_hac_thuy',
    manifestPath: 'src/data/maps/hacThuyZoneManifest.ts',
    zoneDef: HAC_THUY_TOWN_DEF,
    groundManifest: HAC_THUY_GROUND_MANIFEST,
  },
  {
    slug: 'sect_ngu_doc',
    manifestPath: 'src/data/maps/nguDocZoneManifest.ts',
    zoneDef: NGU_DOC_ZONE_DEF,
    groundManifest: NGU_DOC_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'tieu_vien_gia_vien',
    manifestPath: 'src/data/maps/duTienDaoZoneManifest.ts',
    zoneDef: DU_TIEN_DAO_ZONE_DEF,
    groundManifest: DU_TIEN_DAO_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'vo_luong_son',
    manifestPath: 'src/data/maps/voLuongSonZoneManifest.ts',
    zoneDef: VO_LUONG_SON_ZONE_DEF,
    groundManifest: VO_LUONG_SON_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'dong_phu_vo_luong_son',
    manifestPath: 'src/data/maps/dongPhuVoLuongSonZoneManifest.ts',
    zoneDef: DONG_PHU_VO_LUONG_SON_ZONE_DEF,
    groundManifest: DONG_PHU_VO_LUONG_SON_ZONE_GROUND_MANIFEST,
  },
  {
    slug: 'dao_hiep_khach',
    manifestPath: 'src/data/maps/daoHiepKhachZoneManifest.ts',
    zoneDef: DAO_HIEP_KHACH_ZONE_DEF,
    groundManifest: DAO_HIEP_KHACH_GROUND_MANIFEST,
  },
] as const

describe('architecture: WS 3D 17-zone bundle validity and M1 lore invariants', () => {
  it('validates all 17 compiled bundle.json files and ensures manifests adapt them without polygon literals', () => {
    expect(INTERCONNECTED_ZONES).toHaveLength(17)

    for (const entry of INTERCONNECTED_ZONES) {
      const srcBundlePath = path.join(PROJECT_ROOT, `src/data/maps/${entry.slug}.bundle.json`)
      expect(fs.existsSync(srcBundlePath), `Missing bundle ${srcBundlePath}`).toBe(true)
      const bundleRaw = JSON.parse(fs.readFileSync(srcBundlePath, 'utf8')) as {
        schemaVersion?: string
        compileReport?: { ok?: boolean; errors?: unknown[]; walkHash?: string }
      }
      expect(bundleRaw.schemaVersion).toBe('1.0.0-mcs')
      expect(bundleRaw.compileReport?.ok, `${entry.slug} compileReport.ok`).toBe(true)
      expect(bundleRaw.compileReport?.errors, `${entry.slug} compileReport.errors`).toEqual([])
      expect(typeof bundleRaw.compileReport?.walkHash, `${entry.slug} walkHash`).toBe('string')
      expect(bundleRaw.compileReport!.walkHash!.length, `${entry.slug} walkHash length`).toBeGreaterThanOrEqual(16)

      const adapted = adaptMcsCompiledBundle(bundleRaw)
      expect(adapted.sceneId).toBe(entry.slug)
      expect(adapted.zoneWidth).toBe(entry.zoneDef.width)
      expect(adapted.zoneHeight).toBe(entry.zoneDef.height)

      const manifestSource = readRepoFile(entry.manifestPath)
      expect(manifestSource).toContain('adaptMcsCompiledBundle')
      expect(manifestSource).not.toContain('walkableSurfaces:')
      expect(manifestSource).not.toContain('walkableObstacles:')
    }
  })

  it('decouples ws3dZoneBuilder and WorldMapContract from prop_tieu_xa and showConvoyCart', () => {
    const builderSource = readRepoFile('src/game/ws3d/ws3dZoneBuilder.ts')
    const contractSource = readRepoFile('src/core/world/WorldMapContract.ts')
    const starterManifestSource = readRepoFile('src/data/maps/starterZoneManifest.ts')

    expect(builderSource).not.toContain('prop_tieu_xa')
    expect(builderSource).not.toContain('showConvoyCart')
    expect(contractSource).not.toContain('showConvoyCart')
    expect(starterManifestSource).not.toContain('showConvoyCart')
  })

  it('excludes mob_dong_nhan_za001 from M1 enemy templates, starter spawns, and public catalog', () => {
    const templateIds = Object.keys(WAVE1_ENEMY_TEMPLATES)
    expect(templateIds).not.toContain('dong_nhan_za001')
    expect(templateIds).not.toContain('mob_dong_nhan_za001')

    for (const template of Object.values(WAVE1_ENEMY_TEMPLATES)) {
      expect(template.templateId).not.toContain('dong_nhan')
      expect(template.spritePackId).not.toContain('dong_nhan')
    }

    for (const spawn of STARTER_ZONE_SPAWNS) {
      expect(spawn.templateId).not.toContain('dong_nhan')
      expect(spawn.spritePackId).not.toContain('dong_nhan')
    }

    const catalogRaw = JSON.parse(readRepoFile('public/assets/asset-catalog.json')) as {
      spritePacks?: string[]
    }
    for (const pack of catalogRaw.spritePacks ?? []) {
      expect(pack).not.toContain('dong_nhan')
    }
  })

  it('keeps safeSpawn, relay stations, bidirectional portals, targetSpawns, NPCs, spawns, and resource nodes walkable across all 14 zones', () => {
    const zoneById = new Map(INTERCONNECTED_ZONES.map((z) => [z.zoneDef.id, z.zoneDef]))
    for (const entry of INTERCONNECTED_ZONES) {
      registerProductionZone(entry.zoneDef, entry.groundManifest)
    }

    for (const entry of INTERCONNECTED_ZONES) {
      const zone = entry.zoneDef
      expect(
        isZonePointBlocked(zone, zone.safeSpawn.x, zone.safeSpawn.y),
        `${zone.id} safeSpawn (${zone.safeSpawn.x},${zone.safeSpawn.y}) blocked`,
      ).toBe(false)

      for (const relay of zone.relayStations) {
        expect(
          isZonePointBlocked(zone, relay.position.x, relay.position.y),
          `${zone.id} relay ${relay.id} blocked`,
        ).toBe(false)
      }

      for (const portal of zone.portals) {
        expect(
          isZonePointBlocked(zone, portal.x, portal.y),
          `${zone.id} portal ${portal.id} blocked`,
        ).toBe(false)
        const targetZone = zoneById.get(portal.targetZoneId)
        expect(targetZone, `Missing targetZone ${portal.targetZoneId}`).toBeDefined()
        if (targetZone) {
          expect(
            isZonePointBlocked(targetZone, portal.targetSpawn.x, portal.targetSpawn.y),
            `${portal.id} targetSpawn (${portal.targetSpawn.x},${portal.targetSpawn.y}) blocked in ${targetZone.id}`,
          ).toBe(false)
          const returnPortal = targetZone.portals.find((rp) => rp.targetZoneId === zone.id)
          expect(returnPortal, `${portal.id} missing return portal in ${targetZone.id}`).toBeDefined()
        }
      }

      for (const npc of zone.npcPlacements ?? []) {
        expect(
          isZonePointBlocked(zone, npc.position.x, npc.position.y),
          `${zone.id} npc ${npc.npcId} blocked`,
        ).toBe(false)
      }

      for (const spot of zone.islandSpots ?? []) {
        expect(
          isZonePointBlocked(zone, spot.position.x, spot.position.y),
          `${zone.id} islandSpot ${spot.spotId} (${spot.position.x},${spot.position.y}) blocked`,
        ).toBe(false)
      }

      for (const spawn of getWorldSpawnsForZone(zone.id)) {
        expect(
          isZonePointBlocked(zone, spawn.position.x, spawn.position.y),
          `${zone.id} spawn ${spawn.spawnId} blocked`,
        ).toBe(false)
        for (const wp of spawn.patrolWaypoints ?? []) {
          expect(
            isZonePointBlocked(zone, wp.x, wp.y),
            `${zone.id} patrol waypoint (${wp.x},${wp.y}) for ${spawn.spawnId} blocked`,
          ).toBe(false)
        }
      }
    }

    const elementsCovered = new Set<string>()
    for (const node of SHARED_WORLD_RESOURCE_NODES) {
      elementsCovered.add(node.element)
      const nodeZone = zoneById.get(node.zoneId)
      expect(nodeZone, `Missing node zone ${node.zoneId} for ${node.nodeId}`).toBeDefined()
      if (nodeZone) {
        expect(
          isZonePointBlocked(nodeZone, node.position.x, node.position.y),
          `${node.zoneId} node ${node.nodeId} (${node.position.x},${node.position.y}) blocked`,
        ).toBe(false)
      }
    }
    expect([...elementsCovered].sort()).toEqual(['earth', 'fire', 'metal', 'water', 'wood'])
  })

  it('keeps Du Tien Dao islandSpots, boatDock, relay, and 0.25m heightfield 100% parity-locked with vector bundle obstacles', () => {
    const sceneRaw = JSON.parse(readRepoFile('public/assets/ws3d/original_zones/du_tien_dao/scene.json')) as Ws3dWutongScene
    const hfData = ws3dHeightfieldSchema.parse(
      JSON.parse(readRepoFile('public/assets/ws3d/original_zones/du_tien_dao/heightfield.json')) as unknown,
    )
    const hf = new Ws3dHeightfield(hfData)
    expect(hfData.cellSizeM).toBe(0.25)

    // Reconciled OreVein props, zero NuoiTam, and canonical Mai Hoa Thung wooden posts.
    expect(sceneRaw.staticActors.some((a) => a.id.includes('NuoiTam'))).toBe(false)
    for (const oreId of [
      'OreVein_KhaiKhoang_Rock',
      'OreVein_KhaiKhoang_Boulder',
      'OreVein_KhaiKhoang_Tools',
      'OreVein_KhaiKhoang_Lantern',
    ]) {
      expect(sceneRaw.staticActors.some((a) => a.id === oreId), `Missing ${oreId}`).toBe(true)
    }
    const khaiKhoangSpot = DU_TIEN_DAO_ZONE_DEF.islandSpots?.find((s) => s.spotId === 'art_khai_khoang')
    expect(khaiKhoangSpot?.position).toEqual({ x: 3191, y: 1191 })

    const expectedPosts = [
      [16.8, 2.0, 18.8, 0.72],
      [18.1, 2.0, 19.6, 0.88],
      [19.5, 2.0, 20.1, 1.04],
      [21.0, 2.0, 20.2, 1.18],
      [22.4, 2.0, 19.8, 1.1],
      [23.7, 2.0, 19.1, 0.94],
      [24.9, 2.0, 18.2, 0.78],
    ] as const
    for (let i = 0; i < expectedPosts.length; i += 1) {
      const post = sceneRaw.staticActors.find((a) => a.id === `KhinhCongStepping_${i}`)
      expect(post?.meshSlot).toBe('cm_mai_hoa_thung_post')
      expect(post?.pos[0]).toBeCloseTo(expectedPosts[i]![0], 3)
      expect(post?.pos[1]).toBeCloseTo(expectedPosts[i]![1], 3)
      expect(post?.pos[2]).toBeCloseTo(expectedPosts[i]![2], 3)
      expect(post?.scale[1]).toBeCloseTo(expectedPosts[i]![3], 3)
    }

    const mapper = createProtoCoordMapper(sceneRaw, DU_TIEN_DAO_ZONE_DEF)

    const keyPoints = [
      { id: 'safeSpawn', pos: DU_TIEN_DAO_ZONE_DEF.safeSpawn },
      { id: 'boatDock', pos: DU_TIEN_DAO_BOAT_DOCK_POSITION },
      ...DU_TIEN_DAO_ZONE_DEF.relayStations.map((r) => ({ id: r.id, pos: r.position })),
      ...(DU_TIEN_DAO_ZONE_DEF.islandSpots ?? []).map((s) => ({ id: s.spotId, pos: s.position })),
    ]
    for (const kp of keyPoints) {
      expect(isZonePointBlocked(DU_TIEN_DAO_ZONE_DEF, kp.pos.x, kp.pos.y), `bundle blocked ${kp.id}`).toBe(false)
      const w = mapper.coreToWorldXZ(kp.pos.x, kp.pos.y)
      expect(hf.isWalkable(w.wx, w.wz), `heightfield blocked ${kp.id} (${w.wx.toFixed(2)},${w.wz.toFixed(2)})`).toBe(true)

      if (kp.id !== 'safeSpawn') {
        const gw = computeGuidingWindWaypoints({
          startCore: DU_TIEN_DAO_ZONE_DEF.safeSpawn,
          goalCore: kp.pos,
          zoneDef: DU_TIEN_DAO_ZONE_DEF,
          heightfield: hf,
          coordMapper: mapper,
        })
        expect(gw.length, `Guiding Wind route missing for ${kp.id}`).toBeGreaterThanOrEqual(2)
        for (const wp of gw) {
          expect(isZonePointBlocked(DU_TIEN_DAO_ZONE_DEF, wp.x, wp.y), `GW waypoint blocked for ${kp.id}`).toBe(false)
        }
      }
    }

    let disagreements = 0
    for (let r = 0; r < hfData.rows; r += 1) {
      const wz = hfData.minZ + r * hfData.cellSizeM
      for (let c = 0; c < hfData.cols; c += 1) {
        const wx = hfData.minX + c * hfData.cellSizeM
        const core = mapper.worldXZToCore(wx, wz)
        const hfWalk = hfData.walkable[r * hfData.cols + c] === 1
        const bundleWalk = !isZonePointBlocked(DU_TIEN_DAO_ZONE_DEF, core.x, core.y)
        if (hfWalk !== bundleWalk) disagreements += 1
      }
    }
    expect(disagreements).toBe(0)
  })

  it('registers fishing ledge & boat dock walkable, removes stairs & mossy rocks from live Du Tien Dao, and resolves smooth stair/plank/dock planes', () => {
    expect(isProtoActorWalkableSurface('cm_wooden_boat_dock', 'building')).toBe(true)
    expect(isProtoActorWalkableSurface('dtd_fishing_ledge', 'dock')).toBe(true)
    expect(isProtoActorWalkableSurface('dtd_rural_cottage', 'building')).toBe(false)
    expect(isProtoActorWalkableSurface('cm_ground_pebble_moss', 'rock')).toBe(false)

    const hfData = ws3dHeightfieldSchema.parse(
      JSON.parse(readRepoFile('public/assets/ws3d/original_zones/du_tien_dao/heightfield.json')) as unknown,
    )
    const hf = new Ws3dHeightfield(hfData)
    expect(hf.sampleHeight(2.0, -8.25)).toBeCloseTo(3.8, 3)
    expect(hf.sampleHeight(2.0, -6.253)).toBeCloseTo(2.9, 2)
    expect(hf.sampleHeight(2.0, -4.25)).toBeCloseTo(2.0, 3)
    expect(hf.sampleHeight(-6.5, 8.0)).toBeCloseTo(2.06, 2)
    expect(hf.sampleHeight(-8.75, 20.5)).toBeCloseTo(2.06, 2)

    const liveScene = JSON.parse(readRepoFile('public/assets/ws3d/original_zones/du_tien_dao/scene.json')) as Ws3dWutongScene
    // Stair-free natural earthen ramps & zero green-topped mossy rocks in live scene
    expect(liveScene.staticActors.some((a) => a.meshSlot === 'cm_stone_stair_steps' || a.id.startsWith('StoneStairs_'))).toBe(false)
    expect(liveScene.staticActors.some((a) => a.meshSlot === 'cm_ground_pebble_moss' || a.id.startsWith('MossyShoreStone_'))).toBe(false)
    expect(liveScene.instancedBatches.some((b) => b.meshSlot === 'dtd_moss_rock_sprite')).toBe(false)
    expect(liveScene.staticActors.some((a) => a.meshSlot === 'cm_martial_training_props' || a.meshSlot === 'cm_apothecary_herb_tray' || a.meshSlot === 'cm_stone_go_table_and_meditation')).toBe(false)
    // Wave 1B: 3D Guqin table & Reading desk serve as physical diegetic anchors after purging neon floor rings.
    expect(liveScene.staticActors.some((a) => a.meshSlot === 'dtd_cam_dai_guqin' && a.id === 'CamBan_WaterfallEdge')).toBe(true)
    expect(liveScene.staticActors.some((a) => a.meshSlot === 'dtd_doc_sach_desk' && a.id === 'ThuAn_DocSach')).toBe(true)

    for (const slot of [
      'dtd_fishing_ledge', 'dtd_ore_vein_outcrop', 'dtd_y_thuat_lo_dan', 'dtd_doc_thuat_cauldron',
      'dtd_ky_ban_table', 'dtd_noi_cong_dais',
      'dtd_nhan_nhi_frame', 'dtd_striking_post', 'dtd_weapon_rack', 'cm_hanging_cliff_vines',
    ]) {
      expect(liveScene.staticActors.some((a) => a.meshSlot === slot), `Missing static actor for ${slot}`).toBe(true)
    }
    for (const floraSlot of ['dtd_azalea_shrub', 'dtd_spring_rapeseed_patch', 'dtd_tall_grass_plume', 'cm_wildflower_reed_a', 'cm_wildflower_reed_b']) {
      expect(liveScene.instancedBatches.some((b) => b.meshSlot === floraSlot && b.transforms.length > 0), `Missing flora batch ${floraSlot}`).toBe(true)
    }

    const root = new THREE.Group()
    const mat = new THREE.MeshBasicMaterial()

    // Synthetic stair geometry (for multi-zone Ws3dWalkableSurfaceIndex regression coverage)
    const stairGeo = new THREE.BoxGeometry(3.22, 1.93, 3.93)
    stairGeo.translate(0, 0.965, 0.145)
    const stairMesh = new THREE.Mesh(stairGeo, mat)
    stairMesh.position.set(2.0, 1.96, -6.5)
    stairMesh.scale.set(1.15, 1.84 / 1.93, 1.0)
    stairMesh.userData.ws3dMeshSlot = 'cm_stone_stair_steps'

    const plankGeoW = new THREE.BoxGeometry(3.12, 0.26, 3.3)
    plankGeoW.translate(-1.59, 0.13, 0)
    const plankGeoE = new THREE.BoxGeometry(3.12, 0.26, 3.3)
    plankGeoE.translate(1.59, 0.13, 0)
    const plankMeshW = new THREE.Mesh(plankGeoW, mat)
    plankMeshW.position.set(-6.5, 1.8, 8.0)
    plankMeshW.userData.ws3dMeshSlot = 'dtd_plank_crossing'
    const plankMeshE = new THREE.Mesh(plankGeoE, mat)
    plankMeshE.position.set(-6.5, 1.8, 8.0)
    plankMeshE.userData.ws3dMeshSlot = 'dtd_plank_crossing'

    const ledgeGeo = new THREE.BoxGeometry(2.1, 0.12, 1.9)
    ledgeGeo.translate(0, 0.0, 0)
    const ledgeMesh = new THREE.Mesh(ledgeGeo, mat)
    ledgeMesh.position.set(-8.75, 2.0, 20.5)
    ledgeMesh.userData.ws3dMeshSlot = 'dtd_fishing_ledge'

    const dockDeckGeo = new THREE.BoxGeometry(6.96, 0.1, 2.4)
    dockDeckGeo.translate(0, 1.045, 0)
    const dockPilingGeo = new THREE.BoxGeometry(0.4, 1.6, 0.4)
    dockPilingGeo.translate(0, 0.8, 0)
    const dockDeck = new THREE.Mesh(dockDeckGeo, mat)
    const dockPiling = new THREE.Mesh(dockPilingGeo, mat)
    const dockRad = (-32 * Math.PI) / 180
    for (const m of [dockDeck, dockPiling]) {
      m.position.set(-34.2, -0.05, 21.0)
      m.rotation.set(0, -dockRad, 0)
      m.userData.ws3dMeshSlot = 'cm_wooden_boat_dock'
    }

    root.add(stairMesh, plankMeshW, plankMeshE, ledgeMesh, dockDeck, dockPiling)
    const surfWithSynthStair = new Ws3dWalkableSurfaceIndex(
      root,
      {
        ...liveScene,
        staticActors: [
          ...liveScene.staticActors,
          { id: 'StoneStairs_SyntheticTest', meshSlot: 'cm_stone_stair_steps', pos: [2.0, 1.96, -6.5], quat: [0, 0, 0, 1], scale: [1.15, 1.84 / 1.93, 1.0] },
        ],
      },
      [stairMesh, plankMeshW, plankMeshE, ledgeMesh, dockDeck, dockPiling],
    )
    const surfIdx = new Ws3dWalkableSurfaceIndex(root, liveScene, [plankMeshW, plankMeshE, ledgeMesh, dockDeck, dockPiling])

    expect(surfWithSynthStair.resolveSurfaceAt(2.0, -8.141, 3.8)?.y).toBeCloseTo(3.8, 3)
    expect(surfWithSynthStair.resolveSurfaceAt(2.0, -6.5, 3.0)?.y).toBeCloseTo(3.018, 2)
    expect(surfWithSynthStair.resolveSurfaceAt(2.0, -4.365, 2.0)?.y).toBeCloseTo(2.0, 3)
    expect(surfWithSynthStair.resolveSurfaceAt(3.6, -6.5, 3.0)).toBeNull()
    expect(surfIdx.resolveSurfaceAt(-6.5, 8.0, -0.5)?.y).toBeCloseTo(2.06, 2)
    expect(surfIdx.findStructureAt(-8.75, 20.5)).toBe('dock')
    expect(surfIdx.findStructureAt(-8.65, 20.5)).toBe('dock')
    expect(surfIdx.findStructureAt(-11.1, 20.5)).toBeNull()
    expect(surfIdx.resolveSurfaceAt(-8.75, 20.5, 2.06)?.y).toBeCloseTo(2.06, 2)
    expect(surfIdx.resolveSurfaceAt(-34.2, 21.0, -1.4)?.y).toBeCloseTo(1.045, 2)

    const raycaster = new THREE.Raycaster()
    const out = new THREE.Vector3()
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

    const camDock = new THREE.Vector3(-34.2, 12.6, 51.5)
    const dockTarget = new THREE.Vector3(-34.2, 1.045, 21.0)
    raycaster.set(camDock, dockTarget.clone().sub(camDock).normalize())
    expect(resolveGroundClickRay(raycaster, [dockPiling, dockDeck], hf, 1.045, groundPlane, out)).toBe(true)
    expect(out.y).toBeCloseTo(1.045, 2)
    expect(out.z).toBeCloseTo(21.0, 1)

    const camBridge = new THREE.Vector3(-5.5, 13.6, 38.5)
    const bridgeTarget = new THREE.Vector3(-5.5, 2.06, 8.0)
    raycaster.set(camBridge, bridgeTarget.clone().sub(camBridge).normalize())
    expect(resolveGroundClickRay(raycaster, [plankMeshE], hf, 2.06, groundPlane, out)).toBe(true)
    expect(out.y).toBeCloseTo(2.06, 2)
    expect(out.z).toBeCloseTo(8.0, 1)

    const camStair = new THREE.Vector3(2.0, 14.5, 24.0)
    const stairTarget = new THREE.Vector3(2.0, 3.018, -6.5)
    raycaster.set(camStair, stairTarget.clone().sub(camStair).normalize())
    expect(resolveGroundClickRay(raycaster, [stairMesh], hf, 3.0, groundPlane, out)).toBe(true)
    expect(out.y).toBeCloseTo(3.018, 2)
    expect(out.z).toBeCloseTo(-6.5, 1)

    stairGeo.dispose(); plankGeoW.dispose(); plankGeoE.dispose(); ledgeGeo.dispose(); dockDeckGeo.dispose(); dockPilingGeo.dispose(); mat.dispose()
  })
})
