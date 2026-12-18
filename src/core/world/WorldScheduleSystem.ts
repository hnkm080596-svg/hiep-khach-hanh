import type { WorldPoint } from '../foundation/spatial25d'
import { RANDOM_COMMON_DAILY_CAP, type WuxiaContentSlice } from '../contracts/wuxiaContent'
import { WUXIA_QUESTS_BY_ID } from '../../data/quests/wuxiaQuestCatalog'
import { hasQuestReceipt } from '../quest/ProgressReceiptLedger'
import {
  resolveWorldClockSummary,
  type ShichenId,
  type WorldClockSummary,
} from './WorldClock'

export type ScheduleTimeOverride = 'auto' | 'dawn' | 'noon' | 'dusk' | 'night'

export interface EffectiveScheduleState {
  readonly summary: WorldClockSummary
  readonly isDaySchedule: boolean
  readonly isDuskDeparture: boolean
  readonly isNightSchedule: boolean
  readonly activeWeather: string
  readonly overrideMode: ScheduleTimeOverride
}

export interface TownVendorScheduleDecision {
  readonly visible: boolean
  readonly mode: 'stall' | 'dusk_depart' | 'retired'
  readonly clip: 'idle' | 'talk' | 'walk'
  readonly duskWalkProgress01: number
}

export interface SectNightGuardAnchor {
  readonly discipleId: string
  readonly guardWx: number
  readonly guardWz: number
  readonly facingYawRad: number
}

export interface SectDiscipleScheduleDecision {
  readonly visible: boolean
  readonly mode: 'drill' | 'night_watch' | 'retired'
  readonly clip: 'drill_martial' | 'idle'
  readonly guardAnchor: SectNightGuardAnchor | null
}

export interface FunctionalNpcScheduleDecision {
  readonly visible: true
  readonly mode: 'day_duty' | 'night_duty'
  readonly nightOffsetPx: WorldPoint
  readonly nearLantern: boolean
}

export type ScheduledEncounterMarkerKind =
  | 'scroll_stele'
  | 'lantern_npc'
  | 'herb_cache'
  | 'ore_vein'
  | 'poison_gourd'
  | 'tangmen_three_boxes'
  | 'night_guqin_table'
  | 'prisoner_shackles_mat'
  | 'ambush_campfire'
  | 'blueprint_crate'
  | 'tangmen_forge_bench'
  | 'waterfront_go_board'
  | 'moonlit_flute_lantern'
  | 'lac_thu_stele'
  | 'crane_jade_seal'
  | 'jade_statue_cushion'
  | 'tieu_dao_stele'
  | 'cracked_qi_stone'
  | 'bac_minh_pedestal'
  | 'beggar_iron_token'
  | 'laba_porridge_bowl'
  | 'thai_huyen_wall_anchor'

export interface ScheduledEncounterSpotDef {
  readonly encounterId: string
  readonly tier: 'common' | 'legendary'
  readonly zoneId: string
  readonly position: WorldPoint
  readonly validShichenIds: readonly ShichenId[]
  readonly validWeathers?: readonly string[]
  readonly markerKind: ScheduledEncounterMarkerKind
  readonly npcPackId?: string
  readonly nameKey: string
  readonly interactRadiusPx: number
}

export interface ActiveWorldEncounterSpot extends ScheduledEncounterSpotDef {
  readonly source: 'scheduled' | 'active_random' | 'server_wide'
}

const OVERRIDE_PROGRESS_01: Readonly<Record<Exclude<ScheduleTimeOverride, 'auto'>, number>> = {
  dawn: 0.06,
  noon: 0.28,
  dusk: 0.52,
  night: 0.78,
}

export const SECT_NIGHT_WATCH_ANCHORS: Readonly<Record<string, readonly SectNightGuardAnchor[]>> = {
  sect_tung_son_thieu_lam: [
    { discipleId: 'tl_disciple_w2', guardWx: -4.6, guardWz: 16.0, facingYawRad: 0 },
    { discipleId: 'tl_disciple_e1', guardWx: 0.6, guardWz: 16.0, facingYawRad: 0 },
  ],
  sect_vo_dang: [
    { discipleId: 'vd_disciple_nl', guardWx: -4.8, guardWz: 12.2, facingYawRad: 0 },
    { discipleId: 'vd_disciple_nr', guardWx: 4.8, guardWz: 12.2, facingYawRad: 0 },
  ],
}

