import { describe, expect, it, vi } from 'vitest'
import audioManifestJson from '../../../public/assets/audio/audio-manifest.json'
import enLocale from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import {
  PERITUNE_WUXIA_BGM_TRACK_IDS,
  resolveZoneAudioProfile,
  WorldAmbientAudioController,
} from './WorldAmbientAudioController'
import type { WuxiaAudioBridge } from './WuxiaAudioBridge'

function makeOpenWorldSnap(zoneId: string, zoneTierIndex: number, isInCombat: boolean, isBoss = false): WorldCombatStateSnapshot {
  return {
    snapshotTimestampMs: 1000, eventCursor: 1, zoneId, zoneTierIndex,
    player: {
      id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'hero_mortal_auth',
      displayName: 'Hiep Khach', x: 500, y: 500, facing: 'south', pose: 'idle',
      hp: 200, maxHp: 200, mp: 100, maxMp: 100, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 215, isMoving: false, isResting: false, isSelectedTarget: false, hitFlashRemainingMs: 0, activeSeals: [],
    },
    enemies: isBoss ? [{ id: 'b1', tier: 'boss', alive: true } as unknown as WorldCombatStateSnapshot['enemies'][number]] : [],
    selectedTargetId: null, skillSlots: [], vfxEvents: [], audioEvents: [],
    isInCombat, autoCombatEnabled: false, isResting: false,
    playerRealmId: 'postnatal', playerSectId: null, combatExp: 0, insightCurrent: 0, totalInsightGained: 0,
    staminaCurrent: 480, staminaMax: 480, chuThienRemainderSeconds: 0, simTickCount: 1, simElapsedSeconds: 1,
  }
}

describe('PeriTune Live-Orchestra Wuxia BGM Suite & CC BY 4.0 Attribution', () => {
  it('registers all 9 PeriTune tracks with explicit CC BY 4.0 attribution and bilingual labels', () => {
    const parsed = wuxiaAudioManifestM1Schema.parse(audioManifestJson)
    expect(parsed.totalFiles).toBe(177)
    expect(parsed.categories.bgm).toBe(19)
    expect(PERITUNE_WUXIA_BGM_TRACK_IDS).toHaveLength(9)

    const byId = new Map(parsed.entries.map((e) => [e.id, e]))
    const viNames = viLocale.hud.bgmPlayer.zoneTrackNames as Record<string, string>
    const enNames = enLocale.hud.bgmPlayer.zoneTrackNames as Record<string, string>

    for (const trackId of PERITUNE_WUXIA_BGM_TRACK_IDS) {
      const entry = byId.get(trackId)
      expect(entry, `missing ${trackId}`).toBeDefined()
      expect(entry?.source).toContain('cc-by-4.0:PeriTune (Sei Mutsuki)')
      expect(entry?.source).toContain('https://peritune.com/')
      expect(entry?.durationSec).toBeGreaterThan(90)
      expect(viNames[trackId]).toBeTruthy()
      expect(enNames[trackId]).toBeTruthy()
    }
    expect(viLocale.hud.bgmPlayer.perituneCredit).toContain('CC BY 4.0')
    expect(enLocale.hud.bgmPlayer.perituneCredit).toContain('CC BY 4.0')
  })

  it('routes open-world zones and Tier/Boss combat to PeriTune live orchestral BGM tracks', () => {
    expect(resolveZoneAudioProfile('town_gia_hung').bgmId).toBe('bgm_pt_chinatown_healing')
    expect(resolveZoneAudioProfile('town_lac_duong').bgmId).toBe('bgm_pt_chinatown')
    expect(resolveZoneAudioProfile('sect_vo_dang').bgmId).toBe('bgm_pt_shenxian')
    expect(resolveZoneAudioProfile('sect_dao_hoa_dao').bgmId).toBe('bgm_pt_shenxian_drumless')
    expect(resolveZoneAudioProfile('vo_luong_son').bgmId).toBe('bgm_pt_wuxia2_guzheng')

    let activeBgmId: string | null = null
    const bridge = {
      getStatus: () => ({ manifestLoaded: true, webAudioAvailable: true, muted: false, masterVolume: 0.75, entryCount: 171, activeBgmId, activeAmbientId: 'waterfall01' }),
      trigger: vi.fn((ev: { id: string; action: string }) => { if (ev.action === 'play_bgm') activeBgmId = ev.id }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(bridge)
    ctrl.update(makeOpenWorldSnap('sect_vo_dang', 1, false), 200, 1000)
    expect(activeBgmId).toBe('bgm_pt_shenxian')

    ctrl.update(makeOpenWorldSnap('sect_vo_dang', 1, true, false), 200, 1200)
    expect(activeBgmId).toBe('bgm_pt_wuxia3')

    ctrl.update(makeOpenWorldSnap('vo_luong_son', 2, true, false), 200, 1400)
    expect(activeBgmId).toBe('bgm_pt_wuxia2')

    ctrl.update(makeOpenWorldSnap('vo_luong_son', 2, true, true), 200, 1600)
    expect(activeBgmId).toBe('bgm_pt_wuxia')
  })
})
