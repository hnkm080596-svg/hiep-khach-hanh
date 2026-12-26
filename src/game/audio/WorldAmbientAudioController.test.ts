import { describe, expect, it, vi } from 'vitest'
import audioManifest from '../../../public/assets/audio/audio-manifest.json'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import {
  WORLD_ZONE_AUDIO_PROFILES,
  WorldAmbientAudioController,
  resolveSeasonalFootstepId,
  resolveStarterAmbientAccentId,
  resolveStarterTerrainFootstepId,
  resolveZoneAudioProfile,
} from './WorldAmbientAudioController'
import { WuxiaAudioBridge } from './WuxiaAudioBridge'

function makeSnapshot(overrides: {
  readonly zoneId?: string
  readonly x?: number
  readonly y?: number
  readonly isMoving?: boolean
  readonly alive?: boolean
}): WorldCombatStateSnapshot {
  return {
    snapshotTimestampMs: 1000,
    eventCursor: 1,
    zoneId: overrides.zoneId ?? 'zone_starter_courtyard',
    zoneTierIndex: 0,
    player: {
      id: 'player',
      kind: 'player',
      templateId: 'vo_mon_nam',
      spritePackId: 'vo_mon_nam_ba026',
      displayName: 'Hiep Khach',
      x: overrides.x ?? 875,
      y: overrides.y ?? 645,
      facing: 'south',
      pose: overrides.isMoving ? 'run' : 'idle',
      hp: 200,
      maxHp: 200,
      mp: 100,
      maxMp: 100,
      ward: 0,
      earthArmor: 0,
      alive: overrides.alive ?? true,
      moveSpeedPxPerSec: 215,
      isMoving: overrides.isMoving ?? false,
      isResting: false,
      isSelectedTarget: false,
      hitFlashRemainingMs: 0,
      activeSeals: [],
    },
    enemies: [],
    selectedTargetId: null,
    skillSlots: [],
    vfxEvents: [],
    audioEvents: [],
    isInCombat: false,
    autoCombatEnabled: false,
    isResting: false,
    playerRealmId: 'postnatal',
    playerSectId: null,
    combatExp: 0,
    insightCurrent: 0,
    totalInsightGained: 0,
    staminaCurrent: 480,
    staminaMax: 480,
    chuThienRemainderSeconds: 0,
    simTickCount: 10,
    simElapsedSeconds: 0.5,
  }
}

