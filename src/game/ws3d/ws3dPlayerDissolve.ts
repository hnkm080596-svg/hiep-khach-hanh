// Pure Wuxia cylindrical peel/reform timeline controller for the 256x256 HD-2D hero proxy.
// Peel (Crown -> Feet, 0..1200ms) locks hidden at >=1150ms until reform/unhide; Reform (Feet -> Crown, 0..1350ms).

import type * as THREE from 'three'

export type HeroDissolveMode = 0 | 1 | 2 | 3
export type HeroDissolvePhase = 'idle' | 'peeling' | 'hidden_locked' | 'reforming'

export const HERO_DISSOLVE_TIMINGS = {
  peelJitterEndMs: 220,
  peelFlashEndMs: 300,
  peelCutEndMs: 1150,
  peelTotalMs: 1200,
  jitterPeriodMs: 28,
  jitterAmpPx: 1.6,
  jitterWorldMetersPerPx: 0.028,
  reformHiddenEndMs: 300,
  reformRiseEndMs: 1150,
  reformTotalMs: 1350,
  cutTopV: 1.02,
  cutBottomV: 0.01,
} as const

export const HERO_DISSOLVE_PALETTE = {
  peelCoreHex: 0xffffff,
  peelGlowHex: 0x7ce8ff,
  reformCoreHex: 0xffffff,
  reformGlowHex: 0x82ebd0,
} as const

export interface HeroDissolveFrameState {
  readonly phase: HeroDissolvePhase
  readonly mode: HeroDissolveMode
  readonly cutV: number
  readonly timeSec: number
  readonly rimCoreHex: number
  readonly rimGlowHex: number
  readonly flash: number
  readonly jitterPx: number
  readonly hidden: boolean
  readonly active: boolean
  readonly elapsedMs: number
}

const IDLE_FRAME: HeroDissolveFrameState = {
  phase: 'idle', mode: 0, cutV: 1.2, timeSec: 0,
  rimCoreHex: HERO_DISSOLVE_PALETTE.peelCoreHex, rimGlowHex: HERO_DISSOLVE_PALETTE.peelGlowHex,
  flash: 0, jitterPx: 0, hidden: false, active: false, elapsedMs: 0,
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const cosineEase01 = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(t))

function makeFrame(
  phase: HeroDissolvePhase,
  mode: HeroDissolveMode,
  cutV: number,
  elapsedMs: number,
  palette: 'peel' | 'reform',
  flash: number,
  jitterPx = 0,
): HeroDissolveFrameState {
  return {
    phase, mode, cutV, elapsedMs, timeSec: elapsedMs * 0.001,
    rimCoreHex: palette === 'peel' ? HERO_DISSOLVE_PALETTE.peelCoreHex : HERO_DISSOLVE_PALETTE.reformCoreHex,
    rimGlowHex: palette === 'peel' ? HERO_DISSOLVE_PALETTE.peelGlowHex : HERO_DISSOLVE_PALETTE.reformGlowHex,
    flash, jitterPx, hidden: mode === 3, active: true,
  }
}

function evaluatePeelFrame(elapsedMs: number, peaceful = false): HeroDissolveFrameState {
  const t = Math.max(0, elapsedMs)
  if (peaceful) {
    const leadMs = 140
    if (t < leadMs) return makeFrame('peeling', 0, 1.2, t, 'peel', 0.22 * (t / leadMs), 0)
    if (t < HERO_DISSOLVE_TIMINGS.peelCutEndMs) {
      const peelT = clamp01((t - leadMs) / (HERO_DISSOLVE_TIMINGS.peelCutEndMs - leadMs))
      const cutV = HERO_DISSOLVE_TIMINGS.cutTopV - cosineEase01(peelT) * (HERO_DISSOLVE_TIMINGS.cutTopV - HERO_DISSOLVE_TIMINGS.cutBottomV)
      return makeFrame('peeling', 1, cutV, t, 'peel', Math.max(0, (1 - peelT * 2.2) * 0.24), 0)
    }
    return makeFrame('hidden_locked', 3, 0, t, 'peel', 0, 0)
  }
  if (t < HERO_DISSOLVE_TIMINGS.peelJitterEndMs) {
    const sign = Math.floor(t / HERO_DISSOLVE_TIMINGS.jitterPeriodMs) % 2 === 0 ? 1 : -1
    const flash = 0.26 + 0.18 * (t / HERO_DISSOLVE_TIMINGS.peelJitterEndMs)
    return makeFrame('peeling', 0, 1.2, t, 'peel', flash, sign * HERO_DISSOLVE_TIMINGS.jitterAmpPx)
  }
  if (t < HERO_DISSOLVE_TIMINGS.peelFlashEndMs) {
    return makeFrame('peeling', 0, 1.2, t, 'peel', 1.0)
  }
  if (t < HERO_DISSOLVE_TIMINGS.peelCutEndMs) {
    const span = HERO_DISSOLVE_TIMINGS.peelCutEndMs - HERO_DISSOLVE_TIMINGS.peelFlashEndMs
    const peelT = clamp01((t - HERO_DISSOLVE_TIMINGS.peelFlashEndMs) / span)
    const cutV =
      HERO_DISSOLVE_TIMINGS.cutTopV -
      cosineEase01(peelT) * (HERO_DISSOLVE_TIMINGS.cutTopV - HERO_DISSOLVE_TIMINGS.cutBottomV)
    return makeFrame('peeling', 1, cutV, t, 'peel', Math.max(0, (1 - peelT * 3) * 0.45))
  }
  return makeFrame('hidden_locked', 3, 0, t, 'peel', 0)
}

