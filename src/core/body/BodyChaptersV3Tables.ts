// Canonical 5-Chapter Sequential Body Progression & Cost Tables (v3.6):
// Ch.1 Ren Than (24 steps = 6 stages x 4 tiers, stage-first),
// Ch.2 Ky Kinh Bat Mach (32 steps = 4 rounds x 8 meridians + 4 Dai Chu Thien resonances, zero Pianxiang),
// Ch.3 Cuu Chuyen Chan Khi (36 steps = 4 tiers x 9 turns),
// Ch.4 Ngu Khi Quy Tang (45 steps = 9 rounds x 5 organs Tam->Can->Ty->Phe->Than + 4 resonances at 1/3/6/9),
// Ch.5 Hon Nguyen Cuu Trung (54 steps = 9 concentric word rings of 2..10 words).

export const TOI_COT_STAGE_IDS = [
  'luyen_bi',
  'luyen_nhuc',
  'luyen_cot',
  'luyen_huyet',
  'luyen_tang',
  'luyen_mach',
] as const
export type ToiCotStageId = (typeof TOI_COT_STAGE_IDS)[number]

export const MERIDIAN_IDS = [
  'nham',
  'doi',
  'am_kieu',
  'am_duy',
  'duong_duy',
  'duong_kieu',
  'xung',
  'doc',
] as const
export type MeridianId = (typeof MERIDIAN_IDS)[number]

// Canonical Ch.4 cycle order: Tam -> Can -> Ty -> Phe -> Than.
export const ORGAN_IDS = ['tam', 'can', 'ty', 'phe', 'than'] as const
export type OrganId = (typeof ORGAN_IDS)[number]

export interface BodyStatDelta {
  readonly flatStats?: Readonly<Record<string, number>>
  readonly pctStats?: Readonly<Record<string, number>>
}

export interface ToiCotStepSpec extends BodyStatDelta {
  readonly step: number
  readonly realmRank: 1 | 2 | 3 | 4
  readonly stageId: ToiCotStageId
  readonly stageIndex: number
  readonly cost: number
}

// Ch.1 Ren Than: stage-first order (Luyen Bi 1..4 -> Nhuc 1..4 -> Cot 1..4 -> Huyet 1..4 -> Tang 1..4 -> Mach 1..4).
// Smooth monotonic costs across 24 steps: 60 -> 480 Tam Dac (total = 6,400 Tam Dac).
const TOI_COT_COSTS_BY_STAGE: Readonly<Record<ToiCotStageId, readonly [number, number, number, number]>> = {
  luyen_bi: [60, 80, 100, 120],
  luyen_nhuc: [130, 150, 170, 190],
  luyen_cot: [200, 220, 240, 260],
  luyen_huyet: [270, 290, 310, 330],
  luyen_tang: [340, 360, 380, 400],
  luyen_mach: [420, 440, 460, 480],
}

const TOI_COT_STAGE_DELTAS: Readonly<Record<ToiCotStageId, readonly [BodyStatDelta, BodyStatDelta, BodyStatDelta, BodyStatDelta]>> = {
  luyen_bi: [
    { flatStats: { genGu: 1, maxHp: 60, blockRating: 2 } },
    { flatStats: { genGu: 1, maxHp: 75, blockRating: 2 } },
    { flatStats: { genGu: 1, maxHp: 90, blockRating: 3 } },
    { flatStats: { genGu: 2, maxHp: 115, blockRating: 3 } },
  ],
  luyen_nhuc: [
    { flatStats: { tiLi: 2, maxHp: 120, shenFa: 1 } },
    { flatStats: { tiLi: 2, maxHp: 140, shenFa: 1 } },
    { flatStats: { tiLi: 3, maxHp: 165, shenFa: 1 } },
    { flatStats: { tiLi: 4, maxHp: 195, shenFa: 2 } },
  ],
  luyen_cot: [
    { flatStats: { genGu: 4, tiLi: 2, maxHp: 160, blockRating: 4 } },
    { flatStats: { genGu: 4, tiLi: 2, maxHp: 185, blockRating: 4 } },
    { flatStats: { genGu: 5, tiLi: 2, maxHp: 215, blockRating: 5 } },
    { flatStats: { genGu: 7, tiLi: 3, maxHp: 260, blockRating: 5 } },
  ],
  luyen_huyet: [
    { flatStats: { maxHp: 230, shenFa: 1 }, pctStats: { regenHpTurnPct: 0.004 } },
    { flatStats: { maxHp: 260, shenFa: 1 }, pctStats: { regenHpTurnPct: 0.005 } },
    { flatStats: { maxHp: 300, shenFa: 2 }, pctStats: { regenHpTurnPct: 0.006 } },
    { flatStats: { maxHp: 350, shenFa: 2 }, pctStats: { regenHpTurnPct: 0.007 } },
  ],
  luyen_tang: [
    { flatStats: { maxHp: 200, maxMp: 30, neiLi: 1, jingJue: 1 } },
    { flatStats: { maxHp: 210, maxMp: 35, neiLi: 1, jingJue: 1 } },
    { flatStats: { maxHp: 225, maxMp: 35, neiLi: 2, jingJue: 2 } },
    { flatStats: { maxHp: 245, maxMp: 40, neiLi: 2, jingJue: 2 } },
  ],
  luyen_mach: [
    { flatStats: { maxMp: 30, neiLi: 1, zhiJue: 1 } },
    { flatStats: { maxMp: 35, neiLi: 1, zhiJue: 1 } },
    { flatStats: { maxMp: 35, neiLi: 1, zhiJue: 2 } },
    { flatStats: { maxMp: 40, neiLi: 2, zhiJue: 2 } },
  ],
}

