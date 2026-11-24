// Actor 3D cel-anime attachment, distToHeroM 60FPS stepping, and headless sprite sheet fallback.

import * as THREE from 'three'
import { COMPASS_DIRECTIONS, type CompassDirection } from '@/core/foundation/spatial25d'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { createBillboardLabelCanvas } from './ws3dActorCanvas'
import { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dActorPose, Ws3dCelActorCache, Ws3dCelActorInstance } from './ws3dCelActorRenderer'
import type { Ws3dDayNightState } from './ws3dDayNight'
import { directionFromDeltaXZ } from './ws3dNpcVisualCatalog'
import type { Hd2dSpritePackManifest } from './ws3dSchema'

export interface Ws3dNpcNodeDiagnostic {
  readonly npcId: string
  readonly packId: string
  readonly phaseOffsetSec: number
  readonly container: { readonly x: number; readonly y: number }
  readonly activeAction: string
  readonly facing: CompassDirection
  readonly isCelActive: boolean
}

export interface Ws3dPlayerRendererDiagnostic {
  readonly container: { readonly x: number; readonly y: number }
  readonly bodySprite: { readonly texture: { readonly key: string } }
  readonly loadedPack: { readonly packId: string } | null
  readonly silhouetteSprite: THREE.Mesh
  readonly is3dCelActive: () => boolean
  readonly is2dCardActive: () => boolean
  readonly getHeroMixerStepCount: () => number
  readonly getHeroBakeCount: () => number
  readonly getHeroGroundY: () => number
}

export function resolveNpcDialogPose(
  isTalkingTarget: boolean,
  heroMoving: boolean,
  heroCore: { readonly x: number; readonly y: number },
  npcCore: { readonly x: number; readonly y: number },
  interactRadiusPx: number,
  heroWorld: THREE.Vector3,
  npcWorld: THREE.Vector3,
  restDir: CompassDirection,
): { readonly action: Ws3dActorPose; readonly dir: CompassDirection; readonly clearDialog: boolean } {
  if (!isTalkingTarget) return { action: 'idle', dir: restDir, clearDialog: false }
  const distPx = Math.hypot(heroCore.x - npcCore.x, heroCore.y - npcCore.y)
  if (heroMoving && distPx > Math.max(260, interactRadiusPx + 140)) {
    return { action: 'idle', dir: restDir, clearDialog: true }
  }
  return { action: 'talk', dir: directionFromDeltaXZ(heroWorld.x - npcWorld.x, heroWorld.z - npcWorld.z, restDir), clearDialog: false }
}

export interface ActorVisualBinding {
  readonly group: THREE.Group
  readonly spriteMesh: THREE.Mesh
  readonly spriteMat: THREE.MeshStandardMaterial
  readonly silhouetteMesh: THREE.Mesh
  readonly silhouetteMat: THREE.MeshBasicMaterial
  readonly shadowMesh: THREE.Mesh
  readonly hitMesh: THREE.Mesh
  requestedPackId: string
  loadedPackId: string | null
  manifest: Hd2dSpritePackManifest | null
  clonedTex: THREE.Texture | null
  celActor: Ws3dCelActorInstance | null
  celPackId: string | null
  lastSheetKey: string
  lastAction: string
  lastFrame: number
  lastLabelSig: string
  labelCanvas: HTMLCanvasElement | null
  labelTex: THREE.Texture
  labelMesh: THREE.Mesh
}

export interface ActorSharedAssets {
  readonly spriteGeo: THREE.PlaneGeometry
  readonly shadowGeo: THREE.PlaneGeometry
  readonly labelGeo: THREE.PlaneGeometry
  readonly hitGeo: THREE.BoxGeometry
  readonly shadowMat: THREE.MeshBasicMaterial
  readonly transparentMat: THREE.MeshBasicMaterial
}

const NOOP_RAYCAST = (): void => undefined

export function createActorSharedAssets(shadowTex: THREE.Texture): ActorSharedAssets {
  const shadowGeo = new THREE.PlaneGeometry(1.35, 0.85)
  shadowGeo.rotateX(-Math.PI / 2)
  return {
    spriteGeo: new THREE.PlaneGeometry(1, 1),
    shadowGeo,
    labelGeo: new THREE.PlaneGeometry(3.1, 0.88),
    hitGeo: new THREE.BoxGeometry(1.15, 2.35, 0.95),
    shadowMat: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
    transparentMat: new THREE.MeshBasicMaterial({ visible: false }),
  }
}

export function disposeActorSharedAssets(assets: ActorSharedAssets): void {
  assets.spriteGeo.dispose()
  assets.shadowGeo.dispose()
  assets.labelGeo.dispose()
  assets.hitGeo.dispose()
  assets.shadowMat.dispose()
  assets.transparentMat.dispose()
}

export function normalizePoseKey(pose: string, isResting = false): string {
  if (isResting || (WUXIA_FORBIDDEN_POSES as readonly string[]).includes(pose)) return 'rest'
  return pose || 'idle'
}

