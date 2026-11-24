// 3D combat VFX, floating damage numbers, click rings, and Guiding Wind stream for WS 3D engine.

import * as THREE from 'three'
import type { SkillVfxEvent } from '@/core/contracts/worldRuntime'
import { REACTION_DISPLAY_NAMES } from '@/data/reaction/ReactionDefinitions'
import { elementHexToCss, getElementHexNumber, makeFloatingTextTexture } from './ws3dActorCanvas'
import { DEFAULT_WS3D_COORD_MAPPER, type Ws3dCoordMapper } from './ws3dProtoSchema'

interface ActiveEffectNode {
  readonly event: SkillVfxEvent
  delayRemainingSec: number
  elapsedSec: number
  readonly ttlSec: number
  started: boolean
  readonly startX: number
  readonly startY: number
  readonly startZ: number
  readonly endX: number
  readonly endY: number
  readonly endZ: number
  mesh: THREE.Object3D | null
  material: THREE.Material | null
  extraTex: THREE.Texture | null
  bannerMesh: THREE.Mesh | null
  bannerMat: THREE.MeshBasicMaterial | null
}

interface ClickPulseNode {
  elapsedSec: number
  readonly ttlSec: number
  readonly mesh: THREE.Mesh
  readonly material: THREE.MeshBasicMaterial
}

const MAX_SEEN_IDS = 512
const NOOP_RAYCAST = (): void => undefined

export class Ws3dVfxLayer {
  public readonly root = new THREE.Group()
  private readonly seenIds = new Set<string>()
  private readonly seenOrder: string[] = []
  private readonly activeEffects: ActiveEffectNode[] = []
  private readonly clickPulses: ClickPulseNode[] = []

  private readonly ringGeo = new THREE.RingGeometry(0.68, 1.0, 24)
  private readonly arcGeo = new THREE.RingGeometry(0.55, 1.05, 18, 1, -0.95, 1.9)
  private readonly discGeo = new THREE.CircleGeometry(1.0, 24)
  private readonly boltGeo = new THREE.SphereGeometry(0.2, 8, 8)
  private readonly beamGeo = new THREE.CylinderGeometry(0.45, 0.45, 3.2, 12, 1, true)
  private readonly labelGeo = new THREE.PlaneGeometry(2.6, 0.65)

  private readonly windMotes: THREE.Mesh[] = []
  private readonly windGeo = new THREE.BoxGeometry(0.16, 0.08, 0.28)
  private readonly windJadeMat = new THREE.MeshBasicMaterial({ color: 0x1fa8c4, transparent: true, opacity: 0.78 })
  private readonly windGoldMat = new THREE.MeshBasicMaterial({ color: 0xd48a14, transparent: true, opacity: 0.85 })
  private windTarget: { readonly x: number; readonly y: number } | null = null
  private windClockSec = 0
  private coordMapper: Ws3dCoordMapper = DEFAULT_WS3D_COORD_MAPPER
  private groundHeightFn: (wx: number, wz: number) => number = () => 0
  private disposed = false

  constructor() {
    this.root.name = 'WS3D_VfxLayer'
    this.root.raycast = NOOP_RAYCAST
    this.ringGeo.rotateX(-Math.PI / 2)
    this.arcGeo.rotateX(-Math.PI / 2)
    this.discGeo.rotateX(-Math.PI / 2)

    for (let i = 0; i < 6; i += 1) {
      const mote = new THREE.Mesh(this.windGeo, i % 2 === 0 ? this.windJadeMat : this.windGoldMat)
      mote.visible = false
      mote.raycast = NOOP_RAYCAST
      this.windMotes.push(mote)
      this.root.add(mote)
    }
  }

  public setCoordMapper(mapper: Ws3dCoordMapper): void {
    this.coordMapper = mapper
  }

  public setGroundHeightResolver(fn: (wx: number, wz: number) => number): void {
    this.groundHeightFn = fn
  }

