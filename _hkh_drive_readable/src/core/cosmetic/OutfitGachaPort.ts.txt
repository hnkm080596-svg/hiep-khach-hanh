// Typed server-authoritative port for Cosmetic Outfit Gacha (Ch. 15 Section 2).
// Pure cosmetic full model swaps; 0 P2W combat stat modifiers.

import type { PlayerSlice } from '../contracts/saveSlices'
import type { OutfitRarity, WuxiaContentSlice } from '../contracts/wuxiaContent'

export interface OutfitPullOutcomeItem {
  readonly outfitId: string
  readonly rarity: OutfitRarity
  readonly wasDuplicate: boolean
  readonly silkAwarded: number
  readonly triggeredPity: 'none' | 'dia' | 'thien' | 'tuyet_the'
}

export interface OutfitPullResult {
  readonly ok: boolean
  readonly reason?: 'insufficient_outfit_tokens' | 'invalid_pull_count'
  readonly items?: readonly OutfitPullOutcomeItem[]
}

export interface OutfitCatalogMutationResult {
  readonly ok: boolean
  readonly reason?:
    | 'unknown_outfit'
    | 'already_owned'
    | 'insufficient_cosmetic_silk'
    | 'outfit_not_owned'
}

export interface OutfitGachaPort {
  pullOutfits(input: {
    readonly count: 1 | 10
    readonly nowMs: number
    readonly wuxiaSlice: WuxiaContentSlice
    readonly roll01: () => number
  }): OutfitPullResult

  exchangeSilkForOutfit(input: {
    readonly outfitId: string
    readonly wuxiaSlice: WuxiaContentSlice
  }): OutfitCatalogMutationResult

  equipOutfit(input: {
    readonly outfitId: string
    readonly wuxiaSlice: WuxiaContentSlice
    readonly playerSlice: PlayerSlice
  }): OutfitCatalogMutationResult
}
