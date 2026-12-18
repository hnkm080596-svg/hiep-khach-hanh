// Zero-GC pooled horizontal HD-2D pixel-art projectile renderer (16 FPS stepped flipbooks).
// Tracks exact world XZ trajectory at chest height using camera-facing right-handed axial billboards
// with upright guard, toneMapped=false, highlight-only HDR below Bloom 1.0, and zone-invariant sizing.

import * as THREE from 'three'
import type { WorldProjectileVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxPixelFlipbookPool } from './ws3dVfxPixelFlipbook'

const NOOP_RAYCAST = (): void => undefined
// Matches WS3D_CAMERA_ELEV_RAD (20.6 deg) in ws3dHostInput.ts.
const COS_CAM_ELEV = 0.9361
const SIN_CAM_ELEV = 0.3518

function hashProjectileJitter01(projId: string): number {
  let h = 2166136261
  for (let i = 0; i < projId.length; i += 1) {
    h ^= projId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 997) / 996 - 0.5
}

const PIXEL_PROJ_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const PIXEL_PROJ_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uHasMap;
uniform float uCol;
uniform float uRow;
uniform float uCols;
uniform float uRows;
uniform float uOpacity;
uniform float uHdr;
varying vec2 vUv;
void main() {
  if (uHasMap < 0.5) discard;
  vec2 cellLocal = clamp(vec2(vUv.x, 1.0 - vUv.y), 0.004, 0.996);
  vec2 cellUv = vec2((uCol + cellLocal.x) / max(1.0, uCols), 1.0 - (uRow + cellLocal.y) / max(1.0, uRows));
  vec4 tex = texture2D(uMap, cellUv);
  float alpha = clamp(tex.a * uOpacity, 0.0, 1.0);
  if (alpha <= 0.01) discard;
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float hdrGain = mix(1.0, uHdr, smoothstep(0.76, 0.98, luma));
  gl_FragColor = vec4(tex.rgb * hdrGain, alpha);
}
`

export type PixelProjectileBillboardMode = 'axial' | 'upright_billboard'

export interface PixelProjectileSecondaryGroundLayer {
  readonly fxId: string
  readonly spinSpeedRadPerSec: number
  readonly scaleMultiplier?: number
  readonly yLiftOffsetM?: number
  readonly opacity?: number
  readonly hdr?: number
  readonly renderOrder?: number
}

export interface PixelProjectileSpec {
  readonly fxId: string
  readonly lengthM: number
  readonly heightM: number
  readonly yLiftM: number
  readonly yLiftLevelsM?: readonly number[]
  readonly yJitterM?: number
  readonly billboardMode?: PixelProjectileBillboardMode
  readonly groundFlat?: boolean
  readonly spinSpeedRadPerSec?: number
  readonly scaleFromCoreRadius?: boolean
  readonly opacity?: number
  readonly hdr?: number
  readonly renderOrder?: number
  readonly secondaryGroundLayer?: PixelProjectileSecondaryGroundLayer
}

export interface PixelProjectileSlot {
  readonly mesh: THREE.Mesh
  readonly mat: THREE.ShaderMaterial
  readonly secondaryMesh: THREE.Mesh
  readonly secondaryMat: THREE.ShaderMaterial
  secondaryLayer: PixelProjectileSecondaryGroundLayer | null
  active: boolean
  projId: string | null
  presetId: string
  fxId: string
  billboardMode: PixelProjectileBillboardMode
  groundFlat: boolean
  spinSpeedRadPerSec: number
  scaleFromCoreRadius: boolean
  elapsedSec: number
  wx: number
  wy: number
  wz: number
  dirWx: number
  dirWz: number
  lengthM: number
  heightM: number
  yLiftOverrideM: number | null
  opacity: number
  hdr: number
}

function createPixelProjectileMaterial(fallbackTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: fallbackTex },
      uHasMap: { value: 0 },
      uCol: { value: 0 },
      uRow: { value: 0 },
      uCols: { value: 4 },
      uRows: { value: 2 },
      uOpacity: { value: 1 },
      uHdr: { value: 0.96 },
    },
    vertexShader: PIXEL_PROJ_VERT,
    fragmentShader: PIXEL_PROJ_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
}

export class Ws3dVfxPixelProjectilePool {
  public readonly root = new THREE.Group()
  private readonly flipbookPool: Ws3dVfxPixelFlipbookPool
  private readonly fallbackTex: THREE.Texture
  private readonly specByPreset: Readonly<Record<string, PixelProjectileSpec>>
  private readonly resolveSpecFn?: (p: WorldProjectileVisualState) => PixelProjectileSpec | undefined
  private readonly quadGeo = new THREE.PlaneGeometry(1, 1)
  private readonly slots: PixelProjectileSlot[] = []
  private readonly activeById = new Map<string, PixelProjectileSlot>()
  private readonly seenIds = new Set<string>()
  private readonly tmpDir = new THREE.Vector3()
  private readonly tmpCamDir = new THREE.Vector3()
  private readonly tmpSide = new THREE.Vector3()
  private readonly tmpNorm = new THREE.Vector3()
  private readonly tmpBasis = new THREE.Matrix4()
  private lastCamYawRad = 0
  private disposed = false

  constructor(
    flipbookPool: Ws3dVfxPixelFlipbookPool,
    fallbackTex: THREE.Texture,
    specByPreset: Readonly<Record<string, PixelProjectileSpec>>,
    poolSize = 24,
    name = 'WS3D_PixelProjectilePool',
    resolveSpec?: (p: WorldProjectileVisualState) => PixelProjectileSpec | undefined,
  ) {
    this.root.name = name
    this.root.raycast = NOOP_RAYCAST
    this.flipbookPool = flipbookPool
    this.fallbackTex = fallbackTex
    this.specByPreset = specByPreset
    this.resolveSpecFn = resolveSpec

    for (let i = 0; i < poolSize; i += 1) {
      const mat = createPixelProjectileMaterial(fallbackTex)
      const mesh = new THREE.Mesh(this.quadGeo, mat)
      mesh.visible = false
      mesh.renderOrder = 22
      mesh.frustumCulled = false
      mesh.raycast = NOOP_RAYCAST
      const secondaryMat = createPixelProjectileMaterial(fallbackTex)
      const secondaryMesh = new THREE.Mesh(this.quadGeo, secondaryMat)
      secondaryMesh.visible = false
      secondaryMesh.renderOrder = 23
      secondaryMesh.frustumCulled = false
      secondaryMesh.raycast = NOOP_RAYCAST
      this.root.add(mesh, secondaryMesh)
      this.slots.push({
        mesh,
        mat,
        secondaryMesh,
        secondaryMat,
        secondaryLayer: null,
        active: false,
        projId: null,
        presetId: '',
        fxId: '',
        billboardMode: 'axial',
        groundFlat: false,
        spinSpeedRadPerSec: 0,
        scaleFromCoreRadius: false,
        elapsedSec: 0,
        wx: 0,
        wy: 0,
        wz: 0,
        dirWx: 1,
        dirWz: 0,
        lengthM: 1.8,
        heightM: 0.72,
        yLiftOverrideM: null,
        opacity: 1,
        hdr: 0.96,
      })
    }
  }

  public syncProjectiles(
    projectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    camYawRad: number,
  ): readonly WorldProjectileVisualState[] {
    if (this.disposed) return projectiles
    this.lastCamYawRad = camYawRad
    this.seenIds.clear()
    let remaining: WorldProjectileVisualState[] | null = null
    const matched: { readonly p: WorldProjectileVisualState; readonly presetId: string; readonly spec: PixelProjectileSpec }[] = []
    const newBatch: WorldProjectileVisualState[] = []

    for (let i = 0; i < projectiles.length; i += 1) {
      const p = projectiles[i]!
      const presetId = p.vfx3d?.presetId ?? p.skillId
      const spec = (p.vfx3d?.presetId ? this.specByPreset[p.vfx3d.presetId] : undefined) ?? this.resolveSpecFn?.(p)
      if (!spec) {
        if (remaining) remaining.push(p)
        continue
      }
      if (!remaining) remaining = projectiles.slice(0, i)
      this.seenIds.add(p.projectileId)
      matched.push({ p, presetId, spec })
      if (!this.activeById.has(p.projectileId)) newBatch.push(p)
    }

    // Release expired projectile slots BEFORE acquiring new ones so burst transitions
    // (e.g. Frozen Orb expiring into a 12-needle final nova) never drop new slots prematurely.
    this.releaseExpiredSlots()

    for (let i = 0; i < matched.length; i += 1) {
      const item = matched[i]!
      const slot = this.acquireSlot(item.p, item.presetId, item.spec, newBatch, coordMapper)
      if (!slot) continue
      this.applyProjectileState(slot, item.p, item.spec, coordMapper, groundHeightFn)
      this.syncSlotVisual(slot, camYawRad)
    }
    return remaining ?? projectiles
  }

  private releaseExpiredSlots(): void {
    for (const [id, slot] of this.activeById.entries()) {
      if (this.seenIds.has(id)) continue
      slot.active = false
      slot.projId = null
      slot.mesh.visible = false
      slot.secondaryLayer = null
      slot.secondaryMesh.visible = false
      this.activeById.delete(id)
    }
  }

  private findEvictableAxialSlot(): PixelProjectileSlot | null {
    let victim: PixelProjectileSlot | null = null
    for (const s of this.slots) {
      if (!s.active || s.billboardMode === 'upright_billboard') continue
      if (!victim || s.elapsedSec >= victim.elapsedSec) victim = s
    }
    if (victim && victim.projId !== null) {
      this.activeById.delete(victim.projId)
      victim.active = false
      victim.projId = null
      victim.mesh.visible = false
      victim.secondaryLayer = null
      victim.secondaryMesh.visible = false
    }
    return victim
  }

  private resolveProjectileWorldDir(
    p: WorldProjectileVisualState,
    coordMapper: Ws3dCoordMapper,
  ): { readonly dx: number; readonly dz: number } {
    const invX = 1 / Math.max(1e-3, coordMapper.pxPerMeterX)
    const invZ = 1 / Math.max(1e-3, coordMapper.pxPerMeterZ)
    const hasVel = Math.hypot(p.vx, p.vy) > 1
    const rx = hasVel ? p.vx * invX : Math.cos(p.rotationRad) * invX
    const rz = hasVel ? p.vy * invZ : Math.sin(p.rotationRad) * invZ
    const len = Math.hypot(rx, rz)
    return len > 1e-6 ? { dx: rx / len, dz: rz / len } : { dx: 1, dz: 0 }
  }

  private resolveDeterministicYLiftM(
    p: WorldProjectileVisualState,
    presetId: string,
    spec: PixelProjectileSpec,
    newBatchProjectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
  ): number | null {
    const levels = spec.yLiftLevelsM
    if (!levels || levels.length === 0) return null
    const siblings = newBatchProjectiles.filter(
      (o) => (o.vfx3d?.presetId ?? o.skillId) === presetId && o.ownerId === p.ownerId,
    )
    if (siblings.length >= 2) {
      const dirs = siblings.map((s) => ({ id: s.projectileId, ...this.resolveProjectileWorldDir(s, coordMapper) }))
      let meanDx = 0
      let meanDz = 0
      for (const d of dirs) {
        meanDx += d.dx
        meanDz += d.dz
      }
      const sortByZ = Math.abs(meanDx) >= Math.abs(meanDz)
      const ranked = dirs
        .slice()
        .sort((a, b) => (sortByZ ? a.dz - b.dz : a.dx - b.dx) || a.id.localeCompare(b.id))
      const idx = ranked.findIndex((r) => r.id === p.projectileId)
      if (idx >= 0) return levels[idx % levels.length]!
    }
    const numMatch = /(\d+)$/.exec(p.projectileId)
    const parsedIdx = numMatch ? Math.max(0, Number.parseInt(numMatch[1]!, 10) - 1) : 0
    return levels[parsedIdx % levels.length]!
  }

  private acquireSlot(
    p: WorldProjectileVisualState,
    presetId: string,
    spec: PixelProjectileSpec,
    allProjectiles: readonly WorldProjectileVisualState[],
    coordMapper: Ws3dCoordMapper,
  ): PixelProjectileSlot | null {
    const projId = p.projectileId
    const existing = this.activeById.get(projId)
    if (existing) return existing
    let slot = this.slots.find((s) => !s.active) ?? null
    if (!slot && spec.billboardMode === 'upright_billboard') {
      slot = this.findEvictableAxialSlot()
    }
    if (!slot) return null
    slot.active = true
    slot.projId = projId
    slot.presetId = presetId
    slot.fxId = spec.fxId
    slot.billboardMode = spec.billboardMode ?? 'axial'
    slot.groundFlat = Boolean(spec.groundFlat)
    slot.spinSpeedRadPerSec = spec.spinSpeedRadPerSec ?? 0
    slot.scaleFromCoreRadius = Boolean(spec.scaleFromCoreRadius)
    slot.elapsedSec = 0
    slot.lengthM = spec.lengthM
    slot.heightM = spec.heightM
    slot.yLiftOverrideM = this.resolveDeterministicYLiftM(p, presetId, spec, allProjectiles, coordMapper)
    slot.opacity = spec.opacity ?? 1
    slot.hdr = spec.hdr ?? 0.96
    slot.mesh.renderOrder = spec.renderOrder ?? 22
    slot.mesh.visible = true
    this.flipbookPool.ensureLoaded(spec.fxId)
    slot.secondaryLayer = slot.groundFlat ? (spec.secondaryGroundLayer ?? null) : null
    slot.secondaryMesh.visible = Boolean(slot.secondaryLayer)
    if (slot.secondaryLayer) {
      slot.secondaryMesh.renderOrder = slot.secondaryLayer.renderOrder ?? ((spec.renderOrder ?? 22) + 1)
      this.flipbookPool.ensureLoaded(slot.secondaryLayer.fxId)
    }
    this.activeById.set(projId, slot)
    return slot
  }

  private applyProjectileState(
    slot: PixelProjectileSlot,
    p: WorldProjectileVisualState,
    spec: PixelProjectileSpec,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
  ): void {
    const pos = coordMapper.coreToWorldXZ(p.x, p.y)
    const groundY = groundHeightFn(pos.wx, pos.wz)
    const baseLift = slot.groundFlat ? (spec.yLiftM > 0 ? spec.yLiftM : 0.08) : (slot.yLiftOverrideM ?? spec.yLiftM)
    const jitterY = !slot.groundFlat && spec.yJitterM ? hashProjectileJitter01(p.projectileId) * 2 * spec.yJitterM : 0
    slot.wx = pos.wx
    slot.wy = (Number.isFinite(groundY) ? groundY : 0) + baseLift + jitterY
    slot.wz = pos.wz
    if (slot.scaleFromCoreRadius && p.radiusPx > 0) {
      const diamM = Math.max(0.6, (p.radiusPx / 46) * 2.08)
      slot.lengthM = diamM
      slot.heightM = diamM
    }

    const invX = 1 / Math.max(1e-3, coordMapper.pxPerMeterX)
    const invZ = 1 / Math.max(1e-3, coordMapper.pxPerMeterZ)
    const hasVel = Math.hypot(p.vx, p.vy) > 1
    const rawDx = hasVel ? p.vx * invX : Math.cos(p.rotationRad) * invX
    const rawDz = hasVel ? p.vy * invZ : Math.sin(p.rotationRad) * invZ
    const len = Math.hypot(rawDx, rawDz)
    if (len > 1e-5) {
      slot.dirWx = rawDx / len
      slot.dirWz = rawDz / len
    } else {
      slot.dirWx = 1
      slot.dirWz = 0
    }
  }

  private syncSlotVisual(slot: PixelProjectileSlot, camYawRad: number): void {
    const tex = this.flipbookPool.getTextureIfLoaded(slot.fxId)
    const grid = this.flipbookPool.getGridMeta(slot.fxId)
    const frameIdx = Math.floor(Math.max(0, slot.elapsedSec) * Math.max(1, grid.fps)) % Math.max(1, grid.frameCount)

    slot.mesh.position.set(slot.wx, slot.wy, slot.wz)
    if (slot.groundFlat) {
      slot.mesh.rotation.set(-Math.PI * 0.5, slot.elapsedSec * slot.spinSpeedRadPerSec, 0, 'YXZ')
    } else if (slot.billboardMode === 'upright_billboard') {
      slot.mesh.rotation.set(0, camYawRad, 0, 'YXZ')
    } else {
      // Right-handed axial billboard aligned along horizontal world travel vector +X -> nose, +Y -> upright screen side.
      this.tmpDir.set(slot.dirWx, 0, slot.dirWz)
      if (this.tmpDir.lengthSq() < 1e-6) this.tmpDir.set(1, 0, 0)
      else this.tmpDir.normalize()

      this.tmpCamDir.set(Math.sin(camYawRad) * COS_CAM_ELEV, SIN_CAM_ELEV, Math.cos(camYawRad) * COS_CAM_ELEV).normalize()
      this.tmpSide.crossVectors(this.tmpCamDir, this.tmpDir)
      if (this.tmpSide.lengthSq() < 1e-6) {
        this.tmpSide.set(Math.cos(camYawRad), 0, -Math.sin(camYawRad))
      }
      this.tmpSide.normalize()
      if (this.tmpSide.y < -1e-4) this.tmpSide.negate()
      this.tmpNorm.crossVectors(this.tmpDir, this.tmpSide).normalize()
      this.tmpBasis.makeBasis(this.tmpDir, this.tmpSide, this.tmpNorm)
      slot.mesh.quaternion.setFromRotationMatrix(this.tmpBasis)
    }
    slot.mesh.scale.set(slot.lengthM, slot.heightM, 1)

    slot.mat.uniforms.uMap!.value = tex ?? this.fallbackTex
    slot.mat.uniforms.uHasMap!.value = tex ? 1 : 0
    slot.mat.uniforms.uCol!.value = frameIdx % grid.cols
    slot.mat.uniforms.uRow!.value = Math.floor(frameIdx / grid.cols)
    slot.mat.uniforms.uCols!.value = grid.cols
    slot.mat.uniforms.uRows!.value = grid.rows
    slot.mat.uniforms.uOpacity!.value = slot.opacity
    slot.mat.uniforms.uHdr!.value = slot.hdr
    if (slot.groundFlat && slot.secondaryLayer) {
      const sec = slot.secondaryLayer
      const sTex = this.flipbookPool.getTextureIfLoaded(sec.fxId)
      const sGrid = this.flipbookPool.getGridMeta(sec.fxId)
      const sFrameIdx = Math.floor(Math.max(0, slot.elapsedSec) * Math.max(1, sGrid.fps)) % Math.max(1, sGrid.frameCount)
      const sScale = sec.scaleMultiplier ?? 0.62
      slot.secondaryMesh.visible = true
      slot.secondaryMesh.position.set(slot.wx, slot.wy + (sec.yLiftOffsetM ?? 0.012), slot.wz)
      slot.secondaryMesh.rotation.set(-Math.PI * 0.5, slot.elapsedSec * sec.spinSpeedRadPerSec, 0, 'YXZ')
      slot.secondaryMesh.scale.set(slot.lengthM * sScale, slot.heightM * sScale, 1)
      slot.secondaryMat.uniforms.uMap!.value = sTex ?? this.fallbackTex
      slot.secondaryMat.uniforms.uHasMap!.value = sTex ? 1 : 0
      slot.secondaryMat.uniforms.uCol!.value = sFrameIdx % sGrid.cols
      slot.secondaryMat.uniforms.uRow!.value = Math.floor(sFrameIdx / sGrid.cols)
      slot.secondaryMat.uniforms.uCols!.value = sGrid.cols
      slot.secondaryMat.uniforms.uRows!.value = sGrid.rows
      slot.secondaryMat.uniforms.uOpacity!.value = sec.opacity ?? slot.opacity
      slot.secondaryMat.uniforms.uHdr!.value = sec.hdr ?? slot.hdr
    } else {
      slot.secondaryMesh.visible = false
    }
  }

  public syncCameraYaw(camYawRad: number): void {
    if (!this.disposed) this.lastCamYawRad = camYawRad
  }

  public update(dtSec: number, camYawRad: number): void {
    if (this.disposed) return
    const dt = Math.max(0, Math.min(0.1, dtSec))
    this.lastCamYawRad = camYawRad
    for (const slot of this.activeById.values()) {
      slot.elapsedSec += dt
      this.syncSlotVisual(slot, camYawRad)
    }
  }

  public getActiveProjectileCount(): number {
    return this.activeById.size
  }

  public getActiveSlots(): readonly PixelProjectileSlot[] {
    return [...this.activeById.values()]
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.activeById.clear()
    this.seenIds.clear()
    this.quadGeo.dispose()
    for (const s of this.slots) { s.mat.dispose(); s.secondaryMat.dispose() }
    this.slots.length = 0
    this.root.parent?.remove(this.root)
  }
}
