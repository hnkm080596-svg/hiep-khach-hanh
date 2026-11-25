// Pure multi-tier WS 3D zone composer: v2 scene3d.json, Ws3dElevationField, Skin Slots, 3D kit, 2D foliage, water, and wildlife.

import * as THREE from 'three'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import type { Ws3dAssetCache } from './ws3dAssets'
import { resolveEffectiveWeather, Ws3dAtmosphereController } from './ws3dAtmosphere'
import {
  attachWarmLanternPool,
  type Ws3dDayNightBiomeTint,
  type Ws3dDayNightController,
  type Ws3dDayNightState,
} from './ws3dDayNight'
import { Ws3dElevationField } from './ws3dElevation'
import { buildWs3dFoliage2dLayer } from './ws3dFoliage2d'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { buildZoneInteractiveMarkers } from './ws3dInteractiveMarkers'
import { stepWs3dOccluderGroups, type Ws3dOccluderGroup } from './ws3dOcclusion'
import { getProtoZoneRoute } from './ws3dProtoCatalog'
import { loadProtoZonePayload } from './ws3dProtoMeshBank'
import { buildWs3dProtoZone } from './ws3dProtoSceneLoader'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import { Ws3dKitLoader } from './ws3dSceneLoader'
import {
  coreToWorldXZ,
  WS3D_PX_PER_METER_X,
  WS3D_PX_PER_METER_Z,
  type WeatherOverrideMode,
  type Ws3dSceneManifest,
} from './ws3dSchema'
import { createWs3dShaderUniforms, updateWs3dShaderUniforms } from './ws3dShaders'
import {
  buildMultiTierTerrain,
  buildSkyDome,
  buildZoneInstancedGrass,
  loadSkinTerrainTextures,
  type SkyDomeHandle,
} from './ws3dTerrain'
import { buildBiomeWater, updateWaterUniforms, type Ws3dWaterUpdater } from './ws3dWater'
import { Ws3dWildlifeController } from './ws3dWildlife'

export interface Ws3dZoneBuildOptions {
  readonly assetCache: Ws3dAssetCache
  readonly dayNight: Ws3dDayNightController
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly resourceNodes?: readonly SharedResourceNodeDef[]
}

export interface Ws3dZoneHandle {
  readonly zoneRoot: THREE.Group
  readonly worldWidthM: number
  readonly worldDepthM: number
  readonly coordMapper: Ws3dCoordMapper
  readonly heightfield?: Ws3dHeightfield
  readonly weatherDefault: string
  readonly biomeTint: Ws3dDayNightBiomeTint
  readonly placedDepthCount: number
  readonly hasWaterSurface: boolean
  readonly glowLightCount: number
  readonly terrainMeshes: readonly THREE.Mesh[]
  readonly interactiveMeshes: readonly THREE.Mesh[]
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly getWildlifeCount: () => number
  readonly update: (
    deltaSec: number,
    elapsedSec: number,
    cameraPos: THREE.Vector3,
    heroPos: THREE.Vector3,
    dayNight: Ws3dDayNightState,
    weatherMode: WeatherOverrideMode,
    camAwayXZ: THREE.Vector3,
  ) => void
  readonly updateSightlineOccluders: (cameraPos: THREE.Vector3, heroPos: THREE.Vector3, dtSec: number) => void
  readonly isPlayerOccluded: () => boolean
  readonly getMinOccludingAlpha: () => number
  readonly dispose: () => void
}

function buildFallbackScene(zoneDef: WorldZoneDef, slug: string): Ws3dSceneManifest {
  return {
    schemaVersion: '2.0.0-ws3d-scene',
    zoneId: zoneDef.id,
    slug,
    kitId: 'ws_modular',
    skinTheme: 'jiangnan_starter',
    worldWidthM: zoneDef.width / WS3D_PX_PER_METER_X,
    worldDepthM: zoneDef.height / WS3D_PX_PER_METER_Z,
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
      wildlife: [],
    },
    groundRepeatM: 5.5,
    waterSurfaceY: -0.25,
    elevationRegions: [],
    surfacePatches: [],
    stairs: [],
    streams: [],
    bridges: [],
    buildings: [],
    walls: [],
    props: [],
    fences: [],
    lanterns: [],
    foliage2d: [],
  }
}