export const TOI_COT_STEPS_24: readonly ToiCotStepSpec[] = TOI_COT_STAGE_IDS.flatMap((stageId, stageIndex) =>
  ([1, 2, 3, 4] as const).map((tierRank): ToiCotStepSpec => {
    const step = stageIndex * 4 + tierRank
    const delta = TOI_COT_STAGE_DELTAS[stageId][tierRank - 1]!
    return {
      step,
      realmRank: tierRank,
      stageId,
      stageIndex,
      cost: TOI_COT_COSTS_BY_STAGE[stageId][tierRank - 1]!,
      flatStats: delta.flatStats,
      pctStats: delta.pctStats,
    }
  }),
)

export const MAX_TOI_COT_LEVEL = TOI_COT_STEPS_24.length
export const MAX_MERIDIAN_RANK = 4
export const MAX_MERIDIAN_STEPS = MERIDIAN_IDS.length * MAX_MERIDIAN_RANK
export const MAX_CUU_CHUYEN_STEPS = 36
export const MAX_ORGAN_RANK = 9
export const MAX_NGU_TANG_STEPS = ORGAN_IDS.length * MAX_ORGAN_RANK

// Progressive rank reward scales (Ranks 1..4): 1.0x -> 1.25x -> 1.6x -> 2.1x.
export const BODY_RANK_REWARD_SCALES: readonly number[] = [0, 1.0, 1.25, 1.6, 2.1]

// Ch.2 Ky Kinh Bat Mach: 4 sequential rounds x 8 meridians = 32 steps (total = 19,200 Tam Dac).
export const MERIDIAN_RANK_COSTS: readonly number[] = [0, 260, 420, 680, 1040]

const MERIDIAN_RANK_BONUSES: Readonly<Record<MeridianId, BodyStatDelta>> = {
  nham: { flatStats: { neiLi: 3, maxMp: 35 } },
  doi: { flatStats: { genGu: 2, maxHp: 110 } },
  am_kieu: { flatStats: { shenFa: 3 }, pctStats: { dodgeRate: 0.008 } },
  am_duy: { flatStats: { jingJue: 3 }, pctStats: { damageTakenReductionPct: 0.006 } },
  duong_duy: { flatStats: { zhiJue: 3 }, pctStats: { critRate: 0.008 } },
  duong_kieu: { flatStats: { shenFa: 2 }, pctStats: { accuracy: 0.01 } },
  xung: { flatStats: { tiLi: 3 }, pctStats: { externalDamageBonusPct: 0.01 } },
  doc: { flatStats: { neiLi: 2 }, pctStats: { internalDamageBonusPct: 0.01 } },
}

export interface MeridianResonanceMilestone extends BodyStatDelta {
  readonly tier: 1 | 2 | 3 | 4
  readonly id: 'so_thong_bat_mach' | 'tieu_chu_thien_thong' | 'dai_chu_thien_chuyen' | 'chu_thien_vien_man'
  readonly requiredMinRank: 1 | 2 | 3 | 4
  readonly requiredSteps: 8 | 16 | 24 | 32
}

