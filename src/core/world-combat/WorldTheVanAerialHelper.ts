// Pure declarative 2-Stage Aerial Cloud-Step runtime helper (Dap Khong Nhi Doan).
// Tracks airborne height arc, midair 2nd-stage chain kick, descent clip trigger,
// and ground-hazard immunity above hazardImmuneMinHeightM. Zero skillId/sectId branches.

import type { SkillAerialStepSpec } from '../contracts/combatVfx3d'
import type { SkillVfxEvent } from '../contracts/worldRuntime'
import type { WorldPoint } from '../foundation/spatial25d'

export interface PlayerAerialStepState {
  stage: 0 | 1 | 2
  heightM: number
  startHeightM: number
  apexHeightM: number
  elapsedSec: number
  totalDurationSec: number
  sustainRatio: number
  hazardImmuneMinHeightM: number
  descendClipTriggered: boolean
  cloudPadPresetId: string
}

export interface AerialHostActor {
  readonly position: { x: number; y: number }
  activeAnimClip: string | null
  activeAnimSeq: number
  activeAnimStartOffsetSec: number
  activeAnimTimeScale?: number
  attackPoseRemainingSec: number
  airborneHeightM?: number
  airborneStage?: 0 | 1 | 2
  aerialStepState?: PlayerAerialStepState
}

const DEFAULT_HAZARD_IMMUNE_MIN_HEIGHT_M = 0.35

function createPlayerAerialStepState(): PlayerAerialStepState {
  return {
    stage: 0,
    heightM: 0,
    startHeightM: 0,
    apexHeightM: 0,
    elapsedSec: 0,
    totalDurationSec: 0,
    sustainRatio: 0.72,
    hazardImmuneMinHeightM: DEFAULT_HAZARD_IMMUNE_MIN_HEIGHT_M,
    descendClipTriggered: false,
    cloudPadPresetId: 'tp_the_van_cloud_step',
  }
}

export function resetPlayerAerialState(player: AerialHostActor): void {
  const st = player.aerialStepState
  if (st) {
    st.stage = 0
    st.heightM = 0
    st.startHeightM = 0
    st.apexHeightM = 0
    st.elapsedSec = 0
    st.totalDurationSec = 0
    st.descendClipTriggered = false
  }
  player.airborneHeightM = 0
  player.airborneStage = 0
}

export function isPlayerImmuneToGroundHazard(
  player: Pick<AerialHostActor, 'airborneHeightM' | 'aerialStepState'>,
): boolean {
  const minH = player.aerialStepState?.hazardImmuneMinHeightM ?? DEFAULT_HAZARD_IMMUNE_MIN_HEIGHT_M
  return (player.airborneHeightM ?? 0) > minH
}

function buildCloudPadEvent(input: {
  readonly seq: number
  readonly presetId: string
  readonly origin: WorldPoint
  readonly aimAngleRad: number
  readonly airborneHeightM: number
  readonly stage: 1 | 2
}): SkillVfxEvent {
  return {
    id: `vfx_aerial_cloud_${input.seq}`,
    seq: input.seq,
    kind: 'skill_burst',
    burstKind: input.presetId,
    vfxPackId: null,
    x: input.origin.x,
    y: input.origin.y,
    fromX: input.origin.x,
    fromY: input.origin.y,
    rotationRad: input.aimAngleRad,
    radiusPx: input.stage === 2 ? 64 : 56,
    worldScale: input.stage === 2 ? 1.12 : 0.96,
    anchorPlane: 'ground_25d',
    verticalOffsetPx: 0,
    element: 'water',
    amount: input.airborneHeightM,
    delayMs: 0,
    ttlMs: 560,
  }
}

