// Whole-Body Rig2D v4 Sheet Renderer for Hero (with 2-layer horse overlay), NPCs, Mobs, and Bosses (zero offscreen FBOs).

import * as THREE from 'three'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import { ACTOR_CONTACT_SHADOW_Y, type ActorVisualBinding } from './ws3dActorUi'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import { BEAST_MOUNT_SHEET_PACK_ID } from './ws3dMountCoatVisuals'
import type { HeroDissolveFrameState } from './ws3dPlayerDissolve'
import type { Rig2dLoadedSheetBundle, Ws3dRig2dAssetStore } from './ws3dRig2dLoader'
import {
  computeRig2dTexelM, computeRig2dWarmLight01, createRig2dJadeXrayMaterial, createRig2dLitQuadMaterial,
  RIG2D_WORLD_ELEV_RAD, RIG2D_XRAY_OPACITY, RIG2D_XRAY_RENDER_ORDER,
  resolveActorWorldYawRad, selectRig2dSteppedFrameIndex, smoothHeroMortalIdleFrameIndex, snapDir8Index, snapRig2dAnchorToTexelGrid,
  type Rig2dLitQuadMaterialHandle, type Rig2dWarmLightSource,
} from './ws3dRig2dMath'
import {
  createRig2dPlaybackState, previewRig2dQueuedTransitionClip, rotateLocalOffsetByYaw, stepRig2dPlayback,
  type Rig2dPlaybackState,
} from './ws3dRig2dPlayback'
import type { Rig2dSlotDiagnostic } from './ws3dRig2dRenderer'
import type { HeroSilhouetteBounds, HeroSpriteFrameAuraBinding } from './ws3dTravelRespawnParticles'

const NOOP_RAYCAST = (): void => undefined
const HERO_LANTERN_WARM_TINT = new THREE.Color(0xffcc88)
const TMP_WARM_LIGHT = new THREE.Color()

export interface Rig2dSheetStepInput {
  readonly id: string; readonly packId: string; readonly binding: ActorVisualBinding; readonly pose: string
  readonly facing: CompassDirection; readonly aimAngleRad?: number | null; readonly camYawRad: number
  readonly dtSec: number; readonly visible: boolean; readonly occluded?: boolean; readonly alive?: boolean
  readonly opacity?: number; readonly hitFlashRemainingMs?: number; readonly activeAnimClip?: string
  readonly activeAnimSeq?: number; readonly activeAnimStartOffsetSec?: number; readonly animTimeScale?: number
  readonly attackSpeed?: number; readonly hurtAnimSeq?: number; readonly comboEntryMode?: 'chained' | 'from_stance'
  readonly enableXray?: boolean; readonly dissolve?: HeroDissolveFrameState | null; readonly npcPhaseSeedId?: string | null
  readonly isHero?: boolean; readonly warmLantern01?: number; readonly visualScale?: number
  readonly suppressBakedJumpLift?: boolean; readonly inCombat?: boolean
  readonly reversePlayback?: boolean; readonly overlayCoatTintHex?: number; readonly overlayCoatTintStrength?: number
  readonly mountOverlaySpeciesId?: string | null
}

interface SheetOverlayNodes {
  readonly geo: THREE.BufferGeometry; readonly posAttr: THREE.BufferAttribute; readonly uvAttr: THREE.BufferAttribute
  readonly lightHandle: Rig2dLitQuadMaterialHandle; readonly mat: THREE.MeshBasicMaterial
  readonly depthMat: THREE.MeshDepthMaterial; readonly mesh: THREE.Mesh
  readonly xrayMat: THREE.ShaderMaterial | null; readonly xrayMesh: THREE.Mesh | null
  hasFrame: boolean; zOrder: 0 | 1
}

interface SheetSlot {
  readonly id: string; readonly group: THREE.Group; readonly quadGeo: THREE.BufferGeometry
  readonly posAttr: THREE.BufferAttribute; readonly uvAttr: THREE.BufferAttribute
  readonly lightHandle: Rig2dLitQuadMaterialHandle; readonly quadMat: THREE.MeshBasicMaterial
  readonly depthMat: THREE.MeshDepthMaterial; readonly quadMesh: THREE.Mesh
  readonly xrayMat: THREE.ShaderMaterial | null; readonly xrayMesh: THREE.Mesh | null
  readonly enableXray: boolean
  overlay: SheetOverlayNodes | null
  readonly playback: Rig2dPlaybackState
  packId: string; lastGeoSig: string; lastClipName: string; lastDirIdx: number; lastFrameIdx: number; lastOpacity: number
  bodyCenterY: number; texelM: number; isHero: boolean
  silhouetteBottomY: number; silhouetteTopY: number; silhouetteWidthM: number
  readonly spriteAuraFrame: HeroSpriteFrameAuraBinding
  readonly pelvisOffsetWorld: THREE.Vector3; readonly handLWorld: THREE.Vector3
  readonly handRWorld: THREE.Vector3; readonly weaponRTipWorld: THREE.Vector3
}

