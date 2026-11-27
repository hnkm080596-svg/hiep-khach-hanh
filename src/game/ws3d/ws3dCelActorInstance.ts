// Direct 3D cel-anime actor instance: live rigged 3D meshes, shared anim packs, modular weapons, and 1.0x playback.

import * as THREE from 'three'
import { z } from 'zod'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { WUXIA_FORBIDDEN_POSES } from '@/presentation/assets/wuxiaSpritePack'
import {
  applyActorSkinSlotOverrideToRig,
  findRigHandRightSocket,
  findRigPelvisNode,
  sampleRigHandLocalOffsets,
  sampleRigPelvisLocalPos,
  sampleRigPelvisOffset,
  sampleRigSwordTipLocalOffset,
  setRigWeaponSubmeshesVisible,
  type Ws3dActorSkinSlotId,
  type Ws3dActorSkinSlotOverride,
} from './ws3dActorSkinSlots'
import {
  applyCelAnimeRigMaterials,
  WS3D_DEFAULT_OUTLINE_WIDTH,
  type Ws3dCelMaterialSet,
} from './ws3dCelShader'
import { createSpectralPhapTuongOverlay, type Ws3dSpectralPhapTuongHandle } from './ws3dSpectralPhapTuong'
import { createFullBladeFlameAura, type Ws3dModularWeaponAuraHandle } from './ws3dWeaponAura'

export const WS3D_ACTORS_SCHEMA_VERSION = '1.0.0-ws3d-actors' as const
export type Ws3dActorPose = 'idle' | 'walk' | 'run' | 'attack' | 'hurt' | 'die' | 'rest' | 'talk'
const HERO_FPS = 60; const NEAR_FPS = 30; const MID_FPS = 18; const FAR_FPS = 10
const ONE_SHOT_CLIPS = new Set(['die', 'hurt'])
const NEAR_LOD_DIST_M = 18; const MID_LOD_DIST_M = 32; const SHADOW_CAST_DIST_M = 18; const OUTLINE_LOD_DIST_M = 22

const ws3dActorPackEntrySchema = z.object({
  file: z.string().min(1), heightM: z.number().positive(), radiusM: z.number().positive(),
  triCount: z.number().int().positive(), outlineThickness: z.number().positive(),
  clips: z.array(z.string().min(1)).min(1).refine(
    (clips) => !clips.some((c) => (WUXIA_FORBIDDEN_POSES as readonly string[]).includes(c)),
    'Forbidden pose name in actor manifest clips',
  ),
})

export const ws3dActorsManifestSchema = z.object({
  schemaVersion: z.literal(WS3D_ACTORS_SCHEMA_VERSION),
  packs: z.record(z.string(), ws3dActorPackEntrySchema),
})

export type Ws3dActorPackEntry = z.infer<typeof ws3dActorPackEntrySchema>
export type Ws3dActorsManifest = z.infer<typeof ws3dActorsManifestSchema>

export const COMPASS_TO_YAW_RAD: Readonly<Record<CompassDirection, number>> = {
  south: 0, 'south-east': Math.PI * 0.25, east: Math.PI * 0.5, 'north-east': Math.PI * 0.75,
  north: Math.PI, 'north-west': -Math.PI * 0.75, west: -Math.PI * 0.5, 'south-west': -Math.PI * 0.25,
}

interface ModularWeaponSlot {
  readonly weaponId: string
  readonly root: THREE.Object3D
  readonly materialSet: Ws3dCelMaterialSet
  aura: Ws3dModularWeaponAuraHandle | null
}

function normalizeActorAction(rawAction: string): string {
  const clean = rawAction.trim().toLowerCase()
  if (!clean) return 'idle'
  return (WUXIA_FORBIDDEN_POSES as readonly string[]).includes(clean) ? 'rest' : clean
}

