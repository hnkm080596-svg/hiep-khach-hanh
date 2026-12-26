// Dynamic-import world host mounting the official HD-2D Three.js WS3D engine (zero Phaser runtime).

import type { CombatCommand, ControlSchemeId } from '@/core/contracts/combat'
import type { CompassDirection } from '@/core/foundation/spatial25d'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { WuxiaAudioBridge, type WuxiaAudioPreferences } from '@/game/audio/WuxiaAudioBridge'
import type { Ws3dTransitionSweepUniforms } from './ws3d/ws3dPostPipeline'
import type { Ws3dPeerButterflySyncEntry } from './ws3d/ws3dPeerSpiritButterflyVfx'
import type {
  Ws3dLiveTunerOverrides,
  Ws3dQualityProfile,
  Ws3dSeasonMode,
} from './ws3d/ws3dLivingWorldTypes'
import type { Ws3dLiveTunerStateSnapshot, Ws3dWorldMode } from './ws3d/Ws3dWorldHost'
import type { Ws3dOverworldFishingVisualState } from './ws3d/ws3dOverworldFishingRig'
import type {
  ModularHairId,
  ModularOutfitId,
  Ws3dEnvironmentMode,
} from './ws3d/ws3dSchema'

export type {
  ModularHairId,
  ModularOutfitId,
  Ws3dEnvironmentMode,
}

export interface MountPhaserHostOptions {
  readonly container: HTMLElement
  readonly coordinator: SessionCoordinator
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly initialMuted?: boolean
  readonly initialAudioPrefs?: WuxiaAudioPreferences
  readonly initialDofEnabled?: boolean
  readonly initialQualityProfile?: Ws3dQualityProfile
  readonly initialSeasonMode?: Ws3dSeasonMode
  readonly initialEnvironmentMode?: Ws3dEnvironmentMode
  readonly initialControlScheme?: ControlSchemeId
  readonly initialWorldMode?: Ws3dWorldMode
  readonly initialCollisionDebug?: boolean
  readonly initialWorldInputEnabled?: boolean
  readonly translate?: (key: string) => string
  readonly onClickPortal?: (portalId: string) => void
  readonly onClickRelay?: (relayId: string) => void
  readonly onClickNpc?: (npcId: string) => void
  readonly onClickBoat?: (boatId: string) => void
  readonly onClickIslandSpot?: (spotId: string) => void
  readonly onClickResourceNode?: (nodeId: string) => void
  readonly onClickEncounterSpot?: (encounterId: string) => void
  readonly onClickIncenseShrine?: (shrineId: string) => void
  readonly onClickFishingDock?: (dockId: string) => void
  readonly onClickChoppableTree?: (treeId: string) => void
  readonly onContextInteract?: () => void
  readonly onGuidingWindPulse?: () => void
  readonly onToggleAutoCombat?: () => void
  readonly onToggleMount?: () => void
  readonly onCycleTarget?: () => void
  readonly onReady?: () => void
  readonly onLoadingProgress?: (progress: number, stageKey: string) => void
  readonly onSnapshot?: (snapshot: WorldCombatStateSnapshot) => void
  readonly onZoneTransitionChange?: (transitioning: boolean, zoneId: string) => void
  readonly onCommandRejected?: (reason: string, cmd: CombatCommand) => void
}

