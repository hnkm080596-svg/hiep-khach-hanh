// Shared clean Wuxia reward distributor (0 complete gear drops, UTC+0 SilverLedger,
// Insight/CombatEXP/ProfessionEXP/Materials/Tokens/Silk/Titles/Passives/MarketSlots).

import type { EquipmentSlice } from '../contracts/equipment'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice } from '../contracts/saveSlices'
import type { WuxiaContentSlice, WuxiaRewardBundle } from '../contracts/wuxiaContent'
import { creditSilver } from '../economy/SilverLedger'

export interface RewardApplicationContext {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly wuxiaSlice: WuxiaContentSlice
  readonly nowMs: number
}

export function applyWuxiaRewards(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): { readonly silverCredited: number } {
  const { playerSlice, progressionSlice, equipmentSlice, economySlice, wuxiaSlice, nowMs } = ctx
  let silverCredited = 0
  if (rewards.silver && rewards.silver > 0) {
    silverCredited = creditSilver(
      equipmentSlice,
      economySlice.silverLedger,
      rewards.silver,
      'quest',
      playerSlice.realmId,
      nowMs,
    ).credited
  }
  if (rewards.insightCurrent && rewards.insightCurrent > 0) {
    playerSlice.insightCurrent += rewards.insightCurrent
    playerSlice.totalInsightGained += rewards.insightCurrent
  }
  if (rewards.combatExp && rewards.combatExp > 0) {
    playerSlice.combatExp += rewards.combatExp
  }
  if (rewards.professionExpElement && rewards.professionExp && rewards.professionExp > 0) {
    economySlice.professionExpByElement[rewards.professionExpElement] += rewards.professionExp
  }
  if (rewards.materials) {
    for (const [matId, qty] of Object.entries(rewards.materials)) {
      if (qty > 0) equipmentSlice.materials[matId] = (equipmentSlice.materials[matId] ?? 0) + qty
    }
  }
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
  if (rewards.marketSlotBonusDelta && rewards.marketSlotBonusDelta > 0) {
    economySlice.bonusConsignmentSlots = Math.min(
      5,
      economySlice.bonusConsignmentSlots + Math.trunc(rewards.marketSlotBonusDelta),
    )
  }
  return { silverCredited }
}
