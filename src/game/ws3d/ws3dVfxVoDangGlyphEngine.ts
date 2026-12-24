// Zero-GC 3D Calligraphy Live-Drawing Engine for Vo Dang Branch 3:
//   1) Huyen Hu Diem Huyet: Single live-drawn curved Chinese brush slash (don but round head -> lo phong razor tail)
//   2) Ngan Cau Thiet Hoach: Deterministic 6-tier character ladder (2 -> 4 -> 8 -> 11 -> 15 -> 16 strokes) with
//      FIXED draw duration per character -> Smooth Sumi-e Black to Deep Vermilion transition (ZERO white flash!) + Stroke-Blade Eruption!
//   3) Y Thien Do Long Cong: 1.5x scaled waist-to-shoulder calligraphy VFX particles spiralling around hero

import * as THREE from 'three'
import { Ws3dAssetCache } from './ws3dAssets'
import {
  charBrushRadiusAtU,
  computeFixedDurationBrushSpeed,
  evalPointAtArc,
  FIXED_LIFT_PAUSE_SEC,
  LIVE_CANVAS_SIZE,
  prepareCharacterStrokes,
  slashBrushRadiusAtU,
  Ws3dVfxVoDangStrokeBladePool,
  type PreparedStroke,
} from './ws3dVfxVoDangBrushBlades'
import { HANZI_22_LIVE_STROKES, type HanziCharacterStrokes } from './ws3dVfxVoDangHanziMedians'

const NOOP_RAYCAST = (): void => undefined
const ATLAS_FX_ID = 'combat/vd-thu-phap-24chars-atlas'
const ATLAS_REL_PATH = 'assets/hd2d/fx/vd_thu_phap_24chars_atlas.webp'
const MAX_HERO_PARTICLE_SLOTS = 48
const LIVE_BRUSH_SLOTS = 8
const SLASH_BRUSH_SPEED_PX_PER_SEC = 610

export const POEM_24_TO_ATLAS_ROW: readonly number[] = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
  12, 13, 14, 15, 16, 10, 14, 17, 18, 19, 20, 21,
]

export interface NganCauGlyphTierMeta {
  readonly tierIndex: number
  readonly atlasRow: number
  readonly strokeCount: number
  readonly minAttackSpeed: number
  readonly fixedDrawSec: number
  readonly sizeM: number
  readonly blastScale: number
}

// Deterministic 6-character ascending stroke-count ladder (Dao 2 -> Thien 4 -> Vo 8 -> Do 11 -> Phong 15 -> Long 16)
export const NGAN_CAU_6_TIERS: readonly NganCauGlyphTierMeta[] = [
  { tierIndex: 0, atlasRow: 5, strokeCount: 2, minAttackSpeed: 0.60, fixedDrawSec: 0.242, sizeM: 1.44, blastScale: 1.00 },
  { tierIndex: 1, atlasRow: 10, strokeCount: 4, minAttackSpeed: 1.00, fixedDrawSec: 0.325, sizeM: 1.54, blastScale: 1.12 },
  { tierIndex: 2, atlasRow: 0, strokeCount: 8, minAttackSpeed: 1.18, fixedDrawSec: 0.450, sizeM: 1.64, blastScale: 1.25 },
  { tierIndex: 3, atlasRow: 6, strokeCount: 11, minAttackSpeed: 1.38, fixedDrawSec: 0.575, sizeM: 1.74, blastScale: 1.38 },
  { tierIndex: 4, atlasRow: 21, strokeCount: 15, minAttackSpeed: 1.62, fixedDrawSec: 0.700, sizeM: 1.86, blastScale: 1.52 },
  { tierIndex: 5, atlasRow: 7, strokeCount: 16, minAttackSpeed: 1.85, fixedDrawSec: 0.785, sizeM: 1.98, blastScale: 1.66 },
]

const SINGLE_BRUSH_SLASH_VARIANTS: readonly HanziCharacterStrokes[] = [
  [[[15, 19], [28, 30], [44, 45], [62, 63], [75, 75], [84, 82]]],
  [[[81, 19], [68, 30], [52, 45], [34, 63], [21, 75], [12, 82]]],
  [[[14, 74], [27, 62], [45, 48], [63, 34], [76, 24], [84, 18]]],
  [[[82, 74], [69, 62], [51, 48], [33, 34], [20, 24], [12, 18]]],
]

