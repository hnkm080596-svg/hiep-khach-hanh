// Zero-GC 2x2 Inside-the-Seal 4-Character Ground Pool for Vo Dang Y Thien Do Long Cong (Hits 1..4):
//   - Drops Yi (top-left), Tian (top-right), Tu (bottom-left), Long (bottom-right) into the EXACT 4 inner
//     quadrant centers (±0.538m) of the 4.68m Square Imperial Seal footprint in pure black sumi-e ink!
//   - When the 5th-hit 3D Imperial Seal slams down right over them (activateGroundedNear), the grand seal frame
//     encloses all 4 characters 1:1 while the 4 ink characters turn Vermilion-Cinnabar Red as one unified seal!

import * as THREE from 'three'
import { logicalAngleToWorldDir } from '@/core/world-combat/spatial/worldCombatMeters'
import { Ws3dAssetCache } from './ws3dAssets'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'
import type { Ws3dVfxPools } from './ws3dVfxPools'

const NOOP_RAYCAST = (): void => undefined
const SMALL_CHAR_POOL_SIZE = 16
const ATLAS_FX_ID = 'combat/vd-thu-phap-24chars-atlas'
const ATLAS_REL_PATH = 'assets/hd2d/fx/vd_thu_phap_24chars_atlas.webp'
const CHAR_DROP_HIT_FX_ID = 'combat/vd-ytdl-char-drop-hit'
const FLAT_GROUND_PITCH_RAD = -Math.PI * 0.5

export const YTDL_UNIFIED_SEAL_DIAM_M = 4.68
// Exact center of each inner quadrant [0.036m..1.040m] inside the 4.68m open 4-quadrant seal imprint:
const QUAD_CENTER_OFFSET_M = 0.538

export const YTDL_FOUR_PREHIT_ATLAS_ROWS: readonly [number, number, number, number] = [16, 10, 6, 7]

// [lx, lz] in local ground_flat seal space (matches conformGroundFlipbookGeo 1:1):
const FOUR_QUADRANT_LOCAL_XZ_M: readonly (readonly [number, number])[] = [
  [-QUAD_CENTER_OFFSET_M, -QUAD_CENTER_OFFSET_M],
  [QUAD_CENTER_OFFSET_M, -QUAD_CENTER_OFFSET_M],
  [-QUAD_CENTER_OFFSET_M, QUAD_CENTER_OFFSET_M],
  [QUAD_CENTER_OFFSET_M, QUAD_CENTER_OFFSET_M],
]

const SMALL_CHAR_VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const SMALL_CHAR_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uRow;
uniform float uOpacity;
uniform float uGhostTint;
uniform float uRedBlend;
varying vec2 vUv;