const DIURNAL_WILDLIFE_KINDS = new Set<string>([
  'butterfly',
  'bird',
  'chicken',
  'rooster',
  'crane',
  'deer',
  'cat',
  'squirrel',
])

const NOCTURNAL_WILDLIFE_KINDS = new Set<string>(['bat', 'fireflies'])

const NIGHT_SHICHEN_IDS: readonly ShichenId[] = ['tuat', 'hoi', 'ty', 'suu', 'dan']
const DAY_SHICHEN_IDS: readonly ShichenId[] = ['mao', 'thin', 'ty_snake', 'ngo', 'mui', 'than']
const ALL_SHICHEN_IDS: readonly ShichenId[] = [
  'ty',
  'suu',
  'dan',
  'mao',
  'thin',
  'ty_snake',
  'ngo',
  'mui',
  'than',
  'dau',
  'tuat',
  'hoi',
]

export const SCHEDULED_3D_ENCOUNTER_SPOTS: readonly ScheduledEncounterSpotDef[] = [
  {
    encounterId: 'RQ-COM-01',
    tier: 'common',
    zoneId: 'town_gia_hung',
    position: { x: 2040, y: 1120 },
    validShichenIds: ['dau', ...NIGHT_SHICHEN_IDS],
    markerKind: 'lantern_npc',
    npcPackId: 'npc_nghe_hoa_tuu_quan_ec001',
    nameKey: 'quests.RQ-COM-01.name',
    interactRadiusPx: 140,
  },
  {
    encounterId: 'RQ-COM-02',
    tier: 'common',
    zoneId: 'road_so_cap_giang_nam',
    position: { x: 1495, y: 926 },
    validShichenIds: DAY_SHICHEN_IDS,
    markerKind: 'scroll_stele',
    npcPackId: 'npc_nghe_kim_tho_ren_bc002',
    nameKey: 'quests.RQ-COM-02.name',
    interactRadiusPx: 140,
  },
  {
    encounterId: 'RQ-COM-03',
    tier: 'common',
    zoneId: 'foot_thieu_lam',
    position: { x: 1710, y: 1360 },
    validShichenIds: ALL_SHICHEN_IDS,
    validWeathers: ['rain', 'mist'],
    markerKind: 'ore_vein',
    nameKey: 'quests.RQ-COM-03.name',
    interactRadiusPx: 140,
  },
  {
    encounterId: 'RQ-COM-04',
    tier: 'common',
    zoneId: 'sect_tung_son_thieu_lam',
    position: { x: 2430, y: 2110 },
    validShichenIds: ['mao', 'thin', 'ty_snake', 'ngo', 'mui'],
    markerKind: 'lantern_npc',
    npcPackId: 'npc_thieu_lam_su_gia_bb027',
    nameKey: 'quests.RQ-COM-04.name',
    interactRadiusPx: 140,
  },
  {
    encounterId: 'RQ-COM-05',
    tier: 'common',
    zoneId: 'zone_starter_courtyard',
    position: { x: 2861, y: 902 },
    validShichenIds: DAY_SHICHEN_IDS,
    markerKind: 'herb_cache',
    nameKey: 'quests.RQ-COM-05.name',
    interactRadiusPx: 140,
  },
] as const

export const SCHEDULED_ENCOUNTER_BY_ID: ReadonlyMap<string, ScheduledEncounterSpotDef> = new Map(
  SCHEDULED_3D_ENCOUNTER_SPOTS.map((spot) => [spot.encounterId, spot]),
)

export function resolveEffectiveScheduleState(input: {
  readonly worldTimeOfDay01?: number
  readonly worldDayCount?: number
  readonly timeOfDayOverride?: ScheduleTimeOverride
  readonly activeWeather?: string
}): EffectiveScheduleState {
  const overrideMode = input.timeOfDayOverride ?? 'auto'
  const effectiveTime01 =
    overrideMode === 'auto' ? input.worldTimeOfDay01 : OVERRIDE_PROGRESS_01[overrideMode]
  const summary = resolveWorldClockSummary(effectiveTime01, input.worldDayCount)
  const isDuskDeparture = summary.isDuskTransition || overrideMode === 'dusk'
  const isDaySchedule = summary.isDaytime && !isDuskDeparture
  const isNightSchedule = !isDaySchedule && !isDuskDeparture
  return {
    summary,
    isDaySchedule,
    isDuskDeparture,
    isNightSchedule,
    activeWeather: input.activeWeather ?? 'clear',
    overrideMode,
  }
}

