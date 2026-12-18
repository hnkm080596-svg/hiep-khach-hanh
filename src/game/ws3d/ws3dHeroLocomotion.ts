// Hero out-of-combat relaxed idle/walk/run vs in-combat weapon walk & auto-skill battle stance resolution.

import type { HeroBattleStanceId } from '@/core/contracts/combat'

const HERO_LOTUS_REST_CLIP = 'drill_noi_cong' as const
export const HERO_INJURED_IDLE_CLIP = 'idle_relaxed_03' as const
export const HERO_FLUTE_WEAPON_ID = 'wp_flute' as const
export const HERO_DAGGER_WEAPON_ID = 'wp_dagger' as const
const HERO_LOW_HP_INJURED_RATIO = 0.3

export const RELAXED_IDLE_CLIPS = [
  'idle_relaxed_01',
  'idle_relaxed_04',
  'idle_relaxed_05',
  'idle_relaxed_06',
  'idle_relaxed_07',
] as const

export function isHeroLowHpInjured(hp: number, maxHp: number, alive: boolean): boolean {
  return (
    alive &&
    Number.isFinite(hp) &&
    Number.isFinite(maxHp) &&
    maxHp > 0 &&
    hp > 0 &&
    hp / maxHp < HERO_LOW_HP_INJURED_RATIO
  )
}

const BATTLE_STANCE_CLIP_BY_ID: Readonly<Record<HeroBattleStanceId, string>> = {
  fist_brawler: 'stance_fist_brawler',
  fist_steady: 'stance_fist_steady',
  fist_palm: 'stance_fist_palm',
  fist_shaolin: 'stance_fist_shaolin',
  sword_classic: 'stance_sword_classic',
  sword_low: 'stance_sword_low',
  sword_taiji: 'stance_sword_taiji',
  sword_spirit: 'combat_idle_kiem_chi',
  saber_guard: 'stance_saber_guard',
  saber_shoulder: 'stance_saber_shoulder',
  staff_guard: 'stance_staff_guard',
  dual_guard: 'stance_dual_guard',
}

interface WeaponLocomotionClips {
  readonly idle: string
  readonly walk: string
  readonly run: string
}

function resolveHeroWeaponLocomotionClips(weaponType: string | undefined): WeaponLocomotionClips {
  switch (weaponType ?? 'fist') {
    case 'spear_staff':
      return { idle: 'combat_idle_staff', walk: 'walk_staff', run: 'run_staff' }
    case 'saber':
      return { idle: 'combat_idle_saber', walk: 'walk_saber', run: 'run_saber' }
    case 'sword':
      return { idle: 'combat_idle_sword', walk: 'walk_sword', run: 'run_sword' }
    case 'dual':
    case 'dual_dagger':
    case 'fan':
    case 'hidden_weapon':
    case 'hidden_flute':
      return { idle: 'combat_idle_dual', walk: 'walk_dual', run: 'run_dual' }
    default:
      return { idle: 'combat_idle_fist', walk: 'walk_fist', run: 'run_fist' }
  }
}

export interface HeroEquipmentVisualOptions {
  readonly inCombat?: boolean
  readonly battleStanceId?: HeroBattleStanceId
  readonly relaxedIdleClip?: string
  readonly lowHpInjured?: boolean
  readonly fluteWeaponId?: string
  readonly daggerWeaponId?: string
}

export interface HeroEquipmentVisualResult {
  readonly heroCelPose: string
  readonly weaponVisible: boolean
  readonly activeModularWeaponId: string | null
  readonly offhandSwordVisible: boolean
  readonly offhandModularWeaponId?: string | null
}

const DUAL_OFFHAND_WEAPONS = new Set(['dual'])

/** Roll random relaxed idle clips out of combat without immediate repeats, switching every 4.5..7.5s. */
export class Ws3dHeroRelaxedIdleRoller {
  private readonly rng: () => number
  private currentClip: string
  private nextSwapAtSec = 0
  private wasOutOfCombatIdle = false

  constructor(rng: () => number = Math.random) {
    this.rng = rng
    this.currentClip = RELAXED_IDLE_CLIPS[0]
  }

  private pickNextClip(): string {
    const candidates = RELAXED_IDLE_CLIPS.filter((c) => c !== this.currentClip)
    const idx = Math.floor(Math.max(0, Math.min(0.999999, this.rng())) * candidates.length)
    return candidates[idx] ?? RELAXED_IDLE_CLIPS[0]
  }

