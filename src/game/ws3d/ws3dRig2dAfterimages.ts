// Pure-2D Rig2D afterimage card pool for Sabers and Vo Dang Quyen ghosts with counter-rotation and pelvisOffset spacing.

import * as THREE from 'three'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { ModularHairId, ModularOutfitId } from './ws3dModularWardrobe'
import {
  readRig2dFrame3d,
  readRig2dFrameDir,
  type Rig2dLoadedActorBundle,
  type Rig2dLoadedSheetBundle,
  type Ws3dRig2dAssetStore,
} from './ws3dRig2dLoader'
import {
  computeRig2dDisplayCenterY,
  computeRig2dTexelM,
  createNearestTarget,
  createRig2dOutlineMaterial,
  createSkyTiltedCardGeo,
  RIG2D_RES_PX,
  RIG2D_SPAN_M,
  RIG2D_WORLD_ELEV_RAD,
  Rig2dDrawBatch,
  selectRig2dSteppedFrameIndex,
  snapDir8Index,
  snapRig2dAnchorToTexelGrid,
} from './ws3dRig2dMath'
import { createRig2dPlaybackState, stepRig2dPlayback } from './ws3dRig2dPlayback'
import {
  buildWardrobeSignature,
  populateRig2dDrawBatch,
  resolveRig2dSlotRenderList,
  type Rig2dResolvedDrawSlot,
} from './ws3dRig2dWardrobe'

export interface Ws3dAfterimageActorHandle {
  readonly root: THREE.Group
  update(dtSec: number, opacity01: number, camYawRad?: number): void
  dispose(): void
}

export interface AfterimageHeroLoadoutState {
  hairId: ModularHairId | null
  outfitId: ModularOutfitId | null
  rightWeaponId: string | null
  leftWeaponId: string | null
}

const MAX_BONE_SCRATCH = 32
const MAX_SLOT_SCRATCH = 32
const MAX_RECYCLED_TARGETS = 24

interface ManagedAfterimageSlot {
  readonly root: THREE.Group
  readonly cardMesh: THREE.Mesh
  readonly cardMat: THREE.MeshBasicMaterial | THREE.ShaderMaterial
  readonly bakedTarget: THREE.WebGLRenderTarget | null
  readonly sheetGeo: THREE.BufferGeometry | null
  readonly sheetPosAttr: THREE.BufferAttribute | null
  readonly sheetUvAttr: THREE.BufferAttribute | null
  readonly packId: string
  readonly requestedClip: string
  readonly playback: ReturnType<typeof createRig2dPlaybackState>
  lastSig: string
  disposed: boolean
}

const PHAP_TUONG_VERT = /* glsl */ `
uniform vec2 uYRange;
varying vec2 vUv;
varying float vHeightFrac;
void main() {
  vUv = uv;
  float spanY = max(0.08, uYRange.y - uYRange.x);
  vHeightFrac = clamp((position.y - uYRange.x) / spanY, 0.0, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const PHAP_TUONG_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
varying float vHeightFrac;
void main() {
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.04) discard;
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 tintBias = mix(vec3(1.0), uColor, 0.35);
  vec3 goldDark = vec3(0.43, 0.20, 0.03) * tintBias;
  vec3 goldMid = vec3(0.86, 0.54, 0.12) * tintBias;
  vec3 goldBright = vec3(1.16, 0.93, 0.50) * tintBias;
  vec3 col = luma < 0.45
    ? mix(goldDark, goldMid, luma / 0.45)
    : mix(goldMid, goldBright, (luma - 0.45) / 0.55);
  float mistFade = mix(0.14, 1.0, smoothstep(0.0, 0.28, vHeightFrac));
  float alpha = clamp(tex.a * uOpacity * mistFade, 0.0, 1.0);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col, alpha);
}
`

function createPhapTuongAfterimageMaterial(
  map: THREE.Texture | null,
  tintHex: number,
  yMin: number,
  yMax: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uOpacity: { value: 0.78 },
      uColor: { value: new THREE.Color(tintHex) },
      uYRange: { value: new THREE.Vector2(yMin, yMax) },
    },
    vertexShader: PHAP_TUONG_VERT,
    fragmentShader: PHAP_TUONG_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

