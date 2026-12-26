import { createResultBook } from './MinigameReceipt'
// Deterministic Where-Winds-Meet-style 6-lane Guqin rhythm engine for Du Tien Dao Cam Dai.
// Pure core module with zero Vue, DOM, or wall-clock dependencies.

import {
  getCamDaiChallengeChartByTrackId,
  type CamDaiChartDef,
  type CamDaiDifficultyTier,
  type CamDaiGrade,
  type CamDaiMinigameOutcome,
  type CamDaiNoteDef,
  type CamDaiRewardSummary,
} from './CamDaiChallengeCharts'
import {
  assignCamDaiChartNotePitches,
  CAM_DAI_BEAT_CHART_SPECS,
  type CamDaiBeatChartSpec,
  type CamDaiRawNoteInput,
} from './CamDaiNoteMelodies'
import { CAM_DAI_BGM_TRACKS } from './HomesteadSystem'

export type {
  CamDaiChartDef,
  CamDaiDifficultyTier,
  CamDaiGrade,
  CamDaiMinigameOutcome,
  CamDaiRewardSummary,
}

export const CAM_DAI_LANE_COUNT = 6
export const CAM_DAI_PERFECT_WINDOW_MS = 65
export const CAM_DAI_GOOD_WINDOW_MS = 130
export const CAM_DAI_APPROACH_WINDOW_MS = 1_800
export const CAM_DAI_FALLTHROUGH_RATIO = 1.12
export const CAM_DAI_BASE_MOOD_RECOVERY = 14
export const CAM_DAI_MAX_MOOD_RECOVERY = 24
export const CAM_DAI_BASE_EXP_GAIN = 60
export const CAM_DAI_MAX_EXP_GAIN = 90

export const CAM_DAI_DIFFICULTIES: readonly CamDaiDifficultyTier[] = ['beginner', 'intermediate', 'master']
const CAM_DAI_BEGINNER_LANES: readonly number[] = [1, 2, 3, 4]
const CAM_DAI_ALL_LANES: readonly number[] = [0, 1, 2, 3, 4, 5]
const CAM_DAI_BEGINNER_APPROACH_WINDOW_MS = 2_300
const CAM_DAI_BEGINNER_PERFECT_WINDOW_MS = 85
const CAM_DAI_BEGINNER_GOOD_WINDOW_MS = 165
const CAM_DAI_BEGINNER_MIN_GAP_MS = 520
const CAM_DAI_MASTER_APPROACH_WINDOW_MS = 1_450
const CAM_DAI_MASTER_PERFECT_WINDOW_MS = 45
const CAM_DAI_MASTER_GOOD_WINDOW_MS = 95

export type CamDaiLaneId = 'cung' | 'thuong' | 'gioc' | 'chuy' | 'vu' | 'bien_cung'
export type CamDaiLaneHand = 'left' | 'right'
export type CamDaiJudgement = 'perfect' | 'good' | 'miss'
export type CamDaiNoteState = 'pending' | 'holding' | 'hit' | 'missed'

export interface CamDaiLaneDefinition {
  readonly laneIndex: number
  readonly id: CamDaiLaneId
  readonly hand: CamDaiLaneHand
  readonly keyLabel: string
  readonly keyCode: string
  readonly nameKey: string
  readonly frequencyHz: number
}

