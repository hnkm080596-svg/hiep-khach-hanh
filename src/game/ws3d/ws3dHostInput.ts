// Telephoto camera calibration, WebGL/shadow pipeline setup, pointer raycasting, WASD controls, and portal polling.

import * as THREE from 'three'
import type { CombatCommand, ControlSchemeId } from '@/core/contracts/combat'
import { syncOppositeBounceLight } from './ws3dDayNight'
import { resolveWalkableClickTarget, type Ws3dHeightfield } from './ws3dHeightfield'
import { Ws3dHoverHighlightController } from './ws3dHoverHighlight'
import { WS3D_QUALITY_SPECS, type Ws3dQualityProfile } from './ws3dLivingWorldTypes'
import { Ws3dPostPipeline } from './ws3dPostPipeline'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import {
  DEFAULT_AUTO_ENGAGE_RANGE_PX, findNearestAliveEnemyWithinRange, isAutoAttackToggleKey, isKeyboardAutoHoldKey,
  resolveDirectionalVectorFromOrder, resolveEnemyClickEngagement,
  resolveGroundClickRay, resolvePointerActionForContext, resolveSkillKeyForScheme,
  type SimpleEnemyPoint,
} from './ws3dInputBindings'
export {
  collectArrivalSuppressedPortals, pollAutoWalkPortalTrigger, resolveGroundClickRay, resolveWs3dZoneAndManifest,
} from './ws3dInputBindings'

// Verbatim Wandering Sword BP_SceneHero 40 deg H-FOV (23.09 deg V-FOV @ 16:9) calibrated for full courtyard click framing.
export const WS3D_CAMERA_FOV_DEG = 23.09
const WS3D_CAMERA_ELEV_RAD = (20.6 * Math.PI) / 180
const WS3D_CAMERA_DIST_M = 32.6
export const WS3D_CAMERA_FOCUS_Y = 1.15
const WS3D_CAMERA_LOOK_Y = 1.2

export interface CameraOrbitOverride {
  readonly yawDeg: number
  readonly elevDeg: number
  readonly distM: number
}

