// Shared audio mute and SFX gain resolver for Homestead and Six Arts minigames.
// Synchronizes in-world HUD mute state (worldHudStore.audioMuted) with persisted authSettingsStore preferences.

import { getActivePinia, type Pinia } from 'pinia'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useWorldHudStore } from '@/stores/worldHudStore'

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'

function clampHomesteadAudio01(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fallback
}

export function isHomesteadWorldAudioMuted(piniaOverride?: Pinia | null): boolean {
  try {
    const pinia = piniaOverride ?? getActivePinia()
    if (pinia) {
      const hud = useWorldHudStore(pinia)
      if (hud.audioMuted) return true
    }
  } catch {
    // Ignore store lookup failures in standalone component tests without worldHudStore.
  }
  return false
}

export function resolveHomesteadSfxVolume(piniaOverride?: Pinia | null): number {
  if (isHomesteadWorldAudioMuted(piniaOverride)) return 0
  try {
    const pinia = piniaOverride ?? getActivePinia()
    if (pinia) {
      const store = useAuthSettingsStore(pinia)
      return store.enabled
        ? clampHomesteadAudio01(store.masterVolume, 0.8) * clampHomesteadAudio01(store.sfxVolume, 0.75)
        : 0
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (raw) {
      const parsed = JSON.parse(raw) as { enabled?: boolean; masterVolume?: number; sfxVolume?: number }
      return parsed.enabled === false
        ? 0
        : clampHomesteadAudio01(parsed.masterVolume, 0.8) * clampHomesteadAudio01(parsed.sfxVolume, 0.75)
    }
  } catch {
    // Fall back to default volume when localStorage is unavailable or malformed.
  }
  return 0.6
}