export const CAM_DAI_LANE_DEFINITIONS: readonly CamDaiLaneDefinition[] = [
  { laneIndex: 0, id: 'cung', hand: 'left', keyLabel: 'S', keyCode: 'KeyS', nameKey: 'homestead.minigame.camDai.lanes.cung', frequencyHz: 261.63 },
  { laneIndex: 1, id: 'thuong', hand: 'left', keyLabel: 'D', keyCode: 'KeyD', nameKey: 'homestead.minigame.camDai.lanes.thuong', frequencyHz: 293.66 },
  { laneIndex: 2, id: 'gioc', hand: 'left', keyLabel: 'F', keyCode: 'KeyF', nameKey: 'homestead.minigame.camDai.lanes.gioc', frequencyHz: 329.63 },
  { laneIndex: 3, id: 'chuy', hand: 'right', keyLabel: 'J', keyCode: 'KeyJ', nameKey: 'homestead.minigame.camDai.lanes.chuy', frequencyHz: 392.0 },
  { laneIndex: 4, id: 'vu', hand: 'right', keyLabel: 'K', keyCode: 'KeyK', nameKey: 'homestead.minigame.camDai.lanes.vu', frequencyHz: 440.0 },
  { laneIndex: 5, id: 'bien_cung', hand: 'right', keyLabel: 'L', keyCode: 'KeyL', nameKey: 'homestead.minigame.camDai.lanes.bien_cung', frequencyHz: 523.25 },
]

export interface CamDaiVisibleNote {
  readonly id: number
  readonly lane: number
  readonly hitTimeMs: number
  readonly holdDurationMs: number
  readonly isHold: boolean
  readonly isChord: boolean
  readonly midiNote: number
  readonly pitchHz: number
  readonly state: 'pending' | 'holding'
  readonly approach01: number
  readonly tailApproach01: number | null
  readonly holdProgress01: number
}

export interface CamDaiJudgeEvent {
  readonly noteId: number
  readonly lane: number
  readonly judgement: CamDaiJudgement
  readonly deltaMs: number
  readonly comboAfter: number
  readonly scoreDelta: number
  readonly isGhostTap?: boolean
  readonly midiNote: number
  readonly pitchHz: number
}

export interface CamDaiSessionSnapshot {
  readonly trackId: string
  readonly nameKey: string
  readonly bpm: number
  readonly difficultyTier: CamDaiDifficultyTier
  readonly activeLanes: readonly number[]
  readonly approachWindowMs: number
  readonly status: 'playing' | 'completed'
  readonly elapsedMs: number
  readonly durationMs: number
  readonly progress01: number
  readonly score: number
  readonly combo: number
  readonly comboMultiplier: 1 | 2 | 3 | 4
  readonly maxCombo: number
  readonly perfectCount: number
  readonly goodCount: number
  readonly missCount: number
  readonly ghostMissCount: number
  readonly totalNotes: number
  readonly judgedCount: number
  readonly accuracyPct: number
  readonly grade: CamDaiGrade
  readonly reward: CamDaiRewardSummary
  readonly visibleNotes: readonly CamDaiVisibleNote[]
  readonly lastJudgement: CamDaiJudgeEvent | null
  readonly pressedLanes: readonly boolean[]
  readonly lockedLanes: readonly boolean[]
}

export interface CamDaiRhythmSession {
  step(deltaMs: number): CamDaiSessionSnapshot
  pressLane(laneIndex: number): CamDaiJudgeEvent | null
  releaseLane(laneIndex: number): CamDaiJudgeEvent | null
  finishEarly(): CamDaiSessionSnapshot
  getSnapshot(): CamDaiSessionSnapshot
  toOutcome(): CamDaiMinigameOutcome
}

