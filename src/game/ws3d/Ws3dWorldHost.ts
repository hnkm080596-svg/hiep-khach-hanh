// Official Wandering Sword 3D HD-2D world host: simulation loop, telephoto camera, shadows, and diagnostics.

import * as THREE from 'three'
import type { CombatCommand, ControlSchemeId } from '@/core/contracts/combat'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import { getSnapshotIslandActivity } from '@/core/world-combat/WorldCombatSnapshot'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '@/core/homestead/SixArtsHomesteadModule'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { UnifiedRestCommandResult } from '@/core/orchestration/SessionRestHelper'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { WorldAmbientAudioController } from '@/game/audio/WorldAmbientAudioController'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { resolveEffectiveWeather, type ActiveWeatherKind } from './ws3dAtmosphere'
import { Ws3dCollisionDebugOverlay } from './ws3dCollisionDebug'
import { Ws3dDayNightController } from './ws3dDayNight'
import { Ws3dGroundWakeField } from './ws3dGroundWakeField'
import {
  collectArrivalSuppressedPortals, computeTelephotoWorldView,
  createWs3dSceneLights, createWs3dWebglPipeline, detectSoftwareWebglRenderer, pollAutoWalkPortalTrigger,
  resolveWs3dZoneAndManifest, updateTelephotoCamera, WS3D_CAMERA_FOV_DEG,
  Ws3dHostInputController, type CameraOrbitOverride,
} from './ws3dHostInput'
import {
  DEFAULT_WS3D_LIVE_TUNER_OVERRIDES, resolveActiveSeason, resolveSeasonWeatherDefault, WS3D_QUALITY_SPECS,
  type Ws3dActiveSeason, type Ws3dLiveTunerOverrides, type Ws3dQualityProfile, type Ws3dSeasonMode,
} from './ws3dLivingWorldTypes'
import {
  applyQualityProfileWithWarmup, attachLoadedZoneContext, precompileAndRenderZoneInitialFrame, resolveHostBoatPositions,
  schedulePostLoadWarmup, stepHostGroundWakeAndPush, stepHostShadowCadence, type HostShadowCadenceState,
} from './ws3dHostPrewarm'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import { resolveActivityPreloadPacksFor, resolveEquippedSkillPreloadPresets } from './ws3dActivityPreload'
import { Ws3dSeasonAccumulationController } from './ws3dSeasonAccumulation'
import type { Ws3dPostPipeline, Ws3dTransitionSweepUniforms } from './ws3dPostPipeline'
import { COMBAT_CONTEXT_PROXIMITY_PX, isPortalAccessibleByStoryFlags, isZoneInteractiveMeshAccessible } from './ws3dInputBindings'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dProtoZoneHandle } from './ws3dProtoSceneLoader'
import type { Ws3dEnvironmentMode } from './ws3dSchema'
import { Ws3dVfxLayer, type Ws3dVfxStatsSnapshot } from './ws3dVfxLayer'
import { resolveWs3dHeartAndLangBaState } from './ws3dHeartMethodAuraSpecs'
import { Ws3dSkillPreviewDriver, type SkillPreviewStepResult } from './ws3dSkillPreviewDriver'
import { syncLiveTunerPreviewDrivers, Ws3dBossPreviewDriver, type BossPreviewStepResult } from './ws3dBossPreviewDriver'
import { bindHeroDissolveController, Ws3dHeroDissolveController } from './ws3dPlayerDissolve'
import { Ws3dEncounterSpotsLayer, syncHostScheduleAndEncounters } from './ws3dEncounterSpotsLayer'
import type { HeroArrivalReformVariant } from './ws3dTravelRespawnVfx'
import type { Ws3dPeerButterflySyncEntry } from './ws3dPeerSpiritButterflyVfx'
import { getFishingDockById } from '@/data/world/fishingDockCatalog'
import { resolveActiveWoodcutCameraOrbit, stepWoodcutCameraBlend, type ChoppableTreeSummary, type Ws3dOverworldWoodcutVisualState } from './Ws3dChoppableTreeController'
import { buildWs3dZone, type Ws3dZoneHandle } from './ws3dZoneBuilder'
import { resolveActiveFishingCameraOrbit, resolveFishingCastTargetWorldPos, stepFishingCameraBlend, Ws3dOverworldFishingRig, type Ws3dOverworldFishingVisualState } from './ws3dOverworldFishingRig'
import { ART_CAU_CA_STREAM_TARGET } from './ws3dStationAnchors'
import { dispatchHostCommandWithChoreographyCancel, StationShowcaseDirector, type StationShowcasePayload } from './ws3dStationChoreography'
import { buildWs3dWorldSceneDiagnosticProxy } from './ws3dHostDiagnostics'
import { COMBAT_SFX_PRELOAD_IDS } from '@/game/audio/wuxiaCombatAudioPreload'
import { createSoloHeroStageState, disposeHostTransitionStage, projectHostHeroChestNormalized, setHostTransitionSweep, renderHostLiveOrSweepFrame, type HostSnapshotCaptureContext } from './ws3dTransitionCapture'
import { createWeightedZoneLoadTracker, POST_REVEAL_WARMUP_DELAY_MS, prefetchDestinationZoneAssets, settleRenderedFrames, warmZoneNearbyActorsAndAudio, yieldTransitionFrame } from './ws3dZoneLoadProgress'
const TMP_HERO_BODY_POS = new THREE.Vector3(); const TMP_HERO_SILHOUETTE = { bottomY: 0, topY: 1.50, widthM: 0.82 }
const TMP_FISH_HAND_L = new THREE.Vector3(); const TMP_FISH_HAND_R = new THREE.Vector3(); const TMP_FISH_HERO_POS = new THREE.Vector3(); const TMP_FISH_CAST_TARGET = new THREE.Vector3()

export type Ws3dWorldMode = 'solo' | 'online_hub' | 'coop_instance'
export interface Ws3dWorldHostOptions {
  readonly container: HTMLElement; readonly coordinator: SessionCoordinator
  readonly zoneDef: WorldZoneDef; readonly groundManifest: WorldZoneGroundManifestDef; readonly audioBridge: WuxiaAudioBridge
  readonly initialCollisionDebug?: boolean; readonly initialWorldInputEnabled?: boolean; readonly initialDofEnabled?: boolean
  readonly initialQualityProfile?: Ws3dQualityProfile; readonly initialSeasonMode?: Ws3dSeasonMode
  readonly initialEnvironmentMode?: Ws3dEnvironmentMode; readonly initialControlScheme?: ControlSchemeId; readonly initialWorldMode?: Ws3dWorldMode
  readonly translate?: (key: string) => string; readonly onClickPortal?: (portalId: string) => void
  readonly onClickRelay?: (relayId: string) => void; readonly onClickNpc?: (npcId: string) => void
  readonly onClickBoat?: (boatId: string) => void; readonly onClickIslandSpot?: (spotId: string) => void
  readonly onClickResourceNode?: (nodeId: string) => void; readonly onClickEncounterSpot?: (encounterId: string) => void
  readonly onClickIncenseShrine?: (shrineId: string) => void; readonly onClickFishingDock?: (dockId: string) => void; readonly onClickChoppableTree?: (treeId: string) => void; readonly onContextInteract?: () => void
  readonly onGuidingWindPulse?: () => void; readonly onToggleAutoCombat?: () => void; readonly onToggleMount?: () => void; readonly onCycleTarget?: () => void
  readonly onReady?: () => void; readonly onLoadingProgress?: (progress: number, stageKey: string) => void
  readonly onSnapshot?: (snapshot: WorldCombatStateSnapshot) => void
  readonly onZoneTransitionChange?: (transitioning: boolean, zoneId: string) => void
  readonly onCommandRejected?: (reason: string, cmd: CombatCommand) => void
}

export interface Ws3dEnvironmentStateSnapshot {
  readonly timeOfDay: Ws3dEnvironmentMode['timeOfDay']; readonly weather: string; readonly season: Ws3dActiveSeason
  readonly qualityProfile: Ws3dQualityProfile; readonly phase: string; readonly nightFactor: number; readonly wildlifeCount: number
}

export interface Ws3dLiveTunerStateSnapshot {
  readonly qualityProfile: Ws3dQualityProfile; readonly seasonMode: Ws3dSeasonMode; readonly activeSeason: Ws3dActiveSeason
  readonly timeOfDay: Ws3dEnvironmentMode['timeOfDay']; readonly weather: Ws3dEnvironmentMode['weather']
  readonly dofEnabled: boolean; readonly overrides: Ws3dLiveTunerOverrides
}

const CAM_AWAY_XZ = new THREE.Vector3(0, 0, 1)

