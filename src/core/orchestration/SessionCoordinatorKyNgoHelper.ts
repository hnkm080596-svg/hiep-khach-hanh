// Pure orchestration helper wiring the Wave 6A Ky Ngo domain into SessionCoordinator.
// Keeps SessionCoordinator thin (< 680 LOC) with zero Vue/Pinia/Three/Supabase imports (Rule A2).

import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { SixArtsHomesteadState } from '../homestead/HomesteadSystem'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import { assembleKernelUnitStats } from '../kernel/registerV3CoreModules'
import {
  applyKyNgoRewards,
  consumeKyNgoSpawnOnAbort,
  createDefaultKyNgoPlayerSlice,
  forceSpawnStepForTesting,
  getKyNgoStepDef,
  getRemainingDailyKarmaFuYuan,
  markKyNgoSpawnEngaged,
  performDailyKarmaPractice,
  resolveKyNgoAttempt,
  rollOrFetchLocalKyNgoSpawn,
  type ApplyKyNgoRewardsResult,
  type DailyKarmaPracticeResult,
  type KyNgoActiveSpawn,
  type KyNgoCombatTrialSettlement,
  type KyNgoPlayerSlice,
  type KyNgoResolutionOutcome,
  type KyNgoStepDef,
  type KyNgoStepId,
  type KyNgoWorldMode,
  type RollKyNgoSpawnResult,
} from '../ky-ngo'
import { evaluateServerWideEncounterSchedule } from '../quest/ServerWideEncounterScheduler'
import { createDefaultWuxiaContentSlice } from '../quest/WuxiaQuestSystem'
import type { SixArtKey, WeaponMasteryKey } from '../stats/CompactRealmCaps'
import type { AssembledUnitStats } from '../stats/UnitStatAssembler'
import { UNIT_STATS_MODULE_ID, type UnitStatsLayer0State } from '../stats/UnitStatsModule'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import { resolveWorldClockState } from '../world/WorldClock'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import { resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import * as M3 from './SessionM3Actions'

export type KyNgoPendingCombatResolution =
  | {
      readonly kind: 'resolved'
      readonly settlement: KyNgoCombatTrialSettlement
      readonly outcome: KyNgoResolutionOutcome
    }
  | {
      readonly kind: 'pending_remote'
      readonly settlement: KyNgoCombatTrialSettlement
    }

export interface KyNgoUiSnapshot {
  readonly slice: KyNgoPlayerSlice
  readonly activeSpawn: KyNgoActiveSpawn | null
  readonly activeStepDef: KyNgoStepDef | null
  readonly permanentWuXing: number
  readonly permanentFuYuan: number
  readonly layer0NeiLi: number
  readonly layer0GenGu: number
  readonly assembledMaxHp: number
  readonly assembledMaxMp: number
  readonly assembledDuResist: number
  readonly poisonImmune: boolean
  readonly playerSilver: number
  readonly assembledWeaponMasteries: Readonly<Partial<Record<WeaponMasteryKey, number>>>
  readonly remainingDailyKarmaFuYuan: number
  readonly worldMode: KyNgoWorldMode
}

export function ensureKyNgoSlicePresent(
  slices: SaveV1SlicesBundle,
  nowMs: number,
): KyNgoPlayerSlice {
  if (!slices.wuxiaContent) {
    slices.wuxiaContent = createDefaultWuxiaContentSlice(nowMs)
  }
  if (!slices.wuxiaContent.kyNgoV1) {
    slices.wuxiaContent.kyNgoV1 = createDefaultKyNgoPlayerSlice(nowMs)
  }
  return slices.wuxiaContent.kyNgoV1
}

function readAuthoritativeLayer0(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
): UnitStatsLayer0State | undefined {
  if (kernel.hasModule(UNIT_STATS_MODULE_ID)) {
    return kernel.getDetachedSlice<UnitStatsLayer0State>(UNIT_STATS_MODULE_ID)
  }
  return slices.unitStatsV3 as UnitStatsLayer0State | undefined
}

function readSixArtScoresMap(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
): Partial<Record<SixArtKey, number>> {
  const hs =
    (kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)
      ? kernel.getDetachedSlice<SixArtsHomesteadState>(SIX_ARTS_HOMESTEAD_MODULE_ID)
      : undefined) ?? slices.sixArtsHomestead
  if (!hs) return {}
  return {
    cong_tuong: hs.sixArts.cong_tuong.score,
    y_thuat: hs.sixArts.y_thuat.score,
    doc_thuat: hs.sixArts.doc_thuat.score,
    tuu_nghe: hs.sixArts.tuu_nghe.score,
    cam_nghe: hs.sixArts.cam_nghe.score,
    ky_nghe: hs.sixArts.ky_nghe.score,
  }
}

