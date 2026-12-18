// Subdivided WS pixel-art grass strip carpet (with 3D clump fallback), Bayer blue-noise tiles, and unified phenology.

import * as THREE from 'three'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import {
  BAYER_GLSL_HELPER, buildLivingVertexProjectChunk, CLOUD_NOISE_GLSL_HELPER,
  LIVING_WORLDPOS_VERTEX_CHUNK, SEASON_COLOR_GLSL_HELPER, SNOW_SHELTER_GLSL_HELPER, WORLD_NORMAL_VERTEX_CHUNK,
} from './ws3dLivingShaderChunks'
import type { Ws3dActiveSeason } from './ws3dLivingWorldTypes'
import type { Ws3dGroundCoverClass } from './ws3dProtoMeshBank'
import type { Ws3dWutongScene } from './ws3dProtoSchema'
import { bindSharedLivingFragmentUniforms, WS3D_MAX_SHELTER_BOXES, type Ws3dShaderUniforms } from './ws3dShaders'

const TILE_SIZE_M = 16
const STRIP_STEP_X_M = 0.58
const STRIP_STEP_Z_M = 0.48
const CLUMP_STEP_M = 0.24
const STRIP_WIDTH_M = 0.86
const STRIP_HEIGHT_M = 0.34
const MAX_CLUMPS = 40000
const BLADE_COUNT = 3
const MEADOW_PATCH_THRESHOLD = 0.515
const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const
// Exact uvRectGltf bounds [uMin, vTopGltf, uMax, vBottomGltf] inset inside opaque rows for dtd_ws_grass_strips.png.
const WS_GRASS_STRIP_UV_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0.0156, 0.2977, 0.4680, 0.4836],
  [0.5156, 0.3289, 0.9680, 0.4836],
  [0.0156, 0.8133, 0.4680, 0.9836],
  [0.5312, 0.8133, 0.9680, 0.9836],
]
const NOOP_RAYCAST = (): void => undefined

export type { Ws3dGroundCoverClass }
export interface Ws3dExclusionRect {
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number
  readonly cx?: number; readonly cz?: number; readonly hx?: number; readonly hz?: number
  readonly axisXx?: number; readonly axisXz?: number
}
export interface Ws3dSplatSample { readonly g: number; readonly a: number; readonly b?: number }
export type Ws3dSplatReader = (wx: number, wz: number) => Ws3dSplatSample
interface GrassPlacement {
  readonly wx: number; readonly wy: number; readonly wz: number
  readonly yaw: number; readonly sx: number; readonly sy: number; readonly sz: number
  readonly variant: number; readonly blueRank: number
}
export interface Ws3dGrassCarpetOptions {
  readonly root: THREE.Group; readonly scene: Ws3dWutongScene; readonly heightfield: Ws3dHeightfield
  readonly splatTex: THREE.Texture | null; readonly grassAlbedoTex: THREE.Texture | null
  readonly groundRepeatM: number; readonly sharedUniforms: Ws3dShaderUniforms; readonly disposables: { dispose: () => void }[]
  readonly splatSampler?: Ws3dSplatReader | null; readonly minGroundY?: number
  readonly grassStripTex?: THREE.Texture | null
}

const TMP_EXCL_QUAT = new THREE.Quaternion()
const TMP_EXCL_AXIS = new THREE.Vector3()
const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v)
const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Subdivided south-facing WS pixel-art grass strip (0.86m W x 0.34m H, 4 cols x 2 rows = 16 tris). */
export function createGrassStripGeometry(): THREE.BufferGeometry {
  const cols = 4; const rows = 2
  const positions: number[] = []; const normals: number[] = []; const uvs: number[] = []; const indices: number[] = []
  const nLen = Math.hypot(0.96, 0.28)
  const ny = 0.96 / nLen; const nz = 0.28 / nLen
  for (let r = 0; r <= rows; r += 1) {
    const v = r / rows
    const y = v * STRIP_HEIGHT_M
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols
      positions.push((u - 0.5) * STRIP_WIDTH_M, y, 0)
      normals.push(0, ny, nz)
      uvs.push(u, v)
    }
  }
  const stride = cols + 1
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const a = r * stride + c; const b = a + 1; const d = a + stride; const e = d + 1
      indices.push(a, b, d, b, e, d)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices); geo.computeBoundingSphere()
  return geo
}

/** Upright 9-tri 3D grass clump fallback geometry used when grassStripTex is absent in unit tests. */
export function createGrassClumpGeometry(): THREE.BufferGeometry {
  const positions: number[] = []; const normals: number[] = []; const colors: number[] = []; const indices: number[] = []
  for (let b = 0; b < BLADE_COUNT; b += 1) {
    const yaw = (b * Math.PI * 2) / BLADE_COUNT + (b % 2 === 0 ? 0.28 : -0.22)
    const offsetR = 0.068 + (b % 3) * 0.042
    const ox = Math.cos(yaw) * offsetR; const oz = Math.sin(yaw) * offsetR
    const bladeScale = 0.88 + (b % 3) * 0.12; const lean = 0.054 + (b % 2) * 0.026
    const rx = -Math.sin(yaw); const rz = Math.cos(yaw)
    const lx = Math.cos(yaw) * lean; const lz = Math.sin(yaw) * lean
    const hw0 = 0.050; const hw1 = 0.029; const baseVert = b * 5; const midY = 0.52 * bladeScale
    positions.push(
      ox - rx * hw0, 0, oz - rz * hw0, ox + rx * hw0, 0, oz + rz * hw0,
      ox + lx * 0.35 - rx * hw1, midY, oz + lz * 0.35 - rz * hw1, ox + lx * 0.35 + rx * hw1, midY, oz + lz * 0.35 + rz * hw1,
      ox + lx, bladeScale, oz + lz,
    )
    const tintR = 0.94 + (b % 3) * 0.05; const tintG = 0.96 + (b % 2) * 0.05; const tintB = 0.90 + (b % 3) * 0.04
    colors.push(1, 1, 1, 1, 1, 1, tintR, tintG, tintB, tintR, tintG, tintB, tintR, tintG, tintB)
    for (let v = 0; v < 5; v += 1) normals.push(0, 1, 0)
    indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert + 1, baseVert + 3, baseVert + 2, baseVert + 2, baseVert + 3, baseVert + 4)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices); geo.computeBoundingSphere()
  return geo
}