export class Ws3dWorldHost {
  public readonly canvas: HTMLCanvasElement
  private readonly options: Ws3dWorldHostOptions
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly renderer: THREE.WebGLRenderer | null
  private postPipeline: Ws3dPostPipeline | null
  private readonly softwareRenderer: boolean
  private readonly assetCache = new Ws3dAssetCache()
  private readonly sunLight: THREE.DirectionalLight
  private readonly dayNight: Ws3dDayNightController
  private readonly actorLayer: Ws3dActorLayer
  private readonly encounterSpots = new Ws3dEncounterSpotsLayer()
  private readonly vfxLayer: Ws3dVfxLayer
  private readonly overworldFishingRig = new Ws3dOverworldFishingRig()
  private readonly heroDissolve = new Ws3dHeroDissolveController()
  private readonly collisionDebug: Ws3dCollisionDebugOverlay
  private readonly ambientAudio: WorldAmbientAudioController
  private readonly groundWakeField = new Ws3dGroundWakeField()
  private readonly seasonAccum: Ws3dSeasonAccumulationController
  private readonly inputController: Ws3dHostInputController
  private readonly interactiveMeshesBuffer: THREE.Object3D[] = []
  private readonly heroWorldPos = new THREE.Vector3()
  private readonly focusPos = new THREE.Vector3()
  private activeZoneDef: WorldZoneDef
  private activeManifest: WorldZoneGroundManifestDef
  private zoneHandle: Ws3dZoneHandle | null = null
  private suppressedPortals = new Set<string>()
  private lastSnapshot: WorldCombatStateSnapshot
  private envMode: Ws3dEnvironmentMode = { timeOfDay: 'auto', weather: 'biome' }
  private qualityProfile: Ws3dQualityProfile
  private seasonMode: Ws3dSeasonMode
  private liveTunerOverrides: Ws3dLiveTunerOverrides = { ...DEFAULT_WS3D_LIVE_TUNER_OVERRIDES }
  private cameraOrbitOverride: CameraOrbitOverride | null = null
  private smoothHeroY = 0; private lastHeroWorldX = Number.NaN; private lastHeroWorldZ = Number.NaN
  private hitstopRemainingSec = 0; private shakeAmplitudePx = 0; private shakeClockSec = 0
  private viewW = 1280; private viewH = 720
  private worldInputEnabled: boolean; private controlScheme: ControlSchemeId; private worldMode: Ws3dWorldMode
  private paused = false; private renderThrottled = false; private transitionFrozen = false; private readonly soloHeroStage = createSoloHeroStageState()
  private preferredDofEnabled: boolean | undefined; private destroyed = false
  private readonly shadowState: HostShadowCadenceState = {
    frameCounter: 4, lastZoneHandle: null, lastSunDir: new THREE.Vector3(), pendingAssetRefresh: false, cooldownFrames: 0,
  }
  private overworldFishingState: Ws3dOverworldFishingVisualState | null = null; private fishingCamBlend01 = 0; private fishingCamFacing: 'east' | 'west' = 'east'
  private overworldWoodcutState: Ws3dOverworldWoodcutVisualState | null = null; private woodcutCamBlend01 = 0; private woodcutCamDx = 1
  private readonly showcaseDirector = new StationShowcaseDirector()
  private readonly skillPreview = new Ws3dSkillPreviewDriver(); private readonly bossPreview = new Ws3dBossPreviewDriver()
  private lastSkillPreviewSeq = 0; private lastBossPreviewSeq = 0
  private zoneBuildSeq = 0; private zoneLoadingSeq = 0; private reflectionWarmReady = true
  private vfxPrewarmed = false; private qualityProfileApplied = false; private cachedBoatSeq = -1
  private vfxPrewarmTimer: ReturnType<typeof setTimeout> | null = null; private rafId: number | null = null; private lastFrameTimestampMs: number | null = null
  private resizeObserver: ResizeObserver | null = null; private readyFired = false
  private combatSfxPreloaded = false; private audioUnlockedAndReady = false; private removeAudioGestureListener: (() => void) | null = null
  private cachedBoatPositions: readonly { readonly id: string; readonly x: number; readonly y: number }[] = []
  private guidingWindTarget: { readonly x: number; readonly y: number } | null = null

