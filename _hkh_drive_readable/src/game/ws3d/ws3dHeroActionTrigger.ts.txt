// Timed hero interaction clip trigger and Dien Vo Truong 6-weapon Overhead Vo Y pulse helpers.

import type { SharedResourceNodeDef } from '@/core/contracts/professionEconomy'
import type { ScheduledEncounterMarkerKind } from '@/core/world/WorldScheduleSystem'
import type { OverheadVoYWeaponKind } from './ws3dVfxOverheadWeapon'

export interface TriggeredHeroActionSpec {
  readonly clipName: string
  readonly durationSec: number
}

const DRILL_WEAPON_OVERHEAD_MAP: Readonly<Record<string, OverheadVoYWeaponKind>> = {
  drill_weapon_quyen: 'fist',
  drill_weapon_kiem: 'sword',
  drill_weapon_dao: 'saber',
  drill_weapon_con: 'staff',
  drill_weapon_amkhi: 'hidden_weapon',
  drill_weapon_amluat: 'flute',
}

const EQUIPPED_WEAPON_OVERHEAD_MAP: Readonly<Record<string, OverheadVoYWeaponKind>> = {
  fist: 'fist',
  sword: 'sword',
  dual: 'sword',
  saber: 'saber',
  spear_staff: 'staff',
  dual_dagger: 'hidden_weapon',
  hidden_weapon: 'hidden_weapon',
  hidden_flute: 'flute',
  fan: 'flute',
}

export function resolveResourceNodeHeroClip(
  node: Pick<SharedResourceNodeDef, 'element' | 'nameKey'> | null | undefined,
): TriggeredHeroActionSpec {
  if (!node) return { clipName: 'art_trong_duoc', durationSec: 1.45 }
  if (
    node.nameKey.includes('rare_lotus') ||
    node.nameKey.includes('jade_spring') ||
    node.element === 'water'
  ) {
    return { clipName: 'art_trong_duoc', durationSec: 1.45 }
  }
  if (node.element === 'metal') {
    return { clipName: 'art_khai_khoang', durationSec: 1.55 }
  }
  if (node.element === 'wood') {
    return { clipName: 'woodcut', durationSec: 1.55 }
  }
  return { clipName: 'open_chest', durationSec: 1.35 }
}

export function resolveEncounterSpotHeroClip(
  markerKind: ScheduledEncounterMarkerKind | null | undefined,
): TriggeredHeroActionSpec {
  if (markerKind === 'lantern_npc') return { clipName: 'bow', durationSec: 1.3 }
  if (markerKind === 'herb_cache' || markerKind === 'ore_vein') {
    return { clipName: 'open_chest', durationSec: 1.45 }
  }
  return { clipName: 'read_scroll_stand', durationSec: 1.5 }
}

export function resolveDrillDienVoOverheadWeaponKind(
  clipName: string | null | undefined,
  equippedWeaponType?: string | null,
): OverheadVoYWeaponKind | null {
  const key = clipName?.trim() ?? ''
  if (!key) return null
  const direct = DRILL_WEAPON_OVERHEAD_MAP[key]
  if (direct) return direct
  if (key === 'drill_dien_vo') {
    return equippedWeaponType ? (EQUIPPED_WEAPON_OVERHEAD_MAP[equippedWeaponType] ?? 'fist') : 'fist'
  }
  return null
}

const TRIGGER_MOVEMENT_SETTLE_SEC = 0.12

export class Ws3dHeroActionTriggerController {
  private activeClip: string | null = null
  private remainingSec = 0
  private elapsedSec = 0
  private seq = 0

  public trigger(clipName: string, durationSec = 1.4): void {
    const trimmed = clipName.trim()
    if (!trimmed) return
    this.activeClip = trimmed
    this.remainingSec = Math.max(0.25, Math.min(8, Number.isFinite(durationSec) ? durationSec : 1.4))
    this.elapsedSec = 0
    this.seq += 1
  }

  public step(dtSec: number, cancelRequested: boolean, residualMoveOnly = false): string | null {
    const dt = Math.max(0, dtSec)
    const effectiveCancel = cancelRequested || (residualMoveOnly && this.elapsedSec >= TRIGGER_MOVEMENT_SETTLE_SEC)
    if (effectiveCancel || !this.activeClip || this.remainingSec <= 0) {
      this.activeClip = null
      this.remainingSec = 0
      this.elapsedSec = 0
      return null
    }
    this.elapsedSec += dt
    this.remainingSec = Math.max(0, this.remainingSec - dt)
    if (this.remainingSec <= 0) {
      this.activeClip = null
      this.elapsedSec = 0
      return null
    }
    return this.activeClip
  }

  public getActiveClip(): string | null {
    return this.remainingSec > 0 ? this.activeClip : null
  }

  public getSeq(): number {
    return this.seq
  }

  public clear(): void {
    this.activeClip = null
    this.remainingSec = 0
    this.elapsedSec = 0
  }
}

const DRILL_VOY_PULSE_INTERVAL_SEC = 1.35

export class Ws3dDrillVoYPulseController {
  private activeKind: OverheadVoYWeaponKind | null = null
  private cooldownSec = 0

  public step(
    dtSec: number,
    clipName: string | null | undefined,
    equippedWeaponType: string | null,
  ): OverheadVoYWeaponKind | null {
    const kind = resolveDrillDienVoOverheadWeaponKind(clipName, equippedWeaponType)
    if (!kind) {
      this.activeKind = null
      this.cooldownSec = 0
      return null
    }
    if (this.activeKind !== kind) {
      this.activeKind = kind
      this.cooldownSec = DRILL_VOY_PULSE_INTERVAL_SEC
      return kind
    }
    this.cooldownSec -= Math.max(0, dtSec)
    if (this.cooldownSec <= 0) {
      this.cooldownSec = DRILL_VOY_PULSE_INTERVAL_SEC
      return kind
    }
    return null
  }

  public reset(): void {
    this.activeKind = null
    this.cooldownSec = 0
  }
}