// Ch.2 Dai Chu Thien 4 resonances (replaces Dieu Khi / Ngu Tinh in Body).
export const MERIDIAN_RESONANCE_MILESTONES: readonly MeridianResonanceMilestone[] = [
  {
    tier: 1,
    id: 'so_thong_bat_mach',
    requiredMinRank: 1,
    requiredSteps: 8,
    flatStats: { maxHp: 180, maxMp: 45 },
    pctStats: { regenHpTurnPct: 0.005, regenMpTurnPct: 0.005 },
  },
  {
    tier: 2,
    id: 'tieu_chu_thien_thong',
    requiredMinRank: 2,
    requiredSteps: 16,
    flatStats: { maxHp: 380, maxMp: 95 },
    pctStats: { regenHpTurnPct: 0.008, regenMpTurnPct: 0.008 },
  },
  {
    tier: 3,
    id: 'dai_chu_thien_chuyen',
    requiredMinRank: 3,
    requiredSteps: 24,
    flatStats: { maxHp: 680, maxMp: 165 },
    pctStats: { regenHpTurnPct: 0.012, regenMpTurnPct: 0.012 },
  },
  {
    tier: 4,
    id: 'chu_thien_vien_man',
    requiredMinRank: 4,
    requiredSteps: 32,
    flatStats: { maxHp: 1100, maxMp: 260 },
    pctStats: { regenHpTurnPct: 0.018, regenMpTurnPct: 0.018 },
  },
]

// Ch.3 Cuu Chuyen: 36 steps across 4 nine-step tiers (total = 45,900 Tam Dac).
export const CUU_CHUYEN_STEP_COSTS_36: readonly number[] = [
  700, 710, 720, 730, 740, 750, 760, 770, 780,
  960, 980, 1000, 1020, 1040, 1060, 1080, 1100, 1120,
  1340, 1365, 1390, 1415, 1440, 1465, 1490, 1515, 1540,
  1760, 1790, 1820, 1850, 1880, 1910, 1940, 1970, 2000,
]

const CUU_CHUYEN_PER_STEP = {
  maxMp: 14,
  mpCostReductionRate: 0.005,
  battleStaminaRegenBonus: 0.15,
} as const

// Ch.4 Ngu Khi Quy Tang: 9 sequential rounds x 5 organs = 45 steps (total = 74,250 Tam Dac).
export const ORGAN_RANK_COST_BY_RANK: readonly number[] = [
  0, 900, 1050, 1200, 1380, 1580, 1800, 2040, 2300, 2600,
]

const ORGAN_RANK_REWARD_SCALES: readonly number[] = [
  0, 0.55, 0.65, 0.78, 0.92, 1.08, 1.25, 1.45, 1.68, 1.95,
]

const ORGAN_RANK_BONUSES: Readonly<Record<OrganId, BodyStatDelta>> = {
  tam: { flatStats: { maxHp: 110, neiLi: 1 }, pctStats: { healingEffectiveness: 0.01 } },
  can: { flatStats: { tiLi: 1, shenFa: 1 }, pctStats: { critRate: 0.005 } },
  ty: { flatStats: { genGu: 1, maxHp: 90 }, pctStats: { regenHpTurnPct: 0.002 } },
  phe: { flatStats: { maxMp: 30, jingJue: 1 }, pctStats: { damageTakenReductionPct: 0.004 } },
  than: { flatStats: { maxMp: 28, neiLi: 1, zhiJue: 1 } },
}

export interface OrganResonanceMilestone extends BodyStatDelta {
  readonly tier: 1 | 2 | 3 | 4
  readonly id: 'so_chuyen' | 'trung_chuyen' | 'ngu_khi_trieu_nguyen' | 'ngu_khi_quy_nguyen'
  readonly requiredMinRank: 1 | 3 | 6 | 9
  readonly requiredSteps: 5 | 15 | 30 | 45
}

// Ch.4 resonances trigger at full rounds 1 / 3 / 6 / 9 (5 / 15 / 30 / 45 steps).
export const ORGAN_RESONANCE_MILESTONES: readonly OrganResonanceMilestone[] = [
  {
    tier: 1,
    id: 'so_chuyen',
    requiredMinRank: 1,
    requiredSteps: 5,
    flatStats: { maxHp: 220, maxMp: 45 },
  },
  {
    tier: 2,
    id: 'trung_chuyen',
    requiredMinRank: 3,
    requiredSteps: 15,
    flatStats: { maxHp: 480, maxMp: 95 },
    pctStats: { allDamageBonusPct: 0.02 },
  },
  {
    tier: 3,
    id: 'ngu_khi_trieu_nguyen',
    requiredMinRank: 6,
    requiredSteps: 30,
    flatStats: { maxHp: 850, maxMp: 160 },
    pctStats: { allDamageBonusPct: 0.03, damageTakenReductionPct: 0.02 },
  },
  {
    tier: 4,
    id: 'ngu_khi_quy_nguyen',
    requiredMinRank: 9,
    requiredSteps: 45,
    flatStats: { maxHp: 1400, maxMp: 280 },
    pctStats: { allDamageBonusPct: 0.05, damageTakenReductionPct: 0.03 },
  },
]

