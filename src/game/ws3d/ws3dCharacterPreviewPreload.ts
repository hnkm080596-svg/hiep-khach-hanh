// Pure-2D 176px (31.36 px/m) Creation preview preloader and shared 1x NearestFilter Rig2D GPU stage for Scene 01B.

import * as THREE from 'three'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import {
  readRig2dFrameDir,
  Ws3dRig2dAssetStore,
  type Rig2dLoadedActorBundle,
  type Rig2dLoadedModularBundle,
  type Rig2dLoadedSheetBundle,
} from './ws3dRig2dLoader'
import {
  createNearestTarget,
  createRig2dOutlineMaterial,
  RIG2D_BUST_CAM_CENTER_Y,
  RIG2D_BUST_RES_PX,
  RIG2D_BUST_SPAN_M,
  RIG2D_CAM_CENTER_Y,
  RIG2D_SPAN_M,
  Rig2dDrawBatch,
  selectRig2dSteppedFrameIndex,
  smoothHeroMortalIdleFrameIndex,
} from './ws3dRig2dMath'
import {
  populateRig2dDrawBatch,
  resolveRig2dSlotRenderList,
  type Rig2dResolvedDrawSlot,
} from './ws3dRig2dWardrobe'

export const CHARACTER_PREVIEW_ACTOR_PACK_IDS = ['hero_mortal_auth'] as const
export const CHARACTER_PREVIEW_ANIM_PACKS: readonly string[] = []

export type PreviewFramingMode = 'waist_up' | 'full'

export interface BustPreviewRenderInput {
  readonly actor: Rig2dLoadedActorBundle
  readonly hair: Rig2dLoadedModularBundle | null
  readonly outfit: Rig2dLoadedModularBundle | null
  readonly clipName: string
  readonly timeSec: number
  readonly framing: PreviewFramingMode
  readonly targetCanvas: HTMLCanvasElement
  readonly targetCtx: CanvasRenderingContext2D
  readonly widthCss: number
  readonly heightCss: number
}

export interface SheetPreviewRenderInput {
  readonly sheet: Rig2dLoadedSheetBundle
  readonly clipName: string
  readonly timeSec: number
  readonly dirIdx?: number
  readonly targetCanvas: HTMLCanvasElement
  readonly targetCtx: CanvasRenderingContext2D
  readonly widthCss: number
  readonly heightCss: number
}

export interface SharedCharacterPreviewGpuRig {
  renderBustToCanvas(input: BustPreviewRenderInput): void
  renderSheetToCanvas(input: SheetPreviewRenderInput): void
  warmupPipeline(): void
  isContextLost(): boolean
  dispose(): void
}

export interface CharacterPreview3dPreloadResult {
  readonly manifestReady: boolean
  readonly loadedActorPacks: readonly string[]
  readonly loadedAnimPacks: readonly string[]
  readonly gpuWarmed: boolean
}

export interface CharacterPreview3dPreloadOptions {
  readonly onProgress?: (progress01: number) => void
  readonly skipGpuWarmup?: boolean
}

const MAX_SCRATCH = 32
let sharedRig2dStore: Ws3dRig2dAssetStore | null = null
let sharedGpuRig: SharedCharacterPreviewGpuRig | null = null
let preloadPromise: Promise<CharacterPreview3dPreloadResult> | null = null
let activeStageCount = 0

export function getSharedCharacterPreviewRig2dStore(): Ws3dRig2dAssetStore {
  if (!sharedRig2dStore) sharedRig2dStore = new Ws3dRig2dAssetStore()
  return sharedRig2dStore
}

export interface PreviewCropRect {
  readonly sx: number
  readonly sy: number
  readonly cropPx: number
}

export interface PreviewBlitPlacement {
  readonly dx: number
  readonly dy: number
  readonly drawSize: number
  readonly intScale: number
}

