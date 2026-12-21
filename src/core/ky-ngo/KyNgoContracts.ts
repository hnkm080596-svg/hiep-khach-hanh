// Pure TypeScript and Zod contracts for Server-Authoritative Per-Player Async Ky Ngo (Wave 6A).
// Enforces the 9 exclusive legendary manuals, ascending permanent Wu Xing gates, and 1-interaction-per-spawn state.

import { z } from 'zod'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'

const KY_NGO_SPAWN_ENCOUNTER_PREFIX = 'ky_ngo:' as const

export const KY_NGO_CHAIN_IDS = [
  'kn_01_van_doc',
  'kn_02_man_thien',
  'kn_03_that_luat',
  'kn_04_than_chieu',
  'kn_05_bao_vu',
  'kn_06_bich_hai',
  'kn_07_lang_ba',
  'kn_08_bac_minh',
  'kn_09_thai_huyen',
] as const
export type KyNgoChainId = (typeof KY_NGO_CHAIN_IDS)[number]

export const KY_NGO_STEP_IDS = [
  'kn_01',
  'kn_02',
  'kn_03',
  'kn_04a',
  'kn_04b',
  'kn_05a',
  'kn_05b',
  'kn_06a',
  'kn_06b',
  'kn_07a',
  'kn_07b',
  'kn_07c',
  'kn_08a',
  'kn_08b',
  'kn_08c',
  'kn_09a',
  'kn_09b',
  'kn_09c',
  'kn_09d',
] as const
export type KyNgoStepId = (typeof KY_NGO_STEP_IDS)[number]

export const KY_NGO_EXCLUSIVE_SCROLL_LIST = [
  'giang_ho_van_doc_chan_kinh',
  'giang_ho_man_thien_hoa_vu',
  'giang_ho_that_luat_doan_hon_tieu',
  'giang_ho_than_chieu_cong',
  'giang_ho_bao_vu_le_hoa_cham',
  'giang_ho_bich_hai_trieu_sinh_khuc',
  'giang_ho_lang_ba_vi_bo',
  'giang_ho_bac_minh_than_cong',
  'giang_ho_thai_huyen_than_cong',
] as const
export type KyNgoExclusiveScrollId = (typeof KY_NGO_EXCLUSIVE_SCROLL_LIST)[number]

export const KY_NGO_EXCLUSIVE_SCROLL_IDS: ReadonlySet<string> = new Set<string>(
  KY_NGO_EXCLUSIVE_SCROLL_LIST,
)

export interface KyNgoManualWuXingRule {
  readonly scrollId: KyNgoExclusiveScrollId
  readonly chainId: KyNgoChainId
  readonly minWuXing?: number
  readonly maxWuXingExclusive?: number
  readonly minFuYuan?: number
}

// Ascending permanent layer0BaseStats.wuXing comprehension thresholds (#1..#8)
// and anti-literacy pure-intuition paradox (#9 Thai Huyen Kinh: wuXing < 50 && fuYuan >= 40).
export const KY_NGO_MANUAL_WUXING_RULES: Readonly<Record<KyNgoExclusiveScrollId, KyNgoManualWuXingRule>> = {
  giang_ho_van_doc_chan_kinh: {
    scrollId: 'giang_ho_van_doc_chan_kinh',
    chainId: 'kn_01_van_doc',
    minWuXing: 10,
  },
  giang_ho_man_thien_hoa_vu: {
    scrollId: 'giang_ho_man_thien_hoa_vu',
    chainId: 'kn_02_man_thien',
    minWuXing: 15,
  },
  giang_ho_that_luat_doan_hon_tieu: {
    scrollId: 'giang_ho_that_luat_doan_hon_tieu',
    chainId: 'kn_03_that_luat',
    minWuXing: 20,
  },
  giang_ho_than_chieu_cong: {
    scrollId: 'giang_ho_than_chieu_cong',
    chainId: 'kn_04_than_chieu',
    minWuXing: 35,
  },
  giang_ho_bao_vu_le_hoa_cham: {
    scrollId: 'giang_ho_bao_vu_le_hoa_cham',
    chainId: 'kn_05_bao_vu',
    minWuXing: 55,
  },
  giang_ho_bich_hai_trieu_sinh_khuc: {
    scrollId: 'giang_ho_bich_hai_trieu_sinh_khuc',
    chainId: 'kn_06_bich_hai',
    minWuXing: 60,
  },
  giang_ho_lang_ba_vi_bo: {
    scrollId: 'giang_ho_lang_ba_vi_bo',
    chainId: 'kn_07_lang_ba',
    minWuXing: 70,
  },
  giang_ho_bac_minh_than_cong: {
    scrollId: 'giang_ho_bac_minh_than_cong',
    chainId: 'kn_08_bac_minh',
    minWuXing: 80,
  },
  giang_ho_thai_huyen_than_cong: {
    scrollId: 'giang_ho_thai_huyen_than_cong',
    chainId: 'kn_09_thai_huyen',
    maxWuXingExclusive: 50,
    minFuYuan: 40,
  },
}

