// OBB-gated walkable mesh raycaster for stairs/bridges, solid-only GroundFX exclusions, and deciduous tree anchors.

import * as THREE from 'three'
import type { Ws3dExclusionRect } from './ws3dGrassCarpet'
import type { Ws3dWutongScene } from './ws3dProtoSchema'

export type Ws3dWalkableSurfaceKind = 'terrain' | 'stair' | 'bridge' | 'dock'
export type Ws3dTreeLeafPalette = 'crimson' | 'gold' | 'ochre'

export interface Ws3dWalkableSurfaceHit {
  readonly y: number
  readonly nx: number
  readonly ny: number
  readonly nz: number
  readonly kind: Ws3dWalkableSurfaceKind
}

export interface Ws3dDeciduousTreeAnchor {
  readonly wx: number
  readonly wz: number
  readonly radiusM: number
  readonly palette: Ws3dTreeLeafPalette
}

interface SurfaceFootprint {
  readonly kind: 'stair' | 'bridge' | 'dock'
  readonly meshSlot: string
  readonly minX: number
  readonly maxX: number
  readonly minZ: number
  readonly maxZ: number
  readonly cx: number
  readonly cy: number
  readonly cz: number
  readonly hx: number
  readonly hz: number
  readonly scaleY: number
  readonly scaleZ: number
  readonly axX: number
  readonly axZ: number
  readonly cheekTrimLocalX: number
  readonly cheekTrimLocalZ: number
  readonly useTreadNosePlane: boolean
  readonly useTallDockDeckRange: boolean
  bakedGrid: BakedSurfaceGrid | null
}

const BAKED_GRID_SPACING_M = 0.18
const BAKED_GRID_MAX_RES = 96
const RAY_DOWN_DIR = new THREE.Vector3(0, -1, 0)
const EXCL_QUAT = new THREE.Quaternion()
const EXCL_AXIS = new THREE.Vector3()
const BRIDGE_DOCK_GAP_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [0.06, 0],
  [-0.06, 0],
  [0, 0.06],
  [0, -0.06],
  [0.12, 0],
  [-0.12, 0],
  [0.18, 0],
  [-0.18, 0],
]

interface BakedSurfaceGrid {
  readonly cols: number
  readonly rows: number
  readonly stepX: number
  readonly stepZ: number
  readonly yA: Float32Array
  readonly nA: Float32Array
  readonly yB: Float32Array
  readonly nB: Float32Array
}

interface MeshWorldBounds {
  readonly mesh: THREE.Object3D
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly minZ: number
  readonly maxZ: number
}

interface BakeScratch {
  readonly raycaster: THREE.Raycaster
  readonly rayOrigin: THREE.Vector3
  readonly hits: THREE.Intersection[]
  readonly instMat: THREE.Matrix4
  readonly worldMat: THREE.Matrix4
  readonly normMat: THREE.Matrix3
  readonly normal: THREE.Vector3
}

function classifyWalkableStructureKind(meshSlot: string, category: string): 'stair' | 'bridge' | 'dock' | null {
  const cat = category.toLowerCase()
  const lower = meshSlot.toLowerCase()
  if (
    lower.includes('weilan') ||
    lower.includes('balustrade') ||
    lower.includes('railing') ||
    lower.includes('jialianqiao') ||
    lower.includes('lianqiao') ||
    lower.includes('xianrenqiu') ||
    lower.includes('qiaomu') ||
    lower.includes('wall_corner_pier') ||
    lower.includes('corner_pier')
  ) {
    return null
  }
  if (lower.includes('boat_dock') || lower.includes('fishing_ledge') || lower.includes('dock') || lower.includes('pier')) return 'dock'
  if (cat === 'stair' || lower.includes('stair') || lower.includes('taijie')) return 'stair'
  if (cat === 'bridge' || lower.includes('plank') || lower.includes('bridge') || lower.includes('qiao')) return 'bridge'
  return null
}

