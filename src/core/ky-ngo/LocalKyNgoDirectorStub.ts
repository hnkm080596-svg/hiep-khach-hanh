// Asynchronous per-player deterministic Ky Ngo Spawn Director for WorldMode === 'solo' (Wave 6A).
// Seeded by fnv1a32(userId + ':' + rollNonce) with 25-55 min roll windows and 18 min spawn TTL.
// Allows uncompleted chained B steps to roll independently of A (handled via Chained Fallback law).

import type { RealmId } from '../foundation/realm'
import type { SixArtKey } from '../stats/CompactRealmCaps'
import { isMoonlitNight, isNightShichen, resolveWorldClockSummary, type WorldClockState } from '../world/WorldClock'
import { getKyNgoStepDef, KY_NGO_STEPS } from './KyNgoCatalog'
import {
  KY_NGO_INITIAL_MAX_GRACE_MS,
  KY_NGO_INITIAL_MIN_GRACE_MS,
  KY_NGO_MISS_BACKOFF_MAX_MS,
  KY_NGO_MISS_BACKOFF_MIN_MS,
  KY_NGO_ROLL_TRIGGER_CHANCE,
  KY_NGO_SPAWN_TTL_MS,
  KY_NGO_STEP_COOLDOWN_MS,
  type KyNgoActiveSpawn,
  type KyNgoPlayerSlice,
  type KyNgoStepDef,
  type KyNgoStepId,
} from './KyNgoContracts'
import { computeNextRollCooldownMs } from './KyNgoResolutionEngine'

// Standard 32-bit FNV-1a hash for deterministic per-player async seeding in solo mode.
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

const INITIAL_GRACE_MIN_MS = KY_NGO_INITIAL_MIN_GRACE_MS
const INITIAL_GRACE_MAX_MS = KY_NGO_INITIAL_MAX_GRACE_MS
const KY_NGO_TRIGGER_PROBABILITY = KY_NGO_ROLL_TRIGGER_CHANCE
const MISS_BACKOFF_MIN_MS = KY_NGO_MISS_BACKOFF_MIN_MS
const MISS_BACKOFF_MAX_MS = KY_NGO_MISS_BACKOFF_MAX_MS

const FALLBACK_SPAWN_POINTS_BY_ZONE: Readonly<Record<string, { readonly x: number; readonly y: number }>> = {
  tieu_vien_gia_vien: { x: 2295, y: 1623 },
  zone_starter_courtyard: { x: 2162, y: 1358 },
  town_gia_hung: { x: 1620, y: 1210 },
  road_so_cap_giang_nam: { x: 1380, y: 1083 },
  foot_thieu_lam: { x: 1564, y: 980 },
  sect_tung_son_thieu_lam: { x: 2668, y: 1520 },
  foot_vo_dang: { x: 1564, y: 980 },
  sect_vo_dang: { x: 2714, y: 1580 },
  sect_cai_bang: { x: 2230, y: 1420 },
  town_lac_duong: { x: 1420, y: 1220 },
  road_hiem_dia_tay_nam: { x: 1308, y: 1671 },
  sect_dao_hoa_dao: { x: 895, y: 1628 },
  town_hac_thuy: { x: 1680, y: 1248 },
  sect_ngu_doc: { x: 2250, y: 1560 },
  vo_luong_son: { x: 2898, y: 1920 },
  dong_phu_vo_luong_son: { x: 1932, y: 1939 },
  dao_hiep_khach: { x: 2898, y: 1600 },
}

export interface RollKyNgoSpawnInput {
  readonly slice: KyNgoPlayerSlice
  readonly userId: string
  readonly nowMs: number
  readonly currentZoneId: string
  readonly availableZoneIds: readonly string[]
  readonly zoneUnlockFlagById?: Readonly<Record<string, string | undefined>>
  readonly storyFlags?: Readonly<Record<string, boolean>>
  readonly clockState: WorldClockState
  readonly weather?: string | null
  readonly playerRealmId?: RealmId
  readonly selfCultivatedNeiLi?: number
  readonly permanentFuYuan: number
  readonly sixArtScores?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly hasConflictingActiveEncounter?: boolean
  readonly forceTriggerForTest?: boolean
  readonly skipInitialCooldownForTest?: boolean
}

export interface RollKyNgoSpawnResult {
  readonly activeSpawn: KyNgoActiveSpawn | null
  readonly spawnedNow: boolean
  readonly expiredPrevious: boolean
}

function isZoneCurrentlyReachable(
  zoneId: string,
  availableSet: ReadonlySet<string>,
  unlockFlagById?: Readonly<Record<string, string | undefined>>,
  storyFlags?: Readonly<Record<string, boolean>>,
): boolean {
  if (!availableSet.has(zoneId)) return false
  const reqFlag = unlockFlagById?.[zoneId]
  if (reqFlag && !storyFlags?.[reqFlag]) return false
  return true
}

