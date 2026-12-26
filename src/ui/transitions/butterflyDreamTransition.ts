// Unified Wuxia "Trang Chu Hoa Diep" in-game transition math, 144x144 dirty-rect butterfly overlay & software reference.
// Sequence: 3D Hero dissolves into Butterfly -> Circular sweep closes while butterfly keeps flying -> Covered load ->
// Circular sweep opens scenery completely (dark->bright + color) while butterfly keeps flying -> Butterfly reforms into 3D Hero.
import type { Ws3dTransitionSweepUniforms } from '@/game/ws3d/ws3dPostPipeline'
import type { BurnAwayPhase } from './burnAwayCurtain'
import { addGlowPixel, evaluateButterflyWander, stampPixelStar4, stampSpiritButterfly } from './butterflyDreamButterflyArt'

export const BUTTERFLY_DREAM_W = 960
export const BUTTERFLY_DREAM_H = 540
export const BUTTERFLY_DREAM_CLOSE_MS = 3200
export const BUTTERFLY_DREAM_HERO_DISSOLVE_DELAY_MS = 0
export const BUTTERFLY_DREAM_COVERED_COMMIT_DELAY_MS = 380
export const BUTTERFLY_DREAM_MIN_HOLD_MS = 2200
export const BUTTERFLY_DREAM_POST_LOAD_GLIDE_MS = 650
export const BUTTERFLY_DREAM_OPEN_MS = 3500
export const BUTTERFLY_DREAM_REFORM_PROGRESS = 0.53

export interface CapturedTransitionScene {
  readonly width: number; readonly height: number; readonly bgRgba?: Uint8ClampedArray
  readonly heroNx: number; readonly heroNy: number
}
export interface ButterflyOverlayDirtyState {
  hasDirty: boolean; x: number; y: number; w: number; h: number; patch: ImageData | null
}
export function createButterflyOverlayDirtyState(): ButterflyOverlayDirtyState {
  return { hasDirty: false, x: 0, y: 0, w: 0, h: 0, patch: null }
}

const PATCH_SIZE = 144
const RIPPLE_LUT_SIZE = 256
const rippleLut = new Float32Array(RIPPLE_LUT_SIZE)
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0))
  return t * t * (3 - 2 * t)
}

export function computeButterflyDreamAudioOpenness(phase: BurnAwayPhase, progress01: number): number {
  const p = clamp01(progress01)
  if (phase === 'idle') return 1
  if (phase === 'closing') return 1 - smoothstep(0.36, 0.94, p)
  return phase === 'covered' ? 0 : smoothstep(0.04, 0.54, p)
}

export function isButterflyDreamOpaqueBlackBackdrop(phase: BurnAwayPhase, _progress01: number): boolean {
  return phase === 'covered'
}

export function evaluateButterflyDreamGpuSweep(input: {
  readonly phase: BurnAwayPhase; readonly progress01: number; readonly timeSec: number
  readonly srcNx: number; readonly srcNy: number; readonly dstNx: number; readonly dstNy: number
}): Ws3dTransitionSweepUniforms | null {
  const p = clamp01(input.progress01)
  if (input.phase === 'idle' || input.phase === 'covered') return null
  if (input.phase === 'closing') {
    return {
      centerNx: input.srcNx, centerNy: input.srcNy,
      irisNorm01: 1 - smoothstep(0.36, 0.98, p), blackFade01: smoothstep(0.46, 0.98, p), timeSec: input.timeSec,
    }
  }
  return {
    centerNx: input.dstNx, centerNy: input.dstNy,
    irisNorm01: smoothstep(0.0, 0.54, p), blackFade01: 1 - smoothstep(0.0, 0.42, p), timeSec: input.timeSec,
  }
}

function stampOpaqueDustPixel(out: Uint8ClampedArray, w: number, h: number, px: number, py: number, r: number, g: number, b: number, a01: number): void {
  if (px < 0 || py < 0 || px >= w || py >= h || a01 <= 0.02) return
  const idx = (py * w + px) * 4
  out[idx] = Math.min(255, out[idx]! + Math.round(r * a01)); out[idx + 1] = Math.min(255, out[idx + 1]! + Math.round(g * a01))
  out[idx + 2] = Math.min(255, out[idx + 2]! + Math.round(b * a01)); out[idx + 3] = Math.max(out[idx + 3]!, Math.round(a01 * 255))
}

