// Pooled HD-2D NearestFilter pixel flipbook renderer backed by public/assets/hd2d/fx/ WebP sheets.
// Uses stepped frame selection (16 FPS, zero temporal interpolation) and highlight-only HDR for Bloom restraint.

import * as THREE from 'three'
import { Ws3dAssetCache } from './ws3dAssets'
import type { Hd2dFxEntryDef } from './ws3dSchema'
import { DEFAULT_FALLBACK_GRID_BY_ID } from './ws3dVfxPixelFlipbookRegistry'

const NOOP_RAYCAST = (): void => undefined
const GROUND_SEGMENTS = 16
const GROUND_CLIFF_FADE_START_M = 1.25
const GROUND_CLIFF_FADE_SPAN_M = 0.9

const PIXEL_FLIPBOOK_VERT = /* glsl */ `
attribute float aCliffAlpha; varying vec2 vUv; varying float vCliffAlpha;
void main() { vUv = uv; vCliffAlpha = aCliffAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const PIXEL_FLIPBOOK_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uHasMap; uniform float uCol; uniform float uRow;
uniform float uCols; uniform float uRows; uniform float uFlipX; uniform float uOpacity; uniform float uHdr; uniform float uMono;
varying vec2 vUv; varying float vCliffAlpha;
void main() {
  if (uHasMap < 0.5) discard;
  float ux = uFlipX > 0.5 ? (1.0 - vUv.x) : vUv.x;
  vec2 cellLocal = clamp(vec2(ux, 1.0 - vUv.y), 0.004, 0.996);
  vec2 cellUv = vec2((uCol + cellLocal.x) / max(1.0, uCols), 1.0 - (uRow + cellLocal.y) / max(1.0, uRows));
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = clamp(tex.a * uOpacity * vCliffAlpha, 0.0, 1.0);
  if (alpha <= 0.01) discard;
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  vec3 baseRgb = mix(tex.rgb, vec3(luma), uMono);
  float hdrGain = mix(1.0, uHdr, smoothstep(0.76, 0.98, luma));
  gl_FragColor = vec4(baseRgb * hdrGain, alpha);
}
`

function createPixelFlipbookMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex }, uHasMap: { value: 0 }, uCol: { value: 0 }, uRow: { value: 0 },
      uCols: { value: 4 }, uRows: { value: 2 }, uFlipX: { value: 0 }, uOpacity: { value: 1 }, uHdr: { value: 1.1 }, uMono: { value: 0 },
    },
    vertexShader: PIXEL_FLIPBOOK_VERT, fragmentShader: PIXEL_FLIPBOOK_FRAG,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    blending: THREE.NormalBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
}

function createUnitQuadGeo(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(1, 1)
  const count = geo.getAttribute('position').count
  geo.setAttribute('aCliffAlpha', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1))
  return geo
}

function conformGroundFlipbookGeo(
  geo: THREE.PlaneGeometry, cliffAttr: THREE.BufferAttribute,
  wx: number, wz: number, widthM: number, heightM: number,
  yawRad: number, liftM: number, groundHeightFn: (x: number, z: number) => number,
): number {
  const rawBaseY = groundHeightFn(wx, wz)
  const baseY = Number.isFinite(rawBaseY) ? rawBaseY : 0
  const pos = geo.getAttribute('position') as THREE.BufferAttribute
  const cosR = Math.cos(yawRad); const sinR = Math.sin(yawRad)
  const cols = GROUND_SEGMENTS + 1
  for (let i = 0; i < pos.count; i += 1) {
    const lx = ((i % cols) / GROUND_SEGMENTS - 0.5) * widthM
    const lz = (Math.floor(i / cols) / GROUND_SEGMENTS - 0.5) * heightM
    // Match Three.js Euler(-PI/2, yawRad, 0, 'YXZ'): R_y(yaw) * (lx, 0, lz) = (lx*cos + lz*sin, 0, -lx*sin + lz*cos).
    const rx = lx * cosR + lz * sinR; const rz = -lx * sinR + lz * cosR
    const rawH = groundHeightFn(wx + rx, wz + rz)
    const delta = Number.isFinite(rawH) ? rawH - baseY : 0
    const absD = Math.abs(delta)
    const fade = absD <= GROUND_CLIFF_FADE_START_M ? 1 : Math.max(0, 1 - (absD - GROUND_CLIFF_FADE_START_M) / GROUND_CLIFF_FADE_SPAN_M)
    pos.setXYZ(i, rx, Math.max(-1.2, Math.min(1.6, delta)) + liftM, rz)
    cliffAttr.setX(i, fade)
  }
  pos.needsUpdate = true; cliffAttr.needsUpdate = true; geo.computeBoundingSphere()
  return baseY
}

