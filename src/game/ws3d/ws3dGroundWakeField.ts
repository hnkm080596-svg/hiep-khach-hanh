// North-biased toroidal 160x160 (40m x 40m @ 0.25m/texel) ground wake DataTexture for grass parting, leaf scatter & snow troughs.

import * as THREE from 'three'

export const WAKE_GRID_SIZE = 160
const WAKE_TEXEL_SIZE_M = 0.25
const WAKE_SPAN_M = WAKE_GRID_SIZE * WAKE_TEXEL_SIZE_M
export const WAKE_INV_SPAN_M = 1 / WAKE_SPAN_M
const WAKE_HALF_GRID = WAKE_GRID_SIZE / 2
const WAKE_NORTH_BIAS_M = 8.0
export const WAKE_HALF_SAFE_SPAN_M = WAKE_SPAN_M * 0.5 - WAKE_TEXEL_SIZE_M * 2
export const WAKE_FAST_TTL_SEC = 3.5
export const WAKE_SLOW_TTL_SEC = 15.0
const WAKE_TELEPORT_THRESHOLD_M = 8.0

const NEUTRAL_DIR_BYTE = 127
const DIR_SCALE_BYTE = 254

export interface Ws3dGroundWakeStepOptions {
  readonly strength?: number
  readonly dashBoost?: number
  readonly allowSnowStamp?: boolean
  readonly allowSlowTrack?: boolean
}

export interface Ws3dGroundWakeUniformTarget {
  readonly uWakeMap: { value: THREE.DataTexture }
  readonly uWakeParams: { value: THREE.Vector4 }
}

export interface Ws3dGroundWakeSample {
  readonly dirX: number
  readonly dirZ: number
  readonly fastWake01: number
  readonly slowWake01: number
}

export interface Ws3dGroundWakeDiagnostics {
  readonly centerX: number
  readonly centerZ: number
  readonly originGx: number
  readonly originGz: number
  readonly hasActiveFast: boolean
  readonly hasActiveSlow: boolean
  readonly activeTexelCount: number
  readonly textureVersion: number
}

interface CapsuleBrushParams {
  readonly prevX: number; readonly prevZ: number
  readonly currX: number; readonly currZ: number
  readonly dx: number; readonly dz: number
  readonly segLenSq: number
  readonly fwdX: number; readonly fwdZ: number
  readonly perpX: number; readonly perpZ: number
  readonly fastRadiusM: number; readonly slowRadiusM: number
  readonly fastIntensity: number; readonly slowIntensity: number
  readonly stampSlow: boolean
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const clampRange = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function posMod(n: number, mod: number): number {
  return ((n % mod) + mod) % mod
}

function encodeDirByte(dirComponent: number): number {
  return Math.max(0, Math.min(DIR_SCALE_BYTE, Math.round((dirComponent * 0.5 + 0.5) * DIR_SCALE_BYTE)))
}

function decodeDirByte(byteVal: number): number {
  return (byteVal / DIR_SCALE_BYTE) * 2 - 1
}

export class Ws3dGroundWakeField {
  public readonly texture: THREE.DataTexture
  private readonly data: Uint8Array
  private originGx = 0
  private originGz = 0
  private centerX = 0
  private centerZ = -WAKE_NORTH_BIAS_M
  private prevHeroX = 0
  private prevHeroZ = 0
  private hasPrevHero = false
  private fastAccum = 0
  private slowAccum = 0
  private hasActiveFast = false
  private hasActiveSlow = false
  private disposed = false