  constructor(options: Ws3dWorldHostOptions) {
    this.options = options
    this.activeZoneDef = options.zoneDef
    this.activeManifest = options.groundManifest
    this.worldInputEnabled = options.initialWorldInputEnabled ?? true; this.controlScheme = options.initialControlScheme ?? 'mouse_keyboard'; this.worldMode = options.initialWorldMode ?? 'solo'
    this.qualityProfile = options.initialQualityProfile ?? 'medium'
    this.preferredDofEnabled = options.initialDofEnabled
    this.seasonMode = options.initialSeasonMode ?? 'summer'
    if (options.initialEnvironmentMode) this.envMode = { ...options.initialEnvironmentMode }
    this.lastSnapshot = options.coordinator.getSnapshot()
    const initActiveSeason = resolveActiveSeason(this.seasonMode, this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount)
    this.seasonAccum = new Ws3dSeasonAccumulationController(this.seasonMode, initActiveSeason)
    if (this.seasonMode === 'auto') this.seasonAccum.seedFromAutoTimeOfDay(initActiveSeason, this.lastSnapshot.worldTimeOfDay01 ?? 0)

    this.viewW = Math.max(320, options.container.clientWidth || 1280)
    this.viewH = Math.max(240, options.container.clientHeight || 720)
    this.canvas = document.createElement('canvas')
    Object.assign(this.canvas.style, { width: '100%', height: '100%', display: 'block' })
    options.container.appendChild(this.canvas)

    this.camera = new THREE.PerspectiveCamera(WS3D_CAMERA_FOV_DEG, this.viewW / this.viewH, 0.5, 340)
    this.scene.background = new THREE.Color(0xffecbf)
    // Replace 0m FogExp2 with exact WS 24m Start-Distance Fog inside Ws3dPostPipeline.
    this.scene.fog = null

    const { sunLight, hemiLight, bounceLight } = createWs3dSceneLights(this.scene)
    this.sunLight = sunLight
    this.dayNight = new Ws3dDayNightController({ scene: this.scene, sunLight, hemiLight, bounceLight })
    const { renderer, postPipeline } = createWs3dWebglPipeline(this.canvas, this.scene, this.camera, this.viewW, this.viewH, this.qualityProfile)
    this.renderer = renderer; this.postPipeline = postPipeline
    this.softwareRenderer = renderer ? detectSoftwareWebglRenderer(renderer) : true
    this.setQualityProfile(this.qualityProfile)
    this.actorLayer = new Ws3dActorLayer(this.assetCache, options.translate)
    this.actorLayer.setShowHeroOverheadLabel(this.worldMode !== 'solo')
    this.actorLayer.attachRenderer(this.renderer); this.actorLayer.setActiveZoneId(this.activeZoneDef.id)
    bindHeroDissolveController(this.renderer, this.heroDissolve)
    this.vfxLayer = new Ws3dVfxLayer(this.assetCache, options.translate)
    this.vfxLayer.attachRenderer(this.renderer)
    void options.audioBridge.loadManifest().then((ok) => { if (ok && !this.destroyed) void this.unlockWorldAudio() })
    this.installGlobalAudioGestureListener()
    this.vfxLayer.setHeroHandPositionResolver((l, r) => this.actorLayer.sampleHeroHandWorldPositions(l, r))
    this.vfxLayer.setHeroSwordTipResolver((outTip) => this.actorLayer.sampleHeroSwordTipWorldPosition(outTip))
    this.vfxLayer.setHeroAfterimageSpawner((clip, hex, style) => this.actorLayer.spawnHeroAfterimageClone(clip, hex, style))
    this.vfxLayer.setLangBaMicroSidestepListener((dx, dz, off, dur) => this.actorLayer.triggerLangBaMicroSidestep(dx, dz, off, dur))
    this.actorLayer.setSpiritSwordTemplateListener((wp) => this.vfxLayer.attachModularSwordTemplate(wp))
    this.actorLayer.setBossDissolveListener((wx, wy, wz) => this.vfxLayer.spawnBossDefeatDissolve(wx, wy, wz))
    this.vfxLayer.getDebuffVisualsController().setBigDipperZonePredicate((wx, wz) => this.vfxLayer.isWorldPointInBigDipper(wx, wz))
    this.collisionDebug = new Ws3dCollisionDebugOverlay(options.initialCollisionDebug ?? false)
    this.collisionDebug.root.matrixWorldAutoUpdate = options.initialCollisionDebug ?? false
    setWs3dSubtreeActive(this.overworldFishingRig.root, false)
    this.ambientAudio = new WorldAmbientAudioController(options.audioBridge)
    this.scene.add(this.actorLayer.root, this.encounterSpots.root, this.vfxLayer.root, this.overworldFishingRig.root, this.collisionDebug.root)

    const invokeZoneClick = (cb: ((id: string) => void) | undefined, id: string): void => { cb?.(id) }
    this.inputController = new Ws3dHostInputController({
      domElement: this.canvas, getCamera: () => this.camera,
      getInteractiveMeshes: () => this.collectInteractiveMeshes(),
      getTerrainMeshes: () => this.zoneHandle?.terrainMeshes ?? [],
      getHeroGroundY: () => this.smoothHeroY,
      getHeroCorePos: () => ({ x: this.lastSnapshot.player.x, y: this.lastSnapshot.player.y }),
      getCoordMapper: () => this.getCoordMapper(),
      getHeightfield: () => this.zoneHandle?.heightfield ?? null,
      isInputEnabled: () => this.worldInputEnabled && !this.paused && !this.transitionFrozen,
      isPlayerCurrentlyMoving: () => this.lastSnapshot.player.isMoving,
      isCombatContextActive: () => this.isCombatContextActive(),
      getAutoAttackRangePx: () => this.lastSnapshot.skillSlots.find((s) => s.slotId === 'auto')?.engageRangePx ?? 128,
      getAutoAttackEnabled: () => this.lastSnapshot.autoAttackEnabled ?? true,
      getSelectedTargetId: () => this.lastSnapshot.selectedTargetId,
      initialControlScheme: this.controlScheme,
      getControlScheme: () => this.controlScheme,
      getAliveEnemyTargets: () => this.lastSnapshot.enemies.filter((e) => e.alive).map((e) => ({ id: e.id, x: e.x, y: e.y })),
      onCommand: (cmd) => this.dispatchCommand(cmd),
      onGroundMovePulse: (pt) => this.vfxLayer.spawnMovePulse(pt.x, pt.y),
      onClickPortal: (id) => { const p = this.activeZoneDef.portals.find((i) => i.id === id); if (isPortalAccessibleByStoryFlags(p, this.getStoryFlags())) invokeZoneClick(options.onClickPortal, id) },
      onClickRelay: (id) => { invokeZoneClick(options.onClickRelay, id) },
      onClickNpc: (id) => { invokeZoneClick(options.onClickNpc, id) },
      onClickBoat: options.onClickBoat,
      onClickIslandSpot: (id) => { invokeZoneClick(options.onClickIslandSpot, id) },
      onClickResourceNode: options.onClickResourceNode,
      onClickEncounterSpot: options.onClickEncounterSpot,
      onClickIncenseShrine: (id) => { invokeZoneClick(options.onClickIncenseShrine, id) },
      onClickFishingDock: (id) => { invokeZoneClick(options.onClickFishingDock, id) },
      onClickChoppableTree: (id) => { invokeZoneClick(options.onClickChoppableTree, id) },
      onContextInteract: options.onContextInteract, onGuidingWindPulse: () => { if (options.onGuidingWindPulse) options.onGuidingWindPulse(); else this.triggerGuidingWindPulse() },
      onToggleAutoCombat: options.onToggleAutoCombat, onToggleMount: options.onToggleMount, onCycleTarget: options.onCycleTarget,
      onToggleRest: () => this.dispatchCommand({ kind: 'toggle_rest' }),
    })

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize())
      this.resizeObserver.observe(options.container)
    }

    updateTelephotoCamera(this.camera, this.lastSnapshot.player.x, this.lastSnapshot.player.y)
    void this.loadZoneScene(this.activeZoneDef, this.activeManifest, true)
    this.startLoop()
  }

  private getCoordMapper(): Ws3dCoordMapper { return this.zoneHandle?.coordMapper ?? DEFAULT_WS3D_COORD_MAPPER }

  private isCombatContextActive(): boolean {
    if (this.lastSnapshot.isInCombat) return true
    const sid = this.lastSnapshot.selectedTargetId
    if (!sid) return false
    const sel = this.lastSnapshot.enemies.find((e) => e.id === sid && e.alive)
    if (!sel) return false
    if (this.lastSnapshot.player.inCombat) return true
    return Math.hypot(sel.x - this.lastSnapshot.player.x, sel.y - this.lastSnapshot.player.y) <= COMBAT_CONTEXT_PROXIMITY_PX
  }

  private getStoryFlags(): Readonly<Record<string, boolean>> | undefined { return this.options.coordinator.getStoryFlagsReadonly?.() ?? this.options.coordinator.getDetachedSlices?.()?.world?.storyFlags }
  private getGroundHeightWorld(wx: number, wz: number): number {
    const hf = this.zoneHandle?.heightfield
    const pt = hf && !hf.isWalkable(wx, wz) ? hf.resolveNearestWalkable(wx, wz, 1.5) : null
    return this.zoneHandle?.getGroundHeight(pt?.wx ?? wx, pt?.wz ?? wz) ?? 0
  }
  private collectInteractiveMeshes(): readonly THREE.Object3D[] {
    this.interactiveMeshesBuffer.length = 0
    if (this.zoneHandle) { const sf = this.getStoryFlags(); for (const m of this.zoneHandle.interactiveMeshes) if (isZoneInteractiveMeshAccessible(m, this.activeZoneDef, sf)) this.interactiveMeshesBuffer.push(m) }
    for (const m of this.actorLayer.getInteractiveMeshes()) this.interactiveMeshesBuffer.push(m)
    for (const m of this.encounterSpots.getInteractiveMeshes()) this.interactiveMeshesBuffer.push(m)
    return this.interactiveMeshesBuffer
  }

  private async loadZoneScene(zoneDef: WorldZoneDef, groundManifest: WorldZoneGroundManifestDef, initialBoot: boolean): Promise<void> {
    const seq = (this.zoneBuildSeq += 1)
    this.zoneLoadingSeq = seq
    try {
      await this.loadZoneSceneInner(zoneDef, groundManifest, initialBoot, seq)
    } finally {
      if (this.zoneLoadingSeq === seq) this.zoneLoadingSeq = 0
    }
  }

  private async loadZoneSceneInner(zoneDef: WorldZoneDef, groundManifest: WorldZoneGroundManifestDef, initialBoot: boolean, seq: number): Promise<void> {
    if (!initialBoot) this.options.onZoneTransitionChange?.(true, zoneDef.id)
    const tracker = createWeightedZoneLoadTracker(this.assetCache, initialBoot, this.options.onLoadingProgress)
    try {
      const prevZone = this.zoneHandle; const prevZoneId = this.activeZoneDef.id; this.zoneHandle = null
      if (prevZone) { prevZone.dispose(); this.assetCache.disposeZoneTextures(prevZoneId) }
      this.activeZoneDef = zoneDef; this.activeManifest = groundManifest; this.dayNight.clearGlowTargets()
      this.suppressedPortals = collectArrivalSuppressedPortals(zoneDef, this.lastSnapshot.player.x, this.lastSnapshot.player.y)
      this.actorLayer.clearEnemies(); this.actorLayer.setActiveZoneId(zoneDef.id); this.actorLayer.setNpcPlacements(zoneDef.npcPlacements ?? [])
      tracker.beginTerrainStage(); await yieldTransitionFrame(initialBoot)
      const heroWarm = initialBoot ? Promise.race([this.actorLayer.preloadHeroSheet(), new Promise((r) => setTimeout(r, 1500))]) : Promise.resolve()
      const [handle] = await Promise.all([buildWs3dZone({ assetCache: this.assetCache, dayNight: this.dayNight, zoneDef, groundManifest }), heroWarm])
      if (this.destroyed || seq !== this.zoneBuildSeq) { handle.dispose(); return }
      this.zoneHandle = handle; this.cachedBoatSeq = -1; tracker.beginActorsStage(); await yieldTransitionFrame(initialBoot)
      await warmZoneNearbyActorsAndAudio({ zoneDef, playerPos: this.lastSnapshot.player, enemies: this.lastSnapshot.enemies, preloadPack: (id) => this.actorLayer.preloadActorPacks([id]), audioBridge: this.options.audioBridge, tracker })
      if (this.destroyed || seq !== this.zoneBuildSeq) return
      const bound = attachLoadedZoneContext({
      handle, zoneDef, groundManifest, actorLayer: this.actorLayer, vfxLayer: this.vfxLayer, encounterSpots: this.encounterSpots,
      collisionDebug: this.collisionDebug, scene: this.scene, camera: this.camera, sunLight: this.sunLight,
      dayNight: this.dayNight, playerCorePos: this.lastSnapshot.player, cameraOrbitOverride: this.cameraOrbitOverride,
      seasonMode: this.seasonMode, worldDayCount: this.lastSnapshot.worldDayCount,
      worldTimeOfDay01: this.lastSnapshot.worldTimeOfDay01, simElapsedSeconds: this.lastSnapshot.simElapsedSeconds,
      seasonAccumulation: this.seasonAccum, groundWakeField: this.groundWakeField,
      qualityProfile: this.qualityProfile, softwareRenderer: this.softwareRenderer, liveTunerOverrides: this.liveTunerOverrides,
      envMode: this.envMode, overworldFishingRigRoot: this.overworldFishingRig.root,
    })
    this.smoothHeroY = bound.smoothHeroY; this.lastHeroWorldX = bound.wx; this.lastHeroWorldZ = bound.wz
    this.heroWorldPos.set(bound.wx, bound.smoothHeroY, bound.wz)
      this.actorLayer.warmHeroSheetSlotForPrecompile(this.lastSnapshot.player); tracker.beginShadersStage(); this.shadowState.frameCounter = 0
      this.shadowState.lastZoneHandle = handle; this.shadowState.lastSunDir.copy(this.dayNight.getState().sunDir); this.shadowState.pendingAssetRefresh = false; this.shadowState.cooldownFrames = 0
      const qSpec = WS3D_QUALITY_SPECS[this.qualityProfile]; const usePost = Boolean(this.postPipeline && qSpec.postProcessEnabled)
      this.reflectionWarmReady = usePost && qSpec.waterReflectionEnabled
      if (this.renderer) { this.renderer.shadowMap.needsUpdate = true; if (!usePost) this.renderer.toneMappingExposure = 1.12 - this.dayNight.getState().nightFactor * 0.28 }
      if (this.vfxPrewarmTimer !== null) { clearTimeout(this.vfxPrewarmTimer); this.vfxPrewarmTimer = null }; await yieldTransitionFrame(initialBoot)
      await precompileAndRenderZoneInitialFrame({
        renderer: this.renderer, scene: this.scene, camera: this.camera, handle, postPipeline: this.postPipeline, usePost,
        reflectionEnabled: qSpec.waterReflectionEnabled, reflectionWarmReady: this.reflectionWarmReady, travelRespawnVfxRoot: this.vfxLayer.getTravelRespawnRoot(),
        seasonMode: this.seasonMode, worldDayCount: this.lastSnapshot.worldDayCount, envMode: this.envMode, simElapsedSeconds: this.lastSnapshot.simElapsedSeconds,
        dayNight: this.dayNight, isStale: () => this.destroyed || seq !== this.zoneBuildSeq,
      })
      await settleRenderedFrames(1)
      if (this.destroyed || seq !== this.zoneBuildSeq) return
      this.ambientAudio.update(this.lastSnapshot, 16, this.lastSnapshot.snapshotTimestampMs, resolveActiveSeason(this.seasonMode, this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount))
      tracker.finishReady()
      if (!initialBoot) this.options.onZoneTransitionChange?.(false, zoneDef.id)
      if (!this.readyFired) { this.readyFired = true; this.options.onReady?.() }
      this.vfxPrewarmTimer = setTimeout(() => {
        if (this.destroyed || seq !== this.zoneBuildSeq) return
        this.vfxPrewarmTimer = schedulePostLoadWarmup({
          renderer: this.renderer, scene: this.scene, camera: this.camera, zoneHandle: handle, vfxLayer: this.vfxLayer,
          postPipeline: this.postPipeline, qualityProfile: this.qualityProfile, warmReflection: qSpec.waterReflectionEnabled && !this.reflectionWarmReady,
          vfxPrewarmed: this.vfxPrewarmed, skipRoot: this.vfxLayer.getTravelRespawnRoot(), isDissolveActive: () => this.transitionFrozen || this.heroDissolve.isActive(),
          isStillCurrent: () => !this.destroyed && seq === this.zoneBuildSeq,
          onReflectionWarmReady: () => { this.reflectionWarmReady = true },
          onVfxPrewarmed: () => { if (!this.destroyed) { this.vfxPrewarmed = true; this.vfxPrewarmTimer = null; this.actorLayer.preloadActorPacks(resolveActivityPreloadPacksFor('dungeon', 'dungeon_tang_kinh_cac')); this.vfxLayer.prefetchPresetIds(resolveEquippedSkillPreloadPresets(this.lastSnapshot.skillSlots.map((s) => s.skillId))) } },
        })
      }, POST_REVEAL_WARMUP_DELAY_MS)
    } finally { tracker.detach() }
  }

  private handleResize(): void {
    const nextW = Math.max(320, this.options.container.clientWidth || this.viewW), nextH = Math.max(240, this.options.container.clientHeight || this.viewH)
    if (nextW === this.viewW && nextH === this.viewH) return
    this.viewW = nextW; this.viewH = nextH; this.camera.aspect = nextW / nextH; this.camera.updateProjectionMatrix()
    this.renderer?.setSize(nextW, nextH, false); this.postPipeline?.setSize(nextW, nextH)
  }

  private startLoop(): void {
    if (typeof requestAnimationFrame === 'undefined') return
    const tick = (nowMs: number): void => {
      if (this.destroyed) return
      this.rafId = requestAnimationFrame(tick)
      if (this.paused || this.zoneLoadingSeq !== 0) { this.lastFrameTimestampMs = nowMs; return }
      const deltaMs = this.lastFrameTimestampMs === null ? 16 : Math.min(100, Math.max(1, nowMs - this.lastFrameTimestampMs)); this.lastFrameTimestampMs = nowMs
      this.stepSimulationFrame(deltaMs)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  private applyPresentationShake(dtSec: number): void {
    if (this.shakeAmplitudePx <= 0.08) { this.shakeAmplitudePx = 0; return }
    this.shakeClockSec += dtSec
    const ampM = this.shakeAmplitudePx * 0.012
    this.camera.position.x += Math.sin(this.shakeClockSec * 78) * ampM
    this.camera.position.y += Math.cos(this.shakeClockSec * 94) * ampM * 0.65
    this.shakeAmplitudePx *= Math.exp(-dtSec / 0.055)
  }

  private shouldSkipThrottledRender(): boolean { return this.renderThrottled && !this.transitionFrozen && !this.soloHeroStage.active && !this.heroDissolve.isActive() && !this.showcaseDirector.isUnthrottled60Fps() && this.fishingCamBlend01 <= 0 && !this.overworldFishingState?.active && this.woodcutCamBlend01 <= 0 && !this.overworldWoodcutState?.active }
  private syncHeroTransitionVisibility(): void { this.actorLayer.setHeroVisualVanished(this.vfxLayer.isHeroVisualVanished() || this.heroDissolve.isHidden()) }
  private syncGatheringCutoutView(): void { const cutB = Math.max(this.fishingCamBlend01, this.woodcutCamBlend01); if (cutB > 1e-3) this.camera.setViewOffset(this.viewW, this.viewH, Math.round(cutB * 143 * (this.viewW / 1280)), 0, this.viewW, this.viewH); else if (this.camera.view) this.camera.clearViewOffset() }
  public stepSimulationFrame(deltaMs: number): void {
    if (this.destroyed || this.paused) return
    if (this.zoneLoadingSeq !== 0 && (this.readyFired || this.zoneLoadingSeq > 1)) return
    this.inputController.stepContinuousMovementGuard()
    const snapshot = this.options.coordinator.stepFrame(deltaMs)
    this.lastSnapshot = snapshot
    if (snapshot.zoneId !== this.activeZoneDef.id) { const n = resolveWs3dZoneAndManifest(this.options.coordinator, snapshot.zoneId, this.activeZoneDef, this.activeManifest); void this.loadZoneScene(n.zoneDef, n.groundManifest, false); this.options.onSnapshot?.(snapshot); return }
    const dtSec = Math.min(0.1, Math.max(0, deltaMs * 0.001))
    const activeSeason = resolveActiveSeason(this.seasonMode, snapshot.simElapsedSeconds, snapshot.worldDayCount)
    const activeWeather = resolveEffectiveWeather(this.envMode.weather, resolveSeasonWeatherDefault(activeSeason, this.zoneHandle?.weatherDefault ?? 'clear'))
    const accumState = this.seasonAccum.step(dtSec, activeSeason, activeWeather, this.seasonMode)
    ;(this.zoneHandle as Partial<Ws3dProtoZoneHandle> | null)?.syncSeasonGroundState?.(activeSeason)
    this.dayNight.setActiveSeason(activeSeason)
    if (!this.transitionFrozen) pollAutoWalkPortalTrigger(this.activeZoneDef, snapshot.player.x, snapshot.player.y, this.suppressedPortals, this.options.onClickPortal, this.getStoryFlags())
    this.options.audioBridge.consumeEvents(snapshot.audioEvents)
    this.ambientAudio.setGroundCoverAccumulation(accumState.leafAccumOverride !== null ? accumState.leafPresence01 : accumState.autumnLeafAccum01, accumState.seasonSnow01)
    this.ambientAudio.setHeroVisualMounted(this.actorLayer.isHeroMounted()); this.ambientAudio.update(snapshot, deltaMs, snapshot.snapshotTimestampMs, activeSeason)
    this.assetCache.stepGpuTextureUploads(this.renderer, 1)
    if (this.shouldSkipThrottledRender()) { this.options.onSnapshot?.(snapshot); return }

    const mapper = this.getCoordMapper()
    const pWorld = mapper.coreToWorldXZ(snapshot.player.x, snapshot.player.y)
    const cachedGroundY = this.getGroundHeightWorld(pWorld.wx, pWorld.wz)
    this.smoothHeroY += (cachedGroundY - this.smoothHeroY) * Math.min(1, Math.max(0.12, dtSec * 10))
    this.heroWorldPos.set(pWorld.wx, cachedGroundY, pWorld.wz)
    stepHostGroundWakeAndPush({
      groundWakeField: this.groundWakeField, zoneHandle: this.zoneHandle, accumState, activeSeason,
      lastHeroX: this.lastHeroWorldX, lastHeroZ: this.lastHeroWorldZ,
      wx: pWorld.wx, groundY: cachedGroundY, wz: pWorld.wz, dtSec, activeAnimClip: snapshot.player.activeAnimClip,
    })
    this.lastHeroWorldX = pWorld.wx; this.lastHeroWorldZ = pWorld.wz
    this.actorLayer.setActiveIslandActivity(getSnapshotIslandActivity(snapshot))
    this.showcaseDirector.step(dtSec); if (this.overworldFishingState?.facing) this.fishingCamFacing = this.overworldFishingState.facing; if (this.overworldWoodcutState?.active) this.woodcutCamDx = this.overworldWoodcutState.treeCoreX - snapshot.player.x
    this.fishingCamBlend01 = stepFishingCameraBlend(this.fishingCamBlend01, Boolean(this.overworldFishingState?.active), dtSec); this.woodcutCamBlend01 = stepWoodcutCameraBlend(this.woodcutCamBlend01, Boolean(this.overworldWoodcutState?.active), dtSec)
    this.actorLayer.setStationShowcaseHeroOverride(this.showcaseDirector.resolveHeroOverride())
    const effectiveOrbit = this.cameraOrbitOverride ?? resolveActiveFishingCameraOrbit(this.fishingCamBlend01, this.fishingCamFacing) ?? resolveActiveWoodcutCameraOrbit(this.woodcutCamBlend01, this.woodcutCamDx) ?? this.showcaseDirector.resolveOrbitOverride()
    const camX = this.overworldWoodcutState?.active ? snapshot.player.x + (this.overworldWoodcutState.treeCoreX - snapshot.player.x) * 0.38 : snapshot.player.x; const camY = this.overworldWoodcutState?.active ? snapshot.player.y + (this.overworldWoodcutState.treeCoreY - snapshot.player.y) * 0.38 : snapshot.player.y
    this.syncGatheringCutoutView()
    updateTelephotoCamera(this.camera, camX, camY, effectiveOrbit, this.smoothHeroY, mapper, this.zoneHandle?.cameraBoundsM)
    this.applyPresentationShake(dtSec)

    const simEnv = this.getSimulationEnvironmentState()
    const dayNightState = this.dayNight.update(snapshot.simElapsedSeconds, dtSec, this.envMode.timeOfDay, this.zoneHandle?.biomeTint, activeWeather, activeSeason, snapshot.worldTimeOfDay01)
    const scheduleState = syncHostScheduleAndEncounters({ coordinator: this.options.coordinator, encounterSpots: this.encounterSpots, zoneId: this.activeZoneDef.id, zoneSafeSpawn: this.activeZoneDef.safeSpawn, snapshot, timeOfDayMode: simEnv.timeOfDay, activeWeather: simEnv.weather, actorLayer: this.actorLayer })
    const camYawRad = effectiveOrbit ? THREE.MathUtils.degToRad(effectiveOrbit.yawDeg) : 0
    this.actorLayer.setContactShadowMode(Boolean(this.renderer?.shadowMap.enabled), activeWeather === 'rain')
    stepHostShadowCadence({
      state: this.shadowState, renderer: this.renderer, sunLight: this.sunLight, zoneHandle: this.zoneHandle,
      actorLayer: this.actorLayer, snapshot, sunDir: dayNightState.sunDir, heroWorldPos: this.heroWorldPos,
      smoothHeroY: this.smoothHeroY, qualityProfile: this.qualityProfile, dissolveActive: this.heroDissolve.isActive(),
    })
    this.zoneHandle?.update(dtSec, snapshot.simElapsedSeconds, this.camera.position, this.heroWorldPos, dayNightState, this.envMode.weather, CAM_AWAY_XZ, this.seasonMode, scheduleState, this.camera)
    const actorDtSec = this.hitstopRemainingSec > 0 ? 0 : dtSec
    if (this.hitstopRemainingSec > 0) this.hitstopRemainingSec = Math.max(0, this.hitstopRemainingSec - dtSec)
    this.heroDissolve.step(dtSec)
    this.syncHeroTransitionVisibility()
    const previewFrame = this.skillPreview.step(dtSec, snapshot.player)
    const bossFrame = this.bossPreview.step(dtSec, snapshot.player)
    for (const cue of previewFrame.audioCues ?? []) this.triggerTransitionSfx(cue.id, 'combat', { pitch: cue.pitch, volume: cue.volume, bypassCooldown: true })
    for (const sfxId of bossFrame.audioIds) this.triggerTransitionSfx(sfxId, 'combat')
    const enemiesForFrame = bossFrame.previewEnemies.length > 0 ? [...snapshot.enemies, ...bossFrame.previewEnemies] : snapshot.enemies
    this.actorLayer.update(previewFrame.playerForActorLayer, enemiesForFrame, snapshot.simElapsedSeconds, camYawRad, this.zoneHandle?.isPlayerOccluded() ?? false, actorDtSec, dayNightState, activeWeather, this.sunLight.color, scheduleState, cachedGroundY)
    this.overworldFishingRig.root.matrixWorldAutoUpdate = Boolean(this.overworldFishingState?.active)
    this.updateOverworldFishingVisual()
    this.stepVfxAndWeatherPass(dtSec, snapshot, camYawRad, dayNightState, pWorld, activeWeather, previewFrame, bossFrame, enemiesForFrame, cachedGroundY)
  }

  private updateOverworldFishingVisual(): void {
    const isSheet = this.actorLayer.isHeroSheetPackActive(); const heroPos = this.actorLayer.getHeroVisualWorldPosition(TMP_FISH_HERO_POS)
    const castTarget = resolveFishingCastTargetWorldPos({ zoneId: this.activeZoneDef.id, dockId: this.overworldFishingState?.dockId, islandStreamTarget: ART_CAU_CA_STREAM_TARGET, getDockById: getFishingDockById, coreToWorldXZ: (x, y) => this.getCoordMapper().coreToWorldXZ(x, y), out: TMP_FISH_CAST_TARGET })
    const hasTip = Boolean(this.overworldFishingState?.active && (isSheet ? this.actorLayer.sampleHeroSheetFishingTipWorld(TMP_FISH_HAND_R) : this.actorLayer.sampleHeroHandWorldPositions(TMP_FISH_HAND_L, TMP_FISH_HAND_R)))
    this.overworldFishingRig.update(this.overworldFishingState, heroPos, hasTip ? TMP_FISH_HAND_R : null, (wx, wz) => this.zoneHandle?.getGroundHeight(wx, wz) ?? 0, castTarget, isSheet)
  }

  private stepVfxAndWeatherPass(dtSec: number, snapshot: WorldCombatStateSnapshot, camYawRad: number, dayNightState: ReturnType<Ws3dDayNightController['update']>, pWorld: { readonly wx: number; readonly wz: number }, activeWeather: ActiveWeatherKind, previewFrame: SkillPreviewStepResult, bossFrame: BossPreviewStepResult, enemiesForFrame: WorldCombatStateSnapshot['enemies'], cachedGroundY: number): void {
    const hasHeroBodyPos = this.actorLayer.sampleHeroBodyWorldPosition(TMP_HERO_BODY_POS); const heroFootPos = this.actorLayer.getHeroVisualWorldPosition(TMP_FISH_HERO_POS)
    const heroSilhouetteBounds = this.actorLayer.getHeroSilhouetteBounds(TMP_HERO_SILHOUETTE); const heroFootY = heroFootPos.y + Math.max(0, heroSilhouetteBounds.bottomY)
    const equipWep = (previewFrame.active ? previewFrame.playerForActorLayer.equippedWeaponType : snapshot.player.equippedWeaponType) ?? null
    this.vfxLayer.setPlayerEquippedWeaponType(equipWep); this.vfxLayer.setPlayerAttackSpeed(snapshot.player.attackSpeed ?? snapshot.player.animTimeScale ?? 1)
    const activeZonesForFrame = bossFrame.groundZones.length > 0 ? [...(snapshot.activeGroundZones ?? []), ...bossFrame.groundZones] : snapshot.activeGroundZones
    this.vfxLayer.getDebuffVisualsController().setActiveGroundZones(activeZonesForFrame)
    const eventsForFrame = previewFrame.events.length > 0 || bossFrame.events.length > 0 ? [...snapshot.vfxEvents, ...previewFrame.events, ...bossFrame.events] : snapshot.vfxEvents
    const projForFrame = previewFrame.projectiles.length > 0 || bossFrame.projectiles.length > 0 ? [...(snapshot.activeProjectiles ?? []), ...previewFrame.projectiles, ...bossFrame.projectiles] : snapshot.activeProjectiles
    this.vfxLayer.enqueueEvents(eventsForFrame)
    const effPlayer = previewFrame.active ? previewFrame.playerForActorLayer : snapshot.player
    const heartAndLangBa = resolveWs3dHeartAndLangBaState({ liveAura: snapshot.player.heartMethodAura, overrides: this.liveTunerOverrides, langBaStanceActive: effPlayer.langBaStanceActive, langBaPalaceRadiusM: effPlayer.langBaPalaceRadiusM, langBaBacMinhFusionActive: effPlayer.langBaBacMinhFusionActive })
    this.vfxLayer.update(dtSec, effPlayer.x, effPlayer.y, camYawRad, {
      activeProjectiles: projForFrame, activeGroundZones: activeZonesForFrame, activeEnemies: enemiesForFrame, nightFactor: dayNightState.nightFactor,
      playerEquippedWeaponType: effPlayer.equippedWeaponType ?? null,
      playerBodyWx: hasHeroBodyPos ? TMP_HERO_BODY_POS.x : heroFootPos.x, playerBodyWz: hasHeroBodyPos ? TMP_HERO_BODY_POS.z : heroFootPos.z, playerFootY: heroFootY,
      playerActiveAnimClip: effPlayer.activeAnimClip ?? null,
      ...heartAndLangBa,
      playerWeaponAuraKind: snapshot.player.weaponAuraKind ?? null, playerBodyAuraKind: snapshot.player.bodyAuraKind ?? null,
      playerWard: snapshot.player.ward, playerMaxHp: snapshot.player.maxHp, playerAlive: snapshot.player.alive, playerGroundAuraKind: snapshot.player.groundAuraKind ?? null,
      playerHeartMethodAuraPixelSnap: Boolean(this.liveTunerOverrides.heartAuraPixelSnap),
      playerInCombat: snapshot.player.inCombat ?? false, playerIsResting: snapshot.player.isResting, playerIsMoving: effPlayer.isMoving,
      playerBaguaLitMask: snapshot.player.baguaLitMask ?? 0, playerTransformBuffRemainingSec: snapshot.player.activeTransformBuffRemainingSec ?? 0, playerFacingYawRad: this.actorLayer.getHeroVisualYawRad(),
      playerTransitionHidden: this.heroDissolve.isAuraHidden(), heroSilhouetteBounds, heroActiveActionClip: this.actorLayer.getHeroActiveActionClip(), bacMinhSatTran: snapshot.bacMinhSatTran,
      heroGroundY: cachedGroundY,
    })
    this.syncHeroTransitionVisibility()
    const impulse = this.vfxLayer.consumePresentationImpulses()
    if (impulse.hitstopMs > 0) this.hitstopRemainingSec = Math.max(this.hitstopRemainingSec, impulse.hitstopMs * 0.001)
    if (impulse.cameraShakePx > 0) this.shakeAmplitudePx = Math.max(this.shakeAmplitudePx, impulse.cameraShakePx)
    this.collisionDebug.update(snapshot, this.zoneHandle?.getGroundHeight)
    if (this.zoneLoadingSeq === 0) {
      renderHostLiveOrSweepFrame({
        state: this.soloHeroStage, canvas: this.canvas, renderer: this.renderer, scene: this.scene, camera: this.camera, zoneHandle: this.zoneHandle,
        postPipeline: this.postPipeline, qualityProfile: this.qualityProfile, reflectionWarmReady: this.reflectionWarmReady,
        focusPos: this.focusPos, pWorld, smoothHeroY: this.smoothHeroY, dayNightState, elapsedSec: snapshot.simElapsedSeconds, activeWeather,
        heroHidden: this.heroDissolve.isHidden(), activeTravelVfxCount: this.vfxLayer.getTravelRespawnVfxController().getActiveCount(),
      })
    }
    this.options.onSnapshot?.(bossFrame.active ? { ...snapshot, enemies: enemiesForFrame } : snapshot)
  }

  public computeWorldViewRect(): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } { return computeTelephotoWorldView(this.lastSnapshot.player.x, this.lastSnapshot.player.y, this.viewW, this.viewH, this.getCoordMapper()) }

  public dispatchCommand(cmd: CombatCommand): void {
    if (!this.audioUnlockedAndReady) void this.unlockWorldAudio()
    const res = dispatchHostCommandWithChoreographyCancel({
      cmd, lastSnapshot: this.lastSnapshot, showcaseDirector: this.showcaseDirector,
      dispatch: (nextCmd) => this.options.coordinator.dispatchCommand(nextCmd),
      getSnapshot: () => this.options.coordinator.getSnapshot(),
      toggleChuThien: () => this.options.coordinator.toggleChuThienCultivation?.(),
      cancelIslandActivity: () => this.options.coordinator.dispatchKernelCommand?.({ moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID, action: 'cancel_island_activity' }),
    }) as UnifiedRestCommandResult
    if (!res.ok && res.reason) this.options.onCommandRejected?.(res.reason, cmd)
    else if (cmd.kind === 'toggle_rest') {
      if (res.chuThienErrorReason) this.options.onCommandRejected?.(res.chuThienErrorReason, cmd)
      else if (res.autoStoppedCapReached) this.options.onCommandRejected?.('daily_online_chu_thien_cap_reached', cmd)
      if (res.ok) { const nextSnap = this.options.coordinator.getSnapshot?.(); if (nextSnap) this.options.onSnapshot?.(nextSnap) }
    }
  }

  public setPaused(paused: boolean): void { this.paused = paused; if (paused) this.inputController.clearMovementKeys() }
  public setRenderThrottled(throttled: boolean): void { this.renderThrottled = throttled }
  public setWorldInputEnabled(enabled: boolean): void { this.worldInputEnabled = enabled; if (!enabled) this.inputController.clearMovementKeys() }
  public setCollisionDebugVisible(visible: boolean): void { this.collisionDebug.root.matrixWorldAutoUpdate = visible; this.collisionDebug.setVisible(visible) }
  public isCollisionDebugVisible(): boolean { return this.collisionDebug.isVisible() }
  public setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void { this.guidingWindTarget = point ? { x: point.x, y: point.y } : null; this.vfxLayer.setGuidingWindTarget(this.guidingWindTarget) }
  public triggerGuidingWindPulse(): boolean {
    const vfxWithPulse = this.vfxLayer as Ws3dVfxLayer & { triggerGuidingWindPulse?: () => boolean }
    if (typeof vfxWithPulse.triggerGuidingWindPulse === 'function') {
      return vfxWithPulse.triggerGuidingWindPulse()
    }
    if (!this.guidingWindTarget) return false
    this.vfxLayer.setGuidingWindTarget(this.guidingWindTarget)
    return true
  }
  public getGuidingWindWaypoints(): readonly { readonly x: number; readonly y: number }[] { return this.vfxLayer.getGuidingWindWaypoints() }; public getGuidingWindStats() { return this.vfxLayer.getGuidingWindStats() }
  public getBoatPositions(): readonly { readonly id: string; readonly x: number; readonly y: number }[] {
    if (this.zoneHandle && this.cachedBoatSeq === this.zoneBuildSeq) return this.cachedBoatPositions
    const out = resolveHostBoatPositions(this.zoneHandle, this.getCoordMapper()); if (this.zoneHandle) { this.cachedBoatSeq = this.zoneBuildSeq; this.cachedBoatPositions = out }; return out
  }
  public setActiveDialogNpcId(npcId: string | null): void { this.actorLayer.setActiveDialogNpcId(npcId) }; public setStationShowcaseState(state: StationShowcasePayload | null): void { this.showcaseDirector.setState(state) }
  public setOverworldFishingState(state: Ws3dOverworldFishingVisualState | null): void {
    if (state?.active && state.phase === 'bite' && this.overworldFishingState?.phase !== 'bite') this.triggerTransitionSfx('IsWater00', 'combat')
    this.overworldFishingState = state; this.actorLayer.setOverworldFishingState(state); setWs3dSubtreeActive(this.overworldFishingRig.root, Boolean(state?.active))
    if (!state?.active) { this.overworldFishingRig.update(null, this.heroWorldPos, null, () => 0); this.overworldFishingRig.root.updateMatrixWorld(true) }
  }
  public setOverworldWoodcutState(state: Ws3dOverworldWoodcutVisualState | null): void {
    const prevStrikes = this.overworldWoodcutState?.strikesCompleted ?? 0; this.overworldWoodcutState = state
    if (state?.active && state.strikesCompleted > prevStrikes && state.strikesCompleted > 0) { this.actorLayer.triggerHeroActionClip('woodcut', 0.66); this.shakeAmplitudePx = Math.max(this.shakeAmplitudePx, 3.2) }
  }
  public getChoppableTreeById(treeId: string): ChoppableTreeSummary | null { return this.zoneHandle?.choppableTrees?.getTreeById(treeId) ?? null }; public fellChoppableTree(treeId: string): boolean { return this.zoneHandle?.choppableTrees?.fellTree(treeId) ?? false }
  public findNearestStandingTree(coreX: number, coreY: number, maxRadiusPx?: number): ChoppableTreeSummary | null { return this.zoneHandle?.choppableTrees?.findNearestStandingTree(coreX, coreY, maxRadiusPx) ?? null }
  public getLoadedCelPackIds(): readonly string[] { return this.actorLayer.getLoadedCelPackIds() }; public getVfxStats(): Ws3dVfxStatsSnapshot { return this.vfxLayer.getVfxStats() }
  public getNpcDiagnosticStates(): ReturnType<Ws3dActorLayer['getNpcNodesDiagnostic']> { return this.actorLayer.getNpcNodesDiagnostic() }; public setEnvironmentMode(mode: Ws3dEnvironmentMode): void { this.envMode = { timeOfDay: mode.timeOfDay, weather: mode.weather } }
  public setQualityProfile(profile: Ws3dQualityProfile): void {
    if (this.qualityProfileApplied && this.qualityProfile === profile) return
    this.qualityProfileApplied = true; this.qualityProfile = profile
    const res = applyQualityProfileWithWarmup({
      profile, renderer: this.renderer, scene: this.scene, camera: this.camera, sunLight: this.sunLight, dayNight: this.dayNight,
      currentPostPipeline: this.postPipeline, viewW: this.viewW, viewH: this.viewH, softwareRenderer: this.softwareRenderer,
      preferredDofEnabled: this.preferredDofEnabled, liveTunerOverrides: this.liveTunerOverrides, zoneHandle: this.zoneHandle,
    })
    this.postPipeline = res.postPipeline; this.reflectionWarmReady = res.reflectionWarmReady; this.vfxPrewarmed = res.vfxPrewarmed
  }
  public setSeasonMode(mode: Ws3dSeasonMode): void {
    const prevMode = this.seasonMode; this.seasonMode = mode
    const active = resolveActiveSeason(mode, this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount)
    this.seasonAccum.setSeasonMode(mode, active)
    if (mode === 'auto' && prevMode !== 'auto') this.seasonAccum.seedFromAutoTimeOfDay(active, this.lastSnapshot.worldTimeOfDay01 ?? 0)
    this.zoneHandle?.setSeasonMode?.(mode, { elapsedSec: this.lastSnapshot.simElapsedSeconds, worldDayCount: this.lastSnapshot.worldDayCount })
    this.dayNight.setActiveSeason(active); (this.zoneHandle as Partial<Ws3dProtoZoneHandle> | null)?.syncSeasonGroundState?.(active)
  }
  public setLiveTunerOverrides(overrides: Ws3dLiveTunerOverrides): void {
    this.liveTunerOverrides = { ...overrides }; this.seasonAccum.setOverrides(this.liveTunerOverrides)
    this.options.coordinator.setPreviewMainHeartScrollId?.(this.liveTunerOverrides.heartAuraPreviewScrollId ?? null)
    this.postPipeline?.applyTunerOverrides(this.liveTunerOverrides); this.zoneHandle?.setLiveTunerOverrides?.(this.liveTunerOverrides)
    const synced = syncLiveTunerPreviewDrivers({
      overrides, player: this.lastSnapshot.player, heroVisualYawRad: this.actorLayer.getHeroVisualYawRad(),
      skillPreview: this.skillPreview, bossPreview: this.bossPreview,
      lastSkillSeq: this.lastSkillPreviewSeq, lastBossSeq: this.lastBossPreviewSeq,
      clearBossTelegraphs: () => this.vfxLayer.getBossTelegraphManager().clearAll(),
      playCombatSfx: (id, o) => this.triggerTransitionSfx(id, 'combat', o),
    })
    this.lastSkillPreviewSeq = synced.nextSkillSeq; this.lastBossPreviewSeq = synced.nextBossSeq
  }
  public getLiveTunerState(): Ws3dLiveTunerStateSnapshot {
    return { qualityProfile: this.qualityProfile, seasonMode: this.seasonMode, activeSeason: resolveActiveSeason(this.seasonMode, this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount), timeOfDay: this.envMode.timeOfDay, weather: this.envMode.weather, dofEnabled: this.isDofEnabled(), overrides: { ...this.liveTunerOverrides } }
  }
  public setDofEnabled(enabled: boolean): void { this.preferredDofEnabled = enabled; this.postPipeline?.setDofEnabled(enabled) }; public isDofEnabled(): boolean { return this.postPipeline?.isDofEnabled() ?? this.preferredDofEnabled ?? true }
  public setControlScheme(scheme: ControlSchemeId): void { this.controlScheme = scheme; this.inputController.setControlScheme(scheme) }
  public setWorldMode(mode: Ws3dWorldMode): void { if (this.worldMode === mode) return; this.worldMode = mode; this.actorLayer.setShowHeroOverheadLabel(mode !== 'solo') }; public getWorldMode(): Ws3dWorldMode { return this.worldMode }
  public applyAudioPreferences(prefs: import('@/game/audio/WuxiaAudioBridge').WuxiaAudioPreferences): void {
    const wasMuted = this.options.audioBridge.getStatus().muted; this.options.audioBridge.applyAudioPreferences(prefs)
    if (!prefs.enabled) this.audioUnlockedAndReady = false; else if (wasMuted && !this.destroyed) void this.unlockWorldAudio()
  }
  public setHeroHairId(id: import('./ws3dModularWardrobe').ModularHairId): void { void this.actorLayer.setHeroHairId(id) }; public getHeroHairId(): import('./ws3dModularWardrobe').ModularHairId { return this.actorLayer.getHeroHairId() }
  public setHeroOutfitId(id: import('./ws3dModularWardrobe').ModularOutfitId): void { void this.actorLayer.setHeroOutfitId(id) }; public getHeroOutfitId(): import('./ws3dModularWardrobe').ModularOutfitId { return this.actorLayer.getHeroOutfitId() }
  public setHeroMountToggleEnabled(enabled: boolean): void { this.actorLayer.setHeroMountToggleEnabled(enabled) }; public isHeroMounted(): boolean { return this.actorLayer.isHeroMounted() }
  public preloadActorPacks(packIds: readonly string[]): void { this.actorLayer.preloadActorPacks(packIds) }
  public triggerHeroQiBurst(durationSec?: number): void { this.actorLayer.triggerHeroQiBurst(durationSec) }; public triggerHeroActionClip(clipName: string, durationSec?: number): void { this.actorLayer.triggerHeroActionClip(clipName, durationSec) }
  public attachCanvasToContainer(): void { if (!this.destroyed && this.canvas.parentElement !== this.options.container) this.options.container.appendChild(this.canvas) }; public detachCanvasFromContainer(): void { if (this.canvas.parentElement === this.options.container) this.options.container.removeChild(this.canvas) }
  public setCameraOrbitOverride(yawDeg: number | null, elevDeg = 20.6, distM = 32.6): void {
    this.cameraOrbitOverride = yawDeg === null ? null : { yawDeg, elevDeg, distM }
    updateTelephotoCamera(this.camera, this.lastSnapshot.player.x, this.lastSnapshot.player.y, this.cameraOrbitOverride, this.smoothHeroY, this.getCoordMapper(), this.zoneHandle?.cameraBoundsM)
  }
  public getSeasonAccumulationState() { return this.seasonAccum.getState() }
  public getGroundWakeDiagnostics() { return this.groundWakeField.getDiagnostics() }
  public getSimulationEnvironmentState(): { readonly timeOfDay: 'auto'; readonly weather: string; readonly season: Ws3dActiveSeason } {
    const season = resolveActiveSeason('auto', this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount)
    const weather = resolveEffectiveWeather('biome', resolveSeasonWeatherDefault(season, this.zoneHandle?.weatherDefault ?? 'clear'))
    return { timeOfDay: 'auto', weather, season }
  }
  public getEnvironmentState(): Ws3dEnvironmentStateSnapshot {
    const dn = this.dayNight.getState(); const season = resolveActiveSeason(this.seasonMode, this.lastSnapshot.simElapsedSeconds, this.lastSnapshot.worldDayCount)
    return { timeOfDay: this.envMode.timeOfDay, weather: resolveEffectiveWeather(this.envMode.weather, resolveSeasonWeatherDefault(season, this.zoneHandle?.weatherDefault ?? 'clear')), season, qualityProfile: this.qualityProfile, phase: dn.phase, nightFactor: dn.nightFactor, wildlifeCount: this.zoneHandle?.getWildlifeCount() ?? 0 }
  }
  public getWorldSceneDiagnosticProxy(): Record<string, unknown> {
    return buildWs3dWorldSceneDiagnosticProxy({
      coordinator: this.options.coordinator, getLastSnapshot: () => this.lastSnapshot, getZoneDef: () => this.activeZoneDef,
      getZoneHandle: () => this.zoneHandle, getWorldView: () => this.computeWorldViewRect(),
      playerRenderer: this.actorLayer.getPlayerRendererDiagnostic(), enemyNodes: this.actorLayer.getEnemyNodesDiagnostic(), npcNodes: this.actorLayer.getNpcNodesDiagnostic(),
      projectCoreToCanvasFraction: (x, y) => this.projectCoreToCanvasFraction(x, y), textureKeys: () => [...this.assetCache.getLoadedKeys()],
      setEnvironmentMode: (m) => this.setEnvironmentMode(m), setQualityProfile: (p) => this.setQualityProfile(p), setSeasonMode: (m) => this.setSeasonMode(m),
      setLiveTunerOverrides: (o) => this.setLiveTunerOverrides(o), getLiveTunerState: () => this.getLiveTunerState(),
      setHeroHairId: (id) => this.setHeroHairId(id), getHeroHairId: () => this.getHeroHairId(), setHeroOutfitId: (id) => this.setHeroOutfitId(id), getHeroOutfitId: () => this.getHeroOutfitId(),
      setHeroMountToggleEnabled: (e) => this.setHeroMountToggleEnabled(e), isHeroMounted: () => this.isHeroMounted(), triggerHeroQiBurst: (d) => this.triggerHeroQiBurst(d), triggerHeroActionClip: (c, d) => this.triggerHeroActionClip(c, d),
      setActiveDialogNpcId: (id) => this.setActiveDialogNpcId(id), setStationShowcaseState: (s) => this.setStationShowcaseState(s), getStationShowcaseState: () => this.showcaseDirector.getState(),
      getLoadedCelPackIds: () => this.getLoadedCelPackIds(), getVfxStats: () => this.getVfxStats(), setCameraOrbitOverride: (y, e, d) => this.setCameraOrbitOverride(y, e, d),
      playHeroDisintegrate: () => this.playHeroDisintegrate(), playHeroDepartureSeal: () => this.playHeroDepartureSeal(), playHeroArrivalReform: (v) => this.playHeroArrivalReform(v),
      setHeroTransitionHidden: (v) => this.setHeroTransitionHidden(v), getHeroScreenYNormalized: () => this.getHeroScreenYNormalized(), getEnvironmentState: () => this.getEnvironmentState(),
      getSimulationEnvironmentState: () => this.getSimulationEnvironmentState(), getTownCrowdDiagnostic: () => this.actorLayer.getTownCrowdDiagnostic(),
      setSceneVisible: (v) => { this.canvas.style.display = v ? 'block' : 'none' },
    })
  }

  public projectCoreToCanvasFraction(coreX: number, coreY: number): { readonly nx: number; readonly ny: number } {
    const p = this.getCoordMapper().coreToWorldXZ(coreX, coreY); this.camera.updateMatrixWorld(); this.focusPos.set(p.wx, this.zoneHandle?.getGroundHeight(p.wx, p.wz) ?? 0, p.wz).project(this.camera)
    return { nx: (this.focusPos.x + 1) * 0.5, ny: (1 - this.focusPos.y) * 0.5 }
  }
  private triggerTransitionSfx(id: string, category: 'combat' | 'ui', opts?: { readonly pitch?: number; readonly volume?: number; readonly bypassCooldown?: boolean }): void {
    if (!this.destroyed) this.options.audioBridge.trigger({ id, category, action: 'play_sfx', ...opts, timestampMs: this.options.coordinator.timeAuthority.now(), worldPoint: { x: this.lastSnapshot.player.x, y: this.lastSnapshot.player.y } })
  }
  public playHeroDisintegrate(): void { if (!this.destroyed) { this.heroDissolve.playDisintegrate(); this.syncHeroTransitionVisibility(); this.vfxLayer.playHeroDisintegrate(); this.triggerTransitionSfx('burst', 'combat') } }
  public playPeacefulHeroDisintegrate(): void { if (!this.destroyed) { this.heroDissolve.playPeacefulDisintegrate(); this.syncHeroTransitionVisibility(); this.vfxLayer.playHeroDisintegrate() } }; public isHeroDissolvePeeling(): boolean { return !this.destroyed && this.heroDissolve.isActive() && !this.heroDissolve.isHidden() }
  public playHeroDepartureSeal(): void { if (!this.destroyed) { this.vfxLayer.playHeroDepartureSeal(); this.triggerTransitionSfx('gl_skill_buff_001', 'combat') } }
  public playHeroArrivalReform(variant: HeroArrivalReformVariant): void {
    if (this.destroyed) return
    this.heroDissolve.playArrivalReform(); this.syncHeroTransitionVisibility(); this.vfxLayer.playHeroArrivalReform(variant); this.triggerTransitionSfx('fight_curea_001', 'combat')
    if (variant === 'home' || variant === 'relay') this.triggerTransitionSfx('bmse_entervillage01', 'ui')
  }
  public setHeroTransitionHidden(hidden: boolean): void { if (!this.destroyed) { this.heroDissolve.setTransitionHidden(hidden); this.syncHeroTransitionVisibility() } }
  public setTransitionFrozen(frozen: boolean): void { this.transitionFrozen = frozen; if (frozen) this.inputController.clearMovementKeys() }
  public setTransitionAudioOpenness(openness01: number): void { if (!this.destroyed) this.options.audioBridge.setTransitionOpenness(openness01) }; public syncPeerSpiritButterflies(entries: readonly Ws3dPeerButterflySyncEntry[]): void { if (!this.destroyed) { const c = this.vfxLayer.getTravelRespawnVfxController(); c.syncPeerButterflies(entries); setWs3dSubtreeActive(this.vfxLayer.getTravelRespawnRoot(), c.getActiveCount() > 0) } }
  public prefetchZoneAssets(targetZoneId: string | null | undefined): void {
    if (this.destroyed || !targetZoneId || targetZoneId === this.activeZoneDef.id) return
    const n = resolveWs3dZoneAndManifest(this.options.coordinator, targetZoneId, this.activeZoneDef, this.activeManifest)
    prefetchDestinationZoneAssets({ assetCache: this.assetCache, zoneDef: n.zoneDef, zoneSlug: n.groundManifest.slug || n.zoneDef.id, preloadPack: (id) => this.actorLayer.preloadActorPacks([id]), audioBridge: this.options.audioBridge })
  }
  public notifyWorldZoneMutated(): void {
    if (this.destroyed) return
    const snap = this.options.coordinator.getSnapshot(); this.lastSnapshot = snap
    if (snap.zoneId !== this.activeZoneDef.id) { const n = resolveWs3dZoneAndManifest(this.options.coordinator, snap.zoneId, this.activeZoneDef, this.activeManifest); void this.loadZoneScene(n.zoneDef, n.groundManifest, false); return }
    this.ambientAudio.update(snap, 16, snap.snapshotTimestampMs, resolveActiveSeason(this.seasonMode, snap.simElapsedSeconds, snap.worldDayCount))
  }
  private buildTransitionCtx(): HostSnapshotCaptureContext {
    return {
      canvas: this.canvas, renderer: this.renderer, scene: this.scene, camera: this.camera, sunLight: this.sunLight, zoneHandle: this.zoneHandle,
      activeZoneDef: this.activeZoneDef, coordinator: this.options.coordinator, actorLayer: this.actorLayer, vfxLayer: this.vfxLayer, heroDissolve: this.heroDissolve,
      encounterSpots: this.encounterSpots, overworldFishingRigRoot: this.overworldFishingRig.root, collisionDebugRoot: this.collisionDebug.root,
      dayNight: this.dayNight, postPipeline: this.postPipeline, qualityProfile: this.qualityProfile, reflectionWarmReady: this.reflectionWarmReady,
      seasonMode: this.seasonMode, envMode: this.envMode, effectiveOrbit: this.cameraOrbitOverride, mapper: this.getCoordMapper(),
      focusPos: this.focusPos, heroWorldPos: this.heroWorldPos, getGroundHeightWorld: (wx, wz) => this.getGroundHeightWorld(wx, wz),
      syncHeroTransitionVisibility: () => this.syncHeroTransitionVisibility(), onSnapshotSynced: (snap, gy) => { this.lastSnapshot = snap; this.smoothHeroY = gy },
    }
  }
  public setTransitionSweep(sweep: Ws3dTransitionSweepUniforms | null): void { if (!this.destroyed) setHostTransitionSweep(this.soloHeroStage, this.buildTransitionCtx(), sweep) }
  public getHeroChestNormalized(): { readonly nx: number; readonly ny: number } { return this.destroyed ? { nx: 0.5, ny: 0.54 } : projectHostHeroChestNormalized(this.buildTransitionCtx()) }
  public getHeroScreenYNormalized(): number | null {
    if (this.destroyed) return null; const p = this.projectCoreToCanvasFraction(this.lastSnapshot.player.x, this.lastSnapshot.player.y); return Number.isFinite(p.ny) ? Math.max(0, Math.min(1, p.ny)) : null
  }
  private installGlobalAudioGestureListener(): void {
    if (typeof window === 'undefined') return; const evts = ['pointerdown', 'keydown', 'touchstart'] as const
    const onGesture = (): void => { if (this.destroyed) { this.removeAudioGestureListener?.(); this.removeAudioGestureListener = null; return }; if (!this.options.audioBridge.getStatus().muted) void this.unlockWorldAudio() }
    evts.forEach((evt) => window.addEventListener(evt, onGesture, { passive: true })); this.removeAudioGestureListener = () => evts.forEach((evt) => window.removeEventListener(evt, onGesture))
  }
  private async unlockWorldAudio(): Promise<void> {
    if (!this.destroyed && (await this.options.audioBridge.unlock()) && !this.destroyed && (await this.options.audioBridge.loadManifest()) && !this.destroyed && !this.audioUnlockedAndReady) this.notifyAudioUnlocked()
  }
  public setBgmOverride(trackId: string | null): void { this.ambientAudio.setBgmOverride(trackId, this.options.coordinator.timeAuthority.now(), this.activeZoneDef.id) }; public getEffectiveBgmTrackId(): string { return this.ambientAudio.getEffectiveBgmTrackId(this.activeZoneDef.id) }
  public notifyAudioUnlocked(): void {
    if (this.destroyed) return
    this.audioUnlockedAndReady = true; this.removeAudioGestureListener?.(); this.removeAudioGestureListener = null
    this.ambientAudio.onAudioUnlocked(this.activeZoneDef.id, this.options.coordinator.timeAuthority.now())
    if (!this.combatSfxPreloaded && this.options.audioBridge.getStatus().manifestLoaded) { this.combatSfxPreloaded = true; this.options.audioBridge.preloadSfxIds(COMBAT_SFX_PRELOAD_IDS) }
  }
  public destroy(): void {
    if (this.destroyed) return
    this.destroyed = true; this.removeAudioGestureListener?.(); this.removeAudioGestureListener = null; this.options.coordinator.setPreviewMainHeartScrollId?.(null)
    if (this.vfxPrewarmTimer !== null) { clearTimeout(this.vfxPrewarmTimer); this.vfxPrewarmTimer = null }
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId)
    this.resizeObserver?.disconnect(); this.inputController.dispose(); disposeHostTransitionStage(this.soloHeroStage); bindHeroDissolveController(this.renderer, null); this.heroDissolve.reset()
    this.zoneHandle?.dispose(); this.groundWakeField.dispose(); this.actorLayer.dispose(); this.encounterSpots.dispose()
    this.vfxLayer.dispose(); this.overworldFishingRig.dispose(); this.collisionDebug.dispose(); this.assetCache.disposeAll()
    this.postPipeline?.dispose(); this.renderer?.dispose(); this.ambientAudio.reset(); this.options.audioBridge.setTransitionOpenness(1); this.options.audioBridge.dispose(); this.canvas.remove()
  }
}
