// Unit tests for WS 3D v2 atmosphere, additive fireflies, wildlife, 2D pixel foliage cards, and multi-tier zone composition.

import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { Ws3dAssetCache } from './ws3dAssets'
import { resolveEffectiveWeather, sampleWindAt, Ws3dAtmosphereController } from './ws3dAtmosphere'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dElevationField } from './ws3dElevation'
import { buildWs3dFoliage2dLayer } from './ws3dFoliage2d'
import type { Hd2dFxManifest, Ws3dSceneManifest } from './ws3dSchema'
import { createWs3dShaderUniforms } from './ws3dShaders'
import { createMistPuffTexture, createPixelFlakeTexture } from './ws3dWeatherParticles'
import { Ws3dWildlifeController } from './ws3dWildlife'
import { buildWs3dZone } from './ws3dZoneBuilder'

const SAMPLE_ZONE: WorldZoneDef = {
  id: 'zone_starter_courtyard',
  name: 'Thanh Phong Thon',
  subtitle: 'Village',
  description: 'Multi-tier starter village',
  isSafeZone: true,
  zoneTierIndex: 0,
  mapCoordinates: { x: 0, y: 0 },
  width: 3864,
  height: 1825,
  safeSpawn: { x: 1932, y: 998 },
  defaultUnlocked: true,
  colliders: [],
  portals: [
    {
      id: 'portal_south', zoneId: 'zone_starter_courtyard', x: 1932, y: 1668, radius: 72, label: 'Gia Hung',
      targetZoneId: 'town_gia_hung', targetSpawn: { x: 400, y: 400 }, arrowDirection: 'south',
    },
  ],
  relayStations: [{ id: 'relay_village', label: 'Relay', position: { x: 2116, y: 1497 } }],
}

const SAMPLE_GROUND_MANIFEST: WorldZoneGroundManifestDef = {
  zoneId: 'zone_starter_courtyard', slug: 'thanh_phong_thon', sourceWidth: 3864, sourceHeight: 1825,
  terrainBaseUrl: '', terrainChunks: [],
  actorFoot: { radiusX: 20, radiusY: 12 }, plannerFoot: { radiusX: 20, radiusY: 12 },
  walkableSurfaces: [], walkableObstacles: [],
}

const SAMPLE_SCENE3D: Ws3dSceneManifest = {
  schemaVersion: '2.0.0-ws3d-scene',
  zoneId: 'zone_starter_courtyard',
  slug: 'thanh_phong_thon',
  kitId: 'ws_modular',
  skinTheme: 'jiangnan_starter',
  worldWidthM: 84,
  worldDepthM: 64,
  biome: {
    climate: 'temperate', weatherDefault: 'clear', windStrength: 0.45, windAngleRad: 0.28, dayNightBias: 'balanced',
    skyTintDay: '#cfe4f2', skyTintDusk: '#d9825b', skyTintNight: '#162138', waterKind: 'stream',
    waterTintShallow: '#88e2d7', waterTintDeep: '#0a4e6b',
    wildlife: [{ kind: 'bird', count: 2 }, { kind: 'fireflies', count: 2 }],
  },
  groundRepeatM: 5.5,
  waterSurfaceY: -0.25,
  elevationRegions: [
    { id: 'upper_martial_terrace', minX: 26, maxX: 58, minZ: 13, maxZ: 26, elevationM: 1.8, surface: 'flagstone', walkable: true },
  ],
  surfacePatches: [{ id: 'plaza', minX: 24, maxX: 60, minZ: 26, maxZ: 44, surface: 'flagstone' }],
  stairs: [{ id: 'stair_w', wx: 34, wz: 26, widthM: 3.4, lengthM: 3.6, fromY: 0, toY: 1.8, ascentDir: 'north' }],
  streams: [{ id: 'brook', points: [[4, 46, 2.8], [42, 47, 3.0], [80, 48, 2.8]], bedDepthM: 1.15 }],
  bridges: [
    { id: 'bridge_s', model: 'bridge_stone_arch.glb', wx: 42, wy: 0, wz: 47, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, spanWidthM: 3.6, spanLengthM: 6.4, archHeightM: 0.22 },
  ],
  buildings: [
    { id: 'hall_north', model: 'hall_martial_2f.glb', wx: 42, wy: 0, wz: 18, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1, occluderGroupId: 'OCCLUDER_hall' },
  ],
  walls: [],
  props: [],
  fences: [],
  lanterns: [{ id: 'lamp_0', model: 'village_lamp_post.glb', wx: 38, wy: 0, wz: 25, rotY: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }],
  foliage2d: [
    { id: 'bamboo_occ', sprite: 'tree_bamboo_a.png', wx: 42, wy: 0, wz: 30, widthM: 4.2, heightM: 5.4, sway: 0.06, castShadow: true, occluderGroupId: 'OCCLUDER_bamboo' },
    { id: 'pine_batch', sprite: 'tree_pine_a.png', wx: 18, wy: 0, wz: 16, widthM: 4.0, heightM: 5.0, sway: 0.04, castShadow: true },
  ],
}

