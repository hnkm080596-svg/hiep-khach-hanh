// Zero-GC WebGL2 camera-facing extruded shader ribbon for Nhieu Nhu Chi Kiem
// (than_mon_thap_tam_kiem): progressive brush draw -> silk-steel sine vibration
// -> exact razor-straight snap at contactDelayMs with 55ms HDR 1.85 flash.
// Follows ws3d-vfx-shader-craft: DynamicDrawUsage, fwidth AA (no-MSAA HalfFloatType),
// toneMapped: false, NormalBlending dark sumi-e outline, zero tonemapping/colorspace includes.

import * as THREE from 'three'

const NOOP_RAYCAST = (): void => undefined
const POOL_SIZE = 8
const SEGMENTS = 32
const VERTS_PER_SLOT = (SEGMENTS + 1) * 2
const BASE_HALF_WIDTH_M = 0.072
const SNAP_SETTLE_SEC = 0.022
const SNAP_FLASH_SEC = 0.055

const SINE_SLASH_VERT = /* glsl */ `
attribute vec3 aTangent;
attribute float aSide;
attribute float aU;
attribute float aDistM;

uniform float uHalfWidthM;
uniform float uDrawHead;
uniform float uSnapTighten;

varying float vU;
varying float vCross;
varying float vDistM;

void main() {
  vU = aU;
  vCross = aSide;
  vDistM = aDistM;

  vec3 camDir = normalize(cameraPosition - position);
  vec3 tang = normalize(aTangent);
  vec3 sideDir = cross(camDir, tang);
  if (length(sideDir) < 0.0001) {
    sideDir = vec3(0.0, 1.0, 0.0);
  } else {
    sideDir = normalize(sideDir);
  }

  // Taper both tail and leading brush tip cleanly (strict edge0 < edge1 for GLSL ES 3.00).
  float tipEdge0 = max(0.0, uDrawHead - 0.12);
  float tipEdge1 = max(tipEdge0 + 0.02, min(1.0, uDrawHead + 0.02));
  float tipTaper = smoothstep(0.0, 0.10, aU) * (1.0 - smoothstep(tipEdge0, tipEdge1, aU));
  float widthProfile = mix(0.36, 1.0, tipTaper) * mix(1.0, 0.68, uSnapTighten);
  vec3 worldPos = position + sideDir * (aSide * uHalfWidthM * widthProfile);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
}
`

const SINE_SLASH_FRAG = /* glsl */ `
uniform float uDrawHead;
uniform float uOpacity;
uniform float uHdrCore;
uniform float uDissolve;
uniform vec3 uInkColor;
uniform vec3 uCoreColor;
uniform vec3 uTipColor;

varying float vU;
varying float vCross;
varying float vDistM;

void main() {
  if (vU > uDrawHead) discard;

  float absC = abs(vCross);
  float aa = clamp(fwidth(vCross) * 1.25, 0.04, 0.34);
  float outerMask = 1.0 - smoothstep(max(0.0, 1.0 - aa), 1.0 + aa * 0.25, absC);
  if (outerMask <= 0.01) discard;

  // Crisp dark sumi-e ink outline framing the bright silk-steel inner filament.
  float coreEdge0 = max(0.0, 0.42 - aa);
  float coreEdge1 = max(coreEdge0 + 0.04, 0.58 + aa);
  float coreMask = 1.0 - smoothstep(coreEdge0, coreEdge1, absC);
  float tipGlow0 = max(0.0, uDrawHead - 0.16);
  float tipGlow1 = max(tipGlow0 + 0.02, uDrawHead);
  float tipGlow = smoothstep(tipGlow0, tipGlow1, vU) * step(uDrawHead, 0.995);

  // Subtle ink-grain dissolve along arc-length during post-snap fade.
  float grain = fract(sin(vDistM * 37.3 + vCross * 19.7) * 43758.5453);
  if (uDissolve > 0.01 && grain < uDissolve * (0.45 + 0.55 * absC)) discard;

  vec3 baseCol = mix(uInkColor, mix(uCoreColor, uTipColor, tipGlow * 0.65) * uHdrCore, coreMask);
  float alpha = outerMask * uOpacity * (1.0 - uDissolve * 0.85);
  if (alpha <= 0.01) discard;
  gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 1.0));
}
`

