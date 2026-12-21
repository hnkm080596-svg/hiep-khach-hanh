import { formatLocalCalendarDayKeyFromWallMs } from '../idle/TimeAuthority'

export const WORLD_DAY_DURATION_SEC = 1440
const SHICHEN_COUNT = 12
export const SHICHEN_DURATION_SEC = WORLD_DAY_DURATION_SEC / SHICHEN_COUNT
export const DEFAULT_WORLD_TIME_OF_DAY_01 = 0.25
export const DEFAULT_WORLD_DAY_COUNT = 1

export type ShichenId =
  | 'ty'
  | 'suu'
  | 'dan'
  | 'mao'
  | 'thin'
  | 'ty_snake'
  | 'ngo'
  | 'mui'
  | 'than'
  | 'dau'
  | 'tuat'
  | 'hoi'

export type WorldClockPhase = 'dawn' | 'noon' | 'dusk' | 'night'

export interface ShichenDef {
  readonly id: ShichenId
  readonly index: number
  readonly startHour24: number
  readonly endHour24: number
  readonly defaultPhase: WorldClockPhase
  readonly isDaytime: boolean
}

export interface WorldClockState {
  readonly worldTimeOfDay01: number
  readonly worldDayCount: number
}

export interface WorldClockSummary {
  readonly worldTimeOfDay01: number
  readonly worldDayCount: number
  readonly shichenId: ShichenId
  readonly shichenIndex: number
  readonly phase: WorldClockPhase
  readonly isDaytime: boolean
  readonly isDuskTransition: boolean
  readonly hour24: number
  readonly minute: number
}

/**
 * 12 canonical Earthly Branches (Thap Nhi Canh Gio) ordered from Ty (23:00-01:00).
 * Aligned with ws3dDayNight.ts where:
 *   0.75 -> 00:00 solar (Ty midpoint)
 *   0.00 -> 06:00 solar (Mao midpoint, dawn)
 *   0.25 -> 12:00 solar (Ngo midpoint, noon & default save start)
 *   0.50 -> 18:00 solar (Dau midpoint, sunset)
 */
export const SHICHEN_DEFS: readonly ShichenDef[] = [
  { id: 'ty', index: 0, startHour24: 23, endHour24: 1, defaultPhase: 'night', isDaytime: false },
  { id: 'suu', index: 1, startHour24: 1, endHour24: 3, defaultPhase: 'night', isDaytime: false },
  { id: 'dan', index: 2, startHour24: 3, endHour24: 5, defaultPhase: 'night', isDaytime: false },
  { id: 'mao', index: 3, startHour24: 5, endHour24: 7, defaultPhase: 'dawn', isDaytime: true },
  { id: 'thin', index: 4, startHour24: 7, endHour24: 9, defaultPhase: 'dawn', isDaytime: true },
  { id: 'ty_snake', index: 5, startHour24: 9, endHour24: 11, defaultPhase: 'noon', isDaytime: true },
  { id: 'ngo', index: 6, startHour24: 11, endHour24: 13, defaultPhase: 'noon', isDaytime: true },
  { id: 'mui', index: 7, startHour24: 13, endHour24: 15, defaultPhase: 'noon', isDaytime: true },
  { id: 'than', index: 8, startHour24: 15, endHour24: 17, defaultPhase: 'noon', isDaytime: true },
  { id: 'dau', index: 9, startHour24: 17, endHour24: 19, defaultPhase: 'dusk', isDaytime: true },
  { id: 'tuat', index: 10, startHour24: 19, endHour24: 21, defaultPhase: 'night', isDaytime: false },
  { id: 'hoi', index: 11, startHour24: 21, endHour24: 23, defaultPhase: 'night', isDaytime: false },
] as const

// Canonical night Shichen IDs (19:00..05:00 solar: Tuat, Hoi, Ty, Suu, Dan).
export const NIGHT_SHICHEN_IDS: readonly ShichenId[] = ['tuat', 'hoi', 'ty', 'suu', 'dan'] as const
const NIGHT_SHICHEN_SET: ReadonlySet<ShichenId> = new Set(NIGHT_SHICHEN_IDS)

