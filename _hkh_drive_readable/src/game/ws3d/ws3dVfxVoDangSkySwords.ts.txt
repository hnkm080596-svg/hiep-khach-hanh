// Zero-GC pooled pure Black & White Yin-Yang sky light beam renderer for Chan Vo That Tiet Kiem:
// overhead B&W sky lance condensation -> cubic-accelerated vertical light pillar plunge with
// dual-polarity ink/white helical ribbons -> impact flash (landing-only Bagua handled externally).
// Follows ws3d-vfx-shader-craft: fwidth AA (no-MSAA HalfFloatType), toneMapped: false, NormalBlending,
// strict smoothstep(edge0 < edge1), zero tonemapping/colorspace includes, zero blue/cyan tint.

import * as THREE from 'three'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

const NOOP_RAYCAST = (): void => undefined
const BEAM_POOL_SIZE = 16
const START_HEIGHT_M = 4.8
const SKY_ANCHOR_EXTRA_M = 1.55
const PLANT_HOLD_SEC = 0.22

const QUAD_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const SKY_BEAM_FRAG = /* glsl */ `
uniform float uTime;
uniform float uPhase;
uniform float uOpacity;
uniform float uHdr;
uniform float uImpactFlash;
varying vec2 vUv;

void main() {
  // vUv.x in [0..1] across beam width (center 0.5), vUv.y in [0..1] from impact tip (0) to sky top (1).
  float x = vUv.x * 2.0 - 1.0;
  float absX = abs(x);
  float aa = clamp(fwidth(vUv.x) * 1.45, 0.025, 0.24);

  // Sharp spearhead entry at bottom impact tip and clean atmospheric fade into sky top.
  float botEnv = smoothstep(0.0, 0.045, vUv.y);
  float topEnv = 1.0 - smoothstep(0.76, 1.0, vUv.y);
  float vEnv = botEnv * topEnv;
  if (vEnv <= 0.01) discard;

  // Slender ~50% thinner pure ivory-white inner laser core framed by crisp pitch-black sumi-e ink borders.
  float flashW = mix(1.0, 1.28, uImpactFlash);
  float coreHalf = mix(0.18, 0.10, vUv.y) * flashW;
  float inkHalf = coreHalf + 0.11;
  float coreMask = 1.0 - smoothstep(max(0.0, coreHalf - aa), coreHalf + aa, absX);
  float inkSheath = 1.0 - smoothstep(max(0.0, inkHalf - aa), inkHalf + aa, absX);

  // Dual counter-twisting Yin-Yang polarity ribbons (black ink + luminous white) plunging down the beam.
  float waveAng = vUv.y * 12.5 + uTime * 20.0 + uPhase;
  float helixAmp = mix(0.32, 0.22, vUv.y);
  float dWhiteRibbon = abs(x - sin(waveAng) * helixAmp);
  float dBlackRibbon = abs(x + sin(waveAng) * helixAmp);
  float ribbonFade = smoothstep(0.03, 0.14, vUv.y) * (1.0 - smoothstep(0.68, 0.94, vUv.y));
  float whiteRibCore = (1.0 - smoothstep(max(0.0, 0.055 - aa * 0.5), 0.105 + aa * 0.5, dWhiteRibbon)) * ribbonFade;
  float whiteRibInk = (1.0 - smoothstep(max(0.0, 0.11 - aa * 0.5), 0.175 + aa * 0.5, dWhiteRibbon)) * ribbonFade;
  float blackRibMask = (1.0 - smoothstep(max(0.0, 0.085 - aa * 0.5), 0.155 + aa * 0.5, dBlackRibbon)) * ribbonFade;
  // Front-half helix occlusion so the pitch-black Yin ribbon slices visibly across the ivory core.
  float blackInFront = smoothstep(-0.18, 0.22, cos(waveAng));

  float totalInk = clamp(max(inkSheath, max(whiteRibInk, blackRibMask)), 0.0, 1.0);
  float totalWhite = clamp(max(coreMask, whiteRibCore * 0.94) * (1.0 - blackRibMask * blackInFront * 0.96), 0.0, 1.0);
  float alpha = totalInk * vEnv * uOpacity;
  if (alpha <= 0.01) discard;

  // True linear HDR colors so ACES + sRGB OutputPass renders pitch-black #0d1118 ink & luminous #f4f8fc white.
  vec3 inkCol = vec3(0.004, 0.006, 0.009);
  vec3 whiteCol = vec3(0.905, 0.940, 0.975);
  // Selective HDR strictly on the tight inner laser core so glow stays crisp without neon bloat.
  float tightCore = 1.0 - smoothstep(0.0, max(0.06, coreHalf * 0.72), absX);
  float coreHdr = mix(0.96, uHdr, tightCore);
  vec3 col = mix(inkCol, whiteCol * coreHdr, totalWhite);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`