// Ch.5 Hon Nguyen Cuu Trung: 9 concentric word rings (2,3,4,5,6,7,8,9,10 = 54 steps).
export interface HonNguyenRingSpec {
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  readonly id: string
  readonly count: number
  readonly startStep: number
  readonly endStep: number
  readonly costPerStep: number
  readonly wordIds: readonly string[]
}

const HON_NGUYEN_RING_DEFS: readonly {
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  readonly id: string
  readonly costPerStep: number
  readonly wordIds: readonly string[]
}[] = [
  { tier: 1, id: 'luong_nghi', costPerStep: 850, wordIds: ['am', 'duong'] },
  { tier: 2, id: 'tam_tai', costPerStep: 950, wordIds: ['thien', 'dia', 'nhan'] },
  { tier: 3, id: 'tu_tuong', costPerStep: 1050, wordIds: ['long', 'ho', 'tuoc', 'vu'] },
  { tier: 4, id: 'ngu_hanh', costPerStep: 1150, wordIds: ['kim', 'moc', 'thuy', 'hoa', 'tho'] },
  { tier: 5, id: 'luc_khi', costPerStep: 1280, wordIds: ['phong', 'han', 'thu', 'thap', 'tao', 'nhiet'] },
  { tier: 6, id: 'that_tinh', costPerStep: 1420, wordIds: ['xu', 'tuyen', 'co', 'quyen', 'hoanh', 'khai', 'quang'] },
  { tier: 7, id: 'bat_quai', costPerStep: 1580, wordIds: ['can', 'kham', 'can_tri', 'chan', 'ton', 'ly', 'khon', 'doai'] },
  { tier: 8, id: 'cuu_tinh', costPerStep: 1760, wordIds: ['bong', 'nhue', 'xung', 'phu', 'cam', 'tam', 'tru', 'nham_tinh', 'anh'] },
  { tier: 9, id: 'thap_can', costPerStep: 1960, wordIds: ['giap', 'at', 'binh', 'dinh', 'mau', 'ky', 'canh', 'tan', 'nham_can', 'quy'] },
]

export const HON_NGUYEN_RING_SPECS: readonly HonNguyenRingSpec[] = (() => {
  let cursor = 0
  return HON_NGUYEN_RING_DEFS.map((def): HonNguyenRingSpec => {
    const startStep = cursor + 1
    cursor += def.wordIds.length
    return {
      tier: def.tier,
      id: def.id,
      count: def.wordIds.length,
      startStep,
      endStep: cursor,
      costPerStep: def.costPerStep,
      wordIds: def.wordIds,
    }
  })
})()

export const HON_NGUYEN_STEP_COSTS_54: readonly number[] = HON_NGUYEN_RING_SPECS.flatMap((ring) =>
  Array.from({ length: ring.count }, () => ring.costPerStep),
)

export const MAX_HON_NGUYEN_STEPS = HON_NGUYEN_STEP_COSTS_54.length

export interface HonNguyenStepMeta {
  readonly step: number
  readonly tier: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  readonly ringId: string
  readonly ringSize: number
  readonly stepInRing: number
  readonly wordIndex: number
  readonly wordId: string
  readonly completesRing: boolean
}

export function resolveHonNguyenStepMeta(step: number): HonNguyenStepMeta {
  const clamped = Math.max(1, Math.min(MAX_HON_NGUYEN_STEPS, Math.trunc(step)))
  for (const ring of HON_NGUYEN_RING_SPECS) {
    if (clamped >= ring.startStep && clamped <= ring.endStep) {
      const wordIndex = clamped - ring.startStep
      return {
        step: clamped,
        tier: ring.tier,
        ringId: ring.id,
        ringSize: ring.count,
        stepInRing: wordIndex + 1,
        wordIndex,
        wordId: ring.wordIds[wordIndex] ?? ring.wordIds[0]!,
        completesRing: clamped === ring.endStep,
      }
    }
  }
  const last = HON_NGUYEN_RING_SPECS[HON_NGUYEN_RING_SPECS.length - 1]!
  return {
    step: MAX_HON_NGUYEN_STEPS,
    tier: last.tier,
    ringId: last.id,
    ringSize: last.count,
    stepInRing: last.count,
    wordIndex: last.count - 1,
    wordId: last.wordIds[last.count - 1]!,
    completesRing: true,
  }
}