function createSheetQuadGeo(): {
  readonly geo: THREE.BufferGeometry; readonly posAttr: THREE.BufferAttribute; readonly uvAttr: THREE.BufferAttribute
} {
  const geo = new THREE.BufferGeometry()
  const positions = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0])
  const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1])
  const posAttr = new THREE.BufferAttribute(positions, 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const uvAttr = new THREE.BufferAttribute(uvs, 2)
  uvAttr.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
  geo.setAttribute('uv', uvAttr)
  geo.setIndex([0, 1, 2, 0, 2, 3])
  return { geo, posAttr, uvAttr }
}

function createPlaceholderTex(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.minFilter = THREE.NearestFilter; tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true
  return tex
}

function writeQuadBoundsAndUv(
  geo: THREE.BufferGeometry, posAttr: THREE.BufferAttribute, uvAttr: THREE.BufferAttribute,
  u0: number, v0: number, u1: number, v1: number, wM: number, hM: number, anchorX: number, anchorY: number,
): void {
  const x0 = -anchorX * wM, x1 = (1 - anchorX) * wM
  const y0 = -anchorY * hM, y1 = (1 - anchorY) * hM
  const pos = posAttr.array as Float32Array
  pos[0] = x0; pos[1] = y0; pos[2] = 0
  pos[3] = x1; pos[4] = y0; pos[5] = 0
  pos[6] = x1; pos[7] = y1; pos[8] = 0
  pos[9] = x0; pos[10] = y1; pos[11] = 0
  const uv = uvAttr.array as Float32Array
  uv[0] = u0; uv[1] = v0; uv[2] = u1; uv[3] = v0
  uv[4] = u1; uv[5] = v1; uv[6] = u0; uv[7] = v1
  posAttr.needsUpdate = true
  uvAttr.needsUpdate = true
  geo.computeBoundingSphere()
}

function syncMatLightingAndDissolve(
  mat: THREE.MeshBasicMaterial, lh: Rig2dLitQuadMaterialHandle,
  sceneLightColor: THREE.Color, sceneSunBoost: number,
  input: Rig2dSheetStepInput, dissolve: HeroDissolveFrameState | null, effectiveOpacity: number, effectiveWarm01: number,
): void {
  const depthWrite = effectiveOpacity >= 0.999
  if (mat.depthWrite !== depthWrite) mat.depthWrite = depthWrite
  mat.opacity = effectiveOpacity
  const warm01 = Math.max(0, Math.min(1, effectiveWarm01))
  if (warm01 > 0.001) {
    TMP_WARM_LIGHT.copy(sceneLightColor).lerp(HERO_LANTERN_WARM_TINT, 0.62 * warm01)
    lh.uSceneLightColor.value.copy(TMP_WARM_LIGHT)
    lh.uSceneSunBoost.value = Math.min(1.28, sceneSunBoost + 0.28 * warm01)
  } else {
    lh.uSceneLightColor.value.copy(sceneLightColor); lh.uSceneSunBoost.value = sceneSunBoost
  }
  lh.uHitFlash.value = Math.max(0, Math.min(1, (input.hitFlashRemainingMs ?? 0) / 100))
  lh.uDissolveMode.value = dissolve?.active ? dissolve.mode : 0
  lh.uDissolveCutV.value = dissolve?.active ? dissolve.cutV : 1
  lh.uDissolveTime.value = dissolve?.active ? dissolve.timeSec : 0
  lh.uDissolveFlash.value = dissolve?.active ? dissolve.flash : 0
  if (dissolve?.active) { lh.uDissolveRimCore.value.setHex(dissolve.rimCoreHex); lh.uDissolveRimGlow.value.setHex(dissolve.rimGlowHex) }
}

export class Ws3dRig2dSheetRenderer {
  private readonly slots = new Map<string, SheetSlot>()
  private readonly placeholderTex = createPlaceholderTex()
  private readonly sceneLightColor = new THREE.Color(0xffffff)
  private warmLightSources: readonly Rig2dWarmLightSource[] = []
  private sceneSunBoost = 1.0
  private heroStepCount = 0
  private heroXrayActive = false
  private readonly snapAnchorScratch = new THREE.Vector3()
  private readonly tmpVecScratch = new THREE.Vector3()
  private disposed = false

  constructor(public readonly store: Ws3dRig2dAssetStore) {}

  public setWarmLightSources(sources: readonly Rig2dWarmLightSource[]): void {
    this.warmLightSources = sources
  }

