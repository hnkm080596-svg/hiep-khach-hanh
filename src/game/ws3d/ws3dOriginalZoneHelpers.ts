// Original-zone helpers: Nearest/smooth splat landscape materials, pixel/organic water, hearth, grass LOD, and episodic wind.

import * as THREE from 'three'
import { enforceSinglePassMaterial } from './ws3dMaterialPolicy'
import { resolveEffectiveWeather, type ActiveWeatherKind } from './ws3dAtmosphere'
import type { Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dWaterPoint } from './ws3dElevation'
import type { Ws3dGroundWakeField } from './ws3dGroundWakeField'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { applyGrassDensityScale, type ScalableGrassEntry } from './ws3dGrassCarpet'
import {
  DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, resolveActiveSeason, resolveSeasonWeatherDefault,
  WS3D_QUALITY_SPECS, type Ws3dActiveSeason,
  type Ws3dLiveTunerOverrides, type Ws3dQualityProfile, type Ws3dSeasonMode,
} from './ws3dLivingWorldTypes'
import type { ProtoZoneBiomeTheme } from './ws3dProtoCatalog'
import { configureProtoPixelTexture, configureProtoSmoothTexture, type ProtoMeshPart } from './ws3dProtoMeshBank'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import type { WeatherOverrideMode } from './ws3dSchema'
import { Ws3dSeasonAccumulationController, type Ws3dSeasonAccumulationState } from './ws3dSeasonAccumulation'
import {
  applyWsTerrainShader, computeSnowAwareSeasonWeights, getSeasonFoliageTintColor,
  updateWs3dShaderUniforms, WS3D_MAX_HEARTHS, type Ws3dShaderUniforms,
} from './ws3dShaders'
import { buildWaterSurfaceRipples, createBiomeWaterMaterial, type Ws3dWaterArea, type Ws3dWaterUpdater } from './ws3dWater'
import { stripCleftFoamTriangles, type BakedDepthMapResult, type WaterfallPlungeAnchor, type Ws3dWaterReflectionController } from './ws3dWaterReflection'
import type { Ws3dWildlifeElevation } from './ws3dWildlife'

export type Ws3dWaterLanternTuple = readonly [number, number, number, number]

export interface Ws3dPrimaryHearth {
  readonly wx: number; readonly wy: number; readonly wz: number; readonly radiusM: number
}

export interface Ws3dEmbeddedTerrainMaps {
  readonly splatTex: THREE.Texture | null; readonly dirtTex: THREE.Texture | null; readonly pebbleTex: THREE.Texture | null
  readonly secondaryTurfTex?: THREE.Texture | null
  readonly groundRepeatM: number; readonly smoothGround: boolean; readonly worldOriginX: number; readonly worldOriginZ: number
  readonly hasLoadedExternalAlbedo?: boolean; readonly depthMap?: THREE.Texture | null; readonly depthBounds?: THREE.Vector4
  readonly waterReflection?: Ws3dWaterReflectionController | null; readonly waterfallPlungePos?: WaterfallPlungeAnchor | null
}

export interface EmbeddedLandscapePartInput {
  readonly part: ProtoMeshPart; readonly landGroup: THREE.Group; readonly scene: Ws3dWutongScene
  readonly theme: ProtoZoneBiomeTheme; readonly externalAlbedo: THREE.Texture; readonly terrainMaps?: Ws3dEmbeddedTerrainMaps
  readonly worldW: number; readonly worldD: number; readonly sharedUniforms: Ws3dShaderUniforms
  readonly terrainMeshes: THREE.Mesh[]; readonly waterHandles: Ws3dWaterUpdater[]
  readonly waterAreas: Ws3dWaterArea[]; readonly disposables: { dispose: () => void }[]
}

type EmbeddedPartKind = 'pond_water' | 'sea_water' | 'sea_foam' | 'void_black' | 'solid'

export function computeEpisodicShaderWind(
  baseWindStrength: number,
  gustEnvelope01: number,
  effectiveWeather: ActiveWeatherKind,
): number {
  const safeBase = Number.isFinite(baseWindStrength) ? Math.max(0.08, Math.min(2.5, baseWindStrength)) : 0.5
  const clampedGust = Number.isFinite(gustEnvelope01) ? Math.max(0, Math.min(1, gustEnvelope01)) : 0
  const rainFloor = effectiveWeather === 'rain' ? 0.28 : 0.0
  const activeGust = Math.max(clampedGust, rainFloor)
  const peakWind = Math.max(0.06, safeBase * 0.65)
  return 0.045 + (peakWind - 0.045) * activeGust
}

