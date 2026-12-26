import { isIndoorOrDungeonZoneId } from './ws3dLivingWorldTypes'
// Canonical 1:1 proto & original Three.js zone composer: smooth splat landscape, water, lights, 4 seasons, and episodic wind.

import * as THREE from 'three'
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import { SHARED_WORLD_RESOURCE_NODES } from '@/data/professions/wuXingWorldNodes'
import { Ws3dAssetCache } from './ws3dAssets'
import { Ws3dAtmosphereController } from './ws3dAtmosphere'
import type { Ws3dDayNightController, Ws3dDayNightState } from './ws3dDayNight'
import { buildProtoDynamicLightPool, type Ws3dDynamicLightPool } from './ws3dDynamicLightPool'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { stepZoneDiegeticWorldProps } from './ws3dDiegeticWorldProps'
import { buildProtoInteractiveMarkersWithBoats } from './ws3dInteractiveMarkers'
import { parseGlbBuffer, probeWs3dHeadSilhouette, stepWs3dOccluderGroups, type Ws3dOccluderGroup } from './ws3dOcclusion'
import {
  buildEmbeddedLandscapePart, buildProtoWaterPlanes, computeEpisodicShaderWind,
  createHeightfieldWildlifeAdapter, createProtoLivingWorldRuntime, resolvePrimaryHearth, resolveSceneHearths,
  type Ws3dEmbeddedTerrainMaps,
} from './ws3dOriginalZoneHelpers'
import { WS3D_QUALITY_SPECS, type Ws3dActiveSeason, type Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import { enforceSinglePassSubtree } from './ws3dMaterialPolicy'
import { loadMountainCloudBanks } from './ws3dMountainClouds'
import { createProtoSeasonFxBundle, type Ws3dSeasonGroundFxDiagnostics } from './ws3dSeasonGroundFx'
import { isInsideHearthMelt, isInsideShelterBoxes } from './ws3dSnowFootprints'
import { buildProtoInstancedBatches, buildProtoStaticActors, type ProtoBoatSpot } from './ws3dProtoActors'
import { resolveProtoSharedAssetDir, type ProtoZoneBiomeTheme, type ProtoZoneRoute } from './ws3dProtoCatalog'
import {
  configureProtoPixelTexture, configureProtoSmoothTexture, createProtoGltfLoader,
  extractProtoPartsFromGltf, isProtoActorWalkableSurface, loadProtoMeshBank, loadProtoOverrideTextures,
  type ProtoZonePayload,
} from './ws3dProtoMeshBank'
import { createProtoCoordMapper, type Ws3dWutongScene } from './ws3dProtoSchema'
import { applyWsTerrainShader, createWs3dShaderUniforms, type Ws3dShaderUniforms } from './ws3dShaders'
import { buildSkyDome } from './ws3dTerrain'
import { Ws3dPixelFxSky } from './ws3dPixelFxSky'
import { updateWaterUniforms, type Ws3dWaterArea, type Ws3dWaterUpdater } from './ws3dWater'
import { buildWs3dGrassCarpet, collectScalableGrassInstancedMeshes, createSplatCpuSampler, type Ws3dSplatReader } from './ws3dGrassCarpet'
import { Ws3dWalkableSurfaceIndex } from './ws3dWalkableSurface'
import {
  bakeHeightfieldDepthTexture, buildWaterfallPlungePoolFx, createPlanarWaterReflection,
  isPlanarWaterReflectionSupportedForQuality, resolveWaterfallPlungeAnchor,
  type BakedDepthMapResult, type WaterfallPlungeAnchor, type Ws3dWaterReflectionController,
} from './ws3dWaterReflection'

import { extractSpatialLayoutFromProtoScene } from '@/game/audio/ws3dSceneAudioExtractor'
import { Ws3dSpatialAmbientSystem } from '@/game/audio/Ws3dSpatialAmbientSystem'
import { Ws3dChoppableTreeController } from './Ws3dChoppableTreeController'
import { Ws3dWildlifeController } from './ws3dWildlife'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'
const yieldMacrotask = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

export type { Ws3dSeasonGroundFxDiagnostics }

export interface Ws3dProtoZoneHandle extends Ws3dZoneHandle {
  readonly precompilePrePasses?: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => Promise<void>
  readonly renderPrePasses: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) => void
  readonly syncSeasonGroundState: (activeSeason: Ws3dActiveSeason) => void
  readonly pushSeasonGroundFx: (wx: number, wz: number, dirX: number, dirZ: number, strength: number, dashBoost: number, activeSeason?: Ws3dActiveSeason) => void
  readonly stepSeasonGroundFx: (deltaSec: number, elapsedSec: number, heroPos: THREE.Vector3, activeSeason: Ws3dActiveSeason, snowAmount?: number) => void
  readonly getSeasonGroundFxDiagnostics: () => Ws3dSeasonGroundFxDiagnostics
}

export interface Ws3dProtoZoneOptions {
  readonly assetCache: Ws3dAssetCache; readonly dayNight: Ws3dDayNightController
  readonly zoneDef: WorldZoneDef; readonly payload: ProtoZonePayload; readonly resourceNodes?: readonly SharedResourceNodeDef[]
}

function resolveLandscapeTexUrl(relPath: string, sceneDir: string, sharedAssetDir: string): string {
  if (relPath.startsWith('assets/')) return relPath
  return relPath.startsWith('textures/') ? `${sharedAssetDir}/${relPath}` : `${sceneDir}/${relPath}`
}

async function loadOptionalTerrainTex(
  assetCache: Ws3dAssetCache, namespace: string, relPath: string | undefined, sceneDir: string, sharedAssetDir: string,
  options: { readonly isSrgb: boolean; readonly repeat: boolean; readonly smooth: boolean; readonly flipY: boolean },
  disposables: { dispose: () => void }[],
): Promise<THREE.Texture | null> {
  if (!relPath) return null
  const raw = await assetCache.loadTexture(
    Ws3dAssetCache.zoneAssetKey(namespace, relPath), resolveLandscapeTexUrl(relPath, sceneDir, sharedAssetDir),
    { srgb: options.isSrgb, repeat: options.repeat, linearFilter: options.smooth, fallbackColorHex: 0x6e7858 },
  )
  if (raw instanceof THREE.DataTexture) return null
  const cloned = raw.clone()
  if (options.smooth) configureProtoSmoothTexture(cloned, options.isSrgb, options.flipY, options.repeat)
  else { configureProtoPixelTexture(cloned, options.isSrgb, options.flipY); cloned.wrapS = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; cloned.wrapT = options.repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping }
  disposables.push(cloned); return cloned
}

