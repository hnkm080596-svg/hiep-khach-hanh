// Persistent foot-locked and terrain-conformed Cuu Cung Do (Nine Palaces Lo Shu) formation for Lang Ba Vi Bo.
// Maintains Cuu Cung Do underfoot continuously while Lang Ba stance is active (1.2m radius -> 2.4m diam),
// expands 2x to 2.4m radius (4.8m diam) with Bac Minh x Lang Ba 64-Hex fusion conduits when fused,
// and tracks the hero real-time 3D foot elevation 1:1 (conforming to slopes when grounded, rising cleanly
// beneath the hero soles during jumps, Mai Hoa Thung posts, and Khinh Cong aerial glides).
// Strictly lazy-loaded on first stance activation (zero boot preloads); toneMapped: false; resting <= 0.94.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

const NOOP_RAYCAST = (): void => undefined
const CUU_CUNG_FX_ID = 'combat/tp-lang-ba-cuu-cung'
const BAC_MINH_FUSION_TEX_KEY = 'ws3d_than_phap_aura:bac_minh_cuu_cung_fusion'
const BAC_MINH_FUSION_TEX_PATH = 'assets/hd2d/auras/aura_giang_ho_bac_minh_fusion.webp'
const GROUND_SEGMENTS = 14
const GROUND_LIFT_M = 0.058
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
uniform float uLinearMap;
uniform float uTime;
uniform float uYawRad;
uniform float uOpacity;
uniform float uHdr;
uniform float uFusion01;
varying vec2 vUv;
varying float vCliffAlpha;

