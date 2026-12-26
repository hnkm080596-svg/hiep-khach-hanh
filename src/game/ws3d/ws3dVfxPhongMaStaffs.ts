// Reusable zero-GC true-3D equilateral-triangle radial topple staff pool for Phong Ma Toan Truong.
// Uses Vi Da Con's authentic ornate 3D Shaolin staff (assets/ws3d/weapons/wp4002a_staff.glb, lazy-loaded
// on first cast with zero boot preloads and instant procedural fallback) at 120-deg triangle vertices
// (30, 150, 270 deg) around target, standing upright then toppling sequentially radially inward (0 -> 90 deg)
// so all 3 staff tips smash directly into (targetWx, targetWz) with radial golden smear-fans.

import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { resolveWs3dAssetUrl } from './ws3dAssets'
import { parseGlbBuffer } from './ws3dOcclusion'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined
const TRIANGLE_POOL_GROUPS = 4
const STAFFS_PER_GROUP = 3
const TOTAL_SLOTS = TRIANGLE_POOL_GROUPS * STAFFS_PER_GROUP
const GROUND_HIT_FX_ID = 'combat/tl-phong-ma-ground-hit'
const VFX_VI_DA_STAFF_REL_PATH = 'assets/ws3d/weapons/wp4002a_staff.glb' as const

// Measured shaft lean of wp4002a_staff.glb (+9.11035 deg in XY) straightened to 0.000 deg vertical (+Y).
const STAFF_AXIS_ALIGN_RAD = (9.11035 * Math.PI) / 180
const STAFF_THICKNESS_MULT = 1.95

export const PHONG_MA_TRIANGLE_RADIUS_M = 1.85
const PHONG_MA_STAFF_LENGTH_M = 1.92
const PHONG_MA_TRIANGLE_BASE_ANGLES_RAD: readonly [number, number, number] = [
  Math.PI / 6,        // 30 deg  (South-East)
  (5 * Math.PI) / 6,  // 150 deg (South-West)
  (3 * Math.PI) / 2,  // 270 deg (North)
]
const TOPPLE_DELAYS_SEC: readonly [number, number, number] = [0.06, 0.16, 0.26]

