// Scene 01B pure-2D 384x384 Rig2D Creation Bust preview stage controller and DOM canvas host.

import type { CharacterGender } from '@/core/character/CharacterCreationSystem'
import {
  acquireSharedPreviewGpuRig,
  getSharedCharacterPreviewRig2dStore,
  registerPreviewStageMount,
  unregisterPreviewStageMount,
  type PreviewFramingMode,
  type SharedCharacterPreviewGpuRig,
} from './ws3dCharacterPreviewPreload'
import { HERO_MORTAL_AUTH_PACK_ID } from './ws3dHeroSheetResolver'
import { resolveGenderSafeModularWardrobe, type ModularHairId, type ModularOutfitId } from './ws3dModularWardrobe'
import type { Rig2dLoadedActorBundle, Rig2dLoadedModularBundle, Rig2dLoadedSheetBundle } from './ws3dRig2dLoader'
import { RIG2D_BUST_RES_PX } from './ws3dRig2dMath'

export type PreviewPoseMode = 'selected' | 'unselected'
export type { PreviewFramingMode }

export interface CharacterPreviewOptions {
  readonly packId?: string
  readonly gender?: CharacterGender
  readonly hairId?: ModularHairId | null
  readonly outfitId?: ModularOutfitId | null
  readonly poseMode: PreviewPoseMode
  readonly framing?: PreviewFramingMode
  readonly clipName?: string
  readonly dirIdx?: number
}

export interface CharacterPreviewStageHandle {
  update(options: CharacterPreviewOptions): void
  dispose(): void
}

const SELECTED_CLIP = 'idle_relaxed_07'
const UNSELECTED_CLIP = 'idle_relaxed_01'
const SELECTED_FRAME_INTERVAL_MS = 100
const UNSELECTED_FRAME_INTERVAL_MS = 167

function computeCanvasSize(container: HTMLElement): { readonly w: number; readonly h: number } {
  return {
    w: Math.max(container.clientWidth || RIG2D_BUST_RES_PX, 260),
    h: Math.max(container.clientHeight || RIG2D_BUST_RES_PX, 260),
  }
}

function createNoopStageHandle(): CharacterPreviewStageHandle {
  return { update: () => {}, dispose: () => {} }
}

class Rig2dBustStageController {
  private readonly store = getSharedCharacterPreviewRig2dStore()
  private currentOpts: CharacterPreviewOptions
  private activeSheet: Rig2dLoadedSheetBundle | null = null
  private activeActor: Rig2dLoadedActorBundle | null = null
  private activeHair: Rig2dLoadedModularBundle | null = null
  private activeOutfit: Rig2dLoadedModularBundle | null = null
  private pendingRender = true
  private animTimeSec = 0
  private lastSteppedIdx = -1
  private loadSeq = 0
  private disposed = false

  constructor(initial: CharacterPreviewOptions) {
    this.currentOpts = initial
    this.syncAssets()
  }

  public hasActiveActor(): boolean {
    return this.activeSheet !== null || this.activeActor !== null
  }

  public needsImmediateRender(): boolean {
    return this.pendingRender && this.hasActiveActor()
  }

  public getTargetFrameIntervalMs(): number {
    return this.currentOpts.poseMode === 'selected'
      ? SELECTED_FRAME_INTERVAL_MS
      : UNSELECTED_FRAME_INTERVAL_MS
  }

  public getFraming(): PreviewFramingMode {
    return this.currentOpts.framing ?? 'full'
  }

  public markDirty(): void {
    this.pendingRender = true
  }

  public update(options: CharacterPreviewOptions): void {
    const changed =
      options.packId !== this.currentOpts.packId ||
      options.gender !== this.currentOpts.gender ||
      options.hairId !== this.currentOpts.hairId ||
      options.outfitId !== this.currentOpts.outfitId ||
      options.poseMode !== this.currentOpts.poseMode ||
      options.framing !== this.currentOpts.framing ||
      options.clipName !== this.currentOpts.clipName ||
      options.dirIdx !== this.currentOpts.dirIdx
    this.currentOpts = options
    if (changed) {
      this.pendingRender = true
      this.syncAssets()
    }
  }