export function resolveSessionWorldMode(slices: SaveV1SlicesBundle): KyNgoWorldMode {
  if (slices.multiplayer?.activeCoop) return 'coop_instance'
  if (slices.multiplayer?.preferredShardId) return 'online_hub'
  return 'solo'
}

function readAssembledPlayerStats(kernel: GameKernel): AssembledUnitStats | undefined {
  if (!kernel.hasModule(UNIT_STATS_MODULE_ID)) return undefined
  return assembleKernelUnitStats(kernel)
}

export function execGetKyNgoSnapshot(
  slices: SaveV1SlicesBundle,
  kernel: GameKernel,
  nowMs: number,
): KyNgoUiSnapshot {
  const kyNgo = ensureKyNgoSlicePresent(slices, nowMs)
  const stats = readAuthoritativeLayer0(slices, kernel)
  const assembled = readAssembledPlayerStats(kernel)
  const activeSpawn = kyNgo.activeSpawn ? structuredClone(kyNgo.activeSpawn) : null
  return {
    slice: structuredClone(kyNgo),
    activeSpawn,
    activeStepDef: activeSpawn ? (getKyNgoStepDef(activeSpawn.stepId) ?? null) : null,
    permanentWuXing: stats?.layer0BaseStats.wuXing ?? 0,
    permanentFuYuan: stats?.layer0BaseStats.fuYuan ?? 0,
    layer0NeiLi: stats?.layer0BaseStats.neiLi ?? 0,
    layer0GenGu: stats?.layer0BaseStats.genGu ?? 0,
    assembledMaxHp: assembled?.maxHp ?? 0,
    assembledMaxMp: assembled?.maxMp ?? 0,
    assembledDuResist: assembled?.pianxiangResists.du ?? 0,
    poisonImmune: Boolean(assembled?.pianxiangResonance?.poisonImmune),
    playerSilver: Math.max(0, Math.round(slices.equipment?.silver ?? stats?.silverBalance ?? 0)),
    assembledWeaponMasteries: assembled?.weaponMasteries ?? stats?.layer0WeaponMasteries ?? {},
    remainingDailyKarmaFuYuan: getRemainingDailyKarmaFuYuan(kyNgo, nowMs),
    worldMode: resolveSessionWorldMode(slices),
  }
}

function resolveSoloKyNgoUserId(slices: SaveV1SlicesBundle, rawUserId?: string): string {
  const trimmed = typeof rawUserId === 'string' ? rawUserId.trim() : ''
  if (trimmed.length > 0 && trimmed !== 'guest' && trimmed !== 'solo_player') {
    return trimmed
  }
  const charName = slices.player.characterName?.trim()
  return charName && charName.length > 0 ? charName : 'solo_player'
}

export function isWithinInitialKyNgoGrace(slices: SaveV1SlicesBundle, nowMs: number): boolean {
  const kyNgo = slices.wuxiaContent?.kyNgoV1
  return Boolean(
    kyNgo &&
      !kyNgo.activeSpawn &&
      kyNgo.rollNonce === 0 &&
      kyNgo.nextRollEligibleAtMs > 0 &&
      nowMs < kyNgo.nextRollEligibleAtMs,
  )
}

