// Zero-GC permanent Hero body aura controller (WD Luu Van Ho Than Khi, bodyAuraKind === 'luu_van_cloud_ribbons').
// Renders 2 airy +/-14 deg tilted open-cylinder Daoist cloud-silk ribbons at waist height (0 floor ring)
// with NormalBlending contrast and Ward-ratio opacity/thickness + 0.35s Vital-pop pulse modulation.

import * as THREE from 'three'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'

const NOOP_RAYCAST = (): void => undefined
const DEG2RAD = Math.PI / 180
const TWO_PI = Math.PI * 2
const WARD_FULL_MAX_HP_RATIO = 0.22
const WARD_PULSE_DURATION_SEC = 0.35
const FULL_WARD_OPACITY = 0.88
const BROKEN_WARD_OPACITY = 0.25
const MIN_SHIELDED_OPACITY = 0.42
const FULL_WARD_THICKNESS = 1.0
const BROKEN_WARD_THICKNESS = 0.52
const MOTE_COUNT = 4

const RIBBON_VERT = /* glsl */ `
uniform float uTime;
uniform float uWaveSign;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 pos = position;
  float edgeLock = sin(uv.x * 3.14159265);
  pos.y += sin(uv.x * 6.2831853 + uTime * 2.4 * uWaveSign) * 0.022 * edgeLock;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`