export function resolvePreviewCropRect(
  srcPx: number,
  framing: PreviewFramingMode,
  bustSpanM: number,
  fullSpanM: number,
): PreviewCropRect {
  if (framing === 'waist_up') {
    if (bustSpanM < fullSpanM * 0.99) {
      return { sx: 0, sy: 0, cropPx: srcPx }
    }
    const cropPx = Math.max(1, Math.round((srcPx * 46) / 176))
    return {
      sx: Math.round((srcPx - cropPx) * 0.5),
      sy: Math.round((srcPx * 50) / 176),
      cropPx,
    }
  }
  const cropPx = Math.max(1, Math.round((srcPx * 76) / 176))
  return {
    sx: Math.round((srcPx - cropPx) * 0.5),
    sy: Math.round((srcPx - cropPx) * 0.5),
    cropPx,
  }
}

export function computePreviewBlitPlacement(
  targetW: number,
  targetH: number,
  cropPx: number,
): PreviewBlitPlacement {
  const avail = Math.min(targetW, targetH)
  const intScale = Math.max(1, Math.floor(avail / cropPx))
  const drawSize = avail >= cropPx ? cropPx * intScale : avail
  return {
    dx: Math.round((targetW - drawSize) * 0.5),
    dy: Math.round((targetH - drawSize) * 0.5),
    drawSize,
    intScale,
  }
}

const SHEET_PREVIEW_PX = 56

interface SheetPreviewStageRig {
  readonly scene: THREE.Scene
  readonly cam: THREE.OrthographicCamera
  readonly geo: THREE.BufferGeometry
  readonly posAttr: THREE.BufferAttribute
  readonly uvAttr: THREE.BufferAttribute
  readonly mat: THREE.MeshBasicMaterial
}

