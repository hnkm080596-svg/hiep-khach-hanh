// WebAudio bridge loading 1.0.0-wuxia-audio-m1 manifest with graceful headless/muted fallback.

import {
  wuxiaAudioManifestM1Schema,
  type AudioManifestEntry,
  type AudioTriggerEvent,
  type WuxiaAudioManifestM1,
} from '@/core/contracts/audio'
import {
  clampVol, defaultCreateAudioContext, defaultCreateHtmlAudio, normalizeBridgeBaseUrl,
  resolveRootRelativeWithBase, shouldUseStreamingBgm, SPECIAL_GIANG_SON_BGM_ID, SPECIAL_GIANG_SON_ENTRY,
} from './wuxiaAudioBridgeHelpers'
import { resolveEffectiveSfxVolume, resolveSfxPlaybackRate } from './wuxiaCombatAudioPreload'

declare const __WS3D_ASSET_REV__: string | undefined

export type AudioChannelId = 'bgm' | 'ambient' | 'sfx' | 'ui'

export interface WuxiaAudioPreferences {
  readonly enabled: boolean
  readonly masterVolume: number
  readonly musicVolume: number
  readonly effectiveMusicVolume?: number
  readonly ambientVolume: number
  readonly sfxVolume: number
  readonly uiVolume: number
}

export interface WuxiaAudioBridgeOptions {
  readonly baseUrl?: string
  readonly manifestPath?: string
  readonly fetchFn?: typeof fetch
  readonly createAudioContext?: () => AudioContext | null
  readonly createHtmlAudio?: (src: string) => HTMLAudioElement | null
  readonly preferStreamingBgm?: boolean
  readonly initialMuted?: boolean
  readonly initialMasterVolume?: number
  readonly initialChannelVolumes?: Partial<Record<AudioChannelId, number>>
  readonly sfxCooldownMs?: number
}

export interface AudioBridgeStatus {
  readonly manifestLoaded: boolean
  readonly webAudioAvailable: boolean
  readonly streamingBgmAvailable?: boolean
  readonly audioRunning?: boolean
  readonly muted: boolean
  readonly masterVolume: number
  readonly channelVolumes: Readonly<Record<AudioChannelId, number>>
  readonly entryCount: number
  readonly activeBgmId: string | null
  readonly activeAmbientId: string | null
  readonly pendingBgmId?: string | null
  readonly pendingAmbientId?: string | null
  readonly lastFallbackNote?: string
}

interface PlayingLoopNode {
  readonly id: string
  readonly source: AudioBufferSourceNode
  readonly gain: GainNode
}



const MAX_DECODED_BUFFER_CACHE_ENTRIES = 112
let activeWuxiaAudioBridge: WuxiaAudioBridge | null = null

export const getActiveWuxiaAudioBridge = (): WuxiaAudioBridge | null => activeWuxiaAudioBridge
const setActiveWuxiaAudioBridge = (bridge: WuxiaAudioBridge | null): void => { activeWuxiaAudioBridge = bridge }

export class WuxiaAudioBridge {
  private readonly baseUrl: string
  private readonly manifestUrl: string
  private readonly fetchFn: typeof fetch | undefined
  private readonly createAudioContextFn: () => AudioContext | null
  private readonly createHtmlAudioFn: (src: string) => HTMLAudioElement | null
  private readonly useStreamingBgm: boolean
  private readonly sfxCooldownMs: number

  private manifest: WuxiaAudioManifestM1 | null = null
  private readonly entriesById = new Map<string, AudioManifestEntry>()
  private readonly bufferCache = new Map<string, AudioBuffer>()
  private readonly pendingLoads = new Map<string, Promise<AudioBuffer | null>>()
  private readonly lastPlayedAtById = new Map<string, number>()
  private lastHitCritAtMs = -Infinity
  private lastSkillCastSfxAtMs = -Infinity
  private sfxPitchStep = 0

