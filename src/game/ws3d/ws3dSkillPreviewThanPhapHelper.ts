// Extracted Than Phap & motion preview helpers keeping ws3dSkillPreviewDriver strictly < 700 LOC.
// Handles toggle-stance preview events (Lang Ba Cuu Cung Do + micro-sidestep),
// 2-stage aerial cloud-step arc (The Van Tung), and dash/kite motion resolution.

import type { ElementOrPhysical, SkillStageDeliverySpec } from '@/core/contracts/combat'
import type { SkillAerialStepSpec, SkillToggleStanceSpec } from '@/core/contracts/combatVfx3d'
import type { SkillVfxEvent, WorldActorVisualState } from '@/core/contracts/worldRuntime'

const ACTOR_LEAP_ARC_CLIPS: ReadonlySet<string> = new Set([
  'skill_tl_van_phat_leap',
  'skill_tl_van_phat_leap_1to1',
  'skill_vd_dap_hac_backleap',
  'skill_vd_luu_van_dash',
])

export interface PreviewAerialState {
  stage: 0 | 1 | 2
  heightM: number
  apexM: number
  durationSec: number
  elapsedSec: number
}

export function createPreviewAerialState(): PreviewAerialState {
  return { stage: 0, heightM: 0, apexM: 1.15, durationSec: 0.88, elapsedSec: 0 }
}

export function resetPreviewAerialState(st: PreviewAerialState): void {
  st.stage = 0
  st.heightM = 0
  st.elapsedSec = 0
}

export function launchPreviewAerialState(
  st: PreviewAerialState,
  spec: SkillAerialStepSpec,
): { readonly padHeightM: number; readonly durationSec: number } {
  const nextStage: 1 | 2 = st.stage >= 1 && st.heightM > 0.05 ? 2 : 1
  const padHeightM = nextStage === 2 ? st.heightM : 0.32
  st.stage = nextStage
  st.heightM = nextStage === 2 ? Math.max(st.heightM, 0.55) : 0.45
  st.apexM = nextStage === 2 ? spec.secondStageApexHeightM : spec.peakHeightM
  st.durationSec = nextStage === 2 ? spec.secondStageExtendSec : spec.totalAirDurationSec
  st.elapsedSec = 0
  return { padHeightM, durationSec: st.durationSec }
}

export function stepPreviewAerialState(
  st: PreviewAerialState,
  dt: number,
  onEnterDescend: () => void,
): void {
  if (st.stage === 0) return
  st.elapsedSec += dt
  const u = st.elapsedSec / Math.max(0.25, st.durationSec)
  if (u >= 1) {
    resetPreviewAerialState(st)
    return
  }
  if (u < 0.24) {
    const t = u / 0.24
    st.heightM = 0.42 + (st.apexM - 0.42) * (1 - (1 - t) * (1 - t))
  } else if (u <= 0.74) {
    st.heightM = st.apexM * 0.94
  } else {
    const t = (u - 0.74) / 0.26
    st.heightM = st.apexM * 0.94 * (1 - t * t)
    onEnterDescend()
  }
}

