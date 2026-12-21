// Bespoke Ky Ngo challenge beat charts and shared chart/outcome contracts for Cam Dai 6-lane Guqin duels (Wave 6C).
// Kept separate from CAM_DAI_RHYTHM_CHARTS so secret Ky Ngo duel tracks never leak into Homestead selection.

import { assignCamDaiChartNotePitches } from './CamDaiNoteMelodies'

export type CamDaiDifficultyTier = 'beginner' | 'intermediate' | 'master'
export type CamDaiGrade = 'S' | 'A' | 'B' | 'C'

export interface CamDaiNoteDef {
  readonly id: number
  readonly lane: number
  readonly hitTimeMs: number
  readonly holdDurationMs: number
  readonly isHold: boolean
  readonly isChord: boolean
  readonly midiNote: number
  readonly pitchHz: number
}

export interface CamDaiChartDef {
  readonly trackId: string
  readonly nameKey: string
  readonly bpm: number
  readonly difficulty: 1 | 2 | 3
  readonly difficultyTier: CamDaiDifficultyTier
  readonly activeLanes: readonly number[]
  readonly approachWindowMs: number
  readonly perfectWindowMs: number
  readonly goodWindowMs: number
  readonly leadInMs: number
  readonly durationMs: number
  readonly notes: readonly CamDaiNoteDef[]
}

export interface CamDaiRewardSummary {
  readonly grade: CamDaiGrade
  readonly rewardMultiplier: number
  readonly moodRecovery: number
  readonly expGain: number
  readonly masteryDelta: 1
  readonly unlocksBgm: true
}

export interface CamDaiMinigameOutcome {
  readonly trackId: string
  readonly score: number
  readonly accuracyPct: number
  readonly grade: CamDaiGrade
  readonly maxCombo: number
  readonly perfectCount: number
  readonly goodCount: number
  readonly missCount: number
  readonly reward: CamDaiRewardSummary
}

export const KN03_DOAN_HON_CAM_TRACK_ID = 'kn03_doan_hon_cam' as const
export const KN06_BICH_HAI_TRIEU_SINH_TRACK_ID = 'kn06_bich_hai_trieu_sinh' as const

export interface CamDaiChallengeSpec {
  readonly lockedTrackId: string
  readonly failFastOnFirstMiss: boolean
  readonly minAccuracyPct?: number
  readonly zeroHomesteadCost: boolean
  readonly hideHomesteadRewards: boolean
  readonly abortCountsAsFail: boolean
  readonly bannerTitleKey: string
  readonly bannerSubKey: string
}

export interface CamDaiChallengeOutcome {
  readonly outcome: 'passed' | 'failed_miss' | 'failed_accuracy' | 'aborted'
  readonly summary: CamDaiMinigameOutcome
}

const CHALLENGE_ALL_LANES: readonly number[] = [0, 1, 2, 3, 4, 5]
const CHALLENGE_APPROACH_WINDOW_MS = 1_800
const CHALLENGE_PERFECT_WINDOW_MS = 70
const CHALLENGE_GOOD_WINDOW_MS = 140

type ChallengeBeatTuple = readonly [beat: number, lane: number, holdBeats?: number]

