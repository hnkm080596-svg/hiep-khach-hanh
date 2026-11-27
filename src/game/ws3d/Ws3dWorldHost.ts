// Official Wandering Sword 3D HD-2D world host: simulation loop, telephoto camera, shadows, and diagnostics.

import * as THREE from 'three'
import type { CombatCommand } from '@/core/contracts/combat'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef, WorldZoneGroundManifestDef } from '@/core/world/WorldMapContract'
import { WorldAmbientAudioController } from '@/game/audio/WorldAmbientAudioController'
import { WuxiaAudioBridge } from '@/game/audio/WuxiaAudioBridge'
import { Ws3dActorLayer } from './ws3dActorLayer'
import { Ws3dAssetCache } from './ws3dAssets'
import { resolveEffectiveWeather } from './ws3dAtmosphere'
import { Ws3dCollisionDebugOverlay } from './ws3dCollisionDebug'
import { Ws3dDayNightController } from './ws3dDayNight'
import {
  collectArrivalSuppressedPortals, computeTelephotoWorldView, createWs3dSceneLights,
  createWs3dWebglPipeline, pollAutoWalkPortalTrigger, resolveWs3dZoneAndManifest,
  updateSunShadowFrustum, updateTelephotoCamera, WS3D_CAMERA_FOCUS_Y, WS3D_CAMERA_FOV_DEG,
  Ws3dHostInputController, type CameraOrbitOverride,
} from './ws3dHostInput'
import type { Ws3dPostPipeline } from './ws3dPostPipeline'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dEnvironmentMode } from './ws3dSchema'
import { Ws3dVfxLayer, type Ws3dVfxStatsSnapshot } from './ws3dVfxLayer'
import { buildWs3dZone, type Ws3dZoneHandle } from './ws3dZoneBuilder'

export interface Ws3dWorldHostOptions {
  readonly container: HTMLElement
  readonly coordinator: SessionCoordinator
  readonly zoneDef: WorldZoneDef
  readonly groundManifest: WorldZoneGroundManifestDef
  readonly audioBridge: WuxiaAudioBridge
  readonly initialCollisionDebug?: boolean
  readonly initialWorldInputEnabled?: boolean
  readonly translate?: (key: string) => string
  readonly onClickPortal?: (portalId: string) => void
  readonly onClickRelay?: (relayId: string) => void
  readonly onClickNpc?: (npcId: string) => void
  readonly onReady?: () => void
  readonly onSnapshot?: (snapshot: WorldCombatStateSnapshot) => void
  readonly onZoneTransitionChange?: (transitioning: boolean, zoneId: string) => void
}

export interface Ws3dEnvironmentStateSnapshot {
  readonly timeOfDay: Ws3dEnvironmentMode['timeOfDay']
  readonly weather: string
  readonly phase: string
  readonly nightFactor: number
  readonly wildlifeCount: number
}

const CAM_AWAY_XZ = new THREE.Vector3(0, 0, 1)

export class Ws3dWorldHost {
  public readonly canvas: HTMLCanvasElement
  private readonly options: Ws3dWorldHostOptions
  private readonly scene = new THREE.Scene()
  private readonly camera: THREE.PerspectiveCamera
  private readonly renderer: THREE.WebGLRenderer | null
  private readonly postPipeline: Ws3dPostPipeline | null
  private readonly assetCache = new Ws3dAssetCache()
  private readonly sunLight: THREE.DirectionalLight
  private readonly dayNight: Ws3dDayNightController
  private readonly actorLayer: Ws3dActorLayer
  private readonly vfxLayer: Ws3dVfxLayer
  private readonly collisionDebug: Ws3dCollisionDebugOverlay
  private readonly ambientAudio: WorldAmbientAudioController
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
  private cameraOrbitOverride: CameraOrbitOverride | null = null
  private smoothHeroY = 0
  private hitstopRemainingSec = 0; private shakeAmplitudePx = 0; private shakeClockSec = 0
  private viewW = 1280
  private viewH = 720
  private worldInputEnabled: boolean
  private paused = false
  private destroyed = false
  private zoneBuildSeq = 0
  private rafId: number | null = null
  private lastFrameTimestampMs: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private readyFired = false

