// Authoritative M5 Wuxia Quests, Random Encounters, Achievements, Titles, and Outfit Gacha
// orchestration actions for SessionCoordinator. Keeps SessionCoordinator thin (< 400 LOC).

import { OUTFIT_GACHA_CATALOG } from '../../data/cosmetics/outfitGachaCatalog'
import { WUXIA_LIVE_QUEST_CATALOG, WUXIA_QUEST_CATALOG } from '../../data/quests/wuxiaQuestCatalog'
import {
  claimAchievement,
  equipPlayerTitle,
  evaluateAchievementStatuses,
  type AchievementEvalContext,
  type AchievementStatusEntry,
} from '../achievement/AchievementSystem'
import type {
  OutfitCatalogEntry,
  ServerWideEncounterSnapshot,
  WuxiaContentSlice,
  WuxiaQuestDef,
} from '../contracts/wuxiaContent'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import { KY_NGO_EXCLUSIVE_SCROLL_IDS } from '../ky-ngo/KyNgoContracts'
import { MING_JI_MODULE_ID } from '../mingji/MingJiModule'
import { resolveMingJiUtilityBonuses, type MingJiPersistedState } from '../mingji/MingJiSystem'
import {
  resolveActiveRandomEncounter,
  syncRandomEncounterWindow,
  triggerOnlineRandomEncounter,
  triggerScheduledRandomEncounter,
} from '../quest/RandomEncounterDirector'
import type { ScheduleTimeOverride } from '../world/WorldScheduleSystem'
import { syncRecurringSchedule } from '../quest/RecurringSchedule'
import { claimServerWideEncounter, evaluateServerWideEncounterSchedule } from '../quest/ServerWideEncounterScheduler'
import {
  acceptWuxiaQuest,
  advanceWuxiaQuestProgress,
  claimWuxiaQuest,
  createDefaultWuxiaContentSlice,
  ensureActiveRecurringQuests,
  selectWuxiaQuestBranch,
  syncSixArtsQuestProgress,
} from '../quest/WuxiaQuestSystem'
import { applyWuxiaRewards, type RewardApplicationContext } from '../quest/WuxiaRewardApplier'
import { isWithinInitialKyNgoGrace, resolveSessionWorldMode } from './SessionCoordinatorKyNgoHelper'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'
import type { XinfaPersistedState } from '../xinfa/XinfaContracts'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import type { MartialSectRegistry } from '../sect/MartialSectRegistry'
import { createInitialWeaponMasteries } from '../stats/CompactRealmCaps'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { XINFA_MODULE_ID } from '../xinfa/XinfaModule'
import { ensureM2SlicesPresent } from './SessionM2Actions'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { currentSectQuestStep, handleSectQuestWorldCommand, listSectQuestWorldEntries, type SectQuestWorldEntry } from './SessionSectQuestWorld'
import { ensureM4SlicesPresent } from './SessionM4Actions'

export const NHAN_DU_CHEST_THRESHOLDS = [25, 50, 75, 100] as const
export type NhanDuChestThreshold = (typeof NHAN_DU_CHEST_THRESHOLDS)[number]

export const NHAN_DU_CHEST_REWARDS: Readonly<Record<NhanDuChestThreshold, {
  readonly silver: number
  readonly insightCurrent: number
  readonly combatExp?: number
}>> = {
  25: { silver: 80, insightCurrent: 60 },
  50: { silver: 150, insightCurrent: 120 },
  75: { silver: 240, insightCurrent: 200 },
  100: { silver: 400, insightCurrent: 350, combatExp: 200 },
}

export type M5ActionCommand =
  | { readonly kind: 'quest_accept'; readonly questId: string }
  | { readonly kind: 'quest_interact'; readonly questId: string; readonly stepId: string; readonly choiceId?: string }
  | { readonly kind: 'quest_advance'; readonly questId: string; readonly delta?: number; readonly choiceId?: string }
  | { readonly kind: 'quest_select_branch'; readonly questId: string; readonly branchId: string }
  | { readonly kind: 'quest_claim'; readonly questId: string; readonly branchId?: string }
  | { readonly kind: 'nhan_du_claim_chest'; readonly threshold: NhanDuChestThreshold }
  | {
      readonly kind: 'encounter_trigger_online'
      readonly activitySource?: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival'
    }
  | {
      readonly kind: 'encounter_trigger_scheduled'
      readonly encounterId: string
      readonly timeOfDayOverride?: ScheduleTimeOverride
      readonly activeWeather?: string
    }
  | { readonly kind: 'encounter_resolve'; readonly action: 'claim' | 'dismiss' }
  | { readonly kind: 'server_encounter_claim' }
  | { readonly kind: 'achievement_claim'; readonly achievementId: string }
  | { readonly kind: 'title_equip'; readonly titleId: string | null }
  | { readonly kind: 'gacha_pull'; readonly count: 1 | 10 }
  | { readonly kind: 'gacha_exchange_silk'; readonly outfitId: string }
  | { readonly kind: 'outfit_equip'; readonly outfitId: string }

