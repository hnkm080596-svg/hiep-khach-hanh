// Extracted Hero Agile Motion helper keeping ws3dActorLayer strictly < 700 LOC.
// Owns:
// 1) Ground leap/skim arcs (Kim Nhan 0.34s/0.42m, Nhat Vi 0.25s/0.06m water-skim, Lac Tinh)
// 2) The Van Tung 2-stage aerial X/Z glide interpolation + airborneHeightM elevation
// 3) Lang Ba Vi Bo 0.28s out-and-back "ne nhe sat mep" micro-sidestep visual offset

import type * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import { SHAOLIN_LAC_TINH_LAND_DELAY_SEC, SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC } from './ws3dVfxShaolinStaff'

export interface LeapArcSpec {
  readonly takeoffDelaySec: number
  readonly landSec: number
  readonly peakHeightM?: number
}

export const LEAP_ARC_SPEC_BY_CLIP: Readonly<Record<string, LeapArcSpec>> = {
  skill_tl_van_phat_leap: { takeoffDelaySec: 0, landSec: 0.28, peakHeightM: 0.58 },
  skill_tl_van_phat_leap_1to1: { takeoffDelaySec: 0, landSec: 0.28, peakHeightM: 0.58 },
  skill_vd_lac_tinh: { takeoffDelaySec: SHAOLIN_LAC_TINH_TAKEOFF_DELAY_SEC, landSec: SHAOLIN_LAC_TINH_LAND_DELAY_SEC },
  skill_vd_dap_hac_backleap: { takeoffDelaySec: 0, landSec: 0.34, peakHeightM: 0.42 },
  skill_vd_luu_van_dash: { takeoffDelaySec: 0, landSec: 0.25, peakHeightM: 0.06 },
}

export interface HeroAgileMotionState {
  leapActive: boolean
  leapCompleted: boolean
  leapElapsedSec: number
  leapTakeoffDelaySec: number
  leapLandSec: number
  leapPeakHeightM: number
  leapStartWx: number
  leapStartWz: number
  // Aerial 2-stage X/Z glide interpolation (The Van Tung 0->1 and 1->2)
  lastAirborneStage: number
  aerialGlideActive: boolean
  aerialGlideElapsedSec: number
  aerialGlideDurationSec: number
  aerialStartWx: number
  aerialStartWz: number
  // Lang Ba micro-sidestep out-and-back visual offset (hero stays anchored in core)
  sidestepActive: boolean
  sidestepElapsedSec: number
  sidestepDurationSec: number
  sidestepDirX: number
  sidestepDirZ: number
  sidestepOffsetM: number
}

export function createHeroAgileMotionState(): HeroAgileMotionState {
  return {
    leapActive: false,
    leapCompleted: false,
    leapElapsedSec: 0,
    leapTakeoffDelaySec: 0,
    leapLandSec: 0.28,
    leapPeakHeightM: 0,
    leapStartWx: 0,
    leapStartWz: 0,
    lastAirborneStage: 0,
    aerialGlideActive: false,
    aerialGlideElapsedSec: 0,
    aerialGlideDurationSec: 0.36,
    aerialStartWx: 0,
    aerialStartWz: 0,
    sidestepActive: false,
    sidestepElapsedSec: 0,
    sidestepDurationSec: 0.28,
    sidestepDirX: 0,
    sidestepDirZ: 0,
    sidestepOffsetM: 0,
  }
}

export function triggerLangBaMicroSidestep(
  state: HeroAgileMotionState,
  dodgeDirX: number,
  dodgeDirZ: number,
  offsetM: number,
  durationSec = 0.28,
): void {
  const len = Math.hypot(dodgeDirX, dodgeDirZ)
  if (len <= 1e-4) return
  state.sidestepActive = true
  state.sidestepElapsedSec = 0
  state.sidestepDurationSec = Math.max(0.14, Math.min(0.6, durationSec))
  state.sidestepDirX = dodgeDirX / len
  state.sidestepDirZ = dodgeDirZ / len
  state.sidestepOffsetM = Math.max(0.45, Math.min(3.0, offsetM))
}

function applySidestepVisualOffset(
  state: HeroAgileMotionState,
  pos: THREE.Vector3,
  dtSec: number,
  groundHeightFn: (wx: number, wz: number) => number,
  airborneH: number,
): THREE.Vector3 {
  if (!state.sidestepActive) return pos
  state.sidestepElapsedSec += Math.max(0, dtSec)
  const u = state.sidestepElapsedSec / Math.max(0.05, state.sidestepDurationSec)
  if (u >= 1) {
    state.sidestepActive = false
    return pos
  }
  const curve = Math.sin(u * Math.PI)
  const dx = state.sidestepDirX * state.sidestepOffsetM * curve
  const dz = state.sidestepDirZ * state.sidestepOffsetM * curve
  const wx = pos.x + dx
  const wz = pos.z + dz
  return pos.set(wx, groundHeightFn(wx, wz) + airborneH, wz)
}

export function resolveHeroSheetActionTiming(
  sheetClipName: string,
  triggeredClip: string | null | undefined,
  triggeredSeq: number,
  player: WorldActorVisualState,
  isCombatClip: (clip: string) => boolean,
): {
  readonly activeAnimSeq?: number
  readonly activeAnimStartOffsetSec?: number
  readonly animTimeScale?: number
  readonly attackSpeed?: number
  readonly comboEntryMode?: WorldActorVisualState['comboEntryMode']
} {
  if (triggeredClip && sheetClipName === triggeredClip) return { activeAnimSeq: triggeredSeq }
  const isJump = sheetClipName === 'jump_land' || sheetClipName === 'jump_air' || sheetClipName === 'jump_start'
  if (!isJump && !isCombatClip(sheetClipName)) return {}
  return {
    activeAnimSeq: player.activeAnimSeq,
    activeAnimStartOffsetSec: player.activeAnimStartOffsetSec,
    animTimeScale: player.animTimeScale,
    attackSpeed: player.attackSpeed,
    comboEntryMode: player.comboEntryMode,
  }
}

