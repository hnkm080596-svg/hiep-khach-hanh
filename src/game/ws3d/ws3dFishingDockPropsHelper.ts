// Song-Ming HD-2D diegetic bamboo fishing dock prop + animated golden ripple rings for Dam Linh Ngu (spirit_shoal).

import * as THREE from 'three'
import type { WorldFishingDockDef } from '@/data/world/fishingDockCatalog'
import type { SharedPropMaterials } from './ws3dDiegeticWorldProps'

export interface SpiritShoalRippleHandle {
  readonly dockId: string
  readonly rings: readonly THREE.Mesh[]
  readonly mats: readonly THREE.MeshBasicMaterial[]
  readonly phaseSeed: number
}

const NOOP_RAYCAST = (): void => {
  // Defers pointer raycasting to companion invisible hit volume.
}

function addDockMesh(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  disposables: { dispose: () => void }[],
  pos: readonly [number, number, number],
  rot: readonly [number, number, number] = [0, 0, 0],
): void {
  disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(pos[0], pos[1], pos[2])
  mesh.rotation.set(rot[0], rot[1], rot[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.raycast = NOOP_RAYCAST
  parent.add(mesh)
}

export function buildDiegeticFishingDockProp(input: {
  readonly dock: WorldFishingDockDef
  readonly groundY: number
  readonly mats: SharedPropMaterials
  readonly disposables: { dispose: () => void }[]
}): { readonly group: THREE.Group; readonly shoalRipple: SpiritShoalRippleHandle | null } {
  const { dock, groundY, mats, disposables } = input
  const group = new THREE.Group()
  group.name = `WS3D_DiegeticFishingDock_${dock.dockId}`
  const s = dock.facing === 'west' ? -1 : 1
  addDockMesh(group, new THREE.BoxGeometry(0.92, 0.12, 0.72), mats.woodPlank, disposables, [s * 0.18, 0.06, 0])
  addDockMesh(group, new THREE.CylinderGeometry(0.18, 0.22, 0.34, 10), mats.burlap, disposables, [-s * 0.18, 0.23, 0.18])
  addDockMesh(group, new THREE.CylinderGeometry(0.14, 0.18, 0.06, 10), mats.woodDark, disposables, [-s * 0.18, 0.42, 0.18])
  addDockMesh(group, new THREE.CylinderGeometry(0.03, 0.04, 0.78, 6), mats.woodDark, disposables, [s * 0.32, 0.42, -0.22])
  addDockMesh(group, new THREE.CylinderGeometry(0.012, 0.022, 1.48, 6), mats.heartwood, disposables, [s * 0.62, 0.74, -0.22], [0, 0, -s * 0.68])

  if (dock.tier !== 'spirit_shoal') return { group, shoalRipple: null }

  const waterLocalY = dock.waterY - groundY + 0.045
  const rings: THREE.Mesh[] = []
  const ringMats: THREE.MeshBasicMaterial[] = []
  for (let i = 0; i < 2; i += 1) {
    const ringGeo = new THREE.RingGeometry(0.24 + i * 0.14, 0.32 + i * 0.14, 24)
    ringGeo.rotateX(-Math.PI * 0.5)
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf5c84c, transparent: true, opacity: 0.68, depthWrite: false,
      side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
    })
    const ringMesh = new THREE.Mesh(ringGeo, ringMat)
    ringMesh.position.set(s * dock.castReachM, waterLocalY, 0)
    ringMesh.renderOrder = 6
    ringMesh.raycast = NOOP_RAYCAST
    disposables.push(ringGeo, ringMat)
    group.add(ringMesh)
    rings.push(ringMesh)
    ringMats.push(ringMat)
  }
  const phaseSeed = [...dock.dockId].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) * 0.17
  return { group, shoalRipple: { dockId: dock.dockId, rings, mats: ringMats, phaseSeed } }
}

export function stepSpiritShoalRipples(ripples: readonly SpiritShoalRippleHandle[], elapsedSec: number): void {
  for (const h of ripples) {
    for (let i = 0; i < h.rings.length; i += 1) {
      const cyc = (elapsedSec * 0.65 + h.phaseSeed + i * 0.5) % 1
      const scale = 0.75 + cyc * 1.35
      const ring = h.rings[i]!
      ring.scale.set(scale, 1, scale)
      ring.updateMatrix()
      ring.matrixWorldNeedsUpdate = true
      h.mats[i]!.opacity = Math.sin(cyc * Math.PI) * 0.72
    }
  }
}