export function buildToggleStancePreviewEvents(input: {
  readonly spec: SkillToggleStanceSpec
  readonly effectivePalaceRadiusM?: number
  readonly stage: SkillStageDeliverySpec
  readonly element: ElementOrPhysical
  readonly startX: number
  readonly startY: number
  readonly aimAngleRad: number
  readonly nextSeq: () => number
}): { readonly immediateEvent: SkillVfxEvent; readonly delayedDodgeEvent: SkillVfxEvent; readonly dodgeDelaySec: number } {
  const { spec, stage, element, startX, startY, aimAngleRad, nextSeq } = input
  const radiusM = input.effectivePalaceRadiusM ?? spec.palaceRadiusM
  const seq1 = nextSeq()
  const immediateEvent: SkillVfxEvent = {
    id: `preview_vfx_${seq1}`,
    seq: seq1,
    kind: 'skill_burst',
    burstKind: stage.vfx.burstKind,
    vfxPackId: null,
    x: startX,
    y: startY,
    fromX: startX,
    fromY: startY,
    rotationRad: aimAngleRad,
    radiusPx: Math.round(radiusM * 46),
    worldScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element,
    delayMs: 0,
    ttlMs: 360,
    ...(stage.vfx.vfx3d ? { vfx3d: stage.vfx.vfx3d } : {}),
  }

  const dodgeDirX = -Math.sin(aimAngleRad)
  const dodgeDirZ = Math.cos(aimAngleRad)
  const dodgeOffsetM = Number((radiusM * 0.65).toFixed(2))
  const offsetPx = Math.round(dodgeOffsetM * 46)
  const seq2 = nextSeq()
  const delayedDodgeEvent: SkillVfxEvent = {
    id: `preview_langba_dodge_${seq2}`,
    seq: seq2,
    kind: 'skill_burst',
    burstKind: 'lang_ba_micro_sidestep',
    vfxPackId: null,
    x: startX + dodgeDirX * offsetPx,
    y: startY + dodgeDirZ * offsetPx * 0.62,
    fromX: startX,
    fromY: startY,
    rotationRad: Math.atan2(dodgeDirZ, dodgeDirX),
    radiusPx: Math.round(radiusM * 46),
    worldScale: 1.0,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'water',
    amount: dodgeOffsetM,
    delayMs: 0,
    ttlMs: Math.round(spec.microSidestepDurationSec * 1000),
  }

  return { immediateEvent, delayedDodgeEvent, dodgeDelaySec: 0.22 }
}

export function resolvePreviewHeroMotionFrame(input: {
  readonly livePlayer: WorldActorVisualState
  readonly aimAngleRad: number
  readonly activeClip: string | null
  readonly previewElapsedSec: number
  readonly kiteActive: boolean
  readonly kiteStartX: number
  readonly kiteStartY: number
  readonly kiteMoveClip: string
  readonly kiteStandClip: string
  readonly dashActive: boolean
  readonly dashStartX: number
  readonly dashStartY: number
  readonly dashEndX: number
  readonly dashEndY: number
  readonly settledDashPos: { readonly x: number; readonly y: number } | null
}): {
  readonly x: number
  readonly y: number
  readonly clipName: string
  readonly isMoving: boolean
  readonly facing: WorldActorVisualState['facing']
} {
  const { livePlayer, aimAngleRad, activeClip, previewElapsedSec } = input
  const aimFacing: WorldActorVisualState['facing'] = Math.cos(aimAngleRad) < 0 ? 'west' : 'east'
  if (input.kiteActive) {
    const tMove = Math.min(1, previewElapsedSec / 2.2)
    const movingNow = previewElapsedSec <= 2.2
    const kx = input.kiteStartX - Math.sin(tMove * Math.PI) * 44
    const ky = input.kiteStartY + Math.sin(tMove * Math.PI * 2) * 34
    return {
      x: kx,
      y: ky,
      clipName: movingNow ? input.kiteMoveClip : input.kiteStandClip,
      isMoving: movingNow,
      facing: movingNow ? (tMove < 0.5 ? 'west' : 'east') : aimFacing,
    }
  }
  if (input.dashActive) {
    const clipName = activeClip ?? livePlayer.activeAnimClip ?? 'attack'
    const facing: WorldActorVisualState['facing'] = (input.dashEndX - input.dashStartX) < -0.5 ? 'west' : 'east'
    if (ACTOR_LEAP_ARC_CLIPS.has(clipName)) {
      return { x: input.dashEndX, y: input.dashEndY, clipName, isMoving: false, facing }
    }
    const slideT = Math.min(1, previewElapsedSec / 0.26)
    const easeOut = 1 - (1 - slideT) * (1 - slideT)
    return {
      x: input.dashStartX + (input.dashEndX - input.dashStartX) * easeOut,
      y: input.dashStartY + (input.dashEndY - input.dashStartY) * easeOut,
      clipName,
      isMoving: false,
      facing,
    }
  }
  return {
    x: input.settledDashPos ? input.settledDashPos.x : livePlayer.x,
    y: input.settledDashPos ? input.settledDashPos.y : livePlayer.y,
    clipName: activeClip ?? livePlayer.activeAnimClip ?? 'attack',
    isMoving: false,
    facing: aimFacing,
  }
}