function readTexturePixels(tex: THREE.Texture | null): { data: ArrayLike<number>; width: number; height: number } | null {
  if (!tex) return null
  if (tex instanceof THREE.DataTexture) {
    const img = tex.image as { data?: ArrayLike<number>; width?: number; height?: number } | undefined
    return img?.data && img.width && img.height ? { data: img.data, width: img.width, height: img.height } : null
  }
  if (typeof document === 'undefined' || !tex.image) return null
  const img = tex.image as { width?: number; height?: number; naturalWidth?: number; naturalHeight?: number }
  const srcW = img.naturalWidth ?? img.width ?? 0; const srcH = img.naturalHeight ?? img.height ?? 0
  if (srcW <= 0 || srcH <= 0) return null
  const targetW = Math.min(512, srcW); const targetH = Math.min(512, srcH)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = targetW; canvas.height = targetH
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(tex.image as CanvasImageSource, 0, 0, targetW, targetH)
    return { data: ctx.getImageData(0, 0, targetW, targetH).data, width: targetW, height: targetH }
  } catch { return null }
}

export function createSplatCpuSampler(
  splatTex: THREE.Texture | null,
  bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
): Ws3dSplatReader {
  const worldW = Math.max(1, bounds.maxX - bounds.minX); const worldD = Math.max(1, bounds.maxZ - bounds.minZ)
  const raw = readTexturePixels(splatTex)
  if (!raw) return () => ({ g: 0, b: 0, a: 0 })
  const { data, width, height } = raw
  return (wx: number, wz: number): Ws3dSplatSample => {
    const u = clamp01((wx - bounds.minX) / worldW); const v = clamp01((wz - bounds.minZ) / worldD)
    // CRITICAL: splat.png row 0 = MIN_Z (-48), so CPU sampling MUST NOT Y-flip.
    const px = Math.min(width - 1, Math.max(0, Math.floor(u * width)))
    const py = Math.min(height - 1, Math.max(0, Math.floor(v * height)))
    const idx = (py * width + px) * 4
    return { g: (data[idx + 1] ?? 0) / 255, b: (data[idx + 2] ?? 0) / 255, a: (data[idx + 3] ?? 0) / 255 }
  }
}

function resolveActorExclusionHalfSize(slot: string, category: string): readonly [number, number] | null {
  const lower = slot.toLowerCase()
  if (lower.includes('jialianqiao') || lower.includes('lianqiao') || lower.includes('xianrenqiu') || lower.includes('qiaomu')) {
    return null
  }
  if (lower.includes('cottage')) return [4.0, 2.8]
  if (lower.includes('stair')) return [2.0, 2.1]
  if (lower.includes('plank') || category === 'bridge') return [3.0, 1.8]
  if (lower.includes('fishing_ledge')) return [1.15, 1.05]
  if (lower.includes('herb_plot')) return [1.35, 1.08]
  if (lower.includes('anvil')) return [1.1, 1.1]
  if (lower.includes('boat_dock')) return [3.65, 1.5]
  if (lower.includes('go_table') || lower.includes('ky_ban')) return [1.05, 0.65]
  if (lower.includes('cam_dai') || lower.includes('guqin')) return [0.95, 0.85]
  if (lower.includes('noi_cong_dais')) return [1.02, 1.02]
  if (lower.includes('doc_sach_desk')) return [1.38, 0.85]
  if (lower.includes('nhan_nhi_frame')) return [1.18, 0.78]
  if (lower.includes('lo_dan') || lower.includes('doc_thuat_cauldron')) return [1.15, 0.72]
  if (lower.includes('ore_vein')) return [1.55, 1.25]
  if (lower.includes('striking_post') || lower.includes('weapon_rack')) return [0.95, 0.6]
  if (lower.includes('kiem_dai')) return [7.5, 7.5]
  if (lower.includes('taiji')) return [4.2, 4.2]
  return category === 'building' ? [2.8, 2.4] : null
}

