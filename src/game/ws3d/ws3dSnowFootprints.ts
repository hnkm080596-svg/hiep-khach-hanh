// Winter snow footprints (walkable stair/bridge raycast, cross-zone water threshold, shader fade) and kicked-up snow puffs.

import * as THREE from 'three'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import { createSeededRng, isPointInExclusionRects, type Ws3dExclusionRect } from './ws3dGrassCarpet'
import type { Ws3dActiveSeason } from './ws3dLivingWorldTypes'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import { WS3D_MAX_SHELTER_BOXES, type Ws3dShaderUniforms } from './ws3dShaders'
import { collectGroundFxExclusionRects, type Ws3dWalkableSurfaceIndex } from './ws3dWalkableSurface'

const MAX_FOOTPRINTS = 128; const MAX_SNOW_PUFFS = 48; const STRIDE_STEP_M = 0.58; const LATERAL_OFFSET_M = 0.11
const FOOTPRINT_TTL_SEC = 15.0; const TELEPORT_THRESHOLD_M = 8.0; const MIN_SNOW_FOR_PRINTS = 0.35; const MIN_SNOW_FOR_VISIBLE = 0.16
const UP_AXIS = new THREE.Vector3(0, 1, 0); const RIGHT_AXIS = new THREE.Vector3(1, 0, 0)
const NOOP_RAYCAST = (): void => undefined

interface FootprintSlot { active: boolean; birthClockSec: number; mirror: number }
interface SnowPuffSlot { active: boolean; ageSec: number; ttlSec: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; scale: number }

export interface Ws3dSnowFootprintsDiagnostics {
  readonly activeFootprintCount: number; readonly totalStampedCount: number; readonly activePuffCount: number; readonly visible: boolean
}
export interface Ws3dSnowFootprintsOptions {
  readonly root: THREE.Group; readonly scene: Ws3dWutongScene; readonly heightfield: Ws3dHeightfield | null
  readonly getGroundHeight: (wx: number, wz: number) => number; readonly sharedUniforms: Ws3dShaderUniforms; readonly disposables: { dispose: () => void }[]
  readonly walkableSurface?: Ws3dWalkableSurfaceIndex | null
  readonly waterSurfaceY?: number
  readonly hasWater?: boolean
}

function computeSoleShapeDistance(nx: number, ny: number): number {
  if (ny < 0.08 || ny > 0.92) return 2.0
  const archDip = Math.exp(-Math.pow((ny - 0.43) * 6.4, 2)) * (nx > 0 ? 0.18 : 0.04)
  let halfW = 0.36 + (ny - 0.26) * 0.26 - archDip
  if (ny > 0.54) halfW = Math.sqrt(Math.max(0, 1 - Math.pow((ny - 0.54) / 0.38, 2))) * 0.44
  else if (ny < 0.26) halfW = Math.sqrt(Math.max(0, 1 - Math.pow((0.26 - ny) / 0.18, 2))) * 0.36
  const shiftedX = nx - (ny > 0.42 ? -0.03 : 0.02)
  return halfW > 0.02 ? Math.abs(shiftedX) / halfW : 2.0
}

function finalizeRgbaTex(data: Uint8Array, size: number, linear: boolean, disposables?: { dispose: () => void }[]): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.SRGBColorSpace
  const f = linear ? THREE.LinearFilter : THREE.NearestFilter
  tex.magFilter = f; tex.minFilter = f
  tex.wrapS = THREE.ClampToEdgeWrapping; tex.wrapT = THREE.ClampToEdgeWrapping
  tex.generateMipmaps = false; tex.needsUpdate = true
  disposables?.push(tex)
  return tex
}

/** Procedural 32x32 HD-2D recessed cloth-boot sole DataTexture (#6a82a4 recess + pale snow rim). */
export function createSnowFootprintTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  const size = 32; const data = new Uint8Array(size * size * 4)
  for (let py = 0; py < size; py += 1) {
    const ny = (py + 0.5) / size
    for (let px = 0; px < size; px += 1) {
      const d = computeSoleShapeDistance(((px + 0.5) / size) * 2 - 1, ny)
      const idx = (py * size + px) * 4
      if (d <= 0.72 && (ny < 0.39 || ny > 0.48)) {
        data[idx] = 84; data[idx + 1] = 108; data[idx + 2] = 142; data[idx + 3] = 232
      } else if (d <= 1.0) {
        data[idx] = 106; data[idx + 1] = 130; data[idx + 2] = 164; data[idx + 3] = 216
      } else if (d <= 1.24) {
        data[idx] = 230; data[idx + 1] = 240; data[idx + 2] = 250; data[idx + 3] = 168
      }
    }
  }
  return finalizeRgbaTex(data, size, false, disposables)
}