export interface M5UiSnapshot {
  readonly wuxiaContent: WuxiaContentSlice
  readonly achievements: readonly AchievementStatusEntry[]
  readonly availableQuests: readonly WuxiaQuestDef[]
  readonly sectQuests?: readonly SectQuestWorldEntry[]
  readonly outfitCatalog: readonly OutfitCatalogEntry[]
  readonly serverWideEncounter: ServerWideEncounterSnapshot
}

export interface M5ActionResult {
  readonly ok: boolean
  readonly reason?: string
  readonly details?: Record<string, unknown>
}

export function ensureM5SlicePresent(slices: SaveV1SlicesBundle, nowMs = 0): WuxiaContentSlice {
  if (!slices.wuxiaContent) slices.wuxiaContent = createDefaultWuxiaContentSlice(nowMs)
  if (nowMs > 0) ensureActiveRecurringQuests(slices.wuxiaContent, nowMs)
  return slices.wuxiaContent
}

let sharedM5SectRegistry: MartialSectRegistry | null = null
function getM5SectRegistry(): MartialSectRegistry {
  if (!sharedM5SectRegistry) sharedM5SectRegistry = createDefaultMartialSectRegistry()
  return sharedM5SectRegistry
}

function buildEvalContext(
  slices: SaveV1SlicesBundle,
  nowMs: number,
  kernel?: GameKernel,
  sectRegistry?: MartialSectRegistry,
): AchievementEvalContext & RewardApplicationContext {
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const sectSlice = ensureSectSlicePresent(slices)
  const { natalWeapon, professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const hasHomesteadMod = Boolean(kernel?.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID))
  const sixArts = hasHomesteadMod
    ? kernel!.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)?.sixArts
    : slices.sixArtsHomestead?.sixArts
  const xinfaState = kernel?.hasModule(XINFA_MODULE_ID)
    ? kernel.getDetachedSlice<XinfaPersistedState>(XINFA_MODULE_ID)
    : slices.xinfaV3
  const unitStatsState = kernel?.hasModule(UNIT_STATS_MODULE_ID)
    ? kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
    : slices.unitStatsV3
  const duongThanh = kernel?.hasModule(DUONG_THANH_MODULE_ID)
    ? kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)
    : slices.duongThanh
  return {
    playerSlice: slices.player,
    worldSlice: slices.world,
    combatSlice: slices.combat,
    progressionSlice: progression,
    equipmentSlice: equipment,
    sectSlice,
    sectRegistry: sectRegistry ?? getM5SectRegistry(),
    natalWeaponSlice: natalWeapon,
    economySlice: professionEconomy,
    wuxiaSlice,
    sixArts,
    xinfaState,
    ownedScrollIds: xinfaState?.ownedScrollIds,
    activePassiveIds: (kernel?.exportModuleUiContract(XINFA_MODULE_ID)?.autoActivePassiveIds as readonly string[] | undefined) ?? [],
    weaponMasteries: unitStatsState?.layer0WeaponMasteries ?? slices.unitStatsV3?.layer0WeaponMasteries ?? createInitialWeaponMasteries(),
    npcAffinityById: slices.duongThanh?.npcAffinityById ?? (duongThanh ? { ...duongThanh.npcAffinityById } : undefined),
    onAdjustNpcAffinity: kernel?.hasModule(DUONG_THANH_MODULE_ID)
      ? (npcId, delta) => {
          const cur = (kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID)?.npcAffinityById[npcId] ?? slices.duongThanh?.npcAffinityById[npcId] ?? 0)
          const clamped = Math.max(0, Math.min(100, Math.round(cur + delta)))
          kernel.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'set_npc_affinity', payload: { npcId, affinity: clamped } })
          if (slices.duongThanh) slices.duongThanh.npcAffinityById[npcId] = clamped
        }
      : undefined,
    onSixArtExp: hasHomesteadMod
      ? (artKey, baseExpGain) => {
          kernel!.dispatchCommand({
            moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
            action: 'complete_six_art_craft',
            payload: { artKey, activityEnergyCost: 0, status: 'awarded', baseExpGain },
          })
        }
      : undefined,
    onUnlockScroll: kernel?.hasModule(XINFA_MODULE_ID)
      ? (scrollId) => {
          if (KY_NGO_EXCLUSIVE_SCROLL_IDS.has(scrollId)) return
          kernel.dispatchCommand({
            moduleId: XINFA_MODULE_ID,
            action: 'acquire_scroll',
            payload: { scrollId, enforceWuXingGate: true },
          })
        }
      : undefined,
    nowMs,
  }
}

