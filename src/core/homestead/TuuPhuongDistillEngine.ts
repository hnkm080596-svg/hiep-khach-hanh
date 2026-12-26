import { createResultBook } from './MinigameReceipt'
// Pure Tuu Phuong (Tuu Nghe) distillation & wax-seal minigame engine (~13s, supports x1/x3/x5 batch).
// Catch the amber heart stream while dodging head/tail distillate, then seal jar cleanly -> pass/good/perfect.

import type { CraftMinigameGrade } from './CraftMinigameGradePolicy'

export const TUU_PHUONG_DISTILL_MS = 10_500
export const TUU_PHUONG_SEAL_MS = 2_500
const TUU_PHUONG_MIN_HEART_FILL = 35
const TUU_PHUONG_MIN_WIN_SCORE = 35

export type TuuStreamPhase = 'head' | 'heart' | 'tail'
export type TuuPhuongStage = 'distilling' | 'sealing'
export type TuuPhuongStatus = 'playing' | 'won' | 'failed' | 'cancelled'

const STREAM_SCHEDULE: readonly { readonly startMs: number; readonly endMs: number; readonly phase: TuuStreamPhase }[] = [
  { startMs: 0, endMs: 1_800, phase: 'head' },
  { startMs: 1_800, endMs: 4_800, phase: 'heart' },
  { startMs: 4_800, endMs: 6_100, phase: 'tail' },
  { startMs: 6_100, endMs: 9_100, phase: 'heart' },
  { startMs: 9_100, endMs: TUU_PHUONG_DISTILL_MS, phase: 'tail' },
]

export interface TuuPhuongSnapshot {
  readonly status: TuuPhuongStatus
  readonly stage: TuuPhuongStage
  readonly streamPhase: TuuStreamPhase
  readonly isJarCatching: boolean
  readonly heartFill: number
  readonly impurity: number
  readonly sealIndicator01: number
  readonly sealBonus: number
  readonly elapsedMs: number
  readonly remainingMs: number
  readonly nextPhaseInMs: number
  readonly score: number
  readonly estimatedGrade: CraftMinigameGrade
}

export interface TuuPhuongOutcome {
  readonly status: 'won' | 'failed' | 'cancelled'
  readonly grade: CraftMinigameGrade | null
  readonly score: number
  readonly heartFill: number
  readonly impurity: number
}

export interface TuuPhuongDistillSession {
  setJarCatching(catching: boolean): void
  toggleJarCatching(): boolean
  sealJar(): { readonly ok: boolean; readonly bonus?: number }
  step(deltaMs: number): TuuPhuongSnapshot
  cancel(): TuuPhuongOutcome
  getSnapshot(): TuuPhuongSnapshot
  toOutcome(): TuuPhuongOutcome | null
}

export function computeTuuPhuongGrade(score: number): CraftMinigameGrade {
  if (score >= 85) return 'perfect'
  if (score >= 64) return 'good'
  return 'pass'
}

function evaluateSealBar(sealElapsedMs: number): number {
  const raw = (sealElapsedMs / 1000) * 0.92 + 0.1
  const frac = raw - Math.floor(raw)
  return frac <= 0.5 ? frac * 2 : 2 - frac * 2
}

function resolveStreamWindow(distillMs: number): { readonly phase: TuuStreamPhase; readonly nextInMs: number } {
  for (const seg of STREAM_SCHEDULE) {
    if (distillMs < seg.endMs) {
      return { phase: seg.phase, nextInMs: Math.max(0, Math.round(seg.endMs - distillMs)) }
    }
  }
  return { phase: 'tail', nextInMs: 0 }
}

interface InternalTuuState {
  status: TuuPhuongStatus
  stage: TuuPhuongStage
  isJarCatching: boolean
  heartFill: number
  impurity: number
  distillElapsedMs: number
  sealElapsedMs: number
  sealIndicator01: number
  sealBonus: number
}

function computeScore(s: InternalTuuState): number {
  const base = Math.min(100, s.heartFill) * 0.85 - Math.min(45, s.impurity * 0.9) + s.sealBonus
  return Math.max(0, Math.min(100, Math.round(base)))
}

function finalizeDistillRun(s: InternalTuuState, bonus: number): void {
  s.sealBonus = bonus
  const score = computeScore(s)
  s.status = s.heartFill >= TUU_PHUONG_MIN_HEART_FILL && score >= TUU_PHUONG_MIN_WIN_SCORE ? 'won' : 'failed'
}