function classifyEmbeddedLandscapePart(part: ProtoMeshPart): EmbeddedPartKind {
  const matName = (part.baseMaterial.name || '').toLowerCase()
  const meshName = (part.meshName || '').toLowerCase()
  if (matName.includes('mat_pond_water') || meshName.includes('pondwater')) return 'pond_water'
  if (matName.includes('mat_sea_water') || meshName.includes('seaskirt')) return 'sea_water'
  if (matName.includes('mat_sea_foam') || meshName.includes('foamring')) return 'sea_foam'
  if (matName.includes('mat_void_black') || meshName.startsWith('voidblack')) return 'void_black'
  return 'solid'
}

function selectNearestLanternLights(
  pointLights: Ws3dWutongScene['pointLights'], cx: number, cz: number,
): Ws3dWaterLanternTuple[] {
  return pointLights
    .filter((pt) => pt.intensity > 0.01)
    .map((pt) => ({ pt, dist: Math.hypot(pt.pos[0] - cx, pt.pos[2] - cz) }))
    .sort((a, b) => a.dist - b.dist)
    .slice(0, 4)
    .map(({ pt }) => [pt.pos[0], pt.pos[1], pt.pos[2], Math.min(10, Math.max(1.5, pt.intensity))])
}

export function resolveSceneHearths(scene: Ws3dWutongScene): Ws3dPrimaryHearth[] {
  return (scene.hearthZones ?? []).slice(0, WS3D_MAX_HEARTHS).map((h) => ({
    wx: h.wx, wy: h.wy, wz: h.wz, radiusM: h.radiusM,
  }))
}

export function resolvePrimaryHearth(scene: Ws3dWutongScene): Ws3dPrimaryHearth | null {
  const first = scene.hearthZones?.[0]
  return first ? { wx: first.wx, wy: first.wy, wz: first.wz, radiusM: first.radiusM } : null
}

function computePartWorldBox(part: ProtoMeshPart): THREE.Box3 {
  if (!part.geometry.boundingBox) part.geometry.computeBoundingBox()
  const box = new THREE.Box3()
  if (part.geometry.boundingBox) box.copy(part.geometry.boundingBox).applyMatrix4(part.localMatrix)
  else box.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 0, 2))
  return box
}

function registerPartDisposables(part: ProtoMeshPart, disposables: { dispose: () => void }[], extra?: THREE.Material): void {
  disposables.push(part.geometry, part.baseMaterial)
  if (extra) disposables.push(extra)
  for (const tex of part.embeddedTextures) disposables.push(tex)
}

function resolvePixelWaterMode(scene: Ws3dWutongScene, theme: ProtoZoneBiomeTheme): boolean {
  return scene.landscape?.pixelWaterMode ?? scene.pixelWaterMode ?? theme.pixelWaterMode === true
}

function configureTerrainTexture(tex: THREE.Texture | null, isSrgb: boolean, smooth: boolean, repeat: boolean): void {
  if (!tex) return
  if (smooth) { configureProtoSmoothTexture(tex, isSrgb, undefined, repeat); return }
  configureProtoPixelTexture(tex, isSrgb)
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
}

function buildEmbeddedWaterMesh(input: EmbeddedLandscapePartInput, isPond: boolean): number | null {
  const { part, landGroup, scene, theme, terrainMaps, waterHandles, waterAreas, disposables } = input
  const box = computePartWorldBox(part)
  const lanternLights = selectNearestLanternLights(scene.pointLights, (box.min.x + box.max.x) * 0.5, (box.min.z + box.max.z) * 0.5)
  const waterHandle = createBiomeWaterMaterial(
    isPond ? 'lake' : 'sea',
    isPond ? (theme.waterTintShallow || '#7de6d5') : '#4ecac0',
    isPond ? (theme.waterTintDeep || '#1b6d6e') : '#0a4856',
    {
      isEmbeddedMesh: true, lanternLights, pixelWaterMode: resolvePixelWaterMode(scene, theme),
      flowDir: isPond ? undefined : [0, 1],
      depthMap: terrainMaps?.depthMap, depthBounds: terrainMaps?.depthBounds,
      reflectionMap: terrainMaps?.waterReflection?.renderTarget.texture,
      waterfallPlungePos: terrainMaps?.waterfallPlungePos,
    },
  )
  const mesh = new THREE.Mesh(part.geometry, waterHandle.material)
  mesh.name = part.meshName || (isPond ? 'WS3D_EmbeddedPondWater' : 'WS3D_EmbeddedSeaWater')
  mesh.applyMatrix4(part.localMatrix); mesh.userData.ws3dHideInReflection = true
  mesh.renderOrder = 2; mesh.castShadow = false; mesh.receiveShadow = false
  landGroup.add(mesh); waterHandles.push(waterHandle)
  terrainMaps?.waterReflection?.registerWaterMaterial(waterHandle.material)
  terrainMaps?.waterReflection?.registerWaterMesh?.(mesh)
  terrainMaps?.waterReflection?.addExcludedObject(mesh)
  waterAreas.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z })
  registerPartDisposables(part, disposables)
  return box.max.y
}

