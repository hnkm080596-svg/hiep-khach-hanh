// Pure Chinese pentatonic melody sequences, track tonal scales, and chart pitch assignment for Cam Dai.
// Zero Vue, DOM, or WebAudio dependencies.

export interface CamDaiTrackScaleDef {
  readonly trackId: string
  readonly tonicHz: number
  readonly fifthHz: number
  readonly scaleMidi: readonly number[]
}

export interface CamDaiRawNoteInput {
  readonly id: number
  readonly lane: number
  readonly hitTimeMs: number
  readonly holdDurationMs: number
  readonly isHold: boolean
  readonly isChord: boolean
}

export interface CamDaiPitchedNoteDef extends CamDaiRawNoteInput {
  readonly midiNote: number
  readonly pitchHz: number
}

export type BeatNoteTuple = readonly [beat: number, lane: number, holdBeats?: number]

export interface CamDaiBeatChartSpec {
  readonly trackId: string
  readonly bpm: number
  readonly difficulty: 1 | 2 | 3
  readonly leadInMs: number
  readonly tailPadMs: number
  readonly sequence: readonly BeatNoteTuple[]
}

export function midiToFreqHz(midi: number): number {
  return Math.round(440 * Math.pow(2, (midi - 69) / 12) * 100) / 100
}

const TRACK_SCALES: Readonly<Record<string, CamDaiTrackScaleDef>> = {
  // D major pentatonic: D, E, F#, A, B
  bgm001: {
    trackId: 'bgm001',
    tonicHz: midiToFreqHz(50),
    fifthHz: midiToFreqHz(57),
    scaleMidi: [50, 52, 54, 57, 59, 62, 64, 66, 69, 71, 74, 76],
  },
  // G major pentatonic: G, A, B, D, E
  bgm002: {
    trackId: 'bgm002',
    tonicHz: midiToFreqHz(55),
    fifthHz: midiToFreqHz(62),
    scaleMidi: [55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79],
  },
  // E minor pentatonic: E, G, A, B, D
  bgm004: {
    trackId: 'bgm004',
    tonicHz: midiToFreqHz(52),
    fifthHz: midiToFreqHz(59),
    scaleMidi: [52, 55, 57, 59, 62, 64, 67, 69, 71, 74, 76],
  },
  // A minor pentatonic: A, C, D, E, G
  bgm007: {
    trackId: 'bgm007',
    tonicHz: midiToFreqHz(57),
    fifthHz: midiToFreqHz(64),
    scaleMidi: [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81],
  },
  // C major pentatonic: C, D, E, G, A
  bgm012: {
    trackId: 'bgm012',
    tonicHz: midiToFreqHz(48),
    fifthHz: midiToFreqHz(55),
    scaleMidi: [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76],
  },
  // D minor pentatonic (Zhi mode): D, F, G, A, C
  kn03_doan_hon_cam: {
    trackId: 'kn03_doan_hon_cam',
    tonicHz: midiToFreqHz(50),
    fifthHz: midiToFreqHz(57),
    scaleMidi: [50, 53, 55, 57, 60, 62, 65, 67, 69, 72, 74],
  },
  // E minor pentatonic: E, G, A, B, D
  kn06_bich_hai_trieu_sinh: {
    trackId: 'kn06_bich_hai_trieu_sinh',
    tonicHz: midiToFreqHz(52),
    fifthHz: midiToFreqHz(59),
    scaleMidi: [52, 55, 57, 59, 62, 64, 67, 69, 71, 74, 76],
  },
}