const SAMPLE_FX_MANIFEST: Hd2dFxManifest = {
  schemaVersion: '1.0.0-hd2d-fx', mitAttribution: 'patch-gg/pixelfx (MIT)', count: 3,
  effects: [
    { id: 'critters/bird', name: 'Bird', category: 'critters', sheet: 'bird.webp', frameWidth: 112, frameHeight: 80, frameCount: 29, cols: 5, rows: 6, imageWidth: 560, imageHeight: 480, fps: 12, loop: true, pivot: [56, 40], mitAttribution: 'MIT' },
    { id: 'critters/fish-school', name: 'Fish', category: 'critters', sheet: 'fish.webp', frameWidth: 104, frameHeight: 80, frameCount: 24, cols: 6, rows: 4, imageWidth: 624, imageHeight: 320, fps: 12, loop: true, pivot: [52, 40], mitAttribution: 'MIT' },
    { id: 'weather/fireflies', name: 'Fireflies', category: 'weather', sheet: 'fireflies.webp', frameWidth: 96, frameHeight: 96, frameCount: 24, cols: 6, rows: 4, imageWidth: 576, imageHeight: 384, fps: 10, loop: true, pivot: [48, 48], mitAttribution: 'MIT' },
  ],
}

describe('game/ws3d: atmosphere, additive fireflies, 2D pixel foliage, and v2 multi-tier zone builder', () => {
  it('drives wind gusts, particle textures, God-Ray day/night fade, and non-interactive fog sheets', () => {
    const w0 = sampleWindAt(0, 0, 0, 0.8, 0)
    const w1 = sampleWindAt(10, 5, 1.5, 0.8, 0)
    expect(Math.abs(w0.x - w1.x)).toBeGreaterThan(0.01)
    expect(resolveEffectiveWeather('biome', 'falling-leaves')).toBe('falling-leaves')
    expect(resolveEffectiveWeather('rain', 'clear')).toBe('rain')

    const texDisposables: { dispose: () => void }[] = []
    const mistTex = createMistPuffTexture(texDisposables)
    expect((mistTex.image.data as Uint8Array)[3]).toBe(0)
    const flakeTex = createPixelFlakeTexture(texDisposables)
    expect((flakeTex.image.data as Uint8Array)[3]).toBe(0)

    const cache = new Ws3dAssetCache({ baseUrl: '/', loadImageFn: async () => ({ naturalWidth: 1, naturalHeight: 1 } as HTMLImageElement) })
    const dnCtrl = new Ws3dDayNightController()
    const noon = dnCtrl.update(0, 0.1, 'noon')
    const atmo = new Ws3dAtmosphereController(cache, 'mist', { minX: 0, maxX: 40, minZ: 0, maxZ: 40 })
    atmo.update(0.05, 0.2, new THREE.Vector3(20, 0, 20), 'clear', noon, 0.5, 0)
    expect(atmo.root.getObjectByName('WS3D_LightBeams')?.visible).toBe(true)

    const night = dnCtrl.update(0, 0.1, 'night')
    atmo.update(0.05, 0.3, new THREE.Vector3(20, 0, 20), 'clear', night, 0.5, 0)
    expect(atmo.root.getObjectByName('WS3D_LightBeams')?.visible).toBe(false)

    atmo.dispose()
    for (const d of texDisposables) d.dispose()
    cache.disposeAll()
  })

  it('uses procedural 0-VRAM instanced AdditiveBlending fireflies, alphaTest fish-school, and skips water critters on dry fields', async () => {
    const fakeImg = { naturalWidth: 64, naturalHeight: 64 } as HTMLImageElement
    const loadedUrls: string[] = []
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      loadedUrls.push(url)
      if (url.endsWith('fx-manifest.json')) return new Response(JSON.stringify(SAMPLE_FX_MANIFEST), { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const cache = new Ws3dAssetCache({
      baseUrl: '/',
      fetchFn: mockFetch,
      loadImageFn: async (src) => { loadedUrls.push(src); return fakeImg },
    })
    const dnCtrl = new Ws3dDayNightController()
    const noonState = dnCtrl.update(0, 0.1, 'noon')
    const nightState = dnCtrl.update(0, 0.1, 'night')
    const dryField = new Ws3dElevationField(null, 40, 40)
    const wildlife = new Ws3dWildlifeController(cache, { minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, [], false, { wx: 20, wz: 20 }, dryField)
    await wildlife.spawnAll([
      { kind: 'bird', count: 2 },
      { kind: 'fish-school', count: 2 },
      { kind: 'fireflies', count: 2 },
    ])
    expect(wildlife.getCount()).toBe(4)
    expect(loadedUrls.some((u) => u.includes('fireflies.webp'))).toBe(false)

    let instancedFireflyLayers = 0
    wildlife.root.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh && obj.material instanceof THREE.MeshBasicMaterial && obj.material.blending === THREE.AdditiveBlending) {
        expect(obj.material.depthWrite).toBe(false)
        expect(obj.material.map).toBeNull()
        expect(obj.count).toBeGreaterThanOrEqual(4)
        instancedFireflyLayers += 1
      }
    })
    expect(instancedFireflyLayers).toBe(2)

    wildlife.update(0.05, 0.5, noonState, new THREE.Vector3(0, 0, -1))
    expect(wildlife.root.getObjectByName('WS3D_ProceduralFireflyCores')?.visible).toBe(false)
    wildlife.update(0.05, 1.0, nightState, new THREE.Vector3(0, 0, -1))
    expect(wildlife.root.getObjectByName('WS3D_ProceduralFireflyCores')?.visible).toBe(true)
    wildlife.root.updateMatrixWorld(true)
    const raycaster = new THREE.Raycaster(new THREE.Vector3(20, 20, 20), new THREE.Vector3(0, -1, 0))
    expect(raycaster.intersectObject(wildlife.root, true)).toHaveLength(0)

    // Verify wet-field fish-school carries alphaTest >= 0.25 to eliminate dark box artifact (VFX-BUG-03).
    const wetField = new Ws3dElevationField(SAMPLE_SCENE3D)
    const wetWildlife = new Ws3dWildlifeController(cache, { minX: 0, maxX: 84, minZ: 0, maxZ: 64 }, [], false, { wx: 42, wz: 34 }, wetField)
    await wetWildlife.spawnAll([{ kind: 'fish-school', count: 1 }])
    let sawFishAlphaCutoff = false
    wetWildlife.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.MeshBasicMaterial && obj.rotation.x < -1) {
        expect(obj.material.alphaTest).toBeGreaterThanOrEqual(0.25)
        sawFishAlphaCutoff = true
      }
    })
    expect(sawFishAlphaCutoff).toBe(true)

    wetWildlife.dispose()
    wildlife.dispose()
    cache.disposeAll()
  })

  it('builds a full v2 multi-tier zone with 2D pixel foliage, stairs, bridges, water, and sightline occlusion', async () => {
    const fakeImg = { naturalWidth: 64, naturalHeight: 64 } as HTMLImageElement
    const mockFetch = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input)
      if (url.includes('/ws3d/maps/thanh_phong_thon/scene3d.json')) return new Response(JSON.stringify(SAMPLE_SCENE3D), { status: 200 })
      if (url.endsWith('fx-manifest.json')) return new Response(JSON.stringify(SAMPLE_FX_MANIFEST), { status: 200 })
      return new Response('{}', { status: 404 })
    }) as typeof fetch

    const cache = new Ws3dAssetCache({ baseUrl: '/', fetchFn: mockFetch, loadImageFn: async () => fakeImg })
    const dayNight = new Ws3dDayNightController()

    const field = new Ws3dElevationField(SAMPLE_SCENE3D)
    const foliage = await buildWs3dFoliage2dLayer(cache, 'jiangnan_starter', SAMPLE_SCENE3D.foliage2d, field, createWs3dShaderUniforms())
    expect(foliage.placedCount).toBe(2)
    expect(foliage.occluderGroups).toHaveLength(1)
    foliage.dispose()

    const built = await buildWs3dZone({ assetCache: cache, dayNight, zoneDef: SAMPLE_ZONE, groundManifest: SAMPLE_GROUND_MANIFEST, resourceNodes: [] })
    built.zoneRoot.updateMatrixWorld(true)

    expect(built.worldWidthM).toBeCloseTo(84, 3)
    expect(built.worldDepthM).toBeCloseTo(64, 3)
    expect(built.hasWaterSurface).toBe(true)
    expect(built.zoneRoot.getObjectByName('WS3D_WaterSurfaceRipples')).toBeDefined()
    const lanternHalo = built.zoneRoot.getObjectByName('WS3D_NightLanternHalo') as THREE.Sprite | undefined
    expect(lanternHalo).toBeInstanceOf(THREE.Sprite)
    const haloTex = lanternHalo?.material.map as THREE.DataTexture | null
    expect(haloTex).not.toBeNull()
    expect((haloTex!.image.data as Uint8Array)[3]).toBe(0)
    dayNight.update(0, 0.1, 'noon')
    expect(lanternHalo?.visible).toBe(false)
    dayNight.update(0, 0.1, 'night')
    expect(lanternHalo?.visible).toBe(true)
    expect(built.interactiveMeshes).toHaveLength(2)
    expect(built.placedDepthCount).toBe(5)
    expect(built.getGroundHeight(42, 34)).toBeCloseTo(0, 2)
    expect(built.getGroundHeight(34, 26)).toBeCloseTo(0.9, 2)
    expect(built.getGroundHeight(42, 20)).toBeCloseTo(1.8, 2)
    expect(built.getGroundHeight(42, 47)).toBeCloseTo(0.22, 2)

    built.updateSightlineOccluders(new THREE.Vector3(42, 12, 46), new THREE.Vector3(42, 1.8, 12), 0.5)
    expect(built.isPlayerOccluded()).toBe(true)
    expect(built.getMinOccludingAlpha()).toBeLessThan(0.95)

    built.dispose()
    cache.disposeAll()
  })
})
