// Unit tests for Wutong Village prototype heightfield, schema, coordinate mapper, occluder filter, and zone routing.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { WORLD_25D_GROUND_Y_RATIO } from '@/core/foundation/spatial25d'
import { GIA_HUNG_TOWN_DEF } from '@/data/maps/giaHungZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { WorldAmbientAudioController } from '@/game/audio/WorldAmbientAudioController'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dAtmosphereController } from './ws3dAtmosphere'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dDynamicLightPool } from './ws3dDynamicLightPool'
import { loadMountainCloudBanks } from './ws3dMountainClouds'
import {
  applyGrassDensityScale, applySeasonalGroundCoverVisibility, buildWs3dGrassCarpet,
  collectScalableGrassInstancedMeshes, createGrassClumpGeometry, createGrassStripGeometry, createSplatCpuSampler,
  isFlatWalkableMeadow, sampleMeadowPatchCpu,
} from './ws3dGrassCarpet'
import { computeHeroGrassPushImpulse, resolveGroundClickRay, updateZoneSunShadowFrustum } from './ws3dHostInput'
import {
  createSpringBlossomAtlasTexture, createSpringBlossomClusterGeometry, Ws3dSeasonGroundFxController,
} from './ws3dSeasonGroundFx'
import { createSpringFloraMaterial } from './ws3dSpringFloraAtlas'
import { Ws3dSeasonAccumulationController } from './ws3dSeasonAccumulation'
import { createSnowFootprintTexture, isInsideHearthMelt, Ws3dSnowFootprintsController } from './ws3dSnowFootprints'
import {
  resolveWalkableClickTarget,
  resolveWalkableMoveDirection,
  Ws3dHeightfield,
  ws3dHeightfieldSchema,
  type Ws3dHeightfieldData,
} from './ws3dHeightfield'
import { buildEmbeddedLandscapePart, buildProtoWaterPlanes, createHeightfieldWildlifeAdapter } from './ws3dOriginalZoneHelpers'
import {
  getProtoZoneRoute,
  PROTO_SHARED_ASSET_DIR,
  PROTO_ZONE_CATALOG,
  resolveProtoSharedAssetDir,
} from './ws3dProtoCatalog'
import {
  createProtoPartMaterial,
  isProtoActorSolidOccluder,
  isProtoActorWalkableSurface,
  resolveProtoRelativeTextureUri,
} from './ws3dProtoMeshBank'
import {
  createProtoCoordMapper,
  DEFAULT_WS3D_COORD_MAPPER,
  ws3dWutongSceneSchema,
  type Ws3dWutongScene,
} from './ws3dProtoSchema'
import { computeSnowAwareSeasonWeights, createWs3dShaderUniforms } from './ws3dShaders'
import { createBiomeWaterMaterial, type Ws3dWaterUpdater } from './ws3dWater'
import {
  bakeHeightfieldDepthTexture,
  buildWaterfallPlungePoolFx,
  computeMirroredObliqueCamera,
  createPlanarWaterReflection,
  stripCleftFoamTriangles,
  type Ws3dWaterReflectionController,
} from './ws3dWaterReflection'
import { buildWs3dZone } from './ws3dZoneBuilder'
import { Ws3dWalkableSurfaceIndex } from './ws3dWalkableSurface'

function createSampleHeightfieldData(): Ws3dHeightfieldData {
  // 4x4 grid covering [-6, 6] x [-6, 6] (cellSize 4m).
  // Rows 0..2 form a gentle stair slope from y=0 to y=2; col 3 is an unwalkable +6m cliff wall.
  return {
    minX: -6,
    maxX: 6,
    minZ: -6,
    maxZ: 6,
    cols: 4,
    rows: 4,
    cellSizeM: 4,
    heights: [
      0, 0, 0, 6,
      1, 1, 1, 6,
      2, 2, 2, 6,
      2, 2, 2, 6,
    ],
    walkable: [
      1, 1, 1, 0,
      1, 1, 1, 0,
      1, 1, 1, 0,
      1, 1, 1, 0,
    ],
  }
}

function createSampleWutongScene(): Ws3dWutongScene {
  const lights = Array.from({ length: 18 }, (_, i) => ({
    id: `BP_Deng2_${i}`,
    pos: [-20 + i * 5, 2.4, -10 + (i % 3) * 6] as [number, number, number],
    color: '#ffba66',
    intensity: 4.5,
    distance: 14,
  }))
  return {
    schemaVersion: '1.0.0-ws3d-wutong-proto',
    sourceMap: 'Map25/LV_25_S2',
    originOffsetM: [0, 0, 0],
    boundsM: { minX: -60, maxX: 60, minZ: -50, maxZ: 50, minY: -4, maxY: 18 },
    landscape: {
      glb: 'landscape.glb',
      albedoTexture: 'textures/landscape_albedo.png',
      heightfieldUrl: 'heightfield.json',
    },
    meshes: {
      sm_wutong_house_01: { glb: 'meshes/sm_wutong_house_01.glb', category: 'building' },
      sm_wutong_qiao_01: { glb: 'meshes/sm_wutong_qiao_01.glb', category: 'building' },
    },
    staticActors: [
      {
        id: 'House_North_01',
        meshSlot: 'sm_wutong_house_01',
        pos: [2, 0, -8],
        quat: [0, 0, 0, 1],
        scale: [1, 1, 1],
      },
      {
        id: 'Bridge_Center',
        meshSlot: 'sm_wutong_qiao_01',
        pos: [0, 0, 4],
        quat: [0, 0, 0, 1],
        scale: [1, 1, 1],
      },
    ],
    instancedBatches: [],
    waterPlanes: [{ id: 'Water_Brook', center: [0, -0.4, 4], size: [24, 5], waterY: -0.4 }],
    pointLights: lights,
    anchors: {
      spawn: [4, 1, -2],
      worldScalePxPerMeter: 46,
      playableBoundsM: { minX: -48, maxX: 52, minZ: -40, maxZ: 36 },
      npcs: [{ id: 'npc_elder', role: 'sect_elder', pos: [6, 1, -4] }],
      banditZone: { center: [28, 3, -18], radiusM: 12, gatePos: [18, 2, -12] },
      portals: [{ targetZoneId: 'zone_gia_hung_town', label: 'South Gate', pos: [4, 0, 26] }],
      gatherNodes: [{ id: 'node_herb_1', element: 'wood', pos: [-10, 1, 2] }],
      shrine: [2, 1, -5],
    },
  }
}

describe('Ws3dHeightfield', () => {
  it('interpolates smooth ramps and ignores adjacent unwalkable cliff heights', () => {
    const parsed = ws3dHeightfieldSchema.parse(createSampleHeightfieldData())
    const hf = new Ws3dHeightfield(parsed)

    expect(hf.sampleHeight(-6, -6)).toBeCloseTo(0, 4)
    expect(hf.sampleHeight(-2, -4)).toBeCloseTo(0.5, 4)
    expect(hf.sampleHeight(-2, 0)).toBeCloseTo(1.5, 4)

    // Standing right beside the +6m unwalkable cliff edge at x=4 must NOT spike foot elevation into the cliff.
    expect(hf.sampleHeight(4.5, -2)).toBeCloseTo(1.0, 4)
    expect(hf.isWalkable(2, -2)).toBe(true)
    expect(hf.isWalkable(5.8, -2)).toBe(false)
    expect(hf.isWalkable(99, 0)).toBe(false)
  })

  it('resolves nearest walkable point and wall-slides cleanly along blocked edges', () => {
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(createSampleHeightfieldData()))
    const pulled = hf.resolveNearestWalkable(5.8, -2, 6)
    expect(hf.isWalkable(pulled.wx, pulled.wz)).toBe(true)
    expect(pulled.wx).toBeLessThan(4.5)

    // Sliding diagonally into the right cliff preserves Z motion along the walkable side.
    const slid = hf.resolveWalkableSlide(2, -2, 5.8, 1)
    expect(hf.isWalkable(slid.wx, slid.wz)).toBe(true)
    expect(slid.wz).toBeCloseTo(1, 3)
  })

  it('snaps blocked pointer clicks onto nearest walkable cells and slides keyboard vectors along blocked rocks', () => {
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(createSampleHeightfieldData()))
    const mapper = createProtoCoordMapper(createSampleWutongScene(), STARTER_ZONE_DEF)
    const heroCore = mapper.worldXZToCore(3.8, -2)

    // Clicking on the blocked right cliff (x=5.6) snaps strictly back onto a walkable cell.
    const snappedCore = resolveWalkableClickTarget(5.6, -2, mapper, hf, heroCore)
    expect(snappedCore).not.toBeNull()
    const snappedWorld = mapper.coreToWorldXZ(snappedCore!.x, snappedCore!.y)
    expect(hf.isWalkable(snappedWorld.wx, snappedWorld.wz)).toBe(true)

    // Holding diagonal NE into the blocked right cliff slides cleanly North (dx ~= 0, dy < 0).
    const slidDir = resolveWalkableMoveDirection(0.707, -0.707, mapper, hf, heroCore)
    expect(slidDir).not.toBeNull()
    expect(Math.abs(slidDir!.dx)).toBeLessThan(0.15)
    expect(slidDir!.dy).toBeLessThan(-0.9)

    // MAP10-BUG-02 regression: clicking an elevated plateau (y=1.0m) over a buried landscape mesh (y=-2.0m)
    // must ignore the buried landscape hit and resolve to the exact heightfield plateau surface.
    const buriedGeo = new THREE.PlaneGeometry(40, 40)
    buriedGeo.rotateX(-Math.PI / 2)
    const buriedMat = new THREE.MeshBasicMaterial()
    const buriedLandscape = new THREE.Mesh(buriedGeo, buriedMat)
    buriedLandscape.position.set(0, -2.0, 0)
    buriedLandscape.updateMatrixWorld(true)

    const raycaster = new THREE.Raycaster()
    const camPos = new THREE.Vector3(-2, 12.47, 28.51)
    const targetPlateau = new THREE.Vector3(-2, 1.0, -2)
    raycaster.set(camPos, targetPlateau.clone().sub(camPos).normalize())
    const out = new THREE.Vector3()
    const ok = resolveGroundClickRay(raycaster, [buriedLandscape], hf, 1.0, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), out)
    expect(ok).toBe(true)
    expect(out.x).toBeCloseTo(-2, 1)
    expect(out.y).toBeCloseTo(1.0, 1)
    expect(out.z).toBeCloseTo(-2, 1)
    buriedGeo.dispose()
    buriedMat.dispose()
  })
})

