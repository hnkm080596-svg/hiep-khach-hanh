// Reusable zero-GC Volumetric Translucent Golden Qi Cloud + True 3D Ground Impact Pool
// for Dai Luc Kim Cang Chuong and La Han Ban Nhuoc Chuong:
//   - Overhead translucent golden Qi cloud condenses inward (ZERO vertical white light beam)
//   - Plunges onto target leaving 7 distinct, camera-readable billowing golden cloud afterimages (7 may tan anh)
//   - True 3D ground impact: 16x16 terrain-conforming 360-deg ground_flat blast + 3D flared Qi-dust crown & rising 3D Mach-ring (ZERO 2D billboard)

import * as THREE from 'three'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined
const PALM_POOL_SIZE = 14
const QI_MIST_FX_ID = 'combat/tl-dai-luc-sky-palm'
const AIR_SHOCKWAVE_FX_ID = 'combat/tl-palm-air-shockwave'
const FLAT_DOWN_PITCH_RAD = -Math.PI * 0.5
const AIR_CAM_TILT_MAX_RAD = 0.24
const GHOST_CLOUD_CAM_TILT_RAD = 0.88
const GHOST_COUNT = 7

// Organic lateral cloud puff offsets [rightM, fwdM, yawDeltaRad] so the 7 afterimages read as 7 distinct floating golden clouds!
const GHOST_CLOUD_OFFSETS: readonly (readonly [number, number, number])[] = [
  [-0.14, 0.08, 0.22],
  [0.18, -0.09, -0.34],
  [-0.21, -0.11, 0.51],
  [0.15, 0.14, -0.63],
  [-0.17, 0.06, 0.78],
  [0.20, -0.12, -0.92],
  [-0.12, -0.08, 1.08],
]

function resolvePalmWorldYawRad(logicalAngleRad: number): number {
  const { dirWx, dirWz } = logicalAngleToWorldDir(logicalAngleRad)
  return Math.atan2(-dirWx, -dirWz)
}