function configureAndCloneAlbedo(rawAlbedo: THREE.Texture, smoothGround: boolean, disposables: { dispose: () => void }[]): { externalAlbedo: THREE.Texture; hasLoadedExternalAlbedo: boolean } {
  const hasLoadedExternalAlbedo = !(rawAlbedo instanceof THREE.DataTexture)
  const externalAlbedo = rawAlbedo.clone()
  if (smoothGround) configureProtoSmoothTexture(externalAlbedo, true, false, true)
  else { configureProtoPixelTexture(externalAlbedo, true, false); externalAlbedo.wrapS = THREE.RepeatWrapping; externalAlbedo.wrapT = THREE.RepeatWrapping }
  disposables.push(externalAlbedo)
  return { externalAlbedo, hasLoadedExternalAlbedo }
}

function addStandardTerrainPart(
  part: ReturnType<typeof extractProtoPartsFromGltf>[number], landGroup: THREE.Group, externalAlbedo: THREE.Texture,
  hasLoadedExternalAlbedo: boolean, smoothGround: boolean, terrainMaps: Ws3dEmbeddedTerrainMaps, worldW: number, worldD: number,
  sharedUniforms: Ws3dShaderUniforms, terrainMeshes: THREE.Mesh[], disposables: { dispose: () => void }[],
): void {
  const mat = part.baseMaterial.clone()
  if (hasLoadedExternalAlbedo || !mat.map) mat.map = externalAlbedo
  if (smoothGround) configureProtoSmoothTexture(mat.map, true, undefined, true)
  else configureProtoPixelTexture(mat.map, true)
  mat.roughness = Math.max(0.88, Number.isFinite(mat.roughness) ? mat.roughness : 0.92); mat.metalness = 0.02
  applyWsTerrainShader(mat, terrainMaps.splatTex ? { splatTex: terrainMaps.splatTex, dirtTex: terrainMaps.dirtTex, flagstoneTex: null, pebbleTex: terrainMaps.pebbleTex, secondaryTurfTex: terrainMaps.secondaryTurfTex ?? null, worldW, worldD, worldOriginX: terrainMaps.worldOriginX, worldOriginZ: terrainMaps.worldOriginZ, groundRepeatM: terrainMaps.groundRepeatM } : { splatTex: null, dirtTex: null, flagstoneTex: null, pebbleTex: null, secondaryTurfTex: null, worldW, worldD, groundRepeatM: 1 }, sharedUniforms)
  const mesh = new THREE.Mesh(part.geometry, mat)
  mesh.applyMatrix4(part.localMatrix); mesh.receiveShadow = true; mesh.castShadow = false
  landGroup.add(mesh); terrainMeshes.push(mesh); disposables.push(part.geometry, part.baseMaterial, mat)
  for (const tex of part.embeddedTextures) disposables.push(tex)
}

