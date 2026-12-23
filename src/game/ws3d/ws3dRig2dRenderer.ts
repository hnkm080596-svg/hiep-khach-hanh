// Full-game Pure-2D Rig2D renderer: 8-dir compositing, shadows (5B/5D), Jade X-Ray, sockets, and spectral shroud.

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { ACTOR_CONTACT_SHADOW_Y, type ActorVisualBinding } from './ws3dActorUi'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { ModularHairId, ModularOutfitId } from './ws3dModularWardrobe'
import type { HeroDissolveFrameState } from './ws3dPlayerDissolve'
import { getBoundHeroDissolveController } from './ws3dPlayerDissolve'
import {
  readRig2dFrame3d, readRig2dFrameDir, readRig2dFrameDirBlended,
  type Rig2dLoadedActorBundle, type Rig2dLoadedWeaponBundle, type Ws3dRig2dAssetStore,
} from './ws3dRig2dLoader'
import {
  computeRig2dDisplayCenterY, computeRig2dTexelM, createNearestTarget, createRig2dJadeXrayMaterial,
  createRig2dLitQuadMaterial, createRig2dOutlineMaterial, createSkyTiltedCardGeo,
  RIG2D_RES_PX, RIG2D_SPAN_M, RIG2D_WORLD_ELEV_RAD, RIG2D_XRAY_OPACITY, RIG2D_XRAY_RENDER_ORDER,
  Rig2dDrawBatch, type Rig2dLitQuadMaterialHandle,
  resolveActorWorldYawRad, selectRig2dSteppedFrameIndex, snapDir8Index, snapRig2dAnchorToTexelGrid,
} from './ws3dRig2dMath'
import { createRig2dPlaybackState, rotateLocalOffsetByYaw, stepRig2dPlayback, type Rig2dPlaybackState } from './ws3dRig2dPlayback'
import {
  buildWardrobeSignature, computeWeaponBladeAnchor2d, populateRig2dDrawBatch, resolveRig2dSlotRenderList, type Rig2dResolvedDrawSlot,
} from './ws3dRig2dWardrobe'

const MAX_SCRATCH = 32

export interface Rig2dActorStepInput {
  readonly id: string; readonly packId: string; readonly binding: ActorVisualBinding; readonly pose: string
  readonly facing: CompassDirection; readonly aimAngleRad?: number | null; readonly camYawRad: number
  readonly dtSec: number; readonly visible: boolean; readonly occluded?: boolean; readonly isHero?: boolean; readonly alive?: boolean
  readonly opacity?: number; readonly hitFlashRemainingMs?: number; readonly activeAnimClip?: string
  readonly activeAnimSeq?: number; readonly activeAnimStartOffsetSec?: number; readonly animTimeScale?: number
  readonly attackSpeed?: number; readonly hurtAnimSeq?: number; readonly comboEntryMode?: 'chained' | 'from_stance'
  readonly hairId?: ModularHairId | null; readonly outfitId?: ModularOutfitId | null
  readonly rightWeaponId?: string | null; readonly leftWeaponId?: string | null
  readonly dissolve?: HeroDissolveFrameState | null; readonly npcPhaseSeedId?: string | null; readonly inCombat?: boolean
  readonly blendFromClip?: string | null; readonly blendFromTimeSec?: number; readonly blendT?: number
}

export interface Rig2dSlotDiagnostic {
  readonly visible: boolean; readonly packId: string; readonly clipName: string
  readonly dirIdx: number; readonly frameIdx: number
  readonly quadWorldX: number; readonly quadWorldY: number; readonly quadWorldZ: number; readonly opacity: number
}

interface Rig2dSlot {
  readonly id: string; readonly isHero: boolean; readonly group: THREE.Group; quadGeo: THREE.PlaneGeometry
  readonly quadMat: THREE.MeshBasicMaterial; readonly litHandle: Rig2dLitQuadMaterialHandle
  readonly fadeLitHandle: Rig2dLitQuadMaterialHandle
  readonly depthMat: THREE.MeshDepthMaterial; readonly quadMesh: THREE.Mesh
  readonly xrayMat: THREE.ShaderMaterial | null; readonly xrayMesh: THREE.Mesh | null
  bakedTarget: THREE.WebGLRenderTarget; readonly playback: Rig2dPlaybackState
  packId: string; resPx: number; spanM: number; camCenterY: number
  lastRenderSig: string; lastClipName: string; lastDirIdx: number; lastFrameIdx: number
  lastOpacity: number; lastCamCenterY: number
  readonly pelvisOffsetWorld: THREE.Vector3; readonly handLWorld: THREE.Vector3
  readonly handRWorld: THREE.Vector3; readonly weaponRTipWorld: THREE.Vector3
  readonly bladeGuardWorld: THREE.Vector3; readonly bladeTipWorld: THREE.Vector3
  readonly localBladeGuard2d: { x: number; y: number }; readonly localBladeTip2d: { x: number; y: number }
  hasWeaponBladeSpan: boolean
}