const PALM_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const PALM_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uHasMap; uniform float uCol; uniform float uRow;
uniform float uCols; uniform float uRows; uniform float uOpacity; uniform float uHdr;
uniform vec3 uTint;
varying vec2 vUv;
void main() {
  if (uHasMap < 0.5) discard;
  vec2 cellLocal = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.004, 0.996);
  vec2 cellUv = vec2((uCol + cellLocal.x) / max(1.0, uCols), 1.0 - (uRow + cellLocal.y) / max(1.0, uRows));
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = clamp(tex.a * uOpacity, 0.0, 1.0);
  if (alpha <= 0.01) discard;
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float hdrGain = mix(1.0, uHdr, smoothstep(0.68, 0.98, luma));
  gl_FragColor = vec4(tex.rgb * uTint * hdrGain, alpha);
}
`

const SHOCK_3D_FRAG = /* glsl */ `
uniform float uProgress; uniform float uOpacity; uniform float uMode; uniform float uPhase;
varying vec2 vUv;
void main() {
  if (uMode < 0.5) {
    vec2 pUv = floor(vUv * vec2(112.0, 22.0)) / vec2(112.0, 22.0);
    float ang = pUv.x * 6.2831853;
    float lobe = 0.52 + 0.34 * abs(sin(ang * 7.0 + uPhase)) + 0.14 * cos(ang * 13.0 - uPhase * 1.4);
    float maxH = lobe * (1.0 - 0.26 * uProgress);
    if (pUv.y > maxH) discard;
    float hNorm = clamp(pUv.y / max(0.08, maxH), 0.0, 1.0);
    float stepBand = floor((1.0 - hNorm) * 4.0) / 3.0;
    vec3 goldCore = vec3(0.95, 0.78, 0.34);
    vec3 dustMid = vec3(0.72, 0.54, 0.28);
    vec3 dustRim = vec3(0.36, 0.25, 0.12);
    vec3 col = mix(dustRim, mix(dustMid, goldCore, stepBand), clamp(1.15 - hNorm, 0.0, 1.0));
    float rimBoost = smoothstep(0.24, 0.0, pUv.y) * (1.0 - uProgress * 0.65);
    col = mix(col, vec3(0.96, 0.84, 0.44), rimBoost);
    float alpha = (1.0 - hNorm * hNorm) * uOpacity;
    if (alpha <= 0.04) discard;
    gl_FragColor = vec4(col, alpha);
  } else {
    vec2 centered = (floor(vUv * 64.0) / 64.0) * 2.0 - 1.0;
    float r = length(centered);
    float band1 = 1.0 - smoothstep(0.0, 0.10, abs(r - 0.90));
    float band2 = (1.0 - smoothstep(0.0, 0.07, abs(r - 0.76))) * 0.68;
    float ang = atan(centered.y, centered.x);
    float seg = 0.72 + 0.28 * sin(ang * 10.0 + uPhase);
    float mask = max(band1, band2) * seg;
    float alpha = mask * uOpacity;
    if (alpha <= 0.05) discard;
    vec3 col = mix(vec3(0.78, 0.56, 0.24), vec3(0.96, 0.82, 0.40), band1);
    gl_FragColor = vec4(col, alpha);
  }
}
`

function createShock3dMaterial(mode: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uProgress: { value: 0 }, uOpacity: { value: 0 }, uMode: { value: mode }, uPhase: { value: 0 } },
    vertexShader: PALM_VERT, fragmentShader: SHOCK_3D_FRAG,
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
}

function createTransparentPlaceholder(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createPalmMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uCol: { value: 0 }, uRow: { value: 0 },
      uCols: { value: 4 }, uRows: { value: 2 }, uOpacity: { value: 1 }, uHdr: { value: 1.02 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
    },
    vertexShader: PALM_VERT, fragmentShader: PALM_FRAG,
    transparent: true, depthWrite: false, blending: THREE.NormalBlending,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
}

export interface FallingPalmSpawnSpec {
  readonly wx: number
  readonly groundY: number
  readonly wz: number
  readonly scale: number
  readonly isFinal: boolean
  readonly yawRad: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly showSkill: boolean
  readonly showImpact: boolean
  readonly attackSpeedScale?: number
  readonly onImpulse?: (hitstopMs: number, shakePx: number) => void
}

interface GhostQuad {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
}

interface FallingPalmSlot {
  active: boolean
  elapsedSec: number
  condenseSec: number
  plungeSec: number
  fadeSec: number
  asScale: number
  wx: number
  groundY: number
  wz: number
  scale: number
  isFinal: boolean
  yawRad: number
  nightFactor: number
  groundHeightFn: (wx: number, wz: number) => number
  showImpact: boolean
  impactSpawned: boolean
  onImpulse?: (hitstopMs: number, shakePx: number) => void
  readonly mainMesh: THREE.Mesh
  readonly mainMat: THREE.ShaderMaterial
  readonly ghosts: readonly GhostQuad[]
}

interface ShockCrown3dSlot {
  active: boolean
  elapsedSec: number
  ttlSec: number
  wx: number
  groundY: number
  wz: number
  scale: number
  isFinal: boolean
  yawRad: number
  readonly crownMesh: THREE.Mesh
  readonly crownMat: THREE.ShaderMaterial
  readonly machMesh: THREE.Mesh
  readonly machMat: THREE.ShaderMaterial
}

const SHOCK_3D_POOL_SIZE = 10

function makePalmQuadMesh(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, renderOrder: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.frustumCulled = false
  mesh.raycast = NOOP_RAYCAST
  return mesh
}

export class Ws3dVfxThieuLamPalmPool {
  public readonly root = new THREE.Group()
  private readonly shock3dGroup = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly crownGeo = new THREE.CylinderGeometry(1.18, 0.86, 1.0, 32, 1, true)
  private readonly machRingGeo = new THREE.RingGeometry(0.68, 1.0, 32)
  private readonly placeholderTex = createTransparentPlaceholder()
  private readonly slots: FallingPalmSlot[] = []
  private readonly shock3dSlots: ShockCrown3dSlot[] = []
  private readonly scratchFlatEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly scratchFlatQuat = new THREE.Quaternion()
  private readonly scratchTiltQuat = new THREE.Quaternion()
  private readonly scratchCamRight = new THREE.Vector3()
  private cursor = 0
  private shock3dCursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(flipbookPool: Ws3dVfxPixelFlipbookPool, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ThieuLamFallingQiClouds'
    this.root.raycast = NOOP_RAYCAST
    this.shock3dGroup.name = 'WS3D_ThieuLamGroundShock3d'
    this.shock3dGroup.raycast = NOOP_RAYCAST
    this.shock3dGroup.visible = false
    this.flipbookPool = flipbookPool
    this.pools = pools
    for (let i = 0; i < PALM_POOL_SIZE; i += 1) {
      const mainMat = createPalmMaterial(this.placeholderTex)
      const mainMesh = makePalmQuadMesh(this.quadGeo, mainMat, 25)
      const ghosts: GhostQuad[] = []
      for (let g = 0; g < GHOST_COUNT; g += 1) {
        const gMat = createPalmMaterial(this.placeholderTex)
        const gMesh = makePalmQuadMesh(this.quadGeo, gMat, 24 - g)
        ghosts.push({ mesh: gMesh, mat: gMat })
      }
      for (let g = GHOST_COUNT - 1; g >= 0; g -= 1) this.root.add(ghosts[g]!.mesh)
      this.root.add(mainMesh)
      this.slots.push({
        active: false, elapsedSec: 0, condenseSec: 0.20, plungeSec: 0.15, fadeSec: 0.32, asScale: 1,
        wx: 0, groundY: 0, wz: 0, scale: 1, isFinal: false, yawRad: 0, nightFactor: 0,
        groundHeightFn: () => 0, showImpact: true, impactSpawned: false, onImpulse: undefined,
        mainMesh, mainMat, ghosts,
      })
    }
    for (let i = 0; i < SHOCK_3D_POOL_SIZE; i += 1) {
      const crownMat = createShock3dMaterial(0)
      const crownMesh = makePalmQuadMesh(this.crownGeo, crownMat, 20)
      const machMat = createShock3dMaterial(1)
      const machMesh = makePalmQuadMesh(this.machRingGeo, machMat, 21)
      this.shock3dGroup.add(crownMesh, machMesh)
      this.shock3dSlots.push({
        active: false, elapsedSec: 0, ttlSec: 0.48, wx: 0, groundY: 0, wz: 0, scale: 1, isFinal: false, yawRad: 0,
        crownMesh, crownMat, machMesh, machMat,
      })
    }
    this.root.add(this.shock3dGroup)
  }

  public spawn(spec: FallingPalmSpawnSpec): void {
    if (this.disposed) return
    if (spec.showSkill) this.flipbookPool.ensureLoaded(QI_MIST_FX_ID)
    if (spec.showImpact) this.flipbookPool.ensureLoaded(AIR_SHOCKWAVE_FX_ID)

    const asScale = Number.isFinite(spec.attackSpeedScale) && (spec.attackSpeedScale ?? 0) > 0
      ? Math.max(0.6, Math.min(2.0, spec.attackSpeedScale!))
      : 1
    if (!spec.showSkill) {
      if (spec.showImpact) {
        this.spawnImpactShockwaveAndFlash(
          spec.wx, spec.groundY, spec.wz, spec.scale, spec.isFinal,
          spec.yawRad, spec.groundHeightFn, spec.nightFactor, asScale, spec.onImpulse,
        )
      }
      return
    }

    const slot = this.slots.find((s) => !s.active) ?? this.slots[this.cursor++ % this.slots.length]!
    slot.active = true
    slot.elapsedSec = 0
    slot.asScale = asScale
    slot.condenseSec = (spec.isFinal ? 0.24 : 0.20) / asScale
    slot.plungeSec = (spec.isFinal ? 0.17 : 0.15) / asScale
    slot.fadeSec = (spec.isFinal ? 0.36 : 0.32) / asScale
    slot.wx = spec.wx
    slot.groundY = spec.groundY
    slot.wz = spec.wz
    slot.scale = Math.max(0.65, Math.min(1.5, spec.scale))
    slot.isFinal = spec.isFinal
    slot.yawRad = spec.yawRad
    slot.nightFactor = spec.nightFactor
    slot.groundHeightFn = spec.groundHeightFn
    slot.showImpact = spec.showImpact
    slot.impactSpawned = false
    slot.onImpulse = spec.onImpulse
    ;(slot.mainMat.uniforms.uTint!.value as THREE.Vector3).set(1.0, 1.0, 1.0)
    for (const g of slot.ghosts) {
      (g.mat.uniforms.uTint!.value as THREE.Vector3).set(1.0, 0.94, 0.78)
    }
    this.syncSlot(slot, this.lastCamYawRad)
  }

  private spawnShockCrown3d(wx: number, groundY: number, wz: number, scale: number, isFinal: boolean, worldYaw: number, asScale: number): void {
    const s = this.shock3dSlots.find((c) => !c.active) ?? this.shock3dSlots[this.shock3dCursor++ % this.shock3dSlots.length]!
    s.active = true
    s.elapsedSec = 0
    s.ttlSec = (isFinal ? 0.56 : 0.48) / asScale
    s.wx = wx; s.groundY = groundY; s.wz = wz
    s.scale = scale; s.isFinal = isFinal; s.yawRad = worldYaw
    this.shock3dGroup.visible = true
    this.syncShockCrown3dSlot(s)
  }

  private syncShockCrown3dSlot(s: ShockCrown3dSlot): void {
    const u = Math.max(0, Math.min(1, s.elapsedSec / Math.max(0.05, s.ttlSec)))
    const ease = 1 - Math.pow(1 - u, 2.25)
    const fade = Math.pow(1 - u, 1.45)
    const maxRad = (s.isFinal ? 2.18 : 1.92) * s.scale
    const curRad = (0.48 * s.scale) + (maxRad - 0.48 * s.scale) * ease
    const crownH = ((s.isFinal ? 0.72 : 0.58) * s.scale) * (0.45 + 0.65 * Math.sin(Math.min(1, u * 1.45) * Math.PI * 0.5))

    s.crownMesh.visible = fade > 0.02
    s.crownMesh.position.set(s.wx, s.groundY + 0.025 + crownH * 0.5, s.wz)
    s.crownMesh.scale.set(curRad, crownH, curRad)
    s.crownMesh.rotation.set(0, s.yawRad + u * 0.35, 0)
    s.crownMat.uniforms.uProgress!.value = u
    s.crownMat.uniforms.uOpacity!.value = fade * 0.88
    s.crownMat.uniforms.uPhase!.value = s.yawRad * 2.0 + u * 2.4

    const machRad = (0.42 * s.scale) + (maxRad * 0.88 - 0.42 * s.scale) * Math.pow(u, 0.68)
    const machY = s.groundY + 0.09 + ((s.isFinal ? 0.38 : 0.30) * s.scale) * ease
    const machFade = Math.max(0, 1 - u * 1.22)
    s.machMesh.visible = machFade > 0.02
    s.machMesh.position.set(s.wx, machY, s.wz)
    s.machMesh.scale.set(machRad, machRad, 1)
    s.machMesh.rotation.set(FLAT_DOWN_PITCH_RAD, s.yawRad - u * 0.6, 0, 'YXZ')
    s.machMat.uniforms.uProgress!.value = u
    s.machMat.uniforms.uOpacity!.value = machFade * 0.86
    s.machMat.uniforms.uPhase!.value = s.yawRad + u * 3.0
  }

  private spawnImpactShockwaveAndFlash(
    wx: number, groundY: number, wz: number, scale: number, isFinal: boolean,
    yawRad: number, groundHeightFn: (wx: number, wz: number) => number,
    nightFactor: number, asScale = 1, onImpulse?: (hitstopMs: number, shakePx: number) => void,
  ): void {
    const palmWorldYaw = resolvePalmWorldYawRad(yawRad)
    const groundDiamM = (isFinal ? 4.35 : 3.88) * scale
    // True 3D 16x16 terrain-conforming ground_flat radial shockwave (ZERO 2D vertical billboard, ZERO handprint!)
    this.flipbookPool.spawn({
      fxId: AIR_SHOCKWAVE_FX_ID,
      wx,
      wy: groundY + 0.075,
      wz,
      widthM: groundDiamM,
      heightM: groundDiamM,
      delaySec: 0,
      ttlSec: (isFinal ? 0.72 : 0.62) / asScale,
      orientation: 'ground_flat',
      groundYawRad: palmWorldYaw + ((Math.round(wx * 7 + wz * 11) & 3) * 0.45),
      groundHeightFn,
      groundLiftM: 0.075,
      opacity: 0.98,
      hdr: 1.02,
      renderOrder: 18,
    })
    // True 3D volumetric flared golden Qi-dust shock-crown + rising 3D Mach-ring expanding in real (X, Y, Z) world space
    this.spawnShockCrown3d(wx, groundY, wz, scale, isFinal, palmWorldYaw, asScale)
    this.pools.spawnImpactLight(
      wx, groundY + 0.42, wz,
      0xffc43d,
      isFinal ? 4.0 : 3.2,
      isFinal ? 0.88 : 0.78,
      nightFactor,
    )
    onImpulse?.(isFinal ? 28 : 22, isFinal ? 4.2 : 3.2)
  }

  private syncQuadMat(
    mat: THREE.ShaderMaterial,
    tex: THREE.Texture | null,
    grid: { readonly cols: number; readonly rows: number; readonly frameCount: number },
    frameIdx: number,
    opacity: number,
    hdr: number,
  ): void {
    mat.uniforms.uMap!.value = tex ?? this.placeholderTex
    mat.uniforms.uHasMap!.value = tex ? 1 : 0
    mat.uniforms.uCol!.value = frameIdx % grid.cols
    mat.uniforms.uRow!.value = Math.floor(frameIdx / grid.cols)
    mat.uniforms.uCols!.value = grid.cols
    mat.uniforms.uRows!.value = grid.rows
    mat.uniforms.uOpacity!.value = opacity
    mat.uniforms.uHdr!.value = hdr
  }

  private applyDownwardMistOrientation(
    mesh: THREE.Mesh,
    worldYaw: number,
    camYawRad: number,
    airTiltRad: number,
  ): void {
    if (airTiltRad <= 1e-4) {
      mesh.rotation.set(FLAT_DOWN_PITCH_RAD, worldYaw, 0, 'YXZ')
      return
    }
    this.scratchFlatEuler.set(FLAT_DOWN_PITCH_RAD, worldYaw, 0, 'YXZ')
    this.scratchFlatQuat.setFromEuler(this.scratchFlatEuler)
    this.scratchCamRight.set(Math.cos(camYawRad), 0, -Math.sin(camYawRad))
    this.scratchTiltQuat.setFromAxisAngle(this.scratchCamRight, airTiltRad)
    this.scratchTiltQuat.multiply(this.scratchFlatQuat)
    mesh.setRotationFromQuaternion(this.scratchTiltQuat)
  }

  private syncGhostClouds(
    slot: FallingPalmSlot,
    tex: THREE.Texture | null,
    grid: { readonly cols: number; readonly rows: number; readonly frameCount: number },
    camYawRad: number,
    alive: boolean,
    showGhosts: boolean,
    fadeProgress01: number,
    startY: number,
    wy: number,
    sizeM: number,
    mistYaw: number,
  ): void {
    const travelledM = Math.max(0, startY - wy)
    const camRightX = Math.cos(camYawRad)
    const camRightZ = -Math.sin(camYawRad)
    const camFwdX = -Math.sin(camYawRad)
    const camFwdZ = -Math.cos(camYawRad)
    const gBaseOps = [0.80, 0.70, 0.60, 0.50, 0.40, 0.30, 0.21]

    for (let i = 0; i < GHOST_COUNT; i += 1) {
      const g = slot.ghosts[i]!
      // Topmost clouds (higher i) dissipate first after touchdown; lower clouds cascade-fade last!
      const topFirstFade = fadeProgress01 > 0
        ? Math.max(0, 1 - fadeProgress01 * (1.05 + (i / GHOST_COUNT) * 0.85))
        : 1
      const gOp = showGhosts && travelledM > 0.05 ? gBaseOps[i]! * topFirstFade : 0
      const vis = alive && gOp > 0.015
      g.mesh.visible = vis
      if (!vis) continue

      const frac = (i + 0.85) / (GHOST_COUNT + 0.55)
      const gWy = wy + travelledM * frac
      const [offR, offF, yawDelta] = GHOST_CLOUD_OFFSETS[i]!
      const puffDrift = (0.75 + 0.35 * fadeProgress01) * slot.scale
      const gx = slot.wx + (camRightX * offR + camFwdX * offF) * puffDrift
      const gz = slot.wz + (camRightZ * offR + camFwdZ * offF) * puffDrift
      const gSize = sizeM * (0.94 - i * 0.045 + 0.06 * fadeProgress01)

      g.mesh.position.set(gx, gWy, gz)
      g.mesh.scale.set(gSize, gSize * 0.76, 1)
      // Tilt afterimage clouds generously toward the camera so all 7 trailing golden clouds show rich volume!
      this.applyDownwardMistOrientation(g.mesh, mistYaw + yawDelta, camYawRad, GHOST_CLOUD_CAM_TILT_RAD)
      this.syncQuadMat(g.mat, tex, grid, 3 + (i % 3), gOp, 1.0)
    }
  }

  private syncSlot(slot: FallingPalmSlot, camYawRad: number): void {
    const tex = this.flipbookPool.getTextureIfLoaded(QI_MIST_FX_ID)
    const grid = this.flipbookPool.getGridMeta(QI_MIST_FX_ID)
    const totalSec = slot.condenseSec + slot.plungeSec + slot.fadeSec
    const startY = slot.groundY + 3.25 * slot.scale
    const landY = slot.groundY + 0.14
    const baseSizeM = 2.95 * slot.scale
    const baseWorldYaw = resolvePalmWorldYawRad(slot.yawRad)

    let wy = startY
    let sizeM = baseSizeM
    let opacity = 0.82
    let hdr = 1.02
    let showGhosts = false
    let fadeProgress01 = 0
    let airTiltRad = AIR_CAM_TILT_MAX_RAD
    let swirlOffsetRad = 0
    let frameIdx = 0

    if (slot.elapsedSec < slot.condenseSec) {
      const u = Math.max(0, Math.min(1, slot.elapsedSec / Math.max(0.01, slot.condenseSec)))
      frameIdx = Math.min(2, Math.floor(u * 3))
      sizeM = baseSizeM * (1.28 - 0.28 * u)
      opacity = 0.26 + 0.56 * u
      swirlOffsetRad = (1 - u) * 0.42
      airTiltRad = AIR_CAM_TILT_MAX_RAD
    } else if (slot.elapsedSec < slot.condenseSec + slot.plungeSec) {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.condenseSec) / Math.max(0.01, slot.plungeSec)))
      frameIdx = 3 + Math.min(2, Math.floor(u * 3))
      const dropFrac = u * u * (0.32 + 0.68 * u)
      wy = startY + (landY - startY) * dropFrac
      sizeM = baseSizeM * (1.00 + 0.04 * dropFrac)
      opacity = 0.86
      showGhosts = u > 0.04
      airTiltRad = AIR_CAM_TILT_MAX_RAD * (1 - dropFrac)
    } else {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.condenseSec - slot.plungeSec) / Math.max(0.01, slot.fadeSec)))
      frameIdx = u < 0.45 ? 6 : 7
      wy = landY
      sizeM = baseSizeM * (1.04 + 0.20 * u)
      opacity = Math.max(0, (1 - u) * 0.78)
      hdr = 1.0
      airTiltRad = 0
      showGhosts = u < 0.88
      fadeProgress01 = u
      if (!slot.impactSpawned && slot.showImpact) {
        slot.impactSpawned = true
        this.spawnImpactShockwaveAndFlash(
          slot.wx, slot.groundY, slot.wz, slot.scale, slot.isFinal,
          slot.yawRad, slot.groundHeightFn, slot.nightFactor, slot.asScale, slot.onImpulse,
        )
      }
    }

    const alive = slot.elapsedSec < totalSec
    const mistYaw = baseWorldYaw + swirlOffsetRad
    slot.mainMesh.visible = alive && opacity > 0.01
    slot.mainMesh.position.set(slot.wx, wy, slot.wz)
    slot.mainMesh.scale.set(sizeM, sizeM, 1)
    this.applyDownwardMistOrientation(slot.mainMesh, mistYaw, camYawRad, airTiltRad)
    this.syncQuadMat(slot.mainMat, tex, grid, frameIdx, opacity, hdr)

    this.syncGhostClouds(slot, tex, grid, camYawRad, alive, showGhosts, fadeProgress01, startY, wy, sizeM, mistYaw)
  }

  public syncCameraYaw(camYawRad: number): void {
    if (!this.disposed) this.lastCamYawRad = camYawRad
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      slot.elapsedSec += dt
      const totalSec = slot.condenseSec + slot.plungeSec + slot.fadeSec
      if (slot.elapsedSec >= totalSec) {
        if (!slot.impactSpawned && slot.showImpact) {
          slot.impactSpawned = true
          this.spawnImpactShockwaveAndFlash(
            slot.wx, slot.groundY, slot.wz, slot.scale, slot.isFinal,
            slot.yawRad, slot.groundHeightFn, slot.nightFactor, slot.asScale, slot.onImpulse,
          )
        }
        slot.active = false
        slot.mainMesh.visible = false
        for (const g of slot.ghosts) g.mesh.visible = false
        continue
      }
      this.syncSlot(slot, camYawRad)
    }
    let anyShock3d = false
    for (const sc of this.shock3dSlots) {
      if (!sc.active) continue
      sc.elapsedSec += dt
      if (sc.elapsedSec >= sc.ttlSec) {
        sc.active = false
        sc.crownMesh.visible = false
        sc.machMesh.visible = false
        continue
      }
      anyShock3d = true
      this.syncShockCrown3dSlot(sc)
    }
    this.shock3dGroup.visible = anyShock3d
  }

  public getActiveCount(): number {
    let n = 0
    for (const s of this.slots) if (s.active) n += 1
    for (const sc of this.shock3dSlots) if (sc.active) n += 1
    return n
  }

  public getActiveShock3dCount(): number {
    let n = 0
    for (const sc of this.shock3dSlots) if (sc.active) n += 1
    return n
  }

  public getActiveMainMeshes(): readonly THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const s of this.slots) if (s.active) out.push(s.mainMesh)
    return out
  }

  public getActiveVisibleGhostCount(): number {
    let n = 0
    for (const s of this.slots) {
      if (!s.active) continue
      for (const g of s.ghosts) if (g.mesh.visible) n += 1
    }
    return n
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.quadGeo.dispose()
    this.crownGeo.dispose()
    this.machRingGeo.dispose()
    this.placeholderTex.dispose()
    for (const s of this.slots) {
      s.mainMat.dispose()
      for (const g of s.ghosts) g.mat.dispose()
    }
    for (const sc of this.shock3dSlots) {
      sc.crownMat.dispose()
      sc.machMat.dispose()
    }
    this.slots.length = 0
    this.shock3dSlots.length = 0
    this.root.parent?.remove(this.root)
  }
}
