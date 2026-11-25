// Telephoto camera calibration, WebGL/shadow pipeline setup, pointer raycasting, WASD controls, and portal polling.

import * as THREE from 'three'
import type { CombatCommand, SkillSlotId } from '@/core/contracts/combat'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { getWorldZone, getZoneGroundManifest } from '@/core/world/WorldZoneRegistry'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import {
  resolveWalkableClickTarget,
  resolveWalkableMoveDirection,
  type Ws3dHeightfield,
} from './ws3dHeightfield'
import { Ws3dPostPipeline } from './ws3dPostPipeline'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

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

export function updateTelephotoCamera(
  camera: THREE.PerspectiveCamera,
  coreX: number,
  coreY: number,
  orbitOverride?: CameraOrbitOverride | null,
  groundY = 0,
  coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER,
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
  camera.position.set(p.wx, groundY + WS3D_CAMERA_FOCUS_Y + distM * Math.sin(elevRad), p.wz + horiz)
  camera.lookAt(p.wx, groundY + WS3D_CAMERA_LOOK_Y, p.wz)
}

function configureSunShadows(sunLight: THREE.DirectionalLight): void {
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(2048, 2048)
  sunLight.shadow.camera.near = 2
  sunLight.shadow.camera.far = 92
  sunLight.shadow.camera.left = -28
  sunLight.shadow.camera.right = 28
  sunLight.shadow.camera.top = 28
  sunLight.shadow.camera.bottom = -28
  sunLight.shadow.bias = -0.0004
  sunLight.shadow.normalBias = 0.032
}

export function createWs3dSceneLights(scene: THREE.Scene): {
  readonly sunLight: THREE.DirectionalLight
  readonly hemiLight: THREE.HemisphereLight
  readonly bounceLight: THREE.DirectionalLight
} {
  const sunLight = new THREE.DirectionalLight(0xfff1a9, 3.15)
  sunLight.position.set(16, 20, 22)
  configureSunShadows(sunLight)
  const hemiLight = new THREE.HemisphereLight(0x5c8cff, 0x4b4a34, 0.92)
  const bounceLight = new THREE.DirectionalLight(0xffebb8, 0.54)
  bounceLight.position.set(14, 12, 18)
  scene.add(sunLight, sunLight.target, hemiLight, bounceLight)
  return { sunLight, hemiLight, bounceLight }
}

export function updateSunShadowFrustum(
  sunLight: THREE.DirectionalLight,
  heroWorldPos: THREE.Vector3,
  sunDir: THREE.Vector3,
): void {
  const sx = Math.round(heroWorldPos.x * 2) * 0.5
  const sy = Math.round(heroWorldPos.y * 2) * 0.5
  const sz = Math.round(heroWorldPos.z * 2) * 0.5
  sunLight.target.position.set(sx, sy, sz)
  sunLight.position.set(sx + sunDir.x * 34, sy + Math.max(10, sunDir.y * 38), sz + sunDir.z * 34)
  sunLight.target.updateMatrixWorld()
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

export function createWs3dWebglPipeline(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  w: number,
  h: number,
): { readonly renderer: THREE.WebGLRenderer | null; readonly postPipeline: Ws3dPostPipeline | null } {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    renderer.setPixelRatio(typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    renderer.setSize(w, h, false)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.0
    return { renderer, postPipeline: new Ws3dPostPipeline(renderer, scene, camera, w, h) }
  } catch {
    return { renderer: null, postPipeline: null }
  }
}

export interface Ws3dInputOptions {
  readonly domElement: HTMLElement
  readonly getCamera: () => THREE.Camera
  readonly getInteractiveMeshes: () => readonly THREE.Object3D[]
  readonly getTerrainMeshes?: () => readonly THREE.Object3D[]
  readonly getHeroGroundY?: () => number
  readonly getHeroCorePos?: () => { readonly x: number; readonly y: number }
  readonly getCoordMapper?: () => Ws3dCoordMapper
  readonly getHeightfield?: () => Ws3dHeightfield | null
  readonly isInputEnabled: () => boolean
  readonly getSelectedTargetId: () => string | null
  readonly onCommand: (cmd: CombatCommand) => void
  readonly onClickPortal?: (portalId: string) => void
  readonly onClickRelay?: (relayId: string) => void
  readonly onClickNpc?: (npcId: string) => void
  readonly onGroundClickVisual?: (coreX: number, coreY: number) => void
}

const DIRECTION_KEYS = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])
const SKILL_BY_CODE: Readonly<Record<string, SkillSlotId>> = { Digit1: 'auto', Digit2: 'special', Digit3: 'agile', Digit4: 'ultimate' }

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function resolveWs3dZoneAndManifest(
  coordinator: SessionCoordinator,
  zoneId: string,
  fallbackZoneDef: WorldZoneDef,
  fallbackManifest: WorldZoneGroundManifestDef,
): { readonly zoneDef: WorldZoneDef; readonly groundManifest: WorldZoneGroundManifestDef } {
  const zoneDef = coordinator.getResolvedWorldZone(zoneId) ?? getWorldZone(zoneId) ?? (fallbackZoneDef.id === zoneId ? fallbackZoneDef : STARTER_ZONE_DEF)
  const groundManifest = getZoneGroundManifest(zoneDef.id) ?? (fallbackManifest.zoneId === zoneDef.id ? fallbackManifest : STARTER_ZONE_GROUND_MANIFEST)
  return { zoneDef, groundManifest }
}

