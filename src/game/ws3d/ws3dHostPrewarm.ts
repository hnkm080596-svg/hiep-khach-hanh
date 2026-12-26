// Non-blocking zone shader precompile, initial frame render, and VFX GPU warmup helpers.

import * as THREE from 'three'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import type { Ws3dActorLayer } from './ws3dActorLayer'
import type { Ws3dEncounterSpotsLayer } from './ws3dEncounterSpotsLayer'
import { resolveEffectiveWeather } from './ws3dAtmosphere'
import type { Ws3dCollisionDebugOverlay } from './ws3dCollisionDebug'
import type { Ws3dDayNightController, Ws3dDayNightState } from './ws3dDayNight'
import type { Ws3dGroundWakeField } from './ws3dGroundWakeField'
import { computeHeroGrassPushImpulse, isCompactShadowZone, applyWs3dQualityToRenderer, updateTelephotoCamera, updateZoneSunShadowFrustum, WS3D_CAMERA_FOCUS_Y, type CameraOrbitOverride } from './ws3dHostInput'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { resolveActiveSeason, resolveSeasonWeatherDefault, WS3D_QUALITY_SPECS, type Ws3dActiveSeason, type Ws3dLiveTunerOverrides, type Ws3dQualityProfile, type Ws3dSeasonMode } from './ws3dLivingWorldTypes'
import { enforceSinglePassSubtree } from './ws3dMaterialPolicy'
import { syncWs3dPostPipelineForQuality, type Ws3dPostPipeline } from './ws3dPostPipeline'
import type { Ws3dProtoZoneHandle } from './ws3dProtoSceneLoader'
import type { Ws3dEnvironmentMode } from './ws3dSchema'
import type { Ws3dSeasonAccumulationController, Ws3dSeasonAccumulationState } from './ws3dSeasonAccumulation'
import { extractMaiHoaThungPostsFromScene } from './ws3dStationChoreography'
import { resetKyNgoRitualSceneState, stepKyNgoRitualZoneEffects } from './ws3dKyNgoRitualHelper'
import type { Ws3dVfxLayer } from './ws3dVfxLayer'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'

interface SavedPrewarmObject {
  readonly obj: THREE.Object3D
  readonly visible: boolean
  readonly frustumCulled: boolean
  readonly scale: THREE.Vector3
  readonly isLeaf: boolean
}

type AsyncCompileRenderer = THREE.WebGLRenderer & {
  compileAsync?: (s: THREE.Object3D, c: THREE.Camera, t?: THREE.Scene | null) => Promise<unknown>
}

function hashShaderSource(src: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < src.length; i += 1) {
    h ^= src.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}

export function getPrewarmMaterialSig(mat: THREE.Material | THREE.Material[], obj?: THREE.Object3D): string {
  const m = Array.isArray(mat) ? mat[0] : mat
  if (!m) return 'empty'
  const isInst = (obj as { isInstancedMesh?: boolean } | undefined)?.isInstancedMesh ? 1 : 0
  const progKey = typeof m.customProgramCacheKey === 'function' ? m.customProgramCacheKey() : ''
  const common = `i${isInst}:a${m.alphaTest.toFixed(2)}:v${m.vertexColors ? 1 : 0}:s${m.side}:t${m.transparent ? 1 : 0}:d${m.depthWrite ? 1 : 0}:b${m.blending}:k${progKey}`
  if (m instanceof THREE.ShaderMaterial) {
    const defKeys = Object.keys(m.defines ?? {}).sort()
    const defSig = defKeys.map((k) => `${k}=${String((m.defines as Record<string, unknown>)[k])}`).join(',')
    return `sh:${m.vertexShader.length}:${hashShaderSource(m.vertexShader)}:${m.fragmentShader.length}:${hashShaderSource(m.fragmentShader)}:${defSig}:${common}`
  }
  const hasMap = 'map' in m && Boolean((m as THREE.MeshBasicMaterial).map) ? 1 : 0
  const hasEm = 'emissiveMap' in m && Boolean((m as THREE.MeshStandardMaterial).emissiveMap) ? 1 : 0
  const hasAm = 'alphaMap' in m && Boolean((m as THREE.MeshStandardMaterial).alphaMap) ? 1 : 0
  return `std:${m.type}:${hasMap}${hasEm}${hasAm}:${common}`
}

