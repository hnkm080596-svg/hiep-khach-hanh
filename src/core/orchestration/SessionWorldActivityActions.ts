import { worldEnemyKills } from '../contracts/saveSlices'
// Session-level facade orchestrating 3D Dungeon Arena, Rule A13 Sect Exit Trials,
// PvE Escort Convoy, Chapter 0 Prologue milestone claims, 5-Port NPC interactions,
// and live 3D WorldCombatActivityBridge callbacks (Golden World Bosses & Assassin contracts).
// Zero sectId branching, zero direct vitals mutation, and zero UI/store dependencies.

import { getOriginPassiveModifiers } from '../../data/character/originsCatalog'
import { GOLDEN_WORLD_BOSS_LOCATORS } from '../../data/enemies/wave6WildernessSpawns'
import type { EntityVitalsSystem } from '../combat/EntityVitalsSystem'
import type { CombatEntity } from '../contracts/combat'
import type { SaveV1SlicesBundle } from '../contracts/saveSlices'
import type { V3OwnerUiContractsBundle } from '../contracts/v3UiContracts'
import type { WuxiaRewardBundle } from '../contracts/wuxiaContent'
import { ConvoyEscortRuntime, type ConvoyEscortRouteId, type ConvoyEscortSnapshot } from '../convoy/ConvoyEscortRuntime'
import { DungeonArenaRuntime, type DungeonArenaSnapshot } from '../dungeon/DungeonArenaRuntime'
import { syncDungeonSchedule } from '../dungeon/DungeonSystem'
import { DUONG_THANH_MODULE_ID } from '../duong-thanh/DuongThanhModule'
import type { DuongThanhState } from '../duong-thanh/DuongThanhSystem'
import { RESOURCE_POOLS_MODULE_ID } from '../economy/ResourcePoolsModule'
import { spendResourcePool } from '../economy/ResourcePoolsV3'
import { creditSilver, getUtcDayBucket } from '../economy/SilverLedger'
import type { ZoneId } from '../foundation/ids'
import type { WorldPoint } from '../foundation/spatial25d'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import type { GameKernel } from '../kernel/GameKernel'
import type { KernelCommandResult } from '../kernel/GameModule'
import {
  BAC_MINH_SAT_TRAN_TAG,
  KyNgoCombatTrialHelper,
  type KyNgoCombatTrialSettlement,
  type KyNgoCombatTrialSnapshot,
} from '../ky-ngo'
import {
  checkKyNgoSummitFleeSettlement,
  resolveKyNgoTrialVictoryCalloutKey,
  startSessionKyNgoCombatTrial,
} from './SessionKyNgoCombatHelper'
import type { NpcDialogueContext, NpcSparRequest } from '../npc/NpcDialogueContracts'
import { clampNpcAffinity } from '../npc/NpcInteractionEngine'
import { claimPrologueMilestone as claimPrologueMilestoneRule, extractPrologueSignalsFromUiState } from '../quest/PrologueGuideSystem'
import { applyWuxiaRewards } from '../quest/WuxiaRewardApplier'
import { SECT_EXIT_FORMATIONS,
  SectExitTrialRuntime, type SectExitFormationId, type SectExitTrialSnapshot } from '../sect/SectExitTrialRuntime'
import { DU_TIEN_DAO_ZONE_ID } from '../homestead/DuTienDaoIslandCatalog'
import { isDungeonInstanceZoneId } from '../world/dungeonInstanceZones'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'
import type { WorldCombatRuntime } from '../world-combat/WorldCombatRuntime'
import {
  buildConvoyAmbushDynamicSpecs,
  buildSectExitDynamicSpecs,
  executeDynamicActorDamaged,
  doesEnemyMatchActiveAssassinContract,
  executeActivityNpcGiftPort,
  executeActivityNpcImpartPort,
  executeActivityNpcSparPort,
} from './SessionActivityBridgeHelpers'
import {
  executeEnterDungeonArenaHelper,
  executeRetreatDungeonArenaHelper,
  resolveLivePlayer,
  resolveReturnZoneAndPosition,
  syncArenaActorsAfterZoneResetHelper,
  syncSectExitActorsAfterZoneResetHelper,
  type DungeonActivityHelperContext,
} from './SessionDungeonActivityHelper'
import { ensureM2SlicesPresent, resolveSessionSelfCultivatedStats } from './SessionM2Actions'
import { syncEquipmentSilverToKernel } from './SessionSilverSync'
import { ensureSectSlicePresent } from './SessionM3Actions'
import { ensureM4SlicesPresent } from './SessionM4Actions'
import { ensureM5SlicePresent, recordSectQuestWorldEvent } from './SessionM5Actions'
import { SectQuestSparTracker } from './SessionSectQuestWorld'
import { resolveSessionNpcDialogueContext } from './SessionNpcDialogueContext'
import { ensureM6SlicePresent, type M6ActionCommand, type M6ActionResult } from './SessionM6Actions'

export type DungeonArenaState = DungeonArenaSnapshot
export type SectExitTrialState = SectExitTrialSnapshot
export type ConvoyEscortState = ConvoyEscortSnapshot