function isRepeatingClipKey(key: string): boolean {
  if (key.endsWith('_loop') || key.startsWith('combat_idle')) return true
  return !(
    ONE_SHOT_CLIPS.has(key) ||
    key.startsWith('attack_') ||
    key.startsWith('skill_') ||
    key.startsWith('parry_') ||
    key.startsWith('hurt_')
  )
}

function computeCadenceIntervalSec(distToHeroM: number, isHero: boolean, nearFps: number): number {
  if (isHero) return 1 / Math.max(HERO_FPS, nearFps)
  if (distToHeroM < NEAR_LOD_DIST_M) return 1 / Math.max(1, nearFps)
  return distToHeroM < MID_LOD_DIST_M ? 1 / MID_FPS : 1 / FAR_FPS
}

function resolveActionName(
  actions: ReadonlyMap<string, THREE.AnimationAction>,
  fallbackName: string,
  overrideName: string | null,
): string | null {
  if (overrideName && actions.has(overrideName)) return overrideName
  if (actions.has(fallbackName)) return fallbackName
  if (fallbackName === 'combat_idle_sword' && actions.has('combat_idle_single')) return 'combat_idle_single'
  if (fallbackName.startsWith('combat_idle') && actions.has('combat_idle_fist')) return 'combat_idle_fist'
  if (actions.has('idle')) return 'idle'
  return actions.keys().next().value ?? null
}

interface TransitionActionOptions {
  readonly immediate?: boolean
  readonly overrideName?: string | null
  readonly startOffsetSec?: number
  readonly forceRestart?: boolean
}

function computeCrossfadeSec(resolved: string, isLoopPairSwitch: boolean, startOffsetSec: number): number {
  if (isLoopPairSwitch) return 0.14
  if (startOffsetSec > 0) return 0.09
  if (resolved.endsWith('_chain')) return 0.1
  if (resolved.startsWith('hurt_') || resolved === 'hurt') return 0.05
  if (resolved.startsWith('attack') || resolved.startsWith('skill_') || resolved.startsWith('parry_')) return 0.06
  return 0.12
}

function applyInitialActionTime(
  nextAct: THREE.AnimationAction,
  prevAct: THREE.AnimationAction | null,
  isLoopPairSwitch: boolean,
  startOffsetSec: number,
): void {
  if (isLoopPairSwitch && prevAct) {
    const prevDur = prevAct.getClip().duration; const nextDur = nextAct.getClip().duration
    const phase01 = prevDur > 0.01 ? (((prevAct.time % prevDur) + prevDur) % prevDur) / prevDur : 0
    nextAct.time = phase01 * nextDur
    return
  }
  if (startOffsetSec > 0 && Number.isFinite(startOffsetSec)) {
    nextAct.time = Math.min(startOffsetSec, Math.max(0, nextAct.getClip().duration - 0.05))
  }
}

export class Ws3dCelActorInstance {
  public readonly packId: string
  public readonly root = new THREE.Group()
  public readonly heightM: number
  public readonly radiusM: number

  private readonly modelPivot = new THREE.Group()
  private readonly clonedScene: THREE.Object3D
  private readonly pelvisNode: THREE.Object3D | null
  private readonly restPelvisPos = new THREE.Vector3()
  private readonly pelvisOffset = new THREE.Vector3()
  private readonly materialSet: Ws3dCelMaterialSet
  private readonly outlineThickness: number
  private readonly mixer: THREE.AnimationMixer
  private readonly actions = new Map<string, THREE.AnimationAction>()
  private readonly slotAttachments = new Map<Ws3dActorSkinSlotId, THREE.Object3D>()
  private readonly overriddenSkinSlots = new Set<Ws3dActorSkinSlotId>()
  private readonly modularWeapons = new Map<string, ModularWeaponSlot>()
  private spectralPhapTuong: Ws3dSpectralPhapTuongHandle | null = null
  private readonly nearCadenceFps: number
  private readonly onDispose?: () => void
  private activeActionName: string | null = null; private activeAction: THREE.AnimationAction | null = null
  private lastDirection: CompassDirection | null = null; private snappedYawRad = 0
  private cadenceAccumSec = 0; private shadowCasting = false; private outlineEnabled = true
  private weaponPropVisible = true; private activeModularWeaponId: string | null = null
  private curOccluded = false; private curAlive = true; private curHitFlash = 0
  private curNightFactor = 0; private readonly curTintColor = new THREE.Color(0xffffff)
  private pendingForceRestart = false; private mixerStepCount = 0; private disposed = false