function evaluateReformFrame(elapsedMs: number): HeroDissolveFrameState {
  const t = Math.max(0, elapsedMs)
  if (t < HERO_DISSOLVE_TIMINGS.reformHiddenEndMs) {
    return makeFrame('reforming', 3, 0, t, 'reform', 0)
  }
  if (t < HERO_DISSOLVE_TIMINGS.reformRiseEndMs) {
    const span = HERO_DISSOLVE_TIMINGS.reformRiseEndMs - HERO_DISSOLVE_TIMINGS.reformHiddenEndMs
    const writeT = clamp01((t - HERO_DISSOLVE_TIMINGS.reformHiddenEndMs) / span)
    const cutV =
      HERO_DISSOLVE_TIMINGS.cutBottomV +
      cosineEase01(writeT) * (HERO_DISSOLVE_TIMINGS.cutTopV - HERO_DISSOLVE_TIMINGS.cutBottomV)
    return makeFrame('reforming', 2, cutV, t, 'reform', 0.14 * (1 - writeT * 0.5))
  }
  if (t < HERO_DISSOLVE_TIMINGS.reformTotalMs) {
    const span = HERO_DISSOLVE_TIMINGS.reformTotalMs - HERO_DISSOLVE_TIMINGS.reformRiseEndMs
    const fadeT = clamp01((t - HERO_DISSOLVE_TIMINGS.reformRiseEndMs) / span)
    return makeFrame('reforming', 0, 1.2, t, 'reform', 0.34 * (1 - fadeT))
  }
  return IDLE_FRAME
}

export function evaluateHeroDissolveFrame(
  phase: HeroDissolvePhase,
  elapsedMs: number,
  transitionHidden = false,
  peaceful = false,
): HeroDissolveFrameState {
  if (transitionHidden || phase === 'hidden_locked') {
    return makeFrame('hidden_locked', 3, 0, Math.max(0, elapsedMs), 'peel', 0)
  }
  if (phase === 'peeling') return evaluatePeelFrame(elapsedMs, peaceful)
  if (phase === 'reforming') return evaluateReformFrame(elapsedMs)
  return IDLE_FRAME
}

export class Ws3dHeroDissolveController {
  private phase: HeroDissolvePhase = 'idle'
  private elapsedMs = 0
  private transitionHidden = false
  private peacefulPeel = false
  private currentFrame: HeroDissolveFrameState = IDLE_FRAME

  public playDisintegrate(): HeroDissolveFrameState {
    this.transitionHidden = false; this.peacefulPeel = false
    this.phase = 'peeling'; this.elapsedMs = 0
    this.currentFrame = evaluateHeroDissolveFrame(this.phase, this.elapsedMs, false, false)
    return this.currentFrame
  }

  public playPeacefulDisintegrate(): HeroDissolveFrameState {
    this.transitionHidden = false; this.peacefulPeel = true
    this.phase = 'peeling'; this.elapsedMs = 0
    this.currentFrame = evaluateHeroDissolveFrame(this.phase, this.elapsedMs, false, true)
    return this.currentFrame
  }

  public playArrivalReform(): HeroDissolveFrameState {
    this.transitionHidden = false; this.peacefulPeel = false
    this.phase = 'reforming'
    this.elapsedMs = 0
    this.currentFrame = evaluateHeroDissolveFrame(this.phase, this.elapsedMs, false)
    return this.currentFrame
  }

  public setTransitionHidden(hidden: boolean): HeroDissolveFrameState {
    this.transitionHidden = hidden
    if (hidden) this.phase = 'hidden_locked'
    else if (this.phase === 'hidden_locked') { this.phase = 'idle'; this.elapsedMs = 0; this.peacefulPeel = false }
    this.currentFrame = evaluateHeroDissolveFrame(this.phase, this.elapsedMs, this.transitionHidden, this.peacefulPeel)
    return this.currentFrame
  }

  public step(dtSec: number): HeroDissolveFrameState {
    const safeDtMs = Math.max(0, Number.isFinite(dtSec) ? dtSec * 1000 : 0)
    if (this.phase === 'peeling' || this.phase === 'reforming') this.elapsedMs += safeDtMs
    const next = evaluateHeroDissolveFrame(this.phase, this.elapsedMs, this.transitionHidden, this.peacefulPeel)
    this.phase = next.phase
    if (this.phase === 'idle') { this.elapsedMs = 0; this.peacefulPeel = false }
    this.currentFrame = next
    return next
  }

  public getCurrentFrame(): HeroDissolveFrameState { return this.currentFrame }
  public isHidden(): boolean { return this.currentFrame.hidden }
  public isAuraHidden(): boolean { return this.currentFrame.hidden || (this.currentFrame.active && this.currentFrame.mode !== 0) }
  public isActive(): boolean { return this.currentFrame.active }

  public reset(): void {
    this.phase = 'idle'; this.elapsedMs = 0; this.transitionHidden = false; this.peacefulPeel = false; this.currentFrame = IDLE_FRAME
  }
}

const BOUND_HERO_DISSOLVE_BY_RENDERER = new WeakMap<THREE.WebGLRenderer, Ws3dHeroDissolveController>()

export function bindHeroDissolveController(
  renderer: THREE.WebGLRenderer | null,
  controller: Ws3dHeroDissolveController | null,
): void {
  if (!renderer) return
  if (controller) BOUND_HERO_DISSOLVE_BY_RENDERER.set(renderer, controller)
  else BOUND_HERO_DISSOLVE_BY_RENDERER.delete(renderer)
}

export function getBoundHeroDissolveController(
  renderer: THREE.WebGLRenderer | null,
): Ws3dHeroDissolveController | null {
  return renderer ? (BOUND_HERO_DISSOLVE_BY_RENDERER.get(renderer) ?? null) : null
}