function collectExclusionRects(scene: Ws3dWutongScene): Ws3dExclusionRect[] {
  const rects: Ws3dExclusionRect[] = []
  for (const actor of scene.staticActors) {
    const half = resolveActorExclusionHalfSize(actor.meshSlot, scene.meshes[actor.meshSlot]?.category ?? 'prop')
    if (!half) continue
    const sx = Math.abs(actor.scale[0] || 1); const sz = Math.abs(actor.scale[2] || 1)
    const hx = half[0] * sx; const hz = half[1] * sz
    TMP_EXCL_QUAT.set(actor.quat[0], actor.quat[1], actor.quat[2], actor.quat[3])
    TMP_EXCL_AXIS.set(1, 0, 0).applyQuaternion(TMP_EXCL_QUAT)
    const hLen = Math.hypot(TMP_EXCL_AXIS.x, TMP_EXCL_AXIS.z)
    const axX = hLen > 1e-4 ? TMP_EXCL_AXIS.x / hLen : 1
    const axZ = hLen > 1e-4 ? TMP_EXCL_AXIS.z / hLen : 0
    const aabbHx = hx * Math.abs(axX) + hz * Math.abs(axZ)
    const aabbHz = hx * Math.abs(axZ) + hz * Math.abs(axX)
    rects.push({
      minX: actor.pos[0] - aabbHx, maxX: actor.pos[0] + aabbHx,
      minZ: actor.pos[2] - aabbHz, maxZ: actor.pos[2] + aabbHz,
      cx: actor.pos[0], cz: actor.pos[2], hx, hz, axisXx: axX, axisXz: axZ,
    })
  }
  return rects
}

function wsFract(x: number): number {
  return x - Math.floor(x)
}

function wsHash21Cpu(x: number, y: number): number {
  let px = wsFract(x * 123.34)
  let py = wsFract(y * 456.21)
  const d = px * (px + 45.32) + py * (py + 45.32)
  px += d; py += d
  return wsFract(px * py)
}

function wsValueNoiseCpu(x: number, y: number): number {
  const ix = Math.floor(x); const iy = Math.floor(y)
  const fx = x - ix; const fy = y - iy
  const ux = fx * fx * (3 - 2 * fx); const uy = fy * fy * (3 - 2 * fy)
  const a = wsHash21Cpu(ix, iy); const b = wsHash21Cpu(ix + 1, iy)
  const c = wsHash21Cpu(ix, iy + 1); const d = wsHash21Cpu(ix + 1, iy + 1)
  const lo = a + (b - a) * ux
  const hi = c + (d - c) * ux
  return lo + (hi - lo) * uy
}

/** Deterministic CPU mirror of GLSL wsMeadowPatchField for coherent 4-layer clearing & grass pockets. */
export function sampleMeadowPatchCpu(wx: number, wz: number): number {
  const macro = wsValueNoiseCpu(wx * 0.085 + 8.0, wz * 0.085 - 3.0)
  const meso = wsValueNoiseCpu(wx * 0.21 + 2.1, wz * 0.21 + 5.6)
  const micro = wsValueNoiseCpu(wx * 0.47 + 3.1, wz * 0.47 - 4.7)
  return macro * 0.22 + meso * 0.52 + micro * 0.26
}

function isNearExclusionRects(wx: number, wz: number, rects: readonly Ws3dExclusionRect[], padM = 1.6): boolean {
  for (const r of rects) {
    if (wx < r.minX - padM || wx > r.maxX + padM || wz < r.minZ - padM || wz > r.maxZ + padM) continue
    if (r.cx === undefined || r.cz === undefined || r.hx === undefined || r.hz === undefined || r.axisXx === undefined || r.axisXz === undefined) {
      return true
    }
    const dx = wx - r.cx; const dz = wz - r.cz
    const lx = Math.max(0, Math.abs(dx * r.axisXx + dz * r.axisXz) - r.hx)
    const lz = Math.max(0, Math.abs(-dx * r.axisXz + dz * r.axisXx) - r.hz)
    if (lx * lx + lz * lz <= padM * padM) return true
  }
  return false
}

export function isPointInExclusionRects(wx: number, wz: number, rects: readonly Ws3dExclusionRect[]): boolean {
  for (const r of rects) {
    if (wx < r.minX || wx > r.maxX || wz < r.minZ || wz > r.maxZ) continue
    if (r.cx === undefined || r.cz === undefined || r.hx === undefined || r.hz === undefined || r.axisXx === undefined || r.axisXz === undefined) {
      return true
    }
    const dx = wx - r.cx; const dz = wz - r.cz
    if (Math.abs(dx * r.axisXx + dz * r.axisXz) <= r.hx && Math.abs(-dx * r.axisXz + dz * r.axisXx) <= r.hz) return true
  }
  return false
}

export function isFlatWalkableMeadow(
  heightfield: Ws3dHeightfield, wx: number, wz: number,
  rects: readonly Ws3dExclusionRect[], maxSlope = 0.12, minGroundY = 0.18,
): number | null {
  if (!heightfield.isWalkable(wx, wz)) return null
  if (isPointInExclusionRects(wx, wz, rects)) return null
  const groundY = heightfield.sampleHeight(wx, wz)
  if (groundY <= minGroundY) return null
  const dx = Math.abs(heightfield.sampleHeight(wx + 0.35, wz) - heightfield.sampleHeight(wx - 0.35, wz))
  const dz = Math.abs(heightfield.sampleHeight(wx, wz + 0.35) - heightfield.sampleHeight(wx, wz - 0.35))
  return dx > maxSlope || dz > maxSlope ? null : groundY
}

function decimateUniformly<T>(items: T[], maxCount: number): T[] {
  if (items.length <= maxCount) return items
  const out: T[] = []
  for (let i = 0; i < maxCount; i += 1) out.push(items[Math.floor((i * items.length) / maxCount)]!)
  return out
}

