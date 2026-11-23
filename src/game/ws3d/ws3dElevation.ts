// Deterministic multi-tier elevation, stair ramp, arched bridge, procedural stream mask, and cliff edge field.

import * as THREE from 'three'
import type {
  Ws3dBridgePlacementDef,
  Ws3dElevationRegionDef,
  Ws3dSceneManifest,
  Ws3dStairDef,
  Ws3dStreamDef,
  Ws3dSurfaceKind,
  Ws3dSurfacePatchDef,
} from './ws3dSchema'

export interface Ws3dWaterPoint {
  readonly wx: number
  readonly wz: number
}

export interface Ws3dCliffSegment {
  readonly x0: number
  readonly z0: number
  readonly x1: number
  readonly z1: number
  readonly bottomY: number
  readonly topY: number
  readonly normalX: number
  readonly normalZ: number
  readonly surface: Ws3dSurfaceKind
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function pointToSegmentDistAndWidth(
  px: number,
  pz: number,
  ax: number,
  az: number,
  aw: number,
  bx: number,
  bz: number,
  bw: number,
): { readonly dist: number; readonly halfW: number } {
  const dx = bx - ax
  const dz = bz - az
  const lenSq = dx * dx + dz * dz
  const t = lenSq < 1e-6 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq))
  const cx = ax + dx * t
  const cz = az + dz * t
  return { dist: Math.hypot(px - cx, pz - cz), halfW: aw + (bw - aw) * t }
}

function sampleStairElevation(stair: Ws3dStairDef, wx: number, wz: number): number | null {
  const isNS = stair.ascentDir === 'north' || stair.ascentDir === 'south'
  const halfX = (isNS ? stair.widthM : stair.lengthM) * 0.5
  const halfZ = (isNS ? stair.lengthM : stair.widthM) * 0.5
  const dx = wx - stair.wx
  const dz = wz - stair.wz
  if (Math.abs(dx) > halfX || Math.abs(dz) > halfZ) return null
  let u = 0
  if (stair.ascentDir === 'north') u = (halfZ - dz) / Math.max(0.1, stair.lengthM)
  else if (stair.ascentDir === 'south') u = (dz + halfZ) / Math.max(0.1, stair.lengthM)
  else if (stair.ascentDir === 'east') u = (dx + halfX) / Math.max(0.1, stair.lengthM)
  else u = (halfX - dx) / Math.max(0.1, stair.lengthM)
  const clamped = Math.max(0, Math.min(1, u))
  return stair.fromY + (stair.toY - stair.fromY) * clamped
}

function sampleBridgeElevation(bridge: Ws3dBridgePlacementDef, wx: number, wz: number): number | null {
  const dx = wx - bridge.wx
  const dz = wz - bridge.wz
  const c = Math.cos(-bridge.rotY)
  const s = Math.sin(-bridge.rotY)
  const lx = dx * c + dz * s
  const lz = -dx * s + dz * c
  const halfW = bridge.spanWidthM * 0.5
  const halfL = bridge.spanLengthM * 0.5
  if (Math.abs(lx) > halfW || Math.abs(lz) > halfL) return null
  const u = lz / Math.max(0.1, halfL)
  return bridge.wy + bridge.archHeightM * Math.max(0, 1 - u * u)
}

function sliceInterval(start: number, end: number, cutouts: ReadonlyArray<readonly [number, number]>): Array<readonly [number, number]> {
  let intervals: Array<readonly [number, number]> = [[start, end]]
  for (const [c0, c1] of cutouts) {
    const next: Array<readonly [number, number]> = []
    for (const [a, b] of intervals) {
      if (c1 <= a || c0 >= b) { next.push([a, b]); continue }
      if (c0 > a + 0.15) next.push([a, c0])
      if (c1 < b - 0.15) next.push([c1, b])
    }
    intervals = next
  }
  return intervals
}

