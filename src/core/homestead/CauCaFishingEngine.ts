import { createResultBook } from './MinigameReceipt'
// Pure Stardew-style vertical tension fishing engine for Du Tien Dao 3D overworld fishing.
// Zero Vue, DOM, Three.js, or wall-clock imports; deterministic step(deltaMs) physics.

export const CAU_CA_CAST_SETTLE_MS = 950
export const CAU_CA_WAIT_MIN_MS = 1800
export const CAU_CA_WAIT_MAX_MS = 3600
export const CAU_CA_BITE_WINDOW_MS = 2600
export const CAU_CA_MAX_DURATION_MS = 24_000
export const CAU_CA_START_PROGRESS = 0.18

export type CauCaFishingGrade = 'pass' | 'good' | 'perfect'
export type CauCaFishingStatus = 'casting' | 'waiting' | 'bite' | 'playing' | 'won' | 'lost' | 'cancelled'
export type CauCaFishingEscapeReason = 'missed_bite' | 'timeout' | null
export type CauCaReelDirection = -1 | 0 | 1

export type CauCaFishingInput =
  | {
      readonly type: 'reel'
      readonly held: boolean
      readonly direction?: CauCaReelDirection
    }
  | {
      readonly type: 'strike'
    }

export interface CauCaFishingSnapshot {
  readonly status: CauCaFishingStatus
  readonly elapsedMs: number
  readonly durationMs: number
  readonly remainingMs: number
  readonly castProgress01: number
  readonly waitProgress01: number
  readonly biteProgress01: number
  readonly biteRemainingMs: number
  readonly escapeReason: CauCaFishingEscapeReason
  readonly zoneCenter: number
  readonly zoneHeight: number
  readonly fishPosition: number
  readonly fishInside: boolean
  readonly progress: number
  readonly reeling: boolean
  readonly reelDirection: CauCaReelDirection
  readonly inZoneRatio: number
  readonly estimatedGrade: CauCaFishingGrade
}

export interface CauCaFishingOutcome {
  readonly status: 'won' | 'lost' | 'cancelled'
  readonly grade: CauCaFishingGrade | null
  readonly elapsedMs: number
  readonly inZoneRatio: number
}