const TRACK_MELODY_MIDI: Readonly<Record<string, readonly number[]>> = {
  bgm001: [
    50, 54, 57, 62, 66, 64, 59, 62,
    50, 62, 57, 64, 62, 69,
    54, 66, 59, 62, 57, 62, 66,
    57, 69, 66, 64, 59, 62,
    50, 62, 66, 69, 57, 64, 62, 59, 66,
    59, 71, 69, 64, 57, 62, 66, 69, 64,
    54, 66, 62, 57, 64, 69, 66, 62, 59,
    50, 74, 69, 66, 64, 69, 62, 64,
    50, 62, 66, 64, 59, 74, 69,
    50, 62,
  ],
  bgm002: [
    55, 59, 62, 67, 64, 57, 62, 69,
    55, 67, 62, 64, 59, 67,
    59, 71, 55, 69, 57, 64, 74,
    55, 62, 62, 67, 57, 64, 71, 69, 64,
    55, 67, 64, 59, 74, 62, 55, 64, 69,
    57, 69, 64, 67, 55, 59, 67, 74,
    59, 71, 69, 57, 62, 67, 71, 64, 59,
    55, 67, 69, 64, 74, 67, 59, 55,
    62, 74, 71, 69, 57, 67, 74, 62, 64, 55, 59, 67,
    55, 67,
  ],
  bgm004: [
    59, 57, 64, 67, 52, 59, 71, 57,
    59, 71, 52, 64, 57, 67,
    52, 64, 59, 67, 55, 52, 62, 69,
    59, 71, 67, 57, 64, 59, 52, 67,
    55, 67, 71, 64, 59, 52, 55, 67, 74,
    59, 64, 67, 52, 62, 71, 69, 64, 57,
    52, 76, 64, 59, 67, 55, 52, 62, 71,
    55, 67, 59, 71, 69, 64, 57, 52, 59, 67,
    52, 64, 71, 62, 67, 64, 57, 59, 67,
    52, 64,
  ],
  bgm007: [
    76, 72, 60, 69, 64, 57, 72, 76,
    64, 76, 60, 69, 57, 76,
    60, 72, 64, 76, 69, 57, 60, 72,
    64, 76, 69, 60, 72, 76, 64, 57,
    57, 69, 72, 64, 79, 69, 60, 74,
    57, 81, 64, 69, 60, 57, 72, 76,
    62, 74, 69, 57, 60, 76, 72, 64,
    60, 69, 76, 72, 64, 57, 69, 60, 72,
    64, 76, 69, 60, 72, 64,
    57, 69,
  ],
  bgm012: [
    48, 52, 55, 72, 69, 67, 55, 64, 72,
    48, 60, 57, 67, 52, 64, 72,
    48, 67, 60, 64, 55, 76, 69, 62,
    48, 72, 67, 55, 69, 62, 74, 52, 64,
    55, 67, 60, 74, 67, 55, 48, 69, 60, 76,
    55, 64, 67, 52, 60, 74, 67, 55, 69,
    48, 67, 60, 64, 76, 69, 55, 50, 60, 74,
    48, 60, 67, 62, 74, 67, 55, 69, 52, 60,
    55, 72, 64, 67, 62, 52, 64, 74, 55, 69,
    60, 72, 67, 55,
    48, 60,
  ],
  kn03_doan_hon_cam: [
    50, 55, 57, 69, 65, 53, 57, 67,
    50, 62, 72, 60, 55, 62, 65, 69, 57, 50, 62, 67,
    53, 72, 57, 62, 50,
  ],
  kn06_bich_hai_trieu_sinh: [
    52, 55, 59, 64, 67, 74, 71, 64,
    55, 67, 52, 59, 67, 74, 69, 64, 59, 52,
    59, 71, 76, 69, 64, 52, 59, 64, 74, 71,
    55, 76, 64, 52,
  ],
}