function buildChartFromBeats(spec: CamDaiBeatChartSpec): CamDaiChartDef {
  const trackMeta = CAM_DAI_BGM_TRACKS.find((t) => t.trackId === spec.trackId)
  const beatMs = 60_000 / spec.bpm
  const rawNotes = spec.sequence.map(([beat, lane, holdBeats = 0]) => ({
    lane: Math.max(0, Math.min(CAM_DAI_LANE_COUNT - 1, lane)),
    hitTimeMs: Math.round(spec.leadInMs + beat * beatMs),
    holdDurationMs: holdBeats > 0 ? Math.round(holdBeats * beatMs) : 0,
  }))
  rawNotes.sort((a, b) => a.hitTimeMs - b.hitTimeMs || a.lane - b.lane)

  const hitTimeCounts = new Map<number, number>()
  for (const item of rawNotes) {
    hitTimeCounts.set(item.hitTimeMs, (hitTimeCounts.get(item.hitTimeMs) ?? 0) + 1)
  }

  const rawDefs: CamDaiRawNoteInput[] = rawNotes.map((item, idx) => ({
    id: idx + 1,
    lane: item.lane,
    hitTimeMs: item.hitTimeMs,
    holdDurationMs: item.holdDurationMs,
    isHold: item.holdDurationMs > 0,
    isChord: (hitTimeCounts.get(item.hitTimeMs) ?? 0) >= 2,
  }))
  const notes: readonly CamDaiNoteDef[] = assignCamDaiChartNotePitches(spec.trackId, rawDefs)
  const lastEndMs = notes.reduce((max, n) => Math.max(max, n.hitTimeMs + n.holdDurationMs), spec.leadInMs)
  return {
    trackId: spec.trackId,
    nameKey: trackMeta?.nameKey ?? `homestead.camKhuc.tracks.${spec.trackId}`,
    bpm: spec.bpm,
    difficulty: spec.difficulty,
    difficultyTier: 'intermediate',
    activeLanes: CAM_DAI_ALL_LANES,
    approachWindowMs: CAM_DAI_APPROACH_WINDOW_MS,
    perfectWindowMs: CAM_DAI_PERFECT_WINDOW_MS,
    goodWindowMs: CAM_DAI_GOOD_WINDOW_MS,
    leadInMs: spec.leadInMs,
    durationMs: lastEndMs + spec.tailPadMs,
    notes,
  }
}

export const CAM_DAI_RHYTHM_CHARTS: readonly CamDaiChartDef[] = CAM_DAI_BEAT_CHART_SPECS.map(buildChartFromBeats)

const CAM_DAI_REWARDS_BY_GRADE: Readonly<Record<CamDaiGrade, CamDaiRewardSummary>> = {
  S: { grade: 'S', rewardMultiplier: 1.5, moodRecovery: CAM_DAI_MAX_MOOD_RECOVERY, expGain: CAM_DAI_MAX_EXP_GAIN, masteryDelta: 1, unlocksBgm: true },
  A: { grade: 'A', rewardMultiplier: 1.33, moodRecovery: 20, expGain: 80, masteryDelta: 1, unlocksBgm: true },
  B: { grade: 'B', rewardMultiplier: 1.15, moodRecovery: 17, expGain: 70, masteryDelta: 1, unlocksBgm: true },
  C: { grade: 'C', rewardMultiplier: 1.0, moodRecovery: CAM_DAI_BASE_MOOD_RECOVERY, expGain: CAM_DAI_BASE_EXP_GAIN, masteryDelta: 1, unlocksBgm: true },
}

function remapInnerFourLane(lane: number): number {
  if (lane <= 0) return 1
  if (lane >= CAM_DAI_LANE_COUNT - 1) return 4
  return lane
}

