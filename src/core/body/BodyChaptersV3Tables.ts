// Canonical 5-Chapter Body Progression & Cost Tables (v3.5 Linear Unlocks + Direct Ranks):
// Ch.1 Toi Cot (24 steps), Ch.2 Ky Kinh Bat Mach (8 meridians x 4 direct integer ranks),
// Ch.3 Cuu Chuyen (36 steps), Ch.4 Ngu Khi Quy Tang (5 organs x 4 ranks + 4 resonances), Ch.5 Bat Hoai Kim Cang (9 steps).

export const TOI_COT_STAGE_IDS = [
  'luyen_bi',
  'luyen_nhuc',
  'luyen_cot',
  'luyen_huyet',
  'luyen_tang',
  'luyen_mach',
] as const
type ToiCotStageId = (typeof TOI_COT_STAGE_IDS)[number]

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

export const ORGAN_IDS = ['can', 'tam', 'ty', 'phe', 'than'] as const
export type OrganId = (typeof ORGAN_IDS)[number]

export interface BodyStatDelta {
  readonly flatStats?: Readonly<Record<string, number>>
  readonly pctStats?: Readonly<Record<string, number>>
}

export interface ToiCotStepSpec extends BodyStatDelta {
  readonly step: number
  readonly realmRank: 1 | 2 | 3 | 4
  readonly stageId: ToiCotStageId
  readonly cost: number
}

// Ch.1 Toi Cot: 6 stages x 4 realm ranks = 24 steps.
// Realm cost totals: R1=720, R2=3,000, R3=11,400, R4=39,000 Tam Dac.
// Cumulative totals at step 24:
//   tiLi 20, genGu 25, shenFa 11, neiLi 11, zhiJue 6, jingJue 6,
//   maxHp 3800, maxMp 280, blockRating 28, regenHpTurnPct 0.022 (2.2%).
const TOI_COT_COSTS_BY_RANK: Readonly<Record<1 | 2 | 3 | 4, readonly [number, number, number, number, number, number]>> = {
  1: [90, 105, 115, 125, 135, 150],
  2: [360, 420, 480, 520, 580, 640],
  3: [1350, 1600, 1800, 2000, 2200, 2450],
  4: [4600, 5400, 6200, 6800, 7600, 8400],
}

const TOI_COT_STAGE_DELTAS: Readonly<Record<ToiCotStageId, readonly [BodyStatDelta, BodyStatDelta, BodyStatDelta, BodyStatDelta]>> = {
  luyen_bi: [
    { flatStats: { genGu: 1, maxHp: 70, blockRating: 2 } },
    { flatStats: { genGu: 2, maxHp: 140, blockRating: 3 } },
    { flatStats: { genGu: 3, maxHp: 260, blockRating: 4 } },
    { flatStats: { genGu: 4, maxHp: 430, blockRating: 5 } },
  ],
  luyen_nhuc: [
    { flatStats: { tiLi: 2, maxHp: 80, shenFa: 1 } },
    { flatStats: { tiLi: 3, maxHp: 160, shenFa: 1 } },
    { flatStats: { tiLi: 4, maxHp: 280, shenFa: 2 } },
    { flatStats: { tiLi: 5, maxHp: 480, shenFa: 2 } },
  ],
  luyen_cot: [
    { flatStats: { genGu: 2, tiLi: 1, blockRating: 2 } },
    { flatStats: { genGu: 3, tiLi: 1, blockRating: 3 } },
    { flatStats: { genGu: 4, tiLi: 2, blockRating: 4 } },
    { flatStats: { genGu: 6, tiLi: 2, blockRating: 5 } },
  ],
  luyen_huyet: [
    { flatStats: { maxHp: 80, shenFa: 1 }, pctStats: { regenHpTurnPct: 0.003 } },
    { flatStats: { maxHp: 160, shenFa: 1 }, pctStats: { regenHpTurnPct: 0.004 } },
    { flatStats: { maxHp: 280, shenFa: 1 }, pctStats: { regenHpTurnPct: 0.006 } },
    { flatStats: { maxHp: 480, shenFa: 2 }, pctStats: { regenHpTurnPct: 0.009 } },
  ],
  luyen_tang: [
    { flatStats: { maxHp: 70, maxMp: 20, neiLi: 1, jingJue: 1 } },
    { flatStats: { maxHp: 140, maxMp: 30, neiLi: 1, jingJue: 1 } },
    { flatStats: { maxHp: 260, maxMp: 40, neiLi: 2, jingJue: 2 } },
    { flatStats: { maxHp: 430, maxMp: 50, neiLi: 2, jingJue: 2 } },
  ],
  luyen_mach: [
    { flatStats: { maxMp: 20, neiLi: 1, zhiJue: 1 } },
    { flatStats: { maxMp: 30, neiLi: 1, zhiJue: 1 } },
    { flatStats: { maxMp: 40, neiLi: 1, zhiJue: 2 } },
    { flatStats: { maxMp: 50, neiLi: 2, zhiJue: 2 } },
  ],
}

export const TOI_COT_STEPS_24: readonly ToiCotStepSpec[] = ([1, 2, 3, 4] as const).flatMap((realmRank) =>
  TOI_COT_STAGE_IDS.map((stageId, stageIndex): ToiCotStepSpec => {
    const step = (realmRank - 1) * 6 + stageIndex + 1
    const delta = TOI_COT_STAGE_DELTAS[stageId][realmRank - 1]!
    return {
      step,
      realmRank,
      stageId,
      cost: TOI_COT_COSTS_BY_RANK[realmRank][stageIndex]!,
      flatStats: delta.flatStats,
      pctStats: delta.pctStats,
    }
  }),
)