/** Procedural 16x16 soft-edge snow puff DataTexture. */
function createSnowPuffTexture(disposables?: { dispose: () => void }[]): THREE.DataTexture {
  const size = 16; const data = new Uint8Array(size * size * 4)
  for (let py = 0; py < size; py += 1) {
    const dy = ((py + 0.5) / size) * 2 - 1
    for (let px = 0; px < size; px += 1) {
      const r = Math.hypot(((px + 0.5) / size) * 2 - 1, dy)
      const idx = (py * size + px) * 4
      data[idx] = 238; data[idx + 1] = 246; data[idx + 2] = 255
      data[idx + 3] = r >= 0.92 ? 0 : Math.round(Math.pow(Math.cos((r / 0.92) * Math.PI * 0.5), 1.7) * 228)
    }
  }
  return finalizeRgbaTex(data, size, true, disposables)
}

export function isInsideShelterBoxes(wx: number, wy: number, wz: number, uniforms: Ws3dShaderUniforms): boolean {
  const mins = uniforms.uShelterBoxMin.value; const maxs = uniforms.uShelterBoxMax.value
  for (let i = 0; i < WS3D_MAX_SHELTER_BOXES; i += 1) {
    const bMin = mins[i]; const bMax = maxs[i]
    if (!bMin || !bMax || bMin.w <= 0.5) continue
    if (wx >= bMin.x && wx <= bMax.x && wz >= bMin.z && wz <= bMax.z && wy >= bMin.y && wy <= bMax.y) return true
  }
  return false
}

export function isInsideHearthMelt(wx: number, wz: number, uniforms: Ws3dShaderUniforms): boolean {
  const hearths = uniforms.uHearthPositions?.value
  if (hearths) {
    for (let i = 0; i < hearths.length; i += 1) {
      const h = hearths[i]
      if (h && h.w > 0.01 && Math.hypot(wx - h.x, wz - h.z) <= Math.max(0.5, h.w) * 0.85) return true
    }
  }
  const h0 = uniforms.uHearthPos.value
  return h0.w > 0.01 && Math.hypot(wx - h0.x, wz - h0.z) <= Math.max(0.5, h0.w) * 0.85
}

