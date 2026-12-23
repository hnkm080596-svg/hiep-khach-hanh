// Unit tests for WS 3D v2 multi-tier schemas, elevation/stairs/bridges/streams, Skin Slots, shaders, water, and kit loader.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { computeGroundDistanceMeters } from '@/core/foundation/spatial25d'
import { DetourWaypointCache } from '@/core/world-combat/spatial/WorldPathDetour'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import { Ws3dDayNightController, attachWarmLanternPool } from './ws3dDayNight'
import { Ws3dDynamicLightPool } from './ws3dDynamicLightPool'
import { Ws3dElevationField } from './ws3dElevation'
import { Ws3dGroundWakeField } from './ws3dGroundWakeField'
import { isCompactShadowZone, updateTelephotoCamera, WS3D_CAMERA_FOV_DEG } from './ws3dHostInput'
import { stepHostGroundWakeAndPush } from './ws3dHostPrewarm'
import { Ws3dHoverHighlightController, registerHoverHighlightTarget } from './ws3dHoverHighlight'
import { WS3D_QUALITY_SPECS } from './ws3dLivingWorldTypes'
import { stepWs3dOccluderGroups, type Ws3dOccluderGroup } from './ws3dOcclusion'
import { buildEmbeddedLandscapePart } from './ws3dOriginalZoneHelpers'
import { buildProtoStaticActors } from './ws3dProtoActors'
import { PROTO_ZONE_CATALOG } from './ws3dProtoCatalog'
import {
  createProtoGltfLoader, loadProtoMeshBank, type ProtoMeshPart,
} from './ws3dProtoMeshBank'
import { ws3dWutongSceneSchema } from './ws3dProtoSchema'
import { Ws3dKitLoader } from './ws3dSceneLoader'
import { resolveWs3dHeartAndLangBaState } from './ws3dHeartMethodAuraSpecs'
import { Ws3dVfxLayer } from './ws3dVfxLayer'
import { Ws3dWalkableSurfaceIndex } from './ws3dWalkableSurface'
import { createPlanarWaterReflection } from './ws3dWaterReflection'
import {
  coreToWorldXZ,
  hd2dFxManifestSchema,
  hd2dSpritePackSchema,
  worldXZToCore,
  WS3D_PX_PER_METER_X,
  WS3D_PX_PER_METER_Z,
  ws3dSceneManifestSchema,
  type Ws3dSceneManifest,
} from './ws3dSchema'
import {
  applyWsArchShader,
  applyWsTerrainShader,
  createWs3dShaderUniforms,
  updateWs3dShaderUniforms,
} from './ws3dShaders'
import { createBiomeWaterMaterial, updateWaterUniforms } from './ws3dWater'
import { resolveTelegraphRadiusM, vfxPxToWorldMeters, WS3D_VFX_CANONICAL_PX_PER_METER } from './ws3dVfxScalePolicy'

const SAMPLE_SCENE3D_V2: Ws3dSceneManifest = {
  schemaVersion: '2.0.0-ws3d-scene',
  zoneId: 'zone_starter_courtyard',
  slug: 'thanh_phong_thon',
  kitId: 'ws_modular',
  skinTheme: 'jiangnan_starter',
  worldWidthM: 84,
  worldDepthM: 64,
  biome: {
    climate: 'temperate',
    weatherDefault: 'clear',
    windStrength: 0.45,
    windAngleRad: 0.28,
    dayNightBias: 'balanced',
    skyTintDay: '#cfe4f2',
    skyTintDusk: '#d9825b',
    skyTintNight: '#162138',
    waterKind: 'stream',
    waterTintShallow: '#88e2d7',
    waterTintDeep: '#0a4e6b',
    wildlife: [{ kind: 'butterfly', count: 2 }],
  },
  groundRepeatM: 5.5,
  waterSurfaceY: -0.25,
  elevationRegions: [
    { id: 'upper_terrace', minX: 26, maxX: 58, minZ: 13, maxZ: 26, elevationM: 1.8, surface: 'flagstone', walkable: true },
    { id: 'north_hill', minX: 0, maxX: 84, minZ: 0, maxZ: 14, elevationM: 3.6, surface: 'grass', walkable: false },
  ],
  surfacePatches: [
    { id: 'plaza', minX: 24, maxX: 60, minZ: 26, maxZ: 44, surface: 'flagstone' },
    { id: 'south_road', minX: 38, maxX: 46, minZ: 44, maxZ: 62, surface: 'dirt' },
  ],
  stairs: [
    { id: 'stair_west', wx: 34, wz: 26, widthM: 3.4, lengthM: 3.6, fromY: 0, toY: 1.8, ascentDir: 'north' },
  ],
  streams: [
    { id: 'main_brook', points: [[2, 46, 2.8], [42, 47, 3.0], [82, 48, 2.8]], bedDepthM: 1.15 },
  ],
  bridges: [
    {
      id: 'bridge_south_stone', model: 'bridge_stone_arch.glb', wx: 42, wy: 0, wz: 47,
      rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, spanWidthM: 3.6, spanLengthM: 6.4, archHeightM: 0.22,
    },
  ],
  buildings: [
    {
      id: 'hall_north', model: 'hall_martial_2f.glb', wx: 42, wy: 0, wz: 18,
      rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, occluderGroupId: 'OCCLUDER_hall_north',
      emitsGlow: { color: '#ffb252', intensity: 6.2, radiusM: 13.5, offsetY: 2.2 },
    },
  ],
  walls: [{ id: 'wall_0', model: 'courtyard_wall.glb', wx: 28, wy: 0, wz: 28, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }],
  props: [{ id: 'cart_0', model: 'wooden_cart.glb', wx: 30, wy: 0, wz: 38, rotY: 0.3, scaleX: 1, scaleY: 1, scaleZ: 1 }],
  fences: [{ id: 'fence_0', model: 'fence_wood.glb', wx: 34, wy: 0, wz: 43, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }],
  lanterns: [{ id: 'lamp_0', model: 'village_lamp_post.glb', wx: 32, wy: 0, wz: 25, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }],
  foliage2d: [
    { id: 'bamboo_0', sprite: 'tree_bamboo_a.png', wx: 16, wy: 0, wz: 10, widthM: 4.2, heightM: 5.4, sway: 0.06, castShadow: true },
  ],
}

