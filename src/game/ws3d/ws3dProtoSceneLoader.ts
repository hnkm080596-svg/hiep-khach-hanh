// Canonical 1:1 proto Three.js zone composer: per-zone landscape, shared mesh/texture pool, water, lights, and biome mood.

import * as THREE from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { Ws3dAssetCache } from './ws3dAssets'
import { resolveEffectiveWeather, Ws3dAtmosphereController } from './ws3dAtmosphere'
import { attachWarmLanternPool, type Ws3dDayNightController } from './ws3dDayNight'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { buildZoneInteractiveMarkers } from './ws3dInteractiveMarkers'
import { parseGlbBuffer, stepWs3dOccluderGroups, type Ws3dOccluderGroup } from './ws3dOcclusion'
import { buildProtoInstancedBatches, buildProtoStaticActors } from './ws3dProtoActors'
import {
  resolveProtoSharedAssetDir,
  type ProtoZoneBiomeTheme,
  type ProtoZoneRoute,
} from './ws3dProtoCatalog'
import {
  configureProtoPixelTexture,
  createProtoGltfLoader,
  extractProtoPartsFromGltf,
  loadProtoMeshBank,
  loadProtoOverrideTextures,
  type ProtoZonePayload,
} from './ws3dProtoMeshBank'
import { createProtoCoordMapper, type Ws3dCoordMapper, type Ws3dWutongScene } from './ws3dProtoSchema'
import {
  applyWsTerrainShader,
  createWs3dShaderUniforms,
  updateWs3dShaderUniforms,
  type Ws3dShaderUniforms,
} from './ws3dShaders'
import { buildSkyDome } from './ws3dTerrain'
import {
  buildWaterSurfaceRipples,
  createBiomeWaterMaterial,
  updateWaterUniforms,
  type Ws3dWaterArea,
  type Ws3dWaterUpdater,
} from './ws3dWater'
import { Ws3dWildlifeController, type Ws3dWildlifeElevation } from './ws3dWildlife'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'

const MAX_PROTO_POINT_LIGHTS = 12
const MIN_LIGHT_SPACING_M = 4.0

export interface Ws3dProtoZoneOptions {
  readonly assetCache: Ws3dAssetCache
  readonly dayNight: Ws3dDayNightController
  readonly zoneDef: WorldZoneDef
  readonly payload: ProtoZonePayload
  readonly resourceNodes?: readonly SharedResourceNodeDef[]
}

async function buildProtoLandscape(
  root: THREE.Group,
  assetCache: Ws3dAssetCache,
  gltfLoader: GLTFLoader,
  route: ProtoZoneRoute,
  sharedAssetDir: string,
  scene: Ws3dWutongScene,
  sharedUniforms: Ws3dShaderUniforms,
  terrainMeshes: THREE.Mesh[],
  disposables: { dispose: () => void }[],
): Promise<void> {
  const [glbBuf, rawAlbedo] = await Promise.all([
    assetCache.fetchArrayBuffer(`${route.sceneDir}/${scene.landscape.glb}`),
    assetCache.loadTexture(
      Ws3dAssetCache.zoneAssetKey(route.textureNamespace, scene.landscape.albedoTexture),
      `${sharedAssetDir}/${scene.landscape.albedoTexture}`,
      { srgb: true, repeat: true, fallbackColorHex: 0x5c7244 },
    ),
  ])
  if (!glbBuf || glbBuf.byteLength <= 12) return
  const parsed = await parseGlbBuffer(gltfLoader, glbBuf, assetCache.resolveUrl(`${route.sceneDir}/`))
  if (!parsed) return

  const parts = extractProtoPartsFromGltf(parsed)
  const hasLoadedExternalAlbedo = !(rawAlbedo instanceof THREE.DataTexture)
  const externalAlbedo = rawAlbedo.clone()
  configureProtoPixelTexture(externalAlbedo, true, false)
  externalAlbedo.wrapS = THREE.RepeatWrapping
  externalAlbedo.wrapT = THREE.RepeatWrapping
  disposables.push(externalAlbedo)

  const worldW = Math.max(1, scene.boundsM.maxX - scene.boundsM.minX)
  const worldD = Math.max(1, scene.boundsM.maxZ - scene.boundsM.minZ)
  const landGroup = new THREE.Group()
  landGroup.name = `WS3D_Proto_${route.slug}_Landscape`

  for (const part of parts) {
    const mat = part.baseMaterial.clone()
    if (hasLoadedExternalAlbedo || !mat.map) mat.map = externalAlbedo
    configureProtoPixelTexture(mat.map, true)
    mat.roughness = Math.max(0.88, Number.isFinite(mat.roughness) ? mat.roughness : 0.92)
    mat.metalness = 0.02
    applyWsTerrainShader(
      mat,
      { splatTex: null, dirtTex: null, flagstoneTex: null, pebbleTex: null, worldW, worldD, groundRepeatM: 1 },
      sharedUniforms,
    )
    const mesh = new THREE.Mesh(part.geometry, mat)
    mesh.applyMatrix4(part.localMatrix)
    mesh.receiveShadow = true
    mesh.castShadow = false
    landGroup.add(mesh)
    terrainMeshes.push(mesh)
    disposables.push(part.geometry, part.baseMaterial, mat)
    for (const tex of part.embeddedTextures) disposables.push(tex)
  }
  root.add(landGroup)
}

