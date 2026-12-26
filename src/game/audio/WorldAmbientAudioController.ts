// Zone-aware ambient audio, peaceful BGM, proximity accents, and terrain footsteps
// mapped cleanly across all 17 core Wuxia zones using verified 99-entry audio-manifest IDs.

import type { AudioTriggerEvent } from '@/core/contracts/audio'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { isIndoorOrDungeonZoneId, type Ws3dActiveSeason } from '@/game/ws3d/ws3dLivingWorldTypes'
import { WuxiaAudioBridge } from './WuxiaAudioBridge'

const STARTER_ZONE_ID = 'zone_starter_courtyard'
const FOOTSTEP_STEP_INTERVAL_SEC = 0.34
const AMBIENT_ACCENT_INTERVAL_SEC = 10.5

export interface ZoneAudioProfile {
  readonly bgmId: string
  readonly ambientId: string
  readonly footstepId: string
  readonly accentIds: readonly string[]
}

export const PERITUNE_WUXIA_BGM_TRACK_IDS: readonly string[] = [
  'bgm_pt_wuxia', 'bgm_pt_wuxia2', 'bgm_pt_wuxia2_guzheng',
  'bgm_pt_wuxia3', 'bgm_pt_wuxia3_healing', 'bgm_pt_shenxian',
  'bgm_pt_shenxian_drumless', 'bgm_pt_chinatown', 'bgm_pt_chinatown_healing',
]

export const WORLD_ZONE_AUDIO_PROFILES: Readonly<Record<string, ZoneAudioProfile>> = {
  tieu_vien_gia_vien: {
    bgmId: 'bgm_guqin_tinh_tam',
    ambientId: 'ambient_Scene031',
    footstepId: 'Road00',
    accentIds: ['Lake01', 'Bird01', 'wind01'],
  },
  zone_starter_courtyard: {
    bgmId: 'bgm001',
    ambientId: 'Bamboo01',
    footstepId: 'Road00',
    accentIds: ['Bird01', 'wind01', 'Lake01'],
  },
  town_gia_hung: {
    bgmId: 'bgm_pt_chinatown_healing',
    ambientId: 'ambient_Scene005',
    footstepId: 'Road00',
    accentIds: ['people01', 'Cooking01', 'Bird01'],
  },
  sect_tung_son_thieu_lam: {
    bgmId: 'bgm007',
    ambientId: 'Bamboo01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Bird01'],
  },
  foot_thieu_lam: {
    bgmId: 'bgm004',
    ambientId: 'Bamboo01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Bird01', 'Horse01'],
  },
  road_so_cap_giang_nam: {
    bgmId: 'bgm_pt_wuxia3_healing',
    ambientId: 'dayForest',
    footstepId: 'Grass_Audio00',
    accentIds: ['wind01', 'Horse01', 'Bird01'],
  },
  town_lac_duong: {
    bgmId: 'bgm_pt_chinatown',
    ambientId: 'people01',
    footstepId: 'Road00',
    accentIds: ['ambient_Scene005', 'Horse01', 'Cooking01'],
  },
  sect_vo_dang: {
    bgmId: 'bgm_pt_shenxian',
    ambientId: 'waterfall01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Lake01', 'Bird01'],
  },
  foot_vo_dang: {
    bgmId: 'bgm_pt_wuxia2_guzheng',
    ambientId: 'wind01',
    footstepId: 'ST00',
    accentIds: ['waterfall01', 'Bird01', 'Horse01'],
  },
  sect_cai_bang: {
    bgmId: 'bgm_pt_chinatown',
    ambientId: 'wind01',
    footstepId: 'Leaves00',
    accentIds: ['Bird01', 'Drink01'],
  },
  sect_dao_hoa_dao: {
    bgmId: 'bgm_pt_shenxian_drumless',
    ambientId: 'ambient_Scene031',
    footstepId: 'Leaves00',
    accentIds: ['Lake01', 'Bird01', 'wind01'],
  },
  sect_ngu_doc: {
    bgmId: 'bgm_mieu_cuong_u_tich',
    ambientId: 'RainFallMedium',
    footstepId: 'IsWater00',
    accentIds: ['waterfall01', 'dayForest'],
  },
  town_hac_thuy: {
    bgmId: 'bgm_mieu_cuong_u_tich',
    ambientId: 'RainFallMedium',
    footstepId: 'ST00',
    accentIds: ['Drink01', 'Burning', 'Lake01'],
  },
  road_hiem_dia_tay_nam: {
    bgmId: 'bgm_pt_wuxia2_guzheng',
    ambientId: 'waterfall01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Burning', 'Horse01'],
  },
  vo_luong_son: {
    bgmId: 'bgm_pt_wuxia2_guzheng',
    ambientId: 'waterfall01',
    footstepId: 'ST00',
    accentIds: ['Bamboo01', 'Lake01', 'Bird01'],
  },
  dong_phu_vo_luong_son: {
    bgmId: 'bgm007',
    ambientId: 'ambient_Scene031',
    footstepId: 'ST00',
    accentIds: ['Lake01', 'wind01'],
  },
  dao_hiep_khach: {
    bgmId: 'bgm_dao_hoa_hai_van',
    ambientId: 'wind01',
    footstepId: 'ST00',
    accentIds: ['Lake01', 'wind01'],
  },
}