function buildEmbeddedFoamMesh(input: EmbeddedLandscapePartInput): void {
  const { part, landGroup, terrainMaps, disposables } = input
  const mat = part.baseMaterial.clone()
  if (mat.map) { configureProtoPixelTexture(mat.map, true); mat.map.wrapS = THREE.RepeatWrapping; mat.map.wrapT = THREE.RepeatWrapping }
  mat.emissive.setHex(0x000000); mat.emissiveMap = null; mat.color.setHex(0x88cfc9)
  mat.opacity = Math.min(mat.opacity, 0.42); mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide
  enforceSinglePassMaterial(mat)
  const cleftX = terrainMaps?.waterfallPlungePos?.wx
  const foamGeo = cleftX !== undefined ? stripCleftFoamTriangles(part.geometry, part.localMatrix, cleftX) : part.geometry
  if (foamGeo !== part.geometry) disposables.push(foamGeo)
  const mesh = new THREE.Mesh(foamGeo, mat)
  mesh.name = part.meshName || 'WS3D_EmbeddedSeaFoam'
  mesh.applyMatrix4(part.localMatrix); mesh.userData.ws3dHideInReflection = true
  mesh.renderOrder = 3; mesh.castShadow = false; mesh.receiveShadow = false
  landGroup.add(mesh); terrainMaps?.waterReflection?.addExcludedObject(mesh)
  registerPartDisposables(part, disposables, mat)
}

function bevelShallowPavingRimNormals(geometry: THREE.BufferGeometry, meshName?: string): void {
  if (!meshName || !meshName.toLowerCase().includes('paving')) return
  const posAttr = geometry.getAttribute('position')
  const normAttr = geometry.getAttribute('normal')
  if (!(posAttr instanceof THREE.BufferAttribute) || !(normAttr instanceof THREE.BufferAttribute)) return
  const idxAttr = geometry.getIndex()
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3)
  const shallowVerts = new Set<number>()
  for (let t = 0; t < triCount; t += 1) {
    const a = idxAttr ? idxAttr.getX(t * 3) : t * 3
    const b = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1
    const c = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2
    if (Math.abs((normAttr.getY(a) + normAttr.getY(b) + normAttr.getY(c)) / 3) >= 0.2) continue
    const spanY = Math.max(posAttr.getY(a), posAttr.getY(b), posAttr.getY(c)) - Math.min(posAttr.getY(a), posAttr.getY(b), posAttr.getY(c))
    if (spanY > 0.001 && spanY <= 0.085) shallowVerts.add(a).add(b).add(c)
  }
  const targetNy = 0.62
  const horizMag = Math.sqrt(1 - targetNy * targetNy)
  for (const vi of shallowVerts) {
    const nx = normAttr.getX(vi); const nz = normAttr.getZ(vi); const hLen = Math.hypot(nx, nz)
    const scale = hLen > 1e-4 ? horizMag / hLen : 0
    normAttr.setXYZ(vi, nx * scale, targetNy, nz * scale)
  }
  if (shallowVerts.size > 0) normAttr.needsUpdate = true
}

