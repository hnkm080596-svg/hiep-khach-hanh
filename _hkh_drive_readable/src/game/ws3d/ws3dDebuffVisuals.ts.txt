// Zero-GC 3D ground debuff visual pool for enemies (5-petal golden Lotus -> Kim Sat seal,
// 4-quadrant Taiji Vitals / Yin-Yang marks, and 8-Trigram Chan Vo Target Bagua).
// Driven declaratively by WorldActorVisualState.activeDebuffs (0 skillId/sectId hardcoding).

import * as THREE from 'three'
import type { WorldActorVisualState, WorldGroundZoneVisualState } from '@/core/contracts/worldRuntime'
import type { Ws3dCoordMapper } from './ws3dProtoSchema'
import { getShared1x1WhiteTexture, swapWs3dMaterialMap } from './ws3dMaterialPolicy'
import { Ws3dTaiChiVitalPool, type EnemyTaiChiVitalNode, type EnemyYinYangMarkNode } from './ws3dTaiChiVitalVisuals'
import { Ws3dTargetStackPipPool, type ActiveTargetStackPipSnapshot } from './ws3dTargetStackPips'
import type { Ws3dVfxAssetBank } from './ws3dVfxAssetBank'
import { CHAN_VO_THAT_TINH_ZONE_VISUAL_ID, decayThatTinhZonesForBank, isPointInThatTinhZoneForBank } from './ws3dVfxDecals'

const MAX_LOTUS_ENEMY_SLOTS = 16; const MAX_BAGUA_ENEMY_SLOTS = 16
const PETAL_COUNT = 5; const SEAL_MOTE_COUNT = 2; const BAGUA_SECTOR_COUNT = 8
const NOOP_RAYCAST = (): void => undefined
const BASE_ROTATE_SPEED_RAD = 0.55; const DETONATE_PEAK_ROTATE_RAD = 3.8
const DETONATE_DURATION_SEC = 0.75; const SEAL_RADIUS_M = 0.78
const TARGET_BAGUA_DIAMETER_M = 2.35; const TARGET_BAGUA_RADIUS_M = TARGET_BAGUA_DIAMETER_M * 0.5

type LotusNodePhase = 'accumulating' | 'detonating' | 'sealed'
interface LotusPetalSlot { readonly pivot: THREE.Group; readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; bloom01: number }
interface SealMoteSlot { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial }

export interface TargetBaguaSectorSlot {
  readonly sectorIndex: number; readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial; fade01: number
}

export interface EnemyTargetBaguaNode {
  readonly root: THREE.Group
  readonly baseMesh: THREE.Mesh; readonly baseMat: THREE.MeshBasicMaterial
  readonly sectors: readonly TargetBaguaSectorSlot[]
  active: boolean; enemyId: string | null; targetMask: number; baseFade01: number; elapsedSec: number
  wx: number; wy: number; wz: number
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
  readonly baguaBaseGeo: THREE.PlaneGeometry; readonly baguaSectorGeos: readonly THREE.BufferGeometry[]
}

function createNormalMesh(
  geo: THREE.BufferGeometry, color: number, renderOrder: number, map?: THREE.Texture,
): { readonly mesh: THREE.Mesh; readonly material: THREE.MeshBasicMaterial } {
  const material = new THREE.MeshBasicMaterial({
    map: map ?? getShared1x1WhiteTexture(), color, transparent: true, opacity: 0,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.NormalBlending, toneMapped: false,
  })
  const mesh = new THREE.Mesh(geo, material)
  mesh.renderOrder = renderOrder; mesh.raycast = NOOP_RAYCAST
  return { mesh, material }
}