export function evaluateTownVendorSchedule(
  state: EffectiveScheduleState,
  duskDepartProgress01 = 0,
  preferredDayClip: 'idle' | 'talk' = 'idle',
): TownVendorScheduleDecision {
  if (state.isDaySchedule) {
    return {
      visible: true,
      mode: 'stall',
      clip: preferredDayClip,
      duskWalkProgress01: 0,
    }
  }
  if (state.isDuskDeparture) {
    const progress = Number.isFinite(duskDepartProgress01)
      ? Math.max(0, Math.min(1, duskDepartProgress01))
      : 0
    if (progress >= 0.999) {
      return {
        visible: false,
        mode: 'retired',
        clip: 'idle',
        duskWalkProgress01: 1,
      }
    }
    return {
      visible: true,
      mode: 'dusk_depart',
      clip: 'walk',
      duskWalkProgress01: progress,
    }
  }
  return {
    visible: false,
    mode: 'retired',
    clip: 'idle',
    duskWalkProgress01: 1,
  }
}

export function evaluateSectDiscipleSchedule(
  zoneId: string,
  discipleId: string,
  state: EffectiveScheduleState,
): SectDiscipleScheduleDecision {
  if (state.isDaySchedule) {
    return {
      visible: true,
      mode: 'drill',
      clip: 'drill_martial',
      guardAnchor: null,
    }
  }
  const guards = SECT_NIGHT_WATCH_ANCHORS[zoneId]
  const guardAnchor = guards?.find((g) => g.discipleId === discipleId) ?? null
  if (guardAnchor) {
    return {
      visible: true,
      mode: 'night_watch',
      clip: 'idle',
      guardAnchor,
    }
  }
  return {
    visible: false,
    mode: 'retired',
    clip: 'idle',
    guardAnchor: null,
  }
}

export function evaluateFunctionalNpcSchedule(
  role: string,
  state: EffectiveScheduleState,
  customNightOffset?: WorldPoint,
): FunctionalNpcScheduleDecision {
  if (state.isDaySchedule) {
    return {
      visible: true,
      mode: 'day_duty',
      nightOffsetPx: { x: 0, y: 0 },
      nearLantern: false,
    }
  }
  if (customNightOffset) {
    return {
      visible: true,
      mode: 'night_duty',
      nightOffsetPx: customNightOffset,
      nearLantern: true,
    }
  }
  // Subtle <=28px shift keeps functional NPCs well inside 110px+ interactRadiusPx while moving near eaves/lanterns.
  const isShopOrCrafter = role === 'merchant' || role === 'profession_master'
  const roleOffsetY = isShopOrCrafter ? 8 : -12
  const roleOffsetX = isShopOrCrafter ? 16 : role === 'beggar_intel' ? 14 : 0
  return {
    visible: true,
    mode: 'night_duty',
    nightOffsetPx: { x: roleOffsetX, y: roleOffsetY },
    nearLantern: true,
  }
}

export function evaluateWildlifeKindSchedule(
  kind: string,
  state: EffectiveScheduleState,
): boolean {
  const normalizedKind = kind.replace(/_\d+$/, '')
  if (DIURNAL_WILDLIFE_KINDS.has(kind) || DIURNAL_WILDLIFE_KINDS.has(normalizedKind)) {
    return state.summary.isDaytime && !state.isNightSchedule
  }
  if (NOCTURNAL_WILDLIFE_KINDS.has(kind) || NOCTURNAL_WILDLIFE_KINDS.has(normalizedKind)) {
    return !state.summary.isDaytime || state.isNightSchedule || state.isDuskDeparture
  }
  return true
}

export function isScheduledEncounterSpotMatch(
  spot: ScheduledEncounterSpotDef,
  zoneId: string,
  state: EffectiveScheduleState,
): boolean {
  if (spot.zoneId !== zoneId) return false
  if (!spot.validShichenIds.includes(state.summary.shichenId)) return false
  if (spot.validWeathers && spot.validWeathers.length > 0) {
    return spot.validWeathers.includes(state.activeWeather)
  }
  return true
}