export const MAX_TOI_COT_LEVEL = TOI_COT_STEPS_24.length
export const MAX_MERIDIAN_RANK = 4
export const MAX_CUU_CHUYEN_STEPS = 36
export const MAX_ORGAN_RANK = 4
export const MAX_KIM_CANG_LEVEL = 9

// Progressive rank reward scales (Ranks 1..4): 1.0x -> 1.25x -> 1.6x -> 2.1x.
export const BODY_RANK_REWARD_SCALES: readonly number[] = [0, 1.0, 1.25, 1.6, 2.1]
const KIM_CANG_TIER_SCALES = { low: 1.0, high: 1.4 } as const

// Ch.2 Ky Kinh Bat Mach: direct full-rank costs (R1=120, R2=500, R3=2000, R4=7000 per meridian).
export const MERIDIAN_RANK_COSTS: readonly number[] = [0, 120, 500, 2000, 7000]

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

// Ch.3 Cuu Chuyen: 36 steps across 4 nine-step tiers (1..9, 10..18, 19..27, 28..36).
export const CUU_CHUYEN_STEP_COSTS_36: readonly number[] = [
  50, 50, 50, 50, 50, 50, 50, 50, 50,
  250, 255, 260, 265, 267, 270, 273, 277, 283,
  900, 925, 950, 975, 1000, 1025, 1050, 1075, 1100,
  3000, 3100, 3200, 3300, 3333, 3400, 3500, 3567, 3600,
]

const CUU_CHUYEN_PER_STEP = {
  maxMp: 14,
  mpCostReductionRate: 0.005,
  battleStaminaRegenBonus: 0.15,
} as const

// Ch.4 Ngu Khi Quy Tang: 5 organs x 4 ranks, unlocked once Cuu Chuyen >= 9.
export const ORGAN_RANK_COST_BY_RANK: readonly number[] = [0, 60, 360, 1200, 4000]

const ORGAN_RANK_BONUSES: Readonly<Record<OrganId, BodyStatDelta>> = {
  can: { flatStats: { tiLi: 1, shenFa: 1 }, pctStats: { critRate: 0.008 } },
  tam: { flatStats: { maxHp: 180, neiLi: 1 }, pctStats: { healingEffectiveness: 0.015 } },
  ty: { flatStats: { genGu: 1, maxHp: 140 }, pctStats: { regenHpTurnPct: 0.003 } },
  phe: { flatStats: { maxMp: 45, jingJue: 2 }, pctStats: { damageTakenReductionPct: 0.006 } },
  than: { flatStats: { maxMp: 40, neiLi: 1, zhiJue: 2 } },
}

export interface OrganResonanceMilestone extends BodyStatDelta {
  readonly tier: 1 | 2 | 3 | 4
  readonly id: 'so_chuyen' | 'trung_chuyen' | 'ngu_khi_trieu_nguyen' | 'ngu_khi_quy_nguyen'
  readonly requiredMinRank: number
}

export const ORGAN_RESONANCE_MILESTONES: readonly OrganResonanceMilestone[] = [
  {
    tier: 1,
    id: 'so_chuyen',
    requiredMinRank: 1,
    flatStats: { maxHp: 150, maxMp: 30 },
  },
  {
    tier: 2,
    id: 'trung_chuyen',
    requiredMinRank: 2,
    flatStats: { maxHp: 350, maxMp: 60 },
    pctStats: { allDamageBonusPct: 0.02 },
  },
  {
    tier: 3,
    id: 'ngu_khi_trieu_nguyen',
    requiredMinRank: 3,
    flatStats: { maxHp: 650, maxMp: 120 },
    pctStats: { allDamageBonusPct: 0.03, damageTakenReductionPct: 0.02 },
  },
  {
    tier: 4,
    id: 'ngu_khi_quy_nguyen',
    requiredMinRank: 4,
    flatStats: { maxHp: 1200, maxMp: 240 },
    pctStats: { allDamageBonusPct: 0.05, damageTakenReductionPct: 0.03 },
  },
]

// Ch.5 Bat Hoai Kim Cang: 9 steps gated solely on Ngu Khi Quy Tang all rank >= 3.
export const KIM_CANG_STEP_COSTS_9: readonly number[] = [
  500, 600, 700, 800, 1600, 1800, 2000, 2200, 2400,
]

const KIM_CANG_PER_STEP = {
  maxHp: 120,
  neiDefenceAddRate: 0.025,
  damageTakenReductionPct: 0.008,
} as const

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
  return scaleBodyStatDelta(ORGAN_RANK_BONUSES[organId], resolveBodyRankScale(rank))
}

export function getKimCangStepDelta(step: number): BodyStatDelta {
  if (step < 1 || step > MAX_KIM_CANG_LEVEL) return {}
  const scale = step >= 5 ? KIM_CANG_TIER_SCALES.high : KIM_CANG_TIER_SCALES.low
  return scaleBodyStatDelta(
    {
      flatStats: { maxHp: KIM_CANG_PER_STEP.maxHp },
      pctStats: {
        neiDefenceAddRate: KIM_CANG_PER_STEP.neiDefenceAddRate,
        damageTakenReductionPct: KIM_CANG_PER_STEP.damageTakenReductionPct,
      },
    },
    scale,
  )
}
