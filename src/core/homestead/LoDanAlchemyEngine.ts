import { createResultBook } from './MinigameReceipt'
// Pure Lo Dan (Y Thuat) 3-phase flame & herb-timing alchemy engine (~14s, supports x1/x3/x5 batch).
// Guides heat across Van Hoa [35..60] -> Vo Hoa [55..80] -> Thu Hoa [40..62] while dropping 2 timed herbs.

import type { CraftMinigameGrade } from './CraftMinigameGradePolicy'

export const LO_DAN_DURATION_MS = 14_000
export const LO_DAN_EXTREME_FAIL_MS = 1_500
const LO_DAN_PHASE_TRANSITION_MS = 600
const LO_DAN_MIN_WIN_QUALITY = 38
const LO_DAN_MAX_SUBSTEP_MS = 40
const LO_DAN_THERMAL_SMOOTHING = 10
const LO_DAN_STOKE_RATE = 18
const LO_DAN_VENT_RATE = -30
const LO_DAN_COOL_RATE = -15

export interface LoDanThermalPhaseSpec {
  readonly phaseIndex: 0 | 1 | 2
  readonly startMs: number
  readonly endMs: number
  readonly optimalMin: number
  readonly optimalMax: number
}

export const LO_DAN_PHASES: readonly LoDanThermalPhaseSpec[] = [
  { phaseIndex: 0, startMs: 0, endMs: 4_500, optimalMin: 35, optimalMax: 60 },
  { phaseIndex: 1, startMs: 4_500, endMs: 9_800, optimalMin: 55, optimalMax: 80 },
  { phaseIndex: 2, startMs: 9_800, endMs: LO_DAN_DURATION_MS, optimalMin: 40, optimalMax: 62 },
] as const

export const LO_DAN_HERB_WINDOWS: readonly (readonly [number, number])[] = [
  [4_500, 6_700],
  [9_500, 11_700],
]

export type LoDanStatus = 'playing' | 'won' | 'failed' | 'cancelled'
export type LoDanDropTiming = 'exact' | 'good' | 'outside'

export interface LoDanDropFeedback {
  readonly windowIndex: number
  readonly timing: LoDanDropTiming
  readonly seq: number
}

export interface LoDanSnapshot {
  readonly status: LoDanStatus
  readonly heat: number
  readonly heatExact: number
  readonly optimalMin: number
  readonly optimalMax: number
  readonly phaseIndex: 0 | 1 | 2
  readonly isStoking: boolean
  readonly isVenting: boolean
  readonly elapsedMs: number
  readonly remainingMs: number
  readonly inBandRatio: number
  readonly activeHerbWindowIndex: number | null
  readonly droppedWindows: readonly [boolean, boolean]
  readonly herbScore: number
  readonly extremeMs: number
  readonly quality: number
  readonly estimatedGrade: CraftMinigameGrade
  readonly lastDropFeedback?: LoDanDropFeedback
}

export interface LoDanOutcome {
  readonly status: 'won' | 'failed' | 'cancelled'
  readonly grade: CraftMinigameGrade | null
  readonly quality: number
  readonly herbDropsCompleted: number
}

export interface LoDanAlchemySession {
  stokeBellows(): void
  ventSteam(): void
  setStoking(active: boolean): void
  setVenting(active: boolean): void
  dropHerb(): { readonly ok: boolean; readonly timing?: LoDanDropTiming }
  step(deltaMs: number): LoDanSnapshot
  cancel(): LoDanOutcome
  getSnapshot(): LoDanSnapshot
  toOutcome(): LoDanOutcome | null
}

export function computeLoDanQualityGrade(quality: number): CraftMinigameGrade {
  if (quality >= 85) return 'perfect'
  if (quality >= 65) return 'good'
  return 'pass'
}