function createTargetBaguaWedgeGeo(sectorIdx: number): THREE.BufferGeometry {
  const segs = 6; const rIn = 0.36; const rOut = TARGET_BAGUA_RADIUS_M
  const a0 = sectorIdx * (Math.PI * 0.25) - Math.PI / 8; const span = Math.PI * 0.25
  const positions = new Float32Array((segs + 1) * 2 * 3); const uvs = new Float32Array((segs + 1) * 2 * 2); const indices: number[] = []
  for (let i = 0; i <= segs; i += 1) {
    const a = a0 + (i / segs) * span; const cs = Math.cos(a); const sn = Math.sin(a); const vi = i * 2
    positions[vi * 3] = sn * rIn; positions[vi * 3 + 1] = 0; positions[vi * 3 + 2] = cs * rIn
    positions[(vi + 1) * 3] = sn * rOut; positions[(vi + 1) * 3 + 1] = 0; positions[(vi + 1) * 3 + 2] = cs * rOut
    uvs[vi * 2] = 0.5 + (sn * rIn) / TARGET_BAGUA_DIAMETER_M; uvs[vi * 2 + 1] = 0.5 - (cs * rIn) / TARGET_BAGUA_DIAMETER_M
    uvs[(vi + 1) * 2] = 0.5 + (sn * rOut) / TARGET_BAGUA_DIAMETER_M; uvs[(vi + 1) * 2 + 1] = 0.5 - (cs * rOut) / TARGET_BAGUA_DIAMETER_M
    if (i < segs) indices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices); geo.computeVertexNormals()
  return geo
}

function buildLotusSharedGeos(): LotusSharedGeos {
  // Flat 2.76m golden lotus array perpendicular to straight +Y axis (0 cup tilt so petals never curve up around actor).
  const petalGeo = new THREE.PlaneGeometry(0.95, 1.32)
  petalGeo.translate(0, 0.72, 0); petalGeo.rotateX(-Math.PI * 0.5)
  const baguaSectorGeos: THREE.BufferGeometry[] = []
  for (let i = 0; i < BAGUA_SECTOR_COUNT; i += 1) baguaSectorGeos.push(createTargetBaguaWedgeGeo(i))
  return {
    petalGeo,
    coreRingGeo: new THREE.RingGeometry(0.26, 0.34, 24).rotateX(-Math.PI * 0.5),
    sealRingGeo: new THREE.PlaneGeometry(SEAL_RADIUS_M * 2, SEAL_RADIUS_M * 2).rotateX(-Math.PI * 0.5),
    sealBorderGeo: new THREE.RingGeometry(SEAL_RADIUS_M - 0.09, SEAL_RADIUS_M, 32).rotateX(-Math.PI * 0.5),
    moteGeo: new THREE.SphereGeometry(0.085, 8, 6),
    baguaBaseGeo: new THREE.PlaneGeometry(TARGET_BAGUA_DIAMETER_M, TARGET_BAGUA_DIAMETER_M).rotateX(-Math.PI * 0.5),
    baguaSectorGeos,
  }
}