export interface PixelFlipbookSpawnSpec {
  readonly fxId: string; readonly wx: number; readonly wy: number; readonly wz: number
  readonly widthM: number; readonly heightM: number; readonly ttlSec?: number; readonly delaySec?: number
  readonly flipX?: boolean; readonly orientation?: 'billboard' | 'ground_flat'; readonly groundYawRad?: number
  readonly groundHeightFn?: (wx: number, wz: number) => number; readonly groundLiftM?: number
  readonly opacity?: number; readonly hdr?: number; readonly monochrome?: boolean; readonly renderOrder?: number
  readonly animDurationSec?: number; readonly fadeOutSec?: number
  readonly trackHeroDy?: number; readonly reuseSameFxId?: boolean; readonly replaceAllActive?: boolean; readonly loop?: boolean
  readonly billboardSpinRadSec?: number; readonly billboardInitAngleRad?: number
}

export interface PixelFlipbookSlot {
  readonly mesh: THREE.Mesh; readonly mat: THREE.ShaderMaterial; active: boolean; fxId: string
  delayRemainingSec: number; elapsedSec: number; ttlSec: number; animDurationSec: number | null; fadeOutSec: number; loop: boolean
  wx: number; wy: number; wz: number; widthM: number; heightM: number; flipX: boolean
  orientation: 'billboard' | 'ground_flat'; groundYawRad: number; usesTerrainGeo: boolean
  groundGeo: THREE.PlaneGeometry | null; groundCliffAttr: THREE.BufferAttribute | null
  opacity: number; hdr: number; monochrome: boolean; trackHeroDy: number | null
  billboardSpinRadSec: number; billboardInitAngleRad: number
}

function createTransparentPlaceholder(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1, THREE.RGBAFormat)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

export class Ws3dVfxPixelFlipbookPool {
  public readonly root = new THREE.Group()
  private readonly assetCache: Ws3dAssetCache | null
  private readonly quadGeo = createUnitQuadGeo()
  private readonly placeholderTex = createTransparentPlaceholder()
  private readonly entriesById = new Map<string, Hd2dFxEntryDef>()
  private readonly texturesById = new Map<string, THREE.Texture>()
  private readonly pendingLoads = new Set<string>()
  private readonly slots: PixelFlipbookSlot[] = []
  private cursor = 0
  private lastCamYawRad = 0
  private manifestLoaded = false
  private manifestPromise: Promise<void> | null = null
  private disposed = false

  constructor(assetCache: Ws3dAssetCache | null, poolSize = 10, name = 'WS3D_PixelFlipbookPool') {
    this.root.name = name
    this.root.raycast = NOOP_RAYCAST
    this.assetCache = assetCache
    for (let i = 0; i < poolSize; i += 1) {
      const mat = createPixelFlipbookMaterial(this.placeholderTex)
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 22
      mesh.frustumCulled = false
      mesh.raycast = NOOP_RAYCAST
      this.root.add(mesh)
      this.slots.push({
        mesh, mat, active: false, fxId: '', delayRemainingSec: 0, elapsedSec: 0, ttlSec: 0.5, animDurationSec: null, fadeOutSec: 0, loop: false,
        wx: 0, wy: 0, wz: 0, widthM: 2, heightM: 2, flipX: false, orientation: 'billboard',
        groundYawRad: 0, usesTerrainGeo: false, groundGeo: null, groundCliffAttr: null, opacity: 1, hdr: 1.1, monochrome: false, trackHeroDy: null,
        billboardSpinRadSec: 0, billboardInitAngleRad: 0,
      })
    }
  }

