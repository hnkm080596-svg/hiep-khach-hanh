// Shared clock contract and canonical Wuxia time constants.

export interface ClockSource {
  nowMs(): number
  subscribe(listener: (nowMs: number, deltaMs: number) => void): () => void
}

// Offline accrual holds a full day at one third active speed: same maximum Insight as 8 active hours.
export const DEFAULT_MAX_OFFLINE_SECONDS = 24 * 3600
export const OFFLINE_CHU_THIEN_RATE = 1 / 3

// Background-tab simulation clamp kept strictly separate from DEFAULT_MAX_OFFLINE_SECONDS.
export const MAX_BACKGROUND_TAB_STEP_SECONDS = 30

// ClaimResourcePool (Stamina) refills linearly to 100% over 24 hours.
export const CLAIM_POOL_FULL_REFILL_SECONDS = 24 * 3600

// Integer Chu Thien cycle conversions measured in effective cultivation seconds.
export const CHU_THIEN_MINOR_SECONDS = 60
export const CHU_THIEN_MEDITATION_CYCLE_SECONDS = 1440
export const CHU_THIEN_MAJOR_SECONDS = 3600
export const CHU_THIEN_PERFECT_SECONDS = 28_800
