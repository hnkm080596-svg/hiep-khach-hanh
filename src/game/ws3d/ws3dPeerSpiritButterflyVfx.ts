// 3D Co-op & Online Hub Teammate Spirit Butterfly + Synced Reform Dust VFX controller.
// Renders a glowing flapping Spirit Butterfly at a peer's arrival offset while loading/opening,
// then bursts into converging jade-gold reform dust at the exact moment their client reforms.

import * as THREE from 'three'
import { HERO_DISSOLVE_TIMINGS } from './ws3dPlayerDissolve'

export interface Ws3dPeerButterflySyncEntry {
  readonly peerId: string
  readonly phase: 'active' | 'butterfly_arriving' | 'reforming'
  readonly dx: number
  readonly dz: number
}

interface PeerButterflySlot {
  peerId: string | null
  mode: 'idle' | 'hovering' | 'reforming'
  dx: number
  dz: number
  clockSec: number
  reformElapsedSec: number
  readonly group: THREE.Group
  readonly butterfly: THREE.Group
  readonly wingL: THREE.Mesh
  readonly wingR: THREE.Mesh
  readonly halo: THREE.Mesh
  readonly pillar: THREE.Mesh
  readonly motes: readonly THREE.Mesh[]
}

const MAX_PEER_SLOTS = 4
const MOTE_COUNT = 12
const REFORM_DURATION_SEC = HERO_DISSOLVE_TIMINGS.reformTotalMs * 0.001

function makeAdditiveMat(hex: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: hex, transparent: true, opacity, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  })
}

function createPeerSlot(wingGeoL: THREE.PlaneGeometry, wingGeoR: THREE.PlaneGeometry, discGeo: THREE.CircleGeometry, pillarGeo: THREE.PlaneGeometry): PeerButterflySlot {
  const group = new THREE.Group(); group.visible = false
  const butterfly = new THREE.Group()
  const wingL = new THREE.Mesh(wingGeoL, makeAdditiveMat(0x88f4ff, 0.92))
  const wingR = new THREE.Mesh(wingGeoR, makeAdditiveMat(0x88f4ff, 0.92))
  const halo = new THREE.Mesh(discGeo, makeAdditiveMat(0x7ee3b8, 0.34))
  butterfly.add(halo, wingL, wingR)
  const pillar = new THREE.Mesh(pillarGeo, makeAdditiveMat(0x82ebd0, 0.0))
  pillar.position.y = 0.78; pillar.visible = false
  const motes: THREE.Mesh[] = []
  for (let i = 0; i < MOTE_COUNT; i += 1) {
    const m = new THREE.Mesh(discGeo, makeAdditiveMat(i % 2 === 0 ? 0xa4f9ff : 0xf6df9e, 0.78))
    m.scale.setScalar(0.11); group.add(m); motes.push(m)
  }
  group.add(butterfly, pillar)
  return { peerId: null, mode: 'idle', dx: 0, dz: 0, clockSec: 0, reformElapsedSec: 0, group, butterfly, wingL, wingR, halo, pillar, motes }
}

function stepHoveringSlot(slot: PeerButterflySlot, camYawRad: number): void {
  const t = slot.clockSec
  const orbitX = Math.sin(t * 2.1) * 0.34; const orbitZ = Math.sin(t * 4.2) * 0.18
  const bobY = 1.24 + Math.sin(t * 3.2) * 0.14
  slot.butterfly.visible = true; slot.pillar.visible = false
  slot.butterfly.position.set(orbitX, bobY, orbitZ)
  slot.butterfly.rotation.y = camYawRad + Math.sin(t * 1.7) * 0.25
  const flap = Math.sin(t * 12.5) * 0.68
  slot.wingL.rotation.y = flap; slot.wingR.rotation.y = -flap
  ;(slot.halo.material as THREE.MeshBasicMaterial).opacity = 0.28 + Math.sin(t * 5.4) * 0.1
  for (let i = 0; i < slot.motes.length; i += 1) {
    const lag = t - i * 0.085; const m = slot.motes[i]!
    m.visible = true
    m.position.set(Math.sin(lag * 2.1) * 0.34, 1.18 + Math.sin(lag * 3.2) * 0.16 - i * 0.025, Math.sin(lag * 4.2) * 0.18)
    m.rotation.y = camYawRad
    ;(m.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.72 - i * 0.05)
  }
}