export function collectArrivalSuppressedPortals(zoneDef: WorldZoneDef, playerX: number, playerY: number): Set<string> {
  const suppressed = new Set<string>()
  for (const portal of zoneDef.portals) {
    if (Math.hypot(playerX - portal.x, playerY - portal.y) <= Math.max(48, portal.radius + 16)) {
      suppressed.add(portal.id)
    }
  }
  return suppressed
}

export function pollAutoWalkPortalTrigger(
  zoneDef: WorldZoneDef,
  playerX: number,
  playerY: number,
  suppressedPortals: Set<string>,
  onTriggerPortal?: (portalId: string) => void,
): void {
  for (const portal of zoneDef.portals) {
    const dist = Math.hypot(playerX - portal.x, playerY - portal.y)
    if (suppressedPortals.has(portal.id)) {
      if (dist > Math.max(58, portal.radius + 24)) suppressedPortals.delete(portal.id)
      continue
    }
    if (dist <= portal.radius) {
      suppressedPortals.add(portal.id)
      onTriggerPortal?.(portal.id)
      return
    }
  }
}

function raymarchHeightfield(ray: THREE.Ray, heightfield: Ws3dHeightfield, outVec: THREE.Vector3): boolean {
  const { origin, direction } = ray
  if (direction.y >= -0.02) return false
  let prevT = 1
  let prevDiff = origin.y + direction.y * prevT - heightfield.sampleHeight(origin.x + direction.x * prevT, origin.z + direction.z * prevT)
  for (let t = 1.6; t <= 115; t += 0.6) {
    const diff = origin.y + direction.y * t - heightfield.sampleHeight(origin.x + direction.x * t, origin.z + direction.z * t)
    if (prevDiff >= 0 && diff <= 0) {
      let lo = prevT; let hi = t
      for (let b = 0; b < 6; b += 1) {
        const mid = (lo + hi) * 0.5
        if (origin.y + direction.y * mid - heightfield.sampleHeight(origin.x + direction.x * mid, origin.z + direction.z * mid) > 0) lo = mid
        else hi = mid
      }
      outVec.copy(origin).addScaledVector(direction, (lo + hi) * 0.5)
      return true
    }
    prevT = t; prevDiff = diff
  }
  return false
}

export function resolveGroundClickRay(
  raycaster: THREE.Raycaster,
  terrainMeshes: readonly THREE.Object3D[],
  heightfield: Ws3dHeightfield | null,
  heroGroundY: number,
  groundPlane: THREE.Plane,
  outVec: THREE.Vector3,
): boolean {
  if (terrainMeshes.length > 0) {
    const groundHits = raycaster.intersectObjects(terrainMeshes as THREE.Object3D[], false)
    for (const hit of groundHits) {
      if (!heightfield || Math.abs(hit.point.y - heightfield.sampleHeight(hit.point.x, hit.point.z)) <= 0.85) {
        outVec.copy(hit.point)
        return true
      }
    }
  }
  if (heightfield && raymarchHeightfield(raycaster.ray, heightfield, outVec)) return true
  groundPlane.constant = -heroGroundY
  return raycaster.ray.intersectPlane(groundPlane, outVec) !== null
}

export class Ws3dHostInputController {
  private readonly opts: Ws3dInputOptions
  private readonly raycaster = new THREE.Raycaster()
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private readonly hitVec = new THREE.Vector3()
  private readonly ndc = new THREE.Vector2()
  private readonly heldKeys = new Set<string>()
  private wasKeyboardMoving = false
  private lastSentDx = 0
  private lastSentDy = 0
  private disposed = false

