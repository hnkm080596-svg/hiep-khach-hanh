// Declarative 5-Port Modular NPC Dialogue & Interaction Contracts (v3.2).
// Supports: (1) Branching Story Dialogue, (2) Preference-Matched Gifting (0..100 Affinity),
// (3) 1-HP Friendly Spar, (4) Conditional Heart Method Impartation via decoupled scroll port,
// and (5) Specialist Service Port. Zero UI/store imports and zero hardcoded sect-Xinfa coupling.

import type { OriginId } from '../../data/character/originsCatalog'
import type { RealmId } from '../foundation/realm'

export const NPC_MIN_AFFINITY = 0
export const NPC_MAX_AFFINITY = 100
export const NPC_DEFAULT_FAVORITE_AFFINITY_GAIN = 18
export const NPC_DEFAULT_LIKED_AFFINITY_GAIN = 10
export const NPC_DEFAULT_NEUTRAL_AFFINITY_GAIN = 4

export const NPC_GIFT_CATEGORIES = [
  'wines',
  'herbs',
  'fish',
  'forging_ores',
  'silk',
] as const

export type NpcGiftCategory = (typeof NPC_GIFT_CATEGORIES)[number]

export type NpcGiftMatchTier = 'favorite' | 'liked' | 'neutral'

export type NpcServiceKind =
  | 'merchant'
  | 'forge'
  | 'mount_merchant'
  | 'escort_agency'
  | 'relay_station'
  | 'sect_gate'
  | null

export type NpcActionPortKind = 'talk' | 'gift' | 'spar' | 'impart' | 'service'

export type NpcSpeakerMood = 'neutral' | 'warm' | 'stern' | 'mysterious' | 'proud'

export type NpcConditionUnmetReason =
  | 'stat_too_low'
  | 'sect_mismatch'
  | 'affinity_too_low'
  | 'origin_mismatch'
  | 'prologue_step_incomplete'

export interface NpcConditionPredicate {
  readonly minSelfNeiLi?: number
  readonly minCongTuong?: number
  readonly minSelfGenGu?: number
  readonly requiredSectId?: string
  readonly minAffinity?: number
  readonly requiredOriginId?: OriginId
  readonly requiredPrologueStep?: string
}

export interface NpcConditionEvalResult {
  readonly met: boolean
  readonly unmetReasons: readonly NpcConditionUnmetReason[]
}

export interface NpcDialogueChoice {
  readonly choiceId: string
  readonly labelKey: string
  readonly nextNodeId: string | null
  readonly condition?: NpcConditionPredicate
  readonly affinityDelta?: number
  readonly triggerPort?: NpcActionPortKind
}

export interface NpcDialogueNode {
  readonly nodeId: string
  readonly textKey: string
  readonly speakerMood?: NpcSpeakerMood
  readonly condition?: NpcConditionPredicate
  readonly choices: readonly NpcDialogueChoice[]
}

export interface NpcGiftPreferenceProfile {
  readonly enabled: boolean
  readonly favoriteCategories: readonly NpcGiftCategory[]
  readonly likedCategories: readonly NpcGiftCategory[]
  readonly favoriteMaterialIds?: readonly string[]
  readonly favoriteAffinityGain?: number
  readonly likedAffinityGain?: number
  readonly neutralAffinityGain?: number
  readonly reactions: {
    readonly favoriteKey: string
    readonly likedKey: string
    readonly neutralKey: string
  }
}

export interface NpcGiftCatalogItem {
  readonly materialId: string
  readonly category: NpcGiftCategory
  readonly nameKey: string
}

export interface NpcSparConfig {
  readonly enabled: boolean
  readonly opponentId: string
  readonly recommendedRealm: RealmId
  readonly stopAtHp: 1
  readonly minAffinity?: number
  readonly introKey: string
  readonly victoryKey: string
  readonly defeatKey: string
}

export interface NpcSparRequest {
  readonly kind: 'request_npc_spar'
  readonly npcId: string
  readonly opponentId: string
  readonly stopAtHp: 1
  readonly recommendedRealm: RealmId
}

export interface NpcImpartOffer {
  readonly offerId: string
  readonly scrollId: string
  readonly titleKey: string
  readonly descKey: string
  readonly condition?: NpcConditionPredicate
  readonly alreadyOwnedKey?: string
}

export type ImpartHeartMethodScrollPort = (scrollId: string) => {
  readonly ok: boolean
  readonly reason?: string
}

export interface NpcDialogueProfile {
  readonly npcId: string
  readonly nameKey: string
  readonly titleKey: string
  readonly realmId: RealmId
  readonly isFallback?: boolean
  readonly entryNodeId: string
  readonly dialogueNodes: readonly NpcDialogueNode[]
  readonly giftPreferences: NpcGiftPreferenceProfile
  readonly sparConfig: NpcSparConfig | null
  readonly impartOffers: readonly NpcImpartOffer[]
  readonly serviceKind: NpcServiceKind
  readonly serviceActionKind?: string
  readonly serviceLabelKey?: string
}

export interface NpcDialogueContext {
  readonly playerRealmId: RealmId
  readonly activeSectId: string | null
  readonly playerOriginId: OriginId | null
  readonly affinity: number
  readonly completedPrologueStepIds: readonly string[]
  readonly ownedScrollIds: readonly string[]
  readonly selfNeiLi?: number
  readonly selfGenGu?: number
  readonly congTuongScore?: number
}

export interface EvaluatedNpcDialogueChoice {
  readonly choice: NpcDialogueChoice
  readonly available: boolean
  readonly unmetReasons: readonly NpcConditionUnmetReason[]
}

export interface ResolvedNpcDialogueNode {
  readonly node: NpcDialogueNode
  readonly choices: readonly EvaluatedNpcDialogueChoice[]
}

export interface EvaluatedNpcImpartOffer {
  readonly offer: NpcImpartOffer
  readonly alreadyOwned: boolean
  readonly eligible: boolean
  readonly unmetReasons: readonly NpcConditionUnmetReason[]
}

export interface NpcPortSummary {
  readonly hasDialogue: boolean
  readonly canGift: boolean
  readonly hasSpar: boolean
  readonly canSparNow: boolean
  readonly sparLockedReason: NpcConditionUnmetReason | null
  readonly hasImpartOffers: boolean
  readonly eligibleImpartCount: number
  readonly impartOffers: readonly EvaluatedNpcImpartOffer[]
  readonly serviceKind: NpcServiceKind
  readonly serviceActionKind: string | null
  readonly serviceLabelKey: string | null
}