function buildBeginnerChart(base: CamDaiChartDef): CamDaiChartDef {
  const beginnerLeadInMs = 1_100
  const baseFirstMs = base.notes[0]?.hitTimeMs ?? base.leadInMs
  const keptRaw: CamDaiRawNoteInput[] = []
  let lastRawHitMs = -Infinity
  let lastBeginnerHitMs = -Infinity

  for (const src of base.notes) {
    if (src.hitTimeMs === lastRawHitMs) continue
    const lane = remapInnerFourLane(src.lane)
    const hitTimeMs = keptRaw.length < 3 ? beginnerLeadInMs + keptRaw.length * 560 : beginnerLeadInMs + (src.hitTimeMs - baseFirstMs)
    if (keptRaw.length >= 3 && hitTimeMs - lastBeginnerHitMs < CAM_DAI_BEGINNER_MIN_GAP_MS) continue
    keptRaw.push({ id: keptRaw.length + 1, lane, hitTimeMs, holdDurationMs: 0, isHold: false, isChord: false })
    lastRawHitMs = src.hitTimeMs
    lastBeginnerHitMs = hitTimeMs
  }
  const notes = assignCamDaiChartNotePitches(base.trackId, keptRaw)
  const lastEndMs = notes[notes.length - 1]?.hitTimeMs ?? beginnerLeadInMs
  return {
    ...base,
    difficulty: 1,
    difficultyTier: 'beginner',
    activeLanes: CAM_DAI_BEGINNER_LANES,
    approachWindowMs: CAM_DAI_BEGINNER_APPROACH_WINDOW_MS,
    perfectWindowMs: CAM_DAI_BEGINNER_PERFECT_WINDOW_MS,
    goodWindowMs: CAM_DAI_BEGINNER_GOOD_WINDOW_MS,
    leadInMs: beginnerLeadInMs,
    durationMs: Math.max(base.durationMs, lastEndMs + 1_300),
    notes,
  }
}

function buildMasterChart(base: CamDaiChartDef): CamDaiChartDef {
  const merged = base.notes.map((n) => ({ lane: n.lane, hitTimeMs: n.hitTimeMs, holdDurationMs: n.holdDurationMs }))
  const occupied = new Set(base.notes.map((n) => `${n.hitTimeMs}:${n.lane}`))
  for (let i = 0; i < base.notes.length - 1; i += 1) {
    const curr = base.notes[i]!
    const next = base.notes[i + 1]!
    if (!curr.isHold && next.hitTimeMs - curr.hitTimeMs >= 460) {
      const midTime = Math.round((curr.hitTimeMs + next.hitTimeMs) / 2)
      const counterLane = (curr.lane + 3) % CAM_DAI_LANE_COUNT
      if (!occupied.has(`${midTime}:${counterLane}`)) {
        merged.push({ lane: counterLane, hitTimeMs: midTime, holdDurationMs: 0 })
        occupied.add(`${midTime}:${counterLane}`)
      }
    }
  }
  merged.sort((a, b) => a.hitTimeMs - b.hitTimeMs || a.lane - b.lane)
  const hitCounts = new Map<number, number>()
  for (const item of merged) hitCounts.set(item.hitTimeMs, (hitCounts.get(item.hitTimeMs) ?? 0) + 1)
  const rawDefs: CamDaiRawNoteInput[] = merged.map((item, idx) => ({
    id: idx + 1, lane: item.lane, hitTimeMs: item.hitTimeMs, holdDurationMs: item.holdDurationMs,
    isHold: item.holdDurationMs > 0, isChord: (hitCounts.get(item.hitTimeMs) ?? 0) >= 2,
  }))
  const notes = assignCamDaiChartNotePitches(base.trackId, rawDefs)
  const lastEndMs = notes.reduce((max, n) => Math.max(max, n.hitTimeMs + n.holdDurationMs), base.leadInMs)
  return {
    ...base,
    difficulty: 3,
    difficultyTier: 'master',
    activeLanes: CAM_DAI_ALL_LANES,
    approachWindowMs: CAM_DAI_MASTER_APPROACH_WINDOW_MS,
    perfectWindowMs: CAM_DAI_MASTER_PERFECT_WINDOW_MS,
    goodWindowMs: CAM_DAI_MASTER_GOOD_WINDOW_MS,
    durationMs: Math.max(base.durationMs, lastEndMs + 1_300),
    notes,
  }
}

export function getCamDaiChartByTrackId(
  trackId?: string | null,
  difficultyTier: CamDaiDifficultyTier = 'intermediate',
): CamDaiChartDef {
  const challenge = getCamDaiChallengeChartByTrackId(trackId)
  if (challenge) return challenge
  const matched = (trackId ? CAM_DAI_RHYTHM_CHARTS.find((c) => c.trackId === trackId) : undefined) ?? CAM_DAI_RHYTHM_CHARTS[0]!
  if (difficultyTier === 'beginner') return buildBeginnerChart(matched)
  if (difficultyTier === 'master') return buildMasterChart(matched)
  return matched
}