async function buildProtoLandscape(input: {
  readonly root: THREE.Group; readonly assetCache: Ws3dAssetCache; readonly gltfLoader: GLTFLoader
  readonly route: ProtoZoneRoute; readonly sharedAssetDir: string; readonly scene: Ws3dWutongScene
  readonly heightfield: Ws3dHeightfield; readonly theme: ProtoZoneBiomeTheme; readonly smoothGround: boolean
  readonly sharedUniforms: Ws3dShaderUniforms; readonly bakedDepth: BakedDepthMapResult
  readonly waterReflection: Ws3dWaterReflectionController; readonly waterfallPlunge: WaterfallPlungeAnchor | null
  readonly terrainMeshes: THREE.Mesh[]; readonly waterHandles: Ws3dWaterUpdater[]
  readonly embeddedWaterAreas: Ws3dWaterArea[]; readonly disposables: { dispose: () => void }[]
}): Promise<{ readonly detectedPondY: number | null; readonly splatTex: THREE.Texture | null; readonly splatSampler: Ws3dSplatReader | null; readonly grassCarpetGroup: THREE.Group | null }> {
  const {
    root, assetCache, gltfLoader, route, sharedAssetDir, scene, heightfield, theme, smoothGround,
    sharedUniforms, bakedDepth, waterReflection, waterfallPlunge, terrainMeshes, waterHandles, embeddedWaterAreas, disposables,
  } = input
  const [glbBuf, rawAlbedo, splatTex, dirtTex, pebbleTex, secondaryTurfTex, grassStripTex] = await Promise.all([
    assetCache.fetchArrayBuffer(`${route.sceneDir}/${scene.landscape.glb}`),
    assetCache.loadTexture(
      Ws3dAssetCache.zoneAssetKey(route.textureNamespace, scene.landscape.albedoTexture),
      resolveLandscapeTexUrl(scene.landscape.albedoTexture, route.sceneDir, sharedAssetDir),
      { srgb: true, repeat: true, linearFilter: smoothGround, fallbackColorHex: 0x5c7244 },
    ),
    loadOptionalTerrainTex(assetCache, route.textureNamespace, scene.landscape.splatTexture, route.sceneDir, sharedAssetDir, { isSrgb: false, repeat: false, smooth: smoothGround, flipY: true }, disposables),
    loadOptionalTerrainTex(assetCache, route.textureNamespace, scene.landscape.earthTexture, route.sceneDir, sharedAssetDir, { isSrgb: true, repeat: true, smooth: smoothGround, flipY: true }, disposables),
    loadOptionalTerrainTex(assetCache, route.textureNamespace, scene.landscape.pebbleTexture, route.sceneDir, sharedAssetDir, { isSrgb: true, repeat: true, smooth: smoothGround, flipY: true }, disposables),
    loadOptionalTerrainTex(assetCache, route.textureNamespace, 'assets/ws3d/original_kits/core_song_ming/textures/dtd_moss_clearing.png', route.sceneDir, sharedAssetDir, { isSrgb: true, repeat: true, smooth: smoothGround, flipY: true }, disposables),
    loadOptionalTerrainTex(assetCache, route.textureNamespace, 'assets/ws3d/original_kits/core_song_ming/textures/dtd_ws_grass_strips.png', route.sceneDir, sharedAssetDir, { isSrgb: true, repeat: false, smooth: false, flipY: false }, disposables),
  ])
  const splatSampler = splatTex ? createSplatCpuSampler(splatTex, scene.boundsM) : null
  if (!glbBuf || glbBuf.byteLength <= 12) return { detectedPondY: null, splatTex, splatSampler, grassCarpetGroup: null }
  const parsed = await parseGlbBuffer(gltfLoader, glbBuf, assetCache.resolveUrl(`${route.sceneDir}/`))
  if (!parsed) return { detectedPondY: null, splatTex, splatSampler, grassCarpetGroup: null }

  const parts = extractProtoPartsFromGltf(parsed)
  const { externalAlbedo, hasLoadedExternalAlbedo } = configureAndCloneAlbedo(rawAlbedo, smoothGround, disposables)
  const worldW = Math.max(1, scene.boundsM.maxX - scene.boundsM.minX)
  const worldD = Math.max(1, scene.boundsM.maxZ - scene.boundsM.minZ)
  const terrainMaps: Ws3dEmbeddedTerrainMaps = {
    splatTex, dirtTex, pebbleTex, secondaryTurfTex, groundRepeatM: scene.landscape.groundRepeatM ?? 4.8,
    smoothGround, worldOriginX: scene.boundsM.minX, worldOriginZ: scene.boundsM.minZ, hasLoadedExternalAlbedo,
    depthMap: bakedDepth.texture, depthBounds: bakedDepth.boundsVec4, waterReflection, waterfallPlungePos: waterfallPlunge,
  }
  const landGroup = new THREE.Group()
  landGroup.name = `WS3D_Proto_${route.slug}_Landscape`
  const preserveEmbedded = scene.landscape.preserveEmbeddedMaterials === true
  let detectedPondY: number | null = null

  for (const part of parts) {
    if (preserveEmbedded) {
      const pondY = buildEmbeddedLandscapePart({
        part, landGroup, scene, theme, externalAlbedo, terrainMaps, worldW, worldD,
        sharedUniforms, terrainMeshes, waterHandles, waterAreas: embeddedWaterAreas, disposables,
      })
      if (pondY !== null && detectedPondY === null) detectedPondY = pondY
    } else {
      addStandardTerrainPart(part, landGroup, externalAlbedo, hasLoadedExternalAlbedo, smoothGround, terrainMaps, worldW, worldD, sharedUniforms, terrainMeshes, disposables)
    }
  }
  landGroup.updateMatrixWorld(true); landGroup.matrixWorldAutoUpdate = false
  landGroup.traverse((obj) => { obj.matrixAutoUpdate = false; obj.matrixWorldAutoUpdate = false })
  root.add(landGroup)
  let grassCarpetGroup: THREE.Group | null = null
  if (splatTex && splatSampler) {
    await yieldMacrotask()
    const hasWater = embeddedWaterAreas.length > 0 || scene.waterPlanes.length > 0
    const waterY = scene.waterPlanes[0]?.waterY ?? detectedPondY ?? 0
    const minGroundY = hasWater ? waterY + 0.18 : Number.NEGATIVE_INFINITY
    grassCarpetGroup = buildWs3dGrassCarpet({
      root, scene, heightfield, splatTex, splatSampler, grassAlbedoTex: hasLoadedExternalAlbedo ? externalAlbedo : null,
      grassStripTex, groundRepeatM: terrainMaps.groundRepeatM, sharedUniforms, disposables, minGroundY,
    })
  }
  return { detectedPondY, splatTex, splatSampler, grassCarpetGroup }
}

interface NorthParallaxHandle {
  readonly mesh: THREE.Mesh
  readonly parallaxX: number
  readonly material: THREE.MeshBasicMaterial
}

async function loadNorthParallaxBackdrop(input: {
  readonly root: THREE.Group
  readonly assetCache: Ws3dAssetCache
  readonly namespace: string
  readonly sceneDir: string
  readonly sharedAssetDir: string
  readonly spec: ProtoZoneBiomeTheme['northParallaxBackdrop']
  readonly waterReflection: Ws3dWaterReflectionController
  readonly disposables: { dispose: () => void }[]
}): Promise<NorthParallaxHandle | null> {
  const { spec } = input
  if (!spec) return null
  const tex = await loadOptionalTerrainTex(
    input.assetCache, input.namespace, spec.texture, input.sceneDir, input.sharedAssetDir,
    { isSrgb: true, repeat: false, smooth: true, flipY: true }, input.disposables,
  )
  if (!tex) return null
  if (spec.repeatX && spec.repeatX > 1) {
    tex.wrapS = THREE.MirroredRepeatWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.repeat.set(spec.repeatX, 1)
    tex.needsUpdate = true
  }
  const geo = new THREE.PlaneGeometry(spec.widthM, spec.heightM)
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, alphaTest: 0.02, depthWrite: false, fog: false, side: THREE.FrontSide,
  })
  mat.customProgramCacheKey = () => 'ws3d_north_backdrop_feather_v1'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNpRawUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNpRawUv = uv;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vNpRawUv;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\nfloat npEdgeX = smoothstep(0.0, 0.14, vNpRawUv.x) * smoothstep(1.0, 0.86, vNpRawUv.x);\nfloat npEdgeY = smoothstep(0.0, 0.12, vNpRawUv.y);\ndiffuseColor.a *= npEdgeX * npEdgeY;',
      )
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = 'WS3D_NorthParallaxBackdrop'
  mesh.position.set(0, spec.baseYM + spec.heightM * 0.5, spec.zM)
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.raycast = (): void => undefined
  input.root.add(mesh)
  input.waterReflection.addExcludedObject(mesh)
  input.disposables.push(geo, mat)
  return { mesh, parallaxX: spec.parallaxX, material: mat }
}

