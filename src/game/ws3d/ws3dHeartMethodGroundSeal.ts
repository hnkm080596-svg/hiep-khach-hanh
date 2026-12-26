// Bespoke underfoot dual-counter-rotating ground seal for pinnacle Heart Methods:
//   - Mode 1 (#9 Vo Dang Thai Cuc Than Cong): Authentic Thai Cuc Kiem Phap Bagua formation
//     (outer Bagua ring vd_thai_cuc_kiem_cuucung_outer.webp + inner Taiji disc vd_thai_cuc_kiem_taiji_inner.webp
//     at 0.62 ratio), compact 1.32m character-fitted diameter, slow opposite-direction rotation.
//   - Mode 2 (#11 Thieu Lam Dich Can Kinh): Sacred Buddhist Chu Van (counterclockwise Van Tu) + Golden Lotus
//     & Sanskrit ring (tl_phuc_ma_18_sanskrit_ring.webp), compact 1.36m diameter, slow opposite-direction rotation.
// Strictly lazy-loaded on activation (zero boot preloads), terrain-conformed with zero per-frame terrain probes.

import * as THREE from 'three'
import type { Ws3dAssetCache } from './ws3dAssets'

const NOOP_RAYCAST = (): void => undefined
const GROUND_SEGMENTS = 12
const GROUND_LIFT_M = 0.052
const CLIFF_FADE_START_M = 1.15
const CLIFF_FADE_SPAN_M = 0.80

const THAI_CUC_OUTER_KEY = 'ws3d_heart_ground:vd_tck_outer'
const THAI_CUC_OUTER_PATH = 'assets/hd2d/fx/vd_thai_cuc_kiem_cuucung_outer.webp'
const THAI_CUC_INNER_KEY = 'ws3d_heart_ground:vd_tck_inner'
const THAI_CUC_INNER_PATH = 'assets/hd2d/fx/vd_thai_cuc_kiem_taiji_inner.webp'
const DICH_CAN_SANSKRIT_KEY = 'ws3d_heart_ground:tl_sanskrit_ring'
const DICH_CAN_SANSKRIT_PATH = 'assets/hd2d/fx/tl_phuc_ma_18_sanskrit_ring.webp'

export type HeartGroundSealMode = 0 | 1 | 2

export function resolveHeartGroundSealMode(scrollId: string | null | undefined): HeartGroundSealMode {
  if (scrollId === 'vo_dang_thai_cuc_than_cong' || scrollId === 'vo_dang_tien_thien_thai_cuc_dien') return 1
  if (scrollId === 'thieu_lam_dich_can_kinh' || scrollId === 'thieu_lam_tay_tuy_kinh') return 2
  return 0
}

const HEART_GROUND_SEAL_VERT = /* glsl */ `
attribute float aCliffAlpha;
varying vec2 vUv;
varying float vCliffAlpha;
void main() {
  vUv = uv;
  vCliffAlpha = aCliffAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const HEART_GROUND_SEAL_FRAG = /* glsl */ `
uniform sampler2D uOuterMap;
uniform sampler2D uInnerMap;
uniform float uHasOuterMap;
uniform float uHasInnerMap;
uniform float uMode;
uniform float uCol;
uniform float uRow;
uniform float uOuterYaw;
uniform float uInnerYaw;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying float vCliffAlpha;

vec2 rotate2d(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

vec4 sampleSheet8F(sampler2D tex, vec2 local01) {
  vec2 clamped = clamp(local01, 0.004, 0.996);
  vec2 cellUv = vec2((uCol + clamped.x) / 4.0, 1.0 - (uRow + clamped.y) / 2.0);
  return texture2D(tex, cellUv);
}

float sdBox2d(vec2 p, vec2 center, vec2 halfSize) {
  vec2 d = abs(p - center) - halfSize;
  return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0);
}