  constructor(
    packId: string, entry: Ws3dActorPackEntry, clonedScene: THREE.Object3D,
    animations: readonly THREE.AnimationClip[], nearCadenceFps = NEAR_FPS, onDispose?: () => void,
  ) {
    this.packId = packId; this.heightM = entry.heightM; this.radiusM = entry.radiusM
    this.outlineThickness = entry.outlineThickness || WS3D_DEFAULT_OUTLINE_WIDTH
    this.nearCadenceFps = nearCadenceFps > 0 ? nearCadenceFps : NEAR_FPS
    this.clonedScene = clonedScene; this.onDispose = onDispose
    this.root.name = `Ws3dActor_${packId}`; this.modelPivot.name = `Ws3dCelPivot_${packId}`
    this.modelPivot.add(clonedScene)
    // Mount rigged 3D cel-anime model directly inside the 3D scene root (zero 2D card baking).
    this.root.add(this.modelPivot)
    this.pelvisNode = findRigPelvisNode(clonedScene)
    this.materialSet = applyCelAnimeRigMaterials(clonedScene, this.outlineThickness, { include3dOutline: true, include3dXray: true })
    this.mixer = new THREE.AnimationMixer(clonedScene)
    this.registerExtraClips(animations)
    this.transitionAction(this.actions.has('combat_idle_fist') ? 'combat_idle_fist' : 'idle', { immediate: true })
    this.mixer.update(0)
    sampleRigPelvisLocalPos(this.modelPivot, this.pelvisNode, this.restPelvisPos)
    this.syncBodyShadowFlags()
  }

  public registerExtraClips(clips: readonly THREE.AnimationClip[]): number {
    if (this.disposed) return 0
    let added = 0
    for (const clip of clips) {
      const key = normalizeActorAction(clip.name)
      if (!key || this.actions.has(key)) continue
      const act = this.mixer.clipAction(clip)
      if (isRepeatingClipKey(key)) act.setLoop(THREE.LoopRepeat, Infinity)
      else { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true }
      this.actions.set(key, act)
      added += 1
    }
    return added
  }

  public attachModularWeapon(weaponId: string, weaponRoot: THREE.Object3D): boolean {
    if (this.disposed || !weaponId.trim()) return false
    const socket = findRigHandRightSocket(this.clonedScene)
    if (!socket) return false
    const prev = this.modularWeapons.get(weaponId)
    if (prev) { prev.aura?.dispose(); prev.root.parent?.remove(prev.root); prev.materialSet.dispose(); this.modularWeapons.delete(weaponId) }
    weaponRoot.name = `modular_weapon_${weaponId}`
    weaponRoot.userData.ws3dModularWeapon = true
    const materialSet = applyCelAnimeRigMaterials(weaponRoot, this.outlineThickness, { include3dOutline: true, include3dXray: true })
    socket.add(weaponRoot)
    this.modularWeapons.set(weaponId, { weaponId, root: weaponRoot, materialSet, aura: null })
    // Attach cloned spectral weapon onto existing Phap Tuong hand socket so async weapon loads stay in 1:1 sync (#712).
    this.spectralPhapTuong?.attachSpectralWeapon(weaponId, weaponRoot)
    this.syncModularWeaponStates()
    return true
  }

  public hasModularWeapon(weaponId: string): boolean { return this.modularWeapons.has(weaponId) }

