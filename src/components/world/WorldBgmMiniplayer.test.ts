// @vitest-environment jsdom
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import { createApp, h, nextTick, reactive, type Component } from 'vue'
import { createI18n } from 'vue-i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimeAuthority } from '@/core/idle/TimeAuthority'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { DU_TIEN_DAO_ZONE_DEF } from '@/data/maps/duTienDaoZoneManifest'
import { STARTER_ZONE_DEF, STARTER_ZONE_GROUND_MANIFEST } from '@/data/maps/starterZoneManifest'
import type { MountedPhaserHost } from '@/game/PhaserHost'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dWorldHost } from '@/game/ws3d/Ws3dWorldHost'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import CamDaiMinigameModal from './homestead/CamDaiMinigameModal.vue'
import IslandStationModal from './IslandStationModal.vue'
import { createWorldKyNgoController } from './useWorldKyNgoController'
import WorldBgmMiniplayer from './WorldBgmMiniplayer.vue'
import WorldTopLeftDock from './WorldTopLeftDock.vue'

function buildI18n(withTrack1Keys: boolean) {
  const viMsg = structuredClone(viLocale) as Record<string, unknown>
  const enMsg = structuredClone(en) as Record<string, unknown>
  if (withTrack1Keys) {
    const hudVi = viMsg.hud as Record<string, unknown>
    const hudEn = enMsg.hud as Record<string, unknown>
    hudVi.bgmPlayer = {
      title: 'Cầm Phổ Nhạc Nền',
      zoneDefault: 'Mặc Định Theo Khu Vực',
      themeSong: 'Giang Sơn Hữu Mộng',
      muteBgm: 'Tắt Nhạc Nền',
      unmuteBgm: 'Mở Nhạc Nền',
      lockedHint: 'Đàn ở Cầm Đài để mở',
      unlockedCount: '{unlocked}/{total}',
      nowPlayingPrefix: 'Đang phát:',
      zoneTrackNames: {
        bgm001: 'Bình Sa Lạc Nhạn',
        bgm002: 'Tiếu Ngạo Thanh Phong',
        bgm004: 'Bích Thủy Tùng Đào',
        bgm007: 'Dạ Vũ Độc Chước',
        bgm012: 'Giang Hồ Tàn Ảnh',
        giang_son_huu_mong: 'Giang Sơn Hữu Mộng',
      },
    }
    hudEn.bgmPlayer = {
      title: 'Jianghu BGM',
      zoneDefault: 'Zone Default',
      themeSong: 'Giang Son Huu Mong',
      muteBgm: 'Mute BGM',
      unmuteBgm: 'Unmute BGM',
      lockedHint: 'Play at Zither Pavilion to unlock',
      unlockedCount: '{unlocked}/{total}',
      nowPlayingPrefix: 'Now playing:',
      zoneTrackNames: {
        bgm001: 'Wild Geese on the Sandbank',
        bgm002: 'Carefree Mountain Breeze',
        bgm004: 'Emerald Waters and Pines',
        bgm007: 'Solitary Rain at Night',
        bgm012: 'Wandering Jianghu Echo',
        giang_son_huu_mong: 'Giang Son Huu Mong',
      },
    }
  } else {
    delete (viMsg.hud as Record<string, unknown>).bgmPlayer
    delete (enMsg.hud as Record<string, unknown>).bgmPlayer
  }
  return createI18n({
    legacy: false,
    locale: 'vi',
    fallbackLocale: 'en',
    messages: {
      vi: viMsg as typeof viLocale,
      en: enMsg as typeof en,
    },
  })
}

function mountComp(
  component: Component,
  propsObj: Record<string, unknown>,
  opts: { readonly withPinia?: boolean; readonly pinia?: Pinia; readonly withTrack1Keys?: boolean } = {},
) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const state = reactive(propsObj)
  const app = createApp({ render: () => h(component, state) }).use(buildI18n(opts.withTrack1Keys ?? true))
  if (opts.pinia) {
    app.use(opts.pinia)
  } else if (opts.withPinia) {
    const pinia = createPinia()
    setActivePinia(pinia)
    app.use(pinia)
  }
  app.mount(host)
  return {
    host,
    state,
    unmount: () => {
      app.unmount()
      host.remove()
    },
  }
}