function matchLaneFromToken(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const upper = trimmed.toUpperCase()
  for (const lane of CAM_DAI_LANE_DEFINITIONS) {
    if (lane.keyCode === trimmed || lane.keyCode.toUpperCase() === upper || lane.keyLabel === upper) {
      return lane.laneIndex
    }
  }
  return null
}

export function resolveCamDaiLaneIndexFromKey(codeOrKey: string, fallbackKey?: string): number | null {
  const direct = matchLaneFromToken(codeOrKey)
  if (direct !== null) return direct
  return fallbackKey ? matchLaneFromToken(fallbackKey) : null
}

export function judgeCamDaiTimingDelta(
  deltaMs: number,
  perfectWindowMs = CAM_DAI_PERFECT_WINDOW_MS,
  goodWindowMs = CAM_DAI_GOOD_WINDOW_MS,
): CamDaiJudgement {
  const absDelta = Math.abs(deltaMs)
  if (absDelta <= perfectWindowMs) return 'perfect'
  if (absDelta <= goodWindowMs) return 'good'
  return 'miss'
}

export function computeCamDaiComboMultiplier(combo: number): 1 | 2 | 3 | 4 {
  if (combo >= 24) return 4
  if (combo >= 12) return 3
  if (combo >= 5) return 2
  return 1
}

export function computeCamDaiGrade(accuracyPct: number): CamDaiGrade {
  const safe = Number.isFinite(accuracyPct) ? Math.max(0, Math.min(100, accuracyPct)) : 0
  if (safe >= 90) return 'S'
  if (safe >= 75) return 'A'
  if (safe >= 55) return 'B'
  return 'C'
}

export function computeCamDaiReward(grade: CamDaiGrade): CamDaiRewardSummary {
  return CAM_DAI_REWARDS_BY_GRADE[grade]
}

interface InternalRuntimeNote {
  readonly def: CamDaiNoteDef
  state: CamDaiNoteState
  headJudgement: CamDaiJudgement | null
  holdProgress01: number
}

interface SessionState {
  readonly chart: CamDaiChartDef
  readonly runtimeNotes: readonly InternalRuntimeNote[]
  readonly pressedLanes: boolean[]
  status: 'playing' | 'completed'
  elapsedMs: number
  score: number
  combo: number
  maxCombo: number
  perfectCount: number
  goodCount: number
  missCount: number
  ghostMissCount: number
  lastJudgement: CamDaiJudgeEvent | null
}

function clampRange(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val))
}

function clamp01(val: number): number {
  return clampRange(val, 0, 1)
}

function recordSessionOutcome(
  state: SessionState,
  note: InternalRuntimeNote,
  judgement: CamDaiJudgement,
  deltaMs: number,
  isHoldBonus: boolean,
): CamDaiJudgeEvent {
  let scoreDelta = 0
  if (judgement === 'perfect' || judgement === 'good') {
    state.combo += 1
    state.maxCombo = Math.max(state.maxCombo, state.combo)
    const mult = computeCamDaiComboMultiplier(state.combo)
    if (judgement === 'perfect') {
      state.perfectCount += 1
      scoreDelta = (isHoldBonus ? 150 : 100) * mult
    } else {
      state.goodCount += 1
      scoreDelta = (isHoldBonus ? 95 : 65) * mult
    }
  } else {
    state.missCount += 1
    state.combo = 0
  }
  state.score += scoreDelta
  note.state = judgement === 'miss' ? 'missed' : 'hit'
  const evt: CamDaiJudgeEvent = {
    noteId: note.def.id,
    lane: note.def.lane,
    judgement,
    deltaMs,
    comboAfter: state.combo,
    scoreDelta,
    midiNote: note.def.midiNote,
    pitchHz: note.def.pitchHz,
  }
  state.lastJudgement = evt
  return evt
}