describe('ws3dProtoSchema and createProtoCoordMapper', () => {
  it('validates Wutong proto schema and rejects unsafe asset path traversal', () => {
    const valid = createSampleWutongScene()
    expect(ws3dWutongSceneSchema.safeParse(valid).success).toBe(true)
    expect(
      ws3dWutongSceneSchema.safeParse({ ...valid, assetBaseDir: PROTO_SHARED_ASSET_DIR }).success,
    ).toBe(true)
    expect(
      ws3dWutongSceneSchema.safeParse({ ...valid, assetBaseDir: '../escape' }).success,
    ).toBe(false)
    expect(
      ws3dWutongSceneSchema.safeParse({ ...valid, assetBaseDir: '/absolute/dir' }).success,
    ).toBe(false)
    expect(resolveProtoSharedAssetDir(valid)).toBe(PROTO_SHARED_ASSET_DIR)

    const malicious = {
      ...valid,
      landscape: { ...valid.landscape, glb: '../secrets/escape.glb' },
    }
    expect(ws3dWutongSceneSchema.safeParse(malicious).success).toBe(false)

    // Gate 7 optional fields: Nearest pixel splat maps, pixel water mode, 4-season foliage kinds, and inverted vine sway mask.
    const gate7Valid = {
      ...valid,
      enableFourSeasons: true,
      smoothGroundFilter: false,
      pixelWaterMode: true,
      landscape: {
        ...valid.landscape,
        splatTexture: 'splat.png',
        earthTexture: 'textures/dtd_meadow_earth.png',
        pebbleTexture: 'textures/dtd_coastal_rock.png',
        groundRepeatM: 7.0,
        smoothGroundFilter: false,
        enableFourSeasons: true,
        pixelWaterMode: true,
      },
      meshes: {
        ...valid.meshes,
        dtd_tree_maple: { glb: 'meshes/dtd_tree_maple.glb', category: 'foliage', isFoliage: true, seasonFoliageKind: 'deciduous_crimson', windSway: 0.34 },
        cm_hanging_cliff_vines: { glb: 'meshes/cm_hanging_cliff_vines.glb', category: 'foliage', isFoliage: true, invertWindHeight: true, windSway: 0.34 },
      },
    }
    expect(ws3dWutongSceneSchema.safeParse(gate7Valid).success).toBe(true)
    expect(ws3dWutongSceneSchema.safeParse({ ...gate7Valid, landscape: { ...gate7Valid.landscape, splatTexture: '../bad.png' } }).success).toBe(false)
  })

  it('maps safeSpawn to anchors.spawn, preserves isotropic ratio, and fits playableBoundsM inside zoneDef', () => {
    const scene = createSampleWutongScene()
    const mapper = createProtoCoordMapper(scene, STARTER_ZONE_DEF)

    const spawnWorld = mapper.coreToWorldXZ(STARTER_ZONE_DEF.safeSpawn.x, STARTER_ZONE_DEF.safeSpawn.y)
    expect(spawnWorld.wx).toBeCloseTo(scene.anchors.spawn[0], 5)
    expect(spawnWorld.wz).toBeCloseTo(scene.anchors.spawn[2], 5)
    expect(mapper.pxPerMeterZ / mapper.pxPerMeterX).toBeCloseTo(WORLD_25D_GROUND_Y_RATIO, 5)

    const rt = mapper.worldXZToCore(spawnWorld.wx, spawnWorld.wz)
    expect(rt.x).toBeCloseTo(STARTER_ZONE_DEF.safeSpawn.x, 4)
    expect(rt.y).toBeCloseTo(STARTER_ZONE_DEF.safeSpawn.y, 4)

    const pb = scene.anchors.playableBoundsM
    for (const [wx, wz] of [
      [pb.minX, pb.minZ],
      [pb.maxX, pb.minZ],
      [pb.minX, pb.maxZ],
      [pb.maxX, pb.maxZ],
    ] as const) {
      const core = mapper.worldXZToCore(wx, wz)
      expect(core.x).toBeGreaterThanOrEqual(63.9)
      expect(core.x).toBeLessThanOrEqual(STARTER_ZONE_DEF.width - 63.9)
      expect(core.y).toBeGreaterThanOrEqual(63.9)
      expect(core.y).toBeLessThanOrEqual(STARTER_ZONE_DEF.height - 63.9)
    }
  })
})