const RIBBON_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uScrollSpeed;
uniform float uOpacity;
uniform float uPulse01;
uniform vec3 uJadeEdge;
uniform vec3 uSheenCore;
uniform vec3 uPulseGold;
varying vec2 vUv;
void main() {
  float endFeather = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float bandFeather = pow(max(0.0, sin(vUv.y * 3.14159265)), 0.85);
  vec2 scrollUv = vec2(fract(vUv.x * 1.25 + uTime * uScrollSpeed), vUv.y);
  vec4 tex = uHasMap > 0.5 ? texture2D(uMap, scrollUv) : vec4(0.88, 0.98, 0.96, 0.78);
  float silkMask = uHasMap > 0.5 ? tex.a : (0.55 + 0.35 * sin(scrollUv.x * 6.2831853));
  float innerSheen = pow(max(0.0, sin(vUv.y * 3.14159265)), 1.85);
  float alpha = clamp(endFeather * bandFeather * mix(0.32, 1.0, silkMask) * uOpacity, 0.0, 0.98);
  if (alpha < 0.008) discard;
  vec3 baseRgb = mix(uJadeEdge, uSheenCore, clamp(innerSheen * 0.82 + tex.g * 0.24, 0.0, 1.0));
  vec3 rgb = mix(baseRgb, uPulseGold, uPulse01 * 0.58) * (1.0 + uPulse01 * 0.18);
  gl_FragColor = vec4(rgb, alpha);
}`

interface HelicalRibbonParams {
  readonly radiusM: number
  readonly arcSpanRad: number
  readonly yStartM: number
  readonly yEndM: number
  readonly waveAmpM: number
  readonly ribbonHeightM: number
}

interface CloudMoteSlot {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  readonly baseAngleRad: number
  readonly baseYM: number
  readonly radiusM: number
  readonly phaseOffset: number
}

function createHelicalCloudRibbonGeometry(params: HelicalRibbonParams): THREE.BufferGeometry {
  const uSegs = 40
  const vSegs = 4
  const stride = vSegs + 1
  const positions = new Float32Array((uSegs + 1) * stride * 3)
  const uvs = new Float32Array((uSegs + 1) * stride * 2)
  const indices: number[] = []

  let vIdx = 0
  let uvIdx = 0
  for (let iu = 0; iu <= uSegs; iu += 1) {
    const u = iu / uSegs
    const ang = (u - 0.5) * params.arcSpanRad
    const x = Math.sin(ang) * params.radiusM
    const z = Math.cos(ang) * params.radiusM
    const yc = params.yStartM + (params.yEndM - params.yStartM) * u + Math.sin(u * TWO_PI) * params.waveAmpM
    const taper = 0.28 + 0.72 * Math.sin(u * Math.PI)
    const hLocal = params.ribbonHeightM * taper

    for (let iv = 0; iv <= vSegs; iv += 1) {
      const v = iv / vSegs
      positions[vIdx++] = x
      positions[vIdx++] = yc + (v - 0.5) * hLocal
      positions[vIdx++] = z
      uvs[uvIdx++] = u
      uvs[uvIdx++] = 1 - v
    }
  }

  for (let iu = 0; iu < uSegs; iu += 1) {
    for (let iv = 0; iv < vSegs; iv += 1) {
      const a = iu * stride + iv
      const b = (iu + 1) * stride + iv
      const c = (iu + 1) * stride + (iv + 1)
      const d = iu * stride + (iv + 1)
      indices.push(a, b, d, b, c, d)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function createRibbonMaterial(fallbackTex: THREE.Texture, scrollSpeed: number, waveSign: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uTime: { value: 0 },
      uScrollSpeed: { value: scrollSpeed },
      uWaveSign: { value: waveSign },
      uOpacity: { value: 0 },
      uPulse01: { value: 0 },
      uJadeEdge: { value: new THREE.Color(0x3ba89e) },
      uSheenCore: { value: new THREE.Color(0xf4fffd) },
      uPulseGold: { value: new THREE.Color(0xfff2b2) },
    },
    vertexShader: RIBBON_VERT,
    fragmentShader: RIBBON_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
}

export interface Ws3dBodyAuraSyncInput {
  readonly dtSec: number
  readonly heroWx: number
  readonly heroY: number
  readonly heroWz: number
  readonly camYawRad: number
  readonly bodyAuraKind: string | null | undefined
  readonly ward: number
  readonly maxHp: number
  readonly alive: boolean
  readonly vanished: boolean
}

export class Ws3dBodyAuraController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly pivotA = new THREE.Group()
  private readonly pivotB = new THREE.Group()
  private readonly geoA: THREE.BufferGeometry
  private readonly geoB: THREE.BufferGeometry
  private readonly matA: THREE.ShaderMaterial
  private readonly matB: THREE.ShaderMaterial
  private readonly meshA: THREE.Mesh
  private readonly meshB: THREE.Mesh
  private readonly moteGeo = new THREE.PlaneGeometry(0.11, 0.11)
  private readonly motes: CloudMoteSlot[] = []
  private activeKind: string | null = null
  private elapsedSec = 0
  private fade01 = 0
  private smoothedWardRatio = 1
  private hasSampledWard = false
  private lastWard = 0
  private pulseRemainingSec = 0
  private currentOpacity = 0
  private currentThickness = 1
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_BodyAuraLuuVan'
    this.root.visible = false
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank

    const fallback = assetBank.getFallbackTexture()
    // Ribbon A: +14 deg waist cloud silk (y = 0.90m..1.14m, r = 0.74m).
    this.geoA = createHelicalCloudRibbonGeometry({
      radiusM: 0.74, arcSpanRad: Math.PI * 1.32, yStartM: 0.96, yEndM: 1.08, waveAmpM: 0.032, ribbonHeightM: 0.22,
    })
    this.matA = createRibbonMaterial(fallback, 0.34, 1)
    this.meshA = new THREE.Mesh(this.geoA, this.matA)
    this.meshA.renderOrder = 24
    this.meshA.frustumCulled = false
    this.meshA.raycast = NOOP_RAYCAST
    this.pivotA.rotation.set(4 * DEG2RAD, 0, 14 * DEG2RAD)
    this.pivotA.add(this.meshA)

    // Ribbon B: -14 deg counter-flowing waist cloud silk (y = 0.92m..1.18m, r = 0.80m).
    this.geoB = createHelicalCloudRibbonGeometry({
      radiusM: 0.80, arcSpanRad: Math.PI * 1.32, yStartM: 1.10, yEndM: 0.98, waveAmpM: -0.032, ribbonHeightM: 0.20,
    })
    this.matB = createRibbonMaterial(fallback, -0.29, -1)
    this.meshB = new THREE.Mesh(this.geoB, this.matB)
    this.meshB.rotation.y = Math.PI
    this.meshB.renderOrder = 24
    this.meshB.frustumCulled = false
    this.meshB.raycast = NOOP_RAYCAST
    this.pivotB.rotation.set(-4 * DEG2RAD, 0, -14 * DEG2RAD)
    this.pivotB.add(this.meshB)

    this.root.add(this.pivotA, this.pivotB)

    for (let i = 0; i < MOTE_COUNT; i += 1) {
      const material = new THREE.MeshBasicMaterial({
        map: fallback, color: i % 2 === 0 ? 0x8ef5ea : 0xf4fffd, transparent: true, opacity: 0,
        depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.NormalBlending, toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.moteGeo, material)
      mesh.renderOrder = 24; mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.motes.push({
        mesh, material, baseAngleRad: (i / MOTE_COUNT) * TWO_PI + 0.35,
        baseYM: i < 2 ? 0.94 : 1.12, radiusM: i < 2 ? 0.76 : 0.81, phaseOffset: i * 0.25,
      })
    }
  }

  public update(input: Ws3dBodyAuraSyncInput): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt
    const kind = input.bodyAuraKind === 'luu_van_cloud_ribbons' || input.bodyAuraKind === 'di_hoa_lotus_shield'
      ? input.bodyAuraKind
      : null
    const active = input.alive && !input.vanished && kind !== null
    if (kind) this.activeKind = kind
    this.fade01 = active ? Math.min(1, this.fade01 + dt * 5.5) : Math.max(0, this.fade01 - dt * 5.5)
    if (!active && this.fade01 <= 0.005) {
      this.root.visible = false; this.activeKind = null; this.hasSampledWard = false
      this.pulseRemainingSec = 0; this.currentOpacity = 0
      return
    }

    const isGoldenQiShimmer = this.activeKind === 'di_hoa_lotus_shield'
    this.stepEnvelope(dt, active, isGoldenQiShimmer, input.ward, input.maxHp)
    this.root.visible = this.currentOpacity > 0.01
    if (!this.root.visible) return
    this.root.position.set(input.heroWx, input.heroY, input.heroWz)

    const pulse01 = this.pulseRemainingSec > 0 ? this.pulseRemainingSec / WARD_PULSE_DURATION_SEC : 0
    this.syncRibbons(isGoldenQiShimmer, pulse01)
    this.syncMotes(input.camYawRad, pulse01, isGoldenQiShimmer)
  }

  private stepEnvelope(dt: number, active: boolean, isGoldenQiShimmer: boolean, ward: number, maxHp: number): void {
    const safeWard = Math.max(0, ward)
    const targetRatio = isGoldenQiShimmer ? 0.58 : (safeWard <= 0 ? 0 : Math.max(0, Math.min(1, safeWard / Math.max(1, maxHp * WARD_FULL_MAX_HP_RATIO))))
    if (!this.hasSampledWard) {
      this.smoothedWardRatio = targetRatio; this.lastWard = safeWard; this.hasSampledWard = true
    } else {
      if (active && safeWard > this.lastWard + 0.5) this.pulseRemainingSec = WARD_PULSE_DURATION_SEC
      this.lastWard = safeWard
      this.smoothedWardRatio += (targetRatio - this.smoothedWardRatio) * Math.min(1, dt * 14)
    }
    this.pulseRemainingSec = Math.max(0, this.pulseRemainingSec - dt)
    const pulse01 = this.pulseRemainingSec > 0 ? this.pulseRemainingSec / WARD_PULSE_DURATION_SEC : 0
    const baseOpacity = isGoldenQiShimmer
      ? 0.48
      : safeWard <= 0 && this.smoothedWardRatio < 0.04
        ? BROKEN_WARD_OPACITY
        : BROKEN_WARD_OPACITY + (MIN_SHIELDED_OPACITY - BROKEN_WARD_OPACITY) * Math.min(1, this.smoothedWardRatio * 4)
          + (FULL_WARD_OPACITY - MIN_SHIELDED_OPACITY) * this.smoothedWardRatio
    const breath = 0.97 + 0.03 * Math.sin(this.elapsedSec * 2.8)
    this.currentOpacity = Math.min(0.98, (baseOpacity * breath + 0.22 * pulse01) * this.fade01)
    this.currentThickness = (BROKEN_WARD_THICKNESS + (FULL_WARD_THICKNESS - BROKEN_WARD_THICKNESS) * this.smoothedWardRatio) * (1 + 0.24 * pulse01)
  }

  private syncRibbons(isGoldenQiShimmer: boolean, pulse01: number): void {
    const ribbonTex = this.assetBank.getTexture('tex_vd_luu_van_ribbon').texture
    const hasRealRibbonTex = !(ribbonTex instanceof THREE.DataTexture) ? 1 : 0
    for (const mat of [this.matA, this.matB]) {
      mat.uniforms.uMap!.value = ribbonTex
      mat.uniforms.uHasMap!.value = hasRealRibbonTex
      mat.uniforms.uTime!.value = this.elapsedSec
      mat.uniforms.uOpacity!.value = this.currentOpacity
      mat.uniforms.uPulse01!.value = pulse01
      ;(mat.uniforms.uJadeEdge!.value as THREE.Color).setHex(isGoldenQiShimmer ? 0xd9a84e : 0x3ba89e)
      ;(mat.uniforms.uSheenCore!.value as THREE.Color).setHex(isGoldenQiShimmer ? 0xfff6d6 : 0xf4fffd)
      ;(mat.uniforms.uPulseGold!.value as THREE.Color).setHex(isGoldenQiShimmer ? 0xffe49c : 0xfff2b2)
    }
    this.meshA.rotation.y = this.elapsedSec * 0.92
    this.meshB.rotation.y = Math.PI - this.elapsedSec * 0.78
    this.meshA.position.set(0, (1 - this.currentThickness) * 1.02 + Math.sin(this.elapsedSec * 2.2) * 0.018, 0)
    this.meshB.position.set(0, (1 - this.currentThickness) * 1.04 - Math.sin(this.elapsedSec * 2.2) * 0.018, 0)
    this.meshA.scale.set(1, this.currentThickness, 1)
    this.meshB.scale.set(1, this.currentThickness, 1)
  }

  private syncMotes(camYawRad: number, pulse01: number, isGoldenQiShimmer: boolean): void {
    const glowTex = this.assetBank.getTexture('tex_util_radial_glow').texture
    const moteTex = !(glowTex instanceof THREE.DataTexture) ? glowTex : this.assetBank.getFallbackTexture()
    for (let i = 0; i < this.motes.length; i += 1) {
      const m = this.motes[i]!
      swapWs3dMaterialMap(m.material, moteTex)
      m.material.color.setHex(isGoldenQiShimmer ? (i % 2 === 0 ? 0xffe49c : 0xfff5cc) : (i % 2 === 0 ? 0x8ef5ea : 0xf4fffd))
      const ang = m.baseAngleRad + this.elapsedSec * 1.05
      const y = m.baseYM + 0.035 * Math.sin(this.elapsedSec * 2.8 + m.phaseOffset * TWO_PI)
      m.mesh.position.set(Math.sin(ang) * m.radiusM, y, Math.cos(ang) * m.radiusM)
      m.mesh.rotation.set(0, camYawRad, 0)
      m.mesh.scale.setScalar(0.75 + 0.35 * this.smoothedWardRatio + 0.35 * pulse01)
      m.material.opacity = this.currentOpacity * 0.68
    }
  }

  public isActive(): boolean { return this.root.visible && this.fade01 > 0.01 }
  public getActiveCount(): number { return this.isActive() ? 2 : 0 }
  public getActiveBodyAuraKind(): string | null { return this.isActive() ? this.activeKind : null }
  public getActiveLotusPetalCount(): number { return 0 }
  public getCurrentOpacity(): number { return this.currentOpacity }
  public getCurrentThicknessScale(): number { return this.currentThickness }
  public getPulseRemainingSec(): number { return this.pulseRemainingSec }
  public getFloorRingCount(): number { return 0 }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.geoA.dispose(); this.geoB.dispose(); this.matA.dispose(); this.matB.dispose()
    this.moteGeo.dispose()
    for (const m of this.motes) m.material.dispose()
    this.motes.length = 0
    this.root.parent?.remove(this.root)
  }
}