  constructor(options: Ws3dInputOptions) {
    this.opts = options
    this.opts.domElement.addEventListener('pointerdown', this.handlePointerDown)
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.handleKeyDown)
      window.addEventListener('keyup', this.handleKeyUp)
      window.addEventListener('blur', this.handleBlur)
    }
  }

  public clearMovementKeys(): void {
    this.heldKeys.clear()
    if (this.wasKeyboardMoving) {
      this.wasKeyboardMoving = false
      this.lastSentDx = 0
      this.lastSentDy = 0
      this.opts.onCommand({ kind: 'stop_move' })
    }
  }

  public stepContinuousMovementGuard(): void {
    if (this.disposed || this.heldKeys.size === 0 || !this.opts.isInputEnabled()) return
    this.syncMovementVector(false)
  }

  private dispatchWalkableClick(wx: number, wz: number): void {
    const mapper = this.opts.getCoordMapper?.() ?? DEFAULT_WS3D_COORD_MAPPER
    const hf = this.opts.getHeightfield?.() ?? null
    const core = resolveWalkableClickTarget(wx, wz, mapper, hf, this.opts.getHeroCorePos?.())
    if (!core) return
    this.opts.onGroundClickVisual?.(core.x, core.y)
    this.opts.onCommand({ kind: 'move_to_point', point: { x: core.x, y: core.y } })
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (this.disposed || event.button !== 0 || !this.opts.isInputEnabled()) return
    const rect = this.opts.domElement.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return

    this.ndc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.opts.getCamera())

    const hits = this.raycaster.intersectObjects(this.opts.getInteractiveMeshes() as THREE.Object3D[], false)
    if (hits.length > 0 && hits[0]) {
      const data = hits[0].object.userData as { interactiveKind?: string; targetId?: string }
      if (this.dispatchInteractiveHit(data.interactiveKind, data.targetId, hits[0].point)) return
    }

    const terrainMeshes = this.opts.getTerrainMeshes?.() ?? []
    const hf = this.opts.getHeightfield?.() ?? null
    if (resolveGroundClickRay(this.raycaster, terrainMeshes, hf, this.opts.getHeroGroundY?.() ?? 0, this.groundPlane, this.hitVec)) {
      this.dispatchWalkableClick(this.hitVec.x, this.hitVec.z)
    }
  }

  private dispatchInteractiveHit(kind: string | undefined, targetId: string | undefined, point: THREE.Vector3): boolean {
    if (!kind || !targetId) return false
    if (kind === 'portal') { this.opts.onClickPortal?.(targetId); return true }
    if (kind === 'relay') { this.opts.onClickRelay?.(targetId); return true }
    if (kind === 'npc') { this.opts.onClickNpc?.(targetId); return true }
    if (kind === 'enemy') { this.opts.onCommand({ kind: 'select_target', actorId: targetId, engage: true }); return true }
    if (kind === 'resourceNode') {
      this.dispatchWalkableClick(point.x, point.z)
      return true
    }
    return false
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.disposed || !this.opts.isInputEnabled() || isEditableEventTarget(event.target)) return
    if (DIRECTION_KEYS.has(event.code)) {
      this.heldKeys.add(event.code)
      this.syncMovementVector()
      return
    }
    if (event.repeat) return
    const slot = SKILL_BY_CODE[event.code]
    if (slot) { this.opts.onCommand({ kind: 'cast_skill', slotId: slot }); return }
    if (event.code === 'KeyQ') { this.opts.onCommand({ kind: 'parry' }); return }
    if (event.code === 'KeyR') this.opts.onCommand({ kind: 'toggle_rest' })
  }

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!DIRECTION_KEYS.has(event.code)) return
    this.heldKeys.delete(event.code)
    if (!this.disposed && this.opts.isInputEnabled()) this.syncMovementVector()
  }

  private readonly handleBlur = (): void => {
    this.clearMovementKeys()
  }

  private syncMovementVector(forceEmit = true): void {
    let dx = 0; let dy = 0
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) dx -= 1
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) dx += 1
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) dy -= 1
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) dy += 1
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy)
      const mapper = this.opts.getCoordMapper?.() ?? DEFAULT_WS3D_COORD_MAPPER
      const hf = this.opts.getHeightfield?.() ?? null
      const guarded = resolveWalkableMoveDirection(dx / len, dy / len, mapper, hf, this.opts.getHeroCorePos?.())
      if (!guarded) {
        if (this.wasKeyboardMoving) {
          this.wasKeyboardMoving = false
          this.lastSentDx = 0
          this.lastSentDy = 0
          this.opts.onCommand({ kind: 'stop_move' })
        }
        return
      }
      if (!forceEmit && this.wasKeyboardMoving && Math.hypot(guarded.dx - this.lastSentDx, guarded.dy - this.lastSentDy) < 0.04) {
        return
      }
      this.wasKeyboardMoving = true
      this.lastSentDx = guarded.dx
      this.lastSentDy = guarded.dy
      this.opts.onCommand({ kind: 'move_direction', dx: guarded.dx, dy: guarded.dy })
      return
    }
    if (this.wasKeyboardMoving) {
      this.wasKeyboardMoving = false
      this.lastSentDx = 0
      this.lastSentDy = 0
      this.opts.onCommand({ kind: 'stop_move' })
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.opts.domElement.removeEventListener('pointerdown', this.handlePointerDown)
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.handleKeyDown)
      window.removeEventListener('keyup', this.handleKeyUp)
      window.removeEventListener('blur', this.handleBlur)
    }
  }
}