export const CAM_DAI_BEAT_CHART_SPECS: readonly CamDaiBeatChartSpec[] = [
  // bgm001: Binh Sa Lac Nhan (flowing pentatonic cascades, ribbon holds, Song Am chords)
  {
    trackId: 'bgm001', bpm: 100, difficulty: 1, leadInMs: 1_260, tailPadMs: 1_300,
    sequence: [
      [0, 0], [0.25, 1], [0.5, 3], [0.75, 4], [1.5, 5], [2.0, 4], [2.5, 2, 0.9], [3.5, 3],
      [4.0, 0], [4.0, 3], [4.5, 1], [5.0, 4, 1.0], [5.5, 2], [6.0, 5], [6.5, 1], [6.5, 4],
      [7.0, 2], [7.5, 3, 0.9], [8.0, 0], [8.5, 1], [9.0, 4], [9.5, 2], [9.5, 5], [10.0, 4],
      [10.5, 3, 1.0], [11.5, 1], [12.0, 2], [12.5, 0], [12.5, 3], [13.5, 4], [14.0, 5], [14.5, 1, 1.1],
      [15.5, 3], [16.0, 2], [16.5, 0], [17.0, 4], [17.5, 2], [17.5, 5], [18.5, 3], [19.0, 1],
      [19.5, 0, 1.0], [20.5, 2], [21.0, 4], [21.5, 5], [22.0, 3], [22.5, 1], [22.5, 4], [23.5, 2],
      [24.0, 0], [24.5, 3, 1.1], [25.5, 5], [26.0, 4], [26.5, 2], [27.0, 1], [27.5, 0], [27.5, 5],
      [28.5, 3], [29.0, 2, 0.9], [30.0, 4], [30.5, 5], [31.0, 1], [31.5, 3], [32.0, 0], [32.0, 3],
      [33.0, 4], [33.5, 2], [34.0, 1, 1.0], [35.0, 5], [35.5, 3], [36.5, 0, 1.2], [36.5, 5, 1.2],
    ],
  },
  // bgm002: Tieu Ngao Thanh Phong (brisk heroic left-right interplay and bright octave chords)
  {
    trackId: 'bgm002', bpm: 112, difficulty: 2, leadInMs: 1_280, tailPadMs: 1_300,
    sequence: [
      [0, 0], [0.25, 2], [0.5, 3], [0.75, 5], [1.5, 4], [2.0, 1], [2.5, 2, 0.9], [3.5, 4],
      [4.0, 0], [4.0, 5], [4.5, 2], [5.0, 3, 1.0], [5.5, 1], [6.0, 4], [6.5, 2], [6.5, 5],
      [7.0, 0], [7.5, 4, 1.0], [8.0, 1], [8.5, 3], [9.0, 5], [9.5, 0], [9.5, 3], [10.0, 2],
      [10.5, 4], [11.0, 1, 1.1], [12.0, 3], [12.5, 5], [13.0, 4], [13.5, 2], [14.0, 0], [14.0, 4],
      [15.0, 3], [15.5, 1], [16.0, 5, 1.2], [17.0, 2], [17.5, 0], [18.0, 3], [18.5, 4], [19.0, 1],
      [19.0, 5], [20.0, 2], [20.5, 3, 1.0], [21.5, 0], [22.0, 1], [22.5, 4], [23.0, 5], [23.5, 2],
      [23.5, 4], [24.5, 3], [25.0, 0, 1.2], [26.0, 2], [26.5, 4], [27.0, 5], [27.5, 3], [28.0, 1],
      [28.5, 0], [28.5, 3], [29.5, 4], [30.0, 2, 1.1], [31.0, 5], [31.5, 3], [32.0, 1], [32.5, 0],
      [33.0, 2], [33.0, 5], [34.0, 4], [34.5, 3], [35.0, 1, 1.2], [36.5, 4], [37.0, 5], [37.5, 2],
      [38.0, 3], [38.5, 0], [39.0, 1], [39.5, 4], [40.5, 0, 1.3], [40.5, 5, 1.3],
    ],
  },
  // bgm004: Bich Thuy Tung Dao (undulating water-and-pine arpeggios with sustained ribbons)
  {
    trackId: 'bgm004', bpm: 116, difficulty: 2, leadInMs: 1_300, tailPadMs: 1_300,
    sequence: [
      [0, 2], [0.25, 1], [0.5, 3], [0.75, 4], [1.5, 0], [2.0, 2], [2.5, 5, 1.0], [3.5, 1],
      [4.0, 2], [4.0, 4], [4.5, 0], [5.0, 3, 1.1], [5.5, 1], [6.0, 5], [6.5, 0], [6.5, 3],
      [7.0, 2], [7.5, 4, 1.0], [8.5, 1], [9.0, 0], [9.5, 3], [10.0, 5], [10.5, 2], [10.5, 5],
      [11.5, 4], [12.0, 1, 1.2], [13.0, 3], [13.5, 2], [14.0, 0], [14.5, 4], [15.0, 1], [15.0, 4],
      [16.0, 5], [16.5, 3, 1.1], [17.5, 2], [18.0, 0], [18.5, 1], [19.0, 4], [19.5, 5], [20.0, 2],
      [20.0, 3], [21.0, 4], [21.5, 0, 1.2], [22.5, 3], [23.0, 5], [23.5, 4], [24.0, 2], [24.5, 1],
      [25.0, 0], [25.0, 5], [26.0, 3], [26.5, 2, 1.1], [27.5, 4], [28.0, 1], [28.5, 0], [29.0, 3],
      [29.5, 5], [30.0, 1], [30.0, 4], [31.0, 2], [31.5, 5, 1.2], [33.0, 4], [33.5, 3], [34.0, 1],
      [34.5, 0], [35.0, 2], [35.5, 4], [36.0, 0], [36.0, 3], [37.0, 5], [37.5, 2, 1.2], [39.0, 4],
      [39.5, 3], [40.0, 1], [40.5, 2], [41.0, 4], [42.0, 1, 1.3], [42.0, 4, 1.3],
    ],
  },
  // bgm007: Da Vu Doc Chuoc (lyrical night-rain motifs, expressive holds, poignant chords)
  {
    trackId: 'bgm007', bpm: 104, difficulty: 3, leadInMs: 1_350, tailPadMs: 1_300,
    sequence: [
      [0, 5], [0.25, 4], [0.5, 1], [0.5, 3], [1.25, 2], [1.75, 0, 0.9], [2.75, 4], [3.25, 5],
      [3.75, 2], [3.75, 4], [4.5, 1], [5.0, 3, 1.1], [5.75, 0], [6.25, 5], [6.75, 1], [6.75, 4],
      [7.5, 2], [8.0, 5, 1.0], [8.75, 3], [9.25, 0], [9.75, 1], [10.25, 4], [10.75, 2], [10.75, 5],
      [11.75, 3], [12.25, 1, 1.2], [13.25, 4], [13.75, 5], [14.25, 2], [14.75, 0], [15.25, 0], [15.25, 3],
      [16.25, 4], [16.75, 2, 1.0], [17.75, 5], [18.25, 3], [18.75, 1], [19.25, 4], [19.75, 0], [19.75, 5],
      [20.75, 2], [21.25, 3, 1.1], [22.25, 1], [22.75, 0], [23.25, 4], [23.75, 5], [24.25, 2], [24.25, 4],
      [25.25, 3], [25.75, 0, 1.1], [26.75, 1], [27.25, 5], [27.75, 4], [28.25, 2], [28.75, 1], [28.75, 3],
      [29.75, 5], [30.25, 4, 1.1], [31.5, 2], [32.0, 0], [32.5, 3], [33.0, 1], [33.5, 4], [34.0, 2],
      [34.0, 5], [35.0, 3], [35.5, 1, 1.2], [37.0, 4], [37.5, 2], [38.5, 0, 1.3], [38.5, 3, 1.3],
    ],
  },
  // bgm012: Giang Ho Tan Anh (agile virtuosic cross-hand runs and dramatic Song Am finales)
  {
    trackId: 'bgm012', bpm: 124, difficulty: 3, leadInMs: 1_380, tailPadMs: 1_300,
    sequence: [
      [0, 0], [0.25, 1], [0.5, 2], [0.5, 5], [1.25, 4], [1.75, 3], [2.25, 1, 1.0], [3.25, 4],
      [3.75, 5], [4.25, 0], [4.25, 3], [4.75, 2], [5.25, 4, 1.1], [6.0, 1], [6.5, 3], [7.0, 5],
      [7.5, 0], [7.5, 4], [8.25, 2], [8.75, 3, 1.0], [9.5, 1], [10.0, 5], [10.5, 4], [11.0, 2],
      [11.5, 0], [11.5, 5], [12.5, 3], [13.0, 1, 1.2], [14.0, 4], [14.5, 2], [15.0, 5], [15.5, 0],
      [16.0, 3], [16.5, 1], [16.5, 4], [17.5, 2], [18.0, 5, 1.2], [19.25, 3], [19.75, 1], [20.25, 0],
      [20.75, 4], [21.25, 2], [21.75, 5], [22.25, 1], [22.25, 3], [23.25, 4], [23.75, 0, 1.2], [25.0, 2],
      [25.5, 5], [26.0, 3], [26.5, 1], [27.0, 4], [27.5, 0], [27.5, 4], [28.5, 2], [29.0, 3, 1.2],
      [30.25, 5], [30.75, 4], [31.25, 1], [31.75, 0], [32.25, 2], [32.75, 5], [33.25, 0], [33.25, 3],
      [34.25, 4], [34.75, 2, 1.1], [36.0, 5], [36.5, 3], [37.0, 1], [37.5, 4], [38.0, 0], [38.5, 2],
      [39.0, 1], [39.0, 5], [40.0, 3], [40.5, 4, 1.2], [42.0, 2], [42.5, 0], [43.0, 3], [43.5, 5],
      [44.0, 1], [44.5, 4], [45.0, 2], [45.0, 5], [46.0, 3], [46.5, 1], [47.5, 0, 1.4], [47.5, 5, 1.4],
    ],
  },
]

