// World 3D Choppable Tree Indexer & Bayer Fade-Out/Fade-In Respawn Controller (v3.7 Pillar #5).
// Indexes 100% existing walkable timber trees & bamboo clusters (0 new 3D models, 0 falling-tree anim),
// smoothly fades felled trees via per-instance aTreeHide (0->1), and respawns after the visual transition with >0.85m anti-stuck guard.

import * as THREE from 'three'
import {
  canRespawnFelledTree,
  isProtectedStoryTreeId,
  rollWorldTreeRespawnSec,
} from '@/core/homestead/WorldWoodcutEngine'
import type { Ws3dHeightfield } from './ws3dHeightfield'
import type { Ws3dOccluderGroup } from './ws3dOcclusion'
import { freezeWs3dStaticSubtree } from './ws3dMaterialPolicy'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'

const WOODCUT_CLOSEUP_CAMERA_DIST_M = 14.8
const WOODCUT_CLOSEUP_CAMERA_ELEV_DEG = 18.4
const WOODCUT_CLOSEUP_CAMERA_YAW_DEG = 16
const TREE_FADE_OUT_SEC = 0.45
const TREE_FADE_IN_SEC = 0.55
const ZERO_SCALE_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0)

export interface Ws3dOverworldWoodcutVisualState {
  readonly active: boolean
  readonly treeId: string
  readonly strikesCompleted: number
  readonly totalStrikes: number
  readonly progress01: number
  readonly treeCoreX: number
  readonly treeCoreY: number
}

export function stepWoodcutCameraBlend(currentBlend01: number, active: boolean, dtSec: number): number {
  const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0
  return active ? Math.min(1, currentBlend01 + safeDt / 0.48) : Math.max(0, currentBlend01 - safeDt / 0.52)
}

export function resolveActiveWoodcutCameraOrbit(
  blend01: number,
  heroToTreeDx = 1,
): { readonly yawDeg: number; readonly elevDeg: number; readonly distM: number } | null {
  const b = Math.max(0, Math.min(1, Number.isFinite(blend01) ? blend01 : 0))
  if (b <= 1e-4) return null
  const ease = 1 - (1 - b) * (1 - b) * (1 - b)
  const targetYaw = heroToTreeDx < 0 ? -WOODCUT_CLOSEUP_CAMERA_YAW_DEG : WOODCUT_CLOSEUP_CAMERA_YAW_DEG
  return {
    yawDeg: targetYaw * ease,
    elevDeg: 20.6 + (WOODCUT_CLOSEUP_CAMERA_ELEV_DEG - 20.6) * ease,
    distM: 32.6 + (WOODCUT_CLOSEUP_CAMERA_DIST_M - 32.6) * ease,
  }
}

interface InstancedTreeBinding {
  readonly mesh: THREE.InstancedMesh
  readonly hideAttr: THREE.InstancedBufferAttribute
  readonly index: number
  readonly savedMatrix: THREE.Matrix4
}

interface StaticTreeBinding {
  readonly node: THREE.Group
  readonly occGroup: Ws3dOccluderGroup | null
}

export type ChoppableTreeLifecycle = 'standing' | 'fading_out' | 'waiting_respawn' | 'fading_in'

export interface ChoppableTreeSummary {
  readonly treeId: string
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly coreX: number
  readonly coreY: number
  readonly state: ChoppableTreeLifecycle
}

interface ChoppableTreeRecord {
  readonly treeId: string
  readonly wx: number
  readonly wy: number
  readonly wz: number
  readonly coreX: number
  readonly coreY: number
  readonly hitMesh: THREE.Mesh
  readonly instancedParts: InstancedTreeBinding[]
  readonly staticPart: StaticTreeBinding | null
  state: ChoppableTreeLifecycle
  hide01: number
  elapsedRespawnSec: number
  respawnDurationSec: number
}

function isTreeReachableOnWalkableGround(
  wx: number,
  wz: number,
  bounds: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
  heightfield: Ws3dHeightfield | null,
): boolean {
  if (wx < bounds.minX + 1.1 || wx > bounds.maxX - 1.1 || wz < bounds.minZ + 1.1 || wz > bounds.maxZ - 1.1) {
    return false
  }
  if (!heightfield) return true
  if (heightfield.isWalkable(wx, wz)) return true
  return heightfield.resolveNearestWalkable(wx, wz, 1.55) !== null
}

function applyTreeHideAlpha(rec: ChoppableTreeRecord, hide01: number): void {
  const clamped = Math.max(0, Math.min(1, hide01))
  rec.hide01 = clamped
  for (const part of rec.instancedParts) {
    part.hideAttr.setX(part.index, clamped)
    part.hideAttr.needsUpdate = true
  }
  if (rec.staticPart?.occGroup?.bayerUniform) {
    rec.staticPart.occGroup.bayerUniform.value = 1 - clamped
  }
}