function recordGhostTapMiss(state: SessionState, laneIndex: number): CamDaiJudgeEvent {
  state.missCount += 1
  state.ghostMissCount += 1
  state.combo = 0
  const evt: CamDaiJudgeEvent = {
    noteId: -1,
    lane: laneIndex,
    judgement: 'miss',
    deltaMs: 0,
    comboAfter: 0,
    scoreDelta: 0,
    isGhostTap: true,
    midiNote: 0,
    pitchHz: 0,
  }
  state.lastJudgement = evt
  return evt
}

function advanceActiveHoldsAndMisses(state: SessionState): void {
  const { goodWindowMs } = state.chart
  for (const note of state.runtimeNotes) {
    if (note.state === 'pending' && state.elapsedMs > note.def.hitTimeMs + goodWindowMs) {
      recordSessionOutcome(state, note, 'miss', state.elapsedMs - note.def.hitTimeMs, false)
    } else if (note.state === 'holding') {
      const holdElapsed = state.elapsedMs - note.def.hitTimeMs
      note.holdProgress01 = clamp01(note.def.holdDurationMs > 0 ? holdElapsed / note.def.holdDurationMs : 1)
      if (state.elapsedMs >= note.def.hitTimeMs + note.def.holdDurationMs) {
        note.holdProgress01 = 1
        recordSessionOutcome(state, note, note.headJudgement ?? 'perfect', 0, true)
      }
    }
  }
}

function buildSessionVisibleNotes(state: SessionState): readonly CamDaiVisibleNote[] {
  const views: CamDaiVisibleNote[] = []
  const approachWindowMs = state.chart.approachWindowMs
  for (const note of state.runtimeNotes) {
    if (note.state !== 'pending' && note.state !== 'holding') continue
    const msToHead = note.def.hitTimeMs - state.elapsedMs
    if (msToHead > approachWindowMs) continue
    const msToTail = note.def.hitTimeMs + note.def.holdDurationMs - state.elapsedMs
    const approach01 =
      note.state === 'holding'
        ? 1
        : clampRange(1 - msToHead / approachWindowMs, 0, CAM_DAI_FALLTHROUGH_RATIO)
    const tailApproach01 = note.def.isHold ? clamp01(1 - msToTail / approachWindowMs) : null
    views.push({
      id: note.def.id,
      lane: note.def.lane,
      hitTimeMs: note.def.hitTimeMs,
      holdDurationMs: note.def.holdDurationMs,
      isHold: note.def.isHold,
      isChord: note.def.isChord,
      midiNote: note.def.midiNote,
      pitchHz: note.def.pitchHz,
      state: note.state,
      approach01,
      tailApproach01,
      holdProgress01: note.holdProgress01,
    })
  }
  return views
}

export function buildCamDaiCountdownVisibleNotes(
  chart: CamDaiChartDef,
  remainingCountdownMs: number,
): readonly CamDaiVisibleNote[] {
  const virtualElapsedMs = -Math.max(0, remainingCountdownMs)
  const approachWindowMs = chart.approachWindowMs
  const views: CamDaiVisibleNote[] = []
  for (const def of chart.notes) {
    const msToHead = def.hitTimeMs - virtualElapsedMs
    if (msToHead > approachWindowMs) continue
    const msToTail = def.hitTimeMs + def.holdDurationMs - virtualElapsedMs
    const approach01 = clampRange(1 - msToHead / approachWindowMs, 0, CAM_DAI_FALLTHROUGH_RATIO)
    const tailApproach01 = def.isHold ? clamp01(1 - msToTail / approachWindowMs) : null
    views.push({
      id: def.id,
      lane: def.lane,
      hitTimeMs: def.hitTimeMs,
      holdDurationMs: def.holdDurationMs,
      isHold: def.isHold,
      isChord: def.isChord,
      midiNote: def.midiNote,
      pitchHz: def.pitchHz,
      state: 'pending',
      approach01,
      tailApproach01,
      holdProgress01: 0,
    })
  }
  return views
}