function slotIsHeroRes(resPx: number): boolean { return resPx === RIG2D_RES_PX }
const SPECTRAL_COPY_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const SPECTRAL_COPY_FRAG = /* glsl */ `uniform sampler2D uRawMap; varying vec2 vUv; void main() { vec4 c = texture2D(uRawMap, vUv); if (c.a <= 0.1) discard; gl_FragColor = vec4(c.rgb, 1.0); }`

export class Ws3dRig2dPool {
  private renderer: THREE.WebGLRenderer | null = null
  private poolResPx = RIG2D_RES_PX
  private readonly slots = new Map<string, Rig2dSlot>()
  private rawTarget = createNearestTarget(true, RIG2D_RES_PX)
  private readonly rawTargetsByRes = new Map<number, THREE.WebGLRenderTarget>([[RIG2D_RES_PX, this.rawTarget]])
  private readonly rawOwnerSigByRes = new Map<number, string>()
  private readonly rawScene = new THREE.Scene()
  private readonly outlineScene = new THREE.Scene()
  private readonly offscreenCam: THREE.OrthographicCamera
  private readonly outlineCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly batch = new Rig2dDrawBatch()
  private readonly outlineMat = createRig2dOutlineMaterial(this.rawTarget.texture, RIG2D_RES_PX)
  private readonly outlineQuad: THREE.Mesh
  private spectralTarget: THREE.WebGLRenderTarget | null = null
  private spectralScene: THREE.Scene | null = null
  private spectralCopyMat: THREE.ShaderMaterial | null = null
  private spectralEnabled = false
  private spectralLastSig = ''
  private rawTargetOwnerSig = ''
  private heroStepCount = 0
  private readonly sceneLightColor = new THREE.Color(0xffffff)
  private sceneSunBoost = 1.0
  private readonly boneMatsScratch = new Float32Array(MAX_SCRATCH * 6)
  private readonly boneDirsScratch = new Uint8Array(MAX_SCRATCH)
  private readonly slotOrderScratch = new Uint8Array(MAX_SCRATCH)
  private readonly frame3dScratch = new Float32Array(12)
  private readonly fromFrame3dScratch = new Float32Array(12)
  private readonly resolvedSlotsScratch: Rig2dResolvedDrawSlot[] = []
  private readonly snapAnchorScratch = new THREE.Vector3()
  private readonly tmpVecScratch = new THREE.Vector3()
  private readonly prevClearColorScratch = new THREE.Color()
  private disposed = false