function easeInOutCubic(t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function resolveLoDanThermalBand(elapsedMs: number): {
  readonly phaseIndex: 0 | 1 | 2
  readonly optimalMin: number
  readonly optimalMax: number
} {
  const p0 = LO_DAN_PHASES[0]!
  const p1 = LO_DAN_PHASES[1]!
  const p2 = LO_DAN_PHASES[2]!
  if (elapsedMs < p1.startMs) {
    return { phaseIndex: 0, optimalMin: p0.optimalMin, optimalMax: p0.optimalMax }
  }
  if (elapsedMs < p2.startMs) {
    const u = easeInOutCubic((elapsedMs - p1.startMs) / LO_DAN_PHASE_TRANSITION_MS)
    return {
      phaseIndex: 1,
      optimalMin: round2(p0.optimalMin + (p1.optimalMin - p0.optimalMin) * u),
      optimalMax: round2(p0.optimalMax + (p1.optimalMax - p0.optimalMax) * u),
    }
  }
  const u = easeInOutCubic((elapsedMs - p2.startMs) / LO_DAN_PHASE_TRANSITION_MS)
  return {
    phaseIndex: 2,
    optimalMin: round2(p1.optimalMin + (p2.optimalMin - p1.optimalMin) * u),
    optimalMax: round2(p1.optimalMax + (p2.optimalMax - p1.optimalMax) * u),
  }
}

interface InternalLoDanState {
  status: LoDanStatus
  heat: number
  heatVelocity: number
  isStoking: boolean
  isVenting: boolean
  elapsedMs: number
  inBandMs: number
  extremeMs: number
  herbScore: number
  droppedWindows: [boolean, boolean]
  missedWindows: [boolean, boolean]
  dropFeedbackSeq: number
  lastDropFeedback?: LoDanDropFeedback
}

function resolveTargetThermalRate(isStoking: boolean, isVenting: boolean): number {
  if (isStoking && isVenting) return 0
  if (isStoking) return LO_DAN_STOKE_RATE
  if (isVenting) return LO_DAN_VENT_RATE
  return LO_DAN_COOL_RATE
}

function findActiveHerbWindow(s: InternalLoDanState): number | null {
  for (let i = 0; i < LO_DAN_HERB_WINDOWS.length; i += 1) {
    const [start, end] = LO_DAN_HERB_WINDOWS[i]!
    if (!s.droppedWindows[i] && s.elapsedMs >= start && s.elapsedMs <= end) return i
  }
  return null
}

function computeQualityScore(s: InternalLoDanState): number {
  const denom = Math.max(1_000, s.elapsedMs)
  const inBandRatio = Math.min(1, s.inBandMs / denom)
  const projectedFinalRatio = s.elapsedMs >= LO_DAN_DURATION_MS ? inBandRatio : s.inBandMs / LO_DAN_DURATION_MS
  const activeRatio = s.status === 'playing' ? inBandRatio : projectedFinalRatio
  return Math.max(0, Math.min(100, Math.round(activeRatio * 70 + s.herbScore)))
}

function buildSnapshot(s: InternalLoDanState): LoDanSnapshot {
  const quality = computeQualityScore(s)
  const band = resolveLoDanThermalBand(s.elapsedMs)
  return {
    status: s.status,
    heat: Math.round(s.heat * 10) / 10,
    heatExact: s.heat,
    optimalMin: band.optimalMin,
    optimalMax: band.optimalMax,
    phaseIndex: band.phaseIndex,
    isStoking: s.isStoking,
    isVenting: s.isVenting,
    elapsedMs: Math.round(s.elapsedMs),
    remainingMs: Math.max(0, Math.round(LO_DAN_DURATION_MS - s.elapsedMs)),
    inBandRatio: s.elapsedMs > 0 ? s.inBandMs / s.elapsedMs : 1,
    activeHerbWindowIndex: findActiveHerbWindow(s),
    droppedWindows: [s.droppedWindows[0], s.droppedWindows[1]],
    herbScore: s.herbScore,
    extremeMs: Math.round(s.extremeMs),
    quality,
    estimatedGrade: computeLoDanQualityGrade(quality),
    ...(s.lastDropFeedback ? { lastDropFeedback: s.lastDropFeedback } : {}),
  }
}

function buildOutcome(s: InternalLoDanState): LoDanOutcome | null {
  if (s.status === 'playing') return null
  const quality = computeQualityScore(s)
  return {
    status: s.status,
    grade: s.status === 'won' ? computeLoDanQualityGrade(quality) : null,
    quality,
    herbDropsCompleted: Number(s.droppedWindows[0]) + Number(s.droppedWindows[1]),
  }
}

function stepThermalSubstep(s: InternalLoDanState, sliceMs: number): void {
  const dtSec = sliceMs / 1000
  const targetRate = resolveTargetThermalRate(s.isStoking, s.isVenting)
  const alpha = 1 - Math.exp(-LO_DAN_THERMAL_SMOOTHING * dtSec)
  const prevVel = s.heatVelocity
  s.heatVelocity += (targetRate - s.heatVelocity) * alpha
  let nextHeat = s.heat + 0.5 * (prevVel + s.heatVelocity) * dtSec
  if (nextHeat <= 0) {
    nextHeat = 0
    s.heatVelocity = 0
  } else if (nextHeat >= 100) {
    nextHeat = 100
    s.heatVelocity = 0
  }
  s.heat = nextHeat
  const band = resolveLoDanThermalBand(s.elapsedMs + sliceMs * 0.5)
  if (s.heat >= band.optimalMin && s.heat <= band.optimalMax) {
    s.inBandMs += sliceMs
  }
  if (s.heat <= 0 || s.heat >= 100) {
    s.extremeMs += sliceMs
    if (s.extremeMs >= LO_DAN_EXTREME_FAIL_MS) {
      s.status = 'failed'
      s.isStoking = false
      s.isVenting = false
      return
    }
  } else {
    s.extremeMs = 0
  }
  s.elapsedMs = Math.min(LO_DAN_DURATION_MS, s.elapsedMs + sliceMs)
  for (let i = 0; i < LO_DAN_HERB_WINDOWS.length; i += 1) {
    const [, end] = LO_DAN_HERB_WINDOWS[i]!
    if (!s.droppedWindows[i] && !s.missedWindows[i] && s.elapsedMs > end) {
      s.missedWindows[i] = true
      s.herbScore = Math.max(-25, s.herbScore - 10)
    }
  }
}

export function createLoDanAlchemySession(): LoDanAlchemySession {
  const s: InternalLoDanState = {
    status: 'playing',
    heat: 50,
    heatVelocity: 0,
    isStoking: false,
    isVenting: false,
    elapsedMs: 0,
    inBandMs: 0,
    extremeMs: 0,
    herbScore: 0,
    droppedWindows: [false, false],
    missedWindows: [false, false],
    dropFeedbackSeq: 0,
  }

  return {
    stokeBellows(): void {
      if (s.status !== 'playing') return
      s.heat = Math.min(100, s.heat + 14)
      if (s.heat >= 100) s.heatVelocity = 0
      else s.extremeMs = 0
    },
    ventSteam(): void {
      if (s.status !== 'playing') return
      s.heat = Math.max(0, s.heat - 14)
      if (s.heat <= 0) s.heatVelocity = 0
      else s.extremeMs = 0
    },
    setStoking(active: boolean): void {
      if (active && s.status !== 'playing') return
      s.isStoking = active
    },
    setVenting(active: boolean): void {
      if (active && s.status !== 'playing') return
      s.isVenting = active
    },
    dropHerb() {
      if (s.status !== 'playing') return { ok: false }
      const winIdx = findActiveHerbWindow(s)
      if (winIdx === null) {
        s.herbScore = Math.max(-20, s.herbScore - 4)
        s.lastDropFeedback = { windowIndex: -1, timing: 'outside', seq: ++s.dropFeedbackSeq }
        return { ok: true, timing: 'outside' }
      }
      s.droppedWindows[winIdx] = true
      const [start, end] = LO_DAN_HERB_WINDOWS[winIdx]!
      const center = (start + end) / 2
      const exact = Math.abs(s.elapsedMs - center) <= 650
      const timing: LoDanDropTiming = exact ? 'exact' : 'good'
      s.herbScore += exact ? 15 : 8
      s.lastDropFeedback = { windowIndex: winIdx, timing, seq: ++s.dropFeedbackSeq }
      return { ok: true, timing }
    },
    step(deltaMs: number): LoDanSnapshot {
      if (s.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return buildSnapshot(s)
      let remainingMs = Math.min(deltaMs, Math.max(0, LO_DAN_DURATION_MS - s.elapsedMs))
      while (remainingMs > 0 && s.status === 'playing') {
        const sliceMs = Math.min(LO_DAN_MAX_SUBSTEP_MS, remainingMs)
        remainingMs -= sliceMs
        stepThermalSubstep(s, sliceMs)
      }
      if (s.status === 'playing' && s.elapsedMs >= LO_DAN_DURATION_MS) {
        const quality = computeQualityScore(s)
        s.status = quality >= LO_DAN_MIN_WIN_QUALITY ? 'won' : 'failed'
        s.isStoking = false
        s.isVenting = false
      }
      return buildSnapshot(s)
    },
    cancel(): LoDanOutcome {
      if (s.status === 'playing') s.status = 'cancelled'
      s.isStoking = false
      s.isVenting = false
      return buildOutcome(s)!
    },
    getSnapshot: () => buildSnapshot(s),
    toOutcome: () => results.finish(s, buildOutcome(s)),
  }
}

const results = createResultBook<LoDanOutcome>()
export const consumeLoDanAlchemyResult = results.consume