export interface CameraBoundsClampM { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

export function updateTelephotoCamera(
  camera: THREE.PerspectiveCamera,
  coreX: number,
  coreY: number,
  orbitOverride?: CameraOrbitOverride | null,
  groundY = 0,
  coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
  cameraBoundsM?: CameraBoundsClampM | null,
): void {
  const p = coordMapper.coreToWorldXZ(coreX, coreY)
  const yawRad = orbitOverride ? THREE.MathUtils.degToRad(orbitOverride.yawDeg) : 0
  const elevRad = orbitOverride ? THREE.MathUtils.degToRad(orbitOverride.elevDeg) : WS3D_CAMERA_ELEV_RAD
  const distM = orbitOverride ? Math.max(4, Math.min(80, orbitOverride.distM)) : WS3D_CAMERA_DIST_M
  const horiz = distM * Math.cos(elevRad)
  if (orbitOverride) {
    camera.position.set(
      p.wx + Math.sin(yawRad) * horiz,
      groundY + 1.45 + distM * Math.sin(elevRad),
      p.wz + Math.cos(yawRad) * horiz,
    )
    camera.lookAt(p.wx, groundY + 1.45, p.wz)
    return
  }
  let targetX = p.wx; let targetZ = p.wz
  if (cameraBoundsM) {
    const vfovRad = THREE.MathUtils.degToRad(camera.fov || WS3D_CAMERA_FOV_DEG)
    const insetX = Math.max(0, distM * Math.tan(vfovRad * 0.5) * Math.max(0.5, camera.aspect || 16 / 9) - 1.5)
    const minCamX = cameraBoundsM.minX + insetX; const maxCamX = cameraBoundsM.maxX - insetX
    targetX = minCamX <= maxCamX ? Math.max(minCamX, Math.min(maxCamX, p.wx)) : 0.5 * (cameraBoundsM.minX + cameraBoundsM.maxX)
    targetZ = cameraBoundsM.minZ <= cameraBoundsM.maxZ ? Math.max(cameraBoundsM.minZ, Math.min(cameraBoundsM.maxZ, p.wz)) : 0.5 * (cameraBoundsM.minZ + cameraBoundsM.maxZ)
  }
  camera.position.set(targetX, groundY + WS3D_CAMERA_FOCUS_Y + distM * Math.sin(elevRad), targetZ + horiz)
  camera.lookAt(targetX, groundY + WS3D_CAMERA_LOOK_Y, targetZ)
}

const LARGE_ZONE_SHADOW_EXTENT_M = 54
const LARGE_ZONE_SHADOW_NORTH_BIAS_M = 18
const COMPACT_SHADOW_ZONE_MAX_SPAN_M = 135
const SHADOW_LIGHT_DIST_M = 72
const TMP_SUN_DIR = new THREE.Vector3()
const TMP_UP_REF = new THREE.Vector3()
const TMP_LIGHT_RIGHT = new THREE.Vector3()
const TMP_LIGHT_UP = new THREE.Vector3()
const TMP_TARGET_CENTER = new THREE.Vector3()
const TMP_SNAPPED_TARGET = new THREE.Vector3()

export interface SunShadowFrustumOptions {
  readonly zoneWidthM?: number
  readonly zoneDepthM?: number
  readonly zoneCenterX?: number
  readonly zoneCenterY?: number
  readonly zoneCenterZ?: number
  readonly focusY?: number
}

function configureSunShadows(sunLight: THREE.DirectionalLight): void {
  sunLight.castShadow = true; sunLight.shadow.mapSize.set(1024, 1024)
  sunLight.shadow.camera.near = 2; sunLight.shadow.camera.far = 200
  sunLight.shadow.camera.left = -LARGE_ZONE_SHADOW_EXTENT_M; sunLight.shadow.camera.right = LARGE_ZONE_SHADOW_EXTENT_M
  sunLight.shadow.camera.top = LARGE_ZONE_SHADOW_EXTENT_M; sunLight.shadow.camera.bottom = -LARGE_ZONE_SHADOW_EXTENT_M
  sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.018
}

export function createWs3dSceneLights(scene: THREE.Scene): { readonly sunLight: THREE.DirectionalLight; readonly hemiLight: THREE.HemisphereLight; readonly bounceLight: THREE.DirectionalLight } {
  const sunLight = new THREE.DirectionalLight(0xfff1a9, 3.15); sunLight.position.set(16, 20, 22); configureSunShadows(sunLight)
  const hemiLight = new THREE.HemisphereLight(0x5c8cff, 0x4b4a34, 0.92); const bounceLight = new THREE.DirectionalLight(0xdce8f8, 0.62)
  syncOppositeBounceLight(bounceLight, TMP_SUN_DIR.set(0.48, 0.58, 0.65).normalize()); scene.add(sunLight, sunLight.target, hemiLight, bounceLight)
  return { sunLight, hemiLight, bounceLight }
}
const finiteOr = (v: number | undefined, fallback: number): number => (v !== undefined && Number.isFinite(v) ? v : fallback)
function snapShadowTargetToTexels(target: THREE.Vector3, halfU: number, halfV: number, mapSize: THREE.Vector2, out: THREE.Vector3): void {
  const texelU = (halfU * 2) / Math.max(1, mapSize.x); const texelV = (halfV * 2) / Math.max(1, mapSize.y)
  const u = Math.round(target.dot(TMP_LIGHT_RIGHT) / texelU) * texelU; const v = Math.round(target.dot(TMP_LIGHT_UP) / texelV) * texelV
  out.set(0, 0, 0).addScaledVector(TMP_LIGHT_RIGHT, u).addScaledVector(TMP_LIGHT_UP, v).addScaledVector(TMP_SUN_DIR, target.dot(TMP_SUN_DIR))
}

export function updateSunShadowFrustum(
  sunLight: THREE.DirectionalLight,
  heroWorldPos: THREE.Vector3,
  sunDir: THREE.Vector3,
  shadowExtentOrOptions?: number | SunShadowFrustumOptions,
  maybeOptions?: SunShadowFrustumOptions,
): void {
  TMP_SUN_DIR.copy(sunDir)
  if (!(TMP_SUN_DIR.lengthSq() >= 1e-8)) TMP_SUN_DIR.set(0.4, 0.6, 0.7).normalize()
  else TMP_SUN_DIR.normalize()
  TMP_UP_REF.set(0, Math.abs(TMP_SUN_DIR.y) > 0.98 ? 0 : 1, Math.abs(TMP_SUN_DIR.y) > 0.98 ? 1 : 0)
  TMP_LIGHT_RIGHT.crossVectors(TMP_UP_REF, TMP_SUN_DIR).normalize()
  TMP_LIGHT_UP.crossVectors(TMP_SUN_DIR, TMP_LIGHT_RIGHT).normalize()

  const explicitExt =
    typeof shadowExtentOrOptions === 'number' && Number.isFinite(shadowExtentOrOptions) && shadowExtentOrOptions > 0
      ? shadowExtentOrOptions
      : undefined
  const opts = shadowExtentOrOptions !== null && typeof shadowExtentOrOptions === 'object' ? shadowExtentOrOptions : maybeOptions
  const wM = finiteOr(opts?.zoneWidthM, 0)
  const dM = finiteOr(opts?.zoneDepthM, 0)
  const isCompact = wM > 0 && dM > 0 && Math.max(wM, dM) <= COMPACT_SHADOW_ZONE_MAX_SPAN_M

  let halfU = explicitExt ?? LARGE_ZONE_SHADOW_EXTENT_M
  let halfV = halfU
  if (isCompact) {
    const hw = wM * 0.5; const hd = dM * 0.5; const hy = 18
    halfU = Math.ceil(hw * Math.abs(TMP_LIGHT_RIGHT.x) + hd * Math.abs(TMP_LIGHT_RIGHT.z)) + 2
    halfV = Math.ceil(hw * Math.abs(TMP_LIGHT_UP.x) + hd * Math.abs(TMP_LIGHT_UP.z) + hy * Math.abs(TMP_LIGHT_UP.y)) + 2
    TMP_TARGET_CENTER.set(finiteOr(opts?.zoneCenterX, 0), finiteOr(opts?.zoneCenterY, 0), finiteOr(opts?.zoneCenterZ, 0))
  } else {
    TMP_TARGET_CENTER.set(heroWorldPos.x, finiteOr(opts?.focusY, heroWorldPos.y), heroWorldPos.z - LARGE_ZONE_SHADOW_NORTH_BIAS_M)
  }

  const maxSpan = Math.max(halfU, halfV)
  const lightDist = Math.max(SHADOW_LIGHT_DIST_M, Math.ceil(maxSpan * 1.15 + 18))
  const targetFar = Math.max(160, Math.ceil(lightDist + maxSpan * 1.15 + 24))
  const cam = sunLight.shadow.camera
  if (Math.abs(cam.right - halfU) > 0.05 || Math.abs(cam.top - halfV) > 0.05 || Math.abs(cam.far - targetFar) > 0.5) {
    cam.left = -halfU; cam.right = halfU; cam.top = halfV; cam.bottom = -halfV; cam.far = targetFar
    cam.updateProjectionMatrix()
  }

  if (isCompact) TMP_SNAPPED_TARGET.copy(TMP_TARGET_CENTER)
  else snapShadowTargetToTexels(TMP_TARGET_CENTER, halfU, halfV, sunLight.shadow.mapSize, TMP_SNAPPED_TARGET)
  sunLight.target.position.copy(TMP_SNAPPED_TARGET)
  sunLight.position.copy(TMP_SNAPPED_TARGET).addScaledVector(TMP_SUN_DIR, lightDist)
  sunLight.target.updateMatrixWorld()
}

export function isCompactShadowZone(zoneBounds?: ZoneShadowBoundsLike | null): boolean {
  const wM = finiteOr(zoneBounds?.worldWidthM, 0)
  const dM = finiteOr(zoneBounds?.worldDepthM, 0)
  return wM > 0 && dM > 0 && Math.max(wM, dM) <= COMPACT_SHADOW_ZONE_MAX_SPAN_M
}

export interface ZoneShadowBoundsLike {
  readonly worldWidthM?: number
  readonly worldDepthM?: number
  readonly worldCenterX?: number
  readonly worldCenterY?: number
  readonly worldCenterZ?: number
}

export function updateZoneSunShadowFrustum(
  sunLight: THREE.DirectionalLight,
  heroWorldPos: THREE.Vector3,
  sunDir: THREE.Vector3,
  smoothHeroY: number,
  zoneBounds?: ZoneShadowBoundsLike | null,
): void {
  updateSunShadowFrustum(sunLight, heroWorldPos, sunDir, {
    zoneWidthM: zoneBounds?.worldWidthM,
    zoneDepthM: zoneBounds?.worldDepthM,
    zoneCenterX: zoneBounds?.worldCenterX,
    zoneCenterY: zoneBounds?.worldCenterY,
    zoneCenterZ: zoneBounds?.worldCenterZ,
    focusY: smoothHeroY,
  })
}

export function computeTelephotoWorldView(
  coreX: number,
  coreY: number,
  viewW: number,
  viewH: number,
  coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  const aspect = viewW / Math.max(1, viewH)
  const halfTan = Math.tan(THREE.MathUtils.degToRad(WS3D_CAMERA_FOV_DEG * 0.5))
  const halfSpanW = WS3D_CAMERA_DIST_M * halfTan * aspect * coordMapper.pxPerMeterX
  const halfSpanH = (WS3D_CAMERA_DIST_M * halfTan * coordMapper.pxPerMeterZ) / Math.sin(WS3D_CAMERA_ELEV_RAD)
  return { x: coreX - halfSpanW, y: coreY - halfSpanH, width: halfSpanW * 2, height: halfSpanH * 2 }
}

export function detectSoftwareWebglRenderer(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext()
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const raw = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter(gl.RENDERER) ?? '')
    return /swiftshader|llvmpipe|softpipe|basic render driver|software/i.test(raw)
  } catch { return false }
}