export interface MountedPhaserHost {
  dispatchCommand(cmd: CombatCommand): void
  setAudioMuted(muted: boolean): void
  isAudioMuted(): boolean
  applyAudioPreferences?(prefs: WuxiaAudioPreferences): void
  getEnvironmentState?(): {
    readonly timeOfDay: 'auto' | 'dawn' | 'noon' | 'dusk' | 'night'
    readonly weather: string
    readonly season: string
  }
  getSimulationEnvironmentState?(): {
    readonly timeOfDay: 'auto'
    readonly weather: string
    readonly season: string
  }
  setBgmOverride?(trackId: string | null): void
  getEffectiveBgmTrackId?(): string
  setDofEnabled?(enabled: boolean): void
  isDofEnabled?(): boolean
  setControlScheme?(scheme: ControlSchemeId): void
  setWorldMode?(mode: Ws3dWorldMode): void
  getWorldMode?(): Ws3dWorldMode
  setCollisionDebugVisible(visible: boolean): void
  isCollisionDebugVisible(): boolean
  setWorldInputEnabled(enabled: boolean): void
  setRenderThrottled?(throttled: boolean): void
  setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void
  triggerGuidingWindPulse?(): boolean
  getGuidingWindWaypoints?(): readonly { readonly x: number; readonly y: number }[]
  getBoatPositions?(): readonly { readonly id: string; readonly x: number; readonly y: number }[]
  setActiveDialogNpcId?(npcId: string | null): void
  setOverworldFishingState?(state: Ws3dOverworldFishingVisualState | null): void
  setOverworldWoodcutState?(state: import('./ws3d/Ws3dChoppableTreeController').Ws3dOverworldWoodcutVisualState | null): void
  getChoppableTreeById?(treeId: string): import('./ws3d/Ws3dChoppableTreeController').ChoppableTreeSummary | null
  findNearestStandingTree?(coreX: number, coreY: number, maxRadiusPx?: number): import('./ws3d/Ws3dChoppableTreeController').ChoppableTreeSummary | null
  fellChoppableTree?(treeId: string): boolean
  setEnvironmentMode?(mode: Ws3dEnvironmentMode): void
  setQualityProfile?(profile: Ws3dQualityProfile): void
  setSeasonMode?(mode: Ws3dSeasonMode): void
  setLiveTunerOverrides?(overrides: Ws3dLiveTunerOverrides): void
  getLiveTunerState?(): Ws3dLiveTunerStateSnapshot
  setHeroHairId?(id: ModularHairId): void
  getHeroHairId?(): ModularHairId
  setHeroOutfitId?(id: ModularOutfitId): void
  getHeroOutfitId?(): ModularOutfitId
  setHeroMountToggleEnabled?(enabled: boolean): void
  preloadActorPacks?(packIds: readonly string[]): void
  isHeroMounted?(): boolean
  triggerHeroQiBurst?(durationSec?: number): void
  triggerHeroActionClip?(clipName: string, durationSec?: number): void
  setKyNgoKneelRitualAnchor?(
    anchor: { readonly zoneId: string; readonly wx: number; readonly wz: number; readonly facing: CompassDirection } | null,
  ): void
  triggerJadeStatueSlide?(offsetX?: number, durationSec?: number): void
  playHeroDisintegrate(): void
  playPeacefulHeroDisintegrate?(): void
  isHeroDissolvePeeling?(): boolean
  playHeroDepartureSeal(): void
  playHeroArrivalReform(variant: 'respawn' | 'home' | 'relay'): void
  setHeroTransitionHidden(hidden: boolean): void
  setTransitionFrozen?(frozen: boolean): void
  setTransitionSweep?(sweep: Ws3dTransitionSweepUniforms | null): void
  setTransitionAudioOpenness?(openness01: number): void
  syncPeerSpiritButterflies?(entries: readonly Ws3dPeerButterflySyncEntry[]): void
  prefetchZoneAssets?(targetZoneId: string | null | undefined): void
  notifyWorldZoneMutated?(): void
  getHeroChestNormalized?(): { readonly nx: number; readonly ny: number }
  getHeroScreenYNormalized(): number | null
  destroy(): void
}