function hasConflictingActiveWorldEncounter(slices: SaveV1SlicesBundle, nowMs: number): boolean {
  const activeRandom = slices.wuxiaContent?.randomEncounters?.activeEncounter
  if (activeRandom && nowMs < activeRandom.expiresAtMs) return true
  if (slices.wuxiaContent?.kyNgoV1?.activeSpawn && nowMs < slices.wuxiaContent.kyNgoV1.activeSpawn.expiresAtMs) {
    return false
  }
  if (isWithinInitialKyNgoGrace(slices, nowMs)) return false
  const serverWide = evaluateServerWideEncounterSchedule(
    nowMs,
    slices.wuxiaContent?.randomEncounters?.claimedServerWindowIds ?? [],
    slices.wuxiaContent?.questReceipts ?? {},
  )
  if ((serverWide.phase === 'rumor' || serverWide.phase === 'active') && !serverWide.claimedByPlayer) {
    if (resolveSessionWorldMode(slices) !== 'solo') return true
    return slices.world.unlockedZoneIds.includes(serverWide.targetZoneId)
  }
  return false
}

export function shouldSkipKyNgoPoll(slices: SaveV1SlicesBundle, nowMs: number): boolean {
  if (isDungeonInstanceZoneId(slices.world.currentZoneId)) return true
  const kyNgo = slices.wuxiaContent?.kyNgoV1
  if (kyNgo?.activeSpawn && nowMs < kyNgo.activeSpawn.expiresAtMs) return true
  if (hasConflictingActiveWorldEncounter(slices, nowMs)) return true
  if (kyNgo && kyNgo.nextRollEligibleAtMs > 0 && nowMs < kyNgo.nextRollEligibleAtMs) return true
  return false
}

export function execRollOrFetchLocalKyNgo(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly userId: string
  readonly nowMs: number
  readonly weather?: string | null
  readonly forceTriggerForTest?: boolean
  readonly skipInitialCooldownForTest?: boolean
}): RollKyNgoSpawnResult {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  if (!input.forceTriggerForTest && isDungeonInstanceZoneId(input.slices.world.currentZoneId)) {
    return { activeSpawn: kyNgo.activeSpawn ?? null, spawnedNow: false, expiredPrevious: false }
  }
  const stats = readAuthoritativeLayer0(input.slices, input.kernel)
  const zones = M3.listResolvedTravelZones()
  const unlockFlagById: Record<string, string | undefined> = {}
  for (const z of zones) {
    if (z.unlockStoryFlag) unlockFlagById[z.id] = z.unlockStoryFlag
  }
  const isSolo = resolveSessionWorldMode(input.slices) === 'solo'
  const availableZoneIds = isSolo
    ? [...input.slices.world.unlockedZoneIds]
    : zones.map((z) => z.id)
  const resolvedUserId = isSolo ? resolveSoloKyNgoUserId(input.slices, input.userId) : input.userId
  return rollOrFetchLocalKyNgoSpawn({
    slice: kyNgo,
    userId: resolvedUserId,
    nowMs: input.nowMs,
    currentZoneId: input.slices.world.currentZoneId,
    availableZoneIds,
    zoneUnlockFlagById: unlockFlagById,
    storyFlags: input.slices.world.storyFlags,
    clockState: resolveWorldClockState({
      worldTimeOfDay01: input.slices.clock.worldTimeOfDay01,
      worldDayCount: input.slices.clock.worldDayCount,
    }),
    weather: input.weather ?? 'clear',
    selfCultivatedNeiLi: resolveSessionSelfCultivatedStats(input.slices, input.kernel).neiLi,
    permanentFuYuan: stats?.layer0BaseStats.fuYuan ?? 0,
    sixArtScores: readSixArtScoresMap(input.slices, input.kernel),
    hasConflictingActiveEncounter: hasConflictingActiveWorldEncounter(input.slices, input.nowMs),
    forceTriggerForTest: input.forceTriggerForTest,
    skipInitialCooldownForTest: input.skipInitialCooldownForTest,
  })
}

export function execMarkKyNgoEngaged(
  slices: SaveV1SlicesBundle,
  nowMs: number,
  graceMs?: number,
): boolean {
  const kyNgo = ensureKyNgoSlicePresent(slices, nowMs)
  return markKyNgoSpawnEngaged(kyNgo, nowMs, graceMs)
}