function collectProtoSilhouetteMeshes(zoneRoot: THREE.Group, scene: Ws3dWutongScene): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  zoneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return
    const slot = typeof obj.userData.ws3dMeshSlot === 'string' ? obj.userData.ws3dMeshSlot : ''
    if (!slot) return
    const def = scene.meshes[slot]
    if (!def || isProtoActorWalkableSurface(slot, def.category)) return
    if (def.category === 'building' || def.category === 'wall_fence' || def.category === 'gate') {
      out.push(obj)
    }
  })
  return out
}

interface OccluderBoundsEntry {
  readonly mesh: THREE.Mesh
  readonly worldSphere: THREE.Sphere
}

function buildMeshBoundsEntries(meshes: readonly THREE.Mesh[]): readonly OccluderBoundsEntry[] {
  const out: OccluderBoundsEntry[] = []
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false)
    const worldSphere = new THREE.Sphere()
    if (mesh instanceof THREE.InstancedMesh) {
      if (!mesh.boundingSphere) mesh.computeBoundingSphere()
      if (mesh.boundingSphere) worldSphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld)
      else worldSphere.radius = -1
    } else {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      if (mesh.geometry.boundingSphere) worldSphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
      else worldSphere.radius = -1
    }
    out.push({ mesh, worldSphere })
  }
  return out
}

function filterEntriesAlongSegment(
  entries: readonly OccluderBoundsEntry[],
  segStart: THREE.Vector3,
  segEnd: THREE.Vector3,
  padM: number,
  tmpClosest: THREE.Vector3,
  out: THREE.Mesh[],
): void {
  out.length = 0
  const dx = segEnd.x - segStart.x
  const dy = segEnd.y - segStart.y
  const dz = segEnd.z - segStart.z
  const lenSq = dx * dx + dy * dy + dz * dz
  for (const entry of entries) {
    const s = entry.worldSphere
    if (!(s.radius > 0)) {
      out.push(entry.mesh)
      continue
    }
    const c = s.center
    const t = lenSq > 1e-6
      ? Math.max(0, Math.min(1, ((c.x - segStart.x) * dx + (c.y - segStart.y) * dy + (c.z - segStart.z) * dz) / lenSq))
      : 0
    tmpClosest.set(segStart.x + dx * t, segStart.y + dy * t, segStart.z + dz * t)
    const maxR = s.radius + padM
    if (tmpClosest.distanceToSquared(c) <= maxR * maxR) out.push(entry.mesh)
  }
}

function createProtoOccluderTracker(
  occluderGroups: readonly Ws3dOccluderGroup[], occluderMeshes: readonly THREE.Mesh[], silhouetteMeshes: readonly THREE.Mesh[],
): {
  readonly update: (cameraPos: THREE.Vector3, heroPos: THREE.Vector3, dtSec: number) => void
  readonly getMinAlpha: () => number
  readonly isOccluded: () => boolean
} {
  const raycaster = new THREE.Raycaster(); const rayDir = new THREE.Vector3(); const chestHelper = new THREE.Vector3()
  const probeStart = new THREE.Vector3(); const probeEnd = new THREE.Vector3(); const segEnd = new THREE.Vector3(); const tmpClosest = new THREE.Vector3()
  const groupById = new Map<string, Ws3dOccluderGroup>(occluderGroups.map((g) => [g.id, g]))
  const occEntries = buildMeshBoundsEntries(occluderMeshes)
  const silEntries = buildMeshBoundsEntries(silhouetteMeshes)
  const candidateOcc: THREE.Mesh[] = []; const candidateSil: THREE.Mesh[] = []
  const lastHero = new THREE.Vector3(); const lastCam = new THREE.Vector3()
  let minAlpha = 1; let silhouetteBlocked = false; let accumSec = 0; let hasCast = false
  return {
    update(cameraPos, heroPos, dtSec) {
      accumSec += Math.max(0, dtSec)
      const shouldRaycast = !hasCast || accumSec >= 0.066 || (lastHero.distanceToSquared(heroPos) + lastCam.distanceToSquared(cameraPos)) > 0.0225
      if (shouldRaycast) {
        hasCast = true; accumSec = 0; lastHero.copy(heroPos); lastCam.copy(cameraPos)
        segEnd.set(heroPos.x, heroPos.y + 1.45, heroPos.z - 0.15)
        filterEntriesAlongSegment(silEntries, cameraPos, segEnd, 1.25, tmpClosest, candidateSil)
        filterEntriesAlongSegment(occEntries, cameraPos, segEnd, 1.25, tmpClosest, candidateOcc)
        silhouetteBlocked = candidateSil.length > 0 && probeWs3dHeadSilhouette(candidateSil, raycaster, rayDir, probeStart, probeEnd, cameraPos, heroPos)
      }
      minAlpha = stepWs3dOccluderGroups(occluderGroups, candidateOcc, raycaster, rayDir, chestHelper, cameraPos, heroPos, dtSec, groupById, !shouldRaycast)
    },
    getMinAlpha: () => minAlpha,
    isOccluded: () => minAlpha < 0.95 || silhouetteBlocked,
  }
}

interface NorthParallaxRuntime {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  readonly parallaxX: number
}

function syncNorthParallaxAtmosphere(
  northParallax: NorthParallaxRuntime | null,
  cameraPosX: number,
  dayNightState: Ws3dDayNightState,
  activeSeason: Ws3dActiveSeason,
): void {
  if (!northParallax) return
  northParallax.mesh.position.x = cameraPosX * northParallax.parallaxX
  const duskDim = dayNightState.phase === 'dusk' ? 0.16 : 0
  const lightScale = Math.max(0.20, 1 - Math.min(0.80, dayNightState.nightFactor * 0.82 + duskDim))
  const npColor = northParallax.material.color
  npColor.copy(dayNightState.tintColor).lerp(dayNightState.skyHorizonColor, 0.34).multiplyScalar(lightScale)
  if (activeSeason === 'autumn') { npColor.r *= 1.06; npColor.g *= 0.94; npColor.b *= 0.84 }
  else if (activeSeason === 'winter') { npColor.r *= 0.90; npColor.g *= 0.95; npColor.b *= 1.04 }
  else if (activeSeason === 'spring') { npColor.g *= 1.02; npColor.b *= 0.98 }
}