const DEFAULT_ZONE_AUDIO_PROFILE: ZoneAudioProfile = WORLD_ZONE_AUDIO_PROFILES.zone_starter_courtyard!

export function resolveZoneAudioProfile(zoneId: string): ZoneAudioProfile {
  return WORLD_ZONE_AUDIO_PROFILES[zoneId] ?? DEFAULT_ZONE_AUDIO_PROFILE
}

export function resolveStarterTerrainFootstepId(x: number, y: number): string {
  // Wooden bridge spans Suoi Ngoc around x=1205..1485, y=700..810.
  if (x >= 1205 && x <= 1485 && y >= 700 && y <= 810) {
    return 'ST00'
  }
  // Meadow outskirts & stream banks have grass edges.
  if (x < 220 || x > 1860 || (x > 1160 && x < 1260) || (x > 1420 && x < 1520)) {
    return 'Grass_Audio00'
  }
  return 'Road00'
}

export function resolveStarterAmbientAccentId(x: number, y: number, cycleIndex: number): string {
  if (x >= 1185 && x <= 1465) return cycleIndex % 2 === 0 ? 'Lake01' : 'Bird01'
  if (x >= 305 && x <= 785 && y >= 487 && y <= 887) {
    return cycleIndex % 2 === 0 ? 'Burning' : 'Bird01'
  }
  return cycleIndex % 3 === 0 ? 'wind01' : 'Bird01'
}

export function resolveSeasonalFootstepId(
  zoneId: string,
  x: number,
  y: number,
  profileFootstepId: string,
  activeSeason?: Ws3dActiveSeason,
  groundCover?: { readonly leaf01: number | null; readonly snow01: number | null },
): string {
  if (isIndoorOrDungeonZoneId(zoneId)) return profileFootstepId
  if (groundCover && groundCover.leaf01 !== null && groundCover.snow01 !== null) {
    if (groundCover.snow01 >= 0.18) return 'Snow00'
    if (groundCover.leaf01 >= 0.18) return 'Leaves00'
    return zoneId === STARTER_ZONE_ID ? resolveStarterTerrainFootstepId(x, y) : profileFootstepId
  }
  if (activeSeason === 'autumn') return 'Leaves00'
  if (activeSeason === 'winter') return 'Snow00'
  return zoneId === STARTER_ZONE_ID ? resolveStarterTerrainFootstepId(x, y) : profileFootstepId
}

export class WorldAmbientAudioController {
  private readonly bridge: WuxiaAudioBridge
  private loopsStartedForZone: string | null = null
  private ambientStartedForZone: string | null = null
  private lastKnownZoneId: string = STARTER_ZONE_ID
  private bgmOverrideId: string | null = null
  private footstepAccumSec = 0
  private accentAccumSec = 3.5
  private accentCycleCount = 0
  private footstepToggle = false
  private dynamicCombatBgmId: string | null = null
  private combatHoldSec = 0
  private readonly engagedBossIds = new Set<string>()
  private groundLeafAccum01: number | null = null
  private groundSnowAccum01: number | null = null
  private visualMountedOverride: boolean | null = null

  constructor(bridge: WuxiaAudioBridge) {
    this.bridge = bridge
  }

  public setHeroVisualMounted(mounted: boolean): void { this.visualMountedOverride = mounted }

  public setGroundCoverAccumulation(leaf01: number, snow01: number): void {
    this.groundLeafAccum01 = Number.isFinite(leaf01) ? Math.max(0, Math.min(1, leaf01)) : 0
    this.groundSnowAccum01 = Number.isFinite(snow01) ? Math.max(0, Math.min(1, snow01)) : 0
  }

  public setBgmOverride(trackId: string | null, nowMs: number, fallbackZoneId?: string): void {
    this.bgmOverrideId = trackId && trackId.length > 0 ? trackId : null
    if (fallbackZoneId) this.lastKnownZoneId = fallbackZoneId
    const status = this.bridge.getStatus()
    const hasAudio = status.webAudioAvailable || status.streamingBgmAvailable === true
    const resolvedZoneId = fallbackZoneId ?? this.loopsStartedForZone ?? this.lastKnownZoneId
    const nextBgm = this.bgmOverrideId ?? resolveZoneAudioProfile(resolvedZoneId).bgmId
    if (status.muted || !hasAudio || (!status.manifestLoaded && nextBgm !== 'giang_son_huu_mong')) {
      this.loopsStartedForZone = null
      return
    }
    this.loopsStartedForZone = status.streamingBgmAvailable !== true && status.audioRunning === false ? null : resolvedZoneId
    this.emitEvent({
      id: nextBgm,
      category: 'bgm',
      action: 'play_bgm',
      volume: 0.56,
      loop: true,
      timestampMs: nowMs,
    })
  }