const PREPARED_22_CHARS = HANZI_22_LIVE_STROKES.map(prepareCharacterStrokes)
const PREPARED_SLASH_VARIANTS = SINGLE_BRUSH_SLASH_VARIANTS.map(prepareCharacterStrokes)

const ATLAS_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const ATLAS_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uRow;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  if (uHasMap < 0.5) discard;
  vec2 cellLocal = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.006, 0.994);
  vec2 cellUv = vec2((7.0 + cellLocal.x) / 8.0, 1.0 - (uRow + cellLocal.y) / 22.0);
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = clamp(tex.a * uOpacity, 0.0, 1.0);
  if (alpha <= 0.02) discard;
  gl_FragColor = vec4(tex.rgb, alpha);
}
`

const LIVE_BRUSH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uOpacity;
uniform vec2 uTipUv;
uniform float uTipActive;
uniform float uIgnite;
uniform float uEchoMode;
varying vec2 vUv;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  vec3 baseRgb = tex.rgb;
  float alpha = tex.a;

  if (uTipActive > 0.01) {
    float tipDist = distance(vUv, uTipUv);
    float tipCore = uTipActive * smoothstep(0.036, 0.008, tipDist);
    float tipHalo = uTipActive * smoothstep(0.058, 0.020, tipDist) * 0.55;
    if (tipHalo > 0.01) {
      vec3 nibCol = mix(vec3(0.28, 0.08, 0.07), vec3(0.76, 0.15, 0.11), smoothstep(0.035, 0.008, tipDist));
      float nibA = max(tipCore, tipHalo);
      baseRgb = mix(baseRgb, nibCol, clamp(nibA / max(0.01, max(alpha, nibA)), 0.0, 1.0));
      alpha = max(alpha, nibA);
    }
  }

  // Smooth, direct Sumi-e Black -> Deep Mahogany -> Cinnabar Red gradient (ZERO intermediate white/silver stage!)
  float smoothRed = smoothstep(0.0, 1.0, clamp(uIgnite, 0.0, 1.0));
  float luma = dot(baseRgb, vec3(0.299, 0.587, 0.114));
  float inkMask = smoothstep(0.82, 0.24, luma);

  if (uEchoMode > 0.5) {
    float echoA = clamp(alpha * inkMask * uOpacity, 0.0, 1.0);
    if (echoA <= 0.015) discard;
    vec3 echoCol = mix(vec3(0.18, 0.06, 0.06), vec3(0.80, 0.15, 0.11), smoothRed);
    gl_FragColor = vec4(echoCol, echoA);
    return;
  }

  if (smoothRed > 0.005 && alpha > 0.01) {
    vec3 deepMahogany = vec3(0.36, 0.07, 0.06);
    vec3 vermilionInk = vec3(0.80, 0.15, 0.11);
    vec3 warmedInk = smoothRed < 0.5
      ? mix(baseRgb, deepMahogany, (smoothRed * 2.0) * inkMask)
      : mix(mix(baseRgb, deepMahogany, inkMask), vermilionInk, ((smoothRed - 0.5) * 2.0) * inkMask);
    // Paper halo fades out gently as the ink warms to vermilion so no bright white border flashes
    float paperSuppress = mix(1.0, inkMask, smoothRed * 0.78);
    baseRgb = warmedInk;
    alpha *= paperSuppress;
  }

  alpha = clamp(alpha * uOpacity, 0.0, 1.0);
  if (alpha <= 0.015) discard;
  gl_FragColor = vec4(min(vec3(0.90), baseRgb), alpha);
}
`

interface HeroGlyphParticleSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  active: boolean
  atlasRow: number
  elapsedSec: number
  delaySec: number
  ttlSec: number
  helixIndex: number
  baseAngleRad: number
  baseSizeM: number
}

type LiveBrushMode = 'explode_char' | 'single_slash'