function buildEmbeddedSolidMesh(input: EmbeddedLandscapePartInput): void {
  const { part, landGroup, scene, theme, externalAlbedo, terrainMaps, worldW, worldD, sharedUniforms, terrainMeshes, disposables } = input
  bevelShallowPavingRimNormals(part.geometry, part.meshName)
  const mat = part.baseMaterial.clone()
  const matNameLower = (part.baseMaterial.name || '').toLowerCase()
  const isTurfTerrain =
    matNameLower.includes('turf') ||
    (!matNameLower.includes('shoal') && !matNameLower.includes('cliff') && !matNameLower.includes('paving') && !matNameLower.includes('rock'))
  const smoothGround =
    terrainMaps?.smoothGround ?? (scene.landscape?.smoothGroundFilter ?? scene.smoothGroundFilter ?? theme.smoothGroundFilter === true)
  const useSplat = Boolean(isTurfTerrain && terrainMaps?.splatTex)

  if (!mat.map || (useSplat && terrainMaps?.hasLoadedExternalAlbedo)) mat.map = externalAlbedo
  configureTerrainTexture(mat.map, true, smoothGround, true)
  if (useSplat && terrainMaps) {
    configureTerrainTexture(terrainMaps.splatTex, false, smoothGround, false)
    configureTerrainTexture(terrainMaps.dirtTex, true, smoothGround, true)
    configureTerrainTexture(terrainMaps.pebbleTex, true, smoothGround, true)
    configureTerrainTexture(terrainMaps.secondaryTurfTex ?? null, true, smoothGround, true)
  }
  mat.roughness = Math.max(0.86, Number.isFinite(mat.roughness) ? mat.roughness : 0.92)
  mat.metalness = 0.02
  if (matNameLower.includes('shoal')) mat.color.setRGB(mat.color.r * 0.42, mat.color.g * 0.52, mat.color.b * 0.56)

  const terrainParams = useSplat && terrainMaps
    ? {
      splatTex: terrainMaps.splatTex, dirtTex: terrainMaps.dirtTex, flagstoneTex: null, pebbleTex: terrainMaps.pebbleTex,
      secondaryTurfTex: terrainMaps.secondaryTurfTex ?? null,
      worldW, worldD, worldOriginX: terrainMaps.worldOriginX, worldOriginZ: terrainMaps.worldOriginZ,
      groundRepeatM: terrainMaps.groundRepeatM, materialName: part.baseMaterial.name,
    }
    : { splatTex: null, dirtTex: null, flagstoneTex: null, pebbleTex: null, secondaryTurfTex: null, worldW, worldD, groundRepeatM: 1, materialName: part.baseMaterial.name }
  applyWsTerrainShader(mat, terrainParams, sharedUniforms)
  const mesh = new THREE.Mesh(part.geometry, mat)
  mesh.applyMatrix4(part.localMatrix); mesh.receiveShadow = true; mesh.castShadow = matNameLower.includes('cliff')
  const meshNameLower = (part.meshName || '').toLowerCase()
  if (meshNameLower.includes('seabed') || matNameLower.includes('shoal_bed')) {
    mesh.userData.ws3dHideInReflection = true
    terrainMaps?.waterReflection?.addExcludedObject(mesh)
  }
  landGroup.add(mesh); terrainMeshes.push(mesh)
  registerPartDisposables(part, disposables, mat)
}

function buildEmbeddedVoidBlackMesh(input: EmbeddedLandscapePartInput): void {
  const { part, landGroup, terrainMaps, disposables } = input
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false, toneMapped: false })
  const mesh = new THREE.Mesh(part.geometry, mat)
  mesh.name = part.meshName || 'WS3D_VoidBlack'
  mesh.applyMatrix4(part.localMatrix)
  mesh.castShadow = false; mesh.receiveShadow = false
  mesh.userData.ws3dHideInReflection = true
  terrainMaps?.waterReflection?.addExcludedObject(mesh)
  landGroup.add(mesh)
  registerPartDisposables(part, disposables, mat)
}

export function buildEmbeddedLandscapePart(input: EmbeddedLandscapePartInput): number | null {
  const kind = classifyEmbeddedLandscapePart(input.part)
  if (kind === 'pond_water') return buildEmbeddedWaterMesh(input, true)
  if (kind === 'sea_water') return buildEmbeddedWaterMesh(input, false)
  if (kind === 'sea_foam') { buildEmbeddedFoamMesh(input); return null }
  if (kind === 'void_black') { buildEmbeddedVoidBlackMesh(input); return null }
  buildEmbeddedSolidMesh(input)
  return null
}

// Ground-cover scaling & seasonal visibility helpers moved to ws3dGrassCarpet.ts to keep files <= 399 LOC.