interface SineSlashSlot {
  readonly mesh: THREE.Mesh
  readonly geo: THREE.BufferGeometry
  readonly mat: THREE.ShaderMaterial
  readonly posArr: Float32Array
  readonly tanArr: Float32Array
  active: boolean
  elapsedSec: number
  snapSec: number
  totalSec: number
  asScale: number
  startX: number
  startY: number
  startZ: number
  endX: number
  endY: number
  endZ: number
  perpX: number
  perpY: number
  perpZ: number
  flipSign: number
}

export interface SpawnVoDangSineSlashInput {
  readonly startWx: number
  readonly startY: number
  readonly startWz: number
  readonly endWx: number
  readonly endY: number
  readonly endWz: number
  readonly snapSec: number
  readonly attackSpeedScale: number
  readonly flipSign: number
  readonly slantAngleRad?: number
  readonly strikeDirX?: number
  readonly strikeDirZ?: number
}

function createRibbonSlot(): SineSlashSlot {
  const geo = new THREE.BufferGeometry()
  const posArr = new Float32Array(VERTS_PER_SLOT * 3)
  const tanArr = new Float32Array(VERTS_PER_SLOT * 3)
  const sideArr = new Float32Array(VERTS_PER_SLOT)
  const uArr = new Float32Array(VERTS_PER_SLOT)
  const distArr = new Float32Array(VERTS_PER_SLOT)
  const indices: number[] = []

  for (let i = 0; i <= SEGMENTS; i += 1) {
    const u = i / SEGMENTS
    const v0 = i * 2
    const v1 = v0 + 1
    sideArr[v0] = -1
    sideArr[v1] = 1
    uArr[v0] = u
    uArr[v1] = u
    distArr[v0] = u
    distArr[v1] = u
    if (i < SEGMENTS) {
      indices.push(v0, v1, v0 + 2, v1, v1 + 2, v0 + 2)
    }
  }

  const posAttr = new THREE.BufferAttribute(posArr, 3).setUsage(THREE.DynamicDrawUsage)
  const tanAttr = new THREE.BufferAttribute(tanArr, 3).setUsage(THREE.DynamicDrawUsage)
  const distAttr = new THREE.BufferAttribute(distArr, 1).setUsage(THREE.DynamicDrawUsage)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('aTangent', tanAttr)
  geo.setAttribute('aSide', new THREE.BufferAttribute(sideArr, 1))
  geo.setAttribute('aU', new THREE.BufferAttribute(uArr, 1))
  geo.setAttribute('aDistM', distAttr)
  geo.setIndex(indices)

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHalfWidthM: { value: BASE_HALF_WIDTH_M },
      uDrawHead: { value: 0.05 },
      uSnapTighten: { value: 0 },
      uOpacity: { value: 0.98 },
      uHdrCore: { value: 0.98 },
      uDissolve: { value: 0 },
      uInkColor: { value: new THREE.Color('#0e1522') },
      uCoreColor: { value: new THREE.Color('#c8f0ff') },
      uTipColor: { value: new THREE.Color('#eef9ff') },
    },
    vertexShader: SINE_SLASH_VERT,
    fragmentShader: SINE_SLASH_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 23
  mesh.raycast = NOOP_RAYCAST

  return {
    mesh, geo, mat, posArr, tanArr,
    active: false, elapsedSec: 0, snapSec: 0.333, totalSec: 0.523, asScale: 1,
    startX: 0, startY: 0, startZ: 0, endX: 1, endY: 0, endZ: 0,
    perpX: 0, perpY: 1, perpZ: 0, flipSign: 1,
  }
}