export type KyNgoTimeWindow = 'any' | 'night' | 'moonlit_night'
export type KyNgoWorldMode = 'solo' | 'online_hub' | 'coop_instance'
export type KyNgoPropKind =
  | 'lantern_npc'
  | 'scroll_stele'
  | 'ore_vein'
  | 'herb_cache'
  | 'poison_gourd'
  | 'tangmen_three_boxes'
  | 'night_guqin_table'
  | 'prisoner_shackles_mat'
  | 'ambush_campfire'
  | 'blueprint_crate'
  | 'tangmen_forge_bench'
  | 'waterfront_go_board'
  | 'moonlit_flute_lantern'
  | 'lac_thu_stele'
  | 'crane_jade_seal'
  | 'jade_statue_cushion'
  | 'tieu_dao_stele'
  | 'cracked_qi_stone'
  | 'bac_minh_pedestal'
  | 'beggar_iron_token'
  | 'laba_porridge_bowl'
  | 'thai_huyen_wall_anchor'
export type KyNgoInteractionMode =
  | 'dialogue'
  | 'kneel_pray'
  | 'drink_wine'
  | 'minigame'
  | 'cam_dai'
  | 'ky_ban'
  | 'lac_thu_9'
  | 'kneel_100'
  | 'sat_tran_8c'
  | 'stone_wall_24'
  | 'boss_duel_9d'
  | 'combat'
  | 'combat_wave'
  | 'three_boxes'
export type KyNgoNpcPose = 'idle' | 'hurt' | 'rest'
export type KyNgoVfxBurstKind =
  | 'ky_ngo_qi_channel'
  | 'ky_ngo_venom_backlash'
  | 'ky_ngo_needle_burst'
  | 'ky_ngo_soundwave_harmony'
  | 'ky_ngo_sonic_shatter'
  | 'ky_ngo_tidal_wave'

// Canonical medicine-or-wine priority list for Ky Ngo #4A (Old Prisoner).
export const KN04A_ACCEPTED_ITEM_IDS = [
  'kim_sang_duoc',
  'ruou_thieu_dao_tu',
  'ruou_nu_nhi_hong',
  'ruou_truc_diep_thanh',
  'ruou_do_khang',
  'ruou_hau_nhi',
  'ruou_tuy_sinh_mong_tu',
] as const
export type KyNgoThreeBoxVariant =
  | 'rosewood_silver'
  | 'cinnabar_lacquer'
  | 'ironwood_lockless'
type KyNgoSpawnSource = 'solo_stub' | 'server_rpc' | 'debug_forced'

export const KY_NGO_SPAWN_TTL_MS = 18 * 60_000
export const KY_NGO_MIN_ROLL_INTERVAL_MS = 2 * 60 * 60_000
export const KY_NGO_MAX_ROLL_INTERVAL_MS = 4 * 60 * 60_000
export const KY_NGO_STEP_COOLDOWN_MS = 4 * 60 * 60_000
export const KY_NGO_INITIAL_MIN_GRACE_MS = 2 * 60 * 60_000
export const KY_NGO_INITIAL_MAX_GRACE_MS = 150 * 60_000
export const KY_NGO_ROLL_TRIGGER_CHANCE = 0.2
export const KY_NGO_MISS_BACKOFF_MIN_MS = 20 * 60_000
export const KY_NGO_MISS_BACKOFF_MAX_MS = 30 * 60_000