function matchesTimeWindow(
  step: KyNgoStepDef,
  clockState: WorldClockState,
  weather?: string | null,
): boolean {
  if (step.eligibility.timeWindow === 'any') return true
  if (step.eligibility.timeWindow === 'moonlit_night') {
    return isMoonlitNight(clockState, weather)
  }
  const summary = resolveWorldClockSummary(clockState.worldTimeOfDay01, clockState.worldDayCount)
  return isNightShichen(summary.shichenId) || summary.phase === 'night'
}

function listEligibleZonesForStep(
  step: KyNgoStepDef,
  availableSet: ReadonlySet<string>,
  unlockFlagById?: Readonly<Record<string, string | undefined>>,
  storyFlags?: Readonly<Record<string, boolean>>,
): readonly string[] {
  return step.spawnZones.filter((zoneId) =>
    isZoneCurrentlyReachable(zoneId, availableSet, unlockFlagById, storyFlags),
  )
}

function isStepEligibleToRoll(
  step: KyNgoStepDef,
  input: RollKyNgoSpawnInput,
  availableSet: ReadonlySet<string>,
): boolean {
  const { slice, nowMs, clockState, weather, permanentFuYuan } = input
  if (slice.completedStepIds.includes(step.stepId)) return false
  const cooldownUntil = slice.stepCooldownUntilMs[step.stepId] ?? 0
  if (nowMs < cooldownUntil) return false
  if (typeof step.eligibility.minSelfNeiLi === 'number' && (input.selfCultivatedNeiLi ?? 0) < step.eligibility.minSelfNeiLi) {
    return false
  }
  if (typeof step.eligibility.minFuYuan === 'number' && permanentFuYuan < step.eligibility.minFuYuan) {
    return false
  }
  if (step.eligibility.minSixArt) {
    const score = input.sixArtScores?.[step.eligibility.minSixArt.key] ?? 0
    if (score < step.eligibility.minSixArt.minScore) return false
  }
  if (step.eligibility.requiredStoryFlags?.some((flag) => !input.storyFlags?.[flag])) {
    return false
  }
  if (!matchesTimeWindow(step, clockState, weather)) return false
  const eligibleZones = listEligibleZonesForStep(
    step,
    availableSet,
    input.zoneUnlockFlagById,
    input.storyFlags,
  )
  return eligibleZones.length > 0
}

