// Persistent terrain-conformed Cuu Cung Do (Nine Palaces Lo Shu) ground formation for Lang Ba Vi Bo.
// Wave 5B: 50% WYSIWYG compact diameter (palaceRadiusM=1.2 -> diamM=2.4m), strictly 2-color Pure
// Sumi-e Black (#0c0f14) & Pure Luminous White (#f2f5f8) with animated dual-channel flowing qi
// light streams racing along the 256x256 R/G/B/A flow-phase map, plus uFusion01 ready for Wave 5C.
// Strictly lazy-loaded on first stance activation (zero boot preloads); toneMapped: false; resting <= 0.94.

import * as THREE from 'three'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

const NOOP_RAYCAST = (): void => undefined
const CUU_CUNG_FX_ID = 'combat/tp-lang-ba-cuu-cung'
const GROUND_SEGMENTS = 14
const GROUND_LIFT_M = 0.065
const CLIFF_FADE_START_M = 1.2
const CLIFF_FADE_SPAN_M = 0.85

const CUU_CUNG_VERT = /* glsl */ `
attribute float aCliffAlpha;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vUv = uv;
  vCliffAlpha = aCliffAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const CUU_CUNG_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uTime;
uniform float uOpacity;
uniform float uHdr;
uniform float uFusion01;
varying vec2 vUv;
varying float vCliffAlpha;

void main() {
  if (uHasMap < 0.5) discard;
  vec2 uv = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.002, 0.998);
  // Lightweight 5-tap Nearest-safe supersample prevents horizontal line dropout under 23deg camera
  // while picking flowPhase strictly from the strongest conduit tap (zero 0..1 phase seam bleed).
  vec2 px = vec2(0.0039, 0.0052);
  vec4 s0 = texture2D(uMap, uv);
  vec4 s1 = texture2D(uMap, clamp(uv + vec2(0.0, px.y), 0.002, 0.998));
  vec4 s2 = texture2D(uMap, clamp(uv - vec2(0.0, px.y), 0.002, 0.998));
  vec4 s3 = texture2D(uMap, clamp(uv + vec2(px.x, 0.0), 0.002, 0.998));
  vec4 s4 = texture2D(uMap, clamp(uv - vec2(px.x, 0.0), 0.002, 0.998));

  float rawA = max(s0.a, max(max(s1.a, s2.a), max(s3.a, s4.a)) * 0.85);
  float baseAlpha = clamp(rawA * uOpacity * vCliffAlpha, 0.0, 1.0);
  if (baseAlpha <= 0.01) discard;

  // Recover linear 0..1 R/G/B channel data from sRGB-loaded lossless WebP flow-phase map.
  vec3 c0 = pow(max(s0.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c1t = pow(max(s1.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c2t = pow(max(s2.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c3t = pow(max(s3.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c4t = pow(max(s4.rgb, vec3(0.0)), vec3(1.0 / 2.2));

  float inkMask = clamp(max(c0.r, max(max(c1t.r, c2t.r), max(c3t.r, c4t.r)) * 0.90), 0.0, 1.0);
  float conduitMask = c0.g;
  float flowPhase = c0.b;
  if (c1t.g > conduitMask) { conduitMask = c1t.g; flowPhase = c1t.b; }
  if (c2t.g > conduitMask) { conduitMask = c2t.g; flowPhase = c2t.b; }
  if (c3t.g > conduitMask) { conduitMask = c3t.g; flowPhase = c3t.b; }
  if (c4t.g > conduitMask) { conduitMask = c4t.g; flowPhase = c4t.b; }
  conduitMask = clamp(conduitMask, 0.0, 1.0);

  // High-contrast opposing pure-white qi light streams racing along outer rim & Lo Shu 1->9 Nine Palaces.
  float d1 = fract(uTime * 0.65 - flowPhase);
  float c1 = exp(-d1 * 5.0) * (1.0 - smoothstep(0.92, 1.0, d1)) + smoothstep(0.92, 1.0, d1) * 0.90;
  float d2 = fract(-uTime * 0.95 - flowPhase);
  float c2 = exp(-d2 * 6.5) * (1.0 - smoothstep(0.94, 1.0, d2)) + smoothstep(0.94, 1.0, d2) * 0.82;
  float flowWave = clamp(max(c1, c2 * 0.90), 0.0, 1.0);
  float tipGlint = smoothstep(0.60, 0.96, flowWave);

  // True linear HDR colors so ACES + sRGB OutputPass renders pitch-black #0c0f14 ink & luminous #f2f5f8 white.
  vec3 inkCol = vec3(0.004, 0.006, 0.009);
  vec3 whiteCol = vec3(0.91, 0.935, 0.96);

  // Silver-ink resting conduits (~0.24 linear) contrast sharply with blazing racing white streams (<= 0.96 body, 1.18 tip glint).
  float fusionBoost = mix(1.0, 1.10, clamp(uFusion01, 0.0, 1.0));
  float socketGlow = 0.0;
  if (uFusion01 > 0.01) {
    vec2 p = uv * 2.0 - 1.0;
    float rNorm = length(p);
    float ang = atan(p.y, p.x);
    // Zero at k*PI/4 + PI/8 so all 8 glowing perimeter socket nodes sit right on the 8 octagon vertices!
    float angWrap = mod(ang + 6.2831853, 0.78539816) - 0.39269908;
    float socketDist = length(vec2(rNorm - 0.92, angWrap * max(0.01, rNorm)));
    socketGlow = (1.0 - smoothstep(0.028, 0.088, socketDist)) * uFusion01 * (0.72 + 0.28 * sin(uTime * 5.0));
  }
  float streamLum = mix(0.24, 0.96, pow(max(1e-4, flowWave), 0.74)) + tipGlint * 0.22 + socketGlow * 0.48;
  float conduitGain = min(1.26, streamLum * (uHdr / 0.94) * fusionBoost);

  // Strict 2-color composition: deep pitch-black sumi-e borders vs blazing pure-white racing qi light streams.
  vec3 col = mix(inkCol, whiteCol * conduitGain, clamp(conduitMask + socketGlow * 0.65, 0.0, 1.0));
  float finalAlpha = clamp(baseAlpha * max(inkMask * 0.98, max(conduitMask, socketGlow) * (0.88 + 0.12 * flowWave)), 0.0, 1.0);
  if (finalAlpha <= 0.01) discard;
  gl_FragColor = vec4(col, finalAlpha);
}
`