  public setGuidingWindTarget(point: { readonly x: number; readonly y: number } | null): void {
    this.windTarget = point ? { x: point.x, y: point.y } : null
    if (!point) {
      for (const m of this.windMotes) m.visible = false
    }
  }

  public spawnMovePulse(coreX: number, coreY: number): void {
    if (this.disposed) return
    const pos = this.coordMapper.coreToWorldXZ(coreX, coreY)
    const mat = new THREE.MeshBasicMaterial({
      color: 0x76e0b8, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
    })
    const mesh = new THREE.Mesh(this.ringGeo, mat)
    mesh.position.set(pos.wx, this.groundHeightFn(pos.wx, pos.wz) + 0.05, pos.wz)
    mesh.scale.set(0.35, 1, 0.35)
    mesh.raycast = NOOP_RAYCAST
    this.root.add(mesh)
    this.clickPulses.push({ elapsedSec: 0, ttlSec: 0.42, mesh, material: mat })
  }

  public enqueueEvents(events: readonly SkillVfxEvent[]): void {
    if (this.disposed) return
    for (const evt of events) {
      if (this.seenIds.has(evt.id)) continue
      this.seenIds.add(evt.id)
      this.seenOrder.push(evt.id)
      if (this.seenOrder.length > MAX_SEEN_IDS) {
        const old = this.seenOrder.shift()
        if (old) this.seenIds.delete(old)
      }
      const endPos = this.coordMapper.coreToWorldXZ(evt.x, evt.y)
      const startPos = this.coordMapper.coreToWorldXZ(evt.fromX ?? evt.x, evt.fromY ?? evt.y)
      this.activeEffects.push({
        event: evt,
        delayRemainingSec: Math.max(0, evt.delayMs) * 0.001,
        elapsedSec: 0,
        ttlSec: Math.max(0.1, evt.ttlMs * 0.001),
        started: false,
        startX: startPos.wx,
        startY: this.groundHeightFn(startPos.wx, startPos.wz),
        startZ: startPos.wz,
        endX: endPos.wx,
        endY: this.groundHeightFn(endPos.wx, endPos.wz),
        endZ: endPos.wz,
        mesh: null, material: null, extraTex: null, bannerMesh: null, bannerMat: null,
      })
    }
  }

  public update(deltaSec: number, playerCoreX: number, playerCoreY: number, yawAngle: number): void {
    if (this.disposed) return
    const dt = Math.min(0.1, Math.max(0, deltaSec))
    this.stepClickPulses(dt)
    this.stepGuidingWind(dt, playerCoreX, playerCoreY)
    this.stepEffects(dt, yawAngle)
  }

  private stepClickPulses(dt: number): void {
    for (let i = this.clickPulses.length - 1; i >= 0; i -= 1) {
      const p = this.clickPulses[i]!
      p.elapsedSec += dt
      const t = Math.min(1, p.elapsedSec / p.ttlSec)
      const s = 0.28 + t * 0.65
      p.mesh.scale.set(s, 1, s)
      p.material.opacity = (1 - t) * 0.85
      if (t >= 1) {
        p.mesh.parent?.remove(p.mesh)
        p.material.dispose()
        this.clickPulses.splice(i, 1)
      }
    }
  }

