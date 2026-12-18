// Declarative 3D combat mechanic contracts for stance visual modes, pre-contact foot seals,
// extended parry counters, MP-scaled multi-stage finger-sword barrages, Yin-Yang marks,
// 8-station uncontrollable Bagua flurries, and 8-trigram passive arrays (zero content-ID branching).

import { z } from 'zod'

const HERO_STANCE_VISUAL_MODES = ['standard', 'floating_back_swords'] as const
export const heroStanceVisualModeSchema = z.enum(HERO_STANCE_VISUAL_MODES)
export type HeroStanceVisualMode = z.infer<typeof heroStanceVisualModeSchema>

const HERO_BATTLE_STANCE_IDS = [
  'fist_brawler',
  'fist_steady',
  'fist_palm',
  'fist_shaolin',
  'sword_classic',
  'sword_low',
  'sword_taiji',
  'sword_spirit',
  'saber_guard',
  'saber_shoulder',
  'staff_guard',
  'dual_guard',
] as const
export const heroBattleStanceIdSchema = z.enum(HERO_BATTLE_STANCE_IDS)
export type HeroBattleStanceId = z.infer<typeof heroBattleStanceIdSchema>

export const skillPreContactFootVisualSpecSchema = z
  .object({
    presetId: z.string().min(1),
    frame: z.number().int().nonnegative(),
  })
  .strict()

export type SkillPreContactFootVisualSpec = z.infer<typeof skillPreContactFootVisualSpecSchema>

export const skillCurrentMpDamageReductionSpecSchema = z
  .object({
    buffId: z.string().min(1),
    maxReductionFraction: z.number().finite().min(0.05).max(0.75),
    durationSec: z.number().finite().min(1.0).max(15.0),
    bodyAuraKind: z.enum(['luu_van_cloud_ribbons', 'di_hoa_lotus_shield', 'floating_back_swords']).optional(),
  })
  .strict()

export type SkillCurrentMpDamageReductionSpec = z.infer<typeof skillCurrentMpDamageReductionSpecSchema>

export const skillPassiveDotAuraSpecSchema = z
  .object({
    groundAuraKind: z.enum(['swastika_golden', 'luong_nghi_dot_ring', 'chan_vo_bagua_8trigram']),
    radiusPx: z.number().finite().min(45).max(240),
    tickIntervalSec: z.number().finite().min(0.25).max(2.5),
    dpsMightRatio: z.number().finite().min(0.04).max(0.8),
  })
  .strict()

export type SkillPassiveDotAuraSpec = z.infer<typeof skillPassiveDotAuraSpecSchema>

export const skillPassiveYinYangCounterMarkSpecSchema = z
  .object({
    debuffId: z.string().min(1),
    visualKind: z.literal('yin_yang_mark'),
    yinMpRestoreFraction: z.number().finite().min(0.01).max(0.35),
    yangHpRestoreFraction: z.number().finite().min(0.01).max(0.35),
    coexistenceMaxHpRatio: z.number().finite().min(0.01).max(0.6),
    coexistenceMaxMpRatio: z.number().finite().min(0.01).max(0.8),
    coexistenceMightMultiplier: z.number().finite().min(0.1).max(3.0).default(0.85),
    yinStampBurstKind: z.string().min(1).optional(),
    yangStampBurstKind: z.string().min(1).optional(),
    detonateBurstKind: z.string().min(1),
  })
  .strict()

export type SkillPassiveYinYangCounterMarkSpec = z.infer<typeof skillPassiveYinYangCounterMarkSpecSchema>

export const skillUncontrollableBaguaBarrageSpecSchema = z
  .object({
    stationCount: z.number().int().min(4).max(8).default(8),
    orbitRadiusPx: z.number().finite().min(36).max(140).default(68),
    stationIntervalSec: z.number().finite().min(0.14).max(0.8).default(0.32),
    stationAnimClip: z.string().min(1),
    minHitsPerStation: z.number().int().min(1).max(4).default(2),
    maxHitsPerStation: z.number().int().min(2).max(8).default(8),
    vitalPoolPerExtraHit: z.number().finite().min(50).max(2000).default(280),
    perHitPowerRatio: z.number().finite().min(0.05).max(0.8).default(0.22),
    perHitMaxHpBonusRatio: z.number().finite().min(0).max(0.1).default(0.012),
    perHitMaxMpBonusRatio: z.number().finite().min(0).max(0.15).default(0.018),
    triggersCounterMarkPassive: z.boolean().default(true),
    baguaOpenBurstKind: z.string().min(1),
    stationBlinkBurstKind: z.string().min(1),
    finisherBurstKind: z.string().min(1),
  })
  .strict()

export type SkillUncontrollableBaguaBarrageSpec = z.infer<typeof skillUncontrollableBaguaBarrageSpecSchema>

export const skillMpScaledMultiStageSpecSchema = z
  .object({
    minStages: z.number().int().min(1).max(6).default(1),
    maxStages: z.number().int().min(2).max(6).default(6),
    mpThresholdPerExtraStage: z.number().finite().min(4).max(120),
    mpCostPerExtraStage: z.number().finite().min(0).max(60),
  })
  .strict()

export type SkillMpScaledMultiStageSpec = z.infer<typeof skillMpScaledMultiStageSpecSchema>

export const skillPassiveBaguaTrigramArraySpecSchema = z
  .object({
    debuffId: z.string().min(1).default('debuff_chan_vo_bagua_target'),
    groundAuraKind: z.literal('chan_vo_bagua_8trigram').optional(),
    targetDebuffVisualKind: z.literal('chan_vo_target_bagua').default('chan_vo_target_bagua'),
    trigramCount: z.literal(8),
    payoffRadiusPx: z.number().finite().min(60).max(260),
    payoffMightMultiplier: z.number().finite().min(0.5).max(5.0),
    payoffBreakDamage: z.number().finite().min(0).max(80).default(34),
    mpRestoreMaxMpFraction: z.number().finite().min(0.05).max(0.85),
    trigramLitBurstKind: z.string().min(1),
    grandSwordBurstKind: z.string().min(1),
  })
  .strict()

export type SkillPassiveBaguaTrigramArraySpec = z.infer<typeof skillPassiveBaguaTrigramArraySpecSchema>
