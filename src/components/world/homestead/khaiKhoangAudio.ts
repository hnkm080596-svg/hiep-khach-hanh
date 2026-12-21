// WebAudio SFX & sample-backed percussion controller for Khai Khoang Match-3 cliff mining.
// Pairs decoded rock/pickaxe crack (bmse_collectore01.mp3) with ascending Wuxia pentatonic chimes.

import { getActivePinia } from 'pinia'
import type { KhaiKhoangGrade } from '@/core/homestead/KhaiKhoangMatch3Engine'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'

const AUDIO_PREFS_STORAGE_KEY = 'hiep_khach_hanh.audio_prefs.v1'
const PICKAXE_SAMPLE_REL_PATH = 'assets/audio/profession/bmse_collectore01.mp3'
const PENTATONIC_HZ: readonly number[] = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]

function resolvePickaxeSampleUrl(): string {
  const rawBase = typeof import.meta !== 'undefined' ? (import.meta.env?.BASE_URL ?? '/') : '/'
  const prefix = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
  return `${prefix}${PICKAXE_SAMPLE_REL_PATH}`
}

function clamp01(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.min(1, val)) : fallback
}

function resolveMiningSfxVolume(): number {
  try {
    if (getActivePinia()) {
      const store = useAuthSettingsStore()
      return store.enabled ? clamp01(store.masterVolume, 0.8) * clamp01(store.sfxVolume, 0.75) : 0
    }
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null
    if (raw) {
      const parsed = JSON.parse(raw) as { enabled?: boolean; masterVolume?: number; sfxVolume?: number }
      return parsed.enabled === false ? 0 : clamp01(parsed.masterVolume, 0.8) * clamp01(parsed.sfxVolume, 0.75)
    }
  } catch (err) { void err }
  return 0.6
}

export class KhaiKhoangAudioController {
  private ctx: AudioContext | null = null
  private pickaxeBuf: AudioBuffer | null = null
  private loadStarted = false
  private disposed = false

  private ensureContext(): { readonly ctx: AudioContext; readonly vol: number } | null {
    if (this.disposed) return null
    const vol = resolveMiningSfxVolume()
    if (vol <= 0 || typeof window === 'undefined' || !window.AudioContext) return null
    if (!this.ctx) this.ctx = new window.AudioContext()
    if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') void this.ctx.resume()
    if (!this.loadStarted) {
      this.loadStarted = true
      void this.preloadPickaxeSample(this.ctx)
    }
    return { ctx: this.ctx, vol }
  }

  private async preloadPickaxeSample(ctx: AudioContext): Promise<void> {
    if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return
    try {
      const res = await fetch(resolvePickaxeSampleUrl())
      if (!res.ok || this.disposed) return
      const arr = await res.arrayBuffer()
      if (this.disposed) return
      this.pickaxeBuf = await ctx.decodeAudioData(arr)
    } catch { /* silent fallback to synthesized rock crack in offline/jsdom envs */ }
  }

  private playTone(
    ctx: AudioContext, wave: OscillatorType, f0: number, f1: number, peak: number, durSec: number, delaySec = 0,
  ): void {
    const t0 = ctx.currentTime + delaySec
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = wave
    osc.frequency.setValueAtTime(f0, t0)
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + durSec)
    gain.gain.setValueAtTime(0.001, t0)
    gain.gain.linearRampToValueAtTime(Math.max(0.002, peak), t0 + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + durSec)
    osc.connect(gain); gain.connect(ctx.destination)
    osc.start(t0); osc.stop(t0 + durSec + 0.015)
  }

  public playSelect(): void {
    const handle = this.ensureContext()
    if (!handle) return
    try {
      this.playTone(handle.ctx, 'triangle', 480, 620, 0.045 * handle.vol, 0.045)
    } catch (err) { void err }
  }

  public playInvalidSwap(): void {
    const handle = this.ensureContext()
    if (!handle) return
    try {
      this.playTone(handle.ctx, 'triangle', 150, 82, 0.11 * handle.vol, 0.11)
    } catch (err) { void err }
  }

  public playWaveShatter(depth: number, hasVeinBurst: boolean, hasCoreDetonation: boolean): void {
    const handle = this.ensureContext()
    if (!handle) return
    const { ctx, vol } = handle
    try {
      const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, depth - 1))
      const noteHz = PENTATONIC_HZ[idx]!
      if (this.pickaxeBuf && typeof ctx.createBufferSource === 'function') {
        const src = ctx.createBufferSource()
        const g = ctx.createGain()
        src.buffer = this.pickaxeBuf
        src.playbackRate.value = 0.96 + Math.min(0.24, (depth - 1) * 0.05)
        g.gain.setValueAtTime(0.24 * vol, ctx.currentTime)
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.32)
        src.connect(g); g.connect(ctx.destination)
        src.start(ctx.currentTime, 0, 0.34)
      } else {
        this.playTone(ctx, 'square', 220, 95, 0.08 * vol, 0.08)
      }
      this.playTone(ctx, 'sine', noteHz, noteHz * 1.015, 0.12 * vol, 0.18, 0.015)
      if (hasVeinBurst) {
        this.playTone(ctx, 'triangle', 740, 1280, 0.11 * vol, 0.22, 0.02)
      }
      if (hasCoreDetonation) {
        this.playTone(ctx, 'triangle', 118, 46, 0.20 * vol, 0.28)
        this.playTone(ctx, 'sine', noteHz * 1.5, noteHz * 1.5, 0.10 * vol, 0.26, 0.03)
      }
    } catch (err) { void err }
  }

  public playReshuffle(): void {
    const handle = this.ensureContext()
    if (!handle) return
    try {
      this.playTone(handle.ctx, 'triangle', 210, 320, 0.09 * handle.vol, 0.12)
      this.playTone(handle.ctx, 'triangle', 280, 440, 0.08 * handle.vol, 0.14, 0.08)
    } catch (err) { void err }
  }

  public playComplete(grade: KhaiKhoangGrade): void {
    const handle = this.ensureContext()
    if (!handle) return
    const { ctx, vol } = handle
    try {
      const triad = grade === 'perfect' ? [523.25, 659.25, 783.99, 1046.5] : grade === 'good' ? [523.25, 659.25, 783.99] : [440, 523.25]
      triad.forEach((hz, i) => this.playTone(ctx, 'sine', hz, hz, 0.11 * vol, 0.24, i * 0.07))
    } catch (err) { void err }
  }

  public dispose(): void {
    this.disposed = true
    if (this.ctx && typeof this.ctx.close === 'function') { void this.ctx.close().catch(() => {}) }
    this.ctx = null
    this.pickaxeBuf = null
  }
}