interface LiveBrushSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  readonly echoMesh: THREE.Mesh
  readonly echoMat: THREE.ShaderMaterial
  readonly tex: THREE.DataTexture
  readonly rgba: Uint8Array
  readonly paper: Float32Array
  readonly ink: Float32Array
  active: boolean
  mode: LiveBrushMode
  groundPlane: boolean
  groundYawRad: number
  delayRemainSec: number
  wx: number
  wy: number
  wz: number
  baseSizeM: number
  blastScale: number
  asScale: number
  brushSpeedPxPerSec: number
  liftPauseSec: number
  strokes: readonly PreparedStroke[]
  strokeIdx: number
  strokeArcPx: number
  liftRemainSec: number
  postElapsedSec: number
  finishedDrawing: boolean
  explodeFired: boolean
  onExplode: (() => void) | null
}

function stampLiveBrushDab(slot: LiveBrushSlot, cx: number, cy: number, rInk: number): void {
  const S = LIVE_CANVAS_SIZE
  const rPaper = rInk + 2.3
  const x0 = Math.max(2, Math.floor(cx - rPaper - 1))
  const x1 = Math.min(S - 3, Math.ceil(cx + rPaper + 1))
  const y0 = Math.max(2, Math.floor(cy - rPaper - 1))
  const y1 = Math.min(S - 3, Math.ceil(cy + rPaper + 1))

  for (let py = y0; py <= y1; py += 1) {
    const texRow = S - 1 - py
    for (let px = x0; px <= x1; px += 1) {
      const d = Math.hypot(px - cx, py - cy)
      if (d > rPaper) continue
      const cellIdx = py * S + px
      const pCov = Math.min(1, (rPaper - d) / 2.2) * 0.78
      if (pCov > slot.paper[cellIdx]!) slot.paper[cellIdx] = pCov
      if (d <= rInk + 0.85) {
        const kCov = Math.min(1, (rInk + 0.85 - d) / 1.35)
        if (kCov > slot.ink[cellIdx]!) slot.ink[cellIdx] = kCov
      }
      const p = slot.paper[cellIdx]!
      const k = slot.ink[cellIdx]!
      const outA = k + p * (1 - k)
      if (outA <= 0.005) continue
      const off = (texRow * S + px) * 4
      slot.rgba[off] = Math.round((14 * k + 238 * p * (1 - k)) / outA)
      slot.rgba[off + 1] = Math.round((16 * k + 231 * p * (1 - k)) / outA)
      slot.rgba[off + 2] = Math.round((21 * k + 214 * p * (1 - k)) / outA)
      slot.rgba[off + 3] = Math.round(Math.min(1, outA) * 255)
    }
  }
}

export class Ws3dVfxVoDangGlyphEngine {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache | null
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly bladePool: Ws3dVfxVoDangStrokeBladePool
  private readonly heroSlots: HeroGlyphParticleSlot[] = []
  private readonly brushSlots: LiveBrushSlot[] = []
  private atlasTex: THREE.Texture | null = null
  private loadingAtlas = false
  private heroWx = 0
  private heroFootY = 0
  private heroWz = 0
  private lastCamYawRad = 0
  private heroCursor = 0
  private brushCursor = 0
  private slashVariantCursor = 0
  private disposed = false

