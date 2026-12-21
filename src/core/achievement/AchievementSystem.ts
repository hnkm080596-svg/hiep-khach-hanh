// Authoritative Cao Vo Achievement Evaluator, Receipt-Guarded Claims, and Title Equiper.
// Evaluates realms, professions, gear/combat milestones, sects (0 sectId hardcoding), relays, market, and quests.

import type { EquipmentSlice } from '../contracts/equipment'
import type { NatalWeaponSlice } from '../contracts/natalWeapon'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { PlayerSlice, WorldSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { WuxiaContentSlice, WuxiaRewardBundle } from '../contracts/wuxiaContent'
import type { SixArtsProgressMap } from '../six-arts/SixArtsSystem'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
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
  readonly sixArts?: Readonly<SixArtsProgressMap>
  readonly xinfaState?: XinfaPersistedState
  readonly nowMs: number
}

function countTotalXinfaNodeLevels(xinfaState?: XinfaPersistedState): number {
  if (!xinfaState) return 0
  let total = 0
  for (const graph of Object.values(xinfaState.scrollGraphsById)) {
    for (const lv of Object.values(graph.nodeLevels ?? {})) {
      if (typeof lv === 'number' && lv > 0) total += Math.floor(lv)
    }
  }
  return total
}

function getMaxSixArtScore(sixArts?: Readonly<SixArtsProgressMap>): number {
  if (!sixArts) return 0
  let maxScore = 0
  for (const entry of Object.values(sixArts)) {
    if (entry && entry.score > maxScore) maxScore = entry.score
  }
  return Math.floor(maxScore)
}

