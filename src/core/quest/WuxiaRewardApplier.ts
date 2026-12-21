// Shared clean Wuxia reward distributor (0 complete gear drops, UTC+0 SilverLedger,
// Insight/CombatEXP/ProfessionEXP/Materials/Tokens/Silk/Titles/Passives/MarketSlots).

import type { EquipmentSlice } from '../contracts/equipment'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { WuxiaContentSlice, WuxiaRewardBundle } from '../contracts/wuxiaContent'
import { creditSilver } from '../economy/SilverLedger'
import { creditMaterialWithStorageGuard } from '../equipment/InventoryBagCatalog'
import { gainSixArtExp, type SixArtsProgressMap } from '../six-arts/SixArtsSystem'
import type { SixArtKey } from '../stats/CompactRealmCaps'

export interface RewardApplicationContext {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly wuxiaSlice: WuxiaContentSlice
  readonly sixArts?: SixArtsProgressMap
  readonly selfLucCanSum?: number
  readonly onSixArtExp?: (artKey: SixArtKey, exp: number) => void
  readonly onUnlockScroll?: (scrollId: string) => void
  readonly nowMs: number
}

function applyProfessionOrSixArtReward(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): void {
  if (rewards.professionExpElement && rewards.professionExp && rewards.professionExp > 0) {
    ctx.economySlice.professionExpByElement[rewards.professionExpElement] += rewards.professionExp
  }
  if (!rewards.sixArtExpKey || !rewards.sixArtExp || rewards.sixArtExp <= 0) return
  if (ctx.onSixArtExp) {
    ctx.onSixArtExp(rewards.sixArtExpKey, rewards.sixArtExp)
  } else if (ctx.sixArts) {
    gainSixArtExp({
      sixArts: ctx.sixArts,
      artKey: rewards.sixArtExpKey,
      baseExp: rewards.sixArtExp,
    })
  }
}

function applyCosmeticAndUnlockRewards(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): void {
  const { progressionSlice, economySlice, wuxiaSlice } = ctx
  if (rewards.outfitTokens && rewards.outfitTokens > 0) {
    wuxiaSlice.cosmeticGacha.outfitTokens += Math.trunc(rewards.outfitTokens)
  }
  if (rewards.cosmeticSilk && rewards.cosmeticSilk > 0) {
    wuxiaSlice.cosmeticGacha.cosmeticSilk += Math.trunc(rewards.cosmeticSilk)
  }
  if (rewards.titleId && !wuxiaSlice.unlockedTitleIds.includes(rewards.titleId)) {
    wuxiaSlice.unlockedTitleIds.push(rewards.titleId)
  }
  if (rewards.passiveId && !progressionSlice.unlockedPassiveIds.includes(rewards.passiveId)) {
    progressionSlice.unlockedPassiveIds.push(rewards.passiveId)
  }
  if (rewards.unlockScrollId) {
    ctx.onUnlockScroll?.(rewards.unlockScrollId)
  }
  if (rewards.marketSlotBonusDelta && rewards.marketSlotBonusDelta > 0) {
    economySlice.bonusConsignmentSlots = Math.min(
      5,
      economySlice.bonusConsignmentSlots + Math.trunc(rewards.marketSlotBonusDelta),
    )
  }
}

export interface WuxiaRewardApplyOptions {
  readonly bypassDailySilverCap?: boolean
}

export function applyWuxiaRewards(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
  options?: WuxiaRewardApplyOptions,
): { readonly silverCredited: number } {
  const { playerSlice, equipmentSlice, economySlice, nowMs } = ctx
  let silverCredited = 0
  if (rewards.silver && rewards.silver > 0) {
    silverCredited = creditSilver(
      equipmentSlice,
      economySlice.silverLedger,
      rewards.silver,
      'quest',
      ctx.selfLucCanSum ?? 0,
      nowMs,
      { bypassDailyCap: options?.bypassDailySilverCap === true },
    ).credited
  }
  if (rewards.insightCurrent && rewards.insightCurrent > 0) {
    playerSlice.insightCurrent += rewards.insightCurrent
    playerSlice.totalInsightGained += rewards.insightCurrent
  }
  if (rewards.combatExp && rewards.combatExp > 0) {
    playerSlice.combatExp += rewards.combatExp
  }
  applyProfessionOrSixArtReward(rewards, ctx)
  if (rewards.materials) {
    for (const [matId, qty] of Object.entries(rewards.materials)) {
      if (qty > 0) {
        creditMaterialWithStorageGuard(equipmentSlice, matId, qty, {
          economySlice,
          nowMs,
        })
      }
    }
  }
  applyCosmeticAndUnlockRewards(rewards, ctx)
  return { silverCredited }
}
