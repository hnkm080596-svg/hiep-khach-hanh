// Pure Rig2D playback controller: 8-dir compass snapping, clip fallback, timeScale, hitstop, loop phase sync, and rotated 3D sockets.

import * as THREE from 'three'

export const RIG2D_COMPASS_DIRECTIONS = [
  'south',
  'south-east',
  'east',
  'north-east',
  'north',
  'north-west',
  'west',
  'south-west',
] as const

type Rig2dCompassDir = (typeof RIG2D_COMPASS_DIRECTIONS)[number]

export const COMPASS_TO_YAW_RAD: Readonly<Record<string, number>> = {
  south: 0,
  'south-east': Math.PI * 0.25,
  east: Math.PI * 0.5,
  'north-east': Math.PI * 0.75,
  north: Math.PI,
  'north-west': -Math.PI * 0.75,
  west: -Math.PI * 0.5,
  'south-west': -Math.PI * 0.25,
}

const ONE_SHOT_CLIPS = new Set([
  'die',
  'hurt',
  'attack',
  'parry',
  'rest_enter',
  'rest_exit',
  'sit_enter',
  'sit_exit',
  'crouch_enter',
  'crouch_exit',
  'forge_enter',
  'forge_exit',
  'run_stop',
  'draw_weapon',
  'sheath_weapon',
  'jump_start',
  'jump_backflip',
  'jump_land',
  'agile_dash',
  'khinh_cong_leap',
  'khinh_cong_descend',
  'qi_burst',
  'art_cau_ca_cast',
  'art_cau_ca_won',
  'art_cau_ca_lost',
  'bow',
  'open_chest',
  'kneel_pray',
  'drink_wine',
])

const RIG2D_CROSSFADE_DURATION_SEC = 0.15

const RIG2D_MIN_ANIM_TIME_SCALE = 0.35
const RIG2D_MAX_ANIM_TIME_SCALE = 3.5

export interface Rig2dPlaybackState {
  clipName: string
  requestedClip: string
  timeSec: number
  lastClipSeq: number
  lastHurtSeq: number
  npcPhaseOffsetSec: number
  npcPhaseSeeded: boolean
  hasSteppedOnce: boolean
  steadyTargetClip: string
  queuedTransitionClip: string | null
  queuedTargetClip: string | null
  blendFromClip: string | null
  blendFromTimeSec: number
  blendRemainingSec: number
  blendTotalSec: number
}

export interface Rig2dPlaybackStepInput {
  readonly dtSec: number
  readonly requestedClip: string
  readonly hasClip: (clipName: string) => boolean
  readonly getDurationSec: (clipName: string) => number
  readonly animSeq?: number
  readonly hurtSeq?: number
  readonly startOffsetSec?: number
  readonly comboEntryMode?: 'chained' | 'from_stance'
  readonly animTimeScale?: number
  readonly attackSpeed?: number
  readonly npcPhaseSeedId?: string | null
  readonly freezeTimeSec?: number | null
  readonly inCombat?: boolean
}

export interface Rig2dPlaybackStepResult {
  readonly clipName: string
  readonly timeSec: number
  readonly durationSec: number
  readonly loop: boolean
  readonly normalizedTimeSec: number
  readonly changedClip: boolean
  readonly blendFromClip?: string
  readonly blendFromTimeSec?: number
  readonly blendT?: number
  readonly transitionActive?: boolean
}

export function createRig2dPlaybackState(): Rig2dPlaybackState {
  return {
    clipName: 'idle',
    requestedClip: 'idle',
    timeSec: 0,
    lastClipSeq: -1,
    lastHurtSeq: -1,
    npcPhaseOffsetSec: 0,
    npcPhaseSeeded: false,
    hasSteppedOnce: false,
    steadyTargetClip: 'idle',
    queuedTransitionClip: null,
    queuedTargetClip: null,
    blendFromClip: null,
    blendFromTimeSec: 0,
    blendRemainingSec: 0,
    blendTotalSec: 0,
  }
}

export function snapDir8Index(actorYawRad: number, camYawRad: number): number {
  const relYaw = actorYawRad - camYawRad
  return ((Math.round(relYaw / (Math.PI * 0.25)) % 8) + 8) % 8
}