export async function buildWs3dZone(options: Ws3dZoneBuildOptions): Promise<Ws3dZoneHandle> {
  const { assetCache, dayNight, zoneDef, groundManifest } = options
  const protoRoute = getProtoZoneRoute(zoneDef.id)
  if (protoRoute) {
    const protoPayload = await loadProtoZonePayload(assetCache, protoRoute)
    if (protoPayload) {
      return buildWs3dProtoZone({
        assetCache,
        dayNight,
        zoneDef,
        payload: protoPayload,
        resourceNodes: options.resourceNodes,
      })
    }
  }
  const zoneSlug = groundManifest.slug || zoneDef.id
  const loadedScene = await assetCache.loadWs3dSceneManifest(zoneSlug)
  const scene3d = loadedScene ?? buildFallbackScene(zoneDef, zoneSlug)

  const elevation = new Ws3dElevationField(
    scene3d,
    zoneDef.width / WS3D_PX_PER_METER_X,
    zoneDef.height / WS3D_PX_PER_METER_Z,
  )
  const worldW = elevation.worldWidthM
  const worldD = elevation.worldDepthM

  const zoneRoot = new THREE.Group()
  zoneRoot.name = `WS3D_Zone_${zoneDef.id}`
  const disposables: { dispose: () => void }[] = []
  const waterHandles: Ws3dWaterUpdater[] = []
  const wsUniforms = createWs3dShaderUniforms(scene3d.biome.windStrength, scene3d.biome.windAngleRad)

  const textures = await loadSkinTerrainTextures(assetCache, scene3d.skinTheme)
  const splatTex = elevation.buildProceduralSplatTexture(256, 192)
  disposables.push(splatTex)

  const skyDome: SkyDomeHandle = buildSkyDome(zoneRoot, worldW, worldD, disposables)
  const terrainMeshes = buildMultiTierTerrain(zoneRoot, textures, scene3d, elevation, splatTex, wsUniforms, disposables)
  const waterAreas = buildBiomeWater(zoneRoot, scene3d, elevation, splatTex, waterHandles, disposables)

  const bounds = { minX: 0, maxX: worldW, minZ: 0, maxZ: worldD }
  const atmosphere = new Ws3dAtmosphereController(
    assetCache,
    scene3d.biome.weatherDefault,
    bounds,
    waterAreas,
    scene3d.lightBeams,
    scene3d.fogSheets,
  )
  zoneRoot.add(atmosphere.root)

  const safeSpawnXZ = coreToWorldXZ(zoneDef.safeSpawn.x, zoneDef.safeSpawn.y)
  const wildlife = new Ws3dWildlifeController(
    assetCache,
    bounds,
    waterAreas,
    scene3d.biome.dayNightBias === 'twilight' || scene3d.biome.dayNightBias === 'nocturnal',
    safeSpawnXZ,
    elevation,
  )
  zoneRoot.add(wildlife.root)
  void wildlife.spawnAll(scene3d.biome.wildlife)

  const kitLoader = new Ws3dKitLoader(assetCache)
  const [builtKit, builtFoliage] = await Promise.all([
    kitLoader.buildScene(scene3d, elevation, wsUniforms, dayNight),
    buildWs3dFoliage2dLayer(assetCache, scene3d.skinTheme, scene3d.foliage2d, elevation, wsUniforms),
  ])
  zoneRoot.add(builtKit.root, builtFoliage.root)
  terrainMeshes.push(...builtKit.bridgeMeshes)

  const occluderMeshes = [...builtKit.occluderMeshes, ...builtFoliage.occluderMeshes]
  const occluderGroups: Ws3dOccluderGroup[] = [...builtKit.occluderGroups, ...builtFoliage.occluderGroups]
  const placedDepthCount = builtKit.placedCount + builtFoliage.placedCount
  const spawnY = elevation.getGroundHeight(safeSpawnXZ.wx, safeSpawnXZ.wz)
  const firstLamp = scene3d.lanterns[0]
  const lanternPos: readonly [number, number, number] = firstLamp
    ? [firstLamp.wx, elevation.getGroundHeight(firstLamp.wx, firstLamp.wz) + 2.6, firstLamp.wz]
    : [safeSpawnXZ.wx + 1.6, spawnY + 3.4, safeSpawnXZ.wz - 1.2]
  attachWarmLanternPool(zoneRoot, dayNight, disposables, lanternPos, {
    intensity: 6.8,
    distance: 22,
    withHalo: Boolean(firstLamp),
  })
  const glowLightCount = builtKit.glowLightCount + 1

  const waterPts = elevation.findWaterPoints(8)
  if (waterPts.length > 0 && scene3d.biome.waterKind === 'poison_marsh') {
    const wp = waterPts[0]!
    void atmosphere.spawnFxBillboard('nature/poison-cloud', wp.wx, elevation.waterSurfaceY + 0.35, wp.wz, 1.4, { opacity: 0.72 })
  }

  buildZoneInstancedGrass(zoneRoot, textures.get('shared:grass_strip'), elevation, wsUniforms, disposables, 2200)
  const getGroundHeight = (wx: number, wz: number): number => elevation.getGroundHeight(wx, wz)
  const interactiveMeshes = buildZoneInteractiveMarkers(
    zoneRoot,
    zoneDef,
    options.resourceNodes ?? SHARED_WORLD_RESOURCE_NODES,
    getGroundHeight,
    disposables,
  )

  const raycaster = new THREE.Raycaster()
  const rayDir = new THREE.Vector3()
  const chestHelper = new THREE.Vector3()
  let minOccludingAlpha = 1

  const updateSightlineOccluders = (cameraPos: THREE.Vector3, heroPos: THREE.Vector3, dtSec: number): void => {
    minOccludingAlpha = stepWs3dOccluderGroups(
      occluderGroups,
      occluderMeshes,
      raycaster,
      rayDir,
      chestHelper,
      cameraPos,
      heroPos,
      dtSec,
    )
  }

  return {
    zoneRoot,
    worldWidthM: worldW,
    worldDepthM: worldD,
    coordMapper: DEFAULT_WS3D_COORD_MAPPER,
    weatherDefault: scene3d.biome.weatherDefault,
    biomeTint: {
      skyTintDay: scene3d.biome.skyTintDay,
      skyTintDusk: scene3d.biome.skyTintDusk,
      skyTintNight: scene3d.biome.skyTintNight,
      dayNightBias: scene3d.biome.dayNightBias,
    },
    placedDepthCount,
    hasWaterSurface: waterAreas.length > 0,
    glowLightCount,
    terrainMeshes,
    interactiveMeshes,
    getGroundHeight,
    getWildlifeCount: () => wildlife.getCount(),
    update(deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ) {
      const effectiveWeather = resolveEffectiveWeather(weatherMode, scene3d.biome.weatherDefault)
      updateWs3dShaderUniforms(wsUniforms, deltaSec, elapsedSec, dayNightState, effectiveWeather, scene3d.biome.windStrength, scene3d.biome.windAngleRad)
      skyDome.updateDayNight(dayNightState)
      updateWaterUniforms(waterHandles, elapsedSec, dayNightState, wsUniforms.uWetness.value)
      atmosphere.update(deltaSec, elapsedSec, heroPos, weatherMode, dayNightState, scene3d.biome.windStrength, scene3d.biome.windAngleRad)
      wildlife.update(deltaSec, elapsedSec, dayNightState, camAwayXZ)
      updateSightlineOccluders(cameraPos, heroPos, deltaSec)
    },
    updateSightlineOccluders,
    isPlayerOccluded: () => minOccludingAlpha < 0.95,
    getMinOccludingAlpha: () => minOccludingAlpha,
    dispose() {
      zoneRoot.parent?.remove(zoneRoot)
      builtKit.dispose()
      builtFoliage.dispose()
      atmosphere.dispose()
      wildlife.dispose()
      for (const wh of waterHandles) wh.dispose()
      for (const d of disposables) d.dispose()
      assetCache.disposeZoneTextures(zoneSlug)
    },
  }
}