export function buildProtoWaterPlanes(
  root: THREE.Group, scene: Ws3dWutongScene, theme: ProtoZoneBiomeTheme,
  waterHandles: Ws3dWaterUpdater[], disposables: { dispose: () => void }[],
  waterReflection?: Ws3dWaterReflectionController | null,
  bakedDepth?: BakedDepthMapResult | null,
): Ws3dWaterArea[] {
  const areas: Ws3dWaterArea[] = []
  const pixelWaterMode = resolvePixelWaterMode(scene, theme)
  for (const wp of scene.waterPlanes) {
    const w = Math.max(0.5, wp.size[0]); const d = Math.max(0.5, wp.size[1])
    const handle = createBiomeWaterMaterial(theme.waterKind, theme.waterTintShallow, theme.waterTintDeep, {
      bankWidthM: Math.max(1.2, Math.min(w, d) * 0.28),
      lanternLights: selectNearestLanternLights(scene.pointLights, wp.center[0], wp.center[2]),
      pixelWaterMode, reflectionMap: waterReflection?.renderTarget.texture,
      ...(wp.useDepthMap && bakedDepth ? { depthMap: bakedDepth.texture, depthBounds: bakedDepth.boundsVec4 } : {}),
    })
    const geo = new THREE.PlaneGeometry(w, d); geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(geo, handle.material)
    mesh.name = wp.id; mesh.position.set(wp.center[0], wp.waterY, wp.center[2]); mesh.renderOrder = 2
    mesh.userData.ws3dHideInReflection = true
    waterReflection?.registerWaterMaterial(handle.material); waterReflection?.registerWaterMesh?.(mesh); waterReflection?.addExcludedObject(mesh)
    disposables.push(geo); waterHandles.push(handle); root.add(mesh)
    areas.push({ minX: wp.center[0] - w * 0.5, maxX: wp.center[0] + w * 0.5, minZ: wp.center[2] - d * 0.5, maxZ: wp.center[2] + d * 0.5 })
  }
  const ripples = buildWaterSurfaceRipples(root, areas, scene.waterPlanes[0]?.waterY ?? -0.25, disposables)
  if (ripples) waterHandles.push(ripples)
  return areas
}

function collectSubmergedWaterPoints(
  heightfield: Ws3dHeightfield, waterAreas: readonly Ws3dWaterArea[], waterSurfaceY: number,
): Ws3dWaterPoint[] {
  if (waterAreas.length === 0) return []
  const b = heightfield.getBounds()
  const pts: Ws3dWaterPoint[] = []
  const stepM = Math.max(1.5, b.cellSizeM)
  const pad = Math.min(4, b.cellSizeM)
  for (let wz = b.minZ + pad; wz <= b.maxZ - pad; wz += stepM) {
    for (let wx = b.minX + pad; wx <= b.maxX - pad; wx += stepM) {
      if (heightfield.isWalkable(wx, wz) || heightfield.sampleHeight(wx, wz) > waterSurfaceY - 0.05) continue
      if (!waterAreas.some((w) => wx >= w.minX && wx <= w.maxX && wz >= w.minZ && wz <= w.maxZ)) continue
      const clearShore = [[wx - 0.6, wz], [wx + 0.6, wz], [wx, wz - 0.6], [wx, wz + 0.6]].every(
        ([sx, sz]) => !heightfield.isWalkable(sx!, sz!),
      )
      if (clearShore) pts.push({ wx, wz })
    }
  }
  if (pts.length > 0) return pts
  // Fallback only for compact bounded water planes; ignore island-wide SeaSkirt AABBs.
  return waterAreas
    .filter((w) => w.maxX - w.minX < b.widthM * 1.1 && w.maxZ - w.minZ < b.depthM * 1.1)
    .map((w) => ({ wx: (w.minX + w.maxX) * 0.5, wz: (w.minZ + w.maxZ) * 0.5 }))
}

export function createHeightfieldWildlifeAdapter(
  heightfield: Ws3dHeightfield, waterAreas: readonly Ws3dWaterArea[], waterSurfaceY: number,
): Ws3dWildlifeElevation {
  const waterPoints = collectSubmergedWaterPoints(heightfield, waterAreas, waterSurfaceY)
  return {
    waterSurfaceY,
    getGroundHeight: (wx, wz) => heightfield.sampleHeight(wx, wz),
    isDryAt: (wx, wz) => heightfield.isWalkable(wx, wz) && heightfield.sampleHeight(wx, wz) > waterSurfaceY + 0.15,
    getTierElevation: () => 0,
    hasWater: () => waterPoints.length > 0,
    findWaterPoints: (maxCount = 12) => (waterPoints.length <= maxCount ? waterPoints
      : Array.from({ length: maxCount }, (_, i) => waterPoints[Math.floor((i * waterPoints.length) / maxCount)]!)),
  }
}

export interface ProtoLivingWorldControllers {
  readonly groundWakeField?: Ws3dGroundWakeField | null
  readonly seasonAccumulation?: Ws3dSeasonAccumulationController | null
  readonly worldDayCount?: number
  readonly worldTimeOfDay01?: number
  readonly simElapsedSeconds?: number
}

