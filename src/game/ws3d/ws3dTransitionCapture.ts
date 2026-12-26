// 2-Pass WebGL World-Behind-Hero Circular Ink-Wash Sweep renderer for "Trang Chu Hoa Diep":
// Pass 1 renders the frozen 3D world (without hero) through the GPU circular ink-wash sweep (closing all the way to 0 behind hero).
// Pass 2 renders ONLY the live 3D hero + native 3D Ws3dTravelRespawnVfx on top (clearDepth, autoClear=false, zero 2D hero pre-draw).

import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import type { WorldCombatStateSnapshot } from '@/core/contracts/worldRuntime'
import type { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import type { WorldZoneDef } from '@/core/world/WorldMapContract'
import type { Ws3dActorLayer } from './ws3dActorLayer'
import { resolveEffectiveWeather } from './ws3dAtmosphere'
import type { Ws3dDayNightController, Ws3dDayNightState } from './ws3dDayNight'
import { syncHostScheduleAndEncounters, type Ws3dEncounterSpotsLayer } from './ws3dEncounterSpotsLayer'
import { updateTelephotoCamera, type CameraOrbitOverride } from './ws3dHostInput'
import { renderHostSceneFrame } from './ws3dHostPrewarm'
import {
  resolveActiveSeason, resolveSeasonWeatherDefault, WS3D_QUALITY_SPECS,
  type Ws3dQualityProfile, type Ws3dSeasonMode,
} from './ws3dLivingWorldTypes'
import { setWs3dSubtreeActive } from './ws3dMaterialPolicy'
import type { Ws3dHeroDissolveController } from './ws3dPlayerDissolve'
import type { Ws3dPostPipeline, Ws3dTransitionSweepUniforms } from './ws3dPostPipeline'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dEnvironmentMode } from './ws3dSchema'
import type { Ws3dVfxLayer } from './ws3dVfxLayer'
import type { Ws3dZoneHandle } from './ws3dZoneBuilder'

const TMP_SOLO_FOOT = new THREE.Vector3()
const TMP_CLEAR_COL = new THREE.Color()
const TMP_SOLO_BOUNDS = { bottomY: 0, topY: 1.5, widthM: 0.82 }

const LOW_SWEEP_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