function createSheetPreviewStageRig(): SheetPreviewStageRig {
  const scene = new THREE.Scene()
  const cam = new THREE.OrthographicCamera(
    -SHEET_PREVIEW_PX * 0.5, SHEET_PREVIEW_PX * 0.5,
    SHEET_PREVIEW_PX * 0.5, -SHEET_PREVIEW_PX * 0.5,
    0.1, 10,
  )
  cam.position.set(0, 0, 5)
  cam.lookAt(0, 0, 0)
  const geo = new THREE.BufferGeometry()
  const posAttr = new THREE.BufferAttribute(new Float32Array([-16, -20, 0, 16, -20, 0, 16, 20, 0, -16, 20, 0]), 3)
  posAttr.setUsage(THREE.DynamicDrawUsage)
  const uvAttr = new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2)
  uvAttr.setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('uv', uvAttr)
  geo.setIndex([0, 1, 2, 0, 2, 3])
  const mat = new THREE.MeshBasicMaterial({
    map: getShared1x1WhiteTexture(), transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
  const quad = new THREE.Mesh(geo, mat)
  quad.frustumCulled = false
  scene.add(quad)
  return { scene, cam, geo, posAttr, uvAttr, mat }
}

function renderSheetFrameToTargetCanvas(
  input: SheetPreviewRenderInput,
  rig: SheetPreviewStageRig,
  renderer: THREE.WebGLRenderer,
  webglCanvas: HTMLCanvasElement,
  ensureResPx: (px: number) => void,
): void {
  const { sheet } = input
  const clipMeta = sheet.clips.get(input.clipName) ?? sheet.clips.get('idle') ?? sheet.clips.values().next().value
  if (!clipMeta) return
  const rawFrameIdx = selectRig2dSteppedFrameIndex(input.timeSec, clipMeta.durationMs, clipMeta.frameCount, clipMeta.loop)
  const frameIdx = smoothHeroMortalIdleFrameIndex(sheet.def.id ?? '', input.clipName, rawFrameIdx, clipMeta.frameCount)
  const dirCount = Math.max(1, sheet.def.dirs.length)
  const dirIdx = Math.max(0, Math.min(dirCount - 1, input.dirIdx ?? 0))
  const absFrameIdx = Math.max(0, Math.min(sheet.def.frames3d.length - 1, clipMeta.firstFrameIdx + frameIdx))
  const fd = sheet.def.framesDir[absFrameIdx * dirCount + dirIdx] ?? sheet.def.framesDir[0]
  if (!fd) return
  const [pageIdx, u0, v0, u1, v1, wM, hM, anchorX, anchorY] = fd
  const tex = sheet.textures[pageIdx] ?? sheet.textures[0]
  if (!tex) return
  const texelM = sheet.def.spanM / Math.max(1, sheet.def.resPx)
  const wPx = wM / Math.max(1e-5, texelM)
  const hPx = hM / Math.max(1e-5, texelM)
  const footY = -18
  const x0 = -anchorX * wPx, x1 = (1 - anchorX) * wPx
  const y0 = footY - anchorY * hPx, y1 = footY + (1 - anchorY) * hPx
  const pos = rig.posAttr.array as Float32Array
  pos[0] = x0; pos[1] = y0; pos[2] = 0; pos[3] = x1; pos[4] = y0; pos[5] = 0
  pos[6] = x1; pos[7] = y1; pos[8] = 0; pos[9] = x0; pos[10] = y1; pos[11] = 0
  const uv = rig.uvAttr.array as Float32Array
  uv[0] = u0; uv[1] = v0; uv[2] = u1; uv[3] = v0; uv[4] = u1; uv[5] = v1; uv[6] = u0; uv[7] = v1
  rig.posAttr.needsUpdate = true; rig.uvAttr.needsUpdate = true
  swapWs3dMaterialMap(rig.mat, tex)

  ensureResPx(SHEET_PREVIEW_PX)
  renderer.setClearColor(0x000000, 0); renderer.setRenderTarget(null); renderer.clear()
  renderer.render(rig.scene, rig.cam)

  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
  const targetW = Math.max(1, Math.round(input.widthCss * dpr))
  const targetH = Math.max(1, Math.round(input.heightCss * dpr))
  if (input.targetCanvas.width !== targetW || input.targetCanvas.height !== targetH) {
    input.targetCanvas.width = targetW; input.targetCanvas.height = targetH
  }
  input.targetCtx.clearRect(0, 0, targetW, targetH)
  input.targetCtx.imageSmoothingEnabled = false
  const { dx, dy, drawSize } = computePreviewBlitPlacement(targetW, targetH, SHEET_PREVIEW_PX)
  input.targetCtx.drawImage(webglCanvas, 0, 0, SHEET_PREVIEW_PX, SHEET_PREVIEW_PX, dx, dy, drawSize, drawSize)
}

function createSharedBustGpuRig(): SharedCharacterPreviewGpuRig | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = RIG2D_BUST_RES_PX
  canvas.height = RIG2D_BUST_RES_PX

  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    })
  } catch {
    return null
  }
  renderer.setPixelRatio(1)
  renderer.setSize(RIG2D_BUST_RES_PX, RIG2D_BUST_RES_PX, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping

  let curBustResPx = RIG2D_BUST_RES_PX
  let rawTarget = createNearestTarget(true, RIG2D_BUST_RES_PX)
  const rawScene = new THREE.Scene()
  const outlineScene = new THREE.Scene()
  const half = RIG2D_SPAN_M * 0.5
  const offscreenCam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20)
  const outlineCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const batch = new Rig2dDrawBatch()
  rawScene.add(batch.mesh)

  const outlineMat = createRig2dOutlineMaterial(rawTarget.texture, RIG2D_BUST_RES_PX)
  const outlineQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), outlineMat)
  outlineScene.add(outlineQuad)
  const sheetRig = createSheetPreviewStageRig()

  const boneMats = new Float32Array(MAX_SCRATCH * 6)
  const boneDirs = new Uint8Array(MAX_SCRATCH)
  const slotOrder = new Uint8Array(MAX_SCRATCH)
  const resolvedSlots: Rig2dResolvedDrawSlot[] = []
  let contextLost = false
  let disposed = false

  const onLost = (e: Event): void => { e.preventDefault(); contextLost = true }
  const onRestored = (): void => { contextLost = false }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)

  const ensureBustResPx = (resPx: number): void => {
    if (resPx <= 0 || resPx === curBustResPx) return
    curBustResPx = resPx
    canvas.width = resPx
    canvas.height = resPx
    renderer.setSize(resPx, resPx, false)
    rawTarget.dispose()
    rawTarget = createNearestTarget(true, resPx)
    if (outlineMat.uniforms.uRawMap) outlineMat.uniforms.uRawMap.value = rawTarget.texture
    ;(outlineMat.uniforms.uTexelSize?.value as THREE.Vector2 | undefined)?.set(1 / resPx, 1 / resPx)
  }

  const configureFraming = (
    framing: PreviewFramingMode,
    bustSpanM = RIG2D_BUST_SPAN_M,
    bustCamCenterY = RIG2D_BUST_CAM_CENTER_Y,
    fullSpanM = RIG2D_SPAN_M,
    bankCamCenterY = RIG2D_CAM_CENTER_Y,
    actorCamCenterY = RIG2D_CAM_CENTER_Y,
  ): void => {
    const useBustZoom = framing === 'waist_up' && bustSpanM < fullSpanM * 0.99
    const viewHalf = useBustZoom ? bustSpanM * 0.5 : fullSpanM * 0.5
    const centerY = useBustZoom ? bustCamCenterY - bankCamCenterY : actorCamCenterY - bankCamCenterY
    offscreenCam.left = -viewHalf; offscreenCam.right = viewHalf
    offscreenCam.top = viewHalf; offscreenCam.bottom = -viewHalf
    offscreenCam.position.set(0, centerY, 5)
    offscreenCam.lookAt(0, centerY, 0)
    offscreenCam.updateProjectionMatrix()
  }

  return {
    isContextLost: () => contextLost,
    warmupPipeline(): void {
      if (disposed || contextLost) return
      configureFraming('full')
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(rawTarget); renderer.clear(); renderer.render(rawScene, offscreenCam)
      renderer.setRenderTarget(null); renderer.clear(); renderer.render(outlineScene, outlineCam)
    },
    renderBustToCanvas(input: BustPreviewRenderInput): void {
      if (disposed || contextLost) return
      const bank = input.actor.bank
      const clipMeta =
        bank.clips.get(input.clipName) ?? bank.clips.get('idle') ?? bank.clips.values().next().value
      if (!clipMeta) return
      const frameIdx = selectRig2dSteppedFrameIndex(
        input.timeSec,
        clipMeta.durationMs,
        clipMeta.frameCount,
        clipMeta.loop,
      )
      readRig2dFrameDir(bank, clipMeta.firstFrameIdx + frameIdx, 0, boneMats, boneDirs, slotOrder)
      resolveRig2dSlotRenderList(
        slotOrder.subarray(0, bank.slotCount),
        input.actor.manifest.slots,
        input.actor,
        input.outfit,
        input.hair,
        null,
        null,
        19,
        20,
        resolvedSlots,
      )
      populateRig2dDrawBatch({
        batch,
        resolvedSlots,
        dirs: ['south'],
        primaryDirIdx: 0,
        poseFlags: 0,
        liveBoneMats: boneMats,
        liveBoneDirs: boneDirs,
        actor: input.actor,
        outfit: input.outfit,
        hair: input.hair,
        weaponR: null,
        weaponL: null,
      })

      const manifest = input.actor.manifest
      const bustSpanM = manifest.bustSpanM ?? RIG2D_BUST_SPAN_M
      const fullSpanM = input.actor.def.spanM ?? manifest.spanM
      ensureBustResPx(manifest.bustResPx ?? RIG2D_BUST_RES_PX)
      configureFraming(
        input.framing,
        bustSpanM,
        manifest.bustCamCenterY ?? RIG2D_BUST_CAM_CENTER_Y,
        fullSpanM,
        manifest.camCenterY,
        input.actor.def.camCenterY ?? manifest.camCenterY,
      )
      renderer.setClearColor(0x000000, 0)
      renderer.setRenderTarget(rawTarget); renderer.clear(); renderer.render(rawScene, offscreenCam)
      renderer.setRenderTarget(null); renderer.clear(); renderer.render(outlineScene, outlineCam)

      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1
      const targetW = Math.max(1, Math.round(input.widthCss * dpr))
      const targetH = Math.max(1, Math.round(input.heightCss * dpr))
      if (input.targetCanvas.width !== targetW || input.targetCanvas.height !== targetH) {
        input.targetCanvas.width = targetW
        input.targetCanvas.height = targetH
      }
      const ctx = input.targetCtx
      ctx.clearRect(0, 0, targetW, targetH)
      ctx.imageSmoothingEnabled = false
      const { sx, sy, cropPx } = resolvePreviewCropRect(curBustResPx, input.framing, bustSpanM, fullSpanM)
      const { dx, dy, drawSize } = computePreviewBlitPlacement(targetW, targetH, cropPx)
      ctx.drawImage(canvas, sx, sy, cropPx, cropPx, dx, dy, drawSize, drawSize)
    },
    renderSheetToCanvas(input: SheetPreviewRenderInput): void {
      if (disposed || contextLost) return
      renderSheetFrameToTargetCanvas(input, sheetRig, renderer, canvas, ensureBustResPx)
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      batch.dispose(); rawTarget.dispose(); outlineQuad.geometry.dispose(); outlineMat.dispose()
      sheetRig.geo.dispose(); sheetRig.mat.dispose()
      renderer.dispose()
    },
  }
}