  public preloadIds(ids: readonly string[]): void {
    if (this.disposed || !this.assetCache || ids.length === 0) return
    void this.ensureManifest().then(() => {
      if (this.disposed) return
      for (const id of ids) this.requestLoad(id)
    })
  }

  public ensureLoaded(fxId: string): void {
    if (this.disposed || !this.assetCache || this.texturesById.has(fxId) || this.pendingLoads.has(fxId)) return
    void this.ensureManifest().then(() => {
      if (!this.disposed) this.requestLoad(fxId)
    })
  }

  public getGridMeta(fxId: string): { readonly cols: number; readonly rows: number; readonly frameCount: number; readonly fps: number } {
    return this.resolveGridMeta(fxId)
  }

  private ensureManifest(): Promise<void> {
    if (this.manifestLoaded || !this.assetCache) return Promise.resolve()
    if (this.manifestPromise) return this.manifestPromise
    this.manifestPromise = this.assetCache.loadFxManifest().then((manifest) => {
      if (!manifest || this.disposed) return
      for (const e of manifest.effects) this.entriesById.set(e.id, e)
      this.manifestLoaded = true
    }).catch(() => undefined)
    return this.manifestPromise
  }

  private requestLoad(id: string): void {
    if (!this.assetCache || this.texturesById.has(id) || this.pendingLoads.has(id)) return
    const entry = this.entriesById.get(id)
    const fallback = entry ? null : DEFAULT_FALLBACK_GRID_BY_ID[id]
    if (!entry && !fallback) return
    this.pendingLoads.add(id)
    const loadPromise = entry
      ? this.assetCache.loadFxTexture(entry)
      : this.assetCache.loadTexture(Ws3dAssetCache.fxSheetKey(id), `assets/hd2d/fx/${fallback!.sheet}`, {
          srgb: true,
          repeat: false,
          cacheFallback: false,
        })
    void loadPromise.then((tex) => {
      this.pendingLoads.delete(id)
      // Never cache a 1x1 fallback DataTexture from a transient network error (would render an opaque slab).
      if (!this.disposed && !(tex instanceof THREE.DataTexture)) this.texturesById.set(id, tex)
    }).catch(() => {
      this.pendingLoads.delete(id)
    })
  }

  private resolveGridMeta(fxId: string): { readonly cols: number; readonly rows: number; readonly frameCount: number; readonly fps: number } {
    const e = this.entriesById.get(fxId)
    if (e) return { cols: e.cols, rows: e.rows, frameCount: e.frameCount, fps: e.fps }
    return DEFAULT_FALLBACK_GRID_BY_ID[fxId] ?? { cols: 4, rows: 2, frameCount: 8, fps: 16 }
  }

  private acquireSlot(spec: PixelFlipbookSpawnSpec): { readonly slot: PixelFlipbookSlot; readonly reusedLoop: boolean } {
    if (spec.replaceAllActive) {
      for (const s of this.slots) {
        s.active = false
        s.mesh.visible = false
      }
      return { slot: this.slots[0]!, reusedLoop: false }
    }
    if (spec.reuseSameFxId) {
      const reused = this.slots.find((s) => s.active && s.fxId === spec.fxId)
      if (reused) return { slot: reused, reusedLoop: reused.loop }
    }
    const slot = this.slots.find((s) => !s.active) ?? this.slots[this.cursor++ % this.slots.length]!
    return { slot, reusedLoop: false }
  }

