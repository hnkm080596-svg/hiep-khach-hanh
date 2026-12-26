// Actor Rig2D/sprite bindings, Item 5B contact shadows, nameplate HUD, and headless sprite sheet fallback.

import * as THREE from 'three'
import { COMPASS_DIRECTIONS, type CompassDirection } from '@/core/foundation/spatial25d'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import { createBillboardLabelCanvas } from './ws3dActorCanvas'
import { Ws3dAssetCache } from './ws3dAssets'
import {
  resolveHeroVisualState,
  type HeroEquipmentVisualOptions,
} from './ws3dHeroLocomotion'
import { directionFromDeltaXZ } from './ws3dNpcVisualCatalog'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Hd2dSpritePackManifest } from './ws3dSchema'

export interface Ws3dNpcNodeDiagnostic {
  readonly npcId: string; readonly packId: string; readonly phaseOffsetSec: number
  readonly container: { readonly x: number; readonly y: number }
  readonly activeAction: string; readonly facing: CompassDirection; readonly isCelActive: boolean
}

export interface Ws3dPlayerRendererDiagnostic {
  readonly container: { readonly x: number; readonly y: number }
  readonly bodySprite: { readonly texture: { readonly key: string } }
  readonly loadedPack: { readonly packId: string } | null
  readonly silhouetteSprite: THREE.Mesh
  readonly is3dCelActive: () => boolean; readonly is3dXrayActive?: () => boolean; readonly getHeroMixerStepCount: () => number
  readonly getHeroGroundY: () => number; readonly getHeroActiveAction: () => string; readonly isHeroWeaponVisible: () => boolean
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
): { readonly action: 'idle' | 'talk'; readonly dir: CompassDirection; readonly clearDialog: boolean } {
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
  spriteMat: THREE.MeshStandardMaterial
  readonly opaqueSpriteMat: THREE.MeshStandardMaterial
  readonly fadeSpriteMat: THREE.MeshStandardMaterial
  readonly silhouetteMesh: THREE.Mesh
  readonly silhouetteMat: THREE.MeshBasicMaterial
  readonly shadowMesh: THREE.Mesh
  readonly hitMesh: THREE.Mesh
  requestedPackId: string
  loadedPackId: string | null
  manifest: Hd2dSpritePackManifest | null
  clonedTex: THREE.Texture | null
  lastEnemyHurtSeq?: number
  desiredWeaponVisible?: boolean
  desiredModularWeaponId?: string | null
  lastSheetKey: string
  lastAction: string
  lastFrame: number
  lastLabelSig: string
  labelCanvas: HTMLCanvasElement | null
  labelTex: THREE.Texture
  labelMesh: THREE.Mesh
  baseLabelY: number
}

export interface ActorSharedAssets {
  readonly spriteGeo: THREE.PlaneGeometry; readonly shadowGeo: THREE.PlaneGeometry; readonly labelGeo: THREE.PlaneGeometry
  readonly hitGeo: THREE.BoxGeometry; readonly shadowMat: THREE.MeshBasicMaterial; readonly transparentMat: THREE.MeshBasicMaterial
}

const NOOP_RAYCAST = (): void => undefined

export const ACTOR_CONTACT_SHADOW_Y = 0.018
const ACTOR_CONTACT_SHADOW_OPACITY_DIRECTIONAL = 0.56
const ACTOR_CONTACT_SHADOW_OPACITY_FALLBACK = 0.84

export function resolveContactShadowOpacity(
  directionalShadowsActive: boolean,
  overcastOrRain: boolean,
): number {
  return directionalShadowsActive && !overcastOrRain
    ? ACTOR_CONTACT_SHADOW_OPACITY_DIRECTIONAL
    : ACTOR_CONTACT_SHADOW_OPACITY_FALLBACK
}

export function applyContactShadowMode(
  assets: ActorSharedAssets,
  directionalShadowsActive: boolean,
  overcastOrRain: boolean,
): void {
  assets.shadowMat.opacity = resolveContactShadowOpacity(directionalShadowsActive, overcastOrRain)
}

export function createActorSharedAssets(shadowTex: THREE.Texture): ActorSharedAssets {
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.58)
  shadowGeo.rotateX(-Math.PI / 2)
  return {
    spriteGeo: new THREE.PlaneGeometry(1, 1),
    shadowGeo,
    labelGeo: new THREE.PlaneGeometry(3.1, 0.88),
    hitGeo: new THREE.BoxGeometry(1.15, 2.35, 0.95),
    shadowMat: new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: ACTOR_CONTACT_SHADOW_OPACITY_DIRECTIONAL,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
    transparentMat: new THREE.MeshBasicMaterial({ visible: false }),
  }
}