export class Ws3dElevationField {
  public readonly worldWidthM: number
  public readonly worldDepthM: number
  public readonly waterSurfaceY: number
  private readonly regions: readonly Ws3dElevationRegionDef[]
  private readonly patches: readonly Ws3dSurfacePatchDef[]
  private readonly stairs: readonly Ws3dStairDef[]
  private readonly streams: readonly Ws3dStreamDef[]
  private readonly bridges: readonly Ws3dBridgePlacementDef[]
  private readonly cachedWaterPoints: Ws3dWaterPoint[]

  constructor(scene3d: Ws3dSceneManifest | null, fallbackW = 84, fallbackD = 64) {
    this.worldWidthM = scene3d?.worldWidthM ?? fallbackW
    this.worldDepthM = scene3d?.worldDepthM ?? fallbackD
    this.waterSurfaceY = scene3d?.waterSurfaceY ?? -0.25
    this.regions = scene3d?.elevationRegions ?? []
    this.patches = scene3d?.surfacePatches ?? []
    this.stairs = scene3d?.stairs ?? []
    this.streams = scene3d?.streams ?? []
    this.bridges = scene3d?.bridges ?? []
    this.cachedWaterPoints = this.collectWaterSamplePoints()
  }

  public getTierElevation(wx: number, wz: number): number {
    const cx = Math.max(0, Math.min(this.worldWidthM, wx))
    const cz = Math.max(0, Math.min(this.worldDepthM, wz))
    let best = 0
    for (const reg of this.regions) {
      if (cx >= reg.minX && cx <= reg.maxX && cz >= reg.minZ && cz <= reg.maxZ && reg.elevationM > best) {
        best = reg.elevationM
      }
    }
    return best
  }

  private getInsetTierElevation(wx: number, wz: number, insetM: number): number {
    const cx = Math.max(0, Math.min(this.worldWidthM, wx))
    const cz = Math.max(0, Math.min(this.worldDepthM, wz))
    let best = 0
    for (const reg of this.regions) {
      const minX = reg.minX <= 0.1 ? -1e4 : reg.minX + insetM
      const maxX = reg.maxX >= this.worldWidthM - 0.1 ? 1e4 : reg.maxX - insetM
      const minZ = reg.minZ <= 0.1 ? -1e4 : reg.minZ + insetM
      const maxZ = reg.maxZ >= this.worldDepthM - 0.1 ? 1e4 : reg.maxZ - insetM
      if (cx >= minX && cx <= maxX && cz >= minZ && cz <= maxZ && reg.elevationM > best) {
        best = reg.elevationM
      }
    }
    return best
  }

  public getGroundHeight(wx: number, wz: number): number {
    for (const bridge of this.bridges) {
      const y = sampleBridgeElevation(bridge, wx, wz)
      if (y !== null) return y
    }
    for (const stair of this.stairs) {
      const y = sampleStairElevation(stair, wx, wz)
      if (y !== null) return y
    }
    return this.getTierElevation(wx, wz)
  }

  public sampleStreamMask(wx: number, wz: number): { readonly water: number; readonly bedDepthM: number } {
    let bestWater = 0
    let bestDepth = 0
    for (const stream of this.streams) {
      const pts = stream.points
      for (let i = 0; i < pts.length - 1; i += 1) {
        const a = pts[i]!
        const b = pts[i + 1]!
        const res = pointToSegmentDistAndWidth(wx, wz, a[0], a[1], a[2], b[0], b[1], b[2])
        const w = 1 - smoothstep(res.halfW * 0.62, res.halfW * 1.18, res.dist)
        if (w > bestWater) {
          bestWater = w
          bestDepth = stream.bedDepthM
        }
      }
    }
    return { water: bestWater, bedDepthM: bestDepth }
  }