function stampButterflyScatterPuff(out: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, scatter01: number): void {
  if (scatter01 <= 0.01 || scatter01 >= 0.99) return
  const env = Math.sin(scatter01 * Math.PI)
  stampPixelStar4(out, w, h, cx, cy, 5, env * 0.9)
  for (let i = 0; i < 76; i += 1) {
    const ang = (i / 76) * Math.PI * 2 + scatter01 * 1.6 * (i % 2 === 0 ? 1 : -1)
    const dist = (4 + (i % 7) * 5.2) * Math.pow(scatter01, 0.72), isGold = i % 5 === 0
    stampOpaqueDustPixel(out, w, h, Math.round(cx + Math.cos(ang) * dist), Math.round(cy + Math.sin(ang) * dist * 0.92 + scatter01 * 6), isGold ? 255 : 152, isGold ? 204 : 236, isGold ? 96 : 255, env * 0.95)
  }
}

function clearDirtyPatch(ctx: CanvasRenderingContext2D, dirty: ButterflyOverlayDirtyState): void {
  if (!dirty.hasDirty) return
  ctx.clearRect(dirty.x, dirty.y, dirty.w, dirty.h)
  dirty.hasDirty = false
}

function finalizePatchAlpha(buf: Uint8ClampedArray): void {
  for (let i = 0; i < buf.length; i += 4) {
    const sum = buf[i]! + buf[i + 1]! + buf[i + 2]!
    if (sum > 0) buf[i + 3] = Math.min(255, Math.max(buf[i + 3]!, sum * 3))
  }
}