function updateSlotCardMaterial(
  mat: THREE.MeshBasicMaterial | THREE.ShaderMaterial,
  opacity: number,
  tex?: THREE.Texture | null,
  yMin?: number,
  yMax?: number,
): void {
  if (mat instanceof THREE.ShaderMaterial) {
    mat.uniforms.uOpacity!.value = opacity
    if (tex !== undefined && mat.uniforms.uMap!.value !== tex) {
      mat.uniforms.uMap!.value = tex
    }
    if (yMin !== undefined && yMax !== undefined) {
      ;(mat.uniforms.uYRange!.value as THREE.Vector2).set(yMin, yMax)
    }
    return
  }
  mat.opacity = opacity
  if (tex && mat.map !== tex) {
    swapWs3dMaterialMap(mat, tex)
  }
}

function createSheetAfterimageGeo(): {
  readonly geo: THREE.BufferGeometry
  readonly posAttr: THREE.BufferAttribute
  readonly uvAttr: THREE.BufferAttribute
} {
  const geo = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const uvAttr = new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
  uvAttr.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('uv', uvAttr)
  geo.setIndex([0, 1, 2, 0, 2, 3])
  return { geo, posAttr, uvAttr }
}

export class Ws3dRig2dAfterimagePool {
  private renderer: THREE.WebGLRenderer | null = null
  private poolResPx = RIG2D_RES_PX
  private camYawRad = 0
  private readonly cardGeoCache = new Map<string, THREE.PlaneGeometry>()
  private rawTarget = createNearestTarget(true, RIG2D_RES_PX)
  private readonly rawScene = new THREE.Scene()
  private readonly outlineScene = new THREE.Scene()
  private readonly offscreenCam: THREE.OrthographicCamera
  private readonly outlineCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly batch = new Rig2dDrawBatch()
  private readonly outlineMat: THREE.ShaderMaterial
  private readonly outlineQuad: THREE.Mesh
  private readonly recycledTargets: THREE.WebGLRenderTarget[] = []
  private readonly activeSlots = new Set<ManagedAfterimageSlot>()
  private readonly boneMatsScratch = new Float32Array(MAX_BONE_SCRATCH * 6)
  private readonly boneDirsScratch = new Uint8Array(MAX_BONE_SCRATCH)
  private readonly slotOrderScratch = new Uint8Array(MAX_SLOT_SCRATCH)
  private readonly frame3dScratch = new Float32Array(12)
  private readonly snapAnchorScratch = new THREE.Vector3()
  private readonly resolvedSlotsScratch: Rig2dResolvedDrawSlot[] = []
  private heroLoadout: AfterimageHeroLoadoutState = {
    hairId: null,
    outfitId: null,
    rightWeaponId: null,
    leftWeaponId: null,
  }
  private disposed = false

  constructor(private readonly store: Ws3dRig2dAssetStore) {
    const half = RIG2D_SPAN_M * 0.5
    this.offscreenCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20)
    this.offscreenCam.position.set(0, 0, 5)
    this.offscreenCam.lookAt(0, 0, 0)
    this.rawScene.add(this.batch.mesh)