export type NpcPortRequest =
  | { readonly kind: 'gift'; readonly npcId: string; readonly itemId: string }
  | { readonly kind: 'spar'; readonly npcId: string }
  | { readonly kind: 'impart'; readonly npcId: string; readonly scrollId: string; readonly offerId?: string }

export interface NpcPortResult {
  readonly ok: boolean; readonly reason?: string; readonly npcId: string
  readonly affinity?: number; readonly affinityDelta?: number; readonly reactionKey?: string
  readonly sparRequest?: NpcSparRequest; readonly scrollId?: string
}

export interface NpcDialogueAffinityOnceResult {
  readonly ok: boolean; readonly applied: boolean; readonly npcId: string
  readonly affinity: number; readonly affinityDelta: number
}

export interface SessionWorldActivityDeps {
  readonly getSlices: () => SaveV1SlicesBundle; readonly kernel: GameKernel; readonly vitals: EntityVitalsSystem
  readonly combatRuntime?: WorldCombatRuntime
  readonly getPlayerCombatEntity: () => CombatEntity | null; readonly nowMs: () => number; readonly random: () => number
  readonly exportV3UiContracts: () => V3OwnerUiContractsBundle
  readonly impartHeartMethodScroll: (scrollId: string) => KernelCommandResult
  readonly performSectClearLawfulExit?: () => void
  readonly performM6Action?: (cmd: M6ActionCommand) => M6ActionResult
  readonly recordDungeonCleared?: () => void
  readonly onKyNgoCombatTrialSettled?: (settlement: KyNgoCombatTrialSettlement) => void
  readonly syncAll: () => void
}

const CONVOY_AMBUSH_CART_PRESSURE_INTERVAL_SEC = 3.0

function resolvePlayerAnchor(deps: SessionWorldActivityDeps): WorldPoint {
  return deps.combatRuntime?.getPlayerWorldPosition() ?? deps.getSlices().world.position
}

function readLiveActivityEnergy(kernel: GameKernel, slices: SaveV1SlicesBundle): number {
  if (kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    return kernel.getDetachedSlice<{ readonly activityEnergy: number }>(RESOURCE_POOLS_MODULE_ID)?.activityEnergy ?? 0
  }
  return slices.resourcePools?.activityEnergy ?? 360
}

function spendLiveActivityEnergy(kernel: GameKernel, slices: SaveV1SlicesBundle, amount: number): boolean {
  if (kernel.hasModule(RESOURCE_POOLS_MODULE_ID)) {
    return kernel.dispatchCommand({ moduleId: RESOURCE_POOLS_MODULE_ID, action: 'spend_pool', payload: { poolKey: 'activityEnergy', amount } }).ok
  }
  return slices.resourcePools ? spendResourcePool(slices.resourcePools, 'activityEnergy', amount).ok : false
}

function sumPositiveRecordValues(record: Readonly<Record<string, number>> | undefined): number {
  let total = 0
  if (!record) return total
  for (const val of Object.values(record)) {
    if (Number.isFinite(val) && val > 0) total += Math.trunc(val)
  }
  return total
}

function countDungeonsEntered(slices: SaveV1SlicesBundle, sessionCount: number): number {
  const clears = sumPositiveRecordValues(slices.dungeonReward?.dungeonClearCounts)
  const activeFlag = slices.dungeonReward?.activeDungeonId ? 1 : 0
  const storyFlag = slices.world.storyFlags.prologue_dungeon_entered ? 1 : 0
  return Math.max(sessionCount, clears + activeFlag, storyFlag)
}

function persistNpcAffinity(
  kernel: GameKernel, slices: SaveV1SlicesBundle, npcId: string, affinity: number, fallbackMap: Record<string, number>,
): void {
  const clamped = clampNpcAffinity(affinity)
  fallbackMap[npcId] = clamped
  if (kernel.hasModule(DUONG_THANH_MODULE_ID)) {
    kernel.dispatchCommand({ moduleId: DUONG_THANH_MODULE_ID, action: 'set_npc_affinity', payload: { npcId, affinity: clamped } })
  }
  if (slices.duongThanh) slices.duongThanh.npcAffinityById[npcId] = clamped
}

function applyPrologueRewardBundle(slices: SaveV1SlicesBundle, kernel: GameKernel, rewards: WuxiaRewardBundle, nowMs: number): void {
  const { progression, equipment } = ensureM2SlicesPresent(slices)
  const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
  const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
  const hasHomestead = kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)
  applyWuxiaRewards(rewards, {
    playerSlice: slices.player, progressionSlice: progression, equipmentSlice: equipment,
    economySlice: professionEconomy, wuxiaSlice, nowMs,
    selfLucCanSum: resolveSessionSelfCultivatedStats(slices, kernel).lucCanSum,
    onSixArtExp: hasHomestead
      ? (artKey, baseExpGain) => {
          kernel.dispatchCommand({
            moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'complete_six_art_craft',
            payload: { artKey, activityEnergyCost: 0, status: 'awarded', baseExpGain },
          })
        }
      : undefined,
  }, { bypassDailySilverCap: true })
  syncEquipmentSilverToKernel(kernel, slices)
}