function hasPersonalKyNgoOrRandomActive(wuxiaSlice: SaveV1SlicesBundle['wuxiaContent'] | undefined, nowMs: number): boolean {
  const kySpawn = wuxiaSlice?.kyNgoV1?.activeSpawn
  if (kySpawn && nowMs < kySpawn.expiresAtMs) return true
  const randEnc = wuxiaSlice?.randomEncounters?.activeEncounter
  if (randEnc && nowMs < randEnc.expiresAtMs) return true
  return false
}

function resolveEffectiveServerWideEncounter(
  slices: SaveV1SlicesBundle,
  wuxiaSlice: NonNullable<SaveV1SlicesBundle['wuxiaContent']>,
  nowMs: number,
) {
  const raw = evaluateServerWideEncounterSchedule(
    nowMs,
    wuxiaSlice.randomEncounters.claimedServerWindowIds,
    wuxiaSlice.questReceipts,
  )
  const isSolo = resolveSessionWorldMode(slices) === 'solo'
  const targetLockedInSolo = isSolo && !slices.world.unlockedZoneIds.includes(raw.targetZoneId)
  if (
    (raw.phase === 'rumor' || raw.phase === 'active') &&
    (hasPersonalKyNgoOrRandomActive(wuxiaSlice, nowMs) || targetLockedInSolo || isWithinInitialKyNgoGrace(slices, nowMs))
  ) {
    return { ...raw, phase: 'idle' as const }
  }
  return raw
}

function hasGlobalEncounterConflict(
  slices: SaveV1SlicesBundle,
  wuxiaSlice: NonNullable<SaveV1SlicesBundle['wuxiaContent']>,
  nowMs: number,
): boolean {
  if (hasPersonalKyNgoOrRandomActive(wuxiaSlice, nowMs)) return true
  const sw = resolveEffectiveServerWideEncounter(slices, wuxiaSlice, nowMs)
  return !sw.claimedByPlayer && (sw.phase === 'rumor' || sw.phase === 'active')
}

export function execGetM5Snapshot(
  slices: SaveV1SlicesBundle,
  nowMs: number,
  kernel?: GameKernel,
  sectRegistry?: MartialSectRegistry,
): M5UiSnapshot {
  const ctx = buildEvalContext(slices, nowMs, kernel, sectRegistry)
  syncRecurringSchedule(ctx.wuxiaSlice.recurringSchedule, nowMs)
  ensureActiveRecurringQuests(ctx.wuxiaSlice, nowMs)
  syncRandomEncounterWindow(ctx.wuxiaSlice, nowMs)
  syncSixArtsQuestProgress(ctx.wuxiaSlice, ctx.sixArts)
  const serverWideEncounter = resolveEffectiveServerWideEncounter(slices, ctx.wuxiaSlice, nowMs)
  return structuredClone({
    wuxiaContent: ctx.wuxiaSlice,
    achievements: evaluateAchievementStatuses(ctx),
    availableQuests: WUXIA_LIVE_QUEST_CATALOG,
    sectQuests: listSectQuestWorldEntries(ctx, slices.world),
    outfitCatalog: OUTFIT_GACHA_CATALOG,
    serverWideEncounter,
  })
}