export interface ProtoLivingWorldRuntime {
  readonly getActiveSeason: () => Ws3dActiveSeason
  readonly getAccumulationState: () => Ws3dSeasonAccumulationState
  readonly syncActiveSeason: (season: Ws3dActiveSeason) => void
  readonly bindControllers: (controllers: ProtoLivingWorldControllers) => void
  readonly setSeasonMode: (mode: Ws3dSeasonMode, context?: { readonly elapsedSec?: number; readonly worldDayCount?: number; readonly worldTimeOfDay01?: number }) => Ws3dActiveSeason
  readonly setLiveTunerOverrides: (overrides: Ws3dLiveTunerOverrides) => void
  readonly setQualityProfile: (profile: Ws3dQualityProfile) => void
  readonly triggerHeroPushImpulse: (wx: number, wz: number, dirX: number, dirZ: number, strength: number, dashBoost: number, activeSeason?: Ws3dActiveSeason, heroGroundY?: number) => void
  readonly resolveFrameContext: (elapsedSec: number, weatherMode: WeatherOverrideMode, seasonMode?: Ws3dSeasonMode, worldDayCount?: number) => {
    readonly activeSeason: Ws3dActiveSeason; readonly effectiveWeather: ActiveWeatherKind; readonly baseWindStrength: number
  }
  readonly stepFrame: (
    deltaSec: number, elapsedSec: number, heroPos: THREE.Vector3, dayNightState: Ws3dDayNightState,
    weatherMode: WeatherOverrideMode, seasonMode?: Ws3dSeasonMode, gustEnvelope01?: number, worldDayCount?: number,
  ) => {
    readonly activeSeason: Ws3dActiveSeason; readonly effectiveWeather: ActiveWeatherKind
    readonly windStrength: number; readonly baseWindStrength: number; readonly accumState: Ws3dSeasonAccumulationState
  }
}

interface ProtoLivingState {
  readonly wsUniforms: Ws3dShaderUniforms
  readonly theme: ProtoZoneBiomeTheme
  readonly primaryHearth: Ws3dPrimaryHearth | null
  readonly hearths: readonly Ws3dPrimaryHearth[]
  readonly scalableGrassMeshes: readonly ScalableGrassEntry[]
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly enableFourSeasons: boolean
  activeSeasonMode: Ws3dSeasonMode
  currentActiveSeason: Ws3dActiveSeason
  liveTunerOverrides: Ws3dLiveTunerOverrides
  lastElapsedSec: number
  lastWorldDayCount: number | undefined
  lastWorldTimeOfDay01: number | undefined
  externalAccum: Ws3dSeasonAccumulationController | null
  readonly fallbackAccum: Ws3dSeasonAccumulationController
  groundWakeField: Ws3dGroundWakeField | null
  readonly heroPush: { dirX: number; dirZ: number; strength: number; dashBoost: number }
}

function syncLivingAccumUniforms(st: ProtoLivingState): void {
  if (!st.enableFourSeasons) {
    st.wsUniforms.uSeasonSnow.value = 0
    st.wsUniforms.uSnowMelt.value = 0
    st.wsUniforms.uMeltWetness.value = 0
    st.wsUniforms.uGrassWither.value = 0
    st.wsUniforms.uLeafAccum01.value = 0
    return
  }
  const accum = (st.externalAccum ?? st.fallbackAccum).getState()
  st.wsUniforms.uSeasonSnow.value = accum.seasonSnow01
  st.wsUniforms.uSnowMelt.value = accum.snowMelt01
  st.wsUniforms.uMeltWetness.value = accum.meltWetness01
  st.wsUniforms.uGrassWither.value = Math.max(accum.grassWither01, Math.min(1, accum.seasonSnow01 * 1.4))
  st.wsUniforms.uLeafAccum01.value = accum.leafPresence01
}

function resolveLivingContext(
  st: ProtoLivingState, elapsedSec: number, weatherMode: WeatherOverrideMode, seasonMode?: Ws3dSeasonMode, worldDayCount?: number,
) {
  if (seasonMode !== undefined) st.activeSeasonMode = seasonMode
  if (worldDayCount !== undefined) st.lastWorldDayCount = worldDayCount
  st.lastElapsedSec = elapsedSec
  const activeSeason = resolveActiveSeason(st.activeSeasonMode, elapsedSec, st.lastWorldDayCount)
  st.currentActiveSeason = activeSeason
  const seasonDefault = st.enableFourSeasons
    ? resolveSeasonWeatherDefault(activeSeason, st.theme.weatherDefault)
    : st.theme.weatherDefault
  const effectiveWeather = resolveEffectiveWeather(weatherMode, seasonDefault)
  const baseWindStrength = st.liveTunerOverrides.enabled
    ? Math.max(0, Math.min(2.5, st.liveTunerOverrides.windStrength))
    : st.theme.windStrength
  return { activeSeason, effectiveWeather, baseWindStrength }
}