export class SessionWorldActivityManager {
  readonly dungeonArena: DungeonArenaRuntime
  readonly sectExitTrial: SectExitTrialRuntime
  readonly convoyEscort: ConvoyEscortRuntime
  readonly kyNgoCombatTrial = new KyNgoCombatTrialHelper()
  private convoySilverSettled = false
  private convoyRunning = false
  private convoyCartPressureAccumSec = 0
  private dungeonsEnteredCount = 0
  private readonly npcAffinityFallback: Record<string, number> = {}
  private readonly grantedDialogueFallback = new Set<string>()
  private readonly questSpar = new SectQuestSparTracker()
  private readonly goldenBossDamageByActorId = new Map<string, number>()

  constructor(private readonly deps: SessionWorldActivityDeps) {
    this.dungeonArena = new DungeonArenaRuntime(deps.vitals)
    this.sectExitTrial = new SectExitTrialRuntime(deps.vitals)
    this.convoyEscort = new ConvoyEscortRuntime(deps.vitals)
    this.deps.combatRuntime?.setActivityCallbacks({
      onDynamicActorDamaged: (ev) => this.handleDynamicActorDamaged(ev.tag, ev.target, ev.rawDamage, ev.killerId, ev.nowMs),
      onWorldEnemyHit: (ev) => this.handleWorldEnemyHit(ev.target, ev.hpDamage, ev.nowMs),
      onWorldEnemyDefeated: (ev) => this.handleWorldEnemyDefeated(ev.target, ev.killerId),
      onPlayerDefeatedInActivity: (ev) => this.handlePlayerDefeatedInActivity(ev.nowMs),
      onNonLethalSparFloorReached: (ev) => this.handleNonLethalSparFinished(ev.winner, ev.sparActor),
    })
  }

  private buildHelperContext(): DungeonActivityHelperContext {
    return {
      dungeonArena: this.dungeonArena,
      sectExitTrial: this.sectExitTrial,
      kyNgoCombatTrial: this.kyNgoCombatTrial,
      hasActiveEscortConvoy: () => this.getActiveEscortConvoy()?.status === 'in_progress',
      getSlices: this.deps.getSlices,
      kernel: this.deps.kernel,
      vitals: this.deps.vitals,
      combatRuntime: this.deps.combatRuntime,
      getPlayerCombatEntity: this.deps.getPlayerCombatEntity,
      nowMs: this.deps.nowMs,
      random: this.deps.random,
      syncAll: this.deps.syncAll,
      syncDynamicActorsAfterZoneReset: () => this.syncDynamicActorsAfterZoneReset(),
      onDungeonEntered: () => { this.dungeonsEnteredCount += 1 },
    }
  }

  resetRuntime(): void {
    const nowMs = this.deps.nowMs()
    const slices = this.deps.getSlices()
    this.dungeonArena.retreatFromArena(nowMs)
    this.sectExitTrial.retreat(nowMs)
    this.convoyEscort.abandonEscort(nowMs)
    this.kyNgoCombatTrial.reset()
    this.questSpar.reset()
    this.deps.combatRuntime?.clearDynamicEncounterActors()
    if (slices.dungeonReward) slices.dungeonReward.activeDungeonId = null
    if (isDungeonInstanceZoneId(slices.world.currentZoneId)) {
      const recovered = resolveReturnZoneAndPosition(DU_TIEN_DAO_ZONE_ID, null)
      if (recovered) {
        slices.world.currentZoneId = recovered.zoneId
        slices.world.position = recovered.position
      }
    }
    this.convoySilverSettled = false
    this.convoyRunning = false
    this.convoyCartPressureAccumSec = 0
    this.goldenBossDamageByActorId.clear()
  }

  syncDynamicActorsAfterZoneReset(): void {
    this.questSpar.reset()
    const nowMs = this.deps.nowMs()
    const slices = this.deps.getSlices()
    const zoneId = slices.world.currentZoneId
    const anchor = resolvePlayerAnchor(this.deps)
    const ctx = this.buildHelperContext()
    syncArenaActorsAfterZoneResetHelper(ctx, slices, zoneId, anchor, nowMs)
    syncSectExitActorsAfterZoneResetHelper(ctx, zoneId, anchor, nowMs)
    const convoySnap = this.convoyEscort.getSnapshot()
    if (convoySnap.status === 'in_progress' && convoySnap.roadZoneId === zoneId && convoySnap.ambushActive) {
      this.deps.combatRuntime?.spawnDynamicEncounterWave(buildConvoyAmbushDynamicSpecs(this.convoyEscort, zoneId, anchor), nowMs)
    }
    const fledKyNgo = this.kyNgoCombatTrial.recordZoneChanged(zoneId, nowMs)
    if (fledKyNgo) this.handleKyNgoCombatSettled(fledKyNgo)
  }