  constructor(options: Ws3dWorldHostOptions) {
    this.options = options
    this.activeZoneDef = options.zoneDef
    this.activeManifest = options.groundManifest
    this.worldInputEnabled = options.initialWorldInputEnabled ?? true
    this.lastSnapshot = options.coordinator.getSnapshot()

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
    const { renderer, postPipeline } = createWs3dWebglPipeline(this.canvas, this.scene, this.camera, this.viewW, this.viewH)
    this.renderer = renderer; this.postPipeline = postPipeline

    this.dayNight = new Ws3dDayNightController({ scene: this.scene, sunLight, hemiLight, bounceLight })
    this.actorLayer = new Ws3dActorLayer(this.assetCache, options.translate)
    this.vfxLayer = new Ws3dVfxLayer(this.assetCache)
    this.vfxLayer.setHeroHandPositionResolver((l, r) => this.actorLayer.sampleHeroHandWorldPositions(l, r))
    this.vfxLayer.setHeroSwordTipResolver((outTip) => this.actorLayer.sampleHeroSwordTipWorldPosition(outTip))
    this.vfxLayer.setHeroAfterimageSpawner((clip, hex) => this.actorLayer.spawnHeroAfterimageClone(clip, hex))
    this.actorLayer.setSpiritSwordTemplateListener((wp) => this.vfxLayer.getVoDangChanVoVfxController().attachModularSwordTemplate(wp))
    this.vfxLayer.getDebuffVisualsController().setBigDipperZonePredicate((wx, wz) => this.vfxLayer.getVoDangChanVoVfxController().isWorldPointInBigDipper(wx, wz))
    this.collisionDebug = new Ws3dCollisionDebugOverlay(options.initialCollisionDebug ?? false)
    this.ambientAudio = new WorldAmbientAudioController(options.audioBridge)
    this.scene.add(this.actorLayer.root, this.vfxLayer.root, this.collisionDebug.root)

    this.inputController = new Ws3dHostInputController({
      domElement: this.canvas, getCamera: () => this.camera,
      getInteractiveMeshes: () => this.collectInteractiveMeshes(),
      getTerrainMeshes: () => this.zoneHandle?.terrainMeshes ?? [],
      getHeroGroundY: () => this.smoothHeroY,
      getHeroCorePos: () => ({ x: this.lastSnapshot.player.x, y: this.lastSnapshot.player.y }),
      getCoordMapper: () => this.getCoordMapper(),
      getHeightfield: () => this.zoneHandle?.heightfield ?? null,
      isInputEnabled: () => this.worldInputEnabled && !this.paused,
      getSelectedTargetId: () => this.lastSnapshot.selectedTargetId,
      onCommand: (cmd) => this.dispatchCommand(cmd),
      onClickPortal: options.onClickPortal, onClickRelay: options.onClickRelay, onClickNpc: options.onClickNpc,
      onGroundClickVisual: (x, y) => this.vfxLayer.spawnMovePulse(x, y),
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

  private collectInteractiveMeshes(): readonly THREE.Object3D[] {
    this.interactiveMeshesBuffer.length = 0
    if (this.zoneHandle) for (const m of this.zoneHandle.interactiveMeshes) this.interactiveMeshesBuffer.push(m)
    for (const m of this.actorLayer.getInteractiveMeshes()) this.interactiveMeshesBuffer.push(m)
    return this.interactiveMeshesBuffer
  }

  private async loadZoneScene(zoneDef: WorldZoneDef, groundManifest: WorldZoneGroundManifestDef, initialBoot: boolean): Promise<void> {
    const seq = (this.zoneBuildSeq += 1)
    if (!initialBoot) this.options.onZoneTransitionChange?.(true, zoneDef.id)

    const prevZone = this.zoneHandle; const prevZoneId = this.activeZoneDef.id
    this.zoneHandle = null
    if (prevZone) { prevZone.dispose(); this.assetCache.disposeZoneTextures(prevZoneId) }

    this.activeZoneDef = zoneDef; this.activeManifest = groundManifest
    this.dayNight.clearGlowTargets()
    this.suppressedPortals = collectArrivalSuppressedPortals(zoneDef, this.lastSnapshot.player.x, this.lastSnapshot.player.y)
    this.actorLayer.clearEnemies(); this.actorLayer.setNpcPlacements(zoneDef.npcPlacements ?? [])
    this.collisionDebug.buildStatic(zoneDef, groundManifest)

    const handle = await buildWs3dZone({ assetCache: this.assetCache, dayNight: this.dayNight, zoneDef, groundManifest })
    if (this.destroyed || seq !== this.zoneBuildSeq) { handle.dispose(); return }
    this.zoneHandle = handle
    this.actorLayer.setCoordMapper(handle.coordMapper); this.actorLayer.setGroundHeightResolver(handle.getGroundHeight)
    this.vfxLayer.setCoordMapper(handle.coordMapper); this.vfxLayer.setGroundHeightResolver(handle.getGroundHeight)
    this.collisionDebug.buildStatic(zoneDef, groundManifest, handle.getGroundHeight, handle.coordMapper)
    const sp = handle.coordMapper.coreToWorldXZ(this.lastSnapshot.player.x, this.lastSnapshot.player.y)
    this.smoothHeroY = handle.getGroundHeight(sp.wx, sp.wz)
    updateTelephotoCamera(this.camera, this.lastSnapshot.player.x, this.lastSnapshot.player.y, this.cameraOrbitOverride, this.smoothHeroY, handle.coordMapper)
    this.scene.add(handle.zoneRoot)
    if (!initialBoot) this.options.onZoneTransitionChange?.(false, zoneDef.id)
    if (!this.readyFired) { this.readyFired = true; this.options.onReady?.() }
  }

  private handleResize(): void {
    const nextW = Math.max(320, this.options.container.clientWidth || this.viewW)
    const nextH = Math.max(240, this.options.container.clientHeight || this.viewH)
    if (nextW === this.viewW && nextH === this.viewH) return
    this.viewW = nextW; this.viewH = nextH
    this.camera.aspect = nextW / nextH; this.camera.updateProjectionMatrix()
    this.renderer?.setSize(nextW, nextH, false); this.postPipeline?.setSize(nextW, nextH)
  }

  private startLoop(): void {
    if (typeof requestAnimationFrame === 'undefined') return
    const tick = (nowMs: number): void => {
      if (this.destroyed) return
      this.rafId = requestAnimationFrame(tick)
      if (this.paused) { this.lastFrameTimestampMs = nowMs; return }
      const deltaMs = this.lastFrameTimestampMs === null ? 16 : Math.min(100, Math.max(1, nowMs - this.lastFrameTimestampMs))
      this.lastFrameTimestampMs = nowMs; this.stepSimulationFrame(deltaMs)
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

  private syncHeroParryVisuals(snapshot: WorldCombatStateSnapshot): void {
    if (snapshot.vfxEvents.some((e) => e.burstKind === 'parry_riposte_finisher')) {
      this.actorLayer.notifyHeroParryEvent('execute')
      return
    }
    const parryClash = snapshot.vfxEvents.some((e) => e.kind === 'parry_clash' || e.burstKind === 'parry_clash')
    const parryStanceActivated =
      !snapshot.player.activeAnimClip &&
      !snapshot.vfxEvents.some((e) => e.kind === 'skill_burst' || e.kind === 'projectile') &&
      snapshot.audioEvents.some((a) => a.id === 'q_blade_voice')
    if (parryClash || parryStanceActivated) this.actorLayer.notifyHeroParryEvent('parry')
  }

  public stepSimulationFrame(deltaMs: number): void {
    if (this.destroyed || this.paused) return
    this.inputController.stepContinuousMovementGuard()
    const snapshot = this.options.coordinator.stepFrame(deltaMs)
    this.lastSnapshot = snapshot

    if (snapshot.zoneId !== this.activeZoneDef.id) {
      const next = resolveWs3dZoneAndManifest(this.options.coordinator, snapshot.zoneId, this.activeZoneDef, this.activeManifest)
      void this.loadZoneScene(next.zoneDef, next.groundManifest, false)
    }

    const dtSec = Math.min(0.1, Math.max(0, deltaMs * 0.001))
    const mapper = this.getCoordMapper()
    const pWorld = mapper.coreToWorldXZ(snapshot.player.x, snapshot.player.y)
    const hf = this.zoneHandle?.heightfield
    const samplePt = hf && !hf.isWalkable(pWorld.wx, pWorld.wz) ? hf.resolveNearestWalkable(pWorld.wx, pWorld.wz, 1.5) : pWorld
    const groundY = this.zoneHandle?.getGroundHeight(samplePt.wx, samplePt.wz) ?? 0
    this.smoothHeroY += (groundY - this.smoothHeroY) * Math.min(1, Math.max(0.12, dtSec * 10))
    this.heroWorldPos.set(pWorld.wx, groundY, pWorld.wz)
    updateTelephotoCamera(this.camera, snapshot.player.x, snapshot.player.y, this.cameraOrbitOverride, this.smoothHeroY, mapper)
    this.applyPresentationShake(dtSec)

    const dayNightState = this.dayNight.update(snapshot.simElapsedSeconds, dtSec, this.envMode.timeOfDay, this.zoneHandle?.biomeTint)
    updateSunShadowFrustum(this.sunLight, this.heroWorldPos, dayNightState.sunDir)
    const camYawRad = this.cameraOrbitOverride ? THREE.MathUtils.degToRad(this.cameraOrbitOverride.yawDeg) : 0
    this.zoneHandle?.update(dtSec, snapshot.simElapsedSeconds, this.camera.position, this.heroWorldPos, dayNightState, this.envMode.weather, CAM_AWAY_XZ)
    const actorDtSec = this.hitstopRemainingSec > 0 ? 0 : dtSec
    if (this.hitstopRemainingSec > 0) this.hitstopRemainingSec = Math.max(0, this.hitstopRemainingSec - dtSec)
    this.syncHeroParryVisuals(snapshot)
    this.actorLayer.update(snapshot.player, snapshot.enemies, snapshot.simElapsedSeconds, camYawRad, this.zoneHandle?.isPlayerOccluded() ?? false, actorDtSec, dayNightState)
    this.vfxLayer.setPlayerEquippedWeaponType(snapshot.player.equippedWeaponType ?? null)
    this.vfxLayer.getDebuffVisualsController().setActiveGroundZones(snapshot.activeGroundZones); this.vfxLayer.enqueueEvents(snapshot.vfxEvents)
    this.vfxLayer.update(dtSec, snapshot.player.x, snapshot.player.y, camYawRad, {
      activeProjectiles: snapshot.activeProjectiles, activeGroundZones: snapshot.activeGroundZones, activeEnemies: snapshot.enemies,
      nightFactor: dayNightState.nightFactor, playerEquippedWeaponType: snapshot.player.equippedWeaponType ?? null,
      playerActiveAnimClip: snapshot.player.activeAnimClip ?? null,
      playerWeaponAuraKind: snapshot.player.weaponAuraKind ?? null, playerBodyAuraKind: snapshot.player.bodyAuraKind ?? null,
      playerWard: snapshot.player.ward, playerMaxHp: snapshot.player.maxHp, playerAlive: snapshot.player.alive,
      playerGroundAuraKind: snapshot.player.groundAuraKind ?? null, playerBaguaLitMask: snapshot.player.baguaLitMask ?? 0,
      playerTransformBuffRemainingSec: snapshot.player.activeTransformBuffRemainingSec ?? 0, playerFacingYawRad: this.actorLayer.getHeroVisualYawRad(),
    })
    this.actorLayer.setHeroVisualVanished(this.vfxLayer.isHeroVisualVanished())
    const impulse = this.vfxLayer.consumePresentationImpulses()
    if (impulse.hitstopMs > 0) this.hitstopRemainingSec = Math.max(this.hitstopRemainingSec, impulse.hitstopMs * 0.001)
    if (impulse.cameraShakePx > 0) this.shakeAmplitudePx = Math.max(this.shakeAmplitudePx, impulse.cameraShakePx)
    this.collisionDebug.update(snapshot, this.zoneHandle?.getGroundHeight)

    pollAutoWalkPortalTrigger(this.activeZoneDef, snapshot.player.x, snapshot.player.y, this.suppressedPortals, this.options.onClickPortal)
    this.options.audioBridge.consumeEvents(snapshot.audioEvents)
    this.ambientAudio.update(snapshot, deltaMs, snapshot.snapshotTimestampMs)

    if (this.postPipeline) {
      this.focusPos.set(pWorld.wx, this.smoothHeroY + WS3D_CAMERA_FOCUS_Y, pWorld.wz)
      this.postPipeline.setFocusWorldPos(this.focusPos, this.camera)
      this.postPipeline.applyDayNight(dayNightState)
      this.postPipeline.render()
    }
    this.options.onSnapshot?.(snapshot)
  }

  public computeWorldViewRect(): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
    return computeTelephotoWorldView(this.lastSnapshot.player.x, this.lastSnapshot.player.y, this.viewW, this.viewH, this.getCoordMapper())
  }

  public dispatchCommand(cmd: CombatCommand): void {
    void this.options.audioBridge.unlock().then(async (unlocked) => {
      if (!unlocked) return
      const loaded = await this.options.audioBridge.loadManifest()
      if (loaded) this.ambientAudio.onAudioUnlocked(this.activeZoneDef.id, this.lastSnapshot.snapshotTimestampMs)
    })
    this.options.coordinator.dispatchCommand(cmd)
  }

  public setPaused(paused: boolean): void { this.paused = paused; if (paused) this.inputController.clearMovementKeys() }
  public setWorldInputEnabled(enabled: boolean): void { this.worldInputEnabled = enabled; if (!enabled) this.inputController.clearMovementKeys() }
  public setCollisionDebugVisible(visible: boolean): void { this.collisionDebug.setVisible(visible) }
  public isCollisionDebugVisible(): boolean { return this.collisionDebug.isVisible() }
  public setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void { this.vfxLayer.setGuidingWindTarget(point) }
  public setActiveDialogNpcId(npcId: string | null): void { this.actorLayer.setActiveDialogNpcId(npcId) }
  public getLoadedCelPackIds(): readonly string[] { return this.actorLayer.getLoadedCelPackIds() }
  public getVfxStats(): Ws3dVfxStatsSnapshot { return this.vfxLayer.getVfxStats() }
  public getNpcDiagnosticStates(): ReturnType<Ws3dActorLayer['getNpcNodesDiagnostic']> { return this.actorLayer.getNpcNodesDiagnostic() }
  public setEnvironmentMode(mode: Ws3dEnvironmentMode): void { this.envMode = { timeOfDay: mode.timeOfDay, weather: mode.weather } }
  public setCameraOrbitOverride(yawDeg: number | null, elevDeg = 20.6, distM = 32.6): void {
    this.cameraOrbitOverride = yawDeg === null ? null : { yawDeg, elevDeg, distM }
    updateTelephotoCamera(this.camera, this.lastSnapshot.player.x, this.lastSnapshot.player.y, this.cameraOrbitOverride, this.smoothHeroY, this.getCoordMapper())
  }

  public getEnvironmentState(): Ws3dEnvironmentStateSnapshot {
    const dn = this.dayNight.getState()
    return {
      timeOfDay: this.envMode.timeOfDay,
      weather: resolveEffectiveWeather(this.envMode.weather, this.zoneHandle?.weatherDefault ?? 'clear'),
      phase: dn.phase,
      nightFactor: dn.nightFactor,
      wildlifeCount: this.zoneHandle?.getWildlifeCount() ?? 0,
    }
  }

  public getWorldSceneDiagnosticProxy(): Record<string, unknown> {
    const getLastSnapshot = (): WorldCombatStateSnapshot => this.lastSnapshot
    const getZoneDef = (): WorldZoneDef => this.activeZoneDef
    const getZoneHandle = (): Ws3dZoneHandle | null => this.zoneHandle
    const getWorldView = (): ReturnType<Ws3dWorldHost['computeWorldViewRect']> => this.computeWorldViewRect()
    return {
      initData: { coordinator: this.options.coordinator },
      get lastSnapshot() { return getLastSnapshot() },
      get activeRenderedZoneId() { return getZoneDef().id },
      get activeZoneDef() { return getZoneDef() },
      cameras: { main: { get worldView() { return getWorldView() } } },
      playerRenderer: this.actorLayer.getPlayerRendererDiagnostic(),
      enemyRenderer: { nodes: this.actorLayer.getEnemyNodesDiagnostic() },
      npcRenderer: { nodes: this.actorLayer.getNpcNodesDiagnostic() },
      zoneBuilder: {
        isPlayerOccluded: () => getZoneHandle()?.isPlayerOccluded() ?? false,
        getMinOccludingAlpha: () => getZoneHandle()?.getMinOccludingAlpha() ?? 1,
        get placedDepthCount() { return getZoneHandle()?.placedDepthCount ?? 0 },
        get hasWaterSurface() { return getZoneHandle()?.hasWaterSurface ?? false },
        get glowLightCount() { return getZoneHandle()?.glowLightCount ?? 0 },
        get isWutongProtoActive() { return Boolean(getZoneHandle()?.heightfield) },
        get isProtoZoneActive() { return Boolean(getZoneHandle()?.heightfield) },
      },
      projectCoreToCanvasFraction: (coreX: number, coreY: number) => this.projectCoreToCanvasFraction(coreX, coreY),
      textures: { getTextureKeys: () => [...this.assetCache.getLoadedKeys()] },
      setEnvironmentMode: (mode: Ws3dEnvironmentMode) => this.setEnvironmentMode(mode),
      setActiveDialogNpcId: (npcId: string | null) => this.setActiveDialogNpcId(npcId),
      getLoadedCelPackIds: () => this.getLoadedCelPackIds(),
      getVfxStats: () => this.getVfxStats(),
      setCameraOrbitOverride: (yawDeg: number | null, elevDeg?: number, distM?: number) => this.setCameraOrbitOverride(yawDeg, elevDeg, distM),
      getEnvironmentState: () => this.getEnvironmentState(),
      scene: { setVisible: (visible: boolean): void => { this.canvas.style.display = visible ? 'block' : 'none' } },
    }
  }

  public projectCoreToCanvasFraction(coreX: number, coreY: number): { readonly nx: number; readonly ny: number } {
    const p = this.getCoordMapper().coreToWorldXZ(coreX, coreY)
    const gy = this.zoneHandle?.getGroundHeight(p.wx, p.wz) ?? 0
    this.camera.updateMatrixWorld()
    this.focusPos.set(p.wx, gy, p.wz).project(this.camera)
    return { nx: (this.focusPos.x + 1) * 0.5, ny: (1 - this.focusPos.y) * 0.5 }
  }

  public attachCanvasToContainer(): void {
    if (!this.destroyed && this.canvas.parentElement !== this.options.container) this.options.container.appendChild(this.canvas)
  }
  public detachCanvasFromContainer(): void {
    if (this.canvas.parentElement === this.options.container) this.options.container.removeChild(this.canvas)
  }

  public destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.rafId)
    this.resizeObserver?.disconnect()
    this.inputController.dispose()
    this.zoneHandle?.dispose()
    this.actorLayer.dispose()
    this.vfxLayer.dispose()
    this.collisionDebug.dispose()
    this.assetCache.disposeAll()
    this.postPipeline?.dispose()
    this.renderer?.dispose()
    this.ambientAudio.reset()
    this.options.audioBridge.dispose()
    this.canvas.remove()
  }
}
