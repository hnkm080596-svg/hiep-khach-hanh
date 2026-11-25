// Zero-GC 3D ground debuff visual pool for enemies (5-petal glowing golden Lotus -> Radiant Bloom-Detonation -> persistent Kim Sat seal, #726/#729/#736).
// Driven declaratively by WorldActorVisualState.activeDebuffs (0 skillId/sectId hardcoding).

import * as THREE from 'three'
import type { WorldActorVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'

const MAX_LOTUS_ENEMY_SLOTS = 16
const PETAL_COUNT = 5
const SEAL_MOTE_COUNT = 2
const NOOP_RAYCAST = (): void => undefined
const BASE_ROTATE_SPEED_RAD = 0.55
const DETONATE_PEAK_ROTATE_RAD = 3.8
const DETONATE_DURATION_SEC = 0.75
const SEAL_RADIUS_M = 0.78

type LotusNodePhase = 'accumulating' | 'detonating' | 'sealed'

interface LotusPetalSlot {
  readonly pivot: THREE.Group
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
  bloom01: number
}

interface SealMoteSlot {
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
}

interface EnemyLotusNode {
  readonly root: THREE.Group; readonly petalGroup: THREE.Group
  readonly coreRingMesh: THREE.Mesh; readonly coreRingMat: THREE.MeshBasicMaterial
  readonly petals: readonly LotusPetalSlot[]
  readonly sealGroup: THREE.Group
  readonly sealRingMesh: THREE.Mesh; readonly sealRingMat: THREE.MeshBasicMaterial
  readonly sealBorderMesh: THREE.Mesh; readonly sealBorderMat: THREE.MeshBasicMaterial
  readonly sealMotes: readonly SealMoteSlot[]
  active: boolean; enemyId: string | null; phase: LotusNodePhase
  targetStacks: number; targetCompleted: boolean
  elapsedSec: number; spinAngleRad: number; detonateElapsedSec: number; sealFade01: number
  wx: number; wy: number; wz: number
}

interface LotusSharedGeos {
  readonly petalGeo: THREE.PlaneGeometry; readonly coreRingGeo: THREE.RingGeometry
  readonly sealRingGeo: THREE.PlaneGeometry; readonly sealBorderGeo: THREE.RingGeometry
  readonly moteGeo: THREE.SphereGeometry
}

function createNormalMesh(
  geo: THREE.BufferGeometry, color: number, renderOrder: number, map?: THREE.Texture,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    ...(map ? { map } : {}), color, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.renderOrder = renderOrder; mesh.raycast = NOOP_RAYCAST
  return { mesh, material }
}

function buildLotusSharedGeos(): LotusSharedGeos {
  // Blooming 2.76m golden lotus chalice cradling the enemy (15-deg upward bloom tilt, #729 Fix #2).
  const petalGeo = new THREE.PlaneGeometry(0.95, 1.32)
  petalGeo.translate(0, 0.72, 0)
  petalGeo.rotateX(-Math.PI * 0.5 + 0.26)
  return {
    petalGeo,
    coreRingGeo: new THREE.RingGeometry(0.26, 0.34, 24).rotateX(-Math.PI * 0.5),
    sealRingGeo: new THREE.PlaneGeometry(SEAL_RADIUS_M * 2, SEAL_RADIUS_M * 2).rotateX(-Math.PI * 0.5),
    sealBorderGeo: new THREE.RingGeometry(SEAL_RADIUS_M - 0.09, SEAL_RADIUS_M, 32).rotateX(-Math.PI * 0.5),
    moteGeo: new THREE.SphereGeometry(0.085, 8, 6),
  }
}

function createEnemyLotusNode(geos: LotusSharedGeos, fallbackTex: THREE.Texture): EnemyLotusNode {
  const root = new THREE.Group(); root.visible = false; root.raycast = NOOP_RAYCAST
  const petalGroup = new THREE.Group(); petalGroup.raycast = NOOP_RAYCAST; root.add(petalGroup)

  const core = createNormalMesh(geos.coreRingGeo, 0xe8a420, 23)
  core.mesh.visible = false; petalGroup.add(core.mesh)

  const petals: LotusPetalSlot[] = []
  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const pivot = new THREE.Group(); pivot.rotation.y = (i / PETAL_COUNT) * Math.PI * 2; pivot.raycast = NOOP_RAYCAST
    const petal = createNormalMesh(geos.petalGeo, 0xffe66e, 24, fallbackTex)
    petal.mesh.visible = false; pivot.add(petal.mesh); petalGroup.add(pivot)
    petals.push({ pivot, mesh: petal.mesh, material: petal.material, bloom01: 0 })
  }

  // Sleek persistent Kim Sat Max-HP Debuff Brand (compact crimson-gold lotus/scripture seal + 2 orbiting motes, #736 Fix #4).
  const sealGroup = new THREE.Group(); sealGroup.visible = false; sealGroup.raycast = NOOP_RAYCAST; root.add(sealGroup)
  const sealBorder = createNormalMesh(geos.sealBorderGeo, 0xffd24c, 23)
  sealBorder.mesh.position.y = 0.01; sealGroup.add(sealBorder.mesh)
  const sealRing = createNormalMesh(geos.sealRingGeo, 0xff5a28, 24, fallbackTex)
  sealRing.mesh.position.y = 0.02; sealGroup.add(sealRing.mesh)

  const sealMotes: SealMoteSlot[] = []
  for (let i = 0; i < SEAL_MOTE_COUNT; i += 1) {
    const mote = createNormalMesh(geos.moteGeo, i === 0 ? 0xffe066 : 0xff4422, 25)
    sealGroup.add(mote.mesh); sealMotes.push(mote)
  }

  return {
    root, petalGroup, coreRingMesh: core.mesh, coreRingMat: core.material, petals,
    sealGroup, sealRingMesh: sealRing.mesh, sealRingMat: sealRing.material,
    sealBorderMesh: sealBorder.mesh, sealBorderMat: sealBorder.material, sealMotes,
    active: false, enemyId: null, phase: 'accumulating', targetStacks: 0, targetCompleted: false,
    elapsedSec: 0, spinAngleRad: 0, detonateElapsedSec: 0, sealFade01: 0, wx: 0, wy: 0, wz: 0,
  }
}