const STAFF_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldNormal;
void main() {
  vUv = uv;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const STAFF_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform float uImpactFlash;
varying vec2 vUv;
varying vec3 vWorldNormal;

float bayer4(vec2 p) {
  vec2 c = mod(floor(p), 4.0);
  int idx = int(c.y) * 4 + int(c.x);
  if (idx == 0) return 0.03125; if (idx == 1) return 0.53125; if (idx == 2) return 0.15625; if (idx == 3) return 0.65625;
  if (idx == 4) return 0.78125; if (idx == 5) return 0.28125; if (idx == 6) return 0.90625; if (idx == 7) return 0.40625;
  if (idx == 8) return 0.21875; if (idx == 9) return 0.71875; if (idx == 10) return 0.09375; if (idx == 11) return 0.59375;
  if (idx == 12) return 0.96875; if (idx == 13) return 0.46875; if (idx == 14) return 0.84375; return 0.34375;
}

void main() {
  if (uOpacity <= 0.01) discard;
  if (uOpacity < 0.98 && uOpacity < bayer4(gl_FragCoord.xy)) discard;
  vec4 tex = texture2D(uMap, vUv);
  if (tex.a < 0.25) discard;
  vec3 lightDir = normalize(vec3(-0.45, 0.78, 0.42));
  float ndl = dot(normalize(vWorldNormal), lightDir);
  // 3-step cel shading + warm Shaolin bronze-gold rim boost matching Vi Da Con
  float cel = ndl > 0.38 ? 1.22 : ndl > -0.14 ? 0.98 : 0.72;
  vec3 col = tex.rgb * cel + vec3(0.20, 0.12, 0.03) + vec3(0.95, 0.76, 0.34) * uImpactFlash * 0.44;
  gl_FragColor = vec4(min(col, vec3(0.95)), 1.0);
}
`

const OUTLINE_VERT = /* glsl */ `
void main() {
  vec3 nrm = length(normal) > 1e-4 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
  vec3 extruded = position + nrm * 0.015;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
}
`

const OUTLINE_FRAG = /* glsl */ `
uniform float uOpacity;
void main() {
  if (uOpacity < 0.55) discard;
  gl_FragColor = vec4(0.10, 0.06, 0.04, 1.0);
}
`

const SMEAR_VERT = /* glsl */ `
varying vec2 vPosYZ;
void main() {
  vPosYZ = vec2(position.z, position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SMEAR_FRAG = /* glsl */ `
uniform float uToppleRad;
uniform float uSpanRad;
uniform float uOpacity;
uniform float uLengthM;
varying vec2 vPosYZ;

void main() {
  if (uOpacity <= 0.01 || uSpanRad <= 0.01) discard;
  float r = length(vPosYZ);
  float rMin = uLengthM * 0.28;
  float rMax = uLengthM * 1.03;
  if (r < rMin || r > rMax) discard;
  float ang = atan(vPosYZ.x, max(1e-4, vPosYZ.y));
  float delta = uToppleRad - ang;
  if (delta < 0.0 || delta > uSpanRad) discard;
  float u = delta / max(1e-4, uSpanRad);
  float rNorm = (r - rMin) / max(1e-4, rMax - rMin);
  if (rNorm < 0.08 + u * 0.50) discard;
  float outerEnv = pow(max(1e-4, rNorm), 0.55) * smoothstep(1.0, 0.90, rNorm);
  float lead = pow(max(1e-4, 1.0 - u), 0.85);
  float s = clamp((lead * 0.78 + rNorm * 0.34) * outerEnv * 1.35, 0.0, 1.0);
  float stepped = floor(s * 4.0) / 4.0;
  if (stepped < 0.20) discard;
  vec3 cAmber = vec3(0.86, 0.50, 0.14);
  vec3 cGold  = vec3(0.96, 0.78, 0.30);
  vec3 cHot   = vec3(1.16, 1.06, 0.72);
  vec3 col = stepped > 0.70 ? cHot : stepped > 0.42 ? cGold : cAmber;
  float alpha = clamp((0.52 + stepped * 0.44) * uOpacity, 0.0, 0.94);
  gl_FragColor = vec4(col, alpha);
}
`

function createShaolinStaffTexture(): THREE.DataTexture {
  const w = 16
  const h = 64
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y += 1) {
    const v = y / (h - 1)
    const isEndFerrule = v < 0.13 || v > 0.85
    const isBand = (v > 0.13 && v < 0.17) || (v > 0.81 && v < 0.85) || (v > 0.45 && v < 0.49)
    const isTipRing = v > 0.94 || v < 0.05
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4
      const grain = ((x * 7 + y * 3) % 5 === 0 ? -10 : (x + y) % 4 === 0 ? 8 : 0)
      let r: number
      let g: number
      let b: number
      if (isTipRing) {
        r = 242; g = 216; b = 122
      } else if (isEndFerrule) {
        r = 218 + (grain >> 1); g = 166 + (grain >> 1); b = 64
      } else if (isBand) {
        r = 164; g = 104; b = 34
      } else {
        r = 148 + grain
        g = 86 + Math.round(grain * 0.6)
        b = 40 + Math.round(grain * 0.3)
      }
      data[idx] = Math.max(0, Math.min(242, r))
      data[idx + 1] = Math.max(0, Math.min(242, g))
      data[idx + 2] = Math.max(0, Math.min(242, b))
      data[idx + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

function createShaolinStaffGeometry(lengthM: number): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(0.062, 0.048, lengthM, 8, 8, false)
  geo.translate(0, lengthM * 0.5, 0)
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i)
    const v = y / Math.max(1e-4, lengthM)
    if (v > 0.84 || v < 0.13) {
      pos.setX(i, pos.getX(i) * 1.22)
      pos.setZ(i, pos.getZ(i) * 1.22)
    }
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  return geo
}

function createRadialSmearGeometry(lengthM: number): THREE.BufferGeometry {
  const s = lengthM * 1.04
  const geo = new THREE.BufferGeometry()
  const verts = new Float32Array([
    0, 0, 0,
    0, 0, s,
    0, s, s,
    0, 0, 0,
    0, s, s,
    0, s, 0,
  ])
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3))
  geo.computeBoundingSphere()
  return geo
}

function extractStraightenedViDaStaff(
  parsedRoot: THREE.Object3D,
  targetLengthM = PHONG_MA_STAFF_LENGTH_M,
): { readonly geometry: THREE.BufferGeometry; readonly texture: THREE.Texture | null } | null {
  parsedRoot.updateMatrixWorld(true)
  let foundMesh: THREE.Mesh | null = null
  parsedRoot.traverse((obj) => {
    if (!foundMesh && (obj as THREE.Mesh).isMesh) foundMesh = obj as THREE.Mesh
  })
  if (!foundMesh) return null
  const srcMesh = foundMesh as THREE.Mesh
  const geo = srcMesh.geometry.clone()
  geo.applyMatrix4(srcMesh.matrixWorld)
  geo.rotateZ(STAFF_AXIS_ALIGN_RAD)
  geo.computeBoundingBox()
  const box = geo.boundingBox
  if (!box) {
    geo.dispose()
    return null
  }
  const cx = (box.min.x + box.max.x) * 0.5
  const cz = (box.min.z + box.max.z) * 0.5
  geo.translate(-cx, -box.min.y, -cz)
  const rawH = Math.max(1e-4, box.max.y - box.min.y)
  const lenScale = targetLengthM / rawH
  geo.scale(lenScale * STAFF_THICKNESS_MULT, lenScale, lenScale * STAFF_THICKNESS_MULT)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()

  const rawMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material
  const stdMat = rawMat as THREE.MeshStandardMaterial | undefined
  const keptTex = stdMat?.map ?? null
  if (keptTex) {
    keptTex.colorSpace = THREE.SRGBColorSpace
    keptTex.needsUpdate = true
  }

  parsedRoot.traverse((obj) => {
    const m = obj as THREE.Mesh
    if (!m.isMesh) return
    m.geometry?.dispose()
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats) {
      if (!mat) continue
      const sm = mat as THREE.MeshStandardMaterial
      if (sm.map && sm.map !== keptTex) sm.map.dispose()
      sm.normalMap?.dispose()
      sm.roughnessMap?.dispose()
      sm.emissiveMap?.dispose()
      mat.dispose()
    }
  })
  return { geometry: geo, texture: keptTex }
}

