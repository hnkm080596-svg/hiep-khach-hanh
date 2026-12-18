// Zero-GC 4-quadrant directional Taiji Vital ground renderer (visualKind === 'tai_chi_vital').
// Renders q=0..3 flat (0 deg tilt, y=+0.04m, NormalBlending, renderOrder=25) Pha Chieu crescents
// with Hau Phat Che Nhan windup amplification (scale * 1.14) and Tu Phuong Hu Thuc inner Taiji ring.

import * as THREE from 'three'
import { swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'

const MAX_VITAL_ENEMY_SLOTS = 16
const QUADRANT_COUNT = 4
const VITAL_DIAMETER_M = 2.55
const INNER_TAIJI_DIAMETER_M = 1.76
const WINDUP_SCALE_MULT = 1.14
const NOOP_RAYCAST = (): void => undefined

export interface VitalQuadrantSlot {
  readonly quadrant: number
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  fade01: number
}

export interface EnemyTaiChiVitalNode {
  readonly root: THREE.Group
  readonly quadrants: readonly VitalQuadrantSlot[]
  readonly innerTaijiMesh: THREE.Mesh
  readonly innerTaijiMat: THREE.MeshBasicMaterial
  active: boolean
  enemyId: string | null
  targetMask: number
  targetWindupAmplified: boolean
  targetCompleted: boolean
  completedFade01: number
  elapsedSec: number
  wx: number
  wy: number
  wz: number
}

function createNormalGroundMesh(
  geo: THREE.BufferGeometry,
  renderOrder: number,
  fallbackTex: THREE.Texture,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    map: fallbackTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    blending: THREE.NormalBlending,
    toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.visible = false
  mesh.renderOrder = renderOrder
  mesh.raycast = NOOP_RAYCAST
  return { mesh, material }
}

function createEnemyVitalNode(
  quadrantGeo: THREE.BufferGeometry,
  innerGeo: THREE.BufferGeometry,
  fallbackTex: THREE.Texture,
): EnemyTaiChiVitalNode {
  const root = new THREE.Group()
  root.visible = false
  root.raycast = NOOP_RAYCAST

  const inner = createNormalGroundMesh(innerGeo, 24, fallbackTex)
  inner.mesh.position.set(0, -0.005, 0)
  root.add(inner.mesh)

  const quadrants: VitalQuadrantSlot[] = []
  for (let q = 0; q < QUADRANT_COUNT; q += 1) {
    const quad = createNormalGroundMesh(quadrantGeo, 25, fallbackTex)
    // Exact cardinal orientation: q=0 South(+Z, 0), q=1 East(+X, pi/2), q=2 North(-Z, pi), q=3 West(-X, 3*pi/2).
    quad.mesh.rotation.set(0, q * (Math.PI * 0.5), 0)
    root.add(quad.mesh)
    quadrants.push({ quadrant: q, mesh: quad.mesh, material: quad.material, fade01: 0 })
  }

  return {
    root,
    quadrants,
    innerTaijiMesh: inner.mesh,
    innerTaijiMat: inner.material,
    active: false,
    enemyId: null,
    targetMask: 0,
    targetWindupAmplified: false,
    targetCompleted: false,
    completedFade01: 0,
    elapsedSec: 0,
    wx: 0,
    wy: 0,
    wz: 0,
  }
}

function resetVitalNodeVisuals(node: EnemyTaiChiVitalNode): void {
  for (const q of node.quadrants) {
    q.fade01 = 0
    q.mesh.visible = false
    q.mesh.scale.setScalar(1)
  }
  node.completedFade01 = 0
  node.innerTaijiMesh.visible = false
  node.innerTaijiMesh.scale.setScalar(1)
}

export interface EnemyYinYangMarkNode {
  readonly root: THREE.Group
  readonly yinMesh: THREE.Mesh; readonly yinMat: THREE.MeshBasicMaterial
  readonly yangMesh: THREE.Mesh; readonly yangMat: THREE.MeshBasicMaterial
  active: boolean; enemyId: string | null
  targetYin: boolean; targetYang: boolean; yinFade01: number; yangFade01: number
  elapsedSec: number; wx: number; wy: number; wz: number
}

function createYinYangMarkNode(geo: THREE.BufferGeometry, fallbackTex: THREE.Texture): EnemyYinYangMarkNode {
  const root = new THREE.Group(); root.visible = false; root.raycast = NOOP_RAYCAST
  const yin = createNormalGroundMesh(geo, 25, fallbackTex)
  const yang = createNormalGroundMesh(geo, 25, fallbackTex)
  yin.material.color.setHex(0x9be2ff); yang.material.color.setHex(0xffeaa2)
  root.add(yin.mesh, yang.mesh)
  return {
    root, yinMesh: yin.mesh, yinMat: yin.material, yangMesh: yang.mesh, yangMat: yang.material,
    active: false, enemyId: null, targetYin: false, targetYang: false,
    yinFade01: 0, yangFade01: 0, elapsedSec: 0, wx: 0, wy: 0, wz: 0,
  }
}

export class Ws3dTaiChiVitalPool {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly quadrantGeo = new THREE.PlaneGeometry(VITAL_DIAMETER_M, VITAL_DIAMETER_M).rotateX(-Math.PI * 0.5)
  private readonly innerTaijiGeo = new THREE.PlaneGeometry(INNER_TAIJI_DIAMETER_M, INNER_TAIJI_DIAMETER_M).rotateX(-Math.PI * 0.5)
  private readonly yinYangGeo = new THREE.PlaneGeometry(2.25, 2.25).rotateX(-Math.PI * 0.5)
  private readonly pool: EnemyTaiChiVitalNode[] = []
  private readonly byEnemyId = new Map<string, EnemyTaiChiVitalNode>()
  private readonly yinYangPool: EnemyYinYangMarkNode[] = []
  private readonly yinYangByEnemyId = new Map<string, EnemyYinYangMarkNode>()
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_TaiChiVitalVisuals'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < MAX_VITAL_ENEMY_SLOTS; i += 1) {
      const node = createEnemyVitalNode(this.quadrantGeo, this.innerTaijiGeo, fallback)
      this.pool.push(node); this.root.add(node.root)
      const yyNode = createYinYangMarkNode(this.yinYangGeo, fallback)
      this.yinYangPool.push(yyNode); this.root.add(yyNode.root)
    }
  }

  public syncEnemies(
    enemies: readonly WorldActorVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
  ): void {
    if (this.disposed) return
    const clampedDt = Math.max(0, Math.min(0.1, dtSec))
    const seen = new Set<string>()
    const seenYy = new Set<string>()
    for (const enemy of enemies) {
      if (enemy.alive && enemy.activeDebuffs?.length) {
        this.syncSingleEnemyDebuffs(enemy, coordMapper, groundHeightFn, seen, seenYy)
      }
    }
    for (const [id, node] of this.byEnemyId.entries()) {
      if (!seen.has(id)) { node.targetMask = 0; node.targetWindupAmplified = false; node.targetCompleted = false }
    }
    for (const [id, yyNode] of this.yinYangByEnemyId.entries()) {
      if (!seenYy.has(id)) { yyNode.targetYin = false; yyNode.targetYang = false }
    }
    this.stepNodes(clampedDt)
    this.stepYinYangNodes(clampedDt)
  }

  private syncSingleEnemyDebuffs(
    enemy: WorldActorVisualState,
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    seen: Set<string>,
    seenYy: Set<string>,
  ): void {
    const pos = coordMapper.coreToWorldXZ(enemy.x, enemy.y)
    const gy = groundHeightFn(pos.wx, pos.wz)
    const vital = enemy.activeDebuffs!.find((d) => d.visualKind === 'tai_chi_vital' && ((d.vitalMask ?? 0) > 0 || Boolean(d.completed)))
    const vNode = vital ? this.acquireNode(enemy.id) : null
    if (vital && vNode) {
      seen.add(enemy.id)
      vNode.wx = pos.wx; vNode.wy = gy + 0.04; vNode.wz = pos.wz
      vNode.targetMask = Math.max(0, Math.min(15, vital.vitalMask ?? 0))
      vNode.targetWindupAmplified = Boolean(vital.windupAmplified); vNode.targetCompleted = Boolean(vital.completed)
    }
    const yy = enemy.activeDebuffs!.find((d) => d.visualKind === 'yin_yang_mark' && (Boolean(d.yinLit) || Boolean(d.yangLit)))
    const yyNode = yy ? this.acquireYinYangNode(enemy.id) : null
    if (yy && yyNode) {
      seenYy.add(enemy.id)
      yyNode.wx = pos.wx; yyNode.wy = gy + 0.05; yyNode.wz = pos.wz
      yyNode.targetYin = Boolean(yy.yinLit); yyNode.targetYang = Boolean(yy.yangLit)
    }
  }

  private acquireNode(enemyId: string): EnemyTaiChiVitalNode | null {
    const existing = this.byEnemyId.get(enemyId)
    if (existing) return existing
    const slot = this.pool.find((n) => !n.active)
    if (!slot) return null
    slot.active = true; slot.enemyId = enemyId; slot.elapsedSec = 0
    slot.targetMask = 0; slot.targetWindupAmplified = false; slot.targetCompleted = false
    resetVitalNodeVisuals(slot)
    this.byEnemyId.set(enemyId, slot)
    return slot
  }

  private acquireYinYangNode(enemyId: string): EnemyYinYangMarkNode | null {
    const existing = this.yinYangByEnemyId.get(enemyId)
    if (existing) return existing
    const slot = this.yinYangPool.find((n) => !n.active)
    if (!slot) return null
    slot.active = true; slot.enemyId = enemyId; slot.elapsedSec = 0
    slot.targetYin = false; slot.targetYang = false; slot.yinFade01 = 0; slot.yangFade01 = 0
    slot.yinMesh.visible = false; slot.yangMesh.visible = false; slot.root.visible = false
    this.yinYangByEnemyId.set(enemyId, slot)
    return slot
  }

  private stepNodes(dtSec: number): void {
    const vitalTex = this.assetBank.getTexture('tex_vd_pha_chieu_vital').texture
    const taijiTex = this.assetBank.getTexture('tex_vd_tai_chi_yinyang').texture
    for (const node of this.pool) if (node.active) this.stepSingleNode(node, vitalTex, taijiTex, dtSec)
  }

  private stepYinYangNodes(dtSec: number): void {
    const yinTex = this.assetBank.getTexture('tex_vd_taiji_half_yin').texture
    const yangTex = this.assetBank.getTexture('tex_vd_taiji_half_yang').texture
    for (const n of this.yinYangPool) {
      if (!n.active) continue
      n.elapsedSec += dtSec
      n.root.position.set(n.wx, n.wy, n.wz)
      n.yinFade01 = n.targetYin ? Math.min(1, n.yinFade01 + dtSec * 10) : Math.max(0, n.yinFade01 - dtSec * 10)
      n.yangFade01 = n.targetYang ? Math.min(1, n.yangFade01 + dtSec * 10) : Math.max(0, n.yangFade01 - dtSec * 10)
      const spin = n.elapsedSec * 1.15
      const pulse = 0.96 + 0.04 * Math.sin(n.elapsedSec * 4.2)
      n.yinMesh.visible = n.yinFade01 > 0.01
      n.yangMesh.visible = n.yangFade01 > 0.01
      if (n.yinMesh.visible) {
        if (n.yinMat.map !== yinTex) swapWs3dMaterialMap(n.yinMat, yinTex)
        n.yinMat.opacity = n.yinFade01 * 0.95; n.yinMesh.rotation.set(0, spin, 0); n.yinMesh.scale.setScalar((0.88 + 0.12 * n.yinFade01) * pulse)
      }
      if (n.yangMesh.visible) {
        if (n.yangMat.map !== yangTex) swapWs3dMaterialMap(n.yangMat, yangTex)
        n.yangMat.opacity = n.yangFade01 * 0.95; n.yangMesh.rotation.set(0, spin, 0); n.yangMesh.scale.setScalar((0.88 + 0.12 * n.yangFade01) * pulse)
      }
      n.root.visible = n.yinMesh.visible || n.yangMesh.visible
      if (!n.root.visible && !n.targetYin && !n.targetYang) {
        if (n.enemyId) this.yinYangByEnemyId.delete(n.enemyId)
        n.active = false; n.enemyId = null
      }
    }
  }

  private stepNodeQuadrants(node: EnemyTaiChiVitalNode, vitalTex: THREE.Texture, dtSec: number): boolean {
    const amp = node.targetWindupAmplified
    const pulse = amp ? 1.0 + 0.045 * Math.sin(node.elapsedSec * 16.0) : 0.97 + 0.03 * Math.sin(node.elapsedSec * 3.8)
    const scaleMult = (amp ? WINDUP_SCALE_MULT : 1.0) * pulse
    let anyVisible = false
    for (let q = 0; q < QUADRANT_COUNT; q += 1) {
      const slot = node.quadrants[q]!
      const lit = (node.targetMask & (1 << q)) !== 0
      slot.fade01 = lit ? Math.min(1, slot.fade01 + dtSec * 9.0) : Math.max(0, slot.fade01 - dtSec * 9.0)
      const vis = slot.fade01 > 0.01
      slot.mesh.visible = vis
      if (!vis) continue
      anyVisible = true
      if (slot.material.map !== vitalTex) swapWs3dMaterialMap(slot.material, vitalTex)
      if (amp) slot.material.color.setRGB(1.34, 1.26, 1.04)
      else slot.material.color.setHex(0xffffff)
      slot.material.opacity = Math.min(1, slot.fade01 * (amp ? 0.99 : 0.92))
      slot.mesh.scale.setScalar((0.88 + 0.12 * slot.fade01) * scaleMult)
    }
    return anyVisible
  }

  private stepNodeInnerTaiji(node: EnemyTaiChiVitalNode, taijiTex: THREE.Texture, dtSec: number): boolean {
    const wantInner = node.targetCompleted && node.targetMask > 0
    node.completedFade01 = wantInner
      ? Math.min(1, node.completedFade01 + dtSec * 7.5)
      : Math.max(0, node.completedFade01 - dtSec * 8.0)
    const innerVis = node.completedFade01 > 0.01
    node.innerTaijiMesh.visible = innerVis
    if (innerVis) {
      if (node.innerTaijiMat.map !== taijiTex) swapWs3dMaterialMap(node.innerTaijiMat, taijiTex)
      node.innerTaijiMesh.rotation.set(0, node.elapsedSec * 0.85, 0)
      node.innerTaijiMesh.scale.setScalar(0.92 + 0.08 * node.completedFade01)
      node.innerTaijiMat.opacity = node.completedFade01 * 0.58
    }
    return innerVis
  }

  private stepSingleNode(
    node: EnemyTaiChiVitalNode,
    vitalTex: THREE.Texture,
    taijiTex: THREE.Texture,
    dtSec: number,
  ): void {
    node.elapsedSec += dtSec
    node.root.position.set(node.wx, node.wy, node.wz)
    const anyQuadrantVisible = this.stepNodeQuadrants(node, vitalTex, dtSec)
    const innerVis = this.stepNodeInnerTaiji(node, taijiTex, dtSec)
    const anyVisible = anyQuadrantVisible || innerVis
    node.root.visible = anyVisible
    if (!anyVisible && node.targetMask === 0 && !node.targetCompleted) {
      if (node.enemyId) this.byEnemyId.delete(node.enemyId)
      node.active = false; node.enemyId = null
    }
  }

  public getNodeForEnemy(enemyId: string): EnemyTaiChiVitalNode | undefined { return this.byEnemyId.get(enemyId) }
  public getYinYangMarkNodeForEnemy(enemyId: string): EnemyYinYangMarkNode | undefined { return this.yinYangByEnemyId.get(enemyId) }

  public getYinYangMarkStateForEnemy(enemyId: string): { readonly yinVisible: boolean; readonly yangVisible: boolean } {
    const n = this.yinYangByEnemyId.get(enemyId)
    return {
      yinVisible: Boolean(n && n.root.visible && n.yinMesh.visible),
      yangVisible: Boolean(n && n.root.visible && n.yangMesh.visible),
    }
  }

  public getVisibleVitalMaskForEnemy(enemyId: string): number {
    const node = this.byEnemyId.get(enemyId)
    if (!node || !node.root.visible) return 0
    let mask = 0
    for (let q = 0; q < QUADRANT_COUNT; q += 1) {
      if (node.quadrants[q]!.mesh.visible) mask |= 1 << q
    }
    return mask
  }

  public getVitalQuadrantScaleForEnemy(enemyId: string, quadrant: 0 | 1 | 2 | 3): number {
    const node = this.byEnemyId.get(enemyId)
    const slot = node?.quadrants[quadrant]
    return node?.root.visible && slot?.mesh.visible ? slot.mesh.scale.x : 0
  }

  public isVitalWindupAmplifiedForEnemy(enemyId: string): boolean {
    const node = this.byEnemyId.get(enemyId)
    return Boolean(node && node.root.visible && node.targetWindupAmplified)
  }

  public isInnerTaijiVisibleForEnemy(enemyId: string): boolean {
    const node = this.byEnemyId.get(enemyId)
    return Boolean(node && node.root.visible && node.innerTaijiMesh.visible)
  }

  public getActiveCount(): number {
    let count = 0
    for (const n of this.pool) if (n.active && n.root.visible) count += 1
    for (const n of this.yinYangPool) if (n.active && n.root.visible) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.byEnemyId.clear(); this.yinYangByEnemyId.clear()
    for (const n of this.pool) {
      n.innerTaijiMat.dispose()
      for (const q of n.quadrants) q.material.dispose()
    }
    for (const n of this.yinYangPool) { n.yinMat.dispose(); n.yangMat.dispose() }
    this.pool.length = 0; this.yinYangPool.length = 0
    this.quadrantGeo.dispose(); this.innerTaijiGeo.dispose(); this.yinYangGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
