// Single authorized wall clock for gameplay simulation (forward-only monotonic anchor).
// After construction/anchor, Date.now() is never consulted on the hot path.

import { utcDayBucket, utcWeekBucket } from './GameClock'

const MIN_VALID_LOCAL_CALENDAR_MS = 86_400_000
let cachedCalendarMinuteBucket = -1
let cachedCalendarDayKey = '1970-01-01'

/** Formats epoch wall milliseconds into local YYYY-MM-DD calendar day key via authorized Date access. */
export function formatLocalCalendarDayKeyFromWallMs(wallMs: number): string {
  if (!Number.isFinite(wallMs) || wallMs < MIN_VALID_LOCAL_CALENDAR_MS) return '1970-01-01'
  const minuteBucket = Math.floor(wallMs / 60_000)
  if (minuteBucket === cachedCalendarMinuteBucket) {
    return cachedCalendarDayKey
  }
  const dt = new Date(wallMs)
  const y = String(dt.getFullYear()).padStart(4, '0')
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  cachedCalendarMinuteBucket = minuteBucket
  cachedCalendarDayKey = `${y}-${m}-${d}`
  return cachedCalendarDayKey
}

export interface TimeAuthorityDeps {
  readonly wallNow?: () => number
  readonly monotonicNow?: () => number
}

export class TimeAuthority {
  private readonly wallNow: () => number
  private readonly monotonicNow: () => number
  private anchorWallMs: number
  private anchorMonoMs: number
  private lastNowMs: number
  private serverAnchored = false

  constructor(deps: TimeAuthorityDeps = {}) {
    this.wallNow = deps.wallNow ?? (() => Date.now())
    this.monotonicNow = deps.monotonicNow ?? (() => performance.now())

    const wall = this.wallNow()
    this.anchorWallMs = Number.isFinite(wall) && wall >= 0 ? wall : 0
    this.anchorMonoMs = this.monotonicNow()
    this.lastNowMs = this.anchorWallMs
  }

  now(): number {
    const mono = this.monotonicNow()
    if (!Number.isFinite(this.anchorMonoMs) && Number.isFinite(mono)) {
      this.anchorWallMs = this.lastNowMs
      this.anchorMonoMs = mono
    }
    const computed = this.anchorWallMs + (mono - this.anchorMonoMs)
    this.lastNowMs = Number.isFinite(computed) ? Math.max(this.lastNowMs, computed) : this.lastNowMs
    return this.lastNowMs
  }

  nowSeconds(): number {
    return this.now() / 1000
  }

  anchorFromServer(serverWallMs: number): boolean {
    if (!Number.isFinite(serverWallMs) || serverWallMs < 0) {
      return false
    }
    if (this.serverAnchored) {
      this.rebase(serverWallMs)
      return true
    }
    const safeWall = Math.max(this.lastNowMs, serverWallMs)
    this.anchorWallMs = safeWall
    this.anchorMonoMs = this.monotonicNow()
    this.lastNowMs = safeWall
    this.serverAnchored = true
    return true
  }

  monotonic(): number {
    return this.monotonicNow()
  }

  dayBucket(): number {
    return utcDayBucket(this.now())
  }

  weekBucket(): number {
    return utcWeekBucket(this.now())
  }

  rebase(serverWallMs: number): void {
    if (!Number.isFinite(serverWallMs)) {
      return
    }
    const current = this.now()
    this.anchorWallMs = Math.max(current, serverWallMs)
    this.lastNowMs = this.anchorWallMs
    this.anchorMonoMs = this.monotonicNow()
  }

  /**
   * Re-anchors forward against wallNow() on OS sleep / background tab resume
   * when monotonic performance.now() paused while real wall clock advanced.
   */
  syncWallClockOnResume(): number {
    if (this.serverAnchored) {
      return this.now()
    }
    const wall = this.wallNow()
    if (Number.isFinite(wall) && wall > 0) {
      this.rebase(wall)
    }
    return this.now()
  }
}