export function applyWs3dQualityToRenderer(
  renderer: THREE.WebGLRenderer | null,
  sunLight: THREE.DirectionalLight,
  profile: Ws3dQualityProfile,
): void {
  const spec = WS3D_QUALITY_SPECS[profile]
  const softwareRenderer = renderer ? detectSoftwareWebglRenderer(renderer) : false
  const effectiveShadows = spec.shadowsEnabled && !softwareRenderer
  const maxTex = renderer?.capabilities?.maxTextureSize
  const targetSize = Math.min(spec.shadowMapSize, typeof maxTex === 'number' && maxTex >= 512 ? maxTex : 4096)

  sunLight.castShadow = effectiveShadows
  if (sunLight.shadow.mapSize.x !== targetSize || sunLight.shadow.mapSize.y !== targetSize) {
    sunLight.shadow.mapSize.set(targetSize, targetSize)
    if (sunLight.shadow.map) {
      sunLight.shadow.map.dispose()
      sunLight.shadow.map = null
    }
    sunLight.shadow.needsUpdate = true
  }

  if (!renderer) return
  const maxDpr = softwareRenderer ? 1 : spec.dprCap
  const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
  renderer.setPixelRatio(Math.min(rawDpr, maxDpr))
  renderer.shadowMap.enabled = effectiveShadows
  renderer.shadowMap.needsUpdate = effectiveShadows
}

