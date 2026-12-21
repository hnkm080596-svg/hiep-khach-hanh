// Bespoke Song-Ming 3D companion props for Wave 6G Grand Ky Ngo #9 Thai Huyen Kinh:
// 1. beggar_iron_token (#9A): chipped clay begging bowl, woven straw mat, dull dark Huyen Thiet Lenh iron token.
// 2. laba_porridge_bowl (#9B): steaming bronze cauldron/serving table + porcelain Laba bowl with herbal steam wisps.
// 3. thai_huyen_wall_anchor (#9C/#9D): weathered volcanic meditation plinth + rising golden-ink sword-stroke wisps.

import * as THREE from 'three'
import type { DiegeticMoteCluster, SharedPropMaterials } from './ws3dDiegeticWorldProps'

const NOOP_RAYCAST = (): void => {
  // Prop visuals defer pointer hit testing to their parent encounter spot collider.
}

function addPart(
  parent: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  disposables: { dispose: () => void }[],
  pos: readonly [number, number, number],
  rot: readonly [number, number, number] = [0, 0, 0],
  castShadow = true,
): THREE.Mesh {
  disposables.push(geo)
  const mesh = new THREE.Mesh(geo, mat)
  mesh.position.set(pos[0], pos[1], pos[2])
  mesh.rotation.set(rot[0], rot[1], rot[2])
  mesh.castShadow = castShadow
  mesh.receiveShadow = true
  mesh.raycast = NOOP_RAYCAST
  parent.add(mesh)
  return mesh
}

function attachCustomMotes(
  parent: THREE.Group,
  geo: THREE.PlaneGeometry,
  mat: THREE.Material,
  count: number,
  baseY: number,
  spreadR: number,
  riseSpan: number,
  seed: number,
  baseScale = 1,
): DiegeticMoteCluster {
  const items: {
    readonly mesh: THREE.Mesh
    readonly baseX: number
    readonly baseY: number
    readonly baseZ: number
    readonly phase: number
    readonly radius: number
    readonly riseSpan: number
    readonly speed: number
    readonly baseScale?: number
  }[] = []
  for (let i = 0; i < count; i += 1) {
    const angle = seed * 1.61 + (i / Math.max(1, count)) * Math.PI * 2
    const r = spreadR * (0.35 + ((i * 29) % 10) * 0.065)
    const bx = Math.cos(angle) * r
    const bz = Math.sin(angle) * r
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(bx, baseY + (i / Math.max(1, count)) * riseSpan, bz)
    mesh.castShadow = false
    mesh.receiveShadow = false
    mesh.raycast = NOOP_RAYCAST
    mesh.userData.ws3dHideInReflection = true
    parent.add(mesh)
    items.push({
      mesh,
      baseX: bx,
      baseY,
      baseZ: bz,
      phase: seed + i * 1.41,
      radius: 0.06 + (i % 3) * 0.04,
      riseSpan,
      speed: 0.36 + (i % 3) * 0.09,
      baseScale,
    })
  }
  return { items }
}

export type Wave6gKyNgoPropKind =
  | 'beggar_iron_token'
  | 'laba_porridge_bowl'
  | 'thai_huyen_wall_anchor'

