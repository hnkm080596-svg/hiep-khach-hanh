// Unit tests for Wutong Village prototype heightfield, schema, coordinate mapper, occluder filter, and zone routing.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { WORLD_25D_GROUND_Y_RATIO } from '@/core/foundation/spatial25d'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import { DEFAULT_PRODUCTION_ZONE_ENTRIES } from '@/data/world/giaHungTownCatalog'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDayNightController } from './ws3dDayNight'
import { resolveGroundClickRay } from './ws3dHostInput'
import {
  resolveWalkableClickTarget,
  resolveWalkableMoveDirection,
  Ws3dHeightfield,
  ws3dHeightfieldSchema,
  type Ws3dHeightfieldData,
} from './ws3dHeightfield'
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
import { createWs3dShaderUniforms } from './ws3dShaders'
import { buildWs3dZone } from './ws3dZoneBuilder'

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
    expect(foliage.depthMaterial).not.toBeNull()

    for (const d of disposables) d.dispose()
    baseMat.dispose()
    geo.dispose()
    tex.dispose()
  })

  it('falls back to v2 starter zone when proto_wutong assets are unavailable', async () => {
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
        if (url.endsWith('proto_wutong/wutong_scene.json')) {
          return new Response(JSON.stringify(sampleScene), { status: 200 })
        }
        if (url.endsWith('proto_wutong/heightfield.json')) {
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
    expect(handle.getGroundHeight(-2, 0)).toBeCloseTo(1.5, 4)
    handle.dispose()
    assetCache.disposeAll()
  })

  it('maps all 11 canonical production zones in PROTO_ZONE_CATALOG with unique routes and namespaces', () => {
    expect(DEFAULT_PRODUCTION_ZONE_ENTRIES.length).toBe(11)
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
    expect(Object.keys(PROTO_ZONE_CATALOG).length).toBe(11)
    expect(slugs.size).toBe(11)
    expect(dirs.size).toBe(11)
    expect(namespaces.size).toBe(11)
  })

  it('boots non-starter proto zone via shared asset pool, adds fallback glow, evicts zone textures, and falls back on 404', async () => {
    const giaHungEntry = DEFAULT_PRODUCTION_ZONE_ENTRIES.find((e) => e.id === 'town_gia_hung')!
    expect(giaHungEntry).toBeDefined()

    // 1. Missing proto_zones/gia_hung/scene.json cleanly falls back to v2 elevation field.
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

    // 2. Present proto_zones/gia_hung/scene.json loads landscape from sceneDir & shared textures from proto_wutong.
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
        if (url.endsWith('proto_zones/gia_hung/scene.json')) {
          return new Response(JSON.stringify(giaHungScene), { status: 200 })
        }
        if (url.endsWith('proto_zones/gia_hung/heightfield.json')) {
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
    expect(requestedUrls.some((u) => u.endsWith('proto_zones/gia_hung/landscape.glb'))).toBe(true)
    expect(requestedUrls.some((u) => u.endsWith('proto_wutong/meshes/sm_wutong_house_01.glb'))).toBe(true)
    expect(assetCache.getLoadedKeys().some((k) => k.startsWith('ws3d:zone:town_gia_hung:'))).toBe(true)

    handle.dispose()
    expect(assetCache.getLoadedKeys().filter((k) => k.startsWith('ws3d:zone:town_gia_hung:'))).toEqual([])
    assetCache.disposeAll()
  })
})