export function execApplyKyNgoOutcomeEffects(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly outcome: KyNgoResolutionOutcome
  readonly nowMs: number
}): { readonly rewardResult: ApplyKyNgoRewardsResult | null; readonly scriptedDefeated: boolean } {
  let rewardResult: ApplyKyNgoRewardsResult | null = null
  if (
    input.outcome.reward ||
    input.outcome.consumedItemId ||
    input.outcome.consumedMaterials ||
    input.outcome.consumedSilver
  ) {
    rewardResult = applyKyNgoRewards({
      slices: input.slices,
      kernel: input.kernel,
      reward: input.outcome.reward ?? {},
      consumedItemId: input.outcome.consumedItemId,
      consumedMaterials: input.outcome.consumedMaterials,
      consumedSilver: input.outcome.consumedSilver,
      nowMs: input.nowMs,
    })
    if (
      input.outcome.awardedScrollId &&
      rewardResult.scrollAcquired !== input.outcome.awardedScrollId &&
      input.slices.wuxiaContent?.kyNgoV1
    ) {
      input.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds =
        input.slices.wuxiaContent.kyNgoV1.claimedManualScrollIds.filter(
          (id) => id !== input.outcome.awardedScrollId,
        )
    }
  }
  if (input.outcome.combatEffect) {
    input.combatRuntime.applyKyNgoCombatEffect(
      input.outcome.combatEffect,
      input.nowMs,
      input.slices.combat,
    )
  }
  let scriptedDefeated = false
  if (input.outcome.triggerScriptedDefeat) {
    scriptedDefeated = input.combatRuntime.triggerScriptedDefeat(
      input.outcome.triggerScriptedDefeat.sourceId,
      input.outcome.triggerScriptedDefeat.reasonKey,
      input.nowMs,
      input.slices.combat,
    )
  }
  return { rewardResult, scriptedDefeated }
}

export function execResolveLocalKyNgoChoice(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly choiceId: string
  readonly nowMs: number
  readonly minigamePassed?: boolean
  readonly combatWon?: boolean
}): {
  readonly outcome: KyNgoResolutionOutcome
  readonly rewardResult: ApplyKyNgoRewardsResult | null
  readonly scriptedDefeated: boolean
} {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  const stats = readAuthoritativeLayer0(input.slices, input.kernel)
  const assembled = readAssembledPlayerStats(input.kernel)
  const outcome = resolveKyNgoAttempt({
    slice: kyNgo,
    choiceId: input.choiceId,
    nowMs: input.nowMs,
    permanentWuXing: stats?.layer0BaseStats.wuXing ?? 0,
    permanentFuYuan: stats?.layer0BaseStats.fuYuan ?? 0,
    layer0NeiLi: stats?.layer0BaseStats.neiLi ?? 0,
    layer0GenGu: stats?.layer0BaseStats.genGu ?? 0,
    assembledMaxHp: assembled?.maxHp ?? 0,
    assembledMaxMp: assembled?.maxMp ?? 0,
    assembledDuResist: assembled?.pianxiangResists.du ?? 0,
    poisonImmune: Boolean(assembled?.pianxiangResonance?.poisonImmune),
    playerSilver: Math.max(0, Math.round(input.slices.equipment?.silver ?? stats?.silverBalance ?? 0)),
    inventoryMaterials: input.slices.equipment?.materials,
    sixArtScores: readSixArtScoresMap(input.slices, input.kernel),
    weaponMasteries: assembled?.weaponMasteries ?? stats?.layer0WeaponMasteries,
    minigamePassed: input.minigamePassed,
    combatWon: input.combatWon,
  })
  const applied = execApplyKyNgoOutcomeEffects({
    slices: input.slices,
    kernel: input.kernel,
    combatRuntime: input.combatRuntime,
    outcome,
    nowMs: input.nowMs,
  })
  return { outcome, ...applied }
}

export function execConsumeKyNgoOnAbort(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly nowMs: number
  readonly reason?: string
}): KyNgoResolutionOutcome {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  const stats = readAuthoritativeLayer0(input.slices, input.kernel)
  return consumeKyNgoSpawnOnAbort(
    kyNgo,
    input.nowMs,
    stats?.layer0BaseStats.fuYuan ?? 0,
    input.reason ?? 'modal_dismissed',
  )
}