export interface WuxiaAchievementDef {
  readonly achievementId: string
  readonly category: 'realm' | 'profession' | 'combat' | 'sect' | 'exploration' | 'economy' | 'quest'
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
    rewards: { silver: 150, insightCurrent: 120, titleId: 'title_thanh_tu_tien_thien' },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 1 ? 1 : 0),
  },
  {
    achievementId: 'ach_realm_grandmaster',
    category: 'realm',
    nameKey: 'achievements.ach_realm_grandmaster.name',
    descriptionKey: 'achievements.ach_realm_grandmaster.desc',
    targetCount: 1,
    rewards: { silver: 350, insightCurrent: 260, marketSlotBonusDelta: 1 },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 2 ? 1 : 0),
  },
  {
    achievementId: 'ach_realm_great_grandmaster',
    category: 'realm',
    nameKey: 'achievements.ach_realm_great_grandmaster.name',
    descriptionKey: 'achievements.ach_realm_great_grandmaster.desc',
    targetCount: 1,
    rewards: { silver: 700, insightCurrent: 500, titleId: 'title_cao_vo_dai_tong_su' },
    getProgress: (c) => (getRealmTierIndex(c.playerSlice.realmId) >= 3 ? 1 : 0),
  },
  {
    achievementId: 'ach_relay_pioneer',
    category: 'exploration',
    nameKey: 'achievements.ach_relay_pioneer.name',
    descriptionKey: 'achievements.ach_relay_pioneer.desc',
    targetCount: 2,
    rewards: { silver: 120, insightCurrent: 80 },
    getProgress: (c) => c.worldSlice.unlockedRelayStationIds.length,
  },
  {
    achievementId: 'ach_relay_explorer',
    category: 'exploration',
    nameKey: 'achievements.ach_relay_explorer.name',
    descriptionKey: 'achievements.ach_relay_explorer.desc',
    targetCount: 4,
    rewards: { silver: 220, insightCurrent: 160, marketSlotBonusDelta: 1 },
    getProgress: (c) => c.worldSlice.unlockedRelayStationIds.length,
  },
  {
    achievementId: 'ach_six_arts_adept',
    category: 'profession',
    nameKey: 'achievements.ach_six_arts_adept.name',
    descriptionKey: 'achievements.ach_six_arts_adept.desc',
    targetCount: 10,
    rewards: { silver: 180, insightCurrent: 150 },
    getProgress: (c) => getMaxSixArtScore(c.sixArts),
  },
  {
    achievementId: 'ach_xinfa_nodes_5',
    category: 'combat',
    nameKey: 'achievements.ach_xinfa_nodes_5.name',
    descriptionKey: 'achievements.ach_xinfa_nodes_5.desc',
    targetCount: 5,
    rewards: { silver: 150, insightCurrent: 120, marketSlotBonusDelta: 1 },
    getProgress: (c) => countTotalXinfaNodeLevels(c.xinfaState),
  },
  {
    achievementId: 'ach_gear_temper_3',
    category: 'combat',
    nameKey: 'achievements.ach_gear_temper_3.name',
    descriptionKey: 'achievements.ach_gear_temper_3.desc',
    targetCount: 3,
    rewards: { silver: 180, combatExp: 200, titleId: 'title_bach_luyen_vo_gia' },
    getProgress: (c) => Math.max(0, ...Object.values(c.equipmentSlice.slotEnhanceLevels)),
  },
  {
    achievementId: 'ach_sect_disciple',
    category: 'sect',
    nameKey: 'achievements.ach_sect_disciple.name',
    descriptionKey: 'achievements.ach_sect_disciple.desc',
    targetCount: 1,
    rewards: { silver: 140, insightCurrent: 100 },
    getProgress: (c) => (c.sectSlice.activeSectId !== null || c.sectSlice.betrayalRecords.length > 0 ? 1 : 0),
  },
  {
    achievementId: 'ach_market_merchant',
    category: 'economy',
    nameKey: 'achievements.ach_market_merchant.name',
    descriptionKey: 'achievements.ach_market_merchant.desc',
    targetCount: 100,
    rewards: { silver: 100, marketSlotBonusDelta: 2, titleId: 'title_gian_thuong_ky_gui' },
    getProgress: (c) =>
      Math.trunc(
        (c.economySlice.silverLedger.lifetimeMarketEarned ?? 0) +
          (c.economySlice.silverLedger.lifetimeMerchantSpent ?? 0),
      ),
  },
  {
    achievementId: 'ach_quest_chronicle',
    category: 'quest',
    nameKey: 'achievements.ach_quest_chronicle.name',
    descriptionKey: 'achievements.ach_quest_chronicle.desc',
    targetCount: 3,
    rewards: { silver: 180, insightCurrent: 140 },
    getProgress: (c) => {
      const receipts = Object.keys(c.wuxiaSlice.questReceipts).length
      const dailyTotal = Math.max(
        c.wuxiaSlice.recurringSchedule.lifetimeDailyClaimedCount ?? 0,
        c.wuxiaSlice.recurringSchedule.claimedDailyIds.length,
      )
      const weeklyTotal = Math.max(
        c.wuxiaSlice.recurringSchedule.lifetimeWeeklyClaimedCount ?? 0,
        c.wuxiaSlice.recurringSchedule.claimedWeeklyIds.length,
      )
      const commonEncTotal = Math.max(
        c.wuxiaSlice.randomEncounters.lifetimeCommonClaimedCount ?? 0,
        c.wuxiaSlice.randomEncounters.commonClaimedToday,
      )
      return receipts + dailyTotal + weeklyTotal + commonEncTotal
    },
  },
  {
    achievementId: 'ach_combat_slayer',
    category: 'combat',
    nameKey: 'achievements.ach_combat_slayer.name',
    descriptionKey: 'achievements.ach_combat_slayer.desc',
    targetCount: 10,
    rewards: { silver: 100, combatExp: 260 },
    getProgress: (c) => {
      let worldKills = 0
      for (const val of Object.values(c.worldSlice.spawnKillCounts ?? {})) {
        if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
          worldKills += Math.trunc(val)
        }
      }
      return Math.max(worldKills, c.natalWeaponSlice?.telemetry?.killsTotal ?? 0)
    },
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