export function isNightShichen(shichenId: ShichenId): boolean {
  return NIGHT_SHICHEN_SET.has(shichenId)
}

const SOLAR_MIDNIGHT_PROGRESS_01 = 0.75
const HALF_SHICHEN_01 = 1 / (SHICHEN_COUNT * 2)
const DUSK_TRANSITION_START_01 = 0.48
const DUSK_TRANSITION_END_01 = 0.60

function normalizeWorldTimeOfDay01(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_WORLD_TIME_OF_DAY_01
  }
  const wrapped = ((raw % 1) + 1) % 1
  // Prevent IEEE-754 edge values like 0.99999999999999999 wrapping to 1.0
  return wrapped >= 1 ? 0 : wrapped
}

function normalizeWorldDayCount(raw: number | undefined): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_WORLD_DAY_COUNT
  }
  return Math.max(DEFAULT_WORLD_DAY_COUNT, Math.floor(raw))
}

/** Formats epoch wall milliseconds as local YYYY-MM-DD calendar key (synthetic tiny timestamps map to 1970-01-01). */
export function formatPlayedCalendarDayKey(nowMs: number): string {
  return formatLocalCalendarDayKeyFromWallMs(nowMs)
}

/** Tracks actual distinct calendar days played on the save clock without tying into 24-minute worldDayCount rollovers. */
export function syncPlayerPlayedDayCount(
  clock: { playedDayCount?: number; lastPlayedDayKey?: string },
  nowMs: number,
): number {
  const safeCount =
    typeof clock.playedDayCount === 'number' && Number.isFinite(clock.playedDayCount) && clock.playedDayCount >= 1
      ? Math.floor(clock.playedDayCount)
      : 0
  if (!Number.isFinite(nowMs) || nowMs < 0) return Math.max(1, safeCount)
  const todayKey = formatPlayedCalendarDayKey(nowMs)
  if (safeCount < 1) {
    clock.playedDayCount = 1
    clock.lastPlayedDayKey = todayKey
    return 1
  }
  if (typeof clock.lastPlayedDayKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(clock.lastPlayedDayKey)) {
    clock.lastPlayedDayKey = todayKey
    return safeCount
  }
  if (todayKey > clock.lastPlayedDayKey) {
    clock.playedDayCount = safeCount + 1
    clock.lastPlayedDayKey = todayKey
    return clock.playedDayCount
  }
  return safeCount
}

export function resolveWorldClockState(raw?: {
  worldTimeOfDay01?: number
  worldDayCount?: number
}): WorldClockState {
  return {
    worldTimeOfDay01: normalizeWorldTimeOfDay01(raw?.worldTimeOfDay01),
    worldDayCount: normalizeWorldDayCount(raw?.worldDayCount),
  }
}

export function advanceWorldClockSeconds(
  current: { worldTimeOfDay01?: number; worldDayCount?: number } | undefined,
  deltaSec: number,
  dayDurationSec = WORLD_DAY_DURATION_SEC,
): WorldClockState {
  const safeCurrent = resolveWorldClockState(current)
  if (!Number.isFinite(deltaSec) || deltaSec <= 0) {
    return safeCurrent
  }
  const safeDuration =
    Number.isFinite(dayDurationSec) && dayDurationSec > 0 ? dayDurationSec : WORLD_DAY_DURATION_SEC
  const progressDelta = deltaSec / safeDuration
  const combined = safeCurrent.worldTimeOfDay01 + progressDelta
  const dayRollovers = Math.floor(combined)
  const wrapped = normalizeWorldTimeOfDay01(combined)
  return {
    worldTimeOfDay01: wrapped,
    worldDayCount: safeCurrent.worldDayCount + Math.max(0, dayRollovers),
  }
}

export function resolveShichen(worldTimeOfDay01: number): ShichenDef {
  const t01 = normalizeWorldTimeOfDay01(worldTimeOfDay01)
  const shifted = (((t01 - SOLAR_MIDNIGHT_PROGRESS_01 + HALF_SHICHEN_01) % 1) + 1) % 1
  const idx = Math.floor(shifted * SHICHEN_COUNT) % SHICHEN_COUNT
  return SHICHEN_DEFS[idx] ?? SHICHEN_DEFS[6]!
}

