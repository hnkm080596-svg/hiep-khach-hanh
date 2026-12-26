// Pure multi-tier WS 3D zone composer: v2 scene3d.json, Ws3dElevationField, Skin Slots, 3D kit, 2D foliage, water, and wildlife.

import * as THREE from 'three'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import type { EffectiveScheduleState } from '@/core/world/WorldScheduleSystem'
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
import type { Ws3dGroundWakeField } from './ws3dGroundWakeField'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { stepZoneDiegeticWorldProps } from './ws3dDiegeticWorldProps'
import { buildZoneInteractiveMarkers } from './ws3dInteractiveMarkers'
import {
  resolveActiveSeason,
  resolveSeasonWeatherDefault,
  resolveSeasonWeights,
  type Ws3dActiveSeason,
  type Ws3dLiveTunerOverrides,
  type Ws3dQualityProfile,
  type Ws3dSeasonMode,
} from './ws3dLivingWorldTypes'
import { Ws3dSeasonAccumulationController } from './ws3dSeasonAccumulation'
import { isInsideHearthMelt, isInsideShelterBoxes } from './ws3dSnowFootprints'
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
import { createWs3dShaderUniforms, getSeasonFoliageTintColor, updateWs3dShaderUniforms } from './ws3dShaders'
import {
  buildMultiTierTerrain,
  buildSkyDome,
  buildZoneInstancedGrass,
  loadSkinTerrainTextures,
  type SkyDomeHandle,
} from './ws3dTerrain'
import { Ws3dPixelFxSky } from './ws3dPixelFxSky'
import { extractSpatialLayoutFromManifest } from '@/game/audio/ws3dSceneAudioExtractor'
import { Ws3dSpatialAmbientSystem } from '@/game/audio/Ws3dSpatialAmbientSystem'
import { buildBiomeWater, updateWaterUniforms, type Ws3dWaterUpdater } from './ws3dWater'
import { Ws3dWildlifeController } from './ws3dWildlife'

export interface Ws3dZoneBuildOptions {
  readonly assetCache: Ws3dAssetCache
  readonly dayNight: Ws3dDayNightController
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly resourceNodes?: readonly SharedResourceNodeDef[]
}

export interface Ws3dZoneCameraBoundsM {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
}