export function acquireSharedPreviewGpuRig(): SharedCharacterPreviewGpuRig | null {
  if (!sharedGpuRig || sharedGpuRig.isContextLost()) {
    sharedGpuRig?.dispose()
    sharedGpuRig = createSharedBustGpuRig()
  }
  return sharedGpuRig
}

export function registerPreviewStageMount(): void { activeStageCount += 1 }
export function unregisterPreviewStageMount(): void { activeStageCount = Math.max(0, activeStageCount - 1) }

export async function preloadCharacterPreview3dAssets(
  options: CharacterPreview3dPreloadOptions = {},
): Promise<CharacterPreview3dPreloadResult> {
  if (preloadPromise) return preloadPromise
  const store = getSharedCharacterPreviewRig2dStore()
  const emit = options.onProgress

  preloadPromise = (async (): Promise<CharacterPreview3dPreloadResult> => {
    emit?.(0.05)
    const manifest = await store.loadManifest()
    if (!manifest) {
      emit?.(1)
      return { manifestReady: false, loadedActorPacks: [], loadedAnimPacks: [], gpuWarmed: false }
    }
    const total = CHARACTER_PREVIEW_ACTOR_PACK_IDS.length + 1
    let done = 1
    const bump = (): void => { done += 1; emit?.(Math.min(0.95, done / Math.max(1, total))) }

    const actorResults = await Promise.all(
      CHARACTER_PREVIEW_ACTOR_PACK_IDS.map(async (id) => {
        const res = await store.loadActorOrSheet(id)
        bump()
        return res ? id : null
      }),
    )

    const loadedActorPacks: readonly string[] = actorResults.filter(
      (id): id is (typeof CHARACTER_PREVIEW_ACTOR_PACK_IDS)[number] => id !== null,
    )
    const loadedAnimPacks: readonly string[] = []
    let gpuWarmed = false
    if (!options.skipGpuWarmup) {
      const rig = acquireSharedPreviewGpuRig()
      if (rig) { rig.warmupPipeline(); gpuWarmed = true }
    }
    emit?.(1)
    return { manifestReady: true, loadedActorPacks, loadedAnimPacks, gpuWarmed }
  })().finally(() => {
    preloadPromise = null
  })
  return preloadPromise
}

export function releaseCharacterCreationPreviewGpu(): void {
  if (activeStageCount > 0) return
  sharedGpuRig?.dispose()
  sharedGpuRig = null
  sharedRig2dStore?.disposeAll()
  sharedRig2dStore = null
  preloadPromise = null
}

export function resetSharedCharacterPreviewState(): void {
  activeStageCount = 0
  releaseCharacterCreationPreviewGpu()
}