interface PrewarmLeafEntry {
  readonly leaf: THREE.Object3D
  readonly saved: readonly SavedPrewarmObject[]
}

function isObjectUnderRoot(obj: THREE.Object3D, skipRoot: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj
  while (cur) {
    if (cur === skipRoot) return true
    cur = cur.parent
  }
  return false
}

function collectPrewarmLeafEntries(root: THREE.Group, skipRoot?: THREE.Object3D | null): PrewarmLeafEntry[] {
  const seenSigs = new Set<string>()
  const entries: PrewarmLeafEntry[] = []
  root.traverse((obj) => {
    if (skipRoot && isObjectUnderRoot(obj, skipRoot)) return
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) || !obj.material) return
    const sig = getPrewarmMaterialSig(obj.material, obj)
    if (seenSigs.has(sig)) return
    seenSigs.add(sig)
    const saved: SavedPrewarmObject[] = []
    let cur: THREE.Object3D | null = obj.parent
    while (cur) {
      saved.push({ obj: cur, visible: cur.visible, frustumCulled: cur.frustumCulled, scale: cur.scale.clone(), isLeaf: false })
      if (cur === root) break
      cur = cur.parent
    }
    saved.push({ obj, visible: obj.visible, frustumCulled: obj.frustumCulled, scale: obj.scale.clone(), isLeaf: true })
    entries.push({ leaf: obj, saved })
  })
  return entries
}

function collectPrewarmObjects(root: THREE.Group): SavedPrewarmObject[] {
  const seenSigs = new Set<string>()
  const visited = new Set<THREE.Object3D>()
  const saved: SavedPrewarmObject[] = []
  const record = (obj: THREE.Object3D, isLeaf: boolean): void => {
    if (visited.has(obj)) return
    visited.add(obj)
    saved.push({ obj, visible: obj.visible, frustumCulled: obj.frustumCulled, scale: obj.scale.clone(), isLeaf })
  }
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) || !obj.material) return
    const sig = getPrewarmMaterialSig(obj.material, obj)
    if (seenSigs.has(sig)) return
    seenSigs.add(sig)
    let cur: THREE.Object3D | null = obj.parent
    while (cur) {
      record(cur, false)
      if (cur === root) break
      cur = cur.parent
    }
    record(obj, true)
  })
  return saved
}

function prepareSavedList(saved: readonly SavedPrewarmObject[]): void {
  for (const s of saved) {
    s.obj.visible = true
    if (s.isLeaf) {
      s.obj.frustumCulled = false
      s.obj.scale.setScalar(0.0001)
    }
  }
}

function preparePrewarmObjects(root: THREE.Group, renderer: THREE.WebGLRenderer): SavedPrewarmObject[] | null {
  if (typeof renderer.compile !== 'function') return null
  const saved = collectPrewarmObjects(root)
  if (saved.length === 0) return null
  prepareSavedList(saved)
  return saved
}

function restorePrewarmObjects(saved: readonly SavedPrewarmObject[]): void {
  for (const s of saved) {
    s.obj.visible = s.visible
    s.obj.frustumCulled = s.frustumCulled
    s.obj.scale.copy(s.scale)
  }
}

export function prewarmVfxGpuProgramsSync(
  vfxRoot: THREE.Group, renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera, targetScene?: THREE.Scene | null,
): void {
  const saved = preparePrewarmObjects(vfxRoot, renderer)
  if (!saved) return
  try {
    if (targetScene !== undefined) renderer.compile(scene, camera, targetScene)
    else renderer.compile(scene, camera)
  } catch { /* ignore headless context errors */ } finally { restorePrewarmObjects(saved) }
}

export async function prewarmVfxGpuProgramsAsync(
  vfxRoot: THREE.Group, renderer: THREE.WebGLRenderer, scene: THREE.Object3D, camera: THREE.Camera,
  targetScene?: THREE.Scene | null, onRestoreTarget?: () => void,
): Promise<void> {
  const saved = preparePrewarmObjects(vfxRoot, renderer)
  if (!saved) { onRestoreTarget?.(); return }
  const rAsync = renderer as AsyncCompileRenderer
  let pending: Promise<unknown> | null = null
  try {
    if (typeof rAsync.compileAsync === 'function') {
      pending = targetScene !== undefined ? rAsync.compileAsync(scene, camera, targetScene) : rAsync.compileAsync(scene, camera)
    } else if (targetScene !== undefined) {
      renderer.compile(scene, camera, targetScene)
    } else {
      renderer.compile(scene, camera)
    }
  } catch { /* ignore headless context errors */ } finally {
    restorePrewarmObjects(saved)
    onRestoreTarget?.()
  }
  try {
    if (pending) await pending
  } catch { /* ignore headless context errors */ }
}