  private stepGuidingWind(dt: number, px: number, py: number): void {
    if (!this.windTarget) return
    const p0 = this.coordMapper.coreToWorldXZ(px, py)
    const p1 = this.coordMapper.coreToWorldXZ(this.windTarget.x, this.windTarget.y)
    const dx = p1.wx - p0.wx
    const dz = p1.wz - p0.wz
    const dist = Math.hypot(dx, dz)
    if (!Number.isFinite(dist) || dist < 0.65) {
      for (const m of this.windMotes) m.visible = false
      return
    }
    this.windClockSec += dt
    const span = Math.min(5.2, dist * 0.85)
    const dirX = dx / dist
    const dirZ = dz / dist
    const perpX = -dirZ
    const perpZ = dirX
    const yaw = Math.atan2(dirX, dirZ)

    for (let i = 0; i < this.windMotes.length; i += 1) {
      const m = this.windMotes[i]!
      const phase = (this.windClockSec * 0.95 + i * 0.167) % 1
      const along = 0.5 + phase * span
      const sway = Math.sin(phase * Math.PI * 2 + i) * 0.32
      const mx = p0.wx + dirX * along + perpX * sway
      const mz = p0.wz + dirZ * along + perpZ * sway
      m.visible = true
      m.position.set(mx, this.groundHeightFn(mx, mz) + 0.55 + Math.sin(phase * Math.PI) * 0.35, mz)
      m.rotation.set(0, yaw, 0)
    }
  }

  private stepEffects(dt: number, yawAngle: number): void {
    for (let i = this.activeEffects.length - 1; i >= 0; i -= 1) {
      const node = this.activeEffects[i]!
      if (node.delayRemainingSec > 0) {
        node.delayRemainingSec -= dt
        continue
      }
      if (!node.started) this.activateNode(node)
      node.elapsedSec += dt
      const t = Math.min(1, node.elapsedSec / node.ttlSec)
      this.animateNode(node, t, yawAngle)
      if (t >= 1) {
        this.disposeNode(node)
        this.activeEffects.splice(i, 1)
      }
    }
  }