  public setActiveModularWeapon(weaponId: string | null): void {
    const next = weaponId?.trim() || null
    if (this.disposed || this.activeModularWeaponId === next) return
    this.activeModularWeaponId = next
    this.syncModularWeaponStates()
  }

  public setModularWeaponAura(auraKind: string | null | undefined, auraTex: THREE.Texture | null, dtSec: number): void {
    if (this.disposed) return
    const wantFlame = auraKind === 'golden_flame_blade'
    for (const slot of this.modularWeapons.values()) {
      const enableSlot = wantFlame && slot.weaponId === this.activeModularWeaponId
      if (enableSlot && !slot.aura) slot.aura = createFullBladeFlameAura(slot.root, slot.materialSet)
      slot.aura?.setActive(enableSlot, auraTex, dtSec)
    }
    // Live-synchronized 1.48x spectral translucent golden Phap Tuong shroud overlaying Hero's body (#708 Fix #1).
    if (wantFlame && !this.spectralPhapTuong) {
      this.spectralPhapTuong = createSpectralPhapTuongOverlay(this.modelPivot, this.clonedScene)
    }
    this.spectralPhapTuong?.sync(wantFlame, this.activeModularWeaponId, auraTex, dtSec)
  }

  public isModularWeaponAuraActive(): boolean {
    if (!this.activeModularWeaponId) return false
    return this.modularWeapons.get(this.activeModularWeaponId)?.aura?.isActive() ?? false
  }

  public isSpectralPhapTuongActive(): boolean {
    return this.spectralPhapTuong?.isActive() ?? false
  }

  public setVisibilityOverride(visible: boolean): void {
    if (!this.disposed) this.root.visible = visible
  }

  public getActiveModularWeaponId(): string | null { return this.activeModularWeaponId }

  private syncModularWeaponStates(): void {
    const opacity = this.curAlive ? 1 : 0.42
    for (const slot of this.modularWeapons.values()) {
      const active = slot.weaponId === this.activeModularWeaponId
      slot.root.visible = active
      slot.materialSet.setOpacity(opacity)
      slot.materialSet.setOutlineEnabled(active && this.outlineEnabled)
      slot.materialSet.setOccluded(active && this.curOccluded)
      slot.materialSet.setHitFlash(this.curHitFlash)
      slot.materialSet.applyDayNight(this.curNightFactor, this.curTintColor)
      for (const bm of slot.materialSet.bodyMeshes) bm.castShadow = active && this.shadowCasting && bm.visible
    }
  }

  public requestActionRestart(): void {
    if (!this.disposed) this.pendingForceRestart = true
  }

  private consumeForceRestart(explicitForce: boolean): boolean {
    const out = explicitForce || this.pendingForceRestart
    this.pendingForceRestart = false
    return out
  }

  public setPose(
    action: Ws3dActorPose | string, direction: CompassDirection, dtSec: number, distToHeroM: number, isHero: boolean,
    animClipOverride?: string | null, aimYawOverrideRad?: number | null, animStartOffsetSec = 0, forceRestart = false,
  ): void {
    if (this.disposed) return
    const clampedDt = Math.max(0, Math.min(0.25, dtSec))
    const normAction = normalizeActorAction(action)
    const overrideKey = animClipOverride?.trim() ? normalizeActorAction(animClipOverride) : null
    const actionChanged = this.transitionAction(normAction, {
      immediate: false, overrideName: overrideKey, startOffsetSec: animStartOffsetSec, forceRestart: this.consumeForceRestart(forceRestart),
    })
    const targetYaw = aimYawOverrideRad !== undefined && aimYawOverrideRad !== null && Number.isFinite(aimYawOverrideRad)
      ? aimYawOverrideRad
      : (COMPASS_TO_YAW_RAD[direction] ?? 0)
    if (direction !== this.lastDirection || Math.abs(targetYaw - this.snappedYawRad) > 0.03) {
      this.lastDirection = direction; this.snappedYawRad = targetYaw; this.modelPivot.rotation.y = targetYaw
    }
    const shouldCastShadow = isHero || distToHeroM < SHADOW_CAST_DIST_M
    if (shouldCastShadow !== this.shadowCasting) { this.shadowCasting = shouldCastShadow; this.syncBodyShadowFlags() }
    const shouldOutline = isHero || distToHeroM < OUTLINE_LOD_DIST_M
    if (shouldOutline !== this.outlineEnabled) {
      this.outlineEnabled = shouldOutline; this.materialSet.setOutlineEnabled(shouldOutline); this.syncModularWeaponStates()
    }
    const stepInterval = computeCadenceIntervalSec(distToHeroM, isHero, this.nearCadenceFps)
    this.cadenceAccumSec += clampedDt
    if (actionChanged || this.cadenceAccumSec >= stepInterval - 1e-6) {
      const stepDt = actionChanged ? 0 : (this.cadenceAccumSec > 0 ? this.cadenceAccumSec : clampedDt)
      this.cadenceAccumSec = 0; this.mixer.update(stepDt); this.refreshPelvisOffset(); this.mixerStepCount += 1
    }
  }