async function compileZoneShadersAsync(opts: {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly handle: Ws3dZoneHandle
  readonly postPipeline: Ws3dPostPipeline | null
  readonly usePost: boolean
  readonly allowRefl: boolean
  readonly travelRespawnVfxRoot?: THREE.Group | null
}): Promise<void> {
  const { renderer, scene, camera, handle, postPipeline, usePost, allowRefl } = opts
  const protoPrecompile = allowRefl ? (handle as Partial<Ws3dProtoZoneHandle>).precompilePrePasses : undefined
  const reflWait = protoPrecompile ? protoPrecompile(renderer, scene, camera) : Promise.resolve()
  const rAsync = renderer as AsyncCompileRenderer
  const savedTravelPrewarm = opts.travelRespawnVfxRoot ? preparePrewarmObjects(opts.travelRespawnVfxRoot, renderer) : null
  let mainWait: Promise<unknown> = Promise.resolve()
  try {
    if (usePost && postPipeline) renderer.setRenderTarget(postPipeline.getHdrRenderTarget())
    if (typeof rAsync.compileAsync === 'function') mainWait = rAsync.compileAsync(scene, camera)
  } finally {
    if (usePost) renderer.setRenderTarget(null)
    if (savedTravelPrewarm) restorePrewarmObjects(savedTravelPrewarm)
  }
  await Promise.all([reflWait, mainWait])
}

