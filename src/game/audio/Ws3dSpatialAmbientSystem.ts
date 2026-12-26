// Virtualized 3D WebAudio spatial emitter pool, air-absorption LP filter, and wind/night beds.

import type { Ws3dActiveSeason } from '@/game/ws3d/ws3dLivingWorldTypes'
import { resolveZoneAudioProfile } from './WorldAmbientAudioController'
import { getActiveWuxiaAudioBridge, type WuxiaAudioBridge } from './WuxiaAudioBridge'
import type { SpatialEmitterSpec, ZoneSpatialAudioLayout } from './ws3dSpatialEmitterTypes'

const THUNDER_INTERVALS_SEC = [23.5, 31.0, 20.5, 28.0] as const

export interface SpatialAmbientFrameInput {
  readonly dtSec: number
  readonly heroX: number
  readonly heroY: number
  readonly heroZ: number
  readonly camYawRad: number
  readonly gustEnvelope01: number
  readonly windStrength: number
  readonly windAngleRad: number
  readonly nightFactor: number
  readonly activeSeason: Ws3dActiveSeason
  readonly effectiveWeather?: string
}

interface ActiveSpatialVoice {
  readonly emitter: SpatialEmitterSpec
  readonly source: AudioBufferSourceNode
  readonly filter: BiquadFilterNode | null
  readonly panner: PannerNode
  readonly gain: GainNode
}

interface StereoBedNode {
  readonly entryId: string
  readonly source: AudioBufferSourceNode
  readonly stereoPan: StereoPannerNode | null
  readonly gain: GainNode
}

const MAX_ACTIVE_3D_VOICES = 8
const CULL_INTERVAL_SEC = 0.18
const NEAR_CUTOFF_HZ = 18000
const FAR_CUTOFF_HZ = 720

function setParamSmooth(param: AudioParam | undefined, value: number, now: number, tau = 0.08): void {
  if (!param) return
  if (typeof param.setTargetAtTime === 'function') param.setTargetAtTime(value, now, tau)
  else if (typeof param.setValueAtTime === 'function') param.setValueAtTime(value, now)
  else param.value = value
}

function syncAudioListener(ctx: AudioContext, x: number, y: number, z: number, yawRad: number): void {
  const listener = ctx.listener
  if (!listener) return
  const now = ctx.currentTime
  const fx = -Math.sin(yawRad)
  const fz = -Math.cos(yawRad)
  if (listener.positionX && listener.forwardX && listener.upY) {
    setParamSmooth(listener.positionX, x, now, 0.04)
    setParamSmooth(listener.positionY, y + 1.5, now, 0.04)
    setParamSmooth(listener.positionZ, z, now, 0.04)
    setParamSmooth(listener.forwardX, fx, now, 0.05)
    setParamSmooth(listener.forwardY, -0.34, now, 0.05)
    setParamSmooth(listener.forwardZ, fz, now, 0.05)
    setParamSmooth(listener.upX, 0, now, 0.05)
    setParamSmooth(listener.upY, 1, now, 0.05)
    setParamSmooth(listener.upZ, 0, now, 0.05)
  } else if (typeof listener.setPosition === 'function') {
    listener.setPosition(x, y + 1.5, z)
    listener.setOrientation?.(fx, -0.34, fz, 0, 1, 0)
  }
}

function configurePanner(panner: PannerNode, spec: SpatialEmitterSpec, now: number): void {
  panner.panningModel = 'equalpower'
  panner.distanceModel = spec.distanceModel
  panner.refDistance = spec.refDistance
  panner.maxDistance = spec.maxDistance
  panner.rolloffFactor = spec.rolloffFactor
  if (panner.positionX) {
    setParamSmooth(panner.positionX, spec.wx, now, 0.02)
    setParamSmooth(panner.positionY, spec.wy + 1.0, now, 0.02)
    setParamSmooth(panner.positionZ, spec.wz, now, 0.02)
  } else if (typeof panner.setPosition === 'function') {
    panner.setPosition(spec.wx, spec.wy + 1.0, spec.wz)
  }
}

function computeAirCutoffHz(distM: number, refM: number, maxM: number): number {
  const span = Math.max(1, maxM - refM)
  const t = Math.max(0, Math.min(1, (distM - refM) / span))
  return NEAR_CUTOFF_HZ * Math.pow(FAR_CUTOFF_HZ / NEAR_CUTOFF_HZ, t)
}