export function snapDir8(actorYawRad: number, camYawRad: number): Rig2dCompassDir {
  return RIG2D_COMPASS_DIRECTIONS[snapDir8Index(actorYawRad, camYawRad)] ?? 'south'
}

function isRepeatingClipKey(clipKey: string): boolean {
  if (ONE_SHOT_CLIPS.has(clipKey)) return false
  if (clipKey.endsWith('_enter') || clipKey.endsWith('_exit')) return false
  if (clipKey.endsWith('_loop')) return true
  if (
    clipKey.startsWith('combat_idle') ||
    clipKey.startsWith('idle_relaxed_') ||
    clipKey.startsWith('stance_') ||
    clipKey.startsWith('drill_weapon_') ||
    clipKey.startsWith('run_') ||
    clipKey.startsWith('walk_') ||
    clipKey.startsWith('art_cau_ca')
  ) {
    return true
  }
  return (
    !clipKey.startsWith('attack_') &&
    !clipKey.startsWith('skill_') &&
    !clipKey.startsWith('amkhi_') &&
    !clipKey.startsWith('parry_') &&
    !clipKey.startsWith('hurt_')
  )
}

function clampRig2dTimeScale(scale: number | undefined): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) return 1
  return Math.max(RIG2D_MIN_ANIM_TIME_SCALE, Math.min(RIG2D_MAX_ANIM_TIME_SCALE, scale))
}

function isAttackOrSkillClip(clipName: string): boolean {
  return clipName === 'attack' || clipName.startsWith('attack_') || clipName.startsWith('skill_') || clipName.startsWith('amkhi_')
}

function isHurtClip(clipName: string): boolean {
  return clipName === 'hurt' || clipName.startsWith('hurt_')
}

function resolveEffectiveRig2dTimeScale(
  requestedClip: string,
  resolvedClip: string,
  animTimeScale?: number,
  attackSpeed?: number,
): number {
  if (typeof animTimeScale === 'number' && Number.isFinite(animTimeScale)) {
    return clampRig2dTimeScale(animTimeScale)
  }
  if (isAttackOrSkillClip(requestedClip) || isAttackOrSkillClip(resolvedClip)) {
    return clampRig2dTimeScale(attackSpeed)
  }
  return 1
}

