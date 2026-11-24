// Authoritative M5 Wuxia Quests, Random Encounters, Achievements, Titles, and Outfit Gacha
// orchestration actions for SessionCoordinator. Keeps SessionCoordinator thin (< 400 LOC).

import { OUTFIT_GACHA_CATALOG } from '../../data/cosmetics/outfitGachaCatalog'
import { WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import {
  claimAchievement,
  equipPlayerTitle,
  evaluateAchievementStatuses,
  type AchievementEvalContext,
  type AchievementStatusEntry,
} from '../achievement/AchievementSystem'
import type { OutfitCatalogEntry, WuxiaContentSlice, WuxiaQuestDef } from '../contracts/wuxiaContent'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import { LocalOutfitGachaRpc } from '../cosmetic/LocalOutfitGachaRpc'
import { resolveActiveRandomEncounter, syncRandomEncounterWindow, triggerOnlineRandomEncounter } from '../quest/RandomEncounterDirector'
import { syncRecurringSchedule } from '../quest/RecurringSchedule'
import {
  acceptWuxiaQuest,
  advanceWuxiaQuestProgress,
  claimWuxiaQuest,
  createDefaultWuxiaContentSlice,
} from '../quest/WuxiaQuestSystem'
import type { RewardApplicationContext } from '../quest/WuxiaRewardApplier'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export type M5ActionCommand =
  | { readonly kind: 'quest_accept'; readonly questId: string }
  | { readonly kind: 'quest_advance'; readonly questId: string; readonly delta?: number; readonly branchId?: string }
  | { readonly kind: 'quest_claim'; readonly questId: string; readonly branchId?: string }
  | {
      readonly kind: 'encounter_trigger_online'
      readonly activitySource?: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival'
    }
  | { readonly kind: 'encounter_resolve'; readonly action: 'claim' | 'dismiss' }
  | { readonly kind: 'achievement_claim'; readonly achievementId: string }
  | { readonly kind: 'title_equip'; readonly titleId: string | null }
  | { readonly kind: 'gacha_pull'; readonly count: 1 | 10 }
  | { readonly kind: 'gacha_exchange_silk'; readonly outfitId: string }
  | { readonly kind: 'outfit_equip'; readonly outfitId: string }

export interface M5UiSnapshot {
  readonly wuxiaContent: WuxiaContentSlice
  readonly achievements: readonly AchievementStatusEntry[]
  readonly availableQuests: readonly WuxiaQuestDef[]
  readonly outfitCatalog: readonly OutfitCatalogEntry[]
}

export interface M5ActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly details?: Record<string, unknown>
}

const DEFAULT_OUTFIT_GACHA_RPC = new LocalOutfitGachaRpc()

export function ensureM5SlicePresent(slices: SaveV1SlicesBundle, nowMs = 0): WuxiaContentSlice {
  if (!slices.wuxiaContent) slices.wuxiaContent = createDefaultWuxiaContentSlice(nowMs)
  return slices.wuxiaContent
}

