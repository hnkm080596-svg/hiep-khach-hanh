// WebAudio bridge loading 1.0.0-wuxia-audio-m1 manifest with graceful headless/muted fallback.

import {
  wuxiaAudioManifestM1Schema,
  type AudioManifestEntry,
  type AudioTriggerEvent,
  type WuxiaAudioManifestM1,
} from '@/core/contracts/audio'

export interface WuxiaAudioBridgeOptions {
  readonly baseUrl?: string
  readonly manifestPath?: string
  readonly fetchFn?: typeof fetch
  readonly createAudioContext?: () => AudioContext | null
  readonly initialMuted?: boolean
  readonly initialMasterVolume?: number
  readonly sfxCooldownMs?: number
}

export interface AudioBridgeStatus {
  readonly manifestLoaded: boolean
  readonly webAudioAvailable: boolean
  readonly muted: boolean
  readonly masterVolume: number
  readonly entryCount: number
  readonly activeBgmId: string | null
  readonly activeAmbientId: string | null
  readonly lastFallbackNote?: string
}

interface PlayingLoopNode {
  readonly id: string
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
}

function defaultCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const win = window as Window & {
    AudioContext?: typeof AudioContext
    webkitAudioContext?: typeof AudioContext
  }
  const Ctor = win.AudioContext ?? win.webkitAudioContext
  if (!Ctor) return null
  try {
    return new Ctor()
  } catch {
    return null
  }
}

export class WuxiaAudioBridge {
  private readonly baseUrl: string
  private readonly manifestUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly createAudioContextFn: () => AudioContext | null
  private readonly sfxCooldownMs: number

  private manifest: WuxiaAudioManifestM1 | null = null
  private readonly entriesById = new Map<string, AudioManifestEntry>()
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>()
  private readonly lastPlayedAtById = new Map<string, number>()

  private audioCtx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private bgmLoop: PlayingLoopNode | null = null
  private ambientLoop: PlayingLoopNode | null = null
  private muted: boolean
  private masterVolume: number
  private lastFallbackNote: string | undefined
  private loadManifestPromise: Promise<boolean> | null = null
  private disposed = false

  constructor(options: WuxiaAudioBridgeOptions = {}) {
    this.baseUrl = (options.baseUrl ?? 'assets/audio').replace(/\/+$/, '')
    this.manifestUrl = options.manifestPath ?? `${this.baseUrl}/audio-manifest.json`
    this.fetchFn =
      options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.createAudioContextFn = options.createAudioContext ?? defaultCreateAudioContext
    this.muted = options.initialMuted ?? false
    this.masterVolume = Math.max(0, Math.min(1, options.initialMasterVolume ?? 0.75))
    this.sfxCooldownMs = Math.max(0, options.sfxCooldownMs ?? 60)
  }

  public async loadManifest(): Promise<boolean> {
    if (this.disposed || this.muted) return false
    if (this.manifest) return true
    if (this.loadManifestPromise) return this.loadManifestPromise

    this.loadManifestPromise = this.fetchAndValidateManifest()
    return this.loadManifestPromise
  }

  public getStatus(): AudioBridgeStatus {
    return {
      manifestLoaded: this.manifest !== null,
      webAudioAvailable: this.audioCtx !== null,
      muted: this.muted,
      masterVolume: this.masterVolume,
      entryCount: this.entriesById.size,
      activeBgmId: this.bgmLoop?.id ?? null,
      activeAmbientId: this.ambientLoop?.id ?? null,
      lastFallbackNote: this.lastFallbackNote,
    }
  }

  public getEntry(id: string): AudioManifestEntry | undefined {
    return this.entriesById.get(id)
  }