function buildSnapshot(s: InternalTuuState): TuuPhuongSnapshot {
  const win = resolveStreamWindow(s.distillElapsedMs)
  const score = computeScore(s)
  const totalElapsed = s.distillElapsedMs + s.sealElapsedMs
  const remainingMs =
    s.stage === 'distilling'
      ? TUU_PHUONG_DISTILL_MS - s.distillElapsedMs + TUU_PHUONG_SEAL_MS
      : TUU_PHUONG_SEAL_MS - s.sealElapsedMs
  return {
    status: s.status,
    stage: s.stage,
    streamPhase: win.phase,
    isJarCatching: s.isJarCatching,
    heartFill: Math.round(s.heartFill),
    impurity: Math.round(s.impurity),
    sealIndicator01: s.sealIndicator01,
    sealBonus: s.sealBonus,
    elapsedMs: Math.round(totalElapsed),
    remainingMs: Math.max(0, Math.round(remainingMs)),
    nextPhaseInMs: s.stage === 'distilling' ? win.nextInMs : 0,
    score,
    estimatedGrade: computeTuuPhuongGrade(score),
  }
}

function buildOutcome(s: InternalTuuState): TuuPhuongOutcome | null {
  if (s.status === 'playing') return null
  const score = computeScore(s)
  return {
    status: s.status,
    grade: s.status === 'won' ? computeTuuPhuongGrade(score) : null,
    score,
    heartFill: Math.round(s.heartFill),
    impurity: Math.round(s.impurity),
  }
}

function advanceDistillingStage(s: InternalTuuState, deltaMs: number): number {
  if (s.stage !== 'distilling') return deltaMs
  const distillStep = Math.min(deltaMs, Math.max(0, TUU_PHUONG_DISTILL_MS - s.distillElapsedMs))
  let cursor = s.distillElapsedMs
  const target = s.distillElapsedMs + distillStep
  while (cursor < target) {
    const curWin = resolveStreamWindow(cursor)
    const slice = Math.min(target - cursor, Math.max(1, curWin.nextInMs))
    if (s.isJarCatching) {
      const deltaFill = (slice / 1000) * 24
      if (curWin.phase === 'heart') s.heartFill = Math.min(100, s.heartFill + deltaFill)
      else s.impurity = Math.min(100, s.impurity + deltaFill)
    }
    cursor += slice
  }
  s.distillElapsedMs = target
  if (s.distillElapsedMs >= TUU_PHUONG_DISTILL_MS) {
    s.stage = 'sealing'
    s.isJarCatching = false
  }
  return deltaMs - distillStep
}

function advanceSealingStage(s: InternalTuuState, remaining: number): void {
  if (s.stage !== 'sealing' || remaining <= 0) return
  s.sealElapsedMs = Math.min(TUU_PHUONG_SEAL_MS, s.sealElapsedMs + remaining)
  s.sealIndicator01 = evaluateSealBar(s.sealElapsedMs)
  if (s.sealElapsedMs >= TUU_PHUONG_SEAL_MS) {
    finalizeDistillRun(s, 0)
  }
}

export function createTuuPhuongDistillSession(): TuuPhuongDistillSession {
  const s: InternalTuuState = {
    status: 'playing',
    stage: 'distilling',
    isJarCatching: false,
    heartFill: 0,
    impurity: 0,
    distillElapsedMs: 0,
    sealElapsedMs: 0,
    sealIndicator01: evaluateSealBar(0),
    sealBonus: 0,
  }

  return {
    setJarCatching(catching: boolean): void {
      if (s.status !== 'playing' || s.stage !== 'distilling') return
      s.isJarCatching = catching
    },
    toggleJarCatching(): boolean {
      if (s.status !== 'playing' || s.stage !== 'distilling') return s.isJarCatching
      s.isJarCatching = !s.isJarCatching
      return s.isJarCatching
    },
    sealJar() {
      if (s.status !== 'playing' || s.stage !== 'sealing') return { ok: false }
      const v = s.sealIndicator01
      const bonus = v >= 0.4 && v <= 0.6 ? 20 : v >= 0.28 && v <= 0.72 ? 10 : 0
      finalizeDistillRun(s, bonus)
      return { ok: true, bonus }
    },
    step(deltaMs: number): TuuPhuongSnapshot {
      if (s.status !== 'playing' || !Number.isFinite(deltaMs) || deltaMs <= 0) return buildSnapshot(s)
      const remaining = advanceDistillingStage(s, deltaMs)
      advanceSealingStage(s, remaining)
      return buildSnapshot(s)
    },
    cancel(): TuuPhuongOutcome {
      if (s.status === 'playing') s.status = 'cancelled'
      return buildOutcome(s)!
    },
    getSnapshot: () => buildSnapshot(s),
    toOutcome: () => results.finish(s, buildOutcome(s)),
  }
}

const results = createResultBook<TuuPhuongOutcome>()
export const consumeTuuPhuongDistillResult = results.consume
