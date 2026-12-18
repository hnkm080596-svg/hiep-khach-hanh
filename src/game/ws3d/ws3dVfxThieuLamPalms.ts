// Reusable zero-GC 16-slot Translucent Compressed-Air Sky Palm pool for Dai Luc Kim Cang Chuong
// and La Han Ban Nhuoc Chuong (air palm gather -> plunge -> pixelfx ground-slam + lingering sunken soil handprint crater).

import * as THREE from 'three'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined
const PALM_POOL_SIZE = 16
const PALM_FX_ID = 'combat/tl-dai-luc-sky-palm'
const CRATER_REGULAR_FX_ID = 'combat/tl-dai-luc-ground-crater'
const CRATER_FINAL_FX_ID = 'combat/tl-sky-buddha-crater'
const AIR_SHOCKWAVE_FX_ID = 'combat/tl-palm-air-shockwave'
const FLAT_DOWN_PITCH_RAD = -Math.PI * 0.5
const AIR_CAM_TILT_MAX_RAD = 0.22

function resolvePalmWorldYawRad(logicalAngleRad: number): number {
  const { dirWx, dirWz } = logicalAngleToWorldDir(logicalAngleRad)
  // After R_x(-PI/2), quad top (+Y = 5 fingertips) points along -Z; R_y(yaw) maps (0,0,-1) to (-sin(yaw), 0, -cos(yaw)).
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
  craterSpawned: boolean
  onImpulse?: (hitstopMs: number, shakePx: number) => void
  readonly mainMesh: THREE.Mesh
  readonly mainMat: THREE.ShaderMaterial
  readonly ghost1Mesh: THREE.Mesh
  readonly ghost1Mat: THREE.ShaderMaterial
  readonly ghost2Mesh: THREE.Mesh
  readonly ghost2Mat: THREE.ShaderMaterial
  readonly ghost3Mesh: THREE.Mesh
  readonly ghost3Mat: THREE.ShaderMaterial
}

function makePalmQuadMesh(geo: THREE.PlaneGeometry, mat: THREE.ShaderMaterial, renderOrder: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.frustumCulled = false
  mesh.raycast = NOOP_RAYCAST
  return mesh
}

export class Ws3dVfxThieuLamPalmPool {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly placeholderTex = createTransparentPlaceholder()
  private readonly slots: FallingPalmSlot[] = []
  private readonly scratchFlatEuler = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly scratchFlatQuat = new THREE.Quaternion()
  private readonly scratchTiltQuat = new THREE.Quaternion()
  private readonly scratchCamRight = new THREE.Vector3()
  private cursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(flipbookPool: Ws3dVfxPixelFlipbookPool, pools: Ws3dVfxPools) {
    this.root.name = 'WS3D_ThieuLamFallingPalms'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.pools = pools
    const flatGround = (): number => 0
    for (let i = 0; i < PALM_POOL_SIZE; i += 1) {
      const mainMat = createPalmMaterial(this.placeholderTex)
      const ghost1Mat = createPalmMaterial(this.placeholderTex)
      const ghost2Mat = createPalmMaterial(this.placeholderTex)
      const ghost3Mat = createPalmMaterial(this.placeholderTex)
      const mainMesh = makePalmQuadMesh(this.quadGeo, mainMat, 24)
      const ghost1Mesh = makePalmQuadMesh(this.quadGeo, ghost1Mat, 23)
      const ghost2Mesh = makePalmQuadMesh(this.quadGeo, ghost2Mat, 22)
      const ghost3Mesh = makePalmQuadMesh(this.quadGeo, ghost3Mat, 21)
      this.root.add(ghost3Mesh, ghost2Mesh, ghost1Mesh, mainMesh)
      this.slots.push({
        active: false, elapsedSec: 0, condenseSec: 0.2, plungeSec: 0.15, fadeSec: 0.18, asScale: 1,
        wx: 0, groundY: 0, wz: 0, scale: 1, isFinal: false, yawRad: 0, nightFactor: 0,
        groundHeightFn: flatGround, showImpact: true, craterSpawned: false, onImpulse: undefined,
        mainMesh, mainMat, ghost1Mesh, ghost1Mat, ghost2Mesh, ghost2Mat, ghost3Mesh, ghost3Mat,
      })
    }
  }