function stepAerialGlidePosition(
  state: HeroAgileMotionState,
  airborneH: number,
  airborneStage: number,
  activeClip: string | null,
  targetPos: THREE.Vector3,
  currentGroupPos: THREE.Vector3,
  dtSec: number,
  animSeqChanged: boolean,
  groundHeightFn: (wx: number, wz: number) => number,
): THREE.Vector3 {
  state.leapActive = false
  state.leapCompleted = false
  const isDescendTrigger = activeClip === 'khinh_cong_descend'
  if (airborneStage !== state.lastAirborneStage || (animSeqChanged && !isDescendTrigger)) {
    state.aerialGlideActive = true
    state.aerialGlideElapsedSec = 0
    state.aerialGlideDurationSec = airborneStage === 2 ? 0.34 : 0.38
    state.aerialStartWx = currentGroupPos.x
    state.aerialStartWz = currentGroupPos.z
    state.lastAirborneStage = airborneStage
  }
  let wx = targetPos.x
  let wz = targetPos.z
  if (state.aerialGlideActive) {
    state.aerialGlideElapsedSec += Math.max(0, dtSec)
    const u = Math.min(1, state.aerialGlideElapsedSec / Math.max(0.1, state.aerialGlideDurationSec))
    const easeOut = 1 - (1 - u) * (1 - u)
    wx = state.aerialStartWx + (targetPos.x - state.aerialStartWx) * easeOut
    wz = state.aerialStartWz + (targetPos.z - state.aerialStartWz) * easeOut
    if (u >= 1) state.aerialGlideActive = false
  }
  targetPos.set(wx, groundHeightFn(wx, wz) + airborneH, wz)
  return applySidestepVisualOffset(state, targetPos, dtSec, groundHeightFn, airborneH)
}

function stepGroundLeapPosition(
  state: HeroAgileMotionState,
  player: WorldActorVisualState,
  targetPos: THREE.Vector3,
  currentGroupPos: THREE.Vector3,
  lastHeroClip: string | null,
  dtSec: number,
  animSeqChanged: boolean,
  groundHeightFn: (wx: number, wz: number) => number,
): THREE.Vector3 {
  const clip = player.activeAnimClip?.trim() || null
  const leapSpec = clip ? LEAP_ARC_SPEC_BY_CLIP[clip] : undefined
  if (leapSpec !== undefined && (clip !== lastHeroClip || animSeqChanged)) {
    state.leapActive = true
    state.leapCompleted = false
    state.leapElapsedSec = 0
    state.leapTakeoffDelaySec = leapSpec.takeoffDelaySec
    state.leapLandSec = leapSpec.landSec
    state.leapPeakHeightM = leapSpec.peakHeightM ?? 0
    state.leapStartWx = currentGroupPos.x
    state.leapStartWz = currentGroupPos.z
  } else if (!leapSpec) {
    state.leapActive = false
    state.leapCompleted = false
  }
  if (!state.leapActive) return applySidestepVisualOffset(state, targetPos, dtSec, groundHeightFn, 0)
  state.leapElapsedSec += Math.max(0, dtSec)
  if (state.leapElapsedSec >= state.leapLandSec) {
    state.leapActive = false
    state.leapCompleted = true
    return applySidestepVisualOffset(state, targetPos, dtSec, groundHeightFn, 0)
  }
  const dur = Math.max(0.1, state.leapLandSec - state.leapTakeoffDelaySec)
  const t = Math.max(0, Math.min(1, (state.leapElapsedSec - state.leapTakeoffDelaySec) / dur))
  const wx = state.leapStartWx + (targetPos.x - state.leapStartWx) * t
  const wz = state.leapStartWz + (targetPos.z - state.leapStartWz) * t
  const arcH = state.leapPeakHeightM * 4 * t * (1 - t)
  targetPos.set(wx, groundHeightFn(wx, wz) + arcH, wz)
  return applySidestepVisualOffset(state, targetPos, dtSec, groundHeightFn, arcH)
}

export function stepHeroAgileVisualPos(input: {
  readonly state: HeroAgileMotionState
  readonly player: WorldActorVisualState
  readonly targetPos: THREE.Vector3
  readonly currentGroupPos: THREE.Vector3
  readonly lastHeroClip: string | null
  readonly dtSec: number
  readonly animSeqChanged: boolean
  readonly groundHeightFn: (wx: number, wz: number) => number
}): THREE.Vector3 {
  const { state, player, targetPos, currentGroupPos, lastHeroClip, dtSec, animSeqChanged, groundHeightFn } = input
  const airborneH = Math.max(0, player.airborneHeightM ?? 0)
  if (airborneH > 0.01) {
    return stepAerialGlidePosition(
      state, airborneH, player.airborneStage ?? 1, player.activeAnimClip?.trim() || null, targetPos, currentGroupPos, dtSec, animSeqChanged, groundHeightFn,
    )
  }
  state.lastAirborneStage = 0
  state.aerialGlideActive = false
  return stepGroundLeapPosition(state, player, targetPos, currentGroupPos, lastHeroClip, dtSec, animSeqChanged, groundHeightFn)
}