  private activateNode(node: ActiveEffectNode): void {
    node.started = true
    const evt = node.event
    const baseHex = getElementHexNumber(evt.element)
    if (evt.kind === 'floating_text') {
      this.spawnTextEffectNode(node, baseHex)
      return
    }
    if (evt.kind === 'projectile') {
      const mat = new THREE.MeshBasicMaterial({ color: baseHex, transparent: true, opacity: 0.95 })
      this.attachEffectMesh(node, this.boltGeo, mat, node.startX, node.startY + 1.1, node.startZ)
      return
    }
    if (evt.kind === 'heal_pulse' || evt.kind === 'respawn_beam' || evt.kind === 'death_dissolve') {
      const color = evt.kind === 'heal_pulse' ? 0x5be39d : evt.kind === 'respawn_beam' ? 0xf6d878 : 0x8c7b96
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false })
      this.attachEffectMesh(node, this.beamGeo, mat, node.endX, node.endY + 1.5, node.endZ)
      return
    }
    this.spawnRingOrSlashNode(node, baseHex)
  }

  private attachEffectMesh(
    node: ActiveEffectNode,
    geo: THREE.BufferGeometry,
    mat: THREE.MeshBasicMaterial,
    x: number,
    y: number,
    z: number,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    mesh.raycast = NOOP_RAYCAST
    this.root.add(mesh)
    node.mesh = mesh
    node.material = mat
    return mesh
  }

  private spawnTextEffectNode(node: ActiveEffectNode, baseHex: number): void {
    const evt = node.event
    const raw = evt.labelText ?? (evt.amount !== undefined ? `${Math.round(evt.amount)}` : '')
    const text = evt.isCrit && raw ? `${raw}!` : raw
    const tex = makeFloatingTextTexture(text, evt.isCrit ? '#ffd666' : elementHexToCss(baseHex), evt.isCrit ? 34 : 28)
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    this.attachEffectMesh(node, this.labelGeo, mat, node.endX + 0.42, node.endY + 3.25, node.endZ)
    node.extraTex = tex
  }

  private spawnRingOrSlashNode(node: ActiveEffectNode, baseHex: number): void {
    const evt = node.event
    const radiusM = Math.max(0.55, evt.radiusPx / this.coordMapper.pxPerMeterX)
    const isTelegraph = evt.kind === 'telegraph' || evt.burstKind.includes('telegraph') || evt.burstKind.includes('boss')
    const isReaction = evt.kind === 'reaction_burst'
    const reactionColor = evt.reactionRelation === 'khac' ? 0xc42430 : 0xd48a14
    const ringColor = isTelegraph ? 0xc42430 : isReaction ? reactionColor : baseHex
    const geo = isTelegraph ? this.discGeo : evt.burstKind === 'melee_slash' ? this.arcGeo : this.ringGeo
    const mat = new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: isTelegraph ? 0.34 : 0.85, side: THREE.DoubleSide, depthWrite: false })
    const mesh = this.attachEffectMesh(node, geo, mat, node.endX, node.endY + 0.055, node.endZ)
    mesh.scale.set(radiusM, 1, radiusM)
    if (evt.burstKind === 'melee_slash') mesh.rotation.y = -evt.rotationRad

    if (!isReaction || !evt.reactionId) return
    const display = REACTION_DISPLAY_NAMES[evt.reactionId] ?? evt.reactionId
    const tex = makeFloatingTextTexture(display, evt.reactionRelation === 'khac' ? '#ff9d9d' : '#ffd87a', 26)
    const bannerMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    const bannerMesh = new THREE.Mesh(this.labelGeo, bannerMat)
    bannerMesh.position.set(node.endX, node.endY + 3.35, node.endZ)
    bannerMesh.raycast = NOOP_RAYCAST
    this.root.add(bannerMesh)
    node.extraTex = tex
    node.bannerMesh = bannerMesh
    node.bannerMat = bannerMat
  }

  private animateNode(node: ActiveEffectNode, t: number, yawAngle: number): void {
    const mesh = node.mesh
    const mat = node.material as THREE.MeshBasicMaterial | null
    if (!mesh || !mat) return

    if (node.bannerMesh && node.bannerMat) {
      node.bannerMesh.position.y = node.endY + 3.35 + t * 0.55
      node.bannerMesh.rotation.set(0, yawAngle, 0)
      node.bannerMat.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
    }
    if (node.event.kind === 'floating_text') {
      mesh.position.y = node.endY + 3.25 + t * 0.92
      mesh.rotation.set(0, yawAngle, 0)
      mat.opacity = t < 0.7 ? 1 : Math.max(0, (1 - t) / 0.3)
      return
    }
    if (node.event.kind === 'projectile') {
      const py = node.startY + (node.endY - node.startY) * t
      mesh.position.set(node.startX + (node.endX - node.startX) * t, py + 1.1 + Math.sin(t * Math.PI) * 0.25, node.startZ + (node.endZ - node.startZ) * t)
      return
    }
    const baseRadiusM = Math.max(0.55, node.event.radiusPx / this.coordMapper.pxPerMeterX)
    if (node.event.kind === 'skill_burst' || node.event.kind === 'reaction_burst') {
      const expand = 0.65 + t * 0.45
      mesh.scale.set(baseRadiusM * expand, 1, baseRadiusM * expand)
    }
    mat.opacity = Math.max(0, (1 - t) * (node.event.kind === 'telegraph' ? 0.42 : 0.85))
  }

  private disposeNode(node: ActiveEffectNode): void {
    node.mesh?.parent?.remove(node.mesh)
    node.material?.dispose()
    node.bannerMesh?.parent?.remove(node.bannerMesh)
    node.bannerMat?.dispose()
    node.extraTex?.dispose()
  }

  public dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const node of this.activeEffects) this.disposeNode(node)
    this.activeEffects.length = 0
    for (const p of this.clickPulses) {
      p.mesh.parent?.remove(p.mesh)
      p.material.dispose()
    }
    this.clickPulses.length = 0
    this.ringGeo.dispose(); this.arcGeo.dispose(); this.discGeo.dispose()
    this.boltGeo.dispose(); this.beamGeo.dispose(); this.labelGeo.dispose()
    this.windGeo.dispose(); this.windJadeMat.dispose(); this.windGoldMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