function applyQuestClaimSideEffects(
  questId: string,
  slices: SaveV1SlicesBundle,
  ctx: AchievementEvalContext & RewardApplicationContext,
  nowMs: number,
  reputationBonus: number,
): void {
  const questDef = WUXIA_QUEST_CATALOG.find((q) => q.questId === questId)
  const sectDef = ctx.sectRegistry?.findSectQuest(questId)
  const isDaily = questDef?.tier === 'recurring_daily' || sectDef?.repeatPolicy === 'recurring_daily'
  if (isDaily) {
    syncRecurringSchedule(ctx.wuxiaSlice.recurringSchedule, nowMs)
    const cur = ctx.wuxiaSlice.recurringSchedule.dailyActivityPoints ?? 0
    ctx.wuxiaSlice.recurringSchedule.dailyActivityPoints = Math.min(100, cur + 25)
  }
  const majorTier =
    questDef?.tier === 'sect_story' ||
    questDef?.tier === 'random_legendary' ||
    sectDef?.pillar === 'signature_story' ||
    sectDef?.pillar === 'secret_manual'
  const repGain = Math.round((majorTier ? 40 : 15) * (1 + Math.max(0, reputationBonus)))
  const jh = slices.player.jianghu ?? { insight: 0, karma: 0, reputation: 0, fortune: 0 }
  slices.player.jianghu = { ...jh, reputation: jh.reputation + repGain }
}

function resolveKernelMingJiUtil(slices: SaveV1SlicesBundle, kernel?: GameKernel) {
  const mjState = kernel?.hasModule(MING_JI_MODULE_ID)
    ? kernel.getDetachedSlice<MingJiPersistedState>(MING_JI_MODULE_ID)
    : undefined
  return mjState ? resolveMingJiUtilityBonuses(mjState, slices.player.realmId) : {}
}

function handleOnlineEncounterTrigger(
  activitySource: 'zone_transition' | 'combat_or_profession' | 'low_hp_survival' | undefined,
  slices: SaveV1SlicesBundle,
  ctx: AchievementEvalContext,
  nowMs: number,
  roll01: () => number,
  pityBonus: number,
  kernel?: GameKernel,
): M5ActionResult {
  if (hasGlobalEncounterConflict(slices, ctx.wuxiaSlice, nowMs)) {
    return { ok: false, reason: 'encounter_already_active' }
  }
  const assembledFuYuan = kernel ? assembleKernelUnitStats(kernel).fuYuan : 0
  const effectiveFortune = Math.max(ctx.playerSlice.jianghu?.fortune ?? 0, assembledFuYuan)
  const res = triggerOnlineRandomEncounter({
    wuxiaSlice: ctx.wuxiaSlice,
    nowMs,
    activitySource: activitySource ?? 'combat_or_profession',
    currentZoneId: slices.world.currentZoneId,
    roll01,
    fortune: effectiveFortune,
    mingJiLegendaryPityBonus: pityBonus,
  })
  if (res.ok && res.encounterId) {
    kernel?.emitEvent('combat:telemetry', { kind: 'encounter', delta: 8 })
  }
  return {
    ok: res.ok,
    reason: res.reason,
    details: res.encounterId ? { encounterId: res.encounterId, tier: res.tier, expiresAtMs: res.expiresAtMs } : undefined,
  }
}

function handleQuestSubCmd(
  cmd: Extract<M5ActionCommand, { readonly kind: 'quest_accept' | 'quest_interact' | 'quest_advance' | 'quest_select_branch' | 'quest_claim' }>,
  slices: SaveV1SlicesBundle,
  ctx: AchievementEvalContext & RewardApplicationContext,
  nowMs: number,
  reputationBonus: number,
  kernel?: GameKernel,
): M5ActionResult {
  const worldOutcome = handleSectQuestWorldCommand(cmd, slices.world, ctx)
  if (worldOutcome) return worldOutcome
  if (cmd.kind === 'quest_interact') return { ok: false, reason: 'unknown_quest' }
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
      branchId: cmd.choiceId,
      sectRegistry: ctx.sectRegistry,
      rewardCtx: ctx,
    })
    return {
      ok: res.ok,
      reason: res.reason,
      details: {
        readyToClaim: res.readyToClaim ?? false,
        currentStepIndex: res.currentStepIndex ?? 0,
        ...(res.retryNodeId ? { retryNodeId: res.retryNodeId } : {}),
      },
    }
  }
  if (cmd.kind === 'quest_select_branch') {
    const res = selectWuxiaQuestBranch({
      wuxiaSlice: ctx.wuxiaSlice,
      questId: cmd.questId,
      branchId: cmd.branchId,
      sectRegistry: ctx.sectRegistry,
    })
    return { ok: res.ok, reason: res.reason }
  }
  const res = claimWuxiaQuest({
    questId: cmd.questId,
    branchId: cmd.branchId,
    currentZoneId: slices.world.currentZoneId,
    rewardCtx: ctx,
  })
  if (res.ok) {
    applyQuestClaimSideEffects(cmd.questId, slices, ctx, nowMs, reputationBonus)
    const qDef = WUXIA_QUEST_CATALOG.find((q) => q.questId === cmd.questId)
    const sectDef = ctx.sectRegistry?.findSectQuest(cmd.questId)
    if (sectDef || qDef?.tier === 'sect_story' || qDef?.tier === 'recurring_daily' || qDef?.tier === 'recurring_weekly') {
      kernel?.emitEvent('combat:telemetry', { kind: 'sect_duty', delta: 6 })
    }
  }
  return {
    ok: res.ok,
    reason: res.reason,
    details: {
      silverCredited: res.silverCredited ?? 0,
      duplicateScrollFallbackApplied: Boolean(res.duplicateScrollFallbackApplied),
    },
  }
}