function hideAllPetals(node: EnemyLotusNode): void {
  for (const p of node.petals) {
    p.bloom01 = 0
    p.mesh.visible = false
    p.mesh.position.set(0, 0, 0)
    p.mesh.scale.setScalar(1)
  }
  node.coreRingMesh.visible = false
  node.coreRingMesh.scale.setScalar(1)
}

function stepAccumulatingPetals(node: EnemyLotusNode, petalTex: THREE.Texture, dtSec: number): boolean {
  node.spinAngleRad += dtSec * BASE_ROTATE_SPEED_RAD
  node.petalGroup.rotation.y = node.spinAngleRad
  let anyVisible = false
  let maxBloom01 = 0
  const pulse = 0.93 + 0.05 * Math.sin(node.elapsedSec * 3.6)

  for (let i = 0; i < node.petals.length; i += 1) {
    const p = node.petals[i]!
    const lit = i < node.targetStacks
    p.bloom01 = lit ? Math.min(1, p.bloom01 + dtSec * 5.0) : Math.max(0, p.bloom01 - dtSec * 5.5)
    const vis = p.bloom01 > 0.01
    p.mesh.visible = vis
    if (!vis) continue
    anyVisible = true
    if (p.bloom01 > maxBloom01) maxBloom01 = p.bloom01
    if (p.material.map !== petalTex) { p.material.map = petalTex; p.material.needsUpdate = true }
    p.material.color.setHex(0xffe66e)
    p.material.opacity = p.bloom01 * 0.96 * pulse
    p.mesh.position.set(0, 0, 0)
    p.mesh.scale.setScalar(0.38 + 0.62 * p.bloom01)
  }

  node.coreRingMesh.visible = anyVisible
  node.coreRingMesh.scale.setScalar(1)
  node.coreRingMat.color.setHex(0xe8a420)
  node.coreRingMat.opacity = maxBloom01 * 0.82 * pulse
  return anyVisible
}

