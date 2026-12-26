// Composable syncing persisted visual/audio preferences and live WS3D tuner overrides with MountedPhaserHost.
import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import {
  DEFAULT_WS3D_LIVE_TUNER_OVERRIDES,
  type Ws3dLiveTunerOverrides,
} from '@/game/ws3d/ws3dLivingWorldTypes'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import type { Ws3dPeerButterflySyncEntry } from '@/game/ws3d/ws3dPeerSpiritButterflyVfx'
import type { useAuthSettingsStore } from '@/stores/authSettingsStore'
import type { useWorldHudStore } from '@/stores/worldHudStore'

export interface UseWorldVisualSettingsSyncOptions {
  readonly authSettings: ReturnType<typeof useAuthSettingsStore>
  readonly hudStore: ReturnType<typeof useWorldHudStore>
  readonly getPhaserHost: () => MountedPhaserHost | null
}

export interface WorldVisualSettingsSyncHandle {
  readonly liveTunerOpen: Ref<boolean>
  readonly liveTunerOverrides: Ref<Ws3dLiveTunerOverrides>
  readonly openLiveTuner: () => void
  readonly closeLiveTuner: () => void
  readonly toggleLiveTuner: () => void
  readonly updateLiveTunerOverrides: (patch: Partial<Ws3dLiveTunerOverrides>) => void
  readonly resetLiveTuner: () => void
  readonly syncAllToHost: () => void
}

function readInitialTunerQueryFlag(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('tuner') === '1'
  } catch {
    return false
  }
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable
}

function buildPeerSpiritButterflyEntries(hudStore: ReturnType<typeof useWorldHudStore>): Ws3dPeerButterflySyncEntry[] {
  const mode = hudStore.v3Contracts?.hudHeaderAndPools.worldMode ?? 'solo'
  const m7 = hudStore.m7Snapshot
  if (mode === 'solo' && !m7?.activeCoop) return []
  const byId = new Map<string, Ws3dPeerButterflySyncEntry>()
  for (const p of m7?.nearbyPeers ?? []) {
    if (p.zoneId !== hudStore.currentZoneId) continue
    byId.set(p.peerId, { peerId: p.peerId, phase: p.transitionPhase ?? 'active', dx: p.arrivalOffsetMeters?.dx ?? 1.85, dz: p.arrivalOffsetMeters?.dz ?? -1.15 })
  }
  const coop = m7?.activeCoop
  if (coop) {
    coop.memberIds.forEach((id, idx) => {
      byId.set(id, { peerId: id, phase: coop.memberTransitionPhases?.[id] ?? 'active', dx: idx % 2 === 1 ? 1.85 : -1.95, dz: idx % 2 === 1 ? -1.15 : -1.25 })
    })
  }
  return [...byId.values()]
}

