import { describe, expect, it, vi } from 'vitest'
import audioManifestJson from '../../../public/assets/audio/audio-manifest.json'
import { wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import { STATIC_V3_MARTIAL_SKILLS_BY_ID } from '@/data/xinfa/v3MartialSkillsCatalog'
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

  it('deduplicates concurrent play_bgm calls while a large audio file downloads so zero WebAudio nodes leak', async () => {
    let resolveArrayBuf!: (buf: ArrayBuffer) => void
    const pendingArrayBuf = new Promise<ArrayBuffer>((resolve) => {
      resolveArrayBuf = resolve
    })
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('audio-manifest.json')) {
        return { ok: true, status: 200, json: async () => SAMPLE_MANIFEST }
      }
      return { ok: true, status: 200, arrayBuffer: () => pendingArrayBuf }
    })

    let sourceAllocations = 0
    let gainAllocations = 0
    let startedCount = 0
    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: () => {
        gainAllocations += 1
        return {
          gain: { setValueAtTime: vi.fn(() => undefined) },
          connect: vi.fn(() => undefined),
          disconnect: vi.fn(() => undefined),
        }
      },
      createBufferSource: () => {
        sourceAllocations += 1
        return {
          buffer: null,
          loop: false,
          connect: vi.fn(() => undefined),
          disconnect: vi.fn(() => undefined),
          start: vi.fn(() => { startedCount += 1 }),
          stop: vi.fn(() => undefined),
        }
      },
      decodeAudioData: vi.fn(async () => ({ duration: 10 }) as AudioBuffer),
    } as unknown as AudioContext

    const bridge = new WuxiaAudioBridge({
      fetchFn: fetchMock as unknown as typeof fetch,
      createAudioContext: () => fakeCtx,
    })
    expect(await bridge.loadManifest()).toBe(true)
    expect(await bridge.unlock()).toBe(true)
    const baselineGains = gainAllocations

    // Simulate 60Hz ticks firing play_bgm repeatedly while bgm001.wav is still downloading over WAN.
    for (let i = 0; i < 60; i += 1) {
      bridge.trigger({ id: 'bgm001', category: 'bgm', action: 'play_bgm', timestampMs: 1000 + i * 16 })
    }
    expect(bridge.getStatus().pendingBgmId).toBe('bgm001')

    resolveArrayBuf(new ArrayBuffer(8))
    await new Promise((r) => setTimeout(r, 20))

    expect(sourceAllocations).toBe(1)
    expect(gainAllocations - baselineGains).toBe(1)
    expect(startedCount).toBe(1)
    expect(bridge.getStatus().activeBgmId).toBe('bgm001')
    expect(bridge.getStatus().pendingBgmId).toBeNull()
    bridge.dispose()
  })

  it('maps all 33 v3.4 martial skills to weapon-appropriate manifest SFX (zero gl_skill_empty_001) and varies rapid combat pitch subtly', async () => {
    const parsed = wuxiaAudioManifestM1Schema.parse(audioManifestJson)
    const validIds = new Set(parsed.entries.map((e) => e.id))

    const allSkills = [...STATIC_V3_MARTIAL_SKILLS_BY_ID.values()]
    expect(allSkills.length).toBeGreaterThanOrEqual(33)
    for (const entry of allSkills) {
      const def = entry.combatSkillDef
      if (!def) continue
      expect(def.audioId, `${entry.skillId} missing audioId`).toBeTruthy()
      expect(def.audioId, `${entry.skillId} must not use slow gl_skill_empty_001`).not.toBe('gl_skill_empty_001')
      expect(validIds.has(def.audioId!), `${entry.skillId} audioId ${def.audioId} missing in audio-manifest.json`).toBe(true)
    }

    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_quyen_phap')?.combatSkillDef?.audioId).toBe('sfx_fist_strike')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_dao_phap')?.combatSkillDef?.audioId).toBe('sfx_saber_cleave')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_con_phap')?.combatSkillDef?.audioId).toBe('sfx_staff_sweep')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_kiem_phap')?.combatSkillDef?.audioId).toBe('sfx_sword_slash')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_am_khi')?.combatSkillDef?.audioId).toBe('sfx_dart_throw')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_basic_tieu_phap')?.combatSkillDef?.audioId).toBe('sfx_flute_wave')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_huyen_am_tieu_phap')?.combatSkillDef?.audioId).toBe('sfx_flute_homing_chord')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_that_luat_doan_hon_tieu')?.combatSkillDef?.audioId).toBe('sfx_flute_seven_note')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_bich_hai_trieu_sinh_khuc')?.combatSkillDef?.audioId).toBe('sfx_flute_tide_wave')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_huyen_hu_diem_huyet')?.combatSkillDef?.audioId).toBe('sfx_brush_ink_sweep')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_ngan_cau_thiet_hoach')?.combatSkillDef?.audioId).toBe('sfx_brush_iron_stroke')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vo_dang_y_thien_do_long_cong')?.combatSkillDef?.audioId).toBe('sfx_brush_glyph_drop')
    for (const climaxId of [
      'sfx_climax_buddha_palm',
      'sfx_climax_phuc_ma_con',
      'sfx_climax_tinh_viem',
      'sfx_climax_toai_mach',
      'sfx_climax_bac_dau',
      'sfx_climax_taiji_chime',
      'sfx_climax_bich_hai',
    ]) {
      expect(validIds.has(climaxId), `Missing synthesized climax SFX ${climaxId} in audio-manifest.json`).toBe(true)
    }
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('vd_chan_vo_that_tiet_kiem')?.combatSkillDef?.audioId).toBe('sfx_sword_qi_fly')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('thieu_lam_ban_nhuoc_chuong')?.combatSkillDef?.audioId).toBe('sfx_palm_sky_drop')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('tl_nhat_vi_do_giang')?.combatSkillDef?.audioId).toBe('sfx_qinggong_water_step')
    expect(STATIC_V3_MARTIAL_SKILLS_BY_ID.get('skill_gh_lang_ba_vi_bo')?.combatSkillDef?.audioId).toBe('sfx_qinggong_lang_ba')

    // Subtle playbackRate variation, explicit multi-beat pitch + bypassCooldown, and sfx_hit_impact ducking.
    const rates: number[] = []
    const gains: number[] = []
    const playedIds: string[] = []
    let compressorCreated = false
    const richManifest = {
      ...SAMPLE_MANIFEST,
      totalFiles: 5,
      categories: { ...SAMPLE_MANIFEST.categories, combat: 4 },
      entries: [
        ...SAMPLE_MANIFEST.entries,
        { id: 'sfx_hit_impact', category: 'combat', file: 'combat/sfx_hit_impact.wav', format: 'wav', bytes: 512, source: 'test:impact', channels: 2, sampleRateHz: 44100, durationSec: 0.15 },
        { id: 'sfx_hit_crit', category: 'combat', file: 'combat/sfx_hit_crit.wav', format: 'wav', bytes: 512, source: 'test:crit', channels: 2, sampleRateHz: 44100, durationSec: 0.25 },
        { id: 'sfx_climax_buddha_palm', category: 'combat', file: 'combat/sfx_climax_buddha_palm.wav', format: 'wav', bytes: 512, source: 'test:climax', channels: 2, sampleRateHz: 44100, durationSec: 0.55 },
      ],
    }
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('audio-manifest.json')
        ? { ok: true, status: 200, json: async () => richManifest }
        : { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) },
    )
    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: () => ({
        gain: { setValueAtTime: vi.fn((v: number) => gains.push(v)) },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }),
      createDynamicsCompressor: () => {
        compressorCreated = true
        const p = () => ({ setValueAtTime: vi.fn() })
        return { threshold: p(), knee: p(), ratio: p(), attack: p(), release: p(), connect: vi.fn(), disconnect: vi.fn() }
      },
      createBufferSource: () => {
        const rate = { value: 1 }
        const src = {
          buffer: null as { id?: string } | null,
          loop: false,
          playbackRate: rate,
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(() => { rates.push(rate.value); if (src.buffer?.id) playedIds.push(src.buffer.id) }),
          stop: vi.fn(),
        }
        return src
      },
      decodeAudioData: vi.fn(async () => ({ duration: 0.25 }) as AudioBuffer),
    } as unknown as AudioContext
    const bridge = new WuxiaAudioBridge({ fetchFn: fetchMock as unknown as typeof fetch, createAudioContext: () => fakeCtx, sfxCooldownMs: 60 })
    expect(await bridge.loadManifest()).toBe(true)
    expect(await bridge.unlock()).toBe(true)
    expect(compressorCreated).toBe(true)
    bridge.consumeEvents([
      { id: 'sfx_hit_impact', category: 'combat', action: 'play_sfx', timestampMs: 100 },
      { id: 'sfx_hit_crit', category: 'combat', action: 'play_sfx', timestampMs: 100 },
    ])
    bridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 200 })
    // Multi-beat pulse within 35ms (< 60ms sfxCooldownMs) plays cleanly with bypassCooldown + explicit pitch!
    bridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', pitch: 1.15, bypassCooldown: true, timestampMs: 235 })
    // Climax audio in the same batch AND across adjacent frames (<45ms) supersedes generic sfx_hit_impact cleanly.
    bridge.consumeEvents([
      { id: 'sfx_hit_impact', category: 'combat', action: 'play_sfx', timestampMs: 300 },
      { id: 'sfx_climax_buddha_palm', category: 'combat', action: 'play_sfx', timestampMs: 300 },
    ])
    bridge.trigger({ id: 'sfx_hit_impact', category: 'combat', action: 'play_sfx', timestampMs: 320 })
    // sfx_hit_impact arriving right after a combat skill SFX (<48ms) is ducked by 0.68x so skill timbre leads.
    const gainCountBeforeDuck = gains.length
    bridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 500 })
    bridge.trigger({ id: 'sfx_hit_impact', category: 'combat', action: 'play_sfx', volume: 0.62, timestampMs: 520 })
    await new Promise((r) => setTimeout(r, 15))
    expect(rates).toHaveLength(6)
    expect(rates[2]!).toBeGreaterThan(1.13)
    expect(gains.slice(gainCountBeforeDuck).some((g) => Math.abs(g - 0.62 * 0.68) < 1e-4)).toBe(true)
    bridge.dispose()
  })

  it('evicts superseded BGM buffer from memory when switching to a new zone track', async () => {
    const twoBgmManifest = {
      ...SAMPLE_MANIFEST,
      totalFiles: 2,
      categories: { ...SAMPLE_MANIFEST.categories, bgm: 2, combat: 0 },
      entries: [
        SAMPLE_MANIFEST.entries[0]!,
        { ...SAMPLE_MANIFEST.entries[0]!, id: 'bgm002', file: 'bgm/bgm002.mp3', format: 'mp3' },
      ],
    }
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('audio-manifest.json')
        ? { ok: true, status: 200, json: async () => twoBgmManifest }
        : { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) },
    )
    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: () => ({ gain: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => ({ buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
      decodeAudioData: vi.fn(async () => ({ duration: 10 }) as AudioBuffer),
    } as unknown as AudioContext
    const bridge = new WuxiaAudioBridge({ fetchFn: fetchMock as unknown as typeof fetch, createAudioContext: () => fakeCtx })
    expect(await bridge.loadManifest()).toBe(true)
    expect(await bridge.unlock()).toBe(true)

    bridge.trigger({ id: 'bgm001', category: 'bgm', action: 'play_bgm', timestampMs: 100 })
    await new Promise((r) => setTimeout(r, 15))
    expect(fetchMock).toHaveBeenCalledTimes(2)

    bridge.trigger({ id: 'bgm002', category: 'bgm', action: 'play_bgm', timestampMs: 200 })
    await new Promise((r) => setTimeout(r, 15))
    expect(fetchMock).toHaveBeenCalledTimes(3)

    // Returning to bgm001 must re-fetch because old loop buffer was evicted to save RAM.
    bridge.trigger({ id: 'bgm001', category: 'bgm', action: 'play_bgm', timestampMs: 300 })
    await new Promise((r) => setTimeout(r, 15))
    expect(fetchMock).toHaveBeenCalledTimes(4)
    bridge.dispose()
  })

  it('streams manifest BGM and giang_son_huu_mong via HTMLAudioElement with dynamic volume, gesture retry, and clean stop/dispose', async () => {
    interface FakeHtmlAudio {
      src: string
      loop: boolean
      preload: string
      volume: number
      muted: boolean
      paused: boolean
      playCalls: number
      pauseCalls: number
      play: () => Promise<void>
      pause: () => void
    }
    const created: FakeHtmlAudio[] = []
    let rejectFirstPlay = true
    const listeners = new Map<string, Set<EventListener>>()
    const origWindow = globalThis.window
    const mockWindow = {
      addEventListener: (type: string, fn: EventListener) => {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(fn)
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn)
      },
    }
    vi.stubGlobal('window', mockWindow)

    try {
      const bridge = new WuxiaAudioBridge({
        preferStreamingBgm: true,
        initialMasterVolume: 0.8,
        initialChannelVolumes: { bgm: 0.5 },
        createAudioContext: () => null,
        createHtmlAudio: (src: string) => {
          const el: FakeHtmlAudio = {
            src,
            loop: false,
            preload: '',
            volume: 1,
            muted: false,
            paused: true,
            playCalls: 0,
            pauseCalls: 0,
            play: async () => {
              el.playCalls += 1
              if (rejectFirstPlay) {
                rejectFirstPlay = false
                throw new Error('NotAllowedError')
              }
              el.paused = false
            },
            pause: () => {
              el.paused = true
              el.pauseCalls += 1
            },
          }
          created.push(el)
          return el as unknown as HTMLAudioElement
        },
      })

      expect(bridge.getStatus().streamingBgmAvailable).toBe(true)
      // Plays giang_son_huu_mong directly even before loadManifest() completes, and recovers on first gesture.
      bridge.trigger({
        id: 'giang_son_huu_mong',
        category: 'bgm',
        action: 'play_bgm',
        volume: 0.56,
        loop: true,
        timestampMs: 100,
      })
      await new Promise((r) => setTimeout(r, 10))
      expect(created).toHaveLength(1)
      expect(created[0]!.src).toBe('/assets/music/giang-son-huu-mong.mp3')
      expect(created[0]!.volume).toBeCloseTo(0.8 * 0.5 * 0.56, 4)
      expect(bridge.getStatus().activeBgmId).toBeNull()
      expect(bridge.getStatus().pendingBgmId).toBe('giang_son_huu_mong')

      // Trigger first pointerdown gesture -> retries play and clears gesture listeners.
      for (const fn of [...(listeners.get('pointerdown') ?? [])]) fn(new Event('pointerdown'))
      await new Promise((r) => setTimeout(r, 10))
      expect(created[0]!.paused).toBe(false)
      expect(bridge.getStatus().activeBgmId).toBe('giang_son_huu_mong')
      expect(bridge.getStatus().pendingBgmId).toBeNull()
      expect(listeners.get('pointerdown')?.size ?? 0).toBe(0)

      // Dynamic volume recalculation across master, channel, applyAudioPreferences, and mute.
      bridge.setMasterVolume(0.5)
      expect(created[0]!.volume).toBeCloseTo(0.5 * 0.5 * 0.56, 4)
      bridge.setChannelVolume('bgm', 1)
      expect(created[0]!.volume).toBeCloseTo(0.5 * 1 * 0.56, 4)
      bridge.applyAudioPreferences({
        enabled: true,
        masterVolume: 0.9,
        musicVolume: 0.8,
        effectiveMusicVolume: 0,
        ambientVolume: 0.5,
        sfxVolume: 0.7,
        uiVolume: 0.7,
      })
      expect(created[0]!.volume).toBe(0)
      expect(created[0]!.muted).toBe(true)

      bridge.trigger({ id: 'stop_bgm', category: 'bgm', action: 'stop_bgm', timestampMs: 200 })
      expect(created[0]!.paused).toBe(true)
      expect(created[0]!.src).toBe('')
      expect(bridge.getStatus().activeBgmId).toBeNull()

      bridge.trigger({ id: 'giang_son_huu_mong', category: 'bgm', action: 'play_bgm', volume: 0.5, timestampMs: 300 })
      await new Promise((r) => setTimeout(r, 10))
      expect(created).toHaveLength(2)
      bridge.dispose()
      expect(created[1]!.paused).toBe(true)
      expect(created[1]!.src).toBe('')
    } finally {
      vi.stubGlobal('window', origWindow)
    }
  })

  it('deduplicates concurrent unlock + gesture streaming play() calls, retries pending same-track trigger, and resumes paused unmute', async () => {
    interface FakeEl {
      src: string
      loop: boolean
      preload: string
      volume: number
      muted: boolean
      paused: boolean
      playCalls: number
      play: () => Promise<void>
      pause: () => void
    }
    const created: FakeEl[] = []
    let rejectNext = true
    const deferredResolvers: Array<() => void> = []
    const bridge = new WuxiaAudioBridge({
      preferStreamingBgm: true,
      createAudioContext: () => null,
      createHtmlAudio: (src) => {
        const el: FakeEl = {
          src,
          loop: false,
          preload: '',
          volume: 1,
          muted: false,
          paused: true,
          playCalls: 0,
          play: () => {
            el.playCalls += 1
            if (rejectNext) {
              rejectNext = false
              return Promise.reject(new Error('NotAllowedError'))
            }
            return new Promise<void>((res) => {
              deferredResolvers.push(() => {
                el.paused = false
                res()
              })
            })
          },
          pause: () => {
            el.paused = true
          },
        }
        created.push(el)
        return el as unknown as HTMLAudioElement
      },
    })

    // First play rejects -> pending start.
    bridge.trigger({ id: 'giang_son_huu_mong', category: 'bgm', action: 'play_bgm', volume: 0.56, timestampMs: 10 })
    await new Promise((r) => setTimeout(r, 10))
    expect(created[0]!.playCalls).toBe(1)
    expect(bridge.getStatus().pendingBgmId).toBe('giang_son_huu_mong')

    // Re-triggering same pending track AND calling unlock() concurrently fires only 1 play() while in flight.
    bridge.trigger({ id: 'giang_son_huu_mong', category: 'bgm', action: 'play_bgm', volume: 0.56, timestampMs: 20 })
    void bridge.unlock()
    expect(created[0]!.playCalls).toBe(2)

    deferredResolvers.shift()?.()
    await new Promise((r) => setTimeout(r, 10))
    expect(bridge.getStatus().activeBgmId).toBe('giang_son_huu_mong')
    expect(bridge.getStatus().pendingBgmId).toBeNull()

    // Simulate browser auto-pausing on unmute when channel was 0 -> restoring volume resumes play().
    bridge.setChannelVolume('bgm', 0)
    created[0]!.paused = true
    bridge.setChannelVolume('bgm', 0.8)
    expect(created[0]!.playCalls).toBe(3)
    deferredResolvers.shift()?.()
    await new Promise((r) => setTimeout(r, 10))
    expect(created[0]!.paused).toBe(false)
    bridge.dispose()
  })

  it('recovers SFX playback across backwards timestampMs jumps and routes/cancels Ky Ngo SFX sequences cleanly', async () => {
    const {
      cancelPendingKyNgoSfxSequence,
      playKyNgoSfxSequence,
      resolveKyNgoSfxChannel,
    } = await import('@/components/world/ky-ngo/kyNgoSfxCatalog')

    expect(resolveKyNgoSfxChannel('uise_common_reward01')).toBe('ui')
    expect(resolveKyNgoSfxChannel('Drink01')).toBe('sfx')
    expect(resolveKyNgoSfxChannel('wind01')).toBe('sfx')

    let starts = 0
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('audio-manifest.json')
        ? { ok: true, status: 200, json: async () => SAMPLE_MANIFEST }
        : { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(8) },
    )
    const fakeCtx = {
      state: 'running',
      currentTime: 0,
      destination: {},
      resume: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
      createGain: () => ({ gain: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
      createBufferSource: () => ({
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(() => { starts += 1 }),
        stop: vi.fn(),
      }),
      decodeAudioData: vi.fn(async () => ({ duration: 0.2 }) as AudioBuffer),
    } as unknown as AudioContext

    const bridge = new WuxiaAudioBridge({
      fetchFn: fetchMock as unknown as typeof fetch,
      createAudioContext: () => fakeCtx,
      sfxCooldownMs: 120,
    })
    expect(await bridge.loadManifest()).toBe(true)
    expect(await bridge.unlock()).toBe(true)

    // Wall-clock timestamp (e.g. Date.now()) followed by small simulation clock timestamp must NOT lock out SFX.
    bridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 1_700_000_000_000 })
    await new Promise((r) => setTimeout(r, 15))
    expect(starts).toBe(1)

    bridge.trigger({ id: 'q_hit', category: 'combat', action: 'play_sfx', timestampMs: 250 })
    await new Promise((r) => setTimeout(r, 15))
    expect(starts).toBe(2)

    // Delayed sequence timers cancel cleanly on modal close without firing late SFX.
    vi.useFakeTimers()
    try {
      playKyNgoSfxSequence(['q_hit', 'q_hit', 'q_hit'], false)
      cancelPendingKyNgoSfxSequence()
      vi.advanceTimersByTime(600)
    } finally {
      vi.useRealTimers()
    }
    bridge.dispose()
  })
})