  public step(isOutOfCombatIdle: boolean, elapsedSec: number): string {
    if (!isOutOfCombatIdle) {
      this.wasOutOfCombatIdle = false
      return this.currentClip
    }
    if (!this.wasOutOfCombatIdle || elapsedSec >= this.nextSwapAtSec) {
      this.currentClip = this.pickNextClip()
      this.nextSwapAtSec = elapsedSec + 4.5 + this.rng() * 3.0
      this.wasOutOfCombatIdle = true
    }
    return this.currentClip
  }
}

function resolveOutOfCombatVisualState(
  poseKey: string,
  lowHpInjured: boolean,
  relaxedIdleClip?: string,
): HeroEquipmentVisualResult {
  let heroCelPose = poseKey
  if (poseKey === 'idle') heroCelPose = lowHpInjured ? HERO_INJURED_IDLE_CLIP : (relaxedIdleClip ?? RELAXED_IDLE_CLIPS[0])
  else if (poseKey === 'walk') heroCelPose = 'walk_relaxed'
  else if (poseKey === 'run') heroCelPose = 'run_relaxed'
  return {
    heroCelPose,
    weaponVisible: false,
    activeModularWeaponId: null,
    offhandSwordVisible: false,
    offhandModularWeaponId: null,
  }
}

function resolvePoseClip(poseKey: string, idleClip: string, walkClip: string, runClip: string): string {
  if (poseKey === 'idle') return idleClip
  if (poseKey === 'walk') return walkClip
  if (poseKey === 'run') return runClip
  return poseKey
}

export function resolveHeroVisualState(
  poseKey: string,
  equippedWeaponType: string | undefined,
  staffWeaponId: string,
  saberWeaponId = 'wp3001a_saber',
  swordWeaponId = 'wp2001a_sword',
  stanceVisualMode?: string,
  options: HeroEquipmentVisualOptions = {},
): HeroEquipmentVisualResult {
  if (poseKey === 'rest') {
    return {
      heroCelPose: HERO_LOTUS_REST_CLIP,
      weaponVisible: false,
      activeModularWeaponId: null,
      offhandSwordVisible: false,
      offhandModularWeaponId: null,
    }
  }
  const lowHpInjured = Boolean(options.lowHpInjured)
  if (!(options.inCombat ?? true)) {
    return resolveOutOfCombatVisualState(poseKey, lowHpInjured, options.relaxedIdleClip)
  }

  if (stanceVisualMode === 'floating_back_swords' || options.battleStanceId === 'sword_spirit') {
    const idleClip = lowHpInjured ? HERO_INJURED_IDLE_CLIP : 'combat_idle_kiem_chi'
    return {
      heroCelPose: resolvePoseClip(poseKey, idleClip, 'walk_fist', 'run_fist'),
      weaponVisible: false,
      activeModularWeaponId: null,
      offhandSwordVisible: false,
      offhandModularWeaponId: null,
    }
  }

  const wType = equippedWeaponType ?? 'fist'
  const loco = resolveHeroWeaponLocomotionClips(wType)
  const fluteId = options.fluteWeaponId ?? HERO_FLUTE_WEAPON_ID
  const modularByType: Readonly<Record<string, string>> = {
    spear_staff: staffWeaponId,
    saber: saberWeaponId,
    sword: swordWeaponId,
    dual: swordWeaponId,
    fan: fluteId,
    hidden_flute: fluteId,
  }
  const concealedHands = wType === 'dual_dagger' || wType === 'hidden_weapon'
  const activeModularWeaponId = modularByType[wType] ?? null
  const offhandSwordVisible = DUAL_OFFHAND_WEAPONS.has(wType)
  const idleStance = lowHpInjured
    ? HERO_INJURED_IDLE_CLIP
    : (options.battleStanceId ? BATTLE_STANCE_CLIP_BY_ID[options.battleStanceId] : loco.idle)
  return {
    heroCelPose: resolvePoseClip(poseKey, idleStance, loco.walk, loco.run),
    weaponVisible: !concealedHands && wType !== 'fist' && !activeModularWeaponId,
    activeModularWeaponId,
    offhandSwordVisible,
    offhandModularWeaponId: offhandSwordVisible ? activeModularWeaponId : null,
  }
}
