// Zero-GC 15-Heart-Method body-enveloping Flow-Phase qi aura controller around the Hero.
// Lazily loads bespoke 256x256 lossless WebP R/G/B/A flow-phase maps (zero boot preloads!),
// disables flat ground-circle projection completely, and envelops the hero body in an upright
// meridian qi shroud, rising 3D cylindrical curtain, ward/bell dome, helical ribbons, and motes
// anchored directly to the hero 3D foot elevation (even while jumping or gliding midair).

import * as THREE from 'three'
import type { HeartMethodAuraVisualState } from '@/core/contracts/worldRuntime'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import {
  createHeartBodyShroudGeometry,
  createHeartFlowSealShaderMaterial,
} from './ws3dHeartMethodAuraFlowShaders'
import {
  createHeartAuraRibbonGeometry,
  createHeartRibbonShaderMaterial,
  createHeartSurgeShaderMaterial,
} from './ws3dHeartMethodAuraShaders'
import {
  createHeartAuraDomeGeometry,
  createHeartAuraDomeShaderMaterial,
  createHeartAuraWallGeometry,
  createHeartAuraWallShaderMaterial,
} from './ws3dHeartMethodAuraWallShaders'
import { resolveHeartMethodAuraSpec, type HeartMethodAuraSpec } from './ws3dHeartMethodAuraSpecs'

const NOOP_RAYCAST = (): void => undefined
const DEG2RAD = Math.PI / 180
const TWO_PI = Math.PI * 2
const MAX_MOTE_COUNT = 10
const PULSE_DURATION_SEC = 0.45

const TIER_SHROUD_WIDTH_M = [0, 0.86, 1.00, 1.16, 1.32, 1.48] as const
const TIER_SHROUD_HEIGHT_M = [0, 1.08, 1.30, 1.52, 1.72, 1.92] as const
const TIER_SHROUD_CENTER_Y_M = [0, 0.62, 0.72, 0.80, 0.88, 0.94] as const
const TIER_SHROUD_OPACITY_GAIN = [0, 0.60, 0.72, 0.80, 0.88, 0.95] as const
const TIER_WALL_HEIGHT_M = [0, 0.86, 1.12, 1.34, 1.54, 1.76] as const
const TIER_WALL_RADIUS_M = [0, 0.44, 0.50, 0.56, 0.62, 0.68] as const
const TIER_WALL_OPACITY = [0, 0.20, 0.28, 0.36, 0.44, 0.52] as const

export interface Ws3dHeartMethodAuraSyncInput {
  readonly dtSec: number
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly camYawRad: number
  readonly aura: HeartMethodAuraVisualState | null | undefined
  readonly inCombat: boolean
  readonly isResting: boolean
  readonly alive: boolean
  readonly vanished: boolean
  readonly pixelSnap?: boolean
  readonly fusionActive?: boolean
  readonly fusionYawRad?: number
  readonly groundHeightFn?: (wx: number, wz: number) => number
}

export interface HeartMethodAuraStatsSnapshot {
  readonly activeScrollId: string | null
  readonly tier: number
  readonly archetype: number
  readonly opacity: number
  readonly wallVisible: boolean
  readonly domeVisible: boolean
  readonly pixelSnap: boolean
  readonly fusionActive: boolean
  readonly visibleRibbonCount: number
  readonly visibleMoteCount: number
  readonly surgeVisible: boolean
}

interface MoteSlot {
  readonly mesh: THREE.Mesh
  readonly addMat: THREE.MeshBasicMaterial
  readonly normMat: THREE.MeshBasicMaterial
  readonly index: number
}

function isRealTexture(tex: THREE.Texture): boolean {
  return !(tex instanceof THREE.DataTexture)
}