  startKyNgoCombatTrial(choiceId: string): { readonly ok: boolean; readonly reason?: string; readonly state?: KyNgoCombatTrialSnapshot } {
    return startSessionKyNgoCombatTrial({
      choiceId,
      slices: this.deps.getSlices(),
      nowMs: this.deps.nowMs(),
      trial: this.kyNgoCombatTrial,
      combatRuntime: this.deps.combatRuntime,
    })
  }

  getActiveKyNgoCombatTrial(): KyNgoCombatTrialSnapshot | null {
    return this.kyNgoCombatTrial.getSnapshot()
  }

  private handleKyNgoCombatSettled(settlement: KyNgoCombatTrialSettlement): void {
    if (settlement.dynamicTag !== BAC_MINH_SAT_TRAN_TAG) {
      this.deps.combatRuntime?.clearDynamicEncounterActors(settlement.dynamicTag)
    }
    if (settlement.result === 'victory') {
      this.deps.combatRuntime?.pushActivityCallout(resolveKyNgoTrialVictoryCalloutKey(settlement.dynamicTag), 'water')
    }
    this.deps.onKyNgoCombatTrialSettled?.(settlement)
  }

  stepTick(dtSeconds: number, nowMs: number): void {
    const activeKyNgoTag = this.kyNgoCombatTrial.getActiveDynamicTag()
    if (activeKyNgoTag === BAC_MINH_SAT_TRAN_TAG) {
      const satSettled = this.deps.combatRuntime?.consumePendingSatTranSettlement()
      if (satSettled) {
        this.kyNgoCombatTrial.reset()
        this.handleKyNgoCombatSettled({
          spawnId: satSettled.spawnId, stepId: 'kn_08c', choiceId: satSettled.choiceId,
          dynamicTag: BAC_MINH_SAT_TRAN_TAG, result: satSettled.result, settledAtMs: satSettled.settledAtMs,
        })
      }
    } else if (activeKyNgoTag) {
      const fledSummit = checkKyNgoSummitFleeSettlement({
        trial: this.kyNgoCombatTrial,
        slices: this.deps.getSlices(),
        playerPos: resolvePlayerAnchor(this.deps),
        nowMs,
      })
      if (fledSummit) {
        this.handleKyNgoCombatSettled(fledSummit)
      } else {
        const playerAlive = this.deps.getPlayerCombatEntity()?.alive !== false
        if (playerAlive && this.deps.combatRuntime && !this.deps.combatRuntime.hasDynamicActorsWithTag(activeKyNgoTag)) {
          const settled = this.kyNgoCombatTrial.reconcileNoLivingTaggedActors(nowMs)
          if (settled) this.handleKyNgoCombatSettled(settled)
        }
      }
    }
    if (!this.convoyRunning) return
    const snap = this.convoyEscort.getSnapshot()
    if (snap.status !== 'in_progress') {
      this.convoyRunning = false
      return
    }
    const currentZoneId = this.deps.getSlices().world.currentZoneId
    if (snap.roadZoneId && currentZoneId !== snap.roadZoneId) return
    if (snap.ambushActive) {
      if (this.deps.combatRuntime && !this.deps.combatRuntime.hasDynamicActorsWithTag('convoy_escort')) {
        this.spawnConvoyAmbushWave(currentZoneId, nowMs)
      }
      this.stepConvoyAmbushPressure(dtSeconds, snap.livingBanditCount, nowMs)
      return
    }
    const tickRes = this.convoyEscort.tick(dtSeconds, nowMs)
    if (tickRes.ambushSpawned) {
      this.convoyCartPressureAccumSec = 0
      this.spawnConvoyAmbushWave(currentZoneId, nowMs)
    }
    this.settleConvoySilverIfCompleted(nowMs)
  }

  enterDungeonArena(dungeonId: string): { ok: boolean; reason?: string; state?: DungeonArenaState } {
    return executeEnterDungeonArenaHelper(this.buildHelperContext(), dungeonId)
  }

  getActiveDungeonArena(): DungeonArenaState | null {
    const snap = this.dungeonArena.getSnapshot()
    return !snap.dungeonId || snap.stage === 'idle' || snap.stage === 'retreated' ? null : snap
  }

  retreatDungeonArena(): { ok: boolean; previousZoneId?: string } {
    return executeRetreatDungeonArenaHelper(this.buildHelperContext())
  }

  startSectExitTrial(formationId: string): { ok: boolean; reason?: string; state?: SectExitTrialState } {
    const slices = this.deps.getSlices(); const nowMs = this.deps.nowMs()
    if (
      isDungeonInstanceZoneId(slices.world.currentZoneId) ||
      this.dungeonArena.getSnapshot().stage === 'wave_1_elites' ||
      this.dungeonArena.getSnapshot().stage === 'wave_2_elites' ||
      this.dungeonArena.getSnapshot().stage === 'wave_3_boss'
    ) {
      return { ok: false, reason: 'dungeon_blocks_sect_exit' }
    }
    const sect = ensureSectSlicePresent(slices)
    const sectStateRecord = sect.activeSectId ? (sect.sectStateById[sect.activeSectId] ??= {}) : undefined
    const res = this.sectExitTrial.startTrial({
      formationId: formationId as SectExitFormationId, playerEntity: resolveLivePlayer(this.deps),
      previousZoneId: slices.world.currentZoneId, realmId: slices.player.realmId, nowMs, sectStateRecord,
    })
    if (!res.ok) return { ok: false, reason: res.reason }
    const def = SECT_EXIT_FORMATIONS[formationId as SectExitFormationId]
    const anchor = def && slices.world.currentZoneId === def.arenaZoneId ? def.arenaCenter : resolvePlayerAnchor(this.deps)
    this.deps.combatRuntime?.spawnDynamicEncounterWave(
      buildSectExitDynamicSpecs(this.sectExitTrial, slices.world.currentZoneId, anchor), nowMs,
    )
    return { ok: true, state: this.sectExitTrial.getSnapshot() }
  }