const STREAK_FRAG = /* glsl */ `
uniform float uOpacity;
uniform float uHdr;
varying vec2 vUv;
void main() {
  // Three crisp monochrome B&W vertical plunge streaks (center + 2 flanking ink/white filaments).
  float c0 = (1.0 - smoothstep(0.05, 0.15, abs(vUv.y - 0.50))) * smoothstep(0.0, 0.10, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
  float c1 = (1.0 - smoothstep(0.03, 0.10, abs(vUv.y - 0.18))) * smoothstep(0.08, 0.24, vUv.x) * (1.0 - smoothstep(0.76, 0.94, vUv.x)) * 0.80;
  float c2 = (1.0 - smoothstep(0.03, 0.10, abs(vUv.y - 0.82))) * smoothstep(0.12, 0.28, vUv.x) * (1.0 - smoothstep(0.72, 0.90, vUv.x)) * 0.76;
  float mask = clamp(max(c0, max(c1, c2)), 0.0, 1.0);
  float alpha = mask * uOpacity;
  if (alpha <= 0.01) discard;
  vec3 col = mix(vec3(0.004, 0.006, 0.009), vec3(0.89, 0.925, 0.955) * uHdr, smoothstep(0.32, 0.78, mask));
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
}
`

interface SkyBeamSlot {
  readonly beamMesh: THREE.Mesh
  readonly beamMat: THREE.ShaderMaterial
  readonly streakMesh: THREE.Mesh
  readonly streakMat: THREE.ShaderMaterial
  active: boolean
  elapsedSec: number
  gatherSec: number
  flightSec: number
  totalSec: number
  phaseRad: number
  wx: number
  groundY: number
  wz: number
}

export interface SpawnSkySwordInput {
  readonly wx: number
  readonly groundY: number
  readonly wz: number
  readonly anchorWx: number
  readonly anchorWz: number
  readonly starIndex: number
  readonly flightSec: number
  readonly attackSpeedScale: number
}

function createSkyBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPhase: { value: 0 },
      uOpacity: { value: 1 },
      uHdr: { value: 1.05 },
      uImpactFlash: { value: 0 },
    },
    vertexShader: QUAD_VERT,
    fragmentShader: SKY_BEAM_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export class Ws3dVfxVoDangSkySwordsPool {
  public readonly root = new THREE.Group()
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly beams: SkyBeamSlot[] = []
  private disposed = false

  constructor(_flipbookPool: Ws3dVfxPixelFlipbookPool, _fallbackTex: THREE.Texture) {
    this.root.name = 'WS3D_VoDangSkySwordsPool'
    this.root.raycast = NOOP_RAYCAST

    for (let i = 0; i < BEAM_POOL_SIZE; i += 1) {
      const beamMat = createSkyBeamMaterial()
      const beamMesh = new THREE.Mesh(this.quadGeo, beamMat)
      beamMesh.visible = false; beamMesh.frustumCulled = false; beamMesh.renderOrder = 24; beamMesh.raycast = NOOP_RAYCAST

      const streakMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uHdr: { value: 1.02 } },
        vertexShader: QUAD_VERT, fragmentShader: STREAK_FRAG,
        transparent: true, depthWrite: false, blending: THREE.NormalBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })
      const streakMesh = new THREE.Mesh(this.quadGeo, streakMat)
      streakMesh.visible = false; streakMesh.frustumCulled = false; streakMesh.renderOrder = 23; streakMesh.raycast = NOOP_RAYCAST

      this.root.add(streakMesh, beamMesh)
      this.beams.push({
        beamMesh, beamMat, streakMesh, streakMat,
        active: false, elapsedSec: 0, gatherSec: 0.14, flightSec: 0.28, totalSec: 0.50,
        phaseRad: i * 1.15, wx: 0, groundY: 0, wz: 0,
      })
    }
  }

  public spawnSword(input: SpawnSkySwordInput): void {
    if (this.disposed) return
    let slot = this.beams.find((s) => !s.active) ?? null
    if (!slot) {
      slot = this.beams.reduce((best, s) => (s.elapsedSec > best.elapsedSec ? s : best), this.beams[0]!)
    }
    const asScale = Math.max(0.6, Math.min(2.0, Number.isFinite(input.attackSpeedScale) ? input.attackSpeedScale : 1))
    const flightSec = Math.max(0.12, Math.min(0.6, Number.isFinite(input.flightSec) ? input.flightSec : 0.28 / asScale))
    slot.active = true
    slot.elapsedSec = 0
    slot.gatherSec = flightSec * 0.45
    slot.flightSec = flightSec
    slot.totalSec = flightSec + PLANT_HOLD_SEC / asScale
    slot.phaseRad = (Math.round(input.starIndex) % 7) * 0.92
    slot.wx = input.wx
    slot.groundY = input.groundY
    slot.wz = input.wz
    slot.beamMesh.visible = true
    this.syncBeamSlot(slot, 0)
  }

  private syncBeamSlot(slot: SkyBeamSlot, camYawRad: number): void {
    const t = slot.elapsedSec
    const skyTopY = slot.groundY + START_HEIGHT_M + SKY_ANCHOR_EXTRA_M
    let tipY = slot.groundY + START_HEIGHT_M
    let beamW = 0.28
    let opacity = 1
    let impactFlash = 0
    let hdr = 1.06
    let streakAlpha = 0

    if (t < slot.gatherSec) {
      const gU = Math.max(0, Math.min(1, t / Math.max(0.02, slot.gatherSec)))
      tipY = slot.groundY + START_HEIGHT_M - gU * 0.45
      beamW = 0.18 + gU * 0.10
      opacity = Math.min(1, 0.38 + gU * 0.62)
    } else if (t < slot.flightSec) {
      const pU = Math.max(0, Math.min(1, (t - slot.gatherSec) / Math.max(0.02, slot.flightSec - slot.gatherSec)))
      const easeCubic = pU * pU * (0.35 + 0.65 * pU)
      tipY = slot.groundY + (START_HEIGHT_M - 0.45) * (1 - easeCubic) + 0.04
      beamW = 0.28 + easeCubic * 0.08
      hdr = 1.08 + easeCubic * 0.14
      streakAlpha = Math.sin(pU * Math.PI) * 0.88
    } else {
      const holdU = Math.max(0, Math.min(1, (t - slot.flightSec) / Math.max(0.04, slot.totalSec - slot.flightSec)))
      tipY = slot.groundY + 0.04
      impactFlash = Math.max(0, 1 - holdU * 2.4)
      beamW = 0.40 * (1 - holdU * 0.68)
      hdr = impactFlash > 0.05 ? 1.24 : 0.98
      opacity = 1 - holdU * holdU
    }

    const beamH = Math.max(2.2, skyTopY - tipY)
    slot.beamMesh.position.set(slot.wx, tipY + beamH * 0.5, slot.wz)
    slot.beamMesh.rotation.set(0, camYawRad, 0, 'YXZ')
    slot.beamMesh.scale.set(beamW, beamH, 1)
    slot.beamMat.uniforms.uTime!.value = t
    slot.beamMat.uniforms.uPhase!.value = slot.phaseRad
    slot.beamMat.uniforms.uOpacity!.value = opacity
    slot.beamMat.uniforms.uHdr!.value = hdr
    slot.beamMat.uniforms.uImpactFlash!.value = impactFlash

    slot.streakMesh.visible = streakAlpha > 0.02
    if (slot.streakMesh.visible) {
      slot.streakMesh.position.set(slot.wx, tipY + beamH * 0.52, slot.wz)
      slot.streakMesh.rotation.set(0, camYawRad, Math.PI * 0.5, 'YXZ')
      slot.streakMesh.scale.set(Math.min(4.2, beamH * 0.78), 0.38, 1)
      slot.streakMat.uniforms.uOpacity!.value = streakAlpha
    }
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.beams) {
      if (!slot.active) continue
      slot.elapsedSec += dt
      if (slot.elapsedSec >= slot.totalSec) {
        slot.active = false
        slot.beamMesh.visible = false
        slot.streakMesh.visible = false
        continue
      }
      this.syncBeamSlot(slot, camYawRad)
    }
  }

  public getActiveCount(): number {
    let count = 0
    for (const s of this.beams) if (s.active) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.quadGeo.dispose()
    for (const s of this.beams) { s.beamMat.dispose(); s.streakMat.dispose() }
    this.beams.length = 0
    this.root.parent?.remove(this.root)
  }
}