export const kyNgoActiveSpawnSchema = z
  .object({
    spawnId: z.string().min(1),
    stepId: z.enum(KY_NGO_STEP_IDS),
    chainId: z.enum(KY_NGO_CHAIN_IDS),
    zoneId: z.string().min(1),
    position: z
      .object({
        x: z.number().finite(),
        y: z.number().finite(),
      })
      .strict(),
    spawnedAtMs: z.number().finite().nonnegative(),
    expiresAtMs: z.number().finite().nonnegative(),
    engaged: z.boolean().default(false),
    source: z.enum(['solo_stub', 'server_rpc', 'debug_forced'] satisfies readonly [KyNgoSpawnSource, ...KyNgoSpawnSource[]]).default('solo_stub'),
  })
  .strict()

export type KyNgoActiveSpawn = z.infer<typeof kyNgoActiveSpawnSchema>

const kyNgoDailyFuYuanSchema = z
  .object({
    dayBucket: z.number().int().nonnegative(),
    amount: z.number().int().min(0).max(20),
  })
  .strict()

export const kyNgoPlayerSliceSchema = z
  .object({
    completedStepIds: z.array(z.enum(KY_NGO_STEP_IDS)).default([]),
    claimedManualScrollIds: z.array(z.enum(KY_NGO_EXCLUSIVE_SCROLL_LIST)).default([]),
    activeSpawn: kyNgoActiveSpawnSchema.nullable().default(null),
    nextRollEligibleAtMs: z.number().finite().nonnegative().default(0),
    stepCooldownUntilMs: z.record(z.string().min(1), z.number().finite().nonnegative()).default({}),
    attemptCounts: z.record(z.string().min(1), z.number().int().nonnegative()).default({}),
    dailyFuYuanGained: kyNgoDailyFuYuanSchema.default({ dayBucket: 0, amount: 0 }),
    rollNonce: z.number().int().nonnegative().default(0),
  })
  .strict()

export type KyNgoPlayerSlice = z.infer<typeof kyNgoPlayerSliceSchema>

export function createDefaultKyNgoPlayerSlice(nowMs = 0): KyNgoPlayerSlice {
  const safeNow = Number.isFinite(nowMs) && nowMs > 0 ? Math.floor(nowMs) : 0
  const initialGraceSpanMs = Math.max(1, KY_NGO_INITIAL_MAX_GRACE_MS - KY_NGO_INITIAL_MIN_GRACE_MS)
  const initialJitterMs = safeNow > 0 ? (Math.floor(safeNow / 1000) % initialGraceSpanMs) : 0
  return {
    completedStepIds: [],
    claimedManualScrollIds: [],
    activeSpawn: null,
    nextRollEligibleAtMs: safeNow > 0 ? safeNow + KY_NGO_INITIAL_MIN_GRACE_MS + initialJitterMs : 0,
    stepCooldownUntilMs: {},
    attemptCounts: {},
    dailyFuYuanGained: {
      dayBucket: safeNow > 0 ? Math.floor(safeNow / 86_400_000) : 0,
      amount: 0,
    },
    rollNonce: 0,
  }
}

export interface KyNgoRewardSpec {
  readonly silver?: number
  readonly insight?: number
  readonly materials?: Readonly<Record<string, number>>
  readonly scrollId?: KyNgoExclusiveScrollId
  readonly fuYuanDelta?: number
  readonly sixArtsExp?: Readonly<Partial<Record<SixArtKey, number>>>
  readonly weaponMasteryExp?: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly storyFlags?: readonly string[]
}

export interface KyNgoScriptedDefeatSpec {
  readonly sourceId: string
  readonly reasonKey: string
}

export interface KyNgoCombatEffectSpec {
  readonly sourceId: string
  readonly drainCurrentMpFraction?: number
  readonly nonLethalHpDamageFraction?: number
  readonly poisonDurationSec?: number
  readonly poisonSlowFraction?: number
  readonly poisonHealCutFraction?: number
  readonly internalInjuryDurationSec?: number
  readonly internalInjurySlowFraction?: number
  readonly internalInjuryHealCutFraction?: number
  readonly vfxBurstKind?: KyNgoVfxBurstKind
}