export class Ws3dSpatialAmbientSystem {
  private readonly layout: ZoneSpatialAudioLayout
  private readonly getBridge: () => WuxiaAudioBridge | null
  private readonly loopEmitters: readonly SpatialEmitterSpec[]
  private readonly bellEmitters: readonly SpatialEmitterSpec[]
  private readonly activeVoices = new Map<string, ActiveSpatialVoice>()
  private readonly inFlightVoiceIds = new Set<string>()
  private readonly beds = new Map<string, StereoBedNode>()
  private readonly inFlightBedIds = new Set<string>()
  private readonly hasStaticRainBed: boolean
  private cullAccumSec = CULL_INTERVAL_SEC
  private bellCooldownSec = 6.5
  private thunderCooldownSec = 8.5
  private thunderCycleIdx = 0
  private boundCtx: AudioContext | null = null
  private disposed = false

  constructor(layout: ZoneSpatialAudioLayout, getBridge: () => WuxiaAudioBridge | null = getActiveWuxiaAudioBridge) {
    this.layout = layout
    this.getBridge = getBridge
    this.hasStaticRainBed = resolveZoneAudioProfile(layout.zoneId).ambientId === 'RainFallMedium'
    this.loopEmitters = layout.emitters.filter((e) => !e.periodicSec)
    this.bellEmitters = layout.emitters.filter((e) => Boolean(e.periodicSec))
  }

  public getActiveVoiceCount(): number {
    return this.activeVoices.size
  }

  public getLayout(): ZoneSpatialAudioLayout {
    return this.layout
  }

  public update(input: SpatialAmbientFrameInput): void {
    if (this.disposed) return
    const bridge = this.getBridge()
    const ctx = bridge?.getAudioContext() ?? null
    const bus = bridge?.getChannelOutputNode('ambient') ?? null
    if (!bridge || !ctx || !bus || ctx.state !== 'running') {
      if (this.activeVoices.size > 0 || this.beds.size > 0) this.stopAllNodes()
      return
    }
    if (this.boundCtx && this.boundCtx !== ctx) this.stopAllNodes()
    this.boundCtx = ctx
    syncAudioListener(ctx, input.heroX, input.heroY, input.heroZ, input.camYawRad)

    const dt = Math.max(0, Math.min(0.25, input.dtSec))
    this.cullAccumSec += dt
    if (this.cullAccumSec >= CULL_INTERVAL_SEC) {
      this.cullAccumSec = 0
      this.reconcileSpatialPool(bridge, ctx, bus, input.heroX, input.heroY, input.heroZ)
      this.updateActiveVoiceFilters(ctx, input.heroX, input.heroY, input.heroZ)
    }
    this.stepPeriodicBells(bridge, ctx, bus, dt, input.heroX, input.heroY, input.heroZ)
    this.stepAtmosphericBeds(bridge, ctx, bus, dt, input)
  }

  private reconcileSpatialPool(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, hx: number, hy: number, hz: number,
  ): void {
    if (typeof ctx.createPanner !== 'function') return
    const candidates: Array<{ readonly spec: SpatialEmitterSpec; readonly score: number }> = []
    for (const spec of this.loopEmitters) {
      const dist = Math.hypot(spec.wx - hx, spec.wy - hy, spec.wz - hz)
      if (dist <= spec.maxDistance) {
        const priorityBias = spec.kind === 'waterfall' ? 0.65 : spec.kind === 'fire' || spec.kind === 'forge' ? 0.85 : 1.0
        candidates.push({ spec, score: (dist / Math.max(1, spec.refDistance)) * priorityBias })
      }
    }
    candidates.sort((a, b) => a.score - b.score)
    const keepIds = new Set<string>()
    for (let i = 0; i < candidates.length && i < MAX_ACTIVE_3D_VOICES; i += 1) {
      keepIds.add(candidates[i]!.spec.id)
    }
    for (const [id, voice] of this.activeVoices) {
      if (!keepIds.has(id)) {
        this.activeVoices.delete(id)
        this.evictVoice(ctx, voice)
      }
    }
    for (let i = 0; i < candidates.length && i < MAX_ACTIVE_3D_VOICES; i += 1) {
      const spec = candidates[i]!.spec
      if (!this.activeVoices.has(spec.id) && !this.inFlightVoiceIds.has(spec.id)) {
        void this.spawnSpatialVoice(bridge, ctx, bus, spec, i)
      }
    }
  }