function shouldSkipGpuFrameSwapWait(): boolean {
  if (typeof requestAnimationFrame === 'undefined') return true
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return true
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function waitGpuInitialFrameSwap(isStale: () => boolean): Promise<void> {
  if (shouldSkipGpuFrameSwapWait() || isStale()) return Promise.resolve()
  return new Promise<void>((resolve) => {
    let settled = false
    let rafA = 0
    let rafB = 0
    const finish = (): void => {
      if (settled) return
      settled = true
      clearTimeout(capTimer)
      if (typeof cancelAnimationFrame !== 'undefined') { cancelAnimationFrame(rafA); cancelAnimationFrame(rafB) }
      resolve()
    }
    const capTimer = setTimeout(finish, 900)
    rafA = requestAnimationFrame(() => {
      if (settled || isStale()) { finish(); return }
      rafB = requestAnimationFrame(finish)
    })
  })
}

export async function precompileAndRenderZoneInitialFrame(opts: {
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly handle: Ws3dZoneHandle
  readonly postPipeline: Ws3dPostPipeline | null
  readonly usePost: boolean
  readonly reflectionEnabled?: boolean
  readonly reflectionWarmReady: boolean
  readonly travelRespawnVfxRoot?: THREE.Group | null
  readonly seasonMode: Ws3dSeasonMode
  readonly worldDayCount?: number
  readonly envMode: Ws3dEnvironmentMode
  readonly simElapsedSeconds: number
  readonly dayNight: Ws3dDayNightController
  readonly isStale: () => boolean
}): Promise<void> {
  const { renderer, scene, camera, handle, postPipeline, usePost } = opts
  const allowRefl = opts.reflectionEnabled ?? usePost
  const prevAuto = scene.matrixWorldAutoUpdate
  camera.updateMatrixWorld()
  scene.updateMatrixWorld()
  scene.matrixWorldAutoUpdate = false
  try {
    if (renderer) {
      await compileZoneShadersAsync({
        renderer, scene, camera, handle, postPipeline, usePost, allowRefl, travelRespawnVfxRoot: opts.travelRespawnVfxRoot,
      })
      if (opts.isStale()) return
    }
    if (opts.reflectionWarmReady && allowRefl && renderer) {
      const proto = handle as Partial<Ws3dProtoZoneHandle>
      if (typeof proto.renderPrePasses === 'function') proto.renderPrePasses(renderer, scene, camera)
    }
    if (usePost && postPipeline) {
      const season = resolveActiveSeason(opts.seasonMode, opts.simElapsedSeconds, opts.worldDayCount)
      const weather = resolveEffectiveWeather(opts.envMode.weather, resolveSeasonWeatherDefault(season, handle.weatherDefault))
      postPipeline.updateAtmosphere(opts.simElapsedSeconds, opts.dayNight.getState(), camera, weather)
      postPipeline.render()
    } else {
      renderer?.render(scene, camera)
    }
  } finally {
    scene.matrixWorldAutoUpdate = prevAuto
  }
  if (renderer && !opts.isStale()) await waitGpuInitialFrameSwap(opts.isStale)
}

export function attachLoadedZoneContext(opts: {
  readonly handle: Ws3dZoneHandle
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly actorLayer: Ws3dActorLayer
  readonly vfxLayer: Ws3dVfxLayer
  readonly encounterSpots?: Ws3dEncounterSpotsLayer
  readonly collisionDebug: Ws3dCollisionDebugOverlay
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly sunLight: THREE.DirectionalLight
  readonly dayNight: Ws3dDayNightController
  readonly playerCorePos: { readonly x: number; readonly y: number }
  readonly cameraOrbitOverride: CameraOrbitOverride | null
  readonly seasonMode: Ws3dSeasonMode
  readonly worldDayCount?: number
  readonly worldTimeOfDay01?: number
  readonly simElapsedSeconds?: number
  readonly seasonAccumulation?: Ws3dSeasonAccumulationController | null
  readonly groundWakeField?: Ws3dGroundWakeField | null
  readonly qualityProfile: Ws3dQualityProfile
  readonly softwareRenderer: boolean
  readonly liveTunerOverrides: Ws3dLiveTunerOverrides
  readonly envMode?: Ws3dEnvironmentMode
  readonly overworldFishingRigRoot?: THREE.Object3D | null
}): { readonly smoothHeroY: number; readonly wx: number; readonly wz: number } {
  const { handle, actorLayer, vfxLayer } = opts
  resetKyNgoRitualSceneState()
  const sp = handle.coordMapper.coreToWorldXZ(opts.playerCorePos.x, opts.playerCorePos.y)
  opts.groundWakeField?.reset(sp.wx, sp.wz)
  const resolvedActive = resolveActiveSeason(opts.seasonMode, opts.simElapsedSeconds ?? 0, opts.worldDayCount)
  opts.dayNight.setActiveSeason(resolvedActive)
  const initWeather = opts.envMode
    ? resolveEffectiveWeather(opts.envMode.weather, resolveSeasonWeatherDefault(resolvedActive, handle.weatherDefault))
    : undefined
  opts.dayNight.update(
    opts.simElapsedSeconds ?? 0, 0, opts.envMode?.timeOfDay ?? 'auto',
    handle.biomeTint, initWeather, resolvedActive, opts.worldTimeOfDay01,
  )
  handle.bindLivingWorldControllers?.({
    groundWakeField: opts.groundWakeField,
    seasonAccumulation: opts.seasonAccumulation,
    worldDayCount: opts.worldDayCount,
    worldTimeOfDay01: opts.worldTimeOfDay01,
    simElapsedSeconds: opts.simElapsedSeconds,
  })
  actorLayer.setMaiHoaThungPosts(extractMaiHoaThungPostsFromScene(handle.zoneRoot))
  handle.setSeasonMode?.(opts.seasonMode, { elapsedSec: opts.simElapsedSeconds, worldDayCount: opts.worldDayCount, worldTimeOfDay01: opts.worldTimeOfDay01 })
  handle.setQualityProfile?.(opts.softwareRenderer ? 'low' : opts.qualityProfile)
  handle.setLiveTunerOverrides?.(opts.liveTunerOverrides)
  actorLayer.setCoordMapper(handle.coordMapper)
  actorLayer.setGroundHeightResolver(handle.getGroundHeight)
  const zonePointLights: THREE.PointLight[] = []
  handle.zoneRoot.traverse((obj) => {
    if (obj instanceof THREE.PointLight) zonePointLights.push(obj)
  })
  actorLayer.setZoneWarmPointLights(zonePointLights)
  opts.encounterSpots?.setCoordMapper(handle.coordMapper)
  opts.encounterSpots?.setGroundHeightResolver(handle.getGroundHeight)
  vfxLayer.setCoordMapper(handle.coordMapper)
  vfxLayer.setGroundHeightResolver(handle.getGroundHeight)
  vfxLayer.setGuidingWindNavigationContext(opts.zoneDef, handle.heightfield ?? null)
  opts.collisionDebug.buildStatic(opts.zoneDef, opts.groundManifest, handle.getGroundHeight, handle.coordMapper)
  const smoothHeroY = handle.getGroundHeight(sp.wx, sp.wz)
  updateTelephotoCamera(
    opts.camera, opts.playerCorePos.x, opts.playerCorePos.y,
    opts.cameraOrbitOverride, smoothHeroY, handle.coordMapper, handle.cameraBoundsM,
  )
  opts.scene.add(handle.zoneRoot)
  opts.scene.updateMatrixWorld(true)
  const poolsRoot = vfxLayer.root.getObjectByName('WS3D_VfxPools')
  const identityRoots = [opts.scene, handle.zoneRoot, actorLayer.root, vfxLayer.root, opts.encounterSpots?.root, poolsRoot]
  for (const r of identityRoots) {
    if (r) r.matrixAutoUpdate = false
  }
  const addRefl = handle.addReflectionExcludedObject ?? null
  if (addRefl) {
    for (const rootObj of [vfxLayer.root, actorLayer.root, opts.encounterSpots?.root, opts.overworldFishingRigRoot]) {
      rootObj?.traverse((o) => { if (o.userData.ws3dHideInReflection === true) addRefl(o) })
    }
  }
  vfxLayer.setReflectionExcluder(addRefl)
  actorLayer.setReflectionExcluder(addRefl)
  opts.encounterSpots?.setReflectionExcluder(addRefl)
  updateZoneSunShadowFrustum(opts.sunLight, new THREE.Vector3(sp.wx, smoothHeroY, sp.wz), opts.dayNight.getState().sunDir, smoothHeroY, handle)
  enforceSinglePassSubtree(vfxLayer.root)
  enforceSinglePassSubtree(handle.zoneRoot)
  enforceSinglePassSubtree(actorLayer.root)
  if (opts.encounterSpots?.root) enforceSinglePassSubtree(opts.encounterSpots.root)
  if (opts.overworldFishingRigRoot) enforceSinglePassSubtree(opts.overworldFishingRigRoot)
  return { smoothHeroY, wx: sp.wx, wz: sp.wz }
}

export function applyQualityProfileWithWarmup(opts: {
  readonly profile: Ws3dQualityProfile
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly sunLight: THREE.DirectionalLight
  readonly dayNight: Ws3dDayNightController
  readonly currentPostPipeline: Ws3dPostPipeline | null
  readonly viewW: number
  readonly viewH: number
  readonly softwareRenderer: boolean
  readonly preferredDofEnabled: boolean | undefined
  readonly liveTunerOverrides: Ws3dLiveTunerOverrides
  readonly zoneHandle: Ws3dZoneHandle | null
}): { readonly postPipeline: Ws3dPostPipeline | null; readonly reflectionWarmReady: boolean; readonly vfxPrewarmed: boolean } {
  applyWs3dQualityToRenderer(opts.renderer, opts.sunLight, opts.profile)
  opts.dayNight.setMaxPointLights(WS3D_QUALITY_SPECS[opts.profile].maxPointLights)
  opts.renderer?.setSize(opts.viewW, opts.viewH, false)
  const postPipeline = syncWs3dPostPipelineForQuality({
    current: opts.currentPostPipeline, renderer: opts.renderer, scene: opts.scene, camera: opts.camera,
    width: opts.viewW, height: opts.viewH, profile: opts.profile, softwareRenderer: opts.softwareRenderer,
    preferredDofEnabled: opts.preferredDofEnabled, overrides: opts.liveTunerOverrides,
  })
  if (opts.renderer) {
    opts.renderer.toneMappingExposure = postPipeline ? 1.0 : 1.12 - (opts.dayNight?.getState().nightFactor ?? 0) * 0.28
  }
  const spec = WS3D_QUALITY_SPECS[opts.profile]
  const reflectionWarmReady = Boolean(postPipeline && spec.postProcessEnabled && spec.waterReflectionEnabled)
  opts.zoneHandle?.setQualityProfile?.(opts.softwareRenderer ? 'low' : opts.profile)
  return { postPipeline, reflectionWarmReady, vfxPrewarmed: false }
}

function updateActiveMatrixWorld(obj: THREE.Object3D, force = false): void {
  if (obj.matrixAutoUpdate) obj.updateMatrix()
  if (obj.matrixWorldNeedsUpdate || force) {
    if (obj.matrixWorldAutoUpdate === true) {
      if (obj.parent === null) obj.matrixWorld.copy(obj.matrix)
      else obj.matrixWorld.multiplyMatrices(obj.parent.matrixWorld, obj.matrix)
    }
    obj.matrixWorldNeedsUpdate = false
    force = true
  }
  const children = obj.children
  for (let i = 0, l = children.length; i < l; i += 1) {
    const child = children[i]!
    if (child.matrixWorldAutoUpdate !== true) continue
    if (!child.visible && child.userData.ws3dHasLight !== true && child.userData.ws3dKeepMatrixWhenHidden !== true) continue
    updateActiveMatrixWorld(child, force)
  }
}

export function renderHostSceneFrame(opts: {
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly zoneHandle: Ws3dZoneHandle | null
  readonly postPipeline: Ws3dPostPipeline | null
  readonly qualityProfile: Ws3dQualityProfile
  readonly reflectionWarmReady: boolean
  readonly focusPos: THREE.Vector3
  readonly pWorld: { readonly wx: number; readonly wz: number }
  readonly smoothHeroY: number
  readonly dayNightState: Ws3dDayNightState
  readonly elapsedSec: number
  readonly activeWeather: string
}): void {
  const { scene, camera, renderer, postPipeline, zoneHandle } = opts
  const prevAuto = scene.matrixWorldAutoUpdate
  camera.updateMatrixWorld(); updateActiveMatrixWorld(scene); scene.matrixWorldAutoUpdate = false
  try {
    if (opts.reflectionWarmReady && WS3D_QUALITY_SPECS[opts.qualityProfile].waterReflectionEnabled && renderer) {
      const hook = (zoneHandle as Partial<Ws3dProtoZoneHandle> | null)?.renderPrePasses
      if (hook) hook(renderer, scene, camera)
    }
    if (postPipeline && WS3D_QUALITY_SPECS[opts.qualityProfile].postProcessEnabled) {
      opts.focusPos.set(opts.pWorld.wx, opts.smoothHeroY + WS3D_CAMERA_FOCUS_Y, opts.pWorld.wz)
      postPipeline.setFocusWorldPos(opts.focusPos, camera)
      postPipeline.updateAtmosphere(opts.elapsedSec, opts.dayNightState, camera, opts.activeWeather)
      postPipeline.render()
    } else if (renderer) {
      renderer.toneMappingExposure = 1.12 - opts.dayNightState.nightFactor * 0.28
      renderer.render(scene, camera)
    }
  } finally { scene.matrixWorldAutoUpdate = prevAuto }
}

export function stepHostGroundWakeAndPush(opts: {
  readonly groundWakeField: Ws3dGroundWakeField
  readonly zoneHandle: Ws3dZoneHandle | null
  readonly accumState: Ws3dSeasonAccumulationState
  readonly activeSeason: Ws3dActiveSeason
  readonly lastHeroX: number
  readonly lastHeroZ: number
  readonly wx: number
  readonly groundY: number
  readonly wz: number
  readonly dtSec: number
  readonly activeAnimClip?: string | null
}): void {
  opts.groundWakeField.update(opts.dtSec)
  const push = computeHeroGrassPushImpulse(opts.lastHeroX, opts.lastHeroZ, opts.wx, opts.wz, opts.dtSec, opts.activeAnimClip)
  const allowSnowStamp = false
  const leafTrackActive = opts.accumState.leafPresence01 > 0.08
  const surfaceClear = (allowSnowStamp || leafTrackActive)
    ? (opts.zoneHandle?.canStampSnowAt?.(opts.wx, opts.groundY, opts.wz) ?? true)
    : false
  opts.groundWakeField.pushStep(opts.wx, opts.wz, push?.dirX ?? 0, push?.dirZ ?? 0, {
    strength: push?.strength ?? 0.85,
    dashBoost: push?.dashBoost ?? 0,
    allowSnowStamp,
    allowSlowTrack: surfaceClear && leafTrackActive,
  })
  if (push) {
    opts.zoneHandle?.triggerHeroPushImpulse?.(opts.wx, opts.wz, push.dirX, push.dirZ, push.strength, push.dashBoost, opts.activeSeason)
  }
  stepKyNgoRitualZoneEffects(opts.zoneHandle?.zoneRoot, opts.dtSec)
}

async function prewarmSingleLeafObjectAsync(
  entry: PrewarmLeafEntry,
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  scene: THREE.Scene,
  postPipeline: Ws3dPostPipeline | null,
  usePost: boolean,
): Promise<void> {
  const rAsync = renderer as AsyncCompileRenderer
  prepareSavedList(entry.saved)
  let pending: Promise<unknown> | null = null
  if (usePost && postPipeline) renderer.setRenderTarget(postPipeline.getHdrRenderTarget())
  try {
    if (typeof rAsync.compileAsync === 'function') pending = rAsync.compileAsync(entry.leaf, camera, scene)
    else if (typeof renderer.compile === 'function') renderer.compile(entry.leaf, camera, scene)
  } catch { /* ignore headless context errors */ } finally {
    if (usePost) renderer.setRenderTarget(null)
    restorePrewarmObjects(entry.saved)
  }
  try {
    if (pending) await pending
  } catch { /* ignore headless context errors */ }
}

async function waitWhileDissolveActive(isDissolveActive: (() => boolean) | undefined, isStillCurrent: () => boolean): Promise<boolean> {
  while (isStillCurrent() && isDissolveActive?.()) {
    await new Promise<void>((resolve) => { setTimeout(resolve, 150) })
  }
  return isStillCurrent()
}

async function prewarmVfxInSlicesAsync(
  vfxLayer: Ws3dVfxLayer,
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  scene: THREE.Scene,
  postPipeline: Ws3dPostPipeline | null,
  qualityProfile: Ws3dQualityProfile,
  isStillCurrent: () => boolean,
  skipRoot?: THREE.Object3D | null,
  isDissolveActive?: () => boolean,
): Promise<void> {
  const rAsync = renderer as AsyncCompileRenderer
  const usePostNow = Boolean(postPipeline && WS3D_QUALITY_SPECS[qualityProfile].postProcessEnabled)
  if (typeof rAsync.compileAsync !== 'function') {
    if (usePostNow && postPipeline) renderer.setRenderTarget(postPipeline.getHdrRenderTarget())
    await vfxLayer.prewarmGpuProgramsAsync(renderer, vfxLayer.root, camera, scene, () => { if (usePostNow) renderer.setRenderTarget(null) })
    return
  }
  const entries = collectPrewarmLeafEntries(vfxLayer.root, skipRoot)
  for (const entry of entries) {
    if (!(await waitWhileDissolveActive(isDissolveActive, isStillCurrent))) return
    await prewarmSingleLeafObjectAsync(entry, renderer, camera, scene, postPipeline, usePostNow)
    if (!isStillCurrent()) return
    await new Promise<void>((resolve) => { setTimeout(resolve, 96) })
  }
}

export function schedulePostLoadWarmup(opts: {
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly zoneHandle: Ws3dZoneHandle
  readonly vfxLayer: Ws3dVfxLayer
  readonly postPipeline: Ws3dPostPipeline | null
  readonly qualityProfile: Ws3dQualityProfile
  readonly warmReflection: boolean
  readonly vfxPrewarmed: boolean
  readonly skipRoot?: THREE.Object3D | null
  readonly isDissolveActive?: () => boolean
  readonly isStillCurrent: () => boolean
  readonly onReflectionWarmReady: () => void
  readonly onVfxPrewarmed: () => void
}): ReturnType<typeof setTimeout> | null {
  const { renderer } = opts
  const allowReflWarm = opts.warmReflection && WS3D_QUALITY_SPECS[opts.qualityProfile].waterReflectionEnabled
  if (!renderer || typeof setTimeout === 'undefined') return null
  if (opts.vfxPrewarmed && !allowReflWarm) return null
  return setTimeout(() => {
    if (!opts.isStillCurrent()) return
    const finishWarmup = (): void => {
      if (!opts.isStillCurrent() || opts.vfxPrewarmed) return
      void prewarmVfxInSlicesAsync(
        opts.vfxLayer, renderer, opts.camera, opts.scene, opts.postPipeline, opts.qualityProfile, opts.isStillCurrent, opts.skipRoot, opts.isDissolveActive,
      ).then(() => { if (opts.isStillCurrent()) opts.onVfxPrewarmed() })
    }
    if (allowReflWarm) {
      const protoPrecompile = (opts.zoneHandle as Partial<Ws3dProtoZoneHandle>).precompilePrePasses
      const reflP = protoPrecompile ? protoPrecompile(renderer, opts.scene, opts.camera) : Promise.resolve()
      void reflP.then(() => {
        if (!opts.isStillCurrent()) return
        opts.onReflectionWarmReady()
        setTimeout(finishWarmup, 48)
      })
      return
    }
    finishWarmup()
  }, 2400)
}

export interface HostShadowCadenceState {
  frameCounter: number
  lastZoneHandle: Ws3dZoneHandle | null
  readonly lastSunDir: THREE.Vector3
  pendingAssetRefresh: boolean
  cooldownFrames: number
}

export function stepHostShadowCadence(opts: {
  readonly state: HostShadowCadenceState
  readonly renderer: THREE.WebGLRenderer | null
  readonly sunLight: THREE.DirectionalLight
  readonly zoneHandle: Ws3dZoneHandle | null
  readonly actorLayer: Ws3dActorLayer
  readonly snapshot: WorldCombatStateSnapshot
  readonly sunDir: THREE.Vector3
  readonly heroWorldPos: THREE.Vector3
  readonly smoothHeroY: number
  readonly qualityProfile: Ws3dQualityProfile
  readonly dissolveActive: boolean
}): void {
  const { state, renderer, zoneHandle, snapshot, sunDir } = opts
  if (opts.actorLayer.consumeShadowCasterLoaded()) {
    state.pendingAssetRefresh = true
    if (state.cooldownFrames === 0) state.cooldownFrames = 16
  }
  if (state.cooldownFrames > 0) state.cooldownFrames -= 1
  state.frameCounter += 1
  const isCompact = isCompactShadowZone(zoneHandle)
  const isMoving = snapshot.player.isMoving || snapshot.isInCombat || snapshot.player.inCombat
  const isMedium = opts.qualityProfile === 'medium'
  const shadowStride = opts.dissolveActive
    ? 6
    : isMoving ? (isMedium ? 10 : 6) : (isCompact || (zoneHandle?.placedDepthCount ?? 0) >= 600) ? 24 : (isMedium ? 24 : 12)
  const zoneChanged = zoneHandle !== state.lastZoneHandle
  const sunChanged = !state.lastZoneHandle || sunDir.distanceToSquared(state.lastSunDir) > 2.5e-5
  const assetReady = state.pendingAssetRefresh && state.cooldownFrames === 0
  if (!renderer || !renderer.shadowMap.enabled || (!zoneChanged && !sunChanged && !assetReady && state.frameCounter < shadowStride)) return
  state.frameCounter = 0; state.lastZoneHandle = zoneHandle; state.lastSunDir.copy(sunDir)
  if (assetReady) { state.pendingAssetRefresh = false; state.cooldownFrames = 12 }
  updateZoneSunShadowFrustum(opts.sunLight, opts.heroWorldPos, sunDir, opts.smoothHeroY, zoneHandle)
  renderer.shadowMap.needsUpdate = true
}

const TMP_BOAT_WORLD_POS = new THREE.Vector3()

export function resolveHostBoatPositions(
  zoneHandle: Ws3dZoneHandle | null,
  mapper: Ws3dCoordMapper,
): readonly { readonly id: string; readonly x: number; readonly y: number }[] {
  const meshes = zoneHandle?.interactiveMeshes ?? []
  const out: { readonly id: string; readonly x: number; readonly y: number }[] = []
  for (const m of meshes) {
    const data = m.userData as { interactiveKind?: string; targetId?: string } | undefined
    if (data?.interactiveKind !== 'boat' || !data.targetId) continue
    m.updateWorldMatrix(true, false)
    m.getWorldPosition(TMP_BOAT_WORLD_POS)
    const c = mapper.worldXZToCore(TMP_BOAT_WORLD_POS.x, TMP_BOAT_WORLD_POS.z)
    if (!out.some((b) => b.id === data.targetId)) out.push({ id: data.targetId, x: c.x, y: c.y })
  }
  return out
}
