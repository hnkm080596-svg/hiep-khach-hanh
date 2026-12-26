import { useUiNotificationStore } from './uiNotificationStore'
import { worldEnemyKills, type WorldSlice } from '@/core/contracts/saveSlices'
// Thin Pinia projection store for M1+M2 world HUD display state (zero gameplay formulas).

import { markRaw } from 'vue'
import { defineStore } from 'pinia'
import type { ConvoyEscortSnapshot } from '@/core/convoy/ConvoyEscortRuntime'
import type { DungeonArenaSnapshot } from '@/core/dungeon/DungeonArenaRuntime'
import type { SectExitTrialSnapshot } from '@/core/sect/SectExitTrialRuntime'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ConsignmentListing, MarketMailItem } from '@/core/contracts/professionEconomy'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { OfflineSettlementReport, SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type {
  WorldActorVisualState,
  WorldCombatStateSnapshot,
  WorldSkillSlotHudState,
} from '@/core/contracts/worldRuntime'
import {
  appendUniqueBoundedHudKey,
  areConvoyEscortSnapshotsEqual,
  areDungeonArenaSnapshotsEqual,
  areHudSkillSlotsEqual,
  areHudTargetActorsEqual,
  areLiveBossHpMapsEqual,
  areSectExitTrialSnapshotsEqual,
  buildLiveBossHpMap,
  cloneHudTargetActor as cloneTargetActor,
  resetKyNgoHudFields,
} from './worldHudSyncHelpers'
import type { SectUiSnapshot } from '@/core/orchestration/SessionM3Actions'
import type { M4UiSnapshot } from '@/core/orchestration/SessionM4Actions'
import type { M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'
import type { M6UiSnapshot } from '@/core/orchestration/SessionM6Actions'
import type { M7UiSnapshot } from '@/core/orchestration/SessionM7Actions'
import type { BottleneckRecommendation } from '@/core/cultivation/ProgressionBottleneckAdvisor'
import type { TransportConnectionMode } from '@/core/multiplayer/MultiplayerShardPort'
import type { DefeatTelemetryReport } from '@/core/world-combat/CombatDefeatTelemetry'
import type { ZoneRouteGuidance } from '@/core/world/WorldZoneGraph'
import type { ZoneId } from '@/core/foundation/ids'
import type { RealmId } from '@/core/foundation/realm'
import { createDefaultMartialSectId } from '@/core/sect/MartialSectRegistry'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { CamDaiChallengeSpec } from '@/core/homestead/CamDaiChallengeCharts'
import type { KyBanChallengeSpec } from '@/core/homestead/KyBanGomokuEngine'
import type { KyNgoActiveSpawn, KyNgoResolutionOutcome } from '@/core/ky-ngo/KyNgoContracts'
import { STARTER_ZONE_ID } from '@/data/maps/zoneIds'

export type M2DrawerId =
  | 'heart_methods'
  | 'progression'
  | 'realm'
  | 'body'
  | 'martial_arts'
  | 'equipment'
  | 'merchant'
  | 'sect'
  | 'cong_tuong_forge'
  | 'jianghu_chronicle'
  | 'dungeon_bestiary'

export interface ActiveNpcDialogState {
  readonly npcId: string
  readonly nameKey: string
  readonly dialogKey: string
  readonly kind: string
  readonly sectId?: string
  readonly professionElement?: string
  readonly blockedReason?: string
  readonly shopPriceMultiplier?: number
}

export interface WorldHudState {
  currentZoneId: ZoneId
  activeRealmId: RealmId
  activeSectId: string | null
  phaserReady: boolean
  simTickCount: number
  simElapsedSeconds: number
  playerDisplayName: string
  playerHp: number
  playerMaxHp: number
  playerMp: number
  playerMaxMp: number
  playerBattleStamina: number
  playerMaxBattleStamina: number
  playerWard: number
  playerAttackSpeed: number
  playerAlive: boolean
  isInCombat: boolean
  autoCombatEnabled: boolean
  autoAttackEnabled: boolean
  agileActive: boolean
  langBaBacMinhFusionActive: boolean
  isResting: boolean
  projectedCombatExp: number
  insightPool: number
  totalInsight: number
  stamina: number
  staminaMax: number
  chuThienRemainderSeconds: number
  skillSlots: WorldSkillSlotHudState[]
  selectedTarget: WorldActorVisualState | null
  offlineReport: OfflineSettlementReport | null
  savedAtSimSeconds: number | null
  audioMuted: boolean
  collisionDebugVisible: boolean
  activeM2Drawer: M2DrawerId | null
  dungeonDrawerRequestedTab: 'dungeons' | 'bestiary' | 'offers' | null
  dungeonDrawerTabSeq: number
  sectQuestDrawerRequested: boolean
  equippedCombatKitId: string
  projectedProfessionExp: number
  baseStats: FiveBaseStats
  effectiveStatCap: number
  offlineMaxHours: number
  professionCooldownDaysLeft: number
  progression: ProgressionSlice | null
  equipment: EquipmentSlice | null
  sectSnapshot: SectUiSnapshot | null
  unlockedRelayStationIds: string[]
  travelZones: WorldZoneDef[]
  relayModalOpen: boolean
  travelModalMode: 'relay' | 'boat'
  activeNpcDialog: ActiveNpcDialogState | null
  travelToastKey: string | null
  merchantPriceMultiplier: number
  m4Snapshot: M4UiSnapshot | null
  m4NowMs: number
  m4StatusKey: string | null
  m5Snapshot: M5UiSnapshot | null
  m5StatusKey: string | null
  m6Snapshot: M6UiSnapshot | null
  m6StatusKey: string | null
  m7Snapshot: M7UiSnapshot | null
  m7StatusKey: string | null
  m7TransportMode: TransportConnectionMode
  zoneTransitioning: boolean
  transitionTargetZoneId: string | null
  loadingProgress: number
  loadingStageKey: string
  guidedZoneId: string | null
  guidedTargetNpcId: string | null
  guidedTargetLabelKey: string | null
  guidingRoute: ZoneRouteGuidance | null
  bottlenecks: BottleneckRecommendation[]
  defeatReport: DefeatTelemetryReport | null
  v3Contracts: V3OwnerUiContractsBundle | null
  homesteadStatusKey: string | null
  activeIslandStationSpotId: string | null
  saveQuarantined: boolean
  cloudSaveFailed: boolean
  sectStatusKey: string | null
  statusSeqByChannel: Record<'m4' | 'm5' | 'm6' | 'm7' | 'homestead' | 'sect' | 'pool', number>
  settingsDrawerOpen: boolean
  authMode: 'guest' | 'login' | 'register'
  onlineUserId: string | null
  playerOriginId: string | null
  mountModalOpen: boolean
  escortModalOpen: boolean
  activeDungeonArena: DungeonArenaSnapshot | null
  activeEscortConvoy: ConvoyEscortSnapshot | null
  activeSectExitTrial: SectExitTrialSnapshot | null
  unlockedZoneIds: string[]
  defeatedSpawns: Record<string, number>
  enemyKillsTotal: number
  spawnKillCounts: Record<string, number>
  liveEnemyHpByTemplateId: Record<string, { hp: number; maxHp: number; alive: boolean }>
  npcAffinityById: Record<string, number>
  npcGrantedDialogueNodesById: Record<string, string[]>
  onlineWalletSilver: number | null
  onlineMarketLoading: boolean
  scriptedDefeatReasonKey: string | null
  playerPoisonedRemainingSec: number
  playerInternalInjuryRemainingSec: number
  storyFlags: Record<string, boolean>
  kyNgoActiveSpawn: KyNgoActiveSpawn | null
  kyNgoModalOpen: boolean
  kyNgoLastOutcome: KyNgoResolutionOutcome | null
  kyNgoAmbientToastDismissedSpawnId: string | null
  kyNgoCamDaiChallenge: { readonly choiceId: string; readonly spec: CamDaiChallengeSpec } | null
  kyNgoKyBanChallenge: { readonly choiceId: string; readonly spec: KyBanChallengeSpec } | null
  kyNgoLacThuChallenge: { readonly choiceId: string } | null
  kyNgoKneelRitual: { readonly choiceId: string; count: number; readonly targetCount: number } | null
  kyNgoCombatTrialActive: boolean
  kyNgoSatTran: { readonly active: boolean; readonly remainingSec: number; readonly durationSec: number } | null
  loggedKyNgoSpawnIds: string[]
  loggedM5RumorKeys: string[]
}

const MIN_OFFLINE_MODAL_SECONDS = 60

export const useWorldHudStore = defineStore('worldHud', {
  state: (): WorldHudState => ({
    currentZoneId: STARTER_ZONE_ID,
    activeRealmId: 'postnatal',
    activeSectId: createDefaultMartialSectId(),
    phaserReady: false,
    simTickCount: 0,
    simElapsedSeconds: 0,
    playerDisplayName: '',
    playerHp: 100,
    playerMaxHp: 100,
    playerMp: 50,
    playerMaxMp: 50,
    playerBattleStamina: 80,
    playerMaxBattleStamina: 80,
    playerWard: 0,
    playerAttackSpeed: 1,
    playerAlive: true,
    isInCombat: false,
    autoCombatEnabled: false,
    autoAttackEnabled: true,
    agileActive: false,
    langBaBacMinhFusionActive: false,
    isResting: false,
    projectedCombatExp: 0,
    insightPool: 0,
    totalInsight: 0,
    stamina: 480,
    staminaMax: 480,
    chuThienRemainderSeconds: 0,
    skillSlots: [],
    selectedTarget: null,
    offlineReport: null,
    savedAtSimSeconds: null,
    audioMuted: false,
    collisionDebugVisible: false,
    activeM2Drawer: null,
    dungeonDrawerRequestedTab: null,
    dungeonDrawerTabSeq: 0,
    sectQuestDrawerRequested: false,
    equippedCombatKitId: 'vo_mon_basic_kit',
    projectedProfessionExp: 0,
    baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
    effectiveStatCap: 300,
    offlineMaxHours: 8,
    professionCooldownDaysLeft: 0,
    progression: null,
    equipment: null,
    sectSnapshot: null,
    unlockedRelayStationIds: [],
    travelZones: [],
    relayModalOpen: false,
    travelModalMode: 'relay',
    activeNpcDialog: null,
    travelToastKey: null,
    merchantPriceMultiplier: 1,
    m4Snapshot: null,
    m4NowMs: 0,
    m4StatusKey: null,
    m5Snapshot: null,
    m5StatusKey: null,
    m6Snapshot: null,
    m6StatusKey: null,
    m7Snapshot: null,
    m7StatusKey: null,
    m7TransportMode: 'local_authoritative',
    zoneTransitioning: false,
    transitionTargetZoneId: null,
    loadingProgress: 0.16,
    loadingStageKey: 'loading.stages.prepare',
    guidedZoneId: null,
    guidedTargetNpcId: null,
    guidedTargetLabelKey: null,
    guidingRoute: null,
    bottlenecks: [],
    defeatReport: null,
    v3Contracts: null,
    homesteadStatusKey: null,
    activeIslandStationSpotId: null,
    saveQuarantined: false,
    cloudSaveFailed: false,
    sectStatusKey: null,
    statusSeqByChannel: { m4: 0, m5: 0, m6: 0, m7: 0, homestead: 0, sect: 0, pool: 0 },
    settingsDrawerOpen: false,
    authMode: 'guest',
    onlineUserId: null,
    playerOriginId: null,
    mountModalOpen: false,
    escortModalOpen: false,
    activeDungeonArena: null,
    activeEscortConvoy: null,
    activeSectExitTrial: null,
    unlockedZoneIds: [],
    defeatedSpawns: {},
    enemyKillsTotal: 0,
    spawnKillCounts: {},
    liveEnemyHpByTemplateId: {},
    npcAffinityById: {},
    npcGrantedDialogueNodesById: {},
    onlineWalletSilver: null,
    onlineMarketLoading: false,
    scriptedDefeatReasonKey: null,
    playerPoisonedRemainingSec: 0,
    playerInternalInjuryRemainingSec: 0,
    storyFlags: {},
    kyNgoActiveSpawn: null,
    kyNgoModalOpen: false,
    kyNgoLastOutcome: null,
    kyNgoAmbientToastDismissedSpawnId: null,
    kyNgoCamDaiChallenge: null,
    kyNgoKyBanChallenge: null,
    kyNgoLacThuChallenge: null,
    kyNgoKneelRitual: null,
    kyNgoCombatTrialActive: false,
    kyNgoSatTran: null,
    loggedKyNgoSpawnIds: [],
    loggedM5RumorKeys: [],
  }),
  getters: {
    isKyNgoChallengeOpen(state): boolean {
      return Boolean(
        state.kyNgoCamDaiChallenge ||
          state.kyNgoKyBanChallenge ||
          state.kyNgoLacThuChallenge ||
          state.kyNgoKneelRitual,
      )
    },
  },
  actions: {
    setPhaserReady(ready: boolean): void {
      this.phaserReady = ready
      if (ready) {
        this.loadingProgress = 1
        this.loadingStageKey = 'loading.stages.ready'
      } else {
        this.simTickCount = 0
        this.simElapsedSeconds = 0
        this.loadingProgress = 0.16
        this.loadingStageKey = 'loading.stages.prepare'
      }
    },
    setLoadingProgress(progress: number, stageKey?: string): void {
      const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0))
      this.loadingProgress = !this.phaserReady && this.loadingProgress < 1
        ? Math.max(this.loadingProgress, clamped)
        : clamped
      if (stageKey) {
        this.loadingStageKey = stageKey
      }
    },
    applySnapshot(snapshot: WorldCombatStateSnapshot): void {
      this.currentZoneId = snapshot.zoneId
      this.activeRealmId = snapshot.playerRealmId
      this.activeSectId = snapshot.playerSectId
      this.simTickCount = snapshot.simTickCount
      this.simElapsedSeconds = snapshot.simElapsedSeconds
      this.playerDisplayName = snapshot.player.displayName
      this.playerHp = snapshot.player.hp
      this.playerMaxHp = snapshot.player.maxHp
      this.playerMp = snapshot.player.mp
      this.playerMaxMp = snapshot.player.maxMp
      this.playerBattleStamina = snapshot.player.battleStamina ?? 80
      this.playerMaxBattleStamina = snapshot.player.maxBattleStamina ?? 80
      this.playerWard = snapshot.player.ward
      this.playerAttackSpeed = snapshot.player.attackSpeed ?? 1
      this.playerAlive = snapshot.player.alive
      this.scriptedDefeatReasonKey = snapshot.player.alive
        ? null
        : (snapshot.scriptedDefeatReasonKey ?? this.scriptedDefeatReasonKey)
      this.playerPoisonedRemainingSec = snapshot.player.alive
        ? (snapshot.player.activeDebuffs?.find((d) => d.visualKind === 'poisoned')?.remainingSec ?? 0)
        : 0
      this.playerInternalInjuryRemainingSec = snapshot.player.alive
        ? (snapshot.player.activeDebuffs?.find((d) => d.visualKind === 'internal_injury')?.remainingSec ?? 0)
        : 0
      this.isInCombat = snapshot.isInCombat
      this.kyNgoSatTran = snapshot.bacMinhSatTran?.active
        ? { active: true, remainingSec: snapshot.bacMinhSatTran.remainingSec, durationSec: snapshot.bacMinhSatTran.durationSec }
        : null
      this.autoCombatEnabled = snapshot.autoCombatEnabled
      this.autoAttackEnabled = snapshot.autoAttackEnabled ?? true
      const agileSlot = snapshot.skillSlots.find((s) => s.slotId === 'agile')
      this.agileActive = Boolean(agileSlot?.isActive || agileSlot?.isToggleActive)
      this.langBaBacMinhFusionActive = Boolean(agileSlot?.isFusionActive || snapshot.player.langBaBacMinhFusionActive)
      this.isResting = snapshot.isResting
      this.projectedCombatExp = snapshot.combatExp
      this.insightPool = snapshot.insightCurrent
      this.totalInsight = snapshot.totalInsightGained
      this.stamina = snapshot.staminaCurrent
      this.staminaMax = snapshot.staminaMax
      this.chuThienRemainderSeconds = snapshot.chuThienRemainderSeconds
      if (!areHudSkillSlotsEqual(this.skillSlots, snapshot.skillSlots)) {
        this.skillSlots = snapshot.skillSlots.map((slot) => ({ ...slot }))
      }
      const target = snapshot.selectedTargetId
        ? snapshot.enemies.find((enemy) => enemy.id === snapshot.selectedTargetId)
        : undefined
      if (!areHudTargetActorsEqual(this.selectedTarget, target)) {
        this.selectedTarget = cloneTargetActor(target)
      }

      const liveBossMap = buildLiveBossHpMap(snapshot.enemies)
      if (!areLiveBossHpMapsEqual(this.liveEnemyHpByTemplateId, liveBossMap)) {
        this.liveEnemyHpByTemplateId = liveBossMap
      }

      if (
        this.savedAtSimSeconds !== null &&
        this.simElapsedSeconds - this.savedAtSimSeconds >= 2.5
      ) {
        this.savedAtSimSeconds = null
      }
    },
    syncM2State(payload: {
      readonly slices: SaveV1SlicesBundle
      readonly effectiveStatCap: number
      readonly offlineMaxHours: number
      readonly professionCooldownDaysLeft: number
    }): void {
      this.equippedCombatKitId = payload.slices.combat.equippedCombatKitId
      this.projectedProfessionExp = payload.slices.player.professionExp
      this.playerOriginId = payload.slices.player.originId ?? null
      this.baseStats = { ...payload.slices.player.baseStats }
      this.effectiveStatCap = payload.effectiveStatCap
      this.offlineMaxHours = payload.offlineMaxHours
      this.professionCooldownDaysLeft = payload.professionCooldownDaysLeft
      this.progression = payload.slices.progression ? markRaw(structuredClone(payload.slices.progression)) : null
      this.equipment = payload.slices.equipment ? markRaw(structuredClone(payload.slices.equipment)) : null
      this.unlockedZoneIds = [...payload.slices.world.unlockedZoneIds]
      this.storyFlags = { ...payload.slices.world.storyFlags }
      this.defeatedSpawns = { ...payload.slices.world.defeatedSpawns }
      this.enemyKillsTotal = worldEnemyKills(payload.slices.world)
      this.spawnKillCounts = { ...payload.slices.world.spawnKillCounts }
      this.kyNgoActiveSpawn = payload.slices.wuxiaContent?.kyNgoV1?.activeSpawn
        ? markRaw(structuredClone(payload.slices.wuxiaContent.kyNgoV1.activeSpawn))
        : null
    },
    setActiveM2Drawer(drawer: M2DrawerId | null): void { this.activeM2Drawer = this.activeM2Drawer === drawer ? null : drawer; if (this.activeM2Drawer !== 'jianghu_chronicle') this.sectQuestDrawerRequested = false },
    openM2Drawer(drawer: M2DrawerId): void {
      this.activeM2Drawer = drawer
    },
    resetSessionHudState(): void {
      const muted = this.audioMuted
      this.$reset()
      this.audioMuted = muted
    },
    requestDungeonDrawerTab(tab: 'dungeons' | 'bestiary' | 'offers'): void {
      this.dungeonDrawerRequestedTab = tab
      this.dungeonDrawerTabSeq += 1
    },
    setOfflineReport(report: OfflineSettlementReport | null): void {
      this.offlineReport = null
      if (!report || report.idempotentDuplicate || report.clampedElapsedSeconds < MIN_OFFLINE_MODAL_SECONDS) return
      const seconds = report.clampedElapsedSeconds
      if (seconds <= 300 && !report.wasCapped && !report.chuThienMinorGained && !report.chuThienMajorGained && !report.chuThienPerfectGained) {
        useUiNotificationStore().pushToast({ key: 'offline.brief', durationMs: 6000,
          params: { seconds, insight: report.insightGained.toFixed(1), stamina: Math.floor(report.staminaRecovered) } })
        return
      }
      this.offlineReport = { ...report, nguCanDelta: { ...report.nguCanDelta } }
    },
    dismissOfflineReport(): void {
      this.offlineReport = null
    },
    markSaved(): void {
      this.savedAtSimSeconds = this.simElapsedSeconds
    },
    setAudioMuted(muted: boolean): void {
      this.audioMuted = muted
    },
    setCollisionDebugVisible(visible: boolean): void {
      this.collisionDebugVisible = visible
    },
    syncM3State(payload: {
      readonly sectSnapshot: SectUiSnapshot
      readonly unlockedRelayStationIds: readonly string[]
      readonly travelZones: readonly WorldZoneDef[]
      readonly merchantPriceMultiplier: number
    }): void {
      this.sectSnapshot = markRaw(structuredClone(payload.sectSnapshot))
      this.unlockedRelayStationIds = [...payload.unlockedRelayStationIds]
      this.travelZones = markRaw(structuredClone([...payload.travelZones]))
      this.merchantPriceMultiplier = payload.merchantPriceMultiplier
    },
    setRelayModalOpen(open: boolean, mode?: 'relay' | 'boat'): void {
      this.relayModalOpen = open
      this.travelModalMode = mode ?? 'relay'
    },
    setActiveNpcDialog(dialog: ActiveNpcDialogState | null): void {
      this.activeNpcDialog = dialog ? { ...dialog } : null
    },
    setTravelToastKey(key: string | null): void {
      this.travelToastKey = key
    },
    setMerchantPriceMultiplier(mult: number): void {
      this.merchantPriceMultiplier = mult
    },
    syncM4State(snapshot: M4UiSnapshot, nowMs: number): void {
      this.m4Snapshot = markRaw(structuredClone(snapshot))
      this.m4NowMs = nowMs
    },
    setM4StatusKey(key: string | null): void {
      this.m4StatusKey = key
      if (key !== null) this.statusSeqByChannel.m4 += 1
    },
    syncM5State(snapshot: M5UiSnapshot, nowMs?: number): void {
      this.m5Snapshot = markRaw(structuredClone(snapshot))
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
    },
    setM5StatusKey(key: string | null): void {
      this.m5StatusKey = key
      if (key !== null) this.statusSeqByChannel.m5 += 1
    },
    syncM6State(snapshot: M6UiSnapshot, nowMs?: number): void {
      this.m6Snapshot = markRaw(structuredClone(snapshot))
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
    },
    setM6StatusKey(key: string | null): void {
      this.m6StatusKey = key
      if (key !== null) this.statusSeqByChannel.m6 += 1
    },
    syncM7State(
      snapshot: M7UiSnapshot,
      nowMs?: number,
      transportMode?: TransportConnectionMode,
    ): void {
      this.m7Snapshot = markRaw(structuredClone(snapshot))
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
      if (transportMode) {
        this.m7TransportMode = transportMode
      }
    },
    setM7StatusKey(key: string | null): void {
      this.m7StatusKey = key
      if (key !== null) this.statusSeqByChannel.m7 += 1
    },
    setZoneTransition(transitioning: boolean, zoneId: string | null = null): void {
      this.zoneTransitioning = transitioning
      this.transitionTargetZoneId = transitioning ? zoneId : null
      if (transitioning) {
        this.loadingProgress = 0.14
        this.loadingStageKey = 'loading.stages.disposePrev'
      } else {
        this.loadingProgress = 1
        this.loadingStageKey = 'loading.stages.ready'
      }
    },
    setGuidingGuidance(
      zoneId: string | null,
      route: ZoneRouteGuidance | null,
      targetNpcId: string | null = null,
      targetLabelKey: string | null = null,
    ): void {
      this.guidedZoneId = zoneId
      this.guidedTargetNpcId = zoneId ? targetNpcId : null
      this.guidedTargetLabelKey = zoneId ? targetLabelKey : null
      this.guidingRoute = route ? markRaw(structuredClone(route)) : null
    },
    syncM9Guidance(payload: {
      readonly bottlenecks: readonly BottleneckRecommendation[]
      readonly defeatReport: DefeatTelemetryReport | null
    }): void {
      this.bottlenecks = payload.bottlenecks.map((b) => ({ ...b }))
      this.defeatReport = payload.defeatReport ? markRaw(structuredClone(payload.defeatReport)) : null
    },
    syncV3Contracts(bundle: V3OwnerUiContractsBundle): void {
      this.v3Contracts = markRaw(structuredClone(bundle))
    },
    setHomesteadStatusKey(key: string | null): void {
      this.homesteadStatusKey = key
      if (key !== null) this.statusSeqByChannel.homestead += 1
    },
    setActiveIslandStationSpotId(spotId: string | null): void { this.activeIslandStationSpotId = spotId },
    setSaveQuarantined(quarantined: boolean): void { this.saveQuarantined = quarantined },
    setCloudSaveFailed(failed: boolean): void { this.cloudSaveFailed = failed },
    setSectStatusKey(key: string | null): void {
      this.sectStatusKey = key
      if (key !== null) this.statusSeqByChannel.sect += 1
    },
    bumpStatusChannelSeq(channel: 'm4' | 'm5' | 'm6' | 'm7' | 'homestead' | 'sect' | 'pool'): void {
      this.statusSeqByChannel[channel] += 1
    },
    setSettingsDrawerOpen(open: boolean): void { this.settingsDrawerOpen = open },
    setAuthContext(mode: 'guest' | 'login' | 'register', userId: string | null): void {
      this.authMode = mode
      this.onlineUserId = mode === 'guest' ? null : userId
    },
    setMountModalOpen(open: boolean): void { this.mountModalOpen = open },
    setEscortModalOpen(open: boolean): void { this.escortModalOpen = open },
    setActiveDungeonArena(arena: DungeonArenaSnapshot | null): void {
      if (!areDungeonArenaSnapshotsEqual(this.activeDungeonArena, arena)) this.activeDungeonArena = arena ? markRaw(structuredClone(arena)) : null
    },
    setActiveEscortConvoy(escort: ConvoyEscortSnapshot | null): void {
      if (!areConvoyEscortSnapshotsEqual(this.activeEscortConvoy, escort)) this.activeEscortConvoy = escort ? markRaw(structuredClone(escort)) : null
    },
    setActiveSectExitTrial(trial: SectExitTrialSnapshot | null): void {
      if (!areSectExitTrialSnapshotsEqual(this.activeSectExitTrial, trial)) this.activeSectExitTrial = trial ? markRaw(structuredClone(trial)) : null
    },
    syncWorldTelemetry(world: Pick<WorldSlice, 'enemyKillsTotal' | 'spawnKillCounts'> & {
      readonly unlockedZoneIds: readonly string[]
      readonly defeatedSpawns: Readonly<Record<string, number>>
      readonly storyFlags?: Readonly<Record<string, boolean>>
    }): void {
      this.unlockedZoneIds = [...world.unlockedZoneIds]
      this.defeatedSpawns = { ...world.defeatedSpawns }
      this.enemyKillsTotal = worldEnemyKills(world)
      this.spawnKillCounts = { ...world.spawnKillCounts }
      if (world.storyFlags) {
        this.storyFlags = { ...world.storyFlags }
      }
    },
    setNpcAffinity(npcId: string, affinity: number): void {
      const clamped = Math.max(0, Math.min(100, Math.round(Number.isFinite(affinity) ? affinity : 0)))
      this.npcAffinityById = { ...this.npcAffinityById, [npcId]: clamped }
    },
    setNpcGrantedDialogueNodeIds(npcId: string, nodeIds: readonly string[]): void {
      this.npcGrantedDialogueNodesById = {
        ...this.npcGrantedDialogueNodesById,
        [npcId]: [...new Set(nodeIds)],
      }
    },
    setOnlineMarketMeta(walletSilver: number | null, loading: boolean): void {
      this.onlineWalletSilver = walletSilver
      this.onlineMarketLoading = loading
    },
    applyOnlineMarketSnapshot(
      listings: readonly ConsignmentListing[],
      mail: readonly MarketMailItem[],
    ): void {
      if (!this.m4Snapshot) return
      const next = structuredClone(this.m4Snapshot)
      this.m4Snapshot = markRaw({
        ...next,
        activeMarketListings: structuredClone([...listings]),
        professionEconomy: {
          ...next.professionEconomy,
          marketMail: structuredClone([...mail]),
        },
      })
    },
    syncKyNgoState(activeSpawn: KyNgoActiveSpawn | null): void {
      this.kyNgoActiveSpawn = activeSpawn ? markRaw(structuredClone(activeSpawn)) : null
      if (!activeSpawn && this.kyNgoModalOpen && !this.kyNgoLastOutcome) {
        this.kyNgoModalOpen = false
      }
    },
    openKyNgoModal(): void {
      if (!this.kyNgoActiveSpawn) return
      this.kyNgoLastOutcome = null
      this.kyNgoModalOpen = true
    },
    openKyNgoOutcomeModal(outcome: KyNgoResolutionOutcome): void {
      this.kyNgoLastOutcome = markRaw(structuredClone(outcome))
      this.kyNgoModalOpen = true
    },
    closeKyNgoModal(): void {
      this.kyNgoModalOpen = false
      this.kyNgoLastOutcome = null
    },
    resetKyNgoUiState(): void { resetKyNgoHudFields(this) },
    hasLoggedKyNgoSpawn(spawnId: string): boolean { return this.loggedKyNgoSpawnIds.includes(spawnId) },
    markKyNgoSpawnLogged(spawnId: string): void { appendUniqueBoundedHudKey(this.loggedKyNgoSpawnIds, spawnId) },
    hasLoggedM5Rumor(rumorKey: string): boolean { return this.loggedM5RumorKeys.includes(rumorKey) },
    markM5RumorLogged(rumorKey: string): void { appendUniqueBoundedHudKey(this.loggedM5RumorKeys, rumorKey) },
    openKyNgoLacThuChallenge(choiceId: string): void {
      this.kyNgoModalOpen = false; this.kyNgoLastOutcome = null; this.kyNgoLacThuChallenge = { choiceId }
    },
    closeKyNgoLacThuChallenge(): void { this.kyNgoLacThuChallenge = null },
    openKyNgoKneelRitual(choiceId: string, targetCount = 100): void {
      this.kyNgoModalOpen = false; this.kyNgoLastOutcome = null; this.kyNgoKneelRitual = { choiceId, count: 0, targetCount }
    },
    setKyNgoKneelRitualCount(count: number): void {
      if (this.kyNgoKneelRitual) this.kyNgoKneelRitual = { ...this.kyNgoKneelRitual, count }
    },
    closeKyNgoKneelRitual(): void { this.kyNgoKneelRitual = null },
    openKyNgoCamDaiChallenge(choiceId: string, spec: CamDaiChallengeSpec): void {
      this.kyNgoModalOpen = false
      this.kyNgoLastOutcome = null
      this.kyNgoCamDaiChallenge = markRaw({ choiceId, spec: structuredClone(spec) })
    },
    closeKyNgoCamDaiChallenge(): void { this.kyNgoCamDaiChallenge = null },
    openKyNgoKyBanChallenge(choiceId: string, spec: KyBanChallengeSpec): void {
      this.kyNgoModalOpen = false; this.kyNgoLastOutcome = null
      this.kyNgoKyBanChallenge = markRaw({ choiceId, spec: structuredClone(spec) })
    },
    closeKyNgoKyBanChallenge(): void { this.kyNgoKyBanChallenge = null },
    setKyNgoCombatTrialActive(active: boolean): void { this.kyNgoCombatTrialActive = active },
    setKyNgoLastOutcome(outcome: KyNgoResolutionOutcome | null): void {
      this.kyNgoLastOutcome = outcome ? markRaw(structuredClone(outcome)) : null
    },
    dismissKyNgoAmbientToast(spawnId?: string | null): void {
      this.kyNgoAmbientToastDismissedSpawnId = spawnId === undefined ? (this.kyNgoActiveSpawn?.spawnId ?? null) : spawnId
    },
  },
})