function stepReformingSlot(slot: PeerButterflySlot, dtSec: number, camYawRad: number): void {
  slot.reformElapsedSec += dtSec
  const p = Math.min(1, slot.reformElapsedSec / Math.max(0.1, REFORM_DURATION_SEC))
  if (p >= 1) {
    slot.mode = 'idle'; slot.peerId = null; slot.group.visible = false
    return
  }
  const shrink = Math.max(0, 1 - p * 2.2)
  slot.butterfly.visible = shrink > 0.02
  slot.butterfly.scale.setScalar(Math.max(0.05, shrink))
  slot.butterfly.position.set(0, 1.24 - p * 0.42, 0)
  slot.pillar.visible = true; slot.pillar.rotation.y = camYawRad
  slot.pillar.scale.set(0.55 + Math.sin(p * Math.PI) * 0.55, 0.35 + p * 0.75, 1)
  ;(slot.pillar.material as THREE.MeshBasicMaterial).opacity = Math.sin(p * Math.PI) * 0.46
  for (let i = 0; i < slot.motes.length; i += 1) {
    const ang = (i / slot.motes.length) * Math.PI * 2 + p * 6.2
    const rad = (1 - p) * 0.72 + 0.06
    const m = slot.motes[i]!
    m.visible = true; m.rotation.y = camYawRad
    m.position.set(Math.cos(ang) * rad, 0.08 + p * 1.45 * ((i % 4) * 0.22 + 0.34), Math.sin(ang) * rad)
    ;(m.material as THREE.MeshBasicMaterial).opacity = (1 - p * 0.75) * 0.88
  }
}

function isLocalPeerId(peerId: string): boolean {
  return peerId === 'local' || peerId === 'local_player' || peerId.startsWith('local@')
}

export class Ws3dPeerSpiritButterflyController {
  public readonly root = new THREE.Group()
  private readonly wingGeoL = new THREE.PlaneGeometry(0.24, 0.22)
  private readonly wingGeoR = new THREE.PlaneGeometry(0.24, 0.22)
  private readonly discGeo = new THREE.CircleGeometry(0.28, 12)
  private readonly pillarGeo = new THREE.PlaneGeometry(0.62, 1.52)
  private readonly slots: readonly PeerButterflySlot[]

  constructor() {
    this.root.name = 'Ws3dPeerSpiritButterflies'
    this.wingGeoL.translate(-0.12, 0, 0); this.wingGeoR.translate(0.12, 0, 0)
    const list: PeerButterflySlot[] = []
    for (let i = 0; i < MAX_PEER_SLOTS; i += 1) {
      const slot = createPeerSlot(this.wingGeoL, this.wingGeoR, this.discGeo, this.pillarGeo)
      this.root.add(slot.group); list.push(slot)
    }
    this.slots = list
  }

  public syncPeers(entries: readonly Ws3dPeerButterflySyncEntry[]): void {
    const remote = entries.filter((e) => !isLocalPeerId(e.peerId))
    const seen = new Set<string>()
    for (const entry of remote) {
      seen.add(entry.peerId)
      this.applyPeerEntry(entry)
    }
    for (const slot of this.slots) {
      if (slot.peerId && !seen.has(slot.peerId) && slot.mode === 'hovering') {
        slot.mode = 'reforming'; slot.reformElapsedSec = 0
      }
    }
  }

  private applyPeerEntry(entry: Ws3dPeerButterflySyncEntry): void {
    let slot = this.slots.find((s) => s.peerId === entry.peerId) ?? null
    if (entry.phase === 'active') {
      if (slot && slot.mode === 'hovering') { slot.mode = 'reforming'; slot.reformElapsedSec = 0 }
      return
    }
    if (!slot) slot = this.slots.find((s) => s.mode === 'idle') ?? null
    if (!slot) return
    slot.peerId = entry.peerId; slot.dx = entry.dx; slot.dz = entry.dz
    slot.butterfly.scale.setScalar(1); slot.group.visible = true
    if (entry.phase === 'butterfly_arriving' && slot.mode !== 'reforming') {
      slot.mode = 'hovering'
    } else if (entry.phase === 'reforming' && slot.mode !== 'reforming') {
      slot.mode = 'reforming'; slot.reformElapsedSec = 0
    }
  }

  public getActiveCount(): number {
    let count = 0
    for (const s of this.slots) if (s.mode !== 'idle') count += 1
    return count
  }

  public update(dtSec: number, anchorWx: number, anchorY: number, anchorWz: number, camYawRad: number): void {
    const safeDt = Math.max(0, Math.min(0.1, dtSec))
    for (const slot of this.slots) {
      if (slot.mode === 'idle') continue
      slot.clockSec += safeDt
      slot.group.position.set(anchorWx + slot.dx, anchorY, anchorWz + slot.dz)
      if (slot.mode === 'hovering') stepHoveringSlot(slot, camYawRad)
      else stepReformingSlot(slot, safeDt, camYawRad)
    }
  }

  public dispose(): void {
    this.wingGeoL.dispose(); this.wingGeoR.dispose(); this.discGeo.dispose(); this.pillarGeo.dispose()
    for (const slot of this.slots) {
      ;(slot.wingL.material as THREE.Material).dispose(); (slot.wingR.material as THREE.Material).dispose()
      ;(slot.halo.material as THREE.Material).dispose(); (slot.pillar.material as THREE.Material).dispose()
      for (const m of slot.motes) (m.material as THREE.Material).dispose()
    }
  }
}