  private resolveTargetPackId(): string {
    if (this.currentOpts.packId?.trim()) return this.currentOpts.packId.trim()
    return HERO_MORTAL_AUTH_PACK_ID
  }

  private syncAssets(): void {
    if (this.disposed) return
    const seq = ++this.loadSeq
    const packId = this.resolveTargetPackId()
    const syncSheet = this.store.getSheetSync?.(packId) ?? null
    if (syncSheet) {
      this.activeSheet = syncSheet
      this.activeActor = null
      this.activeHair = null
      this.activeOutfit = null
      this.pendingRender = true
      return
    }
    if (packId === HERO_MORTAL_AUTH_PACK_ID) {
      void this.syncSheetAsync(seq, packId)
      return
    }
    const actorId = this.currentOpts.gender === 'female' ? 'vo_mon_nu_dd001' : 'vo_mon_nam_ba026'
    const safeWardrobe = resolveGenderSafeModularWardrobe(
      actorId,
      this.currentOpts.hairId ?? undefined,
      this.currentOpts.outfitId ?? undefined,
    )
    const hairId = safeWardrobe.hairId !== 'default' ? safeWardrobe.hairId : null
    const outfitId = safeWardrobe.outfitId !== 'default' ? safeWardrobe.outfitId : null
    const syncActor = this.store.getBustActorSync(actorId)
    const syncHair = hairId ? this.store.getBustModularSync(hairId) : null
    const syncOutfit = outfitId ? this.store.getBustModularSync(outfitId) : null
    if (syncActor && (!hairId || syncHair) && (!outfitId || syncOutfit)) {
      this.activeSheet = null
      this.activeActor = syncActor
      this.activeHair = syncHair
      this.activeOutfit = syncOutfit
      this.pendingRender = true
      return
    }
    void this.syncAssetsAsync(seq, actorId, hairId, outfitId)
  }

  private async syncSheetAsync(seq: number, packId: string): Promise<void> {
    const sheet = await this.store.loadSheet(packId)
    if (this.disposed || seq !== this.loadSeq) return
    this.activeSheet = sheet
    this.activeActor = null
    this.activeHair = null
    this.activeOutfit = null
    this.pendingRender = true
  }

  private async syncAssetsAsync(
    seq: number,
    actorId: string,
    hairId: ModularHairId | null,
    outfitId: ModularOutfitId | null,
  ): Promise<void> {
    const [actor, hair, outfit] = await Promise.all([
      this.store.loadBustActor(actorId),
      hairId ? this.store.loadBustModular(hairId) : Promise.resolve(null),
      outfitId ? this.store.loadBustModular(outfitId) : Promise.resolve(null),
    ])
    if (this.disposed || seq !== this.loadSeq) return
    this.activeSheet = null
    this.activeActor = actor
    this.activeHair = hair
    this.activeOutfit = outfit
    this.pendingRender = true
  }

  public renderStep(
    dtSec: number,
    gpuRig: SharedCharacterPreviewGpuRig,
    targetCanvas: HTMLCanvasElement,
    targetCtx: CanvasRenderingContext2D,
    widthCss: number,
    heightCss: number,
  ): boolean {
    if (this.disposed || (!this.activeSheet && !this.activeActor)) return false
    if (this.activeSheet) {
      const clipName = this.currentOpts.clipName ?? 'idle'
      if (this.currentOpts.poseMode === 'selected') {
        this.animTimeSec += Math.max(0, dtSec)
      } else {
        this.animTimeSec = 0
      }
      const clipMeta = this.activeSheet.clips.get(clipName) ?? this.activeSheet.clips.get('idle')
      const fps = clipMeta?.fps || 4
      const steppedIdx = Math.floor(this.animTimeSec * fps)
      if (!this.pendingRender && steppedIdx === this.lastSteppedIdx) return false
      this.pendingRender = false
      this.lastSteppedIdx = steppedIdx
      gpuRig.renderSheetToCanvas({
        sheet: this.activeSheet,
        clipName,
        timeSec: this.animTimeSec,
        dirIdx: this.currentOpts.dirIdx ?? 0,
        targetCanvas,
        targetCtx,
        widthCss,
        heightCss,
      })
      return true
    }
    const actor = this.activeActor
    if (!actor) return false
    const clipName = this.currentOpts.poseMode === 'selected' ? SELECTED_CLIP : UNSELECTED_CLIP
    if (this.currentOpts.poseMode === 'selected') {
      this.animTimeSec += Math.max(0, dtSec)
    } else {
      this.animTimeSec = 0
    }
    const fps = actor.bank.fps || 10
    const steppedIdx = Math.floor(this.animTimeSec * fps)
    if (!this.pendingRender && steppedIdx === this.lastSteppedIdx) return false

    this.pendingRender = false
    this.lastSteppedIdx = steppedIdx
    gpuRig.renderBustToCanvas({
      actor,
      hair: this.activeHair,
      outfit: this.activeOutfit,
      clipName,
      timeSec: this.animTimeSec,
      framing: this.getFraming(),
      targetCanvas,
      targetCtx,
      widthCss,
      heightCss,
    })
    return true
  }