  public setSceneLighting(color: THREE.Color, sunBoost: number): void {
    this.sceneLightColor.copy(color)
    this.sceneSunBoost = sunBoost
    for (const slot of this.slots.values()) {
      slot.lightHandle.uSceneLightColor.value.copy(color)
      slot.lightHandle.uSceneSunBoost.value = sunBoost
      if (slot.overlay) {
        slot.overlay.lightHandle.uSceneLightColor.value.copy(color)
        slot.overlay.lightHandle.uSceneSunBoost.value = sunBoost
      }
    }
  }

  private getOrCreateSlot(input: Rig2dSheetStepInput, initialTex: THREE.Texture): SheetSlot {
    const existing = this.slots.get(input.id)
    if (existing) {
      if (existing.group.parent !== input.binding.group) input.binding.group.add(existing.group)
      return existing
    }
    const { geo: quadGeo, posAttr, uvAttr } = createSheetQuadGeo()
    const lightHandle = createRig2dLitQuadMaterial(initialTex, true)
    lightHandle.uSceneLightColor.value.copy(this.sceneLightColor)
    lightHandle.uSceneSunBoost.value = this.sceneSunBoost
    const quadMat = lightHandle.material
    quadMat.transparent = true
    quadMat.alphaTest = 0.01
    quadMat.depthWrite = true
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.BasicDepthPacking, map: initialTex, alphaTest: 0.5, side: THREE.DoubleSide,
    })
    const quadMesh = new THREE.Mesh(quadGeo, quadMat)
    quadMesh.name = `Rig2dQuad_${input.id}`; quadMesh.customDepthMaterial = depthMat
    quadMesh.castShadow = true; quadMesh.receiveShadow = false; quadMesh.frustumCulled = false
    quadMesh.raycast = NOOP_RAYCAST

    const xrayMat = input.enableXray ? createRig2dJadeXrayMaterial(initialTex) : null
    const xrayMesh = xrayMat ? new THREE.Mesh(quadGeo, xrayMat) : null
    if (xrayMesh) {
      xrayMesh.name = `Rig2dJadeXray_${input.id}`
      xrayMesh.renderOrder = RIG2D_XRAY_RENDER_ORDER
      xrayMesh.frustumCulled = false; xrayMesh.raycast = NOOP_RAYCAST
    }

    const group = new THREE.Group(); group.name = `Rig2dSheetGroup_${input.id}`
    group.userData.ws3dKeepMatrixWhenHidden = true
    group.add(quadMesh)
    if (xrayMesh) group.add(xrayMesh)
    input.binding.group.add(group)

    const slot: SheetSlot = {
      id: input.id, group, quadGeo, posAttr, uvAttr, lightHandle, quadMat, depthMat, quadMesh, xrayMat, xrayMesh,
      enableXray: Boolean(input.enableXray), overlay: null,
      playback: createRig2dPlaybackState(), packId: input.packId, lastGeoSig: '', lastClipName: 'idle',
      lastDirIdx: 0, lastFrameIdx: 0, lastOpacity: 1, bodyCenterY: 1.05, texelM: 0.045, isHero: Boolean(input.isHero),
      silhouetteBottomY: 0, silhouetteTopY: 1.50, silhouetteWidthM: 0.82,
      spriteAuraFrame: {
        texture: initialTex, atlasWidthPx: 2048, atlasHeightPx: 2048,
        u0: 0, v0: 0, u1: 1, v1: 1, x0: -0.41, y0: 0, x1: 0.41, y1: 1.50, texelM: 0.032,
        worldX: 0, worldY: 0, worldZ: 0, rotX: -RIG2D_WORLD_ELEV_RAD, rotY: 0,
      },
      pelvisOffsetWorld: new THREE.Vector3(), handLWorld: new THREE.Vector3(),
      handRWorld: new THREE.Vector3(), weaponRTipWorld: new THREE.Vector3(),
    }
    this.slots.set(input.id, slot)
    return slot
  }

  private ensureOverlayNodes(slot: SheetSlot, initialTex: THREE.Texture): SheetOverlayNodes {
    if (slot.overlay) return slot.overlay
    const { geo, posAttr, uvAttr } = createSheetQuadGeo()
    const lightHandle = createRig2dLitQuadMaterial(initialTex, true)
    lightHandle.uSceneLightColor.value.copy(this.sceneLightColor)
    lightHandle.uSceneSunBoost.value = this.sceneSunBoost
    const mat = lightHandle.material
    mat.transparent = true
    mat.alphaTest = 0.01
    mat.depthWrite = true
    const depthMat = new THREE.MeshDepthMaterial({
      depthPacking: THREE.BasicDepthPacking, map: initialTex, alphaTest: 0.5, side: THREE.DoubleSide,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = `Rig2dOverlayQuad_${slot.id}`; mesh.customDepthMaterial = depthMat
    mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false
    mesh.raycast = NOOP_RAYCAST
    mesh.visible = false
    slot.quadMesh.add(mesh)

    const xrayMat = slot.enableXray ? createRig2dJadeXrayMaterial(initialTex) : null
    const xrayMesh = xrayMat ? new THREE.Mesh(geo, xrayMat) : null
    if (xrayMesh && slot.xrayMesh) {
      xrayMesh.name = `Rig2dOverlayXray_${slot.id}`
      xrayMesh.renderOrder = RIG2D_XRAY_RENDER_ORDER
      xrayMesh.frustumCulled = false; xrayMesh.raycast = NOOP_RAYCAST
      xrayMesh.visible = false
      slot.xrayMesh.add(xrayMesh)
    }

    slot.overlay = { geo, posAttr, uvAttr, lightHandle, mat, depthMat, mesh, xrayMat, xrayMesh, hasFrame: false, zOrder: 0 }
    return slot.overlay
  }

  public stepActor(input: Rig2dSheetStepInput): boolean {
    if (this.disposed) return false
    const sheet = this.store.getSheetSync(input.packId)
    if (!sheet) {
      void this.store.loadSheet(input.packId)
      this.hideSlot(input.id)
      return false
    }
    const slot = this.getOrCreateSlot(input, sheet.textures[0] ?? this.placeholderTex)
    slot.packId = input.packId
    slot.isHero = Boolean(input.isHero)
    slot.bodyCenterY = sheet.def.bodyCenterY ?? 1.05
    slot.texelM = computeRig2dTexelM(sheet.def.spanM, sheet.def.resPx)
    if (slot.isHero) this.heroStepCount += 1

    const step = stepRig2dPlayback(slot.playback, {
      dtSec: input.dtSec, requestedClip: input.activeAnimClip || input.pose,
      hasClip: (id) => sheet.clips.has(id),
      getDurationSec: (id) => (sheet.clips.get(id)?.durationMs ?? 1000) / 1000,
      animSeq: input.activeAnimSeq, hurtSeq: input.hurtAnimSeq, startOffsetSec: input.activeAnimStartOffsetSec,
      comboEntryMode: input.comboEntryMode, animTimeScale: input.animTimeScale, attackSpeed: input.attackSpeed,
      npcPhaseSeedId: input.npcPhaseSeedId, inCombat: input.inCombat,
    })
    const clipMeta = sheet.clips.get(step.clipName) ?? sheet.clips.values().next().value
    if (!clipMeta) return false

    const isReverse = Boolean(input.reversePlayback) && (step.clipName === 'walk' || step.clipName === 'run')
    const rawFrameIdx = selectRig2dSteppedFrameIndex(step.normalizedTimeSec, clipMeta.durationMs, clipMeta.frameCount, clipMeta.loop, isReverse)
    const frameIdx = smoothHeroMortalIdleFrameIndex(input.packId, step.clipName, rawFrameIdx, clipMeta.frameCount)
    const absFrameIdx = Math.max(0, Math.min(sheet.def.frames3d.length - 1, clipMeta.firstFrameIdx + frameIdx))
    const actorYawRad = resolveActorWorldYawRad(input.facing, input.aimAngleRad)
    const dirCount = Math.max(1, sheet.def.dirs.length)
    const dirIdx = snapDir8Index(actorYawRad, input.camYawRad) % dirCount
    slot.lastClipName = step.clipName; slot.lastDirIdx = dirIdx; slot.lastFrameIdx = frameIdx

    const visualScale = typeof input.visualScale === 'number' && Number.isFinite(input.visualScale) && input.visualScale > 0 ? input.visualScale : 1
    this.syncFrameQuad(slot, sheet, absFrameIdx, dirIdx, dirCount, visualScale, Boolean(input.suppressBakedJumpLift), input.mountOverlaySpeciesId)
    this.applyPlacementAndMaterials(slot, sheet, input, absFrameIdx, actorYawRad, visualScale)
    return true
  }

  private applyPlacementAndMaterials(
    slot: SheetSlot, sheet: Rig2dLoadedSheetBundle, input: Rig2dSheetStepInput, absFrameIdx: number, actorYawRad: number, visualScale: number,
  ): void {
    const dissolve = input.dissolve ?? null
    const baseOpacity = input.opacity ?? (input.alive === false && !input.isHero ? 0.42 : 1)
    const effectiveOpacity = dissolve?.hidden ? 0 : Math.max(0, Math.min(1, baseOpacity))
    const showVisual = input.visible && effectiveOpacity > 0.01
    slot.lastOpacity = effectiveOpacity

    input.binding.spriteMesh.visible = false
    input.binding.shadowMesh.visible = showVisual
    slot.group.visible = showVisual
    slot.quadMesh.visible = showVisual
    slot.quadMesh.castShadow = showVisual && !(dissolve?.active && dissolve.mode > 0)

    const frame3d = sheet.def.frames3d[absFrameIdx] ?? sheet.def.frames3d[0]
    const pel = frame3d?.[0] ?? [0, 0, 0]
    const rootPos = input.binding.group.position
    this.tmpVecScratch.set(pel[0] * 0.001 * visualScale, Math.max(0, pel[1] * 0.001 * visualScale), pel[2] * 0.001 * visualScale)
    rotateLocalOffsetByYaw(this.snapAnchorScratch.set(0, 0, 0), this.tmpVecScratch, actorYawRad, 1, slot.pelvisOffsetWorld)
    input.binding.shadowMesh.position.set(slot.pelvisOffsetWorld.x, ACTOR_CONTACT_SHADOW_Y, slot.pelvisOffsetWorld.z)

    const texelM = computeRig2dTexelM(sheet.def.spanM * visualScale, sheet.def.resPx)
    slot.texelM = texelM
    slot.bodyCenterY = Math.max(0.6, sheet.def.camCenterY * visualScale)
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

    this.applySheetSockets(slot, rootPos, frame3d, actorYawRad, visualScale)
    this.applySheetMaterialState(slot, input, dissolve, showVisual, effectiveOpacity)
  }

  private applySheetSockets(
    slot: SheetSlot, rootPos: THREE.Vector3,
    frame3d: Rig2dLoadedSheetBundle['def']['frames3d'][number] | undefined, actorYawRad: number, visualScale: number,
  ): void {
    const s = 0.001 * visualScale
    const hL = frame3d?.[1] ?? [0, 0, 0]
    const hR = frame3d?.[2] ?? [0, 0, 0]
    const tip = frame3d?.[3] ?? [0, 0, 0]
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(hL[0] * s, hL[1] * s, hL[2] * s), actorYawRad, 1, slot.handLWorld)
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(hR[0] * s, hR[1] * s, hR[2] * s), actorYawRad, 1, slot.handRWorld)
    rotateLocalOffsetByYaw(rootPos, this.tmpVecScratch.set(tip[0] * s, tip[1] * s, tip[2] * s), actorYawRad, 1, slot.weaponRTipWorld)
  }

  private applyOverlayMaterialState(
    ov: SheetOverlayNodes, input: Rig2dSheetStepInput, dissolve: HeroDissolveFrameState | null,
    showVisual: boolean, xrayVisible: boolean, effectiveOpacity: number, effectiveWarm01: number,
  ): void {
    const showOv = showVisual && ov.hasFrame
    ov.mesh.visible = showOv
    ov.mesh.castShadow = showOv && !(dissolve?.active && dissolve.mode > 0)
    if (showOv) {
      ov.lightHandle.uCoatTint.value.setHex(input.overlayCoatTintHex ?? 0xffffff)
      ov.lightHandle.uCoatTintStrength.value = input.overlayCoatTintStrength ?? 0
      syncMatLightingAndDissolve(
        ov.mat, ov.lightHandle, this.sceneLightColor, this.sceneSunBoost, input, dissolve, effectiveOpacity, effectiveWarm01,
      )
      ov.mesh.position.set(0, 0, ov.zOrder === 1 ? 0.014 : -0.014)
      ov.mesh.renderOrder = ov.zOrder === 1 ? 1 : -1
    }
    if (!ov.xrayMesh || !ov.xrayMat) return
    ov.xrayMesh.visible = xrayVisible && ov.hasFrame
    if (!ov.xrayMesh.visible) return
    ov.xrayMesh.position.set(0, 0, ov.zOrder === 1 ? 0.014 : -0.014)
    ov.xrayMesh.renderOrder = RIG2D_XRAY_RENDER_ORDER + (ov.zOrder === 1 ? 1 : -1)
    if (ov.xrayMat.uniforms.uOpacity) ov.xrayMat.uniforms.uOpacity.value = RIG2D_XRAY_OPACITY * effectiveOpacity
  }

  private applySheetMaterialState(
    slot: SheetSlot, input: Rig2dSheetStepInput, dissolve: HeroDissolveFrameState | null,
    showVisual: boolean, effectiveOpacity: number,
  ): void {
    const rootPos = input.binding.group.position
    const effectiveWarm01 = this.warmLightSources.length > 0
      ? computeRig2dWarmLight01(
          rootPos.x + slot.pelvisOffsetWorld.x,
          rootPos.y + slot.pelvisOffsetWorld.y,
          rootPos.z + slot.pelvisOffsetWorld.z,
          this.warmLightSources,
          input.warmLantern01 ?? 0,
        )
      : (input.warmLantern01 ?? 0)
    syncMatLightingAndDissolve(
      slot.quadMat, slot.lightHandle, this.sceneLightColor, this.sceneSunBoost, input, dissolve, effectiveOpacity, effectiveWarm01,
    )

    const xrayVisible = Boolean(input.enableXray && input.occluded) && showVisual && effectiveOpacity > 0.05 && !dissolve?.active
    if (slot.isHero) this.heroXrayActive = xrayVisible
    if (slot.xrayMesh && slot.xrayMat) {
      slot.xrayMesh.visible = xrayVisible
      slot.xrayMesh.position.copy(slot.quadMesh.position)
      slot.xrayMesh.rotation.order = 'YXZ'
      slot.xrayMesh.rotation.copy(slot.quadMesh.rotation)
      if (slot.xrayMat.uniforms.uOpacity) slot.xrayMat.uniforms.uOpacity.value = RIG2D_XRAY_OPACITY * effectiveOpacity
    }
    if (slot.overlay) {
      this.applyOverlayMaterialState(slot.overlay, input, dissolve, showVisual, xrayVisible, effectiveOpacity, effectiveWarm01)
    }
  }

  private resolveBeastMountVariant(
    speciesId: string | null | undefined, fdIdx: number,
  ): { readonly sheet: Rig2dLoadedSheetBundle; readonly ovEntry: NonNullable<Rig2dLoadedSheetBundle['def']['overlayByFrameDir']>[string]; readonly dxM: number; readonly dyM: number } | null {
    if (!speciesId) return null
    const beastSheet = this.store.getSheetSync(BEAST_MOUNT_SHEET_PACK_ID)
    if (!beastSheet) {
      void this.store.loadSheet(BEAST_MOUNT_SHEET_PACK_ID)
      return null
    }
    const speciesSpec = beastSheet.def.mountSpeciesOverlays?.[speciesId]
    const ovEntry = speciesSpec?.overlayByFrameDir[String(fdIdx)]
    if (!ovEntry) return null
    const off = speciesSpec?.riderOffsetByFrameDir?.[String(fdIdx)]
    return { sheet: beastSheet, ovEntry, dxM: off?.[0] ?? 0, dyM: off?.[1] ?? 0 }
  }

  private syncOverlayFrameQuad(
    slot: SheetSlot, overlaySheet: Rig2dLoadedSheetBundle,
    ovEntry: NonNullable<Rig2dLoadedSheetBundle['def']['overlayByFrameDir']>[string] | undefined,
    u0: number, v0: number, u1: number, v1: number, hM: number, anchorY: number, visualScale: number,
  ): void {
    const rY0 = -anchorY * hM, rY1 = (1 - anchorY) * hM
    slot.lightHandle.uCellUBounds.value.set(u0, Math.max(1e-4, u1 - u0))
    if (!ovEntry) {
      slot.silhouetteBottomY = rY0; slot.silhouetteTopY = rY1
      slot.lightHandle.uCellVBounds.value.set(v0, Math.max(1e-4, v1 - v0))
      if (!slot.overlay) return
      slot.overlay.hasFrame = false
      slot.overlay.mesh.visible = false
      if (slot.overlay.xrayMesh) slot.overlay.xrayMesh.visible = false
      return
    }
    const [oPage, ou0, ov0, ou1, ov1, rawOwM, rawOhM, oAx, oAy, zOrder] = ovEntry
    const owM = rawOwM * visualScale
    const ohM = rawOhM * visualScale
    const oTex = overlaySheet.textures[oPage] ?? overlaySheet.textures[0] ?? this.placeholderTex
    const ov = this.ensureOverlayNodes(slot, oTex)
    ov.hasFrame = true
    ov.zOrder = zOrder === 1 ? 1 : 0
    if (ov.mat.map !== oTex) {
      swapWs3dMaterialMap(ov.mat, oTex)
      swapWs3dMaterialMap(ov.depthMat, oTex)
      if (ov.xrayMat?.uniforms.uMap) ov.xrayMat.uniforms.uMap.value = oTex
    }
    // Project both rider and mount quads onto one unified world-Y silhouette [yMin..yMax] for lockstep dissolve cuts.
    const oY0 = -oAy * ohM, oY1 = (1 - oAy) * ohM
    const yMin = Math.min(rY0, oY0), yMax = Math.max(rY1, oY1), totalH = Math.max(1e-4, yMax - yMin)
    slot.silhouetteBottomY = yMin; slot.silhouetteTopY = yMax
    slot.silhouetteWidthM = Math.max(slot.silhouetteWidthM, owM)
    const rVSpan = Math.max(1e-4, v1 - v0), rHSpan = Math.max(1e-4, rY1 - rY0)
    const oVSpan = Math.max(1e-4, ov1 - ov0), oHSpan = Math.max(1e-4, oY1 - oY0)
    slot.lightHandle.uCellVBounds.value.set(v0 - ((rY0 - yMin) / rHSpan) * rVSpan, rVSpan * (totalH / rHSpan))
    ov.lightHandle.uCellUBounds.value.set(ou0, Math.max(1e-4, ou1 - ou0))
    ov.lightHandle.uCellVBounds.value.set(ov0 - ((oY0 - yMin) / oHSpan) * oVSpan, oVSpan * (totalH / oHSpan))
    writeQuadBoundsAndUv(ov.geo, ov.posAttr, ov.uvAttr, ou0, ov0, ou1, ov1, owM, ohM, oAx, oAy)
  }

  private syncFrameQuad(
    slot: SheetSlot, sheet: Rig2dLoadedSheetBundle, absFrameIdx: number, dirIdx: number, dirCount: number,
    visualScale: number, suppressBakedJumpLift: boolean, mountOverlaySpeciesId?: string | null,
  ): void {
    const fdIdx = absFrameIdx * dirCount + dirIdx
    const fd = sheet.def.framesDir[fdIdx] ?? sheet.def.framesDir[0]
    if (!fd) return
    const [pageIdx, u0, v0, u1, v1, rawWM, rawHM, anchorX, rawAnchorY] = fd
    const tex = sheet.textures[pageIdx] ?? sheet.textures[0] ?? this.placeholderTex
    const beastVar = this.resolveBeastMountVariant(mountOverlaySpeciesId, fdIdx)
    const geoSig = `${sheet.def.id}|${absFrameIdx}|${dirIdx}|${visualScale.toFixed(3)}|${suppressBakedJumpLift ? 1 : 0}|${beastVar ? mountOverlaySpeciesId : ''}`
    if (slot.lastGeoSig === geoSig && slot.quadMat.map === tex) return
    slot.lastGeoSig = geoSig

    const baseAnchorY = suppressBakedJumpLift ? Math.max(0, rawAnchorY) : rawAnchorY
    const effAnchorX = beastVar && rawWM > 1e-4 ? anchorX - beastVar.dxM / rawWM : anchorX
    const effAnchorY = beastVar && rawHM > 1e-4 ? baseAnchorY - beastVar.dyM / rawHM : baseAnchorY
    const wM = rawWM * visualScale
    const hM = rawHM * visualScale
    if (slot.quadMat.map !== tex) {
      swapWs3dMaterialMap(slot.quadMat, tex)
      swapWs3dMaterialMap(slot.depthMat, tex)
      if (slot.xrayMat?.uniforms.uMap) slot.xrayMat.uniforms.uMap.value = tex
    }
    slot.silhouetteWidthM = wM
    writeQuadBoundsAndUv(slot.quadGeo, slot.posAttr, slot.uvAttr, u0, v0, u1, v1, wM, hM, effAnchorX, effAnchorY)
    const ovSheet = beastVar ? beastVar.sheet : sheet
    const ovEntry = beastVar ? beastVar.ovEntry : sheet.def.overlayByFrameDir?.[String(fdIdx)]
    this.syncOverlayFrameQuad(slot, ovSheet, ovEntry, u0, v0, u1, v1, hM, effAnchorY, visualScale)
  }

  public resnapSlotIfMoved(id: string, binding: ActorVisualBinding, camYawRad: number): void {
    const slot = this.slots.get(id)
    if (!slot || !slot.group.visible) return
    const rootPos = binding.group.position
    const snapped = snapRig2dAnchorToTexelGrid(
      rootPos.x + slot.pelvisOffsetWorld.x,
      rootPos.y + slot.pelvisOffsetWorld.y,
      rootPos.z + slot.pelvisOffsetWorld.z,
      camYawRad,
      this.snapAnchorScratch,
      slot.texelM,
    )
    slot.quadMesh.position.set(snapped.x - rootPos.x, snapped.y - rootPos.y, snapped.z - rootPos.z)
    if (slot.xrayMesh) slot.xrayMesh.position.copy(slot.quadMesh.position)
  }

  public isHeroSlotActive(id: string): boolean {
    const slot = this.slots.get(id)
    return Boolean(slot && slot.isHero && slot.group.visible && slot.quadMesh.visible)
  }

  public isHeroXrayActive(): boolean {
    return this.heroXrayActive
  }

  public getActorQueuedTransitionClip(id: string): string | null {
    return this.slots.get(id)?.playback.queuedTransitionClip ?? null
  }

  public previewActorQueuedTransitionClip(
    id: string,
    packId: string,
    requestedClip: string,
    inCombat = false,
  ): string | null {
    const slot = this.slots.get(id)
    if (!slot) return null
    const sheet = this.store.getSheetSync(packId)
    if (!sheet) return slot.playback.queuedTransitionClip
    return previewRig2dQueuedTransitionClip(
      slot.playback,
      requestedClip,
      (clipId) => sheet.clips.has(clipId),
      (clipId) => (sheet.clips.get(clipId)?.durationMs ?? 1000) / 1000,
      inCombat,
    )
  }

  public getHeroStepCount(): number {
    return this.heroStepCount
  }

  public getHeroPelvisOffset(id: string, out: THREE.Vector3): boolean {
    const slot = this.slots.get(id)
    if (!slot) return false
    out.copy(slot.pelvisOffsetWorld)
    return true
  }

  public getSlotSilhouetteBounds(
    id: string,
    out: HeroSilhouetteBounds,
  ): boolean {
    const slot = this.slots.get(id)
    if (!slot) {
      out.spriteFrame = undefined
      return false
    }
    out.bottomY = slot.silhouetteBottomY
    out.topY = slot.silhouetteTopY
    out.widthM = slot.silhouetteWidthM
    const tex = slot.quadMat.map
    if (!slot.group.visible || !slot.quadMesh.visible || !tex || slot.lastOpacity <= 0.05) {
      out.spriteFrame = undefined
      return true
    }
    const img = tex.image as { naturalWidth?: number; width?: number; naturalHeight?: number; height?: number } | undefined
    const sf = slot.spriteAuraFrame
    const pos = slot.posAttr.array as Float32Array
    const uv = slot.uvAttr.array as Float32Array
    const rp = slot.group.parent?.position
    sf.texture = tex
    sf.atlasWidthPx = Math.max(64, img?.naturalWidth ?? img?.width ?? 2048)
    sf.atlasHeightPx = Math.max(64, img?.naturalHeight ?? img?.height ?? 2048)
    sf.u0 = uv[0] ?? 0; sf.v0 = uv[1] ?? 0; sf.u1 = uv[4] ?? 1; sf.v1 = uv[5] ?? 1
    sf.x0 = pos[0] ?? -0.41; sf.y0 = pos[1] ?? 0; sf.x1 = pos[6] ?? 0.41; sf.y1 = pos[7] ?? 1.50
    sf.texelM = slot.texelM
    sf.worldX = (rp?.x ?? 0) + slot.quadMesh.position.x
    sf.worldY = (rp?.y ?? 0) + slot.quadMesh.position.y
    sf.worldZ = (rp?.z ?? 0) + slot.quadMesh.position.z
    sf.rotX = slot.quadMesh.rotation.x
    sf.rotY = slot.quadMesh.rotation.y
    out.spriteFrame = sf
    return true
  }

  public hideSlot(id: string): void {
    const slot = this.slots.get(id); if (!slot) return
    slot.lastGeoSig = ''
    slot.group.visible = false
    if (slot.xrayMesh) slot.xrayMesh.visible = false
    if (slot.overlay) {
      slot.overlay.mesh.visible = false
      if (slot.overlay.xrayMesh) slot.overlay.xrayMesh.visible = false
    }
    if (slot.isHero) this.heroXrayActive = false
  }

  public disposeSlot(id: string): void {
    const slot = this.slots.get(id); if (!slot) return
    this.slots.delete(id); slot.group.parent?.remove(slot.group)
    slot.quadGeo.dispose(); slot.quadMat.dispose(); slot.depthMat.dispose(); slot.xrayMat?.dispose()
    if (slot.overlay) {
      slot.overlay.geo.dispose(); slot.overlay.mat.dispose()
      slot.overlay.depthMat.dispose(); slot.overlay.xrayMat?.dispose()
    }
    if (slot.isHero) this.heroXrayActive = false
  }

  public sampleSockets(
    id: string, outHandL: THREE.Vector3, outHandR: THREE.Vector3, outSwordTip: THREE.Vector3, outBody: THREE.Vector3,
  ): boolean {
    const slot = this.slots.get(id); if (!slot) return false
    outHandL.copy(slot.handLWorld); outHandR.copy(slot.handRWorld); outSwordTip.copy(slot.weaponRTipWorld)
    const rp = slot.group.parent?.position
    outBody.set(
      (rp?.x ?? 0) + slot.pelvisOffsetWorld.x,
      (rp?.y ?? 0) + slot.bodyCenterY + slot.pelvisOffsetWorld.y,
      (rp?.z ?? 0) + slot.pelvisOffsetWorld.z,
    )
    return true
  }

  public sampleSlotLocalPointWorld(id: string, localX: number, localY: number, outWorld: THREE.Vector3): boolean {
    const slot = this.slots.get(id)
    if (!slot || !slot.group.visible || !slot.quadMesh.visible) return false
    slot.quadMesh.updateWorldMatrix(true, false)
    outWorld.set(localX, localY, 0)
    slot.quadMesh.localToWorld(outWorld)
    return true
  }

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
    this.placeholderTex.dispose()
  }
}