export function buildKyNgoWave6gProp(
  kind: Wave6gKyNgoPropKind,
  mats: SharedPropMaterials,
  disposables: { dispose: () => void }[],
  seed: number,
): { readonly group: THREE.Group; readonly motes: DiegeticMoteCluster } {
  const group = new THREE.Group()
  group.name = `WS3D_KyNgoWave6g_${kind}`

  if (kind === 'beggar_iron_token') {
    // Woven tattered straw mat
    addPart(group, new THREE.BoxGeometry(1.12, 0.04, 0.78), mats.burlap, disposables, [0, 0.02, 0], [0, 0.22, 0])
    // Chipped clay begging bowl resting on mat
    addPart(group, new THREE.CylinderGeometry(0.19, 0.12, 0.14, 9), mats.stoneLight, disposables, [-0.22, 0.11, 0.14])
    addPart(group, new THREE.CylinderGeometry(0.15, 0.15, 0.03, 9), mats.stoneDark, disposables, [-0.22, 0.16, 0.14], [0, 0, 0], false)
    // Dull dark Huyen Thiet Lenh heavy iron token tucked beside straw bundle
    const ironTokenMat = new THREE.MeshStandardMaterial({
      color: 0x26282e, roughness: 0.42, metalness: 0.78, emissive: new THREE.Color(0x524228), emissiveIntensity: 0.26,
    })
    disposables.push(ironTokenMat)
    addPart(group, new THREE.BoxGeometry(0.16, 0.04, 0.26), ironTokenMat, disposables, [0.24, 0.06, 0.08], [0.06, -0.45, 0.04])
    // Tied cloth begging sack + bamboo staff resting diagonally
    addPart(group, new THREE.DodecahedronGeometry(0.20, 0), mats.burlap, disposables, [0.34, 0.18, -0.18], [0.2, 0.6, 0.1])
    addPart(group, new THREE.CylinderGeometry(0.025, 0.03, 1.38, 6), mats.woodPlank, disposables, [-0.04, 0.11, -0.26], [0.1, 0.32, Math.PI * 0.47])
    return { group, motes: attachCustomMotes(group, mats.moteGeo, mats.moteMat, 4, 0.24, 0.42, 0.72, seed, 0.85) }
  }

  if (kind === 'laba_porridge_bowl') {
    // Low heavy Song dark-timber serving table
    addPart(group, new THREE.BoxGeometry(1.16, 0.09, 0.74), mats.woodDark, disposables, [0, 0.62, 0])
    for (const [lx, lz] of [[-0.48, -0.28], [0.48, -0.28], [-0.48, 0.28], [0.48, 0.28]] as const) {
      addPart(group, new THREE.BoxGeometry(0.08, 0.60, 0.08), mats.woodDark, disposables, [lx, 0.30, lz])
    }
    // Small hammered bronze tureen pot & porcelain Laba porridge bowl with amber-jade broth
    const brothMat = new THREE.MeshStandardMaterial({
      color: 0x7b9146, roughness: 0.45, metalness: 0.10, emissive: new THREE.Color(0x4b6826), emissiveIntensity: 0.38,
    })
    const steamMat = new THREE.MeshBasicMaterial({
      map: mats.moteMat.map, color: 0xb8d486, transparent: true, opacity: 0.56, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: true,
    })
    disposables.push(brothMat, steamMat)
    addPart(group, new THREE.CylinderGeometry(0.24, 0.20, 0.26, 10), mats.ironDark, disposables, [-0.24, 0.79, -0.04])
    addPart(group, new THREE.CylinderGeometry(0.20, 0.20, 0.04, 10), brothMat, disposables, [-0.24, 0.91, -0.04], [0, 0, 0], false)
    addPart(group, new THREE.CylinderGeometry(0.16, 0.10, 0.12, 10), mats.stoneLight, disposables, [0.24, 0.72, 0.08])
    addPart(group, new THREE.CylinderGeometry(0.13, 0.13, 0.03, 10), brothMat, disposables, [0.24, 0.77, 0.08], [0, 0, 0], false)
    // Iron-bronze Envoy tally plaque resting on table corner
    addPart(group, new THREE.BoxGeometry(0.18, 0.04, 0.12), mats.bronzeMuted, disposables, [0.36, 0.68, -0.20], [0, 0.4, 0])
    return { group, motes: attachCustomMotes(group, mats.moteGeo, steamMat, 6, 0.88, 0.32, 0.95, seed, 1.35) }
  }

  // thai_huyen_wall_anchor (#9C & #9D): dark volcanic meditation plinth + rising golden-ink calligraphy wisps
  addPart(group, new THREE.CylinderGeometry(0.92, 1.06, 0.18, 8), mats.stoneDark, disposables, [0, 0.09, 0])
  addPart(group, new THREE.CylinderGeometry(0.68, 0.78, 0.14, 8), mats.stoneLight, disposables, [0, 0.25, 0])
  const goldInkMat = new THREE.MeshBasicMaterial({
    map: mats.moteMat.map, color: 0xf6ca64, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: true,
  })
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xdca842, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: true,
  })
  disposables.push(goldInkMat, ringMat)
  addPart(group, new THREE.RingGeometry(0.74, 0.88, 24), ringMat, disposables, [0, 0.33, 0], [-Math.PI * 0.5, 0, 0], false)
  // Low stone incense burner in front of the 24-verse cliff wall
  addPart(group, new THREE.CylinderGeometry(0.24, 0.18, 0.30, 8), mats.bronzeMuted, disposables, [0, 0.47, 0])
  addPart(group, new THREE.CylinderGeometry(0.16, 0.16, 0.04, 8), mats.emberWarm, disposables, [0, 0.62, 0], [0, 0, 0], false)
  return { group, motes: attachCustomMotes(group, mats.moteGeo, goldInkMat, 8, 0.65, 0.82, 1.65, seed, 1.25) }
}