function stepDetonatingPetals(node: EnemyLotusNode, petalTex: THREE.Texture, dtSec: number): boolean {
  node.detonateElapsedSec += dtSec
  const dT = Math.min(1, node.detonateElapsedSec / DETONATE_DURATION_SEC)
  const ease = 1 - (1 - dT) * (1 - dT)
  const spinSpeed = BASE_ROTATE_SPEED_RAD + (DETONATE_PEAK_ROTATE_RAD - BASE_ROTATE_SPEED_RAD) * Math.sin(dT * Math.PI * 0.5)
  node.spinAngleRad += dtSec * spinSpeed
  node.petalGroup.rotation.y = node.spinAngleRad

  if (dT >= 1) {
    hideAllPetals(node)
    node.phase = 'sealed'
    return false
  }

  const fade = (1 - dT) * (1 - dT)
  const scale = Math.max(0.22, 1.08 - 0.82 * dT)
  const liftY = 0.95 * ease
  const driftOutZ = -0.75 * ease
  for (const p of node.petals) {
    if (p.material.map !== petalTex) { p.material.map = petalTex; p.material.needsUpdate = true }
    p.mesh.visible = fade > 0.01
    p.material.color.setHex(0xfff8c4)
    p.material.opacity = fade * 0.98
    p.mesh.position.set(0, liftY, driftOutZ)
    p.mesh.scale.setScalar(scale)
  }

  const coreFade = Math.max(0, 1 - dT / 0.7)
  node.coreRingMesh.visible = coreFade > 0.01
  node.coreRingMesh.scale.setScalar(1 + 0.85 * ease)
  node.coreRingMat.color.setHex(0xfff4b0)
  node.coreRingMat.opacity = coreFade * 0.92
  return true
}

function stepPersistentSeal(node: EnemyLotusNode, sealTex: THREE.Texture, dtSec: number): boolean {
  const wantSeal = node.targetStacks > 0 && (
    node.phase === 'sealed' || (node.phase === 'detonating' && node.detonateElapsedSec >= DETONATE_DURATION_SEC * 0.55)
  )
  node.sealFade01 = wantSeal ? Math.min(1, node.sealFade01 + dtSec * 4.2) : Math.max(0, node.sealFade01 - dtSec * 5.0)
  const vis = node.sealFade01 > 0.01
  node.sealGroup.visible = vis
  if (!vis) return false

  if (node.sealRingMat.map !== sealTex) { node.sealRingMat.map = sealTex; node.sealRingMat.needsUpdate = true }
  const pulse = 0.95 + 0.05 * Math.sin(node.elapsedSec * 3.8)
  node.sealRingMesh.rotation.y = -node.elapsedSec * 0.65
  node.sealRingMesh.scale.setScalar(pulse)
  node.sealRingMat.opacity = node.sealFade01 * 0.90
  node.sealBorderMesh.scale.setScalar(pulse)
  node.sealBorderMat.opacity = node.sealFade01 * 0.88

  for (let i = 0; i < node.sealMotes.length; i += 1) {
    const mote = node.sealMotes[i]!
    const ang = node.elapsedSec * 2.2 + i * Math.PI
    mote.mesh.position.set(
      Math.cos(ang) * SEAL_RADIUS_M,
      0.16 + 0.06 * Math.sin(node.elapsedSec * 4.2 + i * Math.PI),
      Math.sin(ang) * SEAL_RADIUS_M,
    )
    mote.material.opacity = node.sealFade01 * 0.96
  }
  return true
}