export interface PhongMaTriangleSpawnSpec {
  readonly targetWx: number
  readonly targetY: number
  readonly targetWz: number
  readonly camYawRad: number
  readonly rotationRad: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly showSkill: boolean
  readonly showImpact: boolean
  readonly attackSpeedScale?: number
  readonly onImpulse?: (hitstopMs: number, shakePx: number) => void
}

export interface PhongMaStaffSnapshot {
  readonly baseWx: number
  readonly baseWz: number
  readonly targetWx: number
  readonly targetWz: number
  readonly angleRad: number
  readonly toppleRad: number
  readonly tipWorldX: number
  readonly tipWorldZ: number
  readonly usesViDaGlb: boolean
}

interface PhongMaStaffSlot {
  active: boolean
  delayRemainingSec: number
  elapsedSec: number
  standSec: number
  fallSec: number
  holdSec: number
  dissolveSec: number
  asScale: number
  baseWx: number
  baseY: number
  baseWz: number
  targetWx: number
  targetY: number
  targetWz: number
  angleRad: number
  inX: number
  inZ: number
  toppleRad: number
  rotationRad: number
  nightFactor: number
  groundHeightFn: (wx: number, wz: number) => number
  showImpact: boolean
  impactTriggered: boolean
  onImpulse?: (hitstopMs: number, shakePx: number) => void
  readonly pivotGroup: THREE.Group
  readonly toppleGroup: THREE.Group
  readonly staffMesh: THREE.Mesh
  readonly outlineMesh: THREE.Mesh
  readonly staffMat: THREE.ShaderMaterial
  readonly outlineMat: THREE.ShaderMaterial
  readonly smearMesh: THREE.Mesh
  readonly smearMat: THREE.ShaderMaterial
}