function buildSessionSnapshot(state: SessionState): CamDaiSessionSnapshot {
  const judgedCount = state.perfectCount + state.goodCount + state.missCount
  const denom = state.status === 'completed' ? state.runtimeNotes.length + state.ghostMissCount : judgedCount
  const accuracyPct =
    denom <= 0 ? 100 : Math.round((((state.perfectCount + state.goodCount * 0.65) / denom) * 100) * 10) / 10
  const grade = computeCamDaiGrade(accuracyPct)
  const lockedLanes = Array<boolean>(CAM_DAI_LANE_COUNT).fill(false)
  return {
    trackId: state.chart.trackId,
    nameKey: state.chart.nameKey,
    bpm: state.chart.bpm,
    difficultyTier: state.chart.difficultyTier,
    activeLanes: state.chart.activeLanes,
    approachWindowMs: state.chart.approachWindowMs,
    status: state.status,
    elapsedMs: state.elapsedMs,
    durationMs: state.chart.durationMs,
    progress01: clamp01(state.chart.durationMs > 0 ? state.elapsedMs / state.chart.durationMs : 1),
    score: state.score,
    combo: state.combo,
    comboMultiplier: computeCamDaiComboMultiplier(state.combo),
    maxCombo: state.maxCombo,
    perfectCount: state.perfectCount,
    goodCount: state.goodCount,
    missCount: state.missCount,
    ghostMissCount: state.ghostMissCount,
    totalNotes: state.runtimeNotes.length,
    judgedCount,
    accuracyPct,
    grade,
    reward: computeCamDaiReward(grade),
    visibleNotes: buildSessionVisibleNotes(state),
    lastJudgement: state.lastJudgement,
    pressedLanes: [...state.pressedLanes],
    lockedLanes,
  }
}

function pressSessionLane(state: SessionState, laneIndex: number): CamDaiJudgeEvent | null {
  if (laneIndex < 0 || laneIndex >= CAM_DAI_LANE_COUNT) return null
  state.pressedLanes[laneIndex] = true
  if (state.status !== 'playing') return null
  if (state.runtimeNotes.some((n) => n.def.lane === laneIndex && n.state === 'holding')) return null
  if (!state.chart.activeLanes.includes(laneIndex)) return recordGhostTapMiss(state, laneIndex)
  const { perfectWindowMs, goodWindowMs } = state.chart
  const candidate = state.runtimeNotes.find(
    (n) =>
      n.def.lane === laneIndex &&
      n.state === 'pending' &&
      Math.abs(n.def.hitTimeMs - state.elapsedMs) <= goodWindowMs,
  )
  if (!candidate) return recordGhostTapMiss(state, laneIndex)
  const deltaMs = state.elapsedMs - candidate.def.hitTimeMs
  const judgement = judgeCamDaiTimingDelta(deltaMs, perfectWindowMs, goodWindowMs)
  if (!candidate.def.isHold) {
    return recordSessionOutcome(state, candidate, judgement, deltaMs, false)
  }
  candidate.state = 'holding'
  candidate.headJudgement = judgement
  candidate.holdProgress01 = clamp01(candidate.def.holdDurationMs > 0 ? deltaMs / candidate.def.holdDurationMs : 0)
  const evt: CamDaiJudgeEvent = {
    noteId: candidate.def.id,
    lane: laneIndex,
    judgement,
    deltaMs,
    comboAfter: state.combo,
    scoreDelta: 0,
    midiNote: candidate.def.midiNote,
    pitchHz: candidate.def.pitchHz,
  }
  state.lastJudgement = evt
  return evt
}