export class Ws3dVfxLangBaCuuCungController {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly fallbackTex: THREE.Texture
  private readonly geo: THREE.PlaneGeometry
  private readonly cliffAttr: THREE.BufferAttribute
  private readonly mat: THREE.ShaderMaterial
  private readonly mesh: THREE.Mesh
  private active = false
  private loadedRequested = false
  private elapsedSec = 0
  private flashRemainingSec = 0
  private flashDurationSec = 0.45
  private lastWx = Number.NaN
  private lastWz = Number.NaN
  private lastDiamM = 0
  private lastYawRad = Number.NaN
  private disposed = false

  constructor(flipbookPool: Ws3dVfxPixelFlipbookPool, fallbackTex: THREE.Texture) {
    this.root.name = 'WS3D_LangBaCuuCungFormation'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.fallbackTex = fallbackTex

    this.geo = new THREE.PlaneGeometry(1, 1, GROUND_SEGMENTS, GROUND_SEGMENTS)
    this.cliffAttr = new THREE.BufferAttribute(new Float32Array(this.geo.getAttribute('position').count).fill(1), 1)
    this.geo.setAttribute('aCliffAlpha', this.cliffAttr)
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: fallbackTex },
        uHasMap: { value: 0 },
        uTime: { value: 0 },
        uOpacity: { value: 0.94 },
        uHdr: { value: 0.94 },
        uFusion01: { value: 0 },
      },
      vertexShader: CUU_CUNG_VERT,
      fragmentShader: CUU_CUNG_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    })
    this.mesh = new THREE.Mesh(this.geo, this.mat)
    this.mesh.visible = false
    this.mesh.renderOrder = 16
    this.mesh.frustumCulled = false
    this.mesh.raycast = NOOP_RAYCAST
    this.root.add(this.mesh)
  }

  public isActive(): boolean {
    return this.active
  }

  public getMesh(): THREE.Mesh {
    return this.mesh
  }

  public getLastDiameterM(): number {
    return this.lastDiamM
  }

  public getShaderMaterial(): THREE.ShaderMaterial {
    return this.mat
  }

  public triggerFlash(durationSec = 0.45): void {
    if (this.disposed) return
    const nextDur = Math.max(0.18, Math.min(1.2, durationSec))
    this.flashDurationSec = nextDur
    this.flashRemainingSec = Math.max(this.flashRemainingSec, nextDur)
    if (!this.loadedRequested) {
      this.loadedRequested = true
      this.flipbookPool.ensureLoaded(CUU_CUNG_FX_ID)
    }
  }

  public update(input: {
    readonly dtSec: number
    readonly active: boolean
    readonly palaceRadiusM: number
    readonly heroWx: number
    readonly heroWz: number
    readonly groundHeightFn: (wx: number, wz: number) => number
    readonly fusionActive?: boolean
    readonly syncYawRad?: number
  }): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt
    if (this.flashRemainingSec > 0) this.flashRemainingSec = Math.max(0, this.flashRemainingSec - dt)
    if (!input.active || input.fusionActive || this.flashRemainingSec <= 0) {
      if (!input.active) this.flashRemainingSec = 0
      this.active = false
      this.mesh.visible = false
      return
    }

    if (!this.loadedRequested) {
      this.loadedRequested = true
      this.flipbookPool.ensureLoaded(CUU_CUNG_FX_ID)
    }

    this.active = true
    const flashFrac = Math.min(1, this.flashRemainingSec / Math.max(0.05, this.flashDurationSec))
    const visualRadiusM = Math.max(1.05, Math.min(1.8, input.palaceRadiusM * 0.92))
    const diamM = Math.max(1.2, Math.min(6.0, visualRadiusM * 2))
    const yawRad = typeof input.syncYawRad === 'number' ? input.syncYawRad : this.elapsedSec * 0.24

    const moved =
      !Number.isFinite(this.lastWx) ||
      Math.hypot(input.heroWx - this.lastWx, input.heroWz - this.lastWz) > 0.02 ||
      Math.abs(diamM - this.lastDiamM) > 0.02 ||
      Math.abs(yawRad - this.lastYawRad) > 0.015

    if (moved) {
      this.conformToTerrain(input.heroWx, input.heroWz, diamM, yawRad, input.groundHeightFn)
      this.lastWx = input.heroWx
      this.lastWz = input.heroWz
      this.lastDiamM = diamM
      this.lastYawRad = yawRad
    }

    const tex = this.flipbookPool.getTextureIfLoaded(CUU_CUNG_FX_ID)
    this.mat.uniforms.uMap!.value = tex ?? this.fallbackTex
    this.mat.uniforms.uHasMap!.value = tex ? 1 : 0
    this.mat.uniforms.uTime!.value = this.elapsedSec
    this.mat.uniforms.uOpacity!.value = (0.86 + 0.08 * Math.sin(this.elapsedSec * 3.2)) * Math.sin(flashFrac * Math.PI * 0.5)
    this.mat.uniforms.uFusion01!.value = 0
    this.mesh.visible = true
  }

  private conformToTerrain(
    wx: number,
    wz: number,
    diamM: number,
    yawRad: number,
    groundHeightFn: (x: number, z: number) => number,
  ): void {
    const rawBase = groundHeightFn(wx, wz)
    const baseY = Number.isFinite(rawBase) ? rawBase : 0
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute
    const cosR = Math.cos(yawRad)
    const sinR = Math.sin(yawRad)
    const cols = GROUND_SEGMENTS + 1
    for (let i = 0; i < pos.count; i += 1) {
      const lx = ((i % cols) / GROUND_SEGMENTS - 0.5) * diamM
      const lz = (Math.floor(i / cols) / GROUND_SEGMENTS - 0.5) * diamM
      const rx = lx * cosR + lz * sinR
      const rz = -lx * sinR + lz * cosR
      const rawH = groundHeightFn(wx + rx, wz + rz)
      const delta = Number.isFinite(rawH) ? rawH - baseY : 0
      const absD = Math.abs(delta)
      const fade = absD <= CLIFF_FADE_START_M ? 1 : Math.max(0, 1 - (absD - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
      pos.setXYZ(i, rx, Math.max(-1.2, Math.min(1.6, delta)) + GROUND_LIFT_M, rz)
      this.cliffAttr.setX(i, fade)
    }
    pos.needsUpdate = true
    this.cliffAttr.needsUpdate = true
    this.geo.computeBoundingSphere()
    this.mesh.position.set(wx, baseY, wz)
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.geo.dispose()
    this.mat.dispose()
    this.mesh.parent?.remove(this.mesh)
    this.root.parent?.remove(this.root)
  }
}