interface ProtoSnowStampContext {
  readonly heightfield: Ws3dHeightfield
  readonly walkableSurface: Ws3dWalkableSurfaceIndex
  readonly hasWaterSurface: boolean
  readonly waterSurfaceY: number
  readonly waterAreas: readonly Ws3dWaterArea[]
  readonly worldW: number
  readonly worldD: number
  readonly wsUniforms: Ws3dShaderUniforms
}

function checkProtoSnowStampable(wx: number, wy: number, wz: number, ctx: ProtoSnowStampContext): boolean {
  const hfY = ctx.heightfield.sampleHeight(wx, wz)
  const surf = ctx.walkableSurface.resolveSurfaceAt(wx, wz, hfY)
  const isStruct = Boolean(surf && surf.kind !== 'terrain')
  const terrainY = Number.isFinite(hfY) ? hfY : wy
  if (ctx.hasWaterSurface && !isStruct && (terrainY <= ctx.waterSurfaceY + 0.15 || wy <= ctx.waterSurfaceY + 0.15)) return false
  if (!isStruct && !ctx.heightfield.isWalkable(wx, wz)) {
    for (const w of ctx.waterAreas) {
      if (w.maxX - w.minX < ctx.worldW * 1.05 && w.maxZ - w.minZ < ctx.worldD * 1.05 && wx >= w.minX && wx <= w.maxX && wz >= w.minZ && wz <= w.maxZ) {
        return false
      }
    }
  }
  const shelterY = surf?.y ?? (Number.isFinite(wy) ? wy : terrainY)
  return !isInsideShelterBoxes(wx, shelterY, wz, ctx.wsUniforms) && !isInsideHearthMelt(wx, wz, ctx.wsUniforms)
}

function applyProtoQualityProfile(
  profile: Ws3dQualityProfile,
  living: ReturnType<typeof createProtoLivingWorldRuntime>,
  seasonFxBundle: ReturnType<typeof createProtoSeasonFxBundle>,
  atmosphere: Ws3dAtmosphereController,
  dayNight: Ws3dDayNightController,
  lightPool: Ws3dDynamicLightPool,
  waterReflection: Ws3dWaterReflectionController,
  hasWaterSurface: boolean,
): void {
  living.setQualityProfile(profile)
  seasonFxBundle.setQualityProfile(profile)
  atmosphere.setQualityProfile(profile)
  const maxLights = WS3D_QUALITY_SPECS[profile].maxPointLights
  dayNight.setMaxPointLights(maxLights)
  lightPool.syncVisibleBudget(maxLights)
  waterReflection.setEnabled(hasWaterSurface && isPlanarWaterReflectionSupportedForQuality(profile))
  waterReflection.setUpdateStride?.(1)
}

interface ProtoFrameStepContext {
  readonly enableFourSeasons: boolean
  readonly theme: ProtoZoneBiomeTheme
  readonly living: ReturnType<typeof createProtoLivingWorldRuntime>
  readonly dayNight: Ws3dDayNightController
  readonly lightPool: Ws3dDynamicLightPool
  readonly atmosphere: Ws3dAtmosphereController
  readonly seasonFxBundle: ReturnType<typeof createProtoSeasonFxBundle>
  readonly skyDome: ReturnType<typeof buildSkyDome>
  readonly waterHandles: readonly Ws3dWaterUpdater[]
  readonly wsUniforms: Ws3dShaderUniforms
  readonly pixelFxSky: Ws3dPixelFxSky
  readonly mountainClouds: Awaited<ReturnType<typeof loadMountainCloudBanks>>
  readonly northParallax: NorthParallaxRuntime | null
  readonly wildlife: Ws3dWildlifeController; readonly spatialAudio: Ws3dSpatialAmbientSystem
  readonly occluderTracker: ReturnType<typeof createProtoOccluderTracker>
}

function stepProtoZoneFrame(
  ctx: ProtoFrameStepContext,
  deltaSec: number,
  elapsedSec: number,
  cameraPos: THREE.Vector3,
  heroPos: THREE.Vector3,
  dayNightState: Ws3dDayNightState,
  weatherMode: Parameters<Ws3dProtoZoneHandle['update']>[5],
  camAwayXZ: Parameters<Ws3dProtoZoneHandle['update']>[6],
  seasonMode: Parameters<Ws3dProtoZoneHandle['update']>[7],
  scheduleState: Parameters<Ws3dProtoZoneHandle['update']>[8],
  camera?: Parameters<Ws3dProtoZoneHandle['update']>[9],
): void {
  const worldDayCount = scheduleState?.summary.worldDayCount
  const { activeSeason, effectiveWeather, baseWindStrength } = ctx.living.resolveFrameContext(elapsedSec, weatherMode, seasonMode, worldDayCount)
  ctx.dayNight.setActiveSeason(ctx.enableFourSeasons ? activeSeason : 'summer')
  ctx.lightPool.update(heroPos.x, heroPos.z, elapsedSec, dayNightState, ctx.dayNight.getMaxPointLights())
  ctx.atmosphere.setSeason(activeSeason)
  const camYawRad = Math.atan2(cameraPos.x - heroPos.x, cameraPos.z - heroPos.z)
  ctx.atmosphere.update(deltaSec, elapsedSec, heroPos, ctx.enableFourSeasons ? effectiveWeather : weatherMode, dayNightState, baseWindStrength, ctx.theme.windAngleRad, { cameraPos, camYawRad })
  const gustEnvelope01 = ctx.atmosphere.getAmbientWindDiagnostics().gustEnvelope01
  const stepRes = ctx.living.stepFrame(deltaSec, elapsedSec, heroPos, dayNightState, weatherMode, seasonMode, gustEnvelope01, worldDayCount)
  ctx.seasonFxBundle.syncAccumulationState(stepRes.accumState)
  ctx.seasonFxBundle.stepSeasonGroundFx(deltaSec, elapsedSec, heroPos, activeSeason, ctx.wsUniforms.uSeasonSnow.value)
  ctx.skyDome.updateDayNight(dayNightState)
  updateWaterUniforms(ctx.waterHandles, elapsedSec, dayNightState, ctx.wsUniforms.uWetness.value, ctx.wsUniforms.uSeasonSnow.value)
  ctx.pixelFxSky.update(elapsedSec, cameraPos, dayNightState, effectiveWeather, camera)
  ctx.mountainClouds?.update(deltaSec, elapsedSec, dayNightState)
  syncNorthParallaxAtmosphere(ctx.northParallax, cameraPos.x, dayNightState, activeSeason)
  ctx.wildlife.update(deltaSec, elapsedSec, dayNightState, camAwayXZ, scheduleState)
  ctx.spatialAudio.update({ dtSec: deltaSec, heroX: heroPos.x, heroY: heroPos.y, heroZ: heroPos.z, camYawRad, gustEnvelope01, windStrength: baseWindStrength, windAngleRad: ctx.theme.windAngleRad, nightFactor: dayNightState.nightFactor, activeSeason: ctx.enableFourSeasons ? activeSeason : 'summer', effectiveWeather: ctx.enableFourSeasons ? effectiveWeather : weatherMode })
  ctx.occluderTracker.update(cameraPos, heroPos, deltaSec)
}