function createEnemyTargetBaguaNode(geos: LotusSharedGeos, fallbackTex: THREE.Texture): EnemyTargetBaguaNode {
  const root = new THREE.Group(); root.visible = false; root.raycast = NOOP_RAYCAST
  const base = createNormalMesh(geos.baguaBaseGeo, 0xdcf6f0, 24, fallbackTex)
  base.mesh.visible = false; root.add(base.mesh)
  const sectors: TargetBaguaSectorSlot[] = []
  for (let i = 0; i < BAGUA_SECTOR_COUNT; i += 1) {
    const sec = createNormalMesh(geos.baguaSectorGeos[i]!, i % 2 === 0 ? 0x7efaf0 : 0xffe484, 25, fallbackTex)
    sec.mesh.position.y = 0.004; sec.mesh.visible = false; root.add(sec.mesh)
    sectors.push({ sectorIndex: i, mesh: sec.mesh, material: sec.material, fade01: 0 })
  }
  return {
    root, baseMesh: base.mesh, baseMat: base.material, sectors,
    active: false, enemyId: null, targetMask: 0, baseFade01: 0, elapsedSec: 0, wx: 0, wy: 0, wz: 0,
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
  for (const p of node.petals) { p.bloom01 = 0; p.mesh.visible = false; p.mesh.position.set(0, 0, 0); p.mesh.scale.setScalar(1) }
  node.coreRingMesh.visible = false; node.coreRingMesh.scale.setScalar(1)
}

function stepAccumulatingPetals(node: EnemyLotusNode, petalTex: THREE.Texture, dtSec: number): boolean {
  node.spinAngleRad += dtSec * BASE_ROTATE_SPEED_RAD; node.petalGroup.rotation.y = node.spinAngleRad
  let anyVisible = false; let maxBloom01 = 0
  const pulse = 0.93 + 0.05 * Math.sin(node.elapsedSec * 3.6)
  for (let i = 0; i < node.petals.length; i += 1) {
    const p = node.petals[i]!; const lit = i < node.targetStacks
    p.bloom01 = lit ? Math.min(1, p.bloom01 + dtSec * 5.0) : Math.max(0, p.bloom01 - dtSec * 5.5)
    const vis = p.bloom01 > 0.01; p.mesh.visible = vis
    if (!vis) continue
    anyVisible = true; if (p.bloom01 > maxBloom01) maxBloom01 = p.bloom01
    swapWs3dMaterialMap(p.material, petalTex)
    p.material.color.setHex(0xffe66e); p.material.opacity = p.bloom01 * 0.96 * pulse
    p.mesh.position.set(0, 0, 0); p.mesh.scale.setScalar(0.38 + 0.62 * p.bloom01)
  }
  node.coreRingMesh.visible = anyVisible; node.coreRingMesh.scale.setScalar(1)
  node.coreRingMat.color.setHex(0xe8a420); node.coreRingMat.opacity = maxBloom01 * 0.82 * pulse
  return anyVisible
}

function stepDetonatingPetals(node: EnemyLotusNode, petalTex: THREE.Texture, dtSec: number): boolean {
  node.detonateElapsedSec += dtSec
  const dT = Math.min(1, node.detonateElapsedSec / DETONATE_DURATION_SEC)
  const ease = 1 - (1 - dT) * (1 - dT)
  const spinSpeed = BASE_ROTATE_SPEED_RAD + (DETONATE_PEAK_ROTATE_RAD - BASE_ROTATE_SPEED_RAD) * Math.sin(dT * Math.PI * 0.5)
  node.spinAngleRad += dtSec * spinSpeed; node.petalGroup.rotation.y = node.spinAngleRad
  if (dT >= 1) { hideAllPetals(node); node.phase = 'sealed'; return false }

  const fade = (1 - dT) * (1 - dT); const scale = Math.max(0.22, 1.08 - 0.82 * dT)
  for (const p of node.petals) {
    swapWs3dMaterialMap(p.material, petalTex)
    p.mesh.visible = fade > 0.01; p.material.color.setHex(0xfff8c4); p.material.opacity = fade * 0.98
    p.mesh.position.set(0, 0.95 * ease, -0.75 * ease); p.mesh.scale.setScalar(scale)
  }
  const coreFade = Math.max(0, 1 - dT / 0.7)
  node.coreRingMesh.visible = coreFade > 0.01; node.coreRingMesh.scale.setScalar(1 + 0.85 * ease)
  node.coreRingMat.color.setHex(0xfff4b0); node.coreRingMat.opacity = coreFade * 0.92
  return true
}

function stepPersistentSeal(node: EnemyLotusNode, sealTex: THREE.Texture, dtSec: number): boolean {
  const wantSeal = node.targetStacks > 0 && (
    node.phase === 'sealed' || (node.phase === 'detonating' && node.detonateElapsedSec >= DETONATE_DURATION_SEC * 0.55)
  )
  node.sealFade01 = wantSeal ? Math.min(1, node.sealFade01 + dtSec * 4.2) : Math.max(0, node.sealFade01 - dtSec * 5.0)
  const vis = node.sealFade01 > 0.01; node.sealGroup.visible = vis
  if (!vis) return false
  swapWs3dMaterialMap(node.sealRingMat, sealTex)
  const pulse = 0.95 + 0.05 * Math.sin(node.elapsedSec * 3.8)
  node.sealRingMesh.rotation.y = -node.elapsedSec * 0.65; node.sealRingMesh.scale.setScalar(pulse)
  node.sealRingMat.opacity = node.sealFade01 * 0.90; node.sealBorderMesh.scale.setScalar(pulse); node.sealBorderMat.opacity = node.sealFade01 * 0.88
  for (let i = 0; i < node.sealMotes.length; i += 1) {
    const mote = node.sealMotes[i]!; const ang = node.elapsedSec * 2.2 + i * Math.PI
    mote.mesh.position.set(Math.cos(ang) * SEAL_RADIUS_M, 0.16 + 0.06 * Math.sin(node.elapsedSec * 4.2 + i * Math.PI), Math.sin(ang) * SEAL_RADIUS_M)
    mote.material.opacity = node.sealFade01 * 0.96
  }
  return true
}

function stepSingleTargetBaguaNode(node: EnemyTargetBaguaNode, baguaTex: THREE.Texture, dtSec: number): boolean {
  node.elapsedSec += dtSec
  node.root.position.set(node.wx, node.wy, node.wz)
  const active = node.targetMask > 0
  node.baseFade01 = active ? Math.min(1, node.baseFade01 + dtSec * 9.0) : Math.max(0, node.baseFade01 - dtSec * 9.0)
  const baseVis = node.baseFade01 > 0.01
  node.baseMesh.visible = baseVis
  if (baseVis) {
    swapWs3dMaterialMap(node.baseMat, baguaTex)
    node.baseMat.opacity = node.baseFade01 * 0.42
  }
  const pulse = 0.95 + 0.05 * Math.sin(node.elapsedSec * 4.0)
  let anySectorVis = false
  for (let i = 0; i < BAGUA_SECTOR_COUNT; i += 1) {
    const sec = node.sectors[i]!; const lit = (node.targetMask & (1 << i)) !== 0
    sec.fade01 = lit ? Math.min(1, sec.fade01 + dtSec * 12.0) : Math.max(0, sec.fade01 - dtSec * 10.0)
    const vis = sec.fade01 > 0.01 && baseVis
    sec.mesh.visible = vis
    if (!vis) continue
    anySectorVis = true
    swapWs3dMaterialMap(sec.material, baguaTex)
    sec.material.opacity = Math.min(0.98, sec.fade01 * node.baseFade01 * 0.96 * pulse)
  }
  node.root.visible = baseVis || anySectorVis
  return node.root.visible
}

function suppressTargetBaguaNode(bNode: EnemyTargetBaguaNode): void {
  bNode.targetMask = 0; bNode.baseFade01 = 0
  bNode.baseMesh.visible = false; bNode.root.visible = false
  for (const s of bNode.sectors) { s.fade01 = 0; s.mesh.visible = false }
}

export class Ws3dDebuffVisualsController {
  public readonly root = new THREE.Group()
  private readonly assetBank: Ws3dVfxAssetBank
  private readonly geos = buildLotusSharedGeos()
  private readonly pool: EnemyLotusNode[] = []
  private readonly byEnemyId = new Map<string, EnemyLotusNode>()
  private readonly baguaPool: EnemyTargetBaguaNode[] = []
  private readonly baguaByEnemyId = new Map<string, EnemyTargetBaguaNode>()
  private readonly vitalPool: Ws3dTaiChiVitalPool
  private readonly stackPipPool: Ws3dTargetStackPipPool
  private activeGroundZones: readonly WorldGroundZoneVisualState[] | undefined = undefined
  private bigDipperPredicate: ((wx: number, wz: number) => boolean) | null = null
  private disposed = false

  constructor(assetBank: Ws3dVfxAssetBank) {
    this.root.name = 'WS3D_DebuffVisuals'; this.root.raycast = NOOP_RAYCAST
    this.assetBank = assetBank
    this.vitalPool = new Ws3dTaiChiVitalPool(assetBank)
    this.stackPipPool = new Ws3dTargetStackPipPool()
    this.root.add(this.vitalPool.root, this.stackPipPool.root)
    const fallback = assetBank.getFallbackTexture()
    for (let i = 0; i < MAX_LOTUS_ENEMY_SLOTS; i += 1) {
      const node = createEnemyLotusNode(this.geos, fallback)
      this.pool.push(node); this.root.add(node.root)
    }
    for (let i = 0; i < MAX_BAGUA_ENEMY_SLOTS; i += 1) {
      const bNode = createEnemyTargetBaguaNode(this.geos, fallback)
      this.baguaPool.push(bNode); this.root.add(bNode.root)
    }
  }

  public setActiveGroundZones(zones: readonly WorldGroundZoneVisualState[] | undefined): void {
    this.activeGroundZones = zones
  }

  public setBigDipperZonePredicate(fn: ((wx: number, wz: number) => boolean) | null): void {
    this.bigDipperPredicate = fn
  }

  public syncEnemies(
    enemies: readonly WorldActorVisualState[],
    coordMapper: Ws3dCoordMapper,
    groundHeightFn: (wx: number, wz: number) => number,
    dtSec: number,
    activeGroundZones?: readonly WorldGroundZoneVisualState[],
    camYawRad = 0,
  ): void {
    if (this.disposed) return
    this.vitalPool.syncEnemies(enemies, coordMapper, groundHeightFn, dtSec)
    this.stackPipPool.syncEnemies(enemies, coordMapper, groundHeightFn, dtSec, camYawRad)
    const zones = activeGroundZones ?? this.activeGroundZones
    const seenLotus = new Set<string>(); const seenBagua = new Set<string>()
    for (const enemy of enemies) {
      if (enemy.alive && enemy.activeDebuffs?.length) {
        this.syncEnemyLotusAndBagua(enemy, coordMapper, groundHeightFn, seenLotus, seenBagua, zones)
      }
    }
    for (const [id, node] of this.byEnemyId.entries()) {
      if (!seenLotus.has(id)) { node.targetStacks = 0; node.targetCompleted = false }
    }
    for (const [id, bNode] of this.baguaByEnemyId.entries()) {
      if (!seenBagua.has(id)) bNode.targetMask = 0
    }
    this.stepNodes(dtSec)
    decayThatTinhZonesForBank(this.assetBank, Math.max(0, Math.min(0.1, dtSec)))
  }

  private isInsideActiveThatTinhZone(
    wx: number, wz: number, coordMapper: Ws3dCoordMapper, zones?: readonly WorldGroundZoneVisualState[],
  ): boolean {
    if (this.bigDipperPredicate?.(wx, wz) || isPointInThatTinhZoneForBank(this.assetBank, wx, wz)) return true
    if (!zones) return false
    for (const z of zones) {
      if (z.zoneVisualId !== CHAN_VO_THAT_TINH_ZONE_VISUAL_ID || z.remainingSec <= 0) continue
      const zPos = coordMapper.coreToWorldXZ(z.x, z.y)
      if (Math.hypot(wx - zPos.wx, wz - zPos.wz) <= Math.max(0.8, z.radiusPx / coordMapper.pxPerMeterX) + 0.35) return true
    }
    return false
  }

  private syncEnemyLotusAndBagua(
    enemy: WorldActorVisualState, coordMapper: Ws3dCoordMapper, groundHeightFn: (wx: number, wz: number) => number,
    seenLotus: Set<string>, seenBagua: Set<string>, zones?: readonly WorldGroundZoneVisualState[],
  ): void {
    const pos = coordMapper.coreToWorldXZ(enemy.x, enemy.y)
    const gy = groundHeightFn(pos.wx, pos.wz)
    const lotusDebuff = enemy.activeDebuffs!.find((d) => d.visualKind === 'lotus_five_petal' && d.stacks > 0)
    const lNode = lotusDebuff ? this.acquireNode(enemy.id) : null
    if (lotusDebuff && lNode) {
      seenLotus.add(enemy.id)
      lNode.wx = pos.wx; lNode.wy = gy + 0.14; lNode.wz = pos.wz
      lNode.targetStacks = Math.max(0, Math.min(PETAL_COUNT, Math.round(lotusDebuff.stacks)))
      lNode.targetCompleted = Boolean(lotusDebuff.completed) || lotusDebuff.stacks >= lotusDebuff.maxStacks
    }
    // Suppress chan_vo_target_bagua ground ring while inside Big Dipper prison so [2] W stays 100% pure Bac Dau!
    if (this.isInsideActiveThatTinhZone(pos.wx, pos.wz, coordMapper, zones)) {
      const existing = this.baguaByEnemyId.get(enemy.id)
      if (existing) suppressTargetBaguaNode(existing)
      return
    }
    const baguaDebuff = enemy.activeDebuffs!.find((d) => d.visualKind === 'chan_vo_target_bagua' && d.stacks >= 1)
    if (!baguaDebuff) return
    const mask = baguaDebuff.baguaLitMask !== undefined
      ? (baguaDebuff.baguaLitMask & 0xff)
      : ((1 << Math.min(8, Math.max(0, Math.round(baguaDebuff.stacks)))) - 1)
    if (mask <= 0) return
    const bNode = this.acquireBaguaNode(enemy.id)
    if (!bNode) return
    seenBagua.add(enemy.id)
    bNode.wx = pos.wx; bNode.wy = gy + 0.06; bNode.wz = pos.wz; bNode.targetMask = mask
  }

  private acquireNode(enemyId: string): EnemyLotusNode | null {
    const existing = this.byEnemyId.get(enemyId)
    if (existing) return existing
    const slot = this.pool.find((n) => !n.active)
    if (!slot) return null
    slot.active = true; slot.enemyId = enemyId; slot.phase = 'accumulating'
    slot.elapsedSec = 0; slot.spinAngleRad = 0; slot.detonateElapsedSec = 0; slot.sealFade01 = 0
    slot.targetStacks = 0; slot.targetCompleted = false
    hideAllPetals(slot); slot.sealGroup.visible = false
    this.byEnemyId.set(enemyId, slot)
    return slot
  }

  private acquireBaguaNode(enemyId: string): EnemyTargetBaguaNode | null {
    const existing = this.baguaByEnemyId.get(enemyId)
    if (existing) return existing
    const slot = this.baguaPool.find((n) => !n.active)
    if (!slot) return null
    slot.active = true; slot.enemyId = enemyId; slot.targetMask = 0; slot.baseFade01 = 0; slot.elapsedSec = 0
    slot.baseMesh.visible = false; slot.root.visible = false
    for (const s of slot.sectors) { s.fade01 = 0; s.mesh.visible = false }
    this.baguaByEnemyId.set(enemyId, slot)
    return slot
  }

  private stepNodes(dtSec: number): void {
    const petalTex = this.assetBank.getTexture('tex_nm_lotus_petal').texture
    const sealTex = this.assetBank.getTexture('tex_nm_buddha_script_ring').texture
    const baguaTex = this.assetBank.getTexture('tex_vd_bagua_8trigram').texture
    const clampedDt = Math.max(0, Math.min(0.1, dtSec))
    for (const node of this.pool) {
      if (node.active) this.stepSingleLotusNode(node, petalTex, sealTex, clampedDt)
    }
    for (const bNode of this.baguaPool) {
      if (!bNode.active) continue
      const vis = stepSingleTargetBaguaNode(bNode, baguaTex, clampedDt)
      if (!vis && bNode.targetMask === 0) {
        if (bNode.enemyId) this.baguaByEnemyId.delete(bNode.enemyId)
        bNode.active = false; bNode.enemyId = null
      }
    }
  }

  private stepSingleLotusNode(node: EnemyLotusNode, petalTex: THREE.Texture, sealTex: THREE.Texture, dtSec: number): void {
    node.elapsedSec += dtSec; node.root.position.set(node.wx, node.wy, node.wz)
    if (node.phase === 'accumulating' && node.targetCompleted) {
      node.phase = 'detonating'; node.detonateElapsedSec = 0
      for (const p of node.petals) p.bloom01 = Math.max(p.bloom01, 0.85)
    } else if (node.phase === 'sealed' && node.targetStacks > 0 && !node.targetCompleted) {
      node.phase = 'accumulating'; node.sealFade01 = 0
    }
    let petalsVisible = false
    if (node.phase === 'accumulating') petalsVisible = stepAccumulatingPetals(node, petalTex, dtSec)
    else if (node.phase === 'detonating') petalsVisible = stepDetonatingPetals(node, petalTex, dtSec)
    else hideAllPetals(node)

    const sealVisible = stepPersistentSeal(node, sealTex, dtSec)
    const anyVisible = petalsVisible || sealVisible
    node.root.visible = anyVisible
    if (!anyVisible && node.targetStacks === 0) {
      if (node.enemyId) this.byEnemyId.delete(node.enemyId)
      node.active = false; node.enemyId = null; node.phase = 'accumulating'
      node.detonateElapsedSec = 0; node.sealFade01 = 0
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

  public getTargetBaguaNodeForEnemy(enemyId: string): EnemyTargetBaguaNode | undefined { return this.baguaByEnemyId.get(enemyId) }

  public isTargetBaguaVisibleForEnemy(enemyId: string): boolean {
    const n = this.baguaByEnemyId.get(enemyId)
    return Boolean(n && n.root.visible && n.baseMesh.visible)
  }

  public getTargetBaguaLitMaskForEnemy(enemyId: string): number {
    const n = this.baguaByEnemyId.get(enemyId)
    if (!n || !n.root.visible) return 0
    let mask = 0
    for (let i = 0; i < BAGUA_SECTOR_COUNT; i += 1) if (n.sectors[i]!.mesh.visible) mask |= 1 << i
    return mask
  }

  public getTaiChiVitalNodeForEnemy(enemyId: string): EnemyTaiChiVitalNode | undefined { return this.vitalPool.getNodeForEnemy(enemyId) }
  public getVisibleVitalMaskForEnemy(enemyId: string): number { return this.vitalPool.getVisibleVitalMaskForEnemy(enemyId) }
  public getVitalQuadrantScaleForEnemy(enemyId: string, quadrant: 0 | 1 | 2 | 3): number { return this.vitalPool.getVitalQuadrantScaleForEnemy(enemyId, quadrant) }
  public isVitalWindupAmplifiedForEnemy(enemyId: string): boolean { return this.vitalPool.isVitalWindupAmplifiedForEnemy(enemyId) }
  public isVitalInnerTaijiVisibleForEnemy(enemyId: string): boolean { return this.vitalPool.isInnerTaijiVisibleForEnemy(enemyId) }
  public getYinYangMarkNodeForEnemy(enemyId: string): EnemyYinYangMarkNode | undefined { return this.vitalPool.getYinYangMarkNodeForEnemy(enemyId) }
  public getYinYangMarkStateForEnemy(enemyId: string): { readonly yinVisible: boolean; readonly yangVisible: boolean } { return this.vitalPool.getYinYangMarkStateForEnemy(enemyId) }
  public getTargetStackPipPool(): Ws3dTargetStackPipPool { return this.stackPipPool }
  public getTargetStackPipsForEnemy(enemyId: string): readonly ActiveTargetStackPipSnapshot[] { return this.stackPipPool.getActiveSnapshotsForEnemy(enemyId) }

  public getActiveCount(): number {
    let count = this.vitalPool.getActiveCount() + this.stackPipPool.getActiveCount()
    for (const n of this.pool) if (n.active && n.root.visible) count += 1
    for (const b of this.baguaPool) if (b.active && b.root.visible) count += 1
    return count
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true; this.activeGroundZones = undefined; this.bigDipperPredicate = null
    this.vitalPool.dispose(); this.stackPipPool.dispose(); this.byEnemyId.clear(); this.baguaByEnemyId.clear()
    for (const n of this.pool) {
      n.coreRingMat.dispose(); n.sealRingMat.dispose(); n.sealBorderMat.dispose()
      for (const m of n.sealMotes) m.material.dispose()
      for (const p of n.petals) p.material.dispose()
    }
    for (const b of this.baguaPool) {
      b.baseMat.dispose()
      for (const s of b.sectors) s.material.dispose()
    }
    this.pool.length = 0; this.baguaPool.length = 0
    this.geos.petalGeo.dispose(); this.geos.coreRingGeo.dispose()
    this.geos.sealRingGeo.dispose(); this.geos.sealBorderGeo.dispose(); this.geos.moteGeo.dispose()
    this.geos.baguaBaseGeo.dispose()
    for (const g of this.geos.baguaSectorGeos) g.dispose()
    this.root.parent?.remove(this.root)
  }
}