void main() {
  if (uHasMap < 0.5) discard;
  vec2 cellLocal = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.008, 0.992);
  vec2 cellUv = vec2((7.0 + cellLocal.x) / 8.0, 1.0 - (uRow + cellLocal.y) / 22.0);
  vec4 tex = texture2D(uMap, cellUv);
  if (tex.a <= 0.02) discard;

  // Extract pure calligraphy stroke mask from dark sumi-e ink so no square paper card shows inside the seal quadrant!
  float texLuma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float inkStroke = tex.a * smoothstep(0.80, 0.28, texLuma);
  if (inkStroke <= 0.02) discard;

  if (uGhostTint > 0.5) {
    float gAlpha = clamp(inkStroke * uOpacity, 0.0, 1.0);
    if (gAlpha <= 0.015) discard;
    gl_FragColor = vec4(vec3(0.08, 0.09, 0.12), gAlpha);
    return;
  }

  // Smooth ink -> vermilion-cinnabar red transition (matches stamped vd_ytdl_seal_ground_imprint red 1:1!)
  vec3 sumiInk = vec3(0.07, 0.08, 0.10);
  vec3 sealVermilion = vec3(0.84, 0.14, 0.10);
  vec3 col = mix(sumiInk, sealVermilion, clamp(uRedBlend, 0.0, 1.0));
  float finalA = clamp(inkStroke * uOpacity, 0.0, 1.0);
  if (finalA <= 0.015) discard;
  gl_FragColor = vec4(col, finalA);
}
`

function makeCharMat(fallbackTex: THREE.Texture, isGhost: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uRow: { value: 16 },
      uOpacity: { value: 0 }, uGhostTint: { value: isGhost ? 1 : 0 }, uRedBlend: { value: 0 },
    },
    vertexShader: SMALL_CHAR_VERT, fragmentShader: SMALL_CHAR_FRAG,
    transparent: true, depthTest: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
}

function makeCharQuad(geo: THREE.PlaneGeometry, mat: THREE.ShaderMaterial, order: number): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat)
  m.visible = false; m.renderOrder = order; m.frustumCulled = false; m.raycast = NOOP_RAYCAST
  return m
}

export interface FallingSmallCharSpawnSpec {
  readonly charIndex: number
  readonly wx: number
  readonly groundY: number
  readonly wz: number
  readonly yawRad: number
  readonly nightFactor: number
  readonly groundHeightFn: (wx: number, wz: number) => number
  readonly showSkill: boolean
  readonly showImpact: boolean
  readonly attackSpeedScale?: number
  readonly onImpulse?: (hitstopMs: number, shakePx: number) => void
}

interface SmallCharDropSlot {
  active: boolean
  elapsedSec: number
  apexSec: number
  dropSec: number
  unsealedHoldMaxSec: number
  sealedRed: boolean
  sealedElapsedSec: number
  sealedHoldSec: number
  sealedFadeSec: number
  asScale: number
  atlasRow: number
  centerWx: number
  centerWz: number
  wx: number
  groundY: number
  wz: number
  worldYawRad: number
  nightFactor: number
  groundHeightFn: (wx: number, wz: number) => number
  showImpact: boolean
  hitSpawned: boolean
  onImpulse?: (hitstopMs: number, shakePx: number) => void
  readonly mainMesh: THREE.Mesh
  readonly mainMat: THREE.ShaderMaterial
  readonly ghosts: readonly { readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial }[]
}

export class Ws3dVfxVoDangGroundCharPool {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache | null
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly pools: Ws3dVfxPools
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly placeholderTex: THREE.DataTexture
  private readonly charSlots: SmallCharDropSlot[] = []
  private atlasTex: THREE.Texture | null = null
  private loadingAtlas = false
  private charCursor = 0
  private lastCamYawRad = 0
  private disposed = false

  constructor(flipbookPool: Ws3dVfxPixelFlipbookPool, pools: Ws3dVfxPools, assetCache: Ws3dAssetCache | null) {
    this.root.name = 'WS3D_VoDangGroundedFourChars'
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.pools = pools
    this.assetCache = assetCache
    this.placeholderTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
    this.placeholderTex.needsUpdate = true
    const flatGround = (): number => 0

    for (let i = 0; i < SMALL_CHAR_POOL_SIZE; i += 1) {
      const mainMat = makeCharMat(this.placeholderTex, false)
      const mainMesh = makeCharQuad(this.quadGeo, mainMat, 22)
      const g1Mat = makeCharMat(this.placeholderTex, true)
      const g2Mat = makeCharMat(this.placeholderTex, true)
      const g3Mat = makeCharMat(this.placeholderTex, true)
      const g1Mesh = makeCharQuad(this.quadGeo, g1Mat, 21)
      const g2Mesh = makeCharQuad(this.quadGeo, g2Mat, 20)
      const g3Mesh = makeCharQuad(this.quadGeo, g3Mat, 19)
      this.root.add(g3Mesh, g2Mesh, g1Mesh, mainMesh)
      this.charSlots.push({
        active: false, elapsedSec: 0, apexSec: 0.036, dropSec: 0.095, unsealedHoldMaxSec: 1.50,
        // Match vd_ytdl_seal_ground_imprint ttlSec=3.2, fadeOutSec=0.85 -> hold 2.35s + fade 0.85s = 3.20s!
        sealedRed: false, sealedElapsedSec: 0, sealedHoldSec: 2.35, sealedFadeSec: 0.85,
        asScale: 1, atlasRow: 16, centerWx: 0, centerWz: 0,
        wx: 0, groundY: 0, wz: 0, worldYawRad: 0, nightFactor: 0, groundHeightFn: flatGround,
        showImpact: true, hitSpawned: false, onImpulse: undefined,
        mainMesh, mainMat,
        ghosts: [{ mesh: g1Mesh, mat: g1Mat }, { mesh: g2Mesh, mat: g2Mat }, { mesh: g3Mesh, mat: g3Mat }],
      })
    }
  }

  private ensureAtlasLoaded(): void {
    if (this.disposed || this.atlasTex || this.loadingAtlas || !this.assetCache) return
    this.loadingAtlas = true
    void this.assetCache.loadTexture(Ws3dAssetCache.fxSheetKey(ATLAS_FX_ID), ATLAS_REL_PATH, {
      srgb: true, repeat: false, linearFilter: true, cacheFallback: false,
    }).then((tex) => {
      this.loadingAtlas = false
      if (this.disposed || tex instanceof THREE.DataTexture) return
      this.atlasTex = tex
      for (const s of this.charSlots) {
        if (!s.active) continue
        s.mainMat.uniforms.uMap!.value = tex
        s.mainMat.uniforms.uHasMap!.value = 1
        for (const g of s.ghosts) {
          g.mat.uniforms.uMap!.value = tex
          g.mat.uniforms.uHasMap!.value = 1
        }
      }
    }).catch(() => {
      this.loadingAtlas = false
    })
  }

  public spawn(spec: FallingSmallCharSpawnSpec): void {
    if (this.disposed) return
    if (spec.showSkill) this.ensureAtlasLoaded()
    if (spec.showImpact) this.flipbookPool.ensureLoaded(CHAR_DROP_HIT_FX_ID)

    const asScale = Number.isFinite(spec.attackSpeedScale) && (spec.attackSpeedScale ?? 0) > 0
      ? Math.max(0.6, Math.min(2.0, spec.attackSpeedScale!))
      : 1
    const idx = ((spec.charIndex % 4) + 4) % 4
    const [lx, lz] = FOUR_QUADRANT_LOCAL_XZ_M[idx]!
    const { dirWx, dirWz } = logicalAngleToWorldDir(spec.yawRad)
    const worldYaw = Math.atan2(-dirWx, -dirWz)
    // Exact conformGroundFlipbookGeo transform: rx = lx * cos + lz * sin, rz = -lx * sin + lz * cos
    const cosR = Math.cos(worldYaw)
    const sinR = Math.sin(worldYaw)
    const dropWx = spec.wx + lx * cosR + lz * sinR
    const dropWz = spec.wz - lx * sinR + lz * cosR
    const sampledY = spec.groundHeightFn(dropWx, dropWz)
    const dropGroundY = Number.isFinite(sampledY) ? sampledY : spec.groundY

    if (!spec.showSkill) {
      if (spec.showImpact) this.spawnGroundRipple(dropWx, dropGroundY, dropWz, spec.nightFactor, spec.groundHeightFn, asScale, spec.onImpulse)
      return
    }

    const slot = this.charSlots.find((s) => !s.active) ?? this.charSlots[this.charCursor++ % this.charSlots.length]!
    const row = YTDL_FOUR_PREHIT_ATLAS_ROWS[idx]!
    slot.active = true; slot.elapsedSec = 0; slot.asScale = asScale
    slot.apexSec = 0.036 / asScale; slot.dropSec = 0.095 / asScale
    slot.sealedRed = false; slot.sealedElapsedSec = 0; slot.atlasRow = row
    slot.centerWx = spec.wx; slot.centerWz = spec.wz
    slot.wx = dropWx; slot.groundY = dropGroundY; slot.wz = dropWz
    slot.worldYawRad = worldYaw
    slot.nightFactor = spec.nightFactor; slot.groundHeightFn = spec.groundHeightFn
    slot.showImpact = spec.showImpact; slot.hitSpawned = false; slot.onImpulse = spec.onImpulse

    const hasMapVal = this.atlasTex ? 1 : this.assetCache ? 0 : 1
    const texVal = this.atlasTex ?? this.placeholderTex
    slot.mainMat.uniforms.uMap!.value = texVal; slot.mainMat.uniforms.uHasMap!.value = hasMapVal
    slot.mainMat.uniforms.uRow!.value = row; slot.mainMat.uniforms.uRedBlend!.value = 0
    for (const g of slot.ghosts) {
      g.mat.uniforms.uMap!.value = texVal; g.mat.uniforms.uHasMap!.value = hasMapVal; g.mat.uniforms.uRow!.value = row
    }
    this.syncSlot(slot, this.lastCamYawRad)
  }

  public activateGroundedNear(centerWx: number, centerWz: number): void {
    for (const c of this.charSlots) {
      if (!c.active || c.sealedRed) continue
      if (Math.hypot(c.centerWx - centerWx, c.centerWz - centerWz) <= 2.4) {
        if (c.elapsedSec < c.apexSec + c.dropSec) c.elapsedSec = c.apexSec + c.dropSec
        c.sealedRed = true
        c.sealedElapsedSec = 0
      }
    }
  }

  private spawnGroundRipple(
    wx: number, groundY: number, wz: number, nightFactor: number,
    groundHeightFn: (wx: number, wz: number) => number, asScale: number,
    onImpulse?: (hitstopMs: number, shakePx: number) => void,
  ): void {
    this.flipbookPool.spawn({
      fxId: CHAR_DROP_HIT_FX_ID, wx, wy: groundY + 0.068, wz, widthM: 1.48, heightM: 1.48, delaySec: 0,
      ttlSec: 0.34 / asScale, orientation: 'ground_flat', groundYawRad: (wx + wz) * 1.7,
      groundHeightFn, groundLiftM: 0.068, opacity: 0.94, hdr: 0.96, renderOrder: 17,
    })
    this.pools.spawnImpactLight(wx, groundY + 0.28, wz, 0xd8d0c4, 2.4, 0.62, nightFactor)
    onImpulse?.(10, 1.5)
  }

  private syncAerialSlot(slot: SmallCharDropSlot, camYawRad: number, baseSizeM: number, startY: number, groundFlatY: number): void {
    let wy = startY
    let sizeX = baseSizeM
    let sizeY = baseSizeM
    let opacity = 0.96
    let ghostAlpha = 0

    if (slot.elapsedSec < slot.apexSec) {
      const u = slot.elapsedSec / Math.max(1e-4, slot.apexSec)
      wy = startY + 0.12 * Math.sin(u * Math.PI * 0.5)
      sizeX = baseSizeM * (0.86 + 0.18 * u)
      sizeY = sizeX
      opacity = 0.58 + 0.40 * u
    } else {
      const u = Math.max(0, Math.min(1, (slot.elapsedSec - slot.apexSec) / Math.max(1e-4, slot.dropSec)))
      wy = startY + 0.12 + (groundFlatY + 0.22 - (startY + 0.12)) * Math.pow(u, 3.2)
      sizeX = baseSizeM * (1.02 - 0.06 * u)
      sizeY = baseSizeM * (1.04 + 0.22 * u)
      opacity = 0.98
      ghostAlpha = 0.54
    }

    slot.mainMesh.renderOrder = 22; slot.mainMesh.visible = true
    slot.mainMesh.position.set(slot.wx, wy, slot.wz)
    slot.mainMesh.scale.set(sizeX, sizeY, 1)
    slot.mainMesh.rotation.set(0, camYawRad, 0)
    slot.mainMat.uniforms.uOpacity!.value = opacity
    slot.mainMat.uniforms.uRedBlend!.value = 0

    const travelledM = Math.max(0, startY + 0.12 - wy)
    const gMaxDys = [0.48, 0.98, 1.52]
    const gScales = [0.94, 0.87, 0.80]
    const gWeights = [1.0, 0.62, 0.34]
    for (let i = 0; i < slot.ghosts.length; i += 1) {
      const g = slot.ghosts[i]!
      const gOp = travelledM > 0.06 ? ghostAlpha * gWeights[i]! : 0
      const gWy = wy + Math.min(gMaxDys[i]!, travelledM * ((i + 1) / 3.4))
      const vis = gOp > 0.015
      g.mesh.visible = vis
      if (vis) {
        g.mesh.position.set(slot.wx, gWy, slot.wz)
        g.mesh.scale.set(sizeX * gScales[i]!, sizeY * gScales[i]!, 1)
        g.mesh.rotation.set(0, camYawRad, 0)
        g.mat.uniforms.uOpacity!.value = gOp
      }
    }
  }

  private syncSlot(slot: SmallCharDropSlot, camYawRad: number): void {
    // 0.95m fits cleanly inside each 1.004m inner quadrant box of the 4.68m stamped Square Seal!
    const baseSizeM = 0.95
    const startY = slot.groundY + 3.45
    const groundFlatY = slot.groundY + 0.082
    const flightEndSec = slot.apexSec + slot.dropSec

    if (slot.elapsedSec < flightEndSec && !slot.sealedRed) {
      this.syncAerialSlot(slot, camYawRad, baseSizeM, startY, groundFlatY)
      return
    }

    for (const g of slot.ghosts) g.mesh.visible = false
    if (!slot.hitSpawned) {
      slot.hitSpawned = true
      if (slot.showImpact) {
        this.spawnGroundRipple(slot.wx, slot.groundY, slot.wz, slot.nightFactor, slot.groundHeightFn, slot.asScale, slot.onImpulse)
      }
    }

    slot.mainMesh.renderOrder = 18
    slot.mainMesh.position.set(slot.wx, groundFlatY, slot.wz)
    slot.mainMesh.rotation.set(FLAT_GROUND_PITCH_RAD, slot.worldYawRad, 0, 'YXZ')

    if (!slot.sealedRed) {
      const groundAge = Math.max(0, slot.elapsedSec - flightEndSec)
      const landBounce = groundAge < 0.06 ? Math.sin((1 - groundAge / 0.06) * Math.PI * 0.5) * 0.16 : 0
      const sc = baseSizeM * (1.0 + landBounce)
      const fade = groundAge > slot.unsealedHoldMaxSec - 0.30 ? Math.max(0, (slot.unsealedHoldMaxSec - groundAge) / 0.30) : 1
      slot.mainMesh.scale.set(sc, sc, 1)
      slot.mainMat.uniforms.uRedBlend!.value = 0
      slot.mainMat.uniforms.uOpacity!.value = 0.98 * fade
      slot.mainMesh.visible = fade > 0.015
      return
    }

    // Stamped inside the Square Seal: turns Vermilion-Red smoothly in 0.08s and holds/fades in lockstep with the ground seal!
    const sAge = slot.sealedElapsedSec
    const redT = Math.min(1, sAge / 0.08)
    const fadeOut = sAge > slot.sealedHoldSec ? Math.max(0, 1 - (sAge - slot.sealedHoldSec) / Math.max(0.05, slot.sealedFadeSec)) : 1
    slot.mainMesh.scale.set(baseSizeM, baseSizeM, 1)
    slot.mainMat.uniforms.uRedBlend!.value = redT
    slot.mainMat.uniforms.uOpacity!.value = 0.98 * fadeOut
    slot.mainMesh.visible = fadeOut > 0.015
  }

  public syncCameraYaw(camYawRad: number): void {
    this.lastCamYawRad = camYawRad
    for (const c of this.charSlots) if (c.active) this.syncSlot(c, camYawRad)
  }

  private stepSingleSlot(c: SmallCharDropSlot, dt: number, camYawRad: number): void {
    c.elapsedSec += dt
    const expired = c.sealedRed
      ? (c.sealedElapsedSec += dt) >= c.sealedHoldSec + c.sealedFadeSec
      : c.elapsedSec >= c.apexSec + c.dropSec + c.unsealedHoldMaxSec
    if (expired) {
      c.active = false
      c.mainMesh.visible = false
      for (const g of c.ghosts) g.mesh.visible = false
      return
    }
    this.syncSlot(c, camYawRad)
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const c of this.charSlots) if (c.active) this.stepSingleSlot(c, dt, camYawRad)
  }

  public getActiveCount(): number {
    let n = 0
    for (const c of this.charSlots) if (c.active) n += 1
    return n
  }

  public getActiveSealedRedCount(): number {
    let n = 0
    for (const c of this.charSlots) if (c.active && c.sealedRed && c.mainMesh.visible) n += 1
    return n
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const c of this.charSlots) {
      c.mainMat.dispose()
      for (const g of c.ghosts) g.mat.dispose()
    }
    this.quadGeo.dispose()
    this.placeholderTex.dispose()
    this.root.parent?.remove(this.root)
  }
}