const CLIP_PREFIX_FALLBACK_RULES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['drill_noi_cong', ['rest']],
  ['drill_weapon_amluat', ['flute_play_stand_loop', 'flute_play', 'art_cam_nghe', 'drill_nganh_cong', 'idle']],
  ['drill_weapon_', ['drill_nganh_cong', 'attack', 'idle']],
  ['woodcut', ['art_cong_tuong', 'drill_nganh_cong', 'idle']],
  ['open_chest', ['art_trong_duoc', 'idle']],
  ['flute_play_move_loop', ['flute_play_stand_loop', 'flute_play', 'drill_weapon_amluat', 'run_dual', 'run', 'idle']],
  ['flute_play_', ['flute_play', 'drill_weapon_amluat', 'combat_idle_dual', 'idle']],
  ['flute_play', ['flute_play_stand_loop', 'drill_weapon_amluat', 'art_cam_nghe', 'idle']],
  ['art_cam_nghe', ['art_cam_ky_tra', 'drill_doc_sach', 'rest', 'idle']],
  ['art_ky_nghe', ['art_cam_ky_tra', 'drill_doc_sach', 'rest', 'idle']],
  ['art_y_thuat', ['art_y_doc_luyen_dan', 'art_trong_duoc', 'idle']],
  ['art_doc_thuat', ['art_y_doc_luyen_dan', 'art_trong_duoc', 'idle']],
  ['art_khai_khoang', ['art_cong_tuong', 'drill_nganh_cong', 'idle']],
  ['art_cau_ca_cast', ['art_cau_ca_wait', 'art_cau_ca', 'idle']],
  ['art_cau_ca_won', ['art_cau_ca', 'idle']],
  ['art_cau_ca_lost', ['art_cau_ca', 'idle']],
  ['art_cau_ca_wait', ['art_cau_ca', 'idle_relaxed_01', 'idle']],
  ['art_cau_ca_bite', ['art_cau_ca', 'art_cau_ca_wait', 'idle']],
  ['art_cau_ca', ['art_cau_ca_wait', 'idle']],
  ['mount_run', ['mount_walk', 'run', 'idle']],
  ['mount_walk', ['mount_idle', 'walk', 'idle']],
  ['mount_idle', ['idle']],
  ['umbrella_walk', ['umbrella_idle', 'walk', 'idle']],
  ['umbrella_idle', ['idle']],
  ['lantern_walk', ['lantern_idle', 'walk', 'idle']],
  ['lantern_idle', ['idle']],
  ['agile_dash', ['khinh_cong_leap', 'run', 'idle']],
  ['khinh_cong_leap', ['agile_dash', 'jump_start', 'run', 'idle']],
  ['khinh_cong_descend', ['jump_land', 'idle']],
  ['qi_burst', ['drill_nganh_cong', 'idle']],
  ['kneel_pray', ['bow', 'rest', 'idle']],
  ['drink_wine', ['drink_seated', 'art_tuu_nghe', 'idle']],
  ['drink_seated', ['art_tuu_nghe', 'rest', 'idle']],
  ['read_scroll_stand', ['drill_doc_sach', 'idle']],
  ['rest_enter', ['idle_relaxed_01', 'idle']],
  ['rest_exit', ['idle_relaxed_01', 'idle']],
  ['sit_enter', ['idle_relaxed_01', 'idle']],
  ['sit_exit', ['idle_relaxed_01', 'idle']],
  ['crouch_enter', ['idle_relaxed_01', 'idle']],
  ['crouch_exit', ['idle_relaxed_01', 'idle']],
  ['forge_enter', ['idle_relaxed_01', 'idle']],
  ['forge_exit', ['idle_relaxed_01', 'idle']],
  ['run_stop', ['idle_relaxed_01', 'idle']],
  ['draw_weapon', ['combat_idle_fist', 'idle']],
  ['sheath_weapon', ['idle_relaxed_01', 'idle']],
  ['jump_start', ['run_relaxed', 'run', 'idle']],
  ['jump_air', ['run_relaxed', 'run', 'idle']],
  ['jump_backflip', ['jump_air', 'run_relaxed', 'run', 'idle']],
  ['jump_land', ['run_stop', 'idle_relaxed_01', 'idle']],
  ['idle_relaxed_', ['idle']],
  ['walk_relaxed', ['walk']],
  ['run_relaxed', ['run']],
  ['stance_sword_', ['combat_idle_sword', 'combat_idle_single', 'combat_idle_fist']],
  ['stance_saber_', ['combat_idle_saber', 'combat_idle_fist']],
  ['stance_staff_', ['combat_idle_staff', 'combat_idle_fist']],
  ['stance_dual_', ['combat_idle_dual', 'combat_idle_fist']],
  ['stance_fist_', ['combat_idle_fist']],
  ['combat_idle_sword', ['combat_idle_single', 'combat_idle_fist']],
  ['combat_idle', ['combat_idle_fist']],
  ['run_', ['run', 'walk']],
  ['walk_', ['walk', 'run']],
  ['stance_', ['combat_idle_fist']],
  ['skill_vd_luu_van_dash', ['agile_dash', 'run', 'idle']],
  ['skill_tl_van_phat_leap', ['khinh_cong_leap', 'agile_dash', 'run', 'idle']],
  ['skill_tl_phuc_ma_18_spin_stand', ['skill_vd_dat_ma_spin_stand_loop', 'parry', 'attack']],
  ['skill_tl_phuc_ma_18_spin_move', ['skill_vd_dat_ma_spin_move_loop', 'run', 'attack']],
  ['skill_vd_dap_hac_backleap', ['khinh_cong_leap', 'agile_dash', 'run', 'idle']],
  ['skill_', ['attack']],
  ['attack_', ['attack']],
  ['amkhi_', ['drill_weapon_amkhi', 'attack']],
  ['hurt_', ['hurt']],
  ['parry_', ['parry']],
  ['rest_', ['rest']],
]