  public getEffectiveBgmTrackId(zoneId?: string): string {
    if (this.bgmOverrideId) return this.bgmOverrideId
    if (this.dynamicCombatBgmId) return this.dynamicCombatBgmId
    const resolvedZoneId = zoneId ?? this.loopsStartedForZone ?? this.lastKnownZoneId
    return resolveZoneAudioProfile(resolvedZoneId).bgmId
  }

  public onAudioUnlocked(zoneId: string, nowMs: number): void {
    this.lastKnownZoneId = zoneId
    const status = this.bridge.getStatus()
    if (status.muted) return
    this.tryEnsureBackgroundLoops(zoneId, nowMs)
  }

  public update(snapshot: WorldCombatStateSnapshot, dtMs: number, nowMs: number, activeSeason?: Ws3dActiveSeason): void {
    this.lastKnownZoneId = snapshot.zoneId
    const dtSec = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(0.25, dtMs * 0.001) : 0
    const status = this.bridge.getStatus()
    if (status.muted) { this.loopsStartedForZone = null; this.ambientStartedForZone = null; return }
    const hasAnyAudio = status.webAudioAvailable || status.streamingBgmAvailable === true
    if (!hasAnyAudio) return

    this.stepAdaptiveCombatBgm(snapshot, dtSec, nowMs)
    this.tryEnsureBackgroundLoops(snapshot.zoneId, nowMs)
    if (dtSec <= 0 || !status.manifestLoaded || !status.webAudioAvailable) return

    const profile = resolveZoneAudioProfile(snapshot.zoneId)
    this.stepFootsteps(snapshot, profile, dtSec, nowMs, activeSeason)
    this.stepAmbientAccent(snapshot, profile, dtSec, nowMs)
  }

  private stepFootsteps(
    snapshot: WorldCombatStateSnapshot, profile: ZoneAudioProfile, dtSec: number, nowMs: number, activeSeason?: Ws3dActiveSeason,
  ): void {
    if (!snapshot.player.isMoving || !snapshot.player.alive) {
      this.footstepAccumSec = FOOTSTEP_STEP_INTERVAL_SEC * 0.82
      return
    }
    this.footstepAccumSec += dtSec
    if (this.footstepAccumSec < FOOTSTEP_STEP_INTERVAL_SEC) return

    const rawFootId = resolveSeasonalFootstepId(
      snapshot.zoneId, snapshot.player.x, snapshot.player.y, profile.footstepId, activeSeason,
      { leaf01: this.groundLeafAccum01, snow01: this.groundSnowAccum01 },
    )
    const useAlt = this.footstepToggle
    this.footstepToggle = !useAlt
    const isMounted = this.visualMountedOverride ?? Boolean(snapshot.player.mountId)
    const footId =
      rawFootId === 'IsWater00' && useAlt
        ? 'IsWater01'
        : isMounted && (rawFootId === 'Road00' || rawFootId === 'ST00' || rawFootId === 'Grass_Audio00')
          ? (useAlt ? 'HObject00' : rawFootId)
          : rawFootId
    const stepInterval = isMounted ? FOOTSTEP_STEP_INTERVAL_SEC * 0.76 : FOOTSTEP_STEP_INTERVAL_SEC
    this.footstepAccumSec = Math.max(0, this.footstepAccumSec - stepInterval)
    const volume = isMounted ? 0.62 : (footId === 'Leaves00' || footId === 'Grass_Audio00') ? 0.52 : 0.56
    this.emitEvent({
      id: footId, category: 'footstep', action: 'play_sfx', volume,
      worldPoint: { x: snapshot.player.x, y: snapshot.player.y }, timestampMs: nowMs,
    })
  }

  private stepAmbientAccent(snapshot: WorldCombatStateSnapshot, profile: ZoneAudioProfile, dtSec: number, nowMs: number): void {
    this.accentAccumSec += dtSec
    if (this.accentAccumSec < AMBIENT_ACCENT_INTERVAL_SEC) return
    this.accentAccumSec = 0
    this.accentCycleCount += 1
    const accentId =
      snapshot.zoneId === STARTER_ZONE_ID
        ? resolveStarterAmbientAccentId(snapshot.player.x, snapshot.player.y, this.accentCycleCount)
        : profile.accentIds[this.accentCycleCount % profile.accentIds.length] ?? profile.ambientId
    this.emitEvent({ id: accentId, category: 'ambient', action: 'play_sfx', volume: 0.16, timestampMs: nowMs })
  }

