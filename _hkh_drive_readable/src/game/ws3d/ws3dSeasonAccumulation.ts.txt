// Persistent 4-season ground cover accumulation controller: leaf pile ramp, winter snow ease-out & asymmetric wet thaw, and grass phenology.

import type { Ws3dActiveSeason, Ws3dSeasonMode } from './ws3dLivingWorldTypes'

export const MANUAL_SEASON_ACCUM_SEC = 40.0
export const AUTO_SEASON_ACCUM_SEC = 165.0
export const SNOW_MELT_DURATION_SEC = 17.0
export const MELT_DRY_DURATION_SEC = 8.0
const LEAF_DECAY_DURATION_SEC = 12.0
const AUTO_BOOT_SEED_TOD_FRACTION = 0.12
const SNOW_MAX_EASED_UNIFORM = 0.88
const SNOW_EASE_EXPONENT = 0.65
const MAX_MELT_WETNESS = 0.85

export interface Ws3dSeasonAccumulationOverrides {
  readonly enabled?: boolean
  readonly snowOverride?: number | null
  readonly leafAccumOverride?: number | null
  readonly meltOverride?: number | null
  readonly meltWetnessOverride?: number | null
}

export interface Ws3dSeasonAccumulationState {
  readonly activeSeason: Ws3dActiveSeason
  readonly seasonMode: Ws3dSeasonMode
  readonly autumnLeafAccum01: number
  readonly snowAccum01: number
  readonly seasonSnow01: number
  readonly snowMelt01: number
  readonly meltWetness01: number
  readonly grassWither01: number
  readonly grassPresence01: number
  readonly leafPresence01: number
  readonly snowOverride: number | null
  readonly leafAccumOverride: number | null
  readonly meltOverride: number | null
  readonly meltWetnessOverride: number | null
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0)

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function mapSnowAccumCurve(snowAccum01: number, snowMelt01: number): number {
  const s = clamp01(snowAccum01)
  if (s <= 0) return 0
  const riseVal = Math.pow(s, SNOW_EASE_EXPONENT) * SNOW_MAX_EASED_UNIFORM
  const thawVal = (s * s * (3 - 2 * s) * 0.45 + s * 0.55) * SNOW_MAX_EASED_UNIFORM
  const m = clamp01(snowMelt01)
  return riseVal + (thawVal - riseVal) * m
}

export class Ws3dSeasonAccumulationController {
  private seasonMode: Ws3dSeasonMode
  private activeSeason: Ws3dActiveSeason
  private autumnLeafAccum01 = 0
  private snowAccum01 = 0
  private snowMelt01 = 0
  private meltWetness01 = 0
  private grassWither01 = 0
  private snowOverride: number | null = null
  private leafAccumOverride: number | null = null
  private meltOverride: number | null = null
  private meltWetnessOverride: number | null = null

  constructor(initialMode: Ws3dSeasonMode = 'summer', initialSeason: Ws3dActiveSeason = 'summer') {
    this.seasonMode = initialMode
    this.activeSeason = initialSeason
  }

  public setSeasonMode(mode: Ws3dSeasonMode, activeSeason: Ws3dActiveSeason): void {
    const prevActive = this.activeSeason
    this.seasonMode = mode
    this.activeSeason = activeSeason
    if (mode !== 'auto' && prevActive !== activeSeason) {
      if (activeSeason === 'autumn') this.autumnLeafAccum01 = 0
      if (activeSeason === 'winter') {
        this.snowAccum01 = 0
        this.snowMelt01 = 0
        this.meltWetness01 = 0
      }
    }
  }

  public seedFromAutoTimeOfDay(activeSeason: Ws3dActiveSeason, worldTimeOfDay01: number): void {
    this.activeSeason = activeSeason
    this.snowMelt01 = 0
    this.meltWetness01 = 0
    const seed = clamp01((Number.isFinite(worldTimeOfDay01) ? worldTimeOfDay01 : 0) / AUTO_BOOT_SEED_TOD_FRACTION)
    if (activeSeason === 'autumn') {
      this.autumnLeafAccum01 = seed
      this.grassWither01 = seed
      this.snowAccum01 = 0
      return
    }
    if (activeSeason === 'winter') {
      this.snowAccum01 = seed
      this.grassWither01 = 1
      this.autumnLeafAccum01 = 0
      return
    }
    this.autumnLeafAccum01 = 0
    this.snowAccum01 = 0
    this.grassWither01 = 0
  }

  public setOverrides(overrides: Ws3dSeasonAccumulationOverrides | null | undefined): void {
    if (!overrides || overrides.enabled === false) {
      this.snowOverride = null
      this.leafAccumOverride = null
      this.meltOverride = null
      this.meltWetnessOverride = null
      return
    }
    const readOpt = (val: number | null | undefined): number | null =>
      val !== null && val !== undefined && Number.isFinite(val) ? clamp01(val) : null
    this.snowOverride = readOpt(overrides.snowOverride)
    this.leafAccumOverride = readOpt(overrides.leafAccumOverride)
    this.meltOverride = readOpt(overrides.meltOverride)
    this.meltWetnessOverride = readOpt(overrides.meltWetnessOverride)
  }