export function drawButterflyOverlayToCanvas(
  ctx: CanvasRenderingContext2D,
  dirty: ButterflyOverlayDirtyState,
  input: {
    readonly phase: BurnAwayPhase; readonly progress01: number; readonly timeSec: number
    readonly srcNx: number; readonly srcNy: number; readonly dstNx: number; readonly dstNy: number
  },
): void {
  const p = clamp01(input.progress01), w = BUTTERFLY_DREAM_W, h = BUTTERFLY_DREAM_H
  if (input.phase === 'idle' || (input.phase === 'closing' && p < 0.22) || (input.phase === 'opening' && p > 0.65)) {
    clearDirtyPatch(ctx, dirty)
    return
  }
  const patch = dirty.patch ?? ctx.createImageData(PATCH_SIZE, PATCH_SIZE)
  dirty.patch = patch
  const buf = patch.data; buf.fill(0); const half = PATCH_SIZE >> 1
  if (input.phase === 'closing') {
    const cx = input.srcNx * w, cy = input.srcNy * h, bAlpha = smoothstep(0.24, 0.37, p)
    const bState = evaluateButterflyWander({ timeSec: input.timeSec, width: w, height: h, originNx: input.srcNx, originNy: input.srcNy, destNx: input.dstNx, destNy: input.dstNy, emerge01: smoothstep(0.26, 0.62, p), converge01: 0, scale01: 0.38 + 0.62 * bAlpha })
    const ox = Math.max(0, Math.min(w - PATCH_SIZE, Math.round(bState.cx) - half)), oy = Math.max(0, Math.min(h - PATCH_SIZE, Math.round(bState.cy) - half))
    const flash = Math.sin(smoothstep(0.22, 0.36, p) * Math.PI)
    if (flash > 0.02) { stampPixelStar4(buf, PATCH_SIZE, PATCH_SIZE, cx - ox, cy - 10 - oy, 6, flash * 0.9); addGlowPixel(buf, PATCH_SIZE, PATCH_SIZE, Math.round(cx - ox), Math.round(cy - 10 - oy), 200, 246, 255, flash) }
    if (bAlpha > 0.01) stampSpiritButterfly(buf, PATCH_SIZE, PATCH_SIZE, { ...bState, cx: bState.cx - ox, cy: bState.cy - oy }, input.timeSec, bAlpha)
    finalizePatchAlpha(buf); clearDirtyPatch(ctx, dirty); ctx.putImageData(patch, ox, oy)
    dirty.hasDirty = true; dirty.x = ox; dirty.y = oy; dirty.w = PATCH_SIZE; dirty.h = PATCH_SIZE
    return
  }
  if (input.phase === 'covered') {
    const bState = evaluateButterflyWander({ timeSec: input.timeSec, width: w, height: h, originNx: input.srcNx, originNy: input.srcNy, destNx: input.dstNx, destNy: input.dstNy, emerge01: 1, converge01: 0, scale01: 1 })
    const ox = Math.max(0, Math.min(w - PATCH_SIZE, Math.round(bState.cx) - half)), oy = Math.max(0, Math.min(h - PATCH_SIZE, Math.round(bState.cy) - half))
    stampSpiritButterfly(buf, PATCH_SIZE, PATCH_SIZE, { ...bState, cx: bState.cx - ox, cy: bState.cy - oy }, input.timeSec, 1)
    finalizePatchAlpha(buf); clearDirtyPatch(ctx, dirty); ctx.putImageData(patch, ox, oy)
    dirty.hasDirty = true; dirty.x = ox; dirty.y = oy; dirty.w = PATCH_SIZE; dirty.h = PATCH_SIZE
    return
  }
  const cx = input.dstNx * w, cy = input.dstNy * h
  const bState = evaluateButterflyWander({ timeSec: input.timeSec, width: w, height: h, originNx: input.srcNx, originNy: input.srcNy, destNx: input.dstNx, destNy: input.dstNy, emerge01: 1, converge01: smoothstep(0.28, 0.54, p), scale01: 1 })
  const ox = Math.max(0, Math.min(w - PATCH_SIZE, Math.round(bState.cx) - half)), oy = Math.max(0, Math.min(h - PATCH_SIZE, Math.round(bState.cy) - half))
  const bFade = 1 - smoothstep(0.53, 0.57, p)
  if (bFade > 0.01) stampSpiritButterfly(buf, PATCH_SIZE, PATCH_SIZE, { ...bState, cx: bState.cx - ox, cy: bState.cy - oy }, input.timeSec, bFade)
  stampButterflyScatterPuff(buf, PATCH_SIZE, PATCH_SIZE, cx - ox, cy - 10 - oy, smoothstep(0.53, 0.64, p))
  finalizePatchAlpha(buf); clearDirtyPatch(ctx, dirty); ctx.putImageData(patch, ox, oy)
  dirty.hasDirty = true; dirty.x = ox; dirty.y = oy; dirty.w = PATCH_SIZE; dirty.h = PATCH_SIZE
}

function updateInkRippleLut(timeSec: number, irisR: number): void {
  const taper = smoothstep(0, 28, irisR)
  for (let i = 0; i < RIPPLE_LUT_SIZE; i += 1) {
    const ang = (i / RIPPLE_LUT_SIZE) * Math.PI * 2 - Math.PI
    rippleLut[i] = (Math.sin(ang * 7 + timeSec * 2.8) * 13.5 + Math.sin(ang * 13 - timeSec * 2.1 + 1.1) * 7.5 + Math.sin(ang * 21 + timeSec * 3.9) * 3.5) * taper
  }
}

function fillOpaqueBlackFast(out: Uint8ClampedArray): void {
  if (out.byteOffset % 4 === 0) { new Uint32Array(out.buffer, out.byteOffset, out.byteLength >> 2).fill(0xff000000); return }
  for (let i = 0; i < out.length; i += 4) { out[i] = 0; out[i + 1] = 0; out[i + 2] = 0; out[i + 3] = 255 }
}

function sampleMonochromeGray(src: Uint8ClampedArray | undefined, w: number, h: number, x: number, y: number): number {
  if (!src || src.length < w * h * 4) return 32
  const idx = (y * w + x) * 4
  return Math.max(0, Math.min(255, Math.round(src[idx]! * 0.2126 + src[idx + 1]! * 0.7152 + src[idx + 2]! * 0.0722)))
}