function buildRotatedObb(
  pos: readonly [number, number, number],
  quat: readonly [number, number, number, number],
  scale: readonly [number, number, number],
  baseHalfX: number,
  baseHalfZ: number,
): Ws3dExclusionRect & { readonly axX: number; readonly axZ: number; readonly hx: number; readonly hz: number; readonly cx: number; readonly cz: number } {
  const sx = Math.abs(scale[0] || 1)
  const sz = Math.abs(scale[2] || 1)
  const hx = baseHalfX * sx
  const hz = baseHalfZ * sz
  EXCL_QUAT.set(quat[0], quat[1], quat[2], quat[3])
  EXCL_AXIS.set(1, 0, 0).applyQuaternion(EXCL_QUAT)
  const len = Math.hypot(EXCL_AXIS.x, EXCL_AXIS.z)
  const axX = len > 1e-4 ? EXCL_AXIS.x / len : 1
  const axZ = len > 1e-4 ? EXCL_AXIS.z / len : 0
  const aabbHx = hx * Math.abs(axX) + hz * Math.abs(axZ)
  const aabbHz = hx * Math.abs(axZ) + hz * Math.abs(axX)
  return {
    minX: pos[0] - aabbHx,
    maxX: pos[0] + aabbHx,
    minZ: pos[2] - aabbHz,
    maxZ: pos[2] + aabbHz,
    cx: pos[0],
    cz: pos[2],
    hx,
    hz,
    axisXx: axX,
    axisXz: axZ,
    axX,
    axZ,
  }
}

function resolveSolidObstacleHalfSize(slot: string, category: string): readonly [number, number] | null {
  const lower = slot.toLowerCase()
  if (lower.includes('boat_dock')) return [3.65, 1.5]
  if (classifyWalkableStructureKind(slot, category) !== null) return null
  if (lower.includes('cottage')) return [4.0, 2.8]
  if (lower.includes('herb_plot')) return [1.35, 1.08]
  if (lower.includes('anvil')) return [1.1, 1.1]
  if (lower.includes('go_table') || lower.includes('ky_ban')) return [1.05, 0.65]
  if (lower.includes('cam_dai') || lower.includes('guqin')) return [0.95, 0.85]
  if (lower.includes('noi_cong_dais')) return [1.02, 1.02]
  if (lower.includes('doc_sach_desk')) return [1.38, 0.85]
  if (lower.includes('nhan_nhi_frame')) return [1.18, 0.78]
  if (lower.includes('lo_dan') || lower.includes('doc_thuat_cauldron')) return [1.15, 0.72]
  if (lower.includes('ore_vein')) return [1.55, 1.25]
  if (lower.includes('striking_post') || lower.includes('weapon_rack')) return [0.95, 0.6]
  return category === 'building' ? [2.8, 2.4] : null
}

/** Obstacle footprints for ground FX (excludes cottages/plots/docks, allows walkable stairs & bridges). */
export function collectGroundFxExclusionRects(scene: Ws3dWutongScene): Ws3dExclusionRect[] {
  const rects: Ws3dExclusionRect[] = []
  for (const actor of scene.staticActors) {
    const half = resolveSolidObstacleHalfSize(actor.meshSlot, scene.meshes[actor.meshSlot]?.category ?? 'prop')
    if (!half) continue
    rects.push(buildRotatedObb(actor.pos, actor.quat, actor.scale, half[0], half[1]))
  }
  return rects
}