  constructor(initialWx?: number, initialWz?: number) {
    this.data = new Uint8Array(WAKE_GRID_SIZE * WAKE_GRID_SIZE * 4)
    this.texture = new THREE.DataTexture(this.data, WAKE_GRID_SIZE, WAKE_GRID_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
    this.texture.name = 'WS3D_GroundWakeField'
    this.texture.colorSpace = THREE.NoColorSpace
    this.texture.wrapS = THREE.RepeatWrapping
    this.texture.wrapT = THREE.RepeatWrapping
    this.texture.magFilter = THREE.LinearFilter
    this.texture.minFilter = THREE.LinearFilter
    this.texture.generateMipmaps = false
    this.texture.flipY = false
    this.reset(initialWx, initialWz)
  }

  private computeGridOrigin(wx: number, wz: number): { readonly nextOx: number; readonly nextOz: number } {
    const safeX = Number.isFinite(wx) ? wx : 0
    const safeZ = Number.isFinite(wz) ? wz : 0
    return {
      nextOx: Math.round(safeX / WAKE_TEXEL_SIZE_M) - WAKE_HALF_GRID,
      nextOz: Math.round((safeZ - WAKE_NORTH_BIAS_M) / WAKE_TEXEL_SIZE_M) - WAKE_HALF_GRID,
    }
  }

  private updateOriginState(nextOx: number, nextOz: number): void {
    this.originGx = nextOx
    this.originGz = nextOz
    this.centerX = (nextOx + WAKE_HALF_GRID) * WAKE_TEXEL_SIZE_M
    this.centerZ = (nextOz + WAKE_HALF_GRID) * WAKE_TEXEL_SIZE_M
  }

  private clearAllTexels(markDirty: boolean): void {
    for (let i = 0; i < this.data.length; i += 4) {
      this.data[i] = NEUTRAL_DIR_BYTE
      this.data[i + 1] = NEUTRAL_DIR_BYTE
      this.data[i + 2] = 0
      this.data[i + 3] = 0
    }
    this.fastAccum = 0
    this.slowAccum = 0
    this.hasActiveFast = false
    this.hasActiveSlow = false
    if (markDirty) this.texture.needsUpdate = true
  }

  private clearTexelAt(idx: number): boolean {
    if (this.data[idx + 2] === 0 && this.data[idx + 3] === 0 && this.data[idx] === NEUTRAL_DIR_BYTE && this.data[idx + 1] === NEUTRAL_DIR_BYTE) {
      return false
    }
    this.data[idx] = NEUTRAL_DIR_BYTE
    this.data[idx + 1] = NEUTRAL_DIR_BYTE
    this.data[idx + 2] = 0
    this.data[idx + 3] = 0
    return true
  }

  private clearAxisSpan(startIdx: number, endIdx: number, isColumn: boolean): boolean {
    let dirty = false
    for (let g = startIdx; g < endIdx; g += 1) {
      const p = posMod(g, WAKE_GRID_SIZE)
      for (let q = 0; q < WAKE_GRID_SIZE; q += 1) {
        const idx = isColumn ? (q * WAKE_GRID_SIZE + p) * 4 : (p * WAKE_GRID_SIZE + q) * 4
        if (this.clearTexelAt(idx)) dirty = true
      }
    }
    return dirty
  }

  private scrollToHero(wx: number, wz: number): boolean {
    const { nextOx, nextOz } = this.computeGridOrigin(wx, wz)
    const dx = nextOx - this.originGx
    const dz = nextOz - this.originGz
    if (dx === 0 && dz === 0) return false
    if (!this.hasActiveFast && !this.hasActiveSlow) {
      this.updateOriginState(nextOx, nextOz)
      return false
    }
    if (Math.abs(dx) >= WAKE_GRID_SIZE || Math.abs(dz) >= WAKE_GRID_SIZE) {
      this.updateOriginState(nextOx, nextOz)
      this.clearAllTexels(true)
      return true
    }
    let dirty = false
    if (dx > 0) dirty = this.clearAxisSpan(this.originGx + WAKE_GRID_SIZE, nextOx + WAKE_GRID_SIZE, true) || dirty
    else if (dx < 0) dirty = this.clearAxisSpan(nextOx, this.originGx, true) || dirty
    if (dz > 0) dirty = this.clearAxisSpan(this.originGz + WAKE_GRID_SIZE, nextOz + WAKE_GRID_SIZE, false) || dirty
    else if (dz < 0) dirty = this.clearAxisSpan(nextOz, this.originGz, false) || dirty
    this.updateOriginState(nextOx, nextOz)
    return dirty
  }

  public reset(wx?: number, wz?: number): void {
    if (this.disposed) return
    const hasCoords = wx !== undefined && wz !== undefined && Number.isFinite(wx) && Number.isFinite(wz)
    const safeX = hasCoords ? wx : 0
    const safeZ = hasCoords ? wz : 0
    const { nextOx, nextOz } = this.computeGridOrigin(safeX, safeZ)
    this.updateOriginState(nextOx, nextOz)
    this.clearAllTexels(true)
    this.prevHeroX = safeX
    this.prevHeroZ = safeZ
    this.hasPrevHero = hasCoords
  }

  private writeWakeTexelDir(idx: number, rx: number, rz: number, gx: number, gz: number, brush: CapsuleBrushParams): void {
    const lat = rx * brush.perpX + rz * brush.perpZ
    const tieSign = (((gx * 73856093) ^ (gz * 19349663)) & 1) !== 0 ? -1 : 1
    const sideSign = Math.abs(lat) > 0.02 ? (lat > 0 ? 1 : -1) : tieSign
    const latW = 0.55 + 0.45 * Math.min(1, Math.abs(lat) / Math.max(0.1, brush.fastRadiusM * 0.45))
    const bx = brush.perpX * sideSign * latW + brush.fwdX * 0.45
    const bz = brush.perpZ * sideSign * latW + brush.fwdZ * 0.45
    const bLen = Math.hypot(bx, bz) || 1
    this.data[idx] = encodeDirByte(bx / bLen)
    this.data[idx + 1] = encodeDirByte(bz / bLen)
  }

  private stampTexel(gx: number, gz: number, rowBase: number, tz: number, brush: CapsuleBrushParams, maxRadiusSq: number): boolean {
    const tx = (gx + 0.5) * WAKE_TEXEL_SIZE_M
    const t = brush.segLenSq > 1e-8 ? clamp01(((tx - brush.prevX) * brush.dx + (tz - brush.prevZ) * brush.dz) / brush.segLenSq) : 1
    const rx = tx - (brush.prevX + brush.dx * t)
    const rz = tz - (brush.prevZ + brush.dz * t)
    const distSq = rx * rx + rz * rz
    if (distSq >= maxRadiusSq) return false

    const d = Math.sqrt(distSq)
    const wFast = d < brush.fastRadiusM ? brush.fastIntensity * (1 - smoothstep01(0.15 * brush.fastRadiusM, brush.fastRadiusM, d)) : 0
    const wSlow = brush.stampSlow && d < brush.slowRadiusM ? brush.slowIntensity * (1 - smoothstep01(0.15 * brush.slowRadiusM, brush.slowRadiusM, d)) : 0
    const nextB = Math.round(clamp01(wFast) * 255)
    const nextA = Math.round(clamp01(wSlow) * 255)
    if (nextB === 0 && nextA === 0) return false

    const idx = rowBase + posMod(gx, WAKE_GRID_SIZE) * 4
    const curB = this.data[idx + 2]!
    const curA = this.data[idx + 3]!
    if (nextB <= curB && nextA <= curA) return false

    this.writeWakeTexelDir(idx, rx, rz, gx, gz, brush)
    if (nextB > curB) { this.data[idx + 2] = nextB; this.hasActiveFast = true }
    if (nextA > curA) { this.data[idx + 3] = nextA; this.hasActiveSlow = true }
    return true
  }

  private stampCapsule(brush: CapsuleBrushParams): boolean {
    const maxRadius = brush.stampSlow ? Math.max(brush.fastRadiusM, brush.slowRadiusM) : brush.fastRadiusM
    const maxRadiusSq = maxRadius * maxRadius
    const minGx = Math.max(this.originGx, Math.floor((Math.min(brush.prevX, brush.currX) - maxRadius) / WAKE_TEXEL_SIZE_M))
    const maxGx = Math.min(this.originGx + WAKE_GRID_SIZE - 1, Math.floor((Math.max(brush.prevX, brush.currX) + maxRadius) / WAKE_TEXEL_SIZE_M))
    const minGz = Math.max(this.originGz, Math.floor((Math.min(brush.prevZ, brush.currZ) - maxRadius) / WAKE_TEXEL_SIZE_M))
    const maxGz = Math.min(this.originGz + WAKE_GRID_SIZE - 1, Math.floor((Math.max(brush.prevZ, brush.currZ) + maxRadius) / WAKE_TEXEL_SIZE_M))

    let dirty = false
    for (let gz = minGz; gz <= maxGz; gz += 1) {
      const tz = (gz + 0.5) * WAKE_TEXEL_SIZE_M
      const rowBase = posMod(gz, WAKE_GRID_SIZE) * WAKE_GRID_SIZE * 4
      for (let gx = minGx; gx <= maxGx; gx += 1) {
        if (this.stampTexel(gx, gz, rowBase, tz, brush, maxRadiusSq)) dirty = true
      }
    }
    return dirty
  }

  public pushStep(wx: number, wz: number, dirX = 0, dirZ = 0, options: Ws3dGroundWakeStepOptions = {}): void {
    if (this.disposed || !Number.isFinite(wx) || !Number.isFinite(wz)) return
    if (!this.hasPrevHero) {
      const { nextOx, nextOz } = this.computeGridOrigin(wx, wz)
      this.updateOriginState(nextOx, nextOz)
      this.prevHeroX = wx; this.prevHeroZ = wz; this.hasPrevHero = true
      return
    }
    const dx = wx - this.prevHeroX
    const dz = wz - this.prevHeroZ
    const dist = Math.hypot(dx, dz)
    if (dist > WAKE_TELEPORT_THRESHOLD_M) { this.reset(wx, wz); return }

    let dirty = this.scrollToHero(wx, wz)
    if (dist < 0.002) { if (dirty) this.texture.needsUpdate = true; return }

    const dLen = Number.isFinite(dirX) && Number.isFinite(dirZ) ? Math.hypot(dirX, dirZ) : 0
    const fwdX = dLen > 1e-4 ? dirX / dLen : dx / dist
    const fwdZ = dLen > 1e-4 ? dirZ / dLen : dz / dist
    const strength = clampRange(options.strength ?? 0.85, 0.1, 1.6)
    const dashBoost = clampRange(options.dashBoost ?? 0, 0, 2.0)
    const stamped = this.stampCapsule({
      prevX: this.prevHeroX, prevZ: this.prevHeroZ, currX: wx, currZ: wz, dx, dz, segLenSq: dx * dx + dz * dz,
      fwdX, fwdZ, perpX: -fwdZ, perpZ: fwdX,
      fastRadiusM: 0.72 + dashBoost * 0.25, slowRadiusM: 0.5 + dashBoost * 0.15,
      fastIntensity: clamp01(0.68 + strength * 0.22 + dashBoost * 0.18),
      slowIntensity: clamp01(0.62 + strength * 0.22 + dashBoost * 0.16),
      stampSlow: options.allowSnowStamp === true || options.allowSlowTrack === true,
    })
    dirty = dirty || stamped
    this.prevHeroX = wx; this.prevHeroZ = wz
    if (dirty) this.texture.needsUpdate = true
  }

  public update(dtSec: number): void {
    if (this.disposed || (!this.hasActiveFast && !this.hasActiveSlow)) {
      this.fastAccum = 0; this.slowAccum = 0; return
    }
    const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0
    if (dt <= 0) return

    let fastDrop = 0
    if (this.hasActiveFast) {
      this.fastAccum += dt * (255 / WAKE_FAST_TTL_SEC)
      fastDrop = Math.min(255, Math.floor(this.fastAccum))
      this.fastAccum -= fastDrop
    } else this.fastAccum = 0

    let slowDrop = 0
    if (this.hasActiveSlow) {
      this.slowAccum += dt * (255 / WAKE_SLOW_TTL_SEC)
      slowDrop = Math.min(255, Math.floor(this.slowAccum))
      this.slowAccum -= slowDrop
    } else this.slowAccum = 0

    if (fastDrop > 0 || slowDrop > 0) this.applyDecayDrops(fastDrop, slowDrop)
  }

  private applyDecayDrops(fastDrop: number, slowDrop: number): void {
    let stillFast = false
    let stillSlow = false
    let changed = false
    for (let i = 0; i < this.data.length; i += 4) {
      const b = this.data[i + 2]!
      const a = this.data[i + 3]!
      if (b === 0 && a === 0) continue
      const nb = b > 0 && fastDrop > 0 ? Math.max(0, b - fastDrop) : b
      const na = a > 0 && slowDrop > 0 ? Math.max(0, a - slowDrop) : a
      if (nb !== b) { this.data[i + 2] = nb; changed = true }
      if (na !== a) { this.data[i + 3] = na; changed = true }
      if (nb > 0) stillFast = true
      if (na > 0) stillSlow = true
      if (nb === 0 && na === 0) { this.data[i] = NEUTRAL_DIR_BYTE; this.data[i + 1] = NEUTRAL_DIR_BYTE }
    }
    this.hasActiveFast = stillFast
    this.hasActiveSlow = stillSlow
    if (changed) this.texture.needsUpdate = true
  }

  public writeUniforms(target: Ws3dGroundWakeUniformTarget): void {
    target.uWakeMap.value = this.texture
    target.uWakeParams.value.set(this.centerX, this.centerZ, WAKE_INV_SPAN_M, WAKE_HALF_SAFE_SPAN_M)
  }

  public sampleAtWorld(wx: number, wz: number): Ws3dGroundWakeSample {
    if (!Number.isFinite(wx) || !Number.isFinite(wz)) {
      return { dirX: 0, dirZ: 0, fastWake01: 0, slowWake01: 0 }
    }
    const gx = Math.floor(wx / WAKE_TEXEL_SIZE_M)
    const gz = Math.floor(wz / WAKE_TEXEL_SIZE_M)
    if (gx < this.originGx || gx >= this.originGx + WAKE_GRID_SIZE || gz < this.originGz || gz >= this.originGz + WAKE_GRID_SIZE) {
      return { dirX: 0, dirZ: 0, fastWake01: 0, slowWake01: 0 }
    }
    const idx = (posMod(gz, WAKE_GRID_SIZE) * WAKE_GRID_SIZE + posMod(gx, WAKE_GRID_SIZE)) * 4
    return {
      dirX: decodeDirByte(this.data[idx]!),
      dirZ: decodeDirByte(this.data[idx + 1]!),
      fastWake01: this.data[idx + 2]! / 255,
      slowWake01: this.data[idx + 3]! / 255,
    }
  }

  public getDiagnostics(): Ws3dGroundWakeDiagnostics {
    let activeTexelCount = 0
    for (let i = 0; i < this.data.length; i += 4) {
      if (this.data[i + 2]! > 0 || this.data[i + 3]! > 0) activeTexelCount += 1
    }
    return {
      centerX: this.centerX, centerZ: this.centerZ, originGx: this.originGx, originGz: this.originGz,
      hasActiveFast: this.hasActiveFast, hasActiveSlow: this.hasActiveSlow,
      activeTexelCount, textureVersion: this.texture.version,
    }
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.texture.dispose()
  }
}
