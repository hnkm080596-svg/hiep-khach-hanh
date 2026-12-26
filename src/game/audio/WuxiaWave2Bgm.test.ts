import { describe, expect, it, vi } from 'vitest'
import audioManifestJson from '../../../public/assets/audio/audio-manifest.json'
import { wuxiaAudioManifestM1Schema } from '@/core/contracts/audio'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { resolveZoneAudioProfile, WorldAmbientAudioController } from './WorldAmbientAudioController'
import type { WuxiaAudioBridge } from './WuxiaAudioBridge'

function makeBgmSnap(overrides: {
  readonly zoneId?: string
  readonly isInCombat?: boolean
  readonly enemies?: WorldCombatStateSnapshot['enemies']
}): WorldCombatStateSnapshot {
  return {
    snapshotTimestampMs: 1000, eventCursor: 1, zoneId: overrides.zoneId ?? 'tieu_vien_gia_vien', zoneTierIndex: 0,
    player: {
      id: 'player', kind: 'player', templateId: 'vo_mon_nam', spritePackId: 'hero_mortal_auth',
      displayName: 'Hiep Khach', x: 800, y: 600, facing: 'south', pose: 'idle',
      hp: 200, maxHp: 200, mp: 100, maxMp: 100, ward: 0, earthArmor: 0, alive: true,
      moveSpeedPxPerSec: 215, isMoving: false, isResting: false, isSelectedTarget: false, hitFlashRemainingMs: 0, activeSeals: [],
    },
    enemies: overrides.enemies ?? [], selectedTargetId: null, skillSlots: [], vfxEvents: [], audioEvents: [],
    isInCombat: overrides.isInCombat ?? false, autoCombatEnabled: false, isResting: false,
    playerRealmId: 'postnatal', playerSectId: null, combatExp: 0, insightCurrent: 0, totalInsightGained: 0,
    staminaCurrent: 480, staminaMax: 480, chuThienRemainderSeconds: 0, simTickCount: 1, simElapsedSeconds: 1,
  }
}

describe('Wave 2 Pentatonic Wuxia BGM & Adaptive Combat/Boss Crossfader', () => {
  it('assigns 5 distinct BGMs across all 5 sects and Homestead Guqin meditation', () => {
    const parsed = wuxiaAudioManifestM1Schema.parse(audioManifestJson)
    const ids = new Set(parsed.entries.map((e) => e.id))
    for (const id of ['bgm_guqin_tinh_tam', 'bgm_dao_hoa_hai_van', 'bgm_mieu_cuong_u_tich', 'bgm_combat_giang_ho', 'bgm_boss_quyet_chien', 'ui_combat_victory']) {
      expect(ids.has(id)).toBe(true)
    }
    expect(resolveZoneAudioProfile('tieu_vien_gia_vien').bgmId).toBe('bgm_guqin_tinh_tam')
    const sectBgms = ['sect_tung_son_thieu_lam', 'sect_vo_dang', 'sect_cai_bang', 'sect_dao_hoa_dao', 'sect_ngu_doc'].map((z) => resolveZoneAudioProfile(z).bgmId)
    expect(new Set(sectBgms).size).toBe(5)
  })

  it('transitions smoothly between peaceful zone BGM, normal combat, Boss duel, victory stinger, and post-combat settle', () => {
    const events: Array<{ id: string; action: string }> = []
    let activeBgmId: string | null = null
    const bridge = {
      getStatus: () => ({ manifestLoaded: true, webAudioAvailable: true, muted: false, masterVolume: 0.75, entryCount: 162, activeBgmId, activeAmbientId: 'ambient_Scene031' }),
      trigger: vi.fn((ev: { id: string; action: string }) => { events.push(ev); if (ev.action === 'play_bgm') activeBgmId = ev.id }),
    } as unknown as WuxiaAudioBridge

    const ctrl = new WorldAmbientAudioController(bridge)
    ctrl.update(makeBgmSnap({ isInCombat: false }), 200, 1000)
    expect(activeBgmId).toBe('bgm_guqin_tinh_tam')

    ctrl.update(makeBgmSnap({ isInCombat: true }), 200, 1200)
    expect(activeBgmId).toBe('bgm_combat_giang_ho')

    const boss = { id: 'boss_1', tier: 'boss', alive: true } as unknown as WorldCombatStateSnapshot['enemies'][number]
    ctrl.update(makeBgmSnap({ isInCombat: true, enemies: [boss] }), 200, 1400)
    expect(activeBgmId).toBe('bgm_boss_quyet_chien')

    const deadBoss = { id: 'boss_1', tier: 'boss', alive: false } as unknown as WorldCombatStateSnapshot['enemies'][number]
    ctrl.update(makeBgmSnap({ isInCombat: false, enemies: [deadBoss] }), 200, 1600)
    expect(events.some((e) => e.id === 'ui_combat_victory')).toBe(true)
    expect(activeBgmId).toBe('bgm_boss_quyet_chien')

    for (let i = 0; i < 15; i += 1) ctrl.update(makeBgmSnap({ isInCombat: false, enemies: [deadBoss] }), 250, 1850 + i * 250)
    expect(activeBgmId).toBe('bgm_guqin_tinh_tam')
  })
})
