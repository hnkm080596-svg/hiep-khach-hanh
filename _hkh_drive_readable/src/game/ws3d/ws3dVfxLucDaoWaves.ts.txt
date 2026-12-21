// Reusable 12-slot 6-Direction Luc Dao Luan Hoi Inward Converging Saber Wave Pool.
// Spawns 6 crimson-gold crescent saber waves on the exact 2D camera/character plane (camRight, camUp)
// at 6 symmetric 60-degree angles (0, 60, 120, 180, 240, 300 deg) with perspective +camDir ray-shift,
// flying synchronously inward toward convergence center for Tam Gioi Quy Thien.

import * as THREE from 'three'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

const NOOP_RAYCAST = (): void => undefined
const POOL_SIZE = 12
const HEX_COUNT = 6
const WAVE_FX_ID = 'combat/tl-tam-gioi-wave-proj'
const SIN_CAM_ELEV = Math.sin(20.6 * (Math.PI / 180))
const COS_CAM_ELEV = Math.cos(20.6 * (Math.PI / 180))
const BASE_PERSPECTIVE_SHIFT_M = 2.15

const WAVE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const WAVE_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uCol;
uniform float uRow;
uniform float uCols;
uniform float uRows;
uniform float uOpacity;
uniform float uHdr;
varying vec2 vUv;
void main() {
  if (uHasMap < 0.5) discard;
  vec2 cellLocal = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.004, 0.996);
  vec2 cellUv = vec2((uCol + cellLocal.x) / max(1.0, uCols), 1.0 - (uRow + cellLocal.y) / max(1.0, uRows));
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = clamp(tex.a * uOpacity, 0.0, 1.0);
  if (alpha <= 0.01) discard;
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float hdrGain = mix(1.0, uHdr, smoothstep(0.65, 0.98, luma));
  gl_FragColor = vec4(tex.rgb * hdrGain, alpha);
}
`

function createWaveMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uCol: { value: 0 },
      uRow: { value: 0 },
      uCols: { value: 4 },
      uRows: { value: 2 },
      uOpacity: { value: 1 },
      uHdr: { value: 1.04 },
    },
    vertexShader: WAVE_VERT,
    fragmentShader: WAVE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export interface LucDaoHexSpawnSpec {
  readonly tx: number
  readonly ty: number
  readonly tz: number
  readonly scale: number
  readonly travelSec: number
  readonly baseYawRad: number
  readonly groundHeightFn: (wx: number, wz: number) => number
}

export interface LucDaoWaveSnapshot {
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly planeAngleRad: number
  readonly radiusM: number
  readonly rayShiftM: number
  readonly targetWx: number
  readonly targetWy: number
  readonly targetWz: number
}

interface LucDaoWaveSlot {
  active: boolean
  elapsedSec: number
  travelSec: number
  targetWx: number
  targetWy: number
  targetWz: number
  planeAngleRad: number
  radiusM: number
  rayShiftM: number
  lengthM: number
  heightM: number
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
}

export class Ws3dVfxLucDaoWavePool {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly fallbackTex: THREE.Texture
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly slots: LucDaoWaveSlot[] = []
  private readonly tmpCamDir = new THREE.Vector3()
  private readonly tmpCamRight = new THREE.Vector3()
  private readonly tmpCamUp = new THREE.Vector3()
  private readonly tmpLocalX = new THREE.Vector3()
  private readonly tmpLocalY = new THREE.Vector3()
  private readonly tmpBasis = new THREE.Matrix4()
  private cursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(flipbookPool: Ws3dVfxPixelFlipbookPool, fallbackTex: THREE.Texture) {
    this.root.name = 'WS3D_ThieuLamLucDaoWaves'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.fallbackTex = fallbackTex
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const mat = createWaveMaterial(fallbackTex)
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 22
      mesh.frustumCulled = false
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.slots.push({
        active: false,
        elapsedSec: 0,
        travelSec: 0.32,
        targetWx: 0,
        targetWy: 1.15,
        targetWz: 0,
        planeAngleRad: 0,
        radiusM: 1.8,
        rayShiftM: BASE_PERSPECTIVE_SHIFT_M,
        lengthM: 1.48,
        heightM: 0.96,
        mesh,
        mat,
      })
    }
  }

  public spawnHexConvergence(spec: LucDaoHexSpawnSpec): void {
    if (this.disposed) return
    this.flipbookPool.ensureLoaded(WAVE_FX_ID)
    const clampedScale = Math.max(0.7, Math.min(1.4, spec.scale))
    const radiusM = 1.82 * clampedScale
    const lengthM = 1.48 * Math.max(0.85, clampedScale)
    const heightM = 0.96 * Math.max(0.85, clampedScale)
    const rayShiftM = Math.max(BASE_PERSPECTIVE_SHIFT_M, 2.35 * clampedScale)
    const travelSec = Math.max(0.16, spec.travelSec)

    for (let k = 0; k < HEX_COUNT; k += 1) {
      const slot = this.slots.find((s) => !s.active) ?? this.slots[this.cursor++ % this.slots.length]!
      slot.active = true
      slot.elapsedSec = 0
      slot.travelSec = travelSec
      slot.targetWx = spec.tx
      slot.targetWy = spec.ty + 1.15
      slot.targetWz = spec.tz
      slot.planeAngleRad = k * (Math.PI / 3)
      slot.radiusM = radiusM
      slot.rayShiftM = rayShiftM
      slot.lengthM = lengthM
      slot.heightM = heightM
      this.syncSlot(slot, this.lastCamYawRad)
    }
  }

  private syncSlot(slot: LucDaoWaveSlot, camYawRad: number): void {
    const tex = this.flipbookPool.getTextureIfLoaded(WAVE_FX_ID)
    const grid = this.flipbookPool.getGridMeta(WAVE_FX_ID)
    const u = Math.min(1, Math.max(0, slot.elapsedSec / Math.max(0.05, slot.travelSec)))
    const moveFrac = u * (0.45 + 0.55 * u)
    const rDist = slot.radiusM * (1 - moveFrac)

    this.tmpCamDir.set(Math.sin(camYawRad) * COS_CAM_ELEV, SIN_CAM_ELEV, Math.cos(camYawRad) * COS_CAM_ELEV).normalize()
    this.tmpCamRight.set(Math.cos(camYawRad), 0, -Math.sin(camYawRad)).normalize()
    this.tmpCamUp.crossVectors(this.tmpCamDir, this.tmpCamRight).normalize()

    const cosA = Math.cos(slot.planeAngleRad)
    const sinA = Math.sin(slot.planeAngleRad)
    const cx = slot.targetWx + this.tmpCamDir.x * slot.rayShiftM
    const cy = slot.targetWy + this.tmpCamDir.y * slot.rayShiftM
    const cz = slot.targetWz + this.tmpCamDir.z * slot.rayShiftM

    const wx = cx + (cosA * this.tmpCamRight.x + sinA * this.tmpCamUp.x) * rDist
    const wy = cy + (cosA * this.tmpCamRight.y + sinA * this.tmpCamUp.y) * rDist
    const wz = cz + (cosA * this.tmpCamRight.z + sinA * this.tmpCamUp.z) * rDist

    const frameIdx = Math.floor(Math.max(0, slot.elapsedSec) * Math.max(1, grid.fps)) % Math.max(1, grid.frameCount)
    const fadeIn = Math.min(1, u / 0.14)
    const fadeOut = u > 0.86 ? Math.max(0, 1 - (u - 0.86) / 0.14) : 1
    const opacity = fadeIn * fadeOut

    slot.mesh.visible = opacity > 0.01
    slot.mesh.position.set(wx, wy, wz)
    slot.mesh.scale.set(slot.lengthM, slot.heightM, 1)

    // Orient crescent nose (+X) strictly inward in the 2D (camRight, camUp) plane toward target center.
    this.tmpLocalX.set(
      -(cosA * this.tmpCamRight.x + sinA * this.tmpCamUp.x),
      -(cosA * this.tmpCamRight.y + sinA * this.tmpCamUp.y),
      -(cosA * this.tmpCamRight.z + sinA * this.tmpCamUp.z),
    ).normalize()
    this.tmpLocalY.set(
      sinA * this.tmpCamRight.x - cosA * this.tmpCamUp.x,
      sinA * this.tmpCamRight.y - cosA * this.tmpCamUp.y,
      sinA * this.tmpCamRight.z - cosA * this.tmpCamUp.z,
    ).normalize()
    this.tmpBasis.makeBasis(this.tmpLocalX, this.tmpLocalY, this.tmpCamDir)
    slot.mesh.quaternion.setFromRotationMatrix(this.tmpBasis)

    slot.mat.uniforms.uMap!.value = tex ?? this.fallbackTex
    slot.mat.uniforms.uHasMap!.value = tex ? 1 : 0
    slot.mat.uniforms.uCol!.value = frameIdx % grid.cols
    slot.mat.uniforms.uRow!.value = Math.floor(frameIdx / grid.cols)
    slot.mat.uniforms.uCols!.value = grid.cols
    slot.mat.uniforms.uRows!.value = grid.rows
    slot.mat.uniforms.uOpacity!.value = opacity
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
      if (slot.elapsedSec >= slot.travelSec) {
        slot.active = false
        slot.mesh.visible = false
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

  public getActiveSnapshots(): readonly LucDaoWaveSnapshot[] {
    const out: LucDaoWaveSnapshot[] = []
    for (const s of this.slots) {
      if (!s.active) continue
      out.push({
        wx: s.mesh.position.x,
        wy: s.mesh.position.y,
        wz: s.mesh.position.z,
        planeAngleRad: s.planeAngleRad,
        radiusM: s.radiusM,
        rayShiftM: s.rayShiftM,
        targetWx: s.targetWx,
        targetWy: s.targetWy,
        targetWz: s.targetWz,
      })
    }
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.quadGeo.dispose()
    for (const s of this.slots) s.mat.dispose()
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