function setTreeShadowAndHitCollapsed(rec: ChoppableTreeRecord, collapsed: boolean): void {
  rec.hitMesh.userData.interactiveKind = collapsed ? '' : 'choppableTree'
  for (const part of rec.instancedParts) {
    part.mesh.setMatrixAt(part.index, collapsed ? ZERO_SCALE_MATRIX : part.savedMatrix)
    part.mesh.instanceMatrix.needsUpdate = true
  }
  if (rec.staticPart) {
    rec.staticPart.node.visible = !collapsed
  }
}

function createHitCylinderMesh(
  geo: THREE.CylinderGeometry,
  mat: THREE.MeshBasicMaterial,
  treeId: string,
  wx: number,
  wy: number,
  wz: number,
): THREE.Mesh {
  const hit = new THREE.Mesh(geo, mat)
  hit.position.set(wx, wy + 1.1, wz)
  hit.userData = { interactiveKind: 'choppableTree', targetId: treeId, ws3dHideInReflection: true }
  freezeWs3dStaticSubtree(hit)
  return hit
}

interface TreeIndexContext {
  readonly zoneId: string
  readonly playableBoundsM: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
  readonly heightfield: Ws3dHeightfield | null
  readonly coordMapper: Ws3dCoordMapper
  readonly getGroundHeight: (wx: number, wz: number) => number
  readonly protectedIds: ReadonlySet<string>
  readonly hitGeo: THREE.CylinderGeometry
  readonly hitMat: THREE.MeshBasicMaterial
  readonly hitRoot: THREE.Group
  readonly interactiveMeshes: THREE.Mesh[]
  readonly byCoordKey: Map<string, ChoppableTreeRecord>
  readonly byId: Map<string, ChoppableTreeRecord>
}

function getOrCreateTreeRecord(
  ctx: TreeIndexContext,
  coordKey: string,
  treeId: string,
  wx: number,
  wy: number,
  wz: number,
  staticPart: StaticTreeBinding | null,
): ChoppableTreeRecord {
  const existing = ctx.byCoordKey.get(coordKey)
  if (existing) return existing
  const core = ctx.coordMapper.worldXZToCore(wx, wz)
  const groundY = Math.max(wy, ctx.getGroundHeight(wx, wz))
  const hitMesh = createHitCylinderMesh(ctx.hitGeo, ctx.hitMat, treeId, wx, groundY, wz)
  ctx.hitRoot.add(hitMesh)
  ctx.interactiveMeshes.push(hitMesh)
  const created: ChoppableTreeRecord = {
    treeId,
    wx,
    wy: groundY,
    wz,
    coreX: Math.round(core.x),
    coreY: Math.round(core.y),
    hitMesh,
    instancedParts: [],
    staticPart,
    state: 'standing',
    hide01: 0,
    elapsedRespawnSec: 0,
    respawnDurationSec: 0,
  }
  ctx.byCoordKey.set(coordKey, created)
  ctx.byId.set(treeId, created)
  return created
}

function indexInstancedTreeBatch(ctx: TreeIndexContext, inst: THREE.InstancedMesh): void {
  const batch = inst.userData.ws3dChoppableTreeBatch as
    | { readonly hideAttr: THREE.InstancedBufferAttribute; readonly centers: Float32Array; readonly meshSlot: string }
    | undefined
  if (!batch) return
  const count = Math.floor(batch.centers.length / 3)
  for (let i = 0; i < count; i += 1) {
    const wx = batch.centers[i * 3]!
    const wy = batch.centers[i * 3 + 1]!
    const wz = batch.centers[i * 3 + 2]!
    if (!isTreeReachableOnWalkableGround(wx, wz, ctx.playableBoundsM, ctx.heightfield)) continue
    const gx = Math.round(wx * 10)
    const gz = Math.round(wz * 10)
    const coordKey = `${gx}:${gz}`
    const treeId = `tree_${ctx.zoneId}_${gx}_${gz}`
    if (isProtectedStoryTreeId(treeId) || ctx.protectedIds.has(treeId)) continue
    const rec = getOrCreateTreeRecord(ctx, coordKey, treeId, wx, wy, wz, null)
    const savedMatrix = new THREE.Matrix4()
    inst.getMatrixAt(i, savedMatrix)
    rec.instancedParts.push({ mesh: inst, hideAttr: batch.hideAttr, index: i, savedMatrix })
  }
}

function indexStaticTreeGroup(ctx: TreeIndexContext, grp: THREE.Group): void {
  const meta = grp.userData.ws3dStaticChoppableTree as
    | { readonly id: string; readonly wx: number; readonly wy: number; readonly wz: number; readonly occGroup: Ws3dOccluderGroup | null }
    | undefined
  if (!meta) return
  if (isProtectedStoryTreeId(meta.id) || ctx.protectedIds.has(meta.id)) return
  if (!isTreeReachableOnWalkableGround(meta.wx, meta.wz, ctx.playableBoundsM, ctx.heightfield)) return
  const gx = Math.round(meta.wx * 10)
  const gz = Math.round(meta.wz * 10)
  getOrCreateTreeRecord(ctx, `static:${meta.id}:${gx}:${gz}`, `tree_${ctx.zoneId}_${meta.id}`, meta.wx, meta.wy, meta.wz, {
    node: grp,
    occGroup: meta.occGroup,
  })
}