function bindLivingControllers(st: ProtoLivingState, controllers: ProtoLivingWorldControllers): void {
  if (controllers.simElapsedSeconds !== undefined) st.lastElapsedSec = controllers.simElapsedSeconds
  if (controllers.worldDayCount !== undefined) st.lastWorldDayCount = controllers.worldDayCount
  if (controllers.worldTimeOfDay01 !== undefined) st.lastWorldTimeOfDay01 = controllers.worldTimeOfDay01
  if ('seasonAccumulation' in controllers) st.externalAccum = controllers.seasonAccumulation ?? null
  if ('groundWakeField' in controllers) {
    st.groundWakeField = controllers.groundWakeField ?? null
    st.groundWakeField?.writeUniforms(st.wsUniforms)
  }
  syncLivingAccumUniforms(st)
}

function applyLivingSeasonMode(
  st: ProtoLivingState, mode: Ws3dSeasonMode,
  context?: { readonly elapsedSec?: number; readonly worldDayCount?: number; readonly worldTimeOfDay01?: number },
): Ws3dActiveSeason {
  const prevMode = st.activeSeasonMode
  if (context?.elapsedSec !== undefined) st.lastElapsedSec = context.elapsedSec
  if (context?.worldDayCount !== undefined) st.lastWorldDayCount = context.worldDayCount
  if (context?.worldTimeOfDay01 !== undefined) st.lastWorldTimeOfDay01 = context.worldTimeOfDay01
  st.activeSeasonMode = mode
  const active = resolveActiveSeason(mode, st.lastElapsedSec, st.lastWorldDayCount)
  st.currentActiveSeason = active
  if (!st.externalAccum) {
    st.fallbackAccum.setSeasonMode(mode, active)
    if (mode === 'auto' && prevMode !== 'auto' && st.lastWorldTimeOfDay01 !== undefined) {
      st.fallbackAccum.seedFromAutoTimeOfDay(active, st.lastWorldTimeOfDay01)
    }
  }
  st.wsUniforms.uSeasonFoliageTint.value.copy(getSeasonFoliageTintColor(active))
  syncLivingAccumUniforms(st)
  const snowNow = (st.externalAccum ?? st.fallbackAccum).getState().seasonSnow01
  const [w0, w1, w2, w3] = computeSnowAwareSeasonWeights(active, snowNow)
  st.wsUniforms.uSeasonWeights.value.set(w0, w1, w2, w3)
  return active
}

function stepLivingRuntimeFrame(
  st: ProtoLivingState, deltaSec: number, elapsedSec: number, heroPos: THREE.Vector3, dayNightState: Ws3dDayNightState,
  weatherMode: WeatherOverrideMode, seasonMode?: Ws3dSeasonMode, gustEnvelope01?: number, worldDayCount?: number,
) {
  const { activeSeason, effectiveWeather, baseWindStrength } = resolveLivingContext(st, elapsedSec, weatherMode, seasonMode, worldDayCount)
  const windStrength = st.liveTunerOverrides.enabled ? baseWindStrength
    : gustEnvelope01 !== undefined ? computeEpisodicShaderWind(baseWindStrength, gustEnvelope01, effectiveWeather) : baseWindStrength
  const rawAccum = st.externalAccum
    ? st.externalAccum.getState()
    : st.fallbackAccum.step(deltaSec, activeSeason, effectiveWeather, st.activeSeasonMode)
  const accumState: Ws3dSeasonAccumulationState = st.enableFourSeasons
    ? rawAccum
    : { ...rawAccum, seasonSnow01: 0, snowMelt01: 0, meltWetness01: 0, grassWither01: 0, leafPresence01: 0, autumnLeafAccum01: 0 }
  st.groundWakeField?.writeUniforms(st.wsUniforms)
  const activeHearths = st.hearths.length > 0 ? st.hearths : (st.primaryHearth ? [st.primaryHearth] : [])
  updateWs3dShaderUniforms(st.wsUniforms, deltaSec, elapsedSec, dayNightState, effectiveWeather, windStrength, st.theme.windAngleRad, {
    season: st.enableFourSeasons ? activeSeason : 'summer', heroPos, heroPush: st.heroPush, hearths: activeHearths,
    snowOverride: accumState.seasonSnow01, snowMelt: accumState.snowMelt01, meltWetness: accumState.meltWetness01,
    grassWither: Math.max(accumState.grassWither01, Math.min(1, accumState.seasonSnow01 * 1.4)),
    leafAccum01: accumState.leafPresence01,
    wetnessOverride: st.liveTunerOverrides.enabled ? st.liveTunerOverrides.wetnessOverride : null,
  })
  st.heroPush.strength *= Math.exp(-Math.max(0, deltaSec) * 5.0)
  st.heroPush.dashBoost *= Math.exp(-Math.max(0, deltaSec) * 3.8)
  if (st.heroPush.strength < 0.005) st.heroPush.strength = 0
  if (st.heroPush.dashBoost < 0.005) st.heroPush.dashBoost = 0
  return { activeSeason, effectiveWeather, windStrength, baseWindStrength, accumState }
}