describe('WorldAmbientAudioController', () => {
  it('starts peaceful BGM and bamboo ambience on unlock and triggers terrain footsteps while walking', () => {
    const triggered: Array<{ id: string; action: string }> = []
    let activeBgmId: string | null = null
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded: true,
        webAudioAvailable: true,
        muted: false,
        masterVolume: 0.75,
        entryCount: 99,
        activeBgmId,
        activeAmbientId: 'Bamboo01',
      }),
      trigger: vi.fn((ev: { id: string; action: string }) => {
        triggered.push({ id: ev.id, action: ev.action })
        if (ev.action === 'play_bgm') activeBgmId = ev.id
      }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    ctrl.update(makeSnapshot({ x: 1345, y: 755, isMoving: true }), 200, 1200)
    ctrl.update(makeSnapshot({ x: 1355, y: 755, isMoving: true }), 200, 1400)

    expect(triggered.some((t) => t.id === 'bgm001' && t.action === 'play_bgm')).toBe(true)
    expect(triggered.some((t) => t.id === 'Bamboo01' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'ST00' && t.action === 'play_sfx')).toBe(true)
  })

  it('selects location-aware terrain footsteps and ambient accents for bridge, brook, forge, and grass', () => {
    expect(resolveStarterTerrainFootstepId(1345, 755)).toBe('ST00')
    expect(resolveStarterTerrainFootstepId(180, 500)).toBe('Grass_Audio00')
    expect(resolveStarterTerrainFootstepId(989, 691)).toBe('Road00')

    expect(resolveStarterAmbientAccentId(1340, 550, 2)).toBe('Lake01')
    expect(resolveStarterAmbientAccentId(520, 680, 2)).toBe('Burning')
    expect(resolveStarterAmbientAccentId(989, 691, 3)).toBe('wind01')
  })

  it('maps all 14 core Wuxia zones strictly to distinct verified audio-manifest IDs and switches cleanly', () => {
    const manifestIds = new Set(audioManifest.entries.map((e) => e.id))
    expect(manifestIds.size).toBe(audioManifest.totalFiles)
    expect(manifestIds.size).toBe(177)
    for (const combatSfx of [
      'sfx_boss_telegraph_amber',
      'sfx_boss_telegraph_crimson',
      'sfx_boss_phase2_baokhi',
      'sfx_boss_heavy_impact',
      'sfx_boss_break_stagger',
      'sfx_boss_defeat_gong',
      'sfx_climax_phuc_ma_con',
    ]) {
      expect(manifestIds.has(combatSfx)).toBe(true)
    }

    const liveZones = [
      'tieu_vien_gia_vien',
      'zone_starter_courtyard',
      'town_gia_hung',
      'road_so_cap_giang_nam',
      'foot_thieu_lam',
      'sect_tung_son_thieu_lam',
      'foot_vo_dang',
      'sect_vo_dang',
      'sect_cai_bang',
      'town_lac_duong',
      'road_hiem_dia_tay_nam',
      'sect_dao_hoa_dao',
      'town_hac_thuy',
      'sect_ngu_doc',
      'vo_luong_son',
      'dong_phu_vo_luong_son',
      'dao_hiep_khach',
    ] as const

    expect(Object.keys(WORLD_ZONE_AUDIO_PROFILES)).toHaveLength(17)
    for (const zoneId of liveZones) {
      expect(WORLD_ZONE_AUDIO_PROFILES[zoneId]).toBeDefined()
      const profile = resolveZoneAudioProfile(zoneId)
      expect(manifestIds.has(profile.bgmId)).toBe(true)
      expect(manifestIds.has(profile.ambientId)).toBe(true)
      expect(manifestIds.has(profile.footstepId)).toBe(true)
      for (const accent of profile.accentIds) {
        expect(manifestIds.has(accent)).toBe(true)
      }
    }

    // Verify all 3 cities, 2 roads, and 5 sects carry distinct audio tuples.
    const cityKeys = ['town_gia_hung', 'town_lac_duong', 'town_hac_thuy'].map((z) => {
      const p = resolveZoneAudioProfile(z)
      return `${p.bgmId}:${p.ambientId}:${p.footstepId}`
    })
    expect(new Set(cityKeys).size).toBe(3)
    const roadKeys = ['road_so_cap_giang_nam', 'road_hiem_dia_tay_nam'].map((z) => {
      const p = resolveZoneAudioProfile(z)
      return `${p.bgmId}:${p.ambientId}:${p.footstepId}`
    })
    expect(new Set(roadKeys).size).toBe(2)
    const sectKeys = [
      'sect_tung_son_thieu_lam',
      'sect_vo_dang',
      'sect_cai_bang',
      'sect_dao_hoa_dao',
      'sect_ngu_doc',
    ].map((z) => {
      const p = resolveZoneAudioProfile(z)
      return `${p.bgmId}:${p.ambientId}:${p.footstepId}`
    })
    expect(new Set(sectKeys).size).toBe(5)

    const triggered: Array<{ id: string; action: string }> = []
    let activeBgmId: string | null = null
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded: true,
        webAudioAvailable: true,
        muted: false,
        masterVolume: 0.75,
        entryCount: 99,
        activeBgmId,
        activeAmbientId: null,
      }),
      trigger: vi.fn((ev: { id: string; action: string }) => {
        triggered.push({ id: ev.id, action: ev.action })
        if (ev.action === 'play_bgm') activeBgmId = ev.id
      }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    ctrl.update(makeSnapshot({ zoneId: 'town_lac_duong', isMoving: true }), 200, 1000)
    ctrl.update(makeSnapshot({ zoneId: 'town_hac_thuy', isMoving: true }), 200, 1400)
    ctrl.update(makeSnapshot({ zoneId: 'road_hiem_dia_tay_nam', isMoving: true }), 200, 1800)
    ctrl.update(makeSnapshot({ zoneId: 'road_so_cap_giang_nam', isMoving: true }), 200, 2200)
    ctrl.update(makeSnapshot({ zoneId: 'sect_dao_hoa_dao', isMoving: true }), 200, 2600)
    ctrl.update(makeSnapshot({ zoneId: 'sect_dao_hoa_dao', isMoving: true }), 200, 2800)
    ctrl.update(makeSnapshot({ zoneId: 'sect_ngu_doc', isMoving: true }), 200, 3000)
    ctrl.update(makeSnapshot({ zoneId: 'sect_ngu_doc', isMoving: true }), 200, 3200)

    expect(triggered.some((t) => t.id === 'people01' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'RainFallMedium' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'ST00' && t.action === 'play_sfx')).toBe(true)
    expect(triggered.some((t) => t.id === 'waterfall01' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'dayForest' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'Grass_Audio00' && t.action === 'play_sfx')).toBe(true)
    expect(triggered.some((t) => t.id === 'ambient_Scene031' && t.action === 'play_ambient')).toBe(true)
    expect(triggered.some((t) => t.id === 'Leaves00' && t.action === 'play_sfx')).toBe(true)
    expect(triggered.some((t) => ['IsWater00', 'IsWater01'].includes(t.id) && t.action === 'play_sfx')).toBe(true)
  })

  it('guarantees zero fetches and zero trigger emissions while audio bridge is muted', async () => {
    const fetchSpy = vi.fn()
    const bridge = new WuxiaAudioBridge({
      initialMuted: true,
      fetchFn: fetchSpy as unknown as typeof fetch,
    })
    const loaded = await bridge.loadManifest()
    expect(loaded).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()

    const triggerSpy = vi.spyOn(bridge, 'trigger')
    const ctrl = new WorldAmbientAudioController(bridge)
    ctrl.onAudioUnlocked('sect_dao_hoa_dao', 1000)
    ctrl.update(makeSnapshot({ zoneId: 'sect_dao_hoa_dao', isMoving: true }), 250, 1250)
    expect(triggerSpy).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    bridge.dispose()
  })

  it('suppresses outdoor snow and autumn leaf footsteps inside interior cavern dong_phu_vo_luong_son', () => {
    expect(resolveSeasonalFootstepId('dong_phu_vo_luong_son', 0, 0, 'ST00', 'winter')).toBe('ST00')
    expect(resolveSeasonalFootstepId('dong_phu_vo_luong_son', 0, 0, 'ST00', 'autumn')).toBe('ST00')
    expect(
      resolveSeasonalFootstepId('dong_phu_vo_luong_son', 0, 0, 'ST00', 'winter', { leaf01: 0.9, snow01: 0.9 }),
    ).toBe('ST00')
    expect(resolveSeasonalFootstepId('vo_luong_son', 0, 0, 'ST00', 'winter')).toBe('Snow00')
  })

  it('switches to bgm012 override during Sat Tran and cleanly restores dong_phu_vo_luong_son bgm007 even without prior loop start and across reset()', () => {
    const bgmEvents: string[] = []
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded: true,
        webAudioAvailable: true,
        audioRunning: true,
        muted: false,
        masterVolume: 0.75,
        entryCount: 99,
        activeBgmId: null,
        activeAmbientId: null,
      }),
      trigger: vi.fn((ev: { id: string; action: string }) => {
        if (ev.action === 'play_bgm') bgmEvents.push(ev.id)
      }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    // Simulate entering dong_phu_vo_luong_son and toggling bgm012 before loopsStartedForZone is set.
    ctrl.setBgmOverride('bgm012', 1000, 'dong_phu_vo_luong_son')
    ctrl.setBgmOverride(null, 2000, 'dong_phu_vo_luong_son')
    expect(bgmEvents).toEqual(['bgm012', 'bgm007'])

    // Verify reset() clears bgmOverrideId so subsequent zone playback never stays stuck on bgm012.
    bgmEvents.length = 0
    ctrl.setBgmOverride('bgm012', 3000, 'dong_phu_vo_luong_son')
    ctrl.reset()
    ctrl.onAudioUnlocked('dong_phu_vo_luong_son', 4000)
    expect(bgmEvents).toEqual(['bgm012', 'bgm007'])
  })

  it('plays BGM at 0.56 volume, allows streaming-only BGM override, tracks getEffectiveBgmTrackId, and starts ambient once WebAudio unlocks', () => {
    const events: Array<{ id: string; action: string; volume?: number }> = []
    let audioRunning = false
    let activeBgmId: string | null = null
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded: true,
        webAudioAvailable: audioRunning,
        streamingBgmAvailable: true,
        audioRunning,
        muted: false,
        masterVolume: 0.8,
        entryCount: 99,
        activeBgmId,
        activeAmbientId: null,
      }),
      trigger: vi.fn((ev: { id: string; action: string; volume?: number }) => {
        events.push({ id: ev.id, action: ev.action, volume: ev.volume })
        if (ev.action === 'play_bgm') activeBgmId = ev.id
      }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    expect(ctrl.getEffectiveBgmTrackId('zone_starter_courtyard')).toBe('bgm001')

    // Even before WebAudio is running, streaming BGM starts at 0.56 volume without losing future ambient unlock.
    ctrl.update(makeSnapshot({ zoneId: 'zone_starter_courtyard', isMoving: false }), 16, 1000)
    expect(events).toEqual([{ id: 'bgm001', action: 'play_bgm', volume: 0.56 }])

    // Once WebAudio resumes, ambient loop starts without redundantly restarting BGM.
    audioRunning = true
    ctrl.onAudioUnlocked('zone_starter_courtyard', 1100)
    expect(events).toEqual([
      { id: 'bgm001', action: 'play_bgm', volume: 0.56 },
      { id: 'Bamboo01', action: 'play_ambient', volume: 0.2 },
    ])

    ctrl.setBgmOverride('giang_son_huu_mong', 1200, 'zone_starter_courtyard')
    expect(ctrl.getEffectiveBgmTrackId('zone_starter_courtyard')).toBe('giang_son_huu_mong')
    expect(events.at(-1)).toEqual({ id: 'giang_son_huu_mong', action: 'play_bgm', volume: 0.56 })

    ctrl.setBgmOverride(null, 1300, 'zone_starter_courtyard')
    expect(ctrl.getEffectiveBgmTrackId('zone_starter_courtyard')).toBe('bgm001')
  })

  it('switches cleanly from pre-manifest giang_son_huu_mong back to zone BGM once manifest loads after deferred setBgmOverride(null)', () => {
    let manifestLoaded = false
    let activeBgmId: string | null = null
    const events: string[] = []
    const fakeBridge = {
      getStatus: () => ({
        manifestLoaded,
        webAudioAvailable: false,
        streamingBgmAvailable: true,
        audioRunning: false,
        muted: false,
        masterVolume: 0.8,
        entryCount: manifestLoaded ? 99 : 0,
        activeBgmId,
        activeAmbientId: null,
      }),
      trigger: vi.fn((ev: { id: string; action: string }) => {
        if (ev.action === 'play_bgm') {
          activeBgmId = ev.id
          events.push(ev.id)
        }
      }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(fakeBridge)
    ctrl.setBgmOverride('giang_son_huu_mong', 1000, 'zone_starter_courtyard')
    expect(activeBgmId).toBe('giang_son_huu_mong')

    // Clearing override before manifest loads defers cleanly; once manifest loads, onAudioUnlocked switches to bgm001.
    ctrl.setBgmOverride(null, 1100, 'zone_starter_courtyard')
    expect(activeBgmId).toBe('giang_son_huu_mong')

    manifestLoaded = true
    ctrl.onAudioUnlocked('zone_starter_courtyard', 1200)
    expect(activeBgmId).toBe('bgm001')
    expect(events).toEqual(['giang_son_huu_mong', 'bgm001'])
  })
})