const HERO_DASH_CLIP_RE = /dash|agile|step|lunge|lang_ba|than_phap|vi_bo|van_phat/i

export function computeHeroGrassPushImpulse(prevWx: number, prevWz: number, currWx: number, currWz: number, dtSec: number, activeAnimClip?: string | null): { readonly dirX: number; readonly dirZ: number; readonly strength: number; readonly dashBoost: number } | null {
  if (!Number.isFinite(prevWx) || !Number.isFinite(prevWz) || dtSec <= 1e-4) return null
  const dx = currWx - prevWx; const dz = currWz - prevWz; const dist = Math.hypot(dx, dz)
  if (dist < 0.002 || dist > 8.0) return null
  const speedMps = dist / dtSec
  const isDash = (Boolean(activeAnimClip) && HERO_DASH_CLIP_RE.test(activeAnimClip!)) || speedMps > 8.5
  return { dirX: dx / dist, dirZ: dz / dist, strength: Math.min(1.6, Math.max(0.35, speedMps / 5.5)), dashBoost: isDash ? 1.85 : 0 }
}

export function createWs3dWebglPipeline(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  w: number,
  h: number,
  initialProfile: Ws3dQualityProfile = 'medium',
): { readonly renderer: THREE.WebGLRenderer | null; readonly postPipeline: Ws3dPostPipeline | null } {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    renderer.debug.checkShaderErrors = false
    const softwareRenderer = detectSoftwareWebglRenderer(renderer)
    const spec = WS3D_QUALITY_SPECS[initialProfile]
    const maxDpr = softwareRenderer ? 1 : spec.dprCap
    renderer.setPixelRatio(typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, maxDpr) : 1)
    renderer.setSize(w, h, false)
    renderer.shadowMap.enabled = spec.shadowsEnabled && !softwareRenderer
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    const postPipeline = softwareRenderer || !spec.postProcessEnabled ? null : new Ws3dPostPipeline(renderer, scene, camera, w, h)
    renderer.toneMappingExposure = postPipeline ? 1.0 : 1.12
    return { renderer, postPipeline }
  } catch { return { renderer: null, postPipeline: null } }
}

export interface Ws3dInputOptions {
  readonly domElement: HTMLElement
  readonly getCamera: () => THREE.Camera; readonly getInteractiveMeshes: () => readonly THREE.Object3D[]
  readonly getTerrainMeshes?: () => readonly THREE.Object3D[]; readonly getHeroGroundY?: () => number
  readonly getHeroCorePos?: () => { readonly x: number; readonly y: number }; readonly getCoordMapper?: () => Ws3dCoordMapper
  readonly getHeightfield?: () => Ws3dHeightfield | null; readonly isInputEnabled: () => boolean
  readonly isPlayerCurrentlyMoving?: () => boolean; readonly isCombatContextActive?: () => boolean
  readonly getAutoAttackRangePx?: () => number; readonly getAutoAttackEnabled?: () => boolean
  readonly getSelectedTargetId: () => string | null; readonly initialControlScheme?: ControlSchemeId
  readonly getControlScheme?: () => ControlSchemeId; readonly getAliveEnemyTargets?: () => readonly SimpleEnemyPoint[]
  readonly onCommand: (cmd: CombatCommand) => void; readonly onGroundMovePulse?: (target: { readonly x: number; readonly y: number }) => void
  readonly onClickPortal?: (portalId: string) => void; readonly onClickRelay?: (relayId: string) => void
  readonly onClickNpc?: (npcId: string) => void; readonly onClickBoat?: (boatId: string) => void
  readonly onClickIslandSpot?: (spotId: string) => void; readonly onClickResourceNode?: (nodeId: string) => void; readonly onClickEncounterSpot?: (encounterId: string) => void; readonly onClickIncenseShrine?: (shrineId: string) => void; readonly onClickFishingDock?: (dockId: string) => void; readonly onClickChoppableTree?: (treeId: string) => void
  readonly onContextInteract?: () => void; readonly onGuidingWindPulse?: () => void
  readonly onToggleAutoCombat?: () => void; readonly onToggleMount?: () => void; readonly onCycleTarget?: () => void; readonly onToggleRest?: () => void
}