export function getCamDaiTrackScale(trackId: string): CamDaiTrackScaleDef {
  return TRACK_SCALES[trackId] ?? TRACK_SCALES.bgm001!
}

function resolveScaleHarmonyMidi(scaleMidi: readonly number[], baseMidi: number, lane: number): number {
  const idx = scaleMidi.indexOf(baseMidi)
  if (idx < 0) return scaleMidi[Math.min(scaleMidi.length - 1, Math.max(0, lane + 2))]!
  const offset = lane >= 3 ? 5 : 3
  if (idx + offset < scaleMidi.length) return scaleMidi[idx + offset]!
  if (idx - 2 >= 0) return scaleMidi[idx - 2]!
  return baseMidi
}

export function assignCamDaiChartNotePitches(
  trackId: string,
  notes: readonly CamDaiRawNoteInput[],
): readonly CamDaiPitchedNoteDef[] {
  const scale = getCamDaiTrackScale(trackId)
  const melody = TRACK_MELODY_MIDI[trackId] ?? TRACK_MELODY_MIDI.bgm001!
  if (notes.length === melody.length) {
    return notes.map((note, idx) => {
      const midiNote = melody[idx]!
      return { ...note, midiNote, pitchHz: midiToFreqHz(midiNote) }
    })
  }
  const out: CamDaiPitchedNoteDef[] = []
  let prevHitTimeMs = -1
  let prevMidi = -1
  for (let i = 0; i < notes.length; i += 1) {
    const note = notes[i]!
    const mappedIdx =
      notes.length <= 1
        ? 0
        : Math.min(melody.length - 1, Math.round((i / (notes.length - 1)) * (melody.length - 1)))
    let midiNote = melody[mappedIdx]!
    if (note.hitTimeMs === prevHitTimeMs && midiNote === prevMidi) {
      midiNote = resolveScaleHarmonyMidi(scale.scaleMidi, midiNote, note.lane)
    }
    prevHitTimeMs = note.hitTimeMs
    prevMidi = midiNote
    out.push({ ...note, midiNote, pitchHz: midiToFreqHz(midiNote) })
  }
  return out
}