export function rollOrFetchLocalKyNgoSpawn(input: RollKyNgoSpawnInput): RollKyNgoSpawnResult {
  const { slice, userId, nowMs, permanentFuYuan } = input
  let expiredPrevious = false

  if (slice.activeSpawn) {
    if (nowMs < slice.activeSpawn.expiresAtMs) {
      return { activeSpawn: slice.activeSpawn, spawnedNow: false, expiredPrevious: false }
    }
    const prevStepId = slice.activeSpawn.stepId
    const expiredAtMs = Math.min(nowMs, Math.max(0, Math.trunc(slice.activeSpawn.expiresAtMs)))
    slice.activeSpawn = null
    slice.stepCooldownUntilMs[prevStepId] = expiredAtMs + KY_NGO_STEP_COOLDOWN_MS
    slice.rollNonce += 1
    const cdSeed = fnv1a32(`${userId}:exp:${slice.rollNonce}`)
    slice.nextRollEligibleAtMs = expiredAtMs + computeNextRollCooldownMs(cdSeed, permanentFuYuan)
    expiredPrevious = true
  }

  if (input.hasConflictingActiveEncounter) {
    return { activeSpawn: null, spawnedNow: false, expiredPrevious }
  }

  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : 0
  const minuteBucket = Math.floor(safeNow / 60_000)

  // Lazy-seed initial 2h..2.5h grace for fresh or legacy zero-cooldown saves so [00:00] never rolls immediately.
  if (slice.nextRollEligibleAtMs === 0 && slice.rollNonce === 0 && !input.skipInitialCooldownForTest) {
    const graceSeed = fnv1a32(`${userId}:init:${minuteBucket}`)
    const graceSpan = Math.max(1, INITIAL_GRACE_MAX_MS - INITIAL_GRACE_MIN_MS + 1)
    slice.nextRollEligibleAtMs = safeNow + INITIAL_GRACE_MIN_MS + (graceSeed % graceSpan)
    return { activeSpawn: null, spawnedNow: false, expiredPrevious }
  }

  if (!input.skipInitialCooldownForTest && safeNow < slice.nextRollEligibleAtMs) {
    return { activeSpawn: null, spawnedNow: false, expiredPrevious }
  }

  const availableSet = new Set(input.availableZoneIds)
  const candidates = KY_NGO_STEPS.filter((step) => isStepEligibleToRoll(step, input, availableSet))
  if (candidates.length === 0) {
    if (!input.skipInitialCooldownForTest) {
      // Back off 5m when no candidates fit current time/zones to prevent 15s poll hammering.
      slice.nextRollEligibleAtMs = Math.max(slice.nextRollEligibleAtMs, safeNow + 5 * 60_000)
    }
    return { activeSpawn: null, spawnedNow: false, expiredPrevious }
  }

  if (!input.forceTriggerForTest) {
    const chanceSeed = fnv1a32(`${userId}:chance:${slice.rollNonce}:${minuteBucket}`)
    const roll01 = (chanceSeed % 10_000) / 10_000
    if (roll01 >= KY_NGO_TRIGGER_PROBABILITY) {
      const backoffSeed = fnv1a32(`${userId}:miss:${slice.rollNonce}:${minuteBucket}`)
      const backoffSpan = MISS_BACKOFF_MAX_MS - MISS_BACKOFF_MIN_MS + 1
      slice.nextRollEligibleAtMs = safeNow + MISS_BACKOFF_MIN_MS + (backoffSeed % backoffSpan)
      slice.rollNonce += 1
      return { activeSpawn: null, spawnedNow: false, expiredPrevious }
    }
  }

  const seed = fnv1a32(`${userId}:${slice.rollNonce}`)
  const picked = candidates[seed % candidates.length]!
  const eligibleZones = listEligibleZonesForStep(
    picked,
    availableSet,
    input.zoneUnlockFlagById,
    input.storyFlags,
  )
  const zoneId = eligibleZones.includes(input.currentZoneId)
    ? input.currentZoneId
    : eligibleZones[(seed >>> 8) % eligibleZones.length]!
  const pos = picked.spawnPointsByZone[zoneId] ?? FALLBACK_SPAWN_POINTS_BY_ZONE[zoneId] ?? { x: 1600, y: 1200 }

  const activeSpawn: KyNgoActiveSpawn = {
    spawnId: `solo_${picked.stepId}_${slice.rollNonce}_${seed.toString(16)}`,
    stepId: picked.stepId,
    chainId: picked.chainId,
    zoneId,
    position: { x: pos.x, y: pos.y },
    spawnedAtMs: nowMs,
    expiresAtMs: nowMs + KY_NGO_SPAWN_TTL_MS,
    engaged: false,
    source: 'solo_stub',
  }
  slice.activeSpawn = activeSpawn
  const cdSeed = fnv1a32(`${userId}:spawn:${slice.rollNonce}`)
  slice.nextRollEligibleAtMs = Math.max(
    slice.nextRollEligibleAtMs,
    nowMs + KY_NGO_SPAWN_TTL_MS + computeNextRollCooldownMs(cdSeed, permanentFuYuan),
  )
  slice.rollNonce += 1
  return { activeSpawn, spawnedNow: true, expiredPrevious }
}

export interface ForceSpawnKyNgoOptions {
  readonly zoneId?: string
  readonly position?: { readonly x: number; readonly y: number }
  readonly nowMs: number
  readonly ttlMs?: number
}

// Deterministic test/dev helper used by unit tests, F9 Live Tuner, and Playwright QA captures.
export function forceSpawnStepForTesting(
  slice: KyNgoPlayerSlice,
  stepId: KyNgoStepId,
  opts: ForceSpawnKyNgoOptions,
): KyNgoActiveSpawn | null {
  const step = getKyNgoStepDef(stepId)
  if (!step) return null
  const zoneId = opts.zoneId ?? step.spawnZones[0] ?? 'town_gia_hung'
  const fallbackPt =
    step.spawnPointsByZone[zoneId] ??
    FALLBACK_SPAWN_POINTS_BY_ZONE[zoneId] ??
    Object.values(step.spawnPointsByZone)[0] ??
    { x: 1600, y: 1200 }
  const pos = opts.position ?? fallbackPt
  const ttlMs = typeof opts.ttlMs === 'number' && opts.ttlMs > 0 ? opts.ttlMs : KY_NGO_SPAWN_TTL_MS
  slice.rollNonce += 1
  const spawn: KyNgoActiveSpawn = {
    spawnId: `debug_${step.stepId}_${slice.rollNonce}`,
    stepId: step.stepId,
    chainId: step.chainId,
    zoneId,
    position: { x: pos.x, y: pos.y },
    spawnedAtMs: opts.nowMs,
    expiresAtMs: opts.nowMs + ttlMs,
    engaged: false,
    source: 'debug_forced',
  }
  slice.activeSpawn = spawn
  return spawn
}
