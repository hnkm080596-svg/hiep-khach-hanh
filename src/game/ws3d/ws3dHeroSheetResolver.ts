// Pure animation, mount, ambient weather/night, and silhouette anchor resolver for hero_mortal_auth.

import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { resolveHeroEquipmentVisuals } from './ws3dActorUi'
import type { Ws3dOverworldFishingVisualState } from './ws3dOverworldFishingRig'
import type { ModularHairId, ModularOutfitId } from './ws3dModularWardrobe'
import type { Rig2dLoadedActorBundle } from './ws3dRig2dLoader'
import { createRig2dPlaybackState, resolveRig2dClipName, stepRig2dPlayback, type Rig2dPlaybackState } from './ws3dRig2dPlayback'
import { resolveHeroRig2dLoadout } from './ws3dRig2dWardrobe'

export const HERO_MORTAL_AUTH_PACK_ID = 'hero_mortal_auth' as const
export const HERO_MORTAL_FOOT_LABEL_Y = 2.55
export const HERO_MORTAL_MOUNTED_LABEL_Y = 3.15
export const HERO_MORTAL_FOOT_SHADOW_SCALE = 0.82
export const HERO_MORTAL_MOUNTED_SHADOW_SCALE_X = 1.35
export const HERO_MORTAL_MOUNTED_SHADOW_SCALE_Z = 1.05
const HERO_MORTAL_NIGHT_LANTERN_THRESHOLD = 0.45

export interface HeroSheetClipInput {
  readonly player: WorldActorVisualState
  readonly poseKey: string
  readonly heroIsMoving: boolean
  readonly lowHpInjured: boolean
  readonly choreoClipOverride: string | undefined
  readonly fishingState: Ws3dOverworldFishingVisualState | null
  readonly activeStationSpotId: string | null
  readonly mountToggleEnabled: boolean
  readonly activeWeather: string | undefined
  readonly nightFactor: number
  readonly qiBurstActive?: boolean
  readonly triggeredActionClip?: string | null
  readonly suppressNightLantern?: boolean
}

export interface HeroSheetClipResolution {
  readonly clipName: string
  readonly isMounted: boolean
  readonly labelOffsetY: number
  readonly shadowScaleX: number
  readonly shadowScaleZ: number
}

export function isHeroMortalSheetPack(packId: string | null | undefined): boolean {
  return (packId?.trim() || '') === HERO_MORTAL_AUTH_PACK_ID
}

export function isHeroSheetSpinClip(clipName: string | null | undefined): boolean {
  const c = clipName?.trim() ?? ''
  return c === 'skill_tl_phuc_ma_18_spin_stand' || c === 'skill_tl_phuc_ma_18_spin_move'
}

export function isHeroSheetCombatActionClip(clipName: string): boolean {
  return (
    clipName === 'agile_dash' ||
    clipName === 'khinh_cong_leap' ||
    clipName === 'khinh_cong_descend' ||
    clipName === 'spin_attack'
  )
}

function footResult(clipName: string): HeroSheetClipResolution {
  return {
    clipName,
    isMounted: false,
    labelOffsetY: HERO_MORTAL_FOOT_LABEL_Y,
    shadowScaleX: HERO_MORTAL_FOOT_SHADOW_SCALE,
    shadowScaleZ: HERO_MORTAL_FOOT_SHADOW_SCALE,
  }
}

function mountedResult(clipName: string): HeroSheetClipResolution {
  return {
    clipName,
    isMounted: true,
    labelOffsetY: HERO_MORTAL_MOUNTED_LABEL_Y,
    shadowScaleX: HERO_MORTAL_MOUNTED_SHADOW_SCALE_X,
    shadowScaleZ: HERO_MORTAL_MOUNTED_SHADOW_SCALE_Z,
  }
}

function resolveFishingSheetClip(state: Ws3dOverworldFishingVisualState): string {
  if (state.phase === 'casting') return 'art_cau_ca_cast'
  if (state.phase === 'waiting') return 'art_cau_ca_wait'
  if (state.phase === 'bite') return 'art_cau_ca_bite'
  if (state.phase === 'won') return 'art_cau_ca_won'
  if (state.phase === 'lost') return 'art_cau_ca_lost'
  return 'art_cau_ca'
}

function isStationOrJumpClip(clip: string): boolean {
  return (
    clip.startsWith('art_') ||
    clip.startsWith('drill_') ||
    clip.startsWith('jump_') ||
    clip === 'drink_seated' ||
    clip === 'read_scroll_stand' ||
    clip === 'woodcut' ||
    clip === 'open_chest' ||
    clip === 'flute_play' ||
    clip === 'flute_play_stand_loop' ||
    clip === 'flute_play_move_loop' ||
    clip === 'qi_burst' ||
    clip === 'bow' ||
    clip === 'kneel_pray' ||
    clip === 'drink_wine'
  )
}

