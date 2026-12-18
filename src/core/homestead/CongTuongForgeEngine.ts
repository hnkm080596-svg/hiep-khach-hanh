// Pure Cong Tuong 2-phase forging minigame engine (x1 per turn, 12-15s):
// Phase 1: 5 hammer strikes on oscillating forge heat bar -> Phase 2: 1 water quench lock -> pass/good/perfect.

import type { CraftMinigameGrade } from './CraftMinigameGradePolicy'

export const FORGE_STRIKE_COUNT = 5
export const FORGE_STRIKE_TIMEOUT_MS = 2_600
export const FORGE_QUENCH_TIMEOUT_MS = 2_400
const FORGE_MIN_WIN_SCORE = 200

export type CongTuongForgePhase = 'hammering' | 'quenching'
export type CongTuongForgeStatus = 'playing' | 'won' | 'failed' | 'cancelled'
export type CongTuongHitRating = 'gold' | 'red' | 'outer' | 'miss'

export interface CongTuongForgeSnapshot {
  readonly status: CongTuongForgeStatus
  readonly phase: CongTuongForgePhase
  readonly strikeIndex: number
  readonly totalStrikes: number
  readonly indicator01: number
  readonly score: number
  readonly maxScore: number
  readonly strikeRatings: readonly CongTuongHitRating[]
  readonly quenchRating: CongTuongHitRating | null
  readonly phaseRemainingMs: number
  readonly estimatedGrade: CraftMinigameGrade
}

export interface CongTuongForgeOutcome {
  readonly status: 'won' | 'failed' | 'cancelled'
  readonly grade: CraftMinigameGrade | null
  readonly score: number
  readonly strikeRatings: readonly CongTuongHitRating[]
  readonly quenchRating: CongTuongHitRating | null
}

export interface CongTuongForgeSession {
  strike(): { readonly ok: boolean; readonly rating?: CongTuongHitRating }
  quench(): { readonly ok: boolean; readonly rating?: CongTuongHitRating }
  step(deltaMs: number): CongTuongForgeSnapshot
  cancel(): CongTuongForgeOutcome
  getSnapshot(): CongTuongForgeSnapshot
  toOutcome(): CongTuongForgeOutcome | null
}

export function computeCongTuongForgeGrade(score: number): CraftMinigameGrade {
  if (score >= 550) return 'perfect'
  if (score >= 420) return 'good'
  return 'pass'
}

function evaluateTriangleIndicator(elapsedMs: number, cyclesPerSec: number, phaseOffset: number): number {
  const raw = (elapsedMs / 1000) * cyclesPerSec + phaseOffset
  const frac = raw - Math.floor(raw)
  return frac <= 0.5 ? frac * 2 : 2 - frac * 2
}

function scoreStrikeIndicator(val01: number): { readonly rating: CongTuongHitRating; readonly pts: number } {
  if (val01 >= 0.4 && val01 <= 0.6) return { rating: 'gold', pts: 100 }
  if (val01 >= 0.28 && val01 <= 0.72) return { rating: 'red', pts: 68 }
  return { rating: 'outer', pts: 25 }
}

function scoreQuenchIndicator(val01: number): { readonly rating: CongTuongHitRating; readonly pts: number } {
  if (val01 >= 0.42 && val01 <= 0.58) return { rating: 'gold', pts: 150 }
  if (val01 >= 0.3 && val01 <= 0.7) return { rating: 'red', pts: 95 }
  return { rating: 'outer', pts: 35 }
}

interface InternalForgeState {
  status: CongTuongForgeStatus
  phase: CongTuongForgePhase
  strikeIndex: number
  phaseElapsedMs: number
  indicator01: number
  score: number
  strikeRatings: CongTuongHitRating[]
  quenchRating: CongTuongHitRating | null
  basePhaseOffset: number
}

function currentPhaseTimeoutMs(s: InternalForgeState): number {
  return s.phase === 'hammering' ? FORGE_STRIKE_TIMEOUT_MS : FORGE_QUENCH_TIMEOUT_MS
}