const LOW_SWEEP_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform vec2 uTransCenter;
uniform float uTransIrisPx;
uniform float uTransBlackFade;
uniform float uTransTime;
uniform float uExposure;
varying vec2 vUv;
void main() {
  vec4 samp = texture2D(tDiffuse, vUv);
  vec3 col = clamp(pow(max(samp.rgb * uExposure, vec3(0.0)), vec3(1.0 / 2.2)), 0.0, 1.0);
  vec2 dPx = (vUv - uTransCenter) * uResolution;
  float distPx = length(dPx);
  float ang = atan(dPx.y, dPx.x);
  float scalePx = max(1.0, uResolution.x / 960.0);
  float ripple = (
    sin(ang * 7.0 + uTransTime * 2.8) * 13.5 +
    sin(ang * 13.0 - uTransTime * 2.1 + 1.1) * 7.5 +
    sin(ang * 21.0 + uTransTime * 3.9) * 3.5
  ) * scalePx * smoothstep(0.0, 28.0 * scalePx, uTransIrisPx);
  float feather = 22.0 * scalePx;
  float effR = uTransIrisPx + ripple;
  float monoT = uTransIrisPx <= 0.5 ? 1.0 : smoothstep(effR - feather, effR + feather, distPx);
  float inkRim = uTransIrisPx > 2.0 * scalePx ? (1.0 - abs(monoT - 0.5) * 2.0) * 0.24 : 0.0;
  float gray = dot(col, vec3(0.2126, 0.7152, 0.0722)) * (1.0 - inkRim) * (1.0 - clamp(uTransBlackFade, 0.0, 1.0));
  gl_FragColor = vec4(mix(col, vec3(gray), monoT), 1.0);
}`

class LowQualitySweepPass {
  private rt: THREE.WebGLRenderTarget
  private readonly mat: THREE.ShaderMaterial
  private readonly quad: FullScreenQuad
  private lastW: number
  private lastH: number

  constructor(rtW: number, rtH: number) {
    this.lastW = Math.max(1, rtW); this.lastH = Math.max(1, rtH)
    this.rt = new THREE.WebGLRenderTarget(this.lastW, this.lastH, { type: THREE.HalfFloatType, depthBuffer: true })
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        uResolution: { value: new THREE.Vector2(this.lastW, this.lastH) },
        uTransCenter: { value: new THREE.Vector2(0.5, 0.46) },
        uTransIrisPx: { value: 99999.0 },
        uTransBlackFade: { value: 0.0 },
        uTransTime: { value: 0.0 },
        uExposure: { value: 1.12 },
      },
      vertexShader: LOW_SWEEP_VERT,
      fragmentShader: LOW_SWEEP_FRAG,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
    this.quad = new FullScreenQuad(this.mat)
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    sweep: Ws3dTransitionSweepUniforms,
    exposure: number,
  ): void {
    const dpr = renderer.getPixelRatio()
    const size = renderer.getSize(new THREE.Vector2())
    const rtW = Math.max(1, Math.floor(size.x * dpr))
    const rtH = Math.max(1, Math.floor(size.y * dpr))
    if (rtW !== this.lastW || rtH !== this.lastH) {
      this.lastW = rtW; this.lastH = rtH
      this.rt.setSize(rtW, rtH)
      ;(this.mat.uniforms.uResolution!.value as THREE.Vector2).set(rtW, rtH)
    }
    renderer.setRenderTarget(this.rt)
    renderer.clear(true, true, true)
    renderer.render(scene, camera)
    const cx = Math.max(0.05, Math.min(0.95, sweep.centerNx))
    const cyUv = 1.0 - Math.max(0.05, Math.min(0.95, sweep.centerNy))
    const scalePx = Math.max(1, rtW / 960)
    const maxR = Math.hypot(Math.max(cx * rtW, rtW - cx * rtW), Math.max(cyUv * rtH, rtH - cyUv * rtH)) + 54 * scalePx
    this.mat.uniforms.tDiffuse!.value = this.rt.texture
    ;(this.mat.uniforms.uTransCenter!.value as THREE.Vector2).set(cx, cyUv)
    this.mat.uniforms.uTransIrisPx!.value = Math.max(0, Math.min(1, sweep.irisNorm01)) * maxR
    this.mat.uniforms.uTransBlackFade!.value = Math.max(0, Math.min(1, sweep.blackFade01))
    this.mat.uniforms.uTransTime!.value = sweep.timeSec
    this.mat.uniforms.uExposure!.value = exposure
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }

  public dispose(): void {
    this.rt.dispose(); this.mat.dispose(); this.quad.dispose()
  }
}

export interface HostSnapshotCaptureContext {
  readonly canvas: HTMLCanvasElement
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly sunLight: THREE.DirectionalLight
  readonly zoneHandle: Ws3dZoneHandle | null
  readonly activeZoneDef: WorldZoneDef
  readonly coordinator: SessionCoordinator
  readonly actorLayer: Ws3dActorLayer
  readonly vfxLayer: Ws3dVfxLayer
  readonly heroDissolve: Ws3dHeroDissolveController
  readonly encounterSpots: Ws3dEncounterSpotsLayer
  readonly overworldFishingRigRoot: THREE.Object3D
  readonly collisionDebugRoot: THREE.Object3D
  readonly dayNight: Ws3dDayNightController
  readonly postPipeline: Ws3dPostPipeline | null
  readonly qualityProfile: Ws3dQualityProfile
  readonly reflectionWarmReady: boolean
  readonly seasonMode: Ws3dSeasonMode
  readonly envMode: Ws3dEnvironmentMode
  readonly effectiveOrbit: CameraOrbitOverride | null
  readonly mapper: Ws3dCoordMapper
  readonly focusPos: THREE.Vector3
  readonly heroWorldPos: THREE.Vector3
  readonly getGroundHeightWorld: (wx: number, wz: number) => number
  readonly syncHeroTransitionVisibility: () => void
  readonly onSnapshotSynced: (snap: WorldCombatStateSnapshot, groundY: number) => void
}

export interface SoloHeroStageState {
  active: boolean
  sweep: Ws3dTransitionSweepUniforms | null
  lowPass: LowQualitySweepPass | null
}

export function createSoloHeroStageState(): SoloHeroStageState {
  return { active: false, sweep: null, lowPass: null }
}

export function disposeHostTransitionStage(state: SoloHeroStageState): void {
  state.active = false
  state.sweep = null
  state.lowPass?.dispose()
  state.lowPass = null
}

export function projectHostHeroChestNormalized(ctx: HostSnapshotCaptureContext): { readonly nx: number; readonly ny: number } {
  const snap = ctx.coordinator.getSnapshot()
  const pWorld = ctx.mapper.coreToWorldXZ(snap.player.x, snap.player.y)
  const groundY = ctx.getGroundHeightWorld(pWorld.wx, pWorld.wz)
  updateTelephotoCamera(ctx.camera, snap.player.x, snap.player.y, ctx.effectiveOrbit, groundY, ctx.mapper, ctx.zoneHandle?.cameraBoundsM)
  ctx.camera.updateMatrixWorld()
  ctx.focusPos.set(pWorld.wx, groundY + 0.85, pWorld.wz).project(ctx.camera)
  const rawNx = (ctx.focusPos.x + 1) * 0.5
  const rawNy = (1 - ctx.focusPos.y) * 0.5
  return {
    nx: Number.isFinite(rawNx) ? Math.max(0.08, Math.min(0.92, rawNx)) : 0.5,
    ny: Number.isFinite(rawNy) ? Math.max(0.12, Math.min(0.88, rawNy)) : 0.54,
  }
}

function syncTransitionActorsAndVfx(ctx: HostSnapshotCaptureContext, dtSec: number): {
  readonly snap: WorldCombatStateSnapshot
  readonly pWorld: { readonly wx: number; readonly wz: number }
  readonly groundY: number
  readonly dn: Ws3dDayNightState
  readonly activeWeather: ReturnType<typeof resolveEffectiveWeather>
  readonly activeVfxCount: number
} {
  const snap = ctx.coordinator.getSnapshot()
  const pWorld = ctx.mapper.coreToWorldXZ(snap.player.x, snap.player.y)
  const groundY = ctx.getGroundHeightWorld(pWorld.wx, pWorld.wz)
  ctx.onSnapshotSynced(snap, groundY)
  ctx.heroWorldPos.set(pWorld.wx, groundY, pWorld.wz)
  updateTelephotoCamera(ctx.camera, snap.player.x, snap.player.y, ctx.effectiveOrbit, groundY, ctx.mapper, ctx.zoneHandle?.cameraBoundsM)
  ctx.heroDissolve.step(dtSec)
  const activeSeason = resolveActiveSeason(ctx.seasonMode, snap.simElapsedSeconds, snap.worldDayCount)
  const activeWeather = resolveEffectiveWeather(ctx.envMode.weather, resolveSeasonWeatherDefault(activeSeason, ctx.zoneHandle?.weatherDefault ?? 'clear'))
  const dn = ctx.dayNight.update(snap.simElapsedSeconds, 0, ctx.envMode.timeOfDay, ctx.zoneHandle?.biomeTint, activeWeather, activeSeason, snap.worldTimeOfDay01)
  const sched = syncHostScheduleAndEncounters({
    coordinator: ctx.coordinator, encounterSpots: ctx.encounterSpots, zoneId: ctx.activeZoneDef.id,
    zoneSafeSpawn: ctx.activeZoneDef.safeSpawn, snapshot: snap, timeOfDayMode: 'auto', activeWeather, actorLayer: ctx.actorLayer,
  })
  const camYawRad = ctx.effectiveOrbit ? THREE.MathUtils.degToRad(ctx.effectiveOrbit.yawDeg) : 0
  ctx.actorLayer.update(snap.player, snap.enemies, snap.simElapsedSeconds, camYawRad, ctx.zoneHandle?.isPlayerOccluded?.() ?? false, 0, dn, activeWeather, ctx.sunLight.color, sched, groundY)
  const heroFoot = ctx.actorLayer.getHeroVisualWorldPosition(TMP_SOLO_FOOT)
  const bounds = ctx.actorLayer.getHeroSilhouetteBounds(TMP_SOLO_BOUNDS)
  const vfxCtrl = ctx.vfxLayer.getTravelRespawnVfxController()
  vfxCtrl.update(dtSec, heroFoot.x, heroFoot.y + Math.max(0, bounds.bottomY), heroFoot.z, camYawRad, bounds)
  const vfxCount = vfxCtrl.getActiveCount()
  const travelRoot = ctx.vfxLayer.getTravelRespawnRoot()
  setWs3dSubtreeActive(travelRoot, vfxCount > 0)
  if (vfxCount > 0) travelRoot.updateMatrixWorld(true)
  ctx.syncHeroTransitionVisibility()
  return { snap, pWorld, groundY, dn, activeWeather, activeVfxCount: vfxCount }
}

function renderSingleSweepPass(
  state: SoloHeroStageState,
  ctx: HostSnapshotCaptureContext,
  sweep: Ws3dTransitionSweepUniforms,
  frame: ReturnType<typeof syncTransitionActorsAndVfx>,
): void {
  const renderer = ctx.renderer!
  if (sweep.irisNorm01 <= 0.0001 && sweep.blackFade01 >= 0.999 && ctx.heroDissolve.isHidden() && frame.activeVfxCount === 0) {
    renderer.getClearColor(TMP_CLEAR_COL)
    const prevAlpha = renderer.getClearAlpha()
    renderer.setRenderTarget(null)
    renderer.setClearColor(0x000000, 1)
    renderer.clear(true, true, true)
    renderer.setClearColor(TMP_CLEAR_COL, prevAlpha)
    return
  }
  const usePost = Boolean(ctx.postPipeline && WS3D_QUALITY_SPECS[ctx.qualityProfile].postProcessEnabled)
  if (usePost && ctx.postPipeline) {
    ctx.postPipeline.setTransitionSweep(sweep)
    try {
      renderHostSceneFrame({
        renderer, scene: ctx.scene, camera: ctx.camera, zoneHandle: ctx.zoneHandle, postPipeline: ctx.postPipeline,
        qualityProfile: ctx.qualityProfile, reflectionWarmReady: ctx.reflectionWarmReady, focusPos: ctx.focusPos,
        pWorld: frame.pWorld, smoothHeroY: frame.groundY, dayNightState: frame.dn,
        elapsedSec: frame.snap.simElapsedSeconds, activeWeather: frame.activeWeather,
      })
    } finally {
      ctx.postPipeline.setTransitionSweep(null)
    }
    return
  }
  const dpr = renderer.getPixelRatio()
  const low = state.lowPass ?? new LowQualitySweepPass(Math.floor(ctx.canvas.width * dpr), Math.floor(ctx.canvas.height * dpr))
  state.lowPass = low
  low.render(renderer, ctx.scene, ctx.camera, sweep, 1.12 - frame.dn.nightFactor * 0.28)
}


export interface LiveHostSweepRenderInput {
  readonly state: SoloHeroStageState
  readonly canvas: HTMLCanvasElement
  readonly renderer: THREE.WebGLRenderer | null
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly zoneHandle: Ws3dZoneHandle | null
  readonly postPipeline: Ws3dPostPipeline | null
  readonly qualityProfile: Ws3dQualityProfile
  readonly reflectionWarmReady: boolean
  readonly focusPos: THREE.Vector3
  readonly pWorld: { readonly wx: number; readonly wz: number }
  readonly smoothHeroY: number
  readonly dayNightState: Ws3dDayNightState
  readonly elapsedSec: number
  readonly activeWeather: ReturnType<typeof resolveEffectiveWeather>
  readonly heroHidden: boolean
  readonly activeTravelVfxCount: number
}

export function renderHostLiveOrSweepFrame(input: LiveHostSweepRenderInput): void {
  const { renderer, zoneHandle, state } = input
  if (!renderer || !zoneHandle) return
  const sweep = state.active ? state.sweep : null
  if (!sweep) { renderHostSceneFrame(input); return }
  if (sweep.irisNorm01 <= 0.0001 && sweep.blackFade01 >= 0.999 && input.heroHidden && input.activeTravelVfxCount === 0) {
    renderer.getClearColor(TMP_CLEAR_COL); const prevAlpha = renderer.getClearAlpha()
    renderer.setRenderTarget(null); renderer.setClearColor(0x000000, 1); renderer.clear(true, true, true)
    renderer.setClearColor(TMP_CLEAR_COL, prevAlpha); return
  }
  if (input.postPipeline && WS3D_QUALITY_SPECS[input.qualityProfile].postProcessEnabled) {
    input.postPipeline.setTransitionSweep(sweep)
    try { renderHostSceneFrame(input) } finally { input.postPipeline.setTransitionSweep(null) }
    return
  }
  const dpr = renderer.getPixelRatio()
  state.lowPass = state.lowPass ?? new LowQualitySweepPass(Math.floor(input.canvas.width * dpr), Math.floor(input.canvas.height * dpr))
  state.lowPass.render(renderer, input.scene, input.camera, sweep, 1.12 - input.dayNightState.nightFactor * 0.28)
}

function stepHostTransitionSweepFrame(
  state: SoloHeroStageState,
  ctx: HostSnapshotCaptureContext,
  deltaMs: number,
): void {
  if (!state.active || !state.sweep || !ctx.renderer || !ctx.zoneHandle) return
  const dtSec = Math.min(0.05, Math.max(0, deltaMs * 0.001))
  const frame = syncTransitionActorsAndVfx(ctx, dtSec)
  renderSingleSweepPass(state, ctx, state.sweep, frame)
}

export function setHostTransitionSweep(
  state: SoloHeroStageState,
  ctx: HostSnapshotCaptureContext,
  sweep: Ws3dTransitionSweepUniforms | null,
): void {
  if (!sweep) {
    const wasActive = state.active
    state.active = false
    state.sweep = null
    ctx.postPipeline?.setTransitionSweep(null)
    if (wasActive && ctx.renderer && ctx.zoneHandle) {
      const f = syncTransitionActorsAndVfx(ctx, 0)
      renderHostSceneFrame({
        renderer: ctx.renderer, scene: ctx.scene, camera: ctx.camera, zoneHandle: ctx.zoneHandle,
        postPipeline: ctx.postPipeline, qualityProfile: ctx.qualityProfile, reflectionWarmReady: ctx.reflectionWarmReady,
        focusPos: ctx.focusPos, pWorld: f.pWorld, smoothHeroY: f.groundY, dayNightState: f.dn,
        elapsedSec: f.snap.simElapsedSeconds, activeWeather: f.activeWeather,
      })
    }
    return
  }
  const justActivated = !state.active
  state.active = true
  state.sweep = sweep
  if (justActivated) stepHostTransitionSweepFrame(state, ctx, 0)
}