export class Ws3dDebuffVisualsController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly geos = buildLotusSharedGeos()
  private readonly pool: EnemyLotusNode[] = []
  private readonly byEnemyId = new Map<string, EnemyLotusNode>()
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_DebuffVisuals'
    this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < MAX_LOTUS_ENEMY_SLOTS; i += 1) {
      const node = createEnemyLotusNode(this.geos, fallback)
      this.pool.push(node)
      this.root.add(node.root)
    }
  }

  public syncEnemies(
    enemies: readonly WorldActorVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
  ): void {
    if (this.disposed) return
    const seen = new Set<string>()
    for (const enemy of enemies) {
      if (!enemy.alive || !enemy.activeDebuffs?.length) continue
      const lotusDebuff = enemy.activeDebuffs.find((d) => d.visualKind === 'lotus_five_petal' && d.stacks > 0)
      if (!lotusDebuff) continue
      seen.add(enemy.id)
      const node = this.acquireNode(enemy.id)
      if (!node) continue
      const pos = coordMapper.coreToWorldXZ(enemy.x, enemy.y)
      node.wx = pos.wx
      node.wy = groundHeightFn(pos.wx, pos.wz) + 0.14
      node.wz = pos.wz
      node.targetStacks = Math.max(0, Math.min(PETAL_COUNT, Math.round(lotusDebuff.stacks)))
      const explicitCompleted = 'completed' in lotusDebuff && Boolean((lotusDebuff as { readonly completed?: boolean }).completed)
      node.targetCompleted = explicitCompleted || lotusDebuff.stacks >= lotusDebuff.maxStacks
    }

    for (const [id, node] of this.byEnemyId.entries()) {
      if (!seen.has(id)) {
        node.targetStacks = 0
        node.targetCompleted = false
      }
    }
    this.stepNodes(dtSec)
  }

  private acquireNode(enemyId: string): EnemyLotusNode | null {
    const existing = this.byEnemyId.get(enemyId)
    if (existing) return existing
    const slot = this.pool.find((n) => !n.active)
    if (!slot) return null
    slot.active = true
    slot.enemyId = enemyId
    slot.phase = 'accumulating'
    slot.elapsedSec = 0
    slot.spinAngleRad = 0
    slot.detonateElapsedSec = 0
    slot.sealFade01 = 0
    slot.targetStacks = 0
    slot.targetCompleted = false
    hideAllPetals(slot)
    slot.sealGroup.visible = false
    this.byEnemyId.set(enemyId, slot)
    return slot
  }

  private stepNodes(dtSec: number): void {
    const petalTex = this.assetBank.getTexture('tex_nm_lotus_petal').texture
    const sealTex = this.assetBank.getTexture('tex_nm_buddha_script_ring').texture
    const clampedDt = Math.max(0, Math.min(0.1, dtSec))
    for (const node of this.pool) {
      if (node.active) this.stepSingleLotusNode(node, petalTex, sealTex, clampedDt)
    }
  }

  private stepSingleLotusNode(node: EnemyLotusNode, petalTex: THREE.Texture, sealTex: THREE.Texture, dtSec: number): void {
    node.elapsedSec += dtSec
    node.root.position.set(node.wx, node.wy, node.wz)

    if (node.phase === 'accumulating' && node.targetCompleted) {
      node.phase = 'detonating'
      node.detonateElapsedSec = 0
      for (const p of node.petals) p.bloom01 = Math.max(p.bloom01, 0.85)
    } else if (node.phase === 'sealed' && node.targetStacks > 0 && !node.targetCompleted) {
      node.phase = 'accumulating'
      node.sealFade01 = 0
    }

    let petalsVisible = false
    if (node.phase === 'accumulating') {
      petalsVisible = stepAccumulatingPetals(node, petalTex, dtSec)
    } else if (node.phase === 'detonating') {
      petalsVisible = stepDetonatingPetals(node, petalTex, dtSec)
    } else {
      hideAllPetals(node)
    }

    const sealVisible = stepPersistentSeal(node, sealTex, dtSec)
    const anyVisible = petalsVisible || sealVisible
    node.root.visible = anyVisible
    if (!anyVisible && node.targetStacks === 0) {
      if (node.enemyId) this.byEnemyId.delete(node.enemyId)
      node.active = false
      node.enemyId = null
      node.phase = 'accumulating'
      node.detonateElapsedSec = 0
      node.sealFade01 = 0
    }
  }

  public getVisiblePetalCountForEnemy(enemyId: string): number {
    const node = this.byEnemyId.get(enemyId)
    if (!node || !node.root.visible) return 0
    let count = 0
    for (const p of node.petals) if (p.mesh.visible) count += 1
    return count
  }

  public isPersistentSealVisibleForEnemy(enemyId: string): boolean {
    const node = this.byEnemyId.get(enemyId)
    return Boolean(node && node.root.visible && node.sealGroup.visible)
  }

  public getActiveCount(): number {
    let count = 0
    for (const n of this.pool) if (n.active && n.root.visible) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.byEnemyId.clear()
    for (const n of this.pool) {
      n.coreRingMat.dispose()
      n.sealRingMat.dispose()
      n.sealBorderMat.dispose()
      for (const m of n.sealMotes) m.material.dispose()
      for (const p of n.petals) p.material.dispose()
    }
    this.pool.length = 0
    this.geos.petalGeo.dispose()
    this.geos.coreRingGeo.dispose()
    this.geos.sealRingGeo.dispose()
    this.geos.sealBorderGeo.dispose()
    this.geos.moteGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