function resolveClockPhase(worldTimeOfDay01: number): WorldClockPhase {
  const t01 = normalizeWorldTimeOfDay01(worldTimeOfDay01)
  if (t01 >= DUSK_TRANSITION_START_01 && t01 < DUSK_TRANSITION_END_01) {
    return 'dusk'
  }
  if (t01 >= 0.60 && t01 < 0.94) {
    return 'night'
  }
  if (t01 >= 0.94 || t01 < 0.14) {
    return 'dawn'
  }
  return 'noon'
}

function isDuskTransitionWindow(worldTimeOfDay01: number): boolean {
  const t01 = normalizeWorldTimeOfDay01(worldTimeOfDay01)
  return t01 >= DUSK_TRANSITION_START_01 && t01 < DUSK_TRANSITION_END_01
}

export function resolveWorldClockSummary(
  worldTimeOfDay01: number | undefined,
  worldDayCount?: number,
): WorldClockSummary {
  const t01 = normalizeWorldTimeOfDay01(worldTimeOfDay01)
  const safeDay = normalizeWorldDayCount(worldDayCount)
  const shichen = resolveShichen(t01)
  const solarFraction = (((t01 - SOLAR_MIDNIGHT_PROGRESS_01) % 1) + 1) % 1
  const totalMinutes = Math.floor(solarFraction * 1440) % 1440
  const hour24 = Math.floor(totalMinutes / 60)
  const minute = totalMinutes % 60
  return {
    worldTimeOfDay01: t01,
    worldDayCount: safeDay,
    shichenId: shichen.id,
    shichenIndex: shichen.index,
    phase: resolveClockPhase(t01),
    isDaytime: shichen.isDaytime,
    isDuskTransition: isDuskTransitionWindow(t01),
    hour24,
    minute,
  }
}

export function resolveWorldClockFromElapsed(
  elapsedSec: number,
  startOffset01 = DEFAULT_WORLD_TIME_OF_DAY_01,
  startDayCount = DEFAULT_WORLD_DAY_COUNT,
  dayDurationSec = WORLD_DAY_DURATION_SEC,
): WorldClockSummary {
  const state = advanceWorldClockSeconds(
    { worldTimeOfDay01: startOffset01, worldDayCount: startDayCount },
    Math.max(0, Number.isFinite(elapsedSec) ? elapsedSec : 0),
    dayDurationSec,
  )
  return resolveWorldClockSummary(state.worldTimeOfDay01, state.worldDayCount)
}

const LUNAR_MONTH_DAYS = 30
const FULL_MOON_WINDOW_MIN_DAY = 13
const FULL_MOON_WINDOW_MAX_DAY = 17
const MOON_BLOCKING_WEATHERS = new Set(['rain', 'storm', 'heavy_rain', 'fog', 'mist'])

// Returns canonical 1..30 lunar day of the month (15 = Ram / full moon).
export function getLunarDay(worldDayCount: number): number {
  const safeDay = normalizeWorldDayCount(worldDayCount)
  return ((safeDay - 1) % LUNAR_MONTH_DAYS) + 1
}

// True when the world is in night phase during the bright moon window (lunar days 13..17)
// and sky weather is not obscured by rain/storm/fog/mist.
export function isMoonlitNight(
  clockState: Pick<WorldClockState, 'worldTimeOfDay01' | 'worldDayCount'>,
  weather?: string | null,
): boolean {
  const summary = resolveWorldClockSummary(clockState.worldTimeOfDay01, clockState.worldDayCount)
  if (summary.isDaytime && summary.phase !== 'night') return false
  const lunarDay = getLunarDay(summary.worldDayCount)
  if (lunarDay < FULL_MOON_WINDOW_MIN_DAY || lunarDay > FULL_MOON_WINDOW_MAX_DAY) return false
  const normalizedWeather = typeof weather === 'string' ? weather.trim().toLowerCase() : 'clear'
  return !MOON_BLOCKING_WEATHERS.has(normalizedWeather)
}