function currentSpeed(s: InternalForgeState): number {
  return s.phase === 'hammering' ? 0.78 + s.strikeIndex * 0.08 : 0.95
}

function finalizeQuench(s: InternalForgeState, rating: CongTuongHitRating, pts: number): void {
  s.quenchRating = rating
  s.score += pts
  s.status = s.score >= FORGE_MIN_WIN_SCORE ? 'won' : 'failed'
}

function advanceStrike(s: InternalForgeState, rating: CongTuongHitRating, pts: number): void {
  s.strikeRatings.push(rating)
  s.score += pts
  s.strikeIndex += 1
  s.phaseElapsedMs = 0
  if (s.strikeIndex >= FORGE_STRIKE_COUNT) {
    s.phase = 'quenching'
  }
  s.indicator01 = evaluateTriangleIndicator(0, currentSpeed(s), s.basePhaseOffset)
}

function buildSnapshot(s: InternalForgeState): CongTuongForgeSnapshot {
  const timeout = currentPhaseTimeoutMs(s)
  return {
    status: s.status,
    phase: s.phase,
    strikeIndex: s.strikeIndex,
    totalStrikes: FORGE_STRIKE_COUNT,
    indicator01: s.indicator01,
    score: s.score,
    maxScore: 650,
    strikeRatings: [...s.strikeRatings],
    quenchRating: s.quenchRating,
    phaseRemainingMs: Math.max(0, Math.round(timeout - s.phaseElapsedMs)),
    estimatedGrade: computeCongTuongForgeGrade(s.score),
  }
}

function buildOutcome(s: InternalForgeState): CongTuongForgeOutcome | null {
  if (s.status === 'playing') return null
  return {
    status: s.status,
    grade: s.status === 'won' ? computeCongTuongForgeGrade(s.score) : null,
    score: s.score,
    strikeRatings: [...s.strikeRatings],
    quenchRating: s.quenchRating,
  }
}

export function createCongTuongForgeSession(opts?: { readonly random?: () => number }): CongTuongForgeSession {
  const rawRng = opts?.random?.() ?? 0.25
  const baseOffset = Number.isFinite(rawRng) ? Math.max(0.05, Math.min(0.2, (rawRng % 0.15) + 0.05)) : 0.1
  const s: InternalForgeState = {
    status: 'playing',
    phase: 'hammering',
    strikeIndex: 0,
    phaseElapsedMs: 0,
    indicator01: evaluateTriangleIndicator(0, 0.78, baseOffset),
    score: 0,
    strikeRatings: [],
    quenchRating: null,
    basePhaseOffset: baseOffset,
  }

  return {
    strike() {
      if (s.status !== 'playing' || s.phase !== 'hammering') return { ok: false }
      const evalRes = scoreStrikeIndicator(s.indicator01)
      advanceStrike(s, evalRes.rating, evalRes.pts)
      return { ok: true, rating: evalRes.rating }
    },
    quench() {
      if (s.status !== 'playing' || s.phase !== 'quenching') return { ok: false }
      const evalRes = scoreQuenchIndicator(s.indicator01)
      finalizeQuench(s, evalRes.rating, evalRes.pts)
      return { ok: true, rating: evalRes.rating }
    },
    step(deltaMs: number): CongTuongForgeSnapshot {
      if (s.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return buildSnapshot(s)
      s.phaseElapsedMs += deltaMs
      const timeout = currentPhaseTimeoutMs(s)
      if (s.phaseElapsedMs >= timeout) {
        if (s.phase === 'hammering') {
          advanceStrike(s, 'miss', 0)
        } else {
          finalizeQuench(s, 'miss', 0)
        }
        return buildSnapshot(s)
      }
      s.indicator01 = evaluateTriangleIndicator(s.phaseElapsedMs, currentSpeed(s), s.basePhaseOffset)
      return buildSnapshot(s)
    },
    cancel(): CongTuongForgeOutcome {
      if (s.status === 'playing') s.status = 'cancelled'
      return buildOutcome(s)!
    },
    getSnapshot: () => buildSnapshot(s),
    toOutcome: () => buildOutcome(s),
  }
}
