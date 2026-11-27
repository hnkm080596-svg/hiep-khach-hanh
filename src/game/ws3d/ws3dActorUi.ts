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
  readonly npcId: string; readonly packId: string; readonly phaseOffsetSec: number
  readonly container: { readonly x: number; readonly y: number }
  readonly activeAction: string; readonly facing: CompassDirection; readonly isCelActive: boolean
}

export interface Ws3dPlayerRendererDiagnostic {
  readonly container: { readonly x: number; readonly y: number }
  readonly bodySprite: { readonly texture: { readonly key: string } }
  readonly loadedPack: { readonly packId: string } | null
  readonly silhouetteSprite: THREE.Mesh
  readonly is3dCelActive: () => boolean; readonly getHeroMixerStepCount: () => number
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

export function createActorSharedAssets(shadowTex: THREE.Texture): ActorSharedAssets {
  const shadowGeo = new THREE.PlaneGeometry(1.35, 0.85)
  shadowGeo.rotateX(-Math.PI / 2)
  return {
    spriteGeo: new THREE.PlaneGeometry(1, 1), shadowGeo,
    labelGeo: new THREE.PlaneGeometry(3.1, 0.88), hitGeo: new THREE.BoxGeometry(1.15, 2.35, 0.95),
    shadowMat: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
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
  spriteMesh.visible = false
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
  const labelMat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
  const labelMesh = new THREE.Mesh(assets.labelGeo, labelMat)
  labelMesh.position.y = labelOffsetY
  labelMesh.renderOrder = 30
  labelMesh.raycast = NOOP_RAYCAST

  group.add(shadowMesh, silhouetteMesh, spriteMesh, hitMesh, labelMesh)
  return {
    group, spriteMesh, spriteMat, silhouetteMesh, silhouetteMat, shadowMesh, hitMesh,
    requestedPackId: '', loadedPackId: null, manifest: null, clonedTex: null, celActor: null, celPackId: null,
    lastSheetKey: '__DEFAULT', lastAction: 'idle', lastFrame: -1, lastLabelSig: '',
    labelCanvas: canvas, labelTex: texture, labelMesh, baseLabelY: labelOffsetY,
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
  if (binding.desiredWeaponVisible !== undefined) instance.setWeaponPropVisible(binding.desiredWeaponVisible)
  if (binding.desiredModularWeaponId !== undefined) instance.setActiveModularWeapon(binding.desiredModularWeaponId)
  binding.celActor?.dispose()
  binding.celActor = instance
  binding.celPackId = packId
  binding.group.add(instance.root)
  binding.spriteMesh.visible = false
  binding.baseLabelY = Math.max(2.35, instance.heightM + 0.55)
  binding.labelMesh.position.set(0, binding.baseLabelY, 0)
  return true
}

export async function hydrateHeroSharedWeaponAndAnims(
  celCache: Ws3dCelActorCache,
  binding: ActorVisualBinding,
  animPackPath: string,
  weaponId: string,
  weaponPath: string,
  isDisposed: () => boolean,
  onWeaponLoaded?: (weaponObj: THREE.Object3D) => void,
): Promise<void> {
  const cel = binding.celActor
  if (!cel || isDisposed()) return
  const [clips, weaponObj] = await Promise.all([
    celCache.loadAnimPackClips(animPackPath),
    cel.hasModularWeapon(weaponId) ? Promise.resolve(null) : celCache.loadWeaponInstance(weaponId, weaponPath),
  ])
  if (isDisposed() || binding.celActor !== cel) {
    if (weaponObj) weaponObj.parent?.remove(weaponObj)
    return
  }
  if (clips?.length) cel.registerExtraClips(clips)
  if (weaponObj) {
    onWeaponLoaded?.(weaponObj)
    cel.attachModularWeapon(weaponId, weaponObj)
  }
}

export async function hydrateHeroExtraAnimPack(
  celCache: Ws3dCelActorCache,
  binding: ActorVisualBinding,
  animPackPath: string,
  isDisposed: () => boolean,
): Promise<void> {
  const cel = binding.celActor
  if (!cel || isDisposed()) return
  const clips = await celCache.loadAnimPackClips(animPackPath)
  if (isDisposed() || binding.celActor !== cel) return
  if (clips?.length) cel.registerExtraClips(clips)
}

export async function hydrateEnemyHurtAnimPack(
  celCache: Ws3dCelActorCache,
  binding: ActorVisualBinding,
  packId: string,
  isDisposed: () => boolean,
): Promise<void> {
  const cel = binding.celActor
  if (!cel || isDisposed()) return
  const animPackPath =
    packId === 'mob_moc_nhan_za001'
      ? 'assets/ws3d/actors/anims/enemy_anim_moc_nhan_hurt.glb'
      : 'assets/ws3d/actors/anims/enemy_anim_colong_hurt.glb'
  const clips = await celCache.loadAnimPackClips(animPackPath)
  if (isDisposed() || binding.celActor !== cel || binding.celPackId !== packId) return
  if (clips?.length) cel.registerExtraClips(clips)
}

export function resolveHeroEquipmentVisuals(
  poseKey: string,
  equippedWeaponType: string | undefined,
  staffWeaponId: string,
  saberWeaponId = 'wp3001a_saber',
  swordWeaponId = 'wp2001a_sword',
  stanceVisualMode?: string,
): { readonly heroCelPose: string; readonly weaponVisible: boolean; readonly activeModularWeaponId: string | null } {
  if (stanceVisualMode === 'floating_back_swords') {
    return { heroCelPose: poseKey === 'idle' ? 'combat_idle_kiem_chi' : poseKey, weaponVisible: false, activeModularWeaponId: null }
  }
  const wType = equippedWeaponType ?? 'fist'
  const modularByType: Readonly<Record<string, { readonly id: string; readonly idle: string }>> = {
    spear_staff: { id: staffWeaponId, idle: 'combat_idle_staff' },
    saber: { id: saberWeaponId, idle: 'combat_idle_saber' },
    sword: { id: swordWeaponId, idle: 'combat_idle_sword' },
  }
  const mod = modularByType[wType]
  const weaponVisible = wType !== 'fist' && !mod
  const activeModularWeaponId = mod ? mod.id : null
  const idleClip = mod ? mod.idle : weaponVisible ? 'combat_idle_single' : 'combat_idle_fist'
  return { heroCelPose: poseKey === 'idle' ? idleClip : poseKey, weaponVisible, activeModularWeaponId }
}

const TMP_LIVE_PELVIS_OFFSET = new THREE.Vector3()

function applyFallbackSpriteVisuals(
  binding: ActorVisualBinding, visible: boolean, isHero: boolean, hitFlashMs: number, alive: boolean,
): void {
  // Prevent solid opaque cream square before fallback sprite map loads (TL-VFX-BUG-03).
  const hasMap = Boolean(binding.spriteMat.map)
  binding.spriteMesh.visible = visible && hasMap
  binding.shadowMesh.visible = visible
  binding.labelMesh.visible = visible
  const flash = hasMap && hitFlashMs > 0
  binding.spriteMat.emissive.setHex(flash ? (isHero ? 0xffe0a3 : 0xffe4aa) : 0x000000)
  binding.spriteMat.emissiveIntensity = flash ? 0.65 : 0
  binding.spriteMat.transparent = !alive
  binding.spriteMat.opacity = alive ? 1 : (isHero ? 0.42 : 0.35)
}

export function stepBindingCelVisuals(
  binding: ActorVisualBinding, action: string, direction: CompassDirection, dtSec: number,
  heroPos: THREE.Vector3, dayNight: Ws3dDayNightState | undefined,
  options: {
    readonly isHero: boolean; readonly occluded: boolean; readonly hitFlashMs: number; readonly alive: boolean
    readonly yawAngle?: number; readonly animClipOverride?: string; readonly animStartOffsetSec?: number
    readonly forceRestartAnim?: boolean
    readonly weaponVisible?: boolean; readonly activeModularWeaponId?: string | null; readonly aimYawOverrideRad?: number | null
    readonly weaponAuraKind?: string | null; readonly weaponAuraTex?: THREE.Texture | null; readonly visibilityOverride?: boolean
  },
): boolean {
  const visible = options.visibilityOverride ?? true
  const cel = binding.celActor
  if (!cel) {
    applyFallbackSpriteVisuals(binding, visible, options.isHero, options.hitFlashMs, options.alive)
    return false
  }
  const distToHeroM = options.isHero ? 0 : heroPos.distanceTo(binding.group.position)
  if (options.weaponVisible !== undefined) { binding.desiredWeaponVisible = options.weaponVisible; cel.setWeaponPropVisible(options.weaponVisible) }
  if (options.activeModularWeaponId !== undefined) { binding.desiredModularWeaponId = options.activeModularWeaponId; cel.setActiveModularWeapon(options.activeModularWeaponId) }
  cel.setPose(
    action, direction, dtSec, distToHeroM, options.isHero,
    options.animClipOverride, options.aimYawOverrideRad, options.animStartOffsetSec ?? 0, options.forceRestartAnim ?? false,
  )
  // Keep contact shadow & floating nameplate tracking Hero/Actor live 3D pelvis (jumps & lunges, #653).
  cel.getLivePelvisOffset(TMP_LIVE_PELVIS_OFFSET)
  const liftY = TMP_LIVE_PELVIS_OFFSET.y > 0.08 ? TMP_LIVE_PELVIS_OFFSET.y : 0
  const shadowScale = Math.max(0.45, 1 - liftY * 0.22)
  binding.shadowMesh.position.set(TMP_LIVE_PELVIS_OFFSET.x, 0.024, TMP_LIVE_PELVIS_OFFSET.z)
  binding.shadowMesh.scale.set(shadowScale, shadowScale, 1)
  binding.labelMesh.position.set(TMP_LIVE_PELVIS_OFFSET.x, binding.baseLabelY + liftY, TMP_LIVE_PELVIS_OFFSET.z)
  const hitFlashIntensity = options.hitFlashMs > 0 ? (cel.getActiveAction().startsWith('hurt_') ? 0.2 : 0.32) : 0
  cel.setHitFlash(hitFlashIntensity)
  cel.setAliveOpacity(options.alive)
  cel.setVisibilityOverride(visible)
  cel.setModularWeaponAura(options.weaponAuraKind, options.weaponAuraTex ?? null, dtSec)
  binding.shadowMesh.visible = visible
  binding.labelMesh.visible = visible
  if (dayNight) cel.applyDayNight(dayNight.nightFactor, dayNight.tintColor)
  if (options.isHero) cel.setOccluded(visible && options.occluded)
  binding.spriteMesh.visible = false
  return true
}

function createGroundRing(
  innerR: number, outerR: number, color: number, opacity: number, posY: number,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; readonly geometry: THREE.RingGeometry } {
  const geometry = new THREE.RingGeometry(innerR, outerR, 24)
  geometry.rotateX(-Math.PI / 2)
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = posY; mesh.visible = false; mesh.raycast = NOOP_RAYCAST
  return { mesh, material, geometry }
}

export function createTargetRingMesh(): THREE.Mesh { return createGroundRing(0.55, 0.72, 0xe6c367, 0.78, 0.036).mesh }

export function createHeroRestRingMesh(): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; readonly geometry: THREE.RingGeometry } {
  return createGroundRing(0.62, 0.8, 0x7be0b4, 0.28, 0.035)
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