export interface KyNgoInnerQiRequirement {
  readonly minNeiLi: number
  readonly minMaxMp: number
}

export interface KyNgoLabaSurvivalRequirement {
  readonly minMaxHp: number
  readonly minGenGu: number
  readonly minDuResist: number
  readonly allowPoisonImmune?: boolean
}

export interface KyNgoLethalHighWuXingGate {
  readonly maxWuXingExclusive: number
  readonly onHighWuXingFail: KyNgoChoiceFailOutcome
}

export interface KyNgoChoiceFailOutcome {
  readonly status: 'scripted_defeat' | 'gate_failed' | 'minigame_failed' | 'combat_failed' | 'aborted'
  readonly narrativeKey: string
  readonly clueKey?: string
  readonly reward?: KyNgoRewardSpec
  readonly triggerHeroClip?: string
  readonly scriptedDefeat?: KyNgoScriptedDefeatSpec
  readonly combatEffect?: KyNgoCombatEffectSpec
  readonly sfxIds?: readonly string[]
}

export interface KyNgoCamDaiChallengeConfig {
  readonly failFastOnFirstMiss: boolean
  readonly minAccuracyPct?: number
  readonly bannerTitleKey: string
  readonly bannerSubKey: string
  readonly startSfxId?: string
}

export interface KyNgoChoiceSpec {
  readonly choiceId: string
  readonly labelKey: string
  readonly hintKey?: string
  readonly flavorKey?: string
  readonly boxVariant?: KyNgoThreeBoxVariant
  readonly kind: 'secret' | 'altruistic' | 'normal' | 'wrong' | 'lethal' | 'leave'
  readonly requiredItemId?: string
  readonly requiredItemQty?: number
  readonly requiredAnyItemIds?: readonly string[]
  readonly consumeRequiredItem?: boolean
  readonly requiredMaterials?: Readonly<Record<string, number>>
  readonly consumeRequiredMaterials?: boolean
  readonly requiredSilver?: number
  readonly consumeRequiredSilver?: boolean
  readonly onInsufficientSilverFail?: KyNgoChoiceFailOutcome
  readonly requiredLabaSurvival?: KyNgoLabaSurvivalRequirement
  readonly onLabaPoisonFail?: KyNgoChoiceFailOutcome
  readonly lethalOnHighWuXing?: KyNgoLethalHighWuXingGate
  readonly onMissingItemFail?: KyNgoChoiceFailOutcome
  readonly onMinigameFail?: KyNgoChoiceFailOutcome
  readonly onCombatFail?: KyNgoChoiceFailOutcome
  readonly startsMinigameTrackId?: string
  readonly camDaiChallengeConfig?: KyNgoCamDaiChallengeConfig
  readonly startsKyBanChallenge?: boolean
  readonly startsLacThuPuzzle?: boolean
  readonly startsKneel100Ritual?: boolean
  readonly startsSatTran8c?: boolean
  readonly startsCombatWaveTag?: string
  readonly suppressReward?: boolean
  readonly chainedFallbackNarrativeKey?: string
  readonly chainedFallbackSfxIds?: readonly string[]
  readonly requiredSixArt?: { readonly key: SixArtKey; readonly minScore: number }
  readonly onSixArtFail?: KyNgoChoiceFailOutcome
  readonly requiredWeaponMastery?: { readonly key: WeaponMasteryKey; readonly minScore: number }
  readonly requiredInnerQi?: KyNgoInnerQiRequirement
  readonly onInnerQiFail?: KyNgoChoiceFailOutcome
  readonly onWeaponMasteryFail?: KyNgoChoiceFailOutcome
  readonly requiredWuXingCheck?: boolean
  readonly requiredHeroClip?: string
  readonly scriptedDefeat?: KyNgoScriptedDefeatSpec
  readonly lethalCombatEffect?: KyNgoCombatEffectSpec
  readonly lethalSfxIds?: readonly string[]
  readonly fuYuanDelta?: number
  readonly drainCurrentMpFraction?: number
  readonly successClueKey?: string
  readonly successVfxBurstKind?: KyNgoVfxBurstKind
  readonly successSfxIds?: readonly string[]
  readonly lowWuXingNarrativeKey?: string
  readonly lowWuXingClueKey?: string
  readonly lowWuXingReward?: KyNgoRewardSpec
  readonly lowWuXingSfxIds?: readonly string[]
  readonly normalSfxIds?: readonly string[]
  readonly outcomeNarrativeKey: string
}