export function createProtoLivingWorldRuntime(input: {
  readonly wsUniforms: Ws3dShaderUniforms; readonly theme: ProtoZoneBiomeTheme
  readonly primaryHearth: Ws3dPrimaryHearth | null; readonly hearths?: readonly Ws3dPrimaryHearth[]
  readonly scalableGrassMeshes: readonly ScalableGrassEntry[]
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly enableFourSeasons?: boolean
}): ProtoLivingWorldRuntime {
  const st: ProtoLivingState = {
    wsUniforms: input.wsUniforms, theme: input.theme, primaryHearth: input.primaryHearth,
    hearths: input.hearths ?? (input.primaryHearth ? [input.primaryHearth] : []),
    scalableGrassMeshes: input.scalableGrassMeshes, getGroundHeight: input.getGroundHeight,
    enableFourSeasons: input.enableFourSeasons !== false,
    activeSeasonMode: 'summer', currentActiveSeason: 'summer', liveTunerOverrides: DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
    lastElapsedSec: 0, lastWorldDayCount: undefined, lastWorldTimeOfDay01: undefined, externalAccum: null,
    fallbackAccum: new Ws3dSeasonAccumulationController('summer', 'summer'), groundWakeField: null,
    heroPush: { dirX: 0, dirZ: 0, strength: 0, dashBoost: 0 },
  }
  return {
    getActiveSeason: () => st.currentActiveSeason,
    getAccumulationState: () => (st.externalAccum ?? st.fallbackAccum).getState(),
    syncActiveSeason: (season) => { st.currentActiveSeason = season; syncLivingAccumUniforms(st) },
    bindControllers: (controllers) => bindLivingControllers(st, controllers),
    setSeasonMode: (mode, context) => applyLivingSeasonMode(st, mode, context),
    setLiveTunerOverrides: (overrides) => {
      st.liveTunerOverrides = overrides
      if (!st.externalAccum) st.fallbackAccum.setOverrides(overrides)
      syncLivingAccumUniforms(st)
      if (overrides.enabled && overrides.wetnessOverride !== null) st.wsUniforms.uWetness.value = Math.max(0, Math.min(1, overrides.wetnessOverride))
    },
    setQualityProfile: (profile) => {
      applyGrassDensityScale(st.scalableGrassMeshes, WS3D_QUALITY_SPECS[profile].grassDensityScale, (st.externalAccum ?? st.fallbackAccum).getState().grassPresence01)
    },
    triggerHeroPushImpulse(wx, wz, dirX, dirZ, strength, dashBoost, activeSeason, heroGroundY) {
      if (activeSeason) st.currentActiveSeason = activeSeason
      const resolvedY = heroGroundY !== undefined && Number.isFinite(heroGroundY) ? heroGroundY : st.getGroundHeight(wx, wz)
      st.wsUniforms.uHeroPos.value.set(wx, resolvedY, wz)
      const len = Math.hypot(dirX, dirZ)
      if (len > 1e-4) { st.heroPush.dirX = dirX / len; st.heroPush.dirZ = dirZ / len }
      st.heroPush.strength = Math.max(st.heroPush.strength, Math.max(0, Math.min(1.5, strength)))
      st.heroPush.dashBoost = Math.max(st.heroPush.dashBoost, Math.max(0, Math.min(2.0, dashBoost)))
      st.wsUniforms.uHeroPush.value.set(st.heroPush.dirX, st.heroPush.dirZ, st.heroPush.strength, st.heroPush.dashBoost)
    },
    resolveFrameContext: (elapsedSec, weatherMode, seasonMode, worldDayCount) => resolveLivingContext(st, elapsedSec, weatherMode, seasonMode, worldDayCount),
    stepFrame: (deltaSec, elapsedSec, heroPos, dayNightState, weatherMode, seasonMode, gustEnvelope01, worldDayCount) =>
      stepLivingRuntimeFrame(st, deltaSec, elapsedSec, heroPos, dayNightState, weatherMode, seasonMode, gustEnvelope01, worldDayCount),
  }
}
