// Thin Pinia projection store for M1+M2 world HUD display state (zero gameplay formulas).

import { defineStore } from 'pinia'
import type {
  BreakthroughArenaSnapshot,
  BreakthroughGateEligibility,
} from '@/core/contracts/breakthrough'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { OfflineSettlementReport, SaveV1SlicesBundle } from '@/core/contracts/saveSlices'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type {
  WorldActorVisualState,
  WorldCombatStateSnapshot,
  WorldSkillSlotHudState,
} from '@/core/contracts/worldRuntime'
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
import { STARTER_ZONE_ID } from '@/data/maps/starterZoneManifest'

export type M2DrawerId =
  | 'heart_methods'
  | 'progression'
  | 'equipment'
  | 'merchant'
  | 'sect'
  | 'natal_weapon'
  | 'profession_market'
  | 'jianghu_chronicle'
  | 'dungeon_bestiary'
  | 'multiplayer_hub'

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
  playerWard: number
  playerEarthArmor: number
  playerAlive: boolean
  isInCombat: boolean
  autoCombatEnabled: boolean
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
  activeArenaSnapshot: BreakthroughArenaSnapshot | null
  equippedCombatKitId: string
  projectedProfessionExp: number
  baseStats: FiveBaseStats
  effectiveStatCap: number
  offlineMaxHours: number
  professionCooldownDaysLeft: number
  progression: ProgressionSlice | null
  equipment: EquipmentSlice | null
  breakthroughEligibility: BreakthroughGateEligibility | null
  sectSnapshot: SectUiSnapshot | null
  unlockedRelayStationIds: string[]
  travelZones: WorldZoneDef[]
  relayModalOpen: boolean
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
  guidedZoneId: string | null
  guidingRoute: ZoneRouteGuidance | null
  bottlenecks: BottleneckRecommendation[]
  defeatReport: DefeatTelemetryReport | null
}

const MIN_OFFLINE_MODAL_SECONDS = 60