export const SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE: Readonly<Record<string, WorldPoint>> = {
  zone_starter_courtyard: { x: 2242, y: 1358 },
  town_gia_hung: { x: 2295, y: 1254 },
  road_so_cap_giang_nam: { x: 1633, y: 1123 },
  sect_tung_son_thieu_lam: { x: 2576, y: 2248 },
  sect_vo_dang: { x: 2657, y: 2310 },
  town_lac_duong: { x: 2469, y: 1233 },
  road_hiem_dia_tay_nam: { x: 1098, y: 1473 },
  town_hac_thuy: { x: 429, y: 1527 },
}

export function resolveScheduledEncounterWorldPoint(
  encounterId: string,
  fallbackZoneId?: string,
  zoneSafeSpawn?: WorldPoint,
): { readonly zoneId: string; readonly position: WorldPoint } | null {
  const spot = SCHEDULED_ENCOUNTER_BY_ID.get(encounterId)
  if (spot && (!fallbackZoneId || spot.zoneId === fallbackZoneId)) {
    return { zoneId: spot.zoneId, position: { x: spot.position.x, y: spot.position.y } }
  }
  if (fallbackZoneId) {
    const verifiedFallback = SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE[fallbackZoneId]
    if (verifiedFallback) {
      return {
        zoneId: fallbackZoneId,
        position: { x: verifiedFallback.x, y: verifiedFallback.y },
      }
    }
    if (zoneSafeSpawn) {
      return {
        zoneId: fallbackZoneId,
        position: { x: zoneSafeSpawn.x, y: zoneSafeSpawn.y },
      }
    }
  }
  return null
}

function buildTransientWorldEncounterSpot(input: {
  readonly encounterId: string
  readonly zoneId: string
  readonly source: 'active_random' | 'server_wide'
  readonly zoneSafeSpawn?: WorldPoint
  readonly allowWrongZoneFallback: boolean
}): ActiveWorldEncounterSpot | null {
  const scheduled = SCHEDULED_ENCOUNTER_BY_ID.get(input.encounterId)
  if (scheduled) {
    if (scheduled.zoneId === input.zoneId) {
      return { ...scheduled, source: input.source }
    }
    if (!input.allowWrongZoneFallback) return null
    const resolved = resolveScheduledEncounterWorldPoint(input.encounterId, input.zoneId, input.zoneSafeSpawn)
    if (!resolved) return null
    return { ...scheduled, zoneId: input.zoneId, position: resolved.position, source: input.source }
  }
  const questDef = WUXIA_QUESTS_BY_ID.get(input.encounterId)
  if (!questDef || (questDef.tier !== 'random_legendary' && questDef.tier !== 'random_common')) {
    return null
  }
  const resolved = resolveScheduledEncounterWorldPoint(input.encounterId, input.zoneId, input.zoneSafeSpawn)
  const position = resolved?.position ?? SERVER_WIDE_FALLBACK_WORLD_POINTS_BY_ZONE[input.zoneId] ?? input.zoneSafeSpawn
  if (!position) return null
  return {
    encounterId: input.encounterId,
    tier: questDef.tier === 'random_legendary' ? 'legendary' : 'common',
    zoneId: input.zoneId,
    position: { x: position.x, y: position.y },
    validShichenIds: ALL_SHICHEN_IDS,
    markerKind: 'scroll_stele',
    nameKey: questDef.nameKey,
    interactRadiusPx: 140,
    source: input.source,
  }
}

function collectScheduledSpotsForZone(
  zoneId: string,
  scheduleState: EffectiveScheduleState,
  receipts: Readonly<Record<string, { readonly claimedAtMs: number }>>,
  commonCapped: boolean,
  results: ActiveWorldEncounterSpot[],
  seenIds: Set<string>,
): void {
  for (const spot of SCHEDULED_3D_ENCOUNTER_SPOTS) {
    if (spot.tier === 'legendary' && hasQuestReceipt(receipts, spot.encounterId)) continue
    if (spot.tier === 'common' && commonCapped) continue
    if (!isScheduledEncounterSpotMatch(spot, zoneId, scheduleState)) continue
    seenIds.add(spot.encounterId)
    results.push({ ...spot, source: 'scheduled' })
  }
}

