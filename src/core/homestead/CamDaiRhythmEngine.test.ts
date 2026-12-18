import { describe, expect, it } from 'vitest'
import { KN03_DOAN_HON_CAM_TRACK_ID, KN06_BICH_HAI_TRIEU_SINH_TRACK_ID } from './CamDaiChallengeCharts'
import { getCamDaiTrackScale, midiToFreqHz } from './CamDaiNoteMelodies'
import { CAM_DAI_BGM_TRACKS } from './HomesteadSystem'
import {
  CAM_DAI_APPROACH_WINDOW_MS,
  CAM_DAI_BASE_EXP_GAIN,
  CAM_DAI_BASE_MOOD_RECOVERY,
  CAM_DAI_FALLTHROUGH_RATIO,
  CAM_DAI_GOOD_WINDOW_MS,
  CAM_DAI_LANE_COUNT,
  CAM_DAI_LANE_DEFINITIONS,
  CAM_DAI_MAX_EXP_GAIN,
  CAM_DAI_MAX_MOOD_RECOVERY,
  CAM_DAI_PERFECT_WINDOW_MS,
  CAM_DAI_RHYTHM_CHARTS,
  computeCamDaiComboMultiplier,
  computeCamDaiGrade,
  computeCamDaiReward,
  createCamDaiRhythmSession,
  getCamDaiChartByTrackId,
  judgeCamDaiTimingDelta,
  resolveCamDaiLaneIndexFromKey,
  type CamDaiRhythmSession,
} from './CamDaiRhythmEngine'

function advanceSessionTo(session: CamDaiRhythmSession, targetMs: number): void {
  while (session.getSnapshot().elapsedMs < targetMs) {
    const remain = targetMs - session.getSnapshot().elapsedMs
    session.step(Math.min(25, remain))
  }
}