function buildEvalContext(slices: SaveV1SlicesBundle, nowMs: number): AchievementEvalContext & RewardApplicationContext {
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const sectSlice = ensureSectSlicePresent(slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  return {
    playerSlice: slices.player,
    worldSlice: slices.world,
    progressionSlice: progression,
    equipmentSlice: equipment,
    sectSlice,
    natalWeaponSlice: natalWeapon,
    economySlice: professionEconomy,
    wuxiaSlice,
    nowMs,
  }
}

export function execGetM5Snapshot(slices: SaveV1SlicesBundle, nowMs: number): M5UiSnapshot {
  const ctx = buildEvalContext(slices, nowMs)
  syncRecurringSchedule(ctx.wuxiaSlice.recurringSchedule, nowMs)
  syncRandomEncounterWindow(ctx.wuxiaSlice, nowMs)
  return structuredClone({
    wuxiaContent: ctx.wuxiaSlice,
    achievements: evaluateAchievementStatuses(ctx),
    availableQuests: WUXIA_QUEST_CATALOG,
    outfitCatalog: OUTFIT_GACHA_CATALOG,
  })
}

function handleQuestOrEncounterCmd(
  cmd: Extract<
    M5ActionCommand,
    { readonly kind: 'quest_accept' | 'quest_advance' | 'quest_claim' | 'encounter_trigger_online' | 'encounter_resolve' }
  >,
  slices: SaveV1SlicesBundle,
  ctx: AchievementEvalContext,
  nowMs: number,
  roll01: () => number,
): M5ActionResult {
  if (cmd.kind === 'quest_accept') {
    const res = acceptWuxiaQuest({
      questId: cmd.questId,
      nowMs,
      rewardCtx: ctx,
      activeSectId: ctx.sectSlice.activeSectId,
    })
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'quest_advance') {
    const res = advanceWuxiaQuestProgress({
      wuxiaSlice: ctx.wuxiaSlice,
      questId: cmd.questId,
      delta: cmd.delta,
      branchId: cmd.branchId,
    })
    return { ok: res.ok, reason: res.reason, details: { readyToClaim: res.readyToClaim } }
  }
  if (cmd.kind === 'quest_claim') {
    const res = claimWuxiaQuest({
      questId: cmd.questId,
      branchId: cmd.branchId,
      currentZoneId: slices.world.currentZoneId,
      rewardCtx: ctx,
    })
    return { ok: res.ok, reason: res.reason, details: { silverCredited: res.silverCredited ?? 0 } }
  }
  if (cmd.kind === 'encounter_trigger_online') {
    const res = triggerOnlineRandomEncounter({
      wuxiaSlice: ctx.wuxiaSlice,
      nowMs,
      activitySource: cmd.activitySource ?? 'combat_or_profession',
      roll01,
      fortune: ctx.playerSlice.jianghu?.fortune ?? 0,
    })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.encounterId ? { encounterId: res.encounterId, tier: res.tier, expiresAtMs: res.expiresAtMs } : undefined,
    }
  }
  const res = resolveActiveRandomEncounter({ action: cmd.action, rewardCtx: ctx })
  return { ok: res.ok, reason: res.reason, details: res.encounterId ? { encounterId: res.encounterId } : undefined }
}

function handleAchievementOrCosmeticCmd(
  cmd: Extract<
    M5ActionCommand,
    { readonly kind: 'achievement_claim' | 'title_equip' | 'gacha_pull' | 'gacha_exchange_silk' | 'outfit_equip' }
  >,
  ctx: AchievementEvalContext,
  nowMs: number,
  roll01: () => number,
): M5ActionResult {
  if (cmd.kind === 'achievement_claim') {
    const res = claimAchievement(cmd.achievementId, ctx)
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'title_equip') {
    const res = equipPlayerTitle(ctx.wuxiaSlice, cmd.titleId)
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'gacha_pull') {
    const res = DEFAULT_OUTFIT_GACHA_RPC.pullOutfits({
      count: cmd.count,
      nowMs,
      wuxiaSlice: ctx.wuxiaSlice,
      roll01,
    })
    return { ok: res.ok, reason: res.reason, details: res.items ? { items: res.items } : undefined }
  }
  if (cmd.kind === 'gacha_exchange_silk') {
    const res = DEFAULT_OUTFIT_GACHA_RPC.exchangeSilkForOutfit({
      outfitId: cmd.outfitId,
      wuxiaSlice: ctx.wuxiaSlice,
    })
    return { ok: res.ok, reason: res.reason }
  }
  const res = DEFAULT_OUTFIT_GACHA_RPC.equipOutfit({
    outfitId: cmd.outfitId,
    wuxiaSlice: ctx.wuxiaSlice,
    playerSlice: ctx.playerSlice,
  })
  return { ok: res.ok, reason: res.reason }
}

export function execPerformM5Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly cmd: M5ActionCommand
  readonly nowMs: number
  readonly roll01?: () => number
}): M5ActionResult {
  const ctx = buildEvalContext(input.slices, input.nowMs)
  const roll01 = input.roll01 ?? Math.random
  const cmd = input.cmd
  if (
    cmd.kind === 'quest_accept' ||
    cmd.kind === 'quest_advance' ||
    cmd.kind === 'quest_claim' ||
    cmd.kind === 'encounter_trigger_online' ||
    cmd.kind === 'encounter_resolve'
  ) {
    return handleQuestOrEncounterCmd(cmd, input.slices, ctx, input.nowMs, roll01)
  }
  return handleAchievementOrCosmeticCmd(cmd, ctx, input.nowMs, roll01)
}
