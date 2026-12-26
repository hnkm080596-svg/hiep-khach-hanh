// Pure Rule A13 contracts for modular 6-Pillar Sect Quests & Secret Manual Chains (v3.8).
// Zero concrete sectId literals or UI dependencies.

import type { WuxiaRewardBundle } from '../contracts/wuxiaContent'
import type { ZoneId } from '../foundation/ids'
import type { RealmId } from '../foundation/realm'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'

export const SECT_QUEST_PILLARS = [
  'entry',
  'rank_trial',
  'branch_rite',
  'signature_story',
  'commission',
  'penance',
  'exit_rite',
  'secret_manual',
] as const

export type SectQuestPillar = (typeof SECT_QUEST_PILLARS)[number]

export type SectQuestRepeatPolicy =
  | 'once_ever'
  | 'once_per_enrollment'
  | 'recurring_daily'
  | 'recurring_weekly'
  | 'conditional_state'

export type SectQuestObjectiveKind =
  | 'talk_npc'
  | 'spar_npc'
  | 'defeat_spawn'
  | 'interact_shrine'
  | 'interact_world_landmark'
  | 'submit_materials'
  | 'reach_sect_state'
  | 'complete_gathering_or_craft'
  | 'clear_exit_formation'

export interface SectQuestGuidanceTarget {
  readonly zoneId: ZoneId
  readonly targetKind: 'npc' | 'shrine' | 'landmark' | 'spawn' | 'formation_arena' | 'portal'
  readonly targetId: string
  readonly fallbackPosition?: { readonly x: number; readonly y: number }
}

export interface SectQuestWeaponPathRequirement {
  readonly weaponKey: WeaponMasteryKey
  readonly minScore: number
  readonly requiredScrollId?: string
}

export interface SectQuestStatePredicate {
  readonly minContribution?: number
  readonly minRankIndex?: number
  readonly maxRankIndex?: number
  readonly requiredBranch?: string
  readonly minSignaturePrimary?: number
  readonly minSignaturePrimaryByBranch?: Readonly<Record<string, number>>
  readonly minSignatureMargin?: number
  readonly minSignatureMarginByBranch?: Readonly<Record<string, number>>
  readonly minActiveSecondaryLoad?: number
  readonly minOwnedSectScrolls?: number
  readonly requiredOwnedScrollIds?: readonly string[]
  readonly minNpcAffinity?: { readonly npcId: string; readonly score: number }
  readonly minWeaponMastery?: { readonly weaponKey: WeaponMasteryKey; readonly score: number }
  readonly anyOfWeaponPaths?: readonly SectQuestWeaponPathRequirement[]
  readonly requireAbnormalOrPenanceState?: boolean
  readonly requireZeroPenance?: boolean
  readonly requireNoActiveSect?: boolean
  readonly forbidBetrayedSect?: boolean
}

export interface DuplicateScrollFallbackReward {
  readonly sectContributionRefund?: number
  readonly insightCurrent?: number
  readonly combatExp?: number
}

export interface SectDutyTriggerSpec {
  readonly dutyId: string
  readonly params?: Readonly<Record<string, unknown>>
}

export interface SectQuestRewardExtension extends WuxiaRewardBundle {
  readonly sectContributionDelta?: number
  readonly sectSignatureGaugeDelta?: number
  readonly npcAffinityDeltas?: Readonly<Record<string, number>>
  // Triggered automatically when unlockScrollId is already owned by the player (0 softlock, 0 wasted effort).
  readonly duplicateScrollFallbackReward?: DuplicateScrollFallbackReward
  readonly sectDutyTrigger?: SectDutyTriggerSpec
}

export interface SectQuestStepChoiceDef {
  readonly choiceId: string
  readonly labelKey: string
  readonly responseKey: string
  readonly requiresWeaponMastery?: { readonly weaponKey: WeaponMasteryKey; readonly minScore: number }
  readonly requiresOwnedScrollId?: string
  readonly wrongDoctrineRetryNodeId?: string
  readonly signatureGaugeDelta?: number
  readonly npcAffinityDelta?: { readonly npcId: string; readonly delta: number }
  readonly bonusRewards?: SectQuestRewardExtension
}

export interface SectQuestStepDef {
  readonly stepId: string
  readonly titleKey: string
  readonly descriptionKey: string
  readonly objectiveKind: SectQuestObjectiveKind
  readonly targetId: string
  readonly targetCount: number
  readonly stopAtHp?: number
  readonly consumeSubmittedMaterials?: Readonly<Record<string, number>>
  readonly stateGoal?: SectQuestStatePredicate
  readonly validationOnly?: boolean
  readonly choices?: readonly SectQuestStepChoiceDef[]
  readonly guidance: SectQuestGuidanceTarget
}

export interface SectQuestDef {
  readonly questId: string
  readonly sectId: string
  readonly pillar: SectQuestPillar
  readonly repeatPolicy: SectQuestRepeatPolicy
  readonly sortOrder: number
  readonly giverNpcId: string
  readonly turnInNpcId: string
  readonly nameKey: string
  readonly summaryKey: string
  readonly requiredRealmId?: RealmId
  readonly prerequisiteQuestIds?: readonly string[]
  readonly requiredSixArtKey?: SixArtKey
  readonly minSixArtScore?: number
  readonly unlockPredicate: SectQuestStatePredicate
  readonly grantsRankClearanceIndex?: 1 | 2 | 3
  readonly priorRoute?: Pick<SectQuestDef, 'steps' | 'summaryKey'>
  readonly steps: readonly SectQuestStepDef[]
  readonly rewards: SectQuestRewardExtension
}
