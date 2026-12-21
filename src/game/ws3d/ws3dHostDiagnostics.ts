// World scene diagnostic proxy builder for Ws3dWorldHost.
// Split out of Ws3dWorldHost to keep that file under the QA LOC gate.
// Receives a plain source bundle so this module never imports back from the host.

import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'
import type { Ws3dEnvironmentMode } from './ws3dSchema'
import type {
  Ws3dLiveTunerOverrides,
  Ws3dQualityProfile,
  Ws3dSeasonMode,
} from './ws3dLivingWorldTypes'
import type { StationShowcasePayload } from './ws3dStationChoreography'
import type { HeroArrivalReformVariant } from './ws3dTravelRespawnVfx'
import type { ModularHairId, ModularOutfitId } from './ws3dModularWardrobe'
import type { Ws3dVfxStatsSnapshot } from './ws3dVfxLayer'

export interface Ws3dDiagnosticProxySources {
  readonly coordinator: unknown
  readonly getLastSnapshot: () => WorldCombatStateSnapshot
  readonly getZoneDef: () => WorldZoneDef
  readonly getZoneHandle: () => Ws3dZoneHandle | null
  readonly getWorldView: () => { readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  readonly playerRenderer: unknown
  readonly enemyNodes: unknown
  readonly npcNodes: unknown
  readonly projectCoreToCanvasFraction: (coreX: number, coreY: number) => { readonly nx: number; readonly ny: number }
  readonly textureKeys: () => string[]
  readonly setEnvironmentMode: (mode: Ws3dEnvironmentMode) => void
  readonly setQualityProfile: (profile: Ws3dQualityProfile) => void
  readonly setSeasonMode: (mode: Ws3dSeasonMode) => void
  readonly setLiveTunerOverrides: (overrides: Ws3dLiveTunerOverrides) => void
  readonly getLiveTunerState: () => unknown
  readonly setHeroHairId: (id: ModularHairId) => void
  readonly getHeroHairId: () => ModularHairId | null
  readonly setHeroOutfitId: (id: ModularOutfitId) => void
  readonly getHeroOutfitId: () => ModularOutfitId | null
  readonly setHeroMountToggleEnabled: (enabled: boolean) => void
  readonly isHeroMounted: () => boolean
  readonly triggerHeroQiBurst: (durSec?: number) => void
  readonly triggerHeroActionClip: (clip: string, durSec?: number) => void
  readonly setActiveDialogNpcId: (npcId: string | null) => void
  readonly setStationShowcaseState: (state: StationShowcasePayload | null) => void
  readonly getStationShowcaseState: () => unknown
  readonly getLoadedCelPackIds: () => readonly string[]
  readonly getVfxStats: () => Ws3dVfxStatsSnapshot
  readonly setCameraOrbitOverride: (yawDeg: number | null, elevDeg?: number, distM?: number) => void
  readonly playHeroDisintegrate: () => void
  readonly playHeroDepartureSeal: () => void
  readonly playHeroArrivalReform: (variant: HeroArrivalReformVariant) => void
  readonly setHeroTransitionHidden: (hidden: boolean) => void
  readonly getHeroScreenYNormalized: () => number | null
  readonly getEnvironmentState: () => unknown
  readonly getSimulationEnvironmentState: () => unknown
  readonly getTownCrowdDiagnostic: () => unknown
  readonly setSceneVisible: (visible: boolean) => void
}

export function buildWs3dWorldSceneDiagnosticProxy(s: Ws3dDiagnosticProxySources): Record<string, unknown> {
  return {
    initData: { coordinator: s.coordinator },
    get lastSnapshot() { return s.getLastSnapshot() },
    get activeRenderedZoneId() { return s.getZoneDef().id },
    get activeZoneDef() { return s.getZoneDef() },
    cameras: { main: { get worldView() { return s.getWorldView() } } },
    playerRenderer: s.playerRenderer,
    enemyRenderer: { nodes: s.enemyNodes },
    npcRenderer: { nodes: s.npcNodes },
    zoneBuilder: {
      isPlayerOccluded: () => s.getZoneHandle()?.isPlayerOccluded() ?? false,
      getMinOccludingAlpha: () => s.getZoneHandle()?.getMinOccludingAlpha() ?? 1,
      get placedDepthCount() { return s.getZoneHandle()?.placedDepthCount ?? 0 },
      get hasWaterSurface() { return s.getZoneHandle()?.hasWaterSurface ?? false },
      get glowLightCount() { return s.getZoneHandle()?.glowLightCount ?? 0 },
      get isWutongProtoActive() { return Boolean(s.getZoneHandle()?.heightfield) },
      get isProtoZoneActive() { return Boolean(s.getZoneHandle()?.heightfield) },
    },
    projectCoreToCanvasFraction: (coreX: number, coreY: number) => s.projectCoreToCanvasFraction(coreX, coreY),
    textures: { getTextureKeys: () => [...s.textureKeys()] },
    setEnvironmentMode: (mode: Ws3dEnvironmentMode) => s.setEnvironmentMode(mode),
    setQualityProfile: (profile: Ws3dQualityProfile) => s.setQualityProfile(profile),
    setSeasonMode: (mode: Ws3dSeasonMode) => s.setSeasonMode(mode),
    setLiveTunerOverrides: (overrides: Ws3dLiveTunerOverrides) => s.setLiveTunerOverrides(overrides),
    getLiveTunerState: () => s.getLiveTunerState(),
    setHeroHairId: (id: ModularHairId) => s.setHeroHairId(id),
    getHeroHairId: () => s.getHeroHairId(),
    setHeroOutfitId: (id: ModularOutfitId) => s.setHeroOutfitId(id),
    getHeroOutfitId: () => s.getHeroOutfitId(),
    setHeroMountToggleEnabled: (enabled: boolean) => s.setHeroMountToggleEnabled(enabled),
    isHeroMounted: () => s.isHeroMounted(),
    triggerHeroQiBurst: (durSec?: number) => s.triggerHeroQiBurst(durSec),
    triggerHeroActionClip: (clip: string, durSec?: number) => s.triggerHeroActionClip(clip, durSec),
    setActiveDialogNpcId: (npcId: string | null) => s.setActiveDialogNpcId(npcId),
    setStationShowcaseState: (state: StationShowcasePayload | null) => s.setStationShowcaseState(state),
    getStationShowcaseState: () => s.getStationShowcaseState(),
    getLoadedCelPackIds: () => s.getLoadedCelPackIds(),
    getVfxStats: () => s.getVfxStats(),
    setCameraOrbitOverride: (yawDeg: number | null, elevDeg?: number, distM?: number) => s.setCameraOrbitOverride(yawDeg, elevDeg, distM),
    playHeroDisintegrate: () => s.playHeroDisintegrate(),
    playHeroDepartureSeal: () => s.playHeroDepartureSeal(),
    playHeroArrivalReform: (variant: HeroArrivalReformVariant) => s.playHeroArrivalReform(variant),
    setHeroTransitionHidden: (hidden: boolean) => s.setHeroTransitionHidden(hidden),
    getHeroScreenYNormalized: () => s.getHeroScreenYNormalized(),
    getEnvironmentState: () => s.getEnvironmentState(),
    getSimulationEnvironmentState: () => s.getSimulationEnvironmentState(),
    getTownCrowdDiagnostic: () => s.getTownCrowdDiagnostic(),
    scene: { setVisible: (visible: boolean): void => { s.setSceneVisible(visible) } },
  }
}