export class Ws3dVfxVoDangSineSlashPool {
  public readonly root = new THREE.Group()
  private readonly slots: SineSlashSlot[] = []
  private readonly sampleX = new Float32Array(SEGMENTS + 1)
  private readonly sampleY = new Float32Array(SEGMENTS + 1)
  private readonly sampleZ = new Float32Array(SEGMENTS + 1)
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_VoDangSineSlashPool'
    this.root.raycast = NOOP_RAYCAST
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const slot = createRibbonSlot()
      this.slots.push(slot)
      this.root.add(slot.mesh)
    }
  }

  public spawn(input: SpawnVoDangSineSlashInput): void {
    if (this.disposed) return
    let slot = this.slots.find((s) => !s.active) ?? null
    if (!slot) {
      slot = this.slots.reduce((best, s) => (s.elapsedSec > best.elapsedSec ? s : best), this.slots[0]!)
    }
    const asScale = Math.max(0.6, Math.min(2.0, Number.isFinite(input.attackSpeedScale) ? input.attackSpeedScale : 1))
    const snapSec = Math.max(0.08, Math.min(0.8, Number.isFinite(input.snapSec) ? input.snapSec : 0.333 / asScale))
    const dx = input.endWx - input.startWx
    const dy = input.endY - input.startY
    const dz = input.endWz - input.startWz
    const len3 = Math.max(0.1, Math.hypot(dx, dy, dz))
    const tx = dx / len3
    const ty = dy / len3
    const tz = dz / len3

    let perpX: number
    let perpY: number
    let perpZ: number
    if (input.strikeDirX !== undefined && input.strikeDirZ !== undefined) {
      const sLen = Math.hypot(input.strikeDirX, input.strikeDirZ)
      const fx = sLen > 1e-4 ? input.strikeDirX / sLen : 1
      const fz = sLen > 1e-4 ? input.strikeDirZ / sLen : 0
      // Orthonormal cross(chordTangent, strikeForward) keeps sine wave crisp at any slant angle.
      const cx = ty * fz
      const cy = tz * fx - tx * fz
      const cz = -ty * fx
      const cLen = Math.hypot(cx, cy, cz)
      if (cLen > 1e-4) {
        perpX = cx / cLen
        perpY = cy / cLen
        perpZ = cz / cLen
      } else {
        perpX = 0
        perpY = 1
        perpZ = 0
      }
    } else {
      // Fallback tilted sword-plane perpendicular when caller omits strike forward axis.
      const lenXZ = Math.max(0.1, Math.hypot(dx, dz))
      const sideX = -dz / lenXZ
      const sideZ = dx / lenXZ
      const tiltSide = 0.58
      const tiltUp = 0.815
      perpX = sideX * tiltSide
      perpY = tiltUp
      perpZ = sideZ * tiltSide
    }

    slot.active = true
    slot.elapsedSec = 0
    slot.snapSec = snapSec
    slot.asScale = asScale
    slot.totalSec = snapSec + 0.19 / asScale
    slot.startX = input.startWx
    slot.startY = input.startY
    slot.startZ = input.startWz
    slot.endX = input.endWx
    slot.endY = input.endY
    slot.endZ = input.endWz
    slot.perpX = perpX
    slot.perpY = perpY
    slot.perpZ = perpZ
    slot.flipSign = input.flipSign >= 0 ? 1 : -1
    slot.mesh.visible = true
    this.updateSlotGeometry(slot)
  }

  private updateSlotGeometry(slot: SineSlashSlot): void {
    const t = slot.elapsedSec
    const snapSec = slot.snapSec
    const drawEndSec = Math.max(0.04, 0.44 * snapSec)

    let drawHead = 1
    let ampM = 0
    let snapTighten = 0
    let hdrCore = 0.98
    let dissolve = 0
    let opacity = 0.98

    if (t < drawEndSec) {
      const uDraw = Math.max(0, Math.min(1, t / drawEndSec))
      drawHead = Math.max(0.06, 1 - (1 - uDraw) * (1 - uDraw))
      ampM = 0.085 * Math.sin(uDraw * Math.PI * 0.5)
    } else if (t < snapSec) {
      const vibU = Math.max(0, Math.min(1, (t - drawEndSec) / Math.max(0.02, snapSec - drawEndSec)))
      const vibEnv = Math.sin(Math.min(1, vibU * 1.35) * Math.PI * 0.5)
      drawHead = 1
      ampM = 0.28 * vibEnv
      hdrCore = 1.02 + 0.1 * vibEnv
    } else {
      const post = t - snapSec
      const postDur = Math.max(0.06, slot.totalSec - snapSec)
      const settle = Math.max(0, Math.min(1, post / SNAP_SETTLE_SEC))
      drawHead = 1
      ampM = 0.28 * (1 - settle)
      snapTighten = settle
      hdrCore = post <= SNAP_FLASH_SEC ? 1.85 : 0.94
      const fadeU = Math.max(0, Math.min(1, (post - SNAP_FLASH_SEC) / Math.max(0.04, postDur - SNAP_FLASH_SEC)))
      dissolve = fadeU * fadeU
      opacity = 0.98 * (1 - fadeU * 0.65)
    }

    const freq = Math.PI * 4.0
    const phase = t * 26.0
    const distAttr = slot.geo.getAttribute('aDistM') as THREE.BufferAttribute
    const distArr = distAttr.array as Float32Array
    let accumDist = 0

    for (let i = 0; i <= SEGMENTS; i += 1) {
      const u = i / SEGMENTS
      const bx = slot.startX + (slot.endX - slot.startX) * u
      const by = slot.startY + (slot.endY - slot.startY) * u
      const bz = slot.startZ + (slot.endZ - slot.startZ) * u
      const envPin = Math.sin(u * Math.PI)
      const disp = Math.sin(u * freq - phase) * ampM * envPin * slot.flipSign
      const px = bx + slot.perpX * disp
      const py = by + slot.perpY * disp
      const pz = bz + slot.perpZ * disp
      this.sampleX[i] = px
      this.sampleY[i] = py
      this.sampleZ[i] = pz
      if (i > 0) {
        accumDist += Math.hypot(px - this.sampleX[i - 1]!, py - this.sampleY[i - 1]!, pz - this.sampleZ[i - 1]!)
      }
      distArr[i * 2] = accumDist
      distArr[i * 2 + 1] = accumDist
    }

    for (let i = 0; i <= SEGMENTS; i += 1) {
      const prev = Math.max(0, i - 1)
      const next = Math.min(SEGMENTS, i + 1)
      let tx = this.sampleX[next]! - this.sampleX[prev]!
      let ty = this.sampleY[next]! - this.sampleY[prev]!
      let tz = this.sampleZ[next]! - this.sampleZ[prev]!
      const tLen = Math.hypot(tx, ty, tz)
      if (tLen > 1e-5) { tx /= tLen; ty /= tLen; tz /= tLen } else { tx = 1; ty = 0; tz = 0 }
      const px = this.sampleX[i]!; const py = this.sampleY[i]!; const pz = this.sampleZ[i]!
      const off0 = i * 6
      slot.posArr[off0] = px; slot.posArr[off0 + 1] = py; slot.posArr[off0 + 2] = pz
      slot.posArr[off0 + 3] = px; slot.posArr[off0 + 4] = py; slot.posArr[off0 + 5] = pz
      slot.tanArr[off0] = tx; slot.tanArr[off0 + 1] = ty; slot.tanArr[off0 + 2] = tz
      slot.tanArr[off0 + 3] = tx; slot.tanArr[off0 + 4] = ty; slot.tanArr[off0 + 5] = tz
    }

    ;(slot.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true
    ;(slot.geo.getAttribute('aTangent') as THREE.BufferAttribute).needsUpdate = true
    distAttr.needsUpdate = true

    const u = slot.mat.uniforms
    u.uHalfWidthM!.value = BASE_HALF_WIDTH_M
    u.uDrawHead!.value = drawHead
    u.uSnapTighten!.value = snapTighten
    u.uOpacity!.value = opacity
    u.uHdrCore!.value = hdrCore
    u.uDissolve!.value = dissolve
  }

  public update(dtSec: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      slot.elapsedSec += dt
      if (slot.elapsedSec >= slot.totalSec) {
        slot.active = false
        slot.mesh.visible = false
        continue
      }
      this.updateSlotGeometry(slot)
    }
  }

  public getActiveCount(): number {
    let count = 0
    for (const s of this.slots) if (s.active) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const slot of this.slots) {
      slot.geo.dispose()
      slot.mat.dispose()
    }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