  private async spawnSpatialVoice(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, spec: SpatialEmitterSpec, slotIdx: number,
  ): Promise<void> {
    this.inFlightVoiceIds.add(spec.id)
    try {
      const buffer = await bridge.loadEntryBufferById(spec.entryId)
      if (!buffer || this.disposed || this.boundCtx !== ctx || ctx.state !== 'running') return
      const source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      const panner = ctx.createPanner()
      configurePanner(panner, spec, ctx.currentTime)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, ctx.currentTime)
      setParamSmooth(gain.gain, spec.baseVolume, ctx.currentTime, 0.08)
      const filter = typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null
      if (filter) {
        filter.type = 'lowpass'
        filter.frequency.setValueAtTime(NEAR_CUTOFF_HZ, ctx.currentTime)
        source.connect(filter)
        filter.connect(panner)
      } else {
        source.connect(panner)
      }
      panner.connect(gain)
      gain.connect(bus)
      const offset = buffer.duration > 0.5 ? ((slotIdx * 2.71 + Math.abs(spec.wx) * 0.13) % buffer.duration) : 0
      source.start(0, offset)
      this.activeVoices.set(spec.id, { emitter: spec, source, filter, panner, gain })
    } finally {
      this.inFlightVoiceIds.delete(spec.id)
    }
  }

  private evictVoice(_ctx: AudioContext, voice: ActiveSpatialVoice): void {
    try { voice.source.stop() } catch { /* ignore stopped */ }
    try { voice.source.disconnect() } catch { /* ignore */ }
    try { voice.filter?.disconnect() } catch { /* ignore */ }
    try { voice.panner.disconnect() } catch { /* ignore */ }
    try { voice.gain.disconnect() } catch { /* ignore */ }
  }

  private updateActiveVoiceFilters(ctx: AudioContext, hx: number, hy: number, hz: number): void {
    const now = ctx.currentTime
    for (const voice of this.activeVoices.values()) {
      if (!voice.filter) continue
      const dist = Math.hypot(voice.emitter.wx - hx, voice.emitter.wy - hy, voice.emitter.wz - hz)
      const fc = computeAirCutoffHz(dist, voice.emitter.refDistance, voice.emitter.maxDistance)
      setParamSmooth(voice.filter.frequency, fc, now, 0.09)
    }
  }

  private stepPeriodicBells(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, dtSec: number, hx: number, hy: number, hz: number,
  ): void {
    if (this.bellEmitters.length === 0 || typeof ctx.createPanner !== 'function') return
    this.bellCooldownSec -= dtSec
    if (this.bellCooldownSec > 0) return
    let nearest: SpatialEmitterSpec | null = null
    let bestDist = Infinity
    for (const bell of this.bellEmitters) {
      const d = Math.hypot(bell.wx - hx, bell.wy - hy, bell.wz - hz)
      if (d <= bell.maxDistance && d < bestDist) { bestDist = d; nearest = bell }
    }
    this.bellCooldownSec = nearest?.periodicSec ?? 28.0
    if (!nearest) return
    const target = nearest
    void bridge.loadEntryBufferById(target.entryId).then((buf) => {
      if (!buf || this.disposed || this.boundCtx !== ctx || ctx.state !== 'running') return
      const src = ctx.createBufferSource()
      src.buffer = buf
      const panner = ctx.createPanner()
      configurePanner(panner, target, ctx.currentTime)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(target.baseVolume, ctx.currentTime)
      if (typeof ctx.createBiquadFilter === 'function') {
        const lp = ctx.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(computeAirCutoffHz(bestDist, target.refDistance, target.maxDistance), ctx.currentTime)
        src.connect(lp); lp.connect(panner)
      } else src.connect(panner)
      panner.connect(gain); gain.connect(bus)
      src.onended = () => { try { src.disconnect(); panner.disconnect(); gain.disconnect() } catch { /* ignore */ } }
      src.start(0)
    })
  }

  private stepAtmosphericBeds(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, dtSec: number, input: SpatialAmbientFrameInput,
  ): void {
    const isRain = !this.layout.isIndoor && (input.effectiveWeather === 'rain' || input.effectiveWeather === 'storm')
    const gust = this.layout.isIndoor ? 0 : Math.max(0, Math.min(1, input.gustEnvelope01))
    const windGain = gust > 0.015 ? Math.min(0.46, gust * (0.28 + 0.22 * Math.max(0.1, input.windStrength))) : 0
    const windPan = Math.max(-0.42, Math.min(0.42, Math.sin(input.windAngleRad - input.camYawRad) * 0.38))
    this.syncBedTarget(bridge, ctx, bus, 'env_wind_gust', windGain, windPan)

    const bambooGain = gust > 0.015 && this.layout.bambooDensity01 > 0.02
      ? Math.min(0.38, gust * this.layout.bambooDensity01 * 0.42)
      : 0
    this.syncBedTarget(bridge, ctx, bus, 'env_bamboo_rustle', bambooGain, -windPan * 0.5)

    const rainGain = isRain ? (this.hasStaticRainBed ? 0.14 : 0.36) : 0
    this.syncBedTarget(bridge, ctx, bus, 'env_rain_shower', rainGain, windPan * 0.35)
    this.stepDistantThunder(bridge, ctx, bus, dtSec, isRain, input.camYawRad)

    const nightActive = !this.layout.isIndoor && !isRain && input.activeSeason !== 'winter' && input.nightFactor > 0.38
    const cricketGain = nightActive ? Math.min(0.28, ((input.nightFactor - 0.38) / 0.62) * 0.28) : 0
    this.syncBedTarget(bridge, ctx, bus, 'env_night_crickets', cricketGain, 0)
  }

  private stepDistantThunder(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, dtSec: number, isRain: boolean, camYawRad: number,
  ): void {
    if (!isRain) {
      this.thunderCooldownSec = Math.max(this.thunderCooldownSec, 7.5)
      return
    }
    this.thunderCooldownSec -= dtSec
    if (this.thunderCooldownSec > 0) return
    const idx = this.thunderCycleIdx++
    this.thunderCooldownSec = THUNDER_INTERVALS_SEC[idx % THUNDER_INTERVALS_SEC.length]!
    const worldThunderBearing = (idx * 2.18) % (Math.PI * 2)
    const pan = Math.max(-0.65, Math.min(0.65, Math.sin(worldThunderBearing - camYawRad) * 0.58))
    void bridge.loadEntryBufferById('env_thunder_distant').then((buf) => {
      if (!buf || this.disposed || this.boundCtx !== ctx || ctx.state !== 'running') return
      const src = ctx.createBufferSource()
      src.buffer = buf
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.32, ctx.currentTime)
      const sp = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null
      if (sp) {
        sp.pan.setValueAtTime(pan, ctx.currentTime)
        src.connect(sp); sp.connect(gain)
      } else src.connect(gain)
      gain.connect(bus)
      src.onended = () => { try { src.disconnect(); sp?.disconnect(); gain.disconnect() } catch { /* ignore */ } }
      src.start(0)
    })
  }

  private syncBedTarget(
    bridge: WuxiaAudioBridge, ctx: AudioContext, bus: AudioNode, entryId: string, targetGain: number, pan: number,
  ): void {
    const existing = this.beds.get(entryId)
    if (existing) {
      setParamSmooth(existing.gain.gain, targetGain, ctx.currentTime, 0.14)
      if (existing.stereoPan) setParamSmooth(existing.stereoPan.pan, pan, ctx.currentTime, 0.16)
      return
    }
    if (targetGain <= 0.005 || this.inFlightBedIds.has(entryId)) return
    this.inFlightBedIds.add(entryId)
    void bridge.loadEntryBufferById(entryId).then((buf) => {
      this.inFlightBedIds.delete(entryId)
      if (!buf || this.disposed || this.boundCtx !== ctx || ctx.state !== 'running') return
      const source = ctx.createBufferSource()
      source.buffer = buf
      source.loop = true
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, ctx.currentTime)
      setParamSmooth(gain.gain, targetGain, ctx.currentTime, 0.18)
      const stereoPan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null
      if (stereoPan) {
        stereoPan.pan.setValueAtTime(pan, ctx.currentTime)
        source.connect(stereoPan); stereoPan.connect(gain)
      } else source.connect(gain)
      gain.connect(bus)
      source.start(0)
      this.beds.set(entryId, { entryId, source, stereoPan, gain })
    })
  }

  private stopAllNodes(): void {
    for (const voice of this.activeVoices.values()) {
      if (this.boundCtx) this.evictVoice(this.boundCtx, voice)
    }
    this.activeVoices.clear()
    for (const bed of this.beds.values()) {
      try { bed.source.stop() } catch { /* ignore */ }
      try { bed.source.disconnect(); bed.stereoPan?.disconnect(); bed.gain.disconnect() } catch { /* ignore */ }
    }
    this.beds.clear()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.stopAllNodes()
    this.boundCtx = null
  }
}