function resolveTreeLeafPalette(slotLower: string, idLower: string): Ws3dTreeLeafPalette | null {
  if (slotLower.includes('pine') || slotLower.includes('bamboo') || slotLower.includes('cypress') || slotLower.includes('dead') || slotLower.includes('songbai') || slotLower.includes('luohansong') || slotLower.includes('famushan')) {
    return null
  }
  if (slotLower.includes('maple') || idLower.includes('maple') || slotLower.includes('fengshu')) return 'crimson'
  if (slotLower.includes('ginkgo') || slotLower.includes('mulberry') || idLower.includes('ginkgo') || slotLower.includes('yingxing') || slotLower.includes('yinxing') || slotLower.includes('tree107') || slotLower.includes('huaihua')) {
    return 'gold'
  }
  if (slotLower.includes('peach') || slotLower.includes('willow') || slotLower.includes('birch') || slotLower.includes('dashu') || slotLower.includes('yjdashu') || slotLower.includes('xuanyashu') || slotLower.includes('dayerong')) {
    return 'ochre'
  }
  return null
}

/** Collects deciduous tree world XZ positions so autumn leaves drift thicker with species-matched hues. */
export function collectDeciduousTreeAnchors(scene: Ws3dWutongScene): Ws3dDeciduousTreeAnchor[] {
  const out: Ws3dDeciduousTreeAnchor[] = []
  const pushAnchor = (meshSlot: string, idLower: string, wx: number, wz: number, sx: number): void => {
    const cat = scene.meshes[meshSlot]?.category ?? ''
    if (cat !== 'foliage' && cat !== 'tree') return
    const palette = resolveTreeLeafPalette(meshSlot.toLowerCase(), idLower)
    if (!palette) return
    out.push({ wx, wz, radiusM: 3.6 * Math.max(0.75, Math.min(1.6, Math.abs(sx || 1))), palette })
  }
  for (const actor of scene.staticActors) {
    pushAnchor(actor.meshSlot, actor.id.toLowerCase(), actor.pos[0], actor.pos[2], actor.scale[0])
  }
  for (const batch of scene.instancedBatches) {
    const slotLower = batch.meshSlot.toLowerCase()
    for (const tf of batch.transforms) {
      pushAnchor(batch.meshSlot, slotLower, tf[0] ?? 0, tf[2] ?? 0, tf[7] ?? 1)
    }
  }
  return out
}

function resolveStructureBaseHalfExtents(kind: SurfaceFootprint['kind'], meshSlot: string): readonly [number, number] {
  if (kind === 'stair') return [1.62, 2.05]
  if (kind !== 'dock') return [2.85, 1.68]
  return meshSlot.toLowerCase().includes('fishing_ledge') ? [1.05, 0.95] : [3.48, 1.20]
}

function resolveStructureCheekTrimZ(kind: SurfaceFootprint['kind'], meshSlot: string, scaleZ: number, obbHz: number): number {
  if (kind === 'bridge') return Math.max(0, obbHz - 0.24)
  if (kind !== 'dock') return 0
  return Math.max(0, (meshSlot.toLowerCase().includes('fishing_ledge') ? 0.80 : 0.90) * scaleZ)
}

function collectSurfaceFootprints(
  scene: Ws3dWutongScene,
  steppedStairSlots: ReadonlySet<string>,
  tallDockSlots: ReadonlySet<string>,
): SurfaceFootprint[] {
  const out: SurfaceFootprint[] = []
  for (const actor of scene.staticActors) {
    const kind = classifyWalkableStructureKind(actor.meshSlot, scene.meshes[actor.meshSlot]?.category ?? 'prop')
    if (!kind) continue
    const [baseHalfX, baseHalfZ] = resolveStructureBaseHalfExtents(kind, actor.meshSlot)
    const obb = buildRotatedObb(actor.pos, actor.quat, actor.scale, baseHalfX, baseHalfZ)
    const scaleY = Math.abs(actor.scale[1] || 1)
    const scaleZ = Math.abs(actor.scale[2] || 1)
    const cheekTrimLocalZ = resolveStructureCheekTrimZ(kind, actor.meshSlot, scaleZ, obb.hz)
    out.push({
      kind,
      meshSlot: actor.meshSlot,
      minX: obb.minX - 0.15,
      maxX: obb.maxX + 0.15,
      minZ: obb.minZ - 0.15,
      maxZ: obb.maxZ + 0.15,
      cx: obb.cx,
      cy: actor.pos[1],
      cz: obb.cz,
      hx: obb.hx + 0.15,
      hz: obb.hz + 0.15,
      scaleY,
      scaleZ,
      axX: obb.axX,
      axZ: obb.axZ,
      cheekTrimLocalX: kind === 'stair' ? Math.max(0, obb.hx - 0.38) : 0,
      cheekTrimLocalZ,
      useTreadNosePlane: kind === 'stair' && steppedStairSlots.has(actor.meshSlot),
      useTallDockDeckRange: kind === 'dock' && tallDockSlots.has(actor.meshSlot),
      bakedGrid: null,
    })
  }
  return out
}

