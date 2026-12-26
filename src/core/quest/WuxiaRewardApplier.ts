// Shared clean Wuxia reward distributor (0 complete gear drops, UTC+0 SilverLedger,
// Insight/CombatEXP/ProfessionEXP/Materials/Titles/Passives/Scrolls + Rule A13 Sect Extensions
// including duplicateScrollFallbackReward, sectContributionDelta, sectSignatureGaugeDelta,
// npcAffinityDeltas, and sectDutyTrigger).

import type { EquipmentSlice } from '../contracts/equipment'
import type { ProfessionEconomySlice } from '../contracts/professionEconomy'
import type { ProgressionSlice } from '../contracts/progression'
import type { CombatSlice, PlayerSlice } from '../contracts/saveSlices'
import type { SectSlice } from '../contracts/sect'
import type { WuxiaContentSlice, WuxiaRewardBundle } from '../contracts/wuxiaContent'
import { creditSilver } from '../economy/SilverLedger'
import { creditMaterialWithStorageGuard, getConsumableMetaById } from '../equipment/InventoryBagCatalog'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { addSectContribution, enrollIntoSect, performActiveSectDuty } from '../sect/MartialSectSystem'
import { gainSixArtExp, type SixArtsProgressMap } from '../six-arts/SixArtsSystem'
import type { Layer0WeaponMasteries, SixArtKey } from '../stats/CompactRealmCaps'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'

export interface RewardApplicationContext {
  readonly playerSlice: PlayerSlice
  readonly progressionSlice: ProgressionSlice
  readonly equipmentSlice: EquipmentSlice
  readonly economySlice: ProfessionEconomySlice
  readonly wuxiaSlice: WuxiaContentSlice
  readonly combatSlice?: CombatSlice
  readonly sectSlice?: SectSlice
  readonly sectRegistry?: MartialSectRegistry
  readonly xinfaState?: XinfaPersistedState
  readonly ownedScrollIds?: readonly string[]
  readonly activePassiveIds?: readonly string[]
  readonly weaponMasteries?: Readonly<Layer0WeaponMasteries>
  readonly npcAffinityById?: Record<string, number>
  readonly sixArts?: SixArtsProgressMap
  readonly selfLucCanSum?: number
  readonly onSixArtExp?: (artKey: SixArtKey, exp: number) => void
  readonly onUnlockScroll?: (scrollId: string) => void
  readonly onAdjustNpcAffinity?: (npcId: string, delta: number) => void
  readonly onPerformSectDuty?: (dutyId: string, params: Record<string, unknown>) => void
  readonly nowMs: number
}