const DIRECTION_KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

const GROUND_HOLD_STEER_CADENCE_FRAMES = 4

export class Ws3dHostInputController {
  private readonly opts: Ws3dInputOptions
  private readonly raycaster = new THREE.Raycaster()
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private readonly hitVec = new THREE.Vector3()
  private readonly ndc = new THREE.Vector2()
  private readonly heldDirOrder: string[] = []
  private readonly lastAimCorePos = { x: 0, y: 0 }
  private lastClientX = 0
  private lastClientY = 0
  private hasPointerClient = false
  private aimDirty = false
  private hoverDirty = false
  private hasAimPoint = false
  private lmbHoldMode: 'none' | 'move_ground' | 'cast_auto' = 'none'
  private pendingEngageEnemyId: string | null = null
  private pendingEngageStopRadiusPx = 64
  private pendingEngageLastX = 0
  private pendingEngageLastY = 0
  private keyboardAutoHeld = false
  private moveSteerFrameAccum = 0
  private wasKeyboardMoving = false
  private lastSentDx = 0
  private lastSentDy = 0
  private controlScheme: ControlSchemeId
  private readonly hoverHighlight = new Ws3dHoverHighlightController()
  private disposed = false

  constructor(options: Ws3dInputOptions) {
    this.opts = options
    this.controlScheme = options.initialControlScheme ?? options.getControlScheme?.() ?? 'mouse_keyboard'
    this.opts.domElement.addEventListener('pointerdown', this.handlePointerDown)
    this.opts.domElement.addEventListener('pointermove', this.handlePointerMove)
    this.opts.domElement.addEventListener('contextmenu', this.handleContextMenu)
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', this.handlePointerUp)
      window.addEventListener('keydown', this.handleKeyDown)
      window.addEventListener('keyup', this.handleKeyUp)
      window.addEventListener('blur', this.handleBlur)
    }
  }

  public clearMovementKeys(): void {
    this.hoverHighlight.clear(this.opts.domElement)
    this.heldDirOrder.length = 0; this.lmbHoldMode = 'none'; this.pendingEngageEnemyId = null; this.keyboardAutoHeld = false
    if (this.wasKeyboardMoving) {
      this.wasKeyboardMoving = false; this.lastSentDx = 0; this.lastSentDy = 0
      this.opts.onCommand({ kind: 'stop_move' })
    }
  }

  private getScheme(): ControlSchemeId { return this.opts.getControlScheme?.() ?? this.controlScheme }

  public setControlScheme(scheme: ControlSchemeId): void {
    this.controlScheme = scheme; this.lmbHoldMode = 'none'; this.pendingEngageEnemyId = null; this.keyboardAutoHeld = false
    if (scheme === 'keyboard_only') { this.hasAimPoint = false; this.hasPointerClient = false; this.aimDirty = false }
  }

  private stepPendingEnemyApproach(): void {
    if (!this.pendingEngageEnemyId) return
    const engage = resolveEnemyClickEngagement(
      this.opts.getHeroCorePos?.(),
      this.opts.getAliveEnemyTargets?.(),
      this.pendingEngageEnemyId,
      this.opts.getAutoAttackRangePx?.() ?? DEFAULT_AUTO_ENGAGE_RANGE_PX,
    )
    if (engage.mode === 'cast_now') {
      const tgt = this.opts.getAliveEnemyTargets?.().find((e) => e.id === this.pendingEngageEnemyId)
      this.pendingEngageEnemyId = null
      if (tgt) this.opts.onCommand({ kind: 'cast_skill', slotId: 'auto', aimPoint: { x: tgt.x, y: tgt.y } })
      return
    }
    if (Math.hypot(engage.target.x - this.pendingEngageLastX, engage.target.y - this.pendingEngageLastY) > 28) {
      this.pendingEngageLastX = engage.target.x
      this.pendingEngageLastY = engage.target.y
      this.opts.onCommand({ kind: 'move_to', target: { x: engage.target.x, y: engage.target.y }, stopRadiusPx: this.pendingEngageStopRadiusPx })
    }
  }

  private stepMouseHoldAction(): void {
    this.stepPendingEnemyApproach()
    if (this.lmbHoldMode === 'cast_auto') {
      const aim = this.resolveFreshAimPoint()
      this.opts.onCommand({ kind: 'cast_skill', slotId: 'auto', ...(aim ? { aimPoint: aim } : {}) })
      return
    }
    if (this.lmbHoldMode !== 'move_ground' || !this.hasPointerClient || !this.aimDirty) return
    this.moveSteerFrameAccum += 1
    if (this.moveSteerFrameAccum < GROUND_HOLD_STEER_CADENCE_FRAMES) return
    this.moveSteerFrameAccum = 0
    const target = this.resolveWalkablePointFromClient(this.lastClientX, this.lastClientY)
    if (target) this.opts.onCommand({ kind: 'move_to', target, stopRadiusPx: 14 })
  }

  public stepContinuousMovementGuard(): void {
    if (this.disposed || !this.opts.isInputEnabled()) return
    if (this.heldDirOrder.length > 0) {
      const needsResume = this.opts.isPlayerCurrentlyMoving ? !this.opts.isPlayerCurrentlyMoving() : false
      this.syncMovementVector(needsResume)
    }
    if (this.getScheme() === 'mouse_keyboard') {
      this.stepMouseHoldAction()
      this.hoverHighlight.tickFrame()
      if (this.hasPointerClient && this.hoverDirty && this.hoverHighlight.shouldProbe()) {
        this.hoverDirty = false
        if (this.setRayFromClient(this.lastClientX, this.lastClientY)) {
          this.hoverHighlight.updateFromRaycast(this.opts.domElement, this.raycaster, this.opts.getInteractiveMeshes(), true)
        }
      }
      return
    }
    if (this.keyboardAutoHeld) {
      const aim = this.resolveKeyboardOnlyCastAim()
      this.opts.onCommand({ kind: 'cast_skill', slotId: 'auto', ...(aim ? { aimPoint: aim } : {}) })
    }
  }

  private setRayFromClient(clientX: number, clientY: number): boolean {
    const rect = this.opts.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return false
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.opts.getCamera())
    return true
  }

  private sampleGroundFromActiveRay(): { x: number; y: number } | null {
    const terrainMeshes = this.opts.getTerrainMeshes?.() ?? []
    const hf = this.opts.getHeightfield?.() ?? null
    if (!resolveGroundClickRay(this.raycaster, terrainMeshes, hf, this.opts.getHeroGroundY?.() ?? 0, this.groundPlane, this.hitVec)) return null
    const mapper = this.opts.getCoordMapper?.() ?? DEFAULT_WS3D_COORD_MAPPER
    const core = mapper.worldXZToCore(this.hitVec.x, this.hitVec.z)
    this.lastAimCorePos.x = core.x; this.lastAimCorePos.y = core.y; this.hasAimPoint = true; this.aimDirty = false
    return { x: core.x, y: core.y }
  }

  private resolveFreshAimPoint(): { x: number; y: number } | null {
    if (!this.aimDirty) return this.hasAimPoint ? { x: this.lastAimCorePos.x, y: this.lastAimCorePos.y } : null
    if (!this.hasPointerClient || !this.setRayFromClient(this.lastClientX, this.lastClientY)) {
      return this.hasAimPoint ? { x: this.lastAimCorePos.x, y: this.lastAimCorePos.y } : null
    }
    return this.sampleGroundFromActiveRay() ?? (this.hasAimPoint ? { x: this.lastAimCorePos.x, y: this.lastAimCorePos.y } : null)
  }

  private resolveWalkablePointFromClient(clientX: number, clientY: number): { x: number; y: number } | null {
    if (!this.setRayFromClient(clientX, clientY)) return null
    const raw = this.sampleGroundFromActiveRay()
    if (!raw) return null
    const hf = this.opts.getHeightfield?.() ?? null
    const mapper = this.opts.getCoordMapper?.() ?? DEFAULT_WS3D_COORD_MAPPER
    const snapped = resolveWalkableClickTarget(this.hitVec.x, this.hitVec.z, mapper, hf, this.opts.getHeroCorePos?.())
    return snapped ? { x: snapped.x, y: snapped.y } : raw
  }

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.disposed || !this.opts.isInputEnabled() || this.getScheme() === 'keyboard_only') return
    // Store coordinates lazily without per-event layout reflow or raycasting.
    this.lastClientX = event.clientX; this.lastClientY = event.clientY
    this.hasPointerClient = true; this.aimDirty = true; this.hoverDirty = true
  }

  private readonly handleContextMenu = (event: MouseEvent): void => {
    if (this.disposed || !this.opts.isInputEnabled()) return
    event.preventDefault()
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    if (event.button === 0) this.lmbHoldMode = 'none'
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.disposed || !this.opts.isInputEnabled()) return
    const scheme = this.getScheme()
    if (event.button !== 0 && event.button !== 2) return
    if (scheme === 'mouse_keyboard') {
      this.lastClientX = event.clientX; this.lastClientY = event.clientY; this.hasPointerClient = true; this.aimDirty = true
    }
    const hasRay = this.setRayFromClient(event.clientX, event.clientY)
    let interactiveKind: string | undefined
    let targetId: string | undefined
    if (hasRay) {
      const hits = this.raycaster.intersectObjects(this.opts.getInteractiveMeshes() as THREE.Object3D[], true)
      if (hits.length > 0 && hits[0]) {
        const data = hits[0].object.userData as { interactiveKind?: string; targetId?: string }
        interactiveKind = data.interactiveKind; targetId = data.targetId
      }
    }
    const decision = resolvePointerActionForContext({
      button: event.button,
      scheme,
      inCombat: this.opts.isCombatContextActive?.() ?? false,
      interactiveKind,
      targetId,
    })
    this.executePointerDecision(decision, event.button, hasRay)
  }

  private executePointerDecision(
    decision: ReturnType<typeof resolvePointerActionForContext>,
    button: number,
    hasRay: boolean,
  ): void {
    if (decision.action === 'ignore') return
    if (decision.action === 'interact') {
      this.pendingEngageEnemyId = null
      this.dispatchNonEnemyInteract(decision.interactiveKind, decision.targetId)
      return
    }
    const aim = hasRay ? this.sampleGroundFromActiveRay() : this.resolveFreshAimPoint()
    if (decision.action === 'engage_enemy') {
      this.opts.onCommand({ kind: 'select_target', actorId: decision.targetId, engage: false })
      const engage = resolveEnemyClickEngagement(
        this.opts.getHeroCorePos?.(),
        this.opts.getAliveEnemyTargets?.(),
        decision.targetId,
        this.opts.getAutoAttackRangePx?.() ?? DEFAULT_AUTO_ENGAGE_RANGE_PX,
        this.opts.getCoordMapper?.()?.pxPerMeterX,
      )
      if (engage.mode === 'approach') {
        this.lmbHoldMode = 'none'
        this.pendingEngageEnemyId = decision.targetId
        this.pendingEngageStopRadiusPx = engage.stopRadiusPx
        this.pendingEngageLastX = engage.target.x
        this.pendingEngageLastY = engage.target.y
        this.opts.onCommand({ kind: 'move_to', target: { x: engage.target.x, y: engage.target.y }, stopRadiusPx: engage.stopRadiusPx })
        this.opts.onGroundMovePulse?.(engage.target)
        return
      }
      this.pendingEngageEnemyId = null
      if (button === 0) this.lmbHoldMode = 'cast_auto'
      this.opts.onCommand({ kind: 'cast_skill', slotId: 'auto', ...(aim ? { aimPoint: aim } : {}) })
      return
    }
    if (decision.action === 'cast_auto') {
      this.pendingEngageEnemyId = null
      if (button === 0) this.lmbHoldMode = 'cast_auto'
      this.opts.onCommand({ kind: 'cast_skill', slotId: 'auto', ...(aim ? { aimPoint: aim } : {}) })
      return
    }
    if (!aim) return
    this.pendingEngageEnemyId = null
    const hf = this.opts.getHeightfield?.() ?? null
    const mapper = this.opts.getCoordMapper?.() ?? DEFAULT_WS3D_COORD_MAPPER
    const target = resolveWalkableClickTarget(this.hitVec.x, this.hitVec.z, mapper, hf, this.opts.getHeroCorePos?.()) ?? aim
    this.opts.onCommand({ kind: 'move_to', target: { x: target.x, y: target.y }, stopRadiusPx: 14 })
    this.opts.onGroundMovePulse?.(target)
    if (button === 0) { this.lmbHoldMode = 'move_ground'; this.moveSteerFrameAccum = 0 }
  }

  private dispatchNonEnemyInteract(kind: string, targetId: string): void {
    if (kind === 'portal') { this.opts.onClickPortal?.(targetId); return }
    if (kind === 'relay') { this.opts.onClickRelay?.(targetId); return }
    if (kind === 'npc') { this.opts.onClickNpc?.(targetId); return }
    if (kind === 'boat') { this.opts.onClickBoat?.(targetId); return }
    if (kind === 'islandSpot') { this.opts.onClickIslandSpot?.(targetId); return }
    if (kind === 'resourceNode') { this.opts.onClickResourceNode?.(targetId); return }
    if (kind === 'encounterSpot') { this.opts.onClickEncounterSpot?.(targetId); return }
    if (kind === 'incenseShrine') { this.opts.onClickIncenseShrine?.(targetId); return }
    if (kind === 'fishingDock') { this.opts.onClickFishingDock?.(targetId); return }
    if (kind === 'choppableTree') { this.opts.onClickChoppableTree?.(targetId) }
  }

  private resolveKeyboardOnlyCastAim(): { readonly x: number; readonly y: number } | null {
    const enemies = this.opts.getAliveEnemyTargets?.() ?? []
    const currentId = this.opts.getSelectedTargetId()
    if (currentId) {
      const cur = enemies.find((e) => e.id === currentId)
      return cur ? { x: cur.x, y: cur.y } : null
    }
    const heroPos = this.opts.getHeroCorePos?.()
    const nearest = findNearestAliveEnemyWithinRange(heroPos, enemies)
    if (nearest) {
      this.opts.onCommand({ kind: 'select_target', actorId: nearest.id, engage: false })
      return { x: nearest.x, y: nearest.y }
    }
    if (heroPos && (this.lastSentDx !== 0 || this.lastSentDy !== 0)) {
      return { x: heroPos.x + this.lastSentDx * 160, y: heroPos.y + this.lastSentDy * 160 }
    }
    return null
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || isEditableEventTarget(event.target)) return
    if (DIRECTION_KEYS.has(event.code)) {
      const idx = this.heldDirOrder.indexOf(event.code)
      if (idx >= 0) this.heldDirOrder.splice(idx, 1)
      this.heldDirOrder.push(event.code)
      if (!this.opts.isInputEnabled()) return
      this.lmbHoldMode = 'none'
      this.pendingEngageEnemyId = null
      this.syncMovementVector(true)
      return
    }
    if (!this.opts.isInputEnabled()) return
    if (event.code === 'Space') event.preventDefault()
    if (event.code === 'KeyT') {
      event.preventDefault()
      if (!event.repeat) this.opts.onCycleTarget?.()
      return
    }
    if (event.repeat) return
    if (isAutoAttackToggleKey(event.code)) {
      const current = this.opts.getAutoAttackEnabled?.() ?? true
      this.opts.onCommand({ kind: 'toggle_auto_attack', enabled: !current })
      return
    }
    const scheme = this.getScheme()
    const slot = resolveSkillKeyForScheme(event.code, scheme)
    if (slot) {
      this.pendingEngageEnemyId = null
      if (isKeyboardAutoHoldKey(event.code, scheme)) this.keyboardAutoHeld = true
      const steer = slot === 'agile' && this.heldDirOrder.length > 0 ? resolveDirectionalVectorFromOrder(this.heldDirOrder) : null
      const aim = scheme === 'keyboard_only' ? this.resolveKeyboardOnlyCastAim() : this.resolveFreshAimPoint()
      this.opts.onCommand({
        kind: 'cast_skill', slotId: slot, ...(aim ? { aimPoint: aim } : {}),
        ...(steer && Math.hypot(steer.dx, steer.dy) > 0.01 ? { steerDirection: steer } : {}),
      })
      return
    }
    if (event.code === 'KeyZ') { this.opts.onToggleRest ? this.opts.onToggleRest() : this.opts.onCommand({ kind: 'toggle_rest' }); return }
    if (event.code === 'KeyE') { this.opts.onContextInteract?.(); return }
    if (event.code === 'KeyF') { this.opts.onGuidingWindPulse?.(); return }
    if (event.code === 'KeyG') { this.opts.onToggleAutoCombat?.(); return }
    if (event.code === 'KeyH') { this.opts.onToggleMount?.() }
  }
  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'KeyU') this.keyboardAutoHeld = false
    if (!DIRECTION_KEYS.has(event.code)) return
    const idx = this.heldDirOrder.indexOf(event.code)
    if (idx >= 0) this.heldDirOrder.splice(idx, 1)
    if (!this.disposed && this.opts.isInputEnabled()) this.syncMovementVector(true)
  }
  private readonly handleBlur = (): void => { this.clearMovementKeys() }

  private syncMovementVector(forceEmit = true): void {
    const { dx, dy } = resolveDirectionalVectorFromOrder(this.heldDirOrder)
    if (dx !== 0 || dy !== 0) {
      if (!forceEmit && this.wasKeyboardMoving && Math.hypot(dx - this.lastSentDx, dy - this.lastSentDy) < 0.04) return
      this.wasKeyboardMoving = true; this.lastSentDx = dx; this.lastSentDy = dy
      this.opts.onCommand({ kind: 'move_direction', dx, dy })
      return
    }
    if (this.wasKeyboardMoving) {
      this.wasKeyboardMoving = false; this.lastSentDx = 0; this.lastSentDy = 0
      this.opts.onCommand({ kind: 'stop_move' })
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.lmbHoldMode = 'none'; this.keyboardAutoHeld = false; this.hoverHighlight.dispose(this.opts.domElement)
    this.opts.domElement.removeEventListener('pointerdown', this.handlePointerDown); this.opts.domElement.removeEventListener('pointermove', this.handlePointerMove)
    this.opts.domElement.removeEventListener('contextmenu', this.handleContextMenu)
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerup', this.handlePointerUp); window.removeEventListener('keydown', this.handleKeyDown)
      window.removeEventListener('keyup', this.handleKeyUp); window.removeEventListener('blur', this.handleBlur)
    }
  }
}