function sampleCarpetCellPlacement(
  gx: number, gz: number, stepX: number, stepZ: number, rowIdx: number, colIdx: number,
  heightfield: Ws3dHeightfield, splatSampler: Ws3dSplatReader, rects: readonly Ws3dExclusionRect[],
  minGroundY: number, isStripMode: boolean, rng: () => number,
): GrassPlacement | null {
  const jitter = isStripMode ? 0.48 : 0.88
  const wx = gx + (rng() - 0.5) * stepX * jitter
  const wz = gz + (rng() - 0.5) * stepZ * jitter
  const { g, b, a } = splatSampler(wx, wz)
  if (g >= 0.45 || (b ?? 0) >= 0.45 || a >= 0.25) return null
  let patchScore = sampleMeadowPatchCpu(wx, wz)
  if (g >= 0.06 && g < 0.42) patchScore += 0.18
  if (a >= 0.04 && a < 0.24) patchScore += 0.20
  if (isNearExclusionRects(wx, wz, rects, 1.6)) patchScore += 0.14
  const patchMargin = patchScore - MEADOW_PATCH_THRESHOLD
  if (patchMargin < 0) return null
  const groundY = isFlatWalkableMeadow(heightfield, wx, wz, rects, 0.24, minGroundY)
  if (groundY === null) return null
  const roadFade = smoothstep(0.45, 0.08, g)
  if (roadFade < 0.05) return null
  const patchRimScale = 0.78 + 0.27 * smoothstep(0, 0.14, patchMargin)
  const wScale = (isStripMode ? 0.90 : 0.94) + rng() * 0.26
  const sy = (isStripMode ? (0.86 + rng() * 0.34) * Math.max(0.45, roadFade) : (0.25 + rng() * 0.16) * Math.max(0.32, roadFade)) * patchRimScale
  const blueRank = ((BAYER_4X4[(rowIdx & 3) * 4 + (colIdx & 3)] ?? 0) + rng() * 0.92) / 16
  return {
    wx, wy: groundY - 0.015, wz,
    yaw: isStripMode ? (rng() - 0.5) * 0.42 : rng() * Math.PI * 2,
    sx: wScale, sy, sz: isStripMode ? 1.0 : wScale,
    variant: (colIdx + rowIdx * 2 + Math.floor(rng() * 4)) & 3, blueRank,
  }
}

function groupCarpetPlacementsByTile(placements: readonly GrassPlacement[]): Map<string, GrassPlacement[]> {
  const tiles = new Map<string, GrassPlacement[]>()
  for (const p of placements) {
    const key = `${Math.floor(p.wx / TILE_SIZE_M)},${Math.floor(p.wz / TILE_SIZE_M)}`
    const list = tiles.get(key)
    if (list) list.push(p)
    else tiles.set(key, [p])
  }
  for (const list of tiles.values()) list.sort((a, b) => a.blueRank - b.blueRank)
  return tiles
}

function collectGrassCarpetPlacements(
  scene: Ws3dWutongScene, heightfield: Ws3dHeightfield, splatSampler: Ws3dSplatReader, minGroundY = 0.18, isStripMode = false,
): Map<string, GrassPlacement[]> {
  const pb = scene.anchors.playableBoundsM; const rects = collectExclusionRects(scene); const rng = createSeededRng(202610)
  const baseStepX = isStripMode ? STRIP_STEP_X_M : CLUMP_STEP_M; const baseStepZ = isStripMode ? STRIP_STEP_Z_M : CLUMP_STEP_M
  const estCells = (Math.max(1, pb.maxX - pb.minX - 0.6) / baseStepX) * (Math.max(1, pb.maxZ - pb.minZ - 0.6) / baseStepZ)
  const stepScale = estCells > MAX_CLUMPS * 1.45 ? Math.sqrt(estCells / (MAX_CLUMPS * 1.45)) : 1
  const stepX = baseStepX * stepScale; const stepZ = baseStepZ * stepScale
  const allPlacements: GrassPlacement[] = []
  for (let gz = pb.minZ + 0.3, rowIdx = 0; gz <= pb.maxZ - 0.3; gz += stepZ, rowIdx += 1) {
    const staggerX = isStripMode && (rowIdx & 1) !== 0 ? stepX * 0.5 : 0
    for (let gx = pb.minX + 0.3 + staggerX, colIdx = 0; gx <= pb.maxX - 0.3; gx += stepX, colIdx += 1) {
      const p = sampleCarpetCellPlacement(gx, gz, stepX, stepZ, rowIdx, colIdx, heightfield, splatSampler, rects, minGroundY, isStripMode, rng)
      if (p) allPlacements.push(p)
    }
  }
  return groupCarpetPlacementsByTile(decimateUniformly(allPlacements, MAX_CLUMPS))
}

function buildStripRectUniforms(flipY: boolean): THREE.Vector4[] {
  return WS_GRASS_STRIP_UV_RECTS.map(([uMin, vTop, uMax, vBottom]) =>
    new THREE.Vector4(uMin, flipY ? 1 - vBottom : vBottom, uMax, flipY ? 1 - vTop : vTop))
}