function extractHitWorldNormal(hit: THREE.Intersection, scratch: BakeScratch): THREE.Vector3 | null {
  if (!hit.face) return null
  const obj = hit.object
  obj.updateMatrixWorld(false)
  if (obj instanceof THREE.InstancedMesh && hit.instanceId !== undefined) {
    obj.getMatrixAt(hit.instanceId, scratch.instMat)
    scratch.worldMat.multiplyMatrices(obj.matrixWorld, scratch.instMat)
    scratch.normMat.getNormalMatrix(scratch.worldMat)
  } else {
    scratch.normMat.getNormalMatrix(obj.matrixWorld)
  }
  return scratch.normal.copy(hit.face.normal).applyMatrix3(scratch.normMat).normalize()
}

interface BakedLayerHit {
  readonly y: number
  readonly nx: number
  readonly ny: number
  readonly nz: number
}

function findHighestUpwardHit(
  hits: readonly THREE.Intersection[],
  minY: number,
  maxY: number,
  scratch: BakeScratch,
): BakedLayerHit | null {
  let bestY = Number.NEGATIVE_INFINITY
  let bestNx = 0; let bestNy = 1; let bestNz = 0
  for (const hit of hits) {
    const hy = hit.point.y
    if (hy > maxY || hy < minY) continue
    const n = extractHitWorldNormal(hit, scratch)
    if (!n || n.y < 0.85) continue
    if (hy > bestY) { bestY = hy; bestNx = n.x; bestNy = n.y; bestNz = n.z }
  }
  return Number.isFinite(bestY) ? { y: bestY, nx: bestNx, ny: bestNy, nz: bestNz } : null
}

function castBakeRayDual(
  wx: number,
  wz: number,
  minY: number,
  maxY: number,
  tallDockOnly: boolean,
  fpMeshes: THREE.Object3D[],
  scratch: BakeScratch,
): { yA: number; nxA: number; nyA: number; nzA: number; yB: number; nxB: number; nyB: number; nzB: number } | null {
  scratch.rayOrigin.set(wx, maxY + 1.0, wz)
  scratch.raycaster.set(scratch.rayOrigin, RAY_DOWN_DIR)
  scratch.raycaster.near = 0.05
  scratch.raycaster.far = Math.max(1.8, maxY - minY + 1.2)
  scratch.hits.length = 0
  scratch.raycaster.intersectObjects(fpMeshes, false, scratch.hits)

  const hitA = findHighestUpwardHit(scratch.hits, minY, maxY, scratch)
  if (!hitA) return null
  const hitB = tallDockOnly ? null : findHighestUpwardHit(scratch.hits, minY, Math.min(maxY, hitA.y - 0.55), scratch)
  return {
    yA: hitA.y, nxA: hitA.nx, nyA: hitA.ny, nzA: hitA.nz,
    yB: hitB ? hitB.y : Number.NaN,
    nxB: hitB?.nx ?? 0,
    nyB: hitB?.ny ?? 1,
    nzB: hitB?.nz ?? 0,
  }
}