function buildProtoWaterPlanes(
  root: THREE.Group,
  scene: Ws3dWutongScene,
  theme: ProtoZoneBiomeTheme,
  waterHandles: Ws3dWaterUpdater[],
  disposables: { dispose: () => void }[],
): Ws3dWaterArea[] {
  const areas: Ws3dWaterArea[] = []
  for (const wp of scene.waterPlanes) {
    const w = Math.max(0.5, wp.size[0])
    const d = Math.max(0.5, wp.size[1])
    const handle = createBiomeWaterMaterial(theme.waterKind, theme.waterTintShallow, theme.waterTintDeep, {
      bankWidthM: Math.max(1.2, Math.min(w, d) * 0.28),
    })
    const geo = new THREE.PlaneGeometry(w, d)
    geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(geo, handle.material)
    mesh.name = wp.id
    mesh.position.set(wp.center[0], wp.waterY, wp.center[2])
    mesh.renderOrder = 2
    disposables.push(geo)
    waterHandles.push(handle)
    root.add(mesh)
    areas.push({
      minX: wp.center[0] - w * 0.5,
      maxX: wp.center[0] + w * 0.5,
      minZ: wp.center[2] - d * 0.5,
      maxZ: wp.center[2] + d * 0.5,
    })
  }
  const ripples = buildWaterSurfaceRipples(root, areas, scene.waterPlanes[0]?.waterY ?? -0.25, disposables)
  if (ripples) waterHandles.push(ripples)
  return areas
}

function buildProtoPointLights(
  root: THREE.Group,
  scene: Ws3dWutongScene,
  zoneDef: WorldZoneDef,
  coordMapper: Ws3dCoordMapper,
  heightfield: Ws3dHeightfield,
  dayNight: Ws3dDayNightController,
  disposables: { dispose: () => void }[],
): number {
  const [sx, sy, sz] = scene.anchors.spawn
  const placed: Array<{ readonly x: number; readonly z: number }> = []
  const tryPlace = (pos: readonly [number, number, number], minSpacing: number, color: string, intensity: number, distance: number, withHalo: boolean): void => {
    if (placed.length >= MAX_PROTO_POINT_LIGHTS) return
    if (placed.some((p) => Math.hypot(p.x - pos[0], p.z - pos[2]) < minSpacing)) return
    placed.push({ x: pos[0], z: pos[2] })
    attachWarmLanternPool(root, dayNight, disposables, pos, { color, intensity, distance, withHalo })
  }

  // Anchor warm overhead golden-amber PointLight pools at spawn plaza and main NPC/Inn hubs (no floating mid-road discs);
  // attach soft radial-gradient halo sprites only to real scene lamp fixtures.
  tryPlace([sx + 1.2, sy + 3.4, sz - 1.0], MIN_LIGHT_SPACING_M, '#ffbc62', 7.8, 24, false)
  const hubCandidates: Array<{ readonly wx: number; readonly wz: number }> = [
    ...(zoneDef.npcPlacements ?? []).map((n) => coordMapper.coreToWorldXZ(n.position.x, n.position.y)),
    ...zoneDef.relayStations.map((r) => coordMapper.coreToWorldXZ(r.position.x, r.position.y)),
    { wx: scene.anchors.shrine[0], wz: scene.anchors.shrine[2] },
  ]
  for (const hub of hubCandidates) {
    if (placed.length >= 4) break
    const gy = heightfield.sampleHeight(hub.wx, hub.wz)
    tryPlace([hub.wx + 1.0, gy + 3.4, hub.wz - 0.8], 7.5, '#ffb85a', 6.8, 21, false)
  }

  const ranked = [...scene.pointLights].sort((a, b) => Math.hypot(a.pos[0] - sx, a.pos[2] - sz) - Math.hypot(b.pos[0] - sx, b.pos[2] - sz))
  for (const item of ranked) {
    const distToSpawn = Math.hypot(item.pos[0] - sx, item.pos[2] - sz)
    tryPlace(item.pos, MIN_LIGHT_SPACING_M, item.color, Math.min(9.5, Math.max(2.6, item.intensity)), Math.max(12, Math.min(28, item.distance)), distToSpawn <= 36)
  }
  return placed.length
}