  getActiveSectExitTrial(): SectExitTrialState | null {
    const snap = this.sectExitTrial.getSnapshot()
    return !snap.formationId || snap.status === 'idle' || snap.status === 'retreated' ? null : snap
  }

  retreatSectExitTrial(): { readonly ok: boolean; readonly returnZoneId?: ZoneId | null; readonly penaltySilver: number } {
    const res = this.sectExitTrial.retreat(this.deps.nowMs())
    this.deps.combatRuntime?.clearDynamicEncounterActors('sect_exit_trial')
    return { ok: res.ok, returnZoneId: res.returnZoneId, penaltySilver: res.penaltySilver }
  }

  startEscortConvoy(routeId: string): { ok: boolean; reason?: string; state?: ConvoyEscortState } {
    const slices = this.deps.getSlices(); const nowMs = this.deps.nowMs()
    const { equipment } = ensureM2SlicesPresent(slices)
    const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
    const utcDayBucket = getUtcDayBucket(nowMs)
    if (utcDayBucket > professionEconomy.dailyConvoyUtcDayBucket) {
      professionEconomy.dailyConvoyUtcDayBucket = utcDayBucket; professionEconomy.dailyConvoyCount = 0
    }
    const res = this.convoyEscort.startEscort({
      routeId: routeId as ConvoyEscortRouteId, playerRealmId: slices.player.realmId, nowMs,
      dailyConvoyCount: professionEconomy.dailyConvoyCount,
      availableSilver: Math.max(0, Math.floor(equipment.silver)),
      availableActivityEnergy: readLiveActivityEnergy(this.deps.kernel, slices),
      silverPayoutBonusPct: getOriginPassiveModifiers(slices.player.originId).convoySilverBonusPct,
      spendActivityEnergy: (amount) => spendLiveActivityEnergy(this.deps.kernel, slices, amount),
      spendDepositSilver: (dep) => { if (equipment.silver < dep) return false; equipment.silver -= dep; return true },
    })
    if (!res.ok) return { ok: false, reason: res.reason }
    professionEconomy.dailyConvoyCount += 1
    const convoyPayload = {
      convoyId: `pve_${nowMs}_${routeId}`, routeId, activityCostOnComplete: 0,
      rewardSilver: this.convoyEscort.getSnapshot().silverPayout,
    }
    if (this.deps.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
      this.deps.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'start_pve_convoy', payload: convoyPayload })
    } else if (slices.sixArtsHomestead) {
      slices.sixArtsHomestead.activePveConvoyState = { ...convoyPayload, startedAtMs: nowMs }
    }
    this.convoySilverSettled = false; this.convoyRunning = true; this.convoyCartPressureAccumSec = 0
    this.deps.syncAll()
    return { ok: true, state: this.convoyEscort.getSnapshot() }
  }

  getActiveEscortConvoy(): ConvoyEscortState | null {
    this.settleConvoySilverIfCompleted(this.deps.nowMs())
    const snap = this.convoyEscort.getSnapshot()
    return !snap.routeId || snap.status === 'idle' ? null : snap
  }

  abandonEscortConvoy(): { ok: boolean; depositLost: number } {
    const res = this.convoyEscort.abandonEscort(this.deps.nowMs())
    this.deps.combatRuntime?.clearDynamicEncounterActors('convoy_escort')
    const slices = this.deps.getSlices()
    if (this.deps.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
      this.deps.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'abandon_pve_convoy' })
    } else if (slices.sixArtsHomestead) {
      slices.sixArtsHomestead.activePveConvoyState = null
    }
    this.convoyRunning = false
    this.convoyCartPressureAccumSec = 0
    if (res.ok) this.deps.syncAll()
    return { ok: res.ok, depositLost: res.depositLost }
  }

  settleConvoySilverIfCompleted(nowMs: number): number {
    if (this.convoySilverSettled) return 0
    const snap = this.convoyEscort.getSnapshot()
    if (snap.status !== 'completed' && snap.status !== 'cart_broken') return 0
    this.convoySilverSettled = true
    this.deps.combatRuntime?.clearDynamicEncounterActors('convoy_escort')
    const slices = this.deps.getSlices()
    if (this.deps.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
      this.deps.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'abandon_pve_convoy' })
    } else if (slices.sixArtsHomestead) {
      slices.sixArtsHomestead.activePveConvoyState = null
    }
    if (snap.status === 'cart_broken') {
      this.deps.syncAll()
      return 0
    }
    const { equipment } = ensureM2SlicesPresent(slices)
    const { professionEconomy } = ensureM4SlicesPresent(slices, nowMs)
    if (snap.depositReturned > 0) {
      equipment.silver = Math.max(0, Math.floor(equipment.silver) + snap.depositReturned)
    }
    const selfLucCanSum = resolveSessionSelfCultivatedStats(slices, this.deps.kernel).lucCanSum
    const outcome = snap.silverPayout > 0
      ? creditSilver(equipment, professionEconomy.silverLedger, snap.silverPayout, 'convoy', selfLucCanSum, nowMs)
      : { credited: 0 }
    this.deps.kernel.emitEvent('homestead:pve_convoy_completed', { rewardSilver: outcome.credited })
    syncEquipmentSilverToKernel(this.deps.kernel, slices)
    this.deps.syncAll()
    return outcome.credited
  }

  claimPrologueMilestone(milestoneId: string): { ok: boolean; reason?: string } {
    this.deps.syncAll()
    const slices = this.deps.getSlices(); const nowMs = this.deps.nowMs()
    const wuxiaSlice = ensureM5SlicePresent(slices, nowMs)
    const signals = extractPrologueSignalsFromUiState({
      currentZoneId: slices.world.currentZoneId, visitedZoneIds: slices.world.unlockedZoneIds,
      activeSectId: slices.sect?.activeSectId ?? slices.player.sectId ?? null,
      v3Contracts: this.deps.exportV3UiContracts(), questReceipts: wuxiaSlice.questReceipts,
      dungeonsEnteredCount: countDungeonsEntered(slices, this.dungeonsEnteredCount),
      enemiesDefeatedCount: worldEnemyKills(slices.world),
    })
    const outcome = claimPrologueMilestoneRule({
      stepId: milestoneId, signals, nowMs, receipts: wuxiaSlice.questReceipts,
      onApplyRewards: (rewards) => applyPrologueRewardBundle(slices, this.deps.kernel, rewards, nowMs),
    })
    if (!outcome.ok) return { ok: false, reason: outcome.reason }
    this.deps.syncAll()
    return { ok: true }
  }

  getNpcAffinity(npcId: string): number {
    const slices = this.deps.getSlices()
    const dtKernel = this.deps.kernel.hasModule(DUONG_THANH_MODULE_ID)
      ? this.deps.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID) : undefined
    const raw = dtKernel?.npcAffinityById[npcId] ?? slices.duongThanh?.npcAffinityById[npcId] ?? this.npcAffinityFallback[npcId] ?? 0
    return clampNpcAffinity(raw)
  }

  getGrantedNpcDialogueNodeIds(npcId: string): readonly string[] {
    const prefix = `npc_dlg_${npcId}__`
    const dtKernel = this.deps.kernel.hasModule(DUONG_THANH_MODULE_ID)
      ? this.deps.kernel.getDetachedSlice<DuongThanhState>(DUONG_THANH_MODULE_ID) : undefined
    const receipts = dtKernel?.claimedAffinityReceiptIds ?? this.deps.getSlices().duongThanh?.claimedAffinityReceiptIds ?? []
    const out = new Set<string>()
    for (const id of receipts) { if (id.startsWith(prefix)) out.add(id.slice(prefix.length)) }
    for (const id of this.grantedDialogueFallback) { if (id.startsWith(prefix)) out.add(id.slice(prefix.length)) }
    return [...out]
  }

  recordNpcDialogueAffinityOnce(npcId: string, nodeId: string, delta: number): NpcDialogueAffinityOnceResult {
    if (!npcId || !nodeId) return { ok: false, applied: false, npcId, affinity: this.getNpcAffinity(npcId), affinityDelta: 0 }
    const receiptId = `npc_dlg_${npcId}__${nodeId}`
    if (this.deps.kernel.hasModule(DUONG_THANH_MODULE_ID)) {
      const res = this.deps.kernel.dispatchCommand({
        moduleId: DUONG_THANH_MODULE_ID, action: 'record_dialogue_affinity_once', payload: { npcId, nodeId, delta },
      })
      if (!res.ok) return { ok: false, applied: false, npcId, affinity: this.getNpcAffinity(npcId), affinityDelta: 0 }
      const applied = Boolean(res.data?.applied)
      const affinity = clampNpcAffinity(Number(res.data?.affinity ?? this.getNpcAffinity(npcId)))
      const affinityDelta = Number(res.data?.affinityDelta ?? 0)
      this.npcAffinityFallback[npcId] = affinity
      if (applied) { this.grantedDialogueFallback.add(receiptId); this.deps.syncAll() }
      return { ok: true, applied, npcId, affinity, affinityDelta }
    }
    const current = this.getNpcAffinity(npcId)
    if (this.grantedDialogueFallback.has(receiptId)) return { ok: true, applied: false, npcId, affinity: current, affinityDelta: 0 }
    const next = clampNpcAffinity(current + (Number.isFinite(delta) ? delta : 0))
    this.grantedDialogueFallback.add(receiptId)
    persistNpcAffinity(this.deps.kernel, this.deps.getSlices(), npcId, next, this.npcAffinityFallback)
    this.deps.syncAll()
    return { ok: true, applied: true, npcId, affinity: next, affinityDelta: next - current }
  }

  interactNpcPort(action: NpcPortRequest): NpcPortResult {
    if (action.kind === 'gift') return this.handleNpcGift(action.npcId, action.itemId)
    if (action.kind === 'spar') return this.questSpar.active ? { ok: false, npcId: action.npcId, reason: 'locked_in_combat' } : this.handleNpcSpar(action.npcId)
    return this.handleNpcImpart(action.npcId, action.scrollId, action.offerId)
  }

  private spawnConvoyAmbushWave(zoneId: ZoneId, nowMs: number): void {
    const specs = buildConvoyAmbushDynamicSpecs(this.convoyEscort, zoneId, resolvePlayerAnchor(this.deps))
    if (specs.length > 0) this.deps.combatRuntime?.spawnDynamicEncounterWave(specs, nowMs)
  }

  private stepConvoyAmbushPressure(dtSeconds: number, livingCount: number, nowMs: number): void {
    this.convoyCartPressureAccumSec += Math.max(0, dtSeconds)
    if (this.convoyCartPressureAccumSec < CONVOY_AMBUSH_CART_PRESSURE_INTERVAL_SEC) return
    this.convoyCartPressureAccumSec = 0
    const res = this.convoyEscort.applyBanditDamageToCart(Math.max(1, livingCount) * 18, nowMs)
    if (res.status === 'cart_broken') this.settleConvoySilverIfCompleted(nowMs)
  }

  private handleDynamicActorDamaged(
    tag: string, target: WorldEnemyActor, rawDamage: number, killerId: string, nowMs: number,
  ): { readonly appliedHpDamage: number; readonly targetKilled: boolean } | void {
    const cr = this.deps.combatRuntime
    return executeDynamicActorDamaged(tag, {
      arena: this.dungeonArena, sectExitTrial: this.sectExitTrial, convoyEscort: this.convoyEscort,
      zoneId: this.deps.getSlices().world.currentZoneId, anchor: resolvePlayerAnchor(this.deps), nowMs, target, rawDamage, killerId,
      spawnWave: (specs, t) => cr?.spawnDynamicEncounterWave(specs, t), clearActors: (t) => cr?.clearDynamicEncounterActors(t),
      pushCallout: (text) => cr?.pushActivityCallout(text), isPlayerInvulnerable: () => cr?.isPlayerInvulnerable() ?? false,
      getPlayerMinHp: () => cr?.getPlayerSelfNonLethalFloorHp() ?? 0, tryTriggerLethalGuard: () => cr?.tryTriggerPlayerLethalGuard() ?? false,
      onDungeonVictory: (_bonus) => { this.deps.recordDungeonCleared?.(); this.deps.syncAll() },
      onSectVictory: () => {
        const formation = this.sectExitTrial.getSnapshot().formationId
        if (formation) this.recordSectQuestEvent('clear_exit_formation', formation)
        this.deps.performSectClearLawfulExit?.(); this.deps.syncAll()
      },
      resetConvoyPressure: () => { this.convoyCartPressureAccumSec = 0 },
    })
  }

  private handleWorldEnemyHit(target: WorldEnemyActor, hpDamage: number, nowMs: number): void {
    const bossId = target.spawnSpec.templateId
    if (!Object.prototype.hasOwnProperty.call(GOLDEN_WORLD_BOSS_LOCATORS, bossId) || hpDamage <= 0) return
    const rounded = Math.max(0, Math.round(hpDamage))
    if (rounded <= 0) return
    const dungeonSlice = ensureM6SlicePresent(this.deps.getSlices(), nowMs)
    syncDungeonSchedule(dungeonSlice, nowMs)
    const nextAccum = (this.goldenBossDamageByActorId.get(target.id) ?? 0) + rounded
    this.goldenBossDamageByActorId.set(target.id, nextAccum)
    dungeonSlice.weeklyWorldBossDamage = Math.max(dungeonSlice.weeklyWorldBossDamage, nextAccum)
  }

  private readonly settledDefeats = new WeakSet<WorldEnemyActor>()
  private handleWorldEnemyDefeated(target: WorldEnemyActor, killerId: string): void {
    if (target.combatEntity.alive || this.settledDefeats.has(target)) return
    this.settledDefeats.add(target)
    if (target.dynamicTag) {
      const kyNgoSettled = this.kyNgoCombatTrial.recordEnemyDefeated(target.id, target.dynamicTag, this.deps.nowMs())
      if (kyNgoSettled) this.handleKyNgoCombatSettled(kyNgoSettled)
      return
    }
    if (killerId === 'player') this.recordSectQuestEvent('defeat_spawn', target.spawnSpec.spawnId)
    const bossId = target.spawnSpec.templateId
    const accumulatedDamage = this.goldenBossDamageByActorId.get(target.id) ?? 0
    this.goldenBossDamageByActorId.delete(target.id)
    if (accumulatedDamage > 0 && Object.prototype.hasOwnProperty.call(GOLDEN_WORLD_BOSS_LOCATORS, bossId)) {
      this.deps.performM6Action?.({
        kind: 'golden_boss_contribute',
        bossId,
        damageDealt: Math.max(1, accumulatedDamage),
        skipWeeklyDamageIncrement: accumulatedDamage > 0,
      })
    }
    const contract = this.deps.getSlices().dungeonReward?.activeAssassinContract
    if (contract && doesEnemyMatchActiveAssassinContract(target, contract)) {
      this.deps.performM6Action?.({ kind: 'assassin_complete' })
    }
  }

  private handlePlayerDefeatedInActivity(nowMs: number): void {
    if (this.getActiveDungeonArena()) {
      this.dungeonArena.markPlayerDefeated(nowMs)
      this.deps.combatRuntime?.clearDynamicEncounterActors('dungeon_arena')
    }
    if (this.getActiveSectExitTrial()) {
      this.sectExitTrial.markPlayerDefeated(nowMs)
      this.deps.combatRuntime?.clearDynamicEncounterActors('sect_exit_trial')
    }
    if (this.getActiveEscortConvoy()) {
      this.abandonEscortConvoy()
    }
    const slices = this.deps.getSlices()
    if (slices.multiplayer) {
      slices.multiplayer.activeConvoy = null
    }
    if (slices.sixArtsHomestead) {
      slices.sixArtsHomestead.activePveConvoyState = null
    }
    if (this.deps.kernel.hasModule(SIX_ARTS_HOMESTEAD_MODULE_ID)) {
      this.deps.kernel.dispatchCommand({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'abandon_pve_convoy' })
    }
    if (this.kyNgoCombatTrial.getActiveDynamicTag() !== BAC_MINH_SAT_TRAN_TAG) {
      const kyNgoDefeat = this.kyNgoCombatTrial.recordPlayerDefeated(nowMs)
      if (kyNgoDefeat) this.handleKyNgoCombatSettled(kyNgoDefeat)
    }
  }

  private recordSectQuestEvent(kind: 'defeat_spawn' | 'spar_npc' | 'clear_exit_formation', targetId: string): void {
    const advanced = recordSectQuestWorldEvent({ slices: this.deps.getSlices(), kernel: this.deps.kernel, nowMs: this.deps.nowMs(), kind, targetId })
    if (advanced > 0) this.deps.syncAll()
  }

  private handleNonLethalSparFinished(winner: 'player' | 'npc', actor: WorldEnemyActor): void {
    const npcId = this.questSpar.settle(winner, actor.id, this.deps.getSlices().world.currentZoneId)
    if (npcId) this.recordSectQuestEvent('spar_npc', npcId)
    this.deps.combatRuntime?.clearDynamicEncounterActors('npc_spar')
    this.deps.combatRuntime?.pushActivityCallout(winner === 'player' ? 'Tỷ Thí Đắc Thắng!' : 'Tỷ Thí Điểm Chỉ!', 'water')
  }

  private buildNpcDialogueContext(npcId: string): NpcDialogueContext { return resolveSessionNpcDialogueContext(this.deps.getSlices(), this.deps.kernel, npcId, this.getNpcAffinity(npcId)) }

  private handleNpcGift(npcId: string, itemId: string): NpcPortResult {
    const slices = this.deps.getSlices()
    return executeActivityNpcGiftPort({
      slices,
      npcId,
      itemId,
      currentAffinity: this.getNpcAffinity(npcId),
      persistAffinity: (id, aff) => persistNpcAffinity(this.deps.kernel, slices, id, aff, this.npcAffinityFallback),
      syncAll: () => this.deps.syncAll(),
    })
  }

  startSectQuestSpar(npcId: string): NpcPortResult {
    if (this.questSpar.active || !this.deps.combatRuntime || !this.deps.getPlayerCombatEntity()?.alive || this.deps.combatRuntime.isPlayerInCombat()) return { ok: false, npcId, reason: 'locked_in_combat' }
    const res = this.handleNpcSpar(npcId)
    if (res.ok && res.sparRequest) this.questSpar.start(npcId, res.sparRequest.opponentId, this.deps.getSlices().world.currentZoneId)
    return res
  }

  private handleNpcSpar(npcId: string): NpcPortResult {
    const slices = this.deps.getSlices()
    return executeActivityNpcSparPort({
      npcId,
      ctx: this.buildNpcDialogueContext(npcId),
      zoneId: slices.world.currentZoneId,
      anchorPos: resolvePlayerAnchor(this.deps),
      nowMs: this.deps.nowMs(),
      spawnWave: (specs, ms) => this.deps.combatRuntime?.spawnDynamicEncounterWave(specs, ms),
    })
  }

  private handleNpcImpart(npcId: string, scrollId: string, offerId?: string): NpcPortResult {
    return executeActivityNpcImpartPort({
      npcId,
      scrollId,
      offerId,
      ctx: this.buildNpcDialogueContext(npcId),
      impartHeartMethodScroll: this.deps.impartHeartMethodScroll,
    })
  }
}
