// Unit tests for WS 3D v2 multi-tier schemas, elevation/stairs/bridges/streams, Skin Slots, shaders, water, and kit loader.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { computeGroundDistanceMeters } from '@/core/foundation/spatial25d'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dElevationField } from './ws3dElevation'
import { updateTelephotoCamera, WS3D_CAMERA_FOV_DEG } from './ws3dHostInput'
import { stepWs3dOccluderGroups } from './ws3dOcclusion'
import { Ws3dKitLoader } from './ws3dSceneLoader'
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
    expect(noonState.fogStartM).toBe(34)
    expect(noonState.fogMaxOpacity).toBeCloseTo(0.2, 2)
    const noonLantern = lantern.intensity

    const nightState = controller.update(0, 0.1, 'night')
    expect(nightState.phase).toBe('night')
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

  it('keeps STARTER_ZONE_DEF.pxPerMeter calibrated for accurate 2.5D meter-space melee distance', () => {
    expect(STARTER_ZONE_DEF.pxPerMeter).toBeCloseTo(29.099, 2)
    expect(computeGroundDistanceMeters({ x: 0, y: 0 }, { x: 29.099 * 1.48, y: 0 }, STARTER_ZONE_DEF.pxPerMeter)).toBeCloseTo(1.48, 3)
  })
})
