// Shared clock contract and canonical Wuxia time constants.

export interface ClockSource {
  nowMs(): number
  subscribe(listener: (nowMs: number, deltaMs: number) => void): () => void
}

// Offline cultivation cap is 8 hours (28,800s = 1 Perfect Chu Thien); extendable to 10h (36,000s) via Hai Nap Bach Xuyen.
export const DEFAULT_MAX_OFFLINE_SECONDS = 8 * 3600
export const EXTENDED_MAX_OFFLINE_SECONDS = 10 * 3600

// Background-tab simulation clamp kept strictly separate from DEFAULT_MAX_OFFLINE_SECONDS.
export const MAX_BACKGROUND_TAB_STEP_SECONDS = 30

// ClaimResourcePool (Stamina) refills linearly to 100% over 24 hours.
export const CLAIM_POOL_FULL_REFILL_SECONDS = 24 * 3600

// Integer Chu Thien cycle conversions aligned to the 8h offline cap.
export const CHU_THIEN_MINOR_SECONDS = 60
export const CHU_THIEN_MEDITATION_CYCLE_SECONDS = 1440
export const CHU_THIEN_MAJOR_SECONDS = 3600
export const CHU_THIEN_PERFECT_SECONDS = 28_800