describe('WorldBgmMiniplayer, WorldTopLeftDock BGM Controls, and authSettingsStore BGM State', () => {
  it('renders WorldBgmMiniplayer compact bar + expandable drawer with locked/unlocked tracks and 0 intlify warnings', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const selected: Array<string | null> = []
    let muteClicks = 0

    const mounted = mountComp(WorldBgmMiniplayer, {
      effectiveTrackId: 'bgm012',
      selectedBgmTrackId: null,
      unlockedBgmTrackIds: ['bgm001', 'bgm004'],
      bgmMuted: false,
      onSelectBgmTrack: (trackId: string | null) => selected.push(trackId),
      onToggleBgmMute: () => { muteClicks += 1 },
    })

    expect(mounted.host.querySelector('[data-testid="world-bgm-miniplayer"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="world-bgm-track-name"]')?.textContent?.trim()).toBe('Giang Hồ Tàn Ảnh')
    expect(mounted.host.querySelector('[data-testid="world-bgm-popover"]')).toBeNull()

    ;(mounted.host.querySelector('[data-testid="btn-toggle-bgm-mute"]') as HTMLButtonElement).click()
    expect(muteClicks).toBe(1)

    ;(mounted.host.querySelector('[data-testid="btn-toggle-bgm-list"]') as HTMLButtonElement).click()
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="world-bgm-popover"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="world-bgm-unlocked-badge"]')?.textContent?.trim()).toBe('2/5')

    // Locked track disabled with padlock SVG and readable locked hint; unlocked tracks clickable.
    const lockedBtn = mounted.host.querySelector('[data-testid="btn-bgm-select-bgm002"]') as HTMLButtonElement
    expect(lockedBtn.disabled).toBe(true)
    expect(mounted.host.querySelector('[data-testid="bgm-lock-bgm002"]')).not.toBeNull()
    expect(mounted.host.querySelector('[data-testid="world-bgm-locked-hint"]')?.textContent?.trim()).toBe('Đàn ở Cầm Đài để mở')

    const themeBtn = mounted.host.querySelector('[data-testid="btn-bgm-select-giang_son_huu_mong"]') as HTMLButtonElement
    expect(themeBtn.disabled).toBe(false)
    themeBtn.click()
    ;(mounted.host.querySelector('[data-testid="btn-bgm-select-bgm004"]') as HTMLButtonElement).click()
    ;(mounted.host.querySelector('[data-testid="btn-bgm-select-default"]') as HTMLButtonElement).click()
    expect(selected).toEqual(['giang_son_huu_mong', 'bgm004', null])

    // Escape closes popover cleanly.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(mounted.host.querySelector('[data-testid="world-bgm-popover"]')).toBeNull()

    mounted.unmount()

    // Also mount with fallback keys (without Track 1 i18n) -> 0 intlify warnings.
    const fallbackMount = mountComp(
      WorldBgmMiniplayer,
      { effectiveTrackId: 'giang_son_huu_mong', selectedBgmTrackId: 'giang_son_huu_mong', unlockedBgmTrackIds: [] },
      { withTrack1Keys: false },
    )
    expect(fallbackMount.host.querySelector('[data-testid="world-bgm-track-name"]')?.textContent?.trim()).toBe('Giang Sơn Hữu Mộng')
    fallbackMount.unmount()

    expect(warnSpy.mock.calls.filter((c) => String(c[0] ?? '').includes('[intlify]'))).toEqual([])
    warnSpy.mockRestore()
  })

  it('embeds WorldBgmMiniplayer inside WorldTopLeftDock, toggles non-persisted bgmMuted/bgmDucked cleanly, and keeps Cam Dai selector always visible', async () => {
    localStorage.removeItem('hiep_khach_hanh.audio_prefs.v1')
    const selectedFromDock: Array<string | null> = []

    const dock = mountComp(
      WorldTopLeftDock,
      {
        zone: DU_TIEN_DAO_ZONE_DEF,
        playerPos: DU_TIEN_DAO_ZONE_DEF.safeSpawn,
        simTickCount: 1,
        simElapsedSeconds: 0.1,
        audioMuted: false,
        savedVisible: false,
        unlockedBgmTrackIds: ['bgm001'],
        selectedBgmTrackId: null,
        onSelectBgmTrack: (trackId: string | null) => selectedFromDock.push(trackId),
      },
      { withPinia: true },
    )

    const settings = useAuthSettingsStore()
    settings.setEnabled(true)
    settings.setMusicVolume(0.65)
    expect(settings.bgmDucked).toBe(false)
    expect(settings.bgmMuted).toBe(false)
    expect(settings.effectiveMusicVolume).toBeCloseTo(0.65, 4)

    ;(dock.host.querySelector('[data-testid="btn-toggle-bgm-mute"]') as HTMLButtonElement).click()
    await nextTick()
    expect(settings.bgmMuted).toBe(true)
    expect(settings.musicVolume).toBeCloseTo(0.65, 4)
    expect(settings.effectiveMusicVolume).toBe(0)

    settings.setBgmDucked(true)
    expect(settings.effectiveMusicVolume).toBe(0)
    settings.toggleBgmMuted()
    expect(settings.bgmMuted).toBe(false)
    expect(settings.effectiveMusicVolume).toBe(0)
    settings.setBgmDucked(false)
    expect(settings.effectiveMusicVolume).toBeCloseTo(0.65, 4)

    // Neither bgmDucked nor bgmMuted is persisted in localStorage.
    settings.setMasterVolume(0.85)
    const persisted = JSON.parse(localStorage.getItem('hiep_khach_hanh.audio_prefs.v1') ?? '{}') as Record<string, unknown>
    expect('bgmDucked' in persisted).toBe(false)
    expect('bgmMuted' in persisted).toBe(false)

    ;(dock.host.querySelector('[data-testid="btn-toggle-bgm-list"]') as HTMLButtonElement).click()
    await nextTick()
    ;(dock.host.querySelector('[data-testid="btn-bgm-select-bgm001"]') as HTMLButtonElement).click()
    expect(selectedFromDock).toEqual(['bgm001'])
    dock.unmount()

    // IslandStationModal shows Cam Khuc Giang Ho selector even with 0 unlocked tracks, with locked buttons disabled.
    const station = mountComp(
      IslandStationModal,
      {
        spotId: 'art_cam_nghe',
        v3Contracts: {
          hudHeaderAndPools: { realmId: 'postnatal', pools: { activityEnergy: 240 } },
          sixArtsHomestead: {
            sixArts: { cam_nghe: { score: 0, exp: 0 } },
            musicChessPavilion: { unlockedBgmTrackIds: [], selectedBgmTrackId: null },
          },
        },
        equipment: null,
        nowMs: 1_000,
        statusKey: null,
        onClose: () => {},
        onAction: () => {},
      },
      { withPinia: true },
    )
    expect(station.host.querySelector('[data-testid="cam-khuc-selector"]')).not.toBeNull()
    expect((station.host.querySelector('[data-testid="btn-select-bgm-bgm001"]') as HTMLButtonElement).disabled).toBe(true)
    expect((station.host.querySelector('[data-testid="btn-select-bgm-default"]') as HTMLButtonElement).disabled).toBe(false)
    station.unmount()
  })

  afterEach(() => {
    setActivePinia(undefined)
    vi.restoreAllMocks()
  })

  it('supports standalone setActivePinia in WorldTopLeftDock, transient Cam Dai bgmDucked without mutating musicVolume, Sat Tran BGM restore, and Ws3dWorldHost global unlock', async () => {
    localStorage.removeItem('hiep_khach_hanh.audio_prefs.v1')
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const standalonePinia = createPinia()
    setActivePinia(standalonePinia)
    const standaloneDock = mountComp(
      WorldTopLeftDock,
      {
        zone: DU_TIEN_DAO_ZONE_DEF,
        playerPos: DU_TIEN_DAO_ZONE_DEF.safeSpawn,
        simTickCount: 1,
        simElapsedSeconds: 0.1,
        audioMuted: false,
        savedVisible: false,
      },
      { withPinia: false },
    )
    expect(warnSpy.mock.calls.flat().join(' ')).not.toContain('injection "Symbol(pinia)" not found')
    warnSpy.mockRestore()
    const authStore = useAuthSettingsStore(standalonePinia)
    authStore.setEnabled(true)
    authStore.setMusicVolume(0.6)
    ;(standaloneDock.host.querySelector('[data-testid="btn-toggle-bgm-mute"]') as HTMLButtonElement).click()
    await nextTick()
    expect(authStore.bgmMuted).toBe(true)
    expect(authStore.effectiveMusicVolume).toBe(0)
    authStore.toggleBgmMuted()
    standaloneDock.unmount()

    // CamDaiMinigameModal uses bgmDucked without mutating musicVolume even when mounted with app.use(pinia) only.
    setActivePinia(undefined)
    const modalPinia = createPinia()
    const modalMount = mountComp(
      CamDaiMinigameModal,
      { initialTrackId: 'bgm001', countdownMs: 0, onClose: () => {}, onComplete: () => {} },
      { pinia: modalPinia },
    )
    const modalSettings = useAuthSettingsStore(modalPinia)
    modalSettings.setEnabled(true)
    modalSettings.setMusicVolume(0.6)
    ;(modalMount.host.querySelector('[data-testid="btn-cam-dai-start"]') as HTMLButtonElement).click()
    await nextTick()
    expect(modalSettings.bgmDucked).toBe(true)
    expect(modalSettings.effectiveMusicVolume).toBe(0)
    expect(modalSettings.musicVolume).toBeCloseTo(0.6, 4)
    ;(modalMount.host.querySelector('[data-testid="btn-cam-dai-close"]') as HTMLButtonElement).click()
    await nextTick()
    expect(modalSettings.bgmDucked).toBe(false)
    expect(modalSettings.effectiveMusicVolume).toBeCloseTo(0.6, 4)
    modalMount.unmount()

    // Ky Ngo Sat Tran restores saved selectedBgmTrackId (bgm002) instead of wiping to null.
    const kyPinia = createPinia()
    setActivePinia(kyPinia)
    const hudStore = useWorldHudStore(kyPinia)
    hudStore.audioMuted = true
    let kyWallMs = 1_765_000_000_000
    let kyMonoMs = 0
    const coord = new SessionCoordinator({
      timeAuthority: new TimeAuthority({ wallNow: () => kyWallMs, monotonicNow: () => kyMonoMs }),
    })
    coord.bootOrRestore()
    coord.startNewCharacter({
      characterName: 'Tieu Dao',
      gender: 'male',
      hairId: 'default',
      outfitId: 'default',
      originId: 'vo_gia',
      wuXing: 5,
      fuYuan: 5,
    })
    expect(coord.dispatchV3Action({ kind: 'six_arts_homestead_v3.play_cam_dai', trackId: 'bgm002' }).ok).toBe(true)
    const satSlices = coord.getDetachedSlices()
    satSlices.world.currentZoneId = 'dong_phu_vo_luong_son'
    if (!satSlices.world.unlockedZoneIds.includes('dong_phu_vo_luong_son')) {
      satSlices.world.unlockedZoneIds.push('dong_phu_vo_luong_son')
    }
    satSlices.world.storyFlags.unlocked_vo_luong_son = true
    satSlices.world.storyFlags.ky_ngo_7b_opened_cavern = true
    if (satSlices.wuxiaContent?.kyNgoV1) {
      satSlices.wuxiaContent.kyNgoV1.completedStepIds.push('kn_08a', 'kn_08b')
    }
    coord.restoreAndSettle({ version: 3, savedAtMs: kyWallMs, slices: satSlices }, kyWallMs)
    const bgmOverrides: Array<string | null> = []
    const kyCtrl = createWorldKyNgoController({
      hudStore,
      getCoordinator: () => coord,
      getPhaserHost: () => ({
        dispatchCommand: () => undefined,
        setBgmOverride: (trackId: string | null) => bgmOverrides.push(trackId),
      }) as unknown as MountedPhaserHost,
      onAfterMutation: () => undefined,
    })
    coord.forceSpawnKyNgoStepForTesting('kn_08c', { zoneId: 'dong_phu_vo_luong_son' })
    hudStore.syncKyNgoState(coord.getKyNgoSnapshot().activeSpawn)
    hudStore.openKyNgoModal()
    await kyCtrl.submitChoice('kn_08c_trigger_sat_tran')
    expect(bgmOverrides).toEqual(['bgm012'])
    const dtMs = 1000 / 60
    for (let tick = 0; tick < 360; tick += 1) {
      kyWallMs += dtMs
      kyMonoMs += dtMs
      coord.stepFrame(dtMs)
      const snap = coord.getSnapshot()
      if (!snap.player.alive && !snap.bacMinhSatTran?.active && !coord.getActiveKyNgoCombatTrial()) break
    }
    kyCtrl.syncCombatTrialSettlement()
    expect(bgmOverrides).toEqual(['bgm012', 'bgm002'])

    // Ws3dWorldHost unlocks & starts BGM on global window pointerdown gesture and cleans up on destroy.
    let ctxState: 'suspended' | 'running' = 'suspended'
    const startedIds: string[] = []
    const sampleManifest = {
      schemaVersion: '1.0.0-wuxia-audio-m1',
      totalFiles: 2,
      categories: { ambient: 1, bgm: 1, combat: 0, footstep: 0, profession: 0, ui: 0 },
      entries: [
        { id: 'bgm001', category: 'bgm', file: 'bgm/bgm001.mp3', format: 'mp3', bytes: 1, source: 't', channels: 2, sampleRateHz: 44100, durationSec: 10 },
        { id: 'Bamboo01', category: 'ambient', file: 'ambient/Bamboo01.mp3', format: 'mp3', bytes: 1, source: 't', channels: 2, sampleRateHz: 44100, durationSec: 10 },
      ],
    }
    const worldCoord = new SessionCoordinator()
    worldCoord.bootOrRestore(1000)
    const lockedBridge = new WuxiaAudioBridge({
      preferStreamingBgm: false,
      fetchFn: (async (url: string) => {
        if (url.endsWith('audio-manifest.json')) return { ok: true, status: 200, json: async () => sampleManifest }
        startedIds.push(url)
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(4) }
      }) as unknown as typeof fetch,
      createAudioContext: () => ({
        get state() { return ctxState },
        currentTime: 0,
        destination: {},
        resume: async () => {
          if (ctxState === 'suspended') throw new Error('no gesture')
        },
        close: async () => undefined,
        createGain: () => ({ gain: { setValueAtTime: vi.fn() }, connect: vi.fn(), disconnect: vi.fn() }),
        createBufferSource: () => ({ buffer: null, loop: false, connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
        decodeAudioData: async () => ({ duration: 1 }) as AudioBuffer,
      }) as unknown as AudioContext,
    })
    const hostContainer = document.createElement('div')
    const gatedHost = new Ws3dWorldHost({
      container: hostContainer,
      coordinator: worldCoord,
      zoneDef: STARTER_ZONE_DEF,
      groundManifest: STARTER_ZONE_GROUND_MANIFEST,
      audioBridge: lockedBridge,
    })
    await new Promise((r) => setTimeout(r, 20))
    expect(startedIds).toEqual([])
    ctxState = 'running'
    window.dispatchEvent(new Event('pointerdown'))
    await new Promise((r) => setTimeout(r, 25))
    expect(startedIds.some((u) => u.includes('bgm001'))).toBe(true)
    gatedHost.destroy()
  })
})