function tryAppendActiveRandomSpot(
  zoneId: string,
  randomState: WuxiaContentSlice['randomEncounters'] | undefined,
  receipts: Readonly<Record<string, { readonly claimedAtMs: number }>>,
  commonCapped: boolean,
  nowMs: number | undefined,
  zoneSafeSpawn: WorldPoint | undefined,
  results: ActiveWorldEncounterSpot[],
  seenIds: Set<string>,
): void {
  const activeRandom = randomState?.activeEncounter
  if (!activeRandom || seenIds.has(activeRandom.encounterId)) return
  if (nowMs !== undefined && nowMs >= activeRandom.expiresAtMs) return
  if (activeRandom.zoneId && activeRandom.zoneId !== zoneId) return
  if (activeRandom.tier === 'random_common' && commonCapped) return
  if (activeRandom.tier === 'random_legendary' && hasQuestReceipt(receipts, activeRandom.encounterId)) return
  const transient = buildTransientWorldEncounterSpot({
    encounterId: activeRandom.encounterId,
    zoneId,
    source: 'active_random',
    zoneSafeSpawn,
    allowWrongZoneFallback: activeRandom.zoneId === zoneId,
  })
  if (!transient) return
  seenIds.add(activeRandom.encounterId)
  results.push(transient)
}

function tryAppendServerWideSpot(input: {
  readonly zoneId: string
  readonly randomState: WuxiaContentSlice['randomEncounters'] | undefined
  readonly receipts: Readonly<Record<string, { readonly claimedAtMs: number }>>
  readonly serverWideTargetZoneId?: string | null
  readonly serverWideEncounterId?: string | null
  readonly serverWidePhase?: 'idle' | 'rumor' | 'active' | null
  readonly serverWideWindowId?: string | null
  readonly serverWideClaimedByPlayer?: boolean
  readonly zoneSafeSpawn?: WorldPoint
}, results: ActiveWorldEncounterSpot[], seenIds: Set<string>): void {
  const swClaimed =
    Boolean(input.serverWideClaimedByPlayer) ||
    Boolean(input.serverWideWindowId && input.randomState?.claimedServerWindowIds.includes(input.serverWideWindowId))
  if (input.serverWidePhase !== 'active' || swClaimed || !input.serverWideEncounterId) return
  if (input.serverWideTargetZoneId !== input.zoneId || seenIds.has(input.serverWideEncounterId)) return
  const questTier = WUXIA_QUESTS_BY_ID.get(input.serverWideEncounterId)?.tier
  if (questTier === 'random_legendary' && hasQuestReceipt(input.receipts, input.serverWideEncounterId)) return
  const swSpot = buildTransientWorldEncounterSpot({
    encounterId: input.serverWideEncounterId,
    zoneId: input.zoneId,
    source: 'server_wide',
    zoneSafeSpawn: input.zoneSafeSpawn,
    allowWrongZoneFallback: true,
  })
  if (swSpot) results.push(swSpot)
}

export function evaluateActiveWorldEncounterSpots(input: {
  readonly zoneId: string
  readonly scheduleState: EffectiveScheduleState
  readonly wuxiaSlice?: Pick<WuxiaContentSlice, 'questReceipts' | 'randomEncounters'> | null
  readonly serverWideTargetZoneId?: string | null
  readonly serverWideEncounterId?: string | null
  readonly serverWidePhase?: 'idle' | 'rumor' | 'active' | null
  readonly serverWideWindowId?: string | null
  readonly serverWideClaimedByPlayer?: boolean
  readonly nowMs?: number
  readonly zoneSafeSpawn?: WorldPoint
}): readonly ActiveWorldEncounterSpot[] {
  const results: ActiveWorldEncounterSpot[] = []
  const seenIds = new Set<string>()
  const receipts = input.wuxiaSlice?.questReceipts ?? {}
  const randomState = input.wuxiaSlice?.randomEncounters
  const commonCapped = (randomState?.commonClaimedToday ?? 0) >= RANDOM_COMMON_DAILY_CAP

  collectScheduledSpotsForZone(input.zoneId, input.scheduleState, receipts, commonCapped, results, seenIds)
  tryAppendActiveRandomSpot(input.zoneId, randomState, receipts, commonCapped, input.nowMs, input.zoneSafeSpawn, results, seenIds)
  tryAppendServerWideSpot(
    {
      zoneId: input.zoneId,
      randomState,
      receipts,
      serverWideTargetZoneId: input.serverWideTargetZoneId,
      serverWideEncounterId: input.serverWideEncounterId,
      serverWidePhase: input.serverWidePhase,
      serverWideWindowId: input.serverWideWindowId,
      serverWideClaimedByPlayer: input.serverWideClaimedByPlayer,
      zoneSafeSpawn: input.zoneSafeSpawn,
    },
    results,
    seenIds,
  )
  return results
}