  private configureSlotGeometry(slot: PixelFlipbookSlot, spec: PixelFlipbookSpawnSpec): void {
    if (slot.orientation === 'ground_flat' && spec.groundHeightFn) {
      if (!slot.groundGeo) {
        slot.groundGeo = new THREE.PlaneGeometry(1, 1, GROUND_SEGMENTS, GROUND_SEGMENTS)
        slot.groundCliffAttr = new THREE.BufferAttribute(new Float32Array(slot.groundGeo.getAttribute('position').count).fill(1), 1)
        slot.groundGeo.setAttribute('aCliffAlpha', slot.groundCliffAttr)
      }
      slot.wy = conformGroundFlipbookGeo(
        slot.groundGeo, slot.groundCliffAttr!, spec.wx, spec.wz, spec.widthM, spec.heightM,
        slot.groundYawRad, spec.groundLiftM ?? 0.075, spec.groundHeightFn,
      )
      slot.mesh.geometry = slot.groundGeo
      slot.usesTerrainGeo = true
      return
    }
    slot.mesh.geometry = this.quadGeo
    slot.usesTerrainGeo = false
  }

  public spawn(spec: PixelFlipbookSpawnSpec): PixelFlipbookSlot | null {
    if (this.disposed) return null
    if (this.assetCache && !this.texturesById.has(spec.fxId)) {
      void this.ensureManifest().then(() => { if (!this.disposed) this.requestLoad(spec.fxId) })
    }
    const grid = this.resolveGridMeta(spec.fxId)
    const { slot, reusedLoop } = this.acquireSlot(spec)
    const nextTtlSec = Math.max(0.08, spec.ttlSec ?? grid.frameCount / Math.max(1, grid.fps))
    slot.active = true; slot.fxId = spec.fxId; slot.loop = Boolean(spec.loop)
    slot.delayRemainingSec = Math.max(0, spec.delaySec ?? 0)
    slot.animDurationSec = spec.animDurationSec !== undefined ? Math.max(0.05, spec.animDurationSec) : null
    slot.fadeOutSec = Math.max(0, spec.fadeOutSec ?? 0)
    if (reusedLoop && slot.loop) {
      slot.ttlSec = slot.elapsedSec + nextTtlSec
    } else {
      slot.elapsedSec = 0; slot.ttlSec = nextTtlSec
    }
    slot.wx = spec.wx; slot.wy = spec.wy; slot.wz = spec.wz
    slot.widthM = spec.widthM; slot.heightM = spec.heightM
    slot.flipX = Boolean(spec.flipX)
    slot.orientation = spec.orientation ?? 'billboard'
    slot.groundYawRad = spec.groundYawRad ?? 0
    this.configureSlotGeometry(slot, spec)
    slot.opacity = spec.opacity ?? 1
    slot.hdr = spec.hdr ?? 1.12
    slot.monochrome = Boolean(spec.monochrome)
    slot.trackHeroDy = spec.trackHeroDy ?? null
    slot.billboardSpinRadSec = spec.billboardSpinRadSec ?? 0
    slot.billboardInitAngleRad = spec.billboardInitAngleRad ?? 0
    slot.mesh.renderOrder = spec.renderOrder ?? (slot.orientation === 'ground_flat' ? 17 : 22)
    slot.mesh.visible = slot.delayRemainingSec <= 0
    this.syncSlotVisual(slot, this.lastCamYawRad, grid)
    return slot
  }