export interface Ws3dZoneHandle {
  readonly zoneRoot: THREE.Group
  readonly worldWidthM: number
  readonly worldDepthM: number
  readonly worldCenterX?: number
  readonly worldCenterY?: number
  readonly worldCenterZ?: number
  readonly cameraBoundsM?: Ws3dZoneCameraBoundsM
  readonly coordMapper: Ws3dCoordMapper
  readonly heightfield?: Ws3dHeightfield
  readonly choppableTrees?: import('./Ws3dChoppableTreeController').Ws3dChoppableTreeController
  readonly weatherDefault: string
  readonly biomeTint: Ws3dDayNightBiomeTint
  readonly placedDepthCount: number
  readonly hasWaterSurface: boolean
  readonly glowLightCount: number
  readonly terrainMeshes: readonly THREE.Mesh[]
  readonly interactiveMeshes: readonly THREE.Mesh[]
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly getWildlifeCount: () => number
  readonly addReflectionExcludedObject?: (obj: THREE.Object3D | null | undefined) => void
  readonly setSeasonMode?: (
    mode: Ws3dSeasonMode,
    context?: { readonly elapsedSec?: number; readonly worldDayCount?: number; readonly worldTimeOfDay01?: number },
  ) => void
  readonly bindLivingWorldControllers?: (controllers: {
    readonly groundWakeField?: Ws3dGroundWakeField | null
    readonly seasonAccumulation?: Ws3dSeasonAccumulationController | null
    readonly worldDayCount?: number
    readonly worldTimeOfDay01?: number
    readonly simElapsedSeconds?: number
  }) => void
  readonly canStampSnowAt?: (wx: number, wy: number, wz: number) => boolean
  readonly setLiveTunerOverrides?: (overrides: Ws3dLiveTunerOverrides) => void
  readonly setQualityProfile?: (profile: Ws3dQualityProfile) => void
  readonly triggerHeroPushImpulse?: (
    wx: number,
    wz: number,
    dirX: number,
    dirZ: number,
    strength: number,
    dashBoost: number,
    activeSeason?: Ws3dActiveSeason,
    heroGroundY?: number,
  ) => void
  readonly update: (
    deltaSec: number,
    elapsedSec: number,
    cameraPos: THREE.Vector3,
    heroPos: THREE.Vector3,
    dayNight: Ws3dDayNightState,
    weatherMode: WeatherOverrideMode,
    camAwayXZ: THREE.Vector3,
    seasonMode?: Ws3dSeasonMode,
    scheduleState?: EffectiveScheduleState,
    camera?: THREE.PerspectiveCamera,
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

interface ZoneLivingState {
  activeSeasonMode: Ws3dSeasonMode
  lastElapsedSec: number
  lastWorldDayCount: number | undefined
  lastWorldTimeOfDay01: number | undefined
  externalAccum: Ws3dSeasonAccumulationController | null
  groundWakeField: Ws3dGroundWakeField | null
}

function syncZoneAccumUniforms(
  wsUniforms: ReturnType<typeof createWs3dShaderUniforms>,
  state: ZoneLivingState,
  fallbackAccum: Ws3dSeasonAccumulationController,
): void {
  const st = (state.externalAccum ?? fallbackAccum).getState()
  wsUniforms.uSeasonSnow.value = st.seasonSnow01
  wsUniforms.uGrassWither.value = st.grassWither01
  wsUniforms.uLeafAccum01.value = st.leafPresence01
}

function applyZoneSeasonMode(
  state: ZoneLivingState,
  fallbackAccum: Ws3dSeasonAccumulationController,
  wsUniforms: ReturnType<typeof createWs3dShaderUniforms>,
  dayNight: Ws3dDayNightController,
  atmosphere: Ws3dAtmosphereController,
  mode: Ws3dSeasonMode,
  context?: { readonly elapsedSec?: number; readonly worldDayCount?: number; readonly worldTimeOfDay01?: number },
): void {
  const prevMode = state.activeSeasonMode
  if (context?.elapsedSec !== undefined) state.lastElapsedSec = context.elapsedSec
  if (context?.worldDayCount !== undefined) state.lastWorldDayCount = context.worldDayCount
  if (context?.worldTimeOfDay01 !== undefined) state.lastWorldTimeOfDay01 = context.worldTimeOfDay01
  state.activeSeasonMode = mode
  const active = resolveActiveSeason(mode, state.lastElapsedSec, state.lastWorldDayCount)
  if (!state.externalAccum) {
    fallbackAccum.setSeasonMode(mode, active)
    if (mode === 'auto' && prevMode !== 'auto' && state.lastWorldTimeOfDay01 !== undefined) {
      fallbackAccum.seedFromAutoTimeOfDay(active, state.lastWorldTimeOfDay01)
    }
  }
  dayNight.setActiveSeason(active)
  atmosphere.setSeason(active)
  wsUniforms.uSeasonFoliageTint.value.copy(getSeasonFoliageTintColor(active))
  const [w0, w1, w2, w3] = resolveSeasonWeights(active)
  wsUniforms.uSeasonWeights.value.set(w0, w1, w2, w3)
  syncZoneAccumUniforms(wsUniforms, state, fallbackAccum)
}

function applyZoneControllers(
  state: ZoneLivingState,
  fallbackAccum: Ws3dSeasonAccumulationController,
  wsUniforms: ReturnType<typeof createWs3dShaderUniforms>,
  controllers: {
    readonly seasonAccumulation?: Ws3dSeasonAccumulationController | null
    readonly groundWakeField?: Ws3dGroundWakeField | null
    readonly simElapsedSeconds?: number
    readonly worldDayCount?: number
    readonly worldTimeOfDay01?: number
  },
): void {
  if (controllers.simElapsedSeconds !== undefined) state.lastElapsedSec = controllers.simElapsedSeconds
  if (controllers.worldDayCount !== undefined) state.lastWorldDayCount = controllers.worldDayCount
  if (controllers.worldTimeOfDay01 !== undefined) state.lastWorldTimeOfDay01 = controllers.worldTimeOfDay01
  if ('seasonAccumulation' in controllers) state.externalAccum = controllers.seasonAccumulation ?? null
  if ('groundWakeField' in controllers) {
    state.groundWakeField = controllers.groundWakeField ?? null
    state.groundWakeField?.writeUniforms(wsUniforms)
  }
  syncZoneAccumUniforms(wsUniforms, state, fallbackAccum)
}

interface ZoneFrameContext {
  readonly state: ZoneLivingState
  readonly fallbackAccum: Ws3dSeasonAccumulationController
  readonly wsUniforms: ReturnType<typeof createWs3dShaderUniforms>
  readonly scene3d: Ws3dSceneManifest
  readonly skyDome: SkyDomeHandle
  readonly pixelFxSky: Ws3dPixelFxSky
  readonly waterHandles: readonly Ws3dWaterUpdater[]
  readonly atmosphere: Ws3dAtmosphereController
  readonly wildlife: Ws3dWildlifeController
  readonly spatialAudio: Ws3dSpatialAmbientSystem
  readonly updateSightlineOccluders: (cameraPos: THREE.Vector3, heroPos: THREE.Vector3, dtSec: number) => void
}

function stepBuiltZoneFrame(
  ctx: ZoneFrameContext,
  deltaSec: number,
  elapsedSec: number,
  cameraPos: THREE.Vector3,
  heroPos: THREE.Vector3,
  dayNightState: Ws3dDayNightState,
  weatherMode: WeatherOverrideMode,
  camAwayXZ: THREE.Vector3,
  seasonMode?: Ws3dSeasonMode,
  scheduleState?: EffectiveScheduleState,
  camera?: THREE.PerspectiveCamera,
): void {
  ctx.state.lastElapsedSec = elapsedSec
  if (scheduleState?.summary.worldDayCount !== undefined) ctx.state.lastWorldDayCount = scheduleState.summary.worldDayCount
  const effectiveMode = seasonMode ?? ctx.state.activeSeasonMode
  const effectiveSeason = resolveActiveSeason(effectiveMode, elapsedSec, ctx.state.lastWorldDayCount)
  const seasonDefault = resolveSeasonWeatherDefault(effectiveSeason, ctx.scene3d.biome.weatherDefault)
  const effectiveWeather = resolveEffectiveWeather(weatherMode, seasonDefault)
  const atmosMode: WeatherOverrideMode = weatherMode === 'biome' ? (effectiveWeather as WeatherOverrideMode) : weatherMode
  const accumState = ctx.state.externalAccum
    ? ctx.state.externalAccum.getState()
    : ctx.fallbackAccum.step(deltaSec, effectiveSeason, effectiveWeather, effectiveMode)
  ctx.state.groundWakeField?.writeUniforms(ctx.wsUniforms)
  updateWs3dShaderUniforms(ctx.wsUniforms, deltaSec, elapsedSec, dayNightState, effectiveWeather, ctx.scene3d.biome.windStrength, ctx.scene3d.biome.windAngleRad, {
    season: effectiveSeason,
    snowOverride: accumState.seasonSnow01,
    grassWither: accumState.grassWither01,
    leafAccum01: accumState.leafPresence01,
  })
  ctx.skyDome.updateDayNight(dayNightState)
  ctx.pixelFxSky.update(elapsedSec, cameraPos, dayNightState, effectiveWeather, camera)
  updateWaterUniforms(ctx.waterHandles, elapsedSec, dayNightState, ctx.wsUniforms.uWetness.value, ctx.wsUniforms.uSeasonSnow.value)
  const camYawRad = Math.atan2(cameraPos.x - heroPos.x, cameraPos.z - heroPos.z)
  ctx.atmosphere.setSeason(effectiveSeason)
  ctx.atmosphere.update(deltaSec, elapsedSec, heroPos, atmosMode, dayNightState, ctx.scene3d.biome.windStrength, ctx.scene3d.biome.windAngleRad, { cameraPos, camYawRad })
  const gustEnvelope01 = ctx.atmosphere.getAmbientWindDiagnostics().gustEnvelope01
  ctx.spatialAudio.update({ dtSec: deltaSec, heroX: heroPos.x, heroY: heroPos.y, heroZ: heroPos.z, camYawRad, gustEnvelope01, windStrength: ctx.scene3d.biome.windStrength, windAngleRad: ctx.scene3d.biome.windAngleRad, nightFactor: dayNightState.nightFactor, activeSeason: effectiveSeason, effectiveWeather })
  ctx.wildlife.update(deltaSec, elapsedSec, dayNightState, camAwayXZ, scheduleState)
  ctx.updateSightlineOccluders(cameraPos, heroPos, deltaSec)
}

function disposeBuiltZoneResources(
  zoneRoot: THREE.Group,
  builtKit: { dispose: () => void },
  builtFoliage: { dispose: () => void },
  atmosphere: Ws3dAtmosphereController,
  wildlife: Ws3dWildlifeController,
  waterHandles: readonly Ws3dWaterUpdater[],
  disposables: readonly { dispose: () => void }[],
  assetCache: Ws3dAssetCache,
  zoneSlug: string,
): void {
  zoneRoot.parent?.remove(zoneRoot)
  builtKit.dispose()
  builtFoliage.dispose()
  atmosphere.dispose()
  wildlife.dispose()
  for (const wh of waterHandles) wh.dispose()
  for (const d of disposables) d.dispose()
  assetCache.disposeZoneTextures(zoneSlug)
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
  const pixelFxSky = new Ws3dPixelFxSky(zoneDef.id)
  zoneRoot.add(pixelFxSky.mesh)
  disposables.push(pixelFxSky)
  const terrainMeshes = buildMultiTierTerrain(zoneRoot, textures, scene3d, elevation, splatTex, wsUniforms, disposables)
  const waterAreas = buildBiomeWater(zoneRoot, scene3d, elevation, splatTex, waterHandles, disposables)

  const getGroundHeight = (wx: number, wz: number): number => elevation.getGroundHeight(wx, wz)
  const bounds = { minX: 0, maxX: worldW, minZ: 0, maxZ: worldD }
  const atmosphere = new Ws3dAtmosphereController(
    assetCache,
    scene3d.biome.weatherDefault,
    bounds,
    waterAreas,
    scene3d.lightBeams,
    scene3d.fogSheets,
    getGroundHeight,
    { zoneId: zoneDef.id, sharedUniforms: wsUniforms },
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
  const occluderGroupById = new Map<string, Ws3dOccluderGroup>(occluderGroups.map((g) => [g.id, g]))
  let minOccludingAlpha = 1
  let occRayAccumSec = 0
  let hasOccRaycast = false
  const lastOccHeroPos = new THREE.Vector3()
  const lastOccCamPos = new THREE.Vector3()
  const livingState: ZoneLivingState = {
    activeSeasonMode: 'summer',
    lastElapsedSec: 0,
    lastWorldDayCount: undefined,
    lastWorldTimeOfDay01: undefined,
    externalAccum: null,
    groundWakeField: null,
  }
  const fallbackAccum = new Ws3dSeasonAccumulationController('summer', 'summer')

  const updateSightlineOccluders = (cameraPos: THREE.Vector3, heroPos: THREE.Vector3, dtSec: number): void => {
    occRayAccumSec += Math.max(0, dtSec)
    const movedSq = lastOccHeroPos.distanceToSquared(heroPos) + lastOccCamPos.distanceToSquared(cameraPos)
    const shouldRaycast = !hasOccRaycast || occRayAccumSec >= 0.066 || movedSq > 0.0225
    if (shouldRaycast) {
      hasOccRaycast = true
      occRayAccumSec = 0
      lastOccHeroPos.copy(heroPos)
      lastOccCamPos.copy(cameraPos)
    }
    minOccludingAlpha = stepWs3dOccluderGroups(
      occluderGroups,
      occluderMeshes,
      raycaster,
      rayDir,
      chestHelper,
      cameraPos,
      heroPos,
      dtSec,
      occluderGroupById,
      !shouldRaycast,
    )
  }

  const spatialAudio = new Ws3dSpatialAmbientSystem(extractSpatialLayoutFromManifest(scene3d))
  disposables.push(spatialAudio)
  const frameCtx: ZoneFrameContext = {
    state: livingState, fallbackAccum, wsUniforms, scene3d, skyDome, pixelFxSky, waterHandles, atmosphere, wildlife, spatialAudio, updateSightlineOccluders,
  }

  return {
    zoneRoot,
    worldWidthM: worldW,
    worldDepthM: worldD,
    worldCenterX: worldW * 0.5,
    worldCenterY: spawnY,
    worldCenterZ: worldD * 0.5,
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
    setSeasonMode(mode, context) {
      applyZoneSeasonMode(livingState, fallbackAccum, wsUniforms, dayNight, atmosphere, mode, context)
    },
    bindLivingWorldControllers(controllers) {
      applyZoneControllers(livingState, fallbackAccum, wsUniforms, controllers)
    },
    canStampSnowAt(wx, wy, wz) {
      const streamWater = elevation.sampleStreamMask(wx, wz).water
      const dryWalkable = streamWater < 0.08 || (elevation.isDryAt(wx, wz) && streamWater >= 0.18)
      return dryWalkable && !isInsideShelterBoxes(wx, wy, wz, wsUniforms) && !isInsideHearthMelt(wx, wz, wsUniforms)
    },
    update(deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ, seasonMode, scheduleState, camera) {
      stepBuiltZoneFrame(frameCtx, deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ, seasonMode, scheduleState, camera)
      stepZoneDiegeticWorldProps(zoneRoot, elapsedSec)
    },
    updateSightlineOccluders,
    isPlayerOccluded: () => minOccludingAlpha < 0.95,
    getMinOccludingAlpha: () => minOccludingAlpha,
    dispose() {
      disposeBuiltZoneResources(zoneRoot, builtKit, builtFoliage, atmosphere, wildlife, waterHandles, disposables, assetCache, zoneSlug)
    },
  }
}