describe('game/ws3d: v2 multi-tier schema, elevation field, Skin Slots, shaders, water, and kit loader', () => {
  it('projects core 2.5D coordinates using 46 px/m and 28.52 px/m ground ratio', () => {
    expect(WS3D_PX_PER_METER_X).toBe(46)
    expect(WS3D_PX_PER_METER_Z).toBeCloseTo(28.52, 5)
    const world = coreToWorldXZ(920, 570.4)
    expect(world.wx).toBeCloseTo(20, 5)
    expect(world.wz).toBeCloseTo(20, 5)
    const core = worldXZToCore(world.wx, world.wz)
    expect(core.x).toBeCloseTo(920, 5)
    expect(core.y).toBeCloseTo(570.4, 5)
  })

  it('validates v2 scene3d, fx, and sprite pack manifests while rejecting unsafe paths and forbidden poses', () => {
    expect(ws3dSceneManifestSchema.safeParse(SAMPLE_SCENE3D_V2).success).toBe(true)
    expect(ws3dSceneManifestSchema.safeParse({ ...SAMPLE_SCENE3D_V2, skinTheme: '../evil' }).success).toBe(false)
    expect(
      ws3dSceneManifestSchema.safeParse({ ...SAMPLE_SCENE3D_V2, bridges: [{ id: 'b', model: '/abs/bridge.glb', wx: 0, wz: 0 }] }).success,
    ).toBe(false)

    expect(
      hd2dFxManifestSchema.safeParse({
        schemaVersion: '1.0.0-hd2d-fx', mitAttribution: 'patch-gg/pixelfx (MIT)', count: 1,
        effects: [{
          id: 'critters/bird', name: 'Bird', category: 'critters', sheet: 'bird.webp',
          frameWidth: 112, frameHeight: 80, frameCount: 29, cols: 5, rows: 6,
          imageWidth: 560, imageHeight: 480, fps: 12, loop: true, pivot: [56, 40], bytes: 7628, mitAttribution: 'MIT',
        }],
      }).success,
    ).toBe(true)

    const baseSprite = {
      schemaVersion: '1.0.0-wuxia-sprite' as const, packId: 'vo_mon_nam_ba026', displayName: 'Vo Mon Nam', characterCode: 'ba026',
      cellSize: 80, displayScale: 1.0, filterMode: 'NEAREST' as const, worldHeightM: 2.5,
      footPivot: { x: 0.5, y: 0.9 }, defaultAction: 'idle', defaultDirection: 'south-east' as const,
      actions: {
        idle: { fps: 8, loop: true, frameCount: 8, directions: { south: { composite: 'sheets/idle_south_composite.webp' } } },
        rest: { fps: 6, loop: true, frameCount: 6, directions: { south: { composite: 'sheets/rest_south_composite.webp' } } },
      },
    }
    expect(hd2dSpritePackSchema.safeParse(baseSprite).success).toBe(true)
    expect(
      hd2dSpritePackSchema.safeParse({
        ...baseSprite, actions: { ...baseSprite.actions, [WUXIA_FORBIDDEN_POSES[0]]: baseSprite.actions.rest },
      }).success,
    ).toBe(false)
  })

  it('computes deterministic multi-tier elevation, linear stair ramps, arched bridges, cliff cutouts, and procedural splat', () => {
    const field = new Ws3dElevationField(SAMPLE_SCENE3D_V2)
    expect(field.getGroundHeight(42, 34)).toBeCloseTo(0, 3)
    expect(field.getGroundHeight(42, 20)).toBeCloseTo(1.8, 3)
    expect(field.getGroundHeight(42, 6)).toBeCloseTo(3.6, 3)

    // Linear stair climb from south foot (z=27.8 -> 0.0m) through center (z=26.0 -> 0.9m) to top (z=24.2 -> 1.8m).
    expect(field.getGroundHeight(34, 27.79)).toBeCloseTo(0, 1)
    expect(field.getGroundHeight(34, 26.0)).toBeCloseTo(0.9, 2)
    expect(field.getGroundHeight(34, 24.21)).toBeCloseTo(1.8, 1)

    // Arched bridge deck over brook at (42, 47) rises to +0.22m at center while dry-query returns true.
    expect(field.getGroundHeight(42, 47)).toBeCloseTo(0.22, 2)
    expect(field.isDryAt(42, 47)).toBe(true)
    expect(field.isDryAt(20, 46.5)).toBe(false)
    expect(field.getTerrainVertexHeight(20, 46.5)).toBeLessThan(-0.6)
    expect(field.hasWater()).toBe(true)

    // Surfaces & cliff edge stair cutout verification.
    expect(field.sampleSurface(42, 34)).toBe('flagstone')
    expect(field.sampleSurface(42, 55)).toBe('dirt')
    expect(field.sampleSurface(20, 46.5)).toBe('pebble')
    const cliffs = field.computeCliffSegments()
    expect(cliffs.length).toBeGreaterThanOrEqual(4)
    const southTerraceWalls = cliffs.filter((c) => Math.abs(c.z0 - 26) < 0.05 && c.normalZ > 0.5)
    expect(southTerraceWalls.length).toBe(2)

    const splat = field.buildProceduralSplatTexture(64, 48)
    expect(splat.image.width).toBe(64)
    splat.dispose()
  })

  it('caches Skin Slot textures cleanly and disposes targeted zone textures', async () => {
    const fakeImg = { naturalWidth: 64, naturalHeight: 64 } as HTMLImageElement
    const cache = new Ws3dAssetCache({ baseUrl: '/', loadImageFn: async () => fakeImg })

    await cache.loadSkinTexture('jiangnan_starter', 'ground_grass.png', { repeat: true })
    await cache.loadTexture(Ws3dAssetCache.zoneAssetKey('thanh_phong_thon', 'extra'), 'assets/ws3d/extra.png')
    await cache.loadTexture(
      Ws3dAssetCache.spriteSheetKey('vo_mon_nam_ba026', 'idle', 'south'),
      'assets/hd2d/sprites/vo_mon_nam_ba026/sheets/idle_south_composite.webp',
    )
    await cache.loadWildlifeTexture('bird', 'bird.webp')

    expect(cache.getLoadedKeys()).toHaveLength(4)
    expect(cache.disposeZoneTextures('thanh_phong_thon')).toBe(1)
    expect(cache.getTexture(Ws3dAssetCache.skinSlotKey('jiangnan_starter', 'ground_grass.png'))).not.toBeNull()
    cache.disposeAll()
    expect(cache.getLoadedKeys()).toHaveLength(0)

    let fxAttempts = 0
    const retryCache = new Ws3dAssetCache({
      baseUrl: '/',
      loadImageFn: async () => {
        fxAttempts += 1
        if (fxAttempts === 1) throw new Error('temporary network drop')
        return fakeImg
      },
    })
    const firstTry = await retryCache.loadTexture('pixelfx:retry', 'assets/hd2d/fx/basic_cam_wave.webp', {
      cacheFallback: false,
    })
    expect(firstTry instanceof THREE.DataTexture).toBe(true)
    expect(retryCache.getTexture('pixelfx:retry')).toBeNull()
    const secondTry = await retryCache.loadTexture('pixelfx:retry', 'assets/hd2d/fx/basic_cam_wave.webp', {
      cacheFallback: false,
    })
    expect(secondTry instanceof THREE.DataTexture).toBe(false)
    expect(retryCache.getTexture('pixelfx:retry')).toBe(secondTry)
    retryCache.disposeAll()
  })

  it('drives WS day/night lighting, shaders, and organic water uniforms cleanly', () => {
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x000000)
    const sunLight = new THREE.DirectionalLight(0xffffff, 1)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x222222, 1)
    const lantern = new THREE.PointLight(0xffaa55, 1, 14)
    const emissiveMat = new THREE.MeshStandardMaterial({ emissive: new THREE.Color(0xffaa55) })

    const controller = new Ws3dDayNightController({ scene, sunLight, hemiLight, cycleSeconds: 120 })
    controller.registerGlowTarget({ light: lantern, emissiveMat, baseIntensity: 6.4 })

    const noonState = controller.update(0, 0.1, 'noon')
    expect(noonState.phase).toBe('noon')
    expect(noonState.fogStartM).toBe(62)
    expect(noonState.fogMaxOpacity).toBeCloseTo(0.2, 2)
    const noonLantern = lantern.intensity

    const nightState = controller.update(0, 0.1, 'night')
    expect(nightState.phase).toBe('night')
    expect(nightState.sunIntensity).toBeLessThan(0.75)
    expect(hemiLight.intensity).toBeLessThan(0.5)
    expect(lantern.intensity).toBeGreaterThan(noonLantern * 5)

    const uniforms = createWs3dShaderUniforms(0.6, 0.25)
    updateWs3dShaderUniforms(uniforms, 1.5, 2.5, nightState, 'rain', 0.6, 0.25)
    expect(uniforms.uWetness.value).toBeGreaterThan(0.2)
    expect(uniforms.uNightGlow.value).toBeGreaterThan(1.5)

    const archMat = new THREE.MeshStandardMaterial({ roughness: 0.9 })
    applyWsArchShader(archMat, uniforms, { value: 1.0 }, { foliageSway: 0.05, hasEmissiveMap: true })
    expect(archMat.customProgramCacheKey()).toContain('ws3d_arch_v2_f1')

    const terrainMat = new THREE.MeshStandardMaterial({ roughness: 0.92 })
    applyWsTerrainShader(
      terrainMat,
      { splatTex: null, dirtTex: null, flagstoneTex: null, pebbleTex: null, worldW: 84, worldD: 64, groundRepeatM: 5.5 },
      uniforms,
    )
    expect(terrainMat.customProgramCacheKey()).toContain('ws3d_terrain_v3')

    const water = createBiomeWaterMaterial('stream', '#88e2d7', '#0a4e6b')
    expect((water.material.uniforms.uShallowColor!.value as THREE.Color).getHex()).toBe(0x88e2d7)
    expect((water.material.uniforms.uDeepColor!.value as THREE.Color).getHex()).toBe(0x0a4e6b)
    updateWaterUniforms([water], 2.5, nightState, 0.75)
    expect(water.material.uniforms.uWetness!.value as number).toBeCloseTo(0.75, 2)

    water.dispose(); archMat.dispose(); terrainMat.dispose(); emissiveMat.dispose()
  })

  it('grounds elevated terrace kit buildings, steps Bayer occluders, and tracks camera groundY', async () => {
    const assetCache = new Ws3dAssetCache({
      baseUrl: '/',
      fetchFn: async () => new Response('', { status: 404 }),
      loadImageFn: async () => ({ naturalWidth: 16, naturalHeight: 16 } as HTMLImageElement),
    })
    const dayNight = new Ws3dDayNightController()
    const uniforms = createWs3dShaderUniforms(0.45, 0.25)
    const field = new Ws3dElevationField(SAMPLE_SCENE3D_V2)
    const loader = new Ws3dKitLoader(assetCache)

    const built = await loader.buildScene(SAMPLE_SCENE3D_V2, field, uniforms, dayNight)
    built.root.updateMatrixWorld(true)

    expect(built.placedCount).toBe(6)
    expect(built.occluderGroups).toHaveLength(1)
    const hallNode = built.root.getObjectByName('hall_north')
    expect(hallNode?.position.y).toBeCloseTo(1.8, 2)

    const raycaster = new THREE.Raycaster()
    const minAlpha = stepWs3dOccluderGroups(
      built.occluderGroups, built.occluderMeshes, raycaster,
      new THREE.Vector3(), new THREE.Vector3(),
      new THREE.Vector3(42, 12, 46), new THREE.Vector3(42, 1.8, 12), 0.5,
    )
    expect(minAlpha).toBeLessThan(0.5)
    expect(built.occluderGroups[0]!.bayerUniform?.value).toBeLessThan(0.5)

    expect(WS3D_CAMERA_FOV_DEG).toBeCloseTo(23.09, 2)
    const cam = new THREE.PerspectiveCamera(WS3D_CAMERA_FOV_DEG, 16 / 9, 0.5, 160)
    updateTelephotoCamera(cam, 1932, 970, null, 0)
    const baseCamY = cam.position.y
    updateTelephotoCamera(cam, 1932, 970, null, 1.8)
    expect(cam.position.y).toBeCloseTo(baseCamY + 1.8, 3)

    built.dispose()
    assetCache.disposeAll()
  })

  it('keeps STARTER_ZONE_DEF.pxPerMeter calibrated and enforces zone-invariant 46 px = 1.0m VFX/telegraph conversion', () => {
    expect(STARTER_ZONE_DEF.pxPerMeter).toBeCloseTo(46, 2)
    expect(computeGroundDistanceMeters({ x: 0, y: 0 }, { x: 46 * 2.08, y: 0 }, STARTER_ZONE_DEF.pxPerMeter)).toBeCloseTo(2.08, 3)
    expect(computeGroundDistanceMeters({ x: 0, y: 0 }, { x: 29.099 * 2.08, y: 0 }, 29.099)).toBeCloseTo(2.08, 3)
    expect(WS3D_VFX_CANONICAL_PX_PER_METER).toBe(46)
    expect(vfxPxToWorldMeters(46)).toBeCloseTo(1.0, 5)
    expect(vfxPxToWorldMeters(92)).toBeCloseTo(2.0, 5)
    expect(resolveTelegraphRadiusM(96)).toBeCloseTo(96 / 46, 5)
  })

  it('appends ?v= cache-buster to ws3d and hd2d file URLs when assetRev is set on Ws3dAssetCache and Ws3dRig2dAssetStore', () => {
    const revAssets = new Ws3dAssetCache({ baseUrl: '/', assetRev: '20261206' })
    const revActors = new Ws3dRig2dAssetStore({ baseUrl: '/', assetRev: '20261206' })
    for (const cache of [revAssets, revActors]) {
      expect(cache.resolveUrl('assets/ws3d/original_zones/du_tien_dao/scene.json')).toBe(
        '/assets/ws3d/original_zones/du_tien_dao/scene.json?v=20261206',
      )
      expect(cache.resolveUrl('/assets/ws3d/rig2d/manifest.json')).toBe(
        '/assets/ws3d/rig2d/manifest.json?v=20261206',
      )
      expect(cache.resolveUrl('assets/hd2d/fx/fx-manifest.json')).toBe(
        '/assets/hd2d/fx/fx-manifest.json?v=20261206',
      )
      expect(cache.resolveUrl('assets/hd2d/fx/basic_cam_wave.webp')).toBe(
        '/assets/hd2d/fx/basic_cam_wave.webp?v=20261206',
      )
      expect(cache.resolveUrl('assets/ws3d/original_kits/core_song_ming/meshes/')).toBe(
        '/assets/ws3d/original_kits/core_song_ming/meshes/',
      )
      expect(cache.resolveUrl('assets/sprites/foo.json')).toBe('/assets/sprites/foo.json?v=20261206')
      expect(cache.resolveUrl('assets/ws3d/original_zones/du_tien_dao/scene.json?existing=1')).toBe(
        '/assets/ws3d/original_zones/du_tien_dao/scene.json?existing=1',
      )
    }

    const defaultAssets = new Ws3dAssetCache({ baseUrl: '/' })
    const defaultActors = new Ws3dRig2dAssetStore({ baseUrl: '/' })
    const emptyAssets = new Ws3dAssetCache({ baseUrl: '/', assetRev: '   ' })
    const emptyActors = new Ws3dRig2dAssetStore({ baseUrl: '/', assetRev: '' })
    for (const cache of [defaultAssets, defaultActors, emptyAssets, emptyActors]) {
      expect(cache.resolveUrl('assets/ws3d/original_zones/du_tien_dao/scene.json')).toBe(
        '/assets/ws3d/original_zones/du_tien_dao/scene.json',
      )
      expect(cache.resolveUrl('assets/ws3d/original_kits/core_song_ming/meshes/')).toBe(
        '/assets/ws3d/original_kits/core_song_ming/meshes/',
      )
      expect(cache.resolveUrl('assets/sprites/foo.json')).toBe('/assets/sprites/foo.json')
    }

    revAssets.disposeAll()
    revActors.disposeAll()
    defaultAssets.disposeAll()
    defaultActors.disposeAll()
    emptyAssets.disposeAll()
    emptyActors.disposeAll()
  })

  it('prevents PointLight-reflection thrash, shares building materials until fading, sets medium default, and strides reflection', () => {
    // 1. Default quality profile is Ultra-Light 'medium' while 'high' stays intact.
    expect(WS3D_QUALITY_SPECS.medium).toMatchObject({
      dprCap: 1.0,
      shadowsEnabled: true,
      shadowMapSize: 1024,
      postProcessEnabled: false,
      bloomEnabled: false,
      dofEnabled: false,
    })
    expect(isCompactShadowZone({ worldWidthM: 111, worldDepthM: 121 })).toBe(true)
    expect(isCompactShadowZone({ worldWidthM: 210, worldDepthM: 121 })).toBe(false)

    // 2. VFX PointLights stay visible = true across planar reflection pre-passes and idle pools freeze matrices.
    const scene = new THREE.Scene()
    const vfx = new Ws3dVfxLayer(null)
    scene.add(vfx.root)
    expect(vfx.root.userData.ws3dHideInReflection).not.toBe(true)
    const vfxLights: THREE.PointLight[] = []
    vfx.root.traverse((o) => {
      if (o instanceof THREE.PointLight) vfxLights.push(o)
    })
    expect(vfxLights).toHaveLength(4)
    expect(vfxLights.every((l) => l.visible)).toBe(true)

    const pools = (vfx as unknown as { pools: { root: THREE.Group; visualRoot: THREE.Group } }).pools
    expect(pools.visualRoot.userData.ws3dHideInReflection).toBe(true)
    expect(pools.visualRoot.matrixWorldAutoUpdate).toBe(false)
    expect(pools.visualRoot.children.every((c) => !c.matrixAutoUpdate && !c.matrixWorldAutoUpdate)).toBe(true)
    const visualSubRoots = vfx.root.children.filter((c) => c !== pools.root)
    expect(visualSubRoots.length).toBeGreaterThanOrEqual(12)
    expect(visualSubRoots.every((r) => !r.matrixWorldAutoUpdate)).toBe(true)
    vfx.update(0.016, 0, 0, 0)
    expect(visualSubRoots.every((r) => !r.matrixWorldAutoUpdate)).toBe(true)
    vfx.playHeroDisintegrate()
    vfx.update(0.016, 0, 0, 0)
    const travelRoot = vfx.root.getObjectByName('WS3D_TravelRespawnVfx')
    expect(travelRoot?.matrixWorldAutoUpdate).toBe(true)
    expect(visualSubRoots.filter((r) => r !== travelRoot).every((r) => !r.matrixWorldAutoUpdate)).toBe(true)

    // Planar water reflection skips Light toggling and respects stride = 2 (30Hz on medium).
    const refl = createPlanarWaterReflection(0)
    const cam = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 160)
    cam.position.set(0, 12, 24); cam.lookAt(0, 0, 0)
    let renderCalls = 0
    const mockGl = {
      getDrawingBufferSize: (t: THREE.Vector2) => t.set(1280, 720),
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      getViewport: (v: THREE.Vector4) => v.set(0, 0, 1280, 720),
      setViewport: () => {},
      clear: () => {},
      render: () => { renderCalls += 1 },
      shadowMap: { autoUpdate: false, needsUpdate: false },
      xr: { enabled: false },
    } as unknown as THREE.WebGLRenderer
    const wMat = new THREE.ShaderMaterial({ uniforms: { uReflectionMap: { value: null }, uHasReflection: { value: 0 }, uReflectMatrix: { value: new THREE.Matrix4() } } })
    refl.registerWaterMaterial(wMat)
    refl.setUpdateStride?.(2)
    refl.renderPrePasses(mockGl, scene, cam)
    refl.renderPrePasses(mockGl, scene, cam)
    refl.renderPrePasses(mockGl, scene, cam)
    expect(renderCalls).toBe(2)
    expect(wMat.uniforms.uHasReflection!.value).toBe(1)
    expect(vfxLights.every((l) => l.visible)).toBe(true)
    refl.dispose()
    wMat.dispose()
    vfx.dispose()

    // 3. Day/night lantern lights stay visible = true across noon -> dusk -> night while intensity gates light.
    const dnScene = new THREE.Scene()
    const dnRoot = new THREE.Group()
    dnScene.add(dnRoot)
    const dn = new Ws3dDayNightController({ scene: dnScene })
    const disposables: { dispose: () => void }[] = []
    attachWarmLanternPool(dnRoot, dn, disposables, [2, 2, 2])
    const dnLights = dnRoot.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
    dn.update(0, 0.1, 'noon')
    expect(dnLights.every((l) => l.visible && l.intensity === 0)).toBe(true)
    dn.update(0, 0.1, 'night')
    expect(dnLights.every((l) => l.visible && l.intensity > 0 && !l.matrixAutoUpdate && !l.matrixWorldAutoUpdate)).toBe(true)
    for (const d of disposables) d.dispose()

    // 4. Shared building materials across multiple occluder buildings until actively fading, then restored at alpha=1.
    const protoRoot = new THREE.Group()
    const occGroups: Ws3dOccluderGroup[] = []
    const occMeshes: THREE.Mesh[] = []
    const protoDisposables: { dispose: () => void }[] = []
    const boxGeo = new THREE.BoxGeometry(4, 4, 4)
    const matRoof = new THREE.MeshStandardMaterial({ name: 'mat_gh_roof', color: 0x445566 })
    const matGlow = new THREE.MeshStandardMaterial({ name: 'mat_gh_window_glow', color: 0xffcc66 })
    const parts: ProtoMeshPart[] = [
      { slotIndex: 0, meshName: 'roof', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matRoof, embeddedTextures: [] },
      { slotIndex: 1, meshName: 'mat_gh_window_glow', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matGlow, embeddedTextures: [] },
    ]
    const meshBank = new Map<string, ProtoMeshPart[]>([
      ['gh_shophouse_a', parts],
      ['gh_shophouse_b', parts],
    ])
    const protoActors = Array.from({ length: 6 }, (_, i) => ({
      id: `bldg_${i}`,
      meshSlot: i % 2 === 0 ? 'gh_shophouse_a' : 'gh_shophouse_b',
      pos: [i * 12, 0, 0] as [number, number, number],
      quat: [0, 0, 0, 1] as [number, number, number, number],
      scale: [1, 1, 1] as [number, number, number],
    }))
    buildProtoStaticActors({
      root: protoRoot,
      scene: {
        schemaVersion: '1.0.0-ws3d-wutong-proto',
        sourceMap: 'Test/ShareMat',
        originOffsetM: [0, 0, 0],
        boundsM: { minX: -20, maxX: 90, minZ: -20, maxZ: 20, minY: 0, maxY: 10 },
        landscape: { glb: 'l.glb', albedoTexture: 'a.png', heightfieldUrl: 'h.json' },
        anchors: {
          spawn: [0, 0, 0], worldScalePxPerMeter: 46,
          playableBoundsM: { minX: -10, maxX: 80, minZ: -10, maxZ: 10 },
          npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0],
        },
        waterPlanes: [],
        pointLights: [],
        meshes: {
          gh_shophouse_a: { category: 'building', glb: 'a.glb', castShadow: true },
          gh_shophouse_b: { category: 'building', glb: 'b.glb', castShadow: true },
        },
        staticActors: protoActors,
        instancedBatches: [],
      },
      meshBank,
      overrideTextures: new Map(),
      depthMatCache: new Map(),
      sharedUniforms: createWs3dShaderUniforms(0.4, 0),
      terrainMeshes: [],
      occluderMeshes: occMeshes,
      occluderGroups: occGroups,
      disposables: protoDisposables,
    })

    // 6 buildings * 2 parts = 12 meshes sharing ONLY 2 template materials initially; glow trim has castShadow=false.
    expect(occGroups).toHaveLength(6)
    const uniqueInitialMats = new Set(occMeshes.map((m) => m.material))
    expect(uniqueInitialMats.size).toBe(2)
    expect(occGroups[0]!.meshes[0]!.castShadow).toBe(true)
    expect(occGroups[0]!.meshes[1]!.castShadow).toBe(false)

    // Actively fading building 0 swaps ONLY its own materials to per-group fadeMaterial; buildings 1..5 stay shared!
    protoRoot.updateMatrixWorld(true)
    const sharedRoofMat = occGroups[0]!.meshes[0]!.material
    const ray = new THREE.Raycaster()
    stepWs3dOccluderGroups(
      occGroups, occMeshes, ray, new THREE.Vector3(), new THREE.Vector3(),
      new THREE.Vector3(0, 1, 10), new THREE.Vector3(0, 0, -10), 0.1,
    )
    expect(occGroups[0]!.meshes[0]!.material).not.toBe(sharedRoofMat)
    expect(occGroups[1]!.meshes[0]!.material).toBe(sharedRoofMat)

    // Stepping back out of occlusion fades alpha back to 1.0 and restores the shared template material.
    for (let i = 0; i < 12; i += 1) {
      stepWs3dOccluderGroups(
        occGroups, occMeshes, ray, new THREE.Vector3(), new THREE.Vector3(),
        new THREE.Vector3(100, 2, 10), new THREE.Vector3(100, 1, -10), 0.25,
      )
    }
    expect(occGroups[0]!.currentOpacity).toBe(1)
    expect(occGroups[0]!.meshes[0]!.material).toBe(sharedRoofMat)

    // 5. Transparent, vertexColors, and limestone_cliff slot materials stay isolated in shared material cache.
    const isoRoot = new THREE.Group()
    const isoDisposables: { dispose: () => void }[] = []
    const matOpaque = new THREE.MeshStandardMaterial({ name: 'shared_test', color: 0x888888 })
    const matAlpha = new THREE.MeshStandardMaterial({ name: 'shared_test', color: 0x888888, transparent: true, opacity: 0.55, depthWrite: false })
    const matVtx = new THREE.MeshStandardMaterial({ name: 'shared_test', color: 0x888888, vertexColors: true })
    const isoBank = new Map<string, ProtoMeshPart[]>([
      ['prop_opaque', [{ slotIndex: 0, meshName: 'm0', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matOpaque, embeddedTextures: [] }]],
      ['prop_alpha', [{ slotIndex: 0, meshName: 'm0', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matAlpha, embeddedTextures: [] }]],
      ['prop_vtx', [{ slotIndex: 0, meshName: 'm0', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matVtx, embeddedTextures: [] }]],
      ['limestone_cliff_a', [{ slotIndex: 0, meshName: 'm0', geometry: boxGeo, localMatrix: new THREE.Matrix4(), baseMaterial: matOpaque, embeddedTextures: [] }]],
    ])
    buildProtoStaticActors({
      root: isoRoot,
      scene: {
        schemaVersion: '1.0.0-ws3d-wutong-proto',
        sourceMap: 'Test/MatKeyIsolation',
        originOffsetM: [0, 0, 0],
        boundsM: { minX: -20, maxX: 60, minZ: -20, maxZ: 20, minY: 0, maxY: 10 },
        landscape: { glb: 'l.glb', albedoTexture: 'a.png', heightfieldUrl: 'h.json' },
        anchors: {
          spawn: [0, 0, 0], worldScalePxPerMeter: 46,
          playableBoundsM: { minX: -10, maxX: 50, minZ: -10, maxZ: 10 },
          npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0],
        },
        waterPlanes: [], pointLights: [],
        meshes: {
          prop_opaque: { category: 'prop', glb: 'p1.glb', castShadow: false },
          prop_alpha: { category: 'prop', glb: 'p2.glb', castShadow: false },
          prop_vtx: { category: 'prop', glb: 'p3.glb', castShadow: false },
          limestone_cliff_a: { category: 'prop', glb: 'c1.glb', castShadow: false },
        },
        staticActors: [
          { id: 'i0', meshSlot: 'prop_opaque', pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
          { id: 'i1', meshSlot: 'prop_alpha', pos: [5, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
          { id: 'i2', meshSlot: 'prop_vtx', pos: [10, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
          { id: 'i3', meshSlot: 'limestone_cliff_a', pos: [15, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        ],
        instancedBatches: [],
      },
      meshBank: isoBank,
      overrideTextures: new Map(),
      depthMatCache: new Map(),
      sharedUniforms: createWs3dShaderUniforms(0.4, 0),
      terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables: isoDisposables,
    })
    const isoMats = new Set<THREE.Material | THREE.Material[]>()
    isoRoot.traverse((o) => { if (o instanceof THREE.Mesh) isoMats.add(o.material) })
    expect(isoMats.size).toBe(4)
    matOpaque.dispose(); matAlpha.dispose(); matVtx.dispose()
    for (const d of isoDisposables) d.dispose()

    boxGeo.dispose(); matRoof.dispose(); matGlow.dispose()
    for (const d of protoDisposables) d.dispose()
  })

  it('syncs Bac Minh x Lang Ba fusion palace radius dynamically to player.langBaPalaceRadiusM', () => {
    const customRadius = resolveWs3dHeartAndLangBaState({
      liveAura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0.4, reactivePulseSeq: 1, stackRatio01: 0.5 },
      overrides: null,
      langBaStanceActive: true,
      langBaPalaceRadiusM: 1.65,
    })
    expect(customRadius.playerLangBaFusionActive).toBe(true)
    expect(customRadius.playerLangBaPalaceRadiusM).toBeCloseTo(1.65, 4)

    const fallbackRadius = resolveWs3dHeartAndLangBaState({
      liveAura: { scrollId: 'giang_ho_bac_minh_than_cong', tier: 5, reactiveIntensity01: 0.2, reactivePulseSeq: 0, stackRatio01: 0.2 },
      overrides: null,
      langBaStanceActive: true,
      langBaPalaceRadiusM: undefined,
    })
    expect(fallbackRadius.playerLangBaFusionActive).toBe(true)
    expect(fallbackRadius.playerLangBaPalaceRadiusM).toBeCloseTo(2.4, 4)
  })

  it('bakes O(1) walkable bridge/dock grids with zero runtime raycasts and excludes wall corner piers', () => {
    const disposables: { dispose: () => void }[] = []
    const root = new THREE.Group()
    const bridgeGeo = new THREE.BoxGeometry(5.6, 0.3, 2.8)
    const bridgeMesh = new THREE.Mesh(bridgeGeo, new THREE.MeshBasicMaterial())
    bridgeMesh.position.set(10, 1.2, 0)
    bridgeMesh.userData.ws3dMeshSlot = 'PlankCrossing_Main'
    const dockGeo = new THREE.BoxGeometry(6.9, 0.4, 2.4)
    const dockMesh = new THREE.Mesh(dockGeo, new THREE.MeshBasicMaterial())
    dockMesh.position.set(-10, 0.6, 4)
    dockMesh.userData.ws3dMeshSlot = 'cm_wooden_boat_dock'
    const pierGeo = new THREE.BoxGeometry(1.2, 3.0, 1.2)
    const cornerPier = new THREE.Mesh(pierGeo, new THREE.MeshBasicMaterial())
    cornerPier.position.set(0, 1.5, -8)
    cornerPier.userData.ws3dMeshSlot = 'gh_wall_corner_pier'
    root.add(bridgeMesh, dockMesh, cornerPier)
    disposables.push(bridgeGeo, bridgeMesh.material, dockGeo, dockMesh.material, pierGeo, cornerPier.material)

    const mockScene = ws3dWutongSceneSchema.parse({
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'du_tien_dao',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 8 },
      landscape: { glb: 'landscape.glb', albedoTexture: 'albedo.png', heightfieldUrl: 'heightfield.json' },
      anchors: {
        spawn: [0, 0, 0], worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -18, maxX: 18, minZ: -18, maxZ: 18 },
        npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0],
      },
      meshes: {
        PlankCrossing_Main: { glb: 'b.glb', category: 'bridge', isFoliage: false },
        cm_wooden_boat_dock: { glb: 'd.glb', category: 'building', isFoliage: false },
        gh_wall_corner_pier: { glb: 'p.glb', category: 'wall_fence', isFoliage: false },
      },
      staticActors: [
        { id: 'Bridge', meshSlot: 'PlankCrossing_Main', pos: [10, 1.2, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Dock', meshSlot: 'cm_wooden_boat_dock', pos: [-10, 0.6, 4], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'CornerPier', meshSlot: 'gh_wall_corner_pier', pos: [0, 1.5, -8], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [], waterPlanes: [], pointLights: [], hearthZones: [],
    })

    const raySpy = vi.spyOn(THREE.Raycaster.prototype, 'intersectObjects')
    const walkable = new Ws3dWalkableSurfaceIndex(root, mockScene, [bridgeMesh, dockMesh, cornerPier])
    const loadCalls = raySpy.mock.calls.length
    expect(loadCalls).toBeGreaterThan(0)
    raySpy.mockClear()

    // Runtime resolution executes ZERO raycaster calls while returning accurate deck heights & excluding corner piers.
    const bridgeHit = walkable.resolveSurfaceAt(10, 0, 0.9)
    const dockHit = walkable.resolveSurfaceAt(-10, 4, 0.4)
    expect(bridgeHit?.kind).toBe('bridge')
    expect(bridgeHit?.y).toBeCloseTo(1.35, 2)
    expect(bridgeHit?.ny).toBeCloseTo(1, 3)
    expect(dockHit?.kind).toBe('dock')
    expect(dockHit?.y).toBeCloseTo(0.8, 2)
    expect(walkable.findStructureAt(0, -8)).toBeNull()
    expect(raySpy).not.toHaveBeenCalled()
    raySpy.mockRestore()
    for (const d of disposables) d.dispose()
  })

  it('renders Heart Method aura strictly on body (0 terrain probes) while rotating and foot-tracking Cuu Cung Do with 0 redundant spin probes', () => {
    const cache = new Ws3dAssetCache()
    const vfx = new Ws3dVfxLayer(cache)
    let heightCalls = 0
    const groundHeightFn = () => {
      heightCalls += 1
      return 0.5
    }
    vfx.setGroundHeightResolver(groundHeightFn)
    const aura = vfx.getHeartMethodAuraController()
    const cuuCung = vfx.getBasicAndAgileVfxController().getThanPhapController().getCuuCungController()

    // 1) Heart Method alone is a body-wrapping shroud -> ZERO groundHeightFn vertex probes!
    aura.update({
      dtSec: 0.016, heroWx: 4, heroY: 0.5, heroWz: 2, camYawRad: 0,
      aura: { scrollId: 'co_ban_noi_cong', tier: 1, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
      inCombat: false, isResting: false, alive: true, vanished: false,
      fusionActive: false, fusionYawRad: 0.25, groundHeightFn,
    })
    expect(heightCalls).toBe(0)
    expect(aura.getLastGroundDiameterM()).toBe(0)
    const shroudMat = aura.getBodyShroudMaterial()
    const yaw0 = shroudMat.uniforms.uYawRad!.value as number

    // 2) Underfoot Than Phap Cuu Cung Do probes terrain once at (4, 2) and spins via shader uYawRad with 0 extra terrain probes!
    cuuCung.update({
      dtSec: 0.016, active: true, palaceRadiusM: 1.2, heroWx: 4, heroY: 0.5, heroWz: 2,
      groundHeightFn, fusionActive: false, syncYawRad: 0.25,
    })
    const initialCalls = heightCalls
    expect(initialCalls).toBeGreaterThan(0)
    const ccYaw0 = cuuCung.getShaderMaterial().uniforms.uYawRad!.value as number

    for (let i = 0; i < 10; i += 1) {
      aura.update({
        dtSec: 0.033, heroWx: 4, heroY: 0.5, heroWz: 2, camYawRad: 0,
        aura: { scrollId: 'co_ban_noi_cong', tier: 1, reactiveIntensity01: 0, reactivePulseSeq: 0, stackRatio01: 0 },
        inCombat: false, isResting: false, alive: true, vanished: false,
        fusionActive: false, fusionYawRad: 0.5 + i * 0.2, groundHeightFn,
      })
      cuuCung.update({
        dtSec: 0.033, active: true, palaceRadiusM: 1.2, heroWx: 4, heroY: 0.5, heroWz: 2,
        groundHeightFn, fusionActive: false, syncYawRad: 0.5 + i * 0.2,
      })
    }
    expect(heightCalls).toBe(initialCalls)
    expect(shroudMat.uniforms.uYawRad!.value as number).not.toBeCloseTo(yaw0, 2)
    expect(cuuCung.getShaderMaterial().uniforms.uYawRad!.value as number).not.toBeCloseTo(ccYaw0, 2)

    // 3) Jumping midair at (4, 2) lifts Cuu Cung Do directly to heroY=1.75m with 0 extra ground grid probes!
    cuuCung.update({
      dtSec: 0.033, active: true, palaceRadiusM: 1.2, heroWx: 4, heroY: 1.75, heroWz: 2,
      groundHeightFn, fusionActive: false, syncYawRad: 1.2,
    })
    expect(heightCalls).toBe(initialCalls)
    expect(cuuCung.getMesh().position.y).toBeCloseTo(1.75, 3)

    // 4) Landing and moving > 0.02m on ground re-conforms Cuu Cung Do cleanly onto new terrain.
    cuuCung.update({
      dtSec: 0.033, active: true, palaceRadiusM: 1.2, heroWx: 4.5, heroY: 0.5, heroWz: 2.3,
      groundHeightFn, fusionActive: false,
    })
    expect(heightCalls).toBeGreaterThan(initialCalls)

    vfx.dispose(); cache.disposeAll()
  })

  it('snaps blocked coastal goals in WorldPathDetour without running 7200-node stalls', () => {
    const cache = new DetourWaypointCache()
    let blockedProbes = 0
    // Coastal sea occupies all x > 600. Holding LMB deep in the sea at (1400, 400) from shore (520, 400).
    const isPointBlocked = (x: number, _y: number, pad: number): boolean => {
      blockedProbes += 1
      return x + pad > 600
    }
    const isSegmentClear = (a: { x: number; y: number }, b: { x: number; y: number }, pad: number): boolean =>
      Math.max(a.x, b.x) + pad <= 600

    const wp = cache.resolve('hero', 1, {
      from: { x: 520, y: 400 },
      to: { x: 1400, y: 400 },
      padding: 14,
      obstacles: [],
      staticBoxes: [],
      dynamicColliders: [],
      isPointBlocked,
      isSegmentClear,
    })
    expect(wp.x).toBeLessThanOrEqual(600 - 14)
    expect(wp.x).toBeGreaterThan(560)
    expect(blockedProbes).toBeLessThan(260)

    // Enclosed unreachable box bounds A* cleanly instead of expanding 7200 cells.
    blockedProbes = 0
    const cacheTrapped = new DetourWaypointCache()
    cacheTrapped.resolve('trapped', 1, {
      from: { x: 200, y: 200 },
      to: { x: 500, y: 500 },
      padding: 14,
      obstacles: [],
      staticBoxes: [],
      dynamicColliders: [],
      isPointBlocked: (x, y, pad) => {
        blockedProbes += 1
        return Math.hypot(x - 200, y - 200) > 64 - pad && !(Math.abs(x - 200) < 1 && Math.abs(y - 200) < 1)
      },
      isSegmentClear: () => false,
    })
    expect(blockedProbes).toBeLessThan(2000)
  })

  it('preserves arch shaders on hover, hides Island_Seabed in reflections, bounds tieu_vien_gia_vien camera, and calibrates universal night glow', () => {
    const uniforms = createWs3dShaderUniforms(0.4, 0)
    const nightCtrl = new Ws3dDayNightController({ scene: new THREE.Scene() })
    const nightState = nightCtrl.update(0, 0.1, 'night')
    updateWs3dShaderUniforms(uniforms, 0.1, 2.0, nightState, 'clear', 0.4, 0)

    // Non-4-season zones (uEnableFourSeasons = 0) still clamp emissive radiance safely below bloom threshold 1.0.
    const archMat = new THREE.MeshStandardMaterial({ roughness: 0.85, emissive: new THREE.Color(0xffaa55) })
    applyWsArchShader(archMat, uniforms, null, { foliageSway: 0, hasEmissiveMap: true })
    const mockShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',
    }
    archMat.onBeforeCompile(mockShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockShader.fragmentShader).toContain('totalEmissiveRadiance = min(totalEmissiveRadiance, vec3(0.92, 0.72, 0.42))')
    expect(mockShader.fragmentShader).not.toContain('if (uEnableFourSeasons > 0.5) totalEmissiveRadiance')

    // Hover highlight retains custom onBeforeCompile & customProgramCacheKey instead of naive stripping.
    const boxGeo = new THREE.BoxGeometry(1, 1, 1)
    const mesh = new THREE.Mesh(boxGeo, archMat)
    mesh.userData = { interactiveKind: 'npc', targetId: 'npc_test' }
    registerHoverHighlightTarget(mesh, mesh)
    const hover = new Ws3dHoverHighlightController()
    const origKey = archMat.customProgramCacheKey()
    const origCompile = archMat.onBeforeCompile
    vi.spyOn(THREE.Raycaster.prototype, 'intersectObjects').mockReturnValueOnce([
      { distance: 2, point: new THREE.Vector3(), object: mesh },
    ] as THREE.Intersection[])
    hover.updateFromRaycast({ style: { cursor: '' } }, new THREE.Raycaster(), [mesh], true)
    expect(mesh.material).not.toBe(archMat)
    expect((mesh.material as THREE.MeshStandardMaterial).customProgramCacheKey()).toBe(origKey)
    expect((mesh.material as THREE.MeshStandardMaterial).onBeforeCompile).toBe(origCompile)
    hover.dispose()

    // tieu_vien_gia_vien defines cameraBoundsM; Island_Seabed excludes itself from planar reflections.
    expect(PROTO_ZONE_CATALOG.tieu_vien_gia_vien?.biomeTheme.cameraBoundsM).toBeDefined()
    const landGroup = new THREE.Group()
    const seabedExcluded: THREE.Object3D[] = []
    const albedo = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    const partGeo = new THREE.PlaneGeometry(4, 4)
    const partMat = new THREE.MeshStandardMaterial({ name: 'mat_shoal_bed' })
    const disposables: { dispose: () => void }[] = []
    buildEmbeddedLandscapePart({
      part: { slotIndex: 0, meshName: 'Island_Seabed', geometry: partGeo, localMatrix: new THREE.Matrix4(), baseMaterial: partMat, embeddedTextures: [] },
      landGroup,
      scene: ws3dWutongSceneSchema.parse({
        schemaVersion: '1.0.0-ws3d-wutong-proto', sourceMap: 'du_tien_dao', originOffsetM: [0, 0, 0],
        boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 8 },
        landscape: { glb: 'l.glb', albedoTexture: 'a.png', heightfieldUrl: 'h.json' },
        anchors: { spawn: [0, 0, 0], worldScalePxPerMeter: 46, playableBoundsM: { minX: -18, maxX: 18, minZ: -18, maxZ: 18 }, npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0] },
        meshes: {}, staticActors: [], instancedBatches: [], waterPlanes: [], pointLights: [], hearthZones: [],
      }),
      theme: PROTO_ZONE_CATALOG.tieu_vien_gia_vien!.biomeTheme,
      externalAlbedo: albedo,
      terrainMaps: {
        splatTex: null, dirtTex: null, pebbleTex: null, groundRepeatM: 7, smoothGround: false, worldOriginX: 0, worldOriginZ: 0,
        waterReflection: {
          addExcludedObject: (o: THREE.Object3D) => { seabedExcluded.push(o) },
        } as unknown as NonNullable<Parameters<typeof buildEmbeddedLandscapePart>[0]['terrainMaps']>['waterReflection'],
      },
      worldW: 40, worldD: 40, sharedUniforms: uniforms, terrainMeshes: [], waterHandles: [], waterAreas: [], disposables,
    })
    expect(landGroup.children[0]?.userData.ws3dHideInReflection).toBe(true)
    expect(seabedExcluded.length).toBe(1)

    // Calibrated dynamic light pool & dayNight halo caps stay <= 0.20 with decay 1.80.
    const poolRoot = new THREE.Group()
    const poolDisposables: { dispose: () => void }[] = []
    const lightPool = new Ws3dDynamicLightPool(
      poolRoot,
      [{ id: 'L1', pos: [0, 2, 0], color: '#ffba5c', intensity: 5.0, distance: 16, withHalo: true }],
      poolDisposables,
    )
    lightPool.update(0, 0, 1.0, nightState, 1)
    const poolLight = poolRoot.getObjectByName('WS3D_DynamicPoolLight_0') as THREE.PointLight
    const poolHalo = poolRoot.getObjectByName('WS3D_NightLanternHalo') as THREE.Sprite
    expect(poolLight.decay).toBeCloseTo(1.80, 2)
    expect(poolLight.intensity).toBeLessThanOrEqual(5.6)
    expect((poolHalo.material as THREE.SpriteMaterial).opacity).toBeLessThanOrEqual(0.20)
    lightPool.dispose()

    for (const d of [...disposables, ...poolDisposables, boxGeo, archMat, albedo, partGeo, partMat]) d.dispose()
  })

  it('short-circuits summer snow checks, reuses heroGroundY, guards decimal callouts from i18n, and staggers dual same-frame callouts', () => {
    // 1. Summer frame short-circuits canStampSnowAt completely.
    const wake = new Ws3dGroundWakeField(0, 0)
    let snowChecks = 0
    stepHostGroundWakeAndPush({
      groundWakeField: wake,
      zoneHandle: {
        canStampSnowAt: () => { snowChecks += 1; return true },
      } as unknown as NonNullable<Parameters<typeof stepHostGroundWakeAndPush>[0]['zoneHandle']>,
      accumState: {
        activeSeason: 'summer', seasonMode: 'summer',
        autumnLeafAccum01: 0, snowAccum01: 0, seasonSnow01: 0, snowMelt01: 0, meltWetness01: 0,
        grassWither01: 0, grassPresence01: 1, leafPresence01: 0,
        snowOverride: null, leafAccumOverride: null, meltOverride: null, meltWetnessOverride: null,
      },
      activeSeason: 'summer', lastHeroX: 0, lastHeroZ: 0, wx: 0.4, groundY: 0, wz: 0, dtSec: 0.05,
    })
    expect(snowChecks).toBe(0)
    wake.dispose()

    // 2. Ws3dActorLayer & Ws3dVfxLayer honor pre-resolved heroGroundY with zero duplicate groundHeightFn queries.
    const cache = new Ws3dAssetCache()
    const actorLayer = new Ws3dActorLayer(cache)
    let actorGroundCalls = 0
    actorLayer.setGroundHeightResolver(() => { actorGroundCalls += 1; return 1.25 })
    actorLayer.update({
      id: 'hero', kind: 'player', templateId: 'vo_mon_nam', spritePackId: '', displayName: 'Hero',
      x: 100, y: 100, facing: 'south', pose: 'idle', hp: 100, maxHp: 100, mp: 100, maxMp: 100, ward: 0,
      alive: true, moveSpeedPxPerSec: 180, isMoving: false, isResting: false, isSelectedTarget: false,
      hitFlashRemainingMs: 0, activeSeals: [], inCombat: false,
    }, [], 0.1, 0, false, 0.016, undefined, undefined, undefined, undefined, 1.25)
    expect(actorGroundCalls).toBe(0)

    const translatedKeys: string[] = []
    const vfxLayer = new Ws3dVfxLayer(cache, (key) => {
      translatedKeys.push(key)
      return key === 'combat.callout.glancing' ? 'Sượt' : key
    })
    let vfxGroundCalls = 0
    vfxLayer.setGroundHeightResolver(() => { vfxGroundCalls += 1; return 2.5 })
    vfxLayer.update(0.016, 100, 100, 0, { heroGroundY: 2.5 })
    expect(vfxGroundCalls).toBe(0)

    // 3. Decimal callouts do not trigger translate(), real i18n keys do, and dual same-frame activity callouts stack cleanly.
    const floatBase = {
      kind: 'floating_text' as const, vfxPackId: null, x: 100, y: 100, rotationRad: 0,
      radiusPx: 0, worldScale: 1, anchorPlane: 'ground_25d' as const, verticalOffsetPx: 0,
      element: 'physical' as const, delayMs: 0, ttlMs: 900,
    }
    vfxLayer.enqueueEvents([
      { ...floatBase, id: 'c1', burstKind: 'activity_callout', labelText: '+1.8 Nội Lực' },
      { ...floatBase, id: 'c2', burstKind: 'activity_callout', labelText: '+1.5 Khí Huyết' },
      { ...floatBase, id: 'c3', burstKind: 'glancing', labelText: 'combat.callout.glancing' },
    ])
    expect(translatedKeys).toEqual(['combat.callout.glancing'])

    const poolsPriv = (vfxLayer as unknown as {
      pools: { textPool: Array<{ active: boolean; baseY: number }> }
    }).pools
    const activeTexts = poolsPriv.textPool.filter((t) => t.active)
    expect(activeTexts.length).toBe(3)
    expect(activeTexts[1]!.baseY).toBeGreaterThan(activeTexts[0]!.baseY + 0.4)

    actorLayer.dispose(); vfxLayer.dispose(); cache.disposeAll()
  })

  it('enforces Step 6 quality reflection flags, staggered 2-per-frame initTexture queue, lazy legacy VFX, and embedded bufferView texture dedupe', async () => {
    expect(WS3D_QUALITY_SPECS.low.waterReflectionEnabled).toBe(false)
    expect(WS3D_QUALITY_SPECS.medium.waterReflectionEnabled).toBe(false)
    expect(WS3D_QUALITY_SPECS.high.waterReflectionEnabled).toBe(true)
    expect(WS3D_QUALITY_SPECS.ultra.waterReflectionEnabled).toBe(true)

    const cache = new Ws3dAssetCache()
    const uploaded: THREE.Texture[] = []
    const mockRenderer = { initTexture: (t: THREE.Texture) => uploaded.push(t) } as unknown as THREE.WebGLRenderer
    const mkTex = () => new THREE.Texture({ width: 16, height: 16 } as unknown as HTMLImageElement)
    const t1 = mkTex(), t2 = mkTex(), t3 = mkTex()
    cache.enqueueGpuTextureUpload(t1); cache.enqueueGpuTextureUpload(t1)
    cache.enqueueGpuTextureUpload(t2); cache.enqueueGpuTextureUpload(t3)
    expect(cache.stepGpuTextureUploads(mockRenderer, 2)).toBe(2)
    expect(uploaded).toEqual([t1, t2])
    expect(cache.stepGpuTextureUploads(mockRenderer, 2)).toBe(1)
    expect(uploaded).toEqual([t1, t2, t3])
    t1.dispose(); t2.dispose(); t3.dispose()

    const vfx = new Ws3dVfxLayer(cache)
    expect(vfx.root.getObjectByName('WS3D_StarterFistVfx')).toBeUndefined()
    vfx.enqueueEvents([{
      id: 'lazy_fist', kind: 'skill_burst', burstKind: 'punch_jab', vfxPackId: null,
      x: 100, y: 100, rotationRad: 0, radiusPx: 64, worldScale: 1, anchorPlane: 'body_25d',
      verticalOffsetPx: 0, element: 'physical', delayMs: 0, ttlMs: 300,
      vfx3d: {
        presetId: 'colong_133_chinh_kich_l', meshKind: 'thrust_cone', textureSlot: 'tex_dc_line_ray_w',
        elementPalette: 'physical', hdrIntensity: 1.4, lightRadiusM: 2, lightColorHex: '#ffd8a8',
        hitstopMs: 0, cameraShakePx: 0, groundConform: false,
      },
    }])
    expect(vfx.root.getObjectByName('WS3D_StarterFistVfx')).toBeDefined()
    vfx.dispose()

    // Deduplicate identical embedded GLB bufferView textures across distinct slots & dispose each unique texture once.
    const glbBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]).buffer
    const sharedEmbeddedTex = mkTex()
    let texDisposeCount = 0
    const origDispose = sharedEmbeddedTex.dispose.bind(sharedEmbeddedTex)
    sharedEmbeddedTex.dispose = () => { texDisposeCount += 1; origDispose() }
    let imageLoadCount = 0
    const gltfLoader = createProtoGltfLoader(cache)
    const parseSpy = vi.spyOn(gltfLoader, 'parse').mockImplementation((_buf, _path, onLoad) => {
      const parser = {
        json: { textures: [{ source: 0, sampler: 0 }], images: [{ bufferView: 0 }], samplers: [{ wrapS: 10497, wrapT: 10497 }] },
        textureLoader: {},
        getDependency: async (kind: string) => (kind === 'bufferView' ? glbBytes : null),
        loadTextureImage: async () => { imageLoadCount += 1; return sharedEmbeddedTex },
      }
      const cbs = (gltfLoader as unknown as { pluginCallbacks: Array<(p: unknown) => { name?: string; loadTexture?: (i: number) => Promise<THREE.Texture> | null }> }).pluginCallbacks
      const ext = cbs.map((cb) => cb(parser)).find((p) => p.name === 'WS3D_ProtoSharedTextures')!
      void Promise.resolve(ext.loadTexture?.(0)).then((tex) => {
        const scene = new THREE.Group()
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex ?? undefined })))
        onLoad({ scene } as unknown as Parameters<typeof onLoad>[0])
      })
    })
    vi.spyOn(cache, 'fetchArrayBuffer').mockResolvedValue(new Uint8Array(32).buffer)
    const sampleScene = {
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'Test/Dedupe',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -10, maxX: 10, minZ: -10, maxZ: 10, minY: 0, maxY: 4 },
      landscape: { glb: 'l.glb', albedoTexture: 'a.png', heightfieldUrl: 'h.json' },
      meshes: {
        m1: { glb: 'meshes/m1.glb', category: 'prop', isFoliage: false, windSway: 0, alphaTest: 0, doubleSide: false, castShadow: true },
        m2: { glb: 'meshes/m2.glb', category: 'prop', isFoliage: false, windSway: 0, alphaTest: 0, doubleSide: false, castShadow: true },
      },
      staticActors: [
        { id: 'A1', meshSlot: 'm1', pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'A2', meshSlot: 'm2', pos: [2, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [],
      waterPlanes: [],
      pointLights: [],
      anchors: { spawn: [0, 0, 0], worldScalePxPerMeter: 46, playableBoundsM: { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0] },
    }
    const disposables: { dispose: () => void }[] = []
    const bank = await loadProtoMeshBank(cache, gltfLoader, sampleScene as unknown as Parameters<typeof loadProtoMeshBank>[2], 'assets/ws3d/original_kits/core_song_ming', disposables)
    expect(bank.size).toBe(2)
    expect(imageLoadCount).toBe(1)
    for (const d of disposables) d.dispose()
    expect(texDisposeCount).toBe(1)
    parseSpy.mockRestore()
    cache.disposeAll()
  })
})