function sampleBakeCellWithOffsets(
  fp: SurfaceFootprint,
  wx: number,
  wz: number,
  minY: number,
  maxY: number,
  fpMeshes: THREE.Object3D[],
  scratch: BakeScratch,
) {
  const direct = castBakeRayDual(wx, wz, minY, maxY, fp.useTallDockDeckRange, fpMeshes, scratch)
  if (direct || (fp.kind !== 'bridge' && fp.kind !== 'dock')) return direct
  let best: ReturnType<typeof castBakeRayDual> = null
  for (let i = 1; i < BRIDGE_DOCK_GAP_OFFSETS.length; i += 1) {
    const [ox, oz] = BRIDGE_DOCK_GAP_OFFSETS[i]!
    const px = wx + ox * fp.axX - oz * fp.axZ
    const pz = wz + ox * fp.axZ + oz * fp.axX
    const hit = castBakeRayDual(px, pz, minY, maxY, fp.useTallDockDeckRange, fpMeshes, scratch)
    if (hit && (!best || hit.yA > best.yA)) best = hit
  }
  return best
}

function resolveFootprintMeshScope(
  fp: SurfaceFootprint,
  meshBounds: readonly MeshWorldBounds[],
): { readonly meshes: THREE.Object3D[]; readonly minY: number; readonly maxY: number } | null {
  const overlap: THREE.Object3D[] = []
  let minY = Number.POSITIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const mb of meshBounds) {
    if (mb.maxX + 0.25 < fp.minX || mb.minX - 0.25 > fp.maxX || mb.maxZ + 0.25 < fp.minZ || mb.minZ - 0.25 > fp.maxZ) {
      continue
    }
    overlap.push(mb.mesh)
    if (mb.minY < minY) minY = mb.minY
    if (mb.maxY > maxY) maxY = mb.maxY
  }
  if (overlap.length === 0) return null
  if (fp.kind === 'dock' && fp.useTallDockDeckRange) {
    return { meshes: overlap, minY: fp.cy + 0.85 * fp.scaleY, maxY: fp.cy + 1.15 * fp.scaleY }
  }
  return { meshes: overlap, minY: minY - 0.25, maxY: maxY + 0.25 }
}

function bakeSingleFootprintGrid(
  fp: SurfaceFootprint,
  meshBounds: readonly MeshWorldBounds[],
  scratch: BakeScratch,
): BakedSurfaceGrid | null {
  if (fp.useTreadNosePlane) return null
  const scope = resolveFootprintMeshScope(fp, meshBounds)
  if (!scope) return null
  const spanX = Math.max(0.2, fp.hx * 2)
  const spanZ = Math.max(0.2, fp.hz * 2)
  const cols = Math.max(2, Math.min(BAKED_GRID_MAX_RES, Math.ceil(spanX / BAKED_GRID_SPACING_M) + 1))
  const rows = Math.max(2, Math.min(BAKED_GRID_MAX_RES, Math.ceil(spanZ / BAKED_GRID_SPACING_M) + 1))
  const stepX = spanX / (cols - 1)
  const stepZ = spanZ / (rows - 1)
  const total = cols * rows
  const yA = new Float32Array(total).fill(Number.NaN)
  const nA = new Float32Array(total * 3)
  const yB = new Float32Array(total).fill(Number.NaN)
  const nB = new Float32Array(total * 3)

  for (let r = 0; r < rows; r += 1) {
    const locZ = -fp.hz + r * stepZ
    for (let c = 0; c < cols; c += 1) {
      const locX = -fp.hx + c * stepX
      const wx = fp.cx + locX * fp.axX - locZ * fp.axZ
      const wz = fp.cz + locX * fp.axZ + locZ * fp.axX
      const hit = sampleBakeCellWithOffsets(fp, wx, wz, scope.minY, scope.maxY, scope.meshes, scratch)
      if (!hit) continue
      const idx = r * cols + c
      const nIdx = idx * 3
      yA[idx] = hit.yA
      nA[nIdx] = hit.nxA; nA[nIdx + 1] = hit.nyA; nA[nIdx + 2] = hit.nzA
      if (Number.isFinite(hit.yB)) {
        yB[idx] = hit.yB
        nB[nIdx] = hit.nxB; nB[nIdx + 1] = hit.nyB; nB[nIdx + 2] = hit.nzB
      }
    }
  }
  return { cols, rows, stepX, stepZ, yA, nA, yB, nB }
}