function cloneTargetActor(actor: WorldActorVisualState | undefined): WorldActorVisualState | null {
  if (!actor) return null
  return {
    ...actor,
    activeSeals: actor.activeSeals.map((seal) => ({ ...seal })),
  }
}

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
    playerWard: 0,
    playerEarthArmor: 0,
    playerAlive: true,
    isInCombat: false,
    autoCombatEnabled: false,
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
    activeArenaSnapshot: null,
    equippedCombatKitId: 'vo_mon_basic_kit',
    projectedProfessionExp: 0,
    baseStats: { strength: 10, dexterity: 10, intelligence: 10, attunement: 10, vitality: 10 },
    effectiveStatCap: 20,
    offlineMaxHours: 8,
    professionCooldownDaysLeft: 0,
    progression: null,
    equipment: null,
    breakthroughEligibility: null,
    sectSnapshot: null,
    unlockedRelayStationIds: [],
    travelZones: [],
    relayModalOpen: false,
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
    guidedZoneId: null,
    guidingRoute: null,
    bottlenecks: [],
    defeatReport: null,
  }),
  actions: {
    setPhaserReady(ready: boolean): void {
      this.phaserReady = ready
      if (!ready) {
        this.simTickCount = 0
        this.simElapsedSeconds = 0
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
      this.playerWard = snapshot.player.ward
      this.playerEarthArmor = snapshot.player.earthArmor
      this.playerAlive = snapshot.player.alive
      this.isInCombat = snapshot.isInCombat
      this.autoCombatEnabled = snapshot.autoCombatEnabled
      this.isResting = snapshot.isResting
      this.projectedCombatExp = snapshot.combatExp
      this.insightPool = snapshot.insightCurrent
      this.totalInsight = snapshot.totalInsightGained
      this.stamina = snapshot.staminaCurrent
      this.staminaMax = snapshot.staminaMax
      this.chuThienRemainderSeconds = snapshot.chuThienRemainderSeconds
      this.skillSlots = snapshot.skillSlots.map((slot) => ({ ...slot }))
      const target = snapshot.selectedTargetId
        ? snapshot.enemies.find((enemy) => enemy.id === snapshot.selectedTargetId)
        : undefined
      this.selectedTarget = cloneTargetActor(target)

      if (
        this.savedAtSimSeconds !== null &&
        this.simElapsedSeconds - this.savedAtSimSeconds >= 2.5
      ) {
        this.savedAtSimSeconds = null
      }
    },
    syncM2State(payload: {
      readonly slices: SaveV1SlicesBundle
      readonly eligibility: BreakthroughGateEligibility
      readonly effectiveStatCap: number
      readonly offlineMaxHours: number
      readonly professionCooldownDaysLeft: number
    }): void {
      this.equippedCombatKitId = payload.slices.combat.equippedCombatKitId
      this.projectedProfessionExp = payload.slices.player.professionExp
      this.baseStats = { ...payload.slices.player.baseStats }
      this.effectiveStatCap = payload.effectiveStatCap
      this.offlineMaxHours = payload.offlineMaxHours
      this.professionCooldownDaysLeft = payload.professionCooldownDaysLeft
      this.progression = payload.slices.progression ? structuredClone(payload.slices.progression) : null
      this.equipment = payload.slices.equipment ? structuredClone(payload.slices.equipment) : null
      this.breakthroughEligibility = { ...payload.eligibility }
    },
    setActiveM2Drawer(drawer: M2DrawerId | null): void {
      this.activeM2Drawer = this.activeM2Drawer === drawer ? null : drawer
    },
    setArenaSnapshot(snapshot: BreakthroughArenaSnapshot | null): void {
      this.activeArenaSnapshot = snapshot ? structuredClone(snapshot) : null
    },
    setOfflineReport(report: OfflineSettlementReport | null): void {
      if (
        !report ||
        report.idempotentDuplicate ||
        report.clampedElapsedSeconds < MIN_OFFLINE_MODAL_SECONDS
      ) {
        this.offlineReport = null
        return
      }
      this.offlineReport = {
        ...report,
        nguCanDelta: { ...report.nguCanDelta },
      }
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
      this.sectSnapshot = structuredClone(payload.sectSnapshot)
      this.unlockedRelayStationIds = [...payload.unlockedRelayStationIds]
      this.travelZones = structuredClone([...payload.travelZones])
      this.merchantPriceMultiplier = payload.merchantPriceMultiplier
    },
    setRelayModalOpen(open: boolean): void {
      this.relayModalOpen = open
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
      this.m4Snapshot = structuredClone(snapshot)
      this.m4NowMs = nowMs
    },
    setM4StatusKey(key: string | null): void {
      this.m4StatusKey = key
    },
    syncM5State(snapshot: M5UiSnapshot, nowMs?: number): void {
      this.m5Snapshot = structuredClone(snapshot)
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
    },
    setM5StatusKey(key: string | null): void {
      this.m5StatusKey = key
    },
    syncM6State(snapshot: M6UiSnapshot, nowMs?: number): void {
      this.m6Snapshot = structuredClone(snapshot)
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
    },
    setM6StatusKey(key: string | null): void {
      this.m6StatusKey = key
    },
    syncM7State(
      snapshot: M7UiSnapshot,
      nowMs?: number,
      transportMode?: TransportConnectionMode,
    ): void {
      this.m7Snapshot = structuredClone(snapshot)
      if (typeof nowMs === 'number') {
        this.m4NowMs = nowMs
      }
      if (transportMode) {
        this.m7TransportMode = transportMode
      }
    },
    setM7StatusKey(key: string | null): void {
      this.m7StatusKey = key
    },
    setZoneTransition(transitioning: boolean, zoneId: string | null = null): void {
      this.zoneTransitioning = transitioning
      this.transitionTargetZoneId = transitioning ? zoneId : null
    },
    setGuidingGuidance(zoneId: string | null, route: ZoneRouteGuidance | null): void {
      this.guidedZoneId = zoneId
      this.guidingRoute = route ? structuredClone(route) : null
    },
    syncM9Guidance(payload: {
      readonly bottlenecks: readonly BottleneckRecommendation[]
      readonly defeatReport: DefeatTelemetryReport | null
    }): void {
      this.bottlenecks = payload.bottlenecks.map((b) => ({ ...b }))
      this.defeatReport = payload.defeatReport ? structuredClone(payload.defeatReport) : null
    },
  },
})