export function launchAerialCloudStep(input: {
  readonly player: AerialHostActor
  readonly spec: SkillAerialStepSpec
  readonly origin?: WorldPoint
  readonly aimAngleRad?: number
  readonly nextEventSeq?: () => number
  readonly pushVfxEvent?: (event: SkillVfxEvent) => void
  readonly emitEvent?: boolean
}): { readonly stage: 1 | 2; readonly padHeightM: number } {
  const { player, spec } = input
  const st = player.aerialStepState ?? createPlayerAerialStepState()
  player.aerialStepState = st

  const alreadyAirborne = st.stage >= 1 && st.heightM > 0.01
  const nextStage: 1 | 2 = alreadyAirborne ? 2 : 1
  const padHeightM = alreadyAirborne ? st.heightM : 0.32
  const launchHeightM = alreadyAirborne
    ? Math.max(st.heightM, spec.hazardImmuneMinHeightM + 0.14)
    : Math.max(0.42, spec.hazardImmuneMinHeightM + 0.08)

  st.stage = nextStage
  st.startHeightM = launchHeightM
  st.heightM = launchHeightM
  st.apexHeightM = nextStage === 2 ? spec.secondStageApexHeightM : spec.peakHeightM
  st.elapsedSec = 0
  st.totalDurationSec = nextStage === 2 ? spec.secondStageExtendSec : spec.totalAirDurationSec
  st.sustainRatio = Math.max(0.45, Math.min(0.82, spec.sustainWindowSec / Math.max(0.25, st.totalDurationSec)))
  st.hazardImmuneMinHeightM = spec.hazardImmuneMinHeightM
  st.descendClipTriggered = false
  st.cloudPadPresetId = spec.cloudPadPresetId

  player.airborneHeightM = launchHeightM
  player.airborneStage = nextStage
  player.attackPoseRemainingSec = Math.max(player.attackPoseRemainingSec, st.totalDurationSec)

  if (input.emitEvent && input.origin && input.nextEventSeq && input.pushVfxEvent) {
    input.pushVfxEvent(
      buildCloudPadEvent({
        seq: input.nextEventSeq(),
        presetId: spec.cloudPadPresetId,
        origin: input.origin,
        aimAngleRad: input.aimAngleRad ?? 0,
        airborneHeightM: padHeightM,
        stage: nextStage,
      }),
    )
  }

  return { stage: nextStage, padHeightM }
}

function evaluateAerialHeightM(st: PlayerAerialStepState, u: number): number {
  const riseEnd = 0.24
  const sustainEnd = st.sustainRatio
  const sustainFloor = Math.max(st.hazardImmuneMinHeightM + 0.15, st.apexHeightM * 0.86)
  if (u < riseEnd) {
    const t = u / riseEnd
    const easeOut = 1 - (1 - t) * (1 - t)
    return st.startHeightM + (st.apexHeightM - st.startHeightM) * easeOut
  }
  if (u <= sustainEnd) {
    const t = (u - riseEnd) / Math.max(0.05, sustainEnd - riseEnd)
    const gentleFloat = Math.sin(t * Math.PI) * 0.06
    return Math.max(sustainFloor, st.apexHeightM - (st.apexHeightM - sustainFloor) * t + gentleFloat)
  }
  const t = Math.min(1, (u - sustainEnd) / Math.max(0.05, 1 - sustainEnd))
  return sustainFloor * (1 - t * t)
}

export function stepPlayerAerialState(
  player: AerialHostActor,
  dtSeconds: number,
  nextEventSeq?: () => number,
  pushVfxEvent?: (event: SkillVfxEvent) => void,
): void {
  const st = player.aerialStepState
  if (!st || st.stage === 0 || st.totalDurationSec <= 0) {
    if ((player.airborneHeightM ?? 0) > 0) resetPlayerAerialState(player)
    return
  }

  st.elapsedSec += Math.max(0, dtSeconds)
  const u = st.elapsedSec / st.totalDurationSec
  if (u >= 1) {
    const presetId = st.cloudPadPresetId
    resetPlayerAerialState(player)
    if (nextEventSeq && pushVfxEvent) {
      pushVfxEvent(
        buildCloudPadEvent({
          seq: nextEventSeq(),
          presetId,
          origin: { x: player.position.x, y: player.position.y },
          aimAngleRad: 0,
          airborneHeightM: 0.08,
          stage: 1,
        }),
      )
    }
    return
  }

  const nextHeight = Math.max(0, evaluateAerialHeightM(st, u))
  st.heightM = nextHeight
  player.airborneHeightM = nextHeight
  player.airborneStage = st.stage

  if (u > st.sustainRatio && !st.descendClipTriggered) {
    st.descendClipTriggered = true
    player.activeAnimClip = 'khinh_cong_descend'
    player.activeAnimSeq += 1
    player.activeAnimStartOffsetSec = 0
    player.activeAnimTimeScale = 1.65
    player.attackPoseRemainingSec = Math.max(player.attackPoseRemainingSec, Math.max(0.18, st.totalDurationSec - st.elapsedSec))
  }
}
