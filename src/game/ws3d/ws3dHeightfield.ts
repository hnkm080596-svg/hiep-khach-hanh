// Fast O(1) bilinear terrain height and walkability field backed by Wutong prototype heightfield.json.

import { z } from 'zod'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'

const finiteNum = z.number().finite()

function isFiniteNumberArrayMin4(val: unknown): val is number[] {
  if (!Array.isArray(val) || val.length < 4) return false
  for (let i = 0; i < val.length; i += 1) {
    const n = val[i]
    if (typeof n !== 'number' || !Number.isFinite(n)) return false
  }
  return true
}

function isBinaryFlagArrayMin4(val: unknown): val is number[] {
  if (!Array.isArray(val) || val.length < 4) return false
  for (let i = 0; i < val.length; i += 1) {
    const n = val[i]
    if (n !== 0 && n !== 1) return false
  }
  return true
}

export const ws3dHeightfieldSchema = z
  .object({
    minX: finiteNum,
    maxX: finiteNum,
    minZ: finiteNum,
    maxZ: finiteNum,
    cols: z.number().int().min(2).max(2048),
    rows: z.number().int().min(2).max(2048),
    cellSizeM: z.number().finite().positive(),
    heights: z.custom<number[]>(isFiniteNumberArrayMin4),
    walkable: z.custom<number[]>(isBinaryFlagArrayMin4),
  })
  .refine((d) => d.maxX > d.minX && d.maxZ > d.minZ, {
    message: 'Heightfield bounds require maxX > minX and maxZ > minZ',
  })
  .refine((d) => d.heights.length === d.cols * d.rows && d.walkable.length === d.cols * d.rows, {
    message: 'Heightfield heights and walkable arrays must match cols * rows',
  })

export type Ws3dHeightfieldData = z.infer<typeof ws3dHeightfieldSchema>

export interface Ws3dHeightfieldBounds {
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly widthM: number
  readonly depthM: number
  readonly cols: number
  readonly rows: number
  readonly cellSizeM: number
}

export class Ws3dHeightfield {
  private readonly minX: number
  private readonly maxX: number
  private readonly minZ: number
  private readonly maxZ: number
  private readonly cols: number
  private readonly rows: number
  private readonly cellSizeM: number
  private readonly invSpanX: number
  private readonly invSpanZ: number
  private readonly heights: Float32Array
  private readonly walkable: Uint8Array

  constructor(data: Ws3dHeightfieldData) {
    this.minX = data.minX
    this.maxX = data.maxX
    this.minZ = data.minZ
    this.maxZ = data.maxZ
    this.cols = data.cols
    this.rows = data.rows
    this.cellSizeM = data.cellSizeM
    this.invSpanX = (data.cols - 1) / Math.max(1e-4, data.maxX - data.minX)
    this.invSpanZ = (data.rows - 1) / Math.max(1e-4, data.maxZ - data.minZ)
    this.heights = Float32Array.from(data.heights)
    this.walkable = Uint8Array.from(data.walkable)
  }

  public getBounds(): Ws3dHeightfieldBounds {
    return {
      minX: this.minX,
      maxX: this.maxX,
      minZ: this.minZ,
      maxZ: this.maxZ,
      widthM: this.maxX - this.minX,
      depthM: this.maxZ - this.minZ,
      cols: this.cols,
      rows: this.rows,
      cellSizeM: this.cellSizeM,
    }
  }

  public getCellCount(): number {
    return this.cols * this.rows
  }

  public sampleHeight(wx: number, wz: number): number {
    const gx = this.clampGridX((wx - this.minX) * this.invSpanX)
    const gz = this.clampGridZ((wz - this.minZ) * this.invSpanZ)
    const x0 = Math.floor(gx)
    const z0 = Math.floor(gz)
    const x1 = Math.min(this.cols - 1, x0 + 1)
    const z1 = Math.min(this.rows - 1, z0 + 1)
    const fx = gx - x0
    const fz = gz - z0

    const i00 = z0 * this.cols + x0
    const i10 = z0 * this.cols + x1
    const i01 = z1 * this.cols + x0
    const i11 = z1 * this.cols + x1

    const w00 = (1 - fx) * (1 - fz)
    const w10 = fx * (1 - fz)
    const w01 = (1 - fx) * fz
    const w11 = fx * fz

    const m00 = this.walkable[i00] ?? 0
    const m10 = this.walkable[i10] ?? 0
    const m01 = this.walkable[i01] ?? 0
    const m11 = this.walkable[i11] ?? 0
    const walkWeight = w00 * m00 + w10 * m10 + w01 * m01 + w11 * m11

    if (walkWeight > 1e-4) {
      return (
        (this.heights[i00]! * w00 * m00 +
          this.heights[i10]! * w10 * m10 +
          this.heights[i01]! * w01 * m01 +
          this.heights[i11]! * w11 * m11) /
        walkWeight
      )
    }

    return (
      this.heights[i00]! * w00 +
      this.heights[i10]! * w10 +
      this.heights[i01]! * w01 +
      this.heights[i11]! * w11
    )
  }

  public isWalkable(wx: number, wz: number): boolean {
    if (wx < this.minX || wx > this.maxX || wz < this.minZ || wz > this.maxZ) return false
    const cx = Math.min(this.cols - 1, Math.max(0, Math.round((wx - this.minX) * this.invSpanX)))
    const cz = Math.min(this.rows - 1, Math.max(0, Math.round((wz - this.minZ) * this.invSpanZ)))
    return this.walkable[cz * this.cols + cx] === 1
  }

