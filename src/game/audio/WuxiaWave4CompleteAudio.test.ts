// Unit tests for Wave 4 complete audio integration: 177-entry manifest, dynamic 3D rain/thunder,
// 12 enemy weapon/beast combat SFX, and Homestead/Six Arts/Fishing/World foley catalog routing.

import { describe, expect, it, vi } from 'vitest'
import audioManifest from '../../../public/assets/audio/audio-manifest.json'
import {
  isVerifiedKyNgoSfxId,
  playKyNgoUiSfx,
  resolveKyNgoSfxChannel,
} from '@/components/world/ky-ngo/kyNgoSfxCatalog'
import { resolveEnemyAttackAudioCue } from '@/core/world-combat/WorldCombatSkillAudioHelper'
import { COMBAT_SFX_PRELOAD_IDS } from './wuxiaCombatAudioPreload'
import { Ws3dSpatialAmbientSystem } from './Ws3dSpatialAmbientSystem'
import type { WuxiaAudioBridge } from './WuxiaAudioBridge'

interface MockGain {
  gain: { value: number; setValueAtTime: ReturnType<typeof vi.fn>; setTargetAtTime: ReturnType<typeof vi.fn> }
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}

function createMockAudioEnv() {
  const startedEntries: string[] = []
  const bedGains = new Map<string, MockGain>()
  let pendingEntry = ''

  const ctx = {
    state: 'running' as AudioContextState,
    currentTime: 2.0,
    listener: {
      positionX: { value: 0, setTargetAtTime: vi.fn() },
      positionY: { value: 0, setTargetAtTime: vi.fn() },
      positionZ: { value: 0, setTargetAtTime: vi.fn() },
      forwardX: { value: 0, setTargetAtTime: vi.fn() },
      forwardY: { value: 0, setTargetAtTime: vi.fn() },
      forwardZ: { value: -1, setTargetAtTime: vi.fn() },
      upX: { value: 0, setTargetAtTime: vi.fn() },
      upY: { value: 1, setTargetAtTime: vi.fn() },
      upZ: { value: 0, setTargetAtTime: vi.fn() },
    },
    createBufferSource: vi.fn(() => {
      const tag = pendingEntry
      return {
        buffer: null as AudioBuffer | null,
        loop: false,
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(() => {
          startedEntries.push(tag)
        }),
        stop: vi.fn(),
      }
    }),
    createGain: vi.fn(() => {
      const tag = pendingEntry
      const g: MockGain = {
        gain: {
          value: 0,
          setValueAtTime: vi.fn((v: number) => { g.gain.value = v }),
          setTargetAtTime: vi.fn((v: number) => { g.gain.value = v }),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      }
      bedGains.set(tag, g)
      return g
    }),
    createStereoPanner: vi.fn(() => ({
      pan: { value: 0, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createPanner: vi.fn(() => ({
      panningModel: 'equalpower',
      distanceModel: 'inverse',
      refDistance: 1,
      maxDistance: 20,
      rolloffFactor: 1,
      positionX: { value: 0, setTargetAtTime: vi.fn() },
      positionY: { value: 0, setTargetAtTime: vi.fn() },
      positionZ: { value: 0, setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBiquadFilter: vi.fn(() => ({
      type: 'lowpass',
      frequency: { value: 18000, setValueAtTime: vi.fn(), setTargetAtTime: vi.fn() },
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
  }

  const bus = {} as AudioNode
  const bridge = {
    getAudioContext: () => ctx as unknown as AudioContext,
    getChannelOutputNode: () => bus,
    loadEntryBufferById: vi.fn(async (id: string) => {
      pendingEntry = id
      return { duration: 16.0 } as AudioBuffer
    }),
  } as unknown as WuxiaAudioBridge

  return { bridge, startedEntries, bedGains }
}

describe('WuxiaWave4CompleteAudio', () => {
  it('registers all 6 Wave 4 DSP assets in the 177-entry manifest and preload catalog', () => {
    expect(audioManifest.totalFiles).toBe(177)
    expect(audioManifest.entries.length).toBe(177)
    const byId = new Map(audioManifest.entries.map((e) => [e.id, e]))

    expect(byId.get('env_rain_shower')?.category).toBe('ambient')
    expect(byId.get('env_rain_shower')?.channels).toBe(2)
    expect(byId.get('env_thunder_distant')?.category).toBe('ambient')
    expect(byId.get('env_thunder_distant')?.channels).toBe(2)
    expect(byId.get('ui_fishing_cast')?.category).toBe('profession')
    expect(byId.get('ui_fishing_splash')?.category).toBe('profession')
    expect(byId.get('ui_weiqi_stone')?.category).toBe('ui')
    expect(byId.get('ui_scroll_impart')?.category).toBe('ui')

    for (const id of ['ui_weiqi_stone', 'ui_scroll_impart', 'ui_fishing_cast', 'ui_fishing_splash']) {
      expect(COMBAT_SFX_PRELOAD_IDS).toContain(id)
    }
  })

  it('fades in dynamic 3D rain shower, mutes night crickets in rain, and triggers distant thunder', async () => {
    const { bridge, startedEntries, bedGains } = createMockAudioEnv()
    const sys = new Ws3dSpatialAmbientSystem(
      { zoneId: 'city_tuong_duong', isIndoor: false, bambooDensity01: 0, emitters: [] },
      () => bridge,
    )

    sys.update({
      dtSec: 0.2,
      heroX: 0,
      heroY: 0,
      heroZ: 0,
      camYawRad: 0,
      gustEnvelope01: 0.2,
      windStrength: 0.5,
      windAngleRad: 0.4,
      nightFactor: 0.9,
      activeSeason: 'summer',
      effectiveWeather: 'rain',
    })
    await Promise.resolve()
    await Promise.resolve()

    expect(startedEntries).toContain('env_rain_shower')
    expect(startedEntries).not.toContain('env_night_crickets')
    expect(bedGains.get('env_rain_shower')?.gain.value).toBeCloseTo(0.36, 2)

    // Advance past initial 8.5s thunder cooldown across 35 x 0.25s steps
    for (let i = 0; i < 36; i += 1) {
      sys.update({
        dtSec: 0.25,
        heroX: 0,
        heroY: 0,
        heroZ: 0,
        camYawRad: 0.5,
        gustEnvelope01: 0.2,
        windStrength: 0.5,
        windAngleRad: 0.4,
        nightFactor: 0.9,
        activeSeason: 'summer',
        effectiveWeather: 'rain',
      })
    }
    await Promise.resolve()
    await Promise.resolve()
    expect(startedEntries).toContain('env_thunder_distant')
    sys.dispose()
  })

  it('covers all 12 enemy weapon, ranged, and beast combat SFX cleanly across archetypes', () => {
    const emitted = new Set<string>()
    for (const seq of [0, 1, 2]) {
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'fist', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'sword', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'saber', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'spear_staff', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'dual_dagger', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', weaponQualification: 'hidden_flute', seq }).id)
      emitted.add(resolveEnemyAttackAudioCue({ kind: 'melee', spritePackId: 'beast_wolf_pack', seq }).id)
    }
    emitted.add(resolveEnemyAttackAudioCue({ kind: 'projectile' }).id)

    const expectedTwelve = [
      'q_kongfu',
      'gl_skill_empty_003',
      'gl_skill_empty_005',
      'gl_skill_single_001',
      'gl_skill_single_002',
      'gl_skill_single_003',
      'gl_skill_single_005',
      'gl_skill_both_001',
      'gl_skill_both_002',
      'fight_shoot_001',
      'gl_za001_skill001',
      'gl_za001_skill002',
    ]
    for (const sfxId of expectedTwelve) {
      expect(emitted.has(sfxId)).toBe(true)
    }
    expect(resolveEnemyAttackAudioCue({ kind: 'skill', isBoss: true }).id).toBe('sfx_boss_heavy_impact')
  })

  it('verifies all Homestead, Fishing, Weiqi, and World M3/M4/M6 foley IDs in kyNgoSfxCatalog', () => {
    const foleyIds = [
      'ui_fishing_cast',
      'ui_fishing_splash',
      'ui_weiqi_stone',
      'ui_scroll_impart',
      'ui_coin_pouch',
      'ui_consume_elixir',
      'ui_meridian_pulse',
      'ui_breakthrough_gong',
      'Cooking01',
      'Drink01',
      'Horse01',
      'IsWater01',
      'bmse_carriage01',
      'bmse_collectore01',
      'bmse_collectwood01',
      'bmse_collectherb01',
      'bmse_collectpoison01',
      'bmse_collectcloth01',
      'bmse_treasurecollect01',
      'q_blade_voice',
    ]
    const manifestIds = new Set(audioManifest.entries.map((e) => e.id))
    for (const id of foleyIds) {
      expect(isVerifiedKyNgoSfxId(id)).toBe(true)
      expect(manifestIds.has(id)).toBe(true)
    }
    expect(resolveKyNgoSfxChannel('ui_weiqi_stone')).toBe('ui')
    expect(resolveKyNgoSfxChannel('ui_scroll_impart')).toBe('ui')
    expect(resolveKyNgoSfxChannel('ui_fishing_cast')).toBe('sfx')
    expect(resolveKyNgoSfxChannel('ui_fishing_splash')).toBe('sfx')
    expect(() => playKyNgoUiSfx('ui_weiqi_stone', true)).not.toThrow()
  })
})
