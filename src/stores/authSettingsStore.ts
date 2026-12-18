// Shared audio, visual, and control scheme preferences store for Auth Scene and in-game settings.

import { defineStore } from 'pinia'
import type { ControlSchemeId } from '@/core/contracts/combat'
import type { Ws3dQualityProfile, Ws3dSeasonMode } from '@/game/ws3d/ws3dLivingWorldTypes'
import type { TimeOfDayMode, WeatherOverrideMode } from '@/game/ws3d/ws3dSchema'

export type { ControlSchemeId }

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const VALID_QUALITY_PROFILES = new Set<Ws3dQualityProfile>(['low', 'medium', 'high', 'ultra'])
const VALID_SEASON_MODES = new Set<Ws3dSeasonMode>(['auto', 'spring', 'summer', 'autumn', 'winter'])
const VALID_TIME_OF_DAY_MODES = new Set<TimeOfDayMode>(['auto', 'dawn', 'noon', 'dusk', 'night'])
const VALID_WEATHER_MODES = new Set<WeatherOverrideMode>([
  'biome',
  'clear',
  'rain',
  'cherry-blossoms',
  'falling-leaves',
  'snow',
  'spores',
  'mist',
])

export interface AuthAudioPrefsState {
  enabled: boolean
  masterVolume: number
  musicVolume: number
  ambientVolume: number
  sfxVolume: number
  uiVolume: number
  reducedMotion: boolean
  dofEnabled: boolean
  qualityProfile: Ws3dQualityProfile
  seasonMode: Ws3dSeasonMode
  timeOfDayMode: TimeOfDayMode
  weatherMode: WeatherOverrideMode
  controlScheme: ControlSchemeId
}

interface AuthSettingsRuntimeState extends AuthAudioPrefsState {
  bgmDucked: boolean
  bgmMuted: boolean
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.7
}

function readPersistedPrefs(): AuthAudioPrefsState {
  const fallback: AuthAudioPrefsState = {
    enabled: true,
    masterVolume: 0.8,
    musicVolume: 0.6,
    ambientVolume: 0.65,
    sfxVolume: 0.75,
    uiVolume: 0.75,
    reducedMotion: false,
    dofEnabled: true,
    qualityProfile: 'medium',
    seasonMode: 'summer',
    timeOfDayMode: 'auto',
    weatherMode: 'biome',
    controlScheme: 'mouse_keyboard',
  }
  const syncMotionAttr = (val: boolean): void => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.reducedMotion = val ? 'true' : 'false'
    }
  }
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (!raw) {
      syncMotionAttr(fallback.reducedMotion)
      return fallback
    }
    const parsed = JSON.parse(raw) as Partial<AuthAudioPrefsState>
    const resolved: AuthAudioPrefsState = {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : fallback.enabled,
      masterVolume: clamp01(parsed.masterVolume ?? fallback.masterVolume),
      musicVolume: clamp01(parsed.musicVolume ?? fallback.musicVolume),
      ambientVolume: clamp01(parsed.ambientVolume ?? fallback.ambientVolume),
      sfxVolume: clamp01(parsed.sfxVolume ?? fallback.sfxVolume),
      uiVolume: clamp01(parsed.uiVolume ?? fallback.uiVolume),
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : fallback.reducedMotion,
      dofEnabled: typeof parsed.dofEnabled === 'boolean' ? parsed.dofEnabled : fallback.dofEnabled,
      qualityProfile:
        parsed.qualityProfile && VALID_QUALITY_PROFILES.has(parsed.qualityProfile)
          ? parsed.qualityProfile
          : fallback.qualityProfile,
      seasonMode:
        parsed.seasonMode && VALID_SEASON_MODES.has(parsed.seasonMode) ? parsed.seasonMode : fallback.seasonMode,
      timeOfDayMode:
        parsed.timeOfDayMode && VALID_TIME_OF_DAY_MODES.has(parsed.timeOfDayMode)
          ? parsed.timeOfDayMode
          : fallback.timeOfDayMode,
      weatherMode:
        parsed.weatherMode && VALID_WEATHER_MODES.has(parsed.weatherMode) ? parsed.weatherMode : fallback.weatherMode,
      controlScheme: parsed.controlScheme === 'keyboard_only' ? 'keyboard_only' : 'mouse_keyboard',
    }
    syncMotionAttr(resolved.reducedMotion)
    return resolved
  } catch {
    syncMotionAttr(fallback.reducedMotion)
    return fallback
  }
}