export class Ws3dVfxPhongMaStaffPool {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private readonly resolveUrl: (relPath: string) => string
  private readonly fallbackTex = createShaolinStaffTexture()
  private readonly fallbackGeo = createShaolinStaffGeometry(PHONG_MA_STAFF_LENGTH_M)
  private readonly smearGeo = createRadialSmearGeometry(PHONG_MA_STAFF_LENGTH_M)
  private readonly slots: PhongMaStaffSlot[] = []
  private glbGeo: THREE.BufferGeometry | null = null
  private glbTex: THREE.Texture | null = null
  private glbLoadStarted = false
  private groupCursor = 0
  private disposed = false

  constructor(
    flipbookPool: Ws3dVfxPixelFlipbookPool,
    pools: Ws3dVfxPools,
    resolveUrl: (relPath: string) => string = (relPath) => resolveWs3dAssetUrl(relPath),
  ) {
    this.root.name = 'WS3D_PhongMaTriangleStaffs'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.pools = pools
    this.resolveUrl = resolveUrl
    const flatGround = (): number => 0

    for (let i = 0; i < TOTAL_SLOTS; i += 1) {
      const pivotGroup = new THREE.Group()
      pivotGroup.visible = false
      pivotGroup.raycast = NOOP_RAYCAST

      const toppleGroup = new THREE.Group()
      toppleGroup.raycast = NOOP_RAYCAST

      const staffMat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: this.fallbackTex }, uOpacity: { value: 1 }, uImpactFlash: { value: 0 } },
        vertexShader: STAFF_VERT, fragmentShader: STAFF_FRAG,
        transparent: true, depthWrite: true, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })
      const staffMesh = new THREE.Mesh(this.fallbackGeo, staffMat)
      staffMesh.renderOrder = 21
      staffMesh.frustumCulled = false
      staffMesh.raycast = NOOP_RAYCAST
      staffMesh.rotation.y = 0.42 + (i % STAFFS_PER_GROUP) * 0.52

      const outlineMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 1 } },
        vertexShader: OUTLINE_VERT, fragmentShader: OUTLINE_FRAG,
        transparent: false, depthWrite: true, side: THREE.BackSide, toneMapped: false,
      })
      const outlineMesh = new THREE.Mesh(this.fallbackGeo, outlineMat)
      outlineMesh.renderOrder = 20
      outlineMesh.frustumCulled = false
      outlineMesh.raycast = NOOP_RAYCAST
      outlineMesh.rotation.y = staffMesh.rotation.y

      const smearMat = new THREE.ShaderMaterial({
        uniforms: {
          uToppleRad: { value: 0 },
          uSpanRad: { value: 0 },
          uOpacity: { value: 0 },
          uLengthM: { value: PHONG_MA_STAFF_LENGTH_M },
        },
        vertexShader: SMEAR_VERT, fragmentShader: SMEAR_FRAG,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })
      const smearMesh = new THREE.Mesh(this.smearGeo, smearMat)
      smearMesh.renderOrder = 22
      smearMesh.frustumCulled = false
      smearMesh.raycast = NOOP_RAYCAST
      smearMesh.visible = false

      toppleGroup.add(outlineMesh, staffMesh)
      pivotGroup.add(toppleGroup, smearMesh)
      this.root.add(pivotGroup)

      this.slots.push({
        active: false, delayRemainingSec: 0, elapsedSec: 0,
        standSec: 0.08, fallSec: 0.14, holdSec: 0.24, dissolveSec: 0.14, asScale: 1,
        baseWx: 0, baseY: 0, baseWz: 0, targetWx: 0, targetY: 0, targetWz: 0,
        angleRad: 0, inX: 0, inZ: 1, toppleRad: 0, rotationRad: 0, nightFactor: 0,
        groundHeightFn: flatGround, showImpact: true, impactTriggered: false,
        pivotGroup, toppleGroup, staffMesh, outlineMesh, staffMat, outlineMat, smearMesh, smearMat,
      })
    }
  }

  public applyViDaStaffRoot(parsedRoot: THREE.Object3D): boolean {
    if (this.disposed) return false
    const extracted = extractStraightenedViDaStaff(parsedRoot, PHONG_MA_STAFF_LENGTH_M)
    if (!extracted) return false
    this.glbGeo?.dispose()
    this.glbTex?.dispose()
    this.glbGeo = extracted.geometry
    this.glbTex = extracted.texture
    const activeTex = this.glbTex ?? this.fallbackTex
    for (const slot of this.slots) {
      slot.staffMesh.geometry = this.glbGeo
      slot.outlineMesh.geometry = this.glbGeo
      slot.staffMat.uniforms.uMap!.value = activeTex
    }
    return true
  }

  private ensureViDaStaffLoaded(): void {
    if (this.disposed || this.glbGeo || this.glbLoadStarted) return
    const fetchFn = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null
    if (!fetchFn) return
    const url = this.resolveUrl(VFX_VI_DA_STAFF_REL_PATH)
    if (typeof window === 'undefined' && !url.startsWith('http')) return
    this.glbLoadStarted = true
    const slashIdx = url.lastIndexOf('/')
    const resourcePath = slashIdx >= 0 ? url.slice(0, slashIdx + 1) : ''
    void (async () => {
      try {
        const res = await fetchFn(url)
        if (!res.ok || this.disposed) return
        const buf = await res.arrayBuffer()
        if (this.disposed || buf.byteLength === 0) return
        const loader = new GLTFLoader()
        loader.setMeshoptDecoder(MeshoptDecoder)
        const parsed = await parseGlbBuffer(loader, buf, resourcePath)
        if (!parsed) return
        if (this.disposed) {
          extractStraightenedViDaStaff(parsed)?.geometry.dispose()
          return
        }
        this.applyViDaStaffRoot(parsed)
      } catch {
        // Keep instant procedural fallback if asset fetch fails in offline/test environments.
      }
    })()
  }

  public spawnTriangle(spec: PhongMaTriangleSpawnSpec): void {
    if (this.disposed) return
    const asScale = Number.isFinite(spec.attackSpeedScale) && (spec.attackSpeedScale ?? 0) > 0
      ? Math.max(0.6, Math.min(2.0, spec.attackSpeedScale!))
      : 1
    if (spec.showImpact) this.flipbookPool.ensureLoaded(GROUND_HIT_FX_ID)
    if (!spec.showSkill) {
      if (spec.showImpact) {
        for (let i = 0; i < STAFFS_PER_GROUP; i += 1) {
          this.spawnCenterShockring(spec.targetWx, spec.targetY, spec.targetWz, spec.rotationRad + i * 0.8, spec.groundHeightFn, (TOPPLE_DELAYS_SEC[i]! * 0.7) / asScale, asScale)
        }
      }
      return
    }

    this.ensureViDaStaffLoaded()
    const baseIdx = (this.groupCursor++ % TRIANGLE_POOL_GROUPS) * STAFFS_PER_GROUP
    for (let i = 0; i < STAFFS_PER_GROUP; i += 1) {
      const slot = this.slots[baseIdx + i]!
      const ang = PHONG_MA_TRIANGLE_BASE_ANGLES_RAD[i]! - spec.camYawRad
      const sx = spec.targetWx + Math.cos(ang) * PHONG_MA_TRIANGLE_RADIUS_M
      const sz = spec.targetWz + Math.sin(ang) * PHONG_MA_TRIANGLE_RADIUS_M
      const sy = spec.groundHeightFn(sx, sz)
      const inX = -Math.cos(ang)
      const inZ = -Math.sin(ang)

      slot.active = true
      slot.delayRemainingSec = TOPPLE_DELAYS_SEC[i]! / asScale
      slot.elapsedSec = 0
      slot.asScale = asScale
      slot.standSec = 0.08 / asScale
      slot.fallSec = 0.14 / asScale
      slot.holdSec = 0.26 / asScale
      slot.dissolveSec = 0.14 / asScale
      slot.baseWx = sx
      slot.baseY = sy + 0.08
      slot.baseWz = sz
      slot.targetWx = spec.targetWx
      slot.targetY = spec.targetY
      slot.targetWz = spec.targetWz
      slot.angleRad = ang
      slot.inX = inX
      slot.inZ = inZ
      slot.toppleRad = 0
      slot.rotationRad = spec.rotationRad + i * 0.7
      slot.nightFactor = spec.nightFactor
      slot.groundHeightFn = spec.groundHeightFn
      slot.showImpact = spec.showImpact
      slot.impactTriggered = false
      slot.onImpulse = spec.onImpulse

      slot.pivotGroup.position.set(slot.baseWx, slot.baseY, slot.baseWz)
      slot.pivotGroup.rotation.set(0, Math.atan2(inX, inZ), 0, 'YXZ')
      slot.toppleGroup.rotation.set(0, 0, 0)
      slot.pivotGroup.visible = true
      this.syncSlotVisual(slot)
    }
  }

  private spawnCenterShockring(
    wx: number, wy: number, wz: number, yawRad: number,
    groundHeightFn: (x: number, z: number) => number, delaySec: number, asScale: number,
  ): void {
    this.flipbookPool.spawn({
      fxId: GROUND_HIT_FX_ID, wx, wy: wy + 0.08, wz,
      widthM: 2.65, heightM: 2.65, delaySec, ttlSec: 0.46 / asScale,
      orientation: 'ground_flat', groundYawRad: yawRad, groundHeightFn, groundLiftM: 0.08,
      opacity: 0.96, hdr: 0.96, renderOrder: 17,
    })
  }

  private syncSlotVisual(slot: PhongMaStaffSlot): void {
    const t = slot.elapsedSec
    const tFallEnd = slot.standSec + slot.fallSec
    const tHoldEnd = tFallEnd + slot.holdSec
    const tTotal = tHoldEnd + slot.dissolveSec

    let toppleRad = 0
    let smearSpan = 0
    let smearOpacity = 0
    let staffOpacity = 1
    let impactFlash = 0

    if (slot.delayRemainingSec > 0) {
      toppleRad = 0
      staffOpacity = 0.94
    } else if (t < slot.standSec) {
      const u = t / Math.max(0.01, slot.standSec)
      toppleRad = u * 0.08
    } else if (t < tFallEnd) {
      const u = Math.max(0, Math.min(1, (t - slot.standSec) / Math.max(0.01, slot.fallSec)))
      const easeIn = u * u * (0.4 + 0.6 * u)
      toppleRad = 0.08 + (Math.PI * 0.5 - 0.08) * easeIn
      smearSpan = Math.min(toppleRad, 0.35 + easeIn * 0.95)
      smearOpacity = 0.92
    } else if (t < tHoldEnd) {
      const u = Math.max(0, Math.min(1, (t - tFallEnd) / Math.max(0.01, slot.holdSec)))
      const bounce = u < 0.25 ? Math.sin((u / 0.25) * Math.PI) * 0.06 : 0
      toppleRad = Math.PI * 0.5 - bounce
      smearSpan = Math.max(0, 1.05 * (1 - u * 1.9))
      smearOpacity = Math.max(0, 0.78 * (1 - u * 1.8))
      impactFlash = Math.max(0, 1 - u * 3.0)
      if (!slot.impactTriggered) {
        slot.impactTriggered = true
        if (slot.showImpact) {
          this.spawnCenterShockring(slot.targetWx, slot.targetY, slot.targetWz, slot.rotationRad, slot.groundHeightFn, 0, slot.asScale)
        }
        this.pools.spawnImpactLight(slot.targetWx, slot.targetY + 0.25, slot.targetWz, 0xf2c258, 3.6, 0.88, slot.nightFactor)
        slot.onImpulse?.(16, 2.2)
      }
    } else {
      const u = Math.max(0, Math.min(1, (t - tHoldEnd) / Math.max(0.01, slot.dissolveSec)))
      toppleRad = Math.PI * 0.5
      staffOpacity = Math.max(0, 1 - u)
    }

    slot.toppleRad = toppleRad
    slot.toppleGroup.rotation.set(toppleRad, 0, 0)
    slot.staffMat.uniforms.uOpacity!.value = staffOpacity
    slot.staffMat.uniforms.uImpactFlash!.value = impactFlash
    slot.outlineMat.uniforms.uOpacity!.value = staffOpacity
    slot.smearMesh.visible = smearOpacity > 0.02 && smearSpan > 0.02
    slot.smearMat.uniforms.uToppleRad!.value = toppleRad
    slot.smearMat.uniforms.uSpanRad!.value = smearSpan
    slot.smearMat.uniforms.uOpacity!.value = smearOpacity
    slot.pivotGroup.visible = t < tTotal
  }

  public update(dtSec: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      if (slot.delayRemainingSec > 0) {
        if (dt > slot.delayRemainingSec) {
          slot.elapsedSec += dt - slot.delayRemainingSec
          slot.delayRemainingSec = 0
        } else {
          slot.delayRemainingSec -= dt
        }
      } else {
        slot.elapsedSec += dt
      }
      const tTotal = slot.standSec + slot.fallSec + slot.holdSec + slot.dissolveSec
      if (slot.elapsedSec >= tTotal) {
        slot.active = false
        slot.pivotGroup.visible = false
        slot.smearMesh.visible = false
        continue
      }
      this.syncSlotVisual(slot)
    }
  }

  public getActiveCount(): number {
    let n = 0
    for (const s of this.slots) if (s.active) n += 1
    return n
  }

  public getActiveStaffSnapshots(): readonly PhongMaStaffSnapshot[] {
    const out: PhongMaStaffSnapshot[] = []
    for (const s of this.slots) {
      if (!s.active) continue
      const horizReach = Math.sin(s.toppleRad) * PHONG_MA_STAFF_LENGTH_M
      out.push({
        baseWx: s.baseWx,
        baseWz: s.baseWz,
        targetWx: s.targetWx,
        targetWz: s.targetWz,
        angleRad: s.angleRad,
        toppleRad: s.toppleRad,
        tipWorldX: s.baseWx + s.inX * horizReach,
        tipWorldZ: s.baseWz + s.inZ * horizReach,
        usesViDaGlb: this.glbGeo !== null,
      })
    }
    return out
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.fallbackGeo.dispose()
    this.smearGeo.dispose()
    this.fallbackTex.dispose()
    this.glbGeo?.dispose()
    this.glbTex?.dispose()
    this.glbGeo = null
    this.glbTex = null
    for (const s of this.slots) {
      s.staffMat.dispose()
      s.outlineMat.dispose()
      s.smearMat.dispose()
    }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