function resolveAcceptedYRange(fp: SurfaceFootprint, hfY: number): readonly [number, number] {
  if (fp.kind === 'dock' && fp.useTallDockDeckRange) {
    return [fp.cy + 0.85 * fp.scaleY, fp.cy + 1.15 * fp.scaleY]
  }
  const baseMin = hfY - (fp.kind === 'bridge' || fp.kind === 'dock' ? 0.45 : 0.25)
  const baseMax = hfY + (fp.kind === 'bridge' || fp.kind === 'dock' ? 0.58 : 0.28)
  if (fp.kind === 'bridge') {
    return [Math.min(baseMin, fp.cy - 0.1 * fp.scaleY), Math.max(baseMax, fp.cy + 0.45 * fp.scaleY)]
  }
  return [baseMin, baseMax]
}

function sampleBakedGrid(fp: SurfaceFootprint, wx: number, wz: number, hfY: number): Ws3dWalkableSurfaceHit | null {
  const grid = fp.bakedGrid
  if (!grid) return null
  const dx = wx - fp.cx
  const dz = wz - fp.cz
  const locX = dx * fp.axX + dz * fp.axZ
  const locZ = -dx * fp.axZ + dz * fp.axX
  const u = Math.max(0, Math.min(grid.cols - 1, (locX + fp.hx) / grid.stepX))
  const v = Math.max(0, Math.min(grid.rows - 1, (locZ + fp.hz) / grid.stepZ))
  const c0 = Math.min(grid.cols - 2, Math.floor(u))
  const r0 = Math.min(grid.rows - 2, Math.floor(v))
  const tx = u - c0
  const tz = v - r0
  const [minY, maxY] = resolveAcceptedYRange(fp, hfY)
  const cIdx00 = r0 * grid.cols + c0
  const cIdx10 = cIdx00 + 1
  const cIdx01 = cIdx00 + grid.cols
  const cIdx11 = cIdx01 + 1
  const weights = [(1 - tx) * (1 - tz), tx * (1 - tz), (1 - tx) * tz, tx * tz]
  const indices = [cIdx00, cIdx10, cIdx01, cIdx11]

  let wSum = 0; let ySum = 0; let nxSum = 0; let nySum = 0; let nzSum = 0
  for (let k = 0; k < 4; k += 1) {
    const idx = indices[k]!
    const w = weights[k]!
    if (w <= 1e-6) continue
    const hA = grid.yA[idx]!
    const useA = Number.isFinite(hA) && (fp.useTallDockDeckRange || (hA >= minY && hA <= maxY))
    const hB = grid.yB[idx]!
    const useB = !useA && Number.isFinite(hB) && hB >= minY && hB <= maxY
    if (!useA && !useB) continue
    const h = useA ? hA : hB
    const nArr = useA ? grid.nA : grid.nB
    const nIdx = idx * 3
    wSum += w
    ySum += h * w
    nxSum += nArr[nIdx]! * w
    nySum += nArr[nIdx + 1]! * w
    nzSum += nArr[nIdx + 2]! * w
  }
  if (wSum <= 1e-6) return null
  const nLen = Math.hypot(nxSum, nySum, nzSum)
  return {
    y: ySum / wSum,
    nx: nLen > 1e-5 ? nxSum / nLen : 0,
    ny: nLen > 1e-5 ? nySum / nLen : 1,
    nz: nLen > 1e-5 ? nzSum / nLen : 0,
    kind: fp.kind,
  }
}