function disposeProtoZoneResources(
  dayNight: Ws3dDayNightController,
  zoneRoot: THREE.Group,
  seasonFxBundle: ReturnType<typeof createProtoSeasonFxBundle>,
  atmosphere: Ws3dAtmosphereController,
  wildlife: Ws3dWildlifeController,
  waterHandles: readonly Ws3dWaterUpdater[],
  disposables: readonly { dispose: () => void }[],
  assetCache: Ws3dAssetCache,
  textureNamespace: string,
): void {
  dayNight.setActiveSeason('summer')
  zoneRoot.parent?.remove(zoneRoot)
  seasonFxBundle.dispose()
  atmosphere.dispose()
  wildlife.dispose()
  for (const wh of waterHandles) wh.dispose()
  for (const d of disposables) d.dispose()
  assetCache.disposeZoneTextures(textureNamespace)
}

export async function buildWs3dProtoZone(options: Ws3dProtoZoneOptions): Promise<Ws3dProtoZoneHandle> {
  const { assetCache, dayNight, zoneDef, payload } = options
  const { route, scene, heightfield } = payload
  const theme = route.biomeTheme
  const sharedAssetDir = resolveProtoSharedAssetDir(scene)
  const coordMapper = createProtoCoordMapper(scene, route.anchorSafeSpawn ? { ...zoneDef, safeSpawn: route.anchorSafeSpawn } : zoneDef)
  const zoneRoot = new THREE.Group()
  zoneRoot.name = `WS3D_Proto_${route.slug}_${zoneDef.id}`

  const smoothGround = scene.landscape.smoothGroundFilter ?? scene.smoothGroundFilter ?? theme.smoothGroundFilter === true
  const rawFourSeasons = scene.landscape.enableFourSeasons ?? scene.enableFourSeasons ?? theme.enableFourSeasons === true
  const enableFourSeasons = rawFourSeasons && !isIndoorOrDungeonZoneId(zoneDef.id)
  const disposables: { dispose: () => void }[] = []
  const waterHandles: Ws3dWaterUpdater[] = []
  const embeddedWaterAreas: Ws3dWaterArea[] = []
  const terrainMeshes: THREE.Mesh[] = []
  const occluderMeshes: THREE.Mesh[] = []
  const occluderGroups: Ws3dOccluderGroup[] = []
  const wsUniforms = createWs3dShaderUniforms(computeEpisodicShaderWind(theme.windStrength, 0, 'clear'), theme.windAngleRad)
  wsUniforms.uEnableFourSeasons.value = enableFourSeasons ? 1.0 : 0.0
  wsUniforms.uSmoothGround.value = smoothGround ? 1.0 : 0.0
  const primaryHearth = resolvePrimaryHearth(scene)
  const hearths = resolveSceneHearths(scene)
  if (primaryHearth) wsUniforms.uHearthPos.value.set(primaryHearth.wx, primaryHearth.wy, primaryHearth.wz, primaryHearth.radiusM)
  for (let i = 0; i < hearths.length && i < wsUniforms.uHearthPositions.value.length; i += 1) {
    const h = hearths[i]!
    wsUniforms.uHearthPositions.value[i]?.set(h.wx, h.wy, h.wz, h.radiusM)
  }

  const waterBaseY = scene.waterPlanes[0]?.waterY ?? 0
  const waterfallPlunge = resolveWaterfallPlungeAnchor(scene, waterBaseY)
  const waterReflection = createPlanarWaterReflection(waterBaseY)
  const bakedDepth = bakeHeightfieldDepthTexture(heightfield, scene, waterBaseY, disposables)
  disposables.push(waterReflection)
  const gltfLoader = createProtoGltfLoader(assetCache, sharedAssetDir, route.textureNamespace)
  const depthMatCache = new Map<string, THREE.MeshDepthMaterial>()

  const worldW = Math.max(16, scene.boundsM.maxX - scene.boundsM.minX)
  const worldD = Math.max(16, scene.boundsM.maxZ - scene.boundsM.minZ)
  const skyDome = buildSkyDome(zoneRoot, worldW, worldD, disposables)
  skyDome.mesh.position.set((scene.boundsM.minX + scene.boundsM.maxX) * 0.5, scene.boundsM.minY, (scene.boundsM.minZ + scene.boundsM.maxZ) * 0.5)
  skyDome.mesh.updateMatrix(); skyDome.mesh.matrixAutoUpdate = false; skyDome.mesh.matrixWorldAutoUpdate = false
  const pixelFxSky = new Ws3dPixelFxSky(route.zoneId)
  zoneRoot.add(pixelFxSky.mesh)
  disposables.push(pixelFxSky)

  const [landscapeResult, meshBank, overrideTextures, northParallax, mountainClouds] = await Promise.all([
    buildProtoLandscape({
      root: zoneRoot, assetCache, gltfLoader, route, sharedAssetDir, scene, heightfield, theme, smoothGround,
      sharedUniforms: wsUniforms, bakedDepth, waterReflection, waterfallPlunge, terrainMeshes, waterHandles, embeddedWaterAreas, disposables,
    }),
    loadProtoMeshBank(assetCache, gltfLoader, scene, sharedAssetDir, disposables),
    loadProtoOverrideTextures(assetCache, scene, sharedAssetDir, route.textureNamespace, disposables),
    loadNorthParallaxBackdrop({
      root: zoneRoot, assetCache, namespace: route.textureNamespace, sceneDir: route.sceneDir,
      sharedAssetDir, spec: theme.northParallaxBackdrop, waterReflection, disposables,
    }),
    loadMountainCloudBanks({
      root: zoneRoot, assetCache, layers: theme.mountainCloudBanks, waterReflection, disposables,
    }),
  ])
  const { detectedPondY, splatTex, splatSampler, grassCarpetGroup } = landscapeResult
  const boatMeshes: THREE.Mesh[] = []; const boatPositions: ProtoBoatSpot[] = []
  const suppressBoats = route.suppressBoats === true
  const actorsCtx = {
    root: zoneRoot, scene, meshBank, overrideTextures, depthMatCache, sharedUniforms: wsUniforms,
    terrainMeshes, occluderMeshes, occluderGroups, disposables, interactiveMeshes: boatMeshes, boatPositions,
    suppressBoats, excludedStaticActorIds: route.excludedStaticActorIds,
  }
  await yieldMacrotask()
  const staticCount = buildProtoStaticActors(actorsCtx)
  await yieldMacrotask()
  const instCount = buildProtoInstancedBatches(actorsCtx)
  await yieldMacrotask()
  const walkableSurface = new Ws3dWalkableSurfaceIndex(zoneRoot, scene, terrainMeshes)
  const scalableGrassMeshes = collectScalableGrassInstancedMeshes(zoneRoot)
  const getGroundHeight = (wx: number, wz: number): number => {
    const hfY = heightfield.sampleHeight(wx, wz)
    return walkableSurface.resolveSurfaceAt(wx, wz, hfY)?.y ?? hfY
  }
  const waterAreas = [...embeddedWaterAreas, ...buildProtoWaterPlanes(zoneRoot, scene, theme, waterHandles, disposables, waterReflection, bakedDepth)]
  const hasWaterSurface = waterAreas.length > 0
  if (!hasWaterSurface) waterReflection.setEnabled(false)
  if (waterfallPlunge) waterHandles.push(buildWaterfallPlungePoolFx(zoneRoot, waterfallPlunge, wsUniforms, disposables))
  const lightPool = buildProtoDynamicLightPool(zoneRoot, scene, zoneDef, coordMapper, heightfield, disposables)
  lightPool.update(scene.anchors.spawn[0], scene.anchors.spawn[2], 0, dayNight.getState(), dayNight.getMaxPointLights())
  const glowLightCount = lightPool.getSlotCount()

  const atmosphere = new Ws3dAtmosphereController(
    assetCache, theme.weatherDefault, scene.anchors.playableBoundsM, waterAreas, undefined, undefined, getGroundHeight,
    { zoneId: zoneDef.id, sharedUniforms: wsUniforms },
  )
  zoneRoot.add(atmosphere.root); waterReflection.addExcludedObject(atmosphere.root)
  const spawnFxTasks: Promise<void>[] = [
    atmosphere.spawnSceneFxBillboards(scene.fxBillboards).then(() => enforceSinglePassSubtree(atmosphere.root)),
  ]
  const waterSurfaceY = scene.waterPlanes[0]?.waterY ?? detectedPondY ?? -0.25
  if (theme.waterKind === 'poison_marsh' && hasWaterSurface) {
    const wa = waterAreas[0]!
    spawnFxTasks.push(
      atmosphere.spawnFxBillboard('nature/poison-cloud', (wa.minX + wa.maxX) * 0.5, waterSurfaceY + 0.35, (wa.minZ + wa.maxZ) * 0.5, 1.4, { opacity: 0.72 })
        .then(() => enforceSinglePassSubtree(atmosphere.root)),
    )
  }
  const spawnXZ = { wx: scene.anchors.spawn[0], wz: scene.anchors.spawn[2] }
  const isDarkBiome = theme.biomeTint.dayNightBias === 'twilight' || theme.biomeTint.dayNightBias === 'nocturnal'
  const wildlife = new Ws3dWildlifeController(
    assetCache, scene.anchors.playableBoundsM, waterAreas, isDarkBiome, spawnXZ,
    createHeightfieldWildlifeAdapter(heightfield, waterAreas, waterSurfaceY),
  )
  zoneRoot.add(wildlife.root); waterReflection.addExcludedObject(wildlife.root)
  spawnFxTasks.push(wildlife.spawnAll(theme.wildlife).then(() => enforceSinglePassSubtree(wildlife.root)))

  const interactiveMeshes = buildProtoInteractiveMarkersWithBoats({
    zoneRoot, zoneDef, playableBoundsM: scene.anchors.playableBoundsM, boatPositions, boatMeshes,
    suppressBoats, getGroundHeight, disposables, coordMapper, resourceNodes: options.resourceNodes ?? SHARED_WORLD_RESOURCE_NODES,
  })
  const choppableTrees = new Ws3dChoppableTreeController({ zoneRoot, zoneId: zoneDef.id, playableBoundsM: scene.anchors.playableBoundsM, heightfield, coordMapper, getGroundHeight, interactiveMeshes, disposables })
  const silhouetteMeshes = collectProtoSilhouetteMeshes(zoneRoot, scene)
  const occluderTracker = createProtoOccluderTracker(occluderGroups, occluderMeshes, silhouetteMeshes)
  const living = createProtoLivingWorldRuntime({ wsUniforms, theme, primaryHearth, hearths, scalableGrassMeshes, getGroundHeight, enableFourSeasons })
  const seasonFxBundle = createProtoSeasonFxBundle({
    root: zoneRoot, scene, heightfield, splatTex, splatSampler, walkableSurface, grassCarpetGroup, scalableGrassMeshes,
    enableFourSeasons, sharedUniforms: wsUniforms, disposables, getActiveSeason: living.getActiveSeason, waterSurfaceY, hasWater: hasWaterSurface, smoothGround,
  })
  waterReflection.addExcludedObject(grassCarpetGroup)
  waterReflection.addExcludedObject(seasonFxBundle.root)
  waterReflection.addExcludedObject(seasonFxBundle.snowRoot)

  const spatialAudio = new Ws3dSpatialAmbientSystem(extractSpatialLayoutFromProtoScene(zoneDef.id, scene, waterfallPlunge))
  disposables.push(spatialAudio)
  const snowCheckCtx: ProtoSnowStampContext = { heightfield, walkableSurface, hasWaterSurface, waterSurfaceY, waterAreas, worldW, worldD, wsUniforms }
  const frameCtx: ProtoFrameStepContext = {
    enableFourSeasons, theme, living, dayNight, lightPool, atmosphere, seasonFxBundle,
    skyDome, waterHandles, wsUniforms, pixelFxSky, mountainClouds, northParallax, wildlife, spatialAudio, occluderTracker,
  }

  let spawnTimer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([Promise.all(spawnFxTasks), new Promise<void>((r) => { spawnTimer = setTimeout(r, 400) })])
  if (spawnTimer !== undefined) clearTimeout(spawnTimer)
  enforceSinglePassSubtree(atmosphere.root); enforceSinglePassSubtree(wildlife.root)
  zoneRoot.traverse((obj) => { if (obj.userData.ws3dHideInReflection === true) waterReflection.addExcludedObject(obj) })
  return {
    zoneRoot,
    worldWidthM: worldW, worldDepthM: worldD,
    worldCenterX: (scene.boundsM.minX + scene.boundsM.maxX) * 0.5, worldCenterY: scene.anchors.spawn[1], worldCenterZ: (scene.boundsM.minZ + scene.boundsM.maxZ) * 0.5,
    coordMapper, heightfield, choppableTrees, cameraBoundsM: theme.cameraBoundsM,
    weatherDefault: theme.weatherDefault, biomeTint: theme.biomeTint,
    placedDepthCount: staticCount + instCount, hasWaterSurface, glowLightCount, terrainMeshes, interactiveMeshes, getGroundHeight,
    getWildlifeCount: () => wildlife.getCount(),
    addReflectionExcludedObject: waterReflection.addExcludedObject,
    syncSeasonGroundState(activeSeason) {
      living.syncActiveSeason(activeSeason)
      seasonFxBundle.syncAccumulationState({ ...living.getAccumulationState(), activeSeason })
      seasonFxBundle.syncSeasonGroundState(activeSeason)
    },
    pushSeasonGroundFx: seasonFxBundle.pushSeasonGroundFx,
    stepSeasonGroundFx: seasonFxBundle.stepSeasonGroundFx, getSeasonGroundFxDiagnostics: seasonFxBundle.getDiagnostics,
    setSeasonMode(mode, context) {
      const active = living.setSeasonMode(mode, context)
      dayNight.setActiveSeason(enableFourSeasons ? active : 'summer')
      atmosphere.setSeason(active)
      seasonFxBundle.syncAccumulationState(living.getAccumulationState())
      seasonFxBundle.syncSeasonGroundState(active)
    },
    bindLivingWorldControllers(controllers) {
      living.bindControllers(controllers)
      seasonFxBundle.syncAccumulationState(living.getAccumulationState())
    },
    canStampSnowAt(wx, wy, wz) {
      return checkProtoSnowStampable(wx, wy, wz, snowCheckCtx)
    },
    setLiveTunerOverrides(overrides) {
      living.setLiveTunerOverrides(overrides)
      seasonFxBundle.syncAccumulationState(living.getAccumulationState())
    },
    setQualityProfile(profile) {
      applyProtoQualityProfile(profile, living, seasonFxBundle, atmosphere, dayNight, lightPool, waterReflection, hasWaterSurface)
    },
    triggerHeroPushImpulse(wx, wz, dirX, dirZ, strength, dashBoost, activeSeason) {
      living.triggerHeroPushImpulse(wx, wz, dirX, dirZ, strength, dashBoost, activeSeason)
      seasonFxBundle.pushSeasonGroundFx(wx, wz, dirX, dirZ, strength, dashBoost, activeSeason ?? living.getActiveSeason())
    },
    precompilePrePasses(renderer, sc, camera) {
      return waterReflection.precompilePrePasses ? waterReflection.precompilePrePasses(renderer, sc, camera) : Promise.resolve()
    },
    renderPrePasses(renderer, sc, camera) {
      waterReflection.renderPrePasses(renderer, sc, camera)
    },
    update(deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ, seasonMode, scheduleState, camera) {
      stepProtoZoneFrame(frameCtx, deltaSec, elapsedSec, cameraPos, heroPos, dayNightState, weatherMode, camAwayXZ, seasonMode, scheduleState, camera)
      stepZoneDiegeticWorldProps(zoneRoot, elapsedSec); choppableTrees.step(deltaSec, heroPos)
    },
    updateSightlineOccluders: occluderTracker.update,
    isPlayerOccluded: () => occluderTracker.isOccluded(),
    getMinOccludingAlpha: occluderTracker.getMinAlpha,
    dispose() {
      disposeProtoZoneResources(dayNight, zoneRoot, seasonFxBundle, atmosphere, wildlife, waterHandles, disposables, assetCache, route.textureNamespace)
    },
  }
}