  public dispose(): void {
    this.disposed = true
    this.activeSheet = null
    this.activeActor = null
    this.activeHair = null
    this.activeOutfit = null
  }
}

function createPreviewStageCanvas(): {
  readonly canvas: HTMLCanvasElement
  readonly ctx: CanvasRenderingContext2D
} | null {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  canvas.style.width = '100%'
  canvas.style.height = '100%'
  canvas.style.display = 'block'
  canvas.style.imageRendering = 'pixelated'
  return { canvas, ctx }
}

function ensureActivePreviewRig(
  current: SharedCharacterPreviewGpuRig | null,
  controller: Rig2dBustStageController,
): SharedCharacterPreviewGpuRig | null {
  if (current && !current.isContextLost()) return current
  const recovered = acquireSharedPreviewGpuRig()
  if (!recovered || recovered.isContextLost()) return null
  controller.markDirty()
  return recovered
}

export function mountCharacterPreviewStage(
  container: HTMLElement,
  initialOptions: CharacterPreviewOptions,
): CharacterPreviewStageHandle {
  const gpuRig = acquireSharedPreviewGpuRig()
  const surface = gpuRig ? createPreviewStageCanvas() : null
  if (!gpuRig || !surface) return createNoopStageHandle()

  const { canvas: targetCanvas, ctx: targetCtx } = surface
  registerPreviewStageMount()
  const controller = new Rig2dBustStageController(initialOptions)
  let activeRig: SharedCharacterPreviewGpuRig | null = gpuRig
  let size = computeCanvasSize(container)
  let disposed = false
  let rafId = 0
  let lastRenderMs = 0

  if (controller.hasActiveActor() && !activeRig.isContextLost()) {
    if (controller.renderStep(0, activeRig, targetCanvas, targetCtx, size.w, size.h)) {
      lastRenderMs = typeof performance !== 'undefined' ? performance.now() : 0
    }
  }
  container.appendChild(targetCanvas)

  const renderFrame = (nowMs: number): void => {
    if (disposed) return
    rafId = requestAnimationFrame(renderFrame)
    activeRig = ensureActivePreviewRig(activeRig, controller)
    if (!activeRig || !controller.hasActiveActor()) return
    const intervalMs = controller.getTargetFrameIntervalMs()
    const elapsedMs = lastRenderMs > 0 ? nowMs - lastRenderMs : intervalMs
    if (!controller.needsImmediateRender() && elapsedMs < intervalMs - 1) return
    const dtSec = lastRenderMs > 0 ? Math.min(elapsedMs / 1000, 0.2) : 0.016
    if (controller.renderStep(dtSec, activeRig, targetCanvas, targetCtx, size.w, size.h)) {
      lastRenderMs = nowMs
    }
  }

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => {
      if (disposed) return
      const next = computeCanvasSize(container)
      if (next.w === size.w && next.h === size.h) return
      size = next
      controller.markDirty()
    })
    : null
  ro?.observe(container)
  rafId = requestAnimationFrame(renderFrame)

  return {
    update(nextOpts: CharacterPreviewOptions): void {
      if (!disposed) controller.update(nextOpts)
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      cancelAnimationFrame(rafId)
      ro?.disconnect()
      controller.dispose()
      unregisterPreviewStageMount()
      targetCanvas.remove()
    },
  }
}