function buildChallengeChart(spec: {
  readonly trackId: string
  readonly nameKey: string
  readonly bpm: number
  readonly difficulty: 1 | 2 | 3
  readonly leadInMs: number
  readonly tailPadMs: number
  readonly sequence: readonly ChallengeBeatTuple[]
}): CamDaiChartDef {
  const beatMs = 60_000 / spec.bpm
  const rawNotes = spec.sequence.map(([beat, lane, holdBeats = 0]) => ({
    lane: Math.max(0, Math.min(5, lane)),
    hitTimeMs: Math.round(spec.leadInMs + beat * beatMs),
    holdDurationMs: holdBeats > 0 ? Math.round(holdBeats * beatMs) : 0,
  }))
  rawNotes.sort((a, b) => a.hitTimeMs - b.hitTimeMs || a.lane - b.lane)

  const hitCounts = new Map<number, number>()
  for (const item of rawNotes) {
    hitCounts.set(item.hitTimeMs, (hitCounts.get(item.hitTimeMs) ?? 0) + 1)
  }

  const rawDefs = rawNotes.map((item, idx) => ({
    id: idx + 1,
    lane: item.lane,
    hitTimeMs: item.hitTimeMs,
    holdDurationMs: item.holdDurationMs,
    isHold: item.holdDurationMs > 0,
    isChord: (hitCounts.get(item.hitTimeMs) ?? 0) >= 2,
  }))
  const notes: readonly CamDaiNoteDef[] = assignCamDaiChartNotePitches(spec.trackId, rawDefs)
  const lastEndMs = notes.reduce(
    (max, n) => Math.max(max, n.hitTimeMs + n.holdDurationMs),
    spec.leadInMs,
  )
  return {
    trackId: spec.trackId,
    nameKey: spec.nameKey,
    bpm: spec.bpm,
    difficulty: spec.difficulty,
    difficultyTier: 'intermediate',
    activeLanes: CHALLENGE_ALL_LANES,
    approachWindowMs: CHALLENGE_APPROACH_WINDOW_MS,
    perfectWindowMs: CHALLENGE_PERFECT_WINDOW_MS,
    goodWindowMs: CHALLENGE_GOOD_WINDOW_MS,
    leadInMs: spec.leadInMs,
    durationMs: lastEndMs + spec.tailPadMs,
    notes,
  }
}

// #3 That Luat Doan Hon Cam ("Doan Hon Da Khuc"): 25 dramatic 6-lane notes, ~19.8s tense night duel.
const CAM_DAI_CHALLENGE_CHARTS: readonly CamDaiChartDef[] = [
  buildChallengeChart({
    trackId: KN03_DOAN_HON_CAM_TRACK_ID,
    nameKey: 'homestead.camKhuc.tracks.kn03_doan_hon_cam',
    bpm: 108,
    difficulty: 2,
    leadInMs: 1_350,
    tailPadMs: 1_250,
    sequence: [
      [0.0, 0], [1.0, 2], [2.0, 3], [3.0, 5],
      [4.5, 4, 1.0], [6.5, 1], [7.5, 2], [8.5, 4],
      [10.0, 0], [10.0, 3], [11.5, 5], [12.5, 2],
      [14.0, 1, 1.0], [16.0, 3], [17.0, 4], [18.0, 5],
      [19.5, 2], [20.5, 0], [21.5, 3], [22.5, 4],
      [24.0, 1], [24.0, 5], [25.5, 2], [27.0, 3],
      [29.0, 0, 1.2],
    ],
  }),
  // #6B Moonlit Night Tidal Flute Duel ("Trieu Sinh Nguyet Da"): 32 undulating 6-lane notes, ~24.0s, >= 92% accuracy.
  buildChallengeChart({
    trackId: KN06_BICH_HAI_TRIEU_SINH_TRACK_ID,
    nameKey: 'homestead.camKhuc.tracks.kn06_bich_hai_trieu_sinh',
    bpm: 112,
    difficulty: 3,
    leadInMs: 1_400,
    tailPadMs: 1_400,
    sequence: [
      [0.0, 0], [1.0, 1], [2.0, 2], [3.0, 3],
      [4.0, 4, 1.0], [6.0, 5], [7.0, 4], [8.0, 2],
      [9.5, 1], [9.5, 3], [11.0, 0], [12.0, 2],
      [13.0, 4], [14.0, 5, 1.0], [16.0, 3], [17.0, 2],
      [18.0, 1], [19.0, 0], [20.5, 2], [20.5, 4],
      [22.0, 5], [23.0, 3], [24.0, 1, 1.0], [26.0, 0],
      [27.0, 2], [28.0, 3], [29.0, 5], [30.5, 4],
      [32.0, 1], [32.0, 5], [34.0, 3], [38.0, 2, 1.5],
    ],
  }),
]

export function getCamDaiChallengeChartByTrackId(trackId?: string | null): CamDaiChartDef | null {
  if (!trackId) return null
  return CAM_DAI_CHALLENGE_CHARTS.find((c) => c.trackId === trackId) ?? null
}
