// Pure headless simulation tick accumulator driven by TimeAuthority and clamped to background-tab safety bounds.

import { MAX_BACKGROUND_TAB_STEP_SECONDS } from '../foundation/clock'
import { TimeAuthority } from './TimeAuthority'

export interface SimulationTickSnapshot {
  readonly tickCount: number
  readonly elapsedSimSeconds: number
  readonly lastStepSeconds: number
  readonly lastWallMs: number
}

function clampMaxStepSeconds(raw: number): number {
  if (!Number.isFinite(raw) || raw < 0) return MAX_BACKGROUND_TAB_STEP_SECONDS
  return Math.min(raw, MAX_BACKGROUND_TAB_STEP_SECONDS)
}

export class SimulationTicker {
  private readonly timeAuthority: TimeAuthority
  private readonly maxStepSeconds: number
  private tickCount = 0
  private elapsedSimSeconds = 0
  private lastStepSeconds = 0
  private lastWallMs: number

  constructor(
    timeAuthority: TimeAuthority = new TimeAuthority(),
    maxStepSeconds: number = MAX_BACKGROUND_TAB_STEP_SECONDS,
  ) {
    this.timeAuthority = timeAuthority
    this.maxStepSeconds = clampMaxStepSeconds(maxStepSeconds)
    this.lastWallMs = this.timeAuthority.now()
  }

  step(rawDeltaMs?: number): SimulationTickSnapshot {
    const wallNow = this.timeAuthority.now()
    const wallDeltaSeconds = Math.max(0, (wallNow - this.lastWallMs) / 1000)
    const candidateSeconds =
      rawDeltaMs !== undefined && Number.isFinite(rawDeltaMs)
        ? Math.max(0, rawDeltaMs / 1000)
        : wallDeltaSeconds
    const stepSeconds = Math.min(candidateSeconds, this.maxStepSeconds)

    this.tickCount += 1
    this.elapsedSimSeconds += stepSeconds
    this.lastStepSeconds = stepSeconds
    this.lastWallMs = wallNow
    return this.getSnapshot()
  }

  getSnapshot(): SimulationTickSnapshot {
    return Object.freeze({
      tickCount: this.tickCount,
      elapsedSimSeconds: this.elapsedSimSeconds,
      lastStepSeconds: this.lastStepSeconds,
      lastWallMs: this.lastWallMs,
    })
  }

  syncWallClock(): void {
    this.lastWallMs = Math.max(this.lastWallMs, this.timeAuthority.now())
  }

  resetRuntime(): void {
    this.tickCount = 0
    this.elapsedSimSeconds = 0
    this.lastStepSeconds = 0
    this.lastWallMs = this.timeAuthority.now()
  }
}
