// Shared living-world contracts: 4-season modes, quality tiers, and live visual tuner overrides.

import { WORLD_DAY_DURATION_SEC } from '@/core/world/WorldClock'

export type Ws3dSeasonMode = 'auto' | 'spring' | 'summer' | 'autumn' | 'winter'

export type Ws3dActiveSeason = 'spring' | 'summer' | 'autumn' | 'winter'

export type Ws3dSeasonFoliageKind =
  | 'evergreen'
  | 'deciduous_crimson'
  | 'deciduous_gold'
  | 'blossom'
  | 'grass'
  | 'grass_tuft'

export type Ws3dQualityProfile = 'low' | 'medium' | 'high' | 'ultra'

export type Ws3dBossPreviewPresetId =
  | 'melee_cleave'
  | 'cone_aoe'
  | 'thrust_line'
  | 'projectile_volley'
  | 'circle_aoe'
  | 'poison_ground_zone'
  | 'expanding_ring'
  | 'phase2_baokhi'
  | 'boss_volleys'
  | 'mob_bolts'
  | 'defeat_dissolve'

export interface Ws3dLiveTunerOverrides {
  readonly enabled: boolean
  readonly windStrength: number
  readonly snowOverride: number | null
  readonly leafAccumOverride?: number | null
  readonly meltOverride?: number | null
  readonly meltWetnessOverride?: number | null
  readonly wetnessOverride: number | null
  readonly bloomStrength: number
  readonly fogOpacityScale: number
  readonly ignDitherEnabled: boolean
  readonly heartAuraPreviewScrollId?: string | null
  readonly heartAuraPreviewReactive01?: number
  readonly heartAuraPreviewPulseSeq?: number
  readonly heartAuraPixelSnap?: boolean
  readonly skillPreviewSkillId?: string | null
  readonly skillPreviewMode?: 'auto' | 'skill_only' | 'impact_only' | 'climax' | 'kite'
  readonly skillPreviewTriggerSeq?: number
  readonly skillPreviewResetOriginSeq?: number
  readonly bossPreviewPresetId?: Ws3dBossPreviewPresetId | null
  readonly bossPreviewTriggerSeq?: number
}

export interface Ws3dQualitySpec {
  readonly dprCap: number
  readonly shadowsEnabled: boolean
  readonly shadowMapSize: 512 | 1024 | 2048 | 3072 | 4096
  readonly postProcessEnabled: boolean
  readonly bloomEnabled: boolean
  readonly dofEnabled: boolean
  readonly ignDitherEnabled: boolean
  readonly waterReflectionEnabled: boolean
  readonly grassDensityScale: number
  readonly maxPointLights: number
}

export const WS3D_QUALITY_SPECS: Readonly<Record<Ws3dQualityProfile, Ws3dQualitySpec>> = {
  low: {
    dprCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    postProcessEnabled: false,
    bloomEnabled: false,
    dofEnabled: false,
    ignDitherEnabled: false,
    waterReflectionEnabled: false,
    grassDensityScale: 0.35,
    maxPointLights: 2,
  },
  medium: {
    dprCap: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    postProcessEnabled: false,
    bloomEnabled: false,
    dofEnabled: false,
    ignDitherEnabled: false,
    waterReflectionEnabled: false,
    grassDensityScale: 0.65,
    maxPointLights: 8,
  },
  high: {
    dprCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 3072,
    postProcessEnabled: true,
    bloomEnabled: true,
    dofEnabled: true,
    ignDitherEnabled: true,
    waterReflectionEnabled: true,
    grassDensityScale: 1.0,
    maxPointLights: 10,
  },
  ultra: {
    dprCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    postProcessEnabled: true,
    bloomEnabled: true,
    dofEnabled: true,
    ignDitherEnabled: true,
    waterReflectionEnabled: true,
    grassDensityScale: 1.0,
    maxPointLights: 12,
  },
}

export const DEFAULT_WS3D_LIVE_TUNER_OVERRIDES: Ws3dLiveTunerOverrides = {
  enabled: false,
  windStrength: 0.45,
  snowOverride: null,
  leafAccumOverride: null,
  meltOverride: null,
  meltWetnessOverride: null,
  wetnessOverride: null,
  bloomStrength: 0.5,
  fogOpacityScale: 1.0,
  ignDitherEnabled: true,
  heartAuraPreviewScrollId: null,
  heartAuraPreviewReactive01: 0,
  heartAuraPreviewPulseSeq: 0,
  heartAuraPixelSnap: false,
  skillPreviewSkillId: null,
  skillPreviewMode: 'auto',
  skillPreviewTriggerSeq: 0,
  bossPreviewPresetId: null,
  bossPreviewTriggerSeq: 0,
}

const SEASON_CYCLE: readonly Ws3dActiveSeason[] = ['spring', 'summer', 'autumn', 'winter']
export const AUTO_SEASON_DURATION_SEC = WORLD_DAY_DURATION_SEC

export function resolveActiveSeason(
  mode: Ws3dSeasonMode,
  elapsedSec = 0,
  worldDayCount?: number,
): Ws3dActiveSeason {
  if (mode !== 'auto') return mode
  if (typeof worldDayCount === 'number' && Number.isFinite(worldDayCount) && worldDayCount >= 1) {
    const dayIdx = (Math.floor(worldDayCount) - 1) % SEASON_CYCLE.length
    return SEASON_CYCLE[dayIdx] ?? 'summer'
  }
  const safeElapsed = Number.isFinite(elapsedSec) ? Math.max(0, elapsedSec) : 0
  const idx = Math.floor(safeElapsed / AUTO_SEASON_DURATION_SEC) % SEASON_CYCLE.length
  return SEASON_CYCLE[idx] ?? 'summer'
}

export function resolveSeasonWeatherDefault(season: Ws3dActiveSeason, biomeDefault: string): string {
  if (season === 'spring') return 'cherry-blossoms'
  if (season === 'autumn') return 'falling-leaves'
  if (season === 'winter') return 'snow'
  return biomeDefault || 'clear'
}

export function resolveSeasonWeights(season: Ws3dActiveSeason): readonly [number, number, number, number] {
  if (season === 'spring') return [1, 0, 0, 0]
  if (season === 'autumn') return [0, 0, 1, 0]
  if (season === 'winter') return [0, 0, 0, 1]
  return [0, 1, 0, 0]
}

const INDOOR_OR_DUNGEON_ZONE_RE =
  /(?:^|_)(?:dungeon|cave|crypt|tomb|indoor|underground|chamber|hall_interior|tang_kinh_cac|huyet_tri|co_lo_ren|loi_dai|sect_exit_trial|dong_phu)(?:$|_)/i

export function isIndoorOrDungeonZoneId(zoneId: string | null | undefined): boolean {
  return Boolean(zoneId && INDOOR_OR_DUNGEON_ZONE_RE.test(zoneId))
}

export function resolveSeasonFoliageKindIndex(kind?: Ws3dSeasonFoliageKind | null): number {
  if (kind === 'deciduous_crimson') return 1.0
  if (kind === 'deciduous_gold') return 2.0
  if (kind === 'blossom') return 3.0
  if (kind === 'grass' || kind === 'grass_tuft') return 4.0
  return 0.0
}
