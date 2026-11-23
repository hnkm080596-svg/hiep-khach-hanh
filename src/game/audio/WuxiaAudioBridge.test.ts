import { describe, expect, it, vi } from 'vitest'
import { WuxiaAudioBridge } from './WuxiaAudioBridge'

const SAMPLE_MANIFEST = {
  schemaVersion: '1.0.0-wuxia-audio-m1',
  totalFiles: 2,
  categories: {
    ambient: 0,
    bgm: 1,
    combat: 1,
    footstep: 0,
    profession: 0,
    ui: 0,
  },
  entries: [
    {
      id: 'bgm001',
      category: 'bgm',
      file: 'bgm/bgm001.wav',
      format: 'wav',
      bytes: 1024,
      source: 'test:bgm001.wav',
      channels: 2,
      sampleRateHz: 44100,
      durationSec: 10,
    },
    {
      id: 'q_hit',
      category: 'combat',
      file: 'combat/q_hit.wav',
      format: 'wav',
      bytes: 512,
      source: 'test:q_hit.wav',
      channels: 2,
      sampleRateHz: 44100,
      durationSec: 0.34,
    },
  ],
}

describe('WuxiaAudioBridge', () => {
  it('loads 1.0.0-wuxia-audio-m1 manifest and plays events when AudioContext is running', async () => {
    const started: string[] = []
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('audio-manifest.json')) {
        return { ok: true, status: 200, json: async () => SAMPLE_MANIFEST }
      }
      return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) }
    })

    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: () => ({
        gain: { setValueAtTime: vi.fn(() => undefined) },
        connect: vi.fn(() => undefined),
        disconnect: vi.fn(() => undefined),
      }),
      createBufferSource: () => ({
        buffer: null,
        loop: false,
        connect: vi.fn(() => undefined),
        disconnect: vi.fn(() => undefined),
        start: vi.fn(() => started.push('started')),
        stop: vi.fn(() => undefined),
      }),
      decodeAudioData: vi.fn(async () => ({ duration: 0.34 }) as AudioBuffer),
    } as unknown as AudioContext

    const bridge = new WuxiaAudioBridge({
      fetchFn: fetchMock as unknown as typeof fetch,
      createAudioContext: () => fakeCtx,
      sfxCooldownMs: 50,
    })

    expect(await bridge.loadManifest()).toBe(true)
    expect(bridge.getEntry('q_hit')?.file).toBe('combat/q_hit.wav')
    expect(await bridge.unlock()).toBe(true)

    bridge.consumeEvents([
      { id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 100 },
      { id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 110 },
      { id: 'bgm001', category: 'bgm', action: 'play_bgm', timestampMs: 120 },
    ])

    await new Promise((r) => setTimeout(r, 15))
    expect(started.length).toBe(2)
    bridge.setMasterVolume(0.5)
    expect(bridge.getStatus().masterVolume).toBe(0.5)
    bridge.dispose()
  })

  it('degrades gracefully to silence when muted or when WebAudio/manifest is unavailable', async () => {
    const fetchSpy = vi.fn(async () => ({ ok: false, status: 404 }))
    const mutedBridge = new WuxiaAudioBridge({
      fetchFn: fetchSpy as unknown as typeof fetch,
      createAudioContext: () => null,
      initialMuted: true,
    })

    expect(await mutedBridge.loadManifest()).toBe(false)
    mutedBridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 10 })
    expect(fetchSpy).not.toHaveBeenCalled()

    mutedBridge.setMuted(false)
    expect(await mutedBridge.loadManifest()).toBe(false)
    expect(mutedBridge.getStatus().manifestLoaded).toBe(false)
    mutedBridge.dispose()
  })
})