export class Ws3dHeartMethodAuraController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly shroudGeo: THREE.PlaneGeometry
  private readonly surgeGeo: THREE.PlaneGeometry
  private readonly outerMat: THREE.ShaderMaterial
  private readonly surgeMat: THREE.ShaderMaterial
  private readonly outerMesh: THREE.Mesh
  private readonly surgeMesh: THREE.Mesh
  private readonly wallGeo: THREE.BufferGeometry
  private readonly wallMat: THREE.ShaderMaterial
  private readonly wallMesh: THREE.Mesh
  private readonly domeGeo: THREE.BufferGeometry
  private readonly domeMat: THREE.ShaderMaterial
  private readonly domeMesh: THREE.Mesh
  private readonly pivotA = new THREE.Group()
  private readonly pivotB = new THREE.Group()
  private readonly ribbonGeoA: THREE.BufferGeometry
  private readonly ribbonGeoB: THREE.BufferGeometry
  private readonly ribbonMatA: THREE.ShaderMaterial
  private readonly ribbonMatB: THREE.ShaderMaterial
  private readonly ribbonMeshA: THREE.Mesh
  private readonly ribbonMeshB: THREE.Mesh
  private readonly moteGeo = new THREE.PlaneGeometry(0.18, 0.24)
  private readonly motes: MoteSlot[] = []
  private readonly loadedFlowTexByScroll = new Map<string, THREE.Texture>()
  private readonly pendingFlowTexScrolls = new Set<string>()
  private readonly failedFlowRetryAtByScroll = new Map<string, number>()

  private activeSpec: HeartMethodAuraSpec | null = null
  private lastPulseSeq = 0
  private pulseRemainingSec = 0
  private reactivePulseActive = false
  private elapsedSec = 0
  private fade01 = 0
  private currentOpacity = 0
  private lastPixelSnap = false
  private lastFusionActive = false
  private lastShroudWidthM = 0
  private lastShroudHeightM = 0
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_HeartMethodAura'
    this.root.visible = false
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank

    const fallback = assetBank.getFallbackTexture()
    this.shroudGeo = createHeartBodyShroudGeometry()
    this.surgeGeo = new THREE.PlaneGeometry(1, 1)

    this.outerMat = createHeartFlowSealShaderMaterial(fallback)
    this.outerMesh = this.buildMesh(this.shroudGeo, this.outerMat, 19, 0.84, true)

    this.surgeMat = createHeartSurgeShaderMaterial()
    this.surgeMesh = this.buildMesh(this.surgeGeo, this.surgeMat, 24, 0.86, false)

    this.wallGeo = createHeartAuraWallGeometry()
    this.wallMat = createHeartAuraWallShaderMaterial(fallback)
    this.wallMesh = this.buildMesh(this.wallGeo, this.wallMat, 22, 0.04, false)

    this.domeGeo = createHeartAuraDomeGeometry()
    this.domeMat = createHeartAuraDomeShaderMaterial(fallback)
    this.domeMesh = this.buildMesh(this.domeGeo, this.domeMat, 24, 0.02, false)

    this.ribbonGeoA = createHeartAuraRibbonGeometry({
      radiusM: 0.64, arcSpanRad: Math.PI * 1.44, yStartM: 0.22, yEndM: 1.48, waveAmpM: 0.036, ribbonHeightM: 0.115,
    })
    this.ribbonGeoB = createHeartAuraRibbonGeometry({
      radiusM: 0.72, arcSpanRad: Math.PI * 1.38, yStartM: 0.32, yEndM: 1.60, waveAmpM: -0.036, ribbonHeightM: 0.105,
    })
    this.ribbonMatA = createHeartRibbonShaderMaterial(fallback, 0.34, 1)
    this.ribbonMatB = createHeartRibbonShaderMaterial(fallback, -0.30, -1)

    this.ribbonMeshA = this.buildMesh(this.ribbonGeoA, this.ribbonMatA, 23, 0, true)
    this.pivotA.rotation.set(4 * DEG2RAD, 0, 10 * DEG2RAD)
    this.pivotA.add(this.ribbonMeshA)

    this.ribbonMeshB = this.buildMesh(this.ribbonGeoB, this.ribbonMatB, 23, 0, true)
    this.ribbonMeshB.rotation.y = Math.PI
    this.pivotB.rotation.set(-4 * DEG2RAD, 0, -10 * DEG2RAD)
    this.pivotB.add(this.ribbonMeshB)

    this.root.add(
      this.outerMesh,
      this.surgeMesh,
      this.wallMesh,
      this.domeMesh,
      this.pivotA,
      this.pivotB,
    )

    for (let i = 0; i < MAX_MOTE_COUNT; i += 1) {
      const addMat = new THREE.MeshBasicMaterial({
        map: fallback,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      })
      const normMat = new THREE.MeshBasicMaterial({
        map: fallback,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        forceSinglePass: true,
        blending: THREE.NormalBlending,
        toneMapped: false,
      })
      const mesh = this.buildMesh(this.moteGeo, addMat, 25, 0, false)
      this.root.add(mesh)
      this.motes.push({ mesh, addMat, normMat, index: i })
    }
  }

  private buildMesh(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    renderOrder: number,
    yOffset: number,
    visible: boolean,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.y = yOffset
    mesh.renderOrder = renderOrder
    mesh.frustumCulled = false
    mesh.visible = visible
    mesh.raycast = NOOP_RAYCAST
    return mesh
  }

  private requestFlowTexture(spec: HeartMethodAuraSpec): THREE.Texture | null {
    const texKey = spec.scrollId
    const texPath = spec.auraFlowTexPath
    const loaded = this.loadedFlowTexByScroll.get(texKey)
    if (loaded) return loaded
    const cache = this.assetBank.getAssetCache()
    if (!cache || this.pendingFlowTexScrolls.has(texKey)) return null
    const retryAfter = this.failedFlowRetryAtByScroll.get(texKey) ?? 0
    if (retryAfter > this.elapsedSec) return null
    this.pendingFlowTexScrolls.add(texKey)
    void cache
      .loadTexture(`ws3d_heart_aura_flow:${texKey}`, texPath, {
        srgb: false,
        repeat: false,
        linearFilter: false,
        cacheFallback: false,
        fallbackColorHex: 0x000000,
      })
      .then((tex) => {
        if (this.disposed) return
        if (tex instanceof THREE.DataTexture) {
          this.failedFlowRetryAtByScroll.set(texKey, this.elapsedSec + 2.0)
          return
        }
        tex.colorSpace = THREE.NoColorSpace
        tex.magFilter = THREE.NearestFilter
        tex.minFilter = THREE.NearestFilter
        tex.generateMipmaps = false
        tex.wrapS = THREE.ClampToEdgeWrapping
        tex.wrapT = THREE.ClampToEdgeWrapping
        tex.needsUpdate = true
        this.failedFlowRetryAtByScroll.delete(texKey)
        this.loadedFlowTexByScroll.set(texKey, tex)
      })
      .catch(() => {
        if (!this.disposed) this.failedFlowRetryAtByScroll.set(texKey, this.elapsedSec + 2.0)
      })
      .finally(() => {
        this.pendingFlowTexScrolls.delete(texKey)
      })
    return null
  }

  public update(input: Ws3dHeartMethodAuraSyncInput): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt
    this.lastPixelSnap = Boolean(input.pixelSnap)

    const nextSpec = resolveHeartMethodAuraSpec(input.aura?.scrollId)
    const active = input.alive && !input.vanished && nextSpec !== null
    if (nextSpec) {
      if (this.activeSpec?.scrollId !== nextSpec.scrollId) {
        this.activeSpec = nextSpec
        this.lastPulseSeq = input.aura?.reactivePulseSeq ?? 0
        this.pulseRemainingSec = 0.36
        this.reactivePulseActive = false
      } else if ((input.aura?.reactivePulseSeq ?? 0) > this.lastPulseSeq) {
        this.lastPulseSeq = input.aura?.reactivePulseSeq ?? 0
        this.pulseRemainingSec = PULSE_DURATION_SEC
        this.reactivePulseActive = true
      }
    }

    this.pulseRemainingSec = Math.max(0, this.pulseRemainingSec - dt)
    if (this.pulseRemainingSec <= 0) this.reactivePulseActive = false
    this.fade01 = active ? Math.min(1, this.fade01 + dt * 4.5) : Math.max(0, this.fade01 - dt * 4.5)

    if ((!active && this.fade01 <= 0.005) || !this.activeSpec) {
      this.root.visible = false
      this.wallMesh.visible = false
      this.domeMesh.visible = false
      this.surgeMesh.visible = false
      this.activeSpec = null
      this.currentOpacity = 0
      this.lastPulseSeq = 0
      this.lastFusionActive = false
      this.lastShroudWidthM = 0
      this.lastShroudHeightM = 0
      return
    }

    const spec = this.activeSpec
    const fusionActive = Boolean(input.fusionActive && spec.scrollId === 'giang_ho_bac_minh_than_cong')
    this.lastFusionActive = fusionActive
    const reactive01 = Math.max(0, Math.min(1, input.aura?.reactiveIntensity01 ?? 0))
    const stack01 = Math.max(0, Math.min(1, input.aura?.stackRatio01 ?? 0))
    const pulse01 = this.pulseRemainingSec > 0 ? this.pulseRemainingSec / PULSE_DURATION_SEC : 0
    const contextBoost = input.isResting ? 1.05 : input.inCombat ? 1.04 : 1.0
    const spinBoost = (input.isResting ? 0.80 : input.inCombat ? 1.18 : 1.0) * (1 + 0.25 * Math.max(stack01, reactive01))
    const breath = 0.97 + 0.03 * Math.sin(this.elapsedSec * 2.4)
    const pixelSnap = this.lastPixelSnap ? 1 : 0

    const tierGain = TIER_SHROUD_OPACITY_GAIN[spec.tier] ?? 0.80
    this.currentOpacity = Math.min(0.94, spec.restOpacity * tierGain * contextBoost * (1 + 0.10 * Math.max(stack01, reactive01)) * breath * this.fade01)
    this.root.visible = this.currentOpacity > 0.01
    if (!this.root.visible) return

    this.root.position.set(input.heroWx, input.heroY, input.heroWz)
    this.syncBodyFlowShroud(spec, input, spinBoost, reactive01, pulse01, pixelSnap, fusionActive, breath)
    this.syncWallAndDome(spec, spinBoost, reactive01, pulse01, pixelSnap)
    this.syncRibbons(spec, spinBoost, reactive01, pixelSnap)
    this.syncMotes(spec, input.camYawRad, spinBoost, reactive01, pulse01)
  }

  public invalidateGroundCache(): void {
    // Heart Method auras are strictly body-enveloping (zero terrain ground ring).
  }

  private syncBodyFlowShroud(
    spec: HeartMethodAuraSpec,
    input: Ws3dHeartMethodAuraSyncInput,
    spinBoost: number,
    reactive01: number,
    pulse01: number,
    pixelSnap: number,
    fusionActive: boolean,
    breath: number,
  ): void {
    const flowTex = this.requestFlowTexture(spec)
    const hasFlowTex = flowTex !== null && isRealTexture(flowTex)
    const yawRad = fusionActive && typeof input.fusionYawRad === 'number'
      ? input.fusionYawRad
      : this.elapsedSec * spec.outerSpinRadSec * spinBoost

    const shroudWidthM = (TIER_SHROUD_WIDTH_M[spec.tier] ?? 1.16) * breath
    const shroudHeightM = (TIER_SHROUD_HEIGHT_M[spec.tier] ?? 1.52) * breath
    const bodyCenterYM = TIER_SHROUD_CENTER_Y_M[spec.tier] ?? 0.80
    this.lastShroudWidthM = shroudWidthM
    this.lastShroudHeightM = shroudHeightM

    this.outerMesh.position.set(0, bodyCenterYM, 0)
    this.outerMesh.rotation.set(0, input.camYawRad, 0)
    this.outerMesh.scale.set(shroudWidthM, shroudHeightM, 1)

    this.outerMat.uniforms.uMap!.value = flowTex ?? this.assetBank.getFallbackTexture()
    this.outerMat.uniforms.uHasMap!.value = hasFlowTex ? 1 : 0
    this.outerMat.uniforms.uTime!.value = this.elapsedSec
    this.outerMat.uniforms.uYawRad!.value = yawRad
    this.outerMat.uniforms.uOpacity!.value = this.currentOpacity
    this.outerMat.uniforms.uReactive01!.value = reactive01
    this.outerMat.uniforms.uPulse01!.value = pulse01
    this.outerMat.uniforms.uFlowSpeed!.value = spec.flowSpeed
    this.outerMat.uniforms.uPixelSnap!.value = pixelSnap
    this.outerMat.uniforms.uMonochrome!.value = spec.monochrome ? 1 : 0
    this.outerMat.uniforms.uFusion01!.value = fusionActive ? 1 : 0
    this.outerMat.uniforms.uArchetype!.value = spec.shroudArchetype
    this.outerMat.uniforms.uTier!.value = spec.tier
    ;(this.outerMat.uniforms.uInkColor!.value as THREE.Color).setHex(spec.inkHex)
    ;(this.outerMat.uniforms.uPrimaryColor!.value as THREE.Color).setHex(spec.primaryHex)
    ;(this.outerMat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
    ;(this.outerMat.uniforms.uReactiveColor!.value as THREE.Color).setHex(spec.reactiveHex)

    const showSurge = pulse01 > 0.008 || reactive01 > 0.10
    this.surgeMesh.visible = showSurge
    if (showSurge) {
      const expand = 1.04 + (1 - pulse01) * 0.16 * (pulse01 > 0 ? 1 : 0)
      this.surgeMesh.position.set(0, bodyCenterYM, 0)
      this.surgeMesh.rotation.set(0, input.camYawRad, 0)
      this.surgeMesh.scale.set(shroudWidthM * expand, shroudHeightM * expand, 1)
      this.surgeMat.uniforms.uTime!.value = this.elapsedSec
      this.surgeMat.uniforms.uPulse01!.value = pulse01
      this.surgeMat.uniforms.uReactive01!.value = reactive01
      this.surgeMat.uniforms.uSteppedArc!.value = spec.steppedArc ? 1 : 0
      this.surgeMat.uniforms.uHdrPeak!.value = spec.hdrBurstPeak
      this.surgeMat.uniforms.uPixelSnap!.value = pixelSnap
      ;(this.surgeMat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
      ;(this.surgeMat.uniforms.uReactiveColor!.value as THREE.Color).setHex(spec.reactiveHex)
    }
  }

  private syncWallAndDome(
    spec: HeartMethodAuraSpec,
    spinBoost: number,
    reactive01: number,
    pulse01: number,
    pixelSnap: number,
  ): void {
    const wallTex = spec.wallTex ? this.assetBank.getTexture(spec.wallTex).texture : null
    const hasWallTex = wallTex !== null && isRealTexture(wallTex)
    const wallOpacity = Math.min(0.58, (TIER_WALL_OPACITY[spec.tier] ?? 0.36) * this.fade01)
    const effectiveWallHeightM = TIER_WALL_HEIGHT_M[spec.tier] ?? 1.34
    const effectiveWallRadiusM = TIER_WALL_RADIUS_M[spec.tier] ?? 0.56

    this.wallMesh.visible = wallOpacity > 0.01 && effectiveWallHeightM > 0.05
    if (this.wallMesh.visible) {
      const breathRadius = 1 + 0.025 * Math.sin(this.elapsedSec * 2.1)
      this.wallMesh.scale.set(
        effectiveWallRadiusM * breathRadius,
        effectiveWallHeightM * (1 + 0.06 * pulse01),
        effectiveWallRadiusM * breathRadius,
      )
      this.wallMesh.rotation.y = this.elapsedSec * (spec.wallStyle === 2 ? 0.52 : 0.24) * spinBoost
      this.wallMat.uniforms.uMap!.value = wallTex ?? this.assetBank.getFallbackTexture()
      this.wallMat.uniforms.uHasMap!.value = hasWallTex ? 1 : 0
      this.wallMat.uniforms.uTime!.value = this.elapsedSec
      this.wallMat.uniforms.uOpacity!.value = wallOpacity
      this.wallMat.uniforms.uWallStyle!.value = spec.wallStyle
      this.wallMat.uniforms.uRiseSpeed!.value = spec.wallRiseSpeed
      this.wallMat.uniforms.uTopFlare!.value = spec.wallRadiusTopM / Math.max(0.2, spec.wallRadiusBottomM)
      this.wallMat.uniforms.uReactive01!.value = reactive01
      this.wallMat.uniforms.uPulse01!.value = pulse01
      this.wallMat.uniforms.uPixelSnap!.value = pixelSnap
      ;(this.wallMat.uniforms.uPrimaryColor!.value as THREE.Color).setHex(spec.primaryHex)
      ;(this.wallMat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
      ;(this.wallMat.uniforms.uReactiveColor!.value as THREE.Color).setHex(spec.reactiveHex)
    }

    const showDome =
      spec.shieldDomeMode === 'always_subtle'
      || (spec.shieldDomeMode === 'reactive' && (reactive01 > 0.08 || (this.reactivePulseActive && pulse01 > 0.05)))
    this.domeMesh.visible = showDome && this.fade01 > 0.02
    if (this.domeMesh.visible) {
      const restDome = spec.shieldDomeMode === 'always_subtle' ? 0.22 : 0.0
      const domeIntensity = Math.min(0.58, (restDome + 0.34 * reactive01 + 0.20 * pulse01) * this.fade01)
      const domeR = Math.min(0.98, effectiveWallRadiusM * 1.24) * (1.0 + 0.05 * pulse01)
      const domeH = Math.max(1.54, effectiveWallHeightM * 1.04)
      this.domeMesh.scale.set(domeR, domeH, domeR)
      this.domeMesh.rotation.y = -this.elapsedSec * 0.26 * spinBoost
      const domeTex = this.assetBank.getTexture('tex_fx_caustics_gold').texture
      this.domeMat.uniforms.uMap!.value = domeTex
      this.domeMat.uniforms.uHasMap!.value = isRealTexture(domeTex) ? 1 : 0
      this.domeMat.uniforms.uTime!.value = this.elapsedSec
      this.domeMat.uniforms.uIntensity01!.value = domeIntensity
      this.domeMat.uniforms.uReactive01!.value = reactive01
      this.domeMat.uniforms.uPulse01!.value = pulse01
      this.domeMat.uniforms.uPixelSnap!.value = pixelSnap
      ;(this.domeMat.uniforms.uPrimaryColor!.value as THREE.Color).setHex(spec.primaryHex)
      ;(this.domeMat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
      ;(this.domeMat.uniforms.uReactiveColor!.value as THREE.Color).setHex(spec.reactiveHex)
    }
  }

  private syncRibbons(
    spec: HeartMethodAuraSpec,
    spinBoost: number,
    reactive01: number,
    pixelSnap: number,
  ): void {
    const showA = spec.ribbonCount >= 1 && (!spec.reactiveRibbonOnly || reactive01 > 0.12)
    const showB = spec.ribbonCount >= 2
    this.ribbonMeshA.visible = showA
    this.ribbonMeshB.visible = showB
    if (!showA && !showB) return

    const ribbonTex = this.assetBank.getTexture('tex_vd_luu_van_ribbon').texture
    const hasTex = isRealTexture(ribbonTex)
    const ribbonOpacity = Math.min(0.72, this.currentOpacity * (0.62 + 0.20 * reactive01))

    if (showA) {
      this.syncRibbonMat(this.ribbonMatA, spec, ribbonTex, hasTex, ribbonOpacity, reactive01, pixelSnap)
      this.ribbonMeshA.rotation.y = this.elapsedSec * 0.82 * spinBoost
      this.ribbonMeshA.position.y = Math.sin(this.elapsedSec * 2.1) * 0.025
    }
    if (showB) {
      this.syncRibbonMat(this.ribbonMatB, spec, ribbonTex, hasTex, ribbonOpacity * 0.88, reactive01, pixelSnap)
      this.ribbonMeshB.rotation.y = Math.PI - this.elapsedSec * 0.72 * spinBoost
      this.ribbonMeshB.position.y = -Math.sin(this.elapsedSec * 2.1) * 0.025
    }
  }

  private syncRibbonMat(
    mat: THREE.ShaderMaterial,
    spec: HeartMethodAuraSpec,
    tex: THREE.Texture,
    hasTex: boolean,
    opacity: number,
    reactive01: number,
    pixelSnap: number,
  ): void {
    mat.uniforms.uMap!.value = tex
    mat.uniforms.uHasMap!.value = hasTex ? 1 : 0
    mat.uniforms.uTime!.value = this.elapsedSec
    mat.uniforms.uOpacity!.value = opacity
    mat.uniforms.uReactive01!.value = reactive01
    mat.uniforms.uPixelSnap!.value = pixelSnap
    ;(mat.uniforms.uInkColor!.value as THREE.Color).setHex(spec.inkHex)
    ;(mat.uniforms.uPrimaryColor!.value as THREE.Color).setHex(spec.primaryHex)
    ;(mat.uniforms.uAccentColor!.value as THREE.Color).setHex(spec.accentHex)
  }

  private syncMotes(
    spec: HeartMethodAuraSpec,
    camYawRad: number,
    spinBoost: number,
    reactive01: number,
    pulse01: number,
  ): void {
    const tex = this.assetBank.getTexture(spec.moteTex).texture
    const moteTex = isRealTexture(tex) ? tex : this.assetBank.getFallbackTexture()
    const count = Math.min(MAX_MOTE_COUNT, spec.moteCount)
    const riseSpan = TIER_WALL_HEIGHT_M[spec.tier] ?? 1.34
    const baseRadius = TIER_WALL_RADIUS_M[spec.tier] ?? 0.56
    const topRadius = baseRadius * (1.06 + spec.tier * 0.025)

    for (let i = 0; i < MAX_MOTE_COUNT; i += 1) {
      const slot = this.motes[i]!
      if (i >= count) {
        slot.mesh.visible = false
        continue
      }
      slot.mesh.visible = true
      const activeMat = spec.moteAdditive ? slot.addMat : slot.normMat
      if (slot.mesh.material !== activeMat) slot.mesh.material = activeMat
      swapWs3dMaterialMap(activeMat, moteTex)
      activeMat.color.setHex(i % 2 === 0 ? spec.accentHex : spec.primaryHex)

      const lifeSpeed = (0.38 + (i % 3) * 0.14) * spinBoost
      const rawPhase = ((this.elapsedSec * lifeSpeed) + i / Math.max(1, count)) % 1
      const lifeEnv = Math.sin(rawPhase * Math.PI)
      const ang = (i / Math.max(1, count)) * TWO_PI + this.elapsedSec * (0.55 + (i % 2) * 0.25) * spinBoost
      const radial = (baseRadius + (topRadius - baseRadius) * rawPhase) * (0.86 + (i % 3) * 0.09)
      const y = 0.14 + rawPhase * riseSpan

      slot.mesh.position.set(Math.sin(ang) * radial, y, Math.cos(ang) * radial)
      slot.mesh.rotation.set(0, camYawRad, 0)
      const baseScale = 0.68 + 0.28 * reactive01 + 0.34 * pulse01 + 0.20 * lifeEnv
      slot.mesh.scale.set(baseScale * (spec.moteAdditive ? 0.76 : 1.02), baseScale * (spec.moteAdditive ? 1.18 : 1.0), 1)
      activeMat.opacity = Math.min(0.86, this.currentOpacity * lifeEnv * (0.74 + 0.22 * reactive01))
    }
  }

  public isActive(): boolean { return this.root.visible && this.fade01 > 0.01 }

  public getActiveCount(): number {
    if (!this.isActive() || !this.activeSpec) return 0
    return (
      1
      + (this.wallMesh.visible ? 1 : 0)
      + (this.domeMesh.visible ? 1 : 0)
      + (this.ribbonMeshA.visible ? 1 : 0)
      + (this.ribbonMeshB.visible ? 1 : 0)
    )
  }

  public getActiveScrollId(): string | null { return this.isActive() ? (this.activeSpec?.scrollId ?? null) : null }
  public getActiveArchetype(): number | null { return this.isActive() ? (this.activeSpec?.shroudArchetype ?? null) : null }
  public getBodyShroudMaterial(): THREE.ShaderMaterial { return this.outerMat }
  public getGroundSealMaterial(): THREE.ShaderMaterial { return this.outerMat }
  public getLastGroundDiameterM(): number { return 0 }
  public getBodyShroudDimensionsM(): { readonly widthM: number; readonly heightM: number } {
    return { widthM: this.lastShroudWidthM, heightM: this.lastShroudHeightM }
  }

  public getStats(): HeartMethodAuraStatsSnapshot {
    return {
      activeScrollId: this.getActiveScrollId(),
      tier: this.activeSpec?.tier ?? 0,
      archetype: this.activeSpec?.shroudArchetype ?? -1,
      opacity: Number(this.currentOpacity.toFixed(3)),
      wallVisible: this.wallMesh.visible,
      domeVisible: this.domeMesh.visible,
      pixelSnap: this.lastPixelSnap,
      fusionActive: this.lastFusionActive,
      visibleRibbonCount: (this.ribbonMeshA.visible ? 1 : 0) + (this.ribbonMeshB.visible ? 1 : 0),
      visibleMoteCount: this.motes.filter((m) => m.mesh.visible).length,
      surgeVisible: this.surgeMesh.visible,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.shroudGeo.dispose()
    this.surgeGeo.dispose()
    this.outerMat.dispose()
    this.surgeMat.dispose()
    this.wallGeo.dispose()
    this.wallMat.dispose()
    this.domeGeo.dispose()
    this.domeMat.dispose()
    this.ribbonGeoA.dispose()
    this.ribbonGeoB.dispose()
    this.ribbonMatA.dispose()
    this.ribbonMatB.dispose()
    this.moteGeo.dispose()
    for (const m of this.motes) { m.addMat.dispose(); m.normMat.dispose() }
    this.motes.length = 0
    this.loadedFlowTexByScroll.clear()
    this.pendingFlowTexScrolls.clear()
    this.failedFlowRetryAtByScroll.clear()
    this.assetBank.getAssetCache()?.disposeByPrefix('ws3d_heart_aura_flow:')
    this.root.parent?.remove(this.root)
  }
}