function isInsideCheekCurb(wx: number, wz: number, fp: SurfaceFootprint): boolean {
  const dx = wx - fp.cx
  const dz = wz - fp.cz
  const locX = Math.abs(dx * fp.axX + dz * fp.axZ)
  const locZ = Math.abs(-dx * fp.axZ + dz * fp.axX)
  if (locX > fp.hx || locZ > fp.hz) return false
  if (fp.kind === 'stair' && fp.cheekTrimLocalX > 0.5 && locX > fp.cheekTrimLocalX) return true
  if ((fp.kind === 'bridge' || fp.kind === 'dock') && fp.cheekTrimLocalZ > 0.5 && locZ > fp.cheekTrimLocalZ) return true
  return false
}

function recordWalkableSlotTraits(
  mesh: THREE.Mesh,
  kind: 'stair' | 'bridge' | 'dock',
  slot: string,
  steppedStairSlots: Set<string>,
  tallDockSlots: Set<string>,
): void {
  const geom = mesh.geometry
  if (!geom) return
  if (!geom.boundingBox) geom.computeBoundingBox()
  const bb = geom.boundingBox
  if (!bb) return
  if (kind === 'stair' && slot === 'cm_stone_stair_steps' && bb.max.y - bb.min.y > 0.8) {
    steppedStairSlots.add(slot)
  } else if (kind === 'dock' && bb.max.y > 1.25) {
    tallDockSlots.add(slot)
  }
}

export class Ws3dWalkableSurfaceIndex {
  private readonly meshes: THREE.Object3D[] = []
  private readonly footprints: readonly SurfaceFootprint[]

  constructor(zoneRoot: THREE.Object3D, scene: Ws3dWutongScene, candidateMeshes?: readonly THREE.Object3D[]) {
    zoneRoot.updateMatrixWorld(true)
    const seen = new Set<THREE.Object3D>()
    const steppedStairSlots = new Set<string>()
    const tallDockSlots = new Set<string>()
    const meshBounds: MeshWorldBounds[] = []
    const tmpBox = new THREE.Box3()
    const inspect = (obj: THREE.Object3D): void => {
      if (seen.has(obj) || !(obj instanceof THREE.Mesh)) return
      const slot = String(obj.userData?.ws3dMeshSlot ?? '')
      const cat = scene.meshes[slot]?.category ?? 'prop'
      const kind = slot ? classifyWalkableStructureKind(slot, cat) : null
      if (!kind) return
      seen.add(obj)
      obj.updateMatrixWorld(true)
      this.meshes.push(obj)
      recordWalkableSlotTraits(obj, kind, slot, steppedStairSlots, tallDockSlots)
      tmpBox.setFromObject(obj)
      meshBounds.push({
        mesh: obj,
        minX: tmpBox.min.x, maxX: tmpBox.max.x,
        minY: tmpBox.min.y, maxY: tmpBox.max.y,
        minZ: tmpBox.min.z, maxZ: tmpBox.max.z,
      })
    }
    if (candidateMeshes && candidateMeshes.length > 0) for (const m of candidateMeshes) inspect(m)
    else zoneRoot.traverse(inspect)
    this.footprints = collectSurfaceFootprints(scene, steppedStairSlots, tallDockSlots)
    if (this.meshes.length > 0) {
      const scratch: BakeScratch = {
        raycaster: new THREE.Raycaster(),
        rayOrigin: new THREE.Vector3(),
        hits: [],
        instMat: new THREE.Matrix4(),
        worldMat: new THREE.Matrix4(),
        normMat: new THREE.Matrix3(),
        normal: new THREE.Vector3(),
      }
      for (const fp of this.footprints) {
        fp.bakedGrid = bakeSingleFootprintGrid(fp, meshBounds, scratch)
      }
    }
  }

