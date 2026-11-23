// Authoritative Cao Vo Achievement Evaluator, Receipt-Guarded Claims, and Title Equiper.
// Evaluates realms, 5 professions, Natal Weapon, sects (0 sectId hardcoding), relays, market, and quests.

import type { EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { WuxiaContentSlice, WuxiaRewardBundle } from '../contracts/wuxiaContent'
import { getRealmTierIndex } from '../foundation/realm'
import { applyWuxiaRewards } from '../quest/WuxiaRewardApplier'

export interface AchievementEvalContext {
  readonly playerSlice: PlayerSlice
  readonly worldSlice: WorldSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly sectSlice: SectSlice
  readonly natalWeaponSlice: NatalWeaponSlice
  readonly economySlice: ProfessionEconomySlice
  readonly wuxiaSlice: WuxiaContentSlice
  readonly nowMs: number
}

export interface WuxiaAchievementDef {
  readonly achievementId: string
  readonly category: 'realm' | 'profession' | 'natal_weapon' | 'sect' | 'exploration' | 'economy' | 'quest'
  readonly nameKey: string
  readonly descriptionKey: string
  readonly targetCount: number
  readonly rewards: WuxiaRewardBundle
  readonly getProgress: (ctx: AchievementEvalContext) => number
}

export interface AchievementStatusEntry {
  readonly achievementId: string
  readonly category: WuxiaAchievementDef['category']
  readonly nameKey: string
  readonly descriptionKey: string
  readonly progress: number
  readonly targetCount: number
  readonly unlocked: boolean
  readonly claimed: boolean
  readonly rewards: WuxiaRewardBundle
}

export const WUXIA_ACHIEVEMENTS: readonly WuxiaAchievementDef[] = [
  {
    achievementId: 'ach_realm_innate',
    category: 'realm',
    nameKey: 'achievements.ach_realm_innate.name',
    descriptionKey: 'achievements.ach_realm_innate.desc',
    targetCount: 1,
    rewards: { silver: 100, outfitTokens: 1, titleId: 'title_thanh_tu_tien_thien' },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 1 ? 1 : 0),
  },
  {
    achievementId: 'ach_realm_grandmaster',
    category: 'realm',
    nameKey: 'achievements.ach_realm_grandmaster.name',
    descriptionKey: 'achievements.ach_realm_grandmaster.desc',
    targetCount: 1,
    rewards: { silver: 250, outfitTokens: 2, marketSlotBonusDelta: 1 },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 2 ? 1 : 0),
  },
  {
    achievementId: 'ach_realm_great_grandmaster',
    category: 'realm',
    nameKey: 'achievements.ach_realm_great_grandmaster.name',
    descriptionKey: 'achievements.ach_realm_great_grandmaster.desc',
    targetCount: 1,
    rewards: { silver: 500, outfitTokens: 3, titleId: 'title_cao_vo_dai_tong_su' },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 3 ? 1 : 0),
  },
  {
    achievementId: 'ach_relay_pioneer',
    category: 'exploration',
    nameKey: 'achievements.ach_relay_pioneer.name',
    descriptionKey: 'achievements.ach_relay_pioneer.desc',
    targetCount: 2,
    rewards: { silver: 80, cosmeticSilk: 20 },
    getProgress: (c) => c.worldSlice.unlockedRelayStationIds.length,
  },
  {
    achievementId: 'ach_relay_explorer',
    category: 'exploration',
    nameKey: 'achievements.ach_relay_explorer.name',
    descriptionKey: 'achievements.ach_relay_explorer.desc',
    targetCount: 4,
    rewards: { silver: 160, outfitTokens: 1, marketSlotBonusDelta: 1 },
    getProgress: (c) => c.worldSlice.unlockedRelayStationIds.length,
  },
  {
    achievementId: 'ach_prof_level_2',
    category: 'profession',
    nameKey: 'achievements.ach_prof_level_2.name',
    descriptionKey: 'achievements.ach_prof_level_2.desc',
    targetCount: 2,
    rewards: { cosmeticSilk: 25, outfitTokens: 1 },
    getProgress: (c) => Math.max(...Object.values(c.economySlice.professionLevels)),
  },
  {
    achievementId: 'ach_prof_five_crafts',
    category: 'profession',
    nameKey: 'achievements.ach_prof_five_crafts.name',
    descriptionKey: 'achievements.ach_prof_five_crafts.desc',
    targetCount: 5,
    rewards: { silver: 120, marketSlotBonusDelta: 1 },
    getProgress: (c) =>
      Object.values(c.natalWeaponSlice.telemetry.professionCraftsByElement).reduce((a, b) => a + b, 0),
  },
  {
    achievementId: 'ach_natal_stage_3',
    category: 'natal_weapon',
    nameKey: 'achievements.ach_natal_stage_3.name',
    descriptionKey: 'achievements.ach_natal_stage_3.desc',
    targetCount: 3,
    rewards: { outfitTokens: 2, titleId: 'title_than_binh_ho_chu' },
    getProgress: (c) => c.natalWeaponSlice.stage,
  },
  {
    achievementId: 'ach_natal_mingji',
    category: 'natal_weapon',
    nameKey: 'achievements.ach_natal_mingji.name',
    descriptionKey: 'achievements.ach_natal_mingji.desc',
    targetCount: 1,
    rewards: { cosmeticSilk: 50, outfitTokens: 1 },
    getProgress: (c) => (c.natalWeaponSlice.inscribedCharacterId !== null ? 1 : 0),
  },
  {
    achievementId: 'ach_sect_disciple',
    category: 'sect',
    nameKey: 'achievements.ach_sect_disciple.name',
    descriptionKey: 'achievements.ach_sect_disciple.desc',
    targetCount: 1,
    rewards: { silver: 90, outfitTokens: 1 },
    getProgress: (c) => (c.sectSlice.activeSectId !== null || c.sectSlice.betrayalRecords.length > 0 ? 1 : 0),
  },
  {
    achievementId: 'ach_market_merchant',
    category: 'economy',
    nameKey: 'achievements.ach_market_merchant.name',
    descriptionKey: 'achievements.ach_market_merchant.desc',
    targetCount: 100,
    rewards: { silver: 100, marketSlotBonusDelta: 2, titleId: 'title_gian_thuong_ky_gui' },
    getProgress: (c) => Math.trunc(c.economySlice.silverLedger.lifetimeMarketEarned),
  },
  {
    achievementId: 'ach_quest_chronicle',
    category: 'quest',
    nameKey: 'achievements.ach_quest_chronicle.name',
    descriptionKey: 'achievements.ach_quest_chronicle.desc',
    targetCount: 3,
    rewards: { silver: 120, outfitTokens: 1, cosmeticSilk: 20 },
    getProgress: (c) => Object.keys(c.wuxiaSlice.questReceipts).length,
  },
  {
    achievementId: 'ach_combat_slayer',
    category: 'natal_weapon',
    nameKey: 'achievements.ach_combat_slayer.name',
    descriptionKey: 'achievements.ach_combat_slayer.desc',
    targetCount: 10,
    rewards: { combatExp: 150, outfitTokens: 1 },
    getProgress: (c) => c.natalWeaponSlice.telemetry.killsTotal,
  },
]