describe('Wutong occluder classifier and zone routing', () => {
  it('excludes bridges, gates, stairs, and non-buildings from Bayer occlusion', () => {
    expect(isProtoActorSolidOccluder('sm_wutong_house_01', 'building', 'House_North')).toBe(true)
    expect(isProtoActorSolidOccluder('sm_wutong_qiao_01', 'building', 'Bridge_Brook')).toBe(false)
    expect(isProtoActorSolidOccluder('sm_paifang_gate', 'building', 'Gate_South')).toBe(false)
    expect(isProtoActorSolidOccluder('sm_village_meng', 'building', 'Arch_01')).toBe(false)
    expect(isProtoActorSolidOccluder('sm_stone_taijie', 'building', 'Stairs_East')).toBe(false)
    expect(isProtoActorSolidOccluder('sm_tree_wutong', 'foliage', 'Tree_01')).toBe(false)

    expect(isProtoActorWalkableSurface('sm_wutong_qiao_01', 'bridge')).toBe(true)
    expect(isProtoActorWalkableSurface('sm_stone_taijie', 'prop')).toBe(true)
    expect(isProtoActorWalkableSurface('JHCliff_GrassTops', 'cliff')).toBe(true)
    expect(isProtoActorWalkableSurface('sm_wutong_house_01', 'building')).toBe(false)

    expect(resolveProtoRelativeTextureUri('../textures/T_Item_ALL001.png')).toBe('textures/T_Item_ALL001.png')
    expect(resolveProtoRelativeTextureUri('../../proto_wutong/textures/T_Ground.png')).toBe('textures/T_Ground.png')
    expect(resolveProtoRelativeTextureUri('../../escape/secret.png')).toBeNull()
    expect(resolveProtoRelativeTextureUri('data:image/png;base64,AAAA')).toBeNull()
  })

  it('configures soft alpha-feathered blending with polygonOffset and no depthMaterial for road overlays', () => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
    const geo = new THREE.PlaneGeometry(1, 1)
    const baseMat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45 })
    const part = {
      slotIndex: 0,
      geometry: geo,
      localMatrix: new THREE.Matrix4(),
      baseMaterial: baseMat,
      embeddedTextures: [],
    }
    const uniforms = createWs3dShaderUniforms()
    const disposables: { dispose: () => void }[] = []

    const road = createProtoPartMaterial(
      part,
      { glb: 'meshes/JHRoad_SM_Ground_0.glb', category: 'ground_road' },
      uniforms,
      { fadeUniform: null, isFoliage: false, isRoadOverlay: true, forceDoubleSide: false },
      disposables,
    )
    expect(road.material.transparent).toBe(true)
    expect(road.material.depthWrite).toBe(false)
    expect(road.material.alphaTest).toBeCloseTo(0.02, 4)
    expect(road.material.polygonOffset).toBe(true)
    expect(road.material.polygonOffsetFactor).toBe(-2)
    expect(road.material.polygonOffsetUnits).toBe(-2)
    expect(road.depthMaterial).toBeNull()

    const foliage = createProtoPartMaterial(
      part,
      { glb: 'meshes/SM_Grass_11.glb', category: 'foliage', isFoliage: true },
      uniforms,
      { fadeUniform: null, isFoliage: true, isRoadOverlay: false, forceDoubleSide: false },
      disposables,
    )
    expect(foliage.material.transparent).toBe(false)
    expect(foliage.material.depthWrite).toBe(true)
    expect(foliage.material.alphaTest).toBeGreaterThanOrEqual(0.5)
    expect(foliage.depthMaterial).not.toBeNull()
    expect(foliage.depthMaterial!.alphaTest).toBeGreaterThanOrEqual(0.5)

    for (const d of disposables) d.dispose()
    baseMat.dispose()
    geo.dispose()
    tex.dispose()
  })

  it('falls back to v2 starter zone when thanh_phong_thon assets are unavailable', async () => {
    const assetCache = new Ws3dAssetCache({
      fetchFn: async () => new Response(null, { status: 404 }),
    })
    const dayNight = new Ws3dDayNightController()
    const handle = await buildWs3dZone({
      assetCache,
      dayNight,
      zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
    })
    expect(handle.heightfield).toBeUndefined()
    expect(handle.coordMapper).toBe(DEFAULT_WS3D_COORD_MAPPER)
    handle.dispose()
    assetCache.disposeAll()
  })

  it('boots Wutong proto zone when wutong_scene.json and heightfield.json are served', async () => {
    const sampleScene = createSampleWutongScene()
    const sampleHf = createSampleHeightfieldData()
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const url = String(input)
        if (url.endsWith('original_zones/thanh_phong_thon/scene.json')) {
          return new Response(JSON.stringify(sampleScene), { status: 200 })
        }
        if (url.endsWith('original_zones/thanh_phong_thon/heightfield.json')) {
          return new Response(JSON.stringify(sampleHf), { status: 200 })
        }
        return new Response(null, { status: 404 })
      },
    })
    const dayNight = new Ws3dDayNightController()
    const handle = await buildWs3dZone({
      assetCache,
      dayNight,
      zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
    })
    expect(handle.heightfield).toBeDefined()
    expect(handle.hasWaterSurface).toBe(true)
    expect(handle.glowLightCount).toBeLessThanOrEqual(12)
    expect(handle.glowLightCount).toBeGreaterThan(0)
    expect(handle.worldCenterX).toBe(0)
    expect(handle.worldCenterY).toBe(1)
    expect(handle.worldCenterZ).toBe(0)
    expect(handle.getGroundHeight(-2, 0)).toBeCloseTo(1.5, 4)
    handle.dispose()
    assetCache.disposeAll()
  })

  it('exposes worldCenterX/Y/Z from asymmetric scene.boundsM and anchors.spawn[1] on proto zone handle', async () => {
    const sampleScene = createSampleWutongScene()
    const asymScene: Ws3dWutongScene = {
      ...sampleScene,
      boundsM: { minX: -86, maxX: 110.5, minZ: -121, maxZ: 64.25, minY: -11.42, maxY: 13.91 },
      anchors: {
        ...sampleScene.anchors,
        spawn: [1.5, 2.0, 4.0],
      },
    }
    const sampleHf = createSampleHeightfieldData()
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const url = String(input)
        if (url.endsWith('original_zones/thanh_phong_thon/scene.json')) {
          return new Response(JSON.stringify(asymScene), { status: 200 })
        }
        if (url.endsWith('original_zones/thanh_phong_thon/heightfield.json')) {
          return new Response(JSON.stringify(sampleHf), { status: 200 })
        }
        return new Response(null, { status: 404 })
      },
    })
    const dayNight = new Ws3dDayNightController()
    const handle = await buildWs3dZone({
      assetCache,
      dayNight,
      zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
    })
    expect(handle.worldCenterX).toBeCloseTo(12.25, 6)
    expect(handle.worldCenterY).toBeCloseTo(2.0, 6)
    expect(handle.worldCenterZ).toBeCloseTo(-28.375, 6)
    handle.dispose()
    assetCache.disposeAll()
  })

  it('wires proto worldCenterX/Y/Z (compact off-center Dao Hoa Dao, negative spawn Y, and Du Tien Dao 2.0m) into updateZoneSunShadowFrustum', async () => {
    const sampleScene = createSampleWutongScene()
    const sampleHf = createSampleHeightfieldData()
    const sunDir = new THREE.Vector3(0.42, 0.55, 0.72).normalize()
    const cases = [
      {
        zoneId: 'sect_dao_hoa_dao',
        sceneSuffix: 'proto_zones/dao_hoa_dao/scene.json',
        hfSuffix: 'proto_zones/dao_hoa_dao/heightfield.json',
        boundsM: { minX: -67, maxX: 44, minZ: -30, maxZ: 91, minY: 0.2, maxY: 2.67 },
        spawn: [-35, 0.66, 65.5] as [number, number, number],
        expected: { w: 111, d: 121, cx: -11.5, cy: 0.66, cz: 30.5 },
      },
      {
        zoneId: 'road_so_cap_giang_nam',
        sceneSuffix: 'original_zones/road_so_cap_giang_nam/scene.json',
        hfSuffix: 'original_zones/road_so_cap_giang_nam/heightfield.json',
        boundsM: { minX: -52, maxX: 52, minZ: -34, maxZ: 34, minY: -2.2, maxY: 16.0 },
        spawn: [-18, 0.0, 4] as [number, number, number],
        expected: { w: 104, d: 68, cx: 0, cy: 0.0, cz: 0 },
      },
      {
        zoneId: 'tieu_vien_gia_vien',
        sceneSuffix: 'original_zones/du_tien_dao/scene.json',
        hfSuffix: 'original_zones/du_tien_dao/heightfield.json',
        boundsM: { minX: -60, maxX: 60, minZ: -48, maxZ: 48, minY: -1.5, maxY: 18.0 },
        spawn: [1.5, 2.0, 4.0] as [number, number, number],
        expected: { w: 120, d: 96, cx: 0, cy: 2.0, cz: 0 },
      },
    ] as const

    for (const c of cases) {
      const entry = DEFAULT_PRODUCTION_ZONE_ENTRIES.find((e) => e.id === c.zoneId)!
      const zoneScene: Ws3dWutongScene = {
        ...sampleScene,
        boundsM: c.boundsM,
        anchors: {
          ...sampleScene.anchors,
          spawn: c.spawn,
          playableBoundsM: { minX: c.boundsM.minX + 4, maxX: c.boundsM.maxX - 4, minZ: c.boundsM.minZ + 4, maxZ: c.boundsM.maxZ - 4 },
        },
      }
      const assetCache = new Ws3dAssetCache({
        fetchFn: async (input) => {
          const url = String(input)
          if (url.endsWith(c.sceneSuffix)) return new Response(JSON.stringify(zoneScene), { status: 200 })
          if (url.endsWith(c.hfSuffix)) return new Response(JSON.stringify(sampleHf), { status: 200 })
          return new Response(null, { status: 404 })
        },
      })
      const handle = await buildWs3dZone({
        assetCache,
        dayNight: new Ws3dDayNightController(),
        zoneDef: entry.zoneDef,
        groundManifest: entry.groundManifest,
      })

      expect(handle.worldWidthM).toBeCloseTo(c.expected.w, 6)
      expect(handle.worldDepthM).toBeCloseTo(c.expected.d, 6)
      expect(handle.worldCenterX).toBeCloseTo(c.expected.cx, 6)
      expect(handle.worldCenterY).toBeCloseTo(c.expected.cy, 6)
      expect(handle.worldCenterZ).toBeCloseTo(c.expected.cz, 6)

      const sunLight = new THREE.DirectionalLight(0xffffff, 1)
      sunLight.shadow.mapSize.set(2048, 2048)
      updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(-40, 0.2, -30), sunDir, 0.2, handle)
      expect(sunLight.shadow.camera.right).toBeGreaterThan(54)
      expect(sunLight.target.position.x).toBeCloseTo(c.expected.cx, 0)
      expect(sunLight.target.position.y).toBeCloseTo(c.expected.cy, 0)
      expect(sunLight.target.position.z).toBeCloseTo(c.expected.cz, 0)
      const targetBeforeMove = sunLight.target.position.clone()

      // Moving hero across compact zone keeps static frustum target invariant to hero position/elevation.
      updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(38, 6.4, 42), sunDir, 6.4, handle)
      expect(sunLight.target.position.distanceTo(targetBeforeMove)).toBeLessThan(1e-6)

      handle.dispose()
      assetCache.disposeAll()
    }
  })

  it('maps all 17 canonical production zones in PROTO_ZONE_CATALOG with unique routes and namespaces', () => {
    expect(DEFAULT_PRODUCTION_ZONE_ENTRIES.length).toBe(17)
    const slugs = new Set<string>()
    const dirs = new Set<string>()
    const namespaces = new Set<string>()
    for (const entry of DEFAULT_PRODUCTION_ZONE_ENTRIES) {
      const route = getProtoZoneRoute(entry.id)
      expect(route, `Missing proto catalog route for ${entry.id}`).not.toBeNull()
      if (!route) continue
      expect(route.zoneId).toBe(entry.id)
      slugs.add(route.slug)
      dirs.add(route.sceneDir)
      namespaces.add(route.textureNamespace)
    }
    expect(Object.keys(PROTO_ZONE_CATALOG).length).toBe(17)
    expect(slugs.size).toBe(17)
    expect(dirs.size).toBe(17)
    expect(namespaces.size).toBe(17)
  })

  it('boots non-starter proto zone via shared asset pool, adds fallback glow, evicts zone textures, and falls back on 404', async () => {
    const giaHungEntry = DEFAULT_PRODUCTION_ZONE_ENTRIES.find((e) => e.id === 'town_gia_hung')!
    expect(giaHungEntry).toBeDefined()

    // 1. Missing original_zones/gia_hung/scene.json cleanly falls back to v2 elevation field.
    const fallbackCache = new Ws3dAssetCache({
      fetchFn: async () => new Response(null, { status: 404 }),
    })
    const fallbackHandle = await buildWs3dZone({
      assetCache: fallbackCache,
      dayNight: new Ws3dDayNightController(),
      zoneDef: giaHungEntry.zoneDef,
      groundManifest: giaHungEntry.groundManifest,
    })
    expect(fallbackHandle.heightfield).toBeUndefined()
    expect(fallbackHandle.coordMapper).toBe(DEFAULT_WS3D_COORD_MAPPER)
    fallbackHandle.dispose()
    fallbackCache.disposeAll()

    // 2. Present original_zones/gia_hung/scene.json loads landscape from sceneDir & shared textures from proto_wutong.
    const requestedUrls: string[] = []
    const giaHungScene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      sourceMap: 'JiangNan/Map32/LV_32_S2',
      assetBaseDir: PROTO_SHARED_ASSET_DIR,
      pointLights: [],
    }
    const sampleHf = createSampleHeightfieldData()
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const url = String(input)
        requestedUrls.push(url)
        if (url.endsWith('original_zones/gia_hung/scene.json')) {
          return new Response(JSON.stringify(giaHungScene), { status: 200 })
        }
        if (url.endsWith('original_zones/gia_hung/heightfield.json')) {
          return new Response(JSON.stringify(sampleHf), { status: 200 })
        }
        return new Response(null, { status: 404 })
      },
    })
    const handle = await buildWs3dZone({
      assetCache,
      dayNight: new Ws3dDayNightController(),
      zoneDef: giaHungEntry.zoneDef,
      groundManifest: giaHungEntry.groundManifest,
    })
    expect(handle.heightfield).toBeDefined()
    expect(handle.glowLightCount).toBeGreaterThanOrEqual(1)
    expect(requestedUrls.some((u) => u.endsWith('original_zones/gia_hung/landscape.glb'))).toBe(true)
    expect(requestedUrls.some((u) => u.endsWith('proto_wutong/meshes/sm_wutong_house_01.glb'))).toBe(true)
    expect(assetCache.getLoadedKeys().some((k) => k.startsWith('ws3d:zone:town_gia_hung:'))).toBe(true)

    handle.dispose()
    expect(assetCache.getLoadedKeys().filter((k) => k.startsWith('ws3d:zone:town_gia_hung:'))).toEqual([])
    assetCache.disposeAll()
  })

  it('enforces Bug 1 non-foliage zero sway, Bug 2 swaying MeshDepthMaterial cache, and waterfall shader routing', () => {
    const tex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
    const geo = new THREE.BoxGeometry(1, 2.4, 1)
    const baseMat = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.45 })
    const part = {
      slotIndex: 0,
      geometry: geo,
      localMatrix: new THREE.Matrix4(),
      baseMaterial: baseMat,
      embeddedTextures: [],
    }
    const uniforms = createWs3dShaderUniforms(0.6, 0.25)
    const disposables: { dispose: () => void }[] = []
    const depthMatCache = new Map<string, THREE.MeshDepthMaterial>()

    // Bug 1 guard: non-foliage props/buildings/bridges/rocks MUST stay strictly at windSway === 0 even if windSway > 0 is passed.
    for (const cat of ['building', 'bridge', 'prop', 'rock', 'cliff'] as const) {
      const built = createProtoPartMaterial(
        part,
        { glb: `meshes/cm_${cat}.glb`, category: cat, isFoliage: false, windSway: 0.55 },
        uniforms,
        { fadeUniform: null, isFoliage: false, forceDoubleSide: false, depthMatCache },
        disposables,
      )
      expect(built.material.userData.ws3dSwayAmp, `${cat} must not sway`).toBe(0)
      expect(built.depthMaterial).not.toBeNull()
      expect(built.depthMaterial!.customProgramCacheKey()).not.toContain('ws3d_depth_wind')
    }

    // Bug 2 guard: swaying foliage cutout generates wind-animated MeshDepthMaterial in lockstep with canopy shader.
    const grass = createProtoPartMaterial(
      part,
      { glb: 'meshes/cm_grass_tuft_a.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 0.42, castShadow: false },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    expect(grass.material.userData.ws3dSwayAmp).toBeCloseTo(0.42 * 0.16, 5)
    expect(grass.material.userData.ws3dIsLowGroundCover).toBe(true)
    expect(grass.material.userData.ws3dSeasonFoliageKind).toBe('grass_tuft')
    expect(grass.depthMaterial).not.toBeNull()
    expect(grass.depthMaterial!.customProgramCacheKey()).toBe('ws3d_depth_wind_v1_ig1')

    // Grass cap check: gentle interactive grass caps strictly at 0.11.
    const heavyGrass = createProtoPartMaterial(
      part,
      { glb: 'meshes/cm_wildflower_reed_b.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 1.5, castShadow: false },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    expect(heavyGrass.material.userData.ws3dSwayAmp).toBeCloseTo(0.11, 5)

    const compileVert = (mat: THREE.Material) => {
      const mock = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <defaultnormal_vertex>\nvoid main() {\n#include <project_vertex>\n#include <worldpos_vertex>\n}',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
      }
      mat.onBeforeCompile(mock as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      return mock
    }
    const grassDepthShader = compileVert(grass.depthMaterial!)
    expect(grassDepthShader.uniforms.uSwayAmp?.value).toBeCloseTo(0.42 * 0.16, 5)
    expect(grassDepthShader.uniforms.uSwayHeightM).toBeDefined()
    expect(grassDepthShader.uniforms.uHeroPos).toBeDefined()
    expect(grassDepthShader.uniforms.uHeroPush).toBeDefined()
    expect(grassDepthShader.vertexShader).toContain('wsGust')
    expect(grassDepthShader.vertexShader).toContain('wsTier2Amp')
    expect(grassDepthShader.vertexShader).toContain('wsTrunkGate')
    expect(grassDepthShader.vertexShader).toContain('uInvertWindHeight')
    expect(grassDepthShader.vertexShader).toContain('length(position.xz)')
    expect(grassDepthShader.vertexShader).toContain('wsPushMag')

    // Tree canopy sway caps at 0.24 (rawSway * 0.30), shares depth program key, and matches depth uniforms identically.
    const tallGeo = new THREE.BoxGeometry(1, 5.5, 1)
    const tallPart = { ...part, geometry: tallGeo }
    const pine = createProtoPartMaterial(
      tallPart,
      { glb: 'meshes/cm_foliage_pine_ancient_a.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: false, windSway: 0.28 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    const heavyBamboo = createProtoPartMaterial(
      part,
      { glb: 'meshes/cm_foliage_bamboo_cluster.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: false, windSway: 1.4 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    expect(pine.material.userData.ws3dSwayAmp).toBeCloseTo(0.28 * 0.30, 5)
    expect(heavyBamboo.material.userData.ws3dSwayAmp).toBeCloseTo(0.24, 5)
    expect(pine.depthMaterial).not.toBeNull()
    expect(pine.depthMaterial).not.toBe(grass.depthMaterial)
    expect(pine.depthMaterial!.customProgramCacheKey()).toBe('ws3d_depth_wind_v1')
    expect(heavyBamboo.depthMaterial!.customProgramCacheKey()).toBe('ws3d_depth_wind_v1')

    // Hanging cliff vines pin at top cliff anchor (maxY -> normH=0) and sway at hanging bottom tips (minY -> normH=1).
    const vineGeo = new THREE.BoxGeometry(0.6, 2.0, 0.3)
    vineGeo.translate(0, -1.0, 0)
    const vinePart = { ...part, geometry: vineGeo }
    const vine = createProtoPartMaterial(
      vinePart,
      { glb: 'meshes/cm_hanging_cliff_vines.glb', category: 'foliage', isFoliage: true, invertWindHeight: true, windSway: 0.34 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    expect(vine.material.userData.ws3dInvertWindHeight).toBe(true)
    const vineArchShader = compileVert(vine.material)
    const vineDepthShader = compileVert(vine.depthMaterial!)
    expect(vineArchShader.uniforms.uInvertWindHeight?.value).toBe(1)
    expect(vineDepthShader.uniforms.uInvertWindHeight?.value).toBe(1)
    expect(vineArchShader.uniforms.uSwayMinY?.value).toBeCloseTo(-2.0, 4)
    expect(vineDepthShader.uniforms.uSwayMinY?.value).toBeCloseTo(-2.0, 4)
    vineGeo.dispose()

    const pineArchShader = compileVert(pine.material)
    const pineDepthShader = compileVert(pine.depthMaterial!)
    expect(pineDepthShader.uniforms.uSwayAmp?.value).toBeCloseTo(Number(pineArchShader.uniforms.uSwayAmp?.value), 6)
    expect(pineDepthShader.uniforms.uSwayHeightM?.value).toBeCloseTo(Number(pineArchShader.uniforms.uSwayHeightM?.value), 6)
    expect(pineDepthShader.vertexShader).toContain('wsGust')
    expect(pineDepthShader.vertexShader).toContain('wsTier2Amp')
    expect(pineDepthShader.vertexShader).toContain('length(position.xz)')
    expect(pineDepthShader.vertexShader).not.toContain('wsPushMag')

    const shortHouse = createProtoPartMaterial(
      part,
      { glb: 'meshes/cm_house_a.glb', category: 'building', isFoliage: false, windSway: 0 },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    const tallHouse = createProtoPartMaterial(
      tallPart,
      { glb: 'meshes/cm_house_b.glb', category: 'building', isFoliage: false, windSway: 0 },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: false, depthMatCache },
      disposables,
    )
    expect(shortHouse.material.customProgramCacheKey()).toBe(tallHouse.material.customProgramCacheKey())
    tallGeo.dispose()

    const waterfall = createProtoPartMaterial(
      part,
      { glb: 'meshes/dtd_waterfall_cascade.glb', category: 'water', isWaterfall: true, isFoliage: false, windSway: 0 },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: true, depthMatCache },
      disposables,
    )
    expect(waterfall.material.customProgramCacheKey()).toBe('ws3d_waterfall_v1')
    expect(waterfall.depthMaterial).toBeNull()

    for (const d of disposables) d.dispose()
    baseMat.dispose()
    geo.dispose()
    tex.dispose()
  })

  it('loads original Du Tien Dao zone, preserves embedded water/hearth, and steps hero push impulses', async () => {
    const dtdEntry = DEFAULT_PRODUCTION_ZONE_ENTRIES.find((e) => e.id === 'tieu_vien_gia_vien')!
    expect(dtdEntry).toBeDefined()
    const dtdRoute = getProtoZoneRoute('tieu_vien_gia_vien')!
    expect(dtdRoute.sceneDir).toBe('assets/ws3d/original_zones/du_tien_dao')
    expect(dtdRoute.biomeTheme.windStrength).toBeCloseTo(0.68, 4)
    expect(dtdRoute.biomeTheme.smoothGroundFilter).toBe(false)
    expect(dtdRoute.biomeTheme.enableFourSeasons).toBe(true)
    expect(dtdRoute.biomeTheme.pixelWaterMode).toBe(false)
    expect(getProtoZoneRoute('zone_starter_courtyard')!.biomeTheme.pixelWaterMode).toBe(false)

    const origScene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      sourceMap: 'Original/DuTienDao/Rev2_CleanIP',
      assetBaseDir: 'assets/ws3d/original_kits/core_song_ming',
      landscape: {
        glb: 'landscape.glb',
        albedoTexture: 'textures/terrain_olive_grass.png',
        heightfieldUrl: 'heightfield.json',
        preserveEmbeddedMaterials: true,
      },
      hearthZones: [{ wx: 12.1, wy: 3.4, wz: 7.5, radiusM: 7.5 }],
      waterPlanes: [],
    }
    const sampleHf = createSampleHeightfieldData()
    const requestedUrls: string[] = []
    const assetCache = new Ws3dAssetCache({
      fetchFn: async (input) => {
        const url = String(input)
        requestedUrls.push(url)
        if (url.endsWith('original_zones/du_tien_dao/scene.json')) {
          return new Response(JSON.stringify(origScene), { status: 200 })
        }
        if (url.endsWith('original_zones/du_tien_dao/heightfield.json')) {
          return new Response(JSON.stringify(sampleHf), { status: 200 })
        }
        return new Response(null, { status: 404 })
      },
    })
    const dayNight = new Ws3dDayNightController()
    const handle = await buildWs3dZone({
      assetCache,
      dayNight,
      zoneDef: dtdEntry.zoneDef,
      groundManifest: dtdEntry.groundManifest,
    })

    expect(handle.heightfield).toBeDefined()
    expect(requestedUrls.some((u) => u.endsWith('original_zones/du_tien_dao/scene.json'))).toBe(true)
    expect(requestedUrls.some((u) => u.endsWith('original_zones/du_tien_dao/heightfield.json'))).toBe(true)
    expect(requestedUrls.some((u) => u.endsWith('original_zones/du_tien_dao/landscape.glb'))).toBe(true)
    expect(typeof handle.setSeasonMode).toBe('function')
    expect(typeof handle.setQualityProfile).toBe('function')
    expect(typeof handle.setLiveTunerOverrides).toBe('function')
    expect(typeof handle.triggerHeroPushImpulse).toBe('function')

    // Verify embedded water upgrade in original zones wires 4 nearest warm lanterns into water shader.
    const landGroup = new THREE.Group()
    const pondGeo = new THREE.PlaneGeometry(8, 8)
    pondGeo.rotateX(-Math.PI / 2)
    const pondBaseMat = new THREE.MeshStandardMaterial({ name: 'mat_pond_water' })
    const extTex = new THREE.DataTexture(new Uint8Array([90, 120, 70, 255]), 1, 1, THREE.RGBAFormat)
    const waterHandles: Array<{ update: (...a: never[]) => void; dispose: () => void }> = []
    const waterAreas: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = []
    const disposables: { dispose: () => void }[] = []
    const pondY = buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0,
        meshName: 'Island_PondWater',
        geometry: pondGeo,
        localMatrix: new THREE.Matrix4().makeTranslation(0, 2.6, 0),
        baseMaterial: pondBaseMat,
        embeddedTextures: [],
      },
      landGroup,
      scene: origScene,
      theme: dtdRoute.biomeTheme,
      externalAlbedo: extTex,
      worldW: 80,
      worldD: 64,
      sharedUniforms: createWs3dShaderUniforms(),
      terrainMeshes: [],
      waterHandles: waterHandles as never,
      waterAreas,
      disposables,
    })
    expect(pondY).toBeCloseTo(2.6, 3)
    expect(waterHandles.length).toBe(1)
    expect(waterAreas.length).toBe(1)
    const builtPondMesh = landGroup.getObjectByName('Island_PondWater') as THREE.Mesh
    expect((builtPondMesh.material as THREE.ShaderMaterial).uniforms.uPixelWater?.value).toBe(0)

    // Non-pixel zone keeps uPixelWater === 0 (no regression on other 11 zones).
    const otherLandGroup = new THREE.Group()
    const otherWaterHandles: Array<{ update: (...a: never[]) => void; dispose: () => void }> = []
    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0, meshName: 'Other_PondWater', geometry: pondGeo.clone(), localMatrix: new THREE.Matrix4(),
        baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_pond_water' }), embeddedTextures: [],
      },
      landGroup: otherLandGroup, scene: createSampleWutongScene(),
      theme: getProtoZoneRoute('zone_starter_courtyard')!.biomeTheme,
      externalAlbedo: extTex, worldW: 80, worldD: 64, sharedUniforms: createWs3dShaderUniforms(),
      terrainMeshes: [], waterHandles: otherWaterHandles as never, waterAreas: [], disposables,
    })
    const otherPondMesh = otherLandGroup.getObjectByName('Other_PondWater') as THREE.Mesh
    expect((otherPondMesh.material as THREE.ShaderMaterial).uniforms.uPixelWater?.value).toBe(0)
    for (const wh of otherWaterHandles) wh.dispose()

    // Verify hero grass push impulse differentiates normal run vs dash boost.
    const walkPush = computeHeroGrassPushImpulse(0, 0, 0.08, 0, 0.016, 'run')
    expect(walkPush).not.toBeNull()
    expect(walkPush!.dashBoost).toBe(0)
    const dashPush = computeHeroGrassPushImpulse(0, 0, 0.25, 0, 0.016, 'skill_lang_ba_vi_bo')
    expect(dashPush).not.toBeNull()
    expect(dashPush!.dashBoost).toBeGreaterThan(1.0)
    handle.triggerHeroPushImpulse?.(2, 2, dashPush!.dirX, dashPush!.dirZ, dashPush!.strength, dashPush!.dashBoost)
    handle.setSeasonMode?.('winter')
    handle.setQualityProfile?.('low')
    handle.update(0.05, 1.0, new THREE.Vector3(2, 12, 24), new THREE.Vector3(2, 1, 2), dayNight.update(0, 0.1, 'noon'), 'biome', new THREE.Vector3(0, 0, -1), 'winter')
    if ('getSeasonGroundFxDiagnostics' in handle) {
      const protoHandle = handle as import('./ws3dProtoSceneLoader').Ws3dProtoZoneHandle
      protoHandle.syncSeasonGroundState('autumn')
      protoHandle.pushSeasonGroundFx(2, 2, 1, 0, 1.0, 0, 'autumn')
      protoHandle.stepSeasonGroundFx(0.05, 1.05, new THREE.Vector3(2, 1, 2), 'autumn', 0)
      expect(protoHandle.getSeasonGroundFxDiagnostics().autumnScatterActiveCount).toBeGreaterThanOrEqual(0)
      protoHandle.syncSeasonGroundState('winter')
    }

    for (const wh of waterHandles) wh.dispose()
    for (const d of disposables) d.dispose()
    extTex.dispose()
    handle.dispose()
    assetCache.disposeAll()
  })

  it('keeps dry meadow walkable and samples submerged cleft/sea points when Island_SeaSkirt spans the island without PondWater', () => {
    const seaGeo = new THREE.PlaneGeometry(340, 280)
    seaGeo.rotateX(-Math.PI / 2)
    const landGroup = new THREE.Group()
    const waterHandles: Array<{ update: (...a: never[]) => void; dispose: () => void }> = []
    const waterAreas: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = []
    const disposables: { dispose: () => void }[] = []
    const extTex = new THREE.DataTexture(new Uint8Array([80, 120, 70, 255]), 1, 1, THREE.RGBAFormat)
    const dtdTheme = PROTO_ZONE_CATALOG.tieu_vien_gia_vien!.biomeTheme

    const seaSurfaceY = buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0,
        meshName: 'Island_SeaSkirt',
        geometry: seaGeo,
        localMatrix: new THREE.Matrix4(),
        baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_sea_water' }),
        embeddedTextures: [],
      },
      landGroup,
      scene: createSampleWutongScene(),
      theme: dtdTheme,
      externalAlbedo: extTex,
      worldW: 120,
      worldD: 96,
      sharedUniforms: createWs3dShaderUniforms(),
      terrainMeshes: [],
      waterHandles: waterHandles as never,
      waterAreas,
      disposables,
    })
    expect(seaSurfaceY).toBeCloseTo(0, 4)
    expect(waterAreas).toHaveLength(1)

    // Build a 17x17 grid covering [-16..16] x [-16..16] at 2m cells:
    // West/East plateaus are dry at y=2.0m; central N-S cleft [-2..2] and outer border are submerged at y=-0.4m.
    const cols = 17
    const rows = 17
    const heights: number[] = []
    const walkable: number[] = []
    for (let r = 0; r < rows; r += 1) {
      const wz = -16 + r * 2
      for (let c = 0; c < cols; c += 1) {
        const wx = -16 + c * 2
        const inSeaOrCleft = Math.abs(wx) <= 2.1 || Math.abs(wx) >= 13.5 || Math.abs(wz) >= 13.5
        heights.push(inSeaOrCleft ? -0.4 : 2.0)
        walkable.push(inSeaOrCleft ? 0 : 1)
      }
    }
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -16, maxX: 16, minZ: -16, maxZ: 16, cols, rows, cellSizeM: 2, heights, walkable,
    }))
    const adapter = createHeightfieldWildlifeAdapter(hf, waterAreas, seaSurfaceY ?? 0)

    expect(adapter.waterSurfaceY).toBeCloseTo(0, 4)
    expect(adapter.isDryAt(6, 0)).toBe(true)
    expect(adapter.isDryAt(-6, 0)).toBe(true)
    expect(adapter.isDryAt(0, 0)).toBe(false)
    expect(adapter.hasWater()).toBe(true)
    const waterPts = adapter.findWaterPoints(8)
    expect(waterPts.length).toBeGreaterThan(0)
    for (const pt of waterPts) {
      expect(hf.isWalkable(pt.wx, pt.wz)).toBe(false)
      expect(adapter.getGroundHeight(pt.wx, pt.wz)).toBeLessThanOrEqual(0)
    }

    for (const wh of waterHandles) wh.dispose()
    for (const d of disposables) d.dispose()
    extTex.dispose()
  })

  it('builds 9-tri upright grass carpet tiles, samples splat without Y-flip, and compiles hero bend shader', () => {
    const clumpGeo = createGrassClumpGeometry()
    expect(clumpGeo.index!.count / 3).toBe(9)
    expect(clumpGeo.getAttribute('position').count).toBe(15)
    const normAttr = clumpGeo.getAttribute('normal') as THREE.BufferAttribute
    for (let i = 0; i < normAttr.count; i += 1) expect(normAttr.getY(i)).toBeCloseTo(1, 5)
    clumpGeo.dispose()

    // 2x2 splat DataTexture: row 0 (North, MIN_Z=-6) is pure grass (g=0,a=0); row 1 (South, MAX_Z=+6) is dirt path (g=255).
    const splatTex = new THREE.DataTexture(
      new Uint8Array([
        255, 0, 0, 0, 255, 0, 0, 0,
        0, 255, 0, 0, 0, 255, 0, 0,
      ]),
      2,
      2,
      THREE.RGBAFormat,
    )
    const sampler = createSplatCpuSampler(splatTex, { minX: -6, maxX: 6, minZ: -6, maxZ: 6 })
    expect(sampler(0, -4).g).toBeCloseTo(0, 4)
    expect(sampler(0, 4).g).toBeCloseTo(1, 4)

    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -6, maxX: 6, minZ: -6, maxZ: 6, cols: 5, rows: 5, cellSizeM: 3,
      heights: Array(25).fill(2.0), walkable: Array(25).fill(1),
    }))
    const sampleScene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      boundsM: { minX: -6, maxX: 6, minZ: -6, maxZ: 6, minY: -1, maxY: 6 },
      anchors: { ...createSampleWutongScene().anchors, playableBoundsM: { minX: -6, maxX: 6, minZ: -6, maxZ: 6 } },
    }
    const root = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const uniforms = createWs3dShaderUniforms(0.6, 0.25)
    const carpet = buildWs3dGrassCarpet({
      root, scene: sampleScene, heightfield: hf, splatTex, grassAlbedoTex: null,
      groundRepeatM: 7.0, sharedUniforms: uniforms, disposables,
    })
    expect(carpet).not.toBeNull()
    const tileMeshes: THREE.InstancedMesh[] = []
    carpet!.traverse((obj) => { if (obj instanceof THREE.InstancedMesh) tileMeshes.push(obj) })
    expect(tileMeshes.length).toBeGreaterThan(0)
    const tile = tileMeshes[0]!
    expect(tile.castShadow).toBe(false)
    expect(tile.receiveShadow).toBe(true)
    expect(tile.frustumCulled).toBe(true)
    const mat = tile.material as THREE.MeshLambertMaterial
    expect(mat.userData.ws3dIsLowGroundCover).toBe(true)
    expect(mat.alphaTest).toBe(0)
    expect(mat.transparent).toBe(false)

    const mockShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>\n}',
      fragmentShader: '#include <common>\n#include <color_pars_fragment>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <lights_lambert_fragment>',
    }
    mat.onBeforeCompile(mockShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockShader.vertexShader).toContain('wsPushMag')
    expect(mockShader.vertexShader).toContain('wsPivot')
    expect(mockShader.vertexShader).toContain('wsWitherScale')
    expect(mockShader.vertexShader).toContain('uWakeMap')
    expect(mockShader.fragmentShader).toContain('wsTipTint')
    expect(mockShader.fragmentShader).toContain('vColor.rgb')
    expect(mockShader.fragmentShader).not.toContain('vColor,')
    expect(mockShader.fragmentShader).toContain('wsApplySeasonalMeadow')
    expect(mockShader.fragmentShader).toContain('wsDriftNoise')
    expect(mockShader.fragmentShader).toContain('wsSnowDepth')
    expect(mockShader.fragmentShader).not.toContain('step(wsSnowBayer')

    // Phase 3 WS pixel-art subdivided strip carpet (0.86m x 0.34m, 16 tris, aStripVariant, uWakeMap, no noisy uGrassTex).
    const stripGeo = createGrassStripGeometry()
    expect(stripGeo.index!.count / 3).toBe(16)
    expect(stripGeo.getAttribute('position').count).toBe(15)
    const stripNorm = stripGeo.getAttribute('normal') as THREE.BufferAttribute
    expect(stripNorm.getY(0)).toBeCloseTo(0.96, 2)
    expect(stripNorm.getZ(0)).toBeCloseTo(0.28, 2)
    stripGeo.dispose()

    const stripTex = new THREE.DataTexture(new Uint8Array(128 * 128 * 4).fill(200), 128, 128, THREE.RGBAFormat)
    const stripRoot = new THREE.Group()
    const stripCarpet = buildWs3dGrassCarpet({
      root: stripRoot, scene: sampleScene, heightfield: hf, splatTex, grassAlbedoTex: null,
      grassStripTex: stripTex, groundRepeatM: 7.0, sharedUniforms: uniforms, disposables,
    })
    expect(stripCarpet).not.toBeNull()
    const stripTiles = stripCarpet!.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
    const stripTile = stripTiles[0]!
    const totalStripCount = stripTiles.reduce((sum, m) => sum + m.count, 0)
    let eligibleMeadowCells = 0
    for (let gz = -5.7; gz <= 5.7; gz += 0.48) {
      for (let gx = -5.7; gx <= 5.7; gx += 0.58) {
        const sp = sampler(gx, gz)
        if (sp.g < 0.45 && sp.a < 0.25 && isFlatWalkableMeadow(hf, gx, gz, [], 0.24, Number.NEGATIVE_INFINITY) !== null) {
          eligibleMeadowCells += 1
        }
      }
    }
    const stripOccupancy = totalStripCount / Math.max(1, eligibleMeadowCells)
    expect(stripOccupancy).toBeGreaterThanOrEqual(0.25)
    expect(stripOccupancy).toBeLessThanOrEqual(0.60)
    let macroHits = 0; let macroTotal = 0
    for (let wz = -20; wz <= 20; wz += 0.48) {
      for (let wx = -20; wx <= 20; wx += 0.58) {
        macroTotal += 1
        if (sampleMeadowPatchCpu(wx, wz) >= 0.515) macroHits += 1
      }
    }
    const macroOcc = macroHits / Math.max(1, macroTotal)
    expect(macroOcc).toBeGreaterThanOrEqual(0.25)
    expect(macroOcc).toBeLessThanOrEqual(0.60)
    expect(stripTile.geometry.getAttribute('aStripVariant')).toBeDefined()
    const stripMat = stripTile.material as THREE.MeshLambertMaterial
    expect(stripMat.alphaTest).toBeCloseTo(0.45, 4)
    expect(stripMat.side).toBe(THREE.DoubleSide)
    const mockStripShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <uv_vertex>\n#include <defaultnormal_vertex>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>\n}',
      fragmentShader: '#include <common>\n#include <color_pars_fragment>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <lights_lambert_fragment>',
    }
    stripMat.onBeforeCompile(mockStripShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockStripShader.vertexShader).toContain('uStripRects[4]')
    expect(mockStripShader.vertexShader).toContain('uStripWidthBoost')
    expect(mockStripShader.vertexShader).toContain('wsWakeSample')
    expect(mockStripShader.vertexShader).toContain('wsWitherScale')
    expect(mockStripShader.vertexShader).toContain('wsPartSeasonGate')
    expect(mockStripShader.fragmentShader).toContain('wsApplySeasonalMeadow')
    expect(mockStripShader.fragmentShader).not.toContain('uGrassTex')
    const stripEntries = collectScalableGrassInstancedMeshes(stripRoot)
    applyGrassDensityScale(stripEntries, 0.5, 1.0)
    expect((stripMat.userData.ws3dStripWidthBoost as { value: number }).value).toBeGreaterThan(1.0)
    applyGrassDensityScale(stripEntries, 1.0, 0.0)
    expect(stripTile.count).toBe(0)
    expect(stripTile.visible).toBe(false)
    stripTex.dispose()

    for (const d of disposables) d.dispose()
    splatTex.dispose()
  })

  it('builds planar oblique reflection, 128x128 bridge-diffused depth map, southbound cleft water, and plunge pool FX', () => {
    const mainCam = new THREE.PerspectiveCamera(23.09, 1280 / 720, 0.5, 340)
    mainCam.position.set(1.5, 14.6, 34.5)
    mainCam.lookAt(1.5, 2.0, 4.0)
    mainCam.updateMatrixWorld(true)

    const reflectCam = mainCam.clone()
    computeMirroredObliqueCamera(mainCam, reflectCam, 0.0, -0.02)

    const above = new THREE.Vector3(2.0, 3.0, 0.0)
    const mainAbove = new THREE.Vector3(above.x, -above.y, above.z).project(mainCam)
    const refAbove = above.clone().project(reflectCam)
    expect(refAbove.x).toBeCloseTo(mainAbove.x, 4)
    expect(refAbove.y).toBeCloseTo(-mainAbove.y, 4)
    expect(refAbove.z).toBeGreaterThan(-1.0)
    expect(refAbove.z).toBeLessThan(1.0)

    const onPlane = new THREE.Vector3(2.0, -0.02, 0.0).project(reflectCam)
    expect(onPlane.z).toBeCloseTo(-1.0, 4)
    const belowPlane = new THREE.Vector3(2.0, -1.0, 0.0).project(reflectCam)
    expect(belowPlane.z).toBeLessThan(-1.0)

    const reflection = createPlanarWaterReflection(0.0)
    expect(reflection.renderTarget.width).toBe(512)
    expect(reflection.renderTarget.height).toBe(288)
    expect(reflection.renderTarget.texture.type).toBe(THREE.HalfFloatType)
    expect(reflection.renderTarget.samples).toBe(0)

    // Verify 128x128 heightfield depth baking diffuses water depth cleanly across bridge decks.
    const cols = 17; const rows = 17
    const heights: number[] = []; const walkable: number[] = []
    for (let r = 0; r < rows; r += 1) {
      const wz = -16 + r * 2
      for (let c = 0; c < cols; c += 1) {
        const wx = -16 + c * 2
        const onBridge = Math.abs(wx) <= 2.5 && Math.abs(wz - 4.0) <= 1.2
        const inStream = Math.abs(wx) <= 2.5
        heights.push(onBridge ? 2.08 : inStream ? -0.55 : 2.0)
        walkable.push(onBridge || !inStream ? 1 : 0)
      }
    }
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -16, maxX: 16, minZ: -16, maxZ: 16, cols, rows, cellSizeM: 2, heights, walkable,
    }))
    const disposables: { dispose: () => void }[] = []
    const bridgeScene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      meshes: {
        ...createSampleWutongScene().meshes,
        dtd_plank_crossing: { glb: 'meshes/dtd_plank_crossing.glb', category: 'bridge' },
        dtd_waterfall_cascade: { glb: 'meshes/dtd_waterfall_cascade.glb', category: 'water', isWaterfall: true },
      },
      staticActors: [
        { id: 'Plank', meshSlot: 'dtd_plank_crossing', pos: [0, 1.8, 4.0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Waterfall', meshSlot: 'dtd_waterfall_cascade', pos: [0, -0.1, -12.0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
    }
    const baked = bakeHeightfieldDepthTexture(hf, bridgeScene, 0.0, disposables)
    expect((baked.texture.image as { width: number }).width).toBe(128)
    const data = (baked.texture.image as { data: Uint8Array }).data
    const bridgeTexel = ((Math.floor(((4.0 + 16) / 32) * 128) * 128) + 64) * 4
    expect(data[bridgeTexel]!).toBeGreaterThan(20)

    const water = createBiomeWaterMaterial('sea', '#74e6dc', '#0d5b80', {
      isEmbeddedMesh: true, pixelWaterMode: false, flowDir: [0, 1],
      depthMap: baked.texture, depthBounds: baked.boundsVec4,
      reflectionMap: reflection.renderTarget.texture,
      waterfallPlungePos: { wx: 0, wy: 0, wz: -9.4, radiusM: 3.6 },
    })
    reflection.registerWaterMaterial(water.material)
    expect((water.material.uniforms.uFlowDir!.value as THREE.Vector2).y).toBeCloseTo(1, 4)
    expect(water.material.fragmentShader).toContain('beerAbsorb')
    expect(water.material.fragmentShader).toContain('exp(-depthM * 0.42)')
    expect(water.material.fragmentShader).toContain('uReflectionMap')
    expect(water.material.fragmentShader).toContain('uReflectMatrix')
    expect(water.material.fragmentShader).toContain('uWaterfallPlungePos')
    expect(water.material.fragmentShader).toContain('vec3 litCol = col + lanternGlow;')

    reflection.setEnabled(false)
    expect(water.material.uniforms.uHasReflection!.value).toBe(0)

    // Plunge pool foam ring (renderOrder 4) + rising mist cluster (renderOrder 5), hidden in reflection.
    const root = new THREE.Group()
    const plungeFx = buildWaterfallPlungePoolFx(root, { wx: -6.5, wy: 0, wz: -18.2, radiusM: 3.6 }, createWs3dShaderUniforms(), disposables)
    const foamRing = root.getObjectByName('WS3D_PlungePoolFoamRing') as THREE.Mesh
    const mist = root.getObjectByName('WS3D_PlungePoolMist') as THREE.Mesh
    expect(foamRing.renderOrder).toBe(4)
    expect(mist.renderOrder).toBe(5)
    expect(foamRing.userData.ws3dHideInReflection).toBe(true)
    expect(mist.userData.ws3dHideInReflection).toBe(true)

    // Cleft foam stripping keeps outer coast triangles while removing static cleft strips.
    const stripGeo = new THREE.BufferGeometry()
    stripGeo.setAttribute('position', new THREE.Float32BufferAttribute([
      -6.5, 0, 0, -5.5, 0, 0, -6.0, 0, 1,
      30.0, 0, 0, 31.0, 0, 0, 30.5, 0, 1,
    ], 3))
    stripGeo.setIndex([0, 1, 2, 3, 4, 5])
    const stripped = stripCleftFoamTriangles(stripGeo, new THREE.Matrix4(), -6.5)
    expect(stripped.getIndex()!.count).toBe(3)
    stripGeo.dispose()
    stripped.dispose()

    plungeFx.dispose()
    water.dispose()
    reflection.dispose()
    for (const d of disposables) d.dispose()
  })

  it('switches seasonal ground cover visibility cleanly while keeping hanging vines visible and preserving density scaling', () => {
    const root = new THREE.Group()
    const carpetGroup = new THREE.Group()
    carpetGroup.name = 'WS3D_MeadowGrassCarpet'
    root.add(carpetGroup)

    const makeCover = (name: string, cls: string, count: number): THREE.InstancedMesh => {
      const g = new THREE.PlaneGeometry(0.2, 0.2)
      const m = new THREE.MeshStandardMaterial()
      m.userData.ws3dIsLowGroundCover = cls !== 'hanging_vine'
      m.userData.ws3dGroundCoverClass = cls
      const inst = new THREE.InstancedMesh(g, m, count)
      inst.name = name
      inst.userData.ws3dGroundCoverClass = cls
      return inst
    }

    const carpetTile = makeCover('WS3D_GrassCarpetTile_0_0', 'meadow_grass', 100)
    carpetGroup.add(carpetTile)
    const flower = makeCover('flower_batch', 'spring_flower', 40)
    const springSummerFlower = makeCover('wildflower_batch', 'spring_summer_flower', 30)
    const petal = makeCover('petal_batch', 'spring_petal', 20)
    const reed = makeCover('reed_batch', 'shore_reed', 60)
    const fern = makeCover('fern_batch', 'fern', 40)
    const vine = makeCover('vine_batch', 'hanging_vine', 20)
    root.add(flower, springSummerFlower, petal, reed, fern, vine)

    const entries = collectScalableGrassInstancedMeshes(root)
    expect(entries).toHaveLength(7)
    applyGrassDensityScale(entries, 0.5)
    expect(carpetTile.count).toBe(50)
    expect(vine.count).toBe(20)

    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'spring', true, 1.0)
    expect(carpetGroup.visible).toBe(true)
    expect(flower.visible && springSummerFlower.visible && petal.visible && reed.visible && fern.visible && vine.visible).toBe(true)

    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'summer', true, 1.0)
    expect(carpetGroup.visible && springSummerFlower.visible && reed.visible && fern.visible && vine.visible).toBe(true)
    expect(flower.visible).toBe(false)
    expect(petal.visible).toBe(false)

    // Non-4-season zone keeps flowers visible in default summer.
    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'summer', false, 1.0)
    expect(flower.visible && springSummerFlower.visible && petal.visible).toBe(true)

    // Autumn keeps withered meadow grass stubble visible while hiding flowers.
    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'autumn', true, 0.3)
    expect(carpetGroup.visible).toBe(true)
    expect(carpetTile.visible).toBe(true)
    expect(flower.visible || springSummerFlower.visible || petal.visible).toBe(false)
    expect(reed.visible && fern.visible && vine.visible).toBe(true)

    // Early winter grass stays visible while grassPresence01 > 0.005, then hides at 0 under deep snow.
    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'winter', true, 0.25)
    expect(carpetGroup.visible && carpetTile.visible).toBe(true)
    applySeasonalGroundCoverVisibility(entries, carpetGroup, 'winter', true, 0)
    expect(carpetGroup.visible || carpetTile.visible || flower.visible || springSummerFlower.visible || petal.visible || reed.visible || fern.visible).toBe(false)
    expect(vine.visible).toBe(true)

    for (const e of entries) { e.mesh.geometry.dispose(); (e.mesh.material as THREE.Material).dispose() }
  })

  it('keeps curated Spring flowers sole flora, uses uWakeMap & gradual aAccumRank on Autumn carpet, and gates 3D scatter', () => {
    const tex = createSpringBlossomAtlasTexture()
    expect((tex.image as { width: number }).width).toBe(128)
    expect((tex.image as { height: number }).height).toBe(128)
    expect(tex.magFilter).toBe(THREE.NearestFilter)

    const geo = createSpringBlossomClusterGeometry()
    const pos = geo.getAttribute('position') as THREE.BufferAttribute
    const part = geo.getAttribute('aFlowerPart') as THREE.BufferAttribute
    let minPetalY = Infinity; let maxPetalY = -Infinity
    for (let i = 0; i < pos.count; i += 1) {
      if (part.getX(i) > 0.5) {
        minPetalY = Math.min(minPetalY, pos.getY(i))
        maxPetalY = Math.max(maxPetalY, pos.getY(i))
      }
    }
    expect(minPetalY).toBeGreaterThanOrEqual(0.25)
    expect(maxPetalY).toBeGreaterThanOrEqual(0.42)
    geo.dispose()

    const splatTex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 2, 2, THREE.RGBAFormat)
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -12, maxX: 12, minZ: -12, maxZ: 12, cols: 9, rows: 9, cellSizeM: 3,
      heights: Array(81).fill(2.0), walkable: Array(81).fill(1),
    }))
    const scene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      boundsM: { minX: -12, maxX: 12, minZ: -12, maxZ: 12, minY: -1, maxY: 6 },
      staticActors: [],
      anchors: { ...createSampleWutongScene().anchors, playableBoundsM: { minX: -11, maxX: 11, minZ: -11, maxZ: 11 } },
    }
    const root = new THREE.Group(); const uniforms = createWs3dShaderUniforms(0.6, 0.25); const disposables: { dispose: () => void }[] = []
    const fx = new Ws3dSeasonGroundFxController({ root, scene, heightfield: hf, splatTex, sharedUniforms: uniforms, enableFourSeasons: true, disposables })

    expect(fx.getDiagnostics().springFlowerCount).toBe(0)
    const autumnCarpet = fx.root.getObjectByName('WS3D_AutumnFallenLeafCarpet') as THREE.Group
    const autumnTiles = autumnCarpet.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
    const autumnCount = autumnTiles.reduce((sum, tile) => sum + tile.count, 0)
    const scatterMesh = fx.root.getObjectByName('WS3D_AutumnScatterLeaves') as THREE.InstancedMesh
    expect(autumnTiles.length).toBeGreaterThanOrEqual(1)
    expect(autumnCount).toBeGreaterThan(100)
    expect(autumnTiles[0]!.geometry.getAttribute('aAccumRank')).toBeDefined()

    fx.setQualityProfile('low')
    expect(fx.getDiagnostics().autumnLeafCarpetCount).toBeLessThan(autumnCount)
    fx.setQualityProfile('high')
    expect(fx.getDiagnostics().autumnLeafCarpetCount).toBe(autumnCount)

    const compileMock = (mat: THREE.Material) => {
      const mock = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <uv_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>',
      }
      mat.onBeforeCompile(mock as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      return mock
    }
    const springMat = createSpringFloraMaterial(tex, uniforms)
    const springShader = compileMock(springMat)
    expect(springShader.vertexShader).toContain('wsPushMag')
    expect(springShader.vertexShader).toContain('aFlowerSpecies')
    expect(springShader.vertexShader).toContain('uWakeMap')
    expect(springShader.fragmentShader).toContain('vFlowerPart')
    springMat.dispose(); tex.dispose()

    const carpetShader = compileMock(autumnTiles[0]!.material as THREE.Material)
    expect(carpetShader.vertexShader).toContain('uWakeMap')
    expect(carpetShader.vertexShader).toContain('uWakeParams')
    expect(carpetShader.vertexShader).toContain('uLeafAccum01')
    expect(carpetShader.vertexShader).toContain('aAccumRank')
    expect(carpetShader.vertexShader).not.toContain('uTrail[16]')

    // Gradual accumulation ramps carpet count smoothly and gates scatter below 0.12.
    const acc = new Ws3dSeasonAccumulationController('autumn', 'autumn')
    fx.syncAccumulationState(acc.getState())
    expect(fx.getDiagnostics().autumnLeafCarpetCount).toBe(0)
    expect(autumnCarpet.visible).toBe(false)
    fx.pushStep(0, 0, 1, 0, 1.0, 0, 'autumn')
    fx.pushStep(0.65, 0, 1, 0, 1.0, 0, 'autumn')
    expect(fx.getDiagnostics().autumnScatterActiveCount).toBe(0)

    acc.step(20.0, 'autumn', 'falling-leaves', 'autumn')
    fx.syncAccumulationState(acc.getState())
    const midCount = fx.getDiagnostics().autumnLeafCarpetCount
    expect(midCount).toBeGreaterThan(0)
    expect(midCount).toBeLessThan(autumnCount)
    expect(autumnCarpet.visible).toBe(true)

    acc.step(20.0, 'autumn', 'falling-leaves', 'autumn')
    fx.syncAccumulationState(acc.getState())
    expect(fx.getDiagnostics().autumnLeafCarpetCount).toBe(autumnCount)
    expect(scatterMesh.visible).toBe(true)
    fx.pushStep(0, 0, 1, 0, 1.0, 0, 'autumn')
    fx.pushStep(0.65, 0, 1, 0, 1.0, 0, 'autumn')
    expect(fx.getDiagnostics().autumnScatterActiveCount).toBeGreaterThanOrEqual(6)

    const beforeDash = fx.getDiagnostics().autumnScatterActiveCount
    fx.pushStep(1.4, 0, 1, 0, 1.4, 1.85, 'autumn')
    expect(fx.getDiagnostics().autumnScatterActiveCount - beforeDash).toBeGreaterThanOrEqual(12)

    // Shelter box suppresses 3D scatter burst.
    uniforms.uShelterBoxMin.value[0]!.set(4, 0, 4, 1.0)
    uniforms.uShelterBoxMax.value[0]!.set(8, 5, 8, 0.25)
    const beforeShelter = fx.getDiagnostics().autumnScatterActiveCount
    fx.pushStep(5.5, 5.5, 1, 0, 1.0, 0, 'autumn')
    fx.pushStep(6.3, 5.5, 1, 0, 1.0, 0, 'autumn')
    expect(fx.getDiagnostics().autumnScatterActiveCount).toBe(beforeShelter)

    // Teleport (> 8m) must not burst leaves.
    const preTp = fx.getDiagnostics().autumnScatterActiveCount
    fx.pushStep(15.0, 0, 1, 0, 1.0, 0, 'autumn')
    expect(fx.getDiagnostics().autumnScatterActiveCount).toBe(preTp)

    // Early winter keeps leaf carpet visible while leafPresence01 > 0.005, then hides at full snow burial.
    acc.setSeasonMode('winter', 'winter')
    acc.step(4.0, 'winter', 'snow', 'winter')
    fx.syncAccumulationState(acc.getState())
    expect(autumnCarpet.visible).toBe(true)
    acc.step(40.0, 'winter', 'snow', 'winter')
    fx.syncAccumulationState(acc.getState())
    expect(autumnCarpet.visible).toBe(false)

    for (let i = 0; i < 40; i += 1) fx.update(0.1, 'winter')
    expect(fx.getDiagnostics().autumnScatterActiveCount).toBe(0)

    fx.dispose(); splatTex.dispose(); for (const d of disposables) d.dispose()
  })

  it('stamps alternating Winter snow footprints, suppresses shelter/hearth/water/bridge/dock, and fades over 15s', () => {
    const fpTex = createSnowFootprintTexture()
    expect((fpTex.image as { width: number }).width).toBe(32)
    expect(fpTex.magFilter).toBe(THREE.NearestFilter)
    fpTex.dispose()

    const cols = 17; const rows = 17
    const heights: number[] = []; const walkable: number[] = []
    for (let r = 0; r < rows; r += 1) {
      const wz = -16 + r * 2
      for (let c = 0; c < cols; c += 1) {
        const wx = -16 + c * 2
        const inWater = wx >= 10 && wz >= 10
        heights.push(inWater ? -0.3 : 2.0)
        walkable.push(1)
      }
    }
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({ minX: -16, maxX: 16, minZ: -16, maxZ: 16, cols, rows, cellSizeM: 2, heights, walkable }))
    const scene: Ws3dWutongScene = {
      ...createSampleWutongScene(),
      meshes: {
        dtd_plank_crossing: { glb: 'meshes/dtd_plank_crossing.glb', category: 'bridge' },
        cm_wooden_boat_dock: { glb: 'meshes/cm_wooden_boat_dock.glb', category: 'building' },
      },
      staticActors: [
        { id: 'Bridge', meshSlot: 'dtd_plank_crossing', pos: [-6, 2, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Dock', meshSlot: 'cm_wooden_boat_dock', pos: [0, 2, -10], quat: [0, 0.27564, 0, 0.96126], scale: [1, 1, 1] },
      ],
    }
    const uniforms = createWs3dShaderUniforms(0.4, 0.2)
    uniforms.uHearthPos.value.set(6, 2, 6, 3.8)
    uniforms.uShelterBoxMin.value[0]!.set(-2, 0, 6, 1.0)
    uniforms.uShelterBoxMax.value[0]!.set(2, 5, 10, 0.25)

    const root = new THREE.Group(); const disposables: { dispose: () => void }[] = []
    const fp = new Ws3dSnowFootprintsController({ root, scene, heightfield: hf, getGroundHeight: (wx, wz) => hf.sampleHeight(wx, wz), sharedUniforms: uniforms, disposables })

    // Non-winter ignores steps.
    fp.pushStep(0, 0, 1, 0, 0, 'summer', 0)
    expect(fp.getDiagnostics().totalStampedCount).toBe(0)

    // Winter walking on open snow stamps alternating L/R prints & snow puffs.
    fp.pushStep(0, 0, 1, 0, 0, 'winter', 0.88)
    fp.pushStep(0.65, 0, 1, 0, 0, 'winter', 0.88)
    fp.pushStep(1.30, 0, 1, 0, 0, 'winter', 0.88)
    expect(fp.getDiagnostics().totalStampedCount).toBe(2)
    expect(fp.getDiagnostics().activePuffCount).toBeGreaterThan(0)

    const ring = fp.root.getObjectByName('WS3D_SnowFootprintRing') as THREE.InstancedMesh
    const mirrorAttr = ring.geometry.getAttribute('aFootMirror') as THREE.InstancedBufferAttribute
    expect(mirrorAttr.getX(0)).toBe(0)
    expect(mirrorAttr.getX(1)).toBe(1)
    const m0 = new THREE.Matrix4(); const p0 = new THREE.Vector3(); const q0 = new THREE.Quaternion(); const s0 = new THREE.Vector3()
    const m1 = new THREE.Matrix4(); const p1 = new THREE.Vector3()
    ring.getMatrixAt(0, m0); ring.getMatrixAt(1, m1)
    m0.decompose(p0, q0, s0); p1.setFromMatrixPosition(m1)
    expect(p0.y).toBeCloseTo(2.025, 3)
    expect(Math.abs(p0.z - p1.z)).toBeCloseTo(0.22, 2)
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q0)
    expect(forward.x).toBeGreaterThan(0.95)

    // Bridge steps stamp footprints (Gate 12); rotated dock, shelter box, hearth melt circle, and water remain suppressed.
    const bridgeStart = fp.getDiagnostics().totalStampedCount
    fp.pushStep(50, 50, 1, 0, 0, 'winter', 0.88) // reset stride (>8m teleport from initial open snow)
    fp.pushStep(-6.3, 0, 1, 0, 0, 'winter', 0.88); fp.pushStep(-6, 0, 1, 0, 0, 'winter', 0.88); fp.pushStep(-5.3, 0, 1, 0, 0, 'winter', 0.88) // bridge
    expect(fp.getDiagnostics().totalStampedCount).toBeGreaterThan(bridgeStart)
    const stampedBefore = fp.getDiagnostics().totalStampedCount
    fp.pushStep(0, -10.3, 1, 0, 0, 'winter', 0.88); fp.pushStep(0, -10, 1, 0, 0, 'winter', 0.88); fp.pushStep(0.7, -10, 1, 0, 0, 'winter', 0.88) // rotated dock
    fp.pushStep(0, 8, 1, 0, 0, 'winter', 0.88); fp.pushStep(0.7, 8, 1, 0, 0, 'winter', 0.88) // shelter box
    fp.pushStep(50, 50, 1, 0, 0, 'winter', 0.88) // reset stride (>8m teleport)
    fp.pushStep(6, 6, 1, 0, 0, 'winter', 0.88); fp.pushStep(6.7, 6, 1, 0, 0, 'winter', 0.88) // hearth melt
    fp.pushStep(12, 12, 1, 0, 0, 'winter', 0.88); fp.pushStep(12.7, 12, 1, 0, 0, 'winter', 0.88) // water
    expect(fp.getDiagnostics().totalStampedCount).toBe(stampedBefore)

    // Fades out completely over 15s.
    for (let i = 0; i < 160; i += 1) fp.update(0.1, 'winter', 0.88)
    expect(fp.getDiagnostics().activeFootprintCount).toBe(0)

    fp.dispose(); for (const d of disposables) d.dispose()
  })

  it('plays Leaves00 (walking cadence & softer gain) in autumn and Snow00 in winter on Du Tien Dao', () => {
    const events: Array<{ id: string; volume?: number }> = []
    let activeBgmId: string | null = null
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded: true, webAudioAvailable: true, muted: false, masterVolume: 0.75,
        entryCount: 72, activeBgmId, activeAmbientId: 'ambient_Scene031',
      }),
      trigger: (ev: { id: string; action: string; volume?: number }) => {
        if (ev.action === 'play_bgm') activeBgmId = ev.id
        if (ev.action === 'play_sfx') events.push({ id: ev.id, volume: ev.volume })
      },
    } as unknown as WuxiaAudioBridge

    const snap = {
      snapshotTimestampMs: 1000, eventCursor: 1, zoneId: 'tieu_vien_gia_vien', zoneTierIndex: 0,
      player: {
        id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'vo_mon_nam_ba026', displayName: 'Hiep Khach',
        x: 500, y: 500, facing: 'south', pose: 'run', hp: 100, maxHp: 100, mp: 100, maxMp: 100, ward: 0, earthArmor: 0,
        alive: true, moveSpeedPxPerSec: 200, isMoving: true, isResting: false, isSelectedTarget: false, hitFlashRemainingMs: 0, activeSeals: [],
      },
      enemies: [], selectedTargetId: null, skillSlots: [], vfxEvents: [], audioEvents: [], isInCombat: false,
      autoCombatEnabled: false, isResting: false, playerRealmId: 'postnatal', playerSectId: null, combatExp: 0,
      insightCurrent: 0, totalInsightGained: 0, staminaCurrent: 480, staminaMax: 480, chuThienRemainderSeconds: 0, simTickCount: 1, simElapsedSeconds: 1,
    } as unknown as WorldCombatStateSnapshot

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    for (let i = 0; i < 6; i += 1) ctrl.update(snap, 200, 1000 + i * 200, 'autumn')
    const leafEvents = events.filter((e) => e.id === 'Leaves00')
    expect(leafEvents).toHaveLength(3)
    expect(leafEvents.every(e => e.volume === 0.52)).toBe(true)

    // At the current walking cadence, the next step is emitted after enough accumulated time.
    ctrl.update(snap, 200, 2400, 'autumn')
    expect(events.filter((e) => e.id === 'Leaves00')).toHaveLength(4)

    ctrl.update(snap, 200, 2600, 'winter')
    ctrl.update(snap, 200, 2800, 'winter')
    expect(events.some((e) => e.id === 'Snow00')).toBe(true)

    events.length = 0
    ctrl.update(snap, 200, 3000)
    ctrl.update(snap, 200, 3200)
    expect(events.some((e) => e.id === 'Road00')).toBe(true)
  })

  it('avoids fake dock curb traps when ferry shelter uses gh_ferry_pavilion slot and keeps Gia Hung portal alignment', () => {
    expect(isProtoActorWalkableSurface('gh_ferry_pavilion', 'prop')).toBe(false)
    expect(isProtoActorWalkableSurface('gh_ferry_dock_pavilion', 'prop')).toBe(true)

    const baseScene = createSampleWutongScene()
    const pierScene: Ws3dWutongScene = {
      ...baseScene,
      meshes: {
        ...baseScene.meshes,
        gh_ferry_pavilion: { glb: 'meshes/gh_ferry_dock_pavilion.glb', category: 'prop', isFoliage: false, windSway: 0, castShadow: true },
      },
      staticActors: [
        { id: 'Ferry_Dock_Pavilion', meshSlot: 'gh_ferry_pavilion', pos: [8.5, -0.85, 36.55], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
    }
    const ferryMesh = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.2, 6.4))
    ferryMesh.geometry.translate(0, 2.1, -0.3)
    ferryMesh.position.set(8.5, -0.85, 36.55)
    ferryMesh.userData.ws3dMeshSlot = 'gh_ferry_pavilion'
    const root = new THREE.Group()
    root.add(ferryMesh)
    const idx = new Ws3dWalkableSurfaceIndex(root, pierScene, [ferryMesh])
    for (const wz of [31.5, 34.0, 35.4, 36.55, 37.6, 39.5, 41.2]) {
      expect(idx.findStructureAt(8.5, wz)).toBeNull()
      expect(idx.resolveSurfaceAt(8.5, wz, -0.85)).not.toBeNull()
    }
    expect(GIA_HUNG_TOWN_DEF.width).toBe(4416)
    expect(GIA_HUNG_TOWN_DEF.height).toBe(1760)
    expect(GIA_HUNG_TOWN_DEF.portals.some((p) => p.targetZoneId === 'zone_starter_courtyard')).toBe(true)
    expect(GIA_HUNG_TOWN_DEF.portals.some((p) => p.targetZoneId === 'road_so_cap_giang_nam')).toBe(true)
  })

  it('passes baked depthMap and depthBounds only to waterPlanes with useDepthMap opt-in', () => {
    const baseScene = createSampleWutongScene()
    const ghRoute = getProtoZoneRoute('town_gia_hung')!
    const lakeWaterScene: Ws3dWutongScene = {
      ...baseScene,
      waterPlanes: [
        { id: 'water_south_lake', center: [0, -1.6, 19.5], size: [97, 11], waterY: -1.6, useDepthMap: true },
        { id: 'water_opt_out_pond', center: [0, -1.0, 0], size: [10, 10], waterY: -1.0 },
      ],
    }
    const hf = new Ws3dHeightfield({
      minX: -5,
      maxX: 5,
      minZ: -5,
      maxZ: 5,
      cols: 11,
      rows: 11,
      cellSizeM: 1,
      heights: new Array(121).fill(0),
      walkable: new Array(121).fill(1),
    })
    const disposables: { dispose: () => void }[] = []
    const bakedDepth = bakeHeightfieldDepthTexture(hf, lakeWaterScene, -1.6, disposables)
    expect(bakedDepth).not.toBeNull()
    const root = new THREE.Group()
    const waterHandles: Ws3dWaterUpdater[] = []
    buildProtoWaterPlanes(root, lakeWaterScene, ghRoute.biomeTheme, waterHandles, disposables, null, bakedDepth)
    const meshes = root.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh)
    expect(meshes).toHaveLength(2)
    const lakeMesh = meshes.find((m) => m.name === 'water_south_lake')
    const pondMesh = meshes.find((m) => m.name === 'water_opt_out_pond')
    expect(lakeMesh).toBeDefined()
    expect(pondMesh).toBeDefined()
    const lakeMat = lakeMesh!.material as THREE.ShaderMaterial
    const pondMat = pondMesh!.material as THREE.ShaderMaterial
    expect(lakeMat.uniforms.uUseDepthMap?.value).toBe(1)
    expect(lakeMat.uniforms.uDepthMap?.value).toBe(bakedDepth!.texture)
    expect(pondMat.uniforms.uUseDepthMap?.value).toBe(0)
    expect(pondMat.uniforms.uDepthMap?.value).not.toBe(bakedDepth!.texture)
    for (const h of waterHandles) h.dispose()
    for (const d of disposables) d.dispose()
  })

  it('grows procedural 3D grass carpet and spring flora on dry Y=0 terrain when minGroundY is -Infinity / hasWater is false', () => {
    const baseScene = createSampleWutongScene()
    const dryHf = new Ws3dHeightfield({
      minX: -10, maxX: 10, minZ: -10, maxZ: 10, cols: 11, rows: 11, cellSizeM: 2,
      heights: new Array(121).fill(0),
      walkable: new Array(121).fill(1),
    })
    const dryScene: Ws3dWutongScene = {
      ...baseScene,
      boundsM: { minX: -10, maxX: 10, minZ: -10, maxZ: 10, minY: -2, maxY: 8 },
      staticActors: [],
      instancedBatches: [],
      waterPlanes: [],
      anchors: {
        ...baseScene.anchors,
        playableBoundsM: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 },
      },
    }
    expect(isFlatWalkableMeadow(dryHf, 0, 0, [])).toBeNull()
    expect(isFlatWalkableMeadow(dryHf, 0, 0, [], 0.12, Number.NEGATIVE_INFINITY)).toBe(0)

    const meadowSplat = new THREE.DataTexture(new Uint8Array([255, 0, 0, 4]), 1, 1, THREE.RGBAFormat)
    const uniforms = createWs3dShaderUniforms()
    const disposables: { dispose: () => void }[] = []

    const wetGuardGroup = buildWs3dGrassCarpet({
      root: new THREE.Group(), scene: dryScene, heightfield: dryHf, splatTex: meadowSplat,
      grassAlbedoTex: null, groundRepeatM: 7, sharedUniforms: uniforms, disposables,
    })
    expect(wetGuardGroup).toBeNull()

    const dryGrassGroup = buildWs3dGrassCarpet({
      root: new THREE.Group(), scene: dryScene, heightfield: dryHf, splatTex: meadowSplat,
      grassAlbedoTex: null, groundRepeatM: 7, sharedUniforms: uniforms, disposables,
      minGroundY: Number.NEGATIVE_INFINITY,
    })
    expect(dryGrassGroup).not.toBeNull()
    expect(dryGrassGroup!.children.length).toBeGreaterThan(0)

    const dryFx = new Ws3dSeasonGroundFxController({
      root: new THREE.Group(), scene: dryScene, heightfield: dryHf, splatTex: meadowSplat,
      sharedUniforms: uniforms, enableFourSeasons: true, disposables, hasWater: false,
    })
    expect(dryFx.getDiagnostics().springFlowerCount).toBe(0)
    expect(dryFx.getDiagnostics().autumnLeafCarpetCount).toBeGreaterThan(0)

    const wetFx = new Ws3dSeasonGroundFxController({
      root: new THREE.Group(), scene: dryScene, heightfield: dryHf, splatTex: meadowSplat,
      sharedUniforms: uniforms, enableFourSeasons: true, disposables, hasWater: true, waterSurfaceY: 0,
    })
    expect(wetFx.getDiagnostics().springFlowerCount).toBe(0)
    expect(wetFx.getDiagnostics().autumnLeafCarpetCount).toBe(0)

    dryFx.dispose(); wetFx.dispose(); meadowSplat.dispose()
    for (const d of disposables) d.dispose()
  })

  it('builds VoidBlack_* and mat_void_black embedded parts as unlit fog-free black outside terrainMeshes and waterReflection', () => {
    const baseScene = createSampleWutongScene()
    const route = getProtoZoneRoute('sect_tung_son_thieu_lam')!
    const excluded: THREE.Object3D[] = []
    const terrainMeshes: THREE.Mesh[] = []
    const landGroup = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const externalAlbedo = new THREE.DataTexture(new Uint8Array([90, 140, 70, 255]), 1, 1, THREE.RGBAFormat)
    disposables.push(externalAlbedo)

    for (const spec of [
      { meshName: 'VoidBlack_South', matName: 'mat_void_black' },
      { meshName: 'VoidBlack_Custom', matName: 'FallbackMat' },
      { meshName: 'PlainTile', matName: 'mat_void_black.001' },
    ]) {
      const geo = new THREE.PlaneGeometry(4, 4)
      const srcMat = new THREE.MeshStandardMaterial({ name: spec.matName })
      const fakeReflection = {
        renderTarget: { texture: null },
        registerWaterMaterial: () => undefined,
        registerWaterMesh: () => undefined,
        addExcludedObject: (obj: THREE.Object3D | null | undefined) => {
          if (obj) excluded.push(obj)
        },
        setEnabled: () => undefined,
        update: () => undefined,
        dispose: () => undefined,
      } as unknown as Ws3dWaterReflectionController
      buildEmbeddedLandscapePart({
        part: {
          meshName: spec.meshName,
          slotIndex: 0,
          geometry: geo,
          baseMaterial: srcMat,
          localMatrix: new THREE.Matrix4(),
          embeddedTextures: [],
        },
        landGroup,
        scene: baseScene,
        theme: route.biomeTheme,
        externalAlbedo,
        terrainMaps: {
          splatTex: null, dirtTex: null, pebbleTex: null, groundRepeatM: 7,
          smoothGround: false, worldOriginX: -58, worldOriginZ: -48,
          waterReflection: fakeReflection,
        },
        worldW: 116,
        worldD: 96,
        sharedUniforms: createWs3dShaderUniforms(),
        terrainMeshes,
        waterHandles: [],
        waterAreas: [],
        disposables,
      })
    }

    expect(terrainMeshes).toHaveLength(0)
    expect(landGroup.children).toHaveLength(3)
    expect(excluded).toHaveLength(3)
    for (const child of landGroup.children) {
      const mesh = child as THREE.Mesh
      const mat = mesh.material as THREE.MeshBasicMaterial
      expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
      expect(mat.color.getHex()).toBe(0x000000)
      expect(mat.fog).toBe(false)
      expect(mat.toneMapped).toBe(false)
      expect(mesh.castShadow).toBe(false)
      expect(mesh.receiveShadow).toBe(false)
      expect(mesh.userData.ws3dHideInReflection).toBe(true)
    }
    for (const d of disposables) d.dispose()
  })

  it('pools nearest dynamic PointLights with alwaysLit campfires, fades bootprints & spring cover during thaw, feathers clouds, and aligns fxBillboards', async () => {
    const disposables: { dispose: () => void }[] = []
    const root = new THREE.Group()
    const dn = new Ws3dDayNightController()
    const noonState = dn.update(0, 0.1, 'noon')
    const nightState = dn.update(0, 0.1, 'night')

    // 1. Ws3dDynamicLightPool: alwaysLit stays active at noon; nearest emitter wins slots when maxLights=1.
    const pool = new Ws3dDynamicLightPool(
      root,
      [
        { id: 'Camp_W', pos: [-20, 1, 0], color: '#ff9248', intensity: 6.0, distance: 16, alwaysLit: true, dayIntensityScale: 0.4, withHalo: false },
        { id: 'Camp_E', pos: [20, 1, 0], color: '#ff9248', intensity: 6.0, distance: 16, alwaysLit: true, dayIntensityScale: 0.4, withHalo: false },
        { id: 'Lantern_N', pos: [0, 2, -18], color: '#ffbc62', intensity: 5.0, distance: 14, withHalo: true },
      ],
      disposables,
    )
    pool.update(-18, 0, 1.0, noonState, 1)
    const light0 = root.getObjectByName('WS3D_DynamicPoolLight_0') as THREE.PointLight
    const lanternHalo = root.getObjectByName('WS3D_NightLanternHalo') as THREE.Sprite
    expect(light0.position.x).toBeCloseTo(-20, 3)
    expect(light0.intensity).toBeGreaterThan(1.5)
    expect(lanternHalo.visible).toBe(false)

    // Move near night lantern at night -> lantern enters active slot 0 and halo turns visible.
    pool.update(0, -16, 2.0, nightState, 1)
    expect(light0.position.z).toBeCloseTo(-18, 3)
    expect(lanternHalo.visible).toBe(true)

    // 2. computeSnowAwareSeasonWeights holds winter dominance while deep snow lingers.
    const heldWeights = computeSnowAwareSeasonWeights('spring', 0.72)
    expect(heldWeights[3]).toBeGreaterThan(0.9)
    expect(heldWeights[0]).toBeLessThan(0.1)
    const clearedWeights = computeSnowAwareSeasonWeights('spring', 0.0)
    expect(clearedWeights[0]).toBe(1)
    expect(clearedWeights[3]).toBe(0)

    // 3. 4-hearth melt bounds & smooth bootprint visibility decay across [0.16..0.42].
    const u = createWs3dShaderUniforms()
    u.uHearthPositions.value[2]!.set(-15, 0, 15, 4.0)
    expect(isInsideHearthMelt(-14, 15, u)).toBe(true)
    expect(isInsideHearthMelt(14, 15, u)).toBe(false)
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse(createSampleHeightfieldData()))
    const fpCtrl = new Ws3dSnowFootprintsController({ root, scene: createSampleWutongScene(), heightfield: hf, getGroundHeight: () => 0, sharedUniforms: u, disposables })
    fpCtrl.pushStep(0, 0, 1, 0, 0, 'winter', 0.85)
    fpCtrl.pushStep(0.8, 0, 1, 0, 0, 'winter', 0.85)
    expect(fpCtrl.getDiagnostics().visible).toBe(true)
    fpCtrl.syncSeasonState('spring', 0.25)
    expect(fpCtrl.getDiagnostics().visible).toBe(true)
    fpCtrl.syncSeasonState('spring', 0.10)
    expect(fpCtrl.getDiagnostics().visible).toBe(false)

    // 4. Mountain clouds apply UV edge feathering shader while keeping MeshBasicMaterial transparent + depthWrite=false.
    const cloudTex = new THREE.DataTexture(new Uint8Array([240, 244, 248, 220]), 1, 1, THREE.RGBAFormat)
    const cloudCache = { loadTexture: async () => cloudTex } as unknown as Ws3dAssetCache
    const clouds = await loadMountainCloudBanks({
      root,
      assetCache: cloudCache,
      layers: [{ centerX: 0, centerY: 4, centerZ: -25, widthM: 36, heightM: 5, tiltXRad: -0.3, opacity: 0.82, driftSpeedMPerSec: 0.4, bobAmplitudeM: 0.2, phaseRad: 0 }],
      disposables,
    })
    const cloudMat = clouds!.layers[0]!.material as THREE.MeshBasicMaterial
    expect(cloudMat.customProgramCacheKey()).toBe('ws3d_mountain_cloud_feather_v1')
    const mockCloudSh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>' }
    cloudMat.onBeforeCompile(mockCloudSh as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockCloudSh.fragmentShader).toContain('cloudFeatherY')

    // 5. Atmosphere fxBillboards honor NormalBlending for -flame, camera yaw rotation, staggered frame offsets, and nightOnly toggle.
    const fxTex = new THREE.DataTexture(new Uint8Array([255, 180, 80, 255]), 1, 1, THREE.RGBAFormat)
    const fxCache = {
      loadFxManifest: async () => ({
        schemaVersion: '1.0.0-hd2d-fx',
        mitAttribution: 'patch-gg/pixelfx (MIT)',
        count: 1,
        effects: [{ id: 'fire/campfire-flame', name: 'Flame', category: 'fire', sheet: 'campfire-flame.webp', frameWidth: 96, frameHeight: 112, frameCount: 32, cols: 8, rows: 4, imageWidth: 768, imageHeight: 448, fps: 12, loop: true, pivot: [48, 106], bytes: 1000 }],
      }),
      loadFxTexture: async () => fxTex,
      loadTexture: async () => fxTex,
      disposeAll: () => undefined,
    } as unknown as Ws3dAssetCache
    const atmo = new Ws3dAtmosphereController(fxCache, 'clear', { minX: -20, maxX: 20, minZ: -20, maxZ: 20 })
    await atmo.spawnFxBillboard('fire/campfire-flame', 4, 0, 5, 1.0, { blending: 'normal', phaseOffset: 1.5, nightOnly: true })
    await atmo.spawnFxBillboard('fire/campfire-flame', -4, 0, 5, 1.0, { blending: 'normal', phaseOffset: 0.2, nightOnly: false })
    atmo.update(0.05, 1.0, new THREE.Vector3(0, 0, 0), 'clear', noonState, 0.3, 0, { camYawRad: 0.45 })
    const bMeshes = atmo.root.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && (c.material as THREE.MeshBasicMaterial).map !== null && (c.material as THREE.MeshBasicMaterial).map !== undefined && c.geometry instanceof THREE.PlaneGeometry)
    const nightMesh = bMeshes.find((m) => m.position.x > 1)
    const dayMesh = bMeshes.find((m) => m.position.x < -1)
    expect(nightMesh?.visible).toBe(false)
    expect(dayMesh?.visible).toBe(true)
    expect((dayMesh?.material as THREE.MeshBasicMaterial).blending).toBe(THREE.NormalBlending)
    expect(dayMesh?.rotation.y).toBeCloseTo(0.45, 3)

    atmo.dispose()
    fxTex.dispose()
    cloudTex.dispose()
    for (const d of disposables) d.dispose()
  })
})