export interface KyNgoStepEligibility {
  readonly timeWindow: KyNgoTimeWindow
  readonly minSelfNeiLi?: number
  readonly minFuYuan?: number
  readonly minSixArt?: { readonly key: SixArtKey; readonly minScore: number }
  readonly requiredStoryFlags?: readonly string[]
}

export interface KyNgoStepDef {
  readonly stepId: KyNgoStepId
  readonly chainId: KyNgoChainId
  readonly orderInChain: number
  readonly isFinalChainStep: boolean
  readonly rewardScrollId: KyNgoExclusiveScrollId
  readonly requiredPrevStepIds: readonly KyNgoStepId[]
  readonly eligibility: KyNgoStepEligibility
  readonly spawnZones: readonly string[]
  readonly spawnPointsByZone: Readonly<Record<string, { readonly x: number; readonly y: number }>>
  readonly npcPackId: string
  readonly npcNameKey: string
  readonly npcPose?: KyNgoNpcPose
  readonly introSfxId?: string
  readonly propKind: KyNgoPropKind
  readonly interactionMode: KyNgoInteractionMode
  readonly titleKey: string
  readonly teaserKey: string
  readonly ambientHintKey: string
  readonly fallbackClueKey: string
  readonly choices: readonly KyNgoChoiceSpec[]
  readonly normalFallbackReward: KyNgoRewardSpec
  readonly secretReward: KyNgoRewardSpec
  readonly unlocksStoryFlags?: readonly string[]
}

export type KyNgoResolutionStatus =
  | 'secret_success'
  | 'normal_fallback'
  | 'altruistic_success'
  | 'gate_failed'
  | 'wrong_choice'
  | 'minigame_failed'
  | 'combat_failed'
  | 'aborted'
  | 'scripted_defeat'
  | 'no_active_spawn'

export interface KyNgoResolutionOutcome {
  readonly ok: boolean
  readonly consumedSpawn: boolean
  readonly status: KyNgoResolutionStatus
  readonly stepId?: KyNgoStepId
  readonly chainId?: KyNgoChainId
  readonly narrativeKey: string
  readonly clueKey?: string
  readonly awardedScrollId?: KyNgoExclusiveScrollId
  readonly reward?: KyNgoRewardSpec
  readonly consumedItemId?: string
  readonly consumedMaterials?: Readonly<Record<string, number>>
  readonly consumedSilver?: number
  readonly completedStepId?: KyNgoStepId
  readonly triggerHeroClip?: string
  readonly triggerScriptedDefeat?: KyNgoScriptedDefeatSpec
  readonly combatEffect?: KyNgoCombatEffectSpec
  readonly sfxIds?: readonly string[]
  readonly nextRollEligibleAtMs?: number
  readonly reason?: string
}

export function isKyNgoExclusiveScrollId(scrollId: string): scrollId is KyNgoExclusiveScrollId {
  return KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId)
}

export function encodeKyNgoEncounterTargetId(stepId: KyNgoStepId): string {
  return `${KY_NGO_SPAWN_ENCOUNTER_PREFIX}${stepId}`
}

export function decodeKyNgoEncounterTargetId(targetId: string): KyNgoStepId | null {
  if (!targetId.startsWith(KY_NGO_SPAWN_ENCOUNTER_PREFIX)) return null
  const raw = targetId.slice(KY_NGO_SPAWN_ENCOUNTER_PREFIX.length)
  return (KY_NGO_STEP_IDS as readonly string[]).includes(raw) ? (raw as KyNgoStepId) : null
}