// Counterclockwise sacred Buddhist Van Tu SDF in normalized [-1, 1] inner coordinates
// (matches bake_wave3_thieu_lam_vfx.mjs sdVanTu where -Y is top and +Y is bottom):
float sdBuddhistVanTu(vec2 p) {
  float halfThick = 0.118;
  float L = 0.70;
  float dVert = sdBox2d(p, vec2(0.0), vec2(halfThick, L));
  float dHorz = sdBox2d(p, vec2(0.0), vec2(L, halfThick));
  float d = min(dVert, dHorz);
  float hTop = sdBox2d(p, vec2(-L * 0.5, -L + halfThick), vec2(L * 0.5 + halfThick, halfThick));
  float hBot = sdBox2d(p, vec2( L * 0.5,  L - halfThick), vec2(L * 0.5 + halfThick, halfThick));
  float hLeft = sdBox2d(p, vec2(-L + halfThick,  L * 0.5), vec2(halfThick, L * 0.5 + halfThick));
  float hRight = sdBox2d(p, vec2( L - halfThick, -L * 0.5), vec2(halfThick, L * 0.5 + halfThick));
  return min(d, min(min(hTop, hBot), min(hLeft, hRight)));
}

void main() {
  if (uMode < 0.5 || uOpacity <= 0.01) discard;
  // Snap to crisp 144x144 HD-2D pixel grid across the underfoot formation:
  vec2 centered = (floor(vec2(vUv.x, 1.0 - vUv.y) * 144.0) + 0.5) / 144.0 - 0.5;
  float rNorm = length(centered) * 2.0;
  if (rNorm > 1.0) discard;

  // MODE 1: #9 VO DANG THAI CUC THAN CONG - Authentic Thai Cuc Kiem Phap Bagua (counter-rotating outer & inner rings)
  if (uMode < 1.5) {
    vec4 outCol = vec4(0.0);

    // Outer Bagua ring (rNorm ~ 0.58..0.98) rotating slowly in direction 1 (uOuterYaw):
    vec2 outerLocal = rotate2d(centered, uOuterYaw) + 0.5;
    if (uHasOuterMap > 0.5) {
      if (outerLocal.x >= 0.0 && outerLocal.x <= 1.0 && outerLocal.y >= 0.0 && outerLocal.y <= 1.0) {
        outCol = sampleSheet8F(uOuterMap, outerLocal);
      }
    } else if (rNorm >= 0.60 && rNorm <= 0.96) {
      vec2 rp = (outerLocal - 0.5) * 2.0;
      float ang = atan(rp.y, rp.x);
      float rimIn = step(abs(rNorm - 0.63), 0.022);
      float rimOut = step(abs(rNorm - 0.93), 0.024);
      float trigramSlot = step(0.28, cos(ang * 8.0)) * step(0.69, rNorm) * step(rNorm, 0.87);
      float barRing = step(0.35, cos((rNorm - 0.70) * 105.0)) * trigramSlot;
      float fg = max(max(rimIn, rimOut), barRing);
      outCol = vec4(mix(vec3(0.05, 0.06, 0.08), vec3(0.92, 0.93, 0.95), fg), fg > 0.4 ? 0.92 : 0.68);
    }

    // Inner Taiji Yin-Yang disc (0.62 scale ratio) rotating slowly in opposite direction 2 (uInnerYaw):
    vec2 innerScaled = rotate2d(centered, uInnerYaw) / 0.62;
    vec2 innerLocal = innerScaled + 0.5;
    vec4 inCol = vec4(0.0);
    if (uHasInnerMap > 0.5) {
      if (innerLocal.x >= 0.0 && innerLocal.x <= 1.0 && innerLocal.y >= 0.0 && innerLocal.y <= 1.0) {
        inCol = sampleSheet8F(uInnerMap, innerLocal);
      }
    } else {
      float ir = length(innerScaled) * 2.0;
      if (ir <= 0.96) {
        vec2 np = innerScaled * 2.0;
        float topLobe = length(np - vec2(0.0, -0.48));
        float botLobe = length(np - vec2(0.0,  0.48));
        bool isYang = np.x > 0.0;
        if (topLobe < 0.48) isYang = true;
        if (botLobe < 0.48) isYang = false;
        if (topLobe < 0.14) isYang = false;
        if (botLobe < 0.14) isYang = true;
        float border = step(0.90, ir);
        vec3 tRgb = border > 0.5 ? vec3(0.86, 0.88, 0.90) : (isYang ? vec3(0.92, 0.93, 0.95) : vec3(0.05, 0.06, 0.08));
        inCol = vec4(tRgb, 0.92);
      }
    }

    vec3 finalRgb = mix(outCol.rgb, inCol.rgb, inCol.a);
    float finalA = max(outCol.a, inCol.a) * uOpacity * vCliffAlpha * 0.88;
    if (finalA <= 0.015) discard;
    gl_FragColor = vec4(min(vec3(0.92), finalRgb), clamp(finalA, 0.0, 0.90));
    return;
  }

  // MODE 2: #11 THIEU LAM DICH CAN KINH - Sacred Buddhist Chu Van + Golden Lotus & Sanskrit Ring!
  float gentlePulse = 0.90 + 0.10 * sin(uTime * 1.8);
  vec3 darkBronze = vec3(0.16, 0.08, 0.03);
  vec3 warmAmber = vec3(0.82, 0.50, 0.12);
  vec3 buddhaGold = vec3(0.96, 0.78, 0.30);
  vec3 lotusIvory = vec3(0.98, 0.93, 0.74);

  vec3 sealRgb = vec3(0.0);
  float sealA = 0.0;

  // 1) Outer Dharma-Lotus & Sanskrit Ring (rNorm = 0.58..0.97) rotating slowly in direction 1 (uOuterYaw):
  vec2 outerRot = rotate2d(centered, uOuterYaw);
  vec2 outerLocal = outerRot + 0.5;
  float oAng = atan(outerRot.y, outerRot.x);
  if (rNorm >= 0.57 && rNorm <= 0.98) {
    // 12-petal sacred lotus arch scallop along outer border + twin golden rings:
    float lotusArch = 0.89 + 0.055 * abs(sin(oAng * 6.0));
    float dLotusRim = abs(rNorm - lotusArch);
    float dInnerTrack = abs(rNorm - 0.62);
    float spokeNode = step(0.965, cos(oAng * 8.0)) * step(0.63, rNorm) * step(rNorm, 0.86);

    // Warm translucent bronze-gold backing annulus so golden Sanskrit & lotus petals read cleanly on bright or dark ground:
    if (rNorm >= 0.61 && rNorm <= lotusArch + 0.015) {
      sealRgb = darkBronze * 0.65;
      sealA = 0.34;
    }

    float rimCore = max(step(dLotusRim, 0.020), step(dInnerTrack, 0.018));
    float rimOutline = max(step(dLotusRim, 0.034), step(dInnerTrack, 0.032));
    float runeGlyph = 0.0;
    if (uHasOuterMap > 0.5 && outerLocal.x >= 0.0 && outerLocal.x <= 1.0 && outerLocal.y >= 0.0 && outerLocal.y <= 1.0) {
      vec4 sk = sampleSheet8F(uOuterMap, outerLocal);
      runeGlyph = sk.a * step(0.63, rNorm) * step(rNorm, 0.88);
    } else {
      // Crisp procedural pixel Sanskrit-like seed syllables between the 8 Dharma nodes:
      float segPhase = fract(oAng * 8.0 / 6.2831853);
      float glyphBand = step(0.24, segPhase) * step(segPhase, 0.76) * step(abs(rNorm - 0.745), 0.048);
      float glyphBars = step(0.32, sin(segPhase * 25.0 + rNorm * 42.0));
      runeGlyph = glyphBand * glyphBars * 0.88;
    }

    float goldMask = max(max(rimCore, spokeNode * 0.85), runeGlyph);
    if (rimOutline > 0.5 && goldMask < 0.3) {
      sealRgb = darkBronze;
      sealA = max(sealA, 0.74);
    }
    if (goldMask > 0.15) {
      vec3 gCol = mix(warmAmber, mix(buddhaGold, lotusIvory, 0.48 * gentlePulse), clamp(goldMask, 0.0, 1.0));
      sealRgb = gCol;
      sealA = max(sealA, clamp(goldMask * 0.88, 0.0, 0.88));
    }
  }

  // 2) Inner Sacred Chu Van (Van Tu) + 8-Petal Lotus Heart (rNorm <= 0.56) rotating slowly in opposite direction 2 (uInnerYaw):
  if (rNorm <= 0.57) {
    vec2 innerRot = rotate2d(centered, uInnerYaw) / 0.27;
    float iAng = atan(innerRot.y, innerRot.x);
    float innerRad = rNorm / 0.55;

    // Soft warm Bodhi inner medallion backing + 8-petal inner lotus ring:
    float innerPetalR = 0.86 + 0.10 * abs(cos(iAng * 4.0));
    if (innerRad <= innerPetalR) {
      sealRgb = mix(darkBronze, warmAmber * 0.45, (1.0 - innerRad) * 0.5);
      sealA = max(sealA, 0.36);
    }
    float dPetalRing = abs(innerRad - innerPetalR);
    if (dPetalRing <= 0.065) {
      bool isCore = dPetalRing <= 0.034;
      sealRgb = isCore ? mix(buddhaGold, lotusIvory, 0.35) : darkBronze;
      sealA = max(sealA, isCore ? 0.84 : 0.72);
    }

    // Center Sacred Buddhist Chu Van (sdBuddhistVanTu in [-1, 1] scaled cleanly inside the lotus heart):
    vec2 vanP = innerRot * 1.28;
    float dVan = sdBuddhistVanTu(vanP);
    if (dVan <= 0.095) {
      if (dVan <= 0.012) {
        float coreBright = clamp(0.45 + (-dVan) * 4.8, 0.0, 1.0) * gentlePulse;
        sealRgb = mix(buddhaGold, lotusIvory, coreBright * 0.78);
        sealA = 0.94;
      } else {
        // Crisp 1px antique bronze selection outline around Chu Van:
        sealRgb = darkBronze;
        sealA = max(sealA, 0.82);
      }
    }
  }

  float outA = sealA * uOpacity * vCliffAlpha * 0.88;
  if (outA <= 0.015) discard;
  gl_FragColor = vec4(min(vec3(0.92), sealRgb), clamp(outA, 0.0, 0.90));
}
`

export class Ws3dHeartMethodGroundSeal {
  public readonly mesh: THREE.Mesh
  public readonly material: THREE.ShaderMaterial
  private readonly geo: THREE.PlaneGeometry
  private readonly cliffAttr: THREE.BufferAttribute
  private readonly assetCache: Ws3dAssetCache | null
  private readonly fallbackTex: THREE.Texture

  private tcOuterTex: THREE.Texture | null = null
  private tcInnerTex: THREE.Texture | null = null
  private dcSanskritTex: THREE.Texture | null = null
  private tcRequested = false
  private dcRequested = false

  private lastMode: HeartGroundSealMode = 0
  private lastWx = Number.NaN
  private lastWz = Number.NaN
  private lastGroundBaseY = 0
  private lastConformFactor = Number.NaN
  private lastDiamM = 0
  private disposed = false

  constructor(fallbackTex: THREE.Texture, assetCache: Ws3dAssetCache | null) {
    this.fallbackTex = fallbackTex
    this.assetCache = assetCache
    this.geo = new THREE.PlaneGeometry(1, 1, GROUND_SEGMENTS, GROUND_SEGMENTS)
    this.cliffAttr = new THREE.BufferAttribute(
      new Float32Array(this.geo.getAttribute('position').count).fill(1),
      1,
    )
    this.geo.setAttribute('aCliffAlpha', this.cliffAttr)

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uOuterMap: { value: fallbackTex },
        uInnerMap: { value: fallbackTex },
        uHasOuterMap: { value: 0 },
        uHasInnerMap: { value: 0 },
        uMode: { value: 0 },
        uCol: { value: 0 },
        uRow: { value: 0 },
        uOuterYaw: { value: 0 },
        uInnerYaw: { value: 0 },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
      },
      vertexShader: HEART_GROUND_SEAL_VERT,
      fragmentShader: HEART_GROUND_SEAL_FRAG,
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

    this.mesh = new THREE.Mesh(this.geo, this.material)
    this.mesh.name = 'WS3D_HeartGroundSealMesh'
    this.mesh.renderOrder = 16
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.raycast = NOOP_RAYCAST
  }

  private loadLazyPixelSheet(key: string, path: string, onReady: (tex: THREE.Texture) => void): void {
    if (!this.assetCache) return
    void this.assetCache
      .loadTexture(key, path, {
        srgb: true,
        repeat: false,
        linearFilter: false,
        cacheFallback: false,
        fallbackColorHex: 0x000000,
      })
      .then((tex) => {
        if (this.disposed || tex instanceof THREE.DataTexture) return
        tex.magFilter = THREE.NearestFilter
        tex.minFilter = THREE.NearestFilter
        tex.generateMipmaps = false
        tex.wrapS = THREE.ClampToEdgeWrapping
        tex.wrapT = THREE.ClampToEdgeWrapping
        tex.needsUpdate = true
        onReady(tex)
      })
      .catch(() => undefined)
  }

  public invalidateCache(): void {
    this.lastWx = Number.NaN
    this.lastWz = Number.NaN
    this.lastConformFactor = Number.NaN
  }

  public getLastDiameterM(): number {
    return this.mesh.visible ? this.lastDiamM : 0
  }

  public sync(input: {
    readonly parentGroup: THREE.Group
    readonly mode: HeartGroundSealMode
    readonly elapsedSec: number
    readonly opacity: number
    readonly heroWx: number
    readonly heroFootY: number
    readonly heroWz: number
    readonly rootWorldX: number
    readonly rootWorldY: number
    readonly rootWorldZ: number
    readonly groundHeightFn?: (wx: number, wz: number) => number
  }): void {
    if (this.disposed) return
    if (input.mode === 0 || input.opacity <= 0.01) {
      this.mesh.visible = false
      if (this.mesh.parent) this.mesh.parent.remove(this.mesh)
      this.lastMode = 0
      this.lastDiamM = 0
      return
    }

    if (!this.mesh.parent) input.parentGroup.add(this.mesh)
    this.ensureModeTextures(input.mode)

    const diamM = input.mode === 1 ? 1.32 : 1.36
    const movedXZ =
      !Number.isFinite(this.lastWx)
      || Math.hypot(input.heroWx - this.lastWx, input.heroWz - this.lastWz) > 0.025

    if (movedXZ) {
      const rawGround = input.groundHeightFn ? input.groundHeightFn(input.heroWx, input.heroWz) : input.heroFootY
      this.lastGroundBaseY = Number.isFinite(rawGround) ? rawGround : input.heroFootY
    }
    const footY = Number.isFinite(input.heroFootY) ? input.heroFootY : this.lastGroundBaseY
    const conformFactor = input.groundHeightFn
      ? Math.max(0, 1 - Math.max(0, footY - this.lastGroundBaseY) / 0.22)
      : 0

    if (this.needsVertexRefresh(movedXZ, input.mode, diamM, conformFactor)) {
      this.conformVertices(input.heroWx, this.lastGroundBaseY, input.heroWz, diamM, conformFactor, input.groundHeightFn)
      this.lastWx = input.heroWx
      this.lastWz = input.heroWz
      this.lastDiamM = diamM
      this.lastConformFactor = conformFactor
      this.lastMode = input.mode
    }

    this.mesh.position.set(input.heroWx - input.rootWorldX, footY - input.rootWorldY, input.heroWz - input.rootWorldZ)
    this.mesh.visible = true
    this.applyModeUniforms(input.mode, input.elapsedSec, input.opacity)
  }

  private ensureModeTextures(mode: 1 | 2): void {
    if (mode === 1 && !this.tcRequested) {
      this.tcRequested = true
      this.loadLazyPixelSheet(THAI_CUC_OUTER_KEY, THAI_CUC_OUTER_PATH, (t) => { this.tcOuterTex = t })
      this.loadLazyPixelSheet(THAI_CUC_INNER_KEY, THAI_CUC_INNER_PATH, (t) => { this.tcInnerTex = t })
    } else if (mode === 2 && !this.dcRequested) {
      this.dcRequested = true
      this.loadLazyPixelSheet(DICH_CAN_SANSKRIT_KEY, DICH_CAN_SANSKRIT_PATH, (t) => { this.dcSanskritTex = t })
    }
  }

  private needsVertexRefresh(movedXZ: boolean, mode: HeartGroundSealMode, diamM: number, conformFactor: number): boolean {
    return (
      movedXZ
      || this.lastMode !== mode
      || Math.abs(diamM - this.lastDiamM) > 0.01
      || !Number.isFinite(this.lastConformFactor)
      || Math.abs(conformFactor - this.lastConformFactor) > 0.02
    )
  }

  private applyModeUniforms(mode: 1 | 2, elapsedSec: number, opacity: number): void {
    const frameIdx = Math.floor(elapsedSec * 10) % 8
    this.material.uniforms.uMode!.value = mode
    this.material.uniforms.uCol!.value = frameIdx % 4
    this.material.uniforms.uRow!.value = Math.floor(frameIdx / 4)
    this.material.uniforms.uTime!.value = elapsedSec
    this.material.uniforms.uOpacity!.value = Math.min(0.92, opacity)

    const outerTex = mode === 1 ? this.tcOuterTex : this.dcSanskritTex
    const innerTex = mode === 1 ? this.tcInnerTex : null
    this.material.uniforms.uOuterMap!.value = outerTex ?? this.fallbackTex
    this.material.uniforms.uInnerMap!.value = innerTex ?? this.fallbackTex
    this.material.uniforms.uHasOuterMap!.value = outerTex ? 1 : 0
    this.material.uniforms.uHasInnerMap!.value = innerTex ? 1 : 0
    this.material.uniforms.uOuterYaw!.value = mode === 1 ? -elapsedSec * 0.46 : -elapsedSec * 0.38
    this.material.uniforms.uInnerYaw!.value = mode === 1 ? elapsedSec * 0.64 : elapsedSec * 0.52
  }

  private conformVertices(
    wx: number,
    groundY: number,
    wz: number,
    diamM: number,
    conformFactor: number,
    groundHeightFn?: (x: number, z: number) => number,
  ): void {
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute
    const cols = GROUND_SEGMENTS + 1
    const flat = !groundHeightFn || conformFactor <= 0.005
    for (let i = 0; i < pos.count; i += 1) {
      const lx = ((i % cols) / GROUND_SEGMENTS - 0.5) * diamM
      const lz = (Math.floor(i / cols) / GROUND_SEGMENTS - 0.5) * diamM
      if (flat) {
        pos.setXYZ(i, lx, GROUND_LIFT_M, lz)
        this.cliffAttr.setX(i, 1)
        continue
      }
      const rawH = groundHeightFn(wx + lx, wz + lz)
      const rawDelta = Number.isFinite(rawH) ? rawH - groundY : 0
      const delta = rawDelta * conformFactor
      const absD = Math.abs(rawDelta)
      const rawFade =
        absD <= CLIFF_FADE_START_M
          ? 1
          : Math.max(0, 1 - (absD - CLIFF_FADE_START_M) / CLIFF_FADE_SPAN_M)
      const fade = 1 - (1 - rawFade) * conformFactor
      pos.setXYZ(i, lx, Math.max(-1.0, Math.min(1.4, delta)) + GROUND_LIFT_M, lz)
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
    this.material.dispose()
    this.tcOuterTex = null
    this.tcInnerTex = null
    this.dcSanskritTex = null
    this.assetCache?.disposeByPrefix('ws3d_heart_ground:')
    this.mesh.parent?.remove(this.mesh)
  }
}