export function disposeActorSharedAssets(assets: ActorSharedAssets): void {
  assets.spriteGeo.dispose(); assets.shadowGeo.dispose(); assets.labelGeo.dispose()
  assets.hitGeo.dispose(); assets.shadowMat.dispose(); assets.transparentMat.dispose()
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
  shadowMesh.position.y = ACTOR_CONTACT_SHADOW_Y
  shadowMesh.renderOrder = 1
  shadowMesh.userData.ws3dHideInReflection = true
  shadowMesh.raycast = NOOP_RAYCAST

  const opaqueSpriteMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    alphaTest: 0.42,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  })
  const fadeSpriteMat = new THREE.MeshStandardMaterial({
    map: getShared1x1WhiteTexture(),
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.01,
    opacity: 0.42,
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  })
  const spriteMat = opaqueSpriteMat
  const spriteMesh = new THREE.Mesh(assets.spriteGeo, spriteMat)
  spriteMesh.scale.set(2.5, 2.5, 1)
  spriteMesh.position.y = 1.0
  spriteMesh.visible = false
  spriteMesh.raycast = NOOP_RAYCAST

  const silhouetteMat = new THREE.MeshBasicMaterial({
    map: getShared1x1WhiteTexture(),
    color: 0x7ee6c4,
    alphaTest: 0.38,
    transparent: true,
    opacity: 0.45,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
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
  const labelMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true })
  const labelMesh = new THREE.Mesh(assets.labelGeo, labelMat)
  labelMesh.position.y = labelOffsetY
  labelMesh.renderOrder = 30
  labelMesh.userData.ws3dHideInReflection = true
  labelMesh.raycast = NOOP_RAYCAST

  group.add(shadowMesh, silhouetteMesh, spriteMesh, hitMesh, labelMesh)
  return {
    group, spriteMesh, spriteMat, opaqueSpriteMat, fadeSpriteMat, silhouetteMesh, silhouetteMat, shadowMesh, hitMesh,
    requestedPackId: '', loadedPackId: null, manifest: null, clonedTex: null,
    lastSheetKey: '__DEFAULT', lastAction: 'idle', lastFrame: -1, lastLabelSig: '',
    labelCanvas: canvas, labelTex: texture, labelMesh, baseLabelY: labelOffsetY,
  }
}

export function disposeActorBinding(binding: ActorVisualBinding): void {
  binding.group.parent?.remove(binding.group)
  binding.opaqueSpriteMat.dispose()
  binding.fadeSpriteMat.dispose()
  binding.silhouetteMat.dispose()
  binding.clonedTex?.dispose()
  binding.labelTex.dispose()
  ;(binding.labelMesh.material as THREE.Material).dispose()
}

export function resolveHeroEquipmentVisuals(
  poseKey: string,
  equippedWeaponType: string | undefined,
  staffWeaponId: string,
  saberWeaponId = 'wp3001a_saber',
  swordWeaponId = 'wp2001a_sword',
  stanceVisualMode?: string,
  options?: HeroEquipmentVisualOptions,
): { readonly heroCelPose: string; readonly weaponVisible: boolean; readonly activeModularWeaponId: string | null } {
  const res = resolveHeroVisualState(
    poseKey, equippedWeaponType, staffWeaponId, saberWeaponId, swordWeaponId, stanceVisualMode, options,
  )
  return {
    heroCelPose: res.heroCelPose,
    weaponVisible: res.weaponVisible,
    activeModularWeaponId: res.activeModularWeaponId,
  }
}

export function applyFallbackSpriteVisuals(
  binding: ActorVisualBinding, visible: boolean, isHero: boolean, hitFlashMs: number, alive: boolean,
): void {
  // Prevent solid opaque cream square before fallback sprite map loads (TL-VFX-BUG-03).
  const prevMap = binding.spriteMat.map
  const hasMap = Boolean(prevMap)
  const spriteOpacity = isHero ? 1 : (alive ? 1 : 0.42)
  const nextMat = spriteOpacity < 1 ? binding.fadeSpriteMat : binding.opaqueSpriteMat
  if (binding.spriteMat !== nextMat) {
    binding.spriteMat = nextMat
    binding.spriteMesh.material = nextMat
    if (prevMap && nextMat.map !== prevMap) swapWs3dMaterialMap(nextMat, prevMap)
  }
  binding.spriteMesh.visible = visible && hasMap
  binding.shadowMesh.visible = visible
  if (!isHero) binding.labelMesh.visible = visible
  const flash = hasMap && hitFlashMs > 0
  binding.spriteMat.emissive.setHex(flash ? (isHero ? 0xffe0a3 : 0xffe4aa) : 0x000000)
  binding.spriteMat.emissiveIntensity = flash ? 0.65 : 0
  binding.spriteMat.opacity = spriteOpacity
}

function createGroundRing(
  innerR: number, outerR: number, color: number, opacity: number, posY: number,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; readonly geometry: THREE.RingGeometry } {
  const geometry = new THREE.RingGeometry(innerR, outerR, 24)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = posY; mesh.visible = false; mesh.raycast = NOOP_RAYCAST
  return { mesh, material, geometry }
}

export function createTargetRingMesh(): THREE.Mesh { return createGroundRing(0.55, 0.72, 0xe6c367, 0.78, 0.036).mesh }

export function createHeroRestRingMesh(): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; readonly geometry: THREE.RingGeometry } {
  return createGroundRing(0.62, 0.8, 0xcfb57a, 0.42, 0.035)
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
    const spriteBaseDir = assetCache.resolveSpritePackBaseDir(manifest.packId, manifest.filterMode)
    void assetCache
      .loadTexture(sheetKey, `${spriteBaseDir}/${manifest.packId}/${relPath}`, {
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
    swapWs3dMaterialMap(binding.opaqueSpriteMat, inst)
    swapWs3dMaterialMap(binding.fadeSpriteMat, inst)
    swapWs3dMaterialMap(binding.silhouetteMat, inst)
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