function handleQuestOrEncounterCmd(
  cmd: Extract<
    M5ActionCommand,
    {
      readonly kind:
        | 'quest_accept'
        | 'quest_interact'
        | 'quest_advance'
        | 'quest_select_branch'
        | 'quest_claim'
        | 'encounter_trigger_online'
        | 'encounter_trigger_scheduled'
        | 'encounter_resolve'
        | 'server_encounter_claim'
    }
  >,
  slices: SaveV1SlicesBundle,
  ctx: AchievementEvalContext & RewardApplicationContext,
  nowMs: number,
  roll01: () => number,
  kernel?: GameKernel,
): M5ActionResult {
  const mingJiUtil = resolveKernelMingJiUtil(slices, kernel)
  if (
    cmd.kind === 'quest_accept' ||
    cmd.kind === 'quest_interact' ||
    cmd.kind === 'quest_advance' ||
    cmd.kind === 'quest_select_branch' ||
    cmd.kind === 'quest_claim'
  ) {
    return handleQuestSubCmd(cmd, slices, ctx, nowMs, mingJiUtil.reputationBonus ?? 0, kernel)
  }
  if (cmd.kind === 'encounter_trigger_scheduled') {
    if (hasGlobalEncounterConflict(slices, ctx.wuxiaSlice, nowMs)) {
      return { ok: false, reason: 'encounter_already_active' }
    }
    return triggerScheduledRandomEncounter({
      wuxiaSlice: ctx.wuxiaSlice,
      encounterId: cmd.encounterId,
      zoneId: slices.world.currentZoneId,
      worldTimeOfDay01: slices.clock.worldTimeOfDay01,
      timeOfDayOverride: cmd.timeOfDayOverride,
      activeWeather: cmd.activeWeather,
      nowMs,
    })
  }
  if (cmd.kind === 'encounter_trigger_online') {
    return handleOnlineEncounterTrigger(
      cmd.activitySource,
      slices,
      ctx,
      nowMs,
      roll01,
      mingJiUtil.legendaryPityRateBonus ?? 0,
      kernel,
    )
  }
  if (cmd.kind === 'server_encounter_claim') {
    if (hasPersonalKyNgoOrRandomActive(ctx.wuxiaSlice, nowMs)) {
      return { ok: false, reason: 'encounter_already_active' }
    }
    const res = claimServerWideEncounter({ currentZoneId: slices.world.currentZoneId, rewardCtx: ctx })
    if (res.ok) kernel?.emitEvent('combat:telemetry', { kind: 'encounter', delta: 12 })
    return {
      ok: res.ok,
      reason: res.reason,
      details: res.encounterId ? { encounterId: res.encounterId, windowId: res.windowId } : undefined,
    }
  }
  const res = resolveActiveRandomEncounter({ action: cmd.action, rewardCtx: ctx })
  if (res.ok && cmd.action === 'claim') kernel?.emitEvent('combat:telemetry', { kind: 'encounter', delta: 8 })
  return { ok: res.ok, reason: res.reason, details: res.encounterId ? { encounterId: res.encounterId } : undefined }
}