    this.outlineMat = createRig2dOutlineMaterial(this.rawTarget.texture, RIG2D_RES_PX)
    this.outlineQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.outlineMat)
    this.outlineScene.add(this.outlineQuad)
  }

  public setRenderer(renderer: THREE.WebGLRenderer | null): void {
    this.renderer = renderer
  }

  public setCamYawRad(camYawRad: number): void {
    this.camYawRad = camYawRad
  }

  public getCamYawRad(): number {
    return this.camYawRad
  }

  public setHeroLoadout(loadout: AfterimageHeroLoadoutState): void {
    this.heroLoadout = { ...loadout }
  }

  private ensurePoolResolution(resPx: number): void {
    if (resPx <= 0 || resPx === this.poolResPx) return
    this.poolResPx = resPx
    this.rawTarget.dispose()
    this.rawTarget = createNearestTarget(true, resPx)
    if (this.outlineMat.uniforms.uRawMap) this.outlineMat.uniforms.uRawMap.value = this.rawTarget.texture
    ;(this.outlineMat.uniforms.uTexelSize?.value as THREE.Vector2 | undefined)?.set(1 / resPx, 1 / resPx)
  }

  private getOrCreateCardGeo(spanM: number, camCenterY: number): THREE.PlaneGeometry {
    const key = `${spanM.toFixed(4)}|${camCenterY.toFixed(4)}`
    const cached = this.cardGeoCache.get(key)
    if (cached) return cached
    const geo = createSkyTiltedCardGeo(spanM, computeRig2dDisplayCenterY(camCenterY))
    this.cardGeoCache.set(key, geo)
    return geo
  }

  private acquireBakedTarget(resPx: number): THREE.WebGLRenderTarget {
    for (let i = this.recycledTargets.length - 1; i >= 0; i -= 1) {
      const target = this.recycledTargets[i]
      if (target && target.width === resPx) {
        this.recycledTargets.splice(i, 1)
        return target
      }
    }
    return createNearestTarget(false, resPx)
  }

  private releaseBakedTarget(target: THREE.WebGLRenderTarget): void {
    if (this.disposed || this.recycledTargets.length >= MAX_RECYCLED_TARGETS) {
      target.dispose()
      return
    }
    this.recycledTargets.push(target)
  }

  public spawnAfterimage(
    packId: string,
    clipName: string,
    tintHex: number,
    style: 'afterimage' | 'phap_tuong' = 'afterimage',
  ): Ws3dAfterimageActorHandle | null {
    if (this.disposed) return null
    const sheet = this.store.getSheetSync(packId)
    if (sheet) return this.spawnSheetAfterimage(sheet, packId, clipName, tintHex, style)

    const actor = this.store.getActorSync(packId)
    if (!actor) {
      void this.store.loadActorOrSheet(packId)
      return null
    }

    const resPx = actor.def.resPx ?? actor.manifest.resPx
    const spanM = actor.def.spanM ?? actor.manifest.spanM
    const camCenterY = actor.def.camCenterY ?? actor.manifest.camCenterY
    const bakedTarget = this.acquireBakedTarget(resPx)
    const cardGeo = this.getOrCreateCardGeo(spanM, camCenterY)
    const cardMat = style === 'phap_tuong'
      ? createPhapTuongAfterimageMaterial(bakedTarget.texture, tintHex, -spanM * 0.15, spanM * 0.72)
      : new THREE.MeshBasicMaterial({
          map: bakedTarget.texture,
          color: tintHex,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
          blending: THREE.NormalBlending,
          side: THREE.DoubleSide,
          forceSinglePass: true,
          toneMapped: false,
        })
    const cardMesh = new THREE.Mesh(cardGeo, cardMat)
    cardMesh.renderOrder = 22
    cardMesh.frustumCulled = false
    const root = new THREE.Group()
    root.name = `Rig2dAfterimage_${packId}_${clipName}`
    root.add(cardMesh)

    const slot: ManagedAfterimageSlot = {
      root,
      cardMesh,
      cardMat,
      bakedTarget,
      sheetGeo: null,
      sheetPosAttr: null,
      sheetUvAttr: null,
      packId,
      requestedClip: clipName,
      playback: createRig2dPlaybackState(),
      lastSig: '',
      disposed: false,
    }
    this.activeSlots.add(slot)

    return {
      root,
      update: (dtSec, opacity01, camYawOverride) => {
        if (slot.disposed || this.disposed) return
        this.stepSlot(slot, actor, dtSec, opacity01, camYawOverride ?? this.camYawRad)
      },
      dispose: () => {
        if (slot.disposed) return
        slot.disposed = true
        this.activeSlots.delete(slot)
        root.parent?.remove(root)
        cardMat.dispose()
        this.releaseBakedTarget(bakedTarget)
      },
    }
  }

  private spawnSheetAfterimage(
    sheet: Rig2dLoadedSheetBundle,
    packId: string,
    clipName: string,
    tintHex: number,
    style: 'afterimage' | 'phap_tuong' = 'afterimage',
  ): Ws3dAfterimageActorHandle {
    const { geo, posAttr, uvAttr } = createSheetAfterimageGeo()
    const cardMat = style === 'phap_tuong'
      ? createPhapTuongAfterimageMaterial(sheet.textures[0] ?? null, tintHex, 0, 1.55)
      : new THREE.MeshBasicMaterial({
          map: sheet.textures[0] ?? getShared1x1WhiteTexture(),
          color: tintHex,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
          blending: THREE.NormalBlending,
          side: THREE.DoubleSide,
          forceSinglePass: true,
          toneMapped: false,
        })
    const cardMesh = new THREE.Mesh(geo, cardMat)
    cardMesh.renderOrder = 22
    cardMesh.frustumCulled = false
    const root = new THREE.Group()
    root.name = `Rig2dSheetAfterimage_${packId}_${clipName}`
    root.add(cardMesh)

    const slot: ManagedAfterimageSlot = {
      root,
      cardMesh,
      cardMat,
      bakedTarget: null,
      sheetGeo: geo,
      sheetPosAttr: posAttr,
      sheetUvAttr: uvAttr,
      packId,
      requestedClip: clipName,
      playback: createRig2dPlaybackState(),
      lastSig: '',
      disposed: false,
    }
    this.activeSlots.add(slot)

    return {
      root,
      update: (dtSec, opacity01, camYawOverride) => {
        if (slot.disposed || this.disposed) return
        this.stepSheetSlot(slot, sheet, dtSec, opacity01, camYawOverride ?? this.camYawRad)
      },
      dispose: () => {
        if (slot.disposed) return
        slot.disposed = true
        this.activeSlots.delete(slot)
        root.parent?.remove(root)
        geo.dispose()
        cardMat.dispose()
      },
    }
  }

  private stepSheetSlot(
    slot: ManagedAfterimageSlot,
    sheet: Rig2dLoadedSheetBundle,
    dtSec: number,
    opacity01: number,
    camYawRad: number,
  ): void {
    const step = stepRig2dPlayback(slot.playback, {
      dtSec,
      requestedClip: slot.requestedClip,
      hasClip: (id) => sheet.clips.has(id),
      getDurationSec: (id) => (sheet.clips.get(id)?.durationMs ?? 1000) / 1000,
      ...(!slot.playback.hasSteppedOnce && dtSec > 0 ? { startOffsetSec: dtSec } : {}),
    })
    const clipMeta = sheet.clips.get(step.clipName) ?? sheet.clips.values().next().value
    if (!clipMeta || !slot.sheetGeo || !slot.sheetPosAttr || !slot.sheetUvAttr) return

    const frameIdx = selectRig2dSteppedFrameIndex(
      step.normalizedTimeSec,
      clipMeta.durationMs,
      clipMeta.frameCount,
      clipMeta.loop,
    )
    const absFrameIdx = Math.max(0, Math.min(sheet.def.frames3d.length - 1, clipMeta.firstFrameIdx + frameIdx))
    const actorYawRad = slot.root.rotation.y
    const dirCount = Math.max(1, sheet.def.dirs.length)
    const dirIdx = snapDir8Index(actorYawRad, camYawRad) % dirCount

    slot.cardMesh.rotation.order = 'YXZ'
    slot.cardMesh.rotation.set(-RIG2D_WORLD_ELEV_RAD, camYawRad - actorYawRad, 0)

    const pel = sheet.def.frames3d[absFrameIdx]?.[0] ?? [0, 0, 0]
    const lx = pel[0] * 0.001
    const ly = Math.max(0, pel[1] * 0.001)
    const lz = pel[2] * 0.001
    const cActor = Math.cos(actorYawRad)
    const sActor = Math.sin(actorYawRad)
    const wx = slot.root.position.x + lx * cActor + lz * sActor
    const wy = slot.root.position.y + ly
    const wz = slot.root.position.z - lx * sActor + lz * cActor
    const texelM = computeRig2dTexelM(sheet.def.spanM, sheet.def.resPx)
    const snapped = snapRig2dAnchorToTexelGrid(wx, wy, wz, camYawRad, this.snapAnchorScratch, texelM)
    const dx = snapped.x - slot.root.position.x
    const dy = snapped.y - slot.root.position.y
    const dz = snapped.z - slot.root.position.z
    slot.cardMesh.position.set(dx * cActor - dz * sActor, dy, dx * sActor + dz * cActor)

    const cl = Math.max(0, Math.min(1, opacity01))
    updateSlotCardMaterial(slot.cardMat, cl)
    slot.cardMesh.visible = cl > 0.01

    const clampBakedLift = step.clipName === 'khinh_cong_leap' || step.clipName === 'khinh_cong_descend'
    const sig = `${sheet.def.id}|${absFrameIdx}|${dirIdx}|${clampBakedLift ? 1 : 0}`
    if (sig === slot.lastSig) return
    slot.lastSig = sig

    const fd = sheet.def.framesDir[absFrameIdx * dirCount + dirIdx] ?? sheet.def.framesDir[0]
    if (!fd) return
    const [pageIdx, u0, v0, u1, v1, wM, hM, anchorX, rawAnchorY] = fd
    const anchorY = clampBakedLift ? Math.max(0, rawAnchorY) : rawAnchorY
    const tex = sheet.textures[pageIdx] ?? sheet.textures[0] ?? null
    const x0 = -anchorX * wM
    const x1 = (1 - anchorX) * wM
    const y0 = -anchorY * hM
    const y1 = (1 - anchorY) * hM
    updateSlotCardMaterial(slot.cardMat, cl, tex, y0, y1)
    const pos = slot.sheetPosAttr.array as Float32Array
    pos[0] = x0; pos[1] = y0; pos[2] = 0
    pos[3] = x1; pos[4] = y0; pos[5] = 0
    pos[6] = x1; pos[7] = y1; pos[8] = 0
    pos[9] = x0; pos[10] = y1; pos[11] = 0
    const uv = slot.sheetUvAttr.array as Float32Array
    uv[0] = u0; uv[1] = v0; uv[2] = u1; uv[3] = v0
    uv[4] = u1; uv[5] = v1; uv[6] = u0; uv[7] = v1
    slot.sheetPosAttr.needsUpdate = true
    slot.sheetUvAttr.needsUpdate = true
    slot.sheetGeo.computeBoundingSphere()
  }

  private stepSlot(
    slot: ManagedAfterimageSlot,
    actor: Rig2dLoadedActorBundle,
    dtSec: number,
    opacity01: number,
    camYawRad: number,
  ): void {
    const bank = actor.bank
    const step = stepRig2dPlayback(slot.playback, {
      dtSec,
      requestedClip: slot.requestedClip,
      hasClip: (id) => bank.clips.has(id),
      getDurationSec: (id) => (bank.clips.get(id)?.durationMs ?? 1000) / 1000,
    })
    const clipMeta = bank.clips.get(step.clipName) ?? bank.clips.values().next().value
    if (!clipMeta) return

    const frameIdx = selectRig2dSteppedFrameIndex(
      step.normalizedTimeSec,
      clipMeta.durationMs,
      clipMeta.frameCount,
      clipMeta.loop,
    )
    const absFrameIdx = clipMeta.firstFrameIdx + frameIdx
    const actorYawRad = slot.root.rotation.y
    const dirIdx = snapDir8Index(actorYawRad, camYawRad)

    // Counter-rotate child card by (camYawRad - root.rotation.y) and counter-tilt perpendicular to world camera pitch.
    slot.cardMesh.rotation.order = 'YXZ'
    slot.cardMesh.rotation.set(-RIG2D_WORLD_ELEV_RAD, camYawRad - actorYawRad, 0)

    const poseFlags = readRig2dFrame3d(bank, absFrameIdx, this.frame3dScratch)
    const lx = this.frame3dScratch[0] ?? 0
    const ly = Math.max(0, this.frame3dScratch[1] ?? 0)
    const lz = this.frame3dScratch[2] ?? 0
    const cActor = Math.cos(actorYawRad)
    const sActor = Math.sin(actorYawRad)
    const wx = slot.root.position.x + lx * cActor + lz * sActor
    const wy = slot.root.position.y + ly
    const wz = slot.root.position.z - lx * sActor + lz * cActor
    const texelM = computeRig2dTexelM(
      actor.def.spanM ?? actor.manifest.spanM,
      actor.def.resPx ?? actor.manifest.resPx,
    )
    const snapped = snapRig2dAnchorToTexelGrid(wx, wy, wz, camYawRad, this.snapAnchorScratch, texelM)
    const dx = snapped.x - slot.root.position.x
    const dy = snapped.y - slot.root.position.y
    const dz = snapped.z - slot.root.position.z
    slot.cardMesh.position.set(dx * cActor - dz * sActor, dy, dx * sActor + dz * cActor)

    const cl = Math.max(0, Math.min(1, opacity01))
    updateSlotCardMaterial(slot.cardMat, cl)
    slot.cardMesh.visible = cl > 0.01

    const isHeroPack = actor.manifest.actors[slot.packId]?.kind === 'actor'
    const outfit = isHeroPack && this.heroLoadout.outfitId ? this.store.getModularSync(this.heroLoadout.outfitId) : null
    const hair = isHeroPack && this.heroLoadout.hairId ? this.store.getModularSync(this.heroLoadout.hairId) : null
    const weaponR =
      isHeroPack && this.heroLoadout.rightWeaponId ? this.store.getWeaponSync(this.heroLoadout.rightWeaponId) : null
    const weaponL =
      isHeroPack && this.heroLoadout.leftWeaponId ? this.store.getWeaponSync(this.heroLoadout.leftWeaponId) : null

    const wSig = buildWardrobeSignature(slot.packId, outfit, hair, weaponR, weaponL)
    const renderSig = `${step.clipName}|${frameIdx}|${dirIdx}|${wSig}`
    if (renderSig === slot.lastSig || !this.renderer) return
    slot.lastSig = renderSig

    readRig2dFrameDir(
      bank,
      absFrameIdx,
      dirIdx,
      this.boneMatsScratch,
      this.boneDirsScratch,
      this.slotOrderScratch,
    )
    const slotView = this.slotOrderScratch.subarray(0, bank.slotCount)
    resolveRig2dSlotRenderList(
      slotView,
      actor.manifest.slots,
      actor,
      outfit,
      hair,
      weaponR,
      weaponL,
      19,
      20,
      this.resolvedSlotsScratch,
    )
    populateRig2dDrawBatch({
      batch: this.batch,
      resolvedSlots: this.resolvedSlotsScratch,
      dirs: actor.manifest.dirs,
      primaryDirIdx: dirIdx,
      poseFlags,
      liveBoneMats: this.boneMatsScratch,
      liveBoneDirs: this.boneDirsScratch,
      actor,
      outfit,
      hair,
      weaponR,
      weaponL,
    })

    const resPx = actor.def.resPx ?? actor.manifest.resPx
    const spanM = actor.def.spanM ?? actor.manifest.spanM
    this.ensurePoolResolution(resPx)
    if (!slot.bakedTarget) return
    this.renderBatchToTarget(slot.bakedTarget, spanM)
  }

  private renderBatchToTarget(
    bakedTarget: THREE.WebGLRenderTarget,
    spanM: number,
  ): void {
    const renderer = this.renderer
    if (!renderer) return
    const half = spanM * 0.5
    this.offscreenCam.left = -half
    this.offscreenCam.right = half
    this.offscreenCam.top = half
    this.offscreenCam.bottom = -half
    this.offscreenCam.position.set(0, 0, 5)
    this.offscreenCam.lookAt(0, 0, 0)
    this.offscreenCam.updateProjectionMatrix()

    const prevTarget = renderer.getRenderTarget()
    const prevClearColor = renderer.getClearColor(new THREE.Color())
    const prevClearAlpha = renderer.getClearAlpha()
    const prevTone = renderer.toneMapping
    const prevShadow = renderer.shadowMap.enabled
    try {
      renderer.toneMapping = THREE.NoToneMapping
      renderer.shadowMap.enabled = false
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(this.rawTarget)
      renderer.clear()
      renderer.render(this.rawScene, this.offscreenCam)
      renderer.setRenderTarget(bakedTarget)
      renderer.clear()
      renderer.render(this.outlineScene, this.outlineCam)
    } finally {
      renderer.toneMapping = prevTone
      renderer.shadowMap.enabled = prevShadow
      renderer.setClearColor(prevClearColor, prevClearAlpha)
      renderer.setRenderTarget(prevTarget)
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const slot of [...this.activeSlots]) {
      slot.disposed = true
      slot.root.parent?.remove(slot.root)
      slot.cardMat.dispose()
      slot.bakedTarget?.dispose()
      slot.sheetGeo?.dispose()
    }
    this.activeSlots.clear()
    for (const t of this.recycledTargets) t.dispose()
    this.recycledTargets.length = 0
    this.batch.dispose()
    this.rawTarget.dispose()
    this.outlineQuad.geometry.dispose()
    this.outlineMat.dispose()
    for (const geo of this.cardGeoCache.values()) geo.dispose()
    this.cardGeoCache.clear()
  }
}