  private syncBodyShadowFlags(): void {
    for (const bm of this.materialSet.bodyMeshes) bm.castShadow = this.shadowCasting && bm.visible
    this.syncModularWeaponStates()
  }

  private refreshPelvisOffset(): void {
    sampleRigPelvisOffset(this.root, this.modelPivot, this.pelvisNode, this.restPelvisPos, this.pelvisOffset)
  }

  public setPhaseOffset(offsetSec: number): void {
    if (this.disposed || !Number.isFinite(offsetSec) || offsetSec <= 0) return
    this.mixer.update(offsetSec); this.refreshPelvisOffset()
  }

  public attachGearMesh(boneName: string, obj: THREE.Object3D): boolean {
    if (this.disposed) return false
    const needle = boneName.trim().toLowerCase()
    let targetBone: THREE.Object3D | null = null
    this.clonedScene.traverse((node) => { if (!targetBone && node.name.toLowerCase().includes(needle)) targetBone = node })
    if (!targetBone) return false
    ;(targetBone as THREE.Object3D).add(obj)
    return true
  }

  public setMaterialTint(color: THREE.ColorRepresentation): void { if (!this.disposed) this.materialSet.setMaterialTint(color) }
  public setMaterialTexture(pattern: string | RegExp, texture: THREE.Texture): number {
    return this.disposed ? 0 : this.materialSet.setMaterialTexture(pattern, texture)
  }
  public applySkinSlotOverride(slotId: Ws3dActorSkinSlotId, override: Ws3dActorSkinSlotOverride): boolean {
    if (this.disposed) return false
    const changed = applyActorSkinSlotOverrideToRig(this.clonedScene, this.materialSet.celMaterials, this.slotAttachments, slotId, override)
    if (changed) this.overriddenSkinSlots.add(slotId)
    return changed
  }
  public clearSkinSlotAttachment(slotId: Ws3dActorSkinSlotId): boolean {
    if (this.disposed) return false
    const prev = this.slotAttachments.get(slotId)
    if (!prev) return false
    prev.parent?.remove(prev); this.slotAttachments.delete(slotId)
    return true
  }

  public setOccluded(occluded: boolean): void {
    if (this.disposed) return
    this.curOccluded = occluded; this.materialSet.setOccluded(occluded); this.syncModularWeaponStates()
  }
  public setHitFlash(intensity01: number): void {
    if (this.disposed) return
    this.curHitFlash = intensity01; this.materialSet.setHitFlash(intensity01)
    for (const s of this.modularWeapons.values()) s.materialSet.setHitFlash(intensity01)
  }
  public setAliveOpacity(alive: boolean): void {
    if (this.disposed) return
    this.curAlive = alive; this.materialSet.setOpacity(alive ? 1 : 0.42); this.syncModularWeaponStates()
  }
  public setWeaponPropVisible(visible: boolean): void {
    if (this.disposed || this.weaponPropVisible === visible) return
    this.weaponPropVisible = visible
    setRigWeaponSubmeshesVisible(this.clonedScene, visible)
    this.materialSet.syncVisibilityStates()
    this.syncBodyShadowFlags()
  }
  public applyDayNight(nightFactor: number, tintColor: THREE.Color): void {
    if (this.disposed) return
    this.curNightFactor = nightFactor; this.curTintColor.copy(tintColor)
    this.materialSet.applyDayNight(nightFactor, tintColor)
    for (const s of this.modularWeapons.values()) s.materialSet.applyDayNight(nightFactor, tintColor)
  }

