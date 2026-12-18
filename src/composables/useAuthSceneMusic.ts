// Auth scene ambient music playback ('Giang Son Huu Mong') with browser autoplay retry.

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const AUTH_SCENE_MUSIC_SRC = '/assets/music/giang-son-huu-mong.mp3'

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function isJsdomEnv(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent ?? '')
}

export function useAuthSceneMusic() {
  const settings = useAuthSettingsStore()
  const isPlaying = ref(false)
  const userMuted = ref(false)

  let audioEl: HTMLAudioElement | null = null
  let mounted = false
  let gestureBound = false

  const effectiveMuted = computed(
    () => !settings.enabled || userMuted.value || settings.musicVolume <= 0,
  )

  const effectiveVolume = computed(() =>
    effectiveMuted.value ? 0 : clamp01(settings.masterVolume * settings.musicVolume),
  )

  function shouldPlayNow(): boolean {
    const docVisible = typeof document === 'undefined' || document.visibilityState === 'visible'
    return mounted && docVisible && settings.enabled && !userMuted.value && settings.musicVolume > 0
  }

  function ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined' || isJsdomEnv()) {
      return null
    }
    if (!audioEl) {
      const el = new Audio(AUTH_SCENE_MUSIC_SRC)
      el.loop = true
      el.preload = 'auto'
      el.addEventListener('play', () => {
        isPlaying.value = true
      })
      el.addEventListener('pause', () => {
        isPlaying.value = false
      })
      audioEl = el
    }
    audioEl.volume = effectiveVolume.value
    return audioEl
  }

  function bindGestureRetry(): void {
    if (gestureBound || typeof window === 'undefined') return
    gestureBound = true
    const retry = () => {
      gestureBound = false
      window.removeEventListener('pointerdown', retry)
      window.removeEventListener('keydown', retry)
      syncPlayback()
    }
    window.addEventListener('pointerdown', retry, { once: true })
    window.addEventListener('keydown', retry, { once: true })
  }

  function tryStartPlayback(el: HTMLAudioElement): void {
    if (!el.paused) return
    try {
      const p = el.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          isPlaying.value = true
        }).catch(() => {
          isPlaying.value = false
          bindGestureRetry()
        })
      } else {
        isPlaying.value = true
      }
    } catch {
      isPlaying.value = false
      bindGestureRetry()
    }
  }

  function pauseElement(el: HTMLAudioElement): void {
    if (!el.paused) {
      try {
        el.pause()
      } catch {
        // Ignore in stubbed test environments.
      }
    }
    isPlaying.value = false
  }

  function syncPlayback(): void {
    const wantPlay = shouldPlayNow()
    const el = ensureAudio()
    if (!el) {
      isPlaying.value = wantPlay
      return
    }
    el.volume = effectiveVolume.value
    if (wantPlay) tryStartPlayback(el)
    else pauseElement(el)
  }

  function toggleMute(): void {
    if (!settings.enabled) {
      settings.setEnabled(true)
      userMuted.value = false
    } else if (settings.musicVolume <= 0) {
      settings.setMusicVolume(0.5)
      userMuted.value = false
    } else {
      userMuted.value = !userMuted.value
    }
    syncPlayback()
  }

  function onVisibilityChange(): void {
    syncPlayback()
  }

  watch(
    [() => settings.enabled, () => settings.masterVolume, () => settings.musicVolume, userMuted],
    () => syncPlayback(),
  )

  onMounted(() => {
    mounted = true
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }
    syncPlayback()
  })

  onBeforeUnmount(() => {
    mounted = false
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
    if (audioEl) {
      try {
        audioEl.pause()
        audioEl.src = ''
      } catch {
        // Ignore cleanup errors.
      }
      audioEl = null
    }
    isPlaying.value = false
  })

  return { isPlaying, effectiveMuted, toggleMute }
}