  public resolveNearestWalkable(
    wx: number,
    wz: number,
    maxRadiusM = 6,
  ): { readonly wx: number; readonly wz: number } {
    if (this.isWalkable(wx, wz)) return { wx, wz }
    const cx0 = Math.min(this.cols - 1, Math.max(0, Math.round((wx - this.minX) * this.invSpanX)))
    const cz0 = Math.min(this.rows - 1, Math.max(0, Math.round((wz - this.minZ) * this.invSpanZ)))
    const maxRing = Math.max(1, Math.ceil(maxRadiusM / Math.max(0.1, this.cellSizeM)))
    let bestDistSq = Infinity
    let bestWx = Math.min(this.maxX, Math.max(this.minX, wx))
    let bestWz = Math.min(this.maxZ, Math.max(this.minZ, wz))

    for (let ring = 1; ring <= maxRing; ring += 1) {
      const found = this.scanWalkableRing(cx0, cz0, ring, wx, wz, bestDistSq)
      if (found) {
        bestDistSq = found.distSq
        bestWx = found.wx
        bestWz = found.wz
        break
      }
    }
    return { wx: bestWx, wz: bestWz }
  }

  public resolveWalkableSlide(
    fromWx: number,
    fromWz: number,
    toWx: number,
    toWz: number,
  ): { readonly wx: number; readonly wz: number } {
    if (this.isWalkable(toWx, toWz)) return { wx: toWx, wz: toWz }
    if (this.isWalkable(toWx, fromWz)) return { wx: toWx, wz: fromWz }
    if (this.isWalkable(fromWx, toWz)) return { wx: fromWx, wz: toWz }

    let lo = 0
    let hi = 1
    let bestX = fromWx
    let bestZ = fromWz
    for (let i = 0; i < 5; i += 1) {
      const mid = (lo + hi) * 0.5
      const mx = fromWx + (toWx - fromWx) * mid
      const mz = fromWz + (toWz - fromWz) * mid
      if (this.isWalkable(mx, mz)) {
        bestX = mx
        bestZ = mz
        lo = mid
      } else {
        hi = mid
      }
    }
    return { wx: bestX, wz: bestZ }
  }

  private scanWalkableRing(
    cx0: number,
    cz0: number,
    ring: number,
    refWx: number,
    refWz: number,
    currentBestSq: number,
  ): { readonly wx: number; readonly wz: number; readonly distSq: number } | null {
    let bestSq = currentBestSq
    let bestWx = refWx
    let bestWz = refWz
    let matched = false

    const zMin = Math.max(0, cz0 - ring)
    const zMax = Math.min(this.rows - 1, cz0 + ring)
    const xMin = Math.max(0, cx0 - ring)
    const xMax = Math.min(this.cols - 1, cx0 + ring)

    for (let cz = zMin; cz <= zMax; cz += 1) {
      for (let cx = xMin; cx <= xMax; cx += 1) {
        if (Math.abs(cx - cx0) !== ring && Math.abs(cz - cz0) !== ring) continue
        if (this.walkable[cz * this.cols + cx] !== 1) continue
        const pwx = this.minX + cx / this.invSpanX
        const pwz = this.minZ + cz / this.invSpanZ
        const dSq = (pwx - refWx) ** 2 + (pwz - refWz) ** 2
        if (dSq < bestSq) {
          bestSq = dSq
          bestWx = pwx
          bestWz = pwz
          matched = true
        }
      }
    }
    return matched ? { wx: bestWx, wz: bestWz, distSq: bestSq } : null
  }

  private clampGridX(gx: number): number {
    return Math.min(this.cols - 1, Math.max(0, gx))
  }

  private clampGridZ(gz: number): number {
    return Math.min(this.rows - 1, Math.max(0, gz))
  }
}

export function resolveWalkableClickTarget(
  hitWx: number,
  hitWz: number,
  mapper: Ws3dCoordMapper,
  heightfield: Ws3dHeightfield | null,
  heroCore?: { readonly x: number; readonly y: number },
): { readonly x: number; readonly y: number } | null {
  if (!heightfield) return mapper.worldXZToCore(hitWx, hitWz)
  if (heightfield.isWalkable(hitWx, hitWz)) return mapper.worldXZToCore(hitWx, hitWz)

  const snapped = heightfield.resolveNearestWalkable(hitWx, hitWz, 3.5)
  if (heightfield.isWalkable(snapped.wx, snapped.wz)) {
    return mapper.worldXZToCore(snapped.wx, snapped.wz)
  }

  if (heroCore) {
    const heroW = mapper.coreToWorldXZ(heroCore.x, heroCore.y)
    const slid = heightfield.resolveWalkableSlide(heroW.wx, heroW.wz, hitWx, hitWz)
    if (heightfield.isWalkable(slid.wx, slid.wz)) {
      return mapper.worldXZToCore(slid.wx, slid.wz)
    }
  }
  return null
}

export function resolveWalkableMoveDirection(
  dx: number,
  dy: number,
  mapper: Ws3dCoordMapper,
  heightfield: Ws3dHeightfield | null,
  heroCore?: { readonly x: number; readonly y: number },
): { readonly dx: number; readonly dy: number } | null {
  if (!heightfield || !heroCore) return { dx, dy }
  const heroW = mapper.coreToWorldXZ(heroCore.x, heroCore.y)
  const lookAheadM = 0.55
  const targetWx = heroW.wx + dx * lookAheadM
  const targetWz = heroW.wz + dy * lookAheadM
  if (heightfield.isWalkable(targetWx, targetWz)) return { dx, dy }

  const slid = heightfield.resolveWalkableSlide(heroW.wx, heroW.wz, targetWx, targetWz)
  const sdx = slid.wx - heroW.wx
  const sdz = slid.wz - heroW.wz
  const sLen = Math.hypot(sdx, sdz)
  if (sLen < 0.08) return null
  return { dx: sdx / sLen, dy: sdz / sLen }
}