export function useWorldVisualSettingsSync(
  options: UseWorldVisualSettingsSyncOptions,
): WorldVisualSettingsSyncHandle {
  const { authSettings, hudStore, getPhaserHost } = options
  const liveTunerOpen = ref(readInitialTunerQueryFlag())
  const liveTunerOverrides = ref<Ws3dLiveTunerOverrides>({ ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES })

  function syncAllToHost(): void {
    const host = getPhaserHost()
    if (!host) return
    host.applyAudioPreferences?.({
      enabled: authSettings.enabled,
      masterVolume: authSettings.masterVolume,
      musicVolume: authSettings.effectiveMusicVolume,
      ambientVolume: authSettings.ambientVolume,
      sfxVolume: authSettings.sfxVolume,
      uiVolume: authSettings.uiVolume,
    })
    host.setQualityProfile?.(authSettings.qualityProfile)
    host.setDofEnabled?.(authSettings.dofEnabled)
    host.setSeasonMode?.(authSettings.seasonMode)
    host.setEnvironmentMode?.({
      timeOfDay: authSettings.timeOfDayMode,
      weather: authSettings.weatherMode,
    })
    host.setControlScheme?.(authSettings.controlScheme)
    host.setWorldMode?.(hudStore.v3Contracts?.hudHeaderAndPools.worldMode ?? 'solo')
    host.syncPeerSpiritButterflies?.(buildPeerSpiritButterflyEntries(hudStore))
    host.setLiveTunerOverrides?.({ ...liveTunerOverrides.value })
  }

  function openLiveTuner(): void {
    if (!import.meta.env.DEV) return
    if (hudStore.settingsDrawerOpen) hudStore.setSettingsDrawerOpen(false)
    liveTunerOpen.value = true
  }

  function closeLiveTuner(): void {
    liveTunerOpen.value = false
  }

  function toggleLiveTuner(): void {
    if (!import.meta.env.DEV) return
    if (liveTunerOpen.value) closeLiveTuner()
    else openLiveTuner()
  }

  function updateLiveTunerOverrides(patch: Partial<Ws3dLiveTunerOverrides>): void {
    if (!import.meta.env.DEV) return
    const next: Ws3dLiveTunerOverrides = {
      ...liveTunerOverrides.value,
      ...patch,
      enabled: patch.enabled ?? true,
    }
    liveTunerOverrides.value = next
    getPhaserHost()?.setLiveTunerOverrides?.(next)
  }

  function resetLiveTuner(): void {
    if (!import.meta.env.DEV) return
    authSettings.setQualityProfile('high')
    authSettings.setSeasonMode('summer')
    authSettings.setTimeOfDayMode('auto')
    authSettings.setWeatherMode('biome')
    authSettings.setDofEnabled(true)
    const defaults: Ws3dLiveTunerOverrides = { ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES }
    liveTunerOverrides.value = defaults
    getPhaserHost()?.setLiveTunerOverrides?.(defaults)
  }

  watch(
    () => [
      authSettings.enabled,
      authSettings.masterVolume,
      authSettings.musicVolume,
      authSettings.bgmDucked,
      authSettings.bgmMuted,
      authSettings.ambientVolume,
      authSettings.sfxVolume,
      authSettings.uiVolume,
    ] as const,
    ([enabled, masterVolume, , , , ambientVolume, sfxVolume, uiVolume]) => {
      hudStore.setAudioMuted(!enabled)
      getPhaserHost()?.applyAudioPreferences?.({
        enabled,
        masterVolume,
        musicVolume: authSettings.effectiveMusicVolume,
        ambientVolume,
        sfxVolume,
        uiVolume,
      })
    },
  )

  watch(() => authSettings.qualityProfile, (profile) => {
    getPhaserHost()?.setQualityProfile?.(profile)
  })
  watch(() => authSettings.dofEnabled, (enabled) => {
    getPhaserHost()?.setDofEnabled?.(enabled)
  })
  watch(() => authSettings.seasonMode, (mode) => {
    getPhaserHost()?.setSeasonMode?.(mode)
  })
  watch(
    () => [authSettings.timeOfDayMode, authSettings.weatherMode] as const,
    ([timeOfDay, weather]) => {
      getPhaserHost()?.setEnvironmentMode?.({ timeOfDay, weather })
    },
  )
  watch(() => authSettings.controlScheme, (scheme) => {
    getPhaserHost()?.setControlScheme?.(scheme)
  })
  watch(
    () => hudStore.v3Contracts?.hudHeaderAndPools.worldMode ?? 'solo',
    (mode) => {
      getPhaserHost()?.setWorldMode?.(mode)
      getPhaserHost()?.syncPeerSpiritButterflies?.(buildPeerSpiritButterflyEntries(hudStore))
    },
    { immediate: true },
  )
  watch(
    () => [hudStore.m7Snapshot, hudStore.currentZoneId] as const,
    () => { getPhaserHost()?.syncPeerSpiritButterflies?.(buildPeerSpiritButterflyEntries(hudStore)) },
  )

  const handleKeyDown = (event: KeyboardEvent): void => {
    if (!import.meta.env.DEV) return
    if (event.repeat || event.code !== 'F9' || isEditableTarget(event.target)) return
    event.preventDefault()
    toggleLiveTuner()
  }

  onMounted(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      window.addEventListener('keydown', handleKeyDown)
    }
  })

  onBeforeUnmount(() => {
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      window.removeEventListener('keydown', handleKeyDown)
    }
  })

  return {
    liveTunerOpen,
    liveTunerOverrides,
    openLiveTuner,
    closeLiveTuner,
    toggleLiveTuner,
    updateLiveTunerOverrides,
    resetLiveTuner,
    syncAllToHost,
  }
}
