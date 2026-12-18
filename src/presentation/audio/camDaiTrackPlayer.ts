// Backing track HTMLAudioElement player for Cam Dai (Beat-Saber-style synced original music playback).
// Gracefully no-ops in headless/jsdom environments where Audio playback is stubbed or unavailable.

const CAM_DAI_TRACK_AUDIO_URLS: Readonly<Record<string, string>> = {
  bgm001: '/assets/audio/bgm/bgm001.mp3',
  bgm002: '/assets/audio/bgm/bgm002.mp3',
  bgm004: '/assets/audio/bgm/bgm004.mp3',
  bgm007: '/assets/audio/bgm/bgm007.mp3',
  bgm012: '/assets/audio/bgm/bgm012.mp3',
  kn03_doan_hon_cam: '/assets/audio/bgm/bgm004.mp3',
  kn06_bich_hai_trieu_sinh: '/assets/audio/bgm/bgm007.mp3',
}

function resolveCamDaiAudioTrackUrl(trackId: string): string {
  return CAM_DAI_TRACK_AUDIO_URLS[trackId] ?? '/assets/audio/bgm/bgm001.mp3'
}

export class CamDaiTrackAudioPlayer {
  private audio: HTMLAudioElement | null = null
  private currentUrl = ''
  private lastClockSec: number | null = null
  private playing = false

  private ensureElement(url: string): HTMLAudioElement | null {
    if (typeof Audio === 'undefined') return null
    if (!this.audio) {
      this.audio = new Audio()
      this.audio.preload = 'auto'
      this.audio.loop = true
    }
    if (this.currentUrl !== url) {
      this.currentUrl = url
      this.audio.src = url
    }
    return this.audio
  }

  public preload(trackId: string): void {
    const url = resolveCamDaiAudioTrackUrl(trackId)
    try {
      this.ensureElement(url)
    } catch {
      /* ignore headless Audio stub limitations */
    }
  }

  public start(trackId: string, volume01: number, muted: boolean): void {
    const url = resolveCamDaiAudioTrackUrl(trackId)
    this.lastClockSec = null
    this.playing = true
    try {
      const el = this.ensureElement(url)
      if (!el) return
      el.currentTime = 0
      el.volume = Math.max(0, Math.min(1, Number.isFinite(volume01) ? volume01 : 0.6))
      el.muted = muted
      const p = el.play()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch {
      /* ignore headless / autoplay restrictions */
    }
  }

  public setVolume(volume01: number, muted: boolean): void {
    if (!this.audio) return
    try {
      this.audio.volume = Math.max(0, Math.min(1, Number.isFinite(volume01) ? volume01 : 0.6))
      this.audio.muted = muted
    } catch {
      /* ignore */
    }
  }

  public syncClockDeltaMs(fallbackDtMs: number): number {
    if (!this.playing || !this.audio || this.audio.paused || this.audio.ended) {
      this.lastClockSec = null
      return fallbackDtMs
    }
    const curSec = this.audio.currentTime
    if (typeof curSec !== 'number' || !Number.isFinite(curSec) || curSec <= 0) {
      this.lastClockSec = null
      return fallbackDtMs
    }
    if (this.lastClockSec === null) {
      this.lastClockSec = curSec
      return fallbackDtMs
    }
    const deltaMs = (curSec - this.lastClockSec) * 1000
    this.lastClockSec = curSec
    return deltaMs > 0.1 && deltaMs <= 120 ? deltaMs : fallbackDtMs
  }

  public stop(): void {
    this.playing = false
    this.lastClockSec = null
    if (!this.audio) return
    try {
      this.audio.pause()
      this.audio.currentTime = 0
    } catch {
      /* ignore */
    }
  }

  public dispose(): void {
    this.stop()
    if (this.audio) {
      try { this.audio.src = '' } catch { /* ignore */ }
      this.audio = null
    }
    this.currentUrl = ''
  }
}