const ACHIEVEMENTS_BY_ID = new Map(WUXIA_ACHIEVEMENTS.map((a) => [a.achievementId, a]))

export function evaluateAchievementStatuses(ctx: AchievementEvalContext): readonly AchievementStatusEntry[] {
  return WUXIA_ACHIEVEMENTS.map((def) => {
    const progress = Math.min(def.targetCount, Math.max(0, def.getProgress(ctx)))
    const claimed = Object.prototype.hasOwnProperty.call(ctx.wuxiaSlice.achievementReceipts, def.achievementId)
    return {
      achievementId: def.achievementId,
      category: def.category,
      nameKey: def.nameKey,
      descriptionKey: def.descriptionKey,
      progress,
      targetCount: def.targetCount,
      unlocked: progress >= def.targetCount,
      claimed,
      rewards: def.rewards,
    }
  })
}

export function claimAchievement(
  achievementId: string,
  ctx: AchievementEvalContext,
): { readonly ok: boolean; readonly reason?: 'unknown_achievement' | 'already_claimed' | 'achievement_locked' } {
  const def = ACHIEVEMENTS_BY_ID.get(achievementId)
  if (!def) return { ok: false, reason: 'unknown_achievement' }
  if (Object.prototype.hasOwnProperty.call(ctx.wuxiaSlice.achievementReceipts, achievementId)) {
    return { ok: false, reason: 'already_claimed' }
  }
  const progress = def.getProgress(ctx)
  if (progress < def.targetCount) {
    return { ok: false, reason: 'achievement_locked' }
  }

  const safeNow = Number.isFinite(ctx.nowMs) && ctx.nowMs >= 0 ? Math.trunc(ctx.nowMs) : 0
  ctx.wuxiaSlice.achievementReceipts[achievementId] = safeNow
  applyWuxiaRewards(def.rewards, ctx)
  return { ok: true }
}

export function equipPlayerTitle(
  wuxiaSlice: WuxiaContentSlice,
  titleId: string | null,
): { readonly ok: boolean; readonly reason?: 'title_not_unlocked' } {
  if (titleId !== null && !wuxiaSlice.unlockedTitleIds.includes(titleId)) {
    return { ok: false, reason: 'title_not_unlocked' }
  }
  wuxiaSlice.equippedTitleId = titleId
  return { ok: true }
}