  private syncSlotVisual(
    slot: PixelFlipbookSlot,
    camYawRad: number,
    grid: { readonly cols: number; readonly rows: number; readonly frameCount: number; readonly fps: number },
  ): void {
    const tex = this.texturesById.get(slot.fxId)
    const animSpanSec = slot.animDurationSec ?? slot.ttlSec
    const u = Math.min(0.9999, Math.max(0, slot.elapsedSec / Math.max(0.05, animSpanSec)))
    const frameIdx = slot.loop
      ? Math.floor(Math.max(0, slot.elapsedSec) * Math.max(1, grid.fps)) % grid.frameCount
      : Math.min(grid.frameCount - 1, Math.floor(u * grid.frameCount))
    let fadeFactor = 1
    if (!slot.loop && slot.fadeOutSec > 0) {
      const remainingSec = slot.ttlSec - slot.elapsedSec
      if (remainingSec < slot.fadeOutSec) {
        fadeFactor = Math.max(0, Math.min(1, remainingSec / slot.fadeOutSec))
      }
    }
    slot.mat.uniforms.uMap!.value = tex ?? this.placeholderTex
    slot.mat.uniforms.uHasMap!.value = tex ? 1 : 0
    slot.mat.uniforms.uCol!.value = frameIdx % grid.cols
    slot.mat.uniforms.uRow!.value = Math.floor(frameIdx / grid.cols)
    slot.mat.uniforms.uCols!.value = grid.cols
    slot.mat.uniforms.uRows!.value = grid.rows
    slot.mat.uniforms.uFlipX!.value = slot.flipX ? 1 : 0
    slot.mat.uniforms.uOpacity!.value = slot.opacity * fadeFactor
    slot.mat.uniforms.uHdr!.value = slot.hdr
    slot.mat.uniforms.uMono!.value = slot.monochrome ? 1 : 0
    slot.mesh.position.set(slot.wx, slot.wy, slot.wz)
    if (slot.usesTerrainGeo) {
      slot.mesh.scale.set(1, 1, 1)
      slot.mesh.rotation.set(0, 0, 0)
    } else {
      slot.mesh.scale.set(slot.widthM, slot.heightM, 1)
      if (slot.orientation === 'ground_flat') {
        slot.mesh.rotation.set(-Math.PI * 0.5, slot.groundYawRad, 0, 'YXZ')
      } else {
        const spinZ = slot.billboardInitAngleRad + slot.billboardSpinRadSec * slot.elapsedSec
        slot.mesh.rotation.set(0, camYawRad, spinZ, 'YXZ')
      }
    }
  }

  public syncCameraYaw(camYawRad: number): void {
    if (!this.disposed) this.lastCamYawRad = camYawRad
  }

  public update(dtSec: number, camYawRad: number, heroWx?: number, heroY?: number, heroWz?: number): void {
    if (this.disposed) return
    this.lastCamYawRad = camYawRad
    const dt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (!slot.active) continue
      if (slot.trackHeroDy !== null && heroWx !== undefined && heroY !== undefined && heroWz !== undefined) {
        slot.wx = heroWx
        slot.wy = heroY + slot.trackHeroDy
        slot.wz = heroWz
      }
      if (slot.delayRemainingSec > 0) {
        slot.delayRemainingSec = Math.max(0, slot.delayRemainingSec - dt)
        slot.mesh.visible = slot.delayRemainingSec <= 0
        if (slot.delayRemainingSec > 0) continue
      } else {
        slot.elapsedSec += dt
      }
      if (slot.elapsedSec >= slot.ttlSec) {
        slot.active = false
        slot.mesh.visible = false
        continue
      }
      slot.mesh.visible = true
      this.syncSlotVisual(slot, camYawRad, this.resolveGridMeta(slot.fxId))
    }
  }

  public getActiveCount(): number {
    let n = 0
    for (const s of this.slots) if (s.active) n += 1
    return n
  }

  public getActiveSlots(): readonly PixelFlipbookSlot[] {
    return this.slots.filter((s) => s.active)
  }

  public stopByFxId(fxId: string): void {
    for (const s of this.slots) {
      if (!s.active || s.fxId !== fxId) continue
      s.active = false
      s.mesh.visible = false
    }
  }

  public extendLoopTtlByFxId(fxId: string, minRemainingSec: number): void {
    for (const s of this.slots) {
      if (!s.active || !s.loop || s.fxId !== fxId) continue
      if (s.ttlSec - s.elapsedSec < minRemainingSec) {
        s.ttlSec = s.elapsedSec + minRemainingSec
      }
    }
  }

  public getTextureIfLoaded(fxId: string): THREE.Texture | null {
    return this.texturesById.get(fxId) ?? null
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.quadGeo.dispose()
    this.placeholderTex.dispose()
    for (const s of this.slots) {
      s.mat.dispose()
      s.groundGeo?.dispose()
    }
    this.slots.length = 0
    this.entriesById.clear()
    this.texturesById.clear()
    this.pendingLoads.clear()
    this.root.parent?.remove(this.root)
  }
}