  public getTerrainVertexHeight(wx: number, wz: number): number {
    for (const stair of this.stairs) {
      const y = sampleStairElevation(stair, wx, wz)
      if (y !== null) return y
    }
    // Inset plateau lookup by 0.48m so sloped terrain grid cells stay behind vertical cliff walls.
    const tierY = this.getInsetTierElevation(wx, wz, 0.48)
    if (tierY > 0.1 || this.streams.length === 0) return tierY
    const c = this.sampleStreamMask(wx, wz)
    const n = this.sampleStreamMask(wx, wz - 0.55).water
    const s = this.sampleStreamMask(wx, wz + 0.55).water
    const w = this.sampleStreamMask(wx - 0.55, wz).water
    const e = this.sampleStreamMask(wx + 0.55, wz).water
    const blurred = c.water * 0.4 + (n + s + w + e) * 0.15
    if (blurred <= 0.08) return tierY
    const depth = c.bedDepthM > 0 ? c.bedDepthM : (this.streams[0]?.bedDepthM ?? 1.15)
    return -depth * smoothstep(0.08, 0.78, blurred)
  }

  public sampleSurface(wx: number, wz: number): Ws3dSurfaceKind {
    if (this.sampleStreamMask(wx, wz).water > 0.3) return 'pebble'
    let surface: Ws3dSurfaceKind = 'grass'
    let bestElev = -1
    for (const reg of this.regions) {
      if (wx >= reg.minX && wx <= reg.maxX && wz >= reg.minZ && wz <= reg.maxZ && reg.elevationM >= bestElev) {
        bestElev = reg.elevationM
        surface = reg.surface
      }
    }
    for (const patch of this.patches) {
      if (wx >= patch.minX && wx <= patch.maxX && wz >= patch.minZ && wz <= patch.maxZ) {
        surface = patch.surface
      }
    }
    return surface
  }

  public isInsideStair(wx: number, wz: number): boolean {
    return this.stairs.some((s) => sampleStairElevation(s, wx, wz) !== null)
  }

  public hasWater(): boolean {
    return this.streams.length > 0 && this.cachedWaterPoints.length > 0
  }

  public isDryAt(wx: number, wz: number): boolean {
    if (this.bridges.some((b) => sampleBridgeElevation(b, wx, wz) !== null)) return true
    return this.sampleStreamMask(wx, wz).water < 0.18
  }

  public findWaterPoints(maxCount = 24): readonly Ws3dWaterPoint[] {
    if (this.cachedWaterPoints.length <= maxCount) return this.cachedWaterPoints
    const step = Math.max(1, Math.floor(this.cachedWaterPoints.length / maxCount))
    const out: Ws3dWaterPoint[] = []
    for (let i = 0; i < this.cachedWaterPoints.length && out.length < maxCount; i += step) {
      out.push(this.cachedWaterPoints[i]!)
    }
    return out
  }

  public findClosestWaterPoint(wx: number, wz: number): Ws3dWaterPoint | null {
    let best: Ws3dWaterPoint | null = null
    let bestSq = Infinity
    for (const pt of this.cachedWaterPoints) {
      const d = (pt.wx - wx) ** 2 + (pt.wz - wz) ** 2
      if (d < bestSq) { bestSq = d; best = pt }
    }
    return best
  }

  public buildProceduralSplatTexture(width = 256, height = 192): THREE.DataTexture {
    const data = new Uint8Array(width * height * 4)
    for (let row = 0; row < height; row += 1) {
      const wz = ((height - 1 - row) / Math.max(1, height - 1)) * this.worldDepthM
      for (let col = 0; col < width; col += 1) {
        const wx = (col / Math.max(1, width - 1)) * this.worldWidthM
        const stream = this.sampleStreamMask(wx, wz)
        const surf = this.sampleSurface(wx, wz)
        const idx = (row * width + col) * 4
        data[idx] = surf === 'grass' ? 255 : 0
        data[idx + 1] = surf === 'dirt' ? 255 : 0
        data[idx + 2] = surf === 'flagstone' ? 255 : 0
        data[idx + 3] = Math.round(Math.max(0, Math.min(1, stream.water)) * 255)
      }
    }
    const tex = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
    tex.colorSpace = THREE.NoColorSpace
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearFilter
    tex.generateMipmaps = false
    tex.wrapS = THREE.ClampToEdgeWrapping
    tex.wrapT = THREE.ClampToEdgeWrapping
    tex.needsUpdate = true
    return tex
  }

