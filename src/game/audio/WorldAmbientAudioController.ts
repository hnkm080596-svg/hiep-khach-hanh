// Zone-aware ambient audio, peaceful BGM, proximity accents, and terrain footsteps
// mapped cleanly across all 11 core Wuxia zones using verified 72-entry audio-manifest IDs.

import type { AudioTriggerEvent } from '@/core/contracts/audio'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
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

export const WORLD_ZONE_AUDIO_PROFILES: Readonly<Record<string, ZoneAudioProfile>> = {
  zone_starter_courtyard: {
    bgmId: 'bgm001',
    ambientId: 'Bamboo01',
    footstepId: 'Road00',
    accentIds: ['Bird01', 'wind01', 'Lake01'],
  },
  town_gia_hung: {
    bgmId: 'bgm002',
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
  road_so_cap_giang_nam: {
    bgmId: 'bgm004',
    ambientId: 'dayForest',
    footstepId: 'Grass_Audio00',
    accentIds: ['wind01', 'Horse01', 'Bird01'],
  },
  town_lac_duong: {
    bgmId: 'bgm002',
    ambientId: 'people01',
    footstepId: 'Road00',
    accentIds: ['ambient_Scene005', 'Horse01', 'Cooking01'],
  },
  sect_vo_dang: {
    bgmId: 'bgm012',
    ambientId: 'waterfall01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Lake01', 'Bird01'],
  },
  sect_cai_bang: {
    bgmId: 'bgm004',
    ambientId: 'wind01',
    footstepId: 'Leaves00',
    accentIds: ['Bird01', 'Drink01'],
  },
  sect_dao_hoa_dao: {
    bgmId: 'bgm012',
    ambientId: 'ambient_Scene031',
    footstepId: 'Leaves00',
    accentIds: ['Lake01', 'Bird01', 'wind01'],
  },
  sect_ngu_doc: {
    bgmId: 'bgm007',
    ambientId: 'RainFallMedium',
    footstepId: 'IsWater00',
    accentIds: ['waterfall01', 'dayForest'],
  },
  town_hac_thuy: {
    bgmId: 'bgm012',
    ambientId: 'RainFallMedium',
    footstepId: 'ST00',
    accentIds: ['Drink01', 'Burning', 'Lake01'],
  },
  road_hiem_dia_tay_nam: {
    bgmId: 'bgm007',
    ambientId: 'waterfall01',
    footstepId: 'ST00',
    accentIds: ['wind01', 'Burning', 'Horse01'],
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

export class WorldAmbientAudioController {
  private readonly bridge: WuxiaAudioBridge
  private loopsStartedForZone: string | null = null
  private footstepAccumSec = 0
  private accentAccumSec = 3.5
  private accentCycleCount = 0

  constructor(bridge: WuxiaAudioBridge) {
    this.bridge = bridge
  }

  public onAudioUnlocked(zoneId: string, nowMs: number): void {
    const status = this.bridge.getStatus()
    if (status.muted) return
    this.tryEnsureBackgroundLoops(zoneId, nowMs)
  }

  public update(snapshot: WorldCombatStateSnapshot, dtMs: number, nowMs: number): void {
    const dtSec = Number.isFinite(dtMs) && dtMs > 0 ? Math.min(0.25, dtMs * 0.001) : 0
    const status = this.bridge.getStatus()
    if (status.muted) {
      this.loopsStartedForZone = null
      return
    }
    if (!status.manifestLoaded || !status.webAudioAvailable) return

    this.tryEnsureBackgroundLoops(snapshot.zoneId, nowMs)
    if (dtSec <= 0) return

    const profile = resolveZoneAudioProfile(snapshot.zoneId)
    if (snapshot.player.isMoving && snapshot.player.alive) {
      this.footstepAccumSec += dtSec
      if (this.footstepAccumSec >= FOOTSTEP_STEP_INTERVAL_SEC) {
        this.footstepAccumSec -= FOOTSTEP_STEP_INTERVAL_SEC
        const footId =
          snapshot.zoneId === STARTER_ZONE_ID
            ? resolveStarterTerrainFootstepId(snapshot.player.x, snapshot.player.y)
            : profile.footstepId
        this.emitEvent({
          id: footId,
          category: 'footstep',
          action: 'play_sfx',
          volume: 0.22,
          worldPoint: { x: snapshot.player.x, y: snapshot.player.y },
          timestampMs: nowMs,
        })
      }
    } else {
      this.footstepAccumSec = FOOTSTEP_STEP_INTERVAL_SEC * 0.65
    }

    this.accentAccumSec += dtSec
    if (this.accentAccumSec >= AMBIENT_ACCENT_INTERVAL_SEC) {
      this.accentAccumSec = 0
      this.accentCycleCount += 1
      const accentId =
        snapshot.zoneId === STARTER_ZONE_ID
          ? resolveStarterAmbientAccentId(snapshot.player.x, snapshot.player.y, this.accentCycleCount)
          : profile.accentIds[this.accentCycleCount % profile.accentIds.length] ?? profile.ambientId
      this.emitEvent({
        id: accentId,
        category: 'ambient',
        action: 'play_sfx',
        volume: 0.16,
        timestampMs: nowMs,
      })
    }
  }

  private tryEnsureBackgroundLoops(zoneId: string, nowMs: number): void {
    const status = this.bridge.getStatus()
    if (status.muted || !status.manifestLoaded || !status.webAudioAvailable) return
    if (this.loopsStartedForZone === zoneId && status.activeBgmId !== null) return

    this.loopsStartedForZone = zoneId
    const profile = resolveZoneAudioProfile(zoneId)
    this.emitEvent({
      id: profile.bgmId,
      category: 'bgm',
      action: 'play_bgm',
      volume: 0.24,
      loop: true,
      timestampMs: nowMs,
    })
    this.emitEvent({
      id: profile.ambientId,
      category: 'ambient',
      action: 'play_ambient',
      volume: 0.2,
      loop: true,
      timestampMs: nowMs,
    })
  }

  private emitEvent(event: AudioTriggerEvent): void {
    this.bridge.trigger(event)
  }

  public reset(): void {
    this.loopsStartedForZone = null
    this.footstepAccumSec = 0
    this.accentAccumSec = 3.5
  }
}