  public spawn(spec: FallingPalmSpawnSpec): void {
    if (this.disposed) return
    const craterId = spec.isFinal ? CRATER_FINAL_FX_ID : CRATER_REGULAR_FX_ID
    if (spec.showSkill) this.flipbookPool.ensureLoaded(PALM_FX_ID)
    if (spec.showImpact) {
      this.flipbookPool.ensureLoaded(craterId)
      this.flipbookPool.ensureLoaded(AIR_SHOCKWAVE_FX_ID)
    }

    const asScale = Number.isFinite(spec.attackSpeedScale) && (spec.attackSpeedScale ?? 0) > 0
      ? Math.max(0.6, Math.min(2.0, spec.attackSpeedScale!))
      : 1
    if (!spec.showSkill) {
      if (spec.showImpact) {
        this.spawnCraterAndFlash(
          spec.wx, spec.groundY, spec.wz, spec.scale, spec.isFinal, spec.yawRad,
          spec.nightFactor, spec.groundHeightFn, asScale, spec.onImpulse,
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
    slot.fadeSec = (spec.isFinal ? 0.22 : 0.18) / asScale
    slot.wx = spec.wx
    slot.groundY = spec.groundY
    slot.wz = spec.wz
    slot.scale = Math.max(0.65, Math.min(1.5, spec.scale))
    slot.isFinal = spec.isFinal
    slot.yawRad = spec.yawRad
    slot.nightFactor = spec.nightFactor
    slot.groundHeightFn = spec.groundHeightFn
    slot.showImpact = spec.showImpact
    slot.craterSpawned = false
    slot.onImpulse = spec.onImpulse
    for (const m of [slot.mainMat, slot.ghost1Mat, slot.ghost2Mat, slot.ghost3Mat]) {
      (m.uniforms.uTint!.value as THREE.Vector3).set(1.0, 1.0, 1.0)
    }
    this.syncSlot(slot, this.lastCamYawRad)
  }

  private spawnCraterAndFlash(
    wx: number, groundY: number, wz: number, scale: number, isFinal: boolean,
    yawRad: number, nightFactor: number, groundHeightFn: (wx: number, wz: number) => number,
    asScale = 1, onImpulse?: (hitstopMs: number, shakePx: number) => void,
  ): void {
    const palmWorldYaw = resolvePalmWorldYawRad(yawRad)
    const diamM = 2.95 * scale
    const shockWidthM = 3.95 * scale
    const shockHeightM = shockWidthM * (128 / 192)
    const craterId = isFinal ? CRATER_FINAL_FX_ID : CRATER_REGULAR_FX_ID
    // Recessed earthen handprint crater holds ~2.6s then fades smoothly over 0.9s (independent of attack speed).
    this.flipbookPool.spawn({
      fxId: craterId, wx, wy: groundY + 0.075, wz,
      widthM: diamM, heightM: diamM, delaySec: 0,
      ttlSec: 3.5, animDurationSec: 0.48, fadeOutSec: 0.9,
      orientation: 'ground_flat', groundYawRad: palmWorldYaw, groundHeightFn, groundLiftM: 0.075,
      opacity: 0.96, hdr: 0.92, renderOrder: 17,
    })
    // pixelfx impacts/ground-slam dusty earth + air shockwave anchored at groundY (pivot row 108/128 -> +44/128*H)
    this.flipbookPool.spawn({
      fxId: AIR_SHOCKWAVE_FX_ID, wx, wy: groundY + shockHeightM * (44 / 128), wz,
      widthM: shockWidthM, heightM: shockHeightM, delaySec: 0, ttlSec: (isFinal ? 0.72 : 0.62) / asScale,
      orientation: 'billboard', flipX: (Math.round(wx * 10 + wz * 10) & 1) === 1,
      opacity: 0.96, hdr: 0.98, renderOrder: 20,
    })
    this.pools.spawnImpactLight(
      wx, groundY + 0.35, wz,
      0xdce4ec,
      isFinal ? 3.8 : 3.0,
      isFinal ? 0.68 : 0.58,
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

  private applyDownwardPalmOrientation(
    mesh: THREE.Mesh,
    palmWorldYaw: number,
    camYawRad: number,
    airTiltRad: number,
  ): void {
    if (airTiltRad <= 1e-4) {
      mesh.rotation.set(FLAT_DOWN_PITCH_RAD, palmWorldYaw, 0, 'YXZ')
      return
    }
    // Tilt flat downward plane slightly toward camera around horizontal camRight axis so all 5 fingertips
    // and anatomical palm contours read clearly from the 20.6 deg telephoto elevation in every compass direction (E/W/N/S).
    this.scratchFlatEuler.set(FLAT_DOWN_PITCH_RAD, palmWorldYaw, 0, 'YXZ')
    this.scratchFlatQuat.setFromEuler(this.scratchFlatEuler)
    this.scratchCamRight.set(Math.cos(camYawRad), 0, -Math.sin(camYawRad))
    this.scratchTiltQuat.setFromAxisAngle(this.scratchCamRight, airTiltRad)
    this.scratchTiltQuat.multiply(this.scratchFlatQuat)
    mesh.setRotationFromQuaternion(this.scratchTiltQuat)
  }

  private syncSlot(slot: FallingPalmSlot, camYawRad: number): void {
    const tex = this.flipbookPool.getTextureIfLoaded(PALM_FX_ID)
    const grid = this.flipbookPool.getGridMeta(PALM_FX_ID)
    const totalSec = slot.condenseSec + slot.plungeSec + slot.fadeSec
    const startY = slot.groundY + 3.20 * slot.scale
    const landY = slot.groundY + 0.12
    const baseSizeM = 3.0 * slot.scale
    const palmWorldYaw = resolvePalmWorldYawRad(slot.yawRad)

    let wy = startY
    let sizeM = baseSizeM
    let opacity = 1
    let hdr = 1.08
    let showGhosts = false
    let airTiltRad = AIR_CAM_TILT_MAX_RAD
    let frameIdx = 0

    if (slot.elapsedSec < slot.condenseSec) {
      const u = Math.max(0, Math.min(1, slot.elapsedSec / Math.max(0.01, slot.condenseSec)))
      frameIdx = Math.min(2, Math.floor(u * 3))
      sizeM = baseSizeM * (0.76 + 0.24 * u)
      opacity = 0.32 + 0.64 * u
      airTiltRad = AIR_CAM_TILT_MAX_RAD
    } else if (slot.elapsedSec < slot.condenseSec + slot.plungeSec) {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.condenseSec) / Math.max(0.01, slot.plungeSec)))
      frameIdx = 3 + Math.min(2, Math.floor(u * 3))
      const dropFrac = u * u * (0.35 + 0.65 * u)
      wy = startY + (landY - startY) * dropFrac
      sizeM = baseSizeM * (1.0 + 0.04 * dropFrac)
      opacity = 0.96
      showGhosts = u > 0.10
      airTiltRad = AIR_CAM_TILT_MAX_RAD * (1 - dropFrac)
    } else {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.condenseSec - slot.plungeSec) / Math.max(0.01, slot.fadeSec)))
      frameIdx = u < 0.45 ? 6 : 7
      wy = landY
      sizeM = baseSizeM * (1.04 - 0.03 * u)
      opacity = Math.max(0, 1 - u)
      hdr = u < 0.35 ? 1.08 : 1.0
      airTiltRad = 0
      if (!slot.craterSpawned && slot.showImpact) {
        slot.craterSpawned = true
        this.spawnCraterAndFlash(
          slot.wx, slot.groundY, slot.wz, slot.scale, slot.isFinal, slot.yawRad,
          slot.nightFactor, slot.groundHeightFn, slot.asScale, slot.onImpulse,
        )
      }
    }