function resolveAgileSheetClip(clip: string): string | null {
  if (!clip) return null
  if (clip === 'khinh_cong_descend') return 'khinh_cong_descend'
  if (clip === 'jump_land' || clip === 'jump_air' || clip === 'jump_start' || clip === 'jump_backflip') {
    return clip
  }
  if (
    clip === 'khinh_cong_leap' ||
    clip === 'skill_tl_van_phat_leap' ||
    clip === 'skill_tl_van_phat_leap_1to1' ||
    clip === 'skill_vd_dap_hac_backleap'
  ) {
    return 'khinh_cong_leap'
  }
  if (
    clip === 'agile_dash' ||
    clip === 'skill_vd_luu_van_dash' ||
    clip.includes('luu_van') ||
    clip.includes('lang_ba') ||
    clip.includes('kim_nhan')
  ) {
    return 'agile_dash'
  }
  return null
}

function resolveLocomotionClip(poseKey: string, heroIsMoving: boolean, lowHpInjured: boolean): string {
  if (heroIsMoving) return poseKey === 'walk' ? 'walk' : 'run'
  return lowHpInjured ? 'idle_relaxed_03' : 'idle'
}

function isHurtClip(poseKey: string, clip: string): boolean {
  return poseKey === 'hurt' || clip === 'hurt' || clip.startsWith('hurt_')
}

function resolveOutOfCombatSheetClip(input: HeroSheetClipInput): HeroSheetClipResolution {
  const { player, poseKey, heroIsMoving, lowHpInjured } = input
  if ((player.mountTier ?? 0) >= 1 && input.mountToggleEnabled && !input.activeStationSpotId) {
    const mountClip = heroIsMoving ? (poseKey === 'walk' ? 'mount_walk' : 'mount_run') : 'mount_idle'
    return mountedResult(mountClip)
  }
  const weatherKey = (input.activeWeather ?? '').toLowerCase()
  if (!input.activeStationSpotId && (weatherKey === 'rain' || weatherKey === 'storm')) {
    return footResult(heroIsMoving ? 'umbrella_walk' : 'umbrella_idle')
  }
  if (!input.activeStationSpotId && !input.suppressNightLantern && input.nightFactor >= HERO_MORTAL_NIGHT_LANTERN_THRESHOLD) {
    return footResult(heroIsMoving ? 'lantern_walk' : 'lantern_idle')
  }
  return footResult(resolveLocomotionClip(poseKey, heroIsMoving, lowHpInjured))
}

function normalizeHeroSheetStationClip(clip: string): string {
  // hero_mortal_auth baked art_cong_tuong from FaMu (woodcut axe chop); use stove/workbench tending pose art_y_thuat instead.
  if (clip === 'art_cong_tuong') return 'art_y_thuat'
  if (clip === 'flute_play_stand_loop' || clip === 'flute_play_move_loop') return 'flute_play'
  return clip
}

export function resolveHeroMortalSheetClip(input: HeroSheetClipInput): HeroSheetClipResolution {
  const { player, poseKey, heroIsMoving, lowHpInjured } = input
  if (!player.alive || poseKey === 'die') return footResult('die')
  if (input.fishingState?.active) return footResult(resolveFishingSheetClip(input.fishingState))
  if (input.qiBurstActive) return footResult('qi_burst')

  const rawActiveClip = player.activeAnimClip?.trim() ?? ''
  const choreoClip = input.choreoClipOverride?.trim() ?? ''
  if (choreoClip && isStationOrJumpClip(choreoClip)) {
    return footResult(normalizeHeroSheetStationClip(choreoClip))
  }
  if (!choreoClip && rawActiveClip === 'art_cong_tuong' && !player.inCombat && !heroIsMoving) {
    return footResult('art_y_thuat')
  }
  if (poseKey === 'rest' || player.isResting) return footResult('rest')
  if (isHeroSheetSpinClip(rawActiveClip)) return footResult('spin_attack')

  const agileClip = resolveAgileSheetClip(rawActiveClip) ?? resolveAgileSheetClip(choreoClip)
  if (agileClip) return footResult(agileClip)
  if (isHurtClip(poseKey, rawActiveClip)) return footResult('hurt')
  if (player.inCombat || poseKey === 'attack') {
    return footResult(resolveLocomotionClip(poseKey, heroIsMoving, lowHpInjured))
  }
  const triggeredClip = input.triggeredActionClip?.trim() ?? ''
  if (triggeredClip && !player.isMoving && isStationOrJumpClip(triggeredClip)) {
    return footResult(normalizeHeroSheetStationClip(triggeredClip))
  }
  return resolveOutOfCombatSheetClip(input)
}

export function isHeroSaddleOrHandheldLanternLit(input: {
  readonly heroVisible: boolean
  readonly clipName: string
  readonly isMounted: boolean
  readonly nightFactor: number
  readonly inCombat: boolean
  readonly activeStationSpotId?: string | null
  readonly suppressNightLantern?: boolean
}): boolean {
  if (!input.heroVisible) return false
  if (input.clipName === 'lantern_idle' || input.clipName === 'lantern_walk') return !input.suppressNightLantern
  return (
    input.isMounted &&
    !input.inCombat &&
    !input.suppressNightLantern &&
    !input.activeStationSpotId &&
    input.nightFactor >= HERO_MORTAL_NIGHT_LANTERN_THRESHOLD
  )
}