  private tryEnsureBackgroundLoops(zoneId: string, nowMs: number): void {
    const status = this.bridge.getStatus()
    if (status.muted) return
    const hasWebAudio = status.webAudioAvailable && status.audioRunning !== false
    const hasStreamingBgm = status.streamingBgmAvailable === true
    if (!hasWebAudio && !hasStreamingBgm) return

    const profile = resolveZoneAudioProfile(zoneId)
    const nextBgmId = this.bgmOverrideId ?? this.dynamicCombatBgmId ?? profile.bgmId
    const activeOrPendingBgmId = status.activeBgmId ?? status.pendingBgmId ?? null
    const bgmActiveOrLoading = activeOrPendingBgmId !== null
    const bgmMismatch = bgmActiveOrLoading && activeOrPendingBgmId !== nextBgmId
    const canStartBgm = status.manifestLoaded || nextBgmId === 'giang_son_huu_mong'
    if (canStartBgm && (this.loopsStartedForZone !== zoneId || !bgmActiveOrLoading || bgmMismatch)) {
      this.loopsStartedForZone = zoneId
      this.emitEvent({
        id: nextBgmId,
        category: 'bgm',
        action: 'play_bgm',
        volume: 0.56,
        loop: true,
        timestampMs: nowMs,
      })
    }

    const ambientActiveOrLoading = status.activeAmbientId !== null || Boolean(status.pendingAmbientId)
    if (hasWebAudio && status.manifestLoaded && (this.ambientStartedForZone !== zoneId || !ambientActiveOrLoading)) {
      this.ambientStartedForZone = zoneId
      this.emitEvent({
        id: profile.ambientId,
        category: 'ambient',
        action: 'play_ambient',
        volume: 0.2,
        loop: true,
        timestampMs: nowMs,
      })
    }
  }

  private emitEvent(event: AudioTriggerEvent): void {
    this.bridge.trigger(event)
  }

  private resolveDynamicCombatTrack(snapshot: WorldCombatStateSnapshot, isBoss: boolean): string {
    if (snapshot.zoneId === 'tieu_vien_gia_vien') {
      return isBoss ? 'bgm_boss_quyet_chien' : 'bgm_combat_giang_ho'
    }
    if (isBoss) {
      return snapshot.zoneId === 'sect_ngu_doc' ? 'bgm_boss_quyet_chien' : 'bgm_pt_wuxia'
    }
    return snapshot.zoneTierIndex >= 2 ? 'bgm_pt_wuxia2' : 'bgm_pt_wuxia3'
  }

  private stepAdaptiveCombatBgm(snapshot: WorldCombatStateSnapshot, dtSec: number, nowMs: number): void {
    if (this.lastKnownZoneId !== this.loopsStartedForZone && this.loopsStartedForZone !== null) {
      this.engagedBossIds.clear(); this.dynamicCombatBgmId = null; this.combatHoldSec = 0
    }
    const aliveBoss = snapshot.enemies.find((e) => e.alive && e.tier === 'boss')
    if (snapshot.isInCombat && snapshot.player.alive && aliveBoss) {
      this.engagedBossIds.add(aliveBoss.id)
      this.dynamicCombatBgmId = this.resolveDynamicCombatTrack(snapshot, true)
      this.combatHoldSec = 2.8
      return
    }
    if (this.engagedBossIds.size > 0 && snapshot.player.alive) {
      for (const bid of [...this.engagedBossIds]) {
        const b = snapshot.enemies.find((e) => e.id === bid)
        if (b && !b.alive) {
          this.engagedBossIds.delete(bid)
          this.emitEvent({ id: 'ui_combat_victory', category: 'ui', action: 'play_sfx', volume: 0.62, timestampMs: nowMs })
        }
      }
    }
    if (snapshot.isInCombat && snapshot.player.alive) {
      this.dynamicCombatBgmId = this.resolveDynamicCombatTrack(snapshot, false)
      this.combatHoldSec = 2.6
    } else if (this.combatHoldSec > 0) {
      this.combatHoldSec = Math.max(0, this.combatHoldSec - dtSec)
      if (this.combatHoldSec <= 0) this.dynamicCombatBgmId = null
    }
  }

  public reset(): void {
    this.loopsStartedForZone = null; this.ambientStartedForZone = null; this.lastKnownZoneId = STARTER_ZONE_ID
    this.bgmOverrideId = null; this.dynamicCombatBgmId = null; this.combatHoldSec = 0; this.engagedBossIds.clear()
    this.footstepAccumSec = 0; this.accentAccumSec = 3.5
    this.groundLeafAccum01 = null; this.groundSnowAccum01 = null
  }
}