function createInstancedAlphaFadeMaterial(
  tex: THREE.DataTexture, attrName: string, cacheKey: string,
  options: {
    readonly polygonOffset: boolean
    readonly mirrorAttr?: string
    readonly clockUniform?: { value: number }
    readonly ttlSec?: number
    readonly opacityUniform?: { value: number }
  },
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, map: tex, transparent: true, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    polygonOffset: options.polygonOffset, polygonOffsetFactor: options.polygonOffset ? -2 : 0, polygonOffsetUnits: options.polygonOffset ? -2 : 0,
  })
  mat.customProgramCacheKey = () => cacheKey
  mat.onBeforeCompile = (shader) => {
    const mirrorDecl = options.mirrorAttr ? `\nattribute float ${options.mirrorAttr};` : ''
    const mirrorUv = options.mirrorAttr ? `\nvMapUv.x = mix(vMapUv.x, 1.0 - vMapUv.x, step(0.5, ${options.mirrorAttr}));` : ''
    let alphaExpr = `vInstAlpha = ${attrName};`
    let clockDecl = ''
    if (options.clockUniform) {
      shader.uniforms.uFadeClock = options.clockUniform
      clockDecl = '\nuniform float uFadeClock;'
      const ttl = (options.ttlSec ?? FOOTPRINT_TTL_SEC).toFixed(2)
      alphaExpr = `float wsAge = uFadeClock - ${attrName}; vInstAlpha = (${attrName} < -0.5 || wsAge >= ${ttl}) ? 0.0 : clamp(wsAge / 0.06, 0.0, 1.0) * pow(max(0.0, 1.0 - wsAge / ${ttl}), 1.35) * 0.92;`
    }
    const opUniform = options.opacityUniform
    const opDecl = opUniform ? '\nuniform float uSnowPrintOpacity;' : ''
    const opMul = opUniform ? ' * clamp(uSnowPrintOpacity, 0.0, 1.0)' : ''
    if (opUniform) shader.uniforms.uSnowPrintOpacity = opUniform
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float ${attrName};${mirrorDecl}${clockDecl}\nvarying float vInstAlpha;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>${mirrorUv}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${alphaExpr}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${opDecl}\nvarying float vInstAlpha;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a *= clamp(vInstAlpha, 0.0, 1.0)${opMul};`)
  }
  mat.needsUpdate = true
  return mat
}

function computeSnowDepthScale01(snowAmount: number): number {
  if (!Number.isFinite(snowAmount) || snowAmount < MIN_SNOW_FOR_PRINTS) return 0
  return Math.max(0, Math.min(1, (snowAmount - MIN_SNOW_FOR_PRINTS) / 0.5))
}

export class Ws3dSnowFootprintsController {
  public readonly root = new THREE.Group()
  private readonly heightfield: Ws3dHeightfield | null
  private readonly getGroundHeight: (wx: number, wz: number) => number
  private readonly sharedUniforms: Ws3dShaderUniforms
  private readonly exclusionRects: readonly Ws3dExclusionRect[]
  private readonly walkableSurface: Ws3dWalkableSurfaceIndex | null
  private readonly waterSurfaceY: number
  private readonly hasWater: boolean
  private readonly rng = createSeededRng(2026114)
  private readonly footprintMesh: THREE.InstancedMesh
  private readonly footprintBirthAttr: THREE.InstancedBufferAttribute
  private readonly footprintMirrorAttr: THREE.InstancedBufferAttribute
  private readonly footprintSlots: FootprintSlot[]
  private readonly footprintClock = { value: 0 }
  private readonly uSnowPrintOpacity = { value: 1.0 }
  private readonly puffMesh: THREE.InstancedMesh
  private readonly puffAlphaAttr: THREE.InstancedBufferAttribute
  private readonly puffSlots: SnowPuffSlot[]
  private readonly tmpPos = new THREE.Vector3(); private readonly tmpNormal = new THREE.Vector3()
  private readonly tmpQuat = new THREE.Quaternion(); private readonly tmpYawQuat = new THREE.Quaternion()
  private readonly tmpScale = new THREE.Vector3(); private readonly tmpMat4 = new THREE.Matrix4()
  private readonly zeroMat4 = new THREE.Matrix4().makeScale(0, 0, 0)
  private footprintCursor = 0; private puffCursor = 0; private totalStampedCount = 0
  private lastStepX = Number.NaN; private lastStepZ = Number.NaN; private isLeftFoot = true
  private snowActive = false; private snowDepthScale01 = 0; private disposed = false

  constructor(options: Ws3dSnowFootprintsOptions) {
    this.root.name = 'WS3D_WinterSnowFootprints'
    this.root.userData.ws3dHideInReflection = true
    this.root.raycast = NOOP_RAYCAST
    this.heightfield = options.heightfield; this.getGroundHeight = options.getGroundHeight
    this.sharedUniforms = options.sharedUniforms; this.exclusionRects = collectGroundFxExclusionRects(options.scene)
    this.walkableSurface = options.walkableSurface ?? null
    this.waterSurfaceY = options.waterSurfaceY ?? 0.0
    this.hasWater = options.hasWater ?? true

    const fpTex = createSnowFootprintTexture(options.disposables)
    const fpGeo = new THREE.PlaneGeometry(0.24, 0.34); fpGeo.rotateX(-Math.PI / 2)
    this.footprintBirthAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FOOTPRINTS).fill(-1), 1)
    this.footprintMirrorAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FOOTPRINTS), 1)
    this.footprintBirthAttr.setUsage(THREE.DynamicDrawUsage); this.footprintMirrorAttr.setUsage(THREE.DynamicDrawUsage)
    fpGeo.setAttribute('aFootBirth', this.footprintBirthAttr); fpGeo.setAttribute('aFootMirror', this.footprintMirrorAttr)
    const fpMat = createInstancedAlphaFadeMaterial(fpTex, 'aFootBirth', 'ws3d_snow_footprint_v3', {
      polygonOffset: true, mirrorAttr: 'aFootMirror', clockUniform: this.footprintClock, ttlSec: FOOTPRINT_TTL_SEC,
      opacityUniform: this.uSnowPrintOpacity,
    })
    this.footprintMesh = new THREE.InstancedMesh(fpGeo, fpMat, MAX_FOOTPRINTS)
    this.footprintMesh.name = 'WS3D_SnowFootprintRing'; this.footprintMesh.castShadow = false; this.footprintMesh.receiveShadow = true
    this.footprintMesh.frustumCulled = false; this.footprintMesh.renderOrder = 3; this.footprintMesh.raycast = NOOP_RAYCAST
    this.footprintSlots = Array.from({ length: MAX_FOOTPRINTS }, () => ({ active: false, birthClockSec: -1, mirror: 0 }))

    const puffTex = createSnowPuffTexture(options.disposables)
    const puffGeo = new THREE.PlaneGeometry(0.16, 0.16)
    this.puffAlphaAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_SNOW_PUFFS), 1)
    this.puffAlphaAttr.setUsage(THREE.DynamicDrawUsage); puffGeo.setAttribute('aPuffAlpha', this.puffAlphaAttr)
    const puffMat = createInstancedAlphaFadeMaterial(puffTex, 'aPuffAlpha', 'ws3d_snow_puff_v2', { polygonOffset: false })
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_SNOW_PUFFS)
    this.puffMesh.name = 'WS3D_SnowStepPuffs'; this.puffMesh.castShadow = false; this.puffMesh.receiveShadow = true
    this.puffMesh.frustumCulled = false; this.puffMesh.renderOrder = 5; this.puffMesh.raycast = NOOP_RAYCAST
    this.puffSlots = Array.from({ length: MAX_SNOW_PUFFS }, () => ({ active: false, ageSec: 0, ttlSec: 0.5, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, scale: 1 }))

    for (let i = 0; i < MAX_FOOTPRINTS; i += 1) this.footprintMesh.setMatrixAt(i, this.zeroMat4)
    for (let i = 0; i < MAX_SNOW_PUFFS; i += 1) this.puffMesh.setMatrixAt(i, this.zeroMat4)
    this.footprintMesh.instanceMatrix.needsUpdate = true; this.puffMesh.instanceMatrix.needsUpdate = true
    this.root.visible = false; this.root.add(this.footprintMesh, this.puffMesh)
    options.disposables.push(fpGeo, fpMat, this.footprintMesh, puffGeo, puffMat, this.puffMesh); options.root.add(this.root)
  }

  private clearAll(): void {
    for (let i = 0; i < MAX_FOOTPRINTS; i += 1) {
      this.footprintSlots[i]!.active = false; this.footprintSlots[i]!.birthClockSec = -1
      this.footprintBirthAttr.setX(i, -1); this.footprintMesh.setMatrixAt(i, this.zeroMat4)
    }
    for (let i = 0; i < MAX_SNOW_PUFFS; i += 1) {
      this.puffSlots[i]!.active = false; this.puffAlphaAttr.setX(i, 0); this.puffMesh.setMatrixAt(i, this.zeroMat4)
    }
    this.footprintBirthAttr.needsUpdate = true; this.footprintMesh.instanceMatrix.needsUpdate = true
    this.puffAlphaAttr.needsUpdate = true; this.puffMesh.instanceMatrix.needsUpdate = true
    this.lastStepX = Number.NaN; this.lastStepZ = Number.NaN
  }

  private resolveFootprintPlacement(
    fx: number, fz: number, dirX: number, dirZ: number,
  ): { readonly wx: number; readonly wz: number; readonly y: number; readonly nx: number; readonly ny: number; readonly nz: number } | null {
    if (this.heightfield && !this.heightfield.isWalkable(fx, fz)) return null
    if (isPointInExclusionRects(fx, fz, this.exclusionRects)) return null
    const hfY = this.getGroundHeight(fx, fz)
    if (!Number.isFinite(hfY)) return null
    let wx = fx; let wz = fz; let surfY = hfY; let nx = 0; let ny = 1; let nz = 0; let isStruct = false
    if (this.walkableSurface) {
      const resolved = this.walkableSurface.resolvePrintPosition(fx, fz, dirX, dirZ, this.getGroundHeight)
      if (!resolved) return null
      wx = resolved.wx; wz = resolved.wz
      surfY = resolved.hit.y; nx = resolved.hit.nx; ny = resolved.hit.ny; nz = resolved.hit.nz
      isStruct = resolved.hit.kind !== 'terrain'
    }
    if (this.hasWater && !isStruct && surfY <= this.waterSurfaceY + 0.15) return null
    if (isInsideShelterBoxes(wx, surfY, wz, this.sharedUniforms) || isInsideHearthMelt(wx, wz, this.sharedUniforms)) return null
    if (!isStruct) {
      const hL = this.getGroundHeight(wx - 0.25, wz); const hR = this.getGroundHeight(wx + 0.25, wz)
      const hD = this.getGroundHeight(wx, wz - 0.25); const hU = this.getGroundHeight(wx, wz + 0.25)
      this.tmpNormal.set(hL - hR, 0.5, hD - hU).normalize()
      nx = this.tmpNormal.x; ny = this.tmpNormal.y; nz = this.tmpNormal.z
    }
    return { wx, wz, y: surfY, nx, ny, nz }
  }

  private emitPuffsAt(fx: number, fy: number, fz: number, dirX: number, dirZ: number, count: number, dashBoost: number): void {
    const perpX = -dirZ; const perpZ = dirX; const speedMul = 1 + dashBoost * 0.45
    for (let i = 0; i < count; i += 1) {
      const slot = this.puffSlots[this.puffCursor]!; this.puffCursor = (this.puffCursor + 1) % MAX_SNOW_PUFFS
      const side = (this.rng() - 0.5) * 2
      Object.assign(slot, {
        active: true, ageSec: 0, ttlSec: 0.42 + this.rng() * 0.24,
        x: fx + (this.rng() - 0.5) * 0.14, y: fy + 0.05, z: fz + (this.rng() - 0.5) * 0.14,
        vx: (perpX * side * (0.42 + this.rng() * 0.55) - dirX * (0.28 + this.rng() * 0.42)) * speedMul,
        vy: (0.68 + this.rng() * 0.58) * (1 + dashBoost * 0.25),
        vz: (perpZ * side * (0.42 + this.rng() * 0.55) - dirZ * (0.28 + this.rng() * 0.42)) * speedMul,
        scale: 0.65 + this.rng() * 0.55,
      })
    }
  }

  private stampSinglePrint(stepX: number, stepZ: number, dirX: number, dirZ: number, dashBoost: number): void {
    const side = this.isLeftFoot ? -1 : 1; const fx = stepX - dirZ * side * LATERAL_OFFSET_M; const fz = stepZ + dirX * side * LATERAL_OFFSET_M
    const placement = this.resolveFootprintPlacement(fx, fz, dirX, dirZ)
    const wasLeft = this.isLeftFoot; this.isLeftFoot = !this.isLeftFoot
    if (!placement) return

    this.tmpNormal.set(placement.nx, placement.ny, placement.nz).normalize()
    this.tmpQuat.setFromUnitVectors(UP_AXIS, this.tmpNormal).multiply(this.tmpYawQuat.setFromAxisAngle(UP_AXIS, Math.atan2(-dirX, -dirZ)))
    this.tmpPos.set(placement.wx, placement.y + 0.025, placement.wz); this.tmpScale.set(1, 1, 1)
    this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale)

    const idx = this.footprintCursor; this.footprintCursor = (this.footprintCursor + 1) % MAX_FOOTPRINTS
    const slot = this.footprintSlots[idx]!
    slot.active = true; slot.birthClockSec = this.footprintClock.value; slot.mirror = wasLeft ? 0 : 1
    this.footprintMirrorAttr.setX(idx, slot.mirror); this.footprintBirthAttr.setX(idx, slot.birthClockSec)
    this.footprintMesh.setMatrixAt(idx, this.tmpMat4)
    this.footprintMirrorAttr.needsUpdate = true; this.footprintBirthAttr.needsUpdate = true; this.footprintMesh.instanceMatrix.needsUpdate = true
    this.totalStampedCount += 1
    const basePuffs = dashBoost > 0.5 ? 6 : 2
    const puffCount = dashBoost > 0.5
      ? Math.max(1, Math.round(basePuffs * Math.max(0.2, this.snowDepthScale01)))
      : Math.round(basePuffs * this.snowDepthScale01)
    if (puffCount > 0) this.emitPuffsAt(placement.wx, placement.y, placement.wz, dirX, dirZ, puffCount, dashBoost)
  }

  private canStampNow = false

  public syncSeasonState(_activeSeason: Ws3dActiveSeason, snowAmount = 0): void {
    if (this.disposed) return
    const safeSnow = Number.isFinite(snowAmount) ? Math.max(0, snowAmount) : 0
    this.canStampNow = safeSnow >= MIN_SNOW_FOR_PRINTS
    const keepVisible = safeSnow >= MIN_SNOW_FOR_VISIBLE && (this.canStampNow || this.snowActive)
    this.snowDepthScale01 = this.canStampNow ? computeSnowDepthScale01(safeSnow) : 0
    const fadeRamp = Math.max(0, Math.min(1, (safeSnow - MIN_SNOW_FOR_VISIBLE) / (0.42 - MIN_SNOW_FOR_VISIBLE)))
    this.uSnowPrintOpacity.value = keepVisible ? fadeRamp * (0.65 + 0.30 * this.snowDepthScale01) : 0
    if (keepVisible === this.snowActive) return
    this.snowActive = keepVisible; this.root.visible = keepVisible
    if (!keepVisible) this.clearAll()
  }

  public pushStep(wx: number, wz: number, dirX: number, dirZ: number, dashBoost: number, activeSeason: Ws3dActiveSeason, snowAmount = 0): void {
    if (this.disposed) return
    this.syncSeasonState(activeSeason, snowAmount)
    if (!this.canStampNow) return
    if (!Number.isFinite(this.lastStepX) || !Number.isFinite(this.lastStepZ)) { this.lastStepX = wx; this.lastStepZ = wz; return }
    const dx = wx - this.lastStepX; const dz = wz - this.lastStepZ; const dist = Math.hypot(dx, dz)
    if (dist > TELEPORT_THRESHOLD_M) { this.lastStepX = wx; this.lastStepZ = wz; return }
    if (dist < STRIDE_STEP_M) return
    const len = Math.hypot(dirX, dirZ); const ux = len > 1e-4 ? dirX / len : dx / dist; const uz = len > 1e-4 ? dirZ / len : dz / dist
    const steps = Math.min(3, Math.floor(dist / STRIDE_STEP_M))
    for (let s = 1; s <= steps; s += 1) {
      const t = (s * STRIDE_STEP_M) / dist
      this.stampSinglePrint(this.lastStepX + dx * t, this.lastStepZ + dz * t, ux, uz, dashBoost)
    }
    const consumed = (steps * STRIDE_STEP_M) / dist
    this.lastStepX += dx * consumed; this.lastStepZ += dz * consumed
  }

  private stepPuffs(dt: number): void {
    let dirty = false; const drag = Math.exp(-3.6 * dt)
    for (let i = 0; i < MAX_SNOW_PUFFS; i += 1) {
      const p = this.puffSlots[i]!; if (!p.active) continue
      p.ageSec += dt; dirty = true
      if (p.ageSec >= p.ttlSec) {
        p.active = false; this.puffAlphaAttr.setX(i, 0); this.puffMesh.setMatrixAt(i, this.zeroMat4); continue
      }
      p.vx *= drag; p.vz *= drag; p.vy -= 3.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const t = p.ageSec / p.ttlSec
      this.tmpPos.set(p.x, p.y, p.z); this.tmpQuat.setFromAxisAngle(RIGHT_AXIS, -0.36); this.tmpScale.setScalar(p.scale * (0.65 + t * 0.75))
      this.tmpMat4.compose(this.tmpPos, this.tmpQuat, this.tmpScale)
      this.puffAlphaAttr.setX(i, Math.sin(Math.min(1, t) * Math.PI) * 0.72); this.puffMesh.setMatrixAt(i, this.tmpMat4)
    }
    if (dirty) { this.puffAlphaAttr.needsUpdate = true; this.puffMesh.instanceMatrix.needsUpdate = true }
  }

  public update(deltaSec: number, activeSeason: Ws3dActiveSeason, snowAmount = 0): void {
    if (this.disposed) return
    this.syncSeasonState(activeSeason, snowAmount)
    if (!this.snowActive) return
    const dt = Math.max(0, Math.min(0.1, Number.isFinite(deltaSec) ? deltaSec : 0))
    if (dt <= 0) return
    this.footprintClock.value += dt
    for (let i = 0; i < MAX_FOOTPRINTS; i += 1) {
      const s = this.footprintSlots[i]!
      if (s.active && this.footprintClock.value - s.birthClockSec >= FOOTPRINT_TTL_SEC) s.active = false
    }
    this.stepPuffs(dt)
  }

  public getDiagnostics(): Ws3dSnowFootprintsDiagnostics {
    let activeFootprintCount = 0; let activePuffCount = 0
    for (const s of this.footprintSlots) if (s.active && this.footprintClock.value - s.birthClockSec < FOOTPRINT_TTL_SEC) activeFootprintCount += 1
    for (const p of this.puffSlots) if (p.active) activePuffCount += 1
    return { activeFootprintCount, totalStampedCount: this.totalStampedCount, activePuffCount, visible: this.root.visible }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.root.parent?.remove(this.root)
  }
}