function releaseSessionLane(state: SessionState, laneIndex: number): CamDaiJudgeEvent | null {
  if (laneIndex < 0 || laneIndex >= CAM_DAI_LANE_COUNT) return null
  state.pressedLanes[laneIndex] = false
  if (state.status !== 'playing') return null
  const holding = state.runtimeNotes.find((n) => n.def.lane === laneIndex && n.state === 'holding')
  if (!holding) return null
  const { perfectWindowMs, goodWindowMs } = state.chart
  const remainingMs = holding.def.hitTimeMs + holding.def.holdDurationMs - state.elapsedMs
  if (remainingMs <= goodWindowMs) {
    holding.holdProgress01 = 1
    const finalJudge: CamDaiJudgement =
      remainingMs <= perfectWindowMs ? (holding.headJudgement ?? 'perfect') : 'good'
    return recordSessionOutcome(state, holding, finalJudge, -remainingMs, true)
  }
  if (holding.holdProgress01 >= 0.5) {
    return recordSessionOutcome(state, holding, 'good', -remainingMs, true)
  }
  return recordSessionOutcome(state, holding, 'miss', -remainingMs, false)
}

function finishSessionEarly(state: SessionState): CamDaiSessionSnapshot {
  if (state.status === 'playing') {
    for (const note of state.runtimeNotes) {
      if (note.state === 'holding') {
        recordSessionOutcome(state, note, note.headJudgement ?? 'good', 0, true)
      } else if (note.state === 'pending') {
        recordSessionOutcome(state, note, 'miss', state.chart.goodWindowMs + 1, false)
      }
    }
    state.elapsedMs = state.chart.durationMs
    state.status = 'completed'
  }
  return buildSessionSnapshot(state)
}

export function createCamDaiRhythmSession(
  trackId?: string | null,
  opts?: { readonly difficulty?: CamDaiDifficultyTier },
): CamDaiRhythmSession {
  const chart = getCamDaiChartByTrackId(trackId, opts?.difficulty ?? 'intermediate')
  const state: SessionState = {
    chart,
    runtimeNotes: chart.notes.map((def) => ({ def, state: 'pending', headJudgement: null, holdProgress01: 0 })),
    pressedLanes: Array<boolean>(CAM_DAI_LANE_COUNT).fill(false),
    status: 'playing',
    elapsedMs: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    perfectCount: 0,
    goodCount: 0,
    missCount: 0,
    ghostMissCount: 0,
    lastJudgement: null,
  }

  return {
    step(deltaMs: number): CamDaiSessionSnapshot {
      if (state.status !== 'playing') return buildSessionSnapshot(state)
      const safeDt = Number.isFinite(deltaMs) ? Math.max(0, Math.min(250, deltaMs)) : 0
      state.elapsedMs = Math.min(state.chart.durationMs, state.elapsedMs + safeDt)
      advanceActiveHoldsAndMisses(state)
      if (state.elapsedMs >= state.chart.durationMs) {
        state.status = 'completed'
      }
      return buildSessionSnapshot(state)
    },
    pressLane: (laneIndex: number) => pressSessionLane(state, laneIndex),
    releaseLane: (laneIndex: number) => releaseSessionLane(state, laneIndex),
    finishEarly: () => finishSessionEarly(state),
    getSnapshot: () => buildSessionSnapshot(state),
    toOutcome(): CamDaiMinigameOutcome {
      const snap = buildSessionSnapshot(state)
      const outcome = {
        trackId: snap.trackId,
        score: snap.score,
        accuracyPct: snap.accuracyPct,
        grade: snap.grade,
        maxCombo: snap.maxCombo,
        perfectCount: snap.perfectCount,
        goodCount: snap.goodCount,
        missCount: snap.missCount,
        reward: snap.reward,
      }
      return snap.status === 'completed' ? results.finish(state, outcome)! : outcome
    },
  }
}

const results = createResultBook<CamDaiMinigameOutcome>()
export const consumeCamDaiRhythmResult = results.consume