  public setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.stopLoop(this.bgmLoop)
      this.bgmLoop = null
      this.stopLoop(this.ambientLoop)
      this.ambientLoop = null
    }
    if (this.masterGain && this.audioCtx) {
      this.masterGain.gain.setValueAtTime(
        muted ? 0 : this.masterVolume,
        this.audioCtx.currentTime,
      )
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.75
    if (this.masterGain && this.audioCtx && !this.muted) {
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.audioCtx.currentTime)
    }
  }

  public async unlock(): Promise<boolean> {
    if (this.disposed || this.muted) return false
    const ctx = this.ensureAudioContext()
    if (!ctx) return false
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        await ctx.resume()
      } catch {
        this.lastFallbackNote = 'AudioContext resume deferred until user gesture'
        return false
      }
    }
    return ctx.state === 'running'
  }

  public consumeEvents(events: readonly AudioTriggerEvent[]): void {
    for (const evt of events) {
      this.trigger(evt)
    }
  }

  public trigger(event: AudioTriggerEvent): void {
    if (this.disposed || this.muted) return
    if (event.action === 'stop_bgm') {
      this.stopLoop(this.bgmLoop)
      this.bgmLoop = null
      return
    }
    if (event.action === 'stop_ambient') {
      this.stopLoop(this.ambientLoop)
      this.ambientLoop = null
      return
    }

    const lastAt = this.lastPlayedAtById.get(event.id)
    if (
      event.action === 'play_sfx' &&
      lastAt !== undefined &&
      event.timestampMs - lastAt < this.sfxCooldownMs
    ) {
      return
    }
    this.lastPlayedAtById.set(event.id, event.timestampMs)

    const entry = this.entriesById.get(event.id)
    if (!entry) return

    const ctx = this.ensureAudioContext()
    if (!ctx || ctx.state !== 'running') return

    void this.playDecodedEntry(entry, event.action, event.volume ?? 1, event.loop)
  }

  public dispose(): void {
    this.disposed = true
    this.stopLoop(this.bgmLoop)
    this.bgmLoop = null
    this.stopLoop(this.ambientLoop)
    this.ambientLoop = null
    this.bufferCache.clear()
    this.pendingLoads.clear()
    this.entriesById.clear()
    if (this.audioCtx && typeof this.audioCtx.close === 'function') {
      void this.audioCtx.close().catch(() => undefined)
    }
    this.audioCtx = null
    this.masterGain = null
  }

  private async fetchAndValidateManifest(): Promise<boolean> {
    if (!this.fetchFn) {
      this.lastFallbackNote = 'fetch API unavailable for audio manifest'
      return false
    }
    try {
      const response = await this.fetchFn(this.manifestUrl)
      if (!response.ok) {
        this.lastFallbackNote = `Audio manifest HTTP ${response.status}; running silent`
        return false
      }
      const raw: unknown = await response.json()
      const parsed = wuxiaAudioManifestM1Schema.safeParse(raw)
      if (!parsed.success) {
        this.lastFallbackNote = 'Invalid audio manifest schema; running silent'
        return false
      }
      this.manifest = parsed.data
      this.entriesById.clear()
      for (const entry of parsed.data.entries) {
        this.entriesById.set(entry.id, entry)
      }
      return true
    } catch (err) {
      this.lastFallbackNote = err instanceof Error ? err.message : 'Audio manifest fetch failed'
      return false
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx) return this.audioCtx
    const ctx = this.createAudioContextFn()
    if (!ctx) {
      this.lastFallbackNote = 'WebAudio unavailable; running silent'
      return null
    }
    this.audioCtx = ctx
    if (typeof ctx.createGain === 'function') {
      this.masterGain = ctx.createGain()
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume, ctx.currentTime)
      this.masterGain.connect(ctx.destination)
    }
    return ctx
  }

  private async playDecodedEntry(
    entry: AudioManifestEntry,
    action: 'play_sfx' | 'play_bgm' | 'play_ambient',
    volume: number,
    explicitLoop?: boolean,
  ): Promise<void> {
    if (this.disposed || this.muted) return
    const buffer = await this.loadAudioBuffer(entry)
    if (!buffer || this.disposed || this.muted || !this.audioCtx || !this.masterGain) return

    const source = this.audioCtx.createBufferSource()
    const gain = this.audioCtx.createGain()
    source.buffer = buffer
    source.loop = explicitLoop ?? action !== 'play_sfx'
    gain.gain.setValueAtTime(Math.max(0, Math.min(1, volume)), this.audioCtx.currentTime)
    source.connect(gain)
    gain.connect(this.masterGain)

    if (action === 'play_bgm') {
      if (this.bgmLoop?.id === entry.id) return
      this.stopLoop(this.bgmLoop)
      this.bgmLoop = { id: entry.id, source, gain }
    } else if (action === 'play_ambient') {
      if (this.ambientLoop?.id === entry.id) return
      this.stopLoop(this.ambientLoop)
      this.ambientLoop = { id: entry.id, source, gain }
    }

    source.start(0)
  }

  private loadAudioBuffer(entry: AudioManifestEntry): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(entry.id)
    if (cached) return Promise.resolve(cached)
    const pending = this.pendingLoads.get(entry.id)
    if (pending) return pending

    const task = this.fetchAndDecodeAudio(entry)
    this.pendingLoads.set(entry.id, task)
    return task
  }

  private async fetchAndDecodeAudio(entry: AudioManifestEntry): Promise<AudioBuffer | null> {
    if (!this.fetchFn || !this.audioCtx || this.muted) return null
    try {
      const url = `${this.baseUrl}/${entry.file}`
      const res = await this.fetchFn(url)
      if (!res.ok) {
        this.lastFallbackNote = `Audio file HTTP ${res.status}: ${entry.file}`
        return null
      }
      const arrayBuf = await res.arrayBuffer()
      const decoded = await this.audioCtx.decodeAudioData(arrayBuf)
      this.bufferCache.set(entry.id, decoded)
      return decoded
    } catch (err) {
      this.lastFallbackNote = err instanceof Error ? err.message : `Decode failed: ${entry.file}`
      return null
    } finally {
      this.pendingLoads.delete(entry.id)
    }
  }

  private stopLoop(loop: PlayingLoopNode | null): void {
    if (!loop) return
    try {
      loop.source.stop()
      loop.source.disconnect()
      loop.gain.disconnect()
    } catch {
      this.lastFallbackNote = 'Audio node already stopped'
    }
  }
}