  private findFootprintAt(wx: number, wz: number): SurfaceFootprint | 'curb' | null {
    for (const fp of this.footprints) {
      if (wx < fp.minX || wx > fp.maxX || wz < fp.minZ || wz > fp.maxZ) continue
      const dx = wx - fp.cx; const dz = wz - fp.cz
      const locX = Math.abs(dx * fp.axX + dz * fp.axZ)
      const locZ = Math.abs(-dx * fp.axZ + dz * fp.axX)
      if (locX > fp.hx || locZ > fp.hz) continue
      if (isInsideCheekCurb(wx, wz, fp)) return 'curb'
      return fp
    }
    return null
  }

  public findStructureAt(wx: number, wz: number): 'stair' | 'bridge' | 'dock' | 'curb' | null {
    const found = this.findFootprintAt(wx, wz)
    if (!found) return null
    return found === 'curb' ? 'curb' : found.kind
  }

  private resolveSteppedStairPlane(wx: number, wz: number, fp: SurfaceFootprint): Ws3dWalkableSurfaceHit {
    const dx = wx - fp.cx
    const dz = wz - fp.cz
    const signedLocZ = (-dx * fp.axZ + dz * fp.axX) / fp.scaleZ
    const yLocal = Math.max(0.04 / fp.scaleY, Math.min(1.93, 1.1095 - 0.5 * signedLocZ))
    const worldY = fp.cy + yLocal * fp.scaleY
    const slope = -0.5 * (fp.scaleY / fp.scaleZ)
    const ny = 1 / Math.hypot(1, slope)
    const nLocZ = -slope * ny
    return {
      y: worldY,
      nx: -nLocZ * fp.axZ,
      ny,
      nz: nLocZ * fp.axX,
      kind: 'stair',
    }
  }

  public resolveSurfaceAt(wx: number, wz: number, hfY: number): Ws3dWalkableSurfaceHit | null {
    const found = this.findFootprintAt(wx, wz)
    if (found === 'curb') return null
    if (!found || this.meshes.length === 0) {
      return { y: hfY, nx: 0, ny: 1, nz: 0, kind: 'terrain' }
    }
    if (found.useTreadNosePlane) {
      return this.resolveSteppedStairPlane(wx, wz, found)
    }
    return sampleBakedGrid(found, wx, wz, hfY) ?? { y: hfY, nx: 0, ny: 1, nz: 0, kind: found.kind }
  }

  /** Shifts a boot print inward onto the flat stair tread so it never overhangs step risers. */
  public resolvePrintPosition(
    wx: number, wz: number, dirX: number, dirZ: number, getHeight: (x: number, z: number) => number,
  ): { readonly wx: number; readonly wz: number; readonly hit: Ws3dWalkableSurfaceHit } | null {
    const baseHit = this.resolveSurfaceAt(wx, wz, getHeight(wx, wz))
    if (!baseHit) return null
    if (baseHit.kind !== 'stair') return { wx, wz, hit: baseHit }
    const toeX = wx + dirX * 0.13; const toeZ = wz + dirZ * 0.13
    const heelX = wx - dirX * 0.13; const heelZ = wz - dirZ * 0.13
    const toeHit = this.resolveSurfaceAt(toeX, toeZ, getHeight(toeX, toeZ))
    const heelHit = this.resolveSurfaceAt(heelX, heelZ, getHeight(heelX, heelZ))
    if (toeHit && Math.abs(toeHit.y - baseHit.y) > 0.04) {
      const adjX = wx - dirX * 0.10; const adjZ = wz - dirZ * 0.10
      const adjHit = this.resolveSurfaceAt(adjX, adjZ, getHeight(adjX, adjZ))
      if (adjHit) return { wx: adjX, wz: adjZ, hit: adjHit }
    } else if (heelHit && Math.abs(heelHit.y - baseHit.y) > 0.04) {
      const adjX = wx + dirX * 0.10; const adjZ = wz + dirZ * 0.10
      const adjHit = this.resolveSurfaceAt(adjX, adjZ, getHeight(adjX, adjZ))
      if (adjHit) return { wx: adjX, wz: adjZ, hit: adjHit }
    }
    return { wx, wz, hit: baseHit }
  }
}