export interface CauCaFishingSession {
  input(action: CauCaFishingInput): void
  step(deltaMs: number): CauCaFishingSnapshot
  cancel(): CauCaFishingOutcome
  getSnapshot(): CauCaFishingSnapshot
  toOutcome(): CauCaFishingOutcome | null
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

export function computeCauCaGrade(inZoneRatio: number): CauCaFishingGrade {
  if (inZoneRatio >= 0.82) return 'perfect'
  if (inZoneRatio >= 0.65) return 'good'
  return 'pass'
}

function evaluateFishingTargetPosition(
  elapsedSec: number,
  hasReeled: boolean,
  castSettleSec: number,
  tier: number,
  phase: number,
): number {
  const activeSec = hasReeled ? elapsedSec : Math.max(0, elapsedSec - castSettleSec)
  if (!hasReeled && activeSec <= 0) return 0.5
  const pace = 1 + (elapsedSec / 24) * (0.2 + tier * 0.04)
  const t = activeSec * pace
  const primary = 0.25 * Math.sin(phase + t * (0.88 + tier * 0.14))
  const secondary = 0.095 * Math.sin(phase * 0.63 + t * (1.65 + tier * 0.16))
  const feint = (0.042 + tier * 0.004) * Math.sin(phase * 1.37 + t * (2.6 + tier * 0.18))
  return clamp(0.5 + primary + secondary + feint, 0.06, 0.94)
}

interface FishingSimState {
  status: CauCaFishingStatus
  escapeReason: CauCaFishingEscapeReason
  elapsedMs: number
  castElapsedMs: number
  waitElapsedMs: number
  biteElapsedMs: number
  playElapsedMs: number
  readonly waitDurationMs: number
  zoneCenter: number
  readonly zoneHeight: number
  progress: number
  reeling: boolean
  reelDirection: CauCaReelDirection
  hasReeled: boolean
  activeMs: number
  insideMs: number
  fishPosition: number
  readonly tier: number
  readonly phase: number
}

function computeReelVelocity(reeling: boolean, reelDirection: CauCaReelDirection): number {
  if (reelDirection === 1) return 0.85
  if (reelDirection === -1) return reeling ? -0.92 : -0.78
  return 0
}

function isFishInZone(s: FishingSimState): boolean {
  return Math.abs(s.zoneCenter - s.fishPosition) <= s.zoneHeight / 2
}

function isSessionActive(s: FishingSimState): boolean {
  return s.status === 'casting' || s.status === 'waiting' || s.status === 'bite' || s.status === 'playing'
}

function getInZoneRatio(s: FishingSimState): number {
  return s.activeMs > 0 ? clamp(s.insideMs / s.activeMs, 0, 1) : 0
}

function stepFishingSlice(s: FishingSimState, dtMs: number): void {
  const seconds = dtMs / 1000
  s.elapsedMs += dtMs
  if (s.status === 'casting') {
    s.castElapsedMs += dtMs
    s.fishPosition = 0.5
    if (s.castElapsedMs >= CAU_CA_CAST_SETTLE_MS) s.status = 'waiting'
    return
  }
  if (s.status === 'waiting') {
    s.waitElapsedMs += dtMs
    s.fishPosition = 0.5
    if (s.waitElapsedMs >= s.waitDurationMs) s.status = 'bite'
    return
  }
  if (s.status === 'bite') {
    s.biteElapsedMs += dtMs
    s.fishPosition = 0.5
    if (s.biteElapsedMs >= CAU_CA_BITE_WINDOW_MS) {
      s.status = 'lost'
      s.escapeReason = 'missed_bite'
    }
    return
  }
  if (s.status !== 'playing') return
  s.playElapsedMs += dtMs
  const playSec = s.playElapsedMs / 1000
  s.fishPosition = evaluateFishingTargetPosition(playSec, true, 0, s.tier, s.phase)
  const velocity = computeReelVelocity(s.reeling, s.reelDirection)
  s.zoneCenter = clamp(s.zoneCenter + velocity * seconds, s.zoneHeight / 2, 1 - s.zoneHeight / 2)
  s.activeMs += dtMs
  const inside = isFishInZone(s)
  if (inside) s.insideMs += dtMs
  s.progress = clamp(s.progress + seconds * (inside ? 0.135 : -0.065))
  if (s.progress >= 1) {
    s.status = 'won'
    return
  }
  if (s.playElapsedMs >= CAU_CA_MAX_DURATION_MS) {
    s.status = 'lost'
    s.escapeReason = 'timeout'
  }
}

function buildFishingSnapshot(s: FishingSimState): CauCaFishingSnapshot {
  const ratio = getInZoneRatio(s)
  const waitProgress01 =
    s.status === 'casting'
      ? 0
      : s.status === 'waiting'
        ? clamp(s.waitElapsedMs / Math.max(1, s.waitDurationMs), 0, 1)
        : 1
  const biteProgress01 =
    s.status === 'casting' || s.status === 'waiting'
      ? 0
      : s.status === 'bite'
        ? clamp(s.biteElapsedMs / CAU_CA_BITE_WINDOW_MS, 0, 1)
        : 1
  return {
    status: s.status,
    elapsedMs: Math.round(s.elapsedMs),
    durationMs: CAU_CA_MAX_DURATION_MS,
    remainingMs:
      s.status === 'playing' ? Math.max(0, Math.round(CAU_CA_MAX_DURATION_MS - s.playElapsedMs)) : CAU_CA_MAX_DURATION_MS,
    castProgress01: clamp(s.castElapsedMs / CAU_CA_CAST_SETTLE_MS, 0, 1),
    waitProgress01: Number(waitProgress01.toFixed(4)),
    biteProgress01: Number(biteProgress01.toFixed(4)),
    biteRemainingMs: s.status === 'bite' ? Math.max(0, Math.round(CAU_CA_BITE_WINDOW_MS - s.biteElapsedMs)) : 0,
    escapeReason: s.escapeReason,
    zoneCenter: Number(s.zoneCenter.toFixed(4)),
    zoneHeight: s.zoneHeight,
    fishPosition: Number(s.fishPosition.toFixed(4)),
    fishInside: isFishInZone(s),
    progress: Number(s.progress.toFixed(4)),
    reeling: s.reeling,
    reelDirection: s.reelDirection,
    inZoneRatio: Number(ratio.toFixed(4)),
    estimatedGrade: computeCauCaGrade(ratio),
  }
}

function buildFishingOutcome(s: FishingSimState): CauCaFishingOutcome | null {
  if (isSessionActive(s)) return null
  const ratio = Number(getInZoneRatio(s).toFixed(4))
  return { status: s.status as 'won' | 'lost' | 'cancelled', grade: s.status === 'won' ? computeCauCaGrade(ratio) : null, elapsedMs: Math.round(s.elapsedMs), inZoneRatio: ratio }
}

export function createCauCaFishingSession(opts?: {
  readonly difficultyTier?: 0 | 1 | 2
  readonly random?: () => number
}): CauCaFishingSession {
  const tier = Math.max(0, Math.min(2, Math.floor(opts?.difficultyTier ?? 0)))
  const rawPhaseSample = opts?.random ? opts.random() : 0.35
  const rawWaitSample = opts?.random ? opts.random() : 0.4
  const phaseUnit = Number.isFinite(rawPhaseSample) ? clamp(rawPhaseSample) : 0.35
  const waitUnit = Number.isFinite(rawWaitSample) ? clamp(rawWaitSample) : 0.4
  const s: FishingSimState = {
    status: 'casting',
    escapeReason: null,
    elapsedMs: 0,
    castElapsedMs: 0,
    waitElapsedMs: 0,
    biteElapsedMs: 0,
    playElapsedMs: 0,
    waitDurationMs: Math.round(CAU_CA_WAIT_MIN_MS + waitUnit * (CAU_CA_WAIT_MAX_MS - CAU_CA_WAIT_MIN_MS)),
    zoneCenter: 0.5,
    zoneHeight: Number((0.29 - tier * 0.025).toFixed(4)),
    progress: CAU_CA_START_PROGRESS,
    reeling: false,
    reelDirection: -1,
    hasReeled: false,
    activeMs: 0,
    insideMs: 0,
    fishPosition: 0.5,
    tier,
    phase: phaseUnit * Math.PI * 2,
  }

  return {
    input(action: CauCaFishingInput): void {
      if (!isSessionActive(s)) return
      if (s.status === 'casting' || s.status === 'waiting') return
      if (s.status === 'bite') {
        const isStrike = action.type === 'strike' || (action.type === 'reel' && action.held && (action.direction ?? 1) === 1)
        if (!isStrike) return
        s.status = 'playing'
        s.hasReeled = true
        s.reeling = false
        s.reelDirection = -1
        s.playElapsedMs = 0
        return
      }
      if (action.type !== 'reel') return
      s.hasReeled = true
      s.reeling = action.held
      s.reelDirection = action.direction ?? (action.held ? 1 : -1)
    },
    step(deltaMs: number): CauCaFishingSnapshot {
      if (!Number.isFinite(deltaMs) || deltaMs <= 0 || !isSessionActive(s)) return buildFishingSnapshot(s)
      const accepted = Math.min(deltaMs, 100)
      const count = Math.ceil(accepted / (1000 / 60))
      const perSlice = accepted / count
      for (let i = 0; i < count && isSessionActive(s); i += 1) {
        const slice = s.status === 'playing' ? Math.min(perSlice, CAU_CA_MAX_DURATION_MS - s.playElapsedMs) : perSlice
        if (slice > 0) stepFishingSlice(s, slice)
      }
      return buildFishingSnapshot(s)
    },
    cancel(): CauCaFishingOutcome {
      if (isSessionActive(s)) {
        s.status = 'cancelled'
        s.escapeReason = null
      }
      return buildFishingOutcome(s)!
    },
    getSnapshot: () => buildFishingSnapshot(s),
    toOutcome: () => results.finish(s, buildFishingOutcome(s)),
  }
}

const results = createResultBook<CauCaFishingOutcome>()
export const consumeCauCaFishingResult = results.consume
