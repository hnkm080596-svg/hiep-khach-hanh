// Local authoritative implementation of OutfitGachaPort matching Ch. #15 Section 2 rates
// (pham 70%, huyen 20%, dia 7.5%, thien 2.2%, tuyet_the 0.3%) and 30/90/180 pity guarantees.

import { OUTFIT_GACHA_CATALOG, OUTFITS_BY_ID } from '../../data/cosmetics/outfitGachaCatalog'
import {
  OUTFIT_DROP_RATES,
  OUTFIT_PITY_THRESHOLDS,
  type OutfitRarity,
  type WuxiaContentSlice,
} from '../contracts/wuxiaContent'
import type { PlayerSlice } from '../contracts/saveSlices'
import type {
  OutfitCatalogMutationResult,
  OutfitGachaPort,
  OutfitPullOutcomeItem,
  OutfitPullResult,
} from './OutfitGachaPort'

function resolveRarityWithPity(
  gacha: WuxiaContentSlice['cosmeticGacha'],
  roll: number,
): { readonly rarity: OutfitRarity; readonly triggeredPity: 'none' | 'dia' | 'thien' | 'tuyet_the' } {
  if (gacha.pitySinceTuyetThe + 1 >= OUTFIT_PITY_THRESHOLDS.tuyet_the) {
    return { rarity: 'tuyet_the', triggeredPity: 'tuyet_the' }
  }
  if (gacha.pitySinceThien + 1 >= OUTFIT_PITY_THRESHOLDS.thien) {
    return { rarity: 'thien', triggeredPity: 'thien' }
  }
  if (gacha.pitySinceDia + 1 >= OUTFIT_PITY_THRESHOLDS.dia) {
    return { rarity: 'dia', triggeredPity: 'dia' }
  }

  let acc = 0
  acc += OUTFIT_DROP_RATES.tuyet_the
  if (roll < acc) return { rarity: 'tuyet_the', triggeredPity: 'none' }
  acc += OUTFIT_DROP_RATES.thien
  if (roll < acc) return { rarity: 'thien', triggeredPity: 'none' }
  acc += OUTFIT_DROP_RATES.dia
  if (roll < acc) return { rarity: 'dia', triggeredPity: 'none' }
  acc += OUTFIT_DROP_RATES.huyen
  if (roll < acc) return { rarity: 'huyen', triggeredPity: 'none' }
  return { rarity: 'pham', triggeredPity: 'none' }
}

function updatePityCounters(gacha: WuxiaContentSlice['cosmeticGacha'], rarity: OutfitRarity): void {
  gacha.totalPulls += 1
  if (rarity === 'tuyet_the') {
    gacha.pitySinceTuyetThe = 0
    gacha.pitySinceThien = 0
    gacha.pitySinceDia = 0
    return
  }
  gacha.pitySinceTuyetThe += 1
  if (rarity === 'thien') {
    gacha.pitySinceThien = 0
    gacha.pitySinceDia = 0
    return
  }
  gacha.pitySinceThien += 1
  if (rarity === 'dia') {
    gacha.pitySinceDia = 0
    return
  }
  gacha.pitySinceDia += 1
}

export class LocalOutfitGachaRpc implements OutfitGachaPort {
  pullOutfits(input: {
    readonly count: 1 | 10
    readonly nowMs: number
    readonly wuxiaSlice: WuxiaContentSlice
    readonly roll01: () => number
  }): OutfitPullResult {
    const { count, nowMs, wuxiaSlice, roll01 } = input
    if (count !== 1 && count !== 10) return { ok: false, reason: 'invalid_pull_count' }
    const gacha = wuxiaSlice.cosmeticGacha
    if (gacha.outfitTokens < count) return { ok: false, reason: 'insufficient_outfit_tokens' }

    const safeNow = Number.isFinite(nowMs) && nowMs >= 0 ? Math.trunc(nowMs) : 0
    gacha.outfitTokens -= count
    const items: OutfitPullOutcomeItem[] = []

    for (let i = 0; i < count; i += 1) {
      const r1 = Math.min(0.999999, Math.max(0, roll01()))
      const r2 = Math.min(0.999999, Math.max(0, roll01()))
      const { rarity, triggeredPity } = resolveRarityWithPity(gacha, r1)
      updatePityCounters(gacha, rarity)

      const pool = OUTFIT_GACHA_CATALOG.filter((o) => o.rarity === rarity)
      const picked = pool[Math.floor(r2 * pool.length) % pool.length] ?? OUTFIT_GACHA_CATALOG[0]!
      const wasDuplicate = gacha.ownedOutfitIds.includes(picked.outfitId)
      const silkAwarded = wasDuplicate ? picked.duplicateSilkYield : 0

      if (wasDuplicate) {
        gacha.cosmeticSilk += silkAwarded
      } else {
        gacha.ownedOutfitIds.push(picked.outfitId)
      }

      gacha.recentPulls.unshift({
        pullIndex: gacha.totalPulls,
        outfitId: picked.outfitId,
        rarity,
        wasDuplicate,
        silkAwarded,
        pulledAtMs: safeNow,
      })
      if (gacha.recentPulls.length > 50) gacha.recentPulls.length = 50
      items.push({ outfitId: picked.outfitId, rarity, wasDuplicate, silkAwarded, triggeredPity })
    }

    return { ok: true, items }
  }

  exchangeSilkForOutfit(input: {
    readonly outfitId: string
    readonly wuxiaSlice: WuxiaContentSlice
  }): OutfitCatalogMutationResult {
    const entry = OUTFITS_BY_ID.get(input.outfitId)
    if (!entry) return { ok: false, reason: 'unknown_outfit' }
    const gacha = input.wuxiaSlice.cosmeticGacha
    if (gacha.ownedOutfitIds.includes(entry.outfitId)) return { ok: false, reason: 'already_owned' }
    if (gacha.cosmeticSilk < entry.silkExchangeCost) return { ok: false, reason: 'insufficient_cosmetic_silk' }

    gacha.cosmeticSilk -= entry.silkExchangeCost
    gacha.ownedOutfitIds.push(entry.outfitId)
    return { ok: true }
  }

  equipOutfit(input: {
    readonly outfitId: string
    readonly wuxiaSlice: WuxiaContentSlice
    readonly playerSlice: PlayerSlice
  }): OutfitCatalogMutationResult {
    const entry = OUTFITS_BY_ID.get(input.outfitId)
    if (!entry) return { ok: false, reason: 'unknown_outfit' }
    const gacha = input.wuxiaSlice.cosmeticGacha
    if (!gacha.ownedOutfitIds.includes(entry.outfitId)) return { ok: false, reason: 'outfit_not_owned' }

    gacha.equippedOutfitId = entry.outfitId
    input.playerSlice.outfitId = entry.outfitId
    input.playerSlice.spritePackId = entry.spritePackId
    return { ok: true }
  }
}