function createHeightfieldWildlifeAdapter(
  heightfield: Ws3dHeightfield,
  waterAreas: readonly Ws3dWaterArea[],
  waterSurfaceY: number,
): Ws3dWildlifeElevation {
  const waterPoints = waterAreas.map((w) => ({ wx: (w.minX + w.maxX) * 0.5, wz: (w.minZ + w.maxZ) * 0.5 }))
  return {
    waterSurfaceY,
    getGroundHeight: (wx, wz) => heightfield.sampleHeight(wx, wz),
    isDryAt: (wx, wz) =>
      heightfield.isWalkable(wx, wz) &&
      !waterAreas.some((w) => wx >= w.minX && wx <= w.maxX && wz >= w.minZ && wz <= w.maxZ),
    getTierElevation: () => 0,
    hasWater: () => waterPoints.length > 0,
    findWaterPoints: (maxCount = 12) => waterPoints.slice(0, maxCount),
  }
}

export async function buildWs3dProtoZone(options: Ws3dProtoZoneOptions): Promise<Ws3dZoneHandle> {
  const { assetCache, dayNight, zoneDef, payload } = options
  const { route, scene, heightfield } = payload
  const theme = route.biomeTheme
  const sharedAssetDir = resolveProtoSharedAssetDir(scene)
  const coordMapper = createProtoCoordMapper(scene, zoneDef)
  const zoneRoot = new THREE.Group()
  zoneRoot.name = `WS3D_Proto_${route.slug}_${zoneDef.id}`

  const disposables: { dispose: () => void }[] = []
  const waterHandles: Ws3dWaterUpdater[] = []
  const terrainMeshes: THREE.Mesh[] = []
  const occluderMeshes: THREE.Mesh[] = []
  const occluderGroups: Ws3dOccluderGroup[] = []
  const wsUniforms = createWs3dShaderUniforms(theme.windStrength, theme.windAngleRad)
  const gltfLoader = createProtoGltfLoader(assetCache, sharedAssetDir, route.textureNamespace)
  const depthMatCache = new Map<string, THREE.MeshDepthMaterial>()

  const worldW = Math.max(16, scene.boundsM.maxX - scene.boundsM.minX)
  const worldD = Math.max(16, scene.boundsM.maxZ - scene.boundsM.minZ)
  const skyDome = buildSkyDome(zoneRoot, worldW, worldD, disposables)
  skyDome.mesh.position.set(
    (scene.boundsM.minX + scene.boundsM.maxX) * 0.5,
    scene.boundsM.minY,
    (scene.boundsM.minZ + scene.boundsM.maxZ) * 0.5,
  )

  const [, meshBank, overrideTextures] = await Promise.all([
    buildProtoLandscape(
      zoneRoot,
      assetCache,
      gltfLoader,
      route,
      sharedAssetDir,
      scene,
      wsUniforms,
      terrainMeshes,
      disposables,
    ),
    loadProtoMeshBank(assetCache, gltfLoader, scene, sharedAssetDir, disposables),
    loadProtoOverrideTextures(assetCache, scene, sharedAssetDir, route.textureNamespace, disposables),
  ])

  const actorsCtx = {
    root: zoneRoot,
    scene,
    meshBank,
    overrideTextures,
    depthMatCache,
    sharedUniforms: wsUniforms,
    terrainMeshes,
    occluderMeshes,
    occluderGroups,
    disposables,
  }
  const staticCount = buildProtoStaticActors(actorsCtx)
  const instCount = buildProtoInstancedBatches(actorsCtx)
  const waterAreas = buildProtoWaterPlanes(zoneRoot, scene, theme, waterHandles, disposables)
  const glowLightCount = buildProtoPointLights(zoneRoot, scene, zoneDef, coordMapper, heightfield, dayNight, disposables)

  const atmosphere = new Ws3dAtmosphereController(
    assetCache,
    theme.weatherDefault,
    scene.anchors.playableBoundsM,
    waterAreas,
  )
  zoneRoot.add(atmosphere.root)

  const waterSurfaceY = scene.waterPlanes[0]?.waterY ?? -0.25
  if (theme.waterKind === 'poison_marsh' && waterAreas.length > 0) {
    const wa = waterAreas[0]!
    void atmosphere.spawnFxBillboard(
      'nature/poison-cloud',
      (wa.minX + wa.maxX) * 0.5,
      waterSurfaceY + 0.35,
      (wa.minZ + wa.maxZ) * 0.5,
      1.4,
      { opacity: 0.72 },
    )
  }

  const spawnXZ = { wx: scene.anchors.spawn[0], wz: scene.anchors.spawn[2] }
  const isDarkBiome = theme.biomeTint.dayNightBias === 'twilight' || theme.biomeTint.dayNightBias === 'nocturnal'
  const wildlife = new Ws3dWildlifeController(
    assetCache,
    scene.anchors.playableBoundsM,
    waterAreas,
    isDarkBiome,
    spawnXZ,
    createHeightfieldWildlifeAdapter(heightfield, waterAreas, waterSurfaceY),
  )
  zoneRoot.add(wildlife.root)
  void wildlife.spawnAll(theme.wildlife)

  const getGroundHeight = (wx: number, wz: number): number => heightfield.sampleHeight(wx, wz)
  const interactiveMeshes = buildZoneInteractiveMarkers(
    zoneRoot,
    zoneDef,
    options.resourceNodes ?? SHARED_WORLD_RESOURCE_NODES,
    getGroundHeight,
    disposables,
    coordMapper,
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
    coordMapper,
    heightfield,
    weatherDefault: theme.weatherDefault,
    biomeTint: theme.biomeTint,
    placedDepthCount: staticCount + instCount,
    hasWaterSurface: waterAreas.length > 0,
    glowLightCount,
    terrainMeshes,
    interactiveMeshes,
    getGroundHeight,
    getWildlifeCount: () => wildlife.getCount(),
    update(deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ) {
      const effectiveWeather = resolveEffectiveWeather(weatherMode, theme.weatherDefault)
      updateWs3dShaderUniforms(
        wsUniforms,
        deltaSec,
        elapsedSec,
        dayNightState,
        effectiveWeather,
        theme.windStrength,
        theme.windAngleRad,
      )
      skyDome.updateDayNight(dayNightState)
      updateWaterUniforms(waterHandles, elapsedSec, dayNightState, wsUniforms.uWetness.value)
      atmosphere.update(deltaSec, elapsedSec, heroPos, weatherMode, dayNightState, theme.windStrength, theme.windAngleRad)
      wildlife.update(deltaSec, elapsedSec, dayNightState, camAwayXZ)
      updateSightlineOccluders(cameraPos, heroPos, deltaSec)
    },
    updateSightlineOccluders,
    isPlayerOccluded: () => minOccludingAlpha < 0.95,
    getMinOccludingAlpha: () => minOccludingAlpha,
    dispose() {
      zoneRoot.parent?.remove(zoneRoot)
      atmosphere.dispose()
      wildlife.dispose()
      for (const wh of waterHandles) wh.dispose()
      for (const d of disposables) d.dispose()
      assetCache.disposeZoneTextures(route.textureNamespace)
    },
  }
}