  constructor(assetCache: Ws3dAssetCache | null, fallbackTex: THREE.Texture) {
    this.root.name = 'WS3D_VoDangCalligraphyGlyphs'
    this.root.raycast = NOOP_RAYCAST
    this.assetCache = assetCache
    this.bladePool = new Ws3dVfxVoDangStrokeBladePool(this.quadGeo)
    this.root.add(this.bladePool.root)

    for (let i = 0; i < MAX_HERO_PARTICLE_SLOTS; i += 1) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uRow: { value: 0 }, uOpacity: { value: 1 } },
        vertexShader: ATLAS_VERT, fragmentShader: ATLAS_FRAG,
        transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 22; mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.heroSlots.push({
        mesh, mat, active: false, atlasRow: 0, elapsedSec: 0, delaySec: 0, ttlSec: 0.45,
        helixIndex: 0, baseAngleRad: 0, baseSizeM: 0.30,
      })
    }

    for (let i = 0; i < LIVE_BRUSH_SLOTS; i += 1) {
      const rgba = new Uint8Array(LIVE_CANVAS_SIZE * LIVE_CANVAS_SIZE * 4)
      const tex = new THREE.DataTexture(rgba, LIVE_CANVAS_SIZE, LIVE_CANVAS_SIZE, THREE.RGBAFormat)
      tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter
      tex.generateMipmaps = false; tex.needsUpdate = true

      const makeLiveMat = (echoMode: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: tex }, uOpacity: { value: 1 }, uTipUv: { value: new THREE.Vector2(0.5, 0.5) },
          uTipActive: { value: 0 }, uIgnite: { value: 0 }, uEchoMode: { value: echoMode },
        },
        vertexShader: ATLAS_VERT, fragmentShader: LIVE_BRUSH_FRAG,
        transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
      })

      const mat = makeLiveMat(0)
      const echoMat = makeLiveMat(1)
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false; mesh.frustumCulled = false; mesh.renderOrder = 23; mesh.raycast = NOOP_RAYCAST
      const echoMesh = new THREE.Mesh(this.quadGeo, echoMat)
      echoMesh.visible = false; echoMesh.frustumCulled = false; echoMesh.renderOrder = 22; echoMesh.raycast = NOOP_RAYCAST
      this.root.add(echoMesh, mesh)
      this.brushSlots.push({
        mesh, mat, echoMesh, echoMat, tex, rgba,
        paper: new Float32Array(LIVE_CANVAS_SIZE * LIVE_CANVAS_SIZE),
        ink: new Float32Array(LIVE_CANVAS_SIZE * LIVE_CANVAS_SIZE),
        active: false, mode: 'explode_char', groundPlane: false, groundYawRad: 0, delayRemainSec: 0,
        wx: 0, wy: 0, wz: 0, baseSizeM: 1.54, blastScale: 1, asScale: 1,
        brushSpeedPxPerSec: 360, liftPauseSec: FIXED_LIFT_PAUSE_SEC,
        strokes: PREPARED_22_CHARS[0]!, strokeIdx: 0, strokeArcPx: 0,
        liftRemainSec: 0, postElapsedSec: 0, finishedDrawing: false, explodeFired: false, onExplode: null,
      })
    }
  }

  public ensureAtlasLoaded(): void {
    if (this.disposed || this.atlasTex || this.loadingAtlas || !this.assetCache) return
    this.loadingAtlas = true
    void this.assetCache.loadTexture(Ws3dAssetCache.fxSheetKey(ATLAS_FX_ID), ATLAS_REL_PATH, {
      srgb: true, repeat: false, linearFilter: true, cacheFallback: false,
    }).then((tex) => {
      this.loadingAtlas = false
      if (this.disposed || tex instanceof THREE.DataTexture) return
      this.atlasTex = tex
      for (const s of this.heroSlots) {
        if (s.active) {
          s.mat.uniforms.uMap!.value = tex
          s.mat.uniforms.uHasMap!.value = 1
        }
      }
    }).catch(() => {
      this.loadingAtlas = false
    })
  }

  public syncHeroAnchor(heroWx: number, heroFootY: number, heroWz: number): void {
    if (Number.isFinite(heroWx)) this.heroWx = heroWx
    if (Number.isFinite(heroFootY)) this.heroFootY = heroFootY
    if (Number.isFinite(heroWz)) this.heroWz = heroWz
  }

  private syncBrushMeshRotation(slot: LiveBrushSlot, camYawRad: number): void {
    if (slot.groundPlane) slot.mesh.rotation.set(-Math.PI * 0.5, slot.groundYawRad, 0, 'YXZ')
    else slot.mesh.rotation.set(0, camYawRad, 0, 'XYZ')
  }

  private initLiveBrushSlot(opts: {
    readonly slot: LiveBrushSlot
    readonly mode: LiveBrushMode
    readonly strokes: readonly PreparedStroke[]
    readonly wx: number
    readonly wy: number
    readonly wz: number
    readonly baseSizeM: number
    readonly blastScale: number
    readonly asScale: number
    readonly brushSpeedPxPerSec: number
    readonly liftPauseSec: number
    readonly delaySec: number
    readonly groundPlane?: boolean
    readonly groundYawRad?: number
    readonly onExplode: (() => void) | null
  }): void {
    const { slot } = opts
    slot.rgba.fill(0); slot.paper.fill(0); slot.ink.fill(0)
    slot.active = true; slot.mode = opts.mode; slot.delayRemainSec = Math.max(0, opts.delaySec)
    slot.groundPlane = Boolean(opts.groundPlane); slot.groundYawRad = opts.groundYawRad ?? 0
    slot.wx = opts.wx; slot.wy = opts.wy; slot.wz = opts.wz
    slot.baseSizeM = opts.baseSizeM; slot.blastScale = opts.blastScale
    slot.asScale = Math.max(0.75, Math.min(1.8, opts.asScale))
    slot.brushSpeedPxPerSec = opts.brushSpeedPxPerSec; slot.liftPauseSec = opts.liftPauseSec
    slot.strokes = opts.strokes; slot.strokeIdx = 0; slot.strokeArcPx = 0
    slot.liftRemainSec = 0; slot.postElapsedSec = 0
    slot.finishedDrawing = false; slot.explodeFired = false; slot.onExplode = opts.onExplode

    const firstPt = slot.strokes[0]!.pts[0]!
    stampLiveBrushDab(slot, firstPt[0], firstPt[1], opts.mode === 'single_slash' ? slashBrushRadiusAtU(0) : charBrushRadiusAtU(0))
    slot.tex.needsUpdate = true
    ;(slot.mat.uniforms.uTipUv!.value as THREE.Vector2).set(firstPt[0] / LIVE_CANVAS_SIZE, 1 - firstPt[1] / LIVE_CANVAS_SIZE)
    slot.mat.uniforms.uTipActive!.value = 1; slot.mat.uniforms.uIgnite!.value = 0; slot.mat.uniforms.uOpacity!.value = 1
    slot.mesh.position.set(opts.wx, opts.wy, opts.wz)
    slot.mesh.scale.set(opts.baseSizeM, opts.baseSizeM, 1)
    this.syncBrushMeshRotation(slot, this.lastCamYawRad)
    slot.mesh.visible = slot.delayRemainSec <= 1e-4
    slot.echoMesh.visible = false
  }

  public spawnLiveBrushSlash(opts: {
    readonly wx: number
    readonly wy: number
    readonly wz: number
    readonly asScale: number
    readonly delaySec?: number
    readonly sizeM?: number
    readonly groundPlane?: boolean
    readonly groundYawRad?: number
  }): void {
    const strokes = PREPARED_SLASH_VARIANTS[this.slashVariantCursor++ % PREPARED_SLASH_VARIANTS.length]!
    const slot = this.brushSlots.find((s) => !s.active) ?? this.brushSlots[this.brushCursor++ % LIVE_BRUSH_SLOTS]!
    this.initLiveBrushSlot({
      slot, mode: 'single_slash', strokes,
      wx: opts.wx, wy: opts.wy, wz: opts.wz,
      baseSizeM: opts.sizeM ?? 3.92, blastScale: 1, asScale: opts.asScale,
      brushSpeedPxPerSec: SLASH_BRUSH_SPEED_PX_PER_SEC, liftPauseSec: 0,
      delaySec: opts.delaySec ?? 0,
      groundPlane: opts.groundPlane ?? true,
      groundYawRad: opts.groundYawRad ?? 0,
      onExplode: null,
    })
  }

  public spawnLiveTargetBrushCharacter(opts: {
    readonly tierIndex: number
    readonly wx: number
    readonly wy: number
    readonly wz: number
    readonly onExplode: (tierMeta: NganCauGlyphTierMeta) => void
  }): void {
    const clampedIdx = Math.max(0, Math.min(NGAN_CAU_6_TIERS.length - 1, opts.tierIndex))
    const tier = NGAN_CAU_6_TIERS[clampedIdx]!
    const strokes = PREPARED_22_CHARS[tier.atlasRow]!
    const timing = computeFixedDurationBrushSpeed(strokes, tier.fixedDrawSec)
    const slot = this.brushSlots.find((s) => !s.active) ?? this.brushSlots[this.brushCursor++ % LIVE_BRUSH_SLOTS]!
    this.initLiveBrushSlot({
      slot, mode: 'explode_char', strokes,
      wx: opts.wx, wy: opts.wy, wz: opts.wz,
      baseSizeM: tier.sizeM, blastScale: tier.blastScale, asScale: 1.0,
      brushSpeedPxPerSec: timing.speedPxPerSec, liftPauseSec: timing.liftSec,
      delaySec: 0, onExplode: () => opts.onExplode(tier),
    })
  }

  public spawnHeroShoulderCalligraphyCoil(opts: {
    readonly heroWx: number
    readonly heroFootY: number
    readonly heroWz: number
    readonly aimYawRad: number
    readonly asScale: number
    readonly isClimax: boolean
  }): void {
    this.ensureAtlasLoaded()
    this.syncHeroAnchor(opts.heroWx, opts.heroFootY, opts.heroWz)
    const ttl = 0.56 / opts.asScale
    const pSize = opts.isClimax ? 0.36 : 0.30

    for (let i = 0; i < 24; i += 1) {
      const s = this.heroSlots[this.heroCursor++ % MAX_HERO_PARTICLE_SLOTS]!
      const row = POEM_24_TO_ATLAS_ROW[i]!
      s.active = true; s.atlasRow = row; s.elapsedSec = 0
      s.delaySec = (i * 0.0095) / opts.asScale; s.ttlSec = ttl; s.helixIndex = i
      s.baseAngleRad = opts.aimYawRad - 1.1; s.baseSizeM = pSize
      s.mat.uniforms.uRow!.value = row; s.mat.uniforms.uOpacity!.value = 0
      if (this.atlasTex) {
        s.mat.uniforms.uMap!.value = this.atlasTex; s.mat.uniforms.uHasMap!.value = 1
      } else {
        s.mat.uniforms.uHasMap!.value = this.assetCache ? 0 : 1
      }
      s.mesh.visible = false
    }
  }

  private stepPostDrawSlash(slot: LiveBrushSlot, dtSec: number): void {
    slot.mat.uniforms.uTipActive!.value = 0
    slot.postElapsedSec += dtSec
    const u = Math.min(1, slot.postElapsedSec / Math.max(0.04, 0.19 / Math.sqrt(slot.asScale)))
    const sc = slot.baseSizeM * (1.0 + 0.06 * Math.sin(Math.min(1, u * 2.2) * Math.PI * 0.5))
    slot.mesh.scale.set(sc, sc, 1)
    slot.mat.uniforms.uIgnite!.value = 0
    slot.mat.uniforms.uOpacity!.value = 1 - u * u
    if (u >= 1) {
      slot.active = false; slot.mesh.visible = false
    }
  }

  // Smooth continuous 1-sweep transition from Sumi-e Black -> Cinnabar Red across 0.28s (ZERO white step!)
  private stepPostDrawExplodeChar(slot: LiveBrushSlot, dtSec: number, camYawRad: number): void {
    slot.mat.uniforms.uTipActive!.value = 0
    slot.postElapsedSec += dtSec
    const totalDur = 0.28
    const uAll = Math.min(1, slot.postElapsedSec / totalDur)
    const lockFrac = 0.22

    // Continuous smooth red shift from 0 -> 1 over the entire post-draw lifecycle
    slot.mat.uniforms.uIgnite!.value = uAll
    slot.echoMat.uniforms.uIgnite!.value = Math.min(1, uAll * 1.15)

    if (uAll <= lockFrac) {
      const lu = uAll / lockFrac
      const sc = slot.baseSizeM * (1.0 + 0.08 * lu)
      slot.mesh.scale.set(sc, sc, 1)
      slot.mat.uniforms.uOpacity!.value = 1
      return
    }

    if (!slot.explodeFired) {
      slot.explodeFired = true
      this.bladePool.spawnEruption({
        strokes: slot.strokes, wx: slot.wx, wy: slot.wy, wz: slot.wz,
        baseSizeM: slot.baseSizeM, blastScale: slot.blastScale,
      })
      const cb = slot.onExplode
      slot.onExplode = null
      cb?.()
    }

    const bu = (uAll - lockFrac) / (1 - lockFrac)
    const easeOut = 1 - Math.pow(1 - bu, 2.4)
    const coreSc = slot.baseSizeM * (1.08 + 0.62 * easeOut)
    slot.mesh.scale.set(coreSc, coreSc, 1)
    slot.mat.uniforms.uOpacity!.value = Math.max(0, Math.pow(1 - bu, 1.7))

    const echoSc = slot.baseSizeM * (1.10 + 1.35 * slot.blastScale * easeOut)
    slot.echoMesh.position.set(slot.wx, slot.wy, slot.wz)
    slot.echoMesh.scale.set(echoSc, echoSc, 1)
    slot.echoMesh.rotation.set(0, camYawRad, 0)
    slot.echoMat.uniforms.uOpacity!.value = Math.max(0, (1 - bu) * 0.78)
    slot.echoMesh.visible = bu < 0.98

    if (uAll >= 1) {
      slot.active = false; slot.mesh.visible = false; slot.echoMesh.visible = false
    }
  }

  private advanceBrushStrokeDrawing(slot: LiveBrushSlot, dtSec: number): void {
    const speedScale = slot.mode === 'single_slash' ? Math.sqrt(slot.asScale) : 1.0
    const isSlash = slot.mode === 'single_slash'
    let budgetSec = dtSec
    let dirtied = false

    while (budgetSec > 1e-5 && !slot.finishedDrawing) {
      if (slot.liftRemainSec > 0) {
        slot.mat.uniforms.uTipActive!.value = 0
        const consume = Math.min(budgetSec, slot.liftRemainSec)
        slot.liftRemainSec -= consume; budgetSec -= consume
        if (slot.liftRemainSec > 1e-5) break
      }
      const st = slot.strokes[slot.strokeIdx]
      if (!st) {
        slot.finishedDrawing = true; break
      }
      const speedPx = slot.brushSpeedPxPerSec * speedScale
      const advancePx = Math.min(st.totalLen - slot.strokeArcPx, budgetSec * speedPx)
      const nextArc = slot.strokeArcPx + advancePx
      const steps = Math.max(1, Math.ceil(advancePx / 1.05))
      for (let k = 1; k <= steps; k += 1) {
        const arc = slot.strokeArcPx + (advancePx * k) / steps
        const u = arc / st.totalLen
        const pt = evalPointAtArc(st, arc)
        stampLiveBrushDab(slot, pt[0], pt[1], isSlash ? slashBrushRadiusAtU(u) : charBrushRadiusAtU(u))
        if (k === steps) {
          ;(slot.mat.uniforms.uTipUv!.value as THREE.Vector2).set(pt[0] / LIVE_CANVAS_SIZE, 1 - pt[1] / LIVE_CANVAS_SIZE)
          slot.mat.uniforms.uTipActive!.value = 1
        }
      }
      dirtied = true
      slot.strokeArcPx = nextArc
      budgetSec -= advancePx / speedPx

      if (slot.strokeArcPx >= st.totalLen - 1e-3) {
        slot.strokeIdx += 1; slot.strokeArcPx = 0
        if (slot.strokeIdx >= slot.strokes.length) {
          slot.finishedDrawing = true; slot.mat.uniforms.uTipActive!.value = 0
        } else {
          slot.liftRemainSec = slot.liftPauseSec
        }
      }
    }
    if (dirtied) slot.tex.needsUpdate = true
  }

  private stepLiveBrushSlot(slot: LiveBrushSlot, dtSec: number, camYawRad: number): void {
    if (slot.delayRemainSec > 0) {
      slot.delayRemainSec -= dtSec
      if (slot.delayRemainSec > 0) return
      slot.mesh.visible = true
    }
    this.syncBrushMeshRotation(slot, camYawRad)
    if (slot.finishedDrawing) {
      if (slot.mode === 'single_slash') this.stepPostDrawSlash(slot, dtSec)
      else this.stepPostDrawExplodeChar(slot, dtSec, camYawRad)
      return
    }
    this.advanceBrushStrokeDrawing(slot, dtSec)
  }

  public syncCameraYaw(camYawRad: number): void {
    this.lastCamYawRad = camYawRad
    for (const s of this.heroSlots) if (s.active && s.mesh.visible) s.mesh.rotation.set(0, camYawRad, 0)
    for (const b of this.brushSlots) {
      if (!b.active) continue
      if (b.mesh.visible) this.syncBrushMeshRotation(b, camYawRad)
      if (b.echoMesh.visible) b.echoMesh.rotation.set(0, camYawRad, 0)
    }
  }

  public update(dtSec: number, camYawRad: number, heroWx?: number, heroFootY?: number, heroWz?: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    if (heroWx !== undefined && heroFootY !== undefined && heroWz !== undefined) {
      this.syncHeroAnchor(heroWx, heroFootY, heroWz)
    }
    for (const b of this.brushSlots) if (b.active) this.stepLiveBrushSlot(b, dtSec, camYawRad)
    this.bladePool.update(dtSec, camYawRad)

    for (const s of this.heroSlots) {
      if (!s.active) continue
      if (s.delaySec > 0) {
        s.delaySec -= dtSec
        if (s.delaySec > 0) continue
        s.elapsedSec = -s.delaySec; s.delaySec = 0
      } else {
        s.elapsedSec += dtSec
      }
      if (s.elapsedSec >= s.ttlSec) {
        s.active = false; s.mesh.visible = false; continue
      }
      const p = Math.min(1, s.elapsedSec / Math.max(0.05, s.ttlSec))
      const u = s.helixIndex / 23
      const fadeIn = Math.min(1, s.elapsedSec / 0.045)
      const fadeOut = p > 0.70 ? Math.max(0, (1 - p) / 0.30) : 1
      const rad = 0.66 + 0.12 * Math.sin(u * Math.PI) + 0.035 * Math.sin(u * 6.0 - s.elapsedSec * 9.0)
      const theta = s.baseAngleRad + u * (Math.PI * 2.15) + s.elapsedSec * 1.45
      const dy = 0.14 + u * 1.14 + Math.sin(u * 5.0 - s.elapsedSec * 8.5) * 0.03
      s.mat.uniforms.uOpacity!.value = fadeIn * fadeOut * 0.92
      s.mesh.position.set(this.heroWx + Math.cos(theta) * rad, this.heroFootY + dy, this.heroWz + Math.sin(theta) * rad)
      s.mesh.scale.set(s.baseSizeM, s.baseSizeM, 1)
      s.mesh.rotation.set(0, camYawRad, 0)
      s.mesh.visible = true
    }
  }

  public getActiveCount(): number {
    let n = this.bladePool.getActiveCount()
    for (const s of this.heroSlots) if (s.active) n += 1
    for (const b of this.brushSlots) if (b.active) n += 1
    return n
  }

  public getActiveLiveBrushCount(): number {
    let n = 0
    for (const b of this.brushSlots) if (b.active) n += 1
    return n
  }

  public getActiveSlashBrushCount(): number {
    let n = 0
    for (const b of this.brushSlots) if (b.active && b.mode === 'single_slash') n += 1
    return n
  }

  public getActiveSlashBrushSnapshots(): readonly {
    readonly wx: number; readonly wy: number; readonly wz: number
    readonly baseSizeM: number; readonly groundPlane: boolean; readonly groundYawRad: number; readonly rotX: number
  }[] {
    return this.brushSlots.filter((b) => b.active && b.mode === 'single_slash').map((b) => ({
      wx: b.wx, wy: b.wy, wz: b.wz, baseSizeM: b.baseSizeM,
      groundPlane: b.groundPlane, groundYawRad: b.groundYawRad, rotX: b.mesh.rotation.x,
    }))
  }

  public getActiveStrokeBladeCount(): number {
    return this.bladePool.getActiveCount()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.bladePool.dispose()
    for (const s of this.heroSlots) s.mat.dispose()
    for (const b of this.brushSlots) {
      b.mat.dispose(); b.echoMat.dispose(); b.tex.dispose()
    }
    this.quadGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