function renderSoftwareCircularSweep(
  out: Uint8ClampedArray, src: CapturedTransitionScene | null, w: number, h: number,
  cx: number, cy: number, irisR: number, blackFade01: number, timeSec: number,
): void {
  const visMul = 1 - clamp01(blackFade01)
  if (irisR <= 0.5 && visMul <= 0.004) { fillOpaqueBlackFast(out); return }
  updateInkRippleLut(timeSec, irisR)
  for (let y = 0; y < h; y += 1) {
    const dy = y - cy
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4, dx = x - cx, dist = Math.hypot(dx, dy)
      const ridx = Math.round(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * (RIPPLE_LUT_SIZE - 1)) & (RIPPLE_LUT_SIZE - 1)
      const effR = irisR + rippleLut[ridx]!, monoT = irisR <= 0.5 ? 1 : smoothstep(effR - 22, effR + 22, dist)
      if (monoT <= 0.002) { out[idx] = 0; out[idx + 1] = 0; out[idx + 2] = 0; out[idx + 3] = 0; continue }
      const inkRim = irisR > 2 ? (1 - Math.abs(monoT - 0.5) * 2) * 0.24 : 0
      const gray = visMul <= 0.004 ? 0 : Math.round(sampleMonochromeGray(src?.bgRgba, w, h, x, y) * (1 - inkRim) * visMul)
      out[idx] = gray; out[idx + 1] = gray; out[idx + 2] = gray; out[idx + 3] = Math.round(monoT * 255)
    }
  }
}

export function renderButterflyDreamFrame(input: {
  readonly out: Uint8ClampedArray; readonly width?: number; readonly height?: number
  readonly phase: BurnAwayPhase; readonly progress01: number; readonly timeSec: number
  readonly sourceScene: CapturedTransitionScene | null; readonly destScene: CapturedTransitionScene | null
}): void {
  const w = input.width ?? BUTTERFLY_DREAM_W, h = input.height ?? BUTTERFLY_DREAM_H
  const { out, phase, timeSec, sourceScene, destScene } = input
  if (phase === 'idle') { out.fill(0); return }
  const p = clamp01(input.progress01)
  const srcNx = sourceScene?.heroNx ?? 0.5, srcNy = sourceScene?.heroNy ?? 0.54
  const dstNx = destScene?.heroNx ?? 0.5, dstNy = destScene?.heroNy ?? 0.54
  if (phase === 'covered') {
    fillOpaqueBlackFast(out)
    const bState = evaluateButterflyWander({ timeSec, width: w, height: h, originNx: srcNx, originNy: srcNy, destNx: dstNx, destNy: dstNy, emerge01: 1, converge01: 0, scale01: 1 })
    stampSpiritButterfly(out, w, h, bState, timeSec, 1)
    return
  }
  const sweep = evaluateButterflyDreamGpuSweep({ phase, progress01: p, timeSec, srcNx, srcNy, dstNx, dstNy })!
  const cx = sweep.centerNx * w, cy = sweep.centerNy * h
  const maxR = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 54
  renderSoftwareCircularSweep(out, phase === 'closing' ? sourceScene : destScene, w, h, cx, cy, sweep.irisNorm01 * maxR, sweep.blackFade01, timeSec)
  if (phase === 'closing' && p >= 0.22) {
    const bAlpha = smoothstep(0.24, 0.37, p)
    if (bAlpha > 0.01) {
      const bState = evaluateButterflyWander({ timeSec, width: w, height: h, originNx: srcNx, originNy: srcNy, destNx: dstNx, destNy: dstNy, emerge01: smoothstep(0.26, 0.62, p), converge01: 0, scale01: 0.38 + 0.62 * bAlpha })
      stampSpiritButterfly(out, w, h, bState, timeSec, bAlpha)
    }
    return
  }
  if (phase === 'opening' && p <= 0.65) {
    const bFade = 1 - smoothstep(0.53, 0.57, p)
    if (bFade > 0.01) {
      const bState = evaluateButterflyWander({ timeSec, width: w, height: h, originNx: srcNx, originNy: srcNy, destNx: dstNx, destNy: dstNy, emerge01: 1, converge01: smoothstep(0.28, 0.54, p), scale01: 1 })
      stampSpiritButterfly(out, w, h, bState, timeSec, bFade)
    }
    stampButterflyScatterPuff(out, w, h, cx, cy - 10, smoothstep(0.53, 0.64, p))
  }
}