describe('CamDaiRhythmEngine (WWM 6-Lane Graceful Melody Guqin Engine)', () => {
  it('defines 6 split left/right lanes (S D F | J K L) with exact frequencies and key resolution', () => {
    expect(CAM_DAI_LANE_COUNT).toBe(6)
    expect(CAM_DAI_LANE_DEFINITIONS).toHaveLength(6)
    expect(CAM_DAI_APPROACH_WINDOW_MS).toBe(1_800)
    expect(CAM_DAI_FALLTHROUGH_RATIO).toBe(1.12)

    expect(
      CAM_DAI_LANE_DEFINITIONS.map((l) => ({
        laneIndex: l.laneIndex,
        id: l.id,
        hand: l.hand,
        keyLabel: l.keyLabel,
        keyCode: l.keyCode,
        frequencyHz: l.frequencyHz,
      })),
    ).toEqual([
      { laneIndex: 0, id: 'cung', hand: 'left', keyLabel: 'S', keyCode: 'KeyS', frequencyHz: 261.63 },
      { laneIndex: 1, id: 'thuong', hand: 'left', keyLabel: 'D', keyCode: 'KeyD', frequencyHz: 293.66 },
      { laneIndex: 2, id: 'gioc', hand: 'left', keyLabel: 'F', keyCode: 'KeyF', frequencyHz: 329.63 },
      { laneIndex: 3, id: 'chuy', hand: 'right', keyLabel: 'J', keyCode: 'KeyJ', frequencyHz: 392.0 },
      { laneIndex: 4, id: 'vu', hand: 'right', keyLabel: 'K', keyCode: 'KeyK', frequencyHz: 440.0 },
      { laneIndex: 5, id: 'bien_cung', hand: 'right', keyLabel: 'L', keyCode: 'KeyL', frequencyHz: 523.25 },
    ])

    const expectedKeys = [
      ['KeyS', 's', 'S', 0],
      ['KeyD', 'd', 'D', 1],
      ['KeyF', 'f', 'F', 2],
      ['KeyJ', 'j', 'J', 3],
      ['KeyK', 'k', 'K', 4],
      ['KeyL', 'l', 'L', 5],
    ] as const
    for (const [code, lower, upper, idx] of expectedKeys) {
      expect(resolveCamDaiLaneIndexFromKey(code)).toBe(idx)
      expect(resolveCamDaiLaneIndexFromKey(lower)).toBe(idx)
      expect(resolveCamDaiLaneIndexFromKey(upper)).toBe(idx)
      expect(resolveCamDaiLaneIndexFromKey('Unidentified', lower)).toBe(idx)
    }

    expect(resolveCamDaiLaneIndexFromKey('KeyA')).toBeNull()
    expect(resolveCamDaiLaneIndexFromKey('a')).toBeNull()
    expect(resolveCamDaiLaneIndexFromKey('KeyX')).toBeNull()
    expect(resolveCamDaiLaneIndexFromKey('')).toBeNull()
  })

  it('provides 5 musical 6-lane charts with taps, 420-760ms holds, left+right chords, and zero lane overlaps', () => {
    expect(CAM_DAI_RHYTHM_CHARTS).toHaveLength(CAM_DAI_BGM_TRACKS.length)

    for (const track of CAM_DAI_BGM_TRACKS) {
      const chart = getCamDaiChartByTrackId(track.trackId)
      expect(chart.trackId).toBe(track.trackId)
      expect(chart.nameKey).toBe(track.nameKey)
      expect(chart.leadInMs).toBeGreaterThanOrEqual(1_250)
      expect(chart.leadInMs).toBeLessThanOrEqual(1_450)
      expect(chart.leadInMs).toBeLessThan(CAM_DAI_APPROACH_WINDOW_MS)
      expect(chart.durationMs).toBeGreaterThanOrEqual(22_000)
      expect(chart.durationMs).toBeLessThanOrEqual(28_500)
      expect(chart.notes.length).toBeGreaterThanOrEqual(45)

      const usedLanes = new Set<number>()
      const holdNotes = chart.notes.filter((n) => n.isHold)
      const chordNotes = chart.notes.filter((n) => n.isChord)
      expect(chart.notes.some((n) => !n.isHold)).toBe(true)
      expect(holdNotes.length).toBeGreaterThanOrEqual(8)
      expect(chordNotes.length).toBeGreaterThanOrEqual(12)

      for (const h of holdNotes) {
        expect(h.holdDurationMs).toBeGreaterThanOrEqual(420)
        expect(h.holdDurationMs).toBeLessThanOrEqual(760)
      }

      // Verify chronological sorting and clean non-overlapping per-lane spacing.
      const lastLaneEnd = new Map<number, number>()
      let prevTime = -1
      for (const note of chart.notes) {
        usedLanes.add(note.lane)
        expect(note.lane).toBeGreaterThanOrEqual(0)
        expect(note.lane).toBeLessThan(CAM_DAI_LANE_COUNT)
        expect(note.hitTimeMs).toBeGreaterThanOrEqual(prevTime)
        prevTime = note.hitTimeMs

        const prevEnd = lastLaneEnd.get(note.lane)
        if (prevEnd !== undefined) {
          expect(note.hitTimeMs - prevEnd).toBeGreaterThanOrEqual(200)
        }
        lastLaneEnd.set(note.lane, note.hitTimeMs + note.holdDurationMs)
      }
      expect(usedLanes.size).toBe(CAM_DAI_LANE_COUNT)
    }
  })

  it('exposes 3-5 poised opening visibleNotes at elapsedMs = 0 (ready state) on every track', () => {
    for (const track of CAM_DAI_BGM_TRACKS) {
      const session = createCamDaiRhythmSession(track.trackId)
      const snap = session.getSnapshot()
      expect(snap.elapsedMs).toBe(0)
      expect(snap.visibleNotes.length).toBeGreaterThanOrEqual(3)
      expect(snap.visibleNotes.length).toBeLessThanOrEqual(5)

      for (const note of snap.visibleNotes) {
        expect(note.state).toBe('pending')
        expect(note.approach01).toBeGreaterThanOrEqual(0.04)
        expect(note.approach01).toBeLessThanOrEqual(0.35)
        if (!note.isHold) {
          expect(note.tailApproach01).toBeNull()
        }
      }
    }
  })

  it('cascades 4-6+ simultaneous tap, hold, and chord notes at t = 3500..5500ms on bgm001 and bgm002', () => {
    for (const trackId of ['bgm001', 'bgm002'] as const) {
      const session = createCamDaiRhythmSession(trackId)
      for (const sampleMs of [3_500, 4_500, 5_500]) {
        advanceSessionTo(session, sampleMs)
        const visible = session.getSnapshot().visibleNotes
        expect(visible.length).toBeGreaterThanOrEqual(5)
        expect(visible.some((n) => !n.isHold && !n.isChord)).toBe(true)
        expect(visible.some((n) => n.isHold)).toBe(true)
        expect(visible.some((n) => n.isChord)).toBe(true)
      }
    }
  })

  it('lets pending notes fall smoothly past approach01 > 1.0 up to CAM_DAI_FALLTHROUGH_RATIO before missing', () => {
    const chart = getCamDaiChartByTrackId('bgm001')
    const firstNote = chart.notes[0]!
    const session = createCamDaiRhythmSession('bgm001')

    advanceSessionTo(session, firstNote.hitTimeMs)
    const atLine = session.getSnapshot().visibleNotes.find((n) => n.id === firstNote.id)
    expect(atLine?.approach01).toBeCloseTo(1.0, 5)
    expect(atLine?.tailApproach01).toBeNull()

    // 90ms late: still pending inside tightened 130ms Good window and falling smoothly past 1.0 (1.05).
    advanceSessionTo(session, firstNote.hitTimeMs + 90)
    const pastLine = session.getSnapshot().visibleNotes.find((n) => n.id === firstNote.id)
    expect(pastLine?.state).toBe('pending')
    expect(pastLine?.approach01).toBeCloseTo(1 + 90 / CAM_DAI_APPROACH_WINDOW_MS, 5)
    expect(pastLine!.approach01).toBeGreaterThan(1.0)
    expect(pastLine!.approach01).toBeLessThanOrEqual(CAM_DAI_FALLTHROUGH_RATIO)

    // 130ms late (boundary of Good window): still pending at 1 + 130 / 1800 <= 1.12.
    advanceSessionTo(session, firstNote.hitTimeMs + CAM_DAI_GOOD_WINDOW_MS)
    const atMissEdge = session.getSnapshot().visibleNotes.find((n) => n.id === firstNote.id)
    expect(atMissEdge?.state).toBe('pending')
    expect(atMissEdge?.approach01).toBeCloseTo(1 + CAM_DAI_GOOD_WINDOW_MS / CAM_DAI_APPROACH_WINDOW_MS, 5)

    // Past 130ms: marked missed and removed from visibleNotes.
    session.step(10)
    const afterMiss = session.getSnapshot()
    expect(afterMiss.visibleNotes.some((n) => n.id === firstNote.id)).toBe(false)
    expect(afterMiss.missCount).toBeGreaterThanOrEqual(1)
  })

  it('locks holding note head at approach01 = 1 while tailApproach01 advances smoothly toward 1.0', () => {
    const chart = getCamDaiChartByTrackId('bgm001')
    const firstHold = chart.notes.find((n) => n.isHold)!
    const session = createCamDaiRhythmSession('bgm001')

    advanceSessionTo(session, firstHold.hitTimeMs)
    const beforePress = session.getSnapshot().visibleNotes.find((n) => n.id === firstHold.id)!
    expect(beforePress.isHold).toBe(true)
    expect(beforePress.tailApproach01).not.toBeNull()
    expect(beforePress.tailApproach01!).toBeLessThan(beforePress.approach01)

    const headHit = session.pressLane(firstHold.lane)
    expect(headHit?.judgement).toBe('perfect')

    const mid1Ms = firstHold.hitTimeMs + Math.round(firstHold.holdDurationMs * 0.35)
    advanceSessionTo(session, mid1Ms)
    const mid1 = session.getSnapshot().visibleNotes.find((n) => n.id === firstHold.id)!
    expect(mid1.state).toBe('holding')
    expect(mid1.approach01).toBe(1)
    expect(mid1.tailApproach01).not.toBeNull()

    const mid2Ms = firstHold.hitTimeMs + Math.round(firstHold.holdDurationMs * 0.75)
    advanceSessionTo(session, mid2Ms)
    const mid2 = session.getSnapshot().visibleNotes.find((n) => n.id === firstHold.id)!
    expect(mid2.state).toBe('holding')
    expect(mid2.approach01).toBe(1)
    expect(mid2.tailApproach01!).toBeGreaterThan(mid1.tailApproach01!)
    expect(mid2.tailApproach01!).toBeLessThan(1)

    advanceSessionTo(session, firstHold.hitTimeMs + firstHold.holdDurationMs)
    const completedSnap = session.getSnapshot()
    expect(completedSnap.visibleNotes.some((n) => n.id === firstHold.id)).toBe(false)
    expect(completedSnap.perfectCount).toBeGreaterThanOrEqual(1)
  })

  it('scores simultaneous 2-lane Song Am chords independently without cross-lane starvation', () => {
    const chart = getCamDaiChartByTrackId('bgm001')
    const chordTime = chart.notes.find((n) => n.isChord && !n.isHold)!.hitTimeMs
    const chordNotes = chart.notes.filter((n) => n.hitTimeMs === chordTime)
    expect(chordNotes).toHaveLength(2)
    expect(chordNotes[0]!.lane).toBeLessThan(3)
    expect(chordNotes[1]!.lane).toBeGreaterThanOrEqual(3)

    const session = createCamDaiRhythmSession('bgm001')
    advanceSessionTo(session, chordTime)

    const visChord = session.getSnapshot().visibleNotes.filter((n) => n.hitTimeMs === chordTime)
    expect(visChord).toHaveLength(2)
    expect(visChord.every((n) => n.isChord)).toBe(true)

    const leftEvt = session.pressLane(chordNotes[0]!.lane)
    const rightEvt = session.pressLane(chordNotes[1]!.lane)
    expect(leftEvt?.judgement).toBe('perfect')
    expect(rightEvt?.judgement).toBe('perfect')
    expect(leftEvt?.noteId).toBe(chordNotes[0]!.id)
    expect(rightEvt?.noteId).toBe(chordNotes[1]!.id)
    expect(rightEvt!.comboAfter).toBe(leftEvt!.comboAfter + 1)
    expect(leftEvt!.scoreDelta).toBeGreaterThan(0)
    expect(rightEvt!.scoreDelta).toBeGreaterThan(0)
  })

  it('judges tightened timing windows cleanly (65/130) and awards Grade S on a full-combo 6-lane playthrough', () => {
    expect(CAM_DAI_PERFECT_WINDOW_MS).toBe(65)
    expect(CAM_DAI_GOOD_WINDOW_MS).toBe(130)
    expect(judgeCamDaiTimingDelta(0)).toBe('perfect')
    expect(judgeCamDaiTimingDelta(CAM_DAI_PERFECT_WINDOW_MS)).toBe('perfect')
    expect(judgeCamDaiTimingDelta(-CAM_DAI_PERFECT_WINDOW_MS)).toBe('perfect')
    expect(judgeCamDaiTimingDelta(CAM_DAI_PERFECT_WINDOW_MS + 1)).toBe('good')
    expect(judgeCamDaiTimingDelta(-CAM_DAI_GOOD_WINDOW_MS)).toBe('good')
    expect(judgeCamDaiTimingDelta(CAM_DAI_GOOD_WINDOW_MS + 1)).toBe('miss')

    const chart = getCamDaiChartByTrackId('bgm001')
    const session = createCamDaiRhythmSession('bgm001')

    // Build chronological press/release event schedule so simultaneous chords and holds resolve cleanly.
    const events: { timeMs: number; type: 'press' | 'release'; lane: number }[] = []
    for (const note of chart.notes) {
      events.push({ timeMs: note.hitTimeMs, type: 'press', lane: note.lane })
      events.push({
        timeMs: note.isHold ? note.hitTimeMs + note.holdDurationMs : note.hitTimeMs + 15,
        type: 'release',
        lane: note.lane,
      })
    }
    events.sort((a, b) => a.timeMs - b.timeMs || (a.type === 'release' ? -1 : 1))

    for (const ev of events) {
      advanceSessionTo(session, ev.timeMs)
      if (ev.type === 'press') {
        const hit = session.pressLane(ev.lane)
        expect(hit?.judgement).toBe('perfect')
      } else {
        session.releaseLane(ev.lane)
      }
    }

    advanceSessionTo(session, chart.durationMs)
    const snap = session.getSnapshot()
    expect(snap.status).toBe('completed')
    expect(snap.perfectCount).toBe(chart.notes.length)
    expect(snap.goodCount).toBe(0)
    expect(snap.missCount).toBe(0)
    expect(snap.accuracyPct).toBe(100)
    expect(snap.maxCombo).toBe(chart.notes.length)
    expect(snap.grade).toBe('S')
    expect(snap.reward).toEqual({
      grade: 'S',
      rewardMultiplier: 1.5,
      moodRecovery: CAM_DAI_MAX_MOOD_RECOVERY,
      expGain: CAM_DAI_MAX_EXP_GAIN,
      masteryDelta: 1,
      unlocksBgm: true,
    })
    expect(session.toOutcome().grade).toBe('S')
  })

  it('handles early hold releases, finishEarly Grade C floor, and monotonic C < B < A < S scaling', () => {
    const chart = getCamDaiChartByTrackId('bgm002')
    const firstHold = chart.notes.find((n) => n.isHold)!
    const holdSession = createCamDaiRhythmSession('bgm002')

    advanceSessionTo(holdSession, firstHold.hitTimeMs)
    holdSession.pressLane(firstHold.lane)
    advanceSessionTo(holdSession, firstHold.hitTimeMs + Math.round(firstHold.holdDurationMs * 0.2))
    const relEvt = holdSession.releaseLane(firstHold.lane)
    expect(relEvt?.judgement).toBe('miss')

    const earlySession = createCamDaiRhythmSession('bgm007')
    const earlySnap = earlySession.finishEarly()
    expect(earlySnap.status).toBe('completed')
    expect(earlySnap.grade).toBe('C')
    expect(earlySnap.reward).toEqual({
      grade: 'C',
      rewardMultiplier: 1.0,
      moodRecovery: CAM_DAI_BASE_MOOD_RECOVERY,
      expGain: CAM_DAI_BASE_EXP_GAIN,
      masteryDelta: 1,
      unlocksBgm: true,
    })

    const grades = (['C', 'B', 'A', 'S'] as const).map((g) => computeCamDaiReward(g))
    for (let i = 1; i < grades.length; i += 1) {
      expect(grades[i]!.moodRecovery).toBeGreaterThan(grades[i - 1]!.moodRecovery)
      expect(grades[i]!.expGain).toBeGreaterThan(grades[i - 1]!.expGain)
      expect(grades[i]!.rewardMultiplier).toBeGreaterThan(grades[i - 1]!.rewardMultiplier)
    }
    expect(computeCamDaiGrade(92)).toBe('S')
    expect(computeCamDaiGrade(78)).toBe('A')
    expect(computeCamDaiGrade(60)).toBe('B')
    expect(computeCamDaiGrade(25)).toBe('C')
  })

  it('builds beginner 4-inner-lane charts across all 5 tracks with >=500ms spacing, 0 holds, 0 chords, and >=3 poised notes', () => {
    for (const track of CAM_DAI_BGM_TRACKS) {
      const chart = getCamDaiChartByTrackId(track.trackId, 'beginner')
      expect(chart.difficultyTier).toBe('beginner')
      expect(chart.activeLanes).toEqual([1, 2, 3, 4])
      expect(chart.approachWindowMs).toBe(2_300)
      expect(chart.notes.every((n) => !n.isHold && !n.isChord)).toBe(true)
      expect(chart.notes.every((n) => n.lane >= 1 && n.lane <= 4)).toBe(true)
      for (let i = 1; i < chart.notes.length; i += 1) {
        expect(chart.notes[i]!.hitTimeMs - chart.notes[i - 1]!.hitTimeMs).toBeGreaterThanOrEqual(500)
      }
      const session = createCamDaiRhythmSession(track.trackId, { difficulty: 'beginner' })
      const snap0 = session.getSnapshot()
      expect(snap0.visibleNotes.length).toBeGreaterThanOrEqual(3)
      const outcome = session.finishEarly()
      expect(outcome.reward.expGain).toBeGreaterThanOrEqual(60)
      expect(outcome.reward.expGain).toBeLessThanOrEqual(90)
      expect(outcome.reward.moodRecovery).toBeGreaterThanOrEqual(14)
      expect(outcome.reward.moodRecovery).toBeLessThanOrEqual(24)
    }

    const masterChart = getCamDaiChartByTrackId('bgm001', 'master')
    const interChart = getCamDaiChartByTrackId('bgm001', 'intermediate')
    expect(masterChart.difficultyTier).toBe('master')
    expect(masterChart.activeLanes).toEqual([0, 1, 2, 3, 4, 5])
    expect(masterChart.approachWindowMs).toBeLessThan(interChart.approachWindowMs)
    expect(masterChart.notes.length).toBeGreaterThanOrEqual(interChart.notes.length)
  })

  it('assigns valid in-scale Chinese pentatonic midiNote and pitchHz to every note across all 5 tracks, 3 difficulties, and both Ky Ngo duels', () => {
    for (const track of CAM_DAI_BGM_TRACKS) {
      const scale = getCamDaiTrackScale(track.trackId)
      expect(scale.tonicHz).toBeGreaterThan(100)
      expect(scale.fifthHz).toBeGreaterThan(scale.tonicHz)

      for (const tier of ['beginner', 'intermediate', 'master'] as const) {
        const chart = getCamDaiChartByTrackId(track.trackId, tier)
        for (const note of chart.notes) {
          expect(scale.scaleMidi).toContain(note.midiNote)
          expect(note.pitchHz).toBe(midiToFreqHz(note.midiNote))
        }
      }
    }

    for (const duelTrackId of [KN03_DOAN_HON_CAM_TRACK_ID, KN06_BICH_HAI_TRIEU_SINH_TRACK_ID]) {
      const scale = getCamDaiTrackScale(duelTrackId)
      const chart = getCamDaiChartByTrackId(duelTrackId)
      expect(chart.perfectWindowMs).toBe(70)
      expect(chart.goodWindowMs).toBe(140)
      for (const note of chart.notes) {
        expect(scale.scaleMidi).toContain(note.midiNote)
        expect(note.pitchHz).toBe(midiToFreqHz(note.midiNote))
      }
    }
  })

  it('removes key lockout delay (0ms), scales combo multipliers x1..x4, resets combo on any miss/spam, and penalizes empty-lane mashing', () => {
    expect(computeCamDaiComboMultiplier(0)).toBe(1)
    expect(computeCamDaiComboMultiplier(5)).toBe(2)
    expect(computeCamDaiComboMultiplier(12)).toBe(3)
    expect(computeCamDaiComboMultiplier(24)).toBe(4)

    // 1. Inactive/empty lane press resets combo to 0 with ZERO lockout delay: a note 30ms later still hits cleanly.
    const chart0 = getCamDaiChartByTrackId('bgm001')
    const firstNote = chart0.notes[0]!
    const begSession = createCamDaiRhythmSession('bgm001', { difficulty: 'beginner' })
    const inactiveEvt = begSession.pressLane(0)
    expect(inactiveEvt).toMatchObject({
      noteId: -1,
      lane: 0,
      judgement: 'miss',
      isGhostTap: true,
      comboAfter: 0,
      midiNote: 0,
      pitchHz: 0,
    })
    expect(begSession.getSnapshot().ghostMissCount).toBe(1)
    expect(begSession.getSnapshot().lockedLanes.every((v) => !v)).toBe(true)

    // Pressing again early resets combo without locking out the target lane; hitting 30ms later when a note enters still scores!
    const fastSession = createCamDaiRhythmSession('bgm001')
    advanceSessionTo(fastSession, firstNote.hitTimeMs - 200)
    expect(fastSession.pressLane(firstNote.lane)?.judgement).toBe('miss')
    fastSession.releaseLane(firstNote.lane)
    advanceSessionTo(fastSession, firstNote.hitTimeMs - 170)
    expect(fastSession.getSnapshot().lockedLanes[firstNote.lane]).toBe(false)
    advanceSessionTo(fastSession, firstNote.hitTimeMs)
    const followHit = fastSession.pressLane(firstNote.lane)
    expect(followHit?.judgement).toBe('perfect')
    expect(followHit?.comboAfter).toBe(1)

    // 2. Simultaneous 6-key mash on every beat accumulates ghost misses, resets combo to 0, and drops Grade to C.
    const mashSession = createCamDaiRhythmSession('bgm001')
    for (const note of chart0.notes) {
      advanceSessionTo(mashSession, note.hitTimeMs)
      mashSession.pressLane(note.lane)
      mashSession.releaseLane(note.lane)
      for (let lane = 0; lane < CAM_DAI_LANE_COUNT; lane += 1) {
        if (lane !== note.lane) {
          mashSession.pressLane(lane)
          mashSession.releaseLane(lane)
        }
      }
    }
    advanceSessionTo(mashSession, chart0.durationMs)
    const mashSnap = mashSession.getSnapshot()
    expect(mashSnap.ghostMissCount).toBeGreaterThan(20)
    expect(mashSnap.grade).toBe('C')
    expect(mashSnap.combo).toBe(0)
    expect(mashSnap.comboMultiplier).toBe(1)
  })
})