function stepSingleTreeRecord(rec: ChoppableTreeRecord, dtSec: number, heroPos: THREE.Vector3): boolean {
  if (rec.state === 'fading_out') {
    const nextHide = Math.min(1, rec.hide01 + dtSec / TREE_FADE_OUT_SEC)
    applyTreeHideAlpha(rec, nextHide)
    if (nextHide >= 1) {
      setTreeShadowAndHitCollapsed(rec, true)
      rec.state = 'waiting_respawn'
      rec.elapsedRespawnSec = 0
    }
    return true
  }
  if (rec.state === 'waiting_respawn') {
    rec.elapsedRespawnSec += dtSec
    const heroDistM = Math.hypot(heroPos.x - rec.wx, heroPos.z - rec.wz)
    if (canRespawnFelledTree({ elapsedRespawnSec: rec.elapsedRespawnSec, respawnDurationSec: rec.respawnDurationSec, heroDistFromTrunkM: heroDistM })) {
      setTreeShadowAndHitCollapsed(rec, false)
      applyTreeHideAlpha(rec, 1)
      rec.state = 'fading_in'
    }
    return true
  }
  if (rec.state === 'fading_in') {
    const nextHide = Math.max(0, rec.hide01 - dtSec / TREE_FADE_IN_SEC)
    applyTreeHideAlpha(rec, nextHide)
    if (nextHide <= 0) {
      rec.state = 'standing'
      return false
    }
    return true
  }
  return false
}

export class Ws3dChoppableTreeController {
  private readonly byId = new Map<string, ChoppableTreeRecord>()
  private readonly activeSet = new Set<ChoppableTreeRecord>()

  constructor(options: {
    readonly zoneRoot: THREE.Group
    readonly zoneId: string
    readonly playableBoundsM: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
    readonly heightfield: Ws3dHeightfield | null
    readonly coordMapper: Ws3dCoordMapper
    readonly getGroundHeight: (wx: number, wz: number) => number
    readonly interactiveMeshes: THREE.Mesh[]
    readonly disposables: { dispose: () => void }[]
    readonly protectedTreeIds?: readonly string[]
  }) {
    const hitGeo = new THREE.CylinderGeometry(0.62, 0.72, 2.25, 8)
    const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    options.disposables.push(hitGeo, hitMat)
    const hitRoot = new THREE.Group()
    hitRoot.name = 'WS3D_ChoppableTreeHits'
    const ctx: TreeIndexContext = {
      zoneId: options.zoneId,
      playableBoundsM: options.playableBoundsM,
      heightfield: options.heightfield,
      coordMapper: options.coordMapper,
      getGroundHeight: options.getGroundHeight,
      protectedIds: new Set(options.protectedTreeIds ?? []),
      hitGeo,
      hitMat,
      hitRoot,
      interactiveMeshes: options.interactiveMeshes,
      byCoordKey: new Map(),
      byId: this.byId,
    }
    options.zoneRoot.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh && obj.userData.ws3dChoppableTreeBatch) indexInstancedTreeBatch(ctx, obj)
      else if (obj instanceof THREE.Group && obj.userData.ws3dStaticChoppableTree) indexStaticTreeGroup(ctx, obj)
    })
    if (hitRoot.children.length > 0) {
      freezeWs3dStaticSubtree(hitRoot)
      options.zoneRoot.add(hitRoot)
    }
  }

  public getTreeCount(): number { return this.byId.size }

  public getTreeById(treeId: string | null | undefined): ChoppableTreeSummary | null {
    if (!treeId) return null
    const rec = this.byId.get(treeId)
    if (!rec) return null
    return { treeId: rec.treeId, wx: rec.wx, wy: rec.wy, wz: rec.wz, coreX: rec.coreX, coreY: rec.coreY, state: rec.state }
  }

  public findNearestStandingTree(coreX: number, coreY: number, maxRadiusPx = 165): ChoppableTreeSummary | null {
    let best: ChoppableTreeRecord | null = null
    let bestDist = maxRadiusPx
    for (const rec of this.byId.values()) {
      if (rec.state !== 'standing') continue
      const dist = Math.hypot(rec.coreX - coreX, rec.coreY - coreY)
      if (dist <= bestDist) {
        bestDist = dist
        best = rec
      }
    }
    return best ? this.getTreeById(best.treeId) : null
  }

  public fellTree(treeId: string, rng: () => number = Math.random): boolean {
    const rec = this.byId.get(treeId)
    if (!rec || rec.state !== 'standing') return false
    rec.hitMesh.userData.interactiveKind = ''
    rec.respawnDurationSec = rollWorldTreeRespawnSec(rng)
    rec.elapsedRespawnSec = 0
    rec.state = 'fading_out'
    this.activeSet.add(rec)
    return true
  }

  public step(dtSec: number, heroWorldPos: THREE.Vector3): void {
    if (this.activeSet.size === 0 || !Number.isFinite(dtSec) || dtSec <= 0) return
    for (const rec of this.activeSet) {
      if (!stepSingleTreeRecord(rec, dtSec, heroWorldPos)) this.activeSet.delete(rec)
    }
  }
}