export async function mountPhaserHost(
  options: MountPhaserHostOptions,
): Promise<MountedPhaserHost> {
  const prefs = options.initialAudioPrefs
  const audioBridge = new WuxiaAudioBridge({
    initialMuted: prefs ? !prefs.enabled : (options.initialMuted ?? false),
    initialMasterVolume: prefs?.masterVolume,
    initialChannelVolumes: prefs
      ? { bgm: prefs.effectiveMusicVolume ?? prefs.musicVolume, ambient: prefs.ambientVolume, sfx: prefs.sfxVolume, ui: prefs.uiVolume }
      : undefined,
  })
  const [{ Ws3dWorldHost }, kyNgoRitualHelper] = await Promise.all([
    import('./ws3d/Ws3dWorldHost'),
    import('./ws3d/ws3dKyNgoRitualHelper'),
  ])

  const worldHost = new Ws3dWorldHost({
    container: options.container,
    coordinator: options.coordinator,
    zoneDef: options.zoneDef,
    groundManifest: options.groundManifest,
    audioBridge,
    initialCollisionDebug: options.initialCollisionDebug,
    initialWorldInputEnabled: options.initialWorldInputEnabled,
    initialDofEnabled: options.initialDofEnabled,
    initialQualityProfile: options.initialQualityProfile,
    initialSeasonMode: options.initialSeasonMode,
    initialEnvironmentMode: options.initialEnvironmentMode,
    initialControlScheme: options.initialControlScheme,
    initialWorldMode: options.initialWorldMode,
    translate: options.translate,
    onClickPortal: options.onClickPortal,
    onClickRelay: options.onClickRelay,
    onClickNpc: options.onClickNpc,
    onClickBoat: options.onClickBoat,
    onClickIslandSpot: options.onClickIslandSpot,
    onClickResourceNode: options.onClickResourceNode,
    onClickEncounterSpot: options.onClickEncounterSpot,
    onClickIncenseShrine: options.onClickIncenseShrine,
    onClickFishingDock: options.onClickFishingDock,
    onClickChoppableTree: options.onClickChoppableTree,
    onContextInteract: options.onContextInteract,
    onGuidingWindPulse: options.onGuidingWindPulse,
    onToggleAutoCombat: options.onToggleAutoCombat,
    onToggleMount: options.onToggleMount,
    onCycleTarget: options.onCycleTarget,
    onReady: options.onReady,
    onLoadingProgress: options.onLoadingProgress,
    onSnapshot: options.onSnapshot,
    onZoneTransitionChange: options.onZoneTransitionChange,
    onCommandRejected: options.onCommandRejected,
  })

  const diagnosticBridge = {
    scene: {
      pause(key: string) {
        if (key === 'WorldScene') {
          worldHost.setPaused(true)
        }
      },
      resume(key: string) {
        if (key === 'WorldScene') {
          worldHost.setPaused(false)
        }
      },
      getScene(key: string): unknown {
        if (key === 'WorldScene') {
          return worldHost.getWorldSceneDiagnosticProxy()
        }
        return null
      },
    },
    getKyNgoStatueWorldX(): number | null {
      return kyNgoRitualHelper.getKyNgoJadeStatueWorldX()
    },
  }

  const debugBridge: HkhDebugBridge = {
    setActiveDialogNpcId: (npcId) => worldHost.setActiveDialogNpcId(npcId),
    getNpcStates: () => worldHost.getNpcDiagnosticStates(),
    getLoadedCelPackIds: () => worldHost.getLoadedCelPackIds(),
    getVfxStats: () => worldHost.getVfxStats(),
    setHeroHairId: (id) => worldHost.setHeroHairId(id),
    getHeroHairId: () => worldHost.getHeroHairId(),
    setHeroOutfitId: (id) => worldHost.setHeroOutfitId(id),
    getHeroOutfitId: () => worldHost.getHeroOutfitId(),
    setEnvironmentMode: (mode) => worldHost.setEnvironmentMode(mode),
    setQualityProfile: (profile) => worldHost.setQualityProfile(profile),
    setSeasonMode: (mode) => worldHost.setSeasonMode(mode),
    setLiveTunerOverrides: (overrides) => worldHost.setLiveTunerOverrides(overrides),
    getLiveTunerState: () => worldHost.getLiveTunerState(),
    getEnvironmentState: () => worldHost.getEnvironmentState(),
    getSimulationEnvironmentState: () => worldHost.getSimulationEnvironmentState(),
  }

  window.__hkhPhaserGame = diagnosticBridge
  if (import.meta.env.DEV) {
    window.__HKH_DEBUG__ = debugBridge
  }

  return {
    dispatchCommand(cmd: CombatCommand) {
      worldHost.dispatchCommand(cmd)
    },
    setAudioMuted(muted: boolean) {
      audioBridge.setMuted(muted)
      if (!muted) {
        void audioBridge.unlock().then(async (ok) => {
          const loaded = await audioBridge.loadManifest()
          if (ok && loaded) worldHost.notifyAudioUnlocked()
        })
      }
    },
    isAudioMuted(): boolean {
      return audioBridge.getStatus().muted
    },
    applyAudioPreferences(prefs: WuxiaAudioPreferences) {
      worldHost.applyAudioPreferences(prefs)
    },
    setBgmOverride(trackId: string | null) {
      const status = audioBridge.getStatus()
      if (!status.muted && (status.audioRunning !== true || Boolean(status.pendingBgmId) || !status.manifestLoaded)) {
        void audioBridge.unlock().then(async (ok) => {
          const loaded = await audioBridge.loadManifest()
          if (ok && (loaded || trackId === 'giang_son_huu_mong')) worldHost.notifyAudioUnlocked()
        })
      }
      worldHost.setBgmOverride(trackId)
    },
    getEffectiveBgmTrackId(): string {
      return worldHost.getEffectiveBgmTrackId()
    },
    setDofEnabled(enabled: boolean) {
      worldHost.setDofEnabled(enabled)
    },
    getSimulationEnvironmentState() {
      return worldHost.getSimulationEnvironmentState()
    },
    isDofEnabled(): boolean {
      return worldHost.isDofEnabled()
    },
    setControlScheme(scheme: ControlSchemeId) {
      worldHost.setControlScheme(scheme)
    },
    setWorldMode(mode: Ws3dWorldMode) {
      worldHost.setWorldMode(mode)
    },
    getWorldMode(): Ws3dWorldMode {
      return worldHost.getWorldMode()
    },
    setCollisionDebugVisible(visible: boolean) {
      worldHost.setCollisionDebugVisible(visible)
    },
    isCollisionDebugVisible(): boolean {
      return worldHost.isCollisionDebugVisible()
    },
    setWorldInputEnabled(enabled: boolean) {
      worldHost.setWorldInputEnabled(enabled)
    },
    setRenderThrottled(throttled: boolean) {
      worldHost.setRenderThrottled(throttled)
    },
    setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null) {
      worldHost.setGuidingWindTarget(point)
    },
    triggerGuidingWindPulse() {
      return worldHost.triggerGuidingWindPulse()
    },
    getGuidingWindWaypoints() {
      return worldHost.getGuidingWindWaypoints()
    },
    getBoatPositions() {
      return worldHost.getBoatPositions()
    },
    setActiveDialogNpcId(npcId: string | null) {
      worldHost.setActiveDialogNpcId(npcId)
    },
    setOverworldFishingState(state: Ws3dOverworldFishingVisualState | null) {
      worldHost.setOverworldFishingState(state)
    },
    setOverworldWoodcutState(state) {
      worldHost.setOverworldWoodcutState(state)
    },
    getChoppableTreeById(treeId: string) {
      return worldHost.getChoppableTreeById(treeId)
    },
    findNearestStandingTree(coreX: number, coreY: number, maxRadiusPx?: number) {
      return worldHost.findNearestStandingTree(coreX, coreY, maxRadiusPx)
    },
    fellChoppableTree(treeId: string) {
      return worldHost.fellChoppableTree(treeId)
    },
    setEnvironmentMode(mode: Ws3dEnvironmentMode) {
      worldHost.setEnvironmentMode(mode)
    },
    setQualityProfile(profile: Ws3dQualityProfile) {
      worldHost.setQualityProfile(profile)
    },
    setSeasonMode(mode: Ws3dSeasonMode) {
      worldHost.setSeasonMode(mode)
    },
    setLiveTunerOverrides(overrides: Ws3dLiveTunerOverrides) {
      worldHost.setLiveTunerOverrides(overrides)
    },
    getLiveTunerState(): Ws3dLiveTunerStateSnapshot {
      return worldHost.getLiveTunerState()
    },
    setHeroHairId(id: ModularHairId) {
      worldHost.setHeroHairId(id)
    },
    getHeroHairId(): ModularHairId {
      return worldHost.getHeroHairId()
    },
    setHeroOutfitId(id: ModularOutfitId) {
      worldHost.setHeroOutfitId(id)
    },
    getHeroOutfitId(): ModularOutfitId {
      return worldHost.getHeroOutfitId()
    },
    setHeroMountToggleEnabled(enabled: boolean) {
      worldHost.setHeroMountToggleEnabled(enabled)
    },
    preloadActorPacks(packIds: readonly string[]) {
      worldHost.preloadActorPacks(packIds)
    },
    isHeroMounted(): boolean {
      return worldHost.isHeroMounted()
    },
    triggerHeroQiBurst(durationSec?: number) {
      worldHost.triggerHeroQiBurst(durationSec)
    },
    triggerHeroActionClip(clipName: string, durationSec?: number) {
      worldHost.triggerHeroActionClip(clipName, durationSec)
    },
    setKyNgoKneelRitualAnchor(anchor) {
      kyNgoRitualHelper.setKyNgoKneelRitualAnchor(anchor)
    },
    triggerJadeStatueSlide(offsetX?: number, durationSec?: number) {
      kyNgoRitualHelper.triggerJadeStatueSlide(offsetX, durationSec)
    },
    playHeroDisintegrate() {
      worldHost.playHeroDisintegrate()
    },
    playPeacefulHeroDisintegrate() {
      worldHost.playPeacefulHeroDisintegrate()
    },
    isHeroDissolvePeeling() {
      return worldHost.isHeroDissolvePeeling()
    },
    playHeroDepartureSeal() {
      worldHost.playHeroDepartureSeal()
    },
    playHeroArrivalReform(variant: 'respawn' | 'home' | 'relay') {
      worldHost.playHeroArrivalReform(variant)
    },
    setHeroTransitionHidden(hidden: boolean) { worldHost.setHeroTransitionHidden(hidden) },
    setTransitionFrozen(frozen: boolean) { worldHost.setTransitionFrozen(frozen) },
    setTransitionSweep(sweep: Ws3dTransitionSweepUniforms | null) { worldHost.setTransitionSweep(sweep) },
    setTransitionAudioOpenness(openness01: number) { worldHost.setTransitionAudioOpenness(openness01) },
    syncPeerSpiritButterflies(entries: readonly Ws3dPeerButterflySyncEntry[]) { worldHost.syncPeerSpiritButterflies(entries) },
    prefetchZoneAssets(targetZoneId: string | null | undefined) { worldHost.prefetchZoneAssets(targetZoneId) },
    notifyWorldZoneMutated() { worldHost.notifyWorldZoneMutated() },
    getHeroChestNormalized() { return worldHost.getHeroChestNormalized() },
    getHeroScreenYNormalized(): number | null {
      return worldHost.getHeroScreenYNormalized()
    },
    destroy() {
      if (window.__hkhPhaserGame === diagnosticBridge) {
        delete window.__hkhPhaserGame
      }
      if (import.meta.env.DEV && window.__HKH_DEBUG__ === debugBridge) {
        delete window.__HKH_DEBUG__
      }
      kyNgoRitualHelper.resetKyNgoRitualSceneState()
      worldHost.destroy()
    },
  }
}