  private audioCtx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private transitionFilter: BiquadFilterNode | null = null
  private transitionOpenness01 = 1
  private readonly channelGains: Partial<Record<AudioChannelId, GainNode>> = {}
  private bgmLoop: PlayingLoopNode | null = null
  private ambientLoop: PlayingLoopNode | null = null
  private streamingBgmAudio: HTMLAudioElement | null = null
  private streamingBgmId: string | null = null
  private streamingBgmPlaying = false
  private streamingBgmPendingStart = false
  private streamingPlayInFlight = false
  private activeBgmBaseVolume = 1
  private streamingPlaySeq = 0
  private removeStreamingGestureListener: (() => void) | null = null
  private desiredBgmId: string | null = null
  private desiredAmbientId: string | null = null
  private inFlightBgmId: string | null = null
  private inFlightAmbientId: string | null = null
  private readonly sfxPreloadQueue: AudioManifestEntry[] = []
  private sfxPreloadTimer: ReturnType<typeof setTimeout> | null = null
  private muted: boolean
  private masterVolume: number
  private readonly channelVolumes: Record<AudioChannelId, number>
  private lastFallbackNote: string | undefined
  private loadManifestPromise: Promise<boolean> | null = null
  private disposed = false

  constructor(options: WuxiaAudioBridgeOptions = {}) {
    this.baseUrl = normalizeBridgeBaseUrl(options.baseUrl)
    this.manifestUrl = options.manifestPath ?? `${this.baseUrl}/audio-manifest.json`
    this.fetchFn = options.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined)
    this.createAudioContextFn = options.createAudioContext ?? defaultCreateAudioContext
    this.createHtmlAudioFn = options.createHtmlAudio ?? defaultCreateHtmlAudio
    this.useStreamingBgm = shouldUseStreamingBgm(options)
    this.muted = options.initialMuted ?? false
    this.masterVolume = clampVol(options.initialMasterVolume, 0.75)
    this.channelVolumes = {
      bgm: clampVol(options.initialChannelVolumes?.bgm, 0.6), ambient: clampVol(options.initialChannelVolumes?.ambient, 0.65),
      sfx: clampVol(options.initialChannelVolumes?.sfx, 0.75), ui: clampVol(options.initialChannelVolumes?.ui, 0.75),
    }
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
      manifestLoaded: this.manifest !== null, webAudioAvailable: this.audioCtx !== null,
      streamingBgmAvailable: this.useStreamingBgm, audioRunning: this.audioCtx?.state === 'running',
      muted: this.muted, masterVolume: this.masterVolume, channelVolumes: { ...this.channelVolumes },
      entryCount: this.entriesById.size,
      activeBgmId: this.bgmLoop?.id ?? (this.streamingBgmPlaying ? this.streamingBgmId : null),
      activeAmbientId: this.ambientLoop?.id ?? null,
      pendingBgmId: this.inFlightBgmId ?? (this.streamingBgmPendingStart && !this.streamingBgmPlaying ? this.streamingBgmId : null),
      pendingAmbientId: this.inFlightAmbientId, lastFallbackNote: this.lastFallbackNote,
    }
  }
  public getEntry(id: string): AudioManifestEntry | undefined { return this.entriesById.get(id) }
  public getAudioContext(): AudioContext | null { return this.disposed || this.muted ? null : this.audioCtx }
  public getChannelOutputNode(channel: AudioChannelId): AudioNode | null {
    if (this.disposed || !this.audioCtx) return null
    return this.channelGains[channel] ?? this.masterGain
  }
  public loadEntryBufferById(id: string): Promise<AudioBuffer | null> {
    if (this.disposed || this.muted || !this.manifest) return Promise.resolve(null)
    const entry = this.resolveEntryForPlayback(id)
    return entry ? this.loadAudioBuffer(entry) : Promise.resolve(null)
  }
  public setMuted(muted: boolean): void {
    this.muted = muted
    if (muted) {
      this.desiredBgmId = null; this.desiredAmbientId = null; this.inFlightBgmId = null; this.inFlightAmbientId = null
      this.clearSfxPreloadQueue()
      this.stopLoop(this.bgmLoop); this.bgmLoop = null
      this.stopLoop(this.ambientLoop); this.ambientLoop = null
      this.stopStreamingBgm()
    }
    if (this.masterGain && this.audioCtx) this.masterGain.gain.setValueAtTime(muted ? 0 : this.masterVolume * this.transitionOpenness01, this.audioCtx.currentTime)
    this.syncStreamingBgmVolume()
  }
  public setMasterVolume(volume: number): void {
    this.masterVolume = clampVol(volume, 0.75)
    if (this.masterGain && this.audioCtx && !this.muted) this.masterGain.gain.setValueAtTime(this.masterVolume * this.transitionOpenness01, this.audioCtx.currentTime)
    this.syncStreamingBgmVolume()
  }
  public getTransitionOpenness(): number { return this.transitionOpenness01 }
  public setTransitionOpenness(openness01: number): void {
    const k = Math.max(0, Math.min(1, Number.isFinite(openness01) ? openness01 : 1))
    this.transitionOpenness01 = k
    if (this.masterGain && this.audioCtx) {
      const target = this.muted ? 0 : this.masterVolume * (k * k)
      if (typeof this.masterGain.gain.setTargetAtTime === 'function') this.masterGain.gain.setTargetAtTime(target, this.audioCtx.currentTime, 0.035)
      else this.masterGain.gain.setValueAtTime(target, this.audioCtx.currentTime)
    }
    if (this.transitionFilter && this.audioCtx) {
      const hz = 240 * Math.pow(20000 / 240, k)
      if (typeof this.transitionFilter.frequency.setTargetAtTime === 'function') this.transitionFilter.frequency.setTargetAtTime(hz, this.audioCtx.currentTime, 0.04)
      else this.transitionFilter.frequency.setValueAtTime(hz, this.audioCtx.currentTime)
    }
    this.syncStreamingBgmVolume()
  }
  public setChannelVolume(channel: AudioChannelId, volume: number): void {
    this.channelVolumes[channel] = clampVol(volume, 0.75)
    const bus = this.channelGains[channel]
    if (bus && this.audioCtx) bus.gain.setValueAtTime(this.channelVolumes[channel], this.audioCtx.currentTime)
    if (channel === 'bgm') this.syncStreamingBgmVolume()
  }
  public applyAudioPreferences(prefs: WuxiaAudioPreferences): void {
    const wasMuted = this.muted
    this.setMuted(!prefs.enabled)
    this.setMasterVolume(prefs.masterVolume)
    this.setChannelVolume('bgm', prefs.effectiveMusicVolume ?? prefs.musicVolume)
    this.setChannelVolume('ambient', prefs.ambientVolume)
    this.setChannelVolume('sfx', prefs.sfxVolume)
    this.setChannelVolume('ui', prefs.uiVolume)
    this.syncStreamingBgmVolume()
    if (wasMuted && prefs.enabled) void this.unlock().then(() => this.loadManifest())
  }
  public async unlock(): Promise<boolean> {
    if (this.disposed || this.muted) return false
    if (this.useStreamingBgm && this.streamingBgmAudio && (this.streamingBgmPendingStart || (this.computeStreamingBgmVolume() > 0 && this.streamingBgmAudio.paused))) {
      this.attemptStreamingPlay(this.streamingBgmAudio, this.streamingPlaySeq)
    }
    const ctx = this.ensureAudioContext()
    if (!ctx) return this.useStreamingBgm
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try { await ctx.resume() } catch { this.lastFallbackNote = 'AudioContext resume deferred until user gesture'; return false }
    }
    return ctx.state === 'running'
  }

  public consumeEvents(events: readonly AudioTriggerEvent[]): void {
    const hasPriorityImpactInBatch = events.some(
      (e) =>
        e.action === 'play_sfx' &&
        (e.id === 'sfx_hit_crit' || e.id.startsWith('sfx_climax_') || e.id.startsWith('sfx_boss_')),
    )
    for (const evt of events) {
      if (hasPriorityImpactInBatch && evt.action === 'play_sfx' && evt.id === 'sfx_hit_impact') continue
      this.trigger(evt)
    }
  }

  private clearSfxPreloadQueue(): void {
    if (this.sfxPreloadTimer !== null) { clearTimeout(this.sfxPreloadTimer); this.sfxPreloadTimer = null }
    this.sfxPreloadQueue.length = 0
  }

  private drainSfxPreloadBatch(): void {
    this.sfxPreloadTimer = null
    if (this.disposed || this.muted || !this.manifest) { this.sfxPreloadQueue.length = 0; return }
    const ctx = this.audioCtx
    if (!ctx || ctx.state !== 'running') return
    let started = 0
    while (started < 2 && this.sfxPreloadQueue.length > 0) {
      const entry = this.sfxPreloadQueue.shift()!
      if (!this.bufferCache.has(entry.id) && !this.pendingLoads.has(entry.id)) {
        void this.loadAudioBuffer(entry)
        started += 1
      }
    }
    if (this.sfxPreloadQueue.length > 0) {
      this.sfxPreloadTimer = setTimeout(() => { this.drainSfxPreloadBatch() }, 80)
    }
  }

  public preloadSfxIds(ids: readonly string[]): void {
    if (this.disposed || this.muted || !this.manifest) return
    const ctx = this.audioCtx
    if (!ctx || ctx.state !== 'running') return
    for (const id of ids) {
      const entry = this.entriesById.get(id)
      if (entry && !this.bufferCache.has(id) && !this.pendingLoads.has(id) && !this.sfxPreloadQueue.includes(entry)) {
        this.sfxPreloadQueue.push(entry)
      }
    }
    if (this.sfxPreloadTimer === null && this.sfxPreloadQueue.length > 0) {
      this.drainSfxPreloadBatch()
    }
  }

  public isReadyForSfxPlayback(id: string): boolean {
    return !this.disposed && !this.muted && this.audioCtx?.state === 'running' && this.entriesById.has(id)
  }

  public trigger(event: AudioTriggerEvent): void {
    if (this.disposed || this.muted) return
    if (this.handleStopAction(event.action)) return
    if (this.shouldThrottleSfx(event)) return
    if (event.action === 'play_sfx') this.lastPlayedAtById.set(event.id, event.timestampMs)

    const entry = this.resolveEntryForPlayback(event.id)
    if (!entry) return

    if (event.action === 'play_bgm' && this.useStreamingBgm) {
      this.startStreamingBgm(entry, event.volume ?? 1, event.loop ?? true)
      return
    }
    this.triggerWebAudioEntry(entry, event)
  }

  public dispose(): void {
    if (activeWuxiaAudioBridge === this) setActiveWuxiaAudioBridge(null)
    this.disposed = true; this.desiredBgmId = null; this.desiredAmbientId = null; this.inFlightBgmId = null; this.inFlightAmbientId = null
    this.clearSfxPreloadQueue()
    this.stopLoop(this.bgmLoop); this.bgmLoop = null
    this.stopLoop(this.ambientLoop); this.ambientLoop = null
    this.stopStreamingBgm()
    this.bufferCache.clear(); this.pendingLoads.clear(); this.entriesById.clear()
    if (this.audioCtx && typeof this.audioCtx.close === 'function') void this.audioCtx.close().catch(() => undefined)
    this.audioCtx = null; this.masterGain = null; this.transitionFilter = null; this.transitionOpenness01 = 1
    delete this.channelGains.bgm; delete this.channelGains.ambient; delete this.channelGains.sfx; delete this.channelGains.ui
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
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.masterVolume * (this.transitionOpenness01 ** 2), ctx.currentTime)
      if (typeof ctx.createBiquadFilter === 'function') {
        this.transitionFilter = ctx.createBiquadFilter()
        this.transitionFilter.type = 'lowpass'
        this.transitionFilter.frequency.setValueAtTime(240 * Math.pow(20000 / 240, this.transitionOpenness01), ctx.currentTime)
        this.masterGain.connect(this.transitionFilter); this.transitionFilter.connect(ctx.destination)
      } else this.masterGain.connect(ctx.destination)
      let sfxDest: AudioNode = this.masterGain
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor()
        comp.threshold.setValueAtTime(-10, ctx.currentTime)
        comp.knee.setValueAtTime(12, ctx.currentTime)
        comp.ratio.setValueAtTime(4, ctx.currentTime)
        comp.attack.setValueAtTime(0.003, ctx.currentTime)
        comp.release.setValueAtTime(0.08, ctx.currentTime)
        comp.connect(this.masterGain)
        sfxDest = comp
      }
      for (const ch of ['bgm', 'ambient', 'sfx', 'ui'] as const) {
        const bus = ctx.createGain()
        bus.gain.setValueAtTime(this.channelVolumes[ch], ctx.currentTime)
        bus.connect(ch === 'sfx' ? sfxDest : this.masterGain)
        this.channelGains[ch] = bus
      }
    }
    if (!this.disposed && ctx.state === 'running') setActiveWuxiaAudioBridge(this)
    return ctx
  }

  private resolveAudioChannel(entry: AudioManifestEntry, action: 'play_sfx' | 'play_bgm' | 'play_ambient'): AudioChannelId {
    if (action === 'play_bgm') return 'bgm'
    if (action === 'play_ambient') return 'ambient'
    return entry.category === 'ui' ? 'ui' : 'sfx'
  }

  private isEntryPlaybackCurrent(action: 'play_sfx' | 'play_bgm' | 'play_ambient', entryId: string): boolean {
    if (action === 'play_bgm') return this.desiredBgmId === entryId && this.bgmLoop?.id !== entryId
    if (action === 'play_ambient') return this.desiredAmbientId === entryId && this.ambientLoop?.id !== entryId
    return true
  }

  private replaceActiveLoop(
    action: 'play_sfx' | 'play_bgm' | 'play_ambient',
    entryId: string,
    source: AudioBufferSourceNode,
    gain: GainNode,
  ): void {
    if (action === 'play_bgm') {
      this.stopStreamingBgm()
      const prevId = this.bgmLoop?.id
      this.stopLoop(this.bgmLoop, true)
      this.bgmLoop = { id: entryId, source, gain }
      if (prevId && prevId !== entryId) this.bufferCache.delete(prevId)
      return
    }
    if (action === 'play_ambient') {
      const prevId = this.ambientLoop?.id
      this.stopLoop(this.ambientLoop, true)
      this.ambientLoop = { id: entryId, source, gain }
      if (prevId && prevId !== entryId) this.bufferCache.delete(prevId)
    }
  }

  private clearInFlightLoop(
    action: 'play_sfx' | 'play_bgm' | 'play_ambient',
    entryId: string,
  ): void {
    if (action === 'play_bgm' && this.inFlightBgmId === entryId) this.inFlightBgmId = null
    if (action === 'play_ambient' && this.inFlightAmbientId === entryId) this.inFlightAmbientId = null
  }

  private async playDecodedEntry(
    entry: AudioManifestEntry,
    action: 'play_sfx' | 'play_bgm' | 'play_ambient',
    volume: number,
    explicitLoop?: boolean,
    explicitPitch?: number,
  ): Promise<void> {
    try {
      if (this.disposed || this.muted) return
      const buffer = await this.loadAudioBuffer(entry)
      if (!buffer || this.disposed || this.muted || !this.audioCtx || !this.masterGain) return
      if (!this.isEntryPlaybackCurrent(action, entry.id)) return

      const source = this.audioCtx.createBufferSource()
      const gain = this.audioCtx.createGain()
      const channel = this.resolveAudioChannel(entry, action)
      source.buffer = buffer
      source.loop = explicitLoop ?? action !== 'play_sfx'
      if (action === 'play_sfx' && source.playbackRate && typeof source.playbackRate.value === 'number') {
        const rate = resolveSfxPlaybackRate(entry.category, explicitPitch, this.sfxPitchStep++)
        if (rate !== 1) source.playbackRate.value = rate
      }
      const targetVol = Math.max(0, Math.min(1, volume))
      if (action !== 'play_sfx' && typeof gain.gain.setTargetAtTime === 'function') {
        gain.gain.setValueAtTime(0.001, this.audioCtx.currentTime)
        gain.gain.setTargetAtTime(targetVol, this.audioCtx.currentTime, 0.28)
      } else {
        gain.gain.setValueAtTime(targetVol, this.audioCtx.currentTime)
      }
      source.connect(gain)
      gain.connect(this.channelGains[channel] ?? this.masterGain)

      this.replaceActiveLoop(action, entry.id, source, gain)
      source.start(0)
    } finally {
      this.clearInFlightLoop(action, entry.id)
    }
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

  private resolveAudioFileUrl(file: string): string {
    if (file.startsWith('/')) return resolveRootRelativeWithBase(file)
    if (/^https?:\/\//i.test(file)) return file
    const rev = typeof __WS3D_ASSET_REV__ === 'string' ? __WS3D_ASSET_REV__.trim() : ''
    const base = `${this.baseUrl}/${file.replace(/^\/+/, '')}`
    return rev.length > 0 && !file.includes('?') ? `${base}?v=${rev}` : base
  }

  private handleStopAction(action: AudioTriggerEvent['action']): boolean {
    if (action === 'stop_bgm') {
      const prevId = this.bgmLoop?.id
      this.desiredBgmId = null; this.inFlightBgmId = null
      this.stopLoop(this.bgmLoop); this.bgmLoop = null; this.stopStreamingBgm()
      if (prevId) this.bufferCache.delete(prevId)
      return true
    }
    if (action === 'stop_ambient') {
      const prevId = this.ambientLoop?.id
      this.desiredAmbientId = null; this.inFlightAmbientId = null
      this.stopLoop(this.ambientLoop); this.ambientLoop = null
      if (prevId) this.bufferCache.delete(prevId)
      return true
    }
    return false
  }

  private shouldThrottleSfx(event: AudioTriggerEvent): boolean {
    if (event.action !== 'play_sfx') return false
    const lastAt = this.lastPlayedAtById.get(event.id)
    const minGap = event.bypassCooldown ? Math.min(14, this.sfxCooldownMs) : this.sfxCooldownMs
    if (lastAt !== undefined && event.timestampMs >= lastAt && event.timestampMs - lastAt < minGap) return true
    if (event.id === 'sfx_hit_impact' && event.timestampMs >= this.lastHitCritAtMs && event.timestampMs - this.lastHitCritAtMs < 45) return true
    if (event.id === 'sfx_hit_crit' || event.id.startsWith('sfx_climax_') || event.id.startsWith('sfx_boss_')) {
      this.lastHitCritAtMs = event.timestampMs
    }
    if (event.category === 'combat' && event.id !== 'sfx_hit_impact' && event.id !== 'sfx_hit_crit') {
      this.lastSkillCastSfxAtMs = event.timestampMs
    }
    return false
  }

  private resolveEntryForPlayback(id: string): AudioManifestEntry | undefined {
    const manifestEntry = this.entriesById.get(id)
    if (manifestEntry) return manifestEntry
    return id === SPECIAL_GIANG_SON_BGM_ID ? SPECIAL_GIANG_SON_ENTRY : undefined
  }

  private triggerWebAudioEntry(entry: AudioManifestEntry, event: AudioTriggerEvent): void {
    const ctx = this.ensureAudioContext()
    if (!ctx || ctx.state !== 'running') return
    if (event.action === 'play_bgm') {
      if (this.bgmLoop?.id === entry.id || this.inFlightBgmId === entry.id) return
      this.desiredBgmId = entry.id
      this.inFlightBgmId = entry.id
    } else if (event.action === 'play_ambient') {
      if (this.ambientLoop?.id === entry.id || this.inFlightAmbientId === entry.id) return
      this.desiredAmbientId = entry.id
      this.inFlightAmbientId = entry.id
    }
    if (event.action === 'play_sfx' || event.action === 'play_bgm' || event.action === 'play_ambient') {
      const vol = resolveEffectiveSfxVolume(event, this.lastSkillCastSfxAtMs)
      void this.playDecodedEntry(entry, event.action, vol, event.loop, event.pitch)
    }
  }

  private computeStreamingBgmVolume(): number {
    if (this.muted) return 0
    return Math.max(0, Math.min(1, this.masterVolume * this.channelVolumes.bgm * this.activeBgmBaseVolume * (this.transitionOpenness01 ** 2)))
  }

  private syncStreamingBgmVolume(): void {
    const audio = this.streamingBgmAudio
    if (!audio) return
    const volume = this.computeStreamingBgmVolume()
    audio.volume = volume
    audio.muted = this.muted || volume <= 0
    if (!audio.muted && volume > 0 && audio.paused && !this.streamingPlayInFlight && this.streamingBgmPlaying) {
      this.attemptStreamingPlay(audio, this.streamingPlaySeq)
    }
  }

  private clearStreamingGestureRetry(): void {
    this.removeStreamingGestureListener?.()
    this.removeStreamingGestureListener = null
  }

  private bindStreamingGestureRetry(audio: HTMLAudioElement, seq: number): void {
    this.clearStreamingGestureRetry()
    if (typeof window === 'undefined' || this.disposed) return
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    const onGesture = (): void => {
      this.clearStreamingGestureRetry()
      if (this.disposed || this.muted || seq !== this.streamingPlaySeq || this.streamingBgmAudio !== audio) return
      this.syncStreamingBgmVolume()
      this.attemptStreamingPlay(audio, seq)
    }
    for (const evt of events) window.addEventListener(evt, onGesture, { passive: true })
    this.removeStreamingGestureListener = () => {
      for (const evt of events) window.removeEventListener(evt, onGesture)
    }
  }

  private deferStreamingGesture(audio: HTMLAudioElement, seq: number): void {
    this.streamingBgmPlaying = false
    this.streamingBgmPendingStart = true
    this.lastFallbackNote = 'Streaming BGM autoplay deferred until user gesture'
    this.bindStreamingGestureRetry(audio, seq)
  }

  private isStreamingTargetActive(audio: HTMLAudioElement, seq: number): boolean {
    return !this.disposed && !this.muted && seq === this.streamingPlaySeq && this.streamingBgmAudio === audio
  }

  private finishStreamingPlay(audio: HTMLAudioElement, seq: number, ok: boolean): void {
    if (seq !== this.streamingPlaySeq) return
    this.streamingPlayInFlight = false
    if (!this.isStreamingTargetActive(audio, seq)) return
    if (ok) { this.streamingBgmPlaying = true; this.streamingBgmPendingStart = false; this.clearStreamingGestureRetry() }
    else this.deferStreamingGesture(audio, seq)
  }

  private attemptStreamingPlay(audio: HTMLAudioElement, seq: number): void {
    if (!this.isStreamingTargetActive(audio, seq) || this.streamingPlayInFlight) return
    try {
      this.streamingPlayInFlight = true
      const result = audio.play()
      if (result && typeof result.then === 'function') {
        void result.then(() => this.finishStreamingPlay(audio, seq, true), () => this.finishStreamingPlay(audio, seq, false))
        return
      }
      this.finishStreamingPlay(audio, seq, true)
    } catch { this.finishStreamingPlay(audio, seq, false) }
  }

  private startStreamingBgm(entry: AudioManifestEntry, volume: number, loop: boolean): void {
    this.activeBgmBaseVolume = clampVol(volume, 1)
    if (this.streamingBgmId === entry.id && this.streamingBgmAudio && (this.streamingBgmPlaying || this.streamingBgmPendingStart)) {
      this.desiredBgmId = entry.id
      this.streamingBgmAudio.loop = loop
      this.syncStreamingBgmVolume()
      if (!this.streamingBgmPlaying && this.streamingBgmPendingStart) this.attemptStreamingPlay(this.streamingBgmAudio, this.streamingPlaySeq)
      return
    }
    this.desiredBgmId = entry.id
    this.inFlightBgmId = null
    this.stopLoop(this.bgmLoop)
    this.bgmLoop = null
    this.stopStreamingBgm()

    const audio = this.createHtmlAudioFn(this.resolveAudioFileUrl(entry.file))
    if (!audio) {
      this.lastFallbackNote = 'HTMLAudio unavailable for streaming BGM'
      return
    }
    const seq = ++this.streamingPlaySeq
    audio.loop = loop
    audio.preload = 'auto'
    this.streamingBgmAudio = audio
    this.streamingBgmId = entry.id
    this.streamingBgmPlaying = false
    this.streamingBgmPendingStart = true
    this.syncStreamingBgmVolume()
    this.attemptStreamingPlay(audio, seq)
  }

  private stopStreamingBgm(): void {
    this.streamingPlaySeq += 1; this.streamingPlayInFlight = false; this.clearStreamingGestureRetry()
    this.streamingBgmId = null; this.streamingBgmPlaying = false; this.streamingBgmPendingStart = false
    const audio = this.streamingBgmAudio; this.streamingBgmAudio = null
    if (!audio) return
    try { audio.volume = 0; audio.muted = true; audio.pause(); audio.src = '' } catch { this.lastFallbackNote = 'Streaming BGM element already stopped' }
  }

  private async fetchAndDecodeAudio(entry: AudioManifestEntry): Promise<AudioBuffer | null> {
    if (!this.fetchFn || !this.audioCtx || this.muted) return null
    try {
      const url = this.resolveAudioFileUrl(entry.file)
      const res = await this.fetchFn(url)
      if (!res.ok) {
        this.lastFallbackNote = `Audio file HTTP ${res.status}: ${entry.file}`
        return null
      }
      const arrayBuf = await res.arrayBuffer()
      if (this.disposed || !this.audioCtx) return null
      const decoded = await this.audioCtx.decodeAudioData(arrayBuf)
      if (this.disposed) return null
      if (this.bufferCache.size >= MAX_DECODED_BUFFER_CACHE_ENTRIES && !this.bufferCache.has(entry.id)) {
        for (const cachedId of this.bufferCache.keys()) {
          if (cachedId !== this.bgmLoop?.id && cachedId !== this.ambientLoop?.id) { this.bufferCache.delete(cachedId); break }
        }
      }
      this.bufferCache.set(entry.id, decoded)
      return decoded
    } catch (err) {
      this.lastFallbackNote = err instanceof Error ? err.message : `Decode failed: ${entry.file}`
      return null
    } finally {
      this.pendingLoads.delete(entry.id)
    }
  }

  private stopLoop(loop: PlayingLoopNode | null, smoothFade = false): void {
    if (!loop) return
    try {
      const ctx = this.audioCtx
      if (smoothFade && ctx && !this.disposed && !this.muted && typeof loop.gain.gain.setTargetAtTime === 'function') {
        loop.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.22)
        loop.source.stop(ctx.currentTime + 0.72)
        return
      }
      loop.source.stop()
      loop.source.disconnect()
      loop.gain.disconnect()
    } catch {
      this.lastFallbackNote = 'Audio node already stopped'
    }
  }
}