function resolveActionVisual(
  manifest: Hd2dSpritePackManifest,
  rawAction: string,
  facing: CompassDirection,
): { readonly actionKey: string; readonly dir: CompassDirection; readonly relPath: string; readonly frameCount: number; readonly fps: number } {
  const actionKey = manifest.actions[rawAction]
    ? rawAction
    : manifest.actions[manifest.defaultAction]
      ? manifest.defaultAction
      : (Object.keys(manifest.actions)[0] ?? 'idle')
  const actionDef = manifest.actions[actionKey]!
  const fallbackDir = COMPASS_DIRECTIONS.find((d) => Boolean(actionDef.directions[d])) ?? manifest.defaultDirection
  const dir = actionDef.directions[facing] ? facing : fallbackDir
  const entry = actionDef.directions[dir] ?? Object.values(actionDef.directions)[0]!
  const relPath = entry.composite ?? entry.layers?.body ?? ''
  return { actionKey, dir, relPath, frameCount: Math.max(1, actionDef.frameCount), fps: actionDef.fps }
}

export function createActorBinding(
  id: string,
  assets: ActorSharedAssets,
  interaction: { readonly kind: 'enemy' | 'npc'; readonly id: string } | null,
  labelOffsetY: number,
): ActorVisualBinding {
  const group = new THREE.Group()
  group.name = `Actor_${id}`

  const shadowMesh = new THREE.Mesh(assets.shadowGeo, assets.shadowMat)
  shadowMesh.position.y = 0.024
  shadowMesh.raycast = NOOP_RAYCAST

  const spriteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    alphaTest: 0.42,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  })
  const spriteMesh = new THREE.Mesh(assets.spriteGeo, spriteMat)
  spriteMesh.scale.set(2.5, 2.5, 1)
  spriteMesh.position.y = 1.0
  spriteMesh.raycast = NOOP_RAYCAST

  const silhouetteMat = new THREE.MeshBasicMaterial({
    color: 0x7ee6c4,
    alphaTest: 0.38,
    transparent: true,
    opacity: 0.45,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
  const silhouetteMesh = new THREE.Mesh(assets.spriteGeo, silhouetteMat)
  silhouetteMesh.scale.set(2.52, 2.52, 1)
  silhouetteMesh.position.set(0, 1.0, -0.02)
  silhouetteMesh.visible = false
  silhouetteMesh.raycast = NOOP_RAYCAST

  const hitMesh = new THREE.Mesh(assets.hitGeo, assets.transparentMat)
  hitMesh.position.y = 1.15
  if (interaction) hitMesh.userData = { interactiveKind: interaction.kind, targetId: interaction.id }
  else hitMesh.raycast = NOOP_RAYCAST

  const { canvas, texture } = createBillboardLabelCanvas(256, 72)
  const labelMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const labelMesh = new THREE.Mesh(assets.labelGeo, labelMat)
  labelMesh.position.y = labelOffsetY
  labelMesh.raycast = NOOP_RAYCAST

  group.add(shadowMesh, silhouetteMesh, spriteMesh, hitMesh, labelMesh)
  return {
    group,
    spriteMesh,
    spriteMat,
    silhouetteMesh,
    silhouetteMat,
    shadowMesh,
    hitMesh,
    requestedPackId: '',
    loadedPackId: null,
    manifest: null,
    clonedTex: null,
    celActor: null,
    celPackId: null,
    lastSheetKey: '__DEFAULT',
    lastAction: 'idle',
    lastFrame: -1,
    lastLabelSig: '',
    labelCanvas: canvas,
    labelTex: texture,
    labelMesh,
  }
}

export function disposeActorBinding(binding: ActorVisualBinding): void {
  binding.celActor?.dispose()
  binding.celActor = null
  binding.celPackId = null
  binding.group.parent?.remove(binding.group)
  binding.spriteMat.dispose()
  binding.silhouetteMat.dispose()
  binding.clonedTex?.dispose()
  binding.labelTex.dispose()
  ;(binding.labelMesh.material as THREE.Material).dispose()
}

export async function loadCelActorForBinding(
  celCache: Ws3dCelActorCache,
  binding: ActorVisualBinding,
  packId: string,
  isDisposed: () => boolean,
  phaseOffsetSec = 0,
): Promise<boolean> {
  if (binding.celActor && binding.celPackId === packId) return true
  const instance = await celCache.loadActor(packId)
  if (isDisposed() || binding.requestedPackId !== packId) {
    instance?.dispose()
    return false
  }
  if (!instance) {
    if (binding.celActor && binding.celPackId !== packId) {
      binding.celActor.dispose()
      binding.celActor = null
      binding.celPackId = null
    }
    binding.spriteMesh.visible = true
    return false
  }
  if (phaseOffsetSec > 0) instance.setPhaseOffset(phaseOffsetSec)
  binding.celActor?.dispose()
  binding.celActor = instance
  binding.celPackId = packId
  binding.group.add(instance.root)
  binding.spriteMesh.visible = false
  binding.labelMesh.position.y = Math.max(2.35, instance.heightM + 0.55)
  return true
}

export function stepBindingCelVisuals(
  binding: ActorVisualBinding,
  action: string,
  direction: CompassDirection,
  dtSec: number,
  heroPos: THREE.Vector3,
  dayNight: Ws3dDayNightState | undefined,
  options: { readonly isHero: boolean; readonly occluded: boolean; readonly hitFlashMs: number; readonly alive: boolean; readonly yawAngle?: number },
): boolean {
  const cel = binding.celActor
  if (!cel) {
    binding.spriteMat.emissive.setHex(options.hitFlashMs > 0 ? (options.isHero ? 0xffe0a3 : 0xffe4aa) : 0x000000)
    binding.spriteMat.emissiveIntensity = options.hitFlashMs > 0 ? 0.65 : 0
    binding.spriteMat.transparent = !options.alive
    binding.spriteMat.opacity = options.alive ? 1 : (options.isHero ? 0.42 : 0.35)
    return false
  }
  // Pass distance from HERO (0 for hero) so hero and nearby combat tick at steady 16 FPS 2D sprite cadence.
  const distToHeroM = options.isHero ? 0 : heroPos.distanceTo(binding.group.position)
  cel.setPose(action, direction, dtSec, distToHeroM, options.isHero)
  cel.setBillboardYaw(options.yawAngle ?? 0)
  cel.setHitFlash(options.hitFlashMs > 0 ? 0.68 : 0)
  cel.setAliveOpacity(options.alive)
  if (dayNight) cel.applyDayNight(dayNight.nightFactor, dayNight.tintColor)
  if (options.isHero) cel.setOccluded(options.occluded)
  binding.spriteMesh.visible = false
  return true
}

export function createTargetRingMesh(): THREE.Mesh {
  const ringGeo = new THREE.RingGeometry(0.55, 0.72, 24)
  ringGeo.rotateX(-Math.PI / 2)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xe6c367,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const ring = new THREE.Mesh(ringGeo, ringMat)
  ring.position.y = 0.036
  ring.visible = false
  ring.raycast = NOOP_RAYCAST
  return ring
}

export function createHeroRestRingMesh(): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; readonly geometry: THREE.RingGeometry } {
  const geometry = new THREE.RingGeometry(0.62, 0.8, 24)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshBasicMaterial({
    color: 0x7be0b4,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = 0.035
  mesh.visible = false
  mesh.raycast = NOOP_RAYCAST
  return { mesh, material, geometry }
}

export function stepActorSpriteSheet(
  assetCache: Ws3dAssetCache,
  binding: ActorVisualBinding,
  rawPose: string,
  facing: CompassDirection,
  elapsedSec: number,
  isDisposed: () => boolean,
  onSheetBound?: () => void,
): void {
  const manifest = binding.manifest
  if (!manifest) return
  const { actionKey, dir, relPath, frameCount, fps } = resolveActionVisual(manifest, rawPose, facing)
  if (!relPath) return
  const sheetKey = Ws3dAssetCache.spriteSheetKey(manifest.packId, actionKey, dir)
  const heightM = manifest.worldHeightM ?? 2.5
  const pivotY = manifest.footPivot.y ?? 0.9
  binding.spriteMesh.scale.set(heightM, heightM, 1)
  binding.spriteMesh.position.y = heightM * (pivotY - 0.5)
  binding.silhouetteMesh.scale.set(heightM * 1.02, heightM * 1.02, 1)
  binding.silhouetteMesh.position.y = binding.spriteMesh.position.y

  const baseTex = assetCache.getTexture(sheetKey)
  if (!baseTex) {
    void assetCache
      .loadTexture(sheetKey, `assets/hd2d/sprites/${manifest.packId}/${relPath}`, {
        srgb: true,
        repeat: true,
        linearFilter: manifest.filterMode === 'LINEAR',
      })
      .then(() => {
        if (!isDisposed() && binding.manifest?.packId === manifest.packId) {
          stepActorSpriteSheet(assetCache, binding, rawPose, facing, elapsedSec, isDisposed, onSheetBound)
        }
      })
    return
  }

  if (binding.lastSheetKey !== sheetKey || !binding.clonedTex) {
    binding.clonedTex?.dispose()
    const inst = baseTex.clone()
    inst.repeat.set(1 / frameCount, 1)
    inst.needsUpdate = true
    binding.clonedTex = inst
    binding.spriteMat.map = inst
    binding.spriteMat.needsUpdate = true
    if (binding.silhouetteMat.map !== inst) {
      binding.silhouetteMat.map = inst
      binding.silhouetteMat.needsUpdate = true
    }
    binding.lastSheetKey = sheetKey
    binding.lastFrame = -1
    onSheetBound?.()
  }

  const frame = Math.floor(Math.max(0, elapsedSec) * fps) % frameCount
  if (frame !== binding.lastFrame && binding.clonedTex) {
    binding.lastFrame = frame
    binding.clonedTex.offset.set(frame / frameCount, 0)
  }
  binding.lastAction = actionKey
}