function persistPrefs(state: AuthAudioPrefsState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(
        AUDIO_PREFS_STORAGE_KEY,
        JSON.stringify({
          enabled: state.enabled,
          masterVolume: state.masterVolume,
          musicVolume: state.musicVolume,
          ambientVolume: state.ambientVolume,
          sfxVolume: state.sfxVolume,
          uiVolume: state.uiVolume,
          reducedMotion: state.reducedMotion,
          dofEnabled: state.dofEnabled,
          qualityProfile: state.qualityProfile,
          seasonMode: state.seasonMode,
          timeOfDayMode: state.timeOfDayMode,
          weatherMode: state.weatherMode,
          controlScheme: state.controlScheme,
        }),
      )
    }
  } catch {
    // Ignore storage quota errors in restricted browser contexts.
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.reducedMotion = state.reducedMotion ? 'true' : 'false'
  }
}

export const useAuthSettingsStore = defineStore('authSettings', {
  state: (): AuthSettingsRuntimeState => ({
    ...readPersistedPrefs(),
    bgmDucked: false,
    bgmMuted: false,
  }),

  getters: {
    effectiveMusicVolume(state): number {
      return !state.enabled || state.bgmMuted || state.bgmDucked ? 0 : state.musicVolume
    },
  },

  actions: {
    setBgmDucked(ducked: boolean) {
      this.bgmDucked = Boolean(ducked)
    },
    toggleBgmMuted() {
      this.bgmMuted = !this.bgmMuted
    },
    setEnabled(next: boolean) {
      this.enabled = next
      persistPrefs(this.$state)
    },
    setMasterVolume(value: number) {
      this.masterVolume = clamp01(value)
      persistPrefs(this.$state)
    },
    setMusicVolume(value: number) {
      this.musicVolume = clamp01(value)
      persistPrefs(this.$state)
    },
    setAmbientVolume(value: number) {
      this.ambientVolume = clamp01(value)
      persistPrefs(this.$state)
    },
    setSfxVolume(value: number) {
      this.sfxVolume = clamp01(value)
      persistPrefs(this.$state)
    },
    setUiVolume(value: number) {
      this.uiVolume = clamp01(value)
      persistPrefs(this.$state)
    },
    setReducedMotion(next: boolean) {
      this.reducedMotion = next
      persistPrefs(this.$state)
    },
    setDofEnabled(next: boolean) {
      this.dofEnabled = next
      persistPrefs(this.$state)
    },
    setQualityProfile(next: Ws3dQualityProfile) {
      if (!VALID_QUALITY_PROFILES.has(next)) return
      this.qualityProfile = next
      persistPrefs(this.$state)
    },
    setSeasonMode(next: Ws3dSeasonMode) {
      if (!VALID_SEASON_MODES.has(next)) return
      this.seasonMode = next
      persistPrefs(this.$state)
    },
    setTimeOfDayMode(next: TimeOfDayMode) {
      if (!VALID_TIME_OF_DAY_MODES.has(next)) return
      this.timeOfDayMode = next
      persistPrefs(this.$state)
    },
    setWeatherMode(next: WeatherOverrideMode) {
      if (!VALID_WEATHER_MODES.has(next)) return
      this.weatherMode = next
      persistPrefs(this.$state)
    },
    setControlScheme(next: ControlSchemeId) {
      this.controlScheme = next
      persistPrefs(this.$state)
    },
  },
})