  public getActiveAction(): string { return this.activeActionName ?? 'idle' }
  public getActiveActionTime(): number { return this.activeAction?.time ?? 0 }
  public sampleHandLocalOffsets(outLeft: THREE.Vector3, outRight: THREE.Vector3): boolean {
    return this.disposed ? false : sampleRigHandLocalOffsets(this.root, outLeft, outRight)
  }
  public sampleSwordTipLocalOffset(outTip: THREE.Vector3): boolean {
    return this.disposed ? false : sampleRigSwordTipLocalOffset(this.root, outTip)
  }
  public getLivePelvisOffset(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.pelvisOffset) }
  public getJumpLiftM(): number { return this.pelvisOffset.y > 0.08 ? this.pelvisOffset.y : 0 }
  public isWeaponPropVisible(): boolean { return this.weaponPropVisible }
  public isCastingShadow(): boolean { return this.shadowCasting }
  public isOutlineActive(): boolean { return this.outlineEnabled }
  public getMixerStepCount(): number { return this.mixerStepCount }
  public is3dCelActive(): boolean { return !this.disposed }
  public getSnappedYawRad(): number { return this.snappedYawRad }
  public getActiveSkinSlotOverrides(): readonly Ws3dActorSkinSlotId[] { return [...this.overriddenSkinSlots] }

  private transitionAction(fallbackName: string, options: TransitionActionOptions = {}): boolean {
    const { immediate = false, overrideName = null, startOffsetSec = 0, forceRestart = false } = options
    const resolved = resolveActionName(this.actions, fallbackName, overrideName)
    if (!resolved || (resolved === this.activeActionName && !forceRestart)) return false
    const nextAct = this.actions.get(resolved)
    if (!nextAct) return false
    const prevAct = this.activeAction
    const isSameActionRestart = prevAct === nextAct
    const isLoopPairSwitch = Boolean(!isSameActionRestart && prevAct && this.activeActionName?.endsWith('_loop') && resolved.endsWith('_loop'))
    // Strict 1.0x natural 24 FPS playback; preserve phase across _loop stand<->move swaps and seek chained offsets (#640/#662).
    if (isSameActionRestart) nextAct.stop()
    nextAct.reset().setEffectiveTimeScale(1).setEffectiveWeight(1)
    applyInitialActionTime(nextAct, prevAct, isLoopPairSwitch, startOffsetSec)
    nextAct.play()
    if (prevAct && !isSameActionRestart) {
      if (!immediate) prevAct.crossFadeTo(nextAct, computeCrossfadeSec(resolved, isLoopPairSwitch, startOffsetSec), false)
      else prevAct.stop()
    }
    this.activeActionName = resolved; this.activeAction = nextAct
    return true
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.onDispose?.(); this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.clonedScene); this.actions.clear()
    for (const att of this.slotAttachments.values()) att.parent?.remove(att)
    this.slotAttachments.clear(); this.overriddenSkinSlots.clear()
    this.spectralPhapTuong?.dispose(); this.spectralPhapTuong = null
    for (const s of this.modularWeapons.values()) { s.aura?.dispose(); s.root.parent?.remove(s.root); s.materialSet.dispose() }
    this.modularWeapons.clear(); this.materialSet.dispose(); this.root.parent?.remove(this.root)
  }
}