function handleAchievementOrCosmeticCmd(
  cmd: Extract<
    M5ActionCommand,
    { readonly kind: 'achievement_claim' | 'title_equip' | 'gacha_pull' | 'gacha_exchange_silk' | 'outfit_equip' }
  >,
  ctx: AchievementEvalContext,
): M5ActionResult {
  if (cmd.kind === 'achievement_claim') {
    const res = claimAchievement(cmd.achievementId, ctx)
    return { ok: res.ok, reason: res.reason }
  }
  if (cmd.kind === 'title_equip') {
    const res = equipPlayerTitle(ctx.wuxiaSlice, cmd.titleId)
    return { ok: res.ok, reason: res.reason }
  }
  return { ok: false, reason: 'wardrobe_gacha_locked' }
}

function claimNhanDuDailyChest(
  cmd: Extract<M5ActionCommand, { readonly kind: 'nhan_du_claim_chest' }>,
  ctx: AchievementEvalContext & RewardApplicationContext,
  nowMs: number,
): M5ActionResult {
  const schedule = ctx.wuxiaSlice.recurringSchedule
  syncRecurringSchedule(schedule, nowMs)
  if (!(NHAN_DU_CHEST_THRESHOLDS as readonly number[]).includes(cmd.threshold)) {
    return { ok: false, reason: 'invalid_chest_threshold' }
  }
  const points = schedule.dailyActivityPoints ?? 0
  if (points < cmd.threshold) return { ok: false, reason: 'insufficient_daily_activity' }
  const claimed = schedule.claimedDailyChestThresholds ?? []
  if (claimed.includes(cmd.threshold)) return { ok: false, reason: 'chest_already_claimed' }
  schedule.claimedDailyChestThresholds = [...claimed, cmd.threshold]
  const rewardOutcome = applyWuxiaRewards(NHAN_DU_CHEST_REWARDS[cmd.threshold], ctx, {
    bypassDailySilverCap: true,
  })
  return { ok: true, details: { threshold: cmd.threshold, silverCredited: rewardOutcome.silverCredited } }
}

export function execPerformM5Action(input: {
  readonly slices: SaveV1SlicesBundle
  readonly cmd: M5ActionCommand
  readonly nowMs: number
  readonly roll01?: () => number
  readonly kernel?: GameKernel
  readonly sectRegistry?: MartialSectRegistry
}): M5ActionResult {
  const ctx = buildEvalContext(input.slices, input.nowMs, input.kernel, input.sectRegistry)
  const roll01 = input.roll01 ?? Math.random
  const cmd = input.cmd
  let result: M5ActionResult
  if (cmd.kind === 'nhan_du_claim_chest') {
    result = claimNhanDuDailyChest(cmd, ctx, input.nowMs)
  } else if (
    cmd.kind === 'quest_accept' ||
    cmd.kind === 'quest_interact' ||
    cmd.kind === 'quest_advance' ||
    cmd.kind === 'quest_select_branch' ||
    cmd.kind === 'quest_claim' ||
    cmd.kind === 'encounter_trigger_online' ||
    cmd.kind === 'encounter_trigger_scheduled' ||
    cmd.kind === 'encounter_resolve' ||
    cmd.kind === 'server_encounter_claim'
  ) {
    result = handleQuestOrEncounterCmd(cmd, input.slices, ctx, input.nowMs, roll01, input.kernel)
  } else {
    result = handleAchievementOrCosmeticCmd(cmd, ctx)
  }
  if (result.ok && input.kernel) {
    syncEquipmentSilverToKernel(input.kernel, input.slices)
  }
  return result
}

// Called only by authoritative gameplay settlement, with the concrete source ID and zone.
export function recordSectQuestWorldEvent(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel?: GameKernel
  readonly nowMs: number
  readonly kind: 'defeat_spawn' | 'spar_npc' | 'clear_exit_formation'
  readonly targetId: string
}): number {
  const ctx = buildEvalContext(input.slices, input.nowMs, input.kernel)
  let advanced = 0
  for (const active of [...ctx.wuxiaSlice.activeQuests]) {
    const def = ctx.sectRegistry?.findSectQuest(active.questId)
    if (!def) continue
    const step = currentSectQuestStep(def, active)
    if (step?.objectiveKind !== input.kind || step.targetId !== input.targetId || step.guidance.zoneId !== input.slices.world.currentZoneId) continue
    const result = advanceWuxiaQuestProgress({ wuxiaSlice: ctx.wuxiaSlice, questId: def.questId, delta: 1, rewardCtx: ctx })
    if (result.ok && !result.retryNodeId) advanced++
  }
  return advanced
}