  public computeCliffSegments(): Ws3dCliffSegment[] {
    const segments: Ws3dCliffSegment[] = []
    for (const reg of this.regions) {
      if (reg.elevationM <= 0.25) continue
      if (reg.maxZ < this.worldDepthM - 0.1) this.appendHorizontalCliffEdge(segments, reg, reg.maxZ, 0, 1)
      if (reg.minZ > 0.1) this.appendHorizontalCliffEdge(segments, reg, reg.minZ, 0, -1)
      if (reg.minX > 0.1) this.appendVerticalCliffEdge(segments, reg, reg.minX, -1, 0)
      if (reg.maxX < this.worldWidthM - 0.1) this.appendVerticalCliffEdge(segments, reg, reg.maxX, 1, 0)
    }
    return segments
  }

  private appendHorizontalCliffEdge(out: Ws3dCliffSegment[], reg: Ws3dElevationRegionDef, zEdge: number, nx: number, nz: number): void {
    const cutouts: Array<readonly [number, number]> = []
    for (const s of this.stairs) {
      if (Math.abs(s.wz - zEdge) <= s.lengthM * 0.65) cutouts.push([s.wx - s.widthM * 0.52, s.wx + s.widthM * 0.52])
    }
    for (const [x0, x1] of sliceInterval(reg.minX, reg.maxX, cutouts)) {
      const midX = (x0 + x1) * 0.5
      const outsideY = this.getTierElevation(midX, zEdge + nz * 0.45)
      if (reg.elevationM - outsideY > 0.25) {
        out.push({ x0, z0: zEdge, x1, z1: zEdge, bottomY: outsideY, topY: reg.elevationM, normalX: nx, normalZ: nz, surface: reg.surface })
      }
    }
  }

  private appendVerticalCliffEdge(out: Ws3dCliffSegment[], reg: Ws3dElevationRegionDef, xEdge: number, nx: number, nz: number): void {
    const cutouts: Array<readonly [number, number]> = []
    for (const s of this.stairs) {
      if (Math.abs(s.wx - xEdge) <= s.lengthM * 0.65) cutouts.push([s.wz - s.widthM * 0.52, s.wz + s.widthM * 0.52])
    }
    for (const [z0, z1] of sliceInterval(reg.minZ, reg.maxZ, cutouts)) {
      const midZ = (z0 + z1) * 0.5
      const outsideY = this.getTierElevation(xEdge + nx * 0.45, midZ)
      if (reg.elevationM - outsideY > 0.25) {
        out.push({ x0: xEdge, z0, x1: xEdge, z1, bottomY: outsideY, topY: reg.elevationM, normalX: nx, normalZ: nz, surface: reg.surface })
      }
    }
  }

  private collectWaterSamplePoints(): Ws3dWaterPoint[] {
    const pts: Ws3dWaterPoint[] = []
    for (const stream of this.streams) {
      for (let i = 0; i < stream.points.length - 1; i += 1) {
        const a = stream.points[i]!
        const b = stream.points[i + 1]!
        const segLen = Math.hypot(b[0] - a[0], b[1] - a[1])
        const steps = Math.max(2, Math.ceil(segLen / 3.2))
        for (let k = 0; k <= steps; k += 1) {
          const t = k / steps
          const wx = a[0] + (b[0] - a[0]) * t
          const wz = a[1] + (b[1] - a[1]) * t
          if (!this.bridges.some((br) => sampleBridgeElevation(br, wx, wz) !== null)) {
            pts.push({ wx, wz })
          }
        }
      }
    }
    return pts
  }
}