void main() {
  if (uHasMap < 0.5) discard;
  vec2 centered = vec2(vUv.x - 0.5, (1.0 - vUv.y) - 0.5);
  float cosY = cos(uYawRad);
  float sinY = sin(uYawRad);
  vec2 rawUv = vec2(
    centered.x * cosY - centered.y * sinY,
    centered.x * sinY + centered.y * cosY
  ) + 0.5;
  if (rawUv.x < 0.0 || rawUv.x > 1.0 || rawUv.y < 0.0 || rawUv.y > 1.0) discard;
  vec2 uv = clamp(rawUv, 0.002, 0.998);

  // Lightweight 5-tap Nearest-safe supersample prevents horizontal line dropout under 23deg camera
  // while picking flowPhase strictly from the strongest conduit tap (zero 0..1 phase seam bleed).
  vec2 px = vec2(0.0039, 0.0052);
  vec4 s0 = texture2D(uMap, uv);
  vec4 s1 = texture2D(uMap, clamp(uv + vec2(0.0, px.y), 0.002, 0.998));
  vec4 s2 = texture2D(uMap, clamp(uv - vec2(0.0, px.y), 0.002, 0.998));
  vec4 s3 = texture2D(uMap, clamp(uv + vec2(px.x, 0.0), 0.002, 0.998));
  vec4 s4 = texture2D(uMap, clamp(uv - vec2(px.x, 0.0), 0.002, 0.998));

  float rawA = max(s0.a, max(max(s1.a, s2.a), max(s3.a, s4.a)) * 0.86);

  vec3 c0 = uLinearMap > 0.5 ? s0.rgb : pow(max(s0.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c1t = uLinearMap > 0.5 ? s1.rgb : pow(max(s1.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c2t = uLinearMap > 0.5 ? s2.rgb : pow(max(s2.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c3t = uLinearMap > 0.5 ? s3.rgb : pow(max(s3.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 c4t = uLinearMap > 0.5 ? s4.rgb : pow(max(s4.rgb, vec3(0.0)), vec3(1.0 / 2.2));

  float inkMask = clamp(max(c0.r, max(max(c1t.r, c2t.r), max(c3t.r, c4t.r)) * 0.90), 0.0, 1.0);
  float conduitMask = c0.g;
  float flowPhase = c0.b;
  if (c1t.g > conduitMask) { conduitMask = c1t.g; flowPhase = c1t.b; }
  if (c2t.g > conduitMask) { conduitMask = c2t.g; flowPhase = c2t.b; }
  if (c3t.g > conduitMask) { conduitMask = c3t.g; flowPhase = c3t.b; }
  if (c4t.g > conduitMask) { conduitMask = c4t.g; flowPhase = c4t.b; }
  conduitMask = clamp(conduitMask, 0.0, 1.0);

  // Bac Minh x Lang Ba Fusion: ignite 8 perimeter socket nodes + 8 radial bridge conduits at k*PI/4 + PI/8.
  float socketGlow = 0.0;
  float fusionBridgeInk = 0.0;
  float fusionBridgeCond = 0.0;
  if (uFusion01 > 0.01) {
    vec2 p = uv * 2.0 - 1.0;
    float rNorm = length(p);
    float ang = atan(p.y, p.x);
    float angWrap = mod(ang + 6.2831853, 0.78539816) - 0.39269908;
    float perpDist = abs(angWrap) * max(0.01, rNorm);
    float socketDist = length(vec2(rNorm - 0.92, perpDist));
    socketGlow = (1.0 - smoothstep(0.028, 0.088, socketDist)) * uFusion01 * (0.72 + 0.28 * sin(uTime * 5.0));
    if (rNorm >= 0.425 && rNorm <= 0.600) {
      float radialEnv = smoothstep(0.432, 0.458, rNorm) * smoothstep(0.594, 0.562, rNorm);
      float spokeInk = (1.0 - smoothstep(0.018, 0.032, perpDist)) * radialEnv;
      float spokeCond = (1.0 - smoothstep(0.008, 0.018, perpDist)) * radialEnv;
      float seamRingInk = 1.0 - smoothstep(0.015, 0.028, abs(rNorm - 0.505));
      float seamRingCond = 1.0 - smoothstep(0.007, 0.016, abs(rNorm - 0.505));
      fusionBridgeInk = clamp(max(spokeInk, seamRingInk * 0.94) * uFusion01, 0.0, 1.0);
      fusionBridgeCond = clamp(max(spokeCond, seamRingCond * 0.92) * uFusion01, 0.0, 1.0);
    }
  }

  float mergedRawA = max(rawA, max(fusionBridgeInk, socketGlow));
  float baseAlpha = clamp(mergedRawA * uOpacity * vCliffAlpha, 0.0, 1.0);
  if (baseAlpha <= 0.01) discard;

  float d1 = fract(uTime * 0.65 - flowPhase);
  float c1 = exp(-d1 * 5.0) * (1.0 - smoothstep(0.92, 1.0, d1)) + smoothstep(0.92, 1.0, d1) * 0.90;
  float d2 = fract(-uTime * 0.95 - flowPhase);
  float c2 = exp(-d2 * 6.5) * (1.0 - smoothstep(0.94, 1.0, d2)) + smoothstep(0.94, 1.0, d2) * 0.82;
  float flowWave = clamp(max(c1, c2 * 0.90), 0.0, 1.0);
  float tipGlint = smoothstep(0.60, 0.96, flowWave);

  vec3 inkCol = vec3(0.004, 0.006, 0.009);
  vec3 whiteCol = vec3(0.91, 0.935, 0.96);

  float fusionBoost = mix(1.0, 1.08, clamp(uFusion01, 0.0, 1.0));
  float finalInkMask = max(inkMask, fusionBridgeInk);
  float finalCondMask = clamp(max(conduitMask, fusionBridgeCond) + socketGlow * 0.65, 0.0, 1.0);
  float streamLum = mix(0.24, 0.96, pow(max(1e-4, flowWave), 0.74)) + tipGlint * 0.20 + socketGlow * 0.44;
  float conduitGain = min(1.24, streamLum * (uHdr / 0.94) * fusionBoost);

  vec3 col = mix(inkCol, whiteCol * conduitGain, finalCondMask);
  float finalAlpha = clamp(baseAlpha * max(finalInkMask * 0.98, finalCondMask * (0.88 + 0.12 * flowWave)), 0.0, 0.98);
  if (finalAlpha <= 0.01) discard;
  gl_FragColor = vec4(col, finalAlpha);
}
`

export class Ws3dVfxLangBaCuuCungController {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly assetCache: Ws3dAssetCache | null
  private readonly fallbackTex: THREE.Texture
  private readonly geo: THREE.PlaneGeometry
  private readonly cliffAttr: THREE.BufferAttribute
  private readonly mat: THREE.ShaderMaterial
  private readonly mesh: THREE.Mesh
  private fusionTex: THREE.Texture | null = null
  private fusionTexPending = false
  private fusionTexRetryAtSec = 0
  private active = false
  private loadedRequested = false
  private elapsedSec = 0
  private flashRemainingSec = 0
  private flashDurationSec = 0.45
  private lastWx = Number.NaN
  private lastWz = Number.NaN
  private lastGroundBaseY = 0
  private lastFootY = Number.NaN
  private lastConformFactor = Number.NaN
  private lastDiamM = 0
  private disposed = false

  constructor(
    flipbookPool: Ws3dVfxPixelFlipbookPool,
    fallbackTex: THREE.Texture,
    assetCache: Ws3dAssetCache | null = null,
  ) {
    this.root.name = 'WS3D_LangBaCuuCungFormation'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.assetCache = assetCache
    this.fallbackTex = fallbackTex

    this.geo = new THREE.PlaneGeometry(1, 1, GROUND_SEGMENTS, GROUND_SEGMENTS)
    this.cliffAttr = new THREE.BufferAttribute(new Float32Array(this.geo.getAttribute('position').count).fill(1), 1)
    this.geo.setAttribute('aCliffAlpha', this.cliffAttr)
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: fallbackTex },
        uHasMap: { value: 0 },
        uLinearMap: { value: 0 },
        uTime: { value: 0 },
        uYawRad: { value: 0 },
        uOpacity: { value: 0.90 },
        uHdr: { value: 0.92 },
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

  public getLastRadiusM(): number {
    return this.lastDiamM * 0.5
  }

  public getLastDiameterM(): number {
    return this.lastDiamM
  }

  public getLastFootY(): number {
    return this.lastFootY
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

  private requestFusionTexture(): THREE.Texture | null {
    if (this.fusionTex) return this.fusionTex
    if (!this.assetCache || this.fusionTexPending || this.fusionTexRetryAtSec > this.elapsedSec) return null
    this.fusionTexPending = true
    void this.assetCache
      .loadTexture(BAC_MINH_FUSION_TEX_KEY, BAC_MINH_FUSION_TEX_PATH, {
        srgb: false,
        repeat: false,
        linearFilter: false,
        cacheFallback: false,
        fallbackColorHex: 0x000000,
      })
      .then((tex) => {
        if (this.disposed) return
        if (tex instanceof THREE.DataTexture) {
          this.fusionTexRetryAtSec = this.elapsedSec + 2.0
          return
        }
        tex.colorSpace = THREE.NoColorSpace
        tex.magFilter = THREE.NearestFilter
        tex.minFilter = THREE.NearestFilter
        tex.generateMipmaps = false
        tex.wrapS = THREE.ClampToEdgeWrapping
        tex.wrapT = THREE.ClampToEdgeWrapping
        tex.needsUpdate = true
        this.fusionTexRetryAtSec = 0
        this.fusionTex = tex
      })
      .catch(() => {
        if (!this.disposed) this.fusionTexRetryAtSec = this.elapsedSec + 2.0
      })
      .finally(() => {
        this.fusionTexPending = false
      })
    return null
  }

  public update(input: {
    readonly dtSec: number
    readonly active: boolean
    readonly palaceRadiusM: number
    readonly heroWx: number
    readonly heroY?: number
    readonly heroWz: number
    readonly groundHeightFn: (wx: number, wz: number) => number
    readonly fusionActive?: boolean
    readonly syncYawRad?: number
  }): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, input.dtSec))
    this.elapsedSec += dt
    if (this.flashRemainingSec > 0) this.flashRemainingSec = Math.max(0, this.flashRemainingSec - dt)
    if (!input.active) {
      this.flashRemainingSec = 0
      this.active = false
      this.mesh.visible = false
      this.lastDiamM = 0
      return
    }

    if (!this.loadedRequested) {
      this.loadedRequested = true
      this.flipbookPool.ensureLoaded(CUU_CUNG_FX_ID)
    }

    this.active = true
    const fusionActive = Boolean(input.fusionActive)
    const fusionTex = fusionActive ? this.requestFusionTexture() : null
    const flashFrac = this.flashRemainingSec > 0
      ? Math.min(1, this.flashRemainingSec / Math.max(0.05, this.flashDurationSec))
      : 0

    const resolvedRadiusM = fusionActive
      ? Math.max(2.4, input.palaceRadiusM)
      : Math.max(0.8, input.palaceRadiusM)
    const diamM = Math.max(1.6, Math.min(6.4, resolvedRadiusM * 2))
    const yawRad = typeof input.syncYawRad === 'number' ? input.syncYawRad : this.elapsedSec * 0.24

    const movedXZ =
      !Number.isFinite(this.lastWx)
      || Math.hypot(input.heroWx - this.lastWx, input.heroWz - this.lastWz) > 0.02
    if (movedXZ) {
      const rawGround = input.groundHeightFn(input.heroWx, input.heroWz)
      this.lastGroundBaseY = Number.isFinite(rawGround) ? rawGround : 0
    }
    const groundY = this.lastGroundBaseY
    const resolvedFootY = typeof input.heroY === 'number' && Number.isFinite(input.heroY)
      ? input.heroY
      : groundY
    const airborneLiftM = Math.max(0, resolvedFootY - groundY)
    const conformFactor = Math.max(0, 1 - airborneLiftM / 0.22)

    const needsGeoUpdate =
      movedXZ
      || Math.abs(diamM - this.lastDiamM) > 0.02
      || !Number.isFinite(this.lastConformFactor)
      || Math.abs(conformFactor - this.lastConformFactor) > 0.02

    if (needsGeoUpdate) {
      this.conformToFootAndTerrain(
        input.heroWx,
        groundY,
        input.heroWz,
        diamM,
        conformFactor,
        input.groundHeightFn,
      )
      this.lastWx = input.heroWx
      this.lastWz = input.heroWz
      this.lastDiamM = diamM
      this.lastConformFactor = conformFactor
    }

    this.lastFootY = resolvedFootY
    this.mesh.position.set(input.heroWx, resolvedFootY, input.heroWz)

    const baseTex = this.flipbookPool.getTextureIfLoaded(CUU_CUNG_FX_ID)
    const activeTex = fusionTex ?? baseTex
    this.mat.uniforms.uMap!.value = activeTex ?? this.fallbackTex
    this.mat.uniforms.uHasMap!.value = activeTex ? 1 : 0
    this.mat.uniforms.uLinearMap!.value = fusionTex ? 1 : 0
    this.mat.uniforms.uTime!.value = this.elapsedSec
    this.mat.uniforms.uYawRad!.value = yawRad
    const steadyOpacity = 0.86 + 0.04 * Math.sin(this.elapsedSec * 3.0)
    this.mat.uniforms.uOpacity!.value = Math.min(0.96, steadyOpacity + 0.08 * flashFrac)
    this.mat.uniforms.uHdr!.value = Math.min(0.95, 0.90 + 0.05 * flashFrac)
    this.mat.uniforms.uFusion01!.value = fusionActive ? 1 : 0
    this.mesh.visible = true
  }

  private conformToFootAndTerrain(
    wx: number,
    groundY: number,
    wz: number,
    diamM: number,
    conformFactor: number,
    groundHeightFn: (x: number, z: number) => number,
  ): void {
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute
    const cols = GROUND_SEGMENTS + 1
    const airborneFlat = conformFactor <= 0.005
    for (let i = 0; i < pos.count; i += 1) {
      const lx = ((i % cols) / GROUND_SEGMENTS - 0.5) * diamM
      const lz = (Math.floor(i / cols) / GROUND_SEGMENTS - 0.5) * diamM
      if (airborneFlat) {
        pos.setXYZ(i, lx, GROUND_LIFT_M, lz)
        this.cliffAttr.setX(i, 1)
        continue
      }
      const rawH = groundHeightFn(wx + lx, wz + lz)
      const rawDelta = Number.isFinite(rawH) ? rawH - groundY : 0
      const delta = rawDelta * conformFactor
      const absD = Math.abs(rawDelta)
      const rawFade = absD <= CLIFF_FADE_START_M ? 1 : Math.max(0, 1 - (absD - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
      const fade = 1 - (1 - rawFade) * conformFactor
      pos.setXYZ(i, lx, Math.max(-1.2, Math.min(1.6, delta)) + GROUND_LIFT_M, lz)
      this.cliffAttr.setX(i, fade)
    }
    pos.needsUpdate = true
    this.cliffAttr.needsUpdate = true
    this.geo.computeBoundingSphere()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.geo.dispose()
    this.mat.dispose()
    this.fusionTex = null
    this.assetCache?.disposeByPrefix('ws3d_than_phap_aura:')
    this.mesh.parent?.remove(this.mesh)
    this.root.parent?.remove(this.root)
  }
}