function resolveHeroBankClipName(bundle: Rig2dLoadedActorBundle | null, clipName: string): string {
  if (!bundle || bundle.bank.clips.size === 0) return clipName
  const resolved = resolveRig2dClipName((id) => bundle.bank.clips.has(id), clipName)
  return bundle.bank.clips.has(resolved) ? resolved : (bundle.bank.clips.keys().next().value ?? resolved)
}

export function resolveLegacyHeroActorParams(input: {
  readonly packId: string
  readonly heroBundle: Rig2dLoadedActorBundle | null
  readonly player: WorldActorVisualState
  readonly poseKey: string
  readonly relaxedIdle: string
  readonly lowHp: boolean
  readonly choreoClipOverride: string | undefined
  readonly hideHandWeapon: boolean
  readonly hairId: ModularHairId
  readonly outfitId: ModularOutfitId
  readonly dtSec: number
  readonly mirrorState: Rig2dPlaybackState
  readonly mirrorPackRef: { packId: string | null }
  readonly swordWeaponId: string
}): {
  readonly effectiveLoadoutClip: string
  readonly requestedHeroClip: string
  readonly hairId: ModularHairId | null
  readonly outfitId: ModularOutfitId | null
  readonly rightWeaponId: string | null
  readonly leftWeaponId: string | null
  readonly weaponVisible: boolean
  readonly blendParams: { blendFromClip?: string; blendFromTimeSec?: number; blendT?: number }
  readonly resetMirror?: Rig2dPlaybackState
} {
  const { packId, heroBundle, player, poseKey, lowHp } = input
  const effectiveRelaxedIdle = resolveHeroBankClipName(heroBundle, input.relaxedIdle)
  const equip = resolveHeroEquipmentVisuals(
    poseKey, player.equippedWeaponType, 'wp4002a_staff', 'wp3001a_saber', input.swordWeaponId, player.stanceVisualMode,
    { inCombat: player.inCombat, battleStanceId: player.battleStanceId, relaxedIdleClip: effectiveRelaxedIdle, lowHpInjured: lowHp },
  )
  const loadout = resolveHeroRig2dLoadout({
    packId, pose: poseKey, equippedWeaponType: player.equippedWeaponType, inCombat: player.inCombat,
    battleStanceId: player.battleStanceId, stanceVisualMode: player.stanceVisualMode,
    activeAnimClip: input.choreoClipOverride, relaxedIdleClip: effectiveRelaxedIdle,
    lowHpInjured: lowHp, hairId: input.hairId, outfitId: input.outfitId,
  })
  const rightWeaponId = input.hideHandWeapon ? null : loadout.rightWeaponId
  const leftWeaponId = input.hideHandWeapon ? null : loadout.leftWeaponId
  const effectiveLoadoutClip = resolveHeroBankClipName(heroBundle, loadout.clipName)
  const requestedHeroClip = resolveHeroBankClipName(heroBundle, input.choreoClipOverride || loadout.clipName)

  let blendParams: { blendFromClip?: string; blendFromTimeSec?: number; blendT?: number } = {}
  let resetMirror: Rig2dPlaybackState | undefined
  if (!heroBundle || heroBundle.bank.clips.size === 0) {
    if (input.mirrorPackRef.packId !== null) {
      resetMirror = createRig2dPlaybackState()
      input.mirrorPackRef.packId = null
    }
  } else {
    let activeMirror = input.mirrorState
    if (input.mirrorPackRef.packId !== packId) {
      activeMirror = createRig2dPlaybackState()
      resetMirror = activeMirror
      input.mirrorPackRef.packId = packId
    }
    const step = stepRig2dPlayback(activeMirror, {
      dtSec: input.dtSec, requestedClip: requestedHeroClip,
      hasClip: (id) => heroBundle.bank.clips.has(id),
      getDurationSec: (id) => (heroBundle.bank.clips.get(id)?.durationMs ?? 1000) / 1000,
      animSeq: player.activeAnimSeq, hurtSeq: player.hurtAnimSeq,
      startOffsetSec: player.activeAnimStartOffsetSec, comboEntryMode: player.comboEntryMode,
      animTimeScale: player.animTimeScale, attackSpeed: player.attackSpeed,
      inCombat: Boolean(player.inCombat),
    })
    if (
      step.blendFromClip &&
      step.blendFromTimeSec !== undefined &&
      step.blendT !== undefined &&
      heroBundle.bank.clips.has(step.blendFromClip)
    ) {
      blendParams = { blendFromClip: step.blendFromClip, blendFromTimeSec: step.blendFromTimeSec, blendT: step.blendT }
    }
  }
  return {
    effectiveLoadoutClip, requestedHeroClip, hairId: loadout.hairId, outfitId: loadout.outfitId,
    rightWeaponId, leftWeaponId, weaponVisible: input.hideHandWeapon ? false : equip.weaponVisible, blendParams, resetMirror,
  }
}