export function execPerformDailyDangHuongKarma(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly nowMs: number
}): DailyKarmaPracticeResult {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  const stats = readAuthoritativeLayer0(input.slices, input.kernel)
  const res = performDailyKarmaPractice(kyNgo, stats?.layer0BaseStats.fuYuan ?? 0, input.nowMs)
  if (res.ok && res.fuYuanDelta > 0 && input.kernel.hasModule(UNIT_STATS_MODULE_ID)) {
    input.kernel.dispatchCommand({
      moduleId: UNIT_STATS_MODULE_ID,
      action: 'train_layer0_stat',
      payload: { statKey: 'fuYuan', delta: res.fuYuanDelta },
    })
  }
  return res
}

export function execTriggerScriptedDefeat(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly sourceId: string
  readonly reasonKey: string
  readonly nowMs: number
}): boolean {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  if (kyNgo.activeSpawn) {
    const stats = readAuthoritativeLayer0(input.slices, input.kernel)
    consumeKyNgoSpawnOnAbort(kyNgo, input.nowMs, stats?.layer0BaseStats.fuYuan ?? 0, 'scripted_defeat')
  }
  return input.combatRuntime.triggerScriptedDefeat(
    input.sourceId,
    input.reasonKey,
    input.nowMs,
    input.slices.combat,
  )
}

export function resolveKyNgoCombatTrialSettlementOpts(
  settlement: KyNgoCombatTrialSettlement,
): { readonly combatWon?: boolean; readonly minigamePassed?: boolean } {
  const won = settlement.result === 'victory'
  if (settlement.dynamicTag === 'sat_tran_8c') {
    return { minigamePassed: won }
  }
  return { combatWon: won }
}

export function execForceSpawnKyNgoStep(input: {
  readonly slices: SaveV1SlicesBundle
  readonly stepId: KyNgoStepId
  readonly zoneId?: string
  readonly position?: { readonly x: number; readonly y: number }
  readonly nowMs: number
}): KyNgoActiveSpawn | null {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  return forceSpawnStepForTesting(kyNgo, input.stepId, {
    zoneId: input.zoneId ?? input.slices.world.currentZoneId,
    position: input.position,
    nowMs: input.nowMs,
  })
}

export function execApplyRemoteKyNgoOutcome(input: {
  readonly slices: SaveV1SlicesBundle
  readonly kernel: GameKernel
  readonly combatRuntime: WorldCombatRuntime
  readonly outcome: KyNgoResolutionOutcome
  readonly activeSpawn: KyNgoActiveSpawn | null
  readonly nowMs: number
}): { readonly rewardResult: ApplyKyNgoRewardsResult | null; readonly scriptedDefeated: boolean } {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  kyNgo.activeSpawn = input.activeSpawn ? structuredClone(input.activeSpawn) : null
  if (typeof input.outcome.nextRollEligibleAtMs === 'number' && Number.isFinite(input.outcome.nextRollEligibleAtMs)) {
    kyNgo.nextRollEligibleAtMs = Math.max(0, Math.trunc(input.outcome.nextRollEligibleAtMs))
  }
  if (input.outcome.completedStepId && !kyNgo.completedStepIds.includes(input.outcome.completedStepId)) {
    kyNgo.completedStepIds.push(input.outcome.completedStepId)
  }
  if (input.outcome.awardedScrollId && !kyNgo.claimedManualScrollIds.includes(input.outcome.awardedScrollId)) {
    kyNgo.claimedManualScrollIds.push(input.outcome.awardedScrollId)
  }
  return execApplyKyNgoOutcomeEffects({
    slices: input.slices,
    kernel: input.kernel,
    combatRuntime: input.combatRuntime,
    outcome: input.outcome,
    nowMs: input.nowMs,
  })
}

export function execSyncRemoteKyNgoActiveSpawn(input: {
  readonly slices: SaveV1SlicesBundle
  readonly activeSpawn: KyNgoActiveSpawn | null
  readonly nextRollEligibleAtMs: number | undefined
  readonly nowMs: number
}): void {
  const kyNgo = ensureKyNgoSlicePresent(input.slices, input.nowMs)
  kyNgo.activeSpawn = input.activeSpawn ? structuredClone(input.activeSpawn) : null
  if (typeof input.nextRollEligibleAtMs === 'number' && Number.isFinite(input.nextRollEligibleAtMs)) {
    kyNgo.nextRollEligibleAtMs = Math.max(0, Math.trunc(input.nextRollEligibleAtMs))
  }
}