function clampAffinity0to100(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function resolveOwnedScrollSet(ctx: RewardApplicationContext): ReadonlySet<string> {
  const ids = new Set<string>()
  for (const id of ctx.ownedScrollIds ?? []) if (id) ids.add(id)
  for (const id of ctx.xinfaState?.ownedScrollIds ?? []) if (id) ids.add(id)
  return ids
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

function resolvePriorChoiceSignatureBonus(
  params: Record<string, unknown>,
  wuxiaSlice: WuxiaContentSlice,
): number {
  const raw = params.priorChoiceBonus
  if (!raw || typeof raw !== 'object') return 0
  const rec = raw as Record<string, unknown>
  const qId = typeof rec.questId === 'string' ? rec.questId : ''
  const cId = typeof rec.choiceId === 'string' ? rec.choiceId : ''
  const delta = typeof rec.delta === 'number' && Number.isFinite(rec.delta) ? rec.delta : 0
  if (!qId || !cId || delta === 0) return 0
  return wuxiaSlice.questReceipts[qId]?.branchChoiceId === cId ? delta : 0
}

function purgeActiveDietaryBuffs(ctx: RewardApplicationContext): void {
  ctx.economySlice.activeConsumableBuffs = ctx.economySlice.activeConsumableBuffs.filter((b) => {
    if (b.isAlcohol) return false
    const meta = getConsumableMetaById(b.consumableId) as { readonly isMeat?: boolean } | undefined
    return meta?.isMeat !== true
  })
}

function executeSectDutyTrigger(
  dutyId: string,
  rawParams: Readonly<Record<string, unknown>> | undefined,
  ctx: RewardApplicationContext,
): void {
  const params = rawParams ? { ...rawParams } : {}
  if (params.clearDietaryBuffs === true) {
    purgeActiveDietaryBuffs(ctx)
  }
  if (ctx.onPerformSectDuty) {
    ctx.onPerformSectDuty(dutyId, params)
    return
  }
  if (!ctx.sectSlice || !ctx.sectRegistry) return
  if (dutyId === 'enroll_into_sect') {
    // Quest claims call applyQuestEnrollment with a verified location before rewards.
    return
  }
  performActiveSectDuty({
    dutyId,
    params,
    playerSlice: ctx.playerSlice,
    progressionSlice: ctx.progressionSlice,
    sectSlice: ctx.sectSlice,
    registry: ctx.sectRegistry,
    wallNowMs: ctx.nowMs,
    ownedV3ScrollIds: [...resolveOwnedScrollSet(ctx)],
    activePassiveIds: ctx.activePassiveIds,
  })
}

export function applyQuestEnrollment(
  rawParams: Readonly<Record<string, unknown>> | undefined,
  ctx: RewardApplicationContext,
  currentZoneId: string,
): { readonly ok: boolean; readonly reason?: string } {
  const params = rawParams ?? {}
  const targetSect = params.sectId
  if (ctx.sectSlice && ctx.sectRegistry && typeof targetSect === 'string') {
    const fallbackCombat: CombatSlice = ctx.combatSlice ?? {
      equippedCombatKitId: 'vo_mon_tan_tu_kit',
      skillLevels: {},
      autoCombatEnabled: true,
      autoCastBySlot: { auto: true, special: true, agile: true, ultimate: true },
      lastHpRatio: 1,
      lastMpRatio: 1,
    }
    const enrolled = enrollIntoSect({
      playerSlice: ctx.playerSlice,
      progressionSlice: ctx.progressionSlice,
      combatSlice: fallbackCombat,
      sectSlice: ctx.sectSlice,
      registry: ctx.sectRegistry,
      sectId: targetSect,
      nowMs: ctx.nowMs,
      currentZoneId,
      ...(typeof params.branch === 'string' ? { branch: params.branch } : {}),
      ...(typeof params.initialPhatPhap === 'number'
        ? { initialStateParams: { initialPhatPhap: params.initialPhatPhap } }
        : {}),
    })
    if (!enrolled.ok) return enrolled
    const totalSigDelta =
      (typeof params.initialSignatureDelta === 'number' ? params.initialSignatureDelta : 0) +
      resolvePriorChoiceSignatureBonus(params, ctx.wuxiaSlice)
    if (totalSigDelta !== 0) {
      performActiveSectDuty({
        dutyId: 'adjust_signature_gauge',
        params: { delta: totalSigDelta },
        playerSlice: ctx.playerSlice,
        progressionSlice: ctx.progressionSlice,
        sectSlice: ctx.sectSlice,
        registry: ctx.sectRegistry,
        wallNowMs: ctx.nowMs,
        ownedV3ScrollIds: [...resolveOwnedScrollSet(ctx)],
        activePassiveIds: ctx.activePassiveIds,
      })
    }
    return enrolled
  }
  return { ok: false, reason: 'sect_requirement_unmet' }
}

function applyScrollOrDuplicateFallback(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): { readonly duplicateScrollFallbackApplied: boolean; readonly contributionRefunded: number } {
  const scrollId = rewards.unlockScrollId
  if (!scrollId) return { duplicateScrollFallbackApplied: false, contributionRefunded: 0 }
  const alreadyOwned = resolveOwnedScrollSet(ctx).has(scrollId)
  if (alreadyOwned && rewards.duplicateScrollFallbackReward) {
    const fb = rewards.duplicateScrollFallbackReward
    let contributionRefunded = 0
    if (fb.sectContributionRefund && fb.sectContributionRefund > 0 && ctx.sectSlice?.activeSectId) {
      addSectContribution(ctx.sectSlice, fb.sectContributionRefund)
      contributionRefunded = Math.round(fb.sectContributionRefund)
    }
    if (fb.insightCurrent && fb.insightCurrent > 0) {
      ctx.playerSlice.insightCurrent += fb.insightCurrent
      ctx.playerSlice.totalInsightGained += fb.insightCurrent
    }
    if (fb.combatExp && fb.combatExp > 0) {
      ctx.playerSlice.combatExp += fb.combatExp
    }
    return { duplicateScrollFallbackApplied: true, contributionRefunded }
  }
  if (!alreadyOwned) {
    if (ctx.onUnlockScroll) {
      ctx.onUnlockScroll(scrollId)
    } else if (ctx.xinfaState && !ctx.xinfaState.ownedScrollIds.includes(scrollId)) {
      ctx.xinfaState.ownedScrollIds.push(scrollId)
    }
  }
  return { duplicateScrollFallbackApplied: false, contributionRefunded: 0 }
}

function applySectAndAffinityExtensions(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): number {
  let contributionAdded = 0
  if (rewards.sectDutyTrigger) {
    executeSectDutyTrigger(rewards.sectDutyTrigger.dutyId, rewards.sectDutyTrigger.params, ctx)
  }
  if (rewards.sectContributionDelta && rewards.sectContributionDelta > 0 && ctx.sectSlice?.activeSectId) {
    addSectContribution(ctx.sectSlice, rewards.sectContributionDelta)
    contributionAdded += Math.round(rewards.sectContributionDelta)
  }
  if (rewards.sectSignatureGaugeDelta && rewards.sectSignatureGaugeDelta !== 0) {
    executeSectDutyTrigger('adjust_signature_gauge', { delta: rewards.sectSignatureGaugeDelta }, ctx)
  }
  if (rewards.npcAffinityDeltas) {
    for (const [npcId, delta] of Object.entries(rewards.npcAffinityDeltas)) {
      if (!npcId || typeof delta !== 'number' || !Number.isFinite(delta) || delta === 0) continue
      if (ctx.npcAffinityById) {
        ctx.npcAffinityById[npcId] = clampAffinity0to100((ctx.npcAffinityById[npcId] ?? 0) + delta)
      }
      ctx.onAdjustNpcAffinity?.(npcId, delta)
    }
  }
  return contributionAdded
}

function applyCosmeticAndUnlockRewards(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
): { readonly duplicateScrollFallbackApplied: boolean; readonly contributionRefunded: number } {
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
  if (rewards.marketSlotBonusDelta && rewards.marketSlotBonusDelta > 0) {
    economySlice.bonusConsignmentSlots = Math.min(
      5,
      economySlice.bonusConsignmentSlots + Math.trunc(rewards.marketSlotBonusDelta),
    )
  }
  return applyScrollOrDuplicateFallback(rewards, ctx)
}

export interface WuxiaRewardApplyOptions {
  readonly bypassDailySilverCap?: boolean
}

export interface WuxiaRewardApplyResult {
  readonly silverCredited: number
  readonly duplicateScrollFallbackApplied: boolean
  readonly sectContributionAdded: number
}

export function applyWuxiaRewards(
  rewards: WuxiaRewardBundle,
  ctx: RewardApplicationContext,
  options?: WuxiaRewardApplyOptions,
): WuxiaRewardApplyResult {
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
        creditMaterialWithStorageGuard(equipmentSlice, matId, qty, { economySlice, nowMs })
      }
    }
  }
  const baseContribution = applySectAndAffinityExtensions(rewards, ctx)
  const scrollRes = applyCosmeticAndUnlockRewards(rewards, ctx)
  return {
    silverCredited,
    duplicateScrollFallbackApplied: scrollRes.duplicateScrollFallbackApplied,
    sectContributionAdded: baseContribution + scrollRes.contributionRefunded,
  }
}