  public step(
    dtSec: number,
    activeSeason: Ws3dActiveSeason,
    effectiveWeather: string,
    seasonMode?: Ws3dSeasonMode,
  ): Ws3dSeasonAccumulationState {
    if (seasonMode !== undefined && seasonMode !== this.seasonMode) {
      this.setSeasonMode(seasonMode, activeSeason)
    } else if (activeSeason !== this.activeSeason) {
      if (this.seasonMode !== 'auto') {
        if (activeSeason === 'autumn') this.autumnLeafAccum01 = 0
        if (activeSeason === 'winter') {
          this.snowAccum01 = 0
          this.snowMelt01 = 0
          this.meltWetness01 = 0
        }
      }
      this.activeSeason = activeSeason
    }

    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0
    if (dt <= 0) return this.getState()

    const rampRate = this.seasonMode === 'auto' ? 1 / AUTO_SEASON_ACCUM_SEC : 1 / MANUAL_SEASON_ACCUM_SEC
    if (activeSeason === 'winter' || effectiveWeather === 'snow') {
      this.snowAccum01 = clamp01(this.snowAccum01 + dt * rampRate)
      this.snowMelt01 = Math.max(0, this.snowMelt01 - dt * 1.2)
      this.meltWetness01 = Math.max(0, this.meltWetness01 - dt * 0.8)
    } else if (this.snowAccum01 > 0.0001) {
      this.snowAccum01 = Math.max(0, this.snowAccum01 - dt * (1 / SNOW_MELT_DURATION_SEC))
      this.snowMelt01 = Math.min(1, this.snowMelt01 + dt * 0.9)
      this.meltWetness01 = Math.min(MAX_MELT_WETNESS, this.meltWetness01 + dt * 0.45)
    } else {
      this.snowAccum01 = 0
      this.snowMelt01 = Math.max(0, this.snowMelt01 - dt * (1 / 2.5))
      this.meltWetness01 = Math.max(0, this.meltWetness01 - dt * (MAX_MELT_WETNESS / MELT_DRY_DURATION_SEC))
    }

    const naturalSnow01 = mapSnowAccumCurve(this.snowAccum01, this.snowMelt01)
    if (activeSeason === 'autumn') {
      this.autumnLeafAccum01 = clamp01(this.autumnLeafAccum01 + dt * rampRate)
      this.grassWither01 = clamp01(this.grassWither01 + dt * rampRate)
    } else if (activeSeason === 'winter') {
      if (naturalSnow01 >= 0.65) {
        this.autumnLeafAccum01 = Math.max(0, this.autumnLeafAccum01 - dt * (1 / LEAF_DECAY_DURATION_SEC))
      }
      this.grassWither01 = clamp01(this.grassWither01 + dt * Math.max(rampRate, 1 / 8))
    } else {
      this.autumnLeafAccum01 = Math.max(0, this.autumnLeafAccum01 - dt * (1 / LEAF_DECAY_DURATION_SEC))
      this.grassWither01 = Math.max(0, this.grassWither01 - dt * (1 / LEAF_DECAY_DURATION_SEC))
    }

    return this.getState()
  }

  public getState(): Ws3dSeasonAccumulationState {
    const resolvedMelt = this.meltOverride !== null ? this.meltOverride : this.snowMelt01
    const resolvedMeltWet = this.meltWetnessOverride !== null ? this.meltWetnessOverride : this.meltWetness01
    const seasonSnow01 = this.snowOverride !== null ? this.snowOverride : mapSnowAccumCurve(this.snowAccum01, resolvedMelt)
    const leafBurial = smoothstep01(0.2, 0.65, seasonSnow01)
    const leafPresence01 =
      this.leafAccumOverride !== null ? this.leafAccumOverride : clamp01(this.autumnLeafAccum01 * (1 - leafBurial))
    const autumnGrassPresence = 1.0 - 0.7 * this.grassWither01
    const snowGrassFade = 1.0 - smoothstep01(0.35, 0.72, seasonSnow01)
    const grassPresence01 = clamp01(autumnGrassPresence * snowGrassFade)
    return {
      activeSeason: this.activeSeason,
      seasonMode: this.seasonMode,
      autumnLeafAccum01: this.autumnLeafAccum01,
      snowAccum01: this.snowAccum01,
      seasonSnow01,
      snowMelt01: resolvedMelt,
      meltWetness01: resolvedMeltWet,
      grassWither01: this.grassWither01,
      grassPresence01,
      leafPresence01,
      snowOverride: this.snowOverride,
      leafAccumOverride: this.leafAccumOverride,
      meltOverride: this.meltOverride,
      meltWetnessOverride: this.meltWetnessOverride,
    }
  }
}
