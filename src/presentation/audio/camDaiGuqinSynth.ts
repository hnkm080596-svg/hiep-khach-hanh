// Pure WebAudio Guqin synthesis helpers for Cam Dai (melody pluck, muted ghost-tap thunk, tonic accompaniment).
// Mock-safe against minimal Vitest AudioContext stubs (only requires createOscillator, createGain, createBiquadFilter).

export interface GuqinMelodyPluckOptions {
  readonly freqHz: number
  readonly scaleFactor: number
  readonly sustain: boolean
  readonly vibrato: boolean
}

function createVoiceStopper(
  ctx: AudioContext,
  master: GainNode,
  oscs: readonly OscillatorNode[],
): () => void {
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    try {
      const tNow = ctx.currentTime
      master.gain.cancelScheduledValues(tNow)
      master.gain.setValueAtTime(Math.max(0.002, master.gain.value), tNow)
      master.gain.exponentialRampToValueAtTime(0.001, tNow + 0.12)
      for (const osc of oscs) osc.stop(tNow + 0.14)
    } catch {
      // Ignore already-stopped oscillator cleanup in closed contexts.
    }
  }
}

function attachOptionalVibrato(
  ctx: AudioContext,
  targetOsc: OscillatorNode,
  now: number,
  stopAt: number,
): OscillatorNode | null {
  if (!targetOsc.detune || typeof targetOsc.detune !== 'object') return null
  try {
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()
    lfo.type = 'sine'
    lfo.frequency.setValueAtTime(5.4, now)
    lfoGain.gain.setValueAtTime(9, now)
    lfo.connect(lfoGain)
    lfoGain.connect(targetOsc.detune)
    lfo.start(now)
    lfo.stop(stopAt)
    return lfo
  } catch {
    return null
  }
}

export function playGuqinMelodyPluck(ctx: AudioContext, opts: GuqinMelodyPluckOptions): () => void {
  if (opts.scaleFactor <= 0 || !Number.isFinite(opts.freqHz) || opts.freqHz <= 0) {
    return () => {}
  }
  try {
    const now = ctx.currentTime
    const filterDur = opts.sustain ? 0.88 : 0.36
    const gainDur = opts.sustain ? 1.45 : 0.5
    const stopDur = opts.sustain ? 1.48 : 0.53
    const peakGain = Math.min(0.24, Math.max(0.04, 0.22 * opts.scaleFactor))

    const fund = ctx.createOscillator()
    const over2 = ctx.createOscillator()
    const over3 = ctx.createOscillator()
    const over2Gain = ctx.createGain()
    const over3Gain = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    const master = ctx.createGain()

    fund.type = 'triangle'
    fund.frequency.setValueAtTime(opts.freqHz, now)
    over2.type = 'sine'
    over2.frequency.setValueAtTime(opts.freqHz * 2, now)
    over3.type = 'sine'
    over3.frequency.setValueAtTime(opts.freqHz * 3, now)

    over2Gain.gain.setValueAtTime(0.3, now)
    over3Gain.gain.setValueAtTime(0.14, now)
    over3Gain.gain.exponentialRampToValueAtTime(0.01, now + Math.min(0.22, gainDur))

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(4800, opts.freqHz * 7.5), now)
    filter.frequency.exponentialRampToValueAtTime(Math.max(820, opts.freqHz * 2.1), now + filterDur)

    master.gain.setValueAtTime(0.001, now)
    master.gain.linearRampToValueAtTime(peakGain, now + 0.009)
    if (opts.sustain) master.gain.exponentialRampToValueAtTime(peakGain * 0.52, now + 0.25)
    master.gain.exponentialRampToValueAtTime(0.001, now + gainDur)

    fund.connect(filter)
    over2.connect(over2Gain)
    over2Gain.connect(filter)
    over3.connect(over3Gain)
    over3Gain.connect(filter)
    filter.connect(master)
    master.connect(ctx.destination)

    const oscs: OscillatorNode[] = [fund, over2, over3]
    if (opts.vibrato) {
      const lfo = attachOptionalVibrato(ctx, fund, now, now + stopDur)
      if (lfo) oscs.push(lfo)
    }

    fund.start(now)
    over2.start(now)
    over3.start(now)
    fund.stop(now + stopDur)
    over2.stop(now + stopDur)
    over3.stop(now + stopDur)

    return createVoiceStopper(ctx, master, oscs)
  } catch {
    return () => {}
  }
}

export function playGuqinMutedThunk(ctx: AudioContext, scaleFactor: number): void {
  if (scaleFactor <= 0) return
  try {
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const filter = ctx.createBiquadFilter()
    const gain = ctx.createGain()
    const peakGain = Math.min(0.16, Math.max(0.025, 0.14 * scaleFactor))

    osc.type = 'triangle'
    osc.frequency.setValueAtTime(145, now)
    if (typeof osc.frequency.exponentialRampToValueAtTime === 'function') {
      osc.frequency.exponentialRampToValueAtTime(82, now + 0.065)
    } else {
      osc.frequency.setValueAtTime(82, now + 0.03)
    }

    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(460, now)

    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.09)
  } catch {
    // Ignore audio context errors in restricted browser environments.
  }
}