function createGrassCarpetMaterial(
  sharedUniforms: Ws3dShaderUniforms, grassAlbedoTex: THREE.Texture | null, groundRepeatM: number,
  grassStripTex: THREE.Texture | null,
): THREE.MeshLambertMaterial {
  const isStripMode = Boolean(grassStripTex)
  const mat = new THREE.MeshLambertMaterial({
    color: 0xffffff, map: grassStripTex ?? null, side: THREE.DoubleSide,
    vertexColors: !isStripMode, transparent: false, depthWrite: true, alphaTest: isStripMode ? 0.45 : 0,
  })
  const uStripWidthBoost = { value: 1.0 }
  mat.userData.ws3dIsLowGroundCover = true
  mat.userData.ws3dGroundCoverClass = 'meadow_grass'
  mat.userData.ws3dStripWidthBoost = uStripWidthBoost
  mat.customProgramCacheKey = () => (isStripMode ? 'ws3d_grass_carpet_v3_strips' : 'ws3d_grass_carpet_v2')
  mat.onBeforeCompile = (shader) => {
    bindSharedLivingFragmentUniforms(shader.uniforms, sharedUniforms)
    shader.uniforms.uWindStrength = sharedUniforms.uWindStrength; shader.uniforms.uWindDir = sharedUniforms.uWindDir
    shader.uniforms.uHeroPos = sharedUniforms.uHeroPos; shader.uniforms.uHeroPush = sharedUniforms.uHeroPush
    shader.uniforms.uCloudOffset = sharedUniforms.uCloudOffset; shader.uniforms.uCloudStrength = sharedUniforms.uCloudStrength
    shader.uniforms.uGrassTex = { value: grassAlbedoTex }; shader.uniforms.uHasGrassTex = { value: grassAlbedoTex ? 1.0 : 0.0 }
    shader.uniforms.uGroundRepeatM = { value: Math.max(0.5, groundRepeatM) }
    shader.uniforms.uSwayAmp = { value: 0.052 }; shader.uniforms.uSwayHeightM = { value: isStripMode ? STRIP_HEIGHT_M : 1.0 }
    shader.uniforms.uSwayMinY = { value: 0.0 }; shader.uniforms.uInvertWindHeight = { value: 0.0 }
    if (isStripMode && grassStripTex) {
      shader.uniforms.uStripRects = { value: buildStripRectUniforms(grassStripTex.flipY) }
      shader.uniforms.uStripWidthBoost = uStripWidthBoost
    }

    const vertHeader = [
      'varying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nvarying vec2 vGrassRootXZ;\nvarying float vBladeH01;',
      'uniform float uTime;\nuniform float uWindStrength;\nuniform vec2 uWindDir;\nuniform float uSwayAmp;',
      'uniform float uSwayHeightM;\nuniform float uSwayMinY;\nuniform float uInvertWindHeight;\nuniform vec3 uHeroPos;\nuniform vec4 uHeroPush;',
      'uniform sampler2D uWakeMap;\nuniform vec4 uWakeParams;\nuniform float uGrassWither;\nuniform vec4 uSeasonWeights;',
      isStripMode ? 'attribute float aStripVariant;\nuniform vec4 uStripRects[4];\nuniform float uStripWidthBoost;' : '',
    ].filter(Boolean).join('\n')
    const stripUvChunk = '#include <uv_vertex>\nint wsVarIdx = int( clamp( floor( aStripVariant + 0.5 ), 0.0, 3.0 ) );\nvec4 wsRect = uStripRects[0];\nif ( wsVarIdx == 1 ) wsRect = uStripRects[1]; else if ( wsVarIdx == 2 ) wsRect = uStripRects[2]; else if ( wsVarIdx == 3 ) wsRect = uStripRects[3];\n#ifdef USE_MAP\n  vMapUv = vec2( mix( wsRect.x, wsRect.z, vMapUv.x ), mix( wsRect.y, wsRect.w, vMapUv.y ) );\n#endif'
    const projectChunk = buildLivingVertexProjectChunk({ hasSway: true, isInteractiveGrass: true, emitWorldPosVarying: true })
    const rootCapture = 'vec4 wsRootLoc = vec4(0.0, 0.0, 0.0, 1.0);\n#ifdef USE_INSTANCING\n  wsRootLoc = instanceMatrix * wsRootLoc;\n#endif\nvGrassRootXZ = (modelMatrix * wsRootLoc).xz;\nvBladeH01 = clamp(position.y / max(0.15, uSwayHeightM), 0.0, 1.0);'
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${vertHeader}`)
      .replace('#include <defaultnormal_vertex>', WORLD_NORMAL_VERTEX_CHUNK)
      .replace('#include <project_vertex>', `${projectChunk}\n${rootCapture}`)
      .replace('#include <worldpos_vertex>', LIVING_WORLDPOS_VERTEX_CHUNK)
    if (isStripMode) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <uv_vertex>', stripUvChunk)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x *= uStripWidthBoost;')
    }

    const fragHeader = [
      'uniform float uTime;\nuniform float uWetness;\nuniform float uSeasonSnow;\nuniform float uSnowMelt;\nuniform float uMeltWetness;\nuniform vec3 uSeasonFoliageTint;',
      'uniform vec4 uSeasonWeights;\nuniform float uEnableFourSeasons;\nuniform float uSmoothGround;\nuniform vec4 uHearthPos;\nuniform vec4 uHearthPositions[4];',
      'uniform float uPuddleStrength;\nuniform vec2 uCloudOffset;\nuniform float uCloudStrength;\nuniform float uGroundRepeatM;\nuniform vec2 uWindDir;\nuniform vec3 uSunDir;',
      isStripMode ? '' : 'uniform sampler2D uGrassTex;\nuniform float uHasGrassTex;',
      `uniform vec4 uShelterBoxMin[${WS3D_MAX_SHELTER_BOXES}];\nuniform vec4 uShelterBoxMax[${WS3D_MAX_SHELTER_BOXES}];`,
      'varying vec3 vWsWorldPos;\nvarying vec3 vWorldNormal;\nvarying vec2 vGrassRootXZ;\nvarying float vBladeH01;',
      BAYER_GLSL_HELPER, CLOUD_NOISE_GLSL_HELPER, SNOW_SHELTER_GLSL_HELPER, SEASON_COLOR_GLSL_HELPER,
    ].filter(Boolean).join('\n')
    const albedoBlock = isStripMode
      ? `if (uEnableFourSeasons > 0.5) diffuseColor.rgb = wsApplySeasonalMeadow(diffuseColor.rgb, wsPxXZ, 0.0);
float wsCloudCov = wsCloudShadowField(vGrassRootXZ, wsPixG ? (floor(uCloudOffset * 8.0) / 8.0) : uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
float wsRootAO = mix(0.78, 1.0, smoothstep(0.0, 0.45, vBladeH01));
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.03, 0.96, 0.84), uEnableFourSeasons > 0.5 ? 0.08 : 0.16) * mix(1.0, 0.80, wsCloudCov) * wsRootAO;`
      : `vec3 cGround = uHasGrassTex > 0.5 ? texture2D(uGrassTex, vGrassRootXZ / max(0.5, uGroundRepeatM)).rgb : vec3(0.11, 0.16, 0.05);
if (uEnableFourSeasons > 0.5) cGround = wsApplySeasonalMeadow(cGround, wsPxXZ, 0.0);
float wsCloudCov = wsCloudShadowField(vGrassRootXZ, wsPixG ? (floor(uCloudOffset * 8.0) / 8.0) : uCloudOffset) * clamp(uCloudStrength, 0.0, 1.0);
cGround *= mix(vec3(1.0), vec3(1.03, 0.96, 0.84), uEnableFourSeasons > 0.5 ? 0.08 : 0.16) * mix(1.0, 0.80, wsCloudCov);
float wsRootAO = mix(0.54, 1.0, smoothstep(0.0, 0.35, vBladeH01));
float wsTipMask = smoothstep(0.35, 1.0, vBladeH01);
vec3 wsTipTint = mix(vec3(1.0), vec3(1.22, 1.20, 0.96), wsTipMask) * wsRootAO;
#ifdef USE_COLOR
  diffuseColor.rgb = cGround * wsTipTint * mix(vec3(1.0), vColor.rgb, wsTipMask * 0.65);
#else
  diffuseColor.rgb = cGround * wsTipTint;
#endif`
    const snowTipMix = isStripMode ? 'mix(0.76, 0.92, smoothstep(0.20, 1.0, vBladeH01))' : 'mix(0.62, 0.82, wsTipMask)'
    const stripRootLift = isStripMode
      ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.62, 0.70), wsSnowMask * (1.0 - smoothstep(0.22, 1.0, vBladeH01)) * 0.75);'
      : ''
    const fragMap = /* glsl */ `
#include <map_fragment>
bool wsPixG = uEnableFourSeasons > 0.5 && uSmoothGround < 0.5;
vec2 wsPxXZ = wsPixG ? (floor(vGrassRootXZ * 16.0) / 16.0) : vGrassRootXZ;
${albedoBlock}
float wsNormY = normalize(vWorldNormal).y; float wsSnowMask = 0.0;
diffuseColor.rgb *= mix(1.0, 0.78, clamp(uWetness, 0.0, 1.0));
if (uSeasonSnow > 0.005 || uSnowMelt > 0.005 || uMeltWetness > 0.005) {
  float wsShelter = wsComputeShelterMask(vWsWorldPos);
  vec2 wsSnowXZ = uSmoothGround > 0.5 ? vWsWorldPos.xz : (floor(vWsWorldPos.xz * 16.0) / 16.0);
  float wsMacroDrift = wsValueNoise(wsSnowXZ * 0.095 + vec2(3.7, -5.2));
  float wsMesoDrift = wsValueNoise(wsSnowXZ * 0.31 - vec2(6.1, 2.4));
  float wsMicroRim = wsValueNoise(wsSnowXZ * 1.15 + vec2(1.9, 8.3));
  float wsDriftNoise = wsMacroDrift * 0.44 + wsMesoDrift * 0.36 + wsMicroRim * 0.20;
  float wsHearthMelt = 0.0;
  vec4 wsH0 = abs(uHearthPositions[0].w) > 0.01 ? uHearthPositions[0] : uHearthPos;
  for (int hi = 0; hi < 4; hi++) {
    vec4 wsHh = (hi == 0) ? wsH0 : (hi == 1 ? uHearthPositions[1] : (hi == 2 ? uHearthPositions[2] : uHearthPositions[3]));
    if (wsHh.w > 0.01) {
      float wsHNoise = (wsValueNoise(wsSnowXZ * 0.75 + vec2(float(hi) * 3.1, -1.7)) - 0.5) * 1.25;
      float wsHDist = length(wsSnowXZ - wsHh.xz) + wsHNoise;
      float wsHRad = max(0.5, wsHh.w);
      wsHearthMelt = max(wsHearthMelt, 1.0 - smoothstep(wsHRad * 0.46, wsHRad * 1.04, wsHDist));
    }
  }
  float wsMeltShift = clamp(uSnowMelt, 0.0, 1.0) * 0.14;
  float wsThreshold = clamp(0.10 + wsDriftNoise * 0.44 - 0.08 + wsMeltShift, 0.02, 0.86);
  float wsSnowCov = clamp(uSeasonSnow, 0.0, 1.0) * (1.0 - wsHearthMelt) * (1.0 - wsShelter) * smoothstep(0.22, 0.56, wsNormY);
  float wsRawMargin = (wsSnowCov * 1.08) - wsThreshold;
  float wsSnowDepth = (uSeasonSnow > 0.005) ? clamp(wsRawMargin / 0.30, 0.0, 1.0) * smoothstep(0.015, 0.14, wsSnowCov) : 0.0;
  wsSnowMask = wsSnowDepth <= 0.30 ? (smoothstep(0.0, 0.30, wsSnowDepth) * 0.52) : (wsSnowDepth <= 0.72 ? mix(0.52, 0.90, smoothstep(0.28, 0.72, wsSnowDepth)) : mix(0.90, 0.96, smoothstep(0.70, 1.0, wsSnowDepth)));
  float wsThawCollar = clamp(uSnowMelt, 0.0, 1.0) * smoothstep(-0.15, -0.02, wsRawMargin) * (1.0 - smoothstep(0.01, 0.09, wsRawMargin)) * (1.0 - wsShelter) * (1.0 - wsHearthMelt);
  diffuseColor.rgb *= mix(1.0, 0.74, wsThawCollar * 0.85);
  diffuseColor.rgb *= mix(1.0, 0.86, clamp(uMeltWetness, 0.0, 1.0) * (1.0 - wsSnowMask) * (1.0 - wsShelter) * 0.55);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(1.06, 0.97, 0.88), wsHearthMelt * clamp(uSeasonSnow, 0.0, 1.0) * 0.65);
  ${stripRootLift}
  vec2 wsWindN = length(uWindDir) > 1e-4 ? normalize(uWindDir) : vec2(0.8, 0.35);
  float wsDriftPhase = dot(wsSnowXZ, wsWindN) * 0.42 + wsValueNoise(wsSnowXZ * 0.18 + vec2(4.2, -1.9)) * 2.2;
  float wsDriftCrest = smoothstep(0.25, 0.85, sin(wsDriftPhase * 3.14159) * 0.5 + 0.5) * smoothstep(0.32, 0.95, wsSnowDepth);
  vec3 wsSnowCol = mix(vec3(0.73, 0.82, 0.93), vec3(0.94, 0.97, 1.00), clamp(wsDriftCrest * 0.78 + wsDriftNoise * 0.22, 0.0, 1.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, wsSnowCol, wsSnowMask * ${snowTipMix});
}`
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${fragHeader}`)
      .replace('#include <map_fragment>', fragMap)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nif (!gl_FrontFacing && vWorldNormal.y > 0.35) { normal = -normal; nonPerturbedNormal = normal; }\n#endif')
  }
  mat.needsUpdate = true
  return mat
}

export function buildWs3dGrassCarpet(options: Ws3dGrassCarpetOptions): THREE.Group | null {
  const { root, scene, heightfield, splatTex, grassAlbedoTex, groundRepeatM, sharedUniforms, disposables, splatSampler, minGroundY = 0.18, grassStripTex = null } = options
  if (!splatTex) return null
  const isStripMode = Boolean(grassStripTex)
  const resolvedSampler = splatSampler ?? createSplatCpuSampler(splatTex, scene.boundsM)
  const tileMap = collectGrassCarpetPlacements(scene, heightfield, resolvedSampler, minGroundY, isStripMode)
  if (tileMap.size === 0) return null
  const baseGeo = isStripMode ? createGrassStripGeometry() : createGrassClumpGeometry()
  const mat = createGrassCarpetMaterial(sharedUniforms, grassAlbedoTex, groundRepeatM, grassStripTex)
  disposables.push(baseGeo, mat)
  const carpetGroup = new THREE.Group(); carpetGroup.name = 'WS3D_MeadowGrassCarpet'
  carpetGroup.userData.ws3dGroundCoverClass = 'meadow_grass'; carpetGroup.userData.ws3dHideInReflection = true
  const instanceMat = new THREE.Matrix4()

  for (const [key, list] of tileMap.entries()) {
    if (list.length === 0) continue
    const tileGeo = isStripMode ? baseGeo.clone() : baseGeo
    if (isStripMode) {
      const variants = new Float32Array(list.length)
      for (let i = 0; i < list.length; i += 1) variants[i] = list[i]!.variant
      tileGeo.setAttribute('aStripVariant', new THREE.InstancedBufferAttribute(variants, 1))
      disposables.push(tileGeo)
    }
    const mesh = new THREE.InstancedMesh(tileGeo, mat, list.length)
    mesh.name = `WS3D_GrassCarpetTile_${key}`; mesh.castShadow = false; mesh.receiveShadow = true
    mesh.userData.ws3dGroundCoverClass = 'meadow_grass'; mesh.userData.ws3dHideInReflection = true
    mesh.frustumCulled = true; mesh.raycast = NOOP_RAYCAST
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i]!
      const c = Math.cos(p.yaw); const s = Math.sin(p.yaw)
      instanceMat.set(c * p.sx, 0, s * p.sz, p.wx, 0, p.sy, 0, p.wy, -s * p.sx, 0, c * p.sz, p.wz, 0, 0, 0, 1)
      mesh.setMatrixAt(i, instanceMat)
    }
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere()
    mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false
    carpetGroup.add(mesh); disposables.push(mesh)
  }
  carpetGroup.updateMatrixWorld(true); carpetGroup.matrixAutoUpdate = false; carpetGroup.matrixWorldAutoUpdate = false
  root.add(carpetGroup)
  return carpetGroup
}

export interface ScalableGrassEntry { readonly mesh: THREE.InstancedMesh; readonly maxCount: number; readonly groundCoverClass: Ws3dGroundCoverClass | null }
const GROUND_COVER_CLASS_SET = new Set<Ws3dGroundCoverClass>([
  'meadow_grass', 'spring_flower', 'spring_summer_flower', 'spring_petal', 'shore_reed', 'fern', 'hanging_vine',
])
const SEASON_COVER_VISIBLE: Readonly<Record<Ws3dActiveSeason, Readonly<Record<Ws3dGroundCoverClass, boolean>>>> = {
  spring: { meadow_grass: true, spring_flower: true, spring_summer_flower: true, spring_petal: true, shore_reed: true, fern: true, hanging_vine: true },
  summer: { meadow_grass: true, spring_flower: false, spring_summer_flower: true, spring_petal: false, shore_reed: true, fern: true, hanging_vine: true },
  autumn: { meadow_grass: true, spring_flower: false, spring_summer_flower: false, spring_petal: false, shore_reed: true, fern: true, hanging_vine: true },
  winter: { meadow_grass: true, spring_flower: false, spring_summer_flower: false, spring_petal: false, shore_reed: false, fern: false, hanging_vine: true },
}
function isLowGroundCoverMaterial(material: THREE.Material | THREE.Material[]): boolean {
  const mat = Array.isArray(material) ? material[0] : material
  return Boolean(mat?.userData?.ws3dIsLowGroundCover === true)
}
function resolveGroundCoverClass(obj: THREE.Object3D, material: THREE.Material | THREE.Material[]): Ws3dGroundCoverClass | null {
  const mat = Array.isArray(material) ? material[0] : material
  const raw = (obj.userData?.ws3dGroundCoverClass ?? mat?.userData?.ws3dGroundCoverClass) as Ws3dGroundCoverClass | undefined
  if (raw && GROUND_COVER_CLASS_SET.has(raw)) return raw
  if (obj.name.startsWith('WS3D_GrassCarpetTile_')) return 'meadow_grass'
  if (!isLowGroundCoverMaterial(material)) return null
  const hint = `${String(obj.userData?.ws3dMeshSlot ?? '')} ${obj.name}`.toLowerCase()
  if (hint.includes('hanging') || hint.includes('vine')) return 'hanging_vine'
  if (hint.includes('petal')) return 'spring_petal'
  if (hint.includes('wildflower_tuft') || hint.includes('wildflower_reed_a')) return 'spring_summer_flower'
  if (hint.includes('flower')) return 'spring_flower'
  if (hint.includes('fern')) return 'fern'
  if (hint.includes('reed')) return 'shore_reed'
  return 'meadow_grass'
}
export function collectScalableGrassInstancedMeshes(zoneRoot: THREE.Object3D): ScalableGrassEntry[] {
  const entries: ScalableGrassEntry[] = []
  zoneRoot.traverse((obj) => {
    if (!(obj instanceof THREE.InstancedMesh) || obj.count <= 0) return
    const cls = resolveGroundCoverClass(obj, obj.material)
    if (cls || isLowGroundCoverMaterial(obj.material)) entries.push({ mesh: obj, maxCount: obj.count, groundCoverClass: cls })
  })
  return entries
}
export function applySeasonalGroundCoverVisibility(
  entries: readonly ScalableGrassEntry[], grassCarpetGroup: THREE.Group | null,
  activeSeason: Ws3dActiveSeason, enableFourSeasons: boolean, grassPresence01 = 1, seasonSnow01 = 0,
): void {
  const vis = SEASON_COVER_VISIBLE[!enableFourSeasons && activeSeason === 'summer' ? 'spring' : activeSeason]
  const snowCleared = !enableFourSeasons || seasonSnow01 < 0.35
  const meadowVis = vis.meadow_grass && (!enableFourSeasons || grassPresence01 > 0.005)
  if (grassCarpetGroup) grassCarpetGroup.visible = meadowVis
  for (const entry of entries) {
    if (!entry.groundCoverClass) continue
    let want = entry.groundCoverClass === 'meadow_grass' ? meadowVis : vis[entry.groundCoverClass]
    if (want && entry.groundCoverClass !== 'meadow_grass' && entry.groundCoverClass !== 'hanging_vine') {
      want = snowCleared
    }
    entry.mesh.visible = want && entry.mesh.count > 0
  }
}
export function applyGrassDensityScale(
  entries: readonly ScalableGrassEntry[], qualityDensityScale: number, grassPresence01 = 1,
): void {
  const qScale = Number.isFinite(qualityDensityScale) ? Math.max(0, Math.min(1.0, qualityDensityScale)) : 1.0
  const pScale = Number.isFinite(grassPresence01) ? Math.max(0, Math.min(1.0, grassPresence01)) : 1.0
  const widthBoost = qScale < 1.0 ? Math.min(1.26, 1 + (1 / Math.sqrt(Math.max(0.35, qScale)) - 1) * 0.4) : 1.0
  for (const entry of entries) {
    const mat = Array.isArray(entry.mesh.material) ? entry.mesh.material[0] : entry.mesh.material
    const boostUniform = mat?.userData?.ws3dStripWidthBoost as { value: number } | undefined
    if (boostUniform) boostUniform.value = widthBoost
    if (entry.groundCoverClass === 'hanging_vine') continue
    const scale = entry.groundCoverClass === 'meadow_grass' ? qScale * pScale : qScale
    const count = Math.min(entry.maxCount, Math.round(entry.maxCount * scale))
    entry.mesh.count = Math.max(0, count)
    if (count <= 0) entry.mesh.visible = false
  }
}
