// Unit tests for WS 3D v2 atmosphere, additive fireflies, wildlife, 2D pixel foliage cards, and multi-tier zone composition.

import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { Ws3dAssetCache } from './ws3dAssets'
import {
  computeAmbientWindHeading,
  isAmbientWindSuppressedZone,
  syncAmbientWindSeason,
  Ws3dAmbientWindWeather,
} from './ws3dAmbientWindWeather'
import {
  createAutumnLeafAtlasTexture,
  createCuppedLeafGeometry,
  createSnowflakeAtlasTexture,
} from './ws3dAutumnLeafAtlas'
import { Ws3dAtmosphereController, resolveEffectiveWeather, sampleRainWindAt, sampleWindAt } from './ws3dAtmosphere'
import { attachWarmLanternPool, WS3D_FOG_START_M, Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dElevationField } from './ws3dElevation'
import { buildWs3dFoliage2dLayer } from './ws3dFoliage2d'
import { bakeSnowGroundHeightTexture, Ws3dGpuSnowfallController } from './ws3dGpuSnowfall'
import { applyGrassDensityScale, buildWs3dGrassCarpet, collectScalableGrassInstancedMeshes, sampleMeadowPatchCpu } from './ws3dGrassCarpet'
import { LIVING_WORLDPOS_VERTEX_CHUNK } from './ws3dLivingShaderChunks'
import { Ws3dHeightfield, ws3dHeightfieldSchema } from './ws3dHeightfield'
import {
  applyWs3dQualityToRenderer,
  createWs3dSceneLights,
  updateSunShadowFrustum,
  updateZoneSunShadowFrustum,
  type ZoneShadowBoundsLike,
} from './ws3dHostInput'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import { buildZoneInteractiveMarkers } from './ws3dInteractiveMarkers'
import {
  DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
  resolveActiveSeason,
  resolveSeasonFoliageKindIndex,
  resolveSeasonWeatherDefault,
  resolveSeasonWeights,
  WS3D_QUALITY_SPECS,
} from './ws3dLivingWorldTypes'
import { syncWs3dPostPipelineForQuality, Ws3dPostPipeline } from './ws3dPostPipeline'
import { Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import type { Hd2dFxManifest, Ws3dSceneManifest } from './ws3dSchema'
import { Ws3dSeasonAccumulationController } from './ws3dSeasonAccumulation'
import { Ws3dSeasonGroundFxController } from './ws3dSeasonGroundFx'
import { Ws3dSnowFootprintsController } from './ws3dSnowFootprints'
import { Ws3dWalkableSurfaceIndex, collectDeciduousTreeAnchors } from './ws3dWalkableSurface'
import { buildEmbeddedLandscapePart, computeEpisodicShaderWind } from './ws3dOriginalZoneHelpers'
import { buildProtoInstancedBatches, buildProtoStaticActors, isLowGroundCoverMeshSlot } from './ws3dProtoActors'
import { PROTO_ZONE_CATALOG } from './ws3dProtoCatalog'
import {
  createProtoPartMaterial,
  isProtoActorWalkableSurface,
  isProtoMeshTrueFoliage,
  resolveProtoGroundCoverClass,
  WS3D_GROUND_COVER_CLASSES,
  WS3D_GROUND_COVER_USER_DATA_KEYS,
} from './ws3dProtoMeshBank'
import { ws3dWutongSceneSchema, type Ws3dWutongScene } from './ws3dProtoSchema'
import {
  applyWsArchShader,
  applyWsTerrainShader,
  applyWsWaterfallShader,
  createWs3dShaderUniforms,
  updateWs3dShaderUniforms,
  WS3D_SNOW_PROFILE,
} from './ws3dShaders'
import { createBiomeWaterMaterial } from './ws3dWater'
import {
  createAutumnLeafTexture,
  createBlossomPetalTexture,
  createMistPuffTexture,
  createPixelFlakeTexture,
  createRainSplashPool,
  createRainStreakTexture,
  createWeatherParticlePool,
  RAIN_PARALLAX_COMPENSATION,
  stepWeatherParticleMesh,
  WEATHER_STYLE_TABLE,
} from './ws3dWeatherParticles'
import { precompileAndRenderZoneInitialFrame } from './ws3dHostPrewarm'
import type { Ws3dProtoZoneHandle } from './ws3dProtoSceneLoader'
import { createPlanarWaterReflection } from './ws3dWaterReflection'
import { Ws3dWildlifeController } from './ws3dWildlife'
import { buildWs3dZone, type Ws3dZoneHandle } from './ws3dZoneBuilder'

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
    expect(resolveEffectiveWeather('auto' as never, 'falling-leaves')).toBe('falling-leaves')
    expect(resolveEffectiveWeather('unexpected_override' as never, 'mist')).toBe('mist')

    const texDisposables: { dispose: () => void }[] = []
    const mistTex = createMistPuffTexture(texDisposables)
    expect((mistTex.image.data as Uint8Array)[3]).toBe(0)
    const flakeTex = createPixelFlakeTexture(texDisposables)
    expect((flakeTex.image.data as Uint8Array)[3]).toBe(0)

    const cache = new Ws3dAssetCache({ baseUrl: '/', loadImageFn: async () => ({ naturalWidth: 1, naturalHeight: 1 } as HTMLImageElement) })
    const dnCtrl = new Ws3dDayNightController()
    const noon = dnCtrl.update(0, 0.1, 'noon')
    const atmo = new Ws3dAtmosphereController(cache, 'mist', { minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, [], undefined, undefined, () => 0)
    const particleMesh = atmo.root.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh && c.count !== 128)
    expect(particleMesh?.renderOrder).toBe(6)
    atmo.update(0.05, 0.2, new THREE.Vector3(20, 0, 20), 'clear', noon, 0.5, 0)
    const beamsGroup = atmo.root.getObjectByName('WS3D_LightBeams') as THREE.Group
    expect(beamsGroup.visible).toBe(true)
    const firstBeam = beamsGroup.children[0] as THREE.Mesh
    const beamPosA = firstBeam.position.clone()
    const noonAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(firstBeam.quaternion)
    expect(noonAxis.x).toBeGreaterThan(0.2)

    // Moving hero at same sunDir must leave beam position & orientation strictly unchanged (world-anchored).
    atmo.update(0.05, 0.22, new THREE.Vector3(35, 0, 5), 'clear', noon, 0.5, 0)
    expect(firstBeam.position.distanceTo(beamPosA)).toBeLessThan(1e-6)

    // Dusk sun is in the west (sunDir.x < 0): beams tilt cleanly toward western sun and stay anchored near ground.
    const dusk = dnCtrl.update(0, 0.1, 'dusk')
    atmo.update(0.05, 0.25, new THREE.Vector3(35, 0, 5), 'clear', dusk, 0.5, 0)
    expect(beamsGroup.visible).toBe(true)
    const duskAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(firstBeam.quaternion)
    expect(duskAxis.x).toBeLessThan(-0.2)
    const duskBottomY = firstBeam.position.y - duskAxis.y * firstBeam.scale.y * 0.5
    expect(duskBottomY).toBeLessThanOrEqual(0.05)

    // Orbiting camera rotates beam normal toward viewer while preserving sun-aligned shaft axis.
    atmo.update(0.05, 0.27, new THREE.Vector3(35, 0, 5), 'clear', dusk, 0.5, 0, { camYawRad: Math.PI * 0.5 })
    const orbitedAxis = new THREE.Vector3(0, 1, 0).applyQuaternion(firstBeam.quaternion)
    const orbitedNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(firstBeam.quaternion)
    expect(orbitedAxis.distanceTo(duskAxis)).toBeLessThan(1e-5)
    expect(Math.abs(orbitedNormal.x)).toBeGreaterThan(0.5)

    // Snow heightmap in Ws3dAtmosphereController pads +-24m beyond playable bounds so shores/cliffs stay accurate.
    const snowChild = atmo.root.getObjectByName('WS3D_GpuDepthSnowfall') as THREE.Mesh
    const atmoSnowBounds = (snowChild.material as THREE.ShaderMaterial).uniforms.uHeightmapBounds!.value as THREE.Vector4
    expect(atmoSnowBounds.x).toBeLessThanOrEqual(-20)
    expect(atmoSnowBounds.z).toBeGreaterThanOrEqual(88)

    // Night hides light beams; mist particles fade smoothly at expanded wrap borders.
    const night = dnCtrl.update(0, 0.1, 'night')
    atmo.update(0.05, 0.3, new THREE.Vector3(20, 0, 20), 'clear', night, 0.5, 0)
    expect(beamsGroup.visible).toBe(false)

    const mistPool = createWeatherParticlePool(56)
    const mistGeo = new THREE.PlaneGeometry(0.18, 0.28)
    const mistAlpha = new THREE.InstancedBufferAttribute(new Float32Array(56).fill(1), 1)
    mistGeo.setAttribute('aAlphaFade', mistAlpha)
    const mistMesh = new THREE.InstancedMesh(mistGeo, new THREE.MeshBasicMaterial(), 56)
    const dummySplash = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.4, 0.4), new THREE.MeshBasicMaterial(), 16)
    mistPool[0]!.x = 41.2; mistPool[0]!.y = 2.0; mistPool[0]!.z = -18
    mistPool[1]!.x = 0.0; mistPool[1]!.y = 2.2; mistPool[1]!.z = -18
    stepWeatherParticleMesh(
      'mist', WEATHER_STYLE_TABLE.mist, mistPool, mistMesh, dummySplash, new THREE.Object3D(),
      0, 0.1, new THREE.Vector3(0, 0, 0), 0, 0,
    )
    expect(mistAlpha.getX(0)).toBeLessThan(0.35)
    expect(mistAlpha.getX(1)).toBeGreaterThan(0.6)

    // Rising spores wrap to ground fade edge (0 alpha) instead of popping near the ground.
    mistPool[2]!.x = 0.0; mistPool[2]!.y = 12.0; mistPool[2]!.z = -18
    stepWeatherParticleMesh(
      'spores', WEATHER_STYLE_TABLE.spores, mistPool, mistMesh, dummySplash, new THREE.Object3D(),
      0.016, 0.2, new THREE.Vector3(0, 0, 0), 0, 0,
    )
    expect(mistAlpha.getX(2)).toBeLessThan(0.05)

    mistGeo.dispose(); (mistMesh.material as THREE.Material).dispose()
    dummySplash.geometry.dispose(); (dummySplash.material as THREE.Material).dispose()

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
    expect(built.worldCenterX).toBeCloseTo(42, 3)
    expect(built.worldCenterY).toBeCloseTo(0, 3)
    expect(built.worldCenterZ).toBeCloseTo(32, 3)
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
    expect(built.interactiveMeshes).toHaveLength(4)
    expect(built.interactiveMeshes.some((m) => m.userData.interactiveKind === 'fishingDock')).toBe(true)
    expect(built.interactiveMeshes.some((m) => m.userData.interactiveKind === 'incenseShrine')).toBe(true)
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

  it('locks world rain without parallax drag, expands wrap boxes beyond 21:9 frustum, and preserves mid-ripple splashes', () => {
    expect(RAIN_PARALLAX_COMPENSATION).toBe(0)
    const texDisposables: { dispose: () => void }[] = []
    const streakTex = createRainStreakTexture(texDisposables)
    expect((streakTex.image.data as Uint8Array).length).toBe(16 * 64 * 4)
    expect((streakTex.image.data as Uint8Array)[3]).toBe(0)
    expect(WEATHER_STYLE_TABLE.rain.fallRate).toBeGreaterThanOrEqual(30)
    expect(WEATHER_STYLE_TABLE.rain.fallRate).toBeLessThanOrEqual(36)

    // Steady rain wind must not oscillate wildly like windshield wipers.
    const rw0 = sampleRainWindAt(0.0, 0.68, 0.25)
    const rw1 = sampleRainWindAt(1.1, 0.68, 0.25)
    expect(Math.abs(rw0.x - rw1.x)).toBeLessThan(0.025)

    const pGeo = new THREE.PlaneGeometry(0.18, 0.28)
    const pAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(480).fill(1), 1)
    pGeo.setAttribute('aAlphaFade', pAlphaAttr)
    const sGeo = new THREE.PlaneGeometry(0.46, 0.46)
    const sPulse = new THREE.InstancedBufferAttribute(new Float32Array(128), 1)
    sGeo.setAttribute('aPulse', sPulse)
    const mat = new THREE.MeshBasicMaterial()
    const particleMesh = new THREE.InstancedMesh(pGeo, mat, 480)
    const rainSplashMesh = new THREE.InstancedMesh(sGeo, mat, 128)
    const dummy = new THREE.Object3D()
    const particles = createWeatherParticlePool(480)
    const splashes = createRainSplashPool(128)
    const getGroundHeight = (wx: number, wz: number): number => 1.5 + Math.sin(wx * 0.2 + wz * 0.1) * 0.25

    const focusA = new THREE.Vector3(40, 1.5, 40)
    stepWeatherParticleMesh(
      'rain',
      WEATHER_STYLE_TABLE.rain,
      particles,
      particleMesh,
      rainSplashMesh,
      dummy,
      0.016,
      0.05,
      focusA,
      0.45,
      0.1,
      splashes,
      getGroundHeight,
    )

    const m = new THREE.Matrix4()
    const pos = new THREE.Vector3()
    const quat = new THREE.Quaternion()
    const scl = new THREE.Vector3()
    const euler = new THREE.Euler()
    const interiorBefore = new Map<number, THREE.Vector3>()
    let sawNearCamFade = false
    let sawMidRangeFull = false
    let maxAbsDx = 0
    let minDz = Infinity
    for (let i = 0; i < WEATHER_STYLE_TABLE.rain.count; i += 1) {
      particleMesh.getMatrixAt(i, m)
      m.decompose(pos, quat, scl)
      euler.setFromQuaternion(quat, 'XYZ')
      // +atan2(vx, vy) > 0 for positive windX, width in [0.045, 0.06] m.
      expect(euler.z).toBeGreaterThan(0)
      expect(scl.x * 0.18).toBeGreaterThanOrEqual(0.045)
      expect(scl.x * 0.18).toBeLessThanOrEqual(0.06)
      maxAbsDx = Math.max(maxAbsDx, Math.abs(pos.x - focusA.x))
      minDz = Math.min(minDz, pos.z - focusA.z)
      const fade = pAlphaAttr.getX(i)
      if (pos.z > focusA.z + 12) sawNearCamFade ||= fade < 0.85
      if (Math.abs(pos.x - focusA.x) < 12 && pos.z > focusA.z - 20 && pos.z < focusA.z) sawMidRangeFull ||= fade > 0.65
      if (Math.abs(pos.x - focusA.x) < 12 && Math.abs(pos.z - (focusA.z - 12)) < 16) {
        interiorBefore.set(i, pos.clone())
      }
    }
    expect(maxAbsDx).toBeGreaterThan(38)
    expect(minDz).toBeLessThan(-49)
    expect(interiorBefore.size).toBeGreaterThan(20)
    expect(sawNearCamFade).toBe(true)
    expect(sawMidRangeFull).toBe(true)

    const splashesBefore = splashes.map((s) => ({
      wx: s.wx,
      wy: s.wy,
      wz: s.wz,
      prevPulse: s.prevPulse,
    }))
    for (const s of splashesBefore) {
      expect(s.wy).toBeCloseTo(getGroundHeight(s.wx, s.wz) + 0.03, 5)
    }

    // Large focus shift (outOfBox for boundary splashes) must keep rain world-locked and must not kill active mid-ripple splashes.
    const focusB = new THREE.Vector3(62, 2.5, 58)
    stepWeatherParticleMesh(
      'rain',
      WEATHER_STYLE_TABLE.rain,
      particles,
      particleMesh,
      rainSplashMesh,
      dummy,
      0,
      0.06,
      focusB,
      0.45,
      0.1,
      splashes,
      getGroundHeight,
    )

    for (const [idx, prevPos] of interiorBefore.entries()) {
      particleMesh.getMatrixAt(idx, m)
      pos.setFromMatrixPosition(m)
      expect(pos.x - prevPos.x).toBeCloseTo(0, 4)
      expect(pos.y - prevPos.y).toBeCloseTo(0, 4)
      expect(pos.z - prevPos.z).toBeCloseTo(0, 4)
    }

    let checkedActiveSplashes = 0
    for (let i = 0; i < splashes.length; i += 1) {
      const sb = splashesBefore[i]!
      const sa = splashes[i]!
      if (sa.prevPulse >= sb.prevPulse) {
        expect(sa.wx).toBeCloseTo(sb.wx, 5)
        expect(sa.wy).toBeCloseTo(sb.wy, 5)
        expect(sa.wz).toBeCloseTo(sb.wz, 5)
        checkedActiveSplashes += 1
      }
    }
    expect(checkedActiveSplashes).toBeGreaterThan(50)

    pGeo.dispose(); sGeo.dispose(); mat.dispose()
    for (const d of texDisposables) d.dispose()
  })

  it('cools daylight and hides sunny light beams during overcast rain weather', () => {
    const sun = new THREE.DirectionalLight(0xffffff, 1)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1)
    const bounce = new THREE.DirectionalLight(0xffffff, 1)
    const dn = new Ws3dDayNightController({ sunLight: sun, hemiLight: hemi, bounceLight: bounce })
    const clearNoon = dn.update(0, 0.1, 'noon', {}, 'clear')
    const clearSun = sun.intensity
    const clearFog = clearNoon.fogColor.clone()
    const rainNoon = dn.update(0, 0.1, 'noon', {}, 'rain')
    expect(sun.intensity).toBeLessThan(clearSun * 0.7)
    expect(rainNoon.fogColor.equals(clearFog)).toBe(false)
    expect(rainNoon.fogMaxOpacity).toBeGreaterThan(clearNoon.fogMaxOpacity)

    const cache = new Ws3dAssetCache({ baseUrl: '/', loadImageFn: async () => ({ naturalWidth: 1, naturalHeight: 1 } as HTMLImageElement) })
    const atmo = new Ws3dAtmosphereController(cache, 'clear', { minX: 0, maxX: 40, minZ: 0, maxZ: 40 })
    atmo.update(0.05, 0.2, new THREE.Vector3(20, 0, 20), 'rain', rainNoon, 0.5, 0)
    expect(atmo.root.getObjectByName('WS3D_LightBeams')?.visible).toBe(false)
    atmo.dispose()
    cache.disposeAll()
  })

  it('uses per-zone hybrid sun shadow frustum (static full-zone <=135m, 54m offscreen >135m, smooth focusY) and interpolates southern arc', () => {
    const tmpScene = new THREE.Scene()
    const lights = createWs3dSceneLights(tmpScene)
    expect(lights.sunLight.shadow.normalBias).toBeCloseTo(0.018, 5)
    expect(lights.sunLight.shadow.camera.right).toBe(54)

    const sunLight = new THREE.DirectionalLight(0xffffff, 1)
    sunLight.shadow.mapSize.set(2048, 2048)
    const sunDir = new THREE.Vector3(0.42, 0.55, 0.72).normalize()
    const uAxis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize()
    const vAxis = new THREE.Vector3().crossVectors(sunDir, uAxis).normalize()
    const texelSize = 80 / 2048

    updateSunShadowFrustum(sunLight, new THREE.Vector3(41.37, 0.42, 33.89), sunDir, 40)
    const uSnap = sunLight.target.position.dot(uAxis) / texelSize
    const vSnap = sunLight.target.position.dot(vAxis) / texelSize
    expect(Math.abs(uSnap - Math.round(uSnap))).toBeLessThan(1e-4)
    expect(Math.abs(vSnap - Math.round(vSnap))).toBeLessThan(1e-4)
    const lightVec = sunLight.position.clone().sub(sunLight.target.position).normalize()
    expect(lightVec.distanceTo(sunDir)).toBeLessThan(1e-5)

    // Default call expands frustum to +-54m with 18m north bias (outside 16:9 and 21:9 viewports).
    updateSunShadowFrustum(sunLight, new THREE.Vector3(0, 0, 18), sunDir)
    expect(sunLight.shadow.camera.right).toBe(54)
    expect(sunLight.target.position.z).toBeCloseTo(0, 1)

    // Large zone (> 135m) honors smooth focusY instead of raw hero stair jumps.
    updateSunShadowFrustum(sunLight, new THREE.Vector3(10, 4.5, 20), sunDir, {
      zoneWidthM: 260, zoneDepthM: 155, zoneCenterX: -9, zoneCenterZ: -20, focusY: 1.25,
    })
    const targetWithSmoothY = sunLight.target.position.clone()
    updateSunShadowFrustum(sunLight, new THREE.Vector3(10, 0.0, 20), sunDir, {
      zoneWidthM: 260, zoneDepthM: 155, zoneCenterX: -9, zoneCenterZ: -20, focusY: 1.25,
    })
    expect(sunLight.shadow.camera.right).toBe(54)
    expect(sunLight.target.position.distanceTo(targetWithSmoothY)).toBeLessThan(1e-6)

    // Compact zone (<= 135m, e.g. du_tien_dao 120x96m) locks static full-zone frustum invariant to hero motion & stairs.
    updateSunShadowFrustum(sunLight, new THREE.Vector3(-15, 0, 12), sunDir, {
      zoneWidthM: 120, zoneDepthM: 96, zoneCenterX: 0, zoneCenterY: 2.0, zoneCenterZ: 0, focusY: 0,
    })
    expect(sunLight.shadow.camera.right).toBeGreaterThanOrEqual(65)
    const staticTargetA = sunLight.target.position.clone()
    const staticPosA = sunLight.position.clone()
    updateSunShadowFrustum(sunLight, new THREE.Vector3(38, 3.7, -28), sunDir, {
      zoneWidthM: 120, zoneDepthM: 96, zoneCenterX: 0, zoneCenterY: 2.0, zoneCenterZ: 0, focusY: 3.7,
    })
    expect(sunLight.target.position.distanceTo(staticTargetA)).toBeLessThan(1e-6)
    expect(sunLight.position.distanceTo(staticPosA)).toBeLessThan(1e-6)

    // Null trailing arg fallback behaves identically to undefined options.
    updateSunShadowFrustum(sunLight, new THREE.Vector3(0, 0, 18), sunDir, null as unknown as number, {
      zoneWidthM: 260, zoneDepthM: 155, focusY: 0,
    })
    expect(sunLight.shadow.camera.right).toBe(54)

    // Verify smooth southern-arc wrap from 132 deg (t=0.40) -> -135 deg (t=0.56) without spinning through north (z<0).
    const dnCtrl = new Ws3dDayNightController({ cycleSeconds: 100 })
    for (let frac = 0.16; frac <= 0.31; frac += 0.03) {
      const st = dnCtrl.update(frac * 100, 0.1, 'auto')
      expect(st.sunDir.z).toBeGreaterThan(0.25)
    }
  })

  it('wraps per-zone sun shadow frustum via updateZoneSunShadowFrustum (static off-center <=135m, smoothHeroY >135m)', () => {
    const sunLight = new THREE.DirectionalLight(0xffffff, 1)
    sunLight.shadow.mapSize.set(2048, 2048)
    const sunDir = new THREE.Vector3(0.42, 0.55, 0.72).normalize()

    // Compact off-center zone (111x121m @ (-11.5, 30.5)) locks static full-zone bounds regardless of hero movement or smoothHeroY.
    const compactBounds: ZoneShadowBoundsLike = {
      worldWidthM: 111,
      worldDepthM: 121,
      worldCenterX: -11.5,
      worldCenterY: 1.5,
      worldCenterZ: 30.5,
    }
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(-42, 0.4, -15), sunDir, 0.4, compactBounds)
    expect(sunLight.shadow.camera.right).toBeGreaterThan(54)
    expect(sunLight.target.position.x).toBeCloseTo(-11.5, 5)
    expect(sunLight.target.position.y).toBeCloseTo(1.5, 5)
    expect(sunLight.target.position.z).toBeCloseTo(30.5, 5)
    const compactTargetA = sunLight.target.position.clone()
    const compactPosA = sunLight.position.clone()

    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(44, 5.8, 72), sunDir, 5.8, compactBounds)
    expect(sunLight.target.position.distanceTo(compactTargetA)).toBeLessThan(1e-6)
    expect(sunLight.position.distanceTo(compactPosA)).toBeLessThan(1e-6)

    // Slow sun rotation on an off-center static zone must not jitter/shift target position.
    const rotatedSunDir = new THREE.Vector3(0.415, 0.552, 0.722).normalize()
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(44, 5.8, 72), rotatedSunDir, 5.8, compactBounds)
    expect(sunLight.target.position.distanceTo(compactTargetA)).toBeLessThan(1e-6)

    // Compact off-center zone with omitted worldCenterY defaults Y center to 0 and locks exact 135m boundary.
    const boundaryBounds: ZoneShadowBoundsLike = {
      worldWidthM: 135,
      worldDepthM: 135,
      worldCenterX: -11.5,
      worldCenterZ: 30.5,
    }
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(25, 4.2, -10), sunDir, 4.2, boundaryBounds)
    expect(sunLight.target.position.x).toBeCloseTo(-11.5, 5)
    expect(sunLight.target.position.y).toBeCloseTo(0, 5)
    expect(sunLight.target.position.z).toBeCloseTo(30.5, 5)
    const boundaryTargetA = sunLight.target.position.clone()
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(-30, 0.1, 60), sunDir, 0.1, boundaryBounds)
    expect(sunLight.target.position.distanceTo(boundaryTargetA)).toBeLessThan(1e-6)

    // Just over 135m threshold (135x136m) switches to 54m roving frustum using smoothHeroY.
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 4.9, 26), sunDir, 1.6, {
      worldWidthM: 135, worldDepthM: 136, worldCenterX: -11.5, worldCenterZ: 30.5,
    })
    expect(sunLight.shadow.camera.right).toBe(54)

    // Large zone (> 135m) uses 54m roving frustum and smoothHeroY as focusY instead of raw heroWorldPos.y.
    const largeBounds: ZoneShadowBoundsLike = {
      worldWidthM: 210,
      worldDepthM: 160,
      worldCenterX: -11.5,
      worldCenterZ: 30.5,
    }
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 4.9, 26), sunDir, 1.6, largeBounds)
    expect(sunLight.shadow.camera.right).toBe(54)
    const largeTargetSmoothA = sunLight.target.position.clone()
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 0.0, 26), sunDir, 1.6, largeBounds)
    expect(sunLight.target.position.distanceTo(largeTargetSmoothA)).toBeLessThan(1e-6)
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 0.0, 26), sunDir, 3.6, largeBounds)
    expect(sunLight.target.position.y).toBeGreaterThan(largeTargetSmoothA.y + 1.0)

    // Null/undefined/incomplete bounds fall back to roving 54m frustum with smoothHeroY, and NaN center/smoothHeroY stay finite.
    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 4.9, 26), sunDir, 1.6, null)
    expect(sunLight.shadow.camera.right).toBe(54)
    expect(sunLight.target.position.distanceTo(largeTargetSmoothA)).toBeLessThan(1e-6)

    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 2.4, 26), sunDir, Number.NaN, undefined)
    expect(Number.isFinite(sunLight.target.position.y)).toBe(true)
    expect(Number.isFinite(sunLight.position.y)).toBe(true)
    expect(sunLight.target.position.y).toBeCloseTo(2.4, 0)

    updateZoneSunShadowFrustum(sunLight, new THREE.Vector3(18, 2.4, 26), sunDir, 1.0, {
      worldWidthM: 100, worldDepthM: 100, worldCenterX: Number.NaN, worldCenterY: Number.NaN, worldCenterZ: Number.NaN,
    })
    expect(sunLight.target.position.x).toBe(0)
    expect(sunLight.target.position.y).toBe(0)
    expect(sunLight.target.position.z).toBe(0)
    expect(Number.isFinite(sunLight.position.x)).toBe(true)
  })

  it('runs episodic ambient wind gusts (4-6s) and calm lulls (25-45s) with spawn-locked world headings and dungeon suppression', () => {
    expect(isAmbientWindSuppressedZone('dungeon_tang_kinh_cac')).toBe(true)
    expect(isAmbientWindSuppressedZone('zone_starter_courtyard')).toBe(false)

    // Verify natural +-6 deg heading drift around zone windAngleRad over 45s.
    const h0 = computeAmbientWindHeading(0.4, 0)
    const hPeak = computeAmbientWindHeading(0.4, 11.25)
    expect(Math.abs(hPeak.angleRad - h0.angleRad)).toBeCloseTo((6 * Math.PI) / 180, 3)

    let rngState = 0.35
    const detRng = (): number => {
      rngState = (rngState + 0.23) % 1
      return rngState
    }
    const wind = new Ws3dAmbientWindWeather({ zoneId: 'zone_starter_courtyard', rng: detRng, initialLullSec: 0.2 })
    const focus = new THREE.Vector3(10, 0, 12)
    expect(wind.getDiagnostics().phase).toBe('lull')

    // Crossing initial lull triggers a 4-6s gust spawning 4-7 wisps + 10-16 leaves.
    wind.update(0.25, 0.25, focus, 0.5, 0.3, 0)
    const gustDiag = wind.getDiagnostics()
    expect(gustDiag.phase).toBe('gust')
    expect(gustDiag.phaseRemainingSec).toBeGreaterThanOrEqual(4.0)
    expect(gustDiag.phaseRemainingSec).toBeLessThanOrEqual(6.0)
    const spawned = wind.getActiveWispHeadings()
    expect(spawned.length).toBeGreaterThanOrEqual(4)
    expect(spawned.length).toBeLessThanOrEqual(7)

    // Critical anti-pivot check: abruptly flipping windAngleRad & moving focus NEVER rotates live wisps mid-flight.
    const lockedOrigin = { ...spawned[0]! }
    focus.set(35, 0, -18)
    wind.update(0.2, 0.45, focus, 0.5, 2.75, 0)
    const afterFlip = wind.getActiveWispHeadings()
    expect(afterFlip[0]?.spawnWx).toBeCloseTo(lockedOrigin.spawnWx, 5)
    expect(afterFlip[0]?.spawnWz).toBeCloseTo(lockedOrigin.spawnWz, 5)
    expect(afterFlip[0]?.dirX).toBeCloseTo(lockedOrigin.dirX, 5)
    expect(afterFlip[0]?.dirZ).toBeCloseTo(lockedOrigin.dirZ, 5)

    // Stepping past gust duration enters a 25-45s calm lull.
    for (let i = 0; i < 40; i += 1) wind.update(0.2, 0.65 + i * 0.2, focus, 0.5, 0.3, 0)
    const lullDiag = wind.getDiagnostics()
    expect(lullDiag.phase).toBe('lull')
    expect(lullDiag.phaseRemainingSec).toBeGreaterThanOrEqual(20)
    expect(lullDiag.phaseRemainingSec).toBeLessThanOrEqual(45)

    // Indoor/dungeon suppression immediately clears wisps & leaves.
    wind.setSuppressed(true)
    wind.update(0.2, 20, focus, 0.8, 0.3, 0)
    expect(wind.getDiagnostics().activeWispCount).toBe(0)
    expect(wind.getDiagnostics().activeLeafCount).toBe(0)
    wind.dispose()

    // Atmosphere controller suppresses ambient wind automatically for dungeon zones.
    const cache = new Ws3dAssetCache({ baseUrl: '/', loadImageFn: async () => ({ naturalWidth: 1, naturalHeight: 1 } as HTMLImageElement) })
    const dungeonAtmo = new Ws3dAtmosphereController(cache, 'clear', { minX: 0, maxX: 40, minZ: 0, maxZ: 40 }, [], undefined, undefined, undefined, { zoneId: 'dungeon_huyet_tri_luyen_cot' })
    expect(dungeonAtmo.getAmbientWindDiagnostics().suppressed).toBe(true)
    dungeonAtmo.dispose()
    cache.disposeAll()
  })

  it('resolves 4-season cycle, seasonal biome weather, snow/hearth uniforms, and terrain horizontal puddle gate', () => {
    expect(resolveActiveSeason('spring', 999)).toBe('spring')
    expect(resolveActiveSeason('winter', 0)).toBe('winter')
    expect(resolveActiveSeason('auto', 0)).toBe('spring')
    expect(resolveActiveSeason('auto', 1440)).toBe('summer')
    expect(resolveActiveSeason('auto', 2880)).toBe('autumn')
    expect(resolveActiveSeason('auto', 4320)).toBe('winter')
    expect(resolveActiveSeason('auto', 0, 1)).toBe('spring')
    expect(resolveActiveSeason('auto', 0, 2)).toBe('summer')
    expect(resolveActiveSeason('auto', 0, 3)).toBe('autumn')
    expect(resolveActiveSeason('auto', 0, 4)).toBe('winter')

    expect(resolveSeasonWeatherDefault('spring', 'clear')).toBe('cherry-blossoms')
    expect(resolveSeasonWeatherDefault('summer', 'clear')).toBe('clear')
    expect(resolveSeasonWeatherDefault('autumn', 'clear')).toBe('falling-leaves')
    expect(resolveSeasonWeatherDefault('winter', 'clear')).toBe('snow')

    const uniforms = createWs3dShaderUniforms()
    const dnCtrl = new Ws3dDayNightController()
    const nightState = dnCtrl.update(0, 0.1, 'night')

    updateWs3dShaderUniforms(uniforms, 0.5, 10, nightState, 'rain', 0.6, 0.25, {
      season: 'summer',
      wetnessOverride: 0.95,
      snowOverride: 0,
      hearth: { wx: 12.1, wy: 3.4, wz: 7.5, radiusM: 7.5 },
    })
    expect(uniforms.uWetness.value).toBeCloseTo(0.95, 3)
    expect(uniforms.uPuddleStrength.value).toBeGreaterThan(0.85)
    expect(uniforms.uHearthPos.value.w).toBeCloseTo(7.5, 3)

    updateWs3dShaderUniforms(uniforms, 1.0, 12, nightState, 'snow', 0.5, 0.25, {
      season: 'winter',
      snowOverride: 0.9,
      wetnessOverride: 0,
    })
    expect(uniforms.uSeasonSnow.value).toBeCloseTo(0.9, 3)
    expect(uniforms.uPuddleStrength.value).toBe(0)

    // Verify terrain and arch shaders gate puddles strictly to upward horizontal normals (vWorldNormal.y > 0.72) and hearth snow melt.
    const terrainMat = new THREE.MeshStandardMaterial()
    applyWsTerrainShader(
      terrainMat,
      { splatTex: null, dirtTex: null, flagstoneTex: null, pebbleTex: null, worldW: 80, worldD: 64, groundRepeatM: 4 },
      uniforms,
    )
    const mockTerrainShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
    }
    terrainMat.onBeforeCompile(mockTerrainShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockTerrainShader.vertexShader).toContain('vWorldNormal')
    expect(mockTerrainShader.fragmentShader).toContain('smoothstep(0.72, 0.86, wsNormY)')
    expect(mockTerrainShader.fragmentShader).toContain('max(wsPuddleMask, wsMeltPuddle * 0.88)')
    expect(mockTerrainShader.fragmentShader).toContain('wsHearthMelt')
    expect(mockTerrainShader.fragmentShader).toContain('smoothstep(0.22, 0.56, wsNormY)')
    expect(mockTerrainShader.fragmentShader).toContain('wsHNoise')
    terrainMat.dispose()

    const archMat = new THREE.MeshStandardMaterial()
    applyWsArchShader(archMat, uniforms, null, { foliageSway: 0, isFoliage: false })
    const mockArchShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
    }
    archMat.onBeforeCompile(mockArchShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockArchShader.fragmentShader).toContain('smoothstep(0.72, 0.86, wsNormY)')
    expect(mockArchShader.fragmentShader).not.toContain('diffuseColor.rgb *= uSeasonFoliageTint')
    archMat.dispose()

    const foliageMat = new THREE.MeshStandardMaterial()
    applyWsArchShader(foliageMat, uniforms, null, { foliageSway: 0.08, isFoliage: true })
    const mockFoliageShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
    }
    foliageMat.onBeforeCompile(mockFoliageShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockFoliageShader.fragmentShader).toContain('diffuseColor.rgb *= uSeasonFoliageTint')
    foliageMat.dispose()
  })

  it('orders IgnDitherPass strictly after OutputPass, applies 4-tier quality specs, and binds night water lanterns', () => {
    // 1. 4-tier quality specs and renderer/shadow sizing (including SwiftShader software-WebGL safety).
    expect(WS3D_QUALITY_SPECS.low.shadowsEnabled).toBe(false)
    expect(WS3D_QUALITY_SPECS.low.grassDensityScale).toBeLessThan(WS3D_QUALITY_SPECS.medium.grassDensityScale)
    expect(WS3D_QUALITY_SPECS.medium.shadowMapSize).toBe(1024)
    expect(WS3D_QUALITY_SPECS.high.shadowMapSize).toBe(3072)
    expect(WS3D_QUALITY_SPECS.ultra.shadowMapSize).toBe(4096)
    expect(WS3D_QUALITY_SPECS.ultra.dprCap).toBeGreaterThan(WS3D_QUALITY_SPECS.high.dprCap)

    const sunLight = new THREE.DirectionalLight(0xffffff, 1)
    let disposedOldShadowMap = false
    sunLight.shadow.mapSize.set(1024, 1024)
    sunLight.shadow.map = {
      dispose() {
        disposedOldShadowMap = true
      },
    } as unknown as THREE.WebGLRenderTarget
    let setDpr = 0
    const hwRenderer = {
      getPixelRatio: () => 1,
      setPixelRatio: (r: number) => { setDpr = r },
      getSize: (t: THREE.Vector2) => t.set(1280, 720),
      getDrawingBufferSize: (t: THREE.Vector2) => t.set(1280, 720),
      shadowMap: { enabled: true, needsUpdate: false },
      capabilities: { isWebGL2: true, maxTextureSize: 4096 },
      getContext: () => ({
        getExtension: () => null,
        getParameter: () => 'ANGLE (NVIDIA GeForce RTX)',
      }),
    } as unknown as THREE.WebGLRenderer

    applyWs3dQualityToRenderer(hwRenderer, sunLight, 'high')
    expect(sunLight.castShadow).toBe(true)
    expect(sunLight.shadow.mapSize.x).toBe(3072)
    expect(disposedOldShadowMap).toBe(true)
    expect(setDpr).toBeGreaterThan(0)

    const cappedRenderer = {
      ...hwRenderer,
      capabilities: { isWebGL2: true, maxTextureSize: 2048 },
    } as unknown as THREE.WebGLRenderer
    applyWs3dQualityToRenderer(cappedRenderer, sunLight, 'ultra')
    expect(sunLight.shadow.mapSize.x).toBe(2048)

    const swRenderer = {
      ...hwRenderer,
      shadowMap: { enabled: true, needsUpdate: false },
      getContext: () => ({
        getExtension: () => null,
        getParameter: () => 'Google SwiftShader',
      }),
    } as unknown as THREE.WebGLRenderer
    applyWs3dQualityToRenderer(swRenderer, sunLight, 'ultra')
    expect(sunLight.castShadow).toBe(false)
    expect(setDpr).toBe(1)

    // 2. PostPipeline folds IgnDither into OutputPass (4 passes total) and responds to quality + tuner toggles.
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 160)
    const pipeline = new Ws3dPostPipeline(hwRenderer, scene, cam, 1280, 720)
    const order = pipeline.getPassOrder()
    const outputIdx = order.indexOf('OutputPass')
    expect(order).toEqual(['RenderPass', 'UnrealBloomPass', 'OpticalBokehDofPass', 'OutputPass'])
    expect(outputIdx).toBe(3)
    const outputPass = (pipeline as unknown as {
      outputPass: { material: THREE.ShaderMaterial }
      dofPass: { material: THREE.ShaderMaterial }
      bloomPass: { resolution: THREE.Vector2; renderTargetsHorizontal: Array<{ width: number; height: number }> }
    }).outputPass
    const dofPass = (pipeline as unknown as {
      dofPass: { material: THREE.ShaderMaterial }
    }).dofPass
    const bloomPass = (pipeline as unknown as {
      bloomPass: { resolution: THREE.Vector2; renderTargetsHorizontal: Array<{ width: number; height: number }> }
    }).bloomPass
    pipeline.setSize(1920, 1080)
    expect(bloomPass.resolution.x).toBe(960)
    expect(bloomPass.resolution.y).toBe(540)
    expect(bloomPass.renderTargetsHorizontal[0]?.width).toBe(480)
    expect(bloomPass.renderTargetsHorizontal[0]?.height).toBe(270)
    expect(outputPass.material.fragmentShader).toContain('wsInterleavedGradientNoise')
    expect(outputPass.material.fragmentShader).toContain('uIgnDitherEnabled')
    expect(dofPass.material.fragmentShader).toContain('1.12 - uNightFactor * 0.28')
    expect(dofPass.material.fragmentShader).toContain('1.0 - uNightFactor * 0.85')

    pipeline.applyQualityProfile('low')
    expect(pipeline.isBloomEnabled()).toBe(false)
    expect(pipeline.isDofEnabled()).toBe(false)
    expect(pipeline.isIgnDitherEnabled()).toBe(false)

    pipeline.applyTunerOverrides({
      ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
      enabled: true,
      bloomStrength: 0.75,
      ignDitherEnabled: true,
    })
    expect(pipeline.isBloomEnabled()).toBe(true)
    expect(pipeline.isIgnDitherEnabled()).toBe(true)
    pipeline.dispose()

    // 3. Night water lantern uniforms, pixel glint, and winter shoreline frost.
    const water = createBiomeWaterMaterial('lake', '#7de6d5', '#1b6d6e', {
      isEmbeddedMesh: true,
      lanternLights: [
        [1.6, 5.0, -0.3, 6.0],
        [-9.6, 4.9, 10.6, 5.5],
      ],
    })
    const lanterns = water.material.uniforms.uLanternLights!.value as THREE.Vector4[]
    expect(lanterns).toHaveLength(4)
    expect(lanterns[0]!.x).toBeCloseTo(1.6, 3)
    expect(lanterns[0]!.w).toBeCloseTo(6.0, 3)
    expect(lanterns[2]!.w).toBe(0)
    expect(water.material.uniforms.uUseEdgeFade!.value).toBe(0)
    expect(water.material.uniforms.uPixelWater!.value).toBe(0)
    expect(water.material.fragmentShader).toContain('pixGlint')
    expect(water.material.fragmentShader).toContain('uLanternLights')
    expect(water.material.fragmentShader).toContain('uSnowAmount')
    expect(water.material.fragmentShader).toContain('uPixelWater')
    expect(water.material.fragmentShader).toContain('wBayer4x4')
    expect(water.material.fragmentShader).toContain('floor(vWorldPos.xz * 18.0) / 18.0')

    const pixWater = createBiomeWaterMaterial('lake', '#7de6d5', '#1b6d6e', { isEmbeddedMesh: true, pixelWaterMode: true })
    expect(pixWater.material.uniforms.uPixelWater!.value).toBe(1)
    expect(pixWater.material.fragmentShader).toContain('waveBand')
    expect(pixWater.material.fragmentShader).toContain('pixCaust')
    expect(pixWater.material.fragmentShader).toContain('lotusRim')
    pixWater.dispose()

    const dnCtrl = new Ws3dDayNightController()
    water.update(2.5, dnCtrl.update(0, 0.1, 'night'), 0.85, 0.75)
    expect(water.material.uniforms.uNightFactor!.value).toBeGreaterThan(0.5)
    expect(water.material.uniforms.uSnowAmount!.value).toBeCloseTo(0.75, 3)
    expect(water.material.fragmentShader).toContain('mix(1.0, 0.24, uNightFactor)')
    expect(water.material.fragmentShader).toContain('mix(1.0, 0.28, uNightFactor)')
    expect(water.material.fragmentShader).toContain('mix(1.0, 0.32, uNightFactor)')
    expect(water.material.fragmentShader).toContain('1.0 + distSq * 0.14')
    expect(water.material.fragmentShader).toContain('vec3(0.92, 0.62, 0.26)')
    water.dispose()
  })

  it('prevents night-rain white-out, bevels shallow paving snow seams, and keeps waterfalls and coastal shoals bloom-safe', () => {
    // 1. Night rain keeps overcast fog/sky in deep midnight slate instead of lerping toward bright daytime grey.
    const sun = new THREE.DirectionalLight(0xffffff, 1)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1)
    const bounce = new THREE.DirectionalLight(0xffffff, 1)
    const dn = new Ws3dDayNightController({ sunLight: sun, hemiLight: hemi, bounceLight: bounce })
    const clearNight = dn.update(0, 0.1, 'night', {}, 'clear')
    const clearNightFogLuma = clearNight.fogColor.r * 0.2126 + clearNight.fogColor.g * 0.7152 + clearNight.fogColor.b * 0.0722
    const clearNightHorizonLuma =
      clearNight.skyHorizonColor.r * 0.2126 + clearNight.skyHorizonColor.g * 0.7152 + clearNight.skyHorizonColor.b * 0.0722
    const clearNightHemi = hemi.intensity

    const rainNight = dn.update(0, 0.1, 'night', {}, 'rain')
    const rainNightFogLuma = rainNight.fogColor.r * 0.2126 + rainNight.fogColor.g * 0.7152 + rainNight.fogColor.b * 0.0722
    const rainNightHorizonLuma =
      rainNight.skyHorizonColor.r * 0.2126 + rainNight.skyHorizonColor.g * 0.7152 + rainNight.skyHorizonColor.b * 0.0722
    expect(rainNightFogLuma).toBeLessThan(0.05)
    expect(rainNightFogLuma).toBeLessThan(clearNightFogLuma + 0.02)
    expect(rainNightHorizonLuma).toBeLessThanOrEqual(clearNightHorizonLuma + 0.005)
    expect(hemi.intensity).toBeLessThanOrEqual(clearNightHemi)

    // 2. Waterfall shader keeps rock chute opaque, clears GLB emissive blowout, and renders plunge-pool spray.
    const uniforms = createWs3dShaderUniforms()
    const rockChuteMat = new THREE.MeshStandardMaterial({ name: 'mat_cliff_wet', transparent: true })
    applyWsWaterfallShader(rockChuteMat, uniforms)
    expect(rockChuteMat.transparent).toBe(false)
    expect(rockChuteMat.depthWrite).toBe(true)
    expect(rockChuteMat.customProgramCacheKey()).toContain('ws3d_arch_v2')
    rockChuteMat.dispose()

    const sprayMat = new THREE.MeshStandardMaterial({
      name: 'mat_cascade_spray',
      emissive: new THREE.Color(0.5, 0.55, 0.55),
      opacity: 0.75,
    })
    applyWsWaterfallShader(sprayMat, uniforms)
    expect(sprayMat.emissive.getHex()).toBe(0x000000)
    expect(sprayMat.opacity).toBeLessThanOrEqual(0.4)
    expect(sprayMat.customProgramCacheKey()).toBe('ws3d_waterfall_v1')
    const mockWfShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <emissivemap_fragment>',
    }
    sprayMat.onBeforeCompile(mockWfShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockWfShader.vertexShader).toContain('vWfLocalX = position.x')
    expect(mockWfShader.fragmentShader).toContain('wfPlungeSpray')
    expect(mockWfShader.fragmentShader).toContain('wfGlowAtten')
    expect(mockWfShader.fragmentShader).toContain('uWfHalfWidth')
    expect(mockWfShader.fragmentShader).toContain('wfSideFade')
    expect(mockWfShader.fragmentShader).toContain('wfCrestFade')
    expect(mockWfShader.fragmentShader).toContain('wfPlungeFade')
    sprayMat.dispose()

    // 3. Embedded landscape helper bevels 4.5cm medallion lips (keeping tall risers crisp), tones coastal shoals & foam.
    const pavingGeo = new THREE.BufferGeometry()
    pavingGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([
        0, 3.43, 0, 1, 3.43, 0, 1, 3.475, 0, // 0.045m shallow medallion lip
        0, 2.0, 0, 1, 2.0, 0, 1, 2.35, 0, // 0.35m tall stair riser
      ], 3),
    )
    pavingGeo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute([
        0, 0, 1, 0, 0, 1, 0, 0, 1,
        0, 0, 1, 0, 0, 1, 0, 0, 1,
      ], 3),
    )
    const extTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat)
    const landGroup = new THREE.Group()
    const disposables: { dispose: () => void }[] = []
    const stubScene = { pointLights: [], hearthZones: [], waterPlanes: [] } as unknown as Ws3dWutongScene
    const dtdTheme = PROTO_ZONE_CATALOG.tieu_vien_gia_vien!.biomeTheme

    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0, meshName: 'Island_PavingAndStairs', geometry: pavingGeo, localMatrix: new THREE.Matrix4(),
        baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_cliff' }), embeddedTextures: [],
      },
      landGroup, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex, worldW: 80, worldD: 64,
      sharedUniforms: uniforms, terrainMeshes: [], waterHandles: [], waterAreas: [], disposables,
    })
    const nAttr = pavingGeo.getAttribute('normal') as THREE.BufferAttribute
    expect(nAttr.getY(0)).toBeGreaterThan(0.5)
    expect(nAttr.getY(3)).toBeCloseTo(0, 4)

    const shoalMat = new THREE.MeshStandardMaterial({ name: 'mat_shoal_bed', color: new THREE.Color(0.34, 0.78, 0.72) })
    const foamMat = new THREE.MeshStandardMaterial({
      name: 'mat_sea_foam', emissive: new THREE.Color(0.33, 0.37, 0.37), opacity: 0.76,
    })
    const terrainMeshes: THREE.Mesh[] = []
    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 1, meshName: 'Island_Terrain', geometry: new THREE.PlaneGeometry(4, 4), localMatrix: new THREE.Matrix4(),
        baseMaterial: shoalMat, embeddedTextures: [],
      },
      landGroup, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex, worldW: 80, worldD: 64,
      sharedUniforms: uniforms, terrainMeshes, waterHandles: [], waterAreas: [], disposables,
    })
    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 2, meshName: 'Island_CoastalFoamRing', geometry: new THREE.PlaneGeometry(4, 4), localMatrix: new THREE.Matrix4(),
        baseMaterial: foamMat, embeddedTextures: [],
      },
      landGroup, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex, worldW: 80, worldD: 64,
      sharedUniforms: uniforms, terrainMeshes, waterHandles: [], waterAreas: [], disposables,
    })
    const builtShoalMat = terrainMeshes[0]!.material as THREE.MeshStandardMaterial
    expect(builtShoalMat.color.g).toBeLessThan(0.5)
    const builtFoam = landGroup.getObjectByName('Island_CoastalFoamRing') as THREE.Mesh
    const builtFoamMat = builtFoam.material as THREE.MeshStandardMaterial
    expect(builtFoamMat.emissive.getHex()).toBe(0x000000)
    expect(builtFoamMat.opacity).toBeLessThanOrEqual(0.45)

    // 4. Grass-brick interaction shader sets uSurfaceBlendKind per embedded material name and keeps sparring circle clean.
    const compileSurfaceKind = (mat: THREE.MeshStandardMaterial): { kind: number; frag: string } => {
      const mock = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <begin_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
      }
      mat.onBeforeCompile(mock as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      return { kind: Number(mock.uniforms.uSurfaceBlendKind?.value ?? -1), frag: mock.fragmentShader }
    }
    expect(compileSurfaceKind(builtShoalMat).kind).toBe(0)

    const blendMeshes: THREE.Mesh[] = []
    for (const [idx, matName] of [
      [10, 'mat_turf'],
      [11, 'mat_paving'],
      [12, 'mat_paving_warm'],
      [13, 'mat_cliff'],
    ] as const) {
      buildEmbeddedLandscapePart({
        part: {
          slotIndex: idx, meshName: `Island_${matName}`, geometry: new THREE.PlaneGeometry(4, 4), localMatrix: new THREE.Matrix4(),
          baseMaterial: new THREE.MeshStandardMaterial({ name: matName }), embeddedTextures: [],
        },
        landGroup, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex, worldW: 80, worldD: 64,
        sharedUniforms: uniforms, terrainMeshes: blendMeshes, waterHandles: [], waterAreas: [], disposables,
      })
    }
    const turfCompiled = compileSurfaceKind(blendMeshes[0]!.material as THREE.MeshStandardMaterial)
    const pavingCompiled = compileSurfaceKind(blendMeshes[1]!.material as THREE.MeshStandardMaterial)
    const pavingWarmCompiled = compileSurfaceKind(blendMeshes[2]!.material as THREE.MeshStandardMaterial)
    const cliffCompiled = compileSurfaceKind(blendMeshes[3]!.material as THREE.MeshStandardMaterial)
    expect(turfCompiled.kind).toBe(1)
    expect(pavingCompiled.kind).toBe(2)
    expect(pavingWarmCompiled.kind).toBe(2)
    expect(cliffCompiled.kind).toBe(0)
    expect(pavingCompiled.frag).toContain('uSurfaceBlendKind')
    expect(pavingCompiled.frag).toContain('wsPatinaN')
    expect(pavingCompiled.frag).not.toContain('vec2(4.5, 5.5)')
    expect(pavingCompiled.frag).not.toContain('wsSparClean')
    expect(turfCompiled.frag).toContain('wsApplySeasonalMeadow')
    expect(turfCompiled.frag).toContain('wsSunPatch')
    expect(turfCompiled.frag).toContain('wsLushMoss')
    expect(turfCompiled.frag).not.toContain('wsTurfPix')
    expect(turfCompiled.frag).not.toContain('wsLoamMask')

    for (const d of disposables) d.dispose()
    extTex.dispose()
  })

  it('supports 4-season Du Tien Dao quantized hue remap, NearestFilter Bayer terrain/water, 32x32 seasonal particles, seasonal sun tint, and calm-to-gust envelope', () => {
    // 1. Season weights & foliage kind indices.
    expect(resolveSeasonWeights('spring')).toEqual([1, 0, 0, 0])
    expect(resolveSeasonWeights('summer')).toEqual([0, 1, 0, 0])
    expect(resolveSeasonWeights('autumn')).toEqual([0, 0, 1, 0])
    expect(resolveSeasonWeights('winter')).toEqual([0, 0, 0, 1])
    expect(resolveSeasonFoliageKindIndex('evergreen')).toBe(0)
    expect(resolveSeasonFoliageKindIndex('deciduous_crimson')).toBe(1)
    expect(resolveSeasonFoliageKindIndex('deciduous_gold')).toBe(2)
    expect(resolveSeasonFoliageKindIndex('blossom')).toBe(3)
    expect(resolveSeasonFoliageKindIndex('grass')).toBe(4)
    expect(resolveSeasonFoliageKindIndex('grass_tuft')).toBe(4)

    // 2. Non-deadlocking calm-to-gust envelope + dynamic seasonal gust leaf hues.
    expect(computeEpisodicShaderWind(0.68, 0, 'clear')).toBeCloseTo(0.045, 5)
    expect(computeEpisodicShaderWind(0.68, 0, 'rain')).toBeCloseTo(0.045 + (0.68 * 0.65 - 0.045) * 0.28, 5)
    expect(computeEpisodicShaderWind(0.68, 1, 'clear')).toBeCloseTo(0.68 * 0.65, 5)

    let rngState = 0.25
    const wind = new Ws3dAmbientWindWeather({
      zoneId: 'tieu_vien_gia_vien',
      initialLullSec: 0.4,
      rng: () => { rngState = (rngState + 0.19) % 1; return rngState },
    })
    const focus = new THREE.Vector3(0, 0, 0)
    wind.update(0.1, 0.1, focus, 0.68, 0.25, 0)
    expect(wind.getDiagnostics().phase).toBe('lull')
    expect(wind.getDiagnostics().gustEnvelope01).toBe(0)

    // Step across initial lull into gust peak using base biome wind (0.68 > 0.05 -> never deadlocks).
    let peakEnv = 0
    for (let i = 1; i <= 20; i += 1) {
      wind.update(0.15, 0.1 + i * 0.15, focus, 0.68, 0.25, 0)
      peakEnv = Math.max(peakEnv, wind.getDiagnostics().gustEnvelope01)
    }
    expect(wind.getDiagnostics().phase).toBe('gust')
    expect(peakEnv).toBeGreaterThan(0.6)

    const wrapper = new THREE.Group()
    wrapper.add(wind.root)
    const leafMesh = wind.root.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)!
    const colBefore = new THREE.Color()
    const colAutumn = new THREE.Color()
    const colSpring = new THREE.Color()
    leafMesh.getColorAt(0, colBefore)
    syncAmbientWindSeason(wrapper, 'autumn')
    leafMesh.getColorAt(0, colAutumn)
    syncAmbientWindSeason(wrapper, 'spring')
    leafMesh.getColorAt(0, colSpring)
    expect(colAutumn.equals(colBefore)).toBe(false)
    expect(colSpring.equals(colAutumn)).toBe(false)
    wind.dispose()

    // 3. 32x32 spring blossom petal & 128x128 2x2 botanical autumn leaf atlas + varied instance hues.
    const texDisposables: { dispose: () => void }[] = []
    const petalTex = createBlossomPetalTexture(texDisposables)
    const leafTex = createAutumnLeafTexture(texDisposables)
    const leafData = leafTex.image.data as Uint8Array
    expect((petalTex.image.data as Uint8Array).length).toBe(32 * 32 * 4)
    expect(leafData.length).toBe(128 * 128 * 4)
    expect((petalTex.image.data as Uint8Array)[3]).toBe(0)
    expect(leafData[3]).toBe(0)
    expect((petalTex.image.data as Uint8Array)[(16 * 32 + 16) * 4 + 3]).toBeGreaterThan(200)
    expect(leafData[(96 * 128 + 32) * 4 + 3]).toBeGreaterThan(200)

    const pGeo = new THREE.PlaneGeometry(0.2, 0.2)
    const sGeo = new THREE.PlaneGeometry(0.4, 0.4)
    const pMat = new THREE.MeshBasicMaterial()
    const pMesh = new THREE.InstancedMesh(pGeo, pMat, 160)
    const sMesh = new THREE.InstancedMesh(sGeo, pMat, 16)
    const pool = createWeatherParticlePool(160)
    const dummy = new THREE.Object3D()
    stepWeatherParticleMesh('cherry-blossoms', WEATHER_STYLE_TABLE['cherry-blossoms'], pool, pMesh, sMesh, dummy, 0.016, 1.0, focus, 0.2, 0.1)
    expect(pMat.map).not.toBeNull()
    expect((pMat.map!.image as { width: number }).width).toBe(32)
    const c0 = new THREE.Color(); const c1 = new THREE.Color()
    pMesh.getColorAt(0, c0); pMesh.getColorAt(1, c1)
    expect(c0.equals(c1)).toBe(false)
    stepWeatherParticleMesh('falling-leaves', WEATHER_STYLE_TABLE['falling-leaves'], pool, pMesh, sMesh, dummy, 0.016, 2.0, focus, 0.2, 0.1)
    expect((pMat.map!.image as { width: number }).width).toBe(128)
    const a0 = new THREE.Color()
    pMesh.getColorAt(0, a0)
    expect(a0.equals(c0)).toBe(false)

    // 4. Gentle seasonal daylight tint (summer neutral, autumn warmer, winter cooler, night unchanged).
    const sun = new THREE.DirectionalLight(0xffffff, 1)
    const hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1)
    const bounce = new THREE.DirectionalLight(0xffffff, 1)
    const dn = new Ws3dDayNightController({ sunLight: sun, hemiLight: hemi, bounceLight: bounce })
    dn.setActiveSeason('summer'); dn.update(0, 0.1, 'noon')
    const summerSun = sun.color.clone()
    dn.setActiveSeason('autumn'); dn.update(0, 0.1, 'noon')
    const autumnSun = sun.color.clone()
    dn.setActiveSeason('winter'); dn.update(0, 0.1, 'noon')
    const winterSun = sun.color.clone()
    expect(autumnSun.b).toBeLessThan(summerSun.b)
    expect(winterSun.b).toBeGreaterThan(summerSun.b)

    // 5. Crisp NearestFilter Bayer splat ground + quantized 16.0 px/m 4-season foliage hue remap shader bindings.
    const uniforms = createWs3dShaderUniforms(0.045, 0.25)
    uniforms.uEnableFourSeasons.value = 1
    uniforms.uSmoothGround.value = 0
    updateWs3dShaderUniforms(uniforms, 0.5, 5, dn.update(0, 0.1, 'noon'), 'falling-leaves', 0.442, 0.25, { season: 'autumn' })
    expect(uniforms.uSeasonWeights.value.z).toBeGreaterThan(0.5)

    const splatTex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 4]), 1, 1, THREE.RGBAFormat)
    const dirtTex = new THREE.DataTexture(new Uint8Array([140, 110, 72, 255]), 1, 1, THREE.RGBAFormat)
    const pebbleTex = new THREE.DataTexture(new Uint8Array([120, 118, 112, 255]), 1, 1, THREE.RGBAFormat)
    const extTex = new THREE.DataTexture(new Uint8Array([86, 132, 62, 255]), 1, 1, THREE.RGBAFormat)
    const landGroup = new THREE.Group()
    const terrainMeshes: THREE.Mesh[] = []
    const disposables: { dispose: () => void }[] = []
    const dtdTheme = PROTO_ZONE_CATALOG.tieu_vien_gia_vien!.biomeTheme
    expect(dtdTheme.smoothGroundFilter).toBe(false)
    expect(dtdTheme.enableFourSeasons).toBe(true)
    expect(dtdTheme.pixelWaterMode).toBe(false)
    const stubScene = {
      pointLights: [], hearthZones: [], waterPlanes: [],
      smoothGroundFilter: false, enableFourSeasons: true, pixelWaterMode: true,
      landscape: { smoothGroundFilter: false, enableFourSeasons: true, pixelWaterMode: true, groundRepeatM: 7.0 },
    } as unknown as Ws3dWutongScene
    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0, meshName: 'Island_Terrain', geometry: new THREE.PlaneGeometry(8, 8), localMatrix: new THREE.Matrix4(),
        baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_turf' }), embeddedTextures: [],
      },
      landGroup, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex,
      terrainMaps: { splatTex, dirtTex, pebbleTex, groundRepeatM: 7.0, smoothGround: false, worldOriginX: -60, worldOriginZ: -48, hasLoadedExternalAlbedo: true },
      worldW: 120, worldD: 96, sharedUniforms: uniforms, terrainMeshes, waterHandles: [], waterAreas: [], disposables,
    })
    const groundMat = terrainMeshes[0]!.material as THREE.MeshStandardMaterial
    for (const tex of [groundMat.map!, splatTex, dirtTex, pebbleTex]) {
      expect(tex.minFilter).toBe(THREE.NearestFilter)
      expect(tex.magFilter).toBe(THREE.NearestFilter)
      expect(tex.generateMipmaps).toBe(false)
      expect(tex.anisotropy).toBe(1)
    }
    expect(groundMat.customProgramCacheKey()).toBe('ws3d_terrain_v3_s1_d1_f0_p1')

    const mockGroundShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>',
    }
    groundMat.onBeforeCompile(mockGroundShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect((mockGroundShader.uniforms.uWorldOrigin?.value as THREE.Vector2).x).toBe(-60)
    expect((mockGroundShader.uniforms.uWorldOrigin?.value as THREE.Vector2).y).toBe(-48)
    expect((mockGroundShader.uniforms.uSplatSize?.value as THREE.Vector2).x).toBe(1)
    expect(mockGroundShader.uniforms.uSmoothGround?.value).toBe(0)
    expect(mockGroundShader.fragmentShader).toContain('uSplatSize')
    expect(mockGroundShader.fragmentShader).toContain('spCoord')
    expect(mockGroundShader.fragmentShader).toContain('wsApplySeasonalMeadow')
    expect(mockGroundShader.fragmentShader).toContain('wsWorldBayer')
    expect(mockGroundShader.fragmentShader).not.toContain('step(wsSnowBayer')
    expect(mockGroundShader.fragmentShader).not.toContain('wsSplatBayer')
    expect(mockGroundShader.fragmentShader).not.toContain('wildHit')
    expect(mockGroundShader.fragmentShader).toContain('floor(worldXZ * 16.0) / 16.0')
    expect(mockGroundShader.fragmentShader).toContain('floor(vWsWorldPos.xz * 16.0) / 16.0')
    expect(mockGroundShader.fragmentShader).toContain('uSmoothGround')

    const mapleMat = new THREE.MeshStandardMaterial()
    applyWsArchShader(mapleMat, uniforms, null, { foliageSway: 0.1, isFoliage: true, seasonFoliageKind: 'deciduous_crimson' })
    const mockMapleShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
    }
    mapleMat.onBeforeCompile(mockMapleShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockMapleShader.uniforms.uSeasonKind?.value).toBe(1)
    expect(mockMapleShader.uniforms.uEnableFourSeasons?.value).toBe(1)
    expect(mockMapleShader.uniforms.uSmoothGround?.value).toBe(0)
    expect(mockMapleShader.fragmentShader).toContain('wsRemapHue')
    expect(mockMapleShader.fragmentShader).toContain('wsSelectSeasonColor')
    expect(mockMapleShader.fragmentShader).toContain('floor(vWsWorldPos * 4.0) / 4.0')
    expect(mockMapleShader.fragmentShader).toContain('floor(vWsWorldPos.xz * 16.0) / 16.0')
    expect(mockMapleShader.fragmentShader).toContain('if (!gl_FrontFacing && vWorldNormal.y > 0.35)')
    expect(mockMapleShader.fragmentShader).toContain('wsSnowMask * (uSmoothGround > 0.5 ? 0.68 : 0.72)')
    expect(mockMapleShader.fragmentShader).toContain('diffuseColor.rgb *= uSeasonFoliageTint')

    // Emissive window/brazier glow clamps cleanly on 4-season Du Tien Dao while preserving legacy uNightGlow elsewhere.
    const windowMat = new THREE.MeshStandardMaterial()
    applyWsArchShader(windowMat, uniforms, null, { foliageSway: 0, isFoliage: false, hasEmissiveMap: true })
    const mockWindowShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',
    }
    windowMat.onBeforeCompile(mockWindowShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockWindowShader.fragmentShader).toContain('min(uNightGlow, 1.55)')
    expect(mockWindowShader.fragmentShader).toContain('min(totalEmissiveRadiance, vec3(0.92, 0.72, 0.42))')
    expect(mockWindowShader.uniforms.uAllowSnowWake).toBeUndefined()
    expect(mockGroundShader.uniforms.uAllowSnowWake).toBeUndefined()
    expect(mockGroundShader.fragmentShader).not.toContain('wsTrough')
    expect(mockGroundShader.fragmentShader).not.toContain('uAllowSnowWake')
    expect(mockGroundShader.fragmentShader).toContain('wsMeadowPatchField')
    expect(mockGroundShader.fragmentShader).toContain('wsRoadEdge')
    expect(mockGroundShader.fragmentShader).toContain('wsShoreEdge')
    expect(mockGroundShader.fragmentShader).toContain('uSecondaryTurfTex')
    expect(mockGroundShader.fragmentShader).toContain('wsDriftNoise')
    expect(mockGroundShader.fragmentShader).toContain('wsSnowResistance')
    expect(mockGroundShader.fragmentShader).toContain('wsThawCollar')
    expect(mockGroundShader.fragmentShader).toContain('wsMeltPuddle')
    expect(mockGroundShader.fragmentShader).toContain('uHearthPositions')
    expect(mockGroundShader.fragmentShader).toContain('wsSnowMask * (uSmoothGround > 0.5 ? 0.88 : 0.94)')
    expect(mockMapleShader.fragmentShader).toContain('wsNoise3D')
    expect(mockMapleShader.fragmentShader).toContain('wsCanopyMask * wsCrownTop')
    expect(mockMapleShader.fragmentShader).toContain('smoothstep(0.16, 0.64, vWsNormH)')
    expect(mockMapleShader.fragmentShader).toContain('wsWarmLeafMask')
    expect(mockMapleShader.fragmentShader).toContain('wsSeasonLeafMask')
    expect(mockMapleShader.fragmentShader).toContain('wsLeafMask * smoothstep(0.24, 0.78, vWsNormH)')
    expect(mockMapleShader.fragmentShader).toContain('smoothstep(0.26, 0.58, wsNormY)')
    expect(mockMapleShader.fragmentShader).toContain('wsSnowDepth')
    expect(mockMapleShader.fragmentShader).toContain('wsNoise3D(wsSnowXYZ * 0.48)')
    expect(mockMapleShader.fragmentShader).toContain('wsCliffMoss')
    expect(mockMapleShader.fragmentShader).toContain('wsComputeShelterMask')
    windowMat.dispose()

    // Verify Gate 10 snow profiles, interactive grass arc-bend, waterfall renderOrder = 4, and cottage under-eave shelter boxes.
    const snowProfiles = new Map<string, number>()
    const testDisposables: { dispose: () => void }[] = []
    const dummyGeo = new THREE.BoxGeometry(2, 5, 2)
    dummyGeo.translate(0, 2.5, 0)
    const dummyPart = { slotIndex: 0, geometry: dummyGeo, localMatrix: new THREE.Matrix4(), baseMaterial: new THREE.MeshStandardMaterial(), embeddedTextures: [] }
    const meshCases = [
      ['dtd_tree_maple', { glb: 'meshes/dtd_tree_maple.glb', category: 'foliage', isFoliage: true, windSway: 0.3 }],
      ['dtd_tree_ginkgo', { glb: 'meshes/dtd_tree_ginkgo.glb', category: 'foliage', isFoliage: true, windSway: 0.3 }],
      ['dtd_tree_peach_blossom', { glb: 'meshes/dtd_tree_peach_blossom.glb', category: 'foliage', isFoliage: true, windSway: 0.3 }],
      ['gh_planter_ginkgo', { glb: 'meshes/gh_planter_ginkgo.glb', category: 'foliage', isFoliage: true, windSway: 0.22 }],
      ['gh_planter_peach', { glb: 'meshes/gh_planter_peach.glb', category: 'foliage', isFoliage: true, windSway: 0.22 }],
      ['gh_planter_pine', { glb: 'meshes/gh_planter_pine.glb', category: 'foliage', isFoliage: true, windSway: 0.22 }],
      ['gh_planter_willow', { glb: 'meshes/gh_planter_willow.glb', category: 'foliage', isFoliage: true, windSway: 0.26 }],
      ['gh_planter_bamboo', { glb: 'meshes/gh_planter_bamboo.glb', category: 'foliage', isFoliage: true, windSway: 0.26 }],
      ['dtd_azalea_shrub', { glb: 'meshes/dtd_azalea_shrub.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 0.22 }],
      ['cm_foliage_bamboo_cluster', { glb: 'meshes/cm_foliage_bamboo_cluster.glb', category: 'foliage', isFoliage: true, windSway: 0.4 }],
      ['dtd_shore_reeds', { glb: 'meshes/dtd_shore_reeds.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 0.34 }],
      ['dtd_cliff_wall_large', { glb: 'meshes/dtd_cliff_wall_large.glb', category: 'rock', isFoliage: false, windSway: 0 }],
      ['dtd_grass_tuft', { glb: 'meshes/dtd_grass_tuft.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 0.24 }],
    ] as const
    for (const [id, def] of meshCases) {
      const built = createProtoPartMaterial(dummyPart, def, uniforms, { fadeUniform: null, isFoliage: def.isFoliage, forceDoubleSide: false }, testDisposables)
      snowProfiles.set(id, Number(built.material.userData.ws3dSnowProfile))
    }
    const planterBasePart = { slotIndex: 0, geometry: dummyGeo, localMatrix: new THREE.Matrix4(), baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_gh_bluestone' }), embeddedTextures: [] }
    const planterBaseBuilt = createProtoPartMaterial(
      planterBasePart,
      { glb: 'meshes/gh_planter_ginkgo.glb', category: 'foliage', isFoliage: true, windSway: 0.22 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false },
      testDisposables,
    )
    expect(planterBaseBuilt.material.userData.ws3dSnowProfile).toBe(WS3D_SNOW_PROFILE.TERRAIN_SOLID)
    expect(snowProfiles.get('dtd_tree_maple')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('dtd_tree_ginkgo')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('dtd_tree_peach_blossom')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('gh_planter_ginkgo')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('gh_planter_peach')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('gh_planter_pine')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('gh_planter_willow')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('gh_planter_bamboo')).toBe(WS3D_SNOW_PROFILE.BAMBOO_REED)
    expect(snowProfiles.get('dtd_azalea_shrub')).toBe(WS3D_SNOW_PROFILE.CANOPY_FOLIAGE)
    expect(snowProfiles.get('cm_foliage_bamboo_cluster')).toBe(WS3D_SNOW_PROFILE.BAMBOO_REED)
    expect(snowProfiles.get('dtd_shore_reeds')).toBe(WS3D_SNOW_PROFILE.BAMBOO_REED)
    expect(snowProfiles.get('dtd_cliff_wall_large')).toBe(WS3D_SNOW_PROFILE.CLIFF_ROCK)
    expect(snowProfiles.get('dtd_grass_tuft')).toBe(WS3D_SNOW_PROFILE.TERRAIN_SOLID)

    const tuftBuilt = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/dtd_grass_tuft.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true, windSway: 0.24 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false },
      testDisposables,
    )
    const mockTuftVert = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
    }
    tuftBuilt.material.onBeforeCompile(mockTuftVert as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockTuftVert.vertexShader).toContain('wsPivot')
    expect(mockTuftVert.vertexShader).toContain('sin( wsPushMag )')
    expect(mockTuftVert.vertexShader).toContain('1.0 - cos( wsPushMag )')

    const cottageGeo = new THREE.BoxGeometry(7.48, 5.0, 5.34)
    cottageGeo.translate(0, 2.5, 0)
    const wfGeo = new THREE.BoxGeometry(4.1, 8.83, 1.0)
    wfGeo.translate(0, 4.415, 0)
    const bank = new Map([
      ['dtd_rural_cottage', [{ slotIndex: 0, geometry: cottageGeo, localMatrix: new THREE.Matrix4(), baseMaterial: new THREE.MeshStandardMaterial({ name: 'Mat_DtdRuralCottage' }), embeddedTextures: [] }]],
      ['dtd_waterfall_cascade', [{ slotIndex: 0, geometry: wfGeo, localMatrix: new THREE.Matrix4(), baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_cascade_main' }), embeddedTextures: [] }]],
    ])
    const staticRoot = new THREE.Group()
    buildProtoStaticActors({
      root: staticRoot,
      scene: {
        ...stubScene,
        meshes: {
          dtd_rural_cottage: { glb: 'meshes/dtd_rural_cottage.glb', category: 'building', isFoliage: false, windSway: 0 },
          dtd_waterfall_cascade: { glb: 'meshes/dtd_waterfall_cascade.glb', category: 'water', isWaterfall: true, isFoliage: false, windSway: 0 },
        },
        staticActors: [
          { id: 'RuralCottage_Homestead', meshSlot: 'dtd_rural_cottage', pos: [6.5, 3.72, -15.5], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
          { id: 'Waterfall_NorthCleft', meshSlot: 'dtd_waterfall_cascade', pos: [-6.5, -0.1, -20.8], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        ],
        instancedBatches: [],
      } as unknown as Ws3dWutongScene,
      meshBank: bank, overrideTextures: new Map(), depthMatCache: new Map(),
      sharedUniforms: uniforms, terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables: testDisposables,
    })
    expect(uniforms.uShelterBoxMin.value[0]!.w).toBe(1)
    expect(uniforms.uShelterBoxMax.value[0]!.y).toBeLessThan(6.1)
    expect(uniforms.uShelterBoxMax.value[0]!.y).toBeGreaterThan(5.0)
    const wfObj = staticRoot.getObjectByName('Waterfall_NorthCleft')?.children[0] as THREE.Mesh | undefined
    expect(wfObj?.renderOrder).toBe(4)

    // Elevated split-primitive pine canopy cap (Y=3.34..4.64) normalizes snow bounds against ground origin while keeping primitive sway span.
    const pineCapGeo = new THREE.BoxGeometry(2.0, 1.3, 2.0)
    pineCapGeo.translate(0, 3.99, 0)
    const pineCapBuilt = createProtoPartMaterial(
      { slotIndex: 1, geometry: pineCapGeo, localMatrix: new THREE.Matrix4(), baseMaterial: new THREE.MeshStandardMaterial(), embeddedTextures: [] },
      { glb: 'meshes/cm_foliage_pine_ancient_a.glb', category: 'foliage', isFoliage: true, windSway: 0.25 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false },
      testDisposables,
    )
    const mockPineCapShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
    }
    pineCapBuilt.material.onBeforeCompile(mockPineCapShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockPineCapShader.uniforms.uBoundsMinY?.value).toBe(0)
    expect(mockPineCapShader.uniforms.uBoundsSpanY?.value).toBeCloseTo(4.64, 4)
    expect(mockPineCapShader.uniforms.uSwayHeightM?.value).toBeCloseTo(1.3, 4)

    // Bind secondaryTurfTex on embedded terrain and verify full Three.js ShaderLib.standard + sampleMeadowPatchCpu integrity.
    const secondaryTurfTex = new THREE.DataTexture(new Uint8Array([72, 94, 48, 255]), 1, 1, THREE.RGBAFormat)
    const landGroupSec = new THREE.Group()
    const terrainMeshesSec: THREE.Mesh[] = []
    buildEmbeddedLandscapePart({
      part: {
        slotIndex: 0, meshName: 'Island_Terrain_Sec', geometry: new THREE.PlaneGeometry(8, 8), localMatrix: new THREE.Matrix4(),
        baseMaterial: new THREE.MeshStandardMaterial({ name: 'mat_turf' }), embeddedTextures: [],
      },
      landGroup: landGroupSec, scene: stubScene, theme: dtdTheme, externalAlbedo: extTex,
      terrainMaps: {
        splatTex, dirtTex, pebbleTex, secondaryTurfTex,
        groundRepeatM: 7.0, smoothGround: false, worldOriginX: -60, worldOriginZ: -48, hasLoadedExternalAlbedo: true,
      },
      worldW: 120, worldD: 96, sharedUniforms: uniforms, terrainMeshes: terrainMeshesSec, waterHandles: [], waterAreas: [], disposables: testDisposables,
    })
    const groundMatSec = terrainMeshesSec[0]!.material as THREE.MeshStandardMaterial
    expect(groundMatSec.customProgramCacheKey()).toBe('ws3d_terrain_v3_s1_d1_f0_p1_st1')
    expect(secondaryTurfTex.minFilter).toBe(THREE.NearestFilter)
    expect(secondaryTurfTex.magFilter).toBe(THREE.NearestFilter)
    expect(secondaryTurfTex.generateMipmaps).toBe(false)

    const realGroundShader = {
      uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms) as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    }
    groundMatSec.onBeforeCompile(realGroundShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(realGroundShader.uniforms.uHasSecondaryTurf?.value).toBe(1)
    expect(realGroundShader.uniforms.uSecondaryTurfTex?.value).toBe(secondaryTurfTex)
    expect(realGroundShader.vertexShader).toContain('varying vec3 vWsWorldPos;')
    expect(realGroundShader.vertexShader).toContain('vWsWorldPos = ')
    expect(realGroundShader.fragmentShader).toContain('wsMeadowPatchField')
    expect(realGroundShader.fragmentShader).toContain('wsClearingMix')
    expect(realGroundShader.fragmentShader).toContain('wsRoadEdge')
    expect(realGroundShader.fragmentShader).toContain('wsShoreEdge')
    expect(realGroundShader.fragmentShader).toContain('roughnessFactor')
    expect(realGroundShader.fragmentShader).not.toContain('wsTrough')

    const realMapleShader = {
      uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.standard.uniforms) as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    }
    mapleMat.onBeforeCompile(realMapleShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(realMapleShader.vertexShader).toContain('varying vec3 vWsWorldPos;')
    expect(realMapleShader.fragmentShader).toContain('wsSelectSeasonColor')
    expect(realMapleShader.fragmentShader).toContain('if (!gl_FrontFacing && vWorldNormal.y > 0.35)')
    expect(realMapleShader.fragmentShader).toContain('roughnessFactor')
    expect(realMapleShader.fragmentShader).not.toContain('wsTrough')
    expect(realMapleShader.fragmentShader).not.toContain('uAllowSnowWake')

    expect(sampleMeadowPatchCpu(12.34, -5.67)).toBe(sampleMeadowPatchCpu(12.34, -5.67))
    let patchMin = 1
    let patchMax = 0
    for (let px = -30; px <= 30; px += 3.5) {
      for (let pz = -24; pz <= 24; pz += 3.5) {
        const val = sampleMeadowPatchCpu(px, pz)
        expect(val).toBeGreaterThanOrEqual(0)
        expect(val).toBeLessThanOrEqual(1)
        patchMin = Math.min(patchMin, val)
        patchMax = Math.max(patchMax, val)
      }
    }
    expect(patchMax - patchMin).toBeGreaterThan(0.35)
    secondaryTurfTex.dispose()
    terrainMeshesSec[0]!.geometry.dispose()

    dummyGeo.dispose(); cottageGeo.dispose(); wfGeo.dispose(); pineCapGeo.dispose()
    for (const d of testDisposables) d.dispose()

    mapleMat.dispose(); pGeo.dispose(); sGeo.dispose(); pMat.dispose()
    splatTex.dispose(); dirtTex.dispose(); pebbleTex.dispose(); extTex.dispose()
    for (const d of [...disposables, ...texDisposables]) d.dispose()
  })

  it('removes screen-space sunbeams, pushes far mist past 58m, locks foliage crown lighting to world space, removes grass dome shrink, and tags ground cover', () => {
    // 1. OpticalBokehDofPass order, clean grading, wide +/-11m DoF, far fog > 58m, and ZERO screen-space sunbeams.
    const hwRenderer = {
      getPixelRatio: () => 1,
      setPixelRatio: () => undefined,
      getSize: (t: THREE.Vector2) => t.set(1280, 720),
      getDrawingBufferSize: (t: THREE.Vector2) => t.set(1280, 720),
      shadowMap: { enabled: true, needsUpdate: false },
      capabilities: { isWebGL2: true, maxTextureSize: 4096 },
    } as unknown as THREE.WebGLRenderer
    const scene = new THREE.Scene()
    const cam = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 340)
    cam.position.set(0, 12, 30)
    cam.lookAt(0, 1.2, 0)
    const pipeline = new Ws3dPostPipeline(hwRenderer, scene, cam, 1280, 720)
    const order = pipeline.getPassOrder()
    const bloomIdx = order.indexOf('UnrealBloomPass')
    const dofIdx = order.indexOf('OpticalBokehDofPass')
    const outIdx = order.indexOf('OutputPass')
    expect(bloomIdx).toBe(1)
    expect(dofIdx).toBe(2)
    expect(outIdx).toBe(3)

    const passes = (pipeline as unknown as {
      hdrTarget: THREE.WebGLRenderTarget
      rtNoDepth: THREE.WebGLRenderTarget
      composer: {
        readBuffer: THREE.WebGLRenderTarget
        writeBuffer: THREE.WebGLRenderTarget
        passes: Array<{
          material?: THREE.ShaderMaterial
          render: (r: THREE.WebGLRenderer, w: THREE.WebGLRenderTarget, rb: THREE.WebGLRenderTarget) => void
        }>
      }
    }).composer.passes
    const dofFrag = passes[dofIdx]?.material?.fragmentShader ?? ''
    expect(dofFrag).not.toContain('applyVolumetricSunbeams')
    expect(dofFrag).not.toContain('uSunbeamIntensity')
    expect(dofFrag).not.toContain('grSnoise')
    expect(dofFrag).not.toContain('sunAnchor')
    expect(dofFrag).toContain('uFocusDist - 11.0')
    expect(dofFrag).toContain('uFocusDist + 11.0')
    expect(dofFrag).toContain('centerFarCoc * 4.8')
    expect(dofFrag).not.toContain('pow(max(c, vec3(1e-4)), vec3(midExp))')
    expect(dofFrag).not.toContain('vec3(1.0 - 0.24 * shadowMask')
    expect(WS3D_FOG_START_M).toBeGreaterThan(58)

    // Regression: single depth buffer (hdrTarget has depth, rtNoDepth does not) and zero WebGL2 feedback loop in OpticalBokehDofPass.
    const internalComposer = (pipeline as unknown as {
      hdrTarget: THREE.WebGLRenderTarget
      rtNoDepth: THREE.WebGLRenderTarget
      composer: { readBuffer: THREE.WebGLRenderTarget; writeBuffer: THREE.WebGLRenderTarget }
    })
    let activeRt: THREE.WebGLRenderTarget | null = null
    const dofTargets: Array<THREE.WebGLRenderTarget | null> = []
    const passRendererStub = {
      setRenderTarget: (rt: THREE.WebGLRenderTarget | null) => { activeRt = rt },
      clear: () => undefined,
      render: () => { dofTargets.push(activeRt) },
    } as unknown as THREE.WebGLRenderer
    const sceneRt = internalComposer.hdrTarget
    const outRt = internalComposer.rtNoDepth
    expect(sceneRt.depthTexture).toBeTruthy()
    expect(outRt.depthTexture ?? null).toBeNull()
    expect(outRt).not.toBe(sceneRt)
    const dofUniforms = (passes[dofIdx] as unknown as { uniforms: Record<string, THREE.IUniform> }).uniforms
    dofTargets.length = 0
    passes[dofIdx]!.render(passRendererStub, outRt, sceneRt)
    expect(dofUniforms.tDepth?.value).toBe(sceneRt.depthTexture)
    expect(dofTargets.length).toBe(1)
    expect(dofTargets[0]).toBe(outRt)
    expect(dofTargets[0]?.depthTexture ?? null).toBeNull()

    // 2. Oblique 34-38 deg noon sun, opposite-side bounceLight, and updateAtmosphere rain/night fade.
    const lights = createWs3dSceneLights(scene)
    expect(lights.bounceLight.position.x).toBeLessThan(0)
    expect(lights.bounceLight.position.z).toBeLessThan(0)

    const dn = new Ws3dDayNightController({
      scene, sunLight: lights.sunLight, hemiLight: lights.hemiLight, bounceLight: lights.bounceLight,
    })
    const noonClear = dn.update(0, 0.1, 'noon', {}, 'clear')
    const noonElevDeg = THREE.MathUtils.radToDeg(Math.asin(noonClear.sunDir.y))
    expect(noonElevDeg).toBeGreaterThanOrEqual(34)
    expect(noonElevDeg).toBeLessThanOrEqual(38)
    expect(lights.bounceLight.position.x * noonClear.sunDir.x).toBeLessThan(0)
    expect(lights.bounceLight.position.z * noonClear.sunDir.z).toBeLessThan(0)

    pipeline.updateAtmosphere(3.2, noonClear, cam, 'clear')
    expect(Number(dofUniforms.uFogStartM?.value)).toBeGreaterThan(58)
    pipeline.dispose()

    // 3. Foliage wrap-diffuse, shadeLift, top rim, backface fix, reflectance lift, and Summer/Autumn palette swap.
    const uniforms = createWs3dShaderUniforms()
    updateWs3dShaderUniforms(uniforms, 0.1, 1.0, noonClear, 'clear', 0.4, 0.25, { season: 'summer' })
    expect(uniforms.uSunDir.value.distanceTo(noonClear.sunDir)).toBeLessThan(1e-4)

    const disposables: { dispose: () => void }[] = []
    const dummyGeo = new THREE.BoxGeometry(2, 4, 2)
    dummyGeo.translate(0, 2, 0)
    const dummyPart = {
      slotIndex: 0, geometry: dummyGeo, localMatrix: new THREE.Matrix4(),
      baseMaterial: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), embeddedTextures: [],
    }
    const compileFullShader = (mat: THREE.MeshStandardMaterial) => {
      const mock = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>\n#include <lights_fragment_end>',
      }
      mat.onBeforeCompile(mock as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      return mock
    }

    const pineBuilt = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/cm_foliage_pine_ancient_b.glb', category: 'foliage', isFoliage: true, windSway: 0.28 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: 'cm_foliage_pine_ancient_b' },
      disposables,
    )
    const pineShader = compileFullShader(pineBuilt.material)
    expect(Number(pineShader.uniforms.uAlbedoLift?.value)).toBeGreaterThanOrEqual(1.35)
    expect(pineShader.fragmentShader).toContain('wsWrapNL')
    expect(pineShader.fragmentShader).toContain('wsShadeLift')
    expect(pineShader.fragmentShader).toContain('wsRimMask')
    expect(pineShader.fragmentShader).toContain('wsCrownUp')
    expect(pineShader.fragmentShader).toContain('vWorldNormal.y')
    expect(pineShader.fragmentShader).toContain('if (!receiveShadow)')
    expect(pineShader.fragmentShader).not.toContain('#ifndef USE_SHADOWMAP')
    expect(pineShader.fragmentShader).toContain('wsRimMask * 0.24 * RECIPROCAL_PI')
    expect(pineShader.fragmentShader).not.toContain('geometryViewDir')
    expect(pineShader.fragmentShader).not.toContain('wsRimFresnel')
    expect(pineShader.fragmentShader).toContain('dot(vWorldNormal, uSunDir) > 0.0')

    // Grass carpet preserves uniform world-space height without camera-centered tall-grass dome shrink.
    const grassSplat = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 2, 2, THREE.RGBAFormat)
    const grassHf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -6, maxX: 6, minZ: -6, maxZ: 6, cols: 5, rows: 5, cellSizeM: 3, heights: Array(25).fill(1.0), walkable: Array(25).fill(1),
    }))
    const grassScene = ws3dWutongSceneSchema.parse({
      schemaVersion: '1.0.0-ws3d-wutong-proto', sourceMap: 'du_tien_dao', originOffsetM: [0, 0, 0],
      boundsM: { minX: -6, maxX: 6, minZ: -6, maxZ: 6, minY: -1, maxY: 6 },
      landscape: { glb: 'l.glb', albedoTexture: 'a.png', heightfieldUrl: 'h.json' },
      anchors: { spawn: [0, 0, 0], worldScalePxPerMeter: 46, playableBoundsM: { minX: -6, maxX: 6, minZ: -6, maxZ: 6 }, npcs: [], portals: [], gatherNodes: [], shrine: [0, 0, 0] },
      meshes: {}, staticActors: [], instancedBatches: [], waterPlanes: [], pointLights: [], hearthZones: [],
    })
    const grassRoot = new THREE.Group()
    const grassCarpet = buildWs3dGrassCarpet({ root: grassRoot, scene: grassScene, heightfield: grassHf, splatTex: grassSplat, grassAlbedoTex: null, groundRepeatM: 4, sharedUniforms: uniforms, disposables })
    const grassTile = grassCarpet?.children.find((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
    expect(grassTile).toBeDefined()
    const grassMock = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>',
    }
    ;(grassTile!.material as THREE.Material).onBeforeCompile(grassMock as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(grassMock.vertexShader).not.toContain('wsCamGrassD')
    expect(grassMock.vertexShader).not.toContain('smoothstep(28.0, 42.0')
    grassSplat.dispose()
    expect(pineShader.fragmentShader).toContain('suGold')
    expect(pineShader.fragmentShader).toContain('vec3(0.42, 0.34, 0.085)')
    expect(pineShader.fragmentShader).toContain('vec3(0.74, 0.50, 0.095)')
    expect(pineShader.fragmentShader).toContain('auSoilMid')

    const cliffBuilt = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/dtd_cliff_wall_large.glb', category: 'rock', isFoliage: false, windSway: 0 },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: false, meshSlot: 'dtd_cliff_wall_large' },
      disposables,
    )
    const cliffShader = compileFullShader(cliffBuilt.material)
    expect(Number(cliffShader.uniforms.uAlbedoLift?.value)).toBeGreaterThanOrEqual(1.30)
    expect(cliffShader.fragmentShader).not.toContain('wsWrapNL')

    // 4. Critical homonym fix (*zhuzi* pillars excluded from foliage while SM_zhuzi* bamboo stays foliage) & ground-cover tags.
    expect(isProtoMeshTrueFoliage('SM_mjsz_shizhuzi001', { glb: 'meshes/SM_mjsz_shizhuzi001.glb', category: 'foliage', isFoliage: true })).toBe(false)
    expect(isProtoMeshTrueFoliage('SM_wds_weilan_zhuzi001', { glb: 'meshes/SM_wds_weilan_zhuzi001.glb', category: 'foliage', isFoliage: true })).toBe(false)
    expect(isProtoMeshTrueFoliage('SM_zhuzi001', { glb: 'meshes/SM_zhuzi001.glb', category: 'foliage', isFoliage: true })).toBe(true)

    expect(resolveProtoGroundCoverClass('dtd_grass_tuft', { glb: 'meshes/dtd_grass_tuft.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true })).toBe(WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS)
    expect(resolveProtoGroundCoverClass('SM_zacao001', { glb: 'meshes/SM_zacao001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS)
    expect(resolveProtoGroundCoverClass('SM_changzacao001', { glb: 'meshes/SM_changzacao001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS)
    expect(resolveProtoGroundCoverClass('SM_HD_Huacao017', { glb: 'meshes/SM_HD_Huacao017.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS)
    expect(resolveProtoGroundCoverClass('dtd_wildflower_tuft', { glb: 'meshes/dtd_wildflower_tuft.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_SUMMER_FLOWER)
    expect(resolveProtoGroundCoverClass('cm_wildflower_reed_a', { glb: 'meshes/cm_wildflower_reed_a.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_SUMMER_FLOWER)
    expect(resolveProtoGroundCoverClass('dtd_spring_rapeseed_patch', { glb: 'meshes/dtd_spring_rapeseed_patch.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('dtd_azalea_shrub', { glb: 'meshes/dtd_azalea_shrub.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_Flower_11', { glb: 'meshes/SM_Flower_11.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_huacong000', { glb: 'meshes/SM_huacong000.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_zhizihua001', { glb: 'meshes/SM_zhizihua001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_shisuan001', { glb: 'meshes/SM_shisuan001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_silan001', { glb: 'meshes/SM_silan001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_jialianqiao001', { glb: 'meshes/SM_jialianqiao001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_juhua001', { glb: 'meshes/SM_juhua001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_zihuadiding001', { glb: 'meshes/SM_zihuadiding001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_HD_Huacao021', { glb: 'meshes/SM_HD_Huacao021.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_NJ_huacao043', { glb: 'meshes/SM_NJ_huacao043.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('SM_NJ_Yvlinzhiwu062', { glb: 'meshes/SM_NJ_Yvlinzhiwu062.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_FLOWER)
    expect(resolveProtoGroundCoverClass('dtd_petal_ground', { glb: 'meshes/dtd_petal_ground.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: false })).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_PETAL)
    expect(resolveProtoGroundCoverClass('dtd_shore_reeds', { glb: 'meshes/dtd_shore_reeds.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true })).toBe(WS3D_GROUND_COVER_CLASSES.SHORE_REED)
    expect(resolveProtoGroundCoverClass('SM_Grass_14', { glb: 'meshes/SM_Grass_14.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SHORE_REED)
    expect(resolveProtoGroundCoverClass('dtd_tall_grass_plume', { glb: 'meshes/dtd_tall_grass_plume.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SHORE_REED)
    expect(resolveProtoGroundCoverClass('SM_tianyeshuisu001', { glb: 'meshes/SM_tianyeshuisu001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SHORE_REED)
    expect(resolveProtoGroundCoverClass('SM_lvseluwei001', { glb: 'meshes/SM_lvseluwei001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.SHORE_REED)
    expect(resolveProtoGroundCoverClass('dtd_fern_cluster', { glb: 'meshes/dtd_fern_cluster.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: true })).toBe(WS3D_GROUND_COVER_CLASSES.FERN)
    expect(resolveProtoGroundCoverClass('SM_HD_Huacao001', { glb: 'meshes/SM_HD_Huacao001.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.FERN)
    expect(resolveProtoGroundCoverClass('SM_NJ_huacao028', { glb: 'meshes/SM_NJ_huacao028.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.FERN)
    expect(resolveProtoGroundCoverClass('SM_NJ_Yvlinzhiwu009', { glb: 'meshes/SM_NJ_Yvlinzhiwu009.glb', category: 'foliage', isFoliage: true })).toBe(WS3D_GROUND_COVER_CLASSES.FERN)
    expect(resolveProtoGroundCoverClass('SM_JN_heye001', { glb: 'meshes/SM_JN_heye001.glb', category: 'foliage', isFoliage: true })).toBeNull()
    expect(resolveProtoGroundCoverClass('cm_hanging_cliff_vines', { glb: 'meshes/cm_hanging_cliff_vines.glb', category: 'foliage', isFoliage: true, isInteractiveGrass: false })).toBe(WS3D_GROUND_COVER_CLASSES.HANGING_VINE)

    const pillarBuilt = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/SM_mjsz_shizhuzi001.glb', category: 'foliage', isFoliage: true, windSway: 0.3 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: 'SM_mjsz_shizhuzi001' },
      disposables,
    )
    expect(pillarBuilt.material.userData.ws3dSwayAmp).toBe(0)
    expect(pillarBuilt.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.groundCoverClass]).toBeNull()

    const vineBuilt = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/cm_hanging_cliff_vines.glb', category: 'foliage', isFoliage: true, castShadow: false, windSway: 0.34 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: 'cm_hanging_cliff_vines' },
      disposables,
    )
    expect(vineBuilt.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.isLowGroundCover]).toBeUndefined()
    expect(vineBuilt.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.groundCoverClass]).toBe(WS3D_GROUND_COVER_CLASSES.HANGING_VINE)

    const actorRoot = new THREE.Group()
    const meshBank = new Map([
      ['dtd_tree_maple', [dummyPart]],
      ['dtd_wildflower_tuft', [dummyPart]],
      ['cm_hanging_cliff_vines', [dummyPart]],
      ['SM_mjsz_shizhuzi001', [dummyPart]],
      ['SM_wds_weilan_zhuzi001', [dummyPart]],
      ['SM_zhuzi001', [dummyPart]],
    ])
    const mockScene = {
      boundsM: { minX: -40, maxX: 40, minZ: -40, maxZ: 40, minY: 0, maxY: 10 },
      meshes: {
        dtd_tree_maple: { glb: 'meshes/dtd_tree_maple.glb', category: 'foliage', isFoliage: true, castShadow: true, windSway: 0.3 },
        dtd_wildflower_tuft: { glb: 'meshes/dtd_wildflower_tuft.glb', category: 'foliage', isFoliage: true, castShadow: false, isInteractiveGrass: true, windSway: 0.25 },
        cm_hanging_cliff_vines: { glb: 'meshes/cm_hanging_cliff_vines.glb', category: 'foliage', isFoliage: true, castShadow: false, isInteractiveGrass: false, windSway: 0.34 },
        SM_mjsz_shizhuzi001: { glb: 'meshes/SM_mjsz_shizhuzi001.glb', category: 'foliage', isFoliage: true, castShadow: true, windSway: 0.1 },
        SM_wds_weilan_zhuzi001: { glb: 'meshes/SM_wds_weilan_zhuzi001.glb', category: 'foliage', isFoliage: true, castShadow: true, windSway: 0.1 },
        SM_zhuzi001: { glb: 'meshes/SM_zhuzi001.glb', category: 'foliage', isFoliage: true, castShadow: true, windSway: 0.3 },
      },
      staticActors: [
        { id: 'Maple_Single', meshSlot: 'dtd_tree_maple', pos: [0, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Pillar_A', meshSlot: 'SM_mjsz_shizhuzi001', pos: [4, 0, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [
        { meshSlot: 'dtd_wildflower_tuft', isFoliage: true, transforms: [[1, 0, 1, 0, 0, 0, 1, 1, 1, 1]] },
        { meshSlot: 'cm_hanging_cliff_vines', isFoliage: true, transforms: [[2, 2, -5, 0, 0, 0, 1, 1, 1, 1]] },
        { meshSlot: 'SM_wds_weilan_zhuzi001', isFoliage: true, transforms: [[5, 0, 2, 0, 0, 0, 1, 1, 1, 1]] },
        { meshSlot: 'SM_zhuzi001', isFoliage: true, transforms: [[8, 0, 3, 0, 0, 0, 1, 1, 1, 1]] },
      ],
      waterPlanes: [], pointLights: [], hearthZones: [],
    } as unknown as Ws3dWutongScene
    const actorCtx = {
      root: actorRoot, scene: mockScene, meshBank, overrideTextures: new Map(), depthMatCache: new Map(),
      sharedUniforms: uniforms, terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables,
    }
    buildProtoStaticActors(actorCtx)
    buildProtoInstancedBatches(actorCtx)

    const bySlot = new Map<string, THREE.Object3D>()
    actorRoot.traverse((obj) => {
      if ((obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) && typeof obj.userData.ws3dMeshSlot === 'string') {
        bySlot.set(obj.userData.ws3dMeshSlot, obj)
      }
    })
    expect((bySlot.get('dtd_tree_maple') as THREE.Mesh).castShadow).toBe(true)
    expect((bySlot.get('dtd_tree_maple') as THREE.Mesh).receiveShadow).toBe(false)
    expect((bySlot.get('SM_mjsz_shizhuzi001') as THREE.Mesh).receiveShadow).toBe(true)
    expect((bySlot.get('SM_wds_weilan_zhuzi001') as THREE.InstancedMesh).receiveShadow).toBe(true)
    expect((bySlot.get('SM_zhuzi001') as THREE.InstancedMesh).receiveShadow).toBe(false)
    expect((bySlot.get('SM_zhuzi001') as THREE.InstancedMesh).castShadow).toBe(true)
    expect((bySlot.get('dtd_wildflower_tuft') as THREE.InstancedMesh).receiveShadow).toBe(true)
    expect((bySlot.get('dtd_wildflower_tuft') as THREE.InstancedMesh).castShadow).toBe(false)
    expect(bySlot.get('dtd_wildflower_tuft')?.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.groundCoverClass]).toBe(WS3D_GROUND_COVER_CLASSES.SPRING_SUMMER_FLOWER)
    expect(bySlot.get('cm_hanging_cliff_vines')?.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.groundCoverClass]).toBe(WS3D_GROUND_COVER_CLASSES.HANGING_VINE)

    // 5. Strict hero-parting decoupling (only meadow grass with windSway > 0 parts, while flowers/reeds/ferns/lotus/clovers still clamp sway).
    const partingMeadowSlots = [
      'dtd_grass_tuft', 'SM_zacao001', 'SM_changzacao001', 'SM_cheqiancao001',
      'SM_gaibang_maocao001', 'SM_gouweicao001', 'SM_JN_YanshiCao001', 'SM_Grass_11',
      'SM_HD_Huacao017', 'SM_HD_Huacao019',
    ]
    for (const slot of partingMeadowSlots) {
      const built = createProtoPartMaterial(
        dummyPart,
        { glb: `meshes/${slot}.glb`, category: 'foliage', isFoliage: true, windSway: 0.35 },
        uniforms,
        { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: slot },
        disposables,
      )
      expect(built.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.isLowGroundCover]).toBe(true)
      expect(built.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.groundCoverClass]).toBe(WS3D_GROUND_COVER_CLASSES.MEADOW_GRASS)
      expect(built.depthMaterial?.customProgramCacheKey()).toBe('ws3d_depth_wind_v1_ig1')
      const mockVertShader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
      }
      built.material.onBeforeCompile(mockVertShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      expect(mockVertShader.vertexShader).toContain('wsPushMag')
      expect(mockVertShader.vertexShader).toContain('uWakeMap')
      expect(mockVertShader.vertexShader).toContain('wsWitherScale')
      const mockDepthShader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <project_vertex>',
        fragmentShader: '#include <common>',
      }
      built.depthMaterial!.onBeforeCompile(mockDepthShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      expect(mockDepthShader.vertexShader).toContain('wsPushMag')
      expect(mockDepthShader.vertexShader).toContain('uWakeMap')
      expect(mockDepthShader.vertexShader).toContain('wsWitherScale')
    }

    const nonPartingFloraSlots = [
      'dtd_wildflower_tuft', 'cm_wildflower_reed_a', 'dtd_spring_rapeseed_patch', 'dtd_azalea_shrub',
      'dtd_tall_grass_plume', 'dtd_shore_reeds', 'cm_wildflower_reed_b', 'SM_Grass_14',
      'SM_tianyeshuisu001', 'SM_lvseluwei001', 'dtd_fern_cluster', 'SM_HD_Huacao001',
      'SM_NJ_huacao028', 'SM_NJ_Yvlinzhiwu009', 'SM_JN_heye001', 'dtd_petal_ground', 'dtd_clover_patch',
    ]
    for (const slot of nonPartingFloraSlots) {
      const built = createProtoPartMaterial(
        dummyPart,
        { glb: `meshes/${slot}.glb`, category: 'foliage', isFoliage: true, windSway: 0.35 },
        uniforms,
        { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: slot },
        disposables,
      )
      expect(built.material.userData[WS3D_GROUND_COVER_USER_DATA_KEYS.isLowGroundCover]).toBe(true)
      expect(built.depthMaterial?.customProgramCacheKey()).toBe('ws3d_depth_wind_v1')
      const mockVertShader = {
        uniforms: {} as Record<string, THREE.IUniform>,
        vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
        fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
      }
      built.material.onBeforeCompile(mockVertShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
      expect(mockVertShader.vertexShader).not.toContain('wsPushMag')
    }

    const zeroSwayGrass = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/dtd_grass_tuft.glb', category: 'foliage', isFoliage: true, windSway: 0 },
      uniforms,
      { fadeUniform: null, isFoliage: true, forceDoubleSide: false, meshSlot: 'dtd_grass_tuft' },
      disposables,
    )
    expect(zeroSwayGrass.depthMaterial?.customProgramCacheKey()).not.toBe('ws3d_depth_wind_v1_ig1')

    // 6. Fragment snow wake trough removed (crisp boot footprint decals handle winter), and meadow_grass batches shuffle deterministically.
    const walkableMat = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/dtd_plank_crossing.glb', category: 'prop', isFoliage: false },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: false, meshSlot: 'dtd_plank_crossing' },
      disposables,
    )
    const roofMat = createProtoPartMaterial(
      dummyPart,
      { glb: 'meshes/dtd_rural_cottage.glb', category: 'building', isFoliage: false },
      uniforms,
      { fadeUniform: null, isFoliage: false, forceDoubleSide: false, meshSlot: 'dtd_rural_cottage' },
      disposables,
    )
    const mockWalkShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
    }
    const mockRoofShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_begin>\n#include <roughnessmap_fragment>',
    }
    walkableMat.material.onBeforeCompile(mockWalkShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    roofMat.material.onBeforeCompile(mockRoofShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockWalkShader.uniforms.uAllowSnowWake).toBeUndefined()
    expect(mockRoofShader.uniforms.uAllowSnowWake).toBeUndefined()

    const rawGrassTransforms: [number, number, number, number, number, number, number, number, number, number][] = Array.from(
      { length: 24 },
      (_, i) => [i * 1.1, 0, i * 0.5, 0, 0, 0, 1, 1, 1, 1],
    )
    const rawSnapshot = rawGrassTransforms.map((row) => [...row])
    const shuffleRootA = new THREE.Group()
    const shuffleRootB = new THREE.Group()
    const grassBank = new Map([['dtd_grass_tuft', [dummyPart]]])
    const grassBatchScene = {
      boundsM: { minX: -50, maxX: 50, minZ: -50, maxZ: 50, minY: 0, maxY: 10 },
      meshes: { dtd_grass_tuft: { glb: 'meshes/dtd_grass_tuft.glb', category: 'foliage', isFoliage: true, windSway: 0.3 } },
      staticActors: [],
      instancedBatches: [{ meshSlot: 'dtd_grass_tuft', isFoliage: true, transforms: rawGrassTransforms }],
      waterPlanes: [], pointLights: [], hearthZones: [],
    } as unknown as Ws3dWutongScene
    buildProtoInstancedBatches({ root: shuffleRootA, scene: grassBatchScene, meshBank: grassBank, overrideTextures: new Map(), depthMatCache: new Map(), sharedUniforms: uniforms, terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables })
    buildProtoInstancedBatches({ root: shuffleRootB, scene: grassBatchScene, meshBank: grassBank, overrideTextures: new Map(), depthMatCache: new Map(), sharedUniforms: uniforms, terrainMeshes: [], occluderMeshes: [], occluderGroups: [], disposables })
    expect(rawGrassTransforms).toEqual(rawSnapshot)
    let instA: THREE.InstancedMesh | null = null
    let instB: THREE.InstancedMesh | null = null
    shuffleRootA.traverse((o) => { if (!instA && o instanceof THREE.InstancedMesh) instA = o })
    shuffleRootB.traverse((o) => { if (!instB && o instanceof THREE.InstancedMesh) instB = o })
    expect(instA).not.toBeNull(); expect(instB).not.toBeNull()
    const matA = new THREE.Matrix4(); const matB = new THREE.Matrix4()
    const posA = new THREE.Vector3(); const posB = new THREE.Vector3()
    let reordered = false
    for (let i = 0; i < 24; i += 1) {
      instA!.getMatrixAt(i, matA); instB!.getMatrixAt(i, matB)
      posA.setFromMatrixPosition(matA); posB.setFromMatrixPosition(matB)
      expect(posA.distanceTo(posB)).toBeLessThan(1e-5)
      if (Math.abs(posA.x - i * 1.1) > 1e-4) reordered = true
    }
    expect(reordered).toBe(true)

    dummyGeo.dispose()
    for (const d of disposables) d.dispose()
  })

  it('implements Gate 12 2x2 botanical leaf & bloom-safe snow atlases, 1-draw GPU snowfall, low-tier post dispose, daytime light culling, analytical water derivatives, invisible marker discs, even-frame planar reflection, and Rig2D sheet LRU', async () => {
    const disposables: { dispose: () => void }[] = []

    // 1. 128x128 2x2 autumn leaf atlas, 4-tri 6-vert cupped leaf mesh, and cool-slate bloom-safe snow atlas (< 0.90 linear).
    const leafAtlas = createAutumnLeafAtlasTexture(false, disposables)
    expect(leafAtlas.image.width).toBe(128)
    expect(leafAtlas.image.height).toBe(128)
    const cupped = createCuppedLeafGeometry(0.22)
    expect(cupped.index!.count / 3).toBe(4)
    expect(cupped.getAttribute('position').count).toBe(6)
    cupped.dispose()

    const snowAtlas = createSnowflakeAtlasTexture(disposables)
    const snowData = snowAtlas.image.data as Uint8Array
    let minRimRed = 255
    let nonZeroAlpha = 0
    for (let i = 0; i < snowData.length; i += 4) {
      const a = snowData[i + 3]!
      if (a > 0) {
        nonZeroAlpha += 1
        if (a < 220) minRimRed = Math.min(minRimRed, snowData[i]!)
      }
    }
    expect(nonZeroAlpha).toBeGreaterThan(200)
    expect(minRimRed).toBeLessThan(185)

    // 2. 1-draw-call GPU 3-tier snowfall: 128x128 terrain heightmap, expanded slabs, integrated wind offset, and zero-GC update.
    const snowCtrl = new Ws3dGpuSnowfallController(createWs3dShaderUniforms())
    expect(snowCtrl.mesh.isMesh).toBe(true)
    expect(snowCtrl.getActiveCount()).toBe(0)
    snowCtrl.setVisible(true)
    snowCtrl.setQualityProfile('ultra'); expect(snowCtrl.getActiveCount()).toBe(2400)
    snowCtrl.setQualityProfile('high'); expect(snowCtrl.getActiveCount()).toBe(2040)
    snowCtrl.setQualityProfile('medium'); expect(snowCtrl.getActiveCount()).toBe(1560)
    snowCtrl.setQualityProfile('low'); expect(snowCtrl.getActiveCount()).toBe(840)
    const snowBounds = { minX: -40, maxX: 40, minZ: -40, maxZ: 40 }
    const bakedSnowMap = bakeSnowGroundHeightTexture(snowBounds, (wx, wz) => (wz < 0 ? 3.5 : wx > 10 ? 0.3 : 0.0), disposables)
    expect((bakedSnowMap.texture.image as { width: number }).width).toBe(128)
    snowCtrl.setGroundHeightmap(bakedSnowMap)
    const snowMat = snowCtrl.mesh.material as THREE.ShaderMaterial
    expect(snowMat.uniforms.uHasGroundHeightMap!.value).toBe(1)

    // Verify dt-integrated uWindOffsetXZ advances smoothly forward without teleporting when gusts toggle at high elapsedSec.
    snowCtrl.update({
      elapsedSec: 500.0, deltaSec: 0, focusPos: new THREE.Vector3(0, 2, 0), cameraPos: new THREE.Vector3(0, 14, 30),
      groundBaseY: 0, windStrength: 0.9, windAngleRad: 0.0, gustEnvelope01: 0.0,
      dayNightTint: new THREE.Color(0xffffff), farMistColor: new THREE.Color(0xdceaf6), nightFactor: 0,
    })
    const w0 = (snowMat.uniforms.uWindOffsetXZ!.value as THREE.Vector2).x
    snowCtrl.update({
      elapsedSec: 500.1, deltaSec: 0.1, focusPos: new THREE.Vector3(0, 2, 0), cameraPos: new THREE.Vector3(0, 14, 30),
      groundBaseY: 0, windStrength: 0.9, windAngleRad: 0.0, gustEnvelope01: 1.0,
      dayNightTint: new THREE.Color(0xffffff), farMistColor: new THREE.Color(0xdceaf6), nightFactor: 0,
    })
    const w1 = (snowMat.uniforms.uWindOffsetXZ!.value as THREE.Vector2).x
    snowCtrl.update({
      elapsedSec: 500.2, deltaSec: 0.1, focusPos: new THREE.Vector3(0, 2, 0), cameraPos: new THREE.Vector3(0, 14, 30),
      groundBaseY: 0, windStrength: 0.9, windAngleRad: 0.0, gustEnvelope01: 0.0,
      dayNightTint: new THREE.Color(0xffffff), farMistColor: new THREE.Color(0xdceaf6), nightFactor: 0,
    })
    const w2 = (snowMat.uniforms.uWindOffsetXZ!.value as THREE.Vector2).x
    expect(w1).toBeGreaterThan(w0)
    expect(w2).toBeGreaterThan(w1)
    expect(w1 - w0).toBeLessThan(1.0)
    // Non-finite windAngleRad must never poison uWindOffsetXZ with NaN.
    snowCtrl.update({
      elapsedSec: 500.3, deltaSec: 0.1, focusPos: new THREE.Vector3(0, 2, 0), cameraPos: new THREE.Vector3(0, 14, 30),
      groundBaseY: 0, windStrength: 0.9, windAngleRad: Number.NaN, gustEnvelope01: 0.5,
      dayNightTint: new THREE.Color(0xffffff), farMistColor: new THREE.Color(0xdceaf6), nightFactor: 0,
    })
    expect(Number.isFinite((snowMat.uniforms.uWindOffsetXZ!.value as THREE.Vector2).x)).toBe(true)
    expect(snowMat.vertexShader).toContain('wsSnowCurl2Oct')
    expect(snowMat.vertexShader).toContain('sampleSnowGroundY')
    expect(snowMat.vertexShader).toContain('uWindOffsetXZ')
    expect(snowMat.vertexShader).toContain('vec3(86.0, 14.0, 44.0)')
    expect(snowMat.vertexShader).not.toContain('uGustEnvelope01 * 1.45) * uTime')
    expect(snowMat.vertexShader).toContain('fract((origin - slabCenter) / span + 0.5)')
    expect(snowMat.fragmentShader).toContain('wsComputeShelterMask')
    expect(snowMat.fragmentShader).toContain('min(tinted, vec3(0.89))')
    snowCtrl.dispose()

    // 3. PostPipeline quality lifecycle disposes pipeline on 'low' and syncs DPR on resize.
    let dprNow = 1
    let setPixelRatioCalls = 0
    const mockGl = {
      getPixelRatio: () => dprNow,
      setPixelRatio: (r: number) => { dprNow = r; setPixelRatioCalls += 1 },
      getSize: (t: THREE.Vector2) => t.set(1280, 720),
      getDrawingBufferSize: (t: THREE.Vector2) => t.set(Math.round(1280 * dprNow), Math.round(720 * dprNow)),
      getRenderTarget: () => null,
      setRenderTarget: () => undefined,
      getViewport: (v: THREE.Vector4) => v.set(0, 0, 1280, 720),
      setViewport: () => undefined,
      clear: () => undefined,
      render: () => undefined,
      shadowMap: { enabled: true, autoUpdate: true, needsUpdate: false },
      xr: { enabled: false },
      capabilities: { isWebGL2: true, maxTextureSize: 4096 },
    } as unknown as THREE.WebGLRenderer
    const postScene = new THREE.Scene()
    const postCam = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 160)
    const pipeHigh = syncWs3dPostPipelineForQuality({
      current: null, renderer: mockGl, scene: postScene, camera: postCam,
      width: 1280, height: 720, profile: 'high', softwareRenderer: false,
      overrides: DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
    })
    expect(pipeHigh).not.toBeNull()
    dprNow = 2
    pipeHigh!.setSize(1280, 720)
    expect(setPixelRatioCalls).toBe(0)
    const pipeLow = syncWs3dPostPipelineForQuality({
      current: pipeHigh, renderer: mockGl, scene: postScene, camera: postCam,
      width: 1280, height: 720, profile: 'low', softwareRenderer: false,
      overrides: DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
    })
    expect(pipeLow).toBeNull()

    // 4. Daytime PointLight intensity=0 (visible=true always) + setMaxPointLights cap, analytical water wNoiseDeriv, invisible hitDiscs, even-frame reflection.
    const lightRoot = new THREE.Group()
    const dnCtrl = new Ws3dDayNightController({ scene: postScene })
    dnCtrl.setMaxPointLights(2)
    attachWarmLanternPool(lightRoot, dnCtrl, disposables, [0, 2, 0], { withHalo: true })
    attachWarmLanternPool(lightRoot, dnCtrl, disposables, [4, 2, 0], { withHalo: false })
    attachWarmLanternPool(lightRoot, dnCtrl, disposables, [8, 2, 0], { withHalo: false })
    const ptLights = lightRoot.children.filter((c): c is THREE.PointLight => c instanceof THREE.PointLight)
    dnCtrl.update(0, 0.1, 'noon')
    expect(ptLights.every((l) => l.visible)).toBe(true)
    expect(ptLights.filter((l) => l.intensity > 0).length).toBe(0)
    dnCtrl.update(0, 0.1, 'night')
    expect(ptLights.every((l) => l.visible)).toBe(true)
    expect(ptLights.filter((l) => l.intensity > 0).length).toBe(2)

    const wHandle = createBiomeWaterMaterial('stream', '#7de6d5', '#1b6d6e')
    expect(wHandle.material.fragmentShader).toContain('wNoiseDeriv')
    expect(wHandle.material.fragmentShader).toContain('sampleRippleHeightAndGrad')
    wHandle.dispose()

    const markerGroup = new THREE.Group()
    const hitTargets = buildZoneInteractiveMarkers(markerGroup, SAMPLE_ZONE, [], () => 0, disposables)
    const hitDisc = hitTargets[0]!.children[0] as THREE.Mesh
    expect((hitTargets[0]!.material as THREE.MeshBasicMaterial).visible).toBe(false)
    expect((hitDisc.material as THREE.MeshBasicMaterial).visible).toBe(false)
    expect(hitTargets[0]!.userData.ws3dHideInReflection).toBe(true)
    let neonRings = 0
    markerGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry instanceof THREE.RingGeometry) neonRings += 1
    })
    expect(neonRings).toBe(0)

    const shrineGroup = new THREE.Group()
    const shrineHits = buildZoneInteractiveMarkers(shrineGroup, STARTER_ZONE_DEF, [], () => 0, disposables)
    expect(shrineHits.some((m) => m.userData.interactiveKind === 'incenseShrine' && m.userData.targetId === 'shrine_starter_mieu_nho')).toBe(true)
    let hasShrineProp = false
    shrineGroup.traverse((obj) => {
      if (obj.name === 'WS3D_DiegeticIncenseShrine_shrine_starter_mieu_nho') hasShrineProp = true
    })
    expect(hasShrineProp).toBe(true)

    const reflScene = new THREE.Scene()
    const dynParent = new THREE.Group()
    reflScene.add(dynParent)
    const reflMat = new THREE.ShaderMaterial({
      uniforms: {
        uResolution: { value: new THREE.Vector2(1280, 720) },
        uReflectionMap: { value: null },
        uHasReflection: { value: 0 },
        uReflectMatrix: { value: new THREE.Matrix4() },
      },
    })
    const reflWater = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), reflMat)
    reflWater.geometry.rotateX(-Math.PI / 2)
    reflWater.position.set(0, 0, 0)
    reflScene.add(reflWater)
    const reflHandle = createPlanarWaterReflection(0)
    reflHandle.registerWaterMesh?.(reflWater)
    reflHandle.registerWaterMaterial(reflMat)
    postCam.position.set(0, 12, 24); postCam.lookAt(0, 0, 0)
    let renderPreCalls = 0
    let dynHiddenInPass = false
    const dynLabel = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.3), new THREE.MeshBasicMaterial())
    dynLabel.userData.ws3dHideInReflection = true
    const reflRenderer = {
      ...mockGl,
      render: () => {
        renderPreCalls += 1
        if (dynLabel.parent && !dynLabel.visible) dynHiddenInPass = true
      },
    } as unknown as THREE.WebGLRenderer
    reflHandle.renderPrePasses(reflRenderer, reflScene, postCam)
    postCam.position.set(1, 12, 24)
    // Add dynamic nameplate inside existing scene child and register explicit exclusion root (0 scene.traverse per frame).
    dynParent.add(dynLabel)
    reflHandle.addExcludedObject(dynLabel)
    reflHandle.renderPrePasses(reflRenderer, reflScene, postCam)
    postCam.position.set(2, 12, 24)
    reflHandle.renderPrePasses(reflRenderer, reflScene, postCam)
    expect(renderPreCalls).toBe(3) // Renders planar water reflection every frame without odd-frame lag/smear.
    expect(dynHiddenInPass).toBe(true)
    expect(dynLabel.visible).toBe(true)
    // Light-bearing ancestor passed to addExcludedObject must never be toggled invisible during reflection prepass.
    const lightGuardRoot = new THREE.Group()
    lightGuardRoot.add(new THREE.PointLight(0xffffff, 1, 8))
    reflScene.add(lightGuardRoot)
    reflHandle.addExcludedObject(lightGuardRoot)
    reflHandle.renderPrePasses(reflRenderer, reflScene, postCam)
    expect(lightGuardRoot.visible).toBe(true)
    dynLabel.geometry.dispose(); (dynLabel.material as THREE.Material).dispose()
    reflWater.geometry.dispose(); reflMat.dispose(); reflHandle.dispose()

    // 5. Rig2D 128 MB LRU sheet eviction drops oldest unpinned sheets while keeping pinned active actors.
    const rigStore = new Ws3dRig2dAssetStore({
      fetchJsonFn: async () => ({}),
      loadImageFn: async () => ({ width: 512, height: 512 } as unknown as HTMLImageElement),
    })
    const texA = await (rigStore as unknown as { loadTex: (p: string) => Promise<THREE.Texture> }).loadTex('sheets/a.png')
    const texB = await (rigStore as unknown as { loadTex: (p: string) => Promise<THREE.Texture> }).loadTex('sheets/b.png')
    ;(rigStore as unknown as { sheets: { cache: Map<string, { textures: THREE.Texture[] }> } }).sheets.cache.set('sheet_a', { textures: [texA] })
    ;(rigStore as unknown as { sheets: { cache: Map<string, { textures: THREE.Texture[] }> } }).sheets.cache.set('sheet_b', { textures: [texB] })
    const freed = rigStore.evictUnusedSheets(new Set(['sheet_b']), 512 * 512 * 4)
    expect(freed).toBe(512 * 512 * 4)
    expect(rigStore.getTextureVramBytes()).toBe(512 * 512 * 4)
    expect(rigStore.getSheetSync('sheet_a')).toBeNull()
    expect(rigStore.getSheetSync('sheet_b')).not.toBeNull()
    rigStore.disposeAll()

    for (const d of disposables) d.dispose()
  })

  it('resolves walkable stair treads & bridges while rejecting cheek curbs, supports dry low-elevation prints, and scales tiled autumn drifts with 14m early-out', () => {
    const disposables: { dispose: () => void }[] = []
    const root = new THREE.Group()
    // Build a stair slab at (0, 2.0, 0) with upward normal ny=1 and steep cheek wall ny=0 on outer +X edge.
    const stairGeo = new THREE.BoxGeometry(3.2, 0.4, 3.6)
    const stairMesh = new THREE.Mesh(stairGeo, new THREE.MeshBasicMaterial())
    stairMesh.position.set(0, 1.8, 0)
    stairMesh.userData.ws3dMeshSlot = 'StoneStairs_Main'
    stairMesh.updateMatrixWorld(true)

    const bridgeGeo = new THREE.BoxGeometry(5.6, 0.3, 2.8)
    const bridgeMesh = new THREE.Mesh(bridgeGeo, new THREE.MeshBasicMaterial())
    bridgeMesh.position.set(10, 1.2, 0)
    bridgeMesh.userData.ws3dMeshSlot = 'PlankCrossing_Main'
    bridgeMesh.updateMatrixWorld(true)

    root.add(stairMesh, bridgeMesh)

    const mockScene = ws3dWutongSceneSchema.parse({
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'du_tien_dao',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 8 },
      landscape: {
        glb: 'landscape.glb',
        albedoTexture: 'albedo.png',
        heightfieldUrl: 'heightfield.json',
      },
      anchors: {
        spawn: [0, 0, 0],
        worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -18, maxX: 18, minZ: -18, maxZ: 18 },
        npcs: [],
        portals: [],
        gatherNodes: [],
        shrine: [0, 0, 0],
      },
      meshes: {
        StoneStairs_Main: { glb: 'meshes/StoneStairs_Main.glb', category: 'prop', isFoliage: false },
        PlankCrossing_Main: { glb: 'meshes/PlankCrossing_Main.glb', category: 'prop', isFoliage: false },
        dtd_tree_maple: { glb: 'meshes/dtd_tree_maple.glb', category: 'foliage', isFoliage: true },
        SM_wds_weilan_zhuzi001: { glb: 'meshes/SM_wds_weilan_zhuzi001.glb', category: 'foliage', isFoliage: true },
      },
      staticActors: [
        { id: 'Stair_A', meshSlot: 'StoneStairs_Main', pos: [0, 1.8, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Bridge_A', meshSlot: 'PlankCrossing_Main', pos: [10, 1.2, 0], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Maple_01', meshSlot: 'dtd_tree_maple', pos: [-8, 0.05, -8], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'Louti_Rail', meshSlot: 'SM_wds_weilan_zhuzi001', pos: [4, 0, 4], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [],
      waterPlanes: [],
      pointLights: [],
      hearthZones: [],
    })

    // Deciduous tree collector includes maple and never misclassifies stair railing louti/zhuzi.
    const trees = collectDeciduousTreeAnchors(mockScene)
    expect(trees.length).toBe(1)
    expect(trees[0]!.palette).toBe('crimson')

    const walkable = new Ws3dWalkableSurfaceIndex(root, mockScene, [stairMesh, bridgeMesh])
    expect(walkable.findStructureAt(0, 0)).toBe('stair')
    expect(walkable.findStructureAt(1.45, 0)).toBe('curb')
    expect(walkable.resolveSurfaceAt(1.45, 0, 0.5)).toBeNull()
    const stairHit = walkable.resolveSurfaceAt(0, 0, 1.85)
    expect(stairHit?.kind).toBe('stair')
    expect(stairHit?.y).toBeCloseTo(2.0, 2)
    const bridgeHit = walkable.resolveSurfaceAt(10, 0, 0.85)
    expect(bridgeHit?.kind).toBe('bridge')
    expect(bridgeHit?.y).toBeCloseTo(1.35, 2)

    // Cross-zone dry low-elevation terrain (hasWater = false, hfY = 0.0) MUST still stamp winter snow footprints.
    const hf = new Ws3dHeightfield(ws3dHeightfieldSchema.parse({
      minX: -20, maxX: 20, minZ: -20, maxZ: 20, cols: 9, rows: 9, cellSizeM: 5,
      heights: Array(81).fill(0.0), walkable: Array(81).fill(1),
    }))
    const uniforms = createWs3dShaderUniforms(0.6, 0.25)
    const fpRoot = new THREE.Group()
    const dryPrints = new Ws3dSnowFootprintsController({
      root: fpRoot,
      scene: mockScene,
      heightfield: hf,
      getGroundHeight: (x, z) => hf.sampleHeight(x, z),
      walkableSurface: walkable,
      hasWater: false,
      sharedUniforms: uniforms,
      disposables,
    })
    // Footprints must NOT stamp on dry winter (0.0) or thin frost (0.25 < 0.35), and must scale opacity with snow depth (0.45 -> 0.85) across terrain & stairs/bridges.
    dryPrints.syncSeasonState('winter', 0.0)
    dryPrints.pushStep(-8, -8, 1, 0, 0, 'winter', 0.0)
    dryPrints.pushStep(-7.2, -8, 1, 0, 0, 'winter', 0.0)
    expect(dryPrints.getDiagnostics().totalStampedCount).toBe(0)
    expect(dryPrints.getDiagnostics().visible).toBe(false)
    dryPrints.pushStep(-7.2, -8, 1, 0, 0, 'winter', 0.25)
    dryPrints.pushStep(-6.4, -8, 1, 0, 0, 'winter', 0.25)
    expect(dryPrints.getDiagnostics().totalStampedCount).toBe(0)
    expect(dryPrints.getDiagnostics().visible).toBe(false)

    const fpRing = fpRoot.getObjectByName('WS3D_SnowFootprintRing') as THREE.InstancedMesh
    const mockFpShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <uv_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>',
    }
    ;(fpRing.material as THREE.Material).onBeforeCompile(mockFpShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)

    dryPrints.syncSeasonState('winter', 0.45)
    dryPrints.pushStep(-8, -8, 1, 0, 0, 'winter', 0.45)
    dryPrints.pushStep(-7.2, -8, 1, 0, 0, 'winter', 0.45)
    const afterLight = dryPrints.getDiagnostics().totalStampedCount
    expect(afterLight).toBeGreaterThanOrEqual(1)
    expect(dryPrints.getDiagnostics().visible).toBe(true)
    const lightOpacity = Number(mockFpShader.uniforms.uSnowPrintOpacity?.value ?? 1)
    expect(lightOpacity).toBeGreaterThan(0.35)
    expect(lightOpacity).toBeLessThan(1.0)

    dryPrints.pushStep(0, 0, 1, 0, 0, 'winter', 0.85)
    dryPrints.pushStep(0.65, 0, 1, 0, 0, 'winter', 0.85)
    expect(dryPrints.getDiagnostics().totalStampedCount).toBeGreaterThan(afterLight)
    expect(Number(mockFpShader.uniforms.uSnowPrintOpacity?.value ?? 0)).toBeCloseTo(0.95, 4)

    // Autumn tiled carpet compiles 14m early-out, uWakeMap, aAccumRank, aLeafPushScale, aLeafVariant, and scales tile instances across quality tiers.
    const splatTex = new THREE.DataTexture(new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 2, 2, THREE.RGBAFormat)
    const fxRoot = new THREE.Group()
    const fx = new Ws3dSeasonGroundFxController({
      root: fxRoot,
      scene: mockScene,
      heightfield: hf,
      splatTex,
      walkableSurface: walkable,
      hasWater: false,
      sharedUniforms: uniforms,
      enableFourSeasons: true,
      disposables,
    })
    fx.syncSeasonState('autumn')
    const carpetGroup = fxRoot.getObjectByName('WS3D_AutumnFallenLeafCarpet') as THREE.Group
    const tiles = carpetGroup.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
    expect(tiles.length).toBeGreaterThan(1)
    const ultraCount = tiles.reduce((s, t) => s + t.count, 0)
    fx.setQualityProfile('low')
    const lowCount = tiles.reduce((s, t) => s + t.count, 0)
    expect(lowCount).toBeLessThan(ultraCount)
    const mockCarpetShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <uv_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>\n#include <color_fragment>',
    }
    ;(tiles[0]!.material as THREE.Material).onBeforeCompile(
      mockCarpetShader as unknown as THREE.WebGLProgramParametersWithUniforms,
      {} as THREE.WebGLRenderer,
    )
    expect(mockCarpetShader.vertexShader).toContain('< 14.0 )')
    expect(mockCarpetShader.vertexShader).toContain('wsLeafDisp.xz *= aLeafPushScale')
    expect(mockCarpetShader.vertexShader).toContain('aLeafVariant')
    expect(mockCarpetShader.vertexShader).toContain('uWakeMap')
    expect(mockCarpetShader.vertexShader).toContain('aAccumRank')

    stairGeo.dispose(); (stairMesh.material as THREE.Material).dispose()
    bridgeGeo.dispose(); (bridgeMesh.material as THREE.Material).dispose()
    splatTex.dispose()
    for (const d of disposables) d.dispose()
  })

  it('retains open-meadow autumn leaves on low quality, smooths partial strip snow, syncs withered worldPosition, and guards all 14 scene.json zones', () => {
    const disposables: { dispose: () => void }[] = []
    const hf = new Ws3dHeightfield(
      ws3dHeightfieldSchema.parse({
        minX: -20,
        maxX: 20,
        minZ: -20,
        maxZ: 20,
        cols: 9,
        rows: 9,
        cellSizeM: 5,
        heights: Array<number>(81).fill(0.0),
        walkable: Array<number>(81).fill(1),
      }),
    )
    const splatTex = new THREE.DataTexture(
      new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]),
      2,
      2,
      THREE.RGBAFormat,
    )
    const uniforms = createWs3dShaderUniforms(0.45, 0.25)
    const mockScene = ws3dWutongSceneSchema.parse({
      schemaVersion: '1.0.0-ws3d-wutong-proto',
      sourceMap: 'du_tien_dao',
      originOffsetM: [0, 0, 0],
      boundsM: { minX: -20, maxX: 20, minZ: -20, maxZ: 20, minY: -2, maxY: 8 },
      landscape: {
        glb: 'landscape.glb',
        albedoTexture: 'albedo.png',
        heightfieldUrl: 'heightfield.json',
      },
      anchors: {
        spawn: [0, 0, 0],
        worldScalePxPerMeter: 46,
        playableBoundsM: { minX: -18, maxX: 18, minZ: -18, maxZ: 18 },
        npcs: [],
        portals: [],
        gatherNodes: [],
        shrine: [0, 0, 0],
      },
      meshes: {
        dtd_tree_maple: { glb: 'meshes/dtd_tree_maple.glb', category: 'foliage', isFoliage: true },
        SM_jialianqiao001: { glb: 'meshes/SM_jialianqiao001.glb', category: 'bridge', isFoliage: true },
      },
      staticActors: [
        { id: 'Maple_01', meshSlot: 'dtd_tree_maple', pos: [-10, 0, -10], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
        { id: 'FlowerQiao_01', meshSlot: 'SM_jialianqiao001', pos: [5, 0, 5], quat: [0, 0, 0, 1], scale: [1, 1, 1] },
      ],
      instancedBatches: [],
      waterPlanes: [],
      pointLights: [],
      hearthZones: [],
    })

    // Low quality (0.35) must compact proportionally across sorted aAccumRank so open-meadow leaves (> 0.55) survive at leafPresence01=1.0.
    const fxRoot = new THREE.Group()
    const fx = new Ws3dSeasonGroundFxController({
      root: fxRoot,
      scene: mockScene,
      heightfield: hf,
      splatTex,
      hasWater: false,
      sharedUniforms: uniforms,
      enableFourSeasons: true,
      disposables,
    })
    const carpetGroup = fxRoot.getObjectByName('WS3D_AutumnFallenLeafCarpet') as THREE.Group
    const tiles = carpetGroup.children.filter((c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh)
    expect(tiles.length).toBeGreaterThan(0)
    const highCount = tiles.reduce((s, t) => s + t.count, 0)
    const acc = new Ws3dSeasonAccumulationController('autumn', 'autumn')
    acc.setOverrides({ enabled: true, leafAccumOverride: 1.0 })
    fx.setQualityProfile('low')
    fx.syncAccumulationState(acc.getState())
    const lowFullRanks = tiles.flatMap((t) => {
      const attr = t.geometry.getAttribute('aAccumRank') as THREE.InstancedBufferAttribute
      return Array.from({ length: t.count }, (_, idx) => Number((attr.array as Float32Array)[idx]))
    })
    expect(lowFullRanks.some((r) => r <= 0.55)).toBe(true)
    expect(lowFullRanks.some((r) => r > 0.55)).toBe(true)

    // Early autumn (leafPresence01=0.25) keeps accumulation concentrated near deciduous trees even under low quality.
    acc.setOverrides({ enabled: true, leafAccumOverride: 0.25 })
    fx.syncAccumulationState(acc.getState())
    const earlyMaxRank = tiles.reduce((mx, t) => {
      const attr = t.geometry.getAttribute('aAccumRank') as THREE.InstancedBufferAttribute
      let maxTile = mx
      for (let i = 0; i < t.count; i += 1) maxTile = Math.max(maxTile, Number((attr.array as Float32Array)[i]))
      return maxTile
    }, 0)
    expect(earlyMaxRank).toBeLessThanOrEqual(0.3)

    // Restoring high quality brings back the full leaf buffer count.
    acc.setOverrides({ enabled: true, leafAccumOverride: 1.0 })
    fx.setQualityProfile('high')
    fx.syncAccumulationState(acc.getState())
    expect(tiles.reduce((s, t) => s + t.count, 0)).toBe(highCount)

    // LIVING_WORLDPOS_VERTEX_CHUNK assigns displaced+withered wsWorldPos directly so grass shadows stay aligned.
    expect(LIVING_WORLDPOS_VERTEX_CHUNK).toContain('worldPosition.xyz = wsWorldPos.xyz;')

    // Strip mode caps widthBoost <= 1.26 and smooths partial snow transitions without zebra-stripe harshness.
    const stripTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, THREE.RGBAFormat)
    const stripRoot = new THREE.Group()
    const stripCarpet = buildWs3dGrassCarpet({
      root: stripRoot,
      scene: mockScene,
      heightfield: hf,
      splatTex,
      grassAlbedoTex: null,
      grassStripTex: stripTex,
      groundRepeatM: 7.0,
      sharedUniforms: uniforms,
      disposables,
      minGroundY: -0.02,
    })
    expect(stripCarpet).not.toBeNull()
    const stripEntries = collectScalableGrassInstancedMeshes(stripRoot)
    applyGrassDensityScale(stripEntries, 0.35, 1.0)
    const stripMat = stripEntries[0]!.mesh.material as THREE.Material
    const stripBoost = (stripMat.userData.ws3dStripWidthBoost as { value: number }).value
    expect(stripBoost).toBeGreaterThan(1.0)
    expect(stripBoost).toBeLessThanOrEqual(1.26)
    const mockStripShader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <uv_vertex>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>',
    }
    stripMat.onBeforeCompile(mockStripShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(mockStripShader.fragmentShader).toContain('wsDriftNoise')
    expect(mockStripShader.fragmentShader).toContain('wsSnowDepth')
    expect(mockStripShader.fragmentShader).toContain('wsThawCollar')
    expect(mockStripShader.fragmentShader).not.toContain('step(wsSnowBayer')

    const realStripShader = {
      uniforms: THREE.UniformsUtils.clone(THREE.ShaderLib.lambert.uniforms) as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    }
    stripMat.onBeforeCompile(realStripShader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer)
    expect(realStripShader.vertexShader).toContain('vWsWorldPos = wsWorldPos.xyz;')
    expect(realStripShader.vertexShader).toContain('vBladeH01 =')
    expect(realStripShader.vertexShader).toContain('vMapUv =')
    expect(realStripShader.vertexShader).not.toContain('#include <project_vertex>')
    expect(realStripShader.fragmentShader).toContain('wsApplySeasonalMeadow')
    expect(realStripShader.fragmentShader).toContain('wsRootAO')
    expect(realStripShader.fragmentShader).toContain('wsSnowDepth')
    expect(realStripShader.fragmentShader).not.toContain('step(wsSnowBayer')
    expect(realStripShader.fragmentShader).not.toContain('wsTrough')
    expect(realStripShader.uniforms.uWakeMap).toBeDefined()

    // SM_jialianqiao001 flower bush homonym (category='bridge') must not register as walkable or bridge.
    expect(isProtoActorWalkableSurface('SM_jialianqiao001', 'bridge')).toBe(false)
    expect(isProtoMeshTrueFoliage('SM_jialianqiao001', undefined, true)).toBe(true)
    expect(resolveProtoGroundCoverClass('SM_jialianqiao001', { glb: '', category: 'bridge', isFoliage: true })).toBe('spring_flower')
    expect(isLowGroundCoverMeshSlot('SM_JN_hehua001', 'foliage')).toBe(true)
    const flowerGroup = new THREE.Group()
    const flowerGeo = new THREE.BoxGeometry(1, 1, 1)
    const flowerMat = new THREE.MeshBasicMaterial()
    const flowerMesh = new THREE.Mesh(flowerGeo, flowerMat)
    flowerMesh.position.set(5, 0.5, 5)
    flowerMesh.userData.ws3dMeshSlot = 'SM_jialianqiao001'
    flowerMesh.updateMatrixWorld(true)
    flowerGroup.add(flowerMesh)
    const walkableIdx = new Ws3dWalkableSurfaceIndex(flowerGroup, mockScene, [flowerMesh])
    expect(walkableIdx.findStructureAt(5, 5)).toBeNull()

    flowerGeo.dispose(); flowerMat.dispose()
    stripTex.dispose()
    splatTex.dispose()
    for (const d of disposables) d.dispose()
  })

  it('precompileAndRenderZoneInitialFrame gates reflection prePasses on reflectionEnabled without qualityProfile undefined crash', async () => {
    const precompilePrePasses = vi.fn(async () => {})
    const renderPrePasses = vi.fn()
    const render = vi.fn()
    const compileAsync = vi.fn(async () => {})
    const mockRenderer = {
      compileAsync,
      setRenderTarget: vi.fn(),
      render,
    } as unknown as THREE.WebGLRenderer
    const handle = {
      weatherDefault: 'clear',
      precompilePrePasses,
      renderPrePasses,
    } as unknown as Ws3dProtoZoneHandle & Ws3dZoneHandle
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(23.09, 16 / 9, 0.5, 160)
    const dayNight = new Ws3dDayNightController()

    await precompileAndRenderZoneInitialFrame({
      renderer: mockRenderer,
      scene,
      camera,
      handle,
      postPipeline: null,
      usePost: false,
      reflectionEnabled: true,
      reflectionWarmReady: true,
      seasonMode: 'auto',
      worldDayCount: 1,
      envMode: { timeOfDay: 'auto', weather: 'clear' },
      simElapsedSeconds: 0,
      dayNight,
      isStale: () => false,
    })
    expect(precompilePrePasses).toHaveBeenCalledTimes(1)
    expect(renderPrePasses).toHaveBeenCalledTimes(1)
    expect(render).toHaveBeenCalledTimes(1)

    await precompileAndRenderZoneInitialFrame({
      renderer: mockRenderer,
      scene,
      camera,
      handle,
      postPipeline: null,
      usePost: false,
      reflectionEnabled: false,
      reflectionWarmReady: true,
      seasonMode: 'auto',
      worldDayCount: 1,
      envMode: { timeOfDay: 'auto', weather: 'clear' },
      simElapsedSeconds: 0,
      dayNight,
      isStale: () => false,
    })
    expect(precompilePrePasses).toHaveBeenCalledTimes(1)
    expect(renderPrePasses).toHaveBeenCalledTimes(1)
    expect(render).toHaveBeenCalledTimes(2)
  })
})