export function countCompletedHonNguyenRings(stepCount: number): number {
  const clamped = Math.max(0, Math.min(MAX_HON_NGUYEN_STEPS, Math.trunc(stepCount)))
  let completed = 0
  for (const ring of HON_NGUYEN_RING_SPECS) {
    if (clamped >= ring.endStep) completed += 1
  }
  return completed
}

function resolveBodyRankScale(rank: number): number {
  const clamped = Math.max(1, Math.min(4, Math.trunc(rank)))
  return BODY_RANK_REWARD_SCALES[clamped] ?? 1
}

function scaleBodyStatDelta(delta: BodyStatDelta, scale: number): BodyStatDelta {
  if (scale <= 0) return {}
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  if (delta.flatStats) {
    for (const [key, raw] of Object.entries(delta.flatStats)) {
      const val = key === 'battleStaminaRegenBonus'
        ? Number((raw * scale).toFixed(2))
        : Math.round(raw * scale)
      if (val !== 0) flatStats[key] = val
    }
  }
  if (delta.pctStats) {
    for (const [key, raw] of Object.entries(delta.pctStats)) {
      const val = Number((raw * scale).toFixed(4))
      if (val !== 0) pctStats[key] = val
    }
  }
  return {
    ...(Object.keys(flatStats).length > 0 ? { flatStats } : {}),
    ...(Object.keys(pctStats).length > 0 ? { pctStats } : {}),
  }
}

export function mergeBodyStatDeltas(deltas: readonly BodyStatDelta[]): BodyStatDelta {
  const flatStats: Record<string, number> = {}
  const pctStats: Record<string, number> = {}
  for (const delta of deltas) {
    if (delta.flatStats) {
      for (const [k, v] of Object.entries(delta.flatStats)) {
        const next = (flatStats[k] ?? 0) + v
        flatStats[k] = k === 'battleStaminaRegenBonus' ? Number(next.toFixed(2)) : Math.round(next)
      }
    }
    if (delta.pctStats) {
      for (const [k, v] of Object.entries(delta.pctStats)) {
        pctStats[k] = Number(((pctStats[k] ?? 0) + v).toFixed(4))
      }
    }
  }
  return { flatStats, pctStats }
}

export function getMeridianRankDelta(meridianId: MeridianId, rank: number): BodyStatDelta {
  if (rank < 1 || rank > MAX_MERIDIAN_RANK) return {}
  return scaleBodyStatDelta(MERIDIAN_RANK_BONUSES[meridianId], resolveBodyRankScale(rank))
}

export function getCuuChuyenStepDelta(step: number): BodyStatDelta {
  if (step < 1 || step > MAX_CUU_CHUYEN_STEPS) return {}
  const tier = Math.min(4, Math.max(1, Math.floor((step - 1) / 9) + 1))
  const scale = resolveBodyRankScale(tier)
  return scaleBodyStatDelta(
    {
      flatStats: {
        maxMp: CUU_CHUYEN_PER_STEP.maxMp,
        battleStaminaRegenBonus: CUU_CHUYEN_PER_STEP.battleStaminaRegenBonus,
      },
      pctStats: {
        mpCostReductionRate: CUU_CHUYEN_PER_STEP.mpCostReductionRate,
      },
    },
    scale,
  )
}

export function getOrganRankDelta(organId: OrganId, rank: number): BodyStatDelta {
  if (rank < 1 || rank > MAX_ORGAN_RANK) return {}
  const scale = ORGAN_RANK_REWARD_SCALES[Math.trunc(rank)] ?? 1
  return scaleBodyStatDelta(ORGAN_RANK_BONUSES[organId], scale)
}

export function getHonNguyenStepDelta(step: number): BodyStatDelta {
  if (step < 1 || step > MAX_HON_NGUYEN_STEPS) return {}
  const meta = resolveHonNguyenStepMeta(step)
  const tier = meta.tier
  const flatStats: Record<string, number> = {
    maxHp: 45 + tier * 15,
    maxMp: 10 + tier * 4,
  }
  const pctStats: Record<string, number> = {
    neiDefenceAddRate: Number((0.003 + tier * 0.0004).toFixed(4)),
    damageTakenReductionPct: Number((0.0012 + tier * 0.0002).toFixed(4)),
  }
  if (meta.completesRing) {
    pctStats.allDamageBonusPct = Number((0.006 + tier * 0.001).toFixed(4))
  }
  return { flatStats, pctStats }
}