export function resolveRig2dClipName(
  hasClip: (clipName: string) => boolean,
  requestedClip: string,
): string {
  if (hasClip(requestedClip)) return requestedClip

  for (const [prefix, candidates] of CLIP_PREFIX_FALLBACK_RULES) {
    if (!requestedClip.startsWith(prefix)) continue
    for (const candidate of candidates) {
      if (hasClip(candidate)) return candidate
    }
  }
  return hasClip('idle') ? 'idle' : requestedClip
}

function isLoopSyncPair(prevClip: string, nextClip: string): boolean {
  const prevWalkRun = prevClip.startsWith('walk') || prevClip.startsWith('run')
  const nextWalkRun = nextClip.startsWith('walk') || nextClip.startsWith('run')
  if (prevWalkRun && nextWalkRun) return true
  return prevClip.endsWith('_loop') && nextClip.endsWith('_loop')
}

export function computeNpcDeterministicPhaseSec(npcId: string, cycleSec = 4.0): number {
  let hash = 2166136261
  for (let i = 0; i < npcId.length; i += 1) {
    hash ^= npcId.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const unit = (hash >>> 0) / 0xffffffff
  return unit * Math.max(0.01, cycleSec)
}

function normalizeRig2dSampleTime(timeSec: number, durationSec: number, loop: boolean): number {
  const dur = Math.max(0, durationSec)
  if (dur <= 1e-4) return 0
  if (loop) {
    return ((timeSec % dur) + dur) % dur
  }
  return Math.max(0, Math.min(dur, timeSec))
}

function resolveTransitionStartSec(
  state: Rig2dPlaybackState,
  prevClip: string,
  prevDurationSec: number,
  nextClip: string,
  nextDurationSec: number,
  input: Rig2dPlaybackStepInput,
): number {
  if (input.comboEntryMode === 'from_stance') {
    return 0
  }
  if (
    typeof input.startOffsetSec === 'number' &&
    Number.isFinite(input.startOffsetSec) &&
    input.startOffsetSec > 0
  ) {
    return Math.min(input.startOffsetSec, Math.max(0, nextDurationSec - 0.05))
  }
  if (isLoopSyncPair(prevClip, nextClip) && prevDurationSec > 1e-4 && nextDurationSec > 1e-4) {
    const phase01 = (((state.timeSec % prevDurationSec) + prevDurationSec) % prevDurationSec) / prevDurationSec
    return phase01 * nextDurationSec
  }
  if (input.npcPhaseSeedId && isRepeatingClipKey(nextClip)) {
    if (!state.npcPhaseSeeded) {
      state.npcPhaseOffsetSec = computeNpcDeterministicPhaseSec(
        input.npcPhaseSeedId,
        Math.max(0.5, nextDurationSec),
      )
      state.npcPhaseSeeded = true
    }
    return nextDurationSec > 1e-4 ? state.npcPhaseOffsetSec % nextDurationSec : 0
  }
  return 0
}

function isLotusPostureClip(clipName: string): boolean {
  return clipName === 'rest' || clipName === 'drill_noi_cong'
}

function isSitStationClip(clipName: string): boolean {
  return clipName === 'art_cam_nghe' || clipName === 'art_ky_nghe' || clipName === 'drill_doc_sach'
}

function isCrouchStationClip(clipName: string): boolean {
  return clipName === 'art_y_thuat' || clipName === 'art_doc_thuat'
}

function isForgeStationClip(clipName: string): boolean {
  return clipName === 'art_cong_tuong'
}

function isRunningLocomotionClip(clipName: string): boolean {
  return clipName === 'run' || (clipName.startsWith('run_') && clipName !== 'run_stop')
}

function isRelaxedIdleClip(clipName: string): boolean {
  return clipName === 'idle' || clipName.startsWith('idle_relaxed_')
}

function isCombatIdleClip(clipName: string): boolean {
  return clipName.startsWith('combat_idle') || clipName.startsWith('stance_')
}

function isLotusSafeStandingClip(clipName: string): boolean {
  return (
    isRelaxedIdleClip(clipName) ||
    isCombatIdleClip(clipName) ||
    clipName === 'umbrella_idle' ||
    clipName === 'lantern_idle' ||
    clipName === 'mount_idle'
  )
}

function isSafeLocomotionClip(clipName: string): boolean {
  return (
    clipName === 'walk' ||
    clipName.startsWith('walk_') ||
    isRunningLocomotionClip(clipName) ||
    clipName === 'umbrella_walk' ||
    clipName === 'lantern_walk' ||
    clipName === 'mount_walk' ||
    clipName === 'mount_run'
  )
}

function isImmediateInterruptTarget(clipName: string, fromSteady = '', inCombat = false): boolean {
  if (
    clipName === 'die' ||
    isAttackOrSkillClip(clipName) ||
    isHurtClip(clipName) ||
    clipName === 'parry' ||
    clipName.startsWith('parry_') ||
    clipName.startsWith('jump_') ||
    clipName === 'agile_dash' ||
    clipName === 'khinh_cong_leap' ||
    clipName === 'khinh_cong_descend'
  ) {
    return true
  }
  if (inCombat && isLotusPostureClip(fromSteady)) {
    return true
  }
  if (isLotusPostureClip(fromSteady) && !inCombat && isSafeLocomotionClip(clipName)) {
    return false
  }
  if (isSafeLocomotionClip(clipName)) {
    return true
  }
  return (
    (clipName.startsWith('mount_') && clipName !== 'mount_idle') ||
    (clipName.startsWith('umbrella_') && clipName !== 'umbrella_idle') ||
    (clipName.startsWith('lantern_') && clipName !== 'lantern_idle')
  )
}

const STATION_PAIR_TRANSITIONS: readonly {
  readonly match: (clipName: string) => boolean
  readonly enterClip: string
  readonly exitClip: string
}[] = [
  { match: isSitStationClip, enterClip: 'sit_enter', exitClip: 'sit_exit' },
  { match: isCrouchStationClip, enterClip: 'crouch_enter', exitClip: 'crouch_exit' },
  { match: isForgeStationClip, enterClip: 'forge_enter', exitClip: 'forge_exit' },
]

function selectTier1TransitionClip(
  fromSteady: string,
  toTarget: string,
  hasClip: (clipName: string) => boolean,
  inCombat = false,
): string | null {
  if (fromSteady === toTarget || isImmediateInterruptTarget(toTarget, fromSteady, inCombat)) return null
  const toStandingIdle = isLotusSafeStandingClip(toTarget)
  if (!isLotusPostureClip(fromSteady) && isLotusPostureClip(toTarget) && hasClip('rest_enter')) return 'rest_enter'
  if (isLotusPostureClip(fromSteady) && !inCombat && (toStandingIdle || isSafeLocomotionClip(toTarget)) && hasClip('rest_exit')) {
    return 'rest_exit'
  }
  for (const pair of STATION_PAIR_TRANSITIONS) {
    if (!pair.match(fromSteady) && pair.match(toTarget) && hasClip(pair.enterClip)) return pair.enterClip
    if (pair.match(fromSteady) && toStandingIdle && hasClip(pair.exitClip)) return pair.exitClip
  }
  if (isRunningLocomotionClip(fromSteady) && toStandingIdle && hasClip('run_stop')) return 'run_stop'
  if (isRelaxedIdleClip(fromSteady) && isCombatIdleClip(toTarget) && hasClip('draw_weapon')) return 'draw_weapon'
  if (isCombatIdleClip(fromSteady) && isRelaxedIdleClip(toTarget) && hasClip('sheath_weapon')) return 'sheath_weapon'
  return null
}

export function previewRig2dQueuedTransitionClip(
  state: Pick<
    Rig2dPlaybackState,
    'hasSteppedOnce' | 'clipName' | 'timeSec' | 'steadyTargetClip' | 'queuedTransitionClip' | 'queuedTargetClip'
  >,
  requestedClip: string,
  hasClip: (clipName: string) => boolean,
  getDurationSec: (clipName: string) => number,
  inCombat = false,
): string | null {
  const resolvedTarget = resolveRig2dClipName(hasClip, requestedClip)
  if (!state.hasSteppedOnce) return null
  if (isImmediateInterruptTarget(resolvedTarget, state.steadyTargetClip, inCombat)) return null
  if (state.queuedTransitionClip) {
    if (resolvedTarget !== state.queuedTargetClip) {
      const altTransition = selectTier1TransitionClip(state.steadyTargetClip, resolvedTarget, hasClip, inCombat)
      return altTransition ?? null
    }
    const qDur = Math.max(0.01, getDurationSec(state.queuedTransitionClip))
    if (state.clipName === state.queuedTransitionClip && state.timeSec + 1e-4 >= qDur) {
      return null
    }
    return state.queuedTransitionClip
  }
  return selectTier1TransitionClip(state.steadyTargetClip, resolvedTarget, hasClip, inCombat)
}

function resolveSteppedTransitionClip(
  state: Rig2dPlaybackState,
  resolvedTarget: string,
  input: Rig2dPlaybackStepInput,
): string {
  const inCombat = Boolean(input.inCombat)
  if (!state.hasSteppedOnce) {
    state.steadyTargetClip = resolvedTarget
    return resolvedTarget
  }
  if (isImmediateInterruptTarget(resolvedTarget, state.steadyTargetClip, inCombat)) {
    state.queuedTransitionClip = null
    state.queuedTargetClip = null
    state.steadyTargetClip = resolvedTarget
    return resolvedTarget
  }
  if (state.queuedTransitionClip) {
    if (resolvedTarget !== state.queuedTargetClip) {
      const altTransition = selectTier1TransitionClip(state.steadyTargetClip, resolvedTarget, input.hasClip, inCombat)
      if (altTransition === state.queuedTransitionClip) {
        state.queuedTargetClip = resolvedTarget
      } else if (altTransition) {
        state.queuedTransitionClip = altTransition
        state.queuedTargetClip = resolvedTarget
        return altTransition
      } else {
        state.queuedTransitionClip = null
        state.queuedTargetClip = null
        state.steadyTargetClip = resolvedTarget
        return resolvedTarget
      }
    }
    const qDur = Math.max(0.01, input.getDurationSec(state.queuedTransitionClip))
    if (state.clipName === state.queuedTransitionClip && state.timeSec + 1e-4 >= qDur) {
      const doneTarget = state.queuedTargetClip ?? resolvedTarget
      state.queuedTransitionClip = null
      state.queuedTargetClip = null
      state.steadyTargetClip = doneTarget
      return doneTarget
    }
    return state.queuedTransitionClip
  }
  const queued = selectTier1TransitionClip(state.steadyTargetClip, resolvedTarget, input.hasClip, inCombat)
  if (queued) {
    state.queuedTransitionClip = queued
    state.queuedTargetClip = resolvedTarget
    return queued
  }
  state.steadyTargetClip = resolvedTarget
  return resolvedTarget
}

function stepRig2dCrossfade(
  state: Rig2dPlaybackState,
  prevClip: string,
  prevNormTimeSec: number,
  clipChanged: boolean,
  dt: number,
  getDurationSec: (clipName: string) => number,
): void {
  if (clipChanged && state.hasSteppedOnce) {
    state.blendFromClip = prevClip
    state.blendFromTimeSec = prevNormTimeSec
    state.blendTotalSec = RIG2D_CROSSFADE_DURATION_SEC
    state.blendRemainingSec = RIG2D_CROSSFADE_DURATION_SEC
  }
  if (!state.blendFromClip || state.blendRemainingSec <= 0) return
  state.blendRemainingSec = Math.max(0, state.blendRemainingSec - dt)
  const fromDur = Math.max(0.01, getDurationSec(state.blendFromClip))
  state.blendFromTimeSec = normalizeRig2dSampleTime(state.blendFromTimeSec + dt, fromDur, isRepeatingClipKey(state.blendFromClip))
  if (state.blendRemainingSec <= 1e-5) {
    state.blendFromClip = null
    state.blendRemainingSec = 0
    state.blendTotalSec = 0
  }
}

export function stepRig2dPlayback(
  state: Rig2dPlaybackState,
  input: Rig2dPlaybackStepInput,
): Rig2dPlaybackStepResult {
  const prevClip = state.clipName
  const prevDurationSec = Math.max(0, input.getDurationSec(prevClip))
  const prevNormTimeSec = normalizeRig2dSampleTime(state.timeSec, prevDurationSec, isRepeatingClipKey(prevClip))
  const resolvedTarget = resolveRig2dClipName(input.hasClip, input.requestedClip)

  const hurtTarget = isHurtClip(input.requestedClip) || isHurtClip(resolvedTarget)
  const seqTriggered = hurtTarget
    ? input.hurtSeq !== undefined && input.hurtSeq !== state.lastHurtSeq
    : input.animSeq !== undefined && input.animSeq !== state.lastClipSeq
  if (input.animSeq !== undefined) state.lastClipSeq = input.animSeq
  if (input.hurtSeq !== undefined) state.lastHurtSeq = input.hurtSeq

  const nextClip = resolveSteppedTransitionClip(state, resolvedTarget, input)
  const nextDurationSec = Math.max(0, input.getDurationSec(nextClip))
  const loop = isRepeatingClipKey(nextClip)
  const clipChanged = nextClip !== prevClip
  const shouldRestart = clipChanged || seqTriggered || (!loop && !state.queuedTransitionClip && input.requestedClip !== state.requestedClip)

  if (shouldRestart) {
    state.timeSec = resolveTransitionStartSec(state, prevClip, prevDurationSec, nextClip, nextDurationSec, input)
    state.clipName = nextClip
    state.requestedClip = input.requestedClip
  } else if (!state.hasSteppedOnce && input.npcPhaseSeedId && loop && !state.npcPhaseSeeded) {
    state.npcPhaseOffsetSec = computeNpcDeterministicPhaseSec(input.npcPhaseSeedId, Math.max(0.5, nextDurationSec))
    state.npcPhaseSeeded = true
    state.timeSec = nextDurationSec > 1e-4 ? state.npcPhaseOffsetSec % nextDurationSec : 0
  }

  const dt = Number.isFinite(input.dtSec) ? Math.max(0, input.dtSec) : 0
  if (typeof input.freezeTimeSec === 'number' && Number.isFinite(input.freezeTimeSec)) {
    state.timeSec = input.freezeTimeSec
  } else if (!shouldRestart || loop || state.queuedTransitionClip !== null) {
    const scale = resolveEffectiveRig2dTimeScale(input.requestedClip, nextClip, input.animTimeScale, input.attackSpeed)
    state.timeSec += dt * scale
    if (!loop && nextDurationSec > 0 && state.timeSec > nextDurationSec) state.timeSec = nextDurationSec
  }

  stepRig2dCrossfade(state, prevClip, prevNormTimeSec, clipChanged, dt, input.getDurationSec)
  state.hasSteppedOnce = true
  const normalizedTimeSec = normalizeRig2dSampleTime(state.timeSec, nextDurationSec, loop)
  const hasBlend = Boolean(state.blendFromClip && state.blendTotalSec > 0 && state.blendRemainingSec > 0)
  return {
    clipName: nextClip,
    timeSec: state.timeSec,
    durationSec: nextDurationSec,
    loop,
    normalizedTimeSec,
    changedClip: clipChanged,
    ...(hasBlend && state.blendFromClip
      ? {
          blendFromClip: state.blendFromClip,
          blendFromTimeSec: state.blendFromTimeSec,
          blendT: Number(Math.max(0, Math.min(1, 1 - state.blendRemainingSec / state.blendTotalSec)).toFixed(4)),
        }
      : {}),
    ...(state.queuedTransitionClip ? { transitionActive: true } : {}),
  }
}

export function rotateLocalOffsetByYaw(
  originWorld: THREE.Vector3,
  localOffset: { readonly x: number; readonly y: number; readonly z: number },
  yawRad: number,
  scale = 1,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const c = Math.cos(yawRad)
  const s = Math.sin(yawRad)
  const lx = localOffset.x * scale
  const ly = localOffset.y * scale
  const lz = localOffset.z * scale
  return out.set(
    originWorld.x + lx * c + lz * s,
    originWorld.y + ly,
    originWorld.z - lx * s + lz * c,
  )
}