  constructor(public readonly store: Ws3dRig2dAssetStore) {
    const half = RIG2D_SPAN_M * 0.5
    this.offscreenCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20)
    this.offscreenCam.position.set(0, 0, 5)
    this.offscreenCam.lookAt(0, 0, 0)
    this.rawScene.add(this.batch.mesh)
    this.outlineQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.outlineMat)
    this.outlineScene.add(this.outlineQuad)
  }

  public setRenderer(renderer: THREE.WebGLRenderer | null): void { this.renderer = renderer }

  public setSceneLighting(color: THREE.Color, sunBoost: number): void {
    this.sceneLightColor.copy(color)
    this.sceneSunBoost = sunBoost
    for (const slot of this.slots.values()) {
      slot.litHandle.uSceneLightColor.value.copy(color)
      slot.litHandle.uSceneSunBoost.value = sunBoost
      slot.fadeLitHandle.uSceneLightColor.value.copy(color)
      slot.fadeLitHandle.uSceneSunBoost.value = sunBoost
    }
  }

  public setHeroSpectralActive(active: boolean): THREE.Texture | null {
    this.spectralEnabled = active
    if (!active) {
      this.spectralLastSig = ''
      return null
    }
    if (!this.spectralTarget) {
      const heroRaw = this.rawTargetsByRes.get(RIG2D_RES_PX) ?? this.rawTarget
      this.spectralTarget = createNearestTarget(false, RIG2D_RES_PX)
      this.spectralScene = new THREE.Scene()
      const mat = new THREE.ShaderMaterial({
        uniforms: { uRawMap: { value: heroRaw.texture } },
        vertexShader: SPECTRAL_COPY_VERT, fragmentShader: SPECTRAL_COPY_FRAG,
        transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      })
      this.spectralCopyMat = mat
      this.spectralScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat))
    }
    return this.spectralTarget.texture
  }

  private ensurePoolResolution(resPx: number): void {
    if (resPx <= 0 || resPx === this.poolResPx) return
    let nextRaw = this.rawTargetsByRes.get(resPx)
    if (!nextRaw) {
      nextRaw = createNearestTarget(true, resPx)
      this.rawTargetsByRes.set(resPx, nextRaw)
    }
    this.poolResPx = resPx
    this.rawTarget = nextRaw
    if (this.outlineMat.uniforms.uRawMap) this.outlineMat.uniforms.uRawMap.value = nextRaw.texture
    ;(this.outlineMat.uniforms.uTexelSize?.value as THREE.Vector2 | undefined)?.set(1 / resPx, 1 / resPx)
    if (slotIsHeroRes(resPx) && this.spectralCopyMat?.uniforms.uRawMap) {
      this.spectralCopyMat.uniforms.uRawMap.value = nextRaw.texture
    }
    this.rawTargetOwnerSig = this.rawOwnerSigByRes.get(resPx) ?? ''
  }

  private getOrCreateSlot(input: Rig2dActorStepInput, resPx: number, spanM: number, camCenterY: number): Rig2dSlot {
    const existing = this.slots.get(input.id)
    if (existing) {
      if (existing.group.parent !== input.binding.group) input.binding.group.add(existing.group)
      return existing
    }
    const bakedTarget = createNearestTarget(false, resPx)
    const quadGeo = createSkyTiltedCardGeo(spanM, computeRig2dDisplayCenterY(camCenterY))
    const litHandle = createRig2dLitQuadMaterial(bakedTarget.texture, false)
    litHandle.uSceneLightColor.value.copy(this.sceneLightColor)
    litHandle.uSceneSunBoost.value = this.sceneSunBoost
    const quadMat = litHandle.material
    const fadeLitHandle = createRig2dLitQuadMaterial(bakedTarget.texture, false)
    fadeLitHandle.material.transparent = true
    fadeLitHandle.material.depthWrite = false
    fadeLitHandle.material.alphaTest = 0.01
    fadeLitHandle.uSceneLightColor.value.copy(this.sceneLightColor)
    fadeLitHandle.uSceneSunBoost.value = this.sceneSunBoost
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking, map: bakedTarget.texture, alphaTest: 0.5, side: THREE.DoubleSide })
    const quadMesh = new THREE.Mesh(quadGeo, quadMat)
    quadMesh.name = `Rig2dQuad_${input.id}`; quadMesh.customDepthMaterial = depthMat
    quadMesh.rotation.order = 'YXZ'
    quadMesh.castShadow = true; quadMesh.receiveShadow = false; quadMesh.frustumCulled = false

    const isHero = Boolean(input.isHero)
    const xrayMat = isHero ? createRig2dJadeXrayMaterial(bakedTarget.texture) : null
    const xrayMesh = xrayMat ? new THREE.Mesh(quadGeo, xrayMat) : null
    if (xrayMesh) {
      xrayMesh.name = `Rig2dJadeXray_${input.id}`
      xrayMesh.renderOrder = RIG2D_XRAY_RENDER_ORDER
      xrayMesh.rotation.order = 'YXZ'
      xrayMesh.frustumCulled = false
    }

    const group = new THREE.Group(); group.name = `Rig2dGroup_${input.id}`
    group.userData.ws3dKeepMatrixWhenHidden = true
    group.add(quadMesh)
    if (xrayMesh) group.add(xrayMesh)
    input.binding.group.add(group)

    const slot: Rig2dSlot = {
      id: input.id, isHero, group, quadGeo, quadMat, litHandle, fadeLitHandle, depthMat, quadMesh, xrayMat, xrayMesh, bakedTarget,
      playback: createRig2dPlaybackState(), packId: input.packId, resPx, spanM, camCenterY,
      lastRenderSig: '', lastClipName: 'idle', lastDirIdx: 0, lastFrameIdx: 0, lastOpacity: 1, lastCamCenterY: camCenterY,
      pelvisOffsetWorld: new THREE.Vector3(), handLWorld: new THREE.Vector3(), handRWorld: new THREE.Vector3(),
      weaponRTipWorld: new THREE.Vector3(), bladeGuardWorld: new THREE.Vector3(), bladeTipWorld: new THREE.Vector3(),
      localBladeGuard2d: { x: 0, y: 0 }, localBladeTip2d: { x: 0, y: 0 }, hasWeaponBladeSpan: false,
    }
    this.slots.set(input.id, slot)
    return slot
  }

  private syncSlotDimensions(slot: Rig2dSlot, resPx: number, spanM: number, camCenterY: number): void {
    if (resPx > 0 && slot.resPx !== resPx) {
      slot.bakedTarget.dispose()
      slot.bakedTarget = createNearestTarget(false, resPx)
      swapWs3dMaterialMap(slot.quadMat, slot.bakedTarget.texture)
      swapWs3dMaterialMap(slot.fadeLitHandle.material, slot.bakedTarget.texture)
      swapWs3dMaterialMap(slot.depthMat, slot.bakedTarget.texture)
      if (slot.xrayMat?.uniforms.uMap) slot.xrayMat.uniforms.uMap.value = slot.bakedTarget.texture
      slot.resPx = resPx
      slot.lastRenderSig = ''
    }
    if (Math.abs(slot.spanM - spanM) > 1e-4 || Math.abs(slot.camCenterY - camCenterY) > 1e-4) {
      const nextGeo = createSkyTiltedCardGeo(spanM, computeRig2dDisplayCenterY(camCenterY))
      slot.quadMesh.geometry = nextGeo
      if (slot.xrayMesh) slot.xrayMesh.geometry = nextGeo
      slot.quadGeo.dispose()
      slot.quadGeo = nextGeo
      slot.spanM = spanM
      slot.camCenterY = camCenterY
    }
    slot.lastCamCenterY = camCenterY
  }

  public stepActor(input: Rig2dActorStepInput): boolean {
    if (this.disposed) return false
    const actor = this.store.getActorSync(input.packId)
    if (!actor) {
      void this.store.loadActor(input.packId)
      const existing = this.slots.get(input.id)
      if (existing) { existing.group.visible = false; if (existing.xrayMesh) existing.xrayMesh.visible = false }
      return false
    }

    const resPx = actor.def.resPx ?? actor.manifest.resPx
    const spanM = actor.def.spanM ?? actor.manifest.spanM
    const camCenterY = actor.def.camCenterY ?? actor.manifest.camCenterY
    this.ensurePoolResolution(resPx)
    const slot = this.getOrCreateSlot(input, resPx, spanM, camCenterY)
    this.syncSlotDimensions(slot, resPx, spanM, camCenterY)
    slot.packId = input.packId

    const outfit = input.outfitId ? this.ensureModular(input.outfitId) : null
    const hair = input.hairId ? this.ensureModular(input.hairId) : null
    const weaponR = input.rightWeaponId ? this.ensureWeapon(input.rightWeaponId) : null
    const weaponL = input.leftWeaponId ? this.ensureWeapon(input.leftWeaponId) : null
    const bank = actor.bank
    const step = stepRig2dPlayback(slot.playback, {
      dtSec: input.dtSec, requestedClip: input.activeAnimClip || input.pose,
      hasClip: (id) => bank.clips.has(id), getDurationSec: (id) => (bank.clips.get(id)?.durationMs ?? 1000) / 1000,
      animSeq: input.activeAnimSeq, hurtSeq: input.hurtAnimSeq, startOffsetSec: input.activeAnimStartOffsetSec,
      comboEntryMode: input.comboEntryMode, animTimeScale: input.animTimeScale, attackSpeed: input.attackSpeed,
      npcPhaseSeedId: input.npcPhaseSeedId, inCombat: input.inCombat,
    })
    const clipMeta = bank.clips.get(step.clipName) ?? bank.clips.values().next().value
    if (!clipMeta) return false

    const frameIdx = selectRig2dSteppedFrameIndex(step.normalizedTimeSec, clipMeta.durationMs, clipMeta.frameCount, clipMeta.loop)
    const absFrameIdx = clipMeta.firstFrameIdx + frameIdx
    const actorYawRad = resolveActorWorldYawRad(input.facing, input.aimAngleRad)
    const dirIdx = snapDir8Index(actorYawRad, input.camYawRad)
    slot.lastClipName = step.clipName; slot.lastDirIdx = dirIdx; slot.lastFrameIdx = frameIdx

    const texelM = computeRig2dTexelM(spanM, resPx)
    const dissolve = input.dissolve ?? (input.isHero && this.renderer ? getBoundHeroDissolveController(this.renderer)?.getCurrentFrame() ?? null : null)
    const poseFlags = this.applySlotPlacementAndVisibility(slot, bank, input, absFrameIdx, actorYawRad, texelM, dissolve)
    const effInput = input.blendFromClip === undefined && step.blendFromClip
      ? { ...input, blendFromClip: step.blendFromClip, blendFromTimeSec: step.blendFromTimeSec, blendT: step.blendT }
      : input
    this.syncSlotOffscreenRender(slot, actor, outfit, hair, weaponR, weaponL, absFrameIdx, dirIdx, poseFlags, spanM, dissolve, effInput)
    this.applyHeroBladeWorldPositions(slot)
    if (slot.isHero) this.heroStepCount += 1
    return true
  }

  private applySlotPlacementAndVisibility(
    slot: Rig2dSlot, bank: Rig2dLoadedActorBundle['bank'], input: Rig2dActorStepInput,
    absFrameIdx: number, actorYawRad: number, texelM: number, dissolve: HeroDissolveFrameState | null,
  ): number {
    const baseOpacity = input.opacity ?? (input.alive === false && !input.isHero ? 0.42 : 1)
    const effectiveOpacity = dissolve?.hidden ? 0 : Math.max(0, Math.min(1, baseOpacity))
    const showVisual = input.visible && effectiveOpacity > 0.01
    slot.lastOpacity = effectiveOpacity

    input.binding.spriteMesh.visible = false
    input.binding.shadowMesh.visible = showVisual
    slot.group.visible = showVisual
    slot.quadMesh.visible = showVisual
    slot.quadMesh.castShadow = showVisual && !(dissolve?.active && dissolve.mode > 0)

    const poseFlags = readRig2dFrame3d(bank, absFrameIdx, this.frame3dScratch)
    const rootPos = input.binding.group.position
    const f = this.frame3dScratch
    this.tmpVecScratch.set(f[0] ?? 0, Math.max(0, f[1] ?? 0), f[2] ?? 0)
    rotateLocalOffsetByYaw(this.snapAnchorScratch.set(0, 0, 0), this.tmpVecScratch, actorYawRad, 1, slot.pelvisOffsetWorld)
    input.binding.shadowMesh.position.set(slot.pelvisOffsetWorld.x, ACTOR_CONTACT_SHADOW_Y, slot.pelvisOffsetWorld.z)

    slot.group.position.set(0, 0, 0)
    const jitterM = (dissolve?.active ? dissolve.jitterPx : 0) * texelM
    const cosCam = Math.cos(input.camYawRad), sinCam = Math.sin(input.camYawRad)
    const snapped = snapRig2dAnchorToTexelGrid(
      rootPos.x + slot.pelvisOffsetWorld.x + jitterM * cosCam,
      rootPos.y + slot.pelvisOffsetWorld.y,
      rootPos.z + slot.pelvisOffsetWorld.z - jitterM * sinCam,
      input.camYawRad,
      this.snapAnchorScratch,
      texelM,
    )
    slot.quadMesh.position.set(snapped.x - rootPos.x, snapped.y - rootPos.y, snapped.z - rootPos.z)
    slot.quadMesh.rotation.order = 'YXZ'
    slot.quadMesh.rotation.set(-RIG2D_WORLD_ELEV_RAD, input.camYawRad, 0)
    this.updateSlotSocketsAndMaterials(slot, input, rootPos, actorYawRad, effectiveOpacity, Boolean(dissolve?.active))
    return poseFlags
  }

  private updateSlotSocketsAndMaterials(
    slot: Rig2dSlot, input: Rig2dActorStepInput, rootPos: THREE.Vector3, actorYawRad: number, effectiveOpacity: number, dissolveActive: boolean,
  ): void {
    const f = this.frame3dScratch
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(f[3] ?? 0, f[4] ?? 0, f[5] ?? 0), actorYawRad, 1, slot.handLWorld)
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(f[6] ?? 0, f[7] ?? 0, f[8] ?? 0), actorYawRad, 1, slot.handRWorld)
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(f[9] ?? 0, f[10] ?? 0, f[11] ?? 0), actorYawRad, 1, slot.weaponRTipWorld)
    const translucent = effectiveOpacity < 0.999
    const activeHandle = translucent ? slot.fadeLitHandle : slot.litHandle
    if (slot.quadMesh.material !== activeHandle.material) {
      slot.quadMesh.material = activeHandle.material
    }
    activeHandle.material.opacity = effectiveOpacity
    activeHandle.uHitFlash.value = Math.max(0, Math.min(1, (input.hitFlashRemainingMs ?? 0) / 100))
    if (slot.xrayMesh && slot.xrayMat) {
      slot.xrayMesh.visible = Boolean(input.occluded) && slot.quadMesh.visible && effectiveOpacity > 0.05 && !dissolveActive
      slot.xrayMesh.position.copy(slot.quadMesh.position)
      slot.xrayMesh.rotation.copy(slot.quadMesh.rotation)
      if (slot.xrayMat.uniforms.uOpacity) slot.xrayMat.uniforms.uOpacity.value = RIG2D_XRAY_OPACITY * effectiveOpacity
    }
  }

  private resolveActiveBoneBlend(
    slot: Rig2dSlot,
    actor: Rig2dLoadedActorBundle,
    poseFlags: number,
    input: Rig2dActorStepInput,
  ): { fromAbsFrameIdx: number; steppedBlendT: number; sigSuffix: string } | null {
    const fromClip = input.blendFromClip
    const rawT = input.blendT
    if (!fromClip || fromClip === slot.lastClipName || rawT === undefined || rawT <= 0.02 || rawT >= 0.98) {
      return null
    }
    const fromMeta = actor.bank.clips.get(fromClip)
    if (!fromMeta) return null
    const fromFrameIdx = selectRig2dSteppedFrameIndex(
      input.blendFromTimeSec ?? 0,
      fromMeta.durationMs,
      fromMeta.frameCount,
      fromMeta.loop,
    )
    const fromAbsFrameIdx = fromMeta.firstFrameIdx + fromFrameIdx
    const fromPoseFlags = readRig2dFrame3d(actor.bank, fromAbsFrameIdx, this.fromFrame3dScratch)
    if (fromPoseFlags !== poseFlags) return null
    const stepBucket = Math.max(1, Math.min(9, Math.round(rawT * 10)))
    return {
      fromAbsFrameIdx,
      steppedBlendT: stepBucket * 0.1,
      sigSuffix: `|b${fromClip}:${fromFrameIdx}:${stepBucket}`,
    }
  }

  private syncSlotOffscreenRender(
    slot: Rig2dSlot, actor: Rig2dLoadedActorBundle,
    outfit: ReturnType<Ws3dRig2dAssetStore['getModularSync']>, hair: ReturnType<Ws3dRig2dAssetStore['getModularSync']>,
    weaponR: Rig2dLoadedWeaponBundle | null, weaponL: Rig2dLoadedWeaponBundle | null,
    absFrameIdx: number, dirIdx: number, poseFlags: number, spanM: number,
    dissolve: HeroDissolveFrameState | null, input: Rig2dActorStepInput,
  ): void {
    const wSig = buildWardrobeSignature(slot.packId, outfit, hair, weaponR, weaponL)
    const dSig = dissolve?.active
      ? `|d${dissolve.mode}:${dissolve.cutV.toFixed(3)}:${dissolve.flash.toFixed(2)}:${Math.floor(dissolve.timeSec * 24)}`
      : ''
    const blendSpec = this.resolveActiveBoneBlend(slot, actor, poseFlags, input)
    const bSig = blendSpec ? blendSpec.sigSuffix : ''
    const sig = `${slot.lastClipName}|${slot.lastFrameIdx}|${dirIdx}|${wSig}${dSig}${bSig}`
    const ownerSig = `${slot.id}|${sig}`
    const bakedDirty = slot.lastRenderSig !== sig
    const needSpectral = slot.isHero && this.spectralEnabled && this.spectralLastSig !== ownerSig
    if (!bakedDirty && !needSpectral) return

    const needRawRender = bakedDirty || this.rawTargetOwnerSig !== ownerSig
    if (bakedDirty || needRawRender) {
      if (blendSpec) {
        readRig2dFrameDirBlended(
          actor.bank, blendSpec.fromAbsFrameIdx, absFrameIdx, dirIdx, blendSpec.steppedBlendT,
          this.boneMatsScratch, this.boneDirsScratch, this.slotOrderScratch,
        )
      } else {
        readRig2dFrameDir(actor.bank, absFrameIdx, dirIdx, this.boneMatsScratch, this.boneDirsScratch, this.slotOrderScratch)
      }
      if (bakedDirty) this.updateHeroBladeAnchor(slot, actor, weaponR, dirIdx)
      if (!this.renderer) return
      resolveRig2dSlotRenderList(
        this.slotOrderScratch.subarray(0, actor.bank.slotCount), actor.manifest.slots, actor, outfit, hair, weaponR, weaponL, 19, 20, this.resolvedSlotsScratch,
      )
      populateRig2dDrawBatch({
        batch: this.batch, resolvedSlots: this.resolvedSlotsScratch, dirs: actor.manifest.dirs, primaryDirIdx: dirIdx,
        poseFlags, liveBoneMats: this.boneMatsScratch, liveBoneDirs: this.boneDirsScratch, actor, outfit, hair, weaponR, weaponL,
      })
    } else if (!this.renderer) {
      return
    }

    this.applyOutlineDissolveUniforms(dissolve)
    this.renderOffscreenPasses(slot, sig, ownerSig, spanM, bakedDirty, needRawRender, needSpectral)
  }

  private applyOutlineDissolveUniforms(dissolve: HeroDissolveFrameState | null): void {
    const u = this.outlineMat.uniforms
    if (u.uDissolveMode) u.uDissolveMode.value = dissolve?.active ? dissolve.mode : 0
    if (u.uDissolveCutV) u.uDissolveCutV.value = dissolve?.active ? dissolve.cutV : 1
    if (u.uDissolveTime) u.uDissolveTime.value = dissolve?.active ? dissolve.timeSec : 0
    if (u.uDissolveFlash) u.uDissolveFlash.value = dissolve?.active ? dissolve.flash : 0
    if (dissolve?.active) {
      ;(u.uDissolveRimCore?.value as THREE.Color | undefined)?.setHex(dissolve.rimCoreHex)
      ;(u.uDissolveRimGlow?.value as THREE.Color | undefined)?.setHex(dissolve.rimGlowHex)
    }
  }

  private updateHeroBladeAnchor(slot: Rig2dSlot, actor: Rig2dLoadedActorBundle, weaponR: Rig2dLoadedWeaponBundle | null, dirIdx: number): void {
    if (!slot.isHero || !weaponR) { slot.hasWeaponBladeSpan = false; return }
    const wAngleDir = actor.manifest.dirs[this.boneDirsScratch[19] ?? dirIdx] ?? 'south'
    if (!computeWeaponBladeAnchor2d(weaponR, wAngleDir, this.boneMatsScratch, 19, slot.localBladeGuard2d, slot.localBladeTip2d)) {
      slot.hasWeaponBladeSpan = false; return
    }
    slot.hasWeaponBladeSpan = true
  }

  private applyHeroBladeWorldPositions(slot: Rig2dSlot): void {
    if (!slot.hasWeaponBladeSpan) return
    const centerY = computeRig2dDisplayCenterY(slot.lastCamCenterY)
    const rp = slot.group.parent?.position ?? this.snapAnchorScratch.set(0, 0, 0)
    const ax = rp.x + slot.group.position.x + slot.quadMesh.position.x
    const ay = rp.y + slot.group.position.y + slot.quadMesh.position.y
    const az = rp.z + slot.group.position.z + slot.quadMesh.position.z
    const c = Math.cos(slot.quadMesh.rotation.y), s = Math.sin(slot.quadMesh.rotation.y)
    const ce = Math.cos(RIG2D_WORLD_ELEV_RAD), se = Math.sin(RIG2D_WORLD_ELEV_RAD)
    const gLy = centerY + slot.localBladeGuard2d.y
    const gZLoc = -gLy * se
    slot.bladeGuardWorld.set(
      ax + slot.localBladeGuard2d.x * c + gZLoc * s,
      ay + gLy * ce,
      az - slot.localBladeGuard2d.x * s + gZLoc * c,
    )
    const tLy = centerY + slot.localBladeTip2d.y
    const tZLoc = -tLy * se
    slot.bladeTipWorld.set(
      ax + slot.localBladeTip2d.x * c + tZLoc * s,
      ay + tLy * ce,
      az - slot.localBladeTip2d.x * s + tZLoc * c,
    )
  }

  private renderOffscreenPasses(
    slot: Rig2dSlot, sig: string, ownerSig: string, spanM: number,
    bakedDirty: boolean, needRawRender: boolean, needSpectral: boolean,
  ): void {
    const renderer = this.renderer
    if (!renderer) return
    const half = spanM * 0.5
    this.offscreenCam.left = -half; this.offscreenCam.right = half; this.offscreenCam.top = half; this.offscreenCam.bottom = -half
    this.offscreenCam.position.set(0, 0, 5); this.offscreenCam.lookAt(0, 0, 0); this.offscreenCam.updateProjectionMatrix()

    const prevTarget = renderer.getRenderTarget(), prevClearColor = renderer.getClearColor(this.prevClearColorScratch)
    const prevClearAlpha = renderer.getClearAlpha(), prevTone = renderer.toneMapping, prevShadow = renderer.shadowMap.enabled
    try {
      renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = false; renderer.setClearColor(0x000000, 0)
      if (needRawRender) {
        renderer.setRenderTarget(this.rawTarget); renderer.clear(); renderer.render(this.rawScene, this.offscreenCam)
        this.rawTargetOwnerSig = ownerSig
        this.rawOwnerSigByRes.set(this.poolResPx, ownerSig)
      }
      if (bakedDirty) {
        renderer.setRenderTarget(slot.bakedTarget); renderer.clear(); renderer.render(this.outlineScene, this.outlineCam)
        slot.lastRenderSig = sig
      }
      if (needSpectral && this.spectralTarget && this.spectralScene) {
        renderer.setRenderTarget(this.spectralTarget); renderer.clear(); renderer.render(this.spectralScene, this.outlineCam)
        this.spectralLastSig = ownerSig
      }
    } finally {
      renderer.toneMapping = prevTone; renderer.shadowMap.enabled = prevShadow
      renderer.setClearColor(prevClearColor, prevClearAlpha); renderer.setRenderTarget(prevTarget)
    }
  }

  private ensureModular(id: ModularHairId | ModularOutfitId): ReturnType<Ws3dRig2dAssetStore['getModularSync']> {
    const m = this.store.getModularSync(id); if (!m) void this.store.loadModular(id); return m
  }
  private ensureWeapon(id: string): Rig2dLoadedWeaponBundle | null {
    const w = this.store.getWeaponSync(id); if (!w) void this.store.loadWeapon(id); return w
  }

  public hideSlot(id: string): void {
    const slot = this.slots.get(id); if (!slot) return
    slot.group.visible = false; if (slot.xrayMesh) slot.xrayMesh.visible = false
  }
  public disposeSlot(id: string): void {
    const slot = this.slots.get(id); if (!slot) return
    this.slots.delete(id); slot.group.parent?.remove(slot.group)
    slot.quadGeo.dispose(); slot.quadMat.dispose(); slot.fadeLitHandle.material.dispose(); slot.depthMat.dispose(); slot.xrayMat?.dispose(); slot.bakedTarget.dispose()
  }

  public sampleSockets(id: string, outHandL: THREE.Vector3, outHandR: THREE.Vector3, outSwordTip: THREE.Vector3, outBody: THREE.Vector3): boolean {
    const slot = this.slots.get(id); if (!slot) return false
    outHandL.copy(slot.handLWorld); outHandR.copy(slot.handRWorld); outSwordTip.copy(slot.weaponRTipWorld)
    const rp = slot.group.parent?.position
    outBody.set((rp?.x ?? 0) + slot.pelvisOffsetWorld.x, (rp?.y ?? 0) + 1.05 + slot.pelvisOffsetWorld.y, (rp?.z ?? 0) + slot.pelvisOffsetWorld.z)
    return true
  }
  public getHeroBladeSpanWorld(outGuard: THREE.Vector3, outTip: THREE.Vector3): boolean {
    const hero = this.slots.get('hero')
    if (!hero || !hero.hasWeaponBladeSpan || !hero.quadMesh.visible) return false
    outGuard.copy(hero.bladeGuardWorld); outTip.copy(hero.bladeTipWorld); return true
  }
  public getHeroPelvisOffset(out: THREE.Vector3): boolean {
    const hero = this.slots.get('hero'); if (!hero) return false
    out.copy(hero.pelvisOffsetWorld); return true
  }
  public resnapSlotIfMoved(id: string, nextPos: THREE.Vector3, prevPos: THREE.Vector3, camYawRad: number): void {
    const slot = this.slots.get(id)
    if (!slot || nextPos.distanceToSquared(prevPos) <= 1e-9) return
    const texelM = computeRig2dTexelM(slot.spanM, slot.resPx)
    const snapped = snapRig2dAnchorToTexelGrid(
      nextPos.x + slot.pelvisOffsetWorld.x, nextPos.y + slot.pelvisOffsetWorld.y, nextPos.z + slot.pelvisOffsetWorld.z,
      camYawRad, this.snapAnchorScratch, texelM,
    )
    slot.quadMesh.position.set(snapped.x - nextPos.x, snapped.y - nextPos.y, snapped.z - nextPos.z)
    if (slot.xrayMesh) slot.xrayMesh.position.copy(slot.quadMesh.position)
    this.applyHeroBladeWorldPositions(slot)
  }

  public getHeroStepCount(): number { return this.heroStepCount }
  public isHeroXrayActive(): boolean { return Boolean(this.slots.get('hero')?.xrayMesh?.visible) }
  public getSlotDiagnostic(id: string): Rig2dSlotDiagnostic | null {
    const s = this.slots.get(id); if (!s) return null
    const rp = s.group.parent?.position
    return {
      visible: s.group.visible && s.quadMesh.visible, packId: s.packId, clipName: s.lastClipName,
      dirIdx: s.lastDirIdx, frameIdx: s.lastFrameIdx, opacity: s.lastOpacity,
      quadWorldX: (rp?.x ?? 0) + s.group.position.x + s.quadMesh.position.x,
      quadWorldY: (rp?.y ?? 0) + s.group.position.y + s.quadMesh.position.y,
      quadWorldZ: (rp?.z ?? 0) + s.group.position.z + s.quadMesh.position.z,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const id of [...this.slots.keys()]) this.disposeSlot(id)
    for (const rt of this.rawTargetsByRes.values()) rt.dispose()
    this.rawTargetsByRes.clear(); this.rawOwnerSigByRes.clear()
    this.batch.dispose(); this.outlineQuad.geometry.dispose(); this.outlineMat.dispose()
    this.spectralTarget?.dispose(); this.spectralTarget = null
    this.spectralScene?.traverse((obj) => {
      const m = obj as THREE.Mesh
      if (m.isMesh) { m.geometry?.dispose(); (m.material as THREE.Material)?.dispose() }
    })
    this.spectralScene = null
  }
}
