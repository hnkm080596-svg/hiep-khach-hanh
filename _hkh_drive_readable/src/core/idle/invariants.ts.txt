// Pure idle-domain invariants shared across property tests, dev assertions, and save-restore checks.

import {
  DEFAULT_MAX_OFFLINE_SECONDS,
  MAX_BACKGROUND_TAB_STEP_SECONDS,
} from '../foundation/clock'
import { decomposeChuThien } from './GameClock'
import type { SimulationTickSnapshot } from './SimulationTicker'

export function assertSimulationTickInvariants(
  prev: SimulationTickSnapshot,
  next: SimulationTickSnapshot,
  maxStepSeconds: number = MAX_BACKGROUND_TAB_STEP_SECONDS,
): void {
  const safeMax = Number.isFinite(maxStepSeconds)
    ? Math.min(Math.max(0, maxStepSeconds), MAX_BACKGROUND_TAB_STEP_SECONDS)
    : MAX_BACKGROUND_TAB_STEP_SECONDS

  if (next.tickCount !== prev.tickCount + 1) {
    throw new Error(`Tick invariant violated: expected ${prev.tickCount + 1}, got ${next.tickCount}`)
  }
  if (!Number.isFinite(next.elapsedSimSeconds) || next.elapsedSimSeconds < prev.elapsedSimSeconds) {
    throw new Error(
      `Elapsed simulation invariant violated: prev=${prev.elapsedSimSeconds}, next=${next.elapsedSimSeconds}`,
    )
  }
  if (!Number.isFinite(next.lastStepSeconds) || next.lastStepSeconds < 0 || next.lastStepSeconds > safeMax) {
    throw new Error(
      `Step clamp invariant violated: step=${next.lastStepSeconds}, max=${safeMax}`,
    )
  }
  if (!Number.isFinite(next.lastWallMs) || next.lastWallMs < prev.lastWallMs) {
    throw new Error(
      `Monotonic wall clock invariant violated: prev=${prev.lastWallMs}, next=${next.lastWallMs}`,
    )
  }
}

export function assertOfflineSettlementInvariants(
  lastSavedMs: number,
  nowMs: number,
  settledSeconds: number,
  maxOfflineSeconds: number = DEFAULT_MAX_OFFLINE_SECONDS,
): void {
  const safeMax = Number.isFinite(maxOfflineSeconds) && maxOfflineSeconds >= 0
    ? maxOfflineSeconds
    : DEFAULT_MAX_OFFLINE_SECONDS
  if (!Number.isFinite(settledSeconds) || settledSeconds < 0 || settledSeconds > safeMax) {
    throw new Error(
      `Offline cap invariant violated for [${lastSavedMs}, ${nowMs}]: settled=${settledSeconds}, max=${safeMax}`,
    )
  }
  const wholeSeconds = Math.floor(settledSeconds)
  const parts = decomposeChuThien(wholeSeconds)
  const reconstructed =
    parts.perfectCount * 28_800 +
    parts.majorCount * 3_600 +
    parts.minorCount * 60 +
    parts.remainderSeconds
  if (reconstructed !== wholeSeconds) {
    throw new Error(
      `Chu Thien conservation invariant violated: expected ${wholeSeconds}, reconstructed ${reconstructed}`,
    )
  }
}