    const alive = slot.elapsedSec < totalSec
    slot.mainMesh.visible = alive
    slot.mainMesh.position.set(slot.wx, wy, slot.wz)
    slot.mainMesh.scale.set(sizeM, sizeM, 1)
    // Lay flat parallel to ground plane facing downward, fingertips pointing along cast direction!
    this.applyDownwardPalmOrientation(slot.mainMesh, palmWorldYaw, camYawRad, airTiltRad)
    this.syncQuadMat(slot.mainMat, tex, grid, frameIdx, opacity, hdr)

    slot.ghost1Mesh.visible = showGhosts
    slot.ghost2Mesh.visible = showGhosts
    slot.ghost3Mesh.visible = showGhosts
    if (showGhosts) {
      slot.ghost1Mesh.position.set(slot.wx, wy + 0.32, slot.wz)
      slot.ghost1Mesh.scale.set(sizeM * 0.94, sizeM * 0.94, 1)
      this.applyDownwardPalmOrientation(slot.ghost1Mesh, palmWorldYaw, camYawRad, airTiltRad)
      this.syncQuadMat(slot.ghost1Mat, tex, grid, frameIdx, 0.34, 1.02)

      slot.ghost2Mesh.position.set(slot.wx, wy + 0.66, slot.wz)
      slot.ghost2Mesh.scale.set(sizeM * 0.87, sizeM * 0.87, 1)
      this.applyDownwardPalmOrientation(slot.ghost2Mesh, palmWorldYaw, camYawRad, airTiltRad)
      this.syncQuadMat(slot.ghost2Mat, tex, grid, frameIdx, 0.19, 1.0)

      slot.ghost3Mesh.position.set(slot.wx, wy + 1.02, slot.wz)
      slot.ghost3Mesh.scale.set(sizeM * 0.79, sizeM * 0.79, 1)
      this.applyDownwardPalmOrientation(slot.ghost3Mesh, palmWorldYaw, camYawRad, airTiltRad)
      this.syncQuadMat(slot.ghost3Mat, tex, grid, frameIdx, 0.09, 0.98)
    }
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
        if (!slot.craterSpawned && slot.showImpact) {
          slot.craterSpawned = true
          this.spawnCraterAndFlash(
            slot.wx, slot.groundY, slot.wz, slot.scale, slot.isFinal, slot.yawRad,
            slot.nightFactor, slot.groundHeightFn, slot.asScale, slot.onImpulse,
          )
        }
        slot.active = false
        slot.mainMesh.visible = false
        slot.ghost1Mesh.visible = false
        slot.ghost2Mesh.visible = false
        slot.ghost3Mesh.visible = false
        continue
      }
      this.syncSlot(slot, camYawRad)
    }
  }

  public getActiveCount(): number {
    let n = 0
    for (const s of this.slots) if (s.active) n += 1
    return n
  }

  public getActiveMainMeshes(): readonly THREE.Mesh[] {
    const out: THREE.Mesh[] = []
    for (const s of this.slots) if (s.active) out.push(s.mainMesh)
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.quadGeo.dispose()
    this.placeholderTex.dispose()
    for (const s of this.slots) {
      s.mainMat.dispose()
      s.ghost1Mat.dispose()
      s.ghost2Mat.dispose()
      s.ghost3Mat.dispose()
    }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
